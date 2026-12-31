// HTML → 8-bit 灰階 PNG。用無頭 Chromium 截圖，sharp 轉灰階並壓縮。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** 本地打包的字型 CSS（@fontsource，OFL 授權），不從網路載入。 */
export function fontCssUrls() {
  const files = [
    '@fontsource/noto-sans-tc/400.css',
    '@fontsource/noto-sans-tc/500.css',
    '@fontsource/noto-sans-tc/700.css',
    '@fontsource/noto-serif-tc/400.css',
    '@fontsource/noto-serif-tc/700.css',
    '@fontsource/noto-serif-tc/900.css',
  ];
  return files.map((f) => pathToFileURL(path.join(ROOT, 'node_modules', f)).href);
}

export function styleCssUrl() {
  return pathToFileURL(path.join(ROOT, 'template', 'style.css')).href;
}

async function launch() {
  // CI 上可用 CHROMIUM_PATH 指到系統 Chrome；本機用 playwright 下載的 headless shell
  const executablePath = process.env.CHROMIUM_PATH || undefined;
  return chromium.launch({ executablePath, args: ['--font-render-hinting=none', '--disable-lcd-text'] });
}

/** 渲染一段 HTML 成灰階 PNG buffer。 */
export async function htmlToPng(html, { width, height, scale = 1, color = false, browser: shared } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kdash-'));
  const file = path.join(tmp, 'page.html');
  fs.writeFileSync(file, html);
  const browser = shared ?? (await launch());
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
    await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
    await page.evaluate(async () => { await document.fonts.ready; });
    const shot = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width, height } });
    await page.close();
    if (color) return shot;
    return sharp(shot)
      .grayscale()
      .toColourspace('b-w')
      .png({ compressionLevel: 9, adaptiveFiltering: true })
      .toBuffer();
  } finally {
    if (!shared) await browser.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

export { launch };
