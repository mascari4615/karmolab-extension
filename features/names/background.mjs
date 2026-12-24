// Names list worker: keeps the page script registered for the sites that are on, and answers the popup and the pages.
import * as store from './store.mjs';
export const SITES = { youtube: ['https://www.youtube.com/*'], arca: ['https://arca.live/*'] };
const js = ['features/names/core.js', 'features/names/table.js', 'features/names/page.js'], css = ['features/names/page.css'];
const allowed = pattern => chrome.permissions.contains({ origins: [pattern] }).catch(() => false);
const scripts = async () => {
  const { sites } = await store.read(), on = Object.keys(SITES).filter(site => sites[site]);
  const granted = await Promise.all(on.map(site => allowed(SITES[site][0])));
  return on.filter((_, i) => granted[i]).map(site => ({ id: 'names-' + site, matches: SITES[site], js, css, runAt: 'document_start' }));
};
let syncing = Promise.resolve();
const sync = () => syncing = syncing.catch(() => {}).then(async () => {
  const want = await scripts(), have = (await chrome.scripting.getRegisteredContentScripts()).filter(script => script.id.startsWith('names-'));
  // Off, not permitted any more, or registered with the files of an older version.
  const files = script => JSON.stringify([script.js, script.css || []]), stale = have.filter(script => !want.some(item => item.id === script.id && files(item) === files(script))).map(script => script.id);
  if (stale.length) await chrome.scripting.unregisterContentScripts({ ids: stale });
  const add = want.filter(item => stale.includes(item.id) || !have.some(script => script.id === item.id));
  if (add.length) await chrome.scripting.registerContentScripts(add.map(item => ({ ...item, persistAcrossSessions: true })));
  void openTabs(want).catch(() => {}); // not waited for: a sleeping tab answers only when it wakes
});
// Pages that are already open get the script too, so nothing needs a reload.
async function openTabs(want) {
  const tabs = want.length ? await chrome.tabs.query({ url: want.flatMap(script => script.matches) }) : [];
  await Promise.allSettled(tabs.filter(tab => !tab.discarded).map(async tab => {
    const target = { tabId: tab.id }, [state] = await chrome.scripting.executeScript({ target, func: () => Boolean(globalThis.karmoNamesPage) });
    if (state.result) return;
    await chrome.scripting.insertCSS({ target, files: css });
    await chrome.scripting.executeScript({ target, files: js });
  }));
}
const warn = error => console.warn('KarmoLab names:', error.message);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[store.KEY]) return;
  const sites = value => JSON.stringify(value?.sites || {});
  if (sites(changes[store.KEY].oldValue) !== sites(changes[store.KEY].newValue)) void sync().catch(warn);
});
chrome.permissions.onRemoved.addListener(() => void sync().catch(warn));
// The popup closes when the browser asks for permission, so what it was turning on waits here.
const WANTED = 'karmolabNamesWanted';
chrome.permissions.onAdded.addListener(() => void (async () => {
  const wanted = (await chrome.storage.session.get(WANTED))[WANTED];
  if (wanted && SITES[wanted.site] && Date.now() - wanted.at < 3e5 && await allowed(SITES[wanted.site][0])) { await chrome.storage.session.remove(WANTED); await store.setSites({ [wanted.site]: true }); }
  await sync();
})().catch(warn));
void store.tidyTrial().catch(warn);
void sync().catch(warn); // also brings the registrations back after an extension update

const popupOnly = {
  'names.get': async () => (await store.tidyTrial(), { ...await store.read(), trial: await store.readTrial(), subs: await store.subsCount(), granted: { youtube: await allowed(SITES.youtube[0]), arca: await allowed(SITES.arca[0]) } }),
  'names.sites': async message => ({ sites: await store.setSites(Object.fromEntries(Object.keys(SITES).filter(site => typeof message.sites?.[site] === 'boolean').map(site => [site, message.sites[site]]))) }),
  'names.want': async message => { if (SITES[message.site]) await chrome.storage.session.set({ [WANTED]: { site: message.site, at: Date.now() } }); return {}; },
  'names.trial': async message => { await ({ start: store.startTrial, stop: store.stopTrial, clear: store.clearTrial, noticed: () => store.answerTrial(message.value) })[message.op](); return {}; },
};
const shared = {
  'names.edit': message => store.edit(message),
  'names.excuse': async message => { await store.excuse(message.mark); return {}; },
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
