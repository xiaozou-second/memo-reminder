package com.memoreminder.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * 开机 / App 更新 / 改时间或时区后重新排系统闹钟；开机时补发关机期间错过的提醒。
 */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)) {
            AlarmScheduler.rescheduleFromStorage(context);
            AlarmScheduler.notifyMissed(context);
            if (ReminderSettings.load(context).keepAlive()) {
                KeepAliveService.start(context);
            }
        } else if (Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            AlarmScheduler.rescheduleFromStorage(context);
        }
    }
}
