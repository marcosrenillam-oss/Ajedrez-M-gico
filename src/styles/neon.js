import * as THREE from 'three';
import { checker, flasher, frame, hot, gridLines, bloomComposer, drift } from './common.js';
import { spriteTexture } from '../core/fx.js';

function sunTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 512);
  grd.addColorStop(0, '#ffe66b');
  grd.addColorStop(0.55, '#ff4fa3');
  grd.addColorStop(1, '#7a2bff');
  g.fillStyle = grd;
  g.beginPath(); g.arc(256, 256, 250, 0, Math.PI * 2); g.fill();
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 9; i++) { const y = 300 + i * 24; g.fillRect(0, y, 512, 4 + i * 1.6); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export default {
  id: 'neon',
  name: 'Neón',
  blurb: 'Cristal negro con contornos de luz, sobre una rejilla infinita al atardecer.',
  mode: 'smooth',
  ui: { font: "'Audiowide', sans-serif", weight: 400, bg: 'rgba(14,6,34,0.78)', fg: '#f3ecff', dim: '#a493d6', accent: '#3ff0ff', radius: '10px' },
  build({ scene, renderer, camera, clock }) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    scene.background = new THREE.Color('#0a0420');
    scene.fog = new THREE.Fog('#0a0420', 18, 60);

    const glass = new THREE.MeshPhysicalMaterial({ color: '#0b0a18', roughness: 0.05, metalness: 0.5, clearcoat: 1 });
    checker(scene, { light: new THREE.MeshPhysicalMaterial({ color: '#1b1440', roughness: 0.25, metalness: 0.3, clearcoat: 1 }), dark: glass, h: 0.2 });
    gridLines(scene, hot('#2be7ff', 1.3));
    frame(scene, { body: glass, trim: hot('#ff3fb4', 1.6) });

    const grid = new THREE.GridHelper(200, 100, new THREE.Color('#ff3fb4').multiplyScalar(0.9), new THREE.Color('#5a1fd0').multiplyScalar(0.8));
    grid.position.y = -1.2;
    grid.material.toneMapped = false;
    scene.add(grid);
    const sun = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.MeshBasicMaterial({ map: sunTexture(), transparent: true, fog: false, toneMapped: false, color: new THREE.Color(1.4, 1.4, 1.4) }));
    sun.position.set(0, 7, -48);
    scene.add(sun);
    const mtn = new THREE.Mesh(new THREE.ConeGeometry(9, 7, 4), new THREE.MeshBasicMaterial({ color: '#12072e' }));
    [[-22, -40], [20, -42], [-8, -46]].forEach(([x, z], i) => { const m = mtn.clone(); m.position.set(x, 2.2 - i, z); m.scale.setScalar(1 + i * 0.3); scene.add(m); });

    const key = new THREE.SpotLight('#b7a2ff', 140, 40, 0.6, 0.7, 1.5);
    key.position.set(-4, 14, 6);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(1024);
    scene.add(key, new THREE.AmbientLight('#4b2a8a', 0.8));
    const dust = drift(scene, { count: 80, area: 16, y0: -1, y1: 6, color: '#7ff6ff', size: 0.06, speed: 0.3, additive: true, map: spriteTexture(), glow: 1.2 });

    const edge = { white: new THREE.LineBasicMaterial({ color: new THREE.Color('#2be7ff').multiplyScalar(1.6), toneMapped: false }), black: new THREE.LineBasicMaterial({ color: new THREE.Color('#ff3fb4').multiplyScalar(1.6), toneMapped: false }) };
    const body = { white: new THREE.MeshPhysicalMaterial({ color: '#1d3a55', roughness: 0.15, metalness: 0.5, clearcoat: 1, emissive: '#06263a' }), black: new THREE.MeshPhysicalMaterial({ color: '#4a1238', roughness: 0.15, metalness: 0.5, clearcoat: 1, emissive: '#2a0620' }) };
    const composer = bloomComposer(renderer, scene, camera, 0.55, 0.35, 0.92);
    const cube = new THREE.BoxGeometry(0.07, 0.07, 0.07);
    return {
      pieceMat: body,
      composer,
      warriorScale: 1.5,
      warrior: {
        white: { armor: body.white, trim: hot('#2be7ff', 2.2), cloth: new THREE.MeshStandardMaterial({ color: '#10233a' }), blade: hot('#7ff6ff', 3.5), eyes: hot('#7ff6ff', 4) },
        black: { armor: body.black, trim: hot('#ff3fb4', 2.2), cloth: new THREE.MeshStandardMaterial({ color: '#2e0b26' }), blade: hot('#ff7ad0', 3.5), eyes: hot('#ff7ad0', 4) },
      },
      decoratePiece(group, inner, color) {
        group.add(new THREE.LineSegments(new THREE.EdgesGeometry(inner.geometry, 28), edge[color]));
      },
      fragment: { white: { geometry: cube, material: hot('#2be7ff', 2), count: 90 }, black: { geometry: cube, material: hot('#ff3fb4', 2), count: 90 } },
      spark: { white: '#2be7ff', black: '#ff3fb4' },
      impact: { white: '#7ff6ff', black: '#ff7ad0' },
      sparkSize: 0.14,
      flash: flasher(scene, clock, { white: '#2be7ff', black: '#ff3fb4' }),
      update(dt, t) { grid.position.z = (t * 1.5) % 2; dust(dt, t); },
      resize(w, h, pr) { composer.setPixelRatio(pr); composer.setSize(w, h); },
      dispose() { composer.dispose(); },
    };
  },
};
