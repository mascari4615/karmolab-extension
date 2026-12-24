// Names list tab of the popup: what is on this page, adding and finding names, the list itself, and the seven day trial.
import './core.js';
import './table.js';
const N = globalThis.KarmoNames, { COMMON } = globalThis.KarmoNamesTable, root = document.getElementById('namesSection');
const SITE = { youtube: { name: '유튜브', origins: ['https://www.youtube.com/*'], host: 'www.youtube.com' }, arca: { name: '아카라이브', origins: ['https://arca.live/*'], host: 'arca.live' } };
const SPAN = { 0: '계속', 3: '3일', 7: '1주' };
const COLOR_NAMES = ['청록', '빨강', '파랑', '보라', '분홍', '초록', '겨자', '주황'];
let state = null, page = null, tab = null, here = '', openId = 0, query = '', undo = null, notice = '';

const el = (tag, props = {}, ...children) => { const node = document.createElement(tag); for (const [key, value] of Object.entries(props)) { if (value === undefined) continue; if (key.startsWith('on')) node.addEventListener(key.slice(2), value); else if (key in node && !/^aria-|^data-/.test(key)) node[key] = value; else node.setAttribute(key, value); } node.append(...children.flat().filter(Boolean)); return node; };
const PATHS = { fav: ['M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5'], hide: ['M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0', 'M4.93 4.93 19.07 19.07'], down: ['m6 9 6 6 6-6'] };
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [key, value] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(key, value);
  for (const d of PATHS[name]) { const path = document.createElementNS(svg.namespaceURI, 'path'); path.setAttribute('d', d); svg.append(path); }
  return svg;
}
async function send(type, data = {}) { const answer = await chrome.runtime.sendMessage({ type, ...data }); if (!answer?.ok) throw new Error(answer?.error || '저장하지 못함'); return answer; }
const ask = data => tab && here ? chrome.tabs.sendMessage(tab.id, data, { frameId: 0 }).catch(() => null) : null;

async function load() {
  state = await send('names.get');
  page = await ask({ type: 'names.page' });
}
async function change(data, message) {
  notice = '';
  try {
    const done = await send('names.edit', data);
    undo = message && !done.already ? { text: message(done), id: (done.entry || done.prev).id, prev: done.prev } : null;
    if (done.already) openId = done.entry.id;
    if (done.entry && data.op === 'put' && COMMON.has(done.entry.name)) notice = `"${done.entry.name}" 은 흔한 말이라 다른 글도 걸릴 수 있음. 걸리면 다른 표기로 좁히기`;
    // The page repaints itself on the storage change; its counts follow a moment later.
    await new Promise(done => setTimeout(done, 120));
  } catch (error) { undo = null; notice = error.message; }
  await load(); draw();
}
async function turnOn(site) {
  // The permission question needs this click, so nothing is awaited before it.
  if (!state.granted[site] && !await chrome.permissions.request({ origins: SITE[site].origins })) { notice = `${SITE[site].name} 권한이 없어 켜지 못함`; return draw(); }
  await send('names.sites', { sites: { [site]: true } });
  for (let i = 0; i < 20 && !page?.on; i++) { await new Promise(done => setTimeout(done, 150)); await load(); if (!here) break; }
  draw();
}
const view = data => ask({ type: 'names.page.view', ...data }).then(answer => { page = answer; draw(); });

