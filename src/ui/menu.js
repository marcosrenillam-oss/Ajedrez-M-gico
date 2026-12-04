// Portada: el propio tablero es el menú. Cada pieza abre una sección.
import * as THREE from 'three';
import { app, $, sheet, choice } from '../app.js';
import { burst } from '../core/fx.js';
import * as shop from './shop.js';
import * as prefs from './settings.js';
import { savedGame } from './game.js';
import { sfx, buzz } from '../core/audio.js';

const ITEMS = [
  { id: 'shop', type: 'rook', label: 'Tienda' },
  { id: 'friend', type: 'queen', label: 'Con un amigo' },
  { id: 'play', type: 'king', label: 'Jugar', main: true },
  { id: 'collection', type: 'bishop', label: 'Colección' },
  { id: 'settings', type: 'knight', label: 'Ajustes' },
];

// Posiciones en el tablero según la forma de la pantalla.
const LAYOUT = {
  wide: { friend: [-2.75, -0.5], play: [0, -1.0], collection: [2.75, -0.5], shop: [-1.15, 2.8], settings: [1.15, 2.8] },
  tall: { play: [0, -2.9], friend: [-1.45, -0.6], collection: [1.45, -0.6], shop: [-1.45, 2.0], settings: [1.45, 2.0] },
  // Móviles muy alargados: más separación en profundidad para aprovechar el alto.
  slim: { play: [0, -3.3], friend: [-1.4, -0.75], collection: [1.4, -0.75], shop: [-1.4, 2.15], settings: [1.4, 2.15] },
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
  const tall = innerHeight > innerWidth * 1.05;
  const slim = innerHeight > innerWidth * 1.9;
  const layout = slim ? LAYOUT.slim : tall ? LAYOUT.tall : LAYOUT.wide;
  pieces = ITEMS.map((it) => {
    const p = board.makePiece(it.type, 'white');
    const [x, z] = layout[it.id];
    p.position.set(x, 0, z);
    p.rotation.y += it.type === 'knight' ? -0.6 : 0;
    p.userData.menu = it.id;
    p.userData.base = (it.main ? 1.9 : 1.6) * (slim ? 1.22 : tall ? 1.15 : 1);
    p.scale.setScalar(p.userData.base);
    board.scene.add(p);
    return p;
  });
  app.pickables = pieces;
  // En vertical se recorta el borde del tablero para que las piezas se vean más grandes.
  board.zoom = slim ? 0.5 : tall ? (innerHeight > innerWidth * 1.6 ? 0.56 : 0.66) : 0.9;
  $('#menuLabels').hidden = false;
  const labels = [...document.querySelectorAll('.mlabel')];
  // Las etiquetas siguen a sus piezas en pantalla; las piezas flotan un poco.
  app.hooks.add((dt, t) => {
    pieces.forEach((p, i) => {
      const lift = p === hovered ? 0.3 : 0;
      p.position.y += ((Math.sin(t * 1.3 + i) * 0.04 + lift) - p.position.y) * Math.min(1, dt * 16);
      const s = p.userData.base * (p === hovered ? 1.07 : 1);
      p.scale.setScalar(p.scale.x + (s - p.scale.x) * Math.min(1, dt * 16));
      v.set(p.position.x, 0, p.position.z + 0.4 * p.userData.base).project(app.camera);
      const el = labels.find((l) => l.dataset.id === p.userData.menu);
      el.style.transform = `translate(-50%, 0) translate(${((v.x + 1) / 2) * innerWidth}px, ${((1 - v.y) / 2) * innerHeight + 2}px)`;
    });
  });
}

export function leave() {
  $('#menuLabels').hidden = true;
  hovered = null;
  document.body.style.cursor = '';
}

export function hover({ object }) {
  const h = object?.userData.menu ? object : null;
  if (h && h !== hovered) sfx('hover');
  hovered = h;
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
  sfx('select');
  buzz(10);
  hovered = p;
  kit.flash?.(p.position.clone().setY(1.5), 'white', 1.2);
  burst(scene, clock, { origin: p.position.clone().setY(1), color: kit.spark.white, count: 70, speed: 2.5, up: 2, life: 0.8, size: kit.sparkSize, square: app.current.style.mode === 'voxel' });
  const y0 = p.rotation.y;
  await clock.tween(0.3, (t) => { p.position.y = Math.sin(t * Math.PI) * 0.5; p.rotation.y = y0 + t * Math.PI * 2; });
  busy = false;
  if (id === 'shop') shop.open();
  else if (id === 'collection') shop.open({ owned: true });
  else if (id === 'settings') prefs.open();
  else if (id === 'friend') resumeOr('friend', () => app.show('game', { data: { vs: 'friend' } }));
  else if (id === 'play') resumeOr('ai', chooseLevel);
}

// Si hay una partida a medias de este tipo, ofrece seguirla.
async function resumeOr(vs, fresh) {
  const s = savedGame(vs);
  if (!s) return fresh();
  const who = vs === 'ai' ? `contra la máquina (${{ easy: 'fácil', normal: 'normal', hard: 'difícil' }[s.level]})` : 'con un amigo';
  const n = Math.ceil(s.moves / 2);
  const v = await sheet({
    title: 'Tienes una partida a medias',
    text: `Partida ${who}, en la jugada ${n}.`,
    actions: [{ label: 'Empezar otra', value: 'new' }, { label: 'Continuar', value: 'go', primary: true }],
  });
  sfx('tap');
  if (v === 'go') app.show('game', { data: s });
  else if (v === 'new') fresh();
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
  sfx('tap');
  try { localStorage.setItem('am-level', level); localStorage.setItem('am-side', side); } catch { /* sin almacenamiento */ }
  app.show('game', { data: { vs: 'ai', level, human: side } });
}
