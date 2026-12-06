import { getMonopolyEngineHooks } from '../../core/extensions/monopoly.extension';
import {
  CHANCE_CARDS,
  CHEST_CARDS,
  MONOPOLY_TILES,
  STREET_GROUP_COLORS,
  SUPERMARKET_TILE_IDS,
  TRANSPORT_TILE_IDS,
  getCardById,
  getTileById,
} from './monopoly.data';
import {
  AUCTION_BID_RESET_MS,
  AUCTION_START_MS,
  BUY_DECISION_TIMEOUT_MS,
  CARD_REVEAL_TIMEOUT_MS,
  CardDeckType,
  DEBT_TIMEOUT_MS,
  JAIL_FINE,
  MATCH_DURATION_MS,
  MonopolyGameState,
  MonopolyPlayer,
  PASS_GO_BONUS,
  PHASE_TIMEOUT_MS,
  STARTING_CASH,
  StreetColorGroup,
  TOKEN_COLORS,
  TURN_END_TIMEOUT_MS,
  TokenColorId,
  formatMonopolyMoney,
} from './monopoly.models';

function cloneState(state: MonopolyGameState): MonopolyGameState {
  return JSON.parse(JSON.stringify(state)) as MonopolyGameState;
}

function shuffle<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

let moneyEventSeq = 1;
let moveAnimSeq = 1;
let rentNoticeSeq = 1;
let jailAnimSeq = 1;

function pushMoneyDelta(state: MonopolyGameState, playerId: string, delta: number): void {
  if (delta === 0) return;
  const nextSeq = Math.max(state.recentMoneyDeltas.at(-1)?.seq ?? 0, moneyEventSeq) + 1;
  moneyEventSeq = nextSeq;
  state.recentMoneyDeltas = [...state.recentMoneyDeltas.slice(-6), { seq: nextSeq, playerId, delta }];
}

function pushEventLogLine(state: MonopolyGameState, line: string): void {
  if (!line) return;
  const log = state.eventLog ? [...state.eventLog] : [];
  if (log[log.length - 1] !== line) {
    log.push(line);
    if (log.length > 120) {
      log.splice(0, log.length - 120);
    }
    state.eventLog = log;
  }
}

function replaceLastCardLog(state: MonopolyGameState, baseCardMsg: string, fullMsg: string): void {
  const log = state.eventLog ? [...state.eventLog] : [];
  const idx = log.lastIndexOf(baseCardMsg);
  if (idx !== -1) {
    log[idx] = fullMsg;
    state.eventLog = log;
  }
  state.lastMessage = fullMsg;
}

function bumpVersion(state: MonopolyGameState): MonopolyGameState {
  state.version = (state.version ?? 0) + 1;
  if (state.status !== 'waiting' && state.lastMessage) {
    const log = state.eventLog ? [...state.eventLog] : [];
    if (log[log.length - 1] !== state.lastMessage) {
      log.push(state.lastMessage);
      if (log.length > 120) {
        log.splice(0, log.length - 120);
      }
      state.eventLog = log;
    }
  }
  return state;
}

export function createWaitingGameState(
  host: { id: string; name: string; isGuest: boolean; username?: string }
): MonopolyGameState {
  return {
    version: 1,
    status: 'waiting',
    players: [
      {
        id: host.id,
        name: host.name,
        isGuest: host.isGuest,
        username: host.username,
        tokenColor: TOKEN_COLORS[0].id,
        cash: STARTING_CASH,
        position: 0,
        isJailed: false,
        jailTurns: 0,
        getOutOfJailCards: [],
        skipNextTurn: false,
        bankrupt: false,
        afkCount: 0,
        consecutiveDoubles: 0,
      },
    ],
    currentTurnIndex: 0,
    phase: 'waiting',
    phaseDeadlineAt: null,
    matchStartedAt: null,
    matchEndsAt: null,
    lastDice: [1, 1],
    extraRollEarned: false,
    properties: {},
    chanceDeck: [],
    chestDeck: [],
    pendingBuyTileId: null,
    pendingUtilityOwnerId: null,
    activeCard: null,
    debt: null,
    auction: null,
    lastMoveAnim: null,
    recentMoneyDeltas: [],
    lastMessage: 'Đang chờ người chơi tham gia phòng (2-4 người).',
    winnerId: null,
    finishReason: null,
  };
}

const BOT_PRESET_NAMES = ['Bot Tỉ Phú', 'Bot Quy Nhơn', 'Bot Đại Gia', 'Bot Bất Động Sản'];

