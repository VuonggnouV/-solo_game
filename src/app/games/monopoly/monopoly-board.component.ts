import { Component, ElementRef, computed, effect, input, output, viewChild } from '@angular/core';
import { MONOPOLY_TILES, STREET_GROUP_COLORS, getTileById } from './monopoly.data';
import { canBuildHouse, canMortgageProperty, getActivePlayer } from './monopoly.engine';
import {
  MonopolyGameState,
  MonopolyPlayer,
  MonopolyTile,
  formatMonopolyMoney,
  getTokenColorDef,
} from './monopoly.models';

export interface BoardChatBubble {
  id: number;
  senderId: string;
  senderName: string;
  text: string;
}

export interface BoardMoneyAnim {
  id: number;
  text: string;
  positive: boolean;
  fromTileId: number;
  toTileId: number | null; // null = float in place at fromTileId; number = fly from fromTileId to toTileId
  theme?: 'default' | 'love';
}

export interface BoardJailAnim {
  id: number;
  playerId: string;
  fromTileId: number;
  mode: 'fly' | 'drop';
  reason: string;
  extraVictims?: { playerId: string; fromPos: number }[];
}

export interface BoardFlyAnim {
  id: number;
  playerId: string;
  xPct: number;
  yPct: number;
  angleDeg: number;
  phase: 'charge' | 'fly' | 'tornado_charge' | 'tornado_move' | 'tornado_unmorph';
  morphProgress?: number;
}

export interface BoardKickImpact {
  key: number;
  xPct: number;
  yPct: number;
  final: boolean;
}

export interface BoardKickAnim {
  id: number;
  kickerId: string;
  xPct: number;
  yPct: number;
  angleDeg: number;
  enlarged: boolean;
  spinning: boolean;
  zoomedVictims: { playerId: string; xPct: number; yPct: number }[];
  impacts: BoardKickImpact[];
}

export interface BoardPinballVictim {
  playerId: string;
  xPct: number;
  yPct: number;
  angleDeg: number;
  scale: number;
}

export interface BoardPinballSpark {
  key: number;
  xPct: number;
  yPct: number;
}

export interface BoardPinballBomb {
  key: number;
  xPct: number;
  yPct: number;
}

export interface BoardPinballAnim {
  id: number;
  bombs: BoardPinballBomb[];
  victims: BoardPinballVictim[];
  sparks: BoardPinballSpark[];
}

export interface BoardPrisonPunishAnim {
  id: number;
  punisherId: string;
  punisherX: number;
  punisherY: number;
  punisherGlow: boolean;
  prisoners: {
    playerId: string;
    xPct: number;
    yPct: number;
    scale: number;
    shaking: boolean;
  }[];
  hits: {
    key: number;
    xPct: number;
    yPct: number;
    icon: string;
  }[];
}

interface PositionedTile {
  tile: MonopolyTile;
  gridRow: number;
  gridCol: number;
  edge: 'bottom' | 'left' | 'top' | 'right' | 'corner';
}

const BOARD_LAYOUT: PositionedTile[] = MONOPOLY_TILES.map((tile) => {
  const id = tile.id;
  if (id === 0) return { tile, gridRow: 11, gridCol: 11, edge: 'corner' };
  if (id >= 1 && id <= 9) return { tile, gridRow: 11, gridCol: 11 - id, edge: 'bottom' };
  if (id === 10) return { tile, gridRow: 11, gridCol: 1, edge: 'corner' };
  if (id >= 11 && id <= 19) return { tile, gridRow: 11 - (id - 10), gridCol: 1, edge: 'left' };
  if (id === 20) return { tile, gridRow: 1, gridCol: 1, edge: 'corner' };
  if (id >= 21 && id <= 29) return { tile, gridRow: 1, gridCol: 1 + (id - 20), edge: 'top' };
  if (id === 30) return { tile, gridRow: 1, gridCol: 11, edge: 'corner' };
  return { tile, gridRow: 1 + (id - 30), gridCol: 11, edge: 'right' };
});

function getTileCoords(tileId: number): { row: number; col: number } {
  const found = BOARD_LAYOUT[tileId];
  return found ? { row: found.gridRow, col: found.gridCol } : { row: 6, col: 6 };
}

