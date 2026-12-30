import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Chess } from 'chess.js';
import { IdentityService } from '../../../../core/services/identity.service';
import { SoundService } from '../../../../core/services/sound.service';
import { BotDifficulty, pickChessBotMove } from '../../../chess/engine/chess-bot.engine';
import {
  DEFAULT_TIME_MS,
  INITIAL_CHESS_FEN,
  LastMove,
  computeCapturedFromFen,
  formatChessClock,
  getFenPositionKey,
  hasSufficientMaterialForMate,
} from '../../../chess/models/chess.models';
import { ChessPieceComponent } from '../../../chess/components/chess-piece/chess-piece.component';
import {
  CameraPreset,
  WarBoardMoveEvent,
  WarChessScene,
  WarChessStyleId,
  WarPromotionEvent,
} from '../../engine/war-chess-scene';

export type WarChessVisualStyle = WarChessStyleId;

interface VisualStyleOption {
  id: WarChessVisualStyle;
  name: string;
  icon: string;
  badge: string;
  description: string;
  available: boolean;
}

const VISUAL_STYLES: readonly VisualStyleOption[] = [
  {
    id: 'citadel-pbr',
    name: 'Thành Cổ Hoàng Hôn',
    icon: '🏰',
    badge: 'PBR • NÂNG CAO',
    description:
      'Đồ họa PBR: bầu trời hoàng hôn phản chiếu kim loại, bàn cờ đá cẩm thạch khung gỗ sồi khắc tọa độ, lửa đuốc động & đá thành cổ tự nhiên.',
    available: true,
  },
  {
    id: 'so-khai',
    name: 'Sơ Khai',
    icon: '🏛️',
    badge: 'BASELINE 3D',
    description: 'Bản gốc Thành Cổ đầu tiên — phong cách hình học mộc mạc, siêu nhẹ.',
    available: true,
  },
];

const DIFF_LABELS: Record<BotDifficulty, string> = {
  easy: 'Dễ',
  medium: 'Trung bình',
  hard: 'Khó',
};

