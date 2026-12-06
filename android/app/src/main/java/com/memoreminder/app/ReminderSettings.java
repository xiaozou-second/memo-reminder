package com.memoreminder.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONObject;

/**
 * 提醒方式设置：mode / vibrationMs / sound / keepAlive，持久化在 memo_reminder_settings。
 */
public final class ReminderSettings {
    public static final String PREFS = "memo_reminder_settings";
    private static final String KEY_MODE = "mode";
    private static final String KEY_VIBRATION = "vibrationMs";
    private static final String KEY_SOUND = "sound";
    private static final String KEY_KEEP_ALIVE = "keepAlive";
    private static final String KEY_REPEAT_ALERT = "repeatAlertMinutes";

    public static final String MODE_NOTIFICATION = "notification";
    public static final String MODE_FULLSCREEN = "fullscreen";
    private static final String DEFAULT_MODE = MODE_FULLSCREEN;
    public static final int DEFAULT_VIBRATION_MS = 1200;
    public static final boolean DEFAULT_SOUND = true;
    public static final boolean DEFAULT_KEEP_ALIVE = false;
    public static final int DEFAULT_REPEAT_ALERT = 5;
    private static final int MAX_VIBRATION_MS = 60000;

    private final SharedPreferences prefs;

    private ReminderSettings(SharedPreferences prefs) {
        this.prefs = prefs;
    }

    public static ReminderSettings load(Context context) {
        return new ReminderSettings(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE));
    }

    public String mode() {
        String value = prefs.getString(KEY_MODE, DEFAULT_MODE);
        return MODE_FULLSCREEN.equals(value) ? MODE_FULLSCREEN : MODE_NOTIFICATION;
    }

    public int vibrationMs() {
        return prefs.getInt(KEY_VIBRATION, DEFAULT_VIBRATION_MS);
    }

    public boolean sound() {
        return prefs.getBoolean(KEY_SOUND, DEFAULT_SOUND);
    }

    public boolean keepAlive() {
        return prefs.getBoolean(KEY_KEEP_ALIVE, DEFAULT_KEEP_ALIVE);
    }

    /** 到点没处理时重复提醒的间隔（分钟），0 表示关闭。 */
    public int repeatAlertMinutes() {
        int value = prefs.getInt(KEY_REPEAT_ALERT, DEFAULT_REPEAT_ALERT);
        return value == 0 || value == 2 || value == 5 || value == 10 ? value : DEFAULT_REPEAT_ALERT;
    }

    /**
     * 写入 JSON 中出现的字段，返回写入后的 keepAlive 值。
     */
    public boolean update(JSONObject json) {
        if (json == null) return keepAlive();
        SharedPreferences.Editor editor = prefs.edit();
        if (json.has("mode")) {
            String value = json.optString("mode", MODE_NOTIFICATION);
            editor.putString(KEY_MODE, MODE_FULLSCREEN.equals(value) ? MODE_FULLSCREEN : MODE_NOTIFICATION);
        }
        if (json.has("vibrationMs")) {
            int value = json.optInt("vibrationMs", DEFAULT_VIBRATION_MS);
            if (value < 0) value = -1;
            else if (value > MAX_VIBRATION_MS) value = MAX_VIBRATION_MS;
            editor.putInt(KEY_VIBRATION, value);
        }
        if (json.has("sound")) {
            editor.putBoolean(KEY_SOUND, json.optBoolean("sound", DEFAULT_SOUND));
        }
        if (json.has("keepAlive")) {
            editor.putBoolean(KEY_KEEP_ALIVE, json.optBoolean("keepAlive", DEFAULT_KEEP_ALIVE));
        }
        if (json.has("repeatAlertMinutes")) {
            int value = json.optInt("repeatAlertMinutes", DEFAULT_REPEAT_ALERT);
            if (value != 0 && value != 2 && value != 5 && value != 10) value = DEFAULT_REPEAT_ALERT;
            editor.putInt(KEY_REPEAT_ALERT, value);
        }
        editor.apply();
        return keepAlive();
    }
}
