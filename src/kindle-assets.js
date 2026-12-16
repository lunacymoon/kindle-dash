// 產生 Kindle 端用的提示小圖（eips 內建字型不支援中文，所以預先畫好）。
//   fail-0005.png …   「更新失敗 00:05」，疊在畫面最下方（y = 776，600×800 的最下方 24px）
//   fail.png          沒有對應時段時用
//   battery-low.png   「電量不足，請充電」，疊在畫面最上方（y = 8）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { htmlToPng, fontCssUrls, launch } from './render.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'kindle', 'kindledash', 'assets');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
const W = cfg.output.width, H = 24;

const banner = (text) => `<!doctype html><html><head><meta charset="utf-8">
${fontCssUrls().map((h) => `<link rel="stylesheet" href="${h}">`).join('')}
<style>html,body{margin:0;background:#fff}
.b{width:${W}px;height:${H}px;box-sizing:border-box;padding:0 42px;display:flex;align-items:center;justify-content:flex-end;
font:500 13px/1 'Noto Sans TC',sans-serif;color:#111}
.b span{background:#111;color:#fff;padding:4px 9px}</style></head>
<body><div class="b"><span>${text}</span></div></body></html>`;

fs.mkdirSync(OUT, { recursive: true });
const browser = await launch();
const jobs = [
  ['fail.png', '更新失敗'],
  ['battery-low.png', '電量不足，請充電'],
  ...['00:05', '06:00', '12:00', '18:00'].map((t) => [`fail-${t.replace(':', '')}.png`, `更新失敗 ${t}`]),
];
for (const [name, text] of jobs) {
  const png = await htmlToPng(banner(text), { width: W, height: H, browser });
  fs.writeFileSync(path.join(OUT, name), png);
  console.log(name, png.length);
}
await browser.close();
