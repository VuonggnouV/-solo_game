import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IdentityService } from '../../../core/services/identity.service';
import { SoundService } from '../../../core/services/sound.service';
import { ThemeService } from '../../../core/services/theme.service';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [RouterLink],
  template: `
    <header class="arena-header sticky top-0 z-40 w-full">
      <div
        class="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-5"
      >
        <!-- Brand Logo -->
        <a
          routerLink="/"
          (click)="sound.playClick()"
          class="group flex items-center gap-2.5 focus:outline-none shrink-0"
        >
          <span
            class="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl border-2 border-cyan-500/60 bg-cyan-500/15 text-lg sm:text-xl shadow-[0_2px_0_rgba(6,182,212,0.45)] transition-transform group-active:translate-y-0.5"
            aria-hidden="true"
          >
            🎮
          </span>
          <div class="leading-tight">
            <div class="font-display text-lg sm:text-xl font-extrabold tracking-wider text-main">
              PLAY<span class="text-cyan-500">BOX</span>
            </div>
            <div class="hidden sm:block text-[10px] font-bold uppercase tracking-[0.18em] text-muted">
              Tactical Arena
            </div>
          </div>
        </a>

        <!-- Right HUD Controls -->
        <div class="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <!-- Light / Dark Mode Toggle -->
          <button
            type="button"
            (click)="toggleTheme()"
            [attr.aria-label]="
              themeService.theme() === 'dark' ? 'Chuyển sang chế độ Sáng' : 'Chuyển sang chế độ Tối'
            "
            [title]="
              themeService.theme() === 'dark' ? 'Chế độ Sáng (Light)' : 'Chế độ Tối (Dark)'
            "
            class="arena-btn arena-btn-sm arena-btn-secondary shrink-0 px-2.5 text-sm"
          >
            <span>{{ themeService.theme() === 'dark' ? '☀️' : '🌙' }}</span>
          </button>

          <!-- Sound Toggle -->
          <button
            type="button"
            (click)="sound.toggle()"
            [attr.aria-label]="sound.enabled() ? 'Tắt âm thanh' : 'Bật âm thanh'"
            [title]="sound.enabled() ? 'Âm thanh: BẬT' : 'Âm thanh: TẮT'"
            class="arena-btn arena-btn-sm arena-btn-secondary shrink-0 px-2.5 text-sm"
          >
            <span>{{ sound.enabled() ? '🔊' : '🔇' }}</span>
          </button>

          <!-- Player Tag Profile -->
          @if (identity.player(); as user) {
            <button
              type="button"
              (click)="openIdentity()"
              class="arena-subpanel group flex min-h-[38px] items-center gap-2 px-2 py-1 pr-2.5 text-left transition-all hover:border-cyan-500 cursor-pointer min-w-0 max-w-[190px] sm:max-w-[270px]"
            >
              <span
                class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 text-xs font-extrabold uppercase"
                [class]="
                  user.isGuest
                    ? 'border-violet-500/60 bg-violet-500/15 text-violet-500'
                    : 'border-emerald-500/60 bg-emerald-500/15 text-emerald-500'
                "
              >
                {{ avatarLetter() }}
              </span>
              <div class="min-w-0 leading-tight">
                <div class="truncate text-xs sm:text-sm font-extrabold text-main">
                  {{ user.name }}
                </div>
                <span
                  class="block text-[9px] font-extrabold uppercase tracking-wider"
                  [class]="user.isGuest ? 'text-violet-500' : 'text-emerald-500'"
                >
                  {{ user.isGuest ? 'GUEST' : 'PRO MEMBER' }}
                </span>
              </div>
            </button>
          } @else {
            <button
              type="button"
              (click)="openIdentity()"
              class="arena-btn arena-btn-sm arena-btn-primary text-xs sm:text-sm"
            >
              <span>👤</span>
              <span>Đặt tên</span>
            </button>
          }
        </div>
      </div>
    </header>
  `,
})
export class HeaderComponent {
  readonly identity = inject(IdentityService);
  readonly sound = inject(SoundService);
  readonly themeService = inject(ThemeService);

  readonly avatarLetter = computed(() => {
    const name = this.identity.player()?.name?.trim() ?? '';
    return name ? name.charAt(0).toUpperCase() : '?';
  });

  toggleTheme(): void {
    this.sound.playClick();
    this.themeService.toggle();
  }

  openIdentity(): void {
    this.sound.playClick();
    this.identity.openModal(false);
  }
}
