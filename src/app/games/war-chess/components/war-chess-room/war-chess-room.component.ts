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
  WarPromotionEvent,
} from '../../engine/war-chess-scene';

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
        <!-- 3D WebGL Canvas Mount (touch-none so 3D orbit never scrolls page) -->
        <div #canvasHost class="absolute inset-0 h-full w-full touch-none"></div>

      <!-- Top Floating Glass HUD -->
      <div
        class="pointer-events-none absolute top-2 left-2 right-2 sm:top-3 sm:left-3 sm:right-3 z-20 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2"
      >
        <!-- Left: Back + Title + Status -->
        <div class="pointer-events-auto flex flex-wrap items-center gap-1.5 sm:gap-2">
          <a
            routerLink="/"
            (click)="sound.playClick()"
            class="arena-btn arena-btn-sm !min-h-[34px] sm:!min-h-[38px] !bg-slate-900/75 !text-white !border-white/20 px-2.5 sm:px-3 text-xs backdrop-blur-md hover:!bg-slate-800/90"
          >
            <span>←</span>
            <span class="hidden sm:inline">Sảnh</span>
          </a>

          <div class="pb-match-bar flex items-center gap-1.5 sm:gap-2 px-2.5 py-1 sm:px-3 sm:py-1.5">
            <span class="text-sm sm:text-base leading-none">⚔️</span>
            <span class="hidden sm:inline font-display text-sm font-extrabold text-main">
              WAR CHESS 3D
            </span>
            <span class="hidden sm:inline h-3.5 w-px bg-white/15"></span>
            <span
              class="text-[11px] sm:text-xs font-bold"
              [class]="
                inCheck()
                  ? 'text-red-400 animate-pulse'
                  : gameOver()
                    ? 'text-amber-400'
                    : 'text-sky-400'
              "
            >
              {{ statusText() }}
            </span>
          </div>
        </div>

        <!-- Right: Difficulty + Camera Presets + Toggles -->
        <div class="pointer-events-auto flex flex-wrap items-center gap-1 sm:gap-1.5">
          <!-- Bot Difficulty -->
          <div class="pb-match-bar hidden md:flex items-center gap-1 p-1">
            @for (lvl of difficulties; track lvl) {
              <button
                type="button"
                (click)="setDifficulty(lvl)"
                class="rounded-full px-2.5 py-1 text-[11px] font-bold transition"
                [class]="
                  difficulty() === lvl
                    ? 'bg-sky-500 text-white shadow'
                    : 'text-sub hover:bg-white/10'
                "
              >
                {{ diffLabel(lvl) }}
              </button>
            }
          </div>

          <!-- Camera Presets -->
          <div class="pb-match-bar flex items-center gap-0.5 sm:gap-1 p-0.5 sm:p-1">
            <button
              type="button"
              (click)="setCamera('tactical')"
              class="rounded-full px-2 sm:px-2.5 py-1 text-[10px] sm:text-[11px] font-bold transition"
              [class]="cameraPreset() === 'tactical' ? 'bg-amber-500 text-slate-950' : 'text-sub hover:bg-white/10'"
              title="Góc nhìn chiến thuật"
            >
              🎥<span class="hidden sm:inline"> Chiến thuật</span>
            </button>
            <button
              type="button"
              (click)="setCamera('low')"
              class="rounded-full px-2 sm:px-2.5 py-1 text-[10px] sm:text-[11px] font-bold transition"
              [class]="cameraPreset() === 'low' ? 'bg-amber-500 text-slate-950' : 'text-sub hover:bg-white/10'"
              title="Góc thấp điện ảnh"
            >
              ⚔️<span class="hidden sm:inline"> Cận cảnh</span>
            </button>
            <button
              type="button"
              (click)="setCamera('top')"
              class="rounded-full px-2 sm:px-2.5 py-1 text-[10px] sm:text-[11px] font-bold transition"
              [class]="cameraPreset() === 'top' ? 'bg-amber-500 text-slate-950' : 'text-sub hover:bg-white/10'"
              title="Góc nhìn từ trên"
            >
              🧭<span class="hidden sm:inline"> Trên cao</span>
            </button>
          </div>

          <!-- Action Cam Toggle -->
          <button
            type="button"
            (click)="toggleActionCam()"
            class="arena-btn arena-btn-sm !min-h-[34px] sm:!min-h-[38px] px-2 sm:px-2.5 text-xs"
            [class]="actionCam() ? 'arena-btn-primary' : 'arena-btn-secondary'"
            title="Tự động zoom cận cảnh khi 2 quân giao chiến"
          >
            <span>🎬</span>
            <span class="hidden sm:inline">Action Cam</span>
          </button>
        </div>
      </div>

      <!-- Bottom-Left Floating Clocks & Captured Material -->
      <div
        class="pointer-events-none absolute bottom-14 sm:bottom-3 left-2 sm:left-3 z-20 flex flex-row sm:flex-col gap-1.5 max-w-[calc(100vw-16px)] sm:max-w-[260px]"
      >
        <!-- Bot Bar -->
        <div class="pointer-events-auto pb-match-bar flex items-center justify-between gap-2 sm:gap-3 px-2.5 py-1 sm:px-3 sm:py-1.5">
          <div class="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <span class="text-sm sm:text-base">{{ botColor() === 'w' ? '♔' : '♚' }}</span>
            <div class="min-w-0">
              <div class="truncate text-[11px] sm:text-xs font-extrabold text-main">
                Bot
              </div>
              <div class="hidden sm:flex items-center gap-0.5 min-h-[14px]">
                @for (p of topCaptured(); track $index) {
                  <span class="inline-block h-3.5 w-3.5">
                    <app-chess-piece [type]="p" [color]="playerColor()" />
                  </span>
                }
              </div>
            </div>
          </div>
          <span
            class="arena-clock rounded-lg px-1.5 sm:px-2 py-0.5 text-[11px] sm:text-xs font-extrabold"
            [class]="currentTurn() === botColor() && !gameOver() ? '!border-amber-400 !text-amber-400' : ''"
          >
            {{ formatClock(botColor() === 'w' ? whiteTimeMs() : blackTimeMs()) }}
          </span>
        </div>

        <!-- Player Bar -->
        <div class="pointer-events-auto pb-match-bar flex items-center justify-between gap-2 sm:gap-3 px-2.5 py-1 sm:px-3 sm:py-1.5">
          <div class="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <span class="text-sm sm:text-base">{{ playerColor() === 'w' ? '♔' : '♚' }}</span>
            <div class="min-w-0">
              <div class="truncate text-[11px] sm:text-xs font-extrabold text-main">
                {{ playerName() }}
              </div>
              <div class="hidden sm:flex items-center gap-0.5 min-h-[14px]">
                @for (p of bottomCaptured(); track $index) {
                  <span class="inline-block h-3.5 w-3.5">
                    <app-chess-piece [type]="p" [color]="botColor()" />
                  </span>
                }
              </div>
            </div>
          </div>
          <span
            class="arena-clock rounded-lg px-1.5 sm:px-2 py-0.5 text-[11px] sm:text-xs font-extrabold"
            [class]="currentTurn() === playerColor() && !gameOver() ? '!border-sky-400 !text-sky-400' : ''"
          >
            {{ formatClock(playerColor() === 'w' ? whiteTimeMs() : blackTimeMs()) }}
          </span>
        </div>
      </div>

      <!-- Bottom-Right Floating Controls -->
      <div
        class="pointer-events-auto absolute bottom-2 sm:bottom-3 left-2 right-2 sm:left-auto sm:right-3 z-20 flex flex-wrap items-center justify-between sm:justify-end gap-1.5"
      >
        <button
          type="button"
          (click)="undoMove()"
          [disabled]="historyStack().length < 2 || botThinking()"
          class="arena-btn arena-btn-sm !min-h-[36px] arena-btn-secondary px-2.5 sm:px-3 text-xs"
        >
          ↩️ Đi lại
        </button>
        <button
          type="button"
          (click)="swapColorAndRestart()"
          [disabled]="botThinking()"
          class="arena-btn arena-btn-sm !min-h-[36px] arena-btn-secondary px-2.5 sm:px-3 text-xs"
        >
          🔄 Đổi phe
        </button>
        <button
          type="button"
          (click)="restartMatch()"
          class="arena-btn arena-btn-sm !min-h-[36px] arena-btn-primary px-2.5 sm:px-3 text-xs"
        >
          ✨ Ván mới
        </button>
        <button
          type="button"
          (click)="showHistory.update((v) => !v)"
          class="arena-btn arena-btn-sm !min-h-[36px] arena-btn-secondary px-2.5 sm:px-3 text-xs"
        >
          📜 {{ sanHistory().length }}
        </button>
      </div>

      <!-- Optional Floating Move History Drawer -->
      @if (showHistory()) {
        <div
          class="arena-panel animate-pop-in absolute bottom-16 right-3 z-20 w-56 p-3"
        >
          <div class="flex items-center justify-between mb-1.5">
            <span class="text-[11px] font-extrabold uppercase tracking-wider text-muted">
              Lịch sử nước đi
            </span>
            <button
              type="button"
              (click)="showHistory.set(false)"
              class="text-xs text-muted hover:text-main"
            >
              ✕
            </button>
          </div>
          <div class="max-h-48 overflow-y-auto font-mono text-xs space-y-1">
            @if (movePairs().length === 0) {
              <p class="py-3 text-center font-sans text-muted">Chưa có nước đi</p>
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
      }

      <!-- Subtle Controls Hint (top-center bottom) -->
      <div
        class="pointer-events-none hidden lg:flex absolute bottom-3 left-1/2 -translate-x-1/2 z-10 rounded-full bg-slate-950/55 border border-white/10 px-3 py-1 text-[11px] font-semibold text-slate-200/80 backdrop-blur-md"
      >
        Kéo chuột để xoay góc 3D • Cuộn để zoom • Bấm quân để điều binh
      </div>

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

  readonly difficulties: BotDifficulty[] = ['easy', 'medium', 'hard'];
  readonly promoPieces: ('q' | 'r' | 'b' | 'n')[] = ['q', 'r', 'b', 'n'];

  readonly difficulty = signal<BotDifficulty>('medium');
  readonly playerColor = signal<'w' | 'b'>('w');
  readonly cameraPreset = signal<CameraPreset>('tactical');
  readonly actionCam = signal<boolean>(true);
  readonly showHistory = signal<boolean>(false);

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
    this.warScene = new WarChessScene(this.canvasHost.nativeElement);
    this.warScene.setAllowedColor(this.playerColor());
    this.warScene.setFlipped(this.playerColor() === 'b');
    this.warScene.setActionCam(this.actionCam());
    this.warScene.audio.setEnabled(this.sound.enabled());

    this.warScene.onMoveSelected = (ev) => this.onPlayerMove(ev);
    this.warScene.onPromotionRequired = (ev) => this.pendingPromotion.set(ev);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.warScene?.resize());
      this.resizeObserver.observe(this.canvasHost.nativeElement);
    }

    this.startClock();
    this.scheduleBotIfNeeded();
  }

  ngOnDestroy(): void {
    if (this.clockInterval) clearInterval(this.clockInterval);
    if (this.botTimer) clearTimeout(this.botTimer);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.warScene?.dispose();
    this.warScene = null;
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
