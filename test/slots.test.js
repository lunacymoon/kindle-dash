import { test } from 'node:test';
import assert from 'node:assert/strict';
import { upcomingSlots, datedSlots, zonedToDate } from '../src/time.js';

const TZ = 'Asia/Taipei';
const TIMES = ['00:05', '06:00', '12:00', '18:00'];
const at = (ymd, hm) => zonedToDate(ymd, hm, TZ).toISOString();
const plan = (ymd, hm) => upcomingSlots(zonedToDate(ymd, hm, TZ), TIMES, TZ).map((s) => `${s.label}@${s.at.toISOString()}`);

test('準時跑（17:50）：今天 12:00、18:00，再到明天 06:00', () => {
  assert.deepEqual(plan('2026-12-17', '17:50'), [
    `1200@${at('2026-12-17', '12:00')}`,
    `1800@${at('2026-12-17', '18:00')}`,
    `0005@${at('2026-12-18', '00:05')}`,
    `0600@${at('2026-12-18', '06:00')}`,
  ]);
});

test('晚 37 分鐘跑（18:37）：剛過的 18:00 仍產今天的圖', () => {
  assert.equal(plan('2026-12-17', '18:37')[0], `1800@${at('2026-12-17', '18:00')}`);
});

test('兩次刷新之間（09:25）：06:00 仍是今天的，按電源鍵重刷才拿得到對的日期', () => {
  assert.equal(plan('2026-12-19', '09:25')[0], `0600@${at('2026-12-19', '06:00')}`);
});

test('過了 6 小時（2026-12-18 00:00）：18:00 改產隔天的', () => {
  const p = plan('2026-12-18', '00:00');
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

test('日期檔名：兩天內約 8 張，跨年標成 0101', () => {
  const d = datedSlots(zonedToDate('2026-12-31', '23:17', TZ), TIMES, TZ).map((x) => x.dated);
  assert.deepEqual(d, ['1231-1800', '0101-0005', '0101-0600', '0101-1200', '0101-1800', '0102-0005', '0102-0600', '0102-1200', '0102-1800']);
});

test('日期檔名涵蓋舊版 24 小時檔名的每一張', () => {
  for (let h = 0; h < 24; h++) {
    const now = zonedToDate('2026-12-19', `${String(h).padStart(2, '0')}:17`, TZ);
    const ats = new Set(datedSlots(now, TIMES, TZ).map((x) => x.at.getTime()));
    for (const s of upcomingSlots(now, TIMES, TZ)) assert.ok(ats.has(s.at.getTime()));
  }
});
