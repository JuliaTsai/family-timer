/* 「貼上分享連結」：家長在 LINE 長按連結選「拷貝」，回到 App（含加入主畫面的獨立 App 模式）按下即可載入或更新名單。
   先嘗試讀取剪貼簿，不支援或被拒時改用輸入框請使用者手動貼上；支援 #s=（短連結）與 #g=（完整連結）。 */

import { createIcon } from './icons.js';
import { decodeAnyHash } from './link-codec.js';

const HASH_RE = /#([sg]=[A-Za-z0-9_-]+)/;

/** 從一段文字（可能夾雜 LINE 訊息內容）擷取分享連結的 Hash；找不到回傳 '' */
export function extractShareHash(text) {
  const m = String(text || '').match(HASH_RE);
  return m ? `#${m[1]}` : '';
}

async function readPastedText() {
  try {
    if (navigator.clipboard?.readText) {
      const t = await navigator.clipboard.readText();
      if (t && t.trim()) return t;
    }
  } catch { /* 權限被拒或不支援，改用輸入框 */ }
  return window.prompt('請貼上從 LINE 複製的分享連結：', '') || '';
}

export function initPasteLink({ onImportHash, showToast }) {
  const btns = document.querySelectorAll('[data-action="paste-link"]');
  btns.forEach((b) => b.prepend(createIcon('paste', { size: 17, className: 'btn-ico' })));

  async function handle() {
    const text = await readPastedText();
    if (!text.trim()) return;
    const hash = extractShareHash(text);
    if (!hash || !decodeAnyHash(hash)) {
      showToast('這不是有效的分享連結，請在 LINE 長按連結選「拷貝」後再試一次');
      return;
    }
    onImportHash(hash);
  }

  btns.forEach((b) => b.addEventListener('click', handle));
}
