/* 精簡短連結編解碼（#s=...）：專為貼到 LINE 設計，連結長度約為舊版的 1/5，LINE 可直接點開。
   - 只帶「課程、家庭、12 座位姓名／性別／角色」，不帶公司、年齡等排座位背景資料（兼顧隱私）
   - 格式：base64url(UTF-8( "2|種類|課程|家庭|進階|座位1|座位2|…" ))
     種類 s＝依 12 座位位置；p＝依角色名單自動排位（排組雷達）
     座位 token：'' 空位；否則 性別(F/M/-) ＋ 角色(P/S/1/2/-) ＋ 姓名（空位但保留小天使標籤時姓名為空）
   - 舊版 #g=（JSON，可含背景資料）仍完整相容 */

import {
  assignMembersTo12Seats, cleanPersonName, cleanText, decodeUrlHashPayload, emptySeats,
  normalizeGender, normalizeRole, PARENT_INDEX, SUB_PARENT_INDEX, TOTAL_SEATS,
} from './codec.js';

const ROLE_TO_CHAR = { P: 'P', S: 'S', A1: '1', A2: '2' };
const CHAR_TO_ROLE = { P: 'P', S: 'S', 1: 'A1', 2: 'A2' };
const safe = (s, max) => cleanText(String(s || '').replace(/\|/g, ' '), max);

function toBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64url) {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}

function seatToken(seat, idx) {
  const name = safe(cleanPersonName(seat?.name), 24);
  const role = idx === PARENT_INDEX ? 'P' : idx === SUB_PARENT_INDEX ? 'S' : normalizeRole(seat?.role);
  const roleChar = ROLE_TO_CHAR[role] || '-';
  if (!name) return idx >= 2 && roleChar !== '-' ? `-${roleChar}` : '';
  return `${normalizeGender(seat?.gender) || '-'}${roleChar}${name}`;
}

function parseToken(tok) {
  if (!tok || tok.length < 2) return { name: '', gender: '', role: '' };
  return {
    gender: normalizeGender(tok[0]),
    role: CHAR_TO_ROLE[tok[1]] || '',
    name: cleanPersonName(tok.slice(2)),
  };
}

/** 將目前組別編碼為精簡短連結 Hash（#s=...）；完全空白的組回傳 '' */
export function encodeShortHash(group) {
  if (!group) return '';
  const course = safe(group.course, 30);
  const family = safe(group.family, 30);
  const seats = Array.isArray(group.seats) ? group.seats : [];
  if (!course && !family && !seats.some((s) => cleanPersonName(s?.name))) return '';
  const tokens = Array.from({ length: TOTAL_SEATS }, (_, idx) => seatToken(seats[idx], idx));
  while (tokens.length && !tokens[tokens.length - 1]) tokens.pop();
  return `#s=${toBase64Url(['2', 's', course, family, group.isAdvanced ? '1' : '', ...tokens].join('|'))}`;
}

function decodeShortPayload(encoded) {
  const parts = fromBase64Url(encoded).split('|');
  if (parts[0] !== '2' || parts.length < 5) return null;
  const [, kind, rawCourse, rawFamily, adv, ...tokens] = parts;
  const course = cleanText(rawCourse, 30);
  const family = cleanText(rawFamily, 30);
  const isAdvanced = adv === '1';

  if (kind === 'p') {
    const items = tokens.map(parseToken).filter((t) => t.name);
    return { course, family, isAdvanced, seats: assignMembersTo12Seats(items, { isAdvanced }) };
  }
  const seats = emptySeats({ isAdvanced });
  for (let idx = 0; idx < TOTAL_SEATS; idx++) {
    const t = parseToken(tokens[idx]);
    seats[idx].name = t.name;
    seats[idx].gender = t.name ? t.gender : '';
    if (idx >= 2) seats[idx].role = t.role === 'A1' || t.role === 'A2' ? t.role : '';
  }
  return { course, family, isAdvanced, seats };
}

/** 統一解碼入口：支援精簡短連結 #s= 與舊版 #g= */
export function decodeAnyHash(hashStr) {
  const raw = String(hashStr || '').replace(/^#/, '');
  if (!raw) return null;
  const params = new URLSearchParams(raw);
  const short = params.get('s');
  if (short) {
    try { return decodeShortPayload(short); } catch { return null; }
  }
  return decodeUrlHashPayload(hashStr);
}
