import * as THREE from 'three';
import { START, squarePos, pieceGeometry, pieceVoxels, HEIGHT } from './pieces.js';
import { duel } from './duel.js';
import { ease, burst, shatter, volumePoints } from './fx.js';
import { sfx, buzz } from './audio.js';

// Los caballos miran al rival, girados para que se lea su perfil desde la cámara.
const knightYaw = (type, color) => (type !== 'knight' ? 0 : color === 'white' ? Math.PI / 2 + 0.75 : -Math.PI / 2 + 0.75);

// Coloca y anima las piezas para un estilo dado. Todo lo visual lo decide el estilo.
export class Board {
  constructor(scene, clock, style, kit, camera) {
    Object.assign(this, { scene, clock, style, kit, camera });
    this.pieces = new Map();
    this.focus = new THREE.Vector3();
    this.zoom = 1;
    this.shake = 0;
    this.silent = false; // sin sonido ni vibración (vista previa de la tienda)
    this.cinematic = false; // la cámara sigue los duelos (solo en la vista previa)
  }

  restYaw(type, color) {
    return knightYaw(type, color);
  }

  makePiece(type, color) {
    const g = new THREE.Group();
    const mat = this.kit.pieceMat[color];
    let inner;
    if (this.style.mode === 'voxel') {
      const v = 0.075;
      const vox = pieceVoxels(type, v);
      inner = new THREE.InstancedMesh(new THREE.BoxGeometry(v, v, v), mat, vox.length);
      const m = new THREE.Matrix4();
      const c = new THREE.Color();
      vox.forEach(([x, y, z], i) => {
        m.makeTranslation(x, y, z);
        inner.setMatrixAt(i, m);
        const shade = 0.86 + Math.random() * 0.14 + y * 0.05;
        inner.setColorAt(i, c.setScalar(shade));
      });
      inner.userData.voxels = vox;
    } else {
      inner = new THREE.Mesh(pieceGeometry(type, this.style.mode), mat);
    }
    inner.castShadow = true;
    inner.receiveShadow = true;
    g.add(inner);
    this.kit.decoratePiece?.(g, inner, color, type);
    g.rotation.y = knightYaw(type, color);
    g.userData = { type, color, inner };
    return g;
  }

  setup(list = START) {
    for (const p of this.pieces.values()) this.scene.remove(p);
    this.pieces.clear();
    for (const [sq, type, color] of list) {
      const p = this.makePiece(type, color);
      p.position.copy(squarePos(sq));
      this.scene.add(p);
      this.pieces.set(sq, p);
    }
  }

  // Posición a partir de un FEN (la parte de las piezas).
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

  squareOf(group) {
    for (const [sq, p] of this.pieces) if (p === group) return sq;
    return null;
  }

  // Coronación: el peón se convierte en la pieza elegida con un destello.
  async promote(sq, type) {
    const old = this.pieces.get(sq);
    const color = old.userData.color;
    const np = this.makePiece(type, color);
    np.position.copy(squarePos(sq));
    np.scale.setScalar(0.001);
    this.scene.add(np);
    this.kit.flash?.(np.position.clone().setY(1), color, 1.2);
    burst(this.scene, this.clock, { origin: np.position.clone().setY(0.7), color: this.kit.spark[color], count: 90, speed: 2.5, up: 2.5, life: 1, size: this.kit.sparkSize, square: this.style.mode === 'voxel' });
    await Promise.all([
      this.clock.tween(0.25, (t) => old.scale.setScalar(Math.max(0.001, 1 - t)), ease.in),
      this.clock.tween(0.5, (t) => np.scale.setScalar(Math.max(0.001, t)), ease.outBack),
    ]);
    this.scene.remove(old);
    this.pieces.set(sq, np);
  }

  // Captura sin duelo: la pieza rival estalla y la otra ocupa su sitio.
  async quickCapture(from, to, victimSq) {
    const tgt = this.pieces.get(victimSq);
    const frag = this.kit.fragment[tgt.userData.color];
    const b = squarePos(victimSq);
    const att = this.pieces.get(from);
    const dir = b.clone().sub(squarePos(from)).setY(0).normalize();
    this.scene.remove(tgt);
    this.pieces.delete(victimSq);
    shatter(this.scene, this.clock, { geometry: frag.geometry, material: frag.material, points: this.fragmentPoints(tgt, b), origin: b, push: dir, scale: frag.scale ?? 1 });
    burst(this.scene, this.clock, { origin: b.clone().setY(0.6), color: this.kit.impact[att.userData.color], count: 80, speed: 4, up: 2, life: 0.8, size: this.kit.sparkSize, square: this.style.mode === 'voxel' });
    this.shake = 0.1;
    if (!this.silent) { sfx('impact'); sfx('shatter'); buzz(30); }
    await this.move(from, to);
  }

  fragmentPoints(tgt, b) {
    const inner = tgt.userData.inner;
    if (inner.userData.voxels) {
      tgt.updateMatrixWorld(true);
      return inner.userData.voxels.map(([x, y, z]) => new THREE.Vector3(x, y, z).applyMatrix4(tgt.matrixWorld));
    }
    return volumePoints(b, HEIGHT[tgt.userData.type], 0.3, this.kit.fragment[tgt.userData.color].count ?? 70);
  }

  // Movimiento simple. Parte de donde esté la pieza (puede venir arrastrada).
  async move(from, to) {
    const p = this.pieces.get(from);
    const a = p.position.clone(), b = squarePos(to);
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    this.pieces.delete(from);
    this.pieces.set(to, p);
    const hop = d > 0.4 ? Math.min(0.3, 0.12 + d * 0.04) : 0;
    if (!this.silent && d > 0.4) sfx('slide');
    await this.clock.tween(d > 0.4 ? Math.min(0.4, 0.16 + d * 0.045) : 0.1, (t) => {
      p.position.x = a.x + (b.x - a.x) * t;
      p.position.z = a.z + (b.z - a.z) * t;
      p.position.y = a.y * (1 - t) + Math.sin(t * Math.PI) * hop;
    });
    if (!this.silent) { sfx('place'); buzz(8); }
  }

  capture(from, to, victimSq = to) {
    return duel(this, from, to, victimSq);
  }

  // Partida de demostración para la tienda: enseña a casi todos los guerreros.
  async play() {
    const c = this.clock;
    const seq = [['e2', 'e4'], ['d7', 'd5'], ['e4', 'd5', 1], ['d8', 'd5', 1], ['b1', 'c3'], ['d5', 'd2', 1], ['e1', 'd2', 1], ['e7', 'e5'], ['f1', 'b5'], ['c7', 'c6'], ['b5', 'c6', 1], ['b7', 'c6', 1], ['g1', 'f3'], ['c8', 'g4'], ['f3', 'e5', 1]];
    while (c.alive) {
      this.setup();
      await c.wait(0.8);
      for (const [f, t, x] of seq) {
        await (x ? this.capture(f, t) : this.move(f, t));
        await c.wait(x ? 0.5 : 0.25);
      }
      await c.wait(1.6);
    }
  }
}
