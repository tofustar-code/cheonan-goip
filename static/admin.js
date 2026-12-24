import { $, addDays, admin, api, dialog, el, period, session, toast, wholeMonths } from './common.js';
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
// 교사 화면에 로그인한 기기라면 부관리자(PIN)로, 아니면 총관리자(비밀번호)로 들어갑니다.
function showLogin(message = '', manager = !!session.token) {
  document.body.className = 'gate';
  const error = el('p', { class: 'error', role: 'alert', hidden: !message }, message);
  const input = manager ? el('input', { class: 'pin', type: 'password', inputmode: 'numeric', pattern: '\\d{6}', maxlength: 6, autocomplete: 'current-password', required: true }) : el('input', { type: 'password', autocomplete: 'current-password', required: true });
  const who = (label, value) => el('button', { type: 'button', class: 'btn', 'aria-pressed': String(manager === value), onclick: () => showLogin('', value) }, label);
  app.replaceChildren(el('main', { class: 'gate-box' },
    el('h1', { class: 'gate-title' }, '천안고입지원단'), el('p', { class: 'school' }, '관리자 화면'),
    el('div', { class: 'gate-switch' }, who('부관리자', true), who('총관리자', false)),
    manager && !session.token ? el('p', { class: 'hint' }, '부관리자는 ', el('a', { href: 'login.html' }, '교사 화면에서 로그인'), '한 뒤 이 화면을 다시 열어 주세요.')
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
      }, el('label', { class: 'field' }, el('span', {}, manager ? '내 PIN(숫자 6자리)' : '총관리자 비밀번호'), input), error, el('button', { class: 'btn main' }, '들어가기'))));
  input.focus();
}

