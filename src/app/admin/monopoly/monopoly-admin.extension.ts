import { signal } from '@angular/core';
import {
  MonopolyRoomBridge,
  MonopolyRoomExtension,
  registerMonopolyEngineHooks,
} from '../../core/extensions/monopoly.extension';
import { resolveDiceRoll } from '../../games/monopoly/monopoly.engine';
import { MonopolyGameState } from '../../games/monopoly/monopoly.models';
import { isHackerAdminPlayer } from '../core/admin-auth.config';
import { ACTIVE_HACKER_MASK_ICON } from './monopoly-admin.config';
import {
  getActiveLuxuryAdminPlayerId,
  getAdminExt,
  handleAdminPhaseTimeout,
  interceptAdminJailRollFail,
  interceptAdminNormalLanding,
  interceptAdminRentIfNeeded,
  isAdminModeActive,
  onAdminDiceRolled,
  onAdminMatchStart,
  onAdminTurnAdvance,
  resolveAdminCashGift,
  resolveAdminPropertyBuyout,
  resolveAdminTeleport,
  setAdminModeEnabled,
} from './monopoly-admin.engine';
import { MonopolyAdminModalsComponent } from './monopoly-admin-modals.component';

export class MonopolyAdminExtension implements MonopolyRoomExtension {
  readonly overlayComponent = MonopolyAdminModalsComponent;

  private readonly pickTileMode = signal<boolean>(false);
  private readonly pendingTeleportSpin = signal<boolean>(false);
  private readonly buyoutDraftTileId = signal<number | null>(null);
  private readonly cashGiftDraftTargetId = signal<string | null>(null);
  private readonly prisonPunishDraftOpen = signal<boolean>(false);
  private spinInterval: ReturnType<typeof setInterval> | null = null;
  private botBuyoutTimer: ReturnType<typeof setTimeout> | null = null;
  private handledBuyoutId = -1;
  private handledCashGiftId = -1;

  constructor() {
    registerMonopolyEngineHooks({
      onMatchStart: (state) => onAdminMatchStart(state),
      onTurnAdvance: (state) => onAdminTurnAdvance(state),
      onDiceRolled: (state) => onAdminDiceRolled(state),
      beforeTileLanding: (state, player, ctx) => interceptAdminNormalLanding(state, player, ctx),
      beforeRentCharge: (state, player, ctx) => interceptAdminRentIfNeeded(state, player, ctx),
      beforeJailRollFail: (state, player, ctx) => interceptAdminJailRollFail(state, player, ctx),
      onPhaseTimeout: (state, now) => handleAdminPhaseTimeout(state, now),
    });
  }

  isPickTileMode(): boolean {
    return this.pickTileMode();
  }

  isForceDiceSpinning(state: MonopolyGameState | null): boolean {
    return (
      this.pickTileMode() ||
      this.pendingTeleportSpin() ||
      Boolean(getAdminExt(state).diceSpinning)
    );
  }

  getDiceOverrideIcon(state: MonopolyGameState | null): string | null {
    const ext = getAdminExt(state);
    if (this.pickTileMode() || this.pendingTeleportSpin() || ext.diceSpinning) {
      return ext.diceFaceIcon ?? ACTIVE_HACKER_MASK_ICON;
    }
    return ext.diceFaceIcon ?? null;
  }

  canRequestPropertyBuyout(state: MonopolyGameState | null, bridge: MonopolyRoomBridge): boolean {
    return isAdminModeActive(state) && isHackerAdminPlayer(bridge.getIdentity());
  }

  openPropertyBuyout(tileId: number, state: MonopolyGameState, bridge: MonopolyRoomBridge): void {
    if (!isAdminModeActive(state) || !isHackerAdminPlayer(bridge.getIdentity()) || state.status !== 'playing') return;
    const prop = state.properties[tileId];
    if (!prop || prop.ownerId === bridge.getMyPlayerId()) return;
    bridge.playClick();
    this.buyoutDraftTileId.set(tileId);
  }

  canRequestCashGift(state: MonopolyGameState | null, bridge: MonopolyRoomBridge): boolean {
    return isAdminModeActive(state) && isHackerAdminPlayer(bridge.getIdentity());
  }

  openCashGift(targetPlayerId: string, state: MonopolyGameState, bridge: MonopolyRoomBridge): void {
    if (!isAdminModeActive(state) || !isHackerAdminPlayer(bridge.getIdentity()) || state.status !== 'playing') return;
    if (targetPlayerId === bridge.getMyPlayerId()) return;
    const target = state.players.find((p) => p.id === targetPlayerId);
    if (!target || target.bankrupt || target.cash <= 0) return;
    bridge.playClick();
    this.cashGiftDraftTargetId.set(targetPlayerId);
  }

