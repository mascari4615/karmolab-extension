// Base64 links: the worker owns the per-site registration, so restoring it and a click in the popup never overlap.
// The popup only asks for the site permission, which needs its click.
import { restoreScripts } from './site-scripts.mjs';
const js = ['features/base64-core.js', 'features/base64-links.js'], css = ['features/base64-links.css'];
const scriptId = pattern => 'base64-' + Array.from(new TextEncoder().encode(pattern), byte => byte.toString(16).padStart(2, '0')).join('');
const siteScript = pattern => ({ id: scriptId(pattern), matches: [pattern], js, css, runAt: 'document_idle', persistAcrossSessions: true });
const savedSites = async () => (await chrome.storage.local.get({ base64Sites: [] })).base64Sites;
let updating = savedSites().then(sites => restoreScripts(sites.map(siteScript))).catch(error => console.warn('KarmoLab Base64 links:', error.message));
async function apply({ tabId, pattern, enabled }) {
  const script = siteScript(pattern), sites = await savedSites();
  const registered = (await chrome.scripting.getRegisteredContentScripts({ ids: [script.id] })).length > 0;
  if (enabled) {
    if (!registered) await chrome.scripting.registerContentScripts([script]);
    await chrome.storage.local.set({ base64Sites: [...new Set([...sites, pattern])] });
    const target = { tabId };
    await chrome.scripting.insertCSS({ target, files: css });
    await chrome.scripting.executeScript({ target, files: js });
  } else {
    if (registered) await chrome.scripting.unregisterContentScripts({ ids: [script.id] });
    await chrome.storage.local.set({ base64Sites: sites.filter(site => site !== pattern) });
    // Volume memory, Gmail alerts and YouTube may still need this shared host permission.
    const gmail = pattern === 'https://mail.google.com/*' && (await chrome.storage.local.get('gmailAlert')).gmailAlert?.enabled;
    const otherFeatureUsesSite = gmail || (await chrome.scripting.getRegisteredContentScripts()).some(other => other.matches.includes(pattern));
    if (pattern !== 'https://www.youtube.com/*' && !otherFeatureUsesSite) await chrome.permissions.remove({ origins: [pattern] });
  }
  return { ok: true };
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'base64-apply' || sender.id !== chrome.runtime.id || sender.url?.split('#')[0] !== chrome.runtime.getURL('popup.html')) return;
  updating = updating.catch(() => {}).then(() => apply(message));
  updating.then(respond).catch(error => respond({ ok: false, error: error.message }));
  return true;
});
