package com.memoreminder.app;

import android.app.ActivityManager;
import android.app.KeyguardManager;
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
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Log;

import java.util.List;

public class AlarmReceiver extends BroadcastReceiver {
    public static final String CHANNEL_ID = "reminders_v2";
    public static final String CHANNEL_FULLSCREEN_ID = "reminders_fullscreen_v2";
    public static final String CHANNEL_SILENT_ID = "reminders_silent_v2";
    public static final String CHANNEL_VIBRATE_ID = "reminders_vibrate_v2";
    public static final String ACTION_SNOOZE = "com.memoreminder.app.SNOOZE";
    public static final String ACTION_COMPLETE = "com.memoreminder.app.COMPLETE";
    public static final String ACTION_NAG = "com.memoreminder.app.NAG";
    public static final String EXTRA_FORCE_POPUP = "force_popup";
    public static final String EXTRA_NAG_COUNT = "nag_count";
    public static final String EXTRA_NAG_MINUTES = "nag_minutes";
    private static final long SNOOZE_DELAY_MS = 5L * 60L * 1000L;
    private static final int MAX_NAGS = 2;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        String title = intent.getStringExtra(AlarmScheduler.EXTRA_TITLE);
        String body = intent.getStringExtra(AlarmScheduler.EXTRA_BODY);
        String time = intent.getStringExtra(AlarmScheduler.EXTRA_TIME);
        long at = intent.getLongExtra(AlarmScheduler.EXTRA_AT, System.currentTimeMillis());
        int notificationId = intent.getIntExtra(AlarmScheduler.EXTRA_ID, 1);
        String key = intent.getStringExtra(AlarmScheduler.EXTRA_KEY);
        if (title == null || title.isEmpty()) title = "备忘提醒";
        if (body == null) body = "";
        if (time == null) time = "";
        if (key == null) key = "";

        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        // 通知上的「稍后 5 分钟」：记下已处理，避免重复提醒继续响
        if (ACTION_SNOOZE.equals(action)) {
            ReminderState.markHandled(context, key);
            AlarmScheduler.scheduleSnooze(context, notificationId, title, body, time, SNOOZE_DELAY_MS, key);
            if (manager != null) manager.cancel(notificationId);
            return;
        }
        // 「完成」：记录完成，下次打开 App 同步进提醒列表
        if (ACTION_COMPLETE.equals(action)) {
            ReminderState.recordCompletion(context, key);
            if (manager != null) manager.cancel(notificationId);
            return;
        }
        if (manager == null) return;

