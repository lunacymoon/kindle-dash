// A 版版面：只負責把 view 資料排成 HTML，不含資料邏輯。樣式在 style.css。

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const barFill = (pop) => (pop >= 60 ? '#111' : pop >= 30 ? '#777' : '#ccc');

export function renderLayout(v, { fontCss, styleCss }) {
  const { header, date, wx, month } = v;

  const weather = wx.available
    ? `
  <div class="temps">
    ${wx.temps.map((t) => `
    <div class="cell${t.past ? ' past' : ''}">
      <span class="label">${esc(t.label)}</span>
      <span class="temp serif">${esc(t.temp)}</span>
      <span class="feel">體感 ${esc(t.feel)}</span>
    </div>`).join('')}
  </div>

  <div class="rain">
    ${wx.slots.map((s) => {
      const has = Number.isFinite(s.pop);
      const bar = has ? `<div class="bar" style="height:${Math.max(s.pop, 4)}%;background:${barFill(s.pop)}"></div>` : '';
      return `
    <div class="slot${s.past ? ' past' : ''}">
      <span class="time">${esc(s.time)}</span>
      <div class="box">${bar}</div>
      <span class="pop${has && s.pop >= 50 ? ' strong' : ''}">${esc(s.popText)}</span>
      <span class="desc">${esc(s.weather || ' ')}</span>
    </div>`;
    }).join('')}
  </div>

  ${wx.tip ? `<div class="tip">${esc(wx.tip)}</div>` : ''}`
    : `<div class="wx-missing">天氣資料暫時無法取得</div>`;

  const cells = month.cells.map((c) => {
    if (!c) return '<div class="c"></div>';
    const cls = ['n', c.today && 'today', c.holiday && 'holiday', c.past && 'past', c.weekend && 'weekend'].filter(Boolean).join(' ');
    return `<div class="c"><span class="${cls}">${c.day}</span></div>`;
  }).join('');

  return `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
${fontCss.map((href) => `<link rel="stylesheet" href="${esc(href)}">`).join('\n')}
<link rel="stylesheet" href="${esc(styleCss)}">
</head>
<body>
<div class="page">
  <div class="header">
    <span class="left">${esc(header.left)}</span>
    <span class="right serif">${esc(header.right)}</span>
  </div>

  <div class="date">
    <h1 class="big serif">${esc(date.day)}</h1>
    <div class="side">
      <div class="wd">
        <span class="wd-zh serif">${esc(date.weekdayZh)}</span>
        <span class="wd-en muted">${esc(date.weekdayEn)}</span>
      </div>
      <span class="lunar">${esc(date.lunar)}</span>
      ${date.holiday ? `<span class="holiday muted">${esc(date.holiday.label)} <b>${esc(date.holiday.name)}</b>${date.holiday.when ? ` · ${esc(date.holiday.when)}` : ''}</span>` : ''}
    </div>
  </div>

  <div class="wx-head">
    <span class="title serif">${esc(wx.title)}<span class="loc">${esc(wx.location)}</span></span>
    <span class="issued">${esc(wx.issued)}</span>
  </div>
${weather}

  <div class="month">
    ${month.weekdays.map((w) => `<div class="wdh">${w}</div>`).join('')}
    ${cells}
  </div>
</div>
</body>
</html>`;
}
