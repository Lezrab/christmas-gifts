import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LoginComponent } from './login';
import { Auth } from '../services/auth';
import { deviceHasPasskey, rememberPasskey } from '../passkey';

describe('LoginComponent', () => {
  let component: LoginComponent;
  let authMock: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(async () => {
    authMock = {
      sendLoginCode: vi.fn().mockResolvedValue(undefined),
      signInWithPasskey: vi.fn().mockResolvedValue(undefined),
      verifyLoginCode: vi.fn().mockResolvedValue(undefined),
    };

    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [provideRouter([]), { provide: Auth, useValue: authMock }],
    }).compileComponents();

    const fixture = TestBed.createComponent(LoginComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it("sans clé Turnstile (développement), le captcha n'est pas exigé", () => {
    expect(component.captchaEnabled).toBe(false);
    expect(component.captchaMissing()).toBe(false);
  });

  it('passkey : transmet le jeton ; fermer la fenêtre n’est pas une erreur', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    component.captchaToken.set('jeton-5');
    await component.openPasskey();
    expect(authMock['signInWithPasskey']).toHaveBeenCalledWith(
      expect.objectContaining({ captchaToken: 'jeton-5', inField: false }),
    );
    expect(deviceHasPasskey()).toBe(true);

    authMock['signInWithPasskey'].mockRejectedValue({ cause: { name: 'NotAllowedError' } });
    await component.openPasskey();
    expect(log).not.toHaveBeenCalled();
    expect(component.isLoading()).toBe(false);
  });

  it('passkey retirée du compte : l’appareil l’oublie', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    rememberPasskey(true);
    authMock['signInWithPasskey'].mockRejectedValue({ code: 'webauthn_credential_not_found' });
    await component.openPasskey();
    expect(deviceHasPasskey()).toBe(false);
    expect(component.passkeyKnown()).toBe(false);
  });

  it('envoie le code puis connecte, même avec des espaces', async () => {
    component.email = ' a@b.fr ';
    component.captchaToken.set('jeton-4');
    await component.sendCode();
    expect(authMock['sendLoginCode']).toHaveBeenCalledWith('a@b.fr', 'jeton-4');
    expect(component.codeStep()).toBe(true);

    component.code = '123 456 ';
    await component.verifyCode();
    expect(authMock['verifyLoginCode']).toHaveBeenCalledWith('a@b.fr', '123456');
  });

  it('« Renvoyer un code » repasse par l’adresse et envoie dès que le captcha est prêt', async () => {
    vi.spyOn(history, 'back').mockImplementation(() => component.codeStep.set(false));
    component.email = 'a@b.fr';
    component.showCodeStep();
    expect(component.captchaToken()).toBeNull(); // Pas de captcha sur l'écran du code

    component.resendCode();
    expect(component.codeStep()).toBe(false);
    component.captchaToken.set('jeton-5'); // Le captcha de l'écran de l'adresse répond
    TestBed.tick();
    await vi.waitFor(() => expect(authMock['sendLoginCode']).toHaveBeenCalledWith('a@b.fr', 'jeton-5'));
    await vi.waitFor(() => expect(component.codeStep()).toBe(true));
  });

  it('un code incomplet n’est pas envoyé, un code faux laisse réessayer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    component.email = 'a@b.fr';
    component.showCodeStep();
    component.code = '123';
    await component.verifyCode();
    expect(authMock['verifyLoginCode']).not.toHaveBeenCalled();

    authMock['verifyLoginCode'].mockRejectedValue(new Error('Token has expired or is invalid'));
    component.code = '000000';
    await component.verifyCode();
    expect(component.codeStep()).toBe(true);
    expect(component.isLoading()).toBe(false);
  });

  it('reste sur l’adresse si l’envoi échoue', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    authMock['sendLoginCode'].mockRejectedValue(new Error('email rate limit exceeded'));
    component.email = 'a@b.fr';
    await component.sendCode();
    expect(component.codeStep()).toBe(false);
  });
});
