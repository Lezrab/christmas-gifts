import { computed, DOCUMENT, inject, Injectable, signal } from '@angular/core';

// Événement de Chrome / Edge / Samsung Internet, absent des types TypeScript
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const KEY = 'installDismissed';

// Installation du site comme une application (voir public/manifest.webmanifest).
// Android, ordinateur : le navigateur fournit une fenêtre, à ouvrir après un clic.
// iPhone, iPad : Apple ne le permet pas, on peut seulement expliquer comment faire.
@Injectable({
  providedIn: 'root',
})
export class InstallService {
  private readonly window = inject(DOCUMENT).defaultView!;
  private readonly event = signal<InstallPromptEvent | null>(null);
  private readonly installed = signal(
    this.matches('(display-mode: standalone)') ||
      (this.window.navigator as { standalone?: boolean }).standalone === true,
  );
  private readonly dismissed = signal(this.readDismissed());

  // Comment installer ici : par un bouton, à la main (iPhone), ou pas du tout
  readonly method = computed<'button' | 'ios' | null>(() => {
    if (this.installed()) return null;
    if (this.event()) return 'button';
    return this.isIos() ? 'ios' : null;
  });
  // Bandeau de l'accueil : sur téléphone et tablette, jusqu'à ce qu'on le refuse
  readonly showBanner = computed(
    () => !!this.method() && !this.dismissed() && this.matches('(pointer: coarse)'),
  );

  constructor() {
    this.window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault(); // On propose l'installation nous-mêmes
      this.event.set(e as InstallPromptEvent);
    });
    this.window.addEventListener('appinstalled', () => this.installed.set(true));
  }

  async install() {
    const event = this.event();
    if (!event) return;
    this.event.set(null); // Ne sert qu'une fois : le navigateur en renverra un si besoin
    await event.prompt();
    if ((await event.userChoice).outcome === 'dismissed') this.dismiss();
  }

  dismiss() {
    this.dismissed.set(true);
    try {
      localStorage.setItem(KEY, '1');
    } catch {}
  }

  private matches(query: string): boolean {
    return !!this.window.matchMedia?.(query).matches;
  }

  private isIos(): boolean {
    const { userAgent, maxTouchPoints } = this.window.navigator;
    // Un iPad se présente comme un Mac, mais avec un écran tactile
    return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  }

  private readDismissed(): boolean {
    try {
      return localStorage.getItem(KEY) === '1';
    } catch {
      return false;
    }
  }
}
