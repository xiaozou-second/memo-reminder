// 自然语言快速添加：解析「明天 9 点交房租」「每周五 18:00 周报」这类输入

import { formatDate, pad2, daysInMonth, weekdayOf, sortedWeekdays, friendlyDate, repeatLabel } from "./reminders.js";

const FULL_WIDTH_DIGIT_OFFSET = 65248;
const WEEKDAY_MAP = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 };
export const PRIORITY_LABELS = ["无", "低", "重要", "紧急"];

const LEADING_FILLERS = /^(?:提醒我|提醒一下|提醒|记得|记着|别忘了|别忘记|别忘|帮我(?!们)|帮忙|麻烦(?!事)|要(?!不|求|紧|么|是|点|些))/;
const TRAILING_FILLERS = /[\s,.:;!?~～]*(?:提醒我|提醒一下|记得|别忘了|别忘记|别忘|谢谢|拜托)$/;
const TRAILING_POLITE = /(?:^|[\s,.:;!?~～]+)麻烦$/;
const EDGE_PUNCTUATION = /^[\-—·、,.:;!?~～\s]+|[\-—·、,.:;!?~～\s]+$/g;

function normalizeText(raw) {
  return String(raw || "")
    .replace(/[０-９]/g, (char) => String.fromCharCode(char.charCodeAt(0) - FULL_WIDTH_DIGIT_OFFSET))
    .replace(/：/g, ":")
    .replace(/[，。；;、]/g, " ");
}

function takeMatch(state, regex, type) {
  const match = state.text.match(regex);
  if (!match) return null;
  const start = match.index;
  const end = start + match[0].length;
  state.tokens.push({ type: type, start: start, end: end });
  state.text = state.text.slice(0, start) + " ".repeat(match[0].length) + state.text.slice(end);
  return match;
}

function startOfWeek(date) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const weekday = result.getDay();
  result.setDate(result.getDate() + (weekday === 0 ? -6 : 1 - weekday));
  return result;
}

function addDays(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function clockOf(date) {
  return pad2(date.getHours()) + ":" + pad2(date.getMinutes());
}

const CHINESE_DIGITS = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

function chineseNumber(text) {
  if (!text) return NaN;
  if (text.indexOf("十") === -1) {
    const value = CHINESE_DIGITS[text];
    return typeof value === "number" ? value : NaN;
  }
  const parts = text.split("十");
  const tens = parts[0] ? CHINESE_DIGITS[parts[0]] : 1;
  const ones = parts[1] ? CHINESE_DIGITS[parts[1]] : 0;
  if (typeof tens !== "number" || typeof ones !== "number") return NaN;
  return tens * 10 + ones;
}

function toNumber(text) {
  const value = String(text == null ? "" : text).trim();
  if (!value) return NaN;
  if (/^\d+$/.test(value)) return Number(value);
  return chineseNumber(value);
}

function toMinute(text) {
  if (!text) return 0;
  if (String(text).trim() === "半") return 30;
  return toNumber(String(text).replace(/分/g, ""));
}

function toClock(hour, minute, period) {
  let hours = hour;
  const hint = period === "晚" ? "晚上" : period === "早" ? "早上" : period;
  if (hint === "下午" || hint === "傍晚" || hint === "晚上" || hint === "夜里") {
    if (hours < 12) hours += 12;
  } else if (hint === "中午") {
    if (hours < 11) hours += 12;
  } else if (hint === "凌晨" || hint === "上午" || hint === "早上" || hint === "早晨") {
    if (hours === 12) hours = 0;
  }
  if (!Number.isInteger(hours) || hours < 0 || hours > 23) return "";
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) return "";
  return pad2(hours) + ":" + pad2(minute);
}

function nextWeeklyDate(today, weekdays) {
  for (let offset = 0; offset < 8; offset += 1) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
    if (weekdays.indexOf(date.getDay()) !== -1) return formatDate(date);
  }
  return formatDate(today);
}

function nextMonthlyDate(today, dayOfMonth) {
  for (let offset = 0; offset < 64; offset += 1) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
    const limit = daysInMonth(date.getFullYear(), date.getMonth());
    if (date.getDate() === Math.min(dayOfMonth, limit)) return formatDate(date);
  }
  return formatDate(today);
}

