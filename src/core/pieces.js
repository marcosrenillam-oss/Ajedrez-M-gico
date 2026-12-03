import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Unidades: una casilla mide 1. Perfiles de torno como pares [radio, altura].
const BASE = [[0, 0], [0.36, 0], [0.37, 0.04], [0.34, 0.07], [0.3, 0.09], [0.31, 0.11], [0.26, 0.13]];

const arc = (cy, rx, ry, a0, a1, n = 10) => {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = THREE.MathUtils.degToRad(a0 + ((a1 - a0) * i) / n);
    out.push([Math.max(0, rx * Math.cos(a)), cy + ry * Math.sin(a)]);
  }
  return out;
};

export const PROFILES = {
  pawn: [...BASE, [0.2, 0.17], [0.14, 0.3], [0.12, 0.4], [0.18, 0.43], [0.18, 0.46], [0.1, 0.48], ...arc(0.6, 0.14, 0.14, -55, 90)],
  rook: [...BASE, [0.24, 0.18], [0.2, 0.3], [0.19, 0.62], [0.26, 0.66], [0.26, 0.76], [0, 0.76]],
  knight: [...BASE, [0.24, 0.18], [0.22, 0.26], [0.18, 0.29], [0, 0.29]],
  bishop: [...BASE, [0.2, 0.17], [0.13, 0.35], [0.11, 0.55], [0.19, 0.58], [0.19, 0.61], [0.11, 0.63], ...arc(0.8, 0.15, 0.2, -60, 90)],
  queen: [...BASE, [0.22, 0.17], [0.14, 0.38], [0.11, 0.7], [0.2, 0.74], [0.2, 0.77], [0.13, 0.8], [0.17, 0.95], [0.21, 1.04], [0.15, 1.04], [0.1, 1.08], [0, 1.1]],
  king: [...BASE, [0.22, 0.17], [0.15, 0.38], [0.12, 0.75], [0.21, 0.79], [0.21, 0.82], [0.14, 0.85], [0.18, 1.0], [0.21, 1.07], [0, 1.1]],
};

export const HEIGHT = { pawn: 0.74, rook: 0.84, knight: 1.0, bishop: 1.08, queen: 1.2, king: 1.38 };

// Silueta de la cabeza del caballo (x = hacia el hocico, y = arriba).
export const HORSE = [
  [-0.22, 0], [0.18, 0], [0.16, 0.12], [0.05, 0.24], [0.13, 0.3], [0.3, 0.33], [0.35, 0.4], [0.31, 0.47],
  [0.14, 0.58], [0.05, 0.66], [0.01, 0.74], [-0.04, 0.65], [-0.15, 0.6], [-0.25, 0.45], [-0.28, 0.25], [-0.25, 0.1],
];
const HORSE_Y = 0.26;
const HORSE_DEPTH = 0.3;

function nonIndexed(g) {
  const n = g.index ? g.toNonIndexed() : g;
  if (!n.attributes.uv) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2));
  return n;
}

function extras(type, faceted) {
  const seg = faceted ? 6 : 20;
  const parts = [];
  if (type === 'rook') {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const b = new THREE.BoxGeometry(0.1, 0.09, 0.08);
      b.rotateY(-a);
      b.translate(Math.cos(a) * 0.21, 0.8, Math.sin(a) * 0.21);
      parts.push(b);
    }
  }
  if (type === 'bishop') parts.push(new THREE.SphereGeometry(0.05, seg, seg).translate(0, 1.03, 0));
  if (type === 'queen') {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      parts.push(new THREE.SphereGeometry(0.035, seg, seg).translate(Math.cos(a) * 0.19, 1.07, Math.sin(a) * 0.19));
    }
    parts.push(new THREE.SphereGeometry(0.06, seg, seg).translate(0, 1.15, 0));
  }
  if (type === 'king') {
    parts.push(new THREE.BoxGeometry(0.06, 0.26, 0.06).translate(0, 1.23, 0));
    parts.push(new THREE.BoxGeometry(0.18, 0.06, 0.06).translate(0, 1.27, 0));
  }
  if (type === 'knight') {
    const s = new THREE.Shape();
    if (faceted) {
      s.moveTo(...HORSE[0]);
      HORSE.slice(1).forEach((p) => s.lineTo(...p));
    } else {
      s.moveTo(...HORSE[0]);
      s.lineTo(...HORSE[1]);
      s.splineThru(HORSE.slice(2).map((p) => new THREE.Vector2(...p)).concat([new THREE.Vector2(...HORSE[0])]));
    }
    const g = new THREE.ExtrudeGeometry(s, {
      depth: HORSE_DEPTH, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.03,
      bevelSegments: faceted ? 1 : 4, curveSegments: faceted ? 2 : 10,
    });
    g.translate(0, HORSE_Y, -HORSE_DEPTH / 2);
    parts.push(g);
    // Ojos y crin: pequeños volúmenes que dan lectura a la silueta.
    parts.push(new THREE.BoxGeometry(0.05, 0.3, HORSE_DEPTH * 0.55).rotateZ(0.5).translate(-0.18, HORSE_Y + 0.5, 0));
  }
  return parts;
}

