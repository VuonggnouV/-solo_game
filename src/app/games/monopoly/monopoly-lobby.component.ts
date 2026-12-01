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
    <main class="mx-auto max-w-5xl px-3 py-5 sm:px-5 sm:py-8">
      <!-- Top Breadcrumb -->
      <div class="flex flex-wrap items-center justify-between gap-2 mb-5">
        <a routerLink="/" (click)="sound.playClick()" class="arena-btn arena-btn-sm arena-btn-secondary text-xs sm:text-sm">
          <span>←</span>
          <span>Về sảnh</span>
        </a>

        <div class="flex items-center gap-2">
          <button
            type="button"
            (click)="showGuide.set(true)"
            class="arena-btn arena-btn-sm arena-btn-secondary text-xs sm:text-sm"
          >
            Luật & Bảng giá
          </button>
          <span
            class="inline-flex items-center gap-1.5 rounded-lg border-2 border-emerald-500/50 bg-emerald-500/15 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-emerald-500"
          >
            🎲 CỜ TỈ PHÚ ARENA
          </span>
        </div>
      </div>

      <!-- Title Banner -->
      <section class="arena-panel arena-banner-chess p-5 sm:p-6 mb-6">
        <h1 class="font-display text-2xl sm:text-4xl font-extrabold text-main mb-1.5">
          Sảnh Đấu Cờ Tỉ Phú Quy Nhơn
        </h1>
        <p class="text-sm sm:text-base font-medium text-sub">
          Bản đồ 40 ô Quy Nhơn cho
          <span class="arena-chip font-mono font-extrabold text-cyan-500 px-2 py-0.5 rounded-md">2–4 người</span>,
          vốn khởi đầu
          <span class="arena-chip font-mono font-extrabold text-emerald-500 px-2 py-0.5 rounded-md">1tr500</span>,
          thời lượng
          <span class="arena-chip font-mono font-extrabold text-amber-500 px-2 py-0.5 rounded-md">60:00</span>.
        </p>
      </section>

      @if (errorMsg()) {
        <div
          class="mb-5 rounded-xl border-2 border-red-500/60 bg-red-500/15 px-4 py-3 text-sm font-bold text-red-500"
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
                class="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-emerald-500/50 bg-emerald-500/15 text-xl"
              >
                ⚔️
              </span>
              <div>
                <h2 class="font-display text-xl font-extrabold text-main">Tạo phòng mới</h2>
                <p class="text-xs font-medium text-muted">
                  Mở bàn 2–4 người chơi và gửi link mời bạn bè
                </p>
              </div>
            </div>

            <div class="mt-4 mb-5 grid grid-cols-2 gap-2.5 text-xs font-bold">
              <div class="arena-subpanel p-2.5">
                <div class="text-muted">Vốn khởi đầu</div>
                <div class="font-mono text-sm font-extrabold text-emerald-500">1tr500</div>
              </div>
              <div class="arena-subpanel p-2.5">
                <div class="text-muted">Qua Bắt đầu</div>
                <div class="font-mono text-sm font-extrabold text-cyan-500">+200k</div>
              </div>
              <div class="arena-subpanel p-2.5">
                <div class="text-muted">Thời lượng trận</div>
                <div class="font-mono text-sm font-extrabold text-amber-500">60 phút</div>
              </div>
              <div class="arena-subpanel p-2.5">
                <div class="text-muted">Đấu giá phá sản</div>
                <div class="font-mono text-sm font-extrabold text-main">15s / 5s</div>
              </div>
            </div>
          </div>

          <button
            type="button"
            (click)="handleCreateRoom()"
            [disabled]="creating() || createCooldown() > 0"
            class="arena-btn arena-btn-primary w-full text-base"
          >
            @if (creating()) {
              <span>⏳ Đang tạo phòng...</span>
            } @else if (createCooldown() > 0) {
              <span>⏳ Chờ {{ createCooldown() }}s để tạo tiếp...</span>
            } @else {
              <span>✨ Tạo phòng chơi ngay</span>
            }
          </button>
        </section>

        <!-- Card 2: Join Room -->
        <section class="arena-panel flex flex-col justify-between p-5 sm:p-6">
          <div>
            <div class="flex items-center gap-3 mb-4">
              <span
                class="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-amber-500/50 bg-amber-500/15 text-xl"
              >
                🔑
              </span>
              <div>
                <h2 class="font-display text-xl font-extrabold text-main">Tham gia phòng</h2>
                <p class="text-xs font-medium text-muted">
                  Nhập mã 6 ký tự từ bạn bè (tối đa 4 người + khán giả)
                </p>
              </div>
            </div>

            <form (ngSubmit)="handleJoinRoom()" class="mt-4 space-y-4">
              <div>
                <label for="mono-code-input" class="block text-xs sm:text-sm font-bold text-sub mb-2">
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
                  class="arena-input text-center font-mono text-xl sm:text-2xl font-extrabold tracking-[0.28em] uppercase text-cyan-500"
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

          <p class="mt-4 text-xs font-medium text-muted text-center">
            Phòng đủ 4 người? Bạn vẫn có thể vào với vai trò 👁️ Khán giả!
          </p>
        </section>
      </div>

      <app-monopoly-guide-modal [open]="showGuide()" (closed)="showGuide.set(false)" />
    </main>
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
