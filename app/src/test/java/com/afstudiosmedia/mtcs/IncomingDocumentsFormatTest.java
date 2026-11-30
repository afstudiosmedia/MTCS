package com.afstudiosmedia.mtcs;

import org.junit.Test;
import java.nio.charset.StandardCharsets;
import static org.junit.Assert.*;

public class IncomingDocumentsFormatTest {
    @Test public void detectsActualSupportedHeaders(){
        byte[] pdf="%PDF-1.7".getBytes(StandardCharsets.US_ASCII);assertEquals("pdf",IncomingDocuments.format(pdf,pdf.length));
        assertEquals("jpg",IncomingDocuments.format(new byte[]{(byte)255,(byte)216,(byte)255,(byte)224},4));
        assertEquals("png",IncomingDocuments.format(new byte[]{(byte)137,80,78,71,13,10,26,10},8));
    }
    @Test public void rejectsArchivesHtmlAndTextDespitePossibleFilenameOrMimeClaims(){
        for(String text:new String[]{"PK\003\004word/","<html>bad","file.pdf","https://example.invalid/a.pdf","%PDFx1.7"}){
            byte[] bytes=text.getBytes(StandardCharsets.US_ASCII);assertEquals("",IncomingDocuments.format(bytes,bytes.length));
        }
    }
    @Test public void truncatedInputDoesNotUseUnreadBufferBytes(){
        byte[] bytes="%PDF-1.7".getBytes(StandardCharsets.US_ASCII);
        for(int size=0;size<5;size++)assertEquals("",IncomingDocuments.format(bytes,size));
        assertEquals("",IncomingDocuments.format(new byte[]{(byte)255,(byte)216,(byte)255},2));
        assertEquals("",IncomingDocuments.format(new byte[]{(byte)137,80,78,71,13,10,26,10},7));
    }
    @Test public void checksEveryPngSignatureByte(){
        byte[] png={(byte)137,80,78,71,13,10,26,10};
        for(int index=0;index<png.length;index++){byte[] damaged=png.clone();damaged[index]^=1;assertEquals("",IncomingDocuments.format(damaged,8));}
    }
}
