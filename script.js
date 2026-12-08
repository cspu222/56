'use strict';
/* CSPU Open World – Three.js port. World units are metres. Facing: yaw 0 = +Z, forward = (sin yaw, cos yaw). */
const P = 80, RW = 14, N = 8, SIZE = (N - 1) * P;
const MOBILE = /Android|iPhone|iPad/i.test(navigator.userAgent);
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a), ri = (a, b) => Math.floor(rnd(a, b)), pick = a => a[ri(0, a.length)];
const angDiff = (a, b) => ((b - a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
const rightOf = (dx, dz) => ({ x: -dz, z: dx });
let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const inb = (i, j) => i >= 0 && j >= 0 && i < N && j < N;
let gt = 0;                                                   // game clock (s) for traffic signals
const green = (dx, dz) => { const t = gt % 24; return Math.abs(dx) > Math.abs(dz) ? t < 10 : (t >= 12 && t < 22); };
const canCross = (alongX, d) => { const t = gt % 24; return alongX ? (t + d < 12 || t >= 22) : (t >= 10 && t + d < 24); };

/* ---------- renderer / scene ---------- */
const renderer = new THREE.WebGLRenderer({ canvas: $('game'), antialias: !MOBILE });
renderer.setPixelRatio(Math.min(devicePixelRatio, MOBILE ? 1.5 : 2));
renderer.shadowMap.enabled = !MOBILE;
const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0x9ab8e0, .0015);
const cam = new THREE.PerspectiveCamera(60, 1, .2, 500);
const hemi = new THREE.HemisphereLight(0xbcd4ff, 0x333344, .6); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2e0, 1); sun.castShadow = !MOBILE; sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, far: 400 }); sun.shadow.camera.updateProjectionMatrix(); scene.add(sun, sun.target);
const moon = new THREE.DirectionalLight(0x6f86d6, 0); scene.add(moon);
const spot = new THREE.SpotLight(0xfff4d0, 0, 55, .6, .5); scene.add(spot, spot.target);
function resize() { renderer.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const BOX = new THREE.BoxGeometry(1, 1, 1), SPH = new THREE.SphereGeometry(.5, 10, 8), CYL = new THREE.CylinderGeometry(.5, .5, 1, 14);
const matCache = new Map(); const M = c => { let m = matCache.get(c); if (!m) matCache.set(c, m = new THREE.MeshStandardMaterial({ color: c, roughness: .7 })); return m; };
function mesh(g, m, sx, sy, sz, x, y, z, parent) { const o = new THREE.Mesh(g, m); o.scale.set(sx, sy, sz); o.position.set(x, y, z); if (parent) parent.add(o); return o; }

/* ---------- city ---------- */
const buildings = [], mats = [], dummy = new THREE.Object3D();
const roadMat = new THREE.MeshStandardMaterial({ color: 0x222226, roughness: .85 });
const lampMat = new THREE.MeshStandardMaterial({ color: 0xeeeeee, emissive: 0xffd88c, emissiveIntensity: 0 });
const sigMat = [new THREE.MeshBasicMaterial({ color: 0xff2a2a }), new THREE.MeshBasicMaterial({ color: 0xff2a2a })];

function winTex(wall, emit, s) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); let r = s * 9301 + 49297;
  const lit = [0, 1, 2, 3].map(() => ((r = (r * 9301 + 49297) % 233280) / 233280) < .6);
  x.fillStyle = emit ? '#000' : wall; x.fillRect(0, 0, 64, 64);
  for (let k = 0; k < 4; k++) { const ox = (k % 2) * 32, oy = (k >> 1) * 32; x.fillStyle = emit ? (lit[k] ? '#ffd180' : '#000') : '#1c2a3d'; x.fillRect(ox + 6, oy + 6, 20, 18); }
  return c;
}
const WALLS = ['#9e9a8f', '#738089', '#b08d73', '#595e66', '#bfbdb3'], wallCv = WALLS.map((w, i) => winTex(w, false, i + 3)), emiCv = WALLS.map((w, i) => winTex(w, true, i + 3));
const bmat = {};
function buildingMat(ci, fl) {
  const k = ci * 100 + fl; if (bmat[k]) return bmat[k];
  const t = new THREE.CanvasTexture(wallCv[ci]), e = new THREE.CanvasTexture(emiCv[ci]);
  for (const x of [t, e]) { x.wrapS = x.wrapT = THREE.RepeatWrapping; x.repeat.set(4, fl / 2); }
  const m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: e, emissive: 0xffffff, emissiveIntensity: 0, roughness: .6, metalness: .1 });
  mats.push(m); return bmat[k] = m;
}
function buildCity() {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(SIZE + 160, SIZE + 160), roadMat); ground.rotation.x = -Math.PI / 2; ground.position.set(SIZE / 2, 0, SIZE / 2); ground.receiveShadow = true; scene.add(ground);
  const lineM = new THREE.MeshBasicMaterial({ color: 0xe6bf19 });
  for (let i = 0; i < N; i++) { mesh(BOX, lineM, .3, .02, SIZE, i * P, .02, SIZE / 2, scene); mesh(BOX, lineM, SIZE, .02, .3, SIZE / 2, .02, i * P, scene); }

  const walkI = new THREE.InstancedMesh(BOX, new THREE.MeshStandardMaterial({ color: 0x808080, roughness: .9 }), (N - 1) ** 2);
  const sign = new THREE.InstancedMesh(BOX, new THREE.MeshBasicMaterial(), 4 * (N - 1) ** 2); const groups = {}; let wi = 0, si = 0;
  const SC = [0xff3333, 0x3399ff, 0xffcc19, 0x33ff80, 0xff66e6, 0xff9919];
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < N - 1; j++) {
    const cx = (i + .5) * P, cz = (j + .5) * P;
    dummy.position.set(cx, .15, cz); dummy.scale.set(P - RW, .3, P - RW); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); walkI.setMatrixAt(wi++, dummy.matrix);
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      const lx = cx + (a - .5) * 28, lz = cz + (b - .5) * 28, fl = ri(2, 9) * 2 || 4, ci = Math.floor(R() * 5), key = ci * 100 + fl;
      (groups[key] = groups[key] || { ci, fl, list: [] }).list.push([lx, .3 + fl * 1.6, lz, fl * 3.2]);
      buildings.push({ x0: lx - 12, x1: lx + 12, z0: lz - 12, z1: lz + 12 });
      dummy.position.set(lx, 3.4, lz + (b === 0 ? -12.3 : 12.3)); dummy.scale.set(22, 2.2, .5); dummy.updateMatrix(); sign.setMatrixAt(si, dummy.matrix); sign.setColorAt(si++, new THREE.Color(SC[ri(0, 6)]));
    }
  }
  walkI.frustumCulled = sign.frustumCulled = false; scene.add(walkI, sign);
  for (const g of Object.values(groups)) {
    const im = new THREE.InstancedMesh(BOX, buildingMat(g.ci, g.fl), g.list.length); im.frustumCulled = false; im.castShadow = true;
    g.list.forEach((p, k) => { dummy.position.set(p[0], p[1], p[2]); dummy.scale.set(24, p[3], 24); dummy.updateMatrix(); im.setMatrixAt(k, dummy.matrix); }); scene.add(im);
  }
  // streetlights + signals
  const lampPts = [], sigPts = [];
  for (let i = 0; i < N; i++) for (let k = 20; k < SIZE; k += 40) { lampPts.push([i * P + RW / 2 + .6, k], [k, i * P + RW / 2 + .6]); }
  const poleM = M(0x333338), poles = new THREE.InstancedMesh(CYL, poleM, lampPts.length), lamps = new THREE.InstancedMesh(SPH, lampMat, lampPts.length);
  lampPts.forEach((p, k) => { dummy.position.set(p[0], 3.5, p[1]); dummy.scale.set(.3, 7, .3); dummy.updateMatrix(); poles.setMatrixAt(k, dummy.matrix); dummy.position.set(p[0], 7.2, p[1]); dummy.scale.set(.7, .7, .7); dummy.updateMatrix(); lamps.setMatrixAt(k, dummy.matrix); });
  poles.frustumCulled = lamps.frustumCulled = false; scene.add(poles, lamps);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (const sx of [-1, 1]) for (const sz of [-1, 1]) sigPts.push([i * P + sx * (RW / 2 + 1.2), j * P + sz * (RW / 2 + 1.2), sx, sz]);
  const sp = new THREE.InstancedMesh(CYL, poleM, sigPts.length), hx = new THREE.InstancedMesh(SPH, sigMat[0], sigPts.length), hz = new THREE.InstancedMesh(SPH, sigMat[1], sigPts.length);
  sigPts.forEach((p, k) => {
    dummy.position.set(p[0], 2.6, p[1]); dummy.scale.set(.3, 5.2, .3); dummy.updateMatrix(); sp.setMatrixAt(k, dummy.matrix);
    dummy.position.set(p[0] - p[2] * .45, 5.4, p[1]); dummy.scale.set(.45, .45, .45); dummy.updateMatrix(); hx.setMatrixAt(k, dummy.matrix);
    dummy.position.set(p[0], 5.4, p[1] - p[3] * .45); dummy.updateMatrix(); hz.setMatrixAt(k, dummy.matrix);
  });
  sp.frustumCulled = hx.frustumCulled = hz.frustumCulled = false; scene.add(sp, hx, hz);
}
function hitBuilding(x, z, r) { for (const b of buildings) if (x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) return true; return false; }
function groundH(x, z) { if (x < 0 || z < 0 || x > SIZE || z > SIZE) return 0; const a = x % P, b = z % P; return a > RW / 2 && a < P - RW / 2 && b > RW / 2 && b < P - RW / 2 ? .3 : 0; }

