/* 無聲提示與螢幕防休眠：
   - 本工具完全不發出聲音（無鈴聲、無語音），提醒改以畫面變色＋（支援的 Android 裝置）震動
   - 計時進行中以 Wake Lock 防止螢幕自動休眠 */

export function vibrate(pattern) {
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch { /* 不支援時略過（iOS Safari） */ }
}

/** 時間到：僅震動提示（無聲） */
export function playTimeUpCue() {
  vibrate([220, 120, 220]);
}

export const Wake = {
  sentinel: null,
  pending: false,
  isRunningFn: () => false,

  async sync() {
    if (!('wakeLock' in navigator)) return;
    const wanted = this.isRunningFn() && document.visibilityState === 'visible';
    if (wanted) {
      if (this.sentinel || this.pending) return;
      this.pending = true;
      try {
        const s = await navigator.wakeLock.request('screen');
        s.addEventListener('release', () => { if (this.sentinel === s) this.sentinel = null; });
        this.sentinel = s;
        if (!(this.isRunningFn() && document.visibilityState === 'visible')) this.release();
      } catch {
        /* unsupported / denied */
      } finally {
        this.pending = false;
      }
    } else {
      this.release();
    }
  },

  release() {
    const s = this.sentinel;
    this.sentinel = null;
    if (s) s.release().catch(() => {});
  },
};
