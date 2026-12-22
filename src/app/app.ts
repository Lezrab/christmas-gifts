import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { Toast } from './services/toast';
import { ConfirmService } from './services/confirm';
import { Auth } from './services/auth';
import { ThemeService } from './services/theme';
import { ModeService } from './services/mode';
import { InstallService } from './services/install';
import { PasskeyOfferService } from './services/passkey-offer';
import { UNLOCK } from './passkey';
import { UnlockIconComponent } from './unlock-icon/unlock-icon';
import { avatarColor } from './avatar-color';
import { Theme } from './theme';

interface Particle {
  glyph: string; // emoji, ou '' pour un confetti dessiné en CSS
  left: number;
  size: number;
  duration: number;
  delay: number;
  opacity: number;
  hue: number; // couleur des confettis
}

// Éléments qui tombent (ou montent) pour chaque thème saisonnier
const PARTICLES: Partial<
  Record<Theme, { glyphs: string[]; count: number; direction: 'fall' | 'rise' }>
> = {
  newyear: { glyphs: ['', '', '', '✨'], count: 36, direction: 'fall' },
  valentine: { glyphs: ['❤️', '💕', '💗'], count: 16, direction: 'rise' },
  easter: { glyphs: ['🌸', '🥚', '🌷', '🐣'], count: 14, direction: 'fall' },
  spring: { glyphs: ['🌸', '🌸', '🦋', '🌸', '🍃'], count: 20, direction: 'fall' },
  summer: { glyphs: ['🫧', '🫧', '🐚'], count: 12, direction: 'rise' },
  birthday: { glyphs: ['🎈', '🎈', '🎉', '🎊'], count: 18, direction: 'rise' },
};

// Fanion en haut de page
const BUNTING_THEMES: Theme[] = ['easter', 'birthday', 'newyear'];

// Paysage en bas de l'écran, derrière le contenu (images dans public/themes)
const SCENE_THEMES: Theme[] = ['christmas', 'spring', 'summer'];

@Component({
  selector: 'app-root',
  imports: [NgTemplateOutlet, RouterOutlet, RouterLink, UnlockIconComponent],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './app.css',
})
export class App {
  // Rouvert à chaque message : il repasse au-dessus d'une fenêtre ouverte entre-temps
  private toasts = viewChild.required<ElementRef<HTMLElement>>('toasts');
  private showToastsOnTop = afterRenderEffect(() => {
    const count = this.toastSvc.messages().length;
    const el = this.toasts().nativeElement;
    if (!el.showPopover) return; // Navigateur ancien
    if (el.matches(':popover-open')) el.hidePopover();
    if (count) el.showPopover();
  });

  // Fenêtre de confirmation du site : ouverte tant qu'une question attend sa réponse
  protected readonly confirmSvc = inject(ConfirmService);
  private confirmDialog = viewChild.required<ElementRef<HTMLDialogElement>>('confirmDialog');
  private showConfirm = afterRenderEffect(() => {
    const dialog = this.confirmDialog().nativeElement;
    if (this.confirmSvc.request()) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  });

  protected readonly toastSvc = inject(Toast);
  protected readonly auth = inject(Auth);
  private readonly router = inject(Router);
  private readonly themeSvc = inject(ThemeService);
  protected readonly theme = this.themeSvc.theme;
  protected readonly dark = inject(ModeService).dark;
  protected readonly installSvc = inject(InstallService);
  protected readonly passkeyOffer = inject(PasskeyOfferService);
  protected readonly unlock = UNLOCK;
  protected readonly avatarColor = avatarColor;

  private readonly document = inject(DOCUMENT);

  constructor() {
    this.confirmSvc.hostReady = true;
    this.themeSvc.load();
    this.document.addEventListener('wheel', this.keepNumber, { passive: true });
    inject(DestroyRef).onDestroy(() => this.document.removeEventListener('wheel', this.keepNumber));
  }

