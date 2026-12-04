// Piezas sobre el tablero y sus animaciones. El rey se convierte en el guerrero animado
// para caminar y luchar; el resto salta sobre su rival y lo hace estallar en llamas.
import * as THREE from 'three';
import { START, squarePos } from './squares.js';
import { ease, burst, shatter, volumePoints, shockwave } from './fx.js';
import { sfx, buzz } from './audio.js';

const FIRE = '#ff6a1a';
const ICE = '#5ab8ff';
const restYaw = (color) => (color === 'white' ? Math.PI : 0);
const yawTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const shortAngle = (from, to) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));

let rockFrag = null;
function fragments() {
  rockFrag ??= {
    geometry: new THREE.DodecahedronGeometry(0.06, 0),
    material: new THREE.MeshStandardMaterial({ color: '#3a2219', roughness: 0.85, emissive: '#ff4a0a', emissiveIntensity: 0.35, flatShading: true }),
  };
  return rockFrag;
}

export class Board {
  constructor(scene, clock, assets) {
    Object.assign(this, { scene, clock, assets });
    this.pieces = new Map();
    this.focus = new THREE.Vector3();
    this.zoom = 1;
    this.shake = 0;
    this.silent = false; // sin sonido ni vibración (vistas de la colección)
    this.cinematic = false; // la cámara sigue las capturas
    this.group = new THREE.Group();
    scene.add(this.group);
  }

  get height() { return this.assets.heights; }

  makePiece(type, color, sq = 'a1') {
    const variant = type === 'pawn' ? 'abcdefgh'.indexOf(sq[0]) + (color === 'black' ? 2 : 0) : 0;
    const o = this.assets.piece(type, color, variant);
    o.rotation.y = restYaw(color);
    o.userData = { ...o.userData, type, color };
    return o;
  }

  setup(list = START) {
    for (const p of this.pieces.values()) this.group.remove(p);
    this.pieces.clear();
    for (const [sq, type, color] of list) {
      const p = this.makePiece(type, color, sq);
      p.position.copy(squarePos(sq));
      this.group.add(p);
      this.pieces.set(sq, p);
    }
  }

