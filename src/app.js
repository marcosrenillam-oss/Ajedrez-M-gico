// Estado compartido entre pantallas y pequeñas utilidades de interfaz.
import { store } from './store.js';

export const app = {};
export const $ = (s, el = document) => el.querySelector(s);

export const coinSvg = '<svg class="coin" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M9 8.5h4.2a2.3 2.3 0 0 1 0 4.6H9.6M9 15.5h5.2" /></svg>';
export const fmt = (n) => n.toLocaleString('es-ES');

export function renderCoins() {
  $('#coins').textContent = fmt(store.coins);
}

let toastT;
export function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('show'), 2400);
}

// Ventana sobre el juego: centrada en ordenador, hoja inferior en móvil.
// actions: [{ label, value, primary }]. Devuelve una promesa con el value elegido (null si se cierra).
let closeCurrent = null;
export function sheet({ title, text = '', body = null, actions = [], dismissable = true }) {
  closeCurrent?.(null);
  const root = $('#sheet');
  const box = $('.sheet-box', root);
  $('#sheetTitle').textContent = title;
  const p = $('#sheetText');
  p.textContent = text;
  p.hidden = !text;
  const slot = $('#sheetBody');
  slot.replaceChildren();
  if (body) slot.append(body);
  const acts = $('#sheetActions');
  acts.replaceChildren();
  $('#sheetClose').hidden = !dismissable;
  root.hidden = false;
  const prevFocus = document.activeElement;
  return new Promise((resolve) => {
    const done = (v) => {
      root.hidden = true;
      closeCurrent = null;
      removeEventListener('keydown', onKey);
      prevFocus?.focus?.();
      resolve(v);
    };
    closeCurrent = done;
    const onKey = (e) => { if (e.key === 'Escape' && dismissable) done(null); };
    addEventListener('keydown', onKey);
    $('#sheetClose').onclick = () => done(null);
    root.onclick = (e) => { if (e.target === root && dismissable) done(null); };
    for (const a of actions) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = a.primary ? 'action' : 'ghost';
      b.textContent = a.label;
      b.onclick = () => done(a.value);
      acts.append(b);
    }
    (acts.querySelector('.action') ?? box.querySelector('button'))?.focus();
  });
}

export const closeSheet = () => closeCurrent?.(null);

// Grupo de opciones tipo interruptor (radio) para ajustes y dificultad.
export function choice(name, label, options, value, onChange) {
  const wrap = document.createElement('fieldset');
  wrap.className = 'choice';
  wrap.innerHTML = `<legend>${label}</legend><div class="seg"></div>`;
  const seg = wrap.querySelector('.seg');
  for (const [v, text] of options) {
    const id = `${name}-${v}`;
    const lab = document.createElement('label');
    lab.htmlFor = id;
    lab.innerHTML = `<input type="radio" name="${name}" id="${id}" value="${v}"${String(v) === String(value) ? ' checked' : ''}><span></span>`;
    lab.querySelector('span').textContent = text;
    lab.querySelector('input').addEventListener('change', () => onChange(v));
    seg.append(lab);
  }
  return wrap;
}
