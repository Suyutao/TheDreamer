package org.dreamer.android;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Log;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import org.json.JSONArray;
import org.json.JSONObject;

public final class CourseReminders extends BroadcastReceiver {
    private static final String ACTION = "org.dreamer.android.COURSE_REMINDER";
    private static final String CHANNEL = "course_reminders";
    private static final String PREF = "schedule_notifications";
    private static final int NEXT = 1;

    private static EncryptedFile itemFile(Context context) {
        return new EncryptedFile(new File(context.getNoBackupFilesDir(), "course-reminders.enc"), 16_000_000);
    }

    private static byte[] readItems(Context context, SharedPreferences prefs) throws IOException {
        EncryptedFile encrypted = itemFile(context);
        byte[] saved = encrypted.read();
        if (prefs.contains("items")) {
            if (saved == null) {
                saved = prefs.getString("items", "[]").getBytes(StandardCharsets.UTF_8);
                encrypted.write(saved);
                if (!Arrays.equals(saved, encrypted.read())) throw new IOException("Reminder migration was not committed");
            }
            prefs.edit().remove("items").commit();
        }
        return saved;
    }

    public static void replace(Context context, String payload) {
        if (payload == null) return;
        SharedPreferences prefs = context.getSharedPreferences(PREF, Context.MODE_PRIVATE);
        try {
            byte[] items = payload.getBytes(StandardCharsets.UTF_8);
            if (!Arrays.equals(readItems(context, prefs), items)) itemFile(context).write(items);
            fireAndSchedule(context, false);
        } catch (IOException failure) {
            Log.w("Dreamer", "Cannot save encrypted reminder schedule");
        }
    }

    @Override public void onReceive(Context context, Intent intent) {
        fireAndSchedule(context, ACTION.equals(intent.getAction()));
    }

    private static void fireAndSchedule(Context context, boolean due) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        if (alarms == null) return;
        Intent signal = new Intent(context, CourseReminders.class).setAction(ACTION);
        PendingIntent alarm = PendingIntent.getBroadcast(context, NEXT, signal, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        alarms.cancel(alarm);
        if (Build.VERSION.SDK_INT >= 33 &&
            context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        SharedPreferences prefs = context.getSharedPreferences(PREF, Context.MODE_PRIVATE);
        try {
            byte[] items = readItems(context, prefs);
            if (items == null) return;
            JSONArray rows = new JSONArray(new String(items, StandardCharsets.UTF_8));
            long now = System.currentTimeMillis();
            long lastSent = prefs.getLong("last", 0);
            long latest = lastSent;
            long next = Long.MAX_VALUE;
            for (int i = 0; i < rows.length(); i++) {
                JSONObject item = rows.getJSONObject(i);
                long when = item.getLong("when");
                if (when > now) { next = when; break; }
                if (due && when > lastSent && now - when <= 900_000) {
                    notify(context, item);
                    latest = Math.max(latest, when);
                }
            }
            if (latest != lastSent) prefs.edit().putLong("last", latest).apply();
            if (next != Long.MAX_VALUE) {
                if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) {
                    alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, alarm);
                } else {
                    alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, alarm);
                }
            }
        } catch (Exception failure) {
            Log.w("Dreamer", "Cannot schedule lesson notification");
        }
    }

    private static void notify(Context context, JSONObject item) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;
        manager.createNotificationChannel(new NotificationChannel(CHANNEL, "课程提醒", NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open = PendingIntent.getActivity(context, NEXT, new Intent(context, MainActivity.class),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification redacted = new Notification.Builder(context, CHANNEL)
            .setContentTitle("课程提醒").setSmallIcon(R.drawable.notification).build();
        Notification notification = new Notification.Builder(context, CHANNEL)
            .setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(redacted)
            .setContentTitle(item.optString("title")).setContentText(item.optString("body"))
            .setSmallIcon(R.drawable.notification).setAutoCancel(true).setContentIntent(open).build();
        manager.notify(item.optString("key"), NEXT, notification);
    }
}
