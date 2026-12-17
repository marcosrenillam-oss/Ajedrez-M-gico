import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/alegreya-sans/latin-500.css';
import './ui.css';
import { Clockwork, burst, shockwave, spriteTexture, flushParticles } from './core/fx.js';
import { Board } from './core/game.js';
import { squarePos, squareAt } from './core/squares.js';
import { settings } from './store.js';
import { app, $ } from './app.js';
import { unlock, playMusic, sfx } from './core/audio.js';
import { loadModels } from './packs/assets.js';
import { MAGOS, prepare, buildWorld } from './packs/magos.js';
import { createCast } from './packs/magos-cast.js';
import * as home from './ui/home.js';
import * as collection from './ui/collection.js';
import * as game from './ui/game.js';

const MODES = { home, collection, game };
const pack = MAGOS;

const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = settings.quality !== 'low';
renderer.shadowMap.type = THREE.PCFShadowMap;
// La sombra solo se recalcula cuando algo se mueve (ver el bucle).
renderer.shadowMap.autoUpdate = false;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;

const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
const controls = new OrbitControls(camera, canvas);
Object.assign(controls, { enableZoom: false, enablePan: false, enableDamping: true, dampingFactor: 0.08, rotateSpeed: 0.6, minPolarAngle: 0, maxPolarAngle: 1.4 });

const scene = new THREE.Scene();
const clock = new Clockwork();
Object.assign(app, { renderer, camera, controls, scene, clock, pack, current: null, mode: null, yaw: 0, hooks: new Set(), view: null });

let baseDist = 20;
let basePolar = 0.74; // inclinación normal de la vista actual
let orbitWas = false, pitchBack = false;
const cam = new THREE.Spherical();
const shift = new THREE.Vector2();
const shiftGoal = new THREE.Vector2();

