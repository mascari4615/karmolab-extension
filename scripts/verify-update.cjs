// Every per-site setting must survive an extension update. Loads the extension, turns the features on through the same
// messages and clicks the popup uses, raises the version, reloads it the way the browser does, and compares.
// node scripts/verify-update.cjs [folder to test]. VERIFY_BROWSER=msedge runs it in Edge.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync } = require('node:fs');
const { createServer } = require('node:http');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));

(async () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'kl-update-')), extension = path.join(tmp, 'extension');
  for (const file of ['features', 'dev', 'background.mjs', '_locales', 'icons', 'popup.html', 'popup.js']) cpSync(path.join(root, file), path.join(extension, file), { recursive: true });
  const manifest = JSON.parse(readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  manifest.host_permissions = ['https://*/*', 'http://*/*']; // the permission prompt cannot be clicked in a test
  const write = version => writeFileSync(path.join(extension, 'manifest.json'), JSON.stringify({ ...manifest, version }));
  write('9.0.1');
  const link = Buffer.from('https://example.com/a').toString('base64');
  const server = createServer((request, response) => { response.setHeader('content-type', 'text/html; charset=utf-8'); response.end(`<!doctype html><title>t</title><body style="background:#fff"><p>${link}</p>`); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const page = `http://127.0.0.1:${server.address().port}/`;
  let context;
  try {
    context = await chromium.launchPersistentContext(path.join(tmp, 'profile'), {
      channel: process.env.VERIFY_BROWSER || 'chromium', headless: true, locale: 'ko-KR', ignoreDefaultArgs: ['--disable-extensions'],
      args: ['--enable-unsafe-extension-debugging', `--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 15000 });
    const base = 'chrome-extension://' + new URL(worker.url()).host;
    const site = await context.newPage(); await site.goto(page);
    let popup = await context.newPage(); await popup.goto(base + '/popup.html');
    const results = await popup.evaluate(async page => {
      const origin = new URL(page).origin, pattern = 'http://127.0.0.1/*', [tab] = await chrome.tabs.query({ url: pattern });
      await chrome.storage.local.set({ nightSettings: { enabled: true, scope: 'sites', sites: [pattern] } });
      const send = message => chrome.runtime.sendMessage(message);
      return [
        await send({ type: 'dark-mode-apply', tabId: tab.id, pattern, enabled: true }),
        await send({ type: 'dark-video-apply', tabId: tab.id, pattern, enabled: true }),
        await send({ type: 'volume-apply', tabId: tab.id, origin, percent: 40 }),
        await send({ type: 'dcinside.toggle', enabled: true }),
        await send({ type: 'arca.feature.enable' }),
      ];
    }, page);
    assert.ok(results.every(result => result?.ok), JSON.stringify(results));
    // Base64 is switched on by its own button, which acts on the active tab.
    await popup.evaluate(async pattern => { const query = chrome.tabs.query.bind(chrome.tabs); chrome.tabs.query = async options => options.active ? query({ url: pattern }) : query(options); await renderBase64(); }, 'http://127.0.0.1/*');
    await popup.evaluate(() => document.getElementById('base64Site').click());
    await popup.waitForFunction(async () => (await chrome.scripting.getRegisteredContentScripts()).some(script => script.id.startsWith('base64-')), null, { timeout: 10000 });
    const read = () => popup.evaluate(async () => ({ version: chrome.runtime.getManifest().version, ids: (await chrome.scripting.getRegisteredContentScripts()).map(script => script.id.replace(/-[0-9a-f]{16,}$/, '')).sort() }));
    const before = await read();
    console.log('before', JSON.stringify(before));
    assert.equal(before.ids.length, 7, 'seven registrations before the update');
    write('9.0.2');
    const session = await context.browser().newBrowserCDPSession();
    await session.send('Extensions.loadUnpacked', { path: extension });
    await new Promise(resolve => setTimeout(resolve, 2000));
    popup = await context.newPage(); await popup.goto(base + '/popup.html');
    const after = await read();
    console.log('after ', JSON.stringify(after));
    assert.equal(after.version, '9.0.2');
    const lost = before.ids.filter(id => !after.ids.includes(id));
    assert.deepEqual(lost, [], 'lost after the update: ' + lost.join(', '));
    const next = await context.newPage(); await next.goto(page);
    await next.waitForFunction(() => getComputedStyle(document.body).backgroundColor !== 'rgb(255, 255, 255)', null, { timeout: 10000 });
    await next.waitForSelector('.kl-base64-link', { timeout: 10000 });
    console.log('a page opened after the update is dark and shows the decoded link');
    // Turning Base64 off must also reach the registrations.
    await popup.evaluate(async () => chrome.storage.local.set({ base64Sites: [] }));
    await popup.waitForFunction(async () => !(await chrome.scripting.getRegisteredContentScripts()).some(script => script.id.startsWith('base64-')), null, { timeout: 10000 });
    console.log('PASS');
  } finally { await context?.close(); server.close(); rmSync(tmp, { recursive: true, force: true }); }
})().catch(error => { console.error('FAIL', error.message); process.exitCode = 1; });
