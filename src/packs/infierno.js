// Pack «Infierno»: piezas del jugador (con peana y en su forma animada), tablero con su
// textura de runas y un escenario volcánico generado: cielo de humo, volcanes, lava y ascuas.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { hueShifted, meshesOf, boxOf } from './assets.js';
import { spriteTexture } from '../core/fx.js';

const BASE = import.meta.env.BASE_URL + 'packs/infierno/';

export const INFIERNO = {
  id: 'infierno',
  name: 'Infierno',
  blurb: 'Demonios de roca y lava sobre un tablero de runas. Cada pieza cobra vida al moverse.',
  // Una compilación puede apuntar a otras direcciones con VITE_INFIERNO_FILES (JSON).
  files: import.meta.env.VITE_INFIERNO_FILES ? JSON.parse(import.meta.env.VITE_INFIERNO_FILES) : {
    board: BASE + 'board.glb',
    pieces: BASE + 'pieces.glb',
    king: BASE + 'king.glb',
    queen: BASE + 'queen.glb',
    queenAnim: BASE + 'queen-anim.glb',
    rook: BASE + 'rook.glb',
    kingAnim: BASE + 'king-anim.glb',
    knight: BASE + 'knight.glb',
    knightRide: BASE + 'knight-ride.glb',
    bishopAnim: BASE + 'bishop-anim.glb',
    pawnAnim: BASE + 'pawn-anim.glb',
  },
  // Cuadrícula del tablero 3D (modelo de pie en el plano XY): centro y media anchura en x e y.
  grid: { cx: -0.001, cy: 0, hx: 0.745, hy: 0.7325 },
  // Los dos bandos usan las mismas piezas; el rival lleva el color girado a azul.
  sides: { w: { name: 'rojas', label: 'Rojas', color: '#ff6a1a' }, b: { name: 'azules', label: 'Azules', color: '#46a8ff' } },
  rivalHue: 3.55,
  // La peana ocupa este ancho de casilla; la altura se limita para no tapar el tablero.
  // Altura de cada pieza (rey > reina > alfil = caballo = torre > peón). La peana nunca pasa
  // de `maxBase` casillas; si con eso no llega a su altura, se estira un poco en vertical (`stretch`).
  fit: {
    height: { king: 2.15, queen: 1.9, bishop: 1.5, knight: 1.5, rook: 1.5, pawn: 1.15 },
    maxBase: { king: 0.94, queen: 0.94, bishop: 0.94, knight: 0.98, rook: 0.92, pawn: 0.86 },
    stretch: { knight: 1.15 },
    widen: { bishop: 1.22 },
  },
  // Cómo se mueve y ataca cada pieza.
  //  warrior: modelo rigueado (sin peana) con sus clips. rider: caballo sin peana animado por código.
  //  grow: sin animación; la pieza crece, se desliza y vuelve a su tamaño.
  roles: {
    king: { warrior: 'kingAnim', walk: 'Walking', heavy: true, attack: { clip: 'Spartan_Kick', kind: 'melee', reach: 0.8, impact: 'hips', inPlace: false } },
    queen: { warrior: 'queenAnim', walk: 'Reina_infernal_andar', walkRate: 1.45, trail: true, attack: { clip: 'Grip_and_Throw_Down', kind: 'lift', from: 0.2, to: 4.4, grip: 1.15, impact: 3.45, speed: 1.35 } },
    pawn: { warrior: 'pawnAnim', walk: 'Walking', attack: { clip: 'Peon_Demonio', kind: 'melee', reach: 0.7, from: 0, to: 2.1, impact: 1.62, speed: 1.15 } },
    bishop: { warrior: 'bishopAnim', walk: 'Walking', run: 'Running', attack: { clip: 'Crouch_Charge_and_Throw', kind: 'ranged', from: 3.4, to: 7.6, impact: 5.35, speed: 1.6 } },
    knight: { rider: 'knightRide' },
    rook: { grow: 1.35 },
  },
  ui: { accent: '#ff7a2a', bg: 'rgba(20, 9, 7, 0.76)', fg: '#f7e7da', dim: '#c79f8a', theme: '#0e0807' },
  // Disposición original del set completo (centro de cada peana en el modelo conjunto).
  layout: {
    king: [-0.094, -0.281], knight: [-0.669, -0.27], queen: [0.286, 0.021], bishop: [0.711, -0.257],
    pawn1: [0.75, 0.123], pawn2: [0.486, 0.372], pawn3: [-0.124, 0.474], pawn4: [-0.694, 0.196], pawn5: [-0.422, 0.314],
  },
  layoutHeights: { king: 1.407, knight: 1.068, queen: 1.177, bishop: 1.002, pawn1: 0.42, pawn2: 0.438, pawn3: 0.433, pawn4: 0.418, pawn5: 0.424 },
};

