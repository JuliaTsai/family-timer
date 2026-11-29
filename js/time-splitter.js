/* 分享時間雙向即時計算器（計時主畫面快捷列 ＋ 設定抽屜兩處共用同一份狀態）
   版型：總分享時間 [  ] 分  ÷ [−] 12 人 [＋] →  每人 [ ]分[ ]秒
   - 「最後輸入的那一邊」是主（實線綠框），另一邊是「自動算」（虛線、淡字）
   - 中間符號顯示計算方向：輸入總時間時「÷ … →」，輸入每人時間時「← … ×」
   - 調整人數時固定住主那一邊，重算另一邊 */

import { TOTAL_SEATS } from './codec.js';
import { clampDuration, Store } from './store.js';

const shared = { groupId: null, customCount: null, anchor: 'per', totalSec: null };
const instances = new Set();

export function formatSecHuman(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m === 0) return `${r} 秒`;
  if (r === 0) return `${m} 分`;
  return `${m} 分 ${String(r).padStart(2, '0')} 秒`;
}

export function getGroupDefaultCount(group) {
  if (!group) return TOTAL_SEATS;
  if (group.shareMode === 'circle') return Math.max(1, group.circle?.total || TOTAL_SEATS);
  const active = Store.activeSeats(group).length;
  return active > 0 ? active : Math.max(1, group.circle?.total || TOTAL_SEATS);
}

export function getGroupRemainingCount(group) {
  if (!group) return 0;
  if (group.shareMode === 'circle') {
    const total = group.circle?.total || TOTAL_SEATS;
    const done = group.circle?.done?.length || 0;
    return done > 0 && done < total ? total - done : 0;
  }
  const active = Store.activeSeats(group);
  const done = active.filter((s) => s.done).length;
  return done > 0 && done < active.length ? active.length - done : 0;
}

/** 總時長均分給 N 人（>=20 秒時向下取 5 秒整數，餘數作為換人緩衝） */
export function calcSplitDuration(totalMinutes, peopleCount) {
  const mins = Math.max(1, Math.min(240, Number(totalMinutes) || 15));
  const count = Math.max(1, Math.min(30, Math.round(Number(peopleCount) || TOTAL_SEATS)));
  const totalSec = Math.round(mins * 60);
  const rawSec = Math.floor(totalSec / count);
  const perPersonSec = clampDuration(rawSec >= 20 ? Math.floor(rawSec / 5) * 5 : Math.max(5, rawSec));
  const bufferSec = Math.max(0, totalSec - perPersonSec * count);
  return { totalMinutes: mins, totalSec, peopleCount: count, perPersonSec, bufferSec };
}

/** 解析總時間輸入：「15」「15.5」（分）或「13:45」（分:秒）→ 秒；無效回傳 null */
export function parseTotalInput(raw) {
  const s = String(raw || '').trim().replace('：', ':');
  if (!s) return null;
  const mm = s.match(/^(\d{1,3}):(\d{1,2})$/);
  const sec = mm ? Number(mm[1]) * 60 + Number(mm[2]) : Math.round(Number(s) * 60);
  return Number.isFinite(sec) && sec >= 60 && sec <= 240 * 60 ? sec : null;
}

