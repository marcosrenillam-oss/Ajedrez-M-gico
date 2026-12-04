// Monedas y packs del jugador, guardados en este dispositivo.
const KEY = 'am-store-v1';
const START = { coins: 1500, owned: ['marble'], equipped: 'marble' };

function read() {
  try { return { ...START, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return { ...START }; }
}

export const store = read();

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* sin almacenamiento: se juega igual */ }
}

export const owns = (id) => store.owned.includes(id);

export function buy(theme) {
  if (owns(theme.id) || store.coins < theme.price) return false;
  store.coins -= theme.price;
  store.owned.push(theme.id);
  save();
  return true;
}

export function equip(id) {
  if (!owns(id)) return false;
  store.equipped = id;
  save();
  return true;
}

export function addCoins(n) {
  store.coins += n;
  save();
}

// Ajustes del jugador.
const SKEY = 'am-settings-v1';
const SDEFAULT = { duels: 'full', hints: true, flip: true, quality: 'auto', music: true, sfx: true, haptics: true };
export const settings = (() => {
  try { return { ...SDEFAULT, ...JSON.parse(localStorage.getItem(SKEY)) }; } catch { return { ...SDEFAULT }; }
})();
export function saveSettings() {
  try { localStorage.setItem(SKEY, JSON.stringify(settings)); } catch { /* sin almacenamiento */ }
}
