import { Component, computed, inject } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { Toast } from './services/toast';
import { Auth } from './services/auth';
import { ThemeService } from './services/theme';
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
  mothersday: { glyphs: ['🌸', '🌷', '🌹', '💐'], count: 16, direction: 'fall' },
  fathersday: { glyphs: ['⭐', '🏆', '⭐'], count: 10, direction: 'fall' },
  summer: { glyphs: ['🫧', '🫧', '🐚'], count: 12, direction: 'rise' },
  birthday: { glyphs: ['🎈', '🎈', '🎉', '🎊'], count: 18, direction: 'rise' },
};

// Fanion en haut de page
const BUNTING_THEMES: Theme[] = ['easter', 'fathersday', 'birthday', 'newyear'];

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly toastSvc = inject(Toast);
  protected readonly auth = inject(Auth);
  private readonly router = inject(Router);
  private readonly themeSvc = inject(ThemeService);
  protected readonly theme = this.themeSvc.theme;

  async signOut() {
    await this.auth.signOut();
    this.router.navigate(['/login']);
  }

  goToLogin() {
    this.auth.setGuest(false);
    this.router.navigate(['/login']);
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

  // Fanions des thèmes Pâques, fête des pères, anniversaire, Nouvel An
  protected readonly flags = Array.from({ length: 24 }, (_, i) => i);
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
