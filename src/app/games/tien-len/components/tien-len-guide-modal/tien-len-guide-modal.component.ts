import { Component, output } from '@angular/core';

@Component({
  selector: 'app-tien-len-guide-modal',
  standalone: true,
  template: `
    <div
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Luật chơi Tiến Lên Miền Nam"
      (click)="close.emit()"
    >
      <div
        class="arena-panel w-full max-w-2xl max-h-[85vh] overflow-y-auto p-5 sm:p-6"
        (click)="$event.stopPropagation()"
      >
        <div class="flex items-center justify-between gap-3 mb-4">
          <div>
            <h2 class="font-display text-xl sm:text-2xl font-extrabold text-main">
              Luật Tiến Lên Miền Nam
            </h2>
            <p class="text-xs sm:text-sm text-muted">
              Chế độ Nhất – Nhì – Ba – Bét • Chống soi bài trên Server
            </p>
          </div>
          <button
            type="button"
            (click)="close.emit()"
            class="arena-btn arena-btn-sm arena-btn-secondary min-h-[44px] min-w-[44px]"
            aria-label="Đóng hướng dẫn"
          >
            ✕
          </button>
        </div>

        <div class="space-y-4 text-sm text-sub leading-relaxed">
          <section class="arena-subpanel p-3.5">
            <h3 class="font-display font-bold text-main mb-1.5">1. Thứ tự mạnh yếu</h3>
            <p>
              Giá trị: <strong class="font-mono text-main">3 &lt; 4 &lt; ... &lt; K &lt; A &lt; 2</strong>.
              Chất: <strong class="font-mono text-main">♠ Bích &lt; ♣ Tép &lt; ♦ Rô &lt; ♥ Cơ</strong>.
            </p>
            <p class="mt-1 text-xs text-muted">
              Ván đầu tiên ai giữ <strong>3♠</strong> đi trước và bắt buộc đánh tổ hợp có chứa 3♠. Từ ván 2, người về Nhất ván trước đi trước tự do.
            </p>
          </section>

          <section class="arena-subpanel p-3.5">
            <h3 class="font-display font-bold text-main mb-1.5">2. Quy tắc chặt Heo & Hàng</h3>
            <ul class="list-disc pl-5 space-y-1">
              <li><strong>3 đôi thông</strong>: chặt 1 cây 2 bất kỳ, hoặc 3 đôi thông nhỏ hơn.</li>
              <li><strong>Tứ quý</strong>: chặt 1 cây 2, đôi 2, 3 đôi thông, hoặc tứ quý nhỏ hơn.</li>
              <li><strong>4 đôi thông</strong>: chặt 1 cây 2, đôi 2, 3 đôi thông, tứ quý, hoặc 4 đôi thông nhỏ hơn.</li>
              <li><strong>Chặt chồng</strong>: người bị chặt cuối cùng trong chuỗi chặt chịu toàn bộ điểm phạt cộng dồn.</li>
            </ul>
          </section>

          <section class="arena-subpanel p-3.5">
            <h3 class="font-display font-bold text-main mb-1.5">3. Tới trắng & Hưởng sái</h3>
            <ul class="list-disc pl-5 space-y-1">
              <li><strong>Tới trắng</strong> (nếu bật): Sảnh rồng (3→A), 6 đôi, 5 đôi thông, Tứ quý 2 (và ván 1: Tứ quý 3 hoặc 3 đôi thông có 3♠).</li>
              <li><strong>Hưởng sái</strong>: Khi người đánh cuối vừa hết bài và tất cả người còn lại bỏ lượt, quyền đi cái vòng mới chuyển sang người chưa về kế tiếp.</li>
            </ul>
          </section>

          <section class="arena-subpanel p-3.5">
            <h3 class="font-display font-bold text-main mb-1.5">4. Bảng điểm phiên chơi</h3>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div>• 4 người: Nhất <strong>+20</strong>, Nhì <strong>+10</strong>, Ba <strong>-10</strong>, Bét <strong>-20</strong></div>
              <div>• 2–3 người: Nhất <strong>+20</strong>, Nhì <strong>0</strong>, Bét <strong>-20</strong></div>
              <div>• Chặt/Thối Heo đen: <strong>±10</strong> • Heo đỏ: <strong>±20</strong></div>
              <div>• 3 đôi thông: <strong>±20</strong> • Tứ quý: <strong>±30</strong> • 4 đôi thông: <strong>±40</strong></div>
              <div>• Cóng (còn nguyên 13 lá): <strong>-20</strong></div>
              <div>• Tới trắng: <strong>+40</strong> từ mỗi người còn lại</div>
            </div>
          </section>

          <section class="arena-subpanel p-3.5">
            <h3 class="font-display font-bold text-main mb-1.5">5. Phím tắt (Desktop)</h3>
            <p class="text-xs text-muted">
              <kbd class="arena-chip px-1.5 py-0.5 font-mono">Enter</kbd> Đánh bài •
              <kbd class="arena-chip px-1.5 py-0.5 font-mono">Space</kbd> Bỏ lượt •
              <kbd class="arena-chip px-1.5 py-0.5 font-mono">H</kbd> Gợi ý •
              <kbd class="arena-chip px-1.5 py-0.5 font-mono">S</kbd> Xếp bài •
              <kbd class="arena-chip px-1.5 py-0.5 font-mono">Esc</kbd> Bỏ chọn
            </p>
          </section>
        </div>

        <div class="mt-5 flex justify-end">
          <button
            type="button"
            (click)="close.emit()"
            class="arena-btn arena-btn-primary min-h-[44px] px-6"
          >
            Đã hiểu
          </button>
        </div>
      </div>
    </div>
  `,
})
export class TienLenGuideModalComponent {
  readonly close = output<void>();
}
