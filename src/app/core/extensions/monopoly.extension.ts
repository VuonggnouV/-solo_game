import { InjectionToken, Type } from '@angular/core';
import { PlayerIdentity } from '../services/identity.service';
import { MonopolyGameState, MonopolyPlayer } from '../../games/monopoly/monopoly.models';

export interface MonopolyRentHookContext {
  ownerId: string;
  tileId: number;
  amount: number;
  baseRentMessage: string;
  returnPhase: 'await_roll' | 'turn_end';
  autoEnd: boolean;
  now: number;
}

export interface MonopolyJailFailHookContext {
  d1: number;
  d2: number;
  isAfkAuto: boolean;
  now: number;
}

export interface MonopolyTileLandingHookContext {
  tileId: number;
  diceSum: number;
  autoEnd: boolean;
  now: number;
}

export interface MonopolyEngineHooks {
  onMatchStart?(state: MonopolyGameState): void;
  onTurnAdvance?(state: MonopolyGameState): void;
  onDiceRolled?(state: MonopolyGameState): void;
  beforeTileLanding?(
    state: MonopolyGameState,
    player: MonopolyPlayer,
    ctx: MonopolyTileLandingHookContext
  ): boolean;
  beforeRentCharge?(
    state: MonopolyGameState,
    player: MonopolyPlayer,
    ctx: MonopolyRentHookContext
  ): boolean;
  beforeJailRollFail?(
    state: MonopolyGameState,
    player: MonopolyPlayer,
    ctx: MonopolyJailFailHookContext
  ): boolean;
  onPhaseTimeout?(state: MonopolyGameState, now: number): MonopolyGameState | null;
}

let activeEngineHooks: MonopolyEngineHooks | null = null;

export function registerMonopolyEngineHooks(hooks: MonopolyEngineHooks | null): void {
  activeEngineHooks = hooks;
}

export function getMonopolyEngineHooks(): MonopolyEngineHooks | null {
  return activeEngineHooks;
}

export interface MonopolyRoomBridge {
  getIdentity(): PlayerIdentity | null;
  getMyPlayerId(): string;
  isMyTurn(): boolean;
  isBusy(): boolean;
  isMovingAnim(): boolean;
  getPhaseCountdownSec(): number | null;
  getGameState(): MonopolyGameState | null;
  commitState(
    nextState: MonopolyGameState,
    opts?: { background?: boolean; optimistic?: boolean }
  ): Promise<void>;
  playClick(): void;
  setDisplayedDice(dice: [number, number]): void;
  triggerDiceLanded(): void;
  setRollLocked(locked: boolean): void;
  clearLocalDiceTumble(): void;
  broadcastDiceRolling(state: 'rolling' | 'stop'): void;
  clearInspectedTile(): void;
  markTimeoutHandled(version: number): void;
  isTimeoutHandled(version: number): boolean;
}

export interface MonopolyPrisonPunishAnimEvent {
  seq: number;
  punisherId: string;
  prisonerIds: string[];
  fineAmount: number;
}

export interface MonopolyRoomExtension {
  readonly overlayComponent?: Type<unknown>;
  isPickTileMode?(): boolean;
  isForceDiceSpinning?(state: MonopolyGameState | null): boolean;
  getDiceOverrideIcon?(state: MonopolyGameState | null): string | null;
  canRequestPropertyBuyout?(state: MonopolyGameState | null, bridge: MonopolyRoomBridge): boolean;
  openPropertyBuyout?(tileId: number, state: MonopolyGameState, bridge: MonopolyRoomBridge): void;
  canRequestCashGift?(state: MonopolyGameState | null, bridge: MonopolyRoomBridge): boolean;
  openCashGift?(targetPlayerId: string, state: MonopolyGameState, bridge: MonopolyRoomBridge): void;
  canTogglePrivilegeMode?(bridge: MonopolyRoomBridge): boolean;
  setPrivilegeMode?(enabled: boolean, state: MonopolyGameState, bridge: MonopolyRoomBridge): void;
  getLuxuryStyledPlayerId?(state: MonopolyGameState | null): string | null;
  getLuxuryTransformSeq?(state: MonopolyGameState | null): number;
  getPrisonPunishAnim?(state: MonopolyGameState | null): MonopolyPrisonPunishAnimEvent | null;
  onStateUpdated?(state: MonopolyGameState, bridge: MonopolyRoomBridge): void;
  onDiceLock?(tapCount: number, state: MonopolyGameState, bridge: MonopolyRoomBridge): boolean;
  onTileClick?(tileId: number, state: MonopolyGameState, bridge: MonopolyRoomBridge): boolean;
  onTick?(now: number, state: MonopolyGameState, bridge: MonopolyRoomBridge): boolean;
  onRoomDestroy?(): void;
  getOverlayInputs?(bridge: MonopolyRoomBridge): Record<string, unknown>;
}

export const MONOPOLY_ROOM_EXTENSION = new InjectionToken<MonopolyRoomExtension | null>(
  'MONOPOLY_ROOM_EXTENSION',
  {
    providedIn: 'root',
    factory: () => null,
  }
);
