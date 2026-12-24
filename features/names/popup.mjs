// Names list tab of the popup: what is on this page, adding and finding names, the list itself, and the seven day trial.
import './core.js';
import './table.js';
const N = globalThis.KarmoNames, { COMMON } = globalThis.KarmoNamesTable, root = document.getElementById('namesSection');
const SITE = { youtube: { name: '유튜브', origins: ['https://www.youtube.com/*'], host: 'www.youtube.com' }, arca: { name: '아카라이브', origins: ['https://arca.live/*'], host: 'arca.live' } };
const SPAN = { 0: '계속', 3: '3일', 7: '1주' };
const COLOR_NAMES = ['청록', '빨강', '파랑', '보라', '분홍', '초록', '겨자', '주황'];
let state = null, page = null, tab = null, here = '', openId = 0, undo = null, notice = '', armed = '', asked = false, older = [], held = false, waiting = false;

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
  page = await ask({ type: 'names.page' }); asked = true;
  // People already blocked or followed in the older lists. They stay there; here they are only found.
  const saved = await chrome.storage.local.get(null), arca = (map, label) => Object.entries(map?.arca || {}).map(([key, user]) => ({ name: user?.name || key, label }));
  older = [...Object.entries(saved).filter(([key]) => key.startsWith('blockedChannel:')).map(([, user]) => ({ name: user?.name || '', label: '유튜브 차단' })), ...arca(saved.blocklist, '아카라이브 차단'), ...arca(saved.likelist, '아카라이브 팔로우')].filter(row => row.name);
}
const refresh = async () => { try { await load(); } catch (error) { notice = error.message; } draw(); };
async function change(data, message) {
  notice = '';
  try {
    const done = await send('names.edit', data), { entry } = done;
    undo = message && !done.already ? { text: message(done), id: (entry || done.prev).id, prev: done.prev } : null;
    if (done.already) { openId = entry.id; notice = `"${entry.name}" 이미 ${entry.stance === 'fav' ? '최애' : '차단'}에 있음`; }
    else if (entry && data.op === 'put') {
      const blocked = entry.stance === 'fav' && older.find(row => row.label.endsWith('차단') && N.same(row.name, entry.name));
      if (blocked) notice = `"${entry.name}" 은 ${blocked.label} 목록에도 있어 그 사람 글은 계속 숨김. 차단은 왼쪽 ${blocked.label.split(' ')[0]} 탭에서 풀기`;
      else if (!entry.only && !entry.where) { const common = [entry.name, ...entry.also].find(name => COMMON.has(name)); if (common) notice = `"${common}" 은 흔한 말이라 다른 글도 걸릴 수 있음. 걸리면 ${common === entry.name ? '지우고 더 긴 이름으로 다시 추가' : '다른 표기에서 빼기'}`; }
    }
    // The page repaints itself on the storage change; its counts follow a moment later.
    await new Promise(done => setTimeout(done, 120));
  } catch (error) { undo = null; notice = error.message; }
  await refresh();
}
async function turnOn(site) {
  // The permission question needs this click, so nothing is awaited before it. It may also close this popup:
  // the worker remembers what was being turned on and finishes once permission is given.
  try {
    if (!state.granted[site]) { void send('names.want', { site }).catch(() => {}); if (!await chrome.permissions.request({ origins: SITE[site].origins })) { notice = `${SITE[site].name} 권한이 없어 켜지 못함`; return draw(); } }
    await send('names.sites', { sites: { [site]: true } }); await refresh();
    for (let i = 0; i < 20 && site === here && !page?.on; i++) { await new Promise(done => setTimeout(done, 150)); await load(); }
  } catch (error) { notice = error.message; }
  draw();
}
const view = data => ask({ type: 'names.page.view', ...data }).then(answer => { page = answer; draw(); });

