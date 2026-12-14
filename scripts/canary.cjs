// Canary: do the extension's controls still attach to the real YouTube and Chzzk pages?
// Sites rename their elements without notice and the extension then goes quiet (Shorts block button, 2026-12-14).
// Each check first waits for something of the site's own that does not depend on our selectors. If that never shows
// (consent wall, bot check, offline) the check is UNKNOWN; if it shows and our control does not, it is FAIL.
// A page is tried twice before anything but PASS is believed. No sign-in, no clicks on anything that writes.
// Exit code: 0 all PASS, 1 some FAIL, 2 something could not be seen (a canary that stays blind must say so).
//   PLAYWRIGHT_MODULE=<path> node scripts/canary.cjs        CANARY_ROOT=<folder> checks another copy of the extension
const { mkdtempSync, mkdirSync, cpSync, readFileSync, writeFileSync, rmSync, appendFileSync } = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const root = path.resolve(process.env.CANARY_ROOT || path.join(__dirname, '..'));
const output = path.resolve(process.env.VERIFY_OUTPUT || path.join(__dirname, '..', 'dist', 'canary'));
const CHZZK = 'https://chzzk.naver.com/*';
const results = new Map();
const record = (name, status) => { if (results.get(name) !== 'PASS') results.set(name, status); };

async function look(page, name, landmark, ours, timeout = 30000) {
  let status = 'UNKNOWN';
  try {
    await landmark().waitFor({ state: 'visible', timeout });
    status = 'FAIL';
    await ours().waitFor({ state: 'visible', timeout: 25000 });
    status = 'PASS';
  } catch (error) {
    await page.screenshot({ path: path.join(output, name + '.png') }).catch(() => {});
    console.log(`  ${name}: ${error.message.split('\n')[0]}`);
  }
  record(name, status);
}
// A page that does not even load is UNKNOWN for its checks, not a crash of the whole run.
async function visit(names, run) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try { await run(); }
    catch (error) {
      console.log(`  ${names.join(', ')}: ${error.message.split('\n')[0]}`);
      for (const name of names) if (!results.has(name)) results.set(name, 'UNKNOWN');
    }
    if (names.every(name => results.get(name) === 'PASS')) return;
  }
}
const firstHref = async (page, selector) => {
  const link = page.locator(selector).first();
  await link.waitFor({ state: 'attached', timeout: 30000 });
  return link.getAttribute('href');
};

