#!/usr/bin/env node
// 產一張看板 PNG。
//
//   node src/cli.js [--now 2026-12-16T05:50] [--weather fixture.json] [--out out/dash.png] [--html out/dash.html]
//   node src/cli.js --slots [--out site/x/dash.png]
//
// --slots：天氣只抓一次，接著替接下來 24 小時內的每個 Kindle 刷新時刻（config.refreshTimes）
// 各產一張 dash-MMDD-HHMM.png（48 小時內，例如 dash-1219-1800.png），並複製出
// 舊版用的 dash-HHMM.png（24 小時內）與 dash.png（目前該顯示的那張）。
// 這樣排程晚跑或漏跑時，Kindle 照樣拿得到「為那個時刻做的圖」。
//
// 環境變數：CWA_API_KEY（氣象署授權碼，只放在 secret）
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { parseNow, upcomingSlots, datedSlots } from './time.js';
import { loadHolidays } from './calendar.js';
import { getWeather } from './weather.js';
import { buildView } from './view.js';
import { renderLayout } from '../template/layout.js';
import { renderPhone } from '../template/phone.js';
import { htmlToPng, fontCssUrls, styleCssUrl, launch } from './render.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const { values: args } = parseArgs({
  options: {
    now: { type: 'string' },
    weather: { type: 'string' },
    out: { type: 'string', default: 'out/dash.png' },
    html: { type: 'string' },
    config: { type: 'string', default: path.join(ROOT, 'config.json') },
    cache: { type: 'string', default: path.join(ROOT, 'cache') },
    'no-weather': { type: 'boolean', default: false },
    slots: { type: 'boolean', default: false },
  },
});

const cfg = JSON.parse(fs.readFileSync(args.config, 'utf8'));
const tz = cfg.timezone;
const now = parseNow(args.now, tz);
const started = Date.now();

const weather = args['no-weather']
  ? null
  : await getWeather({
    cfg: cfg.weather,
    tz,
    apiKey: process.env.CWA_API_KEY,
    fixturePath: args.weather,
    cacheDir: args.cache,
    now,
  });

const holidays = loadHolidays(path.join(ROOT, 'data'));

// iPhone 鎖定畫面版
async function renderPhoneOne(renderNow, out, browser) {
  const view = buildView({ now: renderNow, cfg, weather, holidays });
  const png = await htmlToPng(renderPhone(view, { fontCss: fontCssUrls() }), { ...cfg.phone, color: true, browser });
  fs.writeFileSync(out, png);
}

async function renderOne(renderNow, out, htmlOut, browser) {
  const view = buildView({ now: renderNow, cfg, weather, holidays });
  const html = renderLayout(view, { fontCss: fontCssUrls(), styleCss: styleCssUrl() });
  if (htmlOut) fs.writeFileSync(htmlOut, html);
  const png = await htmlToPng(html, { ...cfg.output, browser });
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, png);
  return {
    out,
    bytes: png.length,
    now: renderNow.toISOString(),
    title: view.wx.title,
    issued: view.wx.issued || null,
    weather: weather ? (weather.stale ? 'stale' : 'fresh') : 'missing',
    tip: view.wx.tip,
  };
}

if (!args.slots) {
  const r = await renderOne(now, args.out, args.html);
  console.log(JSON.stringify({ ...r, ms: Date.now() - started }));
} else {
  const dir = path.dirname(args.out);
  const offset = cfg.displayOffsetMinutes * 60e3;
  const results = [];
  const browser = await launch();
  // 1) 兩天內每個時刻各一張 dash-MMDD-HHMM.png（新版 Kindle 依日期抓）
  for (const s of datedSlots(now, cfg.refreshTimes, tz)) {
    // 以「刷新前 displayOffset 分鐘」當產圖時刻，和單張模式的語意一致
    const r = await renderOne(new Date(s.at.getTime() - offset), path.join(dir, `dash-${s.dated}.png`), undefined, browser);
    if (cfg.phone.times.some((t) => t.replace(':', '') === s.label)) {
      await renderPhoneOne(new Date(s.at.getTime() - offset), path.join(dir, `phone-${s.dated}.png`), browser);
    }
    results.push({ slot: s.dated, at: s.at.toISOString(), title: r.title, issued: r.issued, tip: r.tip });
  }
  await browser.close();
  // 2) 舊版 Kindle 用的 dash-HHMM.png：24 小時內的那一次，直接複製
  const plan = upcomingSlots(now, cfg.refreshTimes, tz);
  const datedOf = (s) => datedSlots(now, cfg.refreshTimes, tz).find((d) => d.at.getTime() === s.at.getTime()).dated;
  for (const s of plan) fs.copyFileSync(path.join(dir, `dash-${datedOf(s)}.png`), path.join(dir, `dash-${s.label}.png`));
  // iPhone 用的固定網址 phone-0600.png／phone-1800.png
  for (const s of plan) {
    const src = path.join(dir, `phone-${datedOf(s)}.png`);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dir, `phone-${s.label}.png`));
  }
  // dash.png（備用）= 目前該顯示的那張：最後一個「不晚於 20 分鐘後」的時刻
  const cur = plan.filter((s) => s.at.getTime() <= now.getTime() + 20 * 60e3).at(-1) || plan[0];
  fs.copyFileSync(path.join(dir, `dash-${datedOf(cur)}.png`), args.out);
  console.log(JSON.stringify({ ms: Date.now() - started, slots: results }, null, 1));
}
