// Names list worker: keeps the page script registered for the sites that are on, and answers the popup and the pages.
import { allowed, restoreOnStart, syncScripts } from '../script-registry.mjs';
import * as store from './store.mjs';
export const SITES = { youtube: ['https://www.youtube.com/*'], arca: ['https://arca.live/*'] };
const js = ['features/names/core.js', 'features/names/table.js', 'features/names/page.js'], css = ['features/names/page.css'];
const scripts = async () => {
  const { sites } = await store.read(), on = Object.keys(SITES).filter(site => sites[site]);
  const granted = await Promise.all(on.map(site => allowed(SITES[site][0])));
  return on.filter((_, i) => granted[i]).map(site => ({ id: 'names-' + site, matches: SITES[site], js, css, runAt: 'document_start' }));
};
let syncing = Promise.resolve();
const sync = () => syncing = syncing.catch(() => {}).then(async () => {
  const want = await scripts();
  await syncScripts(id => id.startsWith('names-'), want);
  // Pages that are already open get the script too, so nothing needs a reload.
  const tabs = want.length ? await chrome.tabs.query({ url: want.flatMap(script => script.matches) }) : [];
  await Promise.allSettled(tabs.filter(tab => !tab.discarded).map(async tab => {
    const target = { tabId: tab.id }, [state] = await chrome.scripting.executeScript({ target, func: () => Boolean(globalThis.karmoNamesPage) });
    if (state.result) return;
    await chrome.scripting.insertCSS({ target, files: css });
    await chrome.scripting.executeScript({ target, files: js });
  }));
});
const warn = error => console.warn('KarmoLab names:', error.message);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[store.KEY]) return;
  const sites = value => JSON.stringify(value?.sites || {});
  if (sites(changes[store.KEY].oldValue) !== sites(changes[store.KEY].newValue)) void sync().catch(warn);
});
chrome.permissions.onRemoved.addListener(() => void sync().catch(warn));
void restoreOnStart('names', sync);

const popupOnly = {
  'names.get': async () => ({ ...await store.read(), trial: await store.readTrial(), subs: await store.subsCount(), granted: { youtube: await allowed(SITES.youtube[0]), arca: await allowed(SITES.arca[0]) } }),
  'names.sites': async message => ({ sites: await store.setSites(Object.fromEntries(Object.keys(SITES).filter(site => typeof message.sites?.[site] === 'boolean').map(site => [site, message.sites[site]]))) }),
  'names.trial': async message => { await ({ start: store.startTrial, stop: store.stopTrial, clear: store.clearTrial, noticed: () => store.answerTrial(message.value) })[message.op](); return {}; },
};
const shared = {
  'names.edit': message => store.edit(message),
  'names.press': async message => { await store.countPress(message.what); return {}; },
  'names.cards': async message => { await store.countCards(Array.isArray(message.items) ? message.items : []); return {}; },
  'names.subs': async message => { await store.rememberSubs(Array.isArray(message.ids) ? message.ids : []); return {}; },
};
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || typeof message?.type !== 'string' || !message.type.startsWith('names.')) return false;
  const popup = sender.url?.split('#')[0] === chrome.runtime.getURL('popup.html');
  const page = sender.frameId === 0 && Object.values(SITES).flat().some(match => sender.url?.startsWith(match.slice(0, -1)));
  const handler = (popup && popupOnly[message.type]) || ((popup || page) && shared[message.type]);
  if (!handler) return false;
  Promise.resolve().then(() => handler(message)).then(value => respond({ ok: true, ...value }), error => respond({ ok: false, error: error.message }));
  return true;
});
