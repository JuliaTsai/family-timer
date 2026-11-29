/* 全組總時間單框即時均分器（可多處掛載：計時主畫面快捷列 ＋ 設定抽屜，兩處共用同一份狀態）
   輸入任意總分鐘數 ➔ 立刻除以人數設為「？ : ？？」，可再用步進器微調每人時間，即時反算預留緩衝。 */

import { TOTAL_SEATS } from './codec.js';
import { clampDuration, Store } from './store.js';

const shared = { groupId: null, customCount: null, targetTotalMin: null };
const instances = new Set();

export function formatSecHuman(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m === 0) return `${r} 秒`;
  if (r === 0) return `${m} 分`;
  return `${m} 分 ${String(r).padStart(2, '0')} 秒`;
}

export function formatClock(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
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

/** 計算全組總分鐘均分給 N 人之結果（>=20 秒時向下取 5 秒整數，餘數自動作為換人交接緩衝） */
export function calcSplitDuration(totalMinutes, peopleCount) {
  const mins = Math.max(1, Math.min(240, Number(totalMinutes) || 15));
  const count = Math.max(1, Math.min(30, Math.round(Number(peopleCount) || TOTAL_SEATS)));
  const totalSec = Math.round(mins * 60);
  const rawSec = Math.floor(totalSec / count);
  const perPersonSec = clampDuration(rawSec >= 20 ? Math.floor(rawSec / 5) * 5 : Math.max(5, rawSec));
  const bufferSec = Math.max(0, totalSec - perPersonSec * count);
  return { totalMinutes: mins, totalSec, peopleCount: count, perPersonSec, bufferSec };
}

function syncSharedGroup(g) {
  if (g.id !== shared.groupId) {
    shared.groupId = g.id;
    shared.customCount = null;
    shared.targetTotalMin = null;
  }
}

function currentCount(g) {
  return shared.customCount !== null ? shared.customCount : getGroupDefaultCount(g);
}

function renderAllInstances() {
  instances.forEach((inst) => inst.render());
}

/**
 * @param {object} opts
 * @param {HTMLElement} opts.container 掛載容器
 * @param {boolean} [opts.compact] 計時主畫面快捷列精簡版型（結果以「＝ 每人 1:15」行內顯示）
 * @param {() => boolean} opts.isLocked 計時進行中鎖定
 * @param {(sec:number, res:object) => void} opts.onApplyDuration 套用每人秒數
 * @param {() => void} [opts.onEnter] 輸入框按 Enter 時的確認動作
 */
export function initTimeSplitter({ container, compact = false, isLocked, onApplyDuration, onEnter }) {
  const noop = { render() {}, clearTotalTarget() {} };
  if (!container) return noop;

  container.innerHTML = `
    <div class="splitter-input-row">
      <span class="splitter-box-label">總分享時間</span>
      <div class="splitter-main-field">
        <input type="number" class="splitter-min-input" min="1" max="240" step="any" inputmode="decimal" placeholder="輸入分鐘" aria-label="輸入全組總分享分鐘數">
        <span class="splitter-unit">分</span>
      </div>
      <span class="splitter-div-sign" aria-hidden="true">÷</span>
      <div class="splitter-people" role="group" aria-label="參與分配人數">
        <button type="button" class="splitter-mini-btn" data-pstep="-1" aria-label="減少 1 人">−</button>
        <span class="splitter-people-val">12 人</span>
        <button type="button" class="splitter-mini-btn" data-pstep="1" aria-label="增加 1 人">＋</button>
      </div>
      <button type="button" class="splitter-rem-btn" hidden></button>
      ${compact ? '<span class="splitter-result" aria-live="polite"></span>' : ''}
    </div>
    ${compact ? '' : '<div class="splitter-summary"></div>'}
  `;

  const totalInput = container.querySelector('.splitter-min-input');
  const peopleValEl = container.querySelector('.splitter-people-val');
  const remBtn = container.querySelector('.splitter-rem-btn');
  const summaryEl = container.querySelector('.splitter-summary');
  const resultEl = container.querySelector('.splitter-result');

  function runSplit(mins) {
    if (isLocked()) return;
    const g = Store.getActiveGroup();
    syncSharedGroup(g);
    const res = calcSplitDuration(mins, currentCount(g));
    shared.targetTotalMin = res.totalMinutes;
    onApplyDuration(res.perPersonSec, res);
    renderAllInstances();
  }

  totalInput.addEventListener('focus', () => totalInput.select());
  totalInput.addEventListener('input', () => {
    const raw = totalInput.value.trim();
    if (!raw) {
      shared.targetTotalMin = null;
      renderAllInstances();
      return;
    }
    const val = Number(raw);
    if (Number.isFinite(val) && val > 0 && val <= 240) runSplit(val);
  });
  totalInput.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    totalInput.blur();
    if (onEnter) onEnter();
  });

  container.addEventListener('click', (e) => {
    const pBtn = e.target.closest('button[data-pstep]');
    if (!pBtn || isLocked()) return;
    const g = Store.getActiveGroup();
    syncSharedGroup(g);
    shared.customCount = Math.max(1, Math.min(30, currentCount(g) + Number(pBtn.dataset.pstep)));
    if (shared.targetTotalMin !== null) runSplit(shared.targetTotalMin);
    else renderAllInstances();
  });

  remBtn.addEventListener('click', () => {
    if (isLocked()) return;
    const g = Store.getActiveGroup();
    const rem = getGroupRemainingCount(g);
    if (rem <= 0) return;
    syncSharedGroup(g);
    shared.customCount = rem;
    if (shared.targetTotalMin !== null) runSplit(shared.targetTotalMin);
    else renderAllInstances();
  });

  function render() {
    const g = Store.getActiveGroup();
    syncSharedGroup(g);
    const locked = isLocked();
    const count = currentCount(g);
    const rem = getGroupRemainingCount(g);
    const target = shared.targetTotalMin;

    peopleValEl.textContent = `${count} 人`;
    remBtn.hidden = !(rem > 0 && rem !== count);
    if (!remBtn.hidden) remBtn.textContent = `剩 ${rem} 人`;
    totalInput.disabled = locked;
    if (document.activeElement !== totalInput) totalInput.value = target !== null ? String(target) : '';

    const usedSec = g.duration * count;
    const diffSec = target !== null ? Math.round(target * 60) - usedSec : 0;
    const over = target !== null && diffSec < 0;

    if (resultEl) {
      resultEl.textContent = `＝ 每人 ${formatClock(g.duration)}`;
      resultEl.dataset.over = String(over);
      resultEl.title = target !== null
        ? (diffSec > 0 ? `預留 ${formatSecHuman(diffSec)}緩衝` : over ? `超出總時間 ${formatSecHuman(-diffSec)}` : '剛好用滿')
        : `目前合計 ${formatSecHuman(usedSec)}`;
    }
    if (summaryEl) {
      if (target !== null) {
        const tail = diffSec > 0 ? `（預留 ${formatSecHuman(diffSec)}緩衝）` : over ? `（超出總時間 ${formatSecHuman(-diffSec)}）` : '（剛好用滿）';
        summaryEl.textContent = `${target} 分鐘 ÷ ${count} 人 ➔ 每人 ${formatSecHuman(g.duration)} ${tail}`;
      } else {
        summaryEl.textContent = `輸入總分鐘即自動除以 ${count} 人（目前合計 ${formatSecHuman(usedSec)}）`;
      }
      summaryEl.dataset.over = String(over);
    }
  }

  const api = {
    render,
    clearTotalTarget() { shared.targetTotalMin = null; renderAllInstances(); },
  };
  instances.add(api);
  return api;
}