  // Chrome change un champ numérique quand on fait défiler la page avec le curseur dedans
  // (18,90 devenait 18,85) : on en sort, la page défile et la valeur saisie reste
  private readonly keepNumber = () => {
    const field = this.document.activeElement;
    if (field instanceof HTMLInputElement && field.type === 'number') field.blur();
  };

  // Barre du navigateur (ou de l'application installée) de la même couleur que la page
  private readonly tintBrowserBar = afterRenderEffect(() => {
    this.theme();
    this.dark();
    const color = getComputedStyle(this.document.body).backgroundColor;
    this.document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  });

  // Page actuelle : le bouton maison est masqué sur l'accueil
  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  protected readonly isHome = computed(() => this.currentUrl().split(/[?#]/)[0] === '/');

  // Menu du compte : se ferme dès qu'on choisit une entrée (Échap et un clic à côté le ferment aussi)
  protected readonly menuOpen = signal(false);
  private readonly userMenu = viewChild<ElementRef<HTMLElement>>('userMenu');
  protected closeMenu(event: Event) {
    if ((event.target as HTMLElement).closest('.menu-item:not(.static)')) {
      this.userMenu()?.nativeElement.hidePopover?.();
    }
  }

  async signOut() {
    await this.auth.signOut();
    this.router.navigate(['/login']);
  }

  // Vue admin ↔ vue membre. On recharge la page pour que chaque écran relise ses données
  // avec les droits correspondants (statuts des cadeaux, demandes en attente, historique...).
  toggleMemberView() {
    this.auth.setViewAsMember(!this.auth.viewAsMember());
    window.location.reload();
  }

  // Fin de « Voir comme » : retour à l'accueil en vue admin (page rechargée, comme ci-dessus)
  stopPreview() {
    this.auth.setPreviewId(null);
    window.location.assign('/');
  }

  // Flocons générés une seule fois : position, taille et vitesse aléatoires
  protected readonly snowflakes = Array.from({ length: 40 }, () => ({
    left: Math.random() * 100,
    size: 4 + Math.random() * 6,
    duration: 8 + Math.random() * 10,
    delay: -Math.random() * 18,
    opacity: 0.4 + Math.random() * 0.5,
  }));

  // Ampoules de la guirlande en haut de page
  protected readonly bulbs = Array.from({ length: 30 }, (_, i) => i);

  // Fanions des thèmes Pâques, anniversaire, Nouvel An
  protected readonly flags = Array.from({ length: 24 }, (_, i) => i);
  protected readonly hasScene = computed(() => SCENE_THEMES.includes(this.theme()));
  protected readonly hasBunting = computed(() => BUNTING_THEMES.includes(this.theme()));

  // Araignées suspendues en haut de page (position et longueur du fil)
  protected readonly spiders = [
    { left: 8, thread: 70, delay: 0 },
    { left: 31, thread: 40, delay: -1.2 },
    { left: 68, thread: 90, delay: -2.1 },
    { left: 91, thread: 55, delay: -0.6 },
  ];

  // Chauves-souris qui traversent l'écran
  protected readonly bats = Array.from({ length: 6 }, (_, i) => ({
    top: 8 + Math.random() * 60,
    size: 18 + Math.random() * 14,
    duration: 14 + Math.random() * 10,
    delay: -i * 4 - Math.random() * 4,
  }));

  // Particules des autres thèmes (recalculées seulement quand le thème change)
  protected readonly particleDirection = computed(
    () => PARTICLES[this.theme()]?.direction ?? 'fall',
  );
  protected readonly particles = computed<Particle[]>(() => {
    const config = PARTICLES[this.theme()];
    if (!config) return [];
    return Array.from({ length: config.count }, (_, i) => {
      const glyph = config.glyphs[i % config.glyphs.length];
      return {
        glyph,
        left: Math.random() * 100,
        size: glyph ? 14 + Math.random() * 12 : 6 + Math.random() * 5,
        duration: 10 + Math.random() * 12,
        delay: -Math.random() * 22,
        opacity: 0.5 + Math.random() * 0.4,
        hue: Math.floor(Math.random() * 360),
      };
    });
  });
}
