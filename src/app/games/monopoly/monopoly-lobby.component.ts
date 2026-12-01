import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IdentityService } from '../../core/services/identity.service';
import { SoundService } from '../../core/services/sound.service';
import { ToastService } from '../../core/services/toast.service';
import { MonopolyGuideModalComponent } from './monopoly-guide-modal.component';
import { MonopolyService } from './monopoly.service';

@Component({
  selector: 'app-monopoly-lobby',
  standalone: true,
  imports: [FormsModule, RouterLink, MonopolyGuideModalComponent],
  template: `
    <div class="mono-theme relative overflow-x-hidden pb-10">
      <!-- Top Bar -->
      <header class="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-3 sm:px-5">
        <a
          routerLink="/"
          (click)="sound.playClick()"
          class="mono-candy-btn mono-candy-btn-sm bg-white text-slate-900 text-xs sm:text-sm"
        >
          ← Thoát về PlayBox
        </a>

        <div class="flex items-center gap-2">
          <button
            type="button"
            (click)="showGuide.set(true)"
            class="mono-candy-btn mono-candy-btn-sm bg-amber-300 text-slate-900 text-xs sm:text-sm"
          >
            Luật & Bảng giá
          </button>
          <button
            type="button"
            (click)="sound.toggle()"
            class="mono-candy-btn mono-candy-btn-sm bg-white text-slate-900 text-xs sm:text-sm"
          >
            Âm thanh: {{ sound.enabled() ? 'Bật' : 'Tắt' }}
          </button>
        </div>
      </header>

      <main class="mx-auto max-w-5xl px-3 pt-2 sm:px-5">
        <!-- Hero Banner -->
        <section
          class="mono-card relative overflow-hidden bg-gradient-to-br from-[#FFFBEB] via-[#FEF3C7] to-[#D1FAE5] p-6 sm:p-8 mb-6"
        >
          <div class="max-w-2xl">
            <span
              class="inline-block rounded-xl border-2 border-slate-900 bg-emerald-400 px-3 py-1 text-xs font-black uppercase tracking-wider text-slate-900 mb-3"
            >
              2–4 NGƯỜI CHƠI • KHÁN GIẢ TRỰC TIẾP
            </span>
            <h1 class="text-3xl sm:text-5xl font-black tracking-tight text-slate-900 mb-2">
              Cờ Tỉ Phú Quy Nhơn
            </h1>
            <p class="text-sm sm:text-base font-bold text-slate-700">
              Bản đồ 40 ô đường phố phố biển Quy Nhơn — vốn khởi đầu
              <span class="rounded-md border border-slate-900 bg-white px-1.5 py-0.5 font-mono font-black text-emerald-700">1tr500</span>,
              giới hạn trận
              <span class="rounded-md border border-slate-900 bg-white px-1.5 py-0.5 font-mono font-black text-amber-700">60:00</span>.
            </p>
          </div>
        </section>

        @if (errorMsg()) {
          <div
            class="mb-5 rounded-2xl border-2 border-slate-900 bg-rose-200 px-4 py-3 text-sm font-extrabold text-slate-900"
          >
            {{ errorMsg() }}
          </div>
        }

        <!-- 2 Cards: Create & Join -->
        <div class="grid grid-cols-1 gap-5 md:grid-cols-2">
          <!-- Create Room -->
          <section class="mono-card flex flex-col justify-between bg-white p-5 sm:p-6">
            <div>
              <span
                class="inline-block rounded-lg border-2 border-slate-900 bg-amber-300 px-2.5 py-0.5 text-xs font-black uppercase text-slate-900 mb-2"
              >
                Tạo bàn mới
              </span>
              <h2 class="text-2xl font-black text-slate-900 mb-2">Mở phòng Cờ Tỉ Phú</h2>
              <p class="text-sm font-semibold text-slate-600 mb-5">
                Tạo phòng chờ cho tối đa 4 người chơi. Mỗi người chọn 1 màu quân cờ riêng biệt, gửi link mời bạn bè vào là chiến ngay.
              </p>

              <div class="mb-5 grid grid-cols-2 gap-2 text-xs font-extrabold text-slate-800">
                <div class="rounded-xl border-2 border-slate-900 bg-sky-100 p-2.5">
                  Vốn khởi đầu: <span class="font-mono text-emerald-700">1tr500</span>
                </div>
                <div class="rounded-xl border-2 border-slate-900 bg-emerald-100 p-2.5">
                  Qua Bắt đầu: <span class="font-mono text-emerald-700">+200k</span>
                </div>
                <div class="rounded-xl border-2 border-slate-900 bg-amber-100 p-2.5">
                  Thời lượng: <span class="font-mono">60 phút</span>
                </div>
                <div class="rounded-xl border-2 border-slate-900 bg-pink-100 p-2.5">
                  Đấu giá phá sản: <span class="font-mono">15s / 5s</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              (click)="handleCreateRoom()"
              [disabled]="creating() || createCooldown() > 0"
              class="mono-candy-btn w-full bg-amber-400 text-base text-slate-950"
            >
              @if (creating()) {
                <span>Đang tạo phòng...</span>
              } @else if (createCooldown() > 0) {
                <span>Chờ {{ createCooldown() }}s để tạo tiếp...</span>
              } @else {
                <span>Tạo phòng chơi ngay</span>
              }
            </button>
          </section>

          <!-- Join Room -->
          <section class="mono-card flex flex-col justify-between bg-white p-5 sm:p-6">
            <div>
              <span
                class="inline-block rounded-lg border-2 border-slate-900 bg-sky-300 px-2.5 py-0.5 text-xs font-black uppercase text-slate-900 mb-2"
              >
                Vào phòng có sẵn
              </span>
              <h2 class="text-2xl font-black text-slate-900 mb-2">Tham gia bằng mã phòng</h2>
              <p class="text-sm font-semibold text-slate-600 mb-4">
                Nhập mã 6 ký tự từ bạn bè để ngồi vào bàn (người thứ 5 trở đi tự động trở thành Khán giả).
              </p>

              <form (ngSubmit)="handleJoinRoom()" class="space-y-4">
                <div>
                  <label for="mono-code-input" class="block text-xs font-black uppercase text-slate-700 mb-1.5">
                    Mã phòng (6 ký tự)
                  </label>
                  <input
                    id="mono-code-input"
                    name="roomCode"
                    type="text"
                    maxlength="6"
                    [ngModel]="joinCode()"
                    (ngModelChange)="onCodeInput($event)"
                    placeholder="VD: QN8899"
                    autocomplete="off"
                    class="w-full min-h-[48px] rounded-2xl border-2 border-slate-900 bg-[#FFFDF7] px-4 py-2 text-center font-mono text-2xl font-black tracking-[0.28em] uppercase text-slate-900 focus:outline-none focus:ring-4 focus:ring-sky-300"
                  />
                </div>

                <button
                  type="submit"
                  [disabled]="joining() || joinCode().trim().length < 4"
                  class="mono-candy-btn w-full bg-emerald-400 text-base text-slate-950"
                >
                  @if (joining()) {
                    <span>Đang tìm phòng...</span>
                  } @else {
                    <span>Vào phòng ngay</span>
                  }
                </button>
              </form>
            </div>

            <p class="mt-4 text-center text-xs font-bold text-slate-500">
              Bạn cũng có thể vào trực tiếp qua đường link mời từ bạn bè.
            </p>
          </section>
        </div>
      </main>

      <app-monopoly-guide-modal [open]="showGuide()" (closed)="showGuide.set(false)" />
    </div>
  `,
})
export class MonopolyLobbyComponent {
  private readonly monopolyService = inject(MonopolyService);
  private readonly identity = inject(IdentityService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  readonly sound = inject(SoundService);

  readonly joinCode = signal<string>('');
  readonly creating = signal<boolean>(false);
  readonly joining = signal<boolean>(false);
  readonly errorMsg = signal<string>('');
  readonly showGuide = signal<boolean>(false);
  readonly createCooldown = signal<number>(0);

  private startCreateCooldown(): void {
    this.createCooldown.set(5);
    const timer = setInterval(() => {
      const next = this.createCooldown() - 1;
      if (next <= 0) {
        this.createCooldown.set(0);
        clearInterval(timer);
      } else {
        this.createCooldown.set(next);
      }
    }, 1000);
  }

  onCodeInput(val: string): void {
    this.joinCode.set(val.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6));
    this.errorMsg.set('');
  }

