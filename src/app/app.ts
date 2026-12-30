import { Component, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { HeaderComponent } from './shared/components/header/header.component';
import { IdentityModalComponent } from './shared/components/identity-modal/identity-modal.component';
import { ToastContainerComponent } from './shared/components/toast-container/toast-container.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, HeaderComponent, IdentityModalComponent, ToastContainerComponent],
  template: `
    <div class="flex min-h-dvh flex-col overflow-x-clip">
      @if (!hideGlobalHeader()) {
        <app-header />
      }
      <div class="flex-1">
        <router-outlet />
      </div>
      <app-identity-modal />
      <app-toast-container />
    </div>
  `,
})
export class App {
  private readonly router = inject(Router);
  readonly hideGlobalHeader = signal<boolean>(this.isFullViewportRoom(this.router.url));

  constructor() {
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => {
        this.hideGlobalHeader.set(this.isFullViewportRoom(e.urlAfterRedirects));
      });
  }

  private isFullViewportRoom(url: string): boolean {
    const clean = url.split('?')[0].split('#')[0];
    return /^\/(monopoly|tien-len)\/.+/.test(clean) || /^\/war-chess(\/.*)?$/.test(clean);
  }
}
