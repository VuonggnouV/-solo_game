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
import { IdentityService } from '../../../../core/services/identity.service';
import { SoundService } from '../../../../core/services/sound.service';
import { ToastService } from '../../../../core/services/toast.service';
import {
  EMOJI_REACTIONS,
  FloatingEmoji,
  formatChessClock,
} from '../../../chess/models/chess.models';
import {
  INITIAL_XIANGQI_FEN,
  XIANGQI_LABELS,
  XiangqiPieceType,
  XiangqiPos,
  XiangqiSide,
  applyXiangqiMove,
  isSideInCheck,
  parseXiangqiFen,
} from '../../engine/xiangqi.engine';
import {
  XIANGQI_DEFAULT_TIME_MS,
  XiangqiPresencePayload,
  XiangqiRole,
  XiangqiRoom,
  computeXiangqiCaptured,
  parseXiangqiLastMove,
} from '../../models/xiangqi.models';
import { XiangqiService } from '../../services/xiangqi.service';
import { XiangqiBoardComponent } from '../xiangqi-board/xiangqi-board.component';

interface XiangqiSlotVM {
  side: XiangqiSide;
  name: string;
  isMe: boolean;
  isOnline: boolean;
  isTurn: boolean;
  timeMs: number;
  timeFormatted: string;
  isLowTime: boolean;
  capturedHan: string[];
  capturedSide: XiangqiSide;
  advantage: number;
}

