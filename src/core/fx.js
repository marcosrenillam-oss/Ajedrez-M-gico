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
    for (const tw of [...this.tweens]) {
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.d);
      tw.fn(tw.e(k), k);
      if (k >= 1) { this.tweens.splice(this.tweens.indexOf(tw), 1); tw.res(); }
    }
    // Los efectos que nacen dentro de otro (p. ej. un stream) entran en la lista nueva, no se pierden.
    const run = this.updaters;
    this.updaters = [];
    const keep = run.filter((fn) => fn(dt) !== false);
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

// Chispas/polvo: una nube de puntos que sale disparada y se apaga.
export function burst(scene, clock, { origin, color = '#fff', count = 80, speed = 3, up = 2, size = 0.09, life = 0.9, gravity = -4, square = false, additive = true, wind = null, spread = 0, opacity = 1 }) {
  const pos = new Float32Array(count * 3);
  const vel = [];
  for (let i = 0; i < count; i++) {
    pos.set([origin.x + (Math.random() - 0.5) * spread, origin.y + (Math.random() - 0.5) * spread, origin.z + (Math.random() - 0.5) * spread], i * 3);
    const dir = new THREE.Vector3().randomDirection();
    dir.y = Math.abs(dir.y) * 0.6 + 0.2;
    vel.push(dir.multiplyScalar(speed * (0.3 + Math.random())).add(new THREE.Vector3(0, up * Math.random(), 0)));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color, size, map: square ? null : spriteTexture(), transparent: true, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, sizeAttenuation: true,
  });
  const pts = new THREE.Points(geo, mat);
  scene.add(pts);
  let t = 0;
  clock.every((dt) => {
    t += dt;
    for (let i = 0; i < count; i++) {
      vel[i].y += gravity * dt;
      if (wind) vel[i].addScaledVector(wind, dt);
      vel[i].multiplyScalar(1 - 1.5 * dt);
      pos[i * 3] += vel[i].x * dt; pos[i * 3 + 1] += vel[i].y * dt; pos[i * 3 + 2] += vel[i].z * dt;
      if (pos[i * 3 + 1] < 0.02) { pos[i * 3 + 1] = 0.02; vel[i].y *= -0.3; }
    }
    geo.attributes.position.needsUpdate = true;
    mat.opacity = opacity * (1 - Math.min(1, t / life) ** 2);
    if (t >= life) { scene.remove(pts); geo.dispose(); mat.dispose(); return false; }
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
