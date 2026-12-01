import {
  INITIAL_XIANGQI_FEN,
  XiangqiPieceType,
  XiangqiPos,
  XiangqiSide,
  parseXiangqiFen,
} from '../engine/xiangqi.engine';

export type XiangqiRole = XiangqiSide | 'spectator';
export type XiangqiColorPref = XiangqiSide | 'random';
export type XiangqiRoomStatus = 'waiting' | 'playing' | 'finished';

export interface XiangqiLastMove {
  from: XiangqiPos;
  to: XiangqiPos;
}

export interface XiangqiRoom {
  id?: string;
  room_code: string;
  red_id: string | null;
  red_name: string | null;
  red_is_guest?: boolean | null;
  black_id: string | null;
  black_name: string | null;
  black_is_guest?: boolean | null;
  fen: string;
  last_move: string | XiangqiLastMove | null;
  status: XiangqiRoomStatus;
  winner: XiangqiSide | 'draw' | null;
  end_reason: string | null;
  red_time_ms: number;
  black_time_ms: number;
  last_move_at: string | null;
  draw_offer_by: XiangqiSide | null;
  rematch_red: boolean;
  rematch_black: boolean;
  updated_at?: string;
}

export interface XiangqiPresencePayload {
  player_id: string;
  player_name: string;
  role: XiangqiRole;
  joined_at: string;
}

export interface XiangqiCapturedSummary {
  byRed: XiangqiPieceType[];
  byBlack: XiangqiPieceType[];
  redAdvantage: number;
  blackAdvantage: number;
}

export const XIANGQI_DEFAULT_TIME_MS = 600_000;
export const XIANGQI_BONUS_TIME_MS = 300_000;

export function parseXiangqiLastMove(
  raw: string | XiangqiLastMove | null | undefined
): XiangqiLastMove | null {
  if (!raw) return null;
  if (typeof raw === 'object' && 'from' in raw && 'to' in raw) {
    return raw;
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as Partial<XiangqiLastMove>;
      if (parsed.from && parsed.to) {
        return { from: parsed.from, to: parsed.to };
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function computeXiangqiCaptured(fen: string): XiangqiCapturedSummary {
  const state = parseXiangqiFen(fen || INITIAL_XIANGQI_FEN);
  const initial: Record<Exclude<XiangqiPieceType, 'k'>, number> = {
    r: 2,
    c: 2,
    n: 2,
    b: 2,
    a: 2,
    p: 5,
  };
  const currentRed: Record<string, number> = { r: 0, c: 0, n: 0, b: 0, a: 0, p: 0 };
  const currentBlack: Record<string, number> = { r: 0, c: 0, n: 0, b: 0, a: 0, p: 0 };

  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = state.board[r][c];
      if (!p || p.type === 'k') continue;
      if (p.side === 'red') currentRed[p.type]++;
      else currentBlack[p.type]++;
    }
  }

  const order: Exclude<XiangqiPieceType, 'k'>[] = ['r', 'c', 'n', 'b', 'a', 'p'];
  const byRed: XiangqiPieceType[] = [];
  const byBlack: XiangqiPieceType[] = [];

  for (const t of order) {
    const missingBlack = Math.max(0, initial[t] - currentBlack[t]);
    for (let i = 0; i < missingBlack; i++) byRed.push(t);

    const missingRed = Math.max(0, initial[t] - currentRed[t]);
    for (let i = 0; i < missingRed; i++) byBlack.push(t);
  }

  const values: Record<string, number> = { r: 9, c: 5, n: 4, b: 2, a: 2, p: 1 };
  let redMat = 0;
  let blackMat = 0;
  for (const t of order) {
    redMat += currentRed[t] * values[t];
    blackMat += currentBlack[t] * values[t];
  }

  return {
    byRed,
    byBlack,
    redAdvantage: Math.max(0, redMat - blackMat),
    blackAdvantage: Math.max(0, blackMat - redMat),
  };
}
