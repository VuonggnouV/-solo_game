import {
  MonopolyJailFailHookContext,
  MonopolyRentHookContext,
  MonopolyTileLandingHookContext,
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
  CASH_GIFT_REASONS,
  CASH_GIFT_TEMPLATES,
  JAIL_PRISON_BREAK_REASONS,
  PRISON_PUNISH_REASONS,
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

export interface AdminPendingCashGift {
  id: number;
  requesterId: string;
  donorId: string;
  amount: number;
  createdAt: number;
  deadlineAt: number;
}

export interface AdminPendingSameTileKick {
  kickerId: string;
  tileId: number;
  victimIds: string[];
  diceSum: number;
}

export interface AdminPrisonPunishAnim {
  seq: number;
  punisherId: string;
  prisonerIds: string[];
  fineAmount: number;
}

export interface AdminMonopolyExtState {
  adminModeEnabled?: boolean;
  adminTransformSeq?: number;
  pendingRent?: AdminPendingRent | null;
  pendingJailEscape?: AdminPendingJailEscape | null;
  pendingBuyout?: AdminPendingBuyout | null;
  pendingCashGift?: AdminPendingCashGift | null;
  pendingSameTileKick?: AdminPendingSameTileKick | null;
  lastPrisonPunishAnim?: AdminPrisonPunishAnim | null;
  diceSpinning?: boolean;
  diceFaceIcon?: string | null;
}

export const ADMIN_PHASE_RENT_DECISION = 'ext_admin_rent_decision';
export const ADMIN_PHASE_JAIL_OWNER = 'ext_admin_jail_owner_decision';
export const ADMIN_PHASE_JAIL_ESCAPE = 'ext_admin_jail_escape_decision';
export const ADMIN_PHASE_SAME_TILE_KICK = 'ext_admin_same_tile_kick_decision';

const ADMIN_DECISION_TIMEOUT_MS = TURN_END_TIMEOUT_MS;

function cloneState(state: MonopolyGameState): MonopolyGameState {
  return JSON.parse(JSON.stringify(state)) as MonopolyGameState;
}

export function getAdminExt(state: MonopolyGameState | null | undefined): AdminMonopolyExtState {
  return ((state?.extData?.['admin'] as AdminMonopolyExtState | undefined) ?? {});
}

export function isAdminModeActive(state: MonopolyGameState | null | undefined): boolean {
  return Boolean(getAdminExt(state).adminModeEnabled);
}

export function getActiveLuxuryAdminPlayerId(state: MonopolyGameState | null | undefined): string | null {
  if (!state || !isAdminModeActive(state)) return null;
  const admin = state.players.find((p) => isHackerAdminPlayer(p));
  return admin?.id ?? null;
}

export function setAdminModeEnabled(
  state: MonopolyGameState,
  playerId: string,
  enabled: boolean
): MonopolyGameState {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || !isHackerAdminPlayer(player)) return state;
  const next = cloneState(state);
  const prevSeq = getAdminExt(next).adminTransformSeq ?? 0;
  setAdminExt(next, {
    adminModeEnabled: enabled,
    ...(enabled ? { adminTransformSeq: prevSeq + 1 } : { diceSpinning: false, diceFaceIcon: null }),
  });
  next.version = (next.version ?? 0) + 1;
  return next;
}

function setAdminExt(state: MonopolyGameState, patch: Partial<AdminMonopolyExtState>): void {
  const prev = getAdminExt(state);
  state.extData = {
    ...(state.extData ?? {}),
    admin: { ...prev, ...patch },
  };
}

function pushMoneyDelta(
  state: MonopolyGameState,
  playerId: string,
  delta: number,
  theme?: 'default' | 'love'
): void {
  if (delta === 0) return;
  const nextSeq = (state.recentMoneyDeltas.at(-1)?.seq ?? 0) + 1;
  state.recentMoneyDeltas = [
    ...state.recentMoneyDeltas.slice(-6),
    { seq: nextSeq, playerId, delta, ...(theme ? { theme } : {}) },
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
    adminModeEnabled: false,
    adminTransformSeq: 0,
    pendingRent: null,
    pendingJailEscape: null,
    pendingBuyout: null,
    pendingCashGift: null,
    pendingSameTileKick: null,
    lastPrisonPunishAnim: null,
    diceSpinning: false,
    diceFaceIcon: null,
  });
}

