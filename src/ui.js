// 界面渲染与通用弹层组件

import { WEEKDAY_LABELS, formatDate, dueAt, friendlyDate, repeatLabel, todayItems, nextOccurrence, isDone, occursOn, hasTime, isOverdueRow, isWorkdays, pastDueItems, overdueDays, pad2 } from "./reminders.js";
import { PRIORITY_LABELS } from "./quick-add.js";

export const els = {
  body: document.body,
  hero: document.querySelector(".hero"),
  viewToday: document.getElementById("view-today"),
  viewPlans: document.getElementById("view-plans"),
  viewCalendar: document.getElementById("view-calendar"),
  viewSettings: document.getElementById("view-settings"),
  greet: document.getElementById("greet"),
  todayDate: document.getElementById("today-date"),
  todayRing: document.getElementById("today-ring"),
  ringBar: document.getElementById("ring-bar"),
  ringText: document.getElementById("ring-text"),
  todaySummary: document.getElementById("today-summary"),
  todayHint: document.getElementById("today-hint"),
  todayCountLabel: document.getElementById("today-count-label"),
  todayMainHead: document.getElementById("today-main-head"),
  todayList: document.getElementById("today-list"),
  todayEmpty: document.getElementById("today-empty"),
  todayNotice: document.getElementById("today-notice"),
  todayNoticeText: document.getElementById("today-notice-text"),
  todayNoticeAction: document.getElementById("today-notice-action"),
  overdueHead: document.getElementById("overdue-head"),
  overdueCount: document.getElementById("overdue-count"),
  todayOverdue: document.getElementById("today-overdue"),
  doneHead: document.getElementById("done-head"),
  doneCount: document.getElementById("done-count"),
  todayDone: document.getElementById("today-done"),
  plansSearch: document.getElementById("plans-search"),
  plansEmptyTitle: document.getElementById("plans-empty-title"),
  plansEmptyText: document.getElementById("plans-empty-text"),
  settingTheme: document.getElementById("setting-theme"),
  settingThemeValue: document.getElementById("setting-theme-value"),
  reminderBanner: document.getElementById("reminder-banner"),
  reminderTitle: document.getElementById("reminder-title"),
  reminderMeta: document.getElementById("reminder-meta"),
  reminderSnooze: document.getElementById("reminder-snooze"),
  reminderDone: document.getElementById("reminder-done"),
  reminderClose: document.getElementById("reminder-close"),
  quickOverlay: document.getElementById("quick-overlay"),
  quickMore: document.getElementById("quick-more"),
  quickChips: document.getElementById("quick-chips"),
  quickAddForm: document.getElementById("quick-add-form"),
  quickAddInput: document.getElementById("quick-add-input"),
  quickGhost: document.getElementById("quick-ghost"),
  quickResult: document.getElementById("quick-result"),
  quickWhen: document.getElementById("quick-when"),
  quickWhenDate: document.getElementById("quick-when-date"),
  quickWhenTime: document.getElementById("quick-when-time"),
  quickTags: document.getElementById("quick-tags"),
  quickSend: document.getElementById("quick-send"),
  quickFlag: document.getElementById("quick-flag"),
  quickFlagLabel: document.getElementById("quick-flag-label"),
  plansSub: document.getElementById("plans-sub"),
  plansFilter: document.getElementById("plans-filter"),
  plansList: document.getElementById("plans-list"),
  plansEmpty: document.getElementById("plans-empty"),
  calTitle: document.getElementById("cal-title"),
  calPrev: document.getElementById("cal-prev"),
  calNext: document.getElementById("cal-next"),
  calToday: document.getElementById("cal-today"),
  calGrid: document.getElementById("cal-grid"),
  calDayTitle: document.getElementById("cal-day-title"),
  calDayCount: document.getElementById("cal-day-count"),
  calList: document.getElementById("cal-list"),
  calEmpty: document.getElementById("cal-empty"),
  settingsMode: document.getElementById("settings-mode"),
  settingMode: document.getElementById("setting-mode"),
  settingModeValue: document.getElementById("setting-mode-value"),
  settingVibration: document.getElementById("setting-vibration"),
  settingRepeatAlert: document.getElementById("setting-repeat-alert"),
  settingSound: document.getElementById("setting-sound"),
  settingFullscreen: document.getElementById("setting-fullscreen"),
  settingFullscreenDot: document.getElementById("setting-fullscreen-dot"),
  settingFullscreenDesc: document.getElementById("setting-fullscreen-desc"),
  settingFullscreenBtn: document.getElementById("setting-fullscreen-btn"),
  settingOverlay: document.getElementById("setting-overlay"),
  settingOverlayDot: document.getElementById("setting-overlay-dot"),
  settingOverlayDesc: document.getElementById("setting-overlay-desc"),
  settingOverlayBtn: document.getElementById("setting-overlay-btn"),
  settingBattery: document.getElementById("setting-battery"),
  settingBatteryDot: document.getElementById("setting-battery-dot"),
  settingBatteryDesc: document.getElementById("setting-battery-desc"),
  settingBatteryBtn: document.getElementById("setting-battery-btn"),
  settingKeepalive: document.getElementById("setting-keepalive"),
  settingKeepaliveCard: document.getElementById("setting-keepalive-card"),
  settingNotifyDot: document.getElementById("setting-notify-dot"),
  settingNotifyDesc: document.getElementById("setting-notify-desc"),
  settingNotifyBtn: document.getElementById("setting-notify-btn"),
  settingExact: document.getElementById("setting-exact"),
  settingExactDot: document.getElementById("setting-exact-dot"),
  settingExactDesc: document.getElementById("setting-exact-desc"),
  settingExactBtn: document.getElementById("setting-exact-btn"),
  settingTestBtn: document.getElementById("setting-test-btn"),
  settingScheduled: document.getElementById("setting-scheduled"),
  settingVersion: document.getElementById("setting-version"),
  settingClear: document.getElementById("setting-clear"),
  tabbar: document.getElementById("tabbar"),
  navBadge: document.getElementById("nav-badge"),
  fab: document.getElementById("fab"),
  editorOverlay: document.getElementById("editor-overlay"),
  editorTitle: document.getElementById("editor-title"),
  editorClose: document.getElementById("editor-close"),
  fTitle: document.getElementById("f-title"),
  fNote: document.getElementById("f-note"),
  repeatOptions: document.getElementById("repeat-options"),
  weekdayRow: document.getElementById("weekday-row"),
  pickTime: document.getElementById("pick-time"),
  pickDate: document.getElementById("pick-date"),
  pickDateCaption: document.getElementById("pick-date-caption"),
  fTimeLabel: document.getElementById("f-time-label"),
  fDateLabel: document.getElementById("f-date-label"),
  priorityOptions: document.getElementById("priority-options"),
  timeHint: document.getElementById("time-hint"),
  saveBtn: document.getElementById("save-btn"),
  deleteBtn: document.getElementById("delete-btn"),
  pickerOverlay: document.getElementById("picker-overlay"),
  pickerTitle: document.getElementById("picker-title"),
  wheels: document.getElementById("wheels"),
  pickerConfirm: document.getElementById("picker-confirm"),
  pickerCancel: document.getElementById("picker-cancel"),
  pickerCancelIcon: document.getElementById("picker-cancel-icon"),
  pickerClear: document.getElementById("picker-clear"),
  confirmOverlay: document.getElementById("confirm-overlay"),
  confirmTitle: document.getElementById("confirm-title"),
  confirmBody: document.getElementById("confirm-body"),
  confirmCancel: document.getElementById("confirm-cancel"),
  confirmOk: document.getElementById("confirm-ok"),
  toasts: document.getElementById("toasts"),
};

