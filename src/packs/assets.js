// Carga de modelos GLB (comprimidos con meshopt) con progreso conjunto.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();

// files: { clave: 'ruta.glb' }. onProgress recibe un número de 0 a 1.
export async function loadModels(files, onProgress = () => {}) {
  const keys = Object.keys(files);
  const done = Object.fromEntries(keys.map((k) => [k, 0]));
  const total = Object.fromEntries(keys.map((k) => [k, 1]));
  const report = () => {
    const sum = keys.reduce((s, k) => s + Math.min(1, done[k] / total[k]), 0);
    onProgress(sum / keys.length);
  };
  const out = {};
  await Promise.all(keys.map(async (k) => {
    const url = files[k];
    if (!cache.has(url)) {
      cache.set(url, new Promise((res, rej) => loader.load(url, res, (e) => {
        if (e.total) { done[k] = e.loaded; total[k] = e.total; report(); }
      }, rej)));
    }
    out[k] = await cache.get(url);
    done[k] = total[k];
    report();
  }));
  return out;
}

// Material con el tono girado (para el bando rival): misma textura, otro color.
export function hueShifted(material, hue, { lift = 0 } = {}) {
  const m = material.clone();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uHue = { value: hue };
    sh.uniforms.uLift = { value: lift };
    sh.fragmentShader = `uniform float uHue; uniform float uLift;
vec3 hueShift(vec3 c, float a){ const vec3 k = vec3(0.57735); float ca = cos(a); return c*ca + cross(k,c)*sin(a) + k*dot(k,c)*(1.0-ca); }
` + sh.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb = max(hueShift(diffuseColor.rgb, uHue), 0.0) * (1.0 + uLift);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance = max(hueShift(totalEmissiveRadiance, uHue), 0.0);');
  };
  m.customProgramCacheKey = () => `hue${hue}:${lift}`;
  return m;
}

export function meshesOf(root) {
  const list = [];
  root.traverse((o) => o.isMesh && list.push(o));
  return list;
}

export function boxOf(obj) {
  obj.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(obj);
}


// Un solo GLB, con caché (para los personajes que se cargan en segundo plano).
export function loadGLB(url) {
  if (!cache.has(url)) cache.set(url, loader.loadAsync(url));
  return cache.get(url);
}
