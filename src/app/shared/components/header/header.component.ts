import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IdentityService } from '../../../core/services/identity.service';
import { SoundService } from '../../../core/services/sound.service';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [RouterLink],
  template: `
    <header
      class="sticky top-0 z-40 w-full bg-cream/95 backdrop-blur-xs border-b-[3px] border-ink"
    >
      <div
        class="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-5"
      >
        <!-- Brand -->
        <a
          routerLink="/"
          (click)="sound.playClick()"
          class="group flex items-center gap-2.5 focus:outline-none shrink-0"
        >
          <span
            class="flex h-10 w-10 items-center justify-center rounded-lg border-2 border-ink bg-neo-yellow text-xl font-extrabold shadow-[3px_3px_0px_#111] transition-transform group-active:translate-x-[2px] group-active:translate-y-[2px] group-active:shadow-none"
            aria-hidden="true"
          >
            🎮
          </span>
          <div class="leading-tight">
            <div class="font-display text-lg sm:text-xl font-extrabold tracking-tight text-ink">
              PLAY<span class="bg-neo-lime px-1 border border-ink rounded-xs ml-0.5">BOX</span>
            </div>
            <div class="hidden sm:block text-[11px] font-semibold text-neutral-600">
              Mini-Game Multiplayer Hub
            </div>
          </div>
        </a>

        <!-- Right Controls -->
        <div class="flex items-center gap-2 min-w-0">
          <!-- Sound Toggle -->
          <button
            type="button"
            (click)="sound.toggle()"
            [attr.aria-label]="sound.enabled() ? 'Tắt âm thanh' : 'Bật âm thanh'"
            [title]="sound.enabled() ? 'Âm thanh: BẬT' : 'Âm thanh: TẮT'"
            class="neo-btn neo-btn-sm shrink-0 bg-white px-2.5 text-base"
          >
            <span>{{ sound.enabled() ? '🔊' : '🔇' }}</span>
          </button>

          <!-- Identity Button -->
          @if (identity.player(); as user) {
            <button
              type="button"
              (click)="openIdentity()"
              class="neo-btn neo-btn-sm bg-white min-w-0 max-w-[205px] sm:max-w-[280px]"
            >
              <span class="truncate text-xs sm:text-sm font-extrabold text-ink">
                {{ user.name }}
              </span>
              <span
                class="shrink-0 rounded-md border-2 border-ink px-1.5 py-0.5 text-[10px] sm:text-xs font-extrabold leading-none"
                [class]="user.isGuest ? 'bg-neo-purple' : 'bg-neo-lime'"
              >
                {{ user.isGuest ? 'Khách' : 'TV' }}
              </span>
            </button>
          } @else {
            <button
              type="button"
              (click)="openIdentity()"
              class="neo-btn neo-btn-sm bg-neo-yellow text-xs sm:text-sm"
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

  openIdentity(): void {
    this.sound.playClick();
    this.identity.openModal(false);
  }
}
