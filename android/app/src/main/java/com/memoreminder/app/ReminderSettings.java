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

    public static final String MODE_NOTIFICATION = "notification";
    public static final String MODE_FULLSCREEN = "fullscreen";
    private static final String DEFAULT_MODE = MODE_FULLSCREEN;
    public static final int DEFAULT_VIBRATION_MS = 1200;
    public static final boolean DEFAULT_SOUND = true;
    public static final boolean DEFAULT_KEEP_ALIVE = false;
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
        editor.apply();
        return keepAlive();
    }
}