const RING_RADIUS = 26;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

// DOM 更新小工具：内容没变就不碰 DOM，减少重排与闪烁
function setHtml(node, html) {
  if (!node || node.__memoHtml === html) return;
  node.__memoHtml = html;
  node.innerHTML = html;
}

function setText(node, text) {
  if (node && node.textContent !== text) node.textContent = text;
}

function setHidden(node, hidden) {
  if (node && node.hidden !== hidden) node.hidden = hidden;
}

export function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (character) => {
    const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return map[character];
  });
}

export function icon(name, extraClass) {
  return '<svg class="icon' + (extraClass ? " " + extraClass : "") + '" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
}

function greeting(now) {
  const hour = now.getHours();
  if (hour < 5) return "夜深了";
  if (hour < 11) return "早上好";
  if (hour < 13) return "中午好";
  if (hour < 18) return "下午好";
  if (hour < 23) return "晚上好";
  return "夜深了";
}

function fullDateLabel(now) {
  return now.getMonth() + 1 + "月" + now.getDate() + "日 · 周" + WEEKDAY_LABELS[now.getDay()];
}

export function dateLabel(dateStr, now) {
  const current = now || new Date();
  if (dateStr === formatDate(current)) return "今天";
  return friendlyDate(dateStr, current);
}

function timeLeftLabel(due, now) {
  const minutes = Math.round((due - now) / 60000);
  if (minutes === 0) return "就在现在";
  if (minutes > 0) {
    if (minutes < 60) return minutes + " 分钟后";
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return "还有 " + hours + " 小时" + (rest ? " " + rest + " 分" : "");
  }
  const late = -minutes;
  if (late < 60) return "已过 " + late + " 分钟";
  const hours = Math.floor(late / 60);
  const rest = late % 60;
  return "已过 " + hours + " 小时" + (rest ? " " + rest + " 分" : "");
}

function updateRing(done, total) {
  const ratio = total > 0 ? done / total : 0;
  els.ringBar.style.strokeDasharray = String(RING_LENGTH);
  els.ringBar.style.strokeDashoffset = String(RING_LENGTH * (1 - ratio));
  els.ringText.textContent = total > 0 ? done + "/" + total : "0";
  els.todayRing.classList.toggle("is-complete", total > 0 && done === total);
}

function repeatIcon(repeat) {
  if (repeat === "once") return "bell";
  if (repeat === "daily") return "sun";
  if (repeat === "weekly") return "calendar";
  return "repeat";
}

function monthDayLabel(dateStr) {
  const parts = String(dateStr).split("-").map(Number);
  return parts[1] + "月" + parts[2] + "日";
}

function taskRow(row, now, options) {
  const settings = options || {};
  const item = row.item;
  const timed = hasTime(item);
  const todayStr = formatDate(now);
  const pastDate = row.date < todayStr;
  const overdue = isOverdueRow(row, now);
  const className = "task" + (row.done ? " is-done" : "") + (overdue ? " is-overdue" : "");
  const meta = [];
  if (item.priority > 0) {
    meta.push('<span class="prio prio--' + item.priority + '">' + icon("flag") + "</span>");
  }
  if (pastDate) meta.push('<span class="task__date">' + esc(monthDayLabel(row.date)) + "</span>");
  meta.push('<span class="task__time">' + (timed ? esc(item.time) : "全天") + "</span>");
  meta.push('<span class="tag">' + esc(repeatLabel(item)) + "</span>");
  if (row.done) meta.push('<span class="tag tag--ok">完成</span>');
  else if (overdue) {
    meta.push('<span class="tag tag--warn">' + (pastDate ? "过期 " + overdueDays(row.date, now) + " 天" : "已过时") + "</span>");
  } else if (timed && settings.relative) meta.push('<span class="task__status">' + esc(timeLeftLabel(row.due, now)) + "</span>");
  if (item.note) meta.push('<span class="task__note">' + esc(item.note) + "</span>");
  return (
    '<li class="' + className + '" data-id="' + esc(item.id) + '" data-date="' + esc(row.date) + '">' +
    '<button type="button" class="task__check" data-action="toggle" aria-label="' + (row.done ? "取消完成" : "标记完成") + '">' +
    icon("check") +
    "</button>" +
    '<div class="task__main" data-action="edit">' +
    '<div class="task__line"><span class="task__title">' + esc(item.title) + "</span></div>" +
    '<div class="task__meta">' + meta.join("") + "</div>" +
    "</div>" +
    '<span class="task__chevron">' + icon("chevron") + "</span>" +
    "</li>"
  );
}

