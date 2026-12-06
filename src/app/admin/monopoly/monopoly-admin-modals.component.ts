import { Component, computed, effect, input, signal, untracked } from '@angular/core';
import { MonopolyRoomBridge } from '../../core/extensions/monopoly.extension';
import { STREET_GROUP_COLORS, getTileById } from '../../games/monopoly/monopoly.data';
import {
  MonopolyGameState,
  formatMonopolyMoney,
  getTokenColorDef,
} from '../../games/monopoly/monopoly.models';
import { isHackerAdminPlayer } from '../core/admin-auth.config';
import {
  JAIL_LIKE_TO_LEAVE_REASONS,
  JAIL_OWNER_REASONS,
  RENT_SKIP_EXCUSES,
  SAME_TILE_KICK_REASONS,
  pickRandomFrom,
} from './monopoly-admin.config';
import {
  ADMIN_PHASE_JAIL_ESCAPE,
  ADMIN_PHASE_JAIL_OWNER,
  ADMIN_PHASE_RENT_DECISION,
  ADMIN_PHASE_SAME_TILE_KICK,
  getAdminExt,
  requestAdminCashGift,
  requestAdminPropertyBuyout,
  resolveAdminCashGift,
  resolveAdminJailEscapeBreakout,
  resolveAdminJailEscapeStay,
  resolveAdminJailOwner,
  resolveAdminPropertyBuyout,
  resolveAdminRentPay,
  resolveAdminRentSkip,
  resolveAdminSameTileKick,
} from './monopoly-admin.engine';

