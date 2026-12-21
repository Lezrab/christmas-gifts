import { Component, computed, model, signal, ChangeDetectionStrategy } from '@angular/core';

// Année fictive stockée en base : seule la date (jour + mois) compte.
// 2000 est bissextile, ce qui permet d'enregistrer un 29 février.
const STORED_YEAR = 2000;

// Saisie d'un anniversaire sans l'année : deux listes jour / mois.
// Valeur : 'AAAA-MM-JJ' (avec l'année fictive) ou null si incomplet.
@Component({
  selector: 'app-birthday-input',
  standalone: true,
  template: `
    <div class="birthday-input">
      <select
        [value]="day()"
        (change)="setDay($any($event.target).value)"
        aria-label="Jour de l'anniversaire"
      >
        <option value="">Jour</option>
        @for (d of days(); track d) {
          <option [value]="d" [selected]="d === day()">{{ d }}</option>
        }
      </select>
      <select
        [value]="month()"
        (change)="setMonth($any($event.target).value)"
        aria-label="Mois de l'anniversaire"
      >
        <option value="">Mois</option>
        @for (m of months; track m.value) {
          <option [value]="m.value" [selected]="m.value === month()">{{ m.label }}</option>
        }
      </select>
      @if (day() || month()) {
        <button
          type="button"
          class="birthday-clear"
          aria-label="Effacer l'anniversaire"
          (click)="clear()"
        >
          &times;
        </button>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: `
    .birthday-input {
      display: flex;
      gap: 8px;
      align-items: center;
    }

    select {
      flex: 1;
      padding: 10px;
      border: 1px solid var(--color-line);
      border-radius: 8px;
      background: var(--color-surface);
      font-family: var(--font-body);
      font-size: 16px;
      color: var(--color-ink);
    }

    .birthday-clear {
      border: none;
      background: none;
      font-size: 1.4rem;
      line-height: 1;
      color: var(--color-muted);
      cursor: pointer;
    }
  `,
})
export class BirthdayInputComponent {
  readonly value = model<string | null | undefined>(null);

  readonly months = [
    'janvier',
    'février',
    'mars',
    'avril',
    'mai',
    'juin',
    'juillet',
    'août',
    'septembre',
    'octobre',
    'novembre',
    'décembre',
  ].map((label, i) => ({ value: String(i + 1), label }));

  // Brouillon : on garde un jour ou un mois choisi seul, en attendant l'autre
  private readonly draft = signal<{ day: string; month: string } | null>(null);

  private readonly parsed = computed(() => {
    const match = /^\d{4}-(\d{2})-(\d{2})/.exec(this.value() ?? '');
    return match ? { month: String(Number(match[1])), day: String(Number(match[2])) } : null;
  });

  readonly day = computed(() => this.parsed()?.day ?? this.draft()?.day ?? '');
  readonly month = computed(() => this.parsed()?.month ?? this.draft()?.month ?? '');

  // Nombre de jours du mois choisi (31 tant qu'aucun mois n'est choisi)
  readonly days = computed(() => {
    const month = Number(this.month());
    const count = month ? new Date(STORED_YEAR, month, 0).getDate() : 31;
    return Array.from({ length: count }, (_, i) => String(i + 1));
  });

  setDay(day: string) {
    this.update(day, this.month());
  }

  setMonth(month: string) {
    let day = this.day();
    // 31 avril → 30 avril
    if (day && month && Number(day) > new Date(STORED_YEAR, Number(month), 0).getDate()) {
      day = String(new Date(STORED_YEAR, Number(month), 0).getDate());
    }
    this.update(day, month);
  }

  clear() {
    this.update('', '');
  }

  private update(day: string, month: string) {
    if (day && month) {
      this.draft.set(null);
      this.value.set(`${STORED_YEAR}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`);
    } else {
      this.draft.set({ day, month });
      this.value.set(null);
    }
  }
}
