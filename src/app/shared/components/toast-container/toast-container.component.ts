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
          class="arena-panel pointer-events-auto animate-pop-in flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs sm:text-sm font-bold text-main cursor-pointer"
          [class]="variantClass(toast.variant)"
        >
          <span>{{ toast.message }}</span>
          <span class="text-xs text-muted">✕</span>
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
        return 'border-l-4 border-l-emerald-500';
      case 'warning':
        return 'border-l-4 border-l-amber-500';
      case 'danger':
        return 'border-l-4 border-l-red-500';
      default:
        return 'border-l-4 border-l-cyan-500';
    }
  }
}
