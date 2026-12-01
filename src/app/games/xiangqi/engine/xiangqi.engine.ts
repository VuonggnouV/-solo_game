export type XiangqiSide = 'red' | 'black';
export type XiangqiPieceType = 'k' | 'a' | 'b' | 'n' | 'r' | 'c' | 'p';

export interface XiangqiPiece {
  type: XiangqiPieceType;
  side: XiangqiSide;
}

export interface XiangqiPos {
  row: number; // 0 (Black back rank) .. 9 (Red back rank)
  col: number; // 0 .. 8
}

export interface XiangqiMove {
  from: XiangqiPos;
  to: XiangqiPos;
  isCapture: boolean;
}

export interface XiangqiState {
  board: (XiangqiPiece | null)[][];
  turn: XiangqiSide;
}

export interface XiangqiMoveResult {
  nextState: XiangqiState;
  nextFen: string;
  captured: XiangqiPiece | null;
  isCheck: boolean;
  isGameOver: boolean;
  endReason: 'checkmate' | 'stalemate' | null;
}

export const INITIAL_XIANGQI_FEN =
  'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR r';

export const XIANGQI_LABELS: Record<XiangqiSide, Record<XiangqiPieceType, { han: string; vi: string }>> = {
  red: {
    k: { han: '帥', vi: 'Tướng' },
    a: { han: '仕', vi: 'Sĩ' },
    b: { han: '相', vi: 'Tượng' },
    n: { han: '傌', vi: 'Mã' },
    r: { han: '俥', vi: 'Xe' },
    c: { han: '炮', vi: 'Pháo' },
    p: { han: '兵', vi: 'Binh' },
  },
  black: {
    k: { han: '將', vi: 'Tướng' },
    a: { han: '士', vi: 'Sĩ' },
    b: { han: '象', vi: 'Tượng' },
    n: { han: '馬', vi: 'Mã' },
    r: { han: '車', vi: 'Xe' },
    c: { han: '砲', vi: 'Pháo' },
    p: { han: '卒', vi: 'Tốt' },
  },
};

export function parseXiangqiFen(fen: string): XiangqiState {
  const parts = (fen || INITIAL_XIANGQI_FEN).trim().split(/\s+/);
  const rows = (parts[0] ?? '').split('/');
  const turn: XiangqiSide = parts[1] === 'b' ? 'black' : 'red';

  const board: (XiangqiPiece | null)[][] = Array.from({ length: 10 }, () =>
    Array.from({ length: 9 }, () => null)
  );

  for (let r = 0; r < 10 && r < rows.length; r++) {
    let c = 0;
    for (const ch of rows[r]) {
      if (c >= 9) break;
      if (ch >= '1' && ch <= '9') {
        c += Number(ch);
      } else {
        const lower = ch.toLowerCase();
        if (
          lower === 'k' ||
          lower === 'a' ||
          lower === 'b' ||
          lower === 'n' ||
          lower === 'r' ||
          lower === 'c' ||
          lower === 'p'
        ) {
          board[r][c] = {
            type: lower,
            side: ch === ch.toUpperCase() ? 'red' : 'black',
          };
        }
        c++;
      }
    }
  }

  return { board, turn };
}

export function serializeXiangqiFen(state: XiangqiState): string {
  const rows: string[] = [];
  for (let r = 0; r < 10; r++) {
    let rowStr = '';
    let empty = 0;
    for (let c = 0; c < 9; c++) {
      const cell = state.board[r][c];
      if (!cell) {
        empty++;
      } else {
        if (empty > 0) {
          rowStr += String(empty);
          empty = 0;
        }
        rowStr += cell.side === 'red' ? cell.type.toUpperCase() : cell.type;
      }
    }
    if (empty > 0) rowStr += String(empty);
    rows.push(rowStr);
  }
  return `${rows.join('/')} ${state.turn === 'red' ? 'r' : 'b'}`;
}

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 10 && c >= 0 && c < 9;
}

