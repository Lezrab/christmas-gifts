import { Component, computed, inject, OnInit, signal, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { UserIdentity } from '@supabase/supabase-js';
import { Auth, PASSWORD_MIN_LENGTH } from '../services/auth';
import { Supabase } from '../services/supabase';
import { Toast } from '../services/toast';
import { ThemeService } from '../services/theme';
import { Mode, MODE_LABELS, ModeService } from '../services/mode';
import { InstallService } from '../services/install';
import { THEME_LABELS, ThemeSetting } from '../theme';
import { BirthdayInputComponent } from '../birthday-input/birthday-input';
import { Member } from '../models/member/member';
import { avatarColor } from '../avatar-color';
import { PasswordToggleComponent } from '../password-toggle/password-toggle';

@Component({
  selector: 'app-account',
  standalone: true,
  templateUrl: './account.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule, BirthdayInputComponent, PasswordToggleComponent],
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

  readonly passwordMinLength = PASSWORD_MIN_LENGTH;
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

  protected installSvc = inject(InstallService);

  // Clair / sombre / système, sur cet appareil
  protected modeSvc = inject(ModeService);
  readonly modeOptions = Object.entries(MODE_LABELS) as [Mode, string][];

  // Thème du site (admin) : le même pour tout le monde
  private themeSvc = inject(ThemeService);
  readonly themeOptions = Object.entries(THEME_LABELS) as [ThemeSetting, string][];
  readonly siteTheme = this.themeSvc.setting;
  themeDraft: ThemeSetting | null = null; // Choix pas encore appliqué
  isSavingTheme = signal(false);

  async saveTheme() {
    if (!this.themeDraft) return;
    this.isSavingTheme.set(true);
    try {
      await this.themeSvc.save(this.themeDraft);
      this.themeDraft = null;
      this.toastSvc.show('Thème appliqué à tout le monde 🎨');
    } catch (err: any) {
      console.error(err);
      this.toastSvc.show(err?.message ?? "Erreur lors de l'enregistrement du thème", 'error');
    } finally {
      this.isSavingTheme.set(false);
    }
  }

  // Listes que l'on peut suivre par mail (null = pas encore chargées ou indisponibles)
  followableLists = signal<Member[] | null>(null);
  subscriptions = signal<string[]>([]);
  savingSubscription = signal<string | null>(null); // id du profil, ou 'all'
  protected readonly avatarColor = avatarColor;
  readonly followsAll = computed(() =>
    (this.followableLists() ?? []).every((m) => this.subscriptions().includes(m.id)),
  );

  async ngOnInit() {
    this.birthday = this.auth.myProfile()?.birthday ?? null;
    await Promise.all([this.loadIdentities(), this.loadSubscriptions()]);
  }

  // Les listes de ses groupes (toutes pour le super-admin), sauf la sienne
  async loadSubscriptions() {
    if (!this.auth.canEdit()) return;
    try {
      const [profiles, memberships, subscriptions] = await Promise.all([
        this.supabaseSvc.getProfiles(),
        this.supabaseSvc.getMemberships(),
        this.supabaseSvc.getMySubscriptions(),
      ]);
      const groupsOf = (id: string) =>
        memberships.filter((m) => m.profile_id === id).map((m) => m.group_id);
      this.subscriptions.set(subscriptions);
      this.followableLists.set(
        (profiles as Member[]).filter(
          (p) =>
            p.id !== this.auth.myProfile()?.id &&
            (subscriptions.includes(p.id) || this.auth.canActOn(p.id, groupsOf(p.id))),
        ),
      );
    } catch (err) {
      console.error(err); // Migration SQL pas encore passée : la section reste masquée
    }
  }

  // Toutes les listes affichées d'un coup (ou plus aucune si elles sont déjà toutes suivies)
  async toggleAllSubscriptions() {
    const ids = (this.followableLists() ?? []).map((m) => m.id);
    const subscribe = !this.followsAll();
    this.savingSubscription.set('all');
    try {
      await this.supabaseSvc.setSubscriptions(ids, subscribe);
      this.subscriptions.set(subscribe ? ids : []);
      this.toastSvc.show(
        subscribe ? 'Abonné à toutes les listes 🔔' : 'Désabonné de toutes les listes',
      );
    } catch (err) {
      console.error(err);
      this.toastSvc.show("Erreur lors de l'enregistrement des abonnements", 'error');
    } finally {
      this.savingSubscription.set(null);
    }
  }

  async toggleSubscription(member: Member, checkbox: HTMLInputElement) {
    const subscribe = checkbox.checked;
    this.savingSubscription.set(member.id);
    try {
      await this.supabaseSvc.setSubscriptions([member.id], subscribe);
      this.subscriptions.update((ids) =>
        subscribe ? [...ids, member.id] : ids.filter((id) => id !== member.id),
      );
      this.toastSvc.show(
        subscribe ? `Abonné à la liste de ${member.name} 🔔` : `Désabonné de la liste de ${member.name}`,
      );
    } catch (err) {
      console.error(err);
      checkbox.checked = !subscribe;
      this.toastSvc.show("Erreur lors de l'enregistrement de l'abonnement", 'error');
    } finally {
      this.savingSubscription.set(null);
    }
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
}
