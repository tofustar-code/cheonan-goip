import { $, PAGES, api, session, toast } from './common.js';

const who = $('#who'), fresh = $('#fresh'), error = $('#error');
const show = (message) => { error.textContent = message; error.hidden = !message; };
let role = '', mode = 'login', first = null;

function setMode(next) {
  mode = next;
  show('');
  document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  document.querySelectorAll('[data-for]').forEach((x) => { x.hidden = x.dataset.for !== mode; });
  who.pin.required = mode === 'login';
  who.consent.required = mode === 'join';
  who.over14.required = mode === 'join' && role === '학생';
  $('#title').textContent = `${role} ${mode === 'login' ? '로그인' : '가입'}`;
  $('#go').textContent = mode === 'login' ? '로그인' : '가입하기';
}
function open(next) {
  role = next;
  first = null;
  document.querySelectorAll('.door').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.role === role)));
  $('#school-label').textContent = role === '보호자' ? '자녀가 다니는 학교' : '학교';
  $('#name-label').textContent = role === '보호자' ? '보호자 성명' : role === '학생' ? '이름' : '성명';
  $('#staff-note').hidden = role !== '교직원';
  $('#age').hidden = role !== '학생';
  $('#keep').textContent = role === '교직원' ? '관리자가 명단에서 지우면 함께 지웁니다.' : '탈퇴하거나 1년 동안 접속하지 않으면 지웁니다.';
  $('#enter').hidden = who.hidden = $('#modes').hidden = false;
  fresh.hidden = true;
  setMode(mode);
  $('#enter').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  who.school.focus({ preventScroll: true });
}
function askPin(body) {
  first = body;
  who.hidden = $('#modes').hidden = true;
  fresh.hidden = false;
  show('');
  $('#title').textContent = '핀번호 정하기';
  fresh.newPin.focus();
}
async function run(form, work) {
  const b = form.querySelector('.btn.main'), label = b.textContent;
  show('');
  b.disabled = true;
  b.textContent = '확인하는 중…';
  try { await work(); } catch (e) { show(e.message); } finally { b.disabled = false; if (b.textContent === '확인하는 중…') b.textContent = label; }
}
function enter(res, keep) {
  session.save(res.token, keep);
  session.lastHome = res.home;
  location.href = PAGES[role];
}

who.addEventListener('submit', (e) => {
  e.preventDefault();
  const me = { role, name: who.elements.name.value, school: who.school.value };
  run(who, async () => {
    if (mode === 'join') {
      await api('join', { ...me, consent: who.consent.checked, over14: who.over14.checked });
      who.shared.checked = false;
      askPin({ ...me, pin: '0000' });
      return;
    }
    const body = { ...me, pin: who.pin.value, remember: !who.shared.checked };
    const res = await api('login', body);
    if (res.needNewPin) askPin(body); else enter(res, body.remember);
  });
});
fresh.addEventListener('submit', (e) => {
  e.preventDefault();
  if (fresh.newPin.value !== fresh.again.value) { show('두 번호가 다릅니다. 다시 입력해 주세요.'); return; }
  const body = { remember: true, ...first, newPin: fresh.newPin.value };
  run(fresh, async () => enter(await api('login', body), body.remember));
});
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

// 이미 로그인한 기기에서는 버튼을 누르면 바로 들어갑니다.
const me = session.token && session.lastHome?.me;
if (me && !me.role) me.role = '교직원'; // 교사 전용이던 때 로그인한 기기
document.querySelectorAll('.door').forEach((b) => b.addEventListener('click', () => {
  if (!me) { open(b.dataset.role); return; }
  if (b.dataset.role === '교직원' && me.role !== '교직원') { toast('교직원 회원만 볼 수 있습니다.'); return; }
  location.href = PAGES[b.dataset.role];
}));
if (me) {
  const out = document.createElement('button');
  out.type = 'button'; out.className = 'btn small'; out.textContent = '로그아웃';
  out.addEventListener('click', async () => { try { await api('logout'); } catch (e) { if (e.status !== 401) { toast(e.message); return; } } session.clear(); location.reload(); });
  $('#hello').append(`${me.name} 님, 안녕하세요. 들어갈 페이지를 골라 주세요. `, out);
  $('#hello').hidden = false;
} else {
  const want = new URLSearchParams(location.search).get('role');
  if (PAGES[want]) open(want);
}