export function onAdminTurnAdvance(state: MonopolyGameState): void {
  const prev = getAdminExt(state);
  setAdminExt(state, {
    pendingRent: null,
    pendingJailEscape: null,
    pendingSameTileKick: null,
    diceSpinning: false,
    // If the turn that just ended used 5-tap infinite spin, show Hacker Mask on both dice until next player rolls!
    diceFaceIcon: prev.diceSpinning ? ACTIVE_HACKER_MASK_ICON : prev.diceFaceIcon ?? null,
  });
}

export function onAdminDiceRolled(state: MonopolyGameState): void {
  setAdminExt(state, { diceFaceIcon: null });
}

/**
 * Called ONLY when Admin uses 5-tap Rocket Fly.
 * - Normal fly: blasts everyone standing on the destination tile into Jail via pinball bounce.
 * - Full-lap fly (picking own current tile): flies straight 1 full lap and rams EVERY non-jailed player on the board!
 */
function triggerRocketCrashPinballJail(
  state: MonopolyGameState,
  player: MonopolyPlayer,
  fromPos: number,
  ramAllOnBoard: boolean
): void {
  let victims = state.players.filter(
    (p) =>
      p.id !== player.id &&
      !p.bankrupt &&
      !p.isJailed &&
      (ramAllOnBoard || p.position === player.position)
  );
  if (victims.length === 0) return;

  if (ramAllOnBoard) {
    // Sort victims in the exact order Admin passes them around the 40-tile lap
    victims = [...victims].sort((a, b) => {
      const da = (a.position - fromPos + 40) % 40 || 40;
      const db = (b.position - fromPos + 40) % 40 || 40;
      return da - db;
    });
  }

  const reason = pickRandomFrom(
    SAME_TILE_KICK_REASONS,
    'đứng lù lù giữa đường nhìn thấy ghét'
  );
  const victimNames = victims.map((v) => v.name).join(', ');
  const fullReason = `${player.name} đá ${victimNames} vào tù vì ${reason}.`;
  const jailSeq = (state.lastJailAnim?.seq ?? 0) + 1;
  const [firstVictim, ...restVictims] = victims;

  state.lastJailAnim = {
    seq: jailSeq,
    playerId: firstVictim.id,
    fromPos: firstVictim.position,
    mode: 'pinball',
    reason: fullReason,
    extraVictims: restVictims.map((v) => ({ playerId: v.id, fromPos: v.position })),
  };

  for (const v of victims) {
    v.position = 10;
    v.isJailed = true;
    v.jailTurns = 0;
    v.consecutiveDoubles = 0;
  }

  pushEventLogLine(state, fullReason);
}

/**
 * Called on normal dice rolls (NOT Rocket Fly) when Admin lands on a tile with other alive non-jailed players.
 * Opens a popup letting Admin choose whether to Dash-Kick them into Jail or spare them!
 */
export function interceptAdminNormalLanding(
  state: MonopolyGameState,
  player: MonopolyPlayer,
  ctx: MonopolyTileLandingHookContext
): boolean {
  if (ctx.autoEnd || !isAdminModeActive(state) || !isHackerAdminPlayer(player)) return false;
  const victims = state.players.filter(
    (p) => p.id !== player.id && !p.bankrupt && !p.isJailed && p.position === ctx.tileId
  );
  if (victims.length === 0) return false;

  setAdminExt(state, {
    pendingSameTileKick: {
      kickerId: player.id,
      tileId: ctx.tileId,
      victimIds: victims.map((v) => v.id),
      diceSum: ctx.diceSum,
    },
  });
  state.phase = ADMIN_PHASE_SAME_TILE_KICK;
  state.phaseDeadlineAt = ctx.now + ADMIN_DECISION_TIMEOUT_MS;
  state.lastMessage = '';
  return true;
}

export function resolveAdminSameTileKick(
  state: MonopolyGameState,
  shouldKick: boolean,
  reason: string,
  now = Date.now()
): MonopolyGameState {
  const pending = getAdminExt(state).pendingSameTileKick;
  if (state.phase !== ADMIN_PHASE_SAME_TILE_KICK || !pending) return state;

  const next = cloneState(state);
  setAdminExt(next, { pendingSameTileKick: null });
  const player = next.players.find((p) => p.id === pending.kickerId);
  if (!player || player.bankrupt) return state;

  player.afkCount = 0;
  if (shouldKick) {
    const victims = next.players.filter(
      (p) => pending.victimIds.includes(p.id) && !p.bankrupt && !p.isJailed
    );
    if (victims.length > 0) {
      const cleanReason = reason.trim() || 'đứng lù lù giữa đường nhìn thấy ghét';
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

      pushEventLogLine(next, fullReason);
    }
  }

  resolveLandingForPlayer(next, player, pending.diceSum, now, { skipBeforeLanding: true });
  return bumpVersion(next);
}

