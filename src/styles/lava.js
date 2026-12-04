import * as THREE from 'three';
import { checker, flasher, envMap, frame, drift, hot, gridLines, bloomComposer } from './common.js';
import { spriteTexture, glowMaterial } from '../core/fx.js';
import { marbleTexture } from '../core/textures.js';

export default {
  id: 'lava',
  name: 'Volcán',
  blurb: 'Ceniza contra basalto, sobre un mar de lava que no para de hervir.',
  mode: 'smooth',
  ui: { font: "'Metamorphous', serif", weight: 400, bg: 'rgba(36,12,8,0.76)', fg: '#ffe9d6', dim: '#d19a7a', accent: '#ff7a2f', radius: '4px' },
  build({ scene, renderer, camera, clock }) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    envMap(renderer, scene, 0.15);
    scene.background = new THREE.Color('#1c0806');
    scene.fog = new THREE.FogExp2('#2a0b06', 0.03);

    const ash = new THREE.MeshStandardMaterial({ color: '#b9aea4', roughness: 0.85 });
    const basalt = new THREE.MeshPhysicalMaterial({ color: '#1e1816', roughness: 0.35, clearcoat: 0.5 });
    checker(scene, { light: new THREE.MeshStandardMaterial({ color: '#6d625c', roughness: 0.9 }), dark: new THREE.MeshStandardMaterial({ color: '#211a18', roughness: 0.6 }), h: 0.2 });
    gridLines(scene, hot('#ff5a14', 2.2));
    frame(scene, { body: basalt, trim: hot('#ff8a2a', 2) });

    // Mar de lava con textura que se desplaza.
    const lavaTex = marbleTexture({ base: '#a81f05', vein: '#ffd36a', cloud: '#ff6a14', seed: 21, freq: 2.2, sharp: 3, warp: 1.6, size: 256 });
    lavaTex.repeat.set(4, 4);
    const lava = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshBasicMaterial({ map: lavaTex, color: new THREE.Color(1.5, 1.5, 1.5), toneMapped: false }));
    lava.rotation.x = -Math.PI / 2;
    lava.position.y = -2.4;
    scene.add(lava);
    const rock = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 5, 2.4, 7, 1), new THREE.MeshStandardMaterial({ color: '#191311', roughness: 0.95, flatShading: true }));
    rock.position.y = -1.4;
    scene.add(rock);

    const glowLight = new THREE.PointLight('#ff5a1a', 80, 30, 1.4);
    glowLight.position.set(0, -1.5, 0);
    const key = new THREE.SpotLight('#ffcaa0', 220, 40, 0.6, 0.7, 1.5);
    key.position.set(4, 14, 7);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(1024);
    key.shadow.bias = -0.0003;
    scene.add(glowLight, key, new THREE.HemisphereLight('#5a2a1c', '#ff4a10', 0.7));
    const embers = drift(scene, { count: 200, area: 18, y0: -2, y1: 8, color: '#ff8a2a', size: 0.12, speed: 1.1, sway: 0.6, additive: true, map: spriteTexture(), glow: 2.5 });

    const ashPiece = new THREE.MeshStandardMaterial({ color: '#d4cbc2', roughness: 0.7, emissive: '#3a1405', emissiveIntensity: 1 });
    const pieceMat = { white: ashPiece, black: basalt };
    const shell = { white: glowMaterial('#ffb36b', 0.6, 2.6), black: glowMaterial('#ff3d0a', 1.4, 2.2) };
    const composer = bloomComposer(renderer, scene, camera, 0.75, 0.5, 0.88);
    const chip = new THREE.IcosahedronGeometry(0.08, 0);
    const iron = new THREE.MeshStandardMaterial({ color: '#3b302c', metalness: 0.9, roughness: 0.4 });
    return {
      pieceMat,
      composer,
      warriorScale: 1.5,
      warrior: {
        white: { armor: ashPiece, trim: iron, cloth: new THREE.MeshStandardMaterial({ color: '#6b1d0e', roughness: 0.8 }), blade: hot('#ffb347', 2.6), eyes: hot('#ffd08a', 3) },
        black: { armor: basalt, trim: iron, cloth: new THREE.MeshStandardMaterial({ color: '#160d0b', roughness: 0.8 }), blade: hot('#ff4a12', 3), eyes: hot('#ff5a1a', 4) },
      },
      decoratePiece(group, inner, color) {
        const s = new THREE.Mesh(inner.geometry, shell[color]);
        s.scale.set(1.05, 1.02, 1.05);
        group.add(s);
      },
      fragment: { white: { geometry: chip, material: ashPiece, count: 80 }, black: { geometry: chip, material: basalt, count: 80 } },
      spark: { white: '#ffb36b', black: '#ff5a1a' },
      impact: { white: '#ffc27a', black: '#ff6a2a' },
      sparkSize: 0.15,
      flash: flasher(scene, clock, { white: '#ffb36b', black: '#ff4a12' }),
      update(dt, t) {
        lavaTex.offset.x += dt * 0.01;
        lavaTex.offset.y += dt * 0.006;
        glowLight.intensity = 70 + Math.sin(t * 1.7) * 15;
        embers(dt, t);
      },
      resize(w, h, pr) { composer.setPixelRatio(pr); composer.setSize(w, h); },
      dispose() { composer.dispose(); },
    };
  },
};
