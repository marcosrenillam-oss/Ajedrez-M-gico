// Portada: el propio tablero es el menú. Cada pieza abre una sección.
import * as THREE from 'three';
import { app, $, sheet, choice } from '../app.js';
import { burst } from '../core/fx.js';
import * as shop from './shop.js';
import * as prefs from './settings.js';

const ITEMS = [
  { id: 'shop', type: 'rook', label: 'Tienda' },
  { id: 'friend', type: 'queen', label: 'Con un amigo' },
  { id: 'play', type: 'king', label: 'Jugar', main: true },
  { id: 'collection', type: 'bishop', label: 'Colección' },
  { id: 'settings', type: 'knight', label: 'Ajustes' },
];

// Posiciones en el tablero según la forma de la pantalla.
const LAYOUT = {
  wide: { shop: [-3.1, 2.1], friend: [-1.6, 0.9], play: [0, 0.2], collection: [1.6, 0.9], settings: [3.1, 2.1] },
  tall: { play: [0, -2.4], friend: [-2.1, -0.2], collection: [2.1, -0.2], shop: [-2.1, 2.7], settings: [2.1, 2.7] },
};

let pieces = [];
let hovered = null;
let busy = false;
const v = new THREE.Vector3();

export function init() {
  const box = $('#menuLabels');
  box.innerHTML = ITEMS.map((it) => `<button type="button" class="mlabel${it.main ? ' main' : ''}" data-id="${it.id}">${it.label}</button>`).join('');
  box.addEventListener('click', (e) => {
    const b = e.target.closest('.mlabel');
    if (b) activate(b.dataset.id);
  });
}

export function enter(board) {
  busy = false;
  app.setYaw(0, true);
  $('#hint').textContent = 'Toca una pieza para empezar';
  const tall = innerHeight > innerWidth * 1.05;
  const layout = tall ? LAYOUT.tall : LAYOUT.wide;
  pieces = ITEMS.map((it) => {
    const p = board.makePiece(it.type, 'white');
    const [x, z] = layout[it.id];
    p.position.set(x, 0, z);
    p.rotation.y += it.type === 'knight' ? -0.6 : 0;
    p.userData.menu = it.id;
    p.userData.base = (it.main ? 1.9 : 1.6) * (tall ? 1.05 : 1);
    p.scale.setScalar(p.userData.base);
    board.scene.add(p);
    return p;
  });
  app.pickables = pieces;
  board.zoom = tall ? 0.86 : 0.92;
  $('#menuLabels').hidden = false;
  const labels = [...document.querySelectorAll('.mlabel')];
  // Las etiquetas siguen a sus piezas en pantalla; las piezas flotan un poco.
  app.hooks.add((dt, t) => {
    pieces.forEach((p, i) => {
      const lift = p === hovered ? 0.18 : 0;
      p.position.y += ((Math.sin(t * 1.3 + i) * 0.04 + lift) - p.position.y) * Math.min(1, dt * 6);
      v.copy(p.position).setY(-0.05).project(app.camera);
      const el = labels.find((l) => l.dataset.id === p.userData.menu);
      el.style.transform = `translate(-50%, 0) translate(${((v.x + 1) / 2) * innerWidth}px, ${((1 - v.y) / 2) * innerHeight + 6}px)`;
    });
  });
}

export function leave() {
  $('#menuLabels').hidden = true;
  hovered = null;
  document.body.style.cursor = '';
}

export function hover({ object }) {
  hovered = object?.userData.menu ? object : null;
  document.body.style.cursor = hovered ? 'pointer' : '';
}

export function tap({ object }) {
  if (object?.userData.menu) activate(object.userData.menu);
}

async function activate(id) {
  if (busy) return;
  const p = pieces.find((x) => x.userData.menu === id);
  const { clock, kit, scene } = app.current;
  busy = true;
  kit.flash?.(p.position.clone().setY(1.5), 'white', 1.2);
  burst(scene, clock, { origin: p.position.clone().setY(1), color: kit.spark.white, count: 70, speed: 2.5, up: 2, life: 0.8, size: kit.sparkSize, square: app.current.style.mode === 'voxel' });
  const y0 = p.rotation.y;
  await clock.tween(0.45, (t) => { p.position.y = Math.sin(t * Math.PI) * 0.6; p.rotation.y = y0 + t * Math.PI * 2; });
  busy = false;
  if (id === 'shop') shop.open();
  else if (id === 'collection') shop.open({ owned: true });
  else if (id === 'settings') prefs.open();
  else if (id === 'friend') app.show('game', { data: { vs: 'friend' } });
  else if (id === 'play') chooseLevel();
}

async function chooseLevel() {
  let level = localStorage.getItem('am-level') ?? 'normal';
  let side = localStorage.getItem('am-side') ?? 'w';
  const body = document.createElement('div');
  body.className = 'settings';
  body.append(
    choice('level', 'Dificultad', [['easy', 'Fácil'], ['normal', 'Normal'], ['hard', 'Difícil']], level, (x) => (level = x)),
    choice('side', 'Tus piezas', [['w', 'Blancas'], ['b', 'Negras']], side, (x) => (side = x)),
  );
  const go = await sheet({ title: 'Jugar contra la máquina', body, actions: [{ label: 'Empezar partida', value: 'go', primary: true }] });
  if (go !== 'go') return;
  try { localStorage.setItem('am-level', level); localStorage.setItem('am-side', side); } catch { /* sin almacenamiento */ }
  app.show('game', { data: { vs: 'ai', level, human: side } });
}
