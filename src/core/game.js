import * as THREE from 'three';
import { START, squarePos, pieceGeometry, pieceVoxels, HEIGHT } from './pieces.js';
import { buildWarrior } from './warrior.js';
import { ease, burst, shatter, volumePoints } from './fx.js';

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
    this.shake = 0.12;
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

  async move(from, to) {
    const p = this.pieces.get(from);
    const a = squarePos(from), b = squarePos(to);
    await this.clock.tween(0.55, (t) => {
      p.position.lerpVectors(a, b, t);
      p.position.y = Math.sin(t * Math.PI) * 0.35;
    });
    this.pieces.delete(from);
    this.pieces.set(to, p);
  }

  async capture(from, to, victimSq = to) {
    const { clock, scene, kit, style } = this;
    const att = this.pieces.get(from);
    const tgt = this.pieces.get(victimSq);
    const color = att.userData.color;
    const a = squarePos(from), b = squarePos(victimSq), dest = squarePos(to);
    const dir = b.clone().sub(a).setY(0).normalize();
    const reach = 0.96 * kit.warriorScale;
    const stop = b.clone().addScaledVector(dir, -reach);

    this.focus.copy(a).lerp(b, 0.5);
    this.zoom = 0.78;

    // 1. La pieza se carga de magia.
    kit.onCharge?.(att, color);
    burst(scene, clock, { origin: a.clone().setY(0.4), color: kit.spark[color], count: 40, speed: 1.2, up: 1.5, gravity: 0.5, life: 0.8, size: kit.sparkSize, square: style.mode === 'voxel' });
    await clock.tween(0.55, (t) => { att.position.y = Math.sin(t * Math.PI * 0.5) * 0.22; att.rotation.y += 0.12 * t; });

    // 2. Se transforma en caballero.
    const w = buildWarrior(style.mode, kit.warrior[color]);
    w.root.position.copy(a);
    w.root.rotation.y = Math.atan2(-dir.x, -dir.z);
    w.root.scale.setScalar(0.001);
    scene.add(w.root);
    kit.flash?.(a.clone().setY(1), color, 1);
    burst(scene, clock, { origin: a.clone().setY(0.6), color: kit.spark[color], count: 90, speed: 3.2, up: 2, life: 1, size: kit.sparkSize * 1.2, square: style.mode === 'voxel' });
    const s0 = att.scale.x;
    await Promise.all([
      clock.tween(0.22, (t) => att.scale.setScalar(s0 * (1 - t) + 0.001), ease.in),
      clock.tween(0.55, (t) => w.root.scale.setScalar(Math.max(0.001, t * kit.warriorScale)), ease.outBack),
    ]);
    att.visible = false;

    // 3. Avanza hacia la pieza rival.
    const dist = a.distanceTo(stop);
    if (dist > 0.05) {
      await clock.tween(0.35 + dist * 0.32, (t) => {
        w.root.position.lerpVectors(a, stop, t);
        w.pose.step = t * dist * 4.2;
        w.apply();
      }, ease.inOut);
    }
    w.pose.step = 0; w.apply();

    // 4. Alza la espada…
    await clock.tween(0.38, (t) => { w.pose.arm = 0.35 + (3.5 - 0.35) * t; w.pose.lean = -0.12 * t; w.apply(); }, ease.out);
    await clock.wait(0.08);
    // 5. …y golpe.
    await clock.tween(0.13, (t) => { w.pose.arm = 3.5 + (1.2 - 3.5) * t; w.pose.lean = -0.12 + 0.3 * t; w.apply(); }, ease.in);

    const impact = b.clone().setY(0.6);
    this.shake = 0.28;
    kit.flash?.(impact, color, 1.6);
    tgt.visible = false;
    const tc = tgt.userData.color;
    const frag = kit.fragment[tc];
    const pts = this.fragmentPoints(tgt, b);
    shatter(scene, clock, { geometry: frag.geometry, material: frag.material, points: pts, origin: b, push: dir, scale: frag.scale ?? 1 });
    burst(scene, clock, { origin: impact, color: kit.impact[color], count: 140, speed: 5, up: 3, life: 1.1, size: kit.sparkSize * 1.3, square: style.mode === 'voxel' });
    kit.onImpact?.(impact, color);
    scene.remove(tgt);
    this.pieces.delete(victimSq);

    await clock.tween(0.5, (t) => { w.pose.lean = 0.18 * (1 - t); w.apply(); });
    await clock.tween(0.35, (t) => { w.pose.arm = 1.2 + (0.35 - 1.2) * t; w.apply(); });

    // 6. Ocupa la casilla y vuelve a ser pieza.
    await clock.tween(0.45, (t) => { w.root.position.lerpVectors(stop, dest, t); w.pose.step = t * reach * 4.2; w.apply(); });
    kit.flash?.(dest.clone().setY(1), color, 0.8);
    burst(scene, clock, { origin: dest.clone().setY(0.8), color: kit.spark[color], count: 60, speed: 2, up: 1, life: 0.8, size: kit.sparkSize, square: style.mode === 'voxel' });
    att.position.copy(dest);
    att.rotation.y = knightYaw(att.userData.type, color);
    att.visible = true;
    await Promise.all([
      clock.tween(0.3, (t) => w.root.scale.setScalar(Math.max(0.001, (1 - t) * kit.warriorScale)), ease.in),
      clock.tween(0.45, (t) => att.scale.setScalar(Math.max(0.001, t * s0)), ease.outBack),
    ]);
    scene.remove(w.root);
    w.root.traverse((o) => o.geometry?.dispose());
    this.pieces.delete(from);
    this.pieces.set(to, att);
    this.zoom = 1;
    this.focus.set(0, 0, 0);
  }

  async play() {
    const c = this.clock;
    while (c.alive) {
      this.setup();
      await c.wait(0.9);
      await this.move('e2', 'e4');
      await c.wait(0.35);
      await this.move('d7', 'd5');
      await c.wait(0.5);
      await this.capture('e4', 'd5');
      await c.wait(0.7);
      await this.capture('d8', 'd5');
      await c.wait(0.6);
      await this.move('b1', 'c3');
      await c.wait(0.5);
      await this.capture('d5', 'd2');
      await c.wait(2.2);
    }
  }
}
