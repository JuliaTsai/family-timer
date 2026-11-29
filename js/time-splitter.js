/* 全組總時間快捷均分器：
   支援一鍵點選常用總分鐘（10/15/20/25/30/40 分）或自由輸入／加減任意總分鐘，
   自動依「本組人數／剩餘未分享人數／臨時微調人數」算出每人分享秒數並即時套用。 */

import { TOTAL_SEATS } from './codec.js';
import { clampDuration, Store } from './store.js';

const TOTAL_PRESETS_MIN = [10, 15, 20, 25, 30, 40];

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

/** 計算全組總分鐘均分給 N 人之結果（>=20 秒時向下取 5 秒整數，餘數自動作為換人交接緩衝） */
export function calcSplitDuration(totalMinutes, peopleCount) {
  const mins = Math.max(1, Math.min(180, Math.round(Number(totalMinutes) || 15)));
  const count = Math.max(1, Math.min(30, Math.round(Number(peopleCount) || TOTAL_SEATS)));
  const totalSec = mins * 60;
  const rawSec = Math.floor(totalSec / count);
  const perPersonSec = clampDuration(rawSec >= 20 ? Math.floor(rawSec / 5) * 5 : Math.max(5, rawSec));
  const bufferSec = Math.max(0, totalSec - perPersonSec * count);
  return { totalMinutes: mins, peopleCount: count, perPersonSec, bufferSec };
}

export function initTimeSplitter({ container, isLocked, onApplyDuration }) {
  if (!container) return { render() {}, notifyManualDurationChange() {} };

  let lastGroupId = null;
  let customCount = null;
  let activeTotalMin = null;

  container.innerHTML = `
    <div class="splitter-head">
      <span class="splitter-title">依全組總時間均分</span>
      <div class="splitter-people" role="group" aria-label="參與分配人數">
        <button type="button" class="splitter-mini-btn" data-pstep="-1" aria-label="減少 1 人">−</button>
        <span class="splitter-people-val" id="splitPeopleVal">12 人</span>
        <button type="button" class="splitter-mini-btn" data-pstep="1" aria-label="增加 1 人">＋</button>
        <button type="button" class="splitter-rem-btn" id="splitRemainingBtn" hidden></button>
      </div>
    </div>
    <div class="splitter-presets" id="splitTotalPresets"></div>
    <div class="splitter-custom-row">
      <span class="splitter-custom-label">自訂總長</span>
      <div class="splitter-min-ctrl">
        <button type="button" class="splitter-mini-btn" data-mstep="-1" aria-label="總時間減少 1 分鐘">−</button>
        <input type="number" class="splitter-min-input" id="splitTotalInput" min="1" max="180" inputmode="numeric" aria-label="全組總分享分鐘數" placeholder="15">
        <span class="splitter-unit">分鐘</span>
        <button type="button" class="splitter-mini-btn" data-mstep="1" aria-label="總時間增加 1 分鐘">＋</button>
      </div>
    </div>
    <div class="splitter-summary" id="splitSummaryText"></div>
  `;

  const peopleValEl = container.querySelector('#splitPeopleVal');
  const remBtn = container.querySelector('#splitRemainingBtn');
  const presetsEl = container.querySelector('#splitTotalPresets');
  const totalInput = container.querySelector('#splitTotalInput');
  const summaryEl = container.querySelector('#splitSummaryText');

  TOTAL_PRESETS_MIN.forEach((m) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip-btn splitter-chip';
    b.dataset.totalMin = String(m);
    b.textContent = `${m}分`;
    presetsEl.appendChild(b);
  });

  function currentCount(g) {
    return customCount !== null ? customCount : getGroupDefaultCount(g);
  }

  function applySplit(mins) {
    if (isLocked()) return;
    const g = Store.getActiveGroup();
    const res = calcSplitDuration(mins, currentCount(g));
    activeTotalMin = res.totalMinutes;
    onApplyDuration(res.perPersonSec, res);
  }

  presetsEl.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-total-min]');
    if (b) applySplit(Number(b.dataset.totalMin));
  });

  container.addEventListener('click', (e) => {
    if (isLocked()) return;
    const pBtn = e.target.closest('button[data-pstep]');
    if (pBtn) {
      const g = Store.getActiveGroup();
      customCount = Math.max(1, Math.min(30, currentCount(g) + Number(pBtn.dataset.pstep)));
      if (activeTotalMin !== null) applySplit(activeTotalMin);
      else render();
      return;
    }
    const mBtn = e.target.closest('button[data-mstep]');
    if (mBtn) {
      const g = Store.getActiveGroup();
      const baseMin = activeTotalMin ?? Math.max(1, Math.round((g.duration * currentCount(g)) / 60));
      applySplit(baseMin + Number(mBtn.dataset.mstep));
    }
  });

  remBtn.addEventListener('click', () => {
    if (isLocked()) return;
    const rem = getGroupRemainingCount(Store.getActiveGroup());
    if (rem > 0) {
      customCount = rem;
      const baseMin = activeTotalMin ?? Number(totalInput.value);
      if (baseMin > 0) applySplit(baseMin);
      else render();
    }
  });

  totalInput.addEventListener('input', () => {
    const val = Number(totalInput.value);
    if (Number.isFinite(val) && val >= 1 && val <= 180) applySplit(val);
  });

  function render() {
    const g = Store.getActiveGroup();
    if (g.id !== lastGroupId) {
      lastGroupId = g.id;
      customCount = null;
      activeTotalMin = null;
    }
    const locked = isLocked();
    const count = currentCount(g);
    const rem = getGroupRemainingCount(g);

    peopleValEl.textContent = `${count} 人`;
    remBtn.hidden = !(rem > 0 && rem !== count);
    if (!remBtn.hidden) remBtn.textContent = `剩 ${rem} 人`;

    const estTotalSec = g.duration * count;
    const displayMin = activeTotalMin ?? Math.max(1, Math.round(estTotalSec / 60));
    if (document.activeElement !== totalInput) totalInput.value = String(displayMin);
    totalInput.disabled = locked;

    presetsEl.querySelectorAll('button[data-total-min]').forEach((b) => {
      b.disabled = locked;
      b.classList.toggle('is-active', activeTotalMin === Number(b.dataset.totalMin));
    });

    if (activeTotalMin !== null) {
      const res = calcSplitDuration(activeTotalMin, count);
      const buf = res.bufferSec > 0 ? `（餘 ${res.bufferSec} 秒換人緩衝）` : '';
      summaryEl.textContent = `${res.totalMinutes} 分鐘 ÷ ${count} 人 ＝ 每人 ${formatSecHuman(res.perPersonSec)}${buf}`;
    } else {
      summaryEl.textContent = `目前 ${count} 人 × 每人 ${formatSecHuman(g.duration)} ＝ 共需 ${formatSecHuman(estTotalSec)}`;
    }
  }

  return {
    render,
    notifyManualDurationChange() { activeTotalMin = null; },
  };
}