// ---------- Preparación de los modelos ----------
// Devuelve el centro (x, z) de la peana: media de los vértices más bajos.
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

// Envuelve un objeto para que mida `height`, con la peana centrada en el origen y apoyada en y=0.
function normalize(obj, height) {
  const inner = new THREE.Group();
  inner.add(obj);
  const b0 = boxOf(inner);
  inner.scale.setScalar(height / (b0.max.y - b0.min.y));
  const c = baseCenter(inner);
  inner.position.set(-c.x, -c.box.min.y, -c.z);
  const outer = new THREE.Group();
  outer.add(inner);
  outer.userData.height = height;
  return outer;
}

// Escala la pieza a la altura `height` sin que la peana pase de `maxBase` casillas.
// Si la peana lo impide, se estira en vertical hasta `stretch` veces para acercarse a la altura.
function fitBase(obj, height, maxBase, stretch = 1, widen = 1) {
  const inner = new THREE.Group();
  inner.add(obj);
  const c0 = baseCenter(inner);
  const h0 = c0.box.max.y - c0.box.min.y;
  const s = Math.min(height / h0, maxBase / c0.width);
  const sy = Math.min(stretch, height / (h0 * s));
  const sw = Math.min(widen, maxBase / (c0.width * s));
  inner.scale.set(s * sw, s * sy, s * sw);
  const c = baseCenter(inner);
  inner.position.set(-c.x, -c.box.min.y, -c.z);
  const outer = new THREE.Group();
  outer.add(inner);
  outer.userData.height = h0 * s * sy;
  outer.userData.base = c.width;
  outer.userData.scale = s;
  return outer;
}

function shadowsOn(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
  });
}

// ---------- Animaciones ----------
// Limpia un clip: recorta un tramo, deja la cadera en su sitio (sin desplazarse) y,
// si se pide, corrige el giro para que empiece y acabe mirando al frente.
function cleanClip(src, bind, o = {}) {
  let c = src.clone();
  if (o.from != null || o.to != null) {
    const fps = 30;
    c = THREE.AnimationUtils.subclip(c, c.name, Math.round((o.from ?? 0) * fps), Math.round((o.to ?? c.duration) * fps), fps);
  }
  const P = c.tracks.find((t) => /Hips\.position$/.test(t.name));
  const Q = c.tracks.find((t) => /Hips\.quaternion$/.test(t.name));
  if (P && bind) {
    const n = P.times.length;
    let mx = 0, mz = 0;
    for (let i = 0; i < n; i++) { mx += P.values[i * 3]; mz += P.values[i * 3 + 2]; }
    mx /= n; mz /= n;
    for (let i = 0; i < n; i++) {
      if (o.inPlace) { P.values[i * 3] = bind.x; P.values[i * 3 + 2] = bind.z; }
      else { P.values[i * 3] += bind.x - mx; P.values[i * 3 + 2] += bind.z - mz; }
    }
  }
  if (Q && o.alignYaw) {
    const q = new THREE.Quaternion(), f = new THREE.Vector3(), r = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const n = Q.times.length;
    const yaws = [];
    let prev = 0;
    for (let i = 0; i < n; i++) {
      q.fromArray(Q.values, i * 4);
      f.set(0, 0, 1).applyQuaternion(q);
      let y = Math.atan2(f.x, f.z);
      if (i) y = prev + Math.atan2(Math.sin(y - prev), Math.cos(y - prev));
      yaws.push((prev = y));
    }
    const y0 = yaws[0], y1 = yaws[n - 1], T = Q.times[n - 1] || 1;
    for (let i = 0; i < n; i++) {
      const k = Q.times[i] / T;
      r.setFromAxisAngle(up, -(y0 + (y1 - y0) * k));
      q.fromArray(Q.values, i * 4).premultiply(r).toArray(Q.values, i * 4);
    }
  }
  c.resetDuration();
  return c;
}

