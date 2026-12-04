import { MonopolyRentHookContext } from '../../core/extensions/monopoly.extension';
import { getTileById } from '../../games/monopoly/monopoly.data';
import { resolveLandingForPlayer } from '../../games/monopoly/monopoly.engine';
import {
  BUY_DECISION_TIMEOUT_MS,
  DEBT_TIMEOUT_MS,
  MonopolyGameState,
  MonopolyPlayer,
  PASS_GO_BONUS,
  PHASE_TIMEOUT_MS,
  TURN_END_TIMEOUT_MS,
  formatMonopolyMoney,
} from '../../games/monopoly/monopoly.models';
import { isHackerAdminPlayer } from '../core/admin-auth.config';
import {
  RENT_SKIP_EXCUSES,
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

export interface AdminMonopolyExtState {
  pendingRent?: AdminPendingRent | null;
  diceSpinning?: boolean;
}

export const ADMIN_PHASE_RENT_DECISION = 'ext_admin_rent_decision';
export const ADMIN_PHASE_JAIL_OWNER = 'ext_admin_jail_owner_decision';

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

const ADMIN_DECISION_TIMEOUT_MS = TURN_END_TIMEOUT_MS;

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

export function clearAdminTransientState(state: MonopolyGameState): void {
  setAdminExt(state, { pendingRent: null, diceSpinning: false });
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
  now = Date.now()
): MonopolyGameState {
  const pending = getAdminExt(state).pendingRent;
  if (state.phase !== ADMIN_PHASE_JAIL_OWNER || !pending) return state;
  const next = cloneState(state);
  const player = next.players.find((p) => p.id === pending.payerId);
  const owner = next.players.find((p) => p.id === pending.ownerId);
  setAdminExt(next, { pendingRent: null });

  if (player) {
    player.afkCount = 0;
  }

  if (sendToJail && player && owner && !owner.bankrupt && !owner.isJailed) {
    const fromPos = owner.position;
    const cleanReason = jailReason.trim() || 'tội đòi tiền thuê quá gắt';
    const fullReason = `${player.name} đá ${owner.name} vào tù vì ${cleanReason}.`;
    const jailSeq = (next.lastJailAnim?.seq ?? 0) + 1;
    next.lastJailAnim = {
      seq: jailSeq,
      playerId: owner.id,
      fromPos,
      mode: 'fly',
      reason: fullReason,
      kickerId: player.id,
      kickerFromPos: player.position,
    };
    owner.position = 10;
    owner.isJailed = true;
    owner.jailTurns = 0;
    owner.consecutiveDoubles = 0;
    next.lastMessage = fullReason;
  }

  next.phase = pending.returnPhase;
  next.phaseDeadlineAt =
    now + (pending.returnPhase === 'turn_end' ? TURN_END_TIMEOUT_MS : PHASE_TIMEOUT_MS);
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
  setAdminExt(next, { diceSpinning: true });
  player.position = target;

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

  const virtualDiceSum = Math.floor(Math.random() * 11) + 2;
  resolveLandingForPlayer(next, player, virtualDiceSum, now);
  return bumpVersion(next);
}
