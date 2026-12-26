import { $, PAGES, SITE, addDays, admin, api, dialog, el, onReturn, period, session, siteOf, toast, wholeMonths } from './common.js';
import { KINDS, SCHOOLS } from './schools.js';
import { qrSvg } from './qr.js';

const app = $('#app');
const newId = () => `i${crypto.randomUUID().slice(0, 8)}`;
const when = (ms) => (ms ? new Date(ms).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' }) : '-');
let state = null, tab = 'screen', areaId = '', saving = Promise.resolve();
const area = () => state.areas.find((a) => a.id === areaId) || state.areas[0];

// 30분이 지나 로그아웃되면 어디서든 로그인 화면으로 돌아갑니다.
async function call(action, body) {
  try { return await api(action, body); } catch (e) {
    if (e.status === 401 && !/login$|enter$/.test(action)) { document.querySelectorAll('dialog').forEach((d) => d.close()); admin.token = ''; showLogin(state ? '시간이 지나 로그아웃되었습니다. 다시 로그인해 주세요.' : ''); state = null; }
    throw e;
  }
}
const attempt = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message); } };
// 처리하는 동안 버튼을 잠가 두 번 눌리지 않게 합니다.
const button = (label, onclick, cls = '') => el('button', { type: 'button', class: `btn ${cls}`, onclick: async (e) => {
  const b = e.currentTarget, work = onclick(e);
  if (!work?.then) return;
  b.disabled = true; b.classList.add('busy');
  try { await work; } finally { b.disabled = false; b.classList.remove('busy'); }
} }, label);

// ---------- 로그인 ----------
// 교직원으로 로그인한 기기라면 부관리자(핀번호)로, 아니면 총관리자(비밀번호)로 들어갑니다.
function showLogin(message = '', manager = !!session.token) {
  document.body.className = 'gate';
  const error = el('p', { class: 'error', role: 'alert', hidden: !message }, message);
  const input = manager ? el('input', { class: 'pin', type: 'password', inputmode: 'numeric', pattern: '\\d{4,6}', maxlength: 6, autocomplete: 'current-password', required: true }) : el('input', { type: 'password', autocomplete: 'current-password', required: true });
  const who = (label, value) => el('button', { type: 'button', class: 'btn', 'aria-pressed': String(manager === value), onclick: () => showLogin('', value) }, label);
  app.replaceChildren(el('main', { class: 'gate-box' },
    el('h1', { class: 'gate-title' }, '천안고입지원단'), el('p', { class: 'school' }, '관리자 화면'),
    el('div', { class: 'gate-switch' }, who('부관리자', true), who('총관리자', false)),
    manager && !session.token ? el('p', { class: 'hint' }, '부관리자는 ', el('a', { href: 'index.html?role=교직원' }, '메인 페이지에서 교직원으로 로그인'), '한 뒤 이 화면을 다시 열어 주세요.')
      : el('form', {
        onsubmit: async (e) => {
          e.preventDefault();
          const submit = e.target.querySelector('button');
          submit.disabled = true; submit.textContent = '확인하는 중…';
          try {
            const res = manager ? await api('admin/enter', { pin: input.value }) : await api('admin/login', { password: input.value });
            admin.token = res.admin;
            tab = 'screen';
            start(res.state);
          } catch (err) { error.textContent = err.message; error.hidden = false; } finally { submit.disabled = false; submit.textContent = '들어가기'; }
        },
      }, el('label', { class: 'field' }, el('span', {}, manager ? '내 핀번호' : '총관리자 비밀번호'), input), error, el('button', { class: 'btn main' }, '들어가기'))));
  input.focus();
}

// ---------- 틀 ----------
const TABS = { screen: ['화면 관리', screenTab], menu: ['페이지별 메뉴', menuTab], site: ['사이트 내용', siteTab], users: ['회원', usersTab], logs: ['접속 기록', logsTab], backup: ['백업', backupTab] };
// 저장하지 못한 채 로그아웃되면 이 창에 잠시 두었다가, 다시 로그인하면 이어서 저장합니다.
const LEFT = 'cheonan-goip-unsaved';
const leftOver = () => { try { return JSON.parse(sessionStorage.getItem(LEFT)) || {}; } catch { return {}; } };
function keepLeft(id, rev, content) { try { const all = leftOver(); sessionStorage.setItem(LEFT, JSON.stringify({ ...all, [id]: { rev: all[id]?.rev ?? rev, content } })); } catch { /* 저장 공간 부족 */ } }
function start(given) {
  state = given;
  const left = leftOver(), again = state.areas.filter((a) => left[a.id]?.rev === a.rev);
  sessionStorage.removeItem(LEFT);
  again.forEach((a) => { a.content = left[a.id].content; });
  if (again.length) setTimeout(() => { again.forEach((a) => save(a)); toast('로그아웃되기 전에 바꾼 내용을 이어서 저장했습니다.'); });
  if (!state.areas.some((a) => a.id === areaId)) areaId = state.areas[0]?.id || '';
  document.body.className = '';
  const tabs = Object.entries(TABS).filter(([k]) => state.all || k === 'screen');
  app.replaceChildren(
    el('header', { class: 'top' }, el('div', { class: 'top-in' },
      el('a', { class: 'brand', href: 'admin.html' }, '천안고입지원단'), el('span', {}, state.all ? '총관리자' : `부관리자 ${state.who}`),
      el('nav', {}, el('a', { href: 'index.html', target: '_blank' }, '웹페이지'), el('button', { type: 'button', onclick: attempt(async () => { await saving; await api('admin/logout'); admin.token = ''; state = null; lastUsers = null; menuDrafts = {}; showLogin(); }) }, '나가기')))),
    el('main', { class: 'wrap' }, tabs.length > 1 && el('div', { class: 'tabs', role: 'tablist' }, tabs.map(([k, [name]]) => el('button', { type: 'button', role: 'tab', 'data-tab': k, onclick: () => openTab(k) }, name))), el('div', { id: 'view' })));
  openTab(tab);
}
const reload = async () => start(await call('admin/state'));
function openTab(name) {
  tab = name;
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', b.dataset.tab === name);
  $('#view').replaceChildren(el('p', { class: 'empty' }, '불러오는 중입니다…'));
  attempt(TABS[name][1])();
}

