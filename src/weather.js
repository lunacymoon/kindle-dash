// 中央氣象署鄉鎮預報（F-D0047-061 臺北市未來 3 天）：抓取、解析、快取。
//
// 回應結構（2024 年改版後的 JSON）大致為：
// records.Locations[0].Location[] → { LocationName, WeatherElement[] }
// WeatherElement → { ElementName, Time[] }
// Time → { DataTime } 或 { StartTime, EndTime }，加上 ElementValue[0] = { Temperature | ApparentTemperature | ProbabilityOfPrecipitation | Weather, ... }
// 解析時對大小寫和舊版欄位（locationName / weatherElement / time / elementValue）都放寬處理。
import fs from 'node:fs';
import path from 'node:path';
import { zonedParts, zonedToDate, addDays } from './time.js';

const ELEMENTS = ['溫度', '體感溫度', '3小時降雨機率', '天氣現象'];

const pick = (obj, ...keys) => {
  if (!obj || typeof obj !== 'object') return undefined;
  for (const k of keys) if (obj[k] !== undefined) return obj[k];
  const lower = Object.fromEntries(Object.entries(obj).map(([k, v]) => [k.toLowerCase(), v]));
  for (const k of keys) if (lower[k.toLowerCase()] !== undefined) return lower[k.toLowerCase()];
  return undefined;
};

export function buildUrl({ datasetId, locationName }, apiKey) {
  const u = new URL(`https://opendata.cwa.gov.tw/api/v1/rest/datastore/${datasetId}`);
  u.searchParams.set('Authorization', apiKey);
  u.searchParams.set('format', 'JSON');
  u.searchParams.set('LocationName', locationName);
  u.searchParams.set('ElementName', ELEMENTS.join(','));
  u.searchParams.set('sort', 'time');
  return u;
}

/** 把 API 原始回應轉成內部格式：{ location, hourly:[{t,temp,feel}], slots:[{start,end,pop,weather}] }。 */
export function parseForecast(raw, locationName) {
  const records = pick(raw, 'records');
  if (!records) throw new Error('回應缺少 records');
  const groups = pick(records, 'Locations', 'locations') ?? [records];
  let loc;
  for (const g of [].concat(groups)) {
    const list = [].concat(pick(g, 'Location', 'location') ?? []);
    loc = list.find((l) => pick(l, 'LocationName', 'locationName') === locationName);
    if (loc) break;
  }
  if (!loc) throw new Error(`回應中找不到地區 ${locationName}`);

  const elements = {};
  for (const el of [].concat(pick(loc, 'WeatherElement', 'weatherElement') ?? [])) {
    elements[pick(el, 'ElementName', 'elementName')] = [].concat(pick(el, 'Time', 'time') ?? []);
  }

  const numberOf = (time, ...keys) => {
    const v = [].concat(pick(time, 'ElementValue', 'elementValue') ?? [])[0];
    const n = Number(pick(v, ...keys) ?? pick(v, 'value'));
    return Number.isFinite(n) ? n : null;
  };
  const textOf = (time, ...keys) => {
    const v = [].concat(pick(time, 'ElementValue', 'elementValue') ?? [])[0];
    return String(pick(v, ...keys) ?? pick(v, 'value') ?? '').trim();
  };
  const startOf = (t) => new Date(pick(t, 'DataTime', 'dataTime', 'StartTime', 'startTime'));
  const endOf = (t) => {
    const e = pick(t, 'EndTime', 'endTime');
    return e ? new Date(e) : null;
  };

  // 溫度／體感：DataTime 點（逐 1 小時，較遠的時段可能是逐 3 小時）
  const byTime = new Map();
  for (const t of elements['溫度'] ?? []) {
    const k = startOf(t).getTime();
    byTime.set(k, { t: k, temp: numberOf(t, 'Temperature'), feel: null });
  }
  for (const t of elements['體感溫度'] ?? []) {
    const k = startOf(t).getTime();
    const row = byTime.get(k) ?? { t: k, temp: null, feel: null };
    row.feel = numberOf(t, 'ApparentTemperature');
    byTime.set(k, row);
  }
  const hourly = [...byTime.values()].filter((r) => Number.isFinite(r.t)).sort((a, b) => a.t - b.t);

  const weatherTimes = (elements['天氣現象'] ?? []).map((t) => ({
    start: startOf(t).getTime(),
    end: (endOf(t) ?? new Date(startOf(t).getTime() + 3 * 3600e3)).getTime(),
    weather: textOf(t, 'Weather'),
  }));
  const slots = (elements['3小時降雨機率'] ?? []).map((t) => {
    const start = startOf(t).getTime();
    const end = (endOf(t) ?? new Date(start + 3 * 3600e3)).getTime();
    const w = weatherTimes.find((x) => x.start <= start && start < x.end);
    return { start, end, pop: numberOf(t, 'ProbabilityOfPrecipitation'), weather: w?.weather ?? '' };
  }).sort((a, b) => a.start - b.start);

  if (!hourly.length && !slots.length) throw new Error('回應中沒有可用的預報資料');
  return { location: locationName, hourly, slots };
}

