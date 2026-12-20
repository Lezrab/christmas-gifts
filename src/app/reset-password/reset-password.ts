import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Auth } from '../services/auth';
import { Toast } from '../services/toast';

// Arrivée depuis le lien du mail « Mot de passe oublié ».
// Deux formats de lien sont gérés :
//  - ?token_hash=...&type=recovery (template de mail conseillé, marche depuis n'importe quel appareil)
//  - ?code=... (lien par défaut de Supabase, échangé automatiquement par supabase-js
//    mais seulement dans le navigateur qui a demandé la réinitialisation)
@Component({
  selector: 'app-reset-password',
  standalone: true,
  templateUrl: './reset-password.html',
  imports: [FormsModule],
})
export class ResetPasswordComponent implements OnInit {
  private auth = inject(Auth);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toastSvc = inject(Toast);

  status = signal<'checking' | 'ready' | 'invalid'>('checking');
  isSaving = signal(false);
  password = '';
  passwordConfirm = '';

  async ngOnInit() {
    const params = this.route.snapshot.queryParamMap;
    const tokenHash = params.get('token_hash');

    try {
      if (tokenHash && params.get('type') === 'recovery') {
        await this.auth.verifyRecoveryToken(tokenHash);
      } else {
        await this.auth.ready();
      }
    } catch (err) {
      console.error(err);
    }

    this.status.set(this.auth.isLoggedIn() ? 'ready' : 'invalid');
  }

  async save() {
    if (this.password.length < 6) {
      this.toastSvc.show('Le mot de passe doit faire au moins 6 caractères', 'error');
      return;
    }
    if (this.password !== this.passwordConfirm) {
      this.toastSvc.show('Les mots de passe ne correspondent pas', 'error');
      return;
    }

    this.isSaving.set(true);
    try {
      await this.auth.updatePassword(this.password);
      this.toastSvc.show('Mot de passe modifié 🎉');
      await this.router.navigate(['/']);
    } catch (err: any) {
      console.error(err);
      const message: string = err?.message ?? '';
      this.toastSvc.show(
        message.includes('different from the old')
          ? "Choisis un mot de passe différent de l'ancien"
          : 'Impossible de modifier le mot de passe',
        'error',
      );
    } finally {
      this.isSaving.set(false);
    }
  }

  goToLogin() {
    this.router.navigate(['/login']);
  }
}