// ---------- 틀 ----------
const TABS = { screen: ['화면 관리', screenTab], users: ['회원', usersTab], logs: ['접속 기록', logsTab], backup: ['백업', backupTab] };
function start(given) {
  state = given;
  if (!state.areas.some((a) => a.id === areaId)) areaId = state.areas[0]?.id || '';
  document.body.className = '';
  const tabs = Object.entries(TABS).filter(([k]) => state.all || k === 'screen');
  app.replaceChildren(
    el('header', { class: 'top' }, el('div', { class: 'top-in' },
      el('a', { class: 'brand', href: 'admin.html' }, '천안고입지원단'), el('span', {}, state.all ? '총관리자' : `부관리자 ${state.who}`),
      el('nav', {}, el('a', { href: 'index.html', target: '_blank' }, '교사 화면'), el('button', { type: 'button', onclick: attempt(async () => { await saving; await api('admin/logout'); admin.token = ''; state = null; showLogin(); }) }, '나가기')))),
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
// 바꾸면 바로 '작업본'에 저장되고, 게시를 눌러야 교사 화면에 나갑니다. 분야마다 따로 저장하고 게시합니다.
function save(a = area()) {
  a.changed = true;
  const content = structuredClone(a.content);
  saving = saving.then(async () => {
    try { a.rev = (await call('admin/draft', { area: a.id, content, rev: a.rev })).rev; } catch (e) {
      toast(e.message);
      if (e.status !== 401) await attempt(reload)();
    }
  });
  screenTab();
  return saving;
}
const after = (action, message) => async (body) => { await saving; start((await call(action, body)).state); toast(message); };
const publishArea = after('admin/publish', '교사 화면에 게시했습니다.');
const revertArea = after('admin/revert', '되돌렸습니다.');
function bar(a) {
  const go = button('게시', attempt(async () => { await saving; await publishArea({ area: area().id, rev: area().rev }); }), 'main');
  go.disabled = !a.changed;
  return el('div', { class: 'bar' },
    el('span', { class: `state ${a.changed ? 'dirty' : ''}` }, a.changed ? '아직 게시하지 않은 변경 내용이 있습니다' : '교사 화면과 같은 상태입니다'),
    button('이전 내용', () => showVersions(a)), button('미리보기', openPreview), go);
}
const openPreview = attempt(async () => {
  await saving;
  const box = el('div', { class: 'preview' }, el('iframe', { src: 'index.html?preview=1', title: '미리보기' }));
  const d = dialog('미리보기', el('div', {}, box, el('div', { class: 'actions' },
    button('PC', () => box.classList.remove('phone')), button('휴대전화', () => box.classList.add('phone')), button('닫기', () => d.close(), 'main'))));
  d.style.width = 'min(1200px, calc(100vw - 32px))';
});
function showVersions(a) {
  const d = dialog(`${a.name}: 이전에 게시한 내용`, el('div', {},
    a.versions.length ? a.versions.map((v, i) => el('div', { class: 'row' }, el('span', { class: 'open' }, when(v.at), el('small', {}, `${v.who} · ${v.note}${i === 0 ? ' · 현재 화면' : ''}`)),
      i > 0 && button('되돌리기', attempt(async () => { if (!confirm('이 분야의 교사 화면을 이 상태로 바로 되돌릴까요? 게시하지 않은 변경 내용은 사라집니다.')) return; d.close(); await revertArea({ area: a.id, id: v.id }); }), 'small'))) : el('p', { class: 'hint' }, '아직 게시한 내용이 없습니다.'),
    el('div', { class: 'actions' }, button('닫기', () => d.close(), 'main'))));
}

// ---------- 공통 입력 창 ----------
function field(label, name, value = '', { options, rows, ...rest } = {}, hint) {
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
  if (!ordered) return node;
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
    save();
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
    tick('"새로 바뀜" 표시를 7일간 붙이기', 'mark', !l), tick('교사 화면에서 숨기기', 'hidden', l?.hidden),
    tick('이 자료에 학생 정보가 없음을 확인했습니다', 'safe', false, { required: true }),
  ], (f) => {
    const next = { id: l?.id || newId(), name: f.name.trim(), url: checkUrl(f.url.trim(), true), about: f.about.trim(), year: f.year.trim(), hidden: !!f.hidden, updated: f.mark ? state.today : l?.updated || '' };
    const target = state.areas.find((x) => x.id === f.area) || a;
    if (target === a) put(a.content.links, l, next);
    else { target.content.links.push(next); save(target); if (!l) return; a.content.links.splice(a.content.links.indexOf(l), 1); }
    save(a);
  }, l && drop(a.content.links, l));
}
function editTask(t) {
  const a = area(), refs = state.areas.flatMap((x) => x.content.links.map((l) => [l.id, l.name]));
  if (t?.ref && !refs.some(([id]) => id === t.ref)) refs.unshift([t.ref, '(다른 분야의 자료)']);
  editor(t ? '할 일·일정 수정' : '할 일·일정 추가', [
    field('제목', 'title', t?.title, { required: true, maxlength: 100 }),
    el('div', { class: 'pair' }, field('종류', 'kind', t?.kind || 'todo', { options: [['todo', '할 일(완료 표시)'], ['event', '일정(날짜 안내)']] }), field('담당', 'who', t?.who || '전체', { options: ['전체', '담임', '학년부'].map((x) => [x, x]) }),
      field('시작일', 'start', t?.start, { type: 'date' }), field('종료일(선택)', 'end', t?.end, { type: 'date' })),
    el('p', { class: 'hint' }, '1일부터 말일까지로 넣으면 "3월"처럼 표시됩니다. 비워 두면 "시기 미정"입니다.'),
    field('나이스 메뉴(선택)', 'path', t?.path, { rows: 2, maxlength: 500 }), field('참고(선택)', 'note', t?.note, { rows: 3, maxlength: 1500 }),
    field('관련 자료(선택)', 'ref', t?.ref || '', { options: [['', '없음'], ...refs] }), tick('교사 화면에서 숨기기', 'hidden', t?.hidden),
  ], (f) => {
    checkRange(f);
    put(a.content.tasks, t, { id: t?.id || newId(), kind: f.kind, title: f.title.trim(), start: f.start, end: f.end, who: f.who, path: f.path.trim(), note: f.note.trim(), ref: f.ref, hidden: !!f.hidden });
    save();
  }, t && drop(a.content.tasks, t));
}
// 새 학년도 준비: 요일이 맞도록 364일 뒤로 옮기고, 달 전체인 것은 다음 해 같은 달로 옮깁니다.
function nextYear() {
  const a = area();
  if (!confirm(`"${a.name}"의 할 일과 일정 ${a.content.tasks.length}건을 다음 해로 옮길까요?\n요일은 그대로 두고 날짜를 옮기므로, 게시하기 전에 실제 날짜를 확인해 주세요. 교사들의 완료 표시는 새로 시작합니다.`)) return;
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
    field('확인한 사람과 날짜(선택)', 'checked', q?.checked, { maxlength: 60, placeholder: '장학사 확인, 2027.3.2.' }), tick('교사 화면에서 숨기기', 'hidden', q?.hidden),
    el('p', { class: 'hint' }, '학생을 알아볼 수 있는 내용은 넣지 마세요.'),
  ], (f) => { put(arr, q, { id: q?.id || newId(), q: f.q.trim(), a: f.a.trim(), checked: f.checked.trim(), hidden: !!f.hidden }); save(); }, q && drop(arr, q));
}
const areaAct = async (body) => { await saving; start((await call('admin/area', body)).state); };
function editArea(a) {
  const boxes = state.members.sort((x, y) => x.name.localeCompare(y.name, 'ko')).map((m) => el('label', {}, el('input', { type: 'checkbox', name: 'managers', value: m.id, checked: a?.managers.includes(m.id) }), el('span', {}, m.name)));
  const d = editor(a ? '분야 설정' : '분야 추가', [
    field('분야 이름', 'name', a?.name, { required: true, maxlength: 30 }), field('짧은 설명', 'about', a?.about, { maxlength: 60 }),
    el('div', { class: 'field' }, el('span', {}, '부관리자'), boxes.length ? [el('input', { type: 'search', placeholder: '성명이나 학교로 찾기', 'aria-label': '회원 찾기', oninput: (e) => boxes.forEach((b) => { b.hidden = !b.textContent.includes(e.target.value.trim()); }) }), el('div', { class: 'people' }, boxes)] : el('small', {}, '회원을 먼저 등록하면 여기에서 고를 수 있습니다.')),
    el('p', { class: 'hint' }, '분야 설정은 확인을 누르면 바로 반영됩니다.'),
  ], async (f, data) => { await areaAct({ op: 'save', id: a?.id, name: f.name, about: f.about, managers: data.getAll('managers') }); toast('저장했습니다.'); });
  if (a) d.querySelector('.actions').prepend(button('분야 삭제', attempt(async () => {
    if (!confirm(`"${a.name}" 분야와 그 안의 자료를 모두 삭제할까요?\n되돌릴 수 없습니다. 필요하면 먼저 백업을 내려받아 주세요.`)) return;
    d.close();
    await areaAct({ op: 'delete', id: a.id });
    toast('삭제했습니다.');
  }), 'danger left'));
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
      changed.length > 1 && button(`바뀐 분야 ${changed.length}개 모두 게시`, attempt(async () => { await saving; let last; for (const x of state.areas.filter((y) => y.changed)) last = await call('admin/publish', { area: x.id, rev: x.rev }); start(last.state); toast('모두 게시했습니다.'); }), 'small')),
    bar(a),
    ...(state.all ? [el('section', { class: 'panel' }, el('div', { class: 'panel-head' }, el('h2', {}, a.name),
      button('앞으로', attempt(() => areaAct({ op: 'move', id: a.id, step: -1 })), 'small'), button('뒤로', attempt(() => areaAct({ op: 'move', id: a.id, step: 1 })), 'small'), button('이름·부관리자 설정', () => editArea(a), 'small')),
      el('p', { class: 'hint' }, `${a.about ? `${a.about} / ` : ''}부관리자: ${a.managerNames.join(', ') || '지정하지 않음'}`))] : []),
    panel('공지', '첫 화면 맨 위에 나옵니다.', button('공지 추가', () => editNotice(), 'small'), c.notices.map((n) => row(c.notices, n, n.title, noticeState(n), editNotice))),
    panel('자료', '제목을 누르면 수정하고, 끌어 놓으면 순서가 바뀝니다.', button('자료 추가', () => editLink(), 'small'), c.links.map((l) => row(c.links, l, l.name, [l.year, l.about].filter(Boolean).join(' · '), editLink))),
    panel('할 일과 일정', '날짜 순서로 정리되며, 첫 화면의 "이번 주 할 일"에 자동으로 나옵니다.', [c.tasks.length > 0 && button('다음 해로 옮기기', nextYear, 'small'), button('할 일·일정 추가', () => editTask(), 'small')], tasks.map((t) => row(c.tasks, t, t.title, `${t.start ? `${t.start.slice(0, 4)}년 ` : ''}${period(t)} · ${t.kind === 'todo' ? `할 일(${t.who})` : '일정'}`, editTask, false))),
    panel('자주 묻는 질문', '', button('질문 추가', () => editFaq(), 'small'), c.faqs.map((q) => row(c.faqs, q, q.q, q.a ? q.checked : '답 없음', editFaq))));
}

