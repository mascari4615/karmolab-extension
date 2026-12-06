// Video dark mode: darkens page-like (large, bright, neutral, text-bearing) regions of a <video>
// frame with WebGL and leaves coloured content (avatars, skin, hair) alone. Alt+V toggles per site.
// Pure GPU: no pixel readback, no network. If the video is cross-origin tainted it stops and says so.
(() => {
  if (globalThis.karmoDarkVideo) return;
  const KEY = 'darkVideoSites', host = location.hostname;
  const VS = 'attribute vec2 p;varying vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0,1);}';
  // pass 1 (1/8 res): r = bright neutral fraction, g = min(bright, dark neutral) fraction, i.e. blocks holding both (text on white, page edges)
  const FS_MASK = `precision mediump float;varying vec2 uv;uniform sampler2D t;uniform vec2 px;
void main(){vec2 a=vec2(0.);for(int y=0;y<8;y++)for(int x=0;x<8;x++){vec3 c=texture2D(t,uv+(vec2(float(x),float(y))-3.5)*px).rgb;
float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b)),L=dot(c,vec3(.2126,.7152,.0722)),n=step(mx-mn,.09);
a+=vec2(step(.78,L)*n,step(L,.35)*n);}gl_FragColor=vec4(a.x/64.,min(a.x,a.y)/64.,0.,1.);}`;
  // pass 1b (1/64 res): max of g over 8x8 mask texels (dilation, no sparse-sample aliasing)
  const FS_DIL = `precision mediump float;varying vec2 uv;uniform sampler2D m;uniform vec2 mpx;
void main(){float a=0.;for(int y=0;y<8;y++)for(int x=0;x<8;x++)a=max(a,texture2D(m,uv+(vec2(float(x),float(y))-3.5)*mpx).g);gl_FragColor=vec4(a,0.,0.,1.);}`;
  const FS_MAIN = `precision mediump float;varying vec2 uv;uniform sampler2D t,m,d;uniform vec2 mpx,dpx;
void main(){vec3 c=texture2D(t,uv).rgb;float br=0.,tx=0.;
for(int y=-3;y<=3;y++)for(int x=-3;x<=3;x++)br+=texture2D(m,uv+vec2(float(x),float(y))*mpx).r;br/=49.;
for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++)tx=max(tx,texture2D(d,uv+vec2(float(x),float(y))*dpx).r);
float k=smoothstep(.35,.6,br)*smoothstep(.01,.04,tx);
float Y=dot(c,vec3(.2126,.7152,.0722)),Yn=.09+(1.-Y)*.84;vec3 inv=c*(Yn/max(Y,.04));float mv=max(inv.r,max(inv.g,inv.b));
if(mv>1.)inv=mix(vec3(Yn),inv/mv,.7);gl_FragColor=vec4(mix(c,inv,k),1.);}`;
  let on = false, video = null, canvas = null, gl = null, gen = 0, g = null, toastEl = null, toastTimer = 0;
  function toast(text) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.style.cssText = 'position:fixed;left:50%;bottom:72px;transform:translateX(-50%);z-index:2147483647;padding:8px 14px;border-radius:8px;background:#161922;color:#e6e8ee;font:13px system-ui,sans-serif;pointer-events:none;opacity:0;transition:opacity .15s';
    }
    toastEl.textContent = text;
    (document.fullscreenElement || document.documentElement).appendChild(toastEl);
    toastEl.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.style.opacity = '0'; }, 1800);
  }
  function compile(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function program(fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, VS)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    return p;
  }
  function texture() {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  function setup(w, h) {
    canvas.width = w; canvas.height = h;
    gl = canvas.getContext('webgl', { alpha: false, antialias: false });
    if (!gl) throw new Error('webgl unavailable');
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    const mw = Math.max(1, w >> 3), mh = Math.max(1, h >> 3);
    const dw = Math.max(1, mw >> 3), dh = Math.max(1, mh >> 3);
    g = { w, h, mw, mh, dw, dh, p1: program(FS_MASK), p1b: program(FS_DIL), p2: program(FS_MAIN), tv: texture(), tm: texture(), td: texture(), fb: gl.createFramebuffer(), fb2: gl.createFramebuffer() };
    gl.bindTexture(gl.TEXTURE_2D, g.tm);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, mw, mh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, g.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, g.tm, 0);
    gl.bindTexture(gl.TEXTURE_2D, g.td);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, dw, dh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, g.fb2);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, g.td, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  function quad(p) {
    const l = gl.getAttribLocation(p, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  function draw() {
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, g.tv);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    gl.bindFramebuffer(gl.FRAMEBUFFER, g.fb); gl.viewport(0, 0, g.mw, g.mh); gl.useProgram(g.p1);
    gl.uniform1i(gl.getUniformLocation(g.p1, 't'), 0); gl.uniform2f(gl.getUniformLocation(g.p1, 'px'), 1 / g.w, 1 / g.h); quad(g.p1);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, g.tm);
    gl.bindFramebuffer(gl.FRAMEBUFFER, g.fb2); gl.viewport(0, 0, g.dw, g.dh); gl.useProgram(g.p1b);
    gl.uniform1i(gl.getUniformLocation(g.p1b, 'm'), 1); gl.uniform2f(gl.getUniformLocation(g.p1b, 'mpx'), 1 / g.mw, 1 / g.mh); quad(g.p1b);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, g.td);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, g.w, g.h); gl.useProgram(g.p2);
    gl.uniform1i(gl.getUniformLocation(g.p2, 't'), 0); gl.uniform1i(gl.getUniformLocation(g.p2, 'm'), 1); gl.uniform1i(gl.getUniformLocation(g.p2, 'd'), 2);
    gl.uniform2f(gl.getUniformLocation(g.p2, 'mpx'), 1 / g.mw, 1 / g.mh); gl.uniform2f(gl.getUniformLocation(g.p2, 'dpx'), 1 / g.dw, 1 / g.dh); quad(g.p2);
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
  function attach() {
    if (!on || canvas) return;
    const v = bigVideo(); if (!v || !v.parentElement) return;
    video = v; const mine = ++gen;
    canvas = document.createElement('canvas'); canvas.dataset.klDarkVideo = '1';
    try { setup(Math.min(v.videoWidth, 1920), Math.min(v.videoHeight, v.videoWidth > 1920 ? Math.round(v.videoHeight * 1920 / v.videoWidth) : v.videoHeight)); draw(); }
    catch (error) { fail(error); return; }
    v.after(canvas); place();
    const loop = () => {
      if (mine !== gen || !on) return;
      try { if (v.videoWidth !== g.w && v.videoWidth <= 1920) { detach(); attach(); return; } place(); draw(); }
      catch (error) { fail(error); return; }
      v.requestVideoFrameCallback(loop);
    };
    v.requestVideoFrameCallback(loop);
  }
  function detach() { gen++; canvas?.remove(); canvas = null; gl = null; g = null; video = null; }
  function fail(error) {
    detach(); on = false;
    toast(/cross-origin|tainted|insecure/i.test(error.message) ? 'KarmoLab video dark mode: this video blocks frame access' : 'KarmoLab video dark mode failed: ' + error.message);
  }
  async function save() {
    const { [KEY]: sites = [] } = await chrome.storage.local.get(KEY);
    await chrome.storage.local.set({ [KEY]: on ? [...new Set([...sites, host])] : sites.filter(s => s !== host) });
  }
  function set(next, persist) {
    on = next;
    if (on) { attach(); if (persist && !canvas && on) toast('KarmoLab video dark mode: waiting for a video'); else if (persist) toast('KarmoLab video dark mode ON'); }
    else { detach(); if (persist) toast('KarmoLab video dark mode OFF'); }
    if (persist) void save();
  }
  document.addEventListener('keydown', event => {
    if (event.altKey && !event.ctrlKey && !event.metaKey && event.code === 'KeyV' && !/INPUT|TEXTAREA/.test(event.target.tagName) && !event.target.isContentEditable) { event.preventDefault(); set(!on, true); }
  }, true);
  document.addEventListener('playing', () => { if (on && !canvas) attach(); }, true);
  document.addEventListener('fullscreenchange', () => { if (on && canvas) { detach(); attach(); } });
  globalThis.karmoDarkVideo = { set, state: () => ({ on, attached: Boolean(canvas) }) };
  chrome.storage.local.get(KEY).then(({ [KEY]: sites = [] }) => { if (sites.includes(host)) { on = true; attach(); } }).catch(() => {});
})();
