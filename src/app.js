// 应用状态、事件绑定与提醒调度

import { WEEKDAY_LABELS, pad2, formatDate, parseDate, occursOn, dueNotifications, weekdayOf, sortedWeekdays, repeatLabel, occurrenceKey, isDone, isWorkdays } from "./reminders.js";
import { parseQuickAdd, describeQuickAdd } from "./quick-add.js";
import { REPEAT_VALUES, createId, loadFired, loadItems, loadLocalSettings, loadTheme, pruneFired, saveFired, saveItems, saveLocalSettings, saveTheme } from "./store.js";
import { clearPendingCompletions, dismissNativeNotification, isNative, markReminderHandled, openNotificationSettings, readNativeSettings, readNativeStatus, readPendingCompletions, requestBatteryExemption, requestExactAlarmPermission, requestFullScreenPermission, requestNotificationPermission, requestOverlayPermission, saveNativeSettings, sendTestNotification, setNativeTheme, syncNativeAlarms, vibrate, webNotify } from "./native.js";
import { askConfirm, closeConfirm, closeEditor, closePicker, closeQuickComposer, els, hideReminderBanner, isConfirmOpen, isEditorOpen, isPickerOpen, isQuickComposerOpen, openEditor, openPicker, openQuickComposer, render, renderForm, renderQuickAdd, renderReminderBanner, setView, toast } from "./ui.js";

const SETTINGS_DEFAULTS = {
  mode: "notification",
  vibrationMs: 1200,
  sound: true,
  keepAlive: false,
  repeatAlertMinutes: 5,
  batteryExempt: false,
  fullScreenSupported: false,
  fullScreenAllowed: true,
};

const state = {
  items: [],
  fired: {},
  view: "today",
  plansFilter: "all",
  editingId: null,
  form: { title: "", note: "", time: "", date: "", repeat: "once", weekdays: [], priority: 0 },
  quickText: "",
  quickParsed: null,
  quickPriority: null,
  settings: Object.assign({ available: false }, SETTINGS_DEFAULTS),
  nativeStatus: { available: false },
  scheduledCount: 0,
  calendar: { year: 0, month: 0, selectedDate: "" },
  lastDate: "",
  lastMinute: -1,
  theme: "system",
  doneOpen: false,
  plansQuery: "",
  lastTickAt: 0,
  reminder: null,
  reminderQueue: [],
  snoozes: [],
};

function findItem(id) {
  return state.items.find((item) => item.id === id) || null;
}

function persist() {
  if (!saveItems(state.items)) {
    toast({ title: "保存失败", body: "本机存储不可用", tone: "warn" });
  }
}

function renderAll() {
  render(state, new Date());
}

function refreshAlarms() {
  if (!isNative()) return;
  state.scheduledCount = syncNativeAlarms(state.items, new Date());
  state.nativeStatus = readNativeStatus();
}

// 通知 / 弹窗里点了「完成」：原生侧先记一份，打开 App 时写回对应日期的完成记录
function applyPendingCompletions() {
  if (!isNative()) return 0;
  const keys = readPendingCompletions();
  if (!keys.length) return 0;
  let applied = 0;
  keys.forEach((key) => {
    const at = String(key).indexOf("@");
    if (at <= 0) return;
    const id = String(key).slice(0, at);
    const date = String(key).slice(at + 1);
    const item = findItem(id);
    if (!item || !occursOn(item, date)) return;
    if (!item.completions) item.completions = {};
    if (item.completions[date]) return;
    item.completions[date] = new Date().toISOString();
    clearReminderFor(id, date);
    applied += 1;
  });
  clearPendingCompletions();
  if (applied > 0) persist();
  return applied;
}

// 先让页面画出结果，再走 JS 桥同步系统闹钟，避免点按卡顿
let alarmTimer = 0;
function syncAfterChange() {
  renderAll();
  if (alarmTimer) window.clearTimeout(alarmTimer);
  alarmTimer = window.setTimeout(function () {
    alarmTimer = 0;
    refreshAlarms();
    render(state, new Date());
  }, 180);
}

function resetForm() {
  state.editingId = null;
  state.form = { title: "", note: "", time: "", date: formatDate(new Date()), repeat: "once", weekdays: [], priority: 0 };
}

function openNew() {
  resetForm();
  openEditor(state, new Date());
}

function openNewWithTitle(title) {
  resetForm();
  state.form.title = title;
  openEditor(state, new Date());
}

function openEdit(id) {
  const item = findItem(id);
  if (!item) return;
  state.editingId = id;
  state.form = {
    title: item.title,
    note: item.note || "",
    time: item.time,
    date: item.date,
    repeat: item.repeat,
    weekdays: (item.weekdays || []).slice(),
    priority: item.priority || 0,
  };
  openEditor(state, new Date());
}

function closeEditorState() {
  closeEditor();
  state.editingId = null;
}

