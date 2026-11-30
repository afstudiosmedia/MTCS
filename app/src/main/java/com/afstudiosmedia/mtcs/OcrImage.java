package com.afstudiosmedia.mtcs;

import android.graphics.Bitmap;

/** Bounded strip/tile preprocessing: no full-image pixel or integral buffer. */
final class OcrImage {
    static int luminance(int pixel){return (((pixel>>16)&255)*77+((pixel>>8)&255)*150+(pixel&255)*29)>>8;}
    static int stretch(int gray,int low,int high){return high-low<10?gray:Math.max(0,Math.min(255,(gray-low)*255/(high-low)));}
    static boolean retry(double confidence,int chars,int smallLines,int totalLines){return chars<80||confidence>=0&&confidence<.86||totalLines>0&&smallLines*3>totalLines;}
    static double textScore(String text,double confidence){
        int meaningful=0,junk=0;for(int i=0;i<text.length();i++){char c=text.charAt(i);if(Character.isLetterOrDigit(c))meaningful++;else if(!Character.isWhitespace(c)&&",.:;/-()'\"#&".indexOf(c)<0)junk++;}
        java.util.regex.Matcher labels=java.util.regex.Pattern.compile("(?i)\\b(case|court|county|defendant|respondent|plaintiff|recipient|address|summons|service|return|date)\\b").matcher(text);int matches=0;while(labels.find())matches++;
        return meaningful*(confidence>=0?.5+.5*confidence:.8)+matches*25-junk*3;
    }
    static Bitmap prepare(Bitmap input,boolean adaptive){
        int width=input.getWidth(),height=input.getHeight(),tile=32,columns=(width+tile-1)/tile,rows=(height+tile-1)/tile;
        long[] sums=new long[columns*rows];int[] counts=new int[sums.length],histogram=new int[256],pixels=new int[width*tile];
        for(int y=0;y<height;y+=tile){int h=Math.min(tile,height-y);input.getPixels(pixels,0,width,0,y,width,h);
            for(int j=0;j<h;j++)for(int x=0;x<width;x++){int gray=luminance(pixels[j*width+x]),index=(y/tile)*columns+x/tile;sums[index]+=gray;counts[index]++;histogram[gray]++;}}
        int total=width*height,low=0,high=255,seen=0;
        for(int i=0;i<256;i++){seen+=histogram[i];if(seen>=total*.002){low=i;break;}}seen=0;
        for(int i=255;i>=0;i--){seen+=histogram[i];if(seen>=total*.02){high=i;break;}}
        Bitmap output=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888);
        for(int y=0;y<height;y+=tile){int h=Math.min(tile,height-y);input.getPixels(pixels,0,width,0,y,width,h);
            for(int j=0;j<h;j++)for(int x=0;x<width;x++){int gray=luminance(pixels[j*width+x]);if(adaptive){int index=(y/tile)*columns+x/tile;gray=gray<(int)(sums[index]/Math.max(1,counts[index]))-10?0:255;}else gray=stretch(gray,low,high);pixels[j*width+x]=0xff000000|(gray<<16)|(gray<<8)|gray;}
            output.setPixels(pixels,0,width,0,y,width,h);
        }return output;
    }
}
