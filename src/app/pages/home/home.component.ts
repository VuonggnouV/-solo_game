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
      <!-- Tactical Arena Hero Banner -->
      <section class="arena-hero relative overflow-hidden p-6 sm:p-10 mb-7 sm:mb-9">
        <div
          class="pointer-events-none absolute -right-14 -top-14 h-52 w-52 rounded-full bg-cyan-500/15 blur-3xl"
          aria-hidden="true"
        ></div>
        <div
          class="pointer-events-none absolute -left-14 -bottom-16 h-48 w-48 rounded-full bg-amber-500/10 blur-3xl"
          aria-hidden="true"
        ></div>

        <div class="relative z-10 max-w-2xl">
          <!-- Only Active Game Count Badge -->
          <div class="mb-4">
            <span
              class="inline-flex items-center gap-2 rounded-lg border-2 border-emerald-500/50 bg-emerald-500/15 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-emerald-500"
            >
              <span class="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
              <span>{{ activeGameCount() }} GAME ĐANG MỞ</span>
            </span>
          </div>

          <h1
            class="font-display text-4xl sm:text-6xl font-extrabold tracking-tight leading-[1.05] text-main mb-2.5"
          >
            <span class="bg-gradient-to-r from-cyan-500 via-emerald-500 to-amber-500 bg-clip-text text-transparent">
              SOLO
            </span>
            <span> không?</span>
          </h1>

          <p class="text-base sm:text-xl font-bold text-sub mb-6 tracking-wide">
            hay là mày sợ?
          </p>

          <div class="flex flex-wrap items-center gap-3">
            <button
              type="button"
              (click)="scrollToGames()"
              class="arena-btn arena-btn-primary text-sm sm:text-base px-6"
            >
              <span>⚔️</span>
              <span>Vào đấu trường</span>
              <span>↓</span>
            </button>

            @if (!identity.isIdentified()) {
              <button
                type="button"
                (click)="openIdentity()"
                class="arena-btn arena-btn-secondary text-sm sm:text-base px-5"
              >
                <span>👤</span>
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
                class="arena-panel group relative flex flex-col justify-between overflow-hidden transition-all duration-150 hover:-translate-y-0.5 hover:border-cyan-500"
              >
                <!-- Poster Header Banner -->
                <div
                  class="relative flex items-center justify-between overflow-hidden border-b-2 border-slate-500/20 px-5 py-5"
                  [class]="game.accentBg"
                >
                  <div class="relative z-10 flex items-center gap-3.5">
                    <span
                      class="arena-panel flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center text-3xl sm:text-4xl transition-transform duration-150 group-hover:scale-105"
                    >
                      {{ game.icon }}
                    </span>
                    <div>
                      <span
                        class="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/50 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-500 mb-1.5"
                      >
                        <span class="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                        {{ game.badgeText }}
                      </span>
                      <h3 class="font-display text-xl sm:text-2xl font-extrabold text-main leading-tight">
                        {{ game.name }}
                      </h3>
                      <p class="text-xs font-bold text-muted">{{ game.subtitle }}</p>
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
                <div class="flex flex-1 flex-col justify-between p-5">
                  <p class="text-sm font-medium text-sub mb-4 leading-relaxed">
                    {{ game.description }}
                  </p>

                  <div class="flex flex-wrap items-center gap-2 mb-5">
                    <span class="arena-chip rounded-lg px-2.5 py-1 text-xs font-bold">
                      👥 {{ game.playersLabel }}
                    </span>
                    <span class="arena-chip rounded-lg px-2.5 py-1 font-mono text-xs font-bold text-amber-500">
                      ⏱️ {{ game.durationLabel }}
                    </span>
                  </div>

                  <button
                    type="button"
                    (click)="openGame(game)"
                    class="arena-btn arena-btn-primary w-full text-sm sm:text-base uppercase tracking-wide"
                  >
                    <span>VÀO SẢNH {{ game.name }}</span>
                    <span>➔</span>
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
