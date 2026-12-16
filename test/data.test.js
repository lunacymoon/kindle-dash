import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseNow, zonedToDate, hhmm } from '../src/time.js';
import { lunarInfo, loadHolidays, isNamedHoliday, nextHoliday, parseHolidayCsv } from '../src/calendar.js';
import { parseForecast, issuedAt, getWeather } from '../src/weather.js';
import { decideTarget, buildView } from '../src/view.js';

const cfg = JSON.parse(fs.readFileSync(new URL('../config.json', import.meta.url)));
const TZ = cfg.timezone;
const fixture = new URL('./fixtures/cwa-061-sample.json', import.meta.url);
const raw = JSON.parse(fs.readFileSync(fixture));
const holidays = loadHolidays(fileURLToPath(new URL('../data', import.meta.url)));
const at = (s) => parseNow(s, TZ);

// ---- 時區 ----
test('--now 沒寫時區時視為臺北時間，不受 TZ 環境變數影響', () => {
  assert.equal(at('2026-12-16T05:50').toISOString(), '2026-12-15T21:50:00.000Z');
  assert.equal(hhmm(new Date('2026-12-15T21:50:00Z'), TZ), '05:50');
});

// ---- 今天／明天切換 ----
test('05:50 產圖 → 顯示今天', () => {
  assert.deepEqual(decideTarget(at('2026-12-16T05:50'), cfg), { displayYmd: '2026-12-16', targetYmd: '2026-12-16', isTomorrow: false });
});
test('11:50 產圖 → 顯示今天', () => {
  assert.equal(decideTarget(at('2026-12-16T11:50'), cfg).isTomorrow, false);
});
test('17:50 產圖 → 顯示明天', () => {
  assert.deepEqual(decideTarget(at('2026-12-16T17:50'), cfg), { displayYmd: '2026-12-16', targetYmd: '2026-12-17', isTomorrow: true });
});
test('23:55 產圖給 00:05 用 → 新的一天，標今天', () => {
  assert.deepEqual(decideTarget(at('2026-12-16T23:55'), cfg), { displayYmd: '2026-12-17', targetYmd: '2026-12-17', isTomorrow: false });
});
test('跨月、跨年：12/31 23:55 → 1/1', () => {
  assert.equal(decideTarget(at('2026-12-31T23:55'), cfg).displayYmd, '2027-01-01');
});

// ---- 農曆、節氣 ----
test('2026/12/16 是農曆十一月初八，大雪後、冬至 12/22 前', () => {
  const l = lunarInfo('2026-12-16');
  assert.equal(l.ganzhiYear, '丙午');
  assert.equal(l.lunarDate, '十一月初八');
  assert.equal(l.currentJieqi, '大雪');
  assert.equal(l.nextJieqi, '冬至');
  assert.equal(l.nextJieqiDate, '2026-12-22');
});
test('節氣當天顯示今日節氣，下一個節氣往後找', () => {
  const l = lunarInfo('2026-12-22');
  assert.equal(l.todayJieqi, '冬至');
  assert.equal(l.nextJieqi, '小寒');
});
test('節氣用繁體字', () => {
  assert.equal(lunarInfo('2027-03-01').nextJieqi, '驚蟄');
  assert.equal(lunarInfo('2027-04-10').nextJieqi, '穀雨');
});
test('2026 年春節：2/17 是正月初一', () => {
  assert.equal(lunarInfo('2026-02-17').lunarDate, '正月初一');
});

// ---- 假日 ----
test('2026/12/25 標為國定假日；一般週末不算', () => {
  assert.equal(isNamedHoliday(holidays, '2026-12-25'), true);
  assert.equal(isNamedHoliday(holidays, '2026-12-26'), false);
  assert.equal(isNamedHoliday(holidays, '2026-12-24'), false);
});
test('下一個假日：12/16 → 12/25 行憲紀念日，9 天後；跨年到 2027', () => {
  assert.deepEqual(nextHoliday(holidays, '2026-12-16'), { ymd: '2026-12-25', name: '行憲紀念日', days: 9 });
  assert.equal(nextHoliday(holidays, '2026-12-26').ymd, '2027-01-01');
});
test('CSV 解析：BOM、CRLF、2 代表放假', () => {
  const m = parseHolidayCsv('﻿西元日期,星期,是否放假,備註\r\n20270101,五,2,開國紀念日\r\n20270104,一,0,\r\n');
  assert.deepEqual(m.get('2027-01-01'), { off: true, name: '開國紀念日' });
  assert.deepEqual(m.get('2027-01-04'), { off: false, name: '' });
});

