package com.afstudiosmedia.mtcs;

import android.content.Context;
import android.os.*;
import android.os.storage.StorageManager;
import android.system.ErrnoException;
import android.system.OsConstants;
import android.util.AtomicFile;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import javax.crypto.*;
import javax.crypto.spec.*;

/** Chunk-authenticated documents; only one 256 KiB plaintext chunk is needed for random reads. */
final class SecureDocuments implements AutoCloseable {
    static final int CHUNK = 256 * 1024;
    static final long MAX_DOCUMENT = 512L * 1024 * 1024;
    private static final int MAGIC = 0x4d544332;
    private final File directory;
    private final StorageManager storage;
    private final HandlerThread callbacks = new HandlerThread("mtcs-encrypted-pages");
    private volatile byte[] key;
    SecureDocuments(Context context, byte[] secret) throws IOException {
        if(secret.length != 32) throw new IOException("Invalid document encryption key.");
        key = secret.clone();
        String namespace;
        try { namespace=OfflineOcr.hex(MessageDigest.getInstance("SHA-256").digest(secret)); }
        catch(GeneralSecurityException e){throw new IOException(e);}
        directory = new File(new File(context.getNoBackupFilesDir(), "documents-v2"),namespace);
        if(!directory.isDirectory() && !directory.mkdirs()) throw new IOException("Private storage is unavailable.");
        storage = context.getSystemService(StorageManager.class);
        callbacks.start();
    }
    File directory() { return directory; }
    private File path(String id) throws IOException {
        if(!id.matches("[a-zA-Z0-9-]{1,100}")) throw new IOException("Invalid document identifier.");
        return new File(directory,id);
    }
    private byte[] crypt(int mode, byte[] iv, byte[] input, String id, int index) throws IOException {
        byte[] current = key;
        if(current == null) throw new IOException("Unlock the vault before reading documents.");
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(mode,new SecretKeySpec(current,"AES"),new GCMParameterSpec(128,iv));
            cipher.updateAAD((id+":"+index).getBytes(StandardCharsets.UTF_8));
            return cipher.doFinal(input);
        } catch(GeneralSecurityException e) { throw new IOException("Encrypted document authentication failed."); }
    }
    synchronized String importStream(InputStream input, String id, java.util.function.BooleanSupplier cancelled) throws IOException {
        AtomicFile destination = new AtomicFile(path(id));
        FileOutputStream output = destination.startWrite();
        MessageDigest digest;
        try { digest=MessageDigest.getInstance("SHA-256"); } catch(Exception e) { throw new IOException(e); }
        try {
            DataOutputStream out = new DataOutputStream(output);
            out.writeInt(MAGIC);
            byte[] buffer = new byte[CHUNK]; long total=0; int index=0;
            while(true) {
                if(cancelled.getAsBoolean()) throw new IOException("Processing cancelled. Retry the import.");
                int size=0, count;
                while(size<buffer.length && (count=input.read(buffer,size,buffer.length-size))!=-1) size+=count;
                if(size==0) break;
                total+=size;
                if(total>MAX_DOCUMENT) throw new IOException("Document exceeds 512 MiB. Split the source PDF before retrying.");
                if(directory.getUsableSpace()<2L*CHUNK) throw new IOException("Insufficient private device storage.");
                digest.update(buffer,0,size);
                writeChunk(out,id,index++,Arrays.copyOf(buffer,size));
            }
            writeChunk(out,id,index,new byte[0]); // authenticated end marker detects truncation
            out.flush(); destination.finishWrite(output);
            return OfflineOcr.hex(digest.digest());
        } catch(Throwable e) { destination.failWrite(output); if(e instanceof IOException io) throw io; throw new IOException(e); }
    }
    private void writeChunk(DataOutputStream out,String id,int index,byte[] bytes) throws IOException {
        byte[] iv=new byte[12];new SecureRandom().nextBytes(iv);
        byte[] encrypted=crypt(Cipher.ENCRYPT_MODE,iv,bytes,id,index);
        out.writeInt(encrypted.length);out.write(iv);out.write(encrypted);
    }
    void writeJson(String id, org.json.JSONObject value) throws IOException {
        byte[] encoded=value.toString().getBytes(StandardCharsets.UTF_8);
        if(encoded.length>8*1024*1024)throw new IOException("Recognition metadata exceeds 8 MiB. Split this document before continuing.");
        importStream(new ByteArrayInputStream(encoded),id,()->false);
    }
    org.json.JSONObject readJson(String id) throws Exception {
        try(InputStream in=openStream(id)) {
            ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] b=new byte[8192];int n;
            while((n=in.read(b))!=-1) { if(out.size()+n>8*1024*1024) throw new IOException("Document metadata exceeds 8 MiB.");out.write(b,0,n); }
            return new org.json.JSONObject(out.toString("UTF-8"));
        }
    }
    List<String> jobs() {
        String[] names=directory.list((dir,name)->name.startsWith("job-")&&!name.contains("."));
        return names==null?Collections.emptyList():Arrays.asList(names);
    }
    InputStream openStream(String id) throws IOException {
        Reader reader=new Reader(id);
        return new InputStream() {
            long position;
            @Override public int read() throws IOException { byte[] b=new byte[1];return read(b,0,1)<0?-1:b[0]&255; }
            @Override public int read(byte[] b,int off,int len)throws IOException {
                int n=reader.read(position,b,off,len);if(n>0)position+=n;return n==0?-1:n;
            }
            @Override public void close()throws IOException {reader.close();}
        };
    }
    ParcelFileDescriptor descriptor(String id) throws IOException {
        Reader reader=new Reader(id);
        try {
            return storage.openProxyFileDescriptor(ParcelFileDescriptor.MODE_READ_ONLY,new ProxyFileDescriptorCallback(){
                @Override public long onGetSize(){return reader.length;}
                @Override public int onRead(long offset,int size,byte[] data)throws ErrnoException {
                    try {return reader.read(offset,data,0,size);}catch(IOException e){throw new ErrnoException("encrypted read",OsConstants.EIO);}
                }
                @Override public void onRelease(){try{reader.close();}catch(IOException ignored){}}
            },new Handler(callbacks.getLooper()));
        }catch(IOException|RuntimeException e){reader.close();throw e;}
    }
    final class Reader implements AutoCloseable {
        final RandomAccessFile file; final String id; final List<Long> offsets=new ArrayList<>();long length;
        int cached=-1;byte[] plaintext;
        Reader(String id)throws IOException {
            this.id=id;file=new RandomAccessFile(path(id),"r");
            try {
                if(file.readInt()!=MAGIC)throw new IOException("Unsupported encrypted document.");
                boolean end=false;int index=0;
                while(file.getFilePointer()<file.length()) {
                    long offset=file.getFilePointer();int size=file.readInt();
                    if(size<16||size>CHUNK+16||file.getFilePointer()+12+size>file.length())throw new IOException("Damaged encrypted document.");
                    if(size==16){byte[] iv=new byte[12];file.readFully(iv);byte[] data=new byte[size];file.readFully(data);crypt(Cipher.DECRYPT_MODE,iv,data,id,index);end=true;break;}
                    if(length%CHUNK!=0)throw new IOException("Invalid chunk sequence.");
                    offsets.add(offset);length+=size-16;file.seek(file.getFilePointer()+12+size);index++;
                }
                if(!end||file.getFilePointer()!=file.length())throw new IOException("Truncated encrypted document.");
            }catch(IOException e){file.close();throw e;}
        }
        synchronized int read(long position,byte[] data,int off,int size)throws IOException {
            if(position<0)throw new IOException("Invalid offset.");
            int count=(int)Math.min(size,Math.max(0,length-position)),done=0;
            while(done<count){
                int index=(int)(position/CHUNK),within=(int)(position%CHUNK);
                if(cached!=index){file.seek(offsets.get(index));int n=file.readInt();byte[] iv=new byte[12];file.readFully(iv);byte[] encrypted=new byte[n];file.readFully(encrypted);plaintext=crypt(Cipher.DECRYPT_MODE,iv,encrypted,id,index);cached=index;}
                int n=Math.min(count-done,plaintext.length-within);System.arraycopy(plaintext,within,data,off+done,n);position+=n;done+=n;
            }
            return done;
        }
        public void close()throws IOException{if(plaintext!=null)Arrays.fill(plaintext,(byte)0);file.close();}
    }
    boolean exists(String id)throws IOException{return path(id).exists();}
    void delete(String id)throws IOException {File file=path(id);new AtomicFile(file).delete();if(file.exists()||new File(file.getPath()+".bak").exists())throw new IOException("Document could not be deleted. Retry from Document Scanner.");}
    @Override public void close(){byte[] previous=key;key=null;if(previous!=null)Arrays.fill(previous,(byte)0);callbacks.quitSafely();}
}
