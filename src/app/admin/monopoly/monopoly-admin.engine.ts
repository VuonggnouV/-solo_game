import {
  MonopolyJailFailHookContext,
  MonopolyRentHookContext,
} from '../../core/extensions/monopoly.extension';
import { getTileById } from '../../games/monopoly/monopoly.data';
import {
  advanceTurnForExtension,
  resolveLandingForPlayer,
} from '../../games/monopoly/monopoly.engine';
import {
  DEBT_TIMEOUT_MS,
  JAIL_FINE,
  MonopolyGameState,
  MonopolyPlayer,
  PASS_GO_BONUS,
  PHASE_TIMEOUT_MS,
  TURN_END_TIMEOUT_MS,
  formatMonopolyMoney,
} from '../../games/monopoly/monopoly.models';
import { isHackerAdminPlayer } from '../core/admin-auth.config';
import {
  ACTIVE_HACKER_MASK_ICON,
  BUYOUT_LOVE_TEMPLATES,
  JAIL_PRISON_BREAK_REASONS,
  RENT_SKIP_EXCUSES,
  SAME_TILE_KICK_REASONS,
  pickRandomFrom,
} from './monopoly-admin.config';

export interface AdminPendingRent {
  payerId: string;
  ownerId: string;
  tileId: number;
  amount: number;
  baseRentMessage: string;
  returnPhase: 'await_roll' | 'turn_end';
}

export interface AdminPendingJailEscape {
  playerId: string;
  d1: number;
  d2: number;
}

export interface AdminPendingBuyout {
  id: number;
  buyerId: string;
  ownerId: string;
  tileId: number;
  offerPrice: number;
  createdAt: number;
  deadlineAt: number;
}

export interface AdminMonopolyExtState {
  pendingRent?: AdminPendingRent | null;
  pendingJailEscape?: AdminPendingJailEscape | null;
  pendingBuyout?: AdminPendingBuyout | null;
  diceSpinning?: boolean;
  diceFaceIcon?: string | null;
}

export const ADMIN_PHASE_RENT_DECISION = 'ext_admin_rent_decision';
export const ADMIN_PHASE_JAIL_OWNER = 'ext_admin_jail_owner_decision';
export const ADMIN_PHASE_JAIL_ESCAPE = 'ext_admin_jail_escape_decision';

const ADMIN_DECISION_TIMEOUT_MS = TURN_END_TIMEOUT_MS;

function cloneState(state: MonopolyGameState): MonopolyGameState {
  return JSON.parse(JSON.stringify(state)) as MonopolyGameState;
}

export function getAdminExt(state: MonopolyGameState | null | undefined): AdminMonopolyExtState {
  return ((state?.extData?.['admin'] as AdminMonopolyExtState | undefined) ?? {});
}

function setAdminExt(state: MonopolyGameState, patch: Partial<AdminMonopolyExtState>): void {
  const prev = getAdminExt(state);
  state.extData = {
    ...(state.extData ?? {}),
    admin: { ...prev, ...patch },
  };
}

function pushMoneyDelta(state: MonopolyGameState, playerId: string, delta: number): void {
  if (delta === 0) return;
  const nextSeq = (state.recentMoneyDeltas.at(-1)?.seq ?? 0) + 1;
  state.recentMoneyDeltas = [
    ...state.recentMoneyDeltas.slice(-6),
    { seq: nextSeq, playerId, delta },
  ];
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

function bumpVersion(state: MonopolyGameState): MonopolyGameState {
  state.version = (state.version ?? 0) + 1;
  if (state.status !== 'waiting' && state.lastMessage) {
    pushEventLogLine(state, state.lastMessage);
  }
  return state;
}

function setDebtOrContinueLocal(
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
    state.phase = returnPhase;
    state.phaseDeadlineAt =
      now + (returnPhase === 'turn_end' ? TURN_END_TIMEOUT_MS : PHASE_TIMEOUT_MS);
  }
}

