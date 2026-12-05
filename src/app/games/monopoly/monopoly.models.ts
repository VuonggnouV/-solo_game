export type TokenColorId = 'coral' | 'blue' | 'yellow' | 'magenta';

export interface TokenColorDef {
  id: TokenColorId;
  label: string;
  hex: string;
  darkHex: string;
  lightBg: string;
}

export const TOKEN_COLORS: readonly TokenColorDef[] = [
  {
    id: 'coral',
    label: 'Đỏ Cam',
    hex: '#F97316',
    darkHex: '#C2410C',
    lightBg: '#FFEDD5',
  },
  {
    id: 'blue',
    label: 'Xanh Dương',
    hex: '#2563EB',
    darkHex: '#1D4ED8',
    lightBg: '#DBEAFE',
  },
  {
    id: 'yellow',
    label: 'Vàng Tươi',
    hex: '#EAB308',
    darkHex: '#A16207',
    lightBg: '#FEF9C3',
  },
  {
    id: 'magenta',
    label: 'Tím Hồng',
    hex: '#DB2777',
    darkHex: '#9D174D',
    lightBg: '#FCE7F3',
  },
] as const;

export type StreetColorGroup =
  | 'brown'
  | 'lightblue'
  | 'pink'
  | 'orange'
  | 'red'
  | 'yellow'
  | 'green'
  | 'darkblue';

export type TileType =
  | 'go'
  | 'street'
  | 'transport'
  | 'supermarket'
  | 'chance'
  | 'chest'
  | 'tax'
  | 'jail'
  | 'parking'
  | 'goto_jail';

export interface MonopolyTile {
  id: number;
  name: string;
  shortName: string;
  type: TileType;
  colorGroup?: StreetColorGroup;
  price?: number;
  buildCost?: number;
  rents?: [number, number, number, number, number, number]; // [empty, 1h, 2h, 3h, 4h, hotel]
  taxAmount?: number;
}

export type CardDeckType = 'chance' | 'chest';

export type CardEffectType =
  | 'goto'
  | 'goto_nearest_supermarket'
  | 'goto_nearest_transport'
  | 'money'
  | 'get_out_of_jail'
  | 'move_back'
  | 'goto_jail'
  | 'repairs'
  | 'pay_each_player'
  | 'collect_from_each_player';

export interface MonopolyCard {
  id: string;
  deck: CardDeckType;
  index: number;
  text: string;
  effect: CardEffectType;
  targetTileId?: number;
  amount?: number;
  houseCost?: number;
  hotelCost?: number;
}

export interface PropertyState {
  ownerId: string;
  houses: number; // 0..4 houses, 5 = hotel
  mortgaged: boolean;
}

export interface MonopolyPlayer {
  id: string;
  name: string;
  isGuest: boolean;
  username?: string;
  isBot?: boolean;
  tokenColor: TokenColorId;
  cash: number;
  position: number;
  isJailed: boolean;
  jailTurns: number;
  getOutOfJailCards: ('chance' | 'chest')[];
  skipNextTurn: boolean;
  bankrupt: boolean;
  afkCount: number;
  consecutiveDoubles: number;
}

export type MonopolyPhase =
  | 'waiting'
  | 'await_roll'
  | 'buy_decision'
  | 'build_decision'
  | 'card_reveal'
  | 'utility_card_roll'
  | 'debt_resolution'
  | 'auction'
  | 'turn_end'
  | 'finished'
  | (string & {});

export interface ActiveCardReveal {
  deck: CardDeckType;
  cardId: string;
  text: string;
  drawnByPlayerId: string;
  drawnAt: number;
}

export interface DebtState {
  debtorId: string;
  creditorId: string | null; // null = Bank
  reason: string;
  deadlineAt: number;
  returnPhase: 'await_roll' | 'turn_end';
}

export interface AuctionState {
  queueTileIds: number[];
  currentTileId: number;
  highestBid: number;
  highestBidderId: string | null;
  deadlineAt: number;
  resumeNextTurn: boolean;
}