function saveForm() {
  const title = state.form.title.trim();
  if (!title) {
    toast({ title: "先写点要做什么", tone: "warn" });
    els.fTitle.focus();
    return;
  }
  let weekdays = [];
  if (state.form.repeat === "weekly") {
    weekdays = sortedWeekdays(state.form.weekdays);
    if (weekdays.length === 0) {
      toast({ title: "至少选一个星期", tone: "warn" });
      return;
    }
  }
  if (state.editingId) {
    const item = findItem(state.editingId);
    if (item) {
      item.title = title;
      item.note = state.form.note.trim();
      item.time = state.form.time;
      item.date = state.form.date;
      item.repeat = state.form.repeat;
      item.weekdays = weekdays;
      item.priority = state.form.priority || 0;
      persist();
      closeEditorState();
      syncAfterChange();
      vibrate(12);
      toast({ title: "已保存修改", tone: "success", icon: "check" });
      return;
    }
  }
  // 新提醒的时间已经过去：顺延到明天同一时刻，避免存下一条永远不响的提醒
  let shifted = false;
  if (!state.editingId && state.form.repeat === "once" && state.form.time && state.form.date) {
    const dateParts = state.form.date.split("-").map(Number);
    const clockParts = state.form.time.split(":").map(Number);
    const due = new Date(dateParts[0], dateParts[1] - 1, dateParts[2], clockParts[0] || 0, clockParts[1] || 0);
    if (due.getTime() <= Date.now()) {
      const next = new Date(due.getFullYear(), due.getMonth(), due.getDate() + 1);
      state.form.date = formatDate(next);
      shifted = true;
    }
  }
  const item = {
    id: createId(),
    title: title,
    note: state.form.note.trim(),
    time: state.form.time,
    date: state.form.date,
    repeat: state.form.repeat,
    weekdays: weekdays,
    priority: state.form.priority || 0,
    completions: {},
    createdAt: new Date().toISOString(),
  };
  state.items.push(item);
  persist();
  closeEditorState();
  syncAfterChange();
  vibrate(12);
  toast({
    title: "已添加提醒",
    body:
      state.form.date +
      (state.form.time ? " " + state.form.time : " 全天") +
      " · " +
      repeatLabel(item) +
      (shifted ? " · 时间已过，已顺延" : ""),
    tone: "success",
    icon: "check",
  });
}

async function deleteEditing() {
  const id = state.editingId;
  const item = findItem(id);
  if (!item) return;
  const confirmed = await askConfirm({
    title: "删除提醒？",
    body: "「" + item.title + "」将被删除，无法恢复。",
    okText: "删除",
    danger: true,
  });
  if (!confirmed) return;
  const index = state.items.findIndex((candidate) => candidate.id === id);
  state.items = state.items.filter((candidate) => candidate.id !== id);
  clearReminderFor(id, null);
  // 删除后让这条提醒的重复提醒 / 通知一起停下
  [formatDate(new Date()), item.date].forEach((date) => {
    if (!date) return;
    const key = id + "@" + date;
    markReminderHandled(key);
    dismissNativeNotification(key);
  });
  persist();
  closeEditorState();
  syncAfterChange();
  toast({
    title: "已删除",
    body: item.title,
    tone: "muted",
    icon: "trash",
    ttl: 5000,
    action: {
      label: "撤销",
      onClick: () => {
        state.items.splice(Math.max(0, Math.min(index, state.items.length)), 0, item);
        persist();
        syncAfterChange();
        toast({ title: "已恢复", tone: "success", icon: "check" });
      },
    },
  });
}

// 提醒被完成/删除后，清掉横幅、稍后队列里对应的那条
function clearReminderFor(id, date) {
  state.reminderQueue = state.reminderQueue.filter((entry) => entry.item.id !== id || (date && entry.date !== date));
  state.snoozes = state.snoozes.filter((entry) => entry.item.id !== id || (date && entry.date !== date));
  if (state.reminder && state.reminder.item.id === id && (!date || state.reminder.date === date)) dismissReminder();
}

function toggleDone(id, dateStr) {
  const item = findItem(id);
  if (!item) return;
  const date = dateStr || formatDate(new Date());
  if (!occursOn(item, date)) return;
  if (!item.completions) item.completions = {};
  if (item.completions[date]) delete item.completions[date];
  else item.completions[date] = new Date().toISOString();
  if (item.completions[date]) {
    clearReminderFor(id, date);
    markReminderHandled(occurrenceKey(item, date));
  }
  vibrate(12);
  persist();
  syncAfterChange();
}

async function clearAll() {
  if (state.items.length === 0) {
    toast({ title: "没有可以清空的提醒", tone: "muted" });
    return;
  }
  const confirmed = await askConfirm({
    title: "清空全部提醒？",
    body: "所有提醒都会被删除，且无法恢复。",
    okText: "清空",
    danger: true,
  });
  if (!confirmed) return;
  state.items = [];
  state.reminderQueue = [];
  state.snoozes = [];
  if (state.reminder) dismissReminder();
  persist();
  syncAfterChange();
  toast({ title: "已清空", tone: "muted", icon: "trash" });
}

