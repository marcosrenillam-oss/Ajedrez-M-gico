// Piezas sobre el tablero y sus animaciones. Cada pack dice cómo actúa cada pieza (roles):
// `magic` (se desliza con un rastro de magia y captura con un hechizo), o las formas animadas
// de packs anteriores (guerreros con esqueleto, jinete, o crecer).
import * as THREE from 'three';
import { Chess } from 'chess.js';
import { START, squarePos } from './squares.js';
import { ease, burst, shatter, volumePoints, shockwave, spriteTexture } from './fx.js';
import { sfx, buzz } from './audio.js';
import { column, stream, smoke } from './spells.js';

// Color de la magia de cada bando: azul la luz (blancas), verde la sombra (negras).
const FIRE = '#6cb6ff';
const ICE = '#3fdc8a';
const LUZ = FIRE, SOMBRA = ICE;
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
    this.orbit = null; // giro de cámara del plano de duelo (null = vista del jugador)
    this.pitch = null; // inclinación del plano de duelo
    this.span = null; // encuadre del plano de duelo { w, h } en unidades del tablero
    this.group = new THREE.Group();
    scene.add(this.group);
    // Luces de efectos: siempre las mismas (creadas al arrancar y apagadas). Añadir o quitar
    // luces a mitad de partida obliga a recompilar todos los materiales y da tirones.
    this.fxLights = assets.fxLights ?? [];
    for (const l of this.fxLights) { l.intensity = 0; l.userData.tok = null; }
  }

  // Coge una luz del grupo fijo (la libre o la que lleva más tiempo en uso).
  light(color, distance = 5, decay = 1.8) {
    const pool = this.fxLights;
    const tok = {};
    if (!pool.length) return { l: null, set() {}, free() {} };
    const l = pool.find((x) => !x.userData.tok) ?? pool.reduce((a, b) => (a.userData.t0 <= b.userData.t0 ? a : b));
    l.color.set(color);
    l.distance = distance;
    l.decay = decay;
    l.intensity = 0;
    l.userData.tok = tok;
    l.userData.t0 = performance.now();
    const mine = () => l.userData.tok === tok;
    return {
      l,
      set(i, pos) { if (!mine()) return; l.intensity = i; if (pos) l.position.copy(pos); },
      free() { if (mine()) { l.intensity = 0; l.userData.tok = null; } },
    };
  }

  get height() { return this.assets.heights; }

  makePiece(type, color, sq = 'a1') {
    const variant = Math.max(0, 'abcdefgh'.indexOf(sq[0]));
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
    const h = this.light(color, 5, 1.8);
    h.set(power, pos);
    this.clock.tween(life, (t) => h.set(power * (1 - t)), ease.out).then(() => h.free());
  }

  // La pieza rival se deshace en chispas de su propia magia.
  explode(sq, dir = new THREE.Vector3()) {
    const victim = this.pieces.get(sq);
    if (!victim) return;
    // Si su personaje ya está listo, muere a su manera.
    if (this.assets.cast?.ready(victim)) {
      this.pieces.delete(sq);
      this.assets.cast.kill(this, victim, dir);
      this.shake = 0.1;
      return;
    }
    const b = squarePos(sq);
    const h = this.height[victim.userData.type] ?? 1;
    const color = victim.userData.color === 'black' ? ICE : FIRE;
    this.pieces.delete(sq);
    const s0 = victim.scale.clone();
    const p0 = victim.position.clone();
    this.clock.tween(0.45, (t) => {
      victim.scale.set(s0.x * (1 - t * 0.7), s0.y * Math.max(0.01, 1 - t), s0.z * (1 - t * 0.7));
      victim.position.copy(p0).addScaledVector(dir, t * 0.25);
    }, ease.in).then(() => this.group.remove(victim));
    burst(this.scene, this.clock, { origin: b.clone().setY(h * 0.55), color, count: 150, speed: 3.2, up: 3.2, life: 1.2, size: 0.12, gravity: -1.5 });
    burst(this.scene, this.clock, { origin: b.clone().setY(h * 0.3), color: '#fff3c8', count: 70, speed: 2.2, up: 2.4, life: 0.8, size: 0.08 });
    burst(this.scene, this.clock, { origin: b.clone().setY(0.4), color: '#1a1d26', count: 30, speed: 1, up: 1.6, gravity: 0.8, life: 1.4, size: 0.45, additive: false });
    shockwave(this.scene, this.clock, { origin: b.clone().setY(0.03), color, radius: 1.8, life: 0.55 });
    this.flash(b.clone().setY(1), color, 45, 0.6);
    this.shake = 0.1;
    if (!this.silent) { sfx('impact'); sfx('shatter'); buzz([30, 20, 50]); }
  }

  // Provisional (hasta definir las animaciones de cada personaje): la pieza se eleva con un
  // halo de su color, se desliza dejando un rastro de magia (el caballo salta en arco), y si
  // captura lanza antes un hechizo que deshace a la pieza rival.
  async magicAct(p, to, victimSq, role) {
    const color = p.userData.color === 'black' ? ICE : FIRE;
    const a = p.position.clone();
    const b = squarePos(to);
    const h = this.height[p.userData.type] ?? 1.5;
    const halo = this.light(color, 3.5, 1.8);
    const hp = new THREE.Vector3();
    const glow = (i) => halo.set(i, hp.copy(p.position).setY(p.position.y + h * 0.6));
    if (!this.silent) sfx('transform');
    burst(this.scene, this.clock, { origin: a.clone().setY(0.1), color, count: 40, speed: 1.2, up: 1.6, life: 0.6, size: 0.1 });
    const lift = role.leap ? 0 : 0.18;
    await this.clock.tween(0.22, (t) => { p.position.y = lift * t; glow(8 * t); }, ease.out);
    if (victimSq) {
      const v = squarePos(victimSq);
      const vh = this.height[this.pieces.get(victimSq)?.userData.type] ?? 1.2;
      await this.bolt(a.clone().setY(h * 0.75), v.clone().setY(vh * 0.5), color);
      this.explode(victimSq, v.clone().sub(a).setY(0).normalize());
      await this.clock.wait(0.15);
    }
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const dur = role.leap ? 0.75 : Math.min(1.1, 0.35 + d * 0.16);
    const arc = role.leap ? 1.6 : 0;
    if (!this.silent) sfx(role.leap ? 'whoosh' : 'slide');
    let last = 0;
    await this.clock.tween(dur, (t) => {
      p.position.x = a.x + (b.x - a.x) * t;
      p.position.z = a.z + (b.z - a.z) * t;
      p.position.y = lift + Math.sin(t * Math.PI) * arc;
      if (t - last > 0.06) {
        last = t;
        burst(this.scene, this.clock, { origin: p.position.clone().setY(p.position.y + 0.15), color, count: 10, speed: 0.4, up: 0.6, life: 0.55, size: 0.09, gravity: 0 });
      }
      glow(8);
      if (this.cinematic) this.focus.lerp(p.position, 0.15);
    }, ease.inOut);
    await this.clock.tween(0.18, (t) => { p.position.y = lift * (1 - t); glow(8 * (1 - t)); }, ease.in);
    p.position.set(b.x, 0, b.z);
    halo.free();
    shockwave(this.scene, this.clock, { origin: b.clone().setY(0.03), color, radius: 0.9, life: 0.35 });
    if (!this.silent) { sfx('place'); buzz(10); }
  }

  // Rayo de luz de un punto a otro.
  async bolt(from, to, color) {
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }));
    const glow = this.light(color, 4, 1.6);
    this.scene.add(orb);
    if (!this.silent) sfx('whoosh');
    const d = from.distanceTo(to);
    let last = 0;
    await this.clock.tween(Math.min(0.5, 0.15 + d * 0.06), (t) => {
      orb.position.lerpVectors(from, to, t);
      orb.position.y += Math.sin(t * Math.PI) * 0.3;
      glow.set(20, orb.position);
      if (t - last > 0.04) { last = t; burst(this.scene, this.clock, { origin: orb.position.clone(), color, count: 8, speed: 0.5, up: 0.2, life: 0.45, size: 0.1, gravity: 0 }); }
    }, ease.in);
    glow.free();
    this.scene.remove(orb);
    orb.geometry.dispose();
    orb.material.dispose();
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

  // Si la pieza se arrastró, vuelve a su casilla antes de transformarse.
  async home(p, sq) {
    const a = p.position.clone(), b = squarePos(sq);
    if (a.distanceTo(b) < 0.03) return;
    await this.clock.tween(0.14, (t) => p.position.lerpVectors(a, b, t), ease.out);
  }

  role(p) {
    return this.assets.roles?.[p.userData.type] ?? { grow: 1.3 };
  }

  async move(from, to) {
    const p = this.pieces.get(from);
    this.pieces.delete(from);
    this.pieces.set(to, p);
    if (this.animated === false) return this.slide(p, to);
    await this.home(p, from);
    await this.act(p, to, null);
  }

  async capture(from, to, victimSq = to) {
    if (this.animated === false) return this.quickCapture(from, to, victimSq);
    const p = this.pieces.get(from);
    this.pieces.delete(from);
    await this.home(p, from);
    await this.act(p, to, victimSq);
    this.pieces.set(to, p);
  }

  // Plano de duelo: cámara de lado, algo baja y por detrás del atacante, encuadrando a los dos;
  // así se ven el hechizo y la muerte completos. Se elige el lado más cercano al actual.
  duelCam(a, v) {
    if (!this.cinematic) return;
    const d = new THREE.Vector3(v.x - a.x, 0, v.z - a.z);
    const dist = d.length();
    if (dist < 0.01) return;
    d.divideScalar(dist);
    const side = new THREE.Vector3(-d.z, 0, d.x);
    const cur = this.camDir ?? new THREE.Vector3(0, 0, 1);
    if (side.dot(cur) < 0) side.negate();
    const o = side.addScaledVector(d, -0.3);
    this.orbit = Math.atan2(o.x, o.z);
    this.pitch = 1.16;
    this.focus.set(a.x, 0, a.z).lerp(new THREE.Vector3(v.x, 0, v.z), 0.5).setY(0.8);
    this.span = { w: dist + 2.8, h: 3.1 }; // lo que debe caber en pantalla (unidades del tablero)
  }
  // La muerte, en primer plano.
  deathCam(v) {
    if (!this.cinematic || this.orbit == null) return;
    this.focus.lerp(new THREE.Vector3(v.x, 1.1, v.z), 0.3);
    if (this.span) this.span = { w: Math.max(3, this.span.w * 0.92), h: 3.5 };
  }
  endCam() { this.orbit = null; this.pitch = null; this.span = null; }

  // Transformarse → desplazarse → atacar (si hay víctima) → volver a ser pieza.
  async act(p, to, victimSq) {
    const role = this.role(p);
    const goal = squarePos(victimSq ?? to);
    const cast = this.assets.cast?.ready(p);
    // Si su personaje aún no ha llegado, que sea el siguiente en cargarse.
    if (!cast) this.assets.cast?.want?.(p);
    if (this.cinematic) { this.focus.copy(p.position).lerp(goal, 0.5); this.zoom = victimSq ? 0.6 : 0.76; }
    if (victimSq && !cast) this.duelCam(p.position, goal);
    try {
      if (cast) await this.assets.cast.act(this, p, to, victimSq);
      else if (role.magic) await this.magicAct(p, to, victimSq, role);
      else if (role.warrior) await this.warriorAct(p, to, victimSq, role);
      else if (role.rider) await this.riderAct(p, to, victimSq);
      else await this.growAct(p, to, victimSq, role.grow ?? 1.3);
    } finally {
      this.endCam();
      if (this.cinematic) { this.focus.set(0, 0, 0); this.zoom = 1; }
    }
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

  // ---------- Guerreros (rey, alfil y peón) ----------
  async warriorAct(p, to, victimSq, role) {
    const W = await this.awaken(p);
    const end = squarePos(to);
    const h = this.height[p.userData.type] ?? 1.4;
    if (victimSq) {
      const b = squarePos(victimSq);
      const dir = b.clone().sub(W.root.position).setY(0).normalize();
      const atk = role.attack;
      if (atk.kind === 'ranged') {
        await this.turn(W, yawTo(W.root.position, b), 0.2);
        await this.strike(W, atk, () => this.fireball(W, b, dir, victimSq));
      } else if (atk.kind === 'lift') {
        await this.turn(W, yawTo(W.root.position, b), 0.2);
        await this.liftStrike(W, atk, victimSq, dir);
      } else {
        const a = W.root.position;
        const stand = b.clone().addScaledVector(dir, -(atk.reach ?? 0.8) * Math.max(1, h / 1.6));
        if (stand.clone().sub(a).dot(dir) > 0.05) await this.walk(W, stand, stand.distanceTo(a) > 2.5);
        await this.turn(W, yawTo(W.root.position, b), 0.15);
        await this.strike(W, atk, () => this.explode(victimSq, dir));
      }
    }
    await this.walk(W, end, end.distanceTo(W.root.position) > 2.5);
    this.anim(W, 'Walking');
    await this.turn(W, restYaw(p.userData.color), 0.3);
    await this.petrify(W, to);
  }

  // Lanza el clip de ataque y llama a `hit` en el momento del golpe.
  async strike(W, atk, hit) {
    const speed = atk.speed ?? 1;
    const act = this.anim(W, 'attack', 0.2, { once: true, speed });
    if (!this.silent) sfx('charge');
    const clip = act.getClip();
    const impact = (clip.userData?.impact ?? clip.duration * 0.5) / speed;
    await this.clock.wait(impact);
    if (!this.silent) sfx('whoosh');
    const r = hit();
    const rest = Math.max(0.15, clip.duration / speed - impact - 0.2);
    await Promise.all([r, this.clock.wait(rest)]);
  }

  // Telequinesis de la reina: agarra a la víctima a distancia, la eleva y la estampa.
  async liftStrike(W, atk, victimSq, dir) {
    const speed = atk.speed ?? 1;
    const act = this.anim(W, 'attack', 0.2, { once: true, speed });
    const clip = act.getClip();
    const grip = (clip.userData.grip ?? clip.duration * 0.25) / speed;
    const impact = (clip.userData.impact ?? clip.duration * 0.7) / speed;
    if (!this.silent) sfx('charge');
    await this.clock.wait(grip);
    const v = this.pieces.get(victimSq);
    const color = W.piece.userData.color === 'black' ? ICE : FIRE;
    if (v) {
      const glow = this.light(color, 3, 1.8);
      const base = v.position.clone();
      const up = 1.1;
      let last = 0;
      if (!this.silent) sfx('transform');
      await this.clock.tween(Math.max(0.3, impact - grip - 0.16), (t, raw) => {
        v.position.set(base.x + Math.sin(raw * 60) * 0.02 * raw, base.y + up * t, base.z + Math.cos(raw * 47) * 0.02 * raw);
        v.rotation.z = Math.sin(raw * 9) * 0.06 * raw;
        glow.set(10, v.position.clone().setY(v.position.y + 0.6));
        if (raw - last > 0.08) {
          last = raw;
          burst(this.scene, this.clock, { origin: v.position.clone().setY(v.position.y + 0.3), color, count: 12, speed: 0.6, up: 0.4, life: 0.5, size: 0.11 });
        }
      }, ease.out);
      if (!this.silent) sfx('whoosh');
      const top = v.position.clone();
      await this.clock.tween(0.16, (t) => { v.position.lerpVectors(top, base, t); }, ease.in);
      glow.free();
    } else {
      await this.clock.wait(Math.max(0.3, impact - grip));
    }
    this.explode(victimSq, dir);
    await this.clock.wait(Math.max(0.15, clip.duration / speed - impact - 0.2));
  }

  // Bola de fuego desde la mano del alfil hasta la víctima.
  async fireball(W, b, dir, victimSq) {
    const hand = W.model.getObjectByName('mixamorigRightHand');
    const a = new THREE.Vector3();
    if (hand) hand.getWorldPosition(a);
    else a.copy(W.root.position).setY((this.height.bishop ?? 1.5) * 0.7);
    const color = W.piece.userData.color === 'black' ? ICE : FIRE;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffe2b0', toneMapped: false }));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: spriteTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.scale.setScalar(0.9);
    ball.add(halo);
    const bl = this.light(color, 4, 1.8);
    ball.position.copy(a);
    this.scene.add(ball);
    if (!this.silent) sfx('whoosh');
    const target = b.clone().setY(0.45);
    const d = a.distanceTo(target);
    let last = 0;
    await this.clock.tween(Math.min(0.75, 0.25 + d * 0.07), (t, raw) => {
      ball.position.lerpVectors(a, target, t);
      ball.position.y += Math.sin(raw * Math.PI) * Math.min(1.2, d * 0.15);
      bl.set(14, ball.position);
      if (raw - last > 0.06) {
        last = raw;
        burst(this.scene, this.clock, { origin: ball.position.clone(), color, count: 10, speed: 0.4, up: 0.6, life: 0.4, size: 0.12 });
      }
    }, ease.in);
    bl.free();
    this.scene.remove(ball);
    ball.geometry.dispose();
    this.explode(victimSq, dir);
  }

  // ---------- Caballo: salta al galope ----------
  async riderAct(p, to, victimSq) {
    const R = await this.awaken(p);
    const a = R.root.position.clone(), b = squarePos(to);
    // Recorre la «L»: primero el tramo largo y después gira para el corto.
    const dx = b.x - a.x, dz = b.z - a.z;
    const corner = Math.abs(dx) > Math.abs(dz) ? new THREE.Vector3(b.x, 0, a.z) : new THREE.Vector3(a.x, 0, b.z);
    await this.leap(R, corner, 0.75, false);
    await this.leap(R, b, 0.6, true);
    if (victimSq) {
      this.explode(victimSq, b.clone().sub(corner).setY(0).normalize());
    } else {
      burst(this.scene, this.clock, { origin: b.clone().setY(0.05), color: '#6a5248', count: 40, speed: 1.4, up: 0.8, life: 0.6, size: 0.18, additive: false });
      if (!this.silent) { sfx('impact'); buzz(12); }
    }
    // Se encabrita y vuelve a apoyarse.
    const tilt = R.pivot;
    await this.clock.tween(0.2, (t) => { tilt.rotation.x = 0.3 * (1 - t); }, ease.out);
    await this.clock.tween(0.36, (t) => { tilt.rotation.x = -Math.sin(t * Math.PI) * 0.32; });
    tilt.rotation.x = 0;
    await this.turn(R, restYaw(p.userData.color), 0.25);
    await this.petrify(R, to);
  }

  // Un salto al galope del caballo hasta `b`.
  async leap(R, b, up, last) {
    const tilt = R.pivot;
    const a = R.root.position.clone();
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    if (d < 0.02) return;
    await this.turn(R, yawTo(a, b), 0.2);
    await this.clock.tween(0.12, (t) => { tilt.rotation.x = -0.2 * t; R.root.position.y = -0.04 * t; }, ease.out);
    if (!this.silent) sfx('whoosh');
    await this.clock.tween(0.36 + d * 0.08, (t, raw) => {
      R.root.position.x = a.x + (b.x - a.x) * t;
      R.root.position.z = a.z + (b.z - a.z) * t;
      R.root.position.y = Math.sin(raw * Math.PI) * up;
      tilt.rotation.x = -0.2 + raw * 0.5;
      if (this.cinematic) this.focus.lerp(R.root.position, 0.15);
    }, ease.inOut);
    R.root.position.y = 0;
    if (!last) {
      burst(this.scene, this.clock, { origin: b.clone().setY(0.05), color: '#6a5248', count: 18, speed: 0.9, up: 0.5, life: 0.45, size: 0.14, additive: false });
      if (!this.silent) sfx('step');
      await this.clock.tween(0.1, (t) => { tilt.rotation.x = 0.3 * (1 - t); });
    }
  }

  // ---------- Reina y torre: crecen ----------
  async growAct(p, to, victimSq, g) {
    const glow = p.userData.color === 'black' ? ICE : FIRE;
    const a = p.position.clone(), b = squarePos(to);
    burst(this.scene, this.clock, { origin: a.clone().setY(0.3), color: glow, count: 70, speed: 1.6, up: 2.6, life: 0.8, size: 0.14 });
    shockwave(this.scene, this.clock, { origin: a.clone().setY(0.03), color: glow, radius: 1.2, life: 0.45 });
    this.flash(a.clone().setY(1), glow, 25, 0.5);
    if (!this.silent) { sfx('transform'); buzz(15); }
    await this.clock.tween(0.36, (t) => p.scale.setScalar(1 + (g - 1) * t), ease.outBack);
    const glide = async (target, lift) => {
      const s = p.position.clone();
      const d = Math.hypot(target.x - s.x, target.z - s.z);
      if (d < 0.02) return;
      if (!this.silent) sfx('slide');
      await this.clock.tween(Math.min(1.1, 0.3 + d * 0.11), (t, raw) => {
        p.position.x = s.x + (target.x - s.x) * t;
        p.position.z = s.z + (target.z - s.z) * t;
        p.position.y = s.y + (lift - s.y) * raw + Math.sin(raw * Math.PI) * 0.15;
        if (this.cinematic) this.focus.lerp(p.position, 0.12);
      });
    };
    if (victimSq) {
      const v = squarePos(victimSq);
      const dir = v.clone().sub(a).setY(0).normalize();
      await glide(v.clone().addScaledVector(dir, -0.35), 0.9);
      if (!this.silent) sfx('whoosh');
      const s = p.position.clone();
      await this.clock.tween(0.14, (t) => { p.position.lerpVectors(s, v, t); }, ease.in);
      p.position.copy(v);
      this.explode(victimSq, dir);
      await this.clock.tween(0.16, (t) => { const k = Math.sin(t * Math.PI) * 0.1; p.scale.set(g * (1 + k), g * (1 - k), g * (1 + k)); });
      p.scale.setScalar(g);
      if (!b.equals(v)) await glide(b, 0);
    } else {
      await glide(b, 0);
    }
    p.position.copy(b);
    await this.clock.tween(0.3, (t) => p.scale.setScalar(g + (1 - g) * t), ease.inOut);
    p.scale.setScalar(1);
    if (!this.silent) { sfx('place'); buzz(8); }
  }

  // ---------- Transformación ----------
  // La pieza se hunde en fuego y aparece su forma animada en su lugar.
  async awaken(p) {
    const color = p.userData.color;
    const w = this.assets.form(p.userData.type, color);
    const pivot = new THREE.Group();
    w.root.add(pivot);
    pivot.add(w.model);
    const W = { ...w, pivot, current: null, alive: true, piece: p, actions: {}, role: this.role(p) };
    if (this.role(p).warrior) {
      W.mixer = new THREE.AnimationMixer(w.model);
      W.actions = Object.fromEntries(Object.entries(w.clips).map(([k, c]) => [k, W.mixer.clipAction(c)]));
      this.clock.every((dt) => { if (!W.alive) return false; W.mixer.update(dt); });
      this.anim(W, 'Walking', 0);
    }
    w.root.position.copy(p.position);
    w.root.rotation.y = p.rotation.y;
    w.root.scale.setScalar(0.01);
    this.group.add(w.root);
    const glow = color === 'black' ? ICE : FIRE;
    const base = p.position.clone();
    burst(this.scene, this.clock, { origin: base.clone().setY(0.2), color: glow, count: 90, speed: 1.5, up: 3.6, life: 0.85, size: 0.15 });
    burst(this.scene, this.clock, { origin: base.clone().setY(0.6), color: '#ffd090', count: 40, speed: 2.2, up: 1.5, life: 0.5, size: 0.08 });
    shockwave(this.scene, this.clock, { origin: base.clone().setY(0.03), color: glow, radius: 1.1, life: 0.45 });
    this.flash(base.clone().setY(1), glow, 30, 0.55);
    if (!this.silent) { sfx('transform'); buzz(15); }
    await this.clock.tween(0.36, (t) => {
      p.scale.set(1 - t * 0.6, Math.max(0.01, 1 - t), 1 - t * 0.6);
      w.root.scale.setScalar(Math.max(0.01, ease.outBack(t)));
    });
    this.group.remove(p);
    p.scale.setScalar(1);
    return W;
  }

  // La forma animada vuelve a ser la pieza con peana en su casilla.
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
    W.mixer?.stopAllAction();
    this.group.remove(W.root);
    if (!this.silent) { sfx('place'); buzz(10); }
  }

  anim(W, name, fade = 0.18, { once = false, speed = 1 } = {}) {
    const next = W.actions[name];
    if (!next) return next;
    if (W.current === next) { next.setEffectiveTimeScale(speed); return next; }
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
    await this.clock.tween(d * Math.min(1.6, 0.5 + Math.abs(y1 - y0) / 2), (t) => { W.root.rotation.y = y0 + (y1 - y0) * t; });
  }

  // Cada guerrero anda a su manera: el rey y el peón nunca corren y pisan fuerte, la reina
  // avanza con su paso propio dejando brasas y el alfil corre en las diagonales largas.
  async walk(W, target, run = false) {
    const a = W.root.position.clone();
    const d = Math.hypot(target.x - a.x, target.z - a.z);
    if (d < 0.02) return;
    const role = W.role ?? {};
    run = run && !!W.actions.Running;
    const rate = run ? 1 : role.walkRate ?? 1;
    const act = this.anim(W, run ? 'Running' : 'Walking', 0.18, { speed: rate });
    // Gira primero si tiene que darse media vuelta; si no, gira mientras arranca.
    const yaw = yawTo(a, target);
    const turning = Math.abs(shortAngle(W.root.rotation.y, yaw) - W.root.rotation.y);
    if (turning > 1.2) {
      act?.setEffectiveTimeScale(rate * 0.6);
      await this.turn(W, yaw);
    } else this.turn(W, yaw, 0.18);
    const k = (this.height[W.type] ?? 1.5) / 1.5;
    const vmax = (W.clips[run ? 'Running' : 'Walking']?.userData?.speed ?? (run ? 2.6 : 1.15) * k) * rate;
    const stride = (run ? 0.55 : 0.42) * k * (role.walkRate ? 1.3 : 1);
    const color = W.piece.userData.color === 'black' ? ICE : FIRE;
    // Perfil de velocidad trapezoidal: arranca y frena suave, y el ritmo de las piernas
    // sigue a la velocidad real para que los pies no patinen.
    const ta = Math.min(0.28, d / vmax / 2);
    const T = d / vmax + ta;
    const acc = vmax / ta;
    const dir = new THREE.Vector3(target.x - a.x, 0, target.z - a.z).normalize();
    let stepT = 0;
    await this.clock.tween(T, (_, raw) => {
      const t = raw * T;
      let s, v;
      if (t < ta) { s = 0.5 * acc * t * t; v = acc * t; }
      else if (t > T - ta) { const u = T - t; s = d - 0.5 * acc * u * u; v = acc * u; }
      else { s = vmax * (ta / 2) + vmax * (t - ta); v = vmax; }
      s = Math.min(d, Math.max(0, s));
      W.root.position.set(a.x + dir.x * s, a.y + (target.y - a.y) * (s / d), a.z + dir.z * s);
      act?.setEffectiveTimeScale(rate * Math.max(0.35, v / vmax));
      if (this.cinematic) this.focus.lerp(W.root.position, 0.2);
      const n = Math.floor(s / stride);
      if (n > stepT) {
        stepT = n;
        if (!this.silent) sfx('step');
        if (role.heavy) {
          this.shake = Math.max(this.shake, 0.035);
          burst(this.scene, this.clock, { origin: W.root.position.clone().setY(0.05), color: '#5a463e', count: 10, speed: 0.6, up: 0.3, life: 0.5, size: 0.14, additive: false });
        }
        if (role.trail) burst(this.scene, this.clock, { origin: W.root.position.clone().setY(0.08), color, count: 14, speed: 0.35, up: 0.9, life: 0.7, size: 0.1 });
      }
    }, ease.linear);
    W.root.position.copy(target);
    act?.setEffectiveTimeScale(rate);
  }


  // Coronación: el peón sube en una columna de luz (Luz) o de humo negro (Sombra) y de ella
  // baja la pieza elegida.
  async promote(sq, type) {
    const old = this.pieces.get(sq);
    const color = old.userData.color;
    const np = this.makePiece(type, color, sq);
    const base = squarePos(sq);
    np.position.copy(base);
    np.scale.setScalar(0.001);
    this.group.add(np);
    this.pieces.set(sq, np);
    if (this.animated === false) {
      this.group.remove(old);
      this.flash(base.clone().setY(1), color === 'black' ? SOMBRA : LUZ, 30, 0.5);
      await this.clock.tween(0.3, (t) => np.scale.setScalar(Math.max(0.001, t)), ease.outBack);
      return;
    }
    const dark = color === 'black';
    const tint = dark ? SOMBRA : LUZ;
    if (this.cinematic) {
      // Plano bajo y algo girado: se ve la columna entera, de la casilla hacia arriba.
      const d = this.camDir ?? new THREE.Vector3(0, 0, 1);
      this.orbit = Math.atan2(d.x, d.z) + 0.55;
      this.pitch = 1.18;
      this.focus.copy(base).setY(1.3);
      this.span = { w: 3, h: 4.2 };
    }
    if (!this.silent) { sfx('transform'); buzz(15); }
    column(this.scene, this.clock, { origin: base, color: dark ? '#25764d' : '#d8ecff', height: 7, radius: 0.42, life: 2.3 });
    shockwave(this.scene, this.clock, { origin: base.clone().setY(0.03), color: tint, radius: 1.2, life: 0.5 });
    stream(this.scene, this.clock, {
      life: 1.9, every: 0.045,
      emit: dark
        ? () => smoke(this.scene, this.clock, { origin: base.clone().setY(0.1), color: Math.random() < 0.7 ? '#07080a' : '#143024', count: 5, size: 0.5, up: 3, life: 1.4, speed: 0.22, spread: 0.26 })
        : () => burst(this.scene, this.clock, { origin: base.clone().setY(0.1), color: Math.random() < 0.5 ? '#ffffff' : tint, count: 5, speed: 0.25, up: 4.2, gravity: 0, life: 0.95, size: 0.1, spread: 0.32 }),
    });
    const glow = this.light(tint, 5, 1.6);
    const top = base.clone().setY(1.7);
    const y0 = old.position.y, r0 = old.rotation.y;
    // El peón sube girando y se disuelve en lo alto.
    await this.clock.tween(0.85, (t) => {
      old.position.y = y0 + 1.7 * t;
      old.rotation.y = r0 + t * 5;
      old.scale.setScalar(Math.max(0.001, 1 - t * 0.85));
      glow.set(16 * Math.min(1, t * 3), top);
    }, ease.in);
    this.group.remove(old);
    old.position.y = y0; old.rotation.y = r0; old.scale.setScalar(1);
    this.flash(top, tint, 45, 0.5);
    burst(this.scene, this.clock, { origin: top, color: dark ? '#7dffb6' : '#ffffff', count: 60, speed: 2.2, up: 0.6, life: 0.7, size: 0.11, additive: true });
    if (!this.silent) sfx('morph');
    // La pieza nueva baja por la columna.
    const ry = np.rotation.y;
    await this.clock.tween(0.75, (t) => {
      np.position.y = base.y + 1.7 * (1 - t);
      np.rotation.y = ry - (1 - t) * 4;
      np.scale.setScalar(Math.max(0.001, ease.outBack(Math.min(1, t * 1.5))));
      glow.set(16 * (1 - t * 0.6), np.position.clone().setY(np.position.y + 0.9));
    }, ease.out);
    np.position.copy(base);
    np.rotation.y = ry;
    np.scale.setScalar(1);
    shockwave(this.scene, this.clock, { origin: base.clone().setY(0.03), color: tint, radius: 1, life: 0.45 });
    if (!this.silent) { sfx('place'); buzz(10); }
    await this.clock.tween(0.35, (t) => glow.set(6 * (1 - t), top));
    glow.free();
    if (this.cinematic) { this.endCam(); this.focus.set(0, 0, 0); this.zoom = 1; }
  }

  // Enroque: el rey anda dos casillas y la torre se desliza a su lado, a la vez, en un plano
  // que encuadra a los dos.
  async castle(kf, kt, rf, rt) {
    if (this.animated === false) { await Promise.all([this.move(kf, kt), this.move(rf, rt)]); return; }
    const K = this.pieces.get(kf), R = this.pieces.get(rf);
    this.pieces.delete(kf); this.pieces.delete(rf);
    this.pieces.set(kt, K); this.pieces.set(rt, R);
    await Promise.all([this.home(K, kf), this.home(R, rf)]);
    const cine = this.cinematic;
    if (cine) {
      this.focus.copy(squarePos(kf)).lerp(squarePos(rf), 0.5).setY(0.6);
      this.zoom = 0.7;
    }
    this.cinematic = false; // cada pieza no mueve la cámara por su cuenta
    try {
      await Promise.all([this.act(K, kt, null), this.clock.wait(0.2).then(() => this.act(R, rt, null))]);
    } finally {
      this.cinematic = cine;
      if (cine) { this.focus.set(0, 0, 0); this.zoom = 1; }
    }
  }

  // El rey amenazado brilla en rojo (cada material se clona un momento: el color es solo suyo).
  async redPulse(K, T = 1.3) {
    const p = K.position.clone();
    const red = new THREE.Color('#ff2a1a');
    const swaps = [];
    K.traverse((o) => {
      if (!o.isMesh || !o.material?.emissive) return;
      const m = o.material.clone();
      swaps.push([o, o.material, m]);
      o.material = m;
    });
    const glow = this.light('#ff3322', 4, 1.6);
    shockwave(this.scene, this.clock, { origin: p.clone().setY(0.03), color: '#ff4030', radius: 1, life: 0.55 });
    burst(this.scene, this.clock, { origin: p.clone().setY(0.4), color: '#ff5040', count: 30, speed: 0.6, up: 1.6, life: 0.8, size: 0.09, spread: 0.25 });
    try {
      await this.clock.tween(T, (_, raw) => {
        const k = Math.sin(raw * Math.PI) * (0.75 + 0.25 * Math.sin(raw * Math.PI * 6));
        for (const [, , m] of swaps) { m.emissive.copy(red); m.emissiveIntensity = 1.4 * k; }
        glow.set(14 * k, p.clone().setY(1));
      }, ease.linear);
    } finally {
      for (const [o, m0, m] of swaps) { o.material = m0; m.dispose(); }
      glow.free();
    }
  }

  // Jaque: el rey amenazado brilla en rojo y la cámara se acerca un poco.
  async checkFx(sq) {
    const K = this.pieces.get(sq);
    if (!K) return;
    if (this.cinematic) { this.focus.lerp(K.position.clone().setY(0.6), 0.75); this.zoom = 0.68; }
    await this.redPulse(K, 1.4);
    if (this.cinematic) { this.focus.set(0, 0, 0); this.zoom = 1; }
  }

  // Jaque mate: el rey derrotado muere a cámara lenta, queda tumbado y la cámara da una vuelta
  // lenta alrededor del tablero.
  async mateFx(sq) {
    const K = this.pieces.get(sq);
    if (!K) return;
    const p = K.position.clone();
    const pace = this.timeScale ?? 1;
    const cine = this.cinematic;
    const out = p.clone().setY(0);
    const dir = out.lengthSq() > 0.01 ? out.normalize() : new THREE.Vector3(0, 0, 1);
    if (cine) {
      // Plano bajo y cerrado sobre el rey, de lado.
      const side = new THREE.Vector3(-dir.z, 0, dir.x);
      const cur = this.camDir ?? new THREE.Vector3(0, 0, 1);
      if (side.dot(cur) < 0) side.negate();
      this.orbit = Math.atan2(side.x - dir.x * 0.4, side.z - dir.z * 0.4);
      this.pitch = 1.12;
      this.focus.copy(p).setY(0.9);
      this.span = { w: 3.2, h: 3.4 };
    }
    if (!this.silent) sfx('check');
    await this.redPulse(K, 1);
    this.timeScale = pace * 0.4;
    this.pieces.delete(sq);
    if (this.assets.cast?.ready(K)) await this.assets.cast.kill(this, K, dir);
    else {
      this.flash(p.clone().setY(1), '#ff3322', 40, 0.8);
      burst(this.scene, this.clock, { origin: p.clone().setY(0.6), color: '#ff6040', count: 70, speed: 1.5, up: 1.2, life: 1, size: 0.11 });
      await this.clock.wait(0.6);
      this.group.remove(K);
    }
    this.timeScale = pace;
    // La figurita del rey vuelve, tumbada en su casilla.
    K.position.copy(p);
    K.rotation.set(0, restYaw(K.userData.color), 0);
    K.scale.setScalar(1);
    this.group.add(K);
    this.pieces.set(sq, K);
    const fall = new THREE.Vector3(dir.z, 0, -dir.x); // eje de caída: el rey cae hacia fuera
    const q0 = K.quaternion.clone();
    const q1 = new THREE.Quaternion().setFromAxisAngle(fall, Math.PI / 2).multiply(q0);
    K.quaternion.copy(q1);
    K.updateMatrixWorld(true);
    const lift = -new THREE.Box3().setFromObject(K).min.y + p.y;
    K.quaternion.copy(q0);
    if (cine) { this.span = null; this.orbit = null; this.pitch = null; this.focus.set(0, 0, 0); this.zoom = 0.9; }
    await this.clock.tween(0.55, (t) => {
      K.quaternion.slerpQuaternions(q0, q1, t);
      K.position.y = p.y + lift * t;
    }, ease.in);
    if (!this.silent) { sfx('place'); buzz(20); }
    this.shake = Math.max(this.shake ?? 0, 0.06);
    if (!cine) return;
    // Vuelta lenta alrededor del tablero.
    const a0 = Math.atan2((this.camDir ?? new THREE.Vector3(0, 0, 1)).x, (this.camDir ?? new THREE.Vector3(0, 0, 1)).z);
    this.pitch = 0.95;
    this.zoom = 1.02;
    const T = 4.6 / pace;
    await this.clock.tween(T, (t) => { this.orbit = a0 + t * Math.PI * 2; }, ease.inOut);
    this.endCam();
    this.focus.set(0, 0, 0);
    this.zoom = 1;
  }

  // Partida simulada para la colección: todas las piezas se transforman, se mueven y capturan.
  async play() {
    const c = this.clock;
    while (c.alive) {
      const chess = new Chess();
      this.setup();
      await c.wait(0.8);
      for (const san of DEMO) {
        if (!c.alive) return;
        const m = chess.move(san);
        if (m.flags.includes('k') || m.flags.includes('q')) {
          const r = m.color === 'w' ? '1' : '8';
          const [rf, rt] = m.flags.includes('k') ? ['h' + r, 'f' + r] : ['a' + r, 'd' + r];
          await this.castle(m.from, m.to, rf, rt);
        } else if (m.captured) {
          await this.capture(m.from, m.to, m.flags.includes('e') ? m.to[0] + m.from[1] : m.to);
        } else {
          await this.move(m.from, m.to);
        }
        await c.wait(m.captured ? 0.4 : 0.2);
      }
      await c.wait(1.8);
    }
  }
}

// Partida de muestra: todas las piezas capturan al menos una vez y hay enroque.
const DEMO = 'e4 d5 exd5 Qxd5 Nc3 Qa5 Bc4 Nf6 Nf3 Bg4 h3 Bxf3 Qxf3 e6 Bxe6 fxe6 Qxb7 Nbd7 Qxa8+ Ke7 Qxf8+ Kxf8 d4 Qxc3+ bxc3 g6 Bg5 Kg7 Bxf6+ Nxf6 Rb1 Ne4 Rb7 Nxc3 Rxc7+ Kh6 Rxa7 Rf8 O-O Rxf2 Rxf2 Ne2+ Kh2 Nxd4'.split(' ');
