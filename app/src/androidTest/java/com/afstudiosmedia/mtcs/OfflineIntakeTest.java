package com.afstudiosmedia.mtcs;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import android.content.Context;
import org.junit.*;
import org.junit.runner.RunWith;
import org.json.*;
import java.io.*;
import java.util.*;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class OfflineIntakeTest {
    private static byte[] readAll(InputStream input)throws IOException {ByteArrayOutputStream out=new ByteArrayOutputStream();SecureArchive.copy(input,out,8*1024*1024);return out.toByteArray();}
    Context context;SecureDocuments store;byte[] key;String id;
    @Before public void setup()throws Exception{context=InstrumentationRegistry.getInstrumentation().getTargetContext();key=new byte[32];new java.security.SecureRandom().nextBytes(key);store=new SecureDocuments(context,key);id="doc-"+UUID.randomUUID();}
    @After public void cleanup(){if(store!=null){SecureArchive.delete(store.directory());store.close();}}
    @Test public void encryptedStorageRandomAccessTamperAndRestart()throws Exception{
        byte[] content=new byte[SecureDocuments.CHUNK*3+107];new Random(44).nextBytes(content);
        store.importStream(new ByteArrayInputStream(content),id,()->false);
        byte[] encrypted=java.nio.file.Files.readAllBytes(new File(store.directory(),id).toPath());assertFalse(Arrays.equals(content,encrypted));
        store.close();store=new SecureDocuments(context,key);
        try(SecureDocuments.Reader reader=store.new Reader(id)){byte[] result=new byte[5000];assertEquals(result.length,reader.read(SecureDocuments.CHUNK-123,result,0,result.length));assertArrayEquals(Arrays.copyOfRange(content,SecureDocuments.CHUNK-123,SecureDocuments.CHUNK-123+5000),result);}
        encrypted[28]^=1;java.nio.file.Files.write(new File(store.directory(),id).toPath(),encrypted);
        try(SecureDocuments.Reader reader=store.new Reader(id)){reader.read(0,new byte[8],0,8);fail("Tampered bytes must fail authentication");}catch(IOException expected){}
    }
    @Test public void archiveRoundTripContainsOnlyEncryptedDocuments()throws Exception{
        String fictional="Fictional private case record 26-EXAMPLE-001";store.importStream(new ByteArrayInputStream(fictional.getBytes()),id,()->false);
        String vault="{\"format\":\"mtcs-vault-v1\",\"ciphertext\":\"fictional\"}";ByteArrayOutputStream bytes=new ByteArrayOutputStream();SecureArchive.export(context,bytes,vault);
        assertFalse(new String(bytes.toByteArray(),java.nio.charset.StandardCharsets.ISO_8859_1).contains(fictional));
        SecureArchive.Staged staged=SecureArchive.stage(context,new ByteArrayInputStream(bytes.toByteArray()));assertEquals(vault,staged.vault);
        store.delete(id);SecureArchive.commit(context,staged);try(InputStream input=store.openStream(id)){assertEquals(fictional,new String(readAll(input)));}
    }
    @Test public void genuineOfflineScannedHundredPageOcrResumes()throws Exception{
        String sourceHash;try(InputStream fixture=InstrumentationRegistry.getInstrumentation().getContext().getAssets().open("fictional-50-detainers.pdf")){sourceHash=store.importStream(fixture,id,()->false);}
        JSONObject job=new JSONObject().put("id","job-"+UUID.randomUUID()).put("documentId",id).put("filename","fictional-50-detainers.pdf").put("clientId","fictional-office").put("sha256",sourceHash).put("ocrEdge",1600).put("pages",new JSONArray());
        final int[] completed={0};
        try{OfflineOcr.process(store,job,()->completed[0]>=2,value->{store.writeJson(value.getString("id"),value);completed[0]=value.getJSONArray("pages").length();});fail("Must pause after page two");}catch(IOException expected){assertTrue("Unexpected OCR error: "+expected.getMessage(),expected.getMessage()!=null&&expected.getMessage().contains("OCR paused"));}
        assertEquals(2,job.getJSONArray("pages").length());String jobId=job.getString("id");store.close();store=new SecureDocuments(context,key);job=store.readJson(jobId);
        final SecureDocuments current=store;OfflineOcr.process(store,job,()->false,value->{current.writeJson(value.getString("id"),value);android.os.Bundle progress=new android.os.Bundle();progress.putString("stream","OCR completed "+value.getJSONArray("pages").length()+" / "+value.optInt("total")+" pages\n");InstrumentationRegistry.getInstrumentation().sendStatus(0,progress);});
        assertEquals("ready",job.getString("state"));assertEquals(100,job.getJSONArray("pages").length());
        int exact=0;
        for(int page=0;page<100;page++){String text=job.getJSONArray("pages").getJSONObject(page).getString("text");assertFalse("No text on page "+page,text.trim().isEmpty());if(text.contains(String.format(java.util.Locale.ROOT,"26-FAKE-%03d",page/2+1)))exact++;}
        job.put("fixtureOnly",true).put("rawExactCaseIds",exact);
        // This is a fixed fictional fixture only, never an owner document or production key.
        try(OutputStream out=new FileOutputStream(new File(context.getCacheDir(),"fictional-ocr-result.json"))){out.write(job.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));}
        android.os.Bundle metrics=new android.os.Bundle();metrics.putString("stream","Raw fictional case IDs exactly recognized: "+exact+" / 100; owner review is still required.\n");InstrumentationRegistry.getInstrumentation().sendStatus(0,metrics);
        assertTrue("Fewer than 90 of 100 clear printed case IDs were recognized; inspect fixture output",exact>=90);
    }
    @Test public void htmlOnlyMailAndStreamingAttachmentUseLocalParsing()throws Exception {
        String html="<p>Case: 26-FAKE-999</p><script>SHOULD_NOT_BE_PARSED</script>";
        JSONObject part=new JSONObject().put("mimeType","text/html").put("body",new JSONObject().put("data",java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(html.getBytes())));
        StringBuilder text=new StringBuilder();GmailApi.parts(part,new JSONArray(),text);assertTrue(text.toString().contains("26-FAKE-999"));assertFalse(text.toString().contains("SHOULD_NOT_BE_PARSED"));
        byte[] fictional=new byte[600000];new Random(123).nextBytes(fictional);
        byte[] response=new JSONObject().put("size",fictional.length).put("data",java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(fictional)).toString().getBytes();
        GmailApi.Transport original=GmailApi.transport;
        try{
            GmailApi.transport=url->new java.net.HttpURLConnection(url){public void connect(){}public void disconnect(){}public boolean usingProxy(){return false;}public int getResponseCode(){return 200;}public InputStream getInputStream(){return new ByteArrayInputStream(response);}};
            String hash=GmailApi.attachment("fictional-token","fictional-message","fictional-attachment",store,id,()->false);
            assertEquals(OfflineOcr.hex(java.security.MessageDigest.getInstance("SHA-256").digest(fictional)),hash);
            try(InputStream input=store.openStream(id)){assertArrayEquals(fictional,readAll(input));}
        }finally{GmailApi.transport=original;}
    }
}
