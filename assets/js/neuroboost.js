/* 奇创纪元 Qichuang Era — Neuroboost interactive showcase (/neuroboost/)
   Five stages share one WebGL renderer: the hero, the take-apart viewer, the MRI
   comparison, the SynthSeg explorer and the hospital workflow. Each stage owns a
   plain 2D canvas in the page; the hub renders whichever stages are on screen and
   copies the pixels across, so models and textures are loaded once.
   Copy lives in neuroboost/index.html; text that changes while you interact is in
   the tables below, always as [中文, English]. */
import {
  WebGLRenderer, Scene, Group, Mesh, PerspectiveCamera, OrthographicCamera, Color, Vector2, Vector3, Vector4, Box3, Plane, Raycaster,
  PlaneGeometry, BoxGeometry, SphereGeometry, TubeGeometry, CatmullRomCurve3,
  MeshBasicMaterial, MeshPhysicalMaterial, ShaderMaterial,
  DirectionalLight, PMREMGenerator, Float32BufferAttribute, Data3DTexture, DataTexture, CanvasTexture,
  LinearFilter, NearestFilter, RedFormat, RGFormat, RGBAFormat, UnsignedByteType, ClampToEdgeWrapping,
  ACESFilmicToneMapping, SRGBColorSpace, NoColorSpace, GLSL3, BackSide, DoubleSide, AdditiveBlending,
  GLTFLoader, MeshoptDecoder, inflateSync
} from './vendor/three-nb.min.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(hover: none), (pointer: coarse)').matches;
const url = p => new URL('../' + p, import.meta.url).href;
const isEn = () => root.lang === 'en';
const tr = pair => (isEn() ? pair[1] : pair[0]);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const ease = (a, b, x) => { const q = clamp((x - a) / (b - a)); return q * q * (3 - 2 * q); };
const damp = (a, b, k, dt) => mix(a, b, 1 - Math.exp(-k * dt));
const onLang = fn => { document.addEventListener('qcera:lang', fn); fn(); };
const press = (el, on) => el && el.setAttribute('aria-pressed', String(on));

/* ------------------------------------------------------------------
   Hub: one renderer, many stages
   ------------------------------------------------------------------ */
const hub = {
  gl: null, stages: [], raf: 0, last: 0, quality: 1, slow: 0, locked: false,
  start() {
    const canvas = document.createElement('canvas');
    this.gl = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.gl.setPixelRatio(1);
    this.gl.setClearColor(0x000000, 0);
    this.gl.toneMapping = ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.0;
    this.gl.localClippingEnabled = true;
    this.w = this.h = 2;
    this.env = studio(this.gl);
    canvas.addEventListener('webglcontextlost', e => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => {
      this.env = studio(this.gl);
      this.stages.forEach(s => { if (s.scene && s.scene.environment) s.scene.environment = this.env; s.wake(); });
    });
    this.io = new IntersectionObserver(list => list.forEach(en => {
      const s = en.target.nxStage;
      s.visible = en.isIntersecting;
      if (s.visible) { s.show(); s.wake(); }
    }), { rootMargin: '80px 0px' });
    this.near = new IntersectionObserver(list => list.forEach(en => {
      if (!en.isIntersecting) return;
      this.near.unobserve(en.target);
      en.target.nxStage.begin();
    }), { rootMargin: '900px 0px' });
    this.ro = new ResizeObserver(list => list.forEach(en => { en.target.nxStage.measure(); en.target.nxStage.wake(); }));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.request(); });
  },
  add(stage) {
    this.stages.push(stage);
    stage.el.nxStage = stage;
    stage.measure();
    this.io.observe(stage.el); this.near.observe(stage.el); this.ro.observe(stage.el);
  },
  request() { if (!this.raf) this.raf = requestAnimationFrame(t => this.frame(t)); },
  frame(t) {
    this.raf = 0;
    if (document.hidden) return;
    const gap = t - this.last;
    const dt = Math.min(0.05, Math.max(0.001, gap / 1000));
    this.last = t;
    let busy = false;
    for (const s of this.stages) {
      if (!s.visible || !s.ready) continue;
      const moving = s.update(dt, t / 1000);
      if (moving || s.dirty) { s.dirty = false; this.paint(s); }
      busy = busy || moving;
    }
    // Drop the render resolution a step when frames are consistently late.
    if (busy && !this.locked) {
      this.slow = clamp(this.slow + (gap > 30 && gap < 400 ? 1 : -0.5), 0, 30);
      if (this.slow >= 24 && this.quality > 0.5) { this.quality = Math.max(0.5, this.quality * 0.82); this.slow = 0; this.stages.forEach(s => { s.measure(); s.dirty = true; }); }
    }
    if (busy || this.stages.some(s => s.visible && s.dirty && s.ready)) this.request();
  },
  paint(s) {
    const { pw: w, ph: h } = s;
    if (w < 2 || h < 2) return;
    if (this.w < w || this.h < h) { this.w = Math.max(this.w, w); this.h = Math.max(this.h, h); this.gl.setSize(this.w, this.h, false); }
    this.gl.setScissorTest(true);
    s.draw(this.gl, w, h);
    if (s.canvas.width !== w || s.canvas.height !== h) { s.canvas.width = w; s.canvas.height = h; }
    s.ctx.globalCompositeOperation = 'copy';
    s.ctx.drawImage(this.gl.domElement, 0, this.h - h, w, h, 0, 0, w, h);
    if (!s.painted) { s.painted = true; s.el.classList.add('is-live'); }
  },
  /* render `scene` into a box given in device pixels, origin top-left of the stage */
  view(scene, camera, x, y, w, h, stageH, clear = true) {
    const gl = this.gl;
    gl.setViewport(x, stageH - y - h, w, h);
    gl.setScissor(x, stageH - y - h, w, h);
    gl.autoClear = clear;
    gl.render(scene, camera);
  }
};

class Stage {
  constructor(el) {
    this.el = el;
    this.canvas = $('canvas', el);
    this.ctx = this.canvas.getContext('2d');
    this.ready = this.visible = this.dirty = this.painted = this.begun = false;
    hub.add(this);
  }
  measure() {
    const b = this.canvas.getBoundingClientRect();
    this.w = b.width; this.h = b.height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cap = touch ? 1.9e6 : 4.2e6;
    const k = Math.min(dpr, Math.sqrt(cap / Math.max(1, this.w * this.h))) * hub.quality;
    this.k = k;
    this.pw = Math.max(2, Math.round(this.w * k));
    this.ph = Math.max(2, Math.round(this.h * k));
  }
  begin() {
    if (this.begun) return;
    this.begun = true;
    Promise.resolve(this.load(p => this.progress(p))).then(() => {
      this.ready = true; this.measure(); this.wake();
    }).catch(err => { console.warn('[neuroboost]', err); this.el.classList.add('is-failed'); });
  }
  progress(p) { const n = $('.nx-load b', this.el); if (n) n.textContent = Math.round(p * 100) + '%'; }
  wake() { this.dirty = true; hub.request(); }
  show() {}
  update() { return false; }
}

/* A dark photo studio: cool key from the left, a narrow warm strip on the right,
   a long overhead softbox for the lid. Baked once into a reflection map. */
function studio(gl) {
  const s = new Scene();
  const box = (w, h, x, y, z, rgb, k) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(rgb[0] * k, rgb[1] * k, rgb[2] * k), side: DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  const dome = new Mesh(new SphereGeometry(14, 32, 16), new ShaderMaterial({
    side: BackSide, depthWrite: false,
    vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec3 p;void main(){float h=p.y*.5+.5;vec3 c=mix(vec3(.022,.026,.036),vec3(.17,.195,.25),smoothstep(.35,1.,h));c+=vec3(.05,.08,.15)*smoothstep(.2,-1.,p.x);c+=vec3(.09,.045,.02)*smoothstep(.3,1.,p.x)*smoothstep(1.,.1,h);gl_FragColor=vec4(c,1.);}'
  }));
  s.add(dome);
  box(7, 2.1, -1.2, 6.2, -1.2, [0.86, 0.93, 1], 5.4);
  box(2.2, 6, -6.4, 1.8, 2.4, [0.55, 0.74, 1], 5.2);
  box(0.7, 5, 6.6, 1.2, 1.4, [1, 0.52, 0.27], 6.5);
  box(8, 0.8, 0.5, 2.6, -7, [0.72, 0.85, 1], 5.5);
  box(4, 1.6, 2.6, 1.0, 7.5, [0.92, 0.95, 1], 1.15);
  box(4.4, 3.4, -5.6, -1.4, 5.2, [0.72, 0.84, 1], 1.5);
  box(4, 3.2, -6.2, -0.7, -3.4, [0.6, 0.76, 1], 1.7);
  box(10, 3.2, 0, -2.9, 5.4, [0.66, 0.78, 1], 0.62);
  box(3.6, 3.2, 6, -1.5, 2.2, [1, 0.78, 0.64], 0.8);
  box(4, 3, 4.4, -2.2, -5.2, [0.66, 0.78, 1], 0.6);
  const pm = new PMREMGenerator(gl);
  const t = pm.fromScene(s, 0.018, 0.1, 60).texture;
  pm.dispose();
  return t;
}

/* ------------------------------------------------------------------
   Orbit: drag to turn, pinch or Ctrl/⌘ + wheel to zoom, arrow keys
   ------------------------------------------------------------------ */
