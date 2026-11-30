package com.afstudiosmedia.mtcs;
import org.junit.Test;
import static org.junit.Assert.*;
public class OcrImageTest {
 @Test public void grayscaleAndContrastPreserveExtremes(){assertEquals(255,OcrImage.luminance(0xffffffff));assertEquals(0,OcrImage.luminance(0xff000000));assertEquals(0,OcrImage.stretch(100,120,220));assertEquals(255,OcrImage.stretch(240,120,220));assertEquals(127,OcrImage.stretch(170,120,220));assertEquals(160,OcrImage.stretch(160,150,155));}
 @Test public void retriesTargetLowQualitySparseOrSmallText(){assertTrue(OcrImage.retry(.7,500,0,10));assertTrue(OcrImage.retry(.99,40,0,2));assertTrue(OcrImage.retry(.99,500,8,10));assertFalse(OcrImage.retry(.95,500,1,10));}
 @Test public void rotationScorePenalizesJunkAndRewardsReadableFieldAnchors(){assertTrue(OcrImage.textScore("Case Court County Respondent Address",.9)>OcrImage.textScore("{}[]{}[]{}[]{}[]{}[]{}[]{}[]{}[]",.9));assertTrue(OcrImage.textScore("Case: 26-ONE Respondent: Morgan",.95)>OcrImage.textScore("Case: 26-ONE Respondent: Morgan",.3));}
}
