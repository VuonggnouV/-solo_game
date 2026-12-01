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
  isAnimatingDest: boolean;
  animDx: string;
  animDy: string;
}

@Component({
  selector: 'app-xiangqi-board',
  standalone: true,
  template: `
    <div
      class="relative aspect-[9/10] w-full overflow-hidden rounded-xl border-2 border-amber-900/70 bg-gradient-to-b from-[#D4A373] via-[#CC9E6E] to-[#C69C6D] shadow-[0_12px_36px_rgba(0,0,0,0.58),inset_0_1px_0_rgba(255,255,255,0.25)] select-none touch-manipulation"
    >
      <!-- SVG Luxury Wood Xiangqi Grid -->
      <svg
        viewBox="0 0 90 100"
        class="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        <!-- Outer subtle bevel border -->
        <rect
          x="5"
          y="5"
          width="80"
          height="90"
          fill="rgba(255, 248, 225, 0.14)"
          stroke="#4A2C16"
          stroke-width="0.95"
        />

        <!-- River Band (y: 45..55) -->
        <rect x="5" y="45" width="80" height="10" fill="rgba(74, 44, 22, 0.1)" />

        <!-- Horizontal lines (10 ranks) -->
        @for (y of rankLines; track y) {
          <line x1="5" [attr.y1]="y" x2="85" [attr.y2]="y" stroke="#4A2C16" stroke-width="0.6" />
        }

        <!-- Vertical lines (inner 7 files broken across river) -->
        @for (x of innerFileLines; track x) {
          <line [attr.x1]="x" y1="5" [attr.x2]="x" y2="45" stroke="#4A2C16" stroke-width="0.6" />
          <line [attr.x1]="x" y1="55" [attr.x2]="x" y2="95" stroke="#4A2C16" stroke-width="0.6" />
        }

        <!-- Top Palace Diagonals -->
        <line x1="35" y1="5" x2="55" y2="25" stroke="#4A2C16" stroke-width="0.6" />
        <line x1="55" y1="5" x2="35" y2="25" stroke="#4A2C16" stroke-width="0.6" />

        <!-- Bottom Palace Diagonals -->
        <line x1="35" y1="75" x2="55" y2="95" stroke="#4A2C16" stroke-width="0.6" />
        <line x1="55" y1="75" x2="35" y2="95" stroke="#4A2C16" stroke-width="0.6" />

        <!-- Star-point Markers (Cannon & Soldier positions) -->
        @for (pt of starPoints; track $index) {
          <circle [attr.cx]="pt.x" [attr.cy]="pt.y" r="0.9" fill="#4A2C16" fill-opacity="0.6" />
        }

        <!-- River Labels -->
        <text
          x="24"
          y="51.6"
          text-anchor="middle"
          font-size="4.3"
          font-weight="800"
          fill="#3B210E"
          fill-opacity="0.82"
        >
          楚 河 · SỞ HÀ
        </text>
        <text
          x="66"
          y="51.6"
          text-anchor="middle"
          font-size="4.3"
          font-weight="800"
          fill="#3B210E"
          fill-opacity="0.82"
        >
          漢 界 · HÁN GIỚI
        </text>
      </svg>

      <!-- Interactive 9x10 Intersection Grid -->
      <div class="absolute inset-0 grid grid-cols-[repeat(9,minmax(0,1fr))] grid-rows-[repeat(10,minmax(0,1fr))]">
        @for (cell of cells(); track cell.key) {
          <button
            type="button"
            (click)="onCellTap(cell)"
            [attr.aria-label]="'Hàng ' + (cell.row + 1) + ' cột ' + (cell.col + 1)"
            class="relative flex min-h-0 min-w-0 items-center justify-center focus:outline-none"
            [class]="interactive() ? 'cursor-pointer' : 'cursor-default'"
          >
            <!-- Last Move Origin Marker -->
            @if (cell.isLastFrom && !cell.piece) {
              <span
                class="pointer-events-none h-[34%] w-[34%] rounded-full border-2 border-amber-400 bg-amber-400/50 shadow-[0_0_10px_rgba(245,158,11,0.6)]"
              ></span>
            }

            <!-- Legal Move Dot (Empty intersection) -->
            @if (cell.isLegalTarget && !cell.isLegalCapture) {
              <span
                class="pointer-events-none z-20 h-[32%] w-[32%] rounded-full bg-cyan-400/90 ring-2 ring-[#090D16] shadow-[0_0_10px_rgba(6,182,212,0.75)]"
              ></span>
            }

            <!-- Legal Capture Ring -->
            @if (cell.isLegalCapture) {
              <span
                class="pointer-events-none absolute inset-[2%] z-30 rounded-full border-[3px] border-amber-400 shadow-[0_0_14px_rgba(245,158,11,0.85)]"
              ></span>
            }

            <!-- 3D Raised Xiangqi Piece Token -->
            @if (cell.piece; as p) {
              <div
                class="relative flex h-full w-full items-center justify-center"
                [class.z-30]="cell.isAnimatingDest"
                [class.z-20]="!cell.isAnimatingDest"
                [class.animate-piece-slide]="cell.isAnimatingDest"
                [style.--move-dx]="cell.animDx"
                [style.--move-dy]="cell.animDy"
              >
                <div
                  class="flex h-[86%] w-[86%] flex-col items-center justify-center rounded-full border-[2px] sm:border-[2.5px] transition-transform duration-100"
                  [class]="pieceContainerClass(cell, p)"
                >
                  <div
                    class="flex h-[84%] w-[84%] flex-col items-center justify-center rounded-full border-[1.5px]"
                    [class]="p.side === 'red' ? 'border-[#DC2626]' : 'border-[#1E293B]'"
                  >
                    <span
                      class="text-[clamp(14px,4.4vw,24px)] font-extrabold leading-none"
                      [class]="p.side === 'red' ? 'text-[#DC2626]' : 'text-[#1E293B]'"
                    >
                      {{ cell.han }}
                    </span>
                    <span
                      class="hidden sm:block text-[7px] font-extrabold leading-none mt-0.5 uppercase tracking-tighter"
                      [class]="p.side === 'red' ? 'text-[#DC2626]/90' : 'text-[#1E293B]/85'"
                    >
                      {{ cell.vi }}
                    </span>
                  </div>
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
  private readonly activeAnim = signal<{ key: string; dx: string; dy: string } | null>(null);
  private prevFen: string | null = null;
  private animTimer: ReturnType<typeof setTimeout> | null = null;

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
    const anim = this.activeAnim();

    const list: XiangqiCellVM[] = [];
    for (const r of rows) {
      for (const c of cols) {
        const piece = st.board[r][c];
        const key = `${r}-${c}`;
        const legalMove = legalMap.get(key);
        const label = piece ? XIANGQI_LABELS[piece.side][piece.type] : { han: '', vi: '' };
        const isAnimDest = Boolean(anim && anim.key === key);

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
          isAnimatingDest: isAnimDest,
          animDx: isAnimDest && anim ? anim.dx : '0%',
          animDy: isAnimDest && anim ? anim.dy : '0%',
        });
      }
    }

    return list;
  });

  constructor() {
    effect(() => {
      const currentFen = this.fen();
      const last = this.lastMove();
      const isFlipped = this.flipped();
      this.selectedPos.set(null);

      if (this.prevFen !== null && this.prevFen !== currentFen && last) {
        const vFromRow = isFlipped ? 9 - last.from.row : last.from.row;
        const vFromCol = isFlipped ? 8 - last.from.col : last.from.col;
        const vToRow = isFlipped ? 9 - last.to.row : last.to.row;
        const vToCol = isFlipped ? 8 - last.to.col : last.to.col;

        const dx = `${(vFromCol - vToCol) * 100}%`;
        const dy = `${(vFromRow - vToRow) * 100}%`;

        if (this.animTimer) clearTimeout(this.animTimer);
        this.activeAnim.set({ key: `${last.to.row}-${last.to.col}`, dx, dy });
        this.animTimer = setTimeout(() => {
          this.activeAnim.set(null);
          this.animTimer = null;
        }, 260);
      }
      this.prevFen = currentFen;
    });
  }

  pieceContainerClass(cell: XiangqiCellVM, p: XiangqiPiece): string {
    const sideBorder = p.side === 'red' ? 'border-[#DC2626]' : 'border-[#1E293B]';
    const base3d = 'bg-gradient-to-b from-[#FFFDF7] to-[#F5EBD6] shadow-[0_3px_0_#785A3A,0_4px_9px_rgba(0,0,0,0.45)]';
    if (cell.isGeneralInCheck) {
      return `${sideBorder} animate-check-pulse bg-[#FEE2E2] shadow-[0_0_18px_rgba(239,68,68,0.85)] scale-105`;
    }
    if (cell.isSelected) {
      return `${sideBorder} ${base3d} ring-2 ring-cyan-400 shadow-[0_0_18px_rgba(6,182,212,0.75)] scale-110 -translate-y-0.5`;
    }
    if (cell.isLastTo) {
      return `${sideBorder} ${base3d} ring-2 ring-amber-400`;
    }
    return `${sideBorder} ${base3d}`;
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
