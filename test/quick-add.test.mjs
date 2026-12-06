import test from "node:test";
import assert from "node:assert/strict";
import { parseQuickAdd, describeQuickAdd, quickAddChips } from "../src/quick-add.js";

const NOW = new Date(2026, 11, 5, 12, 0);

test("识别明天加时间", () => {
  const parsed = parseQuickAdd("明天 9 点交房租", NOW);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.title, "交房租");
  assert.equal(parsed.date, "2026-12-06");
  assert.equal(parsed.time, "09:00");
  assert.equal(parsed.repeat, "once");
});

test("识别每周五和具体时间", () => {
  const parsed = parseQuickAdd("每周五 18:00 周报", NOW);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.repeat, "weekly");
  assert.deepEqual(parsed.weekdays, [5]);
  assert.equal(parsed.date, "2026-12-11");
  assert.equal(parsed.time, "18:00");
  assert.equal(parsed.title, "周报");
});

test("识别每天晚上加时间", () => {
  const parsed = parseQuickAdd("每天晚上 8 点 散步", NOW);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.repeat, "daily");
  assert.equal(parsed.date, "2026-12-05");
  assert.equal(parsed.time, "20:00");
  assert.equal(parsed.title, "散步");
});

test("识别每月几号", () => {
  const parsed = parseQuickAdd("每月1号 10点 还信用卡", NOW);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.repeat, "monthly");
  assert.equal(parsed.date, "2027-01-01");
  assert.equal(parsed.time, "10:00");
  assert.equal(parsed.title, "还信用卡");
});

test("只有日期没有时间时不设提醒", () => {
  const parsed = parseQuickAdd("明天 交房租", NOW);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.date, "2026-12-06");
  assert.equal(parsed.time, "");
  assert.equal(parsed.title, "交房租");
});

test("识别几月几日和下午时间", () => {
  const parsed = parseQuickAdd("12月8日 下午3点半 体检", NOW);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.date, "2026-12-08");
  assert.equal(parsed.time, "15:30");
  assert.equal(parsed.title, "体检");
});

test("只有时间时按今天或明天安排", () => {
  const parsed = parseQuickAdd("9:30 站会", NOW);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.time, "09:30");
  assert.equal(parsed.date, "2026-12-06");
  assert.equal(parsed.title, "站会");
});

test("没有日期时间时默认今天、不设时间", () => {
  const parsed = parseQuickAdd("随便写写", NOW);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.date, "2026-12-05");
  assert.equal(parsed.time, "");
  assert.equal(parsed.repeat, "once");
  assert.equal(parsed.title, "随便写写");
});

test("识别截图里的「明天 test 五点」", () => {
  const parsed = parseQuickAdd("明天 test 五点", NOW);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.date, "2026-12-06");
  assert.equal(parsed.time, "05:00");
  assert.equal(parsed.title, "test");
  const types = parsed.tokens.map((token) => token.type);
  assert.ok(types.indexOf("date") !== -1);
  assert.ok(types.indexOf("time") !== -1);
});

test("识别紧急和重要", () => {
  const urgent = parseQuickAdd("紧急 交房租", NOW);
  assert.equal(urgent.priority, 3);
  assert.equal(urgent.title, "交房租");
  assert.equal(urgent.date, "2026-12-05");
  assert.equal(urgent.time, "");
  const important = parseQuickAdd("重要 明天 10 点 汇报", NOW);
  assert.equal(important.priority, 2);
  assert.equal(important.title, "汇报");
  assert.equal(important.time, "10:00");
});

test("解析结果可以拆成展示用的标签", () => {
  const chips = quickAddChips(parseQuickAdd("紧急 每周五 18:00 周报", NOW), NOW);
  assert.deepEqual(chips.map((chip) => chip.type), ["date", "repeat", "priority"]);
  assert.equal(chips[0].label, "12月11日 周五 18:00");
  assert.equal(chips[2].label, "紧急");
});

test("识别多个星期和晚上时间", () => {
  const parsed = parseQuickAdd("每周一三五 晚上8点 健身", NOW);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.repeat, "weekly");
  assert.deepEqual(parsed.weekdays, [1, 3, 5]);
  assert.equal(parsed.date, "2026-12-07");
  assert.equal(parsed.time, "20:00");
  assert.equal(parsed.title, "健身");
});

