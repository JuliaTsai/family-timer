/* 加入主畫面一次性提示：在瀏覽器（非主畫面 App）中、手機橫拿時顯示一次，可關閉；關閉狀態存在 localStorage */

const KEY = 'familyTimer.installHintDismissed';
const LANDSCAPE_QUERY = '(orientation: landscape) and (max-height: 520px)';

function isDismissed() {
  try { return window.localStorage.getItem(KEY) === '1'; } catch { return false; }
}

function markDismissed() {
  try { window.localStorage.setItem(KEY, '1'); } catch { /* 私密瀏覽等情況略過 */ }
}

export function initInstallHint() {
  if (typeof window.matchMedia !== 'function') return;
  const browserMode = window.matchMedia('(display-mode: browser)');
  const landscape = window.matchMedia(LANDSCAPE_QUERY);
  let el = null;

  const show = () => {
    if (el || isDismissed() || navigator.standalone || !browserMode.matches || !landscape.matches) return;
    el = document.createElement('div');
    el.className = 'install-hint';
    el.setAttribute('role', 'status');
    const text = document.createElement('p');
    text.className = 'install-hint-text';
    text.innerHTML = '<strong>加入主畫面</strong>可隱藏網址列、滿版顯示（Safari 點「分享」→「加入主畫面」）。'
      + '之後名單更新，請複製連結到 App 裡按「貼上分享連結」。';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'btn-pill btn-outline';
    close.textContent = '知道了';
    close.addEventListener('click', () => {
      markDismissed();
      el.remove();
      el = null;
    });
    el.append(text, close);
    document.body.appendChild(el);
  };

  const listen = (mql) => {
    if (typeof mql.addEventListener === 'function') mql.addEventListener('change', show);
    else if (typeof mql.addListener === 'function') mql.addListener(show);
  };
  listen(landscape);
  show();
}