export function addBotPlayer(state: MonopolyGameState): MonopolyGameState {
  if (state.status !== 'waiting' || state.players.length >= 4) return state;
  const next = cloneState(state);
  const takenColors = new Set(next.players.map((p) => p.tokenColor));
  const freeColor =
    TOKEN_COLORS.find((c) => !takenColors.has(c.id))?.id ?? TOKEN_COLORS[next.players.length % TOKEN_COLORS.length].id;

  const existingNames = new Set(next.players.map((p) => p.name));
  const botName =
    BOT_PRESET_NAMES.find((n) => !existingNames.has(n)) ?? `Bot ${next.players.length + 1}`;
  const botId = `bot_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  next.players.push({
    id: botId,
    name: botName,
    isGuest: false,
    isBot: true,
    tokenColor: freeColor,
    cash: STARTING_CASH,
    position: 0,
    isJailed: false,
    jailTurns: 0,
    getOutOfJailCards: [],
    skipNextTurn: false,
    bankrupt: false,
    afkCount: 0,
    consecutiveDoubles: 0,
  });
  next.lastMessage = `Đã thêm ${botName} vào phòng.`;
  return bumpVersion(next);
}

export function removeBotPlayer(state: MonopolyGameState, botId: string): MonopolyGameState {
  if (state.status !== 'waiting') return state;
  const next = cloneState(state);
  const target = next.players.find((p) => p.id === botId && p.isBot);
  if (!target) return state;
  next.players = next.players.filter((p) => p.id !== botId);
  next.lastMessage = `Đã xóa ${target.name} khỏi phòng.`;
  return bumpVersion(next);
}

export function startMonopolyMatch(state: MonopolyGameState, now = Date.now()): MonopolyGameState {
  const next = cloneState(state);
  const shuffledPlayers = shuffle(next.players).map((p) => ({
    ...p,
    cash: STARTING_CASH,
    position: 0,
    isJailed: false,
    jailTurns: 0,
    getOutOfJailCards: [],
    skipNextTurn: false,
    bankrupt: false,
    afkCount: 0,
    consecutiveDoubles: 0,
  }));

  next.status = 'playing';
  next.players = shuffledPlayers;
  next.currentTurnIndex = 0;
  next.phase = 'await_roll';
  next.phaseDeadlineAt = now + PHASE_TIMEOUT_MS;
  next.matchStartedAt = now;
  next.matchEndsAt = now + MATCH_DURATION_MS;
  next.lastDice = [1, 1];
  next.extraRollEarned = false;
  next.properties = {};
  next.chanceDeck = shuffle(CHANCE_CARDS.map((c) => c.id));
  next.chestDeck = shuffle(CHEST_CARDS.map((c) => c.id));
  next.pendingBuyTileId = null;
  next.pendingUtilityOwnerId = null;
  next.activeCard = null;
  next.debt = null;
  next.auction = null;
  next.lastMoveAnim = null;
  next.recentMoneyDeltas = [];
  next.lastRentNotice = null;
  next.lastJailAnim = null;
  next.lastFlyAnim = null;
  next.extData = undefined;
  getMonopolyEngineHooks()?.onMatchStart?.(next);
  next.eventLog = [];
  next.winnerId = null;
  next.finishReason = null;
  next.lastMessage = `Trận đấu bắt đầu! Lượt đầu tiên thuộc về ${shuffledPlayers[0].name}.`;
  return bumpVersion(next);
}

export function getActivePlayer(state: MonopolyGameState): MonopolyPlayer | null {
  return state.players[state.currentTurnIndex] ?? null;
}

export function computeNetWorth(state: MonopolyGameState, playerId: string): number {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.bankrupt) return 0;

  let total = player.cash;
  for (const [tileIdStr, prop] of Object.entries(state.properties)) {
    if (prop.ownerId !== playerId) continue;
    const tile = getTileById(Number(tileIdStr));
    total += tile.price ?? 0;
    if (tile.buildCost && prop.houses > 0) {
      total += prop.houses * tile.buildCost;
    }
  }
  return total;
}

export function ownsFullColorGroup(
  state: MonopolyGameState,
  playerId: string,
  group: StreetColorGroup
): boolean {
  const groupTileIds = STREET_GROUP_COLORS[group].tileIds;
  return groupTileIds.every((id) => state.properties[id]?.ownerId === playerId);
}

export function hasMortgagedInGroup(state: MonopolyGameState, group: StreetColorGroup): boolean {
  return STREET_GROUP_COLORS[group].tileIds.some((id) => state.properties[id]?.mortgaged);
}

export function hasHousesInGroup(state: MonopolyGameState, group: StreetColorGroup): boolean {
  return STREET_GROUP_COLORS[group].tileIds.some((id) => (state.properties[id]?.houses ?? 0) > 0);
}

export function canBuildHouse(
  state: MonopolyGameState,
  playerId: string,
  tileId: number
): boolean {
  const player = state.players.find((p) => p.id === playerId);
  const tile = getTileById(tileId);
  const prop = state.properties[tileId];
  if (!player || player.bankrupt || !prop || prop.ownerId !== playerId) return false;
  if (tile.type !== 'street' || !tile.colorGroup || !tile.buildCost) return false;
  if (prop.houses >= 5 || prop.mortgaged) return false;
  if (!ownsFullColorGroup(state, playerId, tile.colorGroup)) return false;
  if (hasMortgagedInGroup(state, tile.colorGroup)) return false;
  if (player.cash < tile.buildCost) return false;

  const minHouses = Math.min(
    ...STREET_GROUP_COLORS[tile.colorGroup].tileIds.map((id) => state.properties[id]?.houses ?? 0)
  );
  return prop.houses <= minHouses;
}

export function canSellHouse(
  state: MonopolyGameState,
  playerId: string,
  tileId: number
): boolean {
  const tile = getTileById(tileId);
  const prop = state.properties[tileId];
  if (!prop || prop.ownerId !== playerId || prop.houses <= 0) return false;
  if (tile.type !== 'street' || !tile.colorGroup) return false;

  const maxHouses = Math.max(
    ...STREET_GROUP_COLORS[tile.colorGroup].tileIds.map((id) => state.properties[id]?.houses ?? 0)
  );
  return prop.houses >= maxHouses;
}

export function canMortgageProperty(
  state: MonopolyGameState,
  playerId: string,
  tileId: number
): boolean {
  const tile = getTileById(tileId);
  const prop = state.properties[tileId];
  if (!prop || prop.ownerId !== playerId || prop.mortgaged) return false;
  if (tile.type === 'street' && tile.colorGroup && hasHousesInGroup(state, tile.colorGroup)) {
    return false;
  }
  return true;
}

export function canUnmortgageProperty(
  state: MonopolyGameState,
  playerId: string,
  tileId: number
): boolean {
  const player = state.players.find((p) => p.id === playerId);
  const tile = getTileById(tileId);
  const prop = state.properties[tileId];
  if (!player || !prop || prop.ownerId !== playerId || !prop.mortgaged || !tile.price) return false;
  return player.cash >= Math.round(tile.price * 0.55);
}

export function calculateRent(
  state: MonopolyGameState,
  tileId: number,
  diceSum: number,
  options?: { doubleTransport?: boolean; forceSupermarket10x?: boolean }
): number {
  const tile = getTileById(tileId);
  const prop = state.properties[tileId];
  if (!prop || prop.mortgaged) return 0;

  if (tile.type === 'street' && tile.rents && tile.colorGroup) {
    if (prop.houses > 0) {
      return tile.rents[Math.min(5, prop.houses)];
    }
    const isMonopoly =
      ownsFullColorGroup(state, prop.ownerId, tile.colorGroup) &&
      !hasMortgagedInGroup(state, tile.colorGroup);
    return isMonopoly ? tile.rents[0] * 2 : tile.rents[0];
  }

  if (tile.type === 'transport') {
    const ownedCount = TRANSPORT_TILE_IDS.filter(
      (id) => state.properties[id]?.ownerId === prop.ownerId && !state.properties[id]?.mortgaged
    ).length;
    const base = 25 * Math.pow(2, Math.max(0, ownedCount - 1));
    return options?.doubleTransport ? base * 2 : base;
  }

  if (tile.type === 'supermarket') {
    const ownedCount = SUPERMARKET_TILE_IDS.filter(
      (id) => state.properties[id]?.ownerId === prop.ownerId && !state.properties[id]?.mortgaged
    ).length;
    const mult = options?.forceSupermarket10x || ownedCount >= 2 ? 10 : 4;
    return mult * diceSum;
  }

  return 0;
}

function buildStepPath(from: number, steps: number): number[] {
  const path: number[] = [];
  if (steps >= 0) {
    for (let i = 1; i <= steps; i++) {
      path.push((from + i) % 40);
    }
  } else {
    for (let i = 1; i <= Math.abs(steps); i++) {
      path.push(((from - i) % 40 + 40) % 40);
    }
  }
  return path;
}

function setDebtOrContinue(
  state: MonopolyGameState,
  player: MonopolyPlayer,
  creditorId: string | null,
  reason: string,
  now: number,
  returnPhase: 'await_roll' | 'turn_end'
): void {
  if (player.cash < 0) {
    state.phase = 'debt_resolution';
    state.debt = {
      debtorId: player.id,
      creditorId,
      reason,
      deadlineAt: now + DEBT_TIMEOUT_MS,
      returnPhase,
    };
    state.phaseDeadlineAt = now + DEBT_TIMEOUT_MS;
    state.lastMessage = `${player.name} đang thiếu ${formatMonopolyMoney(Math.abs(player.cash))}! Có 15 giây bán nhà hoặc thế chấp.`;
  } else {
    state.debt = null;
    if (returnPhase === 'await_roll') {
      state.phase = 'await_roll';
      state.phaseDeadlineAt = now + PHASE_TIMEOUT_MS;
    } else {
      state.phase = 'turn_end';
      state.phaseDeadlineAt = now + TURN_END_TIMEOUT_MS;
    }
  }
}

function sendPlayerToJail(
  state: MonopolyGameState,
  player: MonopolyPlayer,
  reason: string,
  now: number,
  mode: 'fly' | 'drop' = 'fly'
): void {
  const fromPos = player.position;
  jailAnimSeq = (state.lastJailAnim?.seq ?? jailAnimSeq) + 1;
  state.lastJailAnim = {
    seq: jailAnimSeq,
    playerId: player.id,
    fromPos,
    mode,
    reason,
  };
  player.position = 10;
  player.isJailed = true;
  player.jailTurns = 0;
  player.consecutiveDoubles = 0;
  state.extraRollEarned = false;
  state.lastMessage = reason;
  advanceTurnInternal(state, now);
}

function drawNextCardFromDeck(state: MonopolyGameState, deckType: CardDeckType): string {
  const deckKey = deckType === 'chance' ? 'chanceDeck' : 'chestDeck';
  if (state[deckKey].length === 0) {
    const heldBySomeone = state.players.some(
      (p) => !p.bankrupt && p.getOutOfJailCards.includes(deckType)
    );
    const allCards = deckType === 'chance' ? CHANCE_CARDS : CHEST_CARDS;
    const pool = allCards
      .filter((c) => !(heldBySomeone && c.effect === 'get_out_of_jail'))
      .map((c) => c.id);
    state[deckKey] = shuffle(pool);
  }
  const drawn = state[deckKey].shift()!;
  return drawn;
}

function resolveTileLanding(
  state: MonopolyGameState,
  player: MonopolyPlayer,
  diceSum: number,
  now: number,
  options?: {
    doubleTransport?: boolean;
    forceSupermarket10x?: boolean;
    autoEndTurn?: boolean;
    isTeleport?: boolean;
    skipBeforeLanding?: boolean;
  }
): void {
  const tile = getTileById(player.position);
  const autoEnd = Boolean(options?.autoEndTurn);

  if (!options?.isTeleport && !options?.skipBeforeLanding && !autoEnd) {
    const intercepted = getMonopolyEngineHooks()?.beforeTileLanding?.(state, player, {
      tileId: player.position,
      diceSum,
      autoEnd,
      now,
    });
    if (intercepted) {
      return;
    }
  }
  const nextPhaseIfDone: 'await_roll' | 'turn_end' =
    !autoEnd && state.extraRollEarned ? 'await_roll' : 'turn_end';

  const finishOrAdvance = () => {
    if (autoEnd) {
      advanceTurnInternal(state, now);
    } else {
      state.phase = nextPhaseIfDone;
      state.phaseDeadlineAt =
        now + (nextPhaseIfDone === 'turn_end' ? TURN_END_TIMEOUT_MS : PHASE_TIMEOUT_MS);
    }
  };

  switch (tile.type) {
    case 'go': {
      state.lastMessage = `${player.name} dừng tại ô Bắt đầu (+${formatMonopolyMoney(PASS_GO_BONUS)}).`;
      finishOrAdvance();
      return;
    }

    case 'jail': {
      const someoneInJail = state.players.some(
        (p) => !p.bankrupt && p.id !== player.id && p.isJailed
      );
      if (!someoneInJail) {
        sendPlayerToJail(
          state,
          player,
          `${player.name} dừng trúng Nhà Tù đang trống — bị giam luôn!`,
          now,
          'drop'
        );
        return;
      }
      state.lastMessage = `${player.name} ghé thăm nhà tù Quy Nhơn.`;
      finishOrAdvance();
      return;
    }

    case 'parking': {
      player.skipNextTurn = true;
      state.extraRollEarned = false;
      player.consecutiveDoubles = 0;
      state.lastMessage = `${player.name} vào Bãi đậu xe miễn phí — bị mất 1 lượt kế tiếp!`;
      if (autoEnd) {
        advanceTurnInternal(state, now);
      } else {
        state.phase = 'turn_end';
        state.phaseDeadlineAt = now + TURN_END_TIMEOUT_MS;
      }
      return;
    }

    case 'goto_jail': {
      sendPlayerToJail(state, player, `${player.name} bị bắt vào tù ngay lập tức!`, now);
      return;
    }

    case 'tax': {
      const tax = tile.taxAmount ?? 100;
      player.cash -= tax;
      pushMoneyDelta(state, player.id, -tax);
      state.lastMessage = `${player.name} đóng ${tile.name} → Thanh toán ${formatMonopolyMoney(tax)}.`;
      if (autoEnd && player.cash >= 0) {
        advanceTurnInternal(state, now);
      } else {
        setDebtOrContinue(state, player, null, tile.name, now, nextPhaseIfDone);
      }
      return;
    }

    case 'chance':
    case 'chest': {
      const cardId = drawNextCardFromDeck(state, tile.type);
      const card = getCardById(cardId);
      const deckLabel = tile.type === 'chance' ? 'Cơ Hội' : 'Khí Vận';
      state.activeCard = {
        deck: tile.type,
        cardId,
        text: card?.text ?? '',
        drawnByPlayerId: player.id,
        drawnAt: now,
      };
      state.phase = 'card_reveal';
      state.phaseDeadlineAt = now + CARD_REVEAL_TIMEOUT_MS;
      state.lastMessage = `${player.name} rút thẻ ${deckLabel} - ${card?.text ?? ''}`;
      return;
    }

    case 'street':
    case 'transport':
    case 'supermarket': {
      const prop = state.properties[tile.id];
      if (!prop) {
        state.pendingBuyTileId = tile.id;
        state.phase = 'buy_decision';
        state.phaseDeadlineAt = now + BUY_DECISION_TIMEOUT_MS;
        state.lastMessage = `${player.name} đến ${tile.name} (Giá ${formatMonopolyMoney(tile.price ?? 0)}).`;
        return;
      }

      if (prop.ownerId === player.id) {
        if (!autoEnd && canBuildHouse(state, player.id, tile.id)) {
          state.pendingBuyTileId = tile.id;
          state.phase = 'build_decision';
          state.phaseDeadlineAt = now + BUY_DECISION_TIMEOUT_MS;
          state.lastMessage = `${player.name} ghé thăm ${tile.name} (có thể xây thêm nhà).`;
          return;
        }
        state.lastMessage = `${player.name} ghé thăm tài sản của mình tại ${tile.name}.`;
        finishOrAdvance();
        return;
      }

      if (prop.mortgaged) {
        state.lastMessage = `${tile.name} đang thế chấp — ${player.name} không phải trả tiền thuê.`;
        finishOrAdvance();
        return;
      }

      // Special Chance card #4: roll dice again for 10k x dice sum at owned supermarket
      if (tile.type === 'supermarket' && options?.forceSupermarket10x) {
        state.pendingUtilityOwnerId = prop.ownerId;
        state.phase = 'utility_card_roll';
        state.phaseDeadlineAt = now + PHASE_TIMEOUT_MS;
        state.lastMessage = `${player.name} đến ${tile.name} (có chủ) — gieo lại xúc xắc trả 10k x tổng nút!`;
        return;
      }

      const owner = state.players.find((p) => p.id === prop.ownerId);
      const rent = calculateRent(state, tile.id, diceSum, options);
      const isMonopolyDoubled =
        tile.type === 'street' &&
        tile.colorGroup &&
        prop.houses === 0 &&
        ownsFullColorGroup(state, prop.ownerId, tile.colorGroup) &&
        !hasMortgagedInGroup(state, tile.colorGroup);
      let baseRentMessage: string;
      if (isMonopolyDoubled) {
        const baseRent = tile.rents?.[0] ?? rent;
        const groupLabel = STREET_GROUP_COLORS[tile.colorGroup!].label;
        baseRentMessage = `${player.name} trả ${formatMonopolyMoney(baseRent)} x 2 = ${formatMonopolyMoney(rent)} tại ${tile.name} cho ${owner?.name ?? 'chủ đất'} vì đạt cụm màu ${groupLabel}`;
      } else if (tile.type === 'transport' && options?.doubleTransport) {
        const baseRent = Math.round(rent / 2);
        baseRentMessage = `${player.name} trả ${formatMonopolyMoney(baseRent)} x 2 = ${formatMonopolyMoney(rent)} tại ${tile.name} cho ${owner?.name ?? 'chủ đất'} (thẻ Cơ Hội x2)`;
      } else {
        baseRentMessage = `${player.name} trả ${formatMonopolyMoney(rent)} tiền thuê tại ${tile.name} cho ${owner?.name ?? 'chủ đất'}`;
      }

      if (
        getMonopolyEngineHooks()?.beforeRentCharge?.(state, player, {
          ownerId: prop.ownerId,
          tileId: tile.id,
          amount: rent,
          baseRentMessage,
          returnPhase: nextPhaseIfDone,
          autoEnd,
          now,
        })
      ) {
        return;
      }

      player.cash -= rent;
      pushMoneyDelta(state, player.id, -rent);
      if (owner && !owner.bankrupt) {
        owner.cash += rent;
        pushMoneyDelta(state, owner.id, rent);
      }
      rentNoticeSeq = Math.max(state.lastRentNotice?.seq ?? 0, rentNoticeSeq) + 1;
      state.lastRentNotice = {
        seq: rentNoticeSeq,
        payerId: player.id,
        ownerId: prop.ownerId,
        tileId: tile.id,
        amount: rent,
      };
      state.lastMessage = `${baseRentMessage}.`;
      if (autoEnd && player.cash >= 0) {
        advanceTurnInternal(state, now);
      } else {
        setDebtOrContinue(state, player, owner?.id ?? null, `Tiền thuê ${tile.name}`, now, nextPhaseIfDone);
      }
    }
  }
}

export function resolveDiceRoll(
  state: MonopolyGameState,
  d1: number,
  d2: number,
  now = Date.now(),
  isAfkAuto = false
): MonopolyGameState {
  const next = cloneState(state);
  const player = getActivePlayer(next);
  if (!player || player.bankrupt) return next;

  if (!isAfkAuto) {
    player.afkCount = 0;
  }

  const diceSum = d1 + d2;
  const isDouble = d1 === d2 || (d1 === 1 && d2 === 6) || (d1 === 6 && d2 === 1);
  next.lastDice = [d1, d2];
  getMonopolyEngineHooks()?.onDiceRolled?.(next);

  // Utility card special re-roll (Chance card #4)
  if (next.phase === 'utility_card_roll' && next.pendingUtilityOwnerId) {
    const owner = next.players.find((p) => p.id === next.pendingUtilityOwnerId);
    const rent = 10 * diceSum;
    const baseRentMessage = `${player.name} gieo được ${d1} + ${d2} = ${diceSum}, trả ${formatMonopolyMoney(rent)} cho ${owner?.name ?? 'chủ đất'}`;
    const retPhase: 'await_roll' | 'turn_end' = next.extraRollEarned ? 'await_roll' : 'turn_end';
    const ownerId = next.pendingUtilityOwnerId;
    next.pendingUtilityOwnerId = null;

    if (
      getMonopolyEngineHooks()?.beforeRentCharge?.(next, player, {
        ownerId,
        tileId: player.position,
        amount: rent,
        baseRentMessage,
        returnPhase: retPhase,
        autoEnd: isAfkAuto,
        now,
      })
    ) {
      return bumpVersion(next);
    }

    player.cash -= rent;
    pushMoneyDelta(next, player.id, -rent);
    if (owner && !owner.bankrupt) {
      owner.cash += rent;
      pushMoneyDelta(next, owner.id, rent);
    }
    rentNoticeSeq = Math.max(next.lastRentNotice?.seq ?? 0, rentNoticeSeq) + 1;
    next.lastRentNotice = {
      seq: rentNoticeSeq,
      payerId: player.id,
      ownerId,
      tileId: player.position,
      amount: rent,
    };
    next.lastMessage = `${baseRentMessage}.`;
    setDebtOrContinue(next, player, owner?.id ?? null, 'Tiền thuê Siêu thị', now, retPhase);
    return bumpVersion(next);
  }

  if (next.phase !== 'await_roll') return next;

  // Case 1: Player is currently JAILED
  if (player.isJailed) {
    pushEventLogLine(next, `${player.name} 🎲 ${d1}-${d2}`);
    if (isDouble) {
      player.isJailed = false;
      player.jailTurns = 0;
      player.consecutiveDoubles = 1;
      next.extraRollEarned = true;

      const path = buildStepPath(10, diceSum);
      player.position = (10 + diceSum) % 40;
      moveAnimSeq = (next.lastMoveAnim?.seq ?? moveAnimSeq) + 1;
      next.lastMoveAnim = {
        seq: moveAnimSeq,
        playerId: player.id,
        path,
        dice: [d1, d2],
        isDouble: true,
        rolledAt: now,
      };
      resolveTileLanding(next, player, diceSum, now, { autoEndTurn: isAfkAuto });
      return bumpVersion(next);
    }

    // Extension hook before normal failed-jail-roll logic
    if (
      getMonopolyEngineHooks()?.beforeJailRollFail?.(next, player, {
        d1,
        d2,
        isAfkAuto,
        now,
      })
    ) {
      return bumpVersion(next);
    }

    // Failed doubles while in Jail
    player.jailTurns += 1;
    if (player.jailTurns >= 3) {
      const forcedFine = JAIL_FINE * 2;
      player.cash -= forcedFine;
      pushMoneyDelta(next, player.id, -forcedFine);
      player.isJailed = false;
      player.jailTurns = 0;
      player.position = 10;
      next.extraRollEarned = false;
      next.lastMessage = `${player.name} trượt đôi lần 3, bắt buộc đóng ${formatMonopolyMoney(forcedFine)} (x2 phí ra tù) và chuyển ra vùng Thăm tù.`;
      if (player.cash < 0) {
        setDebtOrContinue(next, player, null, 'Phí ra tù bắt buộc (x2)', now, 'turn_end');
      } else {
        advanceTurnInternal(next, now);
      }
      return bumpVersion(next);
    }

    next.lastMessage = `${player.name} gieo ${d1} + ${d2} (không ra đôi hoặc 1-6), tiếp tục ở tù (${player.jailTurns}/3).`;
    advanceTurnInternal(next, now);
    return bumpVersion(next);
  }

  // Case 2: Normal roll
  pushEventLogLine(next, `${player.name} 🎲 ${d1}-${d2}`);
  if (isDouble) {
    player.consecutiveDoubles += 1;
    if (player.consecutiveDoubles >= 3) {
      sendPlayerToJail(
        next,
        player,
        `${player.name} gieo số đôi / 1-6 ba lần liên tiếp — vào tù ngay lập tức!`,
        now
      );
      return bumpVersion(next);
    }
    next.extraRollEarned = true;
  } else {
    player.consecutiveDoubles = 0;
    next.extraRollEarned = false;
  }

  const oldPos = player.position;
  const newPos = (oldPos + diceSum) % 40;
  const passedGo = oldPos + diceSum >= 40;
  const path = buildStepPath(oldPos, diceSum);
  player.position = newPos;

  if (passedGo) {
    player.cash += PASS_GO_BONUS;
    pushMoneyDelta(next, player.id, PASS_GO_BONUS);
    if (newPos !== 0) {
      pushEventLogLine(next, `${player.name} qua ô Bắt đầu (+${formatMonopolyMoney(PASS_GO_BONUS)}).`);
    }
  }

  moveAnimSeq = Math.max(next.lastMoveAnim?.seq ?? 0, moveAnimSeq) + 1;
  next.lastMoveAnim = {
    seq: moveAnimSeq,
    playerId: player.id,
    path,
    dice: [d1, d2],
    isDouble,
    rolledAt: now,
  };

  if (isAfkAuto) {
    next.extraRollEarned = false;
  }

  resolveTileLanding(next, player, diceSum, now, { autoEndTurn: isAfkAuto });
  return bumpVersion(next);
}

export function escapeJailWithCard(state: MonopolyGameState, now = Date.now()): MonopolyGameState {
  const next = cloneState(state);
  const player = getActivePlayer(next);
  if (!player || !player.isJailed || next.phase !== 'await_roll') return next;
  if (player.getOutOfJailCards.length === 0) return next;

  player.getOutOfJailCards.shift();
  player.isJailed = false;
  player.jailTurns = 0;
  player.position = 10;
  player.afkCount = 0;
  next.extraRollEarned = false;
  next.lastMessage = `${player.name} dùng Thẻ Ra Tù Miễn Phí, ra vùng Thăm tù và chuyển lượt.`;
  advanceTurnInternal(next, now);
  return bumpVersion(next);
}

export function escapeJailWithFine(state: MonopolyGameState, now = Date.now()): MonopolyGameState {
  const next = cloneState(state);
  const player = getActivePlayer(next);
  if (!player || !player.isJailed || next.phase !== 'await_roll') return next;
  if (player.cash < JAIL_FINE) return next;

  player.cash -= JAIL_FINE;
  pushMoneyDelta(next, player.id, -JAIL_FINE);
  player.isJailed = false;
  player.jailTurns = 0;
  player.position = 10;
  player.afkCount = 0;
  next.extraRollEarned = false;
  next.lastMessage = `${player.name} đóng ${formatMonopolyMoney(JAIL_FINE)} bảo lãnh ra tù (vùng Thăm tù) và chuyển lượt.`;
  advanceTurnInternal(next, now);
  return bumpVersion(next);
}

export function confirmActiveCard(state: MonopolyGameState, now = Date.now()): MonopolyGameState {
  const next = cloneState(state);
  if (next.phase !== 'card_reveal' || !next.activeCard) return next;

  const player = next.players.find((p) => p.id === next.activeCard!.drawnByPlayerId);
  const card = getCardById(next.activeCard.cardId);
  next.activeCard = null;

  if (!player || player.bankrupt || !card) {
    advanceTurnInternal(next, now);
    return bumpVersion(next);
  }

  const diceSum = next.lastDice[0] + next.lastDice[1];
  const nextPhase: 'await_roll' | 'turn_end' = next.extraRollEarned ? 'await_roll' : 'turn_end';
  const deckLabel = card.deck === 'chance' ? 'Cơ Hội' : 'Khí Vận';
  const combinedCardMsg = `${player.name} rút thẻ ${deckLabel} - ${card.text}`;
  const alreadyLoggedCard =
    Boolean(next.eventLog && next.eventLog.length > 0 && next.eventLog[next.eventLog.length - 1] === combinedCardMsg);

  switch (card.effect) {
    case 'money': {
      const amt = card.amount ?? 0;
      player.cash += amt;
      pushMoneyDelta(next, player.id, amt);
      setDebtOrContinue(next, player, null, card.text, now, nextPhase);
      next.lastMessage = combinedCardMsg;
      break;
    }

    case 'get_out_of_jail': {
      player.getOutOfJailCards.push(card.deck);
      next.lastMessage = combinedCardMsg;
      next.phase = nextPhase;
      next.phaseDeadlineAt = now + (nextPhase === 'turn_end' ? TURN_END_TIMEOUT_MS : PHASE_TIMEOUT_MS);
      break;
    }

    case 'goto_jail': {
      sendPlayerToJail(next, player, combinedCardMsg, now);
      break;
    }

    case 'goto': {
      if (!alreadyLoggedCard) next.eventLog = [...(next.eventLog ?? []), combinedCardMsg];
      const target = card.targetTileId ?? 0;
      const steps = (target - player.position + 40) % 40 || 40;
      const passedGo = target === 0 || player.position > target;
      const path = buildStepPath(player.position, steps);
      player.position = target;
      if (passedGo) {
        player.cash += PASS_GO_BONUS;
        pushMoneyDelta(next, player.id, PASS_GO_BONUS);
        pushEventLogLine(next, `${player.name} qua ô Bắt đầu (+${formatMonopolyMoney(PASS_GO_BONUS)}).`);
      }
      moveAnimSeq = Math.max(next.lastMoveAnim?.seq ?? 0, moveAnimSeq) + 1;
      next.lastMoveAnim = {
        seq: moveAnimSeq,
        playerId: player.id,
        path,
        dice: next.lastDice,
        isDouble: next.extraRollEarned,
        rolledAt: now,
      };
      resolveTileLanding(next, player, diceSum, now);
      break;
    }

    case 'goto_nearest_transport': {
      if (!alreadyLoggedCard) next.eventLog = [...(next.eventLog ?? []), combinedCardMsg];
      const target =
        TRANSPORT_TILE_IDS.find((id) => id > player.position) ?? TRANSPORT_TILE_IDS[0];
      const targetProp = next.properties[target];
      if (!targetProp) {
        replaceLastCardLog(next, combinedCardMsg, `${combinedCardMsg} → Chưa có chủ (trả 0k).`);
      } else if (targetProp.ownerId === player.id) {
        replaceLastCardLog(next, combinedCardMsg, `${combinedCardMsg} → Đất của mình (trả 0k).`);
      } else if (targetProp.mortgaged) {
        replaceLastCardLog(next, combinedCardMsg, `${combinedCardMsg} → Đang thế chấp (trả 0k).`);
      } else {
        const expectedRent = calculateRent(next, target, diceSum, { doubleTransport: true });
        replaceLastCardLog(
          next,
          combinedCardMsg,
          `${combinedCardMsg} → Tiền thuê gấp đôi: ${formatMonopolyMoney(expectedRent)}.`
        );
      }
      const steps = (target - player.position + 40) % 40;
      const passedGo = target < player.position;
      const path = buildStepPath(player.position, steps);
      player.position = target;
      if (passedGo) {
        player.cash += PASS_GO_BONUS;
        pushMoneyDelta(next, player.id, PASS_GO_BONUS);
        pushEventLogLine(next, `${player.name} qua ô Bắt đầu (+${formatMonopolyMoney(PASS_GO_BONUS)}).`);
      }
      moveAnimSeq = Math.max(next.lastMoveAnim?.seq ?? 0, moveAnimSeq) + 1;
      next.lastMoveAnim = {
        seq: moveAnimSeq,
        playerId: player.id,
        path,
        dice: next.lastDice,
        isDouble: next.extraRollEarned,
        rolledAt: now,
      };
      resolveTileLanding(next, player, diceSum, now, { doubleTransport: true });
      break;
    }

    case 'goto_nearest_supermarket': {
      if (!alreadyLoggedCard) next.eventLog = [...(next.eventLog ?? []), combinedCardMsg];
      const target =
        SUPERMARKET_TILE_IDS.find((id) => id > player.position) ?? SUPERMARKET_TILE_IDS[0];
      const targetProp = next.properties[target];
      if (!targetProp) {
        replaceLastCardLog(next, combinedCardMsg, `${combinedCardMsg} → Chưa có chủ (trả 0k).`);
      } else if (targetProp.ownerId === player.id) {
        replaceLastCardLog(next, combinedCardMsg, `${combinedCardMsg} → Đất của mình (trả 0k).`);
      } else if (targetProp.mortgaged) {
        replaceLastCardLog(next, combinedCardMsg, `${combinedCardMsg} → Đang thế chấp (trả 0k).`);
      }
      const steps = (target - player.position + 40) % 40;
      const passedGo = target < player.position;
      const path = buildStepPath(player.position, steps);
      player.position = target;
      if (passedGo) {
        player.cash += PASS_GO_BONUS;
        pushMoneyDelta(next, player.id, PASS_GO_BONUS);
        pushEventLogLine(next, `${player.name} qua ô Bắt đầu (+${formatMonopolyMoney(PASS_GO_BONUS)}).`);
      }
      moveAnimSeq = Math.max(next.lastMoveAnim?.seq ?? 0, moveAnimSeq) + 1;
      next.lastMoveAnim = {
        seq: moveAnimSeq,
        playerId: player.id,
        path,
        dice: next.lastDice,
        isDouble: next.extraRollEarned,
        rolledAt: now,
      };
      resolveTileLanding(next, player, diceSum, now, { forceSupermarket10x: true });
      break;
    }

    case 'move_back': {
      if (!alreadyLoggedCard) next.eventLog = [...(next.eventLog ?? []), combinedCardMsg];
      const stepsBack = card.amount ?? 3;
      const path = buildStepPath(player.position, -stepsBack);
      player.position = ((player.position - stepsBack) % 40 + 40) % 40;
      moveAnimSeq = (next.lastMoveAnim?.seq ?? moveAnimSeq) + 1;
      next.lastMoveAnim = {
        seq: moveAnimSeq,
        playerId: player.id,
        path,
        dice: next.lastDice,
        isDouble: next.extraRollEarned,
        rolledAt: now,
      };
      resolveTileLanding(next, player, diceSum, now);
      break;
    }

    case 'repairs': {
      let houses = 0;
      let hotels = 0;
      for (const prop of Object.values(next.properties)) {
        if (prop.ownerId !== player.id) continue;
        if (prop.houses === 5) hotels += 1;
        else houses += prop.houses;
      }
      const total = houses * (card.houseCost ?? 25) + hotels * (card.hotelCost ?? 100);
      player.cash -= total;
      if (total > 0) pushMoneyDelta(next, player.id, -total);
      const fullMsg = `${combinedCardMsg}. → Thanh toán ${formatMonopolyMoney(total)}.`;
      setDebtOrContinue(next, player, null, 'Phí bảo trì tài sản', now, nextPhase);
      replaceLastCardLog(next, combinedCardMsg, fullMsg);
      break;
    }

    case 'pay_each_player': {
      const perPlayer = card.amount ?? 50;
      const others = next.players.filter((p) => !p.bankrupt && p.id !== player.id);
      const total = perPlayer * others.length;
      player.cash -= total;
      pushMoneyDelta(next, player.id, -total);
      for (const other of others) {
        other.cash += perPlayer;
        pushMoneyDelta(next, other.id, perPlayer);
      }
      const fullMsg = `${combinedCardMsg} → Thanh toán ${formatMonopolyMoney(total)}.`;
      setDebtOrContinue(next, player, null, card.text, now, nextPhase);
      replaceLastCardLog(next, combinedCardMsg, fullMsg);
      break;
    }

    case 'collect_from_each_player': {
      const perPlayer = card.amount ?? 10;
      const others = next.players.filter((p) => !p.bankrupt && p.id !== player.id);
      let collected = 0;
      for (const other of others) {
        const pay = Math.min(other.cash, perPlayer);
        if (pay > 0) {
          other.cash -= pay;
          pushMoneyDelta(next, other.id, -pay);
          collected += pay;
        }
      }
      player.cash += collected;
      if (collected > 0) pushMoneyDelta(next, player.id, collected);
      const fullMsg = `${combinedCardMsg} → Nhận tổng ${formatMonopolyMoney(collected)}.`;
      replaceLastCardLog(next, combinedCardMsg, fullMsg);
      next.phase = nextPhase;
      next.phaseDeadlineAt = now + PHASE_TIMEOUT_MS;
      break;
    }
  }

  return bumpVersion(next);
}

export function buyPendingProperty(state: MonopolyGameState, now = Date.now()): MonopolyGameState {
  const next = cloneState(state);
  const player = getActivePlayer(next);
  const tileId = next.pendingBuyTileId;
  if (!player || tileId === null || next.phase !== 'buy_decision') return next;

  const tile = getTileById(tileId);
  const price = tile.price ?? 0;
  if (player.cash < price || next.properties[tileId]) return next;

  player.cash -= price;
  player.afkCount = 0;
  pushMoneyDelta(next, player.id, -price);
  next.properties[tileId] = { ownerId: player.id, houses: 0, mortgaged: false };
  next.pendingBuyTileId = null;
  next.skippedBuyTileId = null;
  next.reopenedBuyActive = false;

  const gotMonopoly =
    tile.type === 'street' && tile.colorGroup
      ? ownsFullColorGroup(next, player.id, tile.colorGroup)
      : false;
  next.lastMessage = gotMonopoly
    ? `${player.name} đã mua ${tile.name} và ĐỘC QUYỀN cụm màu ${STREET_GROUP_COLORS[tile.colorGroup!].label}!`
    : `${player.name} đã mua ${tile.name} với giá ${formatMonopolyMoney(price)}.`;

  next.phase = next.extraRollEarned ? 'await_roll' : 'turn_end';
  next.phaseDeadlineAt = now + (next.phase === 'turn_end' ? TURN_END_TIMEOUT_MS : PHASE_TIMEOUT_MS);
  return bumpVersion(next);
}

export function skipPendingProperty(
  state: MonopolyGameState,
  now = Date.now(),
  isAfkAuto = false
): MonopolyGameState {
  const next = cloneState(state);
  const player = getActivePlayer(next);
  const tileId = next.pendingBuyTileId;
  if (!player || tileId === null || next.phase !== 'buy_decision') return next;

  if (!isAfkAuto) player.afkCount = 0;
  const tile = getTileById(tileId);
  const wasReopened = Boolean(next.reopenedBuyActive);
  next.pendingBuyTileId = null;
  next.reopenedBuyActive = false;
  if (isAfkAuto) {
    const skipMsg = `${player.name} bỏ qua không mua ${tile.name}.`;
    pushEventLogLine(next, skipMsg);
    next.lastMessage = skipMsg;
    next.skippedBuyTileId = null;
    if (next.extraRollEarned) {
      // Preserve earned extra roll (doubles / 1-6) even if buy decision timed out!
      next.phase = 'await_roll';
      next.phaseDeadlineAt = now + PHASE_TIMEOUT_MS;
    } else {
      advanceTurnInternal(next, now);
    }
  } else {
    next.phase = next.extraRollEarned ? 'await_roll' : 'turn_end';
    if (next.phase === 'turn_end') {
      // Defer logging "bỏ qua không mua" until the turn actually ends (user might re-click the tile to buy!)
      next.skippedBuyTileId = tileId;
    } else {
      next.skippedBuyTileId = null;
      next.lastMessage = `${player.name} bỏ qua không mua ${tile.name}.`;
    }
    // Only grant fresh 15s on first-time skip; if reopened from "Suy nghĩ lại?", keep the original countdown!
    if (!wasReopened || !next.phaseDeadlineAt) {
      next.phaseDeadlineAt = now + (next.phase === 'turn_end' ? TURN_END_TIMEOUT_MS : PHASE_TIMEOUT_MS);
    }
  }
  return bumpVersion(next);
}

export function reopenSkippedProperty(
  state: MonopolyGameState,
  playerId: string
): MonopolyGameState {
  const next = cloneState(state);
  const player = getActivePlayer(next);
  if (
    !player ||
    player.id !== playerId ||
    next.phase !== 'turn_end' ||
    next.skippedBuyTileId === null ||
    next.skippedBuyTileId === undefined
  ) {
    return state;
  }
  const tileId = next.skippedBuyTileId;
  if (player.position !== tileId) return state;

  const prop = next.properties[tileId];
  if (!prop) {
    next.skippedBuyTileId = null;
    next.pendingBuyTileId = tileId;
    next.reopenedBuyActive = true;
    next.phase = 'buy_decision';
    // Keep next.phaseDeadlineAt unchanged so the 15s turn-end timer keeps ticking!
    return bumpVersion(next);
  }

  if (prop.ownerId === player.id && canBuildHouse(next, player.id, tileId)) {
    next.skippedBuyTileId = null;
    next.pendingBuyTileId = tileId;
    next.reopenedBuyActive = true;
    next.phase = 'build_decision';
    // Keep next.phaseDeadlineAt unchanged so the 15s turn-end timer keeps ticking!
    return bumpVersion(next);
  }

  return state;
}

export function buildPendingHouse(
  state: MonopolyGameState,
  now = Date.now()
): MonopolyGameState {
  const next = cloneState(state);
  const player = getActivePlayer(next);
  const tileId = next.pendingBuyTileId;
  if (!player || tileId === null || next.phase !== 'build_decision') return next;
  if (!canBuildHouse(next, player.id, tileId)) return next;

  const tile = getTileById(tileId);
  const cost = tile.buildCost!;
  player.cash -= cost;
  player.afkCount = 0;
  pushMoneyDelta(next, player.id, -cost);
  next.properties[tileId].houses += 1;
  next.pendingBuyTileId = null;
  next.skippedBuyTileId = null;
  next.reopenedBuyActive = false;

  const label =
    next.properties[tileId].houses === 5
      ? 'Khách sạn'
      : `${next.properties[tileId].houses} nhà`;
  next.lastMessage = `${player.name} xây thêm tại ${tile.name} (${label}).`;
  next.phase = next.extraRollEarned ? 'await_roll' : 'turn_end';
  next.phaseDeadlineAt = now + (next.phase === 'turn_end' ? TURN_END_TIMEOUT_MS : PHASE_TIMEOUT_MS);
  return bumpVersion(next);
}

export function skipPendingBuild(
  state: MonopolyGameState,
  now = Date.now(),
  isAfkAuto = false
): MonopolyGameState {
  const next = cloneState(state);
  const player = getActivePlayer(next);
  const tileId = next.pendingBuyTileId;
  if (!player || tileId === null || next.phase !== 'build_decision') return next;

  if (!isAfkAuto) player.afkCount = 0;
  const tile = getTileById(tileId);
  const wasReopened = Boolean(next.reopenedBuyActive);
  next.pendingBuyTileId = null;
  next.reopenedBuyActive = false;
  if (isAfkAuto) {
    const skipMsg = `${player.name} không xây thêm nhà tại ${tile.name}.`;
    pushEventLogLine(next, skipMsg);
    next.lastMessage = skipMsg;
    next.skippedBuyTileId = null;
    if (next.extraRollEarned) {
      next.phase = 'await_roll';
      next.phaseDeadlineAt = now + PHASE_TIMEOUT_MS;
    } else {
      advanceTurnInternal(next, now);
    }
  } else {
    next.phase = next.extraRollEarned ? 'await_roll' : 'turn_end';
    if (next.phase === 'turn_end') {
      // Defer logging "không xây thêm nhà" until turn actually ends (user can click "Suy nghĩ lại?"!)
      next.skippedBuyTileId = tileId;
    } else {
      next.skippedBuyTileId = null;
      next.lastMessage = `${player.name} không xây thêm nhà tại ${tile.name}.`;
    }
    if (!wasReopened || !next.phaseDeadlineAt) {
      next.phaseDeadlineAt = now + (next.phase === 'turn_end' ? TURN_END_TIMEOUT_MS : PHASE_TIMEOUT_MS);
    }
  }
  return bumpVersion(next);
}

export function buildHouseOnTile(
  state: MonopolyGameState,
  playerId: string,
  tileId: number,
  now = Date.now()
): MonopolyGameState {
  if (!canBuildHouse(state, playerId, tileId)) return state;
  const next = cloneState(state);
  const player = next.players.find((p) => p.id === playerId)!;
  const tile = getTileById(tileId);
  const cost = tile.buildCost!;

  player.cash -= cost;
  pushMoneyDelta(next, player.id, -cost);
  next.properties[tileId].houses += 1;
  const label = next.properties[tileId].houses === 5 ? 'Khách sạn' : `${next.properties[tileId].houses} nhà`;
  next.lastMessage = `${player.name} xây thêm tại ${tile.name} (${label}).`;
  if (next.phase === 'turn_end') {
    next.phaseDeadlineAt = now + TURN_END_TIMEOUT_MS;
  }
  return bumpVersion(next);
}

export function sellHouseOnTile(
  state: MonopolyGameState,
  playerId: string,
  tileId: number,
  now = Date.now()
): MonopolyGameState {
  if (!canSellHouse(state, playerId, tileId)) return state;
  const next = cloneState(state);
  const player = next.players.find((p) => p.id === playerId)!;
  const tile = getTileById(tileId);
  const refund = Math.round((tile.buildCost ?? 0) * 0.5);

  next.properties[tileId].houses -= 1;
  player.cash += refund;
  pushMoneyDelta(next, player.id, refund);
  next.lastMessage = `${player.name} bán 1 nhà tại ${tile.name} (+${formatMonopolyMoney(refund)}).`;
  if (next.phase === 'turn_end') {
    next.phaseDeadlineAt = now + TURN_END_TIMEOUT_MS;
  }
  return bumpVersion(next);
}

export function mortgageTile(
  state: MonopolyGameState,
  playerId: string,
  tileId: number,
  now = Date.now()
): MonopolyGameState {
  if (!canMortgageProperty(state, playerId, tileId)) return state;
  const next = cloneState(state);
  const player = next.players.find((p) => p.id === playerId)!;
  const tile = getTileById(tileId);
  const payout = Math.round((tile.price ?? 0) * 0.5);

  // Mortgaging resets the property to completely unowned (Vô chủ) so anyone can buy it again!
  delete next.properties[tileId];
  player.cash += payout;
  pushMoneyDelta(next, player.id, payout);
  next.lastMessage = `${player.name} thế chấp ${tile.name} (+${formatMonopolyMoney(payout)}) — tài sản trở về Vô chủ.`;
  if (next.phase === 'turn_end') {
    next.phaseDeadlineAt = now + TURN_END_TIMEOUT_MS;
  }
  return bumpVersion(next);
}

export function confirmDebtPayment(
  state: MonopolyGameState,
  playerId: string,
  now = Date.now()
): MonopolyGameState {
  if (state.phase !== 'debt_resolution' || state.debt?.debtorId !== playerId) return state;
  const next = cloneState(state);
  const player = next.players.find((p) => p.id === playerId);
  if (!player || player.cash < 0) return state;
  resolveDebtIfCleared(next, player, now);
  return bumpVersion(next);
}

export function unmortgageTile(
  state: MonopolyGameState,
  playerId: string,
  tileId: number,
  now = Date.now()
): MonopolyGameState {
  if (!canUnmortgageProperty(state, playerId, tileId)) return state;
  const next = cloneState(state);
  const player = next.players.find((p) => p.id === playerId)!;
  const tile = getTileById(tileId);
  const cost = Math.round((tile.price ?? 0) * 0.55);

  next.properties[tileId].mortgaged = false;
  player.cash -= cost;
  pushMoneyDelta(next, player.id, -cost);
  next.lastMessage = `${player.name} chuộc lại ${tile.name} (-${formatMonopolyMoney(cost)}).`;
  if (next.phase === 'turn_end') {
    next.phaseDeadlineAt = now + TURN_END_TIMEOUT_MS;
  }
  return bumpVersion(next);
}

function resolveDebtIfCleared(state: MonopolyGameState, player: MonopolyPlayer, now: number): void {
  if (state.phase === 'debt_resolution' && state.debt?.debtorId === player.id && player.cash >= 0) {
    const retPhase = state.debt.returnPhase;
    state.debt = null;
    state.phase = retPhase;
    state.phaseDeadlineAt = now + (retPhase === 'turn_end' ? TURN_END_TIMEOUT_MS : PHASE_TIMEOUT_MS);
    state.lastMessage = `${player.name} đã xoay đủ tiền trả nợ!`;
  }
}

export function declareBankruptcy(
  state: MonopolyGameState,
  playerId: string,
  creditorId: string | null,
  reasonLabel: string,
  now = Date.now()
): MonopolyGameState {
  const next = cloneState(state);
  const debtor = next.players.find((p) => p.id === playerId);
  if (!debtor || debtor.bankrupt) return next;

  debtor.bankrupt = true;
  debtor.isJailed = false;
  debtor.getOutOfJailCards = [];
  next.debt = null;
  next.pendingBuyTileId = null;
  next.activeCard = null;
  next.extraRollEarned = false;

  const ownedTileIds = Object.entries(next.properties)
    .filter(([, prop]) => prop.ownerId === playerId)
    .map(([id]) => Number(id));

  const creditor = creditorId
    ? next.players.find((p) => p.id === creditorId && !p.bankrupt)
    : null;

  if (creditor) {
    // Transfer all assets to creditor
    const remainingCash = Math.max(0, debtor.cash);
    if (remainingCash > 0) {
      creditor.cash += remainingCash;
      pushMoneyDelta(next, creditor.id, remainingCash);
    }
    for (const tileId of ownedTileIds) {
      next.properties[tileId].ownerId = creditor.id;
    }
    debtor.cash = 0;
    next.lastMessage = `${debtor.name} phá sản (${reasonLabel})! Toàn bộ tài sản chuyển cho ${creditor.name}.`;
  } else {
    // Bank / AFK bankruptcy -> clear houses & auction owned properties
    debtor.cash = 0;
    for (const tileId of ownedTileIds) {
      delete next.properties[tileId];
    }

    const alive = next.players.filter((p) => !p.bankrupt);
    if (alive.length <= 1) {
      finishMatchInternal(next, alive[0]?.id ?? null, 'last_standing');
      return bumpVersion(next);
    }

    if (ownedTileIds.length > 0) {
      const [firstTile, ...rest] = ownedTileIds;
      next.phase = 'auction';
      next.auction = {
        queueTileIds: rest,
        currentTileId: firstTile,
        highestBid: 0,
        highestBidderId: null,
        deadlineAt: now + AUCTION_START_MS,
        resumeNextTurn: true,
      };
      next.phaseDeadlineAt = now + AUCTION_START_MS;
      next.lastMessage = `${debtor.name} phá sản (${reasonLabel})! Bắt đầu đấu giá ${getTileById(firstTile).name}.`;
      return bumpVersion(next);
    }

    next.lastMessage = `${debtor.name} phá sản (${reasonLabel}) và rời cuộc chơi.`;
  }

  // Check if only 1 player remains
  const alive = next.players.filter((p) => !p.bankrupt);
  if (alive.length <= 1) {
    finishMatchInternal(next, alive[0]?.id ?? null, 'last_standing');
    return bumpVersion(next);
  }

  advanceTurnInternal(next, now);
  return bumpVersion(next);
}

export function placeAuctionBid(
  state: MonopolyGameState,
  bidderId: string,
  increment: 10 | 50 | 100,
  now = Date.now()
): MonopolyGameState {
  if (state.phase !== 'auction' || !state.auction) return state;
  const bidder = state.players.find((p) => p.id === bidderId && !p.bankrupt);
  if (!bidder) return state;

  const targetBid = state.auction.highestBid === 0 ? Math.max(10, increment) : state.auction.highestBid + increment;
  if (bidder.cash < targetBid) return state;

  const next = cloneState(state);
  next.auction!.highestBid = targetBid;
  next.auction!.highestBidderId = bidder.id;
  next.auction!.deadlineAt = now + AUCTION_BID_RESET_MS;
  next.phaseDeadlineAt = now + AUCTION_BID_RESET_MS;
  next.lastMessage = `${bidder.name} trả giá ${formatMonopolyMoney(targetBid)} cho ${getTileById(next.auction!.currentTileId).name}!`;
  return bumpVersion(next);
}

export function finalizeCurrentAuction(state: MonopolyGameState, now = Date.now()): MonopolyGameState {
  if (state.phase !== 'auction' || !state.auction) return state;
  const next = cloneState(state);
  const auc = next.auction!;
  const tile = getTileById(auc.currentTileId);

  if (auc.highestBidderId && auc.highestBid > 0) {
    const winner = next.players.find((p) => p.id === auc.highestBidderId && !p.bankrupt);
    if (winner && winner.cash >= auc.highestBid) {
      winner.cash -= auc.highestBid;
      pushMoneyDelta(next, winner.id, -auc.highestBid);
      next.properties[auc.currentTileId] = {
        ownerId: winner.id,
        houses: 0,
        mortgaged: false,
      };
      next.lastMessage = `${winner.name} thắng đấu giá ${tile.name} với giá ${formatMonopolyMoney(auc.highestBid)}!`;
    }
  } else {
    next.lastMessage = `Không ai trả giá — ${tile.name} trở về trạng thái vô chủ.`;
  }

  if (auc.queueTileIds.length > 0) {
    const [nextTileId, ...rest] = auc.queueTileIds;
    next.auction = {
      queueTileIds: rest,
      currentTileId: nextTileId,
      highestBid: 0,
      highestBidderId: null,
      deadlineAt: now + AUCTION_START_MS,
      resumeNextTurn: auc.resumeNextTurn,
    };
    next.phaseDeadlineAt = now + AUCTION_START_MS;
    return bumpVersion(next);
  }

  next.auction = null;
  advanceTurnInternal(next, now);
  return bumpVersion(next);
}

export function endPlayerTurn(state: MonopolyGameState, now = Date.now()): MonopolyGameState {
  const next = cloneState(state);
  if (next.phase !== 'turn_end') return next;
  advanceTurnInternal(next, now);
  return bumpVersion(next);
}

function advanceTurnInternal(state: MonopolyGameState, now: number): void {
  // Flush deferred skip-buy / skip-build history entry if the turn ended without buying/building
  if (state.skippedBuyTileId !== null && state.skippedBuyTileId !== undefined) {
    const prevPlayer = getActivePlayer(state);
    const skippedProp = state.properties[state.skippedBuyTileId];
    if (prevPlayer && (!skippedProp || skippedProp.ownerId === prevPlayer.id)) {
      const skippedTile = getTileById(state.skippedBuyTileId);
      const skipMsg = !skippedProp
        ? `${prevPlayer.name} bỏ qua không mua ${skippedTile.name}.`
        : `${prevPlayer.name} không xây thêm nhà tại ${skippedTile.name}.`;
      const log = state.eventLog ? [...state.eventLog] : [];
      if (log[log.length - 1] !== skipMsg) {
        log.push(skipMsg);
        if (log.length > 120) log.splice(0, log.length - 120);
        state.eventLog = log;
      }
      state.lastMessage = skipMsg;
    }
    state.skippedBuyTileId = null;
  }

  const alive = state.players.filter((p) => !p.bankrupt);
  if (alive.length <= 1) {
    finishMatchInternal(state, alive[0]?.id ?? null, 'last_standing');
    return;
  }

  const total = state.players.length;
  let nextIdx = state.currentTurnIndex;
  for (let i = 0; i < total * 2; i++) {
    nextIdx = (nextIdx + 1) % total;
    const candidate = state.players[nextIdx];
    if (candidate.bankrupt) continue;

    if (candidate.skipNextTurn) {
      candidate.skipNextTurn = false;
      state.lastMessage = `${candidate.name} bị mất lượt do dừng tại Bãi đậu xe miễn phí!`;
      continue;
    }

    state.currentTurnIndex = nextIdx;
    state.phase = 'await_roll';
    state.extraRollEarned = false;
    state.skippedBuyTileId = null;
    state.reopenedBuyActive = false;
    getMonopolyEngineHooks()?.onTurnAdvance?.(state);
    candidate.consecutiveDoubles = 0;
    state.phaseDeadlineAt = now + PHASE_TIMEOUT_MS;
    return;
  }
}

export function finishMatchByTimeUp(state: MonopolyGameState): MonopolyGameState {
  const next = cloneState(state);
  if (next.status === 'finished') return next;

  const alive = next.players.filter((p) => !p.bankrupt);
  const ranked = [...alive].sort(
    (a, b) => computeNetWorth(next, b.id) - computeNetWorth(next, a.id)
  );
  const winner = ranked[0] ?? null;
  finishMatchInternal(next, winner?.id ?? null, 'time_up');
  return bumpVersion(next);
}

function finishMatchInternal(
  state: MonopolyGameState,
  winnerId: string | null,
  reason: 'last_standing' | 'time_up'
): void {
  state.status = 'finished';
  state.phase = 'finished';
  state.phaseDeadlineAt = null;
  state.winnerId = winnerId;
  state.finishReason = reason;
  const winner = state.players.find((p) => p.id === winnerId);
  state.lastMessage =
    reason === 'time_up'
      ? `Hết 1 tiếng thi đấu! ${winner?.name ?? ''} chiến thắng với tổng tài sản cao nhất!`
      : `Ván đấu kết thúc! ${winner?.name ?? ''} là tỉ phú cuối cùng!`;
}

export function handlePhaseTimeout(state: MonopolyGameState, now = Date.now()): MonopolyGameState {
  if (state.status !== 'playing') return state;

  if (state.phase === 'auction') {
    return finalizeCurrentAuction(state, now);
  }

  if (state.phase === 'debt_resolution' && state.debt) {
    const debtor = state.players.find((p) => p.id === state.debt!.debtorId);
    if (debtor && debtor.cash >= 0) {
      return confirmDebtPayment(state, debtor.id, now);
    }
    return declareBankruptcy(
      state,
      state.debt.debtorId,
      state.debt.creditorId,
      'Hết 15 giây xoay tiền trả nợ',
      now
    );
  }

  if (state.phase === 'card_reveal') {
    const confirmed = confirmActiveCard(state, now);
    // If card finished into turn_end during AFK timeout, advance directly to next player
    if (confirmed.phase === 'turn_end') {
      return endPlayerTurn(confirmed, now);
    }
    return confirmed;
  }

  const player = getActivePlayer(state);
  if (!player || player.bankrupt) return state;

  const next = cloneState(state);
  const active = next.players[next.currentTurnIndex];

  if (next.phase === 'await_roll' || next.phase === 'utility_card_roll') {
    // Only human players get AFK strikes; Bots never AFK!
    if (next.phase === 'await_roll' && !active.isBot) {
      active.afkCount += 1;
      if (active.afkCount >= 3) {
        return declareBankruptcy(next, active.id, null, 'AFK tự thảy xúc xắc 3 lần', now);
      }
    }
    const d1 = Math.floor(Math.random() * 6) + 1;
    const d2 = Math.floor(Math.random() * 6) + 1;
    return resolveDiceRoll(next, d1, d2, now, !active.isBot);
  }

  if (next.phase === 'buy_decision') {
    return skipPendingProperty(next, now, !active.isBot);
  }

  if (next.phase === 'build_decision') {
    return skipPendingBuild(next, now, !active.isBot);
  }

  const extTimeoutResult = getMonopolyEngineHooks()?.onPhaseTimeout?.(state, now);
  if (extTimeoutResult) {
    return extTimeoutResult;
  }

  if (next.phase === 'turn_end') {
    return endPlayerTurn(next, now);
  }

  return next;
}

export function resolveLandingForPlayer(
  state: MonopolyGameState,
  player: MonopolyPlayer,
  diceSum: number,
  now = Date.now(),
  options?: { isTeleport?: boolean; skipBeforeLanding?: boolean }
): void {
  resolveTileLanding(state, player, diceSum, now, options);
}

export function advanceTurnForExtension(state: MonopolyGameState, now = Date.now()): void {
  advanceTurnInternal(state, now);
}

export function getAvailableTokenColor(players: MonopolyPlayer[]): TokenColorId {
  const taken = new Set(players.map((p) => p.tokenColor));
  return TOKEN_COLORS.find((c) => !taken.has(c.id))?.id ?? TOKEN_COLORS[0].id;
}

export function getPlayerOwnedTileIds(state: MonopolyGameState, playerId: string): number[] {
  return MONOPOLY_TILES.filter((t) => state.properties[t.id]?.ownerId === playerId).map((t) => t.id);
}