// 只清理首尾的填充词与标点，正文里的同形词保持不动
function cleanTitle(text) {
  let title = text;
  for (let round = 0; round < 4; round += 1) {
    const before = title;
    title = title.replace(EDGE_PUNCTUATION, "");
    title = title.replace(LEADING_FILLERS, "");
    title = title.replace(TRAILING_FILLERS, "");
    title = title.replace(TRAILING_POLITE, "");
    if (title === before) break;
  }
  return title.replace(EDGE_PUNCTUATION, "");
}

export function parseQuickAdd(rawText, now) {
  const current = now || new Date();
  const raw = String(rawText || "").trim();
  if (!raw) return { ok: false, title: "", tokens: [] };
  const state = { text: normalizeText(raw), tokens: [] };
  const today = new Date(current.getFullYear(), current.getMonth(), current.getDate());
  const todayStr = formatDate(today);

  let repeat = "once";
  let weekdays = [];
  let monthDay = 0;
  let dateStr = "";
  let priority = 0;
  let periodHint = "";
  let autoTime = "";

  // 循环规则
  if (takeMatch(state, /每(?:个)?周末/, "repeat")) {
    repeat = "weekly";
    weekdays = [0, 6];
  } else {
    const weekly = takeMatch(
      state,
      /每(?:个)?(?:周|星期|礼拜)\s*([一二三四五六日天]+(?:\s+[一二三四五六日天]+(?!\s*[点时号日]))*)/,
      "repeat"
    );
    if (weekly) {
      repeat = "weekly";
      const days = Array.from(weekly[1])
        .map((char) => WEEKDAY_MAP[char])
        .filter((value) => typeof value === "number");
      weekdays = sortedWeekdays(days);
    } else if (takeMatch(state, /每(?:个)?(?:周|星期|礼拜)/, "repeat")) {
      repeat = "weekly";
    } else if (takeMatch(state, /每(?:个)?月\s*的?\s*(?:最后一天|最后一日|底|末)/, "repeat")) {
      repeat = "monthly";
      monthDay = 31;
    } else {
      const monthly = takeMatch(state, /每(?:个)?月\s*(\d{1,2}|[一二三四五六七八九十]{1,3})\s*[号日]/, "repeat");
      if (monthly) {
        repeat = "monthly";
        monthDay = Math.min(31, Math.max(1, toNumber(monthly[1])));
      } else if (takeMatch(state, /每天|每日|天天/, "repeat")) {
        repeat = "daily";
      }
    }
  }

  // 日期：先相对偏移，再相对时段，最后绝对日期
  if (!dateStr) {
    const dayOffset = takeMatch(state, /(\d{1,2}|[一二三四五六七八九十两]{1,3})\s*(?:天|日)\s*(?:之后|后)/, "date");
    if (dayOffset) dateStr = formatDate(addDays(today, toNumber(dayOffset[1])));
  }
  if (!dateStr) {
    const weekOffset = takeMatch(state, /(\d{1,2}|[一二三四五六七八九十两]{1,3})\s*(?:个)?\s*(?:周|星期|礼拜)\s*(?:之后|后)/, "date");
    if (weekOffset) dateStr = formatDate(addDays(today, toNumber(weekOffset[1]) * 7));
  }
  if (!dateStr) {
    if (takeMatch(state, /(?:半个月|半月)\s*(?:之后|后)/, "date")) dateStr = formatDate(addDays(today, 15));
  }
  if (!dateStr) {
    const hourOffset = takeMatch(
      state,
      /(?:(\d{1,2}|[一二三四五六七八九十两]{1,3})\s*(?:个)?\s*(?:小时|钟头)|半\s*(?:个)?\s*小时)\s*(?:之后|后)/,
      "date"
    );
    if (hourOffset) {
      const minutes = hourOffset[1] ? toNumber(hourOffset[1]) * 60 : 30;
      const target = new Date(current.getTime() + minutes * 60000);
      dateStr = formatDate(target);
      autoTime = clockOf(target);
    }
  }
  if (!dateStr) {
    const minuteOffset = takeMatch(state, /(\d{1,2}|[一二三四五六七八九十两]{1,3})\s*(?:分钟|分)\s*(?:之后|后)/, "date");
    if (minuteOffset) {
      const target = new Date(current.getTime() + toNumber(minuteOffset[1]) * 60000);
      dateStr = formatDate(target);
      autoTime = clockOf(target);
    }
  }
  if (!dateStr) {
    const relativePeriod = takeMatch(state, /(今晚(?:上)?|明晚(?:上)?|今早(?:上)?|明早(?:上)?)/, "date");
    if (relativePeriod) {
      const word = relativePeriod[1];
      periodHint = word.indexOf("晚") !== -1 ? "晚上" : "上午";
      dateStr = formatDate(addDays(today, word.charAt(0) === "今" ? 0 : 1));
    }
  }
  if (!dateStr) {
    const relative = takeMatch(state, /大后天|后天|明天|明日|今天|今日/, "date");
    if (relative) {
      const word = relative[0];
      const offset = word === "今天" || word === "今日" ? 0 : word === "明天" || word === "明日" ? 1 : word === "后天" ? 2 : 3;
      dateStr = formatDate(addDays(today, offset));
    }
  }
  if (!dateStr) {
    const nextWeek = takeMatch(state, /下(?:周|星期|礼拜)\s*([一二三四五六日天])/, "date");
    if (nextWeek) {
      const target = WEEKDAY_MAP[nextWeek[1]];
      const monday = startOfWeek(today);
      monday.setDate(monday.getDate() + 7 + (target === 0 ? 6 : target - 1));
      dateStr = formatDate(monday);
    }
  }
  let weekdayOnly = false;
  if (!dateStr) {
    const weekday = takeMatch(state, /(?:周|星期|礼拜)\s*([一二三四五六日天])/, "date");
    if (weekday) {
      const target = WEEKDAY_MAP[weekday[1]];
      const delta = (target - today.getDay() + 7) % 7;
      dateStr = formatDate(addDays(today, delta));
      weekdayOnly = true;
    }
  }
  if (!dateStr) {
    const monthRelative = takeMatch(state, /(下个?月|本月|这个月|当月)\s*(\d{1,2}|[一二三四五六七八九十]{1,3})\s*[号日]/, "date");
    if (monthRelative) {
      const word = monthRelative[1];
      const year = today.getFullYear();
      const monthIndex = today.getMonth() + (word.indexOf("下") === 0 ? 1 : 0);
      const limit = daysInMonth(year, monthIndex);
      const day = Math.min(toNumber(monthRelative[2]), limit);
      const candidate = new Date(year, monthIndex, day);
      if (candidate.getTime() < today.getTime()) candidate.setMonth(candidate.getMonth() + 1);
      dateStr = formatDate(candidate);
    }
  }
  if (!dateStr) {
    const iso = takeMatch(state, /(\d{4})-(\d{1,2})-(\d{1,2})/, "date");
    if (iso) dateStr = formatDate(new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])));
  }
  if (!dateStr) {
    const monthDayMatch = takeMatch(state, /(\d{1,2})月(\d{1,2})[日号]/, "date");
    if (monthDayMatch) {
      const date = new Date(today.getFullYear(), Number(monthDayMatch[1]) - 1, Number(monthDayMatch[2]));
      if (date.getTime() < today.getTime()) date.setFullYear(date.getFullYear() + 1);
      dateStr = formatDate(date);
    }
  }
  if (!dateStr) {
    const slash = takeMatch(state, /(\d{1,2})\/(\d{1,2})/, "date");
    if (slash) {
      const date = new Date(today.getFullYear(), Number(slash[1]) - 1, Number(slash[2]));
      if (date.getTime() < today.getTime()) date.setFullYear(date.getFullYear() + 1);
      dateStr = formatDate(date);
    }
  }
  if (!dateStr) {
    const dayOnly = takeMatch(state, /(\d{1,2})[号日]/, "date");
    if (dayOnly) {
      const day = Number(dayOnly[1]);
      if (day >= 1 && day <= 31) {
        const candidate = new Date(today.getFullYear(), today.getMonth(), day);
        if (candidate.getTime() < today.getTime()) candidate.setMonth(candidate.getMonth() + 1);
        dateStr = formatDate(candidate);
      }
    }
  }

  // 时刻
  let time = "";
  const clock = takeMatch(
    state,
    /(?:(上午|早上|早晨|凌晨|中午|下午|傍晚|晚上|夜里|晚|早)\s*)?(\d{1,2}|[一二三四五六七八九十两零]{1,3})\s*:\s*(\d{1,2})/,
    "time"
  );
  if (clock) {
    time = toClock(toNumber(clock[2]), toNumber(clock[3]), clock[1] || periodHint || "");
  } else {
    const point = takeMatch(
      state,
      /(?:(上午|早上|早晨|凌晨|中午|下午|傍晚|晚上|夜里|晚|早)\s*)?(\d{1,2}|[一二三四五六七八九十两零]{1,3})\s*(?:点|时)(?:\s*(半|[0-5]?\d\s*分?|[一二三四五六七八九十两]{1,3}\s*分?))?/,
      "time"
    );
    if (point) {
      time = toClock(toNumber(point[2]), toMinute(point[3]), point[1] || periodHint || "");
    }
  }
  if (!time) {
    // 只有时段没有具体时刻：清掉标题里的「上午/晚上」等词，时间留空表示全天
    takeMatch(state, /(上午|早上|早晨|凌晨|中午|下午|傍晚|晚上|夜里)/, "time");
  }
  if (!time && autoTime) time = autoTime;

  if (takeMatch(state, /紧急|很急|马上|立刻/, "priority")) {
    priority = 3;
  } else if (takeMatch(state, /重要/, "priority")) {
    priority = 2;
  }

  const leftover = state.text.replace(/\s+/g, " ").trim();
  let title = cleanTitle(leftover);
  if (!title) title = "提醒";

  let finalDate = dateStr;
  if (repeat === "weekly") {
    if (weekdays.length === 0) weekdays = [weekdayOf(dateStr || todayStr)];
    finalDate = nextWeeklyDate(today, weekdays);
  } else if (repeat === "monthly") {
    const day = monthDay || (dateStr ? Number(dateStr.slice(8, 10)) : today.getDate());
    finalDate = nextMonthlyDate(today, day);
  } else if (!finalDate) {
    if (time) {
      const candidate = new Date(today.getFullYear(), today.getMonth(), today.getDate(), Number(time.slice(0, 2)), Number(time.slice(3, 5)));
      finalDate = formatDate(candidate.getTime() > current.getTime() ? today : new Date(today.getTime() + 86400000));
    } else {
      finalDate = todayStr;
    }
  }
  if (repeat === "once" && weekdayOnly && time && finalDate === todayStr) {
    const candidate = new Date(today.getFullYear(), today.getMonth(), today.getDate(), Number(time.slice(0, 2)), Number(time.slice(3, 5)));
    if (candidate.getTime() <= current.getTime()) finalDate = formatDate(new Date(today.getTime() + 7 * 86400000));
  }

  return {
    ok: true,
    title: title,
    time: time,
    date: finalDate,
    repeat: repeat,
    weekdays: repeat === "weekly" ? weekdays : [],
    priority: priority,
    tokens: state.tokens,
  };
}

export function quickAddChips(parsed, now) {
  if (!parsed || !parsed.ok) return [];
  const current = now || new Date();
  const chips = [];
  chips.push({
    type: "date",
    label: friendlyDate(parsed.date, current) + (parsed.time ? " " + parsed.time : " 全天"),
  });
  if (parsed.repeat !== "once") {
    chips.push({
      type: "repeat",
      label: repeatLabel({ repeat: parsed.repeat, weekdays: parsed.weekdays, date: parsed.date }),
    });
  }
  if (parsed.priority > 0) {
    chips.push({ type: "priority", label: PRIORITY_LABELS[parsed.priority] });
  }
  if (!parsed.time) {
    chips.push({ type: "silent", label: "不提醒" });
  }
  return chips;
}

export function describeQuickAdd(parsed, now) {
  if (!parsed || !parsed.ok) return "";
  return quickAddChips(parsed, now).map((chip) => chip.label).join(" · ") + " · " + parsed.title;
}
