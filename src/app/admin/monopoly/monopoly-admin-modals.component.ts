import { Component, computed, input } from '@angular/core';
import { MonopolyRoomBridge } from '../../core/extensions/monopoly.extension';
import { STREET_GROUP_COLORS, getTileById } from '../../games/monopoly/monopoly.data';
import { MonopolyGameState, formatMonopolyMoney } from '../../games/monopoly/monopoly.models';
import { isHackerAdminPlayer } from '../core/admin-auth.config';
import {
  JAIL_OWNER_REASONS,
  RENT_SKIP_EXCUSES,
  pickRandomFrom,
} from './monopoly-admin.config';
import {
  ADMIN_PHASE_JAIL_OWNER,
  ADMIN_PHASE_RENT_DECISION,
  getAdminExt,
  resolveAdminJailOwner,
  resolveAdminRentPay,
  resolveAdminRentSkip,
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
  `,
})
export class MonopolyAdminModalsComponent {
  readonly bridge = input.required<MonopolyRoomBridge>();
  readonly state = input<MonopolyGameState | null>(null);
  readonly isMovingAnim = input<boolean>(false);
  readonly busy = input<boolean>(false);
  readonly phaseCountdownSec = input<number | null>(null);

  readonly pendingRent = computed(() => getAdminExt(this.state()).pendingRent ?? null);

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