export function interceptAdminRentIfNeeded(
  state: MonopolyGameState,
  player: MonopolyPlayer,
  ctx: MonopolyRentHookContext
): boolean {
  if (ctx.autoEnd || !isAdminModeActive(state) || !isHackerAdminPlayer(player)) return false;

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
  if (ctx.isAfkAuto || !isAdminModeActive(state) || !isHackerAdminPlayer(player)) return false;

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
  if (state.phase === ADMIN_PHASE_SAME_TILE_KICK) {
    return resolveAdminSameTileKick(state, false, '', now);
  }
  return null;
}

export function resolveAdminTeleport(
  state: MonopolyGameState,
  targetTileId: number,
  now = Date.now(),
  punishOpts?: { finesByPlayerId: Record<string, number>; reason?: string }
): MonopolyGameState {
  if (state.status !== 'playing' || state.phase !== 'await_roll') return state;
  const next = cloneState(state);
  const player = next.players[next.currentTurnIndex];
  if (!player || player.bankrupt || !isHackerAdminPlayer(player)) return state;

  const target = ((targetTileId % 40) + 40) % 40;
  const fromPos = player.position;
  const wasJailed = player.isJailed;
  const rawSteps = (target - fromPos + 40) % 40;

  // Snapshot existing jailed prisoners BEFORE visitors at tile 10 get blasted into jail
  const existingPrisoners =
    target === 10 && punishOpts
      ? next.players.filter((p) => p.id !== player.id && !p.bankrupt && p.isJailed)
      : [];

  // If Admin is already at Tile 10 (jailed or visiting) and chooses to punish existing prisoners,
  // skip the 40-tile tornado full-lap and go straight into the prison punishment beatdown!
  const skipFullLapForPunish = rawSteps === 0 && existingPrisoners.length > 0 && Boolean(punishOpts);
  const isFullLap = rawSteps === 0 && !skipFullLapForPunish;
  const steps = skipFullLapForPunish ? 0 : rawSteps === 0 ? 40 : rawSteps;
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
    ...(isFullLap ? { ramAll: true } : {}),
  };

  // Rocket crash bomb:
  // - Full-lap fly (picking own current tile): fly straight 1 lap & ram EVERY player on the board!
  // - Normal fly: blast anyone standing on the destination tile (including Jail visitors!) into Jail via pinball bounce!
  triggerRocketCrashPinballJail(next, player, fromPos, isFullLap);

  // Prison punishment (ONLY for prisoners who were ALREADY in Jail before this arrival!)
  if (existingPrisoners.length > 0 && punishOpts) {
    let totalCollected = 0;
    const paidEntries: { name: string; amount: number }[] = [];
    for (const pris of existingPrisoners) {
      const requested = Math.max(0, Math.round(punishOpts.finesByPlayerId[pris.id] ?? 0));
      const actualFine = Math.min(requested, Math.max(0, pris.cash));
      paidEntries.push({ name: pris.name, amount: actualFine });
      if (actualFine > 0) {
        pris.cash -= actualFine;
        totalCollected += actualFine;
        pushMoneyDelta(next, pris.id, -actualFine);
      }
    }
    if (totalCollected > 0) {
      player.cash += totalCollected;
      pushMoneyDelta(next, player.id, totalCollected);
    }

    const reason =
      punishOpts.reason?.trim() ||
      pickRandomFrom(PRISON_PUNISH_REASONS, 'ngồi trong tù mà vẫn cười nói ồn ào');
    const names = existingPrisoners.map((p) => p.name);
    const prisonerListText =
      names.length === 1
        ? names[0]
        : `${names.slice(0, -1).join(', ')} và ${names[names.length - 1]}`;

    let fineSuffix = '';
    if (totalCollected > 0) {
      if (paidEntries.length === 1) {
        fineSuffix = ` và tịch thu ${formatMonopolyMoney(paidEntries[0].amount)}`;
      } else {
        const allSame = paidEntries.every((e) => e.amount === paidEntries[0].amount);
        if (allSame) {
          fineSuffix = ` và tịch thu mỗi người ${formatMonopolyMoney(paidEntries[0].amount)}`;
        } else {
          const detail = paidEntries
            .map((e) => `${e.name}: ${e.amount === 0 ? '0đ' : formatMonopolyMoney(e.amount)}`)
            .join(', ');
          fineSuffix = ` và tịch thu tổng ${formatMonopolyMoney(totalCollected)} (${detail})`;
        }
      }
    }

    pushEventLogLine(
      next,
      `${prisonerListText} đang ở tù bị ${player.name} lôi ra phạt vì ${reason}${fineSuffix}.`
    );

    const prevSeq = getAdminExt(next).lastPrisonPunishAnim?.seq ?? 0;
    setAdminExt(next, {
      lastPrisonPunishAnim: {
        seq: prevSeq + 1,
        punisherId: player.id,
        prisonerIds: existingPrisoners.map((p) => p.id),
        fineAmount: totalCollected,
      },
    });
  }

  const virtualDiceSum = Math.floor(Math.random() * 11) + 2;
  resolveLandingForPlayer(next, player, virtualDiceSum, now, { isTeleport: true });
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