@Component({
  selector: 'app-war-chess-room',
  standalone: true,
  imports: [RouterLink, ChessPieceComponent],
  template: `
    <div class="wc-room-shell w-full select-none">
      <!-- Slim top drag spacer ONLY on mobile landscape so user can swipe up to collapse Safari URL bar -->
      <div class="wc-landscape-spacer hidden items-center justify-center text-[10px] font-semibold text-slate-300/75">
        <span>↑ Vuốt nhẹ lên để ẩn thanh địa chỉ & chơi toàn màn hình</span>
      </div>

      <div class="wc-arena-viewport relative w-full overflow-hidden">
        <!-- 3D WebGL Canvas Mount (touch-none so tapping/dragging never scrolls page) -->
        <div #canvasHost class="absolute inset-0 h-full w-full touch-none"></div>

        <!-- TOP-RIGHT ONLY: Compact Turn/Clock Pill + Single Smooth Menu Button -->
        <div
          class="pointer-events-auto absolute top-2.5 right-2.5 sm:top-3.5 sm:right-3.5 z-30 flex items-center gap-1.5"
        >
          <!-- Live Match Info Pill (Turn + Clocks) -->
          <div class="pb-match-bar flex items-center gap-2 px-2.5 py-1.5 sm:px-3">
            <span
              class="text-[11px] sm:text-xs font-extrabold whitespace-nowrap"
              [class]="
                inCheck()
                  ? 'text-red-400 animate-pulse'
                  : gameOver()
                    ? 'text-amber-400'
                    : currentTurn() === playerColor()
                      ? 'text-sky-400'
                      : 'text-amber-300'
              "
            >
              {{ shortStatusText() }}
            </span>

            <span class="h-3.5 w-px bg-white/15"></span>

            <!-- Compact Clocks -->
            <div class="flex items-center gap-1.5 font-mono text-[11px] font-extrabold">
              <span
                class="rounded px-1.5 py-0.5"
                [class]="
                  currentTurn() === playerColor() && !gameOver()
                    ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/50'
                    : 'text-sub'
                "
                title="Giờ của bạn"
              >
                {{ playerColor() === 'w' ? '♔' : '♚' }}{{ formatClock(playerColor() === 'w' ? whiteTimeMs() : blackTimeMs()) }}
              </span>
              <span
                class="rounded px-1.5 py-0.5"
                [class]="
                  currentTurn() === botColor() && !gameOver()
                    ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/50'
                    : 'text-muted'
                "
                title="Giờ của Bot"
              >
                🤖{{ formatClock(botColor() === 'w' ? whiteTimeMs() : blackTimeMs()) }}
              </span>
            </div>
          </div>

          <!-- Single Menu Toggle Button -->
          <button
            type="button"
            (click)="toggleMenu()"
            [attr.aria-expanded]="menuOpen()"
            aria-label="Mở menu điều khiển"
            class="arena-btn arena-btn-sm !min-h-[38px] !w-[38px] !p-0 !bg-slate-900/75 !text-white !border-white/20 backdrop-blur-md hover:!bg-slate-800/90"
          >
            <span class="text-base leading-none transition-transform duration-200" [class.rotate-90]="menuOpen()">
              {{ menuOpen() ? '✕' : '☰' }}
            </span>
          </button>
        </div>

        <!-- Smooth Backdrop when Menu is Open -->
        <div
          (click)="menuOpen.set(false)"
          class="absolute inset-0 z-20 bg-slate-950/30 backdrop-blur-[2px] transition-opacity duration-200"
          [class]="menuOpen() ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'"
        ></div>

        <!-- Smooth Slide/Scale Menu Drawer (Top-Right) -->
        <aside
          class="wc-menu-panel arena-panel absolute top-14 right-2.5 sm:top-16 sm:right-3.5 z-30 w-[min(86vw,290px)] max-h-[calc(100%-74px)] overflow-y-auto p-3.5 space-y-3"
          [class.wc-menu-open]="menuOpen()"
        >
          <!-- Header & Back to Hub -->
          <div class="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
            <div class="flex items-center gap-2">
              <span class="text-base">⚔️</span>
              <div>
                <div class="font-display text-sm font-extrabold text-main leading-tight">
                  War Chess 3D
                </div>
                <div class="text-[11px] font-semibold text-muted">{{ statusText() }}</div>
              </div>
            </div>
            <a
              routerLink="/"
              (click)="sound.playClick()"
              class="arena-btn arena-btn-sm arena-btn-secondary !min-h-[32px] px-2.5 text-[11px]"
            >
              ← Sảnh
            </a>
          </div>

          <!-- Active Visual Style -->
          <div class="flex items-center justify-between rounded-xl bg-white/5 border border-white/10 px-3 py-2 text-xs">
            <span class="text-muted font-semibold">Phong cách 3D</span>
            <button
              type="button"
              (click)="openStylePicker()"
              class="font-extrabold text-amber-300 hover:underline"
            >
              {{ activeStyleName() }} ▾
            </button>
          </div>

          <!-- Bot Difficulty -->
          <div>
            <div class="text-[10px] font-extrabold uppercase tracking-wider text-muted mb-1.5">
              Độ khó Bot AI
            </div>
            <div class="grid grid-cols-3 gap-1.5">
              @for (lvl of difficulties; track lvl) {
                <button
                  type="button"
                  (click)="setDifficulty(lvl)"
                  class="rounded-xl py-1.5 text-xs font-bold transition border"
                  [class]="
                    difficulty() === lvl
                      ? 'bg-sky-500 border-sky-400 text-white shadow'
                      : 'bg-white/5 border-white/10 text-sub hover:bg-white/10'
                  "
                >
                  {{ diffLabel(lvl) }}
                </button>
              }
            </div>
          </div>

          <!-- Camera Presets + Action Cam -->
          <div>
            <div class="text-[10px] font-extrabold uppercase tracking-wider text-muted mb-1.5">
              Góc nhìn Camera
            </div>
            <div class="grid grid-cols-3 gap-1.5 mb-2">
              <button
                type="button"
                (click)="setCamera('tactical')"
                class="rounded-xl py-1.5 text-[11px] font-bold transition border"
                [class]="
                  cameraPreset() === 'tactical'
                    ? 'bg-amber-500 border-amber-400 text-slate-950'
                    : 'bg-white/5 border-white/10 text-sub hover:bg-white/10'
                "
              >
                🎥 Chiến thuật
              </button>
              <button
                type="button"
                (click)="setCamera('low')"
                class="rounded-xl py-1.5 text-[11px] font-bold transition border"
                [class]="
                  cameraPreset() === 'low'
                    ? 'bg-amber-500 border-amber-400 text-slate-950'
                    : 'bg-white/5 border-white/10 text-sub hover:bg-white/10'
                "
              >
                ⚔️ Cận cảnh
              </button>
              <button
                type="button"
                (click)="setCamera('top')"
                class="rounded-xl py-1.5 text-[11px] font-bold transition border"
                [class]="
                  cameraPreset() === 'top'
                    ? 'bg-amber-500 border-amber-400 text-slate-950'
                    : 'bg-white/5 border-white/10 text-sub hover:bg-white/10'
                "
              >
                🧭 Trên cao
              </button>
            </div>

            <button
              type="button"
              (click)="toggleActionCam()"
              class="w-full flex items-center justify-between rounded-xl px-3 py-2 text-xs font-bold border transition"
              [class]="
                actionCam()
                  ? 'bg-sky-500/20 border-sky-400/50 text-sky-300'
                  : 'bg-white/5 border-white/10 text-sub'
              "
            >
              <span>🎬 Action Cam (Zoom giao chiến)</span>
              <span class="font-mono text-[10px] uppercase">{{ actionCam() ? 'BẬT' : 'TẮT' }}</span>
            </button>
          </div>

          <!-- Match Actions -->
          <div class="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              (click)="undoMove(); menuOpen.set(false)"
              [disabled]="historyStack().length < 2 || botThinking()"
              class="arena-btn arena-btn-sm arena-btn-secondary !min-h-[36px] text-xs"
            >
              ↩️ Đi lại
            </button>
            <button
              type="button"
              (click)="swapColorAndRestart(); menuOpen.set(false)"
              [disabled]="botThinking()"
              class="arena-btn arena-btn-sm arena-btn-secondary !min-h-[36px] text-xs"
            >
              🔄 Đổi phe
            </button>
            <button
              type="button"
              (click)="restartMatch(); menuOpen.set(false)"
              class="arena-btn arena-btn-sm arena-btn-primary !min-h-[36px] col-span-2 text-xs"
            >
              ✨ Chơi ván mới
            </button>
          </div>

          <!-- Captured & Move History -->
          <div class="pt-2 border-t border-white/10">
            <div class="flex items-center justify-between mb-1.5">
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-muted">
                Lịch sử nước đi ({{ sanHistory().length }})
              </span>
            </div>
            <div class="max-h-32 overflow-y-auto rounded-xl bg-black/25 border border-white/10 p-2 font-mono text-xs space-y-0.5">
              @if (movePairs().length === 0) {
                <p class="py-2 text-center font-sans text-muted">Chưa có nước đi nào</p>
              } @else {
                @for (pair of movePairs(); track pair.turn) {
                  <div class="grid grid-cols-[24px_1fr_1fr] gap-1 px-1 py-0.5 rounded hover:bg-white/10">
                    <span class="text-muted">{{ pair.turn }}.</span>
                    <span class="font-bold text-main">{{ pair.white }}</span>
                    <span class="font-bold text-sub">{{ pair.black ?? '' }}</span>
                  </div>
                }
              }
            </div>
          </div>
        </aside>

        <!-- Invisible full-screen touch shield ONLY while holding camera button so 1st/2nd finger never scrolls page or hits other UI -->
        @if (camHoldActive()) {
          <div class="fixed inset-0 z-[25] touch-none select-none"></div>
        }

        <!-- BOTTOM-RIGHT: Small Hold-to-Orbit + 2nd-Finger-to-Zoom Camera Button -->
        <div class="pointer-events-auto absolute bottom-3 right-3 z-30 flex flex-col items-end gap-1.5">
          @if (camHoldActive()) {
            <div
              class="pointer-events-none rounded-full bg-slate-950/80 border border-amber-400/50 px-2.5 py-1 text-[10px] font-bold text-amber-300 backdrop-blur-md shadow-lg whitespace-nowrap"
            >
              {{ camZoomActive() ? '🔍 Đang zoom 2 ngón' : '🔄 Kéo để xoay • Chạm thêm ngón để zoom' }}
            </div>
          }
          <button
            type="button"
            (pointerdown)="onCamBtnPointerDown($event)"
            (touchstart)="$event.preventDefault()"
            (contextmenu)="$event.preventDefault()"
            (wheel)="onCamBtnWheel($event)"
            aria-label="Giữ và kéo để xoay camera, thêm 1 ngón tay để zoom"
            title="Giữ & kéo để xoay góc 3D (thêm ngón thứ 2 để zoom)"
            class="wc-cam-btn touch-none select-none flex h-12 w-12 items-center justify-center rounded-full border backdrop-blur-md shadow-xl transition-all duration-150"
            [class]="
              camHoldActive()
                ? 'scale-110 bg-amber-500/90 border-amber-200 text-slate-950 shadow-[0_0_24px_rgba(245,158,11,0.65)]'
                : 'bg-slate-900/70 border-white/25 text-white hover:bg-slate-800/85'
            "
          >
            <span class="text-lg leading-none pointer-events-none">🎥</span>
          </button>
        </div>

      <!-- Style Picker Modal (Shown on Entry to War Chess 3D) -->
      @if (showStylePicker()) {
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md">
          <div class="arena-panel animate-pop-in w-full max-w-md p-5">
            <div class="flex items-center justify-between gap-2 mb-3">
              <div>
                <span class="inline-block rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300 mb-1">
                  ⚔️ WAR CHESS 3D
                </span>
                <h2 class="font-display text-xl font-extrabold text-main">
                  Chọn phong cách đấu trường
                </h2>
              </div>
              <a
                routerLink="/"
                (click)="sound.playClick()"
                class="arena-btn arena-btn-sm arena-btn-secondary !min-h-[34px] px-3 text-xs"
              >
                ← Sảnh
              </a>
            </div>

            <div class="space-y-2.5 mb-4">
              @for (st of visualStyles; track st.id) {
                <button
                  type="button"
                  (click)="selectStyle(st.id)"
                  class="w-full text-left rounded-2xl border p-3.5 transition-all"
                  [class]="
                    visualStyle() === st.id
                      ? 'border-amber-400 bg-amber-500/15 shadow-[0_0_20px_rgba(245,158,11,0.2)]'
                      : 'border-white/10 bg-white/5 hover:bg-white/10'
                  "
                >
                  <div class="flex items-center justify-between gap-2 mb-1">
                    <span class="font-display text-base font-extrabold text-main">
                      {{ st.icon }} {{ st.name }}
                    </span>
                    <span class="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                      {{ st.badge }}
                    </span>
                  </div>
                  <p class="text-xs text-sub leading-relaxed">{{ st.description }}</p>
                </button>
              }
            </div>

            <button
              type="button"
              (click)="confirmStyleAndPlay()"
              class="arena-btn arena-btn-primary w-full text-sm font-extrabold"
            >
              ⚔️ Vào trận với phong cách {{ activeStyleName() }}
            </button>
          </div>
        </div>
      }

      <!-- Pawn Promotion Modal -->
      @if (pendingPromotion(); as promo) {
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
          <div class="arena-panel animate-pop-in w-full max-w-xs p-5 text-center">
            <h3 class="font-display text-lg font-extrabold text-main mb-3">
              ⚔️ Chọn chiến binh phong cấp
            </h3>
            <div class="grid grid-cols-4 gap-2">
              @for (piece of promoPieces; track piece) {
                <button
                  type="button"
                  (click)="confirmPromotion(piece)"
                  class="arena-btn arena-btn-secondary flex h-16 items-center justify-center p-2"
                >
                  <app-chess-piece [type]="piece" [color]="promo.color" />
                </button>
              }
            </div>
          </div>
        </div>
      }
      </div>
    </div>
  `,
  styles: [
    `
      .wc-room-shell {
        height: 100dvh;
        overflow: hidden;
        display: flex;
        flex-direction: column;
      }

      .wc-arena-viewport {
        flex: 1;
        min-height: 0;
        height: 100%;
      }

      .wc-menu-panel {
        transform-origin: top right;
        opacity: 0;
        transform: translateY(-8px) scale(0.95);
        pointer-events: none;
        transition:
          opacity 200ms cubic-bezier(0.22, 1, 0.36, 1),
          transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
      }

      .wc-menu-panel.wc-menu-open {
        opacity: 1;
        transform: translateY(0) scale(1);
        pointer-events: auto;
      }

      .wc-cam-btn {
        touch-action: none;
        -webkit-user-select: none;
        user-select: none;
        -webkit-touch-callout: none;
      }

      /* Mobile Landscape: 1-screen full 100lvh arena + slim top strip to swipe up & collapse Safari URL bar */
      @media (max-height: 559px) and (orientation: landscape) {
        .wc-room-shell {
          height: auto;
          min-height: 0;
          overflow: visible;
        }

        .wc-landscape-spacer {
          display: flex;
          height: 36px;
          background: linear-gradient(180deg, #0b1120 0%, #162033 100%);
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
        }

        .wc-arena-viewport {
          flex: none;
          height: 100lvh;
          min-height: 340px;
        }
      }
    `,
  ],
})
export class WarChessRoomComponent implements AfterViewInit, OnDestroy {
  @ViewChild('canvasHost', { static: true }) canvasHost!: ElementRef<HTMLDivElement>;