test("识别下周一", () => {
  const parsed = parseQuickAdd("下周一 9:00 例会", NOW);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.date, "2026-12-07");
  assert.equal(parsed.time, "09:00");
  assert.equal(parsed.title, "例会");
});

test("预览文案说明循环与是否提醒", () => {
  const weekly = parseQuickAdd("每周五 18:00 周报", NOW);
  const text = describeQuickAdd(weekly, NOW);
  assert.ok(text.includes("周报"));
  assert.ok(text.includes("每周五"));
  const allDay = parseQuickAdd("明天 交房租", NOW);
  const allDayText = describeQuickAdd(allDay, NOW);
  assert.ok(allDayText.includes("不提醒"));
});

test("相对偏移：N 天后按天顺延，时间留空表示全天", () => {
  const threeDays = parseQuickAdd("3天后 交材料", NOW);
  assert.equal(threeDays.date, "2026-12-08");
  assert.equal(threeDays.time, "");
  assert.equal(threeDays.title, "交材料");
  const twoDays = parseQuickAdd("两天后 体检", NOW);
  assert.equal(twoDays.date, "2026-12-07");
  const halfMonth = parseQuickAdd("半个月后 交报告", NOW);
  assert.equal(halfMonth.date, "2026-12-20");
  assert.equal(halfMonth.time, "");
});

test("相对偏移：N 周后按 7 天顺延", () => {
  const parsed = parseQuickAdd("一周后 复诊", NOW);
  assert.equal(parsed.date, "2026-12-12");
  assert.equal(parsed.time, "");
  assert.equal(parsed.title, "复诊");
});

test("相对偏移：小时/分钟偏移给出具体时刻，可跨天", () => {
  const hour = parseQuickAdd("1小时后 喝水", NOW);
  assert.equal(hour.date, "2026-12-05");
  assert.equal(hour.time, "13:00");
  assert.equal(hour.title, "喝水");

  const late = new Date(2026, 11, 5, 23, 30);
  const crossDay = parseQuickAdd("1小时后 喝水", late);
  assert.equal(crossDay.date, "2026-12-06");
  assert.equal(crossDay.time, "00:30");

  const half = parseQuickAdd("半小时后 休息", NOW);
  assert.equal(half.time, "12:30");
  const halfLater = parseQuickAdd("半个小时之后 开会", NOW);
  assert.equal(halfLater.time, "12:30");
  assert.equal(halfLater.title, "开会");
  const twenty = parseQuickAdd("20分钟后 关火", NOW);
  assert.equal(twenty.time, "12:20");
});

test("相对时段：今晚/明早/明晚", () => {
  const tonight = parseQuickAdd("今晚8点 散步", NOW);
  assert.equal(tonight.date, "2026-12-05");
  assert.equal(tonight.time, "20:00");
  assert.equal(tonight.title, "散步");

  const tomorrowMorning = parseQuickAdd("明早7点 跑步", NOW);
  assert.equal(tomorrowMorning.date, "2026-12-06");
  assert.equal(tomorrowMorning.time, "07:00");

  const tomorrowEvening = parseQuickAdd("明晚 聚餐", NOW);
  assert.equal(tomorrowEvening.date, "2026-12-06");
  assert.equal(tomorrowEvening.time, "20:00");
  assert.equal(tomorrowEvening.title, "聚餐");
});

test("相对时段：今天下午/明天上午/后天晚上", () => {
  const afternoon = parseQuickAdd("今天下午3点 开会", NOW);
  assert.equal(afternoon.date, "2026-12-05");
  assert.equal(afternoon.time, "15:00");
  assert.equal(afternoon.title, "开会");

  const morning = parseQuickAdd("明天上午 交材料", NOW);
  assert.equal(morning.date, "2026-12-06");
  assert.equal(morning.time, "09:00");
  assert.equal(morning.title, "交材料");

  const evening = parseQuickAdd("后天晚上9点半 看电影", NOW);
  assert.equal(evening.date, "2026-12-07");
  assert.equal(evening.time, "21:30");
  assert.equal(evening.title, "看电影");
});

