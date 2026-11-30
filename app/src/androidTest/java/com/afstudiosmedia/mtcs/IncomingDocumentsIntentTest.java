package com.afstudiosmedia.mtcs;

import android.content.*;
import android.net.Uri;
import android.os.Bundle;
import android.content.pm.PackageManager;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.util.ArrayList;
import java.util.Arrays;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class IncomingDocumentsIntentTest {
    private final Uri first=Uri.parse("content://fictional.documents/one"),second=Uri.parse("content://fictional.documents/two");
    @Test public void viewQueuesAnAttachmentWithoutOpeningOrReadingIt(){
        IncomingDocuments queue=new IncomingDocuments();queue.accept(new Intent(Intent.ACTION_VIEW).setDataAndType(first,"application/pdf"));
        assertEquals(1,queue.count());assertEquals(first,queue.snapshot().get(0));
        queue.accept(new Intent(Intent.ACTION_MAIN));assertEquals(1,queue.count());
    }
    @Test public void sendAcceptsStreamAndClipDataWithoutDoubleImport(){
        IncomingDocuments queue=new IncomingDocuments();Intent send=new Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM,first);
        send.setClipData(ClipData.newRawUri("Fictional attachment",first));queue.accept(send);queue.accept(send);assertEquals(1,queue.count());
        Intent clipOnly=new Intent(Intent.ACTION_SEND).setType("image/png");clipOnly.setClipData(ClipData.newRawUri("Fictional image",second));queue.accept(clipOnly);assertEquals(2,queue.count());
    }
    @Test public void multipleAttachmentsPreserveOrderAndOnlyRemoveCompletedItems(){
        IncomingDocuments queue=new IncomingDocuments();ArrayList<Uri> streams=new ArrayList<>(Arrays.asList(first,second,first));
        queue.accept(new Intent(Intent.ACTION_SEND_MULTIPLE).setType("application/pdf").putParcelableArrayListExtra(Intent.EXTRA_STREAM,streams));
        assertEquals(Arrays.asList(first,second),queue.snapshot());queue.remove(first);assertEquals(Arrays.asList(second),queue.snapshot());
    }
    @Test public void pendingItemsSurviveActivityStateRestorationAndCanBeDismissed(){
        IncomingDocuments queue=new IncomingDocuments();queue.accept(new Intent(Intent.ACTION_VIEW).setData(first));Bundle state=new Bundle();queue.save(state);
        IncomingDocuments recreated=new IncomingDocuments();recreated.restore(state);assertEquals(Arrays.asList(first),recreated.snapshot());
        recreated.clear();assertEquals(0,recreated.count());assertEquals("",recreated.error());
    }
    @Test public void fileAndNetworkUrisAndTextAreRejected(){
        for(String uri:new String[]{"file:///data/private.pdf","https://example.invalid/file.pdf","javascript:alert(1)"}){
            IncomingDocuments queue=new IncomingDocuments();queue.accept(new Intent(Intent.ACTION_VIEW).setData(Uri.parse(uri)));assertEquals(0,queue.count());assertFalse(queue.error().isEmpty());
        }
        IncomingDocuments queue=new IncomingDocuments();queue.accept(new Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_TEXT,"https://example.invalid/file.pdf"));assertEquals(0,queue.count());
    }
    @Test public void manifestAdvertisesOpenAndShareForSupportedDocuments(){
        Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();PackageManager pm=context.getPackageManager();
        for(String mime:new String[]{"application/pdf","image/jpeg","image/png","application/octet-stream"}){
            Intent view=new Intent(Intent.ACTION_VIEW).setDataAndType(first,mime).addCategory(Intent.CATEGORY_DEFAULT);
            assertTrue(pm.queryIntentActivities(view,PackageManager.MATCH_DEFAULT_ONLY).stream().anyMatch(info->info.activityInfo.packageName.equals(context.getPackageName())));
            for(String action:new String[]{Intent.ACTION_SEND,Intent.ACTION_SEND_MULTIPLE}){
                Intent send=new Intent(action).setType(mime).addCategory(Intent.CATEGORY_DEFAULT);
                assertTrue(pm.queryIntentActivities(send,PackageManager.MATCH_DEFAULT_ONLY).stream().anyMatch(info->info.activityInfo.packageName.equals(context.getPackageName())));
            }
        }
    }
}
