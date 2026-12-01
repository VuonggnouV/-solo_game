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
        <a routerLink="/" (click)="sound.playClick()" class="arena-btn arena-btn-sm arena-btn-secondary text-xs sm:text-sm">
          <span>←</span>
          <span>Về sảnh</span>
        </a>
        <span
          class="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-amber-300"
        >
          🏯 CỜ TƯỚNG ARENA
        </span>
      </div>

      <!-- Title Banner -->
      <section
        class="relative overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-br from-red-950/45 via-[#111827] to-[#090D16] p-5 sm:p-6 mb-6 shadow-[0_12px_35px_rgba(0,0,0,0.45)]"
      >
        <h1 class="font-display text-2xl sm:text-4xl font-extrabold text-slate-50 mb-1.5">
          Sảnh Đấu Cờ Tướng
        </h1>
        <p class="text-sm sm:text-base text-slate-300">
          Sở Hà Hán Giới — Đỏ đi trước, mỗi bên
          <span class="font-mono font-extrabold text-amber-300 bg-[#060911] px-2 py-0.5 rounded-md border border-slate-700">10:00</span>.
          Đầy đủ luật cản Mã, chặn mắt Tượng, Pháo có ngòi, chống lộ mặt Tướng & khán giả xem trực tiếp.
        </p>
      </section>

      @if (errorMsg()) {
        <div
          class="mb-5 rounded-xl border border-red-500/50 bg-red-500/15 px-4 py-3 text-sm font-semibold text-red-200"
        >
          ⚠️ {{ errorMsg() }}
        </div>
      }

      <!-- 2 Columns: Create / Join -->
      <div class="grid grid-cols-1 gap-5 md:grid-cols-2">
        <!-- Card 1: Create Room -->
        <section class="arena-panel flex flex-col justify-between p-5 sm:p-6">
          <div>
            <div class="flex items-center gap-3 mb-4">
              <span
                class="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/15 text-xl shadow-[0_0_16px_rgba(245,158,11,0.2)]"
              >
                ⚔️
              </span>
              <div>
                <h2 class="font-display text-xl font-extrabold text-slate-50">Tạo phòng mới</h2>
                <p class="text-xs text-slate-400">
                  Chọn phe quân và gửi link mời cho đối thủ
                </p>
              </div>
            </div>

            <div class="mt-4 mb-5">
              <p class="text-xs sm:text-sm font-bold text-slate-300 mb-2.5">Bạn muốn cầm quân nào?</p>
              <div class="grid grid-cols-3 gap-2.5">
                <button
                  type="button"
                  (click)="selectSide('red')"
                  class="arena-btn flex-col gap-1 py-2.5 text-xs sm:text-sm"
                  [class]="
                    sidePref() === 'red'
                      ? 'border-red-400 bg-red-500/20 text-red-200 shadow-[0_0_16px_rgba(239,68,68,0.28)]'
                      : 'arena-btn-secondary text-slate-300'
                  "
                >
                  <span class="text-xl font-extrabold text-red-400 leading-none">帥</span>
                  <span>Quân Đỏ</span>
                </button>

                <button
                  type="button"
                  (click)="selectSide('random')"
                  class="arena-btn flex-col gap-1 py-2.5 text-xs sm:text-sm"
                  [class]="
                    sidePref() === 'random'
                      ? 'border-violet-400 bg-violet-500/20 text-violet-200 shadow-[0_0_16px_rgba(139,92,246,0.28)]'
                      : 'arena-btn-secondary text-slate-300'
                  "
                >
                  <span class="text-xl leading-none">🎲</span>
                  <span>Ngẫu nhiên</span>
                </button>

                <button
                  type="button"
                  (click)="selectSide('black')"
                  class="arena-btn flex-col gap-1 py-2.5 text-xs sm:text-sm"
                  [class]="
                    sidePref() === 'black'
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200 shadow-[0_0_16px_rgba(6,182,212,0.28)]'
                      : 'arena-btn-secondary text-slate-300'
                  "
                >
                  <span class="text-xl font-extrabold text-slate-100 leading-none">將</span>
                  <span>Quân Đen</span>
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            (click)="handleCreateRoom()"
            [disabled]="creating()"
            class="arena-btn arena-btn-primary w-full text-base"
          >
            @if (creating()) {
              <span>⏳ Đang tạo phòng...</span>
            } @else {
              <span>✨ Tạo phòng Cờ Tướng</span>
            }
          </button>
        </section>

        <!-- Card 2: Join Room -->
        <section class="arena-panel flex flex-col justify-between p-5 sm:p-6">
          <div>
            <div class="flex items-center gap-3 mb-4">
              <span
                class="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-500/40 bg-cyan-500/15 text-xl shadow-[0_0_16px_rgba(6,182,212,0.2)]"
              >
                🔑
              </span>
              <div>
                <h2 class="font-display text-xl font-extrabold text-slate-50">Tham gia phòng</h2>
                <p class="text-xs text-slate-400">
                  Nhập mã 6 ký tự từ bạn bè (hoặc vào xem trực tiếp)
                </p>
              </div>
            </div>

            <form (ngSubmit)="handleJoinRoom()" class="mt-4 space-y-4">
              <div>
                <label for="xq-room-code" class="block text-xs sm:text-sm font-bold text-slate-300 mb-2">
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
                  class="arena-input text-center font-mono text-xl sm:text-2xl font-extrabold tracking-[0.28em] uppercase text-cyan-300"
                />
              </div>

              <button
                type="submit"
                [disabled]="joining() || joinCode().trim().length < 4"
                class="arena-btn arena-btn-gold w-full text-base"
              >
                @if (joining()) {
                  <span>⏳ Đang tìm phòng...</span>
                } @else {
                  <span>🚪 Vào phòng ngay</span>
                }
              </button>
            </form>
          </div>

          <p class="mt-4 text-xs text-slate-400 text-center">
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