function pageLine() {
  if (!here) return el('div', { className: 'kn-page' }, '유튜브와 아카라이브에서 동작');
  if (!state.sites[here] || !state.granted[here]) return el('div', { className: 'kn-page' }, SITE[here].name, el('button', { type: 'button', className: 'kn-solid', id: 'namesOn', textContent: '이 사이트에서 켜기', onclick: () => void turnOn(here) }));
  if (!page?.on) return el('div', { className: 'kn-page' }, '이 탭을 새로고침하면 동작');
  if (page.broken) return el('div', { className: 'kn-page', role: 'status' }, { cards: '이 화면의 카드를 못 읽음. 사이트가 바뀐 듯함', titles: '카드 제목을 못 읽음. 사이트가 바뀐 듯함', people: '카드의 사람을 못 읽음. 사이트가 바뀐 듯함' }[page.broken]);
  return el('div', { className: 'kn-page' },
    el('span', {}, '최애 ', el('b', { textContent: page.fav })),
    el('button', { type: 'button', id: 'namesPeek', disabled: !page.hide, 'aria-pressed': String(page.peek), title: '숨긴 카드 보기', onclick: () => void view({ peek: !page.peek }) }, '숨김 ', el('b', { textContent: page.hide })),
    el('label', {}, el('input', { type: 'checkbox', id: 'namesOnly', checked: page.only, onchange: event => void view({ only: event.target.checked }) }), '최애만'));
}
const put = (name, stance, extra = {}) => change({ op: 'put', name, stance, ...extra }, done => `${done.entry.name} ${stance === 'fav' ? '최애로' : '차단'}`);
function pick(row) {
  return el('li', { className: 'kn-pick' }, el('span', { className: 'kn-name', textContent: row.name }), el('span', { className: 'kn-count', textContent: `${row.n}개` }),
    ['fav', 'hide'].map(stance => el('button', { type: 'button', title: stance === 'fav' ? '최애' : '차단', 'aria-label': `${row.name} ${stance === 'fav' ? '최애' : '차단'}`, onclick: () => void put(row.name, stance, { person: stance === 'fav' ? row.id : undefined, where: row.where, sites: row.site && [row.site] }) }, icon(stance))));
}
function entryRow(entry) {
  const open = openId === entry.id, n = page?.by?.[entry.id], over = !N.active(entry);
  const also = [entry.where === 'tag' && `${(entry.sites || []).map(site => SITE[site]?.name || site).join(', ')} 표시`, ...entry.also].filter(Boolean).join(', ');
  const head = el('button', { type: 'button', className: 'kn-head', 'aria-expanded': String(open), 'data-id': entry.id, onclick: () => { openId = open ? 0 : entry.id; draw(); } }, el('i'), el('span', { className: 'kn-name', textContent: entry.name }), el('span', { className: 'kn-also', textContent: also }), el('span', { className: 'kn-count', textContent: over ? '끝남' : n ? `${n}개` : '' }), icon('down'));
  const row = el('li', { className: entry.stance === 'fav' ? 'kn-fav' : 'kn-hide' }, head);
  if (entry.color) row.style.setProperty('--c', entry.color);
  if (!open) return row;
  const id = entry.id, colors = el('div', { className: 'kn-colors', role: 'group', 'aria-label': '색' }, N.COLORS.map((color, i) => { const button = el('button', { type: 'button', 'aria-label': COLOR_NAMES[i], title: COLOR_NAMES[i], 'aria-pressed': String(entry.color === color), onclick: () => void change({ op: 'color', id, color }) }); button.style.setProperty('--c', color); return button; }));
  const spans = el('div', { className: 'kn-line', role: 'group', 'aria-label': '차단 기간' }, Object.entries(SPAN).map(([days, label]) => el('button', { type: 'button', textContent: label, 'aria-pressed': String((entry.span || 0) === +days), onclick: () => void change({ op: 'span', id, days: +days }) })));
  row.append(el('div', { className: 'kn-edit' }, entry.stance === 'fav' ? colors : spans,
    entry.where === 'tag' ? null : el('label', {}, '다른 표기, 쉼표로 나눔', el('input', { type: 'text', id: 'namesAlso', value: entry.also.join(', '), autocomplete: 'off', onchange: event => void change({ op: 'also', id, also: event.target.value.split(',') }) })),
    el('div', { className: 'kn-line' },
      el('button', { type: 'button', textContent: entry.stance === 'fav' ? '차단으로' : '최애로', onclick: () => void change({ op: 'flip', id }, done => `${done.entry.name} ${done.entry.stance === 'fav' ? '최애로' : '차단으로'} 바꿈`) }),
      el('button', { type: 'button', textContent: '지우기', onclick: () => { openId = 0; void change({ op: 'remove', id }, () => `${entry.name} 지움`); } }))));
  return row;
}
const group = (title, rows) => rows.length ? [el('h2', { textContent: title }), el('ul', {}, rows)] : [];

