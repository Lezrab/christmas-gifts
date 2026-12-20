import { computed, inject, Injectable, signal } from '@angular/core';
import { Session, UserIdentity } from '@supabase/supabase-js';
import { Supabase } from './supabase';
import { Member } from '../models/member/member';

const GUEST_KEY = 'guestMode';

@Injectable({
  providedIn: 'root',
})
export class Auth {
  private supabaseSvc = inject(Supabase);
  private sb = this.supabaseSvc.client;

  readonly session = signal<Session | null>(null);
  readonly myProfile = signal<Member | null>(null);
  readonly isAdmin = signal(false);
  readonly isGuest = signal(this.readGuest());

  readonly isLoggedIn = computed(() => !!this.session());
  // Mode éditeur : connecté ET associé à un profil (ou admin)
  readonly canEdit = computed(() => this.isLoggedIn() && (!!this.myProfile() || this.isAdmin()));
  readonly displayName = computed(
    () => this.myProfile()?.name ?? this.session()?.user.email ?? '',
  );

  private readyPromise: Promise<void>;
  private loadedUserId: string | null = null;

  constructor() {
    this.readyPromise = this.init();

    this.sb.auth.onAuthStateChange((_event, session) => {
      // Supabase déconseille d'appeler ses méthodes directement dans ce callback
      setTimeout(() => {
        if ((session?.user.id ?? null) !== this.loadedUserId) {
          this.loadUserContext(session);
        } else {
          this.session.set(session);
        }
      });
    });
  }

  // Résolu une fois la session initiale (et le profil associé) chargés
  ready(): Promise<void> {
    return this.readyPromise;
  }

  private async init() {
    const { data } = await this.sb.auth.getSession();
    await this.loadUserContext(data.session);
  }

  async loadUserContext(session: Session | null) {
    this.session.set(session);
    this.loadedUserId = session?.user.id ?? null;

    if (!session) {
      this.myProfile.set(null);
      this.isAdmin.set(false);
      return;
    }

    this.setGuest(false);
    try {
      const [profile, admin] = await Promise.all([
        this.supabaseSvc.getProfileByUserId(session.user.id),
        this.supabaseSvc.isAdmin(),
      ]);
      this.myProfile.set(profile);
      this.isAdmin.set(admin);
    } catch (err) {
      console.error(err);
      this.myProfile.set(null);
      this.isAdmin.set(false);
    }
  }

  async refresh() {
    const { data } = await this.sb.auth.getSession();
    await this.loadUserContext(data.session);
  }

  async signInWithPassword(email: string, password: string) {
    const { data, error } = await this.sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    await this.loadUserContext(data.session);
  }

  // Renvoie true si le compte est actif tout de suite, false si un mail de confirmation a été envoyé
  async signUp(email: string, password: string): Promise<boolean> {
    const { data, error } = await this.sb.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) throw error;
    if (data.session) {
      await this.loadUserContext(data.session);
      return true;
    }
    return false;
  }

  async signInWithGoogle() {
    const { error } = await this.sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) throw error;
  }

  // --- Mot de passe oublié ---

  // Envoie le mail de réinitialisation (le lien ramène sur /reset-password)
  async requestPasswordReset(email: string) {
    const { error } = await this.sb.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) throw error;
  }

  // Lien du mail au format token_hash (template conseillé, fonctionne depuis n'importe quel appareil)
  async verifyRecoveryToken(tokenHash: string) {
    const { data, error } = await this.sb.auth.verifyOtp({
      type: 'recovery',
      token_hash: tokenHash,
    });
    if (error) throw error;
    await this.loadUserContext(data.session);
  }

  // Définit (ou change) le mot de passe du compte connecté
  async updatePassword(password: string) {
    const { error } = await this.sb.auth.updateUser({ password });
    if (error) throw error;
  }

  // --- Méthodes de connexion liées au compte (email, Google...) ---

  async getIdentities(): Promise<UserIdentity[]> {
    const { data, error } = await this.sb.auth.getUserIdentities();
    if (error) throw error;
    return data?.identities ?? [];
  }

  // Redirige vers Google puis revient sur /account avec le compte Google lié
  // (nécessite « Manual linking » activé dans Supabase > Authentication > Sign In / Providers)
  async linkGoogle() {
    const { error } = await this.sb.auth.linkIdentity({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/account` },
    });
    if (error) throw error;
  }

  async unlinkIdentity(identity: UserIdentity) {
    const { error } = await this.sb.auth.unlinkIdentity(identity);
    if (error) throw error;
    await this.sb.auth.refreshSession();
  }

  async signOut() {
    await this.sb.auth.signOut();
    this.setGuest(false);
    await this.loadUserContext(null);
  }

  setGuest(value: boolean) {
    this.isGuest.set(value);
    try {
      if (value) localStorage.setItem(GUEST_KEY, '1');
      else localStorage.removeItem(GUEST_KEY);
    } catch {}
  }

  private readGuest(): boolean {
    try {
      return localStorage.getItem(GUEST_KEY) === '1';
    } catch {
      return false;
    }
  }
}
