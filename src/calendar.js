// 日曆資料：農曆、節氣、干支年（本地計算）、國定假日（人事行政總處辦公日曆表 CSV）。
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { addDays, parseYmd, ymdString, dayDiff } from './time.js';

const require = createRequire(import.meta.url);
const { Solar } = require('lunar-javascript');

const LUNAR_MONTHS = ['', '正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];

// lunar-javascript 的節氣名稱是簡體，部分跨年節點用拼音代號
const JIEQI_TW = {
  惊蛰: '驚蟄', 谷雨: '穀雨', 小满: '小滿', 芒种: '芒種', 处暑: '處暑',
  DONG_ZHI: '冬至', XIAO_HAN: '小寒', DA_HAN: '大寒', LI_CHUN: '立春', YU_SHUI: '雨水', JING_ZHE: '驚蟄',
};
const tw = (name) => JIEQI_TW[name] ?? name;

export function lunarInfo(ymd) {
  const { y, m, d } = parseYmd(ymd);
  const lunar = Solar.fromYmd(y, m, d).getLunar();
  const month = lunar.getMonth();
  const monthName = (month < 0 ? '閏' : '') + LUNAR_MONTHS[Math.abs(month)] + '月';
  const todayJieqi = lunar.getJieQi() ? tw(lunar.getJieQi()) : '';
  const prev = lunar.getPrevJieQi(true);
  const t = parseYmd(addDays(ymd, 1));
  const next = Solar.fromYmd(t.y, t.m, t.d).getLunar().getNextJieQi(true);
  const ns = next.getSolar();
  return {
    ganzhiYear: lunar.getYearInGanZhi(),
    lunarDate: `${monthName}${lunar.getDayInChinese()}`,
    todayJieqi,
    currentJieqi: tw(prev.getName()),
    nextJieqi: tw(next.getName()),
    nextJieqiDate: ymdString(ns.getYear(), ns.getMonth(), ns.getDay()),
  };
}

/** 讀取 data/ 下所有年度 CSV，回傳 Map<ymd, {off:boolean, name:string}>。 */
export function loadHolidays(dir) {
  const map = new Map();
  if (!fs.existsSync(dir)) return map;
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.csv')).sort()) {
    parseHolidayCsv(fs.readFileSync(path.join(dir, f), 'utf8'), map);
  }
  return map;
}

export function parseHolidayCsv(text, map = new Map()) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
  const header = lines.shift().split(',').map((s) => s.trim());
  const iDate = header.indexOf('西元日期');
  const iOff = header.indexOf('是否放假');
  const iNote = header.indexOf('備註');
  if (iDate < 0 || iOff < 0) throw new Error('辦公日曆表 CSV 欄位不符：' + header.join(','));
  for (const line of lines) {
    const cols = line.split(',').map((s) => s.trim().replace(/^"|"$/g, ''));
    const raw = cols[iDate];
    if (!/^\d{8}$/.test(raw)) continue;
    const ymd = `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
    map.set(ymd, { off: cols[iOff] === '2', name: iNote >= 0 ? cols[iNote] || '' : '' });
  }
  return map;
}

/** 國定假日 = 放假且有備註名稱（排除一般週末）。 */
export function isNamedHoliday(holidays, ymd) {
  const h = holidays.get(ymd);
  return !!(h && h.off && h.name);
}

export function nextHoliday(holidays, fromYmd, maxDays = 400) {
  for (let i = 0; i <= maxDays; i++) {
    const ymd = addDays(fromYmd, i);
    if (!holidays.has(ymd)) return null; // 超出資料範圍
    if (isNamedHoliday(holidays, ymd)) return { ymd, name: holidays.get(ymd).name, days: dayDiff(fromYmd, ymd) };
  }
  return null;
}
