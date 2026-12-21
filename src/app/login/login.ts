import {
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
  ChangeDetectionStrategy,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Auth } from '../services/auth';
import { Toast } from '../services/toast';
import { TURNSTILE_SITE_KEY, TurnstileComponent } from '../turnstile/turnstile';

// Connexion et inscription : Google, ou un code reçu par mail (pas de mot de passe)
@Component({
  selector: 'app-login',
  standalone: true,
  templateUrl: './login.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule, TurnstileComponent],
})
export class LoginComponent {
  private auth = inject(Auth);
  private router = inject(Router);
  private toastSvc = inject(Toast);

  isLoading = signal(false);
  codeStep = signal(false); // Saisie du code reçu
  email = '';
  code = '';

  // Captcha Cloudflare Turnstile (inactif si aucune clé n'est configurée)
  readonly captchaEnabled = !!TURNSTILE_SITE_KEY;
  captchaToken = signal<string | null>(null);
  private readonly captcha = viewChild(TurnstileComponent);
  readonly captchaMissing = computed(() => this.captchaEnabled && !this.captchaToken());

  private readonly codeInput = viewChild<ElementRef<HTMLInputElement>>('codeInput');

  async sendCode() {
    const email = this.email.trim();
    if (!email || this.captchaMissing()) return;

    this.isLoading.set(true);
    try {
      await this.auth.sendLoginCode(email, this.captchaToken());
      this.toastSvc.show('Code envoyé 📬');
      this.showCodeStep();
    } catch (err: any) {
      console.error(err);
      this.toastSvc.show(this.translateError(err?.message), 'error');
    } finally {
      this.isLoading.set(false);
      this.captcha()?.reset(); // Un jeton ne sert qu'une fois
    }
  }

  // Aussi utile si le téléphone a rechargé la page pendant qu'on lisait le mail
  showCodeStep() {
    this.code = '';
    this.codeStep.set(true);
    setTimeout(() => this.codeInput()?.nativeElement.focus());
  }

  async verifyCode() {
    const code = this.code.replace(/\D/g, ''); // Espaces ajoutés par un copier-coller
    if (code.length < 6) {
      this.toastSvc.show('Recopie le code en entier', 'error');
      return;
    }

    this.isLoading.set(true);
    try {
      await this.auth.verifyLoginCode(this.email.trim(), code);
      await this.goToSite();
    } catch (err: any) {
      console.error(err);
      this.toastSvc.show(this.translateError(err?.message), 'error');
    } finally {
      this.isLoading.set(false);
    }
  }

  async signInWithGoogle() {
    try {
      await this.auth.signInWithGoogle(); // Redirige vers Google
    } catch (err) {
      console.error(err);
      this.toastSvc.show('Connexion Google impossible', 'error');
    }
  }

  private async goToSite() {
    // Le guard redirige vers le choix du profil si le compte n'en a pas encore
    await this.router.navigate(['/']);
  }

  private translateError(message?: string): string {
    if (!message) return 'Une erreur est survenue';
    if (message.includes('Token has expired')) return 'Code incorrect ou expiré';
    if (message.includes('rate limit') || message.includes('security purposes'))
      return 'Trop de tentatives, réessaie dans quelques minutes';
    if (message.toLowerCase().includes('captcha'))
      return 'La vérification anti-robot a échoué, réessaie';
    return message;
  }
}
