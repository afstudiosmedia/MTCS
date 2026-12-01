package com.afstudiosmedia.mtcs;

/** Permit only the private HTTPS MTCS synchronization API from local app content. */
final class SyncNetworkPolicy {
    static boolean allowed(String scheme, String host, int port, String path, String method, boolean mainFrame) {
        if (mainFrame || !"https".equals(scheme) || host == null
                || !host.toLowerCase(java.util.Locale.ROOT).endsWith(".ts.net")
                || !(port == -1 || port == 443 || port == 8443)) return false;
        if (!("/api/sync/pair".equals(path) || "/api/sync/vault".equals(path)
                || "/api/sync/disconnect".equals(path))) return false;
        return "GET".equals(method) || "POST".equals(method) || "PUT".equals(method) || "OPTIONS".equals(method);
    }
}
