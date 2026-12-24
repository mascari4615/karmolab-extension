// An extension update as the browser does it: runtime registrations are cleared, saved values and site permissions stay,
// and a new worker starts. Like Chrome, one duplicate or unknown id rejects the whole register or unregister call.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
// Load only what background.mjs imports, so a feature module left out of the worker fails here too.
const entry = read('background.mjs');
const modules = ['volume', 'dark-mode', 'base64'].map(name => `features/${name}-background.mjs`).filter(file => entry.includes(`import './${file}'`));
const popup = 'chrome-extension://fixture/popup.html', youtube = 'https://www.youtube.com/*';
const saved = {
  darkModeSites: ['https://dark.example/*'], darkVideoSites: ['video.example'], base64Sites: ['https://base64.example/*'],
  volumeSites: { 'https://volume.example': 40, 'https://volume.example:8443': 80 }, // two origins, one script
};
const permitted = ['https://dark.example/*', 'https://video.example/*', 'https://base64.example/*', 'https://volume.example/*'];
const pages = { 1: 'https://dark.example/', 2: 'https://video.example/', 3: 'https://base64.example/', 4: 'https://volume.example/', 5: 'https://www.youtube.com/' };
const dark = enabled => ({ type: 'dark-mode-apply', tabId: 1, pattern: 'https://dark.example/*', enabled });
const video = enabled => ({ type: 'dark-video-apply', tabId: 2, pattern: 'https://video.example/*', enabled });
const base64 = enabled => ({ type: 'base64-apply', tabId: 3, pattern: 'https://base64.example/*', enabled });
const volume = percent => ({ type: 'volume-apply', tabId: 4, origin: 'https://volume.example', percent });
let workers = 0;

function browser(t, { saved = {}, permitted = [] } = {}) {
  const registered = new Map(), store = structuredClone(saved), origins = new Set(permitted), injected = [], warnings = [];
  let listeners = [], permissionCheck, registerCalls = 0;
  t.mock.method(console, 'warn', (...args) => warnings.push(args.join(' ')));
  globalThis.chrome = {
    runtime: { id: 'fixture', getURL: file => 'chrome-extension://fixture/' + file, getContexts: async () => [], onMessage: { addListener: listener => listeners.push(listener) } },
    i18n: { getMessage: key => key },
    permissions: {
      contains: async query => { await permissionCheck; return query.origins.every(origin => origins.has(origin)); },
      remove: async query => {
        if (query.origins.includes(youtube)) throw new Error('You cannot remove required permissions.');
        return query.origins.every(origin => origins.delete(origin));
      },
    },
    storage: { local: {
      get: async query => {
        const defaults = typeof query === 'string' ? { [query]: undefined } : query;
        return structuredClone(Object.fromEntries(Object.entries(defaults).map(([key, value]) => [key, store[key] ?? value])));
      },
      set: async values => { Object.assign(store, structuredClone(values)); },
    } },
    scripting: {
      getRegisteredContentScripts: async ({ ids } = {}) => structuredClone([...registered.values()].filter(script => !ids || ids.includes(script.id))),
      registerContentScripts: async scripts => {
        registerCalls += 1;
        const ids = scripts.map(script => script.id);
        if (new Set(ids).size < ids.length || ids.some(id => registered.has(id))) throw new Error('Duplicate script ID');
        for (const script of structuredClone(scripts)) registered.set(script.id, script);
      },
      unregisterContentScripts: async ({ ids }) => {
        if (!ids.every(id => registered.has(id))) throw new Error('Nonexistent script ID');
        for (const id of ids) registered.delete(id);
      },
      insertCSS: async details => { injected.push(details); },
      executeScript: async details => { injected.push(details); return [{ result: false }]; },
    },
    tabs: { get: async id => ({ id, url: pages[id] }), query: async () => [], sendMessage: async () => {}, onRemoved: { addListener() {} }, onUpdated: { addListener() {} } },
  };
  async function startWorker() {
    listeners = []; workers += 1;
    for (const file of modules) await import(`../${file}?worker=${workers}`);
    await new Promise(resolve => setImmediate(resolve));
  }
  return {
    registered, store, origins, injected, warnings, startWorker,
    update: () => { registered.clear(); return startWorker(); },
    registerCalls: () => registerCalls,
    scripts: () => [...registered.values()].sort((a, b) => a.id < b.id ? -1 : 1),
    sites: () => [...registered.values()].map(script => `${script.id.split('-')[0]} ${script.matches}`).sort(),
    holdPermissionCheck: () => { let release; permissionCheck = new Promise(resolve => { release = resolve; }); return release; },
    send: (message, url = popup) => new Promise(resolve => {
      if (!listeners.map(listener => listener(message, { id: 'fixture', url }, resolve)).includes(true)) resolve(undefined);
    }),
  };
}

