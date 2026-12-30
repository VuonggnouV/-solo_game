import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Chess } from 'chess.js';
import { IdentityService } from '../../../../core/services/identity.service';
import { SoundService } from '../../../../core/services/sound.service';
import { BotDifficulty, pickChessBotMove } from '../../engine/chess-bot.engine';
import {
  DEFAULT_TIME_MS,
  INITIAL_CHESS_FEN,
  LastMove,
  computeCapturedFromFen,
  formatChessClock,
  getFenPositionKey,
  hasSufficientMaterialForMate,
} from '../../models/chess.models';
import {
  BoardMoveEvent,
  ChessBoardComponent,
  PromotionRequestEvent,
} from '../chess-board/chess-board.component';
import { ChessPieceComponent } from '../chess-piece/chess-piece.component';

const DIFFICULTY_META: Record<BotDifficulty, { label: string; botName: string; badge: string }> = {
  easy: { label: 'Dễ', botName: 'Bot Tập Sự', badge: 'bg-emerald-500/15 border-emerald-500/50 text-emerald-500' },
  medium: { label: 'Trung bình', botName: 'Bot Kỳ Thủ', badge: 'bg-amber-500/15 border-amber-500/50 text-amber-500' },
  hard: { label: 'Khó', botName: 'Bot Đại Kiện Tướng', badge: 'bg-rose-500/15 border-rose-500/50 text-rose-500' },
};