function pageLine() {
  if (!here) return el('div', { className: 'kn-page' }, '유튜브와 아카라이브에서 동작');
  if (!state.sites[here] || !state.granted[here]) return el('div', { className: 'kn-page' }, SITE[here].name, el('button', { type: 'button', className: 'kn-solid', id: 'namesOn', textContent: '이 사이트에서 켜기', onclick: () => void turnOn(here) }));
  if (!asked) return el('div', { className: 'kn-page', role: 'status' }, '이 화면 확인 중');
  if (!page?.on) return el('div', { className: 'kn-page' }, '이 탭을 새로고침하면 동작');
  if (page.broken) return el('div', { className: 'kn-page', role: 'status' }, { cards: '이 화면의 카드를 못 읽음. 사이트가 바뀐 듯함', titles: '카드 제목을 못 읽음. 사이트가 바뀐 듯함', people: '카드의 사람을 못 읽음. 사이트가 바뀐 듯함' }[page.broken]);
  return el('div', { className: 'kn-page' },
    el('span', {}, '최애 ', el('b', { textContent: page.fav })),
    el('button', { type: 'button', id: 'namesPeek', disabled: !page.hide, 'aria-pressed': String(page.peek), title: '숨긴 카드 보기', onclick: () => void view({ peek: !page.peek }) }, '숨김 ', el('b', { textContent: page.hide })),
    el('label', {}, el('input', { type: 'checkbox', id: 'namesOnly', checked: page.only, onchange: event => void view({ only: event.target.checked }) }), '최애만'));
}
const put = (name, stance, extra = {}) => change({ op: 'put', name, stance, ...extra }, done => `${done.entry.name} ${stance === 'fav' ? '최애로' : '차단'}`);
function pick(row) {
  // A channel is blocked as a channel, by the page, in the same list as the older block buttons.
  const person = Boolean(row.person), cut = person && page.cut;
  const act = stance => person && stance === 'hide' ? ask({ type: 'names.page.block', name: row.name, id: row.id }).then(() => new Promise(done => setTimeout(done, 500))).then(refresh) : put(row.name, stance, { person: person ? row.id : undefined, where: row.where, sites: row.site && [row.site] });
  return el('li', { className: 'kn-pick' }, el('span', { className: 'kn-name', textContent: row.name }), el('span', { className: 'kn-count', textContent: `${person ? '채널, ' : ''}${row.n}개` }),
    ['fav', 'hide'].map(stance => { const label = stance === 'fav' ? '최애' : person ? '채널 차단' : '차단', off = stance === 'hide' && cut; return el('button', { type: 'button', disabled: Boolean(off), title: off || label, 'aria-label': `${row.name} ${label}`, 'data-at': `pick ${row.name} ${stance}`, onclick: () => void act(stance) }, icon(stance)); }));
}
function entryRow(entry) {
  const open = openId === entry.id, n = page?.by?.[entry.id], over = !N.active(entry);
  const also = [entry.only && '채널만', entry.where === 'tag' && `${(entry.sites || []).map(site => SITE[site]?.name || site).join(', ')} 표시`, ...entry.also].filter(Boolean).join(', ');
  const head = el('button', { type: 'button', className: 'kn-head', 'aria-expanded': String(open), 'data-id': entry.id, 'data-at': 'row ' + entry.id, onclick: () => { openId = open ? 0 : entry.id; draw(); } }, el('i'), el('span', { className: 'kn-name', textContent: entry.name }), el('span', { className: 'kn-also', textContent: also }), el('span', { className: 'kn-count', textContent: over ? '끝남' : n ? `${n}개` : '' }), icon('down'));
  const row = el('li', { className: entry.stance === 'fav' ? 'kn-fav' : 'kn-hide' }, head);
  if (entry.color) row.style.setProperty('--c', entry.color);
  if (!open) return row;
  const id = entry.id, colors = el('div', { className: 'kn-colors', role: 'group', 'aria-label': '색' }, N.COLORS.map((color, i) => { const button = el('button', { type: 'button', 'aria-label': COLOR_NAMES[i], title: COLOR_NAMES[i], 'data-at': 'color ' + color, 'aria-pressed': String(entry.color === color), onclick: () => void change({ op: 'color', id, color }) }); button.style.setProperty('--c', color); return button; }));
  const spans = el('div', { className: 'kn-line', role: 'group', 'aria-label': '차단 기간' }, Object.entries(SPAN).map(([days, label]) => el('button', { type: 'button', textContent: label, 'data-at': 'span ' + days, 'aria-pressed': String((entry.span || 0) === +days), onclick: () => void change({ op: 'span', id, days: +days }) })));
  row.append(el('div', { className: 'kn-edit' }, entry.stance === 'fav' ? colors : spans,
    entry.where === 'tag' ? null : el('label', {}, '다른 표기, 쉼표로 나눔', el('input', { type: 'text', id: 'namesAlso', value: entry.also.join(', '), autocomplete: 'off', onchange: event => void change({ op: 'also', id, also: event.target.value.split(',') }) })),
    entry.ids && entry.stance === 'fav' ? el('label', { className: 'kn-check' }, '제목에 나온 이름도 찾기', el('input', { type: 'checkbox', checked: !entry.only, 'data-at': 'only', onchange: event => void change({ op: 'only', id, only: !event.target.checked }) })) : null,
    el('div', { className: 'kn-line' },
      el('button', { type: 'button', textContent: entry.stance === 'fav' ? '차단으로' : '최애로', 'data-at': 'flip', onclick: () => void change({ op: 'flip', id }, done => `${done.entry.name} ${done.entry.stance === 'fav' ? '최애로' : '차단으로'} 바꿈`) }),
      el('button', { type: 'button', textContent: '지우기', 'data-at': 'remove', onclick: () => { openId = 0; void change({ op: 'remove', id }, () => `${entry.name} 지움`); } }))));
  return row;
}
const group = (title, rows) => rows.length ? [el('h2', { textContent: title }), el('ul', {}, rows)] : [];