  private readonly identity = inject(IdentityService);
  readonly sound = inject(SoundService);

  private warScene: WarChessScene | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private clockInterval: ReturnType<typeof setInterval> | null = null;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private lastTickAt = Date.now();

  readonly visualStyles = VISUAL_STYLES;
  readonly visualStyle = signal<WarChessVisualStyle>('citadel-pbr');
  readonly showStylePicker = signal<boolean>(true);
  readonly activeStyleName = computed(
    () => this.visualStyles.find((s) => s.id === this.visualStyle())?.name ?? 'Thành Cổ Hoàng Hôn'
  );
  private mountedStyle: WarChessVisualStyle | null = null;

  readonly difficulties: BotDifficulty[] = ['easy', 'medium', 'hard'];
  readonly promoPieces: ('q' | 'r' | 'b' | 'n')[] = ['q', 'r', 'b', 'n'];

  readonly difficulty = signal<BotDifficulty>('medium');
  readonly playerColor = signal<'w' | 'b'>('w');
  readonly cameraPreset = signal<CameraPreset>('tactical');
  readonly actionCam = signal<boolean>(true);
  readonly menuOpen = signal<boolean>(false);
  readonly camHoldActive = signal<boolean>(false);
  readonly camZoomActive = signal<boolean>(false);

