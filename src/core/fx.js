import * as THREE from 'three';

export const ease = {
  linear: (t) => t,
  inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2),
  out: (t) => 1 - (1 - t) ** 3,
  in: (t) => t * t * t,
  outBack: (t) => { const c = 1.9; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; },
};

// Reloj de animaciones: tweens con promesa y actualizadores por fotograma.
export class Clockwork {
  constructor() { this.tweens = []; this.updaters = []; this.alive = true; }
  tween(d, fn, e = ease.inOut) {
    return new Promise((res) => { if (this.alive) this.tweens.push({ t: 0, d, fn, e, res }); });
  }
  wait(d) { return this.tween(d, () => {}); }
  every(fn) { this.updaters.push(fn); }
  update(dt) {
    // Los tweens que nacen durante la vuelta esperan al fotograma siguiente.
    const run = this.tweens;
    this.tweens = [];
    const live = [];
    for (const tw of run) {
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.d);
      tw.fn(tw.e(k), k);
      if (k >= 1) tw.res(); else live.push(tw);
    }
    this.tweens = live.concat(this.tweens);
    this.tick(dt);
  }
  tick(dt) {
    // Los efectos que nacen dentro de otro (p. ej. un stream) entran en la lista nueva, no se pierden.
    const ups = this.updaters;
    this.updaters = [];
    const keep = ups.filter((fn) => fn(dt) !== false);
    this.updaters = keep.concat(this.updaters);
  }
  stop() { this.alive = false; this.tweens = []; this.updaters = []; }
  reset() { this.tweens = []; this.updaters = []; }
}

let spriteTex;
export function spriteTexture() {
  if (spriteTex) return spriteTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.8)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  spriteTex = new THREE.CanvasTexture(c);
  spriteTex.colorSpace = THREE.SRGBColorSpace;
  return spriteTex;
}

