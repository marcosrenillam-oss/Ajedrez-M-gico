// Portada: el tablero en el gran salón, visto desde una esquina, con JUGAR y la barra de
// secciones. Al jugar, la cámara vuela hasta el tablero (ver app.show).
import { app, $, sheet, choice } from '../app.js';
import { sfx } from '../core/audio.js';
import { profile, saveProfile } from '../store.js';
import { savedGame } from './game.js';
import * as prefs from './settings.js';

export function enter(board) {
  board.setup();
  board.silent = true;
  app.yaw = Math.PI / 4;
  app.view = app.boardView('home');
  $('#home').hidden = false;
}

export function leave() {
  $('#home').hidden = true;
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
  else if (id === 'ranking') ranking();
  else if (id === 'profile') editProfile();
  else if (id === 'play') play();
}

async function play() {
  const s = savedGame();
  const actions = [{ label: 'Con un amigo', value: 'friend' }, { label: 'Contra la máquina', value: 'ai', primary: true }];
  if (s) actions.unshift({ label: 'Seguir la partida', value: 'resume' });
  const v = await sheet({
    title: 'Jugar',
    text: s ? `Tienes una partida a medias (${s.vs === 'ai' ? 'contra la máquina' : 'con un amigo'}, jugada ${Math.ceil(s.moves / 2)}).` : 'Elige contra quién juegas.',
    actions,
  });
  if (!v) return;
  sfx('tap');
  if (v === 'resume') app.show('game', { data: s });
  else if (v === 'friend') app.show('game', { data: { vs: 'friend' } });
  else chooseLevel();
}

async function chooseLevel() {
  let level = localStorage.getItem('am-level') ?? 'normal';
  let side = profile.side ?? 'w';
  const sides = app.pack.sides;
  const body = document.createElement('div');
  body.className = 'settings';
  body.append(
    choice('level', 'Dificultad', [['easy', 'Fácil'], ['normal', 'Normal'], ['hard', 'Difícil']], level, (x) => (level = x)),
    choice('side', 'Tu bando', [['w', `${sides.w.label} (empiezas tú)`], ['b', sides.b.label]], side, (x) => (side = x)),
  );
  const ok = await sheet({ title: 'Contra la máquina', body, actions: [{ label: 'Empezar partida', value: 'go', primary: true }] });
  if (ok !== 'go') return;
  sfx('tap');
  try { localStorage.setItem('am-level', level); } catch { /* sin almacenamiento */ }
  profile.side = side;
  saveProfile();
  app.show('game', { data: { vs: 'ai', level, human: side } });
}

function ranking() {
  const s = profile.stats;
  const body = document.createElement('div');
  const rows = [['easy', 'Fácil'], ['normal', 'Normal'], ['hard', 'Difícil']]
    .map(([k, label]) => { const [w, l, d] = s.ai[k] ?? [0, 0, 0]; return `<tr><td>${label}</td><td>${w}</td><td>${l}</td><td>${d}</td></tr>`; }).join('');
  const f = s.friend;
  body.innerHTML = `
    <table class="stats"><thead><tr><th>Contra la máquina</th><th>Ganadas</th><th>Perdidas</th><th>Tablas</th></tr></thead><tbody>${rows}</tbody></table>
    <table class="stats" style="margin-top:16px"><thead><tr><th>Con un amigo</th><th>${app.pack.sides.w.label}</th><th>${app.pack.sides.b.label}</th><th>Tablas</th></tr></thead>
    <tbody><tr><td>Victorias</td><td>${f.w}</td><td>${f.b}</td><td>${f.draw}</td></tr></tbody></table>`;
  sheet({ title: 'Ranking', text: 'Tus partidas terminadas en este dispositivo.', body, actions: [{ label: 'Vale', value: 'ok', primary: true }] });
}

async function editProfile() {
  const body = document.createElement('div');
  body.className = 'settings';
  const field = document.createElement('label');
  field.className = 'field';
  field.innerHTML = '<span>Tu nombre de mago</span><input type="text" maxlength="20" autocomplete="off" />';
  const input = field.querySelector('input');
  input.value = profile.name ?? '';
  input.style.userSelect = 'text';
  let side = profile.side ?? 'w';
  const sides = app.pack.sides;
  body.append(field, choice('pside', 'Bando favorito', [['w', sides.w.label], ['b', sides.b.label]], side, (x) => (side = x)));
  const ok = await sheet({ title: 'Perfil', body, actions: [{ label: 'Guardar', value: 'ok', primary: true }] });
  if (ok !== 'ok') return;
  profile.name = input.value.trim();
  profile.side = side;
  saveProfile();
  sfx('tap');
}
