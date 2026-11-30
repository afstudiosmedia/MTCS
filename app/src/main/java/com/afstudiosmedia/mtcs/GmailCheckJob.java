package com.afstudiosmedia.mtcs;

import android.accounts.Account;
import android.app.*;
import android.app.job.*;
import android.content.*;
import android.security.keystore.*;
import android.util.Base64;
import com.google.android.gms.auth.api.identity.*;
import com.google.android.gms.common.api.Scope;
import com.google.android.gms.tasks.Tasks;
import org.json.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import java.security.KeyStore;
import java.util.*;
import java.util.concurrent.*;

/** Optional periodic metadata-only checks. Does not decrypt the case vault while locked. */
public final class GmailCheckJob extends JobService {
    private static final int JOB=8714;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private volatile boolean stopped;
    private static synchronized SecretKey key()throws Exception{
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);String alias="mtcs-gmail-settings-v1";
        if(!ks.containsAlias(alias)){
            KeyGenerator generator=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
            generator.init(new KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
                .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());generator.generateKey();
        }
        return (SecretKey)ks.getKey(alias,null);
    }
    private static JSONArray read(Context context)throws Exception{
        String encoded=context.getSharedPreferences("mtcs-gmail-periodic",0).getString("accounts","");if(encoded.isEmpty())return new JSONArray();
        byte[] bytes=Base64.decode(encoded,Base64.NO_WRAP);Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Arrays.copyOf(bytes,12)));
        return new JSONArray(new String(cipher.doFinal(Arrays.copyOfRange(bytes,12,bytes.length)),java.nio.charset.StandardCharsets.UTF_8));
    }
    private static void write(Context context,JSONArray accounts)throws Exception{
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,key());
        byte[] data=cipher.doFinal(accounts.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));byte[] bytes=new byte[12+data.length];
        System.arraycopy(cipher.getIV(),0,bytes,0,12);System.arraycopy(data,0,bytes,12,data.length);
        if(!context.getSharedPreferences("mtcs-gmail-periodic",0).edit().putString("accounts",Base64.encodeToString(bytes,Base64.NO_WRAP)).commit())throw new java.io.IOException("Background settings could not be saved.");
    }
    static synchronized void configure(Context context,JSONObject request)throws Exception{
        JSONArray accounts=read(context),next=new JSONArray();String email=request.getString("email");
        for(int i=0;i<accounts.length();i++)if(!email.equals(accounts.getJSONObject(i).getString("email")))next.put(accounts.getJSONObject(i));
        if(request.optBoolean("enabled"))next.put(new JSONObject().put("email",email).put("label",request.optString("label","INBOX")).put("minutes",Math.max(15,Math.min(1440,request.optLong("minutes",60)))).put("last",""));
        write(context,next);JobScheduler scheduler=context.getSystemService(JobScheduler.class);scheduler.cancel(JOB);
        if(next.length()>0){
            long minutes=1440;for(int i=0;i<next.length();i++)minutes=Math.min(minutes,next.getJSONObject(i).optLong("minutes",60));
            int result=scheduler.schedule(new JobInfo.Builder(JOB,new ComponentName(context,GmailCheckJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(Math.max(15*60*1000,minutes*60*1000)).setPersisted(true).build());
            if(result!=JobScheduler.RESULT_SUCCESS)throw new java.io.IOException("Android did not accept background scheduling.");
        }
    }
    static synchronized void remove(Context context,String email){try{configure(context,new JSONObject().put("email",email).put("enabled",false));}catch(Exception ignored){context.getSystemService(JobScheduler.class).cancel(JOB);}}
    @Override public boolean onStartJob(JobParameters params){
        stopped=false;worker.execute(()->{
            boolean retry=false;
            try{
                JSONArray accounts=read(this);
                for(int i=0;i<accounts.length()&&!stopped;i++){
                    JSONObject account=accounts.getJSONObject(i);
                    if(System.currentTimeMillis()-account.optLong("checkedAt",0)<account.optLong("minutes",60)*60*1000)continue;
                    AuthorizationResult auth=Tasks.await(Identity.getAuthorizationClient(this).authorize(AuthorizationRequest.builder()
                        .setAccount(new Account(account.getString("email"),"com.google"))
                        .setRequestedScopes(Collections.singletonList(new Scope(GmailApi.SCOPE))).setOptOutIncludingGrantedScopes(true).build()),30,TimeUnit.SECONDS);
                    if(auth.hasResolution()||auth.getAccessToken()==null){notifyOwner("Reconnect Gmail in MTCS to resume assignment checks.");continue;}
                    if(!account.getString("email").equalsIgnoreCase(GmailApi.profile(auth.getAccessToken())))continue;
                    JSONArray messages=GmailApi.messages(auth.getAccessToken(),account.getString("label"),"").optJSONArray("messages");
                    String newest=messages==null||messages.length()==0?"":messages.getJSONObject(0).getString("id");
                    if(!newest.isEmpty()&&!newest.equals(account.optString("last")))notifyOwner("New mail is available in an assignment label. Unlock MTCS to review it.");
                    account.put("last",newest).put("checkedAt",System.currentTimeMillis());
                }
                if(!stopped)synchronized(GmailCheckJob.class){
                    // Merge only unchanged subscriptions: a disconnect during this job must stay disconnected.
                    JSONArray current=read(this);
                    for(int a=0;a<current.length();a++)for(int b=0;b<accounts.length();b++){
                        JSONObject c=current.getJSONObject(a),checked=accounts.getJSONObject(b);
                        if(c.optString("email").equals(checked.optString("email"))&&c.optString("label").equals(checked.optString("label")))c.put("last",checked.optString("last")).put("checkedAt",checked.optLong("checkedAt",0));
                    }write(this,current);
                }
            }catch(Exception e){retry=true;}
            if(!stopped)jobFinished(params,retry);
        });return true;
    }
    private void notifyOwner(String text){
        if(!DeadlineReminder.allowed(this))return;
        NotificationManager manager=getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel("mtcs-intake","Assignment checks",NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open=PendingIntent.getActivity(this,8714,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        Notification publicVersion=new Notification.Builder(this,"mtcs-intake").setSmallIcon(R.drawable.mtcs_logo).setContentTitle("MTCS").setContentText("Unlock to review pending work.").build();
        manager.notify(8714,new Notification.Builder(this,"mtcs-intake").setSmallIcon(R.drawable.mtcs_logo).setContentTitle("MTCS intake")
            .setContentText(text).setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(publicVersion).setContentIntent(open).setAutoCancel(true).build());
    }
    @Override public boolean onStopJob(JobParameters params){stopped=true;return true;}
    @Override public void onDestroy(){stopped=true;worker.shutdownNow();super.onDestroy();}
}
