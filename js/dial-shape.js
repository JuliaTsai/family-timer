/* 倒數盤外框路徑自動貼合：ResizeObserver 讀取盤面實際寬高，重算 SVG viewBox 與圓角矩形路徑
   （起點在上緣中央、順時針，pathLength=100 不變，既有 stroke-dasharray 進度邏輯照常運作）
   - 圓角：盤面 CSS 圓角為 px 時直接採用（橫拿滿版 24px、平板 120px）；為百分比時沿用短邊 25%
   - 方形盤（平板 480×480、手機直式）產生的路徑與原本固定路徑完全相同 */

const INSET = 1.5;

function roundedRectPath(w, h, r) {
  const a = Math.max(0, r - INSET);
  const arc = (x, y) => `A${a} ${a} 0 0 1 ${x} ${y}`;
  return [
    `M${w / 2} ${INSET}`, `H${w - r}`, arc(w - INSET, r),
    `V${h - r}`, arc(w - r, h - INSET),
    `H${r}`, arc(INSET, h - r),
    `V${r}`, arc(r, INSET), 'Z',
  ].join(' ');
}

function cornerRadius(plate, w, h) {
  const raw = getComputedStyle(plate).borderTopLeftRadius || '';
  if (/px$/.test(raw) && !raw.includes('%')) {
    const px = parseFloat(raw);
    if (Number.isFinite(px) && px > 0) return Math.min(px, Math.min(w, h) / 2);
  }
  return Math.min(w, h) * 0.25;
}

export function initDialShape(plate) {
  const svg = plate?.querySelector('.dial-svg');
  if (!svg) return () => {};
  const paths = svg.querySelectorAll('.dial-track, .dial-progress');
  let lastKey = '';

  const fit = () => {
    const w = Math.round(plate.clientWidth);
    const h = Math.round(plate.clientHeight);
    if (!w || !h) return;
    const r = Math.round(cornerRadius(plate, w, h) * 10) / 10;
    const key = `${w}x${h}x${r}`;
    if (key === lastKey) return;
    lastKey = key;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const d = roundedRectPath(w, h, r);
    paths.forEach((p) => p.setAttribute('d', d));
  };

  if (typeof ResizeObserver === 'function') new ResizeObserver(fit).observe(plate);
  window.addEventListener('resize', () => requestAnimationFrame(fit));
  fit();
  return fit;
}
