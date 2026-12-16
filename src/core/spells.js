// Efectos de los hechizos: rayos, escudos, columnas de luz, remolinos, ceniza y humo.
// Todo usa materiales básicos aditivos (ya compilados al cargar), así no hay tirones.
import * as THREE from 'three';
import { ease, burst, glowMaterial } from './fx.js';

const additive = (color, opacity = 1) => new THREE.MeshBasicMaterial({
  color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
});

// Rayo de varita de `from` a `to`. jag > 0 lo quiebra en zigzag. Devuelve una promesa al apagarse.
export function beam(scene, clock, { from, to, color, width = 0.045, jag = 0, life = 0.4, grow = 0.12 }) {
  const n = jag ? 9 : 2;
  const pts = [];
  const d = to.clone().sub(from);
  const side = new THREE.Vector3(-d.z, 0, d.x).normalize();
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const p = from.clone().addScaledVector(d, t);
    if (jag && i > 0 && i < n - 1) p.addScaledVector(side, (i % 2 ? 1 : -1) * jag * (0.6 + Math.random() * 0.6)).y += (Math.random() - 0.5) * jag;
    pts.push(p);
  }
  const path = new THREE.CurvePath();
  for (let i = 0; i < pts.length - 1; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
  const core = new THREE.Mesh(new THREE.TubeGeometry(path, jag ? 48 : 8, width * 0.45, 6, false), additive('#ffffff', 1));
  const halo = new THREE.Mesh(new THREE.TubeGeometry(path, jag ? 48 : 8, width, 8, false), additive(color, 0.75));
  const g = new THREE.Group();
  g.add(halo, core);
  scene.add(g);
  const len = core.geometry.index.count;
  const lenH = halo.geometry.index.count;
  return clock.tween(life, (_, raw) => {
    const k = Math.min(1, raw * life / grow);
    core.geometry.setDrawRange(0, Math.ceil(len * k / 3) * 3);
    halo.geometry.setDrawRange(0, Math.ceil(lenH * k / 3) * 3);
    const f = raw > 0.6 ? 1 - (raw - 0.6) / 0.4 : 1;
    const flick = 0.75 + Math.random() * 0.25;
    core.material.opacity = f * flick;
    halo.material.opacity = 0.75 * f * flick;
  }, ease.linear).then(() => {
    scene.remove(g);
    for (const m of [core, halo]) { m.geometry.dispose(); m.material.dispose(); }
  });
}

// Cúpula de escudo que crece desde un punto. onRadius(r) avisa del radio en cada fotograma.
export function dome(scene, clock, { origin, color, from = 0.3, to = 2, life = 0.7, onRadius }) {
  const mat = glowMaterial(color, 2.2, 1.6);
  const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), mat);
  const fill = new THREE.Mesh(shell.geometry, additive(color, 0.12));
  fill.material.side = THREE.DoubleSide;
  const g = new THREE.Group();
  g.add(shell, fill);
  g.position.copy(origin);
  scene.add(g);
  return clock.tween(life, (t, raw) => {
    const r = from + (to - from) * t;
    g.scale.setScalar(r);
    const f = raw > 0.7 ? 1 - (raw - 0.7) / 0.3 : 1;
    mat.uniforms.intensity.value = 2.2 * f;
    fill.material.opacity = 0.12 * f;
    onRadius?.(r);
  }, ease.out).then(() => {
    scene.remove(g);
    shell.geometry.dispose(); mat.dispose(); fill.material.dispose();
  });
}

// Columna de luz vertical (ascensión, coronación).
export function column(scene, clock, { origin, color, height = 4, radius = 0.45, life = 1.2 }) {
  const geo = new THREE.CylinderGeometry(radius, radius * 1.3, height, 24, 1, true).translate(0, height / 2, 0);
  const mat = glowMaterial(color, 1.8, 1.2);
  mat.side = THREE.DoubleSide;
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(origin);
  scene.add(m);
  return clock.tween(life, (_, raw) => {
    const f = raw < 0.2 ? raw / 0.2 : 1 - (raw - 0.2) / 0.8;
    mat.uniforms.intensity.value = 1.8 * f;
    m.scale.set(1 + raw * 0.3, 0.3 + Math.min(1, raw * 3) * 0.7, 1 + raw * 0.3);
  }, ease.linear).then(() => { scene.remove(m); geo.dispose(); mat.dispose(); });
}

// Emite partículas durante un tiempo con una función que decide dónde y cómo.
export function stream(scene, clock, { life = 1, every = 0.05, emit }) {
  let t = 0, acc = 0;
  clock.every((dt) => {
    t += dt; acc += dt;
    while (acc >= every) { acc -= every; emit(Math.min(1, t / life)); }
    return t < life;
  });
}

// Humo oscuro (no aditivo) que sube y se lleva el viento.
export function smoke(scene, clock, { origin, color = '#121318', count = 14, size = 0.5, up = 0.8, wind = null, life = 1.4, speed = 0.5, spread = 0.2 }) {
  // Pocas partículas grandes y muy transparentes: se funden en una nube en vez de verse como bolitas.
  burst(scene, clock, { origin, color, count, speed, up, gravity: 0.6, life, size: size * 2.2, additive: false, wind, spread, opacity: 0.32 });
}
