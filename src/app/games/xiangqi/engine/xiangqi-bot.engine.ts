import {
  XiangqiMove,
  XiangqiPiece,
  XiangqiPieceType,
  XiangqiSide,
  XiangqiState,
  getLegalMovesFrom,
  parseXiangqiFen,
} from './xiangqi.engine';

export type XiangqiBotDifficulty = 'easy' | 'medium' | 'hard';

const XQ_VALUES: Record<XiangqiPieceType, number> = {
  k: 10000,
  r: 900,
  c: 450,
  n: 400,
  a: 200,
  b: 200,
  p: 100,
};

function getAllLegalMoves(state: XiangqiState): XiangqiMove[] {
  const moves: XiangqiMove[] = [];
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = state.board[r][c];
      if (p && p.side === state.turn) {
        const list = getLegalMovesFrom(state, r, c);
        for (const m of list) moves.push(m);
      }
    }
  }
  return moves;
}

function posBonus(piece: XiangqiPiece, row: number, col: number): number {
  const centerDist = Math.abs(4 - col);
  const redRow = piece.side === 'red' ? row : 9 - row; // 9 = own back rank, 0 = enemy back rank

  switch (piece.type) {
    case 'p': {
      // Big bonus for crossing the river and approaching enemy palace
      if (redRow <= 4) {
        return 90 + (4 - redRow) * 18 + (4 - centerDist) * 10;
      }
      return (9 - redRow) * 5;
    }
    case 'r':
      return (9 - redRow) * 6 + (4 - centerDist) * 4;
    case 'c':
      return (4 - centerDist) * 10 + (redRow <= 5 ? 18 : 6);
    case 'n':
      return (4 - centerDist) * 12 + (redRow >= 2 && redRow <= 7 ? 20 : -5);
    case 'a':
    case 'b':
      return col === 4 ? 15 : 5;
    case 'k':
      return col === 4 ? 15 : 0;
  }
}

function evaluateXiangqi(state: XiangqiState): number {
  let score = 0;
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = state.board[r][c];
      if (!p) continue;
      const val = XQ_VALUES[p.type] + posBonus(p, r, c);
      score += p.side === 'red' ? val : -val;
    }
  }
  return score;
}

function orderXiangqiMoves(board: (XiangqiPiece | null)[][], moves: XiangqiMove[]): XiangqiMove[] {
  return [...moves].sort((a, b) => {
    const capA = board[a.to.row][a.to.col];
    const capB = board[b.to.row][b.to.col];
    const scoreA = capA ? XQ_VALUES[capA.type] * 10 : 0;
    const scoreB = capB ? XQ_VALUES[capB.type] * 10 : 0;
    return scoreB - scoreA;
  });
}

function cloneAndMove(state: XiangqiState, move: XiangqiMove): XiangqiState {
  const nextBoard = state.board.map((row) => row.slice());
  nextBoard[move.to.row][move.to.col] = nextBoard[move.from.row][move.from.col];
  nextBoard[move.from.row][move.from.col] = null;
  const nextTurn: XiangqiSide = state.turn === 'red' ? 'black' : 'red';
  return { board: nextBoard, turn: nextTurn };
}

function minimax(
  state: XiangqiState,
  depth: number,
  alpha: number,
  beta: number,
  maximizingRed: boolean
): number {
  if (depth === 0) {
    return evaluateXiangqi(state);
  }

  const moves = orderXiangqiMoves(state.board, getAllLegalMoves(state));
  if (moves.length === 0) {
    // Current side has no legal moves -> checkmate/stalemate loss in Xiangqi
    return state.turn === 'red' ? -99999 - depth : 99999 + depth;
  }

  if (maximizingRed) {
    let best = -Infinity;
    for (const m of moves) {
      const val = minimax(cloneAndMove(state, m), depth - 1, alpha, beta, false);
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const m of moves) {
      const val = minimax(cloneAndMove(state, m), depth - 1, alpha, beta, true);
      if (val < best) best = val;
      if (val < beta) beta = val;
      if (beta <= alpha) break;
    }
    return best;
  }
}

export function pickXiangqiBotMove(
  fen: string,
  difficulty: XiangqiBotDifficulty
): XiangqiMove | null {
  const state = parseXiangqiFen(fen);
  const moves = orderXiangqiMoves(state.board, getAllLegalMoves(state));
  if (moves.length === 0) return null;

  if (difficulty === 'easy' && Math.random() < 0.35) {
    return moves[Math.floor(Math.random() * moves.length)];
  }

  const botIsRed = state.turn === 'red';
  // Depth 2 is fast (~30-80ms in JS) and strong for Xiangqi; hard uses depth 3 on top 22 moves
  const depth = difficulty === 'easy' ? 1 : difficulty === 'medium' ? 2 : 3;
  const candidateMoves = difficulty === 'hard' ? moves.slice(0, 22) : moves;
  const jitter = difficulty === 'easy' ? 80 : difficulty === 'medium' ? 18 : 6;

  let bestMove = candidateMoves[0];
  let bestScore = botIsRed ? -Infinity : Infinity;

  for (const m of candidateMoves) {
    const raw = minimax(cloneAndMove(state, m), depth - 1, -Infinity, Infinity, !botIsRed);
    const score = raw + (Math.random() - 0.5) * jitter;

    if (botIsRed) {
      if (score > bestScore) {
        bestScore = score;
        bestMove = m;
      }
    } else {
      if (score < bestScore) {
        bestScore = score;
        bestMove = m;
      }
    }
  }

  return bestMove;
}
