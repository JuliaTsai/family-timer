/* 手機橫拿「滿版專注模式」的互動：下一位（桌次依座位順序）、名單底部抽屜
   版面由 styles/focus.css 控制；直向與平板不顯示這些按鈕。 */

import { createIcon } from './icons.js';
import { Store } from './store.js';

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

export function initFocusMode({ appEl, engine, announce }) {
  const controls = document.getElementById('dialControls');
  const endBtn = document.getElementById('endBtn');
  const nextCircleBtn = document.getElementById('nextCircleBtn');
  if (!controls || !endBtn) return { render() {}, closeSheet() {} };

  const listBtn = document.createElement('button');
  listBtn.type = 'button';
  listBtn.id = 'focusListBtn';
  listBtn.className = 'btn-pill btn-dial-end';
  listBtn.setAttribute('aria-label', '開啟名單（不影響計時）');
  listBtn.append(createIcon('menu', { size: 16 }), document.createTextNode('名單'));

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.id = 'nextSeatBtn';
  nextBtn.className = 'btn-pill btn-dial-next';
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

  listBtn.addEventListener('click', () => setSheet(appEl.dataset.sheet !== 'open'));
  backdrop.addEventListener('click', () => setSheet(false));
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

  function render() {
    const g = Store.getActiveGroup();
    if (!engine.isActive()) setSheet(false);
    if (g.shareMode === 'circle') {
      nextBtn.hidden = true;
      emptyEl.hidden = true;
      return;
    }
    const nxt = findNextSeatIndex(g, currentTableIdx());
    nextBtn.hidden = nxt < 0;
    emptyEl.hidden = nxt >= 0;
    if (nxt >= 0) {
      nextLabel.textContent = `下一位：${g.seats[nxt].name} ›`;
      nextBtn.setAttribute('aria-label', `結束目前講者，開始下一位：${g.seats[nxt].name}`);
    }
  }

  return { render, closeSheet: () => setSheet(false) };
}