function switchView(view) {
  state.view = view === "plans" || view === "settings" || view === "calendar" ? view : "today";
  setView(state.view);
  renderAll();
}

const QUICK_PLACEHOLDERS = [
  "添加一件事：明天 9 点交房租…",
  "试试：每周五 18:00 周报",
  "试试：每月 1 号 10 点还信用卡",
  "试试：紧急 明天下午五点 交水电费",
  "试试：3 天后 体检",
];
let quickPlaceholderIndex = 0;

function syncQuickGhost() {
  if (!els.quickGhost || !els.quickAddInput) return;
  els.quickGhost.style.transform = "translateX(" + -els.quickAddInput.scrollLeft + "px)";
}

function handleQuickAddInput() {
  state.quickText = els.quickAddInput.value;
  const parsed = parseQuickAdd(state.quickText, new Date());
  state.quickParsed = parsed.ok ? parsed : null;
  state.quickPriority = null;
  renderQuickAdd(state, new Date());
  syncQuickGhost();
}

function handleQuickAddFocus() {
  if (els.quickAddInput.value) return;
  quickPlaceholderIndex = (quickPlaceholderIndex + 1) % QUICK_PLACEHOLDERS.length;
  els.quickAddInput.placeholder = QUICK_PLACEHOLDERS[quickPlaceholderIndex];
}

function handleQuickFlagClick() {
  const current =
    typeof state.quickPriority === "number" ? state.quickPriority : state.quickParsed ? state.quickParsed.priority || 0 : 0;
  const next = current === 0 ? 2 : current === 2 ? 3 : 0;
  state.quickPriority = next;
  renderQuickAdd(state, new Date());
}

function handleQuickAddSubmit(event) {
  event.preventDefault();
  const text = els.quickAddInput.value.trim();
  if (!text) return;
  const now = new Date();
  const parsed = parseQuickAdd(text, now);
  if (!parsed.ok) return;
  const priority = typeof state.quickPriority === "number" ? state.quickPriority : parsed.priority || 0;
  state.items.push({
    id: createId(),
    title: parsed.title,
    note: "",
    time: parsed.time,
    date: parsed.date,
    repeat: parsed.repeat,
    weekdays: parsed.weekdays,
    priority: priority,
    completions: {},
    createdAt: now.toISOString(),
  });
  persist();
  syncAfterChange();
  vibrate(12);
  toast({ title: "已添加提醒", body: describeQuickAdd(parsed, now), tone: "success", icon: "check" });
  closeQuickComposer();
  resetQuickAdd();
}

function shiftCalendarMonth(delta) {
  const calendar = state.calendar;
  const base = new Date(calendar.year, calendar.month + delta, 1);
  calendar.year = base.getFullYear();
  calendar.month = base.getMonth();
  const selected = parseDate(calendar.selectedDate);
  if (selected.getFullYear() !== calendar.year || selected.getMonth() !== calendar.month) {
    calendar.selectedDate = formatDate(new Date(calendar.year, calendar.month, 1));
  }
  renderAll();
}

function selectCalendarDate(dateStr) {
  if (!dateStr) return;
  state.calendar.selectedDate = dateStr;
  const date = parseDate(dateStr);
  state.calendar.year = date.getFullYear();
  state.calendar.month = date.getMonth();
  renderAll();
}

function goCalendarToday() {
  const now = new Date();
  state.calendar = { year: now.getFullYear(), month: now.getMonth(), selectedDate: formatDate(now) };
  renderAll();
}

const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

function currentDark() {
  if (state.theme === "dark") return true;
  if (state.theme === "light") return false;
  return darkQuery.matches;
}

function applyTheme() {
  const dark = currentDark();
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", dark ? "#0c0e18" : "#eef0f9");
  setNativeTheme(dark);
}

function setTheme(theme) {
  state.theme = theme === "light" || theme === "dark" ? theme : "system";
  saveTheme(state.theme);
  applyTheme();
  renderAll();
  vibrate(8);
  toast({
    title: state.theme === "dark" ? "已切换为深色" : state.theme === "light" ? "已切换为浅色" : "已跟随系统外观",
    tone: "success",
    icon: "check",
  });
}

function refreshNativeSettings() {
  if (isNative()) {
    state.settings = readNativeSettings();
  } else {
    const local = loadLocalSettings();
    state.settings = Object.assign({ available: false }, SETTINGS_DEFAULTS, local);
  }
}

