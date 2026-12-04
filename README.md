# Ajedrez Mágico

Ajedrez en 3D donde cada captura es un duelo: la pieza se transforma en caballero,
avanza, golpea con la espada y la pieza rival estalla en pedazos.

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
- Three.js + Vite, sin servidor.

```bash
npm install
npm run dev      # desarrollo (abre también desde el móvil en la misma red)
npm run build    # genera dist/
```

Trucos de pruebas: `?style=<id>` abre un pack directamente y `?thumb=1` oculta la interfaz (así se generan las miniaturas).
