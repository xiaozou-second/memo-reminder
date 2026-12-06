// 自然语言快速添加：解析「明天 9 点交房租」「每周五 18:00 周报」这类输入

import { formatDate, parseDate, pad2, daysInMonth, weekdayOf, sortedWeekdays, friendlyDate, repeatLabel } from "./reminders.js";

const FULL_WIDTH_DIGIT_OFFSET = 65248;
const WEEKDAY_MAP = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 };
export const PRIORITY_LABELS = ["无", "低", "重要", "紧急"];

// 只写时段词、没写具体时刻时的默认时间
const PERIOD_DEFAULT_TIME = {
  凌晨: "00:00",
  早上: "08:00",
  早晨: "08:00",
  上午: "09:00",
  中午: "12:00",
  下午: "15:00",
  傍晚: "18:00",
  晚上: "20:00",
  夜里: "20:00",
};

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

function combineDate(date, time) {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    Number(time.slice(0, 2)),
    Number(time.slice(3, 5))
  );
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
  const value = String(text).trim();
  if (value === "半") return 30;
  if (value.indexOf("一刻") !== -1) return 15;
  if (value.indexOf("三刻") !== -1) return 45;
  return toNumber(value.replace(/分/g, ""));
}

// 星期写法同时接受「一」到「日」和 1~7（7 表示周日）
function weekdayFromChar(char) {
  if (char >= "1" && char <= "7") return Number(char) === 7 ? 0 : Number(char);
  const value = WEEKDAY_MAP[char];
  return typeof value === "number" ? value : NaN;
}

function weekdayList(text) {
  return sortedWeekdays(Array.from(String(text)).map(weekdayFromChar).filter((value) => Number.isInteger(value)));
}

function periodName(period) {
  if (period === "晚") return "晚上";
  if (period === "早") return "早上";
  return period || "";
}

function isEveningPeriod(period) {
  const name = periodName(period);
  return name === "傍晚" || name === "晚上" || name === "夜里";
}

function toClock(hour, minute, period) {
  let hours = hour;
  const hint = periodName(period);
  if (hint === "下午") {
    if (hours < 12) hours += 12;
  } else if (hint === "傍晚" || hint === "晚上" || hint === "夜里") {
    if (hours < 12) hours += 12;
    else if (hours === 12) hours = 0;
  } else if (hint === "中午") {
    if (hours < 11) hours += 12;
  } else if (hint === "凌晨" || hint === "上午" || hint === "早上" || hint === "早晨") {
    if (hours === 12) hours = 0;
  }
  if (!Number.isInteger(hours) || hours < 0 || hours > 23) return "";
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) return "";
  return pad2(hours) + ":" + pad2(minute);
}

// 晚上/夜里 12 点按次日零点算
function isEveningMidnight(hour, period) {
  return hour === 12 && isEveningPeriod(period);
}

function nextWeeklyDate(today, weekdays, time, now) {
  for (let offset = 0; offset < 8; offset += 1) {
    const date = addDays(today, offset);
    if (weekdays.indexOf(date.getDay()) === -1) continue;
    if (offset === 0 && time && combineDate(date, time).getTime() <= now.getTime()) continue;
    return formatDate(date);
  }
  return formatDate(today);
}

function nextMonthlyDate(today, dayOfMonth, time, now) {
  for (let offset = 0; offset < 64; offset += 1) {
    const date = addDays(today, offset);
    const limit = daysInMonth(date.getFullYear(), date.getMonth());
    if (date.getDate() !== Math.min(dayOfMonth, limit)) continue;
    if (offset === 0 && time && combineDate(date, time).getTime() <= now.getTime()) continue;
    return formatDate(date);
  }
  return formatDate(today);
}

// 按月日找下一次（2月29日等不存在的日子顺延到下一个闰年）
function nextMonthDayDate(today, month, day) {
  let year = today.getFullYear();
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const limit = daysInMonth(year, month - 1);
    if (day <= limit) {
      const candidate = new Date(year, month - 1, day);
      if (candidate.getTime() >= today.getTime()) return candidate;
    }
    year += 1;
  }
  return null;
}