@Component({
  selector: 'app-monopoly-board',
  standalone: true,
  template: `
    <!-- Clean Square 11x11 Tabletop Board (Double-tap zoom locked on iOS Safari; 2-finger pinch-zoom allowed) -->
    <div
      class="relative mx-auto flex w-full items-center justify-center py-1"
      (touchstart)="onBoardTouchStart($event)"
      (touchmove)="onBoardTouchMove($event)"
      (touchend)="onBoardTouchEnd($event)"
    >
      <div
        class="relative aspect-square w-full rounded-2xl border-[3px] border-slate-900 bg-[#FFFBEB] shadow-[0_6px_0_rgba(15,23,42,0.22),0_14px_30px_rgba(15,23,42,0.12)]"
        [class]="compactLandscape() ? 'max-w-[min(78dvw,380px)]' : 'max-w-[min(96vw,560px)] lg:max-w-[min(74vh,640px)]'"
      >
        <!-- Inner clipped grid container keeps all 11 rows 100% inside the rounded frame -->
        <div
          class="grid h-full w-full grid-cols-[repeat(11,minmax(0,1fr))] grid-rows-[repeat(11,minmax(0,1fr))] gap-[1.5px] overflow-hidden rounded-[13px] bg-slate-900/20 p-[2px]"
        >
          <!-- 40 Perimeter Tiles -->
          @for (item of boardLayout; track item.tile.id) {
            <button
              type="button"
              (click)="tileSelected.emit(item.tile.id)"
              [style.grid-row]="item.gridRow"
              [style.grid-column]="item.gridCol"
              [title]="item.tile.name"
              class="relative flex min-h-0 min-w-0 flex-col justify-between overflow-hidden rounded-[4px] border border-slate-900/75 text-center transition-colors focus:outline-none cursor-pointer"
              [class]="tileBgClass(item.tile)"
              [class.ring-2]="inspectedTileId() === item.tile.id"
              [class.ring-amber-500]="inspectedTileId() === item.tile.id"
              [class.z-20]="inspectedTileId() === item.tile.id"
              [class.hover:ring-2]="tilePickMode()"
              [class.hover:ring-emerald-500]="tilePickMode()"
              [class.hover:z-20]="tilePickMode()"
            >
              <!-- Street Color Header Band -->
              @if (item.tile.type === 'street' && item.tile.colorGroup) {
                <div
                  class="flex h-[24%] w-full shrink-0 items-center justify-center gap-[1.5px] border-b border-slate-900/55 px-0.5"
                  [style.background-color]="groupColor(item.tile.colorGroup)"
                >
                  @if (propertyOf(item.tile.id); as prop) {
                    @if (prop.houses === 5) {
                      <span
                        class="h-[70%] w-[52%] rounded-[2px] border border-slate-900 bg-rose-500"
                        title="Khách sạn"
                      ></span>
                    } @else if (prop.houses > 0) {
                      @for (h of houseArray(prop.houses); track h) {
                        <span
                          class="h-[65%] w-[18%] rounded-[1.5px] border border-slate-900 bg-emerald-400"
                          title="Nhà"
                        ></span>
                      }
                    }
                  }
                </div>
              } @else if (item.tile.type === 'transport') {
                <div class="h-[18%] w-full shrink-0 border-b border-slate-900/50 bg-slate-700"></div>
              } @else if (item.tile.type === 'supermarket') {
                <div class="h-[18%] w-full shrink-0 border-b border-slate-900/50 bg-teal-600"></div>
              }

              <!-- Tile 10 Special Split: Thăm tù (outer) vs Trong tù (inner barred cell) -->
              @if (item.tile.id === 10) {
                <div class="relative flex h-full w-full min-h-0 flex-col justify-between p-[1.5px]">
                  <div
                    class="ml-auto flex h-[62%] w-[72%] flex-col items-center justify-start rounded-[3px] border border-slate-900 bg-orange-200/95 px-0.5 pt-[1.5px] overflow-hidden"
                    style="background-image: repeating-linear-gradient(90deg, transparent, transparent 4px, rgba(15,23,42,0.22) 4px, rgba(15,23,42,0.22) 5px);"
                  >
                    <span class="shrink-0 whitespace-nowrap rounded-xs bg-orange-100/95 px-1 text-[5px] sm:text-[6.5px] font-black leading-tight text-slate-900">
                      TÙ
                    </span>
                    <div class="relative flex-1 w-full min-h-0">
                      @for (jp of positionedJailedPlayers(); track jp.player.id) {
                        <span
                          class="absolute -translate-x-1/2 -translate-y-1/2 inline-flex h-2.5 w-2.5 sm:h-3 sm:w-3 items-center justify-center"
                          [style.left.%]="jp.leftPct"
                          [style.top.%]="jp.topPct"
                          [class.animate-mono-hop]="hoppingPlayerId() === jp.player.id"
                          [title]="jp.player.name"
                        >
                          <span
                            class="pointer-events-none absolute -inset-0.5 rounded-full blur-[1.5px]"
                            [class]="isCurrentTurnPawn(jp.player.id) ? 'animate-mono-pawn-halo-active' : 'animate-mono-pawn-halo'"
                            [style.background-color]="tokenHex(jp.player)"
                          ></span>
                          <span
                            class="relative z-10 h-full w-full rounded-full border-[1.5px] border-slate-900 shadow-[0_1px_0_rgba(15,23,42,0.7)]"
                            [style.background-color]="tokenHex(jp.player)"
                          ></span>
                        </span>
                      }
                    </div>
                  </div>

                  <div class="flex h-[34%] w-full items-center justify-between px-0.5">
                    <span class="shrink-0 whitespace-nowrap text-[4.8px] sm:text-[6px] font-black leading-none text-slate-700">
                      THĂM
                    </span>
                    <div class="flex flex-wrap items-center justify-end gap-[1px]">
                      @for (p of visitingPlayers(); track p.id) {
                        <span
                          class="relative inline-flex h-2.5 w-2.5 sm:h-3.5 sm:w-3.5 items-center justify-center"
                          [class.animate-mono-hop]="hoppingPlayerId() === p.id"
                        >
                          <span
                            class="pointer-events-none absolute -inset-0.5 rounded-full blur-[1.5px]"
                            [class]="isCurrentTurnPawn(p.id) ? 'animate-mono-pawn-halo-active' : 'animate-mono-pawn-halo'"
                            [style.background-color]="tokenHex(p)"
                          ></span>
                          <svg viewBox="0 0 24 24" class="relative z-10 h-full w-full drop-shadow-[0_1px_0_rgba(15,23,42,0.7)]">
                            <circle cx="12" cy="7" r="4.5" [attr.fill]="tokenHex(p)" stroke="#0F172A" stroke-width="2" />
                            <path d="M5 20c0-4.2 3.1-7.5 7-7.5s7 3.3 7 7.5H5z" [attr.fill]="tokenHex(p)" stroke="#0F172A" stroke-width="2" />
                          </svg>
                        </span>
                      }
                    </div>
                  </div>
                </div>
              } @else {
                <!-- Standard Tile Name & Price -->
                <div class="flex flex-1 min-h-0 flex-col items-center justify-center px-[1px] leading-[1.08]">
                  <span class="line-clamp-2 text-[6px] sm:text-[8px] font-extrabold text-slate-900">
                    {{ item.tile.shortName }}
                  </span>
                  @if (item.tile.price) {
                    <span class="font-mono text-[5.5px] sm:text-[7.5px] font-black text-slate-600">
                      {{ money(item.tile.price) }}
                    </span>
                  } @else if (item.tile.taxAmount) {
                    <span class="font-mono text-[5.5px] sm:text-[7.5px] font-black text-rose-700">
                      -{{ money(item.tile.taxAmount) }}
                    </span>
                  } @else if (item.tile.type === 'go') {
                    <span class="font-mono text-[5.5px] sm:text-[7.5px] font-black text-emerald-700">
                      +200k
                    </span>
                  }
                </div>

                <!-- Bright Vivid Owner Strip / Mortgaged Label -->
                @if (propertyOf(item.tile.id); as prop) {
                  <div
                    class="relative flex h-[19%] w-full shrink-0 items-center justify-center border-t border-slate-900/40"
                    [style.background-color]="ownerColorHex(prop.ownerId)"
                    [style.filter]="'brightness(1.22) saturate(1.3)'"
                    [style.box-shadow]="'0 0 8px ' + ownerColorHex(prop.ownerId)"
                  >
                    @if (prop.mortgaged) {
                      <span class="relative z-10 text-[5px] font-black uppercase text-white bg-slate-900/85 px-0.5 rounded-xs leading-none">
                        TC
                      </span>
                    }
                  </div>
                }

                <!-- Players Standing on This Tile (with slow gentle colored halo glow) -->
                @if (playersAtTile(item.tile.id).length > 0) {
                  <div
                    class="pointer-events-none absolute inset-0 z-20 flex flex-wrap items-center justify-center gap-0.5 p-0.5"
                  >
                    @for (p of playersAtTile(item.tile.id); track p.id) {
                      <span
                        class="relative inline-flex h-4 w-4 sm:h-5 sm:w-5 items-center justify-center"
                        [class.animate-mono-hop]="hoppingPlayerId() === p.id"
                      >
                        <span
                          class="pointer-events-none absolute -inset-1.5 rounded-full blur-[3px]"
                          [class]="isCurrentTurnPawn(p.id) ? 'animate-mono-pawn-halo-active' : 'animate-mono-pawn-halo'"
                          [style.background-color]="tokenHex(p)"
                        ></span>
                        <svg viewBox="0 0 24 24" class="relative z-10 h-full w-full drop-shadow-[0_2px_0_rgba(15,23,42,0.85)]">
                          <circle cx="12" cy="7" r="4.5" [attr.fill]="tokenHex(p)" stroke="#0F172A" stroke-width="2" />
                          <path d="M5 20c0-4.2 3.1-7.5 7-7.5s7 3.3 7 7.5H5z" [attr.fill]="tokenHex(p)" stroke="#0F172A" stroke-width="2" />
                        </svg>
                      </span>
                    }
                  </div>
                }
              }
            </button>
          }

          <!-- Center Court (Shifted higher so Event History has plenty of room!) -->
          <div
            class="col-start-2 col-end-11 row-start-2 row-end-11 flex items-stretch justify-center overflow-hidden rounded-xl bg-gradient-to-br from-[#FFFBEB] via-[#FEF3C7]/70 to-[#DCFCE7]/75 px-2 pt-2 pb-2 sm:px-3 sm:pt-3 sm:pb-2.5"
          >
            <div class="flex h-full w-full max-w-[295px] flex-col items-center justify-start gap-1.5 sm:gap-2 text-center">
              <!-- Match Clock + Phase Timer -->
              <div class="flex items-center justify-center gap-1.5 shrink-0">
                <span
                  class="rounded-xl border-2 border-slate-900 bg-white px-2.5 py-0.5 font-mono text-xs sm:text-sm font-black text-slate-900 shadow-[0_2px_0_#0F172A]"
                >
                  Trận {{ matchClockText() }}
                </span>
                @if (phaseCountdownSec() !== null && state().status === 'playing') {
                  <span
                    class="rounded-xl border-2 border-slate-900 px-2.5 py-0.5 font-mono text-xs sm:text-sm font-black shadow-[0_2px_0_#0F172A]"
                    [class]="
                      (phaseCountdownSec() ?? 15) <= 5
                        ? 'bg-rose-400 text-slate-950 animate-pulse'
                        : 'bg-sky-200 text-slate-900'
                    "
                  >
                    {{ phaseCountdownSec() }}s
                  </span>
                }
              </div>

              <!-- Highlighted Active Turn / Auction Leader Pill (Compact: only player badge, no verbose prefix) -->
              @if (centerHighlight(); as hl) {
                <div
                  class="inline-flex max-w-[245px] shrink-0 items-center justify-center gap-1.5 rounded-2xl border-2 border-slate-900 px-2.5 py-1 text-[11px] sm:text-xs font-black text-slate-950 shadow-[0_0_14px_rgba(250,204,21,0.85),0_2px_0_#0F172A]"
                  [style.background-color]="hl.bgHex"
                >
                  @if (hl.prefix) {
                    <span class="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wide text-slate-700">
                      {{ hl.prefix }}:
                    </span>
                  }
                  <span class="inline-flex items-center gap-1 rounded-lg border border-slate-900 bg-white px-2 py-0.5 shadow-[0_0_8px_rgba(250,204,21,0.65)]">
                    <span
                      class="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-900"
                      [style.background-color]="hl.colorHex"
                    ></span>
                    <span class="max-w-[130px] truncate font-black text-slate-950">
                      {{ hl.name }}
                    </span>
                    @if (hl.amount) {
                      <span class="rounded bg-emerald-300 px-1 font-mono text-[10px] sm:text-xs font-black text-slate-950">
                        {{ hl.amount }}
                      </span>
                    }
                  </span>
                </div>
              }

              <!-- 2 Cartoon 3D Pipped Dice + Inline Roll Button between them! -->
              <div class="flex w-full items-center justify-center gap-2 sm:gap-3 my-0.5 shrink-0">
                <!-- Die 1 -->
                <div
                  class="relative flex h-11 w-11 sm:h-13 sm:w-13 shrink-0 items-center justify-center rounded-2xl border-[2.5px] border-slate-900 bg-gradient-to-br from-white via-[#FFFDF7] to-slate-200/80 shadow-[0_4px_0_#0F172A,inset_0_2px_3px_rgba(255,255,255,0.95)] transition-transform duration-200"
                  [class.animate-mono-dice-shake]="isDiceRolling()"
                  [class.animate-mono-dice-land]="diceJustLanded()"
                  [attr.aria-label]="'Xúc xắc ' + displayedDice()[0]"
                >
                  @if (diceOverrideIcon(); as maskIcon) {
                    <div class="mono-dice-glitch-wrap flex h-full w-full items-center justify-center">
                      @if (maskIcon === 'svg:anonymous') {
                        <svg viewBox="0 0 48 48" class="mono-dice-glitch-icon h-full w-full p-1.5" aria-hidden="true">
                          <path d="M10 14 C10 7, 38 7, 38 14 L36 30 C35 38, 28 42, 24 42 C20 42, 13 38, 12 30 Z" fill="#F8FAFC" stroke="#0F172A" stroke-width="2.4" />
                          <path d="M15 20 Q19 17 22 20" fill="none" stroke="#0F172A" stroke-width="2.2" stroke-linecap="round" />
                          <path d="M26 20 Q29 17 33 20" fill="none" stroke="#0F172A" stroke-width="2.2" stroke-linecap="round" />
                          <ellipse cx="18.5" cy="23" rx="2.6" ry="1.6" fill="#0F172A" />
                          <ellipse cx="29.5" cy="23" rx="2.6" ry="1.6" fill="#0F172A" />
                          <path d="M15 30 Q20 27 24 30 Q28 27 33 30 Q29 33 24 31 Q19 33 15 30 Z" fill="#0F172A" />
                          <path d="M22 35 L24 39 L26 35 Z" fill="#0F172A" />
                        </svg>
                      } @else if (maskIcon === 'svg:cyber') {
                        <svg viewBox="0 0 48 48" class="mono-dice-glitch-icon h-full w-full p-1.5" aria-hidden="true">
                          <polygon points="24,6 39,14 37,33 24,42 11,33 9,14" fill="#0F172A" stroke="#06B6D4" stroke-width="2.2" />
                          <polygon points="14,20 22,22 20,25 14,24" fill="#22D3EE" />
                          <polygon points="34,20 26,22 28,25 34,24" fill="#22D3EE" />
                          <path d="M18 32 L24 35 L30 32" fill="none" stroke="#22D3EE" stroke-width="2.2" stroke-linecap="round" />
                        </svg>
                      } @else if (maskIcon === 'svg:hooded') {
                        <svg viewBox="0 0 48 48" class="mono-dice-glitch-icon h-full w-full p-1.5" aria-hidden="true">
                          <path d="M24 6 C13 6, 8 16, 8 28 L12 40 L36 40 L40 28 C40 16, 35 6, 24 6 Z" fill="#1E293B" stroke="#0F172A" stroke-width="2" />
                          <ellipse cx="24" cy="25" rx="9" ry="10" fill="#020617" />
                          <circle cx="20.5" cy="24" r="2" fill="#EF4444" />
                          <circle cx="27.5" cy="24" r="2" fill="#EF4444" />
                        </svg>
                      } @else {
                        <span class="mono-dice-glitch-icon text-xl sm:text-2xl leading-none select-none">{{ maskIcon }}</span>
                      }
                    </div>
                  } @else {
                    <svg viewBox="0 0 48 48" class="h-full w-full p-1" aria-hidden="true">
                      <rect x="3" y="3" width="42" height="42" rx="9" fill="none" stroke="rgba(15,23,42,0.08)" stroke-width="1.5" />
                      @for (pip of dicePips(displayedDice()[0]); track $index) {
                        <circle
                          [attr.cx]="pip.cx"
                          [attr.cy]="pip.cy"
                          [attr.r]="pip.r"
                          [attr.fill]="pip.red ? '#EF4444' : '#0F172A'"
                          [attr.stroke]="pip.red ? '#991B1B' : '#020617'"
                          stroke-width="1.2"
                        />
                        <circle
                          [attr.cx]="pip.cx - pip.r * 0.28"
                          [attr.cy]="pip.cy - pip.r * 0.28"
                          [attr.r]="pip.r * 0.26"
                          fill="rgba(255,255,255,0.55)"
                        />
                      }
                    </svg>
                  }
                </div>

                <!-- Inline Roll / End-Turn Button (disappears on final tap so both dice tumble cleanly together!) -->
                @if (canTapRoll()) {
                  <button
                    type="button"
                    (click)="rollTap.emit()"
                    class="mono-candy-btn min-h-[42px] sm:min-h-[46px] px-3 sm:px-4 rounded-full bg-gradient-to-b from-amber-300 to-orange-400 text-[11px] sm:text-sm font-black text-slate-950 shrink-0 whitespace-nowrap"
                  >
                    @if (spamTapActive()) {
                      <span>BẤM TIẾP! ({{ spamTapCount() }})</span>
                    } @else if (state().phase === 'utility_card_roll') {
                      <span>GIEO TÍNH TIỀN</span>
                    } @else {
                      <span>ĐỔ XÚC XẮC</span>
                    }
                  </button>
                } @else if (canEndTurn()) {
                  <button
                    type="button"
                    (click)="endTurnTap.emit()"
                    class="mono-candy-btn min-h-[42px] sm:min-h-[46px] px-3 sm:px-4 rounded-full bg-emerald-400 text-[11px] sm:text-sm font-black text-slate-950 shrink-0 whitespace-nowrap"
                  >
                    KẾT THÚC LƯỢT
                  </button>
                }

                <!-- Die 2 -->
                <div
                  class="relative flex h-11 w-11 sm:h-13 sm:w-13 shrink-0 items-center justify-center rounded-2xl border-[2.5px] border-slate-900 bg-gradient-to-br from-white via-[#FFFDF7] to-slate-200/80 shadow-[0_4px_0_#0F172A,inset_0_2px_3px_rgba(255,255,255,0.95)] transition-transform duration-200"
                  [class.animate-mono-dice-shake]="isDiceRolling()"
                  [class.animate-mono-dice-land]="diceJustLanded()"
                  [attr.aria-label]="'Xúc xắc ' + displayedDice()[1]"
                >
                  @if (diceOverrideIcon(); as maskIcon) {
                    <div class="mono-dice-glitch-wrap flex h-full w-full items-center justify-center">
                      @if (maskIcon === 'svg:anonymous') {
                        <svg viewBox="0 0 48 48" class="mono-dice-glitch-icon h-full w-full p-1.5" aria-hidden="true">
                          <path d="M10 14 C10 7, 38 7, 38 14 L36 30 C35 38, 28 42, 24 42 C20 42, 13 38, 12 30 Z" fill="#F8FAFC" stroke="#0F172A" stroke-width="2.4" />
                          <path d="M15 20 Q19 17 22 20" fill="none" stroke="#0F172A" stroke-width="2.2" stroke-linecap="round" />
                          <path d="M26 20 Q29 17 33 20" fill="none" stroke="#0F172A" stroke-width="2.2" stroke-linecap="round" />
                          <ellipse cx="18.5" cy="23" rx="2.6" ry="1.6" fill="#0F172A" />
                          <ellipse cx="29.5" cy="23" rx="2.6" ry="1.6" fill="#0F172A" />
                          <path d="M15 30 Q20 27 24 30 Q28 27 33 30 Q29 33 24 31 Q19 33 15 30 Z" fill="#0F172A" />
                          <path d="M22 35 L24 39 L26 35 Z" fill="#0F172A" />
                        </svg>
                      } @else if (maskIcon === 'svg:cyber') {
                        <svg viewBox="0 0 48 48" class="mono-dice-glitch-icon h-full w-full p-1.5" aria-hidden="true">
                          <polygon points="24,6 39,14 37,33 24,42 11,33 9,14" fill="#0F172A" stroke="#06B6D4" stroke-width="2.2" />
                          <polygon points="14,20 22,22 20,25 14,24" fill="#22D3EE" />
                          <polygon points="34,20 26,22 28,25 34,24" fill="#22D3EE" />
                          <path d="M18 32 L24 35 L30 32" fill="none" stroke="#22D3EE" stroke-width="2.2" stroke-linecap="round" />
                        </svg>
                      } @else if (maskIcon === 'svg:hooded') {
                        <svg viewBox="0 0 48 48" class="mono-dice-glitch-icon h-full w-full p-1.5" aria-hidden="true">
                          <path d="M24 6 C13 6, 8 16, 8 28 L12 40 L36 40 L40 28 C40 16, 35 6, 24 6 Z" fill="#1E293B" stroke="#0F172A" stroke-width="2" />
                          <ellipse cx="24" cy="25" rx="9" ry="10" fill="#020617" />
                          <circle cx="20.5" cy="24" r="2" fill="#EF4444" />
                          <circle cx="27.5" cy="24" r="2" fill="#EF4444" />
                        </svg>
                      } @else {
                        <span class="mono-dice-glitch-icon text-xl sm:text-2xl leading-none select-none">{{ maskIcon }}</span>
                      }
                    </div>
                  } @else {
                    <svg viewBox="0 0 48 48" class="h-full w-full p-1" aria-hidden="true">
                      <rect x="3" y="3" width="42" height="42" rx="9" fill="none" stroke="rgba(15,23,42,0.08)" stroke-width="1.5" />
                      @for (pip of dicePips(displayedDice()[1]); track $index) {
                        <circle
                          [attr.cx]="pip.cx"
                          [attr.cy]="pip.cy"
                          [attr.r]="pip.r"
                          [attr.fill]="pip.red ? '#EF4444' : '#0F172A'"
                          [attr.stroke]="pip.red ? '#991B1B' : '#020617'"
                          stroke-width="1.2"
                        />
                        <circle
                          [attr.cx]="pip.cx - pip.r * 0.28"
                          [attr.cy]="pip.cy - pip.r * 0.28"
                          [attr.r]="pip.r * 0.26"
                          fill="rgba(255,255,255,0.55)"
                        />
                      }
                    </svg>
                  }
                </div>
              </div>

              @if (canTapRoll() && spamTapActive()) {
                <div class="w-full max-w-[175px] h-1.5 shrink-0 rounded-full border border-slate-900 bg-white overflow-hidden">
                  <div
                    class="h-full bg-emerald-500 transition-all duration-100"
                    [style.width.%]="spamTapProgressPercent()"
                  ></div>
                </div>
              }

              <!-- Expanded Scrollable Event History Box (Grouped by Player Turn, Newest on Top, Hidden Scrollbar) -->
              <div
                #eventHistoryBox
                class="mono-hide-scrollbar mt-1 w-full flex-1 min-h-[68px] overflow-y-auto overscroll-contain rounded-xl border-2 border-slate-900/25 bg-white/90 px-2 py-1.5 text-left shadow-inner space-y-1.5"
              >
                @for (grp of eventHistoryGroups(); track $index; let first = $first) {
                  <div
                    class="rounded-xl border-[1.5px] px-2 py-1.5 text-[10px] sm:text-[11px] leading-snug font-semibold transition-all"
                    [class.mono-luxury-silver-history]="luxuryPlayerId() && grp.playerId === luxuryPlayerId()"
                    [style.background-color]="grp.lightBg"
                    [style.border-color]="grp.hex"
                    [class.shadow-[0_2px_0_rgba(15,23,42,0.2)]]="first"
                  >
                    @if (grp.hex && grp.playerName) {
                      <div class="mb-1 flex items-center justify-between gap-1.5">
                        <span class="inline-flex items-center overflow-hidden rounded-md border border-slate-900/50 shadow-[0_1px_0_rgba(15,23,42,0.18)]">
                          <span
                            class="inline-flex items-center justify-center px-1 py-0.5"
                            [style.background-color]="grp.lightBg"
                          >
                            <svg viewBox="0 0 24 24" class="h-3 w-3 shrink-0" aria-hidden="true">
                              <circle cx="12" cy="7" r="4.5" [attr.fill]="grp.hex" stroke="#0F172A" stroke-width="2" />
                              <path d="M5 20c0-4.2 3.1-7.5 7-7.5s7 3.3 7 7.5H5z" [attr.fill]="grp.hex" stroke="#0F172A" stroke-width="2" />
                            </svg>
                          </span>
                          <span class="border-l border-slate-900/25 bg-white px-1.5 py-0.5 text-[9.5px] sm:text-[10.5px] font-black text-slate-950 leading-none">
                            {{ grp.playerName }}
                          </span>
                        </span>
                        @if (grp.rolls[0]?.rollBadge; as topBadge) {
                          @if (topBadge.kind === 'mask') {
                            <span class="mono-dice-glitch-wrap inline-flex items-center gap-0.5 rounded-md border border-cyan-400/70 px-1.5 py-0.5 text-[9px] sm:text-[10px] font-black text-cyan-200 leading-none">
                              @if (topBadge.icon === 'svg:anonymous') {
                                <svg viewBox="0 0 48 48" class="mono-dice-glitch-icon h-3.5 w-3.5" aria-hidden="true">
                                  <path d="M10 14 C10 7, 38 7, 38 14 L36 30 C35 38, 28 42, 24 42 C20 42, 13 38, 12 30 Z" fill="#F8FAFC" stroke="#0F172A" stroke-width="3" />
                                  <ellipse cx="18.5" cy="23" rx="3" ry="2" fill="#0F172A" />
                                  <ellipse cx="29.5" cy="23" rx="3" ry="2" fill="#0F172A" />
                                  <path d="M15 30 Q20 27 24 30 Q28 27 33 30" fill="none" stroke="#0F172A" stroke-width="2.5" />
                                </svg>
                              } @else if (topBadge.icon === 'svg:cyber') {
                                <svg viewBox="0 0 48 48" class="mono-dice-glitch-icon h-3.5 w-3.5" aria-hidden="true">
                                  <polygon points="24,6 39,14 37,33 24,42 11,33 9,14" fill="#0F172A" stroke="#22D3EE" stroke-width="3" />
                                  <polygon points="14,20 22,22 20,25 14,24" fill="#22D3EE" />
                                  <polygon points="34,20 26,22 28,25 34,24" fill="#22D3EE" />
                                </svg>
                              } @else if (topBadge.icon === 'svg:hooded') {
                                <svg viewBox="0 0 48 48" class="mono-dice-glitch-icon h-3.5 w-3.5" aria-hidden="true">
                                  <path d="M24 6 C13 6, 8 16, 8 28 L12 40 L36 40 L40 28 C40 16, 35 6, 24 6 Z" fill="#1E293B" />
                                  <circle cx="20" cy="24" r="2.5" fill="#EF4444" />
                                  <circle cx="28" cy="24" r="2.5" fill="#EF4444" />
                                </svg>
                              } @else {
                                <span class="mono-dice-glitch-icon">{{ topBadge.icon }}</span>
                              }
                            </span>
                          } @else {
                            <span class="inline-flex items-center gap-0.5 rounded-md border border-slate-900/50 bg-white/95 px-1.5 py-0.5 font-mono text-[9px] sm:text-[10px] font-black text-slate-900 leading-none">
                              <span>🎲</span>
                              <span>{{ topBadge.d1 }}</span>
                              <span class="text-slate-400">-</span>
                              <span>{{ topBadge.d2 }}</span>
                            </span>
                          }
                        }
                      </div>
                    }

                    <div class="min-w-0 space-y-1.5 text-slate-900">
                      @for (roll of grp.rolls; track $index; let rollIdx = $index) {
                        @if (rollIdx > 0 && roll.rollBadge; as subBadge) {
                          <div class="my-1 flex items-center gap-1.5">
                            <span class="h-px flex-1 border-t border-dashed border-slate-900/25"></span>
                            @if (subBadge.kind === 'mask') {
                              <span class="mono-dice-glitch-wrap inline-flex items-center rounded-md border border-cyan-400/70 px-1.5 py-0.5 text-[9px] font-black text-cyan-200 leading-none">
                                @if (subBadge.icon === 'svg:anonymous') {
                                  <svg viewBox="0 0 48 48" class="mono-dice-glitch-icon h-3 w-3" aria-hidden="true">
                                    <path d="M10 14 C10 7, 38 7, 38 14 L36 30 C35 38, 28 42, 24 42 C20 42, 13 38, 12 30 Z" fill="#F8FAFC" stroke="#0F172A" stroke-width="3" />
                                    <ellipse cx="18.5" cy="23" rx="3" ry="2" fill="#0F172A" />
                                    <ellipse cx="29.5" cy="23" rx="3" ry="2" fill="#0F172A" />
                                  </svg>
                                } @else if (subBadge.icon === 'svg:cyber') {
                                  <svg viewBox="0 0 48 48" class="mono-dice-glitch-icon h-3 w-3" aria-hidden="true">
                                    <polygon points="24,6 39,14 37,33 24,42 11,33 9,14" fill="#0F172A" stroke="#22D3EE" stroke-width="3" />
                                  </svg>
                                } @else if (subBadge.icon === 'svg:hooded') {
                                  <svg viewBox="0 0 48 48" class="mono-dice-glitch-icon h-3 w-3" aria-hidden="true">
                                    <path d="M24 6 C13 6, 8 16, 8 28 L12 40 L36 40 L40 28 C40 16, 35 6, 24 6 Z" fill="#1E293B" />
                                    <circle cx="20" cy="24" r="2.5" fill="#EF4444" />
                                    <circle cx="28" cy="24" r="2.5" fill="#EF4444" />
                                  </svg>
                                } @else {
                                  <span class="mono-dice-glitch-icon">{{ subBadge.icon }}</span>
                                }
                              </span>
                            } @else {
                              <span class="inline-flex items-center gap-0.5 rounded-md border border-slate-900/40 bg-white/90 px-1.5 py-0.5 font-mono text-[9px] font-black text-slate-800 leading-none">
                                <span>🎲</span>
                                <span>{{ subBadge.d1 }}</span>
                                <span class="text-slate-400">-</span>
                                <span>{{ subBadge.d2 }}</span>
                              </span>
                            }
                          </div>
                        }

                        <div class="space-y-1.5">
                          @for (line of roll.lines; track $index; let lineFirst = $first) {
                            <div
                              class="rounded px-1 -mx-1"
                              [class.mono-boss-fire-box]="line.isBossReason"
                              [class.mono-love-heart-box]="line.isLoveBuyout"
                              [class.rounded-lg]="line.isBossReason || line.isLoveBuyout"
                              [class.px-2]="line.isBossReason || line.isLoveBuyout"
                              [class.py-1]="line.isBossReason"
                              [class.py-1.5]="line.isLoveBuyout"
                              [class.mx-0]="line.isBossReason || line.isLoveBuyout"
                              [class.font-bold]="(first && rollIdx === 0 && lineFirst) || line.isBossReason || line.isLoveBuyout"
                              [class.animate-mono-card-flash]="first && rollIdx === 0 && lineFirst && line.isCard && grp.playerId !== myPlayerId()"
                            >
                              @if (line.isLoveBuyout) {
                                <span class="mr-1 select-none" aria-hidden="true">💖</span>
                              }
                              @for (seg of line.segments; track $index) {
                                @if (seg.playerColorHex) {
                                  <span
                                    class="inline-flex items-center overflow-hidden rounded-md border border-slate-900/50 mx-0.5 align-middle"
                                    [title]="seg.playerName"
                                  >
                                    <span
                                      class="inline-flex items-center justify-center px-1 py-0.5"
                                      [style.background-color]="seg.playerLightBg"
                                    >
                                      <svg viewBox="0 0 24 24" class="h-3 w-3 shrink-0" aria-hidden="true">
                                        <circle cx="12" cy="7" r="4.5" [attr.fill]="seg.playerColorHex" stroke="#0F172A" stroke-width="2" />
                                        <path d="M5 20c0-4.2 3.1-7.5 7-7.5s7 3.3 7 7.5H5z" [attr.fill]="seg.playerColorHex" stroke="#0F172A" stroke-width="2" />
                                      </svg>
                                    </span>
                                    <span class="border-l border-slate-900/25 bg-white px-1.5 py-0.5 text-[9.5px] sm:text-[10.5px] font-black text-slate-950 leading-none">
                                      {{ seg.playerName }}
                                    </span>
                                  </span>
                                } @else if (seg.boldCard) {
                                  <strong
                                    class="font-black"
                                    [class]="line.isBossReason ? 'text-white' : 'text-slate-950'"
                                  >
                                    {{ seg.text }}
                                  </strong>
                                } @else {
                                  <span>{{ seg.text }}</span>
                                }
                              }
                              @if (line.isLoveBuyout) {
                                <span class="ml-1 select-none" aria-hidden="true">💗</span>
                              }
                            </div>
                          }
                        </div>
                      }
                    </div>
                  </div>
                }
              </div>
            </div>
          </div>
        </div>

        <!-- COMIC SPEECH-BUBBLE TILE CALLOUT (Tap anywhere on screen to close!) -->
        @if (inspectedCallout(); as callout) {
          <div
            class="fixed inset-0 z-30"
            (click)="calloutClosed.emit()"
            aria-hidden="true"
          ></div>
          <div
            class="absolute z-40 rounded-2xl border-[2.5px] border-slate-900 bg-white text-left shadow-[0_5px_0_#0F172A,0_12px_25px_rgba(15,23,42,0.22)] cursor-pointer"
            [style.width.%]="callout.widthPct"
            [style.left.%]="callout.leftPct"
            [style.right.%]="callout.rightPct"
            [style.top.%]="callout.topPct"
            [style.bottom.%]="callout.bottomPct"
            (click)="calloutClosed.emit()"
          >
            <!-- Dynamic Speech Bubble Pointer Arrow pointing straight at the tile center -->
            <span
              class="pointer-events-none absolute h-3.5 w-3.5 rotate-45 border-slate-900 bg-white"
              [class]="callout.tailClass"
              [style.left.%]="callout.tailLeftPct"
              [style.top.%]="callout.tailTopPct"
            ></span>

            <!-- Header -->
            <div
              class="relative z-10 rounded-t-[13px] border-b-2 border-slate-900 px-2.5 py-1.5"
              [style.background-color]="callout.headerBg"
            >
              <div class="truncate rounded bg-white/90 px-1.5 py-0.5 text-xs font-black text-slate-900">
                {{ callout.tile.name }}
              </div>
            </div>

            <!-- Body -->
            <div class="relative z-10 space-y-1 p-2.5 text-[11px] font-bold text-slate-800">
              @if (callout.tile.price) {
                <div class="flex justify-between gap-2">
                  <span class="text-slate-500">Chủ đất:</span>
                  <span class="truncate font-black text-slate-900">{{ callout.ownerName }}</span>
                </div>
                <div class="flex justify-between gap-2">
                  <span class="text-slate-500">Trạng thái:</span>
                  <span class="font-black text-sky-700">{{ callout.statusLabel }}</span>
                </div>
                <div class="flex justify-between gap-2">
                  <span class="text-slate-500">Mua / Xây:</span>
                  <span class="font-mono font-black text-emerald-700">
                    {{ money(callout.tile.price) }}{{ callout.tile.buildCost ? ' / ' + money(callout.tile.buildCost) : '' }}
                  </span>
                </div>
                @if (callout.tile.type === 'street' && callout.tile.rents) {
                  <div class="flex justify-between gap-2">
                    <span class="text-slate-500">Thuê trống / KS:</span>
                    <span class="font-mono">{{ money(callout.tile.rents[0]) }} / {{ money(callout.tile.rents[5]) }}</span>
                  </div>
                }
              } @else if (callout.tile.taxAmount) {
                <div class="text-rose-700 font-black">Đóng thuế: -{{ money(callout.tile.taxAmount) }}</div>
              } @else if (callout.tile.type === 'go') {
                <div class="text-emerald-700 font-black">Qua hoặc dừng nhận +200k</div>
              } @else if (callout.tile.type === 'parking') {
                <div>Dừng tại đây bị mất 1 lượt kế tiếp.</div>
              } @else if (callout.tile.type === 'jail') {
                <div>Vùng ngoài: Thăm tù • Ô song sắt: Trong tù.</div>
              } @else if (callout.tile.type === 'goto_jail') {
                <div class="text-rose-700 font-black">Vào thẳng Trong tù (ô 10), không nhận 200k.</div>
              } @else {
                <div>Rút thẻ {{ callout.tile.type === 'chance' ? 'Cơ Hội' : 'Khí Vận' }} tuần tự.</div>
              }

              @if (callout.isOwnedByMe) {
                <div class="grid grid-cols-2 gap-1.5 pt-1" (click)="$event.stopPropagation()">
                  @if (callout.tile.type === 'street') {
                    <button
                      type="button"
                      [disabled]="!callout.canBuildHere"
                      (click)="calloutClosed.emit(); buildTileClicked.emit(callout.tile.id)"
                      class="mono-candy-btn mono-candy-btn-sm bg-emerald-400 px-1.5 text-[10px] text-slate-950 disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      Xây nhà
                    </button>
                  }
                  <button
                    type="button"
                    [disabled]="!callout.canMortgageHere"
                    (click)="calloutClosed.emit(); mortgageTileClicked.emit(callout.tile.id)"
                    class="mono-candy-btn mono-candy-btn-sm bg-violet-300 px-1.5 text-[10px] text-slate-950 disabled:opacity-45 disabled:cursor-not-allowed"
                    [class.col-span-2]="callout.tile.type !== 'street'"
                  >
                    Thế chấp (+{{ money(callout.mortgagePayout) }})
                  </button>
                </div>
              } @else if (callout.canRequestBuyout) {
                <div class="pt-1" (click)="$event.stopPropagation()">
                  <button
                    type="button"
                    (click)="calloutClosed.emit(); buyoutTileClicked.emit(callout.tile.id)"
                    class="mono-candy-btn mono-candy-btn-sm w-full bg-pink-300 px-2 text-[10px] text-slate-950 hover:bg-pink-200"
                  >
                    💖 Xin mua đất
                  </button>
                </div>
              }
            </div>
          </div>
        }

        <!-- PAWN-ANCHORED FLOATING CHAT BUBBLES (Rise right from sender's current tile!) -->
        <div class="pointer-events-none absolute inset-0 z-40 overflow-visible" aria-hidden="true">
          @for (b of anchoredChatBubbles(); track b.id) {
            <div
              class="animate-float-emoji absolute max-w-[165px] rounded-2xl border-2 border-slate-900 bg-white px-2.5 py-1 text-[11px] sm:text-xs font-black text-slate-900 shadow-[0_3px_0_#0F172A]"
              [style.left.%]="b.leftPct"
              [style.top.%]="b.topPct"
            >
              <span
                class="mr-1 font-extrabold"
                [style.color]="b.colorHex"
              >
                {{ b.senderName }}:
              </span>
              <span class="break-words">{{ b.text }}</span>
              <span
                class="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-r-2 border-b-2 border-slate-900 bg-white"
              ></span>
            </div>
          }

          <!-- On-Board Money Transfer (Payer -> Owner) & Fee/Reward Float -->
          @for (m of positionedMoneyAnims(); track m.id) {
            @if (m.toX !== null && m.toY !== null) {
              <div
                class="animate-mono-board-money-fly absolute -translate-x-1/2 -translate-y-1/2 rounded-xl border-2 px-2 py-0.5 font-mono text-xs sm:text-sm font-black whitespace-nowrap"
                [class]="
                  m.theme === 'love'
                    ? 'border-pink-500 bg-pink-200 text-pink-950 shadow-[0_3px_0_#BE185D,0_0_12px_rgba(244,114,182,0.85)]'
                    : 'border-slate-900 bg-amber-300 text-slate-950 shadow-[0_3px_0_#0F172A]'
                "
                [style.--from-x]="m.fromX + '%'"
                [style.--from-y]="m.fromY + '%'"
                [style.--to-x]="m.toX + '%'"
                [style.--to-y]="m.toY + '%'"
              >
                @if (m.theme === 'love') {
                  💖 {{ m.text }} 💗
                } @else {
                  💸 {{ m.text }}
                }
              </div>
            } @else {
              <div
                class="animate-mono-board-money-float absolute rounded-xl border-2 border-slate-900 px-2 py-0.5 font-mono text-xs sm:text-sm font-black text-slate-950 shadow-[0_3px_0_#0F172A] whitespace-nowrap"
                [class]="m.positive ? 'bg-emerald-400' : 'bg-rose-400'"
                [style.left.%]="m.fromX"
                [style.top.%]="m.fromY"
              >
                {{ m.text }}
              </div>
            }
          }

          <!-- Jail Capture Zoom -> Fly / Drop Overlay + Red Alert (supports 1 or multiple victims!) -->
          @for (ja of positionedJailAnims(); track ja.trackKey) {
            <div
              class="animate-mono-jail-fly absolute flex flex-col items-center gap-1"
              [style.--from-x]="ja.fromX + '%'"
              [style.--from-y]="ja.fromY + '%'"
              [style.--to-x]="ja.toX + '%'"
              [style.--to-y]="ja.toY + '%'"
            >
              <span class="animate-mono-jail-badge rounded-lg border-2 border-slate-900 bg-rose-500 px-2 py-0.5 text-[10px] sm:text-xs font-black uppercase text-white shadow-[0_2px_0_#0F172A] whitespace-nowrap">
                VÀO TÙ!
              </span>
              <svg viewBox="0 0 24 24" class="h-8 w-8 sm:h-10 sm:w-10 drop-shadow-[0_3px_0_rgba(15,23,42,0.8)]">
                <circle cx="12" cy="7" r="4.5" [attr.fill]="ja.colorHex" stroke="#0F172A" stroke-width="2" />
                <path d="M5 20c0-4.2 3.1-7.5 7-7.5s7 3.3 7 7.5H5z" [attr.fill]="ja.colorHex" stroke="#0F172A" stroke-width="2" />
              </svg>
            </div>
          }

          <!-- Path-Following Rocket Fly & Full-Lap Tornado Overlay -->
          @if (positionedFlyAnim(); as fa) {
            <div
              class="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
              [style.left.%]="fa.xPct"
              [style.top.%]="fa.yPct"
            >
              @if (fa.phase === 'charge') {
                <div class="animate-mono-rocket-charge relative flex items-center justify-center">
                  <span
                    class="absolute -inset-2.5 rounded-full bg-amber-300/65 blur-md"
                  ></span>
                  <svg viewBox="0 0 24 24" class="relative z-10 h-6 w-6 sm:h-8 sm:w-8 drop-shadow-[0_3px_0_rgba(15,23,42,0.9)]">
                    <circle cx="12" cy="7" r="4.5" [attr.fill]="fa.colorHex" stroke="#0F172A" stroke-width="2" />
                    <path d="M5 20c0-4.2 3.1-7.5 7-7.5s7 3.3 7 7.5H5z" [attr.fill]="fa.colorHex" stroke="#0F172A" stroke-width="2" />
                  </svg>
                </div>
              } @else if (fa.phase === 'tornado_charge' || fa.phase === 'tornado_move' || fa.phase === 'tornado_unmorph') {
                @let mp = fa.phase === 'tornado_move' ? 1 : (fa.morphProgress ?? 0);
                @let pawnOpacity = fa.phase === 'tornado_move' ? 0 : (mp < 0.45 ? 1 : (mp > 0.82 ? 0 : 1 - (mp - 0.45) / 0.37));
                @let vortexOpacity = fa.phase === 'tornado_move' ? 1 : (mp < 0.3 ? 0 : (mp > 0.78 ? 1 : (mp - 0.3) / 0.48));
                <div class="relative flex items-center justify-center">
                  <!-- Swirling wind aura -->
                  <span
                    class="pointer-events-none absolute -inset-3 rounded-full bg-sky-300/50 blur-md"
                    [style.opacity]="0.35 + mp * 0.65"
                  ></span>

                  <!-- Spinning pawn that morphs into / out of the tornado -->
                  @if (pawnOpacity > 0.02) {
                    <svg
                      viewBox="0 0 24 24"
                      class="relative z-10 h-9 w-9 sm:h-11 sm:w-11 drop-shadow-[0_4px_6px_rgba(15,23,42,0.85)]"
                      [style.opacity]="pawnOpacity"
                      [style.transform]="'scale(' + (1.0 + mp * 0.35) + ') rotate(' + fa.angleDeg + 'deg)'"
                    >
                      <circle cx="12" cy="7" r="4.5" [attr.fill]="fa.colorHex" stroke="#0F172A" stroke-width="2" />
                      <path d="M5 20c0-4.2 3.1-7.5 7-7.5s7 3.3 7 7.5H5z" [attr.fill]="fa.colorHex" stroke="#0F172A" stroke-width="2" />
                    </svg>
                  }

                  <!-- Swirling Tornado Vortex SVG -->
                  @if (vortexOpacity > 0.02) {
                    <svg
                      viewBox="0 0 64 64"
                      class="pointer-events-none absolute z-20 h-14 w-14 sm:h-16 sm:w-16 drop-shadow-[0_0_10px_rgba(56,189,248,0.85)]"
                      [style.opacity]="vortexOpacity"
                      [style.transform]="'scale(' + (0.75 + mp * 0.4) + ') rotate(' + fa.angleDeg + 'deg)'"
                      aria-hidden="true"
                    >
                      <path
                        d="M32 6 C48 6, 58 18, 56 33 C54 47, 42 57, 27 56 C15 55, 7 45, 8 33"
                        fill="none"
                        stroke="#38BDF8"
                        stroke-width="4.5"
                        stroke-linecap="round"
                      />
                      <path
                        d="M32 13 C44 13, 51 22, 49 33 C47 43, 38 49, 28 48 C19 47, 14 40, 15 31"
                        fill="none"
                        stroke="#F8FAFC"
                        stroke-width="4"
                        stroke-linecap="round"
                      />
                      <path
                        d="M32 20 C39 20, 44 25, 43 32 C42 39, 36 43, 29 42 C23 41, 20 36, 21 30"
                        fill="none"
                        stroke="#0EA5E9"
                        stroke-width="3.5"
                        stroke-linecap="round"
                      />
                      <circle cx="32" cy="32" r="5" fill="#E0F2FE" stroke="#0284C7" stroke-width="2" />
                      <circle cx="11" cy="18" r="2.2" fill="#FDE047" />
                      <circle cx="53" cy="46" r="2" fill="#BAE6FD" />
                      <circle cx="48" cy="14" r="1.8" fill="#FFFFFF" />
                    </svg>
                  }
                </div>
              } @else {
                <!-- Unified rotated rocket assembly: +X is forward, flame centered directly beneath feet -->
                <div
                  class="relative flex items-center justify-center"
                  [style.transform]="'rotate(' + fa.angleDeg + 'deg)'"
                >
                  <!-- Rocket Exhaust Flame centered behind feet (no duplicate translate-y!) -->
                  <div
                    class="pointer-events-none absolute top-1/2 left-[18%]"
                    style="transform: translate(-100%, -50%); transform-origin: right center;"
                  >
                    <svg
                      viewBox="0 0 56 26"
                      class="animate-mono-rocket-flame block h-6 w-12 sm:h-7 sm:w-14 drop-shadow-[0_0_8px_rgba(249,115,22,0.95)]"
                      aria-hidden="true"
                    >
                      <!-- Outer fiery orange tail -->
                      <path
                        d="M54 13 C44 3, 28 2, 2 13 C28 24, 44 23, 54 13 Z"
                        fill="#F97316"
                      />
                      <!-- Mid golden-yellow flame -->
                      <path
                        d="M54 13 C45 6, 33 6, 12 13 C33 20, 45 20, 54 13 Z"
                        fill="#FACC15"
                      />
                      <!-- White-hot inner core -->
                      <path
                        d="M54 13 C47 9, 39 9, 26 13 C39 17, 47 17, 54 13 Z"
                        fill="#FEF9C3"
                      />
                      <!-- Sparks -->
                      <circle cx="8" cy="7" r="1.8" fill="#FDE047" />
                      <circle cx="15" cy="20" r="1.5" fill="#FB923C" />
                      <circle cx="4" cy="16" r="1.3" fill="#FEF08A" />
                    </svg>
                  </div>

                  <!-- Zoomed Glowing Flying Pawn (head points +X forward, feet centered at flame nozzle) -->
                  <span
                    class="pointer-events-none absolute -inset-2 rounded-full bg-amber-400/45 blur-[5px]"
                  ></span>
                  <svg
                    viewBox="0 0 24 24"
                    class="relative z-10 block h-9 w-9 sm:h-11 sm:w-11 drop-shadow-[0_4px_6px_rgba(15,23,42,0.65)]"
                    style="transform: rotate(90deg);"
                  >
                    <circle cx="12" cy="7" r="4.5" [attr.fill]="fa.colorHex" stroke="#0F172A" stroke-width="2" />
                    <path d="M5 20c0-4.2 3.1-7.5 7-7.5s7 3.3 7 7.5H5z" [attr.fill]="fa.colorHex" stroke="#0F172A" stroke-width="2" />
                  </svg>
                </div>
              }
            </div>
          }

          <!-- Dash-Kick Attack Overlay (dashes behind victim, both enlarge, rapid spin + 3 huge hits -> jail!) -->
          @if (positionedKickAnim(); as ka) {
            <!-- Enlarged Victim(s) during the 3-hit showdown -->
            @for (zv of ka.zoomedVictims; track zv.playerId) {
              <div
                class="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none transition-transform duration-150"
                [style.left.%]="zv.xPct"
                [style.top.%]="zv.yPct"
              >
                <div class="relative flex items-center justify-center">
                  <span class="pointer-events-none absolute -inset-2 rounded-full bg-amber-400/45 blur-[5px]"></span>
                  <svg
                    viewBox="0 0 24 24"
                    class="relative z-10 h-9 w-9 sm:h-11 sm:w-11 drop-shadow-[0_4px_6px_rgba(15,23,42,0.85)]"
                  >
                    <circle cx="12" cy="7" r="4.5" [attr.fill]="zv.colorHex" stroke="#0F172A" stroke-width="2" />
                    <path d="M5 20c0-4.2 3.1-7.5 7-7.5s7 3.3 7 7.5H5z" [attr.fill]="zv.colorHex" stroke="#0F172A" stroke-width="2" />
                  </svg>
                </div>
              </div>
            }

            <!-- Admin Kicker Pawn -->
            <div
              class="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
              [style.left.%]="ka.xPct"
              [style.top.%]="ka.yPct"
            >
              <div
                class="relative flex items-center justify-center transition-transform duration-150"
                [style.transform]="ka.enlarged ? 'scale(1.38)' : 'scale(1)'"
              >
                <span class="pointer-events-none absolute -inset-2 rounded-full bg-rose-500/60 blur-[6px]"></span>
                <svg
                  viewBox="0 0 24 24"
                  class="relative z-10 h-8 w-8 sm:h-10 sm:w-10 drop-shadow-[0_4px_6px_rgba(15,23,42,0.9)]"
                  [class.animate-mono-kick-spin]="ka.spinning"
                  [style.transform]="ka.spinning ? null : 'rotate(' + (ka.angleDeg + 90) + 'deg)'"
                >
                  <circle cx="12" cy="7" r="4.5" [attr.fill]="ka.colorHex" stroke="#0F172A" stroke-width="2" />
                  <path d="M5 20c0-4.2 3.1-7.5 7-7.5s7 3.3 7 7.5H5z" [attr.fill]="ka.colorHex" stroke="#0F172A" stroke-width="2" />
                </svg>
              </div>
            </div>

            <!-- 3 Bigger Staggered Attack Impacts -->
            @for (imp of ka.impacts; track imp.key) {
              <div
                class="pointer-events-none absolute select-none"
                [class]="imp.final ? 'animate-mono-kick-impact-final text-4xl sm:text-5xl' : 'animate-mono-kick-impact text-3xl sm:text-4xl'"
                [style.left.%]="imp.xPct"
                [style.top.%]="imp.yPct"
              >
                💥
              </div>
            }
          }

          <!-- Rocket Crash Bomb + Pinball Wall-Ricochet into Jail Overlay -->
          @if (positionedPinballAnim(); as pa) {
            @for (bm of pa.bombs; track bm.key) {
              <div
                class="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
                [style.left.%]="bm.xPct"
                [style.top.%]="bm.yPct"
              >
                <div class="animate-mono-bomb-ring h-10 w-10 sm:h-12 sm:w-12 rounded-full border-[3px] border-orange-500 bg-amber-300/50 shadow-[0_0_14px_rgba(249,115,22,0.9)]"></div>
              </div>
              <div
                class="pointer-events-none absolute select-none animate-mono-bomb-blast text-2xl sm:text-3xl drop-shadow-[0_0_8px_rgba(249,115,22,0.95)]"
                [style.left.%]="bm.xPct"
                [style.top.%]="bm.yPct"
              >
                💥
              </div>
            }

            @for (sp of pa.sparks; track sp.key) {
              <div
                class="pointer-events-none absolute select-none animate-mono-kick-impact text-xl sm:text-2xl"
                [style.left.%]="sp.xPct"
                [style.top.%]="sp.yPct"
              >
                ✨
              </div>
            }

            @for (v of pa.victims; track v.playerId) {
              <div
                class="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
                [style.left.%]="v.xPct"
                [style.top.%]="v.yPct"
              >
                <div
                  class="relative flex items-center justify-center"
                  [style.transform]="'scale(' + v.scale + ') rotate(' + v.angleDeg + 'deg)'"
                >
                  <span class="pointer-events-none absolute -inset-1.5 rounded-full bg-orange-400/55 blur-[4px]"></span>
                  <svg
                    viewBox="0 0 24 24"
                    class="relative z-10 h-8 w-8 sm:h-10 sm:w-10 drop-shadow-[0_4px_6px_rgba(15,23,42,0.9)]"
                  >
                    <circle cx="12" cy="7" r="4.5" [attr.fill]="v.colorHex" stroke="#0F172A" stroke-width="2" />
                    <path d="M5 20c0-4.2 3.1-7.5 7-7.5s7 3.3 7 7.5H5z" [attr.fill]="v.colorHex" stroke="#0F172A" stroke-width="2" />
                  </svg>
                </div>
              </div>
            }
          }

          <!-- On-Board Pawn Silver Transformation Burst (visible to everyone!) -->
          @if (positionedTransformAnim(); as ta) {
            <div
              class="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
              [style.left.%]="ta.xPct"
              [style.top.%]="ta.yPct"
            >
              <div class="animate-mono-pawn-transform-ring h-12 w-12 sm:h-14 sm:w-14 rounded-full border-[3px] border-white bg-slate-200/65 shadow-[0_0_20px_rgba(255,255,255,1)]"></div>
            </div>
            <div
              class="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
              [style.left.%]="ta.xPct"
              [style.top.%]="ta.yPct"
            >
              <div class="animate-mono-pawn-transform-pop relative flex items-center justify-center">
                <span class="pointer-events-none absolute -inset-2 rounded-full bg-white/80 blur-sm"></span>
                <svg viewBox="0 0 24 24" class="relative z-10 h-8 w-8 sm:h-10 sm:w-10 drop-shadow-[0_0_8px_rgba(255,255,255,1)]">
                  <circle cx="12" cy="7" r="4.5" fill="#E2E8F0" stroke="#0F172A" stroke-width="2" />
                  <path d="M5 20c0-4.2 3.1-7.5 7-7.5s7 3.3 7 7.5H5z" fill="#E2E8F0" stroke="#0F172A" stroke-width="2" />
                </svg>
              </div>
            </div>
            <div
              class="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 select-none animate-mono-kick-impact text-2xl sm:text-3xl"
              [style.left.%]="ta.xPct"
              [style.top.%]="ta.yPct - 3.5"
            >
              ✨
            </div>
          }

          <!-- Center-Board Prison Punishment Beatdown Overlay (Dark black backdrop for crystal-clear visibility) -->
          @if (positionedPrisonPunishAnim(); as pp) {
            <div class="pointer-events-none absolute inset-0 rounded-2xl bg-slate-950/88 backdrop-blur-[1px]"></div>
            <!-- Punished Prisoners at center (flung out -> shaken during 2s beatdown -> kicked 1 by 1 into Jail) -->
            @for (pr of pp.prisoners; track pr.playerId) {
              <div
                class="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
                [style.left.%]="pr.xPct"
                [style.top.%]="pr.yPct"
              >
                <div
                  class="relative flex items-center justify-center"
                  [class.animate-mono-admin-hold]="pr.shaking"
                  [style.transform]="'scale(' + pr.scale + ')'"
                >
                  <span class="pointer-events-none absolute -inset-1.5 rounded-full bg-rose-500/45 blur-[5px]"></span>
                  <svg viewBox="0 0 24 24" class="relative z-10 h-9 w-9 sm:h-11 sm:w-11 drop-shadow-[0_4px_6px_rgba(15,23,42,0.9)]">
                    <circle cx="12" cy="7" r="4.5" [attr.fill]="pr.colorHex" stroke="#0F172A" stroke-width="2" />
                    <path d="M5 20c0-4.2 3.1-7.5 7-7.5s7 3.3 7 7.5H5z" [attr.fill]="pr.colorHex" stroke="#0F172A" stroke-width="2" />
                  </svg>
                </div>
              </div>
            }

            <!-- Admin Punisher hovering above (glows 0.5s -> unleashes 2s combo -> kicks each prisoner back to Jail) -->
            <div
              class="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
              [style.left.%]="pp.punisherX"
              [style.top.%]="pp.punisherY"
            >
              <div
                class="relative flex items-center justify-center"
                [class.animate-mono-rocket-charge]="pp.punisherGlow"
              >
                <span
                  class="pointer-events-none absolute -inset-3 rounded-full blur-md"
                  [class]="pp.punisherGlow ? 'bg-amber-300/90' : 'bg-white/75'"
                ></span>
                <svg viewBox="0 0 24 24" class="relative z-10 h-10 w-10 sm:h-12 sm:w-12 drop-shadow-[0_4px_8px_rgba(15,23,42,0.9)]">
                  <circle cx="12" cy="7" r="4.5" [attr.fill]="pp.punisherColorHex" stroke="#0F172A" stroke-width="2" />
                  <path d="M5 20c0-4.2 3.1-7.5 7-7.5s7 3.3 7 7.5H5z" [attr.fill]="pp.punisherColorHex" stroke="#0F172A" stroke-width="2" />
                </svg>
              </div>
            </div>

            <!-- Rapid Heavy-Impact Punch / Kick / Claw / Scratch Effects -->
            @for (h of pp.hits; track h.key) {
              <div
                class="pointer-events-none absolute select-none animate-mono-kick-impact text-3xl sm:text-5xl drop-shadow-[0_0_12px_rgba(249,115,22,0.95)]"
                [style.left.%]="h.xPct"
                [style.top.%]="h.yPct"
              >
                {{ h.icon }}
              </div>
            }
          }
        </div>

        <!-- BLINKING "SUY NGHĨ LẠI?" SPEECH BUBBLE ON SKIPPED TILE DURING TURN_END -->
        @if (rethinkHint(); as hint) {
          <button
            type="button"
            (click)="tileSelected.emit(hint.tileId)"
            class="absolute z-35 animate-pulse cursor-pointer rounded-xl border-2 border-slate-900 bg-amber-300 px-2.5 py-1 text-[10px] sm:text-xs font-black text-slate-950 shadow-[0_3px_0_#0F172A] whitespace-nowrap hover:bg-amber-200"
            [style.left.%]="hint.leftPct"
            [style.right.%]="hint.rightPct"
            [style.top.%]="hint.topPct"
            [style.bottom.%]="hint.bottomPct"
            [style.transform]="hint.transform"
          >
            <span>Suy nghĩ lại?</span>
            <span
              class="pointer-events-none absolute h-2.5 w-2.5 rotate-45 border-slate-900 bg-amber-300"
              [class]="hint.tailClass"
              [style.left.%]="hint.tailLeftPct"
              [style.top.%]="hint.tailTopPct"
            ></span>
          </button>
        }
      </div>
    </div>
  `,
})
export class MonopolyBoardComponent {
  readonly state = input.required<MonopolyGameState>();
  readonly myPlayerId = input<string>('');
  readonly displayPositions = input.required<Record<string, number>>();
  readonly hoppingPlayerId = input<string | null>(null);
  readonly displayedDice = input<[number, number]>([1, 1]);
  readonly diceOverrideIcon = input<string | null>(null);
  readonly isDiceRolling = input<boolean>(false);
  readonly diceJustLanded = input<boolean>(false);
  readonly canTapRoll = input<boolean>(false);
  readonly canEndTurn = input<boolean>(false);
  readonly spamTapActive = input<boolean>(false);
  readonly spamTapCount = input<number>(0);
  readonly spamTapProgressPercent = input<number>(100);
  readonly matchClockText = input<string>('60:00');
  readonly phaseCountdownSec = input<number | null>(null);
  readonly centerStatusHint = input<string>('');
  readonly compactLandscape = input<boolean>(false);
  readonly inspectedTileId = input<number | null>(null);
  readonly chatBubbles = input<BoardChatBubble[]>([]);
  readonly moneyAnims = input<BoardMoneyAnim[]>([]);
  readonly jailAnim = input<BoardJailAnim | null>(null);
  readonly flyAnim = input<BoardFlyAnim | null>(null);
  readonly kickAnim = input<BoardKickAnim | null>(null);
  readonly pinballAnim = input<BoardPinballAnim | null>(null);
  readonly tilePickMode = input<boolean>(false);
  readonly canRequestBuyout = input<boolean>(false);
  readonly luxuryPlayerId = input<string | null>(null);
  readonly transformAnim = input<{ id: number; playerId: string; tileId: number } | null>(null);
  readonly prisonPunishAnim = input<BoardPrisonPunishAnim | null>(null);

