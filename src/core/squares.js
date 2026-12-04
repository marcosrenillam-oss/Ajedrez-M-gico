import * as THREE from 'three';

// Una casilla mide 1; a1 queda abajo a la izquierda visto desde las rojas (blancas).
export function squarePos(sq) {
  const file = sq.charCodeAt(0) - 97;
  const rank = Number(sq[1]) - 1;
  return new THREE.Vector3(file - 3.5, 0, 3.5 - rank);
}

export function squareAt(p) {
  if (!p || Math.abs(p.x) >= 4 || Math.abs(p.z) >= 4) return null;
  return 'abcdefgh'[Math.floor(p.x + 4)] + (8 - Math.floor(p.z + 4));
}

export const START = (() => {
  const back = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'];
  const list = [];
  'abcdefgh'.split('').forEach((f, i) => {
    list.push([`${f}1`, back[i], 'white'], [`${f}2`, 'pawn', 'white'], [`${f}7`, 'pawn', 'black'], [`${f}8`, back[i], 'black']);
  });
  return list;
})();