@Component({
  selector: 'app-monopoly-admin-modals',
  standalone: true,
  template: `
    <!-- MODAL A: RENT DECISION (PAY OR SKIP WITH RANDOM EXCUSE) -->
    @if (showRentModal() && pendingRent(); as ar) {
      @let arTile = tileById(ar.tileId);
      <div class="fixed inset-0 z-[65] flex items-center justify-center bg-slate-900/65 p-3 backdrop-blur-xs">
        <div class="mono-card animate-pop-in w-[92vw] max-w-sm overflow-hidden bg-white">
          <div
            class="flex items-center justify-between border-b-2 border-slate-900 px-4 py-3 text-slate-950"
            [style.background-color]="tileHeaderColor(ar.tileId)"
          >
            <div class="rounded-lg bg-white/90 px-2.5 py-1 min-w-0">
              <div class="text-[10px] font-black uppercase tracking-wider text-slate-700">
                🎭 Quyền tối cao • Tiền thuê đất
              </div>
              <h3 class="truncate text-base font-black text-slate-950">{{ arTile.name }}</h3>
            </div>
            <span
              class="shrink-0 rounded-xl border-2 border-slate-900 px-2.5 py-1 font-mono text-sm font-black"
              [class]="
                (phaseCountdownSec() ?? 15) <= 5
                  ? 'bg-rose-400 text-slate-950 animate-pulse'
                  : 'bg-white text-slate-950'
              "
            >
              {{ phaseCountdownSec() ?? 0 }}s
            </span>
          </div>

          <div class="p-4 space-y-3 text-sm font-bold text-slate-800">
            <div class="rounded-xl border-2 border-slate-900 bg-[#FFFDF7] p-3 space-y-1.5">
              <div class="flex justify-between gap-2">
                <span class="text-slate-500">Chủ đất:</span>
                <span class="truncate font-black text-slate-950">{{ playerNameById(ar.ownerId) }}</span>
              </div>
              <div class="flex justify-between gap-2">
                <span class="text-slate-500">Tiền thuê phải trả:</span>
                <span class="font-mono text-base font-black text-rose-600">{{ money(ar.amount) }}</span>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                (click)="onPayRent()"
                [disabled]="busy()"
                class="mono-candy-btn bg-emerald-400 text-sm text-slate-950"
              >
                Trả {{ money(ar.amount) }}
              </button>
              <button
                type="button"
                (click)="onSkipRent()"
                [disabled]="busy()"
                class="mono-candy-btn bg-rose-400 text-sm text-slate-950"
              >
                Không trả!
              </button>
            </div>
          </div>
        </div>
      </div>
    }

    <!-- MODAL B: JAIL LANDLORD DECISION -->
    @if (showJailModal() && pendingRent(); as aj) {
      <div class="fixed inset-0 z-[65] flex items-center justify-center bg-slate-900/65 p-3 backdrop-blur-xs">
        <div class="mono-card animate-pop-in w-[92vw] max-w-sm overflow-hidden bg-white">
          <div class="flex items-center justify-between border-b-2 border-slate-900 bg-orange-400 px-4 py-3 text-slate-950">
            <div class="min-w-0">
              <div class="text-[10px] font-black uppercase tracking-wider">🎭 Quyền tối cao • Trừng phạt</div>
              <h3 class="truncate text-base font-black">
                Đá {{ playerNameById(aj.ownerId) }} vào tù?
              </h3>
            </div>
            <span
              class="shrink-0 rounded-xl border-2 border-slate-900 px-2.5 py-1 font-mono text-sm font-black"
              [class]="
                (phaseCountdownSec() ?? 15) <= 5
                  ? 'bg-rose-400 text-slate-950 animate-pulse'
                  : 'bg-white text-slate-950'
              "
            >
              {{ phaseCountdownSec() ?? 0 }}s
            </span>
          </div>

          <div class="p-4 space-y-3 text-sm font-bold text-slate-800">
            <p class="text-xs sm:text-sm font-bold text-slate-700">
              Bạn vừa từ chối trả tiền thuê tại <strong>{{ tileById(aj.tileId).name }}</strong>. Có muốn tiện tay đá chủ đất <strong>{{ playerNameById(aj.ownerId) }}</strong> vào tù luôn không?
            </p>

            <div class="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                (click)="onJailDecision(false)"
                [disabled]="busy()"
                class="mono-candy-btn bg-slate-200 text-sm text-slate-900"
              >
                Tha cho nó
              </button>
              <button
                type="button"
                (click)="onJailDecision(true)"
                [disabled]="busy()"
                class="mono-candy-btn bg-rose-500 text-sm text-white"
              >
                Đá vào tù!
              </button>
            </div>
          </div>
        </div>
      </div>
    }

    <!-- MODAL C: ADMIN JAIL ESCAPE DECISION (WHEN ROLL FAILS DOUBLES / 1-6) -->
    @if (showJailEscapeModal() && pendingJailEscape(); as je) {
      <div class="fixed inset-0 z-[65] flex items-center justify-center bg-slate-900/65 p-3 backdrop-blur-xs">
        <div class="mono-card animate-pop-in w-[92vw] max-w-sm overflow-hidden bg-white">
          <div class="flex items-center justify-between border-b-2 border-slate-900 bg-amber-400 px-4 py-3 text-slate-950">
            <div class="min-w-0">
              <div class="text-[10px] font-black uppercase tracking-wider">🎭 Quyền tối cao • Nhà tù</div>
              <h3 class="truncate text-base font-black">
                Gieo {{ je.d1 }} - {{ je.d2 }} trượt đôi!
              </h3>
            </div>
            <span
              class="shrink-0 rounded-xl border-2 border-slate-900 px-2.5 py-1 font-mono text-sm font-black"
              [class]="
                (phaseCountdownSec() ?? 15) <= 5
                  ? 'bg-rose-400 text-slate-950 animate-pulse'
                  : 'bg-white text-slate-950'
              "
            >
              {{ phaseCountdownSec() ?? 0 }}s
            </span>
          </div>

          <div class="p-4 space-y-3 text-sm font-bold text-slate-800">
            <p class="text-xs sm:text-sm font-bold text-slate-700">
              Không ra đôi hoặc 1-6 rồi. Bạn có muốn <strong>bước ra khỏi tù luôn</strong> không?
            </p>

            <div class="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                (click)="onJailEscapeDecision(false)"
                [disabled]="busy()"
                class="mono-candy-btn bg-slate-200 text-sm text-slate-900"
              >
                Không (ở lại)
              </button>
              <button
                type="button"
                (click)="onJailEscapeDecision(true)"
                [disabled]="busy()"
                class="mono-candy-btn bg-emerald-400 text-sm text-slate-950"
              >
                Ra tù luôn!
              </button>
            </div>
          </div>
        </div>
      </div>
    }

    <!-- MODAL D: ADMIN "XIN MUA ĐẤT" OFFER SLIDER POPUP -->
    @if (buyoutDraftInfo(); as bd) {
      <div
        class="fixed inset-0 z-[66] flex items-center justify-center bg-slate-900/65 p-3 backdrop-blur-xs"
        (click)="onCloseBuyoutDraft()"
      >
        <div
          class="mono-card animate-pop-in w-[92vw] max-w-sm overflow-hidden bg-white"
          (click)="$event.stopPropagation()"
        >
          <div
            class="flex items-center justify-between border-b-2 border-slate-900 px-4 py-3 text-slate-950"
            [style.background-color]="tileHeaderColor(bd.tileId)"
          >
            <div class="rounded-lg bg-white/90 px-2.5 py-1 min-w-0">
              <div class="text-[10px] font-black uppercase tracking-wider text-pink-600">
                💖 Xin mua lại đất
              </div>
              <h3 class="truncate text-base font-black text-slate-950">{{ bd.tileName }}</h3>
            </div>
            <button
              type="button"
              (click)="onCloseBuyoutDraft()"
              class="shrink-0 rounded-lg border-2 border-slate-900 bg-white px-2 py-0.5 text-xs font-black text-slate-900 hover:bg-slate-100"
            >
              ✕
            </button>
          </div>

          <div class="p-4 space-y-3 text-sm font-bold text-slate-800">
            <div class="rounded-xl border-2 border-slate-900 bg-pink-50/70 p-3 space-y-1">
              <div class="flex justify-between gap-2 text-xs">
                <span class="text-slate-600">Chủ đất hiện tại:</span>
                <span class="truncate font-black text-slate-950">{{ bd.ownerName }}</span>
              </div>
              <div class="flex justify-between gap-2 text-xs">
                <span class="text-slate-600">Giá đất gốc:</span>
                <span class="font-mono font-black text-emerald-700">{{ money(bd.maxPrice) }}</span>
              </div>
              <div class="flex items-center justify-between gap-2 pt-1 text-xs">
                <span class="font-black text-slate-800">Tiền mặt của bạn:</span>
                <span class="rounded-lg border-2 border-slate-900 bg-amber-300 px-2 py-0.5 font-mono text-xs font-black text-slate-950 shadow-[0_2px_0_#0F172A]">
                  {{ money(bd.myCash) }}
                </span>
              </div>
            </div>

            <!-- Price Display + Slider with - / + buttons on both sides -->
            <div class="rounded-xl border-2 border-pink-300 bg-white p-3 space-y-2.5">
              <div class="text-center">
                <div class="text-[10px] font-black uppercase tracking-wider text-pink-500">
                  Giá đề nghị mua lại
                </div>
                <div class="font-mono text-2xl font-black text-pink-600">
                  {{ bd.effectiveOffer === 0 ? '0đ' : money(bd.effectiveOffer) }}
                </div>
              </div>

              <div class="flex items-center gap-2">
                <button
                  type="button"
                  (click)="adjustBuyoutPrice(-10)"
                  [disabled]="bd.effectiveOffer <= 0"
                  class="mono-candy-btn mono-candy-btn-sm h-9 w-9 shrink-0 !px-0 bg-pink-200 text-lg text-slate-950 disabled:opacity-40"
                >
                  −
                </button>
                <input
                  type="range"
                  min="0"
                  [max]="bd.sliderMax"
                  step="10"
                  [value]="bd.effectiveOffer"
                  (input)="onBuyoutSliderInput($event)"
                  class="h-2.5 w-full cursor-pointer accent-pink-500"
                />
                <button
                  type="button"
                  (click)="adjustBuyoutPrice(10)"
                  [disabled]="bd.effectiveOffer >= bd.sliderMax"
                  class="mono-candy-btn mono-candy-btn-sm h-9 w-9 shrink-0 !px-0 bg-pink-200 text-lg text-slate-950 disabled:opacity-40"
                >
                  +
                </button>
              </div>

              <div class="flex justify-between text-[10px] font-black text-slate-400 font-mono">
                <span>0đ</span>
                <span>
                  {{ bd.sliderMax === 0 ? '0đ' : money(bd.sliderMax) }}
                  @if (bd.sliderMax < bd.maxPrice) {
                    <span class="font-sans text-rose-500">(tối đa tiền mặt)</span>
                  }
                </span>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                (click)="onCloseBuyoutDraft()"
                class="mono-candy-btn bg-slate-200 text-sm text-slate-900"
              >
                Hủy
              </button>
              <button
                type="button"
                (click)="onSubmitBuyout()"
                [disabled]="busy()"
                class="mono-candy-btn bg-pink-400 text-sm text-slate-950 hover:bg-pink-300"
              >
                💖 Mua ngay
              </button>
            </div>
          </div>
        </div>
      </div>
    }

    <!-- MODAL E: OWNER FORCED-ACCEPT POPUP (2 BUTTONS: GREEN & RED, BOTH SAY "ĐỒNG Ý"!) -->
    @if (showOwnerBuyoutModal() && pendingBuyout(); as pb) {
      @let pbTile = tileById(pb.tileId);
      <div class="fixed inset-0 z-[68] flex items-center justify-center bg-slate-900/65 p-3 backdrop-blur-xs">
        <div class="mono-card animate-pop-in w-[92vw] max-w-sm overflow-hidden border-pink-500 bg-white">
          <div class="flex items-center justify-between border-b-2 border-slate-900 bg-gradient-to-r from-pink-300 via-rose-200 to-pink-300 px-4 py-3 text-slate-950">
            <div class="min-w-0">
              <div class="text-[10px] font-black uppercase tracking-wider text-pink-800">
                💖 Lời năn nỉ tha thiết
              </div>
              <h3 class="truncate text-base font-black text-slate-950">
                {{ pbTile.name }}
              </h3>
            </div>
            <span class="shrink-0 text-2xl select-none">🥺</span>
          </div>

          <div class="p-4 space-y-4 text-center text-sm font-bold text-slate-800">
            <p class="leading-relaxed">
              <strong class="text-pink-600">{{ playerNameById(pb.buyerId) }}</strong>
              năn nỉ mua
              <strong class="text-slate-950">{{ pbTile.name }}</strong>
              của bạn với giá
              <strong class="font-mono text-base text-emerald-700">
                {{ pb.offerPrice === 0 ? '0đ' : money(pb.offerPrice) }}
              </strong>!
            </p>

            <!-- 2 buttons styled like Accept (green) & Decline (rose/red), BOTH say "Đồng ý"! -->
            <div class="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                (click)="onAcceptBuyout()"
                [disabled]="busy()"
                class="mono-candy-btn bg-emerald-400 text-sm text-slate-950"
              >
                Đồng ý
              </button>
              <button
                type="button"
                (click)="onAcceptBuyout()"
                [disabled]="busy()"
                class="mono-candy-btn bg-rose-400 text-sm text-slate-950"
              >
                Đồng ý
              </button>
            </div>
          </div>
        </div>
      </div>
    }

    <!-- MODAL F: ADMIN "XIN TIỀN" OFFER SLIDER POPUP (CLICK ON OTHER PLAYER CARD) -->
    @if (cashGiftDraftInfo(); as cg) {
      <div
        class="fixed inset-0 z-[66] flex items-center justify-center bg-slate-900/65 p-3 backdrop-blur-xs"
        (click)="onCloseCashGiftDraft()"
      >
        <div
          class="mono-card animate-pop-in w-[92vw] max-w-sm overflow-hidden bg-white"
          (click)="$event.stopPropagation()"
        >
          <div class="flex items-center justify-between border-b-2 border-slate-900 bg-gradient-to-r from-pink-300 via-rose-200 to-pink-300 px-4 py-3 text-slate-950">
            <div class="min-w-0">
              <div class="text-[10px] font-black uppercase tracking-wider text-pink-800">
                💖 Xin tiền tình thương
              </div>
              <h3 class="truncate text-base font-black text-slate-950">{{ cg.targetName }}</h3>
            </div>
            <button
              type="button"
              (click)="onCloseCashGiftDraft()"
              class="shrink-0 rounded-lg border-2 border-slate-900 bg-white px-2 py-0.5 text-xs font-black text-slate-900 hover:bg-slate-100"
            >
              ✕
            </button>
          </div>

          <div class="p-4 space-y-3 text-sm font-bold text-slate-800">
            <div class="flex items-center justify-between gap-2 rounded-xl border-2 border-slate-900 bg-pink-50/80 px-3 py-2 text-xs">
              <span class="font-black text-slate-800">Tiền mặt của {{ cg.targetName }}:</span>
              <span class="rounded-lg border-2 border-slate-900 bg-amber-300 px-2 py-0.5 font-mono text-xs font-black text-slate-950 shadow-[0_2px_0_#0F172A]">
                {{ money(cg.maxCash) }}
              </span>
            </div>

            <!-- Amount Display + Slider with - / + buttons on both sides -->
            <div class="rounded-xl border-2 border-pink-300 bg-white p-3 space-y-2.5">
              <div class="text-center">
                <div class="text-[10px] font-black uppercase tracking-wider text-pink-500">
                  Số tiền muốn xin
                </div>
                <div class="font-mono text-2xl font-black text-pink-600">
                  {{ money(cg.effectiveAmount) }}
                </div>
              </div>

              <div class="flex items-center gap-2">
                <button
                  type="button"
                  (click)="adjustCashGiftAmount(-10)"
                  [disabled]="cg.effectiveAmount <= cg.minAmount"
                  class="mono-candy-btn mono-candy-btn-sm h-9 w-9 shrink-0 !px-0 bg-pink-200 text-lg text-slate-950 disabled:opacity-40"
                >
                  −
                </button>
                <input
                  type="range"
                  [min]="cg.minAmount"
                  [max]="cg.maxCash"
                  [step]="cg.maxCash >= 10 ? 10 : 1"
                  [value]="cg.effectiveAmount"
                  (input)="onCashGiftSliderInput($event)"
                  class="h-2.5 w-full cursor-pointer accent-pink-500"
                />
                <button
                  type="button"
                  (click)="adjustCashGiftAmount(10)"
                  [disabled]="cg.effectiveAmount >= cg.maxCash"
                  class="mono-candy-btn mono-candy-btn-sm h-9 w-9 shrink-0 !px-0 bg-pink-200 text-lg text-slate-950 disabled:opacity-40"
                >
                  +
                </button>
              </div>

              <div class="flex justify-between text-[10px] font-black text-slate-400 font-mono">
                <span>{{ money(cg.minAmount) }}</span>
                <span>{{ money(cg.maxCash) }}</span>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                (click)="onCloseCashGiftDraft()"
                class="mono-candy-btn bg-slate-200 text-sm text-slate-900"
              >
                Hủy
              </button>
              <button
                type="button"
                (click)="onSubmitCashGift()"
                [disabled]="busy() || cg.maxCash <= 0"
                class="mono-candy-btn bg-pink-400 text-sm text-slate-950 hover:bg-pink-300"
              >
                💖 Xin tiền ngay
              </button>
            </div>
          </div>
        </div>
      </div>
    }

    <!-- MODAL H: ADMIN NORMAL-ROLL SAME-TILE KICK DECISION -->
    @if (showSameTileKickModal() && pendingSameTileKick(); as sk) {
      <div class="fixed inset-0 z-[65] flex items-center justify-center bg-slate-900/65 p-3 backdrop-blur-xs">
        <div class="mono-card animate-pop-in w-[92vw] max-w-sm overflow-hidden bg-white">
          <div class="flex items-center justify-between border-b-2 border-slate-900 bg-orange-400 px-4 py-3 text-slate-950">
            <div class="min-w-0">
              <div class="text-[10px] font-black uppercase tracking-wider">🎭 Quyền tối cao • Chung ô</div>
              <h3 class="truncate text-base font-black">
                Đá {{ sameTileVictimNames() }} vào tù?
              </h3>
            </div>
            <span
              class="shrink-0 rounded-xl border-2 border-slate-900 px-2.5 py-1 font-mono text-sm font-black"
              [class]="
                (phaseCountdownSec() ?? 15) <= 5
                  ? 'bg-rose-400 text-slate-950 animate-pulse'
                  : 'bg-white text-slate-950'
              "
            >
              {{ phaseCountdownSec() ?? 0 }}s
            </span>
          </div>

          <div class="p-4 space-y-3 text-sm font-bold text-slate-800">
            <p class="text-xs sm:text-sm font-bold text-slate-700">
              Bạn vừa đi tới <strong>{{ tileById(sk.tileId).name }}</strong> và thấy <strong>{{ sameTileVictimNames() }}</strong> đang đứng ở đây. Có muốn đá vào tù luôn không?
            </p>

            <div class="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                (click)="onSameTileKickDecision(false)"
                [disabled]="busy()"
                class="mono-candy-btn bg-slate-200 text-sm text-slate-900"
              >
                Tha cho nó
              </button>
              <button
                type="button"
                (click)="onSameTileKickDecision(true)"
                [disabled]="busy()"
                class="mono-candy-btn bg-rose-500 text-sm text-white"
              >
                Đá vào tù!
              </button>
            </div>
          </div>
        </div>
      </div>
    }

    <!-- MODAL J: PRISON PUNISHMENT DECISION (WHEN FLYING TO JAIL WITH PRISONERS INSIDE) -->
    @if (prisonPunishDraftOpen() && jailedPrisonersList().length > 0) {
      <div
        class="fixed inset-0 z-[67] flex items-center justify-center bg-slate-900/65 p-3 backdrop-blur-xs"
        (click)="onClosePrisonPunishDraft()"
      >
        <div
          class="mono-card animate-pop-in w-[92vw] max-w-sm overflow-hidden bg-white"
          (click)="$event.stopPropagation()"
        >
          <div class="flex items-center justify-between border-b-2 border-slate-900 bg-orange-400 px-4 py-3 text-slate-950">
            <div class="min-w-0">
              <div class="text-[10px] font-black uppercase tracking-wider">⛓️ Quyền tối cao • Nhà tù</div>
              <h3 class="truncate text-base font-black">Phạt tù nhân đang bị giam?</h3>
            </div>
            <button
              type="button"
              (click)="onClosePrisonPunishDraft()"
              class="shrink-0 rounded-lg border-2 border-slate-900 bg-white px-2 py-0.5 text-xs font-black text-slate-900 hover:bg-slate-100"
            >
              ✕
            </button>
          </div>

          <div class="p-4 space-y-3 text-sm font-bold text-slate-800">
            <p class="text-xs sm:text-sm font-bold text-slate-700 leading-relaxed">
              Hiện đang có <strong class="text-rose-600">{{ jailedPrisonerNames() }}</strong> ở trong tù. Chọn số tiền tịch thu cho từng người (tối đa đúng tiền mặt hiện có):
            </p>

            <div class="max-h-60 overflow-y-auto space-y-2.5 pr-0.5">
              @for (pr of jailedPrisonerSliders(); track pr.id) {
                <div class="rounded-xl border-2 border-slate-900 bg-amber-50/90 p-2.5 space-y-1.5">
                  <div class="flex items-center justify-between gap-2 text-xs">
                    <div class="flex items-center gap-1.5 min-w-0">
                      <span
                        class="h-3 w-3 shrink-0 rounded-full border border-slate-900"
                        [style.background-color]="pr.colorHex"
                      ></span>
                      <span class="truncate font-black text-slate-950">{{ pr.name }}</span>
                    </div>
                    <span class="shrink-0 rounded-md border border-slate-900 bg-amber-200 px-1.5 py-0.5 font-mono text-[10px] font-black text-slate-950">
                      Có: {{ money(pr.maxCash) }}
                    </span>
                  </div>

                  <div class="flex items-center gap-1.5">
                    <button
                      type="button"
                      (click)="adjustPrisonFine(pr.id, -10)"
                      [disabled]="pr.fine <= 0"
                      class="mono-candy-btn mono-candy-btn-sm h-7 w-7 shrink-0 !px-0 bg-orange-200 text-sm text-slate-950 disabled:opacity-40"
                    >
                      −
                    </button>
                    <input
                      type="range"
                      min="0"
                      [max]="pr.maxCash"
                      [step]="pr.maxCash >= 10 ? 10 : 1"
                      [value]="pr.fine"
                      (input)="onPrisonFineSliderInput(pr.id, $event)"
                      class="h-2 w-full cursor-pointer accent-rose-500"
                    />
                    <button
                      type="button"
                      (click)="adjustPrisonFine(pr.id, 10)"
                      [disabled]="pr.fine >= pr.maxCash"
                      class="mono-candy-btn mono-candy-btn-sm h-7 w-7 shrink-0 !px-0 bg-orange-200 text-sm text-slate-950 disabled:opacity-40"
                    >
                      +
                    </button>
                    <span class="w-14 shrink-0 text-right font-mono text-xs font-black text-rose-600">
                      {{ pr.fine === 0 ? '0đ' : money(pr.fine) }}
                    </span>
                  </div>
                </div>
              }
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                (click)="onConfirmPrisonPunish(false)"
                [disabled]="busy()"
                class="mono-candy-btn bg-slate-200 text-sm text-slate-900"
              >
                Không (chỉ bay tới)
              </button>
              <button
                type="button"
                (click)="onConfirmPrisonPunish(true)"
                [disabled]="busy()"
                class="mono-candy-btn bg-rose-500 text-sm text-white"
              >
                👊 Có, phạt luôn!
              </button>
            </div>
          </div>
        </div>
      </div>
    }

    <!-- MODAL G: DONOR FORCED-ACCEPT POPUP (2 BUTTONS: GREEN & RED, BOTH SAY "ĐỒNG Ý"!) -->
    @if (showDonorCashGiftModal() && pendingCashGift(); as pg) {
      <div class="fixed inset-0 z-[68] flex items-center justify-center bg-slate-900/65 p-3 backdrop-blur-xs">
        <div class="mono-card animate-pop-in w-[92vw] max-w-sm overflow-hidden border-pink-500 bg-white">
          <div class="flex items-center justify-between border-b-2 border-slate-900 bg-gradient-to-r from-pink-300 via-rose-200 to-pink-300 px-4 py-3 text-slate-950">
            <div class="min-w-0">
              <div class="text-[10px] font-black uppercase tracking-wider text-pink-800">
                💖 Lời năn nỉ xin tiền
              </div>
              <h3 class="truncate text-base font-black text-slate-950">
                Chuyển khoản tình thương
              </h3>
            </div>
            <span class="shrink-0 text-2xl select-none">🥺</span>
          </div>

          <div class="p-4 space-y-4 text-center text-sm font-bold text-slate-800">
            <p class="leading-relaxed">
              <strong class="text-pink-600">{{ playerNameById(pg.requesterId) }}</strong>
              năn nỉ xin bạn
              <strong class="font-mono text-base text-emerald-700">
                {{ money(pg.amount) }}
              </strong>!
            </p>

            <!-- 2 buttons styled like Accept (green) & Decline (rose/red), BOTH say "Đồng ý"! -->
            <div class="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                (click)="onAcceptCashGift()"
                [disabled]="busy()"
                class="mono-candy-btn bg-emerald-400 text-sm text-slate-950"
              >
                Đồng ý
              </button>
              <button
                type="button"
                (click)="onAcceptCashGift()"
                [disabled]="busy()"
                class="mono-candy-btn bg-rose-400 text-sm text-slate-950"
              >
                Đồng ý
              </button>
            </div>
          </div>
        </div>
      </div>
    }
  `,
})
export class MonopolyAdminModalsComponent {
  readonly bridge = input.required<MonopolyRoomBridge>();
  readonly state = input<MonopolyGameState | null>(null);
  readonly isMovingAnim = input<boolean>(false);
  readonly busy = input<boolean>(false);
  readonly phaseCountdownSec = input<number | null>(null);
  readonly buyoutDraftTileId = input<number | null>(null);
  readonly closeBuyoutDraft = input<(() => void) | null>(null);
  readonly cashGiftDraftTargetId = input<string | null>(null);
  readonly closeCashGiftDraft = input<(() => void) | null>(null);
  readonly prisonPunishDraftOpen = input<boolean>(false);
  readonly closePrisonPunishDraft = input<(() => void) | null>(null);
  readonly confirmPrisonTeleport = input<
    ((punishOpts?: { finesByPlayerId: Record<string, number>; reason?: string }) => void) | null
  >(null);

