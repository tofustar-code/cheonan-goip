import { $, PAGES, addDays, admin, api, dday, dialog, dressSite, el, lastDay, onReturn, period, preview, savedSite, session, short, siteOf, toast, wholeMonths } from './common.js';
import { KINDS, SCHOOLS } from './schools.js';

const external = { target: '_blank', rel: 'noopener noreferrer' };
const plain = (s) => String(s).normalize('NFC').toLowerCase().replace(/\s/g, '');
const WHO = 'cheonan-goip-who', PAGE = document.body.dataset.role, STAFF = PAGE === '교직원';
let data = null, openArea = '', done = new Set(), site = siteOf(savedSite()), schools = SCHOOLS, kinds = KINDS, schoolText = '';
const changed = new Map(); // 이 화면에서 바꾼 완료 표시. 뒤늦게 온 옛 내용이 표시를 되돌리지 않게 합니다

const allTasks = () => data.areas.flatMap((a) => a.tasks);
const byDate = (a, b) => (a.start || '9').localeCompare(b.start || '9') || lastDay(a).localeCompare(lastDay(b));
const mine = (t) => !STAFF || !$('#who').value || t.who === '전체' || t.who === $('#who').value;
const isNew = (d) => d && (Date.parse(data.today) - Date.parse(d)) / 864e5 < 7;

