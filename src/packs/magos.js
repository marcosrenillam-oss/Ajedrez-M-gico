// Pack «Duelo de magos»: tablero de mármol con las cuatro casas en las esquinas, las piezas
// de la luz y de la sombra con sus peanas, y un gran salón gótico generado: ventanales con el
// castillo de noche, velas flotando, estandartes, braseros y suelo de piedra pulida.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { meshesOf, boxOf } from './assets.js';
import { spriteTexture } from '../core/fx.js';

const BASE = import.meta.env.BASE_URL + 'packs/magos/';

export const MAGOS = {
  id: 'magos',
  name: 'Duelo de magos',
  blurb: 'La luz contra la sombra sobre un tablero de mármol, en el gran salón del castillo.',
  files: import.meta.env.VITE_MAGOS_FILES ? JSON.parse(import.meta.env.VITE_MAGOS_FILES) : {
    board: BASE + 'board.glb',
    light: BASE + 'luz.glb',
    dark: BASE + 'sombra.glb',
  },
  // Cuadrícula del tablero (modelo con y hacia arriba): centro y media anchura en x y z.
  grid: { cx: 0.0146, cz: -0.0176, hx: 0.673, hz: 0.670 },
  // name: cómo se nombra al bando en frases («Juega la Luz»).
  sides: { w: { name: 'la Luz', label: 'Luz', color: '#6cb6ff' }, b: { name: 'la Sombra', label: 'Sombra', color: '#3fdc8a' } },
  // Altura de cada pieza (rey > reina > alfil = caballo = torre > peón); la peana nunca pasa de `maxBase` casillas.
  fit: {
    height: { king: 2.4, queen: 2.12, bishop: 1.7, knight: 1.7, rook: 1.68, pawn: 1.3 },
    maxBase: { king: 0.9, queen: 0.9, bishop: 0.86, knight: 0.92, rook: 0.86, pawn: 0.8 },
    stretch: { pawn: 1.12 },
  },
  // Nodo de cada pieza dentro de luz.glb / sombra.glb. Alfiles y caballos: [columna c/b, columna f/g].
  pieces: {
    white: { king: ['king'], queen: ['queen'], bishop: ['bishop', 'bishop2'], knight: ['knight2', 'knight'], rook: ['rook'], pawn: ['pawn', 'pawn2', 'pawn3', 'pawn4'] },
    black: { king: ['king'], queen: ['queen'], bishop: ['bishop', 'bishop2'], knight: ['knight', 'knight2'], rook: ['rook'], pawn: ['pawn', 'pawn2', 'pawn3', 'pawn4', 'pawn5', 'pawn6'] },
  },
  names: {
    white: { king: ['Dumbledore'], queen: ['McGonagall'], bishop: ['Harry', 'Hermione'], knight: ['Fawkes', 'Buckbeak'], rook: ['Torre del castillo'], pawn: ['Dobby'] },
    black: { king: ['Voldemort'], queen: ['Bellatrix'], bishop: ['Lucius Malfoy', 'Dementor'], knight: ['Basilisco', 'Nagini'], rook: ['Torre de la prisión'], pawn: ['Mortífago'] },
  },
  // De momento todas las piezas se mueven igual (deslizarse con un rastro de magia); las
  // animaciones de cada personaje se definirán más adelante.
  roles: {
    king: { magic: true }, queen: { magic: true }, bishop: { magic: true },
    knight: { magic: true, leap: true }, rook: { magic: true }, pawn: { magic: true },
  },
  ui: { accent: '#d9b66a', bg: 'rgba(9, 16, 36, 0.84)', fg: '#f3ead8', dim: '#a9b3c9', theme: '#070a14' },
};

// ---------- Preparación de los modelos ----------
function baseCenter(root) {
  root.updateMatrixWorld(true);
  const box = boxOf(root);
  const cut = box.min.y + (box.max.y - box.min.y) * 0.06;
  const v = new THREE.Vector3();
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const m of meshesOf(root)) {
    const pos = m.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      if (v.y > cut) continue;
      minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x);
      minZ = Math.min(minZ, v.z); maxZ = Math.max(maxZ, v.z);
    }
  }
  return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, width: Math.max(maxX - minX, maxZ - minZ), box };
}

