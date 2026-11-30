package com.afstudiosmedia.mtcs;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.pdf.PdfRenderer;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.ParcelFileDescriptor;
import android.os.ProxyFileDescriptorCallback;
import android.os.storage.StorageManager;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.IOException;

final class PdfPreview implements AutoCloseable {
    private final StorageManager storage;
    private final HandlerThread fileCallbacks = new HandlerThread("mtcs-pdf-memory");
    private final Handler handler;
    private byte[] original;
    private String source;

    PdfPreview(Context context) {
        storage = context.getSystemService(StorageManager.class);
        fileCallbacks.start();
        handler = new Handler(fileCallbacks.getLooper());
    }

    String render(String sourceId, String encoded, int pageNumber) throws IOException {
        if (encoded != null) {
            if (encoded.length() > 20 * 1024 * 1024) throw new IOException();
            byte[] bytes = Base64.decode(encoded, Base64.NO_WRAP);
            if (bytes.length < 5 || bytes[0] != '%' || bytes[1] != 'P'
                    || bytes[2] != 'D' || bytes[3] != 'F' || bytes[4] != '-') throw new IOException();
            original = bytes;
            source = sourceId;
        }
        if (original == null || !sourceId.equals(source) || pageNumber < 1 || storage == null) throw new IOException();
        byte[] bytes = original;
        ParcelFileDescriptor descriptor = storage.openProxyFileDescriptor(
                ParcelFileDescriptor.MODE_READ_ONLY, new ProxyFileDescriptorCallback() {
                    @Override public long onGetSize() { return bytes.length; }
                    @Override public int onRead(long offset, int size, byte[] destination) {
                        if (offset >= bytes.length) return 0;
                        int length = (int) Math.min(size, bytes.length - offset);
                        System.arraycopy(bytes, (int) offset, destination, 0, length);
                        return length;
                    }
                    @Override public void onRelease() { }
                }, handler);
        PdfRenderer renderer;
        try {
            renderer = new PdfRenderer(descriptor);
        } catch (IOException | RuntimeException error) {
            descriptor.close();
            throw error;
        }
        try (renderer) {
            if (pageNumber > renderer.getPageCount()) throw new IOException();
            try (PdfRenderer.Page page = renderer.openPage(pageNumber - 1)) {
                double scale = Math.min(2.0, 1800.0 / Math.max(page.getWidth(), page.getHeight()));
                int width = Math.max(1, (int) (page.getWidth() * scale));
                int height = Math.max(1, (int) (page.getHeight() * scale));
                Bitmap bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
                try (ByteArrayOutputStream image = new ByteArrayOutputStream()) {
                    bitmap.eraseColor(0xFFFFFFFF);
                    page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                    if (!bitmap.compress(Bitmap.CompressFormat.JPEG, 88, image)) throw new IOException();
                    return Base64.encodeToString(image.toByteArray(), Base64.NO_WRAP);
                } finally {
                    bitmap.recycle();
                }
            }
        }
    }

    void clear() {
        original = null;
        source = null;
    }

    @Override public void close() {
        clear();
        fileCallbacks.quitSafely();
    }
}