  canTogglePrivilegeMode(bridge: MonopolyRoomBridge): boolean {
    return isHackerAdminPlayer(bridge.getIdentity());
  }

  setPrivilegeMode(enabled: boolean, state: MonopolyGameState, bridge: MonopolyRoomBridge): void {
    if (!isHackerAdminPlayer(bridge.getIdentity()) || state.status !== 'playing') return;
    bridge.playClick();
    if (!enabled && this.pickTileMode()) {
      this.pickTileMode.set(false);
      bridge.setRollLocked(false);
      this.stopSpinInterval();
    }
    void bridge.commitState(
      setAdminModeEnabled(state, bridge.getMyPlayerId(), enabled),
      { background: true, optimistic: true }
    );
  }

  getLuxuryStyledPlayerId(state: MonopolyGameState | null): string | null {
    return getActiveLuxuryAdminPlayerId(state);
  }

  getLuxuryTransformSeq(state: MonopolyGameState | null): number {
    return getAdminExt(state).adminTransformSeq ?? 0;
  }

  getPrisonPunishAnim(state: MonopolyGameState | null) {
    return getAdminExt(state).lastPrisonPunishAnim ?? null;
  }

  onStateUpdated(state: MonopolyGameState, bridge: MonopolyRoomBridge): void {
    const ext = getAdminExt(state);
    if (ext.diceSpinning || state.phase !== 'await_roll') {
      this.pendingTeleportSpin.set(false);
    }
    if (state.status === 'playing' && ext.diceSpinning) {
      this.ensureSpinInterval(bridge);
    } else if (!this.pickTileMode() && !this.pendingTeleportSpin()) {
      this.stopSpinInterval();
    }

    if (
      this.pickTileMode() &&
      (state.status !== 'playing' || state.phase !== 'await_roll' || !bridge.isMyTurn())
    ) {
      this.pickTileMode.set(false);
      this.prisonPunishDraftOpen.set(false);
      bridge.setRollLocked(false);
    }

    // If Admin requested buyout on a Bot's property, Bot automatically "hoan hỉ đồng ý" after 750ms!
    const pendingBuyout = ext.pendingBuyout;
    if (
      state.status === 'playing' &&
      pendingBuyout &&
      pendingBuyout.id !== this.handledBuyoutId &&
      pendingBuyout.buyerId === bridge.getMyPlayerId()
    ) {
      const owner = state.players.find((p) => p.id === pendingBuyout.ownerId);
      if (owner?.isBot) {
        this.handledBuyoutId = pendingBuyout.id;
        if (this.botBuyoutTimer) clearTimeout(this.botBuyoutTimer);
        const targetId = pendingBuyout.id;
        this.botBuyoutTimer = setTimeout(() => {
          this.botBuyoutTimer = null;
          const latest = bridge.getGameState();
          if (latest && getAdminExt(latest).pendingBuyout?.id === targetId) {
            void bridge.commitState(resolveAdminPropertyBuyout(latest), { background: true });
          }
        }, 750);
      }
    }
  }

  onDiceLock(tapCount: number, state: MonopolyGameState, bridge: MonopolyRoomBridge): boolean {
    if (
      !isAdminModeActive(state) ||
      !isHackerAdminPlayer(bridge.getIdentity()) ||
      tapCount !== 5 ||
      state.phase !== 'await_roll'
    ) {
      return false;
    }

    bridge.setRollLocked(true);
    bridge.clearLocalDiceTumble();
    this.ensureSpinInterval(bridge);
    this.pickTileMode.set(true);
    bridge.clearInspectedTile();
    bridge.broadcastDiceRolling('rolling');
    return true;
  }

  onTileClick(tileId: number, state: MonopolyGameState, bridge: MonopolyRoomBridge): boolean {
    if (
      !this.pickTileMode() ||
      !isHackerAdminPlayer(bridge.getIdentity()) ||
      state.status !== 'playing' ||
      state.phase !== 'await_roll' ||
      !bridge.isMyTurn() ||
      bridge.isBusy()
    ) {
      return false;
    }

    // If Admin picks Jail (Tile 10) and there are prisoners currently inside Jail -> ask whether to punish them!
    if (tileId === 10) {
      const hasPrisoners = state.players.some(
        (p) => p.id !== bridge.getMyPlayerId() && !p.bankrupt && p.isJailed
      );
      if (hasPrisoners) {
        bridge.clearInspectedTile();
        this.prisonPunishDraftOpen.set(true);
        return true;
      }
    }

    this.executeTeleport(tileId, state, bridge);
    return true;
  }

