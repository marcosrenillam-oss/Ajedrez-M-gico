// Sonido sintetizado en el navegador (sin archivos): efectos, música por pack y vibración.
import { settings } from '../store.js';

let ctx = null;
let master, sfxBus, musicBus, verb, noiseBuf;

function init() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC({ latencyHint: 'interactive' });
  master = ctx.createDynamicsCompressor();
  master.threshold.value = -14;
  master.ratio.value = 4;
  master.connect(ctx.destination);
  sfxBus = ctx.createGain();
  musicBus = ctx.createGain();
  sfxBus.gain.value = settings.sfx ? 0.9 : 0;
  musicBus.gain.value = settings.music ? 0.5 : 0;
  sfxBus.connect(master);
  musicBus.connect(master);
  // Reverberación corta generada: da cuerpo a choques y música.
  verb = ctx.createConvolver();
  const len = ctx.sampleRate * 2.2;
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  }
  verb.buffer = ir;
  const vg = ctx.createGain();
  vg.gain.value = 0.35;
  verb.connect(vg).connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) ctx.suspend();
    else ctx.resume();
  });
  return ctx;
}

// Hay que llamarlo desde un toque del usuario (iPhone no deja sonar antes).
export function unlock() {
  if (!init()) return;
  if (ctx.state !== 'running') ctx.resume();
  // Un búfer mudo termina de desbloquear Safari.
  const s = ctx.createBufferSource();
  s.buffer = ctx.createBuffer(1, 1, 22050);
  s.connect(ctx.destination);
  s.start();
}

export function applyVolumes() {
  if (!ctx) return;
  const t = ctx.currentTime;
  sfxBus.gain.setTargetAtTime(settings.sfx ? 0.9 : 0, t, 0.05);
  musicBus.gain.setTargetAtTime(settings.music ? 0.5 : 0, t, 0.3);
}

const ready = () => ctx && ctx.state === 'running';

// ---------- Piezas básicas de síntesis ----------
function out(bus, wet = 0) {
  const g = ctx.createGain();
  g.connect(bus);
  if (wet) {
    const w = ctx.createGain();
    w.gain.value = wet;
    g.connect(w).connect(verb);
  }
  return g;
}

function tone({ f = 440, f2, type = 'sine', t = 0, a = 0.005, d = 0.3, v = 0.3, bus = sfxBus, wet = 0.15, detune = 0 }) {
  const t0 = ctx.currentTime + t;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + d);
  o.detune.value = detune;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(v, t0 + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  o.connect(g).connect(out(bus, wet));
  o.start(t0);
  o.stop(t0 + a + d + 0.05);
}

function noise({ t = 0, a = 0.003, d = 0.2, v = 0.3, type = 'bandpass', f = 1000, f2, q = 1, wet = 0.15 }) {
  const t0 = ctx.currentTime + t;
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = true;
  const fl = ctx.createBiquadFilter();
  fl.type = type;
  fl.Q.value = q;
  fl.frequency.setValueAtTime(f, t0);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t0 + a + d);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(v, t0 + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  s.connect(fl).connect(g).connect(out(sfxBus, wet));
  s.start(t0, Math.random() * 0.5);
  s.stop(t0 + a + d + 0.05);
}

const r = (a, b) => a + Math.random() * (b - a);