const cache = new Map();
export function pieceGeometry(type, mode = 'smooth') {
  const key = type + mode;
  if (cache.has(key)) return cache.get(key).clone();
  const faceted = mode === 'faceted';
  const lathe = new THREE.LatheGeometry(PROFILES[type].map(([r, y]) => new THREE.Vector2(r, y)), faceted ? 8 : 48);
  let g = mergeGeometries([lathe, ...extras(type, faceted)].map(nonIndexed));
  // En modo facetado las normales por triángulo dan el aspecto tallado; en liso se conservan las del torno.
  if (faceted) g.computeVertexNormals();
  g.computeBoundingBox();
  cache.set(key, g);
  return g.clone();
}

function radiusAt(profile, y) {
  let r = -1;
  for (let i = 0; i < profile.length - 1; i++) {
    const [r0, y0] = profile[i];
    const [r1, y1] = profile[i + 1];
    const lo = Math.min(y0, y1), hi = Math.max(y0, y1);
    if (y < lo || y > hi) continue;
    r = Math.max(r, hi === lo ? Math.max(r0, r1) : r0 + ((r1 - r0) * (y - y0)) / (y1 - y0));
  }
  return r;
}

function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Centros de vóxel para una pieza, en el mismo marco local que la geometría.
export function pieceVoxels(type, v = 0.075) {
  const out = [];
  const prof = PROFILES[type];
  const maxY = Math.max(...prof.map((p) => p[1]));
  const span = Math.ceil(0.4 / v);
  for (let yi = 0; (yi + 0.5) * v <= maxY + 0.01; yi++) {
    const y = (yi + 0.5) * v;
    const r = radiusAt(prof, y);
    if (r <= 0) continue;
    for (let xi = -span; xi <= span; xi++)
      for (let zi = -span; zi <= span; zi++) {
        const x = (xi) * v, z = (zi) * v;
        if (Math.hypot(x, z) <= r + v * 0.15) out.push([x, y, z]);
      }
  }
  const add = (x, y, z) => out.push([x, y, z]);
  if (type === 'rook') {
    const y = maxY + v * 0.5;
    for (let xi = -span; xi <= span; xi++)
      for (let zi = -span; zi <= span; zi++) {
        const x = xi * v, z = zi * v, d = Math.hypot(x, z);
        const ang = Math.atan2(z, x);
        if (d > 0.15 && d <= 0.27 && Math.cos(ang * 6) > -0.1) add(x, y, z);
      }
  }
  if (type === 'bishop') add(0, maxY + v * 0.5, 0);
  if (type === 'queen') {
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; add(Math.round(Math.cos(a) * 0.19 / v) * v, maxY + v * 0.5, Math.round(Math.sin(a) * 0.19 / v) * v); }
    add(0, maxY + v * 0.5, 0); add(0, maxY + v * 1.5, 0);
  }
  if (type === 'king') {
    for (let k = 0; k < 4; k++) add(0, maxY + v * (k + 0.5), 0);
    add(-v, maxY + v * 2.5, 0); add(v, maxY + v * 2.5, 0);
  }
  if (type === 'knight') {
    for (let yi = 0; yi * v < 0.76; yi++)
      for (let xi = -6; xi <= 6; xi++)
        for (let zi = -2; zi <= 2; zi++) {
          const x = xi * v, y = (yi + 0.5) * v;
          if (inPoly(x, y, HORSE)) add(x, y + HORSE_Y, zi * v);
        }
  }
  // Quitar duplicados exactos.
  const seen = new Set();
  return out.filter(([x, y, z]) => {
    const k = `${Math.round(x / v * 2)},${Math.round(y / v * 2)},${Math.round(z / v * 2)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export const START = (() => {
  const back = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'];
  const list = [];
  'abcdefgh'.split('').forEach((f, i) => {
    list.push([`${f}1`, back[i], 'white'], [`${f}2`, 'pawn', 'white'], [`${f}7`, 'pawn', 'black'], [`${f}8`, back[i], 'black']);
  });
  return list;
})();

export function squarePos(sq) {
  const file = sq.charCodeAt(0) - 97;
  const rank = Number(sq[1]) - 1;
  return new THREE.Vector3(file - 3.5, 0, 3.5 - rank);
}
