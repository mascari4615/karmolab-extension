// Gmail alerts, the part without browser calls: read the inbox feed and decide which mails are new.
export const ORIGIN = 'https://mail.google.com/';
export const PERMISSIONS = { permissions: ['notifications'], origins: [ORIGIN + '*'] };
const KEEP_IDS = 100, MAX_SEPARATE = 3;
// Mail can arrive late or slightly out of order. Anything older than this is an old unread mail that moved up into the
// 20 the feed holds, because the ones above it were read.
const LATE_MS = 60 * 60 * 1000;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function decode(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, name) => {
    if (name[0] !== '#') return ENTITIES[name] ?? all;
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
}
function tag(xml, name) {
  const match = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml);
  return match ? decode(match[1]).trim() : '';
}

// A service worker has no DOMParser, so only the needed fields are picked out. null when this is not a feed.
export function parseFeed(xml) {
  if (!/<feed[\s>]/.test(xml)) return null;
  const head = xml.split('<entry>')[0];
  const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, body]) => {
    const author = /<author>([\s\S]*?)<\/author>/.exec(body)?.[1] || '';
    return {
      id: tag(body, 'id'),
      title: tag(body, 'title'),
      summary: tag(body, 'summary'),
      from: tag(author, 'name') || tag(author, 'email'),
      at: Date.parse(tag(body, 'modified') || tag(body, 'issued')) || 0,
      link: decode(/<link\b[^>]*\bhref="([^"]*)"/.exec(body)?.[1] || '').replace(/^http:/, 'https:'),
    };
  }).filter(entry => entry.id);
  return { email: /[^\s<>]+@[^\s<>]+/.exec(tag(head, 'title'))?.[0] || '', unread: Number(tag(head, 'fullcount')) || 0, entries };
}

// The time is part of the key, so a reply in a known conversation counts as new.
const key = entry => `${entry.id}@${entry.at}`;
// New mails and the next baseline. Without a baseline (first look at an account) nothing already there is announced.
export function pickNew(entries, previous, now) {
  const seen = new Set(previous?.ids);
  const fresh = previous ? entries.filter(entry => !seen.has(key(entry)) && entry.at >= previous.mark - LATE_MS) : [];
  // A sender's clock can be ahead; a mark in the future would silence everything after it.
  const newest = Math.min(now, Math.max(0, ...entries.map(entry => entry.at)));
  return { fresh, next: { ids: [...new Set([...entries.map(key), ...seen])].slice(0, KEEP_IDS), mark: previous ? Math.max(previous.mark, newest) : newest || now } };
}

export const inboxUrl = index => `${ORIGIN}mail/u/${index}/#inbox`;

// Up to three mails get their own notification, more become one.
export function toNotes(fresh, { index, email }, message) {
  const title = entry => entry.title || message('gmailNoSubject');
  if (fresh.length > MAX_SEPARATE) {
    return [{ url: inboxUrl(index), title: message('gmailManyNew', String(fresh.length)), message: fresh.slice(0, 4).map(entry => `${entry.from}: ${title(entry)}`).join('\n'), context: email }];
  }
  return fresh.map(entry => ({
    url: entry.link.startsWith(ORIGIN) ? entry.link : inboxUrl(index),
    title: entry.from || email,
    message: [title(entry), entry.summary].filter(Boolean).join('\n'),
    context: email,
  }));
}
