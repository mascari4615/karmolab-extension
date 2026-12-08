import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const load = file => { const context = vm.createContext({ TextEncoder }); vm.runInContext(readFileSync(new URL(`../features/${file}`, import.meta.url), 'utf8'), context); return context; };
const core = load('night-core.js').KarmoNightCore;
const engine = load('dark-mode-engine.js').KarmoDarkEngine;
test('night settings are clamped and unknown values fall back to defaults', () => {
  const s = core.normalize({ enabled: 'yes', dim: 300, warm: -4, scope: 'everything', start: '25:00', end: '06:30', sites: ['https://a.com/*', 4] });
  assert.equal(s.enabled, false); assert.equal(s.dim, 80); assert.equal(s.warm, 0); assert.equal(s.scope, 'sites');
  assert.equal(s.start, '22:00'); assert.equal(s.end, '06:30'); assert.deepEqual([...s.sites], ['https://a.com/*']);
});
test('schedule windows that cross midnight include late night and early morning only', () => {
  const at = (h, m = 0) => new Date(2026, 11, 9, h, m);
  assert.ok(core.inWindow('22:00', '07:00', at(23))); assert.ok(core.inWindow('22:00', '07:00', at(6, 59)));
  assert.ok(!core.inWindow('22:00', '07:00', at(7))); assert.ok(!core.inWindow('22:00', '07:00', at(12)));
  assert.ok(core.inWindow('09:00', '17:00', at(12))); assert.ok(!core.inWindow('09:00', '17:00', at(20)));
});
test('scope, per-site off and schedule decide where the night layer shows', () => {
  const site = 'https://a.com/*', noon = new Date(2026, 11, 9, 12);
  const base = core.normalize({ enabled: true, sites: [site] });
  assert.ok(core.activeFor(base, site, noon)); assert.ok(!core.activeFor(base, 'https://b.com/*', noon));
  const all = core.normalize({ enabled: true, scope: 'all', offSites: [site] });
  assert.ok(core.activeFor(all, 'https://b.com/*', noon)); assert.ok(!core.activeFor(all, site, noon));
  assert.ok(!core.activeFor(core.normalize({ enabled: true, sites: [site], schedule: true }), site, noon));
  assert.ok(!core.activeFor(core.normalize({ enabled: false, sites: [site] }), site, noon));
});
test('overlay colour dims all channels, warmth cuts blue more than green, dark pages get the dark factor', () => {
  assert.deepEqual([...core.overlayColor(core.normalize({ dim: 0, warm: 0 }))], [255, 255, 255]);
  const [r, g, b] = core.overlayColor(core.normalize({ dim: 20, warm: 100 }));
  assert.equal(r, 204); assert.ok(g < r && b < g); assert.equal(g, Math.round(.8 * .77 * 255)); assert.equal(b, Math.round(.8 * .54 * 255));
  const s = core.normalize({ dim: 40, warm: 0, darkFactor: 50 });
  assert.equal(core.overlayColor(s, true)[0], Math.round(.8 * 255));
});
test('background layer lists split only at top-level commas', () => {
  assert.deepEqual([...engine.layers('url("a,b.png"), linear-gradient(rgb(1, 2, 3), rgba(0, 0, 0, 0.5))')], ['url("a,b.png")', 'linear-gradient(rgb(1, 2, 3), rgba(0, 0, 0, 0.5))']);
  assert.deepEqual([...engine.layers('cover')], ['cover']);
});
test('scripts exist only while on: chosen sites with permission, or one for all sites', async () => {
  const site = 'https://a.com/*', other = 'https://b.com/*';
  const grant = list => async origins => origins.every(origin => list.includes(origin));
  assert.deepEqual([...await core.desiredScripts(core.normalize({ enabled: false, sites: [site] }), grant([site]))], []);
  const sites = await core.desiredScripts(core.normalize({ enabled: true, sites: [site, other] }), grant([site]));
  assert.deepEqual([...sites.map(item => item.id)], [core.scriptId(site)]);
  assert.deepEqual([...await core.desiredScripts(core.normalize({ enabled: true, scope: 'all' }), grant([]))], []);
  const all = await core.desiredScripts(core.normalize({ enabled: true, scope: 'all' }), grant(core.ALL));
  assert.deepEqual([...all.map(item => item.id)], ['night-all']);
});
test('only on, scope and sites change registrations; strength and times do not', () => {
  const a = core.normalize({ enabled: true, sites: ['https://a.com/*'], dim: 20 }), b = core.normalize({ ...a, dim: 60, warm: 80, schedule: true });
  assert.equal(core.registrationKey(a), core.registrationKey(b));
  assert.notEqual(core.registrationKey(a), core.registrationKey({ ...a, enabled: false }));
});
