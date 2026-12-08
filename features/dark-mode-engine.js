(() => {
  if (globalThis.KarmoDarkEngine) return;
  const attribute = 'data-kl-dark-paint';
  const excluded = 'head,script,style,link,meta,noscript,img,picture,video,audio,canvas,iframe,svg,[data-kl-dark-ignore],[data-kl-night]';
  function rgb(value) {
    const match = /^rgba?\(([^)]+)\)$/.exec(value);
    if (!match) return null;
    const parts = match[1].split(/[,\s/]+/).filter(Boolean).map(Number);
    if (parts.length < 3 || parts.some(value => !Number.isFinite(value))) return null;
    return [...parts.slice(0, 3), parts[3] ?? 1];
  }
  function hsl([r, g, b]) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min, light = (max + min) / 2;
    let hue = 0;
    if (delta) {
      if (max === r) hue = ((g - b) / delta + 6) % 6;
      else if (max === g) hue = (b - r) / delta + 2;
      else hue = (r - g) / delta + 4;
    }
    return [hue * 60, delta ? delta / (1 - Math.abs(2 * light - 1)) : 0, light];
  }
  function luminance(color) {
    const linear = color.slice(0, 3).map(value => { value /= 255; return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4; });
    return linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722;
  }
  function mapColor(value, role) {
    const color = rgb(value);
    if (!color || color[3] < .02) return null;
    const [hue, saturation, light] = hsl(color), y = luminance(color);
    let target, sat;
    if (role === 'background') {
      if (y < .16 && light < .5) return null;
      target = .105 + (1 - light) * .17;
      sat = Math.min(saturation * .6, .35);
    } else if (role === 'border') {
      target = .26; sat = Math.min(saturation * .4, .3);
    } else {
      if (y >= .6) return null;
      target = saturation > .2 ? .74 : .88 - light * .12;
      sat = Math.min(saturation, .8);
    }
    return `hsla(${Math.round(hue)},${(sat * 100).toFixed(1)}%,${(target * 100).toFixed(1)}%,${color[3]})`;
  }
  let enabled = false, nativeTheme = false, observer, sheet, frame = 0, resizeTimer;
  let previousRoot, lastDuration = 0, lastCount = 0;
  const touched = new Map(), rules = new Map(), pending = new Set();
  const base = 'html[data-kl-dark]{color-scheme:dark!important;background:#191b20!important;color:#e0e0e0!important}html[data-kl-dark] ::selection{background:#42628c!important;color:#fff!important}';
  function nativeDark() {
    const ownSheet = sheet?.sheet;
    if (ownSheet) ownSheet.disabled = true;
    try {
      const body = getComputedStyle(document.body || document.documentElement), root = getComputedStyle(document.documentElement);
      const background = [rgb(body.backgroundColor), rgb(root.backgroundColor)].find(value => value && value[3] > .9);
      const text = rgb(body.color);
      return Boolean(background && text && luminance(background) < .12 && luminance(text) > .45);
    } finally { if (ownSheet) ownSheet.disabled = false; }
  }
  function restoreRoot() {
    if (!['native', 'site'].includes(document.documentElement.getAttribute('data-kl-dark'))) return;
    if (previousRoot === null) document.documentElement.removeAttribute('data-kl-dark'); else document.documentElement.setAttribute('data-kl-dark', previousRoot);
  }
  function restore(element, record) {
    if (element.getAttribute(attribute) !== record.assigned) return;
    if (record.previous === null) element.removeAttribute(attribute);
    else element.setAttribute(attribute, record.previous);
  }
  // Options: iframe and image brightness in percent (100 = untouched), background-image darkening in percent, shadow DOM on or off.
  const optionDefaults = { iframe: 80, image: 85, background: 25, shadow: true };
  let options = { ...optionDefaults };
  const pct = (value, low, high, fallback) => Number.isFinite(+value) ? Math.min(high, Math.max(low, +value)) : fallback;
  function configure(next = {}) {
    const previous = JSON.stringify(options);
    options = { iframe: pct(next.iframe, 40, 100, optionDefaults.iframe), image: pct(next.image, 40, 100, optionDefaults.image), background: pct(next.background, 0, 70, optionDefaults.background), shadow: next.shadow !== false };
    if (!enabled || previous === JSON.stringify(options)) return;
    if (!options.shadow) { for (const style of shadows.values()) style.remove(); shadows.clear(); }
    if (options.image >= 100) clearImages();
    seen = new WeakMap(); rules.clear(); schedule(document.body);
  }
  // Iframes (ads, widgets) keep their own white page; video players are left alone.
  function extraCss() {
    let css = '';
    if (options.iframe < 100) css += `iframe:not([src*="/embed"]):not([src*="player"]):not([src*="chzzk"]):not([src*="twitch"]):not([data-kl-dark-ignore]){filter:brightness(${options.iframe / 100})!important}`;
    if (options.image < 100) css += `img[data-kl-dark-img="light"]{filter:brightness(${options.image / 100})!important}img[data-kl-dark-img="big"]{filter:brightness(${((100 + options.image) / 200).toFixed(3)})!important}`;
    return css;
  }
  // Split a computed list at top-level commas (commas inside rgb() or url() stay).
  function layers(value) {
    const out = []; let depth = 0, start = 0;
    for (let i = 0; i < value.length; i++) {
      const c = value[i];
      if (c === '(') depth++; else if (c === ')') depth--; else if (c === ',' && !depth) { out.push(value.slice(start, i).trim()); start = i + 1; }
    }
    out.push(value.slice(start).trim());
    return out;
  }
  // A large url() background gets a dark layer on top; the other per-layer lists grow by one so each image keeps its own size and position.
  function shade(style, image, area) {
    if (!options.background || !image.includes('url(') || area < 160 * 120) return '';
    if (style.getPropertyValue('background-clip').includes('text')) return ''; // the image is the text fill
    const count = layers(image).length, a = (options.background / 100).toFixed(2);
    const grow = (property, first) => { const list = layers(style.getPropertyValue(property)); return [first, ...Array.from({ length: count }, (_, i) => list[i % list.length])].join(', '); };
    return [`background-image:linear-gradient(rgba(0,0,0,${a}),rgba(0,0,0,${a})), ${image}!important`, `background-size:${grow('background-size', 'auto')}!important`, `background-position:${grow('background-position', '0% 0%')}!important`,
      `background-repeat:${grow('background-repeat', 'repeat')}!important`, `background-attachment:${grow('background-attachment', 'scroll')}!important`, `background-origin:${grow('background-origin', 'border-box')}!important`, `background-clip:${grow('background-clip', 'border-box')}!important`, `background-blend-mode:${grow('background-blend-mode', 'normal')}!important`].join(';');
  }
  function paint(style, area = 0) {
    const declarations = [];
    for (const [property, role] of [['color', 'text'], ['background-color', 'background'], ['border-top-color', 'border'], ['border-right-color', 'border'], ['border-bottom-color', 'border'], ['border-left-color', 'border'], ['outline-color', 'border']]) {
      // Invisible borders need no override; retain native geometry.
      if (property.startsWith('border-') && style.getPropertyValue(property.replace('-color', '-style')) === 'none') continue;
      if (property === 'outline-color' && style.outlineStyle === 'none') continue;
      const color = mapColor(style.getPropertyValue(property), role);
      if (color) declarations.push(`${property}:${color}!important`);
    }
    const image = style.backgroundImage;
    if (image.includes('gradient(') && !image.includes('url(')) {
      const mapped = image.replace(/rgba?\([^)]+\)/g, value => mapColor(value, 'background') || value);
      if (mapped !== image) declarations.push(`background-image:${mapped}!important`);
    } else if (area) {
      const shaded = shade(style, image, area);
      if (shaded) declarations.push(shaded);
    }
    return declarations.join(';');
  }
  // Shadow roots (open, and closed ones the extension may read) get a copy of the sheet; the document sheet does not reach inside.
  const shadows = new Map();
  const shadowOf = element => {
    if (element.shadowRoot || !element.localName.includes('-')) return element.shadowRoot;
    try { return chrome.dom?.openOrClosedShadowRoot?.(element) || null; } catch { return null; }
  };
  function adoptShadow(root) {
    if (shadows.has(root)) return;
    const style = document.createElement('style'); style.dataset.klDarkStyle = 'true'; style.textContent = sheet?.textContent || '';
    root.append(style); shadows.set(root, style);
    observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open'] });
  }
  function collect(root) {
    if (root.nodeType !== 1 && root.nodeType !== 11) return [];
    const all = [...(root.nodeType === 1 ? [root] : []), ...root.querySelectorAll('*')].filter(element => element.namespaceURI === 'http://www.w3.org/1999/xhtml' && !element.closest(excluded));
    if (!options.shadow) return all;
    const inner = [];
    for (const element of all) { const shadow = shadowOf(element); if (shadow) { adoptShadow(shadow); classifyAll(shadow); inner.push(...collect(shadow)); } }
    return inner.length ? all.concat(inner) : all;
  }
  // Images: a 32x32 sample says whether a picture is mostly light. Cross-origin pictures cannot be read, so large ones get a milder dim.
  let probe = null, seen = new WeakMap();
  function classify(img) {
    if (seen.get(img) === img.currentSrc || options.image >= 100 || !img.complete || !img.naturalWidth) return;
    const area = img.width * img.height;
    if (area < 24 * 24) return;
    seen.set(img, img.currentSrc);
    img.removeAttribute('data-kl-dark-img');
    let verdict = '';
    try {
      if (!probe) { probe = document.createElement('canvas'); probe.width = probe.height = 32; }
      const context = probe.getContext('2d', { willReadFrequently: true });
      context.clearRect(0, 0, 32, 32); context.drawImage(img, 0, 0, 32, 32);
      const data = context.getImageData(0, 0, 32, 32).data;
      let sum = 0, light = 0, count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 128) continue;
        const y = (data[i] * .2126 + data[i + 1] * .7152 + data[i + 2] * .0722) / 255;
        sum += y; count++; if (y > .7) light++;
      }
      // transparent logos are left alone: dimming does not fix dark ink on a now-dark page
      if (count > 512 && (sum / count > .7 || light / count > .7)) verdict = 'light';
    } catch { if (area > 200 * 150) verdict = 'big'; }
    if (verdict) img.setAttribute('data-kl-dark-img', verdict);
  }
  function classifyAll(root) {
    if (options.image >= 100) return;
    const list = root.nodeType === 1 && root.tagName === 'IMG' ? [root] : root.querySelectorAll ? root.querySelectorAll('img') : [];
    for (const img of list) classify(img);
  }
  function clearImages() {
    for (const root of [document, ...shadows.keys()]) for (const img of root.querySelectorAll('img[data-kl-dark-img]')) img.removeAttribute('data-kl-dark-img');
  }
  function writeSheets(text) {
    sheet.textContent = text;
    if (!sheet.isConnected) document.documentElement.append(sheet);
    for (const [root, style] of shadows) { if (!root.host?.isConnected) { shadows.delete(root); continue; } style.textContent = text; if (!style.isConnected) root.append(style); }
  }
  function flush() {
    frame = 0;
    if (!enabled) return;
    const start = performance.now();
    for (const [element, record] of touched) if (!element.isConnected) { restore(element, record); touched.delete(element); }
    const roots = [...pending].filter(root => root.isConnected);
    pending.clear();
    const elements = [...new Set(roots.filter(root => !roots.some(parent => parent !== root && parent.contains(root))).flatMap(collect))];
    // Separate restore, computed-style reads, and writes to avoid layout thrashing.
    for (const element of elements) {
      const record = touched.get(element);
      if (record) { restore(element, record); touched.delete(element); }
    }
    const plans = elements.map(element => {
      const style = getComputedStyle(element);
      let before = '', after = '';
      for (const pseudo of ['::before', '::after']) {
        const pseudoStyle = getComputedStyle(element, pseudo);
        if (!['none', 'normal', ''].includes(pseudoStyle.content)) {
          if (pseudo === '::before') before = paint(pseudoStyle); else after = paint(pseudoStyle);
        }
      }
      const area = style.backgroundImage.includes('url(') ? element.offsetWidth * element.offsetHeight : 0;
      return { element, declaration: paint(style, area), before, after };
    });
    let added = false;
    for (const plan of plans) {
      if (!plan.declaration && !plan.before && !plan.after) continue;
      const key = JSON.stringify([plan.declaration, plan.before, plan.after]);
      if (!rules.has(key)) {
        const id = String(rules.size + 1), selector = `[${attribute}="${id}"]`;
        rules.set(key, { id, css: `${selector}{${plan.declaration}}${plan.before ? selector + '::before{' + plan.before + '}' : ''}${plan.after ? selector + '::after{' + plan.after + '}' : ''}` });
        added = true;
      }
      const assigned = rules.get(key).id;
      touched.set(plan.element, { previous: plan.element.getAttribute(attribute), assigned });
      plan.element.setAttribute(attribute, assigned);
    }
    if (added || !sheet.isConnected || [...shadows.values()].some(style => !style.textContent || !style.isConnected) || sheet.textContent.indexOf(extraCss()) < 0) {
      writeSheets(base + extraCss() + [...rules.values()].map(rule => rule.css).join('') + (location.hostname === 'gall.dcinside.com' ? 'html[data-kl-dark] .dc_logo img{filter:brightness(0) invert(1)!important}' : ''));
    }
    for (const root of roots) classifyAll(root);
    lastDuration = performance.now() - start; lastCount = elements.length;
  }
  function schedule(root = document.body) {
    if (!enabled || !root) return;
    pending.add(root);
    if (!frame) frame = requestAnimationFrame(flush);
  }
  function onLoad(event) {
    if (event.target.tagName === 'LINK' && event.target.rel === 'stylesheet') schedule(document.body);
    else if (event.target.tagName === 'IMG') classify(event.target);
  }
  function onResize() { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => schedule(document.body), 120); }
  function onInteraction(event) {
    const target = event.target;
    if (target.nodeType === 1) schedule(target.closest('tr,li') || target.closest('a,button,input,select,textarea,label,[role="button"]') || target);
  }
  function enable() {
    if (enabled || nativeTheme) return;
    previousRoot = document.documentElement.getAttribute('data-kl-dark');
    if (nativeDark()) {
      nativeTheme = true;
      document.documentElement.setAttribute('data-kl-dark', 'site');
      observer = new MutationObserver(() => { if (!nativeDark()) { disable(); enable(); } });
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
      if (document.body) observer.observe(document.body, { attributes: true, attributeFilter: ['class', 'style'] });
      return;
    }
    enabled = true;
    document.documentElement.setAttribute('data-kl-dark', 'native');
    sheet = document.createElement('style'); sheet.dataset.klDarkStyle = 'true'; sheet.textContent = base + extraCss();
    document.documentElement.append(sheet);
    observer = new MutationObserver(records => {
      for (const record of records) {
        if (record.target === sheet || record.target.parentElement === sheet || record.target.dataset?.klDarkStyle || record.target.parentElement?.dataset.klDarkStyle) continue;
        if (record.type === 'attributes') {
          if ((record.target === document.documentElement || record.target === document.body) && nativeDark()) { disable(); enable(); return; }
          schedule(record.target);
        }
        else {
          for (const node of record.addedNodes) if (node !== sheet && node.nodeType === 1 && !node.dataset.klDarkStyle) schedule(node);
          if (record.removedNodes.length && record.target !== sheet) schedule(record.target);
        }
      }
    });
    observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open'] });
    document.addEventListener('load', onLoad, true); window.addEventListener('resize', onResize);
    for (const type of ['pointerover', 'pointerout', 'focusin', 'focusout']) document.addEventListener(type, onInteraction, true);
    schedule(document.body);
  }
  function disable() {
    if (nativeTheme) { nativeTheme = false; observer.disconnect(); restoreRoot(); return; }
    if (!enabled) return;
    enabled = false; observer.disconnect(); cancelAnimationFrame(frame); frame = 0;
    clearTimeout(resizeTimer); document.removeEventListener('load', onLoad, true); window.removeEventListener('resize', onResize);
    for (const type of ['pointerover', 'pointerout', 'focusin', 'focusout']) document.removeEventListener(type, onInteraction, true);
    for (const [element, record] of touched) restore(element, record);
    touched.clear(); pending.clear(); rules.clear(); sheet.remove();
    clearImages();
    for (const style of shadows.values()) style.remove();
    shadows.clear(); seen = new WeakMap();
    restoreRoot(); sheet = undefined;
  }
  globalThis.KarmoDarkEngine = { enable, disable, configure, mapColor, luminance, layers, stats: () => ({ enabled, nativeTheme, elements: touched.size, rules: rules.size, shadows: shadows.size, lastDuration, lastCount, pending: pending.size, options }) };
})();
