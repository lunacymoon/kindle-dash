// 時間工具：所有日期計算固定在指定時區（預設 Asia/Taipei），不受執行環境時區影響。

const fmtCache = new Map();
function formatter(tz) {
  if (!fmtCache.has(tz)) {
    fmtCache.set(
      tz,
      new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        hourCycle: 'h23',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
        weekday: 'short',
      }),
    );
  }
  return fmtCache.get(tz);
}

const DOW = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** 某個瞬間在 tz 的牆上時間。 */
export function zonedParts(date, tz) {
  const p = {};
  for (const { type, value } of formatter(tz).formatToParts(date)) p[type] = value;
  const y = +p.year, m = +p.month, d = +p.day;
  return {
    y, m, d,
    hh: +p.hour, mm: +p.minute, ss: +p.second,
    dow: DOW[p.weekday],
    ymd: ymdString(y, m, d),
    minutes: +p.hour * 60 + +p.minute,
  };
}

export function ymdString(y, m, d) {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function parseYmd(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return { y, m, d };
}

export function addDays(ymd, n) {
  const { y, m, d } = parseYmd(ymd);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return ymdString(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

export function dayDiff(fromYmd, toYmd) {
  const a = parseYmd(fromYmd), b = parseYmd(toYmd);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86400000);
}

export function weekdayOf(ymd) {
  const { y, m, d } = parseYmd(ymd);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function daysInMonth(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** tz 的 ymd + "HH:MM" → Date（瞬間）。 */
export function zonedToDate(ymd, hhmm, tz) {
  const { y, m, d } = parseYmd(ymd);
  const [hh, mm] = hhmm.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  // 用該瞬間在 tz 的牆上時間差，回推時區位移（兩次以處理位移變化）
  let t = guess;
  for (let i = 0; i < 2; i++) {
    const p = zonedParts(new Date(t), tz);
    const wall = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm, p.ss);
    t += guess - wall;
  }
  return new Date(t);
}

export function hhmm(date, tz) {
  const p = zonedParts(date, tz);
  return `${String(p.hh).padStart(2, '0')}:${String(p.mm).padStart(2, '0')}`;
}

/** 解析 "--now" 參數：ISO 字串；沒有時區就視為 tz 的牆上時間。 */
export function parseNow(str, tz) {
  if (!str) return new Date();
  if (/[zZ]|[+-]\d\d:?\d\d$/.test(str)) return new Date(str);
  const m = str.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
  if (!m) throw new Error(`無法解析 --now：${str}`);
  return zonedToDate(m[1], m[2], tz);
}

/**
 * 每個刷新時刻取「(now - 3h, now + 21h]」內的那一次，依時間排序。
 * 剛過去 3 小時內的時刻仍產當次的圖，讓晚醒或重試的 Kindle 拿到對的日期。
 */
export function upcomingSlots(now, times, tz) {
  const today = zonedParts(now, tz).ymd;
  const lo = now.getTime() - 3 * 3600e3, hi = now.getTime() + 21 * 3600e3;
  const out = [];
  for (const t of times) {
    for (const ymd of [addDays(today, -1), today, addDays(today, 1)]) {
      const at = zonedToDate(ymd, t, tz);
      if (at.getTime() > lo && at.getTime() <= hi) out.push({ label: t.replace(':', ''), at });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}
