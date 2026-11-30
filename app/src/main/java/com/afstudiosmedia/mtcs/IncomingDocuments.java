package com.afstudiosmedia.mtcs;

import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;

/** Holds URI references in activity state. Document bytes are not read until
 * vault unlock and explicit import; URI permissions come from the source app. */
final class IncomingDocuments {
    private final LinkedHashSet<Uri> pending=new LinkedHashSet<>();
    private String error="";
    synchronized void accept(Intent intent) {
        if(intent==null)return;
        String action=intent.getAction();
        if(!Intent.ACTION_VIEW.equals(action)&&!Intent.ACTION_SEND.equals(action)&&!Intent.ACTION_SEND_MULTIPLE.equals(action))return;
        List<Uri> received=new ArrayList<>();
        try {
            if(Intent.ACTION_VIEW.equals(action)) {
                if(intent.getData()!=null)received.add(intent.getData());
            }else {
                if(Intent.ACTION_SEND_MULTIPLE.equals(action)) {
                    ArrayList<?> streams=intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                    if(streams!=null)for(Object item:streams)if(item instanceof Uri uri)received.add(uri);
                }else {
                    Object stream=intent.getParcelableExtra(Intent.EXTRA_STREAM);
                    if(stream instanceof Uri uri)received.add(uri);
                }
                ClipData clip=intent.getClipData();
                if(clip!=null)for(int i=0;i<clip.getItemCount();i++)if(clip.getItemAt(i).getUri()!=null)received.add(clip.getItemAt(i).getUri());
            }
            boolean rejected=false;
            for(Uri uri:received) {
                if("content".equals(uri.getScheme())&&uri.getAuthority()!=null&&!uri.getAuthority().isEmpty())pending.add(uri);
                else rejected=true;
            }
            error=rejected||received.isEmpty()?"This item cannot be opened. Share a PDF, JPEG, or PNG attachment with MTCS from Files or the source app.":"";
        }catch(RuntimeException malformed){error="The sending app did not provide a readable attachment. Share the document again from Files.";}
    }
    synchronized int count(){return pending.size();}
    synchronized String error(){return error;}
    synchronized List<Uri> snapshot(){return new ArrayList<>(pending);}
    synchronized void remove(Uri uri){pending.remove(uri);}
    synchronized void clear(){pending.clear();error="";}
    synchronized void save(Bundle state){state.putParcelableArrayList("mtcsIncomingDocuments",new ArrayList<>(pending));state.putString("mtcsIncomingError",error);}
    synchronized void restore(Bundle state){
        ArrayList<Uri> saved=state.getParcelableArrayList("mtcsIncomingDocuments");
        if(saved!=null)for(Uri uri:saved)if(uri!=null&&"content".equals(uri.getScheme()))pending.add(uri);
        error=state.getString("mtcsIncomingError","");
    }
    // MIME types and filenames are hints only; inspect the actual stream before
    // copying it into the scanner's encrypted document store.
    static String format(byte[] bytes,int size){
        if(size>=5&&bytes[0]=='%'&&bytes[1]=='P'&&bytes[2]=='D'&&bytes[3]=='F'&&bytes[4]=='-')return "pdf";
        if(size>=3&&(bytes[0]&255)==255&&(bytes[1]&255)==216&&(bytes[2]&255)==255)return "jpg";
        int[] png={137,80,78,71,13,10,26,10};
        if(size>=png.length){boolean match=true;for(int i=0;i<png.length;i++)if((bytes[i]&255)!=png[i])match=false;if(match)return "png";}
        return "";
    }
}
