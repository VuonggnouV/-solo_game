import { Component, inject } from '@angular/core';
import { ToastService, ToastVariant } from '../../../core/services/toast.service';

@Component({
  selector: 'app-toast-container',
  standalone: true,
  template: `
    <div
      class="pointer-events-none fixed top-16 left-1/2 z-[60] flex w-[92vw] max-w-sm -translate-x-1/2 flex-col gap-2 sm:left-auto sm:right-4 sm:translate-x-0"
      aria-live="polite"
    >
      @for (toast of toastService.toasts(); track toast.id) {
        <button
          type="button"
          (click)="toastService.dismiss(toast.id)"
          class="pointer-events-auto animate-pop-in flex w-full items-center justify-between gap-2 rounded-xl border bg-[#111827]/95 px-3.5 py-2.5 text-left text-xs sm:text-sm font-bold text-slate-100 shadow-[0_10px_28px_rgba(0,0,0,0.6)] backdrop-blur-md cursor-pointer"
          [class]="variantClass(toast.variant)"
        >
          <span>{{ toast.message }}</span>
          <span class="text-xs text-slate-400">✕</span>
        </button>
      }
    </div>
  `,
})
export class ToastContainerComponent {
  readonly toastService = inject(ToastService);

  variantClass(variant: ToastVariant): string {
    switch (variant) {
      case 'success':
        return 'border-emerald-500/60 border-l-4 border-l-emerald-400';
      case 'warning':
        return 'border-amber-500/60 border-l-4 border-l-amber-400';
      case 'danger':
        return 'border-red-500/60 border-l-4 border-l-red-500';
      default:
        return 'border-cyan-500/60 border-l-4 border-l-cyan-400';
    }
  }
}
