import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { HeaderComponent } from './shared/components/header/header.component';
import { IdentityModalComponent } from './shared/components/identity-modal/identity-modal.component';
import { ToastContainerComponent } from './shared/components/toast-container/toast-container.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, HeaderComponent, IdentityModalComponent, ToastContainerComponent],
  template: `
    <div class="flex min-h-dvh flex-col overflow-x-hidden">
      <app-header />
      <div class="flex-1">
        <router-outlet />
      </div>
      <app-identity-modal />
      <app-toast-container />
    </div>
  `,
})
export class App {}