// ---- 氣象署回應解析 ----
test('解析大安區逐時溫度、體感、3 小時降雨機率與天氣現象', () => {
  const f = parseForecast(raw, '大安區');
  assert.equal(f.hourly.length, 72);
  const eight = f.hourly.find((r) => r.t === zonedToDate('2026-12-16', '08:00', TZ).getTime());
  assert.equal(typeof eight.temp, 'number');
  assert.equal(eight.feel, eight.temp - 2);
  const evening = f.slots.find((s) => s.start === zonedToDate('2026-12-16', '18:00', TZ).getTime());
  assert.deepEqual([evening.pop, evening.weather], [60, '短暫陣雨']);
});
test('解析也接受舊版小寫欄位', () => {
  const old = {
    records: { locations: [{ location: [{ locationName: '大安區', weatherElement: [
      { elementName: '溫度', time: [{ dataTime: '2026-12-16T08:00:00+08:00', elementValue: [{ value: '18' }] }] },
      { elementName: '3小時降雨機率', time: [{ startTime: '2026-12-16T06:00:00+08:00', endTime: '2026-12-16T09:00:00+08:00', elementValue: [{ value: '40' }] }] },
    ] }] }] },
  };
  const f = parseForecast(old, '大安區');
  assert.equal(f.hourly[0].temp, 18);
  assert.equal(f.slots[0].pop, 40);
});
test('找不到地區時丟出錯誤', () => {
  assert.throws(() => parseForecast(raw, '信義區'), /找不到地區/);
});
test('回應沒有發布時間 → 取抓取時刻前最近的固定發布時間', () => {
  assert.equal(hhmm(issuedAt({}, at('2026-12-16T05:50'), cfg.weather, TZ), TZ), '05:30');
  assert.equal(hhmm(issuedAt({}, at('2026-12-16T00:05'), cfg.weather, TZ), TZ), '23:30');
  assert.equal(hhmm(issuedAt({}, at('2026-12-16T17:50'), cfg.weather, TZ), TZ), '17:30');
});

// ---- 容錯 ----
test('API 失敗會重試 3 次，再用上次成功的快取並標示', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kd-'));
  fs.writeFileSync(path.join(dir, 'weather-last.json'), JSON.stringify({ fetchedAt: '2026-12-15T21:31:00Z', raw }));
  let calls = 0;
  const w = await getWeather({
    cfg: { ...cfg.weather, retries: 3 }, tz: TZ, apiKey: 'x', cacheDir: dir, now: at('2026-12-16T11:50'),
    fetchImpl: async () => { calls++; throw new Error('boom'); }, log: () => {},
  });
  assert.equal(calls, 3);
  assert.equal(w.stale, true);
  const v = buildView({ now: at('2026-12-16T11:50'), cfg, weather: w, holidays });
  assert.equal(v.wx.issued, '天氣資料為 05:30 版本');
});
test('完全沒有快取 → 天氣區不可用，日曆照常', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kd-'));
  const w = await getWeather({
    cfg: { ...cfg.weather, retries: 1 }, tz: TZ, apiKey: 'x', cacheDir: dir, now: at('2026-12-16T11:50'),
    fetchImpl: async () => ({ ok: false, status: 500 }), log: () => {},
  });
  assert.equal(w, null);
  const v = buildView({ now: at('2026-12-16T11:50'), cfg, weather: null, holidays });
  assert.equal(v.wx.available, false);
  assert.equal(v.date.day, '16');
});
test('API 成功時寫入快取', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kd-'));
  const w = await getWeather({
    cfg: cfg.weather, tz: TZ, apiKey: 'x', cacheDir: dir, now: at('2026-12-16T05:50'),
    fetchImpl: async () => ({ ok: true, json: async () => raw }), log: () => {},
  });
  assert.equal(w.stale, false);
  assert.ok(fs.existsSync(path.join(dir, 'weather-last.json')));
});