function applySettings(patch) {
  state.settings = Object.assign({}, state.settings, patch);
  if (isNative()) {
    saveNativeSettings({
      mode: state.settings.mode,
      vibrationMs: state.settings.vibrationMs,
      sound: state.settings.sound,
      keepAlive: state.settings.keepAlive,
      repeatAlertMinutes: state.settings.repeatAlertMinutes,
    });
    state.settings = readNativeSettings();
  } else {
    saveLocalSettings(state.settings);
  }
  renderAll();
}

function handleModeChange(mode) {
  if (!isNative()) {
    toast({ title: "全屏弹窗需在 APK 内使用", tone: "muted" });
    return;
  }
  applySettings({ mode: mode === "fullscreen" ? "fullscreen" : "notification" });
  const fullscreen = mode === "fullscreen";
  toast({
    title: fullscreen ? "已开启弹窗提醒" : "已切换为系统通知",
    body: fullscreen ? "亮屏时会弹出提醒界面，锁屏时全屏弹出" : "只在通知栏提醒，不再弹出界面",
    tone: "success",
    icon: "check",
  });
  if (fullscreen && !state.settings.overlay) {
    askConfirm({
      title: "允许亮屏弹窗？",
      body: "需要在系统设置里允许「显示在其他应用上层」，允许后手机亮屏、不在 App 内也会弹出提醒界面。",
      okText: "去授权",
      danger: false,
    }).then((confirmed) => {
      if (confirmed) handleOverlayAction();
    });
  }
}

function handleVibrationChange(value) {
  if (!isNative()) {
    toast({ title: "自定义震动需在 APK 内使用", tone: "muted" });
    return;
  }
  applySettings({ vibrationMs: Number(value) });
  toast({ title: "震动已更新", tone: "success", icon: "check" });
}

function toggleSoundSetting() {
  if (!isNative()) {
    toast({ title: "铃声设置需在 APK 内使用", tone: "muted" });
    return;
  }
  applySettings({ sound: state.settings.sound === false });
}

function toggleKeepAlive() {
  if (!isNative()) {
    toast({ title: "后台保活需在 APK 内使用", tone: "muted" });
    return;
  }
  const keepAlive = !state.settings.keepAlive;
  applySettings({ keepAlive: keepAlive });
  toast({ title: keepAlive ? "已开启后台常驻服务" : "已关闭后台常驻服务", tone: "success", icon: "check" });
}

function handleBatteryAction() {
  if (!isNative()) return;
  if (state.settings.batteryExempt) {
    toast({ title: "已加入电池优化白名单", tone: "success", icon: "check" });
    return;
  }
  requestBatteryExemption();
  toast({ title: "请在系统弹窗里允许后台运行" });
  window.setTimeout(function () {
    refreshNativeSettings();
    renderAll();
  }, 1500);
}

function handleFullScreenAction() {
  if (!isNative()) return;
  if (state.settings.fullScreenAllowed) {
    toast({ title: "全屏通知已允许", tone: "success", icon: "check" });
    return;
  }
  requestFullScreenPermission();
  toast({ title: "请在系统设置里允许全屏通知" });
  window.setTimeout(function () {
    refreshNativeSettings();
    renderAll();
  }, 1500);
}

function handleOverlayAction() {
  if (!isNative()) return;
  if (state.settings.overlay) {
    toast({ title: "已允许后台弹窗", tone: "success", icon: "check" });
    return;
  }
  requestOverlayPermission();
  toast({ title: "请允许「显示在其他应用上层」", body: "允许后手机亮屏、不在 App 内也能弹出提醒", tone: "info" });
  window.setTimeout(() => {
    state.nativeStatus = readNativeStatus();
    refreshNativeSettings();
    renderAll();
  }, 1600);
}

function handleNotifyAction() {
  if (isNative()) {
    if (state.nativeStatus.notifications === "granted") {
      toast({ title: "系统通知已开启", tone: "success", icon: "check" });
      return;
    }
    if (state.nativeStatus.notifications === "denied") {
      openNotificationSettings();
      toast({ title: "请在系统设置里允许通知" });
      return;
    }
    requestNotificationPermission();
    toast({ title: "请在系统弹窗里允许通知" });
    window.setTimeout(() => {
      state.nativeStatus = readNativeStatus();
      renderAll();
    }, 1200);
    return;
  }
  requestNotificationPermission();
  window.setTimeout(() => {
    state.nativeStatus = readNativeStatus();
    renderAll();
  }, 400);
}

function handleExactAction() {
  if (!isNative()) return;
  if (state.nativeStatus.exact === "granted") {
    toast({ title: "已允许精确提醒", tone: "success", icon: "check" });
    return;
  }
  requestExactAlarmPermission();
  toast({ title: "请在系统设置里允许「闹钟和提醒」" });
}

