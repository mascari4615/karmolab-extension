import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed, pickNew, toNotes } from '../features/gmail-core.mjs';
const now = Date.parse('2026-12-31T09:00:00Z'), minute = 60000;
const mail = (id, at = now) => ({ id, at, title: '제목', summary: '', from: '보낸이', link: `https://mail.google.com/mail/u/0?message_id=${id}` });
const entryXml = (id, at) => `<entry><title>제목 ${id}</title><summary>요약</summary><link href="http://mail.google.com/mail/u/0?message_id=${id}"/><issued>${new Date(at).toISOString()}</issued><id>${id}</id><author><name>보낸이</name></author></entry>`;
const feedXml = (email, mails) => `<feed version="0.3"><title>Gmail - Inbox for ${email}</title><fullcount>${mails.length}</fullcount>${mails.map(([id, at]) => entryXml(id, at)).join('')}</feed>`;

test('feed fields are read and decoded, and a sign-in page is not a feed', () => {
  const feed = parseFeed(`<?xml version="1.0"?><feed version="0.3" xmlns="http://purl.org/atom/ns#"><title>Gmail - Inbox for me@example.com</title><fullcount>2</fullcount>
<entry><title>A &amp; B &#54620;</title><summary>본문 &lt;b&gt;</summary><link rel="alternate" href="http://mail.google.com/mail/u/0?account_id=me@example.com&amp;message_id=abc" type="text/html"/><modified>2026-12-31T09:00:00Z</modified><issued>2026-12-31T09:00:00Z</issued><id>tag:1</id><author><name>철수</name><email>c@example.com</email></author></entry>
<entry><title></title><link href="http://mail.google.com/mail/u/0?message_id=def"/><issued>2026-12-31T08:00:00Z</issued><id>tag:2</id><author><email>d@example.com</email></author></entry></feed>`);
  assert.equal(feed.email, 'me@example.com'); assert.equal(feed.unread, 2);
  assert.deepEqual(feed.entries[0], { id: 'tag:1', title: 'A & B 한', summary: '본문 <b>', from: '철수', at: now, link: 'https://mail.google.com/mail/u/0?account_id=me@example.com&message_id=abc' });
  assert.equal(feed.entries[1].from, 'd@example.com');
  assert.equal(parseFeed('<html><title>Sign in</title></html>'), null);
});
test('the first look announces nothing, later mail is announced once', () => {
  const first = pickNew([mail('a')], undefined, now);
  assert.equal(first.fresh.length, 0);
  const second = pickNew([mail('b', now + minute), mail('a')], first.next, now);
  assert.deepEqual(second.fresh.map(entry => entry.id), ['b']);
  assert.equal(pickNew([mail('b', now + minute), mail('a')], second.next, now).fresh.length, 0);
});
test('an empty inbox still announces its first mail', () => {
  assert.equal(pickNew([mail('a', now + minute)], pickNew([], undefined, now).next, now).fresh.length, 1);
});
test('old unread mail moving up and mail marked unread again stay quiet', () => {
  const { next } = pickNew([mail('a')], undefined, now);
  assert.equal(pickNew([mail('old', now - 120 * minute)], next, now).fresh.length, 0);
  assert.equal(pickNew([mail('a')], pickNew([], next, now).next, now).fresh.length, 0);
});
test('a mail dated in the future does not silence the next ones, and a reply in a known conversation is new', () => {
  const { next } = pickNew([mail('ahead', now + 24 * 60 * minute)], pickNew([], undefined, now).next, now);
  assert.equal(pickNew([mail('b', now + minute)], next, now + minute).fresh.length, 1);
  assert.equal(pickNew([mail('ahead', now + 25 * 60 * minute)], next, now + minute).fresh.length, 1);
});
test('up to three notifications, then one; links outside Gmail fall back to the inbox', () => {
  const account = { index: 1, email: 'me@example.com' }, message = (key, value = '') => key + value;
  const mails = ['1', '2', '3', '4'].map(id => mail(id));
  assert.equal(toNotes(mails.slice(0, 3), account, message).length, 3);
  const [one, ...rest] = toNotes(mails, account, message);
  assert.equal(rest.length, 0); assert.equal(one.title, 'gmailManyNew4'); assert.equal(one.url, 'https://mail.google.com/mail/u/1/#inbox');
  assert.equal(toNotes([{ ...mails[0], link: 'https://evil.example/' }], account, message)[0].url, 'https://mail.google.com/mail/u/1/#inbox');
});

