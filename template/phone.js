// iPhone 鎖定畫面版：393 × 852 pt（輸出 3 倍 = 1179 × 2556）。
// 上方留給系統時鐘，下方留給手電筒／相機按鈕。
// iOS 設桌布時實測會放大約 14%（可能置中或靠左），所以四邊多留白，放大後仍不會被切掉。
import { esc } from './layout.js';

const css = `
html, body { margin: 0; background: #14181f; }
* { box-sizing: border-box; }
.page { width: 393px; height: 852px; padding: 300px 52px 156px; display: flex; flex-direction: column; justify-content: space-between;
  background: #14181f; color: #fff; font-family: 'Noto Sans TC', sans-serif; line-height: 1.35; }
.serif { font-family: 'Noto Serif TC', serif; }
.head { display: flex; justify-content: space-between; align-items: baseline; }
.title { font-size: 21px; font-weight: 700; white-space: nowrap; }
.issued, .sub { font-size: 12px; color: #a9b2bf; }
.issued { white-space: nowrap; }
.sub { margin-top: 2px; }
.tip { font-size: 20px; font-weight: 700; line-height: 1.4; }
.tip span { display: inline-block; } /* 只在逗號後換行，不拆開詞 */
.temps { display: grid; grid-template-columns: repeat(3, 1fr); }
.temps .label, .temps .feel { font-size: 13px; color: #a9b2bf; }
.temps .temp { font-size: 46px; font-weight: 700; line-height: 1.15; letter-spacing: -0.03em; }
.rain { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); column-gap: 6px; text-align: center; }
.rain .box { height: 44px; border-radius: 5px; background: #29303b; display: flex; align-items: flex-end; overflow: hidden; margin: 4px 0; }
.rain .bar { width: 100%; background: #5fa8ff; }
.rain .time, .rain .desc { font-size: 11px; color: #a9b2bf; white-space: nowrap; }
.rain .pop { font-size: 15px; } .rain .strong { font-weight: 700; color: #8fc3ff; }
.past { opacity: 0.4; }
.missing { font-size: 20px; }
`;

export function renderPhone(v, { fontCss }) {
  const { date, wx } = v;
  const title = wx.isTomorrow ? wx.title : `今天 ${date.md}（${date.weekdayZh.slice(-1)}）`;
  const h = date.holiday;
  const body = wx.available ? `
  <div class="tip">${wx.tip.split(' · ').map((s) => `<div>${s.split(/(?<=，)/).map((c) => `<span>${esc(c)}</span>`).join('')}</div>`).join('')}</div>
  <div class="temps">${wx.temps.map((t) => `
    <div class="${t.past ? 'past' : ''}"><div class="label">${esc(t.label)}</div><div class="temp serif">${esc(t.temp)}</div><div class="feel">體感 ${esc(t.feel)}</div></div>`).join('')}
  </div>
  <div class="rain">${wx.slots.map((s) => `
    <div class="${s.past ? 'past' : ''}"><div class="time">${esc(s.time)}</div>
      <div class="box"><div class="bar" style="height:${Number.isFinite(s.pop) ? s.pop : 0}%"></div></div>
      <div class="pop${s.pop >= 50 ? ' strong' : ''}">${esc(s.popText)}</div><div class="desc">${esc(s.weather.slice(0, 4))}</div></div>`).join('')}
  </div>` : '<div class="missing">天氣資料暫時無法取得</div>';
  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8">
${fontCss.map((href) => `<link rel="stylesheet" href="${esc(href)}">`).join('\n')}
<style>${css}</style></head><body><div class="page">
  <div><div class="head"><span class="title serif">${esc(title)}</span><span class="issued">${esc(wx.issued)}</span></div>
  <div class="sub">${esc(wx.location)}${h ? ` · ${esc(h.label)} ${esc(h.name)}` : ''}</div></div>
  ${body}
</div></body></html>`;
}
