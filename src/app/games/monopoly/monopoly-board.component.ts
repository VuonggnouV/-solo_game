import { Component, computed, input, output } from '@angular/core';
import { MONOPOLY_TILES, STREET_GROUP_COLORS } from './monopoly.data';
import {
  MonopolyGameState,
  MonopolyPlayer,
  MonopolyTile,
  formatMonopolyMoney,
  getTokenColorDef,
} from './monopoly.models';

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

@Component({
  selector: 'app-monopoly-board',
  standalone: true,
  template: `
    <!-- True 3D Isometric Diamond Tabletop (ZingPlay style) on BOTH Mobile & PC -->
    <div
      class="mono-iso-stage relative mx-auto flex w-full items-center justify-center overflow-visible"
      [class]="compactLandscape() ? 'h-[min(80dvw,340px)]' : 'h-[min(84vw,350px)] sm:h-[430px] lg:h-[490px]'"
    >
      <!-- 3D Tilted Diamond Board Plane -->
      <div
        class="mono-iso-board relative aspect-square w-[min(98vw,460px)] sm:w-[540px] lg:w-[610px] rounded-[24px] border-[3.5px] border-slate-900 bg-[#FFFBEB] p-1.5"
      >
        <div
          class="grid h-full w-full grid-cols-[repeat(11,minmax(0,1fr))] grid-rows-[repeat(11,minmax(0,1fr))] gap-[2px] rounded-2xl bg-slate-900/18 p-[2px]"
        >
          <!-- 40 Perimeter Tiles -->
          @for (item of boardLayout; track item.tile.id) {
            <button
              type="button"
              (click)="tileSelected.emit(item.tile.id)"
              [style.grid-row]="item.gridRow"
              [style.grid-column]="item.gridCol"
              [title]="item.tile.name"
              class="relative flex min-h-0 min-w-0 flex-col justify-between overflow-hidden rounded-[6px] border border-slate-900/80 text-center transition-colors focus:outline-none cursor-pointer"
              [class]="tileBgClass(item.tile)"
            >
              <!-- Street Color Header Band -->
              @if (item.tile.type === 'street' && item.tile.colorGroup) {
                <div
                  class="flex h-[25%] w-full items-center justify-center gap-[2px] border-b border-slate-900/60 px-0.5"
                  [style.background-color]="groupColor(item.tile.colorGroup)"
                >
                  @if (propertyOf(item.tile.id); as prop) {
                    @if (prop.houses === 5) {
                      <span
                        class="h-[72%] w-[52%] rounded-[2px] border border-slate-900 bg-rose-500 shadow-xs"
                        title="Khách sạn"
                      ></span>
                    } @else if (prop.houses > 0) {
                      @for (h of houseArray(prop.houses); track h) {
                        <span
                          class="h-[68%] w-[18%] rounded-[1.5px] border border-slate-900 bg-emerald-400"
                          title="Nhà"
                        ></span>
                      }
                    }
                  }
                </div>
              } @else if (item.tile.type === 'transport') {
                <div class="h-[18%] w-full border-b border-slate-900/50 bg-slate-700"></div>
              } @else if (item.tile.type === 'supermarket') {
                <div class="h-[18%] w-full border-b border-slate-900/50 bg-teal-600"></div>
              }

              <!-- Tile 10 Special Split: Thăm tù (outer) vs Trong tù (inner barred cell) -->
              @if (item.tile.id === 10) {
                <div class="relative flex h-full w-full flex-col justify-between p-[2px]">
                  <div
                    class="ml-auto flex h-[62%] w-[64%] flex-col items-center justify-center rounded-[4px] border border-slate-900 bg-orange-200/95 px-0.5"
                    style="background-image: repeating-linear-gradient(90deg, transparent, transparent 4px, rgba(15,23,42,0.22) 4px, rgba(15,23,42,0.22) 5px);"
                  >
                    <span class="text-[6px] sm:text-[7px] font-black leading-none text-slate-900 bg-orange-100/90 px-0.5 rounded-xs">
                      TRONG TÙ
                    </span>
                    <div class="mt-0.5 flex flex-wrap items-center justify-center gap-0.5">
                      @for (p of jailedPlayers(); track p.id) {
                        <span
                          class="inline-block h-3.5 w-3.5 sm:h-4 sm:w-4"
                          [class.animate-mono-hop]="hoppingPlayerId() === p.id"
                        >
                          <svg viewBox="0 0 24 24" class="h-full w-full drop-shadow-[0_2px_0_rgba(15,23,42,0.75)]">
                            <circle cx="12" cy="7" r="4.5" [attr.fill]="tokenHex(p)" stroke="#0F172A" stroke-width="2" />
                            <path d="M5 20c0-4.2 3.1-7.5 7-7.5s7 3.3 7 7.5H5z" [attr.fill]="tokenHex(p)" stroke="#0F172A" stroke-width="2" />
                          </svg>
                        </span>
                      }
                    </div>
                  </div>

                  <div class="flex items-center justify-between px-0.5">
                    <span class="text-[5.5px] sm:text-[6.5px] font-black leading-none text-slate-700">
                      THĂM TÙ
                    </span>
                    <div class="flex items-center gap-0.5">
                      @for (p of visitingPlayers(); track p.id) {
                        <span
                          class="inline-block h-3.5 w-3.5 sm:h-4 sm:w-4"
                          [class.animate-mono-hop]="hoppingPlayerId() === p.id"
                        >
                          <svg viewBox="0 0 24 24" class="h-full w-full drop-shadow-[0_2px_0_rgba(15,23,42,0.75)]">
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
                <div class="flex flex-1 flex-col items-center justify-center px-[2px] leading-tight">
                  <span class="line-clamp-2 text-[6.5px] sm:text-[8px] font-extrabold text-slate-900">
                    {{ item.tile.shortName }}
                  </span>
                  @if (item.tile.price) {
                    <span class="mt-[1px] font-mono text-[6px] sm:text-[7.5px] font-black text-slate-600">
                      {{ money(item.tile.price) }}
                    </span>
                  } @else if (item.tile.taxAmount) {
                    <span class="mt-[1px] font-mono text-[6px] sm:text-[7.5px] font-black text-rose-700">
                      -{{ money(item.tile.taxAmount) }}
                    </span>
                  } @else if (item.tile.type === 'go') {
                    <span class="mt-[1px] font-mono text-[6px] sm:text-[7.5px] font-black text-emerald-700">
                      +200k
                    </span>
                  }
                </div>

                <!-- Owner Strip / Mortgaged Label -->
                @if (propertyOf(item.tile.id); as prop) {
                  <div
                    class="flex h-[15%] w-full items-center justify-center border-t border-slate-900/50"
                    [style.background-color]="ownerColorHex(prop.ownerId)"
                  >
                    @if (prop.mortgaged) {
                      <span class="text-[5px] font-black uppercase text-white bg-slate-900/85 px-0.5 rounded-xs leading-none">
                        TC
                      </span>
                    }
                  </div>
                }

                <!-- Players Standing on This Tile (SVG Cartoon Pawns) -->
                @if (playersAtTile(item.tile.id).length > 0) {
                  <div
                    class="pointer-events-none absolute inset-0 z-20 flex flex-wrap items-center justify-center gap-0.5 p-0.5"
                  >
                    @for (p of playersAtTile(item.tile.id); track p.id) {
                      <span
                        class="relative inline-flex h-4 w-4 sm:h-5 sm:w-5 items-center justify-center"
                        [class.animate-mono-hop]="hoppingPlayerId() === p.id"
                      >
                        <svg
                          viewBox="0 0 24 24"
                          class="h-full w-full drop-shadow-[0_2px_0_rgba(15,23,42,0.75)]"
                        >
                          <circle
                            cx="12"
                            cy="7"
                            r="4.5"
                            [attr.fill]="tokenHex(p)"
                            stroke="#0F172A"
                            stroke-width="2"
                          />
                          <path
                            d="M5 20c0-4.2 3.1-7.5 7-7.5s7 3.3 7 7.5H5z"
                            [attr.fill]="tokenHex(p)"
                            stroke="#0F172A"
                            stroke-width="2"
                          />
                        </svg>
                      </span>
                    }
                  </div>
                }
              }
            </button>
          }

          <!-- Center 3D Court Surface (Watermark inside the tilted plane) -->
          <div
            class="col-start-2 col-end-11 row-start-2 row-end-11 flex items-center justify-center rounded-xl bg-gradient-to-br from-[#FFFBEB] via-[#FEF3C7]/75 to-[#D1FAE5]/75 border-2 border-slate-900/15"
          >
            <span class="-rotate-45 select-none text-lg sm:text-2xl font-black tracking-[0.22em] text-slate-900/10 uppercase">
              QUY NHƠN
            </span>
          </div>
        </div>
      </div>

      <!-- Upright Floating Center Controls Overlay (Flat to Camera, Ultra-Crisp & Easy to Tap!) -->
      <div
        class="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
      >
        <div
          class="pointer-events-auto flex w-[205px] sm:w-[255px] flex-col items-center justify-center gap-1.5 sm:gap-2 text-center"
        >
          <!-- Match Clock + Phase Timer -->
          <div class="flex items-center justify-center gap-1.5">
            <span
              class="rounded-xl border-2 border-slate-900 bg-white/95 px-2.5 py-0.5 font-mono text-[11px] sm:text-xs font-black text-slate-900 shadow-[0_2px_0_#0F172A]"
            >
              Trận {{ matchClockText() }}
            </span>
            @if (phaseCountdownSec() !== null && state().status === 'playing') {
              <span
                class="rounded-xl border-2 border-slate-900 px-2 py-0.5 font-mono text-[11px] sm:text-xs font-black shadow-[0_2px_0_#0F172A]"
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

          <!-- 2 Cartoon 3D Dice -->
          <div class="flex items-center justify-center gap-2.5">
            @for (val of displayedDice(); track $index) {
              <div
                class="flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-2xl border-[2.5px] border-slate-900 bg-white font-mono text-lg sm:text-2xl font-black text-slate-900 shadow-[0_4px_0_#0F172A]"
                [class.animate-mono-dice-shake]="isDiceRolling()"
                [class.animate-mono-dice-land]="diceJustLanded()"
              >
                {{ isDiceRolling() ? val : val }}
              </div>
            }
          </div>

          <!-- Main Action Button -->
          @if (canTapRoll()) {
            <button
              type="button"
              (click)="rollTap.emit()"
              class="mono-candy-btn min-h-[42px] sm:min-h-[48px] w-full max-w-[185px] sm:max-w-[210px] rounded-full bg-gradient-to-b from-amber-300 to-orange-400 text-xs sm:text-base font-black text-slate-950"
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
              <div class="w-full max-w-[160px] h-2 rounded-full border border-slate-900 bg-white overflow-hidden">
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
              class="mono-candy-btn min-h-[42px] sm:min-h-[46px] w-full max-w-[185px] rounded-full bg-emerald-400 text-xs sm:text-sm font-black text-slate-950"
            >
              KẾT THÚC LƯỢT
            </button>
          } @else {
            <div
              class="rounded-xl border-2 border-slate-900/40 bg-white/92 px-2.5 py-1 text-[11px] sm:text-xs font-extrabold text-slate-800 shadow-xs"
            >
              {{ centerStatusHint() }}
            </div>
          }

          <!-- 1-Line Clean Event Ticker -->
          <p
            class="line-clamp-2 max-w-[200px] sm:max-w-[245px] rounded-lg bg-white/92 px-2 py-0.5 text-[10px] sm:text-xs font-extrabold text-slate-800 border border-slate-900/25 shadow-xs"
          >
            {{ state().lastMessage }}
          </p>
        </div>
      </div>
    </div>
  `,
})
export class MonopolyBoardComponent {
  readonly state = input.required<MonopolyGameState>();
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

  readonly rollTap = output<void>();
  readonly endTurnTap = output<void>();
  readonly tileSelected = output<number>();

  readonly boardLayout = BOARD_LAYOUT;

  readonly alivePlayers = computed(() => this.state().players.filter((p) => !p.bankrupt));

  readonly jailedPlayers = computed(() =>
    this.alivePlayers().filter((p) => this.effectivePosition(p) === 10 && p.isJailed)
  );

  readonly visitingPlayers = computed(() =>
    this.alivePlayers().filter((p) => this.effectivePosition(p) === 10 && !p.isJailed)
  );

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
