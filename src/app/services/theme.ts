import { computed, DOCUMENT, effect, inject, Injectable, signal } from '@angular/core';
import { environment } from '../../environments/environment';
import { resolveTheme, Theme, THEME_LABELS, THEMES, ThemeSetting } from '../theme';
import { Supabase } from './supabase';

const CACHE_KEY = 'siteTheme';

// Thème courant du site : celui choisi par l'admin pour tout le monde, sinon celui de la date
// (ou forcé via SITE_THEME). Une page peut le remplacer temporairement (ex : thème Anniversaire
// sur une liste).
@Injectable({
  providedIn: 'root',
})
export class ThemeService {
  private readonly document = inject(DOCUMENT);

  private readonly supabaseSvc = inject(Supabase);

  // Dernier réglage connu, gardé dans le navigateur : évite de voir l'ancien thème un instant
  readonly setting = signal<ThemeSetting>(this.readCache() ?? environment.theme);
  private readonly baseTheme = computed(() => resolveTheme(this.setting()));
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

  // Lit le réglage du site (au démarrage)
  async load() {
    try {
      const theme = await this.supabaseSvc.getSiteTheme();
      this.apply(isThemeSetting(theme) ? theme : null);
    } catch (err) {
      console.error(err); // Migration SQL pas encore passée, ou hors ligne : on garde le thème actuel
    }
  }

  // Change le thème pour tout le monde (admin, vérifié côté base)
  async save(theme: ThemeSetting) {
    await this.supabaseSvc.setSiteTheme(theme);
    this.apply(theme);
  }

  // null : l'admin n'a rien choisi
  private apply(theme: ThemeSetting | null) {
    this.setting.set(theme ?? environment.theme);
    try {
      if (theme) localStorage.setItem(CACHE_KEY, theme);
      else localStorage.removeItem(CACHE_KEY);
    } catch {}
  }

  private readCache(): ThemeSetting | null {
    try {
      const theme = localStorage.getItem(CACHE_KEY);
      return isThemeSetting(theme) ? theme : null;
    } catch {
      return null;
    }
  }

  setOverride(theme: Theme | null) {
    this.override.set(theme);
  }
}

function isThemeSetting(value: string | null): value is ThemeSetting {
  return value !== null && Object.hasOwn(THEME_LABELS, value);
}