// Escala la pieza a `height` sin que la peana pase de `maxBase` casillas (si hace falta, se estira un poco en vertical).
function fitBase(obj, height, maxBase, stretch = 1) {
  const inner = new THREE.Group();
  inner.add(obj);
  obj.position.set(0, 0, 0);
  const c0 = baseCenter(inner);
  const h0 = c0.box.max.y - c0.box.min.y;
  const s = Math.min(height / h0, maxBase / c0.width);
  const sy = Math.min(stretch, height / (h0 * s));
  inner.scale.set(s, s * sy, s);
  const c = baseCenter(inner);
  inner.position.set(-c.x, -c.box.min.y, -c.z);
  const outer = new THREE.Group();
  outer.add(inner);
  outer.userData.height = h0 * s * sy;
  outer.userData.base = c.width;
  return outer;
}

// El tablero se escala para que cada casilla mida 1 y se baja hasta que las casillas queden en y=0.
function makeBoard(gltf, pack) {
  const { cx, cz, hx, hz } = pack.grid;
  const model = gltf.scene;
  model.position.set(-cx, 0, -cz);
  const inner = new THREE.Group();
  inner.add(model);
  inner.scale.set(4 / hx, 2 / hx + 2 / hz, 4 / hz);
  model.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; o.castShadow = true; } });
  inner.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const ys = [];
  for (let x = -3.5; x <= 3.5; x += 1) for (let z = -3.5; z <= 3.5; z += 1) {
    ray.set(new THREE.Vector3(x, 50, z), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObject(inner, true)[0];
    if (hit) ys.push(hit.point.y);
  }
  ys.sort((a, b) => a - b);
  inner.position.y = -(ys.length ? ys[Math.floor(ys.length / 2)] : boxOf(inner).max.y);
  const g = new THREE.Group();
  g.add(inner);
  return g;
}

export function prepare(gltf, pack = MAGOS) {
  const board = makeBoard(gltf.board, pack);
  const boardBox = boxOf(board);
  const F = pack.fit;
  const srcs = { white: gltf.light.scene, black: gltf.dark.scene };
  for (const s of Object.values(srcs)) {
    s.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      // Algunas peanas se separaron de un modelo conjunto: se ven bien también por dentro.
      o.material.side = THREE.DoubleSide;
    });
  }
  const proto = { white: {}, black: {} };
  for (const color of ['white', 'black']) {
    for (const [type, nodes] of Object.entries(pack.pieces[color])) {
      proto[color][type] = nodes.map((n) => fitBase(srcs[color].getObjectByName(n).clone(), F.height[type], F.maxBase[type], F.stretch?.[type]));
    }
  }
  const types = Object.keys(proto.white);
  const heights = Object.fromEntries(types.map((t) => [t, Math.max(proto.white[t][0].userData.height, proto.black[t][0].userData.height)]));
  const bases = Object.fromEntries(types.map((t) => [t, +proto.white[t][0].userData.base.toFixed(2)]));

  return {
    pack,
    board,
    boardBox,
    heights,
    bases,
    roles: pack.roles,
    // Pieza lista para colocar, mirando hacia +Z. `variant` es la columna (0 = a … 7 = h).
    piece(type, color, variant = 0) {
      const list = proto[color][type];
      const i = type === 'bishop' || type === 'knight' ? (variant >= 4 ? 1 : 0) : variant;
      const src = list[i % list.length];
      const o = src.clone(true);
      o.userData = { ...src.userData, variant: i % list.length };
      return o;
    },
    name(type, color, variant = 0) {
      const list = pack.names[color][type];
      return list[variant % list.length];
    },
    variants(type, color) { return proto[color][type].length; },
    form() { return null; },
  };
}

