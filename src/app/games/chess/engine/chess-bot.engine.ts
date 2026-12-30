import { Chess, Move } from 'chess.js';
import { getFenPositionKey } from '../models/chess.models';

export type BotDifficulty = 'easy' | 'medium' | 'hard';

const PIECE_VALUES: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

// Piece-square tables from White's perspective (row 0 = rank 8, row 7 = rank 1)
const PAWN_PST = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [50, 50, 50, 50, 50, 50, 50, 50],
  [10, 10, 20, 30, 30, 20, 10, 10],
  [5, 5, 10, 25, 25, 10, 5, 5],
  [0, 0, 0, 20, 20, 0, 0, 0],
  [5, -5, -10, 0, 0, -10, -5, 5],
  [5, 10, 10, -20, -20, 10, 10, 5],
  [0, 0, 0, 0, 0, 0, 0, 0],
];

const KNIGHT_PST = [
  [-50, -40, -30, -30, -30, -30, -40, -50],
  [-40, -20, 0, 0, 0, 0, -20, -40],
  [-30, 0, 10, 15, 15, 10, 0, -30],
  [-30, 5, 15, 20, 20, 15, 5, -30],
  [-30, 0, 15, 20, 20, 15, 0, -30],
  [-30, 5, 10, 15, 15, 10, 5, -30],
  [-40, -20, 0, 5, 5, 0, -20, -40],
  [-50, -40, -30, -30, -30, -30, -40, -50],
];

const BISHOP_PST = [
  [-20, -10, -10, -10, -10, -10, -10, -20],
  [-10, 0, 0, 0, 0, 0, 0, -10],
  [-10, 0, 5, 10, 10, 5, 0, -10],
  [-10, 5, 5, 10, 10, 5, 5, -10],
  [-10, 0, 10, 10, 10, 10, 0, -10],
  [-10, 10, 10, 10, 10, 10, 10, -10],
  [-10, 5, 0, 0, 0, 0, 5, -10],
  [-20, -10, -10, -10, -10, -10, -10, -20],
];

const ROOK_PST = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [5, 10, 10, 10, 10, 10, 10, 5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [0, 0, 0, 5, 5, 0, 0, 0],
];

const QUEEN_PST = [
  [-20, -10, -10, -5, -5, -10, -10, -20],
  [-10, 0, 0, 0, 0, 0, 0, -10],
  [-10, 0, 5, 5, 5, 5, 0, -10],
  [-5, 0, 5, 5, 5, 5, 0, -5],
  [0, 0, 5, 5, 5, 5, 0, -5],
  [-10, 5, 5, 5, 5, 5, 0, -10],
  [-10, 0, 5, 0, 0, 0, 0, -10],
  [-20, -10, -10, -5, -5, -10, -10, -20],
];

const KING_MID_PST = [
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-20, -30, -30, -40, -40, -30, -30, -20],
  [-10, -20, -20, -20, -20, -20, -20, -10],
  [20, 20, 0, 0, 0, 0, 20, 20],
  [20, 30, 10, 0, 0, 10, 30, 20],
];

const KING_END_PST = [
  [-50, -40, -30, -20, -20, -30, -40, -50],
  [-30, -20, -10, 0, 0, -10, -20, -30],
  [-30, -10, 20, 30, 30, 20, -10, -30],
  [-30, -10, 30, 40, 40, 30, -10, -30],
  [-30, -10, 30, 40, 40, 30, -10, -30],
  [-30, -10, 20, 30, 30, 20, -10, -30],
  [-30, -30, 0, 0, 0, 0, -30, -30],
  [-50, -30, -30, -30, -30, -30, -30, -50],
];

const PST_MAP: Record<string, number[][]> = {
  p: PAWN_PST,
  n: KNIGHT_PST,
  b: BISHOP_PST,
  r: ROOK_PST,
  q: QUEEN_PST,
};

function evaluateBoard(chess: Chess): number {
  if (chess.isCheckmate()) {
    return chess.turn() === 'w' ? -99999 : 99999;
  }
  if (chess.isDraw() || chess.isStalemate() || chess.isThreefoldRepetition()) {
    return 0;
  }

  const board = chess.board();
  let nonKingMaterial = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (cell && cell.type !== 'k' && cell.type !== 'p') {
        nonKingMaterial += PIECE_VALUES[cell.type] ?? 0;
      }
    }
  }
  const isEndgame = nonKingMaterial <= 2600;
  const kingPst = isEndgame ? KING_END_PST : KING_MID_PST;

  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      const base = PIECE_VALUES[cell.type] ?? 0;
      const pst = cell.type === 'k' ? kingPst : PST_MAP[cell.type];
      const posBonus = pst ? pst[cell.color === 'w' ? r : 7 - r][c] : 0;
      if (cell.color === 'w') {
        score += base + posBonus;
      } else {
        score -= base + posBonus;
      }
    }
  }
  return score;
}

