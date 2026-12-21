import { computed, DOCUMENT, effect, inject, Injectable, signal } from '@angular/core';

export type Mode = 'light' | 'dark' | 'system';

export const MODE_LABELS: Record<Mode, string> = {
  light: '☀️ Clair',
  dark: '🌙 Sombre',
  system: '💻 Système',
};

const KEY = 'mode';

// Mode clair ou sombre, propre à chaque appareil. Il se combine avec le thème de saison.
// public/mode.js applique la même règle avant le premier affichage.
@Injectable({
  providedIn: 'root',
})
export class ModeService {
  private readonly document = inject(DOCUMENT);
  private readonly query = this.document.defaultView?.matchMedia?.('(prefers-color-scheme: dark)');
  private readonly systemDark = signal(!!this.query?.matches);

  readonly mode = signal<Mode>(this.read());
  readonly dark = computed(() =>
    this.mode() === 'system' ? this.systemDark() : this.mode() === 'dark',
  );

  constructor() {
    // L'appareil passe au sombre le soir : le site suit, sans recharger
    this.query?.addEventListener('change', (e) => this.systemDark.set(e.matches));
    effect(() => this.document.documentElement.classList.toggle('dark', this.dark()));
  }

  set(mode: Mode) {
    this.mode.set(mode);
    try {
      if (mode === 'system') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, mode);
    } catch {}
  }

  private read(): Mode {
    try {
      const mode = localStorage.getItem(KEY);
      return mode === 'light' || mode === 'dark' ? mode : 'system';
    } catch {
      return 'system';
    }
  }
}
