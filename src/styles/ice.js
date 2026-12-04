import * as THREE from 'three';
import { checker, flasher, sunShadows, isSmallScreen, envMap, frame, drift } from './common.js';
import { spriteTexture, glowMaterial } from '../core/fx.js';

export default {
  id: 'ice',
  name: 'Hielo',
  blurb: 'Piezas de hielo transparente sobre un glaciar, con nieve cayendo.',
  mode: 'smooth',
  ui: { font: "'Josefin Sans', sans-serif", weight: 600, bg: 'rgba(22,52,84,0.72)', fg: '#f2f9ff', dim: '#b5cde3', accent: '#8fdcff', radius: '6px' },
  build({ scene, renderer, clock }) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    envMap(renderer, scene, 0.6);
    scene.background = new THREE.Color('#5f8fb8');
    scene.fog = new THREE.Fog('#5f8fb8', 18, 44);

    const iceClear = new THREE.MeshPhysicalMaterial({ color: '#eef8ff', roughness: 0.08, transmission: 0.92, thickness: 0.6, ior: 1.31, attenuationColor: '#bfe6ff', attenuationDistance: 1.2 });
    const iceDeep = new THREE.MeshPhysicalMaterial({ color: '#2d6fb4', roughness: 0.12, transmission: 0.55, thickness: 0.8, ior: 1.31, attenuationColor: '#0d3a73', attenuationDistance: 0.5, clearcoat: 1 });
    const frost = new THREE.MeshPhysicalMaterial({ color: '#e4f0f8', roughness: 0.55, clearcoat: 0.4 });
    const glacier = new THREE.MeshPhysicalMaterial({ color: '#2f6497', roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.1 });
    checker(scene, { light: frost, dark: glacier, h: 0.2 });
    frame(scene, { body: new THREE.MeshStandardMaterial({ color: '#d9e9f4', roughness: 0.9 }), trim: new THREE.MeshStandardMaterial({ color: '#c9d6e2', metalness: 1, roughness: 0.2 }) });

    // Témpano bajo el tablero y carámbanos alrededor.
    const snow = new THREE.MeshStandardMaterial({ color: '#f4f8fb', roughness: 1, flatShading: true });
    const berg = new THREE.Mesh(new THREE.CylinderGeometry(7.4, 4.5, 3.5, 9, 2), snow);
    berg.position.y = -2.1;
    berg.receiveShadow = true;
    scene.add(berg);
    const water = new THREE.Mesh(new THREE.CircleGeometry(60, 48), new THREE.MeshPhysicalMaterial({ color: '#1d4a6e', roughness: 0.05, metalness: 0.2 }));
    water.rotation.x = -Math.PI / 2;
    water.position.y = -3.3;
    scene.add(water);
    const spikeGeo = new THREE.ConeGeometry(0.5, 3, 5);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + Math.random() * 0.2;
      const r = 6.6 + Math.random() * 0.8;
      const s = new THREE.Mesh(spikeGeo, Math.random() < 0.5 ? iceClear : glacier);
      const k = 0.4 + Math.random() * 0.9;
      s.scale.set(k, k * (0.8 + Math.random()), k);
      s.position.set(Math.cos(a) * r, -0.4 + s.scale.y * 1.2, Math.sin(a) * r);
      s.rotation.set((Math.random() - 0.5) * 0.4, Math.random() * 3, (Math.random() - 0.5) * 0.4);
      s.castShadow = true;
      scene.add(s);
    }

    const sun = new THREE.DirectionalLight('#fff6ea', 2.0);
    sun.position.set(6, 13, 8);
    sunShadows(sun, 8, isSmallScreen() ? 1024 : 2048);
    scene.add(sun, new THREE.HemisphereLight('#cfe9ff', '#3d5d7a', 0.9));
    const snowfall = drift(scene, { count: 400, area: 26, y0: -2, y1: 12, color: '#ffffff', size: 0.12, speed: -0.9, sway: 0.5, map: spriteTexture() });

    const pieceMat = { white: iceClear, black: iceDeep };
    const silver = new THREE.MeshStandardMaterial({ color: '#dfe8f0', metalness: 1, roughness: 0.15 });
    const shell = { white: glowMaterial('#bfefff', 0.5, 3), black: glowMaterial('#6fb8ff', 0.7, 3) };
    const shard = new THREE.TetrahedronGeometry(0.09, 0);
    return {
      pieceMat,
      warriorScale: 1.45,
      warrior: {
        white: { armor: iceClear, trim: silver, cloth: new THREE.MeshStandardMaterial({ color: '#9fd4f2', roughness: 0.7 }), blade: silver, eyes: new THREE.MeshBasicMaterial({ color: '#0e2a44' }) },
        black: { armor: iceDeep, trim: silver, cloth: new THREE.MeshStandardMaterial({ color: '#12305a', roughness: 0.7 }), blade: silver, eyes: new THREE.MeshBasicMaterial({ color: '#a8e6ff' }) },
      },
      decoratePiece(group, inner, color) {
        const s = new THREE.Mesh(inner.geometry, shell[color]);
        s.scale.set(1.04, 1.01, 1.04);
        group.add(s);
      },
      fragment: { white: { geometry: shard, material: iceClear, count: 80 }, black: { geometry: shard, material: iceDeep, count: 80 } },
      spark: { white: '#e8fbff', black: '#bfe4ff' },
      impact: { white: '#ffffff', black: '#ffffff' },
      sparkSize: 0.13,
      flash: flasher(scene, clock, { white: '#d8f4ff', black: '#9ccfff' }),
      update(dt, t) { snowfall(dt, t); },
    };
  },
};