function calendarRows(items, dateStr) {
  return items
    .filter((item) => occursOn(item, dateStr))
    .map((item) => ({ item: item, date: dateStr, due: dueAt(item, dateStr), done: isDone(item, dateStr) }))
    .sort((a, b) => {
      if (a.done !== b.done) return Number(a.done) - Number(b.done);
      const priorityDiff = (b.item.priority || 0) - (a.item.priority || 0);
      if (priorityDiff !== 0) return priorityDiff;
      if ((a.due === null) !== (b.due === null)) return a.due === null ? -1 : 1;
      if (a.due && b.due) return a.due - b.due;
      return a.item.title.localeCompare(b.item.title, "zh");
    });
}

// 通知/精确闹钟/排程没就绪时，在今日页顶部提示，避免「设了提醒却收不到」
function renderTodayNotice(state, now) {
  const status = state.nativeStatus || { available: false };
  // 只有「还有下一次」的定时提醒才需要排系统闹钟，全部过期时不要误报
  const timedItems = state.items.some((item) => hasTime(item) && nextOccurrence(item, now));
  let text = "";
  let action = "";
  let kind = "";
  if (status.available) {
    if (status.notifications !== "granted") {
      text = status.notifications === "denied" ? "通知权限被拒绝，到点收不到提醒" : "通知未开启，到点可能收不到提醒";
      action = status.notifications === "denied" ? "去设置" : "开启";
      kind = "notify";
    } else if (timedItems && Number(state.scheduledCount) === 0) {
      text = "系统提醒还没排上，点什么都没响多半是这里";
      action = "重排";
      kind = "resync";
    } else if (state.settings && state.settings.mode === "fullscreen" && !state.settings.overlay) {
      text = "亮屏弹窗需要「悬浮窗」权限，否则亮屏时只能收到通知";
      action = "去授权";
      kind = "overlay";
    } else if (status.exact === "denied") {
      text = "未允许精确闹钟，省电模式下提醒可能晚几分钟";
      action = "去授权";
      kind = "exact";
    }
  } else if (timedItems && "Notification" in window && Notification.permission !== "granted") {
    text = Notification.permission === "denied" ? "浏览器通知被拒绝，关掉页面就收不到提醒" : "浏览器通知未开启，关掉页面就收不到提醒";
    action = "开启";
    kind = "notify";
  }
  setText(els.todayNoticeText, text);
  setText(els.todayNoticeAction, action);
  if (kind) els.todayNotice.dataset.notice = kind;
  else els.todayNotice.removeAttribute("data-notice");
  setHidden(els.todayNotice, !kind);
}

function renderToday(state, now, precomputedRows) {
  const rows = precomputedRows || todayItems(state.items, now);
  setText(els.greet, greeting(now));
  setText(els.todayDate, fullDateLabel(now));
  const total = rows.length;
  const done = rows.filter((row) => row.done).length;
  const pending = total - done;
  const doneRows = rows.filter((row) => row.done);
  const todayOverdue = rows.filter((row) => isOverdueRow(row, now));
  const upcoming = rows.filter((row) => !row.done && !isOverdueRow(row, now));
  const overdueRows = todayOverdue.concat(pastDueItems(state.items, now));
  updateRing(done, total);
  // pending 已经包含今天到点的那部分，往期过期要单独算，避免重复计数
  const pastOverdue = overdueRows.length - todayOverdue.length;
  let summary;
  if (total === 0 && overdueRows.length === 0) summary = "今天还没有安排";
  else if (total === 0) summary = "今天没有安排，还有 " + overdueRows.length + " 件过期";
  else if (pending === 0 && overdueRows.length === 0) summary = "今天的安排都完成了 🎉";
  else if (pending === 0) summary = "今天的安排都完成了，还有 " + overdueRows.length + " 件过期";
  else summary = "还有 " + pending + " 件事要做" + (pastOverdue > 0 ? " · " + pastOverdue + " 件已过期" : "");
  setText(els.todaySummary, summary);
  const celebrate = total > 0 && pending === 0 && overdueRows.length === 0;
  if (els.hero) els.hero.classList.toggle("is-celebrate", celebrate);
  // 顶部提示优先展示「下一件」，比固定文案更有用
  const timedNext = upcoming.filter((row) => row.due && row.due > now).sort((a, b) => a.due - b.due)[0];
  const nextRow = timedNext || upcoming.find((row) => !row.due);
  let hint;
  if (overdueRows.length > 0) hint = "过期提醒在下方，也可以补完成或改时间";
  else if (total === 0) hint = "点右下角 +，试试「明天 9 点交房租」";
  else if (pending === 0) hint = "辛苦啦，点「已完成」可以回看";
  else if (nextRow) {
    const when = nextRow.due ? nextRow.item.time : "全天";
    const left = nextRow.due && nextRow.due > now ? timeLeftLabel(nextRow.due, now) : "";
    hint = "下一件：" + when + " " + nextRow.item.title + (left ? " · " + left : "");
  } else hint = "按时间顺序完成它们吧";
  setText(els.todayHint, hint);
  setText(els.todayCountLabel, total + " 件");
  const empty = total === 0 && overdueRows.length === 0;
  setHidden(els.todayEmpty, !empty);
  setHidden(els.todayMainHead, upcoming.length === 0);
  setHidden(els.todayList, upcoming.length === 0);
  setHtml(els.todayList, upcoming.map((row) => taskRow(row, now, { relative: true })).join(""));
  setHidden(els.overdueHead, overdueRows.length === 0);
  setHidden(els.todayOverdue, overdueRows.length === 0);
  setText(els.overdueCount, overdueRows.length + " 件");
  setHtml(els.todayOverdue, overdueRows.map((row) => taskRow(row, now, { relative: false })).join(""));
  // 已完成收进可折叠分组，默认收起，减少今日页干扰
  setHidden(els.doneHead, doneRows.length === 0);
  setText(els.doneCount, doneRows.length + " 件");
  els.doneHead.classList.toggle("is-open", Boolean(state.doneOpen));
  const showDone = Boolean(state.doneOpen) && doneRows.length > 0;
  setHidden(els.todayDone, !showDone);
  setHtml(els.todayDone, showDone ? doneRows.map((row) => taskRow(row, now, { relative: true })).join("") : "");
  renderTodayNotice(state, now);
}

