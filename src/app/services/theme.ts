import { computed, DOCUMENT, effect, inject, Injectable, signal } from '@angular/core';
import { environment } from '../../environments/environment';
import { resolveTheme, Theme, THEMES } from '../theme';

// Thème courant du site : celui de la date (ou forcé via SITE_THEME), éventuellement
// remplacé temporairement par une page (ex : thème Anniversaire sur une liste).
@Injectable({
  providedIn: 'root',
})
export class ThemeService {
  private readonly document = inject(DOCUMENT);

  readonly baseTheme = signal<Theme>(resolveTheme(environment.theme));
  private readonly override = signal<Theme | null>(null);
  readonly theme = computed(() => this.override() ?? this.baseTheme());

  constructor() {
    // La classe sur <body> active les surcharges de styles.css
    effect(() => {
      const body = this.document.body;
      for (const theme of THEMES) body.classList.remove(`theme-${theme}`);
      const current = this.theme();
      if (current !== 'classic') body.classList.add(`theme-${current}`);
    });
  }

  setOverride(theme: Theme | null) {
    this.override.set(theme);
  }
}
