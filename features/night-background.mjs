// Night screen registrations follow nightSettings: registered while on (per chosen site, or every site when that
// permission was granted), removed while off. Turning on injects into open tabs, so the shortcut needs no reload.
import './night-core.js';
const core = globalThis.KarmoNightCore;
const files = ['features/night-core.js', 'features/night-filter.js'];
let syncing = Promise.resolve();
async function sync() {
  const settings = core.normalize((await chrome.storage.local.get('nightSettings')).nightSettings);
  const want = await core.desiredScripts(settings, origins => chrome.permissions.contains({ origins }));
  const have = (await chrome.scripting.getRegisteredContentScripts()).filter(script => script.id.startsWith('night-'));
  const stale = have.filter(script => !want.some(item => item.id === script.id) || JSON.stringify(script.js) !== JSON.stringify(files)).map(script => script.id);
  if (stale.length) await chrome.scripting.unregisterContentScripts({ ids: stale });
  const add = want.filter(item => !have.some(script => script.id === item.id) || stale.includes(item.id));
  if (add.length) await chrome.scripting.registerContentScripts(add.map(item => ({ ...item, js: files, runAt: 'document_start', persistAcrossSessions: true })));
  // Open tabs follow settings through storage events; inject only where the script is missing.
  if (!want.length) return;
  const tabs = await chrome.tabs.query({ url: want.flatMap(item => item.matches) });
  await Promise.allSettled(tabs.map(async tab => {
    const [state] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => Boolean(globalThis.karmoNight) });
    if (!state.result) await chrome.scripting.executeScript({ target: { tabId: tab.id }, files });
  }));
}
const queue = () => { syncing = syncing.catch(() => {}).then(sync).catch(error => console.warn('KarmoLab night screen:', error.message)); return syncing; };
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.nightSettings) return;
  const key = value => core.registrationKey(core.normalize(value));
  if (key(changes.nightSettings.oldValue) !== key(changes.nightSettings.newValue)) void queue();
});
chrome.permissions.onRemoved?.addListener(() => void queue());
void queue();
// Shortcut (default Alt+Shift+N, changeable on the browser's extension shortcuts page). With no site chosen there is
// nothing to show; a shortcut cannot ask for permission, so the badge says to open the popup.
chrome.commands?.onCommand.addListener(async command => {
  if (command !== 'toggle-night') return;
  const settings = core.normalize((await chrome.storage.local.get('nightSettings')).nightSettings);
  if (!settings.enabled && settings.scope === 'sites' && !settings.sites.length) {
    await chrome.action.setBadgeText({ text: '?' }); setTimeout(() => chrome.action.setBadgeText({ text: '' }), 4000); return;
  }
  await chrome.storage.local.set({ nightSettings: { ...settings, enabled: !settings.enabled } });
});