/* ---------- humans ---------- */
const SKIN = [0xf5cdb0, 0xd9a680, 0xa67352, 0x664533], CLOTH = [0xb31a1a, 0x264da6, 0x268040, 0x1a1a1f, 0xe6e6e6, 0x808080, 0xe6801a, 0x8033a0], PANTS = [0x1f264d, 0x1a1a1a, 0x594d38, 0x404047], HAIR = [0x0d0d0d, 0x40261a, 0xccA64d, 0x999999, 0x99401a];
function makeHuman() {
  const g = new THREE.Group(), root = new THREE.Group(); root.scale.setScalar(rnd(.93, 1.07)); g.add(root);
  const sh = M(pick(CLOTH)), sk = M(pick(SKIN)), pa = M(pick(PANTS)), ha = M(pick(HAIR));
  mesh(BOX, sh, .5, .6, .28, 0, 1.2, 0, root); mesh(SPH, sk, .26, .26, .26, 0, 1.67, 0, root);
  if (Math.random() > .15) mesh(SPH, ha, .27, .2, .28, 0, 1.74, -.03, root);
  const limb = (x, y, w, h, d, cy, m) => { const p = new THREE.Group(); p.position.set(x, y, 0); root.add(p); mesh(BOX, m, w, h, d, 0, cy, 0, p); return p; };
  return { g, legL: limb(-.13, .9, .2, .9, .22, -.45, pa), legR: limb(.13, .9, .2, .9, .22, -.45, pa), armL: limb(-.34, 1.48, .13, .6, .15, -.3, sh), armR: limb(.34, 1.48, .13, .6, .15, -.3, sh), speed: 0, air: false, startled: false, ph: 0 };
}
function animHuman(h, dt) {
  const amp = clamp(h.speed / 1.2, 0, 1) * (.55 + .45 * clamp(h.speed / 6, 0, 1)); h.ph += h.speed * 3.2 * dt; const s = Math.sin(h.ph) * amp, k = 1 - Math.exp(-20 * dt);
  let l = s, r = -s, al = -s * .9, ar = s * .9;
  if (h.air) { l = -.6; r = .35; al = ar = -2.6; } else if (h.startled) al = ar = -2.1;
  for (const [o, v] of [[h.legL, l], [h.legR, r], [h.armL, al], [h.armR, ar]]) o.rotation.x += (v - o.rotation.x) * k;
}

