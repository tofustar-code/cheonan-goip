// 모든 화면이 함께 쓰는 기능
import { SERVER } from './config.js';

// 회원 구분마다 들어가는 페이지
export const PAGES = { 학생: 'student.html', 보호자: 'parent.html', 교직원: 'staff.html' };
export const $ = (sel, root = document) => root.querySelector(sel);

// 다른 사이트가 이 화면을 몰래 끼워 넣어 클릭을 유도하지 못하게 합니다.
if (window.top !== window) {
  let same = false;
  try { same = window.top.location.origin === location.origin; } catch { /* 다른 사이트 */ }
  if (!same) { document.documentElement.replaceChildren(); throw new Error('허용되지 않는 화면입니다.'); }
}

// 글자는 항상 텍스트로만 넣어, 등록한 내용이 코드로 실행되지 않게 합니다.
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'class') node.className = v;
    else if (k === 'value') node.value = v;
    else if (k === 'checked') node.checked = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat(2).filter((c) => c != null && c !== false));
  return node;
}

// ---------- 로그인 정보 ----------
// '이 기기에 저장하고 자동 로그인'을 표시하면 이 기기에, 아니면 창을 닫을 때까지만 보관합니다. 핀번호는 저장하지 않습니다.
const KEY = 'cheonan-goip-token', SAVED = 'cheonan-goip-saved', HOME = 'cheonan-goip-home', ADMIN = 'cheonan-goip-admin';
export const session = {
  get token() { return sessionStorage.getItem(KEY) || localStorage.getItem(KEY) || ''; },
  save(token, keep, me) {
    this.forget();
    (keep ? localStorage : sessionStorage).setItem(KEY, token);
    if (keep) localStorage.setItem(SAVED, JSON.stringify(me));
  },
  // forget: 스스로 로그아웃하거나 탈퇴했을 때. 이 기기에 저장한 것을 모두 지웁니다.
  forget() { this.clear(); localStorage.removeItem(SAVED); },
  get saved() { try { return JSON.parse(localStorage.getItem(SAVED)); } catch { return null; } },
  // clear: 로그인 기간이 끝났을 때. 구분, 학교, 이름은 남겨 다음 로그인 때 채워 줍니다.
  clear() { for (const s of [localStorage, sessionStorage]) { s.removeItem(KEY); s.removeItem(HOME); } },
  // 화면을 바로 보여 주려고 마지막 내용을 로그인 정보와 같은 곳에 보관합니다.
  get store() { return sessionStorage.getItem(KEY) ? sessionStorage : localStorage; },
  get lastHome() { try { return JSON.parse(this.store.getItem(HOME)); } catch { return null; } },
  set lastHome(data) { try { if (this.token) this.store.setItem(HOME, JSON.stringify(data)); } catch { /* 저장 공간이 부족하면 건너뜁니다 */ } },
};
export const admin = {
  get token() { return sessionStorage.getItem(ADMIN) || ''; },
  set token(v) { if (v) sessionStorage.setItem(ADMIN, v); else sessionStorage.removeItem(ADMIN); },
};
export const preview = new URLSearchParams(location.search).get('preview') === '1';

function deviceName() {
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? '아이폰' : /iPad/.test(ua) ? '아이패드' : /Android/.test(ua) ? '안드로이드' : /Windows/.test(ua) ? 'Windows PC' : /Mac OS/.test(ua) ? 'Mac' : '기타 기기';
  const app = /KAKAOTALK/i.test(ua) ? '카카오톡' : /Edg\//.test(ua) ? 'Edge' : /Whale\//.test(ua) ? '웨일' : /SamsungBrowser/.test(ua) ? '삼성 인터넷' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : /Firefox/.test(ua) ? 'Firefox' : '브라우저';
  return `${os} · ${app}`;
}

// ---------- 서버 요청 ----------
const READS = new Set(['home', 'admin/state', 'admin/users', 'admin/logs']);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export async function api(action, body = {}) {
  if (!SERVER) throw Object.assign(new Error('아직 설정이 끝나지 않았습니다. config.js에 구글 웹 앱 주소를 넣어 주세요.'), { status: 503 });
  const req = { action, body: { ...body } };
  if (preview) req.body.preview = true;
  if (/login$|enter$|join$/.test(action)) req.body.device = deviceName();
  if (preview || action.startsWith('admin/')) req.admin = admin.token;
  if (!action.startsWith('admin/') || action === 'admin/enter') req.token = session.token;
  // 구글 서버가 잠깐 바쁠 때를 대비해, 내용을 바꾸지 않는 요청만 다시 시도합니다.
  for (let left = READS.has(action) ? 2 : 0; ; left--) {
    let data;
    try {
      const res = await fetch(SERVER, { method: 'POST', body: JSON.stringify(req), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, credentials: 'omit', referrerPolicy: 'no-referrer' });
      data = await res.json();
    } catch {
      if (left > 0) { await wait(600 + Math.random() * 1200); continue; }
      throw Object.assign(new Error(READS.has(action) ? '서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.' : '처리 결과를 확인하지 못했습니다. 화면을 새로 고쳐 확인해 주세요.'), { status: 0 });
    }
    if (data.error) throw Object.assign(new Error(data.error), { status: data.status });
    return data;
  }
}

// ---------- 날짜 ----------
const DAY = 864e5, NAMES = '일월화수목금토';
export const addDays = (s, n) => new Date(Date.parse(s) + n * DAY).toISOString().slice(0, 10);
export const short = (s) => `${+s.slice(5, 7)}.${+s.slice(8)}.(${NAMES[new Date(s).getUTCDay()]})`;
export const lastDay = (t) => t.end || t.start;
// 1일부터 말일까지면 "3월", "4~6월"처럼 달로만 보여 줍니다.
export const wholeMonths = (t) => !!t.end && t.start.endsWith('-01') && addDays(t.end, 1).endsWith('-01');
export function period(t) {
  if (!t.start) return '시기 미정';
  if (wholeMonths(t)) { const a = +t.start.slice(5, 7), b = +t.end.slice(5, 7); return a === b ? `${a}월` : `${a}~${b}월`; }
  return t.end && t.end !== t.start ? `${short(t.start)}~${short(t.end)}` : short(t.start);
}

// "오늘", "내일", "D-3"처럼 남은 날을 보여 줍니다.
export function dday(t, today) {
  if (!t.start || lastDay(t) < today) return '';
  const left = Math.round((Date.parse(t.start) - Date.parse(today)) / DAY);
  return left < 0 ? '진행 중' : left === 0 ? '오늘' : left === 1 ? '내일' : `D-${left}`;
}

let toastTimer;
export function toast(message) {
  $('.toast')?.remove();
  document.body.append(el('div', { class: 'toast', role: 'status' }, message));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('.toast')?.remove(), 4000);
}

export function dialog(title, content, { wide, onclose } = {}) {
  const d = el('dialog', { class: wide ? 'wide' : null }, el('h2', {}, title), content);
  d.addEventListener('close', () => { d.remove(); onclose?.(); });
  document.body.append(d);
  d.showModal();
  return d;
}
