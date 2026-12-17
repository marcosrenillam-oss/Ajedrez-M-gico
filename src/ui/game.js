// Partida de ajedrez: reglas, turnos, marcas en el tablero, máquina y final de partida.
import * as THREE from 'three';
import { Chess } from 'chess.js';
import { squarePos } from '../core/squares.js';
import { settings, recordResult } from '../store.js';
import { app, $, sheet, toast } from '../app.js';
import { sfx, buzz } from '../core/audio.js';

const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const GLYPH = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛' };
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const LEVEL = { easy: 'fácil', normal: 'normal', hard: 'difícil' };

let g = null; // { chess, vs, level, human, over }
let busy = false;
let selected = null;
let marks = null;
let worker = null;
let thinkingToken = 0;
let pressInfo = null;
let dragPiece = null;

// Partida a medias: se guarda tras cada jugada y se puede retomar desde el menú.
const SAVE = 'am-game-v1';
export function savedGame(vs) {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE));
    return d && (!vs || d.vs === vs) ? d : null;
  } catch { return null; }
}
function persist() {
  try {
    if (!g || g.over || g.chess.history().length === 0) localStorage.removeItem(SAVE);
    else localStorage.setItem(SAVE, JSON.stringify({ vs: g.vs, level: g.level, human: g.human, pgn: g.chess.pgn(), moves: g.chess.history().length }));
  } catch { /* sin almacenamiento */ }
}
const canPlay = () => g && !g.over && !busy && !isAiTurn();

const side = (c) => app.pack.sides[c].name;
const isAiTurn = () => g.vs === 'ai' && g.chess.turn() !== g.human;

