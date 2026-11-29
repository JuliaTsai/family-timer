/* 全組總時間單框即時均分器：
   輸入任意總分鐘數 ➔ 立刻除以人數設為「？ : ？（？分？？秒）」，
   支援接著用步進器手動微調每人平均時間（即時反算預留緩衝），再按「套用」返回計時。 */

import { TOTAL_SEATS } from './codec.js';
import { clampDuration, Store } from './store.js';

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
  const mins = Math.max(1, Math.min(240, Number(totalMinutes) || 15));
  const count = Math.max(1, Math.min(30, Math.round(Number(peopleCount) || TOTAL_SEATS)));
  const totalSec = Math.round(mins * 60);
  const rawSec = Math.floor(totalSec / count);
  const perPersonSec = clampDuration(rawSec >= 20 ? Math.floor(rawSec / 5) * 5 : Math.max(5, rawSec));
  const bufferSec = Math.max(0, totalSec - perPersonSec * count);
  return { totalMinutes: mins, totalSec, peopleCount: count, perPersonSec, bufferSec };
}

export function initTimeSplitter({ container, applyBtn, isLocked, onApplyDuration, onConfirmClose }) {
  if (!container) return { render() {}, notifyManualDurationChange() {}, clearTotalTarget() {} };

  let lastGroupId = null;
  let customCount = null;
  let targetTotalMin = null; // 使用者輸入的總分鐘數（保留以供微調後計算預留緩衝）

  container.innerHTML = `
    <div class="splitter-input-row">
      <label class="splitter-box-label" for="splitTotalInput">總分享時間</label>
      <div class="splitter-main-field">
        <input type="number" class="splitter-min-input" id="splitTotalInput" min="1" max="240" step="any" inputmode="decimal" placeholder="輸入分鐘" aria-label="輸入全組總分享分鐘數">
        <span class="splitter-unit">分</span>
      </div>
      <span class="splitter-div-sign" aria-hidden="true">÷</span>
      <div class="splitter-people" role="group" aria-label="參與分配人數">
        <button type="button" class="splitter-mini-btn" data-pstep="-1" aria-label="減少 1 人">−</button>
        <span class="splitter-people-val" id="splitPeopleVal">12 人</span>
        <button type="button" class="splitter-mini-btn" data-pstep="1" aria-label="增加 1 人">＋</button>
      </div>
      <button type="button" class="splitter-rem-btn" id="splitRemainingBtn" hidden></button>
    </div>
    <div class="splitter-summary" id="splitSummaryText"></div>
  `;

  const totalInput = container.querySelector('#splitTotalInput');
  const peopleValEl = container.querySelector('#splitPeopleVal');
  const remBtn = container.querySelector('#splitRemainingBtn');
  const summaryEl = container.querySelector('#splitSummaryText');

  function currentCount(g) {
    return customCount !== null ? customCount : getGroupDefaultCount(g);
  }

  function runSplit(mins) {
    if (isLocked()) return;
    const g = Store.getActiveGroup();
    const res = calcSplitDuration(mins, currentCount(g));
    targetTotalMin = res.totalMinutes;
    onApplyDuration(res.perPersonSec, res);
  }

  totalInput.addEventListener('focus', () => totalInput.select());

  totalInput.addEventListener('input', () => {
    const raw = totalInput.value.trim();
    if (!raw) {
      targetTotalMin = null;
      render();
      return;
    }
    const val = Number(raw);
    if (Number.isFinite(val) && val > 0 && val <= 240) {
      runSplit(val);
    }
  });

  totalInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      totalInput.blur();
      if (onConfirmClose) onConfirmClose();
    }
  });

  container.addEventListener('click', (e) => {
    if (isLocked()) return;
    const pBtn = e.target.closest('button[data-pstep]');
    if (!pBtn) return;
    const g = Store.getActiveGroup();
    customCount = Math.max(1, Math.min(30, currentCount(g) + Number(pBtn.dataset.pstep)));
    if (targetTotalMin !== null) runSplit(targetTotalMin);
    else render();
  });

  remBtn.addEventListener('click', () => {
    if (isLocked()) return;
    const rem = getGroupRemainingCount(Store.getActiveGroup());
    if (rem > 0) {
      customCount = rem;
      if (targetTotalMin !== null) runSplit(targetTotalMin);
      else render();
    }
  });

  if (applyBtn) {
    applyBtn.addEventListener('click', () => {
      if (onConfirmClose) onConfirmClose();
    });
  }

  function render() {
    const g = Store.getActiveGroup();
    if (g.id !== lastGroupId) {
      lastGroupId = g.id;
      customCount = null;
      targetTotalMin = null;
      totalInput.value = '';
    }
    const locked = isLocked();
    const count = currentCount(g);
    const rem = getGroupRemainingCount(g);

    peopleValEl.textContent = `${count} 人`;
    remBtn.hidden = !(rem > 0 && rem !== count);
    if (!remBtn.hidden) remBtn.textContent = `剩 ${rem} 人`;
    totalInput.disabled = locked;
    if (applyBtn) applyBtn.disabled = locked;

    const usedSec = g.duration * count;
    if (targetTotalMin !== null) {
      const budgetSec = Math.round(targetTotalMin * 60);
      const diffSec = budgetSec - usedSec;
      const tail = diffSec > 0
        ? `（預留 ${formatSecHuman(diffSec)}緩衝）`
        : diffSec < 0
        ? `（超出總時間 ${formatSecHuman(-diffSec)}）`
        : '（剛好用滿）';
      summaryEl.textContent = `${targetTotalMin} 分鐘 ÷ ${count} 人 ➔ 每人 ${formatSecHuman(g.duration)} ${tail}`;
      summaryEl.dataset.over = String(diffSec < 0);
    } else {
      summaryEl.textContent = `輸入總分鐘即自動除以 ${count} 人（目前合計 ${formatSecHuman(usedSec)}）`;
      summaryEl.dataset.over = 'false';
    }
  }

  return {
    render,
    notifyManualDurationChange() { render(); },
    clearTotalTarget() { targetTotalMin = null; totalInput.value = ''; },
  };
}
