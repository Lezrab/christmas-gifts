import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { unlockIcon, UnlockIcon } from '../passkey';

// Icône de la méthode de connexion de l'appareil. Dessins maison : les logos Face ID, Touch ID
// et Windows Hello sont des marques, qu'Apple et Microsoft réservent à leurs systèmes.
@Component({
  selector: 'app-unlock-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'unlock-icon', 'aria-hidden': 'true' },
  template: `
    <svg viewBox="0 0 24 24" width="1.25em" height="1.25em" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      @switch (kind()) {
        @case ('face') {
          <path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3" />
          <path d="M9 9v1.5M15 9v1.5M12 9v4h-1M9 16c1.7 1.3 4.3 1.3 6 0" />
        }
        @case ('fingerprint') {
          <path d="M4.5 13.5V12a7.5 7.5 0 0 1 13-5M19.3 9.8c.1.7.2 1.4.2 2.2v2" />
          <path d="M6.5 17.5c.9-1.6 1.5-3.4 1.5-5.5v-.5a4 4 0 0 1 8 0V14c0 1.7-.2 3.3-.6 4.8" />
          <path d="M12 10a2 2 0 0 0-2 2v2c0 2.5-.6 4.6-1.6 6.3M14 12v2c0 2.8-.6 5.3-1.6 7" />
        }
        @default {
          <rect x="5" y="11" width="14" height="10" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        }
      }
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      vertical-align: -0.25em;
    }
  `,
})
export class UnlockIconComponent {
  readonly kind = input<UnlockIcon>(unlockIcon());
}
