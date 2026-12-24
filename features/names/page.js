// Names list page script: reads cards, colours favourites, removes blocked ones, and puts a heart on every card.
(() => {
  if (globalThis.karmoNamesPage) return;
  const STOP = 'kl-names-stop', N = globalThis.KarmoNames, T = globalThis.KarmoNamesTable, html = document.documentElement;
  // A copy left behind by an extension update hears this first and takes its marks away. Then this copy paints.
  document.dispatchEvent(new Event(STOP));
  globalThis.karmoNamesPage = true;
  const KEYS = ['karmolabNames', 'karmolabNamesTrial', 'likelist', 'karmoSettings'];
  const HEART = 'M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5'; // Lucide (ISC)
  const text = node => (node?.textContent || '').replace(/\s+/g, ' ').trim();

  // ---- one reader per site. read() returns { key, title, person: { id, name, nick? }, place, tags[], implied? }
  const YT_ID = /^\/(?:channel\/(UC[\w-]{22})|(@[^/]+))(?:\/|$)/;
  const channelId = href => { try { const url = new URL(href, location.origin); const m = url.origin === 'https://www.youtube.com' && decodeURIComponent(url.pathname).match(YT_ID); return m ? m[1] || m[2].toLowerCase() : ''; } catch { return ''; } };
  const YT_CARDS = 'ytd-video-renderer,ytd-rich-item-renderer,ytd-grid-video-renderer,ytd-compact-video-renderer,yt-lockup-view-model,ytd-reel-item-renderer,yt-shorts-lockup-view-model,ytm-shorts-lockup-view-model';
  const readers = {
    youtube: {
      cards: YT_CARDS,
      links: 'a[href*="/watch?v="]:has(img),a[href*="/shorts/"]:has(img)',
      elsewhere: 'ytd-playlist-video-renderer,ytd-playlist-panel-video-renderer,ytd-playlist-panel-renderer,ytd-comments,ytd-watch-metadata,ytd-structured-description-content-renderer,ytd-engagement-panel-section-list-renderer,ytd-notification-renderer,ytd-miniplayer',
      page() { const id = channelId(location.href); return id ? { id: 'youtube:' + id, name: text(document.querySelector('yt-page-header-view-model h1,ytd-channel-name#channel-name yt-formatted-string')) } : null; },
      read(el, page) {
        const link = el.querySelector('a[href*="/watch?"],a[href*="/shorts/"]')?.getAttribute('href') || '';
        const title = el.querySelector('#video-title,h3,.shortsLockupViewModelHostMetadataTitle');
        const card = { key: link.match(/(?:\/shorts\/|[?&]v=)([\w-]{11})/)?.[1] || '', title: title?.getAttribute('title') || text(title), person: null, place: '', tags: [], short: link.startsWith('/shorts/') };
        for (const a of el.querySelectorAll('#channel-name a[href],ytd-channel-name a[href],yt-content-metadata-view-model a[href],yt-lockup-metadata-view-model a[href]')) { const id = channelId(a.getAttribute('href')); if (id && text(a)) { card.person = { id: 'youtube:' + id, name: text(a) }; break; } }
        if (!card.person) { const known = globalThis.KarmoUserBlock?.person?.(el); if (known) card.person = { id: 'youtube:' + known.id, name: known.name }; }
        // Next to a playing video the channel is plain text without a link: the first of two lines.
        if (!card.person && !page) { const rows = el.querySelectorAll('.ytContentMetadataViewModelMetadataRow'); const name = rows.length > 1 && text(rows[0].querySelector('[role="text"]') || rows[0]); if (name) card.person = { id: '', name }; }
        if (!card.person && page) { card.person = page; card.implied = true; }
        for (const badge of el.querySelectorAll('badge-shape,ytd-badge-supported-renderer')) { const row = T.TAGS.find(names => names.some(name => N.same(name, text(badge)))); if (row && !card.tags.includes(row[0])) card.tags.push(row[0]); }
        return card;
      },
      box: el => { const wrap = el.closest('.ytGridShelfViewModelGridShelfItem') || el.closest('ytd-rich-item-renderer,ytm-shorts-lockup-view-model-v2'); return wrap && wrap.querySelectorAll(YT_CARDS).length <= 2 ? wrap : el; },
      edge: el => el.querySelector('.shortsLockupViewModelHostThumbnailParentContainer') || el.querySelector('yt-thumbnail-view-model,ytd-thumbnail'),
      place(el, heart) {
        const flow = el.matches('ytd-video-renderer') && el.querySelector('#meta');
        const at = flow || el.querySelector('.ytLockupMetadataViewModelTextContainer,.yt-lockup-metadata-view-model__text-container,.shortsLockupViewModelHostOutsideMetadata,.shortsLockupViewModelHostMetadata,#meta,#metadata,#details');
        if (!at || heart.parentElement === at) return;
        at.classList.toggle('kl-names-corner', !flow);
        const block = flow && at.querySelector(':scope > .kl-block-button'); if (block) block.before(heart); else at.append(heart);
      },
      canBlock: () => !globalThis.KarmoUserBlock?.block ? '새로고침하면 차단할 수 있음' : !KarmoUserBlock.on() ? '유튜브 탭에서 유저 차단을 켜면 쓸 수 있음' : '',
      block: el => KarmoUserBlock.block(el),
    },
    arca: {
      cards: 'a.vrow[href]:not(.head,.notice)',
      links: '.list-table a[href*="/b/"]', elsewhere: '.notice,.karmo-blocked-block',
      page: () => null,
      read(el) {
        const path = el.getAttribute('href').match(/\/b\/[^/?#]+\/\d+/)?.[0] || '', name = text(el.querySelector('.user-info [data-filter]')), known = globalThis.KarmoArca?.person?.(el);
        const badges = [...el.querySelectorAll('.badges .badge')];
        return { key: path, title: text(el.querySelector('.title')).replace(/\s*\[\d+\]$/, ''), person: name ? { id: known ? 'arca:' + known.key : '', name, nick: true } : null, place: text(badges.find(node => node.matches('.text-bg-success'))), tags: badges.filter(node => !node.matches('.text-bg-success')).map(text).filter(Boolean) };
      },
      box: el => el, edge: () => null,
      place(el, heart) {
        const own = el.querySelector(':scope > .kl-names-box'), theirs = el.querySelector('.karmo-btns');
        if (theirs) { if (heart.parentElement !== theirs) theirs.append(heart); own?.remove(); return; }
        if (heart.isConnected) return;
        const box = own || document.createElement('span'); box.className = 'kl-names-box'; box.append(heart); if (!own) el.append(box);
      },
      canBlock: () => globalThis.KarmoArca?.block ? '' : '아카라이브 탭에서 기능을 켜면 쓸 수 있음',
      block: (el, person) => KarmoArca.block(person.id.slice(5), person.name),
    },
  };
  const site = location.hostname === 'arca.live' ? 'arca' : 'youtube', reader = readers[site];

  let on = false, list = [], trial = null, follows = {}, judge = () => ({ hide: null, favs: [] }), rev = 0, page = null;
  let only = false, peek = false, hold = null, hooked = false;
  const seen = new Map(), excused = new Set(), told = new Set();

  // ---- reading and painting
  const outer = node => { let el = node?.closest?.(reader.cards) || null; for (let up = el; up; up = up.parentElement?.closest(reader.cards)) el = up; return el && !el.closest('.karmo-blocked-block') ? el : null; };
  function look(el) {
    const card = reader.read(el, page), sig = [card.key, card.title, card.person?.id, card.person?.name, card.place, card.tags.join(), card.implied].join('\n');
    let rec = seen.get(el);
    if (!rec) seen.set(el, rec = { el });
    // The picture or the outer box can arrive after the title, so those are compared too.
    if (rec.sig === sig && rec.rev === rev && rec.edge === reader.edge(el) && rec.box === reader.box(el)) { if (rec.heart) reader.place(el, rec.heart); return false; }
    Object.assign(rec, { sig, rev, card });
    paint(rec);
    return true;
  }
  function paint(rec) {
    const { el, card } = rec, box = reader.box(el);
    if (rec.box && rec.box !== box) strip(rec);
    rec.box = box; el.dataset.klCard = '';
    let { hide, favs, alias } = card.title ? judge({ site, ...card }) : { hide: null, favs: [], alias: false };
    // On the channel's own page every card is theirs: their favourite status saves cards but colours none.
    if (card.implied && !hide && favs[0] && (favs[0].ids?.includes(page.id) || [favs[0].name, ...favs[0].also].some(name => N.same(name, page.name)))) favs = [];
    if (excused.has(card.key + (hide ? '|hide' : '|fav'))) { if (hide) hide = null; else favs = []; }
    rec.hide = hide; rec.fav = hide ? null : favs[0] || null; rec.alias = alias;
    box.toggleAttribute('data-kl-gone', Boolean(hide));
    box.toggleAttribute('data-kl-fav', Boolean(rec.fav));
    box.toggleAttribute('data-kl-plain', !hide && !rec.fav);
    if (rec.fav) box.style.setProperty('--kl-c', rec.fav.color || N.COLORS[0]); else box.style.removeProperty('--kl-c');
    const edge = reader.edge(el);
    if (rec.edge && rec.edge !== edge) delete rec.edge.dataset.klEdge;
    rec.edge = edge; if (edge) edge.dataset.klEdge = '';
    if (card.title) {
      rec.heart ||= heartFor(rec);
      rec.heart.toggleAttribute('data-on', Boolean(rec.fav));
      const label = rec.fav ? `${rec.fav.name}, 이름 고르기` : `${card.person?.name && !card.implied ? card.person.name + ' 최애로, ' : ''}이름 고르기`;
      if (rec.heart.getAttribute('aria-label') !== label) rec.heart.setAttribute('aria-label', label);
      reader.place(el, rec.heart);
    }
    if (hide) report(rec); else if (rec.fav) shown.observe(el);
  }
  function strip(rec) {
    for (const name of ['data-kl-gone', 'data-kl-fav', 'data-kl-plain']) rec.box?.removeAttribute(name);
    rec.box?.style.removeProperty('--kl-c');
    if (rec.edge) delete rec.edge.dataset.klEdge;
  }
  function settle() {
    const live = recs();
    const by = new Set(live.map(rec => rec.hide?.id ?? 0));
    const next = live.length >= 5 && by.size === 1 && !by.has(0) ? live[0].hide : null;
    if (next?.id !== hold?.id) {
      hold = next; html.toggleAttribute('data-kl-hold', Boolean(hold && !told.has('force|' + hold.id)));
      if (hold && !told.has('force|' + hold.id) && !told.has(location.href + hold.id)) { told.add(location.href + hold.id); const { id, name } = hold; say(`여기는 전부 "${name}" 이라 숨기지 않음`, '그래도 숨기기', () => { told.add('force|' + id); html.removeAttribute('data-kl-hold'); globalThis.KarmoUserBlock?.layout?.(); }); }
    }
    if (live.some(rec => rec.hide)) globalThis.KarmoUserBlock?.layout?.();
  }
  // Cards on the page now that the older blocking code has not already taken out.
  function recs() {
    const out = [];
    for (const [el, rec] of seen) { if (!el.isConnected) { seen.delete(el); continue; } if (rec.card.title && !rec.box.closest('.kl-block-hidden,.karmo-blocked')) out.push(rec); }
    return out;
  }
  function sweep() {
    if (!on) return;
    page = reader.page();
    let changed = false;
    for (const el of document.querySelectorAll(reader.cards)) if (outer(el) === el) changed = look(el) || changed;
    if (changed) settle();
    if (site === 'arca' && !hooked && globalThis.KarmoArca?.person) { hooked = true; KarmoArca.onResolved(sweep); }
    subscriptions();
  }
  const watch = new MutationObserver(changes => {
    if (!globalThis.chrome?.runtime?.id) return stop();
    const dirty = new Set();
    for (const change of changes) {
      const at = outer(change.target.nodeType === 1 ? change.target : change.target.parentElement);
      if (at) dirty.add(at);
      for (const node of change.addedNodes) if (node.nodeType === 1 && !node.matches('.kl-names-heart,.kl-names-box')) { const el = outer(node); if (el) dirty.add(el); else for (const inner of node.querySelectorAll(reader.cards)) if (outer(inner) === inner) dirty.add(inner); }
    }
    let changed = false;
    for (const el of dirty) if (el.isConnected) changed = look(el) || changed;
    if (changed) settle();
    if (site === 'arca' && !hooked && globalThis.KarmoArca?.person) sweep();
    if (location.pathname === '/feed/channels') subscriptions();
  });

  // ---- trial counts: a favourite counts once it has been on screen, a hidden card when it is taken out
  const waiting = []; let timer = 0;
  const shown = new IntersectionObserver(entries => { for (const entry of entries) if (entry.isIntersecting) { shown.unobserve(entry.target); const rec = seen.get(entry.target); if (rec?.fav) report(rec); } });
  function report(rec) {
    if (!N.running(trial) || !rec.card.key || rec.box.closest('.kl-block-hidden,.karmo-blocked')) return;
    const { person, implied } = rec.card;
    waiting.push({ site, key: rec.card.key, hide: Boolean(rec.hide), alias: Boolean(rec.alias), ...(site === 'arca' ? (person?.id ? { inside: person.id.slice(5) in follows } : {}) : { person: person && !implied ? person.id : '' }) });
    timer ||= setTimeout(flush, 1500);
  }
  const flush = () => { clearTimeout(timer); timer = 0; if (waiting.length) void send('names.cards', { items: waiting.splice(0, 200) }).catch(() => {}); };
  const press = what => void send('names.press', { what }).catch(() => {});
  // The subscriptions screen, opened by the person: remember which channels are followed, for the trial only.
  const subs = new Set(); let scrolling = /(^#|&)kl-names\b/.test(location.hash) ? 1 : 0;
  function subscriptions() {
    if (site !== 'youtube' || location.pathname !== '/feed/channels' || !N.running(trial)) return;
    const fresh = [];
    for (const a of document.querySelectorAll('ytd-channel-renderer a[href]')) { const id = channelId(a.getAttribute('href')); if (id && !subs.has(id)) { subs.add(id); fresh.push('youtube:' + id); } }
    if (fresh.length) void send('names.subs', { ids: fresh }).catch(() => {});
    if (scrolling === 1) { scrolling = 2; void toEnd(); }
  }
  async function toEnd() {
    for (let quiet = 0, last = -1; quiet < 4 && on; ) { scrollTo(0, html.scrollHeight); await new Promise(done => setTimeout(done, 700)); subscriptions(); quiet = subs.size === last ? quiet + 1 : 0; last = subs.size; }
    say(`구독 채널 ${subs.size}개 읽음`);
  }

  // ---- worker
  async function send(type, data = {}) {
    const answer = await chrome.runtime.sendMessage({ type, ...data });
    if (!answer?.ok) throw new Error(answer?.error || '저장하지 못함');
    return answer;
  }
  async function edit(data, message) {
    try {
      const done = await send('names.edit', data);
      if (!done.already && message) say(message(done), '되돌리기', () => { press('undo'); void edit({ op: 'restore', id: (done.entry || done.prev).id, prev: done.prev }); });
      return done;
    } catch (error) { say(error.message); return null; }
  }

  // ---- heart, chooser and short notice. The chooser lives in a shadow root, away from the site's own styles.
  const el = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); for (const [key, value] of Object.entries(props)) if (/^aria-|^data-|^role$/.test(key)) node.setAttribute(key, value); node.append(...children.filter(Boolean)); return node; };
  function icon(...paths) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    for (const [key, value] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(key, value);
    for (const d of paths) { const path = document.createElementNS(svg.namespaceURI, 'path'); path.setAttribute('d', d); svg.append(path); }
    return svg;
  }
  const BAN = ['M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0', 'M4.93 4.93 19.07 19.07'], CLOSE = ['M18 6 6 18', 'm6 6 12 12'];
  function heartFor(rec) {
    const button = el('button', { type: 'button', className: 'kl-names-heart' }, icon(HEART));
    button.addEventListener('click', event => {
      event.preventDefault(); event.stopPropagation();
      const { person, implied } = rec.card;
      if (person && !implied && !isFav(person) && !(site === 'arca' && !person.id) && !rec.hide) void setPerson(rec, person, 'fav');
      open(rec);
    });
    return button;
  }
  const entryFor = item => N.find(list, item);
  const isFav = person => site === 'arca' ? Boolean(person.id) && person.id.slice(5) in follows : entryFor({ name: person.name, id: person.id })?.stance === 'fav';
  async function setPerson(rec, person, stance) {
    if (stance === 'hide') {
      const old = site === 'youtube' && entryFor({ name: person.name, id: person.id });
      if (old?.stance === 'fav') await edit({ op: 'remove', id: old.id });
      close();
      if (await Promise.resolve(reader.block(rec.el, person)).catch(() => false) === false) say('누구 채널인지 아직 못 읽음. 잠시 뒤 다시');
      return;
    }
    if (site === 'arca') return KarmoArca.follow(person.id.slice(5), person.name);
    const old = entryFor({ name: person.name, id: person.id });
    if (old?.stance === 'fav') return edit({ op: 'remove', id: old.id }, () => `${old.name} 최애에서 뺌`);
    return edit({ op: 'put', name: person.name, person: person.id, stance: 'fav' }, () => `${person.name} 최애로`);
  }

  const host = el('div', { id: 'kl-names-ui' }), shadow = host.attachShadow({ mode: 'open' });
  let chosen = null, sheet = null, note = null;
  const style = el('style', { textContent: `
    :host{all:initial;--bg:#fff;--ink:#111;--mute:#5c5c5c;--line:#d9d9d9;--hover:#ececec;--sel:#e2e2e2;--focus:#0b62c4}
    :host([data-dark]){--bg:#0f0f0f;--ink:#f1f1f1;--mute:#aaa;--line:#383838;--hover:#292929;--sel:#353535;--focus:#9dc9ff}
    *{box-sizing:border-box}
    div,button,span,b,p{font:14px/1.5 "Pretendard Variable",Pretendard,"Malgun Gothic","Apple SD Gothic Neo",system-ui,sans-serif;color:var(--ink)}
    button{background:none;border:0;padding:0;margin:0;cursor:pointer}button:hover:not(:disabled){background:var(--hover)}button:disabled{cursor:default;opacity:.4}
    :focus-visible{outline:2px solid var(--focus);outline-offset:-2px}
    svg{width:18px;height:18px;display:block}
    .sheet{position:absolute;z-index:2147483000;width:320px;max-width:calc(100vw - 16px);background:var(--bg);border:1px solid var(--mute);box-shadow:0 8px 28px #0006}
    .top{display:flex;align-items:center;padding-left:14px;border-bottom:1px solid var(--line)}
    .top b{flex:1;min-width:0;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .top button,.row button{width:46px;height:46px;display:grid;place-items:center;flex:none}
    .row{display:flex;align-items:center;min-height:46px;padding-left:14px;border-bottom:1px solid var(--line)}
    .row:last-child{border-bottom:0}
    .kind{width:3.2em;flex:none;color:var(--mute);font-size:13px}
    .name{flex:1;min-width:0;font-weight:600;overflow-wrap:anywhere}
    .row button{border-left:1px solid var(--line);color:var(--mute)}
    .row button[aria-pressed=true]{color:var(--c,var(--ink));background:var(--sel)}
    .row button.fav[aria-pressed=true] svg{fill:currentColor}
    .row.why{min-height:44px}.row.why span{flex:1;color:var(--mute);font-size:13px}.row.why button{width:auto;height:44px;padding:0 14px;color:var(--ink)}
    .hint{margin:0;padding:8px 14px;color:var(--mute);font-size:13px;border-top:1px solid var(--line)}
    .note{position:fixed;z-index:2147483000;left:50%;bottom:20px;transform:translateX(-50%);max-width:calc(100vw - 32px);display:flex;align-items:center;background:var(--ink)}
    .note span,.note button{color:var(--bg)}.note span{padding:10px 16px}.note button{min-height:44px;padding:0 16px;font-weight:650;border-left:1px solid var(--mute);white-space:nowrap}.note button:hover{background:none;text-decoration:underline}` });
  shadow.append(style);
  function theme() {
    const shade = [document.body, html].map(node => node && getComputedStyle(node).backgroundColor.match(/[\d.]+/g)?.map(Number)).find(rgb => rgb && rgb[3] !== 0);
    host.toggleAttribute('data-dark', html.hasAttribute('dark') || Boolean(shade && shade[0] + shade[1] + shade[2] < 380));
    if (!host.isConnected) html.append(host);
  }
  function say(message, action, run) {
    theme(); note?.remove();
    const box = el('div', { className: 'note', role: 'status' }, el('span', { textContent: message }));
    if (action) { const button = el('button', { type: 'button', textContent: action }); button.addEventListener('click', () => { box.remove(); run(); }); box.append(button); }
    shadow.append(note = box);
    const leave = () => setTimeout(() => box.matches(':hover,:focus-within') ? leave() : box.remove(), action ? 8000 : 4000); leave();
  }
  function open(rec) {
    chosen = rec; theme(); sheet?.remove();
    // Shorts cards do not say whose they are. Asking for this one card is fine: the person just pressed it.
    if (site === 'youtube' && !rec.card.person && globalThis.KarmoUserBlock?.lookup && !rec.asking) { rec.asking = true; void KarmoUserBlock.lookup(rec.el).then(() => { rec.asking = false; look(rec.el); if (chosen === rec) fill(); }); }
    sheet = el('div', { className: 'sheet', role: 'dialog', 'aria-label': '이 카드의 이름' }); shadow.append(sheet); fill();
    const at = rec.heart.getBoundingClientRect(), size = sheet.getBoundingClientRect();
    const left = Math.max(8, Math.min(at.right - size.width, innerWidth - size.width - 8)), under = at.bottom + 6 + size.height <= innerHeight;
    sheet.style.left = left + scrollX + 'px'; sheet.style.top = Math.max(8, under ? at.bottom + 6 : at.top - 6 - size.height) + scrollY + 'px';
    sheet.querySelector('.row button:not(:disabled)')?.focus({ preventScroll: true });
  }
  function close(back) { if (!sheet) return; const rec = chosen; sheet.remove(); sheet = chosen = null; if (back) rec.heart.focus({ preventScroll: true }); }
  function fill() {
    const { card, hide, fav } = chosen, at = shadow.activeElement?.dataset?.at;
    const shut = el('button', { type: 'button', 'aria-label': '닫기' }, icon(...CLOSE)); shut.addEventListener('click', () => close(true));
    const rows = [], words = [], cut = reader.canBlock();
    const add = (kind, name, state, act, why = '') => {
      const row = el('div', { className: 'row' }, el('span', { className: 'kind', textContent: kind }), el('span', { className: 'name', textContent: name }));
      for (const stance of ['fav', 'hide']) {
        const label = stance === 'fav' ? '최애' : '차단', button = el('button', { type: 'button', className: stance, title: label, disabled: stance === 'hide' && Boolean(why), 'aria-label': `${name} ${label}`, 'aria-pressed': String(state?.stance === stance), 'data-at': kind + name + stance }, stance === 'fav' ? icon(HEART) : icon(...BAN));
        if (state?.color && stance === 'fav') button.style.setProperty('--c', state.color);
        button.addEventListener('click', () => act(stance)); row.append(button);
      }
      rows.push(row); words.push(name);
    };
    const person = card.implied ? null : card.person;
    if (person && !(site === 'arca' && !person.id)) add('사람', person.name, site === 'arca' ? (isFav(person) ? { stance: 'fav', color: likeColor } : null) : entryFor({ name: person.name, id: person.id }), stance => void setPerson(chosen, person, stance), cut);
    const word = (kind, name, where) => {
      if (words.some(other => N.same(other, name))) return;
      const item = { name, where }, old = entryFor(item);
      add(kind, name, old, stance => void (old?.stance === stance ? edit({ op: 'remove', id: old.id }, () => `${old.name} 지움`) : edit({ op: 'put', name, stance, where, sites: where ? [site] : undefined }, done => `${done.entry.name} ${stance === 'fav' ? '최애로' : '차단'}`)));
    };
    if (card.place) word(site === 'arca' ? '채널' : '분류', card.place);
    for (const tag of card.tags) word(site === 'arca' ? '말머리' : '표시', tag, 'tag');
    const title = N.prepare(card.title);
    for (const row of T.TABLE) if (row.some(name => N.compile(name)(title))) word('제목', row[0]);
    const hit = hide || fav;
    if (hit) {
      const wrong = el('button', { type: 'button', textContent: '잘못 걸림', 'data-at': 'wrong' });
      wrong.addEventListener('click', () => { press(hide ? 'wrongHide' : 'wrongFav'); excused.add(card.key + (hide ? '|hide' : '|fav')); const rec = chosen; close(); paint(rec); settle(); say(hide ? '이 카드만 다시 보임' : '이 카드만 표시 뺌'); });
      rows.push(el('div', { className: 'row why' }, el('span', { textContent: `${hit.name} ${hide ? '차단' : '최애'}에 걸림` }), wrong));
    }
    const hint = chosen.asking ? '채널 확인 중' : !rows.length ? '카드에서 읽은 이름이 없음. 확장 버튼의 목록에 직접 적기' : site === 'arca' && person && !person.id ? (globalThis.KarmoArca?.person ? '작성자는 계정 번호를 확인한 뒤에 고를 수 있음' : '아카라이브 탭에서 기능을 켜면 작성자도 고를 수 있음') : '';
    sheet.replaceChildren(el('div', { className: 'top' }, el('b', { textContent: card.title }), shut), ...rows, hint && el('p', { className: 'hint', textContent: hint }));
    if (at) [...sheet.querySelectorAll('[data-at]')].find(node => node.dataset.at === at)?.focus({ preventScroll: true });
  }
  const outside = event => { if (sheet && !event.composedPath().includes(host) && !event.composedPath().includes(chosen.heart)) close(); };
  const keys = event => { if (event.key === 'Escape' && sheet) { event.stopPropagation(); close(true); } };

  // ---- what the popup asks
  const count = (items, id) => { const out = {}; for (const item of items) if (item) out[id(item)] = (out[id(item)] || 0) + 1; return out; };
  function broken(live) {
    if (site === 'arca' ? !document.querySelector('.list-table') : false) return '';
    const all = [...seen.values()].filter(rec => rec.el.isConnected && rec.card.key), links = new Set([...document.querySelectorAll(reader.links)].filter(a => !a.closest(reader.elsewhere)).map(a => a.getAttribute('href').split('&')[0]));
    if (!all.length && links.size >= 10) return 'cards';
    if (all.length >= 10 && live.filter(rec => rec.card.key).length + all.filter(rec => rec.box.closest('.kl-block-hidden,.karmo-blocked')).length < all.length / 2) return 'titles';
    const due = live.filter(rec => !rec.card.short && !rec.card.implied); return due.length >= 10 && due.every(rec => !rec.card.person?.name) ? 'people' : '';
  }
  function here(live) {
    const rows = [], texts = live.filter(rec => !rec.hide).map(rec => ({ rec, text: N.prepare([rec.card.title, ...rec.card.tags].join('\n')) }));
    const add = (name, n, extra = {}) => { if (n && !entryFor({ name, id: extra.id, where: extra.where }) && !rows.some(row => N.same(row.name, name))) rows.push({ name, n, ...extra }); };
    for (const row of T.TABLE) { const tests = row.map(N.compile); add(row[0], texts.filter(item => tests.some(test => test(item.text))).length); }
    if (site === 'youtube') for (const [key, n] of Object.entries(count(texts.map(item => item.rec.card), card => card.person && !card.implied && card.person.name ? JSON.stringify([card.person.name, card.person.id]) : ''))) if (key) { const [name, id] = JSON.parse(key); add(name, n, { id }); }
    for (const [name, n] of Object.entries(count(texts.flatMap(item => item.rec.card.tags), tag => tag))) add(name, n, { where: 'tag', site });
    const known = row => T.TABLE.some(names => names[0] === row.name);
    return rows.sort((a, b) => known(b) - known(a) || b.n - a.n).slice(0, 4);
  }
  function answer(message, sender, respond) {
    if (sender.id !== chrome.runtime.id || !message?.type?.startsWith('names.page')) return false;
    if (message.type === 'names.page.view') { if (typeof message.only === 'boolean') only = message.only; if (typeof message.peek === 'boolean') peek = message.peek; flags(); }
    const live = on ? recs() : [];
    respond({ on, site, cards: live.length, fav: live.filter(rec => rec.fav).length, hide: live.filter(rec => rec.hide).length, only, peek, held: hold && html.hasAttribute('data-kl-hold') ? hold.name : '', broken: on ? broken(live) : '', by: count(live, rec => (rec.hide || rec.fav)?.id || 0), here: on ? here(live) : [] });
    return false;
  }

  // ---- start and stop
  let likeColor = '#ff5c8c';
  function flags() {
    html.toggleAttribute('data-kl-names', on); html.toggleAttribute('data-kl-color', on && !N.quiet(trial));
    html.toggleAttribute('data-kl-only', on && only); html.toggleAttribute('data-kl-peek', on && peek);
  }
  function clear() {
    watch.disconnect(); shown.disconnect(); close(); note?.remove(); hold = null; only = peek = false;
    for (const rec of seen.values()) { strip(rec); delete rec.el.dataset.klCard; rec.heart?.remove(); }
    for (const node of document.querySelectorAll('.kl-names-corner')) node.classList.remove('kl-names-corner');
    for (const node of document.querySelectorAll('.kl-names-box')) node.remove();
    seen.clear(); for (const name of ['names', 'color', 'only', 'peek', 'hold']) html.removeAttribute('data-kl-' + name);
  }
  // People followed on Arca already live in their own list. They count as favourites here without a second copy.
  function rules() {
    const ids = site === 'arca' ? Object.keys(follows).map(key => 'arca:' + key) : [];
    judge = N.build([...(ids.length ? [{ id: -1, name: '팔로우', also: [], stance: 'fav', color: likeColor, nick: true, ids }] : []), ...list]); rev++;
  }
  function apply(values) {
    const state = values.karmolabNames || {}, was = on;
    list = N.cleanList(state.list); trial = values.karmolabNamesTrial || null; follows = values.likelist?.arca || {};
    likeColor = values.karmoSettings?.arca?.likeColor || '#ff5c8c'; on = state.sites?.[site] === true;
    rules();
    if (!on) { if (was) clear(); return; }
    flags();
    if (!was) watch.observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['href'] });
    sweep(); if (sheet) fill();
  }
  const refresh = () => chrome.storage.local.get(KEYS).then(apply).catch(() => {});
  const changed = (changes, area) => { if (area === 'local' && KEYS.some(key => changes[key])) void refresh(); };
  const moved = () => { close(); if (on) { flags(); sweep(); settle(); } };
  const visible = () => { if (document.visibilityState === 'visible') { if (on) { rules(); flags(); sweep(); } } else flush(); };
  function stop() {
    clear(); on = false; host.remove(); clearTimeout(timer);
    document.removeEventListener(STOP, stop); document.removeEventListener('yt-navigate-finish', moved); document.removeEventListener('visibilitychange', visible);
    document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', keys, true);
    try { chrome.storage.onChanged.removeListener(changed); chrome.runtime.onMessage.removeListener(answer); } catch { /* the extension this copy belonged to is gone */ }
  }
  document.addEventListener(STOP, stop); document.addEventListener('yt-navigate-finish', moved); document.addEventListener('visibilitychange', visible);
  document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', keys, true);
  chrome.storage.onChanged.addListener(changed); chrome.runtime.onMessage.addListener(answer);
  void refresh();
})();