  handleCreateRoom(): void {
    if (this.creating() || this.createCooldown() > 0) return;
    this.sound.playClick();
    this.errorMsg.set('');

    this.identity.requireIdentity(async () => {
      const player = this.identity.player();
      if (!player) return;

      this.creating.set(true);
      this.startCreateCooldown();
      try {
        const res = await this.monopolyService.createRoom(player);
        if (!res.ok || !res.data) {
          this.errorMsg.set(res.error ?? 'Không thể tạo phòng.');
          return;
        }
        this.toast.show(`Đã tạo phòng Cờ Tỉ Phú ${res.data}!`, 'success');
        await this.router.navigate(['/monopoly', res.data]);
      } finally {
        this.creating.set(false);
      }
    });
  }

  handleJoinRoom(): void {
    const code = this.joinCode().trim().toUpperCase();
    if (code.length < 4) {
      this.errorMsg.set('Vui lòng nhập mã phòng hợp lệ.');
      return;
    }

    this.sound.playClick();
    this.errorMsg.set('');

    this.identity.requireIdentity(async () => {
      this.joining.set(true);
      try {
        const res = await this.monopolyService.getRoom(code);
        if (!res.ok || !res.data) {
          this.errorMsg.set(res.error ?? 'Không tìm thấy phòng.');
          return;
        }
        await this.router.navigate(['/monopoly', res.data.room_code]);
      } finally {
        this.joining.set(false);
      }
    });
  }
}
