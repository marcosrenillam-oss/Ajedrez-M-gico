// Rival de la máquina: búsqueda minimax con poda alfa-beta, en segundo plano.
import { Chess } from 'chess.js';

const VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
// Bonus por casilla (desde el punto de vista de las blancas, fila 8 arriba).
const PST = {
  p: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  n: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  b: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  r: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  k: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
};

function evaluate(chess) {
  let s = 0;
  const rows = chess.board();
  for (let r = 0; r < 8; r++)
    for (let f = 0; f < 8; f++) {
      const p = rows[r][f];
      if (!p) continue;
      const idx = p.color === 'w' ? r * 8 + f : (7 - r) * 8 + f;
      const v = VALUE[p.type] + PST[p.type][idx];
      s += p.color === 'w' ? v : -v;
    }
  return s;
}

let nodes = 0;
function search(chess, depth, alpha, beta, ply) {
  nodes++;
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return chess.inCheck() ? -100000 + ply : 0;
  if (chess.isDraw()) return 0;
  if (depth === 0) return (chess.turn() === 'w' ? 1 : -1) * evaluate(chess);
  moves.sort((a, b) => (b.captured ? VALUE[b.captured] * 10 - VALUE[b.piece] : 0) - (a.captured ? VALUE[a.captured] * 10 - VALUE[a.piece] : 0));
  for (const m of moves) {
    chess.move(m);
    const v = -search(chess, depth - 1, -beta, -alpha, ply + 1);
    chess.undo();
    if (v >= beta) return v;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

self.onmessage = ({ data }) => {
  const { fen, level } = data;
  const chess = new Chess(fen);
  const depth = { easy: 1, normal: 2, hard: 3 }[level] ?? 2;
  const noise = { easy: 90, normal: 20, hard: 4 }[level] ?? 20;
  nodes = 0;
  let best = null, bestV = -Infinity;
  const moves = chess.moves({ verbose: true });
  for (const m of moves) {
    chess.move(m);
    const v = -search(chess, depth - 1, -Infinity, Infinity, 1) + (Math.random() - 0.5) * noise;
    chess.undo();
    if (v > bestV) { bestV = v; best = m; }
  }
  self.postMessage(best ? { from: best.from, to: best.to, promotion: best.promotion, nodes } : null);
};
