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
 * 每個刷新時刻取「(now - 5h55m, now + 18h05m]」內的那一次，依時間排序。
 * Kindle 在兩次刷新之間按電源鍵時，會拿「最近一個已過的時刻」的圖，最多約 5h50m 前，
 * 所以剛過去 5h55m 內的時刻仍產當次（當天）的圖；下一個時刻最多 6h05m 後，也一定在範圍內。
 */
export function upcomingSlots(now, times, tz) {
  const today = zonedParts(now, tz).ymd;
  const lo = now.getTime() - 355 * 60e3, hi = lo + 24 * 3600e3;
  const out = [];
  for (const t of times) {
    for (const ymd of [addDays(today, -1), today, addDays(today, 1)]) {
      const at = zonedToDate(ymd, t, tz);
      if (at.getTime() > lo && at.getTime() <= hi) out.push({ label: t.replace(':', ''), at });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/**
 * (now - 6h, now + hours] 內所有刷新時刻，附日期標籤 MMDD-HHMM（Kindle 依當地日期找圖）。
 * 預產兩天份：GitHub 連續失敗一整天，Kindle 仍拿得到「那一天」的圖。
 */
export function datedSlots(now, times, tz, hours = 48) {
  const lo = now.getTime() - 6 * 3600e3, hi = now.getTime() + hours * 3600e3;
  const today = zonedParts(now, tz).ymd;
  const out = [];
  for (let d = -1; d <= Math.ceil(hours / 24) + 1; d++) {
    const ymd = addDays(today, d);
    for (const t of times) {
      const at = zonedToDate(ymd, t, tz);
      if (at.getTime() > lo && at.getTime() <= hi) {
        out.push({ label: t.replace(':', ''), dated: `${ymd.slice(5, 7)}${ymd.slice(8, 10)}-${t.replace(':', '')}`, at });
      }
    }
  }
  return out.sort((a, b) => a.at - b.at);
}
