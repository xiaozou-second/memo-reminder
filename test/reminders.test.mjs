import test from "node:test";
import assert from "node:assert/strict";
import {
  formatDate,
  parseDate,
  occursOn,
  dueAt,
  todayItems,
  dueNotifications,
  nextOccurrence,
  repeatLabel,
  sortedWeekdays,
  friendlyDate,
  defaultSchedule,
  upcomingAlarms,
  weekdayOf,
  isOverdueRow,
  pastDueItems,
  overdueDays,
  isWorkdays,
} from "../src/reminders.js";

function reminder(overrides) {
  return Object.assign(
    {
      id: "r1",
      title: "测试提醒",
      note: "",
      time: "09:00",
      date: "2026-12-05",
      repeat: "once",
      weekdays: [],
      completions: {},
      createdAt: "2026-12-01T00:00:00.000Z",
    },
    overrides || {}
  );
}

test("formatDate 补零，parseDate 可还原，weekdayOf 正确", () => {
  const date = new Date(2026, 0, 5);
  assert.equal(formatDate(date), "2026-01-05");
  const parsed = parseDate("2026-01-05");
  assert.equal(parsed.getFullYear(), 2026);
  assert.equal(parsed.getMonth(), 0);
  assert.equal(parsed.getDate(), 5);
  assert.equal(weekdayOf("2026-12-05"), 6);
  assert.equal(weekdayOf("2026-12-06"), 0);
});

test("仅一次的提醒只在当天出现", () => {
  const item = reminder();
  assert.equal(occursOn(item, "2026-12-04"), false);
  assert.equal(occursOn(item, "2026-12-05"), true);
  assert.equal(occursOn(item, "2026-12-06"), false);
});

test("每天的提醒从开始日期起每天出现", () => {
  const item = reminder({ repeat: "daily" });
  assert.equal(occursOn(item, "2026-12-04"), false);
  assert.equal(occursOn(item, "2026-12-05"), true);
  assert.equal(occursOn(item, "2027-01-31"), true);
});

test("每周的提醒只在选中的星期出现", () => {
  const item = reminder({ repeat: "weekly", weekdays: [1, 3] });
  assert.equal(occursOn(item, "2026-12-05"), false);
  assert.equal(occursOn(item, "2026-12-07"), true);
  assert.equal(occursOn(item, "2026-12-09"), true);
  assert.equal(occursOn(item, "2026-12-04"), false);
});

test("每周未选星期时回退到开始日期的星期", () => {
  const item = reminder({ repeat: "weekly", weekdays: [] });
  assert.equal(occursOn(item, "2026-12-05"), true);
  assert.equal(occursOn(item, "2026-12-12"), true);
  assert.equal(occursOn(item, "2026-12-06"), false);
});

test("每月的提醒在月末自动裁剪到当月最后一天", () => {
  const item = reminder({ repeat: "monthly", date: "2026-01-31" });
  assert.equal(occursOn(item, "2026-01-31"), true);
  assert.equal(occursOn(item, "2026-02-28"), true);
  assert.equal(occursOn(item, "2026-02-27"), false);
  assert.equal(occursOn(item, "2026-03-31"), true);
  assert.equal(occursOn(item, "2026-04-30"), true);
});

test("闰年 2 月按 29 天判断", () => {
  const item = reminder({ repeat: "monthly", date: "2028-01-31" });
  assert.equal(occursOn(item, "2028-02-29"), true);
  assert.equal(occursOn(item, "2028-02-28"), false);
});

test("dueAt 使用本地时区并带上提醒时间", () => {
  const due = dueAt(reminder(), "2026-12-05");
  assert.equal(due.getFullYear(), 2026);
  assert.equal(due.getMonth(), 11);
  assert.equal(due.getDate(), 5);
  assert.equal(due.getHours(), 9);
  assert.equal(due.getMinutes(), 0);
});

