import * as THREE from 'three';
import { flasher, sunShadows, isSmallScreen } from './common.js';

export default {
  id: 'voxel',
  name: 'Vóxel',
  blurb: 'Todo hecho de cubos: un mundo de bloques en 3D, con píxeles visibles.',
  mode: 'voxel',
  pixelScale: 0.5,
  ui: { font: "'Pixelify Sans', sans-serif", weight: 600, bg: 'rgba(30,42,70,0.82)', fg: '#fff7e0', dim: '#b9c6e6', accent: '#ffcf3f', radius: '0px' },
  build({ scene, renderer, clock }) {
    renderer.toneMapping = THREE.NoToneMapping;
    scene.background = new THREE.Color('#86c9f2');
    scene.fog = new THREE.Fog('#86c9f2', 20, 46);

    const cube = new THREE.BoxGeometry(1, 1, 1);
    const std = () => new THREE.MeshLambertMaterial({ color: '#ffffff' });
    const c = new THREE.Color();
    const m = new THREE.Matrix4();

    // Tablero: cada casilla son 3×3 bloques con ligera variación de tono.
    const tiles = [];
    for (let f = 0; f < 8; f++)
      for (let r = 0; r < 8; r++)
        for (let i = 0; i < 3; i++)
          for (let j = 0; j < 3; j++) tiles.push([f - 3.5 + (i - 1) / 3, 3.5 - r + (j - 1) / 3, (f + r) % 2 === 1]);
    const top = new THREE.InstancedMesh(cube, std(), tiles.length);
    tiles.forEach(([x, z, light], i) => {
      m.makeScale(1 / 3, 0.25, 1 / 3).setPosition(x, -0.125, z);
      top.setMatrixAt(i, m);
      const k = 0.92 + Math.random() * 0.08;
      top.setColorAt(i, c.set(light ? '#f2dfb4' : '#6e4a2e').multiplyScalar(k));
    });
    top.receiveShadow = true;
    scene.add(top);

    // Isla flotante bajo el tablero.
    const cells = [];
    const S = 0.5;
    for (let x = -9; x <= 9; x += S)
      for (let z = -9; z <= 9; z += S) {
        const d = Math.hypot(x, z) + Math.sin(x * 1.3) * 0.5 + Math.cos(z * 1.1) * 0.5;
        if (d > 8.6) continue;
        const onBoard = Math.abs(x) < 4.2 && Math.abs(z) < 4.2;
        const depth = Math.max(1, Math.round((8.6 - d) * 0.9 + Math.random() * 1.5));
        for (let k = 0; k < depth; k++) {
          const y = -0.25 - S / 2 - k * S;
          let col = k === 0 ? (onBoard ? '#8a6a48' : '#5fb84a') : k < 3 ? '#8b5a34' : '#7c7f86';
          if (k === 0 && !onBoard && Math.random() < 0.15) col = '#4fa63d';
          cells.push([x, y + (k === 0 && !onBoard ? S * 0.5 - 0.125 : 0), z, col]);
        }
      }
    const island = new THREE.InstancedMesh(cube, std(), cells.length);
    cells.forEach(([x, y, z, col], i) => {
      m.makeScale(S, S, S).setPosition(x, y, z);
      island.setMatrixAt(i, m);
      island.setColorAt(i, c.set(col).multiplyScalar(0.9 + Math.random() * 0.1));
    });
    island.receiveShadow = true;
    scene.add(island);

    // Árboles y nubes de bloques.
    const deco = [];
    const tree = (x, z, h) => {
      for (let k = 0; k < h; k++) deco.push([x, 0.25 + k * S, z, '#7a4f2c']);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = 0; k < 2; k++)
        if (!(Math.abs(i) + Math.abs(j) === 2 && k === 1)) deco.push([x + i * S, 0.25 + (h + k) * S, z + j * S, k ? '#58b544' : '#3f9a35']);
      deco.push([x, 0.25 + (h + 2) * S, z, '#58b544']);
    };
    tree(-6.5, -3.5, 3); tree(6, -5, 4); tree(-5.5, 5.5, 2); tree(6.8, 3, 3);
    const decoMesh = new THREE.InstancedMesh(cube, std(), deco.length);
    deco.forEach(([x, y, z, col], i) => { m.makeScale(S, S, S).setPosition(x, y, z); decoMesh.setMatrixAt(i, m); decoMesh.setColorAt(i, c.set(col)); });
    decoMesh.castShadow = decoMesh.receiveShadow = true;
    scene.add(decoMesh);

    const clouds = new THREE.Group();
    const cloudMat = new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.92 });
    for (let n = 0; n < 6; n++) {
      const g = new THREE.Group();
      for (let k = 0; k < 6; k++) {
        const b = new THREE.Mesh(cube, cloudMat);
        b.scale.set(1 + Math.random() * 1.5, 0.6, 1 + Math.random());
        b.position.set(k * 0.9 - 2, Math.random() * 0.3, Math.random() * 1.2);
        g.add(b);
      }
      g.position.set(-25 + n * 9, 6 + Math.random() * 4, -14 - Math.random() * 10);
      clouds.add(g);
    }
    scene.add(clouds);

    const sun = new THREE.DirectionalLight('#fff4d6', 2.4);
    sun.position.set(7, 14, 6);
    sunShadows(sun, 9, isSmallScreen() ? 1024 : 2048);
    scene.add(sun, new THREE.HemisphereLight('#cfe9ff', '#6f5a3c', 1.3));

    const pieceMat = {
      white: new THREE.MeshLambertMaterial({ color: '#f6ecd6' }),
      black: new THREE.MeshLambertMaterial({ color: '#33395c' }),
    };
    const flat = (col) => new THREE.MeshLambertMaterial({ color: col });
    const vox = new THREE.BoxGeometry(0.075, 0.075, 0.075);
    return {
      pieceMat,
      warriorScale: 1.45,
      warrior: {
        white: { armor: flat('#eef1f5'), trim: flat('#ffc933'), cloth: flat('#2f6fd6'), blade: flat('#cfe8ff'), eyes: flat('#1b1b26') },
        black: { armor: flat('#3d4466'), trim: flat('#ffc933'), cloth: flat('#d83a3a'), blade: flat('#cfe8ff'), eyes: flat('#ff5a3a') },
      },
      fragment: { white: { geometry: vox, material: pieceMat.white }, black: { geometry: vox, material: pieceMat.black } },
      spark: { white: '#fff3a8', black: '#ffd0a0' },
      impact: { white: '#ffffff', black: '#ffffff' },
      sparkSize: 0.11,
      flash: flasher(scene, clock, { white: '#fff1b0', black: '#ffb38a' }),
      update(dt) { clouds.children.forEach((g) => { g.position.x += dt * 0.4; if (g.position.x > 30) g.position.x = -30; }); },
    };
  },
};