test("无年份日期：下个月/本月/下月跨年", () => {
  const nextMonth = parseQuickAdd("下个月5号 交房租", NOW);
  assert.equal(nextMonth.date, "2027-01-05");
  assert.equal(nextMonth.title, "交房租");

  const thisMonth = parseQuickAdd("本月20号 还信用卡", NOW);
  assert.equal(thisMonth.date, "2026-12-20");

  const nextMonthFirst = parseQuickAdd("下月1号 元旦", NOW);
  assert.equal(nextMonthFirst.date, "2027-01-01");
  assert.equal(nextMonthFirst.repeat, "once");
});

test("每月最后一天按月末 31 日循环", () => {
  const parsed = parseQuickAdd("每月最后一天 结账", NOW);
  assert.equal(parsed.repeat, "monthly");
  assert.equal(parsed.date, "2026-12-31");
  assert.equal(parsed.title, "结账");
  assert.ok(describeQuickAdd(parsed, NOW).includes("每月 31 日"));
});

test("每周末按周六日循环", () => {
  const parsed = parseQuickAdd("每周末 大扫除", NOW);
  assert.equal(parsed.repeat, "weekly");
  assert.deepEqual(parsed.weekdays, [0, 6]);
  assert.equal(parsed.date, "2026-12-05");
  assert.equal(parsed.title, "大扫除");
});

test("每周多天支持顿号、逗号分隔", () => {
  const parsed = parseQuickAdd("每周一、三、五 晚上8点 健身", NOW);
  assert.equal(parsed.repeat, "weekly");
  assert.deepEqual(parsed.weekdays, [1, 3, 5]);
  assert.equal(parsed.time, "20:00");
  assert.equal(parsed.title, "健身");
  assert.ok(describeQuickAdd(parsed, NOW).includes("每周一、三、五"));

  const comma = parseQuickAdd("每周一，三，五 健身", NOW);
  assert.deepEqual(comma.weekdays, [1, 3, 5]);
});

test("标题清洗去掉首尾填充词", () => {
  assert.equal(parseQuickAdd("提醒我 明天上午 交材料", NOW).title, "交材料");
  assert.equal(parseQuickAdd("记得买牛奶", NOW).title, "买牛奶");
  assert.equal(parseQuickAdd("别忘记交房租", NOW).title, "交房租");
  assert.equal(parseQuickAdd("帮我拿快递", NOW).title, "拿快递");
  assert.equal(parseQuickAdd("要交房租", NOW).title, "交房租");
  assert.equal(parseQuickAdd("交房租 提醒我", NOW).title, "交房租");
  assert.equal(parseQuickAdd("买牛奶 谢谢", NOW).title, "买牛奶");
});

test("标题清洗不误删正文里的同形词", () => {
  assert.equal(parseQuickAdd("开会要注意安全", NOW).title, "开会要注意安全");
  assert.equal(parseQuickAdd("买牛奶记得带伞", NOW).title, "买牛奶记得带伞");
  assert.equal(parseQuickAdd("要不是开会", NOW).title, "要不是开会");
  assert.equal(parseQuickAdd("麻烦事一堆", NOW).title, "麻烦事一堆");
  assert.equal(parseQuickAdd("遇到麻烦", NOW).title, "遇到麻烦");
});

test("只写时间时标题回退为「提醒」", () => {
  assert.equal(parseQuickAdd("明天", NOW).title, "提醒");
  assert.equal(parseQuickAdd("20分钟后", NOW).title, "提醒");
});

test("中午12点与 12:00 都算中午", () => {
  const morning = new Date(2026, 11, 5, 10, 0);
  const chineseNoon = parseQuickAdd("中午12点 吃饭", morning);
  assert.equal(chineseNoon.time, "12:00");
  assert.equal(chineseNoon.date, "2026-12-05");

  const digitNoon = parseQuickAdd("12:00 吃饭", morning);
  assert.equal(digitNoon.time, "12:00");
  assert.equal(digitNoon.date, "2026-12-05");
});

test("上午12点与凌晨零点都算 00:00", () => {
  const morningTwelve = parseQuickAdd("上午12点 睡觉", NOW);
  assert.equal(morningTwelve.time, "00:00");
  assert.equal(morningTwelve.date, "2026-12-06");

  const zero = parseQuickAdd("凌晨零点 睡觉", NOW);
  assert.equal(zero.time, "00:00");
  const zeroDigit = parseQuickAdd("凌晨0点 睡觉", NOW);
  assert.equal(zeroDigit.time, "00:00");
});