test("todayItems 只包含当天安排，未完成在前并按时间排序", () => {
  const morning = reminder({ id: "a", title: "早会", time: "09:00" });
  const evening = reminder({ id: "b", title: "跑步", time: "20:00", repeat: "daily", date: "2026-11-01" });
  const other = reminder({ id: "c", title: "别的日子", date: "2026-12-06" });
  const doneMorning = reminder({
    id: "d",
    title: "已完成的早事",
    time: "08:00",
    completions: { "2026-12-05": "2026-12-05T00:10:00.000Z" },
  });
  const now = new Date(2026, 11, 5, 12, 0);
  const rows = todayItems([evening, other, morning, doneMorning], now);
  assert.deepEqual(rows.map((row) => row.item.id), ["a", "b", "d"]);
  assert.equal(rows[0].done, false);
  assert.equal(rows[2].done, true);
});

test("到点后 5 分钟内提醒，且同一次不重复", () => {
  const item = reminder({ id: "n1" });
  assert.equal(dueNotifications([item], new Date(2026, 11, 5, 8, 59), {}).length, 0);
  assert.equal(dueNotifications([item], new Date(2026, 11, 5, 9, 0), {}).length, 1);
  const late = dueNotifications([item], new Date(2026, 11, 5, 9, 4), {});
  assert.equal(late.length, 1);
  assert.equal(late[0].key, "n1@2026-12-05");
  assert.equal(dueNotifications([item], new Date(2026, 11, 5, 9, 6), {}).length, 0);
  assert.equal(dueNotifications([item], new Date(2026, 11, 5, 9, 1), { "n1@2026-12-05": "2026-12-05T01:01:00.000Z" }).length, 0);
});

test("已完成或当天不该出现的提醒不会触发", () => {
  const done = reminder({ id: "done", completions: { "2026-12-05": "2026-12-05T00:30:00.000Z" } });
  assert.equal(dueNotifications([done], new Date(2026, 11, 5, 9, 1), {}).length, 0);
  const weekly = reminder({ id: "weekly", repeat: "weekly", weekdays: [3] });
  assert.equal(dueNotifications([weekly], new Date(2026, 11, 5, 9, 1), {}).length, 0);
});

test("nextOccurrence 跳过今天已完成的那一次", () => {
  const item = reminder({ id: "daily", repeat: "daily" });
  const now = new Date(2026, 11, 5, 8, 0);
  const first = nextOccurrence(item, now);
  assert.equal(first.date, "2026-12-05");
  assert.equal(first.offset, 0);
  item.completions["2026-12-05"] = "2026-12-05T00:05:00.000Z";
  const second = nextOccurrence(item, now);
  assert.equal(second.date, "2026-12-06");
  assert.equal(second.offset, 1);
});

test("仅一次且已过期的提醒没有下一次", () => {
  const item = reminder({ date: "2026-12-01" });
  assert.equal(nextOccurrence(item, new Date(2026, 11, 5, 9, 1)), null);
});

test("每周提醒的下一次落在选中的星期", () => {
  const item = reminder({ repeat: "weekly", weekdays: [1] });
  const next = nextOccurrence(item, new Date(2026, 11, 5, 9, 1));
  assert.equal(next.date, "2026-12-07");
  assert.equal(next.offset, 2);
});

test("repeatLabel 描述循环规则，星期日排在最后", () => {
  assert.equal(repeatLabel(reminder()), "仅一次");
  assert.equal(repeatLabel(reminder({ repeat: "daily" })), "每天");
  assert.equal(repeatLabel(reminder({ repeat: "weekly", weekdays: [0, 1, 3] })), "每周一、三、日");
  assert.equal(repeatLabel(reminder({ repeat: "monthly", date: "2026-01-31" })), "每月 31 日");
});

test("sortedWeekdays 去重并把星期日放到最后", () => {
  assert.deepEqual(sortedWeekdays([0, 3, 1, 3]), [1, 3, 0]);
  assert.deepEqual(sortedWeekdays([]), []);
});