  private lastTouchEndAt = 0;
  private touchMoved = false;
  private isMultiTouch = false;

  readonly rollTap = output<void>();
  readonly endTurnTap = output<void>();
  readonly tileSelected = output<number>();
  readonly calloutClosed = output<void>();
  readonly manageOwnedClicked = output<number>();
  readonly buildTileClicked = output<number>();
  readonly mortgageTileClicked = output<number>();
  readonly buyoutTileClicked = output<number>();

  readonly boardLayout = BOARD_LAYOUT;

  readonly alivePlayers = computed(() => this.state().players.filter((p) => !p.bankrupt));

  readonly centerHighlight = computed(() => {
    const s = this.state();
    if (s.status !== 'playing') return null;

    if (s.phase === 'auction' && s.auction) {
      const bidder = s.auction.highestBidderId
        ? s.players.find((p) => p.id === s.auction!.highestBidderId)
        : null;
      if (bidder) {
        const def = getTokenColorDef(bidder.tokenColor);
        return {
          prefix: 'Đấu giá',
          name: bidder.name,
          amount: formatMonopolyMoney(s.auction.highestBid),
          colorHex: def.hex,
          bgHex: '#FEF08A',
        };
      }
      return {
        prefix: 'Đấu giá',
        name: 'Chưa có ai hô giá',
        amount: null as string | null,
        colorHex: '#F59E0B',
        bgHex: '#FEF3C7',
      };
    }

    const active = s.players[s.currentTurnIndex];
    if (!active) return null;
    const isLux = this.luxuryPlayerId() === active.id;
    const def = getTokenColorDef(active.tokenColor);

    return {
      prefix: null as string | null,
      name: isLux && !active.name.includes('🕶️') ? `${active.name} 🕶️` : active.name,
      amount: null as string | null,
      colorHex: isLux ? '#E2E8F0' : def.hex,
      bgHex: isLux ? '#F8FAFC' : def.lightBg,
    };
  });