// ---------- Partículas ----------
// Todas las chispas, el polvo y el humo comparten unas pocas nubes de puntos fijas (una por tipo
// de mezcla): un solo dibujo por tipo, sin crear geometrías ni materiales en cada efecto y sin
// basura para el recolector. Cada burst toma huecos libres y los devuelve al apagarse.
const POOL_SIZE = 4096;
const pools = new Map();
const _c = new THREE.Color();
function particleMaterial(additive, textured) {
  const m = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), map: { value: textured ? spriteTexture() : null }, scale: { value: 300 } },
    vertexShader: /* glsl */ `
      attribute vec4 tint; attribute float psize;
      uniform float scale;
      varying vec4 vTint;
      #include <fog_pars_vertex>
      void main() {
        vTint = tint;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = tint.a > 0.0 ? psize * (scale / -mvPosition.z) : 0.0;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      ${textured ? 'uniform sampler2D map;' : ''}
      varying vec4 vTint;
      #include <fog_pars_fragment>
      void main() {
        vec4 c = vTint;
        ${textured ? 'c *= texture2D(map, gl_PointCoord);' : ''}
        if (c.a < 0.003) discard;
        gl_FragColor = c;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    transparent: true, depthWrite: false, fog: true,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  return m;
}
function pool(scene, additive, textured) {
  const key = (additive ? 'a' : 'n') + (textured ? 't' : 's');
  let P = pools.get(key);
  if (!P) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(POOL_SIZE * 3), tint = new Float32Array(POOL_SIZE * 4), size = new Float32Array(POOL_SIZE);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('tint', new THREE.BufferAttribute(tint, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('psize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
    const mesh = new THREE.Points(geo, particleMaterial(additive, textured));
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    const _s = new THREE.Vector2();
    mesh.onBeforeRender = (renderer) => { mesh.material.uniforms.scale.value = renderer.getDrawingBufferSize(_s).y / 2; };
    P = { mesh, geo, pos, tint, size, vel: new Float32Array(POOL_SIZE * 3), free: [], top: 0, used: 0, dirty: false, frame: -1 };
    pools.set(key, P);
  }
  // Escena nueva (cambio de pantalla): lo que quedara encendido se apaga.
  if (P.mesh.parent !== scene) {
    scene.add(P.mesh);
    P.tint.fill(0); P.free.length = 0; P.top = 0; P.used = 0;
    P.geo.setDrawRange(0, 0);
    P.dirty = true;
  }
  return P;
}
function take(P) {
  if (P.free.length) { P.used++; return P.free.pop(); }
  if (P.top < POOL_SIZE) { P.used++; return P.top++; }
  return -1;
}
function give(P, i) {
  P.tint[i * 4 + 3] = 0;
  P.free.push(i);
  if (--P.used === 0) { P.top = 0; P.free.length = 0; }
}
// Se sube a la GPU una vez por fotograma, y solo hasta el último hueco en uso.
function flush(P) {
  if (!P.dirty) return;
  P.dirty = false;
  const g = P.geo;
  g.setDrawRange(0, P.top);
  for (const name of ['position', 'tint', 'psize']) {
    const a = g.attributes[name];
    a.clearUpdateRanges();
    a.addUpdateRange(0, P.top * a.itemSize);
    a.needsUpdate = true;
  }
}
export function flushParticles() { for (const P of pools.values()) flush(P); }

// Chispas/polvo: una nube de puntos que sale disparada y se apaga.
export function burst(scene, clock, { origin, color = '#fff', count = 80, speed = 3, up = 2, size = 0.09, life = 0.9, gravity = -4, square = false, additive = true, wind = null, spread = 0, opacity = 1 }) {
  const P = pool(scene, additive, !square);
  const slots = [];
  _c.set(color);
  const r = _c.r, g = _c.g, b = _c.b;
  for (let n = 0; n < count; n++) {
    const i = take(P);
    if (i < 0) break;
    slots.push(i);
    P.pos[i * 3] = origin.x + (Math.random() - 0.5) * spread;
    P.pos[i * 3 + 1] = origin.y + (Math.random() - 0.5) * spread;
    P.pos[i * 3 + 2] = origin.z + (Math.random() - 0.5) * spread;
    // Dirección al azar (como randomDirection) con la vertical siempre hacia arriba.
    const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, rr = Math.sqrt(1 - u * u);
    const k = speed * (0.3 + Math.random());
    P.vel[i * 3] = rr * Math.cos(th) * k;
    P.vel[i * 3 + 1] = (Math.abs(u) * 0.6 + 0.2) * k + up * Math.random();
    P.vel[i * 3 + 2] = rr * Math.sin(th) * k;
    P.tint[i * 4] = r; P.tint[i * 4 + 1] = g; P.tint[i * 4 + 2] = b; P.tint[i * 4 + 3] = opacity;
    P.size[i] = size;
  }
  if (!slots.length) return;
  P.dirty = true;
  const wx = wind?.x ?? 0, wy = wind?.y ?? 0, wz = wind?.z ?? 0;
  let t = 0;
  clock.every((dt) => {
    t += dt;
    const drag = 1 - 1.5 * dt;
    const a = opacity * (1 - Math.min(1, t / life) ** 2);
    const { pos, vel, tint } = P;
    for (const i of slots) {
      const j = i * 3;
      vel[j] = (vel[j] + wx * dt) * drag;
      vel[j + 1] = (vel[j + 1] + gravity * dt + wy * dt) * drag;
      vel[j + 2] = (vel[j + 2] + wz * dt) * drag;
      pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt;
      if (pos[j + 1] < 0.02) { pos[j + 1] = 0.02; vel[j + 1] *= -0.3; }
      tint[i * 4 + 3] = a;
    }
    P.dirty = true;
    if (t >= life) { for (const i of slots) give(P, i); return false; }
  });
}

// Fragmentos con física sencilla: rebotan en el tablero y se encogen.
export function shatter(scene, clock, { geometry, material, points, origin, push, scale = 1, life = 2.4, spin = 8, force = 1 }) {
  const n = points.length;
  const mesh = new THREE.InstancedMesh(geometry, material, n);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  const st = points.map((p) => {
    const out = new THREE.Vector3(p.x - origin.x, 0, p.z - origin.z).normalize().multiplyScalar((1.5 + Math.random() * 2) * force);
    const v = push.clone().multiplyScalar(2 + Math.random() * 3).add(out).add(new THREE.Vector3(0, (1.5 + Math.random() * 3.5) * force, 0));
    return {
      p: p.clone(), v,
      r: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
      w: new THREE.Vector3().randomDirection().multiplyScalar(spin * (0.5 + Math.random())),
      s: scale * (0.6 + Math.random() * 0.8),
    };
  });
  scene.add(mesh);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  let t = 0;
  const floor = 0.04;
  clock.every((dt) => {
    t += dt;
    const fade = t > life - 0.6 ? Math.max(0, (life - t) / 0.6) : 1;
    st.forEach((f, i) => {
      f.v.y -= 11 * dt;
      f.p.addScaledVector(f.v, dt);
      if (f.p.y < floor) { f.p.y = floor; f.v.y *= -0.35; f.v.x *= 0.6; f.v.z *= 0.6; f.w.multiplyScalar(0.6); }
      f.r.x += f.w.x * dt; f.r.y += f.w.y * dt; f.r.z += f.w.z * dt;
      q.setFromEuler(f.r);
      sc.setScalar(f.s * fade);
      m.compose(f.p, q, sc);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (t >= life) { scene.remove(mesh); mesh.dispose(); return false; }
  });
  return mesh;
}

// Puntos aleatorios dentro del volumen aproximado de una pieza.
export function volumePoints(center, height, radius, count) {
  const pts = [];
  for (let i = 0; i < count; i++) {
    const y = Math.random() * height;
    const r = radius * (1 - (y / height) * 0.5) * Math.sqrt(Math.random());
    const a = Math.random() * Math.PI * 2;
    pts.push(new THREE.Vector3(center.x + Math.cos(a) * r, y + 0.05, center.z + Math.sin(a) * r));
  }
  return pts;
}

// Brillo de borde (fresnel) que envuelve una malla.
export function glowMaterial(color, intensity = 1.4, power = 2.2) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, intensity: { value: intensity }, power: { value: power } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 color; uniform float intensity; uniform float power;
      varying vec3 vN; varying vec3 vV;
      void main(){
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), power);
        gl_FragColor = vec4(color * f * intensity, f);
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
}

// Onda expansiva sobre el tablero.
export function shockwave(scene, clock, { origin, color = '#fff', radius = 1.6, life = 0.55 }) {
  const geo = new THREE.RingGeometry(0.75, 1, 48).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(origin);
  m.scale.setScalar(0.1);
  scene.add(m);
  clock.tween(life, (t) => { m.scale.setScalar(0.1 + radius * t); mat.opacity = 0.9 * (1 - t); }, ease.out).then(() => { scene.remove(m); geo.dispose(); mat.dispose(); });
}