function trialPart() {
  const { trial } = state, day = N.trialDay(trial), run = action => async () => { await send('names.trial', action); await load(); draw(); };
  if (!trial) return [el('h2', { textContent: '일주일 시험' }), el('p', { textContent: '최애 색이 정말 쓸모 있는지 숫자로 확인. 이 기기에만 세고 이름, 제목, 주소는 남기지 않음. 2일째에서 6일째 사이 하루는 말없이 색을 끔' }), el('div', { className: 'kn-line kn-trial' }, el('button', { type: 'button', id: 'namesTrialStart', textContent: '시험 시작', onclick: run({ op: 'start' }) }))];
  const over = trial.stopped || day > N.DAYS, days = Object.entries(trial.days), sum = key => days.reduce((all, [, row]) => all + (row[key] || 0), 0);
  const parts = [el('h2', { textContent: over ? '일주일 시험 끝' : `일주일 시험 ${day}일째` })];
  if (!over && !state.subs) parts.push(el('p', { textContent: '첫날 한 번: 구독 채널 화면을 끝까지 내려 구독한 사람을 가려냄. 시험이 끝나면 지움' }), el('div', { className: 'kn-line kn-trial' }, el('button', { type: 'button', textContent: '구독 채널 읽기', disabled: !state.sites.youtube, onclick: () => void chrome.tabs.create({ url: 'https://www.youtube.com/feed/channels#kl-names' }) })));
  if (days.length) {
    const cols = [['본 최애', 'fav'], ['구독 밖', 'outside'], ['숨김', 'hide'], ['다른 표기', 'alias'], ['되돌림', 'undo'], ['틀림', 'wrong']], cell = (row, key) => key === 'wrong' ? row.wrongFav + row.wrongHide : row[key];
    parts.push(el('table', {}, el('thead', {}, el('tr', {}, el('th', { textContent: '날' }), cols.map(([label]) => el('th', { textContent: label })))), el('tbody', {}, days.map(([key, row]) => el('tr', {}, el('td', { textContent: key.slice(5).replace('-', '.') }), cols.map(([, col]) => el('td', { textContent: cell(row, col) }))))))); 
    if (sum('unknown')) parts.push(el('p', { textContent: `구독인지 모르는 최애 ${sum('unknown')}개는 구독 밖에 안 넣음` }));
  }
  if (!over) parts.push(el('div', { className: 'kn-line kn-trial' }, el('button', { type: 'button', textContent: '시험 멈추기', onclick: run({ op: 'stop' }) })));
  else {
    if (typeof trial.noticed !== 'boolean') parts.push(el('p', { textContent: '색이 꺼져 있던 날을 쓰다가 알아챘나?' }), el('div', { className: 'kn-line kn-trial' }, el('button', { type: 'button', textContent: '알아챔', onclick: run({ op: 'noticed', value: true }) }), el('button', { type: 'button', textContent: '몰랐음', onclick: run({ op: 'noticed', value: false }) })));
    else parts.push(el('p', { textContent: `색을 끈 날: ${trial.offDay}일째. ${trial.noticed ? '알아챔' : '몰랐음'}` }));
    parts.push(el('div', { className: 'kn-line kn-trial' }, el('button', { type: 'button', textContent: '기록 지우기', onclick: run({ op: 'clear' }) })));
  }
  return parts;
}
function sift() {
  const wanted = N.squeeze(query); let found = 0;
  for (const list of root.querySelectorAll('[data-find] ul')) {
    let any = 0;
    for (const row of list.children) { const entry = state.list.find(item => item.id === +row.querySelector('[data-id]')?.dataset.id); row.hidden = Boolean(wanted) && !N.squeeze(entry ? [entry.name, ...entry.also].join(' ') : row.querySelector('.kn-name').textContent).includes(wanted); if (!row.hidden) any++; }
    list.hidden = !any; list.previousElementSibling.hidden = !any; found += any;
  }
  root.querySelector('#namesNone').hidden = !wanted || found > 0;
}
function draw() {
  const active = document.activeElement, keep = root.contains(active) ? active.id ? '#' + active.id : active.dataset.id ? `[data-id="${active.dataset.id}"]` : active.getAttribute('aria-label') ? `[aria-label="${CSS.escape(active.getAttribute('aria-label'))}"]` : '' : '', caret = active?.id === 'namesAdd' ? active.selectionStart : null;
  const { list } = state, favs = list.filter(entry => entry.stance === 'fav'), hides = list.filter(entry => entry.stance === 'hide');
  const input = el('input', { type: 'text', id: 'namesAdd', placeholder: '이름 추가, 찾기', 'aria-label': '추가하거나 찾을 이름', autocomplete: 'off', maxLength: 200, value: query, oninput: event => { query = event.target.value; sift(); } });
  const add = stance => { const name = query.trim(); if (!name) return input.focus(); query = ''; void put(name, stance); };
  root.replaceChildren(...[
    pageLine(),
    page?.held && el('p', { role: 'status', textContent: `이 화면은 전부 "${page.held}" 이라 숨기지 않음` }),
    el('form', { className: 'kn-add', onsubmit: event => { event.preventDefault(); add(event.submitter?.dataset.as || 'fav'); } }, input, ['fav', 'hide'].map(stance => el('button', { type: 'submit', 'data-as': stance, title: stance === 'fav' ? '최애' : '차단', 'aria-label': stance === 'fav' ? '최애로 추가' : '차단으로 추가' }, icon(stance)))),
    notice && el('p', { role: 'status', textContent: notice }),
    el('p', { id: 'namesNone', hidden: true, textContent: '목록에 없음. 하트나 차단을 누르면 추가' }),
    el('div', { 'data-find': '' }, ...group('이 화면', (page?.here || []).map(pick)), ...group('최애', favs.map(entryRow)), ...group('차단', hides.map(entryRow))),
    !list.length && el('p', { textContent: '좋아하는 이름은 하트, 안 볼 이름은 차단. 카드에 마우스를 올려도 하트가 나옴' }),
    el('h2', { textContent: '켠 사이트' }),
    el('div', { className: 'kn-site' }, Object.entries(SITE).map(([site, info]) => el('label', {}, info.name, el('input', { type: 'checkbox', checked: state.sites[site] && state.granted[site], 'data-site': site, onchange: event => event.target.checked ? void turnOn(site) : void send('names.sites', { sites: { [site]: false } }).then(load).then(draw) })))),
    el('p', { textContent: '아카라이브: 켜 둔 동안 여러 번 쓴 작성자를 칠하던 색은 쉼. 팔로우한 사람이 곧 최애' }),
    ...trialPart(),
    undo && el('div', { className: 'kn-undo', role: 'status' }, el('span', { textContent: undo.text }), el('button', { type: 'button', id: 'namesUndo', textContent: '되돌리기', onclick: () => { const { id, prev } = undo; void send('names.press', { what: 'undo' }).catch(() => {}); void change({ op: 'restore', id, prev }); } })),
  ].flat().filter(Boolean));
  sift();
  const back = keep && root.querySelector(keep); if (back) { back.focus({ preventScroll: true }); if (caret !== null) back.setSelectionRange(caret, caret); }
}
[tab] = await chrome.tabs.query({ active: true, currentWindow: true });
try { const { host } = new URL(tab.url); here = Object.keys(SITE).find(site => SITE[site].host === host) || ''; } catch { here = ''; }
await load(); draw();
