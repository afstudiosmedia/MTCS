package com.afstudiosmedia.mtcs;

import android.util.Base64;
import android.util.Base64InputStream;
import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;

/** All Gmail operations are GET. OAuth revocation is handled by Google's AuthorizationClient. */
final class GmailApi {
    static final String SCOPE="https://www.googleapis.com/auth/gmail.readonly";
    interface Transport { HttpURLConnection open(URL url)throws IOException; }
    static Transport transport=url->(HttpURLConnection)url.openConnection();
    static final class Failure extends IOException {
        final int status;
        Failure(int status){super(switch(status){case 401->"Google authorization expired. Reconnect this account.";case 403->"Gmail permission was denied. Check the test user, Gmail API, and read-only consent.";case 429->"Gmail rate limit reached. Retry later.";default->"Gmail request failed (HTTP "+status+"). Retry when the connection is available.";});this.status=status;}
    }
    private static HttpURLConnection connect(String token,String path)throws IOException {
        if(token==null||token.isEmpty())throw new IOException("Connect a Google account first.");
        URL url=new URL("https://gmail.googleapis.com/gmail/v1/users/me/"+path);
        HttpURLConnection connection=transport.open(url);
        connection.setRequestMethod("GET");connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(20000);connection.setReadTimeout(30000);
        connection.setRequestProperty("Authorization","Bearer "+token);
        connection.setRequestProperty("Accept","application/json");
        int code=connection.getResponseCode();
        if(code!=200){connection.disconnect();throw new Failure(code);}
        return connection;
    }
    static String encode(String value){try{return URLEncoder.encode(value,"UTF-8");}catch(Exception e){throw new IllegalArgumentException();}}
    static JSONObject get(String token,String path)throws Exception {
        HttpURLConnection connection=connect(token,path);
        try(InputStream input=connection.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] buffer=new byte[8192];int n;
            while((n=input.read(buffer))!=-1){if(out.size()+n>6*1024*1024)throw new IOException("Gmail response is too large. Choose a narrower label.");out.write(buffer,0,n);}
            return new JSONObject(out.toString("UTF-8"));
        }finally{connection.disconnect();}
    }
    static String profile(String token)throws Exception{return get(token,"profile").getString("emailAddress");}
    static JSONArray labels(String token)throws Exception{return get(token,"labels").optJSONArray("labels");}
    static JSONObject messages(String token,String label,String cursor)throws Exception {
        return get(token,"messages?maxResults=25&labelIds="+encode(label)+(cursor.isEmpty()?"":"&pageToken="+encode(cursor)));
    }
    static JSONObject message(String token,String id)throws Exception {
        return get(token,"messages/"+encode(id)+"?format=full");
    }
    static void parts(JSONObject part,JSONArray attachments,StringBuilder text)throws JSONException {
        StringBuilder html=new StringBuilder();collectParts(part,attachments,text,html);
        if(text.length()==0&&html.length()>0){
            String clean=html.toString().replaceAll("(?is)<(script|style)[^>]*>.*?</\\1>","");
            text.append(android.text.Html.fromHtml(clean,android.text.Html.FROM_HTML_MODE_LEGACY).toString());
            if(text.length()>120000)text.setLength(120000);
        }
    }
    private static void collectParts(JSONObject part,JSONArray attachments,StringBuilder text,StringBuilder html)throws JSONException {
        String mime=part.optString("mimeType"),name=part.optString("filename");JSONObject body=part.optJSONObject("body");
        if(body!=null){
            boolean document="application/pdf".equals(mime)||mime.startsWith("image/")||name.toLowerCase(java.util.Locale.ROOT).matches(".*\\.(pdf|png|jpe?g)$");
            if(document&&(body.has("attachmentId")||body.has("data")))attachments.put(new JSONObject().put("attachmentId",body.optString("attachmentId"))
                .put("partId",part.optString("partId")).put("filename",name.isEmpty()?"document":name).put("mimeType",mime).put("size",body.optLong("size")));
            else if(("text/plain".equals(mime)||"text/html".equals(mime))&&body.has("data")){
                StringBuilder target="text/plain".equals(mime)?text:html;
                if(target.length()<120000)try{
                    String decoded=new String(java.util.Base64.getUrlDecoder().decode(body.getString("data")),StandardCharsets.UTF_8);
                    target.append(decoded,0,Math.min(decoded.length(),120000-target.length()));
                    if(target.length()<120000)target.append('\n');
                }catch(IllegalArgumentException ignored){}
            }
        }
        JSONArray children=part.optJSONArray("parts");if(children!=null)for(int i=0;i<children.length();i++)collectParts(children.getJSONObject(i),attachments,text,html);
    }
    static JSONObject findPart(JSONObject part,String partId)throws JSONException {
        if(partId.equals(part.optString("partId")))return part;
        JSONArray children=part.optJSONArray("parts");if(children!=null)for(int i=0;i<children.length();i++){JSONObject found=findPart(children.getJSONObject(i),partId);if(found!=null)return found;}
        return null;
    }
    static String attachment(String token,String message,String attachment,SecureDocuments documents,String id,java.util.function.BooleanSupplier cancelled)throws Exception {
        HttpURLConnection connection=connect(token,"messages/"+encode(message)+"/attachments/"+encode(attachment));
        try(InputStream raw=new BufferedInputStream(connection.getInputStream())) {
            // Gmail base64url data contains no JSON escapes. Locate the data value without buffering it.
            String marker="\"data\"";int matched=0,c,header=0;
            while((c=raw.read())!=-1){if(++header>8192)throw new IOException("Invalid Gmail attachment response.");matched=c==marker.charAt(matched)?matched+1:(c=='\"'?1:0);if(matched==marker.length())break;}
            if(c<0)throw new IOException("Gmail attachment data is missing.");
            do{c=raw.read();}while(c>=0&&Character.isWhitespace(c));if(c!=':')throw new IOException("Invalid attachment response.");
            do{c=raw.read();}while(c>=0&&Character.isWhitespace(c));if(c!='\"')throw new IOException("Invalid attachment encoding.");
            InputStream value=new InputStream(){
                boolean ended;
                @Override public int read()throws IOException{if(ended)return -1;int n=raw.read();if(n=='\"'){ended=true;return -1;}if(n<0)throw new IOException("Interrupted Gmail download.");if(!(n>='A'&&n<='Z'||n>='a'&&n<='z'||n>='0'&&n<='9'||n=='-'||n=='_'||n=='='))throw new IOException("Invalid Gmail base64 data.");return n;}
            };
            try(Base64InputStream decoded=new Base64InputStream(value,Base64.URL_SAFE|Base64.NO_WRAP)){return documents.importStream(decoded,id,cancelled);}
        }finally{connection.disconnect();}
    }
}