/** 從回應裡找發布時間；找不到就用抓取時刻往前推最近的固定發布時間。 */
export function issuedAt(raw, fetchedAt, cfg, tz) {
  const found = findIssueField(raw);
  if (found && !Number.isNaN(new Date(found).getTime())) return new Date(found);
  const p = zonedParts(fetchedAt, tz);
  const cand = [];
  for (const day of [addDays(p.ymd, -1), p.ymd]) {
    for (const t of cfg.issueTimes) cand.push(zonedToDate(day, t, tz));
  }
  return cand.filter((d) => d <= fetchedAt).sort((a, b) => b - a)[0];
}

function findIssueField(obj, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 4) return null;
  for (const [k, v] of Object.entries(obj)) {
    if (/^(issueTime|IssueTime|Update|update)$/.test(k) && typeof v === 'string') return v;
  }
  for (const v of Object.values(obj)) {
    if (Array.isArray(v)) {
      for (const item of v.slice(0, 2)) {
        const r = findIssueField(item, depth + 1);
        if (r) return r;
      }
    } else if (v && typeof v === 'object') {
      const r = findIssueField(v, depth + 1);
      if (r) return r;
    }
  }
  return null;
}

/**
 * 取得天氣：API 重試 N 次 → 失敗用快取 → 都沒有回傳 null。
 * 回傳 { forecast, issuedAt, stale }。
 */
export async function getWeather({ cfg, tz, apiKey, fixturePath, cacheDir, now, fetchImpl = fetch, log = console.error }) {
  const cacheFile = cacheDir ? path.join(cacheDir, 'weather-last.json') : null;

  const fromRaw = (raw, fetchedAt) => ({
    forecast: parseForecast(raw, cfg.locationName),
    issuedAt: issuedAt(raw, fetchedAt, cfg, tz),
  });

  if (fixturePath) {
    const raw = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
    return { ...fromRaw(raw, now), stale: false };
  }

  if (apiKey) {
    const url = buildUrl(cfg, apiKey);
    for (let i = 1; i <= (cfg.retries ?? 3); i++) {
      try {
        const res = await fetchImpl(url, { signal: AbortSignal.timeout(20000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw = await res.json();
        const result = fromRaw(raw, now); // 先確認能解析再寫快取
        if (cacheFile) {
          fs.mkdirSync(cacheDir, { recursive: true });
          fs.writeFileSync(cacheFile, JSON.stringify({ fetchedAt: now.toISOString(), raw }));
        }
        return { ...result, stale: false };
      } catch (err) {
        log(`天氣 API 第 ${i} 次失敗：${err.message}`);
        if (i < (cfg.retries ?? 3)) await new Promise((r) => setTimeout(r, 2000 * i));
      }
    }
  } else {
    log('沒有設定 CWA_API_KEY，改用快取');
  }

  if (cacheFile && fs.existsSync(cacheFile)) {
    try {
      const { fetchedAt, raw } = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
      return { ...fromRaw(raw, new Date(fetchedAt)), stale: true };
    } catch (err) {
      log(`快取無法使用：${err.message}`);
    }
  }
  return null;
}
