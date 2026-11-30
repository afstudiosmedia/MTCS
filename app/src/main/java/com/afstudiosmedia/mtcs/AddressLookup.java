package com.afstudiosmedia.mtcs;

import android.content.Context;
import android.location.Address;
import android.location.Geocoder;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import org.json.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

/** Device geocoder only: no Places key, location permission or persistent query log. */
final class AddressLookup implements AutoCloseable {
    private final Context context;
    private final Handler main=new Handler(Looper.getMainLooper());
    private final ThreadPoolExecutor legacy=new ThreadPoolExecutor(1,1,0,TimeUnit.MILLISECONDS,new ArrayBlockingQueue<>(1));
    AddressLookup(Context context){this.context=context;}
    static boolean eligible(String query){return query!=null&&query.trim().length()>=5&&query.length()<=200;}
    static String formatLines(List<String> lines){
        LinkedHashSet<String> parts=new LinkedHashSet<>();
        for(String line:lines)if(line!=null&&!line.trim().isEmpty())parts.add(line.trim());
        return String.join(", ",parts);
    }
    void search(String query,Consumer<JSONObject> callback){
        AtomicBoolean complete=new AtomicBoolean();
        Runnable timeout=()->finish(complete,callback,Collections.emptyList(),"unavailable");
        Consumer<List<Address>> found=addresses->{main.removeCallbacks(timeout);finish(complete,callback,addresses,"available");};
        if(!eligible(query)||!Geocoder.isPresent()){finish(complete,callback,Collections.emptyList(),"unavailable");return;}
        main.postDelayed(timeout,8000);
        try{
            Geocoder geocoder=new Geocoder(context,Locale.US);
            if(Build.VERSION.SDK_INT>=33)geocoder.getFromLocationName(query.trim(),5,new Geocoder.GeocodeListener(){
                @Override public void onGeocode(List<Address> addresses){found.accept(addresses);}
                @Override public void onError(String error){timeout.run();}
            });
            else legacy.execute(()->{try{found.accept(geocoder.getFromLocationName(query.trim(),5));}catch(Exception unavailable){timeout.run();}});
        }catch(Exception unavailable){timeout.run();}
    }
    private void finish(AtomicBoolean complete,Consumer<JSONObject> callback,List<Address> addresses,String status){
        if(!complete.compareAndSet(false,true))return;
        try{
            JSONArray suggestions=new JSONArray();Set<String> seen=new HashSet<>();
            if(addresses!=null)for(Address address:addresses){
                List<String> lines=new ArrayList<>();for(int i=0;i<=Math.min(address.getMaxAddressLineIndex(),5);i++)lines.add(address.getAddressLine(i));
                String text=formatLines(lines);
                if(!text.isEmpty()&&text.length()<=400&&seen.add(text.toLowerCase(Locale.US)))suggestions.put(text);
                if(suggestions.length()>=5)break;
            }
            callback.accept(new JSONObject().put("suggestions",suggestions).put("status",status));
        }catch(JSONException ignored){}
    }
    @Override public void close(){legacy.shutdownNow();}
}