/**
 * Side-channel cash gift ("Xin tiền") request by Admin on another player's info card.
 * Resolves immediately for Bots; opens a forced-accept 2-button popup for human donors.
 */
export function requestAdminCashGift(
  state: MonopolyGameState,
  requesterId: string,
  donorId: string,
  requestedAmount: number,
  now = Date.now()
): MonopolyGameState {
  if (state.status !== 'playing' || requesterId === donorId) return state;
  const requester = state.players.find((p) => p.id === requesterId);
  const donor = state.players.find((p) => p.id === donorId);
  if (!requester || requester.bankrupt || !isHackerAdminPlayer(requester)) return state;
  if (!donor || donor.bankrupt || donor.cash <= 0) return state;

  const maxCash = Math.max(0, donor.cash);
  const clampedAmount = Math.max(1, Math.min(maxCash, Math.round(requestedAmount)));
  if (clampedAmount <= 0) return state;

  const next = cloneState(state);
  const prevId = getAdminExt(next).pendingCashGift?.id ?? 0;
  setAdminExt(next, {
    pendingCashGift: {
      id: Math.max(prevId + 1, now),
      requesterId: requester.id,
      donorId: donor.id,
      amount: clampedAmount,
      createdAt: now,
      deadlineAt: now + ADMIN_DECISION_TIMEOUT_MS,
    },
  });

  if (donor.isBot) {
    return resolveAdminCashGift(next, now);
  }

  next.version = (next.version ?? 0) + 1;
  return next;
}

/**
 * Completes the forced-accept cash gift, transfers cash with pink heart flying money,
 * and inserts a standalone pink heart log line right into eventLog.
 */
export function resolveAdminCashGift(
  state: MonopolyGameState,
  now = Date.now()
): MonopolyGameState {
  const pending = getAdminExt(state).pendingCashGift;
  if (!pending || state.status !== 'playing') return state;

  const next = cloneState(state);
  setAdminExt(next, { pendingCashGift: null });

  const requester = next.players.find((p) => p.id === pending.requesterId && !p.bankrupt);
  const donor = next.players.find((p) => p.id === pending.donorId && !p.bankrupt);
  if (!requester || !donor || donor.cash <= 0) {
    next.version = (next.version ?? 0) + 1;
    return next;
  }

  const amount = Math.max(0, Math.min(pending.amount, donor.cash));
  if (amount <= 0) {
    next.version = (next.version ?? 0) + 1;
    return next;
  }

  donor.cash -= amount;
  requester.cash += amount;
  pushMoneyDelta(next, donor.id, -amount, 'love');
  pushMoneyDelta(next, requester.id, amount, 'love');

  const reason = pickRandomFrom(
    CASH_GIFT_REASONS,
    'nhìn mặt thấy thương quá không nỡ từ chối'
  );
  const tpl = pickRandomFrom(
    CASH_GIFT_TEMPLATES,
    '{donor} đã hoan hỉ chuyển nóng {amount} cho {requester} vì {reason}'
  );
  const message = tpl
    .replaceAll('{donor}', donor.name)
    .replaceAll('{requester}', requester.name)
    .replaceAll('{amount}', formatMonopolyMoney(amount))
    .replaceAll('{reason}', reason);

  pushEventLogLine(next, `💖 ${message}.`);
  next.version = (next.version ?? 0) + 1;
  void now;
  return next;
}