// Ending the trial and erasing its numbers cannot be undone, so those buttons ask once more.
const twice = (name, label, sure, action) => el('button', { type: 'button', id: name, textContent: armed === name ? sure : label, onclick: () => { if (armed !== name) { armed = name; return draw(); } armed = ''; void action(); } });
function trialPart() {
  const { trial } = state, day = N.trialDay(trial), run = action => async () => { try { await send('names.trial', action); } catch (error) { notice = error.message; } await refresh(); };
  if (!trial) return [el('h2', { textContent: '일주일 시험' }), el('p', { textContent: '최애 색이 정말 쓸모 있는지 숫자로 확인. 이 기기에만 세고 이름, 제목, 주소는 남기지 않음. 2일째에서 6일째 사이 하루는 말없이 색을 끔' }), el('div', { className: 'kn-line kn-trial' }, el('button', { type: 'button', id: 'namesTrialStart', textContent: '시험 시작', onclick: run({ op: 'start' }) }))];
  const over = trial.stopped || day > N.DAYS, days = Object.entries(trial.days), sum = key => days.reduce((all, [, row]) => all + (row[key] || 0), 0);
  const rested = !trial.stopped || N.trialDay(trial, trial.stopped) >= trial.offDay, restDay = over && rested ? N.dayKey(trial.start + (trial.offDay - 1) * 864e5) : '';
  const parts = [el('h2', { textContent: over ? '일주일 시험 끝' : `일주일 시험 ${day}일째` })];
  if (!over && !state.subs) parts.push(el('p', { textContent: '첫날 한 번: 구독 채널 화면을 끝까지 내려 구독한 사람을 가려냄. 시험이 끝나면 지움' }), el('div', { className: 'kn-line kn-trial' }, el('button', { type: 'button', textContent: '구독 채널 읽기', disabled: !state.sites.youtube, onclick: () => void chrome.tabs.create({ url: 'https://www.youtube.com/feed/channels#kl-names' }) })));
  if (days.length) {
    const cols = [['본 최애', ['fav']], ['연 최애', ['openFav']], ['연 나머지', ['openOther']], ['구독 밖', ['outside']], ['숨김', ['hide']], ['다른 표기', ['alias']], ['고침', ['undo', 'wrongFav', 'wrongHide']]];
    const answered = typeof trial.noticed === 'boolean'; // the quiet day is named only after the question about it
    parts.push(el('table', {}, el('thead', {}, el('tr', {}, el('th', { textContent: '날' }), cols.map(([label]) => el('th', { textContent: label })))), el('tbody', {}, days.map(([key, row]) => el('tr', {}, el('td', {}, key.slice(5).replace('-', '.'), answered && key === restDay && el('small', { textContent: '색 끔' })), cols.map(([, keys]) => el('td', { textContent: keys.reduce((all, name) => all + (row[name] || 0), 0) })))))));
    if (sum('unknown')) parts.push(el('p', { textContent: `구독인지 모르는 최애 ${sum('unknown')}개는 "구독 밖" 숫자에서 뺌` }));
  }
  if (!over) parts.push(el('div', { className: 'kn-line kn-trial' }, twice('namesTrialStop', '시험 멈추기', '정말 멈추기. 이어서 할 수 없음', run({ op: 'stop' }))));
  else {
    if (!rested) parts.push(el('p', { textContent: '색을 끄는 날이 오기 전에 멈춤' }));
    else if (typeof trial.noticed !== 'boolean') parts.push(el('p', { textContent: '색이 꺼져 있던 날을 쓰다가 알아챘나?' }), el('div', { className: 'kn-line kn-trial' }, el('button', { type: 'button', textContent: '알아챔', onclick: run({ op: 'noticed', value: true }) }), el('button', { type: 'button', textContent: '몰랐음', onclick: run({ op: 'noticed', value: false }) })));
    else parts.push(el('p', { textContent: `색을 끈 날: ${trial.offDay}일째. ${trial.noticed ? '알아챔' : '몰랐음'}` }));
    parts.push(el('div', { className: 'kn-line kn-trial' }, twice('namesTrialClear', '기록 지우기', '정말 지우기', run({ op: 'clear' }))));
  }
  return parts;
}
// The box stays the same element for as long as the popup is open: redrawing it would break Korean typed half way.
const input = el('input', { type: 'text', id: 'namesAdd', placeholder: '이름 추가, 찾기', 'aria-label': '추가하거나 찾을 이름', autocomplete: 'off', maxLength: 200, oninput: () => sift() });
const add = stance => { const name = input.value.trim(); if (!name) return input.focus(); input.value = ''; void put(name, stance); };
input.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || event.isComposing) return;
  event.preventDefault();
  // Enter opens what is already there. Only a name found nowhere is added.
  const name = input.value.trim(), exact = name && state && N.find(state.list, { name }), shown = name && root.querySelector('[data-find] li:not([hidden]) [data-id]');
  if (exact || shown) { openId = exact ? exact.id : +shown.dataset.id; input.value = ''; draw(); } else add('fav');
});
const form = el('form', { className: 'kn-add', onsubmit: event => { event.preventDefault(); add(event.submitter?.dataset.as || 'fav'); } }, input, ['fav', 'hide'].map(stance => el('button', { type: 'submit', 'data-as': stance, title: stance === 'fav' ? '최애' : '차단', 'aria-label': stance === 'fav' ? '최애로 추가' : '차단으로 추가' }, icon(stance))));
const top = el('div', { className: 'kn-part' }), rest = el('div', { className: 'kn-part' });
root.replaceChildren(top, form, rest);
function sift() {
  const wanted = N.squeeze(input.value); let found = 0;
  for (const list of rest.querySelectorAll('[data-find] ul')) {
    let any = 0;
    for (const row of list.children) { const entry = state.list.find(item => item.id === +row.querySelector('[data-id]')?.dataset.id); row.hidden = Boolean(wanted) && !N.squeeze(entry ? [entry.name, ...entry.also].join(' ') : row.querySelector('.kn-name').textContent).includes(wanted); if (!row.hidden) any++; }
    list.hidden = !any; list.previousElementSibling.hidden = !any; found += any;
  }
  const theirs = wanted ? older.filter(row => N.squeeze(row.name).includes(wanted)).slice(0, 5) : [];
  rest.querySelector('#namesOlder')?.replaceChildren(...group('원래 목록에 있음', theirs.map(row => el('li', { className: 'kn-old' }, el('span', { className: 'kn-name', textContent: row.name }), el('span', { className: 'kn-count', textContent: row.label })))));
  const none = rest.querySelector('#namesNone'); if (none) none.hidden = !wanted || found > 0 || theirs.length > 0;
}
let shownId = 0;
function draw() {
  if (held) { waiting = true; return; } // not under a finger that is still down
  if (!state) { top.replaceChildren(el('div', { className: 'kn-page', role: 'alert' }, notice || '목록을 못 읽음', el('button', { type: 'button', className: 'kn-solid', textContent: '다시', onclick: () => { notice = ''; void refresh(); } }))); return; }
  const active = document.activeElement, inside = active !== input && root.contains(active), keep = !inside ? '' : active.id ? '#' + active.id : active.dataset.at ? `[data-at="${CSS.escape(active.dataset.at)}"]` : '';
  const { list } = state, favs = list.filter(entry => entry.stance === 'fav'), hides = list.filter(entry => entry.stance === 'hide');
  top.replaceChildren(...[pageLine(), page?.held && el('p', { role: 'status', textContent: '이 화면은 ' + page.held })].filter(Boolean));
  rest.replaceChildren(...[
    notice && el('p', { role: 'status', textContent: notice }),
    el('p', { id: 'namesNone', hidden: true, textContent: '목록에 없음. 하트나 차단을 누르면 추가' }),
    el('div', { id: 'namesOlder' }),
    el('div', { 'data-find': '' }, ...group('이 화면', (page?.here || []).map(pick)), ...group('최애', favs.map(entryRow)), ...group('차단', hides.map(entryRow))),
    !list.length && el('p', { textContent: '좋아하는 이름은 하트, 안 볼 이름은 차단. 카드에 마우스를 올려도 하트가 나옴' }),
    el('h2', { textContent: '켠 사이트' }),
    el('div', { className: 'kn-site' }, Object.entries(SITE).map(([site, info]) => el('label', {}, info.name, el('input', { type: 'checkbox', checked: state.sites[site] && state.granted[site], 'data-site': site, 'data-at': 'site ' + site, onchange: event => event.target.checked ? void turnOn(site) : void send('names.sites', { sites: { [site]: false } }).catch(error => { notice = error.message; }).then(refresh) })))),
    el('p', { textContent: '아카라이브: 켜 둔 동안 여러 번 쓴 작성자를 칠하던 색은 쉼. 팔로우한 사람이 곧 최애' }),
    ...trialPart(),
    undo && el('div', { className: 'kn-undo', role: 'status' }, el('span', { textContent: undo.text }), el('button', { type: 'button', id: 'namesUndo', textContent: '되돌리기', onclick: () => { const { id, prev } = undo; void send('names.press', { what: 'undo' }).catch(() => {}); void change({ op: 'restore', id, prev }); } })),
  ].flat().filter(Boolean));
  sift();
  const row = openId && rest.querySelector(`[data-id="${openId}"]`);
  if (row && shownId !== openId) row.closest('li').scrollIntoView({ block: 'nearest' });
  shownId = openId;
  if (inside && !root.contains(document.activeElement)) (keep && root.querySelector(keep) || row || input).focus({ preventScroll: true });
}
// The second half of a double click would land on whatever took the button's place.
root.addEventListener('click', event => { if (event.detail > 1 && event.target.closest('.kn-pick button, .kn-trial button, .kn-undo button')) { event.preventDefault(); event.stopPropagation(); } }, true);
addEventListener('pointerdown', () => { held = true; }, true);
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => setTimeout(() => { held = false; if (waiting) { waiting = false; draw(); } }), true);
[tab] = await chrome.tabs.query({ active: true, currentWindow: true });
try { const { host } = new URL(tab.url); here = Object.keys(SITE).find(site => SITE[site].host === host) || ''; } catch { here = ''; }
try { state = await send('names.get'); draw(); } catch (error) { notice = error.message; }
await refresh();
