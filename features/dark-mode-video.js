// Video dark mode: darkens page-like regions of a <video> frame with WebGL and leaves coloured
// content (avatars, skin, hair) alone. Alt+V toggles per site or from the popup. GPU work, a 1-pixel readback every 300 ms, no network.
// Bright neutral pixels are darkened when the frame holds a text-bearing page (global test); a box the
// user drags over the avatar (Alt+Shift+V) is never touched. If the video blocks frame access it stops and says so.
(() => {
  if (globalThis.karmoDarkVideo) return;
  const KEY = 'darkVideoSites', host = location.hostname, MW = 160, MH = 96;
  const VS = 'attribute vec2 p;varying vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0,1);}';
  // pass 1 (160x96): r = bright neutral fraction, g = 1 for a text-like texel (mostly bright with a little dark neutral detail), b = light skin fraction
  // tol = how far from grey still counts as a page colour (cream pages need more)
  const FS_MASK = `precision mediump float;varying vec2 uv;uniform sampler2D t;uniform vec2 st;uniform float tol;
void main(){vec2 a=vec2(0.);float sk=0.,lit=0.;for(int y=0;y<8;y++)for(int x=0;x<8;x++){vec3 c=texture2D(t,uv+(vec2(float(x),float(y))-3.5)*st).rgb;
float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b)),L=dot(c,vec3(.2126,.7152,.0722)),n=step(mx-mn,tol);
a+=vec2(step(.78,L)*n,step(L,.55)*n);lit+=smoothstep(.45,.75,L);
float w=c.r-c.b,h=(c.g-c.b)/max(w,.001);sk+=step(.14,w)*step(c.g,c.r)*step(.2,h)*step(h,.5)*step(.5,L);}
float br=a.x/64.,dk=a.y/64.;gl_FragColor=vec4(br,step(.3,br)*step(.04,dk)*step(dk,.4),sk/64.,lit/64.);}`;
  // page region (160x96, four separable passes): texels with enough bright neutral, then closed (grow, shrink), so the
  // inside of a thick glyph or a narrow tinted row counts as page. g carries the bright share of the wide neighbourhood, which
  // keeps white lettering on a dark box out. e = 0 grows, 1 shrinks; f = 1 on the first pass (share still in r)
  const FS_REGION = `precision mediump float;varying vec2 uv;uniform sampler2D s;uniform vec2 d;uniform float e,f;
void main(){float lo=1.,hi=0.,w=0.;for(int i=-8;i<=8;i++){vec4 t=texture2D(s,uv+d*float(i));w+=mix(t.g,t.r,f);if(i>=-3&&i<=3){float v=step(.45,t.r);lo=min(lo,v);hi=max(hi,v);}}
gl_FragColor=vec4(mix(hi,lo,e),mix(w/17.,texture2D(s,uv).g,e),0.,1.);}`;
  // glare map (160x96, two passes): share of bright pixels around a place, of any colour; f = 1 on the first pass (share in alpha)
  const FS_GLARE = `precision mediump float;varying vec2 uv;uniform sampler2D s;uniform vec2 d;uniform float f;
void main(){float w=0.;for(int i=-8;i<=8;i++){vec4 t=texture2D(s,uv+d*float(i));w+=mix(t.r,t.a,f);}gl_FragColor=vec4(w/17.,0.,0.,1.);}`;
  // pass 2 (20x12): g = fraction of text-like texels in an 8x8 block
  const FS_BLOCK = `precision mediump float;varying vec2 uv;uniform sampler2D m;uniform vec2 mpx;
void main(){float g=0.,w=0.;for(int y=0;y<8;y++)for(int x=0;x<8;x++){vec4 s=texture2D(m,uv+(vec2(float(x),float(y))-3.5)*mpx);g+=s.g;w+=s.r;}gl_FragColor=vec4(0.,g/64.,w/64.,1.);}`;
  // pass 3 (1x1): r = how many blocks of the frame look like text on a page (count/32), g = share of the frame that is bright neutral (a page fills 15%+; the main shader needs both)
  const FS_COUNT = `precision mediump float;uniform sampler2D d;uniform vec2 dn;
void main(){float s=0.,w=0.;for(int y=0;y<12;y++)for(int x=0;x<20;x++){vec4 t=texture2D(d,(vec2(float(x),float(y))+.5)/dn);s+=step(.14,t.g);w+=t.b;}gl_FragColor=vec4(min(s/32.,1.),w/240.,0.,1.);}`;
  // flash guard, every frame and cheap: mean luminance of a 16x9 grid of the frame (1x1), then that mean followed slowly
  // (k from the time constant) in two 1x1 targets used in turn, the value kept in 16 bits across r and g
  const FS_LUM = `precision mediump float;uniform sampler2D t;
void main(){float l=0.;for(int y=0;y<9;y++)for(int x=0;x<16;x++)l+=dot(texture2D(t,(vec2(float(x),float(y))+.5)/vec2(16.,9.)).rgb,vec3(.2126,.7152,.0722));gl_FragColor=vec4(l/144.,0.,0.,1.);}`;
  const FS_ADAPT = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D a,d;uniform float k;
void main(){vec4 p=texture2D(a,vec2(.5));float prev=p.r+p.g/255.,v=clamp(mix(prev,texture2D(d,vec2(.5)).r,k),0.,1.),h=floor(v*255.+.001)/255.;gl_FragColor=vec4(h,clamp((v-h)*255.,0.,1.),0.,1.);}`;
  // after darkening: a sudden jump above the slow mean is scaled down (flash guard), then highlights above the knee bend towards the cap
  const FS_MAIN = `precision mediump float;varying vec2 uv;uniform sampler2D t,m,e,ad,lm,sk,gl;uniform vec2 mpx,capv;uniform vec2 glare;uniform vec4 guard;uniform float fl,hold;
void main(){vec3 c=texture2D(t,uv).rgb;vec2 rg=texture2D(m,uv).rg;float br=rg.r*smoothstep(.15,.3,rg.g);
// the region is one texel coarse: a pixel that is itself page white may look 1.5 texels further, so no bright rim stays at page edges
if(min(c.r,min(c.g,c.b))>.75&&max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b))<.1)for(int y=-1;y<=1;y+=2)for(int x=-1;x<=1;x+=2){vec2 q=texture2D(m,uv+vec2(float(x),float(y))*mpx*1.5).rg;br=max(br,q.r*smoothstep(.15,.3,q.g));}
vec2 ev=texture2D(e,vec2(.5)).rg;float gate=ev.r*smoothstep(.10,.18,ev.g),f=.015;
float inside=smoothstep(guard.x-f,guard.x,uv.x)*(1.-smoothstep(guard.z,guard.z+f,uv.x))*smoothstep(guard.y-f,guard.y,uv.y)*(1.-smoothstep(guard.w,guard.w+f,uv.y));
float k=smoothstep(.3,.7,br)*max(smoothstep(.06,.18,gate),hold)*(1.-inside);
// light skin (an orange patch, not a single fringe pixel) stays as it is, also inside a page: a face next to white hair must not turn brown
k*=1.-smoothstep(.25,.5,texture2D(sk,uv).b)*smoothstep(.05,.09,c.r-c.b)*smoothstep(-.03,0.,c.r-c.g);
// a coloured pixel with no page white around it belongs to a picture, even where the closed region runs over it
float raw=0.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)raw+=texture2D(sk,uv+vec2(float(x),float(y))*mpx*2.5).r;
k*=1.-smoothstep(.09,.15,max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b)))*(1.-smoothstep(.08,.25,raw/9.));
float Y=dot(c,vec3(.2126,.7152,.0722)),Yn=.09+(1.-Y)*.84;
// move brightness only and keep the colour difference: scaling a near-black pixel up would blow its compression noise into rainbow specks
vec3 ch=c-Y;float hi=max(ch.r,max(ch.g,ch.b)),lo=min(ch.r,min(ch.g,ch.b));vec3 inv=Yn+ch*min(1.,min((1.-Yn)/max(hi,.001),Yn/max(-lo,.001)));
vec4 a=texture2D(ad,vec2(.5));float cur=texture2D(lm,vec2(.5)).r,ref=a.r+a.g/255.,gain=mix(1.,clamp((ref+.15)/max(cur,.001),.4,1.),fl);vec3 o=mix(c*gain,inv,k);
// glare: only where much of the surroundings is bright, so a large surface comes down and a spark, a letter or a small light stays.
// A tone curve, not a flat gain: nothing moves below the shoulder, and the drop grows smoothly to white, so only the brightest
// parts come down and gradients keep their shape. Brightness alone is lowered and the colour difference kept, so a lit sky does
// not turn grey. Skin takes half; what the page inversion made is left alone.
float Yg=dot(o,vec3(.2126,.7152,.0722)),up=clamp((Yg-glare.x)/(1.-glare.x),0.,1.),drop=glare.y*up*up*smoothstep(.2,.55,texture2D(gl,uv).r)*(1.-k)*(1.-.5*smoothstep(0.,.8,texture2D(sk,uv).b));
if(drop>0.){float Yn2=Yg-drop;vec3 d=o-Yg;float top=max(d.r,max(d.g,d.b)),low=min(d.r,min(d.g,d.b));o=Yn2+d*min(1.,min((1.-Yn2)/max(top,.001),Yn2/max(-low,.001)));}
float Yo=dot(o,vec3(.2126,.7152,.0722)),r=capv.y-capv.x;if(Yo>capv.x)o*=(capv.x+r*(1.-exp(-(Yo-capv.x)/max(r,.001))))/Yo;
gl_FragColor=vec4(o,1.);}`;
  // darkVideoOptions: cap = highest output brightness in percent (100 = off), flash = damp sudden bright frames, tau = seconds to adapt, pale = cream and pale pages count as pages, glare = 0 off to 3 strong, for large bright surfaces
  const OPT = { cap: 100, flash: false, tau: 1, pale: false, glare: 0 };
  let vopt = { ...OPT };
  const readOptions = (raw = {}) => ({ cap: Math.min(100, Math.max(50, +raw.cap || 100)), flash: raw.flash === true, tau: Math.min(4, Math.max(.2, +raw.tau || 1)), pale: raw.pale === true, glare: Math.min(3, Math.max(0, Math.round(+raw.glare) || 0)) });
  const always = () => vopt.cap < 100 || vopt.flash || vopt.glare > 0;
  // [shoulder where the curve starts, how much full white comes down] per strength
  const GLARE = [[.5, 0], [.5, .12], [.45, .2], [.4, .3]];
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
    g = { w, h, src: target(0, 0), mask: target(MW, MH), reg: [target(MW, MH), target(MW, MH)], pRegion: program(FS_REGION), blk: target(DW, DH), count: target(1, 1), pMask: program(FS_MASK), pBlock: program(FS_BLOCK), pCount: program(FS_COUNT), pMain: program(FS_MAIN), pAdapt: program(FS_ADAPT), pLum: program(FS_LUM), lum: target(1, 1), adapt: [target(1, 1), target(1, 1)], pGlare: program(FS_GLARE), glare: [target(MW, MH), target(MW, MH)], flip: 0, fresh: true, active: false, held: false, textAt: 0, brightAt: 0, low: 0, last: -Infinity, prev: -Infinity };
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
  // Scrolling past a big picture or an empty stretch takes the text off screen while the white around it stays, and judging
  // each moment alone flashed the whole page white and dark again. So a page that was seen is held while white stays on screen;
  // it is let go after GONE_MS without that white, or HOLD_MS without any text.
  const HOLD_SHARE = .2, GONE_MS = 1500, HOLD_MS = 30000;
  function readGate(now) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, g.count.fb); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const share = px[1] / 255, gate = px[0] / 255 * ramp(.10, .18, share);
    if (gate >= .1) { g.held = true; g.textAt = g.brightAt = now; }
    else if (g.held) {
      if (share >= HOLD_SHARE) g.brightAt = now;
      if (now - g.brightAt > GONE_MS || now - g.textAt > HOLD_MS) g.held = false;
    }
    return gate;
  }
  function frame() {
    // a paused seek or a sparse stream (screen share) may send no next frame, so check those at once
    const now = performance.now(), gap = now - g.prev, tick = now - g.last >= CHECK_MS || gap >= CHECK_MS / 2 || video.paused;
    g.prev = now;
    if (!g.active && !tick && !always()) return;
    upload();
    if (g.active || tick || vopt.glare) analyze(g.active || tick);
    if (vopt.flash) adapt(Math.min(gap, 1000)); else g.fresh = true;
    if (tick) {
      g.last = now;
      // the main shader leaves the frame untouched below .06, so hiding the overlay there changes nothing on screen
      if (readGate(now) >= .06 || g.held) { g.low = 0; g.active = true; } else if (g.active && ++g.low >= 2) g.active = false;
    }
    // with the cap or the flash guard on, every frame goes through the shader even without a page in it
    const draw = g.active || always();
    if (draw) compose();
    canvas.style.visibility = draw ? '' : 'hidden';
  }
  function upload() {
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, g.src.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
  }
  // page = also the passes that find a page; without it only what the glare softening needs
  function analyze(page) {
    gl.useProgram(g.pMask); gl.uniform2f(u(g.pMask, 'st'), 1 / MW / 8, 1 / MH / 8); gl.uniform1f(u(g.pMask, 'tol'), vopt.pale ? .2 : .07);
    pass(g.pMask, g.mask, [[0, g.src.tex, 't']]);
    if (vopt.glare) [[g.mask, 1 / MW, 0], [g.glare[0], 0, 1 / MH]].forEach(([from, x, y], i) => {
      gl.useProgram(g.pGlare); gl.uniform2f(u(g.pGlare, 'd'), x, y); gl.uniform1f(u(g.pGlare, 'f'), i ? 0 : 1);
      pass(g.pGlare, g.glare[i], [[1, from.tex, 's']]);
    });
    if (!page) return;
    [[g.mask, 0, 1, 0], [g.reg[0], 1, 0, 0], [g.reg[1], 0, 1, 1], [g.reg[0], 1, 0, 1]].forEach(([from, x, y, shrink], i) => {
      gl.useProgram(g.pRegion); gl.uniform2f(u(g.pRegion, 'd'), x ? 1 / MW : 0, y ? 1 / MH : 0); gl.uniform1f(u(g.pRegion, 'e'), shrink); gl.uniform1f(u(g.pRegion, 'f'), i ? 0 : 1);
      pass(g.pRegion, g.reg[i & 1], [[1, from.tex, 's']]);
    });
    gl.useProgram(g.pBlock); gl.uniform2f(u(g.pBlock, 'mpx'), 1 / MW, 1 / MH);
    pass(g.pBlock, g.blk, [[1, g.mask.tex, 'm']]);
    gl.useProgram(g.pCount); gl.uniform2f(u(g.pCount, 'dn'), g.blk.w, g.blk.h);
    pass(g.pCount, g.count, [[2, g.blk.tex, 'd']]);
  }
  function adapt(dt) {
    pass(g.pLum, g.lum, [[0, g.src.tex, 't']]);
    const from = g.adapt[g.flip], to = g.adapt[g.flip ^ 1];
    gl.useProgram(g.pAdapt); gl.uniform1f(u(g.pAdapt, 'k'), g.fresh ? 1 : 1 - Math.exp(-(dt || 16) / 1000 / vopt.tau));
    pass(g.pAdapt, to, [[3, from.tex, 'a'], [4, g.lum.tex, 'd']]);
    g.flip ^= 1; g.fresh = false;
  }
  function compose() {
    const cap = vopt.cap / 100;
    gl.useProgram(g.pMain); gl.uniform2f(u(g.pMain, 'mpx'), 1 / MW, 1 / MH); gl.uniform4f(u(g.pMain, 'guard'), ...guard);
    gl.uniform2f(u(g.pMain, 'capv'), cap >= 1 ? 2 : Math.max(.4, cap - .25), cap); gl.uniform1f(u(g.pMain, 'fl'), vopt.flash ? 1 : 0); gl.uniform1f(u(g.pMain, 'hold'), g.held ? 1 : 0); gl.uniform2f(u(g.pMain, 'glare'), ...GLARE[vopt.glare]);
    pass(g.pMain, null, [[0, g.src.tex, 't'], [1, g.reg[1].tex, 'm'], [2, g.count.tex, 'e'], [3, g.adapt[g.flip].tex, 'ad'], [4, g.lum.tex, 'lm'], [5, g.mask.tex, 'sk'], [6, g.glare[1].tex, 'gl']]);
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
    box.addEventListener('click', e => e.stopPropagation());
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
  function clearGuard() { guard = [-1, -1, -1, -1]; toast('KarmoLab video dark mode: avatar guard cleared'); void saveGuard(); }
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
    if (changes.darkVideoOptions) {
      vopt = readOptions(changes.darkVideoOptions.newValue);
      // a paused video sends no frame, so draw once for the new setting to show
      if (canvas) try { g.last = -Infinity; frame(); } catch (error) { fail(error); }
    }
  });
  async function setOption(key, value) {
    const { darkVideoOptions = {} } = await chrome.storage.local.get('darkVideoOptions');
    await chrome.storage.local.set({ darkVideoOptions: { ...darkVideoOptions, [key]: value } });
  }
  globalThis.karmoDarkVideo = { set, setOption, pickGuard, clearGuard, state: () => ({ on, guarded: guard[0] >= 0, attached: Boolean(canvas), active: Boolean(g?.active), options: vopt }) };
  chrome.storage.local.get('darkVideoOptions').then(({ darkVideoOptions }) => { vopt = readOptions(darkVideoOptions); }).catch(() => {});
  loadGuard().then(() => chrome.storage.local.get(KEY)).then(({ [KEY]: sites = [] }) => { if (sites.includes(host)) { on = true; attach(); } }).catch(() => {});
})();