// The worker against a small fake browser.
const event = () => { const list = new Set(); return { addListener: fn => list.add(fn), fire: (...args) => [...list].map(fn => fn(...args)) }; };
let workers = 0;
async function worker(t, { granted = true, enabled = false, alarm = false } = {}) {
  const store = enabled ? { gmailAlert: { enabled: true } } : {}, made = [], opened = [];
  const state = { granted, alarm, feeds: {}, fetched: [], store, made, opened };
  const notifications = { onClicked: event(), create: async (id, options) => { made.push({ id, ...options }); }, clear: async () => {} };
  const chrome = {
    runtime: { id: 'self', getURL: file => 'chrome-extension://self/' + file, onMessage: event() },
    i18n: { getMessage: (key, value = '') => key + value },
    storage: { local: {
      get: async key => structuredClone(Object.fromEntries([key].flat().filter(name => name in store).map(name => [name, store[name]]))),
      set: async values => { Object.assign(store, structuredClone(values)); }, remove: async key => { delete store[key]; } } },
    permissions: { contains: async () => state.granted, remove: async () => { state.granted = false; return true; }, onAdded: event(), onRemoved: event() },
    alarms: { get: async () => state.alarm || undefined, create: async () => { state.created = (state.created || 0) + 1; state.alarm = true; }, clear: async () => { state.alarm = false; }, onAlarm: event() },
    tabs: { create: async ({ url }) => { opened.push(url); return { windowId: 1 }; } }, windows: { update: async () => {} },
    get notifications() { return state.granted ? notifications : undefined; },
  };
  const old = { chrome: globalThis.chrome, fetch: globalThis.fetch };
  t.after(() => Object.assign(globalThis, old));
  globalThis.chrome = chrome;
  globalThis.fetch = async (url, options) => {
    state.fetched.push([url, options.credentials]);
    if (state.hold) await new Promise((resolve, reject) => { options.signal.addEventListener('abort', () => reject(options.signal.reason)); state.hold.then(resolve); });
    const feed = state.feeds[/\/u\/(\d)\//.exec(url)[1]];
    if (feed instanceof Error) throw feed;
    return feed ? new Response(feed) : new Response('', { status: 401 });
  };
  await import('../features/gmail-background.mjs?worker=' + ++workers);
  await new Promise(resolve => setTimeout(resolve, 5));
  state.send = (message, url = 'chrome-extension://self/popup.html') => new Promise(resolve => {
    if (!chrome.runtime.onMessage.fire(message, { id: 'self', url }, resolve).includes(true)) resolve(undefined);
  });
  state.click = id => Promise.all(notifications.onClicked.fire(id));
  state.changed = (name, value) => chrome.permissions[name].fire(value);
  state.grant = async () => { state.granted = true; chrome.permissions.onAdded.fire({ permissions: ['notifications'] }); await new Promise(resolve => setTimeout(resolve, 20)); };
  return state;
}
test('off means no request to Gmail and no alarm', async t => {
  const w = await worker(t, { alarm: true });
  assert.equal((await w.send({ type: 'gmail-check' })).ok, true);
  assert.deepEqual(w.fetched, []); assert.equal(w.alarm, false);
});
test('turning on, a new mail, its click and turning off', async t => {
  const w = await worker(t);
  w.feeds[0] = feedXml('me@example.com', [['a', now]]);
  assert.equal((await w.send({ type: 'gmail-set', enabled: true })).ok, true);
  assert.equal(w.alarm, true); assert.equal(w.made.length, 0); assert.equal(w.fetched[0][1], 'include');
  w.feeds[0] = feedXml('me@example.com', [['b', now + minute], ['a', now]]);
  await w.send({ type: 'gmail-check' }); await w.send({ type: 'gmail-check' });
  assert.equal(w.made.length, 1); assert.equal(w.made[0].title, '보낸이');
  assert.ok(!JSON.stringify(w.store).includes('제목') && !JSON.stringify(w.store).includes('보낸이'), 'Mail content must not be stored');
  await w.click(w.made[0].id);
  assert.deepEqual(w.opened, ['https://mail.google.com/mail/u/0?message_id=b']);
  await w.click('gmail|x|https://evil.example/'); assert.equal(w.opened.length, 1);
  await w.send({ type: 'gmail-set', enabled: false });
  assert.deepEqual(w.store, { gmailAlert: { enabled: false } }); assert.equal(w.alarm, false); assert.equal(w.granted, false);
});
test('granting the permission turns it on even when the popup closed at the prompt', async t => {
  const w = await worker(t, { granted: false });
  w.feeds[0] = feedXml('me@example.com', []);
  await w.grant();
  assert.equal(w.store.gmailAlert.enabled, true); assert.equal(w.alarm, true); assert.equal(w.store.gmailAlertState.last.seen.length, 1);
});
test('every account is read once, and a repeated first account ends the list', async t => {
  const w = await worker(t, { enabled: true });
  w.feeds = { 0: feedXml('one@example.com', []), 1: feedXml('two@example.com', []), 2: feedXml('one@example.com', []) };
  await w.send({ type: 'gmail-check' });
  assert.deepEqual(w.store.gmailAlertState.last.seen.map(account => account.email), ['one@example.com', 'two@example.com']);
  w.feeds = { 1: feedXml('two@example.com', []) }; // the first account signed out
  await w.send({ type: 'gmail-check' });
  assert.deepEqual(w.store.gmailAlertState.last.seen.map(account => account.email), ['two@example.com']);
});
test('switching off mid-check stops the requests, and mail from the off time stays quiet after switching on', async t => {
  const w = await worker(t, { enabled: true });
  w.feeds[0] = feedXml('me@example.com', [['a', now]]); await w.send({ type: 'gmail-check' });
  let release; w.hold = new Promise(resolve => { release = resolve; });
  const before = w.fetched.length, slow = w.send({ type: 'gmail-check' });
  await new Promise(resolve => setTimeout(resolve, 5));
  await w.send({ type: 'gmail-set', enabled: false }); await slow;
  assert.equal(w.fetched.length, before + 1); assert.deepEqual(w.store, { gmailAlert: { enabled: false } });
  w.hold = null; release(); w.granted = true;
  w.feeds[0] = feedXml('me@example.com', [['b', now + minute], ['a', now]]);
  await w.send({ type: 'gmail-set', enabled: true });
  assert.equal(w.made.length, 0); assert.equal(w.store.gmailAlertState.last.seen.length, 1);
});
test('site access taken away and given back restarts the alarm', async t => {
  const w = await worker(t, { enabled: true });
  w.granted = false; w.changed('onRemoved', { origins: ['https://mail.google.com/*'] }); await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(w.alarm, false);
  w.granted = true; w.changed('onAdded', { origins: ['https://mail.google.com/*'] }); await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(w.alarm, true);
});
test('signed out and network failure are told apart and keep the baseline', async t => {
  const w = await worker(t, { enabled: true });
  w.feeds[0] = feedXml('me@example.com', [['a', now]]); await w.send({ type: 'gmail-check' });
  delete w.feeds[0]; await w.send({ type: 'gmail-check' });
  assert.equal(w.store.gmailAlertState.last.error, 'signedOut');
  t.mock.method(console, 'warn', () => {});
  w.feeds[0] = new TypeError('Failed to fetch'); await w.send({ type: 'gmail-check' });
  assert.equal(w.store.gmailAlertState.last.error, 'failed');
  w.feeds[0] = feedXml('me@example.com', [['b', now + minute], ['a', now]]); await w.send({ type: 'gmail-check' });
  assert.equal(w.made.length, 1);
});
test('a restarted worker keeps the running alarm, and web pages cannot command it', async t => {
  const w = await worker(t, { enabled: true, alarm: true });
  assert.equal(w.created, undefined);
  assert.equal(await w.send({ type: 'gmail-test' }, 'https://mail.google.com/'), undefined);
  assert.equal(w.made.length, 0);
});
