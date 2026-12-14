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
    <div class="sticky top-0 z-40 px-2.5 pt-2.5 sm:px-5 sm:pt-3 pointer-events-none">
      <header
        class="arena-header pointer-events-auto mx-auto flex max-w-6xl items-center justify-between gap-2 rounded-full px-3 py-2 sm:px-4"
      >
        <!-- Brand Logo -->
        <a
          routerLink="/"
          (click)="sound.playClick()"
          class="group flex items-center gap-2.5 focus:outline-none shrink-0 pl-0.5"
        >
          <span
            class="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-b from-sky-400 to-blue-600 text-base sm:text-lg shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_6px_16px_rgba(0,122,255,0.3)] transition-transform duration-200 group-hover:scale-105 group-active:scale-95"
            aria-hidden="true"
          >
            🎮
          </span>
          <div class="leading-tight">
            <div class="font-display text-base sm:text-lg font-bold tracking-tight text-main">
              Play<span class="text-sky-500">Box</span>
            </div>
            <div class="hidden sm:block text-[10px] font-medium tracking-wide text-muted">
              Multiplayer Arcade
            </div>
          </div>
        </a>

        <!-- Right Glass Controls -->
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
            class="arena-btn arena-btn-sm arena-btn-secondary shrink-0 !w-9 !h-9 !min-h-0 !px-0 text-sm"
          >
            <span>{{ themeService.theme() === 'dark' ? '☀️' : '🌙' }}</span>
          </button>

          <!-- Sound Toggle -->
          <button
            type="button"
            (click)="sound.toggle()"
            [attr.aria-label]="sound.enabled() ? 'Tắt âm thanh' : 'Bật âm thanh'"
            [title]="sound.enabled() ? 'Âm thanh: BẬT' : 'Âm thanh: TẮT'"
            class="arena-btn arena-btn-sm arena-btn-secondary shrink-0 !w-9 !h-9 !min-h-0 !px-0 text-sm"
          >
            <span>{{ sound.enabled() ? '🔊' : '🔇' }}</span>
          </button>

          <!-- Player Tag Profile Pill -->
          @if (identity.player(); as user) {
            <button
              type="button"
              (click)="openIdentity()"
              class="arena-btn arena-btn-sm arena-btn-secondary !min-h-[38px] !px-1.5 !pr-3 gap-2 text-left min-w-0 max-w-[180px] sm:max-w-[250px]"
            >
              <span
                class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold uppercase text-white shadow-inner"
                [class]="
                  user.isGuest
                    ? 'bg-gradient-to-b from-violet-400 to-indigo-600'
                    : 'bg-gradient-to-b from-emerald-400 to-teal-600'
                "
              >
                {{ avatarLetter() }}
              </span>
              <div class="min-w-0 leading-tight">
                <div class="truncate text-xs sm:text-sm font-semibold text-main">
                  {{ user.name }}
                </div>
                <span class="block text-[9px] font-semibold tracking-wide text-muted">
                  {{ user.isGuest ? 'Khách' : 'Thành viên' }}
                </span>
              </div>
            </button>
          } @else {
            <button
              type="button"
              (click)="openIdentity()"
              class="arena-btn arena-btn-sm arena-btn-primary text-xs sm:text-sm"
            >
              <span>Đăng nhập</span>
            </button>
          }
        </div>
      </header>
    </div>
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