export interface MoveAnimationEvent {
  seq: number;
  playerId: string;
  path: number[];
  dice: [number, number];
  isDouble: boolean;
  rolledAt: number;
}

export interface MoneyDeltaEvent {
  seq: number;
  playerId: string;
  delta: number;
  theme?: 'default' | 'love';
}

export interface RentNoticeEvent {
  seq: number;
  payerId: string;
  ownerId: string;
  tileId: number;
  amount: number;
}

export interface JailAnimEvent {
  seq: number;
  playerId: string;
  fromPos: number;
  mode: 'fly' | 'drop' | 'pinball';
  reason: string;
  kickerId?: string;
  kickerFromPos?: number;
  extraVictims?: { playerId: string; fromPos: number }[];
}

export interface FlyAnimEvent {
  seq: number;
  playerId: string;
  fromPos: number;
  toPos: number;
  path?: number[];
  ramAll?: boolean;
}

export interface MonopolyGameState {
  version: number;
  status: 'waiting' | 'playing' | 'finished';
  players: MonopolyPlayer[];
  currentTurnIndex: number;
  phase: MonopolyPhase;
  phaseDeadlineAt: number | null;
  matchStartedAt: number | null;
  matchEndsAt: number | null;
  lastDice: [number, number];
  extraRollEarned: boolean;
  properties: Record<number, PropertyState>;
  chanceDeck: string[];
  chestDeck: string[];
  pendingBuyTileId: number | null;
  skippedBuyTileId?: number | null;
  reopenedBuyActive?: boolean;
  pendingUtilityOwnerId: string | null;
  activeCard: ActiveCardReveal | null;
  debt: DebtState | null;
  auction: AuctionState | null;
  lastMoveAnim: MoveAnimationEvent | null;
  recentMoneyDeltas: MoneyDeltaEvent[];
  lastRentNotice?: RentNoticeEvent | null;
  lastJailAnim?: JailAnimEvent | null;
  lastFlyAnim?: FlyAnimEvent | null;
  extData?: Record<string, unknown>;
  eventLog?: string[];
  lastMessage: string;
  winnerId: string | null;
  finishReason: 'last_standing' | 'time_up' | null;
}

export interface MonopolyRoom {
  room_code: string;
  host_id: string | null;
  status: 'waiting' | 'playing' | 'finished';
  game_state: MonopolyGameState;
  updated_at?: string;
}

export interface MonopolyPresence {
  player_id: string;
  player_name: string;
  is_player: boolean;
  joined_at: string;
}

export const STARTING_CASH = 1500;
export const PASS_GO_BONUS = 200;
export const JAIL_FINE = 50;
export const MATCH_DURATION_MS = 60 * 60 * 1000; // 60 minutes (1 hour)
export const PHASE_TIMEOUT_MS = 15_000; // 15 seconds (await_roll)
export const BUY_DECISION_TIMEOUT_MS = 15_000; // 15 seconds for Buy Decision
export const CARD_REVEAL_TIMEOUT_MS = 12_000; // 12 seconds for Chance / Community Chest card
export const TURN_END_TIMEOUT_MS = 15_000; // 15 seconds for End Turn (property management)
export const DEBT_TIMEOUT_MS = 15_000; // 15 seconds for Debt Rescue
export const AUCTION_START_MS = 20_000; // 20 seconds for Auction start
export const AUCTION_BID_RESET_MS = 8_000; // 8 seconds after each bid

export function formatMonopolyMoney(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.round(Math.abs(amount));
  if (abs >= 1000) {
    const millions = Math.floor(abs / 1000);
    const rem = abs % 1000;
    if (rem === 0) return `${sign}${millions}tr`;
    return `${sign}${millions}tr${String(rem).padStart(3, '0')}`;
  }
  return `${sign}${abs}k`;
}

export function getTokenColorDef(id: TokenColorId): TokenColorDef {
  return TOKEN_COLORS.find((c) => c.id === id) ?? TOKEN_COLORS[0];
}