/* ---------- cars ---------- */
const SPECS = [
  { n: 'Sports', c: 0xc01010, w: 1.9, h: .5, l: 4.4, cab: .45, wr: .34, top: 55, acc: 16 },
  { n: 'SUV', c: 0x1a1f29, w: 2, h: .85, l: 4.8, cab: .7, wr: .42, top: 38, acc: 11 },
  { n: 'Taxi', c: 0xf2c10d, w: 1.9, h: .65, l: 4.6, cab: .55, wr: .34, top: 40, acc: 9 },
  { n: 'Sedan', c: 0x2650a0, w: 1.85, h: .65, l: 4.6, cab: .55, wr: .34, top: 42, acc: 9 }];
const cars = [], parked = [], traffic = [];
function makeCar(type, x, z, yaw) {
  const s = SPECS[type], g = new THREE.Group(), b = .25;
  const body = mesh(BOX, new THREE.MeshStandardMaterial({ color: s.c, roughness: .25, metalness: .5 }), s.w, s.h, s.l, 0, b + s.h / 2, 0, g); body.castShadow = true;
  mesh(BOX, M(0x0d1219), s.w * .88, s.cab, s.l * .52, 0, b + s.h + s.cab / 2, -s.l * .08, g);
  const head = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: .1 }), brake = new THREE.MeshStandardMaterial({ color: 0x990000, emissive: 0xff0000, emissiveIntensity: .05 });
  for (const sx of [-1, 1]) { mesh(BOX, head, .4, .16, .1, sx * s.w * .33, b + s.h * .55, s.l / 2, g); mesh(BOX, brake, .45, .14, .08, sx * s.w * .35, b + s.h * .6, -s.l / 2, g); }
  if (s.n === 'Taxi') mesh(BOX, new THREE.MeshBasicMaterial({ color: 0xfff2b0 }), .6, .2, .25, 0, b + s.h + s.cab + .1, -s.l * .08, g);
  const wheels = [];
  for (let i = 0; i < 4; i++) {
    const p = new THREE.Group(); p.rotation.order = 'YXZ'; p.position.set((i % 2 ? 1 : -1) * (s.w / 2 - .08), s.wr, (i < 2 ? 1 : -1) * s.l * .32); g.add(p);
    const w = mesh(CYL, M(0x0d0d0d), s.wr * 2, .26, s.wr * 2, 0, 0, 0, p); w.rotation.z = Math.PI / 2; wheels.push(p);
  }
  scene.add(g);
  const c = { g, s, x, z, yaw, speed: 0, steer: 0, wheels, head, brake, brakeOn: false, driven: false, ai: null, spin: 0 }; cars.push(c); return c;
}
function driveCar(c, dt, th, br, st) {
  const s = c.s;
  if (th > 0) c.speed += th * s.acc * (1 - Math.min(1, (c.speed / s.top) ** 2)) * dt;
  if (br > 0) { if (c.speed > .5) c.speed -= br * 24 * dt; else if (c.driven) c.speed = Math.max(c.speed - br * s.acc * .5 * dt, -8); else c.speed *= Math.pow(.01, dt); }
  if (!th && !br) c.speed *= Math.pow(.7, dt);
  c.brakeOn = br > 0 && c.speed > .5;
  const ang = st * (.6 - .45 * Math.min(1, Math.abs(c.speed) / s.top)); c.steer += (ang - c.steer) * Math.min(1, 8 * dt);
  c.yaw -= c.steer * c.speed / 2.8 * dt;
  const nx = c.x + Math.sin(c.yaw) * c.speed * dt, nz = c.z + Math.cos(c.yaw) * c.speed * dt;
  if (hitBuilding(nx, nz, 1.5) || nx < -70 || nz < -70 || nx > SIZE + 70 || nz > SIZE + 70) { thud(Math.abs(c.speed)); c.speed *= -.3; } else { c.x = nx; c.z = nz; }
  if (c.driven) for (const o of cars) if (o !== c) { const dx = o.x - c.x, dz = o.z - c.z, d = Math.hypot(dx, dz); if (d < 3.6 && d > .01) { c.x -= dx / d * (3.6 - d) * .5; c.z -= dz / d * (3.6 - d) * .5; if (Math.abs(c.speed) > 4) thud(Math.abs(c.speed)); c.speed *= .6; } }
}
function syncCar(c, dt) {
  c.g.position.set(c.x, 0, c.z); c.g.rotation.y = c.yaw; c.spin += c.speed * dt / c.s.wr;
  c.wheels.forEach((w, i) => { w.rotation.x = c.spin; if (i < 2) w.rotation.y = -c.steer; });
  const lamps = (c.ai || c.driven) && night > .3;
  c.head.emissiveIntensity = lamps ? 3 : .1; c.brake.emissiveIntensity = c.brakeOn ? 3 : lamps ? 1 : .05;
}

