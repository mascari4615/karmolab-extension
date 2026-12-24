// Names list in a real browser on made-up YouTube and Arca pages (no network): turning on without a reload, colours,
// hiding, the heart, blocking through the older code, page changes, failure states, the trial, and an extension update.
// node scripts/verify-names.cjs [scenario ...]. VERIFY_BROWSER=msedge runs it in Edge.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync } = require('node:fs');
const path = require('node:path'), os = require('node:os'), assert = require('node:assert/strict');
const root = path.join(__dirname, '..');

const lockup = ({ id, title, who, handle, badge = '' }) => `<ytd-rich-item-renderer style="display:block;width:300px"><yt-lockup-view-model><div class="ytLockupViewModelHost" style="position:relative"><a href="/watch?v=${id}"><yt-thumbnail-view-model style="display:block;height:80px;border-radius:12px;overflow:hidden;background:#888"><img alt="" src="data:,"><badge-shape>${badge || '10:00'}</badge-shape></yt-thumbnail-view-model></a><yt-lockup-metadata-view-model class="ytLockupMetadataViewModelHost" style="display:flex;position:relative;min-height:66px"><div class="ytLockupMetadataViewModelTextContainer"><h3 title="${title}"><a href="/watch?v=${id}">${title}</a></h3><yt-content-metadata-view-model><div class="ytContentMetadataViewModelMetadataRow">${handle ? `<a href="/${handle}">${who}</a>` : `<span role="text">${who}</span>`}</div><div class="ytContentMetadataViewModelMetadataRow">조회수 1천회</div></yt-content-metadata-view-model></div><button class="menu" style="position:absolute;top:-6px;right:-6px;width:40px;height:40px">⋮</button></yt-lockup-metadata-view-model></div></yt-lockup-view-model></ytd-rich-item-renderer>`;
const vid = n => 'video' + String(n).padStart(6, '0');
const CARDS = [
  { id: vid(1), title: '블루아카 메인 스토리 1부', who: '정주행방', handle: '@run' }, { id: vid(2), title: 'ブルアカ 新イベント', who: '切り抜き', handle: '@clip' },
  { id: vid(3), title: '롤 배치고사 처음 해 봄', who: '티메토', handle: '@timeto' }, { id: vid(4), title: '컨트롤이 좋아지는 손 풀기', who: '손목지킴이', handle: '@wrist' },
  { id: vid(5), title: 'LoL 시즌 티어 정리', who: '협곡연구소', handle: '@rift' }, { id: vid(6), title: '오늘 저녁', who: '티메토', handle: '@timeto', badge: '회원 전용' },
  { id: vid(7), title: '링크 없는 카드', who: '이름만' }, { id: vid(8), title: '평범한 영상', who: '아무개', handle: '@any' },
];
const youtube = (cards = CARDS, tag = 'ytd-rich-item-renderer') => `<!doctype html><title>t</title><body style="background:#fff"><ytd-app><ytd-rich-grid-renderer id="feed" style="display:flex;flex-wrap:wrap;gap:12px">${cards.map(lockup).join('').replaceAll('ytd-rich-item-renderer', tag)}</ytd-rich-grid-renderer></ytd-app>`;
const vrow = ({ id, title, who, icon = '', tag = '잡담', rate = 0, notice = '' }) => `<a class="vrow column ${notice}" href="/b/test/${id}?p=1" style="display:block;height:32px"><span class="col-id">${id}</span><span class="badges"><span class="badge text-bg-success">${tag}</span></span><span class="title">${title} [3]</span><span class="user-info"><span data-filter="${who}">${who}</span>${icon ? `<span class="user-icon" title="${icon}"></span>` : ''}</span><span class="col-rate">${rate}</span></a>`;
const ROWS = [{ id: 9, title: '공지 롤', who: '관리자', icon: '매니저', notice: 'notice' }, { id: 101, title: '블아 픽업 일정 정리', who: '총학생회', icon: '고정닉' }, { id: 102, title: '롤 다시 시작', who: '복귀유저', icon: '고정닉' }, { id: 103, title: '연습 이틀째', who: '손목지킴이', icon: '고정닉' }, { id: 104, title: '연습 삼일째', who: '손목지킴이', icon: '고정닉' }, { id: 105, title: '계정 글', who: 'ㅇㅇ', icon: '계정' }, { id: 106, title: '유동 글', who: 'ㅇㅇ' }, { id: 107, title: '대시 그려 봄', who: '연필깎이', icon: '고정닉', tag: '팬아트' }];
const arca = `<!doctype html><title>t</title><body style="background:#fff"><div class="board-article"><div class="article-list"><div class="list-table table"><div class="vrow head column">머리</div>${ROWS.map(vrow).join('')}</div></div></div><footer class="footer"></footer>`;
const post = id => `<!doctype html><link rel="canonical" href="https://arca.live/b/test/${id}"><div class="article-head"><span class="user-info"><span data-filter="ㅇㅇ#1234567${id % 10}">ㅇㅇ</span></span></div>`;

