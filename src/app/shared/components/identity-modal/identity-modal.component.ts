import { Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  IdentityService,
  MAX_DISPLAY_NAME_LENGTH,
} from '../../../core/services/identity.service';
import { SoundService } from '../../../core/services/sound.service';
import { ToastService } from '../../../core/services/toast.service';

@Component({
  selector: 'app-identity-modal',
  standalone: true,
  imports: [FormsModule],
  template: `
    @if (identity.showIdentityModal()) {
      <div
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-xs"
        (click)="onBackdropClick($event)"
      >
        <div
          class="arena-panel animate-pop-in relative w-[92vw] max-w-md max-h-[90dvh] overflow-y-auto p-5"
          role="dialog"
          aria-modal="true"
          aria-labelledby="identity-modal-title"
        >
          <!-- Header -->
          <div class="flex items-start justify-between gap-3 mb-4">
            <div>
              <span
                class="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/50 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-widest text-cyan-500 mb-2"
              >
                <span class="h-1.5 w-1.5 rounded-full bg-cyan-500"></span>
                PLAYER IDENTITY
              </span>
              <h2
                id="identity-modal-title"
                class="font-display text-xl sm:text-2xl font-extrabold text-main"
              >
                Xác danh trước khi vào trận
              </h2>
            </div>

            @if (!identity.modalRequired() || identity.isIdentified()) {
              <button
                type="button"
                (click)="close()"
                aria-label="Đóng"
                class="arena-btn arena-btn-sm arena-btn-secondary px-2.5 text-xs shrink-0"
              >
                ✕
              </button>
            }
          </div>

          <!-- Current identity banner (must logout before logging in / registering / switching guest) -->
          @if (identity.player(); as current) {
            <div class="arena-subpanel space-y-3 p-4 text-xs sm:text-sm">
              <div class="flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <div class="text-[11px] font-bold uppercase tracking-wider text-muted mb-0.5">
                    Phiên hiện tại
                  </div>
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="font-extrabold text-base text-main break-all">{{ current.name }}</span>
                    <span
                      class="inline-block rounded border px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider"
                      [class]="
                        current.isGuest
                          ? 'border-violet-500/50 bg-violet-500/15 text-violet-500'
                          : 'border-emerald-500/50 bg-emerald-500/15 text-emerald-500'
                      "
                    >
                      {{ current.isGuest ? 'GUEST' : 'PRO MEMBER' }}
                    </span>
                  </div>
                  @if (current.username) {
                    <div class="mt-0.5 font-mono text-[11px] text-muted">{{ current.username }}</div>
                  }
                </div>
              </div>

              <p class="text-xs text-muted leading-relaxed">
                Bạn đang trong phiên {{ current.isGuest ? 'Khách' : 'Tài khoản' }}. Hãy bấm <strong>Đăng xuất</strong> trước nếu muốn đăng nhập tài khoản khác, đăng ký mới hoặc đổi tên Khách.
              </p>

              <button
                type="button"
                (click)="logout()"
                class="arena-btn arena-btn-danger w-full text-sm"
              >
                Đăng xuất
              </button>
            </div>
          } @else {
          <!-- Main Tabs -->
          <div class="grid grid-cols-2 gap-2.5 mb-4">
            <button
              type="button"
              (click)="switchTab('guest')"
              class="arena-btn text-sm"
              [class]="activeTab() === 'guest' ? 'arena-btn-primary' : 'arena-btn-secondary'"
            >
              <span>⚡</span>
              <span>Chơi Khách</span>
            </button>
            <button
              type="button"
              (click)="switchTab('account')"
              class="arena-btn text-sm"
              [class]="activeTab() === 'account' ? 'arena-btn-primary' : 'arena-btn-secondary'"
            >
              <span>🛡️</span>
              <span>Tài khoản</span>
            </button>
          </div>

          <!-- Error Alert -->
          @if (errorMsg()) {
            <div
              class="mb-4 rounded-xl border border-red-500/60 bg-red-500/15 px-3 py-2.5 text-xs sm:text-sm font-bold text-red-500"
            >
              ⚠️ {{ errorMsg() }}
            </div>
          }

          <!-- Tab 1: Guest -->
          @if (activeTab() === 'guest') {
            <form (ngSubmit)="submitGuest()" class="space-y-4">
              <div>
                <div class="flex items-center justify-between mb-1.5">
                  <label for="guest-name" class="text-sm font-bold text-main">
                    Tên hiển thị
                  </label>
                  <span class="font-mono text-xs font-bold text-muted">
                    {{ guestName().trim().length }}/{{ maxNameLength }}
                  </span>
                </div>
                <input
                  id="guest-name"
                  name="guestName"
                  type="text"
                  [maxlength]="maxNameLength"
                  [ngModel]="guestName()"
                  (ngModelChange)="guestName.set($event)"
                  placeholder="VD: Kỳ Thủ Thần Sầu..."
                  autocomplete="nickname"
                  class="arena-input"
                />
                <p class="mt-1.5 text-xs text-muted">
                  Vào trận ngay trong 1 giây, không cần mật khẩu. Lưu tự động trên trình duyệt này.
                </p>
              </div>

              <button type="submit" class="arena-btn arena-btn-primary w-full text-base">
                <span>🚀</span>
                <span>{{ identity.player()?.isGuest ? 'Cập nhật tên Khách' : 'Vào chiến ngay' }}</span>
              </button>
            </form>
          }

          <!-- Tab 2: Account -->
          @if (activeTab() === 'account') {
            <div class="space-y-4">
              <div class="arena-subpanel flex p-1 gap-1">
                <button
                  type="button"
                  (click)="switchAccountMode('login')"
                  class="flex-1 rounded-lg py-1.5 text-xs sm:text-sm font-extrabold transition-colors cursor-pointer"
                  [class]="
                    accountMode() === 'login'
                      ? 'bg-cyan-500/20 text-cyan-500 border border-cyan-500/50'
                      : 'text-muted hover:text-main border border-transparent'
                  "
                >
                  Đăng nhập
                </button>
                <button
                  type="button"
                  (click)="switchAccountMode('register')"
                  class="flex-1 rounded-lg py-1.5 text-xs sm:text-sm font-extrabold transition-colors cursor-pointer"
                  [class]="
                    accountMode() === 'register'
                      ? 'bg-cyan-500/20 text-cyan-500 border border-cyan-500/50'
                      : 'text-muted hover:text-main border border-transparent'
                  "
                >
                  Đăng ký mới
                </button>
              </div>

              <form (ngSubmit)="submitAccount()" class="space-y-3">
                <div>
                  <label for="acc-username" class="block text-sm font-bold text-main mb-1">
                    Tên đăng nhập (username)
                  </label>
                  <input
                    id="acc-username"
                    name="username"
                    type="text"
                    maxlength="30"
                    [ngModel]="username()"
                    (ngModelChange)="username.set($event)"
                    placeholder="vd: grandmaster99"
                    autocomplete="username"
                    class="arena-input"
                  />
                </div>

                @if (accountMode() === 'register') {
                  <div>
                    <div class="flex items-center justify-between mb-1">
                      <label for="acc-display" class="text-sm font-bold text-main">
                        Tên hiển thị
                      </label>
                      <span class="font-mono text-xs font-bold text-muted">
                        {{ displayName().trim().length }}/{{ maxNameLength }}
                      </span>
                    </div>
                    <input
                      id="acc-display"
                      name="displayName"
                      type="text"
                      [maxlength]="maxNameLength"
                      [ngModel]="displayName()"
                      (ngModelChange)="displayName.set($event)"
                      placeholder="Tên sẽ hiện trong phòng đấu"
                      class="arena-input"
                    />
                  </div>
                }

                <div>
                  <label for="acc-password" class="block text-sm font-bold text-main mb-1">
                    Mật khẩu
                  </label>
                  <input
                    id="acc-password"
                    name="password"
                    type="password"
                    [ngModel]="password()"
                    (ngModelChange)="password.set($event)"
                    placeholder="Tối thiểu 4 ký tự"
                    [autocomplete]="accountMode() === 'login' ? 'current-password' : 'new-password'"
                    class="arena-input"
                  />
                </div>

                <button
                  type="submit"
                  [disabled]="loading()"
                  class="arena-btn arena-btn-primary w-full text-base mt-2"
                >
                  @if (loading()) {
                    <span>⏳ Đang xử lý...</span>
                  } @else if (accountMode() === 'login') {
                    <span>🔓 Đăng nhập Pro Member</span>
                  } @else {
                    <span>✨ Tạo tài khoản & Vào chiến</span>
                  }
                </button>
              </form>
            </div>
          }
          }

          @if (identity.modalRequired() && !identity.isIdentified()) {
            <div class="mt-4 pt-3 border-t border-slate-500/25 text-center">
              <button
                type="button"
                (click)="backToHome()"
                class="text-xs font-bold text-muted underline hover:text-cyan-500 cursor-pointer"
              >
                ← Quay lại Sảnh chính
              </button>
            </div>
          }
        </div>
      </div>
    }
  `,
})
export class IdentityModalComponent {
  readonly identity = inject(IdentityService);
  private readonly sound = inject(SoundService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly maxNameLength = MAX_DISPLAY_NAME_LENGTH;

  readonly activeTab = signal<'guest' | 'account'>('guest');
  readonly accountMode = signal<'login' | 'register'>('login');
  readonly guestName = signal<string>('');
  readonly username = signal<string>('');
  readonly displayName = signal<string>('');
  readonly password = signal<string>('');
  readonly loading = signal<boolean>(false);
  readonly errorMsg = signal<string>('');

  constructor() {
    effect(() => {
      if (this.identity.showIdentityModal()) {
        const current = this.identity.player();
        this.errorMsg.set('');
        this.password.set('');
        if (current) {
          this.guestName.set(current.name);
          this.activeTab.set(current.isGuest ? 'guest' : 'account');
          if (current.username) {
            this.username.set(current.username);
          }
        } else {
          this.guestName.set('');
        }
      }
    });
  }

  switchTab(tab: 'guest' | 'account'): void {
    this.sound.playClick();
    this.activeTab.set(tab);
    this.errorMsg.set('');
  }

  switchAccountMode(mode: 'login' | 'register'): void {
    this.sound.playClick();
    this.accountMode.set(mode);
    this.errorMsg.set('');
  }

  submitGuest(): void {
    this.errorMsg.set('');
    const res = this.identity.saveGuest(this.guestName());
    if (!res.ok) {
      this.errorMsg.set(res.error ?? 'Tên không hợp lệ.');
      return;
    }
    this.sound.playClick();
    this.toast.show(`Xin chào ${this.identity.player()?.name}!`, 'success');
  }

  async submitAccount(): Promise<void> {
    this.errorMsg.set('');
    this.loading.set(true);

    try {
      const res =
        this.accountMode() === 'login'
          ? await this.identity.loginAccount(this.username(), this.password())
          : await this.identity.registerAccount(
              this.username(),
              this.password(),
              this.displayName()
            );

      if (!res.ok) {
        this.errorMsg.set(res.error ?? 'Không thể xác thực tài khoản.');
        return;
      }

      this.sound.playClick();
      this.toast.show(
        this.accountMode() === 'login'
          ? `Đăng nhập thành công! Chào ${this.identity.player()?.name}`
          : `Tạo tài khoản thành công! Chào ${this.identity.player()?.name}`,
        'success'
      );
    } finally {
      this.loading.set(false);
    }
  }

  logout(): void {
    this.sound.playClick();
    this.identity.logout();
    this.guestName.set('');
    this.username.set('');
    this.displayName.set('');
    this.password.set('');
    this.toast.show('Đã đăng xuất.', 'info');
  }

  close(): void {
    this.sound.playClick();
    this.identity.closeModal();
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.close();
    }
  }

  backToHome(): void {
    this.sound.playClick();
    this.identity.modalRequired.set(false);
    this.identity.closeModal();
    this.router.navigateByUrl('/');
  }
}
