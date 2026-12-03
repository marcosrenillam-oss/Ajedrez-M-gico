import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { marbleTexture } from '../core/textures.js';
import { checker, flasher, isSmallScreen } from './common.js';

export default {
  id: 'marble',
  name: 'Mármol',
  blurb: 'Piedra pulida, oro viejo y luz de antorcha. El más realista.',
  mode: 'smooth',
  ui: { font: "'Cormorant Garamond', serif", weight: 600, bg: 'rgba(24,18,14,0.72)', fg: '#f1e6d2', dim: '#b8a68a', accent: '#d4a34c', radius: '2px' },
  build({ scene, renderer, clock }) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.35;
    scene.background = new THREE.Color('#110d0a');
    scene.fog = new THREE.Fog('#110d0a', 16, 40);

    const tex = {
      white: marbleTexture({ base: '#efebe4', vein: '#8d8a86', cloud: '#d9d2c6', seed: 3 }),
      black: marbleTexture({ base: '#151417', vein: '#b49a6a', cloud: '#2a2630', seed: 9, sharp: 9 }),
      sqLight: marbleTexture({ base: '#e8e1d4', vein: '#9c958a', cloud: '#d3c9b6', seed: 5, freq: 1.4, sharp: 14, warp: 0.5 }),
      sqDark: marbleTexture({ base: '#1d3a33', vein: '#cfc3a4', cloud: '#0f2621', seed: 12, freq: 1.2, sharp: 18, warp: 0.45 }),
    };
    const stone = (map, rough = 0.25) => new THREE.MeshPhysicalMaterial({ map, roughness: rough, clearcoat: 0.7, clearcoatRoughness: 0.18 });
    const pieceMat = { white: stone(tex.white), black: stone(tex.black, 0.2) };
    const gold = new THREE.MeshStandardMaterial({ color: '#c99a45', metalness: 1, roughness: 0.32 });

    const sq = (base) => (f, r) => {
      const t = base.clone();
      t.offset.set((f * 0.37) % 1, (r * 0.53) % 1);
      t.repeat.set(0.35, 0.35);
      t.needsUpdate = true;
      return stone(t, 0.18);
    };
    checker(scene, { light: sq(tex.sqLight), dark: sq(tex.sqDark), h: 0.16 });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.36, 9.4), new THREE.MeshStandardMaterial({ color: '#2a1a10', roughness: 0.45, metalness: 0.1 }));
    frame.position.y = -0.2;
    frame.receiveShadow = true;
    scene.add(frame);
    for (const [w, d, x, z] of [[8.3, 0.08, 0, 4.12], [8.3, 0.08, 0, -4.12], [0.08, 8.3, 4.12, 0], [0.08, 8.3, -4.12, 0]]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), gold);
      s.position.set(x, -0.015, z);
      scene.add(s);
    }
    const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 48), new THREE.MeshStandardMaterial({ color: '#1b1511', roughness: 0.85 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.38;
    floor.receiveShadow = true;
    scene.add(floor);

    // Columnas en penumbra y dos antorchas que parpadean.
    const colMat = new THREE.MeshStandardMaterial({ color: '#3a3029', roughness: 0.9 });
    const torches = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.4;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 14, 20), colMat);
      col.position.set(Math.cos(a) * 13, 6.6, Math.sin(a) * 13);
      scene.add(col);
      if (i % 4 === 1) {
        const l = new THREE.PointLight('#ff9a4a', 30, 18, 1.6);
        l.position.set(Math.cos(a) * 12, 3.2, Math.sin(a) * 12);
        const fire = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffb265' }));
        fire.position.copy(l.position);
        scene.add(l, fire);
        torches.push(l);
      }
    }

    const key = new THREE.SpotLight('#ffd6a8', 420, 40, 0.62, 0.65, 1.6);
    key.position.set(5, 15, 7);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(isSmallScreen() ? 1024 : 2048);
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = 0.02;
    scene.add(key);
    const rim = new THREE.DirectionalLight('#9db7ff', 0.9);
    rim.position.set(-8, 6, -10);
    scene.add(rim, new THREE.HemisphereLight('#4b5a78', '#1a120c', 0.5));

    const cloth = { white: new THREE.MeshStandardMaterial({ color: '#1f3d6b', roughness: 0.8 }), black: new THREE.MeshStandardMaterial({ color: '#7a1424', roughness: 0.8 }) };
    const steel = new THREE.MeshStandardMaterial({ color: '#dfe3e8', metalness: 1, roughness: 0.18 });
    const eyes = new THREE.MeshBasicMaterial({ color: '#050403' });
    const chip = new THREE.IcosahedronGeometry(0.075, 0);

    return {
      pieceMat,
      warriorScale: 1.45,
      warrior: {
        white: { armor: pieceMat.white, trim: gold, cloth: cloth.white, blade: steel, eyes },
        black: { armor: pieceMat.black, trim: gold, cloth: cloth.black, blade: steel, eyes },
      },
      fragment: { white: { geometry: chip, material: pieceMat.white, count: 80 }, black: { geometry: chip, material: pieceMat.black, count: 80 } },
      spark: { white: '#ffd9a0', black: '#ffc070' },
      impact: { white: '#e8d6b8', black: '#e8d6b8' },
      sparkSize: 0.12,
      flash: flasher(scene, clock, { white: '#ffcf8a', black: '#ff9f6a' }),
      update(dt, t) { torches.forEach((l, i) => { l.intensity = 26 + Math.sin(t * 13 + i * 3) * 3 + Math.sin(t * 7.3 + i) * 4; }); },
      dispose() { pmrem.dispose(); Object.values(tex).forEach((x) => x.dispose()); },
    };
  },
};
