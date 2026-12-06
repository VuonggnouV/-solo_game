import { NgComponentOutlet } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { RealtimeChannel } from '@supabase/supabase-js';
import {
  MONOPOLY_ROOM_EXTENSION,
  MonopolyRoomBridge,
} from '../../core/extensions/monopoly.extension';
import { IdentityService } from '../../core/services/identity.service';
import { I18nService } from '../../core/services/i18n.service';
import { SoundService } from '../../core/services/sound.service';
import { ToastService } from '../../core/services/toast.service';
import { VoiceChatService } from '../../core/services/voice-chat.service';
import {
  BoardChatBubble,
  BoardFlyAnim,
  BoardJailAnim,
  BoardKickAnim,
  BoardMoneyAnim,
  BoardPinballAnim,
  BoardPrisonPunishAnim,
  MonopolyBoardComponent,
} from './monopoly-board.component';
import {
  STREET_GROUP_COLORS,
  SUPERMARKET_TILE_IDS,
  TRANSPORT_TILE_IDS,
  getCardById,
  getTileById,
} from './monopoly.data';
import {
  addBotPlayer,
  buildHouseOnTile,
  buildPendingHouse,
  buyPendingProperty,
  canBuildHouse,
  canMortgageProperty,
  canSellHouse,
  canUnmortgageProperty,
  computeNetWorth,
  confirmActiveCard,
  confirmDebtPayment,
  declareBankruptcy,
  endPlayerTurn,
  escapeJailWithCard,
  escapeJailWithFine,
  finishMatchByTimeUp,
  getActivePlayer,
  getPlayerOwnedTileIds,
  handlePhaseTimeout,
  mortgageTile,
  placeAuctionBid,
  removeBotPlayer,
  reopenSkippedProperty,
  resolveDiceRoll,
  sellHouseOnTile,
  skipPendingBuild,
  skipPendingProperty,
  unmortgageTile,
} from './monopoly.engine';
import { MonopolyGuideModalComponent } from './monopoly-guide-modal.component';
import {
  JAIL_FINE,
  MonopolyGameState,
  MonopolyPlayer,
  MonopolyPresence,
  MonopolyRoom,
  TOKEN_COLORS,
  TokenColorId,
  formatMonopolyMoney,
  getTokenColorDef,
} from './monopoly.models';
import { MonopolyService } from './monopoly.service';

interface FloatingMoneyPopup {
  id: number;
  playerId: string;
  text: string;
  positive: boolean;
}

interface FloatingReaction {
  id: number;
  text: string;
  senderName: string;
  leftPercent: number;
}

const QUICK_REACTIONS = [
  'Hay quá!',
  'Chết rồi!',
  'Trả tiền đi!',
  'Xin tha!',
  'Đỉnh cao!',
] as const;