// ---------- Efectos ----------
const SFX = {
  tap: () => tone({ f: 660, f2: 520, d: 0.06, v: 0.12, type: 'triangle', wet: 0.05 }),
  hover: () => tone({ f: 1800, d: 0.025, v: 0.04, wet: 0 }),
  select: () => { noise({ f: 2400, q: 3, d: 0.04, v: 0.25, wet: 0.05 }); tone({ f: 520, f2: 480, d: 0.07, v: 0.12, type: 'triangle', wet: 0.05 }); },
  place: () => { noise({ type: 'lowpass', f: 900, d: 0.1, v: 0.45, wet: 0.08 }); tone({ f: 150, f2: 90, d: 0.12, v: 0.35, wet: 0.05 }); noise({ f: 3000, q: 2, d: 0.03, v: 0.12, wet: 0 }); },
  slide: () => noise({ f: 700, f2: 1400, q: 0.7, a: 0.08, d: 0.14, v: 0.07, wet: 0.05 }),
  check: () => { tone({ f: 880, d: 0.6, v: 0.15, type: 'triangle', wet: 0.4 }); tone({ f: 1320, t: 0.1, d: 0.7, v: 0.12, type: 'triangle', wet: 0.4 }); },
  charge: () => {
    for (let i = 0; i < 3; i++) tone({ f: 300 * (i + 1.5), f2: 900 * (i + 1.5), a: 0.2, d: 0.3, v: 0.05, wet: 0.5 });
    noise({ f: 600, f2: 4000, q: 2, a: 0.25, d: 0.2, v: 0.08, wet: 0.4 });
  },
  transform: () => {
    [0, 4, 7, 12, 16].forEach((st, i) => tone({ f: 660 * 2 ** (st / 12), t: i * 0.035, d: 0.35, v: 0.07, type: 'triangle', wet: 0.5 }));
    noise({ f: 400, f2: 3000, q: 0.8, a: 0.05, d: 0.3, v: 0.18, wet: 0.3 });
  },
  whoosh: () => noise({ f: 500, f2: 2600, q: 1.2, a: 0.07, d: 0.16, v: 0.3, wet: 0.1 }),
  clang: () => {
    [523, 1307, 2149, 3401, 4560].forEach((f, i) => tone({ f: f * r(0.98, 1.02), d: 0.9 - i * 0.12, v: 0.14 / (i * 0.5 + 1), type: i ? 'sine' : 'triangle', wet: 0.45 }));
    noise({ f: 5000, q: 1, d: 0.06, v: 0.3, wet: 0.2 });
  },
  impact: () => {
    tone({ f: 110, f2: 38, d: 0.45, v: 0.6, wet: 0.2 });
    noise({ type: 'lowpass', f: 1800, f2: 200, d: 0.4, v: 0.5, wet: 0.3 });
  },
  shatter: () => {
    for (let i = 0; i < 9; i++) noise({ t: i * r(0.02, 0.05), f: r(1500, 5500), q: 6, d: r(0.04, 0.12), v: 0.16, wet: 0.3 });
    noise({ type: 'lowpass', f: 2500, f2: 400, d: 0.35, v: 0.25, wet: 0.3 });
  },
  step: () => { tone({ f: 70, f2: 40, d: 0.15, v: 0.35, wet: 0.1 }); noise({ type: 'lowpass', f: 400, d: 0.1, v: 0.2, wet: 0.1 }); },
  boom: () => {
    tone({ f: 70, f2: 26, d: 0.9, v: 0.8, wet: 0.3 });
    noise({ type: 'lowpass', f: 900, f2: 120, d: 0.8, v: 0.6, wet: 0.5 });
    for (let i = 0; i < 6; i++) noise({ t: 0.05 + i * 0.05, f: r(800, 2500), q: 4, d: 0.1, v: 0.1, wet: 0.3 });
  },
  twang: () => { tone({ f: 180, f2: 140, type: 'sawtooth', d: 0.25, v: 0.12, wet: 0.2 }); noise({ f: 3000, q: 4, d: 0.03, v: 0.2, wet: 0 }); },
  draw: () => noise({ f: 1500, f2: 2500, q: 8, a: 0.25, d: 0.05, v: 0.06, wet: 0.1 }),
  arrow: () => noise({ f: 2500, f2: 900, q: 3, a: 0.02, d: 0.3, v: 0.18, wet: 0.15 }),
  thunk: () => { tone({ f: 220, f2: 110, d: 0.12, v: 0.35, type: 'triangle', wet: 0.1 }); noise({ type: 'lowpass', f: 1200, d: 0.08, v: 0.3 }); },
  spell: () => {
    tone({ f: 200, f2: 1200, type: 'sawtooth', a: 0.4, d: 0.1, v: 0.05, wet: 0.5 });
    for (let i = 0; i < 6; i++) tone({ f: r(1200, 2600), t: i * 0.06, d: 0.25, v: 0.05, wet: 0.6 });
  },
  zap: () => {
    tone({ f: 1400, f2: 180, type: 'square', d: 0.35, v: 0.07, wet: 0.4 });
    tone({ f: 900, f2: 120, type: 'sawtooth', d: 0.4, v: 0.06, wet: 0.4, detune: 15 });
    noise({ f: 3000, f2: 600, q: 1, d: 0.3, v: 0.15, wet: 0.3 });
  },
  blast: () => {
    tone({ f: 140, f2: 40, d: 0.6, v: 0.5, wet: 0.4 });
    [0, 3, 7, 10].forEach((st, i) => tone({ f: 880 * 2 ** (st / 12), t: 0.02 * i, d: 0.8, v: 0.05, type: 'triangle', wet: 0.7 }));
    noise({ f: 2000, f2: 300, q: 0.7, d: 0.5, v: 0.3, wet: 0.5 });
  },
  hooves: (n = 6, gap = 0.11) => { for (let i = 0; i < n; i++) noise({ t: i * gap + (i % 2) * 0.03, type: 'lowpass', f: 700, d: 0.07, v: 0.3, wet: 0.1 }); },
  neigh: () => {
    const t0 = ctx.currentTime, o = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = ctx.createGain(), g = ctx.createGain(), fl = ctx.createBiquadFilter();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(700, t0);
    o.frequency.linearRampToValueAtTime(950, t0 + 0.15);
    o.frequency.exponentialRampToValueAtTime(380, t0 + 0.75);
    lfo.frequency.value = 22; lg.gain.value = 60;
    lfo.connect(lg).connect(o.frequency);
    fl.type = 'bandpass'; fl.frequency.value = 1500; fl.Q.value = 2;
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.16, t0 + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.8);
    o.connect(fl).connect(g).connect(out(sfxBus, 0.3));
    o.start(t0); lfo.start(t0); o.stop(t0 + 0.85); lfo.stop(t0 + 0.85);
  },
  spin: () => { for (let i = 0; i < 3; i++) noise({ t: i * 0.11, f: 600, f2: 2200, q: 1.5, a: 0.05, d: 0.08, v: 0.22, wet: 0.15 }); },
  morph: () => { tone({ f: 900, f2: 300, d: 0.25, v: 0.06, type: 'triangle', wet: 0.4 }); noise({ f: 3000, f2: 800, q: 1, d: 0.2, v: 0.08, wet: 0.3 }); },
  coin: () => { tone({ f: 1318, d: 0.08, v: 0.15, type: 'square', wet: 0.2 }); tone({ f: 1760, t: 0.07, d: 0.35, v: 0.12, type: 'square', wet: 0.3 }); },
  win: () => [0, 4, 7, 12, 16, 19, 24].forEach((st, i) => tone({ f: 392 * 2 ** (st / 12), t: i * 0.09, d: i === 6 ? 1.2 : 0.3, v: 0.12, type: 'triangle', wet: 0.4 })),
  lose: () => [7, 3, 0, -5].forEach((st, i) => tone({ f: 330 * 2 ** (st / 12), t: i * 0.22, d: 0.6, v: 0.11, type: 'triangle', wet: 0.5 })),
  draw_game: () => [0, 5, 7, 5].forEach((st, i) => tone({ f: 392 * 2 ** (st / 12), t: i * 0.16, d: 0.4, v: 0.1, type: 'triangle', wet: 0.4 })),
  swoosh: () => noise({ f: 300, f2: 1500, q: 0.6, a: 0.1, d: 0.15, v: 0.12, wet: 0.2 }),
  // Hechizos de los personajes.
  curse: () => { tone({ f: 220, f2: 880, d: 0.18, v: 0.12, type: 'sawtooth', wet: 0.3 }); noise({ f: 1800, f2: 400, q: 1.4, a: 0.02, d: 0.45, v: 0.3, wet: 0.35 }); tone({ f: 110, f2: 55, t: 0.05, d: 0.5, v: 0.25, wet: 0.4 }); },
  shield: () => { [0, 4, 7].forEach((st, i) => tone({ f: 523 * 2 ** (st / 12), t: i * 0.03, d: 0.9, v: 0.08, type: 'sine', wet: 0.6 })); noise({ f: 900, f2: 3000, q: 0.8, a: 0.15, d: 0.4, v: 0.12, wet: 0.4 }); },
  lift: () => { tone({ f: 330, f2: 990, d: 0.7, v: 0.07, type: 'triangle', wet: 0.5 }); noise({ f: 2000, f2: 5000, q: 3, a: 0.3, d: 0.4, v: 0.05, wet: 0.5 }); },
  cackle: () => { for (let i = 0; i < 7; i++) { const f = 760 - i * 38; tone({ t: i * 0.105, f, f2: f * 0.72, d: 0.085, v: 0.09, type: 'sawtooth', wet: 0.35 }); noise({ t: i * 0.105, f: 1300 - i * 40, q: 5, d: 0.07, v: 0.12, wet: 0.3 }); } },
  ascend: () => { [0, 7, 12, 16, 19].forEach((st, i) => tone({ f: 659 * 2 ** (st / 12), t: i * 0.12, d: 1.4 - i * 0.12, v: 0.06, type: 'sine', wet: 0.7 })); },
  ash: () => noise({ f: 600, f2: 200, q: 0.5, a: 0.3, d: 1.1, v: 0.18, wet: 0.4 }),
  swirl: () => { for (let i = 0; i < 4; i++) noise({ t: i * 0.14, f: 500 + i * 300, f2: 1500 + i * 400, q: 1.2, a: 0.06, d: 0.12, v: 0.14, wet: 0.3 }); },
  disarm: () => { tone({ f: 440, f2: 1320, d: 0.16, v: 0.1, type: 'square', wet: 0.3 }); noise({ f: 2600, f2: 900, q: 1.2, a: 0.01, d: 0.3, v: 0.22, wet: 0.3 }); },
  chirp: () => { for (let i = 0; i < 6; i++) { const f = 2300 + Math.random() * 900; tone({ t: i * 0.07, f, f2: f * 1.25, d: 0.06, v: 0.05, type: 'sine', wet: 0.4 }); } },
  freeze: () => { noise({ f: 4000, f2: 1200, q: 0.8, a: 0.4, d: 1, v: 0.14, wet: 0.6 }); tone({ f: 196, f2: 165, d: 1.3, v: 0.07, type: 'sine', wet: 0.7 }); },
  crystal: () => { [0, 5, 9, 14].forEach((st, i) => tone({ f: 1568 * 2 ** (st / 12), t: i * 0.04, d: 0.5, v: 0.05, type: 'triangle', wet: 0.5 })); noise({ f: 5000, q: 2, d: 0.08, v: 0.2, wet: 0.2 }); },
  snap: () => { noise({ f: 4200, q: 2.5, d: 0.03, v: 0.45, wet: 0.15 }); tone({ f: 1800, f2: 900, d: 0.05, v: 0.08, type: 'triangle', wet: 0.2 }); },
  plop: () => { tone({ f: 260, f2: 720, d: 0.12, v: 0.2, type: 'sine', wet: 0.25 }); noise({ type: 'lowpass', f: 900, d: 0.06, v: 0.2, wet: 0.1 }); },
  hiss: () => noise({ f: 5200, f2: 3800, q: 1.5, a: 0.05, d: 0.7, v: 0.16, wet: 0.2 }),
  screech: () => { tone({ f: 900, f2: 1500, d: 0.18, v: 0.08, type: 'sawtooth', wet: 0.3 }); tone({ f: 1400, f2: 700, t: 0.16, d: 0.3, v: 0.07, type: 'sawtooth', wet: 0.4 }); },
  flame: () => noise({ type: 'lowpass', f: 300, f2: 1800, q: 0.7, a: 0.1, d: 0.7, v: 0.35, wet: 0.3 }),
  flap: () => { for (let i = 0; i < 3; i++) noise({ t: i * 0.13, type: 'lowpass', f: 600, d: 0.08, v: 0.25, wet: 0.1 }); },
  stone: () => { noise({ type: 'lowpass', f: 1600, d: 0.25, v: 0.4, wet: 0.2 }); tone({ f: 90, f2: 50, d: 0.3, v: 0.3, wet: 0.2 }); },
  rumble: () => { noise({ type: 'lowpass', f: 220, a: 0.2, d: 1.2, v: 0.5, wet: 0.3 }); tone({ f: 45, f2: 35, a: 0.2, d: 1.2, v: 0.3, wet: 0.2 }); },
};

