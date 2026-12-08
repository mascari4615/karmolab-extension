// Night screen settings shared by the page script, popup and background. Pure functions only.
(() => {
  const defaults = { enabled: false, dim: 25, warm: 30, scope: 'sites', sites: [], offSites: [], schedule: false, start: '22:00', end: '07:00', darkFactor: 50 };
  const clamp = (value, low, high, fallback) => Number.isFinite(+value) ? Math.min(high, Math.max(low, +value)) : fallback;
  const time = value => /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : null;
  function normalize(raw = {}) {
    const list = value => Array.isArray(value) ? value.filter(item => typeof item === 'string') : [];
    return {
      enabled: raw.enabled === true,
      dim: clamp(raw.dim, 0, 80, defaults.dim),
      warm: clamp(raw.warm, 0, 100, defaults.warm),
      scope: raw.scope === 'all' ? 'all' : 'sites',
      sites: list(raw.sites), offSites: list(raw.offSites),
      schedule: raw.schedule === true,
      start: time(raw.start) || defaults.start, end: time(raw.end) || defaults.end,
      darkFactor: clamp(raw.darkFactor, 0, 100, defaults.darkFactor),
    };
  }
  // A window that crosses midnight (22:00 to 07:00) is on when now is after start or before end.
  function inWindow(start, end, date = new Date()) {
    const minutes = value => { const [h, m] = value.split(':').map(Number); return h * 60 + m; };
    const now = date.getHours() * 60 + date.getMinutes(), a = minutes(start), b = minutes(end);
    if (a === b) return true;
    return a < b ? now >= a && now < b : now >= a || now < b;
  }
  function activeFor(settings, pattern, date) {
    if (!settings.enabled || settings.offSites.includes(pattern)) return false;
    if (settings.scope !== 'all' && !settings.sites.includes(pattern)) return false;
    return !settings.schedule || inWindow(settings.start, settings.end, date);
  }
  // Multiply colour: dim scales all channels, warmth cuts green a little and blue more (strong = G .77, B .54).
  function overlayColor(settings, onDarkPage) {
    const dim = settings.dim / 100 * (onDarkPage ? settings.darkFactor / 100 : 1), warm = settings.warm / 100, keep = 1 - dim;
    return [keep, keep * (1 - .23 * warm), keep * (1 - .46 * warm)].map(value => Math.round(Math.max(0, value) * 255));
  }
  // Scripts exist only while the night screen is on: one per chosen site, or one for every site when that permission was granted.
  const ALL = ['https://*/*', 'http://*/*'];
  const scriptId = pattern => 'night-' + Array.from(new TextEncoder().encode(pattern), byte => byte.toString(16).padStart(2, '0')).join('');
  async function desiredScripts(settings, contains) {
    if (!settings.enabled) return [];
    if (settings.scope === 'all') return await contains(ALL) ? [{ id: 'night-all', matches: ALL }] : [];
    const granted = await Promise.all(settings.sites.map(async pattern => await contains([pattern]) ? pattern : null));
    return granted.filter(Boolean).map(pattern => ({ id: scriptId(pattern), matches: [pattern] }));
  }
  // Only these keys change which scripts exist; strength, warmth and times reach open pages through storage events alone.
  const registrationKey = settings => JSON.stringify([settings.enabled, settings.scope, settings.sites]);
  globalThis.KarmoNightCore = { defaults, normalize, inWindow, activeFor, overlayColor, desiredScripts, registrationKey, scriptId, ALL };
})();