test("时刻已过且没写日期时顺延到下一次", () => {
  const earlier = parseQuickAdd("早上8点 吃药", NOW);
  assert.equal(earlier.time, "08:00");
  assert.equal(earlier.date, "2026-12-06");

  const later = parseQuickAdd("18:00 下班", NOW);
  assert.equal(later.time, "18:00");
  assert.equal(later.date, "2026-12-05");
});

test("周几已过时顺延到下周同一周几", () => {
  // NOW 是周六 12:00，周六 9 点已过
  const passed = parseQuickAdd("周六 9点 开会", NOW);
  assert.equal(passed.date, "2026-12-12");
  assert.equal(passed.time, "09:00");
  assert.equal(passed.title, "开会");

  const upcoming = parseQuickAdd("周一 9点 例会", NOW);
  assert.equal(upcoming.date, "2026-12-07");
});

test("tokens 相对原文定位且归一化保持长度", () => {
  const text = "明天 ９：００ 开会";
  const parsed = parseQuickAdd(text, NOW);
  assert.equal(parsed.time, "09:00");
  assert.equal(parsed.title, "开会");
  const spans = parsed.tokens.map((token) => text.slice(token.start, token.end));
  assert.deepEqual(spans, ["明天", "９：００"]);
  parsed.tokens.forEach((token) => {
    assert.ok(["date", "time", "repeat", "priority"].includes(token.type));
    assert.ok(token.start >= 0 && token.end > token.start && token.end <= text.length);
  });

  const weeklyText = "每周一、三、五 健身";
  const weekly = parseQuickAdd(weeklyText, NOW);
  const repeatToken = weekly.tokens.find((token) => token.type === "repeat");
  assert.equal(weeklyText.slice(repeatToken.start, repeatToken.end), "每周一、三、五");
});

test("解析结果字段保持兼容", () => {
  const parsed = parseQuickAdd("明天的会", NOW);
  assert.deepEqual(Object.keys(parsed).sort(), ["date", "ok", "priority", "repeat", "time", "title", "tokens", "weekdays"]);
});

test("空输入返回 ok:false", () => {
  assert.deepEqual(parseQuickAdd("   ", NOW), { ok: false, title: "", tokens: [] });
});

test("「晚九点」按晚上九点解析，已到点则顺延", () => {
  const evening = new Date(2026, 11, 5, 20, 11);
  const parsed = parseQuickAdd("晚九点 交水电费", evening);
  assert.equal(parsed.time, "21:00");
  assert.equal(parsed.date, "2026-12-05");
  assert.equal(parsed.title, "交水电费");
  const passed = parseQuickAdd("晚九点 交水电费", new Date(2026, 11, 5, 22, 0));
  assert.equal(passed.date, "2026-12-06");
  assert.equal(passed.time, "21:00");
});

test("「早八点」按早上八点解析", () => {
  const morning = new Date(2026, 11, 5, 7, 0);
  const parsed = parseQuickAdd("早八点 晨跑", morning);
  assert.equal(parsed.time, "08:00");
  assert.equal(parsed.date, "2026-12-05");
  assert.equal(parsed.title, "晨跑");
  const noon = parseQuickAdd("早八点 晨跑", new Date(2026, 11, 5, 12, 0));
  assert.equal(noon.date, "2026-12-06");
});

test("「晚九点」的时段词会被 token 覆盖而不是留在标题", () => {
  const text = "晚九点 交水电费";
  const parsed = parseQuickAdd(text, new Date(2026, 11, 5, 20, 11));
  const timeToken = parsed.tokens.find((token) => token.type === "time");
  assert.ok(timeToken);
  assert.equal(text.slice(timeToken.start, timeToken.end).trim(), "晚九点");
});


test("只写时段时给出默认时间", () => {
  assert.equal(parseQuickAdd("今晚 聚餐", NOW).time, "20:00");
  assert.equal(parseQuickAdd("明早 跑步", NOW).time, "08:00");
  assert.equal(parseQuickAdd("明天上午 交材料", NOW).time, "09:00");
  assert.equal(parseQuickAdd("中午 吃饭", NOW).time, "12:00");
  const afternoon = parseQuickAdd("明天下午 开会", NOW);
  assert.equal(afternoon.time, "15:00");
  assert.equal(afternoon.date, "2026-12-06");
  const evening = parseQuickAdd("明天傍晚 散步", NOW);
  assert.equal(evening.time, "18:00");
});