// Distancia que recorre la cadera en el plano durante el clip.
function rootTravel(clip) {
  const tr = clip.tracks.find((t) => /Hips\.position$/.test(t.name));
  if (!tr) return 0;
  const v = tr.values, n = tr.times.length - 1;
  return Math.hypot(v[n * 3] - v[0], v[n * 3 + 2] - v[2]);
}

// Momento del golpe de una patada: cuando la cadera llega más adelante.
function hipsForward(clip) {
  const tr = clip.tracks.find((t) => /Hips\.position$/.test(t.name));
  let best = clip.duration * 0.45, max = -Infinity;
  if (tr) for (let i = 0; i < tr.times.length; i++) if (tr.values[i * 3 + 2] > max) { max = tr.values[i * 3 + 2]; best = tr.times[i]; }
  return best;
}

// ---------- Tablero ----------
// El modelo viene de pie (plano XY). Se tumba, se escala para que cada casilla mida 1
// y se baja hasta que la superficie de las casillas quede en y=0.
function makeBoard(gltf, pack) {
  const { cx, cy, hx, hy } = pack.grid;
  const model = gltf.scene;
  model.rotation.x = -Math.PI / 2;
  const inner = new THREE.Group();
  inner.add(model);
  // Tras tumbarlo, la y del modelo pasa a ser -z: se compensa el centro de la cuadrícula.
  model.position.set(-cx, 0, cy);
  // El relieve se escala con la media de los dos lados para no aplastarlo.
  inner.scale.set(4 / hx, (2 / hx + 2 / hy), 4 / hy);
  model.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; o.castShadow = false; } });
  inner.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const ys = [];
  for (let x = -3.5; x <= 3.5; x += 1) for (let z = -3.5; z <= 3.5; z += 1) {
    ray.set(new THREE.Vector3(x, 50, z), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObject(inner, true)[0];
    if (hit) ys.push(hit.point.y);
  }
  ys.sort((a, b) => a - b);
  const surface = ys.length ? ys[Math.floor(ys.length * 0.5)] : boxOf(inner).max.y;
  inner.position.y = -surface;
  const g = new THREE.Group();
  g.add(inner);
  return g;
}

