// 把時間、天氣、假日組成畫面用的資料（純函式，方便測試）。
import { zonedParts, zonedToDate, addDays, weekdayOf, daysInMonth, ymdString, hhmm, parseYmd } from './time.js';
import { lunarInfo, isNamedHoliday, nextHoliday } from './calendar.js';
import { outfitTip } from './outfit.js';

const WD_ZH = ['日', '一', '二', '三', '四', '五', '六'];
const WD_EN = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const MONTH_EN = ['', 'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
const MONTH_ZH = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];

const md = (ymd) => { const { m, d } = parseYmd(ymd); return `${m}/${d}`; };
const deg = (n) => (Number.isFinite(n) ? `${Math.round(n)}°` : '—');

/** 預計顯示時刻 ≥ tomorrowFromHour → 目標日是明天。回傳 { displayYmd, targetYmd, isTomorrow }。 */
export function decideTarget(now, cfg) {
  const tz = cfg.timezone;
  const display = new Date(now.getTime() + cfg.displayOffsetMinutes * 60e3);
  const p = zonedParts(display, tz);
  const isTomorrow = p.hh >= cfg.tomorrowFromHour;
  return { displayYmd: p.ymd, targetYmd: isTomorrow ? addDays(p.ymd, 1) : p.ymd, isTomorrow };
}

/** 取最接近目標時刻的點；先找 90 分鐘內的逐時點，沒有就放寬到 3 小時。 */
export function nearestPoint(hourly, targetMs) {
  let best = null;
  for (const r of hourly) {
    const d = Math.abs(r.t - targetMs);
    if (!best || d < best.d) best = { d, r };
  }
  if (!best || best.d > 3 * 3600e3) return null;
  return best.r;
}

export function buildView({ now, cfg, weather, holidays }) {
  const tz = cfg.timezone;
  const { displayYmd, targetYmd, isTomorrow } = decideTarget(now, cfg);
  const { y, m, d } = parseYmd(displayYmd);
  const dow = weekdayOf(displayYmd);
  const lunar = lunarInfo(displayYmd);

  // 1. 頁首
  const header = { left: `${y} · ${lunar.ganzhiYear}年 · ${MONTH_ZH[m]}月`, right: MONTH_EN[m] };

  // 2. 日期
  const jieqi = lunar.todayJieqi
    ? `今日${lunar.todayJieqi}`
    : `${lunar.currentJieqi} → ${lunar.nextJieqi} ${md(lunar.nextJieqiDate)}`;
  const nh = nextHoliday(holidays, displayYmd);
  let holidayLine = null;
  if (nh) {
    holidayLine = nh.days === 0
      ? { label: '今天是', name: nh.name, when: '' }
      : { label: '下一個假日', name: `${md(nh.ymd)} ${nh.name}`, when: nh.days === 1 ? '明天' : `${nh.days} 天後` };
  }
  const date = {
    day: String(d),
    md: md(displayYmd),
    weekdayZh: `星期${WD_ZH[dow]}`,
    weekdayEn: WD_EN[dow],
    lunar: `農曆${lunar.lunarDate} · ${jieqi}`,
    holiday: holidayLine,
  };

  // 3–6. 天氣
  const tdow = weekdayOf(targetYmd);
  const wx = {
    isTomorrow,
    title: isTomorrow ? `明天 ${md(targetYmd)}（${WD_ZH[tdow]}）` : '今天天氣',
    location: cfg.weather.locationName ? `${cfg.weather.city}${cfg.weather.locationName}` : '',
    issued: '',
    available: !!weather,
    temps: [],
    slots: [],
    tip: '',
  };

  if (weather) {
    const { forecast } = weather;
    const issued = hhmm(weather.issuedAt, tz);
    wx.issued = weather.stale ? `天氣資料為 ${issued} 版本` : `氣象署 ${issued} 發布`;

    wx.temps = cfg.timePoints.map((tp) => {
      const r = nearestPoint(forecast.hourly, zonedToDate(targetYmd, tp.time, tz).getTime());
      const at = zonedToDate(targetYmd, tp.time, tz).getTime();
      return { label: `${tp.label} ${tp.time}`, temp: r?.temp ?? null, feel: r?.feel ?? null, past: at < now.getTime() };
    });

    wx.slots = cfg.rainSlots.map((h) => {
      const start = zonedToDate(targetYmd, `${String(h).padStart(2, '0')}:00`, tz).getTime();
      const end = start + 3 * 3600e3;
      const s = forecast.slots.find((x) => x.start <= start && start < x.end);
      return {
        hour: h,
        time: `${String(h).padStart(2, '0')}–${String(h + 3).padStart(2, '0')}`,
        pop: s?.pop ?? null,
        weather: s?.weather ?? '',
        past: end <= now.getTime(),
      };
    });

    wx.tip = outfitTip(wx.temps.map((t) => t.temp), wx.slots, cfg.outfit);
  }

  // 7. 小月曆
  const first = weekdayOf(ymdString(y, m, 1));
  const cells = [];
  for (let i = 0; i < first; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth(y, m); day++) {
    const ymd = ymdString(y, m, day);
    const wd = weekdayOf(ymd);
    cells.push({
      day,
      today: day === d,
      holiday: isNamedHoliday(holidays, ymd),
      past: day < d,
      weekend: wd === 0 || wd === 6,
    });
  }
  while (cells.length % 7) cells.push(null);

  return {
    header,
    date,
    wx: {
      ...wx,
      temps: wx.temps.map((t) => ({ label: t.label, temp: deg(t.temp), feel: deg(t.feel), past: t.past })),
      slots: wx.slots.map((s) => ({ ...s, popText: Number.isFinite(s.pop) ? `${s.pop}%` : '—' })),
    },
    month: { weekdays: WD_ZH, cells },
  };
}