(async () => {
  const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'kl-canary-'));
  const extension = path.join(tmp, 'extension');
  mkdirSync(extension); mkdirSync(output, { recursive: true });
  for (const file of ['features', 'dev', 'background.mjs', '_locales', 'icons', 'popup.html', 'popup.js']) cpSync(path.join(root, file), path.join(extension, file), { recursive: true });
  // the Chzzk permission is granted by the user in real use; here the throwaway copy asks for it up front
  const manifest = JSON.parse(readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  manifest.host_permissions = [...(manifest.host_permissions || []), CHZZK];
  writeFileSync(path.join(extension, 'manifest.json'), JSON.stringify(manifest));
  const context = await chromium.launchPersistentContext(path.join(tmp, 'profile'), {
    channel: 'msedge', headless: true, ignoreDefaultArgs: ['--disable-extensions'], locale: 'ko-KR', viewport: { width: 1500, height: 900 },
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`, '--autoplay-policy=no-user-gesture-required'],
  });
  try {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 20000 });
    const page = context.pages()[0];
    // what the owner lookup answered, to tell a refused runner from a broken button
    page.on('response', async response => {
      if (!response.url().includes('/youtubei/v1/player')) return;
      const data = await response.json().catch(() => null);
      console.log(`  player lookup ${response.status()} ${data?.playabilityStatus?.status} channel=${Boolean(data?.videoDetails?.channelId)}`);
    });
    const subscribe = scope => () => page.locator(scope + ' button:visible').filter({ hasText: /^구독$/ }).first();

    await visit(['shorts-block', 'shorts-date', 'shorts-count'], async () => {
      await page.goto('https://www.youtube.com/results?search_query=shorts', { waitUntil: 'domcontentloaded' });
      await firstHref(page, 'a[href^="/shorts/"]');
      const hrefs = [...new Set(await page.locator('a[href^="/shorts/"]').evaluateAll(links => links.map(link => link.getAttribute('href'))))].slice(0, 6);
      // A collaboration Short has no channel link: its owner comes from a video lookup that data center addresses
      // (the CI runner) are refused, so judge a plain one. The collaboration case is covered by verify-user-block.
      for (const href of hrefs) {
        await page.goto('https://www.youtube.com' + href, { waitUntil: 'domcontentloaded' });
        const bar = page.locator('yt-reel-channel-bar-view-model:visible').first();
        await bar.waitFor({ timeout: 20000 }).catch(() => {});
        if (await bar.locator('a[href]').count()) break;
        console.log(`  ${href}: no channel link, trying the next Short`);
      }
      await look(page, 'shorts-block', subscribe('ytd-shorts'), () => page.locator('.kl-block-button--shorts:visible').first());
      await look(page, 'shorts-date', subscribe('ytd-shorts'), () => page.locator('.karmolab-shorts-date:visible').first());
      await look(page, 'shorts-count', subscribe('ytd-shorts'), () => page.locator('.karmolab-shorts-count:visible').first());
    });
    await visit(['search-block'], async () => {
      await page.goto('https://www.youtube.com/results?search_query=veritasium', { waitUntil: 'domcontentloaded' });
      await look(page, 'search-block', () => page.locator('a#video-title:visible, a[href^="/watch"]:visible').first(), () => page.locator('.kl-block-button--card:visible').first());
    });
    await visit(['watch-block', 'comment-block', 'panel-button'], async () => {
      await page.goto('https://www.youtube.com/watch?v=NiCgcUTL9_Q', { waitUntil: 'domcontentloaded' });
      await look(page, 'watch-block', subscribe('ytd-watch-flexy'), () => page.locator('ytd-watch-flexy .kl-block-button--channel:visible').first());
      await look(page, 'panel-button', subscribe('ytd-watch-flexy'), () => page.locator('#kl-panel-trigger:visible'));
      await page.mouse.wheel(0, 900);
      await look(page, 'comment-block', () => page.locator('#comments #contents > *:visible').first(), () => page.locator('#comments .kl-block-button--comment:visible').first());
    });
    await visit(['chzzk-dark-button'], async () => {
      await worker.evaluate(async match => {
        await chrome.scripting.unregisterContentScripts({ ids: ['darkv-canary'] }).catch(() => {});
        await chrome.scripting.registerContentScripts([{ id: 'darkv-canary', matches: [match], js: ['features/dark-mode-video.js', 'features/dark-video-button.js'], runAt: 'document_idle' }]);
      }, CHZZK);
      await page.goto('https://chzzk.naver.com/lives', { waitUntil: 'domcontentloaded' });
      await page.goto('https://chzzk.naver.com' + await firstHref(page, 'a[href^="/live/"]'), { waitUntil: 'domcontentloaded' });
      // High quality asks for Naver's own extension first, sometimes late; then an ad plays without the button row.
      const ask = page.getByRole('button', { name: /설치없이/ });
      const row = page.locator('.pzp-pc__bottom-buttons-right').first();
      await ask.or(row).first().waitFor({ timeout: 60000 }).catch(() => {});
      if (await ask.isVisible()) await ask.click();
      await row.waitFor({ state: 'attached', timeout: 60000 }).catch(() => {});
      await page.locator('video').first().hover({ force: true, timeout: 5000 }).catch(() => {});
      await look(page, 'chzzk-dark-button', () => page.locator('.pzp-pc__bottom-buttons-right').first(),
        () => page.locator('[data-kl-dark-button]'));
    });
  } finally {
    await context.close();
    rmSync(tmp, { recursive: true, force: true, maxRetries: 6, retryDelay: 200 });
  }
  const statuses = [...results.values()];
  const table = [...results].map(([name, status]) => `${status.padEnd(7)} ${name}`).join('\n');
  console.log(table);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, '```\n' + table + '\n```\n');
  process.exitCode = statuses.includes('FAIL') ? 1 : statuses.includes('UNKNOWN') || !statuses.length ? 2 : 0;
})().catch(error => { console.error(error); process.exitCode = 2; });
