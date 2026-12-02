import { Component, ElementRef, computed, effect, input, output, viewChild } from '@angular/core';
import { MONOPOLY_TILES, STREET_GROUP_COLORS, getTileById } from './monopoly.data';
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
    <!-- Clean Square 11x11 Tabletop Board (Zero overflow, Zero diamond clipping!) -->
    <div class="relative mx-auto flex w-full items-center justify-center py-1">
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
                    class="ml-auto flex h-[60%] w-[64%] flex-col items-center justify-center rounded-[3px] border border-slate-900 bg-orange-200/95 px-0.5"
                    style="background-image: repeating-linear-gradient(90deg, transparent, transparent 4px, rgba(15,23,42,0.22) 4px, rgba(15,23,42,0.22) 5px);"
                  >
                    <span class="text-[5.5px] sm:text-[6.5px] font-black leading-none text-slate-900 bg-orange-100/90 px-0.5 rounded-xs">
                      TRONG TÙ
                    </span>
                    <div class="mt-0.5 flex flex-wrap items-center justify-center gap-0.5">
                      @for (p of jailedPlayers(); track p.id) {
                        <span
                          class="inline-block h-3 w-3 sm:h-4 sm:w-4"
                          [class.animate-mono-hop]="hoppingPlayerId() === p.id"
                        >
                          <svg viewBox="0 0 24 24" class="h-full w-full drop-shadow-[0_1.5px_0_rgba(15,23,42,0.7)]">
                            <circle cx="12" cy="7" r="4.5" [attr.fill]="tokenHex(p)" stroke="#0F172A" stroke-width="2" />
                            <path d="M5 20c0-4.2 3.1-7.5 7-7.5s7 3.3 7 7.5H5z" [attr.fill]="tokenHex(p)" stroke="#0F172A" stroke-width="2" />
                          </svg>
                        </span>
                      }
                    </div>
                  </div>

                  <div class="flex items-center justify-between px-0.5">
                    <span class="text-[5px] sm:text-[6px] font-black leading-none text-slate-700">
                      THĂM TÙ
                    </span>
                    <div class="flex items-center gap-0.5">
                      @for (p of visitingPlayers(); track p.id) {
                        <span
                          class="inline-block h-3 w-3 sm:h-4 sm:w-4"
                          [class.animate-mono-hop]="hoppingPlayerId() === p.id"
                        >
                          <svg viewBox="0 0 24 24" class="h-full w-full drop-shadow-[0_1.5px_0_rgba(15,23,42,0.7)]">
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

                <!-- Bright Glowing Owner Strip / Mortgaged Label -->
                @if (propertyOf(item.tile.id); as prop) {
                  <div
                    class="relative flex h-[19%] w-full shrink-0 items-center justify-center overflow-hidden border-t-[1.5px] border-white/80"
                    [style.background-color]="ownerColorHex(prop.ownerId)"
                    [style.box-shadow]="
                      'inset 0 2px 3px rgba(255,255,255,0.85), 0 0 8px ' + ownerColorHex(prop.ownerId)
                    "
                  >
                    <span
                      class="pointer-events-none absolute inset-x-0 top-0 h-[45%] bg-gradient-to-b from-white/55 to-transparent"
                    ></span>
                    @if (prop.mortgaged) {
                      <span class="relative z-10 text-[5px] font-black uppercase text-white bg-slate-900/85 px-0.5 rounded-xs leading-none">
                        TC
                      </span>
                    }
                  </div>
                }

                <!-- Players Standing on This Tile -->
                @if (playersAtTile(item.tile.id).length > 0) {
                  <div
                    class="pointer-events-none absolute inset-0 z-20 flex flex-wrap items-center justify-center gap-0.5 p-0.5"
                  >
                    @for (p of playersAtTile(item.tile.id); track p.id) {
                      <span
                        class="relative inline-flex h-4 w-4 sm:h-5 sm:w-5 items-center justify-center"
                        [class.animate-mono-hop]="hoppingPlayerId() === p.id"
                      >
                        <svg viewBox="0 0 24 24" class="h-full w-full drop-shadow-[0_2px_0_rgba(15,23,42,0.75)]">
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

          <!-- Center Court (Clean upright controls) -->
          <div
            class="col-start-2 col-end-11 row-start-2 row-end-11 flex items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-[#FFFBEB] via-[#FEF3C7]/70 to-[#DCFCE7]/75 p-2"
          >
            <div class="flex w-full max-w-[260px] flex-col items-center justify-center gap-2 text-center">
              <!-- Match Clock + Phase Timer -->
              <div class="flex items-center justify-center gap-1.5">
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

              <!-- Highlighted Active Turn / Auction Leader Pill -->
              @if (centerHighlight(); as hl) {
                <div
                  class="flex max-w-[248px] flex-wrap items-center justify-center gap-1 rounded-2xl border-2 border-slate-900 px-2.5 py-1 text-[11px] sm:text-xs font-black text-slate-950 shadow-[0_0_14px_rgba(250,204,21,0.85),0_2px_0_#0F172A]"
                  [style.background-color]="hl.bgHex"
                >
                  <span class="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wide text-slate-700">
                    {{ hl.prefix }}:
                  </span>
                  <span class="inline-flex items-center gap-1 rounded-lg border border-slate-900 bg-white px-1.5 py-0.5 shadow-[0_0_8px_rgba(250,204,21,0.65)]">
                    <span
                      class="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-900"
                      [style.background-color]="hl.colorHex"
                    ></span>
                    <span class="max-w-[115px] truncate font-black text-slate-950">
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

              <!-- 2 Cartoon 3D Pipped Dice (Face 1 = Red Dot!) -->
              <div class="flex items-center justify-center gap-3 my-0.5">
                @for (val of displayedDice(); track $index) {
                  <div
                    class="relative flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl border-[2.5px] border-slate-900 bg-gradient-to-br from-white via-[#FFFDF7] to-slate-200/80 shadow-[0_4px_0_#0F172A,inset_0_2px_3px_rgba(255,255,255,0.95)]"
                    [class.animate-mono-dice-shake]="isDiceRolling()"
                    [class.animate-mono-dice-land]="diceJustLanded()"
                    [attr.aria-label]="'Xúc xắc ' + val"
                  >
                    <svg viewBox="0 0 48 48" class="h-full w-full p-1" aria-hidden="true">
                      <!-- Subtle inner rounded bevel -->
                      <rect
                        x="3"
                        y="3"
                        width="42"
                        height="42"
                        rx="9"
                        fill="none"
                        stroke="rgba(15,23,42,0.08)"
                        stroke-width="1.5"
                      />
                      @for (pip of dicePips(val); track $index) {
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
                  </div>
                }
              </div>

              <!-- Main Action Button -->
              @if (canTapRoll()) {
                <button
                  type="button"
                  (click)="rollTap.emit()"
                  class="mono-candy-btn min-h-[44px] sm:min-h-[48px] w-full max-w-[205px] rounded-full bg-gradient-to-b from-amber-300 to-orange-400 text-sm sm:text-base font-black text-slate-950"
                >
                  @if (spamTapActive()) {
                    <span>BẤM TIẾP! ({{ spamTapCount() }})</span>
                  } @else if (state().phase === 'utility_card_roll') {
                    <span>GIEO TÍNH TIỀN</span>
                  } @else {
                    <span>ĐỔ XÚC XẮC</span>
                  }
                </button>
                @if (spamTapActive()) {
                  <div class="w-full max-w-[175px] h-2 rounded-full border border-slate-900 bg-white overflow-hidden">
                    <div
                      class="h-full bg-emerald-500 transition-all duration-100"
                      [style.width.%]="spamTapProgressPercent()"
                    ></div>
                  </div>
                }
              } @else if (canEndTurn()) {
                <button
                  type="button"
                  (click)="endTurnTap.emit()"
                  class="mono-candy-btn min-h-[44px] w-full max-w-[195px] rounded-full bg-emerald-400 text-sm sm:text-base font-black text-slate-950"
                >
                  KẾT THÚC LƯỢT
                </button>
              } @else {
                <div
                  class="rounded-xl border-2 border-slate-900/35 bg-white/90 px-3 py-1.5 text-xs font-extrabold text-slate-800"
                >
                  {{ centerStatusHint() }}
                </div>
              }

              <!-- Scrollable Event History Box (Newest on Top, Compact Colored Pawn Chips, Hidden Scrollbar) -->
              <div
                #eventHistoryBox
                class="mono-hide-scrollbar mt-2 sm:mt-3 w-full max-w-[275px] sm:max-w-[305px] max-h-[76px] sm:max-h-[120px] overflow-y-auto overscroll-contain rounded-xl border-2 border-slate-900/25 bg-white/90 px-2 py-1.5 text-left shadow-inner space-y-1"
              >
                @for (entry of eventHistoryItems(); track $index; let first = $first) {
                  <div
                    class="rounded-lg px-1.5 py-0.5 text-[10px] sm:text-[11px] leading-snug font-semibold transition-colors"
                    [class]="
                      first
                        ? 'bg-amber-100/90 text-slate-950 border border-amber-400/70'
                        : 'text-slate-700'
                    "
                  >
                    @for (seg of entry; track $index) {
                      @if (seg.playerColorHex) {
                        <span
                          class="inline-flex items-center justify-center rounded-md border border-slate-900/50 px-1 py-0.5 mx-0.5 align-middle"
                          [style.background-color]="seg.playerLightBg"
                          [title]="seg.playerName"
                        >
                          <svg viewBox="0 0 24 24" class="h-3 w-3 shrink-0" aria-hidden="true">
                            <circle cx="12" cy="7" r="4.5" [attr.fill]="seg.playerColorHex" stroke="#0F172A" stroke-width="2" />
                            <path d="M5 20c0-4.2 3.1-7.5 7-7.5s7 3.3 7 7.5H5z" [attr.fill]="seg.playerColorHex" stroke="#0F172A" stroke-width="2" />
                          </svg>
                        </span>
                      } @else if (seg.boldCard) {
                        <strong class="font-black text-slate-950">{{ seg.text }}</strong>
                      } @else {
                        <span>{{ seg.text }}</span>
                      }
                    }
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
                <div class="pt-1" (click)="$event.stopPropagation()">
                  <button
                    type="button"
                    (click)="calloutClosed.emit(); manageOwnedClicked.emit(callout.tile.id)"
                    class="mono-candy-btn mono-candy-btn-sm w-full bg-violet-300 text-[11px] text-slate-950"
                  >
                    Xây nhà / Thế chấp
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
        </div>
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

  readonly rollTap = output<void>();
  readonly endTurnTap = output<void>();
  readonly tileSelected = output<number>();
  readonly calloutClosed = output<void>();
  readonly manageOwnedClicked = output<number>();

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
          prefix: 'Đấu giá dẫn đầu',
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
    const def = getTokenColorDef(active.tokenColor);

    const prefixMap: Record<string, string> = {
      await_roll: 'Lượt thảy xúc xắc',
      utility_card_roll: 'Gieo tính tiền',
      buy_decision: 'Đang chọn mua',
      card_reveal: 'Vừa rút thẻ',
      debt_resolution: 'Đang xoay tiền',
      turn_end: 'Lượt của',
    };

    return {
      prefix: prefixMap[s.phase] ?? 'Lượt của',
      name: active.name,
      amount: null as string | null,
      colorHex: def.hex,
      bgHex: def.lightBg,
    };
  });

  readonly eventHistoryBox = viewChild<ElementRef<HTMLDivElement>>('eventHistoryBox');

  constructor() {
    effect(() => {
      // Auto-scroll history box to the top (newest event) whenever eventHistoryItems updates
      this.eventHistoryItems();
      const el = this.eventHistoryBox()?.nativeElement;
      if (el) {
        queueMicrotask(() => {
          el.scrollTop = 0;
        });
      }
    });
  }

  readonly eventHistoryItems = computed(() => {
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
        // Strip trailing price clauses so entries stay compact on 1 line
        .replace(/\s*\(Giá\s+[^)]+\)\.?/gi, '')
        .replace(/\s*với giá\s+[0-9a-zA-Ztr]+\.?/gi, '')
        .replace(/\s*\([+-]?[0-9a-zA-Ztr]+\)\.?$/gi, '')
        .replace(/:\s*-[0-9a-zA-Ztr]+\.?$/gi, '')
        .replace(/\s+tiền thuê tại\s+/gi, ' thuê ')
        .replace(/\.$/, '')
        .trim();

    return rawLog.map((rawMsg) => {
      const msg = compactText(rawMsg);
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
          const def = getTokenColorDef(player.tokenColor);
          segments.push({
            text: '',
            playerName: player.name,
            playerColorHex: def.hex,
            playerLightBg: def.lightBg,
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
    });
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

  readonly jailedPlayers = computed(() =>
    this.alivePlayers().filter((p) => this.effectivePosition(p) === 10 && p.isJailed)
  );

  readonly visitingPlayers = computed(() =>
    this.alivePlayers().filter((p) => this.effectivePosition(p) === 10 && !p.isJailed)
  );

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

    return {
      tile,
      ownerName: owner?.name ?? 'Vô chủ',
      statusLabel,
      headerBg,
      isOwnedByMe: Boolean(prop && prop.ownerId === this.myPlayerId()),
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

  effectivePosition(p: MonopolyPlayer): number {
    return this.displayPositions()[p.id] ?? p.position;
  }

  playersAtTile(tileId: number): MonopolyPlayer[] {
    if (tileId === 10) return [];
    return this.alivePlayers().filter((p) => this.effectivePosition(p) === tileId);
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
    return getTokenColorDef(p.tokenColor).hex;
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
