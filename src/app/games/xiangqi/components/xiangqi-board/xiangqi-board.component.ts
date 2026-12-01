import { Component, computed, effect, input, output, signal } from '@angular/core';
import {
  XIANGQI_LABELS,
  XiangqiMove,
  XiangqiPiece,
  XiangqiPos,
  XiangqiSide,
  findGeneral,
  getLegalMovesFrom,
  isSideInCheck,
  parseXiangqiFen,
} from '../../engine/xiangqi.engine';
import { XiangqiLastMove } from '../../models/xiangqi.models';

interface XiangqiCellVM {
  key: string;
  row: number;
  col: number;
  piece: XiangqiPiece | null;
  han: string;
  vi: string;
  isSelected: boolean;
  isLastFrom: boolean;
  isLastTo: boolean;
  isLegalTarget: boolean;
  isLegalCapture: boolean;
  isGeneralInCheck: boolean;
}

@Component({
  selector: 'app-xiangqi-board',
  standalone: true,
  template: `
    <div
      class="relative aspect-[9/10] w-full overflow-hidden rounded-xl border-[3px] border-ink bg-[#FFF5D6] shadow-[6px_6px_0px_#111] select-none touch-manipulation"
    >
      <!-- SVG Traditional Xiangqi Grid -->
      <svg
        viewBox="0 0 90 100"
        class="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        <!-- Outer border inside board -->
        <rect x="5" y="5" width="80" height="90" fill="#FFF8E1" stroke="#111111" stroke-width="0.9" />

        <!-- River Band (y: 45..55) -->
        <rect x="5" y="45" width="80" height="10" fill="#7DD3FC" fill-opacity="0.38" />

        <!-- Horizontal lines (10 ranks) -->
        @for (y of rankLines; track y) {
          <line x1="5" [attr.y1]="y" x2="85" [attr.y2]="y" stroke="#111111" stroke-width="0.55" />
        }

        <!-- Vertical lines (inner 7 files broken across river) -->
        @for (x of innerFileLines; track x) {
          <line [attr.x1]="x" y1="5" [attr.x2]="x" y2="45" stroke="#111111" stroke-width="0.55" />
          <line [attr.x1]="x" y1="55" [attr.x2]="x" y2="95" stroke="#111111" stroke-width="0.55" />
        }

        <!-- Top Palace Diagonals -->
        <line x1="35" y1="5" x2="55" y2="25" stroke="#111111" stroke-width="0.55" />
        <line x1="55" y1="5" x2="35" y2="25" stroke="#111111" stroke-width="0.55" />

        <!-- Bottom Palace Diagonals -->
        <line x1="35" y1="75" x2="55" y2="95" stroke="#111111" stroke-width="0.55" />
        <line x1="55" y1="75" x2="35" y2="95" stroke="#111111" stroke-width="0.55" />

        <!-- Star-point Markers (Cannon & Soldier positions) -->
        @for (pt of starPoints; track $index) {
          <circle [attr.cx]="pt.x" [attr.cy]="pt.y" r="0.9" fill="#111111" fill-opacity="0.45" />
        }

        <!-- River Labels -->
        <text
          x="24"
          y="51.6"
          text-anchor="middle"
          font-size="4.4"
          font-weight="800"
          fill="#111111"
          fill-opacity="0.78"
        >
          楚 河 · SỞ HÀ
        </text>
        <text
          x="66"
          y="51.6"
          text-anchor="middle"
          font-size="4.4"
          font-weight="800"
          fill="#111111"
          fill-opacity="0.78"
        >
          漢 界 · HÁN GIỚI
        </text>
      </svg>

      <!-- Interactive 9x10 Intersection Grid -->
      <div class="absolute inset-0 grid grid-cols-9 grid-rows-10">
        @for (cell of cells(); track cell.key) {
          <button
            type="button"
            (click)="onCellTap(cell)"
            [attr.aria-label]="'Hàng ' + (cell.row + 1) + ' cột ' + (cell.col + 1)"
            class="relative flex items-center justify-center focus:outline-none"
            [class]="interactive() ? 'cursor-pointer' : 'cursor-default'"
          >
            <!-- Last Move Origin Marker -->
            @if (cell.isLastFrom && !cell.piece) {
              <span
                class="pointer-events-none h-[34%] w-[34%] rounded-full border-2 border-ink bg-board-last/90"
              ></span>
            }

            <!-- Legal Move Dot (Empty intersection) -->
            @if (cell.isLegalTarget && !cell.isLegalCapture) {
              <span
                class="pointer-events-none z-20 h-[32%] w-[32%] rounded-full bg-ink/85 ring-2 ring-white"
              ></span>
            }

            <!-- Legal Capture Ring -->
            @if (cell.isLegalCapture) {
              <span
                class="pointer-events-none absolute inset-[3%] z-30 rounded-full border-[3px] border-neo-coral ring-2 ring-ink"
              ></span>
            }

            <!-- Xiangqi Piece Token -->
            @if (cell.piece; as p) {
              <div
                class="relative z-20 flex h-[86%] w-[86%] flex-col items-center justify-center rounded-full border-[2px] sm:border-[2.5px] border-ink transition-transform duration-100"
                [class]="pieceContainerClass(cell, p)"
              >
                <div
                  class="flex h-[84%] w-[84%] flex-col items-center justify-center rounded-full border-[1.5px]"
                  [class]="p.side === 'red' ? 'border-[#DC2626]' : 'border-ink'"
                >
                  <span
                    class="text-[clamp(14px,4.4vw,24px)] font-extrabold leading-none"
                    [class]="p.side === 'red' ? 'text-[#DC2626]' : 'text-ink'"
                  >
                    {{ cell.han }}
                  </span>
                  <span
                    class="hidden sm:block text-[7px] font-extrabold leading-none mt-0.5 uppercase tracking-tighter"
                    [class]="p.side === 'red' ? 'text-[#DC2626]/85' : 'text-ink/75'"
                  >
                    {{ cell.vi }}
                  </span>
                </div>
              </div>
            }
          </button>
        }
      </div>
    </div>
  `,
})
export class XiangqiBoardComponent {
  readonly fen = input.required<string>();
  readonly flipped = input<boolean>(false);
  readonly interactive = input<boolean>(false);
  readonly allowedSide = input<XiangqiSide | null>(null);
  readonly lastMove = input<XiangqiLastMove | null>(null);

