// 穿搭提示：依序比對規則，最多組成兩句（衣著一句、雨具一句）。門檻來自 config.outfit。

const PERIOD = { 6: '早上', 9: '上午', 12: '中午', 15: '下午', 18: '傍晚', 21: '晚上' };

/**
 * @param {number[]} temps 三時段氣溫（null 會忽略）
 * @param {{hour:number, pop:number|null, weather:string, past?:boolean}[]} slots 目標日的 3 小時格
 * @param {object} th 門檻
 */
export function outfitTip(temps, slots, th) {
  const sentences = [];

  const t = temps.filter((x) => Number.isFinite(x));
  if (t.length) {
    const parts = [];
    const min = Math.min(...t), max = Math.max(...t);
    if (min <= th.heavyCoatMax) parts.push('穿厚外套');
    else if (min <= th.lightCoatMax) parts.push('帶件薄外套');
    if (max - min >= th.bigSwing) parts.push('早晚溫差大');
    if (parts.length) sentences.push(parts.join('，'));
  }

  const active = slots.filter((s) => !s.past && s.hour >= 6 && s.hour < th.umbrellaUntilHour && Number.isFinite(s.pop));
  const wet = active.filter((s) => s.pop >= th.umbrellaPop || /雷/.test(s.weather || ''));
  if (wet.length) {
    sentences.push(`記得帶傘，雨在${describeRange(wet.map((s) => s.hour))}`);
  } else if (active.some((s) => s.pop >= th.maybePop || /雨/.test(s.weather || ''))) {
    // 機率不高但氣象署天氣現象寫了「雨」（例如 20% 短暫雨）也提醒，寧可多帶
    sentences.push('可能有雨，帶把折傘');
  } else if (active.length) {
    sentences.push('不用帶傘');
  }

  return sentences.slice(0, 2).join(' · ');
}

/** [15,18] → "下午到傍晚 15–21 點"；不連續時取第一段，後面加「等時段」。 */
export function describeRange(hours) {
  const hs = [...new Set(hours)].sort((a, b) => a - b);
  let end = 0;
  while (end + 1 < hs.length && hs[end + 1] === hs[end] + 3) end++;
  const a = hs[0], b = hs[end];
  const name = a === b ? PERIOD[a] : `${PERIOD[a]}到${PERIOD[b]}`;
  const more = end < hs.length - 1 ? '等時段' : '';
  return `${name} ${pad(a)}–${pad(b + 3)} 點${more}`;
}

const pad = (h) => String(h).padStart(2, '0');
