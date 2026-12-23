// Live 3D for the A.R. Extrusion site. One WebGL renderer draws four views and copies each
// into its own <canvas>, so only the view on screen costs anything.
import * as T from './three.module.min.js';
import DATA from './models.js';

const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const small = matchMedia('(max-width:760px)').matches;
const dec = (s, A) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new A(u.buffer); };
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
const ease = t => t * t * (3 - 2 * t), damp = (a, b, k, dt) => mix(a, b, 1 - Math.exp(-k * dt));
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), col = c => new T.Color(c);

/* ---------- renderer shared by every view ---------- */
const R = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
R.toneMapping = T.ACESFilmicToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap; R.shadowMap.autoUpdate = false;
R.setClearColor(0, 0);
let ratio = Math.min(devicePixelRatio || 1, small ? 1.6 : 1.75), bw = 0, bh = 0;
const fit = (w, h) => { if (w !== bw || h !== bh) { bw = w; bh = h; R.setSize(w, h, false); } };
const env = (() => { // a small studio: soft walls and four light panels
  const s = new T.Scene(), box = new T.BoxGeometry(), wall = new T.Mesh(box, new T.MeshBasicMaterial({ color: 0x8b98a8, side: T.BackSide })); wall.scale.set(20, 12, 20); s.add(wall);
  for (const [x, y, z, a, b, c, i] of [[0, 5.9, 0, 9, .1, 6, 9], [-9.8, 2, 2, .1, 6, 9, 5], [9.8, 1, -3, .1, 5, 5, 3.4], [2, 2, -9.8, 8, 3, .1, 2.6]]) { const m = new T.Mesh(box, new T.MeshBasicMaterial({ color: col('#fff').multiplyScalar(i) })); m.position.set(x, y, z); m.scale.set(a, b, c); s.add(m); }
  const p = new T.PMREMGenerator(R), t = p.fromScene(s, .03).texture; p.dispose(); return t;
})();

const views = [];
class View {
  constructor(canvas, { fov = 32, shadow = 9, key = [-6, 11, 6], power = 2.6, ambient = .7 } = {}) {
    Object.assign(this, { canvas, ctx: canvas.getContext('2d'), scene: new T.Scene(), cam: new T.PerspectiveCamera(fov, 1, .1, 200), on: false, dirty: true, t: 0, w: 1, h: 1 });
    this.scene.environment = env; this.scene.environmentIntensity = ambient;
    const k = this.key = new T.DirectionalLight('#fff', power); k.position.set(...key); k.castShadow = true; k.shadow.mapSize.setScalar(small ? 1024 : 2048); k.shadow.radius = 5; k.shadow.bias = -.0006; k.shadow.normalBias = .02;
    Object.assign(k.shadow.camera, { left: -shadow, right: shadow, top: shadow, bottom: -shadow, near: 1, far: 60 }); this.scene.add(k, k.target);
    new IntersectionObserver(e => { this.on = e.at(-1).isIntersecting; if (this.on) wake(); }, { rootMargin: '80px' }).observe(canvas);
    new ResizeObserver(() => { this.size(); this.dirty = true; wake(); }).observe(canvas); this.size(); views.push(this);
  }
  size() { const r = this.canvas.getBoundingClientRect(); this.cw = Math.max(1, r.width); this.ch = Math.max(1, r.height); this.w = Math.round(this.cw * ratio); this.h = Math.round(this.ch * ratio); this.cam.aspect = this.cw / this.ch; this.layout?.(); this.cam.updateProjectionMatrix(); }
  draw(dt) {
    this.t += dt; this.tick?.(this.t, dt);
    if (this.canvas.width !== this.w || this.canvas.height !== this.h) { this.canvas.width = this.w; this.canvas.height = this.h; }
    if (this.w > bw || this.h > bh) fit(Math.max(bw, this.w), Math.max(bh, this.h));
    R.setViewport(0, 0, this.w, this.h); R.setScissor(0, 0, this.w, this.h); R.setScissorTest(true);
    R.shadowMap.needsUpdate = this.dirty; this.dirty = false; R.clear(); R.render(this.scene, this.cam);
    this.ctx.clearRect(0, 0, this.w, this.h); this.ctx.drawImage(R.domElement, 0, bh - this.h, this.w, this.h, 0, 0, this.w, this.h);
  }
}
let last = 0, running = false, slow = 0;
function loop(now) {
  const live = views.filter(v => v.on); if (!live.length || document.hidden || api.paused) { running = false; return; }
  const raw = (now - last) / 1000, dt = clamp(raw, 0, .05); last = now; fit(Math.max(...live.map(v => v.w)), Math.max(...live.map(v => v.h))); live.forEach(v => v.draw(dt));
  if (raw > (ratio > 1 ? .034 : .045) && raw < .5) { if (++slow > 45 && ratio > .85) { ratio = ratio > 1 ? Math.max(1, ratio - .35) : .85; slow = 0; views.forEach(v => { v.size(); v.dirty = true; }); } } else slow = Math.max(0, slow - 1);
  if (calm) { running = false; return; } requestAnimationFrame(loop);
}
function wake() { if (!running && !api.paused) { running = true; last = performance.now(); requestAnimationFrame(loop); } }
document.addEventListener('visibilitychange', wake);
const api = window.ar3d = { paused: false, views, step(v, dt) { v.draw(dt); } };

/* ---------- shared parts ---------- */
const std = (c, rough = .4, metal = 0, o = {}) => new T.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal, ...o });
const PAINT = { k: std('#1a1c20', .36), b: std('#1d66a8', .36), g: std('#1f9a54', .4), l: std('#84c24a', .4), n: std('#ece7d6', .42), s: std('#9aa5b0', .35, .6), w: std('#fff', .62, 0, { vertexColors: true }) };
const modelGeo = {};
function model(name) { // Blender z-up to three y-up
  const g = new T.Group();
  (modelGeo[name] ??= DATA.models[name].map(m => {
    const p = dec(m.p, Int16Array), n = dec(m.n, Int8Array), P = new Float32Array(p.length), N = new Float32Array(n.length);
    for (let i = 0; i < p.length; i += 3) { P[i] = p[i] / 2500; P[i + 1] = p[i + 2] / 2500; P[i + 2] = -p[i + 1] / 2500; N[i] = n[i] / 100; N[i + 1] = n[i + 2] / 100; N[i + 2] = -n[i + 1] / 100; }
    const b = new T.BufferGeometry(); b.setAttribute('position', new T.BufferAttribute(P, 3)); b.setAttribute('normal', new T.BufferAttribute(N, 3)); if (name === 'sack') { const c = new Float32Array(P.length), a = col('#f4f1e8'), z = col('#1f9652'); for (let i = 0; i < P.length; i += 3) (P[i + 1] > .98 && P[i + 1] < 1.45 ? z : a).toArray(c, i); b.setAttribute('color', new T.BufferAttribute(c, 3)); } b.setIndex(new T.BufferAttribute(dec(m.i, m.w === 2 ? Uint16Array : Uint32Array), 1)); return [m.m, b];
  })).forEach(([k, b]) => { const m = new T.Mesh(b, PAINT[k]); m.castShadow = m.receiveShadow = true; g.add(m); });
  return g;
}
const pelletGeo = (seg = small ? 7 : 8) => { // smooth cylinder with one bevel and no zero-area triangles
  const g = new T.LatheGeometry([[0, -.44], [.385, -.44], [.485, -.27], [.485, .27], [.385, .44], [0, .44]].map(p => new T.Vector2(...p)), seg), p = g.attributes.position, o = [], ix = g.index.array, A = V(), B = V(), D = V();
  for (let i = 0; i < ix.length; i += 3) { A.fromBufferAttribute(p, ix[i]); B.fromBufferAttribute(p, ix[i + 1]).sub(A); D.fromBufferAttribute(p, ix[i + 2]).sub(A); if (B.cross(D).lengthSq() > 1e-9) o.push(ix[i], ix[i + 1], ix[i + 2]); }
  g.setIndex(o); return g; };
