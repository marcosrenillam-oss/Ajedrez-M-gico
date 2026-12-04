// Duelo al capturar: la pieza se transforma en su guerrero y ataca a su manera.
import * as THREE from 'three';
import { squarePos } from './pieces.js';
import { buildUnit, disposeUnit, makeArrow, UNIT_SCALE } from './units.js';
import { ease, burst, shatter, shockwave, spriteTexture } from './fx.js';
import { sfx, buzz } from './audio.js';

const yawFor = (d) => Math.atan2(-d.x, -d.z);
const TAU = Math.PI * 2;

export async function duel(board, from, to, victimSq) {
  const { clock, scene, kit, style } = board;
  const att = board.pieces.get(from);
  const tgt = board.pieces.get(victimSq);
  const color = att.userData.color;
  const type = att.userData.type;
  const a = squarePos(from), b = squarePos(victimSq), dest = squarePos(to);
  const dir = b.clone().sub(a).setY(0).normalize();
  const sq = style.mode === 'voxel';
  const S = (n, ...x) => { if (!board.silent) sfx(n, ...x); };
  const B = (p) => { if (!board.silent) buzz(p); };

  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(kit.spark[color]).multiplyScalar(1.6), toneMapped: false });
  const mats = { ...kit.warrior[color], armor: kit.pieceMat[color], glow };
  const u = buildUnit(type, style.mode, mats);
  const scale = kit.warriorScale * UNIT_SCALE[type];

  if (board.cinematic) {
    board.focus.copy(a).lerp(b, 0.5);
    board.zoom = 0.8;
  }

  // Si la pieza se soltó arrastrada, vuelve a su casilla en un instante.
  if (att.position.distanceTo(a) > 0.02) {
    const p0 = att.position.clone();
    await clock.tween(0.1, (t) => att.position.lerpVectors(p0, a, t));
  }

  // 1. Se carga de magia.
  S('charge');
  burst(scene, clock, { origin: a.clone().setY(0.4), color: kit.spark[color], count: 36, speed: 1.2, up: 1.5, gravity: 0.5, life: 0.6, size: kit.sparkSize, square: sq });
  const r0 = att.rotation.y;
  await clock.tween(0.26, (t) => { att.position.y = Math.sin((t * Math.PI) / 2) * 0.22; att.rotation.y = r0 + t * 1.2; });

  // 2. Se transforma.
  u.root.position.copy(a);
  u.root.rotation.y = yawFor(dir);
  u.root.scale.setScalar(0.001);
  scene.add(u.root);
  S('transform');
  B(12);
  kit.flash?.(a.clone().setY(1), color, 1);
  burst(scene, clock, { origin: a.clone().setY(0.6), color: kit.spark[color], count: 80, speed: 3.2, up: 2, life: 0.8, size: kit.sparkSize * 1.2, square: sq });
  const s0 = att.scale.x;
  await Promise.all([
    clock.tween(0.14, (t) => att.scale.setScalar(s0 * (1 - t) + 0.001), ease.in),
    clock.tween(0.36, (t) => u.root.scale.setScalar(Math.max(0.001, t * scale)), ease.outBack),
  ]);
  att.visible = false;

  // 3. Ataque propio de cada pieza.
  const c = { board, u, a, b, dir, dest, scale, color, mats, style, S, B, sq };
  c.hit = (opts) => hit(c, tgt, victimSq, opts);
  const end = await ATTACK[type](c);

  // 4. Ocupa la casilla y vuelve a ser pieza.
  if (end.distanceTo(dest) > 0.05) await walk(c, end, dest, 1.25);
  S('morph');
  kit.flash?.(dest.clone().setY(1), color, 0.7);
  burst(scene, clock, { origin: dest.clone().setY(0.8), color: kit.spark[color], count: 50, speed: 2, up: 1, life: 0.6, size: kit.sparkSize, square: sq });
  att.position.copy(dest);
  att.rotation.y = board.restYaw(type, color);
  att.visible = true;
  att.scale.setScalar(0.001);
  await Promise.all([
    clock.tween(0.2, (t) => u.root.scale.setScalar(Math.max(0.001, (1 - t) * scale)), ease.in),
    clock.tween(0.3, (t) => att.scale.setScalar(Math.max(0.001, t * s0)), ease.outBack),
  ]);
  S('place');
  scene.remove(u.root);
  disposeUnit(u);
  glow.dispose();
  board.pieces.delete(from);
  board.pieces.set(to, att);
  board.zoom = 1;
  board.focus.set(0, 0, 0);
}

