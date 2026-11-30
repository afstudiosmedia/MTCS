package com.afstudiosmedia.mtcs;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

public final class DeadlineReminder extends BroadcastReceiver {
    private static final String CHANNEL = "mtcs-deadlines";

    static boolean allowed(Context context) {
        return Build.VERSION.SDK_INT < 33
                || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    static void schedule(Context context, long when) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        if (alarms == null) return;
        PendingIntent reminder = PendingIntent.getBroadcast(context, 3, new Intent(context, DeadlineReminder.class),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        alarms.cancel(reminder);
        java.util.Calendar calendar=java.util.Calendar.getInstance();calendar.setTimeInMillis(when);
        context.getSharedPreferences("mtcs-reminder-schedule",0).edit().putBoolean("enabled",when>0)
            .putInt("hour",calendar.get(java.util.Calendar.HOUR_OF_DAY)).apply();
        if (when > System.currentTimeMillis() && allowed(context)) {
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, reminder);
        }
    }

    @Override public void onReceive(Context context, Intent intent) {
        android.content.SharedPreferences preferences=context.getSharedPreferences("mtcs-reminder-schedule",0);
        if(!preferences.getBoolean("enabled",false))return;
        java.util.Calendar next=java.util.Calendar.getInstance();next.add(java.util.Calendar.DAY_OF_YEAR,1);
        next.set(java.util.Calendar.HOUR_OF_DAY,preferences.getInt("hour",9));next.set(java.util.Calendar.MINUTE,0);next.set(java.util.Calendar.SECOND,0);next.set(java.util.Calendar.MILLISECOND,0);
        schedule(context,next.getTimeInMillis());
        if(Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction()))return;
        NotificationManager notifications = context.getSystemService(NotificationManager.class);
        if (notifications == null || !allowed(context) || !notifications.areNotificationsEnabled()) return;
        notifications.createNotificationChannel(new NotificationChannel(CHANNEL, "Deadline reminders",
                NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open = PendingIntent.getActivity(context, 4, new Intent(context, MainActivity.class),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification notification = new Notification.Builder(context, CHANNEL)
                .setSmallIcon(com.afstudiosmedia.mtcs.R.drawable.mtcs_logo)
                .setContentTitle("MTCS work reminder")
                .setContentText("Unlock MTCS and review your pending work.")
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setContentIntent(open)
                .setAutoCancel(true)
                .build();
        notifications.notify(3, notification);
    }
}
