// Los personajes del Duelo de magos cobran vida: la figurita se transforma en el personaje,
// anda como él, ataca con su hechizo, el rival muere a su manera y vuelve a ser figurita.
// El guion de cada uno está en docs/animaciones.md.
import * as THREE from 'three';
import { template, Actor } from '../core/actor.js';
import { ease, burst, shockwave, shatter, volumePoints, spriteTexture, glowMaterial } from '../core/fx.js';
import { beam, dome, column, stream, smoke } from '../core/spells.js';
import { squarePos } from '../core/squares.js';
import { sfx, buzz } from '../core/audio.js';
import { loadGLB } from './assets.js';

const BASE = import.meta.env.BASE_URL + 'packs/magos/rig/';
const LUZ = '#6cb6ff', SOMBRA = '#3fdc8a';
const TAU = Math.PI * 2;
const restYaw = (color) => (color === 'white' ? Math.PI : 0);
const yawTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const shortAngle = (from, to) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));

// ---------- Capas de movimiento ----------
const breathe = (A, t, w) => {
  const R = A.rig;
  A.turn(R.chest, Math.sin(t * 1.7) * 0.025, 0, 0, w);
  A.turn(R.head, 0, Math.sin(t * 0.7) * 0.08, 0, w);
};

// Paso de persona. A.stride avanza con la distancia recorrida, así los pies no patinan.
function walking(st = {}) {
  const legs = st.legs ?? 0.38, arms = st.arms ?? 0.28, lean = st.lean ?? 0, bob = st.bob ?? 1;
  return (A, t, w) => {
    const R = A.rig, ph = A.stride * TAU;
    const s = Math.sin(ph), c = Math.cos(ph);
    A.turn(R.L.thigh, -s * legs, 0, 0, w);
    A.turn(R.R.thigh, s * legs, 0, 0, w);
    A.turn(R.L.shin, Math.max(0, c) * legs * 1.3, 0, 0, w);
    A.turn(R.R.shin, Math.max(0, -c) * legs * 1.3, 0, 0, w);
    if (st.hold !== 'L') A.turn(R.L.upper, s * arms, 0, 0, w);
    if (st.hold !== 'R') A.turn(R.R.upper, -s * arms, 0, 0, w);
    A.turn(R.hips, 0, s * 0.07, 0, w);
    A.turn(R.chest, lean, -s * 0.09, 0, w);
    A.lift.y += (0.012 * (1 - Math.abs(s)) - 0.006) * bob * w;
  };
}

// Brazo de la varita apuntando al frente. k (0…1) lo sube; flick añade un latigazo.
function aiming(side, pose, { up = 1.3, out = 0.15 } = {}) {
  const sgn = side === 'L' ? -1 : 1;
  return (A, t, w) => {
    const R = A.rig[side], k = pose.k;
    A.turn(R.upper, -up * k, 0, sgn * out * k, w);
    A.turn(R.fore, -0.35 * k - (pose.flick ?? 0) * 0.5, 0, 0, w);
    A.turn(R.hand, -(pose.flick ?? 0) * 0.6, 0, 0, w);
    A.turn(A.rig.chest, 0, -sgn * 0.12 * k, 0, w);
  };
}

// Anima una propiedad de 0 a 1 (o de a a b) y espera.
const to = (B, obj, key, b, d, e = ease.inOut) => { const a = obj[key]; return B.clock.tween(d, (t) => { obj[key] = a + (b - a) * t; }, e); };

async function turnTo(B, A, yaw, d = 0.28) {
  const y0 = A.root.rotation.y, y1 = shortAngle(y0, yaw);
  if (Math.abs(y1 - y0) < 0.04) return;
  await B.clock.tween(d * Math.min(1.5, 0.5 + Math.abs(y1 - y0) / 2), (t) => { A.root.rotation.y = y0 + (y1 - y0) * t; });
}

// Punta de la varita: la mano más un poco hacia delante del personaje.
function wandTip(A, side, out = new THREE.Vector3()) {
  A.where(A.rig[side]?.hand, out);
  const f = new THREE.Vector3(Math.sin(A.root.rotation.y), 0, Math.cos(A.root.rotation.y));
  return out.addScaledVector(f, A.height * 0.08).add(new THREE.Vector3(0, A.height * 0.03, 0));
}

// Camina (o flota) hasta `goal` con arranque y frenada suaves.
async function travel(B, A, goal, tr) {
  const a = A.root.position.clone();
  const d = Math.hypot(goal.x - a.x, goal.z - a.z);
  if (d < 0.03) return;
  await turnTo(B, A, yawTo(a, goal), 0.24);
  const h = A.height;
  // Ritmo propio de cada personaje, pero ningún trayecto pasa de ~1,8 s: el juego no se hace lento.
  const v0 = (tr.speed ?? 0.55) * h;
  const v = Math.max(v0, d / 1.8);
  const step = (tr.step ?? 0.26) * h * Math.sqrt(v / v0);
  const gait = A.layer(tr.gait, { fade: 0.15 });
  const ta = Math.min(0.25, d / v / 2), T = d / v + ta, acc = v / ta;
  const dir = new THREE.Vector3(goal.x - a.x, 0, goal.z - a.z).normalize();
  let last = 0, mark = 0;
  if (!B.silent && tr.sound) sfx(tr.sound);
  await B.clock.tween(T, (_, raw) => {
    const t = raw * T;
    let s;
    if (t < ta) s = 0.5 * acc * t * t;
    else if (t > T - ta) { const u = T - t; s = d - 0.5 * acc * u * u; }
    else s = v * ta / 2 + v * (t - ta);
    s = Math.min(d, Math.max(0, s));
    A.root.position.set(a.x + dir.x * s, a.y, a.z + dir.z * s);
    A.stride += (s - last) / step;
    last = s;
    if (tr.trail && s - mark > (tr.trailEvery ?? 0.18)) { mark = s; tr.trail(B, A); }
    if (B.cinematic) B.focus.lerp(A.root.position, 0.12);
  }, ease.linear);
  A.root.position.set(goal.x, a.y, goal.z);
  gait.stop(0.2);
}


// ---------- Piezas de efecto compartidas (se compilan al cargar, nunca a mitad de partida) ----------
const SHARD = new THREE.OctahedronGeometry(0.075, 0);
const MAT = {
  crystal: new THREE.MeshStandardMaterial({ color: '#2fd77a', emissive: '#0d7a3e', emissiveIntensity: 0.9, roughness: 0.12, metalness: 0.35, flatShading: true }),
  ice: new THREE.MeshStandardMaterial({ color: '#d8f3ff', emissive: '#5fb6e8', emissiveIntensity: 0.55, roughness: 0.08, metalness: 0.2, flatShading: true }),
  bird: new THREE.MeshBasicMaterial({ color: '#ffd36a', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
  frost: new THREE.MeshBasicMaterial({ color: '#a9dcff', transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
};
MAT.frost.map = spriteTexture();
MAT.stone = new THREE.MeshStandardMaterial({ color: '#8c8984', roughness: 0.95, metalness: 0, flatShading: true });
MAT.rock = new THREE.MeshStandardMaterial({ color: '#5f574d', roughness: 0.95, metalness: 0, flatShading: true }); // mismo shader que stone
MAT.ash = new THREE.MeshStandardMaterial({ color: '#2b2724', roughness: 1, metalness: 0, transparent: true });
const CHUNK = new THREE.DodecahedronGeometry(0.085, 0);
MAT.mask = new THREE.MeshStandardMaterial({ color: '#d9d4c8', roughness: 0.5, metalness: 0.2, flatShading: true });
MAT.sock = new THREE.MeshStandardMaterial({ color: '#e9e4d8', roughness: 0.9, metalness: 0 });
// Calcetín de Dobby: caña y pie.
const SOCK = (() => {
  const leg = new THREE.CylinderGeometry(0.055, 0.05, 0.22, 10).translate(0, 0.11, 0);
  const foot = new THREE.CapsuleGeometry(0.05, 0.1, 4, 8).rotateX(Math.PI / 2).translate(0, 0.02, 0.07);
  return [leg, foot];
})();
const PILE = new THREE.ConeGeometry(0.32, 0.16, 14);
// Pajarito de luz: dos alas triangulares que aletean (el cuerpo mira a +Z).
const WING = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.07, 0, 0, -0.06, 0.17, 0.01, -0.03], 3));
WING.computeVertexNormals();
const FROST = new THREE.CircleGeometry(0.34, 20).rotateX(-Math.PI / 2);
function makeBird() {
  const g = new THREE.Group();
  const l = new THREE.Mesh(WING, MAT.bird), r = new THREE.Mesh(WING, MAT.bird);
  r.scale.x = -1;
  g.add(l, r);
  g.userData.wings = [l, r];
  return g;
}
// Todo lo anterior en un grupo para precompilarlo junto a los personajes.
export function fxWarmGroup() {
  const g = new THREE.Group();
  const inst = (m) => { const im = new THREE.InstancedMesh(SHARD, m, 1); im.frustumCulled = false; return im; };
  const stone = new THREE.InstancedMesh(CHUNK, MAT.stone, 1);
  stone.frustumCulled = false;
  g.add(inst(MAT.crystal), inst(MAT.ice), inst(MAT.mask), new THREE.Mesh(SOCK[0], MAT.sock), stone, makeBird(), new THREE.Mesh(FROST, MAT.frost), new THREE.Mesh(PILE, MAT.ash), new THREE.Mesh(SHARD, glowMaterial('#ffffff')));
  return g;
}

// Partículas que fluyen de un punto a otro (los dos pueden moverse): la luz que absorbe el Dementor.
function siphon(B, src, dst, { color = '#e8f4ff', count = 70, life = 1.3, travel = 0.45, size = 0.11 }) {
  const pos = new Float32Array(count * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color, size, map: spriteTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  B.scene.add(pts);
  const seed = Array.from({ length: count }, () => [Math.random() * TAU, 0.08 + Math.random() * 0.16, Math.random()]);
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  let t = 0;
  B.clock.every((dt) => {
    t += dt;
    src(a); dst(b);
    for (let i = 0; i < count; i++) {
      const [ph, rad, off] = seed[i];
      const k = (t - off * (life - travel)) / travel;
      if (k < 0 || k > 1) { pos[i * 3 + 1] = -50; continue; }
      const sw = Math.sin(k * Math.PI) * rad;
      pos[i * 3] = a.x + (b.x - a.x) * k + Math.cos(ph + k * 9) * sw;
      pos[i * 3 + 1] = a.y + (b.y - a.y) * k + Math.sin(k * Math.PI) * 0.25 + Math.sin(ph + k * 9) * sw * 0.6;
      pos[i * 3 + 2] = a.z + (b.z - a.z) * k + Math.sin(ph + k * 7) * sw;
    }
    geo.attributes.position.needsUpdate = true;
    if (t >= life + 0.05) { B.scene.remove(pts); geo.dispose(); mat.dispose(); return false; }
  });
}


// Llamas: chispas que suben (aditivas) alrededor de un punto.
function flames(B, origin, { count = 18, size = 0.14, spread = 0.35, life = 0.6, up = 1.6 } = {}) {
  burst(B.scene, B.clock, { origin, color: Math.random() < 0.5 ? '#ff7a1a' : '#ffb43a', count, speed: 0.4, up, gravity: 2.2, life, size, spread });
}
// Montoncito de ceniza con ascuas que se apaga y desaparece.
function ashPile(B, pos, { life = 1.6, scale = 1 } = {}) {
  const m = new THREE.Mesh(PILE, MAT.ash.clone());
  m.position.copy(pos).setY(0.08 * scale);
  m.scale.setScalar(scale);
  m.castShadow = true;
  B.scene.add(m);
  stream(B.scene, B.clock, { life: life * 0.6, every: 0.08, emit: () => burst(B.scene, B.clock, { origin: pos.clone().setY(0.12), color: '#ff6a1a', count: 2, speed: 0.15, up: 0.3, gravity: 0.6, life: 0.5, size: 0.06, spread: 0.3 }) });
  B.clock.tween(life, (t) => { m.material.opacity = 1 - t; m.scale.set(scale, scale * (1 - 0.6 * t), scale); }, ease.in).then(() => { B.scene.remove(m); m.material.dispose(); });
}
// Vuelo en arco de A a `goal` (alas que aletean con pose.flap). trail(pos) deja la estela.
async function flyTo(B, A, goal, { height = 1, T = 1, trail, pitch = 0.3 } = {}) {
  const a = A.root.position.clone();
  const dir = new THREE.Vector3(goal.x - a.x, 0, goal.z - a.z);
  const d = dir.length();
  if (d > 0.01) dir.divideScalar(d); else dir.set(0, 0, 1);
  const q0 = A.root.quaternion.clone();
  let mark = 0;
  await B.clock.tween(T, (t, raw) => {
    A.root.position.lerpVectors(a, goal, t);
    A.root.position.y = a.y + (goal.y - a.y) * t + 4 * height * raw * (1 - raw);
    if (d > 0.01) tiltToward(A.root, q0, dir, -pitch * Math.cos(Math.PI * raw));
    if (trail && raw - mark > 0.04) { mark = raw; trail(A.root.position.clone()); }
    if (B.cinematic) B.focus.lerp(A.root.position, 0.12);
  }, ease.inOut);
  A.root.quaternion.copy(q0);
  A.root.position.copy(goal);
}

// Inclina un cuerpo hacia `dir` (como si lo empujaran) sin perder hacia dónde mira.
function tiltToward(root, q0, dir, ang) {
  const axis = new THREE.Vector3(0, 1, 0).cross(dir).normalize();
  root.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(axis, ang).multiply(q0));
}

// ---------- Cuerpos: el personaje vivo o la figurita (si su personaje aún no ha cargado) ----------
function figureBody(obj, height) {
  const mats = [];
  obj.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); mats.push(o.material); } });
  const base = mats.map((m) => m.color.clone());
  return {
    root: obj, height, figure: true,
    glow(c, k) { for (const m of mats) if (m.emissive) { m.emissive.set(c); m.emissiveIntensity = k; } },
    tint(c, k) { const col = new THREE.Color(c); mats.forEach((m, i) => m.color.copy(base[i]).lerp(col, k)); },
    fade(a) { for (const m of mats) { m.transparent = a < 1; m.opacity = a; m.depthWrite = a > 0.6; } },
    dispose() { for (const m of mats) m.dispose(); },
  };
}