  // Hold-to-orbit + 2nd-finger-to-zoom pointer state
  private primaryCamPointerId: number | null = null;
  private readonly camPointers = new Map<number, { x: number; y: number }>();
  private prevPinchDist: number | null = null;
  private prevBodyTouchAction = '';
  private prevHtmlOverscroll = '';
  private readonly onWindowPointerDownBound = (e: PointerEvent) => this.onWindowPointerDown(e);
  private readonly onWindowPointerMoveBound = (e: PointerEvent) => this.onWindowPointerMove(e);
  private readonly onWindowPointerUpBound = (e: PointerEvent) => this.onWindowPointerUp(e);
  private readonly onWindowTouchMoveBlockBound = (e: TouchEvent) => {
    if (this.camHoldActive()) {
      e.preventDefault();
    }
  };

  readonly fen = signal<string>(INITIAL_CHESS_FEN);
  readonly lastMove = signal<LastMove | null>(null);
  readonly sanHistory = signal<string[]>([]);
  readonly positionKeyHistory = signal<string[]>([getFenPositionKey(INITIAL_CHESS_FEN)]);
  readonly historyStack = signal<
    { fen: string; lastMove: LastMove | null; sanLen: number; posLen: number }[]
  >([]);
  readonly botThinking = signal<boolean>(false);
  readonly pendingPromotion = signal<WarPromotionEvent | null>(null);
  readonly whiteTimeMs = signal<number>(DEFAULT_TIME_MS);
  readonly blackTimeMs = signal<number>(DEFAULT_TIME_MS);
  readonly timeoutResult = signal<'w' | 'b' | 'draw' | null>(null);

