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
      <!-- Hero Section -->
      <section
        class="neo-card-lg relative overflow-hidden bg-neo-yellow p-5 sm:p-8 mb-6 sm:mb-8"
      >
        <div
          class="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full border-[3px] border-ink bg-neo-pink opacity-85 hidden sm:block"
          aria-hidden="true"
        ></div>
        <div
          class="pointer-events-none absolute right-20 -bottom-10 h-24 w-24 rotate-12 rounded-xl border-[3px] border-ink bg-neo-sky opacity-85 hidden md:block"
          aria-hidden="true"
        ></div>

        <div class="relative z-10 max-w-2xl">
          <div class="flex flex-wrap items-center gap-2 mb-3">
            <span class="neo-badge bg-white">⚡ REALTIME MULTIPLAYER</span>
            <span class="neo-badge bg-neo-lime">🎮 {{ activeGameCount() }} GAME ĐANG MỞ</span>
            <span class="neo-badge bg-neo-sky">📱 MOBILE & PC</span>
          </div>

          <h1
            class="font-display text-3xl sm:text-5xl font-extrabold leading-[1.1] tracking-tight text-ink mb-3"
          >
            Sảnh Mini-Game<br />
            <span class="inline-block bg-white border-2 border-ink px-2 py-0.5 rounded-lg mt-1 shadow-[3px_3px_0px_#111]">
              Rủ Bạn Chơi Ngay!
            </span>
          </h1>

          <p class="text-sm sm:text-base font-semibold text-ink/85 max-w-xl mb-5">
            Chọn mini-game yêu thích bên dưới, tạo phòng trong 1 chạm và gửi link mời bạn bè chiến ngay lập tức. Không cần cài app, mượt mà trên mọi màn hình.
          </p>

          <div class="flex flex-wrap items-center gap-3">
            <button
              type="button"
              (click)="scrollToGames()"
              class="neo-btn bg-neo-lime text-sm sm:text-base px-5"
            >
              <span>🕹️</span>
              <span>Khám phá kho game</span>
              <span>↓</span>
            </button>

            @if (!identity.isIdentified()) {
              <button
                type="button"
                (click)="openIdentity()"
                class="neo-btn bg-white text-sm sm:text-base"
              >
                <span>👤</span>
                <span>Đặt tên / Đăng nhập</span>
              </button>
            }
          </div>
        </div>
      </section>

      <!-- Games Grid Section -->
      <section id="games-grid" aria-labelledby="games-list-heading">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div class="flex items-center gap-2.5">
            <h2
              id="games-list-heading"
              class="font-display text-xl sm:text-2xl font-extrabold text-ink"
            >
              Kho Mini-Game
            </h2>
            <span class="neo-badge bg-neo-purple">
              {{ activeGameCount() }}/{{ games.length }} khả dụng
            </span>
          </div>

          @if (identity.player(); as user) {
            <p class="text-xs sm:text-sm font-bold text-neutral-700">
              Xin chào, <span class="underline decoration-2">{{ user.name }}</span> 👋
            </p>
          }
        </div>

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-2 sm:gap-5">
          @for (game of games; track game.id) {
            @if (game.status === 'active') {
              <article
                class="neo-card-lg group flex flex-col justify-between overflow-hidden bg-white transition-transform hover:-translate-y-0.5"
              >
                <!-- Card Top Accent Bar -->
                <div
                  class="flex items-center justify-between border-b-2 border-ink px-4 py-3"
                  [class]="game.accentBg"
                >
                  <div class="flex items-center gap-2.5">
                    <span
                      class="flex h-12 w-12 items-center justify-center rounded-xl border-2 border-ink bg-white text-2xl shadow-[3px_3px_0px_#111]"
                    >
                      {{ game.icon }}
                    </span>
                    <div>
                      <h3 class="font-display text-lg sm:text-xl font-extrabold text-ink leading-tight">
                        {{ game.name }}
                      </h3>
                      <p class="text-xs font-bold text-ink/75">{{ game.subtitle }}</p>
                    </div>
                  </div>
                  <span class="neo-badge bg-neo-lime shrink-0">
                    ● {{ game.badgeText }}
                  </span>
                </div>

                <!-- Card Body -->
                <div class="flex flex-1 flex-col justify-between p-4 sm:p-5">
                  <p class="text-sm font-medium text-neutral-700 mb-4 leading-relaxed">
                    {{ game.description }}
                  </p>

                  <div class="flex flex-wrap items-center gap-2 mb-4">
                    <span class="rounded-md border-2 border-ink bg-neo-sky/40 px-2 py-0.5 text-xs font-bold">
                      👥 {{ game.playersLabel }}
                    </span>
                    <span class="rounded-md border-2 border-ink bg-neo-purple/40 px-2 py-0.5 text-xs font-bold">
                      ⏱️ {{ game.durationLabel }}
                    </span>
                  </div>

                  <button
                    type="button"
                    (click)="openGame(game)"
                    class="neo-btn w-full bg-neo-yellow text-sm sm:text-base"
                  >
                    <span>Vào sảnh {{ game.name }}</span>
                    <span>→</span>
                  </button>
                </div>
              </article>
            } @else {
              <!-- Coming Soon Card (Disabled) -->
              <article
                aria-disabled="true"
                class="flex flex-col justify-between overflow-hidden rounded-xl border-2 border-dashed border-ink/50 bg-neutral-100/90 opacity-80 select-none cursor-not-allowed"
              >
                <div
                  class="flex items-center justify-between border-b-2 border-dashed border-ink/30 bg-neutral-200/80 px-4 py-3"
                >
                  <div class="flex items-center gap-2.5">
                    <span
                      class="flex h-12 w-12 items-center justify-center rounded-xl border-2 border-ink/40 bg-neutral-100 text-2xl grayscale"
                    >
                      {{ game.icon }}
                    </span>
                    <div>
                      <h3 class="font-display text-lg sm:text-xl font-extrabold text-neutral-700 leading-tight">
                        {{ game.name }}
                      </h3>
                      <p class="text-xs font-bold text-neutral-500">{{ game.subtitle }}</p>
                    </div>
                  </div>
                  <span
                    class="rounded-md border-2 border-ink/60 bg-neutral-300 px-2 py-0.5 text-xs font-extrabold text-neutral-700 shrink-0"
                  >
                    🔒 {{ game.badgeText }}
                  </span>
                </div>

                <div class="flex flex-1 flex-col justify-between p-4 sm:p-5">
                  <p class="text-sm font-medium text-neutral-500 mb-4 leading-relaxed">
                    {{ game.description }}
                  </p>

                  <div class="flex flex-wrap items-center gap-2 mb-4">
                    <span class="rounded-md border border-neutral-400 bg-neutral-200 px-2 py-0.5 text-xs font-bold text-neutral-600">
                      👥 {{ game.playersLabel }}
                    </span>
                    <span class="rounded-md border border-neutral-400 bg-neutral-200 px-2 py-0.5 text-xs font-bold text-neutral-600">
                      ⏱️ {{ game.durationLabel }}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled
                    class="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border-2 border-neutral-400 bg-neutral-200 px-4 py-2 text-sm font-extrabold text-neutral-500 cursor-not-allowed"
                  >
                    <span>🚧</span>
                    <span>Đang phát triển</span>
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
