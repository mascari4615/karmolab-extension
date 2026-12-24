import { siteInfo } from './volume-core.mjs';
const button = document.getElementById('darkModeSite'), status = document.getElementById('darkModeStatus');
const msg = key => chrome.i18n.getMessage(key);
const isRegistered = async (prefix, pattern) => (await chrome.scripting.getRegisteredContentScripts()).some(script => script.id.startsWith(prefix) && script.matches.includes(pattern));
let tab, site, enabled = false;
async function render() {
  button.disabled = true;
  try {
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    site = siteInfo(tab.url);
    const { darkModeSites = [] } = await chrome.storage.local.get('darkModeSites');
    enabled = darkModeSites.includes(site.pattern) && await isRegistered('dark-', site.pattern) && await chrome.permissions.contains({ origins: [site.pattern] });
    status.textContent = site.host + ': ' + msg(enabled ? 'darkModeOn' : 'darkModeOff');
    button.textContent = msg(enabled ? 'darkModeDisable' : 'darkModeEnable');
    button.disabled = false;
  } catch { status.textContent = msg('darkModeUnsupported'); }
}
button.addEventListener('click', async () => {
  button.disabled = true;
  try {
    if (!enabled && !await chrome.permissions.request({ origins: [site.pattern] })) { status.textContent = msg('darkModeDenied'); return; }
    const result = await chrome.runtime.sendMessage({ type: 'dark-mode-apply', tabId: tab.id, pattern: site.pattern, enabled: !enabled });
    if (!result?.ok) throw new Error(result?.error || 'Dark mode unavailable');
    await render();
    if (result.reloadNeeded) status.textContent += ' ' + msg('darkModeReload');
  } catch { status.textContent = msg('darkModeError'); }
  finally { button.disabled = false; }
});
void render();
// Video dark mode: separate from the page switch above, so a dark site can still darken pages inside its stream.
const videoButton = document.getElementById('darkVideoSite'), videoStatus = document.getElementById('darkVideoStatus'), guardButton = document.getElementById('darkVideoGuard');
let videoOn = false;
async function renderVideo() {
  videoButton.disabled = true;
  try {
    const [current] = await chrome.tabs.query({ active: true, currentWindow: true }), info = siteInfo(current.url), host = new URL(current.url).hostname;
    const { darkVideoSites = [] } = await chrome.storage.local.get('darkVideoSites');
    videoOn = darkVideoSites.includes(host) && await isRegistered('darkv-', info.pattern) && await chrome.permissions.contains({ origins: [info.pattern] });
    videoStatus.textContent = msg(videoOn ? 'darkVideoOn' : 'darkVideoOff');
    videoButton.textContent = msg(videoOn ? 'darkVideoDisable' : 'darkVideoEnable');
    guardButton.hidden = !videoOn;
    videoButton.disabled = false;
  } catch { videoStatus.textContent = ''; guardButton.hidden = true; }
}
videoButton.addEventListener('click', async () => {
  videoButton.disabled = true;
  try {
    const [current] = await chrome.tabs.query({ active: true, currentWindow: true }), info = siteInfo(current.url);
    if (!videoOn && !await chrome.permissions.request({ origins: [info.pattern] })) { videoStatus.textContent = msg('darkModeDenied'); return; }
    const result = await chrome.runtime.sendMessage({ type: 'dark-video-apply', tabId: current.id, pattern: info.pattern, enabled: !videoOn });
    if (!result?.ok) throw new Error(result?.error || 'Video dark mode unavailable');
    await renderVideo();
    if (result.reloadNeeded) videoStatus.textContent += ' ' + msg('darkModeReload');
  } catch { videoStatus.textContent = msg('darkModeError'); }
  finally { videoButton.disabled = false; }
});
guardButton.addEventListener('click', async () => {
  const [current] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    const [picked] = await chrome.scripting.executeScript({ target: { tabId: current.id }, func: () => { const api = globalThis.karmoDarkVideo; if (!api?.state().attached) return false; api.pickGuard(); return true; } });
    if (picked?.result) window.close(); else videoStatus.textContent = msg('darkModeReload');
  }
  catch { videoStatus.textContent = msg('darkModeError'); }
});
void renderVideo();