// ---------- Texturas pintadas ----------
function canvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function rand(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// Sillares de piedra.
function stoneTexture() {
  const r = rand(7);
  const t = canvas(512, 512, (x, w, h) => {
    x.fillStyle = '#2b2723'; x.fillRect(0, 0, w, h);
    const rows = 8, bh = h / rows;
    for (let j = 0; j < rows; j++) {
      const off = j % 2 ? 0.5 : 0;
      for (let i = -1; i < 4; i++) {
        const bw = w / 4;
        const v = 40 + r() * 22;
        x.fillStyle = `rgb(${v + 6},${v + 1},${v - 4})`;
        x.fillRect((i + off) * bw + 3, j * bh + 3, bw - 6, bh - 6);
      }
    }
    for (let k = 0; k < 2600; k++) {
      const v = r() * 60 + 20;
      x.fillStyle = `rgba(${v},${v},${v - 5},0.25)`;
      x.fillRect(r() * w, r() * h, 2, 2);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Baldosas de piedra pulida con vetas.
function floorTexture() {
  const r = rand(3);
  const t = canvas(1024, 1024, (x, w, h) => {
    const n = 4, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const v = 22 + r() * 12;
      x.fillStyle = `rgb(${v + 2},${v},${v + 4})`;
      x.fillRect(i * s, j * s, s, s);
      x.strokeStyle = 'rgba(160,150,140,0.10)';
      for (let k = 0; k < 4; k++) {
        x.lineWidth = 0.6 + r() * 1.4;
        x.beginPath();
        let px = i * s + r() * s, py = j * s;
        x.moveTo(px, py);
        while (py < (j + 1) * s) { px += (r() - 0.5) * 40; py += 12 + r() * 20; x.lineTo(px, py); }
        x.stroke();
      }
    }
    x.strokeStyle = '#050506'; x.lineWidth = 6;
    for (let i = 0; i <= n; i++) { x.beginPath(); x.moveTo(i * s, 0); x.lineTo(i * s, h); x.stroke(); x.beginPath(); x.moveTo(0, i * s); x.lineTo(w, i * s); x.stroke(); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Cielo nocturno con luna y la silueta del castillo, partido por la tracería del ventanal.
function windowTexture(seed, moon) {
  const r = rand(seed);
  return canvas(512, 1024, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#060d24'); g.addColorStop(0.55, '#12306b'); g.addColorStop(1, '#2a58a6');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) { x.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.7})`; x.fillRect(r() * w, r() * h * 0.6, 1.6, 1.6); }
    if (moon) {
      const m = x.createRadialGradient(w * 0.68, h * 0.2, 4, w * 0.68, h * 0.2, 120);
      m.addColorStop(0, 'rgba(235,240,255,1)'); m.addColorStop(0.35, 'rgba(210,225,255,0.9)'); m.addColorStop(0.42, 'rgba(160,190,255,0.25)'); m.addColorStop(1, 'rgba(120,160,255,0)');
      x.fillStyle = m; x.fillRect(0, 0, w, h);
    }
    // Castillo: torres con agujas y ventanas encendidas.
    x.fillStyle = '#0a1226';
    const base = h * 0.86;
    x.fillRect(0, base, w, h - base);
    for (let i = 0; i < 9; i++) {
      const tw = 26 + r() * 40, th = 120 + r() * 300, tx = r() * w;
      x.fillRect(tx, base - th, tw, th);
      x.beginPath(); x.moveTo(tx - 6, base - th); x.lineTo(tx + tw / 2, base - th - tw * 1.8); x.lineTo(tx + tw + 6, base - th); x.fill();
      x.fillStyle = 'rgba(255,196,96,0.9)';
      for (let k = 0; k < 4; k++) if (r() < 0.7) x.fillRect(tx + tw * (0.25 + r() * 0.4), base - th + 20 + r() * (th - 30), 4, 7);
      x.fillStyle = '#0a1226';
    }
    // Tracería: parteluces y travesaños.
    x.strokeStyle = '#14100d'; x.lineWidth = 14;
    for (const fx of [w / 3, (2 * w) / 3]) { x.beginPath(); x.moveTo(fx, h * 0.12); x.lineTo(fx, h); x.stroke(); }
    x.lineWidth = 9;
    for (let y = h * 0.3; y < h; y += h * 0.17) { x.beginPath(); x.moveTo(0, y); x.lineTo(w, y); x.stroke(); }
    x.lineWidth = 3; x.strokeStyle = 'rgba(20,16,13,0.8)';
    for (let i = 0; i < w; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 64, h); x.stroke(); x.beginPath(); x.moveTo(i + 64, 0); x.lineTo(i, h); x.stroke(); }
  });
}

// Estandarte: color de la casa, ribete dorado y un emblema sencillo.
const HOUSES = [
  { bg: '#7a1218', trim: '#d8a94a', emblem: 'flame' },
  { bg: '#0f4a2c', trim: '#c9ccd2', emblem: 'serpent' },
  { bg: '#16307a', trim: '#c79a52', emblem: 'wing' },
  { bg: '#b8901c', trim: '#1b1a17', emblem: 'paw' },
];
function bannerTexture(h) {
  return canvas(256, 768, (x, w, H) => {
    x.clearRect(0, 0, w, H);
    const path = () => { x.beginPath(); x.moveTo(0, 0); x.lineTo(w, 0); x.lineTo(w, H * 0.86); x.lineTo(w / 2, H); x.lineTo(0, H * 0.86); x.closePath(); };
    path(); x.fillStyle = h.bg; x.fill();
    const sh = x.createLinearGradient(0, 0, w, 0);
    sh.addColorStop(0, 'rgba(0,0,0,0.35)'); sh.addColorStop(0.5, 'rgba(255,255,255,0.06)'); sh.addColorStop(1, 'rgba(0,0,0,0.35)');
    x.fillStyle = sh; x.fill();
    x.lineWidth = 12; x.strokeStyle = h.trim; path(); x.stroke();
    x.lineWidth = 3; x.beginPath(); x.moveTo(18, 18); x.lineTo(w - 18, 18); x.lineTo(w - 18, H * 0.85); x.lineTo(w / 2, H - 22); x.lineTo(18, H * 0.85); x.closePath(); x.stroke();
    x.fillStyle = h.trim; x.strokeStyle = h.trim; x.lineWidth = 10; x.lineCap = 'round';
    const cx = w / 2, cy = H * 0.45;
    x.save(); x.translate(cx, cy);
    if (h.emblem === 'flame') {
      x.beginPath(); x.moveTo(0, -110); x.bezierCurveTo(70, -40, 60, 40, 0, 90); x.bezierCurveTo(-60, 40, -70, -40, 0, -110); x.fill();
      x.fillStyle = h.bg; x.beginPath(); x.moveTo(0, -20); x.bezierCurveTo(28, 10, 25, 50, 0, 70); x.bezierCurveTo(-25, 50, -28, 10, 0, -20); x.fill();
    } else if (h.emblem === 'serpent') {
      x.beginPath(); x.moveTo(40, -100); x.bezierCurveTo(-70, -90, -70, -10, 0, -5); x.bezierCurveTo(70, 0, 70, 90, -40, 100); x.stroke();
      x.beginPath(); x.arc(42, -102, 14, 0, Math.PI * 2); x.fill();
    } else if (h.emblem === 'wing') {
      for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { x.beginPath(); x.moveTo(0, -30 + k * 26); x.quadraticCurveTo(s * 60, -80 + k * 30, s * (100 - k * 14), -60 + k * 34); x.stroke(); }
      x.beginPath(); x.arc(0, -50, 16, 0, Math.PI * 2); x.fill();
    } else {
      x.beginPath(); x.ellipse(0, 30, 44, 38, 0, 0, Math.PI * 2); x.fill();
      for (const [px, py] of [[-50, -30], [-18, -62], [18, -62], [50, -30]]) { x.beginPath(); x.ellipse(px, py, 16, 21, 0, 0, Math.PI * 2); x.fill(); }
    }
    x.restore();
  });
}

// ---------- Piezas del salón ----------
function archGeometry(w, h) {
  // Arco apuntado: dos curvas que se encuentran en la clave.
  const s = new THREE.Shape();
  const spring = h - w * 0.85;
  s.moveTo(-w / 2, 0);
  s.lineTo(-w / 2, spring);
  s.quadraticCurveTo(-w / 2, h - w * 0.2, 0, h);
  s.quadraticCurveTo(w / 2, h - w * 0.2, w / 2, spring);
  s.lineTo(w / 2, 0);
  s.closePath();
  const g = new THREE.ShapeGeometry(s, 16);
  // UV de 0 a 1 en todo el arco.
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h);
  return g;
}

// Pared del fondo con tres ventanales y su marco de piedra.
function endWall({ z, width, height, floorY, stone, seed, face }) {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ map: stone, roughness: 0.92, color: '#b0a596' });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(width, height), wallMat);
  wall.position.set(0, floorY + height / 2, 0);
  stone.repeat.set(width / 8, height / 8);
  g.add(wall);
  const frameMat = new THREE.MeshStandardMaterial({ color: '#3a332c', roughness: 0.8 });
  for (const [i, wx] of [-16, 0, 16].entries()) {
    const ww = i === 1 ? 12 : 9.5, wh = i === 1 ? 33 : 27;
    const glass = new THREE.Mesh(archGeometry(ww, wh), new THREE.MeshBasicMaterial({ map: windowTexture(seed + i, i === 1), toneMapped: false, fog: false }));
    glass.position.set(wx, floorY + 2.4, 0.05);
    g.add(glass);
    const frame = new THREE.Mesh(archGeometry(ww + 1.2, wh + 0.9), frameMat);
    frame.position.set(wx, floorY + 2.0, 0.02);
    g.add(frame);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(ww + 1.6, 0.5, 0.9), frameMat);
    sill.position.set(wx, floorY + 2.1, 0.3);
    g.add(sill);
  }
  g.position.z = z;
  g.rotation.y = face;
  return g;
}

// Muro lateral con columnas y estandartes.
function sideWall({ x, length, height, floorY, stone, banners, sway }) {
  const g = new THREE.Group();
  const s2 = stone.clone();
  s2.needsUpdate = true;
  s2.repeat.set(length / 8, height / 8);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(length, height), new THREE.MeshStandardMaterial({ map: s2, roughness: 0.92, color: '#a89c8c' }));
  wall.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2;
  wall.position.set(x, floorY + height / 2, 0);
  g.add(wall);
  const pillarMat = new THREE.MeshStandardMaterial({ map: stone, roughness: 0.85, color: '#9a9086' });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#b48a3c', metalness: 0.8, roughness: 0.35 });
  const n = 8;
  for (let i = 0; i <= n; i++) {
    const z = -length / 2 + (i * length) / n;
    const p = new THREE.Mesh(new THREE.BoxGeometry(2.4, height, 2.4), pillarMat);
    p.position.set(x - Math.sign(x) * 1.2, floorY + height / 2, z);
    p.castShadow = false;
    g.add(p);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(3, 0.6, 3), goldMat);
    cap.position.set(p.position.x, floorY + 14, z);
    g.add(cap);
    if (i < n) {
      const h = banners[(i + (x < 0 ? 0 : 2)) % banners.length];
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 13.2, 1, 8), new THREE.MeshStandardMaterial({ map: h, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 }));
      const pivot = new THREE.Group();
      pivot.position.set(x - Math.sign(x) * 0.35, floorY + 24, z + length / n / 2);
      pivot.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2;
      flag.position.y = -6.6;
      pivot.add(flag);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 5.2, 8), goldMat);
      rod.rotation.z = Math.PI / 2;
      pivot.add(rod);
      sway.push({ pivot, phase: i * 1.7 + x });
      g.add(pivot);
    }
  }
  return g;
}