// ---------- 저장과 게시 ----------
// 바꾸면 바로 '작업본'에 저장되고, 게시를 눌러야 웹페이지에 나갑니다. 분야마다 따로 저장하고 게시합니다.
function save(a = area()) {
  a.changed = true;
  const content = structuredClone(a.content);
  // 저장에 성공했으면 true를 돌려줍니다.
  const work = saving.then(async () => {
    if (!state) { if (leftOver()[a.id]) keepLeft(a.id, a.rev, content); return false; } // 앞의 저장에서 로그아웃됐으면 더 나중 내용으로 바꿔 둡니다
    const rev = a.rev, send = async () => { a.rev = (await call('admin/draft', { area: a.id, content, rev })).rev; return true; };
    try { return await send(); } catch (e) {
      if (e.status === 401) { keepLeft(a.id, rev, content); return false; }
      if (!e.status || e.status >= 500) try { // 연결이 끊겼으면 저장됐는지 확인하고, 안 됐으면 한 번 더 저장합니다
        const now = (await call('admin/state')).areas.find((x) => x.id === a.id)?.rev;
        if (now === rev + 1) { a.rev = now; return true; }
        if (now === rev) return await send();
      } catch { /* 아래에서 안내 */ }
      toast(e.message);
      await reload().catch(() => toast('저장하지 못했습니다. 인터넷 연결을 확인하고 새로 고쳐 주세요.'));
      return false;
    }
  });
  saving = work;
  screenTab();
  return work;
}
const after = (action, message) => async (body) => { await saving; start((await call(action, body)).state); toast(message); };
const publishArea = after('admin/publish', '웹페이지에 게시했습니다.');
const revertArea = after('admin/revert', '되돌렸습니다.');
function bar(a) {
  const go = button('게시', attempt(async () => { await saving; await publishArea({ area: area().id, rev: area().rev }); }), 'main');
  go.disabled = !a.changed;
  return el('div', { class: 'bar' },
    el('span', { class: `state ${a.changed ? 'dirty' : ''}` }, a.changed ? '아직 게시하지 않은 변경 내용이 있습니다' : '웹페이지와 같은 상태입니다'),
    button('이전 내용', () => showVersions(a)), button('미리보기', () => openPreview()), go);
}
const openPreview = attempt(async (role) => {
  await saving;
  const frame = el('iframe', { title: '미리보기' }), box = el('div', { class: 'preview' }, frame);
  const tabs = Object.keys(PAGES).map((r) => el('button', { type: 'button', class: 'btn small', onclick: () => go(r) }, r));
  const go = (r) => { frame.src = `${PAGES[r]}?preview=1`; tabs.forEach((b) => b.setAttribute('aria-pressed', String(b.textContent === r))); };
  go(role || area()?.audience[0] || '교직원');
  const d = dialog('미리보기', el('div', {}, el('div', { class: 'pills' }, tabs), box, el('div', { class: 'actions' },
    button('PC', () => box.classList.remove('phone')), button('휴대전화', () => box.classList.add('phone')), button('닫기', () => d.close(), 'main'))));
  d.style.width = 'min(1200px, calc(100vw - 32px))';
});
function showVersions(a) {
  const d = dialog(`${a.name}: 이전에 게시한 내용`, el('div', {},
    a.versions.length ? a.versions.map((v, i) => el('div', { class: 'row' }, el('span', { class: 'open' }, when(v.at), el('small', {}, `${v.who} · ${v.note}${i === 0 ? ' · 현재 화면' : ''}`)),
      i > 0 && button('되돌리기', attempt(async () => { if (!confirm('이 분야의 화면을 이 상태로 바로 되돌릴까요? 게시하지 않은 변경 내용은 사라집니다.')) return; d.close(); await revertArea({ area: a.id, id: v.id }); }), 'small'))) : el('p', { class: 'hint' }, '아직 게시한 내용이 없습니다.'),
    el('div', { class: 'actions' }, button('닫기', () => d.close(), 'main'))));
}

// ---------- 공통 입력 창 ----------
function field(label, name, value, { options, rows, ...rest } = {}, hint) {
  value ??= '';
  const input = options ? el('select', { name }, options.map(([v, t]) => el('option', { value: v, selected: v === value }, t)))
    : rows ? el('textarea', { name, rows, value, ...rest }) : el('input', { name, value, ...rest });
  return el('label', { class: 'field' }, el('span', {}, label), input, hint && el('small', {}, hint));
}
const tick = (label, name, checked, props = {}) => el('label', { class: 'check' }, el('input', { type: 'checkbox', name, checked, ...props }), el('span', {}, label));
function editor(title, fields, onsave, ondelete) {
  const error = el('p', { class: 'error', role: 'alert', hidden: true }), submit = el('button', { class: 'btn main' }, '확인');
  const form = el('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      submit.disabled = true;
      try { await onsave(Object.fromEntries(new FormData(form)), new FormData(form)); d.close(); } catch (err) { error.textContent = err.message; error.hidden = false; } finally { submit.disabled = false; }
    },
  }, fields, error, el('div', { class: 'actions' },
    ondelete && button('삭제', () => { if (confirm('삭제할까요?')) { ondelete(); d.close(); } }, 'danger left'), button('취소', () => d.close()), submit));
  const d = dialog(title, form);
  return d;
}
function checkUrl(v, required) {
  if (!v && !required) return '';
  try { const u = new URL(v); if (/^https?:$/.test(u.protocol)) return v; } catch { /* 아래에서 안내 */ }
  throw new Error('https://로 시작하는 주소를 입력해 주세요.');
}
function checkRange(f) { if (f.end && !f.start) throw new Error('시작일을 먼저 입력해 주세요.'); if (f.end && f.start > f.end) throw new Error('종료일이 시작일보다 빠릅니다.'); }
const put = (arr, old, next, first) => { if (old) arr[arr.indexOf(old)] = next; else if (first) arr.unshift(next); else arr.push(next); };
const drop = (arr, x) => () => { arr.splice(arr.indexOf(x), 1); save(); };

