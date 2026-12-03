import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/pixelify-sans/latin-600.css';
import '@fontsource/marcellus/latin-400.css';
import '@fontsource/fredoka/latin-500.css';
import '@fontsource/alegreya-sans/latin-500.css';
import './ui.css';
import { Clockwork } from './core/fx.js';
import { Board } from './core/game.js';
import marble from './styles/marble.js';
import voxel from './styles/voxel.js';
import arcane from './styles/arcane.js';
import wood from './styles/wood.js';

const STYLES = [marble, voxel, arcane, wood];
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

// ---------- Encaje responsive: el tablero ocupa el hueco libre que deja la interfaz ----------
function freeRect() {
  const w = innerWidth, h = innerHeight;
  const head = $('.top').getBoundingClientRect();
  const nav = $('.styles').getBoundingClientRect();
  const side = nav.width < w * 0.6;
  return {
    w, h,
    left: 0,
    right: side ? nav.left : w,
    top: side ? Math.min(head.bottom, h * 0.14) : head.bottom,
    bottom: side ? h : nav.top,
  };
}

function applyShift() {
  camera.projectionMatrix.elements[8] = -shift.x;
  camera.projectionMatrix.elements[9] = -shift.y;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

const FIT_POINTS = [];
for (const x of [-4.7, 4.7]) for (const z of [-4.7, 4.7]) { FIT_POINTS.push(new THREE.Vector3(x, 0, z), new THREE.Vector3(x * 0.95, 1.5, z * 0.95)); }

function fitCamera() {
  const r = freeRect();
  const portrait = r.h > r.w * 1.05;
  camera.fov = portrait ? 46 : 34;
  camera.aspect = r.w / r.h;
  camera.updateProjectionMatrix();
  const toNdcX = (px) => (px / r.w) * 2 - 1;
  const toNdcY = (py) => 1 - (py / r.h) * 2;
  const box = { x0: toNdcX(r.left), x1: toNdcX(r.right), y0: toNdcY(r.bottom), y1: toNdcY(r.top) };
  shift.set((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2);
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
  controls.target.set(0, 0, 0);
  camera.position.copy(dir).multiplyScalar(baseDist);
  controls.update();
}

function sizeRenderer() {
  const pr = Math.min(devicePixelRatio, 2) * (current?.style.pixelScale ?? 1);
  renderer.setPixelRatio(pr);
  renderer.setSize(innerWidth, innerHeight, false);
  current?.kit.resize?.(innerWidth, innerHeight, pr);
  canvas.classList.toggle('pixelated', !!current?.style.pixelScale);
  fitCamera();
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
  $('#blurb').textContent = style.blurb;
  document.querySelectorAll('.opt').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.id === style.id)));
}

async function load(id) {
  const style = STYLES.find((s) => s.id === id) ?? STYLES[0];
  canvas.classList.add('swapping');
  await new Promise((r) => setTimeout(r, current ? 180 : 0));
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
  localStorage.setItem('am-style', style.id);
  sizeRenderer();
  board.play();
  requestAnimationFrame(() => canvas.classList.remove('swapping'));
}

function replay() {
  if (!current) return;
  load(current.style.id);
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
  applyShift();
  if (kit.composer) kit.composer.render(dt);
  else renderer.render(scene, camera);
  camera.position.sub(jitter);
});

// ---------- Interfaz ----------
const opts = $('.options');
STYLES.forEach((s) => {
  const b = document.createElement('button');
  b.className = 'opt';
  b.type = 'button';
  b.dataset.id = s.id;
  b.setAttribute('role', 'radio');
  b.innerHTML = `<span class="swatch swatch-${s.id}" aria-hidden="true"></span><span class="opt-text"><span class="opt-name" style="font-family:${s.ui.font.replace(/"/g, "'")}">${s.name}</span><span class="opt-blurb">${s.blurb}</span></span>`;
  b.addEventListener('click', () => current?.style.id !== s.id && load(s.id));
  opts.append(b);
});
$('#replay').addEventListener('click', replay);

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
const onResize = () => { clearTimeout(rt); rt = setTimeout(sizeRenderer, 60); };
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
load(params.get('style') ?? localStorage.getItem('am-style') ?? 'marble');

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
