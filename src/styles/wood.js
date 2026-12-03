import * as THREE from 'three';
import { checker, flasher, sunShadows, isSmallScreen } from './common.js';

export default {
  id: 'wood',
  name: 'Madera',
  blurb: 'Juguete tallado a mano, con facetas y luz cálida de tarde.',
  mode: 'faceted',
  ui: { font: "'Fredoka', sans-serif", weight: 500, bg: 'rgba(40,64,62,0.78)', fg: '#fdf3e1', dim: '#c3d6cf', accent: '#ffb547', radius: '22px' },
  build({ scene, renderer, clock }) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    scene.background = new THREE.Color('#8cc3bc');
    scene.fog = new THREE.Fog('#8cc3bc', 20, 44);

    const flat = (color, rough = 0.75) => new THREE.MeshStandardMaterial({ color, roughness: rough, flatShading: true });
    const maple = flat('#ecc88e');
    const walnut = flat('#7a4a28');
    checker(scene, { light: maple, dark: walnut, h: 0.22 });

    const frame = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 6.6, 0.4, 4, 1), flat('#4b2c17', 0.6));
    frame.rotation.y = Math.PI / 4;
    frame.position.y = -0.25;
    frame.receiveShadow = frame.castShadow = true;
    scene.add(frame);

    // Mesa facetada con un poco de relieve irregular.
    const tg = new THREE.PlaneGeometry(60, 60, 30, 30);
    const p = tg.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, (Math.random() - 0.5) * 0.12);
    tg.computeVertexNormals();
    const table = new THREE.Mesh(tg, flat('#2f5f58', 0.95));
    table.rotation.x = -Math.PI / 2;
    table.position.y = -0.45;
    table.receiveShadow = true;
    scene.add(table);

    // Atrezo de juguete: una vela y unos libros.
    const book = (x, z, rot, col, h) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(2.2, h, 1.5), flat(col));
      b.position.set(x, -0.45 + h / 2, z);
      b.rotation.y = rot;
      b.castShadow = b.receiveShadow = true;
      scene.add(b);
      return b;
    };
    book(-8.5, -4, 0.3, '#2f5d8a', 0.4); book(-8.4, -4.1, 0.1, '#b8473b', 0.35).position.y += 0.4; book(-8.6, -3.9, 0.45, '#e2b04a', 0.3).position.y += 0.78;
    const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.32, 1.4, 7), flat('#f4ead2'));
    candle.position.set(7.8, 0.25, -5);
    candle.castShadow = true;
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.35, 5), new THREE.MeshBasicMaterial({ color: '#ffcf5a' }));
    flame.position.set(7.8, 1.15, -5);
    const candleLight = new THREE.PointLight('#ffb247', 12, 12, 1.8);
    candleLight.position.set(7.8, 1.5, -5);
    scene.add(candle, flame, candleLight);

    const sun = new THREE.DirectionalLight('#ffd6a0', 3.2);
    sun.position.set(-9, 11, 6);
    sunShadows(sun, 8, isSmallScreen() ? 1024 : 2048);
    sun.shadow.radius = 4;
    scene.add(sun, new THREE.HemisphereLight('#bfe3e0', '#6b4226', 1.1));

    const pieceMat = { white: flat('#f3e3c2', 0.6), black: flat('#3a2214', 0.55) };
    const brass = new THREE.MeshStandardMaterial({ color: '#d9a443', metalness: 0.8, roughness: 0.35, flatShading: true });
    const splinter = new THREE.BoxGeometry(0.035, 0.035, 0.16);
    return {
      pieceMat,
      warriorScale: 1.45,
      warrior: {
        white: { armor: pieceMat.white, trim: brass, cloth: flat('#3f7d4e'), blade: flat('#e3e8ec', 0.3), eyes: flat('#20150e') },
        black: { armor: pieceMat.black, trim: brass, cloth: flat('#7b3f8c'), blade: flat('#e3e8ec', 0.3), eyes: flat('#20150e') },
      },
      fragment: { white: { geometry: splinter, material: pieceMat.white, count: 90, scale: 1.2 }, black: { geometry: splinter, material: pieceMat.black, count: 90, scale: 1.2 } },
      spark: { white: '#ffe2a0', black: '#ffc9a0' },
      impact: { white: '#e8c58f', black: '#e8c58f' },
      sparkSize: 0.13,
      flash: flasher(scene, clock, { white: '#ffd27a', black: '#ffb07a' }),
      update(dt, t) { flame.scale.y = 1 + Math.sin(t * 11) * 0.12; candleLight.intensity = 11 + Math.sin(t * 9) * 1.5; },
    };
  },
};