export function init() {
  // Opciones recogidas tras el botón de tres rayas.
  const more = $('#gMore'), list = $('#gbtns');
  const openMenu = (on) => { list.hidden = !on; more.setAttribute('aria-expanded', String(on)); };
  more.addEventListener('click', (e) => { e.stopPropagation(); openMenu(list.hidden); });
  list.addEventListener('click', (e) => { if (e.target.closest('button')) openMenu(false); });
  addEventListener('pointerdown', (e) => { if (!list.hidden && !e.target.closest('.gmenu')) openMenu(false); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') openMenu(false); });
  $('#gMenu').addEventListener('click', leaveGame);
  $('#gUndo').addEventListener('click', undo);
  $('#gFlip').addEventListener('click', () => app.setYaw(app.yaw === 0 ? Math.PI : 0));
  $('#gResign').addEventListener('click', resign);
}

function newGame(data) {
  const chess = new Chess();
  if (data.pgn) {
    try { chess.loadPgn(data.pgn); } catch { /* partida guardada dañada: se empieza de cero */ }
  }
  g = { chess, vs: data.vs, level: data.level ?? 'normal', human: data.human ?? 'w', over: false };
  persist();
}

// ---------- Entrar / salir ----------
export function enter(board, data) {
  if (data || !g) newGame(data ?? { vs: 'friend' });
  busy = false;
  selected = null;
  pressInfo = null;
  dragPiece = null;
  thinkingToken++;
  worker ??= new Worker(new URL('../ai.worker.js', import.meta.url), { type: 'module' });
  board.setupFen(g.chess.fen());
  // Ritmo normal algo por debajo del tiempo real (punto medio pedido); «Rápidas» casi el doble.
  board.timeScale = settings.duels === 'fast' ? 1.7 : 0.88;
  board.animated = settings.duels !== 'off';
  board.silent = false;
  board.cinematic = true; // la cámara se acerca a cada jugada
  app.view = app.boardView('game');
  buildMarks(board);
  app.setYaw(viewYawFor(g.chess.turn()), true);
  $('#hud').hidden = false;
  refresh();
  if (!g.over && isAiTurn()) askAi();
}

export function leave() {
  $('#hud').hidden = true;
  thinkingToken++;
}

function viewYawFor(turn) {
  if (g.vs === 'ai') return g.human === 'w' ? 0 : Math.PI;
  if (!settings.flip) return 0;
  return turn === 'w' ? 0 : Math.PI;
}

function leaveGame() {
  sfx('tap');
  persist();
  if (!g.over && g.chess.history().length > 0) toast('Partida guardada. Puedes seguirla desde el menú.');
  app.show('home');
}

// ---------- Marcas sobre el tablero ----------
function buildMarks(board) {
  const accent = new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#d4a34c');
  const mat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const flat = (geo) => { geo.rotateX(-Math.PI / 2); return geo; };
  const group = new THREE.Group();
  board.scene.add(group);
  const sq = flat(new THREE.PlaneGeometry(0.96, 0.96));
  marks = {
    group,
    sel: new THREE.Mesh(sq, mat(accent, 0.55)),
    last: [new THREE.Mesh(sq, mat('#ffd76a', 0.28)), new THREE.Mesh(sq, mat('#ffd76a', 0.28))],
    check: new THREE.Mesh(sq, mat('#ff2a2a', 0.6)),
    dot: flat(new THREE.CircleGeometry(0.15, 24)),
    ring: flat(new THREE.RingGeometry(0.36, 0.46, 32)),
    tmat: mat(accent, 0.75),
    targets: [],
  };
  marks.hover = new THREE.Mesh(flat(new THREE.RingGeometry(0.4, 0.48, 4, 1, Math.PI / 4)), mat(accent, 0.9));
  group.add(marks.sel, ...marks.last, marks.check, marks.hover);
  [marks.sel, ...marks.last, marks.check, marks.hover].forEach((m) => (m.visible = false));
}

function place(mesh, square, y = 0.012) {
  mesh.position.copy(squarePos(square)).setY(y);
  mesh.visible = true;
}

function clearTargets() {
  marks.targets.forEach((m) => marks.group.remove(m));
  marks.targets = [];
  marks.sel.visible = false;
}

function showTargets(from) {
  clearTargets();
  place(marks.sel, from, 0.011);
  if (!settings.hints) return;
  for (const m of g.chess.moves({ square: from, verbose: true })) {
    if (marks.targets.some((t) => t.userData.to === m.to)) continue;
    const t = new THREE.Mesh(m.captured ? marks.ring : marks.dot, marks.tmat);
    place(t, m.to, 0.014);
    t.userData.to = m.to;
    marks.group.add(t);
    marks.targets.push(t);
  }
}

function refreshMarks() {
  const last = g.chess.history({ verbose: true }).at(-1);
  marks.last.forEach((m) => (m.visible = false));
  if (last) { place(marks.last[0], last.from, 0.01); place(marks.last[1], last.to, 0.01); }
  marks.check.visible = false;
  if (g.chess.inCheck()) {
    const turn = g.chess.turn();
    const board = g.chess.board();
    board.forEach((row, r) => row.forEach((p, f) => { if (p?.type === 'k' && p.color === turn) place(marks.check, 'abcdefgh'[f] + (8 - r), 0.013); }));
  }
}

// ---------- Interfaz de la partida ----------
function captured() {
  const by = { w: [], b: [] };
  for (const m of g.chess.history({ verbose: true })) if (m.captured) by[m.color].push(m.captured);
  return by;
}

// Emblemas de los bandos: estrella radiante para la Luz, luna con serpiente para la Sombra.
const EMBLEM = {
  w: '<svg viewBox="0 0 48 48"><path d="M24 5l3.6 12.4L40 14l-8.4 10L40 34l-12.4-3.4L24 43l-3.6-12.4L8 34l8.4-10L8 14l12.4 3.4z" /><circle cx="24" cy="24" r="4.5" /></svg>',
  b: '<svg viewBox="0 0 48 48"><path d="M30 7a17 17 0 1 0 11 29A15 15 0 0 1 30 7z" /><path d="M17 31c3-2 1.5-6 4.5-8s6 1 8.5-1.5" /><circle cx="31" cy="21" r="1.4" /></svg>',
};

function playerName(c) {
  if (g.vs === 'friend') return app.pack.sides[c].label;
  return c === g.human ? 'Tú' : `Máquina (${LEVEL[g.level]})`;
}

function refresh(status) {
  const caps = captured();
  const score = (c) => caps[c].reduce((s, p) => s + VALUE[p], 0);
  const turn = g.chess.turn();
  // En vertical, arriba va el rival de quien mira el tablero.
  const bottom = g.vs === 'ai' ? g.human : app.yaw === 0 ? 'w' : 'b';
  for (const [slot, c] of [['#pBottom', bottom], ['#pTop', bottom === 'w' ? 'b' : 'w']]) {
    const el = $(slot);
    if (el.dataset.color !== c) $('.emblem', el).innerHTML = EMBLEM[c];
    el.dataset.color = c;
    el.classList.toggle('active', !g.over && turn === c);
    $('.pname', el).textContent = playerName(c);
    const diff = score(c) - score(c === 'w' ? 'b' : 'w');
    const sorted = [...caps[c]].sort((a, b) => VALUE[a] - VALUE[b]);
    $('.pcaps', el).textContent = sorted.map((p) => GLYPH[p]).join('') + (diff > 0 ? ` +${diff}` : '');
  }
  let msg = status;
  if (!msg) {
    if (g.over) msg = g.result;
    else if (g.chess.inCheck()) msg = `¡Jaque a ${side(turn)}!`;
    // El turno ya lo dice el emblema iluminado: solo se avisa del jaque y del final.
  }
  $('#gStatus').textContent = msg;
  $('#gUndo').disabled = busy || g.over || g.chess.history().length === 0 || (g.vs === 'ai' && isAiTurn());
  $('#gResign').disabled = g.over;
  $('#gFlip').hidden = g.vs === 'friend' && settings.flip;
  refreshMarks();
}

// ---------- Jugar: tocar o arrastrar ----------
const legalTo = (from, to) => g.chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);

function select(square) {
  selected = square;
  showTargets(square);
  // Mientras se piensa la jugada, su personaje pasa el primero en la cola de carga.
  const B = app.current?.board;
  B?.assets.cast?.want?.(B.pieces.get(square));
  sfx('select');
  buzz(6);
}
function deselect() {
  selected = null;
  clearTargets();
}

// Al pulsar sobre una pieza propia se elige al instante y se puede arrastrar.
// Tocar durante una animación la adelanta.
let pace = 1;
function hurry() {
  const b = app.current?.board;
  if (b && busy) b.timeScale = pace * 3.5;
}

export function press({ square }) {
  if (busy) { hurry(); return false; }
  pressInfo = null;
  if (!canPlay() || !square) return false;
  if (selected && legalTo(selected, square).length) return false;
  const piece = g.chess.get(square);
  if (!piece || piece.color !== g.chess.turn()) return false;
  pressInfo = { square, wasSelected: selected === square };
  if (selected !== square) select(square);
  dragPiece = app.current.board.pieces.get(square) ?? null;
  return true;
}

export function drag(point, square) {
  if (!dragPiece || !point) return;
  const x = THREE.MathUtils.clamp(point.x, -4.2, 4.2), z = THREE.MathUtils.clamp(point.z, -4.2, 4.2);
  dragPiece.position.set(x, 0.5, z);
  const ok = square && selected && legalTo(selected, square).length;
  if (ok) place(marks.hover, square, 0.016);
  else marks.hover.visible = false;
}

export function drop(square) {
  const p = dragPiece;
  dragPiece = null;
  pressInfo = null;
  marks.hover.visible = false;
  if (!p || !selected) return;
  const moves = square ? legalTo(selected, square) : [];
  if (moves.length && canPlay()) return humanMove(selected, square, moves);
  snapBack(p, selected);
}

function snapBack(p, square) {
  const a = p.position.clone(), b = squarePos(square);
  app.current.clock.tween(0.14, (t) => { p.position.lerpVectors(a, b, t); });
}

export function tap({ square }) {
  const info = pressInfo;
  pressInfo = null;
  dragPiece = null;
  if (!canPlay() || !square) return;
  if (info && info.square === square) {
    if (info.wasSelected) deselect();
    return;
  }
  if (selected) {
    const moves = legalTo(selected, square);
    if (moves.length) return humanMove(selected, square, moves);
  }
  const piece = g.chess.get(square);
  if (piece && piece.color === g.chess.turn()) select(square);
  else deselect();
}

async function humanMove(from, to, moves) {
  let promotion;
  if (moves.some((m) => m.promotion)) {
    promotion = await sheet({
      title: 'Elige la nueva pieza',
      actions: [{ label: 'Reina', value: 'q', primary: true }, { label: 'Torre', value: 'r' }, { label: 'Alfil', value: 'b' }, { label: 'Caballo', value: 'n' }],
    });
    if (!promotion) {
      const p = app.current.board.pieces.get(from);
      if (p) snapBack(p, from);
      return;
    }
  }
  await play({ from, to, promotion });
}

async function play(mv) {
  const board = app.current.board;
  const m = g.chess.move(mv);
  busy = true;
  pace = board.timeScale;
  selected = null;
  clearTargets();
  refresh();
  try {
    if (m.flags.includes('k') || m.flags.includes('q')) {
      const r = m.color === 'w' ? '1' : '8';
      const [rf, rt] = m.flags.includes('k') ? ['h' + r, 'f' + r] : ['a' + r, 'd' + r];
      await board.castle(m.from, m.to, rf, rt);
    } else if (m.captured) {
      const victim = m.flags.includes('e') ? m.to[0] + m.from[1] : m.to;
      if (settings.duels === 'off') await board.quickCapture(m.from, m.to, victim);
      else await board.capture(m.from, m.to, victim);
    } else {
      await board.move(m.from, m.to);
    }
    if (m.promotion) await board.promote(m.to, NAMES[m.promotion]);
  } catch {
    // Si la escena cambió a mitad (p. ej. se salió al menú), se reconstruye desde la posición.
    if (app.mode === 'game') board.setupFen(g.chess.fen());
  }
  board.timeScale = pace;
  if (app.mode !== 'game' || app.current.board !== board) return;
  const c = g.chess;
  // Jaque (o mate): el rey amenazado brilla en rojo; en el mate muere a cámara lenta.
  if (c.inCheck() && settings.duels !== 'off') {
    persist();
    try {
      if (c.isCheckmate()) await board.mateFx(kingSquare(c.turn()));
      else { sfx('check'); buzz([20, 40, 20]); await board.checkFx(kingSquare(c.turn())); }
    } catch { /* se salió a mitad */ }
    board.timeScale = pace;
    if (app.mode !== 'game' || app.current.board !== board) return;
  }
  busy = false;
  afterMove();
}

function kingSquare(color) {
  let sq = null;
  g.chess.board().forEach((row, r) => row.forEach((p, f) => { if (p?.type === 'k' && p.color === color) sq = 'abcdefgh'[f] + (8 - r); }));
  return sq;
}

function afterMove() {
  const c = g.chess;
  persist();
  if (c.isGameOver()) return finish();
  if (c.inCheck() && settings.duels === 'off') { sfx('check'); buzz([20, 40, 20]); }
  if (g.vs === 'friend' && settings.flip) app.setYaw(viewYawFor(c.turn()));
  refresh();
  if (isAiTurn()) askAi();
}

function askAi() {
  worker ??= new Worker(new URL('../ai.worker.js', import.meta.url), { type: 'module' });
  const token = ++thinkingToken;
  busy = true;
  refresh();
  const started = performance.now();
  worker.onmessage = async ({ data }) => {
    if (token !== thinkingToken || app.mode !== 'game') return;
    const wait = Math.max(0, 260 - (performance.now() - started));
    await new Promise((r) => setTimeout(r, wait));
    if (token !== thinkingToken) return;
    const legal = g.chess.moves({ verbose: true });
    const mv = data && legal.find((m) => m.from === data.from && m.to === data.to && (m.promotion ?? null) === (data.promotion ?? null));
    await play(mv ?? legal[Math.floor(Math.random() * legal.length)]);
  };
  worker.postMessage({ fen: g.chess.fen(), level: g.level });
}

function undo() {
  if (busy || g.over) return;
  const c = g.chess;
  c.undo();
  if (g.vs === 'ai' && c.turn() !== g.human && c.history().length) c.undo();
  thinkingToken++;
  const board = app.current.board;
  board.setupFen(c.fen());
  selected = null;
  clearTargets();
  if (g.vs === 'friend' && settings.flip) app.setYaw(viewYawFor(c.turn()));
  sfx('swoosh');
  persist();
  refresh();
  if (isAiTurn()) askAi();
}

async function resign() {
  if (g.over) return;
  const who = g.vs === 'ai' ? g.human : g.chess.turn();
  const ok = await sheet({
    title: '¿Rendirse?',
    text: g.vs === 'ai' ? 'La máquina ganará la partida.' : `Se rinde ${side(who)} y gana ${side(who === 'w' ? 'b' : 'w')}.`,
    actions: [{ label: 'Seguir jugando', value: null }, { label: 'Rendirse', value: 'yes', primary: true }],
  });
  if (ok !== 'yes') return;
  thinkingToken++;
  busy = false;
  finish({ resigned: who });
}

// ---------- Final ----------
function finish({ resigned } = {}) {
  const c = g.chess;
  let title, text, winner = null;
  if (resigned) { winner = resigned === 'w' ? 'b' : 'w'; title = 'Rendición'; }
  else if (c.isCheckmate()) { winner = c.turn() === 'w' ? 'b' : 'w'; title = '¡Jaque mate!'; }
  else if (c.isStalemate()) title = 'Tablas por ahogado';
  else if (c.isThreefoldRepetition()) title = 'Tablas por repetición';
  else if (c.isInsufficientMaterial()) title = 'Tablas: no queda material para ganar';
  else title = 'Tablas';

  if (g.vs === 'ai') {
    if (!winner) text = 'Nadie gana esta vez.';
    else if (winner === g.human) text = `Has ganado a la máquina en nivel ${LEVEL[g.level]}.`;
    else text = 'La máquina se lleva la partida.';
  } else {
    text = winner ? `Gana ${side(winner)}.` : 'Nadie gana esta vez.';
  }
  g.over = true;
  persist();
  g.result = winner ? `Gana ${side(winner)}` : title;
  recordResult({ vs: g.vs, level: g.level, human: g.human, winner });
  const won = g.vs === 'friend' ? !!winner : winner === g.human;
  sfx(!winner ? 'draw_game' : won ? 'win' : 'lose');
  buzz(won ? [30, 60, 30, 60, 80] : [60]);
  refresh();
  setTimeout(async () => {
    const next = await sheet({
      title,
      text,
      actions: [{ label: 'Ver el tablero', value: null }, { label: 'Volver al menú', value: 'menu' }, { label: 'Jugar otra', value: 'again', primary: true }],
    });
    sfx('tap');
    if (next === 'again') app.show('game', { data: { vs: g.vs, level: g.level, human: g.human } });
    else if (next === 'menu') app.show('home');
    else toast('Partida terminada. Usa Menú para salir.');
  }, 900);
}
