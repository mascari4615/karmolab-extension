// Night screen: dims and warms the whole page, iframes and fullscreen video included, with a multiply
// layer in the top layer (popover). The layer takes no input. Settings live in nightSettings.
(() => {
  if (globalThis.karmoNight) { globalThis.karmoNight.refresh(); return; }
  const core = globalThis.KarmoNightCore, pattern = `${location.protocol}//${location.hostname}/*`;
  let settings = core.normalize(), layer = null, timer = 0, shown = false, hideTimer = 0, first = true;
  function build() {
    layer = document.createElement('div');
    layer.dataset.klNight = '1';
    layer.setAttribute('popover', 'manual');
    layer.style.cssText = 'position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;border:0!important;'
      + 'pointer-events:none!important;mix-blend-mode:multiply!important;z-index:2147483647!important;display:block!important;overflow:hidden!important;opacity:0';
  }
  // Anything shown later in the top layer (fullscreen, a modal dialog, another popover) sits above us; showing again puts us back on top.
  function raise() {
    if (!layer?.isConnected) return;
    try { if (layer.matches(':popover-open')) layer.hidePopover(); layer.showPopover(); } catch { /* page removed it mid-call */ }
  }
  function render() {
    const active = core.activeFor(settings, pattern), color = core.overlayColor(settings, document.documentElement.hasAttribute('data-kl-dark'));
    clearTimeout(hideTimer);
    if (!active) {
      shown = false;
      if (!layer?.isConnected) return;
      layer.style.opacity = '0';
      // after the fade the layer leaves the top layer and the document, so the page is as it was
      hideTimer = setTimeout(() => { if (!shown && layer) { try { layer.hidePopover(); } catch { /* not open */ } layer.remove(); } }, 600);
      return;
    }
    shown = true;
    if (!layer) build();
    if (!layer.isConnected) document.documentElement.append(layer);
    if (!layer.matches(':popover-open')) raise();
    layer.style.setProperty('background-color', `rgb(${color.join(',')})`, 'important');
    if (first) { layer.style.opacity = '1'; layer.style.transition = 'opacity .5s,background-color .5s'; first = false; return; } // page load: no fade, no bright moment
    requestAnimationFrame(() => { if (shown) layer.style.opacity = '1'; });
  }
  async function refresh() {
    try { settings = core.normalize((await chrome.storage.local.get('nightSettings')).nightSettings); }
    catch { settings = core.normalize(); }
    render();
    clearInterval(timer);
    // the schedule edge is checked once a minute; nothing runs when no schedule is set
    if (settings.enabled && settings.schedule) timer = setInterval(render, 60000);
  }
  chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes.nightSettings) void refresh(); });
  document.addEventListener('fullscreenchange', () => { if (shown) raise(); });
  document.addEventListener('toggle', event => { if (shown && event.target !== layer && event.newState === 'open') raise(); }, true);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && settings.schedule) render(); });
  // Page dark mode toggles data-kl-dark (the layer goes to the dark-site strength); a modal dialog sets open.
  new MutationObserver(records => {
    if (!settings.enabled) return;
    if (records.some(record => record.attributeName === 'data-kl-dark')) render();
    else if (shown && records.some(record => record.target.tagName === 'DIALOG' && record.target.open)) raise();
  }).observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['data-kl-dark', 'open'] });
  globalThis.karmoNight = { refresh, state: () => ({ shown, settings }) };
  void refresh();
})();