// ---------- 목록 한 줄: 끌어 놓거나 화살표로 순서를 바꿉니다 ----------
let dragged = null;
function row(arr, x, title, info, edit, ordered = true) {
  const i = arr.indexOf(x), step = (n) => () => { const j = i + n; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; save(); };
  const node = el('div', { class: `row ${x.hidden ? 'off' : ''}`, draggable: ordered ? 'true' : null },
    el('button', { type: 'button', class: 'open', onclick: () => edit(x) }, title, el('small', {}, [x.hidden && '숨김', info].filter(Boolean).join(' · '))),
    ordered && [el('button', { type: 'button', class: 'icon', 'aria-label': `${title} 위로`, onclick: step(-1) }, '▲'), el('button', { type: 'button', class: 'icon', 'aria-label': `${title} 아래로`, onclick: step(1) }, '▼')]);
  return ordered ? sortable(node, arr, x, title, save) : node;
}
function sortable(node, arr, x, title, commit) {
  node.addEventListener('dragstart', (e) => { dragged = { arr, x }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', title); });
  node.addEventListener('dragend', () => { dragged = null; });
  node.addEventListener('dragover', (e) => { if (dragged?.arr === arr) { e.preventDefault(); node.classList.add('over'); } });
  node.addEventListener('dragleave', () => node.classList.remove('over'));
  node.addEventListener('drop', (e) => {
    if (dragged?.arr !== arr) return;
    e.preventDefault();
    const moving = dragged.x;
    dragged = null;
    if (moving === x) { node.classList.remove('over'); return; }
    arr.splice(arr.indexOf(moving), 1);
    arr.splice(arr.indexOf(x), 0, moving);
    commit();
  });
  return node;
}

// ---------- 화면 관리 ----------
function editNotice(n) {
  const arr = area().content.notices;
  editor(n ? '공지 수정' : '공지 추가', [
    field('내용', 'title', n?.title, { required: true, maxlength: 200 }),
    field('주소(선택)', 'url', n?.url, { type: 'url', placeholder: 'https://' }),
    el('div', { class: 'pair' }, field('게시 시작일(선택)', 'start', n?.start, { type: 'date' }), field('게시 종료일(선택)', 'end', n?.end, { type: 'date' })),
    el('p', { class: 'hint' }, '종료일이 지나면 자동으로 내려갑니다.'),
  ], (f) => {
    if (f.start && f.end && f.start > f.end) throw new Error('종료일이 시작일보다 빠릅니다.');
    put(arr, n, { id: n?.id || newId(), title: f.title.trim(), url: checkUrl(f.url.trim()), start: f.start, end: f.end }, true);
    save();
  }, n && drop(arr, n));
}
function noticeState(n) {
  if (n.end && n.end < state.today) return '게시 종료';
  if (n.start && n.start > state.today) return `${n.start} 게시 예정`;
  return n.end ? `${n.end}까지 게시` : '계속 게시';
}
function editLink(l) {
  const a = area();
  editor(l ? '자료 수정' : '자료 추가', [
    field('제목', 'name', l?.name, { required: true, maxlength: 80 }),
    field('주소', 'url', l?.url, { type: 'url', required: true, placeholder: 'https://' }),
    field('설명(선택)', 'about', l?.about, { maxlength: 200 }),
    el('div', { class: 'pair' }, field('학년도(선택)', 'year', l?.year, { maxlength: 20, placeholder: '2028학년도' }),
      state.areas.length > 1 && field('분야', 'area', a.id, { options: state.areas.map((x) => [x.id, x.name]) })),
    tick('"새로 바뀜" 표시를 7일간 붙이기', 'mark', !l), tick('웹페이지에서 숨기기', 'hidden', l?.hidden),
    tick('이 자료에 학생 정보가 없음을 확인했습니다', 'safe', false, { required: true }),
  ], async (f) => {
    const next = { id: l?.id || newId(), name: f.name.trim(), url: checkUrl(f.url.trim(), true), about: f.about.trim(), year: f.year.trim(), hidden: !!f.hidden, updated: f.mark ? state.today : l?.updated || '' };
    const target = state.areas.find((x) => x.id === f.area) || a;
    if (target === a) put(a.content.links, l, next);
    else { // 옮길 분야에 저장된 것을 확인한 뒤에만 원래 분야에서 뺍니다
      target.content.links.push(next);
      if (!(await save(target)) || !l) return;
      a.content.links.splice(a.content.links.indexOf(l), 1);
    }
    save(a);
  }, l && drop(a.content.links, l));
}
function editTask(t) {
  const a = area(), refs = state.areas.flatMap((x) => x.content.links.map((l) => [l.id, l.name]));
  if (t?.ref && !refs.some(([id]) => id === t.ref)) refs.unshift([t.ref, '(다른 분야의 자료)']);
  editor(t ? '할 일·일정 수정' : '할 일·일정 추가', [
    field('제목', 'title', t?.title, { required: true, maxlength: 100 }),
    el('div', { class: 'pair' }, field('종류', 'kind', t?.kind || 'todo', { options: [['todo', '할 일(완료 표시)'], ['event', '일정(날짜 안내)']] }), field('담당', 'who', t?.who || '전체', { options: [...new Set(['전체', ...siteOf(state.site).who, t?.who || '전체'])].map((x) => [x, x]) }),
      field('시작일', 'start', t?.start, { type: 'date' }), field('종료일(선택)', 'end', t?.end, { type: 'date' })),
    el('p', { class: 'hint' }, '1일부터 말일까지로 넣으면 "3월"처럼 표시됩니다. 비워 두면 "시기 미정"입니다.'),
    field('나이스 메뉴(선택)', 'path', t?.path, { rows: 2, maxlength: 500 }), field('참고(선택)', 'note', t?.note, { rows: 3, maxlength: 1500 }),
    field('관련 자료(선택)', 'ref', t?.ref || '', { options: [['', '없음'], ...refs] }), tick('웹페이지에서 숨기기', 'hidden', t?.hidden),
  ], (f) => {
    checkRange(f);
    put(a.content.tasks, t, { id: t?.id || newId(), kind: f.kind, title: f.title.trim(), start: f.start, end: f.end, who: f.who, path: f.path.trim(), note: f.note.trim(), ref: f.ref, hidden: !!f.hidden });
    save();
  }, t && drop(a.content.tasks, t));
}
// 새 학년도 준비: 요일이 맞도록 364일 뒤로 옮기고, 달 전체인 것은 다음 해 같은 달로 옮깁니다.
function nextYear() {
  const a = area(), dates = a.content.tasks.flatMap((t) => [t.start, t.end]).filter(Boolean).sort();
  if (!dates.length) { toast('날짜가 있는 일정이 없습니다.'); return; }
  if (dates[0] > addDays(state.today, 150) && !confirm(`가장 이른 날짜가 ${dates[0]}입니다. 이미 다음 해로 옮긴 것 같습니다.\n그래도 한 해 더 옮길까요?`)) return;
  if (!confirm(`"${a.name}"의 할 일과 일정 ${a.content.tasks.length}건을 다음 해로 옮길까요?\n지금 날짜: ${dates[0]} ~ ${dates.at(-1)}\n요일은 그대로 두고 날짜를 옮기므로, 게시하기 전에 실제 날짜를 확인해 주세요. 회원들의 완료 표시는 새로 시작합니다.`)) return;
  const month = (d, last) => { const y = +d.slice(0, 4) + 1, m = +d.slice(5, 7); return last ? new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) : `${y}${d.slice(4)}`; };
  a.content.tasks = a.content.tasks.map((t) => {
    const whole = t.start && wholeMonths(t), shift = (d, last) => (!d ? '' : whole ? month(d, last) : addDays(d, 364));
    return { ...t, id: newId(), start: shift(t.start, false), end: shift(t.end, true) };
  });
  save();
}
function editFaq(q) {
  const arr = area().content.faqs;
  editor(q ? '질문 수정' : '질문 추가', [
    field('질문', 'q', q?.q, { required: true, maxlength: 200 }), field('답', 'a', q?.a, { rows: 7, maxlength: 3000 }),
    field('확인한 사람과 날짜(선택)', 'checked', q?.checked, { maxlength: 60, placeholder: '장학사 확인, 2027.3.2.' }), tick('웹페이지에서 숨기기', 'hidden', q?.hidden),
    el('p', { class: 'hint' }, '학생을 알아볼 수 있는 내용은 넣지 마세요.'),
  ], (f) => { put(arr, q, { id: q?.id || newId(), q: f.q.trim(), a: f.a.trim(), checked: f.checked.trim(), hidden: !!f.hidden }); save(); }, q && drop(arr, q));
}
const areaAct = async (body) => { await saving; start((await call('admin/area', body)).state); };
function editArea(a, page = '교직원') {
  const boxes = state.members.sort((x, y) => x.name.localeCompare(y.name, 'ko')).map((m) => el('label', {}, el('input', { type: 'checkbox', name: 'managers', value: m.id, checked: a?.managers.includes(m.id) }), el('span', {}, m.name)));
  const d = editor(a ? '분야 설정' : '분야 추가', [
    field('분야 이름', 'name', a?.name, { required: true, maxlength: 30 }), field('짧은 설명', 'about', a?.about, { maxlength: 60 }),
    el('div', { class: 'field' }, el('span', {}, '보여 줄 페이지'), el('div', { class: 'ticks' }, Object.keys(PAGES).map((r) => tick(r, 'audience', a ? a.audience.includes(r) : r === page, { value: r })))),
    el('div', { class: 'field' }, el('span', {}, '부관리자(가입을 마친 교직원)'), boxes.length ? [el('input', { type: 'search', placeholder: '성명이나 학교로 찾기', 'aria-label': '회원 찾기', oninput: (e) => boxes.forEach((b) => { b.hidden = !b.textContent.includes(e.target.value.trim()); }) }), el('div', { class: 'people' }, boxes)] : el('small', {}, '교직원이 가입하면 여기에서 고를 수 있습니다.')),
    el('p', { class: 'hint' }, '분야 설정은 확인을 누르면 바로 반영됩니다.'),
  ], async (f, data) => { await areaAct({ op: 'save', id: a?.id, name: f.name, about: f.about, managers: data.getAll('managers'), audience: data.getAll('audience') }); toast('저장했습니다.'); });
  if (a) d.querySelector('.actions').prepend(button('분야 삭제', attempt(async () => {
    if (!confirm(`"${a.name}" 분야와 그 안의 자료를 모두 삭제할까요?\n되돌릴 수 없습니다. 필요하면 먼저 백업을 내려받아 주세요.`)) return;
    d.close();
    await areaAct({ op: 'delete', id: a.id });
    toast('삭제했습니다.');
  }), 'danger left'));
}
async function publishAll() {
  await saving;
  const list = state.areas.filter((x) => x.changed).map((x) => ({ area: x.id, rev: x.rev }));
  let last;
  try { last = await call('admin/publish/all', { areas: list }); } catch (e) {
    if (e.status !== 404) throw e;
    for (const x of list) last = await call('admin/publish', x); // 서버 코드가 예전 것일 때
  }
  start(last.state);
  toast('모두 게시했습니다.');
}
function screenTab() {
  if (tab !== 'screen') return;
  const a = area();
  if (!a) { $('#view').replaceChildren(el('section', { class: 'panel' }, el('p', {}, '아직 분야가 없습니다. 백업 탭에서 초기자료를 불러오거나 분야를 추가해 주세요.'), el('div', { class: 'actions' }, button('분야 추가', () => editArea(), 'main')))); return; }
  const c = a.content, panel = (title, hint, tools, items) => el('section', { class: 'panel' }, el('div', { class: 'panel-head' }, el('h2', {}, title), tools), hint && el('p', { class: 'hint' }, hint), items.length ? items : el('p', { class: 'hint' }, '등록된 내용이 없습니다.'));
  const tasks = [...c.tasks].sort((x, y) => (x.start || '9').localeCompare(y.start || '9')), changed = state.areas.filter((x) => x.changed);
  $('#view').replaceChildren(
    el('div', { class: 'area-tabs' }, state.areas.map((x) => el('button', { type: 'button', class: `btn ${x.changed ? 'changed' : ''}`, 'aria-pressed': String(x === a), onclick: () => { areaId = x.id; screenTab(); } }, x.name)),
      state.all && button('분야 추가', () => editArea(), 'small'),
      changed.length > 1 && button(`바뀐 분야 ${changed.length}개 모두 게시`, attempt(publishAll), 'small')),
    bar(a),
    ...(state.all ? [el('section', { class: 'panel' }, el('div', { class: 'panel-head' }, el('h2', {}, a.name),
      button('순서·보이기 설정', () => { menuPage = a.audience.includes(menuPage) ? menuPage : a.audience[0] || menuPage; openTab('menu'); }, 'small'), button('이름·페이지·부관리자 설정', () => editArea(a), 'small')),
      el('p', { class: 'hint' }, `${a.about ? `${a.about} / ` : ''}보이는 페이지: ${a.audience.join(', ') || '없음(숨김)'} / 부관리자: ${a.managerNames.join(', ') || '지정하지 않음'}`))] : []),
    panel('공지', '페이지 맨 위에 나옵니다.', button('공지 추가', () => editNotice(), 'small'), c.notices.map((n) => row(c.notices, n, n.title, noticeState(n), editNotice))),
    panel('자료', '제목을 누르면 수정하고, 끌어 놓으면 순서가 바뀝니다.', button('자료 추가', () => editLink(), 'small'), c.links.map((l) => row(c.links, l, l.name, [l.year, l.about].filter(Boolean).join(' · '), editLink))),
    panel('할 일과 일정', '날짜에 맞춰 자동으로 나옵니다. 학생·보호자 페이지에서는 날짜를 비운 할 일이 준비 목록에 나옵니다.', [c.tasks.length > 0 && button('다음 해로 옮기기', nextYear, 'small'), button('할 일·일정 추가', () => editTask(), 'small')], tasks.map((t) => row(c.tasks, t, t.title, `${t.start ? `${t.start.slice(0, 4)}년 ` : ''}${period(t)} · ${t.kind === 'todo' ? `할 일(${t.who})` : '일정'}`, editTask, false))),
    panel('자주 묻는 질문', '', button('질문 추가', () => editFaq(), 'small'), c.faqs.map((q) => row(c.faqs, q, q.q, q.a ? q.checked : '답 없음', editFaq))));
}

// ---------- 페이지별 메뉴 ----------
// 학생, 보호자, 교직원 페이지마다 보일 메뉴와 순서를 정합니다. 저장하면 바로 웹페이지에 반영됩니다.
const BLOCKS = {
  학생: [['todo', '나의 준비 목록', '날짜가 없는 할 일'], ['next', '다가오는 일정', '가까운 일정과 전체 일정'], ['schools', '고등학교 찾아보기', '유형별 학교 목록']],
  보호자: [['dates', '꼭 챙길 날짜', '원서 접수, 면접·예비소집, 발표'], ['todo', '자녀와 확인할 일', '날짜가 없는 할 일'], ['kinds', '학교 유형 한눈에 보기', '유형별 학교 목록']],
  교직원: [['week', '이번 주 할 일', '담임, 학년부별 업무'], ['next', '다가오는 일정', '가까운 일정과 전체 일정']],
};
let menuPage = '학생', menuDrafts = {};
function savedMenu(page) {
  const m = state.menu[page], place = (a) => (m.order.includes(a.id) ? m.order.indexOf(a.id) : 999);
  return { show: state.areas.filter((a) => a.audience.includes(page)).sort((a, b) => place(a) - place(b)).map((a) => a.id), hide: [...m.hide] };
}
const sameMenu = (a, b) => a.show.join() === b.show.join() && [...a.hide].sort().join() === [...b.hide].sort().join();
function menuTab() {
  if (tab !== 'menu') return;
  if (!state.menu) { $('#view').replaceChildren(el('section', { class: 'panel' }, el('p', {}, '구글 서버를 새 버전으로 바꾸면 쓸 수 있습니다. 설치 안내의 "구글 서버 바꾸기"를 따라 해 주세요.'))); return; }
  const page = menuPage, saved = savedMenu(page), draft = menuDrafts[page] || saved, find = (id) => state.areas.find((a) => a.id === id);
  draft.show = draft.show.filter(find); // 그사이 지운 분야는 뺍니다
  const dirty = !sameMenu(draft, saved), edit = () => { menuDrafts[page] = draft; menuTab(); };
  const isDirty = (r) => menuDrafts[r] && !sameMenu(menuDrafts[r], savedMenu(r));
  const toggle = (title, on, change) => el('input', { type: 'checkbox', class: 'switch', role: 'switch', checked: on, 'aria-label': `${title} 보이기`, onchange: change });
  const count = (a) => [['자료', a.content.links], ['일정·할 일', a.content.tasks], ['질문', a.content.faqs]].map(([k, list]) => [k, list.filter((x) => !x.hidden).length]).filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(' · ') || '공개한 내용 없음';
  const areaRow = (a) => {
    const i = draft.show.indexOf(a.id), on = i >= 0, others = a.audience.filter((r) => r !== page);
    const step = (n) => () => { const j = i + n; if (j < 0 || j >= draft.show.length) return; [draft.show[i], draft.show[j]] = [draft.show[j], draft.show[i]]; edit(); };
    const node = el('div', { class: `row ${on ? '' : 'off'}`, draggable: on ? 'true' : null },
      toggle(a.name, on, () => { if (on) draft.show.splice(i, 1); else draft.show.push(a.id); edit(); }),
      el('button', { type: 'button', class: 'open', title: '내용 고치기', onclick: () => { areaId = a.id; openTab('screen'); } }, a.name, el('small', {}, `${count(a)}${others.length ? ` / ${others.join(', ')} 페이지에도 보임` : ''}`)),
      on && [el('button', { type: 'button', class: 'icon', 'aria-label': `${a.name} 위로`, disabled: i === 0, onclick: step(-1) }, '▲'), el('button', { type: 'button', class: 'icon', 'aria-label': `${a.name} 아래로`, disabled: i === draft.show.length - 1, onclick: step(1) }, '▼')]);
    return on ? sortable(node, draft.show, a.id, a.name, edit) : node;
  };
  const store = button('저장', attempt(async () => {
    // 교직원만 보던 자료가 실수로 공개되지 않도록 한 번 더 묻습니다.
    const opened = page === '교직원' ? [] : draft.show.map(find).filter((a) => a.audience.join() === '교직원');
    if (opened.length && !confirm(`지금까지 교직원만 보던 분야입니다.\n\n${opened.map((a) => `- ${a.name}`).join('\n')}\n\n${page} 페이지에도 보이게 할까요?`)) return;
    await saving;
    const res = await call('admin/menu', { page, show: draft.show, hide: draft.hide });
    delete menuDrafts[page];
    start(res.state);
    toast(`${page} 페이지의 메뉴를 바꿨습니다.`);
  }), 'main');
  const undo = button('되돌리기', () => { delete menuDrafts[page]; menuTab(); }), look = button('미리보기', () => openPreview(page));
  const add = button('분야 추가', () => editArea(null, page), 'small');
  store.disabled = undo.disabled = !dirty;
  look.disabled = add.disabled = dirty; // 저장한 메뉴를 바탕으로 하는 기능입니다
  const hidden = state.areas.filter((a) => !draft.show.includes(a.id));
  $('#view').replaceChildren(
    el('div', { class: 'area-tabs' }, Object.keys(PAGES).map((r) => el('button', { type: 'button', class: `btn ${isDirty(r) ? 'changed' : ''}`, 'aria-pressed': String(r === page), onclick: () => { menuPage = r; menuTab(); } }, `${r} 페이지`))),
    el('div', { class: 'bar' }, el('span', { class: `state ${dirty ? 'dirty' : ''}` }, dirty ? '아직 저장하지 않았습니다' : '웹페이지와 같은 상태입니다'), undo, look, store),
    el('div', { class: 'edit-groups' },
      el('section', { class: 'panel' }, el('div', { class: 'panel-head' }, el('h2', {}, '기본 메뉴')), el('p', { class: 'hint' }, '화면에서의 위치는 정해져 있고, 보일지만 고를 수 있습니다.'),
        BLOCKS[page].map(([id, name, about]) => { const on = !draft.hide.includes(id); return el('div', { class: `row ${on ? '' : 'off'}` }, toggle(name, on, () => { if (on) draft.hide.push(id); else draft.hide.splice(draft.hide.indexOf(id), 1); edit(); }), el('span', { class: 'open' }, name, el('small', {}, about))); })),
      el('section', { class: 'panel' }, el('div', { class: 'panel-head' }, el('h2', {}, `분야 메뉴 ${draft.show.length}개`), add), el('p', { class: 'hint' }, '끌어 놓거나 화살표로 순서를 바꿉니다. 이름을 누르면 내용을 고칩니다.'),
        draft.show.map((id) => areaRow(find(id))),
        hidden.length > 0 && [el('h3', { class: 'sub-head' }, `${page} 페이지에서 숨긴 분야`), hidden.map(areaRow)])));
}

// ---------- 사이트 내용 ----------
// 이름과 안내 문구, 고등학교 목록, 담당 이름. 저장하면 바로 웹페이지에 반영됩니다.
async function saveSite(patch, message = '저장했습니다. 웹페이지에 바로 반영됩니다.') {
  try { state.site = (await call('admin/site', { patch })).site; } catch (e) { throw e.status === 404 ? new Error('구글 서버를 새 버전으로 배포한 뒤에 쓸 수 있습니다.') : e; }
  siteTab(); toast(message);
}
const TEXTS = [['title', '사이트 이름', 30], ['intro', '첫 화면 소개', 100], ['about', '로그인 창 안내', 150], ['heads', '페이지 제목', 40], ['caution', '하단 안내', 400], ['cautionBold', '하단 안내(굵은 글자)', 300], ['cautionName', '하단 링크 이름', 40], ['cautionUrl', '하단 링크 주소', 2000], ['schoolNote', '고등학교 목록 아래 안내', 200]];
function editTexts() {
  const now = state.site || {}, flat = TEXTS.flatMap(([k, label, max]) => (typeof SITE[k] === 'object' ? Object.keys(PAGES).map((r) => [k, r, `${label}: ${r}`, max]) : [[k, '', label, max]]));
  const d = editor('이름과 안내 문구', [el('p', { class: 'hint' }, '비워 두면 흐리게 보이는 기본 글자가 나옵니다.'), ...flat.map(([k, r, label, max]) => field(label, k + r, r ? now[k]?.[r] : now[k], { maxlength: max, placeholder: r ? SITE[k][r] : SITE[k], ...(max > 150 && max < 1000 ? { rows: 3 } : {}) }))], async (f) => {
    checkUrl(f.cautionUrl.trim());
    const patch = {};
    for (const [k, r] of flat) if (r) (patch[k] ||= {})[r] = f[k + r].trim(); else patch[k] = f[k].trim();
    await saveSite(patch);
  });
  d.classList.add('wide');
}
// 처음 고칠 때 화면 파일의 기본 목록을 옮겨 옵니다.
const schoolList = () => (state.site?.schools || SCHOOLS).map((s) => ({ ...s, id: s.id || newId() }));
function editSchool(list, s) {
  const kinds = el('datalist', { id: 'kinds' }, [...new Set([...KINDS, ...list.map((x) => x.kind)])].map((k) => el('option', { value: k })));
  editor(s ? '학교 수정' : '학교 추가', [
    field('학교 이름', 'name', s?.name, { required: true, maxlength: 40 }), field('누리집 주소', 'url', s?.url, { type: 'url', placeholder: 'https://' }),
    el('div', { class: 'pair' }, field('유형', 'kind', s?.kind, { required: true, maxlength: 20, list: 'kinds' }), field('전형 시기', 'term', s?.term, { options: [['', '없음'], ['전기', '전기'], ['후기', '후기']] }),
      field('성별', 'sex', s?.sex, { options: [['', '없음'], ['공학', '남녀공학'], ['남', '남학교'], ['여', '여학교']] }), field('지역', 'city', s ? s.city : '천안시', { maxlength: 20 })), kinds,
    field('모집 안내(선택)', 'about', s?.about, { maxlength: 100 }), field('학과(선택)', 'majors', s?.majors, { maxlength: 300 }), tick('웹페이지에서 숨기기', 'hidden', s?.hidden),
  ], async (f) => {
    const next = { id: s?.id || newId(), name: f.name.trim(), url: checkUrl(f.url.trim()), kind: f.kind.trim(), term: f.term, sex: f.sex, city: f.city.trim(), about: f.about.trim(), majors: f.majors.trim(), hidden: !!f.hidden };
    await saveSite({ schools: s ? list.map((x) => (x === s ? next : x)) : [...list, next] });
  }, s && attempt(() => saveSite({ schools: list.filter((x) => x !== s) }, '삭제했습니다.')));
}
function siteTab() {
  if (tab !== 'site') return;
  const site = siteOf(state.site), list = schoolList();
  const move = (i, n) => attempt(async () => { const j = i + n; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; await saveSite({ schools: list }, '순서를 바꿨습니다.'); });
  $('#view').replaceChildren(
    el('section', { class: 'panel' }, el('div', { class: 'panel-head' }, el('h2', {}, '이름과 안내 문구'), button('수정', editTexts, 'small')),
      el('dl', { class: 'site-list' }, [['title', '사이트 이름'], ['intro', '첫 화면 소개'], ['cautionBold', '하단 안내'], ['cautionName', '하단 링크']].flatMap(([k, label]) => [el('dt', {}, label), el('dd', {}, site[k])]))),
    el('section', { class: 'panel' }, el('div', { class: 'panel-head' }, el('h2', {}, '담당 이름'), button('수정', () => editor('담당 이름', [field('한 줄에 하나씩', 'who', site.who.join('\n'), { rows: 5 }, '교직원의 할 일에 붙이는 담당입니다. "전체"는 늘 있습니다. 비워 두면 담임, 학년부가 됩니다.')], (f) => saveSite({ who: f.who.split('\n').map((x) => x.trim()).filter(Boolean) })), 'small')), el('p', { class: 'hint' }, `전체, ${site.who.join(', ')}`)),
    el('section', { class: 'panel' }, el('div', { class: 'panel-head' }, el('h2', {}, `고등학교 ${list.length}곳`),
      state.site?.schools && button('처음 목록으로', attempt(async () => { if (confirm('고친 내용을 지우고 처음 목록으로 되돌릴까요?')) await saveSite({ schools: null }); }), 'small'), button('학교 추가', () => editSchool(list), 'small')),
    el('p', { class: 'hint' }, '학생·보호자 페이지에 나옵니다. 이름을 누르면 수정합니다. 새 학년도에는 유형과 학과, 전형 시기를 확인해 주세요.'),
    list.map((s, i) => el('div', { class: `row ${s.hidden ? 'off' : ''}` }, el('button', { type: 'button', class: 'open', onclick: () => editSchool(list, s) }, s.name, el('small', {}, [s.hidden && '숨김', s.kind, s.term, s.city, s.majors || s.about].filter(Boolean).join(' · '))),
      el('button', { type: 'button', class: 'icon', 'aria-label': `${s.name} 위로`, disabled: i === 0, onclick: move(i, -1) }, '▲'), el('button', { type: 'button', class: 'icon', 'aria-label': `${s.name} 아래로`, disabled: i === list.length - 1, onclick: move(i, 1) }, '▼')))));
}

// ---------- 회원 ----------
const siteUrl = new URL('.', location.href).href;
const full = (p) => `${p.name} (${p.school})`;
let userRole = '교직원';
// 게시판이나 가정통신문에 쓸 수 있는 A4 안내문. 회원 정보는 들어가지 않습니다.
function printPoster() {
  $('.print-area')?.remove();
  const box = el('div', { class: 'print-area' }, el('section', { class: 'poster' }, el('h1', {}, siteOf(state.site).title), el('p', {}, '천안 지역 중학생의 고등학교 입학 안내'), qrSvg(siteUrl), el('small', {}, siteUrl),
    el('ol', {}, ['QR코드로 접속해 학생, 보호자, 교직원 중에서 고릅니다.', '"가입하기"를 눌러 이름과 학교를 넣습니다.', '나만 아는 핀번호 4자리를 정하면 끝납니다.'].map((s) => el('li', {}, s)))));
  document.body.append(box);
  document.body.classList.add('printing');
  window.addEventListener('afterprint', () => { box.remove(); document.body.classList.remove('printing'); }, { once: true });
  window.print();
}
function addUsers() {
  editor('교직원 등록', [
    field('학교와 성명(한 줄에 한 명)', 'people', '', { rows: 10, required: true, placeholder: '가나중 김하나\n다라중 이두리' }, '학교, 빈칸, 성명 순서로 적습니다. 엑셀에서 학교와 성명 두 열을 복사해 붙여 넣어도 됩니다. 한 번에 300명까지 등록합니다.'),
    el('p', { class: 'hint' }, '등록한 교직원은 메인 페이지에서 직접 가입합니다. 이미 있는 사람은 건너뜁니다.'),
  ], async (f) => {
    const people = f.people.split('\n').map((s) => s.trim()).filter(Boolean).map((line) => {
      const m = line.match(/^(\S+)\s+(.+)$/);
      if (!m) throw new Error(`"${line}"에 학교와 성명을 모두 적어 주세요.`);
      return { school: m[1], name: m[2] };
    });
    const res = await call('admin/users/add', { people });
    userRole = '교직원';
    drawUsers(res.users);
    toast(`${res.added}명을 등록했습니다.`);
  });
}
const refreshState = attempt(async () => { await saving; const s = await call('admin/state'); state.members = s.members; s.areas.forEach((a) => { const mine = state.areas.find((x) => x.id === a.id); if (mine) { mine.managers = a.managers; mine.managerNames = a.managerNames; } }); });
function manageUser(u) {
  const staff = u.role === '교직원';
  const act = (action, question, done, extra) => attempt(async () => {
    if (question && !confirm(question)) return;
    const res = await call('admin/users/action', { id: u.id, action, ...(typeof extra === 'function' ? extra() : extra) });
    d.close();
    drawUsers(res.users);
    toast(done);
    if (/suspend|activate|delete|manage/.test(action)) await refreshState();
  });
  const picks = state.areas.map((a) => el('label', {}, el('input', { type: 'checkbox', value: a.id, checked: a.managers.includes(u.id) }), el('span', {}, a.name)));
  const d = dialog(`${full(u)} ${u.role}`, el('div', {},
    el('p', { class: 'hint' }, u.joined ? `가입함 · 마지막 로그인 ${when(u.lastLogin)}` : '명단에 등록됨 · 아직 가입하지 않음'),
    el('div', { class: 'actions' },
      u.locked && button('잠금 해제', act('unlock', '', '잠금을 풀었습니다.'), 'main'),
      u.joined && button('핀번호 초기화', act('reset', `${u.name} 님의 핀번호를 0000으로 되돌릴까요?\n모든 기기에서 로그아웃되며, 3일 안에 새 번호로 바꿔야 합니다. 초기화한 뒤에는 본인에게 바로 알려 주세요.`, '핀번호를 0000으로 되돌렸습니다.')),
      button('정보 수정', () => { d.close(); editor('회원 정보 수정', [field('성명', 'name', u.name, { required: true, maxlength: 30 }), field('학교', 'school', u.school, { required: true, maxlength: 30 })], async (f) => { drawUsers((await call('admin/users/action', { id: u.id, action: 'edit', ...f })).users); refreshState(); }); }),
      u.active ? button('계정 중지', act('suspend', `${u.name} 님의 접속을 막을까요?`, '계정을 중지했습니다.'), 'danger') : button('계정 재개', act('activate', '', '계정을 다시 열었습니다.'), 'main')),
    staff && el('div', {}, el('div', { class: 'panel-head spaced' }, el('h3', {}, '부관리자 역할'), u.joined && picks.length > 0 && button('역할 저장', act('manage', '', '부관리자 역할을 저장했습니다.', () => ({ areas: picks.map((p) => p.firstChild).filter((x) => x.checked).map((x) => x.value) })), 'small')),
      u.joined ? [el('p', { class: 'hint' }, '맡길 분야를 고르세요. 본인이 직접 가입한 계정인지 먼저 확인해 주세요.'), el('div', { class: 'people' }, picks)] : el('p', { class: 'hint' }, '가입을 마치면 맡길 분야를 고를 수 있습니다.')),
    u.joined && el('div', { class: 'panel-head spaced' }, el('h3', {}, `접속 중인 기기 ${u.devices.length}대`), u.devices.length > 0 && button('모두 로그아웃', act('logout', '모든 기기에서 로그아웃할까요?', '모든 기기에서 로그아웃했습니다.'), 'small')),
    u.devices.map((s) => el('div', { class: 'row' }, el('span', { class: 'open' }, s.device, el('small', {}, `${s.persistent ? '자동 접속' : '함께 쓰는 기기'} · ${when(s.lastSeen)}`)), button('로그아웃', act('logoutDevice', '', '로그아웃했습니다.', { device: s.id }), 'small'))),
    el('div', { class: 'actions' },
      button('회원 삭제', act('delete', `${full(u)} 회원을 삭제할까요?\n모든 기기에서 로그아웃되고 명단에서 사라집니다. 되돌릴 수 없습니다.`, '삭제했습니다.'), 'danger left'),
      button('닫기', () => d.close()))));
}
// 전근, 졸업 등으로 여러 명을 한 번에 중지하거나 삭제합니다.
function manageMany(users) {
  const boxes = users.map(() => el('input', { type: 'checkbox', onchange: () => update() })), rows = users.map((u, i) => el('label', {}, boxes[i], el('span', {}, full(u)))), note = el('p', { class: 'hint', role: 'status' });
  const chosen = () => users.filter((u, i) => boxes[i].checked), update = () => { note.textContent = `${chosen().length}명 선택`; };
  const pick = (test) => () => { users.forEach((u, i) => { boxes[i].checked = !rows[i].hidden && test(u); }); update(); };
  const act = (action, label, question) => attempt(async () => {
    const ids = chosen().map((u) => u.id);
    if (!ids.length) throw new Error('회원을 선택해 주세요.');
    if (question && !confirm(`${ids.length}명을 ${question}`)) return;
    let res, count = 0;
    try { for (let i = 0; i < ids.length; i += 300) { res = await call('admin/users/many', { ids: ids.slice(i, i + 300), action }); count += res.count; } } catch (e) { throw e.status === 404 ? new Error('구글 서버를 새 버전으로 배포한 뒤에 쓸 수 있습니다.') : e; }
    d.close(); drawUsers(res.users); toast(`${count}명을 ${label}했습니다.`); refreshState();
  });
  const d = dialog(`${userRole} 여러 명 관리`, el('div', {},
    el('div', { class: 'field' }, el('input', { type: 'search', placeholder: '성명이나 학교로 찾기', 'aria-label': '회원 찾기', oninput: (e) => rows.forEach((r) => { r.hidden = !r.textContent.includes(e.target.value.trim()); }) })),
    el('div', { class: 'pills' }, button('보이는 사람 모두', pick(() => true), 'small'), button('6개월 넘게 접속하지 않은 사람', pick((u) => Date.now() - (u.lastLogin || u.created) > 182 * 864e5), 'small'), button('모두 해제', pick(() => false), 'small')),
    el('div', { class: 'people' }, rows), note,
    el('div', { class: 'actions' }, button('삭제', act('delete', '삭제', '삭제할까요? 정보가 모두 지워지며 되돌릴 수 없습니다.'), 'danger left'), button('중지', act('suspend', '중지', '중지할까요? 모든 기기에서 로그아웃됩니다.')), button('재개', act('activate', '재개', '')), button('닫기', () => d.close(), 'main'))), { wide: true });
  update();
}
// 받아 둔 명단이 있으면 먼저 보여 주고 뒤에서 새로 받습니다.
let lastUsers = null;
async function usersTab() {
  if (lastUsers) drawUsers(lastUsers);
  const before = lastUsers, { users } = await call('admin/users');
  if (lastUsers === before) drawUsers(users); // 그사이 더 새로운 명단을 받았으면 늦게 온 것은 버립니다
}
function drawUsers(users) {
  lastUsers = users;
  if (tab !== 'users') return;
  users.sort((a, b) => a.school.localeCompare(b.school, 'ko') || a.name.localeCompare(b.name, 'ko'));
  const staff = userRole === '교직원', mine = users.filter((u) => u.role === userRole), LIMIT = 300;
  const status = (u) => (!u.active ? ['중지', 'bad'] : u.locked ? ['잠김', 'bad'] : !u.joined ? ['가입 전', 'warn'] : u.expired ? ['처음 번호 만료', 'warn'] : u.waiting ? ['핀번호 정하기 전', 'warn'] : ['사용 중', '']);
  const body = el('tbody'), note = el('p', { class: 'hint' });
  const fill = (word) => {
    const hit = mine.filter((u) => `${u.name} ${u.school} ${status(u)[0]} ${u.manages.join(' ')}`.includes(word));
    body.replaceChildren(...hit.slice(0, LIMIT).map((u) => { const [label, cls] = status(u); return el('tr', {}, el('td', {}, el('button', { type: 'button', class: 'name', onclick: () => manageUser(u) }, u.name)), el('td', {}, u.school), el('td', { class: `status ${cls}` }, label), staff && el('td', {}, u.manages.join(', ')), el('td', {}, when(u.lastLogin)), el('td', {}, `${u.devices.length}대`)); }));
    note.textContent = hit.length > LIMIT ? `${hit.length}명 가운데 ${LIMIT}명만 보여 줍니다. 이름이나 학교로 찾아 주세요.` : '성명을 누르면 핀번호 초기화, 잠금 해제, 기기 로그아웃을 할 수 있습니다.';
  };
  fill('');
  $('#view').replaceChildren(el('section', { class: 'panel' },
    el('div', { class: 'panel-head' }, el('h2', {}, `회원 ${users.length}명`), button('가입 안내문 인쇄', printPoster), mine.length > 1 && button('여러 명 관리', () => manageMany(mine)),
      users.some((u) => u.locked) && button('잠금 모두 풀기', attempt(async () => { drawUsers((await call('admin/unlock')).users); toast('잠금을 모두 풀었습니다.'); })), button('교직원 등록', addUsers, 'main')),
    el('div', { class: 'pills' }, Object.keys(PAGES).reverse().map((r) => el('button', { type: 'button', class: 'btn small', 'aria-pressed': String(r === userRole), onclick: () => { userRole = r; drawUsers(users); } }, `${r} ${users.filter((u) => u.role === r).length}`))),
    !staff && tick('학생과 보호자의 새 가입 받기', 'open', state.joinOpen, { onchange: attempt(async (e) => { const box = e.currentTarget; try { state.joinOpen = (await call('admin/join', { open: box.checked })).joinOpen; toast(state.joinOpen ? '가입을 받습니다.' : '새 가입을 멈췄습니다.'); } finally { box.checked = state.joinOpen; } }) }),
    mine.length ? [el('div', { class: 'field' }, el('input', { type: 'search', placeholder: '성명, 학교, 상태로 찾기', 'aria-label': '회원 찾기', oninput: (e) => fill(e.target.value.trim()) })), note,
      el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ['성명', '학교', '상태', staff && '부관리자', '마지막 로그인', '기기'].filter(Boolean).map((h) => el('th', {}, h)))), body))]
      : el('p', { class: 'hint' }, staff ? '등록된 교직원이 없습니다. 교직원 등록을 눌러 명단을 넣어 주세요.' : `가입한 ${userRole}가 없습니다.`.replace('학생가', '학생이'))));
}
// ---------- 기록 ----------
async function logsTab() {
  const { logs } = await call('admin/logs');
  if (tab !== 'logs') return;
  $('#view').replaceChildren(el('section', { class: 'panel' }, el('div', { class: 'panel-head' }, el('h2', {}, '접속 기록')), el('p', { class: 'hint' }, '최근 300건을 보여 줍니다. 90일이 지난 기록은 자동으로 지워집니다.'),
    el('div', { class: 'scroll' }, el('table', { class: 'log' }, el('thead', {}, el('tr', {}, ['일시', '내용', '성명', '상세'].map((h) => el('th', {}, h)))),
      el('tbody', {}, logs.map((l) => el('tr', {}, el('td', {}, when(l.at)), el('td', { class: `status ${/실패/.test(l.kind) ? 'bad' : ''}` }, l.kind), el('td', {}, l.who), el('td', {}, l.detail))))))));
}