// ---------- 할 일과 일정 ----------
function check(t) {
  const box = el('input', {
    type: 'checkbox', checked: done.has(t.id), disabled: preview, 'aria-label': `${t.title} 완료`,
    onchange: async () => {
      const on = box.checked;
      changed.set(t.id, on);
      mark(t.id, on);
      try { await api('done', { id: t.id, on }); remember(); } catch (e) { changed.delete(t.id); mark(t.id, !on); toast(e.message); }
    },
  });
  return box;
}
function mark(id, on) { if (on) done.add(id); else done.delete(id); draw(); }
function remember() { data.done = [...done]; if (!preview) session.lastHome = data; }
const refOf = (t) => t.ref && data.areas.flatMap((a) => a.links).find((l) => l.id === t.ref);
function taskRow(t) {
  const info = t.path || t.note || refOf(t), name = info ? el('button', { type: 'button', class: 'task-name', onclick: () => showTask(t) }, t.title) : el('span', { class: 'task-name' }, t.title);
  return el('li', { class: done.has(t.id) ? 'done' : '' }, t.kind === 'todo' ? check(t) : el('span', { class: 'dot', 'aria-hidden': 'true' }), name,
    (STAFF || t.start) && el('small', {}, `${period(t)}${t.kind === 'todo' && t.who !== '전체' ? ` · ${t.who}` : ''}`, t.kind === 'event' && dday(t, data.today) && el('b', { class: 'dday' }, dday(t, data.today))));
}
function showTask(t) {
  const ref = refOf(t), part = (name, value) => value && [el('dt', {}, name), el('dd', {}, value)];
  const d = dialog(t.title, el('div', {},
    el('dl', { class: 'detail' }, (STAFF || t.start) && part('시기', period(t)), STAFF && t.kind === 'todo' && part('담당', t.who), part('나이스 메뉴', t.path), part('참고', t.note),
      ref && part('관련 자료', el('a', { href: ref.url, ...external }, ref.name))),
    el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn main', onclick: () => d.close() }, '닫기'))));
}
const none = (message) => el('li', { class: 'none' }, message);
// 보호자 페이지: 일정을 제목에 든 말로 나눠 보여 줍니다. 위에서부터 먼저 맞는 칸에 넣습니다.
const DATES = [['합격자·배정 발표', /발표/], ['면접·예비소집', /면접|소집|평가|시험|실기/], ['원서 접수', /접수|모집|원서/], ['그 밖의 일정', /./]];
function drawDates(coming) {
  const groups = new Map([DATES[2], DATES[1], DATES[0], DATES[3]].map(([name]) => [name, []]));
  for (const t of coming) groups.get(DATES.find(([, word]) => word.test(t.title))[0]).push(t);
  if (!groups.get('그 밖의 일정').length) groups.delete('그 밖의 일정');
  $('#dates').replaceChildren(...[...groups].map(([name, list]) => el('section', {}, el('h3', {}, name), el('ul', { class: 'tasks' }, list.length ? list.map(taskRow) : none('남은 일정이 없습니다.')))));
}
// 머리말의 이정표: 가장 가까운 일정까지 남은 날을 보여 줍니다.
function drawSign(t) {
  const left = t && dday(t, data.today);
  $('#sign').hidden = !left;
  if (left) $('#sign').replaceChildren(el('small', {}, t.title), el('b', {}, left));
}
// 학생, 보호자 페이지: 날짜가 없는 할 일은 준비 목록에, 날짜가 있는 것은 일정에 보여 줍니다.
const shows = (block) => !data.hide?.includes(block); // 관리자가 숨긴 기본 메뉴인지 확인합니다
function drawMine() {
  const todo = allTasks().filter((t) => !t.start && t.kind === 'todo'), coming = allTasks().filter((t) => t.start && lastDay(t) >= data.today).sort(byDate), next = coming.slice(0, 7);
  $('#lead').replaceChildren(...(next.length ? ['가장 가까운 일정은 ', el('strong', {}, next[0].title), `, ${period(next[0])}입니다.`] : ['예정된 일정이 없습니다.']));
  drawSign(next[0]);
  $('#todo').replaceChildren(...(todo.length ? todo.map(taskRow) : [el('li', { class: 'none' }, '등록된 내용이 없습니다.')]));
  const finished = todo.filter((t) => done.has(t.id)).length;
  $('#todo-count').textContent = todo.length ? `${finished}/${todo.length} 완료` : '';
  if (PAGE === '보호자') drawDates(coming);
  else {
    $('#todo-bar').hidden = !todo.length;
    $('#todo-bar').max = todo.length || 1;
    $('#todo-bar').value = finished;
    $('#next').replaceChildren(...(next.length ? next.map(taskRow) : [none('예정된 일정이 없습니다.')]));
  }
  if (!$('#year').hidden) drawYear();
}
function drawTasks() {
  if (!STAFF) { drawMine(); return; }
  const mon = addDays(data.today, -((new Date(data.today).getUTCDay() + 6) % 7)), sun = addDays(mon, 6);
  const dated = allTasks().filter((t) => t.start && mine(t)).sort(byDate);
  const now = dated.filter((t) => t.start <= sun && lastDay(t) >= mon);
  // 날짜가 정해진 것을 먼저, "11월"처럼 달로만 적힌 것을 뒤에 둡니다.
  const week = [...now.filter((t) => !wholeMonths(t)), ...now.filter(wholeMonths)];
  const jobs = week.filter((t) => t.kind === 'todo');
  $('#lead').textContent = jobs.length ? `이번 주 할 일 ${jobs.length}건 중 ${jobs.filter((t) => done.has(t.id)).length}건을 마쳤습니다.` : '이번 주에 등록된 할 일이 없습니다.';
  $('#week-range').textContent = `${short(mon)}~${short(sun)}`;
  $('#week').replaceChildren(...(week.length ? week.map(taskRow) : [el('li', { class: 'none' }, '이번 주에 등록된 일이 없습니다.')]));
  const next = dated.filter((t) => t.start > sun).slice(0, 5);
  drawSign(week.find((t) => t.kind === 'event') || next.find((t) => t.kind === 'event') || next[0]);
  $('#next').replaceChildren(...(next.length ? next.map(taskRow) : [el('li', { class: 'none' }, '예정된 일정이 없습니다.')]));
  if (!$('#year').hidden) drawYear();
}
function drawYear() {
  const months = new Map();
  for (const t of allTasks().filter((t) => mine(t) && (STAFF || t.start)).sort(byDate)) { const k = t.start ? `${t.start.slice(0, 4)}년 ${+t.start.slice(5, 7)}월` : '시기 미정'; months.set(k, [...(months.get(k) || []), t]); }
  $('#year').replaceChildren(el('div', { class: 'box-head' }, el('h2', {}, '전체 일정')),
    el('div', { class: 'months' }, [...months].map(([k, list]) => el('section', {}, el('h3', {}, k), el('ul', { class: 'tasks' }, list.map(taskRow))))));
}
function drawWho() {
  const now = $('#who').value || localStorage.getItem(WHO) || '';
  $('#who').replaceChildren(el('option', { value: '' }, '모든 담당'), ...site.who.map((w) => el('option', { value: w }, w)));
  $('#who').value = site.who.includes(now) ? now : '';
}
if (STAFF) {
  $('#who').value = localStorage.getItem(WHO) || '';
  $('#who').addEventListener('change', (e) => { localStorage.setItem(WHO, e.target.value); drawTasks(); });
}
$('#all').addEventListener('click', (e) => {
  const show = $('#year').hidden;
  $('#year').hidden = !show;
  e.currentTarget.textContent = show ? '전체 일정 접기' : '전체 일정 보기';
  e.currentTarget.setAttribute('aria-expanded', show);
  if (show) { drawYear(); $('#year').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
});

// ---------- 고등학교 찾아보기 ----------
let kind = '';
const schoolCard = (s) => el(s.url ? 'a' : 'div', { class: 'link', ...(s.url ? { href: s.url, ...external } : {}) }, el('strong', {}, s.name),
  el('small', {}, [s.kind, s.term && `${s.term} 전형`, s.sex && (s.sex === '공학' ? '남녀공학' : `${s.sex}학교`), s.city !== '천안시' && s.city].filter(Boolean).join(' · ')),
  (s.about || s.majors) && el('small', {}, [s.about, s.majors].filter(Boolean).join(' / ')));
function drawSchools() {
  const pick = (label, value) => el('button', { type: 'button', class: 'btn small', 'aria-pressed': String(kind === value), onclick: () => { kind = value; drawSchools(); } }, label);
  $('#schools').replaceChildren(el('div', { class: 'pills' }, pick(`전체 ${schools.length}`, ''), kinds.map((k) => pick(`${k} ${schools.filter((s) => s.kind === k).length}`, k))),
    el('div', { class: 'links' }, schools.filter((s) => !kind || s.kind === kind).map(schoolCard)),
    el('p', { class: 'hint' }, site.schoolNote));
}

// 보호자 페이지: 유형마다 전형 시기와 학교를 접어서 보여 줍니다.
function drawKinds() {
  $('#kinds').replaceChildren(...kinds.map((k) => {
    const list = schools.filter((s) => s.kind === k), terms = [...new Set(list.map((s) => s.term))];
    return el('details', { class: 'faq' }, el('summary', {}, k, el('small', {}, [terms.length === 1 && terms[0] && `${terms[0]} 전형`, `${list.length}곳`].filter(Boolean).join(' · '))), el('div', { class: 'links' }, list.map(schoolCard)));
  }), el('p', { class: 'hint' }, site.schoolNote));
}

// ---------- 분야별 자료 ----------
function linkRow(l) {
  return el('a', { class: 'link', href: l.url, ...external },
    el('strong', {}, l.name, isNew(l.updated) && el('span', { class: 'tag' }, 'new')),
    (l.about || l.year || l.updated) && el('small', {}, [l.about, l.year, l.updated && `${short(l.updated)} 수정`].filter(Boolean).join(' · ')));
}
const faqRow = (f) => el('details', { class: 'faq' }, el('summary', {}, f.q), el('p', {}, f.a || '답을 준비하고 있습니다.'), f.checked && el('small', {}, `확인: ${f.checked}`));
function drawAreas() {
  const cards = [];
  // 학생, 보호자 페이지에서는 펼쳐도 볼 것이 없는 분야를 숨깁니다. 할 일은 위쪽 목록에 이미 나옵니다.
  data.areas.filter((a) => STAFF || a.links.length + a.faqs.length).forEach((a) => {
    const on = a.id === openArea, count = a.links.length + a.faqs.length;
    cards.push(el('button', { type: 'button', class: 'area', 'aria-expanded': String(on), onclick: () => { openArea = on ? '' : a.id; drawAreas(); $(`[data-area="${a.id}"]`)?.focus(); }, 'data-area': a.id },
      el('strong', {}, a.name), el('span', {}, a.about), el('small', {}, count ? `${count}건` : '준비 중')));
    if (on) cards.push(el('section', { class: 'area-body' },
      a.links.length > 0 && el('div', { class: 'links' }, a.links.map(linkRow)), a.faqs.map(faqRow),
      !count && el('p', { class: 'hint' }, '아직 등록된 자료가 없습니다.'),
      a.managers.length > 0 && el('p', { class: 'hint' }, `담당: ${a.managers.join(', ')}`)));
  });
  $('#areas').replaceChildren(...cards);
  $('#areas-title').hidden = !cards.length;
}

// ---------- 검색 ----------
function drawFound(query) {
  const q = plain(query), hit = (...s) => plain(s.join(' ')).includes(q), out = [];
  for (const a of data.areas) {
    const links = a.links.filter((l) => hit(l.name, l.about, a.name)), tasks = a.tasks.filter((t) => hit(t.title, t.path, t.note)).sort(byDate), faqs = a.faqs.filter((f) => hit(f.q, f.a));
    if (links.length + tasks.length + faqs.length) out.push(el('section', { class: 'box' }, el('div', { class: 'box-head' }, el('h2', {}, a.name)),
      links.length > 0 && el('div', { class: 'links' }, links.map(linkRow)), tasks.length > 0 && el('ul', { class: 'tasks' }, tasks.map(taskRow)), faqs.map(faqRow)));
  }
  const found = STAFF || !shows(PAGE === '보호자' ? 'kinds' : 'schools') ? [] : schools.filter((s) => hit(s.name, s.kind, s.sex, s.city, s.about, s.majors));
  if (found.length) out.unshift(el('section', { class: 'box' }, el('div', { class: 'box-head' }, el('h2', {}, '고등학교')), el('div', { class: 'links' }, found.map(schoolCard))));
  $('#found').replaceChildren(...(out.length ? out : [el('p', { class: 'empty' }, `"${query.trim()}"에 맞는 내용이 없습니다.`)]));
}

// ---------- 전체 ----------
function draw() {
  const query = $('#search').value.trim(), notices = data.areas.flatMap((a) => a.notices);
  $('#empty').hidden = true;
  $('#main').hidden = !!query;
  $('#found').hidden = !query;
  if (query) { drawFound(query); return; }
  $('#notices').hidden = !notices.length;
  $('#notices ul').replaceChildren(...notices.map((n) => el('li', {}, n.url ? el('a', { href: n.url, ...external }, n.title) : el('span', {}, n.title), n.end && el('small', {}, `${short(n.end)}까지`))));
  drawTasks();
  drawAreas();
  drawBlocks();
}
function drawBlocks() {
  document.querySelectorAll('[data-block]').forEach((b) => { b.hidden = !shows(b.dataset.block); });
  document.querySelectorAll('.now').forEach((g) => {
    const left = [...g.children].filter((b) => !b.hidden).length;
    g.hidden = !left;
    g.classList.toggle('one', left === 1);
  });
  // 머리말과 전체 일정은 바탕이 되는 메뉴를 숨기면 함께 숨깁니다.
  if (!shows(PAGE === '보호자' ? 'dates' : 'next')) $('#sign').hidden = true;
  $('#lead').hidden = !shows(STAFF ? 'week' : PAGE === '보호자' ? 'dates' : 'next');
  if (!shows(PAGE === '보호자' ? 'dates' : 'next')) $('#year').hidden = true;
}
function show(next) {
  if (!data && !STAFF) openArea = next.areas[0]?.id || '';
  data = next;
  done = new Set(data.done);
  for (const [id, on] of changed) if (on) done.add(id); else done.delete(id);
  site = dressSite(data.site || {});
  $('#head').textContent = site.heads[PAGE];
  drawCaution();
  if (STAFF) drawWho();
  else {
    const given = data.site?.schools, text = JSON.stringify([given, site.schoolNote]);
    if (text !== schoolText) { // 학교 목록이 바뀐 때만 다시 그려 펼쳐 둔 것이 접히지 않게 합니다
      schoolText = text;
      schools = given ? given.filter((s) => !s.hidden) : SCHOOLS;
      kinds = [...new Set([...KINDS, ...schools.map((s) => s.kind)])].filter((k) => schools.some((s) => s.kind === k));
      if (!kinds.includes(kind)) kind = '';
      if (PAGE === '보호자') drawKinds(); else drawSchools();
    }
  }
  account();
  draw();
}
$('#search').addEventListener('input', () => { if (data) draw(); });

// ---------- 내 계정 ----------
function account() {
  const button = $('#account');
  button.textContent = data.me.name + (data.me.school ? ` (${data.me.school})` : '');
  if (STAFF) $('#manage').hidden = !data.manager;
  if (!preview) $('#views').replaceChildren(...Object.keys(PAGES).filter((r) => r !== PAGE && (r !== '교직원' || data.me.role === '교직원')).map((r) => el('a', { href: PAGES[r] }, `${r} 화면 보기`)));
  if (preview) { button.disabled = true; $('.admin-link').hidden = true; return; }
  button.onclick = () => {
    const error = el('p', { class: 'error', role: 'alert', hidden: true }), submit = el('button', { class: 'btn main' }, '핀번호 바꾸기');
    const pin = (label, name, auto, digits = '4') => el('label', { class: 'field' }, el('span', {}, label), el('input', { name, class: 'pin', type: 'password', inputmode: 'numeric', maxlength: digits.slice(-1), pattern: `\\d{${digits}}`, required: true, autocomplete: auto }));
    const form = el('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        const f = new FormData(form);
        error.hidden = true;
        submit.disabled = true;
        try {
          if (f.get('newPin') !== f.get('again')) throw new Error('새 핀번호가 서로 다릅니다.');
          await api('pin', { pin: f.get('pin'), newPin: f.get('newPin') });
          d.close();
          toast('핀번호를 바꿨습니다. 다른 기기에서는 다시 로그인해야 합니다.');
        } catch (err) { error.textContent = err.message; error.hidden = false; } finally { submit.disabled = false; }
      },
    },
    el('p', { class: 'hint' }, '핀번호를 바꾸면 다른 기기의 자동 접속이 모두 해제됩니다.'),
    pin('지금 핀번호', 'pin', 'current-password', '4,6'), pin('새 핀번호(숫자 4자리)', 'newPin', 'new-password'), pin('한 번 더', 'again', 'new-password'), error,
    el('div', { class: 'actions' },
      el('button', { type: 'button', class: 'btn danger left', onclick: async () => { try { await api('logout'); } catch (err) { if (err.status !== 401) { toast(err.message); return; } } session.forget(); admin.token = ''; location.href = 'index.html'; } }, '이 기기에서 로그아웃'),
      data.me.role !== '교직원' && el('button', { type: 'button', class: 'btn', onclick: () => { d.close(); leaveForm(); } }, '탈퇴'),
      el('button', { type: 'button', class: 'btn', onclick: () => d.close() }, '닫기'), submit), window.appInstall?.('btn wide-btn'));
    const d = dialog(`${data.me.name} 님`, form);
  };
}

function leaveForm() {
  const error = el('p', { class: 'error', role: 'alert', hidden: true }), input = el('input', { class: 'pin', type: 'password', inputmode: 'numeric', maxlength: 4, pattern: '\\d{4}', required: true, autocomplete: 'current-password' });
  const d = dialog('회원 탈퇴', el('form', { onsubmit: async (e) => { e.preventDefault(); try { await api('leave', { pin: input.value }); session.forget(); location.href = 'index.html'; } catch (err) { error.textContent = err.message; error.hidden = false; } } },
    el('p', {}, '이름과 완료 표시가 바로 지워지며 되돌릴 수 없습니다. 계속하려면 핀번호를 입력해 주세요.'), el('label', { class: 'field' }, el('span', {}, '핀번호'), input), error,
    el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn', onclick: () => d.close() }, '취소'), el('button', { class: 'btn danger' }, '탈퇴하기'))));
}

// ---------- 하단 안내: 세 페이지에 똑같이 나옵니다 ----------
const caution = el('aside', { class: 'caution', 'aria-labelledby': 'caution' });
$('.foot').prepend(caution);
function drawCaution() { caution.replaceChildren(
  el('h2', { id: 'caution' }, '꼭 확인해 주세요'),
  el('p', {}, `${site.caution} `, el('strong', {}, site.cautionBold)),
  el('a', { href: site.cautionUrl, ...external }, site.cautionName)); }
drawCaution();

// ---------- 시작 ----------
const leave = () => { if (preview) admin.token = ''; else session.clear(); location.replace(preview ? 'admin.html' : `index.html?role=${encodeURIComponent(session.saved?.role || PAGE)}`); };
if (!(preview ? admin.token : session.token)) leave();
else {
  // 자동 접속 기기에서는 지난번 화면을 먼저 보여 주고, 새 내용이 있으면 바꿉니다.
  const last = preview ? null : session.homeOf(PAGE);
  if (last) show(last);
  const refresh = async () => { try {
    const fresh = await api('home', { page: PAGE });
    if (JSON.stringify(fresh) !== JSON.stringify(data)) show(fresh);
    if (!preview) { data.done = [...done]; session.lastHome = data; }
  } catch (e) {
    if (e.status === 401) leave();
    else if (e.status === 403 && !preview) location.replace('index.html');
    else if (data) toast('새 내용을 받지 못해 지난번 화면을 보여 드립니다.');
    else $('#empty').textContent = e.message;
  } };
  refresh();
  onReturn(refresh);
}
