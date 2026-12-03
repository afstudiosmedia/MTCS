package com.afstudiosmedia.mtcs;
import org.junit.Test;
import static org.junit.Assert.*;
public class PortalPolicyTest {
 @Test public void permitsSelectedCompanyAndKnownPlatformSiblingHosts(){
  assertTrue(PortalPolicy.allowed("https://www.servemanager.com/login","https://app.servemanager.com/jobs/123"));
  assertTrue(PortalPolicy.allowed("https://agency.webpst.com/","https://agency.webpst.com/jobs/1"));
  assertFalse(PortalPolicy.allowed("https://agency.example/","https://other.example/"));
  assertFalse(PortalPolicy.allowed("https://servemanager.com/","https://servemanager.com.attacker.example/"));
  assertFalse(PortalPolicy.allowed("https://servemanager.com/","https://appassets.androidplatform.net/assets/index.html"));
 }
 @Test public void rejectsCleartextCredentialsLocalHostsAndPorts(){
  for(String url:new String[]{"http://example.com","https://user:password@example.com","file:///secret","https://127.0.0.1","https://localhost","https://example.local","https://example.com:8443"})assertNull(url,PortalPolicy.host(url));
 }
 @Test public void referenceOmitsQueryAndFragment(){
  assertEquals("https://app.servemanager.com/jobs/123",PortalPolicy.reference("https://app.servemanager.com/jobs/123?token=secret#details"));
 }
}
