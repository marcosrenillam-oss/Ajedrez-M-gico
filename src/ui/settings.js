// Ajustes del juego.
import { settings, saveSettings, addCoins } from '../store.js';
import { app, sheet, choice, renderCoins, toast } from '../app.js';
import { applyVolumes, sfx, buzz } from '../core/audio.js';

export function open() {
  const body = document.createElement('div');
  body.className = 'settings';
  const set = (key, reload) => (v) => {
    settings[key] = v === 'true' ? true : v === 'false' ? false : v;
    saveSettings();
    applyVolumes();
    sfx('tap');
    if (key === 'haptics' && settings.haptics) buzz(30);
    if (reload) app.show(app.mode, { theme: app.current.style.id, rebuild: true });
  };
  body.append(
    choice('music', 'Música', [[true, 'Sí'], [false, 'No']], settings.music, set('music')),
    choice('sfx', 'Efectos de sonido', [[true, 'Sí'], [false, 'No']], settings.sfx, set('sfx')),
    choice('haptics', 'Vibración', [[true, 'Sí'], [false, 'No']], settings.haptics, set('haptics')),
    choice('duels', 'Duelos al capturar', [['full', 'Completos'], ['fast', 'Rápidos'], ['off', 'Sin duelo']], settings.duels, set('duels')),
    choice('hints', 'Marcar movimientos posibles', [[true, 'Sí'], [false, 'No']], settings.hints, set('hints')),
    choice('flip', 'Girar el tablero en partidas con un amigo', [[true, 'Sí'], [false, 'No']], settings.flip, set('flip')),
    choice('quality', 'Calidad gráfica', [['high', 'Alta'], ['auto', 'Automática'], ['low', 'Ahorro']], settings.quality, set('quality', true)),
  );
  const dev = document.createElement('button');
  dev.type = 'button';
  dev.className = 'dev';
  dev.textContent = 'Sumar 1.000 monedas de prueba';
  dev.onclick = () => { sfx('coin'); addCoins(1000); renderCoins(); toast('Añadidas 1.000 monedas de prueba.'); };
  body.append(dev);
  sheet({ title: 'Ajustes', body, actions: [{ label: 'Listo', value: 'ok', primary: true }] });
}

export function init() {}