/* ---------- traffic ---------- */
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
function aiTarget(c, d) { const a = c.ai; a.dx = d[0]; a.dz = d[1]; const r = rightOf(d[0], d[1]); a.tx = a.ti * P + r.x * 3.5; a.tz = a.tj * P + r.z * 3.5; }
function makeTraffic() {
  const c = makeCar(ri(0, 4), 0, 0, 0), fi = ri(0, N), fj = ri(0, N), d = pick(DIRS.filter(d => inb(fi + d[0], fj + d[1])));
  c.ai = { fi, fj, ti: fi + d[0], tj: fj + d[1], cruise: rnd(8, 13), stuck: 0, ghost: 0 }; aiTarget(c, d);
  const t = rnd(.2, .8), r = rightOf(d[0], d[1]); c.x = (fi + d[0] * t) * P + r.x * 3.5; c.z = (fj + d[1] * t) * P + r.z * 3.5; c.yaw = Math.atan2(d[0], d[1]); c.speed = c.ai.cruise * .5; traffic.push(c);
}
function updateTraffic(c, dt) {
  const a = c.ai; let fwd = (a.tx - c.x) * a.dx + (a.tz - c.z) * a.dz;
  if (fwd < 6) {
    const cur = [a.ti - a.fi, a.tj - a.fj], opts = DIRS.filter(d => inb(a.ti + d[0], a.tj + d[1]) && !(d[0] === -cur[0] && d[1] === -cur[1]));
    const pk = !opts.length ? [-cur[0], -cur[1]] : (opts.some(d => d[0] === cur[0] && d[1] === cur[1]) && Math.random() < .6 ? cur : pick(opts));
    a.fi = a.ti; a.fj = a.tj; a.ti += pk[0]; a.tj += pk[1]; aiTarget(c, pk); fwd = (a.tx - c.x) * a.dx + (a.tz - c.z) * a.dz;
  }
  let lim = a.cruise; const g = green(a.dx, a.dz);
  if (!g && fwd > 8.5 && fwd < 28) lim = Math.min(lim, (fwd - 8.5) * .9);
  if (a.ghost > 0) a.ghost -= dt; else {
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    for (const o of obstacles) { if (o === c) continue; const vx = o.x - c.x, vz = o.z - c.z, f = vx * fx + vz * fz, l = Math.abs(vx * fz - vz * fx); if (f > 2.4 && f < 14 && l < 1.7) lim = Math.min(lim, Math.max(0, f - 2.4 - 3) * 1.2); }
  }
  c.speed += clamp(lim - c.speed, -9 * dt, 3 * dt);
  a.stuck = (c.speed < .2 && g) ? a.stuck + dt : 0; if (a.stuck > 6) { a.ghost = 3; a.stuck = 0; }
  const want = Math.atan2(a.tx - c.x, a.tz - c.z), step = 1.9 * dt * clamp(c.speed / 4 + .2, 0, 1); c.yaw += clamp(angDiff(c.yaw, want), -step, step);
  c.x += Math.sin(c.yaw) * c.speed * dt; c.z += Math.cos(c.yaw) * c.speed * dt; c.brakeOn = lim < c.speed - .3 || c.speed < .1;
}

