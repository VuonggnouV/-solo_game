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
      <!-- Esports Arena Hero Banner -->
      <section
        class="relative overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-br from-[#111827] via-[#0F172A] to-[#090D16] p-6 sm:p-10 mb-7 sm:mb-9 shadow-[0_18px_50px_rgba(0,0,0,0.6)]"
      >
        <!-- Ambient Arena Glows -->
        <div
          class="pointer-events-none absolute -right-16 -top-16 h-60 w-60 rounded-full bg-cyan-500/20 blur-3xl"
          aria-hidden="true"
        ></div>
        <div
          class="pointer-events-none absolute -left-16 -bottom-20 h-56 w-56 rounded-full bg-violet-500/15 blur-3xl"
          aria-hidden="true"
        ></div>

        <div class="relative z-10 max-w-2xl">
          <!-- Only Active Game Count Badge -->
          <div class="mb-4">
            <span
              class="inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.2)]"
            >
              <span class="h-2 w-2 rounded-full bg-emerald-400 animate-pulse"></span>
              <span>{{ activeGameCount() }} GAME ĐANG MỞ</span>
            </span>
          </div>

          <h1
            class="font-display text-4xl sm:text-6xl font-extrabold tracking-tight leading-[1.05] text-slate-50 mb-3"
          >
            <span class="bg-gradient-to-r from-cyan-400 via-emerald-300 to-amber-300 bg-clip-text text-transparent">
              SOLO
            </span>
            <span> không?</span>
          </h1>

          <p class="text-base sm:text-xl font-semibold text-slate-300 mb-6 tracking-wide">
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
          <div class="flex items-center gap-3">
            <h2
              id="games-list-heading"
              class="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-slate-50"
            >
              Đấu Trường Mini-Game
            </h2>
            <span
              class="rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 font-mono text-xs font-bold text-cyan-300"
            >
              {{ activeGameCount() }}/{{ games.length }}
            </span>
          </div>

          @if (identity.player(); as user) {
            <p class="text-xs sm:text-sm font-semibold text-slate-400">
              Sẵn sàng xuất trận, <span class="font-bold text-cyan-300">{{ user.name }}</span>
            </p>
          }
        </div>

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5">
          @for (game of games; track game.id) {
            @if (game.status === 'active') {
              <article
                class="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-800 bg-[#111827] shadow-[0_12px_35px_rgba(0,0,0,0.45)] transition-all duration-200 hover:-translate-y-1 hover:border-cyan-400/70 hover:shadow-[0_0_30px_rgba(6,182,212,0.18)]"
              >
                <!-- Poster Header Banner -->
                <div
                  class="relative flex items-center justify-between overflow-hidden border-b border-slate-800/90 bg-gradient-to-br px-5 py-5"
                  [class]="game.accentBg"
                >
                  <div class="relative z-10 flex items-center gap-3.5">
                    <span
                      class="flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-2xl border border-white/15 bg-[#090D16]/75 text-3xl sm:text-4xl shadow-[0_0_24px_rgba(6,182,212,0.25)] backdrop-blur-sm transition-transform duration-200 group-hover:scale-105"
                    >
                      {{ game.icon }}
                    </span>
                    <div>
                      <span
                        class="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300 mb-1.5"
                      >
                        <span class="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                        {{ game.badgeText }}
                      </span>
                      <h3 class="font-display text-xl sm:text-2xl font-extrabold text-slate-50 leading-tight">
                        {{ game.name }}
                      </h3>
                      <p class="text-xs font-semibold text-slate-400">{{ game.subtitle }}</p>
                    </div>
                  </div>

                  <!-- Decorative Background Watermark -->
                  <span
                    class="pointer-events-none absolute -right-2 -bottom-4 text-7xl opacity-10 select-none transition-transform duration-300 group-hover:scale-110"
                    aria-hidden="true"
                  >
                    {{ game.icon }}
                  </span>
                </div>

                <!-- Card Body -->
                <div class="flex flex-1 flex-col justify-between p-5">
                  <p class="text-sm text-slate-300/90 mb-4 leading-relaxed">
                    {{ game.description }}
                  </p>

                  <div class="flex flex-wrap items-center gap-2 mb-5">
                    <span
                      class="rounded-lg border border-slate-700/80 bg-[#090D16] px-2.5 py-1 text-xs font-semibold text-slate-300"
                    >
                      👥 {{ game.playersLabel }}
                    </span>
                    <span
                      class="rounded-lg border border-slate-700/80 bg-[#090D16] px-2.5 py-1 font-mono text-xs font-semibold text-amber-300"
                    >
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
                class="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-800/70 bg-[#0D1322]/75 opacity-60 select-none cursor-not-allowed"
              >
                <div
                  class="flex items-center justify-between border-b border-slate-800/70 bg-gradient-to-br from-slate-900 to-[#090D16] px-5 py-4"
                >
                  <div class="flex items-center gap-3.5">
                    <span
                      class="flex h-13 w-13 items-center justify-center rounded-2xl border border-slate-700/70 bg-slate-900/90 text-2xl grayscale"
                    >
                      {{ game.icon }}
                    </span>
                    <div>
                      <span
                        class="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800/90 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-1"
                      >
                        🔒 {{ game.badgeText }}
                      </span>
                      <h3 class="font-display text-lg sm:text-xl font-extrabold text-slate-300 leading-tight">
                        {{ game.name }}
                      </h3>
                      <p class="text-xs font-medium text-slate-500">{{ game.subtitle }}</p>
                    </div>
                  </div>
                </div>

                <div class="flex flex-1 flex-col justify-between p-5">
                  <p class="text-sm text-slate-400 mb-4 leading-relaxed">
                    {{ game.description }}
                  </p>

                  <div class="flex flex-wrap items-center gap-2 mb-5">
                    <span
                      class="rounded-lg border border-slate-800 bg-[#090D16]/70 px-2.5 py-1 text-xs font-medium text-slate-500"
                    >
                      👥 {{ game.playersLabel }}
                    </span>
                    <span
                      class="rounded-lg border border-slate-800 bg-[#090D16]/70 px-2.5 py-1 font-mono text-xs font-medium text-slate-500"
                    >
                      ⏱️ {{ game.durationLabel }}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled
                    class="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-900/80 px-4 py-2 text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-500 cursor-not-allowed"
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
