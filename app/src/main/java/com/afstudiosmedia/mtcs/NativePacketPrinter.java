package com.afstudiosmedia.mtcs;

import android.app.Activity;
import android.graphics.*;
import android.graphics.pdf.*;
import android.os.*;
import android.print.*;
import org.json.JSONArray;
import java.io.*;
import java.util.concurrent.*;

/** User-initiated raster packet printing; original encrypted documents are never rewritten. */
final class NativePacketPrinter {
    static void print(Activity activity,SecureDocuments store,String id,JSONArray pages){
        if(pages.length()<1||pages.length()>10)return;
        activity.getSystemService(PrintManager.class).print("MTCS reviewed packet",new PrintDocumentAdapter(){
            final ExecutorService worker=Executors.newSingleThreadExecutor();
            @Override public void onLayout(PrintAttributes old,PrintAttributes current,CancellationSignal cancellation,LayoutResultCallback result,Bundle extras){
                if(cancellation.isCanceled())result.onLayoutCancelled();
                else result.onLayoutFinished(new PrintDocumentInfo.Builder("MTCS-packet.pdf").setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).setPageCount(pages.length()).build(),true);
            }
            @Override public void onWrite(PageRange[] ranges,ParcelFileDescriptor destination,CancellationSignal cancellation,WriteResultCallback callback){
                worker.execute(()->{
                    PdfDocument output=new PdfDocument();PdfRenderer source=null;
                    try(OutputStream stream=new FileOutputStream(destination.getFileDescriptor())){
                        boolean pdf=OfflineOcr.isPdf(store,id);
                        if(pdf)source=new PdfRenderer(store.descriptor(id));
                        for(int i=0;i<pages.length();i++){
                            if(cancellation.isCanceled()){activity.runOnUiThread(callback::onWriteCancelled);return;}
                            boolean selected=false;for(PageRange range:ranges)if(i>=range.getStart()&&i<=range.getEnd())selected=true;if(!selected)continue;
                            Bitmap image;int width,height;
                            if(pdf){
                                try(PdfRenderer.Page page=source.openPage(pages.getInt(i)-1)){
                                    width=page.getWidth();height=page.getHeight();double scale=1800.0/Math.max(width,height);
                                    image=Bitmap.createBitmap(Math.max(1,(int)(width*scale)),Math.max(1,(int)(height*scale)),Bitmap.Config.ARGB_8888);
                                    image.eraseColor(Color.WHITE);page.render(image,null,null,PdfRenderer.Page.RENDER_MODE_FOR_PRINT);
                                }
                            }else{image=OfflineOcr.image(store,id);width=612;height=Math.max(1,(int)(612.0*image.getHeight()/image.getWidth()));}
                            PdfDocument.Page printed=output.startPage(new PdfDocument.PageInfo.Builder(width,height,i+1).create());
                            try{printed.getCanvas().drawBitmap(image,null,new Rect(0,0,width,height),new Paint(Paint.FILTER_BITMAP_FLAG));}finally{image.recycle();}
                            output.finishPage(printed);
                        }
                        output.writeTo(stream);activity.runOnUiThread(()->callback.onWriteFinished(ranges));
                    }catch(Exception e){activity.runOnUiThread(()->callback.onWriteFailed("Packet printing failed. Unlock MTCS and retry."));}
                    finally{if(source!=null)source.close();output.close();}
                });
            }
            @Override public void onFinish(){worker.shutdown();}
        },null);
    }
}