@Component({
  selector: 'app-xiangqi-room',
  standalone: true,
  imports: [RouterLink, XiangqiBoardComponent],
  template: `
    <div class="mx-auto w-full max-w-6xl px-2.5 py-2.5 sm:px-5 sm:py-4">
      @if (loading()) {
        <div class="neo-card-lg mx-auto mt-10 max-w-md bg-white p-8 text-center">
          <div class="text-4xl mb-3 animate-bounce">🏯</div>
          <h2 class="font-display text-xl font-extrabold text-ink mb-1">
            Đang kết nối phòng {{ roomCode() }}...
          </h2>
          <p class="text-sm font-medium text-neutral-600">Vui lòng chờ trong giây lát</p>
        </div>
      } @else if (loadError()) {
        <div class="neo-card-lg mx-auto mt-10 max-w-md bg-white p-6 text-center">
          <div class="text-4xl mb-3">😵</div>
          <h2 class="font-display text-xl font-extrabold text-ink mb-2">Không thể vào phòng</h2>
          <p class="text-sm font-semibold text-neutral-700 mb-5">{{ loadError() }}</p>
          <div class="flex flex-col sm:flex-row gap-2.5 justify-center">
            <a routerLink="/xiangqi" class="neo-btn bg-neo-yellow text-sm">← Về sảnh Cờ Tướng</a>
            <button type="button" (click)="retryLoad()" class="neo-btn bg-white text-sm">
              🔄 Thử lại
            </button>
          </div>
        </div>
      } @else if (room(); as r) {
        <!-- Compact Top Bar -->
        <div
          class="mb-2.5 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 rounded-xl border-2 border-ink bg-white px-2.5 py-1.5 sm:px-3.5 sm:py-2 shadow-[3px_3px_0px_#111]"
        >
          <div class="flex items-center gap-1.5 sm:gap-2">
            <a
              routerLink="/xiangqi"
              (click)="sound.playClick()"
              aria-label="Quay lại sảnh Cờ Tướng"
              class="neo-btn neo-btn-sm bg-cream px-2.5 text-xs sm:text-sm"
            >
              <span>←</span>
              <span class="hidden sm:inline">Sảnh</span>
            </a>

            <button
              type="button"
              (click)="copyInviteLink()"
              class="neo-btn neo-btn-sm bg-neo-sky px-2.5 text-xs sm:text-sm"
              title="Bấm để copy link mời"
            >
              <span class="font-mono font-extrabold tracking-wider">{{ r.room_code }}</span>
              <span class="text-xs">🔗</span>
              <span class="hidden sm:inline text-xs font-extrabold">Copy link</span>
            </button>
          </div>

          <div class="flex items-center gap-1.5 sm:gap-2">
            <span
              class="neo-badge text-[11px] sm:text-xs"
              [class]="
                role() === 'spectator'
                  ? 'bg-neo-sky'
                  : role() === 'red'
                    ? 'bg-neo-coral/80'
                    : 'bg-neo-purple'
              "
            >
              @if (role() === 'red') {
                <span>帥 Đỏ</span>
              } @else if (role() === 'black') {
                <span>將 Đen</span>
              } @else {
                <span>👁️ Khán giả</span>
              }
            </span>

            <span class="neo-badge bg-cream text-[11px] sm:text-xs">
              <span>👁️</span>
              <span class="font-mono">{{ spectatorCount() }}</span>
              <span class="hidden sm:inline">khán giả</span>
            </span>

            <button
              type="button"
              (click)="sound.toggle()"
              class="neo-btn neo-btn-sm bg-white px-2 text-sm"
            >
              {{ sound.enabled() ? '🔊' : '🔇' }}
            </button>
          </div>
        </div>

        <!-- Waiting Opponent Banner -->
        @if (r.status === 'waiting') {
          <div
            class="mb-2.5 flex flex-col sm:flex-row items-center justify-between gap-2.5 rounded-xl border-2 border-ink bg-neo-yellow px-3.5 py-2.5 shadow-[4px_4px_0px_#111]"
          >
            <div class="flex items-center gap-2 text-center sm:text-left">
              <span class="text-xl animate-pulse">⏳</span>
              <div>
                <p class="text-xs sm:text-sm font-extrabold text-ink">
                  Đang chờ đối thủ vào phòng Cờ Tướng...
                </p>
                <p class="text-[11px] sm:text-xs font-semibold text-ink/80">
                  Gửi mã <span class="font-mono font-extrabold">{{ r.room_code }}</span> hoặc copy link mời bạn bè!
                </p>
              </div>
            </div>
            <button
              type="button"
              (click)="copyInviteLink()"
              class="neo-btn neo-btn-sm bg-white text-xs sm:text-sm shrink-0 w-full sm:w-auto"
            >
              <span>📋</span>
              <span>Copy link mời ngay</span>
            </button>
          </div>
        }

        <!-- Persistent Disconnect Banner -->
        @if (showWaitingReconnectBanner()) {
          <div
            class="mb-2.5 flex flex-col sm:flex-row items-center justify-between gap-2 rounded-xl border-2 border-ink bg-neo-coral px-3.5 py-2.5 shadow-[4px_4px_0px_#111] animate-pop-in"
          >
            <p class="text-xs sm:text-sm font-extrabold text-ink text-center sm:text-left">
              📡 Đối thủ đang mất kết nối / rời phòng.
            </p>
            <button
              type="button"
              (click)="claimWinByDisconnect()"
              [disabled]="busyAction()"
              class="neo-btn neo-btn-sm bg-neo-yellow text-xs sm:text-sm shrink-0 w-full sm:w-auto"
            >
              🏆 Đối thủ chưa quay lại? Nhận thắng luôn
            </button>
          </div>
        }

        <!-- Incoming Draw Offer Banner -->
        @if (incomingDrawOffer()) {
          <div
            class="mb-2.5 flex flex-col sm:flex-row items-center justify-between gap-2 rounded-xl border-2 border-ink bg-neo-purple px-3.5 py-2.5 shadow-[4px_4px_0px_#111] animate-pop-in"
          >
            <p class="text-xs sm:text-sm font-extrabold text-ink">
              🤝 Đối thủ đang đề nghị hòa ván cờ này!
            </p>
            <div class="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                (click)="respondDraw(true)"
                [disabled]="busyAction()"
                class="neo-btn neo-btn-sm flex-1 sm:flex-none bg-neo-lime text-xs sm:text-sm"
              >
                ✓ Đồng ý hòa
              </button>
              <button
                type="button"
                (click)="respondDraw(false)"
                [disabled]="busyAction()"
                class="neo-btn neo-btn-sm flex-1 sm:flex-none bg-white text-xs sm:text-sm"
              >
                ✕ Từ chối
              </button>
            </div>
          </div>
        }

        <!-- Responsive Layout: Portrait Stack on Mobile, 2 Columns on Desktop -->
        <div
          class="flex flex-col items-center gap-2.5 lg:grid lg:grid-cols-[minmax(0,1fr)_350px] lg:items-start lg:gap-6"
        >
          <!-- LEFT COLUMN: Mobile Bars + Xiangqi Board -->
          <div class="flex w-full flex-col items-center gap-2">
            <!-- Mobile-Only Top Bar -->
            @if (topSlot(); as top) {
              <div
                class="flex w-full max-w-[min(94vw,490px)] items-center justify-between gap-2 rounded-xl border-2 border-ink px-2.5 py-1.5 shadow-[3px_3px_0px_#111] lg:hidden"
                [class]="top.isTurn && r.status === 'playing' ? 'bg-neo-yellow/75' : 'bg-white'"
              >
                <div class="flex items-center gap-2 min-w-0">
                  <span
                    class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-ink text-base font-extrabold"
                    [class]="
                      top.side === 'red'
                        ? 'bg-[#FFFDF5] text-[#DC2626]'
                        : 'bg-ink text-white'
                    "
                  >
                    {{ top.side === 'red' ? '帥' : '將' }}
                  </span>
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5">
                      <span
                        class="h-2 w-2 shrink-0 rounded-full border border-ink"
                        [class]="top.isOnline ? 'bg-neo-lime' : 'bg-neutral-300'"
                      ></span>
                      <span class="truncate text-xs sm:text-sm font-extrabold text-ink">
                        {{ top.name }}
                      </span>
                    </div>
                    <div class="flex flex-wrap items-center gap-0.5 min-h-[14px]">
                      @for (han of top.capturedHan; track $index) {
                        <span
                          class="inline-flex h-4 w-4 items-center justify-center rounded-full border border-ink text-[9px] font-extrabold leading-none"
                          [class]="
                            top.capturedSide === 'red'
                              ? 'bg-[#FFFDF5] text-[#DC2626]'
                              : 'bg-neutral-200 text-ink'
                          "
                        >
                          {{ han }}
                        </span>
                      }
                      @if (top.advantage > 0) {
                        <span class="ml-0.5 font-mono text-[10px] font-extrabold text-ink/80">
                          +{{ top.advantage }}
                        </span>
                      }
                    </div>
                  </div>
                </div>

                <div
                  class="shrink-0 rounded-lg border-2 border-ink px-2.5 py-1 font-mono text-base sm:text-lg font-extrabold tracking-tight"
                  [class]="clockClass(top, r.status === 'playing')"
                >
                  {{ top.timeFormatted }}
                </div>
              </div>
            }

            <!-- Xiangqi Board + Floating Emojis -->
            <div class="relative w-full max-w-[min(94vw,490px)] lg:max-w-[min(76vh,540px)]">
              <app-xiangqi-board
                [fen]="r.fen"
                [flipped]="isBoardFlipped()"
                [interactive]="canMoveNow()"
                [allowedSide]="mySide()"
                [lastMove]="parsedLastMove()"
                (moveSelected)="onBoardMove($event)"
              />

              <!-- Floating Emojis -->
              <div
                class="pointer-events-none absolute inset-0 z-30 overflow-hidden rounded-xl"
                aria-hidden="true"
              >
                @for (item of floatingEmojis(); track item.id) {
                  <div
                    class="animate-float-emoji absolute bottom-4 flex flex-col items-center"
                    [style.left.%]="item.leftPercent"
                  >
                    <span class="text-4xl sm:text-5xl drop-shadow-[2px_2px_0px_#111]">
                      {{ item.emoji }}
                    </span>
                    <span
                      class="mt-0.5 max-w-[110px] truncate rounded-md border-2 border-ink bg-white px-1.5 py-0.5 text-[10px] font-extrabold text-ink shadow-[2px_2px_0px_#111]"
                    >
                      {{ item.senderName }}
                    </span>
                  </div>
                }
              </div>
            </div>

            <!-- Mobile-Only Bottom Bar -->
            @if (bottomSlot(); as bottom) {
              <div
                class="flex w-full max-w-[min(94vw,490px)] items-center justify-between gap-2 rounded-xl border-2 border-ink px-2.5 py-1.5 shadow-[3px_3px_0px_#111] lg:hidden"
                [class]="bottom.isTurn && r.status === 'playing' ? 'bg-neo-lime/80' : 'bg-white'"
              >
                <div class="flex items-center gap-2 min-w-0">
                  <span
                    class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-ink text-base font-extrabold"
                    [class]="
                      bottom.side === 'red'
                        ? 'bg-[#FFFDF5] text-[#DC2626]'
                        : 'bg-ink text-white'
                    "
                  >
                    {{ bottom.side === 'red' ? '帥' : '將' }}
                  </span>
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5">
                      <span
                        class="h-2 w-2 shrink-0 rounded-full border border-ink"
                        [class]="bottom.isOnline ? 'bg-neo-lime' : 'bg-neutral-300'"
                      ></span>
                      <span class="truncate text-xs sm:text-sm font-extrabold text-ink">
                        {{ bottom.name }}
                      </span>
                      @if (bottom.isMe) {
                        <span class="shrink-0 rounded border border-ink bg-neo-yellow px-1 text-[10px] font-extrabold">
                          Bạn
                        </span>
                      }
                    </div>
                    <div class="flex flex-wrap items-center gap-0.5 min-h-[14px]">
                      @for (han of bottom.capturedHan; track $index) {
                        <span
                          class="inline-flex h-4 w-4 items-center justify-center rounded-full border border-ink text-[9px] font-extrabold leading-none"
                          [class]="
                            bottom.capturedSide === 'red'
                              ? 'bg-[#FFFDF5] text-[#DC2626]'
                              : 'bg-neutral-200 text-ink'
                          "
                        >
                          {{ han }}
                        </span>
                      }
                      @if (bottom.advantage > 0) {
                        <span class="ml-0.5 font-mono text-[10px] font-extrabold text-ink/80">
                          +{{ bottom.advantage }}
                        </span>
                      }
                    </div>
                  </div>
                </div>

                <div
                  class="shrink-0 rounded-lg border-2 border-ink px-2.5 py-1 font-mono text-base sm:text-lg font-extrabold tracking-tight"
                  [class]="clockClass(bottom, r.status === 'playing')"
                >
                  {{ bottom.timeFormatted }}
                </div>
              </div>
            }
          </div>

          <!-- RIGHT COLUMN: Desktop Player Cards + Action & Emoji Bars -->
          <aside class="flex w-full max-w-[min(94vw,490px)] flex-col gap-2.5 lg:max-w-none">
            <!-- Desktop Player Cards -->
            <div class="hidden lg:flex flex-col gap-3 neo-card-lg bg-white p-4">
              @if (topSlot(); as top) {
                <div
                  class="rounded-xl border-2 border-ink p-3 transition-colors"
                  [class]="top.isTurn && r.status === 'playing' ? 'bg-neo-yellow/75' : 'bg-cream'"
                >
                  <div class="flex items-center justify-between gap-2 mb-1.5">
                    <div class="flex items-center gap-2 min-w-0">
                      <span
                        class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-ink text-lg font-extrabold"
                        [class]="
                          top.side === 'red'
                            ? 'bg-[#FFFDF5] text-[#DC2626]'
                            : 'bg-ink text-white'
                        "
                      >
                        {{ top.side === 'red' ? '帥' : '將' }}
                      </span>
                      <div class="min-w-0">
                        <div class="flex items-center gap-1.5">
                          <span
                            class="h-2.5 w-2.5 shrink-0 rounded-full border border-ink"
                            [class]="top.isOnline ? 'bg-neo-lime' : 'bg-neutral-300'"
                          ></span>
                          <span class="truncate text-sm font-extrabold text-ink">
                            {{ top.name }}
                          </span>
                        </div>
                        <span class="text-[11px] font-bold text-neutral-600">
                          Quân {{ top.side === 'red' ? 'Đỏ (Đi trước)' : 'Đen' }}
                        </span>
                      </div>
                    </div>

                    <div
                      class="shrink-0 rounded-lg border-2 border-ink px-3 py-1 font-mono text-xl font-extrabold"
                      [class]="clockClass(top, r.status === 'playing')"
                    >
                      {{ top.timeFormatted }}
                    </div>
                  </div>

                  <div class="flex flex-wrap items-center gap-1 min-h-[18px]">
                    @for (han of top.capturedHan; track $index) {
                      <span
                        class="inline-flex h-4 w-4 items-center justify-center rounded-full border border-ink text-[10px] font-extrabold leading-none"
                        [class]="
                          top.capturedSide === 'red'
                            ? 'bg-[#FFFDF5] text-[#DC2626]'
                            : 'bg-neutral-200 text-ink'
                        "
                      >
                        {{ han }}
                      </span>
                    }
                    @if (top.advantage > 0) {
                      <span class="ml-1 font-mono text-xs font-extrabold text-ink">
                        +{{ top.advantage }}
                      </span>
                    }
                  </div>
                </div>
              }

              <div
                class="flex items-center justify-between rounded-lg border-2 border-ink px-3 py-2 text-xs font-extrabold"
                [class]="statusStripClass()"
              >
                <span>{{ matchStatusLabel() }}</span>
                @if (isInCheck() && r.status === 'playing') {
                  <span class="rounded bg-ink px-1.5 py-0.5 text-white">CHIẾU TƯỚNG!</span>
                }
              </div>

              @if (bottomSlot(); as bottom) {
                <div
                  class="rounded-xl border-2 border-ink p-3 transition-colors"
                  [class]="bottom.isTurn && r.status === 'playing' ? 'bg-neo-lime/80' : 'bg-cream'"
                >
                  <div class="flex items-center justify-between gap-2 mb-1.5">
                    <div class="flex items-center gap-2 min-w-0">
                      <span
                        class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-ink text-lg font-extrabold"
                        [class]="
                          bottom.side === 'red'
                            ? 'bg-[#FFFDF5] text-[#DC2626]'
                            : 'bg-ink text-white'
                        "
                      >
                        {{ bottom.side === 'red' ? '帥' : '將' }}
                      </span>
                      <div class="min-w-0">
                        <div class="flex items-center gap-1.5">
                          <span
                            class="h-2.5 w-2.5 shrink-0 rounded-full border border-ink"
                            [class]="bottom.isOnline ? 'bg-neo-lime' : 'bg-neutral-300'"
                          ></span>
                          <span class="truncate text-sm font-extrabold text-ink">
                            {{ bottom.name }}
                          </span>
                          @if (bottom.isMe) {
                            <span class="shrink-0 rounded border border-ink bg-neo-yellow px-1 text-[10px] font-extrabold">
                              Bạn
                            </span>
                          }
                        </div>
                        <span class="text-[11px] font-bold text-neutral-600">
                          Quân {{ bottom.side === 'red' ? 'Đỏ (Đi trước)' : 'Đen' }}
                        </span>
                      </div>
                    </div>

                    <div
                      class="shrink-0 rounded-lg border-2 border-ink px-3 py-1 font-mono text-xl font-extrabold"
                      [class]="clockClass(bottom, r.status === 'playing')"
                    >
                      {{ bottom.timeFormatted }}
                    </div>
                  </div>

                  <div class="flex flex-wrap items-center gap-1 min-h-[18px]">
                    @for (han of bottom.capturedHan; track $index) {
                      <span
                        class="inline-flex h-4 w-4 items-center justify-center rounded-full border border-ink text-[10px] font-extrabold leading-none"
                        [class]="
                          bottom.capturedSide === 'red'
                            ? 'bg-[#FFFDF5] text-[#DC2626]'
                            : 'bg-neutral-200 text-ink'
                        "
                      >
                        {{ han }}
                      </span>
                    }
                    @if (bottom.advantage > 0) {
                      <span class="ml-1 font-mono text-xs font-extrabold text-ink">
                        +{{ bottom.advantage }}
                      </span>
                    }
                  </div>
                </div>
              }
            </div>

            <!-- Mobile Turn Strip -->
            <div
              class="flex lg:hidden items-center justify-between rounded-lg border-2 border-ink px-3 py-1.5 text-xs font-extrabold shadow-[2px_2px_0px_#111]"
              [class]="statusStripClass()"
            >
              <span>{{ matchStatusLabel() }}</span>
              @if (isInCheck() && r.status === 'playing') {
                <span class="rounded bg-ink px-1.5 py-0.5 text-[11px] text-white">CHIẾU!</span>
              }
            </div>

            <!-- Action Bar -->
            <div class="neo-card bg-white p-2.5 sm:p-3">
              @if (role() !== 'spectator') {
                @if (r.status === 'finished') {
                  <div class="flex gap-2">
                    <button
                      type="button"
                      (click)="requestRematch()"
                      [disabled]="busyAction() || hasRequestedRematch()"
                      class="neo-btn flex-1 bg-neo-lime text-xs sm:text-sm"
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
                      class="neo-btn bg-neo-yellow px-3 text-xs sm:text-sm"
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
                      class="neo-btn bg-neo-sky px-2 text-xs sm:text-sm"
                    >
                      <span>⏱️</span>
                      <span>+5p đối thủ</span>
                    </button>

                    <button
                      type="button"
                      (click)="offerDraw()"
                      [disabled]="
                        r.status !== 'playing' || busyAction() || r.draw_offer_by === role()
                      "
                      class="neo-btn bg-neo-purple px-2 text-xs sm:text-sm"
                    >
                      <span>🤝</span>
                      <span>{{ r.draw_offer_by === role() ? 'Đã gửi' : 'Cầu hòa' }}</span>
                    </button>

                    <button
                      type="button"
                      (click)="openResignConfirm()"
                      [disabled]="r.status !== 'playing' || busyAction()"
                      class="neo-btn bg-neo-coral px-2 text-xs sm:text-sm"
                    >
                      <span>🏳️</span>
                      <span>Đầu hàng</span>
                    </button>
                  </div>
                }
              } @else {
                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    (click)="toggleSpectatorFlip()"
                    class="neo-btn flex-1 bg-neo-sky text-xs sm:text-sm"
                  >
                    <span>🔄</span>
                    <span>Xoay bàn cờ</span>
                  </button>
                  @if (r.status === 'finished') {
                    <button
                      type="button"
                      (click)="showGameOverModal.set(true)"
                      class="neo-btn bg-neo-yellow px-3 text-xs sm:text-sm"
                    >
                      🏆 Kết quả
                    </button>
                  }
                </div>
              }
            </div>

            <!-- Emoji Reaction Bar -->
            <div class="neo-card bg-white p-2.5 sm:p-3">
              <div class="flex items-center justify-between mb-1.5">
                <span class="text-[11px] font-extrabold uppercase tracking-wide text-neutral-600">
                  Thả cảm xúc trực tiếp
                </span>
                <span class="text-[11px] font-bold text-neutral-500">Mọi người đều thấy</span>
              </div>
              <div class="grid grid-cols-5 gap-1.5 sm:gap-2">
                @for (emo of emojis; track emo) {
                  <button
                    type="button"
                    (click)="sendEmoji(emo)"
                    [disabled]="emojiCooldown()"
                    [attr.aria-label]="'Thả cảm xúc ' + emo"
                    class="neo-btn bg-cream px-0 text-xl sm:text-2xl"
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

    <!-- Resign Confirm Modal -->
    @if (showResignModal()) {
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px]">
        <div
          class="animate-pop-in w-[92vw] max-w-sm rounded-xl border-[3px] border-ink bg-cream p-5 shadow-[6px_6px_0px_#111]"
        >
          <span class="neo-badge bg-neo-coral mb-2">XÁC NHẬN ĐẦU HÀNG</span>
          <h3 class="font-display text-xl font-extrabold text-ink mb-2">
            Bạn chắc chắn muốn nhận thua?
          </h3>
          <p class="text-sm font-medium text-neutral-700 mb-5">
            Đối thủ sẽ được xử thắng ngay lập tức. Bạn vẫn có thể bấm Chơi lại sau đó.
          </p>
          <div class="grid grid-cols-2 gap-2.5">
            <button type="button" (click)="showResignModal.set(false)" class="neo-btn bg-white text-sm">
              Đánh tiếp
            </button>
            <button
              type="button"
              (click)="confirmResign()"
              [disabled]="busyAction()"
              class="neo-btn bg-neo-coral text-sm"
            >
              🏳️ Đầu hàng
            </button>
          </div>
        </div>
      </div>
    }

    <!-- Opponent Disconnected Modal -->
    @if (showDisconnectModal()) {
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px]">
        <div
          class="animate-pop-in w-[92vw] max-w-sm rounded-xl border-[3px] border-ink bg-cream p-5 shadow-[6px_6px_0px_#111]"
        >
          <span class="neo-badge bg-neo-coral mb-2">📡 ĐỐI THỦ ĐÃ RỜI PHÒNG</span>
          <h3 class="font-display text-xl font-extrabold text-ink mb-2">
            Đối thủ bị mất kết nối!
          </h3>
          <p class="text-sm font-medium text-neutral-700 mb-5">
            Bạn có thể chờ đối thủ quay lại hoặc kết thúc ván cờ và nhận chiến thắng ngay bây giờ.
          </p>
          <div class="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              (click)="keepWaitingForOpponent()"
              class="neo-btn bg-white text-sm"
            >
              ⏳ Chờ tiếp
            </button>
            <button
              type="button"
              (click)="claimWinByDisconnect()"
              [disabled]="busyAction()"
              class="neo-btn bg-neo-yellow text-sm"
            >
              🏆 Nhận thắng luôn
            </button>
          </div>
        </div>
      </div>
    }

    <!-- Game Over Modal -->
    @if (showGameOverModal() && room(); as finishedRoom) {
      @if (finishedRoom.status === 'finished') {
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px]">
          <div
            class="animate-pop-in w-[92vw] max-w-sm rounded-xl border-[3px] border-ink bg-cream p-5 text-center shadow-[6px_6px_0px_#111]"
          >
            <div class="text-5xl mb-2">{{ gameOverEmoji() }}</div>
            <span class="neo-badge mb-2" [class]="gameOverBadgeClass()">VÁN CỜ KẾT THÚC</span>
            <h3 class="font-display text-2xl font-extrabold text-ink mb-1">
              {{ gameOverHeadline() }}
            </h3>
            <p class="text-sm font-bold text-neutral-700 mb-5">
              {{ endReasonLabel(finishedRoom.end_reason) }}
            </p>

            <div class="space-y-2.5">
              @if (role() !== 'spectator') {
                <button
                  type="button"
                  (click)="requestRematch()"
                  [disabled]="busyAction() || hasRequestedRematch()"
                  class="neo-btn w-full bg-neo-lime text-base"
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
                  class="neo-btn bg-white text-xs sm:text-sm"
                >
                  👀 Xem bàn cờ
                </button>
                <a routerLink="/xiangqi" class="neo-btn bg-neo-yellow text-xs sm:text-sm">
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
export class XiangqiRoomComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly xiangqiService = inject(XiangqiService);
  private readonly identity = inject(IdentityService);
  private readonly toast = inject(ToastService);
  readonly sound = inject(SoundService);

  readonly emojis = EMOJI_REACTIONS;

  readonly roomCode = signal<string>('');
  readonly loading = signal<boolean>(true);
  readonly loadError = signal<string>('');
  readonly room = signal<XiangqiRoom | null>(null);
  readonly role = signal<XiangqiRole>('spectator');
  readonly spectatorFlipped = signal<boolean>(false);

  readonly presences = signal<XiangqiPresencePayload[]>([]);
  readonly floatingEmojis = signal<FloatingEmoji[]>([]);
  readonly emojiCooldown = signal<boolean>(false);

  readonly redRemainingMs = signal<number>(XIANGQI_DEFAULT_TIME_MS);
  readonly blackRemainingMs = signal<number>(XIANGQI_DEFAULT_TIME_MS);

  readonly busyAction = signal<boolean>(false);
  readonly showResignModal = signal<boolean>(false);
  readonly showDisconnectModal = signal<boolean>(false);
  readonly opponentDisconnected = signal<boolean>(false);
  readonly choseKeepWaiting = signal<boolean>(false);
  readonly showGameOverModal = signal<boolean>(false);

  private channel: RealtimeChannel | null = null;
  private clockInterval: ReturnType<typeof setInterval> | null = null;
  private waitingPollInterval: ReturnType<typeof setInterval> | null = null;
  private disconnectGraceTimer: ReturnType<typeof setTimeout> | null = null;
  private opponentEverSeenOnline = false;
  private timeoutClaimedForFen: string | null = null;
  private lastAppliedFingerprint = '';
  private nextEmojiId = 1;
  private readonly onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      this.refreshRoomFromDb();
    }
  };

  private readonly state = computed(() =>
    parseXiangqiFen(this.room()?.fen ?? INITIAL_XIANGQI_FEN)
  );

  readonly currentTurn = computed<XiangqiSide>(() => this.state().turn);
  readonly isInCheck = computed(() => isSideInCheck(this.state().board, this.state().turn));
  readonly parsedLastMove = computed(() => parseXiangqiLastMove(this.room()?.last_move));
  readonly capturedSummary = computed(() =>
    computeXiangqiCaptured(this.room()?.fen ?? INITIAL_XIANGQI_FEN)
  );

  readonly mySide = computed<XiangqiSide | null>(() => {
    const r = this.role();
    return r === 'spectator' ? null : r;
  });

  readonly isBoardFlipped = computed<boolean>(() => {
    const r = this.role();
    if (r === 'black') return true;
    if (r === 'red') return false;
    return this.spectatorFlipped();
  });

  readonly canMoveNow = computed<boolean>(() => {
    const r = this.room();
    const myRole = this.role();
    if (!r || r.status !== 'playing' || myRole === 'spectator') return false;
    return this.currentTurn() === myRole && !this.busyAction();
  });

  readonly spectatorCount = computed<number>(() => {
    const r = this.room();
    const set = new Set<string>();
    for (const p of this.presences()) {
      const isPlayer = r && (p.player_id === r.red_id || p.player_id === r.black_id);
      if (!isPlayer) set.add(p.player_id);
    }
    return set.size;
  });

  private readonly onlineIds = computed<Set<string>>(() => {
    const set = new Set<string>();
    for (const p of this.presences()) set.add(p.player_id);
    return set;
  });

  readonly topSlot = computed<XiangqiSlotVM | null>(() =>
    this.buildSlot(this.isBoardFlipped() ? 'red' : 'black')
  );

  readonly bottomSlot = computed<XiangqiSlotVM | null>(() =>
    this.buildSlot(this.isBoardFlipped() ? 'black' : 'red')
  );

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
    return myRole === 'red' ? Boolean(r.rematch_red) : Boolean(r.rematch_black);
  });

  readonly opponentRequestedRematch = computed<boolean>(() => {
    const r = this.room();
    const myRole = this.role();
    if (!r || myRole === 'spectator') return false;
    return myRole === 'red' ? Boolean(r.rematch_black) : Boolean(r.rematch_red);
  });

  readonly rematchCount = computed<number>(() => {
    const r = this.room();
    if (!r) return 0;
    return (r.rematch_red ? 1 : 0) + (r.rematch_black ? 1 : 0);
  });

  readonly matchStatusLabel = computed<string>(() => {
    const r = this.room();
    if (!r) return '';
    if (r.status === 'waiting') return '⏳ Đang chờ đối thủ tham gia...';
    if (r.status === 'finished') {
      if (r.winner === 'draw') return '🤝 Ván cờ hòa';
      return r.winner === 'red' ? '🏆 Quân Đỏ chiến thắng!' : '🏆 Quân Đen chiến thắng!';
    }
    const turn = this.currentTurn();
    const myRole = this.role();
    if (myRole !== 'spectator' && turn === myRole) return '⚡ Tới lượt bạn đi!';
    return turn === 'red' ? '帥 Lượt quân Đỏ' : '將 Lượt quân Đen';
  });

  ngOnInit(): void {
    const rawCode = (this.route.snapshot.paramMap.get('roomCode') ?? '').trim().toUpperCase();
    if (!rawCode) {
      this.router.navigateByUrl('/xiangqi');
      return;
    }
    this.roomCode.set(rawCode);

    this.identity.requireIdentity(() => {
      this.initializeRoom(rawCode);
    }, true);
  }

  ngOnDestroy(): void {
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

    const res = await this.xiangqiService.joinRoom(code, player);
    if (!res.ok || !res.data) {
      this.loading.set(false);
      this.loadError.set(res.error ?? 'Không thể tham gia phòng Cờ Tướng.');
      return;
    }

    const joined = res.data;
    const assignedRole = res.role ?? this.xiangqiService.resolveRole(joined, player.id);

    this.room.set(joined);
    this.lastAppliedFingerprint = this.roomFingerprint(joined);
    this.role.set(assignedRole);
    this.syncClocks(joined);
    this.loading.set(false);

    if (joined.status === 'finished') {
      this.showGameOverModal.set(true);
    }

    this.channel = this.xiangqiService.subscribeToRoom(joined.room_code, player, assignedRole, {
      onRoomChange: (updated) => this.handleRealtimeRoomUpdate(updated),
      onPresenceSync: (list) => this.handlePresenceSync(list),
      onEmojiBroadcast: (payload) => this.spawnFloatingEmoji(payload.emoji, payload.senderName),
      onSubscribed: () => {
        const latest = this.room();
        if (latest && latest.status === 'playing' && this.role() !== 'spectator') {
          this.xiangqiService.broadcastRoomState(this.channel, latest);
        }
      },
    });

    this.clockInterval = setInterval(() => this.onClockTick(), 200);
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
    const res = await this.xiangqiService.getRoom(code);
    if (res.ok && res.data) {
      this.handleRealtimeRoomUpdate(res.data);
    }
  }

  private roomFingerprint(r: XiangqiRoom): string {
    return [
      r.status,
      r.red_id,
      r.black_id,
      r.fen,
      r.red_time_ms,
      r.black_time_ms,
      r.last_move_at,
      r.draw_offer_by,
      r.winner,
      r.end_reason,
      r.rematch_red,
      r.rematch_black,
    ].join('|');
  }

  private cleanupSubscriptions(): void {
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
    if (this.channel) {
      this.xiangqiService.removeChannel(this.channel);
      this.channel = null;
    }
  }

  private buildSlot(side: XiangqiSide): XiangqiSlotVM | null {
    const r = this.room();
    if (!r) return null;

    const myId = this.identity.player()?.id;
    const slotId = side === 'red' ? r.red_id : r.black_id;
    const slotName =
      side === 'red'
        ? r.red_name || 'Đang chờ quân Đỏ...'
        : r.black_name || 'Đang chờ quân Đen...';

    const timeMs = side === 'red' ? this.redRemainingMs() : this.blackRemainingMs();
    const captured = this.capturedSummary();
    const capturedTypes: XiangqiPieceType[] = side === 'red' ? captured.byRed : captured.byBlack;
    const capturedSide: XiangqiSide = side === 'red' ? 'black' : 'red';

    return {
      side,
      name: slotName,
      isMe: Boolean(slotId && myId && slotId === myId),
      isOnline: Boolean(slotId && this.onlineIds().has(slotId)),
      isTurn: this.currentTurn() === side,
      timeMs,
      timeFormatted: formatChessClock(timeMs),
      isLowTime: timeMs <= 30_000,
      capturedHan: capturedTypes.map((t) => XIANGQI_LABELS[capturedSide][t].han),
      capturedSide,
      advantage: side === 'red' ? captured.redAdvantage : captured.blackAdvantage,
    };
  }

  private handleRealtimeRoomUpdate(updated: XiangqiRoom): void {
    const fp = this.roomFingerprint(updated);
    if (fp === this.lastAppliedFingerprint) return;
    this.lastAppliedFingerprint = fp;

    const prev = this.room();
    const myId = this.identity.player()?.id;
    const isRematchStart = prev?.status === 'finished' && updated.status === 'playing';

    if (myId) {
      const nextRole = this.xiangqiService.resolveRole(updated, myId);
      if (nextRole !== this.role()) {
        this.role.set(nextRole);
        const player = this.identity.player();
        if (player && this.channel) {
          this.channel
            .track({
              player_id: player.id,
              player_name: player.name,
              role: nextRole,
              joined_at: new Date().toISOString(),
            } satisfies XiangqiPresencePayload)
            .catch(() => {});
        }
      }
    }

    if (prev && updated.status === 'playing' && prev.status === 'playing') {
      const redDelta = (updated.red_time_ms ?? 0) - (prev.red_time_ms ?? 0);
      const blackDelta = (updated.black_time_ms ?? 0) - (prev.black_time_ms ?? 0);
      if (redDelta >= 250_000) {
        this.toast.show('⏱️ Quân Đỏ vừa được cộng thêm +5 phút!', 'info');
      } else if (blackDelta >= 250_000) {
        this.toast.show('⏱️ Quân Đen vừa được cộng thêm +5 phút!', 'info');
      }
    }

    if (prev && prev.fen !== updated.fen && !isRematchStart) {
      const nextState = parseXiangqiFen(updated.fen);
      if (isSideInCheck(nextState.board, nextState.turn)) {
        this.sound.playCheck();
      } else {
        const oldCount = (prev.fen.split(' ')[0] ?? '').replace(/[^a-zA-Z]/g, '').length;
        const newCount = (updated.fen.split(' ')[0] ?? '').replace(/[^a-zA-Z]/g, '').length;
        if (newCount < oldCount) this.sound.playCapture();
        else this.sound.playMove();
      }
    }

    if (prev?.status === 'waiting' && updated.status === 'playing') {
      this.sound.playCheck();
      this.toast.show('⚔️ Đối thủ đã vào phòng! Trận đấu bắt đầu!', 'success');
    }

    this.room.set(updated);
    this.syncClocks(updated);

    if (isRematchStart) {
      this.showGameOverModal.set(false);
      this.showDisconnectModal.set(false);
      this.opponentDisconnected.set(false);
      this.choseKeepWaiting.set(false);
      this.timeoutClaimedForFen = null;
      this.sound.playClick();
      this.toast.show('🔁 Ván mới bắt đầu! Hai bên đã tự động đổi màu quân.', 'success');
    }

    if (prev?.status !== 'finished' && updated.status === 'finished') {
      this.showDisconnectModal.set(false);
      this.showResignModal.set(false);
      this.showGameOverModal.set(true);
      const myRole = this.role();
      this.sound.playGameOver(myRole !== 'spectator' && updated.winner === myRole);
    }
  }

  private handlePresenceSync(list: XiangqiPresencePayload[]): void {
    this.presences.set(list);

    const r = this.room();
    if (r?.status === 'waiting' && list.length > 1) {
      this.refreshRoomFromDb();
    }

    const myRole = this.role();
    if (!r || myRole === 'spectator') return;

    const opponentId = myRole === 'red' ? r.black_id : r.red_id;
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

    if (r.status === 'playing' && this.opponentEverSeenOnline && !this.opponentDisconnected()) {
      if (!this.disconnectGraceTimer) {
        this.disconnectGraceTimer = setTimeout(() => {
          this.disconnectGraceTimer = null;
          const latest = this.room();
          if (latest?.status === 'playing' && !this.onlineIds().has(opponentId)) {
            this.opponentDisconnected.set(true);
            if (!this.choseKeepWaiting()) {
              this.showDisconnectModal.set(true);
            }
          }
        }, 3000);
      }
    }
  }

  private syncClocks(r: XiangqiRoom): void {
    const { redMs, blackMs } = this.xiangqiService.computeRemainingTimes(r);
    this.redRemainingMs.set(redMs);
    this.blackRemainingMs.set(blackMs);
  }

  private onClockTick(): void {
    const r = this.room();
    if (!r || r.status !== 'playing') return;

    const { redMs, blackMs } = this.xiangqiService.computeRemainingTimes(r);
    this.redRemainingMs.set(redMs);
    this.blackRemainingMs.set(blackMs);

    if ((redMs <= 0 || blackMs <= 0) && this.timeoutClaimedForFen !== r.fen) {
      const timedOut: XiangqiSide = redMs <= 0 ? 'red' : 'black';
      if (this.role() !== 'spectator') {
        this.timeoutClaimedForFen = r.fen;
        this.xiangqiService.claimTimeout(r, timedOut).then((res) => {
          if (res.ok && res.data) {
            this.handleRealtimeRoomUpdate(res.data);
            this.xiangqiService.broadcastRoomState(this.channel, res.data);
          }
        });
      }
    }
  }

  async onBoardMove(event: { from: XiangqiPos; to: XiangqiPos }): Promise<void> {
    const r = this.room();
    const myRole = this.role();
    if (!r || r.status !== 'playing' || myRole === 'spectator' || this.busyAction()) return;

    const currentState = parseXiangqiFen(r.fen);
    const result = applyXiangqiMove(currentState, event.from, event.to);
    if (!result) return;

    const status = result.isGameOver ? 'finished' : 'playing';
    const winner: XiangqiSide | null = result.isGameOver ? myRole : null;

    this.busyAction.set(true);
    try {
      const res = await this.xiangqiService.commitMove({
        room: r,
        nextFen: result.nextFen,
        lastMove: { from: event.from, to: event.to },
        status,
        winner,
        endReason: result.endReason,
      });

      if (!res.ok) {
        this.toast.show(res.error ?? 'Không thể lưu nước đi.', 'danger');
        return;
      }
      if (res.data) {
        this.handleRealtimeRoomUpdate(res.data);
        this.xiangqiService.broadcastRoomState(this.channel, res.data);
      }
    } finally {
      this.busyAction.set(false);
    }
  }

  async addFiveMinutes(): Promise<void> {
    const r = this.room();
    const myRole = this.role();
    if (!r || myRole === 'spectator' || r.status !== 'playing' || this.busyAction()) return;

    this.sound.playClick();
    this.busyAction.set(true);
    try {
      const res = await this.xiangqiService.addTimeToOpponent(r, myRole);
      if (!res.ok) {
        this.toast.show(res.error ?? 'Không thể tăng giờ.', 'danger');
        return;
      }
      if (res.data) {
        this.handleRealtimeRoomUpdate(res.data);
        this.xiangqiService.broadcastRoomState(this.channel, res.data);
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
      const res = await this.xiangqiService.offerDraw(r, myRole);
      if (!res.ok) {
        this.toast.show(res.error ?? 'Không thể gửi đề nghị hòa.', 'danger');
        return;
      }
      if (res.data) {
        this.handleRealtimeRoomUpdate(res.data);
        this.xiangqiService.broadcastRoomState(this.channel, res.data);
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
      const res = await this.xiangqiService.respondDraw(r, accept);
      if (!res.ok) {
        this.toast.show(res.error ?? 'Không thể phản hồi đề nghị hòa.', 'danger');
        return;
      }
      if (res.data) {
        this.handleRealtimeRoomUpdate(res.data);
        this.xiangqiService.broadcastRoomState(this.channel, res.data);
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
      const res = await this.xiangqiService.resign(r, myRole);
      if (!res.ok) {
        this.toast.show(res.error ?? 'Không thể đầu hàng.', 'danger');
        return;
      }
      if (res.data) {
        this.handleRealtimeRoomUpdate(res.data);
        this.xiangqiService.broadcastRoomState(this.channel, res.data);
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
      const res = await this.xiangqiService.claimDisconnectWin(r, myRole);
      if (!res.ok) {
        this.toast.show(res.error ?? 'Không thể xử thắng.', 'danger');
        return;
      }
      if (res.data) {
        this.handleRealtimeRoomUpdate(res.data);
        this.xiangqiService.broadcastRoomState(this.channel, res.data);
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
      const res = await this.xiangqiService.requestRematch(r, myRole);
      if (!res.ok) {
        this.toast.show(res.error ?? 'Không thể tạo ván chơi lại.', 'danger');
        return;
      }
      if (res.data) {
        this.handleRealtimeRoomUpdate(res.data);
        this.xiangqiService.broadcastRoomState(this.channel, res.data);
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

    await this.xiangqiService.sendEmoji(this.channel, emoji, senderName);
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

  clockClass(slot: XiangqiSlotVM, isPlaying: boolean): string {
    if (isPlaying && slot.isTurn && slot.isLowTime) {
      return 'bg-neo-coral text-ink animate-pulse';
    }
    if (isPlaying && slot.isTurn) {
      return 'bg-ink text-neo-yellow';
    }
    return 'bg-white text-ink';
  }

  statusStripClass(): string {
    const r = this.room();
    if (!r) return 'bg-white';
    if (r.status === 'finished') return 'bg-neo-purple';
    if (this.isInCheck()) return 'bg-neo-coral';
    if (this.canMoveNow()) return 'bg-neo-lime';
    return 'bg-cream-dark';
  }

  gameOverEmoji(): string {
    const r = this.room();
    const myRole = this.role();
    if (!r) return '🏯';
    if (r.winner === 'draw') return '🤝';
    if (myRole === 'spectator') return '🏆';
    return r.winner === myRole ? '🏆' : '💪';
  }

  gameOverBadgeClass(): string {
    const r = this.room();
    const myRole = this.role();
    if (!r || r.winner === 'draw') return 'bg-neo-sky';
    if (myRole === 'spectator') return 'bg-neo-yellow';
    return r.winner === myRole ? 'bg-neo-lime' : 'bg-neo-coral';
  }

  gameOverHeadline(): string {
    const r = this.room();
    const myRole = this.role();
    if (!r) return '';
    if (r.winner === 'draw') return 'Ván cờ hòa!';
    if (myRole === 'spectator') {
      return r.winner === 'red'
        ? `${r.red_name || 'Quân Đỏ'} thắng!`
        : `${r.black_name || 'Quân Đen'} thắng!`;
    }
    return r.winner === myRole ? 'Bạn đã chiến thắng!' : 'Bạn đã thua ván này!';
  }

  endReasonLabel(reason: string | null): string {
    switch (reason) {
      case 'checkmate':
        return 'Chiếu bí (Sát cục)';
      case 'stalemate':
        return 'Hết nước đi hợp lệ (Bế tắc — Xử thua theo luật Cờ Tướng)';
      case 'timeout':
        return 'Hết thời gian (Timeout)';
      case 'resign':
        return 'Đối thủ đã nhận thua';
      case 'draw_agreement':
        return 'Hai bên đồng ý hòa';
      case 'opponent_left':
        return 'Đối thủ đã rời phòng / mất kết nối';
      default:
        return 'Trận đấu đã khép lại';
    }
  }
}
