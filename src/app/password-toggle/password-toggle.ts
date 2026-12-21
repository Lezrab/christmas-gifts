import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';

// Œil à droite d'un champ mot de passe : affiche ou masque ce qui est tapé.
// À placer juste après le champ, dans un <div class="password-field"> (style global).
@Component({
  selector: 'app-password-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="password-toggle"
      aria-label="Afficher en clair"
      [title]="shown() ? 'Masquer' : 'Afficher en clair'"
      [attr.aria-pressed]="shown()"
      (click)="toggle()"
    >
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
        @if (!shown()) {
          <path d="M4 4l16 16" />
        }
      </svg>
    </button>
  `,
})
export class PasswordToggleComponent {
  readonly field = input.required<HTMLInputElement>();
  readonly shown = signal(false);

  toggle() {
    this.shown.update((shown) => !shown);
    this.field().type = this.shown() ? 'text' : 'password';
  }
}
