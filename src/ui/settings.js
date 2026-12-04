// Ajustes del juego.
import { settings, saveSettings } from '../store.js';
import { app, sheet, choice } from '../app.js';
import { applyVolumes, sfx, buzz } from '../core/audio.js';

export function open() {
  const body = document.createElement('div');
  body.className = 'settings';
  const set = (key) => (v) => {
    settings[key] = v === 'true' ? true : v === 'false' ? false : v;
    saveSettings();
    applyVolumes();
    sfx('tap');
    if (key === 'haptics' && settings.haptics) buzz(30);
    if (key === 'quality') app.applyQuality();
  };
  body.append(
    choice('music', 'Música', [[true, 'Sí'], [false, 'No']], settings.music, set('music')),
    choice('sfx', 'Efectos de sonido', [[true, 'Sí'], [false, 'No']], settings.sfx, set('sfx')),
    choice('haptics', 'Vibración', [[true, 'Sí'], [false, 'No']], settings.haptics, set('haptics')),
    choice('duels', 'Animaciones al capturar', [['full', 'Completas'], ['fast', 'Rápidas'], ['off', 'Sin animación']], settings.duels, set('duels')),
    choice('hints', 'Marcar movimientos posibles', [[true, 'Sí'], [false, 'No']], settings.hints, set('hints')),
    choice('flip', 'Girar el tablero en partidas con un amigo', [[true, 'Sí'], [false, 'No']], settings.flip, set('flip')),
    choice('quality', 'Calidad gráfica', [['high', 'Alta'], ['auto', 'Automática'], ['low', 'Ahorro']], settings.quality, set('quality')),
  );
  sheet({ title: 'Ajustes', body, actions: [{ label: 'Listo', value: 'ok', primary: true }] });
}
