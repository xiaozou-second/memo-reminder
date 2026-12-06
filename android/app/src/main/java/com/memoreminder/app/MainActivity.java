package com.memoreminder.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.util.Log;
import android.view.View;
import android.view.Window;
import android.view.WindowInsetsController;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONObject;

public class MainActivity extends Activity {
    private static final String TAG = "MemoReminder";
    private static final String PREFS = "memo_prefs";
    private static final String KEY_ASKED_NOTIFICATIONS = "asked_notifications";
    private static final int REQUEST_NOTIFICATIONS = 1001;
    private static final String APP_VERSION = "1.3.5";

    private WebView webView;
    private boolean pageLoaded = false;
    private String pendingShortcut = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        FrameLayout root = new FrameLayout(this);
        webView = new WebView(this);
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT);
        root.addView(webView, params);
        setContentView(root);
        AlarmReceiver.createChannels(this);
        setupWebView();
        applyTheme(false);
        if (ReminderSettings.load(this).keepAlive()) {
            KeepAliveService.start(this);
        }
        webView.loadUrl("file:///android_asset/www/index.html");
        handleShortcutIntent(getIntent());
        // 首次打开自动申请通知权限，避免用户没进设置就收不到到点提醒
        webView.postDelayed(new Runnable() {
            @Override
            public void run() {
                requestNotificationsOnce();
            }
        }, 1500);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void setupWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(false);
        settings.setTextZoom(100);
        settings.setMediaPlaybackRequiresUserGesture(false);
        webView.setBackgroundColor(Color.parseColor("#EEF0F9"));
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                pageLoaded = true;
                deliverShortcut();
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri == null ? null : uri.getScheme();
                if ("http".equals(scheme) || "https".equals(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception error) {
                        Log.w(TAG, "open external link failed", error);
                    }
                    return true;
                }
                return false;
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage message) {
                Log.d(TAG, message.message() + " @" + message.sourceId() + ":" + message.lineNumber());
                return true;
            }
        });
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }
        webView.addJavascriptInterface(new NativeBridge(), "MemoNative");
    }

    private void applyTheme(boolean dark) {
        Window window = getWindow();
        int color = Color.parseColor(dark ? "#0C0E18" : "#EEF0F9");
        window.setStatusBarColor(color);
        window.setNavigationBarColor(color);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                controller.setSystemBarsAppearance(dark ? 0 : mask, mask);
            }
        } else {
            int flags = window.getDecorView().getSystemUiVisibility();
            if (dark) flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            else flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            window.getDecorView().setSystemUiVisibility(flags);
        }
    }

    private String notificationState() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) {
                return "granted";
            }
            if (getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean(KEY_ASKED_NOTIFICATIONS, false)) {
                return "denied";
            }
            return "prompt";
        }
        return "granted";
    }

    private String exactState() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            AlarmManager manager = (AlarmManager) getSystemService(ALARM_SERVICE);
            return manager != null && manager.canScheduleExactAlarms() ? "granted" : "denied";
        }
        return "granted";
    }

    private boolean batteryExempt() {
        PowerManager manager = (PowerManager) getSystemService(POWER_SERVICE);
        return manager != null && manager.isIgnoringBatteryOptimizations(getPackageName());
    }

    private boolean fullScreenAllowed() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return true;
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        return manager != null && manager.canUseFullScreenIntent();
    }

    private String settingsJson() {
        ReminderSettings settings = ReminderSettings.load(this);
        JSONObject json = new JSONObject();
        try {
            json.put("api", Build.VERSION.SDK_INT);
            json.put("mode", settings.mode());
            json.put("vibrationMs", settings.vibrationMs());
            json.put("sound", settings.sound());
            json.put("keepAlive", settings.keepAlive());
            json.put("repeatAlertMinutes", settings.repeatAlertMinutes());
            json.put("batteryExempt", batteryExempt());
            json.put("fullScreenSupported", Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE);
            json.put("fullScreenAllowed", fullScreenAllowed());
            json.put("overlay", Settings.canDrawOverlays(this));
        } catch (Exception error) {
            Log.w(TAG, "build settings failed", error);
        }
        return json.toString();
    }

    private void applySettings(String payload) {
        boolean keepAlive;
        ReminderSettings settings = ReminderSettings.load(this);
        try {
            JSONObject json = payload == null || payload.isEmpty() ? null : new JSONObject(payload);
            keepAlive = json != null ? settings.update(json) : settings.keepAlive();
        } catch (Exception error) {
            Log.w(TAG, "invalid settings payload", error);
            keepAlive = settings.keepAlive();
        }
        final boolean enabled = keepAlive;
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (enabled) KeepAliveService.start(MainActivity.this);
                else KeepAliveService.stop(MainActivity.this);
            }
        });
    }

    private void requestNotifications() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQUEST_NOTIFICATIONS);
            return;
        }
        notifyPermissionResult();
    }

    /** 首次打开自动申请一次通知权限；用户拒绝后不再重复打扰。 */
    private void requestNotificationsOnce() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return;
        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) return;
        if (getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean(KEY_ASKED_NOTIFICATIONS, false)) return;
        requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQUEST_NOTIFICATIONS);
    }

    private void notifyPermissionResult() {
        if (webView == null) return;
        webView.post(new Runnable() {
            @Override
            public void run() {
                webView.evaluateJavascript("window.__onNativePermission && window.__onNativePermission()", null);
            }
        });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQUEST_NOTIFICATIONS) return;
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean(KEY_ASKED_NOTIFICATIONS, true).apply();
        notifyPermissionResult();
    }

    private void openExactAlarmSettings() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + getPackageName()));
                startActivity(intent);
            } catch (Exception error) {
                Log.w(TAG, "open exact alarm settings failed", error);
            }
        }
    }

    private void openBatteryOptimizationSettings() {
        if (batteryExempt()) return;
        try {
            Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
            intent.setData(Uri.parse("package:" + getPackageName()));
            startActivity(intent);
        } catch (Exception error) {
            Log.w(TAG, "request ignore battery optimizations failed", error);
            try {
                startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
            } catch (Exception nestedError) {
                Log.w(TAG, "open battery optimization settings failed", nestedError);
            }
        }
    }

    private void openOverlaySettings() {
        if (Settings.canDrawOverlays(this)) return;
        try {
            Intent intent = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName()));
            startActivity(intent);
        } catch (Exception error) {
            Log.w(TAG, "open overlay settings failed", error);
            try {
                Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                fallback.setData(Uri.parse("package:" + getPackageName()));
                startActivity(fallback);
            } catch (Exception nestedError) {
                Log.w(TAG, "open app details settings failed", nestedError);
            }
        }
    }

    private void openAppNotificationSettings() {
        Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
        intent.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
        try {
            startActivity(intent);
        } catch (Exception error) {
            Log.w(TAG, "open notification settings failed", error);
            try {
                Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                fallback.setData(Uri.parse("package:" + getPackageName()));
                startActivity(fallback);
            } catch (Exception nestedError) {
                Log.w(TAG, "open app details settings failed", nestedError);
            }
        }
    }

    private void openFullScreenIntentSettings() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return;
        try {
            Intent intent = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT);
            intent.setData(Uri.parse("package:" + getPackageName()));
            startActivity(intent);
        } catch (Exception error) {
            Log.w(TAG, "open full screen intent settings failed", error);
            try {
                Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                fallback.setData(Uri.parse("package:" + getPackageName()));
                startActivity(fallback);
            } catch (Exception nestedError) {
                Log.w(TAG, "open app details settings failed", nestedError);
            }
        }
    }

    /** 处理桌面长按「新建提醒」快捷方式。 */
    private void handleShortcutIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if ("com.memoreminder.app.SHORTCUT_NEW".equals(action)) {
            pendingShortcut = "new";
            intent.setAction(null);
            deliverShortcut();
        }
    }

    private void deliverShortcut() {
        if (pendingShortcut == null || !pageLoaded || webView == null) return;
        final String name = pendingShortcut;
        pendingShortcut = null;
        webView.postDelayed(new Runnable() {
            @Override
            public void run() {
                webView.evaluateJavascript("window.__onNativeShortcut && window.__onNativeShortcut('" + name + "')", null);
            }
        }, 300);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleShortcutIntent(intent);
    }

    @Override
    protected void onResume() {
        super.onResume();
        ReminderState.setAppVisible(this, true);
        if (ReminderSettings.load(this).keepAlive()) {
            KeepAliveService.start(this);
        }
        if (webView != null) {
            webView.evaluateJavascript("window.__onNativeResume && window.__onNativeResume()", null);
        }
    }

    @Override
    protected void onPause() {
        ReminderState.setAppVisible(this, false);
        super.onPause();
    }

    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(
                "(function () { try { return String(window.__handleBack ? window.__handleBack() : 'false'); } catch (error) { return 'false'; } })()",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        boolean handled = value != null && (value.equals("true") || value.equals("\"true\""));
                        if (!handled) finish();
                    }
                });
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.removeJavascriptInterface("MemoNative");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private class NativeBridge {
        @JavascriptInterface
        public String testNotification() {
            return String.valueOf(AlarmScheduler.scheduleTest(MainActivity.this, 5000L));
        }

        @JavascriptInterface
        public String getStatus() {
            JSONObject json = new JSONObject();
            try {
                json.put("api", Build.VERSION.SDK_INT);
                json.put("notifications", notificationState());
                json.put("exact", exactState());
                json.put("scheduled", AlarmScheduler.scheduledCount(MainActivity.this));
                json.put("version", APP_VERSION);
            } catch (Exception error) {
                Log.w(TAG, "build status failed", error);
            }
            return json.toString();
        }

        @JavascriptInterface
        public String setAlarms(String payload) {
            int scheduled = AlarmScheduler.sync(MainActivity.this, payload);
            return String.valueOf(scheduled);
        }

        @JavascriptInterface
        public String getSettings() {
            return settingsJson();
        }

        @JavascriptInterface
        public void setSettings(String json) {
            applySettings(json);
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    requestNotifications();
                }
            });
        }

        @JavascriptInterface
        public void requestOverlayPermission() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    openOverlaySettings();
                }
            });
        }

        @JavascriptInterface
        public void markReminderHandled(String key) {
            ReminderState.markHandled(MainActivity.this, key);
        }

        @JavascriptInterface
        public void cancelReminderNotification(String key) {
            if (key == null || key.isEmpty()) return;
            NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (manager != null) manager.cancel(Math.abs(key.hashCode()));
        }

        @JavascriptInterface
        public String getPendingCompletions() {
            return ReminderState.pendingCompletions(MainActivity.this);
        }

        @JavascriptInterface
        public void clearPendingCompletions() {
            ReminderState.clearCompletions(MainActivity.this);
        }

        @JavascriptInterface
        public void openNotificationSettings() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    openAppNotificationSettings();
                }
            });
        }

        @JavascriptInterface
        public void requestExactAlarmPermission() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    openExactAlarmSettings();
                }
            });
        }

        @JavascriptInterface
        public void requestBatteryOptimizationExemption() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    openBatteryOptimizationSettings();
                }
            });
        }

        @JavascriptInterface
        public void requestFullScreenIntentPermission() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    openFullScreenIntentSettings();
                }
            });
        }

        @JavascriptInterface
        public void setThemeMode(String mode) {
            final boolean dark = "dark".equals(mode);
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    applyTheme(dark);
                    if (webView != null) webView.setBackgroundColor(Color.parseColor(dark ? "#0C0E18" : "#EEF0F9"));
                }
            });
        }

        @JavascriptInterface
        public void vibrate(int milliseconds) {
            int duration = Math.max(8, milliseconds);
            Vibrator vibrator = (Vibrator) getSystemService(VIBRATOR_SERVICE);
            if (vibrator == null || !vibrator.hasVibrator()) return;
            vibrator.vibrate(VibrationEffect.createOneShot(duration, VibrationEffect.DEFAULT_AMPLITUDE));
        }
    }
}
