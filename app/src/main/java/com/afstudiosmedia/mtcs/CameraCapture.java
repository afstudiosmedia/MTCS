package com.afstudiosmedia.mtcs;

import android.Manifest;
import android.app.*;
import android.content.pm.PackageManager;
import android.graphics.*;
import android.hardware.camera2.*;
import android.media.ImageReader;
import android.os.*;
import android.util.Size;
import android.view.*;
import android.widget.*;
import java.nio.ByteBuffer;
import java.util.*;
import java.util.function.Consumer;

/** Full-resolution camera capture goes from ImageReader memory straight into the encrypted store. */
final class CameraCapture implements AutoCloseable {
    private final Activity activity;private final Consumer<byte[]> success;private final Consumer<String> failure;
    private Dialog dialog;private TextureView preview;private CameraDevice camera;private CameraCaptureSession session;private ImageReader reader;
    private HandlerThread thread;private Handler handler;private boolean completed;private String cameraId;private int sensor;
    CameraCapture(Activity activity,Consumer<byte[]> success,Consumer<String> failure){this.activity=activity;this.success=success;this.failure=failure;}
    void open(){
        if(activity.checkSelfPermission(Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED){failure.accept("Grant Camera permission in Android settings, then retry.");return;}
        thread=new HandlerThread("mtcs-camera");thread.start();handler=new Handler(thread.getLooper());
        dialog=new Dialog(activity);LinearLayout layout=new LinearLayout(activity);layout.setOrientation(LinearLayout.VERTICAL);layout.setPadding(16,16,16,16);layout.setBackgroundColor(0xff0b111a);
        TextView instructions=new TextView(activity);instructions.setText("Fill the frame with the document. Hold steady, then capture.");instructions.setTextColor(0xffffffff);layout.addView(instructions);
        preview=new TextureView(activity);layout.addView(preview,new LinearLayout.LayoutParams(-1,0,1));
        Button capture=new Button(activity);capture.setText("Capture document");layout.addView(capture);capture.setOnClickListener(v->capture());
        Button cancel=new Button(activity);cancel.setText("Cancel");layout.addView(cancel);cancel.setOnClickListener(v->{failure.accept("Camera capture cancelled.");close();});
        if(android.os.Build.VERSION.SDK_INT>=30)layout.setOnApplyWindowInsetsListener((view,insets)->{android.graphics.Insets safe=insets.getInsets(android.view.WindowInsets.Type.systemBars());view.setPadding(16+safe.left,16+safe.top,16+safe.right,16+safe.bottom);return insets;});
        dialog.setContentView(layout);dialog.setOnCancelListener(v->{failure.accept("Camera capture cancelled.");close();});dialog.show();dialog.getWindow().setLayout(-1,-1);dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        preview.setSurfaceTextureListener(new TextureView.SurfaceTextureListener(){
            public void onSurfaceTextureAvailable(SurfaceTexture texture,int w,int h){start(texture);}
            public void onSurfaceTextureSizeChanged(SurfaceTexture texture,int w,int h){}
            public boolean onSurfaceTextureDestroyed(SurfaceTexture texture){return true;}
            public void onSurfaceTextureUpdated(SurfaceTexture texture){}
        });
    }
    private void start(SurfaceTexture texture){
        if(activity.checkSelfPermission(Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED){fail();return;}
        try{
            CameraManager manager=activity.getSystemService(CameraManager.class);
            for(String id:manager.getCameraIdList()){
                CameraCharacteristics info=manager.getCameraCharacteristics(id);Integer facing=info.get(CameraCharacteristics.LENS_FACING);
                if(facing!=null&&facing==CameraCharacteristics.LENS_FACING_BACK){cameraId=id;break;}
            }
            if(cameraId==null)throw new Exception();
            CameraCharacteristics info=manager.getCameraCharacteristics(cameraId);sensor=info.get(CameraCharacteristics.SENSOR_ORIENTATION);
            android.hardware.camera2.params.StreamConfigurationMap map=info.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            Size best=null;for(Size size:map.getOutputSizes(ImageFormat.JPEG))if(size.getWidth()*size.getHeight()<=8_000_000&&(best==null||size.getWidth()*size.getHeight()>best.getWidth()*best.getHeight()))best=size;
            if(best==null)best=map.getOutputSizes(ImageFormat.JPEG)[0];
            reader=ImageReader.newInstance(best.getWidth(),best.getHeight(),ImageFormat.JPEG,2);
            reader.setOnImageAvailableListener(source->{
                try(android.media.Image image=source.acquireLatestImage()){
                    if(image==null||completed)return;ByteBuffer buffer=image.getPlanes()[0].getBuffer();byte[] bytes=new byte[buffer.remaining()];buffer.get(bytes);completed=true;
                    activity.runOnUiThread(()->{close();success.accept(bytes);});
                }catch(Exception e){fail();}
            },handler);
            Size previewSize=map.getOutputSizes(SurfaceTexture.class)[0];for(Size size:map.getOutputSizes(SurfaceTexture.class))if(size.getWidth()<=1920){previewSize=size;break;}
            texture.setDefaultBufferSize(previewSize.getWidth(),previewSize.getHeight());
            manager.openCamera(cameraId,new CameraDevice.StateCallback(){
                @Override public void onOpened(CameraDevice device){camera=device;try{
                    Surface surface=new Surface(texture);CaptureRequest.Builder request=camera.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);request.addTarget(surface);request.set(CaptureRequest.CONTROL_AF_MODE,CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE);
                    camera.createCaptureSession(Arrays.asList(surface,reader.getSurface()),new CameraCaptureSession.StateCallback(){
                        @Override public void onConfigured(CameraCaptureSession configured){session=configured;try{session.setRepeatingRequest(request.build(),null,handler);}catch(Exception e){fail();}}
                        @Override public void onConfigureFailed(CameraCaptureSession configured){fail();}
                    },handler);
                }catch(Exception e){fail();}}
                @Override public void onDisconnected(CameraDevice device){device.close();fail();}
                @Override public void onError(CameraDevice device,int error){device.close();fail();}
            },handler);
        }catch(Exception e){fail();}
    }
    private void capture(){
        if(camera==null||session==null)return;
        try{CaptureRequest.Builder request=camera.createCaptureRequest(CameraDevice.TEMPLATE_STILL_CAPTURE);request.addTarget(reader.getSurface());
            request.set(CaptureRequest.CONTROL_AF_MODE,CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE);
            int rotation=activity.getWindowManager().getDefaultDisplay().getRotation();int degrees=switch(rotation){case Surface.ROTATION_0->0;case Surface.ROTATION_90->90;case Surface.ROTATION_180->180;case Surface.ROTATION_270->270;default->0;};
            request.set(CaptureRequest.JPEG_ORIENTATION,(sensor-degrees+360)%360);request.set(CaptureRequest.JPEG_QUALITY,(byte)95);session.capture(request.build(),null,handler);
        }catch(Exception e){fail();}
    }
    private void fail(){activity.runOnUiThread(()->{if(!completed){completed=true;failure.accept("Camera could not capture this document. Choose an existing photo or PDF.");}close();});}
    @Override public void close(){if(session!=null){session.close();session=null;}if(camera!=null){camera.close();camera=null;}if(reader!=null){reader.close();reader=null;}if(thread!=null){thread.quitSafely();thread=null;}if(dialog!=null){dialog.dismiss();dialog=null;}}
}
