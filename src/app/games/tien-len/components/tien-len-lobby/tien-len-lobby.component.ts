import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IdentityService } from '../../../../core/services/identity.service';
import { SoundService } from '../../../../core/services/sound.service';
import { ToastService } from '../../../../core/services/toast.service';
import { TienLenRoom } from '../../models/tien-len.models';
import { TienLenService } from '../../services/tien-len.service';
import { TienLenGuideModalComponent } from '../tien-len-guide-modal/tien-len-guide-modal.component';

@Component({
  selector: 'app-tien-len-lobby',
  standalone: true,
  imports: [FormsModule, RouterLink, TienLenGuideModalComponent],
  template: `
    <main class="mx-auto max-w-5xl px-3 py-5 sm:px-5 sm:py-8">
      <!-- Top Bar -->
      <div class="flex flex-wrap items-center justify-between gap-2 mb-5">
        <a
          routerLink="/"
          (click)="sound.playClick()"
          class="arena-btn arena-btn-sm arena-btn-secondary min-h-[44px] text-xs sm:text-sm"
        >
          <span>←</span>
          <span>Về sảnh</span>
        </a>

        <div class="flex items-center gap-2">
          <button
            type="button"
            (click)="showGuide.set(true); sound.playClick()"
            class="arena-btn arena-btn-sm arena-btn-secondary min-h-[44px] text-xs sm:text-sm"
          >
            Luật chơi
          </button>
          <span
            class="inline-flex items-center gap-1.5 rounded-lg border-2 border-emerald-500/50 bg-emerald-500/15 px-3 py-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-500"
          >
            🃏 TIẾN LÊN MIỀN NAM
          </span>
        </div>
      </div>

      <!-- Hero Banner -->
      <section class="arena-panel p-5 sm:p-6 mb-6 relative overflow-hidden" style="background: var(--banner-chess);">
        <div class="relative z-10">
          <h1 class="font-display text-2xl sm:text-4xl font-extrabold text-main mb-1.5">
            Sảnh Bài Tiến Lên Miền Nam
          </h1>
          <p class="text-sm sm:text-base font-medium text-sub">
            Đấu bài
            <span class="arena-chip font-mono font-extrabold text-emerald-500 px-2 py-0.5 rounded-md">2–4 người</span>
            chế độ
            <span class="arena-chip font-mono font-extrabold text-cyan-500 px-2 py-0.5 rounded-md">Nhất–Nhì–Ba–Bét</span>,
            tạo phòng mời bạn bè hoặc bấm <strong>+ Thêm Bot</strong> trong phòng chờ.
          </p>
        </div>
      </section>

      @if (errorMsg()) {
        <div
          class="mb-5 rounded-xl border-2 border-red-500/60 bg-red-500/15 px-4 py-3 text-sm font-bold text-red-500"
          role="alert"
        >
          ⚠️ {{ errorMsg() }}
        </div>
      }

      <!-- 2 Columns: Create Room & Join by Code -->
      <div class="grid grid-cols-1 gap-5 md:grid-cols-2 mb-6">
        <!-- Create Room -->
        <section class="arena-panel flex flex-col justify-between p-5 sm:p-6">
          <div>
            <div class="flex items-center gap-3 mb-4">
              <span
                class="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-emerald-500/50 bg-emerald-500/15 text-xl"
              >
                ♠️
              </span>
              <div>
                <h2 class="font-display text-xl font-extrabold text-main">Tạo bàn riêng</h2>
                <p class="text-xs font-medium text-muted">
                  Tạo mã 6 ký tự mời bạn bè hoặc thêm Bot vào ghế trống
                </p>
              </div>
            </div>

            <div class="space-y-3 mb-5">
              <div class="arena-subpanel p-3 flex items-center justify-between gap-3">
                <div>
                  <div class="text-sm font-bold text-main">Thời gian mỗi lượt</div>
                  <div class="text-xs text-muted">Hết giờ tự động bỏ lượt hoặc đánh lá nhỏ nhất</div>
                </div>
                <div class="flex items-center gap-1.5">
                  @for (sec of [15, 25, 40]; track sec) {
                    <button
                      type="button"
                      (click)="turnSeconds.set(sec); sound.playClick()"
                      class="min-h-[38px] min-w-[44px] rounded-lg px-2.5 text-xs font-extrabold transition"
                      [class.bg-emerald-500]="turnSeconds() === sec"
                      [class.text-slate-950]="turnSeconds() === sec"
                      [class.bg-slate-500/15]="turnSeconds() !== sec"
                      [class.text-sub]="turnSeconds() !== sec"
                    >
                      {{ sec }}s
                    </button>
                  }
                </div>
              </div>

              <label
                class="arena-subpanel p-3 flex items-center justify-between gap-3 cursor-pointer select-none"
              >
                <div>
                  <div class="text-sm font-bold text-main">Bật luật Tới trắng</div>
                  <div class="text-xs text-muted">Sảnh rồng, 6 đôi, 5 đôi thông, Tứ quý 2</div>
                </div>
                <input
                  type="checkbox"
                  [checked]="enableInstantWin()"
                  (change)="enableInstantWin.set($any($event.target).checked)"
                  class="h-5 w-5 accent-emerald-500 cursor-pointer"
                />
              </label>
            </div>
          </div>

          <button
            type="button"
            [disabled]="creating()"
            (click)="createRoom()"
            class="arena-btn arena-btn-primary w-full min-h-[46px] font-bold"
          >
            {{ creating() ? 'Đang tạo phòng...' : '✨ Tạo phòng chơi ngay' }}
          </button>
        </section>

        <!-- Join Room -->
        <section class="arena-panel flex flex-col justify-between p-5 sm:p-6">
          <div>
            <div class="flex items-center gap-3 mb-4">
              <span
                class="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-cyan-500/50 bg-cyan-500/15 text-xl"
              >
                🔑
              </span>
              <div>
                <h2 class="font-display text-xl font-extrabold text-main">Vào bàn bằng mã</h2>
                <p class="text-xs font-medium text-muted">
                  Nhập mã phòng 6 ký tự từ bạn bè để vào ghế hoặc xem trực tiếp
                </p>
              </div>
            </div>

            <div class="mb-5">
              <label for="tl-room-code" class="block text-xs font-bold uppercase tracking-wider text-muted mb-2">
                Mã phòng
              </label>
              <input
                id="tl-room-code"
                type="text"
                maxlength="6"
                placeholder="VD: A7K9P2"
                [ngModel]="joinCode()"
                (ngModelChange)="joinCode.set(($event || '').toUpperCase().trim())"
                (keyup.enter)="joinByCode()"
                class="w-full min-h-[48px] rounded-xl border-2 border-slate-500/30 bg-transparent px-4 font-mono text-lg font-extrabold uppercase tracking-[0.22em] text-main focus:border-cyan-500 focus:outline-none"
              />
            </div>
          </div>

          <button
            type="button"
            [disabled]="joinCode().length < 4 || joining()"
            (click)="joinByCode()"
            class="arena-btn arena-btn-secondary w-full min-h-[46px] font-bold"
          >
            {{ joining() ? 'Đang vào phòng...' : 'Vào phòng ngay' }}
          </button>
        </section>
      </div>

      <!-- Open Rooms List -->
      <section class="arena-panel p-5 sm:p-6">
        <div class="flex items-center justify-between gap-2 mb-4">
          <div>
            <h2 class="font-display text-lg font-extrabold text-main">Bàn đang mở</h2>
            <p class="text-xs text-muted">Chọn một bàn để ngồi vào ghế trống hoặc xem khán giả</p>
          </div>
          <button
            type="button"
            (click)="refreshRooms()"
            [disabled]="loadingRooms()"
            class="arena-btn arena-btn-sm arena-btn-secondary min-h-[40px]"
          >
            {{ loadingRooms() ? 'Đang tải...' : '↻ Làm mới' }}
          </button>
        </div>

        @if (openRooms().length === 0) {
          <div class="arena-subpanel p-6 text-center text-sm text-muted">
            Chưa có bàn Tiến Lên nào đang mở. Hãy tạo phòng mới rồi mời bạn bè hoặc thêm Bot trong phòng chờ!
          </div>
        } @else {
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            @for (r of openRooms(); track r.room_code) {
              <button
                type="button"
                (click)="openRoom(r.room_code)"
                class="arena-subpanel p-3.5 text-left transition hover:border-cyan-500/60 min-h-[76px]"
              >
                <div class="flex items-center justify-between gap-2 mb-1.5">
                  <span class="font-mono text-base font-extrabold text-main tracking-wider">
                    {{ r.room_code }}
                  </span>
                  <span
                    class="rounded-md px-2 py-0.5 text-[11px] font-extrabold uppercase"
                    [class.bg-emerald-500/20]="r.status === 'waiting'"
                    [class.text-emerald-500]="r.status === 'waiting'"
                    [class.bg-amber-500/20]="r.status === 'playing'"
                    [class.text-amber-500]="r.status === 'playing'"
                  >
                    {{ r.status === 'waiting' ? 'Đang chờ' : 'Đang đánh' }}
                  </span>
                </div>
                <div class="text-xs text-muted flex items-center justify-between">
                  <span>{{ countOccupied(r) }}/4 người</span>
                  <span>Ván #{{ r.game_state.roundNumber || 0 }}</span>
                </div>
              </button>
            }
          </div>
        }
      </section>
    </main>

    @if (showGuide()) {
      <app-tien-len-guide-modal (close)="showGuide.set(false)" />
    }
  `,
})
export class TienLenLobbyComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly identity = inject(IdentityService);
  private readonly tlService = inject(TienLenService);
  private readonly toast = inject(ToastService);
  readonly sound = inject(SoundService);

  readonly turnSeconds = signal<number>(25);
  readonly enableInstantWin = signal<boolean>(true);
  readonly joinCode = signal<string>('');
  readonly creating = signal<boolean>(false);
  readonly joining = signal<boolean>(false);
  readonly loadingRooms = signal<boolean>(false);
  readonly errorMsg = signal<string | null>(null);
  readonly showGuide = signal<boolean>(false);
  readonly openRooms = signal<TienLenRoom[]>([]);

  ngOnInit(): void {
    void this.refreshRooms();
  }

  async refreshRooms(): Promise<void> {
    this.loadingRooms.set(true);
    const rooms = await this.tlService.listOpenRooms();
    this.openRooms.set(rooms);
    this.loadingRooms.set(false);
  }

  countOccupied(room: TienLenRoom): number {
    return (room.game_state?.seats ?? []).filter((s) => s.playerId !== null).length;
  }

  createRoom(): void {
    if (this.creating()) return;
    this.sound.playClick();
    this.errorMsg.set(null);

    this.identity.requireIdentity(async () => {
      const player = this.identity.player();
      if (!player) return;

      this.creating.set(true);
      try {
        const res = await this.tlService.createRoom(player, {
          turnSeconds: this.turnSeconds(),
          enableInstantWin: this.enableInstantWin(),
          fillBots: false,
        });
        if (!res.ok || !res.data) {
          this.errorMsg.set(res.error || 'Không thể tạo phòng.');
          return;
        }
        this.toast.show(`Đã tạo bàn ${res.data.roomCode}`, 'success');
        await this.router.navigate(['/tien-len', res.data.roomCode]);
      } finally {
        this.creating.set(false);
      }
    });
  }

  joinByCode(): void {
    const code = this.joinCode().trim().toUpperCase();
    if (code.length < 4) return;
    this.openRoom(code);
  }

  openRoom(code: string): void {
    this.sound.playClick();
    this.errorMsg.set(null);

    this.identity.requireIdentity(async () => {
      this.joining.set(true);
      try {
        const res = await this.tlService.getRoom(code);
        if (!res.ok || !res.data) {
          this.errorMsg.set(res.error || `Không tìm thấy phòng ${code}.`);
          return;
        }
        await this.router.navigate(['/tien-len', res.data.room_code]);
      } finally {
        this.joining.set(false);
      }
    });
  }
}