// 「31 号」这类只写日号：找最近一个真的有这一天的月份
function nextDayOfMonth(today, day) {
  let year = today.getFullYear();
  let month = today.getMonth();
  for (let attempt = 0; attempt < 13; attempt += 1) {
    const limit = daysInMonth(year, month);
    if (day <= limit) {
      const candidate = new Date(year, month, day);
      if (candidate.getTime() >= today.getTime()) return candidate;
    }
    month += 1;
    if (month > 11) {
      month = 0;
      year += 1;
    }
  }
  return null;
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
  if (takeMatch(state, /每(?:个)?工作日/, "repeat")) {
    repeat = "weekly";
    weekdays = [1, 2, 3, 4, 5];
  } else if (takeMatch(state, /每(?:个)?周末/, "repeat")) {
    repeat = "weekly";
    weekdays = [0, 6];
  } else {
    const weekly = takeMatch(
      state,
      /每(?:个)?(?:周|星期|礼拜)\s*((?:[一二三四五六日天]|[1-7](?![\d:]))+(?:\s+(?:[一二三四五六日天]|[1-7](?![\d:]))+(?!\s*[点时号日]))*)/,
      "repeat"
    );
    if (weekly) {
      repeat = "weekly";
      weekdays = weekdayList(weekly[1]);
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
      } else {
        const daily = takeMatch(state, /每天|每日|天天|每晚|每早/, "repeat");
        if (daily) {
          repeat = "daily";
          if (daily[0] === "每晚") periodHint = "晚上";
          else if (daily[0] === "每早") periodHint = "早上";
        }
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
    const halfHourOffset = takeMatch(
      state,
      /(?:(\d{1,2}|[一二三四五六七八九十两]{1,3})\s*个?\s*)?半\s*(?:个)?\s*小时\s*(?:之后|后)/,
      "date"
    );
    if (halfHourOffset) {
      const minutes = (halfHourOffset[1] ? toNumber(halfHourOffset[1]) * 60 : 0) + 30;
      const target = new Date(current.getTime() + minutes * 60000);
      dateStr = formatDate(target);
      autoTime = clockOf(target);
    }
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
      periodHint = word.indexOf("晚") !== -1 ? "晚上" : "早上";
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
    const afterNextWeek = takeMatch(state, /下下(?:个)?(?:周|星期|礼拜)\s*([一二三四五六日天1-7])/, "date");
    if (afterNextWeek) {
      const target = weekdayFromChar(afterNextWeek[1]);
      const monday = startOfWeek(today);
      monday.setDate(monday.getDate() + 14 + (target === 0 ? 6 : target - 1));
      dateStr = formatDate(monday);
    }
  }
  if (!dateStr) {
    const nextWeek = takeMatch(state, /下(?:个)?(?:周|星期|礼拜)\s*([一二三四五六日天1-7])/, "date");
    if (nextWeek) {
      const target = weekdayFromChar(nextWeek[1]);
      const monday = startOfWeek(today);
      monday.setDate(monday.getDate() + 7 + (target === 0 ? 6 : target - 1));
      dateStr = formatDate(monday);
    }
  }
  if (!dateStr) {
    const nextWorkday = takeMatch(state, /下(?:个|一个)工作日/, "date");
    if (nextWorkday) {
      let cursor = addDays(today, 1);
      while (cursor.getDay() === 0 || cursor.getDay() === 6) cursor = addDays(cursor, 1);
      dateStr = formatDate(cursor);
    }
  }
  if (!dateStr) {
    const afterNextWeekStart = takeMatch(state, /下下(?:个)?(?:周|星期|礼拜)(?![一二三四五六日天1-7])/, "date");
    if (afterNextWeekStart) dateStr = formatDate(addDays(startOfWeek(today), 14));
  }
  if (!dateStr) {
    const nextWeekend = takeMatch(state, /下(?:个)?周末/, "date");
    if (nextWeekend) dateStr = formatDate(addDays(startOfWeek(today), 12));
  }
  if (!dateStr) {
    const weekend = takeMatch(state, /(?:这个|本)?周末/, "date");
    if (weekend) {
      const delta = today.getDay() === 0 ? 0 : (6 - today.getDay() + 7) % 7;
      dateStr = formatDate(addDays(today, delta));
    }
  }
  if (!dateStr) {
    const monthEnd = takeMatch(state, /月底|这个月最后一天|本月最后一天/, "date");
    if (monthEnd) dateStr = formatDate(new Date(today.getFullYear(), today.getMonth() + 1, 0));
  }
  if (!dateStr) {
    const nextWeekStart = takeMatch(state, /下(?:个)?(?:周|星期|礼拜)(?![一二三四五六日天1-7])/, "date");
    if (nextWeekStart) dateStr = formatDate(addDays(startOfWeek(today), 7));
  }
  let weekdayOnly = false;
  if (!dateStr) {
    const weekday = takeMatch(state, /(?:周|星期|礼拜)\s*([一二三四五六日天1-7])/, "date");
    if (weekday) {
      const target = weekdayFromChar(weekday[1]);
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
      const month = Number(monthDayMatch[1]);
      const day = Number(monthDayMatch[2]);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        const resolved = nextMonthDayDate(today, month, day);
        if (resolved) {
          dateStr = formatDate(resolved);
        } else {
          // 2月30日这种不存在的日期，按当月最后一天处理
          const limit = daysInMonth(today.getFullYear(), month - 1);
          const candidate = new Date(today.getFullYear(), month - 1, Math.min(day, limit));
          if (candidate.getTime() < today.getTime()) candidate.setFullYear(candidate.getFullYear() + 1);
          dateStr = formatDate(candidate);
        }
      }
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
        const candidate = nextDayOfMonth(today, day);
        if (candidate) dateStr = formatDate(candidate);
      }
    }
  }

  // 时刻：HH:MM 优先，其次「X 点（半 / 一刻 / N 分）」
  let time = "";
  let explicitPeriod = "";
  let eveningMidnight = false;
  let midnightNextDay = false;
  const clock = takeMatch(
    state,
    /(?:(上午|早上|早晨|凌晨|中午|下午|傍晚|晚上|夜里|晚|早)\s*)?(\d{1,2}|[一二三四五六七八九十两零]{1,3})\s*:\s*(\d{1,2})/,
    "time"
  );
  if (clock) {
    const hourValue = toNumber(clock[2]);
    const period = clock[1] || periodHint;
    explicitPeriod = period;
    time = toClock(hourValue, toNumber(clock[3]), period);
    eveningMidnight = isEveningMidnight(hourValue, period);
  } else {
    const point = takeMatch(
      state,
      /(?:(上午|早上|早晨|凌晨|中午|下午|傍晚|晚上|夜里|晚|早)\s*)?(\d{1,2}|[一二三四五六七八九十两零]{1,3})\s*(?:点|时)\s*(?:整)?\s*(半|一刻|三刻|[0-5]?\d\s*分?|[一二三四五六七八九十两]{1,3}\s*分?)?/,
      "time"
    );
    if (point) {
      const hourValue = toNumber(point[2]);
      const period = point[1] || periodHint;
      explicitPeriod = period;
      if (hourValue === 24 && toMinute(point[3]) === 0) {
        // 「24 点」按次日零点处理
        time = "00:00";
        midnightNextDay = true;
      } else {
        time = toClock(hourValue, toMinute(point[3]), period);
        eveningMidnight = isEveningMidnight(hourValue, period);
      }
    }
  }
  if (!time) {
    // 只有时段没有具体时刻：按时间段给一个默认时间，时间留空表示全天
    const hintName = periodHint || "";
    if (hintName) {
      time = PERIOD_DEFAULT_TIME[hintName] || "";
      explicitPeriod = hintName;
    } else {
      const period = takeMatch(state, /(上午|早上|早晨|凌晨|中午|下午|傍晚|晚上|夜里)/, "time");
      if (period) {
        explicitPeriod = period[1];
        time = PERIOD_DEFAULT_TIME[period[1]] || "";
      }
    }
  }
  if (!time && autoTime) time = autoTime;

  // 只写时刻且没写日期：下午/晚上口语里的 1~6 点按下午理解，避免排到明天凌晨
  if (time && !explicitPeriod && !dateStr && current.getHours() >= 7) {
    const hourValue = Number(time.slice(0, 2));
    if (hourValue >= 1 && hourValue <= 6) {
      const pmHour = hourValue + 12;
      const pmCandidate = new Date(today.getFullYear(), today.getMonth(), today.getDate(), pmHour, Number(time.slice(3, 5)));
      if (pmCandidate.getTime() > current.getTime()) time = pad2(pmHour) + time.slice(2);
    }
  }

  if (takeMatch(state, /紧急|很急|马上|立刻/, "priority")) {
    priority = 3;
  } else if (takeMatch(state, /重要/, "priority")) {
    priority = 2;
  }

  const leftover = state.text.replace(/\s+/g, " ").trim();
  let title = cleanTitle(leftover);
  if (!title) title = "提醒";

  // 「晚上 12 点 / 24 点」= 次日零点；循环提醒把星期/日号整体后移一天
  const afterMidnight = eveningMidnight || midnightNextDay;
  let finalDate = dateStr;
  if (repeat === "weekly") {
    if (weekdays.length === 0) weekdays = [weekdayOf(dateStr || todayStr)];
    if (afterMidnight) weekdays = sortedWeekdays(weekdays.map((day) => (day + 1) % 7));
    finalDate = nextWeeklyDate(today, weekdays, time, current);
  } else if (repeat === "monthly") {
    let day = monthDay || (dateStr ? Number(dateStr.slice(8, 10)) : today.getDate());
    if (afterMidnight) day = day >= 31 ? 1 : day + 1;
    monthDay = day;
    finalDate = nextMonthlyDate(today, day, time, current);
  } else if (!finalDate) {
    if (time) {
      const candidate = combineDate(today, time);
      finalDate = candidate.getTime() > current.getTime() ? todayStr : formatDate(addDays(today, 1));
    } else {
      finalDate = todayStr;
    }
  }
  // 仅一次里写了日期的「晚上 12 点 / 24 点」算次日零点（循环已在上面按天平移）
  if (afterMidnight && repeat === "once" && dateStr && finalDate) {
    finalDate = formatDate(addDays(parseDate(finalDate), 1));
  }
  // 仅一次且时间已过：顺延到下一次（周几顺延一周，其他顺延一天）
  if (repeat === "once" && time && finalDate) {
    const due = combineDate(parseDate(finalDate), time);
    if (due.getTime() <= current.getTime()) {
      finalDate = formatDate(addDays(parseDate(finalDate), weekdayOnly ? 7 : 1));
    }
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
