// Personajes con esqueleto: carga, reconocimiento de huesos y animación por capas.
//
// Los modelos vienen con un esqueleto automático sin nombres (Bone_000…) y sin animaciones.
// Aquí se reconoce qué hueso es cada parte (cadera, columna, brazos, piernas…) a partir de la
// jerarquía y de su posición, y las animaciones se componen en código: cada «capa» pide giros
// en el espacio del personaje (X = su izquierda, Y = arriba, Z = hacia delante) y se suman.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();

// ---------- Reconocimiento del esqueleto ----------
function bonesOf(root) {
  const list = [];
  root.traverse((o) => { if (o.isBone) list.push(o); });
  return list;
}

// Posición de cada hueso en el espacio del modelo, normalizada a la altura (0 = pies, 1 = cabeza).
function measure(root, bones) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const box = new THREE.Box3().setFromObject(root);
  const h = box.max.y - box.min.y || 1;
  const pos = new Map();
  for (const b of bones) {
    _m.multiplyMatrices(inv, b.matrixWorld);
    const p = new THREE.Vector3().setFromMatrixPosition(_m);
    pos.set(b, new THREE.Vector3(p.x / h, (p.y - box.min.y) / h, p.z / h));
  }
  return { pos, box, h };
}

const boneKids = (b) => b.children.filter((c) => c.isBone);
// Sigue una cadena de un solo hijo; se para en el primer hueso que se ramifica (incluido).
function chain(b, max = 8) {
  const out = [b];
  let cur = b;
  while (out.length < max) {
    const k = boneKids(cur);
    if (k.length !== 1) break;
    cur = k[0];
    out.push(cur);
  }
  return out;
}
const descendants = (b) => { let n = 0; b.traverse((o) => { if (o.isBone) n++; }); return n; };

// Humanoide: cadera con tres ramas (columna arriba y dos piernas), pecho con tres ramas
// (cuello en el centro y un brazo a cada lado).
export function humanoid(root) {
  const bones = bonesOf(root);
  const { pos } = measure(root, bones);
  const tops = bones.filter((b) => !b.parent?.isBone).sort((a, b) => descendants(b) - descendants(a));
  // Algunos esqueletos traen un hueso raíz con un solo hijo encima de la cadera de verdad.
  let hips = tops[0];
  while (boneKids(hips).length === 1) hips = boneKids(hips)[0];
  const P = (b) => pos.get(b);
  const hk = boneKids(hips);
  const spine0 = hk.reduce((a, b) => (P(b).y > P(a).y ? b : a));
  const legs = hk.filter((b) => b !== spine0).sort((a, b) => P(b).x - P(a).x);
  const spine = chain(spine0, 10);
  const chest = spine[spine.length - 1];
  const ck = boneKids(chest);
  const neck0 = ck.reduce((a, b) => (Math.abs(P(b).x - P(chest).x) < Math.abs(P(a).x - P(chest).x) ? b : a));
  const arms = ck.filter((b) => b !== neck0).sort((a, b) => P(b).x - P(a).x);
  const neck = chain(neck0, 4);
  const arm = (b) => { const c = chain(b, 5); return { clav: c[0], upper: c[1], fore: c[2], hand: c[3] ?? c[c.length - 1] }; };
  const leg = (b) => { const c = chain(b, 5); return { thigh: c[0], shin: c[1], foot: c[2], toe: c[3] }; };
  return {
    kind: 'humanoid',
    hips,
    spine: spine.slice(0, -1),
    chest,
    neck: neck[0],
    head: neck[1] ?? neck[0],
    L: { ...arm(arms[0]), ...leg(legs[0]) },
    R: { ...arm(arms[arms.length - 1]), ...leg(legs[legs.length - 1]) },
  };
}

