package com.afstudiosmedia.mtcs;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebViewDatabase;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import org.json.JSONObject;
import org.json.JSONTokener;

/** Temporary remote browser in its own process/data directory. No app bridge is exposed to portals. */
public final class PortalImportActivity extends Activity {
    private static boolean initialized;
    private WebView browser;
    private String start, clientId, label;
    private long ticket;
    private Button capture;
    private TextView address;
    private boolean loading = true, closing, receiverRegistered;
    private final BroadcastReceiver lock = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) { finish(); }
    };
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        setResult(RESULT_CANCELED);
        if (Build.VERSION.SDK_INT < 28) { finish(); return; }
        start = getIntent().getStringExtra("url"); clientId = getIntent().getStringExtra("clientId");
        label = getIntent().getStringExtra("label"); ticket = getIntent().getLongExtra("ticket", -1);
        if (PortalPolicy.host(start) == null || clientId == null || ticket < 0) { finish(); return; }
        if (!initialized) { WebView.setDataDirectorySuffix("contractor-import"); initialized = true; }
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(lock, new IntentFilter(Intent.ACTION_SCREEN_OFF), Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(lock, new IntentFilter(Intent.ACTION_SCREEN_OFF));
        receiverRegistered = true;
        LinearLayout layout = new LinearLayout(this); layout.setOrientation(LinearLayout.VERTICAL);
        layout.setPadding(8,8,8,8);
        TextView heading = new TextView(this); heading.setText("Company: " + label + "\nSign in, open one job, then tap Review this job.");
        heading.setPadding(8,8,8,8);layout.addView(heading);
        address = new TextView(this); address.setPadding(8,8,8,8);layout.addView(address);
        LinearLayout actions = new LinearLayout(this);
        Button cancel = new Button(this); cancel.setText("Cancel");cancel.setOnClickListener(view -> finish());actions.addView(cancel);
        capture = new Button(this);capture.setText("Review this job");capture.setEnabled(false);capture.setOnClickListener(view -> capture());actions.addView(capture);layout.addView(actions);
        browser = new WebView(this);
        WebSettings settings = browser.getSettings();settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);settings.setAllowContentAccess(false);settings.setSaveFormData(false);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);settings.setSupportMultipleWindows(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(browser, false);
        browser.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        browser.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                boolean blocked = request.isForMainFrame() ? !PortalPolicy.allowed(start, request.getUrl().toString())
                        : !"https".equals(request.getUrl().getScheme());
                if (blocked && request.isForMainFrame()) message("That sign-in destination is outside this company portal. Use your browser and paste job details instead.");
                return blocked;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                // No file/content/local app origin or cleartext requests, including subresources.
                if (!"https".equals(request.getUrl().getScheme())
                        || (request.isForMainFrame() && !PortalPolicy.allowed(start, request.getUrl().toString())))
                    return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
                return null;
            }
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                loading = true;capture.setEnabled(false);address.setText(PortalPolicy.host(url) == null ? "Loading…" : PortalPolicy.host(url));
            }
            @Override public void onPageFinished(WebView view, String url) {
                loading = false;capture.setEnabled(PortalPolicy.allowed(start,url));
            }
        });
        layout.addView(browser,new LinearLayout.LayoutParams(-1,0,1));setContentView(layout);
        // Each launch starts signed out, even after an interrupted prior process. Never restore web history from a Bundle.
        browser.clearCache(true);browser.clearHistory();WebStorage.getInstance().deleteAllData();
        WebViewDatabase.getInstance(this).clearHttpAuthUsernamePassword();
        CookieManager.getInstance().removeAllCookies(ignored -> {
            CookieManager.getInstance().flush();if (!closing && !isFinishing()) browser.loadUrl(start);
        });
    }
    private void message(String text) { Toast.makeText(this,text,Toast.LENGTH_LONG).show(); }
    private void capture() {
        if (loading || closing || !PortalPolicy.allowed(start,browser.getUrl())) return;
        final String source = browser.getUrl();capture.setEnabled(false);
        try (InputStream input = getAssets().open("portal-capture.js")) {
            java.io.ByteArrayOutputStream bytes = new java.io.ByteArrayOutputStream();
            byte[] buffer = new byte[4096];int read;while ((read = input.read(buffer)) != -1) bytes.write(buffer,0,read);
            String script = new String(bytes.toByteArray(),StandardCharsets.UTF_8);
            browser.evaluateJavascript(script, raw -> {
                if (closing || isFinishing()) return;
                try {
                    if (loading || !source.equals(browser.getUrl())) throw new IllegalStateException("Page changed. Wait for the job to finish loading.");
                    Object value = new JSONTokener(raw).nextValue();
                    if (!(value instanceof JSONObject)) throw new IllegalStateException("This page could not be read. Use paste or share the job PDF.");
                    JSONObject result = (JSONObject)value;
                    if (result.has("error")) throw new IllegalStateException(result.getString("error"));
                    String text = result.optString("text");if(text.trim().isEmpty()||text.length()>80000)throw new IllegalStateException("Open one job’s detail page before importing.");
                    result = new JSONObject().put("ticket",ticket).put("clientId",clientId)
                            .put("text",text).put("url",PortalPolicy.reference(source));
                    setResult(RESULT_OK,new Intent().putExtra("result",result.toString()));finish();
                } catch (Exception error) { capture.setEnabled(true);message(error.getMessage()); }
            });
        } catch (Exception ignored) { capture.setEnabled(true);message("Job capture unavailable. Use paste or share the job PDF."); }
    }
    @Override public void onBackPressed() {
        if (browser != null && browser.canGoBack()) browser.goBack();else super.onBackPressed();
    }
    @Override protected void onDestroy() {
        closing = true;if(receiverRegistered)unregisterReceiver(lock);
        if(browser!=null){browser.stopLoading();browser.clearHistory();browser.clearCache(true);browser.loadUrl("about:blank");browser.destroy();browser=null;}
        if(Build.VERSION.SDK_INT>=28&&initialized){WebStorage.getInstance().deleteAllData();CookieManager.getInstance().removeAllCookies(ignored -> CookieManager.getInstance().flush());}
        super.onDestroy();
    }
}
