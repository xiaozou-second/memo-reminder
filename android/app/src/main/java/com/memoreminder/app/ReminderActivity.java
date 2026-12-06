package com.memoreminder.app;

import android.app.Activity;
import android.app.NotificationManager;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * 到点全屏提醒界面：显示在锁屏之上，支持自定义震动/铃声，完成或稍后 5 分钟。
 */
public class ReminderActivity extends Activity {
    private static final String TAG = "MemoReminder";
    private static final long SNOOZE_DELAY_MS = 5L * 60L * 1000L;
    private static final int COLOR_BACKGROUND = Color.parseColor("#0C0E18");
    private static final int COLOR_TEXT_PRIMARY = Color.parseColor("#FFFFFF");
    private static final int COLOR_TEXT_SECONDARY = Color.parseColor("#C9C7E6");
    private static final int COLOR_ACCENT = Color.parseColor("#5B5BF0");
    private static final int COLOR_ACCENT_DARK = Color.parseColor("#8B5CF6");

    private Vibrator vibrator;
    private Ringtone ringtone;
    private String title = "备忘提醒";
    private String body = "";
    private String time = "";
    private String key = "";
    private int notificationId = 1;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        readExtras(getIntent());
        setupWindow();
        setVolumeControlStream(AudioManager.STREAM_ALARM);
        setContentView(buildContent());
        ReminderSettings settings = ReminderSettings.load(this);
        startVibration(settings.vibrationMs());
        startSound(settings.sound());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent == null) return;
        setIntent(intent);
        stopAlerts();
        readExtras(intent);
        setContentView(buildContent());
        ReminderSettings settings = ReminderSettings.load(this);
        startVibration(settings.vibrationMs());
        startSound(settings.sound());
    }

    private void readExtras(Intent intent) {
        if (intent == null) return;
        String extraTitle = intent.getStringExtra(AlarmScheduler.EXTRA_TITLE);
        String extraBody = intent.getStringExtra(AlarmScheduler.EXTRA_BODY);
        String extraTime = intent.getStringExtra(AlarmScheduler.EXTRA_TIME);
        String rawTime = extraTime == null ? "" : extraTime;
        long at = intent.getLongExtra(AlarmScheduler.EXTRA_AT, 0L);
        notificationId = intent.getIntExtra(AlarmScheduler.EXTRA_ID, 1);
        String extraKey = intent.getStringExtra(AlarmScheduler.EXTRA_KEY);
        key = extraKey == null ? "" : extraKey;
        title = extraTitle == null || extraTitle.isEmpty() ? "备忘提醒" : extraTitle;
        body = extraBody == null ? "" : extraBody;
        if (rawTime.isEmpty()) {
            long stamp = at > 0L ? at : System.currentTimeMillis();
            time = new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date(stamp));
        } else {
            time = rawTime;
        }
        if (!rawTime.isEmpty() && body.startsWith(time + " · ")) {
            body = body.substring((time + " · ").length());
        } else if (body.equals(time)) {
            body = "";
        }
    }

    private void setupWindow() {
        Window window = getWindow();
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        window.setStatusBarColor(COLOR_BACKGROUND);
        window.setNavigationBarColor(COLOR_BACKGROUND);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                    | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            try {
                WindowInsetsController controller = window.getInsetsController();
                if (controller != null) {
                    int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                            | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                    controller.setSystemBarsAppearance(0, mask);
                }
            } catch (Exception error) {
                // 窗口还没创建好时忽略，避免全屏提醒崩溃
                Log.w(TAG, "window insets controller unavailable", error);
            }
        }
    }

    private View buildContent() {
        FrameLayout root = new FrameLayout(this);
        GradientDrawable gradient = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[]{
                Color.parseColor("#0C0E18"), Color.parseColor("#241A4D"), Color.parseColor("#0B2239")});
        root.setBackground(gradient);

        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setGravity(Gravity.CENTER_HORIZONTAL);
        int horizontalPadding = dp(28);
        column.setPadding(horizontalPadding, dp(36), horizontalPadding, dp(36));
        FrameLayout.LayoutParams columnParams = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT);
        columnParams.gravity = Gravity.CENTER;
        root.addView(column, columnParams);

        TextView label = new TextView(this);
        label.setText("备忘提醒");
        label.setTextColor(COLOR_ACCENT_DARK);
        label.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        label.setLetterSpacing(0.24f);
        label.setGravity(Gravity.CENTER);
        column.addView(label);

        TextView timeView = new TextView(this);
        timeView.setText(time);
        timeView.setTextColor(COLOR_TEXT_PRIMARY);
        timeView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 76);
        timeView.setTypeface(Typeface.DEFAULT_BOLD);
        timeView.setIncludeFontPadding(false);
        timeView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams timeParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        timeParams.topMargin = dp(10);
        column.addView(timeView, timeParams);

        TextView titleView = new TextView(this);
        titleView.setText(title);
        titleView.setTextColor(COLOR_TEXT_PRIMARY);
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 26);
        titleView.setTypeface(Typeface.DEFAULT_BOLD);
        titleView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        titleParams.topMargin = dp(18);
        column.addView(titleView, titleParams);

        if (!body.isEmpty()) {
            TextView bodyView = new TextView(this);
            bodyView.setText(body);
            bodyView.setTextColor(COLOR_TEXT_SECONDARY);
            bodyView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
            bodyView.setGravity(Gravity.CENTER);
            bodyView.setLineSpacing(dp(6), 1f);
            LinearLayout.LayoutParams bodyParams = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            bodyParams.topMargin = dp(12);
            column.addView(bodyView, bodyParams);
        }

        LinearLayout buttonRow = new LinearLayout(this);
        buttonRow.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout.LayoutParams rowParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        rowParams.topMargin = dp(44);
        column.addView(buttonRow, rowParams);

        Button snoozeButton = createButton("稍后 5 分钟", false);
        snoozeButton.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                snooze();
            }
        });
        LinearLayout.LayoutParams snoozeParams = new LinearLayout.LayoutParams(
                0, dp(52), 1f);
        snoozeParams.rightMargin = dp(10);
        buttonRow.addView(snoozeButton, snoozeParams);

        Button doneButton = createButton("完成", true);
        doneButton.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                dismissReminder();
            }
        });
        LinearLayout.LayoutParams doneParams = new LinearLayout.LayoutParams(
                0, dp(52), 1f);
        doneParams.leftMargin = dp(10);
        buttonRow.addView(doneButton, doneParams);
        return root;
    }

    private Button createButton(String label, boolean filled) {
        Button button = new Button(this);
        button.setText(label);
        button.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        button.setAllCaps(false);
        button.setTypeface(Typeface.DEFAULT_BOLD);
        GradientDrawable background = new GradientDrawable();
        background.setCornerRadius(dp(26));
        if (filled) {
            background.setColor(COLOR_ACCENT);
            button.setTextColor(Color.WHITE);
        } else {
            background.setColor(Color.parseColor("#221E3F"));
            background.setStroke(dp(1), COLOR_ACCENT);
            button.setTextColor(COLOR_TEXT_PRIMARY);
        }
        button.setBackground(background);
        button.setGravity(Gravity.CENTER);
        return button;
    }

    private void startVibration(int milliseconds) {
        if (milliseconds == 0) return;
        vibrator = (Vibrator) getSystemService(VIBRATOR_SERVICE);
        if (vibrator == null || !vibrator.hasVibrator()) {
            vibrator = null;
            return;
        }
        try {
            if (milliseconds < 0) {
                long[] pattern = new long[]{0L, 900L, 500L};
                vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0));
            } else {
                vibrator.vibrate(VibrationEffect.createOneShot(
                        Math.max(8, milliseconds), VibrationEffect.DEFAULT_AMPLITUDE));
            }
        } catch (Exception error) {
            Log.w(TAG, "start vibration failed", error);
        }
    }

    private void stopVibration() {
        if (vibrator == null) return;
        try {
            vibrator.cancel();
        } catch (Exception error) {
            Log.w(TAG, "stop vibration failed", error);
        }
        vibrator = null;
    }

    private void startSound(boolean enabled) {
        if (!enabled) return;
        try {
            Uri uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            if (uri == null) uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            if (uri == null) return;
            ringtone = RingtoneManager.getRingtone(getApplicationContext(), uri);
            if (ringtone == null) return;
            // 弹窗提醒持续响铃，直到点「完成」或「稍后」；避免用户错过
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                ringtone.setLooping(true);
            }
            AudioAttributes attributes = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build();
            ringtone.setAudioAttributes(attributes);
            ringtone.play();
        } catch (Exception error) {
            Log.w(TAG, "start ringtone failed", error);
        }
    }

    private void stopSound() {
        if (ringtone == null) return;
        try {
            if (ringtone.isPlaying()) ringtone.stop();
        } catch (Exception error) {
            Log.w(TAG, "stop ringtone failed", error);
        }
        ringtone = null;
    }

    private void stopAlerts() {
        stopVibration();
        stopSound();
    }

    private void cancelNotification() {
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (manager == null) return;
        try {
            manager.cancel(notificationId);
        } catch (Exception error) {
            Log.w(TAG, "cancel notification failed", error);
        }
    }

    private void goHome() {
        try {
            Intent home = new Intent(Intent.ACTION_MAIN);
            home.addCategory(Intent.CATEGORY_HOME);
            home.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(home);
        } catch (Exception error) {
            Log.w(TAG, "open home failed", error);
        }
    }

    private void dismissReminder() {
        // 记下「完成」，App 下次打开时同步到提醒列表
        if (!key.isEmpty()) ReminderState.recordCompletion(this, key);
        stopAlerts();
        cancelNotification();
        goHome();
        finish();
    }

    private void snooze() {
        if (!key.isEmpty()) ReminderState.markHandled(this, key);
        boolean scheduled = AlarmScheduler.scheduleSnooze(
                this, notificationId, title, body, time, SNOOZE_DELAY_MS, key);
        Log.d(TAG, "snooze scheduled=" + scheduled);
        stopAlerts();
        cancelNotification();
        goHome();
        finish();
    }

    @Override
    public void onBackPressed() {
        // 返回键只收起弹窗，不标记完成；通知会保留，用户还能在通知栏处理
        stopAlerts();
        finish();
    }

    @Override
    protected void onStop() {
        stopAlerts();
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        stopAlerts();
        super.onDestroy();
    }

    private int dp(int value) {
        return (int) (value * getResources().getDisplayMetrics().density + 0.5f);
    }
}