// Velas flotando: cuerpo instanciado y llama en un sistema de puntos.
function candles(count, area, floorY) {
  const r = rand(11);
  const geo = new THREE.CylinderGeometry(0.07, 0.08, 1, 8);
  geo.translate(0, 0.5, 0);
  const mat = new THREE.MeshStandardMaterial({ color: '#efe2c4', emissive: '#ffcf8a', emissiveIntensity: 0.25, roughness: 0.6 });
  const body = new THREE.InstancedMesh(geo, mat, count);
  const items = [];
  for (let i = 0; i < count; i++) {
    let x, z;
    do { x = (r() - 0.5) * area.x; z = (r() - 0.5) * area.z; } while (Math.hypot(x, z) < 13);
    items.push({ x, z, y: floorY + 19 + r() * 11, h: 0.5 + r() * 0.6, ph: r() * 6.28, sp: 0.4 + r() * 0.5 });
  }
  const fpos = new Float32Array(count * 3);
  const fgeo = new THREE.BufferGeometry();
  fgeo.setAttribute('position', new THREE.BufferAttribute(fpos, 3));
  const flames = new THREE.Points(fgeo, new THREE.PointsMaterial({ color: '#ffc066', size: 0.55, map: spriteTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  const g = new THREE.Group();
  g.add(body, flames);
  const m = new THREE.Matrix4();
  g.userData.update = (t) => {
    items.forEach((c, i) => {
      const y = c.y + Math.sin(t * c.sp + c.ph) * 0.25;
      m.makeScale(1, c.h, 1).setPosition(c.x, y, c.z);
      body.setMatrixAt(i, m);
      fpos.set([c.x, y + c.h + 0.12, c.z], i * 3);
    });
    body.instanceMatrix.needsUpdate = true;
    fgeo.attributes.position.needsUpdate = true;
    flames.material.size = 0.5 + Math.sin(t * 13) * 0.04 + Math.sin(t * 7.3) * 0.03;
  };
  return g;
}

// Brasero de piedra con fuego.
function brazier(pos) {
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: '#4a443d', roughness: 0.85 });
  const iron = new THREE.MeshStandardMaterial({ color: '#2a2622', metalness: 0.7, roughness: 0.4 });
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, 3.2, 12), stone);
  col.position.y = 1.6;
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 0.45, 0.7, 16, 1, true), iron);
  bowl.position.y = 3.5;
  bowl.material.side = THREE.DoubleSide;
  g.add(col, bowl);
  const n = 70;
  const pos3 = new Float32Array(n * 3);
  const life = new Float32Array(n);
  for (let i = 0; i < n; i++) life[i] = Math.random();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos3, 3));
  const fire = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#ff8a2a', size: 0.7, map: spriteTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  fire.position.y = 3.7;
  // Resplandor del fuego con un sprite (sin luz real: cada luz extra encarece todos los materiales).
  const glowS = new THREE.Sprite(new THREE.SpriteMaterial({ map: spriteTexture(), color: '#ff8a32', transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  glowS.scale.setScalar(5.5);
  glowS.position.y = 4.4;
  g.add(fire, glowS);
  const seeds = Array.from({ length: n }, () => [Math.random() - 0.5, Math.random() - 0.5]);
  g.userData.update = (dt, t) => {
    for (let i = 0; i < n; i++) {
      life[i] += dt * (0.9 + (i % 5) * 0.12);
      if (life[i] > 1) life[i] -= 1;
      const k = life[i];
      pos3.set([seeds[i][0] * 1.2 * (1 - k), k * 2.2, seeds[i][1] * 1.2 * (1 - k)], i * 3);
    }
    geo.attributes.position.needsUpdate = true;
    glowS.material.opacity = 0.5 + Math.sin(t * 9 + pos.x) * 0.06 + Math.sin(t * 23) * 0.03;
  };
  g.position.copy(pos);
  return g;
}

// Motas de polvo dorado que flotan en el aire.
function motes(count, floorY) {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) pos.set([(Math.random() - 0.5) * 40, floorY + Math.random() * 16, (Math.random() - 0.5) * 40], i * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#ffe2a0', size: 0.07, map: spriteTexture(), transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
  pts.userData.update = (dt) => {
    for (let i = 0; i < count; i++) {
      let y = pos[i * 3 + 1] + dt * 0.12;
      if (y > floorY + 16) y = floorY;
      pos[i * 3 + 1] = y;
      pos[i * 3] += Math.sin(y * 1.3 + i) * dt * 0.05;
    }
    geo.attributes.position.needsUpdate = true;
  };
  return pts;
}

// Monta el salón en la escena. Devuelve { update }.
export function buildWorld({ scene, quality, boardBox }) {
  const low = quality === 'low';
  const small = Math.min(innerWidth, innerHeight) < 600;
  scene.background = new THREE.Color('#06070c');
  scene.fog = new THREE.FogExp2('#0a0a12', 0.014);
  const floorY = boardBox ? boardBox.min.y - 0.02 : -1.5;
  const W = 64, L = 88, H = 40;

  // Suelo de piedra pulida; con calidad alta, reflejo real debajo (el suelo es algo transparente).
  const reflect = quality === 'high' || (quality === 'auto' && !small);
  const floorTex = floorTexture();
  floorTex.repeat.set(W / 4, L / 4);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, L), new THREE.MeshStandardMaterial({
    map: floorTex, roughness: 0.3, metalness: 0.15, color: '#d8ccbc', transparent: reflect, opacity: reflect ? 0.82 : 1,
  }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = floorY;
  floor.receiveShadow = true;
  scene.add(floor);
  let mirror = null;
  if (reflect) {
    mirror = new Reflector(new THREE.PlaneGeometry(W, L), {
      textureWidth: Math.round(innerWidth * 0.4), textureHeight: Math.round(innerHeight * 0.4), color: '#5e5e66',
    });
    // El reflejo es tenue y borroso: basta con renderizarlo un fotograma de cada dos (de cada
    // tres en partida, donde casi todo el suelo queda detrás del tablero).
    const paint = mirror.onBeforeRender;
    let odd = 0;
    mirror.onBeforeRender = function (...args) { if (odd++ % (mirror.userData.every ?? 2) === 0) paint.apply(this, args); };
    mirror.rotation.x = -Math.PI / 2;
    mirror.position.y = floorY - 0.01;
    scene.add(mirror);
  }

  const stone = stoneTexture();
  const banners = HOUSES.map(bannerTexture);
  const sway = [];
  scene.add(endWall({ z: -L / 2, width: W, height: H, floorY, stone: stone.clone(), seed: 20, face: 0 }));
  scene.add(endWall({ z: L / 2, width: W, height: H, floorY, stone: stone.clone(), seed: 40, face: Math.PI }));
  scene.add(sideWall({ x: -W / 2, length: L, height: H, floorY, stone, banners, sway }));
  scene.add(sideWall({ x: W / 2, length: L, height: H, floorY, stone, banners, sway }));
  for (const s of scene.children) s.traverse?.((o) => { if (o.material?.map) o.material.map.needsUpdate = true; });

  const lit = candles(low ? 60 : 140, { x: W - 10, z: L - 16 }, floorY);
  // Fuera de las diagonales: la cámara del menú mira en diagonal y no deben quedar tras el título.
  const fires = [[-27, 0], [27, 0], [0, -34], [0, 34]].map(([x, z]) => brazier(new THREE.Vector3(x, floorY, z)));
  const dust = motes(low ? 80 : 220, floorY);
  scene.add(lit, dust, ...fires);

  // Luz: cálida de las velas desde arriba, azul de luna desde los ventanales.
  scene.add(new THREE.HemisphereLight('#ffd2a0', '#2a2430', 1.25));
  const key = new THREE.DirectionalLight('#ffe2b8', 2.3);
  key.position.set(4, 16, 7);
  key.castShadow = !low;
  key.shadow.mapSize.setScalar(quality === 'high' ? 2048 : 1024);
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 2, far: 40 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key);
  const moon = new THREE.DirectionalLight('#7fa6ff', 0.25);
  moon.position.set(-3, 9, -16);
  scene.add(moon);
  const moon2 = new THREE.DirectionalLight('#6f92e6', 0.15);
  moon2.position.set(3, 9, 16);
  scene.add(moon2);
  const glow = [];
  for (const [x, z] of [[-12, -9], [12, 9], [12, -9], [-12, 9]]) {
    const l = new THREE.PointLight('#ffbf70', 44, 44, 1.5);
    l.position.set(x, floorY + 16, z);
    scene.add(l);
    glow.push(l);
  }

  // Luces fijas para los hechizos (apagadas hasta que una jugada las usa).
  const fxLights = Array.from({ length: 3 }, () => new THREE.PointLight('#ffffff', 0, 5, 1.8));
  scene.add(...fxLights);

  return {
    update(dt, t) {
      lit.userData.update(t);
      dust.userData.update(dt);
      for (const f of fires) f.userData.update(dt, t);
      for (const s of sway) s.pivot.rotation.x = Math.sin(t * 0.6 + s.phase) * 0.035;
      glow.forEach((l, i) => { l.intensity = 44 + Math.sin(t * 5 + i) * 2.5 + Math.sin(t * 11.7 + i * 2) * 1.2; });
    },
    fxLights,
    // Calidad adaptable: sin reflejo el suelo queda opaco (sin cambiar de shader).
    setReflect(on) {
      if (!mirror) return;
      mirror.visible = on;
      floor.material.opacity = on ? 0.82 : 1;
    },
    setReflectEvery(n) { if (mirror) mirror.userData.every = n; },
  };
}
