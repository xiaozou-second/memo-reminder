package com.memoreminder.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

public final class AlarmScheduler {
    private static final String TAG = "MemoReminder";
    private static final String PREFS = "memo_alarms";
    private static final String KEY_ALARMS = "alarms";
    public static final String ACTION_ALARM = "com.memoreminder.app.ALARM";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_BODY = "body";
    public static final String EXTRA_TIME = "time";
    public static final String EXTRA_AT = "at";
    public static final String EXTRA_KEY = "key";
    public static final String EXTRA_ID = "notification_id";
    public static final String EXTRA_REQUEST_CODE = "request_code";
    private static final int MAX_ALARMS = 512;
    private static final int SNOOZE_REQUEST_BASE = 10000;
    private static final int SNOOZE_REQUEST_RANGE = 4000;
    private static final int TEST_REQUEST_CODE = 20000;
    private static final int NAG_REQUEST_BASE = 30000;
    private static final int NAG_REQUEST_RANGE = 20000;
    private static final int TEST_NOTIFICATION_ID = 99002;
    private static final int MISSED_NOTIFICATION_ID = 99001;
    private static final long MISSED_WINDOW_MS = 12L * 60L * 60L * 1000L;

    private AlarmScheduler() {
    }

    public static synchronized int sync(Context context, String payload) {
        JSONArray alarms = new JSONArray();
        try {
            alarms = new JSONArray(payload == null || payload.isEmpty() ? "[]" : payload);
        } catch (Exception error) {
            Log.w(TAG, "invalid alarm payload", error);
            return 0;
        }
        cancelAll(context);
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        prefs.edit().putString(KEY_ALARMS, alarms.toString()).apply();
        long now = System.currentTimeMillis();
        int scheduled = 0;
        for (int index = 0; index < alarms.length() && index < MAX_ALARMS; index++) {
            JSONObject alarm = alarms.optJSONObject(index);
            if (alarm == null) continue;
            long at = alarm.optLong("at", 0L);
            if (at <= now) continue;
            if (scheduleOne(context, alarm, index)) scheduled++;
        }
        return scheduled;
    }

    public static synchronized int scheduledCount(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        try {
            JSONArray alarms = new JSONArray(prefs.getString(KEY_ALARMS, "[]"));
            long now = System.currentTimeMillis();
            int count = 0;
            for (int index = 0; index < alarms.length(); index++) {
                JSONObject alarm = alarms.optJSONObject(index);
                if (alarm != null && alarm.optLong("at", 0L) > now) count++;
            }
            return count;
        } catch (Exception error) {
            return 0;
        }
    }

    public static synchronized int rescheduleFromStorage(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        return sync(context, prefs.getString(KEY_ALARMS, "[]"));
    }