export function onAdminMatchStart(state: MonopolyGameState): void {
  setAdminExt(state, {
    pendingRent: null,
    pendingJailEscape: null,
    pendingBuyout: null,
    diceSpinning: false,
    diceFaceIcon: null,
  });
}

export function onAdminTurnAdvance(state: MonopolyGameState): void {
  const prev = getAdminExt(state);
  setAdminExt(state, {
    pendingRent: null,
    pendingJailEscape: null,
    diceSpinning: false,
    // If the turn that just ended used 5-tap infinite spin, show Hacker Mask on both dice until next player rolls!
    diceFaceIcon: prev.diceSpinning ? ACTIVE_HACKER_MASK_ICON : prev.diceFaceIcon ?? null,
  });
}

export function onAdminDiceRolled(state: MonopolyGameState): void {
  setAdminExt(state, { diceFaceIcon: null });
}

/**
 * Called ONLY when Admin uses 5-tap Rocket Fly and crashes into a tile with other players.
 * Triggers bomb explosion + fast pinball ricochet into Jail (does NOT trigger on normal dice rolls!).
 */
function triggerRocketCrashPinballJail(
  state: MonopolyGameState,
  player: MonopolyPlayer
): void {
  const sameTileVictims = state.players.filter(
    (p) =>
      p.id !== player.id &&
      !p.bankrupt &&
      !p.isJailed &&
      p.position === player.position
  );
  if (sameTileVictims.length === 0) return;

  const reason = pickRandomFrom(
    SAME_TILE_KICK_REASONS,
    'đứng lù lù giữa đường nhìn thấy ghét'
  );
  const victimNames = sameTileVictims.map((v) => v.name).join(', ');
  const fullReason = `${player.name} đá ${victimNames} vào tù vì ${reason}.`;
  const jailSeq = (state.lastJailAnim?.seq ?? 0) + 1;
  const [firstVictim, ...restVictims] = sameTileVictims;

  state.lastJailAnim = {
    seq: jailSeq,
    playerId: firstVictim.id,
    fromPos: firstVictim.position,
    mode: 'pinball',
    reason: fullReason,
    extraVictims: restVictims.map((v) => ({ playerId: v.id, fromPos: v.position })),
  };

  for (const v of sameTileVictims) {
    v.position = 10;
    v.isJailed = true;
    v.jailTurns = 0;
    v.consecutiveDoubles = 0;
  }

  pushEventLogLine(state, fullReason);
}

export function interceptAdminRentIfNeeded(
  state: MonopolyGameState,
  player: MonopolyPlayer,
  ctx: MonopolyRentHookContext
): boolean {
  if (ctx.autoEnd || !isHackerAdminPlayer(player)) return false;

  setAdminExt(state, {
    pendingRent: {
      payerId: player.id,
      ownerId: ctx.ownerId,
      tileId: ctx.tileId,
      amount: ctx.amount,
      baseRentMessage: ctx.baseRentMessage,
      returnPhase: ctx.returnPhase,
    },
  });
  state.phase = ADMIN_PHASE_RENT_DECISION;
  state.phaseDeadlineAt = ctx.now + ADMIN_DECISION_TIMEOUT_MS;
  state.lastMessage = '';
  return true;
}

export function interceptAdminJailRollFail(
  state: MonopolyGameState,
  player: MonopolyPlayer,
  ctx: MonopolyJailFailHookContext
): boolean {
  if (ctx.isAfkAuto || !isHackerAdminPlayer(player)) return false;

  setAdminExt(state, {
    pendingJailEscape: {
      playerId: player.id,
      d1: ctx.d1,
      d2: ctx.d2,
    },
  });
  state.phase = ADMIN_PHASE_JAIL_ESCAPE;
  state.phaseDeadlineAt = ctx.now + ADMIN_DECISION_TIMEOUT_MS;
  state.lastMessage = '';
  return true;
}

