import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IdentityService } from '../../../core/services/identity.service';
import { SoundService } from '../../../core/services/sound.service';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [RouterLink],
  template: `
    <header
      class="sticky top-0 z-40 w-full border-b border-slate-800/90 bg-[#0B1120]/90 backdrop-blur-md"
    >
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
            class="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl border border-cyan-400/40 bg-gradient-to-br from-cyan-500/20 to-emerald-500/20 text-lg sm:text-xl shadow-[0_0_16px_rgba(6,182,212,0.28)] transition-all group-hover:border-cyan-400 group-hover:shadow-[0_0_22px_rgba(6,182,212,0.45)]"
            aria-hidden="true"
          >
            🎮
          </span>
          <div class="leading-tight">
            <div class="font-display text-lg sm:text-xl font-extrabold tracking-wider text-slate-50">
              PLAY<span class="bg-gradient-to-r from-cyan-400 to-emerald-400 bg-clip-text text-transparent">BOX</span>
            </div>
            <div class="hidden sm:block text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
              Tactical Arena
            </div>
          </div>
        </a>

        <!-- Right HUD Controls -->
        <div class="flex items-center gap-2 min-w-0">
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
              class="group flex min-h-[38px] items-center gap-2 rounded-xl border border-slate-700/90 bg-[#111827] px-2 py-1 pr-2.5 text-left transition-all hover:border-cyan-400/70 hover:shadow-[0_0_14px_rgba(6,182,212,0.2)] cursor-pointer min-w-0 max-w-[215px] sm:max-w-[280px]"
            >
              <span
                class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-xs font-extrabold uppercase"
                [class]="
                  user.isGuest
                    ? 'border-violet-400/50 bg-violet-500/20 text-violet-200'
                    : 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                "
              >
                {{ avatarLetter() }}
              </span>
              <div class="min-w-0 leading-tight">
                <div class="truncate text-xs sm:text-sm font-bold text-slate-100">
                  {{ user.name }}
                </div>
                <div class="flex items-center gap-1">
                  <span
                    class="inline-block text-[9px] font-extrabold uppercase tracking-wider"
                    [class]="user.isGuest ? 'text-violet-300' : 'text-emerald-400'"
                  >
                    {{ user.isGuest ? 'GUEST' : 'PRO MEMBER' }}
                  </span>
                </div>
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

  readonly avatarLetter = computed(() => {
    const name = this.identity.player()?.name?.trim() ?? '';
    return name ? name.charAt(0).toUpperCase() : '?';
  });

  openIdentity(): void {
    this.sound.playClick();
    this.identity.openModal(false);
  }
}
