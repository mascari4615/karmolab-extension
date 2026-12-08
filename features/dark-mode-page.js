(() => {
  if (globalThis.karmoDarkMode) { globalThis.karmoDarkMode.refresh(); return; }
  const pattern = `${location.protocol}//${location.hostname}/*`;
  let revision = 0, early = null;
  // Before the engine can read the page, paint the canvas dark so a white page does not flash first.
  // It is removed in the same task that enables the engine, so the native-dark check sees the real page.
  function dropEarly() { early?.remove(); early = null; }
  async function refresh() {
    const current = ++revision;
    try {
      const { darkModeSites = [], darkPageOptions = {} } = await chrome.storage.local.get(['darkModeSites', 'darkPageOptions']);
      if (current !== revision) return;
      const on = darkModeSites.includes(pattern);
      if (document.readyState === 'loading') {
        if (on && darkPageOptions.early !== false && !early) {
          early = document.createElement('style'); early.dataset.klDarkStyle = 'true';
          early.textContent = 'html{background:#191b20!important;color-scheme:dark}body{background:#191b20!important}';
          document.documentElement.append(early);
        }
        return;
      }
      KarmoDarkEngine.configure(darkPageOptions);
      dropEarly();
      if (on) KarmoDarkEngine.enable();
      else KarmoDarkEngine.disable();
    } catch { dropEarly(); KarmoDarkEngine.disable(); }
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.darkModeSites || changes.darkPageOptions)) void refresh();
  });
  globalThis.karmoDarkMode = { refresh };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh, { once: true });
  void refresh();
})();