// ---------- Muertes ----------
const D = {
  // Dumbledore: se vuelve luz blanca y asciende como un ángel.
  async angel(B, body) {
    const p = body.root.position.clone();
    if (!B.silent) sfx('ascend');
    await B.clock.tween(0.45, (t) => body.glow('#ffffff', 3.5 * t), ease.in);
    column(B.scene, B.clock, { origin: p.clone().setY(0), color: '#fff2cf', height: 6, radius: 0.5, life: 1.5 });
    stream(B.scene, B.clock, { life: 1, every: 0.05, emit: (k) => burst(B.scene, B.clock, { origin: p.clone().setY(body.height * (0.3 + k)), color: '#fff6dc', count: 6, speed: 0.4, up: 1.6, gravity: 1.2, life: 0.9, size: 0.1, spread: 0.4 }) });
    const y0 = body.root.position.y;
    await B.clock.tween(1.05, (t) => {
      body.root.position.y = y0 + 1.7 * t;
      body.fade(1 - t);
      body.glow('#ffffff', 3.5 + t * 2);
    }, ease.in);
  },
  // McGonagall: se deshace en un remolino de tela verde.
  async swirl(B, body) {
    const p = body.root.position.clone();
    const r0 = body.root.rotation.y, s0 = body.root.scale.clone();
    if (!B.silent) sfx('swirl');
    // Dos hélices de «tela» verde que suben girando alrededor del cuerpo.
    stream(B.scene, B.clock, { life: 1.1, every: 0.02, emit: (k) => {
      for (const off of [0, Math.PI]) {
        const a = k * 18 + off, r = 0.6 * (1 - k * 0.5);
        burst(B.scene, B.clock, { origin: p.clone().add(new THREE.Vector3(Math.cos(a) * r, body.height * (0.1 + k * 0.85), Math.sin(a) * r)), color: off ? '#1d6b44' : '#36b072', count: 5, speed: 0.35, up: 0.9, gravity: 0.5, life: 1.1, size: 0.34, additive: false, opacity: 0.9 });
      }
      burst(B.scene, B.clock, { origin: p.clone().setY(body.height * (0.2 + k * 0.6)), color: '#7dffb6', count: 2, speed: 0.8, up: 0.6, gravity: 0, life: 0.6, size: 0.09 });
    } });
    await B.clock.tween(1.05, (t) => {
      body.root.rotation.y = r0 + 12 * t * t;
      body.root.scale.set(s0.x * (1 - t * 0.45), s0.y * (1 - t * 0.2), s0.z * (1 - t * 0.45));
      body.fade(Math.max(0, 1 - t * 1.4));
    }, ease.linear);
  },
  // Voldemort: ceniza negra que se lleva el viento.
  async ash(B, body, dir) {
    const p = body.root.position.clone();
    // Viento de lado (perpendicular al golpe) y hacia arriba: se ve volar desde cualquier cámara.
    const d = dir.clone().setY(0).normalize();
    const wind = new THREE.Vector3(-d.z, 0, d.x).multiplyScalar(2.4).addScaledVector(d, 0.8).add(new THREE.Vector3(0, 0.9, 0));
    if (!B.silent) sfx('ash');
    await B.clock.tween(0.35, (t) => body.tint('#141414', t));
    stream(B.scene, B.clock, { life: 1.15, every: 0.03, emit: (k) => burst(B.scene, B.clock, {
      origin: p.clone().setY(body.height * (1 - k * 0.9) * Math.random()), color: Math.random() < 0.5 ? '#1b1b1d' : '#4a4642', count: 9, speed: 0.3, up: 0.3, gravity: 0.2, life: 1.4, size: 0.15, additive: false, wind, spread: 0.5,
    }) });
    const x0 = body.root.position.clone();
    await B.clock.tween(1.15, (t) => {
      body.root.position.copy(x0).addScaledVector(wind, 0.12 * t);
      body.fade(1 - t);
    }, ease.in);
  },
  // Bellatrix: gira sobre sí misma y se desintegra en humo negro.
  async smoke(B, body) {
    const p = body.root.position.clone();
    const r0 = body.root.rotation.y, s0 = body.root.scale.clone();
    if (!B.silent) sfx('swirl');
    stream(B.scene, B.clock, { life: 1, every: 0.06, emit: (k) => smoke(B.scene, B.clock, { origin: p.clone().setY(body.height * (0.2 + Math.random() * 0.6)), count: 5 + Math.round(k * 6), size: 0.55, up: 1, life: 1.5, spread: 0.5 }) });
    await B.clock.tween(1.05, (t) => {
      body.root.rotation.y = r0 + 20 * t * t;
      body.root.scale.copy(s0).multiplyScalar(1 - t * 0.35);
      body.fade(1 - t);
    }, ease.in);
  },
  // Harry: una luz dorada lo envuelve y se desvanece.
  async golden(B, body) {
    const p = body.root.position.clone();
    const s0 = body.root.scale.clone();
    if (!B.silent) sfx('ascend');
    await B.clock.tween(0.4, (t) => { body.tint('#ffc23d', 0.55 * t); body.glow('#ffab1f', 1.1 * t); }, ease.in);
    B.flash(p.clone().setY(1), '#ffb84a', 40, 0.9);
    stream(B.scene, B.clock, { life: 0.9, every: 0.025, emit: (k) => {
      const a = k * 22, r = 0.55 * (1 - k * 0.6);
      burst(B.scene, B.clock, { origin: p.clone().add(new THREE.Vector3(Math.cos(a) * r, body.height * (0.1 + k * 0.8), Math.sin(a) * r)), color: '#ffd77a', count: 4, speed: 0.25, up: 0.6, gravity: 0.4, life: 0.8, size: 0.1 });
    } });
    await B.clock.tween(0.95, (t) => {
      body.root.scale.copy(s0).multiplyScalar(1 + 0.06 * t);
      body.glow('#ffb52e', 1.1 + 0.5 * t);
      body.fade(1 - t);
    }, ease.in);
  },
  // Hermione: se encoge en un destello azul y desaparece.
  async blueflash(B, body) {
    const p = body.root.position.clone();
    const s0 = body.root.scale.clone();
    if (!B.silent) sfx('morph');
    await B.clock.tween(0.25, (t) => body.glow('#5aa9ff', 2.5 * t));
    await B.clock.tween(0.32, (t) => {
      body.root.scale.copy(s0).multiplyScalar(Math.max(0.02, 1 - t));
      body.glow('#9ccaff', 2.5 + 3 * t);
    }, ease.in);
    body.fade(0);
    B.flash(p.clone().setY(0.6), '#5aa9ff', 70, 0.55);
    burst(B.scene, B.clock, { origin: p.clone().setY(0.45), color: '#6cb6ff', count: 90, speed: 2.6, up: 1.2, life: 0.7, size: 0.1, gravity: -1 });
    burst(B.scene, B.clock, { origin: p.clone().setY(0.45), color: '#ffffff', count: 30, speed: 1.4, up: 0.6, life: 0.4, size: 0.14 });
    shockwave(B.scene, B.clock, { origin: p.clone().setY(0.03), color: '#5aa9ff', radius: 1.3, life: 0.45 });
    if (!B.silent) sfx('zap');
    await B.clock.wait(0.35);
  },
  // Lucius: se rompe en cristales verdes que caen al suelo.
  async crystals(B, body, dir) {
    const p = body.root.position.clone();
    await B.clock.tween(0.35, (t) => { body.tint('#1d8c55', t); body.glow('#2fd77a', 1.6 * t); }, ease.in);
    if (!B.silent) { sfx('crystal'); sfx('shatter'); }
    shatter(B.scene, B.clock, { geometry: SHARD, material: MAT.crystal, points: volumePoints(p, body.height * 0.95, 0.28, 60), origin: p, push: dir.clone().multiplyScalar(0.05), force: 0.32, scale: 1.25, life: 2.1, spin: 5 });
    burst(B.scene, B.clock, { origin: p.clone().setY(body.height * 0.5), color: '#7dffb0', count: 40, speed: 1.2, up: 0.4, life: 0.5, size: 0.08 });
    B.flash(p.clone().setY(1), SOMBRA, 30, 0.4);
    await B.clock.tween(0.08, (t) => body.fade(1 - t));
    await B.clock.wait(0.9);
  },
  // Muerte que decide el Dementor: el rival, ya congelado, se rompe en hielo.
  async ice(B, body, dir) {
    const p = body.root.position.clone();
    if (!B.silent) { sfx('crystal'); sfx('shatter'); }
    shatter(B.scene, B.clock, { geometry: SHARD, material: MAT.ice, points: volumePoints(p, body.height * 0.95, 0.3, 64), origin: p, push: dir.clone().multiplyScalar(0.12), force: 0.55, scale: 1.3, life: 2.2, spin: 6 });
    burst(B.scene, B.clock, { origin: p.clone().setY(body.height * 0.45), color: '#e6f6ff', count: 70, speed: 1.8, up: 0.8, life: 0.8, size: 0.09, gravity: -2 });
    shockwave(B.scene, B.clock, { origin: p.clone().setY(0.03), color: '#bfe6ff', radius: 1.3, life: 0.5 });
    B.shake = Math.max(B.shake, 0.08);
    await B.clock.tween(0.06, (t) => body.fade(1 - t));
    await B.clock.wait(0.9);
  },
  // Dementor: se deshilacha como tela rota y se disuelve en niebla.
  async fray(B, body) {
    const p = body.root.position.clone();
    const s0 = body.root.scale.clone(), y0 = body.root.position.y;
    if (!B.silent) sfx('ash');
    stream(B.scene, B.clock, { life: 1.2, every: 0.05, emit: (k) => {
      smoke(B.scene, B.clock, { origin: p.clone().setY(body.height * (0.15 + Math.random() * 0.75)), color: '#8a919e', count: 4, size: 0.5, up: 0.7, life: 1.5, spread: 0.45 });
      burst(B.scene, B.clock, { origin: p.clone().setY(body.height * (0.1 + k * 0.8)), color: '#16181d', count: 6, speed: 0.6, up: 1.1, gravity: 0.6, life: 1.1, size: 0.09, additive: false, spread: 0.5, wind: new THREE.Vector3((Math.random() - 0.5) * 2, 0.4, (Math.random() - 0.5) * 2) });
    } });
    await B.clock.tween(1.25, (t) => {
      body.root.scale.set(s0.x * (1 - 0.35 * t), s0.y * (1 + 0.25 * t), s0.z * (1 - 0.35 * t));
      body.root.position.y = y0 + 0.4 * t;
      body.fade(1 - t);
    }, ease.in);
  },
  // Buckbeak: se deshace en plumas grises que caen.
  async feathers(B, body) {
    const p = body.root.position.clone();
    if (!B.silent) sfx('flap');
    await B.clock.tween(0.3, (t) => body.tint('#9a9a9a', t));
    stream(B.scene, B.clock, { life: 1, every: 0.05, emit: () => burst(B.scene, B.clock, {
      origin: p.clone().setY(body.height * (0.2 + Math.random() * 0.7)), color: Math.random() < 0.5 ? '#a9a9a9' : '#d6d6d6', count: 5, speed: 0.7, up: 0.6, gravity: -0.45, life: 2, size: 0.16, additive: false, spread: 0.7,
      wind: new THREE.Vector3((Math.random() - 0.5) * 0.8, 0, (Math.random() - 0.5) * 0.8),
    }) });
    const y0 = body.root.position.y;
    await B.clock.tween(1.05, (t) => { body.fade(1 - t); body.root.position.y = y0 - 0.15 * t; }, ease.in);
    await B.clock.wait(0.5);
  },
  // Fawkes: estalla en llamas y deja un montoncito de ceniza que se apaga.
  async blaze(B, body) {
    const p = body.root.position.clone();
    if (!B.silent) sfx('flame');
    await B.clock.tween(0.3, (t) => body.glow('#ff8a2a', 2.5 * t), ease.in);
    B.flash(p.clone().setY(0.8), '#ff8a2a', 60, 0.7);
    burst(B.scene, B.clock, { origin: p.clone().setY(body.height * 0.5), color: '#ff7a1a', count: 120, speed: 2.4, up: 2, gravity: 1, life: 0.8, size: 0.15 });
    burst(B.scene, B.clock, { origin: p.clone().setY(body.height * 0.5), color: '#ffd36a', count: 50, speed: 1.4, up: 1.4, gravity: 1, life: 0.6, size: 0.12 });
    stream(B.scene, B.clock, { life: 0.6, every: 0.04, emit: () => flames(B, p.clone().setY(0.25), { count: 10, spread: 0.5 }) });
    await B.clock.tween(0.35, (t) => body.fade(1 - t));
    ashPile(B, p, { life: 1.8, scale: 1 });
    await B.clock.wait(0.6);
  },
  // Muerte que decide Fawkes: el rival arde y cae en ceniza.
  async burn(B, body) {
    const p = body.root.position.clone();
    const s0 = body.root.scale.clone();
    if (!B.silent) sfx('flame');
    stream(B.scene, B.clock, { life: 0.9, every: 0.035, emit: (k) => flames(B, p.clone().setY(body.height * (0.1 + Math.random() * 0.8 * (1 - k))), { count: 8, spread: 0.45 }) });
    await B.clock.tween(0.6, (t) => { body.tint('#ff7a2a', t * 0.6); body.glow('#ff6a1a', 2 * t); });
    await B.clock.tween(0.55, (t) => {
      body.tint('#17120f', t);
      body.glow('#ff4a0a', 2 * (1 - t));
      body.root.scale.set(s0.x, s0.y * (1 - 0.85 * t), s0.z);
      body.fade(1 - t * t);
    }, ease.in);
    burst(B.scene, B.clock, { origin: p.clone().setY(0.25), color: '#2a2522', count: 40, speed: 0.8, up: 0.8, gravity: -0.3, life: 1.2, size: 0.12, additive: false });
    ashPile(B, p, { life: 1.6, scale: 1.1 });
    await B.clock.wait(0.4);
  },
  // Muerte que decide el Basilisco: el rival, ya de piedra, se agrieta y se rompe.
  async stone(B, body, dir) {
    const p = body.root.position.clone();
    if (!B.silent) { sfx('stone'); sfx('shatter'); }
    shatter(B.scene, B.clock, { geometry: CHUNK, material: MAT.stone, points: volumePoints(p, body.height * 0.95, 0.3, 54), origin: p, push: dir.clone().multiplyScalar(0.05), force: 0.4, scale: 1.3, life: 2.2, spin: 4 });
    burst(B.scene, B.clock, { origin: p.clone().setY(body.height * 0.4), color: '#a8a39a', count: 60, speed: 1.2, up: 0.5, life: 1, size: 0.16, additive: false, gravity: -1 });
    B.shake = Math.max(B.shake, 0.1);
    await B.clock.tween(0.06, (t) => body.fade(1 - t));
    await B.clock.wait(0.9);
  },
  // Basilisco: se hunde en el suelo y ya está.
  async sink(B, body) {
    const p = body.root.position.clone();
    if (!B.silent) sfx('rumble');
    shockwave(B.scene, B.clock, { origin: p.clone().setY(0.03), color: '#3a2f22', radius: 1.4, life: 0.8 });
    stream(B.scene, B.clock, { life: 1, every: 0.06, emit: () => burst(B.scene, B.clock, { origin: p.clone().setY(0.05), color: '#6b5a45', count: 6, speed: 0.9, up: 0.4, life: 0.8, size: 0.13, additive: false, spread: 0.6 }) });
    const y0 = body.root.position.y;
    B.shake = Math.max(B.shake, 0.05);
    await B.clock.tween(1.2, (t) => { body.root.position.y = y0 - body.height * 1.05 * t; }, ease.in);
    body.fade(0);
  },
  // Nagini: se deshace en humo negro con un último siseo.
  async hiss(B, body) {
    const p = body.root.position.clone();
    const s0 = body.root.scale.clone();
    if (!B.silent) sfx('hiss');
    stream(B.scene, B.clock, { life: 1, every: 0.05, emit: () => smoke(B.scene, B.clock, { origin: p.clone().setY(body.height * (0.1 + Math.random() * 0.6)), count: 6, size: 0.55, up: 0.8, life: 1.4, spread: 0.6 }) });
    await B.clock.tween(1.1, (t) => {
      body.tint('#0d0d10', t);
      body.root.scale.set(s0.x * (1 + 0.1 * t), s0.y * (1 - 0.4 * t), s0.z * (1 + 0.1 * t));
      body.fade(1 - t);
    }, ease.in);
  },
  // Torre del castillo: se derrumba en piedras.
  async rubble(B, body, dir) {
    const p = body.root.position.clone();
    const s0 = body.root.scale.clone();
    if (!B.silent) { sfx('rumble'); sfx('stone'); }
    shatter(B.scene, B.clock, { geometry: CHUNK, material: MAT.rock, points: volumePoints(p, body.height * 0.95, 0.3, 36), origin: p, push: dir.clone().multiplyScalar(0.05), force: 0.5, scale: 2, life: 1.9, spin: 4 });
    burst(B.scene, B.clock, { origin: p.clone().setY(0.4), color: '#8a8070', count: 50, speed: 1.4, up: 0.8, life: 1.2, size: 0.2, additive: false, gravity: -0.6 });
    B.shake = Math.max(B.shake, 0.16);
    await B.clock.tween(0.35, (t) => { body.root.scale.set(s0.x, s0.y * (1 - t), s0.z); body.fade(1 - t); }, ease.in);
    await B.clock.wait(0.8);
  },
  // Torre de Azkaban: se derrumba y se disuelve en niebla.
  async mistfall(B, body) {
    const p = body.root.position.clone();
    const s0 = body.root.scale.clone();
    if (!B.silent) sfx('rumble');
    stream(B.scene, B.clock, { life: 1.1, every: 0.05, emit: (k) => smoke(B.scene, B.clock, { origin: p.clone().setY(body.height * (1 - k) * Math.random()), color: Math.random() < 0.5 ? '#6f7a78' : '#2c3a35', count: 5, size: 0.6, up: 0.6, life: 1.6, spread: 0.6 }) });
    B.shake = Math.max(B.shake, 0.1);
    await B.clock.tween(1.1, (t) => { body.root.scale.set(s0.x * (1 + 0.1 * t), s0.y * (1 - 0.8 * t), s0.z * (1 + 0.1 * t)); body.fade(1 - t); }, ease.in);
  },
  // Dobby: «plop», desaparece y deja caer un calcetín.
  async plop(B, body) {
    const p = body.root.position.clone();
    const s0 = body.root.scale.clone();
    await B.clock.tween(0.18, (t) => body.root.scale.copy(s0).multiplyScalar(1 + 0.08 * t));
    if (!B.silent) sfx('plop');
    burst(B.scene, B.clock, { origin: p.clone().setY(body.height * 0.5), color: '#f4f1ea', count: 40, speed: 1.6, up: 0.6, life: 0.45, size: 0.13, additive: false });
    burst(B.scene, B.clock, { origin: p.clone().setY(body.height * 0.5), color: '#ffffff', count: 20, speed: 1, up: 0.4, life: 0.3, size: 0.1 });
    body.fade(0);
    body.root.scale.copy(s0).multiplyScalar(0.01);
    // El calcetín cae girando y se queda un momento en el suelo.
    const sock = new THREE.Group();
    const mat = MAT.sock.clone();
    mat.transparent = true;
    for (const g of SOCK) { const m = new THREE.Mesh(g, mat); m.castShadow = true; sock.add(m); }
    sock.scale.setScalar(1.6);
    sock.position.copy(p).setY(body.height * 0.6);
    B.scene.add(sock);
    const y0 = sock.position.y;
    await B.clock.tween(0.7, (t) => {
      sock.position.y = 0.06 + (y0 - 0.06) * (1 - t * t);
      sock.rotation.set(t * 4, t * 2, Math.min(1, t * 1.2) * Math.PI / 2);
    }, ease.linear);
    if (!B.silent) sfx('thunk');
    await B.clock.wait(0.6);
    await B.clock.tween(0.4, (t) => { mat.opacity = 1 - t; });
    B.scene.remove(sock);
    mat.dispose();
  },
  // Mortífago: cae de rodillas, se le rompe la máscara y se deshace en humo negro.
  async kneel(B, body) {
    const p = body.root.position.clone();
    const A = body.actor;
    const pose = { k: 0 };
    const L = A?.layer((A, t, w) => {
      const R = A.rig, k = pose.k;
      // De rodillas: muslos casi verticales y espinillas planas en el suelo; la cadera baja
      // lo que mide la espinilla.
      A.lift.y -= 0.25 * k * w;
      A.turn(R.L.thigh, -0.3 * k, 0, 0, w); A.turn(R.R.thigh, -0.2 * k, 0, 0, w);
      A.turn(R.L.shin, 1.5 * k, 0, 0, w); A.turn(R.R.shin, 1.55 * k, 0, 0, w);
      A.turn(R.chest, 0.3 * k, 0, 0, w); A.turn(R.head, 0.25 * k, 0, 0, w);
      A.turn(R.L.upper, 0.1 * k, 0, -0.2 * k, w); A.turn(R.R.upper, 0.1 * k, 0, 0.2 * k, w);
    }, { fade: 0 });
    if (!B.silent) sfx('thunk');
    if (L) await to(B, pose, 'k', 1, 0.45, ease.out);
    else await B.clock.tween(0.45, (t) => { body.root.position.y = p.y - 0.25 * t; });
    await B.clock.wait(0.15);
    // La máscara se rompe.
    const head = A ? A.where(A.rig.head, new THREE.Vector3()) : p.clone().setY(body.height * 0.75);
    if (!B.silent) sfx('shatter');
    shatter(B.scene, B.clock, { geometry: SHARD, material: MAT.mask, points: volumePoints(head.clone().setY(0), 0.12, 0.08, 12).map((q) => q.setY(head.y + (Math.random() - 0.5) * 0.12)), origin: head, push: new THREE.Vector3(0, 0, 0), force: 0.25, scale: 0.8, life: 1.6, spin: 8 });
    burst(B.scene, B.clock, { origin: head, color: '#e8e2d2', count: 14, speed: 0.8, up: 0.3, life: 0.4, size: 0.06, additive: false });
    await B.clock.wait(0.2);
    if (!B.silent) sfx('ash');
    stream(B.scene, B.clock, { life: 0.9, every: 0.05, emit: () => smoke(B.scene, B.clock, { origin: p.clone().setY(body.height * (0.1 + Math.random() * 0.5)), count: 6, size: 0.55, up: 0.9, life: 1.4, spread: 0.5 }) });
    await B.clock.tween(0.9, (t) => { body.tint('#0b0b0d', t); body.fade(1 - t); }, ease.in);
    L?.stop(0);
  },
  // Por defecto (personajes aún sin guion): se deshace en chispas de su bando.
  async spark(B, body, dir, tint) {
    const p = body.root.position.clone();
    const s0 = body.root.scale.clone();
    burst(B.scene, B.clock, { origin: p.clone().setY(body.height * 0.55), color: tint, count: 150, speed: 3.2, up: 3.2, life: 1.2, size: 0.12, gravity: -1.5 });
    burst(B.scene, B.clock, { origin: p.clone().setY(body.height * 0.3), color: '#fff3c8', count: 70, speed: 2.2, up: 2.4, life: 0.8, size: 0.08 });
    shockwave(B.scene, B.clock, { origin: p.clone().setY(0.03), color: tint, radius: 1.8, life: 0.55 });
    B.flash(p.clone().setY(1), tint, 45, 0.6);
    if (!B.silent) { sfx('impact'); sfx('shatter'); }
    await B.clock.tween(0.45, (t) => {
      body.root.scale.set(s0.x * (1 - t * 0.7), s0.y * Math.max(0.01, 1 - t), s0.z * (1 - t * 0.7));
      body.root.position.copy(p).addScaledVector(dir, t * 0.25);
    }, ease.in);
  },
};