// ---- 畫面資料 ----
test('早上：三時段取今天 08:00／12:00／18:30，降雨條 6 格', () => {
  const w = { forecast: parseForecast(raw, '大安區'), issuedAt: at('2026-12-16T05:30'), stale: false };
  const v = buildView({ now: at('2026-12-16T05:50'), cfg, weather: w, holidays });
  assert.equal(v.wx.title, '今天天氣');
  assert.equal(v.wx.issued, '氣象署 05:30 發布');
  assert.deepEqual(v.wx.temps.map((t) => t.label), ['出門 08:00', '中午 12:00', '下班 18:30']);
  assert.equal(v.wx.slots.length, 6);
  assert.ok(v.wx.slots.every((s) => !s.past));
  assert.equal(v.date.holiday.name, '12/25 行憲紀念日');
});
test('晚上：標題「明天 12/17（四）」，頁首仍是今天', () => {
  const w = { forecast: parseForecast(raw, '大安區'), issuedAt: at('2026-12-16T17:30'), stale: false };
  const v = buildView({ now: at('2026-12-16T17:50'), cfg, weather: w, holidays });
  assert.equal(v.wx.title, '明天 12/17（四）');
  assert.equal(v.date.day, '16');
  assert.equal(v.wx.slots[4].popText, '70%');
});
test('中午：已經過去的時段標為 past', () => {
  const w = { forecast: parseForecast(raw, '大安區'), issuedAt: at('2026-12-16T11:30'), stale: false };
  const v = buildView({ now: at('2026-12-16T11:50'), cfg, weather: w, holidays });
  assert.deepEqual(v.wx.slots.map((s) => s.past), [true, false, false, false, false, false]);
});
test('小月曆：週日起始，今天、假日、過去日期', () => {
  const v = buildView({ now: at('2026-12-16T05:50'), cfg, weather: null, holidays });
  const cells = v.month.cells;
  assert.equal(cells.length % 7, 0);
  assert.equal(cells.findIndex((c) => c?.day === 1), 2); // 2026/12/1 是星期二
  assert.equal(cells.find((c) => c?.day === 16).today, true);
  assert.equal(cells.find((c) => c?.day === 25).holiday, true);
  assert.equal(cells.find((c) => c?.day === 15).past, true);
});

// ---- 氣象署真實回應（2026-12-16 11:30 發布，臺北市大安區）----
const real = JSON.parse(fs.readFileSync(new URL('./fixtures/cwa-061-real-20261216.json', import.meta.url)));

test('真實回應：逐 1 小時再轉逐 3 小時的溫度都解析得到', () => {
  const f = parseForecast(real, '大安區');
  assert.equal(f.hourly.length, 56);
  const noon = f.hourly.find((r) => r.t === zonedToDate('2026-12-16', '12:00', TZ).getTime());
  assert.deepEqual([noon.temp, noon.feel], [23, 22]);
  assert.equal(f.slots.length, 32);
  assert.deepEqual([f.slots[0].pop, f.slots[0].weather], [10, '陰']);
});
test('真實回應：17:50 看明天，三時段與 6 格降雨都有值', () => {
  const w = { forecast: parseForecast(real, '大安區'), issuedAt: at('2026-12-16T11:30'), stale: false };
  const v = buildView({ now: at('2026-12-16T17:50'), cfg, weather: w, holidays });
  assert.deepEqual(v.wx.temps.map((t) => t.temp), ['19°', '22°', '21°']);
  assert.deepEqual(v.wx.slots.map((s) => s.popText), ['20%', '20%', '30%', '30%', '40%', '40%']);
  assert.equal(v.wx.tip, '帶件薄外套 · 可能有雨，帶把折傘');
});
test('真實回應：中午之後看今天，早上的時段沒資料並標為已過', () => {
  const w = { forecast: parseForecast(real, '大安區'), issuedAt: at('2026-12-16T11:30'), stale: false };
  const v = buildView({ now: at('2026-12-16T14:00'), cfg, weather: w, holidays });
  assert.deepEqual(v.wx.temps[0], { label: '出門 08:00', temp: '—', feel: '—', past: true });
  assert.deepEqual(v.wx.slots.slice(0, 2).map((s) => [s.popText, s.past]), [['—', true], ['—', true]]);
});
test('真實回應沒有發布時間欄位，改用固定發布時刻推算', () => {
  assert.equal(hhmm(issuedAt(real, at('2026-12-16T14:07'), cfg.weather, TZ), TZ), '11:30');
});