  readonly moveSelected = output<{ from: XiangqiPos; to: XiangqiPos }>();

  readonly selectedPos = signal<XiangqiPos | null>(null);

  readonly rankLines = [5, 15, 25, 35, 45, 55, 65, 75, 85, 95];
  readonly innerFileLines = [15, 25, 35, 45, 55, 65, 75];
  readonly starPoints = [
    { x: 15, y: 25 },
    { x: 75, y: 25 },
    { x: 15, y: 75 },
    { x: 75, y: 75 },
    { x: 5, y: 35 },
    { x: 25, y: 35 },
    { x: 45, y: 35 },
    { x: 65, y: 35 },
    { x: 85, y: 35 },
    { x: 5, y: 65 },
    { x: 25, y: 65 },
    { x: 45, y: 65 },
    { x: 65, y: 65 },
    { x: 85, y: 65 },
  ];

  private readonly state = computed(() => parseXiangqiFen(this.fen()));

  private readonly legalMoves = computed<XiangqiMove[]>(() => {
    const sel = this.selectedPos();
    if (!sel || !this.interactive()) return [];
    return getLegalMovesFrom(this.state(), sel.row, sel.col);
  });

  readonly cells = computed<XiangqiCellVM[]>(() => {
    const st = this.state();
    const isFlipped = this.flipped();
    const last = this.lastMove();
    const sel = this.selectedPos();
    const legal = this.legalMoves();

    const legalMap = new Map<string, XiangqiMove>();
    for (const m of legal) {
      legalMap.set(`${m.to.row}-${m.to.col}`, m);
    }

    const inCheck = isSideInCheck(st.board, st.turn);
    const checkedGeneral = inCheck ? findGeneral(st.board, st.turn) : null;

    const rows = isFlipped ? [9, 8, 7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    const cols = isFlipped ? [8, 7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7, 8];

    const list: XiangqiCellVM[] = [];
    for (const r of rows) {
      for (const c of cols) {
        const piece = st.board[r][c];
        const key = `${r}-${c}`;
        const legalMove = legalMap.get(key);
        const label = piece ? XIANGQI_LABELS[piece.side][piece.type] : { han: '', vi: '' };

        list.push({
          key,
          row: r,
          col: c,
          piece,
          han: label.han,
          vi: label.vi,
          isSelected: Boolean(sel && sel.row === r && sel.col === c),
          isLastFrom: Boolean(last && last.from.row === r && last.from.col === c),
          isLastTo: Boolean(last && last.to.row === r && last.to.col === c),
          isLegalTarget: Boolean(legalMove),
          isLegalCapture: Boolean(legalMove?.isCapture),
          isGeneralInCheck: Boolean(
            checkedGeneral && checkedGeneral.row === r && checkedGeneral.col === c
          ),
        });
      }
    }

    return list;
  });

  constructor() {
    effect(() => {
      this.fen();
      this.selectedPos.set(null);
    });
  }

  pieceContainerClass(cell: XiangqiCellVM, p: XiangqiPiece): string {
    const baseShadow = 'shadow-[2px_2px_0px_#111]';
    if (cell.isGeneralInCheck) {
      return `animate-check-pulse bg-neo-coral ${baseShadow} scale-105`;
    }
    if (cell.isSelected) {
      return `bg-neo-purple ${baseShadow} scale-110 -translate-y-0.5`;
    }
    if (cell.isLastTo) {
      return `bg-board-last ${baseShadow}`;
    }
    return p.side === 'red' ? `bg-[#FFFDF5] ${baseShadow}` : `bg-[#F3F4F6] ${baseShadow}`;
  }

  onCellTap(cell: XiangqiCellVM): void {
    if (!this.interactive()) return;

    const st = this.state();
    const mySide = this.allowedSide();
    if (!mySide || st.turn !== mySide) {
      this.selectedPos.set(null);
      return;
    }

    const current = this.selectedPos();
    if (current && current.row === cell.row && current.col === cell.col) {
      this.selectedPos.set(null);
      return;
    }

    if (current) {
      const targetMove = this.legalMoves().find(
        (m) => m.to.row === cell.row && m.to.col === cell.col
      );
      if (targetMove) {
        this.selectedPos.set(null);
        this.moveSelected.emit({ from: current, to: { row: cell.row, col: cell.col } });
        return;
      }
    }

    if (cell.piece && cell.piece.side === mySide) {
      this.selectedPos.set({ row: cell.row, col: cell.col });
    } else {
      this.selectedPos.set(null);
    }
  }
}
