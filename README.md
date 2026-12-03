# Ajedrez Mágico

Ajedrez en 3D donde cada captura es un duelo: la pieza se transforma en caballero,
avanza, golpea con la espada y la pieza rival estalla en pedazos.

Fase actual: **laboratorio de estilos**, con 4 estéticas jugando la misma captura en bucle
(Mármol, Vóxel, Arcano y Madera) para elegir la dirección visual.

- Web app instalable (PWA): pantalla completa, sin zoom, icono propio, vertical y horizontal.
- Three.js + Vite, sin servidor.

```bash
npm install
npm run dev      # desarrollo (abre también desde el móvil en la misma red)
npm run build    # genera dist/
```

Truco de pruebas: `?style=marble|voxel|arcane|wood` abre un estilo directamente.