export function resolveAdminRentPay(
  state: MonopolyGameState,
  now = Date.now()
): MonopolyGameState {
  const pending = getAdminExt(state).pendingRent;
  if (state.phase !== ADMIN_PHASE_RENT_DECISION || !pending) return state;
  const next = cloneState(state);
  const player = next.players.find((p) => p.id === pending.payerId);
  const owner = next.players.find((p) => p.id === pending.ownerId);
  const tile = getTileById(pending.tileId);
  setAdminExt(next, { pendingRent: null });

  if (!player || player.bankrupt) return state;

  player.afkCount = 0;
  player.cash -= pending.amount;
  pushMoneyDelta(next, player.id, -pending.amount);
  if (owner && !owner.bankrupt) {
    owner.cash += pending.amount;
    pushMoneyDelta(next, owner.id, pending.amount);
  }
  const rentSeq = (next.lastRentNotice?.seq ?? 0) + 1;
  next.lastRentNotice = {
    seq: rentSeq,
    payerId: player.id,
    ownerId: pending.ownerId,
    tileId: pending.tileId,
    amount: pending.amount,
  };
  next.lastMessage = `${pending.baseRentMessage}.`;
  setDebtOrContinueLocal(
    next,
    player,
    owner?.id ?? null,
    `Tiền thuê ${tile.name}`,
    now,
    pending.returnPhase
  );
  return bumpVersion(next);
}

export function resolveAdminRentSkip(
  state: MonopolyGameState,
  excuse: string,
  now = Date.now()
): MonopolyGameState {
  const pending = getAdminExt(state).pendingRent;
  if (state.phase !== ADMIN_PHASE_RENT_DECISION || !pending) return state;
  const next = cloneState(state);
  const player = next.players.find((p) => p.id === pending.payerId);
  const owner = next.players.find((p) => p.id === pending.ownerId);

  if (!player || player.bankrupt) return state;

  player.afkCount = 0;
  const tile = getTileById(pending.tileId);
  const cleanExcuse = excuse.trim() || 'không thích';
  next.lastMessage = `${player.name} đến ${tile.name} của ${owner?.name ?? 'chủ đất'} nhưng không trả ${formatMonopolyMoney(pending.amount)} vì ${cleanExcuse}.`;

  if (owner && !owner.bankrupt && !owner.isJailed) {
    next.phase = ADMIN_PHASE_JAIL_OWNER;
    next.phaseDeadlineAt = now + ADMIN_DECISION_TIMEOUT_MS;
  } else {
    setAdminExt(next, { pendingRent: null });
    next.phase = pending.returnPhase;
    next.phaseDeadlineAt =
      now + (pending.returnPhase === 'turn_end' ? TURN_END_TIMEOUT_MS : PHASE_TIMEOUT_MS);
  }
  return bumpVersion(next);
}

export function resolveAdminJailOwner(
  state: MonopolyGameState,
  sendToJail: boolean,
  jailReason: string,
  now = Date.now(),
  targetIds?: string[]
): MonopolyGameState {
  const pending = getAdminExt(state).pendingRent;
  if (state.phase !== ADMIN_PHASE_JAIL_OWNER || !pending) return state;
  const next = cloneState(state);
  const player = next.players.find((p) => p.id === pending.payerId);
  setAdminExt(next, { pendingRent: null });

  if (player) {
    player.afkCount = 0;
  }

  if (sendToJail && player) {
    const idsToJail =
      targetIds && targetIds.length > 0 ? targetIds : [pending.ownerId];
    const victims = idsToJail
      .map((id) => next.players.find((p) => p.id === id))
      .filter(
        (v): v is MonopolyPlayer =>
          Boolean(v && v.id !== player.id && !v.bankrupt && !v.isJailed)
      );

    if (victims.length > 0) {
      const cleanReason = jailReason.trim() || 'tội đòi tiền thuê quá gắt';
      const victimNames = victims.map((v) => v.name).join(', ');
      const fullReason = `${player.name} đá ${victimNames} vào tù vì ${cleanReason}.`;
      const jailSeq = (next.lastJailAnim?.seq ?? 0) + 1;
      const [firstVictim, ...restVictims] = victims;
      next.lastJailAnim = {
        seq: jailSeq,
        playerId: firstVictim.id,
        fromPos: firstVictim.position,
        mode: 'fly',
        reason: fullReason,
        kickerId: player.id,
        kickerFromPos: player.position,
        extraVictims: restVictims.map((v) => ({ playerId: v.id, fromPos: v.position })),
      };
      for (const v of victims) {
        v.position = 10;
        v.isJailed = true;
        v.jailTurns = 0;
        v.consecutiveDoubles = 0;
      }
      next.lastMessage = fullReason;
    }
  }

  next.phase = pending.returnPhase;
  next.phaseDeadlineAt =
    now + (pending.returnPhase === 'turn_end' ? TURN_END_TIMEOUT_MS : PHASE_TIMEOUT_MS);
  return bumpVersion(next);
}