function handleTodayNotice() {
  const kind = els.todayNotice.dataset.notice;
  if (kind === "notify") {
    handleNotifyAction();
    return;
  }
  if (kind === "overlay") {
    handleOverlayAction();
    return;
  }
  if (kind === "exact") {
    handleExactAction();
    return;
  }
  if (kind === "resync") {
    refreshAlarms();
    renderAll();
    const count = Number(state.scheduledCount) || 0;
    toast({
      title: count > 0 ? "已重新排 " + count + " 条提醒" : "没有可排的定时提醒",
      body: count > 0 ? "到点会通过系统通知提醒你" : "只有带具体时间的提醒才会响",
      tone: count > 0 ? "success" : "warn",
      icon: "check",
    });
  }
}

function handleTestReminder() {
  if (isNative()) {
    if (state.nativeStatus.notifications !== "granted") {
      requestNotificationPermission();
      toast({ title: "先允许通知权限", body: "授权后再点一次测试", tone: "warn" });
      return;
    }
    const scheduled = sendTestNotification();
    const popup = state.settings && state.settings.mode === "fullscreen";
    toast({
      title: scheduled ? "已排测试提醒" : "排程失败",
      body: scheduled ? (popup ? "5 秒后会弹出提醒界面，可点「完成 / 稍后」" : "5 秒后应收到一条通知") : "请先在设置里允许通知权限",
      tone: scheduled ? "success" : "warn",
      icon: "bell",
    });
    return;
  }
  playChime();
  vibrate(60);
  if (!("Notification" in window)) {
    toast({ title: "当前浏览器不支持系统通知", body: "页面内横幅提醒仍然有效", tone: "warn" });
    return;
  }
  if (Notification.permission !== "granted") requestNotificationPermission();
  window.setTimeout(() => {
    if (Notification.permission === "granted") {
      webNotify("测试提醒", "能收到这条通知，说明提醒链路正常");
      toast({ title: "已发送测试通知", tone: "success", icon: "check" });
    } else {
      toast({ title: "通知尚未授权", body: "允许浏览器通知后才能收到", tone: "warn" });
    }
  }, 500);
}

function openTimePicker() {
  const parts = (state.form.time || "09:00").split(":").map(Number);
  const hours = parts[0] || 0;
  const minutes = parts[1] || 0;
  const hourItems = [];
  for (let hour = 0; hour < 24; hour += 1) hourItems.push({ value: hour, label: pad2(hour) + " 时" });
  const minuteItems = [];
  for (let minute = 0; minute < 60; minute += 5) minuteItems.push({ value: minute, label: pad2(minute) + " 分" });
  if (!minuteItems.some((entry) => entry.value === minutes)) {
    minuteItems.push({ value: minutes, label: pad2(minutes) + " 分" });
    minuteItems.sort((a, b) => a.value - b.value);
  }
  openPicker({
    title: "选择时间",
    columns: [
      { items: hourItems, value: hours },
      { items: minuteItems, value: minutes },
    ],
    onClear: () => {
      state.form.time = "";
      renderForm(state, new Date());
    },
    onConfirm: (values) => {
      state.form.time = pad2(Number(values[0]) || 0) + ":" + pad2(Number(values[1]) || 0);
      renderForm(state, new Date());
    },
  });
}

function openDatePicker() {
  const now = new Date();
  const items = [];
  for (let offset = 0; offset <= 366; offset += 1) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const dateStr = formatDate(date);
    const monthDay = date.getMonth() + 1 + "月" + date.getDate() + "日";
    let label = monthDay + " 周" + WEEKDAY_LABELS[date.getDay()];
    if (offset === 0) label = "今天 · " + monthDay;
    else if (offset === 1) label = "明天 · " + monthDay;
    else if (offset === 2) label = "后天 · " + monthDay;
    items.push({ value: dateStr, label: label });
  }
  const known = items.some((entry) => entry.value === state.form.date);
  openPicker({
    title: "选择日期",
    columns: [{ items: items, value: known ? state.form.date : formatDate(now) }],
    onConfirm: (values) => {
      state.form.date = values[0] || formatDate(new Date());
      if (state.form.repeat === "weekly" && state.form.weekdays.length === 0) {
        state.form.weekdays = [weekdayOf(state.form.date)];
      }
      renderForm(state, new Date());
    },
  });
}

let audioContext = null;

function ensureAudio() {
  if (audioContext) return audioContext;
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return null;
  try {
    audioContext = new AudioCtor();
  } catch (error) {
    audioContext = null;
  }
  return audioContext;
}

function unlockAudio() {
  const context = ensureAudio();
  if (context && context.state === "suspended") {
    context.resume().catch(function () {});
  }
}

function playChime() {
  const context = ensureAudio();
  if (!context) return;
  if (context.state === "suspended") context.resume().catch(function () {});
  try {
    const start = context.currentTime + 0.02;
    [880, 1174.66].forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      const at = start + index * 0.2;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.18, at + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.18);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(at);
      oscillator.stop(at + 0.2);
    });
  } catch (error) {
    // 无法播放提示音时保持静默
  }
}

function showNextReminder() {
  if (state.reminder) return;
  const next = state.reminderQueue.shift();
  if (!next) {
    hideReminderBanner();
    return;
  }
  state.reminder = next;
  renderReminderBanner(state, next);
}

