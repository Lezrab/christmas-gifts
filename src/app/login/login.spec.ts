import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LoginComponent } from './login';
import { Auth } from '../services/auth';

describe('LoginComponent', () => {
  let component: LoginComponent;
  let authMock: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(async () => {
    authMock = {
      signInWithPassword: vi.fn().mockResolvedValue(undefined),
      signUp: vi.fn().mockResolvedValue(false),
      requestPasswordReset: vi.fn().mockResolvedValue(undefined),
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

  it('transmet le jeton du captcha à la connexion', async () => {
    component.email = 'a@b.fr';
    component.password = 'secret123';
    component.captchaToken.set('jeton-1');

    await component.submit();

    expect(authMock['signInWithPassword']).toHaveBeenCalledWith('a@b.fr', 'secret123', 'jeton-1');
  });

  it('refuse un mot de passe de moins de 8 caractères à l’inscription', async () => {
    component.setMode('signup');
    component.email = 'a@b.fr';
    component.password = 'court12';
    component.passwordConfirm = 'court12';

    await component.submit();

    expect(authMock['signUp']).not.toHaveBeenCalled();
  });

  it("transmet le jeton à l'inscription et au mot de passe oublié", async () => {
    component.setMode('signup');
    component.email = 'a@b.fr';
    component.password = 'secret123';
    component.passwordConfirm = 'secret123';
    component.captchaToken.set('jeton-2');
    await component.submit();
    expect(authMock['signUp']).toHaveBeenCalledWith('a@b.fr', 'secret123', 'jeton-2');

    component.setMode('forgot');
    component.captchaToken.set('jeton-3');
    await component.submit();
    expect(authMock['requestPasswordReset']).toHaveBeenCalledWith('a@b.fr', 'jeton-3');
  });
});
