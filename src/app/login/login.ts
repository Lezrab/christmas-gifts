import {
  Component,
  computed,
  inject,
  signal,
  viewChild,
  ChangeDetectionStrategy,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Auth, PASSWORD_MIN_LENGTH } from '../services/auth';
import { Toast } from '../services/toast';
import { TURNSTILE_SITE_KEY, TurnstileComponent } from '../turnstile/turnstile';
import { PasswordToggleComponent } from '../password-toggle/password-toggle';

@Component({
  selector: 'app-login',
  standalone: true,
  templateUrl: './login.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule, PasswordToggleComponent, TurnstileComponent],
})
export class LoginComponent {
  private auth = inject(Auth);
  private router = inject(Router);
  private toastSvc = inject(Toast);

  mode = signal<'signin' | 'signup' | 'forgot'>('signin');
  isLoading = signal(false);
  confirmationSent = signal(false);
  resetSent = signal(false);
  email = '';
  password = '';
  passwordConfirm = '';

  setMode(mode: 'signin' | 'signup' | 'forgot') {
    this.mode.set(mode);
    this.confirmationSent.set(false);
    this.resetSent.set(false);
  }

  // Captcha Cloudflare Turnstile (inactif si aucune clé n'est configurée)
  readonly passwordMinLength = PASSWORD_MIN_LENGTH;
  readonly captchaEnabled = !!TURNSTILE_SITE_KEY;
  captchaToken = signal<string | null>(null);
  private readonly captcha = viewChild(TurnstileComponent);
  readonly captchaMissing = computed(() => this.captchaEnabled && !this.captchaToken());

  async sendResetLink() {
    const email = this.email.trim();
    if (!email || this.captchaMissing()) return;

    this.isLoading.set(true);
    try {
      await this.auth.requestPasswordReset(email, this.captchaToken());
      // Même message que le compte existe ou non : on ne révèle pas les emails inscrits
      this.resetSent.set(true);
    } catch (err: any) {
      console.error(err);
      this.toastSvc.show(this.translateError(err?.message), 'error');
    } finally {
      this.isLoading.set(false);
      this.captcha()?.reset(); // Un jeton ne sert qu'une fois
    }
  }

  async submit() {
    if (this.mode() === 'forgot') return this.sendResetLink();

    const email = this.email.trim();
    if (!email || !this.password) return;
    if (this.captchaMissing()) {
      this.toastSvc.show('Patiente un instant : vérification anti-robot en cours', 'error');
      return;
    }

    if (this.mode() === 'signup') {
      if (this.password.length < PASSWORD_MIN_LENGTH) {
        this.toastSvc.show(
          `Le mot de passe doit faire au moins ${PASSWORD_MIN_LENGTH} caractères`,
          'error',
        );
        return;
      }
      if (this.password !== this.passwordConfirm) {
        this.toastSvc.show('Les mots de passe ne correspondent pas', 'error');
        return;
      }
    }

    this.isLoading.set(true);
    try {
      if (this.mode() === 'signin') {
        await this.auth.signInWithPassword(email, this.password, this.captchaToken());
        await this.goToSite();
      } else {
        const active = await this.auth.signUp(email, this.password, this.captchaToken());
        if (active) {
          await this.goToSite();
        } else {
          this.confirmationSent.set(true);
        }
      }
    } catch (err: any) {
      console.error(err);
      this.toastSvc.show(this.translateError(err?.message), 'error');
    } finally {
      this.isLoading.set(false);
      this.captcha()?.reset(); // Un jeton ne sert qu'une fois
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
    if (message.includes('Invalid login credentials')) return 'Email ou mot de passe incorrect';
    if (message.includes('Email not confirmed'))
      return 'Confirme ton adresse email (regarde dans tes mails)';
    if (message.includes('User already registered')) return 'Un compte existe déjà avec cet email';
    if (message.includes('rate limit') || message.includes('security purposes'))
      return 'Trop de tentatives, réessaie dans quelques minutes';
    if (message.includes('Password should be at least'))
      return `Le mot de passe doit faire au moins ${PASSWORD_MIN_LENGTH} caractères`;
    if (message.toLowerCase().includes('captcha'))
      return 'La vérification anti-robot a échoué, réessaie';
    return message;
  }
}