test("friendlyDate 给出今天/明天/后天和具体日期", () => {
  const now = new Date(2026, 11, 5, 10, 0);
  assert.equal(friendlyDate("2026-12-05", now), "今天");
  assert.equal(friendlyDate("2026-12-06", now), "明天");
  assert.equal(friendlyDate("2026-12-07", now), "后天");
  assert.equal(friendlyDate("2026-12-12", now), "12月12日 周六");
});

test("defaultSchedule 默认下一个半点，深夜顺延到次日 9 点", () => {
  assert.deepEqual(defaultSchedule(new Date(2026, 11, 5, 15, 48)), { date: "2026-12-05", time: "16:00" });
  assert.deepEqual(defaultSchedule(new Date(2026, 11, 5, 15, 30)), { date: "2026-12-05", time: "16:00" });
  assert.deepEqual(defaultSchedule(new Date(2026, 11, 5, 23, 40)), { date: "2026-12-06", time: "09:00" });
});

test("upcomingAlarms 生成未来触发点并排除已过时间", () => {
  const item = reminder({ id: "daily", time: "09:00", repeat: "daily" });
  const now = new Date(2026, 11, 5, 10, 0);
  const alarms = upcomingAlarms([item], now, { horizonDays: 2 });
  assert.equal(alarms.length, 2);
  assert.equal(alarms[0].key, "daily@2026-12-06");
  assert.equal(alarms[0].at, new Date(2026, 11, 6, 9, 0).getTime());
  assert.equal(alarms[1].key, "daily@2026-12-07");
  assert.equal(alarms[0].title, "测试提醒");
  assert.equal(alarms[0].time, "09:00");
});

test("upcomingAlarms 跳过当天已完成的那次并按时间升序", () => {
  const done = reminder({
    id: "done",
    time: "09:00",
    repeat: "daily",
    completions: { "2026-12-05": "2026-12-05T00:05:00.000Z" },
  });
  const later = reminder({ id: "later", time: "18:00", date: "2026-12-05" });
  const now = new Date(2026, 11, 5, 8, 0);
  const alarms = upcomingAlarms([later, done], now, { horizonDays: 1 });
  assert.deepEqual(alarms.map((alarm) => alarm.key), ["later@2026-12-05", "done@2026-12-06"]);
});

test("upcomingAlarms 遵守每周规则和总数上限", () => {
  const weekly = reminder({ id: "weekly", repeat: "weekly", weekdays: [1], time: "09:00", date: "2026-12-05" });
  const now = new Date(2026, 11, 5, 12, 0);
  const alarms = upcomingAlarms([weekly], now, { horizonDays: 10 });
  assert.deepEqual(alarms.map((alarm) => alarm.key), ["weekly@2026-12-07", "weekly@2026-12-14"]);
  const capped = upcomingAlarms([reminder({ id: "cap", repeat: "daily", time: "09:00" })], now, {
    horizonDays: 30,
    maxTotal: 5,
  });
  assert.equal(capped.length, 5);
});

test("upcomingAlarms 每月在月末按当月最后一天出现", () => {
  const item = reminder({ id: "monthly", repeat: "monthly", date: "2026-01-31", time: "09:00" });
  const now = new Date(2026, 1, 1, 8, 0);
  const alarms = upcomingAlarms([item], now, { horizonDays: 60 });
  assert.deepEqual(alarms.map((alarm) => alarm.key), ["monthly@2026-02-28", "monthly@2026-03-31"]);
});

test("没有时间的提醒当天出现但不触发系统通知", () => {
  const item = reminder({ id: "all-day", time: "", note: "无时间" });
  assert.equal(occursOn(item, "2026-12-05"), true);
  assert.equal(dueAt(item, "2026-12-05"), null);
  const rows = todayItems([item], new Date(2026, 11, 5, 10, 0));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].due, null);
  assert.equal(dueNotifications([item], new Date(2026, 11, 5, 10, 0), {}).length, 0);
  assert.equal(upcomingAlarms([item], new Date(2026, 11, 5, 8, 0)).length, 0);
  const next = nextOccurrence(item, new Date(2026, 11, 5, 10, 0));
  assert.equal(next.date, "2026-12-05");
  assert.equal(next.due, null);
});

