import { PASSKEY_DOMAIN, passkeyAvailable, passkeyError } from './passkey';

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
    expect(passkeyError(new Error('autre'))).toBe('La passkey ne marche pas pour le moment');
  });
});
