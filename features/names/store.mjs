// The list has one writer: every page and the popup ask the service worker, which applies changes one at a time.
import './core.js';
import './table.js';
const core = globalThis.KarmoNames, { TABLE, TAGS, COMMON } = globalThis.KarmoNamesTable;
export const KEY = 'karmolabNames', TRIAL = 'karmolabNamesTrial', SEEN = 'karmolabNamesSeen', EXCUSED = 'karmolabNamesExcused';
const COUNTS = ['fav', 'hide', 'outside', 'unknown', 'alias', 'openFav', 'openOther', 'undo', 'wrongFav', 'wrongHide'], PRESSES = COUNTS.slice(5);
let tail = Promise.resolve();
export const serial = action => { const run = tail.then(action); tail = run.catch(() => {}); return run; };
export async function read() {
  const saved = (await chrome.storage.local.get(KEY))[KEY] || {};
  const list = core.cleanList(saved.list);
  return { list, next: Math.max(1, +saved.next || 1, ...list.map(entry => entry.id + 1)), sites: { youtube: saved.sites?.youtube === true, arca: saved.sites?.arca === true } };
}
const write = state => chrome.storage.local.set({ [KEY]: state });
export const spellings = (name, where) => (where === 'tag' ? TAGS : TABLE).find(row => row.some(value => core.same(value, name)));

// Returns the row as it was (prev), so whoever asked can offer an undo of that one row.
export const edit = message => serial(async () => {
  const state = await read(), list = state.list, entry = list.find(item => item.id === message.id);
  let changed = null, prev = entry ? structuredClone(entry) : null;
  if (message.op === 'put') {
    const stance = message.stance === 'hide' ? 'hide' : 'fav', person = typeof message.person === 'string' ? message.person : '', where = message.where === 'tag' ? 'tag' : undefined;
    const picked = message.person !== undefined, old = core.find(list, { name: message.name, id: person, where, person: picked });
    if (old?.stance === stance && core.active(old)) return { entry: old, prev: old, already: true };
    prev = old ? structuredClone(old) : null;
    if (old) { flip(old, stance, list); delete old.until; delete old.span; changed = old; } // a period that ran out starts over
    else {
      if (list.length >= core.MAX.list) throw new Error(`이름은 ${core.MAX.list}개까지`);
      // A channel keeps its own name. Named like a work or an everyday word, it colours that channel only.
      const known = spellings(message.name, where), row = person ? null : known, name = row?.[0] || message.name;
      const only = Boolean(person) && (Boolean(known) || COMMON.has(name) || [...core.squeeze(name)].length <= 2);
      changed = core.clean({ id: state.next, name, also: row ? row.slice(1) : [], stance, only, color: stance === 'fav' ? core.freeColor(list) : undefined, ids: person ? [person] : [], where, sites: where ? message.sites : undefined });
      if (!changed) throw new Error('이름이 비어 있음');
      list.push(changed); state.next++;
    }
  } else if (message.op === 'restore') {
    const back = message.prev && core.clean({ ...message.prev, id: message.id }), at = list.indexOf(entry);
    if (back && at >= 0) list[at] = back; else if (back) { list.push(back); list.sort((a, b) => a.id - b.id); } else if (at >= 0) list.splice(at, 1);
    changed = back;
  } else if (!entry) throw new Error('이미 지운 이름');
  else if (message.op === 'remove') state.list = list.filter(item => item !== entry);
  else if (message.op === 'flip') { flip(entry, entry.stance === 'fav' ? 'hide' : 'fav', list); changed = entry; }
  else if (message.op === 'color' && core.COLORS.includes(message.color)) { entry.color = message.color; changed = entry; }
  else if (message.op === 'span' && [0, 3, 7].includes(message.days)) { if (message.days) { entry.until = Date.now() + message.days * 864e5; entry.span = message.days; } else { delete entry.until; delete entry.span; } changed = entry; }
  else if (message.op === 'also') { entry.also = core.clean({ ...entry, also: message.also }).also; changed = entry; }
  else if (message.op === 'only' && entry.ids) { if (message.only) entry.only = true; else delete entry.only; changed = entry; }
  else throw new Error('지원하지 않는 요청');
  await write(state);
  return { entry: changed, prev };
});
function flip(entry, stance, list) {
  entry.stance = stance;
  // From here on the row blocks the name itself. One account is blocked by the older per-site lists.
  if (stance === 'hide') { delete entry.ids; delete entry.nick; delete entry.only; }
  if (stance === 'fav') { delete entry.until; delete entry.span; entry.color ||= core.freeColor(list.filter(item => item !== entry)); }
}
// Cards the person marked as a wrong hit, as unreadable marks. Kept for two months, so a page reload does not bring them back.
export const excuse = mark => serial(async () => {
  if (typeof mark !== 'string' || !/^[0-9a-z]{1,20}$/.test(mark)) return;
  const old = ((await chrome.storage.local.get(EXCUSED))[EXCUSED] || []).filter(item => item[0] !== mark && item[1] > Date.now() - 60 * 864e5);
  await chrome.storage.local.set({ [EXCUSED]: [...old, [mark, Date.now()]].slice(-500) });
});
export const setSites = sites => serial(async () => { const state = await read(); state.sites = { ...state.sites, ...sites }; await write(state); return state.sites; });