// Golpe: la pieza rival estalla en fragmentos de su material.
function hit(c, tgt, victimSq, { power = 1, ring = false, sound = 'impact', dust = false } = {}) {
  const { board, b, dir, color, S, B, sq } = c;
  const { scene, clock, kit } = board;
  const impact = b.clone().setY(0.6);
  board.shake = 0.14 * power;
  kit.flash?.(impact, color, 1.3 * power);
  tgt.visible = false;
  const frag = kit.fragment[tgt.userData.color];
  shatter(scene, clock, { geometry: frag.geometry, material: frag.material, points: board.fragmentPoints(tgt, b), origin: b, push: dir, scale: frag.scale ?? 1 });
  burst(scene, clock, { origin: impact, color: kit.impact[color], count: 120, speed: 5 * Math.sqrt(power), up: 3, life: 0.9, size: kit.sparkSize * 1.3, square: sq });
  if (ring) shockwave(scene, clock, { origin: b.clone().setY(0.03), color: kit.spark[color], radius: 1.7 * power });
  if (dust) burst(scene, clock, { origin: b.clone().setY(0.1), color: '#b9aa94', count: 60, speed: 2.4, up: 0.6, gravity: -1, life: 1, size: kit.sparkSize * 2, square: sq, additive: false });
  kit.onImpact?.(impact, color);
  scene.remove(tgt);
  board.pieces.delete(victimSq);
  S(sound);
  S('shatter');
  B(power > 1.2 ? [45, 25, 70] : [40]);
}

// Desplazamiento con paso adecuado a cada guerrero.
async function walk(c, p0, p1, speed = 1, heavy = false) {
  const { u, board, S, B } = c;
  const d = p0.distanceTo(p1);
  if (d < 0.03) return;
  const y0 = u.root.rotation.y;
  let dy = yawFor(p1.clone().sub(p0)) - y0;
  dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  const dur = (u.kind === 'knight' ? 0.2 + d * 0.13 : 0.2 + d * 0.2) / speed;
  let lastFoot = 0;
  await board.clock.tween(dur, (t, raw) => {
    u.root.position.lerpVectors(p0, p1, t);
    u.root.rotation.y = y0 + dy * Math.min(1, raw * 4);
    if (u.kind === 'knight') {
      u.pose.gallop = raw * d * 7;
      u.pose.stride = Math.sin(raw * Math.PI) * 0.6 + 0.4;
    } else {
      u.pose.step = t * d * (u.kind === 'queen' ? 3 : 4.4);
      const foot = Math.floor(u.pose.step / Math.PI);
      if (heavy && foot !== lastFoot) { lastFoot = foot; S('step'); board.shake = Math.max(board.shake, 0.05); B(15); }
    }
    u.apply();
  }, ease.inOut);
  if (u.kind === 'knight') u.pose.stride = 0; else u.pose.step = 0;
  u.apply();
}

const stopBefore = (c) => c.b.clone().addScaledVector(c.dir, -c.u.reach * c.scale);