export function renderReminderBanner(state, hit) {
  if (!hit) {
    hideReminderBanner();
    return;
  }
  const item = hit.item;
  setText(els.reminderTitle, item.title);
  const meta = [];
  meta.push(hit.missed ? "错过的提醒" : "到点了");
  meta.push(hasTime(item) ? item.time : "全天");
  if (item.note) meta.push(item.note);
  setText(els.reminderMeta, meta.join(" · "));
  els.reminderBanner.hidden = false;
  const reveal = () => els.reminderBanner.classList.add("is-open");
  if (typeof window.requestAnimationFrame === "function") window.requestAnimationFrame(reveal);
  else reveal();
  window.setTimeout(reveal, 60);
}

export function hideReminderBanner() {
  els.reminderBanner.classList.remove("is-open");
  window.setTimeout(() => {
    if (!els.reminderBanner.classList.contains("is-open")) els.reminderBanner.hidden = true;
  }, 240);
}

export function isReminderBannerOpen() {
  return !els.reminderBanner.hidden && els.reminderBanner.classList.contains("is-open");
}

function planTimeText(item, dateStr, now) {
  const dateText = dateStr === formatDate(now) ? "今天" : friendlyDate(dateStr, now);
  return dateText + (hasTime(item) ? " " + item.time : " 全天");
}

// 计划页排序：待办按时间靠前，今天已到点/往期过期靠后，已完成再靠后
const PLAN_ORDER_OVERDUE = 2.9e12;
const PLAN_ORDER_INACTIVE = 3e12;
const PLAN_ORDER_DONE = 4e12;

function planSummary(item, now) {
  const todayStr = formatDate(now);
  if (item.repeat === "once") {
    const done = isDone(item, item.date);
    const due = dueAt(item, item.date);
    const when = planTimeText(item, item.date, now);
    if (item.date < todayStr) {
      return {
        text: when + (done ? " · 已完成" : " · 已过期"),
        tone: done ? "ok" : "warn",
        order: done ? PLAN_ORDER_DONE : PLAN_ORDER_INACTIVE,
      };
    }
    const overdue = !done && item.date === todayStr && due && due < now;
    return {
      text: when + (done ? " · 已完成" : overdue ? " · 已到时间" : ""),
      tone: done ? "ok" : overdue ? "warn" : "",
      order: done ? PLAN_ORDER_DONE : overdue ? PLAN_ORDER_OVERDUE : due ? due.getTime() : now.getTime(),
    };
  }
  const next = nextOccurrence(item, now);
  if (!next) {
    return { text: "已完成", tone: "ok", order: PLAN_ORDER_DONE };
  }
  const overdue = next.offset === 0 && next.due && next.due < now;
  return {
    text: "下一次 " + friendlyDate(next.date, now) + (hasTime(item) ? " " + item.time : " 全天"),
    tone: overdue ? "warn" : "",
    order: overdue ? PLAN_ORDER_OVERDUE : next.due ? next.due.getTime() : now.getTime(),
  };
}

function planCard(row) {
  const item = row.item;
  const note = item.note ? '<p class="plan__note">' + esc(item.note) + "</p>" : "";
  const toneClass = row.tone === "warn" ? " is-warn" : row.tone === "ok" ? " is-ok" : "";
  return (
    '<li class="plan" data-id="' + esc(item.id) + '">' +
    '<span class="plan__icon">' + icon(repeatIcon(item.repeat)) + "</span>" +
    '<div class="plan__main">' +
    '<div class="plan__head"><h3 class="plan__title">' + esc(item.title) + "</h3>" +
    (item.priority > 0 ? '<span class="prio prio--' + item.priority + '">' + icon("flag") + "</span>" : "") +
    '<span class="tag">' + esc(repeatLabel(item)) + "</span></div>" +
    '<p class="plan__next' + toneClass + '">' + esc(row.text) + "</p>" + note +
    "</div>" +
    '<span class="plan__chevron">' + icon("chevron") + "</span>" +
    "</li>"
  );
}

