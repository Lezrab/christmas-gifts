import { PASSKEY_DOMAIN, passkeyAvailable, passkeyError, unlockIcon, unlockMethod } from './passkey';

describe('passkey', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('proposée seulement sur le bon domaine et un appareil compatible', () => {
    expect(passkeyAvailable(PASSKEY_DOMAIN)).toBe(false); // jsdom ne connaît pas les passkeys
    vi.stubGlobal('PublicKeyCredential', class {});
    expect(passkeyAvailable(PASSKEY_DOMAIN)).toBe(true);
    expect(passkeyAvailable('cadeaux.christmaslist.fr')).toBe(false);
  });

  it('ne dit rien si la personne a fermé la fenêtre', () => {
    expect(passkeyError({ code: 'ERROR_PASSTHROUGH', cause: { name: 'NotAllowedError' } })).toBeNull();
    expect(passkeyError({ code: 'webauthn_challenge_expired' })).toBe('Trop de temps écoulé, réessaie');
    expect(passkeyError(new Error('autre'))).toMatch(/ ne marche pas pour le moment$/);
  });

  it('nomme la méthode de l’appareil plutôt que « passkey »', () => {
    const ua = {
      iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
      mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
      windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36',
      android: 'Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36',
      linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36',
    };
    expect(unlockMethod(ua.iphone, 5)).toBe('Face ID');
    expect(unlockMethod(ua.mac, 0)).toBe('Touch ID');
    expect(unlockMethod(ua.mac, 5)).toBe('Face ID ou Touch ID'); // iPad
    expect(unlockMethod(ua.windows, 0)).toBe('Windows Hello');
    expect(unlockMethod(ua.android, 5)).toBe('ton empreinte');
    expect(unlockMethod(ua.linux, 0)).toBe('le code de ton appareil');
  });

  it('une icône par méthode', () => {
    expect(['Face ID', 'Face ID ou Touch ID', 'Windows Hello'].map((m) => unlockIcon(m))).toEqual(['face', 'face', 'face']);
    expect(['Touch ID', 'ton empreinte'].map((m) => unlockIcon(m))).toEqual(['fingerprint', 'fingerprint']);
    expect(unlockIcon('le code de ton appareil')).toBe('lock');
  });
});