// Serpiente: la cadena más larga desde la raíz es el cuerpo; se ordena de la cabeza a la cola
// según qué extremo está más alto (la cabeza suele estar erguida).
export function serpent(root) {
  const bones = bonesOf(root);
  const { pos } = measure(root, bones);
  const hips = bones.filter((b) => !b.parent?.isBone).sort((a, b) => descendants(b) - descendants(a))[0];
  const longest = (b) => {
    let best = [b];
    for (const k of boneKids(b)) { const c = [b, ...longest(k)]; if (c.length > best.length) best = c; }
    return best;
  };
  const branches = boneKids(hips).map(longest).sort((a, b) => b.length - a.length);
  const a = branches[0] ?? [], c = branches[1] ?? [];
  const tipY = (br) => (br.length ? pos.get(br[br.length - 1]).y : -1);
  const [toHead, toTail] = tipY(a) >= tipY(c) ? [a, c] : [c, a];
  return { kind: 'serpent', hips, head: toHead, tail: toTail };
}

// ---------- Plantilla y actores ----------
// Prepara un modelo con esqueleto para clonarlo luego: altura, centrado y materiales.
// bones: mapa de papeles → nombres de hueso (texto o lista), para criaturas que no son personas.
// yaw: gira el modelo para que mire a +Z (algunos vienen de lado).
function named(root, spec) {
  const by = new Map();
  root.traverse((o) => { if (o.isBone) by.set(o.name, o); });
  const pick = (v) => (typeof v === 'string' ? by.get(v) ?? null : Array.isArray(v) ? v.map(pick).filter(Boolean) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pick(x)])) : v);
  return { kind: 'named', ...pick(spec) };
}

export function template(gltf, { height, kind = 'humanoid', bones = null, yaw = 0 }) {
  let model = gltf.scene;
  if (yaw) {
    const wrap = new THREE.Group();
    model.rotation.y = yaw;
    wrap.add(model);
    model = wrap;
  }
  model.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false; // la caja de un modelo con huesos no sigue a la animación
    }
  });
  const rig = bones ? named(model, bones) : kind === 'serpent' ? serpent(model) : kind === 'humanoid' ? humanoid(model) : { kind };
  const { box } = measure(model, bonesOf(model));
  const s = height / (box.max.y - box.min.y);
  const c = box.getCenter(new THREE.Vector3());
  return { model, rig, scale: s, offset: new THREE.Vector3(-c.x * s, -box.min.y * s, -c.z * s), height };
}

