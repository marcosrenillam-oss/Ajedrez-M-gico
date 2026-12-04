import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/pixelify-sans/latin-600.css';
import '@fontsource/marcellus/latin-400.css';
import '@fontsource/fredoka/latin-500.css';
import '@fontsource/alegreya-sans/latin-500.css';
import '@fontsource/josefin-sans/latin-600.css';
import '@fontsource/metamorphous/latin-400.css';
import '@fontsource/yuji-syuku/latin-400.css';
import '@fontsource/audiowide/latin-400.css';
import '@fontsource/chewy/latin-400.css';
import '@fontsource/im-fell-english/latin-400.css';
import './ui.css';
import { Clockwork } from './core/fx.js';
import { Board } from './core/game.js';
import { THEMES, DEFAULT_THEME } from './styles/index.js';
import { store, owns, settings } from './store.js';
import { app, $ } from './app.js';
import { unlock, playMusic, sfx } from './core/audio.js';
import * as menu from './ui/menu.js';
import * as shop from './ui/shop.js';
import * as game from './ui/game.js';
import * as prefs from './ui/settings.js';

const MODES = { menu, preview: shop, game };

const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
const controls = new OrbitControls(camera, canvas);
Object.assign(controls, { enableZoom: false, enablePan: false, enableDamping: true, dampingFactor: 0.08, rotateSpeed: 0.6, minPolarAngle: 0.2, maxPolarAngle: 1.25 });

Object.assign(app, { renderer, camera, controls, current: null, mode: 'menu', yaw: 0, hooks: new Set() });

let baseDist = 20;
const shift = new THREE.Vector2();
const shiftGoal = new THREE.Vector2();

// ---------- Encaje responsive: el tablero ocupa el hueco que deja la interfaz ----------
// Cualquier elemento visible con data-dock se trata como un panel que tapa un borde.
function freeRect() {
  const w = innerWidth, h = innerHeight;
  const r = { w, h, left: 0, right: w, top: 0, bottom: h };
  if (document.body.classList.contains('thumb')) return r;
  for (const el of document.querySelectorAll('[data-dock]')) {
    if (!el.getClientRects().length) continue;
    const outer = el.parentElement?.closest('[data-dock]');
    if (outer && outer.getClientRects().length) continue;
    const b = el.getBoundingClientRect();
    if (b.width === 0 || b.height === 0) continue;
    if (b.left > w * 0.4 && b.height > h * 0.5) r.right = Math.min(r.right, b.left);
    else if (b.right < w * 0.6 && b.height > h * 0.5) r.left = Math.max(r.left, b.right);
    else if (b.top > h * 0.4) r.bottom = Math.min(r.bottom, b.top);
    else r.top = Math.max(r.top, b.bottom);
  }
  if (r.bottom - r.top < h * 0.3) r.top = Math.max(0, r.bottom - h * 0.3);
  return r;
}

