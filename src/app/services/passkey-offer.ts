import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Auth } from './auth';
import { Toast } from './toast';
import { passkeyAvailable, passkeyError, passkeyOnDevice, rememberPasskey } from '../passkey';

const KEY = 'passkeyOfferDismissed';

// Bandeau de l'accueil : « Connecte-toi plus vite avec Face ID ». Une fois par appareil,
// jusqu'à ce qu'on accepte ou qu'on refuse (une passkey se crée aussi dans Mon compte).
@Injectable({
  providedIn: 'root',
})
export class PasskeyOfferService {
  private readonly auth = inject(Auth);
  private readonly toastSvc = inject(Toast);
  private readonly dismissed = signal(this.readDismissed());
  // Face ID, empreinte ou code de l'appareil, et passkeys activées dans Supabase
  private readonly ready = signal(false);
  readonly saving = signal(false);

  readonly show = computed(
    () => this.ready() && this.auth.isLoggedIn() && !passkeyOnDevice() && !this.dismissed(),
  );

  constructor() {
    let checked = false;
    effect(() => {
      if (checked || !this.auth.isLoggedIn() || passkeyOnDevice() || this.dismissed()) return;
      checked = true;
      untracked(() => this.check());
    });
  }

  private async check() {
    if (!passkeyAvailable()) return;
    try {
      const [device] = await Promise.all([
        PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(),
        this.auth.getPasskeys(), // Échoue si les passkeys ne sont pas activées dans Supabase
      ]);
      this.ready.set(device);
    } catch {}
  }

  async accept() {
    this.saving.set(true);
    try {
      await this.auth.addPasskey();
      rememberPasskey(true);
      this.toastSvc.show('C’est prêt : la prochaine fois, Face ID ou ton empreinte suffiront 🔑');
    } catch (err: any) {
      if (err?.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') rememberPasskey(true);
      const message = passkeyError(err);
      if (message) {
        console.error(err);
        this.toastSvc.show(message, 'error');
      }
    } finally {
      this.saving.set(false);
    }
  }

  dismiss() {
    this.dismissed.set(true);
    try {
      localStorage.setItem(KEY, '1');
    } catch {}
  }

  private readDismissed(): boolean {
    try {
      return localStorage.getItem(KEY) === '1';
    } catch {
      return false;
    }
  }
}