function dismissReminder() {
  const reminder = state.reminder;
  if (reminder) {
    const key = reminder.key || reminder.item.id + "@" + reminder.date;
    markReminderHandled(key);
    dismissNativeNotification(key);
  }
  state.reminder = null;
  hideReminderBanner();
  window.setTimeout(showNextReminder, 280);
}

function pushReminder(item, date, key, missed) {
  if (isDone(item, date)) return;
  state.reminderQueue.push({ item: item, date: date, key: key, missed: Boolean(missed) });
  showNextReminder();
}

// 到点提醒：页面内用醒目横幅（可完成 / 稍后），页面在后台时由系统通知兜底
function fireHits(hits, now, missed) {
  hits.forEach((hit) => {
    state.fired[hit.key] = now.toISOString();
    const body = (hit.item.time || "全天") + (hit.item.note ? " · " + hit.item.note : "");
    webNotify(hit.item.title, body);
    pushReminder(hit.item, hit.date, hit.key, missed);
  });
  saveFired(state.fired);
  vibrate(220);
  playChime();
}

// 稍后提醒到点后重新弹横幅（不受「已提醒过」去重影响）
function processSnoozes(now) {
  if (!state.snoozes.length) return false;
  const due = state.snoozes.filter((entry) => entry.at <= now.getTime());
  if (due.length === 0) return false;
  state.snoozes = state.snoozes.filter((entry) => entry.at > now.getTime());
  let pushed = 0;
  due.forEach((entry) => {
    if (isDone(entry.item, entry.date) || !occursOn(entry.item, entry.date)) return;
    state.fired[entry.key] = now.toISOString();
    pushReminder(entry.item, entry.date, entry.key, false);
    pushed += 1;
  });
  if (pushed === 0) return false;
  saveFired(state.fired);
  vibrate(220);
  playChime();
  return true;
}

function tick(graceMs) {
  const now = new Date();
  const dateStr = formatDate(now);
  // 先跨天清空去重记录，再判断到点，避免 00:00 的提醒先记一次又被清掉、下一轮重复弹
  if (dateStr !== state.lastDate) {
    state.fired = {};
    saveFired(state.fired);
  }
  const hits = dueNotifications(state.items, now, state.fired, graceMs || 5 * 60 * 1000);
  let changed = false;
  if (hits.length > 0) {
    fireHits(hits, now, Boolean(graceMs && graceMs > 5 * 60 * 1000));
    changed = true;
  }
  if (processSnoozes(now)) changed = true;
  state.lastTickAt = now.getTime();
  const shouldRender = changed || dateStr !== state.lastDate || now.getMinutes() !== state.lastMinute;
  if (shouldRender) {
    render(state, now);
    state.lastDate = dateStr;
    state.lastMinute = now.getMinutes();
  }
}

let tickTimer = 0;

function startTicker() {
  if (tickTimer) return;
  tickTimer = window.setInterval(tick, 15000);
}

function stopTicker() {
  if (!tickTimer) return;
  window.clearInterval(tickTimer);
  tickTimer = 0;
}

// 回到 App 时补发离开期间错过的提醒（最多补 1 小时，更早的在「已过期」里处理）
function handleResume() {
  state.nativeStatus = readNativeStatus();
  refreshNativeSettings();
  const synced = applyPendingCompletions();
  refreshAlarms();
  const now = Date.now();
  const since = state.lastTickAt ? now - state.lastTickAt : 0;
  const grace = Math.min(Math.max(since, 5 * 60 * 1000), 60 * 60 * 1000);
  tick(grace);
  if (state.reminder && isDone(state.reminder.item, state.reminder.date)) dismissReminder();
  renderAll();
  if (synced > 0) {
    refreshAlarms();
    toast({ title: "已同步 " + synced + " 条提醒完成", tone: "success", icon: "check" });
  }
}

function handleBack() {
  if (state.reminder) {
    dismissReminder();
    return "true";
  }
  if (isQuickComposerOpen()) {
    closeQuickComposer();
    return "true";
  }
  if (isConfirmOpen()) {
    closeConfirm(false);
    return "true";
  }
  if (isPickerOpen()) {
    closePicker();
    return "true";
  }
  if (isEditorOpen()) {
    closeEditorState();
    return "true";
  }
  if (state.view !== "today") {
    switchView("today");
    return "true";
  }
  return "false";
}

function handleTaskListClick(event) {
  const actionNode = event.target.closest("[data-action]");
  const listItem = event.target.closest(".task");
  if (!actionNode || !listItem) return;
  if (actionNode.dataset.action === "toggle") toggleDone(listItem.dataset.id, listItem.dataset.date);
  else if (actionNode.dataset.action === "edit") openEdit(listItem.dataset.id);
}

