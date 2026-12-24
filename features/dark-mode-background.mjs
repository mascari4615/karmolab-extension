import { siteInfo } from './volume-core.mjs';
import { allowed, restoreOnStart, scriptId, syncScripts } from './script-registry.mjs';
export const darkScriptId = pattern => scriptId('dark-', pattern);
export const videoScriptId = pattern => scriptId('darkv-', pattern);
const videoFiles = ['features/dark-mode-video.js', 'features/dark-video-button.js'];
const files = ['features/dark-mode-engine.js', 'features/dark-mode-page.js', 'features/dark-mode-video.js'];
const pageScript = pattern => ({ id: darkScriptId(pattern), matches: [pattern], js: files, runAt: 'document_start', persistAcrossSessions: true });
const videoScript = pattern => ({ id: videoScriptId(pattern), matches: [pattern], js: videoFiles, runAt: 'document_idle', persistAcrossSessions: true });
let updating = Promise.resolve();
// Bring both kinds back from the saved sites. Video sites are saved by hostname, so the granted protocol decides the pattern.
async function restore() {
  const { darkModeSites = [], darkVideoSites = [] } = await chrome.storage.local.get(['darkModeSites', 'darkVideoSites']);
  const want = [...darkModeSites.map(pageScript), ...darkVideoSites.flatMap(host => [`https://${host}/*`, `http://${host}/*`]).map(videoScript)];
  const granted = await Promise.all(want.map(item => allowed(item.matches[0])));
  await syncScripts(id => /^darkv?-/.test(id), want.filter((_, i) => granted[i]));
}
void restoreOnStart('dark mode', () => updating = updating.catch(() => {}).then(restore));
async function apply(message) {
  const tab = await chrome.tabs.get(message.tabId), site = siteInfo(tab.url);
  if (site.pattern !== message.pattern || typeof message.enabled !== 'boolean') throw new Error('The tab changed sites; reopen the popup');
  if (message.enabled && !await chrome.permissions.contains({ origins: [site.pattern] })) throw new Error('Site permission required');
  const { darkModeSites = [] } = await chrome.storage.local.get('darkModeSites');
  const id = darkScriptId(site.pattern);
  const previous = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
  const script = pageScript(site.pattern);
  try {
    if (message.enabled && !previous.length) await chrome.scripting.registerContentScripts([script]);
    else if (message.enabled && JSON.stringify(previous[0].js) !== JSON.stringify(files)) await chrome.scripting.updateContentScripts([{ id, js: files }]);
    else if (!message.enabled && previous.length) await chrome.scripting.unregisterContentScripts({ ids: [id] });
    const latest = siteInfo((await chrome.tabs.get(tab.id)).url);
    if (latest.pattern !== site.pattern) throw new Error('The tab changed sites; reopen the popup');
    await chrome.storage.local.set({ darkModeSites: message.enabled ? [...new Set([...darkModeSites, site.pattern])] : darkModeSites.filter(value => value !== site.pattern) });
  } catch (error) {
    if (message.enabled && !previous.length) await chrome.scripting.unregisterContentScripts({ ids: [id] });
    else if (!message.enabled && previous.length) await chrome.scripting.registerContentScripts(previous);
    throw error;
  }
  // Existing pages receive storage changes; inject only where the engine is absent.
  const tabs = await chrome.tabs.query({ url: site.pattern });
  const results = await Promise.allSettled(tabs.map(async target => {
    if (message.enabled) {
      const [state] = await chrome.scripting.executeScript({ target: { tabId: target.id }, func: () => Boolean(globalThis.karmoDarkMode) });
      if (!state.result) await chrome.scripting.executeScript({ target: { tabId: target.id }, files: script.js });
    } else await chrome.scripting.executeScript({ target: { tabId: target.id }, func: () => globalThis.karmoDarkMode?.refresh() });
  }));
  return { ok: true, enabled: message.enabled, reloadNeeded: results.some(result => result.status === 'rejected') };
}
// Video dark mode on its own: a site can darken the pages shown inside a stream without darkening the site itself.
// Registration and darkVideoSites change together; open tabs follow darkVideoSites through storage events.
async function applyVideo(message) {
  const tab = await chrome.tabs.get(message.tabId), site = siteInfo(tab.url);
  if (site.pattern !== message.pattern || typeof message.enabled !== 'boolean') throw new Error('The tab changed sites; reopen the popup');
  if (message.enabled && !await chrome.permissions.contains({ origins: [site.pattern] })) throw new Error('Site permission required');
  const { darkVideoSites = [] } = await chrome.storage.local.get('darkVideoSites'), hostname = new URL(tab.url).hostname; // the page script keys by location.hostname
  const id = videoScriptId(site.pattern), previous = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
  try {
    if (message.enabled && !previous.length) await chrome.scripting.registerContentScripts([videoScript(site.pattern)]);
    // the page script keys by hostname, so turning off also drops the other protocol's registration
    const other = videoScriptId(site.pattern.startsWith('https:') ? site.pattern.replace('https:', 'http:') : site.pattern.replace('http:', 'https:'));
    if (!message.enabled) { const stale = (await chrome.scripting.getRegisteredContentScripts({ ids: [id, other] })).map(script => script.id); if (stale.length) await chrome.scripting.unregisterContentScripts({ ids: stale }); }
    if (siteInfo((await chrome.tabs.get(tab.id)).url).pattern !== site.pattern) throw new Error('The tab changed sites; reopen the popup');
    await chrome.storage.local.set({ darkVideoSites: message.enabled ? [...new Set([...darkVideoSites, hostname])] : darkVideoSites.filter(value => value !== hostname) });
  } catch (error) {
    // restore what was there before; a restore that fails must not hide the original error
    const now = await chrome.scripting.getRegisteredContentScripts({ ids: [id] }).catch(() => []);
    if (!previous.length && now.length) await chrome.scripting.unregisterContentScripts({ ids: [id] }).catch(() => {});
    if (previous.length && !now.length) await chrome.scripting.registerContentScripts(previous).catch(() => {});
    throw error;
  }
  let reloadNeeded = false;
  if (message.enabled) {
    const results = await Promise.allSettled((await chrome.tabs.query({ url: site.pattern })).map(async target => {
      const [state] = await chrome.scripting.executeScript({ target: { tabId: target.id }, func: () => Boolean(globalThis.karmoDarkVideo) });
      if (!state.result) await chrome.scripting.executeScript({ target: { tabId: target.id }, files: videoFiles });
    }));
    reloadNeeded = results.some(result => result.status === 'rejected');
  }
  return { ok: true, enabled: message.enabled, reloadNeeded };
}
const handlers = { 'dark-mode-apply': apply, 'dark-video-apply': applyVideo };
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  const handler = Object.hasOwn(handlers, message?.type ?? '') ? handlers[message.type] : null;
  if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL('popup.html') || !handler) return;
  updating = updating.catch(() => {}).then(() => handler(message));
  updating.then(respond).catch(error => respond({ ok: false, error: error.message }));
  return true;
});