// ---------- 회원 ----------
// 임시 PIN은 서버에 암호값으로만 남으므로, 방금 발급한 것만 이 창이 열려 있는 동안 기억합니다.
const fresh = new Map();
const siteUrl = new URL('.', location.href).href;
const full = (p) => `${p.name} (${p.school})`;
// A4 한 장에 8명씩 잘라 쓰는 안내 카드
const card = (p) => el('section', { class: 'card' }, el('div', { class: 'card-text' },
  el('strong', {}, '천안고입지원단 접속 안내'), el('small', {}, '성명'), el('b', {}, p.name), el('small', {}, p.school), el('small', {}, '임시 PIN'), el('b', { class: 'pin-big' }, p.pin),
  el('p', {}, 'QR코드로 접속해 성명과 임시 PIN을 넣고, 새 PIN을 정하세요. 14일 안에 접속하고 이 카드는 폐기해 주세요.')),
el('div', { class: 'card-code' }, qrSvg(siteUrl), el('small', {}, siteUrl)));
function printCards(people) {
  $('.print-area')?.remove();
  const sheets = [];
  for (let i = 0; i < people.length; i += 8) sheets.push(el('div', { class: 'sheet' }, people.slice(i, i + 8).map(card)));
  const box = el('div', { class: 'print-area' }, sheets);
  document.body.append(box);
  document.body.classList.add('printing');
  window.addEventListener('afterprint', () => { box.remove(); document.body.classList.remove('printing'); }, { once: true });
  window.print();
}
function showPins(issued) {
  for (const p of issued) fresh.set(p.id, p.pin);
  const lines = issued.map((p) => `${p.name}\t${p.school}\t${p.pin}`).join('\n');
  const d = dialog('임시 PIN', el('div', {},
    el('p', { class: 'hint' }, '이 화면을 나가면 다시 볼 수 없습니다. 본인에게 직접 전달해 주세요. 14일 안에 첫 로그인을 해야 합니다.'),
    el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ['성명', '학교', '임시 PIN'].map((h) => el('th', {}, h)))), el('tbody', {}, issued.map((p) => el('tr', {}, el('td', {}, p.name), el('td', {}, p.school), el('td', { class: 'pin-big' }, p.pin)))))),
    el('div', { class: 'actions' }, button('복사', attempt(async () => { await navigator.clipboard.writeText(lines); toast('복사했습니다. 엑셀에 붙여 넣을 수 있습니다.'); })), button('안내장 인쇄', () => printCards(issued)), button('닫기', () => d.close(), 'main'))), { wide: true });
}
function addUsers() {
  editor('회원 등록', [
    field('학교와 성명(한 줄에 한 명)', 'people', '', { rows: 10, required: true, placeholder: '가나중 김하나\n다라중 이두리' }, '학교, 빈칸, 성명 순서로 적습니다. 엑셀에서 학교와 성명 두 열을 복사해 붙여 넣어도 됩니다. 한 번에 100명까지 등록합니다.'),
  ], async (f) => {
    const people = f.people.split('\n').map((s) => s.trim()).filter(Boolean).map((line) => {
      const m = line.match(/^(\S+)\s+(.+)$/);
      if (!m) throw new Error(`"${line}"에 학교와 성명을 모두 적어 주세요.`);
      return { school: m[1], name: m[2] };
    });
    const res = await call('admin/users/add', { people });
    drawUsers(res.users);
    showPins(res.issued);
    refreshMembers();
  });
}
const refreshMembers = attempt(async () => { await saving; state.members = (await call('admin/state')).members; });
const knownPin = (u) => (u.waiting && !u.expired && fresh.get(u.id)) || '';
// 여러 명을 골라 안내장을 인쇄합니다. 다시 볼 수 없는 임시 PIN은 새로 발급합니다.
function printMany(users) {
  const list = users.filter((u) => u.active);
  const boxes = list.map((u) => el('input', { type: 'checkbox', checked: u.waiting, onchange: () => update() })), note = el('p', { class: 'hint', role: 'status' });
  const go = button('인쇄', attempt(async () => {
    const all = list.filter((u, i) => boxes[i].checked), renew = all.filter((u) => !knownPin(u));
    if (renew.length) {
      if (!confirm(`${note.textContent}\n계속할까요?`)) return;
      const res = await call('admin/users/reset', { ids: renew.map((u) => u.id) });
      for (const p of res.issued) fresh.set(p.id, p.pin);
      drawUsers(res.users);
    }
    d.close();
    printCards(all.map((u) => ({ name: u.name, school: u.school, pin: fresh.get(u.id) })));
  }), 'main');
  const pick = (test) => () => { list.forEach((u, i) => { boxes[i].checked = test(u); }); update(); };
  function update() {
    const all = list.filter((u, i) => boxes[i].checked), renew = all.filter((u) => !knownPin(u)), using = renew.filter((u) => !u.waiting).length;
    go.textContent = `${all.length}명 인쇄`;
    go.disabled = !all.length || renew.length > 100;
    note.textContent = renew.length > 100 ? '새로 발급할 회원은 한 번에 100명까지 고를 수 있습니다.' : !renew.length ? (all.length ? '방금 발급한 임시 PIN으로 바로 인쇄합니다.' : '인쇄할 회원을 선택해 주세요.')
      : `${renew.length}명은 임시 PIN을 새로 발급합니다. 전에 전달한 임시 PIN은 쓸 수 없습니다.${using ? ` 이미 사용 중인 ${using}명은 지금 PIN이 지워지고 로그아웃됩니다.` : ''}`;
  }
  const d = dialog('접속 안내장 인쇄', el('div', {},
    el('div', { class: 'actions pick' }, button('첫 로그인 전만', pick((u) => u.waiting), 'small'), button('모두 선택', pick(() => true), 'small'), button('모두 해제', pick(() => false), 'small')),
    el('div', { class: 'people' }, list.map((u, i) => el('label', {}, boxes[i], el('span', {}, full(u)), el('small', {}, u.waiting ? '첫 로그인 전' : '사용 중')))), note,
    el('div', { class: 'actions' }, button('닫기', () => d.close()), go)), { wide: true });
  update();
}
function manageUser(u) {
  const act = (action, question, done, extra) => attempt(async () => {
    if (question && !confirm(question)) return;
    const res = await call('admin/users/action', { id: u.id, action, ...extra });
    d.close();
    drawUsers(res.users);
    if (res.issued) showPins(res.issued); else toast(done);
    if (/suspend|activate|delete/.test(action)) await refreshMembers();
  });
  const d = dialog(full(u), el('div', {},
    el('p', { class: 'hint' }, `마지막 로그인 ${when(u.lastLogin)}${u.manages.length ? ` / 부관리자: ${u.manages.join(', ')}` : ''}`),
    el('div', { class: 'actions' },
      u.locked && button('잠금 해제', act('unlock', '', '잠금을 풀었습니다.'), 'main'),
      button('PIN 초기화', act('reset', `${u.name} 님의 PIN을 초기화할까요? 모든 기기에서 로그아웃됩니다.`)),
      button('정보 수정', () => { d.close(); editor('회원 정보 수정', [field('성명', 'name', u.name, { required: true, maxlength: 30 }), field('학교', 'school', u.school, { required: true, maxlength: 30 })], async (f) => { drawUsers((await call('admin/users/action', { id: u.id, action: 'edit', ...f })).users); refreshMembers(); }); }),
      u.active ? button('계정 중지', act('suspend', `${u.name} 님의 접속을 막을까요?`, '계정을 중지했습니다.'), 'danger') : button('계정 재개', act('activate', '', '계정을 다시 열었습니다.'), 'main')),
    el('div', { class: 'panel-head' }, el('h3', {}, `접속 중인 기기 ${u.devices.length}대`), u.devices.length > 0 && button('모두 로그아웃', act('logout', '모든 기기에서 로그아웃할까요?', '모든 기기에서 로그아웃했습니다.'), 'small')),
    u.devices.map((s) => el('div', { class: 'row' }, el('span', { class: 'open' }, s.device, el('small', {}, `${s.persistent ? '자동 접속' : '공용 컴퓨터'} · ${when(s.lastSeen)}`)), button('로그아웃', act('logoutDevice', '', '로그아웃했습니다.', { device: s.id }), 'small'))),
    el('div', { class: 'actions' },
      button('회원 삭제', act('delete', `${full(u)} 회원을 삭제할까요?\n모든 기기에서 로그아웃되고 명단에서 사라집니다. 되돌릴 수 없습니다.`, '삭제했습니다.'), 'danger left'),
      button('닫기', () => d.close()))));
}
async function usersTab() { drawUsers((await call('admin/users')).users); }
function drawUsers(users) {
  if (tab !== 'users') return;
  users.sort((a, b) => a.school.localeCompare(b.school, 'ko') || a.name.localeCompare(b.name, 'ko'));
  const status = (u) => (!u.active ? ['중지', 'bad'] : u.locked ? ['잠김', 'bad'] : u.expired ? ['임시 PIN 만료', 'warn'] : u.waiting ? ['첫 로그인 전', 'warn'] : ['사용 중', '']);
  const lines = users.map((u) => { const [label, cls] = status(u); return el('tr', {}, el('td', {}, el('button', { type: 'button', class: 'name', onclick: () => manageUser(u) }, u.name)), el('td', {}, u.school), el('td', { class: `status ${cls}` }, label), el('td', {}, u.manages.join(', ')), el('td', {}, when(u.lastLogin)), el('td', {}, `${u.devices.length}대`)); });
  $('#view').replaceChildren(el('section', { class: 'panel' },
    el('div', { class: 'panel-head' }, el('h2', {}, `회원 ${users.length}명`), users.length > 0 && button('접속 안내장 인쇄', () => printMany(users)), button('회원 등록', addUsers, 'main')),
    users.length ? [el('p', { class: 'hint' }, '성명을 누르면 PIN 초기화, 잠금 해제, 기기 로그아웃을 할 수 있습니다.'),
      el('div', { class: 'field' }, el('input', { type: 'search', placeholder: '성명이나 학교로 찾기', 'aria-label': '회원 찾기', oninput: (e) => lines.forEach((l) => { l.hidden = !l.textContent.includes(e.target.value.trim()); }) })),
      el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ['성명', '학교', '상태', '부관리자', '마지막 로그인', '기기'].map((h) => el('th', {}, h)))), el('tbody', {}, lines)))] : el('p', { class: 'hint' }, '아직 등록된 회원이 없습니다.')));
}