function applyShift() {
  camera.projectionMatrix.elements[8] = -shift.x;
  camera.projectionMatrix.elements[9] = -shift.y;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

const FIT_POINTS = [];
for (const x of [-4.7, 4.7]) for (const z of [-4.7, 4.7]) FIT_POINTS.push(new THREE.Vector3(x, 0, z), new THREE.Vector3(x * 0.95, 1.5, z * 0.95));
// En partida basta con ver las 64 casillas y las piezas de los bordes: el tablero sale más grande.
const GAME_POINTS = [];
for (const x of [-4.15, 4.15]) for (const z of [-4.15, 4.15]) GAME_POINTS.push(new THREE.Vector3(x, 0, z), new THREE.Vector3(x * 0.86, 1.2, z * 0.86));

const savedCam = new THREE.Vector3();
function fitCamera(soft = false) {
  const r = freeRect();
  const portrait = r.bottom - r.top > (r.right - r.left) * 1.05;
  camera.fov = portrait ? 46 : 34;
  camera.aspect = r.w / r.h;
  camera.updateProjectionMatrix();
  const nx = (px) => (px / r.w) * 2 - 1;
  const ny = (py) => 1 - (py / r.h) * 2;
  const box = { x0: nx(r.left), x1: nx(r.right), y0: ny(r.bottom), y1: ny(r.top) };
  const prevShift = shift.clone();
  shift.set((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2);
  shiftGoal.copy(shift);
  applyShift();
  const mx = (box.x1 - box.x0) * 0.47, my = (box.y1 - box.y0) * 0.47;
  // En partida la cámara mira más desde arriba: se ve todo el tablero y se apunta mejor.
  const polar = app.mode === 'game' ? (portrait ? 0.52 : 0.74) : app.mode === 'menu' ? (portrait ? 0.48 : 0.8) : portrait ? 0.6 : 0.9;
  const dir = new THREE.Vector3().setFromSphericalCoords(1, polar, app.yaw);
  const v = new THREE.Vector3();
  let lo = 4, hi = 120;
  for (let i = 0; i < 28; i++) {
    const d = (lo + hi) / 2;
    camera.position.copy(dir).multiplyScalar(d);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const ok = (app.mode === 'game' ? GAME_POINTS : FIT_POINTS).every((p) => {
      v.copy(p).project(camera);
      return Math.abs(v.x - shift.x) <= mx && Math.abs(v.y - shift.y) <= my;
    });
    if (ok) hi = d; else lo = d;
  }
  baseDist = hi;
  if (soft && app.current) {
    camera.position.copy(savedCam);
    shift.copy(prevShift);
    applyShift();
    return;
  }
  controls.target.set(0, 0, 0);
  camera.position.copy(dir).multiplyScalar(baseDist * (app.current?.board.zoom ?? 1));
  controls.update();
}

// La niebla de cada pack está pensada para la cámara de ordenador; si la cámara se aleja, se aleja también la niebla.
const fogBase = new WeakMap();
function fitFog() {
  const fog = app.current?.scene.fog;
  if (!fog) return;
  if (!fogBase.has(fog)) fogBase.set(fog, fog.isFogExp2 ? { density: fog.density } : { near: fog.near, far: fog.far });
  const b = fogBase.get(fog);
  const k = Math.max(1, baseDist / 17);
  if (fog.isFogExp2) fog.density = b.density / k;
  else { fog.near = b.near * k; fog.far = b.far * k; }
}

function pixelRatio() {
  const cap = settings.quality === 'low' ? 1 : settings.quality === 'high' ? 2 : Math.min(innerWidth, innerHeight) < 600 ? 1.6 : 2;
  return Math.min(devicePixelRatio, cap) * (app.current?.style.pixelScale ?? 1);
}

app.relayout = (soft = true) => {
  const pr = pixelRatio();
  renderer.setPixelRatio(pr);
  renderer.setSize(innerWidth, innerHeight, false);
  app.current?.kit.resize?.(innerWidth, innerHeight, pr);
  canvas.classList.toggle('pixelated', !!app.current?.style.pixelScale);
  if (soft) { savedCam.copy(camera.position); fitCamera(true); } else fitCamera();
  fitFog();
};

// Gira la cámara al lado del jugador que mueve (blancas 0, negras π).
let yawTurning = false;
app.setYaw = (yaw, animate = true) => {
  app.yaw = yaw;
  if (animate) yawTurning = true;
  else app.relayout(false);
};

// ---------- Escena: tema + modo ----------
function disposeScene(scene) {
  scene.traverse((o) => {
    o.geometry?.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    mats.forEach((m) => { Object.values(m).forEach((val) => val?.isTexture && val.dispose()); m.dispose(); });
  });
}

function setUI(style) {
  const root = document.documentElement.style;
  const u = style.ui;
  root.setProperty('--font', u.font);
  root.setProperty('--weight', u.weight);
  root.setProperty('--ui-bg', u.bg);
  root.setProperty('--fg', u.fg);
  root.setProperty('--dim', u.dim);
  root.setProperty('--accent', u.accent);
  root.setProperty('--radius', u.radius);
  document.body.dataset.theme = style.id;
}

let loadSeq = 0;
// Cambia de pantalla y/o de tema. Si el tema no cambia, se reutiliza la escena (cambio instantáneo);
// si cambia, se construye entera.
app.show = async (mode, { theme = store.equipped, data, rebuild = false } = {}) => {
  const style = THEMES.find((s) => s.id === theme) ?? THEMES[0];
  const token = ++loadSeq;
  const prevMode = app.mode;
  if (prevMode !== mode) MODES[prevMode]?.leave?.();
  app.mode = mode;
  document.body.dataset.mode = mode;
  const reuse = app.current && app.current.style === style && !rebuild;
  canvas.classList.add('swapping');
  if (app.current) await new Promise((r) => setTimeout(r, reuse ? 110 : 150));
  if (token !== loadSeq) return;
  app.hooks.clear();
  app.pickables = [];
  let board;
  if (reuse) {
    const cur = app.current;
    cur.clock.reset();
    for (const o of [...cur.scene.children]) if (!cur.base.has(o)) cur.scene.remove(o);
    board = new Board(cur.scene, cur.clock, style, cur.kit, camera);
    cur.board = board;
  } else {
    if (app.current) {
      app.current.clock.stop();
      app.current.kit.dispose?.();
      disposeScene(app.current.scene);
    }
    renderer.shadowMap.enabled = settings.quality !== 'low';
    const scene = new THREE.Scene();
    const clock = new Clockwork();
    setUI(style);
    const kit = style.build({ scene, renderer, camera, clock });
    board = new Board(scene, clock, style, kit, camera);
    if (scene.background?.isColor) document.querySelector('meta[name="theme-color"]').content = '#' + scene.background.getHexString();
    app.current = { style, kit, scene, clock, board, base: new Set(scene.children) };
  }
  board.timeScale = 1;
  board.silent = mode === 'preview';
  board.cinematic = mode === 'preview';
  controls.enabled = mode === 'preview';
  MODES[mode].enter(board, data);
  app.relayout(false);
  if (app.audioOn) playMusic(style.id);
  requestAnimationFrame(() => canvas.classList.remove('swapping'));
};

// ---------- Toques sobre el tablero ----------
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function pick(ev) {
  const rect = canvas.getBoundingClientRect();
  ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const board = app.current?.board;
  const targets = [...(board?.pieces.values() ?? []), ...(app.pickables ?? [])];
  const hit = ray.intersectObjects(targets, true)[0];
  let group = hit?.object;
  while (group && !targets.includes(group)) group = group.parent;
  const p = new THREE.Vector3();
  let square = group ? board?.squareOf(group) : null;
  if (!square && !group && ray.ray.intersectPlane(plane, p) && Math.abs(p.x) < 4 && Math.abs(p.z) < 4) {
    square = 'abcdefgh'[Math.floor(p.x + 4)] + (8 - Math.floor(p.z + 4));
  }
  return { square, object: group };
}
function groundPoint(ev) {
  const rect = canvas.getBoundingClientRect();
  ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const p = new THREE.Vector3();
  return ray.ray.intersectPlane(plane, p) ? p : null;
}
const squareAt = (p) => (p && Math.abs(p.x) < 4 && Math.abs(p.z) < 4 ? 'abcdefgh'[Math.floor(p.x + 4)] + (8 - Math.floor(p.z + 4)) : null);

// Toque y arrastre: al pulsar se elige la pieza al momento; si el dedo se mueve, la pieza lo sigue.
let down = null;
canvas.addEventListener('pointerdown', (e) => {
  if (e.button > 0) return;
  const pk = pick(e);
  down = { x: e.clientX, y: e.clientY, t: performance.now(), dragging: false, grab: !!MODES[app.mode]?.press?.(pk) };
  if (down.grab) canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (down?.grab) {
    if (!down.dragging && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) down.dragging = true;
    if (down.dragging) MODES[app.mode]?.drag?.(groundPoint(e), squareAt(groundPoint(e)));
    return;
  }
  if (e.pointerType !== 'mouse' || !MODES[app.mode]?.hover || down) return;
  MODES[app.mode].hover(pick(e));
});
canvas.addEventListener('pointerup', (e) => {
  if (!down) return;
  const d = down;
  down = null;
  if (d.dragging) return MODES[app.mode]?.drop?.(squareAt(groundPoint(e)));
  const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y);
  if (moved < 12 && (d.grab || performance.now() - d.t < 600)) MODES[app.mode]?.tap?.(pick(e));
});
canvas.addEventListener('pointercancel', () => {
  if (down?.dragging) MODES[app.mode]?.drop?.(null);
  down = null;
});

// ---------- Bucle ----------
const timer = new THREE.Timer();
const tmp = new THREE.Vector3();
let elapsed = 0;
let ffBusy = false;
renderer.setAnimationLoop((now) => {
  timer.update(now);
  const dt = Math.min(timer.getDelta(), 1 / 20);
  elapsed += dt;
  if (!app.current || ffBusy) return;
  const { clock, kit, board, scene } = app.current;
  clock.update(dt * (board.timeScale ?? 1));
  kit.update?.(dt, elapsed);

  // Cámara de cine: sigue el combate y se acerca un poco.
  const k = 1 - Math.exp(-dt * 2.5);
  tmp.copy(board.focus).sub(controls.target).multiplyScalar(k);
  controls.target.add(tmp);
  camera.position.add(tmp);
  const off = camera.position.clone().sub(controls.target);
  if (yawTurning) {
    let d = app.yaw - Math.atan2(off.x, off.z);
    d = Math.atan2(Math.sin(d), Math.cos(d));
    if (Math.abs(d) < 0.003) yawTurning = false;
    off.applyAxisAngle(THREE.Object3D.DEFAULT_UP, d * Math.min(1, dt * 5));
  }
  off.setLength(THREE.MathUtils.lerp(off.length(), baseDist * board.zoom, k));
  camera.position.copy(controls.target).add(off);
  controls.update();

  board.shake *= Math.exp(-dt * 10);
  const s = board.shake * (app.mode === 'game' ? 0.6 : 1);
  const jitter = tmp.set((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  camera.position.add(jitter);
  camera.updateMatrixWorld();
  shift.lerp(shiftGoal, k * 1.6);
  applyShift();
  for (const h of app.hooks) h(dt, elapsed);
  if (kit.composer) kit.composer.render(dt);
  else renderer.render(scene, camera);
  camera.position.sub(jitter);
});

// ---------- Botones comunes ----------
const fsBtn = $('#fs');
const standalone = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone;
if (!document.fullscreenEnabled || standalone) fsBtn.hidden = true;
fsBtn.addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation?.unlock?.()).catch(() => {});
});