function inPalace(r: number, c: number, side: XiangqiSide): boolean {
  if (c < 3 || c > 5) return false;
  return side === 'red' ? r >= 7 && r <= 9 : r >= 0 && r <= 2;
}

function cloneBoard(board: (XiangqiPiece | null)[][]): (XiangqiPiece | null)[][] {
  return board.map((row) => row.slice());
}

export function findGeneral(board: (XiangqiPiece | null)[][], side: XiangqiSide): XiangqiPos | null {
  const rStart = side === 'red' ? 7 : 0;
  const rEnd = side === 'red' ? 9 : 2;
  for (let r = rStart; r <= rEnd; r++) {
    for (let c = 3; c <= 5; c++) {
      const p = board[r][c];
      if (p && p.side === side && p.type === 'k') {
        return { row: r, col: c };
      }
    }
  }
  return null;
}

export function areGeneralsFacing(board: (XiangqiPiece | null)[][]): boolean {
  const redK = findGeneral(board, 'red');
  const blackK = findGeneral(board, 'black');
  if (!redK || !blackK || redK.col !== blackK.col) return false;

  for (let r = blackK.row + 1; r < redK.row; r++) {
    if (board[r][redK.col] !== null) return false;
  }
  return true;
}

function getPseudoLegalMoves(
  board: (XiangqiPiece | null)[][],
  row: number,
  col: number
): XiangqiPos[] {
  const piece = board[row][col];
  if (!piece) return [];

  const targets: XiangqiPos[] = [];
  const { type, side } = piece;

  const canLand = (r: number, c: number): boolean => {
    if (!inBounds(r, c)) return false;
    const target = board[r][c];
    return !target || target.side !== side;
  };

  switch (type) {
    case 'k': {
      const dirs = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];
      for (const [dr, dc] of dirs) {
        const nr = row + dr;
        const nc = col + dc;
        if (inPalace(nr, nc, side) && canLand(nr, nc)) {
          targets.push({ row: nr, col: nc });
        }
      }
      break;
    }

    case 'a': {
      const dirs = [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
      ];
      for (const [dr, dc] of dirs) {
        const nr = row + dr;
        const nc = col + dc;
        if (inPalace(nr, nc, side) && canLand(nr, nc)) {
          targets.push({ row: nr, col: nc });
        }
      }
      break;
    }

    case 'b': {
      const dirs = [
        [-2, -2],
        [-2, 2],
        [2, -2],
        [2, 2],
      ];
      for (const [dr, dc] of dirs) {
        const nr = row + dr;
        const nc = col + dc;
        const eyeR = row + dr / 2;
        const eyeC = col + dc / 2;
        if (!inBounds(nr, nc)) continue;
        // Cannot cross river
        if (side === 'red' && nr < 5) continue;
        if (side === 'black' && nr > 4) continue;
        // Elephant eye blocked
        if (board[eyeR][eyeC] !== null) continue;
        if (canLand(nr, nc)) {
          targets.push({ row: nr, col: nc });
        }
      }
      break;
    }

    case 'n': {
      const jumps: [number, number, number, number][] = [
        [-2, -1, -1, 0],
        [-2, 1, -1, 0],
        [2, -1, 1, 0],
        [2, 1, 1, 0],
        [-1, -2, 0, -1],
        [1, -2, 0, -1],
        [-1, 2, 0, 1],
        [1, 2, 0, 1],
      ];
      for (const [dr, dc, legR, legC] of jumps) {
        const nr = row + dr;
        const nc = col + dc;
        if (!inBounds(nr, nc)) continue;
        // Horse leg blocked (cản Mã)
        if (board[row + legR][col + legC] !== null) continue;
        if (canLand(nr, nc)) {
          targets.push({ row: nr, col: nc });
        }
      }
      break;
    }

    case 'r': {
      const dirs = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];
      for (const [dr, dc] of dirs) {
        let nr = row + dr;
        let nc = col + dc;
        while (inBounds(nr, nc)) {
          const cell = board[nr][nc];
          if (!cell) {
            targets.push({ row: nr, col: nc });
          } else {
            if (cell.side !== side) {
              targets.push({ row: nr, col: nc });
            }
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
      break;
    }

    case 'c': {
      const dirs = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];
      for (const [dr, dc] of dirs) {
        let nr = row + dr;
        let nc = col + dc;
        let jumped = false;
        while (inBounds(nr, nc)) {
          const cell = board[nr][nc];
          if (!jumped) {
            if (!cell) {
              targets.push({ row: nr, col: nc });
            } else {
              jumped = true;
            }
          } else {
            if (cell) {
              if (cell.side !== side) {
                targets.push({ row: nr, col: nc });
              }
              break;
            }
          }
          nr += dr;
          nc += dc;
        }
      }
      break;
    }

    case 'p': {
      const forward = side === 'red' ? -1 : 1;
      const crossedRiver = side === 'red' ? row <= 4 : row >= 5;

      if (canLand(row + forward, col)) {
        targets.push({ row: row + forward, col });
      }
      if (crossedRiver) {
        if (canLand(row, col - 1)) targets.push({ row, col: col - 1 });
        if (canLand(row, col + 1)) targets.push({ row, col: col + 1 });
      }
      break;
    }
  }

  return targets;
}