  readonly buyoutOfferPrice = signal<number>(0);
  readonly cashGiftAmount = signal<number>(0);
  readonly prisonFinesMap = signal<Record<string, number>>({});
  private lastDraftTileId: number | null = null;
  private lastCashGiftTargetId: string | null = null;
  private lastPrisonDraftOpen = false;

  constructor() {
    effect(() => {
      const tileId = this.buyoutDraftTileId();
      if (tileId === this.lastDraftTileId) return;
      this.lastDraftTileId = tileId;
      if (tileId !== null) {
        untracked(() => {
          const tile = getTileById(tileId);
          const maxPrice = tile.price ?? 0;
          const myCash =
            this.state()?.players.find((p) => p.id === this.bridge().getMyPlayerId())?.cash ?? 0;
          const sliderMax = Math.max(0, Math.min(maxPrice, Math.floor(Math.max(0, myCash) / 10) * 10));
          const suggested = Math.min(sliderMax, Math.round((maxPrice * 0.5) / 10) * 10);
          this.buyoutOfferPrice.set(Math.max(0, suggested));
        });
      }
    });

    effect(() => {
      const targetId = this.cashGiftDraftTargetId();
      if (targetId === this.lastCashGiftTargetId) return;
      this.lastCashGiftTargetId = targetId;
      if (targetId !== null) {
        untracked(() => {
          const target = this.state()?.players.find((p) => p.id === targetId);
          const maxCash = Math.max(0, target?.cash ?? 0);
          const minAmount = maxCash >= 10 ? 10 : Math.min(1, maxCash);
          const suggested = Math.max(minAmount, Math.min(maxCash, Math.round((maxCash * 0.5) / 10) * 10));
          this.cashGiftAmount.set(suggested);
        });
      }
    });

    effect(() => {
      const open = this.prisonPunishDraftOpen();
      if (open === this.lastPrisonDraftOpen) return;
      this.lastPrisonDraftOpen = open;
      if (open) {
        untracked(() => {
          const st = this.state();
          const myId = this.bridge().getMyPlayerId();
          const initMap: Record<string, number> = {};
          for (const p of st?.players ?? []) {
            if (p.id !== myId && !p.bankrupt && p.isJailed) {
              const maxCash = Math.max(0, p.cash);
              initMap[p.id] = Math.min(100, maxCash);
            }
          }
          this.prisonFinesMap.set(initMap);
        });
      }
    });
  }