// Sin zoom de página en móvil: ni pellizco ni doble toque.
['gesturestart', 'gesturechange', 'gestureend'].forEach((e) => document.addEventListener(e, (ev) => ev.preventDefault(), { passive: false }));
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });

let rt;
const onResize = () => { clearTimeout(rt); rt = setTimeout(() => app.relayout(false), 60); };
addEventListener('resize', onResize);
screen.orientation?.addEventListener('change', onResize);

// Para pruebas: adelanta la animación sin esperar en tiempo real.
window.__ff = async (sec) => {
  ffBusy = true;
  for (let t = 0; t < sec; t += 1 / 30) {
    app.current.clock.update(1 / 30);
    app.current.kit.update?.(1 / 30, (elapsed += 1 / 30));
    for (let i = 0; i < 8; i++) await Promise.resolve();
  }
  ffBusy = false;
};
window.__app = app;
window.__tap = (square) => MODES[app.mode]?.tap?.({ square, object: null });
window.__drag = (from, to) => {
  const m = MODES[app.mode];
  if (!m.press?.({ square: from, object: null })) return false;
  const p = squarePosOf(to);
  m.drag(p, to);
  m.drop(to);
  return true;
};
const squarePosOf = (sq) => new THREE.Vector3('abcdefgh'.indexOf(sq[0]) - 3.5, 0, 3.5 - (Number(sq[1]) - 1));

