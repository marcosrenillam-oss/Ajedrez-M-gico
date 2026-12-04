import marble from './marble.js';
import wood from './wood.js';
import voxel from './voxel.js';
import jade from './jade.js';
import candy from './candy.js';
import ice from './ice.js';
import arcane from './arcane.js';
import lava from './lava.js';
import spectral from './spectral.js';
import neon from './neon.js';

// Packs de la tienda. Mármol es el estilo base y viene de serie.
export const THEMES = [
  { ...marble, price: 0 },
  { ...wood, price: 600 },
  { ...voxel, price: 800 },
  { ...jade, price: 900 },
  { ...candy, price: 900 },
  { ...ice, price: 1200 },
  { ...arcane, price: 1500 },
  { ...lava, price: 1500 },
  { ...spectral, price: 1800 },
  { ...neon, price: 2000 },
];
export const DEFAULT_THEME = 'marble';