// ---------- Preparación ----------
// Recibe los GLTF y las texturas cargadas y devuelve lo necesario para tablero, piezas y formas animadas.
export function prepare(gltf, pack = INFIERNO) {
  const board = makeBoard(gltf.board, pack);
  const boardBox = boxOf(board);
  const F = pack.fit;

  const src = gltf.pieces.scene;
  const take = (name) => src.getObjectByName(name).clone();
  const fit = (o, type) => { const f = fitBase(o, F.height[type], F.maxBase[type], F.stretch?.[type], F.widen?.[type]); shadowsOn(f); return f; };
  const proto = {
    king: [fit(gltf.king.scene, 'king')],
    queen: [fit(gltf.queen.scene, 'queen')],
    bishop: [fit(take('bishop'), 'bishop')],
    knight: [fit(gltf.knight.scene, 'knight')],
    rook: [fit(gltf.rook.scene, 'rook')],
    pawn: [fit(take('pawn3'), 'pawn'), fit(take('pawn4'), 'pawn')],
  };
  const heights = Object.fromEntries(Object.entries(proto).map(([k, v]) => [k, v[0].userData.height]));
  const bases = Object.fromEntries(Object.entries(proto).map(([k, v]) => [k, +v[0].userData.base.toFixed(2)]));

  // Piezas tal como estaban en el modelo conjunto, para la colección.
  const showcase = Object.keys(pack.layout).map((name) => {
    const o = src.getObjectByName(name);
    return { name, obj: o ? normalize(o.clone(), pack.layoutHeights[name]) : null };
  });

  // Formas animadas: escala para que midan como su pieza y clips ya limpios.
  const forms = {};
  for (const [type, role] of Object.entries(pack.roles)) {
    const key = role.warrior ?? role.rider;
    if (!key) continue;
    const g = gltf[key];
    const b = boxOf(g.scene);
    const h = b.max.y - b.min.y;
    const scale = (heights[type] * (role.size ?? 1)) / h;
    const hips = g.scene.getObjectByName('mixamorigHips');
    const bind = hips?.position.clone();
    let skinned = false;
    g.scene.traverse((o) => { if (o.isSkinnedMesh) skinned = true; });
    const clips = {};
    for (const c of g.animations) clips[c.name] = cleanClip(c, bind);
    if (!role.run) delete clips.Running;
    // Andar y correr: sin desplazamiento propio; se guarda su velocidad para avanzar al mismo ritmo.
    for (const [slot, name] of [['Walking', role.walk], ['Running', role.run]]) {
      const raw = g.animations.find((c) => c.name === name);
      if (!raw) continue;
      const travel = rootTravel(raw);
      const c = cleanClip(raw, bind, { inPlace: travel > 0.3 });
      c.name = slot;
      c.userData = { speed: travel > 0.3 ? (travel / raw.duration) * scale : null };
      clips[slot] = c;
    }
    const atk = role.attack;
    if (atk && clips[atk.clip]) {
      const raw = g.animations.find((c) => c.name === atk.clip);
      const keep = atk.inPlace === false;
      clips.attack = cleanClip(raw, keep ? null : bind, { from: atk.from, to: atk.to, inPlace: !keep, alignYaw: atk.alignYaw ?? !keep });
      clips.attack.name = 'attack';
      const t0 = atk.from ?? 0;
      clips.attack.userData = { impact: atk.impact === 'hips' ? hipsForward(raw) : atk.impact - t0, grip: atk.grip != null ? atk.grip - t0 : null };
    }
    forms[type] = { scene: g.scene, scale, lift: -b.min.y * scale, center: b.getCenter(new THREE.Vector3()).multiplyScalar(scale), clips, skinned, recenter: !!role.rider };
  }

  // Materiales del rival: misma textura con el tono girado.
  const rival = new Map();
  const tint = (root) => {
    root.traverse((o) => {
      if (!o.isMesh) return;
      const swap = (m) => {
        if (!rival.has(m)) rival.set(m, hueShifted(m, pack.rivalHue, { lift: 0.08 }));
        return rival.get(m);
      };
      o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
    });
    return root;
  };

  return {
    pack,
    board,
    boardBox,
    heights,
    bases,
    showcase,
    roles: pack.roles,
    // Pieza lista para colocar: mira hacia +Z (las rojas se giran al colocarlas).
    piece(type, color, variant = 0) {
      const list = proto[type];
      const o = list[variant % list.length].clone(true);
      if (color === 'black') tint(o);
      o.userData = { ...list[0].userData };
      return o;
    },
    // Forma animada (sin peana) de una pieza, mirando a +Z con los pies en y=0.
    form(type, color = 'white') {
      const f = forms[type];
      if (!f) return null;
      const s = f.skinned ? cloneSkinned(f.scene) : f.scene.clone(true);
      s.scale.setScalar(f.scale);
      s.position.set(f.recenter ? -f.center.x : 0, f.lift, f.recenter ? -f.center.z : 0);
      s.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
      if (color === 'black') tint(s);
      const root = new THREE.Group();
      root.add(s);
      return { root, model: s, clips: f.clips, type };
    },
  };
}

// ---------- Escenario ----------
const NOISE = /* glsl */ `
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), u.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), u.x), u.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for(int i=0;i<5;i++){ v += a*noise(p); p = p*2.03 + 1.7; a *= 0.5; } return v; }
`;

