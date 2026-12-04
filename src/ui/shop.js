// Tienda y colección de packs. En esta pantalla el tablero de fondo enseña el pack elegido en acción.
import { THEMES } from '../styles/index.js';
import { store, owns, buy, equip } from '../store.js';
import { app, $, coinSvg, fmt, renderCoins, toast } from '../app.js';
import { sfx, buzz } from '../core/audio.js';

const shop = () => $('#shop');
let selected = null;
let onlyOwned = false;

const list = () => (onlyOwned ? THEMES.filter((t) => owns(t.id)) : THEMES);

function renderCards() {
  $('.cards').innerHTML = list().map((t) => {
    const status = store.equipped === t.id ? '<span class="tag tag-on">Equipado</span>'
      : owns(t.id) ? '<span class="tag">Tuyo</span>'
      : `<span class="price">${coinSvg}${fmt(t.price)}</span>`;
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
  else if (store.coins >= t.price) btn.innerHTML = `Comprar por ${coinSvg}${fmt(t.price)}`;
  else { btn.textContent = `Te faltan ${fmt(t.price - store.coins)} monedas`; btn.disabled = true; }
}

function render() {
  renderCoins();
  renderCards();
  renderFoot();
}

export function open({ owned = false } = {}) {
  onlyOwned = owned;
  selected = store.equipped;
  $('#shopTitle').textContent = owned ? 'Tu colección' : 'Tienda de packs';
  $('.shop-note').textContent = owned
    ? 'Los packs que ya tienes. Toca uno para verlo y equípalo cuando quieras.'
    : 'Cada pack cambia el tablero, las piezas, los caballeros y el escenario. Toca uno para verlo en directo.';
  app.show('preview', { theme: selected });
}

// Pantalla de vista previa: la partida de demostración en bucle con el pack elegido.
export function enter(board) {
  selected ??= board.style.id;
  app.setYaw(0, true);
  shop().hidden = false;
  render();
  requestAnimationFrame(() => $('.cards [aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }));
  board.play();
}

export function leave() {
  shop().hidden = true;
}

export function close() {
  sfx('tap');
  app.show('menu');
}

export function init() {
  $('.cards').addEventListener('click', (e) => {
    const card = e.target.closest('.card');
    if (!card) return;
    selected = card.dataset.id;
    sfx('tap');
    document.querySelectorAll('.card').forEach((c) => c.setAttribute('aria-selected', String(c === card)));
    renderFoot();
    app.show('preview', { theme: selected });
  });
  $('#action').addEventListener('click', () => {
    const t = THEMES.find((x) => x.id === selected);
    if (!owns(t.id)) {
      if (!buy(t)) return;
      equip(t.id);
      sfx('coin');
      buzz([20, 40, 30]);
      toast(`Has comprado el pack ${t.name}. Ya está equipado.`);
    } else {
      equip(t.id);
      sfx('transform');
      toast(`Pack ${t.name} equipado.`);
    }
    render();
  });
  $('#closeShop').addEventListener('click', close);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && app.mode === 'preview' && $('#sheet').hidden) close(); });
  renderCoins();
}