// ---- seven day trial: counts only, on this device. No names, titles or addresses are kept.
export const readTrial = async () => (await chrome.storage.local.get(TRIAL))[TRIAL] || null;
const readSeen = async () => (await chrome.storage.local.get(SEEN))[SEEN] || null;
export const startTrial = () => serial(async () => {
  const trial = { start: Date.now(), offDay: 2 + crypto.getRandomValues(new Uint8Array(1))[0] % 5, days: {} };
  await chrome.storage.local.set({ [TRIAL]: trial, [SEEN]: { salt: crypto.randomUUID(), day: core.dayKey(), cards: [], subs: [] } });
  return trial;
});
export const stopTrial = () => serial(async () => { const trial = await readTrial(); if (trial) await chrome.storage.local.set({ [TRIAL]: { ...trial, stopped: trial.stopped || Date.now() } }); await chrome.storage.local.remove(SEEN); });
export const answerTrial = noticed => serial(async () => { const trial = await readTrial(); if (trial) await chrome.storage.local.set({ [TRIAL]: { ...trial, noticed: noticed === true } }); });
// The popup promises that what the trial compares with goes away when it ends, also when no page is open that day.
export const tidyTrial = () => serial(async () => { if (!core.running(await readTrial())) await chrome.storage.local.remove(SEEN); });
export const clearTrial = () => serial(() => chrome.storage.local.remove([TRIAL, SEEN]));
async function short(salt, value) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + value)));
  return btoa(String.fromCharCode(...bytes.slice(0, 6)));
}
async function record(change) {
  const trial = await readTrial();
  if (!core.running(trial)) { if (trial) await chrome.storage.local.remove(SEEN); return null; }
  const seen = await readSeen() || { salt: crypto.randomUUID(), cards: [], subs: [] }, day = core.dayKey();
  // Yesterday's card marks go away with yesterday, and so does the salt they were made with. Subscriptions keep their own.
  if (seen.day !== day) { seen.day = day; seen.cards = []; }
  const counts = trial.days[day] ||= Object.fromEntries(COUNTS.map(key => [key, 0]));
  await change(counts, seen);
  await chrome.storage.local.set({ [TRIAL]: trial, [SEEN]: seen });
  return { subs: seen.subs.length };
}
export const countCards = items => serial(() => record(async (counts, seen) => {
  const known = new Set(seen.cards);
  for (const item of items.slice(0, 200)) {
    if (typeof item?.key !== 'string') continue;
    const mark = await short(seen.salt + seen.day, item.key + (item.hide ? '|hide' : '|fav'));
    if (known.has(mark)) continue;
    known.add(mark); seen.cards.push(mark);
    counts[item.hide ? 'hide' : 'fav']++;
    if (item.alias) counts.alias++;
    if (item.hide) continue;
    // Arca pages know who is followed. YouTube people are compared with the subscriptions read on the first day.
    const inside = typeof item.inside === 'boolean' ? item.inside : item.person && seen.whole ? seen.subs.includes(await short(seen.salt, item.person)) : null;
    if (inside === null) counts.unknown++; else if (!inside) counts.outside++;
  }
}));
export const countPress = what => serial(() => PRESSES.includes(what) ? record(counts => { counts[what] = (counts[what] || 0) + 1; }) : null);
// Only a reading that reached the end counts: with half a list, half the followed people would look new.
export const rememberSubs = ids => serial(() => record(async (counts, seen) => {
  const all = new Set();
  for (const id of ids.slice(0, 5000)) if (typeof id === 'string' && id.length < 200) all.add(await short(seen.salt, id));
  if (all.size) { seen.subs = [...all]; seen.whole = true; }
}));
export const subsCount = async () => { const seen = await readSeen(); return seen?.whole ? seen.subs.length : 0; };
