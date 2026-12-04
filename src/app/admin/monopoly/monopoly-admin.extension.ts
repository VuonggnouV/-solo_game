import { signal } from '@angular/core';
import {
  MonopolyRoomBridge,
  MonopolyRoomExtension,
  registerMonopolyEngineHooks,
} from '../../core/extensions/monopoly.extension';
import { resolveDiceRoll } from '../../games/monopoly/monopoly.engine';
import { MonopolyGameState } from '../../games/monopoly/monopoly.models';
import { isHackerAdminPlayer } from '../core/admin-auth.config';
import {
  clearAdminTransientState,
  getAdminExt,
  handleAdminPhaseTimeout,
  interceptAdminRentIfNeeded,
  resolveAdminTeleport,
} from './monopoly-admin.engine';
import { MonopolyAdminModalsComponent } from './monopoly-admin-modals.component';

export class MonopolyAdminExtension implements MonopolyRoomExtension {
  readonly overlayComponent = MonopolyAdminModalsComponent;

  private readonly pickTileMode = signal<boolean>(false);
  private spinInterval: ReturnType<typeof setInterval> | null = null;

  constructor() {
    registerMonopolyEngineHooks({
      onMatchStart: (state) => clearAdminTransientState(state),
      onTurnAdvance: (state) => clearAdminTransientState(state),
      beforeRentCharge: (state, player, ctx) => interceptAdminRentIfNeeded(state, player, ctx),
      onPhaseTimeout: (state, now) => handleAdminPhaseTimeout(state, now),
    });
  }

  isPickTileMode(): boolean {
    return this.pickTileMode();
  }

  isForceDiceSpinning(state: MonopolyGameState | null): boolean {
    return this.pickTileMode() || Boolean(getAdminExt(state).diceSpinning);
  }

  onStateUpdated(state: MonopolyGameState, bridge: MonopolyRoomBridge): void {
    const ext = getAdminExt(state);
    if (state.status === 'playing' && ext.diceSpinning) {
      this.ensureSpinInterval(bridge);
    } else if (!this.pickTileMode()) {
      this.stopSpinInterval();
    }

    if (
      this.pickTileMode() &&
      (state.status !== 'playing' || state.phase !== 'await_roll' || !bridge.isMyTurn())
    ) {
      this.pickTileMode.set(false);
      bridge.setRollLocked(false);
    }
  }

  onDiceLock(tapCount: number, state: MonopolyGameState, bridge: MonopolyRoomBridge): boolean {
    if (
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

    this.pickTileMode.set(false);
    bridge.setRollLocked(false);
    bridge.clearInspectedTile();
    const nextState = resolveAdminTeleport(state, tileId);
    void bridge.commitState(nextState);
    return true;
  }

  onTick(now: number, state: MonopolyGameState, bridge: MonopolyRoomBridge): boolean {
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
    this.stopSpinInterval();
  }

  getOverlayInputs(bridge: MonopolyRoomBridge): Record<string, unknown> {
    return {
      bridge,
      state: bridge.getGameState(),
      isMovingAnim: bridge.isMovingAnim(),
      busy: bridge.isBusy(),
      phaseCountdownSec: bridge.getPhaseCountdownSec(),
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
