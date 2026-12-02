/* 計時中「聚焦」互動（各裝置共用；版面由 styles/levels.css、focus.css 控制）：
   - 把暫停／結束等按鈕移出盤面（放在盤面正下方或兩側）
   - 頂端小字：「{狀態} · 已分享 x / N」
   - 下一位：桌次依座位順序跳到下一位尚未分享者，並在其卡片旁標「下一位」
   - 名單抽屜：手機直向點盤面下方的名單小字列、橫拿點「名單」按鈕即展開，不影響計時 */

import { createIcon } from './icons.js';
import { Store } from './store.js';

const PORTRAIT_PHONE = '(max-width: 700px) and (orientation: portrait)';

/** 依座位順序（1→12 循環）找 fromIdx 之後第一位有名字且尚未分享的人；找不到回傳 -1 */
export function findNextSeatIndex(group, fromIdx) {
  const seats = group?.seats || [];
  const n = seats.length;
  for (let k = 1; k <= n; k++) {
    const i = (((fromIdx + k) % n) + n) % n;
    if (i === fromIdx) continue;
    if (seats[i]?.name && !seats[i].done) return i;
  }
  return -1;
}

function makeBtn(id, cls, label) {
  const b = document.createElement('button');
  b.type = 'button';
  b.id = id;
  b.className = cls;
  if (label) b.setAttribute('aria-label', label);
  return b;
}

export function initFocusMode({ appEl, engine, announce }) {
  const controls = document.getElementById('dialControls');
  const endBtn = document.getElementById('endBtn');
  const nextCircleBtn = document.getElementById('nextCircleBtn');
  const stageCanvas = document.getElementById('stageCanvas');
  const seatList = document.getElementById('mobileSeatList');
  const hintEl = document.getElementById('dialHint');
  const progressEl = document.getElementById('progressSummary');
  if (!controls || !endBtn || !stageCanvas) return { render() {}, closeSheet() {} };

  // 按鈕位置：手機（直向／橫拿）移出盤面成為盤面的下一個兄弟元素；平板放回盤面內、緊接在數字之下
  const COMPACT_QUERY = '(max-width: 700px), (orientation: landscape) and (max-height: 520px)';
  const inPlateAnchor = document.getElementById('circleIdleStartBtn');
  const placeControls = () => {
    const compact = typeof window.matchMedia === 'function' && window.matchMedia(COMPACT_QUERY).matches;
    if (compact && controls.parentElement !== stageCanvas) stageCanvas.appendChild(controls);
    else if (!compact && inPlateAnchor && controls.previousElementSibling !== inPlateAnchor) inPlateAnchor.after(controls);
  };
  placeControls();
  if (typeof window.matchMedia === 'function') {
    const mql = window.matchMedia(COMPACT_QUERY);
    if (typeof mql.addEventListener === 'function') mql.addEventListener('change', placeControls);
    else if (typeof mql.addListener === 'function') mql.addListener(placeControls);
  }

  const listBtn = makeBtn('focusListBtn', 'btn-pill btn-dial-end', '開啟名單（不影響計時）');
  listBtn.append(createIcon('menu', { size: 16 }), document.createTextNode('名單'));
  const nextBtn = makeBtn('nextSeatBtn', 'btn-pill btn-dial-next');
  nextBtn.hidden = true;
  const nextLabel = document.createElement('span');
  nextLabel.className = 'next-seat-label';
  nextBtn.appendChild(nextLabel);
  const emptyEl = document.createElement('span');
  emptyEl.className = 'dial-next-empty';
  emptyEl.textContent = '全部分享完畢';
  emptyEl.hidden = true;
  controls.insertBefore(listBtn, nextCircleBtn || endBtn);
  controls.insertBefore(nextBtn, endBtn);
  controls.insertBefore(emptyEl, endBtn);

  // 頂端小字狀態列（計時中才顯示）
  const statusEl = document.createElement('span');
  statusEl.id = 'focusStatus';
  statusEl.className = 'focus-status';
  statusEl.setAttribute('aria-hidden', 'true');
  document.getElementById('headerGroupTrigger')?.after(statusEl);

  const backdrop = document.createElement('div');
  backdrop.className = 'focus-sheet-backdrop';
  backdrop.hidden = true;
  document.body.appendChild(backdrop);

  function setSheet(open) {
    if (open) appEl.dataset.sheet = 'open';
    else delete appEl.dataset.sheet;
    backdrop.hidden = !open;
    listBtn.setAttribute('aria-expanded', String(open));
  }

  const currentTableIdx = () => (engine.activeTargetKind() === 'table' ? engine.activeSlotIndex() : -1);
  const isPortraitPhone = () => typeof window.matchMedia === 'function' && window.matchMedia(PORTRAIT_PHONE).matches;

  listBtn.addEventListener('click', () => setSheet(appEl.dataset.sheet !== 'open'));
  backdrop.addEventListener('click', () => setSheet(false));

  // 手機直向計時中：盤面下方的名單小字列，點一下先展開完整名單抽屜（不直接換人）
  seatList?.addEventListener('click', (e) => {
    if (!engine.isActive() || appEl.dataset.sheet === 'open' || !isPortraitPhone()) return;
    e.preventDefault();
    e.stopPropagation();
    setSheet(true);
  }, true);
  ['mobileSeatList', 'mobileCircleGrid'].forEach((id) => {
    document.getElementById(id)?.addEventListener('click', (e) => {
      if (appEl.dataset.sheet === 'open' && e.target.closest('button')) setTimeout(() => setSheet(false), 60);
    });
  });

  nextBtn.addEventListener('click', () => {
    const g = Store.getActiveGroup();
    const nxt = findNextSeatIndex(g, currentTableIdx());
    if (nxt < 0) return;
    engine.toggleSeatOrStart(nxt);
    announce(`下一位：${g.seats[nxt].name}`);
  });

  function markNext(idx) {
    document.querySelectorAll('.is-next-seat').forEach((el) => el.classList.remove('is-next-seat'));
    if (idx < 0) return;
    document.querySelectorAll(`#mobileSeatList .member-card[data-index="${idx}"], button.ring-seat[data-index="${idx}"]`)
      .forEach((el) => el.classList.add('is-next-seat'));
  }

  function render() {
    const g = Store.getActiveGroup();
    const active = engine.isActive();
    if (!active) setSheet(false);
    statusEl.textContent = active ? `${hintEl?.textContent || ''} · ${progressEl?.textContent || ''}` : '';

    if (g.shareMode === 'circle' || !active) {
      nextBtn.hidden = true;
      emptyEl.hidden = true;
      markNext(-1);
      return;
    }
    const nxt = findNextSeatIndex(g, currentTableIdx());
    nextBtn.hidden = nxt < 0;
    emptyEl.hidden = nxt >= 0;
    markNext(nxt);
    if (nxt >= 0) {
      const label = `下一位 ${g.seats[nxt].name} ›`;
      if (nextLabel.textContent !== label) nextLabel.textContent = label;
      nextBtn.setAttribute('aria-label', `結束目前講者，開始下一位：${g.seats[nxt].name}`);
    }
  }

  return { render, closeSheet: () => setSheet(false) };
}
