// Video dark mode: darkens page-like regions of a <video> frame with WebGL and leaves coloured
// content (avatars, skin, hair) alone. Alt+V toggles per site or from the popup. GPU work, a 1-pixel readback every 300 ms, no network.
// Bright neutral pixels are darkened when the frame holds a text-bearing page (global test); a box the
// user drags over the avatar (Alt+Shift+V) is never touched. If the video blocks frame access it stops and says so.
(() => {
  if (globalThis.karmoDarkVideo) return;
  const KEY = 'darkVideoSites', host = location.hostname, MW = 160, MH = 96;
  const VS = 'attribute vec2 p;varying vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0,1);}';
  // pass 1 (160x96): r = bright neutral fraction, g = 1 for a text-like texel (mostly bright with a little dark neutral detail)
  const FS_MASK = `precision mediump float;varying vec2 uv;uniform sampler2D t;uniform vec2 st;
void main(){vec2 a=vec2(0.);for(int y=0;y<8;y++)for(int x=0;x<8;x++){vec3 c=texture2D(t,uv+(vec2(float(x),float(y))-3.5)*st).rgb;
float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b)),L=dot(c,vec3(.2126,.7152,.0722)),n=step(mx-mn,.07);
a+=vec2(step(.78,L)*n,step(L,.55)*n);}
float br=a.x/64.,dk=a.y/64.;gl_FragColor=vec4(br,step(.3,br)*step(.04,dk)*step(dk,.4),0.,1.);}`;
  // pass 2 (20x12): g = fraction of text-like texels in an 8x8 block
  const FS_BLOCK = `precision mediump float;varying vec2 uv;uniform sampler2D m;uniform vec2 mpx;
void main(){float g=0.,w=0.;for(int y=0;y<8;y++)for(int x=0;x<8;x++){vec4 s=texture2D(m,uv+(vec2(float(x),float(y))-3.5)*mpx);g+=s.g;w+=s.r;}gl_FragColor=vec4(0.,g/64.,w/64.,1.);}`;
  // pass 3 (1x1): r = how many blocks of the frame look like text on a page (count/32), g = share of the frame that is bright neutral (a page fills 15%+; the main shader needs both)
  const FS_COUNT = `precision mediump float;uniform sampler2D d;uniform vec2 dn;
void main(){float s=0.,w=0.;for(int y=0;y<12;y++)for(int x=0;x<20;x++){vec4 t=texture2D(d,(vec2(float(x),float(y))+.5)/dn);s+=step(.14,t.g);w+=t.b;}gl_FragColor=vec4(min(s/32.,1.),w/240.,0.,1.);}`;
  const FS_MAIN = `precision mediump float;varying vec2 uv;uniform sampler2D t,m,e;uniform vec2 mpx;uniform vec4 guard;
void main(){vec3 c=texture2D(t,uv).rgb;float br=0.;
for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)br+=texture2D(m,uv+vec2(float(x),float(y))*mpx*2.5).r;br/=9.;
vec2 ev=texture2D(e,vec2(.5)).rg;float gate=ev.r*smoothstep(.10,.18,ev.g),f=.015;
float inside=smoothstep(guard.x-f,guard.x,uv.x)*(1.-smoothstep(guard.z,guard.z+f,uv.x))*smoothstep(guard.y-f,guard.y,uv.y)*(1.-smoothstep(guard.w,guard.w+f,uv.y));
float k=smoothstep(.35,.6,br)*smoothstep(.06,.18,gate)*(1.-inside);
float Y=dot(c,vec3(.2126,.7152,.0722)),Yn=.09+(1.-Y)*.84;vec3 inv=c*(Yn/max(Y,.04));float mv=max(inv.r,max(inv.g,inv.b));
if(mv>1.)inv=mix(vec3(Yn),inv/mv,.7);gl_FragColor=vec4(mix(c,inv,k),1.);}`;
  let guardBox = null, on = false, guard = [-1, -1, -1, -1], video = null, canvas = null, gl = null, gen = 0, g = null, toastEl = null, toastTimer = 0;
  const host2 = () => { const f = document.fullscreenElement; return f && f.tagName !== 'VIDEO' ? f : document.documentElement; };
  function toast(text) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.style.cssText = 'position:fixed;left:50%;bottom:72px;transform:translateX(-50%);z-index:2147483647;padding:8px 14px;border-radius:8px;background:#161922;color:#e6e8ee;font:13px system-ui,sans-serif;pointer-events:none;opacity:0;transition:opacity .15s';
    }
    toastEl.textContent = text;
    host2().appendChild(toastEl);
    toastEl.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.style.opacity = '0'; }, 1800);
  }
  function compile(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader compile failed');
    return s;
  }
  function program(fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, VS)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link failed');
    return p;
  }
  // A linear-filtered texture; with w set it is also a render target of w x h with its own framebuffer.
  function target(w, h) {
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    if (!w) return { tex };
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fb, w, h };
  }
  function setup(w, h) {
    canvas.width = w; canvas.height = h;
    gl = canvas.getContext('webgl', { alpha: false, antialias: false });
    if (!gl) throw new Error('webgl unavailable');
    canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); fail(new Error('webgl context lost')); });
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    const DW = MW >> 3, DH = MH >> 3;
    g = { w, h, src: target(0, 0), mask: target(MW, MH), blk: target(DW, DH), count: target(1, 1), pMask: program(FS_MASK), pBlock: program(FS_BLOCK), pCount: program(FS_COUNT), pMain: program(FS_MAIN), active: false, low: 0, last: -Infinity, prev: -Infinity };
  }
  const u = (p, n) => gl.getUniformLocation(p, n);
  function pass(prog, out, bind) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.fb : null);
    gl.viewport(0, 0, out ? out.w : g.w, out ? out.h : g.h);
    gl.useProgram(prog);
    bind.forEach(([unit, tex, name]) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(u(prog, name), unit); });
    const l = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  // Idle mode: while no page is on screen the overlay is hidden and the frame is analysed only every
  // CHECK_MS, so the video plays natively. The 1x1 result is read back on that tick only.
  const CHECK_MS = 300, px = new Uint8Array(4), ramp = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  function readGate() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, g.count.fb); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return px[0] / 255 * ramp(.10, .18, px[1] / 255);
  }
  function frame() {
    // a paused seek or a sparse stream (screen share) may send no next frame, so check those at once
    const now = performance.now(), gap = now - g.prev, tick = now - g.last >= CHECK_MS || gap >= CHECK_MS / 2 || video.paused;
    g.prev = now;
    if (!g.active && !tick) return;
    analyze();
    if (tick) {
      g.last = now;
      // the main shader leaves the frame untouched below .06, so hiding the overlay there changes nothing on screen
      if (readGate() >= .06) { g.low = 0; g.active = true; } else if (g.active && ++g.low >= 2) g.active = false;
    }
    if (g.active) compose();
    canvas.style.visibility = g.active ? '' : 'hidden';
  }
  function analyze() {
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, g.src.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    gl.useProgram(g.pMask); gl.uniform2f(u(g.pMask, 'st'), 1 / MW / 8, 1 / MH / 8);
    pass(g.pMask, g.mask, [[0, g.src.tex, 't']]);
    gl.useProgram(g.pBlock); gl.uniform2f(u(g.pBlock, 'mpx'), 1 / MW, 1 / MH);
    pass(g.pBlock, g.blk, [[1, g.mask.tex, 'm']]);
    gl.useProgram(g.pCount); gl.uniform2f(u(g.pCount, 'dn'), g.blk.w, g.blk.h);
    pass(g.pCount, g.count, [[2, g.blk.tex, 'd']]);
  }
  function compose() {
    gl.useProgram(g.pMain); gl.uniform2f(u(g.pMain, 'mpx'), 1 / MW, 1 / MH); gl.uniform4f(u(g.pMain, 'guard'), ...guard);
    pass(g.pMain, null, [[0, g.src.tex, 't'], [1, g.mask.tex, 'm'], [2, g.count.tex, 'e']]);
  }
  function place() {
    const s = getComputedStyle(video);
    Object.assign(canvas.style, { position: 'absolute', left: video.offsetLeft + 'px', top: video.offsetTop + 'px', width: video.offsetWidth + 'px', height: video.offsetHeight + 'px', objectFit: s.objectFit, pointerEvents: 'none', zIndex: s.zIndex === 'auto' ? '' : s.zIndex });
  }
  function bigVideo() {
    let best = null, area = 0;
    for (const v of document.querySelectorAll('video')) {
      const a = v.videoWidth && v.readyState >= 2 ? v.offsetWidth * v.offsetHeight : 0;
      if (a > area) { best = v; area = a; }
    }
    return best;
  }
  const size = v => { const s = Math.min(1, 1920 / v.videoWidth); return [Math.round(v.videoWidth * s), Math.round(v.videoHeight * s)]; };
  function attach() {
    if (!on || canvas) return;
    const v = bigVideo(); if (!v || !v.parentElement) return;
    if (v.mediaKeys) { fail(new Error('protected video (DRM) cannot be processed')); return; }
    video = v; const mine = ++gen;
    canvas = document.createElement('canvas'); canvas.dataset.klDarkVideo = '1';
    try { setup(...size(v)); frame(); }
    catch (error) { fail(error); return; }
    v.after(canvas); place();
    const loop = () => {
      if (mine !== gen || !on) return;
      try {
        const [w, h] = size(v);
        if (w !== g.w || h !== g.h || !canvas.isConnected) { detach(); attach(); return; }
        place(); frame();
      } catch (error) { fail(error); return; }
      v.requestVideoFrameCallback(loop);
    };
    v.requestVideoFrameCallback(loop);
  }
  function detach() {
    gen++;
    try { gl?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* already gone */ }
    canvas?.remove(); canvas = null; gl = null; g = null; video = null; guardBox?.remove(); guardBox = null;
  }
  function fail(error) {
    detach(); on = false; // this tab only: one DRM or lost-GPU video must not switch the site off everywhere
    toast(/cross-origin|tainted|insecure/i.test(error.message) ? 'KarmoLab video dark mode: this video blocks frame access' : 'KarmoLab video dark mode failed: ' + error.message);
  }
  async function save() {
    const { [KEY]: sites = [] } = await chrome.storage.local.get(KEY);
    await chrome.storage.local.set({ [KEY]: on ? [...new Set([...sites, host])] : sites.filter(s => s !== host) });
  }
  function set(next, persist) {
    on = next;
    if (on) { attach(); if (persist) toast(canvas ? 'KarmoLab video dark mode ON' : 'KarmoLab video dark mode: waiting for a video'); }
    else { detach(); if (persist) toast('KarmoLab video dark mode OFF'); }
    if (persist) void save();
  }
  // Avatar guard: Alt+Shift+V then drag a box over the avatar; click without dragging clears it. Saved per site.
  async function loadGuard() {
    const { darkVideoGuard = {} } = await chrome.storage.local.get('darkVideoGuard');
    guard = darkVideoGuard[host] || [-1, -1, -1, -1];
  }
  async function saveGuard() {
    const { darkVideoGuard = {} } = await chrome.storage.local.get('darkVideoGuard');
    if (guard[0] < 0) delete darkVideoGuard[host]; else darkVideoGuard[host] = guard;
    await chrome.storage.local.set({ darkVideoGuard });
  }
  function pickGuard() {
    if (!canvas) { toast('KarmoLab video dark mode: turn it on first (Alt+V)'); return; }
    guardBox?.remove();
    const r = canvas.getBoundingClientRect(), box = document.createElement('div'), rubber = document.createElement('div');
    box.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;z-index:2147483646;cursor:crosshair;background:rgba(80,120,255,.12)`;
    rubber.style.cssText = 'position:absolute;border:2px solid #7aa2ff;background:rgba(122,162,255,.22);display:none;pointer-events:none';
    box.appendChild(rubber); host2().appendChild(box); guardBox = box;
    toast('Drag a box over the avatar to protect it. Click to clear. Esc to cancel.');
    let x0 = 0, y0 = 0, down = false;
    const at = e => [e.clientX - r.left, e.clientY - r.top];
    const done = () => { box.remove(); if (guardBox === box) guardBox = null; removeEventListener('keydown', onKey, true); removeEventListener('mouseup', onUp, true); };
    const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); done(); } };
    addEventListener('keydown', onKey, true);
    box.addEventListener('mousedown', e => { down = true; [x0, y0] = at(e); });
    box.addEventListener('mousemove', e => {
      if (!down) return;
      const [x1, y1] = at(e);
      Object.assign(rubber.style, { display: 'block', left: Math.min(x0, x1) + 'px', top: Math.min(y0, y1) + 'px', width: Math.abs(x1 - x0) + 'px', height: Math.abs(y1 - y0) + 'px' });
    });
    const onUp = e => {
      if (!down) { done(); return; }
      const [x1, y1] = at(e), w = r.width, h = r.height, ax = Math.min(x0, x1) / w, bx = Math.max(x0, x1) / w, ay = Math.min(y0, y1) / h, by = Math.max(y0, y1) / h;
      if (bx - ax < .02 || by - ay < .02) { guard = [-1, -1, -1, -1]; toast('KarmoLab video dark mode: avatar guard cleared'); }
      else { guard = [ax, 1 - by, bx, 1 - ay]; toast('KarmoLab video dark mode: avatar guard saved'); }
      done(); void saveGuard();
    };
    box.addEventListener('mouseup', onUp);
    addEventListener('mouseup', onUp, true);
  }
  document.addEventListener('keydown', event => {
    if (event.altKey && !event.ctrlKey && !event.metaKey && event.code === 'KeyV' && !event.repeat && !/INPUT|TEXTAREA|SELECT/.test(event.target.tagName) && !event.target.isContentEditable) { event.preventDefault(); event.stopPropagation(); if (event.shiftKey) pickGuard(); else set(!on, true); }
  }, true);
  document.addEventListener('playing', event => { if (!on) return; if (!canvas) attach(); else if (event.target !== video && event.target instanceof HTMLVideoElement && bigVideo() === event.target) { detach(); attach(); } }, true);
  document.addEventListener('fullscreenchange', () => { if (on && canvas) { detach(); attach(); } });
  // The popup changes the same storage keys; follow them so an open tab applies without a reload.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[KEY]) { const next = (changes[KEY].newValue || []).includes(host); if (next !== on) set(next, false); }
    if (changes.darkVideoGuard) guard = changes.darkVideoGuard.newValue?.[host] || [-1, -1, -1, -1];
  });
  globalThis.karmoDarkVideo = { set, pickGuard, state: () => ({ on, attached: Boolean(canvas), active: Boolean(g?.active) }) };
  loadGuard().then(() => chrome.storage.local.get(KEY)).then(({ [KEY]: sites = [] }) => { if (sites.includes(host)) { on = true; attach(); } }).catch(() => {});
})();