// ---------- Ataques ----------
// c = { B, A, def, tint, body, vpos, dir, kill }
const ATK = {
  // Dumbledore: alza el bastón y un escudo dorado empuja al rival fuera de su casilla.
  async shield(c) {
    const { B, A } = c;
    const pose = { k: 0 };
    const L = A.layer((A, t, w) => {
      const R = A.rig.R, k = pose.k;
      A.turn(R.upper, -1.9 * k, 0, 0.3 * k, w);
      A.turn(R.fore, -0.5 * k, 0, 0, w);
      A.turn(A.rig.chest, -0.1 * k, 0, 0, w);
      A.turn(A.rig.head, -0.15 * k, 0, 0, w);
    }, { fade: 0 });
    if (!B.silent) sfx('charge');
    await to(B, pose, 'k', 1, 0.4, ease.out);
    if (!B.silent) { sfx('shield'); buzz(15); }
    const origin = A.root.position.clone().setY(0.02);
    const reach = Math.hypot(c.vpos.x - origin.x, c.vpos.z - origin.z);
    let hit = false;
    await dome(B.scene, B.clock, {
      origin, color: '#ffd77a', from: 0.3, to: reach + 0.35, life: 0.7,
      onRadius: (r) => {
        if (hit || r < reach - 0.4) return;
        hit = true;
        const p0 = c.body.root.position.clone();
        B.shake = Math.max(B.shake, 0.06);
        B.clock.tween(0.3, (t) => { c.body.root.position.copy(p0).addScaledVector(c.dir, 0.75 * t).setY(Math.sin(t * Math.PI) * 0.25); }, ease.out).then(() => c.kill());
      },
    });
    await to(B, pose, 'k', 0, 0.3);
    L.stop(0);
  },
  // McGonagall: levanta al rival con la varita (Leviosa) y lo estampa contra el suelo.
  async levitate(c) {
    const { B, A } = c;
    const pose = { k: 0, flick: 0 };
    const L = A.layer(aiming('L', pose, { up: 1.45 }), { fade: 0 });
    await to(B, pose, 'k', 1, 0.3, ease.out);
    if (!B.silent) sfx('lift');
    const v = c.body.root;
    const p0 = v.position.clone();
    const rz = v.rotation.z;
    let tipT = 0;
    const tip = new THREE.Vector3();
    await B.clock.tween(0.8, (t, raw) => {
      v.position.set(p0.x + Math.sin(raw * 20) * 0.02, p0.y + 1.35 * t, p0.z + Math.cos(raw * 17) * 0.02);
      v.rotation.z = rz + Math.sin(raw * 9) * 0.12 * raw;
      pose.k = 1 + t * 0.25;
      if (raw - tipT > 0.07) {
        tipT = raw;
        wandTip(A, 'L', tip);
        const mid = tip.clone().lerp(v.position.clone().setY(v.position.y + c.body.height * 0.5), Math.random());
        burst(B.scene, B.clock, { origin: mid, color: '#ffe7a8', count: 4, speed: 0.2, up: 0.2, gravity: 0, life: 0.5, size: 0.08 });
        burst(B.scene, B.clock, { origin: v.position.clone().setY(v.position.y + 0.1), color: c.tint, count: 6, speed: 0.6, up: 0.1, gravity: -1, life: 0.6, size: 0.1 });
      }
    }, ease.out);
    if (!B.silent) sfx('whoosh');
    const top = v.position.clone();
    await Promise.all([
      to(B, pose, 'k', 0.35, 0.16, ease.in),
      B.clock.tween(0.16, (t) => { v.position.lerpVectors(top, p0, t); }, ease.in),
    ]);
    v.rotation.z = rz;
    shockwave(B.scene, B.clock, { origin: p0.clone().setY(0.03), color: '#ffe0a0', radius: 1.4, life: 0.45 });
    burst(B.scene, B.clock, { origin: p0.clone().setY(0.1), color: '#cdb89a', count: 40, speed: 1.6, up: 0.8, life: 0.7, size: 0.12, additive: false });
    B.shake = Math.max(B.shake, 0.14);
    if (!B.silent) { sfx('impact'); buzz([20, 10, 30]); }
    c.kill();
    await to(B, pose, 'k', 0, 0.3);
    L.stop(0);
  },
  // Voldemort: rayo verde de la varita que fulmina al rival.
  async curse(c) {
    const { B, A } = c;
    const pose = { k: 0, flick: 0 };
    const L = A.layer(aiming('R', pose, { up: 1.35 }), { fade: 0 });
    await to(B, pose, 'k', 1, 0.32, ease.out);
    if (!B.silent) { sfx('curse'); buzz(25); }
    const from = wandTip(A, 'R');
    const target = c.vpos.clone().setY(c.body.height * 0.55);
    const glow = B.light(SOMBRA, 6, 1.6);
    glow.set(12, target.clone().lerp(from, 0.25));
    pose.flick = 0.4;
    const ray = beam(B.scene, B.clock, { from, to: target, color: '#2bff7a', width: 0.07, life: 0.5, grow: 0.1 });
    await B.clock.wait(0.1);
    burst(B.scene, B.clock, { origin: target, color: '#5dff9a', count: 60, speed: 2.2, up: 1, life: 0.6, size: 0.1 });
    c.kill();
    await ray;
    glow.free();
    pose.flick = 0;
    await to(B, pose, 'k', 0, 0.3);
    L.stop(0);
  },
  // Bellatrix: ráfaga de rayos en zigzag mientras se ríe.
  async zigzag(c) {
    const { B, A } = c;
    const pose = { k: 0, flick: 0 };
    const L = A.layer(aiming('R', pose, { up: 1.2 }), { fade: 0 });
    await to(B, pose, 'k', 1, 0.25, ease.out);
    if (!B.silent) sfx('cackle');
    const glow = B.light('#b06cff', 6, 1.6);
    for (let i = 0; i < 3; i++) {
      pose.flick = 0.6;
      const from = wandTip(A, 'R');
      const target = c.vpos.clone().setY(c.body.height * (0.35 + i * 0.12)).add(new THREE.Vector3((Math.random() - 0.5) * 0.3, 0, (Math.random() - 0.5) * 0.3));
      glow.set(10, target.clone().lerp(from, 0.25));
      beam(B.scene, B.clock, { from, to: target, color: '#b06cff', width: 0.045, jag: 0.16, life: 0.3, grow: 0.06 });
      if (!B.silent) sfx('zap');
      B.clock.wait(0.06).then(() => burst(B.scene, B.clock, { origin: target, color: '#d9a8ff', count: 24, speed: 1.6, up: 0.6, life: 0.45, size: 0.09 }));
      B.shake = Math.max(B.shake, 0.05);
      await B.clock.wait(0.09);
      pose.flick = 0;
      await B.clock.wait(0.13);
    }
    glow.free();
    c.kill();
    await to(B, pose, 'k', 0, 0.3);
    L.stop(0);
  },
  // Harry: Expelliarmus, rayo rojo que manda al rival por los aires.
  async disarm(c) {
    const { B, A } = c;
    const pose = { k: 0, flick: 0 };
    const L = A.layer(aiming('R', pose, { up: 1.4 }), { fade: 0 });
    await to(B, pose, 'k', 1, 0.3, ease.out);
    if (!B.silent) { sfx('disarm'); buzz(20); }
    const from = wandTip(A, 'R');
    const target = c.vpos.clone().setY(c.body.height * 0.55);
    const glow = B.light('#ff4a3a', 6, 1.6);
    glow.set(12, target.clone().lerp(from, 0.3));
    pose.flick = 0.5;
    const ray = beam(B.scene, B.clock, { from, to: target, color: '#ff3b30', width: 0.065, life: 0.45, grow: 0.1 });
    await B.clock.wait(0.1);
    burst(B.scene, B.clock, { origin: target, color: '#ff7a60', count: 60, speed: 2.4, up: 1, life: 0.55, size: 0.1 });
    B.shake = Math.max(B.shake, 0.08);
    if (!B.silent) sfx('impact');
    // Sale despedido hacia atrás y aterriza tambaleándose.
    const v = c.body.root, p0 = v.position.clone(), q0 = v.quaternion.clone();
    await B.clock.tween(0.5, (t, raw) => {
      v.position.copy(p0).addScaledVector(c.dir, 1.05 * t).setY(p0.y + Math.sin(raw * Math.PI) * 0.5);
      tiltToward(v, q0, c.dir, 0.55 * Math.sin(raw * Math.PI));
    }, ease.out);
    v.quaternion.copy(q0);
    burst(B.scene, B.clock, { origin: v.position.clone().setY(0.08), color: '#cdb89a', count: 24, speed: 1, up: 0.5, life: 0.5, size: 0.1, additive: false });
    glow.free();
    c.kill();
    await ray;
    pose.flick = 0;
    await to(B, pose, 'k', 0, 0.3);
    L.stop(0);
  },
  // Hermione: una bandada de pajaritos de luz dorada que vuela hasta el rival.
  async birds(c) {
    const { B, A } = c;
    const pose = { k: 0, flick: 0 };
    const L = A.layer(aiming('L', pose, { up: 1.3 }), { fade: 0 });
    await to(B, pose, 'k', 1, 0.28, ease.out);
    if (!B.silent) sfx('chirp');
    const from = wandTip(A, 'L');
    const target = c.vpos.clone().setY(c.body.height * 0.55);
    const side = new THREE.Vector3(-c.dir.z, 0, c.dir.x);
    const glow = B.light('#ffcf6a', 6, 1.6);
    pose.flick = 0.4;
    const N = 7;
    const flights = [];
    for (let i = 0; i < N; i++) {
      const bird = makeBird();
      bird.scale.setScalar(2.1);
      bird.visible = false;
      B.scene.add(bird);
      const ctrl = from.clone().lerp(target, 0.5).addScaledVector(side, (i / (N - 1) - 0.5) * 1.8 + (Math.random() - 0.5) * 0.3).add(new THREE.Vector3(0, 0.4 + Math.random() * 0.5, 0));
      const end = target.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.25));
      const curve = new THREE.QuadraticBezierCurve3(from.clone(), ctrl, end);
      const look = new THREE.Vector3();
      flights.push(B.clock.wait(i * 0.07).then(() => {
        bird.visible = true;
        const ph = Math.random() * TAU;
        return B.clock.tween(0.62, (t, raw) => {
          curve.getPoint(t, bird.position);
          curve.getPoint(Math.min(1, t + 0.05), look);
          if (look.distanceToSquared(bird.position) > 1e-6) bird.lookAt(look);
          const f = Math.sin(raw * 34 + ph) * 0.9;
          bird.userData.wings[0].rotation.z = f;
          bird.userData.wings[1].rotation.z = -f;
          if (i === 3) glow.set(10, bird.position);
          if (Math.random() < 0.6) burst(B.scene, B.clock, { origin: bird.position.clone(), color: '#ffd77a', count: 2, speed: 0.1, up: 0, gravity: 0, life: 0.4, size: 0.1 });
        }, ease.inOut).then(() => {
          B.scene.remove(bird);
          burst(B.scene, B.clock, { origin: end, color: '#ffd77a', count: 16, speed: 1.4, up: 0.5, life: 0.45, size: 0.09 });
          if (!B.silent && i % 2 === 0) sfx('zap');
          B.shake = Math.max(B.shake, 0.03);
        });
      }));
    }
    await Promise.all(flights);
    glow.free();
    c.kill();
    pose.flick = 0;
    await to(B, pose, 'k', 0, 0.3);
    L.stop(0);
  },
  // Lucius: saca la varita del bastón y lanza un rayo morado oscuro.
  async darkray(c) {
    const { B, A } = c;
    const pose = { k: 0, flick: 0, draw: 0 };
    const D0 = A.layer((A, t, w) => {
      const R = A.rig.R, k = pose.draw;
      A.turn(R.upper, -0.6 * k, 0, 0.35 * k, w);
      A.turn(R.fore, -1.5 * k, 0, 0, w);
    }, { fade: 0 });
    if (!B.silent) sfx('draw');
    await to(B, pose, 'draw', 1, 0.28, ease.out);
    burst(B.scene, B.clock, { origin: wandTip(A, 'R'), color: '#b26bff', count: 18, speed: 0.6, up: 0.4, life: 0.4, size: 0.07 });
    await B.clock.wait(0.08);
    const L = A.layer(aiming('R', pose, { up: 1.3 }), { fade: 0 });
    await Promise.all([to(B, pose, 'draw', 0, 0.22), to(B, pose, 'k', 1, 0.22, ease.out)]);
    D0.stop(0);
    if (!B.silent) { sfx('curse'); buzz(22); }
    const from = wandTip(A, 'R');
    const target = c.vpos.clone().setY(c.body.height * 0.55);
    const glow = B.light('#8a2be2', 6, 1.6);
    glow.set(12, target.clone().lerp(from, 0.3));
    pose.flick = 0.4;
    const ray = beam(B.scene, B.clock, { from, to: target, color: '#7a1fd6', width: 0.08, jag: 0.035, life: 0.5, grow: 0.1 });
    beam(B.scene, B.clock, { from, to: target, color: '#e2b8ff', width: 0.022, life: 0.45, grow: 0.1 });
    await B.clock.wait(0.1);
    burst(B.scene, B.clock, { origin: target, color: '#b26bff', count: 50, speed: 2, up: 0.8, life: 0.55, size: 0.1 });
    smoke(B.scene, B.clock, { origin: target, color: '#1a0f24', count: 8, size: 0.4, up: 0.6, life: 1 });
    c.kill();
    await ray;
    glow.free();
    pose.flick = 0;
    await to(B, pose, 'k', 0, 0.3);
    L.stop(0);
  },
  // Dementor: se lanza sobre el rival y le absorbe una luz plateada; el rival se congela y se rompe en hielo.
  async drain(c) {
    const { B, A } = c;
    const pose = { k: 0 };
    const L = A.layer((A, t, w) => {
      const R = A.rig, k = pose.k;
      A.turn(R.L.upper, -1.45 * k, 0, -0.25 * k, w);
      A.turn(R.R.upper, -1.45 * k, 0, 0.25 * k, w);
      A.turn(R.L.fore, -0.3 * k, 0, 0, w);
      A.turn(R.R.fore, -0.3 * k, 0, 0, w);
      A.turn(R.chest, 0.25 * k, 0, 0, w);
      A.turn(R.head, 0.15 * k, 0, 0, w);
    }, { fade: 0 });
    // Se abalanza hasta quedar encima del rival.
    const a = A.root.position.clone();
    const gap = Math.max(0, a.distanceTo(new THREE.Vector3(c.vpos.x, a.y, c.vpos.z)) - 0.62);
    const stop = a.clone().addScaledVector(c.dir, gap);
    if (!B.silent) sfx('swoosh');
    await B.clock.tween(0.5, (t) => {
      A.root.position.lerpVectors(a, stop, t).setY(a.y + 0.12 * Math.sin(t * Math.PI));
      pose.k = t;
    }, ease.inOut);
    if (!B.silent) sfx('freeze');
    const v = c.body;
    const glow = B.light('#cfe8ff', 6, 1.6);
    glow.set(10, c.vpos.clone().setY(1));
    siphon(B, (o) => o.copy(v.root.position).setY(v.root.position.y + v.height * 0.6), (o) => A.where(A.rig.head, o), { life: 1.3, count: 110, size: 0.15 });
    stream(B.scene, B.clock, { life: 1.2, every: 0.08, emit: () => burst(B.scene, B.clock, { origin: c.vpos.clone().setY(0.05), color: '#d9f1ff', count: 6, speed: 0.6, up: 0.1, gravity: 0, life: 0.9, size: 0.08, spread: 0.6 }) });
    // El hielo sube por el rival mientras se le va la luz.
    const frost = new THREE.Mesh(FROST, MAT.frost.clone());
    frost.position.copy(c.vpos).setY(0.012);
    B.scene.add(frost);
    await B.clock.tween(1.3, (t) => {
      v.tint('#cfefff', t);
      v.glow('#8fd0ff', 1.4 * t);
      frost.scale.setScalar(0.3 + 1.3 * t);
      pose.k = 1 + Math.sin(t * 30) * 0.03;
    });
    glow.free();
    B.clock.tween(1.4, (t) => { frost.material.opacity = 0.75 * (1 - t); }).then(() => { B.scene.remove(frost); frost.material.dispose(); });
    await c.kill(D.ice);
    await to(B, pose, 'k', 0, 0.35);
    L.stop(0);
  },
  // Buckbeak: se encabrita y da un solo zarpazo.
  async claw(c) {
    const { B, A } = c;
    const pose = { rear: 0, swipe: 0 };
    const L = A.layer((A, t, w) => {
      const R = A.rig, r = pose.rear, sw = pose.swipe;
      A.turn(R.hips, -0.45 * r, 0, 0, w);
      A.lift.y += 0.06 * r * w;
      A.turn(R.FR[0], -1.3 * r + 1.9 * sw, 0, 0, w);
      A.turn(R.FR[1], 0.9 * r * (1 - sw), 0, 0, w);
      A.turn(R.FL[0], -0.6 * r, 0, 0, w);
      for (const b of R.neck) A.turn(b, 0.12 * r, 0, 0, w);
      A.turn(R.WL[0], 0, 0, 0.5 * r, w);
      A.turn(R.WR[0], 0, 0, -0.5 * r, w);
    }, { fade: 0 });
    if (!B.silent) sfx('screech');
    await to(B, pose, 'rear', 1, 0.35, ease.out);
    if (!B.silent) sfx('whoosh');
    await to(B, pose, 'swipe', 1, 0.13, ease.in);
    // Tres arañazos de luz sobre el rival.
    const side = new THREE.Vector3(-c.dir.z, 0, c.dir.x);
    for (let i = -1; i <= 1; i++) {
      const o = c.vpos.clone().addScaledVector(side, i * 0.11).addScaledVector(c.dir, -0.25);
      beam(B.scene, B.clock, { from: o.clone().setY(c.body.height * 0.85).addScaledVector(side, 0.2), to: o.clone().setY(c.body.height * 0.25).addScaledVector(side, -0.2), color: '#fff1d6', width: 0.03, life: 0.3, grow: 0.05 });
    }
    burst(B.scene, B.clock, { origin: c.vpos.clone().setY(c.body.height * 0.5), color: '#e8e2d6', count: 30, speed: 1.6, up: 0.6, life: 0.45, size: 0.09 });
    B.shake = Math.max(B.shake, 0.1);
    if (!B.silent) { sfx('impact'); buzz([15, 10, 20]); }
    c.kill();
    await Promise.all([to(B, pose, 'rear', 0, 0.35), to(B, pose, 'swipe', 0, 0.35)]);
    L.stop(0);
  },
  // Fawkes: sube, se envuelve en llamas y cae en picado sobre el rival, que arde.
  async dive(c) {
    const { B, A } = c;
    A.pose.flap = 1;
    if (!B.silent) sfx('flap');
    const a = A.root.position.clone();
    const top = a.clone().addScaledVector(c.dir, -0.3).setY(a.y + 1.9);
    await flyTo(B, A, top, { height: 0.2, T: 0.55, pitch: 0.2 });
    A.glow('#ff8a2a', 1.6);
    if (!B.silent) sfx('flame');
    const hit = c.vpos.clone().setY(0.5);
    const q0 = A.root.quaternion.clone();
    const from = A.root.position.clone();
    A.pose.flap = 0.2;
    await B.clock.tween(0.38, (t) => {
      A.root.position.lerpVectors(from, hit, t);
      tiltToward(A.root, q0, c.dir, 0.9 * Math.min(1, t * 3));
      flames(B, A.root.position.clone().setY(A.root.position.y + 0.4), { count: 6, spread: 0.3, life: 0.4 });
      if (B.cinematic) B.focus.lerp(A.root.position, 0.2);
    }, ease.in);
    A.root.quaternion.copy(q0);
    B.flash(hit.clone().setY(1), '#ff8a2a', 70, 0.7);
    burst(B.scene, B.clock, { origin: hit, color: '#ff8a2a', count: 100, speed: 2.6, up: 1.4, life: 0.7, size: 0.14, gravity: 0.5 });
    shockwave(B.scene, B.clock, { origin: hit.clone().setY(0.03), color: '#ff9a3a', radius: 1.6, life: 0.5 });
    B.shake = Math.max(B.shake, 0.14);
    if (!B.silent) { sfx('impact'); buzz([25, 10, 30]); }
    const killed = c.kill(D.burn);
    // Se posa en la casilla mientras el rival arde.
    A.pose.flap = 0.6;
    await B.clock.tween(0.4, (t) => {
      A.root.position.set(c.vpos.x, hit.y * (1 - t), c.vpos.z);
      A.glow('#ff8a2a', 1.6 * (1 - t));
    }, ease.out);
    A.pose.flap = 0;
    await killed;
  },
  // Basilisco: abre los ojos amarillos y su mirada convierte al rival en piedra.
  async petrify(c) {
    const { B, A } = c;
    const pose = { k: 0 };
    const L = A.layer((A, t, w) => {
      const n = A.rig.neck, k = pose.k;
      n.forEach((b, i) => A.turn(b, 0.06 * k * (i / n.length), 0, 0, w));
    }, { fade: 0 });
    if (!B.silent) sfx('hiss');
    await to(B, pose, 'k', 1, 0.35, ease.out);
    // Los ojos se encienden.
    const eye = A.where(A.rig.eye, new THREE.Vector3());
    const glow = B.light('#ffd21f', 5, 1.6);
    glow.set(14, eye);
    for (let i = 0; i < 2; i++) burst(B.scene, B.clock, { origin: eye, color: '#ffe14a', count: 14, speed: 0.15, up: 0, gravity: 0, life: 0.9, size: 0.12 });
    B.flash(eye, '#ffd21f', 25, 0.4);
    await B.clock.wait(0.25);
    if (!B.silent) sfx('charge');
    const target = c.vpos.clone().setY(c.body.height * 0.75);
    beam(B.scene, B.clock, { from: eye, to: target, color: '#ffd84a', width: 0.05, life: 0.9, grow: 0.15 });
    const v = c.body;
    await B.clock.tween(0.75, (t) => {
      v.glow('#ffd84a', 1.5 * (1 - t));
      v.tint('#8c8984', t);
    });
    glow.free();
    if (!B.silent) sfx('stone');
    B.shake = Math.max(B.shake, 0.05);
    await B.clock.wait(0.2);
    await c.kill(D.stone);
    await to(B, pose, 'k', 0, 0.3);
    L.stop(0);
  },
  // Nagini: quieta, estira el cuello hacia el rival y le da un bocado.
  async bite(c) {
    const { B, A } = c;
    const pose = { k: 0 };
    const L = A.layer((A, t, w) => {
      const n = A.rig.neck, k = pose.k;
      n.forEach((b, i) => A.turn(b, 0.09 * k * (i / n.length), 0, 0, w));
    }, { fade: 0 });
    if (!B.silent) sfx('hiss');
    // Se echa atrás, coge impulso…
    await to(B, pose, 'k', -1, 0.35, ease.out);
    const a = A.root.position.clone();
    const reach = Math.max(0, a.distanceTo(new THREE.Vector3(c.vpos.x, a.y, c.vpos.z)) - 0.55);
    const s0 = A.inner.scale.clone();
    // …y se estira hasta el rival de golpe.
    await B.clock.tween(0.14, (t) => {
      pose.k = -1 + 3 * t;
      A.root.position.copy(a).addScaledVector(c.dir, reach * t);
      A.inner.scale.set(s0.x * (1 - 0.15 * t), s0.y, s0.z * (1 + 0.35 * t));
    }, ease.in);
    const fang = c.vpos.clone().setY(c.body.height * 0.6);
    const side = new THREE.Vector3(-c.dir.z, 0, c.dir.x);
    for (const sg of [-1, 1]) beam(B.scene, B.clock, { from: fang.clone().addScaledVector(side, sg * 0.08).setY(fang.y + 0.2), to: fang.clone().addScaledVector(side, sg * 0.05).setY(fang.y - 0.15), color: '#f2fff2', width: 0.025, life: 0.25, grow: 0.04 });
    burst(B.scene, B.clock, { origin: fang, color: '#7dff9a', count: 30, speed: 1.4, up: 0.5, life: 0.45, size: 0.09 });
    B.shake = Math.max(B.shake, 0.09);
    if (!B.silent) { sfx('impact'); buzz([15, 10, 20]); }
    c.kill();
    await B.clock.tween(0.35, (t) => {
      pose.k = 2 * (1 - t);
      A.root.position.copy(a).addScaledVector(c.dir, reach * (1 - t));
      A.inner.scale.set(s0.x * (1 - 0.15 * (1 - t)), s0.y, s0.z * (1 + 0.35 * (1 - t)));
    }, ease.out);
    A.inner.scale.copy(s0);
    L.stop(0);
  },
  // Torres: desde lo alto cae un rayo sobre el rival (azul la del castillo, verde Azkaban).
  async towerBolt(c) {
    const { B, A, def } = c;
    const col = def.boltColor;
    const top = A.root.position.clone().setY(A.height * 0.97);
    if (!B.silent) sfx('charge');
    burst(B.scene, B.clock, { origin: top, color: col, count: 40, speed: 0.6, up: 0.6, gravity: 0, life: 0.6, size: 0.12 });
    const glow = B.light(col, 6, 1.6);
    glow.set(14, top);
    const s0 = A.root.scale.clone();
    await B.clock.tween(0.35, (t) => A.root.scale.set(s0.x, s0.y * (1 + 0.06 * Math.sin(t * Math.PI)), s0.z));
    // El rayo sube y cae en arco sobre el rival.
    const hit = c.vpos.clone().setY(c.body.height * 0.6);
    const peak = top.clone().lerp(hit, 0.5).setY(Math.max(top.y, hit.y) + 1.2);
    const curve = new THREE.QuadraticBezierCurve3(top, peak, hit);
    const pts = curve.getPoints(6);
    if (!B.silent) sfx('zap');
    for (let i = 0; i < pts.length - 1; i++) beam(B.scene, B.clock, { from: pts[i], to: pts[i + 1], color: col, width: 0.07, jag: 0.06, life: 0.5, grow: 0.04 });
    await B.clock.wait(0.12);
    glow.set(16, hit);
    B.flash(hit, col, 50, 0.5);
    burst(B.scene, B.clock, { origin: hit, color: col, count: 70, speed: 2.4, up: 1, life: 0.6, size: 0.11 });
    shockwave(B.scene, B.clock, { origin: c.vpos.clone().setY(0.03), color: col, radius: 1.4, life: 0.5 });
    B.shake = Math.max(B.shake, 0.1);
    if (!B.silent) { sfx('impact'); buzz([20, 10, 25]); }
    c.kill();
    await B.clock.wait(0.3);
    glow.free();
  },
  // Dobby: chasquea los dedos y el rival sale despedido por los aires.
  async snap(c) {
    const { B, A } = c;
    const pose = { k: 0, flick: 0 };
    const L = A.layer(aiming('R', pose, { up: 1.1, out: 0.3 }), { fade: 0 });
    await to(B, pose, 'k', 1, 0.28, ease.out);
    await B.clock.wait(0.1);
    pose.flick = 0.8;
    if (!B.silent) sfx('snap');
    const tip = wandTip(A, 'R');
    burst(B.scene, B.clock, { origin: tip, color: '#fff3c8', count: 24, speed: 1.2, up: 0.3, gravity: 0, life: 0.35, size: 0.08 });
    shockwave(B.scene, B.clock, { origin: c.vpos.clone().setY(0.03), color: '#fff3c8', radius: 1, life: 0.4 });
    B.flash(c.vpos.clone().setY(0.8), '#fff3c8', 25, 0.3);
    await B.clock.wait(0.08);
    if (!B.silent) sfx('whoosh');
    // Vuela por los aires dando vueltas y cae.
    const v = c.body.root, p0 = v.position.clone(), q0 = v.quaternion.clone();
    const axis = new THREE.Vector3(0, 1, 0).cross(c.dir).normalize();
    await B.clock.tween(0.75, (t, raw) => {
      v.position.copy(p0).addScaledVector(c.dir, 1.2 * raw).setY(p0.y + Math.sin(raw * Math.PI) * 1.3);
      v.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(axis, raw * TAU)).multiply(q0);
    }, ease.linear);
    v.quaternion.copy(q0);
    v.position.y = p0.y;
    burst(B.scene, B.clock, { origin: v.position.clone().setY(0.08), color: '#cdb89a', count: 30, speed: 1.2, up: 0.5, life: 0.5, size: 0.1, additive: false });
    B.shake = Math.max(B.shake, 0.1);
    if (!B.silent) { sfx('impact'); buzz([20, 10, 25]); }
    c.kill();
    pose.flick = 0;
    await to(B, pose, 'k', 0, 0.3);
    L.stop(0);
  },
  // Mortífagos: rayo verde corto con la varita.
  async shortray(c) {
    const { B, A } = c;
    const pose = { k: 0, flick: 0 };
    const L = A.layer(aiming('R', pose, { up: 1.3 }), { fade: 0 });
    await to(B, pose, 'k', 1, 0.5, ease.inOut);
    await B.clock.wait(0.12);
    if (!B.silent) sfx('zap');
    const from = wandTip(A, 'R');
    const target = c.vpos.clone().setY(c.body.height * 0.55);
    const glow = B.light(SOMBRA, 6, 1.6);
    glow.set(10, target.clone().lerp(from, 0.3));
    pose.flick = 0.4;
    const ray = beam(B.scene, B.clock, { from, to: target, color: '#3dff7a', width: 0.06, life: 0.45, grow: 0.08 });
    await B.clock.wait(0.1);
    burst(B.scene, B.clock, { origin: target, color: '#6dff9a', count: 40, speed: 1.8, up: 0.8, life: 0.5, size: 0.09 });
    c.kill();
    await ray;
    glow.free();
    pose.flick = 0;
    await to(B, pose, 'k', 0, 0.28);
    L.stop(0);
  },
};

