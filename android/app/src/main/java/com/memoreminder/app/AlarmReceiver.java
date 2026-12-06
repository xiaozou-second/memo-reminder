package com.memoreminder.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;

public class AlarmReceiver extends BroadcastReceiver {
    public static final String CHANNEL_ID = "reminders_v2";
    public static final String CHANNEL_FULLSCREEN_ID = "reminders_fullscreen_v2";
    public static final String CHANNEL_SILENT_ID = "reminders_silent_v2";
    public static final String CHANNEL_VIBRATE_ID = "reminders_vibrate_v2";
    public static final String ACTION_SNOOZE = "com.memoreminder.app.SNOOZE";
    private static final long SNOOZE_DELAY_MS = 5L * 60L * 1000L;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String title = intent.getStringExtra(AlarmScheduler.EXTRA_TITLE);
        String body = intent.getStringExtra(AlarmScheduler.EXTRA_BODY);
        String time = intent.getStringExtra(AlarmScheduler.EXTRA_TIME);
        long at = intent.getLongExtra(AlarmScheduler.EXTRA_AT, System.currentTimeMillis());
        int notificationId = intent.getIntExtra(AlarmScheduler.EXTRA_ID, 1);
        if (title == null || title.isEmpty()) title = "备忘提醒";
        if (body == null) body = "";
        if (time == null) time = "";

        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (ACTION_SNOOZE.equals(intent.getAction())) {
            AlarmScheduler.scheduleSnooze(context, notificationId, title, body, time, SNOOZE_DELAY_MS);
            if (manager != null) manager.cancel(notificationId);
            return;
        }
        if (manager == null) return;

        ReminderSettings settings = ReminderSettings.load(context);
        boolean fullscreenMode = ReminderSettings.MODE_FULLSCREEN.equals(settings.mode());
        boolean fullScreenAllowed = fullscreenMode && canUseFullScreenIntent(context);
        boolean sound = settings.sound();
        boolean vibrate = settings.vibrationMs() != 0;
        String channelId;
        if (fullScreenAllowed) {
            channelId = CHANNEL_FULLSCREEN_ID;
        } else if (!sound && !vibrate) {
            channelId = CHANNEL_SILENT_ID;
        } else if (!sound) {
            channelId = CHANNEL_VIBRATE_ID;
        } else {
            channelId = CHANNEL_ID;
        }
        createChannel(context, channelId, settings);

        PendingIntent reminderIntent = reminderPendingIntent(context, title, body, time, at, notificationId);
        PendingIntent contentIntent = fullscreenMode
                ? reminderIntent
                : openAppPendingIntent(context, notificationId);

        Notification.Builder builder = new Notification.Builder(context, channelId)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setShowWhen(true)
                .setWhen(at)
                .setCategory(Notification.CATEGORY_REMINDER)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setContentIntent(contentIntent);
        if (fullScreenAllowed) {
            builder.setFullScreenIntent(reminderIntent, true);
        }
        // 通知上直接「稍后 5 分钟」，不打开 App 也能延后提醒
        builder.addAction(new Notification.Action.Builder(
                R.drawable.ic_notification, "稍后 5 分钟",
                snoozePendingIntent(context, title, body, time, at, notificationId)).build());
        try {
            manager.notify(notificationId, builder.build());
        } catch (SecurityException error) {
            Log.w("MemoReminder", "notification permission missing", error);
        } catch (Exception error) {
            Log.w("MemoReminder", "notification failed", error);
        }
    }

    private static PendingIntent openAppPendingIntent(Context context, int notificationId) {
        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(context, notificationId, openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent reminderPendingIntent(Context context, String title, String body,
                                                       String time, long at, int notificationId) {
        Intent reminderIntent = new Intent(context, ReminderActivity.class);
        reminderIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        reminderIntent.putExtra(AlarmScheduler.EXTRA_TITLE, title);
        reminderIntent.putExtra(AlarmScheduler.EXTRA_BODY, body);
        reminderIntent.putExtra(AlarmScheduler.EXTRA_TIME, time);
        reminderIntent.putExtra(AlarmScheduler.EXTRA_AT, at);
        reminderIntent.putExtra(AlarmScheduler.EXTRA_ID, notificationId);
        return PendingIntent.getActivity(context, notificationId, reminderIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent snoozePendingIntent(Context context, String title, String body,
                                                     String time, long at, int notificationId) {
        Intent snoozeIntent = new Intent(context, AlarmReceiver.class);
        snoozeIntent.setAction(ACTION_SNOOZE);
        snoozeIntent.putExtra(AlarmScheduler.EXTRA_TITLE, title);
        snoozeIntent.putExtra(AlarmScheduler.EXTRA_BODY, body);
        snoozeIntent.putExtra(AlarmScheduler.EXTRA_TIME, time);
        snoozeIntent.putExtra(AlarmScheduler.EXTRA_AT, at);
        snoozeIntent.putExtra(AlarmScheduler.EXTRA_ID, notificationId);
        return PendingIntent.getBroadcast(context, notificationId, snoozeIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** API 34+ 全屏通知需要用户/系统授权；低版本默认允许。 */
    public static boolean canUseFullScreenIntent(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return true;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        return manager != null && manager.canUseFullScreenIntent();
    }

    public static void createChannels(Context context) {
        ReminderSettings settings = ReminderSettings.load(context);
        // 清理 1.3.1 及以前用过的旧渠道，避免系统设置里出现重复的「提醒」
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            manager.deleteNotificationChannel("reminders");
            manager.deleteNotificationChannel("reminders_fullscreen");
        }
        createChannel(context, CHANNEL_ID, settings);
        createChannel(context, CHANNEL_FULLSCREEN_ID, settings);
        createChannel(context, CHANNEL_SILENT_ID, settings);
        createChannel(context, CHANNEL_VIBRATE_ID, settings);
    }

    public static void createChannel(Context context, String channelId, ReminderSettings settings) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        boolean vibrate = settings == null || settings.vibrationMs() != 0;
        if (CHANNEL_VIBRATE_ID.equals(channelId)) {
            // 静音但保留震动
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_VIBRATE_ID, "提醒（仅震动）", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("静音但保留震动的到点提醒");
            channel.enableVibration(true);
            channel.setVibrationPattern(new long[]{0L, 260L, 200L, 260L});
            channel.setSound(null, null);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            manager.createNotificationChannel(channel);
            return;
        }
        if (CHANNEL_SILENT_ID.equals(channelId)) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_SILENT_ID, "提醒（静音）", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("设置了静音或关闭震动时的到点提醒");
            channel.enableVibration(false);
            channel.setSound(null, null);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            manager.createNotificationChannel(channel);
            return;
        }
        if (CHANNEL_FULLSCREEN_ID.equals(channelId)) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_FULLSCREEN_ID, "全屏提醒", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("到点全屏弹窗提醒");
            // 铃声与震动由全屏 ReminderActivity 负责，避免重复
            channel.enableVibration(false);
            channel.setSound(null, null);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            manager.createNotificationChannel(channel);
            return;
        }
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "提醒", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("到点提醒通知");
        channel.enableVibration(vibrate);
        if (vibrate) channel.setVibrationPattern(new long[]{0L, 260L, 200L, 260L});
        AudioAttributes attributes = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
        Uri sound = Settings.System.DEFAULT_NOTIFICATION_URI;
        channel.setSound(sound, attributes);
        channel.enableLights(true);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(channel);
    }
}