/* ---------- pedestrians ---------- */
const LINES = ['Nice weather, huh?', 'Seen the traffic?', 'Rent is crazy here.', 'Late for work again!', 'Love this city.', 'New club downtown?', 'See you tonight!', 'Coffee later?'], SHOUTS = ['Hey! Watch it!', 'Slow down!', 'Crazy driver!', 'Whoa!'];
const OPT = [[-1, 0, 1, 0, -1, 3], [1, 0, 0, 0, -1, 2], [1, 0, 3, 0, 1, 1], [-1, 0, 2, 0, 1, 0]], peds = [];
function corner(bi, bj, c) { const a = RW / 2 + 2.5, x0 = bi * P + a, x1 = (bi + 1) * P - a, z0 = bj * P + a, z1 = (bj + 1) * P - a; return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]][c]; }
function makePed() {
  const h = makeHuman(); scene.add(h.g);
  const p = { h, bi: ri(0, N - 1), bj: ri(0, N - 1), corner: ri(0, 4), dir: Math.random() < .5 ? 1 : -1, talk: 0, react: 0, cool: 5, rt: 0, sm: rnd(.85, 1.25), crossing: false, want: false, cx: false, just: false, el: null, text: '', partner: null, fx: 0, fz: 0, yaw: 0, nb: 0, nj: 0, nc: 0 };
  const a = corner(p.bi, p.bj, p.corner), nc = (p.corner + p.dir + 4) % 4, b = corner(p.bi, p.bj, nc), t = Math.random();
  p.x = a[0] + (b[0] - a[0]) * t; p.z = a[1] + (b[1] - a[1]) * t; p.corner = nc; p.t = corner(p.bi, p.bj, nc); peds.push(p);
}
function say(p, s) { p.text = s; if (!p.el) { p.el = document.createElement('div'); p.el.className = 'bubble'; $('bubbles').appendChild(p.el); } p.el.textContent = s; }
function hush(p) { p.text = ''; if (p.el) p.el.style.display = 'none'; }
function face(p, x, z, dt) { const d = Math.atan2(x - p.x, z - p.z); p.yaw += angDiff(p.yaw, d) * Math.min(1, 6 * dt); }
function updatePed(p, dt) {
  p.cool -= dt; p.rt -= dt;
  if (p.rt <= 0) {
    p.rt = .3;
    if (p.react <= 0 && p.talk <= 0) {
      if (player.car && player.car.speed > 6 && p.cool <= 0 && Math.hypot(player.x - p.x, player.z - p.z) < 10) { p.react = 1.8; p.fx = player.x; p.fz = player.z; say(p, pick(SHOUTS)); p.cool = 8; }
      else if (p.cool <= 0 && !p.crossing && !p.want) for (const o of peds) {
        if (o === p || o.talk > 0 || o.react > 0 || o.cool > 0 || o.crossing || o.want || (o.x - p.x) ** 2 + (o.z - p.z) ** 2 > 4) continue;
        p.talk = o.talk = rnd(3, 5); p.partner = o; o.partner = p; p.cool = o.cool = 25; say(p, pick(LINES)); say(o, pick(LINES)); break;
      }
    }
  }
  const h = p.h;
  if (p.react > 0) { p.react -= dt; h.speed = 0; h.startled = true; face(p, p.fx, p.fz, dt); if (p.react <= 0) { h.startled = false; hush(p); } }
  else if (p.talk > 0) { p.talk -= dt; h.speed = 0; if (p.partner) face(p, p.partner.x, p.partner.z, dt); if (p.talk <= 0) hush(p); }
  else if (p.want) { h.speed = 0; if (canCross(p.cx, 5)) { p.want = false; p.crossing = true; p.t = corner(p.nb, p.nj, p.nc); } }
  else {
    const dx = p.t[0] - p.x, dz = p.t[1] - p.z, d = Math.hypot(dx, dz);
    if (d < .6) {
      h.speed = 0;
      if (p.crossing) { p.crossing = false; p.bi = p.nb; p.bj = p.nj; p.corner = p.nc; p.just = true; } else p.just = false;
      let went = false;
      if (!p.just && Math.random() < .3) { const o = ri(0, 2) * 3, ox = OPT[p.corner][o], oz = OPT[p.corner][o + 1]; p.nb = p.bi + ox; p.nj = p.bj + oz; p.nc = OPT[p.corner][o + 2]; if (p.nb >= 0 && p.nj >= 0 && p.nb < N - 1 && p.nj < N - 1) { p.want = true; p.cx = ox !== 0; went = true; } }
      if (!went) { if (Math.random() < .1) p.dir = -p.dir; p.corner = (p.corner + p.dir + 4) % 4; p.t = corner(p.bi, p.bj, p.corner); }
    } else { const sp = p.crossing ? 3.2 : 1.3 * p.sm; face(p, p.t[0], p.t[1], dt); p.x += dx / d * sp * dt; p.z += dz / d * sp * dt; h.speed = sp; }
  }
  h.g.position.set(p.x, groundH(p.x, p.z), p.z); h.g.rotation.y = p.yaw; animHuman(h, dt);
  if (p.el && p.text) { const v = new THREE.Vector3(p.x, h.g.position.y + 2.3, p.z).project(cam); const ok = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1; p.el.style.display = ok ? '' : 'none'; p.el.style.left = (v.x * .5 + .5) * innerWidth + 'px'; p.el.style.top = (-v.y * .5 + .5) * innerHeight + 'px'; }
}

/* ---------- player ---------- */
const player = { x: 3 * P - 9.5, z: 3 * P + 27, y: 0, vy: 0, yaw: 0, car: null, human: makeHuman(), spd: 0 };
scene.add(player.human.g);
let camYaw = Math.PI, camPitch = .3, idle = 0;
const input = { mx: 0, my: 0, gas: 0, brake: 0, steer: 0, run: false, jump: false, enter: false, lx: 0, ly: 0 };
const keys = {};
function updatePlayer(dt) {
  input.mx = 0; input.my = 0;
  const kx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), ky = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  const mx = clamp(joy.x + kx, -1, 1), my = clamp(joy.y + ky, -1, 1);
  if (input.enter) { input.enter = false; player.car ? exitCar() : enterCar(); }
  if (player.car) {
    const c = player.car; driveCar(c, dt, Ma