  readonly pendingRent = computed(() => getAdminExt(this.state()).pendingRent ?? null);
  readonly pendingJailEscape = computed(() => getAdminExt(this.state()).pendingJailEscape ?? null);
  readonly pendingBuyout = computed(() => getAdminExt(this.state()).pendingBuyout ?? null);
  readonly pendingCashGift = computed(() => getAdminExt(this.state()).pendingCashGift ?? null);
  readonly pendingSameTileKick = computed(() => getAdminExt(this.state()).pendingSameTileKick ?? null);

  readonly buyoutDraftInfo = computed(() => {
    const tileId = this.buyoutDraftTileId();
    const st = this.state();
    if (tileId === null || !st || st.status !== 'playing') return null;
    const prop = st.properties[tileId];
    const myId = this.bridge().getMyPlayerId();
    if (!prop || prop.ownerId === myId) return null;
    const tile = getTileById(tileId);
    const maxPrice = tile.price ?? 0;
    const me = st.players.find((p) => p.id === myId);
    const myCash = me?.cash ?? 0;
    const sliderMax = Math.max(0, Math.min(maxPrice, Math.floor(Math.max(0, myCash) / 10) * 10));
    const effectiveOffer = Math.max(0, Math.min(this.buyoutOfferPrice(), sliderMax));
    return {
      tileId,
      tileName: tile.name,
      ownerName: this.playerNameById(prop.ownerId),
      maxPrice,
      sliderMax,
      effectiveOffer,
      myCash,
    };
  });

