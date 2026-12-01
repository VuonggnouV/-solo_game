import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IdentityService } from '../../../../core/services/identity.service';
import { SoundService } from '../../../../core/services/sound.service';
import { ToastService } from '../../../../core/services/toast.service';
import { XiangqiColorPref } from '../../models/xiangqi.models';
import { XiangqiService } from '../../services/xiangqi.service';

@Component({
  selector: 'app-xiangqi-lobby',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    <main class="mx-auto max-w-5xl px-3 py-5 sm:px-5 sm:py-8">
      <!-- Top Breadcrumb -->
      <div class="flex items-center justify-between gap-2 mb-5">
        <a routerLink="/" (click)="sound.playClick()" class="neo-btn neo-btn-sm bg-white text-xs sm:text-sm">
          <span>←</span>
          <span>Về sảnh</span>
        </a>
        <span class="neo-badge bg-neo-coral/80">🏯 CỜ TƯỚNG MULTIPLAYER</span>
      </div>

      <!-- Title Banner -->
      <section class="neo-card-lg bg-neo-coral/30 p-5 sm:p-6 mb-6">
        <h1 class="font-display text-2xl sm:text-4xl font-extrabold text-ink mb-1.5">
          Sảnh Đấu Cờ Tướng
        </h1>
        <p class="text-sm sm:text-base font-semibold text-ink/80">
          Sở Hà Hán Giới — Đỏ đi trước, mỗi bên
          <span class="font-mono font-extrabold bg-white px-1.5 py-0.5 rounded border border-ink">10:00</span>.
          Đầy đủ luật cản Mã, chặn mắt Tượng, Pháo có ngòi, chống lộ mặt Tướng & khán giả xem trực tiếp!
        </p>
      </section>

      @if (errorMsg()) {
        <div
          class="mb-5 rounded-xl border-2 border-ink bg-neo-coral/25 px-4 py-3 text-sm font-bold text-ink shadow-[4px_4px_0px_#111]"
        >
          ⚠️ {{ errorMsg() }}
        </div>
      }

      <!-- 2 Columns: Create / Join -->
      <div class="grid grid-cols-1 gap-5 md:grid-cols-2">
        <!-- Card 1: Create Room -->
        <section class="neo-card-lg flex flex-col justify-between bg-white p-5 sm:p-6">
          <div>
            <div class="flex items-center gap-2.5 mb-3">
              <span
                class="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-ink bg-neo-yellow text-xl shadow-[3px_3px_0px_#111]"
              >
                ⚔️
              </span>
              <div>
                <h2 class="font-display text-xl font-extrabold text-ink">Tạo phòng mới</h2>
                <p class="text-xs font-semibold text-neutral-600">
                  Chọn phe quân và gửi link mời cho đối thủ
                </p>
              </div>
            </div>

            <div class="mt-4 mb-5">
              <p class="text-xs sm:text-sm font-extrabold text-ink mb-2">Bạn muốn cầm quân nào?</p>
              <div class="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  (click)="selectSide('red')"
                  class="neo-btn flex-col gap-1 py-2.5 text-xs sm:text-sm"
                  [class]="sidePref() === 'red' ? 'bg-neo-coral' : 'bg-cream'"
                >
                  <span class="text-xl font-extrabold text-[#B91C1C] leading-none">帥</span>
                  <span>Quân Đỏ</span>
                </button>

                <button
                  type="button"
                  (click)="selectSide('random')"
                  class="neo-btn flex-col gap-1 py-2.5 text-xs sm:text-sm"
                  [class]="sidePref() === 'random' ? 'bg-neo-purple' : 'bg-cream'"
                >
                  <span class="text-xl leading-none">🎲</span>
                  <span>Ngẫu nhiên</span>
                </button>

                <button
                  type="button"
                  (click)="selectSide('black')"
                  class="neo-btn flex-col gap-1 py-2.5 text-xs sm:text-sm"
                  [class]="sidePref() === 'black' ? 'bg-neo-lime' : 'bg-cream'"
                >
                  <span class="text-xl font-extrabold text-ink leading-none">將</span>
                  <span>Quân Đen</span>
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            (click)="handleCreateRoom()"
            [disabled]="creating()"
            class="neo-btn w-full bg-neo-yellow text-base"
          >
            @if (creating()) {
              <span>⏳ Đang tạo phòng...</span>
            } @else {
              <span>✨ Tạo phòng Cờ Tướng</span>
            }
          </button>
        </section>

        <!-- Card 2: Join Room -->
        <section class="neo-card-lg flex flex-col justify-between bg-white p-5 sm:p-6">
          <div>
            <div class="flex items-center gap-2.5 mb-3">
              <span
                class="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-ink bg-neo-sky text-xl shadow-[3px_3px_0px_#111]"
              >
                🔑
              </span>
              <div>
                <h2 class="font-display text-xl font-extrabold text-ink">Tham gia phòng</h2>
                <p class="text-xs font-semibold text-neutral-600">
                  Nhập mã 6 ký tự từ bạn bè (hoặc vào xem trực tiếp)
                </p>
              </div>
            </div>

            <form (ngSubmit)="handleJoinRoom()" class="mt-4 space-y-4">
              <div>
                <label for="xq-room-code" class="block text-xs sm:text-sm font-extrabold text-ink mb-2">
                  Mã phòng (6 ký tự)
                </label>
                <input
                  id="xq-room-code"
                  name="roomCode"
                  type="text"
                  maxlength="6"
                  [ngModel]="joinCode()"
                  (ngModelChange)="onCodeInput($event)"
                  placeholder="VD: AB12CD"
                  autocomplete="off"
                  class="neo-input text-center font-mono text-xl sm:text-2xl font-extrabold tracking-[0.28em] uppercase"
                />
              </div>

              <button
                type="submit"
                [disabled]="joining() || joinCode().trim().length < 4"
                class="neo-btn w-full bg-neo-lime text-base"
              >
                @if (joining()) {
                  <span>⏳ Đang tìm phòng...</span>
                } @else {
                  <span>🚪 Vào phòng ngay</span>
                }
              </button>
            </form>
          </div>

          <p class="mt-4 text-xs font-semibold text-neutral-500 text-center">
            Phòng đủ 2 người? Bạn vẫn có thể vào với vai trò 👁️ Khán giả!
          </p>
        </section>
      </div>
    </main>
  `,
})
export class XiangqiLobbyComponent {
  private readonly xiangqiService = inject(XiangqiService);
  private readonly identity = inject(IdentityService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  readonly sound = inject(SoundService);

  readonly sidePref = signal<XiangqiColorPref>('random');
  readonly joinCode = signal<string>('');
  readonly creating = signal<boolean>(false);
  readonly joining = signal<boolean>(false);
  readonly errorMsg = signal<string>('');

  selectSide(pref: XiangqiColorPref): void {
    this.sound.playClick();
    this.sidePref.set(pref);
  }

  onCodeInput(value: string): void {
    this.joinCode.set(value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6));
    this.errorMsg.set('');
  }

  handleCreateRoom(): void {
    this.sound.playClick();
    this.errorMsg.set('');

    this.identity.requireIdentity(async () => {
      const player = this.identity.player();
      if (!player) return;

      this.creating.set(true);
      try {
        const res = await this.xiangqiService.createRoom(player, this.sidePref());
        if (!res.ok || !res.data) {
          this.errorMsg.set(res.error ?? 'Không thể tạo phòng.');
          return;
        }
        this.toast.show(`Đã tạo phòng Cờ Tướng ${res.data}!`, 'success');
        await this.router.navigate(['/xiangqi', res.data]);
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
        const check = await this.xiangqiService.getRoom(code);
        if (!check.ok || !check.data) {
          this.errorMsg.set(check.error ?? 'Không tìm thấy phòng.');
          return;
        }
        await this.router.navigate(['/xiangqi', check.data.room_code]);
      } finally {
        this.joining.set(false);
      }
    });
  }
}
