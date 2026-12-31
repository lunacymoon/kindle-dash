import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderPhone } from '../template/phone.js';

const view = (wx) => ({
  date: { md: '1/2', weekdayZh: '星期六', holiday: null },
  wx: { title: '明天 1/3（日）', location: '臺北市大安區', issued: '', available: true, temps: [], slots: [], tip: '', ...wx },
});

test('手機版標題帶日期：今天／明天', () => {
  assert.match(renderPhone(view({ isTomorrow: false }), { fontCss: [] }), /今天 1\/2（六）/);
  assert.match(renderPhone(view({ isTomorrow: true }), { fontCss: [] }), /明天 1\/3（日）/);
});

test('手機版沒有天氣資料時顯示說明', () => {
  assert.match(renderPhone(view({ available: false }), { fontCss: [] }), /天氣資料暫時無法取得/);
});
