// Los personajes del Duelo de magos cobran vida: la figurita se transforma en el personaje,
// anda como él, ataca con su hechizo, el rival muere a su manera y vuelve a ser figurita.
// El guion de cada uno está en docs/animaciones.md.
import * as THREE from 'three';
import { template, Actor } from '../core/actor.js';
import { ease, burst, shockwave } from '../core/fx.js';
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
    if (tr.trail && s - mark > 0.18) { mark = s; tr.trail(B, A); }
    if (B.cinematic) B.focus.lerp(A.root.position, 0.12);
  }, ease.linear);
  A.root.position.set(goal.x, a.y, goal.z);
  gait.stop(0.2);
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
};

// ---------- Rastros al andar ----------
const TRAIL = {
  stars: (B, A) => burst(B.scene, B.clock, { origin: A.root.position.clone().setY(0.08), color: '#ffd98a', count: 5, speed: 0.25, up: 0.6, gravity: -0.2, life: 0.9, size: 0.09, spread: 0.2 }),
  smoke: (B, A) => smoke(B.scene, B.clock, { origin: A.root.position.clone().setY(0.1), count: 4, size: 0.42, up: 0.3, life: 1.1, speed: 0.25, spread: 0.3 }),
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
};

// Orden de carga en segundo plano (primero los ya guionizados).
const ORDER = ['Dumbledore', 'Voldemort', 'McGonagall', 'Bellatrix'];

// ---------- El reparto en el tablero ----------
export function createCast(assets) {
  const tpls = new Map();
  const nameOf = (p) => assets.name(p.userData.type, p.userData.color, p.userData.variant ?? 0);
  const heightOf = (p) => (assets.heights[p.userData.type] ?? 1.6) * 0.94;
  const ready = (p) => { const def = CAST[nameOf(p)]; return def && tpls.get(def.file + ':' + p.userData.type) ? def : null; };

  // Carga los personajes uno a uno sin molestar (warm sube texturas y compila en la GPU).
  async function preload(warm) {
    const types = {};
    for (const color of ['white', 'black']) for (const type of ['king', 'queen', 'bishop', 'knight', 'rook', 'pawn']) {
      for (let v = 0; v < assets.variants(type, color); v++) types[assets.name(type, color, v)] = type;
    }
    for (const name of ORDER) {
      const def = CAST[name];
      const type = types[name];
      if (!def || !type) continue;
      try {
        const gltf = await loadGLB(BASE + def.file + '.glb');
        const tpl = template(gltf, { height: (assets.heights[type] ?? 1.6) * 0.94 });
        await warm?.(new Actor(tpl));
        tpls.set(def.file + ':' + type, tpl);
      } catch (e) { console.warn('No se pudo cargar', name, e); }
      await new Promise((r) => setTimeout(r, 60));
    }
  }

  function wakeActor(B, p, def) {
    const A = new Actor(tpls.get(def.file + ':' + p.userData.type));
    A.def = def;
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
    await death(B, body, dir, tint);
    B.group.remove(body.root);
    body.dispose();
  }

  return {
    preload,
    ready,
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
      const A = await wake(B, p, def);
      try {
        if (victimSq) {
          const V = B.pieces.get(victimSq);
          B.pieces.delete(victimSq);
          const vpos = squarePos(victimSq);
          const dir = vpos.clone().sub(A.root.position).setY(0).normalize();
          if (B.cinematic) { B.focus.copy(A.root.position).lerp(vpos, 0.5); B.zoom = 0.46; }
          const [, body] = await Promise.all([turnTo(B, A, yawTo(A.root.position, vpos), 0.3), victimBody(B, V, A.root.position)]);
          let killed = null;
          const kill = (how) => (killed ??= die(B, body, dir, tint === LUZ ? SOMBRA : LUZ, how));
          await def.attack({ B, A, def, tint, body, vpos, dir, kill });
          await (killed ?? kill());
        }
        if (B.cinematic) B.zoom = 0.58;
        await travel(B, A, squarePos(sq), def.travel);
        await turnTo(B, A, restYaw(color), 0.3);
      } finally {
        await sleep(B, A, p, sq);
      }
    },
  };
}
