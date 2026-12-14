// Popup: night screen switch, scope, strength, warmth and schedule; plus the page and video dark mode detail options.
import { siteInfo } from './volume-core.mjs';
const core = globalThis.KarmoNightCore, msg = key => chrome.i18n.getMessage(key), $ = id => document.getElementById(id);
const ALL = ['https://*/*', 'http://*/*'];
let settings = core.normalize(), site = null;
for (const el of document.querySelectorAll('[data-msg-aria]')) el.setAttribute('aria-label', msg(el.dataset.msgAria));
async function load() { settings = core.normalize((await chrome.storage.local.get('nightSettings')).nightSettings); }
async function save(patch) { await load(); settings = core.normalize({ ...settings, ...patch }); await chrome.storage.local.set({ nightSettings: settings }); render(); }
function render() {
  const listed = site && (settings.scope === 'all' ? !settings.offSites.includes(site.pattern) : settings.sites.includes(site.pattern));
  const live = site && core.activeFor(settings, site.pattern);
  $('nightStatus').textContent = (site ? site.host + ': ' : '') + msg(live ? 'nightOn' : settings.enabled && settings.schedule && listed ? 'nightWaiting' : 'nightOff');
  $('nightToggle').textContent = msg(settings.enabled ? 'nightDisable' : 'nightEnable');
  $('nightSite').textContent = msg(listed ? 'nightSiteRemove' : 'nightSiteAdd');
  $('nightSite').disabled = !site;
  $('nightAll').checked = settings.scope === 'all';
  for (const [id, key] of [['nightDim', 'dim'], ['nightWarm', 'warm'], ['nightDarkFactor', 'darkFactor']]) { $(id).value = settings[key]; $(id + 'Value').textContent = settings[key] + '%'; }
  $('nightSchedule').checked = settings.schedule;
  $('nightStart').value = settings.start; $('nightEnd').value = settings.end;
  $('nightStart').disabled = $('nightEnd').disabled = !settings.schedule;
}
$('nightToggle').addEventListener('click', async () => {
  // Turning on with nothing chosen yet applies to the current site, which needs its permission now (inside the click).
  if (!settings.enabled && settings.scope === 'sites' && !settings.sites.length) {
    if (!site) { $('nightStatus').textContent = msg('darkModeUnsupported'); return; }
    if (!await chrome.permissions.request({ origins: [site.pattern] })) { $('nightStatus').textContent = msg('darkModeDenied'); return; }
    return save({ enabled: true, sites: [site.pattern] });
  }
  await save({ enabled: !settings.enabled });
});
$('nightSite').addEventListener('click', async () => {
  if (!site) return;
  if (settings.scope === 'all') {
    const off = settings.offSites.includes(site.pattern);
    return save({ offSites: off ? settings.offSites.filter(value => value !== site.pattern) : [...settings.offSites, site.pattern] });
  }
  if (settings.sites.includes(site.pattern)) return save({ sites: settings.sites.filter(value => value !== site.pattern) });
  if (!await chrome.permissions.request({ origins: [site.pattern] })) { $('nightStatus').textContent = msg('darkModeDenied'); return; }
  await save({ sites: [...settings.sites, site.pattern], enabled: true });
});
$('nightAll').addEventListener('change', async event => {
  if (event.target.checked && !await chrome.permissions.request({ origins: ALL })) { event.target.checked = false; $('nightStatus').textContent = msg('darkModeDenied'); return; }
  await save({ scope: event.target.checked ? 'all' : 'sites' });
});
// Sliders write after a short pause so dragging does not flood storage; the page fades over .5 s anyway.
function slider(id, key) {
  let timer = 0;
  $(id).addEventListener('input', () => {
    $(id + 'Value').textContent = $(id).value + '%';
    clearTimeout(timer); timer = setTimeout(() => save({ [key]: +$(id).value }), 120);
  });
  // release of the slider saves at once, so closing the popup right after a drag keeps the value
  $(id).addEventListener('change', () => { clearTimeout(timer); void save({ [key]: +$(id).value }); });
}
slider('nightDim', 'dim'); slider('nightWarm', 'warm'); slider('nightDarkFactor', 'darkFactor');
$('nightSchedule').addEventListener('change', () => save({ schedule: $('nightSchedule').checked }));
for (const [id, key] of [['nightStart', 'start'], ['nightEnd', 'end']]) $(id).addEventListener('change', () => save({ [key]: $(id).value }));
// Page and video dark mode details: plain keys read by the page scripts, defaults matching theirs.
const pageDefaults = { iframe: 80, image: 85, background: 25, shadow: true, early: true }, videoDefaults = { cap: 100, flash: false, tau: 1, pale: false, glare: 0 };
async function detail(storageKey, defaults, fields) {
  const current = { ...defaults, ...(await chrome.storage.local.get(storageKey))[storageKey] };
  for (const [id, key, unit] of fields) {
    const input = $(id), out = $(id + 'Value');
    if (input.type === 'checkbox') input.checked = current[key] === true; else input.value = current[key];
    const show = () => { if (out) out.textContent = input.value + unit; };
    show();
    let timer = 0;
    const write = async () => {
      const latest = { ...defaults, ...(await chrome.storage.local.get(storageKey))[storageKey] };
      latest[key] = input.type === 'checkbox' ? input.checked : +input.value;
      await chrome.storage.local.set({ [storageKey]: latest });
    };
    if (input.type !== 'checkbox') input.addEventListener('input', () => { show(); clearTimeout(timer); timer = setTimeout(write, 120); });
    input.addEventListener('change', () => { show(); clearTimeout(timer); void write(); });
  }
}
void detail('darkPageOptions', pageDefaults, [['darkIframe', 'iframe', '%'], ['darkImage', 'image', '%'], ['darkBackground', 'background', '%'], ['darkShadow', 'shadow'], ['darkEarly', 'early']]);
void detail('darkVideoOptions', videoDefaults, [['darkGlare', 'glare'], ['darkCap', 'cap', '%'], ['darkFlash', 'flash'], ['darkTau', 'tau', 's'], ['darkPale', 'pale']]);
// The hint names the shortcut the user actually set.
chrome.commands?.getAll?.().then(commands => {
  const shortcut = commands.find(command => command.name === 'toggle-night')?.shortcut;
  $('nightHint').textContent = msg('nightHint').replace('{shortcut}', shortcut || msg('nightNoShortcut'));
}).catch(() => {});
(async () => {
  try { const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); site = siteInfo(tab.url); } catch { site = null; }
  await load(); render();
})();