  setupFen(fen) {
    const names = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
    const list = [];
    fen.split(' ')[0].split('/').forEach((row, i) => {
      let f = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) { f += Number(ch); continue; }
        list.push([`${'abcdefgh'[f]}${8 - i}`, names[ch.toLowerCase()], ch === ch.toUpperCase() ? 'white' : 'black']);
        f++;
      }
    });
    this.setup(list);
  }

  squareOf(obj) {
    for (const [sq, p] of this.pieces) if (p === obj) return sq;
    return null;
  }

  clear() {
    this.setup([]);
  }

  // ---------- Efectos ----------
  flash(pos, color, power = 30, life = 0.45) {
    const l = new THREE.PointLight(color, power, 5, 1.8);
    l.position.copy(pos);
    this.scene.add(l);
    this.clock.tween(life, (t) => { l.intensity = power * (1 - t); }, ease.out).then(() => this.scene.remove(l));
  }

  // La pieza rival estalla en fuego y roca.
  explode(sq, dir = new THREE.Vector3()) {
    const victim = this.pieces.get(sq);
    if (!victim) return;
    const b = squarePos(sq);
    const h = this.height[victim.userData.type] ?? 1;
    const color = victim.userData.color === 'black' ? ICE : FIRE;
    this.group.remove(victim);
    this.pieces.delete(sq);
    const f = fragments();
    shatter(this.scene, this.clock, { geometry: f.geometry, material: f.material, points: volumePoints(b, h, 0.28, 46), origin: b, push: dir, scale: 1 });
    burst(this.scene, this.clock, { origin: b.clone().setY(h * 0.5), color: '#ff8a2a', count: 140, speed: 4.2, up: 3, life: 1.1, size: 0.13 });
    burst(this.scene, this.clock, { origin: b.clone().setY(h * 0.4), color, count: 60, speed: 2.4, up: 4, life: 1.3, size: 0.2 });
    burst(this.scene, this.clock, { origin: b.clone().setY(0.3), color: '#1a0a08', count: 40, speed: 1.2, up: 2.2, gravity: 1.2, life: 1.6, size: 0.5, additive: false });
    shockwave(this.scene, this.clock, { origin: b.clone().setY(0.03), color: '#ff6a1a', radius: 2.1, life: 0.6 });
    this.flash(b.clone().setY(0.8), '#ff7a2a', 60, 0.6);
    this.shake = 0.18;
    if (!this.silent) { sfx('impact'); sfx('shatter'); sfx('boom'); buzz([35, 25, 60]); }
  }

  // ---------- Movimientos ----------
  // Desliza una pieza con un pequeño salto. Parte de donde esté (puede venir arrastrada).
  async slide(p, to) {
    const a = p.position.clone(), b = squarePos(to);
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    const hop = d > 0.4 ? Math.min(0.35, 0.14 + d * 0.05) : 0;
    if (!this.silent && d > 0.4) sfx('slide');
    await this.clock.tween(d > 0.4 ? Math.min(0.42, 0.18 + d * 0.045) : 0.1, (t) => {
      p.position.x = a.x + (b.x - a.x) * t;
      p.position.z = a.z + (b.z - a.z) * t;
      p.position.y = a.y * (1 - t) + Math.sin(t * Math.PI) * hop;
    });
    p.position.y = 0;
    if (!this.silent) { sfx('place'); buzz(8); }
  }

  async move(from, to) {
    const p = this.pieces.get(from);
    this.pieces.delete(from);
    this.pieces.set(to, p);
    if (p.userData.type === 'king' && this.animated !== false) return this.kingWalk(p, to);
    return this.slide(p, to);
  }

  capture(from, to, victimSq = to) {
    const p = this.pieces.get(from);
    if (p.userData.type === 'king' && this.animated !== false) return this.kingDuel(from, to, victimSq);
    return this.slam(from, to, victimSq);
  }

  // Captura sin animación larga: estalla y se ocupa la casilla.
  async quickCapture(from, to, victimSq = to) {
    const dir = squarePos(victimSq).sub(squarePos(from)).setY(0).normalize();
    this.explode(victimSq, dir);
    const p = this.pieces.get(from);
    this.pieces.delete(from);
    this.pieces.set(to, p);
    await this.slide(p, to);
  }

  // Salta sobre la víctima y cae con fuerza.
  async slam(from, to, victimSq) {
    const p = this.pieces.get(from);
    const a = p.position.clone(), b = squarePos(victimSq), end = squarePos(to);
    const dir = b.clone().sub(a).setY(0).normalize();
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    this.pieces.delete(from);
    if (this.cinematic) { this.focus.copy(b); this.zoom = 0.62; }
    if (!this.silent) sfx('whoosh');
    const up = 1.1 + Math.min(0.8, d * 0.12);
    await this.clock.tween(0.18, (t) => { p.position.y = a.y + up * 0.35 * t; p.scale.set(1 + t * 0.06, 1 - t * 0.08, 1 + t * 0.06); }, ease.out);
    await this.clock.tween(Math.min(0.5, 0.28 + d * 0.04), (t) => {
      p.position.x = a.x + (b.x - a.x) * t;
      p.position.z = a.z + (b.z - a.z) * t;
      p.position.y = up * 0.35 + Math.sin(t * Math.PI * 0.85) * up * 0.8 * (1 - t) + 0.05 * (1 - t);
      p.scale.set(1, 1 + Math.sin(t * Math.PI) * 0.06, 1);
    }, ease.inOut);
    p.position.copy(b);
    this.explode(victimSq, dir);
    await this.clock.tween(0.16, (t) => { const s = Math.sin(t * Math.PI) * 0.12; p.scale.set(1 + s, 1 - s, 1 + s); });
    p.scale.setScalar(1);
    this.pieces.set(to, p);
    if (!end.equals(b)) await this.slide(p, to);
    if (this.cinematic) { await this.clock.wait(0.2); this.focus.set(0, 0, 0); this.zoom = 1; }
  }

  // ---------- El rey cobra vida ----------
  // La pieza se hunde en fuego y aparece el guerrero animado en su lugar.
  async awaken(p) {
    const color = p.userData.color;
    const w = this.assets.warrior(color);
    const mixer = new THREE.AnimationMixer(w.model);
    const actions = Object.fromEntries(w.clips.map((c) => [c.name, mixer.clipAction(c)]));
    const W = { ...w, mixer, actions, current: null, alive: true, piece: p };
    this.clock.every((dt) => { if (!W.alive) return false; mixer.update(dt); });
    w.root.position.copy(p.position);
    w.root.rotation.y = p.rotation.y;
    w.root.scale.setScalar(0.01);
    this.group.add(w.root);
    const glow = color === 'black' ? ICE : FIRE;
    burst(this.scene, this.clock, { origin: p.position.clone().setY(0.4), color: glow, count: 70, speed: 1.6, up: 3.2, life: 0.8, size: 0.14 });
    this.flash(p.position.clone().setY(1), glow, 25, 0.5);
    if (!this.silent) { sfx('transform'); buzz(15); }
    this.anim(W, 'Walking', 0);
    await this.clock.tween(0.32, (t) => {
      p.scale.set(1 - t * 0.6, Math.max(0.01, 1 - t), 1 - t * 0.6);
      w.root.scale.setScalar(Math.max(0.01, ease.outBack(t)));
    });
    this.group.remove(p);
    p.scale.setScalar(1);
    return W;
  }

  // El guerrero vuelve a ser la pieza con peana en su casilla.
  async petrify(W, to) {
    const p = W.piece;
    p.position.copy(squarePos(to));
    p.rotation.y = restYaw(p.userData.color);
    p.scale.set(0.4, 0.01, 0.4);
    this.group.add(p);
    const glow = p.userData.color === 'black' ? ICE : FIRE;
    burst(this.scene, this.clock, { origin: p.position.clone().setY(0.5), color: glow, count: 60, speed: 1.4, up: 2.4, life: 0.7, size: 0.13 });
    if (!this.silent) sfx('morph');
    const s0 = W.root.scale.x;
    await this.clock.tween(0.3, (t) => {
      W.root.scale.setScalar(Math.max(0.01, s0 * (1 - t)));
      p.scale.set(0.4 + 0.6 * t, Math.max(0.01, ease.outBack(t)), 0.4 + 0.6 * t);
    });
    p.scale.setScalar(1);
    W.alive = false;
    W.mixer.stopAllAction();
    this.group.remove(W.root);
    if (!this.silent) { sfx('place'); buzz(10); }
  }

  anim(W, name, fade = 0.18, { once = false, speed = 1 } = {}) {
    const next = W.actions[name];
    if (!next || W.current === next) return next;
    next.reset();
    next.setEffectiveTimeScale(speed);
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = once;
    next.setEffectiveWeight(1);
    if (W.current && fade > 0) W.current.crossFadeTo(next, fade, false);
    next.play();
    W.current = next;
    return next;
  }

  async turn(W, yaw, d = 0.22) {
    const y0 = W.root.rotation.y, y1 = shortAngle(y0, yaw);
    if (Math.abs(y1 - y0) < 0.05) return;
    await this.clock.tween(d, (t) => { W.root.rotation.y = y0 + (y1 - y0) * t; });
  }

  async walk(W, target, run = false) {
    const a = W.root.position.clone();
    const d = Math.hypot(target.x - a.x, target.z - a.z);
    if (d < 0.02) return;
    this.anim(W, run ? 'Running' : 'Walking');
    await this.turn(W, yawTo(a, target));
    const speed = run ? 2.6 : 1.15;
    let stepT = 0;
    await this.clock.tween(d / speed, (t, raw) => {
      W.root.position.lerpVectors(a, target, raw);
      if (this.cinematic) this.focus.lerp(W.root.position, 0.2);
      const k = Math.floor((raw * d) / (run ? 0.55 : 0.42));
      if (k > stepT) { stepT = k; if (!this.silent) sfx('step'); }
    }, ease.linear);
  }

  async kingWalk(p, to) {
    if (this.cinematic) { this.focus.copy(p.position); this.zoom = 0.6; }
    const W = await this.awaken(p);
    const b = squarePos(to);
    await this.walk(W, b, b.distanceTo(W.root.position) > 2.5);
    this.anim(W, 'Walking');
    await this.turn(W, restYaw(p.userData.color), 0.3);
    await this.petrify(W, to);
    if (this.cinematic) { this.focus.set(0, 0, 0); this.zoom = 1; }
  }

  async kingDuel(from, to, victimSq) {
    const p = this.pieces.get(from);
    this.pieces.delete(from);
    if (this.cinematic) { this.focus.copy(p.position); this.zoom = 0.5; }
    const W = await this.awaken(p);
    const b = squarePos(victimSq);
    const a = W.root.position.clone();
    const dir = b.clone().sub(a).setY(0).normalize();
    // Se planta a algo menos de una casilla y lanza la patada.
    const stand = b.clone().addScaledVector(dir, -0.78);
    if (stand.distanceTo(a) > 0.05) await this.walk(W, stand, stand.distanceTo(a) > 2.5);
    await this.turn(W, yawTo(W.root.position, b), 0.15);
    const kick = this.anim(W, 'Spartan_Kick', 0.12, { once: true });
    if (!this.silent) sfx('charge');
    const clip = kick.getClip();
    const hit = kickImpact(clip);
    await this.clock.wait(hit);
    if (!this.silent) sfx('whoosh');
    this.explode(victimSq, dir);
    await this.clock.wait(Math.max(0.2, clip.duration - hit - 0.25));
    await this.walk(W, squarePos(to));
    this.anim(W, 'Walking');
    await this.turn(W, restYaw(p.userData.color), 0.3);
    this.pieces.set(to, p);
    await this.petrify(W, to);
    if (this.cinematic) { this.focus.set(0, 0, 0); this.zoom = 1; }
  }

  // Coronación: el peón se convierte en la pieza elegida con un destello.
  async promote(sq, type) {
    const old = this.pieces.get(sq);
    const color = old.userData.color;
    const np = this.makePiece(type, color, sq);
    np.position.copy(squarePos(sq));
    np.scale.setScalar(0.001);
    this.group.add(np);
    this.flash(np.position.clone().setY(1), color === 'black' ? ICE : FIRE, 40, 0.6);
    burst(this.scene, this.clock, { origin: np.position.clone().setY(0.7), color: '#ffb060', count: 90, speed: 2.5, up: 2.5, life: 1, size: 0.12 });
    await Promise.all([
      this.clock.tween(0.25, (t) => old.scale.setScalar(Math.max(0.001, 1 - t)), ease.in),
      this.clock.tween(0.5, (t) => np.scale.setScalar(Math.max(0.001, t)), ease.outBack),
    ]);
    this.group.remove(old);
    this.pieces.set(sq, np);
  }

  // Partida simulada para la colección: el rey de cada bando camina y captura.
  async play() {
    const c = this.clock;
    const seq = [
      ['e2', 'e4'], ['f7', 'f5'], ['e4', 'f5', 1], ['g7', 'g6'], ['e1', 'e2'], ['g6', 'f5', 1], ['e2', 'e3'], ['f5', 'f4'],
      ['e3', 'f4', 1], ['d7', 'd5'], ['f4', 'e5'], ['e7', 'e6'], ['e5', 'd5', 1], ['e8', 'f7'], ['d5', 'c4'], ['f7', 'f6'],
      ['d1', 'g4'], ['b8', 'c6'], ['g4', 'e6', 1], ['f6', 'e6', 1],
    ];
    while (c.alive) {
      this.setup();
      await c.wait(0.8);
      for (const [f, t, x] of seq) {
        if (!c.alive) return;
        await (x ? this.capture(f, t) : this.move(f, t));
        await c.wait(x ? 0.45 : 0.25);
      }
      await c.wait(1.8);
    }
  }
}

// Momento del golpe: cuando la cadera llega más adelante durante la patada.
const impactCache = new WeakMap();
function kickImpact(clip) {
  if (impactCache.has(clip)) return impactCache.get(clip);
  let best = clip.duration * 0.45;
  const tr = clip.tracks.find((t) => /Hips\.position$/.test(t.name));
  if (tr) {
    let max = -Infinity;
    for (let i = 0; i < tr.times.length; i++) {
      const z = tr.values[i * 3 + 2];
      if (z > max) { max = z; best = tr.times[i]; }
    }
  }
  impactCache.set(clip, best);
  return best;
}
