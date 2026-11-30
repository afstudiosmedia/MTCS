package com.afstudiosmedia.mtcs;

import android.app.Activity;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.function.Consumer;

final class DocumentPrinter {
    private static final String JOB = "MTCS Service Document";
    private final Activity activity;
    private final Consumer<String> onError;
    private WebView printView;
    private boolean printing;

    DocumentPrinter(Activity activity, Consumer<String> onError) {
        this.activity = activity;
        this.onError = onError;
    }

    void print(String body) {
        PrintManager manager = activity.getSystemService(PrintManager.class);
        if (manager == null || body.trim().isEmpty() || body.length() > 2_000_000) {
            onError.accept("Android could not prepare this document for printing.");
            return;
        }
        if (printView != null) {
            onError.accept("Close the current print dialog before printing another document.");
            return;
        }
        WebView view = new WebView(activity);
        printView = view;
        view.getSettings().setBlockNetworkLoads(true);
        view.getSettings().setAllowFileAccess(false);
        view.getSettings().setAllowContentAccess(false);
        view.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView loaded, String url) {
                if (loaded != printView || printing) return;
                printing = true;
                try {
                    PrintAttributes attributes = new PrintAttributes.Builder()
                            .setMediaSize(PrintAttributes.MediaSize.NA_LETTER)
                            .setColorMode(PrintAttributes.COLOR_MODE_MONOCHROME).build();
                    manager.print(JOB, keepingViewAlive(loaded), attributes);
                } catch (IllegalArgumentException | IllegalStateException | SecurityException error) {
                    close();
                    onError.accept("Android could not open the print dialog.");
                }
            }
        });
        view.loadDataWithBaseURL(null, "<!doctype html><html><head><meta charset='utf-8'>"
                + "<meta http-equiv='Content-Security-Policy' content=\"default-src 'none'; style-src 'unsafe-inline'\">"
                + "<style>body{color:black;background:white;font:12pt Georgia,serif;margin:16pt}"
                + "h1{font-size:18pt}dt{font-weight:bold}dd{margin:0 0 .6em}"
                + "li{margin-bottom:.5em;break-inside:avoid}.return-statement{white-space:pre-wrap;overflow-wrap:anywhere}"
                + ".signature-block{break-inside:avoid}" + affidavitStyle() + "</style></head><body>" + body + "</body></html>",
                "text/html", "UTF-8", null);
    }

    private String affidavitStyle() {
        try (InputStream in = activity.getAssets().open("affidavit-print.css");
                ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[2048];
            for (int count; (count = in.read(buffer)) != -1;) out.write(buffer, 0, count);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        } catch (IOException ignored) {
            return "";
        }
    }

    private PrintDocumentAdapter keepingViewAlive(WebView view) {
        PrintDocumentAdapter delegate = view.createPrintDocumentAdapter(JOB);
        return new PrintDocumentAdapter() {
            @Override public void onStart() { delegate.onStart(); }

            @Override public void onLayout(PrintAttributes oldAttributes, PrintAttributes newAttributes,
                    CancellationSignal cancellation, LayoutResultCallback callback, Bundle extras) {
                delegate.onLayout(oldAttributes, newAttributes, cancellation, callback, extras);
            }

            @Override public void onWrite(PageRange[] pages, ParcelFileDescriptor destination,
                    CancellationSignal cancellation, WriteResultCallback callback) {
                delegate.onWrite(pages, destination, cancellation, callback);
            }

            @Override public void onFinish() {
                try { delegate.onFinish(); }
                finally { if (view == printView) close(); }
            }
        };
    }

    void clearPending() {
        if (!printing) close();
    }

    void close() {
        if (printView != null) {
            WebView old = printView;
            printView = null;
            printing = false;
            old.destroy();
        }
    }
}
