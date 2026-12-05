// 应用状态、事件绑定与提醒调度

import { WEEKDAY_LABELS, pad2, formatDate, parseDate, occursOn, dueNotifications, weekdayOf, sortedWeekdays, repeatLabel } from "./reminders.js";
import { parseQuickAdd, describeQuickAdd } from "./quick-add.js";
import { REPEAT_VALUES, createId, loadFired, loadItems, loadLocalSettings, pruneFired, saveFired, saveItems, saveLocalSettings } from "./store.js";
import { isNative, readNativeSettings, readNativeStatus, requestBatteryExemption, requestExactAlarmPermission, requestFullScreenPermission, requestNotificationPermission, saveNativeSettings, setNativeTheme, syncNativeAlarms, vibrate, webNotify } from "./native.js";
import { askConfirm, closeConfirm, closeEditor, closePicker, closeQuickComposer, els, isConfirmOpen, isEditorOpen, isPickerOpen, isQuickComposerOpen, openEditor, openPicker, openQuickComposer, render, renderForm, renderQuickAdd, setView, toast } from "./ui.js";

const SETTINGS_DEFAULTS = {
  mode: "notification",
  vibrationMs: 1200,
  sound: true,
  keepAlive: false,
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

// 先让页面画出结果，再走 JS 桥同步系统闹钟，避免点按卡顿
let alarmTimer = 0;
function syncAfterChange() {
  renderAll();
  if (alarmTimer) window.clearTimeout(alarmTimer);
  alarmTimer = window.setTimeout(function () {
    alarmTimer = 0;
    refreshAlarms();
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
    body: state.form.date + (state.form.time ? " " + state.form.time : " 全天") + " · " + repeatLabel(item),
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
  state.items = state.items.filter((candidate) => candidate.id !== id);
  persist();
  closeEditorState();
  syncAfterChange();
  toast({ title: "已删除", tone: "muted", icon: "trash" });
}

function toggleDone(id, dateStr) {
  const item = findItem(id);
  if (!item) return;
  const date = dateStr || formatDate(new Date());
  if (!occursOn(item, date)) return;
  if (!item.completions) item.completions = {};
  if (item.completions[date]) delete item.completions[date];
  else item.completions[date] = new Date().toISOString();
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
  toast({
    title: mode === "fullscreen" ? "已开启全屏弹窗提醒" : "已切换为系统通知",
    tone: "success",
    icon: "check",
  });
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

function handleNotifyAction() {
  if (isNative()) {
    if (state.nativeStatus.notifications === "granted") {
      toast({ title: "系统通知已开启", tone: "success", icon: "check" });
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

function fireHits(hits, now) {
  hits.forEach((hit) => {
    state.fired[hit.key] = now.toISOString();
    const body = hit.item.time + (hit.item.note ? " · " + hit.item.note : "");
    toast({ title: hit.item.title, body: body, tone: "reminder", icon: "bell", ttl: 8000 });
    webNotify(hit.item.title, body);
  });
  saveFired(state.fired);
  vibrate(220);
  playChime();
}

function tick() {
  const now = new Date();
  const hits = dueNotifications(state.items, now, state.fired, 5 * 60 * 1000);
  if (hits.length > 0) fireHits(hits, now);
  const dateStr = formatDate(now);
  if (dateStr !== state.lastDate) {
    state.fired = {};
    pruneFired(state.fired);
    saveFired(state.fired);
  }
  const shouldRender = hits.length > 0 || dateStr !== state.lastDate || now.getMinutes() !== state.lastMinute;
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

function handleResume() {
  state.nativeStatus = readNativeStatus();
  refreshNativeSettings();
  refreshAlarms();
  tick();
  renderAll();
}

function handleBack() {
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

function bindEvents() {
  els.fab.addEventListener("click", openQuickAddSheet);
  els.tabbar.addEventListener("click", (event) => {
    const button = event.target.closest("[data-view]");
    if (!button) return;
    switchView(button.dataset.view);
    vibrate(8);
  });
  els.todayList.addEventListener("click", handleTaskListClick);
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
    state.form.repeat = button.dataset.repeat;
    if (state.form.repeat === "weekly" && state.form.weekdays.length === 0) {
      state.form.weekdays = [weekdayOf(state.form.date || formatDate(new Date()))];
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
  els.settingSound.addEventListener("click", toggleSoundSetting);
  els.settingKeepalive.addEventListener("click", toggleKeepAlive);
  els.settingBatteryBtn.addEventListener("click", handleBatteryAction);
  els.settingFullscreenBtn.addEventListener("click", handleFullScreenAction);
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
  startTicker();
  window.__onNativeResume = handleResume;
  window.__onNativePermission = function () {
    state.nativeStatus = readNativeStatus();
    refreshNativeSettings();
    renderAll();
  };
  window.__onPermissionChange = window.__onNativePermission;
  window.__handleBack = handleBack;
  const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
  const applyTheme = function () {
    setNativeTheme(darkQuery.matches);
  };
  applyTheme();
  if (darkQuery.addEventListener) darkQuery.addEventListener("change", applyTheme);
  else if (darkQuery.addListener) darkQuery.addListener(applyTheme);
}

init();