test("口语里没写时段的 1~6 点按下午理解", () => {
  const five = parseQuickAdd("5点 开会", NOW);
  assert.equal(five.time, "17:00");
  assert.equal(five.date, "2026-12-05");
  const three = parseQuickAdd("3点 开会", NOW);
  assert.equal(three.time, "15:00");
  // 早上七点前不做下午推断
  const early = parseQuickAdd("5点 起床", new Date(2026, 11, 5, 6, 0));
  assert.equal(early.time, "05:00");
  assert.equal(early.date, "2026-12-06");
  // 已经写明日期的保持原样
  const tomorrow = parseQuickAdd("明天5点 起床", NOW);
  assert.equal(tomorrow.time, "05:00");
  assert.equal(tomorrow.date, "2026-12-06");
});

test("晚上 12 点按次日零点解析", () => {
  const tonight = parseQuickAdd("今晚12点 抢票", NOW);
  assert.equal(tonight.time, "00:00");
  assert.equal(tonight.date, "2026-12-06");
  const evening = parseQuickAdd("晚上12点 睡觉", NOW);
  assert.equal(evening.time, "00:00");
  assert.equal(evening.date, "2026-12-06");
  const tomorrow = parseQuickAdd("明天晚上12点 跨年", NOW);
  assert.equal(tomorrow.time, "00:00");
  assert.equal(tomorrow.date, "2026-12-07");
});

test("整点、一刻、三刻", () => {
  const sharp = parseQuickAdd("明天9点整 开会", NOW);
  assert.equal(sharp.time, "09:00");
  assert.equal(sharp.title, "开会");
  assert.equal(parseQuickAdd("9点一刻 出发", NOW).time, "09:15");
  assert.equal(parseQuickAdd("9点三刻 出发", NOW).time, "09:45");
});

test("N 个半小时后按小时加 30 分钟", () => {
  const ninety = parseQuickAdd("1个半小时后 出发", NOW);
  assert.equal(ninety.date, "2026-12-05");
  assert.equal(ninety.time, "13:30");
  assert.equal(ninety.title, "出发");
  const chinese = parseQuickAdd("一个半小时后 出发", NOW);
  assert.equal(chinese.time, "13:30");
  const half = parseQuickAdd("半个小时后 休息", NOW);
  assert.equal(half.time, "12:30");
  assert.equal(half.title, "休息");
});

test("下下周、下周与阿拉伯数字星期", () => {
  const afterNext = parseQuickAdd("下下周一 例会", NOW);
  assert.equal(afterNext.date, "2026-12-14");
  assert.equal(afterNext.title, "例会");
  const nextWeekStart = parseQuickAdd("下周 交材料", NOW);
  assert.equal(nextWeekStart.date, "2026-12-07");
  assert.equal(nextWeekStart.time, "");
  const friday = parseQuickAdd("周5 开会", NOW);
  assert.equal(friday.date, "2026-12-11");
  const repeat = parseQuickAdd("每周1、3、5 晚上8点 健身", NOW);
  assert.equal(repeat.repeat, "weekly");
  assert.deepEqual(repeat.weekdays, [1, 3, 5]);
  assert.equal(repeat.time, "20:00");
});

test("写了日期但时间已过时顺延", () => {
  const today = parseQuickAdd("今天 9点 开会", NOW);
  assert.equal(today.date, "2026-12-06");
  assert.equal(today.time, "09:00");
  const tonight = parseQuickAdd("今晚8点 跑步", new Date(2026, 11, 5, 21, 0));
  assert.equal(tonight.date, "2026-12-06");
  assert.equal(tonight.time, "20:00");
});

test("24 点与晚上 12 点都按次日零点", () => {
  const tomorrow = parseQuickAdd("明天24点 跨年", NOW);
  assert.equal(tomorrow.time, "00:00");
  assert.equal(tomorrow.date, "2026-12-07");
  const late = parseQuickAdd("24点 睡觉", NOW);
  assert.equal(late.time, "00:00");
  // NOW 是 12月5日 12:00，「24点」= 今晚零点
  assert.equal(late.date, "2026-12-06");
});

