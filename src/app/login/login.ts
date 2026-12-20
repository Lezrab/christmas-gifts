import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Auth } from '../services/auth';
import { Toast } from '../services/toast';

@Component({
  selector: 'app-login',
  standalone: true,
  templateUrl: './login.html',
  imports: [FormsModule],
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

  async sendResetLink() {
    const email = this.email.trim();
    if (!email) return;

    this.isLoading.set(true);
    try {
      await this.auth.requestPasswordReset(email);
      // Même message que le compte existe ou non : on ne révèle pas les emails inscrits
      this.resetSent.set(true);
    } catch (err: any) {
      console.error(err);
      this.toastSvc.show(this.translateError(err?.message), 'error');
    } finally {
      this.isLoading.set(false);
    }
  }

  async submit() {
    if (this.mode() === 'forgot') return this.sendResetLink();

    const email = this.email.trim();
    if (!email || !this.password) return;

    if (this.mode() === 'signup') {
      if (this.password.length < 6) {
        this.toastSvc.show('Le mot de passe doit faire au moins 6 caractères', 'error');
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
        await this.auth.signInWithPassword(email, this.password);
        await this.goToSite();
      } else {
        const active = await this.auth.signUp(email, this.password);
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

  continueAsGuest() {
    this.auth.setGuest(true);
    this.router.navigate(['/']);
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
    return message;
  }
}
