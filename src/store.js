// 本地数据：读写 localStorage、归一化提醒结构

export const STORAGE_KEY = "memo-reminders:v1";
export const FIRED_KEY = "memo-reminders:fired:v1";
export const REPEAT_VALUES = ["once", "daily", "weekly", "monthly"];

export function createId() {
  try {
    if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
  } catch (error) {
    // 回退到时间戳加随机数
  }
  return "r-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

export function isTimeString(value) {
  if (typeof value !== "string") return false;
  const parts = value.split(":");
  if (parts.length !== 2) return false;
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  return Number.isInteger(hours) && hours >= 0 && hours <= 23 && Number.isInteger(minutes) && minutes >= 0 && minutes <= 59;
}

export function isDateString(value) {
  if (typeof value !== "string" || value.length !== 10) return false;
  const parts = value.split("-").map(Number);
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  const same = date.getFullYear() === parts[0] && date.getMonth() === parts[1] - 1 && date.getDate() === parts[2];
  return same;
}

export function normalizeItem(raw, fallbackDate) {
  if (!raw || typeof raw !== "object") return null;
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  if (!title) return null;
  const date = isDateString(raw.date) ? raw.date : fallbackDate;
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : createId(),
    title: title.slice(0, 60),
    note: typeof raw.note === "string" ? raw.note.slice(0, 120) : "",
    time: raw.time === "" ? "" : isTimeString(raw.time) ? raw.time : "09:00",
    date: date,
    repeat: REPEAT_VALUES.indexOf(raw.repeat) !== -1 ? raw.repeat : "once",
    weekdays: Array.isArray(raw.weekdays)
      ? raw.weekdays.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
      : [],
    priority: Number.isInteger(raw.priority) && raw.priority >= 0 && raw.priority <= 3 ? raw.priority : 0,
    completions: raw.completions && typeof raw.completions === "object" ? raw.completions : {},
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
  };
}

export function loadItems() {
  try {
    const today = new Date();
    const fallbackDate = today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") + "-" + String(today.getDate()).padStart(2, "0");
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => normalizeItem(item, fallbackDate)).filter(Boolean);
  } catch (error) {
    return [];
  }
}

export function saveItems(items) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    return true;
  } catch (error) {
    return false;
  }
}

export function pruneFired(fired) {
  const cutoff = Date.now() - 3 * 24 * 60 * 60 * 1000;
  Object.keys(fired).forEach((key) => {
    const stamp = Date.parse(fired[key]);
    if (!Number.isFinite(stamp) || stamp < cutoff) delete fired[key];
  });
}

export function loadFired() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(FIRED_KEY) || "{}");
    if (!parsed || typeof parsed !== "object") return {};
    pruneFired(parsed);
    return parsed;
  } catch (error) {
    return {};
  }
}

export const THEME_KEY = "memo-reminders:theme:v1";

export function loadTheme() {
  try {
    const value = window.localStorage.getItem(THEME_KEY);
    return value === "light" || value === "dark" ? value : "system";
  } catch (error) {
    return "system";
  }
}

export function saveTheme(value) {
  try {
    window.localStorage.setItem(THEME_KEY, value);
  } catch (error) {
    // 忽略存储失败
  }
}

export const SETTINGS_KEY = "memo-reminders:settings:v1";

export function loadLocalSettings() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(SETTINGS_KEY) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (error) {
    return {};
  }
}

export function saveLocalSettings(settings) {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (error) {
    // 忽略存储失败
  }
}

export function saveFired(fired) {
  try {
    window.localStorage.setItem(FIRED_KEY, JSON.stringify(fired));
  } catch (error) {
    // 去重记录写入失败可忽略
  }
}
