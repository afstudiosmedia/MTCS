package com.afstudiosmedia.mtcs;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebChromeClient;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final String HOME = ORIGIN + "/assets/index.html";
    private static final int EXPORT = 161;
    private static final int RESTORE = 162;
    private static final int INTAKE = 163;
    private static final int PORTAL = 166;
    private String portalClient;
    private long portalTicket = -1;
    private static final int MAX_BACKUP = 25 * 1024 * 1024;

    private final ExecutorService files = Executors.newSingleThreadExecutor();
    private WebView webView;
    private WebMessagePort port;
    private PdfPreview pdfPreview;
    private DocumentPrinter documentPrinter;
    private VaultBiometrics biometrics;
    private NativeIntake nativeIntake;
    private String exportData;
    private SecureArchive.Staged stagedRestore;
    private boolean archiveExport;
    private boolean pickerOpen;
    private long requestedReminder;

    private final BroadcastReceiver screenOff = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            lockVault();
        }
    };

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(screenOff, new IntentFilter(Intent.ACTION_SCREEN_OFF), Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(screenOff, new IntentFilter(Intent.ACTION_SCREEN_OFF));
        }

        webView = new WebView(this);
        webView.setBackgroundColor(0xFF0B111A);
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        webView.getSettings().setAllowFileAccess(false);
        webView.getSettings().setAllowContentAccess(false);
        webView.getSettings().setJavaScriptCanOpenWindowsAutomatically(false);
        webView.getSettings().setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String path = uri.getEncodedPath();
                if (!localOrigin(uri) && uri.getUserInfo() == null
                        && SyncNetworkPolicy.allowed(uri.getScheme(), uri.getHost(), uri.getPort(), path,
                            request.getMethod(), request.isForMainFrame())) return null;
                if (!"GET".equals(request.getMethod()) || !localOrigin(uri) || path == null
                        || !path.matches("/assets/[a-zA-Z0-9_./-]+") || path.contains("..")) {
                    return missing();
                }
                String mime = switch (path.substring(path.lastIndexOf('.') + 1)) {
                    case "html" -> "text/html";
                    case "js", "mjs" -> "text/javascript";
                    case "css" -> "text/css";
                    case "png" -> "image/png";
                    case "webmanifest" -> "application/manifest+json";
                    default -> null;
                };
                if (mime == null) return missing();
                try {
                    InputStream asset = getAssets().open(path.substring("/assets/".length()));
                    return new WebResourceResponse(mime, mime.equals("image/png") ? null : "UTF-8", asset);
                } catch (IOException e) {
                    return missing();
                }
            }

            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (request.isForMainFrame() && request.hasGesture() && "https".equals(uri.getScheme())
                        && !localOrigin(uri)) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
                    catch (ActivityNotFoundException ignored) { }
                }
                return true;
            }

            @Override public void onPageFinished(WebView view, String url) {
                if (!HOME.equals(url) || port != null) return;
                WebMessagePort[] channel = view.createWebMessageChannel();
                port = channel[0];
                port.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
                    @Override public void onMessage(WebMessagePort source, WebMessage message) {
                        chooseDocument(message.getData());
                    }
                });
                view.postWebMessage(new WebMessage("mtcs-backup-channel", new WebMessagePort[]{channel[1]}),
                        Uri.parse(ORIGIN));
            }
        });
        FrameLayout viewport = new FrameLayout(this);
        viewport.setBackgroundColor(0xFF0B111A);
        viewport.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            viewport.setOnApplyWindowInsetsListener((view, windowInsets) -> {
                int types = WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime();
                Insets safe = windowInsets.getInsets(types);
                FrameLayout.LayoutParams bounds = (FrameLayout.LayoutParams) webView.getLayoutParams();
                if (bounds.leftMargin != safe.left || bounds.topMargin != safe.top
                        || bounds.rightMargin != safe.right || bounds.bottomMargin != safe.bottom) {
                    bounds.setMargins(safe.left, safe.top, safe.right, safe.bottom);
                    webView.setLayoutParams(bounds);
                }
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(viewport);
        viewport.requestApplyInsets();
        nativeIntake = new NativeIntake(this, this::respond);
        if(state!=null)nativeIntake.restoreIncoming(state);
        else nativeIntake.receiveIntent(getIntent());
        documentPrinter = new DocumentPrinter(this, error -> respond("print-error", error));
        if (Build.VERSION.SDK_INT >= 30) biometrics = new VaultBiometrics(this);
        webView.loadUrl(HOME);
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if(nativeIntake!=null)nativeIntake.receiveIntent(intent);
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        if(nativeIntake!=null)nativeIntake.saveIncoming(state);
        super.onSaveInstanceState(state);
    }

    private static boolean localOrigin(Uri uri) {
        return "https".equals(uri.getScheme())
                && "appassets.androidplatform.net".equals(uri.getEncodedAuthority());
    }

    private static WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                Collections.singletonMap("Cache-Control", "no-store"), new ByteArrayInputStream(new byte[0]));
    }

    private void chooseDocument(String message) {
        if (pickerOpen || message == null) return;
        try {
            JSONObject request = new JSONObject(message);
            String operation = request.getString("operation");
            if ("restore-documents".equals(operation)) {
                files.execute(() -> {
                    try { SecureArchive.commit(this,stagedRestore);stagedRestore=null;runOnUiThread(()->respond("documents-restored","")); }
                    catch(IOException e){runOnUiThread(()->respond("documents-restore-error",e.getMessage()));}
                });return;
            }
            if ("portal-cancel".equals(operation)) {
                portalClient = null; portalTicket = -1;
                try { finishActivity(PORTAL); } catch (RuntimeException ignored) { }
                return;
            }
            if ("portal-open".equals(operation)) {
                JSONObject result = new JSONObject().put("ticket",request.optLong("ticket"))
                        .put("clientId",request.optString("clientId"));
                if (Build.VERSION.SDK_INT < 28 || PortalPolicy.host(request.optString("url")) == null) {
                    result.put("error","Use paste importing on this device, or add a valid HTTPS company portal URL.");
                    respond("portal-error",result.toString());return;
                }
                if (portalClient != null) return;
                portalClient = request.getString("clientId");portalTicket = request.getLong("ticket");
                startActivityForResult(new Intent(this,PortalImportActivity.class)
                        .putExtra("url",request.getString("url")).putExtra("clientId",portalClient)
                        .putExtra("label",request.optString("label")).putExtra("ticket",portalTicket),PORTAL);
                return;
            }
            if (nativeIntake != null && nativeIntake.handle(request)) return;
            if (operation.startsWith("bio-")) { biometricRequest(operation, request); return; }
            if ("intake-document".equals(operation)) {
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                        .putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/pdf", "text/plain", "message/rfc822"});
                startActivityForResult(intent, INTAKE);
                pickerOpen = true;
                return;
            }
            if ("pdf-page".equals(operation)) { renderPdfPage(request); return; }
            if ("forget-pdf".equals(operation)) { if (pdfPreview != null) files.execute(pdfPreview::clear); return; }
            if ("reminder".equals(operation)) {
                requestedReminder = request.optLong("when", 0);
                if (request.optBoolean("ask") && !DeadlineReminder.allowed(this) && Build.VERSION.SDK_INT >= 33) {
                    requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 165);
                } else {
                    DeadlineReminder.schedule(this, requestedReminder);
                }
                return;
            }
            if ("print-draft".equals(operation)) {
                documentPrinter.print(request.optString("document"));
                return;
            }
            if ("export".equals(operation)) {
                String encrypted = request.getString("ciphertext");
                JSONObject envelope = new JSONObject(encrypted);
                if (encrypted.length() > MAX_BACKUP || !"mtcs-vault-v1".equals(envelope.optString("format"))
                        || envelope.length() != 5 || envelope.optString("ciphertext").isEmpty()
                        || envelope.optString("salt").isEmpty() || envelope.optString("iv").isEmpty()
                        || envelope.optInt("iterations") != 350000) {
                    respond("error", "Invalid or oversized encrypted backup.");
                    return;
                }
                exportData = encrypted;
                archiveExport = request.optBoolean("documents", false);
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType(archiveExport?"application/zip":"application/json")
                        .putExtra(Intent.EXTRA_TITLE, archiveExport?"MTCS-encrypted-complete-backup.zip":"MTCS-encrypted-backup.json");
                startActivityForResult(intent, EXPORT);
                pickerOpen = true;
            } else if ("restore".equals(operation)) {
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                startActivityForResult(intent, RESTORE);
                pickerOpen = true;
            }
        } catch (JSONException | ActivityNotFoundException | SecurityException e) {
            exportData = null;
            respond("error", "Android could not open the backup picker.");
        }
    }

    private void biometricRequest(String operation, JSONObject request) {
        if (Build.VERSION.SDK_INT < 30 || biometrics == null) { respond("bio-status", "unavailable"); return; }
        switch (operation) {
            case "bio-status" -> respond("bio-status", biometrics.status());
            case "bio-clear" -> { biometrics.clear(); respond("bio-status", biometrics.status()); }
            case "bio-cancel" -> biometrics.cancel();
            case "bio-enable", "bio-unlock" -> {
                String secret = "bio-enable".equals(operation) ? request.optString("secret") : null;
                if (secret != null && (secret.length() < 10 || secret.length() > 4096)) return;
                int ticket = request.optInt("ticket", -1);
                biometrics.authenticate(secret,
                        result -> biometricReply(ticket, result, ""),
                        error -> biometricReply(ticket, "", error));
            }
        }
    }

    private void biometricReply(int ticket, String secret, String error) {
        if(Build.VERSION.SDK_INT < 30 || biometrics == null)return;
        try {
            respond("bio-result", new JSONObject().put("ticket", ticket)
                    .put("secret", secret).put("error", error).toString());
            respond("bio-status", biometrics.status());
        } catch (JSONException ignored) { }
    }

    private void renderPdfPage(JSONObject request) throws JSONException {
        if (pdfPreview == null) pdfPreview = new PdfPreview(this);
        PdfPreview preview = pdfPreview;
        int ticket = request.getInt("request");
        int page = request.getInt("page");
        String source = request.getString("source");
        String original = request.has("original") ? request.getString("original") : null;
        files.execute(() -> {
            JSONObject result = new JSONObject();
            try {
                result.put("request", ticket);
                result.put("image", preview.render(source, original, page));
            } catch (IOException | JSONException | RuntimeException ignored) { }
            runOnUiThread(() -> respond("pdf-page", result.toString()));
        });
    }

    @Override protected void onActivityResult(int request, int result, Intent intent) {
        super.onActivityResult(request, result, intent);
        if (request == PORTAL) {
            if (portalClient == null) return;
            try {
                JSONObject value = result == RESULT_OK && intent != null ? new JSONObject(intent.getStringExtra("result"))
                        : new JSONObject().put("clientId",portalClient).put("ticket",portalTicket);
                if (portalClient.equals(value.optString("clientId")) && portalTicket == value.optLong("ticket",-1))
                    respond(result == RESULT_OK ? "portal-result" : "portal-cancelled",value.toString());
            } catch (Exception ignored) { }
            portalClient = null;portalTicket = -1;return;
        }
        if (nativeIntake != null) nativeIntake.activityResult(request, result, intent);
        if (request != EXPORT && request != RESTORE && request != INTAKE) return;
        String encrypted = exportData;
        exportData = null;
        Uri uri = intent == null ? null : intent.getData();
        if (result != RESULT_OK || uri == null || !"content".equals(uri.getScheme())) {
            finishPicker("cancel", "");
            return;
        }
        if (request == EXPORT && encrypted == null) {
            finishPicker("error", "Export was interrupted. Unlock MTCS and retry.");
            return;
        }
        if (request == INTAKE) {
            if (pdfPreview == null) pdfPreview = new PdfPreview(this);
            PdfPreview reader = pdfPreview;
            files.execute(() -> {
                try {
                    byte[] bytes = readBounded(uri, 15 * 1024 * 1024);
                    boolean pdf = bytes.length >= 5 && new String(bytes, 0, 5, StandardCharsets.US_ASCII).equals("%PDF-");
                    String text = pdf ? reader.extractText(bytes)
                            : new String(bytes, 0, Math.min(bytes.length, 120000), StandardCharsets.UTF_8);
                    finishPicker("intake-document", text);
                } catch (IOException | RuntimeException e) {
                    finishPicker("error", "The selected document could not be read.");
                }
            });
            return;
        }
        files.execute(() -> {
            try {
                if (request == EXPORT) {
                    byte[] bytes = encrypted.getBytes(StandardCharsets.UTF_8);
                    if (bytes.length > MAX_BACKUP) throw new IOException();
                    try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                        if (out == null) throw new IOException();
                        if(archiveExport) SecureArchive.export(this,out,encrypted);
                        else out.write(bytes);
                    }
                    finishPicker("exported", "");
                } else {
                    finishPicker("restore", readBackup(uri));
                }
            } catch (IOException | SecurityException e) {
                finishPicker("error", "Android could not read or write the backup. Check file size and access.");
            }
        });
    }

    private String readBackup(Uri uri) throws IOException {
        if(stagedRestore!=null){SecureArchive.delete(stagedRestore.root);stagedRestore=null;}
        try(java.io.BufferedInputStream in=new java.io.BufferedInputStream(getContentResolver().openInputStream(uri))){
            in.mark(4);int first=in.read(),second=in.read();in.reset();
            if(first=='P'&&second=='K'){
                try{stagedRestore=SecureArchive.stage(this,in);return stagedRestore.vault;}
                catch(Exception e){throw new IOException("Encrypted archive could not be staged.",e);}
            }
        }
        return new String(readBounded(uri, MAX_BACKUP), StandardCharsets.UTF_8);
    }

    private byte[] readBounded(Uri uri, int limit) throws IOException {
        try (InputStream input = getContentResolver().openInputStream(uri);
                ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            if (input == null) throw new IOException();
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) {
                if (count > limit - output.size()) throw new IOException();
                output.write(buffer, 0, count);
            }
            return output.toByteArray();
        }
    }

    private void finishPicker(String type, String value) {
        runOnUiThread(() -> {
            pickerOpen = false;
            respond(type, value);
        });
    }

    private void respond(String type, String value) {
        if (port == null) return;
        try {
            JSONObject response = new JSONObject().put("type", type).put("value", value);
            port.postMessage(new WebMessage(response.toString()));
        } catch (JSONException | IllegalStateException ignored) { }
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == 184 && nativeIntake != null) nativeIntake.cameraPermission();
        if (requestCode == 165) DeadlineReminder.schedule(this, requestedReminder);
    }

    @Override protected void onResume() {
        super.onResume();
        KeyguardManager keyguard = getSystemService(KeyguardManager.class);
        if (keyguard != null && keyguard.isDeviceLocked()) lockVault();
    }

    private void lockVault() {
        if (nativeIntake != null) nativeIntake.lock();
        if (Build.VERSION.SDK_INT >= 30 && biometrics != null) biometrics.cancel();
        if (pdfPreview != null) files.execute(pdfPreview::clear);
        if (documentPrinter != null) documentPrinter.clearPending();
        if (webView != null) {
            webView.evaluateJavascript("window.dispatchEvent(new Event('mtcs-lock'))", null);
        }
    }

    @Override protected void onDestroy() {
        if (nativeIntake != null) nativeIntake.close();
        if (Build.VERSION.SDK_INT >= 30 && biometrics != null) biometrics.cancel();
        unregisterReceiver(screenOff);
        if (documentPrinter != null) documentPrinter.close();
        if (pdfPreview != null) files.execute(pdfPreview::close);
        files.shutdown();
        if (port != null) { port.close(); port = null; }
        if (webView != null) { webView.destroy(); webView = null; }
        super.onDestroy();
    }
}
