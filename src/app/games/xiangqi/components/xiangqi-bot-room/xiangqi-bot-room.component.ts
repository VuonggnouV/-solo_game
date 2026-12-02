import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IdentityService } from '../../../../core/services/identity.service';
import { SoundService } from '../../../../core/services/sound.service';
import { formatChessClock } from '../../../chess/models/chess.models';
import { XiangqiBotDifficulty, pickXiangqiBotMove } from '../../engine/xiangqi-bot.engine';
import {
  INITIAL_XIANGQI_FEN,
  XIANGQI_LABELS,
  XiangqiPos,
  XiangqiSide,
  applyXiangqiMove,
  isSideInCheck,
  parseXiangqiFen,
} from '../../engine/xiangqi.engine';
import {
  XIANGQI_DEFAULT_TIME_MS,
  XiangqiLastMove,
  computeXiangqiCaptured,
} from '../../models/xiangqi.models';
import { XiangqiBoardComponent } from '../xiangqi-board/xiangqi-board.component';

const XQ_DIFF_META: Record<XiangqiBotDifficulty, { label: string; botName: string; badge: string }> = {
  easy: { label: 'Dễ', botName: 'Bot Nhập Môn', badge: 'bg-emerald-500/15 border-emerald-500/50 text-emerald-500' },
  medium: { label: 'Trung bình', botName: 'Bot Kỳ Vương', badge: 'bg-amber-500/15 border-amber-500/50 text-amber-500' },
  hard: { label: 'Khó', botName: 'Bot Đặc Cấp', badge: 'bg-rose-500/15 border-rose-500/50 text-rose-500' },
};