export function sfx(name, ...args) {
  if (!ready() || !settings.sfx) return;
  try { SFX[name]?.(...args); } catch { /* el audio nunca debe romper el juego */ }
}

// ---------- Vibración ----------
// Android/Chrome usa navigator.vibrate. En iPhone (Safari 18+) un interruptor nativo oculto
// produce un toque háptico; solo funciona justo después de un toque del usuario.
let iosSwitch = null;
function iosTick() {
  if (!iosSwitch) {
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.cssText = 'position:fixed;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;left:-9px;top:-9px';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    label.append(input);
    document.body.append(label);
    iosSwitch = label;
  }
  iosSwitch.click();
}

export function buzz(pattern = 20) {
  if (!settings.haptics) return;
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
    else if (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent))) {
      const p = Array.isArray(pattern) ? pattern : [pattern];
      let t = 0;
      p.forEach((d, i) => { if (i % 2 === 0) setTimeout(iosTick, t); t += d; });
    }
  } catch { /* sin vibración */ }
}

// ---------- Música generativa por pack ----------
// Cada pack tiene su escala, timbre y tempo; los acordes y arpegios se improvisan sin repetirse igual.
const MOODS = {
  // Infierno: modo frigio, graves de sierra y tempo lento.
  // Duelo de magos: menor natural, campanillas de triángulo sobre colchón suave.
  magos: { root: 50, scale: [0, 2, 3, 5, 7, 8, 10], prog: [0, 5, 2, 6], bpm: 72, pad: 'sine', lead: 'triangle', cut: 1400 },
  infierno: { root: 45, scale: [0, 1, 3, 5, 7, 8, 10], prog: [0, 5, 6, 4], bpm: 68, pad: 'sawtooth', lead: 'sawtooth', cut: 700 },
};

