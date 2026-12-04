import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function checker(scene, { light, dark, h = 0.2, geo }) {
  const group = new THREE.Group();
  const g = geo ?? new THREE.BoxGeometry(1, h, 1);
  for (let f = 0; f < 8; f++)
    for (let r = 0; r < 8; r++) {
      const isLight = (f + r) % 2 === 1;
      const m = new THREE.Mesh(g, typeof (isLight ? light : dark) === 'function' ? (isLight ? light : dark)(f, r) : isLight ? light : dark);
      m.position.set(f - 3.5, -h / 2, 3.5 - r);
      m.receiveShadow = true;
      group.add(m);
    }
  scene.add(group);
  return group;
}

export function flasher(scene, clock, colors) {
  return (pos, color, power = 1) => {
    const l = new THREE.PointLight(colors[color], 0, 7, 1.6);
    l.position.copy(pos);
    scene.add(l);
    clock.tween(0.55, (t) => { l.intensity = 40 * power * (1 - t) ** 2; }, (t) => t).then(() => scene.remove(l));
  };
}

export function sunShadows(light, size = 7, res = 2048) {
  light.castShadow = true;
  const cam = light.shadow.camera;
  cam.left = cam.bottom = -size;
  cam.right = cam.top = size;
  cam.near = 1; cam.far = 50;
  light.shadow.mapSize.set(res, res);
  light.shadow.bias = -0.0004;
  light.shadow.normalBias = 0.02;
}

export const isSmallScreen = () => Math.min(innerWidth, innerHeight) < 600;

// Posprocesado con resplandor para los packs con luces mágicas.
export function bloomComposer(renderer, scene, camera, strength = 0.7, radius = 0.5, threshold = 0.9) {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), strength, radius, threshold));
  composer.addPass(new OutputPass());
  return composer;
}

// Material que brilla de verdad (ignora el tono de exposición y alimenta el resplandor).
export const hot = (col, k = 2) => new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), toneMapped: false });

// Partículas ambientales: nieve, ascuas, pétalos, fuegos fatuos…
export function drift(scene, { count = 150, area = 14, y0 = -1, y1 = 7, color = '#fff', size = 0.1, speed = 0.4, sway = 0.3, additive = false, map = null, glow = 1 }) {
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos.set([(Math.random() - 0.5) * area, y0 + Math.random() * (y1 - y0), (Math.random() - 0.5) * area], i * 3);
    seed[i] = Math.random() * 10;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color: new THREE.Color(color).multiplyScalar(glow), size, map, transparent: true, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: !additive,
  });
  scene.add(new THREE.Points(geo, mat));
  return (dt, t) => {
    for (let i = 0; i < count; i++) {
      const s = seed[i];
      pos[i * 3 + 1] += speed * dt * (0.6 + (s % 1));
      pos[i * 3] += Math.sin(t * 0.8 + s) * sway * dt;
      pos[i * 3 + 2] += Math.cos(t * 0.6 + s) * sway * dt;
      if (speed > 0 && pos[i * 3 + 1] > y1) pos[i * 3 + 1] = y0;
      if (speed < 0 && pos[i * 3 + 1] < y0) pos[i * 3 + 1] = y1;
    }
    geo.attributes.position.needsUpdate = true;
  };
}

export function envMap(renderer, scene, intensity = 0.3) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = intensity;
  pmrem.dispose();
}

// Marco del tablero: una losa con un filete fino.
export function frame(scene, { body, trim, size = 9.4, h = 0.36, y = -0.2 }) {
  const f = new THREE.Mesh(new THREE.BoxGeometry(size, h, size), body);
  f.position.y = y;
  f.receiveShadow = true;
  scene.add(f);
  if (trim) for (const [w, d, x, z] of [[8.3, 0.08, 0, 4.12], [8.3, 0.08, 0, -4.12], [0.08, 8.3, 4.12, 0], [0.08, 8.3, -4.12, 0]]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), trim);
    s.position.set(x, -0.015, z);
    scene.add(s);
  }
  return f;
}

// Líneas que separan las casillas (para packs luminosos).
export function gridLines(scene, mat, y = 0.005) {
  for (let i = 0; i <= 8; i++) {
    const a = new THREE.Mesh(new THREE.BoxGeometry(8.04, 0.02, 0.025), mat);
    a.position.set(0, y, i - 4);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.02, 8.04), mat);
    b.position.set(i - 4, y, 0);
    scene.add(a, b);
  }
}