// ---------- Rastros al andar ----------
const TRAIL = {
  stars: (B, A) => burst(B.scene, B.clock, { origin: A.root.position.clone().setY(0.08), color: '#ffd98a', count: 5, speed: 0.25, up: 0.6, gravity: -0.2, life: 0.9, size: 0.09, spread: 0.2 }),
  smoke: (B, A) => smoke(B.scene, B.clock, { origin: A.root.position.clone().setY(0.1), count: 4, size: 0.42, up: 0.3, life: 1.1, speed: 0.25, spread: 0.3 }),
  // Lucius: el bastón golpea el suelo.
  cane: (B, A) => {
    const p = A.where(A.rig.R.hand, new THREE.Vector3()).setY(0.04);
    burst(B.scene, B.clock, { origin: p, color: '#bfb3a0', count: 6, speed: 0.4, up: 0.3, life: 0.45, size: 0.06, additive: false });
    if (!B.silent) sfx('tap');
  },
  // Dementor: escarcha en las casillas por donde pasa.
  frost: (B, A) => {
    const m = new THREE.Mesh(FROST, MAT.frost.clone());
    m.position.copy(A.root.position).setY(0.012);
    m.rotation.y = Math.random() * TAU;
    m.scale.setScalar(0.7 + Math.random() * 0.5);
    B.scene.add(m);
    burst(B.scene, B.clock, { origin: A.root.position.clone().setY(0.15), color: '#dff3ff', count: 4, speed: 0.3, up: 0.2, gravity: 0, life: 0.8, size: 0.08, spread: 0.4 });
    B.clock.tween(2.2, (t) => { m.material.opacity = 0.75 * (1 - t); }, ease.in).then(() => { B.scene.remove(m); m.material.dispose(); });
  },
};