test('an update puts back every saved site script that still has permission', async t => {
  const b = browser(t, { saved, permitted });
  await b.update();
  assert.deepEqual(b.sites(), ['base64 https://base64.example/*', 'dark https://dark.example/*', 'darkv https://video.example/*', 'volume https://volume.example/*']);
  assert.deepEqual(b.store, saved); assert.deepEqual(b.warnings, []);
});
test('the scripts put back are the ones the popup switches registered', async t => {
  const b = browser(t, { permitted });
  await b.startWorker();
  for (const message of [dark(true), video(true), base64(true), volume(40)]) assert.equal((await b.send(message))?.ok, true, message.type);
  const before = b.scripts();
  assert.equal(before.length, 4);
  await b.update();
  assert.deepEqual(b.scripts(), before);
});
test('sites without permission stay unregistered and do not hold back the others', async t => {
  const b = browser(t, { saved, permitted: ['https://dark.example/*'] });
  await b.update();
  assert.deepEqual(b.sites(), ['dark https://dark.example/*']); assert.deepEqual(b.warnings, []);
});
test('video dark mode saves a hostname, so each protocol that still has permission comes back', async t => {
  const b = browser(t, { saved: { darkVideoSites: ['video.example'] }, permitted: ['https://video.example/*', 'http://video.example/*'] });
  await b.update();
  assert.deepEqual(b.sites(), ['darkv http://video.example/*', 'darkv https://video.example/*']);
  assert.equal((await b.send(video(false))).ok, true);
  await b.update();
  assert.deepEqual(b.sites(), []);
});
test('sites turned off before the update stay off', async t => {
  const b = browser(t, { permitted });
  await b.startWorker();
  for (const message of [dark(true), video(true), base64(true), dark(false), video(false), base64(false)]) assert.equal((await b.send(message))?.ok, true, message.type);
  await b.update();
  assert.deepEqual(b.sites(), []);
});
test('a site turned off while scripts are being put back stays off', async t => {
  // YouTube keeps its permission when Base64 is turned off, so only the order of the two steps decides here.
  const b = browser(t, { saved: { ...saved, base64Sites: [youtube] }, permitted: [...permitted, youtube] }), release = b.holdPermissionCheck();
  await b.update();
  const replies = [dark(false), video(false), { ...base64(false), tabId: 5, pattern: youtube }].map(message => b.send(message));
  await new Promise(resolve => setImmediate(resolve));
  release();
  assert.deepEqual((await Promise.all(replies)).map(reply => reply?.ok), [true, true, true]);
  assert.deepEqual(b.sites(), ['volume https://volume.example/*']);
});
test('a switch used while scripts are being put back registers nothing twice', async t => {
  const b = browser(t, { saved, permitted }), release = b.holdPermissionCheck();
  await b.update();
  const replies = [dark(true), video(true), base64(true), volume(40)].map(message => b.send(message));
  await new Promise(resolve => setImmediate(resolve));
  release();
  assert.deepEqual((await Promise.all(replies)).map(reply => reply?.ok), [true, true, true, true]);
  assert.equal(b.sites().length, 4); assert.deepEqual(b.warnings, []);
});
test('when putting scripts back fails, the popup can still turn each site on', async t => {
  const b = browser(t, { saved, permitted }), { registerContentScripts } = chrome.scripting;
  chrome.scripting.registerContentScripts = async () => { throw new Error('Registration failed'); };
  await b.update();
  assert.deepEqual(b.sites(), []); assert.equal(b.warnings.length, 3); assert.deepEqual(b.store, saved);
  chrome.scripting.registerContentScripts = registerContentScripts;
  for (const message of [dark(true), video(true), base64(true), volume(40)]) assert.equal((await b.send(message))?.ok, true, message.type);
  assert.equal(b.sites().length, 4);
});
test('later worker starts register nothing twice', async t => {
  const b = browser(t, { saved, permitted });
  await b.update();
  const before = b.scripts(), calls = b.registerCalls();
  await b.startWorker(); await b.startWorker();
  assert.equal(before.length, 4); assert.deepEqual(b.scripts(), before);
  assert.equal(b.registerCalls(), calls); assert.deepEqual(b.warnings, []);
});
test('video dark mode turned off by Alt+V keeps its script until the next update', async t => {
  const b = browser(t, { saved: { darkVideoSites: ['video.example'] }, permitted });
  await b.update();
  b.store.darkVideoSites = []; // the page script edits only the saved value, so the same key can turn it back on
  await b.startWorker();
  assert.deepEqual(b.sites(), ['darkv https://video.example/*']);
  await b.update();
  assert.deepEqual(b.sites(), []);
});