  readonly botColor = computed<'w' | 'b'>(() => (this.playerColor() === 'w' ? 'b' : 'w'));
  readonly playerName = computed(() => this.identity.player()?.name ?? 'Chỉ huy');

  private readonly chess = computed(() => new Chess(this.fen()));
  readonly currentTurn = computed<'w' | 'b'>(() => this.chess().turn());
  readonly inCheck = computed(() => this.chess().inCheck());

  readonly positionCounts = computed(() => {
    const map = new Map<string, number>();
    for (const key of this.positionKeyHistory()) {
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  });

  readonly isThreefoldDraw = computed(() => {
    const key = getFenPositionKey(this.fen());
    return (this.positionCounts().get(key) ?? 0) >= 3;
  });

  readonly gameOver = computed(
    () => this.timeoutResult() !== null || this.isThreefoldDraw() || this.chess().isGameOver()
  );

  readonly captured = computed(() => computeCapturedFromFen(this.fen()));
  readonly topCaptured = computed(() =>
    this.botColor() === 'w' ? this.captured().byWhite : this.captured().byBlack
  );
  readonly bottomCaptured = computed(() =>
    this.playerColor() === 'w' ? this.captured().byWhite : this.captured().byBlack
  );

  readonly movePairs = computed(() => {
    const list = this.sanHistory();
    const pairs: { turn: number; white: string; black?: string }[] = [];
    for (let i = 0; i < list.length; i += 2) {
      pairs.push({ turn: i / 2 + 1, white: list[i], black: list[i + 1] });
    }
    return pairs;
  });

  readonly shortStatusText = computed(() => {
    const tr = this.timeoutResult();
    if (tr === 'draw') return '🤝 Hòa giờ';
    if (tr) return tr === this.playerColor() ? '🏆 Bạn thắng!' : '⏱️ Hết giờ';
    const c = this.chess();
    if (c.isCheckmate()) {
      const winner = c.turn() === 'w' ? 'b' : 'w';
      return winner === this.playerColor() ? '🏆 Chiến thắng!' : '💀 Thua cuộc';
    }
    if (c.isStalemate() || this.isThreefoldDraw() || c.isInsufficientMaterial() || c.isDraw()) {
      return '🤝 Hòa cờ';
    }
    if (c.inCheck()) {
      return c.turn() === this.playerColor() ? '⚠️ BỊ CHIẾU!' : '⚡ CHIẾU!';
    }
    return c.turn() === this.playerColor() ? 'Lượt của bạn' : 'Lượt Bot...';
  });

  readonly statusText = computed(() => {
    const tr = this.timeoutResult();
    if (tr === 'draw') return '🤝 Hết giờ — Hòa (Không đủ quân)!';
    if (tr) return tr === this.playerColor() ? '🏆 Bot hết giờ — Bạn thắng!' : '⏱️ Hết giờ — Bot thắng!';
    const c = this.chess();
    if (c.isCheckmate()) {
      const winner = c.turn() === 'w' ? 'b' : 'w';
      return winner === this.playerColor() ? '🏆 CHIẾU HẾT! Bạn toàn thắng!' : '💀 Chiếu hết! Bot thắng!';
    }
    if (c.isStalemate()) return '🤝 Hòa cờ (Hết nước đi)!';
    if (this.isThreefoldDraw() || c.isThreefoldRepetition()) return '🤝 Hòa cờ (Lặp 3 lần)!';
    if (c.isInsufficientMaterial()) return '🤝 Hòa cờ (Không đủ lực lượng)!';
    if (c.isDraw()) return '🤝 Ván đấu hòa!';
    if (c.inCheck()) {
      return c.turn() === this.playerColor() ? '⚠️ VUA ĐANG BỊ CHIẾU!' : '⚡ Đang chiếu tướng Bot!';
    }
    return c.turn() === this.playerColor() ? 'Lượt đi của bạn' : 'Bot đang dàn quân...';
  });

  ngAfterViewInit(): void {
    this.mountScene(this.visualStyle());

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.warScene?.resize());
      this.resizeObserver.observe(this.canvasHost.nativeElement);
    }