// ---------- 백업 ----------
function backupTab() {
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: attempt(async () => {
    const f = file.files[0];
    if (!f) return;
    file.value = '';
    let given;
    try { given = JSON.parse(await f.text()); } catch { /* 아래에서 안내 */ }
    if (!Array.isArray(given?.areas)) throw new Error('천안고입지원단 백업 파일이 아닙니다.');
    if (!confirm(`${given.areas.length}개 분야의 작업 내용을 이 파일의 내용으로 바꿀까요?\n게시하기 전까지 웹페이지의 자료는 그대로입니다.`)) return;
    await saving;
    const res = await call('admin/import', { areas: given.areas });
    if (given.site && Object.keys(given.site).length && confirm('파일에 든 사이트 이름, 안내 문구, 고등학교 목록도 불러올까요? 이것은 웹페이지에 바로 반영됩니다.')) res.state.site = (await call('admin/site', { patch: given.site })).site;
    tab = 'screen';
    start(res.state);
    toast('불러왔습니다. 확인한 뒤 게시를 눌러 주세요.');
  }) });
  $('#view').replaceChildren(el('section', { class: 'panel' }, el('div', { class: 'panel-head' }, el('h2', {}, '백업 파일'), button('내려받기', () => {
    const data = { areas: state.areas.map(({ id, name, about, audience, content }) => ({ id, name, about, audience, content })), site: state.site || {} };
    const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })), download: `천안고입지원단-백업-${state.today}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }), button('불러오기', () => file.click()), file), el('p', { class: 'hint' }, '분야별 공지, 자료, 일정, 질문과 사이트 내용이 담깁니다. 회원 명단과 부관리자 지정, 페이지별 메뉴의 순서와 기본 메뉴 설정은 들어가지 않습니다. 게시한 내용을 되돌리려면 화면 관리의 "이전 내용"을 쓰세요.')));
}

// 오래 두었다가 돌아오면 다른 곳에서 바꾼 내용을 받습니다. 저장하는 중이거나 창을 열어 둔 때는 그대로 둡니다.
onReturn(async () => { if (!state || Object.keys(menuDrafts).length) return; await saving; reload().catch(() => {}); });

if (admin.token) {
  app.replaceChildren(el('p', { class: 'empty' }, '불러오는 중입니다…'));
  try { await reload(); } catch (e) { if (e.status !== 401) showLogin(e.message); }
} else showLogin();