        boolean isNag = ACTION_NAG.equals(action);
        int nagCount = intent.getIntExtra(EXTRA_NAG_COUNT, 0);
        if (isNag && (ReminderState.isHandled(context, key) || nagCount > MAX_NAGS)) return;
        int repeatMinutes = intent.getIntExtra(EXTRA_NAG_MINUTES, 0);
        if (repeatMinutes <= 0) repeatMinutes = ReminderSettings.load(context).repeatAlertMinutes();
        postReminder(context, title, body, time, at, notificationId, key,
                intent.getBooleanExtra(EXTRA_FORCE_POPUP, false), isNag, nagCount, repeatMinutes);
    }

    /** 统一发送一条提醒（首次到点与重复提醒共用）。 */
    private static void postReminder(Context context, String title, String body, String time, long at,
                                     int notificationId, String key, boolean forcePopup,
                                     boolean isNag, int nagCount, int repeatMinutes) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        ReminderSettings settings = ReminderSettings.load(context);
        boolean fullscreenMode = ReminderSettings.MODE_FULLSCREEN.equals(settings.mode());
        boolean fullScreenAllowed = fullscreenMode && canUseFullScreenIntent(context);
        boolean appVisible = isAppForeground(context);

        Intent reminderIntent = reminderActivityIntent(context, title, body, time, at, notificationId, key);
        // 亮屏、未锁屏且不在 App 内：直接弹出提醒界面（需要悬浮窗权限，见设置页）
        boolean launched = fullscreenMode
                && (forcePopup || !appVisible)
                && tryShowPopup(context, reminderIntent);

        boolean sound = settings.sound();
        boolean vibrate = settings.vibrationMs() != 0;
        String channelId;
        if (launched) {
            // 弹窗自己会响铃/震动，通知走静音渠道避免重复
            channelId = CHANNEL_SILENT_ID;
        } else if (!sound && !vibrate) {
            channelId = CHANNEL_SILENT_ID;
        } else if (!sound) {
            channelId = CHANNEL_VIBRATE_ID;
        } else if (fullScreenAllowed && !isNag) {
            channelId = CHANNEL_FULLSCREEN_ID;
        } else {
            // 重复提醒即使开着全屏弹窗也要走正常渠道，保证再次响铃
            channelId = CHANNEL_ID;
        }
        createChannel(context, channelId, settings);

        PendingIntent contentIntent = fullscreenMode
                ? reminderPendingIntent(context, title, body, time, at, notificationId, key)
                : openAppPendingIntent(context, notificationId);

        Notification.Builder builder = new Notification.Builder(context, channelId)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(isNag ? title + "（仍在等你）" : title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(!fullscreenMode)
                .setOngoing(fullscreenMode)
                .setOnlyAlertOnce(false)
                .setShowWhen(true)
                .setWhen(at)
                .setCategory(Notification.CATEGORY_ALARM)
                .setPriority(Notification.PRIORITY_MAX)
                .setDefaults(Notification.DEFAULT_ALL)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setContentIntent(contentIntent);
        if (fullscreenMode && !launched) {
            // 锁屏/息屏时由系统直接拉起全屏提醒
            builder.setFullScreenIntent(reminderPendingIntent(context, title, body, time, at, notificationId, key), true);
        }
        // 通知上同时给出「完成」和「稍后 5 分钟」，不用打开 App 也能处理
        builder.addAction(new Notification.Action.Builder(
                R.drawable.ic_notification, "稍后 5 分钟",
                snoozePendingIntent(context, title, body, time, at, notificationId, key)).build());
        builder.addAction(new Notification.Action.Builder(
                R.drawable.ic_notification, "完成",
                completePendingIntent(context, title, body, time, at, notificationId, key)).build());
        try {
            manager.notify(notificationId, builder.build());
        } catch (SecurityException error) {
            Log.w("MemoReminder", "notification permission missing", error);
            return;
        } catch (Exception error) {
            Log.w("MemoReminder", "notification failed", error);
            return;
        }
        // 没处理就隔一段时间再提醒（默认 5 分钟，最多 2 次）
        if (repeatMinutes > 0 && (isNag ? nagCount : 0) < MAX_NAGS) {
            AlarmScheduler.scheduleNag(context, notificationId, title, body, time, at, key,
                    isNag ? nagCount + 1 : 1, repeatMinutes);
        }
    }

    /** App 是否在前台：前台时交给页面内横幅，不弹系统界面。 */
    private static boolean isAppForeground(Context context) {
        ActivityManager manager = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
        if (manager != null) {
            try {
                List<ActivityManager.RunningAppProcessInfo> processes = manager.getRunningAppProcesses();
                if (processes != null) {
                    for (ActivityManager.RunningAppProcessInfo info : processes) {
                        if (info.processName.equals(context.getPackageName())) {
                            return info.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND;
                        }
                    }
                    return false;
                }
            } catch (Exception error) {
                Log.w("MemoReminder", "read foreground state failed", error);
            }
        }
        return ReminderState.isAppVisible(context);
    }

    /** 亮屏未锁屏时直接拉起提醒界面；悬浮窗权限是 Android 10+ 后台启动 Activity 的豁免条件。 */
    private static boolean tryShowPopup(Context context, Intent reminderIntent) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && !Settings.canDrawOverlays(context)) return false;
        PowerManager power = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        if (power != null && !power.isInteractive()) return false;
        KeyguardManager keyguard = (KeyguardManager) context.getSystemService(Context.KEYGUARD_SERVICE);
        if (keyguard != null && keyguard.isKeyguardLocked()) return false;
        try {
            context.startActivity(reminderIntent);
            return true;
        } catch (Exception error) {
            Log.w("MemoReminder", "background popup failed", error);
            return false;
        }
    }

    private static PendingIntent openAppPendingIntent(Context context, int notificationId) {
        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(context, notificationId, openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static Intent reminderActivityIntent(Context context, String title, String body,
                                                  String time, long at, int notificationId, String key) {
        Intent reminderIntent = new Intent(context, ReminderActivity.class);
        reminderIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        reminderIntent.putExtra(AlarmScheduler.EXTRA_TITLE, title);
        reminderIntent.putExtra(AlarmScheduler.EXTRA_BODY, body);
        reminderIntent.putExtra(AlarmScheduler.EXTRA_TIME, time);
        reminderIntent.putExtra(AlarmScheduler.EXTRA_AT, at);
        reminderIntent.putExtra(AlarmScheduler.EXTRA_ID, notificationId);
        reminderIntent.putExtra(AlarmScheduler.EXTRA_KEY, key);
        return reminderIntent;
    }

    private static PendingIntent reminderPendingIntent(Context context, String title, String body,
                                                       String time, long at, int notificationId, String key) {
        return PendingIntent.getActivity(context, notificationId,
                reminderActivityIntent(context, title, body, time, at, notificationId, key),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent snoozePendingIntent(Context context, String title, String body,
                                                     String time, long at, int notificationId, String key) {
        Intent snoozeIntent = new Intent(context, AlarmReceiver.class);
        snoozeIntent.setAction(ACTION_SNOOZE);
        snoozeIntent.putExtra(AlarmScheduler.EXTRA_TITLE, title);
        snoozeIntent.putExtra(AlarmScheduler.EXTRA_BODY, body);
        snoozeIntent.putExtra(AlarmScheduler.EXTRA_TIME, time);
        snoozeIntent.putExtra(AlarmScheduler.EXTRA_AT, at);
        snoozeIntent.putExtra(AlarmScheduler.EXTRA_ID, notificationId);
        snoozeIntent.putExtra(AlarmScheduler.EXTRA_KEY, key);
        return PendingIntent.getBroadcast(context, notificationId, snoozeIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent completePendingIntent(Context context, String title, String body,
                                                       String time, long at, int notificationId, String key) {
        Intent completeIntent = new Intent(context, AlarmReceiver.class);
        completeIntent.setAction(ACTION_COMPLETE);
        completeIntent.putExtra(AlarmScheduler.EXTRA_TITLE, title);
        completeIntent.putExtra(AlarmScheduler.EXTRA_BODY, body);
        completeIntent.putExtra(AlarmScheduler.EXTRA_TIME, time);
        completeIntent.putExtra(AlarmScheduler.EXTRA_AT, at);
        completeIntent.putExtra(AlarmScheduler.EXTRA_ID, notificationId);
        completeIntent.putExtra(AlarmScheduler.EXTRA_KEY, key);
        return PendingIntent.getBroadcast(context, notificationId, completeIntent,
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
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
        Uri sound = Settings.System.DEFAULT_ALARM_ALERT_URI;
        if (sound == null) sound = Settings.System.DEFAULT_NOTIFICATION_URI;
        channel.setSound(sound, attributes);
        channel.enableLights(true);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(channel);
    }
}