// Cielo de humo carbón con un resplandor rojizo cerca del horizonte.
function skyDome() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `uniform float uTime; varying vec3 vDir; ${NOISE}
      void main(){
        float h = vDir.y;
        float az = atan(vDir.z, vDir.x);
        vec3 top = vec3(0.016, 0.015, 0.016);
        vec3 mid = vec3(0.05, 0.042, 0.04);
        vec3 hor = vec3(0.2, 0.075, 0.04);
        vec3 c = mix(hor, mid, smoothstep(-0.02, 0.2, h));
        c = mix(c, top, smoothstep(0.18, 0.75, h));
        // Humo que se arrastra despacio.
        vec2 uv = vec2(az*2.2, h*5.0);
        float smoke = fbm(uv*1.3 + vec2(uTime*0.012, -uTime*0.006));
        float smoke2 = fbm(uv*3.1 - vec2(uTime*0.02, 0.0) + smoke);
        c = mix(c, vec3(0.11, 0.095, 0.09), smoothstep(0.45, 0.85, smoke2) * 0.55 * smoothstep(-0.05, 0.3, h));
        // Zonas del horizonte iluminadas por los volcanes.
        float glow = pow(max(0.0, sin(az*3.0 + 0.6)), 6.0) + pow(max(0.0, sin(az*2.0 - 1.9)), 8.0)*0.7;
        c += vec3(0.5, 0.12, 0.03) * glow * exp(-max(h, 0.0)*9.0) * (0.6 + smoke*0.6);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(120, 48, 24), mat);
  m.renderOrder = -1;
  return m;
}

// Suelo de roca volcánica con ríos de lava finos.
function lavaSea(y) {
  const mat = new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
    vertexShader: /* glsl */ `
      varying vec3 vW;
      #include <fog_pars_vertex>
      void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `uniform float uTime; varying vec3 vW; ${NOISE}
      #include <fog_pars_fragment>
      void main(){
        vec2 p = vW.xz*0.12;
        float flow = fbm(p + vec2(uTime*0.01, uTime*0.008));
        float n = fbm(p*1.8 + flow*0.9 - vec2(uTime*0.02, -uTime*0.015));
        float veins = 1.0 - smoothstep(0.0, 0.012, abs(n - 0.5));
        float pools = smoothstep(0.8, 0.86, flow);
        float pulse = 0.7 + 0.3*sin(uTime*1.1 + flow*9.0);
        float rock = fbm(vW.xz*0.9);
        float ash = fbm(vW.xz*0.25 + 3.0);
        vec3 crust = vec3(0.03, 0.027, 0.026) * (0.4 + rock*0.8) * (0.7 + ash*0.6);
        vec3 hot = mix(vec3(0.9, 0.16, 0.02), vec3(1.0, 0.45, 0.1), pools);
        float r = length(vW.xz);
        float k = clamp(veins*0.6 + pools*0.8, 0.0, 1.0) * smoothstep(7.0, 12.0, r) * smoothstep(0.35, 0.6, flow);
        vec3 c = mix(crust, hot*pulse, k);
        c += vec3(0.16, 0.035, 0.008) * smoothstep(0.08, 0.0, abs(n - 0.5)) * 0.25 * smoothstep(6.0, 9.0, r);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(260, 260).rotateX(-Math.PI / 2), mat);
  m.position.y = y;
  return m;
}

// Cordillera recortada contra el cielo, en dos capas.
function mountains(y, radius, height, color, seed) {
  const n = 160;
  const pos = [];
  const idx = [];
  const rnd = (i) => { const s = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453; return s - Math.floor(s); };
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    let h = 0;
    for (let k = 1; k <= 5; k++) h += Math.abs(Math.sin(a * (k * 2 + seed) + rnd(k) * 6)) / k;
    h = height * (0.3 + h * 0.36 + rnd(i) * 0.1);
    const x = Math.cos(a) * radius, z = Math.sin(a) * radius;
    pos.push(x, y - 2, z, x, y + h, z);
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: true }));
}

// Volcanes: conos de roca con el cráter encendido, coladas y una columna de humo.
function volcanoes(y, low) {
  const g = new THREE.Group();
  const rock = new THREE.MeshStandardMaterial({ color: '#1d1715', roughness: 1, flatShading: true });
  const lava = new THREE.MeshBasicMaterial({ color: '#ff5a12', fog: false, toneMapped: false });
  const smokeMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `uniform float uTime; varying vec2 vUv; ${NOISE}
      void main(){
        vec2 p = vUv;
        float w = mix(0.12, 0.5, p.y);
        float x = (p.x - 0.5 - sin(p.y*3.0 + uTime*0.2)*0.08*p.y) / w;
        float n = fbm(vec2(x*1.5, p.y*3.0 - uTime*0.12));
        float a = smoothstep(1.0, 0.2, abs(x)) * smoothstep(0.0, 0.08, p.y) * smoothstep(1.0, 0.55, p.y) * (0.35 + n*0.9);
        vec3 c = mix(vec3(0.55, 0.16, 0.06), vec3(0.09, 0.08, 0.08), smoothstep(0.0, 0.35, p.y));
        gl_FragColor = vec4(c, a*0.75);
      }`,
  });
  const list = [[0.55, 62, 15], [2.3, 70, 19], [3.6, 58, 12], [5.1, 66, 16]];
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const [a, r, h] of list) {
    const cone = new THREE.ConeGeometry(h * 1.25, h, 18, 6, true);
    const p = cone.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const yy = p.getY(i) / h + 0.5;
      const k = 1 + (rnd() - 0.5) * 0.18;
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
      if (yy > 0.99) p.setY(i, p.getY(i) - h * 0.12);
    }
    cone.computeVertexNormals();
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const m = new THREE.Mesh(cone, rock);
    m.position.set(x, y + h / 2 - 1, z);
    g.add(m);
    // Cráter encendido.
    const crater = new THREE.Mesh(new THREE.CircleGeometry(h * 0.17, 16).rotateX(-Math.PI / 2), lava);
    crater.position.set(x, y + h * 0.88 - 1, z);
    g.add(crater);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: spriteTexture(), color: '#ff4a10', transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    halo.position.copy(crater.position).y += h * 0.05;
    halo.scale.setScalar(h * 1.1);
    g.add(halo);
    // Columna de humo mirando siempre a la cámara.
    if (!low || a < 3) {
      const plume = new THREE.Mesh(new THREE.PlaneGeometry(h * 1.6, h * 2.6), smokeMat);
      plume.position.set(x, crater.position.y + h * 1.25, z);
      plume.userData.billboard = true;
      g.add(plume);
    }
  }
  g.userData.smoke = smokeMat;
  return g;
}

function embers(count, lavaY) {
  const pos = new Float32Array(count * 3);
  const speed = new Float32Array(count);
  const spread = 16;
  const reset = (i, anywhere) => {
    const r = Math.sqrt(Math.random()) * spread, a = Math.random() * Math.PI * 2;
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = anywhere ? lavaY + Math.random() * 14 : lavaY;
    pos[i * 3 + 2] = Math.sin(a) * r;
    speed[i] = 0.4 + Math.random() * 1.1;
  };
  for (let i = 0; i < count; i++) reset(i, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: '#ff8a3a', size: 0.13, map: spriteTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.userData.update = (dt, t) => {
    for (let i = 0; i < count; i++) {
      pos[i * 3 + 1] += speed[i] * dt;
      pos[i * 3] += Math.sin(t * 0.7 + i) * dt * 0.25;
      if (pos[i * 3 + 1] > lavaY + 14) reset(i, false);
    }
    g.attributes.position.needsUpdate = true;
  };
  return pts;
}

// Monta el escenario en la escena. Devuelve { update, lavaY }.
export function buildWorld({ scene, renderer, quality, boardBox, board }) {
  const low = quality === 'low';
  scene.background = new THREE.Color('#0d0b0b');
  scene.fog = new THREE.FogExp2('#141010', 0.026);
  const lavaY = boardBox ? Math.min(-1.2, boardBox.min.y - 0.6) : -2;

  const sky = skyDome();
  const ground = lavaSea(lavaY);
  const far = mountains(lavaY, 82, 20, '#120e0d', 3);
  const near = mountains(lavaY, 50, 10, '#0a0807', 7);
  const fire = volcanoes(lavaY, low);
  const sparks = embers(low ? 120 : 300, lavaY);
  scene.add(sky, ground, far, fire, near, sparks);

  scene.add(new THREE.HemisphereLight('#ffd9c0', '#3a1408', 0.85));
  const key = new THREE.DirectionalLight('#ffe6d2', 2.5);
  key.position.set(5, 14, 8);
  key.castShadow = !low;
  key.shadow.mapSize.setScalar(Math.min(innerWidth, innerHeight) < 600 ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 2, far: 40 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key);
  const rim = new THREE.DirectionalLight('#ff5a22', 2.0);
  rim.position.set(-6, 4, -10);
  scene.add(rim);
  const under = new THREE.PointLight('#ff5a14', 22, 16, 1.6);
  under.position.set(0, lavaY - 0.2, 0);
  scene.add(under);
  const glowMat = board?.userData.glow;
  const cam = new THREE.Vector3();

  return {
    lavaY,
    update(dt, t) {
      sky.material.uniforms.uTime.value = t;
      ground.material.uniforms.uTime.value = t;
      fire.userData.smoke.uniforms.uTime.value = t;
      sparks.userData.update(dt, t);
      under.intensity = 22 + Math.sin(t * 2.1) * 4 + Math.sin(t * 5.3) * 2;
      if (glowMat) glowMat.emissiveIntensity = 1.5 + Math.sin(t * 1.7) * 0.18 + Math.sin(t * 4.3) * 0.07;
      const camera = scene.userData.camera;
      if (camera) {
        camera.getWorldPosition(cam);
        for (const o of fire.children) if (o.userData.billboard) o.rotation.y = Math.atan2(cam.x - o.position.x, cam.z - o.position.z);
      }
    },
  };
}