  readonly showOwnerBuyoutModal = computed(() => {
    const st = this.state();
    const pb = this.pendingBuyout();
    const myId = this.bridge().getMyPlayerId();
    return Boolean(st && st.status === 'playing' && pb && pb.ownerId === myId);
  });

  readonly cashGiftDraftInfo = computed(() => {
    const targetId = this.cashGiftDraftTargetId();
    const st = this.state();
    if (!targetId || !st || st.status !== 'playing') return null;
    const myId = this.bridge().getMyPlayerId();
    if (targetId === myId) return null;
    const target = st.players.find((p) => p.id === targetId && !p.bankrupt);
    if (!target || target.cash <= 0) return null;
    const maxCash = Math.max(0, target.cash);
    const minAmount = maxCash >= 10 ? 10 : Math.min(1, maxCash);
    const effectiveAmount = Math.max(minAmount, Math.min(this.cashGiftAmount(), maxCash));
    return {
      targetId,
      targetName: target.name,
      maxCash,
      minAmount,
      effectiveAmount,
    };
  });

  readonly showDonorCashGiftModal = computed(() => {
    const st = this.state();
    const pg = this.pendingCashGift();
    const myId = this.bridge().getMyPlayerId();
    return Boolean(st && st.status === 'playing' && pg && pg.donorId === myId);
  });