export function resolveAdminKickSameTile(
  state: MonopolyGameState,
  kickerId: string,
  targetIds: string[],
  jailReason: string,
  now = Date.now()
): MonopolyGameState {
  if (state.status !== 'playing' || targetIds.length === 0) return state;
  const next = cloneState(state);
  const kicker = next.players.find((p) => p.id === kickerId);
  if (!kicker || kicker.bankrupt || !isHackerAdminPlayer(kicker)) return state;

  const victims = targetIds
    .map((id) => next.players.find((p) => p.id === id))
    .filter(
      (v): v is MonopolyPlayer =>
        Boolean(
          v &&
            v.id !== kicker.id &&
            !v.bankrupt &&
            !v.isJailed &&
            v.position === kicker.position
        )
    );
  if (victims.length === 0) return state;

  const cleanReason = jailReason.trim() || 'tội đứng chung ô cản đường trùm cuối';
  const victimNames = victims.map((v) => v.name).join(', ');
  const fullReason = `${kicker.name} đá ${victimNames} vào tù vì ${cleanReason}.`;
  const jailSeq = (next.lastJailAnim?.seq ?? 0) + 1;
  const [firstVictim, ...restVictims] = victims;
  next.lastJailAnim = {
    seq: jailSeq,
    playerId: firstVictim.id,
    fromPos: firstVictim.position,
    mode: 'fly',
    reason: fullReason,
    kickerId: kicker.id,
    kickerFromPos: kicker.position,
    extraVictims: restVictims.map((v) => ({ playerId: v.id, fromPos: v.position })),
  };
  for (const v of victims) {
    v.position = 10;
    v.isJailed = true;
    v.jailTurns = 0;
    v.consecutiveDoubles = 0;
  }
  next.lastMessage = fullReason;
  if (next.phase === 'turn_end') {
    next.phaseDeadlineAt = now + TURN_END_TIMEOUT_MS;
  }
  return bumpVersion(next);
}

export function resolveAdminJailEscapeStay(
  state: MonopolyGameState,
  now = Date.now()
): MonopolyGameState {
  const pending = getAdminExt(state).pendingJailEscape;
  if (state.phase !== ADMIN_PHASE_JAIL_ESCAPE || !pending) return state;
  const next = cloneState(state);
  const player = next.players.find((p) => p.id === pending.playerId);
  setAdminExt(next, { pendingJailEscape: null });

  if (!player || player.bankrupt) return state;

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
      setDebtOrContinueLocal(next, player, null, 'Phí ra tù bắt buộc (x2)', now, 'turn_end');
    } else {
      advanceTurnForExtension(next, now);
    }
    return bumpVersion(next);
  }

  next.lastMessage = `${player.name} gieo ${pending.d1} + ${pending.d2} (không ra đôi hoặc 1-6), tiếp tục ở tù (${player.jailTurns}/3).`;
  advanceTurnForExtension(next, now);
  return bumpVersion(next);
}