const ATTACK = {
  // Soldado: tajo por encima de la cabeza.
  async pawn(c) {
    const { u, board: { clock } } = c;
    const stop = stopBefore(c);
    await walk(c, c.a, stop);
    await clock.tween(0.22, (t) => { u.pose.armR = 0.3 + 3.2 * t; u.pose.lean = -0.12 * t; u.pose.armL = 0.6 + 0.5 * t; u.apply(); }, ease.out);
    c.S('whoosh');
    await clock.tween(0.09, (t) => { u.pose.armR = 3.5 - 2.3 * t; u.pose.lean = -0.12 + 0.34 * t; u.apply(); }, ease.in);
    c.hit({ sound: 'clang' });
    await clock.tween(0.26, (t) => { u.pose.lean = 0.22 * (1 - t); u.pose.armR = 1.2 - 0.9 * t; u.pose.armL = 1.1 - 0.5 * t; u.apply(); });
    return stop;
  },

  // Rey: giro con el espadón y mandoble final que hace temblar el tablero.
  async king(c) {
    const { u, board: { clock } } = c;
    const stop = stopBefore(c);
    await walk(c, c.a, stop, 0.95);
    c.S('spin');
    await clock.tween(0.4, (t) => { u.pose.armR = 0.3 + 1.25 * Math.min(1, t * 3); u.pose.armRz = 0.5 * Math.min(1, t * 3); u.pose.twist = t * TAU; u.apply(); }, ease.inOut);
    await clock.tween(0.2, (t) => {
      u.pose.armR = 1.55 + 1.9 * t; u.pose.armRz = 0.5 - 0.8 * t;
      u.pose.armL = 0.3 + 3.1 * t; u.pose.armLz = -0.3 * t;
      u.pose.lean = -0.15 * t; u.root.position.y = 0.3 * t; u.apply();
    }, ease.out);
    c.S('whoosh');
    await clock.tween(0.11, (t) => {
      u.pose.armR = 3.45 - 2.3 * t; u.pose.armL = 3.4 - 2.3 * t;
      u.pose.lean = -0.15 + 0.4 * t; u.root.position.y = 0.3 * (1 - t); u.apply();
    }, ease.in);
    c.hit({ power: 1.4, ring: true, sound: 'clang' });
    c.S('impact');
    await clock.tween(0.3, (t) => { u.pose.lean = 0.25 * (1 - t); u.pose.armR = 1.15 - 0.85 * t; u.pose.armL = 1.1 - 0.8 * t; u.pose.armRz = -0.3 * (1 - t); u.pose.armLz = -0.3 * (1 - t); u.apply(); });
    return stop;
  },

  // Coloso: avanza pesado, salta y aplasta con los dos puños.
  async rook(c) {
    const { u, board: { clock } } = c;
    const stop = stopBefore(c);
    await walk(c, c.a, stop, 0.8, true);
    await clock.tween(0.28, (t) => {
      u.pose.armR = u.pose.armL = 0.15 + 2.95 * t; u.pose.armRz = u.pose.armLz = -0.15 * t;
      u.pose.lean = -0.18 * t; u.root.position.y = 0.35 * Math.sin((t * Math.PI) / 2); u.apply();
    }, ease.out);
    c.S('whoosh');
    await clock.tween(0.13, (t) => {
      u.pose.armR = u.pose.armL = 3.1 - 2.35 * t; u.pose.lean = -0.18 + 0.45 * t;
      u.root.position.y = 0.35 * (1 - t); u.pose.crouch = 0.12 * t; u.apply();
    }, ease.in);
    c.hit({ power: 1.7, ring: true, dust: true, sound: 'boom' });
    await clock.tween(0.36, (t) => { u.pose.lean = 0.27 * (1 - t); u.pose.crouch = 0.12 * (1 - t); u.pose.armR = u.pose.armL = 0.75 - 0.6 * t; u.pose.armRz = u.pose.armLz = -0.15 * (1 - t); u.apply(); });
    return stop;
  },

  // Arquero: tensa el arco y dispara desde su casilla.
  async bishop(c) {
    const { u, board, mats, style } = c;
    const { clock, scene } = board;
    const arrow = makeArrow(style.mode, mats);
    arrow.rotation.x = Math.PI / 2;
    u.bow.add(arrow);
    c.S('draw');
    await clock.tween(0.32, (t) => {
      u.pose.armL = 0.25 + (Math.PI / 2 - 0.25) * t; u.pose.armLz = 0.05 * t;
      u.pose.armR = 0.3 + 1.3 * t; u.pose.armRz = -0.55 * t; u.pose.twist = 0.12 * t;
      u.setDraw(t); arrow.position.y = u.nockY + 0.42 * t - 0.35; u.apply();
    }, ease.out);
    await clock.wait(0.1);
    c.S('twang');
    c.S('arrow');
    scene.attach(arrow);
    u.setDraw(0);
    const p0 = arrow.getWorldPosition(new THREE.Vector3());
    const p1 = c.b.clone().setY(0.55);
    const dist = p0.distanceTo(p1);
    const mid = p0.clone().lerp(p1, 0.5).setY(Math.max(p0.y, p1.y) + dist * 0.12);
    const at = (t, out) => out.set(0, 0, 0).addScaledVector(p0, (1 - t) ** 2).addScaledVector(mid, 2 * t * (1 - t)).addScaledVector(p1, t * t);
    const q = new THREE.Vector3();
    let trail = 0;
    await clock.tween(0.14 + dist * 0.055, (t) => {
      at(t, arrow.position);
      arrow.lookAt(at(Math.min(1, t + 0.02), q));
      if ((trail += 1) % 2 === 0) burst(scene, clock, { origin: arrow.position.clone(), color: board.kit.spark[c.color], count: 3, speed: 0.2, up: 0.1, gravity: 0, life: 0.3, size: board.kit.sparkSize * 0.8, square: c.sq });
    }, ease.linear);
    scene.remove(arrow);
    arrow.traverse((o) => o.geometry?.dispose());
    c.hit({ sound: 'thunk' });
    await clock.tween(0.24, (t) => { u.pose.armL = Math.PI / 2 - (Math.PI / 2 - 0.25) * t; u.pose.armR = 1.6 - 1.3 * t; u.pose.armRz = -0.55 * (1 - t); u.pose.twist = 0.12 * (1 - t); u.apply(); });
    return u.root.position.clone();
  },

  // Hechicera: levita, carga el orbe del báculo y lanza un hechizo.
  async queen(c) {
    const { u, board } = c;
    const { clock, scene, kit } = board;
    c.S('spell');
    const orbPos = new THREE.Vector3();
    await clock.tween(0.36, (t) => {
      u.pose.lift = 0.3 * t; u.pose.armR = 0.25 + 2.65 * t; u.pose.armL = 0.25 + 0.6 * t; u.pose.armLz = 0.5 * t;
      u.pose.lean = -0.1 * t; u.orb.scale.setScalar(1 + 1.4 * t); u.pose.step += 0.1; u.apply();
    }, ease.out);
    u.orb.getWorldPosition(orbPos);
    burst(scene, clock, { origin: orbPos, color: kit.spark[c.color], count: 40, speed: 1.6, up: 0.4, gravity: 0, life: 0.4, size: kit.sparkSize, square: c.sq });
    await clock.tween(0.1, (t) => { u.pose.armR = 2.9 - 1.35 * t; u.pose.lean = -0.1 + 0.22 * t; u.apply(); }, ease.in);
    c.S('zap');
    u.orb.getWorldPosition(orbPos);
    u.orb.scale.setScalar(1);
    const bolt = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), c.mats.glow);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: spriteTexture(), color: kit.spark[c.color], blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    halo.scale.setScalar(0.9);
    bolt.add(core, halo);
    bolt.position.copy(orbPos);
    scene.add(bolt);
    const p1 = c.b.clone().setY(0.6);
    const dist = orbPos.distanceTo(p1);
    const side = new THREE.Vector3(-c.dir.z, 0, c.dir.x);
    await clock.tween(0.12 + dist * 0.05, (t) => {
      bolt.position.lerpVectors(orbPos, p1, t);
      bolt.position.addScaledVector(side, Math.sin(t * Math.PI) * 0.25).y += Math.sin(t * Math.PI) * 0.3;
      halo.scale.setScalar(0.8 + Math.sin(t * 40) * 0.15);
      burst(scene, clock, { origin: bolt.position.clone(), color: kit.spark[c.color], count: 4, speed: 0.5, up: 0.2, gravity: 0, life: 0.35, size: kit.sparkSize, square: c.sq });
    }, ease.in);
    scene.remove(bolt);
    core.geometry.dispose();
    halo.material.dispose();
    c.hit({ power: 1.3, ring: true, sound: 'blast' });
    await clock.tween(0.3, (t) => { u.pose.lift = 0.3 * (1 - t); u.pose.armR = 1.55 - 1.3 * t; u.pose.armL = 0.85 - 0.6 * t; u.pose.armLz = 0.5 * (1 - t); u.pose.lean = 0.12 * (1 - t); u.apply(); });
    return u.root.position.clone();
  },

  // Jinete: el caballo se encabrita y salta sobre la pieza rival, como el caballo del ajedrez.
  async knight(c) {
    const { u, board: { clock } } = c;
    c.S('neigh');
    c.S('hooves', 3, 0.09);
    await clock.tween(0.3, (t) => { u.pose.rear = 0.7 * Math.sin((t * Math.PI) / 2); u.pose.stride = 1; u.pose.gallop = t * 9; u.pose.lance = -0.12 - 0.3 * t; u.apply(); }, ease.out);
    const p0 = u.root.position.clone(), p1 = c.b.clone();
    const dist = p0.distanceTo(p1);
    const H = 0.8 + dist * 0.18;
    c.S('whoosh');
    await clock.tween(0.36 + dist * 0.06, (t) => {
      u.root.position.lerpVectors(p0, p1, t);
      u.root.position.y = Math.sin(t * Math.PI) * H;
      u.pose.rear = 0.7 - 0.85 * t;
      u.pose.tuck = Math.sin(t * Math.PI);
      u.pose.stride = 1 - t;
      u.pose.lance = -0.42 - 1.0 * t;
      u.apply();
    }, ease.inOut);
    u.root.position.y = 0;
    c.hit({ power: 1.5, ring: true, dust: true, sound: 'impact' });
    c.S('hooves', 2, 0.05);
    await clock.tween(0.32, (t) => { u.pose.rear = -0.15 * (1 - t); u.pose.tuck = 0; u.pose.lance = -1.42 + 1.3 * t; u.apply(); });
    return p1;
  },
};
