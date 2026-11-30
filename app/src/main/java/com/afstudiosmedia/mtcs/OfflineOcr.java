package com.afstudiosmedia.mtcs;

import android.content.Context;
import android.graphics.*;
import android.graphics.pdf.PdfRenderer;
import android.os.ParcelFileDescriptor;
import android.util.Base64;
import androidx.exifinterface.media.ExifInterface;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.*;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import org.json.*;
import java.io.*;
import java.security.MessageDigest;
import java.util.concurrent.TimeUnit;

final class OfflineOcr {
    static boolean readableUpright(String best){return best.length()>100||best.trim().length()>=25&&java.util.regex.Pattern.compile("(?i)\\b(?:case|docket)\\s*(?:number|no\\.?|#)?\\s*[:#]?\\s*[A-Z0-9./-]*\\d[A-Z0-9./-]*").matcher(best).find();}
    private static final class PendingRecognition extends IOException {final Bitmap bitmap;PendingRecognition(String message,Bitmap bitmap){super(message);this.bitmap=bitmap;}}
    private static Text awaitRecognition(com.google.android.gms.tasks.Task<Text> task,Bitmap bitmap,int page,java.util.function.BooleanSupplier cancelled)throws Exception {
        long until=android.os.SystemClock.elapsedRealtime()+180_000;
        while(true){
            boolean pause=cancelled.getAsBoolean(),timeout=android.os.SystemClock.elapsedRealtime()>=until;
            if(pause||timeout){
                String message=pause?"OCR paused. Resume from the last completed page.":"OCR timed out on page "+page+". Saved pages are preserved; retry this document.";
                if(!task.isComplete()){
                    task.addOnCompleteListener(Runnable::run,ignored->bitmap.recycle());
                    throw new PendingRecognition(message,bitmap);
                }
                throw new IOException(message);
            }
            try{return Tasks.await(task,1,TimeUnit.SECONDS);}catch(java.util.concurrent.TimeoutException waiting){/* Keep cancellation responsive while the local engine works. */}
        }
    }
    static String hex(byte[] bytes){StringBuilder b=new StringBuilder();for(byte v:bytes)b.append(String.format(java.util.Locale.ROOT,"%02x",v&255));return b.toString();}
    private static JSONArray box(float left,float top,float right,float bottom,int width,int height)throws JSONException {
        return new JSONArray().put(Math.round(left*1000/width)).put(Math.round(top*1000/height)).put(Math.round(right*1000/width)).put(Math.round(bottom*1000/height));
    }
    private static JSONArray layout(Text text,int width,int height)throws JSONException {
        JSONArray lines=new JSONArray();int group=0;
        for(Text.TextBlock block:text.getTextBlocks()){
            for(Text.Line line:block.getLines()){
                Rect bounds=line.getBoundingBox();if(bounds==null||lines.length()>=1500)continue;
                JSONArray words=new JSONArray();
                for(Text.Element element:line.getElements()){
                    Rect r=element.getBoundingBox();if(r!=null&&words.length()<250)words.put(new JSONObject().put("text",element.getText()).put("box",box(r.left,r.top,r.right,r.bottom,width,height)));
                }
                lines.put(new JSONObject().put("text",line.getText()).put("box",box(bounds.left,bounds.top,bounds.right,bounds.bottom,width,height)).put("block",group).put("confidence",line.getConfidence()).put("words",words).put("source","ocr"));
            }group++;
        }return lines;
    }
    @android.annotation.TargetApi(35)
    private static JSONObject embedded(PdfRenderer renderer,int number)throws Exception {
        try(PdfRenderer.Page page=renderer.openPage(number-1)){
            StringBuilder text=new StringBuilder();JSONArray lines=new JSONArray(),fields=new JSONArray();int block=0;
            for(android.graphics.pdf.content.PdfPageTextContent content:page.getTextContents()){
                String value=content.getText();if(value==null||value.trim().isEmpty())continue;
                if(text.length()+value.length()>120000)throw new IOException("Page text exceeds the review capacity. Split this document.");
                text.append(value).append('\n');String[] parts=value.split("\\r?\\n");java.util.List<RectF> bounds=content.getBounds();
                // Per-line bounds are used only when their association is known.
                if(parts.length==bounds.size())for(int i=0;i<parts.length&&lines.length()<1500;i++){
                    RectF r=bounds.get(i);lines.put(new JSONObject().put("text",parts[i]).put("box",box(r.left,r.top,r.right,r.bottom,page.getWidth(),page.getHeight())).put("block",block).put("source","pdf-text"));
                }else if(bounds.size()==1&&parts.length==1&&lines.length()<1500){
                    RectF r=bounds.get(0);lines.put(new JSONObject().put("text",value).put("box",box(r.left,r.top,r.right,r.bottom,page.getWidth(),page.getHeight())).put("block",block).put("source","pdf-text"));
                }
                block++;
            }
            try{for(android.graphics.pdf.models.FormWidgetInfo widget:page.getFormWidgetInfos()){
                String value=widget.getTextValue(),label=widget.getAccessibilityLabel();if(value==null||value.trim().isEmpty()||fields.length()>=500)continue;
                Rect r=widget.getWidgetRect();JSONArray bounds=box(r.left,r.top,r.right,r.bottom,page.getWidth(),page.getHeight());
                fields.put(new JSONObject().put("label",label==null?"":label).put("value",value).put("box",bounds));
                if(lines.length()<1500)lines.put(new JSONObject().put("text",value).put("box",bounds).put("block",block++).put("source","pdf-form"));
            }}catch(UnsupportedOperationException unsupportedForm){/* Text and raster recognition remain available. */}
            return new JSONObject().put("page",number).put("text",text.toString()).put("lines",lines).put("formFields",fields)
                .put("engine","pdf-text").put("confidence",-1).put("rotation",0).put("uncertain",false)
                .put("textOnly",page.getImageContents().isEmpty()&&(lines.length()>0||fields.length()>0)&&(text.toString().trim().length()>=80||fields.length()>0));
        }
    }
    private static String fingerprint(Bitmap bitmap)throws Exception {
        MessageDigest hash=MessageDigest.getInstance("SHA-256");int width=bitmap.getWidth();int[] pixels=new int[width*32];java.nio.ByteBuffer bytes=java.nio.ByteBuffer.allocate(pixels.length*4);
        for(int y=0;y<bitmap.getHeight();y+=32){int height=Math.min(32,bitmap.getHeight()-y);bitmap.getPixels(pixels,0,width,0,y,width,height);bytes.clear();bytes.asIntBuffer().put(pixels,0,width*height);hash.update(bytes.array(),0,width*height*4);}
        return hex(hash.digest());
    }
    static boolean isPdf(SecureDocuments store,String id)throws IOException {
        try(InputStream in=store.openStream(id)){byte[] b=new byte[5];int n=in.read(b);return n==5&&new String(b,java.nio.charset.StandardCharsets.US_ASCII).equals("%PDF-");}
    }
    static Bitmap render(PdfRenderer renderer,int number,int edge)throws IOException {
        try(PdfRenderer.Page page=renderer.openPage(number-1)){
            double scale=(double)edge/Math.max(page.getWidth(),page.getHeight());
            Bitmap image=Bitmap.createBitmap(Math.max(1,(int)(page.getWidth()*scale)),Math.max(1,(int)(page.getHeight()*scale)),Bitmap.Config.ARGB_8888);
            image.eraseColor(Color.WHITE);page.render(image,null,null,PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);return image;
        }
    }
    static Bitmap image(SecureDocuments store,String id)throws IOException {
        BitmapFactory.Options bounds=new BitmapFactory.Options();bounds.inJustDecodeBounds=true;
        try(InputStream in=store.openStream(id)){BitmapFactory.decodeStream(in,null,bounds);}
        if(bounds.outWidth<1||bounds.outHeight<1)throw new IOException("Choose a readable PDF, JPEG, or PNG image.");
        BitmapFactory.Options options=new BitmapFactory.Options();options.inSampleSize=1;
        while(Math.max(bounds.outWidth,bounds.outHeight)/options.inSampleSize>3200)options.inSampleSize*=2;
        Bitmap bitmap;try(InputStream in=store.openStream(id)){bitmap=BitmapFactory.decodeStream(in,null,options);}
        if(bitmap==null)throw new IOException("This image could not be decoded.");
        try(InputStream in=store.openStream(id)){
            ExifInterface exif=new ExifInterface(in);Matrix transform=new Matrix();
            int orientation=exif.getAttributeInt(ExifInterface.TAG_ORIENTATION,ExifInterface.ORIENTATION_NORMAL);
            switch(orientation){case 2->transform.setScale(-1,1);case 3->transform.setRotate(180);case 4->{transform.setRotate(180);transform.postScale(-1,1);}case 5->{transform.setRotate(90);transform.postScale(-1,1);}case 6->transform.setRotate(90);case 7->{transform.setRotate(270);transform.postScale(-1,1);}case 8->transform.setRotate(270);}
            if(!transform.isIdentity()){Bitmap rotated=Bitmap.createBitmap(bitmap,0,0,bitmap.getWidth(),bitmap.getHeight(),transform,true);if(rotated!=bitmap)bitmap.recycle();bitmap=rotated;}
        }catch(IOException ignored){}
        return bitmap;
    }
    static JSONObject recognize(TextRecognizer recognizer,Bitmap bitmap,int number,java.util.function.BooleanSupplier cancelled)throws Exception {
        String best="";int chosen=0;boolean uncertain=true;float confidence=-1;double bestScore=-1;JSONArray bestLines=new JSONArray();
        for(int angle:new int[]{0,90,180,270}){
            if(cancelled.getAsBoolean())throw new IOException("OCR paused. Resume after unlocking MTCS.");
            Text text=awaitRecognition(recognizer.process(InputImage.fromBitmap(bitmap,angle)),bitmap,number,cancelled);
            float sum=0;int count=0;
                for(Text.TextBlock block:text.getTextBlocks())for(Text.Line line:block.getLines())for(Text.Element element:line.getElements()){
                    Float score=element.getConfidence();if(score!=null){sum+=score;count++;}
                }
            float observed=count==0?-1:sum/count;double score=OcrImage.textScore(text.getText(),observed);
            if(score>bestScore){
                bestScore=score;best=text.getText();chosen=angle;confidence=observed;
                bestLines=layout(text,angle%180==0?bitmap.getWidth():bitmap.getHeight(),angle%180==0?bitmap.getHeight():bitmap.getWidth());
            }
            // Upright pages dominate normal batches. Rotations are retried for sparse/failed text.
            if(angle==0&&readableUpright(best)&&(confidence<0||confidence>=.65f))break;
        }
        uncertain=best.trim().length()<30||confidence<0.8f;
        if(best.length()>120000)throw new IOException("Page text exceeds the review capacity. Split this document.");
        return new JSONObject().put("page",number).put("text",best).put("lines",bestLines).put("engine","ocr").put("fingerprint",fingerprint(bitmap)).put("rotation",chosen).put("confidence",confidence).put("uncertain",uncertain);
    }
    private static JSONObject recognizeEnhanced(TextRecognizer recognizer,Bitmap image,int number,java.util.function.BooleanSupplier cancelled)throws Exception {
        JSONObject result=recognize(recognizer,image,number,cancelled);JSONArray lines=result.getJSONArray("lines");int small=0;boolean smallCritical=false;
        for(int i=0;i<lines.length();i++){JSONObject line=lines.getJSONObject(i);JSONArray b=line.getJSONArray("box");if((b.getInt(3)-b.getInt(1))*image.getHeight()/1000f<20)small++;
            if(line.optString("text").matches("(?i).*\\b(county|plaintiff|defendant|respondent|recipient|notice to|address)\\b.*")){JSONArray words=line.optJSONArray("words");if(words!=null)for(int j=0;j<words.length();j++){JSONObject word=words.getJSONObject(j);JSONArray wb=word.getJSONArray("box");if(word.optString("text").length()>2&&(wb.getInt(3)-wb.getInt(1))*image.getHeight()/1000f<22)smallCritical=true;}}
        }
        if(smallCritical||OcrImage.retry(result.optDouble("confidence",-1),result.optString("text").length(),small,lines.length())){
            Bitmap contrast=OcrImage.prepare(image,false);
            try{JSONObject alternative=recognize(recognizer,contrast,number,cancelled);if(!alternative.getString("text").equals(result.getString("text")))result.put("ocrAlternatives",new JSONArray().put(compactRead(alternative,"Contrast OCR")));}
            catch(PendingRecognition pending){if(pending.bitmap==contrast)contrast=null;throw pending;}finally{if(contrast!=null)contrast.recycle();}
        }
        return result;
    }
    private static JSONObject rasterPage(PdfRenderer renderer,TextRecognizer recognizer,int number,int edge,java.util.function.BooleanSupplier cancelled)throws Exception {
        Bitmap image=render(renderer,number,edge);
        try{return recognizeEnhanced(recognizer,image,number,cancelled).put("detailEdge",edge);}
        catch(PendingRecognition deferred){if(deferred.bitmap==image)image=null;throw deferred;}finally{if(image!=null)image.recycle();}
    }
    private static JSONObject compactRead(JSONObject result,String method)throws JSONException {
        JSONArray lines=new JSONArray(),source=result.optJSONArray("lines");if(source!=null)for(int i=0;i<Math.min(100,source.length());i++){JSONObject line=source.getJSONObject(i);lines.put(new JSONObject().put("text",line.optString("text")).put("box",line.getJSONArray("box")).put("source","ocr"));}
        String text=result.optString("text");if(text.length()>18000)text=text.substring(0,18000);
        return new JSONObject().put("text",text).put("lines",lines).put("rotation",result.optInt("rotation")).put("method",method).put("confidence",result.optDouble("confidence",-1));
    }
    interface Progress {void update(JSONObject job)throws Exception;}
    static void process(SecureDocuments store,JSONObject job,java.util.function.BooleanSupplier cancelled,Progress progress)throws Exception {
        String id=job.getString("documentId");JSONArray pages=job.getJSONArray("pages");
        job.put("recognitionVersion",4);
        int alternativeBytes=0;for(int i=0;i<pages.length();i++){JSONArray reads=pages.getJSONObject(i).optJSONArray("ocrAlternatives");if(reads!=null)alternativeBytes+=reads.toString().length()*3;}
        TextRecognizer recognizer=TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        try {
            if(isPdf(store,id)){
                try(ParcelFileDescriptor descriptor=store.descriptor(id);PdfRenderer renderer=new PdfRenderer(descriptor)){
                    int total=renderer.getPageCount();if(total>2000)throw new IOException("PDF exceeds 2,000 pages. Split the batch before OCR.");
                    job.put("total",total);progress.update(job);
                    for(int page=pages.length()+1;page<=total;page++){
                        if(cancelled.getAsBoolean())throw new IOException("OCR paused. Resume from the last completed page.");
                        JSONObject direct=null;
                        if(android.os.Build.VERSION.SDK_INT>=35)try{direct=embedded(renderer,page);}catch(Exception unavailable){/* PDF text/form APIs are optional; use bundled OCR. */}
                        JSONObject result;
                        // Text extraction can expose only header bounds while the filled
                        // service line has no usable geometry. Always recognize the rendered
                        // page as well; partial embedded text must not suppress local OCR.
                        {
                            int edge=Math.max(1000,Math.min(3200,job.optInt("ocrEdge",3200)));
                            result=rasterPage(renderer,recognizer,page,edge,cancelled);
                            double score=result.optDouble("confidence",-1);
                            if(edge<3200&&(result.optString("text").trim().length()<60||score>0&&score<0.65)){
                                JSONObject detailed=rasterPage(renderer,recognizer,page,3200,cancelled);
                                JSONArray alternatives=result.optJSONArray("ocrAlternatives");if(alternatives==null)alternatives=new JSONArray();alternatives.put(compactRead(detailed,"Detailed OCR"));result.put("ocrAlternatives",alternatives);
                            }
                            if(direct!=null){result.put("embeddedText",direct.optString("text")).put("embeddedLines",direct.getJSONArray("lines")).put("formFields",direct.getJSONArray("formFields")).put("engine","ocr+pdf-text");}
                        }
                        JSONArray reads=result.optJSONArray("ocrAlternatives");if(reads!=null){int bytes=reads.toString().length()*3;if(alternativeBytes+bytes<=1024*1024)alternativeBytes+=bytes;else{result.remove("ocrAlternatives");result.put("additionalReadsDeferred",true);}}
                        pages.put(result);
                        progress.update(job);
                    }
                }
            }else if(pages.length()==0){
                job.put("total",1);Bitmap image=image(store,id);
                try{pages.put(recognizeEnhanced(recognizer,image,1,cancelled));}catch(PendingRecognition deferred){if(deferred.bitmap==image)image=null;throw deferred;}finally{if(image!=null)image.recycle();}progress.update(job);
            }
            job.put("state","ready");progress.update(job);
        }finally{recognizer.close();}
    }
    static String preview(SecureDocuments store,String id,int number)throws Exception {
        Bitmap bitmap;
        if(isPdf(store,id)){try(ParcelFileDescriptor descriptor=store.descriptor(id);PdfRenderer renderer=new PdfRenderer(descriptor)){bitmap=render(renderer,number,1400);}}
        else bitmap=image(store,id);
        try(ByteArrayOutputStream out=new ByteArrayOutputStream()){
            bitmap.compress(Bitmap.CompressFormat.JPEG,85,out);return Base64.encodeToString(out.toByteArray(),Base64.NO_WRAP);
        }finally{bitmap.recycle();}
    }
    static JSONObject readField(SecureDocuments store,String id,int number,JSONArray bounds,int rotation,java.util.function.BooleanSupplier cancelled)throws Exception {
        if(bounds==null||bounds.length()!=4)throw new IOException("Choose a field region first.");
        float[] b=new float[4];for(int i=0;i<4;i++){double value=bounds.getDouble(i);if(!Double.isFinite(value))throw new IOException("Invalid field region.");b[i]=(float)Math.max(0,Math.min(1000,value));}
        if(b[2]<=b[0]||b[3]<=b[1])throw new IOException("Choose a readable field region.");
        if(rotation!=0&&rotation!=90&&rotation!=180&&rotation!=270)throw new IOException("Invalid page orientation.");
        Bitmap image=null;
        // All selection coordinates refer to the original preview. Crop first,
        // then rotate that crop for OCR; never reinterpret an original-page box
        // as coordinates on a rotated whole page.
        if(isPdf(store,id)){
            try(ParcelFileDescriptor descriptor=store.descriptor(id);PdfRenderer renderer=new PdfRenderer(descriptor);PdfRenderer.Page page=renderer.openPage(number-1)){
                float left=b[0]*page.getWidth()/1000,top=b[1]*page.getHeight()/1000,w=(b[2]-b[0])*page.getWidth()/1000,h=(b[3]-b[1])*page.getHeight()/1000;
                float scale=Math.min(3200/Math.max(w,h),(float)Math.sqrt(8_000_000/(w*h)));
                image=Bitmap.createBitmap(Math.max(1,(int)Math.ceil(w*scale)),Math.max(1,(int)Math.ceil(h*scale)),Bitmap.Config.ARGB_8888);image.eraseColor(Color.WHITE);
                Matrix matrix=new Matrix();matrix.setScale(scale,scale);matrix.postTranslate(-left*scale,-top*scale);page.render(image,null,matrix,PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
            }
        }else{
            Bitmap original=image(store,id);
            try{
                int left=Math.min(original.getWidth()-1,(int)(b[0]*original.getWidth()/1000)),top=Math.min(original.getHeight()-1,(int)(b[1]*original.getHeight()/1000));
                image=Bitmap.createBitmap(original,left,top,Math.max(1,Math.min(original.getWidth()-left,(int)Math.ceil((b[2]-b[0])*original.getWidth()/1000))),Math.max(1,Math.min(original.getHeight()-top,(int)Math.ceil((b[3]-b[1])*original.getHeight()/1000))));
                if(image==original)original=null;
            }finally{if(original!=null)original.recycle();}
        }
        if(rotation!=0){Matrix matrix=new Matrix();matrix.setRotate(rotation);Bitmap rotated=Bitmap.createBitmap(image,0,0,image.getWidth(),image.getHeight(),matrix,true);if(rotated!=image)image.recycle();image=rotated;}
        TextRecognizer recognizer=TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        try(ByteArrayOutputStream out=new ByteArrayOutputStream()){
            Text result;
            try{result=awaitRecognition(recognizer.process(InputImage.fromBitmap(image,0)),image,number,cancelled);}catch(PendingRecognition pending){image=null;throw pending;}
            JSONArray alternatives=new JSONArray();
            for(boolean adaptive:new boolean[]{false,true}){
                if(cancelled.getAsBoolean())throw new IOException("Field reading was interrupted.");
                Bitmap prepared=OcrImage.prepare(image,adaptive);
                try{Text read=awaitRecognition(recognizer.process(InputImage.fromBitmap(prepared,0)),prepared,number,cancelled);alternatives.put(new JSONObject().put("text",read.getText()).put("method",adaptive?"Adaptive threshold":"Contrast"));}
                catch(PendingRecognition pending){prepared=null;throw pending;}finally{if(prepared!=null)prepared.recycle();}
            }
            image.compress(Bitmap.CompressFormat.JPEG,92,out);
            return new JSONObject().put("text",result.getText()).put("alternatives",alternatives).put("image",Base64.encodeToString(out.toByteArray(),Base64.NO_WRAP));
        }finally{recognizer.close();if(image!=null)image.recycle();}
    }
}
