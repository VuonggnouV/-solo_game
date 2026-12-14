import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { GAMES_REGISTRY, GameEntry } from '../../core/registry/games.registry';
import { IdentityService } from '../../core/services/identity.service';
import { SoundService } from '../../core/services/sound.service';

@Component({
  selector: 'app-home',
  standalone: true,
  template: `
    <main class="mx-auto max-w-6xl px-3 py-5 sm:px-5 sm:py-8">
      <!-- Apple Liquid Glass Hero -->
      <section class="arena-hero relative overflow-hidden p-7 sm:p-11 mb-8 sm:mb-10">
        <div
          class="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-sky-400/20 blur-3xl"
          aria-hidden="true"
        ></div>
        <div
          class="pointer-events-none absolute -left-16 -bottom-20 h-60 w-60 rounded-full bg-indigo-400/15 blur-3xl"
          aria-hidden="true"
        ></div>

        <div class="relative z-10 max-w-2xl">
          <div class="mb-4">
            <span
              class="arena-chip inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-semibold text-main"
            >
              <span class="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]"></span>
              <span>{{ activeGameCount() }} trò chơi đang mở</span>
            </span>
          </div>

          <h1
            class="font-display text-4xl sm:text-6xl font-bold tracking-tight leading-[1.06] text-main mb-3"
          >
            <span class="bg-gradient-to-r from-sky-400 via-blue-500 to-indigo-400 bg-clip-text text-transparent">
              SOLO
            </span>
            <span> không?</span>
          </h1>

          <p class="text-base sm:text-xl font-medium text-sub mb-7">
            hay là mày sợ?
          </p>

          <div class="flex flex-wrap items-center gap-3">
            <button
              type="button"
              (click)="scrollToGames()"
              class="arena-btn arena-btn-primary text-sm sm:text-base px-6"
            >
              <span>Vào đấu trường</span>
              <span>↓</span>
            </button>

            @if (!identity.isIdentified()) {
              <button
                type="button"
                (click)="openIdentity()"
                class="arena-btn arena-btn-secondary text-sm sm:text-base px-5"
              >
                <span>Đặt tên / Đăng nhập</span>
              </button>
            }
          </div>
        </div>
      </section>

      <!-- Games Banner Grid -->
      <section id="games-grid" aria-labelledby="games-list-heading">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div class="flex items-center gap-2.5">
            <h2
              id="games-list-heading"
              class="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-main"
            >
              Đấu Trường Mini-Game
            </h2>
            <span class="arena-chip rounded-md px-2 py-0.5 font-mono text-xs font-extrabold">
              {{ activeGameCount() }}/{{ games.length }}
            </span>
          </div>

          @if (identity.player(); as user) {
            <p class="text-xs sm:text-sm font-semibold text-muted">
              Sẵn sàng xuất trận, <span class="font-extrabold text-cyan-500">{{ user.name }}</span>
            </p>
          }
        </div>

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5">
          @for (game of games; track game.id) {
            @if (game.status === 'active') {
              <article
                class="arena-panel group relative flex flex-col justify-between overflow-hidden transition-all duration-200 hover:-translate-y-1"
              >
                <!-- Soft Glass Header -->
                <div
                  class="relative flex items-center justify-between overflow-hidden border-b border-white/10 px-6 py-5"
                  [class]="game.accentBg"
                >
                  <div class="relative z-10 flex items-center gap-4">
                    <span
                      class="flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-2xl bg-white/15 border border-white/25 text-3xl sm:text-4xl shadow-inner backdrop-blur-md transition-transform duration-200 group-hover:scale-105"
                    >
                      {{ game.icon }}
                    </span>
                    <div>
                      <span
                        class="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-emerald-400 mb-1"
                      >
                        <span class="h-1.5 w-1.5 rounded-full bg-emerald-400"></span>
                        {{ game.badgeText }}
                      </span>
                      <h3 class="font-display text-xl sm:text-2xl font-bold tracking-tight text-main leading-tight">
                        {{ game.name }}
                      </h3>
                      <p class="text-xs font-medium text-muted">{{ game.subtitle }}</p>
                    </div>
                  </div>

                  <span
                    class="pointer-events-none absolute -right-2 -bottom-4 text-7xl opacity-10 select-none"
                    aria-hidden="true"
                  >
                    {{ game.icon }}
                  </span>
                </div>

                <!-- Card Body -->
                <div class="flex flex-1 flex-col justify-between p-6">
                  <p class="text-sm font-normal text-sub mb-5 leading-relaxed">
                    {{ game.description }}
                  </p>

                  <div class="flex flex-wrap items-center gap-2 mb-5">
                    <span class="arena-chip rounded-full px-3 py-1 text-xs font-medium">
                      👥 {{ game.playersLabel }}
                    </span>
                    <span class="arena-chip rounded-full px-3 py-1 font-mono text-xs font-medium">
                      ⏱️ {{ game.durationLabel }}
                    </span>
                  </div>

                  <button
                    type="button"
                    (click)="openGame(game)"
                    class="arena-btn arena-btn-primary w-full text-sm sm:text-base"
                  >
                    <span>Chơi {{ game.name }}</span>
                    <span>→</span>
                  </button>
                </div>
              </article>
            } @else {
              <!-- Locked / Coming Soon Banner Card -->
              <article
                aria-disabled="true"
                class="arena-panel flex flex-col justify-between overflow-hidden opacity-60 select-none cursor-not-allowed"
              >
                <div
                  class="flex items-center justify-between border-b border-slate-500/20 px-5 py-4"
                  [class]="game.accentBg"
                >
                  <div class="flex items-center gap-3.5">
                    <span
                      class="arena-subpanel flex h-13 w-13 items-center justify-center text-2xl grayscale"
                    >
                      {{ game.icon }}
                    </span>
                    <div>
                      <span
                        class="arena-chip inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-muted mb-1"
                      >
                        🔒 {{ game.badgeText }}
                      </span>
                      <h3 class="font-display text-lg sm:text-xl font-extrabold text-sub leading-tight">
                        {{ game.name }}
                      </h3>
                      <p class="text-xs font-semibold text-muted">{{ game.subtitle }}</p>
                    </div>
                  </div>
                </div>

                <div class="flex flex-1 flex-col justify-between p-5">
                  <p class="text-sm text-muted mb-4 leading-relaxed">
                    {{ game.description }}
                  </p>

                  <div class="flex flex-wrap items-center gap-2 mb-5">
                    <span class="arena-chip rounded-lg px-2.5 py-1 text-xs font-semibold text-muted">
                      👥 {{ game.playersLabel }}
                    </span>
                    <span class="arena-chip rounded-lg px-2.5 py-1 font-mono text-xs font-semibold text-muted">
                      ⏱️ {{ game.durationLabel }}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled
                    class="arena-btn arena-btn-secondary w-full text-xs sm:text-sm uppercase tracking-wider"
                  >
                    <span>🔒</span>
                    <span>Sắp ra mắt</span>
                  </button>
                </div>
              </article>
            }
          }
        </div>
      </section>
    </main>
  `,
})
export class HomeComponent {
  readonly identity = inject(IdentityService);
  private readonly router = inject(Router);
  private readonly sound = inject(SoundService);

  readonly games = GAMES_REGISTRY;
  readonly activeGameCount = computed(
    () => this.games.filter((g) => g.status === 'active').length
  );

  openGame(game: GameEntry): void {
    if (game.status !== 'active') return;
    this.sound.playClick();
    this.identity.requireIdentity(() => {
      this.router.navigateByUrl(game.route);
    });
  }

  scrollToGames(): void {
    this.sound.playClick();
    document.getElementById('games-grid')?.scrollIntoView({ behavior: 'smooth' });
  }

  openIdentity(): void {
    this.sound.playClick();
    this.identity.openModal(false);
  }
}
