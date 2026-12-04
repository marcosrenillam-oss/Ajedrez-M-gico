import * as THREE from 'three';
import { checker, flasher, sunShadows, isSmallScreen, envMap, frame } from './common.js';

export default {
  id: 'candy',
  name: 'Caramelo',
  blurb: 'Gominolas de menta y cereza sobre un tablero de chocolate y vainilla.',
  mode: 'smooth',
  ui: { font: "'Chewy', cursive", weight: 400, bg: 'rgba(122,44,84,0.78)', fg: '#fff6fb', dim: '#ffc9e2', accent: '#7ff0c8', radius: '20px' },
  build({ scene, renderer, clock }) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    envMap(renderer, scene, 0.5);
    scene.background = new THREE.Color('#f7a8c9');
    scene.fog = new THREE.Fog('#f7a8c9', 20, 46);

    const glossy = (color, extra = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08, ...extra });
    checker(scene, { light: glossy('#fbe7c4', { roughness: 0.5 }), dark: glossy('#5a2e1b', { roughness: 0.3 }), h: 0.22 });
    frame(scene, { body: glossy('#ff7fb0', { roughness: 0.6, clearcoat: 0.3 }), trim: glossy('#ffffff') });

    // Fideos de colores sobre el marco.
    const colors = ['#ffd84a', '#4ad9ff', '#ffffff', '#7ff0a0', '#ff5a7a', '#b48cff'];
    const sprinkle = new THREE.CapsuleGeometry(0.03, 0.12, 3, 6);
    const n = 260;
    const sp = new THREE.InstancedMesh(sprinkle, glossy('#ffffff'), n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      let x, z;
      do { x = (Math.random() - 0.5) * 9.2; z = (Math.random() - 0.5) * 9.2; } while (Math.abs(x) < 4.25 && Math.abs(z) < 4.25);
      q.setFromEuler(new THREE.Euler(Math.PI / 2, Math.random() * 6, 0));
      m.compose(new THREE.Vector3(x, -0.01, z), q, new THREE.Vector3(1, 1, 1));
      sp.setMatrixAt(i, m);
      sp.setColorAt(i, c.set(colors[i % colors.length]));
    }
    scene.add(sp);

    const plate = new THREE.Mesh(new THREE.CylinderGeometry(8, 8.3, 0.5, 64), glossy('#fff2f7', { roughness: 0.3 }));
    plate.position.y = -0.62;
    plate.receiveShadow = true;
    scene.add(plate);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 48), new THREE.MeshStandardMaterial({ color: '#ff9cc4', roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.88;
    floor.receiveShadow = true;
    scene.add(floor);

    // Piruletas y gominolas alrededor.
    const pops = [];
    [[-9.5, -4, '#ff4f7a'], [10, -6, '#4ad9ff'], [-10, 5, '#ffd84a'], [9.5, 4.5, '#7ff0a0']].forEach(([x, z, col], i) => {
      const g = new THREE.Group();
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4, 8), glossy('#ffffff'));
      stick.position.y = 2;
      const candy = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.42, 16, 40), glossy(col));
      candy.position.y = 4.5;
      const swirl = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.2, 12, 40), glossy('#ffffff'));
      swirl.position.y = 4.5;
      swirl.position.z = 0.25;
      g.add(stick, candy, swirl);
      g.position.set(x, -0.88, z);
      g.rotation.y = -Math.atan2(x, z) + Math.PI;
      g.traverse((o) => (o.castShadow = true));
      scene.add(g);
      pops.push(g);
      const drop = new THREE.Mesh(new THREE.SphereGeometry(0.6, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), glossy(colors[(i + 2) % colors.length], { transmission: 0.3, thickness: 0.5 }));
      drop.position.set(x * 0.85 + 1.2, -0.88, z * 0.8);
      drop.scale.y = 1.3;
      drop.castShadow = true;
      scene.add(drop);
    });

    const sun = new THREE.DirectionalLight('#fff3f8', 2.6);
    sun.position.set(-6, 13, 8);
    sunShadows(sun, 8, isSmallScreen() ? 1024 : 2048);
    scene.add(sun, new THREE.HemisphereLight('#ffe6f3', '#c65a8a', 1.0));

    const mint = glossy('#8ff2cf', { transmission: 0.25, thickness: 0.6, roughness: 0.15 });
    const cherry = glossy('#e3264f', { transmission: 0.2, thickness: 0.6, roughness: 0.15 });
    const pieceMat = { white: mint, black: cherry };
    const crumb = new THREE.SphereGeometry(0.06, 8, 6);
    return {
      pieceMat,
      warriorScale: 1.45,
      warrior: {
        white: { armor: mint, trim: glossy('#ffffff'), cloth: glossy('#ffd84a'), blade: glossy('#ff7fb0'), eyes: glossy('#3a1a2a') },
        black: { armor: cherry, trim: glossy('#ffffff'), cloth: glossy('#5a2e1b'), blade: glossy('#4ad9ff'), eyes: glossy('#3a1a2a') },
      },
      fragment: { white: { geometry: crumb, material: mint, count: 80 }, black: { geometry: crumb, material: cherry, count: 80 } },
      spark: { white: '#ffffff', black: '#fff0a8' },
      impact: { white: '#ffd84a', black: '#4ad9ff' },
      sparkSize: 0.14,
      flash: flasher(scene, clock, { white: '#fff0f8', black: '#ffd0e0' }),
      update(dt, t) { pops.forEach((g, i) => { g.children[1].rotation.z = t * 0.6 + i; g.children[2].rotation.z = t * 0.6 + i; }); },
    };
  },
};
