package com.afstudiosmedia.mtcs;

import android.accounts.Account;
import android.app.Activity;
import android.content.*;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;
import com.google.android.gms.auth.api.identity.*;
import com.google.android.gms.common.api.Scope;
import org.json.*;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.BiConsumer;

/** Trusted local-origin message-port controller. Tokens live only in memory. */
final class NativeIntake implements AutoCloseable {
    static final int AUTHORIZE=181, PICK=182, CAMERA=183;
    private final Activity activity;
    private final BiConsumer<String,String> reply;
    private final ExecutorService work=Executors.newSingleThreadExecutor();
    private final AddressLookup addressLookup;
    private final AuthorizationClient authorization;
    private SecureDocuments documents;
    private volatile boolean cancelled;
    private volatile int generation;
    private JSONObject pendingAuth,pendingPick;
    private CameraCapture cameraCapture;
    private final IncomingDocuments incoming=new IncomingDocuments();
    private volatile boolean importingExternal;
    private final Map<String,String> tokens=new ConcurrentHashMap<>();
    private final Map<String,Long> tokenTimes=new ConcurrentHashMap<>();
    NativeIntake(Activity activity,BiConsumer<String,String> reply){this.activity=activity;this.reply=reply;authorization=Identity.getAuthorizationClient(activity);addressLookup=new AddressLookup(activity);}
    private void result(JSONObject request,JSONObject value,String error){
        try{JSONObject response=new JSONObject().put("ticket",request.optInt("ticket")).put("result",value==null?new JSONObject():value).put("error",error==null?"":error);
            activity.runOnUiThread(()->reply.accept("intake-rpc",response.toString()));
        }catch(JSONException ignored){}
    }
    private void event(JSONObject value){activity.runOnUiThread(()->reply.accept("intake-progress",value.toString()));}
    void receiveIntent(Intent intent){incoming.accept(intent);incomingChanged();}
    void saveIncoming(android.os.Bundle state){incoming.save(state);}
    void restoreIncoming(android.os.Bundle state){incoming.restore(state);}
    private JSONObject incomingStatus()throws JSONException{return new JSONObject().put("count",incoming.count()).put("error",incoming.error());}
    private void incomingChanged(){
        activity.runOnUiThread(()->{try{reply.accept("intake-external-pending",incomingStatus().toString());}catch(JSONException ignored){}});
    }
    boolean handle(JSONObject request)throws JSONException {
        String op=request.optString("operation");if(!op.startsWith("intake-"))return false;
        if(op.equals("intake-lock")){lock();return true;}
        if(op.equals("intake-external-status")){result(request,incomingStatus(),null);return true;}
        if(op.equals("intake-external-clear")){
            if(importingExternal)result(request,null,"Wait for the current document import to finish.");
            else{incoming.clear();result(request,incomingStatus(),null);incomingChanged();}return true;
        }
        if(op.equals("intake-cancel")){cancelled=true;result(request,new JSONObject(),null);return true;}
        if(op.equals("intake-unlock")){
            byte[] key;
            try{key=Base64.decode(request.getString("key"),Base64.NO_WRAP);documents=new SecureDocuments(activity,key);Arrays.fill(key,(byte)0);cancelled=false;generation++;result(request,new JSONObject(),null);}
            catch(Exception e){result(request,null,"Document store could not be unlocked.");}return true;
        }
        if(documents==null){result(request,null,"Unlock the MTCS vault first.");return true;}
        if(op.equals("intake-address-suggest")){
            int epoch=generation;addressLookup.search(request.optString("query"),value->{if(epoch==generation&&documents!=null)result(request,value,null);});return true;
        }
        if(op.equals("intake-external-import")){
            if(importingExternal||pendingPick!=null){result(request,null,"Finish the current document selection or import first.");return true;}
            importingExternal=true;execute(request);return true;
        }
        if(op.equals("intake-connect")){authorize(request,true);return true;}
        if(op.equals("intake-disconnect")){
            String email=request.optString("email");tokens.remove(email);tokenTimes.remove(email);GmailCheckJob.remove(activity,email);
            if(request.optBoolean("revoke"))authorization.revokeAccess(RevokeAccessRequest.builder().setAccount(new Account(email,"com.google"))
                .setScopes(Collections.singletonList(new Scope(GmailApi.SCOPE))).build())
                .addOnSuccessListener(v->result(request,new JSONObject(),null))
                .addOnFailureListener(e->result(request,null,"Disconnected locally; Google revocation failed. Retry revocation or remove MTCS at myaccount.google.com/permissions."));
            else result(request,new JSONObject(),null);return true;
        }
        if(op.equals("intake-pick")||op.equals("intake-camera")){
            if(pendingPick!=null){result(request,null,"A document picker is already open.");return true;}
            pendingPick=request;
            try{
                if(op.equals("intake-camera")){
                    if(activity.checkSelfPermission(android.Manifest.permission.CAMERA)!=android.content.pm.PackageManager.PERMISSION_GRANTED){
                        activity.requestPermissions(new String[]{android.Manifest.permission.CAMERA},184);
                        return true;
                    }
                    capture(request);
                }else{
                    activity.startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                        .putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/pdf","image/jpeg","image/png"}),PICK);
                }
            }catch(Exception e){pendingPick=null;result(request,null,"No compatible document picker or camera is installed.");}return true;
        }
        String email=request.optString("email");
        if(op.equals("intake-labels")||op.equals("intake-messages")||op.equals("intake-download")){
            if(!tokens.containsKey(email)||System.currentTimeMillis()-tokenTimes.getOrDefault(email,0L)>45*60*1000L){authorize(request,false);return true;}
        }
        execute(request);return true;
    }
    private void authorize(JSONObject request,boolean select){
        if(pendingAuth!=null){result(request,null,"Finish the current Google authorization first.");return;}
        int epoch=generation;pendingAuth=request;
        AuthorizationRequest.Builder builder=AuthorizationRequest.builder().setRequestedScopes(Collections.singletonList(new Scope(GmailApi.SCOPE))).setOptOutIncludingGrantedScopes(true);
        String email=request.optString("email");
        if(!email.isEmpty())builder.setAccount(new Account(email,"com.google"));
        else builder.setPrompt(AuthorizationRequest.Prompt.SELECT_ACCOUNT);
        authorization.authorize(builder.build()).addOnSuccessListener(response->{
            if(epoch!=generation){pendingAuth=null;return;}
            if(response.hasResolution()){
                try{activity.startIntentSenderForResult(response.getPendingIntent().getIntentSender(),AUTHORIZE,null,0,0,0);}
                catch(Exception e){pendingAuth=null;result(request,null,"Google authorization could not be opened.");}
            }else{pendingAuth=null;authorized(request,response,epoch);}
        }).addOnFailureListener(e->{pendingAuth=null;if(epoch==generation)result(request,null,"Google authorization failed. Check Play services, the package/SHA-1 Android OAuth client, and the authorized test user.");});
    }
    private void authorized(JSONObject request,AuthorizationResult authorizationResult,int epoch){
        String token=authorizationResult.getAccessToken();
        if(token==null||!authorizationResult.getGrantedScopes().contains(GmailApi.SCOPE)){result(request,null,"Gmail read-only permission was not granted.");return;}
        work.execute(()->{
            try{
                String email=GmailApi.profile(token);String expected=request.optString("email");
                if(!expected.isEmpty()&&!expected.equalsIgnoreCase(email))throw new IOException("Google returned a different account. Reconnect the intended mailbox.");
                activity.runOnUiThread(()->{
                    if(epoch!=generation)return;
                    tokens.put(email,token);tokenTimes.put(email,System.currentTimeMillis());
                    if("intake-connect".equals(request.optString("operation"))){
                        try{result(request,new JSONObject().put("email",email).put("authorized",true).put("scope",GmailApi.SCOPE),null);}catch(JSONException ignored){}
                    }else execute(request);
                });
            }catch(Exception e){if(epoch==generation)result(request,null,e.getMessage());}
        });
    }
    void activityResult(int requestCode,int resultCode,Intent intent){
        if(requestCode==AUTHORIZE){
            JSONObject request=pendingAuth;pendingAuth=null;if(request==null)return;
            if(resultCode!=Activity.RESULT_OK){result(request,null,"Google authorization was cancelled or denied.");return;}
            try{authorized(request,authorization.getAuthorizationResultFromIntent(intent),generation);}catch(Exception e){result(request,null,"Google did not return usable authorization. Reconnect the account.");}return;
        }
        if(requestCode!=PICK&&requestCode!=CAMERA)return;
        JSONObject request=pendingPick;pendingPick=null;if(request==null)return;
        if(resultCode!=Activity.RESULT_OK||intent==null){result(request,null,"Document capture or selection was cancelled.");return;}
        int epoch=generation;SecureDocuments store=documents;if(store==null)return;
        cancelled=false;
        work.execute(()->{
            try{
                String id="doc-"+UUID.randomUUID(),filename="Camera document.jpg",sha;
                if(requestCode==CAMERA){
                    android.graphics.Bitmap photo=intent.getExtras()==null?null:(android.graphics.Bitmap)intent.getExtras().get("data");
                    if(photo==null)throw new IOException("Camera returned no image. Choose a full-resolution camera image from Files.");
                    try(ByteArrayOutputStream out=new ByteArrayOutputStream()){
                        photo.compress(android.graphics.Bitmap.CompressFormat.JPEG,95,out);
                        sha=store.importStream(new ByteArrayInputStream(out.toByteArray()),id,()->cancelled||epoch!=generation);
                    }finally{photo.recycle();}
                }else{
                    Uri uri=intent.getData();if(uri==null||!"content".equals(uri.getScheme()))throw new IOException("The selected document is unavailable.");
                    filename="Selected document";
                    try(android.database.Cursor cursor=activity.getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){
                        if(cursor!=null&&cursor.moveToFirst())filename=cursor.getString(0);
                    }
                    try(InputStream input=activity.getContentResolver().openInputStream(uri)){
                        if(input==null)throw new IOException("Document permission was denied.");sha=store.importStream(input,id,()->cancelled||epoch!=generation);
                    }
                }
                JSONObject job=createJob(store,id,filename,sha,request);
                if(epoch==generation)result(request,job,null);
            }catch(Exception e){if(epoch==generation)result(request,null,safeMessage(e));}
        });
    }
    void cameraPermission(){JSONObject request=pendingPick;if(request==null)return;
        if(activity.checkSelfPermission(android.Manifest.permission.CAMERA)==android.content.pm.PackageManager.PERMISSION_GRANTED)capture(request);
        else{pendingPick=null;result(request,null,"Camera permission was denied. Select an image or PDF instead.");}
    }
    private void capture(JSONObject request){
        int epoch=generation;SecureDocuments store=documents;
        cameraCapture=new CameraCapture(activity,bytes->{
            pendingPick=null;cancelled=false;
            work.execute(()->{
                try{String id="doc-"+UUID.randomUUID();String sha=store.importStream(new ByteArrayInputStream(bytes),id,()->cancelled||epoch!=generation);
                    JSONObject job=createJob(store,id,"Camera document.jpg",sha,request);if(epoch==generation)result(request,job,null);
                }catch(Exception e){if(epoch==generation)result(request,null,safeMessage(e));}
                finally{Arrays.fill(bytes,(byte)0);}
            });
        },error->{pendingPick=null;if(epoch==generation)result(request,null,error);});cameraCapture.open();
    }
    private JSONObject createJob(SecureDocuments store,String id,String name,String sha,JSONObject source)throws Exception {
        for(String jobId:store.jobs()){
            JSONObject prior=store.readJson(jobId);
            if(sha.equals(prior.optString("sha256"))){store.delete(id);if(source.optBoolean("reuseExisting"))return prior;throw new IOException("This document is already in pending or reviewed imports. Open its existing review.");}
            if(!source.optString("messageId").isEmpty()&&source.optString("email").equals(prior.optString("email"))&&source.optString("messageId").equals(prior.optString("messageId"))
                &&source.optString("attachmentId").equals(prior.optString("attachmentId"))&&source.optString("partId").equals(prior.optString("partId"))){store.delete(id);throw new IOException("This Gmail attachment has already been imported.");}
        }
        JSONObject job=new JSONObject().put("id","job-"+UUID.randomUUID()).put("documentId",id).put("filename",name).put("sha256",sha)
            .put("pages",new JSONArray()).put("ocrEdge",Math.max(1000,Math.min(3200,source.optInt("ocrEdge",2400)))).put("total",0).put("state","pending").put("createdAt",System.currentTimeMillis());
        for(String field:new String[]{"email","messageId","attachmentId","partId","clientId","batchId","importSource"})job.put(field,source.optString(field));
        store.writeJson(job.getString("id"),job);return job;
    }
    private JSONObject importShared(SecureDocuments store,Uri uri,JSONObject request,int epoch)throws Exception {
        String id="doc-"+UUID.randomUUID();
        try {
            String filename="";
            try(android.database.Cursor cursor=activity.getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){
                if(cursor!=null&&cursor.moveToFirst()&&!cursor.isNull(0))filename=cursor.getString(0);
            }catch(RuntimeException metadataUnavailable){/* The stream grant may still be valid. */}
            String sha,format;
            InputStream raw=activity.getContentResolver().openInputStream(uri);
            if(raw==null)throw new IOException("The source app did not provide a readable document. Share it again from Files.");
            try(BufferedInputStream input=new BufferedInputStream(raw)){
                input.mark(16);byte[] prefix=new byte[8];int size=0,n;
                while(size<prefix.length&&(n=input.read(prefix,size,prefix.length-size))>0)size+=n;
                input.reset();format=IncomingDocuments.format(prefix,size);
                if(format.isEmpty())throw new IOException("Unsupported attachment. MTCS can import PDF, JPEG, and PNG documents.");
                sha=store.importStream(input,id,()->cancelled||epoch!=generation);
            }
            if(cancelled||epoch!=generation)throw new IOException("Import paused because the vault was locked. Unlock MTCS and retry the shared document.");
            if(filename==null||filename.trim().isEmpty())filename="Shared document."+format;
            filename=filename.replaceAll("[\\r\\n\\x00]"," ").trim();if(filename.length()>200)filename=filename.substring(0,200);
            JSONObject source=new JSONObject().put("reuseExisting",true).put("ocrEdge",request.optInt("ocrEdge",2400)).put("importSource","android-open-or-share");
            return createJob(store,id,filename,sha,source);
        }catch(Exception failure){
            try{store.delete(id);}catch(IOException ignored){}
            if(failure instanceof SecurityException)throw new IOException("The source app's document permission expired or was denied. Open the attachment in Files and share it with MTCS again.");
            // Provider exceptions can contain confidential URI/path details.
            if(failure instanceof FileNotFoundException)throw new IOException("The shared document is no longer available. Share it with MTCS again from the source app.");
            if(failure instanceof IOException){
                String message=failure.getMessage();
                if(message!=null&&(message.startsWith("Unsupported attachment.")||message.startsWith("Import paused")||message.startsWith("Document exceeds")||message.startsWith("Insufficient private")||message.startsWith("Processing cancelled")||message.startsWith("The source app did not provide")))throw failure;
            }
            throw new IOException("The shared document could not be imported. Reopen it in the source app and share it again.");
        }
    }
    private void execute(JSONObject request){
        int epoch=generation;SecureDocuments store=documents;
        String token=tokens.get(request.optString("email"));
        work.execute(()->{
            if(epoch!=generation){if("intake-external-import".equals(request.optString("operation")))importingExternal=false;return;}
            try{
                String op=request.getString("operation");JSONObject value=new JSONObject();
                switch(op){
                    case "intake-external-import" -> {
                        cancelled=false;JSONArray jobs=new JSONArray();String error="";
                        try{
                            for(Uri uri:incoming.snapshot()){
                                if(epoch!=generation)break;
                                try{JSONObject job=importShared(store,uri,request,epoch);incoming.remove(uri);jobs.put(job);}
                                catch(Exception failure){error=safeMessage(failure);break;}
                            }
                            value.put("jobs",jobs).put("remaining",incoming.count()).put("importError",error);
                        }finally{importingExternal=false;incomingChanged();}
                    }
                    case "intake-labels" -> value.put("labels",GmailApi.labels(token));
                    case "intake-messages" -> {
                        JSONObject list=GmailApi.messages(token,request.optString("label","INBOX"),request.optString("cursor"));
                        JSONArray messages=list.optJSONArray("messages"),rows=new JSONArray();
                        if(messages!=null)for(int i=0;i<messages.length();i++){
                            if(epoch!=generation)return;
                            if(!tokens.containsKey(request.optString("email")))throw new IOException("This Gmail account was disconnected.");
                            JSONObject message=GmailApi.message(token,messages.getJSONObject(i).getString("id")),payload=message.getJSONObject("payload");
                            JSONArray attachments=new JSONArray();StringBuilder body=new StringBuilder();GmailApi.parts(payload,attachments,body);
                            JSONObject row=new JSONObject().put("id",message.getString("id")).put("attachments",attachments).put("text",body.toString()).put("date",message.optString("internalDate"));
                            JSONArray headers=payload.optJSONArray("headers");if(headers!=null)for(int h=0;h<headers.length();h++){
                                JSONObject header=headers.getJSONObject(h);if("subject".equalsIgnoreCase(header.optString("name")))row.put("subject",header.optString("value"));
                                if("from".equalsIgnoreCase(header.optString("name")))row.put("from",header.optString("value"));
                            }rows.put(row);
                        }
                        value.put("messages",rows).put("cursor",list.optString("nextPageToken"));
                    }
                    case "intake-download" -> {
                        cancelled=false;String id="doc-"+UUID.randomUUID(),sha;
                        if(!request.optString("attachmentId").isEmpty())sha=GmailApi.attachment(token,request.getString("messageId"),request.getString("attachmentId"),store,id,()->cancelled||epoch!=generation||!tokens.containsKey(request.optString("email")));
                        else{
                            JSONObject part=GmailApi.findPart(GmailApi.message(token,request.getString("messageId")).getJSONObject("payload"),request.getString("partId"));
                            if(part==null)throw new IOException("The selected attachment is missing.");
                            byte[] bytes=Base64.decode(part.getJSONObject("body").getString("data"),Base64.URL_SAFE);
                            sha=store.importStream(new ByteArrayInputStream(bytes),id,()->cancelled||epoch!=generation);
                        }
                        value=createJob(store,id,request.optString("filename","Gmail document"),sha,request);
                    }
                    case "intake-jobs" -> {JSONArray rows=new JSONArray();for(String id:store.jobs()){
                        JSONObject job=store.readJson(id),summary=new JSONObject();
                        for(String field:new String[]{"id","documentId","filename","sha256","clientId","total","state","createdAt","error"})if(job.has(field))summary.put(field,job.get(field));
                        summary.put("completed",job.getJSONArray("pages").length());rows.put(summary);
                    }value.put("jobs",rows);}
                    case "intake-job" -> value=store.readJson(request.getString("id"));
                    case "intake-delete-job" -> {
                        String jobId=request.getString("id"),documentId=request.getString("documentId");
                        if(!jobId.startsWith("job-")||!documentId.startsWith("doc-"))throw new IOException("Invalid document identity.");
                        if(store.exists(jobId)&&!store.readJson(jobId).getString("documentId").equals(documentId))throw new IOException("Document identity changed. Reopen the document list.");
                        boolean shared=false;for(String other:store.jobs())if(!other.equals(jobId)&&store.readJson(other).optString("documentId").equals(documentId)){shared=true;break;}
                        store.delete(jobId);if(!shared)store.delete(documentId);
                        value.put("deleted",true).put("originalRetained",shared);
                    }
                    case "intake-process", "intake-reprocess" -> {
                        cancelled=false;JSONObject job=store.readJson(request.getString("id"));job.put("state","processing").remove("error");
                        if(op.equals("intake-reprocess")){job.put("pages",new JSONArray()).put("ocrEdge",Math.max(1600,Math.min(3200,request.optInt("ocrEdge",3200))));store.writeJson(job.getString("id"),job);}
                        try{
                            OfflineOcr.process(store,job,()->cancelled||epoch!=generation,updated->{
                                store.writeJson(updated.getString("id"),updated);
                                if(epoch==generation)event(new JSONObject().put("id",updated.getString("id")).put("done",updated.getJSONArray("pages").length()).put("total",updated.optInt("total")).put("state",updated.optString("state")));
                            });
                        }catch(Exception e){job.put("state","paused").put("error",safeMessage(e));if(epoch==generation)store.writeJson(job.getString("id"),job);throw e;}
                        value=job;
                    }
                    case "intake-save-job" -> {
                        JSONObject job=store.readJson(request.getString("id"));job.put("state",request.optString("state","reviewed"));if(request.has("clientId")){if(!job.has("sourceClientId"))job.put("sourceClientId",job.optString("clientId"));job.put("clientId",request.getString("clientId"));}if(request.has("reviewRows"))job.put("reviewRows",request.getJSONArray("reviewRows"));if(request.has("reviewConfig"))job.put("reviewConfig",request.getJSONObject("reviewConfig"));store.writeJson(job.getString("id"),job);value=job;
                    }
                    case "intake-preview" -> value.put("image",OfflineOcr.preview(store,request.getString("documentId"),request.getInt("page")));
                    case "intake-read-field" -> value=OfflineOcr.readField(store,request.getString("documentId"),request.getInt("page"),request.getJSONArray("box"),request.optInt("rotation"),()->epoch!=generation);
                    case "intake-print" -> {
                        String document=request.getString("documentId");JSONArray pages=request.getJSONArray("pages");
                        activity.runOnUiThread(()->NativePacketPrinter.print(activity,store,document,pages));
                    }
                    case "intake-background" -> {
                        GmailCheckJob.configure(activity,request);value.put("enabled",request.optBoolean("enabled"));
                    }
                    default -> throw new IOException("Unknown native intake operation.");
                }
                if(epoch==generation)result(request,value,null);
            }catch(Exception e){
                if(e instanceof GmailApi.Failure failure&&failure.status==401&&token!=null){
                    authorization.clearToken(ClearTokenRequest.builder().setToken(token).build());
                    activity.runOnUiThread(()->{tokens.remove(request.optString("email"));tokenTimes.remove(request.optString("email"));});
                }
                if(epoch==generation)result(request,null,safeMessage(e));
            }
        });
    }
    static String safeMessage(Exception e){return e instanceof IOException?e.getMessage():"Processing failed. Check document format, authorization, and available storage, then retry.";}
    void lock(){if(cameraCapture!=null){cameraCapture.close();cameraCapture=null;}generation++;cancelled=true;tokens.clear();tokenTimes.clear();pendingAuth=null;pendingPick=null;SecureDocuments previous=documents;documents=null;if(previous!=null)work.execute(previous::close);}
    @Override public void close(){lock();addressLookup.close();work.shutdown();}
}
