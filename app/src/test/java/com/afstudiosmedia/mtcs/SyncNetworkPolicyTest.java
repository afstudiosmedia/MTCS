package com.afstudiosmedia.mtcs;
import org.junit.Test;
import static org.junit.Assert.*;
public class SyncNetworkPolicyTest {
    @Test public void privateSyncEndpointsOnly() {
        assertTrue(SyncNetworkPolicy.allowed("https","pc.demo.ts.net",8443,"/api/sync/vault","PUT",false));
        assertTrue(SyncNetworkPolicy.allowed("https","pc.demo.ts.net",443,"/api/sync/pair","OPTIONS",false));
        assertFalse(SyncNetworkPolicy.allowed("http","pc.demo.ts.net",8443,"/api/sync/vault","GET",false));
        assertFalse(SyncNetworkPolicy.allowed("https","pc.demo.ts.net.attacker.example",8443,"/api/sync/vault","GET",false));
        assertFalse(SyncNetworkPolicy.allowed("https","pc.demo.ts.net",8443,"/api/sync/vault","GET",true));
        assertFalse(SyncNetworkPolicy.allowed("https","pc.demo.ts.net",8443,"/api/pc/vault","GET",false));
        assertFalse(SyncNetworkPolicy.allowed("https","pc.demo.ts.net",1234,"/api/sync/vault","GET",false));
    }
}