// ---------- Reparto ----------
// file: modelo en public/packs/magos/rig · wand: mano de la varita (L = izquierda del personaje).
const floatPose = (A, t, w) => {
  const R = A.rig;
  A.lift.y += (0.05 + Math.sin(t * 2.3) * 0.012) * w;
  A.turn(R.L.thigh, 0.12, 0, 0, w);
  A.turn(R.R.thigh, 0.12, 0, 0, w);
  A.turn(R.L.upper, 0.05, 0, -0.1, w);
  A.turn(R.R.upper, 0.05, 0, 0.1, w);
  A.turn(R.chest, 0.04, 0, Math.sin(t * 1.1) * 0.03, w);
};
const twitchy = (A, t, w) => {
  const R = A.rig;
  A.turn(R.head, Math.sin(t * 6.1) * 0.06, Math.sin(t * 4.3) * 0.18, Math.sin(t * 9.7) * 0.1, w);
  A.turn(R.spine[1], 0.08, 0, 0, w);
};


// ---------- Criaturas: capas y desplazamientos ----------
// Alas: A.pose.flap (0…1) aletea, A.pose.spread las abre.
const wings = (A, t, w) => {
  const R = A.rig, P = A.pose;
  const s = Math.sin(t * (P.rate ?? 13)) * (P.flap ?? 0);
  const o = (P.spread ?? 0) + Math.sin(t * 0.9) * 0.04;
  A.turn(R.WL[0], 0, 0, 0.9 * s + o, w);
  A.turn(R.WR[0], 0, 0, -(0.9 * s + o), w);
  if (R.WL[1]) { A.turn(R.WL[1], 0, 0, 0.45 * s, w); A.turn(R.WR[1], 0, 0, -0.45 * s, w); }
};
// Hipogrifo: respiración, agacharse (A.pose.crouch) y alas.
const beast = (A, t, w) => {
  const R = A.rig, c = A.pose.crouch ?? 0;
  A.turn(R.mid, Math.sin(t * 1.5) * 0.02, 0, 0, w);
  R.neck.forEach((b, i) => A.turn(b, 0, Math.sin(t * 0.6) * 0.05 * (i + 1) / R.neck.length, 0, w));
  A.lift.y -= 0.07 * c * w;
  A.turn(R.HL[0], 0.5 * c, 0, 0, w); A.turn(R.HR[0], 0.5 * c, 0, 0, w);
  A.turn(R.HL[1], -0.7 * c, 0, 0, w); A.turn(R.HR[1], -0.7 * c, 0, 0, w);
  A.turn(R.FL[1], 0.5 * c, 0, 0, w); A.turn(R.FR[1], 0.5 * c, 0, 0, w);
  if (R.tail) A.turn(R.tail, 0, Math.sin(t * 2.1) * 0.15, 0, w);
};
// Paso de cuadrúpedo: diagonales a la vez (delantera izquierda con trasera derecha).
const quadWalk = (A, t, w) => {
  const R = A.rig, ph = A.stride * TAU, s = Math.sin(ph), c = Math.cos(ph), amp = 0.38;
  A.turn(R.FL[0], -s * amp, 0, 0, w); A.turn(R.HR[0], -s * amp, 0, 0, w);
  A.turn(R.FR[0], s * amp, 0, 0, w); A.turn(R.HL[0], s * amp, 0, 0, w);
  A.turn(R.FL[1], Math.max(0, c) * amp * 1.3, 0, 0, w); A.turn(R.HR[1], -Math.max(0, c) * amp, 0, 0, w);
  A.turn(R.FR[1], Math.max(0, -c) * amp * 1.3, 0, 0, w); A.turn(R.HL[1], -Math.max(0, -c) * amp, 0, 0, w);
  if (R.neck[0]) A.turn(R.neck[0], Math.sin(ph * 2) * 0.06, 0, 0, w);
  A.lift.y += 0.01 * Math.abs(s) * w;
};
// Serpiente: el cuello se mece; A.pose.rise (−1…1) lo agacha o lo yergue.
const coil = (A, t, w) => {
  const n = A.rig.neck, r = A.pose.rise ?? 0;
  n.forEach((b, i) => {
    const k = (i + 1) / n.length;
    A.turn(b, 0.05 * r * k, Math.sin(t * 1.1 - i * 0.45) * 0.035 * (A.pose.sway ?? 1), 0, w);
  });
};