@Component({
  selector: 'app-chess-bot-room',
  standalone: true,
  imports: [RouterLink, ChessBoardComponent, ChessPieceComponent],
  template: `
    <div class="mx-auto w-full max-w-6xl px-2 py-1.5 pb-4 sm:px-5 sm:py-4">
      <!-- Top HUD -->
      <div class="arena-panel mb-2.5 flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 sm:px-3.5 sm:py-2">
        <div class="flex items-center gap-1.5 sm:gap-2">
          <a
            routerLink="/chess"
            (click)="sound.playClick()"
            class="arena-btn arena-btn-sm arena-btn-secondary px-2.5 text-xs sm:text-sm"
          >
            <span>←</span>
            <span>Sảnh</span>
          </a>
          <span
            class="inline-flex items-center gap-1 rounded-lg border-2 px-2.5 py-1 text-xs font-extrabold"
            [class]="difficultyMeta().badge"
          >
            <span>🤖</span>
            <span>{{ difficultyMeta().botName }}</span>
          </span>
        </div>

        <div class="flex items-center gap-1.5">
          @for (lvl of difficulties; track lvl) {
            <button
              type="button"
              (click)="setDifficulty(lvl)"
              class="arena-btn arena-btn-sm px-2.5 text-xs"
              [class]="difficulty() === lvl ? 'arena-btn-primary' : 'arena-btn-secondary'"
            >
              {{ diffLabel(lvl) }}
            </button>
          }
        </div>
      </div>

      <!-- Main Layout -->
      <div class="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_310px] lg:items-start">
        <!-- Board Column -->
        <div class="mx-auto w-full max-w-[min(94vw,620px)]">
          <!-- Opponent (Bot) Bar -->
          <div class="arena-panel mb-2 flex items-center justify-between gap-2 px-3 py-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2 border-slate-500/30 bg-slate-500/10 text-base">
                🤖
              </span>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="truncate text-sm font-extrabold text-main">
                    {{ difficultyMeta().botName }} ({{ botColor() === 'w' ? 'Trắng' : 'Đen' }})
                  </span>
                  @if (botThinking()) {
                    <span class="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-500 animate-pulse">
                      ĐANG NGHĨ...
                    </span>
                  }
                </div>
                <div class="flex items-center gap-0.5 text-xs text-muted min-h-[16px]">
                  @for (p of topCaptured(); track $index) {
                    <span class="inline-block h-3.5 w-3.5">
                      <app-chess-piece [type]="p" [color]="playerColor()" />
                    </span>
                  }
                </div>
              </div>
            </div>
            <span
              class="rounded-xl border-2 px-2.5 py-1 font-mono text-sm sm:text-base font-extrabold"
              [class]="
                currentTurn() === botColor() && !gameOver()
                  ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                  : 'border-slate-500/30 text-muted'
              "
            >
              {{ formatClock(botColor() === 'w' ? whiteTimeMs() : blackTimeMs()) }}
            </span>
          </div>

          <!-- Chess Board -->
          <app-chess-board
            [fen]="fen()"
            [flipped]="playerColor() === 'b'"
            [interactive]="!gameOver() && !botThinking()"
            [allowedColor]="playerColor()"
            [lastMove]="lastMove()"
            (moveSelected)="onPlayerMove($event)"
            (promotionRequired)="pendingPromotion.set($event)"
          />

          <!-- Player Bar -->
          <div class="arena-panel mt-2 flex items-center justify-between gap-2 px-3 py-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2 border-cyan-500/40 bg-cyan-500/15 text-base">
                {{ playerColor() === 'w' ? '♔' : '♚' }}
              </span>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="truncate text-sm font-extrabold text-main">
                    {{ playerName() }} ({{ playerColor() === 'w' ? 'Trắng' : 'Đen' }})
                  </span>
                  @if (currentTurn() === playerColor() && !gameOver()) {
                    <span class="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-500">
                      LƯỢT BẠN
                    </span>
                  }
                </div>
                <div class="flex items-center gap-0.5 text-xs text-muted min-h-[16px]">
                  @for (p of bottomCaptured(); track $index) {
                    <span class="inline-block h-3.5 w-3.5">
                      <app-chess-piece [type]="p" [color]="botColor()" />
                    </span>
                  }
                </div>
              </div>
            </div>
            <span
              class="rounded-xl border-2 px-2.5 py-1 font-mono text-sm sm:text-base font-extrabold"
              [class]="
                currentTurn() === playerColor() && !gameOver()
                  ? 'border-cyan-500 bg-cyan-500/15 text-cyan-500'
                  : 'border-slate-500/30 text-muted'
              "
            >
              {{ formatClock(playerColor() === 'w' ? whiteTimeMs() : blackTimeMs()) }}
            </span>
          </div>
        </div>

        <!-- Side Panel -->
        <aside class="arena-panel flex flex-col gap-3 p-4">
          <div class="rounded-xl border-2 border-slate-500/25 bg-slate-500/5 px-3 py-2.5 text-center">
            <div class="text-xs font-bold uppercase text-muted mb-0.5">Trạng thái ván đấu</div>
            <div class="text-sm font-extrabold text-main">{{ statusText() }}</div>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <button
              type="button"
              (click)="undoMove()"
              [disabled]="historyStack().length < 2 || botThinking()"
              class="arena-btn arena-btn-sm arena-btn-secondary text-xs"
            >
              ↩️ Đi lại
            </button>
            <button
              type="button"
              (click)="swapColorAndRestart()"
              [disabled]="botThinking()"
              class="arena-btn arena-btn-sm arena-btn-secondary text-xs"
            >
              🔄 Đổi màu quân
            </button>
            <button
              type="button"
              (click)="restartMatch()"
              class="arena-btn arena-btn-sm arena-btn-primary col-span-2 text-xs sm:text-sm"
            >
              ✨ Ván mới
            </button>
          </div>

          <!-- Move History -->
          <div>
            <div class="text-xs font-extrabold uppercase text-muted mb-1.5">
              Lịch sử nước đi ({{ sanHistory().length }})
            </div>
            <div class="max-h-56 overflow-y-auto rounded-xl border border-slate-500/25 bg-slate-500/5 p-2 font-mono text-xs space-y-1">
              @if (movePairs().length === 0) {
                <p class="text-center text-muted py-4 font-sans">Chưa có nước đi nào</p>
              } @else {
                @for (pair of movePairs(); track pair.turn) {
                  <div class="grid grid-cols-[28px_1fr_1fr] gap-1 px-1.5 py-0.5 rounded hover:bg-slate-500/10">
                    <span class="text-muted">{{ pair.turn }}.</span>
                    <span class="font-bold text-main">{{ pair.white }}</span>
                    <span class="font-bold text-sub">{{ pair.black ?? '' }}</span>
                  </div>
                }
              }
            </div>
          </div>
        </aside>
      </div>

      <!-- Promotion Modal -->
      @if (pendingPromotion(); as promo) {
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
          <div class="arena-panel w-full max-w-xs p-5 text-center">
            <h3 class="font-display text-lg font-extrabold text-main mb-3">Chọn quân phong cấp</h3>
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
  `,
})
export class ChessBotRoomComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly identity = inject(IdentityService);
  readonly sound = inject(SoundService);

  readonly difficulties: BotDifficulty[] = ['easy', 'medium', 'hard'];
  readonly promoPieces: ('q' | 'r' | 'b' | 'n')[] = ['q', 'r', 'b', 'n'];

  readonly difficulty = signal<BotDifficulty>('medium');
  readonly playerColor = signal<'w' | 'b'>('w');
  readonly fen = signal<string>(INITIAL_CHESS_FEN);
  readonly lastMove = signal<LastMove | null>(null);
  readonly sanHistory = signal<string[]>([]);
  readonly positionKeyHistory = signal<string[]>([getFenPositionKey(INITIAL_CHESS_FEN)]);
  readonly historyStack = signal<{ fen: string; lastMove: LastMove | null; sanLen: number; posLen: number }[]>([]);
  readonly botThinking = signal<boolean>(false);
  readonly pendingPromotion = signal<PromotionRequestEvent | null>(null);
  readonly whiteTimeMs = signal<number>(DEFAULT_TIME_MS);
  readonly blackTimeMs = signal<number>(DEFAULT_TIME_MS);
  readonly timeoutResult = signal<'w' | 'b' | 'draw' | null>(null);

  private clockInterval: ReturnType<typeof setInterval> | null = null;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private lastTickAt = Date.now();

  readonly botColor = computed<'w' | 'b'>(() => (this.playerColor() === 'w' ? 'b' : 'w'));
  readonly playerName = computed(() => this.identity.player()?.name ?? 'Bạn');
  readonly difficultyMeta = computed(() => DIFFICULTY_META[this.difficulty()]);

  private readonly chess = computed(() => new Chess(this.fen()));
  readonly currentTurn = computed<'w' | 'b'>(() => this.chess().turn());

  readonly positionCounts = computed(() => {
    const map = new Map<string, number>();
    for (const key of this.positionKeyHistory()) {
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  });

  readonly isThreefoldDraw = computed(() => {
    const currentKey = getFenPositionKey(this.fen());
    return (this.positionCounts().get(currentKey) ?? 0) >= 3;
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
    if (tr === 'draw') {
      return '🤝 Hết giờ — Hòa (Không đủ lực lượng chiếu hết)!';
    }
    if (tr) {
      return tr === this.playerColor() ? '🎉 Bot hết giờ — Bạn thắng!' : '⏱️ Bạn hết giờ — Bot thắng!';
    }
    const c = this.chess();
    if (c.isCheckmate()) {
      const winner = c.turn() === 'w' ? 'b' : 'w';
      return winner === this.playerColor() ? '🏆 Chiếu hết! Bạn đã thắng Bot!' : '🤖 Chiếu hết! Bot đã thắng!';
    }
    if (c.isStalemate()) return '🤝 Hòa cờ (Hết nước đi)!';
    if (this.isThreefoldDraw() || c.isThreefoldRepetition()) return '🤝 Hòa cờ (Lặp thế cờ 3 lần)!';
    if (c.isInsufficientMaterial()) return '🤝 Hòa cờ (Không đủ lực lượng)!';
    if (c.isDraw()) return '🤝 Ván đấu hòa!';
    if (c.inCheck()) {
      return c.turn() === this.playerColor() ? '⚠️ Bạn đang bị CHIẾU!' : '⚡ Bot đang bị chiếu!';
    }
    return c.turn() === this.playerColor() ? 'Lượt đi của bạn' : `${this.difficultyMeta().botName} đang suy nghĩ...`;
  });

  ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    const diff = qp.get('difficulty') as BotDifficulty | null;
    if (diff === 'easy' || diff === 'medium' || diff === 'hard') {
      this.difficulty.set(diff);
    }
    const side = qp.get('side');
    if (side === 'black') {
      this.playerColor.set('b');
    } else if (side === 'random') {
      this.playerColor.set(Math.random() < 0.5 ? 'w' : 'b');
    } else {
      this.playerColor.set('w');
    }

    this.startClock();
    this.scheduleBotIfNeeded();
  }

  ngOnDestroy(): void {
    if (this.clockInterval) clearInterval(this.clockInterval);
    if (this.botTimer) clearTimeout(this.botTimer);
  }

  diffLabel(d: BotDifficulty): string {
    return DIFFICULTY_META[d].label;
  }

  formatClock(ms: number): string {
    return formatChessClock(ms);
  }

  setDifficulty(d: BotDifficulty): void {
    if (this.difficulty() === d) return;
    this.sound.playClick();
    this.difficulty.set(d);
  }

  onPlayerMove(ev: BoardMoveEvent, promotion?: 'q' | 'r' | 'b' | 'n'): void {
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
    this.lastTickAt = Date.now();
  }

  swapColorAndRestart(): void {
    this.sound.playClick();
    this.playerColor.set(this.playerColor() === 'w' ? 'b' : 'w');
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
    this.scheduleBotIfNeeded();
  }

  private scheduleBotIfNeeded(): void {
    if (this.gameOver()) return;
    if (this.currentTurn() !== this.botColor()) return;

    this.botThinking.set(true);
    const delayMs = this.difficulty() === 'easy' ? 350 : 480;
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
    }, delayMs);
  }

  private applyMoveResult(c: Chess, from: string, to: string, san: string, isCapture: boolean): void {
    const nextFen = c.fen();
    this.fen.set(nextFen);
    this.lastMove.set({ from, to });
    this.sanHistory.update((s) => [...s, san]);
    this.positionKeyHistory.update((p) => [...p, getFenPositionKey(nextFen)]);

    if (c.isCheckmate()) {
      const winner = c.turn() === 'w' ? 'b' : 'w';
      this.sound.playGameOver(winner === this.playerColor());
    } else if (this.isThreefoldDraw() || c.isDraw()) {
      this.sound.playGameOver(false);
    } else if (c.inCheck()) {
      this.sound.playCheck();
    } else if (isCapture) {
      this.sound.playCapture();
    } else {
      this.sound.playMove();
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
        }
      } else {
        const next = Math.max(0, this.blackTimeMs() - elapsed);
        this.blackTimeMs.set(next);
        if (next === 0) {
          const whiteCanMate = hasSufficientMaterialForMate(this.fen(), 'white');
          this.timeoutResult.set(whiteCanMate ? 'w' : 'draw');
          this.sound.playGameOver(whiteCanMate && this.playerColor() === 'w');
        }
      }
    }, 250);
  }
}
