package com.afstudiosmedia.mtcs;

import android.content.Context;
import android.net.ConnectivityManager;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class LayoutOcrTest {
    private JSONObject scan(String fixture)throws Exception {
        Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();byte[] key=new byte[32];new java.security.SecureRandom().nextBytes(key);
        SecureDocuments store=new SecureDocuments(context,key);String id="doc-"+UUID.randomUUID();
        try{
            try(InputStream input=InstrumentationRegistry.getInstrumentation().getContext().getAssets().open("layout-"+fixture+".pdf")){store.importStream(input,id,()->false);}
            JSONObject job=new JSONObject().put("id","job-"+UUID.randomUUID()).put("documentId",id).put("ocrEdge",2400).put("pages",new JSONArray());
            OfflineOcr.process(store,job,()->false,updated->store.writeJson(updated.getString("id"),updated));
            assertEquals("ready",job.getString("state"));assertEquals(1,job.getJSONArray("pages").length());
            JSONObject page=job.getJSONArray("pages").getJSONObject(0);assertTrue(page.getJSONArray("lines").length()>0);
            boolean network=context.getSystemService(ConnectivityManager.class).getActiveNetwork()!=null;page.put("testNetworkAvailable",network);assertFalse("Disable networks before this test",network);
            try(OutputStream output=new FileOutputStream(new File(context.getCacheDir(),"layout-"+fixture+"-result.json"))){output.write(page.toString().getBytes(StandardCharsets.UTF_8));}
            return page;
        }finally{SecureArchive.delete(store.directory());store.close();java.util.Arrays.fill(key,(byte)0);}
    }
    @Test public void rasterRecognitionPreservesRealWordPositionsOffline()throws Exception {
        JSONObject page=scan("raster");assertEquals("ocr",page.getString("engine"));assertTrue(page.getString("text").contains("Jordan"));assertTrue(page.getString("text").contains("123"));
        boolean words=false;for(int i=0;i<page.getJSONArray("lines").length();i++)if(page.getJSONArray("lines").getJSONObject(i).optJSONArray("words")!=null&&page.getJSONArray("lines").getJSONObject(i).getJSONArray("words").length()>0)words=true;
        assertTrue(words);
    }
    @Test public void digitalPdfKeepsEmbeddedTextAndRecognizesRenderedFields()throws Exception {
        JSONObject page=scan("vector");assertEquals("ocr+pdf-text",page.getString("engine"));assertTrue(page.getString("embeddedText").contains("Jordan Example"));assertTrue(page.getString("text").contains("Jordan"));
    }
    @Test public void filledPdfReadsActualWidgetLabelsAndValues()throws Exception {
        JSONObject page=scan("form");assertEquals("ocr+pdf-text",page.getString("engine"));assertTrue(page.getJSONArray("formFields").length()>=3);
    }
    @Test public void fieldCropReadsTheOriginalAndDeletionIsIdempotent()throws Exception {
        Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();byte[] key=new byte[32];new java.security.SecureRandom().nextBytes(key);
        SecureDocuments store=new SecureDocuments(context,key);String id="doc-"+UUID.randomUUID();
        try{
            try(InputStream input=InstrumentationRegistry.getInstrumentation().getContext().getAssets().open("layout-vector.pdf")){store.importStream(input,id,()->false);}
            byte[] before;try(InputStream input=store.openStream(id)){before=input.readAllBytes();}
            JSONObject result=OfflineOcr.readField(store,id,1,new JSONArray().put(500).put(215).put(985).put(370),0,()->false);
            assertTrue(result.getString("text").contains("Jordan"));assertFalse(result.getString("image").isEmpty());
            try(InputStream input=store.openStream(id)){assertArrayEquals(before,input.readAllBytes());}
            store.delete(id);assertFalse(store.exists(id));store.delete(id);assertFalse(store.exists(id));
        }finally{SecureArchive.delete(store.directory());store.close();java.util.Arrays.fill(key,(byte)0);}
    }
    @Test public void differentFieldCropsReadDifferentContent()throws Exception {
        Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();byte[] key=new byte[32];new java.security.SecureRandom().nextBytes(key);
        SecureDocuments store=new SecureDocuments(context,key);String id="doc-"+UUID.randomUUID();
        try{
            try(InputStream input=InstrumentationRegistry.getInstrumentation().getContext().getAssets().open("layout-vector.pdf")){store.importStream(input,id,()->false);}
            String plaintiff=OfflineOcr.readField(store,id,1,new JSONArray().put(40).put(230).put(500).put(260),0,()->false).getString("text");
            String recipient=OfflineOcr.readField(store,id,1,new JSONArray().put(520).put(230).put(980).put(260),0,()->false).getString("text");
            String address=OfflineOcr.readField(store,id,1,new JSONArray().put(520).put(263).put(980).put(360),0,()->false).getString("text");
            assertTrue(plaintiff.contains("Fictional"));assertTrue(recipient.contains("Jordan"));assertTrue(address.contains("123"));assertNotEquals(plaintiff,recipient);assertNotEquals(recipient,address);
        }finally{SecureArchive.delete(store.directory());store.close();java.util.Arrays.fill(key,(byte)0);}
    }
    @Test public void fieldReadsExposeActualPreprocessingPassesWithoutChangingTheOriginalBitmap()throws Exception {
        android.graphics.Bitmap original=android.graphics.Bitmap.createBitmap(64,64,android.graphics.Bitmap.Config.ARGB_8888);original.eraseColor(0xffeeeeee);original.setPixel(16,16,0xff666666);
        android.graphics.Bitmap contrast=OcrImage.prepare(original,false),threshold=OcrImage.prepare(original,true);
        try{assertEquals(0xffeeeeee,original.getPixel(0,0));assertEquals(0xff666666,original.getPixel(16,16));assertEquals(0xff000000,threshold.getPixel(16,16));assertEquals(0xffffffff,threshold.getPixel(0,0));assertNotSame(original,contrast);assertNotSame(original,threshold);}
        finally{contrast.recycle();threshold.recycle();original.recycle();}
    }
}