// Buckbeak: unos pasos, se agacha, abre las alas y salta volando hasta la casilla.
async function hippogriffLeap(B, A, goal, tr) {
  const a = A.root.position.clone();
  const d = Math.hypot(goal.x - a.x, goal.z - a.z);
  if (d < 0.03) return;
  await turnTo(B, A, yawTo(a, goal), 0.26);
  const dir = new THREE.Vector3(goal.x - a.x, 0, goal.z - a.z).normalize();
  const walkD = Math.min(0.7, d * 0.3);
  await travel(B, A, a.clone().addScaledVector(dir, walkD), { gait: quadWalk, speed: 0.55, step: 0.32 });
  await to(B, A.pose, 'crouch', 1, 0.16, ease.out);
  if (!B.silent) sfx('flap');
  A.pose.flap = 1; A.pose.spread = 0.5;
  to(B, A.pose, 'crouch', 0, 0.25);
  const rest = d - walkD;
  burst(B.scene, B.clock, { origin: A.root.position.clone().setY(0.05), color: '#cdb89a', count: 20, speed: 1, up: 0.4, life: 0.5, size: 0.1, additive: false });
  await flyTo(B, A, goal.clone().setY(a.y), { height: 0.5 + rest * 0.12, T: Math.min(1.3, 0.55 + rest * 0.13), pitch: 0.25 });
  burst(B.scene, B.clock, { origin: goal.clone().setY(0.05), color: '#cdb89a', count: 26, speed: 1.2, up: 0.4, life: 0.5, size: 0.1, additive: false });
  if (!B.silent) sfx('thunk');
  A.pose.crouch = 0.6;
  await Promise.all([to(B, A.pose, 'crouch', 0, 0.3), to(B, A.pose, 'spread', 0, 0.35)]);
  A.pose.flap = 0;
}

