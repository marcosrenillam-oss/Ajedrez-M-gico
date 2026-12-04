// Colección: escaparate en 3D de cada pack. De momento solo existe «Infierno».
import * as THREE from 'three';
import { app, $ } from '../app.js';
import { sfx } from '../core/audio.js';

const VIEWS = {
  set: 'El set completo tal como lo diseñaste. Arrastra para girarlo.',
  board: 'El tablero de runas con las piezas de los dos bandos. Las azules son las mismas piezas con el color girado.',
  pieces: 'Cada pieza con su peana (como está en el tablero) y en la forma que toma al moverse.',
  sim: 'Partida simulada: cada pieza se transforma, se mueve, ataca y vuelve a ser pieza.',
};
const TYPES = [['king', 'Rey'], ['queen', 'Reina'], ['bishop', 'Alfil'], ['knight', 'Caballo'], ['rook', 'Torre'], ['pawn', 'Peón']];
const ABOUT = {
  king: 'Se convierte en guerrero: avanza con paso pesado, sin prisa, y derriba de una patada.',
  queen: 'Se convierte en reina infernal: avanza con su paso propio, levanta a su rival sin tocarlo y lo estampa contra el suelo.',
  bishop: 'Se convierte en hechicero: corre por las diagonales y lanza una bola de fuego desde lejos.',
  knight: 'Se convierte en jinete y recorre su «L» en dos saltos al galope, por encima de las demás piezas.',
  rook: 'No tiene animación: crece, se desliza y aplasta a su rival.',
  pawn: 'Se convierte en demonio: marcha al frente y gira con su espada en llamas para golpear.',
};
const CLIPS = [['Walking', 'Caminar'], ['Running', 'Correr'], ['attack', 'Ataque']];

let view = 'set';
let top = false;
let color = 'white';
let type = 'king';
let clipName = 'Walking';
let stage = null;
let warrior = null;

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
  if (data?.view) view = data.view;
  if (view !== 'board' && view !== 'set') top = false;
  board.silent = view !== 'sim';
  stage = new THREE.Group();
  board.scene.add(stage);
  const a = app.assets;
  a.board.visible = view === 'board' || view === 'sim';
  if (view === 'board' || view === 'sim') {
    board.setup();
    app.view = app.boardView('collection');
    if (view === 'sim') {
      board.silent = false;
      board.cinematic = true;
      board.play();
    }
  } else {
    stage.add(pedestal());
    if (view === 'set') buildSet(a);
    else buildPieces(a, board);
  }
  app.view.top = top;
  app.controls.autoRotate = view !== 'sim';
  app.controls.autoRotateSpeed = 0.8;
  $('#coll').hidden = false;
  render();
}

export function leave() {
  $('#coll').hidden = true;
  app.assets.board.visible = true;
  app.controls.autoRotate = false;
  warrior = null;
  stage = null;
}

// Peana de roca volcánica con un aro de lava.
function pedestal() {
  const g = new THREE.Group();
  const rock = new THREE.MeshStandardMaterial({ color: '#24140f', roughness: 0.95, flatShading: true });
  const geo = new THREE.CylinderGeometry(3.3, 3.9, 1.4, 28, 3);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < 0.69) { const k = 1 + (Math.sin(i * 12.9898) * 0.5 + 0.5) * 0.08; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  }
  geo.computeVertexNormals();
  const body = new THREE.Mesh(geo, rock);
  body.position.y = -0.7;
  body.receiveShadow = true;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.32, 0.05, 8, 80), new THREE.MeshStandardMaterial({ color: '#1a0603', emissive: '#ff5a14', emissiveIntensity: 2.4 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.005;
  g.add(body, ring);
  return g;
}

function buildSet(a) {
  const S = 3; // misma escala para todas: se respetan las proporciones originales
  const L = a.pack.layout;
  const grp = new THREE.Group();
  for (const { name, obj } of a.showcase) {
    if (!obj) continue;
    const o = obj.clone(true);
    o.position.set(L[name][0] * S, 0, L[name][1] * S);
    o.scale.setScalar(S);
    grp.add(o);
  }
  stage.add(grp);
  frame(grp);
}

function buildPieces(a, board) {
  const S = 1.5;
  const left = a.piece(type, color, type === 'pawn' ? 0 : 0);
  left.scale.setScalar(S);
  left.position.set(-1.1, 0, 0);
  stage.add(left);
  const f = a.form(type, color);
  let right;
  if (f) {
    right = f.root;
    const role = a.roles[type];
    if (role.warrior) {
      const mixer = new THREE.AnimationMixer(f.model);
      warrior = { ...f, mixer };
      board.clock.every((dt) => { if (warrior?.mixer !== mixer) return false; mixer.update(dt); });
    } else {
      warrior = null;
    }
  } else {
    // Sin forma animada: la misma pieza, ya crecida.
    right = a.piece(type, color);
    right.userData.grow = a.roles[type]?.grow ?? 1.3;
    warrior = null;
  }
  right.scale.setScalar(S * (right.userData.grow ?? 1));
  right.position.set(1.1 * (right.userData.grow ?? 1), 0, 0.1);
  stage.add(right);
  if (warrior) playClip(warrior.clips[clipName] ? clipName : 'Walking');
  frame(stage, [left, right]);
}

function playClip(name) {
  if (!warrior) return;
  clipName = name;
  const clip = warrior.clips[name];
  if (!clip) return;
  warrior.mixer.stopAllAction();
  const act = warrior.mixer.clipAction(clip);
  act.reset().setLoop(THREE.LoopRepeat, Infinity).play();
  if (name === 'attack') act.timeScale = a2speed(warrior.type);
}

const a2speed = (t) => app.assets.roles[t]?.attack?.speed ?? 1;

// Encaja la cámara en los objetos dados.
function frame(root, objs = [root]) {
  const box = new THREE.Box3();
  root.updateMatrixWorld(true);
  for (const o of objs) box.expandByObject(o);
  const pts = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) pts.push(new THREE.Vector3(x, y, z));
  const c = box.getCenter(new THREE.Vector3());
  app.view = { points: pts, target: new THREE.Vector3(c.x, box.min.y + (box.max.y - box.min.y) * 0.42, c.z), polar: [1.15, 1.2], top: false };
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
  $('#cNote').textContent = view === 'pieces' ? `${VIEWS.pieces} ${ABOUT[type]}` : VIEWS[view];
  const extra = $('#cExtra');
  extra.replaceChildren();
  if (view === 'set' || view === 'board') {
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
    for (const [id, label] of TYPES) row.append(button(label, type === id, () => { type = id; app.show('collection', { data: { view: 'pieces' } }); }));
    extra.append(row);
    if (warrior) for (const [id, label] of CLIPS) if (warrior.clips[id]) extra.append(button(label, clipName === id, () => { playClip(id); render(); }));
    extra.append(button(color === 'white' ? 'Ver azul' : 'Ver rojo', false, () => {
      color = color === 'white' ? 'black' : 'white';
      app.show('collection', { data: { view: 'pieces' } });
    }));
  }
  if (view === 'sim') {
    extra.append(button('Reiniciar', false, () => app.show('collection', { data: { view: 'sim' } })));
  }
  extra.hidden = !extra.children.length;
}
