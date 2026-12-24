// The browser drops every registered content script when the extension updates. Saved settings are the source of truth:
// each feature lists the scripts its settings ask for, and this makes the real registrations match.
export const scriptId = (prefix, pattern) => prefix + Array.from(new TextEncoder().encode(pattern), byte => byte.toString(16).padStart(2, '0')).join('');
export const allowed = pattern => chrome.permissions.contains({ origins: [pattern] }).catch(() => false);
const files = script => JSON.stringify([script.js || [], script.css || []]);

export async function syncScripts(owns, want) {
  const have = (await chrome.scripting.getRegisteredContentScripts({})).filter(script => owns(script.id));
  const jobs = [];
  const stale = have.filter(script => !want.some(item => item.id === script.id)).map(script => script.id);
  if (stale.length) jobs.push(() => chrome.scripting.unregisterContentScripts({ ids: stale }));
  for (const item of want) {
    const old = have.find(script => script.id === item.id);
    if (!old) jobs.push(() => chrome.scripting.registerContentScripts([{ persistAcrossSessions: true, ...item }]));
    else if (files(old) !== files(item)) jobs.push(() => chrome.scripting.updateContentScripts([{ id: item.id, js: item.js, css: item.css || [] }]));
  }
  // One saved site the browser refuses must not keep the others from coming back.
  const failed = [];
  for (const job of jobs) try { await job(); } catch (error) { failed.push(error.message); }
  if (failed.length) throw new Error(failed.join('; '));
}

// Runs now, and again when the user gives a site permission back.
export function restoreOnStart(name, run) {
  const go = () => run().catch(error => console.warn(`KarmoLab ${name}:`, error.message));
  chrome.permissions.onAdded.addListener(() => void go());
  return go();
}