export function isSideInCheck(board: (XiangqiPiece | null)[][], side: XiangqiSide): boolean {
  const general = findGeneral(board, side);
  if (!general) return true;
  if (areGeneralsFacing(board)) return true;

  const enemy: XiangqiSide = side === 'red' ? 'black' : 'red';
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p || p.side !== enemy) continue;
      const moves = getPseudoLegalMoves(board, r, c);
      if (moves.some((m) => m.row === general.row && m.col === general.col)) {
        return true;
      }
    }
  }
  return false;
}

export function getLegalMovesFrom(
  state: XiangqiState,
  row: number,
  col: number
): XiangqiMove[] {
  const piece = state.board[row]?.[col];
  if (!piece || piece.side !== state.turn) return [];

  const pseudo = getPseudoLegalMoves(state.board, row, col);
  const legal: XiangqiMove[] = [];

  for (const to of pseudo) {
    const nextBoard = cloneBoard(state.board);
    nextBoard[to.row][to.col] = piece;
    nextBoard[row][col] = null;

    if (!areGeneralsFacing(nextBoard) && !isSideInCheck(nextBoard, piece.side)) {
      legal.push({
        from: { row, col },
        to,
        isCapture: state.board[to.row][to.col] !== null,
      });
    }
  }

  return legal;
}

export function hasAnyLegalMove(state: XiangqiState): boolean {
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = state.board[r][c];
      if (p && p.side === state.turn) {
        if (getLegalMovesFrom(state, r, c).length > 0) {
          return true;
        }
      }
    }
  }
  return false;
}

export function applyXiangqiMove(
  state: XiangqiState,
  from: XiangqiPos,
  to: XiangqiPos
): XiangqiMoveResult | null {
  const legal = getLegalMovesFrom(state, from.row, from.col);
  const match = legal.find((m) => m.to.row === to.row && m.to.col === to.col);
  if (!match) return null;

  const nextBoard = cloneBoard(state.board);
  const captured = nextBoard[to.row][to.col];
  nextBoard[to.row][to.col] = nextBoard[from.row][from.col];
  nextBoard[from.row][from.col] = null;

  const nextTurn: XiangqiSide = state.turn === 'red' ? 'black' : 'red';
  const nextState: XiangqiState = { board: nextBoard, turn: nextTurn };
  const isCheck = isSideInCheck(nextBoard, nextTurn);
  const opponentHasMove = hasAnyLegalMove(nextState);

  let isGameOver = false;
  let endReason: 'checkmate' | 'stalemate' | null = null;
  if (!opponentHasMove) {
    isGameOver = true;
    endReason = isCheck ? 'checkmate' : 'stalemate';
  }

  return {
    nextState,
    nextFen: serializeXiangqiFen(nextState),
    captured,
    isCheck,
    isGameOver,
    endReason,
  };
}