  private executeTeleport(
    tileId: number,
    state: MonopolyGameState,
    bridge: MonopolyRoomBridge,
    punishOpts?: { finesByPlayerId: Record<string, number>; reason?: string }
  ): void {
    this.pickTileMode.set(false);
    this.prisonPunishDraftOpen.set(false);
    this.pendingTeleportSpin.set(true);
    bridge.setRollLocked(false);
    bridge.clearInspectedTile();
    const nextState = resolveAdminTeleport(state, tileId, Date.now(), punishOpts);
    void bridge.commitState(nextState).finally(() => {
      this.pendingTeleportSpin.set(false);
    });
  }

  onTick(now: number, state: MonopolyGameState, bridge: MonopolyRoomBridge): boolean {
    // Auto-accept pending property buyout if human owner hasn't clicked within 15s
    const pendingBuyout = getAdminExt(state).pendingBuyout;
    if (
      state.status === 'playing' &&
      pendingBuyout &&
      now >= pendingBuyout.deadlineAt &&
      pendingBuyout.id !== this.handledBuyoutId &&
      (pendingBuyout.buyerId === bridge.getMyPlayerId() ||
        pendingBuyout.ownerId === bridge.getMyPlayerId())
    ) {
      this.handledBuyoutId = pendingBuyout.id;
      void bridge.commitState(resolveAdminPropertyBuyout(state, now), { background: true });
    }

    // Auto-accept pending cash gift if human donor hasn't clicked within 15s
    const pendingCashGift = getAdminExt(state).pendingCashGift;
    if (
      state.status === 'playing' &&
      pendingCashGift &&
      now >= pendingCashGift.deadlineAt &&
      pendingCashGift.id !== this.handledCashGiftId &&
      (pendingCashGift.requesterId === bridge.getMyPlayerId() ||
        pendingCashGift.donorId === bridge.getMyPlayerId())
    ) {
      this.handledCashGiftId = pendingCashGift.id;
      void bridge.commitState(resolveAdminCashGift(state, now), { background: true });
    }

    if (!this.pickTileMode()) return false;

    if (
      state.status === 'playing' &&
      !bridge.isBusy() &&
      !bridge.isMovingAnim() &&
      state.phase === 'await_roll' &&
      state.phaseDeadlineAt &&
      now >= state.phaseDeadlineAt &&
      !bridge.isTimeoutHandled(state.version)
    ) {
      bridge.markTimeoutHandled(state.version);
      this.pickTileMode.set(false);
      bridge.setRollLocked(false);
      this.stopSpinInterval();
      bridge.setDisplayedDice([6, 6]);
      bridge.triggerDiceLanded();
      void bridge.commitState(resolveDiceRoll(state, 6, 6, now), { background: true });
    }
    return true;
  }

  onRoomDestroy(): void {
    this.pickTileMode.set(false);
    this.pendingTeleportSpin.set(false);
    this.buyoutDraftTileId.set(null);
    this.cashGiftDraftTargetId.set(null);
    this.prisonPunishDraftOpen.set(false);
    this.handledBuyoutId = -1;
    this.handledCashGiftId = -1;
    if (this.botBuyoutTimer) {
      clearTimeout(this.botBuyoutTimer);
      this.botBuyoutTimer = null;
    }
    this.stopSpinInterval();
  }

  getOverlayInputs(bridge: MonopolyRoomBridge): Record<string, unknown> {
    return {
      bridge,
      state: bridge.getGameState(),
      isMovingAnim: bridge.isMovingAnim(),
      busy: bridge.isBusy(),
      phaseCountdownSec: bridge.getPhaseCountdownSec(),
      buyoutDraftTileId: this.buyoutDraftTileId(),
      closeBuyoutDraft: () => this.buyoutDraftTileId.set(null),
      cashGiftDraftTargetId: this.cashGiftDraftTargetId(),
      closeCashGiftDraft: () => this.cashGiftDraftTargetId.set(null),
      prisonPunishDraftOpen: this.prisonPunishDraftOpen(),
      closePrisonPunishDraft: () => this.prisonPunishDraftOpen.set(false),
      confirmPrisonTeleport: (punishOpts?: { finesByPlayerId: Record<string, number>; reason?: string }) => {
        const st = bridge.getGameState();
        if (st) {
          this.executeTeleport(10, st, bridge, punishOpts);
        }
      },
    };
  }

  private ensureSpinInterval(bridge: MonopolyRoomBridge): void {
    if (this.spinInterval) return;
    this.spinInterval = setInterval(() => {
      bridge.setDisplayedDice([
        Math.floor(Math.random() * 6) + 1,
        Math.floor(Math.random() * 6) + 1,
      ]);
    }, 95);
  }

  private stopSpinInterval(): void {
    if (this.spinInterval) {
      clearInterval(this.spinInterval);
      this.spinInterval = null;
    }
  }
}