@Component({
  selector: 'app-xiangqi-bot-room',
  standalone: true,
  imports: [RouterLink, XiangqiBoardComponent],
  template: `
    <div class="mx-auto w-full max-w-6xl px-2 py-1.5 pb-4 sm:px-5 sm:py-4">
      <!-- Top HUD -->
      <div class="arena-panel mb-2.5 flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 sm:px-3.5 sm:py-2">
        <div class="flex items-center gap-1.5 sm:gap-2">
          <a
            routerLink="/xiangqi"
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
        <div class="mx-auto w-full max-w-[min(94vw,560px)]">
          <!-- Opponent (Bot) Bar -->
          <div class="arena-panel mb-2 flex items-center justify-between gap-2 px-3 py-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2 border-slate-500/30 bg-slate-500/10 text-base">
                🤖
              </span>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="truncate text-sm font-extrabold text-main">
                    {{ difficultyMeta().botName }} ({{ botSide() === 'red' ? 'Đỏ' : 'Đen' }})
                  </span>
                  @if (botThinking()) {
                    <span class="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-500 animate-pulse">
                      ĐANG NGHĨ...
                    </span>
                  }
                </div>
                <div class="flex flex-wrap items-center gap-0.5 text-xs font-bold min-h-[16px]">
                  @for (han of topCapturedHan(); track $index) {
                    <span [class]="playerSide() === 'red' ? 'text-red-500' : 'text-sub'">{{ han }}</span>
                  }
                </div>
              </div>
            </div>
            <span
              class="rounded-xl border-2 px-2.5 py-1 font-mono text-sm sm:text-base font-extrabold"
              [class]="
                currentTurn() === botSide() && !gameOver()
                  ? 'border-amber-500 bg-amber-500/15 text-amber-500'
                  : 'border-slate-500/30 text-muted'
              "
            >
              {{ formatClock(botSide() === 'red' ? redTimeMs() : blackTimeMs()) }}
            </span>
          </div>

          <!-- Xiangqi Board -->
          <app-xiangqi-board
            [fen]="fen()"
            [flipped]="playerSide() === 'black'"
            [interactive]="!gameOver() && !botThinking()"
            [allowedSide]="playerSide()"
            [lastMove]="lastMove()"
            (moveSelected)="onPlayerMove($event)"
          />

          <!-- Player Bar -->
          <div class="arena-panel mt-2 flex items-center justify-between gap-2 px-3 py-2">
            <div class="flex items-center gap-2 min-w-0">
              <span
                class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2 text-base font-extrabold"
                [class]="
                  playerSide() === 'red'
                    ? 'border-red-500/40 bg-red-500/15 text-red-500'
                    : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-500'
                "
              >
                {{ playerSide() === 'red' ? '帥' : '將' }}
              </span>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="truncate text-sm font-extrabold text-main">
                    {{ playerName() }} ({{ playerSide() === 'red' ? 'Đỏ' : 'Đen' }})
                  </span>
                  @if (currentTurn() === playerSide() && !gameOver()) {
                    <span class="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-500">
                      LƯỢT BẠN
                    </span>
                  }
                </div>
                <div class="flex flex-wrap items-center gap-0.5 text-xs font-bold min-h-[16px]">
                  @for (han of bottomCapturedHan(); track $index) {
                    <span [class]="botSide() === 'red' ? 'text-red-500' : 'text-sub'">{{ han }}</span>
                  }
                </div>
              </div>
            </div>
            <span
              class="rounded-xl border-2 px-2.5 py-1 font-mono text-sm sm:text-base font-extrabold"
              [class]="
                currentTurn() === playerSide() && !gameOver()
                  ? 'border-cyan-500 bg-cyan-500/15 text-cyan-500'
                  : 'border-slate-500/30 text-muted'
              "
            >
              {{ formatClock(playerSide() === 'red' ? redTimeMs() : blackTimeMs()) }}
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
              [disabled]="historyStack().length < 2 || botThinking() || gameOver()"
              class="arena-btn arena-btn-sm arena-btn-secondary text-xs"
            >
              ↩️ Đi lại
            </button>
            <button
              type="button"
              (click)="swapSideAndRestart()"
              [disabled]="botThinking()"
              class="arena-btn arena-btn-sm arena-btn-secondary text-xs"
            >
              🔄 Đổi phe
            </button>
            <button
              type="button"
              (click)="restartMatch()"
              class="arena-btn arena-btn-sm arena-btn-primary col-span-2 text-xs sm:text-sm"
            >
              ✨ Ván mới
            </button>
          </div>

          <!-- Move Log -->
          <div>
            <div class="text-xs font-extrabold uppercase text-muted mb-1.5">
              Lịch sử nước đi ({{ moveLogs().length }})
            </div>
            <div class="max-h-56 overflow-y-auto rounded-xl border border-slate-500/25 bg-slate-500/5 p-2 text-xs space-y-1">
              @if (moveLogs().length === 0) {
                <p class="text-center text-muted py-4">Chưa có nước đi nào</p>
              } @else {
                @for (log of moveLogs(); track $index) {
                  <div class="flex items-center justify-between px-1.5 py-0.5 rounded hover:bg-slate-500/10">
                    <span class="font-mono text-muted">{{ $index + 1 }}.</span>
                    <span class="font-bold text-main">{{ log }}</span>
                  </div>
                }
              }
            </div>
          </div>
        </aside>
      </div>
    </div>
  `,
})
export class XiangqiBotRoomComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly identity = inject(IdentityService);
  readonly sound = inject(SoundService);

  readonly difficulties: XiangqiBotDifficulty[] = ['easy', 'medium', 'hard'];

  readonly difficulty = signal<XiangqiBotDifficulty>('medium');
  readonly playerSide = signal<XiangqiSide>('red');
  readonly fen = signal<string>(INITIAL_XIANGQI_FEN);
  readonly lastMove = signal<XiangqiLastMove | null>(null);
  readonly moveLogs = signal<string[]>([]);
  readonly historyStack = signal<{ fen: string; lastMove: XiangqiLastMove | null; logLen: number }[]>([]);
  readonly botThinking = signal<boolean>(false);
  readonly winnerSide = signal<XiangqiSide | null>(null);
  readonly endReasonText = signal<string>('');
  readonly redTimeMs = signal<number>(XIANGQI_DEFAULT_TIME_MS);
  readonly blackTimeMs = signal<number>(XIANGQI_DEFAULT_TIME_MS);

  private clockInterval: ReturnType<typeof setInterval> | null = null;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private lastTickAt = Date.now();

  readonly botSide = computed<XiangqiSide>(() => (this.playerSide() === 'red' ? 'black' : 'red'));
  readonly playerName = computed(() => this.identity.player()?.name ?? 'Bạn');
  readonly difficultyMeta = computed(() => XQ_DIFF_META[this.difficulty()]);
  readonly parsedState = computed(() => parseXiangqiFen(this.fen()));
  readonly currentTurn = computed<XiangqiSide>(() => this.parsedState().turn);
  readonly gameOver = computed(() => this.winnerSide() !== null);

  readonly captured = computed(() => computeXiangqiCaptured(this.fen()));
  readonly topCapturedHan = computed(() => {
    const types = this.botSide() === 'red' ? this.captured().byRed : this.captured().byBlack;
    return types.map((t) => XIANGQI_LABELS[this.playerSide()][t].han);
  });
  readonly bottomCapturedHan = computed(() => {
    const types = this.playerSide() === 'red' ? this.captured().byRed : this.captured().byBlack;
    return types.map((t) => XIANGQI_LABELS[this.botSide()][t].han);
  });

  readonly statusText = computed(() => {
    const w = this.winnerSide();
    if (w) {
      return w === this.playerSide()
        ? `🏆 ${this.endReasonText()} — Bạn thắng Bot!`
        : `🤖 ${this.endReasonText()} — Bot thắng!`;
    }
    const st = this.parsedState();
    if (isSideInCheck(st.board, st.turn)) {
      return st.turn === this.playerSide() ? '⚠️ Tướng của bạn đang bị CHIẾU!' : '⚡ Bot đang bị chiếu!';
    }
    return st.turn === this.playerSide()
      ? 'Lượt đi của bạn'
      : `${this.difficultyMeta().botName} đang suy nghĩ...`;
  });

  ngOnInit(): void {
    const qp = this.route.snapshot.queryParamMap;
    const diff = qp.get('difficulty') as XiangqiBotDifficulty | null;
    if (diff === 'easy' || diff === 'medium' || diff === 'hard') {
      this.difficulty.set(diff);
    }
    const side = qp.get('side');
    if (side === 'black') {
      this.playerSide.set('black');
    } else if (side === 'random') {
      this.playerSide.set(Math.random() < 0.5 ? 'red' : 'black');
    } else {
      this.playerSide.set('red');
    }

    this.startClock();
    this.scheduleBotIfNeeded();
  }

  ngOnDestroy(): void {
    if (this.clockInterval) clearInterval(this.clockInterval);
    if (this.botTimer) clearTimeout(this.botTimer);
  }

  diffLabel(d: XiangqiBotDifficulty): string {
    return XQ_DIFF_META[d].label;
  }

  formatClock(ms: number): string {
    return formatChessClock(ms);
  }

  setDifficulty(d: XiangqiBotDifficulty): void {
    if (this.difficulty() === d) return;
    this.sound.playClick();
    this.difficulty.set(d);
  }

  onPlayerMove(ev: { from: XiangqiPos; to: XiangqiPos }): void {
    if (this.gameOver() || this.botThinking()) return;
    const st = this.parsedState();
    if (st.turn !== this.playerSide()) return;

    const movingPiece = st.board[ev.from.row][ev.from.col];
    const res = applyXiangqiMove(st, ev.from, ev.to);
    if (!res || !movingPiece) return;

    this.historyStack.update((s) => [
      ...s,
      { fen: this.fen(), lastMove: this.lastMove(), logLen: this.moveLogs().length },
    ]);
    this.commitMove(movingPiece.side, XIANGQI_LABELS[movingPiece.side][movingPiece.type].vi, ev.from, ev.to, res);
    this.scheduleBotIfNeeded();
  }

  undoMove(): void {
    if (this.botThinking() || this.gameOver()) return;
    const stack = this.historyStack();
    if (stack.length < 2) return;
    this.sound.playClick();
    const target = stack[stack.length - 2];
    this.historyStack.set(stack.slice(0, stack.length - 2));
    this.fen.set(target.fen);
    this.lastMove.set(target.lastMove);
    this.moveLogs.update((l) => l.slice(0, target.logLen));
  }

  swapSideAndRestart(): void {
    this.sound.playClick();
    this.playerSide.set(this.playerSide() === 'red' ? 'black' : 'red');
    this.restartMatch();
  }

  restartMatch(): void {
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    this.sound.playClick();
    this.botThinking.set(false);
    this.winnerSide.set(null);
    this.endReasonText.set('');
    this.fen.set(INITIAL_XIANGQI_FEN);
    this.lastMove.set(null);
    this.moveLogs.set([]);
    this.historyStack.set([]);
    this.redTimeMs.set(XIANGQI_DEFAULT_TIME_MS);
    this.blackTimeMs.set(XIANGQI_DEFAULT_TIME_MS);
    this.lastTickAt = Date.now();
    this.scheduleBotIfNeeded();
  }

  private scheduleBotIfNeeded(): void {
    if (this.gameOver()) return;
    if (this.currentTurn() !== this.botSide()) return;

    this.botThinking.set(true);
    const delayMs = this.difficulty() === 'easy' ? 350 : 480;
    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      if (this.gameOver()) {
        this.botThinking.set(false);
        return;
      }
      const st = this.parsedState();
      const best = pickXiangqiBotMove(this.fen(), this.difficulty());
      this.botThinking.set(false);
      if (!best) return;

      const movingPiece = st.board[best.from.row][best.from.col];
      const res = applyXiangqiMove(st, best.from, best.to);
      if (!res || !movingPiece) return;

      this.historyStack.update((s) => [
        ...s,
        { fen: this.fen(), lastMove: this.lastMove(), logLen: this.moveLogs().length },
      ]);
      this.commitMove(movingPiece.side, XIANGQI_LABELS[movingPiece.side][movingPiece.type].vi, best.from, best.to, res);
    }, delayMs);
  }

  private commitMove(
    moverSide: XiangqiSide,
    pieceName: string,
    from: XiangqiPos,
    to: XiangqiPos,
    res: NonNullable<ReturnType<typeof applyXiangqiMove>>
  ): void {
    this.fen.set(res.nextFen);
    this.lastMove.set({ from, to });
    const sideLabel = moverSide === 'red' ? 'Đỏ' : 'Đen';
    const captureTag = res.captured ? ` ăn ${XIANGQI_LABELS[res.captured.side][res.captured.type].vi}` : '';
    this.moveLogs.update((l) => [...l, `${sideLabel}: ${pieceName}${captureTag}`]);

    if (res.isGameOver) {
      this.winnerSide.set(moverSide);
      this.endReasonText.set(res.endReason === 'checkmate' ? 'Chiếu bí' : 'Hết nước đi');
      this.sound.playGameOver(moverSide === this.playerSide());
    } else if (res.isCheck) {
      this.sound.playCheck();
    } else if (res.captured) {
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
      if (this.gameOver() || this.moveLogs().length === 0) return;

      if (this.currentTurn() === 'red') {
        const next = Math.max(0, this.redTimeMs() - elapsed);
        this.redTimeMs.set(next);
        if (next === 0) {
          this.winnerSide.set('black');
          this.endReasonText.set('Hết giờ');
        }
      } else {
        const next = Math.max(0, this.blackTimeMs() - elapsed);
        this.blackTimeMs.set(next);
        if (next === 0) {
          this.winnerSide.set('red');
          this.endReasonText.set('Hết giờ');
        }
      }
    }, 250);
  }
}
