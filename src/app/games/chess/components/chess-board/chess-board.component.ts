import { Component, computed, effect, input, output, signal } from '@angular/core';
import { Chess, Move, Square } from 'chess.js';
import { LastMove } from '../../models/chess.models';
import { ChessPieceComponent } from '../chess-piece/chess-piece.component';

export interface BoardMoveEvent {
  from: Square;
  to: Square;
}

export interface PromotionRequestEvent {
  from: Square;
  to: Square;
  color: 'w' | 'b';
}

interface BoardSquareVM {
  square: Square;
  fileLabel: string | null;
  rankLabel: string | null;
  isLight: boolean;
  piece: { type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k'; color: 'w' | 'b' } | null;
  isLastMove: boolean;
  isSelected: boolean;
  isLegalTarget: boolean;
  isLegalCapture: boolean;
  isKingInCheck: boolean;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

@Component({
  selector: 'app-chess-board',
  standalone: true,
  imports: [ChessPieceComponent],
  template: `
    <div
      class="relative aspect-square w-full overflow-hidden rounded-xl border-[3px] border-ink bg-ink shadow-[6px_6px_0px_#111] select-none touch-manipulation"
    >
      <div class="grid h-full w-full grid-cols-8 grid-rows-8">
        @for (sq of squares(); track sq.square) {
          <button
            type="button"
            (click)="onSquareTap(sq)"
            [attr.aria-label]="'Ô ' + sq.square"
            class="relative flex items-center justify-center p-0.5 sm:p-1 transition-colors duration-75 focus:outline-none"
            [class]="squareBgClass(sq)"
          >
            <!-- Rank Coordinate (top-left of leftmost column) -->
            @if (sq.rankLabel) {
              <span
                class="pointer-events-none absolute top-0.5 left-1 font-mono text-[9px] sm:text-[11px] font-extrabold leading-none"
                [class]="sq.isLight ? 'text-ink/70' : 'text-ink/80'"
              >
                {{ sq.rankLabel }}
              </span>
            }

            <!-- File Coordinate (bottom-right of bottommost row) -->
            @if (sq.fileLabel) {
              <span
                class="pointer-events-none absolute bottom-0.5 right-1 font-mono text-[9px] sm:text-[11px] font-extrabold leading-none"
                [class]="sq.isLight ? 'text-ink/70' : 'text-ink/80'"
              >
                {{ sq.fileLabel }}
              </span>
            }

            <!-- Legal Move Indicator (Empty square: black dot with white border) -->
            @if (sq.isLegalTarget && !sq.isLegalCapture) {
              <span
                class="pointer-events-none z-10 h-[28%] w-[28%] rounded-full bg-ink/85 ring-2 ring-white"
              ></span>
            }

            <!-- Legal Capture Indicator (Ring around piece) -->
            @if (sq.isLegalCapture) {
              <span
                class="pointer-events-none absolute inset-[6%] z-10 rounded-full border-[3.5px] sm:border-[4px] border-ink/85 ring-2 ring-white/90"
              ></span>
            }

            <!-- Chess Piece SVG -->
            @if (sq.piece) {
              <div
                class="relative z-20 h-[88%] w-[88%] transition-transform duration-100"
                [class.scale-105]="sq.isSelected"
              >
                <app-chess-piece [type]="sq.piece.type" [color]="sq.piece.color" />
              </div>
            }
          </button>
        }
      </div>
    </div>
  `,
})
export class ChessBoardComponent {
  readonly fen = input.required<string>();
  readonly flipped = input<boolean>(false);
  readonly interactive = input<boolean>(false);
  readonly allowedColor = input<'w' | 'b' | null>(null);
  readonly lastMove = input<LastMove | null>(null);

  readonly moveSelected = output<BoardMoveEvent>();
  readonly promotionRequired = output<PromotionRequestEvent>();

  readonly selectedSquare = signal<Square | null>(null);

  private readonly chessInstance = computed(() => {
    try {
      return new Chess(this.fen());
    } catch {
      return new Chess();
    }
  });

  private readonly legalMovesForSelected = computed<Move[]>(() => {
    const selected = this.selectedSquare();
    if (!selected || !this.interactive()) return [];
    const chess = this.chessInstance();
    return chess.moves({ square: selected, verbose: true });
  });

  readonly squares = computed<BoardSquareVM[]>(() => {
    const chess = this.chessInstance();
    const isFlipped = this.flipped();
    const last = this.lastMove();
    const selected = this.selectedSquare();
    const legalMoves = this.legalMovesForSelected();
    const inCheck = chess.inCheck();
    const turn = chess.turn();

    const legalTargetMap = new Map<string, Move>();
    for (const m of legalMoves) {
      if (!legalTargetMap.has(m.to)) {
        legalTargetMap.set(m.to, m);
      }
    }

    const rowIndices = isFlipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
    const colIndices = isFlipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

    const board = chess.board();
    const result: BoardSquareVM[] = [];

    for (let visualRow = 0; visualRow < 8; visualRow++) {
      const r = rowIndices[visualRow];
      for (let visualCol = 0; visualCol < 8; visualCol++) {
        const c = colIndices[visualCol];
        const sqName = `${FILES[c]}${RANKS[r]}` as Square;
        const cell = board[r][c];
        const legalMove = legalTargetMap.get(sqName);
        const isKingChecked = Boolean(
          inCheck && cell && cell.type === 'k' && cell.color === turn
        );

        result.push({
          square: sqName,
          rankLabel: visualCol === 0 ? RANKS[r] : null,
          fileLabel: visualRow === 7 ? FILES[c] : null,
          isLight: (r + c) % 2 === 0,
          piece: cell ? { type: cell.type, color: cell.color } : null,
          isLastMove: Boolean(last && (last.from === sqName || last.to === sqName)),
          isSelected: selected === sqName,
          isLegalTarget: Boolean(legalMove),
          isLegalCapture: Boolean(legalMove && (cell !== null || legalMove.isEnPassant())),
          isKingInCheck: isKingChecked,
        });
      }
    }

    return result;
  });

  constructor() {
    // Clear selection whenever FEN changes
    effect(() => {
      this.fen();
      this.selectedSquare.set(null);
    });
  }

  squareBgClass(sq: BoardSquareVM): string {
    const cursor = this.interactive() ? 'cursor-pointer' : 'cursor-default';
    if (sq.isKingInCheck) {
      return `animate-check-pulse bg-neo-coral ${cursor}`;
    }
    if (sq.isSelected) {
      return `bg-neo-purple ${cursor}`;
    }
    if (sq.isLastMove) {
      return `bg-board-last ${cursor}`;
    }
    return `${sq.isLight ? 'bg-board-light' : 'bg-board-dark'} ${cursor}`;
  }

  onSquareTap(sq: BoardSquareVM): void {
    if (!this.interactive()) return;

    const chess = this.chessInstance();
    const myColor = this.allowedColor();
    if (!myColor || chess.turn() !== myColor) {
      this.selectedSquare.set(null);
      return;
    }

    const currentSelected = this.selectedSquare();

    // Tapping same square -> deselect
    if (currentSelected === sq.square) {
      this.selectedSquare.set(null);
      return;
    }

    // If a piece is already selected, check if tapped square is a legal destination
    if (currentSelected) {
      const matchingMoves = this.legalMovesForSelected().filter((m) => m.to === sq.square);
      if (matchingMoves.length > 0) {
        const isPromotion = matchingMoves.some((m) => m.isPromotion());
        this.selectedSquare.set(null);
        if (isPromotion) {
          this.promotionRequired.emit({
            from: currentSelected,
            to: sq.square,
            color: myColor,
          });
        } else {
          this.moveSelected.emit({
            from: currentSelected,
            to: sq.square,
          });
        }
        return;
      }
    }

    // Otherwise, select tapped piece if it belongs to current player
    if (sq.piece && sq.piece.color === myColor) {
      this.selectedSquare.set(sq.square);
    } else {
      this.selectedSquare.set(null);
    }
  }
}