const midi = (n) => 440 * 2 ** ((n - 69) / 12);
let music = { mood: null, timer: 0, next: 0, step: 0, bar: 0 };

function chordNotes(m, degree) {
  const sc = m.scale, n = sc.length;
  return [0, 2, 4].map((k) => {
    const i = degree + k;
    return m.root + sc[i % n] + 12 * Math.floor(i / n);
  });
}

function schedule() {
  const m = music.mood;
  if (!m || !ready()) return;
  const beat = 60 / m.bpm;
  const step = beat / 2;
  while (music.next < ctx.currentTime + 0.25) {
    const t = music.next - ctx.currentTime;
    const s = music.step % 16;
    const degree = m.prog[Math.floor(music.step / 16) % m.prog.length];
    const ch = chordNotes(m, degree);
    if (s === 0) {
      // Colchón de acordes y bajo.
      ch.forEach((n, i) => {
        tone({ f: midi(n), type: m.pad, t, a: m.chip ? 0.02 : 0.9, d: step * 15, v: m.chip ? 0.025 : 0.045, bus: musicBus, wet: 0.6, detune: (i - 1) * 6 });
      });
      tone({ f: midi(ch[0] - 12), type: 'sine', t, a: 0.05, d: step * 7, v: 0.12, bus: musicBus, wet: 0.2 });
      if (m.chip) tone({ f: midi(ch[0] - 12), type: 'triangle', t: t + step * 8, a: 0.02, d: step * 6, v: 0.1, bus: musicBus, wet: 0.1 });
    }
    // Arpegio suelto, más denso en los packs rápidos.
    const dens = m.chip ? 0.7 : 0.38;
    if (Math.random() < dens && (m.chip || s % 2 === 0 || Math.random() < 0.3)) {
      const pool = [...ch, ch[0] + 12, ch[1] + 12];
      const n = pool[Math.floor(Math.random() * pool.length)] + (Math.random() < 0.3 ? 12 : 0);
      tone({ f: midi(n), type: m.lead, t, a: 0.01, d: m.chip ? step * 0.9 : step * 3, v: m.chip ? 0.03 : 0.05, bus: musicBus, wet: 0.55 });
    }
    music.step++;
    music.next += step;
  }
}

export function playMusic(themeId) {
  if (!init()) return;
  const mood = MOODS[themeId] ?? MOODS.magos;
  if (music.mood === mood) return;
  music.mood = mood;
  music.step = 0;
  music.next = ctx.currentTime + 0.1;
  clearInterval(music.timer);
  music.timer = setInterval(schedule, 100);
}