class Orbit {
  constructor(stage, opt) {
    this.s = stage;
    this.opt = Object.assign({ min: 0.45, max: 1.7, elMin: -0.35, elMax: 1.5, zoom: true }, opt);
    this.az = opt.az; this.el = opt.el; this.mag = 1; this.dist = opt.dist; this.target = new Vector3(...(opt.target || [0, 0, 0]));
    this.goal = { az: this.az, el: this.el, mag: 1, dist: this.dist, target: this.target.clone() };
    this.k = 9; this.spin = 0; this.drag = false; this.idle = 9;
    this.pts = new Map();
    const el = this.node = stage.canvas;
    el.style.touchAction = 'pan-y';
    el.addEventListener('pointerdown', e => {
      if (e.button) return;
      this.pts.set(e.pointerId, [e.clientX, e.clientY]);
      this.moved = 0; this.drag = true; this.k = 14;
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* pointer already gone */ }
      stage.el.classList.add('is-dragging');
      if (opt.onGrab) opt.onGrab();
      stage.wake();
    });
    el.addEventListener('pointermove', e => {
      const p = this.pts.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p[0], dy = e.clientY - p[1];
      if (this.pts.size === 2 && this.opt.zoom) {
        const before = this.gap(); p[0] = e.clientX; p[1] = e.clientY;
        this.zoomBy(this.gap() / Math.max(1, before));
      } else {
        p[0] = e.clientX; p[1] = e.clientY;
        const turn = Math.PI * 1.15 / Math.max(320, Math.min(900, stage.w));
        this.goal.az -= dx * turn;
        this.goal.el = clamp(this.goal.el + dy * turn, this.opt.elMin, this.opt.elMax);
      }
      this.moved += Math.abs(dx) + Math.abs(dy);
      this.idle = 0;
      stage.wake();
    });
    const up = e => {
      if (!this.pts.delete(e.pointerId)) return;
      if (!this.pts.size) { this.drag = false; this.k = 9; stage.el.classList.remove('is-dragging'); if (e.type === 'pointerup' && this.moved < 7 && opt.onTap) opt.onTap(e); }
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', e => {
      if (!this.opt.zoom || !(e.ctrlKey || e.metaKey || stage.full)) return;
      e.preventDefault();
      this.zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.008 : 0.0016)));
    }, { passive: false });
    el.addEventListener('dblclick', () => opt.onReset && opt.onReset());
    el.addEventListener('keydown', e => {
      const step = { ArrowLeft: [-0.16, 0], ArrowRight: [0.16, 0], ArrowUp: [0, 0.12], ArrowDown: [0, -0.12] }[e.key];
      if (step) { this.goal.az += step[0]; this.goal.el = clamp(this.goal.el + step[1], this.opt.elMin, this.opt.elMax); }
      else if (e.key === '+' || e.key === '=') this.zoomBy(1.15);
      else if (e.key === '-') this.zoomBy(1 / 1.15);
      else return;
      e.preventDefault();
      if (opt.onGrab) opt.onGrab();
      this.idle = 0; stage.wake();
    });
  }
  gap() { const [a, b] = [...this.pts.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); }
  zoomBy(f) { this.goal.mag = clamp(this.goal.mag * f, 1 / this.opt.max, 1 / this.opt.min); this.idle = 0; this.s.wake(); }
  to(v) {
    const g = this.goal;
    if (v.az !== undefined) g.az = v.az + Math.round((this.az - v.az) / (2 * Math.PI)) * 2 * Math.PI;
    if (v.el !== undefined) g.el = v.el;
    if (v.dist !== undefined) g.dist = v.dist;
    if (v.mag !== undefined) g.mag = v.mag;
    if (v.target) g.target.set(...v.target);
    this.k = 3.6; this.s.wake();
  }
  update(dt) {
    this.idle += dt;
    const g = this.goal, k = this.k;
    if (this.spin && !this.drag && this.idle > 1.4) g.az += this.spin * dt;
    const o = [this.az, this.el, this.mag, this.dist, this.target.x, this.target.y, this.target.z];
    this.az = damp(this.az, g.az, k, dt); this.el = damp(this.el, g.el, k, dt);
    this.mag = damp(this.mag, g.mag, k, dt); this.dist = damp(this.dist, g.dist, k, dt);
    this.target.lerp(g.target, 1 - Math.exp(-k * dt));
    const n = [this.az, this.el, this.mag, this.dist, this.target.x, this.target.y, this.target.z];
    return this.drag || (this.spin !== 0) || n.some((x, i) => Math.abs(x - o[i]) > 2e-5);
  }
  place(cam, aspect, need = 1) {
    const d = this.dist / this.mag * Math.max(1, need / aspect), c = Math.cos(this.el);
    cam.position.set(this.target.x + Math.sin(this.az) * c * d, this.target.y + Math.sin(this.el) * d, this.target.z + Math.cos(this.az) * c * d);
    cam.lookAt(this.target);
  }
}

/* ------------------------------------------------------------------
   Assets
   ------------------------------------------------------------------ */
const once = fn => { let p; return (...a) => p || (p = fn(...a)); };
async function bytes(path, onp) {
  const r = await fetch(url(path));
  if (!r.ok) throw new Error(path + ' ' + r.status);
  const total = +r.headers.get('content-length') || 0;
  if (!onp || !total || !r.body) return r.arrayBuffer();
  const rd = r.body.getReader(), out = [];
  let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; out.push(value); n += value.length; onp(Math.min(1, n / total)); }
  const all = new Uint8Array(n); let i = 0;
  for (const c of out) { all.set(c, i); i += c.length; }
  return all.buffer;
}
const gltf = new GLTFLoader();
gltf.setMeshoptDecoder(MeshoptDecoder);
const glb = (name, onp) => bytes('models/neuroboost/' + name + '.glb', onp).then(b => gltf.parseAsync(b, ''));
const deviceFile = once(onp => glb('device', onp));
const castFile = once(onp => glb('cast', onp));
const structureFile = once(onp => glb('structures', onp));
const clinicFile = once(onp => glb('clinic', onp));

/* Images are stored losslessly: median-edge prediction + deflate. */
function unpack(buf, w, h, d) {
  const a = inflateSync(new Uint8Array(buf)), row = w, n = w * h;
  for (let z = 0; z < d; z++) for (let y = 0, i = z * n; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const L = x ? a[i - 1] : 0, U = y ? a[i - row] : 0, C = x && y ? a[i - row - 1] : 0;
    const lo = L < U ? L : U, hi = L < U ? U : L;
    a[i] = a[i] + (C >= hi ? lo : C <= lo ? hi : L + U - C);
  }
  return a;
}
const texSetup = (t, filter) => { t.minFilter = t.magFilter = filter; t.wrapS = t.wrapT = ClampToEdgeWrapping; t.generateMipmaps = false; t.unpackAlignment = 1; t.colorSpace = NoColorSpace; t.needsUpdate = true; return t; };
/* R low-field input, G FieldWorld output, B acquired 3 T reference; one texture per sequence */
const sequences = once(async () => {
  const a = unpack(await bytes('data/neuroboost/sequences.bin'), 192, 192, 9), n = 192 * 192;
  return [0, 1, 2].map(s => {
    const px = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) px[i * 4 + c] = a[(c * 3 + s) * n + i]; px[i * 4 + 3] = 255; }
    return { px, tex: texSetup(new DataTexture(px, 192, 192, RGBAFormat, UnsignedByteType), LinearFilter) };
  });
});
const VOL = { w: 145, h: 176, d: 143, x0: 24, y0: 8, z0: 7 };
const volume = once(async onp => {
  const { w, h, d } = VOL, n = w * h * d;
  const a = unpack(await bytes('data/neuroboost/t2-volume.bin', onp), w, h, d * 2);
  const rg = new Uint8Array(n * 2);
  for (let i = 0; i < n; i++) { rg[i * 2] = a[i]; rg[i * 2 + 1] = a[n + i]; }
  const t = texSetup(new Data3DTexture(rg, w, h, d), LinearFilter);
  t.format = RGFormat; t.wrapR = ClampToEdgeWrapping;
  return t;
});
const labels = once(async () => {
  const { w, h, d } = VOL, a = inflateSync(new Uint8Array(await bytes('data/neuroboost/t2-labels.bin')));
  const t = texSetup(new Data3DTexture(a, w, h, d), NearestFilter);
  t.format = RedFormat; t.wrapR = ClampToEdgeWrapping;
  return { a, tex: t };
});

/* ------------------------------------------------------------------
   Image shader shared by the comparison, the segmentation slice and the 3D cut.
   All sources go through the same Catmull-Rom interpolation and display gain.
   ------------------------------------------------------------------ */