const caster = m => { const c = new T.InstancedMesh(new T.CylinderGeometry(.47, .47, .88, 6, 1), new T.MeshBasicMaterial(), m.count), n = m.count; c.instanceMatrix = m.instanceMatrix; c.castShadow = true; c.frustumCulled = false; c.count = 0; c.onBeforeShadow = () => { c.count = n; }; c.onAfterShadow = () => { c.count = 0; }; m.castShadow = false; m.parent.add(c); return m; };
const matte = (c, e) => { const m = new T.MeshLambertMaterial(); m.color.setRGB(...c); m.emissive.setRGB(...e); return m; }; // cheap floor: lit colour, shadow colour
const shadowFloor = (o = .22, s = 60) => { const m = new T.Mesh(new T.PlaneGeometry(s, s), new T.ShadowMaterial({ opacity: o, color: '#0a1a33' })); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; return m; };
const M4 = new T.Matrix4(), Q = new T.Quaternion(), Q2 = new T.Quaternion(), P1 = V(), S1 = V();

/* ---------- 1. hero: granules pour in and settle as the logo ---------- */
function hero(canvas) {
  const v = new View(canvas, { fov: 30, shadow: 5.4, key: [-5.5, 8.5, 3], power: 2.3, ambient: .4 }), d = DATA.mark;
  const all = d.n, step = small ? 1.5 : 1, n = Math.floor(all / step), K = .1 * (small ? 1.14 : 1);
  const p = dec(d.p, Int16Array), q = dec(d.q, Int16Array), c = dec(d.c, Uint8Array);
  v.scene.background = null; v.scene.fog = new T.Fog('#0a1d3a', 12, 24);
  const floor = new T.Mesh(new T.PlaneGeometry(52, 52, 52, 52), matte([0.0180, 0.0269, 0.0521], [0.0412, 0.0584, 0.1089])); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; v.scene.add(floor);
  // a blue and a green lamp, painted into the colours once instead of lit on every pixel
  const glow = [['#1f9bff', 13, V(-6, 2.6, 3)], ['#8ccb52', 9, V(6, 2.4, -2.5)]].map(([c, i, p]) => [col(c).multiplyScalar(i / 1.86), p]);
  const lamp = (x, y, z, flat, out) => { out.setScalar(flat ? 1 : 1.09); for (const [c, p] of glow) { const X = p.x - x, Y = p.y - y, Z = p.z - z, d = Math.hypot(X, Y, Z), k = clamp(1 - (d / 14) ** 4) ** 2 / (d * d) * (flat ? Y / d : .15 + .35 * Y / d); out.r += c.r * k; out.g += c.g * k; out.b += c.b * k; } return out; };
  { const g = floor.geometry.attributes.position, a = new Float32Array(g.count * 3), c = new T.Color(); for (let i = 0; i < g.count; i++) lamp(g.getX(i), 0, -g.getY(i), true, c).toArray(a, i * 3); floor.geometry.setAttribute('color', new T.BufferAttribute(a, 3)); floor.material.vertexColors = true; }
  const mesh = new T.InstancedMesh(pelletGeo(ratio > 1.3 ? 8 : 6), std('#fff', .34), n), L = new T.Color(); mesh.receiveShadow = true; mesh.frustumCulled = false;
  const pos = new Float32Array(n * 3), quat = new Float32Array(n * 4), from = new Float32Array(n * 3), delay = new Float32Array(n), ang = new Float32Array(n), off = new Float32Array(n * 3), vel = new Float32Array(n * 3), was = new Uint8Array(n), C = new T.Color();
  const turn = j => ((Math.atan2(-p[j * 3 + 1], p[j * 3]) + Math.PI * 2.5) % (Math.PI * 2)) / (Math.PI * 2), order = Array.from({ length: n }, (_, i) => Math.floor(i * step)).map(j => [j, turn(j)]).sort((a, b) => a[1] - b[1]);
  for (let i = 0; i < n; i++) {
    const j = order[i][0]; pos[i * 3] = p[j * 3] / 6000; pos[i * 3 + 1] = p[j * 3 + 2] / 6000; pos[i * 3 + 2] = -p[j * 3 + 1] / 6000;
    quat[i * 4] = q[j * 4] / 32000; quat[i * 4 + 1] = q[j * 4 + 2] / 32000; quat[i * 4 + 2] = -q[j * 4 + 1] / 32000; quat[i * 4 + 3] = q[j * 4 + 3] / 32000;
    ang[i] = order[i][1];
    delay[i] = ang[i] * 1.5 + rnd() * .55 + pos[i * 3 + 1] * .9; const r = 1 + rnd() * .22; from[i * 3] = pos[i * 3] * r + (rnd() - .5) * .8; from[i * 3 + 1] = 5 + rnd() * 5; from[i * 3 + 2] = pos[i * 3 + 2] * r + (rnd() - .5) * 1.4;
    C.setRGB(c[j * 3] / 255, c[j * 3 + 1] / 255, c[j * 3 + 2] / 255, T.SRGBColorSpace); const h = {}; C.getHSL(h); C.setHSL(h.h, Math.min(1, h.s * 1.12), clamp(h.l * (h.h > .5 ? 1.2 : .9) + (rnd() - .5) * .035)); mesh.setColorAt(i, C.multiply(lamp(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], false, L)));
  }
  v.scene.add(mesh); caster(mesh); const FALL = .62, END = 3.1; let settled = false, full = true, odd = 0, hits = false; const ray = new T.Raycaster(), ptr = new T.Vector2(9, 9), plane = new T.Plane(V(0, 1, 0), -.1), hit = V(), look = { x: 0, y: 0, tx: 0, ty: 0 };
  const sec = canvas.parentElement; if (!calm) {
    sec.addEventListener('pointermove', e => { const r = canvas.getBoundingClientRect(); ptr.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); look.tx = Math.max(-1, ptr.x); look.ty = ptr.y; hits = e.pointerType !== 'touch' || true; });
    sec.addEventListener('pointerleave', () => { ptr.set(9, 9); look.tx = look.ty = 0; hits = false; });
  }
  function place(t, dt) {
    if (hits && settled) { ray.setFromCamera(ptr, v.cam); hits = !!ray.ray.intersectPlane(plane, hit); }
    const wave = settled ? ((t - END) * .16) % 1.5 : -1; let moving = !settled, lo = n, hi = -1; const all = full || !settled; full = !settled;
    for (let i = 0; i < n; i++) {
      const a = i * 3; if (!all) { // at rest, only touch the granules that are moving
        const w = wave - ang[i], near = hits && (pos[a] - hit.x) ** 2 + (pos[a + 2] - hit.z) ** 2 < .8, on = (w > 0 && w < .09) || near || off[a] || off[a + 1] || off[a + 2] || vel[a] || vel[a + 1] || vel[a + 2]; if (!on && !was[i]) continue; was[i] = on ? 1 : 0; } if (i < lo) lo = i; hi = i;
      let x = pos[a], y = pos[a + 1], z = pos[a + 2], k = 1;
      if (!settled) {
        const s = (t - delay[i]) / FALL; k = clamp(s); if (s <= 0) { x = from[a]; y = from[a + 1]; z = from[a + 2]; } else if (s < 1) { const g = s * s; x = mix(from[a], x, s); z = mix(from[a + 2], z, s); y = mix(from[a + 1], y, g); } else { const b = (s - 1) * FALL; y += Math.abs(Math.sin(b * 15)) * .16 * Math.exp(-b * 9); }
      } else {
        const w = wave - ang[i]; if (w > 0 && w < .09) { y += Math.sin(w / .09 * Math.PI) * .13; moving = true; }
        if (hits) { const dx = x - hit.x, dz = z - hit.z, r2 = dx * dx + dz * dz; if (r2 < .3) { const f = (1 - r2 / .3) * 26 * dt, r = Math.sqrt(r2) + .05; vel[a] += dx / r * f * .8; vel[a + 1] += f * 1.1; vel[a + 2] += dz / r * f * .8; } }
        for (let e = 0; e < 3; e++) { const o = a + e; if (off[o] || vel[o]) { vel[o] += -off[o] * 60 * dt; vel[o] *= Math.exp(-5.5 * dt); off[o] += vel[o] * dt; if (Math.abs(off[o]) < 1e-4 && Math.abs(vel[o]) < 1e-3) off[o] = vel[o] = 0; moving = true; } }
        x += off[a]; y += Math.max(-.02, off[a + 1]); z += off[a + 2];
      }
      Q.set(quat[i * 4], quat[i * 4 + 1], quat[i * 4 + 2], quat[i * 4 + 3]); if (k < 1) { Q2.setFromAxisAngle(S1.set(Math.sin(i), Math.cos(i * 1.7), Math.sin(i * 2.3)).normalize(), (1 - k) * 7); Q.premultiply(Q2); }
      mesh.setMatrixAt(i, M4.compose(P1.set(x, y, z), Q, S1.setScalar(K)));
    }
    if (hi >= lo) { if (!all) mesh.instanceMatrix.addUpdateRange(lo * 16, (hi - lo + 1) * 16); mesh.instanceMatrix.needsUpdate = true; if (all || (odd ^= 1)) v.dirty = true; } return moving;
  }
  v.layout = () => { const wide = innerWidth > 860; v.wide = wide; v.cam.fov = wide ? 30 : 34; if (wide) { const W = v.cw / .78; v.cam.setViewOffset(W, v.ch, -W * .012, 0, v.cw, v.ch); } else v.cam.setViewOffset(v.cw, v.ch, 0, -v.ch * .235, v.cw, v.ch); };
  let rest = 0; v.tick = (t, dt) => {
    if (calm) { settled = true; t = v.t = END; }
    if (!settled && t > END) settled = true;
    if (!settled || !calm || !rest) { const mv = place(t, dt); rest = mv ? 0 : rest + 1; }
    look.x = damp(look.x, look.tx, 3, dt); look.y = damp(look.y, look.ty, 3, dt);
    const r = canvas.getBoundingClientRect(), s = clamp(-r.top / Math.max(1, r.height)), dist = v.wide ? Math.max(13.2, 17.4 / Math.max(.9, v.cam.aspect * .62)) : 15.4 / Math.min(1, Math.max(.4, v.cam.aspect) * 1.42) , inn = calm ? 0 : Math.exp(-t * 1.1);
    const az = look.x * .2 + Math.sin(t * .23) * .09 - inn * .9 + s * .7, el = 1.03 - look.y * .07 - s * .5 + Math.sin(t * .17) * .025 - inn * .35, D = dist * (1 - s * .22 + inn * .25);
    v.scene.fog.near = D * .92; v.scene.fog.far = D * 1.75; v.cam.position.set(Math.sin(az) * Math.cos(el) * D, Math.sin(el) * D, Math.cos(az) * Math.cos(el) * D); v.cam.lookAt(0, 0, .1);
  };
  v.layout(); return v;
}