function orderMoves(moves: Move[]): Move[] {
  return [...moves].sort((a, b) => {
    const scoreA =
      (a.captured ? (PIECE_VALUES[a.captured] ?? 0) * 10 - (PIECE_VALUES[a.piece] ?? 0) : 0) +
      (a.promotion ? 800 : 0);
    const scoreB =
      (b.captured ? (PIECE_VALUES[b.captured] ?? 0) * 10 - (PIECE_VALUES[b.piece] ?? 0) : 0) +
      (b.promotion ? 800 : 0);
    return scoreB - scoreA;
  });
}

function quiescence(
  chess: Chess,
  alpha: number,
  beta: number,
  maximizingWhite: boolean,
  qDepth: number,
  deadline: number
): number {
  const standPat = evaluateBoard(chess);
  if (qDepth <= 0 || chess.isGameOver() || Date.now() >= deadline) {
    return standPat;
  }

  if (maximizingWhite) {
    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;
  } else {
    if (standPat <= alpha) return alpha;
    if (standPat < beta) beta = standPat;
  }

  const tacticalMoves = orderMoves(
    chess.moves({ verbose: true }).filter((m) => m.captured || m.promotion)
  );

  if (maximizingWhite) {
    let best = standPat;
    for (const move of tacticalMoves) {
      if (Date.now() >= deadline) break;
      chess.move(move);
      const val = quiescence(chess, alpha, beta, false, qDepth - 1, deadline);
      chess.undo();
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = standPat;
    for (const move of tacticalMoves) {
      if (Date.now() >= deadline) break;
      chess.move(move);
      const val = quiescence(chess, alpha, beta, true, qDepth - 1, deadline);
      chess.undo();
      if (val < best) best = val;
      if (val < beta) beta = val;
      if (beta <= alpha) break;
    }
    return best;
  }
}

function minimax(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  maximizingWhite: boolean,
  useQuiescence: boolean,
  deadline: number
): number {
  if (chess.isGameOver()) {
    return evaluateBoard(chess);
  }
  if (depth === 0 || Date.now() >= deadline) {
    return useQuiescence
      ? quiescence(chess, alpha, beta, maximizingWhite, 3, deadline)
      : evaluateBoard(chess);
  }

  const moves = orderMoves(chess.moves({ verbose: true }));
  if (maximizingWhite) {
    let maxEval = -Infinity;
    for (const move of moves) {
      chess.move(move);
      const val = minimax(chess, depth - 1, alpha, beta, false, useQuiescence, deadline);
      chess.undo();
      if (val > maxEval) maxEval = val;
      if (val > alpha) alpha = val;
      if (beta <= alpha || Date.now() >= deadline) break;
    }
    return maxEval;
  } else {
    let minEval = Infinity;
    for (const move of moves) {
      chess.move(move);
      const val = minimax(chess, depth - 1, alpha, beta, true, useQuiescence, deadline);
      chess.undo();
      if (val < minEval) minEval = val;
      if (val < beta) beta = val;
      if (beta <= alpha || Date.now() >= deadline) break;
    }
    return minEval;
  }
}

export function pickChessBotMove(
  fen: string,
  difficulty: BotDifficulty,
  positionCounts?: ReadonlyMap<string, number>
): Move | null {
  const chess = new Chess(fen);
  const moves = orderMoves(chess.moves({ verbose: true }));
  if (moves.length === 0) return null;

  // Easy: 35% chance to pick a random legal move, otherwise depth 1 with jitter
  if (difficulty === 'easy' && Math.random() < 0.35) {
    return moves[Math.floor(Math.random() * moves.length)];
  }

  const botIsWhite = chess.turn() === 'w';
  const targetDepth = difficulty === 'easy' ? 1 : difficulty === 'medium' ? 2 : 3;
  const jitter = difficulty === 'easy' ? 60 : difficulty === 'medium' ? 14 : 4;
  const useQuiescence = difficulty === 'hard';
  // Hard cap search time so mobile UI & clocks never stutter
  const deadline = Date.now() + (difficulty === 'hard' ? 550 : 250);

  let bestMove: Move = moves[0];
  let bestScore = botIsWhite ? -Infinity : Infinity;

  for (const move of moves) {
    chess.move(move);
    const nextKey = getFenPositionKey(chess.fen());
    const wouldRepeatThreefold = (positionCounts?.get(nextKey) ?? 0) >= 2;
    const rawScore = wouldRepeatThreefold
      ? 0
      : minimax(chess, targetDepth - 1, -Infinity, Infinity, !botIsWhite, useQuiescence, deadline);
    chess.undo();

    const noise = (Math.random() - 0.5) * jitter;
    const score = rawScore + noise;

    if (botIsWhite) {
      if (score > bestScore) {
        bestScore = score;
        bestMove = move;
      }
    } else {
      if (score < bestScore) {
        bestScore = score;
        bestMove = move;
      }
    }

    if (Date.now() >= deadline) break;
  }

  return bestMove;
}
