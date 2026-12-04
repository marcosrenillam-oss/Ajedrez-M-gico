// Portada: el tablero del pack girando despacio detrás de un menú en forma de casillas.
import { app, $, sheet, choice } from '../app.js';
import { sfx } from '../core/audio.js';
import { savedGame } from './game.js';
import * as prefs from './settings.js';

export function enter(board) {
  board.setup();
  board.silent = true;
  app.view = app.boardView('home');
  app.controls.autoRotate = true;
  app.controls.autoRotateSpeed = 0.55;
  $('#home').hidden = false;
}

export function leave() {
  $('#home').hidden = true;
  app.controls.autoRotate = false;
}

export function init() {
  for (const b of document.querySelectorAll('#home [data-go]')) {
    b.addEventListener('click', () => {
      sfx('tap');
      go(b.dataset.go);
    });
  }
}

function go(id) {
  if (id === 'collection') app.show('collection');
  else if (id === 'settings') prefs.open();
  else if (id === 'shop') shop();
  else if (id === 'friend') resumeOr('friend', () => app.show('game', { data: { vs: 'friend' } }));
  else if (id === 'ai') resumeOr('ai', chooseLevel);
}

function shop() {
  sheet({
    title: 'Tienda',
    text: 'Próximamente. Aquí aparecerán los packs nuevos cuando estén terminados.',
    actions: [{ label: 'Vale', value: 'ok', primary: true }],
  });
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
  const sides = app.pack.sides;
  const body = document.createElement('div');
  body.className = 'settings';
  body.append(
    choice('level', 'Dificultad', [['easy', 'Fácil'], ['normal', 'Normal'], ['hard', 'Difícil']], level, (x) => (level = x)),
    choice('side', 'Tus piezas', [['w', `${sides.w.label} (empiezas tú)`], ['b', sides.b.label]], side, (x) => (side = x)),
  );
  const ok = await sheet({ title: 'Jugar contra la máquina', body, actions: [{ label: 'Empezar partida', value: 'go', primary: true }] });
  if (ok !== 'go') return;
  sfx('tap');
  try { localStorage.setItem('am-level', level); localStorage.setItem('am-side', side); } catch { /* sin almacenamiento */ }
  app.show('game', { data: { vs: 'ai', level, human: side } });
}
