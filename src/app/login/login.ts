import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  OnDestroy,
  signal,
  untracked,
  viewChild,
  ChangeDetectionStrategy,
} from '@angular/core';
import { Router } from '@angular/router';
import { Auth } from '../services/auth';
import { Toast } from '../services/toast';
import { deviceHasPasskey, passkeyAvailable, passkeyError, rememberPasskey, UNLOCK } from '../passkey';
import { TURNSTILE_SITE_KEY, TurnstileComponent } from '../turnstile/turnstile';
import { UnlockIconComponent } from '../unlock-icon/unlock-icon';

// Connexion et inscription : Google, ou un code reçu par mail (pas de mot de passe).
// Une passkey, ajoutée depuis « Mon compte », permet ensuite d'aller plus vite.
// Champs sans FormsModule : cette page est dans le premier fichier chargé, qui l'embarquerait en entier.
@Component({
  selector: 'app-login',
  standalone: true,
  templateUrl: './login.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [TurnstileComponent, UnlockIconComponent],
  host: { '(window:popstate)': 'codeStep.set(false)' },
})
export class LoginComponent implements OnDestroy {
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

    const resending = this.codeStep();
    this.isLoading.set(true);
    try {
      await this.auth.sendLoginCode(email, this.captchaToken());
      this.toastSvc.show('Code envoyé 📬');
      // Revenu à l'adresse pendant un renvoi : on ne rouvre pas l'écran du code
      if (!resending || this.codeStep()) this.showCodeStep();
    } catch (err: any) {
      console.error(err);
      this.toastSvc.show(this.translateError(err?.message), 'error');
    } finally {
      this.isLoading.set(false);
      this.captcha()?.reset(); // Un jeton ne sert qu'une fois
    }
  }

  // Pas de captcha sur l'écran du code : on revient à l'adresse, et le code part dès que la
  // vérification anti-robot (invisible la plupart du temps) a donné son jeton
  private readonly resendPending = signal(false);

  resendCode() {
    this.resendPending.set(true);
    this.changeEmail();
  }

  // Aussi utile si le téléphone a rechargé la page pendant qu'on lisait le mail
  showCodeStep() {
    this.captchaToken.set(null); // Le captcha disparaît avec l'écran de l'adresse
    this.code = '';
    // Une étape pour le navigateur : « Précédent » ramène à l'adresse, pas au site visité avant
    if (!this.codeStep()) history.pushState(null, '');
    this.codeStep.set(true);
    setTimeout(() => this.codeInput()?.nativeElement.focus());
  }

  changeEmail() {
    history.back(); // Voir popstate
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

  // --- Passkey ---
  // Appareil connu : Face ID s'ouvre tout seul à l'arrivée, avec un bouton de secours.
  // Sinon, le navigateur propose la passkey quand on touche le champ Email.
  protected readonly unlock = UNLOCK;
  readonly passkeyKnown = signal(passkeyAvailable() && deviceHasPasskey());
  private passkeyAttempt: AbortController | null = null;

  constructor() {
    effect(() => {
      if (!this.resendPending() || this.codeStep() || this.captchaMissing()) return;
      untracked(() => {
        this.resendPending.set(false);
        void this.sendCode();
      });
    });

    let started = false;
    effect(() => {
      if (started || !passkeyAvailable() || this.captchaMissing()) return;
      started = true;
      untracked(() => {
        if (this.passkeyKnown() && !this.auth.justSignedOut) this.openPasskey();
        else this.offerPasskeyInField();
      });
    });
  }

  ngOnDestroy() {
    this.passkeyAttempt?.abort();
  }

  async openPasskey() {
    if (this.captchaMissing()) return;
    this.isLoading.set(true);
    await this.tryPasskey(false);
    this.isLoading.set(false);
  }

  private async offerPasskeyInField() {
    const supported = await PublicKeyCredential.isConditionalMediationAvailable?.().catch(() => false);
    if (supported && !this.captchaMissing() && !this.isLoading()) await this.tryPasskey(true);
  }

  private async tryPasskey(inField: boolean) {
    this.passkeyAttempt?.abort(); // Une seule demande à la fois
    const { signal } = (this.passkeyAttempt = new AbortController());
    const attempt = this.auth.signInWithPasskey({ captchaToken: this.captchaToken(), signal, inField });
    this.captcha()?.reset(); // Un jeton ne sert qu'une fois
    try {
      await attempt;
      rememberPasskey(true);
      await this.goToSite();
    } catch (err: any) {
      if (signal.aborted) return;
      if (err?.code === 'webauthn_credential_not_found') {
        rememberPasskey(false);
        this.passkeyKnown.set(false);
      }
      const message = passkeyError(err);
      if (!message) return;
      console.error(err);
      // Proposée dans le champ : une panne avant que la personne choisisse sa passkey reste muette
      if (!inField || err?.code?.startsWith('webauthn_')) this.toastSvc.show(message, 'error');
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