function renderPlans(state, now) {
  const filter = state.plansFilter || "all";
  const query = String(state.plansQuery || "").trim().toLowerCase();
  const filtered = state.items.filter((item) => (filter === "all" ? true : item.repeat === filter));
  const items = filtered.filter((item) => {
    if (!query) return true;
    const haystack = (item.title + " " + String(item.note || "")).toLowerCase();
    return haystack.indexOf(query) !== -1;
  });
  setText(
    els.plansSub,
    state.items.length === 0 ? "还没有提醒" : query ? "匹配 " + items.length + " 个提醒" : "共 " + state.items.length + " 个提醒"
  );
  els.plansFilter.querySelectorAll("[data-filter]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.filter === filter);
  });
  const emptyAll = state.items.length === 0;
  setText(els.plansEmptyTitle, emptyAll ? "还没有提醒" : "没有匹配的提醒");
  setText(els.plansEmptyText, emptyAll ? "点右下角的 +，说一句话就能添加。" : "换个关键词或筛选条件试试。");
  setHidden(els.plansEmpty, items.length !== 0);
  setHidden(els.plansList, items.length === 0);
  if (items.length === 0) {
    setHtml(els.plansList, "");
    return;
  }
  const rows = items.map((item) => ({ item: item, summary: planSummary(item, now) }));
  rows.sort((a, b) => a.summary.order - b.summary.order || a.item.title.localeCompare(b.item.title, "zh"));
  setHtml(
    els.plansList,
    rows.map((row) => planCard({ item: row.item, tone: row.summary.tone, text: row.summary.text })).join("")
  );
}

function renderCalendar(state, now) {
  const calendar = state.calendar || {};
  const year = calendar.year || now.getFullYear();
  const month = typeof calendar.month === "number" ? calendar.month : now.getMonth();
  const selectedDate = calendar.selectedDate || formatDate(now);
  const todayStr = formatDate(now);
  setText(els.calTitle, year + "年" + (month + 1) + "月");
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  const cells = [];
  for (let index = 0; index < 42; index += 1) {
    const date = new Date(year, month, 1 - offset + index);
    const dateStr = formatDate(date);
    const dayRows = calendarRows(state.items, dateStr);
    const done = dayRows.filter((row) => row.done).length;
    const pending = dayRows.length - done;
    const classes = ["cal-cell"];
    if (date.getMonth() !== month) classes.push("is-outside");
    if (dateStr === todayStr) classes.push("is-today");
    if (dateStr === selectedDate) classes.push("is-selected");
    const dots = [];
    for (let dotIndex = 0; dotIndex < Math.min(3, dayRows.length); dotIndex += 1) {
      dots.push('<span class="cal-dot' + (dotIndex >= pending ? " is-done" : "") + '"></span>');
    }
    cells.push(
      '<button type="button" class="' + classes.join(" ") + '" data-date="' + dateStr + '">' +
        '<span class="cal-day">' + date.getDate() + "</span>" +
        '<span class="cal-dots">' + dots.join("") + "</span>" +
      "</button>"
    );
  }
  setHtml(els.calGrid, cells.join(""));
  const rows = calendarRows(state.items, selectedDate);
  setText(els.calDayTitle, selectedDate === todayStr ? "今天" : friendlyDate(selectedDate, now));
  setText(els.calDayCount, rows.length + " 件");
  setHidden(els.calEmpty, rows.length !== 0);
  setHidden(els.calList, rows.length === 0);
  setHtml(els.calList, rows.map((row) => taskRow(row, now, { relative: selectedDate === todayStr })).join(""));
}

function renderSettings(state) {
  const status = state.nativeStatus || { available: false };
  const native = Boolean(status.available);
  els.settingsMode.textContent = native ? "Android 系统模式" : "网页预览模式";
  if (native) {
    const granted = status.notifications === "granted";
    const denied = status.notifications === "denied";
    els.settingNotifyDot.className = "dot" + (granted ? " is-on" : denied ? " is-off" : "");
    els.settingNotifyDesc.textContent = granted
      ? "已开启，退出 App 也能收到到点提醒"
      : denied
      ? "被系统拒绝，可在应用设置里重新允许"
      : "开启后，退出 App 也能收到到点提醒";
    els.settingNotifyBtn.textContent = granted ? "已开启" : denied ? "去设置" : "开启";
    els.settingExact.hidden = false;
    const exactOk = status.exact === "granted";
    els.settingExactDot.className = "dot" + (exactOk ? " is-on" : " is-off");
    els.settingExactDesc.textContent = exactOk ? "已允许精确闹钟，到点更准时" : "未允许精确闹钟，系统省电时可能延迟";
    els.settingExactBtn.textContent = exactOk ? "已允许" : "去授权";
    els.settingScheduled.textContent = (Number(status.scheduled) || state.scheduledCount || 0) + " 条 · 覆盖未来 31 天";
    els.settingVersion.textContent = "备忘提醒 1.3.5 · Android" + (status.api ? " · API " + status.api : "");
  } else {
    const supported = "Notification" in window;
    const permission = supported ? Notification.permission : "unsupported";
    const granted = permission === "granted";
    els.settingNotifyDot.className = "dot" + (granted ? " is-on" : permission === "denied" ? " is-off" : "");
    els.settingNotifyDesc.textContent = supported
      ? granted
        ? "浏览器通知已开启；页面需保持打开"
        : "网页预览模式：提醒仅在页面打开时有效"
      : "当前浏览器不支持系统通知，页面内提醒仍有效";
    els.settingNotifyBtn.textContent = granted ? "已开启" : "开启";
    els.settingExact.hidden = true;
    els.settingScheduled.textContent = "网页预览不排系统通知";
    els.settingVersion.textContent = "备忘提醒 1.3.5 · 网页预览";
  }
}

