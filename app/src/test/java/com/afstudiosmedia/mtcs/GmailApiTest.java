package com.afstudiosmedia.mtcs;
import org.junit.*;
import static org.junit.Assert.*;
import org.json.*;
import java.io.*;
import java.net.*;
import java.util.*;

public class GmailApiTest {
    final List<MockConnection> connections=new ArrayList<>();int status=200;String body="{}";
    class MockConnection extends HttpURLConnection {
        boolean disconnected;
        MockConnection(URL url){super(url);}
        public void connect(){}public void disconnect(){disconnected=true;}public boolean usingProxy(){return false;}
        public int getResponseCode(){return status;}
        public InputStream getInputStream(){return new ByteArrayInputStream(body.getBytes(java.nio.charset.StandardCharsets.UTF_8));}
    }
    @Before public void setup(){GmailApi.transport=url->{MockConnection c=new MockConnection(url);connections.add(c);return c;};}
    @After public void reset(){GmailApi.transport=url->(HttpURLConnection)url.openConnection();}
    @Test public void confirmedProfileAndReadOnlyLabelRequests()throws Exception{
        body="{\"emailAddress\":\"fictional@example.invalid\"}";assertEquals("fictional@example.invalid",GmailApi.profile("fictional-test-token"));
        body="{\"labels\":[{\"id\":\"Label_1\",\"name\":\"Assignments\"}]}";assertEquals("Label_1",GmailApi.labels("fictional-test-token").getJSONObject(0).getString("id"));
        for(MockConnection c:connections){assertEquals("GET",c.getRequestMethod());assertEquals("gmail.googleapis.com",c.getURL().getHost());assertFalse(c.getInstanceFollowRedirects());assertTrue(c.disconnected);}
    }
    @Test public void listPaginationEncodesSelectedLabel()throws Exception{
        body="{\"messages\":[{\"id\":\"fictional-id\"}],\"nextPageToken\":\"second\"}";
        assertEquals("second",GmailApi.messages("fictional-test-token","Label &?=test","cursor+one").getString("nextPageToken"));
        assertTrue(connections.get(0).getURL().toString().contains("labelIds=Label+%26%3F%3Dtest"));assertTrue(connections.get(0).getURL().toString().contains("pageToken=cursor%2Bone"));
    }
    @Test public void expirationPermissionAndRateLimitHaveClearSafeErrors()throws Exception{
        for(int code:new int[]{401,403,429,503}){status=code;try{GmailApi.profile("fictional-test-token");fail();}catch(GmailApi.Failure e){assertEquals(code,e.status);assertFalse(e.getMessage().contains("fictional-test-token"));assertTrue(connections.get(connections.size()-1).disconnected);}}
    }
    @Test public void oversizedResponseIsBounded()throws Exception{
        body="x".repeat(6*1024*1024+1);try{GmailApi.get("fictional-test-token","labels");fail();}catch(IOException e){assertTrue(e.getMessage().contains("too large"));}
    }
    @Test public void multipartPlainTextAndPdfMetadataAreReadWithoutGmailWrites()throws Exception {
        String encoded=java.util.Base64.getUrlEncoder().withoutPadding().encodeToString("Case: 26-FAKE-001".getBytes());
        JSONObject payload=new JSONObject().put("parts",new JSONArray()
            .put(new JSONObject().put("mimeType","text/plain").put("body",new JSONObject().put("data",encoded)))
            .put(new JSONObject().put("mimeType","application/octet-stream").put("partId","part-1").put("filename","fictional.pdf").put("body",new JSONObject().put("attachmentId","attachment-1").put("size",1234))));
        JSONArray attachments=new JSONArray();StringBuilder text=new StringBuilder();GmailApi.parts(payload,attachments,text);
        assertTrue(text.toString().contains("26-FAKE-001"));assertEquals(1,attachments.length());assertEquals("attachment-1",attachments.getJSONObject(0).getString("attachmentId"));assertEquals("part-1",attachments.getJSONObject(0).getString("partId"));
    }
    @Test public void readableShortReturnPagesDoNotTriggerBlindRotation() {
        assertTrue(OfflineOcr.readableUpright("Case: 26-FAKE-001\nReturn of service\nPage 2 of 2"));
        assertFalse(OfflineOcr.readableUpright("??? unreadable short scan"));
    }
}