function resetQuickAdd() {
  els.quickAddInput.value = "";
  state.quickText = "";
  state.quickParsed = null;
  state.quickPriority = null;
  renderQuickAdd(state, new Date());
  syncQuickGhost();
}

function openQuickAddSheet() {
  resetQuickAdd();
  openQuickComposer(state, new Date());
  vibrate(8);
}

// 快速添加面板里的「详细设置」：把已解析的结果带进完整编辑表单
function openQuickMore() {
  const text = els.quickAddInput.value.trim();
  const now = new Date();
  if (text) {
    const parsed = parseQuickAdd(text, now);
    if (parsed.ok) {
      state.editingId = null;
      state.form = {
        title: parsed.title,
        note: "",
        time: parsed.time,
        date: parsed.date,
        repeat: parsed.repeat,
        weekdays: parsed.weekdays.slice(),
        priority: typeof state.quickPriority === "number" ? state.quickPriority : parsed.priority || 0,
      };
    } else {
      resetForm();
    }
  } else {
    resetForm();
  }
  closeQuickComposer();
  openEditor(state, now);
}

function handleReminderDone() {
  const reminder = state.reminder;
  if (reminder) {
    toggleDone(reminder.item.id, reminder.date);
    vibrate(12);
  }
  dismissReminder();
}

function handleReminderSnooze() {
  const reminder = state.reminder;
  if (reminder) {
    state.snoozes.push({
      item: reminder.item,
      date: reminder.date,
      key: reminder.key || occurrenceKey(reminder.item, reminder.date),
      at: Date.now() + 5 * 60 * 1000,
    });
    toast({ title: "5 分钟后再提醒", body: reminder.item.title, tone: "success", icon: "bell" });
  }
  dismissReminder();
}