function renderTabs(state, rows, now) {
  els.tabbar.querySelectorAll("[data-view]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.view === state.view);
  });
  const pending = rows.filter((row) => !row.done).length + pastDueItems(state.items, now).length;
  const badge = els.tabbar.querySelector('[data-view="today"] .tab__badge');
  if (badge) {
    setText(badge, String(pending));
    setHidden(badge, pending === 0);
  }
}

export function renderForm(state, now) {
  const current = now || new Date();
  els.fTimeLabel.textContent = state.form.time ? state.form.time : "不设时间";
  els.timeHint.hidden = Boolean(state.form.time);
  els.fDateLabel.textContent = dateLabel(state.form.date, current);
  els.pickDateCaption.textContent = state.form.repeat === "once" ? "日期" : "开始日期";
  els.weekdayRow.hidden = state.form.repeat !== "weekly";
  els.repeatOptions.querySelectorAll("[data-repeat]").forEach((button) => {
    const mode = button.dataset.repeat;
    const weekdays = state.form.weekdays || [];
    let active;
    if (mode === "workdays") active = state.form.repeat === "weekly" && isWorkdays(weekdays);
    else if (mode === "weekly") active = state.form.repeat === "weekly" && !isWorkdays(weekdays);
    else active = state.form.repeat === mode;
    button.classList.toggle("is-active", active);
  });
  els.weekdayRow.querySelectorAll("[data-weekday]").forEach((button) => {
    button.classList.toggle("is-active", state.form.weekdays.indexOf(Number(button.dataset.weekday)) !== -1);
  });
  els.priorityOptions.querySelectorAll("[data-priority]").forEach((button) => {
    button.classList.toggle("is-active", Number(button.dataset.priority) === (state.form.priority || 0));
  });
  els.editorTitle.textContent = state.editingId ? "编辑提醒" : "新建提醒";
  els.saveBtn.textContent = state.editingId ? "保存修改" : "保存提醒";
  els.deleteBtn.hidden = !state.editingId;
}

// 输入框里已识别的时间词做内联高亮（透明文字层，只画底色，不遮挡输入与光标）
function quickGhostHtml(rawText, parsed) {
  const raw = String(rawText || "");
  if (!raw.trim()) return "";
  const lead = raw.length - raw.trimStart().length;
  const tokens = (parsed && Array.isArray(parsed.tokens) ? parsed.tokens : [])
    .filter((token) => token && token.end > token.start)
    .sort((a, b) => a.start - b.start);
  let html = "";
  let cursor = 0;
  tokens.forEach((token) => {
    const start = Math.max(cursor, Math.min(lead + token.start, raw.length));
    const end = Math.max(start, Math.min(lead + token.end, raw.length));
    if (end === start) return;
    html += esc(raw.slice(cursor, start));
    html += '<span class="hl hl--' + token.type + '">' + esc(raw.slice(start, end)) + "</span>";
    cursor = end;
  });
  html += esc(raw.slice(cursor));
  return html;
}

export function renderQuickAdd(state, now) {
  const current = now || new Date();
  const parsed = state.quickParsed;
  const text = state.quickText || "";
  const hasText = Boolean(text.trim());
  setHtml(els.quickGhost, hasText ? quickGhostHtml(text, parsed) : "");
  if (els.quickSend) els.quickSend.disabled = !hasText;
  if (!hasText || !parsed || !parsed.ok) {
    setHidden(els.quickResult, true);
    return;
  }
  const priority = typeof state.quickPriority === "number" ? state.quickPriority : parsed.priority || 0;
  const timed = Boolean(parsed.time);
  setHidden(els.quickResult, false);
  setText(els.quickWhenDate, friendlyDate(parsed.date, current));
  setText(els.quickWhenTime, timed ? parsed.time : "全天");
  els.quickWhen.classList.toggle("is-allday", !timed);
  const tags = [];
  if (parsed.repeat !== "once") {
    tags.push(
      '<span class="composer__tag composer__tag--repeat">' +
        icon("repeat") +
        esc(repeatLabel({ repeat: parsed.repeat, weekdays: parsed.weekdays, date: parsed.date })) +
        "</span>"
    );
  }
  if (!timed) {
    tags.push('<span class="composer__tag composer__tag--muted">' + icon("bell-off") + "不提醒</span>");
  }
  setHtml(els.quickTags, tags.join(""));
  els.quickFlag.dataset.priority = String(priority);
  setText(els.quickFlagLabel, priority > 0 ? PRIORITY_LABELS[priority] : "普通");
}