// Fawkes: alza el vuelo y traza un arco dejando chispas de fuego.
async function phoenixFlight(B, A, goal) {
  const a = A.root.position.clone();
  const d = Math.hypot(goal.x - a.x, goal.z - a.z);
  if (d < 0.03) return;
  await turnTo(B, A, yawTo(a, goal), 0.22);
  if (!B.silent) sfx('flap');
  A.pose.flap = 1; A.pose.spread = 0.3;
  await flyTo(B, A, goal.clone().setY(a.y), {
    height: 0.9 + d * 0.08, T: Math.min(1.5, 0.7 + d * 0.12), pitch: 0.2,
    trail: (p) => burst(B.scene, B.clock, { origin: p.setY(p.y + 0.5), color: Math.random() < 0.5 ? '#ff8a2a' : '#ffd36a', count: 5, speed: 0.3, up: 0, gravity: -1.2, life: 0.7, size: 0.1, spread: 0.3 }),
  });
  A.pose.flap = 0.5;
  await B.clock.wait(0.2);
  A.pose.flap = 0; A.pose.spread = 0;
}

// Serpientes: reptan haciendo eses; Nagini acaba con un salto.
function slither({ speed = 0.6, sway = 0.12, leap = 0 } = {}) {
  return async (B, A, goal) => {
    const a = A.root.position.clone();
    const d = Math.hypot(goal.x - a.x, goal.z - a.z);
    if (d < 0.03) return;
    await turnTo(B, A, yawTo(a, goal), 0.24);
    const dir = new THREE.Vector3(goal.x - a.x, 0, goal.z - a.z).normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const yaw0 = A.root.rotation.y;
    const T = Math.min(1.7, Math.max(0.6, d / (speed * A.height)));
    const waves = Math.max(1, Math.round(d / 1.2));
    if (!B.silent) sfx('hiss');
    await to(B, A.pose, 'rise', -1, 0.18);
    let mark = 0;
    await B.clock.tween(T, (t, raw) => {
      const env = Math.sin(Math.PI * t);
      const wv = Math.sin(t * waves * TAU);
      A.root.position.copy(a).addScaledVector(dir, d * t).addScaledVector(side, wv * sway * env);
      A.root.rotation.y = yaw0 + Math.cos(t * waves * TAU) * 0.35 * env;
      A.pose.sway = 3;
      if (leap && t > 1 - leap) { const u = (t - (1 - leap)) / leap; A.root.position.y = a.y + Math.sin(Math.PI * u) * 0.4; }
      if (raw - mark > 0.06) { mark = raw; burst(B.scene, B.clock, { origin: A.root.position.clone().setY(0.04), color: '#5c5346', count: 3, speed: 0.3, up: 0.15, life: 0.5, size: 0.08, additive: false, spread: 0.3 }); }
      if (B.cinematic) B.focus.lerp(A.root.position, 0.12);
    }, leap ? ease.in : ease.inOut);
    A.root.position.copy(goal).setY(a.y);
    A.root.rotation.y = yaw0;
    A.pose.sway = 1;
    if (leap && !B.silent) sfx('thunk');
    await to(B, A.pose, 'rise', 0, 0.35, ease.outBack);
  };
}

const hover = (A, t, w) => {
  const R = A.rig;
  A.lift.y += (0.16 + Math.sin(t * 1.6) * 0.035) * w;
  A.turn(R.L.upper, -0.25, 0, -0.15 + Math.sin(t * 1.3) * 0.05, w);
  A.turn(R.R.upper, -0.25, 0, 0.15 - Math.sin(t * 1.3) * 0.05, w);
  A.turn(R.head, 0.18, Math.sin(t * 0.5) * 0.15, 0, w);
  A.turn(R.chest, 0.06, 0, Math.sin(t * 0.9) * 0.04, w);
};
const haughty = (A, t, w) => {
  A.turn(A.rig.chest, -0.05, 0, 0, w);
  A.turn(A.rig.head, -0.08, Math.sin(t * 0.6) * 0.1, 0, w);
};

export const CAST = {
  Dumbledore: {
    file: 'dumbledore', wand: 'L', idle: [breathe],
    travel: { gait: walking({ legs: 0.3, arms: 0.16, hold: 'R', lean: 0.04 }), speed: 0.42, step: 0.24, trail: TRAIL.stars, sound: 'slide' },
    attack: ATK.shield, death: D.angel,
  },
  McGonagall: {
    file: 'mcgonagall', wand: 'L', idle: [breathe],
    travel: { gait: walking({ legs: 0.34, arms: 0.14, lean: -0.03 }), speed: 0.5, step: 0.25 },
    attack: ATK.levitate, death: D.swirl,
  },
  Voldemort: {
    file: 'voldemort', wand: 'R', idle: [breathe, floatPose],
    travel: { gait: (A, t, w) => A.turn(A.rig.chest, 0.08, 0, 0, w), speed: 0.55, step: 1, trail: TRAIL.smoke, sound: 'swoosh' },
    attack: ATK.curse, death: D.ash,
  },
  Bellatrix: {
    file: 'bellatrix', wand: 'R', idle: [breathe, twitchy],
    travel: { gait: walking({ legs: 0.44, arms: 0.36, lean: 0.14, bob: 1.4 }), speed: 0.66, step: 0.22 },
    attack: ATK.zigzag, death: D.smoke,
  },
  Harry: {
    file: 'harry', wand: 'R', idle: [breathe],
    travel: { gait: walking({ legs: 0.42, arms: 0.26, hold: 'R', lean: 0.07 }), speed: 0.6, step: 0.25 },
    attack: ATK.disarm, death: D.golden,
  },
  Hermione: {
    file: 'hermione', wand: 'L', idle: [breathe],
    travel: { gait: walking({ legs: 0.46, arms: 0.18, hold: 'L', lean: 0.06, bob: 1.2 }), speed: 0.74, step: 0.23 },
    attack: ATK.birds, death: D.blueflash,
  },
  'Lucius Malfoy': {
    file: 'lucius', wand: 'R', idle: [breathe, haughty],
    travel: { gait: walking({ legs: 0.26, arms: 0.1, hold: 'R', lean: -0.06 }), speed: 0.38, step: 0.27, trail: TRAIL.cane, trailEvery: 0.34 },
    attack: ATK.darkray, death: D.crystals,
  },
  Dementor: {
    file: 'dementor', wand: null, idle: [hover],
    travel: { gait: (A, t, w) => { A.turn(A.rig.chest, 0.2, 0, Math.sin(t * 2) * 0.05, w); A.lift.y += 0.06 * w; }, speed: 0.6, step: 1, trail: TRAIL.frost, trailEvery: 0.3, sound: 'swoosh' },
    attack: ATK.drain, death: D.fray,
  },
  Buckbeak: {
    file: 'buckbeak', idle: [beast, wings],
    bones: {
      hips: 'Bone_000', mid: 'Bone_006', chest: 'Bone_017', tail: 'Bone_005',
      neck: ['Bone_039', 'Bone_038', 'Bone_037'], head: 'Bone_036',
      FL: ['Bone_035', 'Bone_034', 'Bone_033'], FR: ['Bone_031', 'Bone_030', 'Bone_029'],
      HL: ['Bone_011', 'Bone_010', 'Bone_009'], HR: ['Bone_016', 'Bone_015', 'Bone_014'],
      WL: ['Bone_027', 'Bone_026', 'Bone_025'], WR: ['Bone_022', 'Bone_021', 'Bone_020'],
    },
    travel: { fn: hippogriffLeap },
    attack: ATK.claw, death: D.feathers,
  },
  Fawkes: {
    file: 'fawkes', idle: [wings],
    bones: {
      hips: 'Bone_000', chest: 'Bone_001', neck: ['Bone_021'], head: 'Bone_020', tail: 'Bone_013',
      WL: ['Bone_019', 'Bone_018', 'Bone_017'], WR: ['Bone_016', 'Bone_015', 'Bone_014'],
    },
    travel: { fn: phoenixFlight },
    attack: ATK.dive, death: D.blaze,
  },
  Basilisco: {
    file: 'basilisco', idle: [coil], yaw: -Math.PI / 2,
    bones: { hips: 'Bone_000', neck: ['Bone_009', 'Bone_008', 'Bone_007', 'Bone_006', 'Bone_005', 'Bone_004', 'Bone_003', 'Bone_002'], head: 'Bone_001', eye: 'Bone_002' },
    travel: { fn: slither({ speed: 0.55, sway: 0.16 }) },
    attack: ATK.petrify, death: D.sink,
  },
  Nagini: {
    file: 'nagini', idle: [coil],
    bones: { hips: 'Bone_000', neck: ['Bone_010', 'Bone_009', 'Bone_008', 'Bone_007', 'Bone_006', 'Bone_005', 'Bone_004', 'Bone_003', 'Bone_002'], head: 'Bone_001', eye: 'Bone_027' },
    travel: { fn: slither({ speed: 0.85, sway: 0.1, leap: 0.3 }) },
    attack: ATK.bite, death: D.hiss,
  },
  'Torre del castillo': {
    file: 'torre-luz', kind: 'rigid', idle: [], boltColor: '#6cb6ff',
    travel: { gait: () => {}, speed: 0.9, step: 1, sound: 'slide', trail: (B, A) => burst(B.scene, B.clock, { origin: A.root.position.clone().setY(0.05), color: '#cdb89a', count: 4, speed: 0.4, up: 0.2, life: 0.5, size: 0.1, additive: false, spread: 0.5 }), trailEvery: 0.25 },
    attack: ATK.towerBolt, death: D.rubble,
  },
  'Torre de la prisión': {
    file: 'torre-sombra', kind: 'rigid', idle: [], boltColor: '#3fdc8a',
    wakeFx: (B, pos) => stream(B.scene, B.clock, { life: 0.6, every: 0.05, emit: () => smoke(B.scene, B.clock, { origin: pos.clone().setY(0.2 + Math.random() * 1.2), color: '#5d6a66', count: 4, size: 0.6, up: 0.5, life: 1.4, spread: 0.7 }) }),
    travel: { gait: () => {}, speed: 0.9, step: 1, sound: 'swoosh', trail: (B, A) => smoke(B.scene, B.clock, { origin: A.root.position.clone().setY(0.25), color: '#5d6a66', count: 4, size: 0.55, up: 0.3, life: 1.3, spread: 0.6 }), trailEvery: 0.22 },
    attack: ATK.towerBolt, death: D.mistfall,
  },
  Dobby: {
    file: 'dobby', wand: 'R', idle: [breathe, (A, t, w) => A.turn(A.rig.head, Math.sin(t * 2.3) * 0.05, 0, Math.sin(t * 1.7) * 0.08, w)],
    travel: { gait: walking({ legs: 0.5, arms: 0.32, bob: 1.8, lean: 0.05 }), speed: 0.95, step: 0.19 },
    attack: ATK.snap, death: D.plop,
  },
  'Mortífago': {
    file: 'mortifago', wand: 'R', idle: [breathe],
    travel: { gait: walking({ legs: 0.36, arms: 0.1, hold: 'R', lean: 0.03 }), speed: 0.55, step: 0.26 },
    attack: ATK.shortray, death: D.kneel,
  },
};