test('Base64 switch registers, saves and runs in the current tab, for the popup only', async t => {
  const b = browser(t, { permitted });
  await b.startWorker();
  assert.equal(await b.send(base64(true), 'https://base64.example/'), undefined);
  assert.deepEqual(b.sites(), []);
  assert.equal((await b.send(base64(true), popup + '#keywords')).ok, true);
  assert.deepEqual(b.sites(), ['base64 https://base64.example/*']); assert.deepEqual(b.store.base64Sites, ['https://base64.example/*']);
  assert.deepEqual(b.injected, [{ target: { tabId: 3 }, files: ['features/base64-links.css'] }, { target: { tabId: 3 }, files: ['features/base64-core.js', 'features/base64-links.js'] }]);
});
test('turning Base64 off gives the permission back unless something else needs it', async t => {
  const shared = 'https://volume.example/*';
  const b = browser(t, { saved: { ...saved, base64Sites: [...saved.base64Sites, youtube, shared] }, permitted: [...permitted, youtube] });
  await b.update();
  for (const [tabId, pattern] of [[3, 'https://base64.example/*'], [4, shared], [5, youtube]]) assert.equal((await b.send({ ...base64(false), tabId, pattern })).ok, true);
  assert.deepEqual(b.store.base64Sites, []);
  assert.deepEqual([...b.origins].sort(), ['https://dark.example/*', 'https://video.example/*', shared, youtube].sort());
});

test('popup switches read as on only while the script is registered and permitted', async t => {
  const b = browser(t, { saved, permitted });
  async function status(tabId, id, load) {
    const elements = {};
    globalThis.document = { querySelectorAll: () => [], getElementById: name => elements[name] ??= { addEventListener() {} } };
    chrome.tabs.query = async () => [{ id: tabId, url: pages[tabId] }];
    await load(); await new Promise(resolve => setImmediate(resolve));
    return elements[id].textContent;
  }
  const states = async () => [
    await status(1, 'darkModeStatus', () => import('../features/dark-mode-popup.mjs?popup=' + ++workers)),
    await status(2, 'darkVideoStatus', () => import('../features/dark-mode-popup.mjs?popup=' + ++workers)),
    await status(3, 'base64Status', () => new Function(read('popup.js'))()),
  ];
  const off = ['dark.example: darkModeOff', 'darkVideoOff', 'base64.example: base64Off'];
  assert.deepEqual(await states(), off);
  await b.update();
  assert.deepEqual(await states(), ['dark.example: darkModeOn', 'darkVideoOn', 'base64.example: base64On']);
  b.origins.clear(); // site access taken away in the browser settings
  assert.deepEqual(await states(), off);
});