/** 總秒數顯示於總時間輸入框：整分顯示「15」，否則「13:45」 */
export function formatTotalForInput(sec) {
  const s = Math.max(0, Math.round(sec));
  return s % 60 === 0 ? String(s / 60) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function syncSharedGroup(g) {
  if (g.id === shared.groupId) return;
  shared.groupId = g.id;
  shared.customCount = null;
  shared.anchor = 'per';
  shared.totalSec = null;
}

const currentCount = (g) => (shared.customCount !== null ? shared.customCount : getGroupDefaultCount(g));
const renderAllInstances = () => instances.forEach((inst) => inst.render());
const digits = (v) => String(v || '').replace(/\D/g, '');

/**
 * @param {object} opts
 * @param {HTMLElement} opts.container 掛載容器
 * @param {boolean} [opts.compact] 計時主畫面快捷列精簡版型
 * @param {() => boolean} opts.isLocked 計時進行中鎖定
 * @param {(sec:number) => void} opts.onApplyDuration 寫入每人秒數
 * @param {() => void} [opts.onEnter] 輸入框按 Enter 時的確認動作
 */
export function initTimeSplitter({ container, compact = false, isLocked, onApplyDuration, onEnter }) {
  if (!container) return { render() {}, setPerAnchor() {} };

  container.innerHTML = `
    <div class="splitter-input-row">
      <div class="splitter-side" data-side="total">
        <span class="splitter-box-label">總分享時間</span>
        <input type="text" class="splitter-min-input" inputmode="decimal" autocomplete="off" placeholder="分鐘" aria-label="全組總分享時間（分鐘）">
        <span class="splitter-unit splitter-total-unit">分</span>
        <span class="splitter-auto-tag" data-for="total">自動算</span>
      </div>
      <div class="splitter-flow">
        <span class="splitter-op splitter-op-left" aria-hidden="true">÷</span>
        <div class="splitter-people" role="group" aria-label="參與分配人數">
          <button type="button" class="splitter-mini-btn" data-pstep="-1" aria-label="減少 1 人">−</button>
          <span class="splitter-people-val">12 人</span>
          <button type="button" class="splitter-mini-btn" data-pstep="1" aria-label="增加 1 人">＋</button>
        </div>
        <span class="splitter-op splitter-op-right" aria-hidden="true">→</span>
        <button type="button" class="splitter-rem-btn" hidden></button>
      </div>
      <div class="splitter-side" data-side="per">
        <span class="splitter-box-label">每人</span>
        <input type="text" class="splitter-per-input" data-part="min" inputmode="numeric" maxlength="2" autocomplete="off" aria-label="每人分享分鐘">
        <span class="splitter-unit">分</span>
        <input type="text" class="splitter-per-input" data-part="sec" inputmode="numeric" maxlength="2" autocomplete="off" aria-label="每人分享秒數（上下鍵每次 5 秒）">
        <span class="splitter-unit">秒</span>
        <span class="splitter-auto-tag" data-for="per">自動算</span>
      </div>
    </div>
    <div class="splitter-summary"${compact ? ' data-compact="true"' : ''}></div>
  `;

  const totalInput = container.querySelector('.splitter-min-input');
  const totalUnit = container.querySelector('.splitter-total-unit');
  const minInput = container.querySelector('[data-part="min"]');
  const secInput = container.querySelector('[data-part="sec"]');
  const peopleValEl = container.querySelector('.splitter-people-val');
  const opLeft = container.querySelector('.splitter-op-left');
  const opRight = container.querySelector('.splitter-op-right');
  const remBtn = container.querySelector('.splitter-rem-btn');
  const summaryEl = container.querySelector('.splitter-summary');
  const sides = { total: container.querySelector('[data-side="total"]'), per: container.querySelector('[data-side="per"]') };

  function applyFromTotal() {
    const g = Store.getActiveGroup();
    syncSharedGroup(g);
    const res = calcSplitDuration(shared.totalSec / 60, currentCount(g));
    onApplyDuration(res.perPersonSec);
  }

  function applyFromPer() {
    const sec = (Number(digits(minInput.value)) || 0) * 60 + Math.min(59, Number(digits(secInput.value)) || 0);
    if (sec < 5) return;
    shared.anchor = 'per';
    shared.totalSec = null;
    onApplyDuration(clampDuration(sec));
  }

  totalInput.addEventListener('input', () => {
    if (isLocked()) return;
    const sec = parseTotalInput(totalInput.value);
    if (sec === null) return;
    shared.anchor = 'total';
    shared.totalSec = sec;
    applyFromTotal();
    renderAllInstances();
  });

  [minInput, secInput].forEach((inp) => {
    inp.addEventListener('input', () => {
      if (isLocked()) return;
      const clean = digits(inp.value).slice(0, 2);
      if (clean !== inp.value) inp.value = clean;
      applyFromPer();
      renderAllInstances();
    });
  });

  secInput.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    if (isLocked()) return;
    const g = Store.getActiveGroup();
    shared.anchor = 'per';
    shared.totalSec = null;
    onApplyDuration(clampDuration(g.duration + (e.key === 'ArrowUp' ? 5 : -5)));
    secInput.value = String(Store.getActiveGroup().duration % 60).padStart(2, '0');
    minInput.value = String(Math.floor(Store.getActiveGroup().duration / 60));
    renderAllInstances();
  });

  [totalInput, minInput, secInput].forEach((inp) => {
    inp.addEventListener('focus', () => inp.select());
    inp.addEventListener('blur', () => renderAllInstances());
    inp.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      inp.blur();
      if (onEnter) onEnter();
    });
  });

  function changeCount(nextCount) {
    const g = Store.getActiveGroup();
    syncSharedGroup(g);
    shared.customCount = Math.max(1, Math.min(30, nextCount));
    if (shared.anchor === 'total' && shared.totalSec) applyFromTotal();
    renderAllInstances();
  }

  container.addEventListener('click', (e) => {
    const pBtn = e.target.closest('button[data-pstep]');
    if (!pBtn || isLocked()) return;
    changeCount(currentCount(Store.getActiveGroup()) + Number(pBtn.dataset.pstep));
  });

  remBtn.addEventListener('click', () => {
    if (isLocked()) return;
    const rem = getGroupRemainingCount(Store.getActiveGroup());
    if (rem > 0) changeCount(rem);
  });

  function render() {
    const g = Store.getActiveGroup();
    syncSharedGroup(g);
    const locked = isLocked();
    const count = currentCount(g);
    const rem = getGroupRemainingCount(g);
    const isTotalAnchor = shared.anchor === 'total' && shared.totalSec !== null;
    const totalSec = isTotalAnchor ? shared.totalSec : g.duration * count;
    const bufferSec = isTotalAnchor ? Math.max(0, totalSec - g.duration * count) : 0;

    container.dataset.anchor = isTotalAnchor ? 'total' : 'per';
    sides.total.dataset.role = isTotalAnchor ? 'main' : 'auto';
    sides.per.dataset.role = isTotalAnchor ? 'auto' : 'main';
    opLeft.textContent = isTotalAnchor ? '÷' : '←';
    opRight.textContent = isTotalAnchor ? '→' : '×';
    peopleValEl.textContent = `${count} 人`;
    remBtn.hidden = !(rem > 0 && rem !== count);
    if (!remBtn.hidden) remBtn.textContent = `剩 ${rem} 人`;

    [totalInput, minInput, secInput].forEach((inp) => { inp.disabled = locked; });
    if (document.activeElement !== totalInput) {
      totalInput.value = formatTotalForInput(totalSec);
      totalUnit.textContent = totalSec % 60 === 0 ? '分' : '';
    }
    if (document.activeElement !== minInput && document.activeElement !== secInput) {
      minInput.value = String(Math.floor(g.duration / 60));
      secInput.value = String(g.duration % 60).padStart(2, '0');
    }

    if (isTotalAnchor) {
      const buf = bufferSec > 0 ? `，預留 ${formatSecHuman(bufferSec)}換人緩衝` : '';
      summaryEl.textContent = compact
        ? (bufferSec > 0 ? `預留 ${formatSecHuman(bufferSec)}緩衝` : '')
        : `${formatSecHuman(totalSec)} ÷ ${count} 人 ＝ 每人 ${formatSecHuman(g.duration)}${buf}`;
    } else {
      summaryEl.textContent = compact
        ? ''
        : `每人 ${formatSecHuman(g.duration)} × ${count} 人 ＝ 共 ${formatSecHuman(totalSec)}`;
    }
    summaryEl.hidden = !summaryEl.textContent;
  }

  const api = {
    render,
    /** 由外部（大步進器、快選鈕）改了每人時間時呼叫：主改為「每人」 */
    setPerAnchor() { shared.anchor = 'per'; shared.totalSec = null; renderAllInstances(); },
  };
  instances.add(api);
  return api;
}
