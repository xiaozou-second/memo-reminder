package com.memoreminder.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * App 与原生提醒之间的轻量状态：通知/弹窗里点「完成」的记录、App 是否在前台。
 * 完成记录在下次打开 App 时由 JS 取走并写进 localStorage。
 */
public final class ReminderState {
    private static final String PREFS = "memo_state";
    private static final String KEY_COMPLETIONS = "pending_completions";
    private static final String KEY_VISIBLE = "app_visible";
    private static final String KEY_HANDLED = "handled_keys";
    private static final long HANDLED_TTL_MS = 7L * 24L * 60L * 60L * 1000L;

    private ReminderState() {
    }

    public static synchronized void recordCompletion(Context context, String key) {
        if (context == null || key == null || key.isEmpty()) return;
        markHandled(context, key);
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSONArray array;
        try {
            array = new JSONArray(prefs.getString(KEY_COMPLETIONS, "[]"));
        } catch (Exception error) {
            array = new JSONArray();
        }
        for (int index = 0; index < array.length(); index++) {
            if (key.equals(array.optString(index))) return;
        }
        array.put(key);
        prefs.edit().putString(KEY_COMPLETIONS, array.toString()).apply();
    }

    public static String pendingCompletions(Context context) {
        if (context == null) return "[]";
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_COMPLETIONS, "[]");
    }

    /** 记下这条提醒已经被处理（完成 / 稍后 / 关闭），重复提醒据此停下。 */
    public static synchronized void markHandled(Context context, String key) {
        if (context == null || key == null || key.isEmpty()) return;
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSONObject handled;
        try {
            handled = new JSONObject(prefs.getString(KEY_HANDLED, "{}"));
        } catch (Exception error) {
            handled = new JSONObject();
        }
        long now = System.currentTimeMillis();
        java.util.Iterator<String> keys = handled.keys();
        while (keys.hasNext()) {
            String oldKey = keys.next();
            if (now - handled.optLong(oldKey, 0L) > HANDLED_TTL_MS) keys.remove();
        }
        try {
            handled.put(key, now);
        } catch (Exception error) {
            return;
        }
        prefs.edit().putString(KEY_HANDLED, handled.toString()).apply();
    }

    public static boolean isHandled(Context context, String key) {
        if (context == null || key == null || key.isEmpty()) return false;
        try {
            JSONObject handled = new JSONObject(
                    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_HANDLED, "{}"));
            long stamp = handled.optLong(key, 0L);
            return stamp > 0 && System.currentTimeMillis() - stamp <= HANDLED_TTL_MS;
        } catch (Exception error) {
            return false;
        }
    }

    public static void clearCompletions(Context context) {
        if (context == null) return;
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_COMPLETIONS, "[]").apply();
    }

    public static void setAppVisible(Context context, boolean visible) {
        if (context == null) return;
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_VISIBLE, visible).apply();
    }

    public static boolean isAppVisible(Context context) {
        if (context == null) return false;
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_VISIBLE, false);
    }
}
