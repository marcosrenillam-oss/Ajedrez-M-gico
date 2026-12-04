// Pack «Infierno»: modelos del jugador (tablero, piezas y rey animado) y un escenario
// generado: cielo de brasas, montañas recortadas, mar de lava y ascuas que suben.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { hueShifted, meshesOf, boxOf } from './assets.js';
import { spriteTexture } from '../core/fx.js';

const BASE = import.meta.env.BASE_URL + 'packs/infierno/';

export const INFIERNO = {
  id: 'infierno',
  name: 'Infierno',
  blurb: 'Demonios de roca y lava sobre un tablero sujeto por garras. El rey camina y lucha.',
  // Una compilación puede apuntar a otras direcciones con VITE_INFIERNO_FILES (JSON).
  files: import.meta.env.VITE_INFIERNO_FILES ? JSON.parse(import.meta.env.VITE_INFIERNO_FILES) : {
    board: BASE + 'board.glb',
    pieces: BASE + 'pieces.glb',
    king: BASE + 'king.glb',
    kingAnim: BASE + 'king-anim.glb',
  },
  // Los dos bandos usan las mismas piezas; el rival lleva el color girado a azul.
  sides: { w: { name: 'rojas', label: 'Rojas', color: '#ff6a1a' }, b: { name: 'azules', label: 'Azules', color: '#46a8ff' } },
  rivalHue: 3.55,
  // Alturas en casillas (una casilla mide 1).
  heights: { king: 1.5, queen: 1.32, bishop: 1.2, knight: 1.2, rook: 1.0, pawn: 0.72 },
  warriorHeight: 1.45,
  ui: { accent: '#ff7a2a', bg: 'rgba(22, 7, 5, 0.74)', fg: '#f7e7da', dim: '#c79f8a', theme: '#140403' },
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
  return outer;
}

function shadowsOn(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
  });
}

// Torre provisional (el set aún no trae torre): roca oscura con grietas de lava.
function makeRook(height) {
  const prof = [[0, 0], [0.36, 0], [0.37, 0.05], [0.33, 0.1], [0.29, 0.13], [0.25, 0.2], [0.22, 0.5], [0.21, 0.66], [0.27, 0.7], [0.28, 0.82], [0.2, 0.82], [0.2, 0.76], [0, 0.76]];
  const lathe = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 9);
  lathe.computeVertexNormals();
  const rock = new THREE.MeshStandardMaterial({ color: '#2b1a15', roughness: 0.92, metalness: 0.05, flatShading: true, emissive: '#ff3a00', emissiveIntensity: 0.0 });
  const glow = new THREE.MeshStandardMaterial({ color: '#1a0805', emissive: '#ff5a10', emissiveIntensity: 2.2, roughness: 0.6 });
  const g = new THREE.Group();
  const body = new THREE.Mesh(lathe, rock);
  g.add(body);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.1), rock);
    m.position.set(Math.cos(a) * 0.235, 0.87, Math.sin(a) * 0.235);
    m.rotation.y = -a;
    g.add(m);
  }
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.018, 6, 24), glow);
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.42;
  g.add(band);
  const band2 = band.clone();
  band2.position.y = 0.16;
  band2.scale.setScalar(1.15);
  g.add(band2);
  g.scale.setScalar(height / 0.93);
  shadowsOn(g);
  const outer = new THREE.Group();
  outer.add(g);
  outer.userData.placeholder = true;
  return outer;
}