  readonly eventHistoryBox = viewChild<ElementRef<HTMLDivElement>>('eventHistoryBox');

  constructor() {
    effect(() => {
      // Auto-scroll history box to the top (newest event) whenever eventHistoryGroups updates
      this.eventHistoryGroups();
      const el = this.eventHistoryBox()?.nativeElement;
      if (el) {
        queueMicrotask(() => {
          el.scrollTop = 0;
        });
      }
    });
  }

  readonly eventHistoryGroups = computed(() => {
    const s = this.state();
    const rawLog = (s.eventLog && s.eventLog.length > 0 ? s.eventLog : s.lastMessage ? [s.lastMessage] : []).slice().reverse();
    const players = [...s.players].sort((a, b) => b.name.length - a.name.length);
    const escapedPlayers = players
      .map((p) => p.name.trim())
      .filter(Boolean)
      .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

    const cardKeywords = ['Thẻ Cơ Hội', 'Thẻ Khí Vận', 'thẻ Cơ Hội', 'thẻ Khí Vận', 'Cơ Hội', 'Khí Vận'];
    const allTokens = [...escapedPlayers, ...cardKeywords];
    const regex =
      allTokens.length > 0
        ? new RegExp(`(?<![\\p{L}\\p{N}_])(${allTokens.join('|')})(?![\\p{L}\\p{N}_])`, 'gu')
        : null;

    type LogSegment = {
      text: string;
      playerName: string;
      playerColorHex: string | null;
      playerLightBg: string | null;
      boldCard: boolean;
    };

    const compactText = (raw: string): string =>
      raw
        .replace(/\s*\(Giá\s+[^)]+\)\.?/gi, '')
        .replace(/\s*với giá\s+[0-9a-zA-Ztr]+\.?/gi, '')
        .replace(/\s*\([+-]?[0-9a-zA-Ztr]+\)\.?$/gi, '')
        .replace(/:\s*-[0-9a-zA-Ztr]+\.?$/gi, '')
        .replace(/\s+tiền thuê tại\s+/gi, ' thuê ')
        .replace(/\.$/, '')
        .trim();

    const tokenize = (msg: string): LogSegment[] => {
      if (!regex) {
        return [{ text: msg, playerName: '', playerColorHex: null, playerLightBg: null, boldCard: false }];
      }
      regex.lastIndex = 0;
      const segments: LogSegment[] = [];
      let lastIndex = 0;
      let match: RegExpExecArray | null;

      while ((match = regex.exec(msg)) !== null) {
        if (match.index > lastIndex) {
          segments.push({
            text: msg.slice(lastIndex, match.index),
            playerName: '',
            playerColorHex: null,
            playerLightBg: null,
            boldCard: false,
          });
        }
        const matchedText = match[0];
        const player = players.find((p) => p.name === matchedText);
        if (player) {
          const isLux = this.luxuryPlayerId() === player.id;
          const def = getTokenColorDef(player.tokenColor);
          segments.push({
            text: '',
            playerName: isLux && !player.name.includes('🕶️') ? `${player.name} 🕶️` : player.name,
            playerColorHex: isLux ? '#E2E8F0' : def.hex,
            playerLightBg: isLux ? '#F8FAFC' : def.lightBg,
            boldCard: false,
          });
        } else {
          segments.push({
            text: matchedText,
            playerName: '',
            playerColorHex: null,
            playerLightBg: null,
            boldCard: true,
          });
        }
        lastIndex = match.index + matchedText.length;
      }

      if (lastIndex < msg.length) {
        segments.push({
          text: msg.slice(lastIndex),
          playerName: '',
          playerColorHex: null,
          playerLightBg: null,
          boldCard: false,
        });
      }
      return segments;
    };

    type HistoryLine = {
      isCard: boolean;
      isBossReason: boolean;
      isLoveBuyout: boolean;
      segments: LogSegment[];
    };

    type RollBadge =
      | { kind: 'dice'; d1: number; d2: number }
      | { kind: 'mask'; icon: string };

    type HistoryRollSection = {
      rollBadge: RollBadge | null;
      lines: HistoryLine[];
    };

    type HistoryGroup = {
      playerId: string | null;
      playerName: string;
      hex: string | null;
      lightBg: string;
      rolls: HistoryRollSection[];
    };

    const groups: HistoryGroup[] = [];

    for (const rawMsg of rawLog) {
      // Standalone love-buyout event: always splits surrounding player cards & stays in its own pink heart card!
      if (rawMsg.startsWith('💖 ')) {
        const cleanLoveMsg = rawMsg.slice(3).replace(/\.$/, '').trim();
        groups.push({
          playerId: `__love_buyout_${groups.length}`,
          playerName: '',
          hex: '#F472B6',
          lightBg: '#FFF5F8',
          rolls: [
            {
              rollBadge: null,
              lines: [
                {
                  isCard: false,
                  isBossReason: false,
                  isLoveBuyout: true,
                  segments: tokenize(cleanLoveMsg),
                },
              ],
            },
          ],
        });
        continue;
      }

      let msg = compactText(rawMsg);
      const isCard = msg.includes('rút thẻ ');
      const isBossReason =
        msg.includes('nhưng không trả ') ||
        msg.includes(' vào tù vì ') ||
        msg.includes('bước ra khỏi tù vì ') ||
        msg.includes('vượt ngục ') ||
        msg.includes(' lôi ra phạt vì ');
      // Detect leading player owner of this log line
      let owner: MonopolyPlayer | null = null;
      for (const p of players) {
        const name = p.name.trim();
        if (!name) continue;
        if (msg === name || msg.startsWith(name + ' ') || msg.startsWith(name + ':')) {
          owner = p;
          msg = msg.slice(name.length).replace(/^[:\s]+/, '').trim();
          break;
        }
      }

      const ownerId = owner?.id ?? null;
      const isLuxOwner = Boolean(ownerId && this.luxuryPlayerId() === ownerId);
      const def = owner ? getTokenColorDef(owner.tokenColor) : null;

      // Ensure unified group for consecutive lines of the same player (NO splitting into separate cards!)
      let grp = groups[groups.length - 1];
      if (!grp || grp.playerId !== ownerId) {
        const displayName =
          owner && isLuxOwner && !owner.name.includes('🕶️')
            ? `${owner.name} 🕶️`
            : (owner?.name ?? '');
        grp = {
          playerId: ownerId,
          playerName: displayName,
          hex: isLuxOwner ? '#E2E8F0' : (def?.hex ?? '#CBD5E1'),
          lightBg: isLuxOwner ? '#F8FAFC' : (def?.lightBg ?? '#F8FAFC'),
          rolls: [{ rollBadge: null, lines: [] }],
        };
        groups.push(grp);
      }

      let curRoll = grp.rolls[grp.rolls.length - 1];

      // Check for turn dice marker ("🎲 4-2") or hacker mask marker ("🎲 MASK:svg:anonymous")
      const maskMarker = msg.match(/^🎲\s*MASK:(.+)$/);
      const diceMarker = msg.match(/^🎲\s*(\d+)-(\d+)$/);
      if (maskMarker || diceMarker) {
        const badge: RollBadge = maskMarker
          ? { kind: 'mask', icon: maskMarker[1].trim() }
          : { kind: 'dice', d1: Number(diceMarker![1]), d2: Number(diceMarker![2]) };
        if (!curRoll.rollBadge) {
          curRoll.rollBadge = badge;
        } else {
          grp.rolls.push({ rollBadge: badge, lines: [] });
        }
        continue;
      }

      const lineObj: HistoryLine = {
        isCard,
        isBossReason,
        isLoveBuyout: false,
        segments: tokenize(msg),
      };
      // If current roll section already received its start-of-turn badge, start the next inner roll section!
      if (curRoll.rollBadge) {
        grp.rolls.push({ rollBadge: null, lines: [lineObj] });
      } else {
        curRoll.lines.push(lineObj);
      }
    }

    return groups
      .map((g) => ({
        ...g,
        rolls: g.rolls.filter((r) => r.lines.length > 0 || r.rollBadge !== null),
      }))
      .filter((g) => g.rolls.length > 0);
  });

  dicePips(val: number): { cx: number; cy: number; r: number; red?: boolean }[] {
    switch (val) {
      case 1:
        return [{ cx: 24, cy: 24, r: 6.5, red: true }];
      case 2:
        return [
          { cx: 14.5, cy: 14.5, r: 4.3 },
          { cx: 33.5, cy: 33.5, r: 4.3 },
        ];
      case 3:
        return [
          { cx: 14, cy: 14, r: 4.1 },
          { cx: 24, cy: 24, r: 4.1 },
          { cx: 34, cy: 34, r: 4.1 },
        ];
      case 4:
        return [
          { cx: 14.5, cy: 14.5, r: 4.2 },
          { cx: 33.5, cy: 14.5, r: 4.2 },
          { cx: 14.5, cy: 33.5, r: 4.2 },
          { cx: 33.5, cy: 33.5, r: 4.2 },
        ];
      case 5:
        return [
          { cx: 14, cy: 14, r: 4.0 },
          { cx: 34, cy: 14, r: 4.0 },
          { cx: 24, cy: 24, r: 4.0 },
          { cx: 14, cy: 34, r: 4.0 },
          { cx: 34, cy: 34, r: 4.0 },
        ];
      case 6:
      default:
        return [
          { cx: 15, cy: 13, r: 3.9 },
          { cx: 15, cy: 24, r: 3.9 },
          { cx: 15, cy: 35, r: 3.9 },
          { cx: 33, cy: 13, r: 3.9 },
          { cx: 33, cy: 24, r: 3.9 },
          { cx: 33, cy: 35, r: 3.9 },
        ];
    }
  }

  readonly jailedPlayers = computed(() => {
    const hiddenFly = this.flyAnim()?.playerId ?? null;
    const hiddenKick = this.kickAnim()?.kickerId ?? null;
    const ja = this.jailAnim();
    const pa = this.pinballAnim();
    const pp = this.prisonPunishAnim();
    const hiddenJail = new Set<string>();
    if (ja) {
      hiddenJail.add(ja.playerId);
      for (const ev of ja.extraVictims ?? []) hiddenJail.add(ev.playerId);
    }
    if (pa) {
      for (const v of pa.victims) hiddenJail.add(v.playerId);
    }
    if (pp) {
      hiddenJail.add(pp.punisherId);
      for (const pr of pp.prisoners) hiddenJail.add(pr.playerId);
    }
    return this.alivePlayers().filter(
      (p) =>
        p.id !== hiddenFly &&
        p.id !== hiddenKick &&
        !hiddenJail.has(p.id) &&
        this.effectivePosition(p) === 10 &&
        p.isJailed
    );
  });

  readonly positionedJailedPlayers = computed(() => {
    const list = this.jailedPlayers();
    const count = list.length;
    const slots: [number, number][] =
      count <= 1
        ? [[50, 52]]
        : count === 2
          ? [
              [28, 52],
              [72, 52],
            ]
          : count === 3
            ? [
                [50, 27],
                [28, 74],
                [72, 74],
              ]
            : [
                [28, 27],
                [72, 27],
                [28, 74],
                [72, 74],
              ];
    return list.map((player, idx) => {
      const [leftPct, topPct] = slots[idx] ?? [50, 52];
      return { player, leftPct, topPct };
    });
  });

  readonly visitingPlayers = computed(() => {
    const hiddenFly = this.flyAnim()?.playerId ?? null;
    const hiddenKick = this.kickAnim()?.kickerId ?? null;
    const ja = this.jailAnim();
    const pa = this.pinballAnim();
    const pp = this.prisonPunishAnim();
    const hiddenJail = new Set<string>();
    if (ja) {
      hiddenJail.add(ja.playerId);
      for (const ev of ja.extraVictims ?? []) hiddenJail.add(ev.playerId);
    }
    if (pa) {
      for (const v of pa.victims) hiddenJail.add(v.playerId);
    }
    if (pp) {
      hiddenJail.add(pp.punisherId);
      for (const pr of pp.prisoners) hiddenJail.add(pr.playerId);
    }
    return this.alivePlayers().filter(
      (p) =>
        p.id !== hiddenFly &&
        p.id !== hiddenKick &&
        !hiddenJail.has(p.id) &&
        this.effectivePosition(p) === 10 &&
        !p.isJailed
    );
  });

  readonly inspectedCallout = computed(() => {
    const id = this.inspectedTileId();
    if (id === null) return null;

    const tile = getTileById(id);
    const { row, col } = getTileCoords(id);
    const prop = this.state().properties[id];
    const owner = prop ? this.state().players.find((p) => p.id === prop.ownerId) : null;

    const statusLabel = !prop
      ? 'Vô chủ'
      : prop.mortgaged
        ? 'Thế chấp'
        : prop.houses === 5
          ? 'Khách sạn'
          : prop.houses > 0
            ? `${prop.houses} nhà`
            : 'Đất trống';

    const headerBg = tile.colorGroup
      ? STREET_GROUP_COLORS[tile.colorGroup].bg
      : tile.type === 'transport'
        ? '#334155'
        : tile.type === 'supermarket'
          ? '#0D9488'
          : '#FDE68A';

    // Dynamic speech-bubble geometry: box ALWAYS stays inside the board, tail ALWAYS points at the exact tile!
    const tileCenterX = ((col - 0.5) / 11) * 100;
    const tileCenterY = ((row - 0.5) / 11) * 100;
    const widthPct = 56;
    const estHeightPct = 30;

    let leftPct: number | null = null;
    let rightPct: number | null = null;
    let topPct: number | null = null;
    let bottomPct: number | null = null;
    let tailLeftPct: number | null = null;
    let tailTopPct: number | null = null;
    let tailClass = '';

    if (row === 11) {
      // Bottom row -> box sits right above row 11, tail slides along bottom edge pointing DOWN at tile
      const boxLeft = Math.min(96 - widthPct, Math.max(4, tileCenterX - widthPct / 2));
      leftPct = boxLeft;
      bottomPct = 10.6;
      tailLeftPct = Math.min(90, Math.max(10, ((tileCenterX - boxLeft) / widthPct) * 100));
      tailClass = '-bottom-[8px] -translate-x-1/2 border-r-2 border-b-2';
    } else if (row === 1) {
      // Top row -> box sits right below row 1, tail slides along top edge pointing UP at tile
      const boxLeft = Math.min(96 - widthPct, Math.max(4, tileCenterX - widthPct / 2));
      leftPct = boxLeft;
      topPct = 10.6;
      tailLeftPct = Math.min(90, Math.max(10, ((tileCenterX - boxLeft) / widthPct) * 100));
      tailClass = '-top-[8px] -translate-x-1/2 border-l-2 border-t-2';
    } else if (col === 1) {
      // Left column -> box sits to the RIGHT of col 1, tail slides along left edge pointing LEFT at tile
      const boxTop = Math.min(88 - estHeightPct, Math.max(10, tileCenterY - estHeightPct / 2));
      leftPct = 10.6;
      topPct = boxTop;
      tailTopPct = Math.min(84, Math.max(16, ((tileCenterY - boxTop) / estHeightPct) * 100));
      tailClass = '-left-[8px] -translate-y-1/2 border-l-2 border-b-2';
    } else {
      // Right column -> box sits to the LEFT of col 11, tail slides along right edge pointing RIGHT at tile
      const boxTop = Math.min(88 - estHeightPct, Math.max(10, tileCenterY - estHeightPct / 2));
      rightPct = 10.6;
      topPct = boxTop;
      tailTopPct = Math.min(84, Math.max(16, ((tileCenterY - boxTop) / estHeightPct) * 100));
      tailClass = '-right-[8px] -translate-y-1/2 border-r-2 border-t-2';
    }

    const st = this.state();
    const myId = this.myPlayerId();
    const active = getActivePlayer(st);
    const isMyBuildWindow =
      st.status === 'playing' &&
      Boolean(myId) &&
      active?.id === myId &&
      st.phase === 'build_decision' &&
      st.pendingBuyTileId === id;

    return {
      tile,
      ownerName: owner?.name ?? 'Vô chủ',
      statusLabel,
      headerBg,
      isOwnedByMe: Boolean(prop && prop.ownerId === myId),
      canRequestBuyout: Boolean(
        this.canRequestBuyout() &&
          st.status === 'playing' &&
          prop &&
          prop.ownerId !== myId &&
          !owner?.bankrupt
      ),
      canBuildHere: isMyBuildWindow && canBuildHouse(st, myId, id),
      canMortgageHere: Boolean(myId) && canMortgageProperty(st, myId, id),
      mortgagePayout: Math.floor((tile.price ?? 0) * 0.5),
      widthPct,
      leftPct,
      rightPct,
      topPct,
      bottomPct,
      tailLeftPct,
      tailTopPct,
      tailClass,
    };
  });

  readonly anchoredChatBubbles = computed(() => {
    const bubbles = this.chatBubbles();
    const players = this.state().players;
    const posMap = this.displayPositions();

    return bubbles.map((b) => {
      const sender = players.find((p) => p.id === b.senderId && !p.bankrupt);
      let leftPct = 50;
      let topPct = 50;
      let colorHex = '#0369A1';

      if (sender) {
        const pos = posMap[sender.id] ?? sender.position;
        const { row, col } = getTileCoords(pos);
        leftPct = Math.min(82, Math.max(18, ((col - 0.5) / 11) * 100));
        topPct = Math.min(86, Math.max(14, ((row - 0.5) / 11) * 100));
        colorHex = getTokenColorDef(sender.tokenColor).darkHex;
      }

      return { ...b, leftPct, topPct, colorHex };
    });
  });

  readonly rethinkHint = computed(() => {
    const s = this.state();
    const myId = this.myPlayerId();
    if (
      s.status !== 'playing' ||
      s.phase !== 'turn_end' ||
      s.skippedBuyTileId === null ||
      s.skippedBuyTileId === undefined
    ) {
      return null;
    }
    const active = s.players[s.currentTurnIndex];
    const skippedProp = s.properties[s.skippedBuyTileId];
    const canReopenBuy = !skippedProp;
    const canReopenBuild = Boolean(
      skippedProp && skippedProp.ownerId === myId && canBuildHouse(s, myId, s.skippedBuyTileId)
    );
    if (!active || active.id !== myId || (!canReopenBuy && !canReopenBuild)) return null;

    const tileId = s.skippedBuyTileId;
    const { row, col } = getTileCoords(tileId);
    const tileCenterX = ((col - 0.5) / 11) * 100;
    const tileCenterY = ((row - 0.5) / 11) * 100;

    if (row === 11) {
      return {
        tileId,
        leftPct: Math.min(84, Math.max(16, tileCenterX)),
        rightPct: null as number | null,
        topPct: null as number | null,
        bottomPct: 10.8,
        transform: 'translateX(-50%)',
        tailClass: '-bottom-[6px] -translate-x-1/2 border-r-2 border-b-2',
        tailLeftPct: 50,
        tailTopPct: null as number | null,
      };
    }
    if (row === 1) {
      return {
        tileId,
        leftPct: Math.min(84, Math.max(16, tileCenterX)),
        rightPct: null as number | null,
        topPct: 10.8,
        bottomPct: null as number | null,
        transform: 'translateX(-50%)',
        tailClass: '-top-[6px] -translate-x-1/2 border-l-2 border-t-2',
        tailLeftPct: 50,
        tailTopPct: null as number | null,
      };
    }
    if (col === 1) {
      return {
        tileId,
        leftPct: 10.8,
        rightPct: null as number | null,
        topPct: Math.min(86, Math.max(14, tileCenterY)),
        bottomPct: null as number | null,
        transform: 'translateY(-50%)',
        tailClass: '-left-[6px] -translate-y-1/2 border-l-2 border-b-2',
        tailLeftPct: null as number | null,
        tailTopPct: 50,
      };
    }
    return {
      tileId,
      leftPct: null as number | null,
      rightPct: 10.8,
      topPct: Math.min(86, Math.max(14, tileCenterY)),
      bottomPct: null as number | null,
      transform: 'translateY(-50%)',
      tailClass: '-right-[6px] -translate-y-1/2 border-r-2 border-t-2',
      tailLeftPct: null as number | null,
      tailTopPct: 50,
    };
  });

  readonly positionedMoneyAnims = computed(() => {
    const clampX = (x: number) => Math.max(13, Math.min(87, x));
    const clampY = (y: number) => Math.max(7, Math.min(93, y));
    return this.moneyAnims().map((m) => {
      const fromC = getTileCoords(m.fromTileId);
      const fromX = clampX(((fromC.col - 0.5) / 11) * 100);
      const fromY = clampY(((fromC.row - 0.5) / 11) * 100);
      let toX: number | null = null;
      let toY: number | null = null;
      if (m.toTileId !== null) {
        const toC = getTileCoords(m.toTileId);
        toX = clampX(((toC.col - 0.5) / 11) * 100);
        toY = clampY(((toC.row - 0.5) / 11) * 100);
      }
      return { ...m, fromX, fromY, toX, toY };
    });
  });

  readonly positionedJailAnims = computed(() => {
    const ja = this.jailAnim();
    if (!ja) return [];
    const toC = getTileCoords(10);
    // Target exact center of the inner barred "TÙ" cell (top-right 72%x62% of Tile 10)
    const toX = ((toC.col - 0.5) / 11) * 100 + 1.3;
    const toY = ((toC.row - 0.5) / 11) * 100 - 1.4;
    const list = [
      { playerId: ja.playerId, fromPos: ja.fromTileId },
      ...(ja.extraVictims ?? []),
    ];
    return list.map((item, idx) => {
      const player = this.state().players.find((p) => p.id === item.playerId);
      const colorHex = player ? getTokenColorDef(player.tokenColor).hex : '#EF4444';
      const fromC = getTileCoords(item.fromPos);
      return {
        trackKey: `${ja.id}_${item.playerId}_${idx}`,
        colorHex,
        fromX: ((fromC.col - 0.5) / 11) * 100 + (idx % 2 === 0 ? 0 : 1.5),
        fromY: ((fromC.row - 0.5) / 11) * 100 + (idx % 2 === 0 ? 0 : -1.5),
        toX,
        toY,
      };
    });
  });

  readonly positionedFlyAnim = computed(() => {
    const fa = this.flyAnim();
    if (!fa) return null;
    const player = this.state().players.find((p) => p.id === fa.playerId);
    const isLux = this.luxuryPlayerId() === fa.playerId;
    const colorHex = isLux ? '#E2E8F0' : (player ? getTokenColorDef(player.tokenColor).hex : '#10B981');
    return {
      ...fa,
      colorHex,
    };
  });

  readonly positionedKickAnim = computed(() => {
    const ka = this.kickAnim();
    if (!ka) return null;
    const players = this.state().players;
    const kicker = players.find((p) => p.id === ka.kickerId);
    const isLuxKicker = this.luxuryPlayerId() === ka.kickerId;
    const colorHex = isLuxKicker ? '#E2E8F0' : (kicker ? getTokenColorDef(kicker.tokenColor).hex : '#F97316');
    const zoomedVictims = ka.zoomedVictims.map((v) => {
      const p = players.find((x) => x.id === v.playerId);
      return {
        ...v,
        colorHex: p ? getTokenColorDef(p.tokenColor).hex : '#2563EB',
      };
    });
    return {
      ...ka,
      colorHex,
      zoomedVictims,
    };
  });

  readonly positionedPinballAnim = computed(() => {
    const pa = this.pinballAnim();
    if (!pa) return null;
    const players = this.state().players;
    const victims = pa.victims.map((v) => {
      const p = players.find((x) => x.id === v.playerId);
      return {
        ...v,
        colorHex: p ? getTokenColorDef(p.tokenColor).hex : '#2563EB',
      };
    });
    return {
      ...pa,
      victims,
    };
  });

  readonly positionedTransformAnim = computed(() => {
    const ta = this.transformAnim();
    if (!ta) return null;
    const c = getTileCoords(ta.tileId);
    return {
      ...ta,
      xPct: ((c.col - 0.5) / 11) * 100,
      yPct: ((c.row - 0.5) / 11) * 100,
    };
  });

  readonly positionedPrisonPunishAnim = computed(() => {
    const pp = this.prisonPunishAnim();
    if (!pp) return null;
    const players = this.state().players;
    const punisher = players.find((p) => p.id === pp.punisherId);
    const isLux = this.luxuryPlayerId() === pp.punisherId;
    const punisherColorHex = isLux
      ? '#E2E8F0'
      : punisher
        ? getTokenColorDef(punisher.tokenColor).hex
        : '#F97316';
    const prisoners = pp.prisoners.map((pr) => {
      const p = players.find((x) => x.id === pr.playerId);
      return {
        ...pr,
        colorHex: p ? getTokenColorDef(p.tokenColor).hex : '#2563EB',
      };
    });
    return {
      ...pp,
      punisherColorHex,
      prisoners,
    };
  });

  onBoardTouchStart(e: TouchEvent): void {
    this.touchMoved = false;
    this.isMultiTouch = e.touches.length > 1;
  }

  onBoardTouchMove(e: TouchEvent): void {
    if (e.touches.length > 1) {
      this.isMultiTouch = true;
    } else {
      this.touchMoved = true;
    }
  }

  onBoardTouchEnd(e: TouchEvent): void {
    if (this.isMultiTouch || this.touchMoved || e.touches.length > 0 || e.changedTouches.length !== 1) {
      if (e.touches.length === 0) {
        this.isMultiTouch = false;
        this.touchMoved = false;
      }
      return;
    }
    const now = Date.now();
    if (now - this.lastTouchEndAt < 350) {
      e.preventDefault();
      const target = e.target as HTMLElement | null;
      const clickable = target?.closest('button, a') as HTMLElement | null;
      if (clickable) clickable.click();
    }
    this.lastTouchEndAt = now;
  }

  effectivePosition(p: MonopolyPlayer): number {
    return this.displayPositions()[p.id] ?? p.position;
  }

  playersAtTile(tileId: number): MonopolyPlayer[] {
    if (tileId === 10) return [];
    const hiddenFly = this.flyAnim()?.playerId ?? null;
    const ka = this.kickAnim();
    const pa = this.pinballAnim();
    const hiddenKick = ka?.kickerId ?? null;
    const hiddenVictims = new Set((ka?.zoomedVictims ?? []).map((v) => v.playerId));
    for (const v of pa?.victims ?? []) hiddenVictims.add(v.playerId);
    return this.alivePlayers().filter(
      (p) =>
        p.id !== hiddenFly &&
        p.id !== hiddenKick &&
        !hiddenVictims.has(p.id) &&
        this.effectivePosition(p) === tileId
    );
  }

  propertyOf(tileId: number) {
    return this.state().properties[tileId] ?? null;
  }

  groupColor(group: NonNullable<MonopolyTile['colorGroup']>): string {
    return STREET_GROUP_COLORS[group].bg;
  }

  ownerColorHex(ownerId: string): string {
    const owner = this.state().players.find((p) => p.id === ownerId);
    return owner ? getTokenColorDef(owner.tokenColor).hex : '#94A3B8';
  }

  tokenHex(p: MonopolyPlayer): string {
    if (this.luxuryPlayerId() === p.id) return '#E2E8F0';
    return getTokenColorDef(p.tokenColor).hex;
  }

  isCurrentTurnPawn(playerId: string): boolean {
    const s = this.state();
    if (s.status !== 'playing') return false;
    return s.players[s.currentTurnIndex]?.id === playerId;
  }

  houseArray(count: number): number[] {
    return Array.from({ length: count }, (_, i) => i);
  }

  money(val: number): string {
    return formatMonopolyMoney(val);
  }

  tileBgClass(tile: MonopolyTile): string {
    switch (tile.type) {
      case 'go':
        return 'bg-emerald-100';
      case 'jail':
        return 'bg-amber-100';
      case 'parking':
        return 'bg-sky-100';
      case 'goto_jail':
        return 'bg-rose-200';
      case 'chance':
        return 'bg-orange-100';
      case 'chest':
        return 'bg-sky-100';
      case 'tax':
        return 'bg-rose-100';
      default:
        return 'bg-white hover:bg-amber-50';
    }
  }
}
