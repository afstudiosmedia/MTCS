package com.afstudiosmedia.mtcs;

import java.net.URI;
import java.util.Locale;

/** Pure URL policy; no network calls and no credentials. */
public final class PortalPolicy {
    private PortalPolicy() { }
    public static String host(String raw) {
        try {
            URI url = new URI(raw);
            String host = url.getHost();
            if (!"https".equalsIgnoreCase(url.getScheme()) || url.getRawUserInfo() != null
                    || url.getPort() != -1 || host == null) return null;
            host = host.toLowerCase(Locale.ROOT);
            if (!host.matches("[a-z0-9-]+(?:\\.[a-z0-9-]+)+") || host.matches("[0-9.]+")
                    || host.endsWith(".local") || host.endsWith(".localhost")
                    || host.equals("appassets.androidplatform.net")) return null;
            return host;
        } catch (Exception ignored) { return null; }
    }
    private static boolean within(String host, String domain) {
        return host.equals(domain) || host.endsWith("." + domain);
    }
    public static boolean allowed(String start, String candidate) {
        String a = host(start), b = host(candidate);
        if (a == null || b == null) return false;
        if (a.equals(b)) return true;
        // Only known platform-owned sibling hosts; custom company portals stay on the selected host.
        for (String domain : new String[]{"servemanager.com", "webpst.com", "dbsinfo.com", "dbsinfo.net"})
            if (within(a, domain) && within(b, domain)) return true;
        return false;
    }
    public static String reference(String raw) {
        if (host(raw) == null) throw new IllegalArgumentException("Invalid portal URL");
        URI url = URI.create(raw);
        return "https://" + url.getHost() + (url.getRawPath() == null ? "/" : url.getRawPath());
    }
}