    /** 5 秒后的测试通知，用来确认「通知权限 + 渠道 + 闹钟」整条链路。 */
    public static synchronized boolean scheduleTest(Context context, long delayMs) {
        long at = System.currentTimeMillis() + Math.max(1000L, delayMs);
        Intent intent = new Intent(context, AlarmReceiver.class);
        intent.setAction(ACTION_ALARM);
        intent.putExtra(EXTRA_TITLE, "测试提醒");
        intent.putExtra(EXTRA_BODY, "能收到这条通知，说明提醒链路正常");
        intent.putExtra(EXTRA_TIME, new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date(at)));
        intent.putExtra(EXTRA_AT, at);
        intent.putExtra(EXTRA_KEY, "test-" + at);
        intent.putExtra(EXTRA_ID, TEST_NOTIFICATION_ID);
        intent.putExtra(EXTRA_REQUEST_CODE, TEST_REQUEST_CODE);
        intent.putExtra(AlarmReceiver.EXTRA_FORCE_POPUP, true);
        return schedulePending(context, intent, TEST_REQUEST_CODE, at);
    }

    /** 开机后把关机期间错过的提醒汇总成一条通知，避免「错过就永远不知道」。 */
    public static synchronized void notifyMissed(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSONArray alarms;
        try {
            alarms = new JSONArray(prefs.getString(KEY_ALARMS, "[]"));
        } catch (Exception error) {
            return;
        }
        long now = System.currentTimeMillis();
        long since = now - MISSED_WINDOW_MS;
        List<String> titles = new ArrayList<>();
        for (int index = 0; index < alarms.length(); index++) {
            JSONObject alarm = alarms.optJSONObject(index);
            if (alarm == null) continue;
            long at = alarm.optLong("at", 0L);
            if (at <= since || at > now) continue;
            String title = alarm.optString("title", "").trim();
            if (!title.isEmpty() && !titles.contains(title)) titles.add(title);
        }
        if (titles.isEmpty()) return;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        StringBuilder text = new StringBuilder();
        for (int index = 0; index < titles.size() && index < 3; index++) {
            if (index > 0) text.append("、");
            text.append(titles.get(index));
        }
        if (titles.size() > 3) text.append(" 等 ").append(titles.size()).append(" 条");
        ReminderSettings settings = ReminderSettings.load(context);
        boolean sound = settings.sound();
        boolean vibrate = settings.vibrationMs() != 0;
        String channelId;
        if (!sound && !vibrate) {
            channelId = AlarmReceiver.CHANNEL_SILENT_ID;
        } else if (!sound) {
            channelId = AlarmReceiver.CHANNEL_VIBRATE_ID;
        } else {
            channelId = AlarmReceiver.CHANNEL_ID;
        }
        AlarmReceiver.createChannel(context, channelId, settings);
        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(context, MISSED_NOTIFICATION_ID, openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        try {
            Notification notification = new Notification.Builder(context, channelId)
                    .setSmallIcon(R.drawable.ic_notification)
                    .setContentTitle("有 " + titles.size() + " 条提醒错过了")
                    .setContentText(text.toString())
                    .setStyle(new Notification.BigTextStyle().bigText(text.toString()))
                    .setAutoCancel(true)
                    .setShowWhen(true)
                    .setCategory(Notification.CATEGORY_REMINDER)
                    .setVisibility(Notification.VISIBILITY_PUBLIC)
                    .setContentIntent(contentIntent)
                    .build();
            manager.notify(MISSED_NOTIFICATION_ID, notification);
        } catch (SecurityException error) {
            Log.w(TAG, "missed notification permission missing", error);
        } catch (Exception error) {
            Log.w(TAG, "missed notification failed", error);
        }
    }

    private static boolean scheduleOne(Context context, JSONObject alarm, int requestCode) {
        long at = alarm.optLong("at", 0L);
        if (at <= 0L) return false;
        String title = alarm.optString("title", "备忘提醒");
        String note = alarm.optString("note", "");
        String time = alarm.optString("time", "");
        String key = alarm.optString("key", String.valueOf(requestCode));
        String body = time.isEmpty() ? note : (note.isEmpty() ? time : time + " · " + note);
        int notificationId = Math.abs(key.hashCode());
        Intent intent = new Intent(context, AlarmReceiver.class);
        intent.setAction(ACTION_ALARM);
        intent.putExtra(EXTRA_TITLE, title);
        intent.putExtra(EXTRA_BODY, body);
        intent.putExtra(EXTRA_TIME, time);
        intent.putExtra(EXTRA_AT, at);
        intent.putExtra(EXTRA_KEY, key);
        intent.putExtra(EXTRA_ID, notificationId);
        intent.putExtra(EXTRA_REQUEST_CODE, requestCode);
        return schedulePending(context, intent, requestCode, at);
    }

    /**
     * 稍后提醒：按同一提醒内容排一条 delayMs 后的闹钟，使用独立 requestCode 区间，
     * 不会被 sync 的 cancelAll 误取消。
     */
    public static synchronized boolean scheduleSnooze(Context context, int notificationId,
                                                      String title, String body, String time, long delayMs,
                                                      String key) {
        long at = System.currentTimeMillis() + Math.max(60000L, delayMs);
        int requestCode = SNOOZE_REQUEST_BASE + ((notificationId & 0x7fffffff) % SNOOZE_REQUEST_RANGE);
        Intent intent = new Intent(context, AlarmReceiver.class);
        intent.setAction(ACTION_ALARM);
        intent.putExtra(EXTRA_TITLE, title == null || title.isEmpty() ? "备忘提醒" : title);
        intent.putExtra(EXTRA_BODY, body == null ? "" : body);
        intent.putExtra(EXTRA_TIME, time == null ? "" : time);
        intent.putExtra(EXTRA_AT, at);
        intent.putExtra(EXTRA_KEY, key == null || key.isEmpty() ? "snooze-" + notificationId : key);
        intent.putExtra(EXTRA_ID, notificationId);
        intent.putExtra(EXTRA_REQUEST_CODE, requestCode);
        Log.d(TAG, "snooze at " + at + " requestCode=" + requestCode);
        return schedulePending(context, intent, requestCode, at);
    }

    /** 到点未处理时的重复提醒闹钟，跟原提醒同一个 notification id。 */
    public static synchronized boolean scheduleNag(Context context, int notificationId,
                                                   String title, String body, String time, long at,
                                                   String key, int nagCount, int repeatMinutes) {
        if (repeatMinutes <= 0 || nagCount > 2) return false;
        int requestCode = NAG_REQUEST_BASE + (Math.abs(notificationId) % NAG_REQUEST_RANGE);
        long triggerAt = System.currentTimeMillis() + repeatMinutes * 60L * 1000L;
        Intent intent = new Intent(context, AlarmReceiver.class);
        intent.setAction(AlarmReceiver.ACTION_NAG);
        intent.putExtra(EXTRA_TITLE, title);
        intent.putExtra(EXTRA_BODY, body);
        intent.putExtra(EXTRA_TIME, time);
        intent.putExtra(EXTRA_AT, at);
        intent.putExtra(EXTRA_KEY, key);
        intent.putExtra(EXTRA_ID, notificationId);
        intent.putExtra(EXTRA_REQUEST_CODE, requestCode);
        intent.putExtra(AlarmReceiver.EXTRA_NAG_COUNT, nagCount);
        intent.putExtra(AlarmReceiver.EXTRA_NAG_MINUTES, repeatMinutes);
        Log.d(TAG, "nag #" + nagCount + " at " + triggerAt + " key=" + key);
        return schedulePending(context, intent, requestCode, triggerAt);
    }

    private static boolean schedulePending(Context context, Intent intent, int requestCode, long at) {
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pendingIntent = PendingIntent.getBroadcast(context, requestCode, intent, flags);
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return false;
        try {
            boolean exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms();
            if (exact) {
                manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pendingIntent);
            } else {
                manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pendingIntent);
            }
            return true;
        } catch (SecurityException error) {
            Log.w(TAG, "exact alarm rejected, fallback to inexact", error);
            try {
                manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pendingIntent);
                return true;
            } catch (Exception fallbackError) {
                Log.w(TAG, "schedule failed", fallbackError);
                return false;
            }
        } catch (Exception error) {
            Log.w(TAG, "schedule failed", error);
            return false;
        }
    }

    private static void cancelAll(Context context) {
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return;
        for (int requestCode = 0; requestCode < MAX_ALARMS; requestCode++) {
            Intent intent = new Intent(context, AlarmReceiver.class);
            intent.setAction(ACTION_ALARM);
            PendingIntent pendingIntent = PendingIntent.getBroadcast(
                    context, requestCode, intent, PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
            if (pendingIntent != null) {
                manager.cancel(pendingIntent);
                pendingIntent.cancel();
            }
        }
    }
}
