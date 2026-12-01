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
          class="pointer-events-auto animate-pop-in flex w-full items-center justify-between gap-2 rounded-lg border-2 border-ink px-3.5 py-2.5 text-left text-xs sm:text-sm font-extrabold text-ink shadow-[4px_4px_0px_#111] cursor-pointer"
          [class]="variantClass(toast.variant)"
        >
          <span>{{ toast.message }}</span>
          <span class="text-xs opacity-70">✕</span>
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
        return 'bg-neo-lime';
      case 'warning':
        return 'bg-neo-yellow';
      case 'danger':
        return 'bg-neo-coral';
      default:
        return 'bg-neo-sky';
    }
  }
}
