// Names list: recognise one registered name across spellings without catching ordinary words. Pure functions only.
(() => {
  const HANGUL = /[가-힣]/, KATA = /[ァ-ヺーｦ-ﾟ]/, KANJI = /[一-鿿々]/, LATIN = /[a-z0-9]/;
  // Titles write the same name with or without these, so they count as a gap: Re:Zero, ReZero, Re Zero.
  const GAP = /[\s・·:/\-‐‑–—'’!&~〜]/, gapAt = code => !(code >= 0x3041 && code !== 0x30fb || code >= 97 && code <= 122 || code >= 48 && code <= 57) && GAP.test(String.fromCharCode(code)); // letters first: this runs on every character of every title
  // Everyday words that begin with a name.
  const LONGER = { 니케: ['니케이'], 명조: ['명조체'], 로아: ['로아큐', '로아커'], 아이마스: ['아이마스크'], 최애의아이: ['최애의아이돌', '최애의아이템'] };
  // A one-syllable name may only be followed by a particle, never by another word.
  const PARTICLE = /^(은|는|이|가|을|를|의|에|도|만|로|과|와|랑|야|요|임|함|부터|까지|에서|처럼|보다|이랑|이나|하고|인데|에게)(?![가-힣])/;
  const COLORS = ['#0c9a8d', '#e5484d', '#3b82f6', '#8b5cf6', '#e64980', '#2f9e44', '#a87b00', '#d9480f'];
  const MAX = { list: 1000, name: 200, also: 20, ids: 10 };
  const wide = value => String(value ?? '').normalize('NFKC').replace(/×/g, 'x'), norm = value => wide(value).toLowerCase();
  const squeezed = new Map(); // names and channel names come back on every card
  function squeeze(value) {
    const key = String(value ?? ''); let out = squeezed.get(key);
    if (out === undefined) { out = prepare(key.replace(/\n/g, ' ')).flat || norm(key).replace(/\s+/g, ''); if (squeezed.size > 4000) squeezed.clear(); squeezed.set(key, out); }
    return out;
  }
  const same = (a, b) => { const x = squeeze(a); return x !== '' && x === squeeze(b); };
  // Text without its gaps, plus where every kept character stood. Line breaks stay: they separate title, person and tags.
  function prepare(value) {
    const raw = norm(value), cased = wide(value), map = []; let flat = '';
    for (let i = 0; i < raw.length; i++) if (raw[i] === '\n' || !gapAt(raw.charCodeAt(i))) { flat += raw[i]; map.push(i); }
    return { raw, cased: cased.length === raw.length ? cased : raw, flat, map };
  }
  function compile(name) {
    const own = prepare(String(name ?? '').replace(/\s+/g, ' ').trim()), { flat } = own; if (!flat) return () => false;
    const gap = (map, k) => map[k] - map[k - 1] > 1, gaps = new Set(); for (let k = 1; k < flat.length; k++) if (gap(own.map, k)) gaps.add(k);
    // "LoL" is the game, "lol" is laughter.
    const exact = own.cased.length <= 3 && /[a-z][A-Z]/.test(own.cased) ? own.cased : '', longer = LONGER[flat];
    const first = flat[0], last = flat.at(-1), size = [...flat].length;
    // Gaps may differ in both directions, except for names too short to survive it ("a go" is not "ago").
    const loose = gaps.size > 0 || size >= (LATIN.test(first) && LATIN.test(last) ? 6 : 3);
    return text => {
      const hay = loose ? text.flat : text.raw;
      for (let i = hay.indexOf(flat); i >= 0; i = hay.indexOf(flat, i + 1)) {
        const start = loose ? text.map[i] : i, end = loose ? text.map[i + flat.length - 1] + 1 : i + flat.length;
        const before = text.raw[start - 1] || '', after = text.raw.slice(end, end + 6);
        if (HANGUL.test(first) && size <= 2 && HANGUL.test(before)) continue;
        if (KANJI.test(first) && size <= 2 && KANJI.test(before)) continue;
        if (exact && text.cased.slice(start, end) !== exact) continue;
        if (longer?.some(word => hay.startsWith(word, i))) continue;
        // Reading over a gap the name does not have ("아이유" in "아이 유치원") needs whole words on both sides.
        if (loose && size > 1) { let over = false; for (let k = 1; k < flat.length && !over; k++) over = gap(text.map, i + k) && !gaps.has(k); if (over && ((HANGUL.test(first) && HANGUL.test(before)) || (HANGUL.test(last) && HANGUL.test(after[0] || '') && !PARTICLE.test(after)))) continue; }
        if (HANGUL.test(first) && size === 1 && HANGUL.test(after[0] || '') && !PARTICLE.test(after)) continue;
        if (KATA.test(first) && size <= 4 && KATA.test(before)) continue;
        if (KATA.test(last) && size <= 4 && KATA.test(after[0] || '')) continue;
        if (LATIN.test(first) && LATIN.test(before)) continue;
        if (LATIN.test(last) && LATIN.test(after[0] || '') && !/^s(?![a-z0-9])/.test(after)) continue;
        return true;
      }
      return false;
    };
  }
  const contains = (name, text) => compile(name)(prepare(text));

  // One account only: a blocked person, or a favourite picked from a board nickname. Display names repeat across people.
  const byAccount = entry => Boolean(entry.ids?.length) && (entry.stance === 'hide' || Boolean(entry.nick));
  // only: a channel picked from a card whose name is an everyday word ("하루") or a work. It colours that channel, not titles.
  const active = (entry, now = Date.now()) => !entry.until || entry.until > now;
  // list entry: { id, name, also[], stance: 'fav' | 'hide', color?, until?, span?, ids?, nick?, where?: 'tag', sites? }
  // card: { site, title, person: { id, name, nick? }, place, tags[] }
  // Order: blocked account or blocked site mark, favourite person, blocked word, favourite word.
  function build(list, now = Date.now()) {
    const rules = list.filter(entry => active(entry, now)).map(entry => {
      const names = byAccount(entry) ? [] : [entry.name, ...(entry.also || [])];
      return { entry, fav: entry.stance !== 'hide', tag: entry.where === 'tag', ids: new Set(entry.ids || []), names, keys: names.map(squeeze), tests: entry.where === 'tag' || entry.only ? [] : names.map(compile) };
    });
    return card => {
      const who = card.person || {}, whoKey = squeeze(who.name), tags = (card.tags || []).map(squeeze);
      // On a channel's own page its name is on every card and says nothing about one video.
      const text = prepare([card.title, card.implied ? '' : who.name, card.place, ...(card.tags || [])].filter(Boolean).join('\n'));
      const hits = [];
      for (const rule of rules) {
        if (rule.entry.sites && !rule.entry.sites.includes(card.site)) continue;
        if (rule.tag) { const at = rule.keys.findIndex(key => tags.includes(key)); if (at >= 0) hits.push({ rule, strong: !rule.fav, person: false, alias: at > 0 }); continue; }
        // A board nickname (who.nick) may belong to several people, so there the name is only a word in the text.
        const account = Boolean(who.id && rule.ids.has(who.id)), named = whoKey && !who.nick ? rule.keys.indexOf(whoKey) : -1;
        if (account || (rule.fav && named >= 0)) { hits.push({ rule, strong: !rule.fav, person: rule.fav, alias: !account && named > 0 }); continue; }
        const at = rule.tests.findIndex(test => test(text)); if (at >= 0) hits.push({ rule, strong: false, person: false, alias: at > 0 });
      }
      const favs = hits.filter(hit => hit.rule.fav).sort((a, b) => b.person - a.person);
      const hide = hits.find(hit => !hit.rule.fav && hit.strong) || (favs[0]?.person ? null : hits.find(hit => !hit.rule.fav));
      const top = hide || favs[0];
      return { hide: hide?.rule.entry || null, favs: favs.map(hit => hit.rule.entry), alias: Boolean(top?.alias) };
    };
  }

  const text = (value, max) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
  function clean(raw) {
    const name = text(raw?.name, MAX.name); if (!name || !Number.isSafeInteger(raw.id)) return null;
    const entry = { id: raw.id, name, also: [...new Set((Array.isArray(raw.also) ? raw.also : []).map(value => text(value, MAX.name)).filter(value => value && !same(value, name)))].slice(0, MAX.also), stance: raw.stance === 'hide' ? 'hide' : 'fav' };
    if (/^#[0-9a-f]{6}$/i.test(raw.color)) entry.color = raw.color;
    if (entry.stance === 'hide' && Number.isFinite(raw.until)) { entry.until = raw.until; entry.span = +raw.span || 0; }
    const ids = (Array.isArray(raw.ids) ? raw.ids : []).filter(value => /^[a-z]+:.{1,200}$/.test(value)).slice(0, MAX.ids);
    if (ids.length) entry.ids = ids;
    if (raw.nick === true && ids.length) entry.nick = true;
    if (raw.only === true && ids.length && entry.stance === 'fav') entry.only = true;
    if (raw.where === 'tag') entry.where = 'tag';
    const sites = (Array.isArray(raw.sites) ? raw.sites : []).filter(value => /^[a-z]{2,20}$/.test(value));
    if (sites.length) entry.sites = sites;
    return entry;
  }
  const cleanList = raw => (Array.isArray(raw) ? raw : []).map(clean).filter(Boolean).slice(0, MAX.list);
  const freeColor = list => COLORS.find(color => !list.some(entry => entry.stance === 'fav' && entry.color === color)) || COLORS[list.length % COLORS.length];
  // The row a name already has: the same account first, then the same spelling with the same reach.
  const find = (list, { name, id, where, person }) => (id && list.find(entry => entry.ids?.includes(id)))
    || list.find(entry => !byAccount(entry) && (!entry.only || person) && (entry.where || '') === (where || '') && [entry.name, ...entry.also].some(value => same(value, name))) || null;

  // The seven day trial, counted in local calendar days. Colours stay off for one whole day.
  const dayKey = (now = Date.now()) => { const d = new Date(now); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const DAYS = 7;
  const trialDay = (trial, now = Date.now()) => { if (!trial?.start) return 0; const at = value => { const d = new Date(value); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); }; return Math.round((at(now) - at(trial.start)) / 864e5) + 1; };
  const running = (trial, now) => { const day = trialDay(trial, now); return day >= 1 && day <= DAYS && !trial.stopped; };
  const quiet = (trial, now) => running(trial, now) && trialDay(trial, now) === trial.offDay;

  const api = { norm, same, squeeze, prepare, compile, contains, build, byAccount, active, clean, cleanList, freeColor, find, dayKey, trialDay, running, quiet, COLORS, DAYS, MAX };
  globalThis.KarmoNames = api; if (typeof module !== 'undefined') module.exports = api;
})();
