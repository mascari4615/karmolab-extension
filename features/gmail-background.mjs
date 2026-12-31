// Gmail alerts: once a minute, read the unread inbox feed Gmail gives a signed-in browser and announce new mail.
// Read only, and only while the user turned it on and granted both permissions. Subjects, senders and text are shown in
// the notification and never stored; storage keeps account addresses, mail ids and times. Nothing leaves for a server.
import { ORIGIN, PERMISSIONS, inboxUrl, parseFeed, pickNew, toNotes } from './gmail-core.mjs';
const ALARM = 'gmail-alert', PREFIX = 'gmail|', MAX_ACCOUNTS = 5, TIMEOUT_MS = 20000;
// Replaced on every switch: aborts the running check, which then neither saves nor notifies.
let session = new AbortController();
const isOn = async () => Boolean((await chrome.storage.local.get('gmailAlert')).gmailAlert?.enabled) && await chrome.permissions.contains(PERMISSIONS);

// The address to open travels in the notification id: the worker may have restarted by the time it is clicked.
const notify = note => chrome.notifications.create(`${PREFIX}${crypto.randomUUID()}|${note.url}`, {
  type: 'basic', iconUrl: chrome.runtime.getURL('icons/icon-128.png'), title: note.title, message: note.message, contextMessage: note.context,
});

async function readAccount(index, signal) {
  const response = await fetch(`${ORIGIN}mail/u/${index}/feed/atom`, { credentials: 'include', cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error(`Gmail ${response.status}`);
  return parseFeed(await response.text());
}

async function check() {
  const { signal } = session;
  if (!await isOn()) return;
  const accounts = { ...(await chrome.storage.local.get('gmailAlertState')).gmailAlertState?.accounts };
  const seen = [], notes = [];
  let error = '', misses = 0;
  for (let index = 0; index < MAX_ACCOUNTS; index += 1) {
    let feed = null;
    try { feed = await readAccount(index, signal); }
    catch (reason) { if (!signal.aborted) { error = 'failed'; console.warn('KarmoLab Gmail alerts:', reason.message); } }
    if (signal.aborted) return;
    // One account can be signed out or blocked while the next one works; two misses in a row mean the end of the list.
    if (!feed) { if (++misses === 2) break; continue; }
    misses = 0;
    // Past the last account Gmail may answer with an earlier account's feed.
    if (seen.some(account => account.email === feed.email)) break;
    const { fresh, next } = pickNew(feed.entries, accounts[feed.email], Date.now());
    accounts[feed.email] = next;
    seen.push({ email: feed.email, unread: feed.unread });
    notes.push(...toNotes(fresh, { index, email: feed.email }, chrome.i18n.getMessage));
  }
  if (!seen.length && !error) error = 'signedOut';
  if (!await isOn() || signal.aborted) return;
  // Baseline first: if a notification fails, the same mail must not come back every minute.
  await chrome.storage.local.set({ gmailAlertState: { accounts, last: { at: Date.now(), seen, error } } });
  for (const note of notes) {
    if (signal.aborted) return;
    await notify(note).catch(reason => console.warn('KarmoLab Gmail alerts:', reason.message));
  }
}
let running = null;
function tick() {
  if (running?.session === session) return running.done;
  const mine = { session };
  running = mine;
  mine.done = check().finally(() => { if (running === mine) running = null; });
  return mine.done;
}
const tickQuietly = () => tick().catch(error => console.warn('KarmoLab Gmail alerts:', error.message));

// Creating an alarm that exists restarts its minute, and the worker starts more often than that.
async function syncAlarm() {
  if (!await isOn()) await chrome.alarms.clear(ALARM);
  else if (!await chrome.alarms.get(ALARM)) await chrome.alarms.create(ALARM, { periodInMinutes: 1 });
}

let setting = Promise.resolve();
const queue = work => setting = setting.catch(() => {}).then(work);
const keepAlarm = () => queue(syncAlarm).catch(error => console.warn('KarmoLab Gmail alerts:', error.message));
function setEnabled(enabled) {
  return queue(async () => {
    if (enabled && await isOn() && await chrome.alarms.get(ALARM)) return;
    session.abort(); session = new AbortController();
    // Either way start over: mail that came while this was off is not announced later.
    await chrome.storage.local.remove('gmailAlertState');
    await chrome.storage.local.set({ gmailAlert: { enabled } });
    if (!enabled) await chrome.permissions.remove({ permissions: PERMISSIONS.permissions }).catch(() => {}); // off either way
    await syncAlarm();
  });
}

// chrome.notifications exists only once its optional permission is granted, possibly after this worker started.
// Adding the same function again is harmless, so this runs after every grant.
async function openMail(id) {
  if (!id.startsWith(PREFIX)) return;
  const url = id.slice(id.indexOf('|', PREFIX.length) + 1);
  if (!url.startsWith(ORIGIN)) return;
  try {
    const tab = await chrome.tabs.create({ url });
    await chrome.windows.update(tab.windowId, { focused: true });
  } catch { await chrome.windows.create({ url }); } // no window open
  void chrome.notifications?.clear(id);
}
const listenForClicks = () => chrome.notifications?.onClicked.addListener(openMail);
listenForClicks();

chrome.alarms.onAlarm.addListener(alarm => { if (alarm.name === ALARM) void tickQuietly(); });
// The permission prompt can close the popup before it reports back. Only this feature asks for notifications, so
// granting them is the switch itself.
chrome.permissions.onAdded.addListener(added => {
  if (!added.permissions?.includes('notifications')) { void keepAlarm(); return; }
  listenForClicks();
  void setEnabled(true).then(tickQuietly, error => console.warn('KarmoLab Gmail alerts:', error.message));
});
chrome.permissions.onRemoved.addListener(() => void keepAlarm());
void keepAlarm();

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || sender.url?.split('#')[0] !== chrome.runtime.getURL('popup.html')) return;
  const work = {
    'gmail-set': async () => { await setEnabled(message.enabled === true); if (message.enabled) await tick(); },
    'gmail-check': tick,
    'gmail-test': () => notify({ url: inboxUrl(0), title: chrome.i18n.getMessage('gmailTest'), message: chrome.i18n.getMessage('gmailTestBody'), context: '' }),
  }[message?.type];
  if (!work) return;
  Promise.resolve().then(work).then(() => respond({ ok: true }), error => respond({ ok: false, error: error.message }));
  return true;
});