test("周末、下周末与月底这些口语日期", () => {
  // NOW 是周六，「周末」就是今天；「下周末」是下周六
  const weekend = parseQuickAdd("周末 大扫除", NOW);
  assert.equal(weekend.date, "2026-12-05");
  assert.equal(weekend.title, "大扫除");
  const nextWeekend = parseQuickAdd("下周末 聚会", NOW);
  assert.equal(nextWeekend.date, "2026-12-12");
  assert.equal(nextWeekend.title, "聚会");
  const monthEnd = parseQuickAdd("月底 对账", NOW);
  assert.equal(monthEnd.date, "2026-12-31");
  assert.equal(monthEnd.title, "对账");
  const sundayWeekend = parseQuickAdd("周末 休息", new Date(2026, 11, 6, 9, 0));
  assert.equal(sundayWeekend.date, "2026-12-06");
});

test("2月29日顺延到下一个闰年", () => {
  const leap = parseQuickAdd("2月29日 检查", NOW);
  assert.equal(leap.date, "2028-02-29");
  const leapFrom2027 = parseQuickAdd("2月29日 检查", new Date(2027, 0, 10, 9, 0));
  assert.equal(leapFrom2027.date, "2028-02-29");
});

test("循环提醒的晚上 12 点按次日零点平移", () => {
  const weekly = parseQuickAdd("每周五晚上12点 周报", NOW);
  assert.equal(weekly.repeat, "weekly");
  assert.equal(weekly.time, "00:00");
  assert.deepEqual(weekly.weekdays, [6]);
  assert.equal(weekly.date, "2026-12-12");

  const monthly = parseQuickAdd("每月1号晚上12点 还款", NOW);
  assert.equal(monthly.repeat, "monthly");
  assert.equal(monthly.time, "00:00");
  assert.equal(monthly.date, "2027-01-02");

  const lastDay = parseQuickAdd("每月最后一天晚上12点 结账", NOW);
  assert.equal(lastDay.repeat, "monthly");
  assert.equal(lastDay.time, "00:00");
  assert.equal(lastDay.date, "2027-01-01");
});

test("「每晚」按每天循环解析", () => {
  const parsed = parseQuickAdd("每晚12点 睡觉", NOW);
  assert.equal(parsed.repeat, "daily");
  assert.equal(parsed.time, "00:00");
  assert.equal(parsed.title, "睡觉");
  assert.equal(parsed.date, "2026-12-06");
});

test("「下下周」不带星期也按两周后解析", () => {
  const parsed = parseQuickAdd("下下周 开会", NOW);
  assert.equal(parsed.date, "2026-12-14");
  assert.equal(parsed.title, "开会");
});

test("只写日号时跳过没有这一天的月份", () => {
  const june = new Date(2026, 5, 5, 12, 0);
  const parsed = parseQuickAdd("31号 还款", june);
  assert.equal(parsed.date, "2026-07-31");
  assert.equal(parsed.title, "还款");
});

test("不存在的月日（2月30日）落到当月最后一天", () => {
  const parsed = parseQuickAdd("2月30日 检查", NOW);
  assert.equal(parsed.date, "2027-02-28");
  assert.equal(parsed.title, "检查");
});

test("每工作日按周一至周五循环", () => {
  const parsed = parseQuickAdd("每个工作日 18:00 打卡", NOW);
  assert.equal(parsed.repeat, "weekly");
  assert.deepEqual(parsed.weekdays, [1, 2, 3, 4, 5]);
  assert.equal(parsed.time, "18:00");
  assert.equal(parsed.date, "2026-12-07");
  assert.equal(parsed.title, "打卡");
  assert.ok(describeQuickAdd(parsed, NOW).includes("工作日"));
});

test("下个工作日跳过周末", () => {
  const saturday = new Date(2026, 11, 5, 12, 0);
  const parsed = parseQuickAdd("下个工作日 9点 面试", saturday);
  assert.equal(parsed.date, "2026-12-07");
  assert.equal(parsed.time, "09:00");
  assert.equal(parsed.title, "面试");
  const friday = new Date(2026, 11, 4, 12, 0);
  const monday = parseQuickAdd("下个工作日 开会", friday);
  assert.equal(monday.date, "2026-12-07");
});