function bindEvents() {
  els.fab.addEventListener("click", openQuickAddSheet);
  els.tabbar.addEventListener("click", (event) => {
    const button = event.target.closest("[data-view]");
    if (!button) return;
    switchView(button.dataset.view);
    vibrate(8);
  });
  els.todayList.addEventListener("click", handleTaskListClick);
  els.todayOverdue.addEventListener("click", handleTaskListClick);
  els.todayNotice.addEventListener("click", handleTodayNotice);
  els.doneHead.addEventListener("click", () => {
    state.doneOpen = !state.doneOpen;
    renderAll();
    vibrate(8);
  });
  els.plansSearch.addEventListener("input", () => {
    state.plansQuery = els.plansSearch.value;
    renderAll();
  });
  els.settingTheme.addEventListener("click", (event) => {
    const button = event.target.closest("[data-theme-mode]");
    if (button) setTheme(button.dataset.themeMode);
  });
  els.reminderDone.addEventListener("click", handleReminderDone);
  els.reminderSnooze.addEventListener("click", handleReminderSnooze);
  els.reminderClose.addEventListener("click", dismissReminder);
  els.plansList.addEventListener("click", (event) => {
    const listItem = event.target.closest(".plan");
    if (listItem) openEdit(listItem.dataset.id);
  });
  els.plansFilter.addEventListener("click", (event) => {
    const button = event.target.closest("[data-filter]");
    if (!button) return;
    state.plansFilter = button.dataset.filter;
    renderAll();
  });
  els.fTitle.addEventListener("input", () => {
    state.form.title = els.fTitle.value;
  });
  els.fNote.addEventListener("input", () => {
    state.form.note = els.fNote.value;
  });
  els.repeatOptions.addEventListener("click", (event) => {
    const button = event.target.closest("[data-repeat]");
    if (!button) return;
    const mode = button.dataset.repeat;
    if (mode === "workdays") {
      state.form.repeat = "weekly";
      state.form.weekdays = [1, 2, 3, 4, 5];
    } else {
      state.form.repeat = mode;
      // 从「工作日」切回「每周」时给一个默认星期，避免还停留在工作日选中态
      if (mode === "weekly" && (state.form.weekdays.length === 0 || isWorkdays(state.form.weekdays))) {
        state.form.weekdays = [weekdayOf(state.form.date || formatDate(new Date()))];
      }
    }
    renderForm(state, new Date());
  });
  els.weekdayRow.addEventListener("click", (event) => {
    const button = event.target.closest("[data-weekday]");
    if (!button) return;
    const day = Number(button.dataset.weekday);
    const index = state.form.weekdays.indexOf(day);
    if (index === -1) state.form.weekdays.push(day);
    else state.form.weekdays.splice(index, 1);
    state.form.weekdays = sortedWeekdays(state.form.weekdays);
    renderForm(state, new Date());
  });
  els.pickTime.addEventListener("click", openTimePicker);
  els.pickDate.addEventListener("click", openDatePicker);
  els.saveBtn.addEventListener("click", saveForm);
  els.deleteBtn.addEventListener("click", deleteEditing);
  els.quickAddForm.addEventListener("submit", handleQuickAddSubmit);
  els.quickAddInput.addEventListener("input", handleQuickAddInput);
  els.quickAddInput.addEventListener("focus", handleQuickAddFocus);
  els.quickAddInput.addEventListener("scroll", syncQuickGhost, { passive: true });
  els.quickFlag.addEventListener("click", handleQuickFlagClick);
  els.quickMore.addEventListener("click", openQuickMore);
  els.priorityOptions.addEventListener("click", (event) => {
    const button = event.target.closest("[data-priority]");
    if (!button) return;
    state.form.priority = Number(button.dataset.priority) || 0;
    renderForm(state, new Date());
  });
  els.settingMode.addEventListener("click", (event) => {
    const button = event.target.closest("[data-mode]");
    if (button) handleModeChange(button.dataset.mode);
  });
  els.settingVibration.addEventListener("click", (event) => {
    const button = event.target.closest("[data-vibration]");
    if (button) handleVibrationChange(button.dataset.vibration);
  });
  els.settingRepeatAlert.addEventListener("click", (event) => {
    const button = event.target.closest("[data-repeat-alert]");
    if (!button) return;
    if (!isNative()) {
      toast({ title: "重复提醒需在 APK 内使用", tone: "muted" });
      return;
    }
    const minutes = Number(button.dataset.repeatAlert) || 0;
    applySettings({ repeatAlertMinutes: minutes });
    toast({
      title: minutes > 0 ? "已开启重复提醒：每 " + minutes + " 分钟" : "已关闭重复提醒",
      body: minutes > 0 ? "到点没处理会再提醒，最多 2 次" : "",
      tone: "success",
      icon: "check",
    });
  });
  els.quickChips.addEventListener("click", (event) => {
    const button = event.target.closest("[data-fill]");
    if (!button) return;
    els.quickAddInput.value = button.dataset.fill;
    els.quickAddInput.focus();
    handleQuickAddInput();
    vibrate(8);
  });
  els.settingSound.addEventListener("click", toggleSoundSetting);
  els.settingKeepalive.addEventListener("click", toggleKeepAlive);
  els.settingBatteryBtn.addEventListener("click", handleBatteryAction);
  els.settingFullscreenBtn.addEventListener("click", handleFullScreenAction);
  els.settingOverlayBtn.addEventListener("click", handleOverlayAction);
  els.calPrev.addEventListener("click", () => shiftCalendarMonth(-1));
  els.calNext.addEventListener("click", () => shiftCalendarMonth(1));
  els.calToday.addEventListener("click", goCalendarToday);
  els.calGrid.addEventListener("click", (event) => {
    const cell = event.target.closest("[data-date]");
    if (cell) selectCalendarDate(cell.dataset.date);
  });
  els.calList.addEventListener("click", handleTaskListClick);
  els.settingNotifyBtn.addEventListener("click", handleNotifyAction);
  els.settingExactBtn.addEventListener("click", handleExactAction);
  els.settingTestBtn.addEventListener("click", handleTestReminder);
  els.settingClear.addEventListener("click", clearAll);
  document.addEventListener("pointerdown", unlockAudio, { once: true });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (isQuickComposerOpen()) closeQuickComposer();
    else if (isConfirmOpen()) closeConfirm(false);
    else if (isPickerOpen()) closePicker();
    else if (isEditorOpen()) closeEditorState();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopTicker();
      return;
    }
    handleResume();
    startTicker();
  });
}

function init() {
  state.items = loadItems();
  const synced = applyPendingCompletions();
  state.fired = loadFired();
  state.form.time = "";
  state.form.date = formatDate(new Date());
  state.calendar = { year: new Date().getFullYear(), month: new Date().getMonth(), selectedDate: formatDate(new Date()) };
  state.nativeStatus = readNativeStatus();
  refreshNativeSettings();
  bindEvents();
  setView(state.view);
  refreshAlarms();
  renderAll();
  state.lastDate = formatDate(new Date());
  state.lastMinute = new Date().getMinutes();
  state.lastTickAt = Date.now();
  startTicker();
  window.__onNativeResume = handleResume;
  window.__onNativePermission = function () {
    state.nativeStatus = readNativeStatus();
    refreshNativeSettings();
    renderAll();
  };
  window.__onPermissionChange = window.__onNativePermission;
  if (synced > 0) toast({ title: "已同步 " + synced + " 条提醒完成", tone: "success", icon: "check" });
  window.__handleBack = handleBack;
  window.__onNativeShortcut = function (name) {
    if (name === "new") openQuickAddSheet();
    else if (name === "today") switchView("today");
  };
  state.theme = loadTheme();
  applyTheme();
  const onSystemThemeChange = function () {
    if (state.theme === "system") applyTheme();
  };
  if (darkQuery.addEventListener) darkQuery.addEventListener("change", onSystemThemeChange);
  else if (darkQuery.addListener) darkQuery.addListener(onSystemThemeChange);
}

init();