@Component({
  selector: 'app-monopoly-room',
  standalone: true,
  imports: [
    NgComponentOutlet,
    FormsModule,
    RouterLink,
    MonopolyBoardComponent,
    MonopolyGuideModalComponent,
  ],
  template: `
    <div class="mono-theme relative overflow-x-hidden pb-6">
      <!-- Top Cartoon HUD Bar (Single compact row on phone; full labels on desktop sm+) -->
      <header class="mx-auto flex max-w-7xl flex-row items-center justify-between gap-1 px-2 py-1.5 sm:flex-wrap sm:gap-2 sm:px-4 sm:py-2">
        <div class="flex min-w-0 items-center gap-1 sm:gap-2">
          <a
            routerLink="/"
            (click)="sound.playClick()"
            aria-label="Thoát về PlayBox"
            title="Thoát về PlayBox"
            class="mono-candy-btn mono-candy-btn-sm w-9 shrink-0 !px-0 bg-white text-slate-900 text-xs whitespace-nowrap sm:w-auto sm:!px-3"
          >
            <svg viewBox="0 0 24 24" class="h-4 w-4 shrink-0 fill-none stroke-current sm:hidden" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span class="hidden sm:inline">← Thoát về PlayBox</span>
          </a>

          @if (room(); as r) {
            <button
              type="button"
              (click)="copyInviteLink()"
              title="Copy link mời vào phòng"
              class="mono-candy-btn mono-candy-btn-sm min-w-0 px-2 bg-sky-300 text-slate-900 text-xs whitespace-nowrap sm:px-3"
            >
              <span class="font-mono font-black">{{ r.room_code }}</span>
              <svg viewBox="0 0 24 24" class="h-3.5 w-3.5 shrink-0 fill-none stroke-current sm:hidden" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
              <span class="hidden sm:inline">• Copy Link</span>
            </button>
          }
        </div>

        <div class="flex shrink-0 items-center gap-1 sm:gap-2">
          <button
            type="button"
            (click)="showGuide.set(true)"
            class="mono-candy-btn mono-candy-btn-sm px-2 bg-amber-300 text-slate-900 text-xs whitespace-nowrap sm:px-3"
          >
            <span class="sm:hidden">Luật</span>
            <span class="hidden sm:inline">Luật & Bảng giá</span>
          </button>

          <!-- Speaker Sound Icon Only (Red diagonal slash when muted) -->
          <button
            type="button"
            (click)="sound.toggle()"
            [attr.aria-label]="sound.enabled() ? 'Tắt âm thanh' : 'Bật âm thanh'"
            [title]="sound.enabled() ? 'Âm thanh: Bật' : 'Âm thanh: Tắt'"
            class="mono-candy-btn mono-candy-btn-sm relative w-9 shrink-0 !px-0 bg-white text-slate-900 sm:w-10"
          >
            <svg viewBox="0 0 24 24" class="h-4 w-4 shrink-0 fill-none stroke-current" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" />
              @if (sound.enabled()) {
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
              } @else {
                <line x1="3" y1="3" x2="21" y2="21" stroke="#DC2626" stroke-width="2.8" />
              }
            </svg>
          </button>

          <!-- Microphone Icon Only (Red diagonal slash when muted, Green when ON) -->
          @if (myPlayer()) {
            <button
              type="button"
              (click)="voice.toggleMic()"
              [disabled]="voice.connecting()"
              [attr.aria-label]="voice.micEnabled() ? 'Tắt Mic' : 'Bật Mic'"
              [title]="voice.micEnabled() ? 'Mic: Đang bật' : 'Mic: Đang tắt'"
              class="mono-candy-btn mono-candy-btn-sm relative w-9 shrink-0 !px-0 sm:w-10"
              [class]="
                voice.micEnabled()
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-white text-slate-900'
              "
            >
              <svg viewBox="0 0 24 24" class="h-4 w-4 shrink-0 fill-none stroke-current" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" fill="currentColor" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" y1="19" x2="12" y2="22" />
                @if (!voice.micEnabled()) {
                  <line x1="3" y1="3" x2="21" y2="21" stroke="#DC2626" stroke-width="2.8" />
                }
              </svg>
            </button>
          }

          <span
            class="inline-flex min-h-[36px] shrink-0 items-center justify-center gap-0.5 rounded-xl border-2 border-slate-900 bg-white px-1.5 text-xs font-black text-slate-900 shadow-[0_3px_0_#0F172A] whitespace-nowrap sm:gap-1 sm:px-2.5"
            [title]="spectatorCount() + ' khán giả đang xem'"
            [attr.aria-label]="spectatorCount() + ' khán giả đang xem'"
          >
            <svg viewBox="0 0 24 24" class="h-3.5 w-3.5 shrink-0 fill-none stroke-current sm:h-4 sm:w-4" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            <span class="font-mono">{{ spectatorCount() }}</span>
          </span>
        </div>
      </header>

      <!-- Loading -->
      @if (loading()) {
        <div class="mono-card mx-auto mt-10 max-w-md p-8 text-center">
          <h2 class="text-xl font-black text-slate-900 mb-1">
            Đang kết nối phòng {{ roomCode() }}...
          </h2>
          <p class="text-sm font-semibold text-slate-600">Vui lòng chờ trong giây lát</p>
        </div>
      }

      <!-- Error -->
      @else if (loadError()) {
        <div class="mono-card mx-auto mt-10 max-w-md p-6 text-center">
          <h2 class="text-xl font-black text-slate-900 mb-2">Không thể vào phòng</h2>
          <p class="text-sm font-semibold text-slate-700 mb-5">{{ loadError() }}</p>
          <div class="flex justify-center gap-2.5">
            <a routerLink="/monopoly" class="mono-candy-btn bg-amber-400 text-sm text-slate-900">
              Về sảnh Cờ Tỉ Phú
            </a>
            <button type="button" (click)="retryLoad()" class="mono-candy-btn bg-white text-sm text-slate-900">
              Thử lại
            </button>
          </div>
        </div>
      }

      <!-- WAITING ROOM -->
      @else if (room(); as r) {
        @if (r.status === 'waiting') {
          <main class="mx-auto max-w-3xl px-3 py-4">
            <div class="mono-card bg-white p-5 sm:p-6">
              <div class="flex flex-wrap items-center justify-between gap-3 border-b-2 border-slate-900 pb-4 mb-5">
                <div>
                  <span
                    class="inline-block rounded-lg border-2 border-slate-900 bg-emerald-300 px-2.5 py-0.5 text-xs font-black uppercase text-slate-900 mb-1"
                  >
                    Phòng chờ ({{ r.game_state.players.length }}/4 người chơi)
                  </span>
                  <h1 class="text-2xl sm:text-3xl font-black text-slate-900">
                    Mã phòng: <span class="font-mono text-sky-700">{{ r.room_code }}</span>
                  </h1>
                </div>

                <div class="flex flex-wrap items-center gap-2">
                  @if (isHost() && r.game_state.players.length < 4) {
                    <button
                      type="button"
                      (click)="addBot()"
                      [disabled]="busyAction()"
                      class="mono-candy-btn bg-amber-300 text-sm text-slate-950"
                    >
                      + Thêm Bot
                    </button>
                  }
                  <button
                    type="button"
                    (click)="copyInviteLink()"
                    class="mono-candy-btn bg-sky-300 text-sm text-slate-950"
                  >
                    Copy Link mời bạn
                  </button>
                </div>
              </div>

              <!-- Player List & Color Selection -->
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 mb-6">
                @for (p of r.game_state.players; track p.id) {
                  <div
                    class="flex items-center justify-between gap-3 rounded-2xl border-2 border-slate-900 p-3.5"
                    [style.background-color]="tokenColorDef(p.tokenColor).lightBg"
                  >
                    <div class="flex items-center gap-3 min-w-0">
                      <span class="h-10 w-10 shrink-0">
                        <svg viewBox="0 0 24 24" class="h-full w-full">
                          <circle cx="12" cy="7" r="4.5" [attr.fill]="tokenColorDef(p.tokenColor).hex" stroke="#0F172A" stroke-width="2" />
                          <path d="M5 20c0-4.2 3.1-7.5 7-7.5s7 3.3 7 7.5H5z" [attr.fill]="tokenColorDef(p.tokenColor).hex" stroke="#0F172A" stroke-width="2" />
                        </svg>
                      </span>
                      <div class="min-w-0">
                        <div class="truncate text-sm sm:text-base font-black text-slate-900">
                          {{ p.name }}
                          @if (p.id === myId()) {
                            <span class="ml-1 rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-white">Bạn</span>
                          }
                          @if (p.isBot) {
                            <span class="ml-1 rounded bg-violet-600 px-1.5 py-0.5 text-[10px] text-white">BOT</span>
                          }
                        </div>
                        <div class="text-xs font-bold text-slate-700">
                          {{ p.isBot ? 'Máy tự động' : p.id === r.host_id ? 'Chủ phòng' : 'Người chơi' }} • Màu {{ tokenColorDef(p.tokenColor).label }}
                        </div>
                      </div>
                    </div>

                    @if (p.isBot && isHost()) {
                      <button
                        type="button"
                        (click)="removeBot(p.id)"
                        [disabled]="busyAction()"
                        class="mono-candy-btn mono-candy-btn-sm bg-rose-300 text-xs text-slate-950 shrink-0 px-2.5"
                      >
                        Xóa
                      </button>
                    }
                  </div>
                }
              </div>

              <!-- Token Color Picker for Current Player -->
              @if (myPlayer(); as me) {
                <div class="mb-6 rounded-2xl border-2 border-slate-900 bg-[#FFFDF7] p-4">
                  <p class="text-xs font-black uppercase text-slate-700 mb-2.5">
                    Chọn màu quân cờ của bạn (không trùng nhau):
                  </p>
                  <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    @for (c of tokenColors; track c.id) {
                      <button
                        type="button"
                        (click)="pickTokenColor(c.id)"
                        [disabled]="isColorTakenByOther(c.id) || busyAction()"
                        class="mono-candy-btn mono-candy-btn-sm text-xs"
                        [class]="me.tokenColor === c.id ? 'ring-4 ring-slate-900/25' : ''"
                        [style.background-color]="c.lightBg"
                      >
                        <span
                          class="h-4 w-4 rounded-full border-2 border-slate-900 shrink-0"
                          [style.background-color]="c.hex"
                        ></span>
                        <span class="text-slate-900">{{ c.label }}</span>
                      </button>
                    }
                  </div>
                </div>
              } @else if (r.game_state.players.length < 4) {
                <div class="mb-5 flex flex-col items-center gap-2 rounded-xl border-2 border-slate-900 bg-amber-100 p-3 text-center text-sm font-extrabold text-slate-900">
                  <span>Phòng vẫn còn chỗ trống ({{ r.game_state.players.length }}/4). Bấm để tham gia chơi ngay!</span>
                  <button
                    type="button"
                    (click)="rejoinWaitingRoom()"
                    [disabled]="busyAction()"
                    class="mono-candy-btn mono-candy-btn-sm bg-emerald-400 text-xs text-slate-950"
                  >
                    Tham gia phòng chơi
                  </button>
                </div>
              } @else {
                <div class="mb-5 rounded-xl border-2 border-slate-900 bg-sky-100 p-3 text-center text-sm font-extrabold text-slate-800">
                  Phòng đã đủ 4 người chơi — bạn đang ở chế độ Khán giả.
                </div>
              }

              <!-- Host Start Button -->
              @if (isHost()) {
                <button
                  type="button"
                  (click)="startMatch()"
                  [disabled]="r.game_state.players.length < 2 || busyAction()"
                  class="mono-candy-btn w-full bg-emerald-400 text-base sm:text-lg text-slate-950"
                >
                  @if (r.game_state.players.length < 2) {
                    <span>Cần ít nhất 2 người chơi để bắt đầu</span>
                  } @else {
                    <span>Bắt đầu ván đấu ({{ r.game_state.players.length }} người)</span>
                  }
                </button>
              } @else {
                <div class="rounded-xl border-2 border-slate-900 bg-amber-100 py-3 text-center text-sm font-black text-slate-900">
                  Đang chờ Chủ phòng bấm Bắt đầu ván đấu...
                </div>
              }
            </div>
          </main>
        }

        <!-- PLAYING / FINISHED ARENA -->
        @else {
          <main class="relative mx-auto max-w-7xl px-2 sm:px-4">
            <!-- Confetti Overlay when Victory or Monopoly -->
            @if (showConfetti()) {
              <div class="pointer-events-none fixed inset-0 z-50 overflow-hidden" aria-hidden="true">
                @for (piece of confettiPieces; track piece.id) {
                  <span
                    class="animate-mono-confetti absolute top-0 h-3 w-2.5 rounded-xs border border-slate-900/40"
                    [style.left.%]="piece.left"
                    [style.background-color]="piece.color"
                    [style.animation-delay.ms]="piece.delay"
                  ></span>
                }
              </div>
            }

            <!-- 4 Player Cards (Compact color-tinted cards on phone; full detailed cards on desktop sm+) -->
            <div class="flex flex-wrap justify-center gap-1.5 mb-1.5 sm:gap-2 sm:mb-2 lg:gap-3 lg:mb-2">
              @for (p of (uiGameState() ?? r.game_state).players; track p.id; let idx = $index) {
                <div
                  (click)="onPlayerCardClick(p)"
                  (pointerdown)="onPlayerCardPointerDown(p, $event)"
                  (pointerup)="onPlayerCardPointerEnd()"
                  (pointerleave)="onPlayerCardPointerEnd()"
                  (pointercancel)="onPlayerCardPointerEnd()"
                  class="mono-card mono-player-card-tinted touch-manipulation relative select-none w-[calc(50%-0.1875rem)] px-2 py-1.5 sm:w-[calc(50%-0.25rem)] sm:p-3 transition-all lg:w-[calc(25%-0.5625rem)]"
                  [class.mono-luxury-silver-card]="luxuryStyledPlayerId() === p.id"
                  [class.animate-mono-admin-hold]="holdingSelfAdminCard() && p.id === myId()"
                  [class.animate-mono-admin-shed]="sheddingAdminCardPlayerId() === p.id"
                  [class.cursor-pointer]="canClickPlayerCard(p)"
                  [class.hover:brightness-95]="canClickPlayerCard(p)"
                  [class.animate-mono-turn]="isPlayerTurn(p.id) && r.status === 'playing'"
                  [class.opacity-55]="p.bankrupt"
                  [style.--mono-player-bg]="tokenColorDef(p.tokenColor).lightBg"
                  [style.--mono-player-border]="isPlayerTurn(p.id) ? '#F59E0B' : tokenColorDef(p.tokenColor).hex"
                  [style.border-color]="isPlayerTurn(p.id) ? '#F59E0B' : '#0F172A'"
                >
                  <!-- Local-only 2-second hold progress bar on Admin's own card -->
                  @if (holdingSelfAdminCard() && p.id === myId()) {
                    <div class="pointer-events-none absolute inset-x-0 bottom-0 z-30 h-1.5 overflow-hidden rounded-b-xl bg-slate-900/20">
                      <div
                        class="h-full bg-gradient-to-r from-slate-400 via-white to-slate-300 shadow-[0_0_8px_rgba(255,255,255,0.95)]"
                        [style.width.%]="adminHoldProgress()"
                      ></div>
                    </div>
                  }
                  <div class="flex items-center justify-between gap-1 mb-0.5 sm:gap-1.5 sm:mb-1">
                    <div class="flex items-center gap-1 min-w-0 sm:gap-1.5">
                      <span
                        class="hidden sm:inline-block h-3.5 w-3.5 shrink-0 rounded-full border-2 border-slate-900"
                        [style.background-color]="luxuryStyledPlayerId() === p.id ? '#E2E8F0' : tokenColorDef(p.tokenColor).hex"
                      ></span>
                      <span class="truncate text-xs sm:text-sm font-black text-slate-900">
                        {{ p.name }}{{ luxuryStyledPlayerId() === p.id && !p.name.includes('🕶️') ? ' 🕶️' : '' }}
                      </span>
                      @if (p.isBot) {
                        <span class="hidden sm:inline-block shrink-0 rounded bg-violet-600 px-1 py-0.5 text-[9px] font-black text-white">
                          BOT
                        </span>
                      }
                      @if (!p.isBot && voice.isMicOn(p.id)) {
                        <span
                          class="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-slate-900 transition-colors duration-75"
                          [class]="voice.isSpeaking(p.id) ? 'bg-emerald-500' : 'bg-emerald-200'"
                          [title]="voice.isSpeaking(p.id) ? 'Đang nói' : 'Đang bật Mic'"
                        >
                          <svg viewBox="0 0 20 20" class="h-2.5 w-2.5 fill-slate-900" aria-hidden="true">
                            <path d="M10 2a3 3 0 00-3 3v5a3 3 0 006 0V5a3 3 0 00-3-3z" />
                            <path d="M5 10a1 1 0 10-2 0 7 7 0 006 6.93V18H7a1 1 0 100 2h6a1 1 0 100-2h-2v-1.07A7 7 0 0017 10a1 1 0 10-2 0 5 5 0 01-10 0z" />
                          </svg>
                        </span>
                      }
                      <!-- Red AFK Countdown Warning (hidden for bots & at 0 AFK) -->
                      @if (!p.isBot && !p.bankrupt && p.afkCount > 0 && p.afkCount < 3) {
                        <span
                          class="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-red-700 bg-red-100 px-1 py-0.5 font-mono text-[9px] sm:px-1.5 sm:text-[10px] font-black text-red-600"
                          [class.animate-pulse]="p.afkCount === 2"
                          [title]="'Cảnh báo AFK: còn ' + (3 - p.afkCount) + ' lần tự thảy trước khi phá sản'"
                        >
                          <svg viewBox="0 0 20 20" class="h-2.5 w-2.5 sm:h-3 sm:w-3 shrink-0 fill-red-600" aria-hidden="true">
                            <path d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 6a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 6zm0 9a1 1 0 100-2 1 1 0 000 2z" />
                          </svg>
                          <span>{{ 3 - p.afkCount }}</span>
                        </span>
                      }
                    </div>

                    <div class="flex items-center gap-1 shrink-0">
                      @if (!p.bankrupt && p.getOutOfJailCards.length > 0) {
                        <span
                          class="hidden sm:inline-flex rounded border border-slate-900 bg-amber-200 px-1.5 py-0.5 text-[9px] font-black text-slate-900 leading-none shrink-0"
                          [title]="'Thẻ Ra Tù: ' + p.getOutOfJailCards.length"
                        >
                          Ra tù×{{ p.getOutOfJailCards.length }}
                        </span>
                      }
                      @if (p.bankrupt) {
                        <span class="rounded bg-slate-800 px-1.5 py-0.5 text-[8.5px] sm:text-[9px] font-black uppercase text-white shrink-0">
                          Phá sản
                        </span>
                      } @else if (p.isJailed) {
                        <span class="rounded bg-orange-400 px-1.5 py-0.5 text-[8.5px] sm:text-[9px] font-black uppercase text-slate-950 shrink-0">
                          Ở tù {{ p.jailTurns }}/3
                        </span>
                      } @else if (isPlayerTurn(p.id) && r.status === 'playing') {
                        <span class="rounded bg-amber-300 border border-slate-900 px-1.5 py-0.5 text-[8.5px] sm:text-[9px] font-black uppercase text-slate-950 shrink-0">
                          Tới lượt
                        </span>
                      }
                    </div>
                  </div>

                  @if (p.bankrupt) {
                    <!-- Tombstone with dense swaying grass on both sides, R.I.P, player icon, and PHÁ SẢN -->
                    <div class="flex items-end justify-center gap-1 rounded-xl border border-slate-300 bg-slate-100/90 px-2 py-0.5 sm:py-1">
                      <!-- Dense Left Swaying Grass -->
                      <svg viewBox="0 0 32 28" class="animate-mono-grass-left h-5 w-5 sm:h-7 sm:w-7 shrink-0" aria-hidden="true">
                        <path d="M8 26 C5 17, 2 11, 1 5 C5 10, 7 16, 10 26 Z" fill="#16A34A" stroke="#14532D" stroke-width="1" />
                        <path d="M12 26 C10 15, 7 9, 6 2 C10 8, 12 15, 14 26 Z" fill="#22C55E" stroke="#14532D" stroke-width="1" />
                        <path d="M16 26 C16 16, 18 9, 21 3 C19 10, 18 17, 18 26 Z" fill="#4ADE80" stroke="#14532D" stroke-width="1" />
                        <path d="M21 26 C22 17, 25 12, 29 7 C26 13, 24 19, 23 26 Z" fill="#22C55E" stroke="#14532D" stroke-width="1" />
                        <path d="M25 26 C26 19, 28 15, 31 11 C29 16, 27 21, 27 26 Z" fill="#15803D" stroke="#14532D" stroke-width="1" />
                      </svg>

                      <!-- Tombstone -->
                      <div class="relative flex flex-col items-center justify-center rounded-t-full border-2 border-slate-800 bg-gradient-to-b from-slate-200 to-slate-300 px-2.5 sm:px-3 py-0.5 shadow-inner shrink-0">
                        <span class="text-[7px] sm:text-[8px] font-black tracking-widest text-slate-700 leading-none">R.I.P</span>
                        <svg viewBox="0 0 24 24" class="my-0.5 h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0">
                          <circle cx="12" cy="7" r="4.5" [attr.fill]="tokenColorDef(p.tokenColor).hex" stroke="#0F172A" stroke-width="2" />
                          <path d="M5 20c0-4.2 3.1-7.5 7-7.5s7 3.3 7 7.5H5z" [attr.fill]="tokenColorDef(p.tokenColor).hex" stroke="#0F172A" stroke-width="2" />
                        </svg>
                        <span class="text-[6.5px] sm:text-[7px] font-black uppercase text-rose-700 leading-none">Phá sản</span>
                      </div>

                      <!-- Dense Right Swaying Grass -->
                      <svg viewBox="0 0 32 28" class="animate-mono-grass-right h-5 w-5 sm:h-7 sm:w-7 shrink-0" aria-hidden="true">
                        <path d="M6 26 C4 19, 2 15, 1 11 C4 15, 6 20, 8 26 Z" fill="#15803D" stroke="#14532D" stroke-width="1" />
                        <path d="M10 26 C9 17, 6 11, 4 6 C8 11, 10 17, 12 26 Z" fill="#22C55E" stroke="#14532D" stroke-width="1" />
                        <path d="M15 26 C15 16, 13 9, 11 3 C15 9, 16 16, 17 26 Z" fill="#4ADE80" stroke="#14532D" stroke-width="1" />
                        <path d="M20 26 C21 15, 24 9, 26 2 C24 9, 22 16, 22 26 Z" fill="#22C55E" stroke="#14532D" stroke-width="1" />
                        <path d="M24 26 C26 17, 29 12, 31 6 C29 12, 27 18, 26 26 Z" fill="#16A34A" stroke="#14532D" stroke-width="1" />
                      </svg>
                    </div>
                  } @else {
                    <!-- Mobile Compact Row: Current Cash + Total Net Worth + Get Out of Jail Card -->
                    <div class="flex items-center justify-between gap-1 sm:hidden">
                      <div class="flex items-center gap-1 min-w-0">
                        <span
                          class="inline-flex items-baseline rounded border px-1 py-0.5 leading-none"
                          [class]="
                            p.cash < 0
                              ? 'border-rose-300 bg-rose-50 text-rose-700'
                              : 'border-emerald-300 bg-emerald-50/95 text-emerald-700'
                          "
                          title="Tiền mặt hiện có"
                        >
                          <span class="font-mono text-[10px] font-black">{{ money(p.cash) }}</span>
                        </span>
                        <span
                          class="inline-flex items-baseline gap-0.5 rounded border border-slate-300 bg-white/90 px-1 py-0.5 leading-none text-slate-900"
                          title="Tổng tài sản"
                        >
                          <span class="text-[8px] font-extrabold uppercase text-slate-500">Tổng</span>
                          <span class="font-mono text-[10px] font-black">{{ money(netWorth(p.id)) }}</span>
                        </span>
                      </div>
                      @if (p.getOutOfJailCards.length > 0) {
                        <span class="shrink-0 rounded border border-slate-900 bg-amber-200 px-1 py-0.5 text-[8.5px] font-black text-slate-900 leading-none">
                          Ra tù×{{ p.getOutOfJailCards.length }}
                        </span>
                      }
                    </div>

                    <!-- Desktop Detailed View (100% unchanged on sm+) -->
                    <div class="hidden sm:block">
                      <div class="grid grid-cols-2 gap-1 text-xs font-extrabold">
                        <div class="rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-1">
                          <div class="text-[9px] uppercase text-slate-500">Tiền mặt</div>
                          <div
                            class="font-mono font-black"
                            [class]="p.cash < 0 ? 'text-rose-600' : 'text-emerald-700'"
                          >
                            {{ money(p.cash) }}
                          </div>
                        </div>
                        <div class="rounded-lg bg-sky-50 border border-sky-200 px-2 py-1">
                          <div class="text-[9px] uppercase text-slate-500">Tổng TS</div>
                          <div class="font-mono font-black text-slate-900">
                            {{ money(netWorth(p.id)) }}
                          </div>
                        </div>
                      </div>
                    </div>
                  }
                </div>
              }
            </div>

            <!-- Jail 3-Option Modal Popup (Centered overlay; choosing "Gieo tìm đôi / 1-6" closes popup to normal dice screen) -->
            @if (showJailOptions()) {
              <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs">
                <div class="mono-card animate-pop-in w-[92vw] max-w-md overflow-hidden bg-white text-center">
                  <div class="border-b-2 border-slate-900 bg-orange-400 px-4 py-3 text-slate-950">
                    <span class="text-[10px] font-black uppercase tracking-wider">Đang ở Trong tù</span>
                    <h3 class="text-lg font-black">
                      Lượt {{ myPlayer()!.jailTurns + 1 }}/3 — Chọn cách ra tù
                    </h3>
                  </div>

                  <div class="p-4 space-y-2.5">
                    <button
                      type="button"
                      (click)="chooseJailRollOption()"
                      [disabled]="busyAction()"
                      class="mono-candy-btn w-full bg-amber-400 text-sm text-slate-950"
                    >
                      Gieo tìm đôi / 1-6
                    </button>
                    <button
                      type="button"
                      (click)="useJailCard()"
                      [disabled]="(myPlayer()?.getOutOfJailCards?.length ?? 0) === 0 || busyAction()"
                      class="mono-candy-btn w-full bg-emerald-400 text-sm text-slate-950"
                    >
                      Dùng Thẻ Ra Tù ({{ myPlayer()?.getOutOfJailCards?.length ?? 0 }})
                    </button>
                    <button
                      type="button"
                      (click)="payJailFine()"
                      [disabled]="(myPlayer()?.cash ?? 0) < jailFine || busyAction()"
                      class="mono-candy-btn w-full bg-sky-300 text-sm text-slate-950"
                    >
                      Đóng 50k ra tù
                    </button>
                  </div>
                </div>
              </div>
            }

            <!-- Center Square Board (with Comic Tile Callout, Flying Money, Jail Fly & Chat Bubbles) -->
            <app-monopoly-board
              [state]="uiGameState() ?? r.game_state"
              [myPlayerId]="myId()"
              [displayPositions]="displayPositions()"
              [hoppingPlayerId]="hoppingPlayerId()"
              [displayedDice]="displayedDice()"
              [diceOverrideIcon]="diceOverrideIcon()"
              [isDiceRolling]="isBoardDiceRolling()"
              [diceJustLanded]="diceJustLanded()"
              [canTapRoll]="canTapRollNow()"
              [canEndTurn]="canEndTurnNow()"
              [spamTapActive]="spamTapActive()"
              [spamTapCount]="spamTapCount()"
              [spamTapProgressPercent]="spamTapProgress()"
              [matchClockText]="matchClockText()"
              [phaseCountdownSec]="phaseCountdownSec()"
              [centerStatusHint]="centerStatusHint()"
              [inspectedTileId]="inspectedTileId()"
              [chatBubbles]="floatingReactions()"
              [moneyAnims]="boardMoneyAnims()"
              [jailAnim]="boardJailAnim()"
              [flyAnim]="effectiveBoardFlyAnim()"
              [kickAnim]="boardKickAnim()"
              [pinballAnim]="boardPinballAnim()"
              [tilePickMode]="isTilePickMode()"
              [canRequestBuyout]="canRequestBuyoutOtherTile()"
              [luxuryPlayerId]="luxuryStyledPlayerId()"
              [transformAnim]="boardTransformAnim()"
              [prisonPunishAnim]="boardPrisonPunishAnim()"
              (rollTap)="onRollTap()"
              (endTurnTap)="onEndTurn()"
              (tileSelected)="onTileClick($event)"
              (calloutClosed)="inspectedTileId.set(null)"
              (manageOwnedClicked)="openPropertyManager()"
              (buildTileClicked)="onCalloutBuild($event)"
              (mortgageTileClicked)="onCalloutMortgage($event)"
              (buyoutTileClicked)="onCalloutBuyout($event)"
            />

            <!-- Bottom Controls Bar: Property Manager + Quick Chat + Custom Chat Input -->
            <div class="mx-auto mt-2 flex max-w-3xl flex-col gap-2">
              <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <div class="flex w-full items-center gap-2 sm:w-auto">
                  @if (myPlayer() && !myPlayer()!.bankrupt) {
                    <button
                      type="button"
                      (click)="openPropertyManager()"
                      class="mono-candy-btn mono-candy-btn-sm flex-1 bg-violet-300 text-xs sm:flex-none sm:text-sm text-slate-950"
                    >
                      {{ i18n.dict.monopoly.manageProperties }} ({{ myOwnedTileIds().length }} ô)
                    </button>
                    @if (r.status === 'playing') {
                      <button
                        type="button"
                        (click)="showSelfBankruptConfirm.set(true)"
                        class="mono-candy-btn mono-candy-btn-sm bg-rose-400 text-xs sm:text-sm text-slate-950"
                      >
                        {{ i18n.dict.monopoly.declareBankruptBtn }}
                      </button>
                    }
                  } @else if (myPlayer()?.bankrupt && r.status === 'playing') {
                    <button
                      type="button"
                      (click)="sound.playClick(); showBankruptModal.set(true)"
                      class="mono-candy-btn mono-candy-btn-sm flex-1 bg-slate-800 text-xs sm:flex-none sm:text-sm text-white"
                    >
                      Đã phá sản • Tùy chọn rời phòng
                    </button>
                  }
                  @if (r.status === 'finished') {
                    <button
                      type="button"
                      (click)="showVictoryModal.set(true)"
                      class="mono-candy-btn mono-candy-btn-sm flex-1 bg-amber-400 text-xs sm:flex-none sm:text-sm text-slate-950"
                    >
                      Xem bảng xếp hạng
                    </button>
                  }
                </div>

                <!-- Quick Text Reactions (Hidden on phone; shown on desktop sm+) -->
                <div class="hidden sm:flex w-full flex-wrap justify-center gap-1.5 sm:w-auto sm:justify-end">
                  @for (txt of quickReactions; track txt) {
                    <button
                      type="button"
                      (click)="sendReaction(txt)"
                      [disabled]="reactionCooldown()"
                      class="mono-candy-btn mono-candy-btn-sm flex-1 basis-[30%] bg-white px-2.5 text-[11px] text-slate-800 whitespace-nowrap sm:flex-none sm:basis-auto sm:text-xs"
                    >
                      {{ txt }}
                    </button>
                  }
                </div>
              </div>

              <!-- Custom Chat Input (Floats above sender's pawn on the board!) -->
              <form (ngSubmit)="sendCustomChat()" class="flex items-center gap-2">
                <input
                  type="text"
                  name="customChat"
                  maxlength="40"
                  [ngModel]="customChatText()"
                  (ngModelChange)="customChatText.set($event)"
                  placeholder="Nhập lời chọc ghẹo hoặc chat nhanh (tối đa 40 ký tự)..."
                  autocomplete="off"
                  class="flex-1 min-h-[38px] rounded-xl border-2 border-slate-900 bg-white px-3 py-1.5 text-xs sm:text-sm font-bold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400"
                />
                <button
                  type="submit"
                  [disabled]="reactionCooldown() || !customChatText().trim()"
                  class="mono-candy-btn mono-candy-btn-sm bg-sky-300 text-xs sm:text-sm text-slate-950 shrink-0 px-4"
                >
                  Gửi
                </button>
              </form>

              <!-- Chat History Box (Hidden scrollbar, newest message flashes softly) -->
              <div
                class="mono-hide-scrollbar max-h-24 sm:max-h-28 overflow-y-auto overscroll-contain rounded-xl border-2 border-slate-900/30 bg-white/85 px-2.5 py-1.5 shadow-inner space-y-1"
              >
                @if (chatHistory().length === 0) {
                  <div class="text-center text-[11px] font-bold text-slate-400 py-0.5">
                    Chưa có tin nhắn nào — gửi lời chọc ghẹo ở trên nhé!
                  </div>
                } @else {
                  @for (msg of chatHistory(); track msg.id; let isNewest = $first) {
                    <div
                      class="flex items-baseline justify-between gap-2 rounded-lg px-1.5 py-0.5 text-[11px] sm:text-xs leading-snug"
                      [class.animate-mono-chat-flash]="isNewest"
                    >
                      <div class="min-w-0 break-words">
                        <span
                          class="mr-1 font-black"
                          [style.color]="chatSenderColor(msg.senderId)"
                        >
                          {{ msg.senderName }}:
                        </span>
                        <span class="font-bold text-slate-800">{{ msg.text }}</span>
                      </div>
                      <span class="shrink-0 font-mono text-[9.5px] font-bold text-slate-400">
                        {{ msg.timeText }}
                      </span>
                    </div>
                  }
                }
              </div>
            </div>
          </main>
        }

        <!-- MODAL 1: BUY PROPERTY DECISION -->
        @if (showBuyModal() && pendingBuyTile(); as tile) {
          <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs">
            <div class="mono-card animate-pop-in w-[92vw] max-w-sm overflow-hidden bg-white">
              <div
                class="border-b-2 border-slate-900 px-4 py-3 text-center"
                [style.background-color]="tileHeaderColor(tile.id)"
              >
                <div class="flex items-center justify-between gap-2 mb-1.5">
                  <span class="inline-block rounded bg-white/90 px-2 py-0.5 text-[10px] font-black uppercase text-slate-900">
                    Đất trống chưa có chủ
                  </span>
                  <span
                    class="rounded-lg border-2 border-slate-900 px-2 py-0.5 font-mono text-xs font-black"
                    [class]="
                      (phaseCountdownSec() ?? 15) <= 5
                        ? 'bg-rose-400 text-slate-950 animate-pulse'
                        : 'bg-white text-slate-900'
                    "
                  >
                    {{ phaseCountdownSec() ?? 0 }}s
                  </span>
                </div>
                <h3 class="text-xl font-black text-slate-900 bg-white/85 rounded-lg py-1 px-2">
                  {{ tile.name }}
                </h3>
              </div>

              <div class="p-4 text-sm font-bold text-slate-800 space-y-2">
                <div class="flex justify-between">
                  <span class="text-slate-500">Giá mua:</span>
                  <span class="font-mono text-base font-black text-emerald-700">{{ money(tile.price ?? 0) }}</span>
                </div>
                @if (tile.type === 'street' && tile.rents) {
                  <div class="flex justify-between">
                    <span class="text-slate-500">Thuê đất trống / Khách sạn:</span>
                    <span class="font-mono">{{ money(tile.rents[0]) }} / {{ money(tile.rents[5]) }}</span>
                  </div>
                  <div class="flex justify-between">
                    <span class="text-slate-500">Giá xây nhà:</span>
                    <span class="font-mono">{{ money(tile.buildCost ?? 0) }}</span>
                  </div>
                } @else if (tile.type === 'transport') {
                  <p class="text-xs text-slate-600">Tiền thuê theo số bến/ga sở hữu: 25k / 50k / 100k / 200k.</p>
                } @else {
                  <p class="text-xs text-slate-600">Tiền thuê: 4k x xúc xắc (1 siêu thị) hoặc 10k x xúc xắc (2 siêu thị).</p>
                }

                <div class="grid grid-cols-2 gap-2.5 pt-3">
                  <button
                    type="button"
                    (click)="skipBuy()"
                    [disabled]="busyAction()"
                    class="mono-candy-btn bg-slate-200 text-sm text-slate-900"
                  >
                    {{ i18n.dict.app.skip }}
                  </button>
                  <button
                    type="button"
                    (click)="buyProperty()"
                    [disabled]="busyAction() || (myPlayer()?.cash ?? 0) < (tile.price ?? 0)"
                    class="mono-candy-btn bg-emerald-400 text-sm text-slate-950"
                  >
                    {{ i18n.dict.monopoly.buyModal.buyAction }} {{ money(tile.price ?? 0) }}
                  </button>
                </div>
                <div class="mt-2 flex items-center justify-between rounded-xl border-2 border-slate-900 bg-amber-100 px-3 py-1.5 text-xs font-black text-slate-900 shadow-[0_2px_0_#0F172A]">
                  <span>{{ i18n.dict.monopoly.buyModal.currentCash }}</span>
                  <span
                    class="rounded-lg border border-slate-900 px-2 py-0.5 font-mono text-sm font-black"
                    [class]="
                      (myPlayer()?.cash ?? 0) < (tile.price ?? 0)
                        ? 'bg-rose-500 text-white'
                        : 'bg-emerald-300 text-slate-950'
                    "
                  >
                    {{ money(myPlayer()?.cash ?? 0) }}
                  </span>
                </div>

                @if ((myPlayer()?.cash ?? 0) < (tile.price ?? 0) && buyAssetRows().length > 0) {
                  <div class="mt-2 border-t-2 border-slate-200 pt-2.5">
                    <div class="mb-1.5 flex items-center justify-between text-[11px] font-black text-slate-700">
                      <span>Thế chấp / Bán nhà để đủ {{ money(tile.price ?? 0) }}</span>
                      <span class="font-mono text-rose-600">
                        Thiếu {{ money((tile.price ?? 0) - (myPlayer()?.cash ?? 0)) }}
                      </span>
                    </div>
                    <div class="max-h-36 overflow-y-auto space-y-1.5 pr-0.5">
                      @for (row of buyAssetRows(); track row.tileId) {
                        <div
                          class="flex items-center justify-between gap-2 rounded-xl border-2 bg-[#FFFDF7] px-2.5 py-1.5 text-xs font-bold transition-all"
                          [class.border-slate-900]="!row.isSuggested"
                          [class.border-emerald-500]="row.isSuggested"
                          [class.animate-mono-suggest-pulse]="row.isSuggested"
                        >
                          <div class="min-w-0">
                            <div class="flex items-center gap-1.5 min-w-0">
                              <span class="shrink-0 rounded-md border border-slate-900 bg-emerald-200 px-1.5 py-0.5 font-mono text-[10px] font-black text-emerald-950">
                                +{{ money(row.payout) }}
                              </span>
                              <span class="truncate font-black text-slate-900 text-[11px]">{{ row.name }}</span>
                              @if (row.isSuggested) {
                                <span class="shrink-0 rounded bg-emerald-500 px-1 py-0.5 text-[9px] font-black uppercase text-white">
                                  Gợi ý
                                </span>
                              }
                            </div>
                          </div>
                          <div class="flex gap-1 shrink-0">
                            @if (row.canSellHouse) {
                              <button
                                type="button"
                                (click)="sellHouse(row.tileId)"
                                class="mono-candy-btn mono-candy-btn-sm bg-amber-300 px-2 py-0.5 text-[10px] text-slate-950"
                              >
                                Bán nhà
                              </button>
                            }
                            @if (row.canMortgage) {
                              <button
                                type="button"
                                (click)="mortgage(row.tileId)"
                                class="mono-candy-btn mono-candy-btn-sm bg-sky-300 px-2 py-0.5 text-[10px] text-slate-950"
                              >
                                Thế chấp
                              </button>
                            }
                          </div>
                        </div>
                      }
                    </div>
                  </div>
                }
              </div>
            </div>
          </div>
        }

        <!-- MODAL 1B: BUILD HOUSE DECISION -->
        @if (showBuildModal() && pendingBuildTile(); as bTile) {
          <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs">
            <div class="mono-card animate-pop-in w-[92vw] max-w-md overflow-hidden bg-white">
              <div
                class="flex items-center justify-between border-b-2 border-slate-900 px-4 py-3 text-slate-900"
                [style.background-color]="tileHeaderColor(bTile.id)"
              >
                <div>
                  <span class="rounded bg-white/90 px-1.5 py-0.5 text-[10px] font-black text-slate-900 uppercase">
                    {{ i18n.dict.monopoly.buildModal.badge }}
                  </span>
                  <h3 class="mt-1 rounded-lg bg-white/85 px-2 py-0.5 text-lg font-black text-slate-900">{{ bTile.name }}</h3>
                </div>
                <span class="rounded-xl border-2 border-slate-900 bg-white px-2.5 py-1 font-mono text-sm font-black text-slate-950">
                  {{ phaseCountdownSec() ?? 0 }}s
                </span>
              </div>

              <div class="p-4 space-y-2.5 text-sm font-bold text-slate-700">
                @let curProp = r.game_state.properties[bTile.id];
                <div class="flex items-center justify-between rounded-xl border-2 border-slate-900 bg-amber-100 px-3 py-1.5 text-xs font-black text-slate-900 shadow-[0_2px_0_#0F172A]">
                  <span>Tiền mặt hiện có:</span>
                  <span
                    class="rounded-lg border border-slate-900 px-2 py-0.5 font-mono text-sm font-black"
                    [class]="
                      (myPlayer()?.cash ?? 0) < (bTile.buildCost ?? 0)
                        ? 'bg-rose-500 text-white'
                        : 'bg-emerald-300 text-slate-950'
                    "
                  >
                    {{ money(myPlayer()?.cash ?? 0) }}
                  </span>
                </div>
                <div class="flex justify-between">
                  <span>{{ i18n.dict.monopoly.buildModal.currentLevel }}</span>
                  <span class="font-black text-slate-950">{{ propertyStatusText(bTile.id) }}</span>
                </div>
                <div class="flex justify-between">
                  <span>{{ i18n.dict.monopoly.buildModal.buildCost }}</span>
                  <span class="font-mono text-base font-black text-emerald-700">
                    {{ money(bTile.buildCost ?? 0) }}
                  </span>
                </div>
                @if (bTile.rents && curProp) {
                  <div class="flex justify-between">
                    <span>{{ i18n.dict.monopoly.buildModal.nextRent }}</span>
                    <span class="font-mono text-slate-950">
                      {{ money(bTile.rents[Math.min(curProp.houses + 1, bTile.rents.length - 1)]) }}
                    </span>
                  </div>
                }

                <div class="grid grid-cols-2 gap-2.5 pt-3">
                  <button
                    type="button"
                    (click)="skipPendingBuildAction()"
                    [disabled]="busyAction()"
                    class="mono-candy-btn bg-slate-200 text-sm text-slate-900"
                  >
                    {{ i18n.dict.app.skip }}
                  </button>
                  <button
                    type="button"
                    (click)="buildOnPendingTile()"
                    [disabled]="busyAction() || (myPlayer()?.cash ?? 0) < (bTile.buildCost ?? 0)"
                    class="mono-candy-btn bg-amber-300 text-sm text-slate-950"
                  >
                    {{ (curProp?.houses ?? 0) >= 4 ? i18n.dict.monopoly.buildModal.buildHotel : i18n.dict.monopoly.buildModal.buildAction }} {{ money(bTile.buildCost ?? 0) }}
                  </button>
                </div>
                <div class="pt-2 text-center text-xs font-extrabold text-slate-600">
                  {{ i18n.dict.monopoly.buildModal.currentCash }}
                  <span
                    class="font-mono font-black"
                    [class.text-rose-600]="(myPlayer()?.cash ?? 0) < (bTile.buildCost ?? 0)"
                    [class.text-emerald-700]="(myPlayer()?.cash ?? 0) >= (bTile.buildCost ?? 0)"
                  >
                    {{ money(myPlayer()?.cash ?? 0) }}
                  </span>
                </div>
              </div>
            </div>
          </div>
        }

        <!-- MODAL 2: SMOOTH 2-SIDED 3D FLIP CHANCE / COMMUNITY CHEST CARD -->
        @if (showCardModal() && r.game_state.activeCard; as card) {
          <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-xs">
            <div class="mono-flip-scene w-[90vw] max-w-sm">
              <div class="mono-flip-card min-h-[220px]" [class.is-flipped]="cardFaceRevealed()">
                <!-- Front Face (Card Back before flip) -->
                <div
                  class="mono-flip-face mono-card absolute inset-0 flex flex-col items-center justify-center p-6 text-center"
                  [class]="card.deck === 'chance' ? 'bg-orange-400' : 'bg-sky-400'"
                >
                  <div class="rounded-2xl border-[3px] border-slate-900 bg-white/90 px-5 py-4 shadow-md">
                    <div class="text-xs font-black uppercase tracking-widest text-slate-600 mb-1">
                      {{ playerNameById(card.drawnByPlayerId) }} vừa rút
                    </div>
                    <div class="text-2xl font-black uppercase text-slate-950">
                      {{ card.deck === 'chance' ? 'Cơ Hội' : 'Khí Vận' }}
                    </div>
                  </div>
                </div>

                <!-- Back Face (Revealed Content after smooth 180deg flip) -->
                <div
                  class="mono-flip-face mono-flip-back mono-card overflow-hidden bg-white text-center"
                >
                  <div
                    class="flex items-center justify-between border-b-2 border-slate-900 px-4 py-2.5 font-black uppercase tracking-wider text-slate-950"
                    [class]="card.deck === 'chance' ? 'bg-orange-400' : 'bg-sky-400'"
                  >
                    <span>{{ card.deck === 'chance' ? 'Thẻ Cơ Hội' : 'Thẻ Khí Vận' }}</span>
                    <span
                      class="rounded-lg border-2 border-slate-900 px-2 py-0.5 font-mono text-xs font-black"
                      [class]="
                        (phaseCountdownSec() ?? 7) <= 3
                          ? 'bg-rose-400 text-slate-950 animate-pulse'
                          : 'bg-white text-slate-900'
                      "
                    >
                      {{ phaseCountdownSec() ?? 0 }}s
                    </span>
                  </div>
                  <div class="p-5">
                    <div class="mb-3 inline-flex items-center gap-1.5 rounded-full border-2 border-slate-900 bg-amber-100 px-3 py-0.5 text-xs font-black text-slate-900">
                      <span
                        class="h-2.5 w-2.5 rounded-full border border-slate-900"
                        [style.background-color]="playerColorHexById(card.drawnByPlayerId)"
                      ></span>
                      <span>{{ playerNameById(card.drawnByPlayerId) }}</span>
                    </div>
                    <p class="text-base sm:text-lg font-black text-slate-900 mb-5 leading-snug">
                      {{ card.text }}
                    </p>
                    @if (card.drawnByPlayerId === myId()) {
                      <button
                        type="button"
                        (click)="confirmCard()"
                        [disabled]="busyAction()"
                        class="mono-candy-btn w-full bg-amber-400 text-slate-950"
                      >
                        Xác nhận
                      </button>
                    } @else {
                      <p class="text-xs font-bold text-slate-500">
                        Đang áp dụng hiệu ứng thẻ cho {{ playerNameById(card.drawnByPlayerId) }}...
                      </p>
                    }
                  </div>
                </div>
              </div>
            </div>
          </div>
        }

        <!-- MODAL 3: DEBT RESCUE -->
        @if (r.game_state.phase === 'debt_resolution' && r.game_state.debt; as debt) {
          @if (debt.debtorId === myId()) {
            @let myCashNow = myPlayer()?.cash ?? 0;
            <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-3 backdrop-blur-xs">
              <div class="mono-card animate-pop-in flex max-h-[85dvh] w-[94vw] max-w-md flex-col overflow-hidden bg-white">
                <div
                  class="border-b-2 border-slate-900 px-4 py-3 text-slate-950 transition-colors"
                  [class.bg-rose-400]="myCashNow < 0"
                  [class.bg-emerald-300]="myCashNow >= 0"
                >
                  <div class="flex items-center justify-between">
                    <span class="text-xs font-black uppercase">
                      {{ myCashNow >= 0 ? i18n.dict.monopoly.debtModal.readyTitle : i18n.dict.monopoly.debtModal.badge }}
                    </span>
                    <span class="rounded-lg border-2 border-slate-900 bg-white px-2 py-0.5 font-mono text-sm font-black">
                      {{ phaseCountdownSec() ?? 0 }}s
                    </span>
                  </div>
                  @if (myCashNow < 0) {
                    <h3 class="text-lg font-black mt-1">
                      {{ i18n.dict.monopoly.debtModal.missing }} {{ money(Math.abs(myCashNow)) }}!
                    </h3>
                  } @else {
                    <h3 class="text-lg font-black mt-1">
                      {{ i18n.dict.monopoly.debtModal.surplusPrefix }} {{ money(myCashNow) }}!
                    </h3>
                  }
                  <div class="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold">
                    <span>
                      {{ i18n.dict.monopoly.debtModal.currentCash }}:
                      <span class="font-mono font-black">{{ myCashNow < 0 ? '-' : '' }}{{ money(Math.abs(myCashNow)) }}</span>
                    </span>
                    <span class="opacity-90">{{ i18n.dict.monopoly.debtModal.hint }}</span>
                  </div>
                </div>

                <div class="flex-1 overflow-y-auto p-3 space-y-2">
                  @for (row of debtAssetRows(); track row.tileId) {
                    <div
                      class="flex items-center justify-between gap-2 rounded-xl border-2 bg-[#FFFDF7] p-2.5 text-xs font-bold transition-all"
                      [class.border-slate-900]="!row.isSuggested"
                      [class.border-emerald-500]="row.isSuggested"
                      [class.animate-mono-suggest-pulse]="row.isSuggested"
                    >
                      <div class="min-w-0">
                        <div class="flex items-center gap-1.5 min-w-0">
                          <span class="shrink-0 rounded-md border border-slate-900 bg-emerald-200 px-1.5 py-0.5 font-mono text-[11px] font-black text-emerald-950">
                            +{{ money(row.payout) }}
                          </span>
                          <span class="truncate font-black text-slate-900">{{ row.name }}</span>
                          @if (row.isSuggested) {
                            <span class="shrink-0 rounded bg-emerald-500 px-1.5 py-0.5 text-[9px] font-black uppercase text-white">
                              Gợi ý
                            </span>
                          }
                        </div>
                        <div class="mt-0.5 text-slate-600">{{ row.statusText }}</div>
                      </div>
                      <div class="flex gap-1.5 shrink-0">
                        @if (row.canSellHouse) {
                          <button
                            type="button"
                            (click)="sellHouse(row.tileId)"
                            class="mono-candy-btn mono-candy-btn-sm bg-amber-300 text-[11px] text-slate-950"
                          >
                            Bán nhà
                          </button>
                        }
                        @if (row.canMortgage) {
                          <button
                            type="button"
                            (click)="mortgage(row.tileId)"
                            class="mono-candy-btn mono-candy-btn-sm bg-sky-300 text-[11px] text-slate-950"
                          >
                            Thế chấp
                          </button>
                        }
                      </div>
                    </div>
                  }
                </div>

                <div class="border-t-2 border-slate-900 p-3">
                  @if (myCashNow >= 0) {
                    <button
                      type="button"
                      (click)="payDebt()"
                      [disabled]="busyAction()"
                      class="mono-candy-btn w-full bg-emerald-400 text-slate-950 text-sm"
                    >
                      {{ i18n.dict.monopoly.debtModal.payNow }}
                    </button>
                  } @else {
                    <button
                      type="button"
                      (click)="confirmBankrupt()"
                      [disabled]="busyAction()"
                      class="mono-candy-btn w-full bg-rose-500 text-white text-sm"
                    >
                      {{ i18n.dict.monopoly.debtModal.declareBankrupt }}
                    </button>
                  }
                </div>
              </div>
            </div>
          }
        }

        <!-- MODAL 4: LIVE BANKRUPTCY AUCTION -->
        @if (r.game_state.phase === 'auction' && r.game_state.auction; as auc) {
          <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-3 backdrop-blur-xs">
            <div class="mono-card animate-pop-in w-[94vw] max-w-md overflow-hidden bg-white">
              <div
                class="flex items-center justify-between gap-2 border-b-2 border-slate-900 px-4 py-3 text-slate-950"
                [style.background-color]="tileHeaderColor(auc.currentTileId)"
              >
                <div class="rounded-lg bg-white/90 px-2.5 py-1 min-w-0">
                  <span class="block text-[10px] font-black uppercase text-slate-600">Đấu giá tài sản phá sản</span>
                  <h3 class="truncate text-lg font-black text-slate-950">{{ tileName(auc.currentTileId) }}</h3>
                </div>
                <span class="shrink-0 rounded-xl border-2 border-slate-900 bg-white px-3 py-1 font-mono text-base font-black text-slate-950">
                  {{ phaseCountdownSec() ?? 0 }}s
                </span>
              </div>

              <div class="p-4 text-center space-y-3">
                <div class="rounded-xl border-2 border-slate-900 bg-[#FFFDF7] p-3">
                  <div class="flex items-center justify-between text-xs font-bold text-slate-600 mb-1">
                    <span>{{ i18n.dict.monopoly.auctionModal.originalPrice }}:</span>
                    <span class="font-mono font-black text-slate-950">{{ money(tilePrice(auc.currentTileId)) }}</span>
                  </div>
                  <div class="text-xs font-bold text-slate-500 uppercase">{{ i18n.dict.monopoly.auctionModal.highestBid }}</div>
                  <div class="font-mono text-2xl font-black text-emerald-700 my-0.5">
                    {{ auc.highestBid > 0 ? money(auc.highestBid) : 'Khởi điểm 10k' }}
                  </div>
                  <div class="mt-1.5 flex items-center justify-center">
                    @if (auc.highestBidderId) {
                      <span
                        class="inline-flex items-center gap-1.5 rounded-xl border-2 border-slate-900 bg-amber-200 px-3 py-1 text-xs sm:text-sm font-black text-slate-950 shadow-[0_0_12px_rgba(250,204,21,0.85),0_2px_0_#0F172A]"
                      >
                        <span
                          class="h-3 w-3 shrink-0 rounded-full border border-slate-900"
                          [style.background-color]="playerColorHexById(auc.highestBidderId)"
                        ></span>
                        <span>{{ playerNameById(auc.highestBidderId) }}</span>
                        <span class="rounded-md bg-emerald-300 border border-slate-900 px-1.5 py-0.5 font-mono text-xs">
                          hô {{ money(auc.highestBid) }}
                        </span>
                      </span>
                    } @else {
                      <span class="text-xs font-extrabold text-slate-600">
                        Chưa có ai trả giá (Hết giờ sẽ thành Vô chủ)
                      </span>
                    }
                  </div>
                </div>

                @if (myPlayer() && !myPlayer()!.bankrupt) {
                  <div class="flex items-center justify-between rounded-xl border-2 border-slate-900 bg-amber-100 px-3 py-1.5 text-xs font-black text-slate-900 shadow-[0_2px_0_#0F172A]">
                    <span>{{ i18n.dict.monopoly.auctionModal.yourCash }}:</span>
                    <span class="rounded-lg border border-slate-900 bg-emerald-300 px-2 py-0.5 font-mono text-sm font-black text-slate-950">
                      {{ money(myPlayer()?.cash ?? 0) }}
                    </span>
                  </div>
                  <div class="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      (click)="bidAuction(10)"
                      [disabled]="!canBid(10) || busyAction()"
                      class="mono-candy-btn bg-emerald-300 text-sm text-slate-950"
                    >
                      +10k
                    </button>
                    <button
                      type="button"
                      (click)="bidAuction(50)"
                      [disabled]="!canBid(50) || busyAction()"
                      class="mono-candy-btn bg-amber-300 text-sm text-slate-950"
                    >
                      +50k
                    </button>
                    <button
                      type="button"
                      (click)="bidAuction(100)"
                      [disabled]="!canBid(100) || busyAction()"
                      class="mono-candy-btn bg-pink-300 text-sm text-slate-950"
                    >
                      +100k
                    </button>
                  </div>
                  <button
                    type="button"
                    (click)="openPropertyManager()"
                    class="mono-candy-btn mono-candy-btn-sm w-full bg-violet-300 text-xs text-slate-950"
                  >
                    {{ i18n.dict.monopoly.auctionModal.manageAssets }} ({{ myOwnedTileIds().length }} ô)
                  </button>
                } @else {
                  <p class="text-xs font-bold text-slate-500">Bạn đang xem trực tiếp phiên đấu giá.</p>
                  @if (myPlayer()?.bankrupt) {
                    <button
                      type="button"
                      (click)="sound.playClick(); showBankruptModal.set(true)"
                      class="mono-candy-btn mono-candy-btn-sm w-full bg-slate-800 text-xs text-white"
                    >
                      Đã phá sản • Về sảnh / Xem tiếp
                    </button>
                  }
                }
              </div>
            </div>
          </div>
        }

        <!-- MODAL 4B: RENT PAID NOTICE (5s auto-close + 1 OK button + highlighted owner name) -->
        @if (activeRentPopup(); as rentPop) {
          <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs">
            <div class="mono-card animate-pop-in w-[92vw] max-w-sm overflow-hidden bg-white text-center">
              <div class="flex items-center justify-between border-b-2 border-slate-900 bg-rose-400 px-4 py-2.5 text-slate-950">
                <span class="text-xs font-black uppercase tracking-wide">Trả tiền thuê đất</span>
                <span class="rounded-lg border-2 border-slate-900 bg-white px-2 py-0.5 font-mono text-xs font-black text-slate-950">
                  {{ rentPopupCountdownSec() }}s
                </span>
              </div>

              <div class="p-4 space-y-3">
                <p class="text-sm font-extrabold text-slate-800 leading-relaxed">
                  Bạn vừa dừng tại
                  <span class="font-black text-slate-950">{{ tileName(rentPop.tileId) }}</span>
                  của
                  <span
                    class="inline-flex items-center gap-1 rounded-xl border-2 border-slate-900 px-2.5 py-0.5 text-sm font-black text-slate-950 shadow-[0_0_12px_rgba(250,204,21,0.85),0_2px_0_#0F172A] align-middle mx-0.5"
                    [style.background-color]="playerLightBgById(rentPop.ownerId)"
                  >
                    <span
                      class="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-900"
                      [style.background-color]="playerColorHexById(rentPop.ownerId)"
                    ></span>
                    <span>{{ playerNameById(rentPop.ownerId) }}</span>
                  </span>
                </p>

                <div class="rounded-xl border-2 border-slate-900 bg-rose-50 py-2.5">
                  <div class="text-[11px] font-extrabold uppercase text-rose-600">Tiền thuê bị trừ</div>
                  <div class="font-mono text-2xl font-black text-rose-600">
                    -{{ money(rentPop.amount) }}
                  </div>
                </div>

                <button
                  type="button"
                  (click)="dismissRentPopup()"
                  class="mono-candy-btn w-full bg-amber-300 text-sm font-black text-slate-950"
                >
                  OK ({{ rentPopupCountdownSec() }}s)
                </button>
              </div>
            </div>
          </div>
        }

        <!-- MODAL 4C: BANKRUPT CHOICE (No timer: Watch match or Return to Lobby) -->
        @if (showBankruptModal() && r.status === 'playing') {
          <div class="fixed inset-0 z-[62] flex items-center justify-center bg-slate-900/65 p-3 backdrop-blur-xs">
            <div class="mono-card animate-pop-in w-[92vw] max-w-sm overflow-hidden bg-white text-center">
              <div class="border-b-2 border-slate-900 bg-slate-800 px-4 py-3 text-white">
                <span class="text-[10px] font-black uppercase tracking-widest text-rose-300">R.I.P</span>
                <h3 class="text-xl font-black mt-0.5">Bạn đã Phá sản!</h3>
              </div>

              <div class="p-4 space-y-3">
                <p class="text-xs sm:text-sm font-bold text-slate-700">
                  Tài sản của bạn đã được đưa ra đấu giá. Trận đấu giữa những người chơi còn lại vẫn tiếp tục bình thường.
                </p>

                <div class="grid grid-cols-1 gap-2.5 pt-1">
                  <button
                    type="button"
                    (click)="showBankruptModal.set(false)"
                    class="mono-candy-btn w-full bg-sky-300 text-sm font-black text-slate-950"
                  >
                    Xem tiếp trận đấu
                  </button>
                  <a
                    routerLink="/monopoly"
                    (click)="sound.playClick()"
                    class="mono-candy-btn w-full bg-amber-300 text-sm font-black text-slate-950"
                  >
                    Về sảnh Cờ Tỉ Phú
                  </a>
                </div>
              </div>
            </div>
          </div>
        }

        <!-- MODAL 5: PROPERTY MANAGER (Build / Sell / Mortgage / Unmortgage) -->
        @if (showPropertyModal()) {
          <div
            class="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs"
            (click)="showPropertyModal.set(false)"
          >
            <div
              class="mono-card animate-pop-in flex max-h-[85dvh] w-[96vw] max-w-2xl flex-col overflow-hidden bg-white"
              (click)="$event.stopPropagation()"
            >
              <div class="flex items-center justify-between border-b-2 border-slate-900 bg-violet-300 px-4 py-3">
                <div>
                  <h3 class="text-lg font-black text-slate-950">Tài sản của bạn</h3>
                  <div class="mt-1 flex flex-wrap items-center gap-1.5 text-xs font-bold text-slate-900">
                    <span
                      class="inline-flex items-center gap-1 rounded-lg border-2 border-slate-900 px-2 py-0.5 font-mono text-xs sm:text-sm font-black shadow-[0_2px_0_#0F172A]"
                      [class]="
                        (myPlayer()?.cash ?? 0) < 0
                          ? 'bg-rose-500 text-white'
                          : 'bg-amber-300 text-slate-950'
                      "
                    >
                      <span class="font-sans text-[10px] uppercase">Tiền mặt:</span>
                      <span>{{ money(myPlayer()?.cash ?? 0) }}</span>
                    </span>
                    <span class="rounded-lg border border-slate-900/40 bg-white/80 px-2 py-0.5 text-[11px] font-black text-slate-800">
                      Tổng: {{ myOwnedTileIds().length }}/28 ô
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  (click)="showPropertyModal.set(false)"
                  class="mono-candy-btn mono-candy-btn-sm bg-white text-xs text-slate-900"
                >
                  Đóng
                </button>
              </div>

              <div class="mono-hide-scrollbar flex-1 overflow-y-auto p-3 sm:p-4">
                @if (myOwnedTileIds().length === 0) {
                  <p class="py-8 text-center text-sm font-bold text-slate-500">
                    Bạn chưa sở hữu ô đất nào.
                  </p>
                } @else {
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    @for (grp of myPropertyGroups(); track grp.key) {
                      <div class="flex flex-col overflow-hidden rounded-xl border-2 border-slate-900 bg-[#FFFDF7]">
                        <!-- Group Header with Color + Progress -->
                        <div
                          class="flex items-center justify-between border-b-2 border-slate-900 px-3 py-1.5"
                          [style.background-color]="grp.bg"
                          [style.color]="grp.text"
                        >
                          <span class="text-xs font-black uppercase tracking-wide">{{ grp.label }}</span>
                          <span class="rounded-md border border-slate-900 bg-white/95 px-1.5 py-0.5 font-mono text-[10px] font-black text-slate-950">
                            {{ grp.ownedCount }}/{{ grp.totalCount }}{{ grp.isMonopoly ? ' • FULL' : '' }}
                          </span>
                        </div>

                        <!-- Vertical Slots for Every Address in This Group -->
                        <div class="flex-1 space-y-1.5 p-2">
                          @for (slot of grp.slots; track slot.tileId) {
                            @if (slot.owned) {
                              <div class="rounded-lg border border-slate-900/35 bg-white p-2">
                                <div class="flex items-center justify-between gap-1.5">
                                  <span class="truncate text-xs font-black text-slate-900">
                                    {{ slot.shortName }}
                                  </span>
                                  <span class="shrink-0 rounded border border-slate-900/40 bg-slate-100 px-1.5 py-0.5 text-[10px] font-black text-slate-800">
                                    {{ propertyStatusText(slot.tileId) }}
                                  </span>
                                </div>

                                <div class="mt-1.5 flex flex-wrap gap-1">
                                  @if (canBuild(slot.tileId)) {
                                    <button
                                      type="button"
                                      (click)="buildHouse(slot.tileId)"
                                      class="mono-candy-btn mono-candy-btn-sm bg-emerald-400 px-2 py-0.5 text-[10px] text-slate-950"
                                    >
                                      +Nhà ({{ money(tileBuildCost(slot.tileId)) }})
                                    </button>
                                  }
                                  @if (canSell(slot.tileId)) {
                                    <button
                                      type="button"
                                      (click)="sellHouse(slot.tileId)"
                                      class="mono-candy-btn mono-candy-btn-sm bg-amber-300 px-2 py-0.5 text-[10px] text-slate-950"
                                    >
                                      -Nhà (+{{ money(Math.round(tileBuildCost(slot.tileId) * 0.5)) }})
                                    </button>
                                  }
                                  @if (canMortgage(slot.tileId)) {
                                    <button
                                      type="button"
                                      (click)="mortgage(slot.tileId)"
                                      class="mono-candy-btn mono-candy-btn-sm px-2 py-0.5 text-[10px]"
                                      [style.background-color]="grp.bg"
                                      [style.color]="grp.text"
                                    >
                                      Thế chấp (+{{ money(Math.round(tilePrice(slot.tileId) * 0.5)) }})
                                    </button>
                                  }
                                  @if (canUnmortgage(slot.tileId)) {
                                    <button
                                      type="button"
                                      (click)="unmortgage(slot.tileId)"
                                      class="mono-candy-btn mono-candy-btn-sm bg-pink-300 px-2 py-0.5 text-[10px] text-slate-950"
                                    >
                                      Chuộc (-{{ money(Math.round(tilePrice(slot.tileId) * 0.55)) }})
                                    </button>
                                  }
                                </div>
                              </div>
                            } @else {
                              <div class="flex items-center justify-between rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-2 py-1.5 text-[11px] font-bold text-slate-400">
                                <span class="truncate">{{ slot.shortName }}</span>
                                <span class="shrink-0 text-[9px] uppercase">Chưa có</span>
                              </div>
                            }
                          }
                        </div>
                      </div>
                    }
                  </div>
                }
              </div>
            </div>
          </div>
        }

        <!-- MODAL 6: VICTORY & RANKINGS -->
        @if (showVictoryModal() && r.status === 'finished') {
          <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-3 backdrop-blur-xs">
            <div class="mono-card animate-pop-in w-[94vw] max-w-md overflow-hidden bg-white text-center">
              <div class="border-b-2 border-slate-900 bg-amber-300 px-5 py-4">
                <span class="inline-block rounded-lg border-2 border-slate-900 bg-white px-2.5 py-0.5 text-[10px] font-black uppercase text-slate-900 mb-1">
                  {{ r.game_state.finishReason === 'time_up' ? 'Hết 60 phút thi đấu' : 'Chiến thắng tuyệt đối' }}
                </span>
                <h2 class="text-2xl font-black text-slate-950">
                  Tỉ Phú Quy Nhơn: {{ playerNameById(r.game_state.winnerId) }}
                </h2>
              </div>

              <div class="p-4 space-y-2 text-left">
                @for (p of rankedPlayers(); track p.id; let rank = $index) {
                  <div class="flex items-center justify-between rounded-xl border-2 border-slate-900 bg-[#FFFDF7] px-3 py-2 text-sm font-black">
                    <div class="flex items-center gap-2 min-w-0">
                      <span class="font-mono text-amber-600">#{{ rank + 1 }}</span>
                      <span
                        class="h-3.5 w-3.5 rounded-full border border-slate-900 shrink-0"
                        [style.background-color]="tokenColorDef(p.tokenColor).hex"
                      ></span>
                      <span class="truncate text-slate-900">{{ p.name }}</span>
                    </div>
                    <span class="font-mono text-emerald-700 shrink-0">
                      {{ p.bankrupt ? 'Phá sản' : money(netWorth(p.id)) }}
                    </span>
                  </div>
                }
              </div>

              <div class="grid grid-cols-2 gap-2.5 border-t-2 border-slate-900 p-4">
                @if (isHost()) {
                  <button
                    type="button"
                    (click)="startMatch()"
                    [disabled]="busyAction()"
                    class="mono-candy-btn bg-emerald-400 text-sm text-slate-950"
                  >
                    Chơi lại ván mới
                  </button>
                } @else {
                  <button
                    type="button"
                    (click)="showVictoryModal.set(false)"
                    class="mono-candy-btn bg-white text-sm text-slate-900"
                  >
                    Xem bàn cờ
                  </button>
                }
                <a routerLink="/" class="mono-candy-btn bg-amber-300 text-sm text-slate-950">
                  Về PlayBox
                </a>
              </div>
            </div>
          </div>
        }
        <!-- MODAL 7: SELF BANKRUPTCY CONFIRMATION -->
        @if (showSelfBankruptConfirm()) {
          <div
            class="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/65 p-3 backdrop-blur-xs"
            (click)="showSelfBankruptConfirm.set(false)"
          >
            <div
              class="mono-card animate-pop-in w-[92vw] max-w-sm overflow-hidden bg-white"
              (click)="$event.stopPropagation()"
            >
              <div class="border-b-2 border-slate-900 bg-rose-400 px-4 py-3 text-slate-950">
                <h3 class="text-lg font-black">{{ i18n.dict.monopoly.selfBankruptConfirm.title }}</h3>
              </div>
              <div class="p-4 space-y-4">
                <p class="text-sm font-bold text-slate-700">
                  {{ i18n.dict.monopoly.selfBankruptConfirm.desc }}
                </p>
                <div class="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    (click)="showSelfBankruptConfirm.set(false)"
                    class="mono-candy-btn bg-slate-200 text-sm text-slate-900"
                  >
                    {{ i18n.dict.monopoly.selfBankruptConfirm.cancel }}
                  </button>
                  <button
                    type="button"
                    (click)="declareSelfBankruptcy()"
                    [disabled]="busyAction()"
                    class="mono-candy-btn bg-rose-500 text-sm text-white"
                  >
                    {{ i18n.dict.monopoly.selfBankruptConfirm.confirm }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        }
        <!-- MODAL 8: SINGLE TILE MORTGAGE CONFIRMATION -->
        @if (mortgageConfirmTileId(); as mTileId) {
          @let mTile = tileById(mTileId);
          <div
            class="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/65 p-3 backdrop-blur-xs"
            (click)="mortgageConfirmTileId.set(null)"
          >
            <div
              class="mono-card animate-pop-in w-[92vw] max-w-sm overflow-hidden bg-white"
              (click)="$event.stopPropagation()"
            >
              <div
                class="flex items-center justify-between border-b-2 border-slate-900 px-4 py-3 text-slate-950"
                [style.background-color]="tileHeaderColor(mTileId)"
              >
                <div class="rounded-lg bg-white/90 px-2.5 py-1">
                  <div class="text-[10px] font-black uppercase text-slate-600">Xác nhận thế chấp</div>
                  <h3 class="text-base font-black text-slate-950">{{ mTile.name }}</h3>
                </div>
                <button
                  type="button"
                  (click)="mortgageConfirmTileId.set(null)"
                  class="mono-candy-btn mono-candy-btn-sm bg-white text-xs text-slate-900"
                >
                  Đóng
                </button>
              </div>
              <div class="p-4 space-y-3">
                <div class="rounded-xl border-2 border-slate-900 bg-[#FFFDF7] p-3 flex items-center justify-between text-xs font-bold">
                  <div class="min-w-0">
                    <div class="truncate text-sm font-black text-slate-900">{{ mTile.name }}</div>
                    <div class="text-slate-600 mt-0.5">{{ propertyStatusText(mTileId) }}</div>
                  </div>
                  <span class="shrink-0 rounded-lg border border-slate-900 bg-emerald-200 px-2 py-1 font-mono text-xs font-black text-emerald-950">
                    +{{ money(Math.floor(tilePrice(mTileId) * 0.5)) }}
                  </span>
                </div>
                <p class="text-xs font-bold text-slate-600">
                  Bạn có chắc muốn thế chấp ô này không? Tài sản thế chấp sẽ trở về trạng thái <strong>Vô chủ</strong>.
                </p>
                <div class="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    (click)="mortgageConfirmTileId.set(null)"
                    class="mono-candy-btn bg-slate-200 text-sm text-slate-900"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    (click)="confirmSingleMortgage()"
                    class="mono-candy-btn bg-violet-300 text-sm text-slate-950"
                  >
                    Thế chấp (+{{ money(Math.floor(tilePrice(mTileId) * 0.5)) }})
                  </button>
                </div>
              </div>
            </div>
          </div>
        }
      }

      @if (roomExt?.overlayComponent; as extOverlay) {
        <ng-container
          [ngComponentOutlet]="extOverlay"
          [ngComponentOutletInputs]="extOverlayInputs()"
        />
      }

      <app-monopoly-guide-modal [open]="showGuide()" (closed)="showGuide.set(false)" />
    </div>
  `,
})
export class MonopolyRoomComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly monopolyService = inject(MonopolyService);
  private readonly identity = inject(IdentityService);
  private readonly toast = inject(ToastService);
  readonly roomExt = inject(MONOPOLY_ROOM_EXTENSION, { optional: true });
  readonly sound = inject(SoundService);
  readonly voice = inject(VoiceChatService);
  readonly i18n = inject(I18nService);

  readonly Math = Math;
  readonly jailFine = JAIL_FINE;
  readonly tokenColors = TOKEN_COLORS;
  readonly quickReactions = QUICK_REACTIONS;

  readonly roomCode = signal<string>('');
  readonly loading = signal<boolean>(true);
  readonly loadError = signal<string>('');
  readonly room = signal<MonopolyRoom | null>(null);
  readonly presences = signal<MonopolyPresence[]>([]);
  readonly busyAction = signal<boolean>(false);

  // Modals & UI modes
  readonly showGuide = signal<boolean>(false);
  readonly showPropertyModal = signal<boolean>(false);
  readonly showVictoryModal = signal<boolean>(false);
  readonly showBankruptModal = signal<boolean>(false);
  readonly showSelfBankruptConfirm = signal<boolean>(false);
  readonly mortgageConfirmTileId = signal<number | null>(null);
  private bankruptPromptShown = false;
  readonly activeRentPopup = signal<{ tileId: number; ownerId: string; amount: number; expiresAt: number } | null>(null);
  private pendingRentNotice: { seq: number; payerId: string; ownerId: string; tileId: number; amount: number } | null = null;
  private lastRentNoticeSeq = 0;
  private lastJailAnimSeq = 0;
  private rentPopupTimer: ReturnType<typeof setTimeout> | null = null;
  readonly uiGameState = signal<MonopolyGameState | null>(null);
  readonly boardMoneyAnims = signal<BoardMoneyAnim[]>([]);
  readonly boardJailAnim = signal<BoardJailAnim | null>(null);
  readonly boardFlyAnim = signal<BoardFlyAnim | null>(null);
  readonly boardKickAnim = signal<BoardKickAnim | null>(null);
  readonly boardPinballAnim = signal<BoardPinballAnim | null>(null);
  readonly boardTransformAnim = signal<{ id: number; playerId: string; tileId: number } | null>(null);
  readonly boardPrisonPunishAnim = signal<BoardPrisonPunishAnim | null>(null);
  readonly holdingSelfAdminCard = signal<boolean>(false);
  readonly adminHoldProgress = signal<number>(0);
  readonly sheddingAdminCardPlayerId = signal<string | null>(null);
  private lastLuxuryTransformSeq = 0;
  private lastPrisonPunishSeq = 0;
  private prisonPunishRafId: number | null = null;
  private adminHoldRafId: number | null = null;
  private adminHoldStartTs = 0;
  private suppressNextSelfClickUntil = 0;
  private selfAdminExitTapCount = 0;
  private selfAdminExitTapTimer: ReturnType<typeof setTimeout> | null = null;
  readonly jailRollPromptDismissed = signal<boolean>(false);
  private lastFlyAnimSeq = 0;
  private flyAnimRafId: number | null = null;
  private kickAnimRafId: number | null = null;
  private pinballAnimRafId: number | null = null;
  private flyDodgeNextSide: -1 | 1 = -1;
  private lastEarlyCardAnimAt = 0;
  private earlyCardSkipKeys = new Set<string>();
  private boardAnimNextId = 1;
  private pendingEffectsState: MonopolyGameState | null = null;
  readonly showConfetti = signal<boolean>(false);
  readonly cardFaceRevealed = signal<boolean>(false);
  readonly inspectedTileId = signal<number | null>(null);
  readonly landscapeMode = signal<boolean>(false);

  // Animations & Timers
  readonly displayPositions = signal<Record<string, number>>({});
  readonly isMovingAnim = signal<boolean>(false);
  readonly hoppingPlayerId = signal<string | null>(null);
  readonly displayedDice = signal<[number, number]>([1, 1]);
  readonly isDiceRolling = signal<boolean>(false);
  readonly isRollLocked = signal<boolean>(false);
  readonly diceJustLanded = signal<boolean>(false);
  private readonly diceMaskClearedForVersion = signal<number>(-1);
  readonly moneyPopups = signal<FloatingMoneyPopup[]>([]);
  readonly floatingReactions = signal<BoardChatBubble[]>([]);
  readonly chatHistory = signal<
    { id: number; senderId: string; senderName: string; text: string; timeText: string }[]
  >([]);
  readonly reactionCooldown = signal<boolean>(false);
  readonly customChatText = signal<string>('');
  private readonly clockOffsetMs = signal<number>(0);
  private heartbeatInterval: ReturnType<typeof setInterval> | null = null;

  // Spam-Tap 5s Dice State
  readonly spamTapActive = signal<boolean>(false);
  readonly spamTapCount = signal<number>(0);
  readonly spamTapProgress = signal<number>(100);
  private spamDiceCandidate: [number, number] = [1, 1];
  private spamInactivityTimer: ReturnType<typeof setTimeout> | null = null;
  private spamMaxTimer: ReturnType<typeof setTimeout> | null = null;
  private spamProgressInterval: ReturnType<typeof setInterval> | null = null;
  private diceTumbleInterval: ReturnType<typeof setInterval> | null = null;
  private remoteDiceTumbleInterval: ReturnType<typeof setInterval> | null = null;
  private remoteDiceSafetyTimer: ReturnType<typeof setTimeout> | null = null;
  private spamStartedAt = 0;

  // Clocks
  readonly nowTick = signal<number>(Date.now());

  readonly confettiPieces = Array.from({ length: 28 }, (_, i) => ({
    id: i,
    left: (i * 3.7) % 100,
    delay: (i * 85) % 900,
    color: ['#F97316', '#2563EB', '#EAB308', '#DB2777', '#10B981'][i % 5],
  }));

  private channel: RealtimeChannel | null = null;
  private tickInterval: ReturnType<typeof setInterval> | null = null;
  private waitingPollInterval: ReturnType<typeof setInterval> | null = null;
  private botActionTimer: ReturnType<typeof setTimeout> | null = null;
  private botAuctionCaps = new Map<string, number>();
  private lastAppliedVersion = -1;
  private lastAnimSeq = 0;
  private lastMoneySeq = 0;
  private lastCardDrawnAt = 0;
  private popupNextId = 1;
  private reactionNextId = 1;
  private timeoutHandledVersion = -1;
  private timeoutRetryAt = 0;
  private readonly onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      this.refreshRoomFromDb();
    }
  };

  readonly myId = computed(() => this.identity.player()?.id ?? '');

  readonly isTilePickMode = computed(() => Boolean(this.roomExt?.isPickTileMode?.()));

  // Immediately zoom & flash Admin's pawn as soon as 5-tap tile-pick mode activates!
  readonly effectiveBoardFlyAnim = computed<BoardFlyAnim | null>(() => {
    const active = this.boardFlyAnim();
    if (active) return active;
    if (!this.isTilePickMode()) return null;
    const me = this.myPlayer();
    if (!me || me.bankrupt) return null;
    const pos = this.displayPositions()[me.id] ?? me.position;
    const pt = this.tileCenterPct(pos);
    return {
      id: -1,
      playerId: me.id,
      xPct: pt.x,
      yPct: pt.y,
      angleDeg: 180,
      phase: 'charge',
    };
  });

  readonly canRequestBuyoutOtherTile = computed(() =>
    Boolean(this.roomExt?.canRequestPropertyBuyout?.(this.room()?.game_state ?? null, this.extBridge))
  );

  readonly canRequestCashGiftFromOther = computed(() =>
    Boolean(this.roomExt?.canRequestCashGift?.(this.room()?.game_state ?? null, this.extBridge))
  );

  readonly canToggleOwnPrivilegeMode = computed(() =>
    Boolean(this.roomExt?.canTogglePrivilegeMode?.(this.extBridge))
  );

  readonly luxuryStyledPlayerId = computed<string | null>(() =>
    this.roomExt?.getLuxuryStyledPlayerId?.(this.uiGameState() ?? this.room()?.game_state ?? null) ?? null
  );

  readonly isBoardDiceRolling = computed(
    () =>
      this.isDiceRolling() ||
      Boolean(this.roomExt?.isForceDiceSpinning?.(this.room()?.game_state ?? null))
  );

  readonly diceOverrideIcon = computed(() => {
    const st = this.room()?.game_state ?? null;
    const forceSpin = Boolean(this.roomExt?.isForceDiceSpinning?.(st));
    if (forceSpin) {
      return this.roomExt?.getDiceOverrideIcon?.(st) ?? null;
    }
    if (this.isDiceRolling()) return null;
    if (st && st.version === this.diceMaskClearedForVersion()) return null;
    return this.roomExt?.getDiceOverrideIcon?.(st) ?? null;
  });

  private readonly extBridge: MonopolyRoomBridge = {
    getIdentity: () => this.identity.player(),
    getMyPlayerId: () => this.myId(),
    isMyTurn: () => this.isMyTurn(),
    isBusy: () => this.busyAction(),
    isMovingAnim: () => this.isMovingAnim(),
    getPhaseCountdownSec: () => this.phaseCountdownSec(),
    getGameState: () => this.room()?.game_state ?? null,
    commitState: (nextState, opts) => this.commitGameState(nextState, opts),
    playClick: () => this.sound.playClick(),
    setDisplayedDice: (dice) => this.displayedDice.set(dice),
    triggerDiceLanded: () => {
      this.diceJustLanded.set(true);
      setTimeout(() => this.diceJustLanded.set(false), 320);
    },
    setRollLocked: (locked) => this.isRollLocked.set(locked),
    clearLocalDiceTumble: () => {
      if (this.diceTumbleInterval) {
        clearInterval(this.diceTumbleInterval);
        this.diceTumbleInterval = null;
      }
      this.isDiceRolling.set(false);
    },
    broadcastDiceRolling: (state) => {
      void this.monopolyService.broadcastDiceRolling(this.channel, this.myId(), state);
    },
    clearInspectedTile: () => this.inspectedTileId.set(null),
    markTimeoutHandled: (version) => {
      this.timeoutHandledVersion = version;
    },
    isTimeoutHandled: (version) => this.timeoutHandledVersion === version,
  };

  readonly extOverlayInputs = computed<Record<string, unknown>>(() => {
    this.room();
    this.isMovingAnim();
    this.busyAction();
    this.phaseCountdownSec();
    return this.roomExt?.getOverlayInputs?.(this.extBridge) ?? {};
  });

  readonly myPlayer = computed<MonopolyPlayer | null>(() => {
    const id = this.myId();
    return this.room()?.game_state.players.find((p) => p.id === id) ?? null;
  });

  readonly isHost = computed(() => {
    const r = this.room();
    return Boolean(r && r.host_id === this.myId());
  });

  readonly activePlayer = computed<MonopolyPlayer | null>(() => {
    const st = this.room()?.game_state;
    return st ? getActivePlayer(st) : null;
  });

  readonly isMyTurn = computed(() => {
    const active = this.activePlayer();
    return Boolean(active && active.id === this.myId() && !active.bankrupt);
  });

  readonly spectatorCount = computed(() => {
    const playerIds = new Set((this.room()?.game_state.players ?? []).map((p) => p.id));
    const specs = new Set<string>();
    for (const p of this.presences()) {
      if (!playerIds.has(p.player_id)) specs.add(p.player_id);
    }
    return specs.size;
  });

  readonly showJailOptions = computed(() => {
    const st = this.room()?.game_state;
    const me = this.myPlayer();
    return Boolean(
      st &&
      st.status === 'playing' &&
      st.phase === 'await_roll' &&
      this.isMyTurn() &&
      me?.isJailed &&
      !this.jailRollPromptDismissed() &&
      !this.isDiceRolling() &&
      !this.spamTapActive()
    );
  });

  readonly canTapRollNow = computed(() => {
    const st = this.room()?.game_state;
    if (
      !st ||
      st.status !== 'playing' ||
      !this.isMyTurn() ||
      this.isRollLocked() ||
      this.isMovingAnim() ||
      this.busyAction()
    ) {
      return false;
    }
    if (st.phase === 'utility_card_roll') return true;
    return st.phase === 'await_roll';
  });

  readonly canEndTurnNow = computed(() => {
    const st = this.room()?.game_state;
    return Boolean(
      st &&
      st.status === 'playing' &&
      st.phase === 'turn_end' &&
      this.isMyTurn() &&
      !this.isMovingAnim() &&
      !this.busyAction()
    );
  });

  readonly showBuyModal = computed(() => {
    const st = this.room()?.game_state;
    return Boolean(
      st &&
      st.status === 'playing' &&
      st.phase === 'buy_decision' &&
      st.pendingBuyTileId !== null &&
      this.isMyTurn() &&
      !this.isMovingAnim()
    );
  });

  readonly showBuildModal = computed(() => {
    const st = this.room()?.game_state;
    return Boolean(
      st &&
      st.status === 'playing' &&
      st.phase === 'build_decision' &&
      st.pendingBuyTileId !== null &&
      this.isMyTurn() &&
      !this.isMovingAnim()
    );
  });

  readonly pendingBuildTile = computed(() => {
    const st = this.room()?.game_state;
    const id = st?.phase === 'build_decision' ? st.pendingBuyTileId : null;
    return id !== null && id !== undefined ? getTileById(id) : null;
  });

  private buildAssetRows(st: MonopolyGameState, me: MonopolyPlayer, missingNeeded: number) {
    const rows = this.myOwnedTileIds()
      .map((tileId) => {
        const tile = getTileById(tileId);
        const prop = st.properties[tileId];
        const allowSellHouse = canSellHouse(st, me.id, tileId);
        const allowMortgage = canMortgageProperty(st, me.id, tileId);
        const payout =
          prop && prop.houses > 0
            ? Math.floor((tile.buildCost ?? 0) * 0.5)
            : Math.floor((tile.price ?? 0) * 0.5);
        return {
          tileId,
          name: tile.name,
          statusText: this.propertyStatusText(tileId),
          payout,
          canSellHouse: allowSellHouse,
          canMortgage: allowMortgage,
          isSuggested: false,
        };
      })
      .filter((r) => r.canSellHouse || r.canMortgage);

    rows.sort((a, b) => a.payout - b.payout);
    if (missingNeeded > 0) {
      const match = rows.find((r) => r.payout >= missingNeeded);
      if (match) match.isSuggested = true;
    }
    return rows;
  }

  readonly debtAssetRows = computed(() => {
    const st = this.room()?.game_state;
    const me = this.myPlayer();
    if (!st || !me) return [];
    const missing = me.cash < 0 ? Math.abs(me.cash) : 0;
    return this.buildAssetRows(st, me, missing);
  });

  readonly buyAssetRows = computed(() => {
    const st = this.room()?.game_state;
    const me = this.myPlayer();
    const tile = this.pendingBuyTile();
    if (!st || !me || !tile || st.phase !== 'buy_decision') return [];
    const missing = Math.max(0, (tile.price ?? 0) - me.cash);
    return this.buildAssetRows(st, me, missing);
  });

  readonly showCardModal = computed(() => {
    const st = this.room()?.game_state;
    return Boolean(
      st &&
      st.status === 'playing' &&
      st.phase === 'card_reveal' &&
      st.activeCard &&
      st.activeCard.drawnByPlayerId === this.myId() &&
      !this.isMovingAnim()
    );
  });

  readonly inspectedTile = computed(() => {
    const id = this.inspectedTileId();
    return id !== null ? getTileById(id) : null;
  });

  readonly pendingBuyTile = computed(() => {
    const id = this.room()?.game_state.pendingBuyTileId;
    return id !== null && id !== undefined ? getTileById(id) : null;
  });

  readonly myOwnedTileIds = computed(() => {
    const st = this.room()?.game_state;
    const id = this.myId();
    if (!st || !id) return [];
    return getPlayerOwnedTileIds(st, id);
  });

  readonly myPropertyGroups = computed(() => {
    const st = this.room()?.game_state;
    const id = this.myId();
    if (!st || !id) return [];

    const stripPrefix = (name: string) =>
      name.replace(/^Đường\s+/i, '').trim();

    const definitions: {
      key: string;
      label: string;
      bg: string;
      text: string;
      tileIds: readonly number[];
    }[] = [
        ...Object.entries(STREET_GROUP_COLORS).map(([key, g]) => ({
          key,
          label: `Cụm ${g.label}`,
          bg: g.bg,
          text: g.text,
          tileIds: g.tileIds,
        })),
        {
          key: 'transport',
          label: 'Bến xe / Ga / Cảng',
          bg: '#334155',
          text: '#FFFFFF',
          tileIds: TRANSPORT_TILE_IDS,
        },
        {
          key: 'supermarket',
          label: 'Siêu thị',
          bg: '#0D9488',
          text: '#FFFFFF',
          tileIds: SUPERMARKET_TILE_IDS,
        },
      ];

    return definitions
      .map((def) => {
        const slots = def.tileIds.map((tileId) => ({
          tileId,
          shortName: stripPrefix(getTileById(tileId).name),
          owned: st.properties[tileId]?.ownerId === id,
        }));
        const ownedCount = slots.filter((s) => s.owned).length;
        return {
          key: def.key,
          label: def.label,
          bg: def.bg,
          text: def.text,
          totalCount: slots.length,
          ownedCount,
          isMonopoly: ownedCount === slots.length,
          slots,
        };
      })
      .filter((g) => g.ownedCount > 0);
  });

  readonly matchClockText = computed(() => {
    const endsAt = this.room()?.game_state.matchEndsAt;
    if (!endsAt) return '60:00';
    const syncedNow = this.nowTick() - this.clockOffsetMs();
    const remMs = Math.max(0, endsAt - syncedNow);
    const totalSec = Math.ceil(remMs / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  });

  readonly phaseCountdownSec = computed<number | null>(() => {
    const deadline = this.room()?.game_state.phaseDeadlineAt;
    if (!deadline) return null;
    const syncedNow = this.nowTick() - this.clockOffsetMs();
    return Math.max(0, Math.ceil((deadline - syncedNow) / 1000));
  });

  readonly rentPopupCountdownSec = computed<number>(() => {
    const pop = this.activeRentPopup();
    if (!pop) return 0;
    return Math.max(0, Math.ceil((pop.expiresAt - this.nowTick()) / 1000));
  });

  readonly centerStatusHint = computed(() => {
    const st = this.room()?.game_state;
    if (!st) return '';
    if (st.status === 'finished') return 'Ván đấu đã kết thúc';
    if (this.isDiceRolling()) return 'Đang lắc xúc xắc...';
    const active = this.activePlayer();
    if (!active) return '';
    if (st.phase === 'auction') return 'Đang diễn ra phiên đấu giá';
    if (st.phase === 'debt_resolution') return `${active.name} đang xoay tiền trả nợ`;
    return `Đang chờ lượt của ${active.name}`;
  });

  readonly rankedPlayers = computed(() => {
    const st = this.room()?.game_state;
    if (!st) return [];
    return [...st.players].sort((a, b) => {
      if (a.bankrupt !== b.bankrupt) return a.bankrupt ? 1 : -1;
      return computeNetWorth(st, b.id) - computeNetWorth(st, a.id);
    });
  });

  ngOnInit(): void {
    const rawCode = (this.route.snapshot.paramMap.get('roomCode') ?? '').trim().toUpperCase();
    if (!rawCode) {
      this.router.navigateByUrl('/monopoly');
      return;
    }
    this.roomCode.set(rawCode);

    this.identity.requireIdentity(() => {
      this.initializeRoom(rawCode);
    }, true);
  }

  ngOnDestroy(): void {
    const r = this.room();
    const myId = this.myId();
    if (r && myId) {
      const otherOnlineHumans = new Set(
        this.presences()
          .filter((p) => p.player_id !== myId)
          .map((p) => p.player_id)
      ).size;
      if (otherOnlineHumans === 0) {
        // Mark abandonedAt in DB + 1-minute grace timer so F5/quick return survives, but > 1 min cleans up even on closed tab!
        void this.monopolyService.markRoomAbandoned(r.room_code, r.game_state);
        this.monopolyService.scheduleEmptyRoomDelete(r.room_code, undefined, 60_000);
      }
    }
    this.cleanup();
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
    this.cleanup();

    const res = await this.monopolyService.joinRoom(code, player);
    if (!res.ok || !res.data) {
      this.loading.set(false);
      this.loadError.set(res.error ?? 'Không thể tham gia phòng.');
      return;
    }

    const joined = res.data;
    this.applyIncomingRoom(joined, true);
    this.loading.set(false);

    const isPlayer = joined.game_state.players.some((p) => p.id === player.id);
    void this.voice.joinRoom(`monopoly:${joined.room_code}`, player.id);

    this.channel = this.monopolyService.subscribeToRoom(joined.room_code, player, isPlayer, {
      onRoomChange: (updated) => this.applyIncomingRoom(updated, false),
      onPresenceSync: (list) => {
        this.presences.set(list);
        if (this.room()?.status === 'waiting' && list.length > 1) {
          this.refreshRoomFromDb();
        }
      },
      onReactionBroadcast: (payload) =>
        this.spawnReaction(payload.text, payload.senderName, payload.senderId),
      onDiceRollBroadcast: (payload) => {
        if (
          payload.rollerId === this.myId() ||
          (this.isHost() && payload.rollerId.startsWith('bot_'))
        ) {
          return;
        }
        if (payload.state === 'rolling') {
          this.startRemoteDiceTumble();
        } else {
          this.stopRemoteDiceTumble();
        }
      },
      onSubscribed: () => {
        const latest = this.room();
        if (latest) {
          this.monopolyService.broadcastRoomState(this.channel, latest);
        }
      },
    });

    this.tickInterval = setInterval(() => this.onTick(), 250);
    this.waitingPollInterval = setInterval(() => {
      const r = this.room();
      if (!r) return;
      if (r.status === 'waiting') {
        this.refreshRoomFromDb();
      } else if (
        r.status === 'playing' &&
        !this.busyAction() &&
        !this.isMovingAnim() &&
        !this.isDiceRolling() &&
        !this.spamTapActive()
      ) {
        this.refreshRoomFromDb();
      }
    }, 3500);
    // Keep active waiting rooms alive so 15-minute idle cleanup never deletes a live lobby
    this.heartbeatInterval = setInterval(() => {
      const r = this.room();
      if (r && r.status === 'waiting' && this.isHost()) {
        void this.monopolyService.touchRoomHeartbeat(r.room_code);
      }
    }, 4 * 60 * 1000);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  async rejoinWaitingRoom(): Promise<void> {
    const code = this.roomCode();
    const player = this.identity.player();
    if (!code || !player || this.busyAction()) return;
    this.sound.playClick();
    this.busyAction.set(true);
    try {
      const res = await this.monopolyService.joinRoom(code, player);
      if (res.ok && res.data) {
        this.applyIncomingRoom(res.data, false);
        this.monopolyService.broadcastRoomState(this.channel, res.data);
      } else {
        this.toast.show(res.error ?? 'Không thể tham gia phòng.', 'warning');
      }
    } finally {
      this.busyAction.set(false);
    }
  }

  private cleanup(): void {
    this.voice.leaveRoom();
    this.stopRemoteDiceTumble();
    this.roomExt?.onRoomDestroy?.();
    if (this.flyAnimRafId !== null) {
      cancelAnimationFrame(this.flyAnimRafId);
      this.flyAnimRafId = null;
    }
    if (this.adminHoldRafId !== null) {
      cancelAnimationFrame(this.adminHoldRafId);
      this.adminHoldRafId = null;
    }
    if (this.selfAdminExitTapTimer) {
      clearTimeout(this.selfAdminExitTapTimer);
      this.selfAdminExitTapTimer = null;
    }
    this.selfAdminExitTapCount = 0;
    this.holdingSelfAdminCard.set(false);
    this.adminHoldProgress.set(0);
    if (this.kickAnimRafId !== null) {
      cancelAnimationFrame(this.kickAnimRafId);
      this.kickAnimRafId = null;
    }
    if (this.pinballAnimRafId !== null) {
      cancelAnimationFrame(this.pinballAnimRafId);
      this.pinballAnimRafId = null;
    }
    if (this.prisonPunishRafId !== null) {
      cancelAnimationFrame(this.prisonPunishRafId);
      this.prisonPunishRafId = null;
    }
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.clearSpamTimers();
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
    if (this.waitingPollInterval) {
      clearInterval(this.waitingPollInterval);
      this.waitingPollInterval = null;
    }
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
    if (this.botActionTimer) {
      clearTimeout(this.botActionTimer);
      this.botActionTimer = null;
    }
    if (this.rentPopupTimer) {
      clearTimeout(this.rentPopupTimer);
      this.rentPopupTimer = null;
    }
    if (this.channel) {
      this.monopolyService.removeChannel(this.channel);
      this.channel = null;
    }
  }

  private async refreshRoomFromDb(): Promise<void> {
    const code = this.roomCode();
    if (!code) return;
    const res = await this.monopolyService.getRoom(code);
    if (res.ok && res.data) {
      this.applyIncomingRoom(res.data, false);
    }
  }

  private applyIncomingRoom(updated: MonopolyRoom, isInitial: boolean): void {
    const nextVersion = updated.game_state?.version ?? 0;
    if (!isInitial && nextVersion <= this.lastAppliedVersion) return;

    const prevStatus = this.room()?.status;
    this.lastAppliedVersion = nextVersion;
    this.room.set(updated);

    // Sync local clock offset against the writer's updated_at to eliminate cross-device clock skew!
    if (!isInitial && updated.updated_at) {
      const writerTs = Date.parse(updated.updated_at);
      if (!Number.isNaN(writerTs)) {
        this.clockOffsetMs.set(Date.now() - writerTs);
      }
    }

    // Fresh match start from waiting room -> clear any stale roll/move/timeout locks!
    if (prevStatus === 'waiting' && updated.status === 'playing') {
      this.stopRemoteDiceTumble();
      this.isRollLocked.set(false);
      this.isDiceRolling.set(false);
      this.isMovingAnim.set(false);
      this.spamTapActive.set(false);
      this.spamTapCount.set(0);
      this.timeoutHandledVersion = -1;
    }

    const st = updated.game_state;
    const isNewMove = Boolean(st.lastMoveAnim && st.lastMoveAnim.seq > this.lastAnimSeq);
    const isNewFly = Boolean(st.lastFlyAnim && st.lastFlyAnim.seq > this.lastFlyAnimSeq);
    this.roomExt?.onStateUpdated?.(st, this.extBridge);

    // Detect Luxury Admin transformation ("lột xác") for EVERYONE in the room!
    const transformSeq = this.roomExt?.getLuxuryTransformSeq?.(st) ?? 0;
    if (isInitial) {
      this.lastLuxuryTransformSeq = transformSeq;
    } else if (transformSeq > this.lastLuxuryTransformSeq) {
      this.lastLuxuryTransformSeq = transformSeq;
      const luxId = this.roomExt?.getLuxuryStyledPlayerId?.(st) ?? null;
      if (luxId) {
        this.triggerGlobalAdminTransformEffects(luxId, st);
      }
    }
    const forceSpinning = Boolean(this.roomExt?.isForceDiceSpinning?.(st));

    if ((isNewMove || st.phase !== 'await_roll') && !forceSpinning) {
      this.stopRemoteDiceTumble();
      if (!isInitial && isNewMove) {
        this.diceJustLanded.set(true);
        setTimeout(() => this.diceJustLanded.set(false), 300);
      }
    }
    if (!this.isBoardDiceRolling() && (!this.isRollLocked() || isNewMove)) {
      this.displayedDice.set(st.lastDice);
    }
    if (st.phase === 'await_roll') {
      this.jailRollPromptDismissed.set(false);
    }

    // Sync positions (animate fly or hop-by-hop if a new move occurred)
    if (isNewFly && st.lastFlyAnim) {
      this.lastFlyAnimSeq = st.lastFlyAnim.seq;
      if (!isInitial) {
        this.pendingEffectsState = st;
        this.runPawnFlyAnimation(st.lastFlyAnim, st);
      } else {
        this.syncAllPositionsImmediate(st);
        this.uiGameState.set(st);
        this.flushPostMoveEffects(st, isInitial);
      }
    } else if (st.lastMoveAnim && st.lastMoveAnim.seq > this.lastAnimSeq) {
      this.lastAnimSeq = st.lastMoveAnim.seq;
      if (!isInitial && st.lastMoveAnim.path.length > 0) {
        // Defer money/history/jail effects until pawn finishes hopping onto destination tile!
        this.pendingEffectsState = st;
        this.runPawnHopAnimation(st.lastMoveAnim.playerId, st.lastMoveAnim.path, st);
      } else {
        this.syncAllPositionsImmediate(st);
        this.uiGameState.set(st);
        this.flushPostMoveEffects(st, isInitial);
      }
    } else {
      this.syncAllPositionsImmediate(st);
      if (!this.isMovingAnim()) {
        this.uiGameState.set(st);
        this.flushPostMoveEffects(st, isInitial);
      } else {
        this.pendingEffectsState = st;
      }
    }

    // Trigger smooth 2-sided 3D card flip when a new card is drawn
    if (st.phase === 'card_reveal' && st.activeCard && st.activeCard.drawnAt !== this.lastCardDrawnAt) {
      this.lastCardDrawnAt = st.activeCard.drawnAt;
      this.cardFaceRevealed.set(false);
      this.sound.playClick();
      const flipDelay = this.isMovingAnim() ? (st.lastMoveAnim?.path.length ?? 0) * 255 + 220 : 180;
      setTimeout(() => this.cardFaceRevealed.set(true), flipDelay);
    }

    // Trigger confetti on Monopoly or Victory
    if (!isInitial && st.lastMessage.includes('ĐỘC QUYỀN')) {
      this.triggerConfetti();
    }
    if (prevStatus !== 'finished' && updated.status === 'finished') {
      this.showBankruptModal.set(false);
      this.showVictoryModal.set(true);
      this.triggerConfetti();
      this.sound.playGameOver(st.winnerId === this.myId());
    }

    // Show timeless Bankrupt Choice Modal once when local player goes bankrupt mid-match
    const meNow = st.players.find((p) => p.id === this.myId());
    if (!isInitial && updated.status === 'playing' && meNow?.bankrupt && !this.bankruptPromptShown) {
      this.bankruptPromptShown = true;
      this.showBankruptModal.set(true);
    }

    // Host automatically drives fast Bot turns & random Bot auction bids
    this.scheduleBotActionIfNeeded();
  }

  private flushPostMoveEffects(st: MonopolyGameState, isInitial: boolean): void {
    // 1. Trigger floating money popups on player cards + on-board money animations
    const newDeltas: { playerId: string; delta: number; theme?: 'default' | 'love' }[] = [];
    for (const ev of st.recentMoneyDeltas ?? []) {
      if (ev.seq > this.lastMoneySeq) {
        this.lastMoneySeq = ev.seq;
        if (!isInitial) {
          const skipKey = `${ev.playerId}:${ev.delta}`;
          if (this.earlyCardSkipKeys.has(skipKey)) {
            this.earlyCardSkipKeys.delete(skipKey);
            continue;
          }
          this.spawnMoneyPopup(ev.playerId, ev.delta);
          newDeltas.push({ playerId: ev.playerId, delta: ev.delta, theme: ev.theme });
        }
      }
    }

    // 1b. For OTHER players (including Bots) drawing a money card: show money float immediately when history appears!
    if (
      !isInitial &&
      st.phase === 'card_reveal' &&
      st.activeCard &&
      st.activeCard.drawnByPlayerId !== this.myId() &&
      st.activeCard.drawnAt !== this.lastEarlyCardAnimAt
    ) {
      this.lastEarlyCardAnimAt = st.activeCard.drawnAt;
      const drawer = st.players.find((p) => p.id === st.activeCard!.drawnByPlayerId);
      const card = getCardById(st.activeCard.cardId);
      if (drawer && !drawer.bankrupt && card) {
        const previewDeltas: { playerId: string; delta: number }[] = [];
        if (card.effect === 'money' && card.amount) {
          previewDeltas.push({ playerId: drawer.id, delta: card.amount });
        } else if (card.effect === 'repairs') {
          let houses = 0;
          let hotels = 0;
          for (const prop of Object.values(st.properties)) {
            if (prop.ownerId !== drawer.id) continue;
            if (prop.houses === 5) hotels += 1;
            else houses += prop.houses;
          }
          const total = houses * (card.houseCost ?? 25) + hotels * (card.hotelCost ?? 100);
          if (total > 0) previewDeltas.push({ playerId: drawer.id, delta: -total });
        } else if (card.effect === 'pay_each_player') {
          const perPlayer = card.amount ?? 50;
          const others = st.players.filter((p) => !p.bankrupt && p.id !== drawer.id);
          const total = perPlayer * others.length;
          if (total > 0) {
            previewDeltas.push({ playerId: drawer.id, delta: -total });
            for (const other of others) {
              previewDeltas.push({ playerId: other.id, delta: perPlayer });
            }
          }
        } else if (card.effect === 'collect_from_each_player') {
          const perPlayer = card.amount ?? 10;
          const others = st.players.filter((p) => !p.bankrupt && p.id !== drawer.id);
          let collected = 0;
          for (const other of others) {
            const pay = Math.min(other.cash, perPlayer);
            if (pay > 0) {
              previewDeltas.push({ playerId: other.id, delta: -pay });
              collected += pay;
            }
          }
          if (collected > 0) {
            previewDeltas.push({ playerId: drawer.id, delta: collected });
          }
        }

        for (const d of previewDeltas) {
          this.earlyCardSkipKeys.add(`${d.playerId}:${d.delta}`);
          this.spawnMoneyPopup(d.playerId, d.delta);
          newDeltas.push(d);
        }
      }
    }

    let rentNoticeHandled: { payerId: string; ownerId: string; tileId: number; amount: number } | null = null;
    if (st.lastRentNotice && st.lastRentNotice.seq > this.lastRentNoticeSeq) {
      this.lastRentNoticeSeq = st.lastRentNotice.seq;
      if (!isInitial) {
        rentNoticeHandled = st.lastRentNotice;
        if (st.lastRentNotice.payerId === this.myId()) {
          const notice = st.lastRentNotice;
          // Let the flying money animation on the board play visibly first before showing the rent modal
          setTimeout(() => this.openRentPopup(notice), 1150);
        }
      }
    }

    if (!isInitial) {
      const tileDelayCount = new Map<number, number>();
      const nextDelayForTile = (tileId: number): number => {
        const count = tileDelayCount.get(tileId) ?? 0;
        tileDelayCount.set(tileId, count + 1);
        return count * 700;
      };

      if (rentNoticeHandled) {
        // Show any non-rent bonus (e.g. +200k pass GO) staggered cleanly before/after rent fly
        for (const d of newDeltas) {
          if (
            d.playerId === rentNoticeHandled.payerId &&
            d.delta === -rentNoticeHandled.amount
          ) {
            continue;
          }
          if (
            d.playerId === rentNoticeHandled.ownerId &&
            d.delta === rentNoticeHandled.amount
          ) {
            continue;
          }
          const p = st.players.find((x) => x.id === d.playerId);
          if (!p) continue;
          const sign = d.delta > 0 ? '+' : '';
          this.spawnBoardMoneyAnim(
            `${sign}${formatMonopolyMoney(d.delta)}`,
            d.delta > 0,
            p.position,
            null,
            nextDelayForTile(p.position)
          );
        }

        const owner = st.players.find((p) => p.id === rentNoticeHandled!.ownerId);
        this.spawnBoardMoneyAnim(
          formatMonopolyMoney(rentNoticeHandled.amount),
          false,
          rentNoticeHandled.tileId,
          owner ? owner.position : null,
          nextDelayForTile(rentNoticeHandled.tileId)
        );
      } else {
        const negDeltas = newDeltas.filter((d) => d.delta < 0);
        const posDeltas = newDeltas.filter((d) => d.delta > 0);
        const totalNeg = negDeltas.reduce((acc, d) => acc + Math.abs(d.delta), 0);
        const totalPos = posDeltas.reduce((acc, d) => acc + d.delta, 0);

        if (negDeltas.length >= 1 && posDeltas.length === 1 && totalNeg === totalPos) {
          // Multi-payer -> 1 receiver (e.g. Birthday card or Cash Gift): fly money from each payer to receiver!
          const receiver = st.players.find((x) => x.id === posDeltas[0].playerId);
          for (const d of negDeltas) {
            const payer = st.players.find((x) => x.id === d.playerId);
            if (!payer) continue;
            this.spawnBoardMoneyAnim(
              formatMonopolyMoney(Math.abs(d.delta)),
              false,
              payer.position,
              receiver ? receiver.position : null,
              nextDelayForTile(payer.position),
              d.theme ?? posDeltas[0].theme
            );
          }
        } else if (negDeltas.length === 1 && posDeltas.length >= 1 && totalNeg === totalPos) {
          // 1 payer -> multi-receiver (e.g. Chairman card): fly money from payer to each receiver!
          const payer = st.players.find((x) => x.id === negDeltas[0].playerId);
          for (const d of posDeltas) {
            const receiver = st.players.find((x) => x.id === d.playerId);
            if (!payer || !receiver) continue;
            this.spawnBoardMoneyAnim(
              formatMonopolyMoney(d.delta),
              false,
              payer.position,
              receiver.position,
              nextDelayForTile(payer.position),
              d.theme ?? negDeltas[0].theme
            );
          }
        } else {
          for (const d of newDeltas) {
            const p = st.players.find((x) => x.id === d.playerId);
            if (!p) continue;
            const sign = d.delta > 0 ? '+' : '';
            this.spawnBoardMoneyAnim(
              `${sign}${formatMonopolyMoney(d.delta)}`,
              d.delta > 0,
              p.position,
              null,
              nextDelayForTile(p.position)
            );
          }
        }
      }
    }

    // 2. Trigger Jail overlay (pinball bomb crash, dash-kick tornado, or normal jail fly)
    if (st.lastJailAnim && st.lastJailAnim.seq > this.lastJailAnimSeq) {
      this.lastJailAnimSeq = st.lastJailAnim.seq;
      if (!isInitial) {
        const ja = st.lastJailAnim;
        if (ja.mode === 'pinball') {
          this.runPinballBombJailAnimation(ja);
        } else if (ja.kickerId && ja.kickerFromPos !== undefined) {
          this.runDashKickJailAnimation(ja);
        } else {
          this.triggerJailFlyOverlay(ja);
        }
      }
    }

    // 3. Trigger Prison Punishment Beatdown overlay (when Admin flies to Jail & chooses to punish existing prisoners!)
    const pp = this.roomExt?.getPrisonPunishAnim?.(st) ?? null;
    if (pp && pp.seq > this.lastPrisonPunishSeq) {
      this.lastPrisonPunishSeq = pp.seq;
      if (!isInitial) {
        this.runPrisonPunishAnimation(pp);
      }
    }
  }

  private runPrisonPunishAnimation(pp: {
    punisherId: string;
    prisonerIds: string[];
    fineAmount: number;
  }): void {
    if (this.prisonPunishRafId !== null) {
      cancelAnimationFrame(this.prisonPunishRafId);
      this.prisonPunishRafId = null;
    }
    if (pp.prisonerIds.length === 0) return;

    const jailPt = { x: 6.2, y: 93.6 }; // Exact center of barred inner TÙ cell
    const visitPt = { x: 2.2, y: 98.0 }; // Outside THĂM TÙ strip at bottom-left of Tile 10
    const count = pp.prisonerIds.length;
    const centerTargets = pp.prisonerIds.map((_, idx) => {
      const offsetX = count === 1 ? 0 : (idx - (count - 1) / 2) * 11;
      return { x: 50 + offsetX, y: 53 };
    });
    const adminHoverPt = { x: 50, y: 37 };

    const FLING_MS = 420;
    const GLOW_END = FLING_MS + 500; // 0.5s bright glow above prisoners
    const BEAT_END = GLOW_END + 2000; // 2.0s punch/kick/claw/scratch flurry
    const KICK_EACH_MS = 340;
    const KICK_ALL_END = BEAT_END + count * KICK_EACH_MS;
    const RETURN_MS = 260;
    const TOTAL_MS = KICK_ALL_END + RETURN_MS;

    const combatIcons = ['👊', '🦶', '💥', '💢', '⚡', '🐾', '🔥'];
    const hits: { key: number; xPct: number; yPct: number; icon: string; bornAt: number }[] = [];
    let hitKey = 1;
    // Independent staggered schedule per prisoner so EVERY prisoner receives equal, heavy, asynchronous hits!
    const nextHitAt = pp.prisonerIds.map((_, idx) => GLOW_END + idx * 85);
    const kickedSounds = new Set<number>();

    const id = this.boardAnimNextId++;
    const startTime = performance.now();
    this.sound.playMove();

    const tick = (nowTs: number) => {
      const elapsed = nowTs - startTime;
      if (elapsed >= TOTAL_MS) {
        this.prisonPunishRafId = null;
        if (this.boardPrisonPunishAnim()?.id === id) {
          this.boardPrisonPunishAnim.set(null);
        }
        return;
      }

      let punisherX = visitPt.x;
      let punisherY = visitPt.y;
      let punisherGlow = false;

      if (elapsed < FLING_MS) {
        punisherX = visitPt.x;
        punisherY = visitPt.y;
      } else if (elapsed < GLOW_END) {
        const t = Math.min(1, (elapsed - FLING_MS) / 220);
        const ease = 1 - Math.pow(1 - t, 2);
        punisherX = visitPt.x + (adminHoverPt.x - visitPt.x) * ease;
        punisherY = visitPt.y + (adminHoverPt.y - visitPt.y) * ease;
        punisherGlow = true;
      } else if (elapsed < BEAT_END) {
        punisherX = adminHoverPt.x + Math.sin(elapsed * 0.05) * 3.0;
        punisherY = adminHoverPt.y + Math.cos(elapsed * 0.06) * 2.0;
        for (let pi = 0; pi < count; pi++) {
          if (elapsed >= nextHitAt[pi]) {
            // Asynchronous interval (~165-215ms) per prisoner so all prisoners get hammered evenly!
            nextHitAt[pi] = elapsed + 165 + Math.floor(Math.random() * 50);
            const tp = centerTargets[pi];
            hits.push({
              key: hitKey++,
              xPct: tp.x + (Math.random() - 0.5) * 8.5,
              yPct: tp.y + (Math.random() - 0.5) * 7.5,
              icon: combatIcons[(hitKey + pi * 2) % combatIcons.length],
              bornAt: elapsed,
            });
            this.sound.playClick();
          }
        }
      } else if (elapsed < KICK_ALL_END) {
        const kickIdx = Math.min(count - 1, Math.floor((elapsed - BEAT_END) / KICK_EACH_MS));
        const tp = centerTargets[kickIdx];
        punisherX = tp.x;
        punisherY = tp.y - 9;
        if (!kickedSounds.has(kickIdx)) {
          kickedSounds.add(kickIdx);
          hits.push({
            key: hitKey++,
            xPct: tp.x,
            yPct: tp.y,
            icon: '🦶',
            bornAt: elapsed,
          });
          this.sound.playMove();
        }
      } else {
        const t = (elapsed - KICK_ALL_END) / RETURN_MS;
        const ease = 1 - Math.pow(1 - t, 2);
        const lastTp = centerTargets[count - 1];
        punisherX = lastTp.x + (visitPt.x - lastTp.x) * ease;
        punisherY = lastTp.y - 9 + (visitPt.y - (lastTp.y - 9)) * ease;
      }

      const prisoners = pp.prisonerIds.map((pid, idx) => {
        const tp = centerTargets[idx];
        if (elapsed < FLING_MS) {
          const t = elapsed / FLING_MS;
          const ease = 1 - Math.pow(1 - t, 2);
          return {
            playerId: pid,
            xPct: jailPt.x + (tp.x - jailPt.x) * ease,
            yPct: jailPt.y + (tp.y - jailPt.y) * ease,
            scale: 0.55 + 0.65 * ease,
            shaking: false,
          };
        }
        if (elapsed < BEAT_END) {
          return {
            playerId: pid,
            xPct: tp.x,
            yPct: tp.y,
            scale: 1.2,
            shaking: elapsed >= GLOW_END,
          };
        }
        const myKickStart = BEAT_END + idx * KICK_EACH_MS;
        if (elapsed < myKickStart) {
          return { playerId: pid, xPct: tp.x, yPct: tp.y, scale: 1.15, shaking: false };
        }
        const kFrac = Math.min(1, (elapsed - myKickStart) / KICK_EACH_MS);
        const ease = 1 - Math.pow(1 - kFrac, 2);
        return {
          playerId: pid,
          xPct: tp.x + (jailPt.x - tp.x) * ease,
          yPct: tp.y + (jailPt.y - tp.y) * ease,
          scale: 1.15 - 0.72 * ease,
          shaking: false,
        };
      });

      const activeHits = hits
        .filter((h) => elapsed - h.bornAt < 300)
        .map(({ key, xPct, yPct, icon }) => ({ key, xPct, yPct, icon }));

      this.boardPrisonPunishAnim.set({
        id,
        punisherId: pp.punisherId,
        punisherX,
        punisherY,
        punisherGlow,
        prisoners,
        hits: activeHits,
      });

      this.prisonPunishRafId = requestAnimationFrame(tick);
    };

    this.prisonPunishRafId = requestAnimationFrame(tick);
  }

  private pinballPoolTracks: {
    playerId: string;
    points: { x: number; y: number }[];
    segLens: number[];
    totalLen: number;
    spinDir: number;
    startedAt: number;
    durationMs: number;
    bouncesFired: Set<number>;
  }[] = [];
  private pinballPoolBombs: { key: number; xPct: number; yPct: number; bornAt: number }[] = [];
  private pinballPoolSparks: { key: number; xPct: number; yPct: number; bornAt: number }[] = [];
  private pinballKeySeq = 1;

  private clearPinballPool(): void {
    if (this.pinballAnimRafId !== null) {
      cancelAnimationFrame(this.pinballAnimRafId);
      this.pinballAnimRafId = null;
    }
    if (this.prisonPunishRafId !== null) {
      cancelAnimationFrame(this.prisonPunishRafId);
      this.prisonPunishRafId = null;
    }
    this.pinballPoolTracks = [];
    this.pinballPoolBombs = [];
    this.pinballPoolSparks = [];
    this.boardPinballAnim.set(null);
  }

  private launchPinballBurst(victims: { playerId: string; fromPos: number }[]): void {
    if (victims.length === 0) return;

    const nowTs = performance.now();
    const jailPt = { x: 5.8, y: 94.0 }; // Exact center of inner TÙ cell
    const wallSets: { x: number; y: number }[][] = [
      [
        { x: 95, y: 26 },
        { x: 24, y: 5 },
        { x: 95, y: 72 },
      ],
      [
        { x: 5, y: 28 },
        { x: 76, y: 5 },
        { x: 74, y: 95 },
      ],
      [
        { x: 64, y: 5 },
        { x: 95, y: 58 },
        { x: 5, y: 42 },
      ],
    ];

    const bombSeenTiles = new Set<number>();
    victims.forEach((v, idx) => {
      const startPt = this.tileCenterPct(v.fromPos);
      if (!bombSeenTiles.has(v.fromPos)) {
        bombSeenTiles.add(v.fromPos);
        this.pinballPoolBombs.push({
          key: this.pinballKeySeq++,
          xPct: startPt.x,
          yPct: startPt.y,
          bornAt: nowTs,
        });
      }

      const wallIdx = (this.pinballPoolTracks.length + idx) % wallSets.length;
      const baseWalls = wallSets[wallIdx];
      const bouncePts = baseWalls.map((pt, bi) => {
        const d = Math.hypot(pt.x - startPt.x, pt.y - startPt.y);
        if (bi === 0 && d < 18) {
          return { x: 100 - pt.x, y: 100 - pt.y };
        }
        return pt;
      });
      const points = [startPt, ...bouncePts, jailPt];
      const segLens: number[] = [];
      let totalLen = 0;
      for (let i = 0; i < points.length - 1; i++) {
        const len = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
        segLens.push(len);
        totalLen += len;
      }

      this.pinballPoolTracks.push({
        playerId: v.playerId,
        points,
        segLens,
        totalLen: Math.max(1, totalLen),
        spinDir: wallIdx % 2 === 0 ? 1 : -1,
        startedAt: nowTs,
        durationMs: 1150,
        bouncesFired: new Set<number>(),
      });
    });

    this.sound.playMove();

    if (this.pinballAnimRafId !== null) return;

    const animId = this.boardAnimNextId++;
    const tick = (ts: number) => {
      const completedIds: string[] = [];
      const activeTracks: typeof this.pinballPoolTracks = [];
      const renderedVictims: {
        playerId: string;
        xPct: number;
        yPct: number;
        angleDeg: number;
        scale: number;
      }[] = [];

      for (const tr of this.pinballPoolTracks) {
        const elapsed = ts - tr.startedAt;
        if (elapsed >= tr.durationMs) {
          completedIds.push(tr.playerId);
          continue;
        }
        activeTracks.push(tr);

        const progress = elapsed / tr.durationMs;
        const targetDist = progress * tr.totalLen;
        let acc = 0;
        let segIdx = 0;
        for (let i = 0; i < tr.segLens.length; i++) {
          if (acc + tr.segLens[i] >= targetDist || i === tr.segLens.length - 1) {
            segIdx = i;
            break;
          }
          acc += tr.segLens[i];
        }

        if (segIdx > 0 && !tr.bouncesFired.has(segIdx)) {
          tr.bouncesFired.add(segIdx);
          const bp = tr.points[segIdx];
          this.pinballPoolSparks.push({
            key: this.pinballKeySeq++,
            xPct: bp.x,
            yPct: bp.y,
            bornAt: ts,
          });
          this.sound.playClick();
        }

        const segLen = Math.max(0.01, tr.segLens[segIdx]);
        const frac = Math.max(0, Math.min(1, (targetDist - acc) / segLen));
        const p1 = tr.points[segIdx];
        const p2 = tr.points[segIdx + 1];
        const xPct = Math.max(4, Math.min(96, p1.x + (p2.x - p1.x) * frac));
        const yPct = Math.max(4, Math.min(96, p1.y + (p2.y - p1.y) * frac));
        const angleDeg = elapsed * 1.15 * tr.spinDir;
        const scale = segIdx === tr.segLens.length - 1 ? 1.15 - 0.72 * frac : 1.15;

        renderedVictims.push({ playerId: tr.playerId, xPct, yPct, angleDeg, scale });
      }

      this.pinballPoolTracks = activeTracks;
      if (completedIds.length > 0) {
        this.displayPositions.update((prev) => {
          const nextMap = { ...prev };
          for (const pid of completedIds) nextMap[pid] = 10;
          return nextMap;
        });
      }

      this.pinballPoolBombs = this.pinballPoolBombs.filter((b) => ts - b.bornAt < 520);
      this.pinballPoolSparks = this.pinballPoolSparks.filter((s) => ts - s.bornAt < 280);

      if (
        this.pinballPoolTracks.length === 0 &&
        this.pinballPoolBombs.length === 0 &&
        this.pinballPoolSparks.length === 0
      ) {
        this.pinballAnimRafId = null;
        this.boardPinballAnim.set(null);
        return;
      }

      this.boardPinballAnim.set({
        id: animId,
        bombs: this.pinballPoolBombs.map(({ key, xPct, yPct }) => ({ key, xPct, yPct })),
        victims: renderedVictims,
        sparks: this.pinballPoolSparks.map(({ key, xPct, yPct }) => ({ key, xPct, yPct })),
      });

      this.pinballAnimRafId = requestAnimationFrame(tick);
    };

    this.pinballAnimRafId = requestAnimationFrame(tick);
  }

  private runPinballBombJailAnimation(ja: {
    playerId: string;
    fromPos: number;
    extraVictims?: { playerId: string; fromPos: number }[];
  }): void {
    const allVictims = [
      { playerId: ja.playerId, fromPos: ja.fromPos },
      ...(ja.extraVictims ?? []),
    ];
    this.launchPinballBurst(allVictims);
  }

  private triggerJailFlyOverlay(ja: {
    playerId: string;
    fromPos: number;
    mode: 'fly' | 'drop' | 'pinball';
    reason: string;
    extraVictims?: { playerId: string; fromPos: number }[];
  }): void {
    this.displayPositions.update((prev) => {
      const nextMap = { ...prev, [ja.playerId]: 10 };
      for (const ev of ja.extraVictims ?? []) {
        nextMap[ev.playerId] = 10;
      }
      return nextMap;
    });
    const id = this.boardAnimNextId++;
    this.boardJailAnim.set({
      id,
      playerId: ja.playerId,
      fromTileId: ja.fromPos,
      mode: ja.mode === 'drop' ? 'drop' : 'fly',
      reason: ja.reason,
      extraVictims: ja.extraVictims,
    });
    setTimeout(() => {
      if (this.boardJailAnim()?.id === id) {
        this.boardJailAnim.set(null);
      }
    }, 1340);
  }

  private runDashKickJailAnimation(ja: {
    playerId: string;
    fromPos: number;
    mode: 'fly' | 'drop' | 'pinball';
    reason: string;
    kickerId?: string;
    kickerFromPos?: number;
    extraVictims?: { playerId: string; fromPos: number }[];
  }): void {
    if (!ja.kickerId || ja.kickerFromPos === undefined) {
      this.triggerJailFlyOverlay(ja);
      return;
    }
    if (this.kickAnimRafId !== null) {
      cancelAnimationFrame(this.kickAnimRafId);
      this.kickAnimRafId = null;
    }
    if (this.pinballAnimRafId !== null) {
      cancelAnimationFrame(this.pinballAnimRafId);
      this.pinballAnimRafId = null;
    }
    if (this.prisonPunishRafId !== null) {
      cancelAnimationFrame(this.prisonPunishRafId);
      this.prisonPunishRafId = null;
    }

    const kickerId = ja.kickerId;
    const startPt = this.tileCenterPct(ja.kickerFromPos);
    const victimPt = this.tileCenterPct(ja.fromPos);
    const jailPt = this.tileCenterPct(10);

    const allVictims = [
      { playerId: ja.playerId, fromPos: ja.fromPos },
      ...(ja.extraVictims ?? []),
    ];

    // Keep all victims visually at their old tile(s) until the 3rd finisher hit lands!
    this.displayPositions.update((prev) => {
      const nextMap = { ...prev };
      for (const v of allVictims) {
        nextMap[v.playerId] = v.fromPos;
      }
      return nextMap;
    });

    const dx = jailPt.x - victimPt.x;
    const dy = jailPt.y - victimPt.y;
    const dist = Math.hypot(dx, dy);
    const ux = dist > 0.01 ? dx / dist : -1;
    const uy = dist > 0.01 ? dy / dist : 0;

    // Position straight behind victim along the exact line toward Jail
    const behindPt = {
      x: Math.max(3, Math.min(97, victimPt.x - ux * 8.5)),
      y: Math.max(3, Math.min(97, victimPt.y - uy * 8.5)),
    };
    const impactPt = {
      x: Math.max(3, Math.min(97, victimPt.x - ux * 2.2)),
      y: Math.max(3, Math.min(97, victimPt.y - uy * 2.2)),
    };

    // 3 slightly separated hit positions around victim (bigger & not overlapping!)
    const hitSpots = [
      { key: 1, xPct: Math.max(3, Math.min(97, victimPt.x - 3.0)), yPct: Math.max(3, Math.min(97, victimPt.y - 2.5)), final: false },
      { key: 2, xPct: Math.max(3, Math.min(97, victimPt.x + 3.1)), yPct: Math.max(3, Math.min(97, victimPt.y + 2.2)), final: false },
      { key: 3, xPct: Math.max(3, Math.min(97, victimPt.x + 0.3)), yPct: Math.max(3, Math.min(97, victimPt.y - 3.0)), final: true },
    ];

    const zoomedVictimEntries = allVictims.map((v, idx) => {
      const pt = this.tileCenterPct(v.fromPos);
      return {
        playerId: v.playerId,
        xPct: Math.max(3, Math.min(97, pt.x + (idx % 2 === 0 ? 0 : 1.8))),
        yPct: Math.max(3, Math.min(97, pt.y + (idx % 2 === 0 ? 0 : -1.8))),
      };
    });

    const kickAngleDeg = (Math.atan2(uy, ux) * 180) / Math.PI;
    const id = this.boardAnimNextId++;

    const DASH_OUT_MS = 200;
    const HIT1_END = 360; // Hit 1 lands at 360ms
    const HIT2_END = 520; // Hit 2 lands at 520ms
    const HIT3_END = 680; // Hit 3 (FINISHER) lands at 680ms -> victim launches into Jail!
    const WAIT_FOR_JAIL_MS = 1350; // Wait until victim(s) finish flying into Jail!
    const RETURN_START = HIT3_END + WAIT_FOR_JAIL_MS; // 2030ms
    const RETURN_MS = 220;
    const TOTAL_MS = RETURN_START + RETURN_MS; // 2250ms

    let hit1Sound = false;
    let hit2Sound = false;
    let finalImpactFired = false;
    const startTime = performance.now();

    const releaseVictimsToJail = () => {
      this.displayPositions.update((prev) => {
        const nextMap = { ...prev };
        for (const v of allVictims) {
          nextMap[v.playerId] = 10;
        }
        return nextMap;
      });
      this.triggerJailFlyOverlay(ja);
    };

    const tick = (nowTs: number) => {
      const elapsed = nowTs - startTime;

      if (elapsed >= TOTAL_MS) {
        this.kickAnimRafId = null;
        if (this.boardKickAnim()?.id === id) {
          this.boardKickAnim.set(null);
        }
        if (!finalImpactFired) {
          finalImpactFired = true;
          releaseVictimsToJail();
        }
        return;
      }

      const activeImpacts = [];
      if (elapsed >= HIT1_END && elapsed < HIT1_END + 320) activeImpacts.push(hitSpots[0]);
      if (elapsed >= HIT2_END && elapsed < HIT2_END + 320) activeImpacts.push(hitSpots[1]);
      if (elapsed >= HIT3_END && elapsed < HIT3_END + 720) activeImpacts.push(hitSpots[2]);

      if (elapsed < DASH_OUT_MS) {
        const t = elapsed / DASH_OUT_MS;
        const ease = 1 - Math.pow(1 - t, 2);
        const xPct = startPt.x + (behindPt.x - startPt.x) * ease;
        const yPct = startPt.y + (behindPt.y - startPt.y) * ease;
        const angleDeg =
          Math.hypot(behindPt.x - startPt.x, behindPt.y - startPt.y) > 0.1
            ? (Math.atan2(behindPt.y - startPt.y, behindPt.x - startPt.x) * 180) / Math.PI
            : kickAngleDeg;
        this.boardKickAnim.set({
          id,
          kickerId,
          xPct,
          yPct,
          angleDeg,
          enlarged: false,
          spinning: false,
          zoomedVictims: [],
          impacts: activeImpacts,
        });
      } else if (elapsed < HIT3_END) {
        // Rapid continuous tornado spin behind enlarged victim while 3 staggered hits land!
        if (elapsed >= HIT1_END && !hit1Sound) {
          hit1Sound = true;
          this.sound.playClick();
        }
        if (elapsed >= HIT2_END && !hit2Sound) {
          hit2Sound = true;
          this.sound.playClick();
        }
        const t = (elapsed - DASH_OUT_MS) / (HIT3_END - DASH_OUT_MS);
        const xPct = behindPt.x + (impactPt.x - behindPt.x) * Math.min(1, t * 1.35);
        const yPct = behindPt.y + (impactPt.y - behindPt.y) * Math.min(1, t * 1.35);
        this.boardKickAnim.set({
          id,
          kickerId,
          xPct,
          yPct,
          angleDeg: kickAngleDeg,
          enlarged: true,
          spinning: true,
          zoomedVictims: zoomedVictimEntries,
          impacts: activeImpacts,
        });
      } else if (elapsed < RETURN_START) {
        if (!finalImpactFired) {
          finalImpactFired = true;
          this.sound.playMove();
          releaseVictimsToJail();
        }
        // Stop spinning, hold enlarged pose watching victim(s) fly into Jail before returning!
        this.boardKickAnim.set({
          id,
          kickerId,
          xPct: impactPt.x,
          yPct: impactPt.y,
          angleDeg: kickAngleDeg,
          enlarged: true,
          spinning: false,
          zoomedVictims: [],
          impacts: activeImpacts,
        });
      } else {
        const t = (elapsed - RETURN_START) / RETURN_MS;
        const ease = 1 - Math.pow(1 - t, 2);
        const xPct = impactPt.x + (startPt.x - impactPt.x) * ease;
        const yPct = impactPt.y + (startPt.y - impactPt.y) * ease;
        const returnAngle =
          Math.hypot(startPt.x - impactPt.x, startPt.y - impactPt.y) > 0.1
            ? (Math.atan2(startPt.y - impactPt.y, startPt.x - impactPt.x) * 180) / Math.PI
            : kickAngleDeg + 180;
        this.boardKickAnim.set({
          id,
          kickerId,
          xPct,
          yPct,
          angleDeg: returnAngle,
          enlarged: false,
          spinning: false,
          zoomedVictims: [],
          impacts: [],
        });
      }

      this.kickAnimRafId = requestAnimationFrame(tick);
    };

    this.kickAnimRafId = requestAnimationFrame(tick);
  }

  private spawnBoardMoneyAnim(
    text: string,
    positive: boolean,
    fromTileId: number,
    toTileId: number | null,
    delayMs = 0,
    theme?: 'default' | 'love'
  ): void {
    const trigger = () => {
      const id = this.boardAnimNextId++;
      this.boardMoneyAnims.update((list) => [...list, { id, text, positive, fromTileId, toTileId, theme }]);
      setTimeout(() => {
        this.boardMoneyAnims.update((list) => list.filter((x) => x.id !== id));
      }, 2600);
    };
    if (delayMs > 0) {
      setTimeout(trigger, delayMs);
    } else {
      trigger();
    }
  }

  private syncAllPositionsImmediate(st: MonopolyGameState, deferPendingJailVictims = false): void {
    const map: Record<string, number> = {};
    const deferredVictimPos = new Map<string, number>();
    if (deferPendingJailVictims && st.lastJailAnim && st.lastJailAnim.seq > this.lastJailAnimSeq) {
      const ja = st.lastJailAnim;
      deferredVictimPos.set(ja.playerId, ja.fromPos);
      for (const ev of ja.extraVictims ?? []) {
        deferredVictimPos.set(ev.playerId, ev.fromPos);
      }
    }
    for (const p of st.players) {
      map[p.id] = deferredVictimPos.has(p.id) ? deferredVictimPos.get(p.id)! : p.position;
    }
    this.displayPositions.set(map);
  }

  private tileCenterPct(tileId: number): { x: number; y: number } {
    const id = ((tileId % 40) + 40) % 40;
    let row = 6;
    let col = 6;
    if (id === 0) {
      row = 11;
      col = 11;
    } else if (id <= 9) {
      row = 11;
      col = 11 - id;
    } else if (id === 10) {
      row = 11;
      col = 1;
    } else if (id <= 19) {
      row = 11 - (id - 10);
      col = 1;
    } else if (id === 20) {
      row = 1;
      col = 1;
    } else if (id <= 29) {
      row = 1;
      col = 1 + (id - 20);
    } else if (id === 30) {
      row = 1;
      col = 11;
    } else {
      row = 1 + (id - 30);
      col = 11;
    }
    return {
      x: ((col - 0.5) / 11) * 100,
      y: ((row - 0.5) / 11) * 100,
    };
  }

  private runPawnFlyAnimation(
    ev: { playerId: string; fromPos: number; toPos: number; path?: number[]; ramAll?: boolean },
    st: MonopolyGameState
  ): void {
    if (this.flyAnimRafId !== null) {
      cancelAnimationFrame(this.flyAnimRafId);
      this.flyAnimRafId = null;
    }
    if (this.adminHoldRafId !== null) {
      cancelAnimationFrame(this.adminHoldRafId);
      this.adminHoldRafId = null;
    }
    if (this.selfAdminExitTapTimer) {
      clearTimeout(this.selfAdminExitTapTimer);
      this.selfAdminExitTapTimer = null;
    }
    this.selfAdminExitTapCount = 0;
    this.holdingSelfAdminCard.set(false);
    this.adminHoldProgress.set(0);
    if (this.kickAnimRafId !== null) {
      cancelAnimationFrame(this.kickAnimRafId);
      this.kickAnimRafId = null;
    }
    this.clearPinballPool();

    this.isMovingAnim.set(true);
    this.syncAllPositionsImmediate(st, true);
    this.displayPositions.update((prev) => ({ ...prev, [ev.playerId]: ev.fromPos }));

    const waypoints: number[] = [ev.fromPos];
    if (ev.path && ev.path.length > 0) {
      waypoints.push(...ev.path);
    } else {
      const steps = (ev.toPos - ev.fromPos + 40) % 40;
      for (let i = 1; i <= steps; i++) {
        waypoints.push((ev.fromPos + i) % 40);
      }
    }

    const totalSteps = waypoints.length - 1;
    const startPt = this.tileCenterPct(ev.fromPos);
    const id = this.boardAnimNextId++;
    const isTornadoRampage = Boolean(ev.ramAll);
    // Normal rocket fly: Admin already zoomed & flashed during 5-tap tile pick, so launch immediately (0ms)!
    // Full-lap tornado: spin in place accelerating & morphing into a tornado for 2.0s before tearing around the board!
    const CHARGE_MS = isTornadoRampage
      ? 2000
      : ev.playerId === this.myId()
        ? 0
        : 450;
    const V0 = 1.5; // slow start speed (tiles/sec)
    const V_MAX = 16.0; // max speed = 4x normal hop speed (4 tiles/sec -> 16 tiles/sec)
    const ACCEL_SEC = 2.0; // accelerates smoothly over 2.0s from movement start
    const ACCEL = (V_MAX - V0) / ACCEL_SEC;
    const DIST_AT_ACCEL = V0 * ACCEL_SEC + 0.5 * ACCEL * ACCEL_SEC * ACCEL_SEC;

    // Full-lap ramAll mode: fly STRAIGHT (no swerving!) and blast every victim in real time as the rocket hits their tile!
    const dodgePoints: { stepIndex: number; side: -1 | 1 }[] = [];
    const ramTargets: { playerId: string; fromPos: number; stepIndex: number; blasted: boolean }[] = [];

    if (ev.ramAll && st.lastJailAnim && st.lastJailAnim.seq > this.lastJailAnimSeq && st.lastJailAnim.mode === 'pinball') {
      const ja = st.lastJailAnim;
      const list = [{ playerId: ja.playerId, fromPos: ja.fromPos }, ...(ja.extraVictims ?? [])];
      for (const v of list) {
        const stepIdx = (v.fromPos - ev.fromPos + 40) % 40 || 40;
        ramTargets.push({ playerId: v.playerId, fromPos: v.fromPos, stepIndex: stepIdx, blasted: false });
      }
    } else if (!ev.ramAll) {
      // Normal Rocket Fly: weave alternating left / right around intermediate players
      const otherPlayerTiles = new Set(
        st.players
          .filter((p) => !p.bankrupt && p.id !== ev.playerId)
          .map((p) => this.displayPositions()[p.id] ?? p.position)
      );
      for (let i = 1; i < totalSteps; i++) {
        if (otherPlayerTiles.has(waypoints[i])) {
          dodgePoints.push({ stepIndex: i, side: this.flyDodgeNextSide });
          this.flyDodgeNextSide = this.flyDodgeNextSide === -1 ? 1 : -1;
        }
      }
    }

    const samplePoint = (d: number): { x: number; y: number } => {
      const clampedD = Math.max(0, Math.min(totalSteps, d));
      const segIdx = Math.min(totalSteps - 1, Math.floor(clampedD));
      const segFrac = clampedD - segIdx;
      const p1 = this.tileCenterPct(waypoints[segIdx]);
      const p2 = this.tileCenterPct(waypoints[segIdx + 1]);
      let x = p1.x + (p2.x - p1.x) * segFrac;
      let y = p1.y + (p2.y - p1.y) * segFrac;

      if (dodgePoints.length > 0) {
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const len = Math.hypot(dx, dy) || 1;
        // Perpendicular unit vector (left of travel direction in screen coords)
        const nx = dy / len;
        const ny = -dx / len;
        const DODGE_RADIUS = 0.85;
        const DODGE_AMP = 4.4;
        for (const dp of dodgePoints) {
          const delta = clampedD - dp.stepIndex;
          if (Math.abs(delta) < DODGE_RADIUS) {
            const bump = 0.5 * (1 + Math.cos((Math.PI * delta) / DODGE_RADIUS));
            x += dp.side * bump * DODGE_AMP * nx;
            y += dp.side * bump * DODGE_AMP * ny;
          }
        }
      }

      return {
        x: Math.max(3, Math.min(97, x)),
        y: Math.max(3, Math.min(97, y)),
      };
    };

    const startTime = performance.now();
    this.sound.playClick();
    const TORNADO_UNMORPH_MS = 2000;
    let unmorphStartElapsed: number | null = null;
    let unmorphStartAngle = 0;
    let unmorphEndAngle = 0;
    const endPt = this.tileCenterPct(ev.toPos);

    const finishFly = () => {
      this.flyAnimRafId = null;
      if (this.boardFlyAnim()?.id === id) {
        this.boardFlyAnim.set(null);
      }
      // Blast any final ramTargets standing on the destination tile right upon arrival
      if (ramTargets.length > 0) {
        const remaining = ramTargets.filter((rt) => !rt.blasted);
        if (remaining.length > 0) {
          remaining.forEach((rt) => (rt.blasted = true));
          this.launchPinballBurst(remaining.map((rt) => ({ playerId: rt.playerId, fromPos: rt.fromPos })));
        }
        if (st.lastJailAnim) {
          this.lastJailAnimSeq = Math.max(this.lastJailAnimSeq, st.lastJailAnim.seq);
        }
      }
      this.isMovingAnim.set(false);
      const latest = this.room()?.game_state ?? this.pendingEffectsState ?? st;
      this.pendingEffectsState = null;
      this.syncAllPositionsImmediate(latest, true);
      this.uiGameState.set(latest);
      this.flushPostMoveEffects(latest, false);
      this.scheduleBotActionIfNeeded();
    };

    const tick = (nowTs: number) => {
      const elapsed = nowTs - startTime;

      if (elapsed < CHARGE_MS) {
        if (isTornadoRampage) {
          const p = Math.min(1, elapsed / CHARGE_MS);
          // Smoothly accelerating spin in place (0 deg -> ~2400 deg over 2s) while morphing into a tornado!
          const spinDeg = 2400 * p * p;
          this.boardFlyAnim.set({
            id,
            playerId: ev.playerId,
            xPct: startPt.x,
            yPct: startPt.y,
            angleDeg: spinDeg,
            phase: 'tornado_charge',
            morphProgress: p,
          });
        } else {
          this.boardFlyAnim.set({
            id,
            playerId: ev.playerId,
            xPct: startPt.x,
            yPct: startPt.y,
            angleDeg: 180,
            phase: 'charge',
          });
        }
        this.flyAnimRafId = requestAnimationFrame(tick);
        return;
      }

      if (totalSteps <= 0) {
        finishFly();
        return;
      }

      const flySec = (elapsed - CHARGE_MS) / 1000;
      const dist =
        flySec <= ACCEL_SEC
          ? V0 * flySec + 0.5 * ACCEL * flySec * flySec
          : DIST_AT_ACCEL + V_MAX * (flySec - ACCEL_SEC);

      if (dist >= totalSteps) {
        if (isTornadoRampage) {
          // Blast any victims standing on the destination tile right as the tornado arrives!
          if (unmorphStartElapsed === null) {
            unmorphStartElapsed = elapsed;
            unmorphStartAngle = (2400 + flySec * 1440) % 360;
            unmorphEndAngle = Math.ceil((unmorphStartAngle + 1440) / 360) * 360;
            if (ramTargets.length > 0) {
              const remaining = ramTargets.filter((rt) => !rt.blasted);
              if (remaining.length > 0) {
                remaining.forEach((rt) => (rt.blasted = true));
                this.launchPinballBurst(
                  remaining.map((rt) => ({ playerId: rt.playerId, fromPos: rt.fromPos }))
                );
              }
            }
          }

          const unmorphElapsed = elapsed - unmorphStartElapsed;
          if (unmorphElapsed >= TORNADO_UNMORPH_MS) {
            finishFly();
            return;
          }

          const q = Math.min(1, unmorphElapsed / TORNADO_UNMORPH_MS);
          // Smoothly decelerate spin back to exact upright 0° (multiple of 360°) while unmorphing to pawn!
          const eased = 1 - Math.pow(1 - q, 2.4);
          const angleDeg = unmorphStartAngle + (unmorphEndAngle - unmorphStartAngle) * eased;
          this.boardFlyAnim.set({
            id,
            playerId: ev.playerId,
            xPct: endPt.x,
            yPct: endPt.y,
            angleDeg,
            phase: 'tornado_unmorph',
            morphProgress: 1 - q,
          });
          this.flyAnimRafId = requestAnimationFrame(tick);
          return;
        }
        finishFly();
        return;
      }

      // Real-time staggered bomb blasts as the straight-line full-lap rocket rams each player along the board!
      if (ramTargets.length > 0) {
        const hitNow = ramTargets.filter((rt) => !rt.blasted && dist >= rt.stepIndex - 0.15);
        if (hitNow.length > 0) {
          hitNow.forEach((rt) => (rt.blasted = true));
          this.launchPinballBurst(hitNow.map((rt) => ({ playerId: rt.playerId, fromPos: rt.fromPos })));
        }
      }

      const cur = samplePoint(dist);
      const ahead = samplePoint(Math.min(totalSteps, dist + 0.08));
      const angleDeg = isTornadoRampage
        ? (2400 + flySec * 1440) % 360
        : Math.hypot(ahead.x - cur.x, ahead.y - cur.y) > 0.001
          ? (Math.atan2(ahead.y - cur.y, ahead.x - cur.x) * 180) / Math.PI
          : 0;

      this.boardFlyAnim.set({
        id,
        playerId: ev.playerId,
        xPct: cur.x,
        yPct: cur.y,
        angleDeg,
        phase: isTornadoRampage ? 'tornado_move' : 'fly',
        ...(isTornadoRampage ? { morphProgress: 1 } : {}),
      });

      this.flyAnimRafId = requestAnimationFrame(tick);
    };

    this.flyAnimRafId = requestAnimationFrame(tick);
  }

  private runPawnHopAnimation(playerId: string, path: number[], st: MonopolyGameState): void {
    this.isMovingAnim.set(true);
    const prevMoverPos = this.displayPositions()[playerId];
    this.syncAllPositionsImmediate(st, true);
    if (prevMoverPos !== undefined) {
      this.displayPositions.update((prev) => ({ ...prev, [playerId]: prevMoverPos }));
    }

    let step = 0;
    const nextStep = () => {
      if (step >= path.length) {
        this.hoppingPlayerId.set(null);
        this.isMovingAnim.set(false);
        const latest = this.room()?.game_state ?? this.pendingEffectsState ?? st;
        this.pendingEffectsState = null;
        this.syncAllPositionsImmediate(latest, true);
        this.uiGameState.set(latest);
        this.flushPostMoveEffects(latest, false);
        this.scheduleBotActionIfNeeded();
        return;
      }
      const pos = path[step++];
      this.hoppingPlayerId.set(null);
      setTimeout(() => {
        this.hoppingPlayerId.set(playerId);
        this.displayPositions.update((prev) => ({ ...prev, [playerId]: pos }));
        this.sound.playMove();
        setTimeout(nextStep, 230);
      }, 20);
    };
    nextStep();
  }

  chooseJailRollOption(): void {
    this.sound.playClick();
    this.jailRollPromptDismissed.set(true);
  }

  // Exact Spam-Tap (up to 5s, 0.5s pause locks final random pair -> 1.5s chaotic roll -> reveal!)
  onRollTap(): void {
    if (!this.canTapRollNow()) return;

    this.sound.playClick();
    // Each tap silently picks a fresh random (d1, d2) — NOT revealed until after 1.5s roll!
    this.spamDiceCandidate = [
      Math.floor(Math.random() * 6) + 1,
      Math.floor(Math.random() * 6) + 1,
    ];
    this.spamTapCount.update((c) => c + 1);

    if (!this.spamTapActive()) {
      this.diceMaskClearedForVersion.set(this.room()?.game_state.version ?? -1);
      this.spamTapActive.set(true);
      this.isDiceRolling.set(true);
      this.diceJustLanded.set(false);
      this.spamStartedAt = Date.now();
      this.spamTapProgress.set(100);
      void this.monopolyService.broadcastDiceRolling(this.channel, this.myId(), 'rolling');

      // Start tumbling visual dice immediately while tapping
      if (this.diceTumbleInterval) clearInterval(this.diceTumbleInterval);
      this.diceTumbleInterval = setInterval(() => {
        this.displayedDice.set([
          Math.floor(Math.random() * 6) + 1,
          Math.floor(Math.random() * 6) + 1,
        ]);
      }, 95);

      this.spamProgressInterval = setInterval(() => {
        const elapsed = Date.now() - this.spamStartedAt;
        this.spamTapProgress.set(Math.max(0, 100 - (elapsed / 5000) * 100));
      }, 80);

      this.spamMaxTimer = setTimeout(() => {
        this.lockAndRollDice();
      }, 5000);
    }

    if (this.spamInactivityTimer) clearTimeout(this.spamInactivityTimer);
    this.spamInactivityTimer = setTimeout(() => {
      this.lockAndRollDice();
    }, 500);
  }

  private startRemoteDiceTumble(): void {
    if (this.remoteDiceTumbleInterval) return;
    this.diceMaskClearedForVersion.set(this.room()?.game_state.version ?? -1);
    this.isDiceRolling.set(true);
    this.diceJustLanded.set(false);
    this.remoteDiceTumbleInterval = setInterval(() => {
      this.displayedDice.set([
        Math.floor(Math.random() * 6) + 1,
        Math.floor(Math.random() * 6) + 1,
      ]);
    }, 95);
    if (this.remoteDiceSafetyTimer) clearTimeout(this.remoteDiceSafetyTimer);
    this.remoteDiceSafetyTimer = setTimeout(() => {
      this.stopRemoteDiceTumble();
    }, 7500);
  }

  private stopRemoteDiceTumble(): void {
    if (this.remoteDiceTumbleInterval) {
      clearInterval(this.remoteDiceTumbleInterval);
      this.remoteDiceTumbleInterval = null;
      this.isDiceRolling.set(false);
    }
    if (this.remoteDiceSafetyTimer) {
      clearTimeout(this.remoteDiceSafetyTimer);
      this.remoteDiceSafetyTimer = null;
    }
  }

  private clearSpamTimers(): void {
    if (this.spamInactivityTimer) {
      clearTimeout(this.spamInactivityTimer);
      this.spamInactivityTimer = null;
    }
    if (this.spamMaxTimer) {
      clearTimeout(this.spamMaxTimer);
      this.spamMaxTimer = null;
    }
    if (this.spamProgressInterval) {
      clearInterval(this.spamProgressInterval);
      this.spamProgressInterval = null;
    }
    if (this.diceTumbleInterval) {
      clearInterval(this.diceTumbleInterval);
      this.diceTumbleInterval = null;
    }
  }

  private lockAndRollDice(): void {
    if (this.spamInactivityTimer) {
      clearTimeout(this.spamInactivityTimer);
      this.spamInactivityTimer = null;
    }
    if (this.spamMaxTimer) {
      clearTimeout(this.spamMaxTimer);
      this.spamMaxTimer = null;
    }
    if (this.spamProgressInterval) {
      clearInterval(this.spamProgressInterval);
      this.spamProgressInterval = null;
    }

    const tapCount = this.spamTapCount();
    const current = this.room()?.game_state;
    this.spamTapActive.set(false);
    this.spamTapCount.set(0);

    if (current && this.roomExt?.onDiceLock?.(tapCount, current, this.extBridge)) {
      return;
    }

    this.isRollLocked.set(true);
    this.isDiceRolling.set(true);

    const [finalD1, finalD2] = this.spamDiceCandidate;

    // Continue chaotic 3D tumble for 1.5s, THEN reveal finalD1 & finalD2
    setTimeout(async () => {
      if (this.diceTumbleInterval) {
        clearInterval(this.diceTumbleInterval);
        this.diceTumbleInterval = null;
      }
      this.stopRemoteDiceTumble();
      this.isDiceRolling.set(false);
      this.displayedDice.set([finalD1, finalD2]);
      this.diceJustLanded.set(true);
      setTimeout(() => this.diceJustLanded.set(false), 320);

      try {
        const current = this.room()?.game_state;
        if (!current) return;
        const nextState = resolveDiceRoll(current, finalD1, finalD2);
        await this.commitGameState(nextState);
      } finally {
        this.isRollLocked.set(false);
      }
    }, 1500);
  }

  // Clock & Resilient Fallback Timeout Ticker (Never freezes when active player disconnects!)
  private onTick(): void {
    const rawNow = Date.now();
    this.nowTick.set(rawNow);
    const now = rawNow - this.clockOffsetMs();

    const r = this.room();
    const me = this.myPlayer();
    const canDriveTimers = this.isHost() || Boolean(me && !me.bankrupt);

    if (r && this.roomExt?.onTick?.(now, r.game_state, this.extBridge)) {
      return;
    }

    if (!r || r.status !== 'playing' || !canDriveTimers) {
      return;
    }

    const st = r.game_state;

    // Self-heal stuck animation/dice locks on mobile (e.g. if phone screen locked mid-roll/hop!)
    if (
      st.phaseDeadlineAt &&
      now >= st.phaseDeadlineAt + 3500 &&
      (this.isMovingAnim() || this.isDiceRolling() || this.isRollLocked())
    ) {
      this.stopRemoteDiceTumble();
      this.isMovingAnim.set(false);
      this.isDiceRolling.set(false);
      this.isRollLocked.set(false);
      this.syncAllPositionsImmediate(st);
      this.uiGameState.set(st);
    }

    if (
      this.busyAction() ||
      this.isDiceRolling() ||
      this.isRollLocked() ||
      this.spamTapActive() ||
      this.isMovingAnim()
    ) {
      return;
    }

    // Bot watchdog: ensure Bots never stall if a prior timer was dropped
    if (
      this.isHost() &&
      !this.botActionTimer &&
      ((st.phase === 'auction' && st.players.some((p) => p.isBot && !p.bankrupt)) ||
        (st.phase === 'debt_resolution' &&
          st.players.find((p) => p.id === st.debt?.debtorId)?.isBot) ||
        getActivePlayer(st)?.isBot)
    ) {
      this.scheduleBotActionIfNeeded();
    }

    // 1. Check 60:00 match limit (host immediately, any alive player after 1.5s fallback)
    if (st.matchEndsAt) {
      if (
        (this.isHost() && now >= st.matchEndsAt) ||
        now >= st.matchEndsAt + 1500
      ) {
        if (this.timeoutHandledVersion !== st.version || rawNow >= this.timeoutRetryAt) {
          this.timeoutHandledVersion = st.version;
          this.timeoutRetryAt = rawNow + 3000;
          void this.commitGameState(finishMatchByTimeUp(st), { background: true });
        }
        return;
      }
    }

    // 2. Check phase / debt / auction deadline (with 3s retry if a prior network commit failed!)
    if (!st.phaseDeadlineAt) return;
    if (this.timeoutHandledVersion === st.version && rawNow < this.timeoutRetryAt) return;

    const isPrimaryAuthority =
      (st.phase === 'auction' && this.isHost()) ||
      (st.phase === 'debt_resolution' && st.debt?.debtorId === this.myId()) ||
      (st.phase !== 'auction' && st.phase !== 'debt_resolution' && this.isMyTurn());

    // Primary triggers right at deadline; ANY other alive player triggers after 1.5s grace if primary disconnected!
    const shouldTrigger =
      (isPrimaryAuthority && now >= st.phaseDeadlineAt) ||
      (!isPrimaryAuthority && now >= st.phaseDeadlineAt + 1500);

    if (shouldTrigger) {
      this.timeoutHandledVersion = st.version;
      this.timeoutRetryAt = rawNow + 3000;
      const nextState = handlePhaseTimeout(st, now);
      void this.commitGameState(nextState, { background: true });
    }
  }

  // Bot Management & Fast Autonomous Bot Runner (Host-driven)
  async addBot(): Promise<void> {
    const r = this.room();
    if (!r || r.status !== 'waiting' || !this.isHost() || this.busyAction()) return;
    if (r.game_state.players.length >= 4) return;
    this.sound.playClick();
    const nextState = addBotPlayer(r.game_state);
    await this.commitGameState(nextState);
  }

  async removeBot(botId: string): Promise<void> {
    const r = this.room();
    if (!r || r.status !== 'waiting' || !this.isHost() || this.busyAction()) return;
    this.sound.playClick();
    const nextState = removeBotPlayer(r.game_state, botId);
    await this.commitGameState(nextState);
  }

  private scheduleBotActionIfNeeded(): void {
    if (this.botActionTimer) {
      clearTimeout(this.botActionTimer);
      this.botActionTimer = null;
    }

    const r = this.room();
    if (!r || r.status !== 'playing' || !this.isHost()) return;
    if (this.isMovingAnim() || this.isDiceRolling() || this.isRollLocked()) return;

    const st = r.game_state;
    const active = getActivePlayer(st);

    // 1. Live Bankruptcy Auction: ANY alive Bot may randomly bid!
    if (st.phase === 'auction' && st.auction) {
      const aliveBots = st.players.filter((p) => p.isBot && !p.bankrupt);
      if (aliveBots.length === 0) return;
      const delay = 1100 + Math.floor(Math.random() * 900);
      const scheduledVersion = st.version;
      this.botActionTimer = setTimeout(() => {
        this.botActionTimer = null;
        void this.executeBotStep(scheduledVersion);
      }, delay);
      return;
    }

    // 2. Debt Resolution for a Bot debtor
    if (st.phase === 'debt_resolution' && st.debt) {
      const debtor = st.players.find((p) => p.id === st.debt!.debtorId);
      if (!debtor?.isBot) return;
      const scheduledVersion = st.version;
      this.botActionTimer = setTimeout(() => {
        this.botActionTimer = null;
        void this.executeBotStep(scheduledVersion);
      }, 1000);
      return;
    }

    // 3. Normal Turn Phases for an Active Bot Player
    if (!active || !active.isBot || active.bankrupt) return;

    let delay = 1100;
    if (st.phase === 'card_reveal') delay = 2800;
    else if (st.phase === 'buy_decision' || st.phase === 'build_decision') delay = 1150;
    else if (st.phase === 'turn_end') delay = 1200;

    const scheduledVersion = st.version;
    this.botActionTimer = setTimeout(() => {
      this.botActionTimer = null;
      void this.executeBotStep(scheduledVersion);
    }, delay);
  }

  private async executeBotStep(expectedVersion: number): Promise<void> {
    const r = this.room();
    if (!r || r.status !== 'playing' || !this.isHost()) return;
    if (r.game_state.version !== expectedVersion) return;
    if (this.busyAction() || this.isMovingAnim() || this.isDiceRolling()) {
      this.scheduleBotActionIfNeeded();
      return;
    }

    const st = r.game_state;

    // A) Auction: Random Bot bidding for excitement!
    if (st.phase === 'auction' && st.auction) {
      const auc = st.auction;
      const tile = getTileById(auc.currentTileId);
      const basePrice = tile.price ?? 200;
      const minBid = auc.highestBid === 0 ? 10 : auc.highestBid + 10;

      const eligibleBots = st.players.filter(
        (p) => p.isBot && !p.bankrupt && p.id !== auc.highestBidderId && p.cash >= minBid
      );
      if (eligibleBots.length === 0) return;

      const bot = eligibleBots[Math.floor(Math.random() * eligibleBots.length)];
      const capKey = `${auc.currentTileId}_${bot.id}`;
      let cap = this.botAuctionCaps.get(capKey);
      if (cap === undefined) {
        // Random willingness between 45% and 125% of tile price
        const mult = 0.45 + Math.random() * 0.8;
        cap = Math.min(bot.cash - 50, Math.round((basePrice * mult) / 10) * 10);
        this.botAuctionCaps.set(capKey, Math.max(0, cap));
      }

      if (minBid <= cap && Math.random() < 0.72) {
        const increments: (10 | 50 | 100)[] = [10, 50, 100];
        const validIncs = increments.filter((inc) => {
          const target = auc.highestBid === 0 ? Math.max(10, inc) : auc.highestBid + inc;
          return target <= cap! && target <= bot.cash;
        });
        const chosenInc =
          validIncs.length > 0 ? validIncs[Math.floor(Math.random() * validIncs.length)] : 10;
        const nextState = placeAuctionBid(st, bot.id, chosenInc);
        await this.commitGameState(nextState, { background: true });
      }
      return;
    }

    // B) Debt Resolution: Bot liquidates houses/properties or declares bankruptcy
    if (st.phase === 'debt_resolution' && st.debt) {
      const debtor = st.players.find((p) => p.id === st.debt!.debtorId);
      if (!debtor?.isBot) return;

      let cur = st;
      const owned = getPlayerOwnedTileIds(cur, debtor.id);
      for (const tid of owned) {
        const p = cur.players.find((x) => x.id === debtor.id)!;
        if (p.cash >= 0) break;
        while (canSellHouse(cur, debtor.id, tid) && cur.players.find((x) => x.id === debtor.id)!.cash < 0) {
          cur = sellHouseOnTile(cur, debtor.id, tid);
        }
      }
      for (const tid of owned) {
        const p = cur.players.find((x) => x.id === debtor.id)!;
        if (p.cash >= 0) break;
        if (canMortgageProperty(cur, debtor.id, tid)) {
          cur = mortgageTile(cur, debtor.id, tid);
        }
      }

      const finalDebtor = cur.players.find((x) => x.id === debtor.id)!;
      if (finalDebtor.cash < 0) {
        cur = declareBankruptcy(cur, debtor.id, cur.debt?.creditorId ?? null, cur.debt?.reason ?? 'Phá sản');
      } else {
        cur = confirmDebtPayment(cur, debtor.id);
      }
      await this.commitGameState(cur, { background: true });
      return;
    }

    const active = getActivePlayer(st);
    if (!active || !active.isBot || active.bankrupt) return;

    // C) Fast Dice Roll (including Jail escape)
    if (st.phase === 'await_roll' || st.phase === 'utility_card_roll') {
      if (st.phase === 'await_roll' && active.isJailed) {
        if (active.getOutOfJailCards.length > 0) {
          await this.commitGameState(escapeJailWithCard(st), { background: true });
          return;
        }
        if (active.cash >= JAIL_FINE + 100 && Math.random() < 0.55) {
          await this.commitGameState(escapeJailWithFine(st), { background: true });
          return;
        }
      }

      const d1 = Math.floor(Math.random() * 6) + 1;
      const d2 = Math.floor(Math.random() * 6) + 1;
      this.diceMaskClearedForVersion.set(st.version);
      this.isDiceRolling.set(true);
      void this.monopolyService.broadcastDiceRolling(this.channel, active.id, 'rolling');
      if (this.diceTumbleInterval) clearInterval(this.diceTumbleInterval);
      this.diceTumbleInterval = setInterval(() => {
        this.displayedDice.set([
          Math.floor(Math.random() * 6) + 1,
          Math.floor(Math.random() * 6) + 1,
        ]);
      }, 95);

      setTimeout(async () => {
        if (this.diceTumbleInterval) {
          clearInterval(this.diceTumbleInterval);
          this.diceTumbleInterval = null;
        }
        this.stopRemoteDiceTumble();
        this.isDiceRolling.set(false);
        this.displayedDice.set([d1, d2]);
        this.diceJustLanded.set(true);
        setTimeout(() => this.diceJustLanded.set(false), 300);

        const latest = this.room()?.game_state;
        if (!latest || latest.status !== 'playing') return;
        const latestActive = getActivePlayer(latest);
        // Even if version bumped mid-roll (e.g. Admin toggled mode / bought land / requested cash),
        // still complete this Bot's roll as long as it's still this Bot's await_roll / utility_card_roll!
        if (
          !latestActive ||
          latestActive.id !== active.id ||
          (latest.phase !== 'await_roll' && latest.phase !== 'utility_card_roll')
        ) {
          return;
        }
        const nextState = resolveDiceRoll(latest, d1, d2);
        await this.commitGameState(nextState, { background: true });
      }, 1050);
      return;
    }

    // D) Buy Decision: Random for excitement!
    if (st.phase === 'buy_decision' && st.pendingBuyTileId !== null) {
      const tile = getTileById(st.pendingBuyTileId);
      const price = tile.price ?? 0;
      const wantsToBuy = active.cash >= price && Math.random() < 0.65;
      const nextState = wantsToBuy ? buyPendingProperty(st) : skipPendingProperty(st);
      await this.commitGameState(nextState, { background: true });
      return;
    }

    // D2) Build Decision: Build when landing on own buildable tile if affordable
    if (st.phase === 'build_decision' && st.pendingBuyTileId !== null) {
      const tile = getTileById(st.pendingBuyTileId);
      const cost = tile.buildCost ?? 9999;
      const wantsToBuild =
        canBuildHouse(st, active.id, st.pendingBuyTileId) &&
        active.cash >= cost + 100 &&
        Math.random() < 0.7;
      const nextState = wantsToBuild ? buildPendingHouse(st) : skipPendingBuild(st);
      await this.commitGameState(nextState, { background: true });
      return;
    }

    // E) Card Reveal: Auto-confirm after short pause
    if (st.phase === 'card_reveal') {
      await this.commitGameState(confirmActiveCard(st), { background: true });
      return;
    }

    // F) Turn End: End turn immediately (Bots only build when landing on their own monopolized tile in build_decision)
    if (st.phase === 'turn_end') {
      await this.commitGameState(endPlayerTurn(st), { background: true });
    }
  }

  // Game Actions
  async pickTokenColor(color: TokenColorId): Promise<void> {
    const r = this.room();
    if (!r || this.busyAction()) return;
    this.sound.playClick();
    this.busyAction.set(true);
    try {
      const res = await this.monopolyService.selectTokenColor(r, this.myId(), color);
      if (!res.ok) {
        this.toast.show(res.error ?? 'Không thể đổi màu.', 'warning');
        return;
      }
      if (res.data) {
        this.applyIncomingRoom(res.data, false);
        this.monopolyService.broadcastRoomState(this.channel, res.data);
      }
    } finally {
      this.busyAction.set(false);
    }
  }

  async startMatch(): Promise<void> {
    const r = this.room();
    if (!r || !this.isHost() || this.busyAction()) return;
    this.sound.playClick();
    this.busyAction.set(true);
    try {
      const res = await this.monopolyService.startGame(r);
      if (!res.ok) {
        this.toast.show(res.error ?? 'Không thể bắt đầu trận đấu.', 'danger');
        return;
      }
      if (res.data) {
        this.showVictoryModal.set(false);
        this.applyIncomingRoom(res.data, false);
        this.monopolyService.broadcastRoomState(this.channel, res.data);
      }
    } finally {
      this.busyAction.set(false);
    }
  }

  async useJailCard(): Promise<void> {
    const st = this.room()?.game_state;
    if (!st) return;
    this.sound.playClick();
    await this.commitGameState(escapeJailWithCard(st));
  }

  async payJailFine(): Promise<void> {
    const st = this.room()?.game_state;
    if (!st) return;
    this.sound.playClick();
    await this.commitGameState(escapeJailWithFine(st));
  }

  async buyProperty(): Promise<void> {
    const st = this.room()?.game_state;
    if (!st) return;
    this.sound.playClick();
    await this.commitGameState(buyPendingProperty(st));
  }

  async skipBuy(): Promise<void> {
    const st = this.room()?.game_state;
    if (!st) return;
    this.sound.playClick();
    await this.commitGameState(skipPendingProperty(st));
  }

  async buildOnPendingTile(): Promise<void> {
    const st = this.room()?.game_state;
    if (!st) return;
    this.sound.playClick();
    await this.commitGameState(buildPendingHouse(st));
  }

  async skipPendingBuildAction(): Promise<void> {
    const st = this.room()?.game_state;
    if (!st) return;
    this.sound.playClick();
    await this.commitGameState(skipPendingBuild(st));
  }

  async payDebt(): Promise<void> {
    const st = this.room()?.game_state;
    if (!st) return;
    this.sound.playClick();
    await this.commitGameState(confirmDebtPayment(st, this.myId()));
  }

  async declareSelfBankruptcy(): Promise<void> {
    const st = this.room()?.game_state;
    if (!st) return;
    this.showSelfBankruptConfirm.set(false);
    this.sound.playClick();
    await this.commitGameState(
      declareBankruptcy(st, this.myId(), st.debt?.creditorId ?? null, 'Tự tuyên bố phá sản')
    );
  }

  async confirmCard(): Promise<void> {
    const st = this.room()?.game_state;
    if (!st) return;
    this.sound.playClick();
    await this.commitGameState(confirmActiveCard(st));
  }

  async onEndTurn(): Promise<void> {
    const st = this.room()?.game_state;
    if (!st) return;
    this.sound.playClick();
    await this.commitGameState(endPlayerTurn(st));
  }

  async buildHouse(tileId: number): Promise<void> {
    const st = this.room()?.game_state;
    if (!st) return;
    this.sound.playClick();
    await this.commitGameState(buildHouseOnTile(st, this.myId(), tileId));
  }

  async sellHouse(tileId: number): Promise<void> {
    const st = this.room()?.game_state;
    if (!st) return;
    this.sound.playClick();
    await this.commitGameState(sellHouseOnTile(st, this.myId(), tileId));
  }

  async mortgage(tileId: number): Promise<void> {
    const st = this.room()?.game_state;
    if (!st) return;
    this.sound.playClick();
    await this.commitGameState(mortgageTile(st, this.myId(), tileId));
  }

  async unmortgage(tileId: number): Promise<void> {
    const st = this.room()?.game_state;
    if (!st) return;
    this.sound.playClick();
    await this.commitGameState(unmortgageTile(st, this.myId(), tileId));
  }

  async confirmBankrupt(): Promise<void> {
    const st = this.room()?.game_state;
    if (!st || !st.debt) return;
    this.sound.playClick();
    await this.commitGameState(
      declareBankruptcy(st, this.myId(), st.debt.creditorId, 'Tự tuyên bố phá sản')
    );
  }

  async bidAuction(inc: 10 | 50 | 100): Promise<void> {
    const st = this.room()?.game_state;
    if (!st) return;
    this.sound.playClick();
    await this.commitGameState(placeAuctionBid(st, this.myId(), inc));
  }

  async onCalloutBuild(tileId: number): Promise<void> {
    const st = this.room()?.game_state;
    if (!st) return;
    if (st.phase === 'build_decision' && st.pendingBuyTileId === tileId) {
      await this.buildOnPendingTile();
      return;
    }
    await this.buildHouse(tileId);
  }

  onCalloutMortgage(tileId: number): void {
    this.sound.playClick();
    this.mortgageConfirmTileId.set(tileId);
  }

  onCalloutBuyout(tileId: number): void {
    const st = this.room()?.game_state;
    if (!st) return;
    this.roomExt?.openPropertyBuyout?.(tileId, st, this.extBridge);
  }

  canClickPlayerCard(p: MonopolyPlayer): boolean {
    const r = this.room();
    if (!r || r.status !== 'playing') return false;
    if (p.id === this.myId()) {
      return this.canToggleOwnPrivilegeMode();
    }
    return this.canRequestCashGiftFromOther() && !p.bankrupt && p.cash > 0;
  }

  onPlayerCardPointerDown(p: MonopolyPlayer, event: PointerEvent): void {
    const r = this.room();
    if (
      !r ||
      r.status !== 'playing' ||
      p.id !== this.myId() ||
      !this.canToggleOwnPrivilegeMode() ||
      event.button > 0
    ) {
      return;
    }

    // Already in Admin Mode -> count 3 rapid taps directly on pointerdown (100% reliable on mobile & desktop!)
    if (this.luxuryStyledPlayerId() === p.id) {
      if (Date.now() <= this.suppressNextSelfClickUntil) return;
      this.selfAdminExitTapCount += 1;
      if (this.selfAdminExitTapTimer) {
        clearTimeout(this.selfAdminExitTapTimer);
        this.selfAdminExitTapTimer = null;
      }
      if (this.selfAdminExitTapCount >= 3) {
        this.selfAdminExitTapCount = 0;
        this.roomExt?.setPrivilegeMode?.(false, r.game_state, this.extBridge);
      } else {
        this.selfAdminExitTapTimer = setTimeout(() => {
          this.selfAdminExitTapCount = 0;
          this.selfAdminExitTapTimer = null;
        }, 380);
      }
      return;
    }

    this.cancelAdminHold();
    this.holdingSelfAdminCard.set(true);
    this.adminHoldProgress.set(0);
    this.adminHoldStartTs = performance.now();
    const HOLD_MS = 1000;

    const tickHold = (ts: number) => {
      if (!this.holdingSelfAdminCard()) return;
      const pct = Math.min(100, ((ts - this.adminHoldStartTs) / HOLD_MS) * 100);
      this.adminHoldProgress.set(pct);
      if (pct >= 100) {
        this.cancelAdminHold();
        this.suppressNextSelfClickUntil = Date.now() + 450;
        const latest = this.room()?.game_state;
        if (latest && latest.status === 'playing') {
          this.roomExt?.setPrivilegeMode?.(true, latest, this.extBridge);
        }
        return;
      }
      this.adminHoldRafId = requestAnimationFrame(tickHold);
    };

    this.adminHoldRafId = requestAnimationFrame(tickHold);
  }

  onPlayerCardPointerEnd(): void {
    this.cancelAdminHold();
  }

  private cancelAdminHold(): void {
    if (this.adminHoldRafId !== null) {
      cancelAnimationFrame(this.adminHoldRafId);
      this.adminHoldRafId = null;
    }
    if (this.holdingSelfAdminCard()) {
      this.holdingSelfAdminCard.set(false);
      this.adminHoldProgress.set(0);
    }
  }

  private triggerGlobalAdminTransformEffects(playerId: string, st: MonopolyGameState): void {
    this.sound.playEmoji();
    this.sheddingAdminCardPlayerId.set(playerId);
    setTimeout(() => {
      if (this.sheddingAdminCardPlayerId() === playerId) {
        this.sheddingAdminCardPlayerId.set(null);
      }
    }, 900);

    const p = st.players.find((x) => x.id === playerId && !x.bankrupt);
    if (p) {
      const id = this.boardAnimNextId++;
      const tileId = this.displayPositions()[playerId] ?? p.position;
      this.boardTransformAnim.set({ id, playerId, tileId });
      setTimeout(() => {
        if (this.boardTransformAnim()?.id === id) {
          this.boardTransformAnim.set(null);
        }
      }, 920);
    }
  }

  onPlayerCardClick(p: MonopolyPlayer): void {
    const r = this.room();
    if (!r || r.status !== 'playing') return;
    if (p.id === this.myId()) {
      return;
    }
    if (this.canRequestCashGiftFromOther() && !p.bankrupt && p.cash > 0) {
      this.roomExt?.openCashGift?.(p.id, r.game_state, this.extBridge);
    }
  }

  async confirmSingleMortgage(): Promise<void> {
    const tileId = this.mortgageConfirmTileId();
    if (tileId === null) return;
    this.mortgageConfirmTileId.set(null);
    await this.mortgage(tileId);
  }

  tileById(tileId: number) {
    return getTileById(tileId);
  }

  private async commitGameState(
    nextState: MonopolyGameState,
    opts?: { background?: boolean; optimistic?: boolean }
  ): Promise<void> {
    const r = this.room();
    const isBg = Boolean(opts?.background);
    if (!r || (!isBg && this.busyAction())) return;
    if (opts?.optimistic) {
      this.applyIncomingRoom(
        {
          ...r,
          status: nextState.status,
          game_state: nextState,
          updated_at: new Date().toISOString(),
        },
        false
      );
    }
    if (!isBg) this.busyAction.set(true);
    try {
      const res = await this.monopolyService.saveRoomState(r.room_code, nextState);
      if (!res.ok) {
        if (!isBg) {
          this.toast.show(res.error ?? 'Không thể cập nhật trạng thái ván đấu.', 'danger');
        }
        return;
      }
      if (res.data) {
        this.applyIncomingRoom(res.data, false);
        this.monopolyService.broadcastRoomState(this.channel, res.data);
      }
    } finally {
      if (!isBg) this.busyAction.set(false);
    }
  }

  onTileClick(tileId: number): void {
    this.sound.playClick();
    const st = this.room()?.game_state;
    const me = this.myPlayer();

    if (st && this.roomExt?.onTileClick?.(tileId, st, this.extBridge)) {
      return;
    }

    if (
      st &&
      st.status === 'playing' &&
      st.phase === 'turn_end' &&
      this.isMyTurn() &&
      st.skippedBuyTileId === tileId &&
      me?.position === tileId &&
      (!st.properties[tileId] || canBuildHouse(st, this.myId(), tileId)) &&
      !this.busyAction()
    ) {
      this.inspectedTileId.set(null);
      void this.commitGameState(reopenSkippedProperty(st, this.myId()));
      return;
    }
    // Toggle behavior: clicking the same tile again closes the comic speech-bubble callout!
    this.inspectedTileId.update((curr) => (curr === tileId ? null : tileId));
  }

  tileOwnerLabel(tileId: number): string {
    const prop = this.room()?.game_state.properties[tileId];
    return prop ? this.playerNameById(prop.ownerId) : 'Vô chủ';
  }

  isOwnedByMe(tileId: number): boolean {
    const prop = this.room()?.game_state.properties[tileId];
    return Boolean(prop && prop.ownerId === this.myId());
  }

  async toggleLandscapeMode(): Promise<void> {
    this.sound.playClick();
    const next = !this.landscapeMode();
    this.landscapeMode.set(next);

    try {
      if (next) {
        if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
        }
        const ori = screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> };
        if (ori?.lock) {
          await ori.lock('landscape');
        }
      } else {
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        }
        if (screen.orientation?.unlock) {
          screen.orientation.unlock();
        }
      }
    } catch {
      // Fallback CSS .mono-landscape-shell handles iOS Safari cleanly!
    }
  }

  exitToPlayBox(): void {
    this.sound.playClick();
    if (this.landscapeMode()) {
      this.landscapeMode.set(false);
    }
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => { });
    }
  }

  openPropertyManager(): void {
    this.sound.playClick();
    this.showPropertyModal.set(true);
  }

  async copyInviteLink(): Promise<void> {
    this.sound.playClick();
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      this.toast.show('Đã copy link mời!', 'success');
    } catch {
      const input = document.createElement('input');
      input.value = url;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      this.toast.show('Đã copy link mời!', 'success');
    }
  }

  async sendCustomChat(): Promise<void> {
    const text = this.customChatText().trim().slice(0, 40);
    if (!text || this.reactionCooldown()) return;
    this.customChatText.set('');
    await this.sendReaction(text);
  }

  async sendReaction(text: string): Promise<void> {
    if (this.reactionCooldown()) return;
    const name = this.identity.player()?.name ?? 'Người chơi';
    const senderId = this.myId();
    this.reactionCooldown.set(true);
    setTimeout(() => this.reactionCooldown.set(false), 700);
    await this.monopolyService.sendReaction(this.channel, text, name, senderId);
  }

  private spawnMoneyPopup(playerId: string, delta: number): void {
    const id = this.popupNextId++;
    const positive = delta > 0;
    const text = `${positive ? '+' : ''}${formatMonopolyMoney(delta)}`;
    this.moneyPopups.update((list) => [...list, { id, playerId, text, positive }]);
    setTimeout(() => {
      this.moneyPopups.update((list) => list.filter((p) => p.id !== id));
    }, 1850);
  }

  private spawnReaction(text: string, senderName: string, senderId: string): void {
    this.sound.playEmoji();
    const id = this.reactionNextId++;
    const now = new Date();
    const timeText = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    this.chatHistory.update((list) => [
      { id, senderId, senderName, text, timeText },
      ...list.slice(0, 49),
    ]);
    this.floatingReactions.update((list) => [...list, { id, text, senderName, senderId }]);
    setTimeout(() => {
      this.floatingReactions.update((list) => list.filter((r) => r.id !== id));
    }, 2400);
  }

  chatSenderColor(senderId: string): string {
    const p = this.room()?.game_state.players.find((x) => x.id === senderId);
    return p ? getTokenColorDef(p.tokenColor).darkHex : '#0369A1';
  }

  private triggerConfetti(): void {
    this.showConfetti.set(true);
    setTimeout(() => this.showConfetti.set(false), 3000);
  }

  // Template Helpers
  money(val: number): string {
    return formatMonopolyMoney(val);
  }

  tokenColorDef(id: TokenColorId) {
    return getTokenColorDef(id);
  }

  isColorTakenByOther(color: TokenColorId): boolean {
    const myId = this.myId();
    return Boolean(
      this.room()?.game_state.players.some((p) => p.id !== myId && p.tokenColor === color)
    );
  }

  isPlayerTurn(playerId: string): boolean {
    return this.activePlayer()?.id === playerId;
  }

  netWorth(playerId: string): number {
    const st = this.uiGameState() ?? this.room()?.game_state;
    return st ? computeNetWorth(st, playerId) : 0;
  }

  moneyPopupsFor(playerId: string): FloatingMoneyPopup[] {
    return this.moneyPopups().filter((p) => p.playerId === playerId);
  }

  tileName(tileId: number): string {
    return getTileById(tileId).name;
  }

  tilePrice(tileId: number): number {
    return getTileById(tileId).price ?? 0;
  }

  tileBuildCost(tileId: number): number {
    return getTileById(tileId).buildCost ?? 0;
  }

  tileHeaderColor(tileId: number): string {
    const tile = getTileById(tileId);
    if (tile.colorGroup) return STREET_GROUP_COLORS[tile.colorGroup].bg;
    if (tile.type === 'transport') return '#334155';
    return '#0D9488';
  }

  propertyStatusText(tileId: number): string {
    const prop = this.room()?.game_state.properties[tileId];
    if (!prop) return 'Vô chủ';
    if (prop.mortgaged) return 'Thế chấp';
    if (prop.houses === 5) return 'Khách sạn';
    if (prop.houses > 0) return `${prop.houses} nhà`;
    return 'Đất trống';
  }

  canBuild(tileId: number): boolean {
    const st = this.room()?.game_state;
    return Boolean(
      st &&
      st.phase === 'build_decision' &&
      st.pendingBuyTileId === tileId &&
      canBuildHouse(st, this.myId(), tileId)
    );
  }

  canSell(tileId: number): boolean {
    const st = this.room()?.game_state;
    return Boolean(st && canSellHouse(st, this.myId(), tileId));
  }

  canMortgage(tileId: number): boolean {
    const st = this.room()?.game_state;
    return Boolean(st && canMortgageProperty(st, this.myId(), tileId));
  }

  canUnmortgage(tileId: number): boolean {
    const st = this.room()?.game_state;
    return Boolean(st && canUnmortgageProperty(st, this.myId(), tileId));
  }

  canBid(inc: 10 | 50 | 100): boolean {
    const auc = this.room()?.game_state.auction;
    const me = this.myPlayer();
    if (!auc || !me || me.bankrupt) return false;
    const target = auc.highestBid === 0 ? Math.max(10, inc) : auc.highestBid + inc;
    return me.cash >= target;
  }

  playerNameById(id: string | null): string {
    if (!id) return '';
    return this.room()?.game_state.players.find((p) => p.id === id)?.name ?? '';
  }

  private openRentPopup(notice: { tileId: number; ownerId: string; amount: number }): void {
    if (this.rentPopupTimer) {
      clearTimeout(this.rentPopupTimer);
      this.rentPopupTimer = null;
    }
    const now = Date.now();
    this.nowTick.set(now);
    this.activeRentPopup.set({
      tileId: notice.tileId,
      ownerId: notice.ownerId,
      amount: notice.amount,
      expiresAt: now + 5000,
    });
    this.rentPopupTimer = setTimeout(() => {
      this.rentPopupTimer = null;
      this.activeRentPopup.set(null);
    }, 5000);
  }

  dismissRentPopup(): void {
    this.sound.playClick();
    if (this.rentPopupTimer) {
      clearTimeout(this.rentPopupTimer);
      this.rentPopupTimer = null;
    }
    this.activeRentPopup.set(null);
  }

  playerColorHexById(id: string | null): string {
    if (!id) return '#94A3B8';
    const player = this.room()?.game_state.players.find((p) => p.id === id);
    return player ? getTokenColorDef(player.tokenColor).hex : '#94A3B8';
  }

  playerLightBgById(id: string | null): string {
    if (!id) return '#F1F5F9';
    const player = this.room()?.game_state.players.find((p) => p.id === id);
    return player ? getTokenColorDef(player.tokenColor).lightBg : '#F1F5F9';
  }
}
