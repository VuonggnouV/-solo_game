import { Component, computed, input, output } from '@angular/core';
import { CardId, RANK_LABELS, SUIT_SYMBOLS } from '../../models/tien-len.models';
import { getCardRank, getCardSuit, isRedSuit } from '../../engine/tien-len.rules';

@Component({
  selector: 'app-playing-card',
  standalone: true,
  template: `
    @if (faceDown()) {
      <div
        class="tl-card tl-card-back select-none"
        [class.tl-card-sm]="size() === 'sm'"
        [class.tl-card-md]="size() === 'md'"
        [class.tl-card-lg]="size() === 'lg'"
        aria-hidden="true"
      >
        <div class="tl-card-back-pattern"></div>
      </div>
    } @else {
      <button
        type="button"
        class="tl-card tl-card-face select-none text-left"
        [class.tl-card-sm]="size() === 'sm'"
        [class.tl-card-md]="size() === 'md'"
        [class.tl-card-lg]="size() === 'lg'"
        [class.tl-card-vertical]="vertical()"
        [class.tl-card-selected]="selected()"
        [class.tl-card-interactive]="interactive()"
        [class.tl-card-red]="isRed()"
        [class.tl-card-black]="!isRed()"
        [class.tl-card-two]="isTwo()"
        [disabled]="!interactive()"
        [attr.aria-pressed]="interactive() ? selected() : null"
        [attr.aria-label]="ariaLabel()"
        (click)="onClick()"
      >
        <!-- Top-left corner index (always visible in fan) -->
        <span class="tl-corner-top">
          <span class="tl-rank">{{ rankLabel() }}</span>
          <span class="tl-suit-sm">{{ suitSymbol() }}</span>
        </span>

        <!-- Center large suit watermark -->
        <span class="tl-suit-center" aria-hidden="true">{{ suitSymbol() }}</span>

        <!-- Bottom-right inverted corner -->
        @if (size() !== 'sm' && !vertical()) {
          <span class="tl-corner-bottom" aria-hidden="true">
            <span class="tl-rank">{{ rankLabel() }}</span>
            <span class="tl-suit-sm">{{ suitSymbol() }}</span>
          </span>
        }
      </button>
    }
  `,
  styles: [
    `
      :host {
        display: inline-block;
      }

      .tl-card {
        position: relative;
        display: inline-flex;
        flex-direction: column;
        justify-content: space-between;
        border-radius: 0.7rem;
        transition:
          transform 180ms cubic-bezier(0.22, 1, 0.36, 1),
          box-shadow 180ms ease,
          border-color 180ms ease;
        box-sizing: border-box;
      }

      @media (prefers-reduced-motion: reduce) {
        .tl-card {
          transition: none;
        }
      }

      .tl-card-sm {
        width: 44px;
        height: 62px;
        border-radius: 0.45rem;
        padding: 3px 4px;
      }

      .tl-card-md {
        width: 62px;
        height: 88px;
        padding: 5px 6px;
      }

      .tl-card-lg {
        width: 72px;
        height: 104px;
        padding: 6px 7px;
      }

      @media (min-width: 640px) {
        .tl-card-lg {
          width: 82px;
          height: 118px;
          padding: 7px 8px;
        }
      }

      /* Mobile landscape compact card sizing so whole table fits in 1 screen without clipping */
      @media (max-height: 559px) and (orientation: landscape) {
        .tl-card-md {
          width: 42px;
          height: 58px;
          padding: 3px 4px;
          border-radius: 0.45rem;
        }
        .tl-card-md .tl-rank {
          font-size: 12px;
        }
        .tl-card-md .tl-suit-sm {
          font-size: 10px;
        }
        .tl-card-md .tl-suit-center {
          font-size: 18px;
        }
        .tl-card-lg {
          width: 46px;
          height: 64px;
          padding: 3px 4px;
          border-radius: 0.48rem;
        }
        .tl-card-lg .tl-rank {
          font-size: 14px;
        }
        .tl-card-lg .tl-suit-sm {
          font-size: 11px;
        }
        .tl-card-lg .tl-suit-center {
          font-size: 20px;
        }
        .tl-card-selected {
          transform: translateY(-12px) !important;
        }
      }

      /* Mobile portrait vertical-stack cards (rank + suit side-by-side at top strip) */
      .tl-card-vertical {
        width: 60px !important;
        height: 68px !important;
        padding: 4px 6px !important;
        border-radius: 0.55rem !important;
      }

      @media (max-height: 700px) and (orientation: portrait) {
        .tl-card-vertical {
          width: 56px !important;
          height: 62px !important;
        }
      }

      .tl-card-vertical .tl-corner-top {
        flex-direction: row;
        align-items: baseline;
        gap: 3px;
      }

      .tl-card-vertical .tl-rank {
        font-size: 16px !important;
      }

      .tl-card-vertical .tl-suit-sm {
        font-size: 14px !important;
        margin-top: 0;
      }

      .tl-card-vertical .tl-suit-center {
        top: 18px;
        font-size: 26px !important;
      }

      .tl-card-vertical.tl-card-selected {
        transform: translateX(16px) !important;
      }

      .tl-card-face {
        background: linear-gradient(180deg, #ffffff 0%, #faf7f0 100%);
        border: 1.5px solid rgba(15, 23, 42, 0.16);
        box-shadow:
          0 4px 12px rgba(2, 6, 23, 0.28),
          inset 0 1px 0 rgba(255, 255, 255, 0.9);
      }

      .tl-card-two {
        border-color: rgba(245, 158, 11, 0.55);
      }

      .tl-card-red {
        color: #dc2626;
      }

      .tl-card-black {
        color: #0f172a;
      }

      .tl-card-interactive {
        cursor: pointer;
      }

      @media (hover: hover) and (pointer: fine) {
        .tl-card-interactive:hover:not(:disabled):not(.tl-card-selected) {
          border-color: rgba(56, 189, 248, 0.7);
          box-shadow: 0 8px 18px rgba(2, 6, 23, 0.34);
        }
      }

      .tl-card-interactive:focus-visible {
        outline: 2px solid #06b6d4;
        outline-offset: 2px;
      }

      .tl-card-selected {
        transform: translateY(-20px) !important;
        border-color: #06b6d4;
        box-shadow:
          0 14px 28px rgba(6, 182, 212, 0.35),
          0 0 0 2.5px rgba(6, 182, 212, 0.75);
      }

      .tl-corner-top,
      .tl-corner-bottom {
        display: flex;
        flex-direction: column;
        align-items: center;
        line-height: 1;
        width: fit-content;
      }

      .tl-corner-bottom {
        align-self: flex-end;
        transform: rotate(180deg);
      }

      .tl-rank {
        font-family: var(--font-display);
        font-weight: 800;
        letter-spacing: -0.04em;
      }

      .tl-card-sm .tl-rank {
        font-size: 13px;
      }
      .tl-card-md .tl-rank {
        font-size: 16px;
      }
      .tl-card-lg .tl-rank {
        font-size: 19px;
      }

      .tl-suit-sm {
        font-size: 13px;
        margin-top: 1px;
      }

      .tl-card-sm .tl-suit-sm {
        font-size: 11px;
      }

      .tl-suit-center {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        pointer-events: none;
        opacity: 0.9;
      }

      .tl-card-sm .tl-suit-center {
        font-size: 20px;
      }
      .tl-card-md .tl-suit-center {
        font-size: 28px;
      }
      .tl-card-lg .tl-suit-center {
        font-size: 36px;
      }

      .tl-card-back {
        background: linear-gradient(135deg, #0f766e 0%, #115e59 55%, #0f172a 100%);
        border: 1.5px solid rgba(255, 255, 255, 0.25);
        box-shadow: 0 3px 10px rgba(2, 6, 23, 0.4);
        padding: 4px;
      }

      .tl-card-back-pattern {
        width: 100%;
        height: 100%;
        border-radius: 0.42rem;
        border: 1px solid rgba(255, 255, 255, 0.22);
        background-image: radial-gradient(rgba(255, 255, 255, 0.18) 1px, transparent 1px);
        background-size: 7px 7px;
      }
    `,
  ],
})
export class PlayingCardComponent {
  readonly card = input<CardId>(0);
  readonly faceDown = input<boolean>(false);
  readonly selected = input<boolean>(false);
  readonly interactive = input<boolean>(false);
  readonly size = input<'sm' | 'md' | 'lg'>('lg');
  readonly vertical = input<boolean>(false);

  readonly toggle = output<CardId>();

  readonly rankLabel = computed(() => RANK_LABELS[getCardRank(this.card())] ?? '?');
  readonly suitSymbol = computed(() => SUIT_SYMBOLS[getCardSuit(this.card())] ?? '♠');
  readonly isRed = computed(() => isRedSuit(this.card()));
  readonly isTwo = computed(() => getCardRank(this.card()) === 12);
  readonly ariaLabel = computed(() => `${this.rankLabel()}${this.suitSymbol()}`);

  onClick(): void {
    if (this.interactive()) {
      this.toggle.emit(this.card());
    }
  }
}
