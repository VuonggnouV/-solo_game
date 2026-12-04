import { Component, computed, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MonopolyRoomBridge } from '../../core/extensions/monopoly.extension';
import { STREET_GROUP_COLORS, getTileById } from '../../games/monopoly/monopoly.data';
import { MonopolyGameState, formatMonopolyMoney } from '../../games/monopoly/monopoly.models';
import { isHackerAdminPlayer } from '../core/admin-auth.config';
import {
  loadJailOwnerReasons,
  loadRentSkipExcuses,
  pickRandomFrom,
  resetJailOwnerReasons,
  resetRentSkipExcuses,
  saveJailOwnerReasons,
  saveRentSkipExcuses,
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
  imports: [FormsModule],
  template: `
    <!-- MODAL A: RENT DECISION (PAY OR SKIP WITH FUNNY EXCUSE) -->
    @if (showRentModal() && pendingRent(); as ar) {
      @let arTile = tileById(ar.tileId);
      <div class="fixed inset-0 z-[65] flex items-center justify-center bg-slate-900/65 p-3 backdrop-blur-xs">
        <div class="mono-card animate-pop-in flex max-h-[90dvh] w-[94vw] max-w-md flex-col overflow-hidden bg-white">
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
            <span class="shrink-0 rounded-xl border-2 border-slate-900 bg-white px-2.5 py-1 font-mono text-sm font-black text-slate-950">
              {{ phaseCountdownSec() ?? 0 }}s
            </span>
          </div>

          <div class="mono-hide-scrollbar flex-1 overflow-y-auto p-4 space-y-3 text-sm font-bold text-slate-800">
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

            <!-- Editable Funny Excuses Manager -->
            <div class="border-t-2 border-slate-200 pt-2.5">
              <button
                type="button"
                (click)="showRentExcuseEditor.update((v) => !v)"
                class="flex w-full items-center justify-between rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-black text-slate-700 hover:bg-slate-200 cursor-pointer"
              >
                <span>Danh sách lý do không trả ({{ rentExcuses().length }})</span>
                <span>{{ showRentExcuseEditor() ? '▲ Ẩn' : '▼ Chỉnh sửa' }}</span>
              </button>

              @if (showRentExcuseEditor()) {
                <div class="mt-2 space-y-2 rounded-xl border border-slate-300 bg-slate-50 p-2.5">
                  <div class="flex gap-1.5">
                    <input
                      type="text"
                      name="newRentExcuse"
                      [ngModel]="newRentExcuseText()"
                      (ngModelChange)="newRentExcuseText.set($event)"
                      (keydown.enter)="$event.preventDefault(); addRentExcuse()"
                      placeholder="Thêm lý do mới..."
                      class="flex-1 rounded-lg border border-slate-400 bg-white px-2.5 py-1 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                    <button
                      type="button"
                      (click)="addRentExcuse()"
                      class="mono-candy-btn mono-candy-btn-sm bg-amber-300 px-2.5 text-xs text-slate-950"
                    >
                      Thêm
                    </button>
                  </div>

                  <div class="max-h-36 overflow-y-auto space-y-1 pr-0.5">
                    @for (ex of rentExcuses(); track $index; let idx = $index) {
                      <div class="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs">
                        <input
                          type="text"
                          [ngModel]="ex"
                          (ngModelChange)="updateRentExcuse(idx, $event)"
                          [name]="'rentEx_' + idx"
                          class="flex-1 bg-transparent font-semibold text-slate-800 focus:outline-none"
                        />
                        <button
                          type="button"
                          (click)="removeRentExcuse(idx)"
                          class="shrink-0 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-black text-rose-700 hover:bg-rose-200 cursor-pointer"
                          title="Xóa lý do"
                        >
                          ✕
                        </button>
                      </div>
                    }
                  </div>

                  <div class="text-right">
                    <button
                      type="button"
                      (click)="resetRentExcuses()"
                      class="text-[11px] font-extrabold text-slate-500 underline hover:text-slate-900 cursor-pointer"
                    >
                      Khôi phục mặc định
                    </button>
                  </div>
                </div>
              }
            </div>
          </div>
        </div>
      </div>
    }

    <!-- MODAL B: JAIL LANDLORD DECISION -->
    @if (showJailModal() && pendingRent(); as aj) {
      <div class="fixed inset-0 z-[65] flex items-center justify-center bg-slate-900/65 p-3 backdrop-blur-xs">
        <div class="mono-card animate-pop-in flex max-h-[90dvh] w-[94vw] max-w-md flex-col overflow-hidden bg-white">
          <div class="flex items-center justify-between border-b-2 border-slate-900 bg-orange-400 px-4 py-3 text-slate-950">
            <div class="min-w-0">
              <div class="text-[10px] font-black uppercase tracking-wider">🎭 Quyền tối cao • Trừng phạt</div>
              <h3 class="truncate text-base font-black">
                Đá {{ playerNameById(aj.ownerId) }} vào tù?
              </h3>
            </div>
            <span class="shrink-0 rounded-xl border-2 border-slate-900 bg-white px-2.5 py-1 font-mono text-sm font-black text-slate-950">
              {{ phaseCountdownSec() ?? 0 }}s
            </span>
          </div>

          <div class="mono-hide-scrollbar flex-1 overflow-y-auto p-4 space-y-3 text-sm font-bold text-slate-800">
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

            <!-- Editable Jail Reasons Manager -->
            <div class="border-t-2 border-slate-200 pt-2.5">
              <button
                type="button"
                (click)="showJailReasonEditor.update((v) => !v)"
                class="flex w-full items-center justify-between rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-black text-slate-700 hover:bg-slate-200 cursor-pointer"
              >
                <span>Danh sách lý do đá vào tù ({{ jailReasons().length }})</span>
                <span>{{ showJailReasonEditor() ? '▲ Ẩn' : '▼ Chỉnh sửa' }}</span>
              </button>

              @if (showJailReasonEditor()) {
                <div class="mt-2 space-y-2 rounded-xl border border-slate-300 bg-slate-50 p-2.5">
                  <div class="flex gap-1.5">
                    <input
                      type="text"
                      name="newJailReason"
                      [ngModel]="newJailReasonText()"
                      (ngModelChange)="newJailReasonText.set($event)"
                      (keydown.enter)="$event.preventDefault(); addJailReason()"
                      placeholder="Thêm lý do đá vào tù..."
                      class="flex-1 rounded-lg border border-slate-400 bg-white px-2.5 py-1 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-400"
                    />
                    <button
                      type="button"
                      (click)="addJailReason()"
                      class="mono-candy-btn mono-candy-btn-sm bg-orange-300 px-2.5 text-xs text-slate-950"
                    >
                      Thêm
                    </button>
                  </div>

                  <div class="max-h-36 overflow-y-auto space-y-1 pr-0.5">
                    @for (jr of jailReasons(); track $index; let idx = $index) {
                      <div class="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs">
                        <input
                          type="text"
                          [ngModel]="jr"
                          (ngModelChange)="updateJailReason(idx, $event)"
                          [name]="'jailRs_' + idx"
                          class="flex-1 bg-transparent font-semibold text-slate-800 focus:outline-none"
                        />
                        <button
                          type="button"
                          (click)="removeJailReason(idx)"
                          class="shrink-0 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-black text-rose-700 hover:bg-rose-200 cursor-pointer"
                          title="Xóa lý do"
                        >
                          ✕
                        </button>
                      </div>
                    }
                  </div>

                  <div class="text-right">
                    <button
                      type="button"
                      (click)="resetJailReasons()"
                      class="text-[11px] font-extrabold text-slate-500 underline hover:text-slate-900 cursor-pointer"
                    >
                      Khôi phục mặc định
                    </button>
                  </div>
                </div>
              }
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

  readonly rentExcuses = signal<string[]>(loadRentSkipExcuses());
  readonly jailReasons = signal<string[]>(loadJailOwnerReasons());
  readonly showRentExcuseEditor = signal<boolean>(false);
  readonly showJailReasonEditor = signal<boolean>(false);
  readonly newRentExcuseText = signal<string>('');
  readonly newJailReasonText = signal<string>('');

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
    const excuse = pickRandomFrom(this.rentExcuses(), 'quên mang ví ở nhà');
    await this.bridge().commitState(resolveAdminRentSkip(st, excuse));
  }

  async onJailDecision(sendToJail: boolean): Promise<void> {
    const st = this.state();
    if (!st) return;
    this.bridge().playClick();
    const reason = sendToJail
      ? pickRandomFrom(this.jailReasons(), 'tội đòi tiền thuê quá gắt')
      : '';
    await this.bridge().commitState(resolveAdminJailOwner(st, sendToJail, reason));
  }

  addRentExcuse(): void {
    const text = this.newRentExcuseText().trim();
    if (!text) return;
    this.rentExcuses.set(saveRentSkipExcuses([...this.rentExcuses(), text]));
    this.newRentExcuseText.set('');
  }

  updateRentExcuse(index: number, value: string): void {
    const copy = [...this.rentExcuses()];
    copy[index] = value;
    this.rentExcuses.set(copy);
    saveRentSkipExcuses(copy);
  }

  removeRentExcuse(index: number): void {
    const copy = this.rentExcuses().filter((_, i) => i !== index);
    if (copy.length === 0) return;
    this.rentExcuses.set(saveRentSkipExcuses(copy));
  }

  resetRentExcuses(): void {
    this.rentExcuses.set(resetRentSkipExcuses());
  }

  addJailReason(): void {
    const text = this.newJailReasonText().trim();
    if (!text) return;
    this.jailReasons.set(saveJailOwnerReasons([...this.jailReasons(), text]));
    this.newJailReasonText.set('');
  }

  updateJailReason(index: number, value: string): void {
    const copy = [...this.jailReasons()];
    copy[index] = value;
    this.jailReasons.set(copy);
    saveJailOwnerReasons(copy);
  }

  removeJailReason(index: number): void {
    const copy = this.jailReasons().filter((_, i) => i !== index);
    if (copy.length === 0) return;
    this.jailReasons.set(saveJailOwnerReasons(copy));
  }

  resetJailReasons(): void {
    this.jailReasons.set(resetJailOwnerReasons());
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
