#!/usr/bin/env node
// 產一張看板 PNG。
//
//   node src/cli.js [--now 2026-12-16T05:50] [--weather fixture.json] [--out out/dash.png] [--html out/dash.html]
//
// 環境變數：CWA_API_KEY（氣象署授權碼，只放在 secret）
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { parseNow } from './time.js';
import { loadHolidays } from './calendar.js';
import { getWeather } from './weather.js';
import { buildView } from './view.js';
import { renderLayout } from '../template/layout.js';
import { htmlToPng, fontCssUrls, styleCssUrl } from './render.js';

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
const view = buildView({ now, cfg, weather, holidays });
const html = renderLayout(view, { fontCss: fontCssUrls(), styleCss: styleCssUrl() });
if (args.html) fs.writeFileSync(args.html, html);

const png = await htmlToPng(html, cfg.output);
fs.mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true });
fs.writeFileSync(args.out, png);

console.log(JSON.stringify({
  out: args.out,
  bytes: png.length,
  ms: Date.now() - started,
  now: now.toISOString(),
  title: view.wx.title,
  issued: view.wx.issued || null,
  weather: weather ? (weather.stale ? 'stale' : 'fresh') : 'missing',
  tip: view.wx.tip,
}));
