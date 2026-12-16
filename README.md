# Magic Chess: Wizards' Duel

Ajedrez en 3D de magos para el navegador (PWA instalable): la **Luz** contra la **Sombra** sobre un
tablero de mármol con las cuatro casas en las esquinas, dentro de un gran salón gótico con
ventanales, velas flotando, estandartes y braseros.

## Qué hay ahora

- **Pantalla de carga** con la ilustración del salón y barra de progreso.
- **Menú**: el tablero en el salón, visto desde una esquina, con JUGAR y la barra
  Colección · Ranking · Perfil · Ajustes. Al jugar, la cámara vuela hasta el tablero.
- **Partida** contra la máquina (tres niveles) o con un amigo en la misma pantalla.
- **Colección**: el tablero, cada pieza frente a su rival y una partida simulada.
- **Ranking** (partidas terminadas en este dispositivo) y **Perfil** (nombre y bando favorito).
- Movimiento provisional: la pieza se eleva y se desliza con un rastro de magia (azul la luz,
  verde la sombra); el caballo salta en arco; al capturar lanza un hechizo y la rival se deshace
  en chispas. Las animaciones de cada personaje se definirán más adelante.

| | Luz | Sombra |
|---|---|---|
| Rey | Dumbledore | Voldemort |
| Reina | McGonagall | Bellatrix |
| Alfiles (c / f) | Harry / Hermione | Lucius Malfoy / Dementor |
| Caballos (b / g) | Fawkes / Buckbeak | Basilisco / Nagini |
| Torres | Torre del castillo | Torre de la prisión |
| Peones | Dobby (4 variantes) | Mortífagos (6 variantes) |

## Modelos

En `public/packs/magos/`, comprimidos con meshopt y texturas webp:

| Archivo | Contenido | Tamaño |
|---|---|---|
| `board.glb` | Tablero | 2,4 MB |
| `luz.glb` | Las piezas de la luz con sus peanas, un nodo por pieza | 1,9 MB |
| `sombra.glb` | Las piezas de la sombra con sus peanas, un nodo por pieza | 1,8 MB |

Las piezas se separaron de los dos modelos de grupo (componentes conexos agrupados por su huella
en planta); las que compartían peana (Dumbledore con McGonagall, el Dementor con Nagini) se
partieron por el punto más estrecho. Los personajes con esqueleto aún no se usan.

## Desarrollo

```bash
npm install
npm run dev
```

```bash
npm run build
```