/* ---------- 2. grade stage: the same granules rebuild themselves as each scrap source ---------- */
const TINT = { black: '#1b1d21', natural: '#ebe5d2', white: '#f6f7f8', blue: '#1d66ad', green: '#1d9a52', red: '#c92a20', yellow: '#f0b414' }, ACC = { volt: '#a3adb7', weave: '#1d66ad', cask: '#1d66ad', conduit: '#2f86d6' };
function dragTurn(el, st, lim) { let id = null, x = 0, y = 0; el.style.touchAction = 'pan-y';
  el.addEventListener('pointerdown', e => { id = e.pointerId; x = e.clientX; y = e.clientY; el.setPointerCapture(id); el.classList.add('grab'); wake(); });
  el.addEventListener('pointermove', e => { if (e.pointerId !== id) return; st.v = (e.clientX - x) * .009; st.a += st.v; st.e = clamp(st.e + (e.clientY - y) * .004, -.18, .6); x = e.clientX; y = e.clientY; if (lim) st.a = clamp(st.a, -lim, lim); if (calm) wake(); });
  for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, () => { id = null; el.classList.remove('grab'); }); st.held = () => id !== null;
  el.addEventListener('keydown', e => { const k = { ArrowLeft: -.25, ArrowRight: .25 }[e.key]; if (k) { e.preventDefault(); st.a += k; if (lim) st.a = clamp(st.a, -lim, lim); wake(); } }); }