test("无时间的提醒排在当天列表最前面", () => {
  const timed = reminder({ id: "timed", time: "09:00" });
  const allDay = reminder({ id: "all-day", time: "" });
  const rows = todayItems([timed, allDay], new Date(2026, 11, 5, 8, 0));
  assert.deepEqual(rows.map((row) => row.item.id), ["all-day", "timed"]);
});

test("紧急程度高的提醒排在前面", () => {
  const normal = reminder({ id: "normal", time: "08:00" });
  const urgent = reminder({ id: "urgent", time: "21:00", priority: 3 });
  const important = reminder({ id: "important", time: "20:00", priority: 2 });
  const rows = todayItems([normal, urgent, important], new Date(2026, 11, 5, 7, 0));
  assert.deepEqual(rows.map((row) => row.item.id), ["urgent", "important", "normal"]);
});

test("isOverdueRow 只把到点未完成的行标为过期", () => {
  const now = new Date(2026, 11, 5, 12, 0);
  const due = dueAt(reminder({ time: "09:00" }), "2026-12-05");
  assert.equal(isOverdueRow({ item: reminder(), date: "2026-12-05", due: due, done: false }, now), true);
  assert.equal(isOverdueRow({ item: reminder(), date: "2026-12-05", due: due, done: true }, now), false);
  assert.equal(isOverdueRow({ item: reminder({ time: "" }), date: "2026-12-05", due: null, done: false }, now), false);
  assert.equal(
    isOverdueRow({ item: reminder({ time: "" }), date: "2026-12-04", due: null, done: false }, now),
    true
  );
  assert.equal(isOverdueRow({ item: reminder(), date: "2026-12-05", due: new Date(2026, 11, 5, 20, 0), done: false }, now), false);
});

test("pastDueItems 取往期未完成的仅一次提醒，最近的排前面", () => {
  const now = new Date(2026, 11, 5, 12, 0);
  const old = reminder({ id: "old", date: "2026-12-01", time: "09:00" });
  const recent = reminder({ id: "recent", date: "2026-12-04" });
  const done = reminder({ id: "done", date: "2026-12-03", completions: { "2026-12-03": "2026-12-03T01:00:00.000Z" } });
  const repeating = reminder({ id: "repeat", repeat: "daily", date: "2026-11-01" });
  const today = reminder({ id: "today" });
  const rows = pastDueItems([old, recent, done, repeating, today], now);
  assert.deepEqual(rows.map((row) => row.item.id), ["recent", "old"]);
  assert.equal(rows[0].done, false);
  assert.equal(rows[1].due instanceof Date, true);
  assert.deepEqual(pastDueItems([old, recent], now, 1).map((row) => row.item.id), ["recent"]);
});

test("overdueDays 计算已过期天数", () => {
  const now = new Date(2026, 11, 5, 12, 0);
  assert.equal(overdueDays("2026-12-05", now), 0);
  assert.equal(overdueDays("2026-12-04", now), 1);
  assert.equal(overdueDays("2026-11-30", now), 5);
  assert.equal(overdueDays("2026-12-06", now), 0);
});

test("工作日循环与展示", () => {
  assert.equal(isWorkdays([1, 2, 3, 4, 5]), true);
  assert.equal(isWorkdays([1, 3, 5]), false);
  assert.equal(isWorkdays([]), false);
  assert.equal(repeatLabel(reminder({ repeat: "weekly", weekdays: [1, 2, 3, 4, 5] })), "工作日");
  assert.equal(repeatLabel(reminder({ repeat: "weekly", weekdays: [1, 3] })), "每周一、三");
});