async function launch() {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'kl-names-')), extension = path.join(tmp, 'extension');
  for (const file of ['features', 'dev', 'background.mjs', '_locales', 'icons', 'popup.html', 'popup.js']) cpSync(path.join(root, file), path.join(extension, file), { recursive: true });
  const manifest = JSON.parse(readFileSync(path.join(root, 'manifest.json'), 'utf8')); manifest.host_permissions = ['https://*/*', 'http://*/*']; // the permission prompt cannot be clicked in a test
  const write = version => writeFileSync(path.join(extension, 'manifest.json'), JSON.stringify({ ...manifest, version })); write('9.0.1');
  const context = await chromium.launchPersistentContext(path.join(tmp, 'profile'), { channel: process.env.VERIFY_BROWSER || 'chromium', headless: true, locale: 'ko-KR', ignoreDefaultArgs: ['--disable-extensions'], args: ['--enable-unsafe-extension-debugging', `--disable-extensions-except=${extension}`, `--load-extension=${extension}`] });
  context.setDefaultTimeout(8000);
  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 15000 }), base = 'chrome-extension://' + new URL(worker.url()).host;
  // A popup opened as a page is its own active tab, so point it at the site tab instead.
  await context.addInitScript(() => { if (location.protocol !== 'chrome-extension:' || !globalThis.chrome?.tabs) return; const query = chrome.tabs.query.bind(chrome.tabs); chrome.tabs.query = async options => options.active ? (await query({})).filter(tab => /^https:\/\/(www\.youtube\.com|arca\.live)/.test(tab.url)).slice(-1) : query(options); });
  const x = { context, errors: [], html: youtube(), dialogs: 0 };
  await context.route(/^https:/, route => { const url = new URL(route.request().url()); const id = url.pathname.match(/^\/b\/test\/(\d+)$/)?.[1]; return url.host === 'www.youtube.com' && route.request().resourceType() === 'document' ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: x.html }) : url.host === 'arca.live' ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: id ? post(id) : arca }) : route.abort(); });
  x.show = (page, html) => page.evaluate(html => { document.body.innerHTML = html; document.dispatchEvent(new Event('yt-navigate-finish')); }, html);
  // The older blocking code complains in tabs that an update left behind. That is not what this checks.
  x.open = async url => { const page = await context.newPage(); page.on('dialog', dialog => { x.dialogs++; void dialog.accept(); }); page.on('pageerror', error => { if (!/invalidated/.test(error.message) || /features\/names/.test(error.stack)) x.errors.push(error.stack); }); await page.goto(url); return page; };
  x.popup = async () => { const page = await context.newPage(); await page.setViewportSize({ width: 600, height: 545 }); page.on('pageerror', error => x.errors.push('popup: ' + error.message)); await page.goto(base + '/popup.html'); await page.waitForFunction(() => { const line = document.querySelector('#namesSection .kn-page'); return line && !line.textContent.includes('확인 중'); }); return page; };
  x.save = async values => { const page = await context.newPage(); await page.goto(base + '/features/names/popup.css'); await page.evaluate(values => chrome.storage.local.set(values), values); await page.close(); };
  x.stored = async () => { const page = await context.newPage(); await page.goto(base + '/features/names/popup.css'); const all = await page.evaluate(() => chrome.storage.local.get(null)); await page.close(); return all; };
  x.update = async version => { write(version); const session = await context.browser().newBrowserCDPSession(); await session.send('Extensions.loadUnpacked', { path: extension }); await new Promise(done => setTimeout(done, 1500)); };
  x.close = async () => { await context.close(); rmSync(tmp, { recursive: true, force: true }); };
  return x;
}
const names = (list, sites = { youtube: true, arca: true }) => ({ karmolabNames: { list, next: 50, sites } });
const fav = (id, name, also = [], more = {}) => ({ id, name, also, stance: 'fav', color: '#0c9a8d', ...more }), hide = (id, name, also = [], more = {}) => ({ id, name, also, stance: 'hide', ...more });
const look = page => page.evaluate(() => { const cards = [...document.querySelectorAll('[data-kl-card]')].map(el => ({ el, box: el.closest('ytd-rich-item-renderer') || el })); const title = card => (card.el.querySelector('h3,.title') || card.el).textContent.trim(); return { cards: cards.length, fav: cards.filter(card => card.box.hasAttribute('data-kl-fav')).map(title), gone: cards.filter(card => card.box.hasAttribute('data-kl-gone')).map(title), seen: cards.filter(card => card.box.offsetHeight).length, hearts: document.querySelectorAll('.kl-names-heart').length, flags: [...document.documentElement.attributes].map(item => item.name).filter(name => /^data-kl-(names|color|only|peek|hold)$/.test(name)) }; });
const ui = page => page.evaluate(() => { const shadow = document.querySelector('#kl-names-ui')?.shadowRoot; return { rows: [...shadow?.querySelectorAll('.row') || []].map(row => row.textContent), note: shadow?.querySelector('.note')?.textContent || '', hint: shadow?.querySelector('.hint')?.textContent || '' }; });
const pressIn = (page, row, button) => page.evaluate(([row, button]) => { const shadow = document.querySelector('#kl-names-ui').shadowRoot, line = [...shadow.querySelectorAll('.row')].find(item => item.textContent.includes(row)); line.querySelector(button).click(); }, [row, button]);
const until = async (check, message) => { for (let i = 0, last; ; i++) { try { return await check(); } catch (error) { last = error; } if (i > 40) { last.message = message + ': ' + last.message; throw last; } await new Promise(done => setTimeout(done, 100)); } };
const YT = 'https://www.youtube.com/', ARCA = 'https://arca.live/b/test';

