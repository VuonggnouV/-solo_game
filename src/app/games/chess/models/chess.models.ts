export type ChessColor = 'white' | 'black';
export type PlayerRole = ChessColor | 'spectator';
export type ColorPreference = ChessColor | 'random';
export type RoomStatus = 'waiting' | 'playing' | 'finished';

export interface LastMove {
  from: string;
  to: string;
}

export interface ChessRoom {
  id?: string;
  room_code: string;
  white_id: string | null;
  white_name: string | null;
  white_is_guest?: boolean | null;
  black_id: string | null;
  black_name: string | null;
  black_is_guest?: boolean | null;
  fen: string;
  last_move: string | LastMove | null;
  status: RoomStatus;
  winner: ChessColor | 'draw' | null;
  end_reason: string | null;
  white_time_ms: number;
  black_time_ms: number;
  last_move_at: string | null;
  draw_offer_by: ChessColor | null;
  rematch_white: boolean;
  rematch_black: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface PresencePayload {
  player_id: string;
  player_name: string;
  role: PlayerRole;
  joined_at: string;
}

export interface FloatingEmoji {
  id: number;
  emoji: string;
  senderName: string;
  leftPercent: number;
}

export interface CapturedSummary {
  byWhite: ('q' | 'r' | 'b' | 'n' | 'p')[];
  byBlack: ('q' | 'r' | 'b' | 'n' | 'p')[];
  whiteAdvantage: number;
  blackAdvantage: number;
}

export const INITIAL_CHESS_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const DEFAULT_TIME_MS = 600_000; // 10 minutes
export const BONUS_TIME_MS = 300_000; // +5 minutes
export const EMOJI_REACTIONS = ['😂', '🔥', '😭', '👏', '🤯'] as const;

export function parseLastMove(raw: string | LastMove | null | undefined): LastMove | null {
  if (!raw) return null;
  if (typeof raw === 'object' && 'from' in raw && 'to' in raw) {
    return { from: String(raw.from), to: String(raw.to) };
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed) as Partial<LastMove>;
        if (parsed.from && parsed.to) {
          return { from: parsed.from, to: parsed.to };
        }
      } catch {
        return null;
      }
    }
    if (/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(trimmed)) {
      return { from: trimmed.slice(0, 2), to: trimmed.slice(2, 4) };
    }
  }
  return null;
}

export function formatChessClock(ms: number): string {
  const safeMs = Math.max(0, Math.floor(ms));
  const totalSeconds = Math.ceil(safeMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function computeCapturedFromFen(fen: string): CapturedSummary {
  const placement = fen.split(' ')[0] ?? '';
  const initialWhite: Record<string, number> = { Q: 1, R: 2, B: 2, N: 2, P: 8 };
  const initialBlack: Record<string, number> = { q: 1, r: 2, b: 2, n: 2, p: 8 };

  const currentWhite: Record<string, number> = { Q: 0, R: 0, B: 0, N: 0, P: 0 };
  const currentBlack: Record<string, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };

  for (const ch of placement) {
    if (ch in currentWhite) currentWhite[ch]++;
    if (ch in currentBlack) currentBlack[ch]++;
  }

  const order: ('q' | 'r' | 'b' | 'n' | 'p')[] = ['q', 'r', 'b', 'n', 'p'];
  const byWhite: ('q' | 'r' | 'b' | 'n' | 'p')[] = [];
  const byBlack: ('q' | 'r' | 'b' | 'n' | 'p')[] = [];

  for (const p of order) {
    const missingBlack = Math.max(0, initialBlack[p] - currentBlack[p]);
    for (let i = 0; i < missingBlack; i++) byWhite.push(p);

    const upper = p.toUpperCase();
    const missingWhite = Math.max(0, initialWhite[upper] - currentWhite[upper]);
    for (let i = 0; i < missingWhite; i++) byBlack.push(p);
  }

  const values: Record<string, number> = { q: 9, r: 5, b: 3, n: 3, p: 1 };
  const whiteMat =
    currentWhite['Q'] * 9 +
    currentWhite['R'] * 5 +
    currentWhite['B'] * 3 +
    currentWhite['N'] * 3 +
    currentWhite['P'] * 1;
  const blackMat =
    currentBlack['q'] * values['q'] +
    currentBlack['r'] * values['r'] +
    currentBlack['b'] * values['b'] +
    currentBlack['n'] * values['n'] +
    currentBlack['p'] * values['p'];

  return {
    byWhite,
    byBlack,
    whiteAdvantage: Math.max(0, whiteMat - blackMat),
    blackAdvantage: Math.max(0, blackMat - whiteMat),
  };
}
