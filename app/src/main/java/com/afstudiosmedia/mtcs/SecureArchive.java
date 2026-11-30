package com.afstudiosmedia.mtcs;

import android.content.Context;
import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.zip.*;
import org.json.JSONObject;

/** Portable archive: vault envelope plus already encrypted files. No document plaintext on disk. */
final class SecureArchive {
    static final long MAX_TOTAL=4L*1024*1024*1024;
    static void export(Context context,OutputStream destination,String vault)throws IOException {
        try(ZipOutputStream zip=new ZipOutputStream(new BufferedOutputStream(destination))){
            zip.setLevel(0);zip.putNextEntry(new ZipEntry("vault.json"));zip.write(vault.getBytes(java.nio.charset.StandardCharsets.UTF_8));zip.closeEntry();
            File root=new File(context.getNoBackupFilesDir(),"documents-v2");File[] namespaces=root.listFiles();long total=0;
            if(namespaces!=null)for(File namespace:namespaces){
                if(!namespace.isDirectory()||!namespace.getName().matches("[a-f0-9]{64}"))continue;
                File[] files=namespace.listFiles();if(files==null)continue;
                for(File file:files){
                    if(!file.isFile()||!file.getName().matches("(?:doc|job)-[a-zA-Z0-9-]{1,90}"))continue;
                    total+=file.length();if(total>MAX_TOTAL)throw new IOException("Encrypted document backup exceeds 4 GiB. Export smaller archives.");
                    zip.putNextEntry(new ZipEntry("documents/"+namespace.getName()+"/"+file.getName()));
                    try(InputStream input=new FileInputStream(file)){copy(input,zip,file.length()+1);}
                    zip.closeEntry();
                }
            }
        }
    }
    static final class Staged {
        final File root;final String vault;
        Staged(File root,String vault){this.root=root;this.vault=vault;}
    }
    static Staged stage(Context context,InputStream source)throws Exception {
        File root=new File(context.getNoBackupFilesDir(),"restore-"+UUID.randomUUID());if(!root.mkdirs())throw new IOException("Restore storage unavailable.");
        String vault=null;long total=0;int entries=0;Set<String> seen=new HashSet<>();
        try(ZipInputStream zip=new ZipInputStream(new BufferedInputStream(source))){
            ZipEntry entry;
            while((entry=zip.getNextEntry())!=null){
                String name=entry.getName();
                if(++entries>12000||!seen.add(name)||entry.isDirectory())throw new IOException("Invalid or repeated archive entry.");
                if(name.equals("vault.json")){
                    ByteArrayOutputStream out=new ByteArrayOutputStream();copy(zip,out,25L*1024*1024);vault=out.toString("UTF-8");
                }else{
                    if(!name.matches("documents/[a-f0-9]{64}/(?:doc|job)-[a-zA-Z0-9-]{1,90}"))throw new IOException("Unsupported encrypted document archive.");
                    File file=new File(root,name);if(!file.getParentFile().isDirectory()&&!file.getParentFile().mkdirs())throw new IOException("Restore storage unavailable.");
                    long size;try(OutputStream out=new FileOutputStream(file)){size=copy(zip,out,SecureDocuments.MAX_DOCUMENT+1024*1024);}
                    total+=size;if(total>MAX_TOTAL||root.getUsableSpace()<1024*1024)throw new IOException("Insufficient space or encrypted archive exceeds 4 GiB.");
                }
                zip.closeEntry();
            }
            if(vault==null||!"mtcs-vault-v1".equals(new JSONObject(vault).optString("format")))throw new IOException("Encrypted vault is missing from the archive.");
            return new Staged(root,vault);
        }catch(Exception e){delete(root);throw e;}
    }
    static void commit(Context context,Staged staged)throws IOException {
        if(staged==null)return;
        File root=new File(staged.root,"documents");File[] namespaces=root.listFiles();
        if(namespaces!=null)for(File namespace:namespaces){
            File target=new File(new File(context.getNoBackupFilesDir(),"documents-v2"),namespace.getName());if(!target.isDirectory()&&!target.mkdirs())throw new IOException("Document restore storage unavailable.");
            File[] files=namespace.listFiles();if(files==null)continue;
            for(File file:files){
                File destination=new File(target,file.getName());
                // Preserve newer local encrypted files. Originals are immutable and IDs are random.
                if(!destination.exists()&&!file.renameTo(destination))throw new IOException("Document restore interrupted. Retry this encrypted archive.");
            }
        }
        delete(staged.root);
    }
    static long copy(InputStream input,OutputStream output,long limit)throws IOException {
        byte[] buffer=new byte[65536];int n;long total=0;
        while((n=input.read(buffer))!=-1){total+=n;if(total>limit)throw new IOException("Archive entry exceeds its safe size limit.");output.write(buffer,0,n);}return total;
    }
    static void delete(File file){File[] children=file.listFiles();if(children!=null)for(File child:children)delete(child);file.delete();}
}
