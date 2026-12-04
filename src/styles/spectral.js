import * as THREE from 'three';
import { checker, flasher, envMap, frame, drift, hot, bloomComposer, isSmallScreen } from './common.js';
import { spriteTexture, glowMaterial } from '../core/fx.js';
import { marbleTexture } from '../core/textures.js';

export default {
  id: 'spectral',
  name: 'Espectral',
  blurb: 'Hueso contra fantasmas, en un cementerio con niebla y luna llena.',
  mode: 'smooth',
  ui: { font: "'IM Fell English', serif", weight: 400, bg: 'rgba(10,26,22,0.8)', fg: '#e8f2e6', dim: '#93b3a3', accent: '#7dffb8', radius: '2px' },
  build({ scene, renderer, camera, clock }) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    envMap(renderer, scene, 0.2);
    scene.background = new THREE.Color('#0c1614');
    scene.fog = new THREE.FogExp2('#122420', 0.035);

    const stoneTex = marbleTexture({ base: '#7d857e', vein: '#3c443f', cloud: '#5e6a62', seed: 31, freq: 3, sharp: 12, warp: 1.4, size: 256 });
    checker(scene, {
      light: new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.9 }),
      dark: new THREE.MeshStandardMaterial({ color: '#1d2522', roughness: 0.85 }),
      h: 0.2,
    });
    frame(scene, { body: new THREE.MeshStandardMaterial({ color: '#2a2f2b', roughness: 0.95 }), trim: new THREE.MeshStandardMaterial({ color: '#4c5a50', metalness: 0.7, roughness: 0.5 }) });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(50, 40), new THREE.MeshStandardMaterial({ color: '#16211d', roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.38;
    ground.receiveShadow = true;
    scene.add(ground);

    // Lápidas torcidas y una luna enorme.
    const tombMat = new THREE.MeshStandardMaterial({ color: '#59625b', roughness: 0.95 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.random() * 0.3;
      const r = 7.5 + Math.random() * 3;
      const g = new THREE.Group();
      const slab = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.1, 0.22), tombMat);
      slab.position.y = 0.55;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.22, 16, 1, false, 0, Math.PI), tombMat);
      top.rotation.set(Math.PI / 2, 0, -Math.PI / 2);
      top.position.y = 1.1;
      g.add(slab, top);
      g.position.set(Math.cos(a) * r, -0.38, Math.sin(a) * r);
      g.rotation.set((Math.random() - 0.5) * 0.3, -a + Math.PI / 2, (Math.random() - 0.5) * 0.3);
      g.traverse((o) => (o.castShadow = true));
      scene.add(g);
    }
    const moon = new THREE.Mesh(new THREE.CircleGeometry(5, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color('#e9f6e4').multiplyScalar(1.3), fog: false, toneMapped: false }));
    moon.position.set(14, 16, -40);
    moon.lookAt(0, 0, 0);
    scene.add(moon);

    const key = new THREE.DirectionalLight('#cfe8dc', 1.8);
    key.position.set(8, 14, -6);
    key.castShadow = true;
    const cam = key.shadow.camera;
    cam.left = cam.bottom = -8; cam.right = cam.top = 8;
    key.shadow.mapSize.setScalar(isSmallScreen() ? 1024 : 2048);
    key.shadow.bias = -0.0004;
    const ghostLight = new THREE.PointLight('#5dffa8', 25, 16, 1.5);
    ghostLight.position.set(0, 2.5, -2);
    scene.add(key, ghostLight, new THREE.HemisphereLight('#4f6f66', '#0b0f0d', 0.8));
    const wisps = drift(scene, { count: 90, area: 16, y0: -0.3, y1: 5, color: '#5dffa8', size: 0.22, speed: 0.35, sway: 0.8, additive: true, map: spriteTexture(), glow: 1.6 });

    const bone = new THREE.MeshStandardMaterial({ color: '#e7dcc0', roughness: 0.65 });
    const ghost = new THREE.MeshPhysicalMaterial({ color: '#7dffb8', emissive: '#1f8a55', emissiveIntensity: 0.6, roughness: 0.3, transparent: true, opacity: 0.55, depthWrite: false });
    const shell = { white: glowMaterial('#f4e9c8', 0.25, 3), black: glowMaterial('#5dffa8', 1.6, 2) };
    const composer = bloomComposer(renderer, scene, camera, 0.8, 0.6, 0.85);
    const chip = new THREE.IcosahedronGeometry(0.07, 0);
    const iron = new THREE.MeshStandardMaterial({ color: '#3a403c', metalness: 0.8, roughness: 0.45 });
    return {
      pieceMat: { white: bone, black: ghost },
      composer,
      warriorScale: 1.5,
      warrior: {
        white: { armor: bone, trim: iron, cloth: new THREE.MeshStandardMaterial({ color: '#3c3328', roughness: 0.9 }), blade: iron, eyes: hot('#ffcf7a', 3) },
        black: { armor: ghost, trim: hot('#5dffa8', 1.4), cloth: ghost, blade: hot('#9dffd0', 3), eyes: hot('#c8ffe4', 4) },
      },
      decoratePiece(group, inner, color) {
        const s = new THREE.Mesh(inner.geometry, shell[color]);
        s.scale.set(1.05, 1.02, 1.05);
        group.add(s);
      },
      fragment: { white: { geometry: chip, material: bone, count: 80 }, black: { geometry: chip, material: hot('#5dffa8', 1.6), count: 80 } },
      spark: { white: '#f4e9c8', black: '#5dffa8' },
      impact: { white: '#c8ffe4', black: '#c8ffe4' },
      sparkSize: 0.15,
      flash: flasher(scene, clock, { white: '#f4e9c8', black: '#5dffa8' }),
      update(dt, t) { wisps(dt, t); ghostLight.intensity = 22 + Math.sin(t * 2.3) * 6; },
      resize(w, h, pr) { composer.setPixelRatio(pr); composer.setSize(w, h); },
      dispose() { composer.dispose(); stoneTex.dispose(); },
    };
  },
};
