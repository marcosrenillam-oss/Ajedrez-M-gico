# Ajedrez Mágico

Ajedrez en 3D para el navegador (iPhone, Android, PC, Mac y Chromebook), instalable como app (PWA) y a pantalla completa.

## Qué hay ahora

- **Portada**: el tablero del pack girando despacio y un menú en casillas: Jugar contra la máquina, Con un amigo, Colección, Tienda (próximamente) y Ajustes.
- **Pack Infierno**: tablero, piezas y rey animado hechos con Meshy + Mixamo. Escenario generado por código: cielo de brasas, cordilleras, mar de lava y ascuas.
- **Colección**: set completo (también desde arriba), tablero con los dos bandos, rey con y sin peana con sus animaciones (caminar, correr, patada) y una partida simulada.
- **Partida**: reglas completas (chess.js), máquina en un worker con tres niveles, arrastrar o tocar para mover, partida guardada a medias, sonido y vibración.
- **Capturas**: el rey se convierte en el guerrero animado, camina, da la patada y vuelve a ser pieza. El resto de piezas saltan sobre su rival, que estalla en fuego y roca.
- Los dos bandos usan las mismas piezas; el rival lleva el color girado a azul. La torre es provisional hasta tener su modelo.

## Modelos

Los GLB del pack están en `public/packs/infierno/`, optimizados con `@gltf-transform/cli` (meshopt + texturas WebP):

| Archivo | Contenido |
| --- | --- |
| `board.glb` | Tablero |
| `pieces.glb` | Set separado en piezas: `king`, `queen`, `bishop`, `knight`, `pawn1`…`pawn5` |
| `king.glb` | Rey con peana (pieza del tablero) |
| `king-anim.glb` | Rey sin peana con esqueleto de Mixamo: `Walking`, `Running`, `Spartan_Kick` |

Para separar un modelo con varias piezas juntas: `tools/split.py` busca las piezas sueltas, `tools/writesplit.py` las nombra y `tools/separar_piezas.py` deja cada una con sus propios vértices, centrada en su peana.

## Desarrollo

```bash
npm install
npm run dev
```

```bash
npm run build
```
