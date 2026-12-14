// Video dark mode controls inside the Chzzk (pzp) player, so the popup is not needed while watching.
// The button sits with the player's own buttons and follows the player across page changes and fullscreen.
// It only calls karmoDarkVideo; drawing and saving stay in dark-mode-video.js.
(() => {
  if (globalThis.karmoDarkVideoButton || !globalThis.karmoDarkVideo) return;
  globalThis.karmoDarkVideoButton = true;
  const NS = 'http://www.w3.org/2000/svg', msg = key => chrome.i18n.getMessage(key);
  let button = null, menu = null, observer = null;

  // player hotkeys and click-to-pause must not see input meant for these controls
  const isolate = element => {
    for (const type of ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup']) element.addEventListener(type, event => event.stopPropagation());
    for (const type of ['keydown', 'keyup']) element.addEventListener(type, event => { if (event.key !== 'Tab') event.stopPropagation(); });
  };
  function close() {
    menu?.remove(); menu = null;
    button?.querySelector('.pzp-button__tooltip')?.style.removeProperty('display');
    button?.setAttribute('aria-expanded', 'false');
  }
  function mark(level) {
    for (const entry of menu.querySelectorAll('[data-level]')) {
      const chosen = +entry.dataset.level === level;
      entry.setAttribute('aria-checked', String(chosen)); entry.style.boxShadow = chosen ? 'inset 3px 0 0 #7aa2ff' : ''; entry.style.fontWeight = chosen ? '700' : '400';
    }
  }
  function item(label, run, keep) {
    const entry = document.createElement('button');
    entry.type = 'button'; entry.textContent = label; entry.setAttribute('role', 'menuitem');
    entry.style.cssText = 'display:block;width:100%;padding:9px 14px;border:0;background:transparent;color:#fff;font:13px/1.4 "Malgun Gothic",system-ui,sans-serif;text-align:left;white-space:nowrap;cursor:pointer';
    for (const [type, color] of [['mouseenter', 'rgba(255,255,255,.14)'], ['focus', 'rgba(255,255,255,.14)'], ['mouseleave', 'transparent'], ['blur', 'transparent']]) entry.addEventListener(type, () => { entry.style.background = color; });
    entry.addEventListener('click', () => { if (!keep) close(); run(); });
    return entry;
  }
  function open() {
    const api = globalThis.karmoDarkVideo, state = api.state();
    menu = document.createElement('div');
    menu.setAttribute('role', 'menu'); menu.dataset.klDarkMenu = '1';
    menu.style.cssText = 'position:fixed;z-index:2147483647;min-width:170px;padding:6px 0;border-radius:8px;background:rgba(20,21,23,.94)';
    menu.append(item(msg(state.on ? 'darkVideoDisable' : 'darkVideoEnable'), () => api.set(!state.on, true)));
    if (state.on) for (let level = 0; level <= 3; level++) {
      // the menu stays open so the levels can be compared on the picture
      const entry = item(msg('darkGlare') + ': ' + msg('darkGlare' + level), () => { void api.setOption('glare', level); mark(level); }, true);
      entry.setAttribute('role', 'menuitemradio'); entry.dataset.level = level;
      menu.append(entry);
    }
    if (state.on) { mark(state.options.glare); menu.append(item(msg('darkVideoGuard'), () => api.pickGuard())); }
    if (state.guarded) menu.append(item(msg('darkVideoGuardClear'), () => api.clearGuard()));
    isolate(menu);
    menu.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); close(); button.focus(); return; }
      if (event.key === 'Tab') { close(); button.focus(); return; }
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const entries = [...menu.children];
      entries[(entries.indexOf(document.activeElement) + step + entries.length) % entries.length].focus();
    });
    (document.fullscreenElement || document.documentElement).append(menu);
    const at = button.getBoundingClientRect(), size = menu.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(at.right - size.width, innerWidth - size.width - 8)) + 'px';
    menu.style.top = Math.max(8, at.top - size.height - 8) + 'px';
    button.setAttribute('aria-expanded', 'true');
    button.querySelector('.pzp-button__tooltip').style.display = 'none';
    menu.firstElementChild.focus({ preventScroll: true });
  }
  function create() {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'pzp-button pzp-pc-ui-button pzp-pc__setting-button';
    element.dataset.klDarkButton = '1';
    element.setAttribute('aria-label', msg('darkVideoOptions'));
    element.setAttribute('aria-haspopup', 'menu'); element.setAttribute('aria-expanded', 'false');
    const tip = document.createElement('span');
    tip.className = 'pzp-button__tooltip pzp-button__tooltip--top'; tip.textContent = msg('darkVideoOptions');
    const icon = document.createElement('span'); icon.className = 'pzp-ui-icon';
    const svg = document.createElementNS(NS, 'svg');
    for (const [name, value] of [['width', '36'], ['height', '36'], ['viewBox', '0 0 36 36'], ['aria-hidden', 'true'], ['class', 'pzp-ui-icon__svg']]) svg.setAttribute(name, value);
    const ring = document.createElementNS(NS, 'circle');
    for (const [name, value] of [['cx', '18'], ['cy', '18'], ['r', '8'], ['fill', 'none'], ['stroke', '#fff'], ['stroke-width', '2']]) ring.setAttribute(name, value);
    const half = document.createElementNS(NS, 'path');
    half.setAttribute('d', 'M18 10a8 8 0 0 1 0 16z'); half.setAttribute('fill', '#fff');
    svg.append(ring, half); icon.append(svg); element.append(tip, icon);
    isolate(element);
    element.addEventListener('click', () => { if (menu) close(); else open(); });
    return element;
  }
  function mount() {
    // after an extension reload this copy is orphaned: leave the page to the new one
    if (!chrome.runtime?.id) { observer?.disconnect(); close(); button?.remove(); return; }
    const bar = document.querySelector('.pzp-pc__bottom-buttons-right');
    if (!bar || button?.parentElement === bar) return;
    close();
    button ||= create();
    for (const stale of bar.querySelectorAll('[data-kl-dark-button]')) if (stale !== button) stale.remove();
    bar.insertBefore(button, bar.querySelector('.pzp-pc__setting-button.pzp-setting-button'));
  }
  let queued = false;
  observer = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    setTimeout(() => { queued = false; mount(); }, 300);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('pointerdown', event => { if (menu && !menu.contains(event.target) && !button.contains(event.target)) close(); }, true);
  document.addEventListener('fullscreenchange', close);
  addEventListener('scroll', close, { passive: true });
  mount();
})();