// ---------- Encaje responsive: lo importante ocupa el hueco que deja la interfaz ----------
// Cualquier elemento visible con data-dock se trata como un panel que tapa un borde.
function freeRect() {
  const w = innerWidth, h = innerHeight;
  const r = { w, h, left: 0, right: w, top: 0, bottom: h };
  // En partida (pantalla apaisada) el tablero va siempre en el centro: los paneles viven en
  // dos columnas laterales y se reserva el mismo margen a cada lado.
  if (app.mode === 'game' && w > h * 1.1) {
    let side = 0;
    for (const el of document.querySelectorAll('#pTop, #pBottom, .gmenu')) {
      if (!el.getClientRects().length) continue;
      const b = el.getBoundingClientRect();
      if (b.width === 0) continue;
      side = Math.max(side, b.left < w / 2 ? b.right : w - b.left);
    }
    r.left = side + 8;
    r.right = w - side - 8;
    return r;
  }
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

// Vista del tablero según la pantalla: puntos que deben caber y ángulo de la cámara.
app.boardView = (kind) => {
  const bb = app.assets.boardBox;
  const ex = Math.max(-bb.min.x, bb.max.x, -bb.min.z, bb.max.z);
  const tall = Math.max(...Object.values(app.assets.heights));
  const points = [];
  // Marco completo a ras de suelo y la cabeza de las piezas de las filas de los extremos.
  // En el menú el tablero se ve más pequeño, de lado y casi a ras, con el salón detrás.
  const k = kind === 'game' ? 0.94 : kind === 'home' ? 0.9 : 0.99;
  for (const x of [-ex * k, ex * k]) for (const z of [-ex * k, ex * k]) points.push(new THREE.Vector3(x, 0, z));
  for (const x of [-3.6, 3.6]) for (const z of [-3.5, 3.5]) points.push(new THREE.Vector3(x, tall * 0.92, z));
  const polar = kind === 'game' ? [0.42, 0.74] : kind === 'home' ? [1.12, 1.24] : [0.72, 0.9];
  return { points, target: new THREE.Vector3(0, kind === 'home' ? 0.6 : 0.25, 0), polar };
};

const savedCam = new THREE.Vector3();
function fitCamera(soft = false) {
  const view = app.view;
  if (!view) return;
  const r = freeRect();
  const portrait = r.bottom - r.top > (r.right - r.left) * 1.05;
  camera.fov = portrait ? 46 : 36;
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
  const polar = view.top ? 0.0001 : portrait ? view.polar[0] : view.polar[1];
  basePolar = polar;
  const dir = new THREE.Vector3().setFromSphericalCoords(1, polar, app.yaw);
  const v = new THREE.Vector3();
  let lo = 2, hi = 200;
  for (let i = 0; i < 30; i++) {
    const d = (lo + hi) / 2;
    camera.position.copy(view.target).addScaledVector(dir, d);
    camera.lookAt(view.target);
    camera.updateMatrixWorld();
    const ok = view.points.every((p) => {
      v.copy(p).project(camera);
      return v.z < 1 && Math.abs(v.x - shift.x) <= mx && Math.abs(v.y - shift.y) <= my;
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
  controls.target.copy(view.target);
  app.current?.board.focus.copy(view.target);
  camera.position.copy(view.target).addScaledVector(dir, baseDist * (app.current?.board.zoom ?? 1));
  controls.update();
}

function pixelRatio() {
  // En automático, como mucho 1,5: a más resolución el portátil va justo y apenas se nota.
  const cap = settings.quality === 'low' ? 1 : settings.quality === 'high' ? 2 : 1.5;
  return Math.min(devicePixelRatio, cap) * (settings.quality === 'high' ? 1 : tune.scale);
}

// ---------- Calidad adaptable ----------
// Si el dispositivo no llega a ~50 fps se va cediendo por pasos: primero el reflejo del suelo
// y la sombra a medio ritmo, luego resolución (hasta un 60 %). Si va sobrado, se recupera.
// Si bajar no mejora nada (pantallas fijadas a 30 fps, ahorro de batería), se deshace y no
// se vuelve a intentar en un rato: no se pierde nitidez a cambio de nada.
const tune = { avg: 1 / 60, scale: 1, level: 0, since: 0, before: 0, judging: false, hold: 0 };
function setLevel(level) {
  tune.level = level;
  app.world?.setReflect(level === 0);
  const scale = level <= 1 ? 1 : Math.max(0.6, 0.85 ** (level - 1));
  if (scale !== tune.scale) { tune.scale = scale; app.relayout(true); }
}
function adapt(dt) {
  if (settings.quality === 'high' || document.hidden || dt <= 0 || dt > 0.25) return;
  tune.avg += (dt - tune.avg) * 0.05;
  tune.since += dt;
  tune.hold = Math.max(0, tune.hold - dt);
  if (tune.judging && tune.since > 1.6) {
    tune.judging = false;
    // No ha servido: vuelve atrás y deja de bajar durante 30 s.
    if (tune.avg > tune.before * 0.92) { setLevel(tune.level - 1); tune.hold = 30; tune.since = 0; }
  }
  if (tune.avg > 1 / 48 && tune.since > 1.6 && tune.level < 5 && tune.hold === 0) {
    tune.before = tune.avg;
    tune.judging = true;
    tune.since = 0;
    setLevel(tune.level + 1);
  } else if (tune.avg < 1 / 57 && tune.since > 5 && tune.level > 0) {
    tune.since = 0;
    setLevel(tune.level - 1);
  }
}
app.tune = tune;

// ---------- Shaders fijados ----------
// three.js borra un programa en cuanto ningún material lo usa; como cada personaje se crea y se
// desecha en su duelo, el siguiente duelo volvía a compilarlo todo (tirón de 50-150 ms) y el
// precalentado de la carga se perdía. Cada programa nuevo queda fijado con una referencia de
// más: solo hay unas decenas de variantes y se reutilizan para siempre.
let pinned = 0;
function pinPrograms() {
  const list = renderer.info.programs;
  if (!list || list.length === pinned) return;
  for (const p of list) if (!p.pinned) { p.pinned = true; p.usedTimes++; }
  pinned = list.length;
}

app.relayout = (soft = true) => {
  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(innerWidth, innerHeight, false);
  if (soft) { savedCam.copy(camera.position); fitCamera(true); } else fitCamera();
};

app.applyQuality = () => {
  renderer.shadowMap.enabled = settings.quality !== 'low';
  scene.traverse((o) => {
    if (o.isDirectionalLight && o.shadow) o.castShadow = renderer.shadowMap.enabled;
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    mats.forEach((m) => (m.needsUpdate = true));
  });
  app.relayout(false);
};

// Gira la cámara al lado del jugador que mueve (rojas 0, azules π).
let yawTurning = false;
app.setYaw = (yaw, animate = true) => {
  app.yaw = yaw;
  if (animate) yawTurning = true;
  else app.relayout(false);
};

function setUI() {
  const root = document.documentElement.style;
  const u = pack.ui;
  root.setProperty('--accent', u.accent);
  root.setProperty('--ui-bg', u.bg);
  root.setProperty('--fg', u.fg);
  root.setProperty('--dim', u.dim);
  root.setProperty('--side-w', pack.sides.w.color);
  root.setProperty('--side-b', pack.sides.b.color);
  document.querySelector('meta[name="theme-color"]').content = u.theme;
  document.body.dataset.pack = pack.id;
}

// ---------- Pantallas ----------
let loadSeq = 0;
// Vuelo de cámara entre el menú y la partida: interpola alrededor del tablero (distancia, altura y giro).
let fly = null;
const sph = (pos, target) => new THREE.Spherical().setFromVector3(pos.clone().sub(target));
let baseObjects = new Set();
app.show = async (mode, { data } = {}) => {
  if (!app.assets) return;
  const token = ++loadSeq;
  const prev = app.mode;
  const from = { pos: camera.position.clone(), target: controls.target.clone(), shift: shift.clone() };
  MODES[prev]?.leave?.();
  app.mode = mode;
  document.body.dataset.mode = mode;
  // Siempre se vuela de una vista a otra; entre menú y partida la escena es la misma, así que
  // ni siquiera hace falta fundido.
  const flying = !!prev && !!app.current;
  const fade = flying && !((prev === 'home' && mode === 'game') || (prev === 'game' && mode === 'home'));
  if (fade) canvas.classList.add('swapping');
  if (fade) await new Promise((r) => setTimeout(r, 110));
  if (token !== loadSeq) return;
  // Se limpia todo lo que no sea el escenario fijo (piezas, efectos, peanas…).
  clock.reset();
  for (const o of [...scene.children]) if (!baseObjects.has(o)) scene.remove(o);
  app.hooks.clear();
  const board = new Board(scene, clock, app.assets);
  board.timeScale = 1;
  app.current = { scene, clock, board };
  app.yaw = 0;
  yawTurning = false;
  orbitWas = pitchBack = false;
  controls.enabled = mode === 'collection';
  MODES[mode].enter(board, data);
  app.relayout(false);
  fly = null;
  if (flying) {
    const to = { pos: camera.position.clone(), target: controls.target.clone() };
    const a = sph(from.pos, from.target), b = sph(to.pos, to.target);
    b.theta = a.theta + Math.atan2(Math.sin(b.theta - a.theta), Math.cos(b.theta - a.theta));
    fly = { from, to, a, b, t: 0, dur: mode === 'game' ? 1.35 : 1.05 };
    camera.position.copy(from.pos);
    controls.target.copy(from.target);
    shift.copy(from.shift);
    applyShift();
  }
  if (app.audioOn) playMusic(pack.id);
  requestAnimationFrame(() => canvas.classList.remove('swapping'));
};

// ---------- Toques sobre el tablero ----------
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function aim(ev) {
  const rect = canvas.getBoundingClientRect();
  ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
}
function groundPoint(ev) {
  aim(ev);
  const p = new THREE.Vector3();
  return ray.ray.intersectPlane(plane, p) ? p : null;
}
function pick(ev) {
  aim(ev);
  const board = app.current?.board;
  const targets = [...(board?.pieces.values() ?? [])];
  const hit = ray.intersectObjects(targets, true)[0];
  let group = hit?.object;
  while (group && !targets.includes(group)) group = group.parent;
  let square = group ? board?.squareOf(group) : null;
  if (!square && !group) square = squareAt(groundPoint(ev));
  return { square, object: group };
}

// Toque y arrastre: al pulsar se elige la pieza al momento; si el dedo se mueve, la pieza lo sigue.
let down = null;
canvas.addEventListener('pointerdown', (e) => {
  if (e.button > 0) return;
  const pk = pick(e);
  down = { x: e.clientX, y: e.clientY, t: performance.now(), dragging: false, grab: !!MODES[app.mode]?.press?.(pk) };
  if (down.grab) canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!down?.grab) return;
  if (!down.dragging && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) down.dragging = true;
  if (down.dragging) { const p = groundPoint(e); MODES[app.mode]?.drag?.(p, squareAt(p)); }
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
let frame = 0;
renderer.setAnimationLoop((now) => {
  timer.update(now);
  // Hasta 10 fps el reloj va a tiempo real: si el móvil va justo, la animación no se ralentiza.
  const raw = timer.getDelta();
  const dt = Math.min(raw, 1 / 10);
  if (!ffBusy) { adapt(raw); tick(dt); }
});
function tick(dt) {
  elapsed += dt;
  if (!app.current) return;
  const { board } = app.current;
  frame++;
  // La sombra solo se recalcula si algo se mueve; si el dispositivo va justo, a medio ritmo.
  const moving = clock.tweens.length > 0 || !!down;
  renderer.shadowMap.needsUpdate = moving ? tune.level === 0 || frame % 2 === 0 : frame % 15 === 0;
  app.world?.setReflectEvery(app.mode === 'game' ? 3 : 2);
  // Menú: cámara que se mece despacio, entrada con acercamiento y zoom al abrir una ventana.
  if (app.mode === 'home') {
    board.zoom = !$('#sheet').hidden ? 0.84 : app.intro ? 1.55 : 1;
    if (!fly) { app.yaw = Math.PI / 4 + Math.sin(elapsed * 0.11) * 0.22; yawTurning = true; }
  }
  clock.update(dt * (board.timeScale ?? 1));
  app.world?.update(dt, elapsed);
  if (fly) {
    fly.t = Math.min(1, fly.t + dt / fly.dur);
    const e = fly.t < 0.5 ? 4 * fly.t ** 3 : 1 - (-2 * fly.t + 2) ** 3 / 2;
    controls.target.lerpVectors(fly.from.target, fly.to.target, e);
    const s = new THREE.Spherical(
      THREE.MathUtils.lerp(fly.a.radius, fly.b.radius, e),
      THREE.MathUtils.lerp(fly.a.phi, fly.b.phi, e),
      THREE.MathUtils.lerp(fly.a.theta, fly.b.theta, e),
    );
    camera.position.setFromSpherical(s).add(controls.target);
    camera.lookAt(controls.target);
    camera.updateMatrixWorld();
    shift.lerp(shiftGoal, 1 - Math.exp(-dt * 4));
    applyShift();
    for (const h of app.hooks) h(dt, elapsed);
    flushParticles();
    renderer.render(scene, camera);
    pinPrograms();
    renderer.shadowMap.needsUpdate = true;
    if (fly.t >= 1) { fly = null; controls.update(); }
    return;
  }

  // Cámara de cine: sigue la acción y se acerca un poco.
  const k = 1 - Math.exp(-dt * 2.5);
  tmp.copy(board.focus).sub(controls.target).multiplyScalar(k);
  controls.target.add(tmp);
  camera.position.add(tmp);
  const off = camera.position.clone().sub(controls.target);
  cam.setFromVector3(off);
  (board.camDir ??= new THREE.Vector3()).set(off.x, 0, off.z).normalize();
  // Plano de duelo: la cámara gira a un lateral del ataque (board.orbit) y baja (board.pitch);
  // al soltarlo vuelve sola a la vista del jugador.
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  if (board.orbit != null) {
    orbitWas = true;
    cam.theta += wrap(board.orbit - cam.theta) * Math.min(1, dt * 2.2);
  } else {
    if (orbitWas) { orbitWas = false; yawTurning = true; }
    if (yawTurning) {
      const d = wrap(app.yaw - cam.theta);
      if (Math.abs(d) < 0.003) yawTurning = false;
      cam.theta += d * Math.min(1, dt * 3.2);
    }
  }
  if (board.pitch != null) {
    pitchBack = true;
    cam.phi += (board.pitch - cam.phi) * Math.min(1, dt * 2.6);
  } else if (pitchBack) {
    cam.phi += (basePolar - cam.phi) * Math.min(1, dt * 3.2);
    if (Math.abs(basePolar - cam.phi) < 0.002) pitchBack = false;
  }
  // Con encuadre fijo (plano de duelo) la distancia sale de lo que debe caber, no del tablero entero.
  let want = baseDist * board.zoom;
  if (board.span) {
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * 2;
    want = 1.12 * Math.max(board.span.h / t, board.span.w / (t * camera.aspect));
  }
  cam.radius = THREE.MathUtils.lerp(cam.radius, want, k);
  cam.makeSafe();
  off.setFromSpherical(cam);
  camera.position.copy(controls.target).add(off);
  controls.update(dt);

  board.shake *= Math.exp(-dt * 10);
  const s = board.shake * (app.mode === 'game' ? 0.6 : 1);
  const jitter = tmp.set((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  camera.position.add(jitter);
  camera.updateMatrixWorld();
  shift.lerp(shiftGoal, k * 1.6);
  applyShift();
  for (const h of app.hooks) h(dt, elapsed);
  flushParticles();
  renderer.render(scene, camera);
  pinPrograms();
  camera.position.sub(jitter);
}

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
    clock.update((1 / 30) * (app.current.board.timeScale ?? 1));
    app.world?.update(1 / 30, (elapsed += 1 / 30));
    for (let i = 0; i < 8; i++) await Promise.resolve();
  }
  ffBusy = false;
};
// Para pruebas: detiene el bucle y avanza la escena paso a paso (fotogramas exactos).
window.__step = (dt) => {
  ffBusy = true;
  renderer.shadowMap.needsUpdate = true;
  tick(dt);
};
window.__resume = () => { ffBusy = false; };
window.__app = app;
app.THREE = THREE;
window.__tap = (square) => MODES[app.mode]?.tap?.({ square, object: null });
window.__drag = (from, to) => {
  const m = MODES[app.mode];
  if (!m.press?.({ square: from, object: null })) return false;
  m.drag(squarePos(to), to);
  m.drop(to);
  return true;
};

game.init();
home.init();
collection.init();
setUI();

// ---------- Carga ----------
const params = new URLSearchParams(location.search);
const splash = $('#splash');
const bar = $('#splashBar');
const startAudio = () => {
  if (app.audioOn) return;
  app.audioOn = true;
  unlock();
  playMusic(pack.id);
};
addEventListener('pointerdown', startAudio, { capture: true });
addEventListener('keydown', startAudio, { capture: true });

// Compila de antemano los materiales de los efectos (chispas, ondas, rayos) para que el primer
// hechizo de la partida no dé un tirón mientras la GPU prepara los shaders.
async function warmup() {
  const tmp = new Clockwork();
  const o = new THREE.Vector3(0, -50, 0);
  burst(scene, tmp, { origin: o, count: 4 });
  burst(scene, tmp, { origin: o, count: 4, additive: false });
  burst(scene, tmp, { origin: o, count: 4, square: true });
  shockwave(scene, tmp, { origin: o, color: '#fff', radius: 1, life: 0.3 });
  const extra = [
    new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff', toneMapped: false })),
    new THREE.Sprite(new THREE.SpriteMaterial({ map: spriteTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })),
  ];
  for (const e of extra) { e.position.copy(o); scene.add(e); }
  try { await renderer.compileAsync(scene, camera); } catch { renderer.compile(scene, camera); }
  pinPrograms();
  renderer.shadowMap.needsUpdate = true;
  flushParticles();
  renderer.render(scene, camera);
  for (const e of extra) scene.remove(e);
  tmp.update(10);
  tmp.update(10);
}

async function warmActor(A) {
  A.root.position.set(0, -50, 0);
  scene.add(A.root);
  A.update(0);
  A.model.traverse((o) => {
    if (!o.isMesh) return;
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) if (o.material[k]) renderer.initTexture(o.material[k]);
  });
  try { await renderer.compileAsync(A.root, camera, scene); } catch { /* se compilará al usarse */ }
  pinPrograms();
  scene.remove(A.root);
  A.dispose();
}

async function boot() {
  const t0 = performance.now();
  let gltf;
  try {
    const pct = $('#splashPct');
    gltf = await loadModels(pack.files, (p) => {
      if (bar) bar.style.transform = `scaleX(${(0.02 + p * 0.9).toFixed(3)})`;
      if (pct) pct.textContent = `${Math.round(p * 90)}%`;
    });
  } catch (err) {
    console.error(err);
    $('#splashMsg').textContent = 'No se pudo cargar. Revisa la conexión.';
    return;
  }
  const assets = prepare(gltf, pack);
  app.assets = assets;
  scene.add(assets.board);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  app.world = buildWorld({ scene, quality: settings.quality, boardBox: assets.boardBox });
  app.world.setReflect?.(tune.level === 0);
  assets.fxLights = app.world.fxLights;
  assets.cast = createCast(assets);
  scene.userData.camera = camera;
  baseObjects = new Set(scene.children);
  // Sube a la GPU antes de enseñar nada, para que el primer giro no dé tirones.
  const first = params.get('view');
  await app.show(first === 'game' ? 'game' : first === 'collection' ? 'collection' : 'home', { data: first === 'game' ? { vs: 'friend' } : params.has('cview') ? { view: params.get('cview') } : undefined });
  app.intro = !!splash && !params.has('nosplash');
  await warmup();
  // Los personajes animados se cargan después, sin bloquear: cada uno se sube a la GPU y se
  // compila antes de usarse, así su primera aparición no da tirones.
  assets.cast.preload(warmActor).then(() => { app.castReady = true; });
  if (bar) bar.style.transform = 'scaleX(1)';
  if ($('#splashPct')) $('#splashPct').textContent = '100%';
  if (!splash) return;
  if (params.has('nosplash')) { splash.remove(); return; }
  setTimeout(() => {
    splash.classList.add('ready');
    $('#splashMsg').textContent = 'Pulsa para entrar';
  }, Math.max(0, 600 - (performance.now() - t0)));
}

if (splash) {
  const go = () => {
    if (!splash.classList.contains('ready')) return;
    startAudio();
    sfx('transform');
    app.intro = false;
    splash.classList.add('out');
    setTimeout(() => splash.remove(), 450);
  };
  splash.addEventListener('click', go);
  addEventListener('keydown', (e) => { if (splash.isConnected && (e.key === 'Enter' || e.key === ' ')) go(); });
}
boot();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
