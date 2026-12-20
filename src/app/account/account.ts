import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { UserIdentity } from '@supabase/supabase-js';
import { Auth } from '../services/auth';
import { Supabase } from '../services/supabase';
import { Toast } from '../services/toast';
import { BirthdayInputComponent } from '../birthday-input/birthday-input';

@Component({
  selector: 'app-account',
  standalone: true,
  templateUrl: './account.html',
  imports: [FormsModule, BirthdayInputComponent],
})
export class AccountComponent implements OnInit {
  protected auth = inject(Auth);
  private supabaseSvc = inject(Supabase);
  private router = inject(Router);
  private toastSvc = inject(Toast);

  identities = signal<UserIdentity[]>([]);
  isLoading = signal(true);
  isSavingPassword = signal(false);
  isSavingBirthday = signal(false);

  password = '';
  passwordConfirm = '';
  birthday: string | null | undefined = null;

  readonly providerLabels: Partial<Record<string, string>> = {
    email: '✉️ Email et mot de passe',
    google: '🟢 Google',
  };

  get hasGoogle() {
    return this.identities().some((i) => i.provider === 'google');
  }

  get hasPassword() {
    return this.identities().some((i) => i.provider === 'email');
  }

  async ngOnInit() {
    this.birthday = this.auth.myProfile()?.birthday ?? null;
    await this.loadIdentities();
  }

  async loadIdentities() {
    this.isLoading.set(true);
    try {
      this.identities.set(await this.auth.getIdentities());
    } catch (err) {
      console.error(err);
      this.toastSvc.show('Impossible de charger les méthodes de connexion', 'error');
    } finally {
      this.isLoading.set(false);
    }
  }

  identityEmail(identity: UserIdentity): string {
    return (identity.identity_data?.['email'] as string) ?? '';
  }

  async linkGoogle() {
    try {
      await this.auth.linkGoogle(); // Redirige vers Google
    } catch (err: any) {
      console.error(err);
      const message: string = err?.message ?? '';
      this.toastSvc.show(
        message.includes('Manual linking is disabled')
          ? "La liaison manuelle n'est pas encore activée (à faire dans Supabase)"
          : 'Impossible de lier le compte Google',
        'error',
      );
    }
  }

  async unlink(identity: UserIdentity) {
    if (this.identities().length < 2) return;
    const label = this.providerLabels[identity.provider] ?? identity.provider;
    if (!confirm(`Retirer la connexion « ${label} » de ton compte ?`)) return;

    try {
      await this.auth.unlinkIdentity(identity);
      this.toastSvc.show('Méthode de connexion retirée');
      await this.loadIdentities();
    } catch (err) {
      console.error(err);
      this.toastSvc.show('Impossible de retirer cette méthode de connexion', 'error');
    }
  }

  async savePassword() {
    if (this.password.length < 6) {
      this.toastSvc.show('Le mot de passe doit faire au moins 6 caractères', 'error');
      return;
    }
    if (this.password !== this.passwordConfirm) {
      this.toastSvc.show('Les mots de passe ne correspondent pas', 'error');
      return;
    }

    this.isSavingPassword.set(true);
    try {
      await this.auth.updatePassword(this.password);
      this.password = '';
      this.passwordConfirm = '';
      this.toastSvc.show(this.hasPassword ? 'Mot de passe modifié' : 'Mot de passe défini');
      await this.loadIdentities(); // L'identité « email » apparaît après un premier mot de passe
    } catch (err: any) {
      console.error(err);
      const message: string = err?.message ?? '';
      this.toastSvc.show(
        message.includes('different from the old')
          ? "Choisis un mot de passe différent de l'ancien"
          : message.includes('reauthentication')
            ? 'Reconnecte-toi avant de changer ton mot de passe'
            : 'Impossible de modifier le mot de passe',
        'error',
      );
    } finally {
      this.isSavingPassword.set(false);
    }
  }

  async saveBirthday() {
    const profile = this.auth.myProfile();
    if (!profile) return;

    this.isSavingBirthday.set(true);
    const { error } = await this.supabaseSvc.updateProfile(profile.id, {
      birthday: this.birthday || null,
    });
    this.isSavingBirthday.set(false);

    if (error) {
      console.error(error);
      this.toastSvc.show("Erreur lors de l'enregistrement de l'anniversaire", 'error');
      return;
    }
    await this.auth.refresh();
    this.toastSvc.show('Anniversaire enregistré 🎂');
  }

  goBack() {
    this.router.navigate(['/']);
  }
}
