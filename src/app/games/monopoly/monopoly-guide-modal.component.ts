import { Component, input, output, signal } from '@angular/core';
import {
  BUYABLE_TILES,
  CHANCE_CARDS,
  CHEST_CARDS,
  STREET_GROUP_COLORS,
} from './monopoly.data';
import { MonopolyTile, formatMonopolyMoney } from './monopoly.models';

@Component({
  selector: 'app-monopoly-guide-modal',
  standalone: true,
  template: `
    @if (open()) {
      <div
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-xs"
        (click)="onBackdrop($event)"
      >
        <div
          class="mono-card animate-pop-in flex w-[95vw] max-w-4xl max-h-[88dvh] flex-col overflow-hidden bg-[#FFFDF7]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mono-guide-title"
        >
          <!-- Modal Header -->
          <div class="flex items-center justify-between gap-2 border-b-2 border-slate-900 bg-amber-300 px-3.5 py-2.5 sm:px-4 sm:py-3">
            <div class="min-w-0">
              <h2 id="mono-guide-title" class="truncate text-base sm:text-xl font-black text-slate-900 leading-tight">
                Luật & Bảng giá Cờ Tỉ Phú
              </h2>
              <p class="truncate text-[11px] sm:text-xs font-bold text-slate-800 mt-0.5">
                40 ô Quy Nhơn • 2–4 người • 60 phút
              </p>
            </div>
            <button
              type="button"
              (click)="closed.emit()"
              class="mono-candy-btn mono-candy-btn-sm shrink-0 bg-white text-slate-900 text-xs"
            >
              Đóng
            </button>
          </div>

          <!-- 3 Clean Tabs -->
          <div class="grid grid-cols-3 gap-2 border-b-2 border-slate-900 bg-sky-100 p-2.5">
            <button
              type="button"
              (click)="activeTab.set('rules')"
              class="mono-candy-btn mono-candy-btn-sm text-xs sm:text-sm"
              [class]="activeTab() === 'rules' ? 'bg-amber-400 text-slate-900' : 'bg-white text-slate-700'"
            >
              Luật chơi nhanh
            </button>
            <button
              type="button"
              (click)="activeTab.set('prices')"
              class="mono-candy-btn mono-candy-btn-sm text-xs sm:text-sm"
              [class]="activeTab() === 'prices' ? 'bg-emerald-400 text-slate-900' : 'bg-white text-slate-700'"
            >
              Bảng giá 28 ô
            </button>
            <button
              type="button"
              (click)="activeTab.set('cards')"
              class="mono-candy-btn mono-candy-btn-sm text-xs sm:text-sm"
              [class]="activeTab() === 'cards' ? 'bg-pink-400 text-slate-900' : 'bg-white text-slate-700'"
            >
              32 Thẻ bài
            </button>
          </div>

          <!-- Scrollable Content -->
          <div class="flex-1 overflow-y-auto p-4 text-sm text-slate-800">
            <!-- TAB 1: RULES -->
            @if (activeTab() === 'rules') {
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div class="rounded-xl border-2 border-slate-900 bg-white p-3.5">
                  <h3 class="font-black text-slate-900 mb-1.5">1. Gieo xúc xắc (5 giây) & Số đôi / 1-6</h3>
                  <ul class="space-y-1 text-xs sm:text-sm font-semibold text-slate-700 list-disc pl-4">
                    <li>Khi tới lượt, bạn có tối đa <strong>5 giây</strong> để bấm nút <strong>ĐỔ XÚC XẮC</strong> liên tục.</li>
                    <li>Ngừng bấm quá <strong>0,5 giây</strong> (hoặc hết 5 giây), hệ thống khóa kết quả lần bấm cuối, lắc 1,5 giây và cho quân nhảy từng ô.</li>
                    <li>Ra <strong>số đôi</strong> hoặc <strong>1-6 / 6-1</strong> được gieo thêm lượt. Ra <strong>3 lần liên tiếp</strong> sẽ vào thẳng vùng <strong>Trong tù</strong> (ô 10), không nhận 200k.</li>
                  </ul>
                </div>

                <div class="rounded-xl border-2 border-slate-900 bg-white p-3.5">
                  <h3 class="font-black text-slate-900 mb-1.5">2. Luật Ở Tù & 3 cách Ra Tù</h3>
                  <ul class="space-y-1 text-xs sm:text-sm font-semibold text-slate-700 list-disc pl-4">
                    <li><strong>Gieo tìm đôi / 1-6 (tối đa 3 lượt):</strong> Ra đôi hoặc 1-6 / 6-1 được ra tù, đi ngay và hưởng lượt thêm. Trượt lần 3 bắt buộc đóng <strong>50k</strong>, ra vùng <strong>Thăm tù</strong> và kết thúc lượt.</li>
                    <li><strong>Dùng Thẻ Ra Tù Miễn Phí:</strong> Ra ngay vùng Thăm tù, không gieo xúc xắc, chuyển lượt ngay.</li>
                    <li><strong>Đóng 50k bảo lãnh:</strong> Trừ 50k, ra ngay vùng Thăm tù, không gieo xúc xắc, chuyển lượt ngay.</li>
                  </ul>
                </div>

                <div class="rounded-xl border-2 border-slate-900 bg-white p-3.5">
                  <h3 class="font-black text-slate-900 mb-1.5">3. Bãi đậu xe, Mua đất & Xây nhà</h3>
                  <ul class="space-y-1 text-xs sm:text-sm font-semibold text-slate-700 list-disc pl-4">
                    <li>Đi qua hoặc dừng tại <strong>Bắt đầu</strong> nhận <strong>+200k</strong>. Dừng tại <strong>Bãi đậu xe miễn phí</strong> (ô 20) bị <strong>mất 1 lượt kế tiếp</strong>.</li>
                    <li>Đất chưa có chủ có thể mua hoặc bỏ qua (bỏ qua giữ nguyên vô chủ, không đấu giá).</li>
                    <li>Đủ cả cụm màu: tiền thuê đất trống <strong>x2</strong>, được xây Nhà (1–4) và Khách sạn (5) đồng đều giữa các ô trong cụm.</li>
                    <li>Bán nhà thu lại <strong>50%</strong> giá xây. Thế chấp nhận <strong>50%</strong> giá mua (ngừng thu thuê); chuộc lại trả <strong>55%</strong> giá mua.</li>
                  </ul>
                </div>

                <div class="rounded-xl border-2 border-slate-900 bg-white p-3.5">
                  <h3 class="font-black text-slate-900 mb-1.5">4. Nợ, Đấu giá Phá sản & Giới hạn 60 phút</h3>
                  <ul class="space-y-1 text-xs sm:text-sm font-semibold text-slate-700 list-disc pl-4">
                    <li>Thiếu tiền mặt: có <strong>5 giây</strong> bán nhà/thế chấp. Hết 5 giây vẫn âm tiền sẽ tự động <strong>Phá sản</strong>.</li>
                    <li>Phá sản do nợ người chơi khác: chuyển toàn bộ đất và tiền còn lại cho chủ nợ.</li>
                    <li>Phá sản do Ngân hàng hoặc <strong>AFK 3 lượt</strong> (15s/pha): đất bị xóa nhà và đưa ra <strong>Đấu giá</strong> (khởi điểm 10k, đếm ngược 15s, mỗi lần trả giá reset về 5s).</li>
                    <li>Hết <strong>60 phút</strong>: tính <strong>Tổng tài sản = Tiền mặt + Giá đất gốc + Giá trị nhà/KS</strong> để chọn người thắng.</li>
                  </ul>
                </div>
              </div>
            }

            <!-- TAB 2: 28 BUYABLE PROPERTIES PRICE TABLE -->
            @if (activeTab() === 'prices') {
              <div class="overflow-x-auto rounded-xl border-2 border-slate-900 bg-white">
                <table class="w-full min-w-[680px] border-collapse text-left text-xs">
                  <thead>
                    <tr class="border-b-2 border-slate-900 bg-slate-100 font-black text-slate-900">
                      <th class="px-2.5 py-2">Ô</th>
                      <th class="px-2.5 py-2">Địa điểm Quy Nhơn</th>
                      <th class="px-2 py-2 text-right">Mua</th>
                      <th class="px-2 py-2 text-right">Trống</th>
                      <th class="px-2 py-2 text-right">1 nhà</th>
                      <th class="px-2 py-2 text-right">2 nhà</th>
                      <th class="px-2 py-2 text-right">3 nhà</th>
                      <th class="px-2 py-2 text-right">4 nhà</th>
                      <th class="px-2 py-2 text-right">KS</th>
                      <th class="px-2 py-2 text-right">Xây</th>
                      <th class="px-2 py-2 text-right">Thế chấp</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (tile of buyableTiles; track tile.id) {
                      <tr class="border-b border-slate-200 hover:bg-amber-50/70 font-bold">
                        <td class="px-2.5 py-1.5 font-mono text-slate-500">{{ tile.id }}</td>
                        <td class="px-2.5 py-1.5">
                          <div class="flex items-center gap-2">
                            <span
                              class="inline-block h-3.5 w-3.5 shrink-0 rounded-sm border border-slate-900"
                              [style.background-color]="tileBadgeColor(tile)"
                            ></span>
                            <span class="text-slate-900">{{ tile.name }}</span>
                          </div>
                        </td>
                        <td class="px-2 py-1.5 text-right font-mono">{{ money(tile.price ?? 0) }}</td>
                        @if (tile.type === 'street' && tile.rents) {
                          <td class="px-2 py-1.5 text-right font-mono">{{ money(tile.rents[0]) }}</td>
                          <td class="px-2 py-1.5 text-right font-mono">{{ money(tile.rents[1]) }}</td>
                          <td class="px-2 py-1.5 text-right font-mono">{{ money(tile.rents[2]) }}</td>
                          <td class="px-2 py-1.5 text-right font-mono">{{ money(tile.rents[3]) }}</td>
                          <td class="px-2 py-1.5 text-right font-mono">{{ money(tile.rents[4]) }}</td>
                          <td class="px-2 py-1.5 text-right font-mono text-rose-700">{{ money(tile.rents[5]) }}</td>
                          <td class="px-2 py-1.5 text-right font-mono">{{ money(tile.buildCost ?? 0) }}</td>
                        } @else if (tile.type === 'transport') {
                          <td colspan="7" class="px-2 py-1.5 text-center text-slate-600">
                            1 ô: 25k • 2 ô: 50k • 3 ô: 100k • 4 ô: 200k (Không xây nhà)
                          </td>
                        } @else {
                          <td colspan="7" class="px-2 py-1.5 text-center text-slate-600">
                            1 siêu thị: 4k x xúc xắc • 2 siêu thị: 10k x xúc xắc (Không xây nhà)
                          </td>
                        }
                        <td class="px-2 py-1.5 text-right font-mono text-slate-600">
                          {{ money(Math.round((tile.price ?? 0) * 0.5)) }}
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }

            <!-- TAB 3: 32 CHANCE & COMMUNITY CHEST CARDS -->
            @if (activeTab() === 'cards') {
              <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div class="rounded-xl border-2 border-slate-900 bg-white overflow-hidden">
                  <div class="border-b-2 border-slate-900 bg-orange-400 px-3.5 py-2 font-black text-slate-900">
                    16 Thẻ Cơ Hội (Ô 7, 22, 36)
                  </div>
                  <ol class="divide-y divide-slate-200 text-xs sm:text-sm font-semibold">
                    @for (card of chanceCards; track card.id) {
                      <li class="flex gap-2.5 px-3.5 py-2">
                        <span class="font-mono font-black text-orange-600 shrink-0">{{ card.index }}.</span>
                        <span>{{ card.text }}</span>
                      </li>
                    }
                  </ol>
                </div>

                <div class="rounded-xl border-2 border-slate-900 bg-white overflow-hidden">
                  <div class="border-b-2 border-slate-900 bg-sky-400 px-3.5 py-2 font-black text-slate-900">
                    16 Thẻ Khí Vận (Ô 2, 17, 33)
                  </div>
                  <ol class="divide-y divide-slate-200 text-xs sm:text-sm font-semibold">
                    @for (card of chestCards; track card.id) {
                      <li class="flex gap-2.5 px-3.5 py-2">
                        <span class="font-mono font-black text-sky-700 shrink-0">{{ card.index }}.</span>
                        <span>{{ card.text }}</span>
                      </li>
                    }
                  </ol>
                </div>
              </div>
            }
          </div>
        </div>
      </div>
    }
  `,
})
export class MonopolyGuideModalComponent {
  readonly open = input<boolean>(false);
  readonly closed = output<void>();

  readonly activeTab = signal<'rules' | 'prices' | 'cards'>('rules');
  readonly buyableTiles = BUYABLE_TILES;
  readonly chanceCards = CHANCE_CARDS;
  readonly chestCards = CHEST_CARDS;
  readonly Math = Math;

  money(val: number): string {
    return formatMonopolyMoney(val);
  }

  tileBadgeColor(tile: MonopolyTile): string {
    if (tile.colorGroup) return STREET_GROUP_COLORS[tile.colorGroup].bg;
    if (tile.type === 'transport') return '#334155';
    return '#0D9488';
  }

  onBackdrop(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closed.emit();
    }
  }
}
