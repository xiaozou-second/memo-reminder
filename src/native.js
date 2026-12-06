// Android WebView 桥接与浏览器通知回退

import { upcomingAlarms } from "./reminders.js";

export function nativeBridge() {
  return window.MemoNative && typeof window.MemoNative === "object" ? window.MemoNative : null;
}

export function isNative() {
  return Boolean(nativeBridge());
}

export function readNativeStatus() {
  const bridge = nativeBridge();
  if (!bridge) return { available: false };
  try {
    const parsed = JSON.parse(bridge.getStatus() || "{}");
    return Object.assign({ available: true }, parsed);
  } catch (error) {
    return { available: true, error: true };
  }
}

export function syncNativeAlarms(items, now) {
  const bridge = nativeBridge();
  if (!bridge) return 0;
  try {
    const payload = upcomingAlarms(items, now);
    const result = bridge.setAlarms(JSON.stringify(payload));
    return Number(result) || payload.length;
  } catch (error) {
    return 0;
  }
}

// 排一条 5 秒后的测试通知，用来确认系统通知链路是否正常
export function sendTestNotification() {
  const bridge = nativeBridge();
  if (!bridge) return false;
  try {
    return String(bridge.testNotification()) === "true";
  } catch (error) {
    return false;
  }
}

// 原生侧记录的通知/弹窗「完成」操作，打开 App 时同步进 localStorage
export function readPendingCompletions() {
  const bridge = nativeBridge();
  if (!bridge) return [];
  try {
    const parsed = JSON.parse(bridge.getPendingCompletions() || "[]");
    return Array.isArray(parsed) ? parsed.filter((key) => typeof key === "string") : [];
  } catch (error) {
    return [];
  }
}

export function clearPendingCompletions() {
  const bridge = nativeBridge();
  if (!bridge) return;
  try {
    bridge.clearPendingCompletions();
  } catch (error) {
    // 忽略桥接异常
  }
}

// 页面内横幅处理完提醒后，通知原生侧「已处理」，停止重复提醒
export function markReminderHandled(key) {
  const bridge = nativeBridge();
  if (!bridge || !key) return;
  try {
    bridge.markReminderHandled(key);
  } catch (error) {
    // 忽略桥接异常
  }
}

// 页面内横幅处理完提醒后，同步撤掉系统通知（通知 id = key 的 hash）
export function dismissNativeNotification(key) {
  const bridge = nativeBridge();
  if (!bridge || !key) return;
  try {
    bridge.cancelReminderNotification(key);
  } catch (error) {
    // 忽略桥接异常
  }
}

// 请求「显示在其他应用上层」权限：亮屏且不在 App 内时也能弹出提醒界面
export function requestOverlayPermission() {
  const bridge = nativeBridge();
  if (!bridge) return;
  try {
    bridge.requestOverlayPermission();
  } catch (error) {
    // 忽略桥接异常
  }
}

// 通知被系统拒绝后，只能去系统设置里重新允许
export function openNotificationSettings() {
  const bridge = nativeBridge();
  if (!bridge) return;
  try {
    bridge.openNotificationSettings();
  } catch (error) {
    // 忽略桥接异常
  }
}

export function requestNotificationPermission() {
  const bridge = nativeBridge();
  if (bridge) {
    try {
      bridge.requestNotificationPermission();
    } catch (error) {
      // 忽略桥接异常
    }
    return;
  }
  if (!("Notification" in window)) return;
  try {
    Notification.requestPermission().then(() => {
      if (typeof window.__onPermissionChange === "function") window.__onPermissionChange();
    });
  } catch (error) {
    // 浏览器不支持时忽略
  }
}

export function requestExactAlarmPermission() {
  const bridge = nativeBridge();
  if (!bridge) return;
  try {
    bridge.requestExactAlarmPermission();
  } catch (error) {
    // 忽略桥接异常
  }
}

export function setNativeTheme(dark) {
  const bridge = nativeBridge();
  if (!bridge) return;
  try {
    bridge.setThemeMode(dark ? "dark" : "light");
  } catch (error) {
    // 忽略桥接异常
  }
}

export function vibrate(milliseconds) {
  const bridge = nativeBridge();
  if (bridge) {
    try {
      bridge.vibrate(milliseconds);
    } catch (error) {
      // 忽略桥接异常
    }
    return;
  }
  try {
    if (navigator.vibrate) navigator.vibrate(milliseconds);
  } catch (error) {
    // 忽略振动失败
  }
}

const DEFAULT_SETTINGS = {
  mode: "fullscreen",
  vibrationMs: 1200,
  sound: true,
  keepAlive: false,
  repeatAlertMinutes: 5,
  batteryExempt: false,
  fullScreenSupported: false,
  fullScreenAllowed: true,
};

export function readNativeSettings() {
  const bridge = nativeBridge();
  if (!bridge) return Object.assign({ available: false }, DEFAULT_SETTINGS);
  try {
    const parsed = JSON.parse(bridge.getSettings() || "{}");
    return Object.assign({ available: true }, DEFAULT_SETTINGS, parsed);
  } catch (error) {
    return Object.assign({ available: false }, DEFAULT_SETTINGS);
  }
}

export function saveNativeSettings(settings) {
  const bridge = nativeBridge();
  if (!bridge) return false;
  try {
    bridge.setSettings(JSON.stringify(settings));
    return true;
  } catch (error) {
    return false;
  }
}

export function requestBatteryExemption() {
  const bridge = nativeBridge();
  if (!bridge) return;
  try {
    bridge.requestBatteryOptimizationExemption();
  } catch (error) {
    // 忽略桥接异常
  }
}

export function requestFullScreenPermission() {
  const bridge = nativeBridge();
  if (!bridge) return;
  try {
    bridge.requestFullScreenIntentPermission();
  } catch (error) {
    // 忽略桥接异常
  }
}

export function webNotify(title, body) {
  if (isNative() || !("Notification" in window) || Notification.permission !== "granted") return;
  try {
    new Notification(title, { body: body, tag: title + body, requireInteraction: true });
  } catch (error) {
    // 通知失败时页面内提示仍有效
  }
}
