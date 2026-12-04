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
import { store, owns, buy, equip, addCoins } from './store.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
const controls = new OrbitControls(camera, canvas);
Object.assign(controls, { enableZoom: false, enablePan: false, enableDamping: true, dampingFactor: 0.08, rotateSpeed: 0.6, minPolarAngle: 0.2, maxPolarAngle: 1.25 });

let current = null; // { style, kit, scene, clock, board }
let baseDist = 20;
let shift = new THREE.Vector2();
const shiftGoal = new THREE.Vector2();

// ---------- Encaje responsive: el tablero ocupa el hueco libre que deja la interfaz ----------
function freeRect() {
  const w = innerWidth, h = innerHeight;
  const r = { w, h, left: 0, right: w, top: 0, bottom: h };
  if (document.body.classList.contains('thumb')) return r;
  const head = $('.top').getBoundingClientRect();
  const shopOpen = !$('#shop').hidden;
  const panel = (shopOpen ? $('#shop') : $('.dock')).getBoundingClientRect();
  const side = shopOpen && panel.width < w * 0.6;
  if (side) {
    r.right = panel.left;
    r.top = Math.min(head.bottom, h * 0.14);
  } else {
    r.top = head.bottom;
    r.bottom = panel.top;
  }
  return r;
}

function applyShift() {
  camera.projectionMatrix.elements[8] = -shift.x;
  camera.projectionMatrix.elements[9] = -shift.y;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

const FIT_POINTS = [];
for (const x of [-4.7, 4.7]) for (const z of [-4.7, 4.7]) { FIT_POINTS.push(new THREE.Vector3(x, 0, z), new THREE.Vector3(x * 0.95, 1.5, z * 0.95)); }

function fitCamera(soft = false) {
  const r = freeRect();
  const portrait = r.h > r.w * 1.05;
  camera.fov = portrait ? 46 : 34;
  camera.aspect = r.w / r.h;
  camera.updateProjectionMatrix();
  const toNdcX = (px) => (px / r.w) * 2 - 1;
  const toNdcY = (py) => 1 - (py / r.h) * 2;
  const box = { x0: toNdcX(r.left), x1: toNdcX(r.right), y0: toNdcY(r.bottom), y1: toNdcY(r.top) };
  const prevShift = shift.clone();
  shift.set((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2);
  shiftGoal.copy(shift);
  applyShift();
  const mx = (box.x1 - box.x0) * 0.47, my = (box.y1 - box.y0) * 0.47;
  const polar = portrait ? 0.62 : 0.9;
  const dir = new THREE.Vector3().setFromSphericalCoords(1, polar, 0);
  const v = new THREE.Vector3();
  let lo = 4, hi = 120;
  for (let i = 0; i < 28; i++) {
    const d = (lo + hi) / 2;
    camera.position.copy(dir).multiplyScalar(d);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const ok = FIT_POINTS.every((p) => {
      v.copy(p).project(camera);
      return Math.abs(v.x - shift.x) <= mx && Math.abs(v.y - shift.y) <= my;
    });
    if (ok) hi = d; else lo = d;
  }
  baseDist = hi;
  if (soft && current) {
    // Transición suave: la cámara vuelve a su sitio y el encuadre se desliza en el bucle.
    camera.position.copy(savedCam);
    shift.copy(prevShift);
    applyShift();
    return;
  }
  controls.target.set(0, 0, 0);
  camera.position.copy(dir).multiplyScalar(baseDist);
  controls.update();
}
const savedCam = new THREE.Vector3();

// La niebla de cada pack está pensada para la cámara de ordenador; si la cámara se aleja (móvil en vertical), se aleja también la niebla.
const fogBase = new WeakMap();
function fitFog() {
  const fog = current?.scene.fog;
  if (!fog) return;
  if (!fogBase.has(fog)) fogBase.set(fog, fog.isFogExp2 ? { density: fog.density } : { near: fog.near, far: fog.far });
  const b = fogBase.get(fog);
  const k = Math.max(1, baseDist / 17);
  if (fog.isFogExp2) fog.density = b.density / k;
  else { fog.near = b.near * k; fog.far = b.far * k; }
}
function refit() {
  savedCam.copy(camera.position);
  fitCamera(true);
}

function sizeRenderer(soft = false) {
  const pr = Math.min(devicePixelRatio, 2) * (current?.style.pixelScale ?? 1);
  renderer.setPixelRatio(pr);
  renderer.setSize(innerWidth, innerHeight, false);
  current?.kit.resize?.(innerWidth, innerHeight, pr);
  canvas.classList.toggle('pixelated', !!current?.style.pixelScale);
  if (soft) refit(); else fitCamera();
  fitFog();
}

// ---------- Cambio de estilo ----------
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
  document.body.dataset.style = style.id;
}

let loadSeq = 0;
async function load(id, { soft = false } = {}) {
  const style = THEMES.find((s) => s.id === id) ?? THEMES[0];
  if (current?.style.id === style.id) return;
  const token = ++loadSeq;
  canvas.classList.add('swapping');
  await new Promise((r) => setTimeout(r, current ? 180 : 0));
  if (token !== loadSeq) return;
  if (current) {
    current.clock.stop();
    current.kit.dispose?.();
    disposeScene(current.scene);
  }
  const scene = new THREE.Scene();
  const clock = new Clockwork();
  setUI(style);
  const kit = style.build({ scene, renderer, camera, clock });
  const board = new Board(scene, clock, style, kit, camera);
  if (scene.background?.isColor) document.querySelector('meta[name="theme-color"]').content = '#' + scene.background.getHexString();
  current = { style, kit, scene, clock, board };
  sizeRenderer(soft);
  board.play();
  requestAnimationFrame(() => canvas.classList.remove('swapping'));
}

function replay() {
  if (!current) return;
  const id = current.style.id;
  current.clock.stop();
  current.kit.dispose?.();
  disposeScene(current.scene);
  current = null;
  load(id);
}

// ---------- Bucle ----------
const timer = new THREE.Timer();
const tmp = new THREE.Vector3();
let elapsed = 0;
renderer.setAnimationLoop((now) => {
  timer.update(now);
  const dt = Math.min(timer.getDelta(), 1 / 20);
  elapsed += dt;
  if (!current || ffBusy) return;
  const { clock, kit, board, scene } = current;
  clock.update(dt);
  kit.update?.(dt, elapsed);

  // Cámara de cine: sigue el combate y se acerca un poco.
  const k = 1 - Math.exp(-dt * 2.5);
  tmp.copy(board.focus).sub(controls.target).multiplyScalar(k);
  controls.target.add(tmp);
  camera.position.add(tmp);
  const off = camera.position.clone().sub(controls.target);
  off.setLength(THREE.MathUtils.lerp(off.length(), baseDist * board.zoom, k));
  camera.position.copy(controls.target).add(off);
  controls.update();

  board.shake *= Math.exp(-dt * 9);
  const s = board.shake;
  const jitter = tmp.set((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  camera.position.add(jitter);
  camera.updateMatrixWorld();
  shift.lerp(shiftGoal, k * 1.6);
  applyShift();
  if (kit.composer) kit.composer.render(dt);
  else renderer.render(scene, camera);
  camera.position.sub(jitter);
});

// ---------- Tienda ----------
const coinSvg = '<svg class="coin" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M9 8.5h4.2a2.3 2.3 0 0 1 0 4.6H9.6M9 15.5h5.2" /></svg>';
const shop = $('#shop');
const cards = $('.cards');
let selected = store.equipped;

function renderCoins() {
  $('#coins').textContent = store.coins.toLocaleString('es-ES');
}

function renderCards() {
  cards.innerHTML = THEMES.map((t) => {
    const status = store.equipped === t.id ? '<span class="tag tag-on">Equipado</span>'
      : owns(t.id) ? '<span class="tag">Tuyo</span>'
      : `<span class="price">${coinSvg}${t.price.toLocaleString('es-ES')}</span>`;
    return `<button class="card" type="button" role="option" data-id="${t.id}" aria-selected="${t.id === selected}">
      <img src="./thumbs/${t.id}.jpg" alt="" loading="lazy" width="320" height="200" />
      <span class="card-row"><span class="card-name" style="font-family:${t.ui.font.replace(/"/g, "'")}">${t.name}</span>${status}</span>
    </button>`;
  }).join('');
}

function renderFoot() {
  const t = THEMES.find((x) => x.id === selected);
  $('#selName').textContent = t.name;
  $('#selBlurb').textContent = t.blurb;
  const btn = $('#action');
  btn.disabled = false;
  if (store.equipped === t.id) { btn.textContent = 'Equipado'; btn.disabled = true; }
  else if (owns(t.id)) btn.textContent = 'Equipar';
  else if (store.coins >= t.price) btn.innerHTML = `Comprar por ${coinSvg}${t.price.toLocaleString('es-ES')}`;
  else { btn.textContent = `Te faltan ${(t.price - store.coins).toLocaleString('es-ES')} monedas`; btn.disabled = true; }
  $('#eqName').textContent = THEMES.find((x) => x.id === store.equipped).name;
}

function renderShop() { renderCoins(); renderCards(); renderFoot(); }

let toastT;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('show'), 2200);
}

function openShop() {
  selected = current?.style.id ?? store.equipped;
  shop.hidden = false;
  $('.dock').hidden = true;
  renderShop();
  sizeRenderer(true);
  cards.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  $('#closeShop').focus();
}

function closeShop() {
  shop.hidden = true;
  $('.dock').hidden = false;
  $('#openShop').focus();
  if (current?.style.id !== store.equipped) load(store.equipped, { soft: true });
  else sizeRenderer(true);
}

cards.addEventListener('click', (e) => {
  const card = e.target.closest('.card');
  if (!card) return;
  selected = card.dataset.id;
  cards.querySelectorAll('.card').forEach((c) => c.setAttribute('aria-selected', String(c === card)));
  renderFoot();
  load(selected, { soft: true });
});

$('#action').addEventListener('click', () => {
  const t = THEMES.find((x) => x.id === selected);
  if (!owns(t.id)) {
    if (!buy(t)) return;
    equip(t.id);
    toast(`Has comprado el pack ${t.name}. Ya está equipado.`);
  } else {
    equip(t.id);
    toast(`Pack ${t.name} equipado.`);
  }
  renderShop();
});

$('#devCoins').addEventListener('click', () => { addCoins(1000); renderShop(); toast('Añadidas 1.000 monedas de prueba.'); });
$('#openShop').addEventListener('click', openShop);
$('#closeShop').addEventListener('click', closeShop);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !shop.hidden) closeShop(); });
$('#replay').addEventListener('click', replay);
renderShop();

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
const onResize = () => { clearTimeout(rt); rt = setTimeout(() => sizeRenderer(), 60); };
addEventListener('resize', onResize);
screen.orientation?.addEventListener('change', onResize);

const params = new URLSearchParams(location.search);
// Para pruebas: adelanta la animación sin esperar en tiempo real.
let ffBusy = false;
window.__ff = async (sec) => {
  ffBusy = true;
  for (let t = 0; t < sec; t += 1 / 30) {
    current.clock.update(1 / 30);
    current.kit.update?.(1 / 30, (elapsed += 1 / 30));
    for (let i = 0; i < 8; i++) await Promise.resolve();
  }
  ffBusy = false;
};
if (params.has('thumb')) document.body.classList.add('thumb');
load(params.get('style') ?? (owns(store.equipped) ? store.equipped : DEFAULT_THEME));

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