// Orden de carga en segundo plano: el de una partida real (peones y caballos salen primero,
// torres y reyes casi nunca en la apertura).
const ORDER = ['Dobby', 'Mortífago', 'Fawkes', 'Basilisco', 'Buckbeak', 'Nagini', 'Harry', 'Lucius Malfoy', 'Hermione', 'Dementor', 'McGonagall', 'Bellatrix', 'Dumbledore', 'Voldemort', 'Torre del castillo', 'Torre de la prisión'];

// ---------- El reparto en el tablero ----------
export function createCast(assets) {
  const tpls = new Map();
  const nameOf = (p) => assets.name(p.userData.type, p.userData.color, p.userData.variant ?? 0);
  const heightOf = (p) => (assets.heights[p.userData.type] ?? 1.6) * 0.94;
  const ready = (p) => { const def = CAST[nameOf(p)]; return def && tpls.get(def.file + ':' + p.userData.type) ? def : null; };

  // Carga los personajes en segundo plano sin molestar: se descargan varios a la vez y se
  // preparan de uno en uno (warm sube texturas y compila en la GPU). La cola va por orden de
  // juego y want() adelanta al que esté a punto de jugar.
  let queue = [];
  const types = {};
  const loading = new Map();
  let warmFn = null;
  let prep = Promise.resolve();
  function startNext() {
    const name = queue.shift();
    if (!name) return null;
    const def = CAST[name], type = types[name];
    const job = loadGLB(BASE + def.file + '.glb').then((gltf) => {
      // Las descargas van en paralelo; la preparación en la GPU, de una en una.
      const step = prep.then(async () => {
        const tpl = template(gltf, { height: (assets.heights[type] ?? 1.6) * 0.94, bones: def.bones, yaw: def.yaw, kind: def.kind });
        await warmFn?.(new Actor(tpl));
        tpls.set(def.file + ':' + type, tpl);
        await new Promise((r) => setTimeout(r, 30));
      });
      prep = step.catch(() => {});
      return step;
    }).catch((e) => { console.warn('No se pudo cargar', name, e); });
    loading.set(name, job);
    return job;
  }
  async function lane() { for (let job; (job = startNext()); ) await job; }
  async function preload(warm) {
    warmFn = warm;
    const fx = fxWarmGroup();
    await warm?.({ root: fx, model: fx, update() {}, dispose() {} });
    for (const color of ['white', 'black']) for (const type of ['king', 'queen', 'bishop', 'knight', 'rook', 'pawn']) {
      for (let v = 0; v < assets.variants(type, color); v++) types[assets.name(type, color, v)] = type;
    }
    queue = queue.concat(ORDER.filter((n) => CAST[n] && types[n] && !queue.includes(n)));
    await Promise.all([lane(), lane(), lane()]);
  }
  // Pasa al principio de la cola el personaje de esta pieza (si aún no se ha empezado a cargar).
  function want(p) {
    if (!p) return;
    const name = nameOf(p);
    const i = queue.indexOf(name);
    if (i > 0) { queue.splice(i, 1); queue.unshift(name); }
  }

  function wakeActor(B, p, def) {
    const A = new Actor(tpls.get(def.file + ':' + p.userData.type));
    A.def = def;
    A.pose = { crouch: 0, flap: 0, spread: 0, rise: 0, sway: 1 };
    A.root.position.copy(p.position);
    A.root.rotation.y = p.rotation.y;
    for (const f of def.idle ?? []) A.layer(f, { fade: 0 });
    B.group.add(A.root);
    B.clock.every((dt) => { if (A.gone) return false; A.update(dt); });
    A.update(0);
    return A;
  }

  // Figurita → personaje con un destello de su bando.
  async function wake(B, p, def, { quiet = false } = {}) {
    const tint = p.userData.color === 'black' ? SOMBRA : LUZ;
    const A = wakeActor(B, p, def);
    const base = p.position.clone();
    A.root.scale.setScalar(0.7);
    A.glow(tint, 2.5);
    def.wakeFx?.(B, base);
    if (!quiet) {
      burst(B.scene, B.clock, { origin: base.clone().setY(0.2), color: tint, count: 70, speed: 1.3, up: 3.2, life: 0.8, size: 0.13 });
      shockwave(B.scene, B.clock, { origin: base.clone().setY(0.03), color: tint, radius: 1.1, life: 0.45 });
      B.flash(base.clone().setY(1), tint, 30, 0.5);
      if (!B.silent) { sfx('transform'); buzz(12); }
    }
    const s0 = p.scale.clone();
    await B.clock.tween(quiet ? 0.25 : 0.38, (t) => {
      p.scale.set(s0.x * (1 - t * 0.5), Math.max(0.01, s0.y * (1 - t)), s0.z * (1 - t * 0.5));
      A.root.scale.setScalar(0.7 + 0.3 * ease.outBack(t));
      A.glow(tint, 2.5 * (1 - t));
    });
    A.glow(tint, 0);
    B.group.remove(p);
    p.scale.copy(s0);
    return A;
  }

  // Personaje → figurita en su casilla.
  async function sleep(B, A, p, sq) {
    const tint = p.userData.color === 'black' ? SOMBRA : LUZ;
    p.position.copy(squarePos(sq));
    p.rotation.y = restYaw(p.userData.color);
    p.scale.set(0.5, 0.01, 0.5);
    B.group.add(p);
    burst(B.scene, B.clock, { origin: p.position.clone().setY(0.5), color: tint, count: 50, speed: 1.3, up: 2.2, life: 0.7, size: 0.12 });
    if (!B.silent) sfx('morph');
    await B.clock.tween(0.32, (t) => {
      A.glow(tint, 3 * t);
      A.root.scale.setScalar(Math.max(0.01, 1 - t * 0.4));
      A.fade(1 - t);
      p.scale.set(0.5 + 0.5 * t, Math.max(0.01, ease.outBack(t)), 0.5 + 0.5 * t);
    });
    p.scale.setScalar(1);
    A.gone = true;
    B.group.remove(A.root);
    A.dispose();
    if (!B.silent) { sfx('place'); buzz(8); }
  }

  // Cuerpo del rival que va a morir: su personaje si está cargado, si no la figurita.
  async function victimBody(B, V, faceTo) {
    const def = ready(V);
    if (def) {
      const A = await wake(B, V, def, { quiet: true });
      A.root.rotation.y = yawTo(A.root.position, faceTo);
      return { root: A.root, height: A.height, actor: A, def, glow: (c, k) => A.glow(c, k), tint: (c, k) => A.tint(c, k), fade: (a) => A.fade(a), dispose: () => { A.gone = true; A.dispose(); } };
    }
    const b = figureBody(V, heightOf(V));
    b.def = CAST[nameOf(V)];
    return b;
  }

  async function die(B, body, dir, tint, how) {
    const death = how ?? body.def?.death ?? D.spark;
    B.deathCam(body.root.position);
    await death(B, body, dir, tint);
    B.group.remove(body.root);
    body.dispose();
  }

  return {
    preload,
    ready,
    want,
    // Muerte de una pieza capturada por alguien sin guion propio.
    async kill(B, V, dir) {
      const tint = V.userData.color === 'black' ? SOMBRA : LUZ;
      const body = await victimBody(B, V, V.position.clone().sub(dir));
      await die(B, body, dir, tint);
    },
    // La jugada completa de un personaje con guion.
    async act(B, p, sq, victimSq) {
      const def = ready(p);
      const color = p.userData.color;
      const tint = color === 'black' ? SOMBRA : LUZ;
      if (B.cinematic) { B.focus.copy(p.position); B.zoom = 0.62; }
      // Con captura, la cámara ya va girando al plano de duelo mientras el personaje despierta.
      if (victimSq) B.duelCam(p.position, squarePos(victimSq));
      const A = await wake(B, p, def);
      try {
        if (victimSq) {
          const V = B.pieces.get(victimSq);
          B.pieces.delete(victimSq);
          const vpos = squarePos(victimSq);
          const dir = vpos.clone().sub(A.root.position).setY(0).normalize();
          const [, body] = await Promise.all([turnTo(B, A, yawTo(A.root.position, vpos), 0.3), victimBody(B, V, A.root.position)]);
          let killed = null;
          const kill = (how) => (killed ??= die(B, body, dir, tint === LUZ ? SOMBRA : LUZ, how));
          await def.attack({ B, A, def, tint, body, vpos, dir, kill });
          await (killed ?? kill());
        }
        B.endCam();
        if (B.cinematic) B.zoom = 0.58;
        await (def.travel.fn ?? travel)(B, A, squarePos(sq), def.travel);
        await turnTo(B, A, restYaw(color), 0.3);
      } finally {
        await sleep(B, A, p, sq);
      }
    },
  };
}