// Un personaje vivo en el tablero. root se coloca y gira; las capas mueven los huesos.
export class Actor {
  constructor(tpl) {
    this.model = cloneSkinned(tpl.model);
    this.inner = new THREE.Group();
    this.inner.scale.setScalar(tpl.scale);
    this.inner.position.copy(tpl.offset);
    this.inner.add(this.model);
    this.root = new THREE.Group();
    this.root.add(this.inner);
    this.height = tpl.height;
    // Cada actor con sus propios materiales para poder encenderlo o desvanecerlo.
    this.materials = [];
    this.model.traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      this.materials.push(o.material);
    });
    // Los huesos del clon con el mismo papel que en la plantilla.
    const map = new Map();
    const a = bonesOf(tpl.model), b = bonesOf(this.model);
    a.forEach((bone, i) => map.set(bone, b[i]));
    const remap = (v) => (v?.isBone ? map.get(v) : Array.isArray(v) ? v.map(remap) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, remap(x)])) : v);
    this.rig = remap(tpl.rig);
    // Giro de reposo de cada hueso en el espacio del modelo, para traducir giros del personaje.
    this.model.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.model.matrixWorld).invert();
    this.bind = new Map();
    for (const bone of b) {
      const parent = bone.parent;
      _m.multiplyMatrices(inv, parent.matrixWorld);
      const pq = new THREE.Quaternion();
      _m.decompose(_v, pq, new THREE.Vector3());
      const ps = new THREE.Vector3().setFromMatrixScale(_m);
      this.bind.set(bone, { q: bone.quaternion.clone(), p: bone.position.clone(), pq, pqi: pq.clone().invert(), ps: ps.x || 1 });
    }
    this.rot = new Map(); // hueso → vector de giro (eje·ángulo) en el espacio del personaje
    this.lift = new THREE.Vector3(); // desplazamiento de la cadera en el espacio del personaje (en alturas)
    this.layers = new Set();
    this.time = 0;
    this.stride = 0; // pasos dados (lo avanza el desplazamiento)
  }

  // Añade un giro (vector eje·ángulo, en radianes) a un hueso durante este fotograma.
  turn(bone, x = 0, y = 0, z = 0, w = 1) {
    if (!bone) return;
    let r = this.rot.get(bone);
    if (!r) this.rot.set(bone, (r = new THREE.Vector3()));
    r.x += x * w; r.y += y * w; r.z += z * w;
  }

  // Capa de animación: fn(actor, tiempo, peso). Devuelve un objeto para fundirla o quitarla.
  layer(fn, { weight = 1, fade = 0.2 } = {}) {
    const L = { fn, w: fade > 0 ? 0 : weight, target: weight, fade, t: 0 };
    this.layers.add(L);
    return {
      set: (w, f = L.fade) => { L.target = w; L.fade = f; if (f <= 0) L.w = w; },
      stop: (f = L.fade) => { L.target = 0; L.fade = f; L.kill = true; if (f <= 0) this.layers.delete(L); },
      get t() { return L.t; },
    };
  }

  update(dt) {
    this.time += dt;
    for (const [, r] of this.rot) r.set(0, 0, 0);
    this.lift.set(0, 0, 0);
    for (const L of [...this.layers]) {
      L.t += dt;
      if (L.w !== L.target) {
        const k = L.fade > 0 ? dt / L.fade : 1;
        L.w = L.w < L.target ? Math.min(L.target, L.w + k) : Math.max(L.target, L.w - k);
      }
      if (L.kill && L.w <= 0) { this.layers.delete(L); continue; }
      if (L.w > 0) L.fn(this, L.t, L.w);
    }
    // Giro pedido en el espacio del personaje → giro local del hueso:
    // local = padre⁻¹ · giro · padre · reposo (todo en el reposo, así los ejes siguen al padre).
    for (const [bone, r] of this.rot) {
      const B = this.bind.get(bone);
      const a = r.length();
      if (a < 1e-5) { bone.quaternion.copy(B.q); continue; }
      _q.setFromAxisAngle(_v.copy(r).divideScalar(a), a);
      bone.quaternion.copy(B.pqi).multiply(_q).multiply(B.pq).multiply(B.q);
    }
    const hips = this.rig.hips;
    if (hips) {
      const B = this.bind.get(hips);
      _v.copy(this.lift).multiplyScalar(this.height / this.inner.scale.x).applyQuaternion(B.pqi).divideScalar(B.ps);
      hips.position.copy(B.p).add(_v);
    }
  }

  // Posición en el mundo de un hueso (p. ej. la mano de la varita).
  where(bone, out = new THREE.Vector3()) {
    if (!bone) return this.root.getWorldPosition(out).setY(this.height * 0.6);
    bone.updateWorldMatrix(true, false);
    return out.setFromMatrixPosition(bone.matrixWorld);
  }

  // Brillo y transparencia de todo el cuerpo (para transformarse y morir).
  glow(color, k) {
    for (const m of this.materials) { m.emissive.set(color); m.emissiveIntensity = k; }
  }
  tint(color, k) {
    this.baseColors ??= this.materials.map((m) => m.color.clone());
    const c = new THREE.Color(color);
    this.materials.forEach((m, i) => m.color.copy(this.baseColors[i]).lerp(c, k));
  }
  fade(alpha) {
    for (const m of this.materials) {
      m.transparent = alpha < 1;
      m.opacity = alpha;
      m.depthWrite = alpha > 0.6;
    }
  }
  dispose() {
    for (const m of this.materials) m.dispose();
    // Cada clon trae esqueletos propios con su textura de huesos: se liberan con él.
    this.model.traverse((o) => { if (o.isSkinnedMesh) o.skeleton.dispose(); });
  }
}