function renderReminderSettings(state) {
  const settings = state.settings || {};
  const native = Boolean(state.nativeStatus && state.nativeStatus.available);
  const mode = settings.mode === "fullscreen" ? "fullscreen" : "notification";
  els.settingMode.querySelectorAll("[data-mode]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.mode === mode);
  });
  els.settingModeValue.textContent = mode === "fullscreen" ? "弹窗提醒" : "系统通知";
  const vibration = typeof settings.vibrationMs === "number" ? settings.vibrationMs : 1200;
  els.settingVibration.querySelectorAll("[data-vibration]").forEach((button) => {
    button.classList.toggle("is-active", Number(button.dataset.vibration) === vibration);
  });
  els.settingSound.textContent = settings.sound === false ? "静音" : "跟随系统";
  els.settingSound.classList.toggle("is-on", settings.sound !== false);
  els.settingKeepalive.textContent = settings.keepAlive ? "已开启" : "已关闭";
  els.settingKeepalive.classList.toggle("is-on", Boolean(settings.keepAlive));
  els.settingKeepaliveCard.hidden = !native;
  els.settingBattery.hidden = !native;
  const exempt = Boolean(settings.batteryExempt);
  els.settingBatteryDot.className = "dot" + (exempt ? " is-on" : " is-off");
  els.settingBatteryDesc.textContent = exempt ? "已加入电池优化白名单" : "加入白名单可减少被系统杀掉";
  els.settingBatteryBtn.textContent = exempt ? "已豁免" : "去设置";
  const fullscreenSupported = Boolean(settings.fullScreenSupported);
  const fullscreenAllowed = settings.fullScreenAllowed !== false;
  els.settingFullscreen.hidden = !native || !fullscreenSupported;
  els.settingFullscreenDot.className = "dot" + (fullscreenAllowed ? " is-on" : " is-off");
  els.settingFullscreenDesc.textContent = fullscreenAllowed ? "已允许全屏通知" : "被系统拒绝，弹窗会退化为通知";
  els.settingFullscreenBtn.textContent = fullscreenAllowed ? "已允许" : "去授权";
  els.settingOverlay.hidden = !native;
  const overlay = Boolean(settings.overlay);
  els.settingOverlayDot.className = "dot" + (overlay ? " is-on" : " is-off");
  els.settingOverlayDesc.textContent = overlay ? "已允许，亮屏时也会弹出提醒界面" : "未允许，亮屏时只能收到通知";
  els.settingOverlayBtn.textContent = overlay ? "已允许" : "去授权";
  const repeatAlert = typeof settings.repeatAlertMinutes === "number" ? settings.repeatAlertMinutes : 5;
  els.settingRepeatAlert.querySelectorAll("[data-repeat-alert]").forEach((button) => {
    button.classList.toggle("is-active", Number(button.dataset.repeatAlert) === repeatAlert);
  });
  const theme = state.theme === "dark" || state.theme === "light" ? state.theme : "system";
  els.settingThemeValue.textContent = theme === "dark" ? "深色" : theme === "light" ? "浅色" : "跟随系统";
  els.settingTheme.querySelectorAll("[data-theme-mode]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.themeMode === theme);
  });
}

// 只渲染当前可见视图，避免每次操作都重排 42 格日历和全部列表
export function render(state, now) {
  const current = now || new Date();
  const rows = todayItems(state.items, current);
  if (state.view === "plans") {
    renderPlans(state, current);
  } else if (state.view === "calendar") {
    renderCalendar(state, current);
  } else if (state.view === "settings") {
    renderSettings(state);
    renderReminderSettings(state);
  } else {
    renderToday(state, current, rows);
  }
  renderTabs(state, rows, current);
  if (!els.editorOverlay.hidden) renderForm(state, current);
  renderQuickAdd(state, current);
  els.fab.hidden = state.view === "settings";
  const pending = rows.filter((row) => !row.done).length + pastDueItems(state.items, current).length;
  document.title = pending > 0 ? "(" + pending + ") 备忘提醒" : "备忘提醒";
}

export function setView(view) {
  els.viewToday.hidden = view !== "today";
  els.viewPlans.hidden = view !== "plans";
  els.viewCalendar.hidden = view !== "calendar";
  els.viewSettings.hidden = view !== "settings";
  try {
    window.scrollTo({ top: 0 });
  } catch (error) {
    window.scrollTo(0, 0);
  }
}

function syncBodyLock() {
  const locked =
    !els.quickOverlay.hidden || !els.editorOverlay.hidden || !els.pickerOverlay.hidden || !els.confirmOverlay.hidden;
  els.body.classList.toggle("has-overlay", locked);
}

function showOverlay(overlay) {
  overlay.hidden = false;
  const reveal = () => overlay.classList.add("is-open");
  if (typeof window.requestAnimationFrame === "function") window.requestAnimationFrame(reveal);
  else reveal();
  // rAF 在后台/低端机上可能被节流，补一个兜底，保证面板一定可见
  window.setTimeout(reveal, 60);
  syncBodyLock();
}

function hideOverlay(overlay) {
  overlay.classList.remove("is-open");
  syncBodyLock();
  window.setTimeout(() => {
    if (!overlay.classList.contains("is-open")) overlay.hidden = true;
    syncBodyLock();
  }, 220);
}

export function openQuickComposer(state, now) {
  renderQuickAdd(state, now || new Date());
  showOverlay(els.quickOverlay);
  window.setTimeout(function () {
    try {
      els.quickAddInput.focus();
    } catch (error) {
      // 无法聚焦时保持面板打开
    }
  }, 160);
}

export function closeQuickComposer() {
  if (els.quickAddInput) els.quickAddInput.blur();
  hideOverlay(els.quickOverlay);
}

export function isQuickComposerOpen() {
  return !els.quickOverlay.hidden;
}

export function openEditor(state, now) {
  els.fTitle.value = state.form.title || "";
  els.fNote.value = state.form.note || "";
  renderForm(state, now);
  showOverlay(els.editorOverlay);
}

export function closeEditor() {
  hideOverlay(els.editorOverlay);
}

export function isEditorOpen() {
  return !els.editorOverlay.hidden;
}

let pickerConfig = null;
let pickerClearCallback = null;

