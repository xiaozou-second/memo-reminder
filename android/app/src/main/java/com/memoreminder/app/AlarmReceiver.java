package com.memoreminder.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Log;

public class AlarmReceiver extends BroadcastReceiver {
    public static final String CHANNEL_ID = "reminders";
    public static final String CHANNEL_FULLSCREEN_ID = "reminders_fullscreen";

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

        ReminderSettings settings = ReminderSettings.load(context);
        boolean fullscreenMode = ReminderSettings.MODE_FULLSCREEN.equals(settings.mode());
        boolean fullScreenAllowed = fullscreenMode && canUseFullScreenIntent(context);
        String channelId = fullScreenAllowed ? CHANNEL_FULLSCREEN_ID : CHANNEL_ID;
        createChannel(context, channelId, settings);

        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;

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

    /** API 34+ 全屏通知需要用户/系统授权；低版本默认允许。 */
    public static boolean canUseFullScreenIntent(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return true;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        return manager != null && manager.canUseFullScreenIntent();
    }

    public static void createChannels(Context context) {
        ReminderSettings settings = ReminderSettings.load(context);
        createChannel(context, CHANNEL_ID, settings);
        createChannel(context, CHANNEL_FULLSCREEN_ID, settings);
    }

    public static void createChannel(Context context, String channelId, ReminderSettings settings) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        boolean vibrate = settings == null || settings.vibrationMs() != 0;
        if (CHANNEL_FULLSCREEN_ID.equals(channelId)) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_FULLSCREEN_ID, "全屏提醒", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("到点全屏弹窗提醒");
            channel.enableVibration(vibrate);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            // 铃声由 ReminderActivity 播放，避免与通知音重复
            channel.setSound(null, null);
            manager.createNotificationChannel(channel);
            return;
        }
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "提醒", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("到点提醒通知");
        channel.enableVibration(vibrate);
        manager.createNotificationChannel(channel);
    }
}
