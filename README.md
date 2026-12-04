# Ajedrez Mágico

Ajedrez en 3D donde cada captura es un duelo: la pieza se transforma en su guerrero
y derrota a la rival, que estalla en pedazos. Cada pieza tiene su guerrero y su ataque
(`src/core/units.js` y `src/core/duel.js`), hechos del material del pack equipado:

| Pieza | Guerrero | Ataque |
| --- | --- | --- |
| Peón | Soldado con espada y escudo | Tajo por encima de la cabeza |
| Caballo | Jinete con lanza | El caballo se encabrita y salta sobre la rival |
| Alfil | Arquero encapuchado | Dispara una flecha desde su casilla |
| Torre | Coloso de piedra almenado | Salta y aplasta con los dos puños |
| Dama | Hechicera con báculo | Levita y lanza un hechizo |
| Rey | Rey con corona y espadón | Giro con el espadón y mandoble final |

Estilo principal: **Mármol**. El resto son **packs cosméticos** de la tienda; al equipar uno
cambia todo (tablero, piezas, caballeros, efectos, escenario y letra de la interfaz):

| Pack | Precio |
| --- | --- |
| Mármol | de serie |
| Madera | 600 |
| Vóxel | 800 |
| Jade | 900 |
| Caramelo | 900 |
| Hielo | 1.200 |
| Arcano | 1.500 |
| Volcán | 1.500 |
| Espectral | 1.800 |
| Neón | 2.000 |

Se empieza con 1.500 monedas. Monedas, packs comprados y pack equipado se guardan en el
dispositivo (`localStorage`). Cada pack vive en `src/styles/<id>.js` y se registra en
`src/styles/index.js`; sus miniaturas están en `public/thumbs/`.

- Web app instalable (PWA): pantalla completa, sin zoom, icono propio, vertical y horizontal.
- Portada-tablero: Jugar (máquina en 3 niveles), Con un amigo, Tienda, Colección y Ajustes.
- Se juega tocando o arrastrando las piezas. La partida a medias se guarda y se retoma desde la portada.
- Sonido sintetizado en el navegador (`src/core/audio.js`): efectos, música propia de cada pack y vibración.
- Three.js + Vite, sin servidor.

```bash
npm install
npm run dev      # desarrollo (abre también desde el móvil en la misma red)
npm run build    # genera dist/
```

Trucos de pruebas: `?style=<id>` abre un pack directamente, `?thumb=1` oculta la interfaz (así se generan las miniaturas) y `?nosplash` salta la pantalla de carga.