function buildWheel(column) {
  const itemHeight = 44;
  const wrap = document.createElement("div");
  wrap.className = "wheel";
  wrap.innerHTML = '<div class="wheel__band"></div><div class="wheel__list"></div>';
  const list = wrap.querySelector(".wheel__list");
  column.items.forEach((entry, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "wheel__item";
    button.dataset.index = String(index);
    button.textContent = entry.label;
    button.tabIndex = -1;
    button.addEventListener("click", () => {
      list.scrollTop = index * itemHeight;
      apply();
    });
    list.appendChild(button);
  });
  const wheelState = { value: column.value, items: column.items, list: list };
  let ticking = false;
  function currentIndex() {
    const raw = Math.round(list.scrollTop / itemHeight);
    return Math.max(0, Math.min(column.items.length - 1, raw));
  }
  function apply() {
    const index = currentIndex();
    const entry = column.items[index];
    if (!entry) return;
    wheelState.value = entry.value;
    Array.prototype.forEach.call(list.querySelectorAll(".wheel__item"), (node, nodeIndex) => {
      node.classList.toggle("is-center", nodeIndex === index);
    });
  }
  let snapTimer = 0;
  function snapToNearest() {
    const index = currentIndex();
    const target = index * itemHeight;
    if (Math.abs(list.scrollTop - target) < 1) return;
    list.scrollTo({ top: target, behavior: "smooth" });
  }
  list.addEventListener(
    "scroll",
    () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        ticking = false;
        apply();
      });
      window.clearTimeout(snapTimer);
      snapTimer = window.setTimeout(snapToNearest, 160);
    },
    { passive: true }
  );
  list.addEventListener("scrollend", () => {
    window.clearTimeout(snapTimer);
    snapToNearest();
    apply();
  });
  const startIndex = Math.max(0, column.items.findIndex((entry) => entry.value === column.value));
  window.requestAnimationFrame(() => {
    list.scrollTop = startIndex * itemHeight;
    apply();
  });
  wrap.getValue = () => wheelState.value;
  return wrap;
}

export function openPicker(config) {
  pickerConfig = config;
  pickerClearCallback = config.onClear || null;
  els.pickerClear.hidden = !pickerClearCallback;
  els.pickerTitle.textContent = config.title || "选择";
  els.wheels.innerHTML = "";
  els.wheels.classList.toggle("wheels--single", config.columns.length === 1);
  config.columns.forEach((column) => {
    els.wheels.appendChild(buildWheel(column));
  });
  showOverlay(els.pickerOverlay);
}

export function closePicker() {
  pickerConfig = null;
  pickerClearCallback = null;
  hideOverlay(els.pickerOverlay);
}

export function isPickerOpen() {
  return !els.pickerOverlay.hidden;
}

export function confirmPicker() {
  if (!pickerConfig) return;
  const wheels = els.wheels.querySelectorAll(".wheel");
  const values = Array.prototype.map.call(wheels, (wheel) => wheel.getValue());
  const callback = pickerConfig.onConfirm;
  closePicker();
  if (callback) callback(values);
}

let confirmResolve = null;

export function askConfirm(options) {
  els.confirmTitle.textContent = options.title || "确认";
  els.confirmBody.textContent = options.body || "";
  els.confirmOk.textContent = options.okText || "确定";
  els.confirmOk.classList.toggle("btn--danger", options.danger !== false);
  els.confirmOk.classList.toggle("btn--primary", options.danger === false);
  showOverlay(els.confirmOverlay);
  return new Promise((resolve) => {
    confirmResolve = (value) => {
      confirmResolve = null;
      hideOverlay(els.confirmOverlay);
      resolve(Boolean(value));
    };
  });
}

export function closeConfirm(value) {
  if (confirmResolve) confirmResolve(value);
}

export function isConfirmOpen() {
  return !els.confirmOverlay.hidden;
}

export function toast(options) {
  const node = document.createElement("div");
  node.className = "toast toast--" + (options.tone || "info");
  node.innerHTML =
    '<span class="toast__icon">' + icon(options.icon || "bell") + "</span>" +
    '<div class="toast__text"><p class="toast__title"></p>' + (options.body ? '<p class="toast__body"></p>' : "") + "</div>" +
    (options.action && options.action.label ? '<button type="button" class="toast__action"></button>' : "");
  node.querySelector(".toast__title").textContent = options.title || "";
  if (options.body) node.querySelector(".toast__body").textContent = options.body;
  if (options.action && options.action.label) {
    const actionButton = node.querySelector(".toast__action");
    actionButton.textContent = options.action.label;
    actionButton.addEventListener("click", () => {
      dismissToast(node);
      if (typeof options.action.onClick === "function") options.action.onClick();
    });
  }
  els.toasts.appendChild(node);
  window.requestAnimationFrame(() => node.classList.add("is-visible"));
  window.setTimeout(() => dismissToast(node), options.ttl || 3200);
}

function dismissToast(node) {
  if (!node.isConnected || node.classList.contains("is-leaving")) return;
  node.classList.add("is-leaving");
  window.setTimeout(() => node.remove(), 220);
}

// 通用弹层的关闭/确认绑定
els.quickOverlay.addEventListener("click", (event) => {
  if (event.target === els.quickOverlay) closeQuickComposer();
});
els.editorClose.addEventListener("click", closeEditor);
els.editorOverlay.addEventListener("click", (event) => {
  if (event.target === els.editorOverlay) closeEditor();
});
els.pickerCancel.addEventListener("click", closePicker);
els.pickerCancelIcon.addEventListener("click", closePicker);
els.pickerOverlay.addEventListener("click", (event) => {
  if (event.target === els.pickerOverlay) closePicker();
});
els.pickerConfirm.addEventListener("click", confirmPicker);
els.pickerClear.addEventListener("click", () => {
  const callback = pickerClearCallback;
  closePicker();
  if (callback) callback();
});
els.confirmCancel.addEventListener("click", () => closeConfirm(false));
els.confirmOk.addEventListener("click", () => closeConfirm(true));
els.confirmOverlay.addEventListener("click", (event) => {
  if (event.target === els.confirmOverlay) closeConfirm(false);
});
