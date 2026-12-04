# Ajedrez Mágico

Ajedrez en 3D para el navegador (iPhone, Android, PC, Mac y Chromebook), instalable como app (PWA) y a pantalla completa.

## Qué hay ahora

- **Portada**: el tablero del pack girando despacio y un menú en casillas: Jugar contra la máquina, Con un amigo, Colección, Tienda (próximamente) y Ajustes.
- **Pack Infierno**: tablero de runas en 3D, piezas con peana y sus formas animadas, hechos con Meshy + Mixamo. Escenario generado por código: cielo de humo, volcanes con columnas de humo, suelo de roca con ríos de lava y ascuas.
- **Colección**: set completo (también desde arriba), tablero con los dos bandos, cada pieza con peana y en su forma animada, y una partida simulada en la que capturan todas las piezas.
- **Partida**: reglas completas (chess.js), máquina en un worker con tres niveles, arrastrar o tocar para mover, partida guardada a medias, sonido y vibración.
- **Movimientos**: antes de moverse, cada pieza se transforma y después vuelve a ser pieza en su casilla.
  - Rey: guerrero que camina y derriba de una patada.
  - Reina: avanza con su paso propio, levanta al rival a distancia y lo estampa.
  - Alfil: hechicero que carga y lanza una bola de fuego.
  - Peón: demonio que gira con la espada en llamas.
  - Caballo: jinete que salta al galope (su animación de Mixamo estaba rota; se anima por código).
  - Torre: sin animación; crece, se desliza y aplasta.
- Los dos bandos usan las mismas piezas; el rival lleva el color girado a azul.
- Cada pieza se escala para que su peana ocupe la casilla.

## Modelos

Los GLB del pack están en `public/packs/infierno/`, optimizados con `@gltf-transform/cli` (meshopt + texturas WebP):

| Archivo | Contenido |
| --- | --- |
| `board.glb` | Tablero de runas |
| `pieces.glb` | Set separado en piezas (se usan el alfil, dos peones y el escaparate) |
| `king.glb`, `queen.glb`, `knight.glb`, `rook.glb` | Piezas con peana |
| `king-anim.glb` | Rey sin peana: `Walking`, `Running`, `Spartan_Kick` |
| `queen-anim.glb` | Reina sin peana: `Walking`, `Running`, `Reina_infernal_andar`, `Grip_and_Throw_Down` |
| `bishop-anim.glb` | Alfil sin peana: `Walking`, `Running`, `Crouch_Charge_and_Throw` |
| `pawn-anim.glb` | Peón sin peana: `Walking`, `Running`, `Peon_Demonio` |
| `knight-ride.glb` | Caballo sin peana |

Los clips se limpian al cargar (`src/packs/infierno.js`): se recorta el tramo útil, la cadera se queda en su sitio para que la pieza avance a la velocidad del paso y el giro se corrige para que empiece y acabe mirando al frente. Los tramos y el momento del golpe de cada ataque están en `INFIERNO.roles`.

Para separar un modelo con varias piezas juntas: `tools/split.py` busca las piezas sueltas, `tools/writesplit.py` las nombra y `tools/separar_piezas.py` deja cada una con sus propios vértices, centrada en su peana.

## Desarrollo

```bash
npm install
npm run dev
```

```bash
npm run build
```
