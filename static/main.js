import { $, PAGES, api, dressSite, savedSite, session } from './common.js';

const who = $('#who'), fresh = $('#fresh'), error = $('#error');
const show = (message) => { error.textContent = message; error.hidden = !message; };
let site = dressSite(savedSite());
let role = '학생', mode = 'login', first = null;

function setMode(next) {
  mode = next;
  show('');
  document.querySelectorAll('[data-for]').forEach((x) => { x.hidden = x.dataset.for !== mode; });
  who.pin.required = mode === 'login';
  who.consent.required = mode === 'join';
  who.over14.required = mode === 'join' && role === '학생';
  $('#title').textContent = `${role} ${mode === 'login' ? '로그인' : '가입'}`;
  $('#go').textContent = mode === 'login' ? '로그인' : '가입하기';
  $('#switch-text').textContent = mode === 'login' ? '처음이신가요?' : '이미 가입하셨나요?';
  $('#switch').textContent = mode === 'login' ? '가입하기' : '로그인하기';
}
function open(next) {
  role = next;
  first = null;
  document.body.dataset.role = role; // 고른 구분의 색으로 바꿉니다
  document.querySelectorAll('.roles button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.role === role)));
  $('#about').textContent = site.about[role];
  $('#school-label').textContent = role === '보호자' ? '자녀가 다니는 학교' : '학교';
  $('#name-label').textContent = role === '보호자' ? '보호자 성명' : role === '학생' ? '이름' : '성명';
  $('#staff-note').hidden = role !== '교직원';
  $('#age').hidden = role !== '학생';
  $('#keep').textContent = role === '교직원' ? '관리자가 명단에서 지우면 함께 지웁니다.' : '탈퇴하거나 1년 동안 접속하지 않으면 지웁니다.';
  $('#auto').hidden = true;
  $('#enter').hidden = who.hidden = $('#switch-line').hidden = false;
  fresh.hidden = true;
  setMode(mode);
}
function askPin(body) {
  first = body;
  who.hidden = $('#switch-line').hidden = true;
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
function enter(res, body) {
  session.save(res.token, body.remember, { role: body.role, school: body.school, name: body.name });
  session.lastHome = res.home;
  location.replace(PAGES[body.role]);
}

who.addEventListener('submit', (e) => {
  e.preventDefault();
  const me = { role, name: who.elements.name.value, school: who.school.value }, remember = who.remember.checked;
  run(who, async () => {
    if (mode === 'join') {
      await api('join', { ...me, consent: who.consent.checked, over14: who.over14.checked });
      askPin({ ...me, pin: '0000', remember });
      return;
    }
    const body = { ...me, pin: who.pin.value, remember };
    const res = await api('login', body);
    if (res.needNewPin) askPin(body); else enter(res, body);
  });
});
fresh.addEventListener('submit', (e) => {
  e.preventDefault();
  if (fresh.newPin.value !== fresh.again.value) { show('두 번호가 다릅니다. 다시 입력해 주세요.'); return; }
  const body = { ...first, newPin: fresh.newPin.value };
  run(fresh, async () => enter(await api('login', body), body));
});
$('#switch').addEventListener('click', () => setMode(mode === 'login' ? 'join' : 'login'));
document.querySelectorAll('.roles button').forEach((b) => b.addEventListener('click', () => open(b.dataset.role)));

// 저장된 기기에서는 로그인 화면을 거치지 않고 바로 자기 페이지로 갑니다.
async function autoLogin() {
  if (!session.token) return false;
  $('#auto').hidden = false;
  let me = session.lastHome?.me;
  if (!me) me = (await api('home')).me;
  location.replace(PAGES[me.role || '교직원']); // 구분이 없으면 교사 전용이던 때 로그인한 기기입니다
  return true;
}
function start(message = '') {
  const saved = session.saved, want = new URLSearchParams(location.search).get('role');
  open(PAGES[want] ? want : PAGES[saved?.role] ? saved.role : '학생');
  // 로그인 기간이 끝난 기기에서는 핀번호만 넣으면 됩니다.
  if (saved?.role === role) { who.school.value = saved.school; who.elements.name.value = saved.name; who.pin.focus(); }
  show(message);
}
// 관리자가 바꾼 이름과 소개는 뒤에서 받아 바꿉니다.
const refreshSite = () => api('site').then((r) => { site = dressSite(r.site); $('#about').textContent = site.about[role]; }).catch(() => {});
autoLogin().then((went) => { if (!went) { start(); refreshSite(); } }, (e) => {
  if (e.status === 401) session.clear();
  start(e.status === 401 ? '' : e.message);
});