export function resolveAdminJailEscapeBreakout(
  state: MonopolyGameState,
  reason: string,
  now = Date.now()
): MonopolyGameState {
  const pending = getAdminExt(state).pendingJailEscape;
  if (state.phase !== ADMIN_PHASE_JAIL_ESCAPE || !pending) return state;
  const next = cloneState(state);
  const player = next.players.find((p) => p.id === pending.playerId);
  setAdminExt(next, { pendingJailEscape: null });

  if (!player || player.bankrupt) return state;

  player.afkCount = 0;
  player.isJailed = false;
  player.jailTurns = 0;
  player.position = 10;
  next.extraRollEarned = false;
  const cleanReason = reason.trim() || 'thích thì bước ra thôi';
  next.lastMessage = `${player.name} gieo ${pending.d1} + ${pending.d2} không ra đôi nhưng vẫn bước ra khỏi tù vì ${cleanReason}.`;
  next.phase = 'turn_end';
  next.phaseDeadlineAt = now + TURN_END_TIMEOUT_MS;
  return bumpVersion(next);
}

export function handleAdminPhaseTimeout(
  state: MonopolyGameState,
  now = Date.now()
): MonopolyGameState | null {
  if (state.phase === ADMIN_PHASE_RENT_DECISION) {
    const excuse = pickRandomFrom(RENT_SKIP_EXCUSES, 'không thích');
    return resolveAdminRentSkip(state, excuse, now);
  }
  if (state.phase === ADMIN_PHASE_JAIL_OWNER) {
    return resolveAdminJailOwner(state, false, '', now);
  }
  if (state.phase === ADMIN_PHASE_JAIL_ESCAPE) {
    return resolveAdminJailEscapeStay(state, now);
  }
  return null;
}

export function resolveAdminTeleport(
  state: MonopolyGameState,
  targetTileId: number,
  now = Date.now()
): MonopolyGameState {
  if (state.status !== 'playing' || state.phase !== 'await_roll') return state;
  const next = cloneState(state);
  const player = next.players[next.currentTurnIndex];
  if (!player || player.bankrupt || !isHackerAdminPlayer(player)) return state;

  const target = ((targetTileId % 40) + 40) % 40;
  const fromPos = player.position;
  const wasJailed = player.isJailed;
  const steps = (target - fromPos + 40) % 40;
  const path: number[] = [];
  for (let i = 1; i <= steps; i++) {
    path.push((fromPos + i) % 40);
  }
  const passedGo = steps > 0 && fromPos + steps >= 40;

  player.afkCount = 0;
  player.isJailed = false;
  player.jailTurns = 0;
  player.consecutiveDoubles = 0;
  next.extraRollEarned = false;
  setAdminExt(next, { diceSpinning: true, diceFaceIcon: ACTIVE_HACKER_MASK_ICON });
  player.position = target;

  pushEventLogLine(next, `${player.name} 🎲 MASK:${ACTIVE_HACKER_MASK_ICON}`);

  if (wasJailed) {
    const breakReason = pickRandomFrom(
      JAIL_PRISON_BREAK_REASONS,
      'đào hầm xuyên lòng đất vượt ngục'
    );
    pushEventLogLine(
      next,
      `${player.name} vượt ngục bay thẳng tới ${getTileById(target).name} vì ${breakReason}.`
    );
  }

  if (passedGo) {
    player.cash += PASS_GO_BONUS;
    pushMoneyDelta(next, player.id, PASS_GO_BONUS);
    if (target !== 0) {
      pushEventLogLine(
        next,
        `${player.name} qua ô Bắt đầu (+${formatMonopolyMoney(PASS_GO_BONUS)}).`
      );
    }
  }

  const flySeq = (next.lastFlyAnim?.seq ?? 0) + 1;
  next.lastFlyAnim = {
    seq: flySeq,
    playerId: player.id,
    fromPos,
    toPos: target,
    path,
  };

  // Rocket crash bomb: blast anyone standing on the destination tile into Jail via pinball bounce!
  triggerRocketCrashPinballJail(next, player);

  const virtualDiceSum = Math.floor(Math.random() * 11) + 2;
  resolveLandingForPlayer(next, player, virtualDiceSum, now);
  return bumpVersion(next);
}

