import { $, addDays, admin, api, dialog, el, lastDay, period, preview, session, short, toast, wholeMonths } from './common.js';

const external = { target: '_blank', rel: 'noopener noreferrer' };
const plain = (s) => String(s).normalize('NFC').toLowerCase().replace(/\s/g, '');
const WHO = 'cheonan-goip-who';
let data = null, openArea = '', done = new Set();

const allTasks = () => data.areas.flatMap((a) => a.tasks);
const byDate = (a, b) => (a.start || '9').localeCompare(b.start || '9') || lastDay(a).localeCompare(lastDay(b));
const mine = (t) => !$('#who').value || t.who === '전체' || t.who === $('#who').value;
const isNew = (d) => d && (Date.parse(data.today) - Date.parse(d)) / 864e5 < 7;

// ---------- 할 일과 일정 ----------
function check(t) {
  const box = el('input', {
    type: 'checkbox', checked: done.has(t.id), disabled: preview, 'aria-label': `${t.title} 완료`,
    onchange: async () => {
      const on = box.checked;
      mark(t.id, on);
      try { await api('done', { id: t.id, on }); remember(); } catch (e) { mark(t.id, !on); toast(e.message); }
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
    el('small', {}, `${period(t)}${t.kind === 'todo' && t.who !== '전체' ? ` · ${t.who}` : ''}`));
}
function showTask(t) {
  const ref = refOf(t), part = (name, value) => value && [el('dt', {}, name), el('dd', {}, value)];
  const d = dialog(t.title, el('div', {},
    el('dl', { class: 'detail' }, part('시기', period(t)), t.kind === 'todo' && part('담당', t.who), part('나이스 메뉴', t.path), part('참고', t.note),
      ref && part('관련 자료', el('a', { href: ref.url, ...external }, ref.name))),
    el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn main', onclick: () => d.close() }, '닫기'))));
}
function drawTasks() {
  const mon = addDays(data.today, -((new Date(data.today).getUTCDay() + 6) % 7)), sun = addDays(mon, 6);
  const dated = allTasks().filter((t) => t.start && mine(t)).sort(byDate);
  const now = dated.filter((t) => t.start <= sun && lastDay(t) >= mon);
  // 날짜가 정해진 것을 먼저, "11월"처럼 달로만 적힌 것을 뒤에 둡니다.
  const week = [...now.filter((t) => !wholeMonths(t)), ...now.filter(wholeMonths)];
  $('#week-range').textContent = `${short(mon)}~${short(sun)}`;
  $('#week').replaceChildren(...(week.length ? week.map(taskRow) : [el('li', { class: 'none' }, '이번 주에 등록된 일이 없습니다.')]));
  const next = dated.filter((t) => t.start > sun).slice(0, 5);
  $('#next').replaceChildren(...(next.length ? next.map(taskRow) : [el('li', { class: 'none' }, '예정된 일정이 없습니다.')]));
  if (!$('#year').hidden) drawYear();
}
function drawYear() {
  const months = new Map();
  for (const t of allTasks().filter(mine).sort(byDate)) { const k = t.start ? `${t.start.slice(0, 4)}년 ${+t.start.slice(5, 7)}월` : '시기 미정'; months.set(k, [...(months.get(k) || []), t]); }
  $('#year').replaceChildren(el('div', { class: 'box-head' }, el('h2', {}, '전체 일정')),
    el('div', { class: 'months' }, [...months].map(([k, list]) => el('section', {}, el('h3', {}, k), el('ul', { class: 'tasks' }, list.map(taskRow))))));
}
$('#who').value = localStorage.getItem(WHO) || '';
$('#who').addEventListener('change', (e) => { localStorage.setItem(WHO, e.target.value); drawTasks(); });
$('#all').addEventListener('click', (e) => {
  const show = $('#year').hidden;
  $('#year').hidden = !show;
  e.currentTarget.textContent = show ? '전체 일정 접기' : '전체 일정 보기';
  e.currentTarget.setAttribute('aria-expanded', show);
  if (show) { drawYear(); $('#year').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
});

// ---------- 분야별 자료 ----------
function linkRow(l) {
  return el('a', { class: 'link', href: l.url, ...external },
    el('strong', {}, l.name, isNew(l.updated) && el('span', { class: 'tag' }, '새로 바뀜')),
    (l.about || l.year || l.updated) && el('small', {}, [l.about, l.year, l.updated && `${short(l.updated)} 수정`].filter(Boolean).join(' · ')));
}
const faqRow = (f) => el('details', { class: 'faq' }, el('summary', {}, f.q), el('p', {}, f.a || '답을 준비하고 있습니다.'), f.checked && el('small', {}, `확인: ${f.checked}`));
function drawAreas() {
  const cards = [];
  data.areas.forEach((a, i) => {
    const on = a.id === openArea, count = a.links.length + a.faqs.length;
    cards.push(el('button', { type: 'button', class: `area c${i % 6}`, 'aria-expanded': String(on), onclick: () => { openArea = on ? '' : a.id; drawAreas(); $(`[data-area="${a.id}"]`)?.focus(); }, 'data-area': a.id },
      el('strong', {}, a.name), el('span', {}, a.about), el('small', {}, count ? `${count}건` : '준비 중')));
    if (on) cards.push(el('section', { class: `area-body c${i % 6}` },
      a.links.length > 0 && el('div', { class: 'links' }, a.links.map(linkRow)), a.faqs.map(faqRow),
      !count && el('p', { class: 'hint' }, '아직 등록된 자료가 없습니다.'),
      a.managers.length > 0 && el('p', { class: 'hint' }, `담당: ${a.managers.join(', ')}`)));
  });
  $('#areas').replaceChildren(...cards);
}

// ---------- 검색 ----------
function drawFound(query) {
  const q = plain(query), hit = (...s) => plain(s.join(' ')).includes(q), out = [];
  for (const a of data.areas) {
    const links = a.links.filter((l) => hit(l.name, l.about, a.name)), tasks = a.tasks.filter((t) => hit(t.title, t.path, t.note)).sort(byDate), faqs = a.faqs.filter((f) => hit(f.q, f.a));
    if (links.length + tasks.length + faqs.length) out.push(el('section', { class: 'box' }, el('div', { class: 'box-head' }, el('h2', {}, a.name)),
      links.length > 0 && el('div', { class: 'links' }, links.map(linkRow)), tasks.length > 0 && el('ul', { class: 'tasks' }, tasks.map(taskRow)), faqs.map(faqRow)));
  }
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
}
function show(next) {
  data = next;
  done = new Set(data.done);
  account();
  draw();
}
$('#search').addEventListener('input', () => { if (data) draw(); });

// ---------- 내 계정 ----------
function account() {
  const button = $('#account');
  button.textContent = data.me.name + (data.me.school ? ` (${data.me.school})` : '');
  $('#manage').hidden = !data.manager;
  if (preview) { button.disabled = true; $('.admin-link').hidden = true; return; }
  button.onclick = () => {
    const error = el('p', { class: 'error', role: 'alert', hidden: true }), submit = el('button', { class: 'btn main' }, 'PIN 바꾸기');
    const pin = (label, name, auto) => el('label', { class: 'field' }, el('span', {}, label), el('input', { name, class: 'pin', type: 'password', inputmode: 'numeric', maxlength: 6, pattern: '\\d{6}', required: true, autocomplete: auto }));
    const form = el('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        const f = new FormData(form);
        error.hidden = true;
        submit.disabled = true;
        try {
          if (f.get('newPin') !== f.get('again')) throw new Error('새 PIN이 서로 다릅니다.');
          await api('pin', { pin: f.get('pin'), newPin: f.get('newPin') });
          d.close();
          toast('PIN을 바꿨습니다. 다른 기기에서는 다시 로그인해야 합니다.');
        } catch (err) { error.textContent = err.message; error.hidden = false; } finally { submit.disabled = false; }
      },
    },
    el('p', { class: 'hint' }, 'PIN을 바꾸면 다른 기기의 자동 접속이 모두 해제됩니다.'),
    pin('현재 PIN', 'pin', 'current-password'), pin('새 PIN', 'newPin', 'new-password'), pin('새 PIN 다시 입력', 'again', 'new-password'), error,
    el('div', { class: 'actions' },
      el('button', { type: 'button', class: 'btn danger left', onclick: async () => { try { await api('logout'); } catch (err) { if (err.status !== 401) { toast(err.message); return; } } session.clear(); admin.token = ''; location.href = 'login.html'; } }, '이 기기에서 로그아웃'),
      el('button', { type: 'button', class: 'btn', onclick: () => d.close() }, '닫기'), submit));
    const d = dialog(`${data.me.name} 님`, form);
  };
}

// ---------- 시작 ----------
const leave = () => { if (preview) admin.token = ''; else session.clear(); location.replace(preview ? 'admin.html' : 'login.html'); };
if (!(preview ? admin.token : session.token)) leave();
else {
  // 자동 접속 기기에서는 지난번 화면을 먼저 보여 주고, 새 내용이 있으면 바꿉니다.
  const last = preview ? null : session.lastHome;
  if (last) show(last);
  try {
    const fresh = await api('home');
    if (JSON.stringify(fresh) !== JSON.stringify(data)) show(fresh);
    if (!preview) session.lastHome = fresh;
  } catch (e) {
    if (e.status === 401) leave();
    else if (last) toast(e.message);
    else $('#empty').textContent = e.message;
  }
}
