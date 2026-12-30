import {
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { RealtimeChannel } from '@supabase/supabase-js';
import { Chess, Square } from 'chess.js';
import { IdentityService } from '../../../../core/services/identity.service';
import { SoundService } from '../../../../core/services/sound.service';
import { ToastService } from '../../../../core/services/toast.service';
import { VoiceChatService } from '../../../../core/services/voice-chat.service';
import {
  ChessColor,
  ChessRoom,
  DEFAULT_TIME_MS,
  EMOJI_REACTIONS,
  FloatingEmoji,
  INITIAL_CHESS_FEN,
  PlayerRole,
  PresencePayload,
  computeCapturedFromFen,
  formatChessClock,
  getFenPositionKey,
  hasSufficientMaterialForMate,
  parseLastMove,
} from '../../models/chess.models';
import { ChessService } from '../../services/chess.service';
import {
  BoardMoveEvent,
  ChessBoardComponent,
  PromotionRequestEvent,
} from '../chess-board/chess-board.component';
import { ChessPieceComponent } from '../chess-piece/chess-piece.component';

interface PlayerDisplaySlot {
  color: ChessColor;
  name: string;
  isMe: boolean;
  isOnline: boolean;
  isTurn: boolean;
  timeMs: number;
  timeFormatted: string;
  isLowTime: boolean;
  capturedPieces: ('q' | 'r' | 'b' | 'n' | 'p')[];
  capturedColor: 'w' | 'b';
  advantage: number;
}

@Component({
  selector: 'app-chess-room',
  standalone: true,
  imports: [RouterLink, ChessBoardComponent, ChessPieceComponent],
  template: `
    <div class="mx-auto w-full max-w-6xl px-2 py-1.5 pb-4 sm:px-5 sm:py-4">
      <!-- Loading State -->
      @if (loading()) {
        <div class="arena-panel mx-auto mt-10 max-w-md p-8 text-center">
          <div class="text-4xl mb-3 animate-bounce">♟️</div>
          <h2 class="font-display text-xl font-extrabold text-main mb-1">
            Đang kết nối phòng {{ roomCode() }}...
          </h2>
          <p class="text-sm text-muted">Vui lòng chờ trong giây lát</p>
        </div>
      }

      <!-- Error State -->
      @else if (loadError()) {
        <div class="arena-panel mx-auto mt-10 max-w-md p-6 text-center">
          <div class="text-4xl mb-3">😵</div>
          <h2 class="font-display text-xl font-extrabold text-main mb-2">
            Không thể vào phòng
          </h2>
          <p class="text-sm text-sub mb-5">{{ loadError() }}</p>
          <div class="flex flex-col sm:flex-row gap-2.5 justify-center">
            <a routerLink="/chess" class="arena-btn arena-btn-primary text-sm">
              ← Về sảnh Cờ Vua
            </a>
            <button type="button" (click)="retryLoad()" class="arena-btn arena-btn-secondary text-sm">
              🔄 Thử lại
            </button>
          </div>
        </div>
      }

      <!-- Main Room HUD -->
      @else if (room(); as r) {
        <!-- Pro Match HUD Top Bar -->
        <div
          class="pb-match-bar mb-3 flex flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4"
        >
          <div class="flex items-center gap-2">
            <a
              routerLink="/chess"
              (click)="sound.playClick()"
              aria-label="Quay lại sảnh Cờ Vua"
              class="arena-btn arena-btn-sm arena-btn-secondary px-3 text-xs sm:text-sm"
            >
              <span>←</span>
              <span class="hidden sm:inline">Sảnh</span>
            </a>

            <!-- Room Code + Copy Link -->
            <button
              type="button"
              (click)="copyInviteLink()"
              class="arena-btn arena-btn-sm arena-btn-secondary px-3 text-xs sm:text-sm"
              title="Bấm để copy link mời"
            >
              <span class="font-mono font-bold tracking-wider text-sky-500">{{ r.room_code }}</span>
              <span class="hidden sm:inline text-xs text-muted">Copy link</span>
            </button>
          </div>

          <div class="flex items-center gap-2">
            <!-- Role Badge -->
            <span class="pb-pill-badge">
              @if (role() === 'white') {
                <span>♔ Trắng</span>
              } @else if (role() === 'black') {
                <span>♚ Đen</span>
              } @else {
                <span>👁️ Khán giả</span>
              }
            </span>

            <!-- Mic Toggle Button (Players only) -->
            @if (role() !== 'spectator') {
              <button
                type="button"
                (click)="voice.toggleMic()"
                [disabled]="voice.connecting()"
                class="arena-btn arena-btn-sm px-3 text-xs"
                [class]="
                  voice.micEnabled()
                    ? '!border-emerald-500/60 !bg-emerald-500/20 !text-emerald-400'
                    : 'arena-btn-secondary'
                "
                [title]="voice.micEnabled() ? 'Bấm để tắt Mic' : 'Bấm để bật Mic nói chuyện'"
              >
                <span>{{ voice.micEnabled() ? '🎙️' : '🔇' }}</span>
                <span class="hidden sm:inline">{{ voice.micEnabled() ? 'Mic Bật' : 'Mic Tắt' }}</span>
              </button>
            }

            <!-- Spectator Count -->
            <span
              class="pb-pill-badge"
              [title]="spectatorCount() + ' khán giả đang xem'"
            >
              <span>👁️</span>
              <span class="font-mono font-bold">{{ spectatorCount() }}</span>
            </span>
          </div>
        </div>

        <!-- Waiting Opponent Banner -->
        @if (r.status === 'waiting') {
          <div
            class="pb-alert-banner mb-3 flex flex-col sm:flex-row items-center justify-between gap-3 border-l-4 border-l-amber-400 px-4 py-3"
          >
            <div class="flex items-center gap-3 text-center sm:text-left">
              <span class="text-lg">⏳</span>
              <div>
                <p class="text-xs sm:text-sm font-semibold text-main">
                  Đang chờ đối thủ vào phòng
                </p>
                <p class="text-xs text-muted">
                  Gửi mã <span class="font-mono font-bold text-amber-400">{{ r.room_code }}</span> hoặc sao chép liên kết mời bạn bè
                </p>
              </div>
            </div>
            <button
              type="button"
              (click)="copyInviteLink()"
              class="arena-btn arena-btn-sm arena-btn-primary text-xs sm:text-sm shrink-0 w-full sm:w-auto"
            >
              <span>Sao chép link mời</span>
            </button>
          </div>
        }

        <!-- Persistent Opponent Disconnected Banner -->
        @if (showWaitingReconnectBanner()) {
          <div
            class="pb-alert-banner mb-3 flex flex-col sm:flex-row items-center justify-between gap-3 border-l-4 border-l-red-500 px-4 py-3 animate-pop-in"
          >
            <p class="text-xs sm:text-sm font-semibold text-main text-center sm:text-left">
              📡 Đối thủ đang mất kết nối hoặc đã rời phòng.
            </p>
            <button
              type="button"
              (click)="claimWinByDisconnect()"
              [disabled]="busyAction()"
              class="arena-btn arena-btn-sm arena-btn-gold text-xs sm:text-sm shrink-0 w-full sm:w-auto"
            >
              Nhận thắng luôn
            </button>
          </div>
        }

        <!-- Incoming Draw Offer Banner -->
        @if (incomingDrawOffer()) {
          <div
            class="pb-alert-banner mb-3 flex flex-col sm:flex-row items-center justify-between gap-3 border-l-4 border-l-sky-500 px-4 py-3 animate-pop-in"
          >
            <p class="text-xs sm:text-sm font-semibold text-main">
              🤝 Đối thủ đề nghị hòa ván cờ này.
            </p>
            <div class="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                (click)="respondDraw(true)"
                [disabled]="busyAction()"
                class="arena-btn arena-btn-sm arena-btn-primary flex-1 sm:flex-none text-xs sm:text-sm"
              >
                Đồng ý hòa
              </button>
              <button
                type="button"
                (click)="respondDraw(false)"
                [disabled]="busyAction()"
                class="arena-btn arena-btn-sm arena-btn-secondary flex-1 sm:flex-none text-xs sm:text-sm"
              >
                Từ chối
              </button>
            </div>
          </div>
        }

        <!-- Responsive Main Grid: Portrait Stack on Mobile, 2 Columns on Desktop -->
        <div
          class="flex flex-col items-center gap-2.5 lg:grid lg:grid-cols-[minmax(0,1fr)_355px] lg:items-start lg:gap-6"
        >
          <!-- LEFT COLUMN (Board + Mobile Player HUD Bars) -->
          <div class="flex w-full flex-col items-center gap-2">
            <!-- Mobile-Only Top Player HUD Bar -->
            @if (topSlot(); as top) {
              <div
                class="arena-panel flex w-full max-w-[min(94vw,520px)] items-center justify-between gap-2 px-2.5 py-1.5 transition-all lg:hidden"
                [class]="
                  top.isTurn && r.status === 'playing'
                    ? '!border-amber-500 shadow-[0_0_16px_rgba(245,158,11,0.28)]'
                    : ''
                "
              >
                <div class="flex items-center gap-2 min-w-0">
                  <span
                    class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2 text-base font-extrabold"
                    [class]="
                      top.color === 'white'
                        ? 'border-slate-400 bg-slate-100 text-slate-900'
                        : 'border-slate-600 bg-slate-900 text-slate-100'
                    "
                  >
                    {{ top.color === 'white' ? '♔' : '♚' }}
                  </span>
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5">
                      <span
                        class="h-2 w-2 shrink-0 rounded-full"
                        [class]="top.isOnline ? 'bg-emerald-500' : 'bg-slate-400'"
                      ></span>
                      <span class="truncate text-xs sm:text-sm font-extrabold text-main">
                        {{ top.name }}
                      </span>
                      @if (top.isTurn && r.status === 'playing') {
                        <span
                          class="shrink-0 rounded bg-amber-500/20 border border-amber-500/60 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-amber-500"
                        >
                          ĐANG NGHĨ
                        </span>
                      }
                    </div>
                    <!-- Captured Pieces -->
                    <div class="flex flex-wrap items-center gap-0.5 min-h-[14px]">
                      @for (p of top.capturedPieces; track $index) {
                        <span class="inline-block h-3.5 w-3.5">
                          <app-chess-piece [type]="p" [color]="top.capturedColor" />
                        </span>
                      }
                      @if (top.advantage > 0) {
                        <span class="ml-0.5 font-mono text-[10px] font-extrabold text-emerald-500">
                          +{{ top.advantage }}
                        </span>
                      }
                    </div>
                  </div>
                </div>

                <!-- Digital Clock -->
                <div
                  class="arena-clock shrink-0 rounded-lg px-2.5 py-1 text-base sm:text-lg font-extrabold tracking-tight"
                  [class]="clockClass(top, r.status === 'playing')"
                >
                  {{ top.timeFormatted }}
                </div>
              </div>
            }

            <!-- Chess Board + Floating Emoji Layer -->
            <div class="relative w-full max-w-[min(94vw,47dvh,500px)] lg:max-w-[min(78vh,610px)]">
              <app-chess-board
                [fen]="r.fen"
                [flipped]="isBoardFlipped()"
                [interactive]="canMoveNow()"
                [allowedColor]="myChessJsColor()"
                [lastMove]="parsedLastMove()"
                (moveSelected)="onBoardMove($event)"
                (promotionRequired)="onPromotionRequired($event)"
              />

              <!-- Floating Emojis Overlay -->
              <div
                class="pointer-events-none absolute inset-0 z-30 overflow-hidden rounded-xl"
                aria-hidden="true"
              >
                @for (item of floatingEmojis(); track item.id) {
                  <div
                    class="animate-float-emoji absolute bottom-4 flex flex-col items-center"
                    [style.left.%]="item.leftPercent"
                  >
                    <span class="text-4xl sm:text-5xl drop-shadow-[0_4px_12px_rgba(0,0,0,0.65)]">
                      {{ item.emoji }}
                    </span>
                    <span
                      class="arena-panel mt-0.5 max-w-[115px] truncate px-2 py-0.5 text-[10px] font-extrabold text-cyan-500"
                    >
                      {{ item.senderName }}
                    </span>
                  </div>
                }
              </div>
            </div>

            <!-- Mobile-Only Bottom Player HUD Bar -->
            @if (bottomSlot(); as bottom) {
              <div
                class="arena-panel flex w-full max-w-[min(94vw,520px)] items-center justify-between gap-2 px-2.5 py-1.5 transition-all lg:hidden"
                [class]="
                  bottom.isTurn && r.status === 'playing'
                    ? '!border-cyan-500 shadow-[0_0_16px_rgba(6,182,212,0.28)]'
                    : ''
                "
              >
                <div class="flex items-center gap-2 min-w-0">
                  <span
                    class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2 text-base font-extrabold"
                    [class]="
                      bottom.color === 'white'
                        ? 'border-slate-400 bg-slate-100 text-slate-900'
                        : 'border-slate-600 bg-slate-900 text-slate-100'
                    "
                  >
                    {{ bottom.color === 'white' ? '♔' : '♚' }}
                  </span>
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5">
                      <span
                        class="h-2 w-2 shrink-0 rounded-full"
                        [class]="bottom.isOnline ? 'bg-emerald-500' : 'bg-slate-400'"
                      ></span>
                      <span class="truncate text-xs sm:text-sm font-extrabold text-main">
                        {{ bottom.name }}
                      </span>
                      @if (bottom.isTurn && r.status === 'playing') {
                        <span
                          class="shrink-0 rounded bg-cyan-500/20 border border-cyan-500/60 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-cyan-500"
                        >
                          {{ bottom.isMe ? 'LƯỢT BẠN' : 'ĐANG NGHĨ' }}
                        </span>
                      }
                    </div>
                    <div class="flex flex-wrap items-center gap-0.5 min-h-[14px]">
                      @for (p of bottom.capturedPieces; track $index) {
                        <span class="inline-block h-3.5 w-3.5">
                          <app-chess-piece [type]="p" [color]="bottom.capturedColor" />
                        </span>
                      }
                      @if (bottom.advantage > 0) {
                        <span class="ml-0.5 font-mono text-[10px] font-extrabold text-emerald-500">
                          +{{ bottom.advantage }}
                        </span>
                      }
                    </div>
                  </div>
                </div>

                <!-- Digital Clock -->
                <div
                  class="arena-clock shrink-0 rounded-lg px-2.5 py-1 text-base sm:text-lg font-extrabold tracking-tight"
                  [class]="clockClass(bottom, r.status === 'playing')"
                >
                  {{ bottom.timeFormatted }}
                </div>
              </div>
            }
          </div>

          <!-- RIGHT COLUMN (Desktop Match HUD + Mobile Action & Emoji Bars) -->
          <aside class="flex w-full max-w-[min(94vw,520px)] flex-col gap-2.5 lg:max-w-none">
            <!-- Desktop-Only Player Cards & Match Status -->
            <div class="hidden lg:flex flex-col gap-3 arena-panel p-4">
              <!-- Top Player Card -->
              @if (topSlot(); as top) {
                <div
                  class="arena-subpanel p-3 transition-all"
                  [class]="
                    top.isTurn && r.status === 'playing'
                      ? '!border-amber-500 shadow-[0_0_18px_rgba(245,158,11,0.24)]'
                      : ''
                  "
                >
                  <div class="flex items-center justify-between gap-2 mb-1.5">
                    <div class="flex items-center gap-2.5 min-w-0">
                      <span
                        class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-2 text-lg font-extrabold"
                        [class]="
                          top.color === 'white'
                            ? 'border-slate-400 bg-slate-100 text-slate-900'
                            : 'border-slate-600 bg-slate-900 text-slate-100'
                        "
                      >
                        {{ top.color === 'white' ? '♔' : '♚' }}
                      </span>
                      <div class="min-w-0">
                        <div class="flex items-center gap-1.5">
                          <span
                            class="h-2.5 w-2.5 shrink-0 rounded-full"
                            [class]="top.isOnline ? 'bg-emerald-500' : 'bg-slate-400'"
                          ></span>
                          <span class="truncate text-sm font-extrabold text-main">
                            {{ top.name }}
                          </span>
                        </div>
                        <div class="flex items-center gap-1.5 mt-0.5">
                          <span class="text-[11px] font-semibold text-muted">
                            Quân {{ top.color === 'white' ? 'Trắng' : 'Đen' }}
                          </span>
                          @if (top.isTurn && r.status === 'playing') {
                            <span
                              class="rounded bg-amber-500/20 border border-amber-500/60 px-1.5 py-0.2 text-[9px] font-extrabold uppercase text-amber-500"
                            >
                              ĐANG NGHĨ
                            </span>
                          }
                        </div>
                      </div>
                    </div>

                    <div
                      class="arena-clock shrink-0 rounded-lg px-3 py-1 text-xl font-extrabold"
                      [class]="clockClass(top, r.status === 'playing')"
                    >
                      {{ top.timeFormatted }}
                    </div>
                  </div>

                  <div class="flex flex-wrap items-center gap-0.5 min-h-[18px]">
                    @for (p of top.capturedPieces; track $index) {
                      <span class="inline-block h-4 w-4">
                        <app-chess-piece [type]="p" [color]="top.capturedColor" />
                      </span>
                    }
                    @if (top.advantage > 0) {
                      <span class="ml-1 font-mono text-xs font-extrabold text-emerald-500">
                        +{{ top.advantage }}
                      </span>
                    }
                  </div>
                </div>
              }

              <!-- Turn / Status Strip -->
              <div
                class="flex items-center justify-between rounded-lg border-2 px-3 py-2 text-xs font-extrabold"
                [class]="statusStripClass()"
              >
                <span>{{ matchStatusLabel() }}</span>
                @if (isInCheck() && r.status === 'playing') {
                  <span class="rounded bg-red-600 px-1.5 py-0.5 text-white animate-pulse">CHIẾU TƯỚNG!</span>
                }
              </div>

              <!-- Bottom Player Card -->
              @if (bottomSlot(); as bottom) {
                <div
                  class="arena-subpanel p-3 transition-all"
                  [class]="
                    bottom.isTurn && r.status === 'playing'
                      ? '!border-cyan-500 shadow-[0_0_18px_rgba(6,182,212,0.26)]'
                      : ''
                  "
                >
                  <div class="flex items-center justify-between gap-2 mb-1.5">
                    <div class="flex items-center gap-2.5 min-w-0">
                      <span
                        class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-2 text-lg font-extrabold"
                        [class]="
                          bottom.color === 'white'
                            ? 'border-slate-400 bg-slate-100 text-slate-900'
                            : 'border-slate-600 bg-slate-900 text-slate-100'
                        "
                      >
                        {{ bottom.color === 'white' ? '♔' : '♚' }}
                      </span>
                      <div class="min-w-0">
                        <div class="flex items-center gap-1.5">
                          <span
                            class="h-2.5 w-2.5 shrink-0 rounded-full"
                            [class]="bottom.isOnline ? 'bg-emerald-500' : 'bg-slate-400'"
                          ></span>
                          <span class="truncate text-sm font-extrabold text-main">
                            {{ bottom.name }}
                          </span>
                        </div>
                        <div class="flex items-center gap-1.5 mt-0.5">
                          <span class="text-[11px] font-semibold text-muted">
                            Quân {{ bottom.color === 'white' ? 'Trắng' : 'Đen' }}
                          </span>
                          @if (bottom.isTurn && r.status === 'playing') {
                            <span
                              class="rounded bg-cyan-500/20 border border-cyan-500/60 px-1.5 py-0.2 text-[9px] font-extrabold uppercase text-cyan-500"
                            >
                              {{ bottom.isMe ? 'LƯỢT BẠN' : 'ĐANG NGHĨ' }}
                            </span>
                          }
                        </div>
                      </div>
                    </div>

                    <div
                      class="arena-clock shrink-0 rounded-lg px-3 py-1 text-xl font-extrabold"
                      [class]="clockClass(bottom, r.status === 'playing')"
                    >
                      {{ bottom.timeFormatted }}
                    </div>
                  </div>

                  <div class="flex flex-wrap items-center gap-0.5 min-h-[18px]">
                    @for (p of bottom.capturedPieces; track $index) {
                      <span class="inline-block h-4 w-4">
                        <app-chess-piece [type]="p" [color]="bottom.capturedColor" />
                      </span>
                    }
                    @if (bottom.advantage > 0) {
                      <span class="ml-1 font-mono text-xs font-extrabold text-emerald-500">
                        +{{ bottom.advantage }}
                      </span>
                    }
                  </div>
                </div>
              }
            </div>

            <!-- Mobile-Only Check Alert (only when in check, keeps 1-screen fit clean) -->
            @if (isInCheck() && r.status === 'playing') {
              <div
                class="flex lg:hidden items-center justify-between rounded-lg border-2 border-red-500/70 bg-red-500/15 px-3 py-1 text-xs font-extrabold text-red-500"
              >
                <span>⚠️ Vua đang bị chiếu tướng!</span>
                <span class="rounded bg-red-600 px-1.5 py-0.5 text-[10px] text-white animate-pulse">CHIẾU!</span>
              </div>
            }

            <!-- HUD Action Bar -->
            <div class="arena-panel p-2.5 sm:p-3">
              @if (role() !== 'spectator') {
                @if (r.status === 'finished') {
                  <div class="flex gap-2">
                    <button
                      type="button"
                      (click)="requestRematch()"
                      [disabled]="busyAction() || hasRequestedRematch()"
                      class="arena-btn arena-btn-primary flex-1 text-xs sm:text-sm"
                    >
                      @if (hasRequestedRematch()) {
                        <span>⏳ Đang chờ đối thủ ({{ rematchCount() }}/2)</span>
                      } @else if (opponentRequestedRematch()) {
                        <span>🔁 Chấp nhận chơi lại! (1/2)</span>
                      } @else {
                        <span>🔁 Chơi lại (Đổi bên)</span>
                      }
                    </button>
                    <button
                      type="button"
                      (click)="showGameOverModal.set(true)"
                      class="arena-btn arena-btn-gold px-3 text-xs sm:text-sm"
                    >
                      🏆 Kết quả
                    </button>
                  </div>
                } @else {
                  <div class="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      (click)="addFiveMinutes()"
                      [disabled]="r.status !== 'playing' || busyAction()"
                      class="arena-btn arena-btn-secondary px-2 text-xs sm:text-sm"
                      title="Cộng thêm 5 phút cho đối thủ"
                    >
                      <span>⏱️</span>
                      <span>+5p</span>
                    </button>

                    <button
                      type="button"
                      (click)="offerDraw()"
                      [disabled]="
                        r.status !== 'playing' || busyAction() || r.draw_offer_by === role()
                      "
                      class="arena-btn arena-btn-secondary px-2 text-xs sm:text-sm"
                    >
                      <span>🤝</span>
                      <span>{{ r.draw_offer_by === role() ? 'Đã gửi' : 'Cầu hòa' }}</span>
                    </button>

                    <button
                      type="button"
                      (click)="openResignConfirm()"
                      [disabled]="r.status !== 'playing' || busyAction()"
                      class="arena-btn arena-btn-danger px-2 text-xs sm:text-sm"
                    >
                      <span>🏳️</span>
                      <span>Đầu hàng</span>
                    </button>
                  </div>
                }
              } @else {
                <!-- Spectator Controls -->
                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    (click)="toggleSpectatorFlip()"
                    class="arena-btn arena-btn-secondary flex-1 text-xs sm:text-sm"
                  >
                    <span>🔄</span>
                    <span>Xoay bàn cờ</span>
                  </button>
                  @if (r.status === 'finished') {
                    <button
                      type="button"
                      (click)="showGameOverModal.set(true)"
                      class="arena-btn arena-btn-gold px-3 text-xs sm:text-sm"
                    >
                      🏆 Kết quả
                    </button>
                  }
                </div>
              }
            </div>

            <!-- Emoji Reaction Bar -->
            <div class="arena-panel p-2.5 sm:p-3">
              <div class="flex items-center justify-between mb-1.5">
                <span class="text-[10px] font-extrabold uppercase tracking-widest text-muted">
                  Emoji Reaction
                </span>
                <span class="text-[10px] font-semibold text-muted">Live Broadcast</span>
              </div>
              <div class="grid grid-cols-5 gap-1.5 sm:gap-2">
                @for (emo of emojis; track emo) {
                  <button
                    type="button"
                    (click)="sendEmoji(emo)"
                    [disabled]="emojiCooldown()"
                    [attr.aria-label]="'Thả cảm xúc ' + emo"
                    class="arena-btn arena-btn-secondary px-0 text-xl sm:text-2xl hover:scale-105"
                  >
                    {{ emo }}
                  </button>
                }
              </div>
            </div>
          </aside>
        </div>
      }
    </div>

    <!-- Modal 1: Pawn Promotion -->
    @if (pendingPromotion(); as promo) {
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-xs">
        <div class="arena-panel animate-pop-in w-[92vw] max-w-sm p-5">
          <span
            class="inline-block rounded-md border border-amber-500/50 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-widest text-amber-500 mb-2"
          >
            PHONG CẤP TỐT
          </span>
          <h3 class="font-display text-xl font-extrabold text-main mb-4">
            Chọn quân cờ muốn phong cấp
          </h3>

          <div class="grid grid-cols-4 gap-2.5 mb-4">
            @for (choice of promotionChoices; track choice.type) {
              <button
                type="button"
                (click)="confirmPromotion(choice.type)"
                class="arena-btn arena-btn-secondary flex-col gap-1 p-2"
              >
                <div class="h-12 w-12">
                  <app-chess-piece [type]="choice.type" [color]="promo.color" />
                </div>
                <span class="text-xs font-extrabold">{{ choice.label }}</span>
              </button>
            }
          </div>

          <button
            type="button"
            (click)="pendingPromotion.set(null)"
            class="arena-btn arena-btn-sm arena-btn-secondary w-full text-xs text-muted"
          >
            Hủy nước đi
          </button>
        </div>
      </div>
    }

    <!-- Modal 2: Resign Confirmation -->
    @if (showResignModal()) {
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-xs">
        <div class="arena-panel animate-pop-in w-[92vw] max-w-sm !border-red-500/60 p-5">
          <span
            class="inline-block rounded-md border border-red-500/50 bg-red-500/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-widest text-red-500 mb-2"
          >
            XÁC NHẬN ĐẦU HÀNG
          </span>
          <h3 class="font-display text-xl font-extrabold text-main mb-2">
            Bạn chắc chắn muốn đầu hàng?
          </h3>
          <p class="text-sm text-sub mb-5">
            Đối thủ sẽ được xử thắng ngay lập tức. Bạn vẫn có thể bấm Chơi lại sau đó.
          </p>
          <div class="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              (click)="showResignModal.set(false)"
              class="arena-btn arena-btn-secondary text-sm"
            >
              Đánh tiếp
            </button>
            <button
              type="button"
              (click)="confirmResign()"
              [disabled]="busyAction()"
              class="arena-btn arena-btn-danger text-sm"
            >
              🏳️ Đầu hàng
            </button>
          </div>
        </div>
      </div>
    }

    <!-- Modal 3: Opponent Disconnected -->
    @if (showDisconnectModal()) {
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-xs">
        <div class="arena-panel animate-pop-in w-[92vw] max-w-sm !border-red-500/60 p-5">
          <span
            class="inline-block rounded-md border border-red-500/50 bg-red-500/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-widest text-red-500 mb-2"
          >
            📡 ĐỐI THỦ ĐÃ RỜI PHÒNG
          </span>
          <h3 class="font-display text-xl font-extrabold text-main mb-2">
            Đối thủ bị mất kết nối!
          </h3>
          <p class="text-sm text-sub mb-5">
            Bạn có thể chờ đối thủ quay lại hoặc kết thúc ván cờ và nhận chiến thắng ngay bây giờ.
          </p>
          <div class="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              (click)="keepWaitingForOpponent()"
              class="arena-btn arena-btn-secondary text-sm"
            >
              ⏳ Chờ tiếp
            </button>
            <button
              type="button"
              (click)="claimWinByDisconnect()"
              [disabled]="busyAction()"
              class="arena-btn arena-btn-gold text-sm"
            >
              🏆 Nhận thắng luôn
            </button>
          </div>
        </div>
      </div>
    }

    <!-- Modal 4: Game Over & Rematch -->
    @if (showGameOverModal() && room(); as finishedRoom) {
      @if (finishedRoom.status === 'finished') {
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-xs">
          <div class="arena-panel animate-pop-in w-[92vw] max-w-sm p-5 text-center">
            <div class="text-5xl mb-2">{{ gameOverEmoji() }}</div>
            <span
              class="inline-block rounded-md border px-3 py-0.5 text-[10px] font-extrabold uppercase tracking-widest mb-2"
              [class]="gameOverBadgeClass()"
            >
              VÁN CỜ KẾT THÚC
            </span>
            <h3 class="font-display text-2xl font-extrabold text-main mb-1">
              {{ gameOverHeadline() }}
            </h3>
            <p class="text-sm font-semibold text-muted mb-5">
              {{ endReasonLabel(finishedRoom.end_reason) }}
            </p>

            <div class="space-y-2.5">
              @if (role() !== 'spectator') {
                <button
                  type="button"
                  (click)="requestRematch()"
                  [disabled]="busyAction() || hasRequestedRematch()"
                  class="arena-btn arena-btn-primary w-full text-base"
                >
                  @if (hasRequestedRematch()) {
                    <span>⏳ Đang chờ đối thủ... ({{ rematchCount() }}/2)</span>
                  } @else if (opponentRequestedRematch()) {
                    <span>🔁 Đối thủ muốn tái đấu! Chơi lại (1/2)</span>
                  } @else {
                    <span>🔁 Chơi lại (Tự đổi bên)</span>
                  }
                </button>
              }

              <div class="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  (click)="showGameOverModal.set(false)"
                  class="arena-btn arena-btn-secondary text-xs sm:text-sm"
                >
                  👀 Xem bàn cờ
                </button>
                <a routerLink="/chess" class="arena-btn arena-btn-gold text-xs sm:text-sm">
                  🏠 Về sảnh
                </a>
              </div>
            </div>
          </div>
        </div>
      }
    }
  `,
})
export class ChessRoomComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly chessService = inject(ChessService);
  private readonly identity = inject(IdentityService);
  private readonly toast = inject(ToastService);
  readonly sound = inject(SoundService);
  readonly voice = inject(VoiceChatService);

  readonly emojis = EMOJI_REACTIONS;
  readonly promotionChoices: { type: 'q' | 'r' | 'b' | 'n'; label: string }[] = [
    { type: 'q', label: 'Hậu' },
    { type: 'r', label: 'Xe' },
    { type: 'b', label: 'Tượng' },
    { type: 'n', label: 'Mã' },
  ];

  readonly roomCode = signal<string>('');
  readonly loading = signal<boolean>(true);
  readonly loadError = signal<string>('');
  readonly room = signal<ChessRoom | null>(null);
  readonly role = signal<PlayerRole>('spectator');
  readonly spectatorFlipped = signal<boolean>(false);

  // Realtime presence & emojis
  readonly presences = signal<PresencePayload[]>([]);
  readonly floatingEmojis = signal<FloatingEmoji[]>([]);
  readonly emojiCooldown = signal<boolean>(false);

  // Clocks
  readonly whiteRemainingMs = signal<number>(DEFAULT_TIME_MS);
  readonly blackRemainingMs = signal<number>(DEFAULT_TIME_MS);

  // Modals & Action state
  readonly busyAction = signal<boolean>(false);
  readonly pendingPromotion = signal<PromotionRequestEvent | null>(null);
  readonly showResignModal = signal<boolean>(false);
  readonly showDisconnectModal = signal<boolean>(false);
  readonly opponentDisconnected = signal<boolean>(false);
  readonly choseKeepWaiting = signal<boolean>(false);
  readonly showGameOverModal = signal<boolean>(false);

  private channel: RealtimeChannel | null = null;
  private clockInterval: ReturnType<typeof setInterval> | null = null;
  private waitingPollInterval: ReturnType<typeof setInterval> | null = null;
  private disconnectGraceTimer: ReturnType<typeof setTimeout> | null = null;
  private gameOverModalTimer: ReturnType<typeof setTimeout> | null = null;
  private opponentEverSeenOnline = false;
  private timeoutClaimedForRoomFen: string | null = null;
  private lastAppliedFingerprint = '';
  private clockOffsetMs = 0;
  private readonly positionCounts = new Map<string, number>();
  private nextEmojiId = 1;
  private readonly onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      this.refreshRoomFromDb();
    }
  };

  // Derived Chess state
  private readonly chessState = computed(() => {
    const fen = this.room()?.fen ?? INITIAL_CHESS_FEN;
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  });

  readonly currentTurn = computed<ChessColor>(() =>
    this.chessState().turn() === 'w' ? 'white' : 'black'
  );

  readonly isInCheck = computed(() => this.chessState().inCheck());

  readonly parsedLastMove = computed(() => parseLastMove(this.room()?.last_move));

  readonly capturedSummary = computed(() =>
    computeCapturedFromFen(this.room()?.fen ?? INITIAL_CHESS_FEN)
  );

  readonly myChessJsColor = computed<'w' | 'b' | null>(() => {
    const r = this.role();
    if (r === 'white') return 'w';
    if (r === 'black') return 'b';
    return null;
  });

  readonly isBoardFlipped = computed<boolean>(() => {
    const r = this.role();
    if (r === 'black') return true;
    if (r === 'white') return false;
    return this.spectatorFlipped();
  });

  readonly canMoveNow = computed<boolean>(() => {
    const r = this.room();
    const myRole = this.role();
    if (!r || r.status !== 'playing') return false;
    if (myRole === 'spectator') return false;
    return this.currentTurn() === myRole && !this.busyAction();
  });

  readonly spectatorCount = computed<number>(() => {
    const r = this.room();
    const uniqueSpectators = new Set<string>();
    for (const p of this.presences()) {
      const isPlayer = r && (p.player_id === r.white_id || p.player_id === r.black_id);
      if (!isPlayer) {
        uniqueSpectators.add(p.player_id);
      }
    }
    return uniqueSpectators.size;
  });

  private readonly onlinePlayerIds = computed<Set<string>>(() => {
    const set = new Set<string>();
    for (const p of this.presences()) {
      set.add(p.player_id);
    }
    return set;
  });

  readonly topSlot = computed<PlayerDisplaySlot | null>(() => {
    const color: ChessColor = this.isBoardFlipped() ? 'white' : 'black';
    return this.buildPlayerSlot(color);
  });

  readonly bottomSlot = computed<PlayerDisplaySlot | null>(() => {
    const color: ChessColor = this.isBoardFlipped() ? 'black' : 'white';
    return this.buildPlayerSlot(color);
  });

  readonly incomingDrawOffer = computed<boolean>(() => {
    const r = this.room();
    const myRole = this.role();
    if (!r || r.status !== 'playing' || myRole === 'spectator') return false;
    return r.draw_offer_by !== null && r.draw_offer_by !== myRole;
  });

  readonly showWaitingReconnectBanner = computed<boolean>(() => {
    const r = this.room();
    return Boolean(
      r &&
        r.status === 'playing' &&
        this.role() !== 'spectator' &&
        this.opponentDisconnected() &&
        this.choseKeepWaiting()
    );
  });

  readonly hasRequestedRematch = computed<boolean>(() => {
    const r = this.room();
    const myRole = this.role();
    if (!r || myRole === 'spectator') return false;
    return myRole === 'white' ? Boolean(r.rematch_white) : Boolean(r.rematch_black);
  });

  readonly opponentRequestedRematch = computed<boolean>(() => {
    const r = this.room();
    const myRole = this.role();
    if (!r || myRole === 'spectator') return false;
    return myRole === 'white' ? Boolean(r.rematch_black) : Boolean(r.rematch_white);
  });

  readonly rematchCount = computed<number>(() => {
    const r = this.room();
    if (!r) return 0;
    return (r.rematch_white ? 1 : 0) + (r.rematch_black ? 1 : 0);
  });

  readonly matchStatusLabel = computed<string>(() => {
    const r = this.room();
    if (!r) return '';
    if (r.status === 'waiting') return '⏳ Đang chờ đối thủ tham gia...';
    if (r.status === 'finished') {
      if (r.winner === 'draw') return '🤝 Ván cờ hòa';
      return r.winner === 'white' ? '🏆 Quân Trắng chiến thắng!' : '🏆 Quân Đen chiến thắng!';
    }
    const turn = this.currentTurn();
    const myRole = this.role();
    if (myRole !== 'spectator' && turn === myRole) {
      return '⚡ Tới lượt bạn đi!';
    }
    return turn === 'white' ? '♔ Lượt quân Trắng' : '♚ Lượt quân Đen';
  });

  ngOnInit(): void {
    const rawCode = (this.route.snapshot.paramMap.get('roomCode') ?? '').trim().toUpperCase();
    if (!rawCode) {
      this.router.navigateByUrl('/chess');
      return;
    }
    this.roomCode.set(rawCode);

    // Require player identity before entering room!
    this.identity.requireIdentity(() => {
      this.initializeRoom(rawCode);
    }, true);
  }

  ngOnDestroy(): void {
    const r = this.room();
    const myId = this.identity.player()?.id ?? '';
    if (r && myId && r.status === 'waiting') {
      const otherOnlineHumans = new Set(
        this.presences()
          .filter((p) => p.player_id !== myId)
          .map((p) => p.player_id)
      ).size;
      if (otherOnlineHumans === 0) {
        void this.chessService.deleteRoom(r.room_code);
      }
    }
    this.cleanupSubscriptions();
  }

  retryLoad(): void {
    const code = this.roomCode();
    if (!code) return;
    this.identity.requireIdentity(() => {
      this.initializeRoom(code);
    }, true);
  }

  private async initializeRoom(code: string): Promise<void> {
    const player = this.identity.player();
    if (!player) return;

    this.loading.set(true);
    this.loadError.set('');
    this.cleanupSubscriptions();

    const res = await this.chessService.joinRoom(code, player);
    if (!res.ok || !res.data) {
      this.loading.set(false);
      this.loadError.set(res.error ?? 'Không thể tham gia phòng cờ.');
      return;
    }

    const joinedRoom = res.data;
    const assignedRole = res.role ?? this.chessService.resolveRole(joinedRoom, player.id);

    this.room.set(joinedRoom);
    this.lastAppliedFingerprint = this.roomFingerprint(joinedRoom);
    this.role.set(assignedRole);
    this.clockOffsetMs = 0;
    this.resetPositionCounts(joinedRoom.fen);
    this.syncClocksFromRoom(joinedRoom);
    this.loading.set(false);
    void this.voice.joinRoom(`chess:${joinedRoom.room_code}`, player.id);

    if (joinedRoom.status === 'finished') {
      this.showGameOverModal.set(true);
    }

    // Subscribe to Realtime (postgres_changes + room_sync broadcast + presence + emoji)
    this.channel = this.chessService.subscribeToRoom(joinedRoom.room_code, player, assignedRole, {
      onRoomChange: (updated) => this.handleRealtimeRoomUpdate(updated, false),
      onPresenceSync: (list) => this.handlePresenceSync(list),
      onEmojiBroadcast: (payload) => this.spawnFloatingEmoji(payload.emoji, payload.senderName),
      onSubscribed: () => {
        // Immediately broadcast joined state so waiting host updates in <50ms
        const latest = this.room();
        if (latest && latest.status === 'playing' && this.role() !== 'spectator') {
          this.chessService.broadcastRoomState(this.channel, latest);
        }
      },
    });

    // Start local 200ms clock tick
    this.clockInterval = setInterval(() => this.onClockTick(), 200);

    // Fallback poll every 3s ONLY while status === 'waiting' so host never misses a joiner
    this.waitingPollInterval = setInterval(() => {
      if (this.room()?.status === 'waiting') {
        this.refreshRoomFromDb();
      }
    }, 3000);

    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private async refreshRoomFromDb(): Promise<void> {
    const code = this.roomCode();
    if (!code) return;
    const res = await this.chessService.getRoom(code);
    if (res.ok && res.data) {
      this.handleRealtimeRoomUpdate(res.data, false, false);
    }
  }

  private syncedNowMs(): number {
    return Date.now() - this.clockOffsetMs;
  }

  private resetPositionCounts(fen: string): void {
    this.positionCounts.clear();
    const key = getFenPositionKey(fen);
    this.positionCounts.set(key, 1);
  }

  private recordPosition(fen: string): void {
    const key = getFenPositionKey(fen);
    this.positionCounts.set(key, (this.positionCounts.get(key) ?? 0) + 1);
  }

  private roomFingerprint(r: ChessRoom): string {
    return [
      r.status,
      r.white_id,
      r.black_id,
      r.fen,
      r.white_time_ms,
      r.black_time_ms,
      r.last_move_at,
      r.draw_offer_by,
      r.winner,
      r.end_reason,
      r.rematch_white,
      r.rematch_black,
    ].join('|');
  }

  private cleanupSubscriptions(): void {
    this.voice.leaveRoom();
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    if (this.clockInterval) {
      clearInterval(this.clockInterval);
      this.clockInterval = null;
    }
    if (this.waitingPollInterval) {
      clearInterval(this.waitingPollInterval);
      this.waitingPollInterval = null;
    }
    if (this.disconnectGraceTimer) {
      clearTimeout(this.disconnectGraceTimer);
      this.disconnectGraceTimer = null;
    }
    if (this.gameOverModalTimer) {
      clearTimeout(this.gameOverModalTimer);
      this.gameOverModalTimer = null;
    }
    if (this.channel) {
      this.chessService.removeChannel(this.channel);
      this.channel = null;
    }
  }

  private buildPlayerSlot(color: ChessColor): PlayerDisplaySlot | null {
    const r = this.room();
    if (!r) return null;

    const myId = this.identity.player()?.id;
    const slotId = color === 'white' ? r.white_id : r.black_id;
    const slotName =
      color === 'white'
        ? r.white_name || 'Đang chờ quân Trắng...'
        : r.black_name || 'Đang chờ quân Đen...';

    const timeMs = color === 'white' ? this.whiteRemainingMs() : this.blackRemainingMs();
    const captured = this.capturedSummary();

    return {
      color,
      name: slotName,
      isMe: Boolean(slotId && myId && slotId === myId),
      isOnline: Boolean(slotId && this.onlinePlayerIds().has(slotId)),
      isTurn: this.currentTurn() === color,
      timeMs,
      timeFormatted: formatChessClock(timeMs),
      isLowTime: timeMs <= 30_000,
      capturedPieces: color === 'white' ? captured.byWhite : captured.byBlack,
      capturedColor: color === 'white' ? 'b' : 'w',
      advantage: color === 'white' ? captured.whiteAdvantage : captured.blackAdvantage,
    };
  }

  private handleRealtimeRoomUpdate(
    updated: ChessRoom,
    isLocalWrite = false,
    isLivePush = true
  ): void {
    const fingerprint = this.roomFingerprint(updated);
    if (fingerprint === this.lastAppliedFingerprint) {
      return;
    }
    this.lastAppliedFingerprint = fingerprint;

    const prev = this.room();
    const myId = this.identity.player()?.id;

    // Detect Rematch reset (finished -> playing & sides swapped)
    const isRematchStart =
      prev?.status === 'finished' && updated.status === 'playing';

    // Sync cross-device clock offset whenever a live move/start updates last_move_at
    if (updated.last_move_at && updated.last_move_at !== prev?.last_move_at) {
      if (isLocalWrite) {
        this.clockOffsetMs = 0;
      } else if (isLivePush) {
        const writerTs = Date.parse(updated.last_move_at);
        if (!Number.isNaN(writerTs)) {
          const rawOffset = Date.now() - writerTs;
          this.clockOffsetMs = Math.abs(rawOffset) > 1500 ? rawOffset : 0;
        }
      }
    }

    if (isRematchStart) {
      this.resetPositionCounts(updated.fen);
    } else if (prev && prev.fen !== updated.fen) {
      this.recordPosition(updated.fen);
    }

    if (myId) {
      const nextRole = this.chessService.resolveRole(updated, myId);
      if (nextRole !== this.role()) {
        this.role.set(nextRole);
        // Update presence payload role on rematch swap
        const player = this.identity.player();
        if (player && this.channel) {
          this.channel
            .track({
              player_id: player.id,
              player_name: player.name,
              role: nextRole,
              joined_at: new Date().toISOString(),
            } satisfies PresencePayload)
            .catch(() => {});
        }
      }
    }

    // Detect +5 min time bonus notification
    if (prev && updated.status === 'playing' && prev.status === 'playing') {
      const whiteDelta = (updated.white_time_ms ?? 0) - (prev.white_time_ms ?? 0);
      const blackDelta = (updated.black_time_ms ?? 0) - (prev.black_time_ms ?? 0);
      if (whiteDelta >= 250_000) {
        this.toast.show('⏱️ Quân Trắng vừa được cộng thêm +5 phút!', 'info');
      } else if (blackDelta >= 250_000) {
        this.toast.show('⏱️ Quân Đen vừa được cộng thêm +5 phút!', 'info');
      }
    }

    // Play move/capture/check audio on FEN change
    if (prev && prev.fen !== updated.fen && !isRematchStart) {
      this.playSoundForFenTransition(prev.fen, updated.fen);
    }

    // Opponent just joined waiting room
    if (prev?.status === 'waiting' && updated.status === 'playing') {
      this.sound.playCheck();
      this.toast.show('⚔️ Đối thủ đã vào phòng! Trận đấu bắt đầu!', 'success');
    }

    this.room.set(updated);
    this.syncClocksFromRoom(updated);

    if (isRematchStart) {
      if (this.gameOverModalTimer) {
        clearTimeout(this.gameOverModalTimer);
        this.gameOverModalTimer = null;
      }
      this.showGameOverModal.set(false);
      this.showDisconnectModal.set(false);
      this.opponentDisconnected.set(false);
      this.choseKeepWaiting.set(false);
      this.timeoutClaimedForRoomFen = null;
      this.sound.playClick();
      this.toast.show('🔁 Ván mới bắt đầu! Hai bên đã tự động đổi màu quân.', 'success');
    }

    if (prev?.status !== 'finished' && updated.status === 'finished') {
      this.showDisconnectModal.set(false);
      this.showResignModal.set(false);
      this.pendingPromotion.set(null);
      const myRole = this.role();
      const won = myRole !== 'spectator' && updated.winner === myRole;
      const lost =
        myRole !== 'spectator' &&
        updated.winner !== 'draw' &&
        updated.winner !== null &&
        updated.winner !== myRole;
      this.sound.playGameOver(won);
      if (lost) {
        if (this.gameOverModalTimer) clearTimeout(this.gameOverModalTimer);
        this.gameOverModalTimer = setTimeout(() => {
          this.gameOverModalTimer = null;
          if (this.room()?.status === 'finished') {
            this.showGameOverModal.set(true);
          }
        }, 5000);
      } else {
        this.showGameOverModal.set(true);
      }
    }
  }

  private playSoundForFenTransition(oldFen: string, newFen: string): void {
    try {
      const nextChess = new Chess(newFen);
      if (nextChess.inCheck()) {
        this.sound.playCheck();
        return;
      }
      const oldPieces = (oldFen.split(' ')[0] ?? '').replace(/[^a-zA-Z]/g, '').length;
      const newPieces = (newFen.split(' ')[0] ?? '').replace(/[^a-zA-Z]/g, '').length;
      if (newPieces < oldPieces) {
        this.sound.playCapture();
      } else {
        this.sound.playMove();
      }
    } catch {
      this.sound.playMove();
    }
  }

  private handlePresenceSync(list: PresencePayload[]): void {
    this.presences.set(list);

    const r = this.room();
    // If we are still waiting and another user appeared in presence, immediately refresh DB
    if (r?.status === 'waiting' && list.length > 1) {
      this.refreshRoomFromDb();
    }

    const myRole = this.role();
    if (!r || myRole === 'spectator') return;

    const opponentId = myRole === 'white' ? r.black_id : r.white_id;
    if (!opponentId) return;

    const opponentOnline = list.some((p) => p.player_id === opponentId);

    if (opponentOnline) {
      this.opponentEverSeenOnline = true;
      if (this.disconnectGraceTimer) {
        clearTimeout(this.disconnectGraceTimer);
        this.disconnectGraceTimer = null;
      }
      if (this.opponentDisconnected()) {
        this.opponentDisconnected.set(false);
        this.showDisconnectModal.set(false);
        this.choseKeepWaiting.set(false);
        this.toast.show('✅ Đối thủ đã quay lại phòng!', 'success');
      }
      return;
    }

    // Opponent is offline while playing (after having been online)
    if (r.status === 'playing' && this.opponentEverSeenOnline && !this.opponentDisconnected()) {
      if (!this.disconnectGraceTimer) {
        this.disconnectGraceTimer = setTimeout(() => {
          this.disconnectGraceTimer = null;
          const latestRoom = this.room();
          const stillOffline = !this.onlinePlayerIds().has(opponentId);
          if (latestRoom?.status === 'playing' && stillOffline) {
            this.opponentDisconnected.set(true);
            if (!this.choseKeepWaiting()) {
              this.showDisconnectModal.set(true);
            }
          }
        }, 3000);
      }
    }
  }

  private syncClocksFromRoom(r: ChessRoom): void {
    const { whiteMs, blackMs } = this.chessService.computeRemainingTimes(r, this.syncedNowMs());
    this.whiteRemainingMs.set(whiteMs);
    this.blackRemainingMs.set(blackMs);
  }

  private onClockTick(): void {
    const r = this.room();
    if (!r || r.status !== 'playing') return;

    const nowMs = this.syncedNowMs();
    const { whiteMs, blackMs } = this.chessService.computeRemainingTimes(r, nowMs);
    this.whiteRemainingMs.set(whiteMs);
    this.blackRemainingMs.set(blackMs);

    // Trigger timeout once when either player's clock reaches 0
    if ((whiteMs <= 0 || blackMs <= 0) && this.timeoutClaimedForRoomFen !== r.fen) {
      const timedOutColor: ChessColor = whiteMs <= 0 ? 'white' : 'black';
      const opponentColor: ChessColor = timedOutColor === 'white' ? 'black' : 'white';
      const opponentCanMate = hasSufficientMaterialForMate(r.fen, opponentColor);
      // Only active players trigger the DB update to avoid spectator writes
      if (this.role() !== 'spectator') {
        this.timeoutClaimedForRoomFen = r.fen;
        this.chessService.claimTimeout(r, timedOutColor, opponentCanMate, nowMs).then((res) => {
          if (res.ok && res.data) {
            this.handleRealtimeRoomUpdate(res.data, true);
            this.chessService.broadcastRoomState(this.channel, res.data);
          }
        });
      }
    }
  }

  // Board Move & Promotion
  onBoardMove(event: BoardMoveEvent): void {
    this.executeMove(event.from, event.to);
  }

  onPromotionRequired(event: PromotionRequestEvent): void {
    this.sound.playClick();
    this.pendingPromotion.set(event);
  }

  confirmPromotion(piece: 'q' | 'r' | 'b' | 'n'): void {
    const promo = this.pendingPromotion();
    if (!promo) return;
    this.pendingPromotion.set(null);
    this.executeMove(promo.from, promo.to, piece);
  }

  private async executeMove(
    from: Square,
    to: Square,
    promotion?: 'q' | 'r' | 'b' | 'n'
  ): Promise<void> {
    const r = this.room();
    const myRole = this.role();
    if (!r || r.status !== 'playing' || myRole === 'spectator' || this.busyAction()) return;

    const chess = new Chess(r.fen);
    let move;
    try {
      move = chess.move({ from, to, promotion: promotion ?? 'q' });
    } catch {
      return;
    }
    if (!move) return;

    const nextFen = chess.fen();
    const nextPosKey = getFenPositionKey(nextFen);
    const isThreefold = (this.positionCounts.get(nextPosKey) ?? 0) + 1 >= 3;

    // Determine end of game
    let status: 'playing' | 'finished' = 'playing';
    let winner: ChessColor | 'draw' | null = null;
    let endReason: string | null = null;

    if (chess.isCheckmate()) {
      status = 'finished';
      winner = myRole;
      endReason = 'checkmate';
    } else if (chess.isStalemate()) {
      status = 'finished';
      winner = 'draw';
      endReason = 'stalemate';
    } else if (chess.isInsufficientMaterial()) {
      status = 'finished';
      winner = 'draw';
      endReason = 'insufficient_material';
    } else if (isThreefold || chess.isThreefoldRepetition()) {
      status = 'finished';
      winner = 'draw';
      endReason = 'threefold_repetition';
    } else if (chess.isDraw()) {
      status = 'finished';
      winner = 'draw';
      endReason = 'draw';
    }

    this.busyAction.set(true);
    try {
      const res = await this.chessService.commitMove({
        room: r,
        nextFen,
        lastMove: { from, to },
        status,
        winner,
        endReason,
        nowMs: this.syncedNowMs(),
      });

      if (!res.ok) {
        this.toast.show(res.error ?? 'Không thể lưu nước đi.', 'danger');
        void this.refreshRoomFromDb();
        return;
      }
      if (res.data) {
        this.handleRealtimeRoomUpdate(res.data, true);
        this.chessService.broadcastRoomState(this.channel, res.data);
      }
    } finally {
      this.busyAction.set(false);
    }
  }

  // Match Actions
  async addFiveMinutes(): Promise<void> {
    const r = this.room();
    const myRole = this.role();
    if (!r || myRole === 'spectator' || r.status !== 'playing' || this.busyAction()) return;

    this.sound.playClick();
    this.busyAction.set(true);
    try {
      const res = await this.chessService.addTimeToOpponent(r, myRole);
      if (!res.ok) {
        this.toast.show(res.error ?? 'Không thể tăng giờ.', 'danger');
        return;
      }
      if (res.data) {
        this.handleRealtimeRoomUpdate(res.data);
        this.chessService.broadcastRoomState(this.channel, res.data);
      }
      this.toast.show('⏱️ Đã cộng thêm +5 phút cho đối thủ!', 'success');
    } finally {
      this.busyAction.set(false);
    }
  }

  async offerDraw(): Promise<void> {
    const r = this.room();
    const myRole = this.role();
    if (!r || myRole === 'spectator' || r.status !== 'playing' || this.busyAction()) return;

    this.sound.playClick();
    this.busyAction.set(true);
    try {
      const res = await this.chessService.offerDraw(r, myRole);
      if (!res.ok) {
        this.toast.show(res.error ?? 'Không thể gửi đề nghị hòa.', 'danger');
        return;
      }
      if (res.data) {
        this.handleRealtimeRoomUpdate(res.data);
        this.chessService.broadcastRoomState(this.channel, res.data);
      }
      this.toast.show('🤝 Đã gửi lời đề nghị hòa tới đối thủ.', 'info');
    } finally {
      this.busyAction.set(false);
    }
  }

  async respondDraw(accept: boolean): Promise<void> {
    const r = this.room();
    if (!r || this.busyAction()) return;

    this.sound.playClick();
    this.busyAction.set(true);
    try {
      const res = await this.chessService.respondDraw(r, accept, this.syncedNowMs());
      if (!res.ok) {
        this.toast.show(res.error ?? 'Không thể phản hồi đề nghị hòa.', 'danger');
        return;
      }
      if (res.data) {
        this.handleRealtimeRoomUpdate(res.data, true);
        this.chessService.broadcastRoomState(this.channel, res.data);
      }
      if (!accept) {
        this.toast.show('Đã từ chối đề nghị hòa. Tiếp tục trận đấu!', 'info');
      }
    } finally {
      this.busyAction.set(false);
    }
  }

  openResignConfirm(): void {
    this.sound.playClick();
    this.showResignModal.set(true);
  }

  async confirmResign(): Promise<void> {
    const r = this.room();
    const myRole = this.role();
    if (!r || myRole === 'spectator' || this.busyAction()) return;

    this.showResignModal.set(false);
    this.busyAction.set(true);
    try {
      const res = await this.chessService.resign(r, myRole, this.syncedNowMs());
      if (!res.ok) {
        this.toast.show(res.error ?? 'Không thể đầu hàng.', 'danger');
        return;
      }
      if (res.data) {
        this.handleRealtimeRoomUpdate(res.data, true);
        this.chessService.broadcastRoomState(this.channel, res.data);
      }
    } finally {
      this.busyAction.set(false);
    }
  }

  keepWaitingForOpponent(): void {
    this.sound.playClick();
    this.showDisconnectModal.set(false);
    this.choseKeepWaiting.set(true);
  }

  async claimWinByDisconnect(): Promise<void> {
    const r = this.room();
    const myRole = this.role();
    if (!r || myRole === 'spectator' || this.busyAction()) return;

    this.showDisconnectModal.set(false);
    this.busyAction.set(true);
    try {
      const res = await this.chessService.claimDisconnectWin(r, myRole, this.syncedNowMs());
      if (!res.ok) {
        this.toast.show(res.error ?? 'Không thể xử thắng.', 'danger');
        return;
      }
      if (res.data) {
        this.handleRealtimeRoomUpdate(res.data, true);
        this.chessService.broadcastRoomState(this.channel, res.data);
      }
    } finally {
      this.busyAction.set(false);
    }
  }

  async requestRematch(): Promise<void> {
    const r = this.room();
    const myRole = this.role();
    if (!r || myRole === 'spectator' || r.status !== 'finished' || this.busyAction()) return;

    this.sound.playClick();
    this.busyAction.set(true);
    try {
      const res = await this.chessService.requestRematch(r, myRole);
      if (!res.ok) {
        this.toast.show(res.error ?? 'Không thể tạo ván chơi lại.', 'danger');
        return;
      }
      if (res.data) {
        this.handleRealtimeRoomUpdate(res.data, true);
        this.chessService.broadcastRoomState(this.channel, res.data);
      }
    } finally {
      this.busyAction.set(false);
    }
  }

  toggleSpectatorFlip(): void {
    this.sound.playClick();
    this.spectatorFlipped.update((v) => !v);
  }

  async copyInviteLink(): Promise<void> {
    this.sound.playClick();
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      this.toast.show('Đã copy link!', 'success');
    } catch {
      // Fallback for older mobile browsers
      const input = document.createElement('input');
      input.value = url;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      this.toast.show('Đã copy link!', 'success');
    }
  }

  async sendEmoji(emoji: string): Promise<void> {
    if (this.emojiCooldown()) return;
    const senderName = this.identity.player()?.name ?? 'Người chơi';

    this.emojiCooldown.set(true);
    setTimeout(() => this.emojiCooldown.set(false), 550);

    await this.chessService.sendEmoji(this.channel, emoji, senderName);
  }

  private spawnFloatingEmoji(emoji: string, senderName: string): void {
    this.sound.playEmoji();
    const id = this.nextEmojiId++;
    const leftPercent = 18 + Math.random() * 64;
    this.floatingEmojis.update((list) => [...list, { id, emoji, senderName, leftPercent }]);

    setTimeout(() => {
      this.floatingEmojis.update((list) => list.filter((e) => e.id !== id));
    }, 2400);
  }

  // Visual Helpers
  clockClass(slot: PlayerDisplaySlot, isPlaying: boolean): string {
    if (isPlaying && slot.isTurn && slot.isLowTime) {
      return '!border-red-500 !bg-red-600 !text-white animate-pulse';
    }
    if (isPlaying && slot.isTurn) {
      return slot.isMe
        ? '!border-cyan-500 !text-cyan-500'
        : '!border-amber-500 !text-amber-500';
    }
    return '';
  }

  statusStripClass(): string {
    const r = this.room();
    if (!r) return 'arena-chip';
    if (r.status === 'finished') return 'border-violet-500/60 bg-violet-500/15 text-violet-500';
    if (this.isInCheck()) return 'border-red-500/60 bg-red-500/15 text-red-500';
    if (this.canMoveNow()) return 'border-cyan-500/60 bg-cyan-500/15 text-cyan-500';
    return 'arena-chip';
  }

  gameOverEmoji(): string {
    const r = this.room();
    const myRole = this.role();
    if (!r) return '♟️';
    if (r.winner === 'draw') return '🤝';
    if (myRole === 'spectator') return '🏆';
    return r.winner === myRole ? '🏆' : '💪';
  }

  gameOverBadgeClass(): string {
    const r = this.room();
    const myRole = this.role();
    if (!r || r.winner === 'draw') return 'border-cyan-500/50 bg-cyan-500/15 text-cyan-500';
    if (myRole === 'spectator') return 'border-amber-500/50 bg-amber-500/15 text-amber-500';
    return r.winner === myRole
      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-500'
      : 'border-red-500/50 bg-red-500/15 text-red-500';
  }

  gameOverHeadline(): string {
    const r = this.room();
    const myRole = this.role();
    if (!r) return '';
    if (r.winner === 'draw') return 'Ván cờ hòa!';
    if (myRole === 'spectator') {
      return r.winner === 'white'
        ? `${r.white_name || 'Quân Trắng'} thắng!`
        : `${r.black_name || 'Quân Đen'} thắng!`;
    }
    return r.winner === myRole ? 'Bạn đã chiến thắng!' : 'Bạn đã thua ván này!';
  }

  endReasonLabel(reason: string | null): string {
    switch (reason) {
      case 'checkmate':
        return 'Chiếu hết (Checkmate)';
      case 'timeout':
        return 'Hết thời gian (Timeout)';
      case 'timeout_insufficient_material':
        return 'Hết giờ — Hòa do đối thủ không đủ lực lượng chiếu hết';
      case 'resign':
        return 'Đối thủ đã đầu hàng';
      case 'draw_agreement':
        return 'Hai bên đồng ý hòa';
      case 'opponent_left':
        return 'Đối thủ đã rời phòng / mất kết nối';
      case 'stalemate':
        return 'Hòa cờ — Hết nước đi hợp lệ (Stalemate)';
      case 'insufficient_material':
        return 'Hòa cờ — Không đủ lực lượng chiếu hết';
      case 'threefold_repetition':
        return 'Hòa cờ — Lặp lại thế cờ 3 lần';
      default:
        return 'Trận đấu đã khép lại';
    }
  }
}