shop.init();
prefs.init();
game.init();
menu.init();

const params = new URLSearchParams(location.search);
if (params.has('thumb')) document.body.classList.add('thumb');
if (!owns(store.equipped)) store.equipped = DEFAULT_THEME;
if (params.has('style')) app.show('preview', { theme: params.get('style') });
else app.show('menu');

// Pantalla de carga: espera a la primera imagen y a las fuentes; luego pide un toque
// (así el iPhone deja sonar la música).
const splash = $('#splash');
const startAudio = () => {
  if (app.audioOn) return;
  app.audioOn = true;
  unlock();
  playMusic(app.current?.style.id ?? store.equipped);
};
addEventListener('pointerdown', startAudio, { capture: true });
addEventListener('keydown', startAudio, { capture: true });
if (splash) {
  if (params.has('thumb') || params.has('style') || params.has('nosplash')) splash.remove();
  else {
    const t0 = performance.now();
    Promise.all([document.fonts?.ready, new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))]).then(() => {
      setTimeout(() => {
        splash.classList.add('ready');
        $('#splashGo').focus();
      }, Math.max(0, 700 - (performance.now() - t0)));
    });
    const go = () => {
      if (!splash.classList.contains('ready')) return;
      startAudio();
      sfx('transform');
      splash.classList.add('out');
      setTimeout(() => splash.remove(), 450);
    };
    splash.addEventListener('click', go);
    addEventListener('keydown', (e) => { if (splash.isConnected && (e.key === 'Enter' || e.key === ' ')) go(); });
  }
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
