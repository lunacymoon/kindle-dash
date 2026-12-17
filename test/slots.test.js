import { test } from 'node:test';
import assert from 'node:assert/strict';
import { upcomingSlots, zonedToDate } from '../src/time.js';

const TZ = 'Asia/Taipei';
const TIMES = ['00:05', '06:00', '12:00', '18:00'];
const at = (ymd, hm) => zonedToDate(ymd, hm, TZ).toISOString();
const plan = (ymd, hm) => upcomingSlots(zonedToDate(ymd, hm, TZ), TIMES, TZ).map((s) => `${s.label}@${s.at.toISOString()}`);

test('準時跑（17:50）：先 18:00 今天，再到明天 12:00', () => {
  assert.deepEqual(plan('2026-12-17', '17:50'), [
    `1800@${at('2026-12-17', '18:00')}`,
    `0005@${at('2026-12-18', '00:05')}`,
    `0600@${at('2026-12-18', '06:00')}`,
    `1200@${at('2026-12-18', '12:00')}`,
  ]);
});

test('晚 37 分鐘跑（18:37）：剛過的 18:00 仍產今天的圖', () => {
  assert.equal(plan('2026-12-17', '18:37')[0], `1800@${at('2026-12-17', '18:00')}`);
});

test('過了 3 小時（21:30）：18:00 改產明天的', () => {
  const p = plan('2026-12-17', '21:30');
  assert.equal(p.length, 4);
  assert.equal(p.at(-1), `1800@${at('2026-12-18', '18:00')}`);
});

test('跨日（23:55）：00:05 是隔天', () => {
  assert.equal(plan('2026-12-31', '23:55')[0], `0005@${at('2027-01-01', '00:05')}`);
});

test('每個時刻剛好出現一次', () => {
  for (let h = 0; h < 24; h++) {
    const p = plan('2026-12-17', `${String(h).padStart(2, '0')}:17`);
    assert.deepEqual([...new Set(p.map((x) => x.split('@')[0]))].sort(), ['0005', '0600', '1200', '1800']);
  }
});