function stage(canvas) {
  const v = new View(canvas, { fov: 28, shadow: 4.4, key: [-4.5, 9, 5.5], power: 2.5, ambient: .62 }), N = DATA.shapes.volt.n, g = new T.Group(); v.scene.add(g, shadowFloor(.3));
  const mesh = new T.InstancedMesh(pelletGeo(), std('#fff', .34), N); mesh.receiveShadow = true; mesh.frustumCulled = false; g.add(mesh); caster(mesh);
  const cache = {}, shape = k => cache[k] ??= (() => { const s = DATA.shapes[k], p = dec(s.p, Int16Array), d = dec(s.d, Int8Array), a = dec(s.a, Uint8Array), K = s.r * 1.56, P = new Float32Array(N * 3), W = new Float32Array(N * 4), Z = V(0, 0, 1), nn = V();
    for (let i = 0; i < N; i++) { nn.set(d[i * 3], d[i * 3 + 2], -d[i * 3 + 1]).normalize(); Q.setFromUnitVectors(Z, nn); Q2.setFromAxisAngle(Z, rnd() * 6.28); Q.multiply(Q2); W.set([Q.x, Q.y, Q.z, Q.w], i * 4); for (const [e, x] of [[0, p[i * 3] / 4000 + nn.x * K * .18], [1, p[i * 3 + 2] / 4000 + nn.y * K * .18 + .06], [2, -p[i * 3 + 1] / 4000 + nn.z * K * .18]]) P[i * 3 + e] = x; }
    return { P, W, a, K }; })();
  let A = shape('volt'), B = A, m = 1, name = 'volt', tint = col(TINT.black), cc = new Float32Array(N * 3).fill(.02), C = new T.Color(), acc = col(ACC.volt), paint = 1; const st = { a: -.5, e: 0, v: 0 }, swirl = Float32Array.from({ length: N * 2 }, rnd); let h = 2;
  dragTurn(canvas, st);
  v.set = (k, c) => { tint = col(TINT[c]); acc = col(ACC[k]); paint = 0; if (k !== name) { A = { ...B }; B = shape(k); name = k; m = calm ? 1 : 0; } v.need = true; wake(); };
  v.need = true; v.layout = () => { v.cam.fov = v.cam.aspect < 1 ? 34 : 28; };
  v.tick = (t, dt) => {
    if (m < 1 || v.need) { m = Math.min(1, m + dt / 1.7); v.need = false;
      for (let i = 0; i < N; i++) { const a = i * 3, b = i * 4, s = clamp((m * 1.7 - swirl[i * 2] * .35 - i / N * .5) / .85), e = ease(s), o = Math.sin(e * Math.PI), th = o * (1.5 + swirl[i * 2 + 1] * 1.6);
        let x = mix(A.P[a], B.P[a], e), y = mix(A.P[a + 1], B.P[a + 1], e), z = mix(A.P[a + 2], B.P[a + 2], e); const sp = 1 + o * (.5 + swirl[i * 2] * .8), cs = Math.cos(th), sn = Math.sin(th); [x, z] = [(x * cs - z * sn) * sp, (x * sn + z * cs) * sp]; y += o * (swirl[i * 2 + 1] - .25) * 1.5; if (y < .1) y = .1;
        Q.fromArray(A.W, b).slerp(Q2.fromArray(B.W, b), e); if (o > .001) Q.premultiply(Q2.setFromAxisAngle(S1.set(swirl[i * 2] - .5, .6, swirl[i * 2 + 1] - .5).normalize(), o * 5)); mesh.setMatrixAt(i, M4.compose(P1.set(x, y, z), Q, S1.setScalar(mix(A.K, B.K, e)))); }
      mesh.instanceMatrix.needsUpdate = true; v.dirty = true; }
    if (paint < 1) { paint = Math.min(1, paint + (calm ? 1 : dt * 1.4)); for (let i = 0; i < N; i++) { const s = B.a[i] ? acc : tint, f = clamp(paint * 1.6 - B.P[i * 3 + 1] * .1), j = 1 + (swirl[i * 2] - .5) * .22, a = i * 3; cc[a] = mix(cc[a], s.r * j, f); cc[a + 1] = mix(cc[a + 1], s.g * j, f); cc[a + 2] = mix(cc[a + 2], s.b * j, f); mesh.setColorAt(i, C.setRGB(cc[a], cc[a + 1], cc[a + 2])); } mesh.instanceColor.needsUpdate = true; }
    if (!st.held()) { st.v *= Math.exp(-3 * dt); st.a += st.v + (calm ? 0 : dt * .32); } if (st.a !== v.pa) { g.rotation.y = st.a; v.pa = st.a; v.dirty = true; }
    h = damp(h, { volt: 1.35, weave: 2.35, cask: 2.35, conduit: 1.6 }[name], 3, calm ? 9 : dt); const D = 13.9 / Math.min(1, v.cam.aspect * 1.02), el = .3 + st.e; v.cam.position.set(0, h + Math.sin(el) * D, Math.cos(el) * D); v.cam.lookAt(0, h, 0);
  };
  paint = 0; v.layout(); return v;
}

