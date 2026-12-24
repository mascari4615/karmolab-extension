import { siteInfo } from './volume-core.mjs';
import { restoreScripts } from './site-scripts.mjs';
export const darkScriptId = pattern => 'dark-' + Array.from(new TextEncoder().encode(pattern), byte => byte.toString(16).padStart(2, '0')).join('');
const videoFiles = ['features/dark-mode-video.js', 'features/dark-video-button.js'];
const files = ['features/dark-mode-engine.js', 'features/dark-mode-page.js', 'features/dark-mode-video.js'];
const darkScript = pattern => ({ id: darkScriptId(pattern), matches: [pattern], js: files, runAt: 'document_start', persistAcrossSessions: true });
// Replace persisted registrations before navigation can reference a removed engine file, then restore the missing ones.
// Popup changes queue behind this, so a site turned off in the meantime is not put back.
let updating = chrome.scripting.getRegisteredContentScripts({}).then(scripts => {
  const updates = scripts.flatMap(script => {
    const js = script.id.startsWith('dark-') ? files : script.id.startsWith('darkv-') ? videoFiles : null;
    return js && JSON.stringify(script.js) !== JSON.stringify(js) ? [{ id: script.id, js }] : [];
  });
  if (updates.length) return chrome.scripting.updateContentScripts(updates);
}).then(restore).catch(error => console.warn('KarmoLab dark mode registration:', error.message));
async function restore() {
  const { darkModeSites = [] } = await chrome.storage.local.get('darkModeSites');
  const { darkVideoSites = [] } = await chrome.storage.local.get('darkVideoSites');
  // darkVideoSites holds hostnames, so both protocols come back where permitted; turning off drops both.
  const videoPatterns = darkVideoSites.flatMap(hostname => [`https://${hostname}/*`, `http://${hostname}/*`]);
  await restoreScripts([...darkModeSites.map(darkScript), ...videoPatterns.map(videoScript)]);
}
async function apply(message) {
  const tab = await chrome.tabs.get(message.tabId), site = siteInfo(tab.url);
  if (site.pattern !== message.pattern || typeof message.enabled !== 'boolean') throw new Error('The tab changed sites; reopen the popup');
  if (message.enabled && !await chrome.permissions.contains({ origins: [site.pattern] })) throw new Error('Site permission required');
  const { darkModeSites = [] } = await chrome.storage.local.get('darkModeSites');
  const script = darkScript(site.pattern), { id } = script;
  const previous = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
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
export const videoScriptId = pattern => 'darkv-' + darkScriptId(pattern).slice(5);
const videoScript = pattern => ({ id: videoScriptId(pattern), matches: [pattern], js: videoFiles, runAt: 'document_idle', persistAcrossSessions: true });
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
