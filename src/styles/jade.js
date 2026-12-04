import * as THREE from 'three';
import { checker, flasher, envMap, frame, drift, hot, isSmallScreen } from './common.js';
import { spriteTexture } from '../core/fx.js';
import { marbleTexture } from '../core/textures.js';

export default {
  id: 'jade',
  name: 'Jade',
  blurb: 'Jade blanco contra laca roja, en un jardín de noche con farolillos.',
  mode: 'smooth',
  ui: { font: "'Yuji Syuku', serif", weight: 400, bg: 'rgba(14,38,30,0.78)', fg: '#f4efe2', dim: '#a9c7b4', accent: '#e6b04a', radius: '3px' },
  build({ scene, renderer, clock }) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    envMap(renderer, scene, 0.4);
    scene.background = new THREE.Color('#0f1f1a');
    scene.fog = new THREE.Fog('#0f1f1a', 16, 40);

    const jadeTex = marbleTexture({ base: '#e6f1e4', vein: '#a9cfae', cloud: '#d3e8d0', seed: 4, freq: 1.1, sharp: 10, warp: 0.7 });
    const deepTex = marbleTexture({ base: '#2a6a4e', vein: '#7fc29a', cloud: '#225a42', seed: 8, freq: 0.9, sharp: 16, warp: 0.6 });
    const jadeWhite = new THREE.MeshPhysicalMaterial({ map: jadeTex, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.15, sheen: 0.5, sheenColor: '#d8ffe0' });
    const lacquer = new THREE.MeshPhysicalMaterial({ color: '#a51d16', roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 });
    const gold = new THREE.MeshStandardMaterial({ color: '#d4a640', metalness: 1, roughness: 0.3 });
    checker(scene, {
      light: new THREE.MeshPhysicalMaterial({ map: jadeTex, roughness: 0.25, clearcoat: 0.8 }),
      dark: new THREE.MeshPhysicalMaterial({ map: deepTex, roughness: 0.2, clearcoat: 0.8 }),
      h: 0.18,
    });
    frame(scene, { body: new THREE.MeshPhysicalMaterial({ color: '#5e0f0c', roughness: 0.3, clearcoat: 1 }), trim: gold });

    // Mesa baja lacada y farolillos flotando.
    const table = new THREE.Mesh(new THREE.BoxGeometry(13, 0.4, 13), new THREE.MeshPhysicalMaterial({ color: '#1b0d0b', roughness: 0.35, clearcoat: 1 }));
    table.position.y = -0.58;
    table.receiveShadow = true;
    scene.add(table);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(50, 40), new THREE.MeshStandardMaterial({ color: '#13261f', roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -2.4;
    scene.add(ground);
    const lanterns = [];
    const paper = hot('#ff5a2a', 1.4);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.3;
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), paper);
      body.scale.y = 1.25;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.12, 12), gold);
      cap.position.y = 0.58;
      const bot = cap.clone();
      bot.position.y = -0.58;
      g.add(body, cap, bot);
      g.position.set(Math.cos(a) * 9, 3.5 + Math.random() * 2, Math.sin(a) * 9);
      g.userData.base = g.position.y;
      scene.add(g);
      lanterns.push(g);
      if (i % 2 === 0) {
        const l = new THREE.PointLight('#ff8a4a', 18, 14, 1.6);
        g.add(l);
      }
    }

    const moon = new THREE.SpotLight('#cfe8ff', 260, 40, 0.6, 0.7, 1.5);
    moon.position.set(-5, 15, 6);
    moon.castShadow = true;
    moon.shadow.mapSize.setScalar(isSmallScreen() ? 1024 : 2048);
    moon.shadow.bias = -0.0003;
    scene.add(moon, new THREE.HemisphereLight('#6f8f9f', '#2a120c', 0.7));
    const petals = drift(scene, { count: 160, area: 20, y0: -2, y1: 9, color: '#ffb3c8', size: 0.13, speed: -0.5, sway: 0.9, map: spriteTexture() });

    const pieceMat = { white: jadeWhite, black: lacquer };
    const chip = new THREE.IcosahedronGeometry(0.075, 0);
    return {
      pieceMat,
      warriorScale: 1.45,
      warrior: {
        white: { armor: jadeWhite, trim: gold, cloth: new THREE.MeshStandardMaterial({ color: '#1f5e45', roughness: 0.6 }), blade: new THREE.MeshStandardMaterial({ color: '#eef2f4', metalness: 1, roughness: 0.15 }), eyes: new THREE.MeshBasicMaterial({ color: '#0b120f' }) },
        black: { armor: lacquer, trim: gold, cloth: new THREE.MeshStandardMaterial({ color: '#141010', roughness: 0.6 }), blade: new THREE.MeshStandardMaterial({ color: '#eef2f4', metalness: 1, roughness: 0.15 }), eyes: new THREE.MeshBasicMaterial({ color: '#0b0808' }) },
      },
      fragment: { white: { geometry: chip, material: jadeWhite, count: 80 }, black: { geometry: chip, material: lacquer, count: 80 } },
      spark: { white: '#f6e6a8', black: '#ffb08a' },
      impact: { white: '#ffd8e2', black: '#ffd8e2' },
      sparkSize: 0.12,
      flash: flasher(scene, clock, { white: '#ffe0a0', black: '#ff9a6a' }),
      update(dt, t) {
        lanterns.forEach((g, i) => { g.position.y = g.userData.base + Math.sin(t * 0.8 + i) * 0.25; g.rotation.y += dt * 0.2; });
        petals(dt, t);
      },
    };
  },
};
