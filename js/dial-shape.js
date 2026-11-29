/* 倒數盤外框路徑自動貼合：依盤面實際寬高重算 SVG 圓角矩形路徑（圓角＝短邊 25%）
   - 方形盤（平板 480×480、手機直式）與原本固定路徑完全相同
   - 手機橫擺計時中盤面拉成長方形時，圓角維持正圓、描邊粗細不變形 */

const INSET = 1.5;

function roundedRectPath(w, h) {
  const r = Math.min(w, h) * 0.25;
  const a = Math.max(0, r - INSET);
  const arc = (x, y) => `A${a} ${a} 0 0 1 ${x} ${y}`;
  return [
    `M${w / 2} ${INSET}`, `H${w - r}`, arc(w - INSET, r),
    `V${h - r}`, arc(w - r, h - INSET),
    `H${r}`, arc(INSET, h - r),
    `V${r}`, arc(r, INSET), 'Z',
  ].join(' ');
}

export function initDialShape(plate) {
  const svg = plate?.querySelector('.dial-svg');
  if (!svg) return;
  const paths = svg.querySelectorAll('path');
  let lastKey = '';

  const fit = () => {
    const w = Math.round(plate.clientWidth);
    const h = Math.round(plate.clientHeight);
    if (!w || !h) return;
    const key = `${w}x${h}`;
    if (key === lastKey) return;
    lastKey = key;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const d = roundedRectPath(w, h);
    paths.forEach((p) => p.setAttribute('d', d));
    plate.style.setProperty('--dial-r', `${Math.round(Math.min(w, h) * 0.25)}px`);
  };

  if (typeof ResizeObserver === 'function') new ResizeObserver(fit).observe(plate);
  window.addEventListener('resize', () => requestAnimationFrame(fit));
  fit();
}
