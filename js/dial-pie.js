/* 倒數盤「大面積扇形」進度（計時中第一層視覺）：
   在 .dial-svg 最底層畫一個以盤面中心、自 12 點鐘方向順時針的扇形，面積＝剩餘時間比例；
   超時時整片填滿（顏色由 CSS 依 data-mode 切換）。盤面圓角外的部分由 .dial-plate overflow 裁切。 */

const SVG_NS = 'http://www.w3.org/2000/svg';

function sectorPath(w, h, fraction) {
  const cx = w / 2;
  const cy = h / 2;
  if (fraction >= 0.9995) return `M0 0 H${w} V${h} H0 Z`;
  if (fraction <= 0.0005) return '';
  const r = Math.hypot(w, h) / 2 + 2;
  const ang = fraction * Math.PI * 2;
  const x = cx + r * Math.sin(ang);
  const y = cy - r * Math.cos(ang);
  const large = fraction > 0.5 ? 1 : 0;
  return `M${cx} ${cy} L${cx} ${cy - r} A${r} ${r} 0 ${large} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`;
}

export function initDialPie(plate) {
  const svg = plate?.querySelector('.dial-svg');
  if (!svg) return () => {};
  const pie = document.createElementNS(SVG_NS, 'path');
  pie.setAttribute('class', 'dial-pie');
  svg.insertBefore(pie, svg.firstChild);
  let lastD = null;

  /** @param {{mode:string, pct:number}} clock engine.computeClock() 結果（ok/warn 的 pct＝剩餘百分比） */
  return function updatePie(clock) {
    const w = Math.round(plate.clientWidth);
    const h = Math.round(plate.clientHeight);
    if (!w || !h || !clock) return;
    const fraction = clock.mode === 'idle' ? 0 : clock.mode === 'over' ? 1 : Math.max(0, Math.min(1, clock.pct / 100));
    const d = sectorPath(w, h, fraction);
    if (d === lastD) return;
    lastD = d;
    if (d) pie.setAttribute('d', d);
    else pie.removeAttribute('d');
  };
}