/* ---------- 3. the production line ---------- */
function plant(canvas, sec) {
  const v = new View(canvas, { fov: 30, shadow: 11, key: [-7, 14, 10], power: 2.7, ambient: .36 }), s = v.scene; v.key.shadow.camera.far = 50; v.key.shadow.radius = 4; s.fog = new T.Fog('#dbe4ec', 34, 90);
  const navy = std('#143660', .38, .25), steel = std('#c3ccd5', .28, .75), white = std('#f4f7f9', .5), lime = std('#8ccb52', .42), green = std('#1f9652', .42), blue = std('#1d66a8', .4), dark = std('#1d2632', .5, .3), hot = std('#ff8a3c', .5, 0, { emissive: '#ff5a10', emissiveIntensity: .8 });
  const glass = new T.MeshStandardMaterial({ color: '#cfe6f5', transparent: true, opacity: .2, roughness: .08, metalness: .1, depthWrite: false, side: T.DoubleSide, forceSinglePass: true }), water = new T.MeshStandardMaterial({ color: '#4aa3dc', transparent: true, opacity: .5, roughness: .1, metalness: .1, depthWrite: false });
  const add = (geo, mat, x = 0, y = 0, z = 0, par = s, sh = true) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); if (sh && mat !== glass && mat !== water) m.castShadow = m.receiveShadow = true; par.add(m); return m; };
  const box = (w, h, d, mat, x, y, z, par) => add(new T.BoxGeometry(w, h, d), mat, x, y, z, par), cyl = (r, h, mat, x, y, z, par, r2 = r, seg = 32) => add(new T.CylinderGeometry(r2, r, h, seg), mat, x, y, z, par);
  const put = (n, k, x, y, z, ry = 0, par = s) => { const m = model(n); m.scale.setScalar(k); m.position.set(x, y, z); m.rotation.y = ry; par.add(m); return m; }, spin = [];
  const legs = (x0, x1, z, h) => { for (const x of [x0, x1]) for (const q of [-z, z]) box(.16, h, .16, navy, x, h / 2, q); };
  const f = new T.Mesh(new T.PlaneGeometry(240, 120), matte([0.5258, 0.6167, 0.6000], [0.7698, 0.8932, 1.0525])); f.rotation.x = -Math.PI / 2; f.receiveShadow = true; s.add(f);
  const mat = new T.Mesh(new T.PlaneGeometry(58, 6.4), matte([0.6264, 0.6761, 0.7600], [0.9457, 1.0466, 1.2055])); mat.rotation.x = -Math.PI / 2; mat.position.set(24, .012, 0); mat.receiveShadow = true; s.add(mat); for (const z of [-3.2, 3.2]) { const l = new T.Mesh(new T.PlaneGeometry(58, .1), lime); l.rotation.x = -Math.PI / 2; l.position.set(24, .02, z); s.add(l); }
  const pallet = (x, z, w = 3, d = 2.6) => { for (let i = 0; i < 5; i++) box(w, .09, d / 7, std('#b98f5f', .8), x, .42, z - d / 2 + (i + .5) * d / 5); for (const q of [-1, 0, 1]) box(.24, .36, d, std('#a57b4c', .85), x + q * (w / 2 - .14), .19, z); };
  // raw material
  pallet(-1.6, -.9, 3.4, 2.4); put('drum', .42, -2.5, .47, -1); put('drum', .42, -.7, .47, -1.1, 1); put('battery', .56, -2.7, 0, 1.5, .3); const sk = put('sack', .58, -.6, 0, 1.3, -.25); sk.rotation.x = -.12; put('battery', .56, -4.6, 0, .7, -.4); for (const [y, z] of [[.42, -2.5], [.42, -1.62], [1.18, -2.06]]) { const p = put('pipe', .44, -5, y, z, 0); p.rotation.y = Math.PI / 2; }
  // feed belt and grinder
  const belt = new T.Group(); belt.position.set(3.25, 2.02, 0); belt.rotation.z = .5; s.add(belt); box(6.6, .16, 1.5, dark, 0, 0, 0, belt); for (const z of [-.82, .82]) box(6.7, .34, .1, navy, 0, .06, z, belt); const cleats = []; for (let i = 0; i < 9; i++) cleats.push(box(.07, .12, 1.4, lime, 0, .13, 0, belt)); box(.18, 2.9, .18, navy, 5.2, 1.45, -.7); box(.18, 2.9, .18, navy, 5.2, 1.45, .7); box(.18, 1, .18, navy, 1.6, .5, -.7); box(.18, 1, .18, navy, 1.6, .5, .7);
  const ride = ['battery', 'sack', 'can', 'battery'].map((n, i) => { const m = put(n, n === 'battery' ? .3 : .24, 0, 0, 0, i); return m; });
  const G = 7.6, hop = add(new T.CylinderGeometry(1.75, .95, 1.5, 4, 1, true), std('#e9eef3', .4, .2, { side: T.DoubleSide }), G, 4.15); hop.rotation.y = Math.PI / 4; box(2.5, .12, 2.5, navy, G, 3.36, 0).visible = false;
  box(.2, 1.9, 2.1, navy, G - 1.2, 2.45, 0); box(.2, 1.9, 2.1, navy, G + 1.2, 2.45, 0); box(2.6, 1.9, .16, navy, G, 2.45, -1); add(new T.BoxGeometry(2.2, 1.8, .06), glass, G, 2.45, 1); box(2.7, .18, 2.2, lime, G, 3.42, 0).scale.y = .8; legs(G - 1.1, G + 1.1, .9, 1.5); add(new T.CylinderGeometry(1.1, .5, .9, 4, 1, true), steel, G, 1.05).rotation.y = Math.PI / 4;
  for (const [x, d] of [[-.55, 1], [.55, -1]]) { const r = new T.Group(); r.position.set(G + x, 2.5, 0); s.add(r); const c = cyl(.42, 1.8, steel, 0, 0, 0, r); c.rotation.x = Math.PI / 2; for (let i = 0; i < 30; i++) { const a = i * 1.257, t = box(.2, .2, .15, lime, Math.cos(a) * .48, Math.sin(a) * .48, -.8 + (i % 10) * .178, r); t.rotation.z = a; } spin.push([r, 'z', d * -2.6]); }
  // wash tank
  const W = 15.4; box(5.2, .14, 2.4, navy, W, 1.0, 0); for (const x of [-2.6, 2.6]) add(new T.BoxGeometry(.08, 1.7, 2.4), glass, W + x, 1.9); for (const z of [-1.2, 1.2]) add(new T.BoxGeometry(5.2, 1.7, .06), glass, W, 1.9, z); for (const x of [-2.6, 2.6]) for (const z of [-1.2, 1.2]) box(.13, 2.8, .13, navy, W + x, 1.4, z); for (const z of [-1.2, 1.2]) box(5.3, .12, .14, navy, W, 2.78, z);
  add(new T.BoxGeometry(5.1, 1.15, 2.3), water, W, 1.65); const surf = add(new T.PlaneGeometry(5.1, 2.3, 26, 10), new T.MeshStandardMaterial({ color: '#9fd4f2', transparent: true, opacity: .55, roughness: .06, metalness: .2, depthWrite: false }), W, 2.24, 0, s, false); surf.rotation.x = -Math.PI / 2;
  for (const x of [-1.3, 1.3]) { const w = new T.Group(); w.position.set(W + x, 2.45, 0); s.add(w); cyl(.09, 2.6, navy, 0, 0, 0, w).rotation.x = Math.PI / 2; for (let i = 0; i < 6; i++) { const b = new T.Group(); b.rotation.z = i * Math.PI / 3; w.add(b); box(.72, .06, 2, steel, .42, 0, 0, b); } spin.push([w, 'z', -1.5]); }
  box(3.6, .12, .12, steel, W, 4.1, 0); box(.12, 1.4, .12, steel, W, 3.4, -1.3); const drops = new T.InstancedMesh(new T.SphereGeometry(.035, 6, 5), blue, 60); s.add(drops); const dr = Array.from({ length: 60 }, () => [W - 1.7 + rnd() * 3.4, (rnd() - .5) * .5, rnd()]);
  // dryer
  const D = 23.4, can = cyl(1.75, 2.3, white, D, 2.5, 0, s, 1.75, 48); can.rotation.x = Math.PI / 2; can.material = new T.MeshStandardMaterial({ color: '#f4f7f9', roughness: .4, side: T.DoubleSide }); can.geometry = new T.CylinderGeometry(1.75, 1.75, 2.3, 48, 1, true); const back = cyl(1.75, .06, navy, D, 2.5, -1.12); back.rotation.x = Math.PI / 2; const rim = add(new T.TorusGeometry(1.72, .13, 12, 56), navy, D, 2.5, 1.15); add(new T.CircleGeometry(1.62, 40), glass, D, 2.5, 1.15);
  const tumb = new T.Group(); tumb.position.set(D, 2.5, 0); s.add(tumb); for (let i = 0; i < 6; i++) { const b = new T.Group(); b.rotation.z = i * Math.PI / 3; tumb.add(b); box(.42, .07, 2, steel, 1.5, 0, 0, b); } spin.push([tumb, 'z', -.9]); for (let i = 0; i < 3; i++) add(new T.TorusGeometry(.45 + i * .34, .045, 8, 40), hot, D, 2.5, -1.02, s, false); box(3, .5, 2.2, navy, D, .55, 0); box(3.3, .14, 2.5, lime, D, .85, 0); legs(D - 1.4, D + 1.4, .95, .3);
  // extruder: open barrel, turning screw, screen, die, cutter
  const E = 30.6, L = 7; box(2, 2.2, 2, navy, E - 1.9, 1.5, 0); box(1.4, .5, 1.6, lime, E - 1.9, 2.75, 0); for (let i = 0; i < 6; i++) box(.05, 1.4, 1.5, dark, E - 2.7 + i * .3, 1.5, 1.01).scale.z = .02; const eh = add(new T.CylinderGeometry(1.15, .42, 1.5, 4, 1, true), hop.material, E + .3, 3.75); eh.rotation.y = Math.PI / 4; box(.6, .6, .6, navy, E + .3, 2.85, 0);
  const shell = add(new T.CylinderGeometry(.66, .66, L, 40, 1, true, Math.PI / 2 - .5, Math.PI + .75), new T.MeshStandardMaterial({ color: '#c3ccd5', roughness: .3, metalness: .7, side: T.DoubleSide }), E + L / 2 - .6, 2.2); shell.rotation.z = Math.PI / 2; add(new T.CylinderGeometry(.64, .64, L, 32, 1, true), glass, E + L / 2 - .6, 2.2).rotation.z = Math.PI / 2;
  const screw = new T.Group(); screw.position.set(E - .6, 2.2, 0); s.add(screw); const shaft = cyl(.24, L, steel, L / 2, 0, 0, screw, .33); shaft.rotation.z = -Math.PI / 2; { const turns = 13, seg = 420, P = [], I = []; for (let i = 0; i <= seg; i++) { const u = i / seg, a = u * turns * 6.2832, x = u * (L - .2); for (const r of [.24, .57]) P.push(x, Math.cos(a) * r, Math.sin(a) * r); if (i < seg) { const k = i * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const m = new T.Mesh(g, new T.MeshStandardMaterial({ color: '#dfe5ea', roughness: .25, metalness: .8, side: T.DoubleSide })); screw.add(m); } spin.push([screw, 'x', 2.4]);
  const melt = add(new T.CylinderGeometry(.52, .52, 3.4, 32, 1, true), new T.MeshStandardMaterial({ color: '#5fd08a', emissive: '#1f9652', emissiveIntensity: .7, transparent: true, opacity: .55, roughness: .2, side: T.DoubleSide, depthWrite: false }), E + L - 2.3, 2.2, 0, s, false); melt.rotation.z = Math.PI / 2;
  for (let i = 0; i < 4; i++) { const t = add(new T.TorusGeometry(.76, .1, 10, 40), i > 1 ? hot : lime, E + 1.5 + i * 1.25, 2.2); t.rotation.y = Math.PI / 2; } legs(E + .8, E + L - 1.4, .5, 1.55); box(L - 1.2, .14, 1.2, navy, E + L / 2, 1.55, 0);
  const X = E + L - .3; box(.42, 2.6, 1.8, navy, X, 2.5, 0); const tex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#0c2342'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#8ccb52'; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) x.fillRect(i * 16 + 3, j * 16 + 3, 10, 10); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; })();
  for (const y of [2.2, 3.3]) { const d = add(new T.CircleGeometry(.44, 32), new T.MeshStandardMaterial({ map: tex, roughness: .4 }), X, y, .91, s, false); } box(.7, 1.3, 1.5, dark, X + .75, 2.2, 0);
  const strand = [], cols = [blue, green, lime, blue, green]; for (let i = 0; i < 5; i++) { const z = -.5 + i * .25, c = new T.CatmullRomCurve3([V(X + 1.1, 2.2, z), V(X + 1.7, 2.02, z), V(X + 2.5, 1.86, z), V(X + 3.2, 2.0, z)]); strand.push(add(new T.TubeGeometry(c, 24, .062, 8), cols[i])); } box(1.9, .5, 1.6, white, X + 2.2, 1.3, 0); add(new T.BoxGeometry(1.8, .1, 1.5), water, X + 2.2, 1.58); legs(X + 1.5, X + 2.9, .6, 1.05);
  box(1.5, 2.4, .12, navy, X + 4, 2.1, -.85); box(1.5, .14, 1.8, navy, X + 4, 3.3, 0); box(1.5, .14, 1.8, navy, X + 4, .95, 0); box(.12, 1.2, 1.8, navy, X + 4.72, 2.7, 0); add(new T.BoxGeometry(1.5, 2.3, .05), glass, X + 4, 2.1, .88); const rot = new T.Group(); rot.position.set(X + 3.95, 2.05, 0); s.add(rot); cyl(.3, 1.5, steel, 0, 0, 0, rot).rotation.x = Math.PI / 2; for (let i = 0; i < 8; i++) { const b = new T.Group(); b.rotation.z = i * Math.PI / 4; rot.add(b); box(.36, .08, 1.4, lime, .42, 0, 0, b); } spin.push([rot, 'z', -7]); legs(X + 3.4, X + 4.6, .7, .95);
  const Y = X + 6.9, sp = box(1.7, .1, 1, steel, X + 5.35, 1.72, 0); sp.rotation.z = -.28;
  // bag, heap, stacked bags
  add(new T.LatheGeometry([[0, 0], [.95, 0], [1.08, .12], [1.12, .7], [1.05, 1.35], [1.1, 1.5], [1.04, 1.5], [.98, 1.35]].map(p => new T.Vector2(...p)), 40), new T.MeshStandardMaterial({ color: '#f6f5ef', roughness: .65, side: T.DoubleSide }), Y, 0); add(new T.CylinderGeometry(1.128, 1.135, .3, 40, 1, true), green, Y, .72);
  const heap = new T.InstancedMesh(pelletGeo(7), std('#fff', .35), 420); heap.castShadow = heap.receiveShadow = true; s.add(heap); const PC = ['#1d66a8', '#1f9652', '#8ccb52', '#2f86c9']; for (let i = 0; i < 420; i++) { const r = Math.sqrt(rnd()) * 1, a = rnd() * 6.28; Q.setFromEuler(new T.Euler(rnd() * 6, rnd() * 6, rnd() * 6)); heap.setMatrixAt(i, M4.compose(P1.set(Y + Math.cos(a) * r, 1.22 + (1 - r * r) * .42 + rnd() * .05, Math.sin(a) * r), Q, S1.setScalar(.15))); heap.setColorAt(i, col(PC[i % 4])); }
  pallet(Y + 3.6, 0, 3.2, 2.8); for (let i = 0; i < 8; i++) { const b = put('sack', .5, Y + 3.6 + (i % 2 ? .82 : -.82) - .0, .62 + Math.floor(i / 2) * .42, .92, 0); b.rotation.set(-Math.PI / 2, 0, i % 4 > 1 ? .04 : -.04); }
  // tubes between machines
  const tubes = [[V(G + .3, .75, 0), V(G + 1.6, .8, 0), V(G + 3.0, 2.6, 0), V(G + 4.2, 3.5, 0), V(W - 2.2, 3.3, 0), V(W - 1.9, 2.6, 0)], [V(W + 2.2, 1.7, 0), V(W + 3, 1.6, 0), V(W + 4.0, 3.1, 0), V(D - 2.6, 4.5, 0), V(D - 1.0, 4.4, 0), V(D - .5, 3.5, 0)], [V(D + .8, 1.5, 0), V(D + 2.2, 1.4, 0), V(D + 3.6, 3.2, 0), V(E - 1.2, 5.3, 0), V(E + .1, 5.3, 0), V(E + .3, 4.2, 0)]].map(p => { const c = new T.CatmullRomCurve3(p); add(new T.TubeGeometry(c, 60, .3, 14), glass); for (let i = 1; i < 6; i++) { const r = add(new T.TorusGeometry(.33, .05, 8, 24), navy); r.position.copy(c.getPointAt(i / 6)); r.lookAt(P1.copy(r.position).add(c.getTangentAt(i / 6))); } return c.getSpacedPoints(96); });
  // moving chips
  const NC = small ? 220 : 380, chips = new T.InstancedMesh(new T.CylinderGeometry(.13, .12, .04, 5), std('#fff', .45), NC); chips.castShadow = true; chips.frustumCulled = false; s.add(chips); const ch = Array.from({ length: NC }, (_, i) => (chips.setColorAt(i, col(['#1d66a8', '#1f9652', '#8ccb52', '#1b1d21', '#e9e4d2'][i % 5])), [rnd(), rnd() - .5, rnd() - .5, rnd() * 6.28, .6 + rnd() * .7]));
  const SEG = [.5, 2.2, 5.5, 2.2, 4.2, 2.2, 3.2], TOT = SEG.reduce((a, b) => a + b);
  const NP = 90, pel = new T.InstancedMesh(pelletGeo(7), std('#fff', .35), NP); pel.castShadow = true; pel.frustumCulled = false; s.add(pel); const pp = Array.from({ length: NP }, (_, i) => (pel.setColorAt(i, col(PC[i % 4])), [rnd(), rnd() - .5, rnd() - .5]));
  const shots = [[20.5, 8.5, 41, 20.5, 3.2], [-1.6, 4.4, 14.5, -1.2, 2], [6.4, 5, 16, 6.8, 3.2], [W, 5.6, 14.5, W, 2.9], [D, 4.6, 14.5, D, 3.2], [E + 5, 5.4, 16.5, E + 5, 2.9], [Y + 1.6, 4.8, 13.6, Y + 1.7, 2]]; const cur = shots[0].slice(); v.step = 0;
  { // merge everything that never moves, so the whole plant costs a handful of draw calls
    const move = new Set([...spin.map(q => q[0]), ...cleats, ...ride, surf]), by = new Map(), gone = []; s.updateMatrixWorld(true);
    (function walk(o) { if (move.has(o) || o.isInstancedMesh || o.isLight) return; if (o.isMesh && !o.material.map && o !== f && o !== mat) { const k = o.material.uuid + o.castShadow; (by.get(k) ?? by.set(k, []).get(k)).push(o); gone.push(o); } o.children.forEach(walk); })(s);
    for (const L of by.values()) { let n = 0; const G = L.map(o => { const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld); n += g.attributes.position.count; return g; }), g = new T.BufferGeometry(); for (const a of ['position', 'normal', ...(L[0].material.vertexColors ? ['color'] : [])]) { const A = new Float32Array(n * 3); let k = 0; for (const x of G) { A.set(x.attributes[a].array, k); k += x.attributes[a].array.length; } g.setAttribute(a, new T.BufferAttribute(A, 3)); } const m = new T.Mesh(g, L[0].material); m.castShadow = m.receiveShadow = L[0].castShadow; m.renderOrder = L[0].material.transparent ? 2 : 0; s.add(m); }
    gone.forEach(o => { if (o.parent) o.children.length ? (o.visible = false) : o.parent.remove(o); });
  }
  v.tick = (t, dt) => {
    for (const [o, ax, w] of spin) o.rotation[ax] += w * dt; const u0 = t * .16;
    cleats.forEach((c, i) => { c.position.x = ((i / 9 + u0 * .8) % 1) * 6.4 - 3.2; });
    ride.forEach((m, i) => { const u = (i / 4 + u0 * .4) % 1, k = u < .84 ? u / .84 : 1, d = u < .84 ? 0 : (u - .84) / .16; const lx = -3.1 + k * 6.3, c = Math.cos(.5), q = Math.sin(.5); m.position.set(3.25 + lx * c - .12 * q + d * 1.35, 2.02 + lx * q + .12 * c + .05 + Math.sin(d * 3.1) * .25 - d * d * 1.5, 0); m.rotation.z = .5 * (1 - d) - d * 1.4; m.visible = d < .93; });
    const { position: pz, normal: nz } = surf.geometry.attributes, zp = pz.array, zn = nz.array; for (let i = 0; i < zp.length; i += 3) { const a = zp[i] * 3 + t * 3, b = zp[i + 1] * 4 - t * 2.3; zp[i + 2] = Math.sin(a) * .035 + Math.sin(b) * .03; zn[i] = -Math.cos(a) * .105; zn[i + 1] = -Math.cos(b) * .12; zn[i + 2] = 1; } pz.needsUpdate = nz.needsUpdate = true;
    dr.forEach(([x, z, o], i) => { const u = (o + t * 1.1) % 1; drops.setMatrixAt(i, M4.compose(P1.set(x, 4 - u * u * 1.7, z), Q.identity(), S1.set(1, 1.8, 1))); }); drops.instanceMatrix.needsUpdate = true;
    ch.forEach(([o, a, b, r, k], i) => { let q = ((o + t / TOT) % 1) * TOT, j = 0; while (q > SEG[j]) q -= SEG[j++]; const u = q / SEG[j]; let sc = k;
      if (j === 0) P1.set(G + a * 1.2, 2.3 - u * u * 1.5, b * 1.2); else if (j % 2) { const c = tubes[(j - 1) / 2], q = u * 96, n = Math.min(95, q | 0); P1.lerpVectors(c[n], c[n + 1], q - n); P1.y += a * .3; P1.z += b * .34; }
      else if (j === 2) { const dip = Math.sin(u * 9 + r) * .5; P1.set(W - 1.9 + u * 4.1, u > .94 ? 1.8 : 1.95 + dip * .32 - Math.abs(a) * .5 + (1 - Math.min(1, u * 12)) * .5, b * 1.9 * Math.min(1, u * 8) * Math.min(1, (1 - u) * 10)); }
      else if (j === 4) { const th = -t * 1.5 + r + u * 5, rr = .35 + Math.abs(a) * 1.9, up = Math.sin(th); P1.set(D + Math.cos(th) * rr * .95, 2.5 + (up > .5 ? up * rr : up * rr) - .15, b * 1.5); }
      else { if (u < .3) P1.set(E + .3 + a * .9 * (1 - u * 2.6), 4.3 - u * 5, b * .9 * (1 - u * 2.6)); else { const w = (u - .3) / .7; P1.set(E + .3 + w * (L - 3.6), 2.2 + Math.cos(t * 2.4 + r) * .4, Math.sin(t * 2.4 + r) * .4); sc *= 1 - ease(w) * .85; } }
      Q.setFromAxisAngle(S1.set(Math.sin(r), .5, Math.cos(r)).normalize(), r + t * (j === 2 ? .8 : 2.4)); chips.setMatrixAt(i, M4.compose(P1, Q, S1.setScalar(sc))); }); chips.instanceMatrix.needsUpdate = true;
    pp.forEach(([o, a, b], i) => { const u = (o + t * .62) % 1; if (u < .5) { const w = u * 2; P1.set(X + 4.2 + w * 2, 1.98 - w * .5, b * .8); } else { const w = u * 2 - 1; P1.set(X + 6.2 + w * .75 + a * w * .6, 1.5 + w * .5 - w * w * .75, b * .8); } Q.setFromAxisAngle(S1.set(a, .5, b).normalize(), t * 6 + i); pel.setMatrixAt(i, M4.compose(P1, Q, S1.setScalar(.15))); }); pel.instanceMatrix.needsUpdate = true;
    v.dirty = (v.n = (v.n | 0) + 1) % 2 === 1; const f0 = clamp(v.step, 0, 6), i = Math.min(5, Math.floor(f0)), k = ease(clamp((f0 - i - .12) / .76)), S = shots[i].map((q, j) => mix(q, shots[i + 1][j], k)); for (let j = 0; j < 5; j++) cur[j] = calm ? S[j] : damp(cur[j], S[j], 5, dt);
    const nar = v.cam.aspect < 1.25 ? Math.min(2.1, 1.25 / v.cam.aspect * 1.02) : 1, ov = clamp(1 - f0), far = mix(cur[2] * nar, cur[2] * Math.min(1.75, Math.max(1, 1.9 / v.cam.aspect)), ov); s.fog.near = far * 1.1 + 12; s.fog.far = far * 1.5 + 60; v.cam.position.set(cur[0] + Math.sin(t * .3) * .35 - 1.2, cur[1] * mix(1, nar, .5) + 1, far); v.cam.lookAt(cur[3], cur[4] - (v.low || 0), 0); v.key.position.set(cur[3] - 10, 12.5, 4.5); v.key.target.position.set(cur[3], 0, 0); const sh = mix(9.5, 30, ov), c = v.key.shadow.camera; if (Math.abs(c.right - sh) > .2) { c.left = -sh; c.right = sh; c.top = sh; c.bottom = -sh; c.updateProjectionMatrix(); }
  };
  v.layout = () => { v.cam.fov = 30; v.low = 0; }; v.layout(); return v;
}