// Recibe los GLTF cargados y devuelve lo necesario para montar tablero, piezas y guerrero.
export function prepare(gltf, pack = INFIERNO) {
  const H = pack.heights;

  // Tablero: viene de pie (plano XY); se tumba, se centra y se escala a casillas de 1.
  const board = gltf.board.scene;
  board.rotation.x = -Math.PI / 2;
  const inner = new THREE.Group();
  inner.add(board);
  let box = boxOf(inner);
  const center = box.getCenter(new THREE.Vector3());
  board.position.x -= center.x;
  board.position.z -= center.z;
  // La cuadrícula ocupa ±0,756 del modelo original → 4 casillas a cada lado.
  const S = 4 / 0.756;
  inner.scale.setScalar(S);
  shadowsOn(inner);
  inner.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  // Altura de la superficie: rayos hacia abajo en varias casillas.
  inner.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const ys = [];
  for (const [x, z] of [[-2.5, -2.5], [2.5, 2.5], [-0.5, 0.5], [1.5, -1.5], [-3.5, 3.5], [3.5, -0.5]]) {
    ray.set(new THREE.Vector3(x, 50, z), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObject(inner, true)[0];
    if (hit) ys.push(hit.point.y);
  }
  ys.sort((a, b) => a - b);
  const surface = ys.length ? ys[Math.floor(ys.length / 2)] : boxOf(inner).max.y;
  inner.position.y = -surface;
  const boardRoot = new THREE.Group();
  boardRoot.add(inner);
  box = boxOf(boardRoot);

  // Piezas del set conjunto (ya separadas y centradas en su peana).
  const src = gltf.pieces.scene;
  const take = (name) => src.getObjectByName(name);
  const proto = {
    king: [normalize(gltf.king.scene, H.king)],
    queen: [normalize(take('queen').clone(), H.queen)],
    bishop: [normalize(take('bishop').clone(), H.bishop)],
    knight: [normalize(take('knight').clone(), H.knight)],
    rook: [makeRook(H.rook)],
    pawn: [1, 2, 3, 4, 5].map((i) => normalize(take('pawn' + i).clone(), H.pawn)),
  };
  Object.values(proto).flat().forEach(shadowsOn);
  // Piezas tal como estaban en el modelo conjunto, para la colección.
  const showcase = Object.keys(pack.layout).map((name) => {
    const o = take(name);
    return { name, obj: o ? normalize(o.clone(), pack.layoutHeights[name]) : null };
  });

  // Guerrero animado (rey sin peana).
  const warrior = gltf.kingAnim;
  const wbox = boxOf(warrior.scene);
  const wScale = pack.warriorHeight / (wbox.max.y - wbox.min.y);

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
    board: boardRoot,
    boardBox: box,
    heights: H,
    showcase,
    // Pieza lista para colocar: mira hacia +Z (las rojas se giran al colocarlas).
    piece(type, color, variant = 0) {
      const list = proto[type];
      const o = list[variant % list.length].clone(true);
      if (color === 'black') tint(o);
      o.userData.placeholder = list[0].userData.placeholder;
      return o;
    },
    kingBase(color = 'white') {
      const o = proto.king[0].clone(true);
      return color === 'black' ? tint(o) : o;
    },
    warrior(color = 'white') {
      const s = cloneSkinned(warrior.scene);
      s.scale.setScalar(wScale);
      s.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
      if (color === 'black') tint(s);
      const g = new THREE.Group();
      g.add(s);
      return { root: g, model: s, clips: warrior.animations };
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

function skyDome() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `uniform float uTime; varying vec3 vDir; ${NOISE}
      void main(){
        float h = vDir.y;
        vec3 top = vec3(0.018, 0.004, 0.006);
        vec3 mid = vec3(0.16, 0.025, 0.012);
        vec3 hor = vec3(0.62, 0.13, 0.03);
        vec3 c = mix(hor, mid, smoothstep(-0.02, 0.16, h));
        c = mix(c, top, smoothstep(0.12, 0.7, h));
        vec2 uv = vec2(atan(vDir.z, vDir.x)*2.0, h*6.0);
        float smoke = fbm(uv*1.4 + vec2(uTime*0.02, -uTime*0.01));
        c *= 0.65 + smoke*0.8;
        c += hor * pow(max(0.0, 1.0 - abs(h)*7.0), 3.0) * 0.5;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(120, 48, 24), mat);
  m.renderOrder = -1;
  return m;
}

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
        vec2 p = vW.xz*0.16;
        float flow = fbm(p + vec2(uTime*0.02, uTime*0.015));
        float n = fbm(p*2.2 - vec2(uTime*0.035, -uTime*0.025) + flow*0.8);
        float veins = 1.0 - smoothstep(0.0, 0.03, abs(n - 0.5));
        float pools = smoothstep(0.66, 0.78, flow);
        float pulse = 0.8 + 0.2*sin(uTime*1.3 + flow*9.0);
        vec3 crust = vec3(0.035, 0.01, 0.007) * (0.5 + flow);
        vec3 hot = mix(vec3(1.0, 0.2, 0.02), vec3(1.0, 0.62, 0.2), pools);
        vec3 c = mix(crust, hot*1.3*pulse, clamp(veins*0.9 + pools, 0.0, 1.0));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(260, 260).rotateX(-Math.PI / 2), mat);
  m.position.y = y;
  return m;
}

// Cordillera recortada contra el cielo rojo, en dos capas.
function mountains(y, radius, height, color, seed) {
  const n = 160;
  const pos = [];
  const idx = [];
  const rnd = (i) => { const s = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453; return s - Math.floor(s); };
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    let h = 0;
    for (let k = 1; k <= 5; k++) h += Math.abs(Math.sin(a * (k * 2 + seed) + rnd(k) * 6)) / k;
    h = height * (0.35 + h * 0.4 + rnd(i) * 0.12);
    const x = Math.cos(a) * radius, z = Math.sin(a) * radius;
    pos.push(x, y - 2, z, x, y + h, z);
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: true }));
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
export function buildWorld({ scene, renderer, quality, boardBox }) {
  const low = quality === 'low';
  scene.background = new THREE.Color('#140403');
  scene.fog = new THREE.FogExp2('#2a0805', 0.018);
  const lavaY = boardBox ? Math.min(-0.9, boardBox.min.y + (boardBox.max.y - boardBox.min.y) * 0.12) : -2;

  const sky = skyDome();
  const lava = lavaSea(lavaY);
  const far = mountains(lavaY, 78, 22, '#1d0605', 3);
  const near = mountains(lavaY, 48, 13, '#0b0202', 7);
  const sparks = embers(low ? 140 : 360, lavaY);
  scene.add(sky, lava, far, near, sparks);

  scene.add(new THREE.HemisphereLight('#ffc6a0', '#5a1206', 0.9));
  const key = new THREE.DirectionalLight('#ffe2c8', 2.6);
  key.position.set(5, 14, 8);
  key.castShadow = !low;
  key.shadow.mapSize.setScalar(Math.min(innerWidth, innerHeight) < 600 ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 2, far: 40 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key);
  const rim = new THREE.DirectionalLight('#ff4a1a', 2.2);
  rim.position.set(-6, 4, -10);
  scene.add(rim);
  const under = new THREE.PointLight('#ff5a14', 40, 18, 1.6);
  under.position.set(0, lavaY - 0.2, 0);
  scene.add(under);

  return {
    lavaY,
    update(dt, t) {
      sky.material.uniforms.uTime.value = t;
      lava.material.uniforms.uTime.value = t;
      sparks.userData.update(dt, t);
      under.intensity = 40 + Math.sin(t * 2.1) * 6 + Math.sin(t * 5.3) * 3;
    },
  };
}
