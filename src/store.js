// Ajustes del jugador, guardados en este dispositivo.
const SKEY = 'am-settings-v1';
const SDEFAULT = { duels: 'full', hints: true, flip: true, quality: 'auto', music: true, sfx: true, haptics: true };
export const settings = (() => {
  try { return { ...SDEFAULT, ...JSON.parse(localStorage.getItem(SKEY)) }; } catch { return { ...SDEFAULT }; }
})();
export function saveSettings() {
  try { localStorage.setItem(SKEY, JSON.stringify(settings)); } catch { /* sin almacenamiento */ }
}