const scenarios = {
  async 'popup and marks'(x) {
    const page = await x.open(YT); await page.waitForTimeout(300);
    assert.deepEqual(await look(page), { cards: 0, fav: [], gone: [], seen: 0, hearts: 0, flags: [] }, 'off until the person turns it on');
    const popup = await x.popup(); await popup.click('#namesOn'); await popup.waitForSelector('#namesPeek');
    await until(async () => assert.equal((await look(page)).hearts, 8), 'the open tab gets hearts without a reload');
    await popup.fill('#namesAdd', '블루아카'); await popup.click('[data-as=fav]');
    await until(async () => assert.equal((await look(page)).fav.length, 2), 'one name finds both spellings');
    assert.match(await popup.textContent('.kn-fav .kn-head'), /블루 아카이브.*2개/);
    await popup.fill('#namesAdd', '롤'); await popup.click('[data-as=hide]');
    await until(async () => { const now = await look(page); assert.deepEqual(now.gone, ['롤 배치고사 처음 해 봄', 'LoL 시즌 티어 정리']); assert.equal(now.seen, 6); }, 'blocked cards leave, 컨트롤 stays');
    await popup.click('#namesPeek'); await until(async () => assert.equal((await look(page)).seen, 8), 'the hidden count shows them again'); await popup.click('#namesPeek');
    await popup.click('#namesOnly'); await until(async () => assert.equal((await look(page)).seen, 2), 'favourites only'); await popup.click('#namesOnly');
    await popup.click('#namesUndo'); await until(async () => assert.equal((await look(page)).gone.length, 0), 'undo takes the last block back');
    await popup.fill('#namesAdd', '블아'); await until(async () => assert.equal(await popup.locator('.kn-head:visible').count(), 1), 'the same box finds by any spelling'); await popup.fill('#namesAdd', '');
    await popup.uncheck('[data-site=youtube]'); await until(async () => assert.deepEqual(await look(page), { cards: 0, fav: [], gone: [], seen: 0, hearts: 0, flags: [] }), 'turning off leaves nothing behind');
    await popup.click('#namesOn'); await until(async () => assert.equal((await look(page)).fav.length, 2), 'and on again');
  },
  async 'heart and blocking'(x) {
    await x.save(names([hide(1, '리그 오브 레전드', ['롤', 'LoL']), hide(2, '회원 전용', ['Members only'], { where: 'tag', sites: ['youtube'] })]));
    const page = await x.open(YT); await until(async () => assert.deepEqual((await look(page)).gone, ['롤 배치고사 처음 해 봄', 'LoL 시즌 티어 정리', '오늘 저녁']), 'words and the members mark');
    const card = page.locator('ytd-rich-item-renderer', { hasText: '평범한 영상' }); await card.hover(); await card.locator('.kl-names-heart').click();
    await until(async () => { assert.deepEqual((await look(page)).fav, ['평범한 영상']); assert.match((await ui(page)).rows.join(), /사람아무개/); }, 'the person becomes a favourite at once');
    const saved = (await x.stored()).karmolabNames.list.at(-1); assert.deepEqual([saved.name, saved.ids], ['아무개', ['youtube:@any']]);
    await page.keyboard.press('Escape'); assert.equal(await page.evaluate(() => document.activeElement.className), 'kl-names-heart', 'Escape gives focus back');
    await card.locator('.kl-names-heart').click(); await pressIn(page, '아무개', 'button.hide');
    await until(async () => assert.equal(await card.isVisible(), false), 'blocking a person uses the older block');
    const after = await x.stored(); assert.ok(after['blockedChannel:@any']); assert.ok(!after.karmolabNames.list.some(item => item.name === '아무개'), 'and the favourite row is gone'); assert.equal(x.dialogs, 0, 'without a confirmation box');
    await page.evaluate(() => document.querySelector('#kl-block-undo').shadowRoot.querySelector('.row button').click()); await until(async () => { const now = await x.stored(); assert.ok(!now['blockedChannel:@any']); assert.deepEqual(now.karmolabNames.list.at(-1).ids, ['youtube:@any']); }, 'undoing the block brings the favourite back'); await until(async () => assert.equal(await card.isVisible(), true), 'and the card');
    await x.save(names([hide(1, '리그 오브 레전드', ['롤', 'LoL']), fav(3, '티메토', [], { ids: ['youtube:@timeto'] })]));
    await until(async () => { const now = await look(page); assert.deepEqual(now.fav, ['롤 배치고사 처음 해 봄', '오늘 저녁']); assert.deepEqual(now.gone, ['LoL 시즌 티어 정리']); }, 'a favourite playing a blocked game stays');
    const first = page.locator('ytd-rich-item-renderer', { hasText: '롤 배치고사' }); await first.hover(); await first.locator('.kl-names-heart').click(); await pressIn(page, '티메토 최애에', 'button');
    await until(async () => assert.deepEqual((await look(page)).fav, ['오늘 저녁']), 'a wrong mark can be taken off one card');
  },
  async 'an open Arca tab after an update'(x) {
    await x.save({ ...names([fav(1, '프리렌')], { arca: true }), arcaFeature: { enabled: true }, likelist: { arca: { '손목지킴이': { name: '손목지킴이' } } } });
    const popup = await x.popup(); await popup.waitForFunction(async () => (await chrome.scripting.getRegisteredContentScripts()).filter(item => ['names-arca', 'karmolab-arca'].includes(item.id)).length === 2 || (chrome.runtime.sendMessage({ type: 'arca.feature.enable' }), false), null, { polling: 300 }); await popup.close();
    const page = await x.open(ARCA); await until(async () => assert.equal((await look(page)).fav.length, 2), 'before'); await x.update('9.0.3'); await until(async () => { const now = await look(page); assert.equal(now.fav.length, 2); assert.equal(now.hearts, 7); }, 'followed authors keep their colour');
    const row = page.locator('a.vrow', { hasText: '대시 그려' }); await row.hover(); await row.locator('.kl-names-heart').click(); assert.match((await ui(page)).hint, /새로고침하면/);
  },
  async 'channels and a filled heart'(x) {
    await x.save(names([fav(1, '블루 아카이브', ['블루아카', 'ブルアカ'])])); const page = await x.open(YT); await until(async () => assert.equal((await look(page)).hearts, 8), 'ready');
    const first = page.locator('ytd-rich-item-renderer', { hasText: '정주행방' }); await first.hover(); await first.locator('.kl-names-heart').click();
    assert.match((await ui(page)).rows.join(), /사람정주행방.*블루 아카이브 최애에 걸림/); await page.waitForTimeout(300); assert.equal((await x.stored()).karmolabNames.list.length, 1, 'a filled heart explains, it adds nobody');
    await pressIn(page, '최애에 걸림', 'button'); await until(async () => assert.equal((await look(page)).fav.length, 1), 'wrong hit'); await page.reload(); await until(async () => assert.equal((await look(page)).fav.length, 1), 'still off after a reload'); assert.doesNotMatch(JSON.stringify((await x.stored()).karmolabNamesExcused), /video/);
    // A channel's own page: other names colour, its own does not, favourites only keeps it, and its header has a heart.
    const own = (name, handle, titles) => `<ytd-app><ytd-search hidden><ytd-rich-grid-renderer>${lockup({ id: vid(70), title: '티메토 모음', who: '원신 공식', handle: '@genshin' })}</ytd-rich-grid-renderer></ytd-search><ytd-browse><yt-page-header-view-model><h1>${name}</h1><yt-flexible-actions-view-model><button>구독</button></yt-flexible-actions-view-model></yt-page-header-view-model><ytd-rich-grid-renderer>${titles.map((title, i) => lockup({ id: vid(30 + i), title, who: '' })).join('')}</ytd-rich-grid-renderer></ytd-browse></ytd-app>`;
    await page.evaluate(() => history.pushState({}, '', '/@timeto/videos')); await x.show(page, own('티메토', '@timeto', ['블루 아카이브 방송', '요리', '산책', '노래', '잡담']));
    const heart = page.locator('.kl-names-channel'); await heart.click(); await until(async () => assert.deepEqual((await x.stored()).karmolabNames.list.at(-1).ids, ['youtube:@timeto']), 'favourite from the channel page');
    await until(async () => assert.deepEqual((await look(page)).fav.filter(title => title !== '티메토 모음'), ['블루 아카이브 방송']), 'only what the title says');
    const popup = await x.popup(); await popup.click('#namesOnly'); await popup.waitForTimeout(200); assert.equal((await look(page)).seen, 5, 'favourites only keeps the favourite\'s own page'); await popup.click('#namesOnly');
    await x.save(names([hide(3, '원신')])); await until(async () => { const now = await look(page); assert.equal(now.seen, 5); }, 'the name of another, hidden page is not used');
  },
  async 'cards that change'(x) {
    await x.save(names([fav(1, '프리렌', ['Frieren']), hide(2, '스포')])); const page = await x.open(YT); await until(async () => assert.equal((await look(page)).hearts, 8), 'ready');
    const flash = await page.evaluate(html => new Promise(done => { const feed = document.querySelector('#feed'); feed.insertAdjacentHTML('beforeend', html); requestAnimationFrame(() => done({ gone: feed.lastElementChild.hasAttribute('data-kl-gone'), high: feed.lastElementChild.offsetHeight })); }), lockup({ id: vid(20), title: '결말 스포 주의', who: '극장', handle: '@cinema' }));
    assert.deepEqual(flash, { gone: true, high: 0 }, 'a new card is judged before it is drawn');
    await page.evaluate(() => { const h = document.querySelector('h3'); h.title = 'Frieren 30화'; h.firstElementChild.textContent = 'Frieren 30화'; h.firstElementChild.href = '/watch?v=video000099'; });
    await until(async () => assert.deepEqual((await look(page)).fav, ['Frieren 30화']), 'a reused card is judged again');
    await page.evaluate(() => { const h = document.querySelector('h3'); h.title = '다른 영상'; h.firstElementChild.textContent = '다른 영상'; }); await until(async () => assert.deepEqual((await look(page)).fav, []), 'and loses an old colour');
  },
  async 'failure states'(x) {
    await x.save(names([hide(1, '롤')])); x.html = youtube(Array.from({ length: 6 }, (_, i) => ({ id: vid(i), title: `롤 영상 ${i}`, who: '채널' + i, handle: '@c' + i })));
    const page = await x.open(YT); await until(async () => { const now = await look(page); assert.equal(now.gone.length, 6); assert.equal(now.seen, 6); }, 'a page that is all one name is not emptied');
    assert.match((await ui(page)).note, /전부 "롤"/); await page.evaluate(() => document.querySelector('#kl-names-ui').shadowRoot.querySelector('.note button').click()); await until(async () => assert.equal((await look(page)).seen, 0), 'unless the person says so');
    await page.close(); x.html = youtube(Array.from({ length: 12 }, (_, i) => ({ id: vid(i), title: `영상 ${i}`, who: '채널', handle: '@c' })), 'yt-new-card').replaceAll('yt-lockup-view-model', 'yt-other');
    const changed = await x.open(YT); await changed.waitForTimeout(300); let popup = await x.popup(); assert.match(await popup.textContent('.kn-page'), /카드를 못 읽음/); await popup.close(); await changed.close();
    // Moving inside YouTube keeps the earlier page in the document. Shelves follow what is really hidden.
    await x.save(names([hide(1, '원신'), hide(2, '발로란트')])); x.html = youtube(); const moved = await x.open(YT); await until(async () => assert.equal((await look(moved)).hearts, 8), 'home');
    const shelf = list => `<ytd-shelf-renderer>${list.map(lockup).join('')}</ytd-shelf-renderer>`, all = (n, name) => Array.from({ length: n }, (_, i) => ({ id: vid(40 + i), title: `${name} 영상 ${i}`, who: '채널' + i, handle: '@d' + i }));
    await x.show(moved, `<ytd-app><ytd-browse hidden>${CARDS.map(lockup).join('')}</ytd-browse><ytd-search>${shelf([...all(4, '원신'), ...all(3, '발로란트').map(card => ({ ...card, id: card.id.replace('0000', '9000') }))])}</ytd-search></ytd-app>`);
    await until(async () => { assert.ok((await look(moved)).flags.includes('data-kl-hold')); assert.equal((await look(moved)).seen, 7); }, 'an all-blocked page after moving is not emptied, whatever the names'); assert.match((await ui(moved)).note, /거의 전부 차단한 이름/);
    await moved.evaluate(html => document.querySelector('ytd-shelf-renderer').insertAdjacentHTML('beforeend', html), lockup({ id: vid(60), title: '요리 영상', who: '요리', handle: '@cook' })); await moved.waitForTimeout(300); assert.equal((await look(moved)).seen, 8, 'one other card does not make the rest vanish');
    await x.show(moved, `<ytd-app>${shelf(all(2, '원신'))}${CARDS.slice(0, 5).map(lockup).join('')}</ytd-app>`); await until(async () => assert.equal(await moved.locator('ytd-shelf-renderer').isVisible(), false), 'an empty shelf leaves');
    await x.save(names([hide(2, '발로란트')])); await until(async () => assert.equal(await moved.locator('ytd-shelf-renderer').isVisible(), true), 'and comes back with its cards'); await moved.close();
    x.html = '<!doctype html><title>t</title><body><p>빈 화면</p>'; await x.open(YT); popup = await x.popup(); assert.match(await popup.textContent('.kn-page'), /최애 0숨김 0/, 'an empty page is not a broken page');
  },
  async 'update without a page reload'(x) {
    await x.save(names([fav(1, '블루 아카이브', ['블루아카', 'ブルアカ']), hide(2, '리그 오브 레전드', ['LoL'])])); const page = await x.open(YT); await until(async () => assert.equal((await look(page)).fav.length, 2), 'before');
    await x.update('9.0.2');
    await until(async () => { const now = await look(page); assert.equal(now.fav.length, 2); assert.equal(now.gone.length, 1); assert.equal(now.hearts, 8, 'one heart per card'); }, 'after the update the open tab still works');
    await x.save(names([fav(1, '티메토')])); await until(async () => { const now = await look(page); assert.equal(now.fav.length, 2); assert.equal(now.gone.length, 0); assert.equal(now.hearts, 8); }, 'and follows the list');
    const card = page.locator('ytd-rich-item-renderer', { hasText: '평범한 영상' }); await card.hover(); await card.locator('.kl-names-heart').click(); await until(async () => assert.equal((await look(page)).fav.length, 3), 'its heart saves');
    assert.equal(await page.evaluate(() => document.querySelectorAll('#kl-names-ui').length), 1);
  },
  async 'arca'(x) {
    await x.save({ ...names([fav(1, '블루 아카이브', ['블아']), hide(2, '롤')]), arcaFeature: { enabled: true } });
    // Let the worker register both scripts before the page opens.
    const popup = await x.popup(); await popup.waitForFunction(async () => (await chrome.scripting.getRegisteredContentScripts()).filter(item => ['names-arca', 'karmolab-arca'].includes(item.id)).length === 2 || (chrome.runtime.sendMessage({ type: 'arca.feature.enable' }), false), null, { polling: 300 });
    const page = await x.open(ARCA); await page.setViewportSize({ width: 1100, height: 700 });
    await until(async () => { const now = await look(page); assert.equal(now.cards, 7, 'the notice row is left alone'); assert.deepEqual(now.fav.map(text => text.slice(0, 2)), ['블아']); assert.equal(now.gone.length, 1); assert.equal(now.hearts, 7); }, 'rows');
    await until(async () => assert.equal(await page.locator('a.vrow .karmo-btns .kl-names-heart').count(), 7), 'the heart moves next to the older buttons');
    const twice = page.locator('a.vrow', { hasText: '연습 이틀째' }); assert.equal(await twice.evaluate(el => el.classList.contains('karmo-multi') && getComputedStyle(el).boxShadow), 'none', 'the older author colour rests');
    assert.equal(await twice.locator('.like').evaluate(el => getComputedStyle(el).display), 'none', 'one heart per row');
    await twice.hover(); await twice.locator('.kl-names-heart').click();
    await until(async () => assert.equal((await look(page)).fav.length, 3), 'both rows of that person'); assert.ok((await x.stored()).likelist.arca['손목지킴이'], 'following and favourite are the same list');
    assert.match((await ui(page)).rows.join(), /사람손목지킴이.*말머리잡담/, 'the green badge is a category here'); await page.keyboard.press('Escape');
    // The account number comes from the check the older code already makes.
    const account = page.locator('a.vrow', { hasText: '계정 글' }); await until(async () => { await account.locator('.kl-names-heart').click(); const now = await ui(page); await page.keyboard.press('Escape'); assert.match(now.rows.join(), /사람ㅇㅇ/); }, 'an account can be picked once its number is known');
    await until(async () => assert.ok((await x.stored()).likelist.arca['ㅇㅇ#12345675']), 'by number'); assert.equal((await look(page)).fav.some(text => text.startsWith('유동')), false, 'someone else with the same nickname is not');
    // A post that was opened gets a label inside its title from the older tools. Its names still count.
    await page.evaluate(() => document.querySelector('a.vrow[href*="/101"] .title').insertAdjacentHTML('afterbegin', '<span class="karmo-visited-label">읽음</span>')); await page.waitForTimeout(200); assert.ok((await look(page)).fav.some(text => text.startsWith('읽음블아')), 'read posts keep their colour');
    assert.equal(await page.locator('a.vrow.notice .like').first().evaluate(el => getComputedStyle(el).display !== 'none').catch(() => true), true, 'notice rows keep the older button');
    const art = page.locator('a.vrow', { hasText: '대시 그려' }); await art.hover(); await art.locator('.kl-names-heart').click(); await pressIn(page, '연필깎이', 'button.hide');
    await until(async () => assert.equal(await art.first().isVisible(), false), 'blocking a person uses the older block'); assert.ok((await x.stored()).blocklist.arca['연필깎이']);
    // A category picked on a card reaches only that mark on that site, never a title.
    const twice2 = page.locator('a.vrow', { hasText: '연습 삼일째' }); await twice2.hover(); await twice2.locator('.kl-names-heart').click(); await pressIn(page, '말머리잡담', 'button.hide'); await until(async () => { const saved = (await x.stored()).karmolabNames.list.find(item => item.name === '잡담'); assert.deepEqual([saved.where, saved.sites], ['tag', ['arca']]); }, 'category'); await x.save(names([fav(1, '블루 아카이브', ['블아']), hide(2, '롤')]));
    // Blocked by a name and by the older tools at once: the older recovery list still shows it.
    await x.save({ blocklist: { arca: { 복귀유저: { name: '복귀유저' }, 연필깎이: { name: '연필깎이' } } } }); await until(async () => { const copies = await page.locator('.karmo-blocked-block a.vrow, .karmo-blocked-block .vrow:not(.head)').evaluateAll(rows => rows.map(row => [row.hasAttribute('data-kl-gone'), !!row.querySelector('.kl-names-heart')])); assert.ok(copies.length >= 2); assert.ok(copies.every(([gone, heart]) => !gone && !heart)); }, 'recovery list');
  },
  async 'popup, the hard cases'(x) {
    await x.save({ ...names([hide(1, '리그 오브 레전드', ['롤', 'LoL']), fav(2, '프리렌'), ...Array.from({ length: 14 }, (_, i) => hide(10 + i, '이름' + (i + 10)))], { youtube: true }), 'blockedChannel:@gone': { name: '떠난사람', ids: ['@gone'], created: 1 }, likelist: { arca: { '손목지킴이': { name: '손목지킴이' } } } });
    const page = await x.open(YT); await until(async () => assert.equal((await look(page)).hearts, 8), 'ready'); const popup = await x.popup(), list = async () => (await x.stored()).karmolabNames.list, box = popup.locator('#namesAdd');
    await box.fill('롤'); await box.press('Enter'); await popup.waitForSelector('[data-id="1"][aria-expanded=true]'); assert.equal((await list())[0].stance, 'hide', 'Enter opens, it does not turn a block into a favourite');
    await box.fill('떠난'); assert.match(await popup.textContent('#namesOlder'), /떠난사람유튜브 차단/); await box.fill('손목'); assert.match(await popup.textContent('#namesOlder'), /아카라이브 팔로우/); assert.equal(await popup.locator('#namesNone').isVisible(), false);
    await box.fill('떠난사람'); await popup.click('[data-as=fav]'); await popup.waitForSelector('text=계속 숨김'); assert.equal(await box.inputValue(), '');
    await box.fill('이름22'); await popup.click('[data-as=hide]'); await popup.waitForSelector('text=이미 차단에 있음'); assert.ok(await popup.locator('[data-id="22"]').evaluate(el => { const at = el.getBoundingClientRect(); return at.top >= 40 && at.bottom <= innerHeight; }), 'the row it already has is in view');
    // Fast hands: press a button while the box above it still has unsaved text, and type on after Enter.
    await popup.locator('#namesAlso').fill('별명'); const at = await popup.locator('[data-at=remove]').boundingBox(); await popup.mouse.move(at.x + 20, at.y + 20); await popup.mouse.down(); await popup.waitForTimeout(260); await popup.mouse.up(); await until(async () => assert.ok(!(await list()).some(item => item.id === 22)), 'a slow press still counts');
    assert.notEqual(await popup.evaluate(() => document.activeElement.tagName), 'BODY', 'the keyboard keeps its place');
    await box.click(); await popup.keyboard.type('원신'); await popup.keyboard.press('Enter'); await popup.keyboard.type('니케', { delay: 60 }); await popup.waitForTimeout(400); assert.equal(await box.inputValue(), '니케'); await box.fill('');
    // A channel in "이 화면" is blocked as a channel. A double click is one press.
    const row = popup.locator('.kn-pick', { hasText: '손목지킴이' }), before = (await list()).length; await popup.locator('.kn-pick', { hasText: '블루 아카이브' }).locator('button').first().dblclick(); await popup.waitForTimeout(500); assert.equal((await list()).length, before + 1, 'one row added');
    if (await row.count()) { await row.locator('button').nth(1).click(); await until(async () => assert.ok((await x.stored())['blockedChannel:@wrist']), 'blocked as a channel'); } else assert.fail('the channel is offered');
    // Arca is not permitted yet and the browser's question closes the popup: the worker finishes.
    await popup.evaluate(() => { chrome.permissions.request = () => new Promise(() => {}); chrome.runtime.sendMessage({ type: 'names.want', site: 'arca' }); }); await popup.waitForTimeout(200); assert.equal((await popup.evaluate(() => chrome.storage.session.get('karmolabNamesWanted'))).karmolabNamesWanted.site, 'arca');
    await popup.check('[data-site=arca]'); await until(async () => assert.equal(await popup.isChecked('[data-site=arca]'), true), 'ticking another site stays ticked');
    // The trial cannot be ended or erased by one slip.
    const day = 864e5; await x.save({ karmolabNamesTrial: { start: Date.now() - day, offDay: 5, days: { '2026-12-25': { fav: 3, openFav: 2 } } } }); await popup.reload(); await popup.locator('#namesTrialStop').dblclick(); await popup.waitForTimeout(300); assert.equal((await x.stored()).karmolabNamesTrial.stopped, undefined);
    await popup.click('#namesTrialStop'); await popup.waitForSelector('text=색을 끄는 날이 오기 전에 멈춤'); await popup.locator('#namesTrialClear').dblclick(); await popup.waitForTimeout(300); assert.ok((await x.stored()).karmolabNamesTrial, 'still there');
  },
  async 'trial'(x) {
    const page = await x.open(YT); let popup = await x.popup(); await popup.click('#namesOn'); await popup.waitForSelector('#namesPeek'); await popup.click('#namesTrialStart'); await popup.waitForSelector('text=일주일 시험 1일째');
    await popup.fill('#namesAdd', '블루아카'); await popup.click('[data-as=fav]'); await popup.fill('#namesAdd', '롤'); await popup.click('[data-as=hide]'); await page.bringToFront();
    await until(async () => { const [day] = Object.values((await x.stored()).karmolabNamesTrial.days); assert.equal(day.fav, 2); assert.equal(day.hide, 2); assert.ok(day.alias >= 2); assert.equal(day.unknown, 2); }, 'counted');
    await page.evaluate(() => { document.addEventListener('click', event => event.preventDefault()); for (const n of [1, 8]) document.querySelector(`h3 a[href*="video00000${n}"]`).click(); }); await until(async () => { const [day] = Object.values((await x.stored()).karmolabNamesTrial.days); assert.deepEqual([day.openFav, day.openOther], [1, 1]); }, 'what was opened');
    const all = await x.stored(); assert.ok(!/video0|@run|정주행/.test(JSON.stringify([all.karmolabNamesTrial, all.karmolabNamesSeen])), 'nothing readable is kept');
    const day = 864e5, days = all.karmolabNamesTrial.days;
    await x.save({ karmolabNamesTrial: { start: Date.now() - 2 * day, offDay: 3, days } }); await until(async () => { const now = await look(page); assert.ok(!now.flags.includes('data-kl-color')); assert.equal(now.gone.length, 2, 'hiding goes on'); assert.equal(await page.locator('.kl-names-heart[data-on] svg').first().evaluate(el => getComputedStyle(el).fill), 'none', 'filled hearts rest too'); }, 'the quiet day has no colour');
    await x.save({ karmolabNamesTrial: { start: Date.now() - 7 * day, offDay: 3, days } }); await until(async () => assert.ok((await look(page)).flags.includes('data-kl-color')), 'colour is back');
    await popup.close(); popup = await x.popup(); await popup.waitForSelector('text=일주일 시험 끝'); assert.doesNotMatch(await popup.textContent('#namesSection'), /색을 끈 날/); await popup.click('text=몰랐음'); await popup.waitForSelector('text=색을 끈 날: 3일째');
    assert.match(await popup.textContent('#namesSection table'), /색 끔|12\./);
    // Just visiting the subscriptions screen teaches nothing: half a list would call the other half new.
    // Opened from the popup it is read to the end. who is already followed.
    await x.save({ karmolabNamesTrial: { start: Date.now(), offDay: 3, days: {} } }); x.html = '<!doctype html><title>t</title><body>' + Array.from({ length: 30 }, (_, i) => `<ytd-channel-renderer style="display:block;height:90px"><a class="channel-link" href="/@sub${i}">구독 ${i}</a></ytd-channel-renderer>`).join('');
    const visit = await x.open(YT + 'feed/channels'); await visit.waitForTimeout(500); assert.ok(!(await x.stored()).karmolabNamesSeen?.subs?.length); await visit.close();
    const subs = await x.open(YT + 'feed/channels#kl-names'); await until(async () => assert.match((await ui(subs)).note, /구독 채널 30개 읽음/), 'subscriptions'); assert.equal((await x.stored()).karmolabNamesSeen.subs.length, 30);
  },
};
(async () => {
  const wanted = process.argv.slice(2), jobs = Object.entries(scenarios).filter(([name]) => !wanted.length || wanted.some(word => name.includes(word)));
  const run = async ([name, job]) => { const from = Date.now(); let x; try { x = await launch(); await job(x); assert.deepEqual(x.errors, [], 'no script errors'); console.log(`ok    ${name} (${((Date.now() - from) / 1000).toFixed(1)}s)`); return true; } catch (error) { console.log(`FAIL  ${name}: ${error.message.split('\n').slice(0, 14).join('\n      ')}\n      ${error.stack.split('\n').filter(line => line.includes('verify-names')).slice(0, 2).join(' ')}`); return false; } finally { await x?.close().catch(() => {}); } };
  // Three browsers at a time keeps this under a minute without starving the timers it checks.
  const results = [], next = async () => { for (let job; (job = jobs.shift());) results.push(await run(job)); }; await Promise.all([next(), next(), next()]);
  process.exitCode = results.every(Boolean) ? 0 : 1;
})();