/* ---------- 4. products table ---------- */
function goods(canvas) {
  const v = new View(canvas, { fov: 27, shadow: 12, key: [-7, 14, 9], power: 2.4, ambient: .6 }), g = new T.Group(); v.scene.add(g, shadowFloor(.34, 90)); const put = (n, x, y, z, r = 0) => { const m = model(n); m.position.set(x, y, z); m.rotation.y = r; g.add(m); return m; };
  put('drum', -7.2, 0, -1.4); put('can', -4.8, 0, 1.9, .28); put('crate', -2.6, 0, -1.7, .12); put('crate', -2.6, 1.95, -1.7, .08); put('battery', -1.5, 0, 2.1, -.2); for (const [x, y] of [[2, .95], [3.95, .95], [5.9, .95], [2.98, 2.6], [4.92, 2.6]]) put('pipe', x, y, -1.2); for (const y of [0, .62, 1.24]) put('bucket', 9.2, y, -.8); const s = put('sack', 7.6, 0, 1.9, -.25); s.rotation.x = -.1;
  const F = { all: [.9, 2.75, 0, 22.5], battery: [-1.5, 1.2, 2.1, 12.5], sack: [7.6, 1.9, 1.9, 14], drum: [-6.4, 2.8, 0, 17], pipe: [3.95, 1.9, -1, 15.5], crate: [-2.4, 2, -1.7, 15] }, cur = [...F.all], st = { a: -.12, e: 0, v: 0 }; let to = 'all'; dragTurn(canvas, st, 1.1); v.focus = k => { to = F[k] ? k : 'all'; wake(); };
  v.tick = (t, dt) => { const f = F[to]; for (let i = 0; i < 4; i++) cur[i] = calm ? f[i] : damp(cur[i], f[i], 3.2, dt); if (!st.held()) { st.v *= Math.exp(-3 * dt); st.a = clamp(st.a + st.v, -1.1, 1.1); if (!calm) st.a = damp(st.a, Math.sin(t * .25) * .32, .5, dt); } const el = .2 + st.e, D = cur[3] * Math.max(1, 2.05 / v.cam.aspect * (to === 'all' ? 1 : .62)); v.cam.position.set(cur[0] + Math.sin(st.a) * Math.cos(el) * D, cur[1] + Math.sin(el) * D, cur[2] + Math.cos(st.a) * Math.cos(el) * D); v.cam.lookAt(cur[0], cur[1], cur[2]); }; return v;
}

/* ---------- mount ---------- */
const $ = i => document.getElementById(i), mount = (id, fn, ...a) => { const c = $(id); try { const v = fn(c, ...a); c.closest('section').classList.add('live'); return v; } catch (e) { console.error(id, e); c.remove(); return null; } };
const v1 = mount('gl-hero', hero); window.dispatchEvent(new CustomEvent('ar3d', { detail: { hero: v1 } }));
const later = window.requestIdleCallback ? f => requestIdleCallback(f, { timeout: 1200 }) : f => setTimeout(f, 200);
later(() => { const v2 = mount('gl-stage', stage); later(() => { const v3 = calm ? null : mount('gl-line', plant); if (calm) $('gl-line')?.remove(); later(() => { const v4 = mount('gl-goods', goods); Object.assign(api, { hero: v1, stage: v2, line: v3, goods: v4 }); window.dispatchEvent(new CustomEvent('ar3d', { detail: api })); }); }); });
