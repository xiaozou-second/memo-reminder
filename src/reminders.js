// 纯日期与循环规则计算，不依赖 DOM，方便单元测试。

export const WEEKDAY_LABELS = ["日", "一", "二", "三", "四", "五", "六"];

const DAY_MS = 86400000;

export function pad2(value) {
  return String(value).padStart(2, "0");
}

export function formatDate(date) {
  return date.getFullYear() + "-" + pad2(date.getMonth() + 1) + "-" + pad2(date.getDate());
}

export function parseDate(dateStr) {
  const parts = String(dateStr).split("-").map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

export function daysInMonth(year, monthIndex) {
  return new Date(year, monthIndex + 1, 0).getDate();
}

export function weekdayOf(dateStr) {
  return parseDate(dateStr).getDay();
}

export function startDayOfMonth(item) {
  return Number(String(item.date).slice(8, 10));
}

// 判断某条提醒在指定日期（YYYY-MM-DD）是否应该出现
export function occursOn(item, dateStr) {
  if (!item || !item.date) return false;
  if (dateStr < item.date) return false;
  switch (item.repeat) {
    case "once":
      return dateStr === item.date;
    case "daily":
      return true;
    case "weekly": {
      const days = item.weekdays && item.weekdays.length > 0 ? item.weekdays : [weekdayOf(item.date)];
      return days.indexOf(weekdayOf(dateStr)) !== -1;
    }
    case "monthly": {
      const parts = dateStr.split("-").map(Number);
      const limit = daysInMonth(parts[0], parts[1] - 1);
      return Number(dateStr.slice(8, 10)) === Math.min(startDayOfMonth(item), limit);
    }
    default:
      return false;
  }
}

export function hasTime(item) {
  return Boolean(item && typeof item.time === "string" && item.time.length >= 4);
}

export function dueAt(item, dateStr) {
  if (!hasTime(item)) return null;
  const parts = String(item.time).split(":").map(Number);
  const due = parseDate(dateStr);
  due.setHours(parts[0] || 0, parts[1] || 0, 0, 0);
  return due;
}

export function occurrenceKey(item, dateStr) {
  return item.id + "@" + dateStr;
}

export function isDone(item, dateStr) {
  return Boolean(item.completions && item.completions[dateStr]);
}

// 当天所有安排：未完成在前，再按时间排序
export function todayItems(items, now) {
  const current = now || new Date();
  const dateStr = formatDate(current);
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

// 今天已到点且未完成，或日期已过的仅一次提醒，归入列表底部的「已过期」分组
export function isOverdueRow(row, now) {
  if (!row || row.done) return false;
  const current = now || new Date();
  if (row.due) return row.due.getTime() < current.getTime();
  return Boolean(row.date) && row.date < formatDate(current);
}

// 往期未完成的仅一次提醒，最近的排在最前
export function pastDueItems(items, now, limit) {
  const current = now || new Date();
  const todayStr = formatDate(current);
  const max = typeof limit === "number" && limit > 0 ? limit : 0;
  const rows = [];
  items.forEach((item) => {
    if (!item || item.repeat !== "once" || !item.date) return;
    if (item.date >= todayStr || isDone(item, item.date)) return;
    rows.push({ item: item, date: item.date, due: dueAt(item, item.date), done: false });
  });
  rows.sort((a, b) => (a.date === b.date ? 0 : a.date > b.date ? -1 : 1));
  return max && rows.length > max ? rows.slice(0, max) : rows;
}

// 已到点但还没提醒过的安排，最多补提醒 graceMs 毫秒
export function dueNotifications(items, now, fired, graceMs) {
  const current = now || new Date();
  const grace = typeof graceMs === "number" ? graceMs : 5 * 60 * 1000;
  const seen = fired || {};
  const dateStr = formatDate(current);
  const hits = [];
  items.forEach((item) => {
    if (!hasTime(item) || !occursOn(item, dateStr) || isDone(item, dateStr)) return;
    const due = dueAt(item, dateStr);
    const elapsed = current - due;
    if (elapsed < 0 || elapsed > grace) return;
    const key = occurrenceKey(item, dateStr);
    if (seen[key]) return;
    hits.push({ key: key, item: item, date: dateStr, due: due });
  });
  return hits.sort((a, b) => a.due - b.due);
}

// 下一次尚未完成的出现，包含今天
export function nextOccurrence(item, now, horizonDays) {
  const current = now || new Date();
  const limit = typeof horizonDays === "number" ? horizonDays : 366;
  const cursor = parseDate(formatDate(current));
  for (let offset = 0; offset <= limit; offset += 1) {
    const dateStr = formatDate(cursor);
    if (occursOn(item, dateStr) && !isDone(item, dateStr)) {
      return { date: dateStr, due: dueAt(item, dateStr), offset: offset };
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return null;
}

// 周一到周五 → 工作日
export function isWorkdays(weekdays) {
  const days = Array.isArray(weekdays) ? weekdays : [];
  return days.length === 5 && [1, 2, 3, 4, 5].every((day) => days.indexOf(day) !== -1);
}

// 去重并把星期日排在最后
export function sortedWeekdays(weekdays) {
  const unique = [];
  (Array.isArray(weekdays) ? weekdays : []).forEach((day) => {
    if (Number.isInteger(day) && day >= 0 && day <= 6 && unique.indexOf(day) === -1) unique.push(day);
  });
  return unique.sort((a, b) => (a === 0 ? 7 : a) - (b === 0 ? 7 : b));
}

export function repeatLabel(item) {
  switch (item.repeat) {
    case "once":
      return "仅一次";
    case "daily":
      return "每天";
    case "weekly": {
      const days = item.weekdays && item.weekdays.length > 0 ? sortedWeekdays(item.weekdays) : [weekdayOf(item.date)];
      if (isWorkdays(days)) return "工作日";
      return "每周" + days.map((day) => WEEKDAY_LABELS[day]).join("、");
    }
    case "monthly":
      return "每月 " + startDayOfMonth(item) + " 日";
    default:
      return "未设置";
  }
}

// 过期了多少天：今天已过点为 0，往期为 1 起
export function overdueDays(dateStr, now) {
  const current = now || new Date();
  return Math.max(0, dayDiff(formatDate(current), dateStr));
}

export function dayDiff(dateStr, baseDateStr) {
  return Math.round((parseDate(dateStr) - parseDate(baseDateStr)) / DAY_MS);
}

export function friendlyDate(dateStr, now) {
  const current = now || new Date();
  const diff = dayDiff(dateStr, formatDate(current));
  if (diff === 0) return "今天";
  if (diff === 1) return "明天";
  if (diff === 2) return "后天";
  const date = parseDate(dateStr);
  return date.getMonth() + 1 + "月" + date.getDate() + "日 周" + WEEKDAY_LABELS[date.getDay()];
}

// 新建提醒时的默认日期时间：下一个半点，太晚则顺延到次日 9 点
export function defaultSchedule(now) {
  const current = now || new Date();
  const rounded = new Date(current.getTime());
  rounded.setSeconds(0, 0);
  const remainder = rounded.getMinutes() % 30;
  rounded.setMinutes(rounded.getMinutes() + (30 - remainder));
  const sameDay = formatDate(rounded) === formatDate(current);
  if (!sameDay || rounded.getHours() >= 22) {
    const tomorrow = new Date(current.getTime());
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(9, 0, 0, 0);
    return { date: formatDate(tomorrow), time: "09:00" };
  }
  return { date: formatDate(rounded), time: pad2(rounded.getHours()) + ":" + pad2(rounded.getMinutes()) };
}

// 未来一段时间内每条提醒的所有触发点，用于交给 Android 系统排通知
export function upcomingAlarms(items, now, options) {
  const current = now || new Date();
  const horizonDays = options && options.horizonDays ? options.horizonDays : 31;
  const maxTotal = options && options.maxTotal ? options.maxTotal : 300;
  const todayStr = formatDate(current);
  const end = parseDate(todayStr);
  end.setDate(end.getDate() + horizonDays);
  const endStr = formatDate(end);
  const alarms = [];
  items.forEach((item) => {
    if (!item || !hasTime(item)) return;
    const cursor = parseDate(todayStr);
    while (formatDate(cursor) <= endStr) {
      const dateStr = formatDate(cursor);
      if (occursOn(item, dateStr) && !isDone(item, dateStr)) {
        const due = dueAt(item, dateStr);
        if (due.getTime() > current.getTime()) {
          alarms.push({
            key: occurrenceKey(item, dateStr),
            at: due.getTime(),
            title: item.title,
            note: item.note || "",
            time: item.time,
          });
        }
      }
      cursor.setDate(cursor.getDate() + 1);
    }
  });
  alarms.sort((a, b) => a.at - b.at);
  return alarms.slice(0, maxTotal);
}
