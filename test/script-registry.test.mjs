import test from 'node:test';
import assert from 'node:assert/strict';
import { scriptId } from '../features/script-registry.mjs';
let sequence = 0;
const settle = () => new Promise(resolve => setTimeout(resolve, 20));
// A browser right after an extension update: settings are saved, registrations are gone unless passed in.
function browser({ store = {}, registered = [], denied = [], refuse = [] } = {}) {
  const scripts = new Map(registered.map(script => [script.id, script])), added = [], changed = [];
  globalThis.chrome = {
    runtime: { id: 'fixture', getURL: file => 'chrome-extension://fixture/' + file, onMessage: { addListener() {} } },
    permissions: { contains: async ({ origins }) => !origins.some(origin => denied.includes(origin)), onAdded: { addListener: fn => added.push(fn) }, onRemoved: { addListener() {} } },
    storage: { local: { get: async keys => typeof keys === 'string' ? { [keys]: store[keys] } : Array.isArray(keys) ? Object.fromEntries(keys.map(key => [key, store[key]])) : { ...keys, ...store } }, onChanged: { addListener: fn => changed.push(fn) } },
    tabs: { onRemoved: { addListener() {} }, onUpdated: { addListener() {} }, query: async () => [] },
    scripting: {
      getRegisteredContentScripts: async ({ ids } = {}) => [...scripts.values()].filter(script => !ids || ids.includes(script.id)),
      registerContentScripts: async list => { for (const script of list) { if (refuse.includes(script.matches[0])) throw new Error('refused ' + script.matches[0]); scripts.set(script.id, script); } },
      updateContentScripts: async list => list.forEach(script => scripts.set(script.id, { ...scripts.get(script.id), ...script })),
      unregisterContentScripts: async ({ ids }) => ids.forEach(id => scripts.delete(id)),
    },
  };
  return { ids: () => [...scripts.keys()].sort(), scripts, added, change: async (key, value) => { store[key] = value; changed.forEach(fn => fn({ [key]: { newValue: value } }, 'local')); await settle(); } };
}
const start = async file => { await import(`../features/${file}?registry=${++sequence}`); await settle(); };
const site = host => `https://${host}/*`;

test('dark mode and video dark mode come back from saved sites after an update', async () => {
  const b = browser({ store: { darkModeSites: [site('a.com'), 'http://b.com/*'], darkVideoSites: ['live.com'] }, denied: ['http://live.com/*'] });
  await start('dark-mode-background.mjs');
  assert.deepEqual(b.ids(), [scriptId('dark-', site('a.com')), scriptId('dark-', 'http://b.com/*'), scriptId('darkv-', site('live.com'))].sort());
  assert.equal(b.scripts.get(scriptId('dark-', site('a.com'))).runAt, 'document_start');
  assert.equal(b.scripts.get(scriptId('darkv-', site('live.com'))).persistAcrossSessions, true);
});
test('volume comes back once per host, and an unreadable saved origin is skipped', async () => {
  const b = browser({ store: { volumeSites: { 'https://a.com': 40, 'https://a.com:8443': 70, 'http://b.com': 100, 'not an origin': 10 } } });
  await start('volume-background.mjs');
  assert.deepEqual(b.ids(), [scriptId('volume-', site('a.com')), scriptId('volume-', 'http://b.com/*')].sort());
  assert.equal(b.scripts.get(scriptId('volume-', site('a.com'))).allFrames, true);
});
test('Base64 links follow the saved list: back after an update, added and removed when it changes', async () => {
  const b = browser({ store: { base64Sites: [site('a.com')] } });
  await start('base64-background.mjs');
  assert.deepEqual(b.ids(), [scriptId('base64-', site('a.com'))]);
  assert.deepEqual(b.scripts.get(scriptId('base64-', site('a.com'))).css, ['features/base64-links.css']);
  await b.change('base64Sites', [site('b.com')]);
  assert.deepEqual(b.ids(), [scriptId('base64-', site('b.com'))]);
});
test('a site without permission waits, and returns when the permission does', async () => {
  const denied = [site('a.com')], b = browser({ store: { darkModeSites: [site('a.com'), site('b.com')] }, denied });
  await start('dark-mode-background.mjs');
  assert.deepEqual(b.ids(), [scriptId('dark-', site('b.com'))]);
  denied.length = 0; b.added.forEach(fn => fn()); await settle();
  assert.equal(b.ids().length, 2);
});
test('one refused site does not stop the others, old file lists are replaced, other features stay', async () => {
  const old = { id: scriptId('darkv-', site('live.com')), matches: [site('live.com')], js: ['features/dark-mode-video.js'] }, other = { id: 'karmolab-arca', matches: [site('arca.live')], js: ['x.js'] };
  const b = browser({ store: { darkModeSites: [site('bad.com'), site('a.com')], darkVideoSites: ['live.com'] }, registered: [old, other], refuse: [site('bad.com')], denied: ['http://live.com/*'] });
  const warn = console.warn, seen = []; console.warn = (...text) => seen.push(text.join(' '));
  try { await start('dark-mode-background.mjs'); } finally { console.warn = warn; }
  assert.deepEqual(b.ids(), [scriptId('dark-', site('a.com')), old.id, 'karmolab-arca'].sort());
  assert.deepEqual(b.scripts.get(old.id).js, ['features/dark-mode-video.js', 'features/dark-video-button.js']);
  assert.match(seen.join(), /refused https:\/\/bad\.com/);
});