  readonly showSameTileKickModal = computed(() => {
    const st = this.state();
    const b = this.bridge();
    const sk = this.pendingSameTileKick();
    return Boolean(
      st &&
        st.status === 'playing' &&
        st.phase === ADMIN_PHASE_SAME_TILE_KICK &&
        isHackerAdminPlayer(b.getIdentity()) &&
        sk &&
        sk.kickerId === b.getMyPlayerId() &&
        !this.isMovingAnim()
    );
  });

  readonly sameTileVictimNames = computed(() => {
    const sk = this.pendingSameTileKick();
    if (!sk) return '';
    return sk.victimIds
      .map((id) => this.playerNameById(id))
      .filter(Boolean)
      .join(', ');
  });

  readonly jailedPrisonersList = computed(() => {
    const st = this.state();
    const myId = this.bridge().getMyPlayerId();
    if (!st) return [];
    return st.players.filter((p) => p.id !== myId && !p.bankrupt && p.isJailed);
  });

  readonly jailedPrisonerNames = computed(() => {
    const names = this.jailedPrisonersList().map((p) => p.name);
    if (names.length <= 1) return names[0] ?? '';
    return `${names.slice(0, -1).join(', ')} và ${names[names.length - 1]}`;
  });

  readonly jailedPrisonerSliders = computed(() => {
    const map = this.prisonFinesMap();
    return this.jailedPrisonersList().map((p) => {
      const maxCash = Math.max(0, p.cash);
      const raw = map[p.id] ?? Math.min(100, maxCash);
      const fine = Math.max(0, Math.min(maxCash, raw));
      return {
        id: p.id,
        name: p.name,
        colorHex: getTokenColorDef(p.tokenColor).hex,
        maxCash,
        fine,
      };
    });
  });

