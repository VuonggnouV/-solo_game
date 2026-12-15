import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  HostListener,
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
import { VoiceChatService } from '../../../../core/services/voice-chat.service';
import {
  computeSmartSelection,
  sortHand,
  validateSelection,
} from '../../engine/tien-len.rules';
import {
  COMBO_LABELS,
  CardId,
  ComboAnalysis,
  FINISH_RANK_LABELS,
  TienLenBanner,
  TienLenPresence,
  TienLenReactionEvent,
  TienLenRoom,
  TienLenSeat,
} from '../../models/tien-len.models';
import { TienLenService } from '../../services/tien-len.service';
import { PlayingCardComponent } from '../playing-card/playing-card.component';
import { TienLenGuideModalComponent } from '../tien-len-guide-modal/tien-len-guide-modal.component';

const REACTION_EMOJIS = ['🔥', '🐷', '😂', '😱', '👏', '💀'] as const;

@Component({
  selector: 'app-tien-len-room',
  standalone: true,
  imports: [NgTemplateOutlet, RouterLink, PlayingCardComponent, TienLenGuideModalComponent],
  template: `
    <div class="tl-room-shell mx-auto w-full max-w-6xl px-2 py-2 sm:px-5 sm:py-3 flex flex-col">
      <div class="tl-sticky-viewport flex flex-col flex-1 min-h-0">
      <!-- Pro Match HUD Top Bar (Unified with Chess & Xiangqi) -->
      <header class="pb-match-bar tl-top-hud mb-2 sm:mb-3 px-2.5 py-1.5 sm:px-4 sm:py-2 flex items-center justify-between gap-1.5 shrink-0">
        <div class="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <button
            type="button"
            (click)="leaveRoom()"
            class="arena-btn arena-btn-sm arena-btn-secondary !min-h-[36px] px-2.5 sm:px-3 text-xs sm:text-sm shrink-0"
          >
            <span>←</span>
            <span class="hidden sm:inline">Rời bàn</span>
          </button>

          <button
            type="button"
            (click)="copyRoomCode()"
            class="arena-btn arena-btn-sm arena-btn-secondary !min-h-[36px] px-2.5 sm:px-3 text-xs sm:text-sm shrink-0"
            title="Sao chép mã phòng"
          >
            <span class="font-mono font-bold tracking-wider text-sky-500">{{ roomCode() }}</span>
            <span class="hidden sm:inline text-xs text-muted">Copy mã</span>
          </button>

          @if (room()) {
            <span class="pb-pill-badge hidden sm:inline-flex whitespace-nowrap">
              Ván #{{ room()!.game_state.roundNumber || 0 }}
            </span>
          }
        </div>

        <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <!-- Sound Toggle (since global header is hidden in full-viewport room) -->
          <button
            type="button"
            (click)="sound.toggle()"
            class="arena-btn arena-btn-sm arena-btn-secondary !min-h-[36px] !w-9 !px-0 text-xs"
            [attr.aria-label]="sound.enabled() ? 'Tắt âm thanh' : 'Bật âm thanh'"
          >
            {{ sound.enabled() ? '🔊' : '🔇' }}
          </button>

          <!-- Voice Controls -->
          <button
            type="button"
            (click)="toggleMic()"
            class="arena-btn arena-btn-sm !min-h-[36px] px-2.5 sm:px-3 text-xs"
            [class]="
              voice.micEnabled()
                ? '!border-emerald-500/60 !bg-emerald-500/20 !text-emerald-400'
                : 'arena-btn-secondary'
            "
            [attr.aria-label]="voice.micEnabled() ? 'Tắt micro' : 'Bật micro'"
          >
            <span>{{ voice.micEnabled() ? '🎙️' : '🔇' }}</span>
            <span class="hidden sm:inline">{{ voice.micEnabled() ? 'Mic Bật' : 'Mic Tắt' }}</span>
          </button>

          <button
            type="button"
            (click)="showGuide.set(true); sound.playClick()"
            class="arena-btn arena-btn-sm arena-btn-secondary !min-h-[36px] px-2.5 sm:px-3 text-xs"
          >
            Luật
          </button>

          <span class="pb-pill-badge !py-1 !px-2 text-xs">
            <span>👁️</span>
            <span class="font-mono font-bold">{{ onlineCount() }}</span>
          </span>
        </div>
      </header>

      @if (loading()) {
        <div class="arena-panel mx-auto mt-10 max-w-md p-8 text-center">
          <div class="text-3xl mb-2">🃏</div>
          <div class="font-display text-lg font-bold text-main">Đang kết nối bàn Tiến Lên...</div>
        </div>
      } @else if (loadError()) {
        <div class="arena-panel mx-auto mt-10 max-w-md p-6 text-center space-y-4">
          <div class="text-3xl">⚠️</div>
          <h2 class="font-display text-lg font-bold text-main">{{ loadError() }}</h2>
          <a routerLink="/tien-len" class="arena-btn arena-btn-primary inline-flex px-5">
            Quay lại Sảnh Tiến Lên
          </a>
        </div>
      } @else if (room(); as r) {
        <!-- Pro Card Table Container (Adaptive 1-screen Desktop / Landscape / Portrait Left-Hand) -->
        <main
          class="tl-felt-arena relative overflow-x-clip"
          [class.tl-has-hand]="r.status === 'playing' && mySeatIndex() !== null && displayedHand().length > 0"
          [class.tl-is-finished]="r.status === 'finished'"
        >
          <!-- Floating Reactions -->
          <div class="pointer-events-none fixed right-4 top-16 z-30 flex flex-col gap-1.5 items-end">
            @for (ev of reactions(); track ev.id) {
              <div class="tl-reaction-pill">
                <span class="text-lg">{{ ev.emoji }}</span>
                <span class="text-xs font-bold text-white">{{ ev.senderName }}</span>
              </div>
            }
          </div>

          <!-- Highlight Banner (Chặt Heo / Tới Trắng / Về Nhất) -->
          @if (activeBanner(); as b) {
            <div class="pointer-events-none fixed inset-x-0 top-16 z-30 flex justify-center px-4">
              <div
                class="tl-event-banner px-4 py-2.5 text-center"
                [class.tl-banner-chop]="b.type === 'chop'"
                [class.tl-banner-win]="b.type !== 'chop'"
              >
                <div class="font-display text-sm sm:text-xl font-black tracking-wide text-white">
                  {{ b.title }}
                </div>
                <div class="text-[11px] sm:text-sm font-semibold text-white/90">{{ b.subtitle }}</div>
              </div>
            </div>
          }

          <!-- 3 OPPONENT SEATS (display:contents on Desktop/Landscape; 3-col top row on Portrait) -->
          <div class="tl-opponents-group">
            <div class="tl-area-left flex items-center justify-start">
              @if (leftSeat(); as seat) {
                <div class="tl-seat-slot">
                  <div class="tl-seat-box" [class.tl-seat-turn]="isSeatTurn(seat.seatIndex)">
                    <ng-container
                      [ngTemplateOutlet]="seatCardTpl"
                      [ngTemplateOutletContext]="{ seat: seat, position: 'left' }"
                    />
                  </div>
                  @if (isSeatTurn(seat.seatIndex) && r.status === 'playing') {
                    <div class="tl-turn-timer">⏱ {{ remainingSeconds() }}s</div>
                  }
                </div>
              }
            </div>

            <div class="tl-area-top flex items-start justify-center">
              @if (topSeat(); as seat) {
                <div class="tl-seat-slot">
                  <div class="tl-seat-box" [class.tl-seat-turn]="isSeatTurn(seat.seatIndex)">
                    <ng-container
                      [ngTemplateOutlet]="seatCardTpl"
                      [ngTemplateOutletContext]="{ seat: seat, position: 'top' }"
                    />
                  </div>
                  @if (isSeatTurn(seat.seatIndex) && r.status === 'playing') {
                    <div class="tl-turn-timer">⏱ {{ remainingSeconds() }}s</div>
                  }
                </div>
              }
            </div>

            <div class="tl-area-right flex items-center justify-end">
              @if (rightSeat(); as seat) {
                <div class="tl-seat-slot">
                  <div class="tl-seat-box" [class.tl-seat-turn]="isSeatTurn(seat.seatIndex)">
                    <ng-container
                      [ngTemplateOutlet]="seatCardTpl"
                      [ngTemplateOutletContext]="{ seat: seat, position: 'right' }"
                    />
                  </div>
                  @if (isSeatTurn(seat.seatIndex) && r.status === 'playing') {
                    <div class="tl-turn-timer">⏱ {{ remainingSeconds() }}s</div>
                  }
                </div>
              }
            </div>
          </div>

          <!-- CENTER FELT AREA -->
          <div class="tl-area-center flex flex-col items-center justify-center min-h-0 gap-1.5 overflow-visible">
            @if (r.status === 'waiting') {
              <div class="tl-glass-card p-4 sm:p-5 text-center max-w-md w-full max-h-full overflow-y-auto space-y-2.5">
                <div class="font-display text-base sm:text-xl font-extrabold text-white">
                  Phòng chờ ({{ occupiedCount() }}/4 người)
                </div>
                <p class="text-xs sm:text-sm text-slate-200/85">
                  Mã <span class="font-mono font-extrabold text-emerald-300">{{ roomCode() }}</span> — mời bạn bè hoặc bấm <strong>+ Thêm Bot</strong>.
                </p>
                @if (isHost()) {
                  <div class="flex flex-wrap items-center justify-center gap-2 pt-0.5">
                    <button
                      type="button"
                      [disabled]="busy() || occupiedCount() < 2"
                      (click)="startRound()"
                      class="arena-btn arena-btn-primary min-h-[42px] px-5 text-xs sm:text-sm font-extrabold"
                    >
                      {{ busy() ? 'Đang chia bài...' : '▶ Bắt đầu ván' }}
                    </button>
                    @if (occupiedCount() < 4) {
                      <button
                        type="button"
                        [disabled]="busy()"
                        (click)="addNextBot()"
                        class="min-h-[42px] rounded-full bg-amber-300 px-4 text-xs sm:text-sm font-extrabold text-slate-950 transition hover:bg-amber-200 disabled:opacity-40"
                      >
                        + Thêm Bot
                      </button>
                    }
                  </div>
                } @else {
                  <div class="text-xs font-semibold text-emerald-300">
                    Đang chờ chủ phòng bắt đầu ván...
                  </div>
                }

                <!-- Danh sách người chơi & Bot trong phòng chờ -->
                <div class="pt-1 space-y-1.5 text-left">
                  @for (s of occupiedSeats(); track s.seatIndex) {
                    <div class="flex items-center justify-between gap-2 rounded-xl bg-white/8 border border-white/10 px-3 py-1.5">
                      <div class="flex items-center gap-2 min-w-0">
                        <span class="text-sm">{{ s.isBot ? '🤖' : '👤' }}</span>
                        <span class="text-xs sm:text-sm font-bold text-white truncate">
                          {{ s.name }}
                          @if (s.playerId === r.host_id) {
                            <span class="ml-1 text-[10px] font-extrabold text-amber-300 uppercase">Chủ phòng</span>
                          }
                        </span>
                      </div>
                      @if (s.isBot && isHost()) {
                        <button
                          type="button"
                          [disabled]="busy()"
                          (click)="removeBot(s.seatIndex)"
                          class="rounded-lg bg-rose-400/90 px-2.5 py-1 text-xs font-extrabold text-slate-950 hover:bg-rose-300"
                        >
                          Xóa
                        </button>
                      }
                    </div>
                  }
                </div>
              </div>
            } @else if (r.status === 'playing') {
              <!-- Current Table Play -->
              @if (r.game_state.tablePlay; as tp) {
                <div class="flex flex-col items-center gap-1.5">
                  <div class="flex items-center justify-center -space-x-6 sm:-space-x-5">
                    @for (c of tp.cards; track c) {
                      <app-playing-card [card]="c" size="md" />
                    }
                  </div>
                  <div class="tl-table-pill text-[11px] sm:text-xs font-bold text-white/95">
                    <span>{{ getSeatName(tp.seatIndex) }}</span>
                    <span class="mx-1.5 text-emerald-300">•</span>
                    <span class="text-amber-300">{{ comboLabel(tp.type, tp.length) }}</span>
                  </div>
                </div>
              } @else {
                <div class="tl-table-pill px-3.5 py-1.5 text-xs sm:text-sm font-bold text-emerald-200 text-center">
                  @if (r.game_state.mustInclude3S) {
                    Ván 1 — Phải đánh có 3♠
                  } @else {
                    Vòng mới — {{ getSeatName(r.game_state.turnSeat) }} đi tự do
                  }
                </div>
              }

              <!-- Compact Action Log -->
              @if (latestLog()) {
                <div class="text-[11px] sm:text-xs font-medium text-white/75 text-center max-w-full px-2 truncate">
                  {{ latestLog() }}
                </div>
              }

              <!-- Turn Actions (Only visible when it's my turn, between table play and my hand) -->
              <div class="tl-turn-actions-slot flex items-center justify-center gap-2 shrink-0">
                @if (isMyTurn()) {
                  <button
                    type="button"
                    [disabled]="!canPass() || busy()"
                    (click)="passTurn()"
                    class="tl-turn-btn rounded-full border border-red-400/55 bg-red-500/25 px-4 text-xs sm:text-sm font-extrabold text-red-100 shadow-md transition hover:bg-red-500/40 disabled:opacity-35"
                    title="Bỏ lượt (phím Space)"
                  >
                    Bỏ lượt
                  </button>
                  <button
                    type="button"
                    [disabled]="!canPlaySelection() || busy()"
                    (click)="playSelected()"
                    class="tl-turn-btn rounded-full bg-emerald-400 px-5 text-xs sm:text-sm font-black text-slate-950 shadow-lg shadow-emerald-500/30 transition hover:bg-emerald-300 disabled:opacity-35 disabled:cursor-not-allowed"
                    title="Đánh bài (phím Enter)"
                  >
                    {{ playButtonLabel() }}
                  </button>
                }
              </div>
            } @else if (r.status === 'finished') {
              <!-- Round Summary Card (Centered) -->
              <div class="tl-glass-card p-3 sm:p-5 w-full max-w-xl my-auto max-h-full overflow-y-auto space-y-2.5">
                <div class="flex items-center justify-between gap-2">
                  <h2 class="font-display text-base sm:text-xl font-extrabold text-white">
                    🏆 Tổng kết Ván #{{ r.game_state.roundNumber }}
                  </h2>
                  @if (isHost()) {
                    <button
                      type="button"
                      [disabled]="busy()"
                      (click)="startRound()"
                      class="arena-btn arena-btn-primary !min-h-[40px] px-4 text-xs sm:text-sm font-extrabold shrink-0"
                    >
                      {{ busy() ? 'Đang chia...' : '🔄 Ván tiếp theo' }}
                    </button>
                  }
                </div>

                <div class="space-y-1.5">
                  @for (s of sortedFinishedSeats(); track s.seatIndex) {
                    <div class="rounded-xl bg-slate-950/50 border border-white/10 px-3 py-1.5">
                      <div class="flex items-center justify-between gap-2">
                        <div class="flex items-center gap-2 min-w-0">
                          <span
                            class="rounded-md px-2 py-0.5 text-[10px] sm:text-[11px] font-black"
                            [class.bg-amber-400]="s.finishRank === 1"
                            [class.text-slate-950]="s.finishRank === 1"
                            [class.bg-cyan-400/20]="s.finishRank === 2"
                            [class.text-cyan-200]="s.finishRank === 2"
                            [class.bg-white/15]="(s.finishRank || 4) >= 3"
                            [class.text-white]="(s.finishRank || 4) >= 3"
                          >
                            {{ rankBadge(s.finishRank) }}
                          </span>
                          <span class="font-bold text-xs sm:text-sm text-white truncate">
                            {{ s.name }}
                          </span>
                        </div>
                        <div class="flex items-center gap-2.5 shrink-0 font-mono text-xs sm:text-sm">
                          <span
                            class="font-extrabold"
                            [class.text-emerald-400]="s.lastDelta > 0"
                            [class.text-red-400]="s.lastDelta < 0"
                            [class.text-slate-300]="s.lastDelta === 0"
                          >
                            {{ s.lastDelta > 0 ? '+' + s.lastDelta : s.lastDelta }}
                          </span>
                          <span class="text-white/75">Tổng: <strong class="text-white">{{ s.score }}</strong></span>
                        </div>
                      </div>

                      @if (s.penaltyNotes.length > 0) {
                        <div class="mt-1 flex flex-wrap gap-1">
                          @for (note of s.penaltyNotes; track note) {
                            <span class="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                              {{ note }}
                            </span>
                          }
                        </div>
                      }

                      @if (revealedHandFor(s.seatIndex).length > 0) {
                        <div class="mt-1.5 flex flex-wrap gap-1">
                          @for (c of revealedHandFor(s.seatIndex); track c) {
                            <app-playing-card [card]="c" size="sm" />
                          }
                        </div>
                      }
                    </div>
                  }
                </div>
              </div>
            }
          </div>

          <!-- SORT & REACTIONS BAR (Only Sort button here; Play/Pass appear in center on turn) -->
          @if (r.status === 'playing' && mySeatIndex() !== null) {
            <div class="tl-area-controls flex justify-center">
              <div class="tl-glass-bar tl-controls-bar rounded-full px-2 py-1 flex items-center justify-center gap-1.5 sm:gap-2">
                <!-- Sort -->
                <button
                  type="button"
                  (click)="toggleSortMode()"
                  class="tl-hud-btn tl-action-btn px-3.5 text-xs font-bold whitespace-nowrap"
                  title="Xếp bài (phím S)"
                >
                  {{ sortMode() === 'rank' ? '⇅ Theo bộ' : '⇅ Tăng dần' }}
                </button>

                <!-- Quick Reactions (Desktop) -->
                <div class="hidden lg:flex items-center gap-1 pl-2 border-l border-white/15">
                  @for (em of reactionEmojis; track em) {
                    <button
                      type="button"
                      (click)="sendReaction(em)"
                      class="h-8 w-8 rounded-full hover:bg-white/15 text-base transition"
                      [attr.aria-label]="'Thả cảm xúc ' + em"
                    >
                      {{ em }}
                    </button>
                  }
                </div>
              </div>
            </div>
          }

          <!-- MY HAND (Left edge vertical spread on Mobile Portrait; Bottom horizontal fan on Desktop/Landscape) -->
          @if (mySeatIndex() !== null && displayedHand().length > 0 && r.status === 'playing') {
            <div class="tl-area-hand">
              <div class="tl-hand-fan">
                @for (card of displayedHand(); track card) {
                  <app-playing-card
                    class="tl-hand-card-slot"
                    [card]="card"
                    size="lg"
                    [vertical]="isPortraitMobile()"
                    [interactive]="true"
                    [selected]="selectedSet().has(card)"
                    (toggle)="toggleCard($event)"
                  />
                }
              </div>
            </div>
          }

          <!-- MY SEAT INFO STRIP (Fixed size + Separate Timer Pill) -->
          @if (bottomSeat(); as seat) {
            <div class="tl-area-myinfo flex items-center justify-center gap-2">
              <div
                class="tl-glass-bar tl-myinfo-pill rounded-full px-3.5 py-1.5 flex items-center gap-2 border"
                [class.border-emerald-400]="isSeatTurn(seat.seatIndex)"
                [class.border-white/15]="!isSeatTurn(seat.seatIndex)"
              >
                <div class="flex items-center gap-1.5 min-w-0">
                  <span class="h-2 w-2 rounded-full shrink-0" [class.bg-emerald-400]="isSeatTurn(seat.seatIndex)" [class.bg-slate-400]="!isSeatTurn(seat.seatIndex)"></span>
                  <span class="font-display font-bold text-xs sm:text-sm text-white truncate max-w-[100px]">
                    {{ seat.name || 'Ghế trống' }}
                  </span>
                </div>
                <span class="font-mono text-[11px] sm:text-xs font-bold text-amber-300 shrink-0">
                  {{ seat.score }}đ
                </span>
                @if (seat.finishRank) {
                  <span class="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black text-slate-950 shrink-0">
                    {{ rankBadge(seat.finishRank) }}
                  </span>
                }
                @if (mySeatIndex() === null) {
                  <span class="rounded-full bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold text-cyan-200 shrink-0">
                    Khán giả
                  </span>
                }
              </div>

              <!-- Separate Fixed-Slot Countdown Timer (never resizes player box) -->
              @if (r.status === 'playing') {
                <div
                  class="tl-my-timer-slot font-mono text-[11px] font-black"
                  [class.tl-my-timer-active]="isSeatTurn(seat.seatIndex)"
                >
                  @if (isSeatTurn(seat.seatIndex)) {
                    <span>⏱ {{ remainingSeconds() }}s</span>
                  } @else {
                    <span class="opacity-0">⏱ 00s</span>
                  }
                </div>
              }
            </div>
          }
        </main>

        <!-- Reusable Seat Template for Top/Left/Right (Fixed Height, No Timer Inside) -->
        <ng-template #seatCardTpl let-seat="seat">
          @if (seat.playerId) {
            <div class="flex flex-col items-center justify-center gap-0.5 text-center h-full">
              <div class="flex items-center gap-1 max-w-full">
                <span class="text-[11px] sm:text-xs font-extrabold text-white truncate max-w-[96px]">
                  {{ seat.isBot ? '🤖 ' : '' }}{{ seat.name }}
                </span>
                @if (seat.isBot && isHost() && r.status !== 'playing') {
                  <button
                    type="button"
                    (click)="removeBot(seat.seatIndex)"
                    class="rounded bg-red-500/25 px-1 py-0.5 text-[10px] font-bold text-red-200 hover:bg-red-500/45 shrink-0"
                    title="Gỡ Bot"
                  >
                    ✕
                  </button>
                }
              </div>

              <div class="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-mono">
                <span class="text-amber-300 font-bold">{{ seat.score }}đ</span>
                @if (r.status === 'playing' && seat.finishRank === null) {
                  <span class="rounded bg-white/15 px-1.5 py-0.2 text-white font-extrabold">
                    🂠 {{ seat.cardCount }}
                  </span>
                }
              </div>

              @if (seat.finishRank) {
                <div class="rounded bg-amber-400 px-1.5 py-0.2 text-[9px] font-black text-slate-950">
                  {{ rankBadge(seat.finishRank) }}
                </div>
              } @else if (seat.hasPassed && r.status === 'playing') {
                <div class="rounded bg-red-500/30 px-1.5 py-0.2 text-[9px] font-extrabold text-red-200">
                  Bỏ lượt
                </div>
              }
            </div>
          } @else {
            <div class="flex flex-col items-center gap-1.5 text-center py-1">
              <span class="text-xs font-semibold text-white/55">Ghế trống</span>
              @if (r.status === 'waiting' && mySeatIndex() === null) {
                <button
                  type="button"
                  [disabled]="busy()"
                  (click)="sitDown(seat.seatIndex)"
                  class="tl-hud-btn min-h-[36px] px-3 text-xs font-bold"
                >
                  Ngồi vào
                </button>
              }
            </div>
          }
        </ng-template>
      }
      </div>
    </div>

    @if (showGuide()) {
      <app-tien-len-guide-modal (close)="showGuide.set(false)" />
    }
  `,
  styles: [
    `
      .tl-room-shell {
        height: 100dvh;
        overflow: hidden;
      }

      .tl-felt-arena {
        flex: 1;
        min-height: 0;
        display: grid;
        grid-template-columns: 164px 1fr 164px;
        grid-template-rows: 78px 1fr 56px 146px 46px;
        grid-template-areas:
          '.        top      .'
          'left     center   right'
          'controls controls controls'
          'hand     hand     hand'
          'myinfo   myinfo   myinfo';
        gap: 0.5rem;
        padding: 0.85rem 1.25rem;
        border-radius: 1.75rem;
        border: 1px solid rgba(255, 255, 255, 0.14);
        background:
          radial-gradient(ellipse 72% 58% at 50% 44%, #145241 0%, #0c352c 56%, #081f1e 100%);
        box-shadow:
          0 24px 56px rgba(0, 0, 0, 0.42),
          inset 0 1px 0 rgba(255, 255, 255, 0.18),
          inset 0 0 0 8px rgba(0, 0, 0, 0.16);
      }

      .tl-felt-arena.tl-is-finished {
        grid-template-rows: 70px 1fr 46px;
        grid-template-areas:
          '.      top    .'
          'left   center right'
          'myinfo myinfo myinfo';
      }

      .tl-opponents-group {
        display: contents;
      }
      .tl-area-left {
        grid-area: left;
      }
      .tl-area-top {
        grid-area: top;
      }
      .tl-area-right {
        grid-area: right;
      }
      .tl-area-center {
        grid-area: center;
      }
      .tl-area-controls {
        grid-area: controls;
      }
      .tl-area-myinfo {
        grid-area: myinfo;
      }
      .tl-area-hand {
        grid-area: hand;
        display: flex;
        justify-content: center;
        overflow-x: auto;
        padding: 1.35rem 0.5rem 0.25rem;
      }

      .tl-action-btn {
        min-height: 44px;
      }

      .tl-glass-bar {
        background: rgba(11, 18, 26, 0.72);
        border: 1px solid rgba(255, 255, 255, 0.14);
        backdrop-filter: blur(22px) saturate(1.45);
        -webkit-backdrop-filter: blur(22px) saturate(1.45);
        box-shadow: 0 12px 28px rgba(0, 0, 0, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.18);
      }

      .tl-glass-card {
        background: rgba(11, 18, 26, 0.78);
        border: 1px solid rgba(255, 255, 255, 0.16);
        border-radius: 1.35rem;
        backdrop-filter: blur(24px) saturate(1.45);
        -webkit-backdrop-filter: blur(24px) saturate(1.45);
        box-shadow: 0 20px 44px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.18);
      }

      .tl-hud-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 0.35rem;
        border-radius: 9999px;
        border: 1px solid rgba(255, 255, 255, 0.16);
        background: rgba(255, 255, 255, 0.08);
        color: #f8fafc;
        transition: background-color 150ms ease, border-color 150ms ease, transform 150ms ease;
      }

      .tl-hud-btn:hover:not(:disabled) {
        background: rgba(255, 255, 255, 0.16);
        border-color: rgba(255, 255, 255, 0.3);
      }

      .tl-hud-btn:active:not(:disabled) {
        transform: scale(0.97);
      }

      .tl-seat-slot {
        position: relative;
        display: inline-flex;
        flex-direction: column;
        align-items: center;
      }

      .tl-seat-box {
        width: 146px;
        height: 62px;
        padding: 0.4rem 0.65rem;
        border-radius: 1rem;
        background: rgba(11, 18, 26, 0.72);
        border: 1px solid rgba(255, 255, 255, 0.15);
        backdrop-filter: blur(16px) saturate(1.35);
        -webkit-backdrop-filter: blur(16px) saturate(1.35);
        box-shadow: 0 8px 20px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.14);
        transition: border-color 200ms ease, box-shadow 200ms ease;
        overflow: hidden;
      }

      .tl-seat-turn {
        border-color: #34d399;
        box-shadow: 0 0 0 3px rgba(52, 211, 153, 0.28), 0 10px 24px rgba(0, 0, 0, 0.38);
      }

      .tl-turn-timer {
        position: absolute;
        bottom: -10px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 5;
        white-space: nowrap;
        border-radius: 9999px;
        background: #064e3b;
        border: 1px solid #34d399;
        padding: 1px 7px;
        font-family: var(--font-mono);
        font-size: 10px;
        font-weight: 800;
        color: #6ee7b7;
        box-shadow: 0 4px 10px rgba(0, 0, 0, 0.4);
      }

      .tl-turn-actions-slot {
        height: 44px;
      }

      .tl-turn-btn {
        min-height: 40px;
      }

      .tl-my-timer-slot {
        min-width: 68px;
        height: 30px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        white-space: nowrap;
        flex-shrink: 0;
        border-radius: 9999px;
        padding: 0 10px;
        border: 1px solid transparent;
      }

      .tl-my-timer-active {
        background: rgba(6, 78, 59, 0.85);
        border-color: #34d399;
        color: #6ee7b7;
        box-shadow: 0 4px 12px rgba(16, 185, 129, 0.25);
      }

      .tl-table-pill {
        display: inline-flex;
        align-items: center;
        border-radius: 9999px;
        background: rgba(9, 17, 26, 0.68);
        border: 1px solid rgba(255, 255, 255, 0.16);
        padding: 0.35rem 0.9rem;
        backdrop-filter: blur(10px);
      }

      .tl-hand-fan {
        display: flex;
        align-items: flex-end;
        justify-content: center;
        padding-left: 18px;
      }

      .tl-hand-card-slot {
        margin-left: -26px;
      }

      @media (min-width: 640px) {
        .tl-hand-card-slot {
          margin-left: -22px;
        }
      }

      .tl-hand-card-slot:first-child {
        margin-left: 0;
      }

      /* ======================================================================
         1. MOBILE LANDSCAPE: Khoảng trống trên HUD để kéo ẩn URL,
            bàn bài bên dưới dùng full chiều cao lvh để không bị đè ghế đối diện
         ====================================================================== */
      @media (max-height: 559px) and (orientation: landscape) {
        .tl-room-shell {
          height: auto;
          min-height: 0;
          overflow: visible;
          padding: 6px 10px 8px;
        }

        .tl-sticky-viewport {
          flex: none;
          display: flex;
          flex-direction: column;
          min-height: 0;
        }

        .tl-top-hud {
          margin-bottom: 4px;
          padding: 3px 8px;
          border-radius: 0.85rem;
        }

        .tl-top-hud .arena-btn {
          min-height: 30px !important;
          padding-top: 2px;
          padding-bottom: 2px;
          font-size: 11px;
        }

        .tl-felt-arena {
          flex: none;
          height: calc(100lvh - 12px);
          min-height: 352px;
          border-radius: 1rem;
          padding: 6px 8px 8px;
          gap: 4px 8px;
          grid-template-columns: 120px 1fr 120px;
          grid-template-rows: 40px minmax(124px, 1fr) 34px 82px;
          grid-template-areas:
            '.      top      .'
            'left   center   right'
            'myinfo controls controls'
            'hand   hand     hand';
          box-shadow:
            0 12px 30px rgba(0, 0, 0, 0.4),
            inset 0 1px 0 rgba(255, 255, 255, 0.16),
            inset 0 0 0 4px rgba(0, 0, 0, 0.16);
        }

        .tl-felt-arena.tl-is-finished {
          grid-template-rows: 40px 1fr;
          grid-template-areas:
            '.    top    .'
            'left center right';
        }

        .tl-turn-actions-slot {
          height: 34px;
        }

        .tl-turn-btn {
          min-height: 32px;
          padding: 0 14px;
          font-size: 11px;
        }

        .tl-seat-box {
          width: 116px;
          height: 46px;
          padding: 3px 6px;
          border-radius: 0.75rem;
        }

        .tl-area-top .tl-seat-box {
          width: 170px;
          height: 38px;
        }

        .tl-area-top .tl-seat-box > div {
          flex-direction: row;
          gap: 6px;
        }

        .tl-area-myinfo {
          justify-content: flex-start;
          align-items: center;
        }

        .tl-myinfo-pill {
          padding: 3px 8px;
        }

        .tl-area-controls {
          justify-content: flex-end;
          align-items: center;
        }

        .tl-controls-bar {
          padding: 2px 5px;
          border-radius: 9999px;
          gap: 4px;
        }

        .tl-action-btn {
          min-height: 30px;
          padding: 0 9px;
          font-size: 11px;
        }

        .tl-area-hand {
          padding: 16px 4px 6px;
          overflow: visible;
        }

        .tl-hand-fan {
          padding-left: 10px;
        }

        .tl-hand-card-slot {
          margin-left: -14px;
        }
      }

      /* ======================================================================
         2. MOBILE PORTRAIT: Người chơi ở cạnh bên TRÁI, bài trải dọc, 1 màn hình
         ====================================================================== */
      @media (max-width: 767px) and (orientation: portrait) {
        .tl-room-shell {
          height: 100dvh;
          min-height: 0;
          overflow: hidden;
          padding: 6px;
        }

        .tl-top-hud {
          margin-bottom: 6px;
          padding: 5px 8px;
          border-radius: 0.9rem;
        }

        .tl-felt-arena {
          border-radius: 1.25rem;
          padding: 8px;
          gap: 6px;
          grid-template-columns: 1fr;
          grid-template-rows: 58px 1fr 34px 48px;
          grid-template-areas:
            'opponents'
            'center'
            'myinfo'
            'controls';
          box-shadow:
            0 14px 34px rgba(0, 0, 0, 0.4),
            inset 0 1px 0 rgba(255, 255, 255, 0.16),
            inset 0 0 0 4px rgba(0, 0, 0, 0.16);
        }

        .tl-felt-arena.tl-has-hand {
          grid-template-columns: 78px 1fr;
          grid-template-rows: 58px 1fr 34px 48px;
          grid-template-areas:
            'hand opponents'
            'hand center'
            'hand myinfo'
            'hand controls';
          gap: 6px;
        }

        .tl-felt-arena.tl-is-finished {
          grid-template-rows: 58px 1fr 34px;
          grid-template-areas:
            'opponents'
            'center'
            'myinfo';
        }

        .tl-opponents-group {
          grid-area: opponents;
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 4px;
          align-items: stretch;
        }

        .tl-area-left,
        .tl-area-top,
        .tl-area-right {
          grid-area: auto;
          display: flex;
          justify-content: stretch;
          align-items: stretch;
          min-width: 0;
        }

        .tl-seat-slot {
          width: 100%;
          height: 100%;
        }

        .tl-seat-box {
          width: 100%;
          height: 100%;
          min-width: 0;
          max-width: none;
          padding: 3px 3px;
          border-radius: 0.7rem;
        }

        .tl-area-hand {
          grid-area: hand;
          display: flex;
          flex-direction: column;
          justify-content: center;
          align-items: flex-start;
          padding: 2px 0;
          overflow: visible;
        }

        .tl-area-hand .tl-hand-fan {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          padding-left: 0;
        }

        .tl-area-hand .tl-hand-card-slot {
          margin-left: 0;
          margin-top: -42px;
        }

        .tl-area-hand .tl-hand-card-slot:first-child {
          margin-top: 0;
        }

        .tl-controls-bar {
          display: flex;
          width: 100%;
          padding: 4px;
          border-radius: 9999px;
        }

        .tl-action-btn {
          min-height: 38px;
          width: 100%;
          padding: 0 10px;
          font-size: 12px;
        }

        .tl-myinfo-pill {
          width: 100%;
          justify-content: center;
          padding: 4px 8px;
        }
      }

      @media (max-width: 767px) and (max-height: 700px) and (orientation: portrait) {
        .tl-felt-arena.tl-has-hand {
          grid-template-columns: 72px 1fr;
        }
        .tl-area-hand .tl-hand-card-slot {
          margin-top: -38px;
        }
      }

      .tl-event-banner {
        border-radius: 1rem;
        backdrop-filter: blur(14px);
        box-shadow: 0 14px 36px rgba(0, 0, 0, 0.45);
      }

      .tl-banner-chop {
        background: linear-gradient(135deg, rgba(220, 38, 38, 0.92), rgba(234, 88, 12, 0.92));
        border: 1.5px solid rgba(254, 215, 170, 0.7);
      }

      .tl-banner-win {
        background: linear-gradient(135deg, rgba(16, 185, 129, 0.92), rgba(6, 182, 212, 0.92));
        border: 1.5px solid rgba(167, 243, 208, 0.75);
      }

      .tl-reaction-pill {
        display: inline-flex;
        align-items: center;
        gap: 0.4rem;
        border-radius: 9999px;
        background: rgba(9, 17, 26, 0.8);
        border: 1px solid rgba(255, 255, 255, 0.2);
        padding: 0.3rem 0.75rem;
        backdrop-filter: blur(10px);
      }
    `,
  ],
})
export class TienLenRoomComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly identity = inject(IdentityService);
  private readonly tlService = inject(TienLenService);
  private readonly toast = inject(ToastService);
  readonly sound = inject(SoundService);
  readonly voice = inject(VoiceChatService);

  readonly reactionEmojis = REACTION_EMOJIS;

  readonly roomCode = signal<string>('');
  readonly room = signal<TienLenRoom | null>(null);
  readonly loading = signal<boolean>(true);
  readonly loadError = signal<string | null>(null);
  readonly busy = signal<boolean>(false);
  readonly showGuide = signal<boolean>(false);

  readonly mySeatIndex = signal<number | null>(null);
  readonly myHand = signal<CardId[]>([]);
  readonly selectedCards = signal<CardId[]>([]);
  readonly sortMode = signal<'rank' | 'grouped'>('rank');

  readonly onlineUsers = signal<TienLenPresence[]>([]);
  readonly reactions = signal<TienLenReactionEvent[]>([]);
  readonly activeBanner = signal<TienLenBanner | null>(null);
  readonly remainingSeconds = signal<number>(0);
  readonly isPortraitMobile = signal<boolean>(false);

  private seatSecret: string | null = null;
  private channel: RealtimeChannel | null = null;
  private tickerId: ReturnType<typeof setInterval> | null = null;
  private steppingBot = false;
  private lastBannerAt = 0;
  private bannerTimer: ReturnType<typeof setTimeout> | null = null;
  private hintCycleIndex = 0;
  private lastRoundFetched = -1;
  private portraitMq: MediaQueryList | null = null;
  private readonly onPortraitMqChange = (ev: MediaQueryListEvent) => {
    this.isPortraitMobile.set(ev.matches);
  };

  readonly onlineCount = computed(() => Math.max(1, this.onlineUsers().length));

  readonly isHost = computed(() => {
    const r = this.room();
    const p = this.identity.player();
    return !!(r && p && r.host_id === p.id);
  });

  readonly occupiedSeats = computed(() =>
    (this.room()?.game_state.seats ?? []).filter((s) => s.playerId !== null)
  );

  readonly occupiedCount = computed(() => this.occupiedSeats().length);

  readonly perspectiveBase = computed(() => this.mySeatIndex() ?? 0);

  readonly bottomSeat = computed(() => this.seatAtOffset(0));
  readonly rightSeat = computed(() => this.seatAtOffset(1));
  readonly topSeat = computed(() => this.seatAtOffset(2));
  readonly leftSeat = computed(() => this.seatAtOffset(3));

  readonly isMyTurn = computed(() => {
    const r = this.room();
    const seat = this.mySeatIndex();
    return !!(r && r.status === 'playing' && seat !== null && r.game_state.turnSeat === seat);
  });

  readonly selectedSet = computed(() => new Set<CardId>(this.selectedCards()));

  readonly displayedHand = computed(() => sortHand(this.myHand(), this.sortMode()));

  readonly selectionCheck = computed(() => {
    const r = this.room();
    if (!r || r.status !== 'playing') {
      return { valid: false, combo: { valid: false } as ComboAnalysis };
    }
    return validateSelection(
      this.selectedCards(),
      r.game_state.tablePlay,
      r.game_state.mustInclude3S
    );
  });

  readonly canPlaySelection = computed(() => this.isMyTurn() && this.selectionCheck().valid);

  readonly canPass = computed(() => {
    const r = this.room();
    return this.isMyTurn() && !!r?.game_state.tablePlay;
  });

  readonly playButtonLabel = computed(() => {
    const check = this.selectionCheck();
    if (!this.isMyTurn()) return 'Đánh bài';
    if (!check.valid || !check.combo.type) return 'Đánh bài';
    const r = this.room();
    const isChop =
      r?.game_state.tablePlay &&
      (check.combo.type === 'three_pair_straight' ||
        check.combo.type === 'four_of_a_kind' ||
        check.combo.type === 'four_pair_straight');
    const name = this.comboLabel(check.combo.type, check.combo.length ?? 1);
    return isChop ? `🔥 CHẶT (${name})` : `Đánh ${name}`;
  });

  readonly latestLog = computed(() => {
    const logs = this.room()?.game_state.actionLog ?? [];
    return logs.length > 0 ? logs[logs.length - 1] : '';
  });

  readonly sortedFinishedSeats = computed(() => {
    const seats = (this.room()?.game_state.seats ?? []).filter((s) => s.playerId !== null);
    return [...seats].sort((a, b) => (a.finishRank ?? 99) - (b.finishRank ?? 99));
  });

  ngOnInit(): void {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.portraitMq = window.matchMedia('(max-width: 767px) and (orientation: portrait)');
      this.isPortraitMobile.set(this.portraitMq.matches);
      this.portraitMq.addEventListener('change', this.onPortraitMqChange);
    }

    const code = (this.route.snapshot.paramMap.get('roomCode') || '').trim().toUpperCase();
    if (!code) {
      void this.router.navigate(['/tien-len']);
      return;
    }
    this.roomCode.set(code);
    this.identity.requireIdentity(() => {
      void this.initRoom(code);
    });
  }

  ngOnDestroy(): void {
    this.portraitMq?.removeEventListener('change', this.onPortraitMqChange);
    if (this.tickerId) clearInterval(this.tickerId);
    if (this.bannerTimer) clearTimeout(this.bannerTimer);
    void this.tlService.unsubscribe(this.channel);
    void this.voice.leaveRoom();
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(ev: KeyboardEvent): void {
    if (this.showGuide()) {
      if (ev.key === 'Escape') this.showGuide.set(false);
      return;
    }
    const r = this.room();
    if (!r || r.status !== 'playing' || this.mySeatIndex() === null) return;
    if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return;

    if (ev.key === 'Enter' && this.canPlaySelection() && !this.busy()) {
      ev.preventDefault();
      void this.playSelected();
    } else if (ev.key === ' ' && this.canPass() && !this.busy()) {
      ev.preventDefault();
      void this.passTurn();
    } else if (ev.key.toLowerCase() === 's') {
      ev.preventDefault();
      this.toggleSortMode();
    } else if (ev.key === 'Escape') {
      this.selectedCards.set([]);
    }
  }

  private async initRoom(code: string): Promise<void> {
    const player = this.identity.player();
    if (!player) return;

    this.loading.set(true);
    this.loadError.set(null);

    const res = await this.tlService.getRoom(code);
    if (!res.ok || !res.data) {
      this.loading.set(false);
      this.loadError.set(res.error || `Không tìm thấy phòng ${code}.`);
      return;
    }

    const initialRoom = res.data;
    this.room.set(initialRoom);

    // Kiểm tra xem đã có ghế sẵn hoặc tự ngồi vào ghế trống nếu đang waiting
    const existingSeat = initialRoom.game_state.seats.find((s) => s.playerId === player.id);
    this.seatSecret = this.tlService.getSeatSecret(code, player.id);

    if (existingSeat) {
      if (!this.seatSecret) {
        const rejoined = await this.tlService.joinSeat(code, player, existingSeat.seatIndex);
        if (rejoined.ok && rejoined.data) {
          this.mySeatIndex.set(rejoined.data.seatIndex);
          this.seatSecret = rejoined.data.seatSecret;
        }
      } else {
        this.mySeatIndex.set(existingSeat.seatIndex);
      }
    } else if (initialRoom.status === 'waiting') {
      const joined = await this.tlService.joinSeat(code, player);
      if (joined.ok && joined.data) {
        this.mySeatIndex.set(joined.data.seatIndex);
        this.seatSecret = joined.data.seatSecret;
      }
    }

    // Lấy bài cá nhân nếu đang chơi
    if (initialRoom.status === 'playing') {
      await this.fetchMyHand();
    }

    // Kết nối Realtime
    this.channel = this.tlService.subscribeRoom(
      code,
      {
        id: player.id,
        name: player.name,
        isGuest: player.isGuest,
        seatIndex: this.mySeatIndex(),
      },
      {
        onRoomUpdate: (updated) => this.handleRoomUpdate(updated),
        onRoomDeleted: () => {
          this.toast.show('Phòng đã đóng.', 'info');
          void this.router.navigate(['/tien-len']);
        },
        onPresenceChange: (users) => this.onlineUsers.set(users),
        onReaction: (ev) => this.pushReaction(ev),
      }
    );

    void this.voice.joinRoom(`tien-len-${code}`, player.id);

    // Đồng hồ lượt & tự động bước đi Bot/Timeout
    this.tickerId = setInterval(() => this.onTick(), 500);
    this.loading.set(false);
  }

  private handleRoomUpdate(updated: TienLenRoom): void {
    const prev = this.room();
    this.room.set(updated);
    this.hintCycleIndex = 0;

    // Hiện banner hiệu ứng nếu có sự kiện mới
    const banner = updated.game_state.banner;
    if (banner && banner.at > this.lastBannerAt) {
      this.lastBannerAt = banner.at;
      this.activeBanner.set(banner);
      if (banner.type === 'chop') {
        this.sound.playChopEffect();
      } else {
        this.sound.playGameOver(true);
      }
      if (this.bannerTimer) clearTimeout(this.bannerTimer);
      this.bannerTimer = setTimeout(() => this.activeBanner.set(null), 2600);
    } else if (
      prev &&
      updated.status === 'playing' &&
      prev.game_state.turnStartedAt !== updated.game_state.turnStartedAt
    ) {
      if (updated.game_state.tablePlay && updated.game_state.tablePlay !== prev.game_state.tablePlay) {
        this.sound.playCardSlide();
      } else {
        this.sound.playPassSoft();
      }
    }

    // Nếu vừa bắt đầu ván mới hoặc là lượt vừa đánh xong -> tải lại bài của mình từ server
    if (updated.status === 'playing') {
      const roundChanged = updated.game_state.roundNumber !== this.lastRoundFetched;
      const mySeat = this.mySeatIndex();
      const myCount =
        mySeat !== null ? updated.game_state.seats[mySeat]?.cardCount ?? 0 : 0;
      if (roundChanged || myCount !== this.myHand().length) {
        this.selectedCards.set([]);
        void this.fetchMyHand();
      }
    } else if (updated.status === 'finished') {
      this.selectedCards.set([]);
    }
  }

  private async fetchMyHand(): Promise<void> {
    const player = this.identity.player();
    const code = this.roomCode();
    if (!player || !this.seatSecret) return;

    const res = await this.tlService.getMyHand(code, player.id, this.seatSecret);
    if (res.ok) {
      this.myHand.set(res.cards);
      if (res.seatIndex !== null) this.mySeatIndex.set(res.seatIndex);
      this.lastRoundFetched = this.room()?.game_state.roundNumber ?? 0;
    }
  }

  private onTick(): void {
    const r = this.room();
    if (!r || r.status !== 'playing' || r.game_state.turnSeat === null) {
      this.remainingSeconds.set(0);
      return;
    }

    const turnSec = r.game_state.config?.turnSeconds || 25;
    const startedAt = r.game_state.turnStartedAt || Date.now();
    const elapsedMs = Date.now() - startedAt;
    const remain = Math.max(0, Math.ceil((turnSec * 1000 - elapsedMs) / 1000));
    this.remainingSeconds.set(remain);

    const turnSeatObj = r.game_state.seats[r.game_state.turnSeat];
    if (!turnSeatObj || this.steppingBot) return;

    const shouldTriggerBot = turnSeatObj.isBot && elapsedMs >= 850;
    const shouldTriggerTimeout = !turnSeatObj.isBot && elapsedMs >= turnSec * 1000 + 1800;

    if (shouldTriggerBot || shouldTriggerTimeout) {
      this.steppingBot = true;
      void this.tlService
        .stepBotOrTimeout(this.roomCode())
        .then(() => this.refreshRoom())
        .finally(() => {
          setTimeout(() => {
            this.steppingBot = false;
          }, 350);
        });
    }
  }

  seatAtOffset(offset: number): TienLenSeat | null {
    const seats = this.room()?.game_state.seats;
    if (!seats || seats.length < 4) return null;
    return seats[(this.perspectiveBase() + offset) % 4] ?? null;
  }

  isSeatTurn(seatIndex: number): boolean {
    const r = this.room();
    return !!(r && r.status === 'playing' && r.game_state.turnSeat === seatIndex);
  }

  getSeatName(seatIndex: number | null): string {
    if (seatIndex === null) return '';
    return this.room()?.game_state.seats[seatIndex]?.name || `Ghế ${seatIndex + 1}`;
  }

  comboLabel(type: string, len: number): string {
    if (type === 'straight') return `Sảnh ${len}`;
    return COMBO_LABELS[type as keyof typeof COMBO_LABELS] || type;
  }

  rankBadge(rank: number | null): string {
    if (!rank) return '-';
    return FINISH_RANK_LABELS[rank] || `#${rank}`;
  }

  revealedHandFor(seatIndex: number): CardId[] {
    const map = this.room()?.game_state.revealedHands;
    if (!map) return [];
    const cards = map[String(seatIndex)];
    return Array.isArray(cards) ? cards : [];
  }

  toggleCard(card: CardId): void {
    this.sound.playClick();
    const gs = this.room()?.game_state;
    const next = computeSmartSelection(
      card,
      this.selectedCards(),
      this.myHand(),
      gs?.tablePlay ?? null,
      this.isMyTurn(),
      gs?.mustInclude3S ?? false
    );
    this.selectedCards.set(next);
  }

  toggleSortMode(): void {
    this.sound.playClick();
    this.sortMode.set(this.sortMode() === 'rank' ? 'grouped' : 'rank');
  }

  private async refreshRoom(): Promise<void> {
    const res = await this.tlService.getRoom(this.roomCode());
    if (res.ok && res.data) {
      this.handleRoomUpdate(res.data);
    }
  }

  async playSelected(): Promise<void> {
    if (!this.canPlaySelection() || this.busy()) return;
    const player = this.identity.player();
    if (!player || !this.seatSecret) return;

    this.busy.set(true);
    const cards = [...this.selectedCards()];
    const res = await this.tlService.playCards(this.roomCode(), player.id, this.seatSecret, cards);
    this.busy.set(false);

    if (!res.ok) {
      this.toast.show(res.error || 'Không thể đánh bài.', 'danger');
      return;
    }
    this.selectedCards.set([]);
    this.sound.playCardSlam();
    await this.refreshRoom();
    await this.fetchMyHand();
  }

  async passTurn(): Promise<void> {
    if (!this.canPass() || this.busy()) return;
    const player = this.identity.player();
    if (!player || !this.seatSecret) return;

    this.busy.set(true);
    const res = await this.tlService.passTurn(this.roomCode(), player.id, this.seatSecret);
    this.busy.set(false);

    if (!res.ok) {
      this.toast.show(res.error || 'Không thể bỏ lượt.', 'danger');
      return;
    }
    this.selectedCards.set([]);
    this.sound.playPassSoft();
    await this.refreshRoom();
  }

  async sitDown(seatIndex: number): Promise<void> {
    const player = this.identity.player();
    if (!player || this.busy()) return;
    this.busy.set(true);
    const res = await this.tlService.joinSeat(this.roomCode(), player, seatIndex);
    this.busy.set(false);
    if (res.ok && res.data) {
      this.mySeatIndex.set(res.data.seatIndex);
      this.seatSecret = res.data.seatSecret;
      this.sound.playClick();
      await this.refreshRoom();
    } else {
      this.toast.show(res.error || 'Không thể ngồi vào ghế.', 'danger');
    }
  }

  async addBot(seatIndex: number): Promise<void> {
    const player = this.identity.player();
    if (!player || this.busy()) return;
    this.busy.set(true);
    const res = await this.tlService.manageBot(this.roomCode(), player.id, seatIndex, 'add');
    this.busy.set(false);
    if (!res.ok) {
      this.toast.show(res.error || 'Không thể thêm Bot.', 'danger');
      await this.refreshRoom();
    } else {
      this.sound.playClick();
      await this.refreshRoom();
    }
  }

  async removeBot(seatIndex: number): Promise<void> {
    const player = this.identity.player();
    if (!player || this.busy()) return;
    this.busy.set(true);
    const res = await this.tlService.manageBot(this.roomCode(), player.id, seatIndex, 'remove');
    this.busy.set(false);
    if (!res.ok) {
      this.toast.show(res.error || 'Không thể gỡ Bot.', 'danger');
      await this.refreshRoom();
    } else {
      this.sound.playClick();
      await this.refreshRoom();
    }
  }

  async addNextBot(): Promise<void> {
    const player = this.identity.player();
    const seats = this.room()?.game_state.seats ?? [];
    if (!player || this.busy()) return;
    const emptySeat = seats.find((s) => !s.playerId);
    if (!emptySeat) return;
    await this.addBot(emptySeat.seatIndex);
  }

  async startRound(): Promise<void> {
    const player = this.identity.player();
    if (!player || this.busy()) return;
    this.busy.set(true);
    const res = await this.tlService.startRound(this.roomCode(), player.id);
    this.busy.set(false);
    if (!res.ok) {
      this.toast.show(res.error || 'Không thể bắt đầu ván.', 'danger');
    } else {
      this.sound.playCardSlide();
      await this.refreshRoom();
      await this.fetchMyHand();
    }
  }

  async leaveRoom(): Promise<void> {
    this.sound.playClick();
    const player = this.identity.player();
    if (player && this.mySeatIndex() !== null) {
      await this.tlService.leaveSeat(this.roomCode(), player.id);
    }
    void this.router.navigate(['/tien-len']);
  }

  copyRoomCode(): void {
    const code = this.roomCode();
    navigator.clipboard?.writeText(code).catch(() => {});
    this.toast.show(`Đã sao chép mã phòng ${code}`, 'success');
    this.sound.playClick();
  }

  toggleMic(): void {
    this.sound.playClick();
    void this.voice.toggleMic();
  }

  sendReaction(emoji: string): void {
    const player = this.identity.player();
    if (!player) return;
    void this.tlService.sendReaction(this.channel, {
      id: `${Date.now()}-${Math.random()}`,
      emoji,
      senderName: player.name,
      senderId: player.id,
      timestamp: Date.now(),
    });
  }

  private pushReaction(ev: TienLenReactionEvent): void {
    this.reactions.update((list) => [...list.slice(-4), ev]);
    setTimeout(() => {
      this.reactions.update((list) => list.filter((item) => item.id !== ev.id));
    }, 2800);
  }
}
