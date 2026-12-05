package com.memoreminder.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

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

    public static synchronized void rescheduleFromStorage(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        sync(context, prefs.getString(KEY_ALARMS, "[]"));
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
                                                      String title, String body, String time, long delayMs) {
        long at = System.currentTimeMillis() + Math.max(60000L, delayMs);
        int requestCode = SNOOZE_REQUEST_BASE + ((notificationId & 0x7fffffff) % SNOOZE_REQUEST_RANGE);
        Intent intent = new Intent(context, AlarmReceiver.class);
        intent.setAction(ACTION_ALARM);
        intent.putExtra(EXTRA_TITLE, title == null || title.isEmpty() ? "备忘提醒" : title);
        intent.putExtra(EXTRA_BODY, body == null ? "" : body);
        intent.putExtra(EXTRA_TIME, time == null ? "" : time);
        intent.putExtra(EXTRA_AT, at);
        intent.putExtra(EXTRA_KEY, "snooze-" + notificationId);
        intent.putExtra(EXTRA_ID, notificationId);
        intent.putExtra(EXTRA_REQUEST_CODE, requestCode);
        Log.d(TAG, "snooze at " + at + " requestCode=" + requestCode);
        return schedulePending(context, intent, requestCode, at);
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
