import {
  AfterViewInit,
  Component,
  ElementRef,
  input,
  model,
  NgZone,
  OnDestroy,
  inject,
  viewChild,
  ChangeDetectionStrategy,
} from '@angular/core';
import { environment } from '../../environments/environment';

// API globale injectée par le script Cloudflare
interface TurnstileApi {
  render(element: HTMLElement, options: Record<string, unknown>): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

// Clé publique du site (vide = captcha désactivé, ex : en développement).
// Lecture souple : un environment.development.ts local peut ne pas avoir la propriété.
export const TURNSTILE_SITE_KEY =
  (environment as { turnstileSiteKey?: string }).turnstileSiteKey ?? '';

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let scriptPromise: Promise<TurnstileApi> | null = null;

// Charge le script Cloudflare une seule fois pour toute l'application
function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile indisponible'));
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error('Impossible de charger le captcha'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

// Captcha Cloudflare Turnstile : la plupart du temps invisible pour l'utilisateur
// (une simple case à cocher au pire). Le jeton obtenu est exposé via [(token)].
@Component({
  selector: 'app-turnstile',
  standalone: true,
  template: `<div #container class="turnstile"></div>`,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: `
    .turnstile {
      display: flex;
      justify-content: center;
      height: 65px; /* Taille du captcha : rien ne bouge quand il arrive */
      line-height: 0;
    }
  `,
})
export class TurnstileComponent implements AfterViewInit, OnDestroy {
  readonly siteKey = input(TURNSTILE_SITE_KEY);
  // Jeton à transmettre à Supabase (null tant que le captcha n'est pas validé)
  readonly token = model<string | null>(null);

  private readonly container = viewChild.required<ElementRef<HTMLElement>>('container');
  private readonly zone = inject(NgZone);
  private api: TurnstileApi | null = null;
  private widgetId: string | null = null;

  async ngAfterViewInit() {
    if (!this.siteKey()) return;
    try {
      this.api = await loadTurnstile();
      this.widgetId = this.api.render(this.container().nativeElement, {
        sitekey: this.siteKey(),
        language: 'fr',
        theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
        callback: (t: string) => this.zone.run(() => this.token.set(t)),
        'expired-callback': () => this.zone.run(() => this.token.set(null)),
        'error-callback': () => this.zone.run(() => this.token.set(null)),
      });
    } catch (err) {
      console.error(err);
    }
  }

  // Un jeton ne sert qu'une fois : à appeler après chaque tentative
  reset() {
    this.token.set(null);
    if (this.api && this.widgetId) this.api.reset(this.widgetId);
  }

  ngOnDestroy() {
    if (this.api && this.widgetId) this.api.remove(this.widgetId);
  }
}
