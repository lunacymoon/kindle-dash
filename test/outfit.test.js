import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { outfitTip, describeRange } from '../src/outfit.js';

const th = JSON.parse(fs.readFileSync(new URL('../config.json', import.meta.url))).outfit;

const slots = (pops, weather = []) =>
  [6, 9, 12, 15, 18, 21].map((hour, i) => ({ hour, pop: pops[i], weather: weather[i] ?? '多雲', past: false }));
const dry = slots([0, 0, 0, 0, 0, 0]);

test('規則 1：最低溫 ≤ 15° → 穿厚外套', () => {
  assert.equal(outfitTip([15, 18, 16], dry, th), '穿厚外套 · 不用帶傘');
});

test('規則 1：最低溫 16–20° → 帶件薄外套', () => {
  assert.equal(outfitTip([20, 22, 21], dry, th), '帶件薄外套 · 不用帶傘');
});

test('規則 1：最低溫 > 20° → 不提外套', () => {
  assert.equal(outfitTip([24, 28, 25], dry, th), '不用帶傘');
});

test('規則 2：溫差 ≥ 6° → 早晚溫差大', () => {
  assert.equal(outfitTip([22, 28, 24], dry, th), '早晚溫差大 · 不用帶傘');
  assert.equal(outfitTip([14, 21, 16], dry, th), '穿厚外套，早晚溫差大 · 不用帶傘');
  assert.equal(outfitTip([22, 27, 24], dry, th), '不用帶傘'); // 溫差 5
});

test('規則 3：降雨機率 ≥ 50% → 記得帶傘並標出時段', () => {
  assert.equal(outfitTip([22, 25, 23], slots([10, 10, 20, 30, 60, 40]), th), '記得帶傘，雨在傍晚 18–21 點');
});

test('規則 3：連續的雨格合併成一段', () => {
  assert.equal(outfitTip([22, 25, 23], slots([10, 10, 50, 70, 10, 10]), th), '記得帶傘，雨在中午到下午 12–18 點');
});

test('規則 3：天氣現象含「雷」即使機率低也帶傘', () => {
  const s = slots([20, 20, 20, 20, 20, 20], ['多雲', '多雲', '多雲', '午後雷陣雨', '多雲', '多雲']);
  assert.equal(outfitTip([25, 30, 27], s, th), '記得帶傘，雨在下午 15–18 點');
});

test('規則 3：只看 06–21 點，21–24 的雨不算', () => {
  assert.equal(outfitTip([22, 25, 23], slots([0, 0, 0, 0, 0, 90]), th), '不用帶傘');
});

test('規則 3：已經過去的時段不算', () => {
  const s = slots([80, 0, 0, 0, 0, 0]);
  s[0].past = true;
  assert.equal(outfitTip([22, 25, 23], s, th), '不用帶傘');
});

test('規則 4：降雨機率 30–49% → 帶把折傘', () => {
  assert.equal(outfitTip([22, 25, 23], slots([10, 30, 49, 20, 10, 10]), th), '可能有雨，帶把折傘');
});

test('規則 4b：機率低但天氣現象有「雨」→ 帶把折傘', () => {
  assert.equal(
    outfitTip([20, 27, 24], slots([20, 20, 20, 20, 20, 20], ['短暫雨', '陰', '多雲', '晴', '陰', '陰']), th),
    '帶件薄外套，早晚溫差大 · 可能有雨，帶把折傘',
  );
});

test('規則 5：都沒有 → 不用帶傘', () => {
  assert.equal(outfitTip([22, 25, 23], slots([0, 10, 29, 0, 0, 0]), th), '不用帶傘');
});

test('PRD 範例：帶件薄外套 · 傍晚下雨', () => {
  assert.equal(outfitTip([16, 21, 17], slots([10, 10, 20, 30, 60, 40]), th), '帶件薄外套 · 記得帶傘，雨在傍晚 18–21 點');
});

test('沒有降雨資料時不給雨具建議', () => {
  assert.equal(outfitTip([18, 20, 19], slots([null, null, null, null, null, null]), th), '帶件薄外套');
});

test('describeRange：不連續時取第一段並加「等時段」', () => {
  assert.equal(describeRange([6, 15, 18]), '早上 06–09 點等時段');
});