  private isMyAdminTurn(): boolean {
    const b = this.bridge();
    const pending = this.pendingRent();
    return Boolean(
      isHackerAdminPlayer(b.getIdentity()) &&
        pending &&
        pending.payerId === b.getMyPlayerId() &&
        !this.isMovingAnim()
    );
  }

  readonly showRentModal = computed(() => {
    const st = this.state();
    return Boolean(
      st &&
        st.status === 'playing' &&
        st.phase === ADMIN_PHASE_RENT_DECISION &&
        this.isMyAdminTurn()
    );
  });

  readonly showJailModal = computed(() => {
    const st = this.state();
    return Boolean(
      st &&
        st.status === 'playing' &&
        st.phase === ADMIN_PHASE_JAIL_OWNER &&
        this.isMyAdminTurn()
    );
  });

  readonly showJailEscapeModal = computed(() => {
    const st = this.state();
    const b = this.bridge();
    const je = this.pendingJailEscape();
    return Boolean(
      st &&
        st.status === 'playing' &&
        st.phase === ADMIN_PHASE_JAIL_ESCAPE &&
        isHackerAdminPlayer(b.getIdentity()) &&
        je &&
        je.playerId === b.getMyPlayerId() &&
        !this.isMovingAnim()
    );
  });

  async onPayRent(): Promise<void> {
    const st = this.state();
    if (!st) return;
    this.bridge().playClick();
    await this.bridge().commitState(resolveAdminRentPay(st));
  }

  async onSkipRent(): Promise<void> {
    const st = this.state();
    if (!st) return;
    this.bridge().playClick();
    const excuse = pickRandomFrom(RENT_SKIP_EXCUSES, 'quên mang ví ở nhà');
    await this.bridge().commitState(resolveAdminRentSkip(st, excuse));
  }

  async onJailDecision(sendToJail: boolean): Promise<void> {
    const st = this.state();
    if (!st) return;
    this.bridge().playClick();
    const reason = sendToJail
      ? pickRandomFrom(JAIL_OWNER_REASONS, 'tội đòi tiền thuê quá gắt')
      : '';
    await this.bridge().commitState(resolveAdminJailOwner(st, sendToJail, reason));
  }

  async onJailEscapeDecision(leaveNow: boolean): Promise<void> {
    const st = this.state();
    if (!st) return;
    this.bridge().playClick();
    if (leaveNow) {
      const reason = pickRandomFrom(
        JAIL_LIKE_TO_LEAVE_REASONS,
        'ngồi trong này chán quá, thích thì bước ra thôi'
      );
      await this.bridge().commitState(resolveAdminJailEscapeBreakout(st, reason));
    } else {
      await this.bridge().commitState(resolveAdminJailEscapeStay(st));
    }
  }