const IMG_VERT = 'out vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const IMG_FRAG = `
precision highp float;precision highp sampler3D;
in vec2 q;out vec4 o;
uniform sampler2D seq;uniform sampler3D vol;uniform sampler3D lab;uniform sampler2D pal;
uniform bool volumetric,cutout;uniform vec3 org,du,dv,vsize;
uniform vec2 res;uniform vec4 win;uniform float split,gain,tint,soft;uniform vec3 chA,chB;
vec3 tap(vec2 t){return volumetric?vec3(texture(vol,(org+du*t.x+dv*t.y)/vsize).rg,0.):texture(seq,t/res).rgb;}
vec3 cubic(vec2 t){
  vec2 c=floor(t-.5)+.5,f=t-c;
  vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f);
  vec2 w=w1+w2,m=c+w2/w,a=c-1.,b=c+2.;
  vec3 s=tap(vec2(m.x,a.y))*w.x*w0.y+tap(vec2(a.x,m.y))*w0.x*w.y+tap(m)*w.x*w.y+tap(vec2(b.x,m.y))*w3.x*w.y+tap(vec2(m.x,b.y))*w.x*w3.y;
  float k=w.x*w0.y+w0.x*w.y+w.x*w.y+w3.x*w.y+w.x*w3.y;
  return clamp(s/k,0.,1.);
}
int tag(vec2 c){return int(texelFetch(lab,ivec3(org+du*c.x+dv*c.y),0).r*255.+.5);}
vec4 spline(float f){float g=1.-f;return vec4(g*g*g,4.-6.*f*f+3.*f*f*f,4.-6.*g*g+3.*g*g*g,f*f*f)/6.;}
// The label with the largest smoothed weight wins, so borders curve instead of stepping.
vec4 region(vec2 t){
  vec2 c=floor(t-.5)+.5,f=t-c;vec4 wx=spline(f.x),wy=spline(f.y);
  int l[16];float w[16];float occ=0.;
  for(int i=0;i<16;i++){int x=i&3,y=i>>2;l[i]=tag(c+vec2(x-1,y-1));w[i]=wx[x]*wy[y];occ+=l[i]>0?w[i]:0.;}
  float w1=-1.,w2=-1.;int l1=0,l2=0;
  for(int j=0;j<4;j++){
    int q=l[5+(j&1)+(j>>1)*4];if(q==l1&&w1>=0.||q==l2&&w2>=0.)continue;
    float s=0.;for(int i=0;i<16;i++)s+=l[i]==q?w[i]:0.;
    if(s>w1){w2=w1;l2=l1;w1=s;l1=q;}else if(s>w2){w2=s;l2=q;}
  }
  vec4 p=texelFetch(pal,ivec2(l1,0),0),n=w2<0.?p:texelFetch(pal,ivec2(l2,0),0);
  float k=w2<0.?1.:smoothstep(-soft,soft,w1-w2);
  vec4 m=mix(vec4(n.rgb*n.a,n.a),vec4(p.rgb*p.a,p.a),k);
  return vec4(m.rgb/max(m.a,1e-4),cutout?mix(-1.,m.a,step(.4,occ)):m.a);
}
void main(){
  vec2 uv=win.xy+q*win.zw;
  if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.){o=vec4(0.,0.,0.,1.);return;}
  vec2 t=uv*res;vec3 s=cubic(t);
  float g=min(1.,dot(s,q.x<split?chA:chB)*gain);
  vec3 c=vec3(g);
  if(tint>0.||cutout){
    vec4 r=region(t);
    if(cutout&&r.a<0.)discard;
    c=mix(c,r.rgb*(.34+.9*g),max(0.,r.a)*tint);
  }
  o=vec4(c,1.);
}`;
const CH = { input: [1, 0, 0], ai: [0, 1, 0], ref: [0, 0, 1] };
function imageMaterial(extra) {
  return new ShaderMaterial({
    glslVersion: GLSL3, vertexShader: IMG_VERT, fragmentShader: IMG_FRAG, toneMapped: false, side: DoubleSide,
    uniforms: Object.assign({
      seq: { value: null }, vol: { value: null }, lab: { value: null }, pal: { value: null },
      volumetric: { value: false }, cutout: { value: false },
      org: { value: new Vector3() }, du: { value: new Vector3(1, 0, 0) }, dv: { value: new Vector3(0, 1, 0) }, vsize: { value: new Vector3(VOL.w, VOL.h, VOL.d) },
      res: { value: new Vector2(192, 192) }, win: { value: new Vector4(0, 0, 1, 1) },
      split: { value: 1 }, gain: { value: 1 }, tint: { value: 0 }, soft: { value: 0.12 },
      chA: { value: new Vector3(1, 0, 0) }, chB: { value: new Vector3(0, 1, 0) }
    }, extra || {})
  });
}
/* Point the shader at one plane of the T2 volume. v runs top to bottom on screen. */
const PLANES = {
  axial: { n: VOL.d, res: [VOL.w, VOL.h], set: (u, i) => { u.org.value.set(0, 0, i + 0.5); u.du.value.set(1, 0, 0); u.dv.value.set(0, 1, 0); } },
  coronal: { n: VOL.h, res: [VOL.w, VOL.d], set: (u, i) => { u.org.value.set(0, i + 0.5, VOL.d); u.du.value.set(1, 0, 0); u.dv.value.set(0, 0, -1); } },
  sagittal: { n: VOL.w, res: [VOL.h, VOL.d], set: (u, i) => { u.org.value.set(i + 0.5, 0, VOL.d); u.du.value.set(0, 1, 0); u.dv.value.set(0, 0, -1); } }
};
const flat = new OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0, 2);
flat.position.z = 1;
function flatScene(material) {
  const g = new PlaneGeometry(1, 1), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); // image rows run downwards
  const s = new Scene(); s.add(new Mesh(g, material)); return s;
}

/* ------------------------------------------------------------------
   Device
   ------------------------------------------------------------------ */
/* Each part fades (dithered) and dims through shared uniforms, so any part can be isolated. */
function partMaterial(src, u) {
  const m = src.clone();
  m.envMapIntensity = 1;
  if (/^satin|^graphite/.test(src.name)) { m.roughness = Math.max(0.36, src.roughness); m.color.multiplyScalar(1.15); }
  if (src.name === 'Cut graphite') { m.roughness = 0.52; m.metalness = 0.5; m.color.multiplyScalar(0.7); m.envMapIntensity = 0.4; }
  if (/^air_(case|shroud|plate|layer|resin|fin|rotor|blade|motor|finlip)/.test(src.name)) { m.color.multiplyScalar(1.45); m.envMapIntensity = 1.2; }
  if (/^io_(shell|face|key|ring)/.test(src.name)) { m.color.multiplyScalar(1.6); m.envMapIntensity = 1.4; }
  if (src.name === 'Qichuang') m.color.setRGB(0.03, 0.24, 0.92);
  if (src.name === 'Era') m.color.setRGB(0.95, 0.24, 0.035);
  if (/^(Qichuang|Era|cobalt|tangerine)$/.test(src.name)) { m.metalness = 0; m.roughness = 0.6; m.envMapIntensity = 0.2; m.emissive.copy(m.color); m.emissiveIntensity = 0.45; m.toneMapped = false; }
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uFade,uDim,uGlow;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif(uFade<.999&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>=uFade)discard;')
      .replace('#include <opaque_fragment>', 'outgoingLight*=uDim;outgoingLight+=uGlow*vec3(.2,.42,1.)*pow(1.-saturate(dot(normal,normalize(vViewPosition))),2.6);\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'nx-part';
  return m;
}
const MM = 0.001;
/* how far each part travels (mm) and when it moves as the slider goes 0 → 1 */
const TRAVEL = {
  cover: { d: [0, 112, 0], t: [0, 0.6] },
  fans: { d: [0, 58, 0], t: [0.22, 0.82] },
  heatsink: { d: [0, 24, 0], t: [0.32, 0.9] },
  board: { d: [0, -16, 0], t: [0.42, 1] },
  base: { d: [0, -56, 0], t: [0.16, 0.76] },
  grille: { d: [0, -6, 62], t: [0.04, 0.58] },
  rear: { d: [0, 8, -58], t: [0.08, 0.64] }
};
function makeDevice(file) {
  const rootG = new Group(), parts = {};
  for (const name of Object.keys(TRAVEL)) {
    const u = { uFade: { value: 1 }, uDim: { value: 1 }, uGlow: { value: 0 } };
    const g = new Group(); g.name = name;
    parts[name] = { g, u, fade: 1, dim: 1, glow: 0, mats: new Map(), rotors: [] };
    rootG.add(g);
  }
  const copy = (id, owner, pivot) => {
    const src = file.scene.getObjectByName(id), p = parts[owner];
    src.updateWorldMatrix(true, true);
    const holder = new Group();
    src.traverse(o => {
      if (!o.isMesh) return;
      let m = p.mats.get(o.material.name);
      if (!m) { m = partMaterial(o.material, p.u); p.mats.set(o.material.name, m); }
      const c = new Mesh(o.geometry, m);
      c.applyMatrix4(o.matrixWorld);
      if (pivot) c.position.sub(pivot);
      c.updateMatrix(); c.matrixAutoUpdate = false;
      holder.add(c);
    });
    if (pivot) { holder.position.copy(pivot); p.rotors.push(holder); }
    p.g.add(holder);
  };
  ['cover', 'fans', 'heatsink', 'board', 'base', 'grille', 'rear'].forEach(n => copy(n, n));
  copy('rotorL', 'fans', new Vector3(-0.0412, 0, 0.0345));
  copy('rotorR', 'fans', new Vector3(0.0293, 0, 0.0345));
  const boxes = {};
  for (const k in parts) { const b = new Box3().setFromObject(parts[k].g); boxes[k] = b; }
  return {
    root: rootG, parts, boxes,
    explode(e) { for (const k in TRAVEL) { const { d, t } = TRAVEL[k], s = ease(t[0], t[1], e) * MM; parts[k].g.position.set(d[0] * s, d[1] * s, d[2] * s); } },
    spin(a) { parts.fans.rotors.forEach(r => { r.rotation.y = a; }); },
    style(dt, goal) { // goal(name) → {fade, dim, glow}
      let moving = false;
      for (const k in parts) {
        const p = parts[k], g = goal(k);
        for (const f of ['fade', 'dim', 'glow']) { const v = damp(p[f], g[f], 6, dt); if (Math.abs(v - p[f]) > 1e-4) moving = true; p[f] = Math.abs(v - g[f]) < 0.004 ? g[f] : v; }
        p.u.uFade.value = p.fade; p.u.uDim.value = p.dim; p.u.uGlow.value = p.glow; p.g.visible = p.fade > 0.01;
      }
      return moving;
    }
  };
}
function lights(scene, k = 1) {
  scene.environment = hub.env;
  const a = new DirectionalLight(0xdfeaff, 1.5 * k), b = new DirectionalLight(0xff9a66, 0.55 * k);
  a.position.set(-3, 5, 4); b.position.set(4, 1.5, -2);
  scene.add(a, b);
  return scene;
}
/* keep the softboxes to the camera's left as the view turns, the way a turntable shoot does */
function turnLight(scene, az) { scene.environmentRotation.y = az * 0.86; }
const glowTexture = once(() => {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'), r = g.createRadialGradient(128, 128, 10, 128, 128, 128);
  r.addColorStop(0, 'rgba(0,0,0,.9)'); r.addColorStop(0.45, 'rgba(0,0,0,.55)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 256, 256);
  return new CanvasTexture(c);
});
function shadow(w, d, y) {
  const m = new Mesh(new PlaneGeometry(w, d), new MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, toneMapped: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = y; m.renderOrder = -1; return m;
}

/* ------------------------------------------------------------------
   Anatomical cast from the film: twelve slabs, the seventh is the orange slice
   ------------------------------------------------------------------ */
function castMaterial(rgb, warm) {
  const m = new MeshPhysicalMaterial({ color: new Color(...rgb), metalness: 0.15, roughness: 0.26, clearcoat: 0.8, clearcoatRoughness: 0.12, envMapIntensity: warm ? 0.9 : 1.1 });
  // The flat cut faces are found from the triangle itself, shaded dead flat and kept matte;
  // otherwise each one mirrors the whole overhead softbox.
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj,vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj=position;vUp=normalMatrix*vec3(0.,1.,0.);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj,vUp;')
      .replace('#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>\nvec3 tri=normalize(cross(dFdx(vObj),dFdy(vObj)));float flatCut=smoothstep(.94,.99,abs(tri.y));\nvec3 capN=normalize(vUp);capN*=sign(dot(capN,normalize(vViewPosition)));normal=normalize(mix(normal,capN,flatCut));clearcoatNormal=normal;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nfloat matte=1.-.9*flatCut;reflectedLight.indirectSpecular*=matte;reflectedLight.directSpecular*=matte;clearcoatSpecularIndirect*=matte;clearcoatSpecularDirect*=matte;reflectedLight.indirectDiffuse*=1.+.7*flatCut;');
  };
  m.customProgramCacheKey = () => 'nx-cast';
  return m;
}
function makeCast(file) {
  const g = new Group(), slabs = [];
  for (let i = 1; i <= 12; i++) {
    const src = file.scene.getObjectByName('slice' + String(i).padStart(2, '0'));
    src.updateWorldMatrix(true, true);
    const k = (i - 1) / 11, f = i - 7, holder = new Group();
    const mat = f === 0 ? castMaterial([0.93, 0.15, 0.01], true) : castMaterial([0.016 + k * 0.02, 0.085 + k * 0.13, 0.24 + k * 0.24]);
    src.traverse(o => { if (o.isMesh) { const m = new Mesh(o.geometry, mat); m.applyMatrix4(o.matrixWorld); holder.add(m); } });
    if (f === 0) holder.scale.y = 0.28;
    slabs.push({ f, holder }); g.add(holder);
  }
  return {
    root: g,
    open(u) {
      for (const { f, holder } of slabs) {
        const s = Math.sign(f), a = (0.043 * Math.sin(f * 0.53) - 0.022 * f) * (0.21 + u * 0.6);
        holder.position.y = (f * (0.21 + 1.5 * u) + s * (1.4 + 19 * u)) * MM;
        holder.rotation.y = a;
      }
    }
  };
}
/* a flat MRI section that sits on the cast, in the cast's own millimetre frame */
function sectionMesh(mat, w, h, x0, y0) {
  const g = new PlaneGeometry(w * MM, h * MM);
  g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  const m = new Mesh(g, mat);
  m.position.set((x0 + w / 2 - 96) * MM, 0, (y0 + h / 2 - 96) * MM);
  return m;
}

/* ==================================================================
   00 Hero
   ================================================================== */
class Hero extends Stage {
  async load(onp) {
    let a = 0, b = 0; const tick = () => onp((a * 1.3 + b * 0.5) / 1.8);
    const [d, c, seq] = await Promise.all([deviceFile(p => { a = p; tick(); }), castFile(p => { b = p; tick(); }), sequences()]);
    const s = this.scene = lights(new Scene());
    this.cam = new PerspectiveCamera(24, 1, 0.05, 10);
    this.pivot = new Group(); s.add(this.pivot);
    this.dev = makeDevice(d); this.dev.root.position.y = -0.105; this.pivot.add(this.dev.root);
    this.cast = makeCast(c); this.cast.root.position.y = 0.062; this.cast.root.rotation.y = Math.PI; this.pivot.add(this.cast.root);
    const mat = imageMaterial(); mat.uniforms.seq.value = seq[2].tex; mat.uniforms.chA.value.set(...CH.ai);
    // trim to the brain: everything the display mask left at zero is cut away
    mat.fragmentShader = IMG_FRAG.replace('o=vec4(0.,0.,0.,1.);return;', 'discard;').replace('o=vec4(c,1.);', 'float e=max(s.r,max(s.g,s.b));o=vec4(min(vec3(1.),c*1.45),smoothstep(.03,.1,e));');
    mat.transparent = true; this.slice = sectionMesh(mat, 192, 192, 0, 0); this.slice.position.y = 0.0019; this.cast.root.add(this.slice);
    this.pivot.add(shadow(0.34, 0.34, -0.134));
    this.orbit = new Orbit(this, { az: -0.62, el: 0.34, dist: 1.0, elMin: -0.12, elMax: 1.15, zoom: false });
    this.orbit.spin = calm ? 0 : 0.16;
    this.t = 0; this.intro = calm ? 1 : 0;
    addEventListener('scroll', () => { if (this.visible) this.wake(); }, { passive: true });
  }
  update(dt) {
    this.t += dt; this.intro = damp(this.intro, 1, 1.5, dt);
    const p = clamp(scrollY / Math.max(1, this.el.offsetHeight * 0.8));
    this.p = damp(this.p || 0, p, 7, dt);
    const breathe = calm ? 0.5 : 0.42 + 0.12 * Math.sin(this.t * 0.7 - 1.2);
    this.cast.open(breathe * this.intro + this.p * 0.7);
    this.dev.spin(this.t * 3);
    this.orbit.update(dt);
    return !calm || Math.abs(this.p - p) > 1e-3 || this.orbit.drag || this.orbit.idle < 1;
  }
  draw(gl, w, h) {
    const wide = this.w > 960, a = w / h;
    this.cam.aspect = a;
    this.orbit.target.set(0, 0.012 + this.p * 0.02, 0);
    const el = this.orbit.el; this.orbit.el = el + this.p * 0.34;
    this.orbit.place(this.cam, a, 0.78); this.orbit.el = el;
    if (wide) this.cam.setViewOffset(w, h, -w * 0.205, 0, w, h); else this.cam.clearViewOffset();
    this.cam.updateProjectionMatrix();
    turnLight(this.scene, this.orbit.az);
    hub.view(this.scene, this.cam, 0, 0, w, h, h);
  }
}

/* ==================================================================
   01 Take it apart
   ================================================================== */
const PARTS = [
  { id: 'cover', name: ['上盖', 'Cover'], text: ['缎面石墨色机盖。对角两组蓝橙弧线取自公司 logo 的轨道，中间是双色字标。', 'Satin graphite lid. The blue and orange arcs come from the orbits in our logo, with the two-tone wordmark between them.'], az: -0.7, el: 0.78, dist: 0.62 },
  { id: 'fans', name: ['双离心风扇', 'Twin blowers'], text: ['两只离心风扇并排，从中心吸风，把热量吹向后部鳍片。', 'Two centrifugal blowers sit side by side. They draw air in at the hub and push it through the fins at the back.'], az: 0.3, el: 0.95, dist: 0.5 },
  { id: 'heatsink', name: ['散热模组', 'Thermal module'], text: ['导热底座贴着芯片，热量传到一整排排风鳍片，再由风扇带出机箱。', 'A conductive base sits on the chip and carries heat into a full row of exhaust fins.'], az: 2.75, el: 0.62, dist: 0.56 },
  { id: 'board', name: ['主板与 GB10', 'Board and GB10'], text: ['NVIDIA GB10 Grace Blackwell 平台。FieldWorld 模型在这里本地推理，图像不用离开医院。', 'The NVIDIA GB10 Grace Blackwell platform. FieldWorld runs here, locally, so images stay inside the hospital.'], az: -0.22, el: 1.0, dist: 0.44, at: [0.012, 0, 0.0] },
  { id: 'grille', name: ['前格栅', 'Front grille'], text: ['斜向长孔排成四行，为内部风扇进风。', 'Four rows of slanted slots feed air to the blowers inside.'], az: -0.42, el: 0.22, dist: 0.5 },
  { id: 'rear', name: ['后面板', 'Rear panel'], text: ['电源键、四个 USB-C、HDMI、网口和两个高速光口的排布。', 'Power button, four USB-C ports, HDMI, Ethernet and two high-speed QSFP cages.'], az: 2.82, el: 0.3, dist: 0.48 },
  { id: 'base', name: ['底壳', 'Base'], text: ['承托主板，与上盖和前后面板扣合成完整机身。', 'Carries the board and closes the body together with the lid and end panels.'], az: -0.5, el: 0.62, dist: 0.6 }
];
const HOME = { az: -0.6, el: 0.36, dist: 0.9, target: [0, 0.018, 0], mag: 1 };
class Teardown extends Stage {
  constructor(el) {
    super(el);
    this.e = 0; this.goalE = 1; this.sel = null; this.hover = null; this.play = false; this.angle = 0; this.tPlay = 0;
    const list = $('#nx-parts');
    list.innerHTML = PARTS.map((p, i) => `<li><button type="button" aria-pressed="false" data-part="${p.id}"><i>${i + 1}</i><span data-en="${p.name[1]}">${p.name[0]}</span></button></li>`).join('');
    const dots = $('.nx-dots', el);
    dots.innerHTML = PARTS.map((p, i) => `<button type="button" tabindex="-1" aria-hidden="true" data-part="${p.id}">${i + 1}</button>`).join('');
    this.dots = $$('button', dots);
    const pick = e => { const b = e.target.closest('[data-part]'); if (b) this.select(this.sel === b.dataset.part ? null : b.dataset.part); };
    list.addEventListener('click', pick); dots.addEventListener('click', pick);
    for (const box of [list, dots]) {
      box.addEventListener('pointerover', e => { const b = e.target.closest('[data-part]'); if (b && e.pointerType === 'mouse') { this.hover = b.dataset.part; this.wake(); } });
      box.addEventListener('pointerout', () => { this.hover = null; this.wake(); });
    }
    this.range = $('#nx-explode');
    this.range.addEventListener('input', () => { this.setPlay(false); if (this.sel) this.select(null); this.goalE = this.range.value / 1000; this.paintRange(); this.wake(); });
    $('#nx-play').addEventListener('click', () => this.setPlay(!this.play));
    $('#nx-spin').addEventListener('click', () => { this.auto = !this.auto; this.syncSpin(); });
    $('#nx-home').addEventListener('click', () => this.home());
    $('.nx-back').addEventListener('click', () => this.home());
    $('[data-zoom="in"]', el).addEventListener('click', () => this.orbit && this.orbit.zoomBy(1.28));
    $('[data-zoom="out"]', el).addEventListener('click', () => this.orbit && this.orbit.zoomBy(1 / 1.28));
    this.auto = !calm; this.paintRange();
    onLang(() => this.info());
  }
  async load(onp) {
    const d = await deviceFile(onp);
    const s = this.scene = lights(new Scene());
    this.cam = new PerspectiveCamera(24, 1, 0.05, 10);
    this.dev = makeDevice(d); s.add(this.dev.root);
    this.floor = shadow(0.5, 0.5, -0.1); s.add(this.floor);
    this.ray = new Raycaster(); this.proxies = [];
    for (const p of PARTS) { // coarse boxes stand in for the detailed meshes when picking
      const b = this.dev.boxes[p.id], size = b.getSize(new Vector3()), m = new Mesh(new BoxGeometry(size.x, size.y, size.z), new MeshBasicMaterial({ visible: false }));
      b.getCenter(m.position); m.userData.part = p.id; this.dev.parts[p.id].g.add(m); this.proxies.push(m);
    }
    this.orbit = new Orbit(this, Object.assign({ elMin: -0.3, elMax: 1.45, onGrab: () => {}, onTap: e => this.tap(e), onReset: () => this.home() }, HOME));
    this.syncSpin();
    this.canvas.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || e.buttons) return;
      const h = this.hit(e); if (h !== this.hover) { this.hover = h; this.canvas.style.cursor = h ? 'pointer' : ''; this.wake(); }
    });
    this.canvas.addEventListener('pointerleave', () => { this.hover = null; this.wake(); });
  }
  hit(e) {
    const b = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), this.cam);
    const h = this.ray.intersectObjects(this.proxies.filter(m => this.dev.parts[m.userData.part].fade > 0.5))[0];
    return h ? h.object.userData.part : null;
  }
  tap(e) { const h = this.hit(e); if (h && h !== this.sel) this.select(h); else if (!h && this.sel) this.select(null); }
  syncSpin() { press($('#nx-spin'), this.auto); if (this.orbit) { this.orbit.spin = this.auto && !this.sel ? 0.2 : 0; this.wake(); } }
  setPlay(on) {
    this.play = on; press($('#nx-play'), on); this.el.classList.toggle('is-playing', on);
    if (on) { if (this.sel) this.select(null); this.tPlay = this.goalE > 0.5 ? 0 : 4.4; }
    this.wake();
  }
  home() { this.setPlay(false); this.select(null); this.goalE = 1; this.paintRange(); if (this.orbit) this.orbit.to(HOME); }
  select(id) {
    this.sel = id;
    $$('[data-part]', this.el.parentElement).forEach(b => press(b, b.dataset.part === id));
    if (id) { this.setPlayQuiet(); this.goalE = 1; this.paintRange(); }
    if (this.orbit) {
      const p = PARTS.find(x => x.id === id);
      if (p) {
        const c = this.dev.boxes[id].getCenter(new Vector3()), d = TRAVEL[id].d, at = p.at || [0, 0, 0];
        this.orbit.to({ az: p.az, el: p.el, dist: p.dist * 1.12, mag: 1, target: [c.x + d[0] * MM + at[0], c.y + d[1] * MM + at[1], c.z + d[2] * MM + at[2]] });
      } else this.orbit.to(HOME);
    }
    this.syncSpin(); this.info(); this.wake();
  }
  setPlayQuiet() { this.play = false; press($('#nx-play'), false); this.el.classList.remove('is-playing'); }
  info() {
    const p = PARTS.find(x => x.id === this.sel), box = $('#nx-info');
    if (!box) return;
    $('h3', box).textContent = p ? tr(p.name) : tr(['整机', 'The whole unit']);
    $('p', box).textContent = p ? tr(p.text) : tr(['七个部件，从上盖到底壳。点列表或直接点模型，单独看某一件。', 'Seven parts, from lid to base. Pick one from the list, or tap it on the model.']);
    $('.nx-back', box).hidden = !p;
  }
  paintRange() { this.range.value = Math.round(this.goalE * 1000); this.range.style.setProperty('--v', this.goalE); }
  goalFor(k) {
    const order = ['base', 'board', 'heatsink', 'fans', 'cover'], sel = this.sel;
    if (!sel) return { fade: 1, dim: this.hover && this.hover !== k ? 0.55 : 1, glow: this.hover === k ? 0.5 : 0 };
    if (sel === k) return { fade: 1, dim: 1.08, glow: 0 };
    // clear whatever would sit between the camera and the chosen part
    const end = sel === 'rear' || sel === 'grille';
    const hide = k === 'grille' || k === 'rear' || (end ? k !== 'base' && k !== 'board' : order.indexOf(k) > order.indexOf(sel));
    return { fade: hide ? 0 : 1, dim: 0.22, glow: this.hover === k ? 0.5 : 0 };
  }
  update(dt) {
    if (this.play) {
      this.tPlay += dt; const t = this.tPlay % 8.8; // close, rest, open, rest
      this.goalE = t < 4.4 ? 1 - ease(0.4, 3.4, t) : ease(4.9, 8.0, t);
      this.paintRange();
    }
    const e0 = this.e; this.e = this.play ? this.goalE : damp(this.e, this.goalE, 4.5, dt);
    this.dev.explode(this.e);
    const fan = (this.play || this.sel === 'fans' || this.auto) && !calm;
    if (fan) { this.angle += dt * (this.sel === 'fans' ? 5 : 3.2); this.dev.spin(this.angle); }
    const st = this.dev.style(dt, k => this.goalFor(k));
    this.floor.position.y = -0.03 - 0.06 * this.e;
    const cam = this.orbit.update(dt);
    return this.play || st || cam || Math.abs(this.e - e0) > 1e-5 || (fan && this.sel !== null && this.sel === 'fans');
  }
  draw(gl, w, h) {
    const a = w / h, wide = this.w > 900, k = this.k;
    this.cam.aspect = a;
    const d = this.orbit.dist; if (!this.sel) this.orbit.dist = d * mix(0.74, 1, ease(0, 1, this.e)); // the closed box fills the same frame
    this.orbit.place(this.cam, a, 0.98); this.orbit.dist = d;
    if (wide) this.cam.setViewOffset(w, h, -w * 0.06, 0, w, h); else this.cam.clearViewOffset();
    this.cam.updateProjectionMatrix();
    turnLight(this.scene, this.orbit.az);
    hub.view(this.scene, this.cam, 0, 0, w, h, h);
    const v = new Vector3(), show = !this.sel && this.e > 0.55 ? 1 : 0;
    PARTS.forEach((p, i) => {
      const b = this.dev.boxes[p.id], g = this.dev.parts[p.id].g.position, right = (Math.cos(this.orbit.az) >= 0) !== (p.id === 'base' || p.id === 'rear') ? b.max.x : b.min.x;
      v.set(right * 0.98 + g.x, (b.min.y + b.max.y) / 2 + g.y, (p.id === 'grille' ? b.max.z : p.id === 'rear' ? b.min.z : (b.min.z + b.max.z) / 2) + g.z).project(this.cam);
      const s = this.dots[i].style;
      s.transform = `translate(${((v.x + 1) / 2 * w / k).toFixed(1)}px,${((1 - v.y) / 2 * h / k).toFixed(1)}px)`; s.opacity = show; s.pointerEvents = show && !touch ? 'auto' : 'none'; // fingers use the list or tap the model, so dots never block a pinch
      this.dots[i].classList.toggle('is-on', this.hover === p.id);
    });
  }
}

/* ==================================================================
   02 Compare
   ================================================================== */
const SEQ = {
  flair: { i: 0, name: '50 mT · FLAIR', gain: 1, roi: [0.5, 0.49], note: ['FLAIR 会压低脑脊液信号。放大后看侧脑室边缘和脑沟：左边的颗粒噪声在生成图里明显减少。', 'FLAIR suppresses fluid. Zoom in on the ventricle edges and the sulci: the grain on the left is much reduced in the generated image.'] },
  t1: { i: 1, name: '50 mT · T1', gain: 1.5, roi: [0.5, 0.47], note: ['输入的灰质和白质几乎分不开，生成图里两者重新拉开。三幅图都用了同样的 1.5 倍显示增益。', 'Grey and white matter barely separate in the input and come apart again in the output. All three views share the same 1.5× display gain.'] },
  t2: { i: 2, name: '64 mT · T2', gain: 1, roi: [0.48, 0.44], note: ['沿着脑室和外侧的亮线看。把右侧换成“3 T 实采”，可以检查 AI 画出的细节在真实扫描里是否存在。', 'Follow the ventricles and the bright lines at the edge. Switch the right side to “Acquired 3 T” to check whether the detail is there in a real scan.'] },
  vol: { i: 2, name: '64 mT · T2', gain: 1, roi: [0.5, 0.5], volume: true, note: ['同一例的整个脑部，可按三个方向逐层翻看。3 T 实采参考只提供了单层，这里只比较输入和生成图。', 'The whole brain from the same case, slice by slice in three directions. The 3 T reference was supplied for one slice only, so this view compares input and output.'] }
};
const SRC = { input: ['低场输入', 'Low-field input'], ai: ['AI 生成', 'AI-generated'], ref: ['3 T 实采', 'Acquired 3 T'] };
class Compare extends Stage {
  constructor(el) {
    super(el);
    Object.assign(this, { seq: 't2', mode: 'wipe', left: 'input', right: 'ai', split: 0.5, splitGoal: 0.5, zoom: 1, zoomGoal: 1, c: [0.5, 0.5], cGoal: [0.5, 0.5], plane: 'axial', slice: 76, hinted: calm });
    this.panel = $('#nx-lab-panel'); this.bar = $('.nx-divider', el); this.tags = $$('.nx-tag', el);
    this.panel.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const d = b.dataset;
      if (d.seq) this.setSeq(d.seq);
      if (d.mode) {
        this.mode = d.mode;
        // stacked rows on a phone are too short for a whole slice, so open them on the detail
        if (d.mode === 'grid' && this.w < 620 && this.zoomGoal < 1.1) this.zoomTo(2.5); else this.sync();
      }
      if (d.side) { // keep the two sides different
        const other = d.side === 'left' ? 'right' : 'left';
        if (this[other] === d.src) this[other] = this[d.side];
        this[d.side] = d.src; this.sync();
      }
      if (d.plane) { this.plane = d.plane; this.slice = Math.round(PLANES[d.plane].n * (d.plane === 'axial' ? 0.53 : 0.5)); this.sync(); }
      if (d.zoomto) this.zoomTo(+d.zoomto);
    });
    this.range = $('#nx-slice');
    this.range.addEventListener('input', () => { this.slice = +this.range.value; this.sync(); });
    this.bindPointer();
    onLang(() => this.sync());
  }
  async load(onp) {
    const s = await sequences();
    this.tex = s.map(x => x.tex);
    this.mat = imageMaterial(); this.scene = flatScene(this.mat);
    onp(1);
  }
  setSeq(k) {
    this.seq = k;
    if (SEQ[k].volume) {
      if (this.left === 'ref') this.left = 'input'; if (this.right === 'ref') this.right = this.left === 'ai' ? 'input' : 'ai';
      if (!this.vol) {
        this.el.classList.add('is-waiting');
        volume(p => { $('.nx-wait b', this.el).textContent = Math.round(p * 100) + '%'; }).then(t => { this.vol = t; this.el.classList.remove('is-waiting'); this.wake(); }).catch(() => { this.el.classList.remove('is-waiting'); this.setSeq('t2'); });
      }
    }
    this.sync();
  }
  zoomTo(z, c) { this.zoomGoal = clamp(z, 1, 6); this.cGoal = this.bound(c || (z > 1 ? SEQ[this.seq].roi.slice() : [0.5, 0.5]), this.zoomGoal); this.sync(); }
  bound(c, z) { const r = 0.5 - 0.5 / z; return [clamp(c[0], 0.5 - r - 0.02, 0.5 + r + 0.02), clamp(c[1], 0.5 - r - 0.02, 0.5 + r + 0.02)]; }
  sources() { const v = SEQ[this.seq].volume; return this.mode === 'wipe' ? [this.left, this.right] : v ? ['input', 'ai'] : ['input', 'ai', 'ref']; }
  boxes() { // panels in CSS pixels
    if (this.mode === 'wipe') return [[0, 0, this.w, this.h]];
    const n = this.sources().length, rows = this.w / this.h < 0.95, g = 8;
    return Array.from({ length: n }, (_, i) => rows ? [0, i * (this.h + g) / n, this.w, (this.h + g) / n - g] : [i * (this.w + g) / n, 0, (this.w + g) / n - g, this.h]);
  }
  window(b) { // visible part of the image, in image units
    const spec = SEQ[this.seq].volume ? PLANES[this.plane].res : [192, 192];
    const span = SEQ[this.seq].volume ? 194 : 184; // same millimetres per pixel in every plane
    const fit = Math.min(b[2] / (this.mode === 'wipe' ? span * 0.86 : span * 0.82), b[3] / span) * this.zoom;
    const uw = b[2] / fit / spec[0], uh = b[3] / fit / spec[1];
    const cx = SEQ[this.seq].volume || this.zoom > 1.02 ? this.c[0] : mix(0.5, this.c[0], 0.5), cy = this.c[1];
    return [cx - uw / 2, cy - uh / 2, uw, uh];
  }
  bindPointer() {
    const el = this.el, at = e => { const b = this.canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    const pts = new Map(); let act = null, last = null;
    el.addEventListener('pointerdown', e => {
      if (e.button || e.target.closest('button')) return;
      pts.set(e.pointerId, at(e)); last = at(e); this.hinted = true;
      const near = this.mode === 'wipe' && (e.target.closest('.nx-divider') || Math.abs(last[0] / this.w - this.split) * this.w < 26);
      act = near || (this.mode === 'wipe' && this.zoomGoal <= 1.01) ? 'split' : 'pan';
      if (act === 'split') { this.splitGoal = clamp(last[0] / this.w, 0.02, 0.98); if (near) this.grab = last[0] / this.w - this.split; else this.grab = 0; this.splitGoal -= this.grab; }
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* pointer already gone */ }
      el.classList.add('is-dragging'); this.wake();
    });
    el.addEventListener('pointermove', e => {
      const p = at(e);
      if (this.mode === 'grid' && e.pointerType === 'mouse') { this.cross = p; this.wake(); }
      if (!pts.has(e.pointerId)) return;
      if (pts.size === 2) {
        const d0 = Math.hypot(...((a, b) => [a[0] - b[0], a[1] - b[1]])(...pts.values())); pts.set(e.pointerId, p);
        const d1 = Math.hypot(...((a, b) => [a[0] - b[0], a[1] - b[1]])(...pts.values()));
        this.zoomGoal = clamp(this.zoomGoal * d1 / Math.max(1, d0), 1, 6); this.cGoal = this.bound(this.cGoal, this.zoomGoal); act = 'pinch'; this.sync(); return;
      }
      pts.set(e.pointerId, p);
      if (act === 'split') { this.splitGoal = clamp(p[0] / this.w - (this.grab || 0), 0.02, 0.98); this.split = this.splitGoal; }
      else if (act === 'pan') {
        const b = this.boxes()[0], win = this.window(b);
        this.cGoal = this.bound([this.cGoal[0] - (p[0] - last[0]) / b[2] * win[2], this.cGoal[1] - (p[1] - last[1]) / b[3] * win[3]], this.zoomGoal); this.c = this.cGoal.slice();
      }
      last = p; this.wake();
    });
    const up = e => { pts.delete(e.pointerId); if (!pts.size) { act = null; el.classList.remove('is-dragging'); } };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', () => { this.cross = null; this.wake(); });
    el.addEventListener('dblclick', e => {
      if (e.target.closest('button')) return;
      if (this.zoomGoal > 1.01) return this.zoomTo(1);
      const p = at(e), b = this.boxes().find(q => p[0] >= q[0] && p[0] <= q[0] + q[2] && p[1] >= q[1] && p[1] <= q[1] + q[3]) || this.boxes()[0], win = this.window(b);
      this.zoomTo(2.5, [win[0] + (p[0] - b[0]) / b[2] * win[2], win[1] + (p[1] - b[1]) / b[3] * win[3]]);
    });
    el.addEventListener('wheel', e => {
      if (!(e.ctrlKey || e.metaKey || this.full)) return;
      e.preventDefault(); this.zoomGoal = clamp(this.zoomGoal * Math.exp(-e.deltaY * (e.ctrlKey ? 0.008 : 0.0016)), 1, 6); this.cGoal = this.bound(this.cGoal, this.zoomGoal); this.sync();
    }, { passive: false });
    this.bar.addEventListener('keydown', e => {
      const d = { ArrowLeft: -0.03, ArrowRight: 0.03, Home: -1, End: 1 }[e.key]; if (!d) return;
      e.preventDefault(); this.hinted = true; this.splitGoal = clamp(this.splitGoal + d, 0.02, 0.98); this.wake();
    });
  }
  show() { // first time in view: sweep the divider once so it reads as movable
    if (this.hinted) return; this.hinted = true; this.split = 0.16; this.splitGoal = 0.82;
    setTimeout(() => { if (this.splitGoal === 0.82) { this.splitGoal = 0.5; this.wake(); } }, 1150);
  }
  sync() {
    const q = SEQ[this.seq], P = this.panel;
    $$('[data-seq]', P).forEach(b => press(b, b.dataset.seq === this.seq));
    $$('[data-mode]', P).forEach(b => press(b, b.dataset.mode === this.mode));
    $$('[data-side]', P).forEach(b => { press(b, this[b.dataset.side] === b.dataset.src); b.disabled = !!q.volume && b.dataset.src === 'ref'; });
    $$('[data-plane]', P).forEach(b => press(b, b.dataset.plane === this.plane));
    $$('[data-zoomto]', P).forEach(b => press(b, Math.abs(+b.dataset.zoomto - this.zoomGoal) < 0.05));
    $('#nx-sides').hidden = this.mode !== 'wipe'; $('#nx-planes').hidden = !q.volume;
    $('#nx-lab-note').textContent = tr(q.note);
    const n = PLANES[this.plane].n; this.range.max = n - 1; this.range.value = this.slice; this.range.style.setProperty('--v', this.slice / (n - 1));
    $('#nx-slice-n').textContent = (this.slice + 1) + ' / ' + n;
    this.el.classList.toggle('is-grid', this.mode === 'grid'); this.el.classList.toggle('is-zoomed', this.zoomGoal > 1.01);
    $('.nx-lab-title', this.el).textContent = q.name;
    this.placeTags(); this.wake();
  }
  placeTags() {
    const src = this.sources(), boxes = this.boxes();
    this.tags.forEach((t, i) => {
      t.hidden = !src[i]; if (!src[i]) return;
      t.dataset.src = src[i]; t.textContent = tr(SRC[src[i]]);
      if (this.mode === 'wipe') { t.style.cssText = i ? 'right:16px;left:auto' : 'left:16px'; } else t.style.cssText = `left:${boxes[i][0] + 12}px;top:${boxes[i][1] + boxes[i][3] - 42}px;bottom:auto`;
    });
  }
  measure() { super.measure(); if (this.tags) this.placeTags(); }
  update(dt) {
    const o = [this.split, this.zoom, ...this.c];
    this.split = damp(this.split, this.splitGoal, this.el.classList.contains('is-dragging') ? 30 : 4.2, dt);
    this.zoom = damp(this.zoom, this.zoomGoal, 7, dt); this.c = this.c.map((x, i) => damp(x, this.cGoal[i], 7, dt));
    this.bar.style.left = (this.split * 100).toFixed(3) + '%';
    this.bar.setAttribute('aria-valuenow', Math.round(this.split * 100));
    const z = $('#nx-zoom-n'), txt = this.zoom.toFixed(1) + '×'; if (z.textContent !== txt) z.textContent = txt;
    return [this.split, this.zoom, ...this.c].some((x, i) => Math.abs(x - o[i]) > 4e-5);
  }
  draw(gl, w, h) {
    const q = SEQ[this.seq], u = this.mat.uniforms, isVol = q.volume && this.vol, boxes = this.boxes(), src = this.sources(), k = this.k;
    u.volumetric.value = !!isVol; u.seq.value = this.tex[q.i]; u.vol.value = this.vol || null; u.gain.value = q.gain;
    if (isVol) { const p = PLANES[this.plane]; p.set(u, this.slice); u.res.value.set(...p.res); } else u.res.value.set(192, 192);
    gl.setViewport(0, 0, w, h); gl.setScissor(0, 0, w, h); gl.clear();
    boxes.forEach((b, i) => {
      u.win.value.set(...this.window(b));
      u.split.value = this.mode === 'wipe' ? this.split : 2;
      u.chA.value.set(...CH[this.mode === 'wipe' ? src[0] : src[i]]); u.chB.value.set(...CH[src[1]]);
      hub.view(this.scene, flat, Math.round(b[0] * k), Math.round(b[1] * k), Math.round(b[2] * k), Math.round(b[3] * k), h);
    });
    const cr = $('.nx-cross', this.el); // linked crosshair
    let pos = null;
    if (this.mode === 'grid' && this.cross) for (const b of boxes) { const x = this.cross[0] - b[0], y = this.cross[1] - b[1]; if (x >= 0 && y >= 0 && x <= b[2] && y <= b[3]) pos = [x, y]; }
    cr.hidden = !pos; if (pos) [...cr.children].forEach((c, i) => { c.hidden = !boxes[i]; if (boxes[i]) c.style.transform = `translate(${boxes[i][0] + pos[0]}px,${boxes[i][1] + pos[1]}px)`; });
  }
}

/* ==================================================================
   03 SynthSeg
   ================================================================== */
/* id, label values on the two sides, colour, name, mesh, slice to jump to */
const REGIONS = [
  { id: 'ventricles', l: [4, 43, 5, 44], c: '#ff7a3d', n: ['侧脑室', 'Lateral ventricles'] },
  { id: 'thalamus', l: [10, 49], c: '#36d6b0', n: ['丘脑', 'Thalamus'] },
  { id: 'caudate', l: [11, 50], c: '#8f8bff', n: ['尾状核', 'Caudate'] },
  { id: 'putamen', l: [12, 51], c: '#ff6fa3', n: ['壳核', 'Putamen'] },
  { id: 'pallidum', l: [13, 52], c: '#ffd166', n: ['苍白球', 'Pallidum'] },
  { id: 'hippocampus', l: [17, 53], c: '#ffe66b', n: ['海马', 'Hippocampus'] },
  { id: 'amygdala', l: [18, 54], c: '#e07bff', n: ['杏仁核', 'Amygdala'] },
  { id: 'accumbens', l: [26, 58], c: '#b5f36b', n: ['伏隔核', 'Accumbens'] },
  { id: 'ventraldc', l: [28, 60], c: '#5fb8c9', n: ['腹侧间脑', 'Ventral DC'] },
  { id: 'brainstem', l: [16], c: '#c9a27e', n: ['脑干', 'Brainstem'] },
  { id: 'cerebellum', l: [7, 8, 46, 47], c: '#58c7f3', n: ['小脑', 'Cerebellum'] },
  { id: 'v34', l: [14, 15], c: '#ffab7a', n: ['第三、四脑室', 'Third and fourth ventricles'] },
  { id: 'cortex', l: [3, 42], c: '#3f7dff', n: ['大脑皮层', 'Cerebral cortex'], flat: true },
  { id: 'wm', l: [2, 41], c: '#cfdcf2', n: ['大脑白质', 'White matter'] },
  { id: 'csf', l: [24], c: '#41506b', n: ['脑脊液', 'CSF'], flat: true }
];
const regionOf = l => REGIONS.find(r => r.l.includes(l));
const DEEP = ['ventricles', 'thalamus', 'caudate', 'putamen', 'pallidum', 'hippocampus', 'amygdala', 'accumbens', 'v34'];
class Segment {
  constructor() {
    this.z = 76; this.sel = null; this.hover = null; this.alpha = 0.85;
    this.solid = new SegSolid($('#nx-seg3d'), this); this.plane = new SegPlane($('#nx-seg2d'), this);
    this.pal = new Uint8Array(64 * 4); this.palTex = texSetup(new DataTexture(this.pal, 64, 1, RGBAFormat, UnsignedByteType), NearestFilter);
    this.legend = $('#nx-legend');
    this.legend.innerHTML = REGIONS.map(r => `<li><button type="button" aria-pressed="false" data-region="${r.id}" style="--c:${r.c}"><i></i><span data-en="${r.n[1]}">${r.n[0]}</span></button></li>`).join('');
    this.legend.addEventListener('click', e => { const b = e.target.closest('[data-region]'); if (b) this.select(this.sel === b.dataset.region ? null : b.dataset.region, true); });
    this.legend.addEventListener('pointerover', e => { const b = e.target.closest('[data-region]'); if (b && e.pointerType === 'mouse') this.setHover(b.dataset.region); });
    this.legend.addEventListener('pointerout', () => this.setHover(null));
    this.rz = $('#nx-seg-z'); this.rz.max = VOL.d - 1;
    this.rz.addEventListener('input', () => { this.z = +this.rz.value; this.sync(); });
    const ra = $('#nx-seg-a'); ra.addEventListener('input', () => { this.alpha = ra.value / 100; ra.style.setProperty('--v', this.alpha); this.sync(); }); ra.style.setProperty('--v', this.alpha);
    $('#nx-seg-clear').addEventListener('click', () => this.select(null));
    this.data = once(async onp => { const [v, l, s] = await Promise.all([volume(onp), labels(), structureFile()]); return { v, l, s }; });
    this.colours(); onLang(() => this.sync());
  }
  setHover(id) { if (id !== this.hover) { this.hover = id; this.colours(); this.sync(); } }
  select(id, jump) {
    this.sel = id;
    if (id && jump && this.mid && this.mid[id] !== undefined) this.z = this.mid[id];
    $$('[data-region]', this.legend).forEach(b => press(b, b.dataset.region === id));
    $('#nx-seg-clear').hidden = !id;
    this.colours(); this.sync();
  }
  colours() {
    const f = this.hover || this.sel;
    for (const r of REGIONS) { const c = new Color(r.c); for (const l of r.l) { const [R, G, B] = [c.r, c.g, c.b].map(x => Math.round(Math.pow(x, 1 / 2.2) * 255)); this.pal.set([R, G, B, Math.round(255 * (f ? (f === r.id ? 1 : 0.1) : r.id === 'wm' ? 0.55 : 0.92))], l * 4); } }
    this.palTex.needsUpdate = true;
  }
  sync() {
    this.rz.value = this.z; this.rz.style.setProperty('--v', this.z / (VOL.d - 1));
    $('#nx-seg-n').textContent = (this.z + 1) + ' / ' + VOL.d;
    this.solid.wake(); this.plane.wake();
  }
  locate(a) { // slice with the most voxels of each region
    const { w, h, d } = VOL, n = w * h, best = {}, count = {};
    for (let z = 0; z < d; z++) {
      const c = new Uint32Array(64); for (let i = z * n, e = i + n; i < e; i++) c[a[i]]++;
      for (const r of REGIONS) { const s = r.l.reduce((t, l) => t + c[l], 0); if (s > (count[r.id] || 0)) { count[r.id] = s; best[r.id] = z; } }
    }
    this.mid = best;
  }
}
class SegSolid extends Stage {
  constructor(el, seg) { super(el); this.seg = seg; }
  async load(onp) {
    const { v, l, s } = await this.seg.data(onp);
    if (!this.seg.mid) this.seg.locate(l.a);
    const sc = this.scene = lights(new Scene(), 0.9);
    this.cam = new PerspectiveCamera(22, 1, 0.05, 10);
    this.cut = new Plane(new Vector3(0, -1, 0), 0); this.over = new Plane(new Vector3(0, 1, 0), 0);
    const take = (id, mat) => { const src = s.scene.getObjectByName(id), g = new Group(); src.updateWorldMatrix(true, true); src.traverse(o => { if (o.isMesh) { const m = new Mesh(o.geometry, mat); m.applyMatrix4(o.matrixWorld); g.add(m); } }); sc.add(g); return g; };
    this.meshes = {};
    for (const r of REGIONS) {
      if (r.flat) continue;
      const c = new Color(r.c), m = new MeshPhysicalMaterial({ color: c, roughness: 0.34, metalness: 0.05, clearcoat: 0.6, clearcoatRoughness: 0.2, emissive: c, emissiveIntensity: 0.1 });
      this.meshes[r.id] = { g: take(r.id, m), m };
    }
    const body = castMaterial([0.01, 0.085, 0.3]); body.clippingPlanes = [this.cut]; body.side = DoubleSide;
    this.body = take('brain', body); this.bodyMat = body;
    // everything above the cut stays as a faint glass outline
    this.glass = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, clipping: true, clippingPlanes: [this.over], toneMapped: false, uniforms: { k: { value: 0.5 } },
      vertexShader: '#include <clipping_planes_pars_vertex>\nvarying vec3 n,e;void main(){vec4 mvPosition=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;e=-mvPosition.xyz;\n#include <clipping_planes_vertex>\ngl_Position=projectionMatrix*mvPosition;}',
      fragmentShader: '#include <clipping_planes_pars_fragment>\nvarying vec3 n,e;uniform float k;void main(){\n#include <clipping_planes_fragment>\nfloat f=1.-abs(dot(normalize(n),normalize(e)));gl_FragColor=vec4(vec3(.24,.5,1.)*pow(f,2.2)*k,1.);}'
    });
    this.dome = take('brain', this.glass); this.dome.renderOrder = 5;
    const mat = this.mat = imageMaterial(), u = mat.uniforms;
    u.volumetric.value = true; u.cutout.value = true; u.soft.value = 0.2; u.vol.value = v; u.lab.value = l.tex; u.pal.value = this.seg.palTex; u.res.value.set(VOL.w, VOL.h); u.chA.value.set(...CH.ai);
    this.sheet = sectionMesh(mat, VOL.w, VOL.h, VOL.x0, VOL.y0); sc.add(this.sheet);
    this.orbit = new Orbit(this, { az: 2.55, el: 0.62, dist: 0.55, target: [0, -0.004, 0], elMin: -0.5, elMax: 1.5, onReset: () => this.orbit.to({ az: 2.55, el: 0.62, mag: 1 }) });
    this.orbit.spin = calm ? 0 : 0.1; this.y = 0;
  }
  update(dt) {
    const y = (this.seg.z + VOL.z0 - 83) * MM, o = this.y; this.y = damp(this.y, y, 12, dt);
    const cam = this.orbit.update(dt), f = this.seg.hover || this.seg.sel;
    let moving = cam || Math.abs(o - this.y) > 1e-6;
    for (const id in this.meshes) { this.meshes[id].g.visible = f ? f === id : DEEP.includes(id); }
    const b = f && this.meshes[f] ? 0.28 : 1, c = this.bodyMat.envMapIntensity, n = damp(c, 1.1 * b, 7, dt);
    if (Math.abs(n - c) > 1e-3) moving = true;
    this.bodyMat.envMapIntensity = n; this.glass.uniforms.k.value = f ? 0.24 : 0.3;
    return moving;
  }
  draw(gl, w, h) {
    const y = this.y, u = this.mat.uniforms, a = w / h;
    this.cut.constant = y; this.over.constant = -y; this.sheet.position.y = y + 0.0002;
    PLANES.axial.set(u, clamp(Math.round(y / MM + 83 - VOL.z0), 0, VOL.d - 1)); u.tint.value = this.seg.alpha;
    this.cam.aspect = a; this.orbit.place(this.cam, a, 1.02); this.cam.updateProjectionMatrix();
    turnLight(this.scene, this.orbit.az); hub.view(this.scene, this.cam, 0, 0, w, h, h);
  }
}
class SegPlane extends Stage {
  constructor(el, seg) {
    super(el); this.seg = seg; this.tip = $('.nx-tip', el);
    const read = e => {
      if (!this.lab) return null;
      const b = this.canvas.getBoundingClientRect(), win = this.win, x = win[0] + (e.clientX - b.left) / b.width * win[2], y = win[1] + (e.clientY - b.top) / b.height * win[3];
      if (x < 0 || y < 0 || x >= 1 || y >= 1) return null;
      return regionOf(this.lab[seg.z * VOL.w * VOL.h + Math.floor(y * VOL.h) * VOL.w + Math.floor(x * VOL.w)]) || null;
    };
    el.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse') return;
      const r = read(e), b = el.getBoundingClientRect(); seg.setHover(r ? r.id : null);
      this.tip.hidden = !r; if (r) { this.tip.textContent = tr(r.n); this.tip.style.setProperty('--c', r.c); this.tip.style.transform = `translate(${e.clientX - b.left + 14}px,${e.clientY - b.top + 14}px)`; }
    });
    el.addEventListener('pointerleave', () => { this.tip.hidden = true; seg.setHover(null); });
    el.addEventListener('click', e => { const r = read(e); seg.select(r && r.id !== seg.sel ? r.id : null); });
  }
  async load(onp) {
    const { v, l } = await this.seg.data(onp); this.lab = l.a;
    if (!this.seg.mid) this.seg.locate(l.a);
    const mat = this.mat = imageMaterial(), u = mat.uniforms;
    u.volumetric.value = true; u.vol.value = v; u.lab.value = l.tex; u.pal.value = this.seg.palTex; u.res.value.set(VOL.w, VOL.h); u.chA.value.set(...CH.ai);
    this.scene = flatScene(mat);
  }
  draw(gl, w, h) {
    const fit = Math.min(this.w / (VOL.w * 1.06), this.h / (VOL.h * 1.06)), uw = this.w / fit / VOL.w, uh = this.h / fit / VOL.h, u = this.mat.uniforms;
    this.win = [0.5 - uw / 2, 0.5 - uh / 2, uw, uh]; u.win.value.set(...this.win);
    PLANES.axial.set(u, this.seg.z); u.tint.value = this.seg.alpha;
    hub.view(this.scene, flat, 0, 0, w, h, h);
  }
}

/* ==================================================================
   04 In the hospital
   ================================================================== */
const STEPS = [
  { az: 0.5, el: 0.2, dist: 1.02, target: [-0.36, 0.078, 0.03] },
  { az: -0.55, el: 0.36, dist: 0.66, target: [0, 0.012, 0] },
  { az: -0.3, el: 0.16, dist: 1.22, target: [0.33, 0.128, 0] }
];
const ALL = { az: -0.1, el: 0.2, dist: 1.62, target: [0.005, 0.088, 0] };
class Workflow extends Stage {
  constructor(el) {
    super(el); this.step = -1; this.t = 0;
    this.tabs = $$('[data-step]'); this.tabs.forEach(b => b.addEventListener('click', () => this.go(+b.dataset.step === this.step ? -1 : +b.dataset.step)));
  }
  async load(onp) {
    const [d, c, seq] = await Promise.all([deviceFile(), clinicFile(onp), sequences()]);
    const s = this.scene = lights(new Scene(), 1.15);
    this.cam = new PerspectiveCamera(22, 1, 0.05, 12);
    const put = (id, x, z, ry, fn) => { const src = c.scene.getObjectByName(id), g = new Group(); src.updateWorldMatrix(true, true); src.traverse(o => { if (o.isMesh) { const m = new Mesh(o.geometry, fn ? fn(o.material) : o.material); m.applyMatrix4(o.matrixWorld); g.add(m); } }); g.position.set(x, 0.027, z); g.rotation.y = ry; s.add(g); return g; };
    const soft = m => { if (!m.userData.nx) { m.userData.nx = 1; m.color.multiplyScalar(0.9); m.envMapIntensity = 0.85; } return m; };
    put('scanner', -0.37, -0.05, 0.3, soft); this.couch = put('couch', -0.37, -0.05, 0.3, soft);
    put('station', 0.37, 0, -0.22, soft);
    const tex = new CanvasTexture(readingScreen(seq[0].px)); tex.colorSpace = SRGBColorSpace; tex.anisotropy = 8;
    const screen = put('screen', 0.37, 0, -0.22, () => new MeshBasicMaterial({ map: tex, toneMapped: false }));
    screen.traverse(o => { if (o.isMesh) planarUv(o); });
    this.dev = makeDevice(d); this.dev.root.position.y = 0.0275; s.add(this.dev.root);
    // the image on its way: blue before the box, orange after it
    this.flow = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false, uniforms: { t: { value: 0 } },
      vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'varying vec2 v;uniform float t;void main(){float s=fract(v.x*2.-t);float p=exp(-pow((s-.5)*9.,2.));vec3 c=mix(vec3(.25,.52,1.),vec3(1.,.42,.16),smoothstep(.47,.53,v.x));float e=smoothstep(0.,.06,v.x)*smoothstep(1.,.94,v.x);gl_FragColor=vec4(c*(.22+1.5*p)*e,1.);}'
    });
    const path = new CatmullRomCurve3([[-0.31, 0.004, 0.13], [-0.2, 0.002, 0.15], [-0.09, 0.002, 0.09], [0, 0.002, 0.075], [0.1, 0.002, 0.09], [0.2, 0.002, 0.14], [0.31, 0.002, 0.1]].map(p => new Vector3(...p)));
    s.add(new Mesh(new TubeGeometry(path, 120, 0.0016, 6), this.flow));
    s.add(shadow(0.62, 0.5, 0.0004).translateX(-0.37)); s.add(shadow(0.3, 0.3, 0.0004)); s.add(shadow(0.5, 0.42, 0.0004).translateX(0.37));
    this.orbit = new Orbit(this, Object.assign({ elMin: 0.02, elMax: 1.1, onReset: () => this.go(-1) }, ALL));
    if (this.w < 620) this.go(0);
  }
  go(i) { this.step = i; this.tabs.forEach(b => press(b, +b.dataset.step === i)); if (this.orbit) this.orbit.to(Object.assign({ mag: 1 }, i < 0 ? ALL : STEPS[i])); this.wake(); }
  update(dt) { this.t += dt; if (!calm) { this.flow.uniforms.t.value = this.t * 0.42; this.dev.spin(this.t * 3); } const m = this.orbit.update(dt); return m || !calm; }
  draw(gl, w, h) {
    const a = w / h; this.cam.aspect = a; this.orbit.place(this.cam, a, this.step < 0 ? 2.15 : 1.0); this.cam.updateProjectionMatrix();
    turnLight(this.scene, this.orbit.az * 0.6); hub.view(this.scene, this.cam, 0, 0, w, h, h);
  }
}
function planarUv(o) {
  const p = o.geometry.attributes.position, b = new Box3().setFromBufferAttribute(p), uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) - b.min.x) / (b.max.x - b.min.x); uv[i * 2 + 1] = (p.getY(i) - b.min.y) / (b.max.y - b.min.y); }
  o.geometry = o.geometry.clone(); o.geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
}
/* the reading screen shows the same FLAIR pair as the comparison above */
function readingScreen(px) {
  const W = 620, H = 900, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.fillStyle = '#05080f'; g.fillRect(0, 0, W, H);
  const font = "'Geist',Helvetica,Arial,sans-serif";
  g.fillStyle = '#eef4ff'; g.font = '600 30px ' + font; g.fillText('50 mT FLAIR', 34, 58);
  g.fillStyle = '#7f90ab'; g.font = '500 20px ' + font; g.textAlign = 'right'; g.fillText('PACS', W - 34, 56); g.textAlign = 'left';
  [['Low-field input', '#8fc0ff', 0], ['AI-generated', '#ffa274', 1]].forEach(([label, col, ch], i) => {
    const y = 84 + i * 400, t = document.createElement('canvas'); t.width = t.height = 192;
    const im = t.getContext('2d').createImageData(192, 192);
    for (let k = 0; k < 192 * 192; k++) { const v = px[k * 4 + ch]; im.data.set([v, v, v, 255], k * 4); }
    t.getContext('2d').putImageData(im, 0, 0);
    g.fillStyle = '#000'; g.fillRect(34, y + 34, W - 68, 346); g.imageSmoothingQuality = 'high'; g.drawImage(t, 8, 0, 176, 192, 150, y + 36, 320, 344);
    g.strokeStyle = col; g.globalAlpha = 0.55; g.lineWidth = 2; g.strokeRect(34, y + 34, W - 68, 346); g.globalAlpha = 1;
    g.fillStyle = col; g.font = '500 22px ' + font; g.fillText(label, 36, y + 22);
  });
  return c;
}

/* ==================================================================
   05 Film, section navigation, full-window stages
   ================================================================== */
function film() {
  const v = $('#nx-video'); if (!v) return;
  const ch = $$('[data-seek]'), cover = $('#nx-film-play');
  const play = () => { const p = v.play(); if (p && p.catch) p.catch(() => {}); };
  ch.forEach(b => b.addEventListener('click', () => { v.currentTime = +b.dataset.seek + 0.02; play(); if (innerWidth < 900) v.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' }); }));
  cover.addEventListener('click', play);
  v.addEventListener('play', () => { cover.hidden = true; v.controls = true; });
  v.addEventListener('timeupdate', () => {
    const t = v.currentTime;
    ch.forEach((b, i) => { const a = +b.dataset.seek, z = ch[i + 1] ? +ch[i + 1].dataset.seek : v.duration || 66; const on = t >= a && t < z; b.classList.toggle('is-on', on); b.style.setProperty('--p', on ? (t - a) / (z - a) : t >= z ? 1 : 0); });
  });
}
function sectionNav() {
  const nav = $('#nx-nav'); if (!nav) return;
  const links = $$('a[href^="#"]', nav), list = links.map(a => $(a.getAttribute('href')));
  const mark = () => {
    const y = innerHeight * 0.42; let k = -1;
    list.forEach((s, i) => { if (s && s.getBoundingClientRect().top < y) k = i; });
    links.forEach((a, i) => { if (i === k) { if (a.getAttribute('aria-current') !== 'true') { a.setAttribute('aria-current', 'true'); const r = nav.firstElementChild; r.scrollTo({ left: a.offsetLeft - r.clientWidth / 2 + a.offsetWidth / 2, behavior: calm ? 'auto' : 'smooth' }); } } else a.removeAttribute('aria-current'); });
    nav.classList.toggle('is-stuck', nav.getBoundingClientRect().top < 80);
  };
  addEventListener('scroll', mark, { passive: true }); mark();
}
function fullWindow() {
  let open = null, back = null;
  const set = (card, on) => {
    card.classList.toggle('is-full', on); document.body.classList.toggle('nx-locked', on);
    const b = $('[data-full]', card); press(b, on); b.setAttribute('aria-label', tr(on ? ['退出全屏', 'Exit full screen'] : ['全屏查看', 'Full screen']));
    $$('.nx-view', card).forEach(v => { const s = v.nxStage; if (!s) return; s.full = on; if (s.orbit) s.canvas.style.touchAction = on ? 'none' : 'pan-y'; s.measure(); s.wake(); });
    if (!on && back !== null) { scrollTo({ top: back, behavior: 'instant' }); }
    open = on ? card : null;
  };
  $$('[data-full]').forEach(b => b.addEventListener('click', () => { const card = b.closest('.nx-card'); if (open) set(open, false); else { back = scrollY; set(card, true); } }));
  addEventListener('keydown', e => { if (e.key === 'Escape' && open) set(open, false); });
}

film(); sectionNav();
try {
  hub.start();
  new Hero($('#nx-hero')); new Teardown($('#nx-viewer')); const cmp = new Compare($('#nx-lab')); const seg = new Segment(); new Workflow($('#nx-flow'));
  fullWindow();
  // "experience it" links in the film chapters can preset the comparison
  $$('[data-open-seq]').forEach(a => a.addEventListener('click', () => cmp.setSeq(a.dataset.openSeq)));
  root.classList.add('nx-on');
  window.QCERA_NX = { hub, cmp, seg };
} catch (err) {
  console.warn('[neuroboost] WebGL 2 unavailable', err);
  root.classList.add('nx-off');
}
