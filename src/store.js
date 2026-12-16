// Ajustes del jugador, guardados en este dispositivo.
const SKEY = 'am-settings-v1';
const SDEFAULT = { duels: 'full', hints: true, flip: true, quality: 'auto', music: true, sfx: true, haptics: true };
export const settings = (() => {
  try { return { ...SDEFAULT, ...JSON.parse(localStorage.getItem(SKEY)) }; } catch { return { ...SDEFAULT }; }
})();
export function saveSettings() {
  try { localStorage.setItem(SKEY, JSON.stringify(settings)); } catch { /* sin almacenamiento */ }
}

// Perfil y récord de partidas (para Perfil y Ranking).
const PKEY = 'am-profile-v1';
const PDEFAULT = { name: '', side: 'w', stats: { ai: { easy: [0, 0, 0], normal: [0, 0, 0], hard: [0, 0, 0] }, friend: { w: 0, b: 0, draw: 0 } } };
export const profile = (() => {
  try {
    const p = JSON.parse(localStorage.getItem(PKEY));
    return { ...PDEFAULT, ...p, stats: { ...PDEFAULT.stats, ...p?.stats } };
  } catch { return structuredClone(PDEFAULT); }
})();
export function saveProfile() {
  try { localStorage.setItem(PKEY, JSON.stringify(profile)); } catch { /* sin almacenamiento */ }
}
// stats.ai[nivel] = [ganadas, perdidas, tablas]; stats.friend = victorias de cada bando y tablas.
export function recordResult({ vs, level, human, winner }) {
  const s = profile.stats;
  if (vs === 'ai') {
    const row = (s.ai[level] ??= [0, 0, 0]);
    row[!winner ? 2 : winner === human ? 0 : 1]++;
  } else {
    s.friend[winner ?? 'draw']++;
  }
  saveProfile();
}
