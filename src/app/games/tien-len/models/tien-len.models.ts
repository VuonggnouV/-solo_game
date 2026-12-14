export type CardId = number; // 0..51: rank = Math.floor(id / 4) (0=3..11=A,12=2), suit = id % 4 (0=♠,1=♣,2=♦,3=♥)

export type SuitIndex = 0 | 1 | 2 | 3;

export type ComboType =
  | 'single'
  | 'pair'
  | 'triple'
  | 'straight'
  | 'three_pair_straight'
  | 'four_of_a_kind'
  | 'four_pair_straight';

export interface ComboAnalysis {
  valid: boolean;
  type?: ComboType;
  length?: number;
  highCard?: CardId;
  highRank?: number;
}

export interface TablePlay {
  seatIndex: number;
  cards: CardId[];
  type: ComboType;
  length: number;
  highCard: CardId;
  highRank: number;
}

export interface TienLenConfig {
  turnSeconds: number;
  enableInstantWin: boolean;
}

export interface TienLenSeat {
  seatIndex: number;
  playerId: string | null;
  name: string | null;
  isGuest: boolean;
  isBot: boolean;
  cardCount: number;
  hasPassed: boolean;
  finishRank: number | null;
  score: number;
  lastDelta: number;
  roundChopDelta?: number;
  penaltyNotes: string[];
}

export interface TienLenBanner {
  type: 'chop' | 'win' | 'instant_win';
  title: string;
  subtitle: string;
  at: number;
}

export interface TienLenGameState {
  roundNumber: number;
  config: TienLenConfig;
  seats: TienLenSeat[];
  turnSeat: number | null;
  turnStartedAt: number | null;
  tablePlay: TablePlay | null;
  lastPlayedSeat: number | null;
  mustInclude3S: boolean;
  chopChain: Array<{ chopperSeat: number; victimSeat: number; points: number }>;
  finishOrder: number[];
  lastWinnerSeat: number | null;
  revealedHands: Record<string, CardId[]>;
  actionLog: string[];
  banner: TienLenBanner | null;
}

export type TienLenRoomStatus = 'waiting' | 'playing' | 'finished';

export interface TienLenRoom {
  room_code: string;
  host_id: string;
  status: TienLenRoomStatus;
  game_state: TienLenGameState;
  updated_at: string;
}

export interface TienLenPresence {
  id: string;
  name: string;
  isGuest: boolean;
  seatIndex: number | null;
}

export interface TienLenReactionEvent {
  id: string;
  emoji: string;
  senderName: string;
  senderId: string;
  timestamp: number;
}

export const RANK_LABELS = [
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
  'A',
  '2',
] as const;

export const SUIT_SYMBOLS = ['♠', '♣', '♦', '♥'] as const;

export const COMBO_LABELS: Record<ComboType, string> = {
  single: 'Lá lẻ',
  pair: 'Đôi',
  triple: 'Sám cô',
  straight: 'Sảnh',
  three_pair_straight: '3 Đôi thông',
  four_of_a_kind: 'Tứ quý',
  four_pair_straight: '4 Đôi thông',
};

export const FINISH_RANK_LABELS: Record<number, string> = {
  1: 'NHẤT',
  2: 'NHÌ',
  3: 'BA',
  4: 'BÉT',
};
