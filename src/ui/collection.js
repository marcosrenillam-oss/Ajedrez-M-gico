// Colección: el tablero con sus piezas, cada personaje de la luz frente a su rival de la
// sombra, y una partida simulada.
import * as THREE from 'three';
import { app, $ } from '../app.js';
import { sfx } from '../core/audio.js';

const VIEWS = {
  board: 'El tablero con los dos bandos en su sitio. Arrastra para girarlo.',
  pieces: 'Cada pieza de la luz frente a su rival de la sombra. Arrastra para girarlas.',
  sim: 'Partida simulada. De momento las piezas se deslizan con su magia; las animaciones de cada personaje llegarán después.',
};
const TYPES = [['king', 'Rey'], ['queen', 'Reina'], ['bishop', 'Alfil'], ['knight', 'Caballo'], ['rook', 'Torre'], ['pawn', 'Peón']];

let view = 'board';
let top = false;
let type = 'king';
let variant = 0;
let stage = null;

export function init() {
  $('#cBack').addEventListener('click', () => { sfx('tap'); app.show('home'); });
  for (const b of document.querySelectorAll('#coll [data-view]')) {
    b.addEventListener('click', () => {
      if (b.dataset.view === view) return;
      sfx('tap');
      app.show('collection', { data: { view: b.dataset.view } });
    });
  }
}

export function enter(board, data) {
  if (data?.view && VIEWS[data.view]) view = data.view;
  if (view !== 'board') top = false;
  board.silent = view !== 'sim';
  stage = new THREE.Group();
  board.scene.add(stage);
  const a = app.assets;
  a.board.visible = view !== 'pieces';
  if (view === 'pieces') {
    stage.add(dais());
    buildPieces(a);
  } else {
    board.setup();
    app.view = app.boardView('collection');
    if (view === 'sim') {
      board.silent = false;
      board.cinematic = true;
      board.play();
    }
  }
  app.view.top = top;
  app.controls.autoRotate = view !== 'sim';
  app.controls.autoRotateSpeed = 0.7;
  $('#coll').hidden = false;
  render();
}

export function leave() {
  $('#coll').hidden = true;
  app.assets.board.visible = true;
  app.controls.autoRotate = false;
  stage = null;
}

// Estrado de mármol con ribete dorado.
function dais() {
  const g = new THREE.Group();
  const marble = new THREE.MeshStandardMaterial({ color: '#e9e6df', roughness: 0.25, metalness: 0.05 });
  const dark = new THREE.MeshStandardMaterial({ color: '#15161c', roughness: 0.3 });
  const gold = new THREE.MeshStandardMaterial({ color: '#c49a48', metalness: 0.85, roughness: 0.3 });
  const step1 = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.9, 0.5, 48), dark);
  step1.position.y = -0.75;
  const step2 = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.3, 0.5, 48), marble);
  step2.position.y = -0.25;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.12, 0.05, 8, 96), gold);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.0;
  for (const m of [step1, step2]) m.receiveShadow = true;
  g.add(step1, step2, ring);
  return g;
}

function buildPieces(a) {
  const S = 1.6;
  const n = Math.max(a.variants(type, 'white'), a.variants(type, 'black'));
  variant %= n;
  // La variante se pide por columna: alfiles y caballos cambian a partir de la columna e.
  const col = type === 'bishop' || type === 'knight' ? (variant ? 5 : 2) : variant;
  const light = a.piece(type, 'white', col);
  const dark = a.piece(type, 'black', col);
  light.scale.setScalar(S);
  dark.scale.setScalar(S);
  light.position.set(-1.25, 0, 0);
  dark.position.set(1.25, 0, 0);
  light.rotation.y = 0.35;
  dark.rotation.y = -0.35;
  stage.add(light, dark);
  stage.userData.names = [a.name(type, 'white', light.userData.variant), a.name(type, 'black', dark.userData.variant)];
  frame(stage, [light, dark]);
}

// Encaja la cámara en los objetos dados.
function frame(root, objs = [root]) {
  const box = new THREE.Box3();
  root.updateMatrixWorld(true);
  for (const o of objs) box.expandByObject(o);
  const pts = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) pts.push(new THREE.Vector3(x, y, z));
  const c = box.getCenter(new THREE.Vector3());
  app.view = { points: pts, target: new THREE.Vector3(c.x, box.min.y + (box.max.y - box.min.y) * 0.45, c.z), polar: [1.2, 1.25], top: false };
}

function button(label, on, fn) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chip' + (on ? ' on' : '');
  b.setAttribute('aria-pressed', String(on));
  b.textContent = label;
  b.addEventListener('click', () => { sfx('tap'); fn(); });
  return b;
}

function render() {
  for (const b of document.querySelectorAll('#coll [data-view]')) {
    const on = b.dataset.view === view;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  }
  const names = stage?.userData.names;
  $('#cNote').textContent = view === 'pieces' && names ? `${names[0]} (${app.pack.sides.w.label}) frente a ${names[1]} (${app.pack.sides.b.label}).` : VIEWS[view];
  const extra = $('#cExtra');
  extra.replaceChildren();
  if (view === 'board') {
    extra.append(button('Vista desde arriba', top, () => {
      top = !top;
      app.view.top = top;
      app.controls.autoRotate = !top;
      app.relayout(false);
      render();
    }));
  }
  if (view === 'pieces') {
    const row = document.createElement('div');
    row.className = 'chips';
    for (const [id, label] of TYPES) row.append(button(label, type === id, () => { type = id; variant = 0; app.show('collection', { data: { view: 'pieces' } }); }));
    extra.append(row);
    const a = app.assets;
    if (Math.max(a.variants(type, 'white'), a.variants(type, 'black')) > 1) {
      extra.append(button('Ver otra', false, () => { variant++; app.show('collection', { data: { view: 'pieces' } }); }));
    }
  }
  if (view === 'sim') {
    extra.append(button('Reiniciar', false, () => app.show('collection', { data: { view: 'sim' } })));
  }
  extra.hidden = !extra.children.length;
}
