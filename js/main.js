/* 家庭分享計時 — 主程式入口：URL Hash 載入、視圖切換、快捷鍵、離線狀態與 Service Worker */

import { Wake } from './audio.js';
import { decodeAnyHash } from './link-codec.js';
import { initDialShape } from './dial-shape.js';
import { initDialPie } from './dial-pie.js';
import { initFocusMode } from './focus-mode.js';
import { initInstallHint } from './install-hint.js';
import { initOcrModal } from './ocr.js';
import { initPasteLink } from './paste-link.js';
import { initSetupView } from './setup-view.js';
import { createToastController, initShareActions, isSelfSyncedHash, syncUrlHashWithActiveGroup } from './share-link.js';
import { formatGroupTitle, STORAGE_KEY, Store } from './store.js';
import { createTimerEngine } from './timer-engine.js';
import { initTimerView } from './timer-view.js';

const appEl = document.getElementById('app');
const setupRoot = document.getElementById('setupView');
const timerRoot = document.getElementById('timerView');
const drawerEl = document.getElementById('settingsDrawer');
const pasteModal = document.getElementById('pasteModal');
const ocrModal = document.getElementById('ocrModal');
const importModal = document.getElementById('importModal');
const announcer = document.getElementById('announcer');
const showToast = createToastController(document.getElementById('toastBanner'));

function announce(msg) {
  announcer.textContent = '';
  setTimeout(() => { announcer.textContent = msg; }, 40);
}

initDialShape(document.getElementById('dialPlate'));
const updatePie = initDialPie(document.getElementById('dialPlate'));

let currentView = 'timer';

function switchView(view) {
  currentView = view;
  appEl.dataset.view = view;
  setupRoot.hidden = view !== 'setup';
  timerRoot.hidden = view !== 'timer';
  if (view === 'setup') {
    appEl.dataset.mode = 'idle';
    setupView.render();
  } else {
    timerView.renderAll();
  }
}

const engine = createTimerEngine({
  onTick: () => {
    if (currentView === 'timer') timerView.renderClockOnly();
    updatePie(engine.computeClock());
    focusMode.render();
  },
  onStateChange: () => {
    if (currentView === 'timer') timerView.renderAll();
    updatePie(engine.computeClock());
    focusMode.render();
  },
  announce,
});

const ocrCtrl = initOcrModal({
  modal: ocrModal,
  onApplyText: (txt) => setupView.applyBulkRosterText(txt),
});

const setupView = initSetupView({
  root: setupRoot,
  pasteModal,
  onOpenOcr: () => ocrCtrl.open(),
  onStartTable: () => switchView('timer'),
  onStartCircle: () => switchView('timer'),
  announce,
});

const timerView = initTimerView({
  appEl,
  root: timerRoot,
  drawer: drawerEl,
  engine,
  onEditSetup: () => switchView('setup'),
  showToast,
  announce,
});

Store.onSave(() => syncUrlHashWithActiveGroup());
initShareActions({ showToast, announce });
const focusMode = initFocusMode({ appEl, engine, announce });
initInstallHint();
initPasteLink({
  showToast,
  onImportHash: (hash) => {
    engine.clear();
    if (timerView.isDrawerOpen()) timerView.closeDrawer();
    if (!consumeIncomingHash(hash, { force: true })) showToast('無法讀取這個分享連結，請重新複製後再試');
  },
});

/** 匯入分享連結（網址列 Hash 或「貼上分享連結」）；force＝略過「本分頁自己同步的 Hash」判斷 */
function consumeIncomingHash(rawHash = window.location.hash, { force = false } = {}) {
  if (!rawHash || (!force && isSelfSyncedHash(rawHash))) return false;
  const payload = decodeAnyHash(rawHash);
  if (!payload) return false;

  const existing = Store.findGroupByIdentity(payload.course, payload.family);
  const existingHasProgress = Boolean(existing && existing.seats.some((s) => s.done));

  if (existing && existingHasProgress) {
    const titleEl = importModal.querySelector('#importModalTitle');
    const keepBtn = importModal.querySelector('#importKeepBtn');
    const resetBtn = importModal.querySelector('#importResetBtn');
    titleEl.textContent = `這台裝置已有「${formatGroupTitle(existing)}」的分享紀錄`;

    const finishImport = (keepDone) => {
      importModal.hidden = true;
      Store.applyImportedGroup(payload, { keepDone, targetGroupId: existing.id });
      switchView('setup');
      showToast(`已更新「${formatGroupTitle(Store.getActiveGroup())}」名單`);
    };
    keepBtn.onclick = () => finishImport(true);
    resetBtn.onclick = () => finishImport(false);
    importModal.hidden = false;
    switchView('setup');
    return true;
  }

  Store.applyImportedGroup(payload, { keepDone: false });
  switchView('setup');
  showToast(`已載入「${formatGroupTitle(Store.getActiveGroup())}」名單`);
  return true;
}

window.addEventListener('hashchange', () => {
  engine.clear();
  consumeIncomingHash();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!ocrModal.hidden) { ocrCtrl.close(); return; }
    if (!pasteModal.hidden) { pasteModal.hidden = true; return; }
    if (timerView.isDrawerOpen()) { timerView.closeDrawer(); return; }
  }
  if (currentView === 'timer' && e.code === 'Space' && engine.isActive()) {
    if (e.target && e.target.matches('input, textarea, select, button')) return;
    e.preventDefault();
    if (engine.isRunning()) engine.pause();
    else engine.resume();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    engine.tick();
  }
  Wake.sync();
});

window.addEventListener('pagehide', () => {
  Wake.release();
  Store.save();
});

window.addEventListener('storage', (e) => {
  if (e.key !== STORAGE_KEY || engine.isActive()) return;
  Store.reloadFromStorage();
  if (currentView === 'setup') setupView.render();
  else timerView.renderAll();
});

function syncOfflineBadges() {
  const text = !navigator.onLine ? '離線運作中' : '可離線';
  document.querySelectorAll('[data-offline-label]').forEach((node) => {
    node.textContent = node.dataset.withPrivacy === 'true'
      ? `${text} · 資料只存在這台裝置`
      : text;
  });
}

window.addEventListener('online', syncOfflineBadges);
window.addEventListener('offline', syncOfflineBadges);

if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js')
      .then(() => syncOfflineBadges())
      .catch(() => {});
  });
  navigator.serviceWorker.addEventListener('controllerchange', syncOfflineBadges);
}

if (!consumeIncomingHash()) {
  syncUrlHashWithActiveGroup();
  const active = Store.getActiveGroup();
  if (Store.hasActiveMembers(active) || active.shareMode === 'circle') {
    switchView('timer');
  } else {
    switchView('setup');
  }
}
syncOfflineBadges();
focusMode.render();