    this.startClock();
    this.scheduleBotIfNeeded();
  }

  private mountScene(style: WarChessVisualStyle): void {
    if (this.mountedStyle === style && this.warScene) return;
    this.endCameraHold();
    this.warScene?.dispose();
    this.warScene = new WarChessScene(this.canvasHost.nativeElement, style);
    this.mountedStyle = style;

    this.warScene.setAllowedColor(this.playerColor());
    this.warScene.setFlipped(this.playerColor() === 'b');
    this.warScene.setActionCam(this.actionCam());
    this.warScene.audio.setEnabled(this.sound.enabled());
    this.warScene.onMoveSelected = (ev) => this.onPlayerMove(ev);
    this.warScene.onPromotionRequired = (ev) => this.pendingPromotion.set(ev);

    // Sync current board & camera state seamlessly if switching style mid-match
    if (this.fen() !== INITIAL_CHESS_FEN) {
      this.warScene.updatePosition(this.fen(), this.lastMove());
    }
    this.warScene.applyCameraPreset(this.cameraPreset(), true);
    this.warScene.setInteractive(!this.gameOver() && !this.botThinking());
  }

  ngOnDestroy(): void {
    this.endCameraHold();
    if (this.clockInterval) clearInterval(this.clockInterval);
    if (this.botTimer) clearTimeout(this.botTimer);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.warScene?.dispose();
    this.warScene = null;
  }

  toggleMenu(): void {
    this.sound.playClick();
    this.menuOpen.update((v) => !v);
  }

  selectStyle(style: WarChessVisualStyle): void {
    this.sound.playClick();
    this.visualStyle.set(style);
  }

  openStylePicker(): void {
    this.sound.playClick();
    this.menuOpen.set(false);
    this.showStylePicker.set(true);
  }

  confirmStyleAndPlay(): void {
    this.sound.playClick();
    this.mountScene(this.visualStyle());
    this.showStylePicker.set(false);
  }

  // --- Dedicated Camera Hold-to-Orbit + 2nd-Finger-to-Zoom ---

  onCamBtnPointerDown(e: PointerEvent): void {
    e.preventDefault();
    e.stopPropagation();
    this.menuOpen.set(false);
    try {
      (e.currentTarget as HTMLElement | null)?.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
    this.primaryCamPointerId = e.pointerId;
    this.camPointers.clear();
    this.camPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.prevPinchDist = null;
    this.camHoldActive.set(true);
    this.camZoomActive.set(false);
    this.warScene?.setCameraHoldLock(true);

    // Freeze Safari page scroll & rubber-band bounce while holding camera button
    this.prevBodyTouchAction = document.body.style.touchAction;
    this.prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    document.body.style.touchAction = 'none';
    document.documentElement.style.overscrollBehavior = 'none';

    window.addEventListener('pointerdown', this.onWindowPointerDownBound, { passive: false });
    window.addEventListener('pointermove', this.onWindowPointerMoveBound, { passive: false });
    window.addEventListener('pointerup', this.onWindowPointerUpBound);
    window.addEventListener('pointercancel', this.onWindowPointerUpBound);
    window.addEventListener('touchmove', this.onWindowTouchMoveBlockBound, { passive: false });
  }

  onCamBtnWheel(e: WheelEvent): void {
    e.preventDefault();
    this.warScene?.zoomBy(e.deltaY * 0.012);
  }

  private onWindowPointerDown(e: PointerEvent): void {
    if (!this.camHoldActive() || e.pointerId === this.primaryCamPointerId) return;
    e.preventDefault();
    this.camPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.camPointers.size >= 2) {
      this.prevPinchDist = this.getTwoPointerDistance();
      this.camZoomActive.set(true);
    }
  }

  private onWindowPointerMove(e: PointerEvent): void {
    if (!this.camHoldActive() || !this.camPointers.has(e.pointerId)) return;
    e.preventDefault();

    const prev = this.camPointers.get(e.pointerId)!;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    this.camPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.camPointers.size >= 2) {
      const dist = this.getTwoPointerDistance();
      if (this.prevPinchDist !== null) {
        const deltaDist = dist - this.prevPinchDist;
        this.warScene?.zoomBy(-deltaDist * 0.04);
      }
      this.prevPinchDist = dist;
    } else if (e.pointerId === this.primaryCamPointerId) {
      this.warScene?.orbitBy(-dx * 0.0085, -dy * 0.0065);
    }
  }

  private onWindowPointerUp(e: PointerEvent): void {
    if (!this.camHoldActive()) return;
    this.camPointers.delete(e.pointerId);

    if (e.pointerId === this.primaryCamPointerId) {
      this.endCameraHold();
      return;
    }

    if (this.camPointers.size < 2) {
      this.prevPinchDist = null;
      this.camZoomActive.set(false);
    }
  }

  private getTwoPointerDistance(): number {
    const pts = Array.from(this.camPointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  private endCameraHold(): void {
    const wasActive = this.camHoldActive();
    this.primaryCamPointerId = null;
    this.camPointers.clear();
    this.prevPinchDist = null;
    this.camHoldActive.set(false);
    this.camZoomActive.set(false);
    this.warScene?.setCameraHoldLock(false);
    if (wasActive) {
      document.body.style.touchAction = this.prevBodyTouchAction;
      document.documentElement.style.overscrollBehavior = this.prevHtmlOverscroll;
    }
    window.removeEventListener('pointerdown', this.onWindowPointerDownBound);
    window.removeEventListener('pointermove', this.onWindowPointerMoveBound);
    window.removeEventListener('pointerup', this.onWindowPointerUpBound);
    window.removeEventListener('pointercancel', this.onWindowPointerUpBound);
    window.removeEventListener('touchmove', this.onWindowTouchMoveBlockBound);
  }

  diffLabel(d: BotDifficulty): string {
    return DIFF_LABELS[d];
  }

  formatClock(ms: number): string {
    return formatChessClock(ms);
  }

  setDifficulty(d: BotDifficulty): void {
    this.sound.playClick();
    this.difficulty.set(d);
  }

  setCamera(preset: CameraPreset): void {
    this.sound.playClick();
    this.cameraPreset.set(preset);
    this.warScene?.applyCameraPreset(preset, false);
  }

  toggleActionCam(): void {
    this.sound.playClick();
    const next = !this.actionCam();
    this.actionCam.set(next);
    this.warScene?.setActionCam(next);
  }

  onPlayerMove(ev: WarBoardMoveEvent, promotion?: 'q' | 'r' | 'b' | 'n'): void {
    if (this.gameOver() || this.botThinking()) return;
    const c = new Chess(this.fen());
    if (c.turn() !== this.playerColor()) return;

    const prevSnap = {
      fen: this.fen(),
      lastMove: this.lastMove(),
      sanLen: this.sanHistory().length,
      posLen: this.positionKeyHistory().length,
    };
    const move = c.move({ from: ev.from, to: ev.to, promotion: promotion ?? 'q' });
    if (!move) return;

    this.historyStack.update((s) => [...s, prevSnap]);
    this.applyMoveResult(c, move.from, move.to, move.san, Boolean(move.captured));
    this.scheduleBotIfNeeded();
  }

  confirmPromotion(piece: 'q' | 'r' | 'b' | 'n'): void {
    const promo = this.pendingPromotion();
    this.pendingPromotion.set(null);
    if (!promo) return;
    this.onPlayerMove({ from: promo.from, to: promo.to }, piece);
  }

  undoMove(): void {
    if (this.botThinking()) return;
    const stack = this.historyStack();
    if (stack.length < 2) return;
    this.sound.playClick();
    const target = stack[stack.length - 2];
    this.historyStack.set(stack.slice(0, stack.length - 2));
    this.timeoutResult.set(null);
    this.fen.set(target.fen);
    this.lastMove.set(target.lastMove);
    this.sanHistory.update((s) => s.slice(0, target.sanLen));
    this.positionKeyHistory.update((p) => p.slice(0, target.posLen));
    this.warScene?.updatePosition(target.fen, target.lastMove);
    this.warScene?.setInteractive(!this.gameOver());
    this.lastTickAt = Date.now();
  }

  swapColorAndRestart(): void {
    this.sound.playClick();
    const nextColor = this.playerColor() === 'w' ? 'b' : 'w';
    this.playerColor.set(nextColor);
    this.warScene?.setAllowedColor(nextColor);
    this.warScene?.setFlipped(nextColor === 'b');
    this.restartMatch();
  }

  restartMatch(): void {
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    this.sound.playClick();
    this.botThinking.set(false);
    this.pendingPromotion.set(null);
    this.timeoutResult.set(null);
    this.fen.set(INITIAL_CHESS_FEN);
    this.lastMove.set(null);
    this.sanHistory.set([]);
    this.positionKeyHistory.set([getFenPositionKey(INITIAL_CHESS_FEN)]);
    this.historyStack.set([]);
    this.whiteTimeMs.set(DEFAULT_TIME_MS);
    this.blackTimeMs.set(DEFAULT_TIME_MS);
    this.lastTickAt = Date.now();
    this.warScene?.updatePosition(INITIAL_CHESS_FEN, null);
    this.warScene?.setInteractive(true);
    this.scheduleBotIfNeeded();
  }

  private scheduleBotIfNeeded(): void {
    if (this.gameOver()) {
      this.warScene?.setInteractive(false);
      return;
    }
    if (this.currentTurn() !== this.botColor()) {
      this.warScene?.setInteractive(true);
      return;
    }

    this.botThinking.set(true);
    this.warScene?.setInteractive(false);
    // Give capture duel animation enough room to play out before bot replies
    const delayMs = 950;
    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      if (this.gameOver()) {
        this.botThinking.set(false);
        return;
      }
      const prevSnap = {
        fen: this.fen(),
        lastMove: this.lastMove(),
        sanLen: this.sanHistory().length,
        posLen: this.positionKeyHistory().length,
      };
      const best = pickChessBotMove(this.fen(), this.difficulty(), this.positionCounts());
      this.botThinking.set(false);
      if (!best) return;

      const c = new Chess(this.fen());
      const applied = c.move({ from: best.from, to: best.to, promotion: best.promotion ?? 'q' });
      if (!applied) return;

      this.historyStack.update((s) => [...s, prevSnap]);
      this.applyMoveResult(c, applied.from, applied.to, applied.san, Boolean(applied.captured));
      this.warScene?.setInteractive(!this.gameOver());
    }, delayMs);
  }

  private applyMoveResult(
    c: Chess,
    from: string,
    to: string,
    san: string,
    _isCapture: boolean
  ): void {
    const nextFen = c.fen();
    const moveObj = { from, to };
    this.fen.set(nextFen);
    this.lastMove.set(moveObj);
    this.sanHistory.update((s) => [...s, san]);
    this.positionKeyHistory.update((p) => [...p, getFenPositionKey(nextFen)]);
    this.warScene?.updatePosition(nextFen, moveObj);

    if (c.isCheckmate()) {
      const winner = c.turn() === 'w' ? 'b' : 'w';
      this.sound.playGameOver(winner === this.playerColor());
      this.warScene?.setInteractive(false);
    } else if (this.isThreefoldDraw() || c.isDraw()) {
      this.sound.playGameOver(false);
      this.warScene?.setInteractive(false);
    }
  }

  private startClock(): void {
    this.lastTickAt = Date.now();
    this.clockInterval = setInterval(() => {
      const now = Date.now();
      const elapsed = now - this.lastTickAt;
      this.lastTickAt = now;
      if (this.gameOver() || this.sanHistory().length === 0 || this.pendingPromotion() !== null) {
        return;
      }

      if (this.currentTurn() === 'w') {
        const next = Math.max(0, this.whiteTimeMs() - elapsed);
        this.whiteTimeMs.set(next);
        if (next === 0) {
          const blackCanMate = hasSufficientMaterialForMate(this.fen(), 'black');
          this.timeoutResult.set(blackCanMate ? 'b' : 'draw');
          this.sound.playGameOver(blackCanMate && this.playerColor() === 'b');
          this.warScene?.setInteractive(false);
        }
      } else {
        const next = Math.max(0, this.blackTimeMs() - elapsed);
        this.blackTimeMs.set(next);
        if (next === 0) {
          const whiteCanMate = hasSufficientMaterialForMate(this.fen(), 'white');
          this.timeoutResult.set(whiteCanMate ? 'w' : 'draw');
          this.sound.playGameOver(whiteCanMate && this.playerColor() === 'w');
          this.warScene?.setInteractive(false);
        }
      }
    }, 250);
  }
}
