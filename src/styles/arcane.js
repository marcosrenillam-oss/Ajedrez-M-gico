import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { checker, flasher } from './common.js';
import { runeCircleTexture } from '../core/textures.js';
import { glowMaterial, spriteTexture } from '../core/fx.js';

export default {
  id: 'arcane',
  name: 'Arcano',
  blurb: 'Obsidiana y oro sobre un círculo de runas. Brillos y magia por todas partes.',
  mode: 'smooth',
  ui: { font: "'Marcellus', serif", weight: 400, bg: 'rgba(16,10,40,0.7)', fg: '#efe6ff', dim: '#a99bd0', accent: '#ffcf6b', radius: '14px' },
  build({ scene, renderer, camera, clock }) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.9;
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.22;
    scene.background = new THREE.Color('#070518');
    scene.fog = new THREE.FogExp2('#0a0722', 0.028);

    const obsidian = new THREE.MeshPhysicalMaterial({ color: '#16111f', roughness: 0.08, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.05 });
    const gold = new THREE.MeshPhysicalMaterial({ color: '#d9b260', roughness: 0.28, metalness: 1, emissive: '#1a1002', emissiveIntensity: 1 });
    const pieceMat = { white: gold, black: obsidian };

    const moon = new THREE.MeshPhysicalMaterial({ color: '#4a4470', roughness: 0.3, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1, emissive: '#0c0820' });
    const glass = new THREE.MeshPhysicalMaterial({ color: '#0d0a18', roughness: 0.03, metalness: 0.4, clearcoat: 1 });
    checker(scene, { light: moon, dark: glass, h: 0.2 });

    const lineMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#8f6bff').multiplyScalar(2.2), toneMapped: false });
    for (let i = 0; i <= 8; i++) {
      const a = new THREE.Mesh(new THREE.BoxGeometry(8.04, 0.02, 0.025), lineMat);
      a.position.set(0, 0.005, i - 4);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.02, 8.04), lineMat);
      b.position.set(i - 4, 0.005, 0);
      scene.add(a, b);
    }
    const goldLine = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc65a').multiplyScalar(2.4), toneMapped: false });
    const edge = new THREE.Mesh(new THREE.TorusGeometry(6.1, 0.03, 8, 128), goldLine);
    edge.rotation.x = Math.PI / 2;
    edge.position.y = -0.2;
    scene.add(edge);
    const slab = new THREE.Mesh(new THREE.CylinderGeometry(6, 5.2, 0.6, 8), obsidian);
    slab.rotation.y = Math.PI / 8;
    slab.position.y = -0.5;
    scene.add(slab);

    const runeTex = runeCircleTexture('#b48cff');
    const runes = new THREE.Mesh(new THREE.PlaneGeometry(22, 22), new THREE.MeshBasicMaterial({ map: runeTex, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(1.6, 1.4, 2) }));
    runes.rotation.x = -Math.PI / 2;
    runes.position.y = -2.2;
    scene.add(runes);

    // Estrellas y ascuas que suben.
    const starGeo = new THREE.BufferGeometry();
    const sp = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) { const v = new THREE.Vector3().randomDirection().multiplyScalar(45 + Math.random() * 20); v.y = Math.abs(v.y) * 0.8 + 2; sp.set([v.x, v.y, v.z], i * 3); }
    starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#cfc4ff', size: 0.25, map: spriteTexture(), transparent: true, depthWrite: false, fog: false })));
    const N = 160;
    const ep = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) ep.set([(Math.random() - 0.5) * 14, Math.random() * 6 - 2, (Math.random() - 0.5) * 14], i * 3);
    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute('position', new THREE.BufferAttribute(ep, 3));
    const embers = new THREE.Points(emberGeo, new THREE.PointsMaterial({ color: new THREE.Color('#ffb85c').multiplyScalar(2), size: 0.09, map: spriteTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    scene.add(embers);

    const key = new THREE.SpotLight('#c9b6ff', 170, 40, 0.6, 0.7, 1.5);
    key.position.set(-4, 14, 6);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(1024);
    key.shadow.bias = -0.0003;
    scene.add(key);
    const warm = new THREE.DirectionalLight('#ffb36b', 1.2);
    warm.position.set(8, 4, -6);
    scene.add(warm, new THREE.AmbientLight('#3a2d6e', 0.6));

    const glow = { white: '#ffcf6b', black: '#a46bff' };
    const shellMat = { white: glowMaterial(glow.white, 0.55, 3), black: glowMaterial(glow.black, 1.2, 2.6) };
    const hot = (col, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), toneMapped: false });

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.7, 0.5, 0.92);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    const shard = new THREE.TetrahedronGeometry(0.09, 0);
    return {
      pieceMat,
      composer,
      warriorScale: 1.5,
      warrior: {
        white: { armor: gold, trim: hot('#ffd27a', 1.6), cloth: new THREE.MeshStandardMaterial({ color: '#3b1f6e', roughness: 0.6 }), blade: hot('#ffe2a0', 3), eyes: hot('#fff2c4', 4) },
        black: { armor: obsidian, trim: hot('#9b6bff', 1.8), cloth: new THREE.MeshStandardMaterial({ color: '#1a1030', roughness: 0.6 }), blade: hot('#c49bff', 3), eyes: hot('#d7b8ff', 4) },
      },
      decoratePiece(group, inner, color) {
        const s = new THREE.Mesh(inner.geometry, shellMat[color]);
        s.scale.set(1.05, 1.02, 1.05);
        group.add(s);
      },
      fragment: { white: { geometry: shard, material: gold, count: 90 }, black: { geometry: shard, material: obsidian, count: 90 } },
      spark: glow,
      impact: { white: '#ffd27a', black: '#b88aff' },
      sparkSize: 0.16,
      flash: flasher(scene, clock, glow),
      update(dt, t) {
        runes.rotation.z += dt * 0.05;
        edge.material.color.setRGB(2.4 + Math.sin(t * 2) * 0.4, 1.9, 0.9);
        for (let i = 0; i < N; i++) { ep[i * 3 + 1] += dt * (0.25 + (i % 7) * 0.05); if (ep[i * 3 + 1] > 5) ep[i * 3 + 1] = -2; }
        emberGeo.attributes.position.needsUpdate = true;
      },
      resize(w, h, pr) { composer.setPixelRatio(pr); composer.setSize(w, h); },
      dispose() { composer.dispose(); pmrem.dispose(); runeTex.dispose(); },
    };
  },
};