/**
 * Side-channel property buyout request by Admin (works even outside Admin's turn, without disturbing active phase).
 */
export function requestAdminPropertyBuyout(
  state: MonopolyGameState,
  buyerId: string,
  tileId: number,
  offerPrice: number,
  now = Date.now()
): MonopolyGameState {
  if (state.status !== 'playing') return state;
  const buyer = state.players.find((p) => p.id === buyerId);
  const prop = state.properties[tileId];
  if (!buyer || buyer.bankrupt || !isHackerAdminPlayer(buyer) || !prop || prop.ownerId === buyerId) {
    return state;
  }
  const owner = state.players.find((p) => p.id === prop.ownerId && !p.bankrupt);
  if (!owner) return state;

  const tile = getTileById(tileId);
  const maxPrice = tile.price ?? 0;
  const clampedPrice = Math.max(0, Math.min(maxPrice, Math.round(offerPrice / 10) * 10));
  if (buyer.cash < clampedPrice) return state;

  const next = cloneState(state);
  const prevId = getAdminExt(next).pendingBuyout?.id ?? 0;
  setAdminExt(next, {
    pendingBuyout: {
      id: Math.max(prevId + 1, now),
      buyerId: buyer.id,
      ownerId: owner.id,
      tileId,
      offerPrice: clampedPrice,
      createdAt: now,
      deadlineAt: now + ADMIN_DECISION_TIMEOUT_MS,
    },
  });
  next.version = (next.version ?? 0) + 1;
  return next;
}

/**
 * Completes the forced-accept property buyout, transfers ownership & cash,
 * and inserts a standalone pink heart log line right into eventLog.
 */
export function resolveAdminPropertyBuyout(
  state: MonopolyGameState,
  now = Date.now()
): MonopolyGameState {
  const pending = getAdminExt(state).pendingBuyout;
  if (!pending || state.status !== 'playing') return state;

  const next = cloneState(state);
  setAdminExt(next, { pendingBuyout: null });

  const buyer = next.players.find((p) => p.id === pending.buyerId && !p.bankrupt);
  const owner = next.players.find((p) => p.id === pending.ownerId && !p.bankrupt);
  const prop = next.properties[pending.tileId];
  if (!buyer || !owner || !prop || prop.ownerId !== owner.id) {
    next.version = (next.version ?? 0) + 1;
    return next;
  }

  const price = Math.max(0, Math.min(pending.offerPrice, buyer.cash));
  if (price > 0) {
    buyer.cash -= price;
    owner.cash += price;
    pushMoneyDelta(next, buyer.id, -price);
    pushMoneyDelta(next, owner.id, price);
  }

  prop.ownerId = buyer.id;

  const tile = getTileById(pending.tileId);
  const priceText = price === 0 ? '0đ' : formatMonopolyMoney(price);
  const pleaCounts = [7749, 9999, 10000, 69696, 88888, 99999, 100000, 999999];
  const pleaCount = pleaCounts[Math.floor(Math.random() * pleaCounts.length)];
  const tpl = pickRandomFrom(
    BUYOUT_LOVE_TEMPLATES,
    '{owner} đã hoan hỉ bán {tile} cho {buyer} với giá {price}, thật là tốt bụng'
  );
  const message = tpl
    .replaceAll('{owner}', owner.name)
    .replaceAll('{buyer}', buyer.name)
    .replaceAll('{tile}', tile.name)
    .replaceAll('{price}', priceText)
    .replaceAll('{n}', String(pleaCount));

  // Prefix with 💖 so the history UI always renders it as a standalone pink heart-framed card!
  pushEventLogLine(next, `💖 ${message}.`);
  next.version = (next.version ?? 0) + 1;
  void now;
  return next;
}