  onCloseBuyoutDraft(): void {
    this.bridge().playClick();
    this.closeBuyoutDraft()?.();
  }

  onBuyoutSliderInput(event: Event): void {
    const info = this.buyoutDraftInfo();
    const val = Number((event.target as HTMLInputElement).value);
    if (!Number.isNaN(val) && info) {
      this.buyoutOfferPrice.set(Math.max(0, Math.min(info.sliderMax, val)));
    }
  }

  adjustBuyoutPrice(delta: number): void {
    const info = this.buyoutDraftInfo();
    if (!info) return;
    this.bridge().playClick();
    const next = Math.max(0, Math.min(info.sliderMax, info.effectiveOffer + delta));
    this.buyoutOfferPrice.set(next);
  }

  async onSubmitBuyout(): Promise<void> {
    const info = this.buyoutDraftInfo();
    const st = this.state();
    if (!info || !st) return;
    this.bridge().playClick();
    this.closeBuyoutDraft()?.();
    const next = requestAdminPropertyBuyout(
      st,
      this.bridge().getMyPlayerId(),
      info.tileId,
      info.effectiveOffer
    );
    await this.bridge().commitState(next, { background: true });
  }

  async onAcceptBuyout(): Promise<void> {
    const st = this.state();
    if (!st) return;
    this.bridge().playClick();
    await this.bridge().commitState(resolveAdminPropertyBuyout(st), { background: true });
  }

  onCloseCashGiftDraft(): void {
    this.bridge().playClick();
    this.closeCashGiftDraft()?.();
  }

  onCashGiftSliderInput(event: Event): void {
    const info = this.cashGiftDraftInfo();
    const val = Number((event.target as HTMLInputElement).value);
    if (!Number.isNaN(val) && info) {
      this.cashGiftAmount.set(Math.max(info.minAmount, Math.min(info.maxCash, val)));
    }
  }

  adjustCashGiftAmount(delta: number): void {
    const info = this.cashGiftDraftInfo();
    if (!info) return;
    this.bridge().playClick();
    const next = Math.max(info.minAmount, Math.min(info.maxCash, info.effectiveAmount + delta));
    this.cashGiftAmount.set(next);
  }

  async onSubmitCashGift(): Promise<void> {
    const info = this.cashGiftDraftInfo();
    const st = this.state();
    if (!info || !st || info.maxCash <= 0) return;
    this.bridge().playClick();
    this.closeCashGiftDraft()?.();
    const next = requestAdminCashGift(
      st,
      this.bridge().getMyPlayerId(),
      info.targetId,
      info.effectiveAmount
    );
    await this.bridge().commitState(next, { background: true });
  }

  async onAcceptCashGift(): Promise<void> {
    const st = this.state();
    if (!st) return;
    this.bridge().playClick();
    await this.bridge().commitState(resolveAdminCashGift(st), { background: true });
  }

  async onSameTileKickDecision(shouldKick: boolean): Promise<void> {
    const st = this.state();
    if (!st) return;
    this.bridge().playClick();
    const reason = shouldKick
      ? pickRandomFrom(SAME_TILE_KICK_REASONS, 'đứng lù lù giữa đường nhìn thấy ghét')
      : '';
    await this.bridge().commitState(resolveAdminSameTileKick(st, shouldKick, reason));
  }

  onClosePrisonPunishDraft(): void {
    this.bridge().playClick();
    this.closePrisonPunishDraft()?.();
  }

  onPrisonFineSliderInput(playerId: string, event: Event): void {
    const pr = this.jailedPrisonerSliders().find((x) => x.id === playerId);
    const val = Number((event.target as HTMLInputElement).value);
    if (!pr || Number.isNaN(val)) return;
    const clamped = Math.max(0, Math.min(pr.maxCash, Math.round(val)));
    this.prisonFinesMap.update((prev) => ({ ...prev, [playerId]: clamped }));
  }

  adjustPrisonFine(playerId: string, delta: number): void {
    const pr = this.jailedPrisonerSliders().find((x) => x.id === playerId);
    if (!pr) return;
    this.bridge().playClick();
    const clamped = Math.max(0, Math.min(pr.maxCash, pr.fine + delta));
    this.prisonFinesMap.update((prev) => ({ ...prev, [playerId]: clamped }));
  }

  onConfirmPrisonPunish(shouldPunish: boolean): void {
    this.bridge().playClick();
    if (shouldPunish) {
      const finesByPlayerId: Record<string, number> = {};
      for (const pr of this.jailedPrisonerSliders()) {
        finesByPlayerId[pr.id] = pr.fine;
      }
      this.confirmPrisonTeleport()?.({ finesByPlayerId });
    } else {
      this.confirmPrisonTeleport()?.();
    }
  }

  tileById(tileId: number) {
    return getTileById(tileId);
  }

  money(val: number): string {
    return formatMonopolyMoney(val);
  }

  playerNameById(id: string | null): string {
    if (!id) return '';
    return this.state()?.players.find((p) => p.id === id)?.name ?? '';
  }

  tileHeaderColor(tileId: number): string {
    const tile = getTileById(tileId);
    if (tile.colorGroup) return STREET_GROUP_COLORS[tile.colorGroup].bg;
    if (tile.type === 'transport') return '#334155';
    return '#0D9488';
  }
}