// ---------- 기록 ----------
async function logsTab() {
  const { logs } = await call('admin/logs');
  if (tab !== 'logs') return;
  $('#view').replaceChildren(el('section', { class: 'panel' }, el('div', { class: 'panel-head' }, el('h2', {}, '접속 기록')), el('p', { class: 'hint' }, '최근 300건을 보여 줍니다. 90일이 지난 기록은 자동으로 지워집니다.'),
    el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ['일시', '내용', '성명', '상세'].map((h) => el('th', {}, h)))),
      el('tbody', {}, logs.map((l) => el('tr', {}, el('td', {}, when(l.at)), el('td', { class: `status ${/실패/.test(l.kind) ? 'bad' : ''}` }, l.kind), el('td', {}, l.who), el('td', {}, l.detail))))))));
}

// ---------- 백업 ----------
function backupTab() {
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: attempt(async () => {
    const f = file.files[0];
    file.value = '';
    if (!f) return;
    let given;
    try { given = JSON.parse(await f.text()); } catch { /* 아래에서 안내 */ }
    if (!Array.isArray(given?.areas)) throw new Error('천안고입지원단 백업 파일이 아닙니다.');
    if (!confirm(`${given.areas.length}개 분야의 작업 내용을 이 파일의 내용으로 바꿀까요?\n게시하기 전까지 교사 화면의 자료는 그대로입니다.`)) return;
    await saving;
    const res = await call('admin/import', { areas: given.areas });
    tab = 'screen';
    start(res.state);
    toast('불러왔습니다. 확인한 뒤 게시를 눌러 주세요.');
  }) });
  $('#view').replaceChildren(el('section', { class: 'panel' }, el('div', { class: 'panel-head' }, el('h2', {}, '백업 파일'), button('내려받기', () => {
    const data = { areas: state.areas.map(({ id, name, about, content }) => ({ id, name, about, content })) };
    const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })), download: `천안고입지원단-백업-${state.today}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }), button('불러오기', () => file.click()), file), el('p', { class: 'hint' }, '분야별 공지, 자료, 일정, 질문이 담깁니다. 회원 명단과 부관리자 지정은 들어가지 않습니다. 게시한 내용을 되돌리려면 화면 관리의 "이전 내용"을 쓰세요.')));
}

if (admin.token) {
  app.replaceChildren(el('p', { class: 'empty' }, '불러오는 중입니다…'));
  try { await reload(); } catch (e) { if (e.status !== 401) showLogin(e.message); }
} else showLogin();
