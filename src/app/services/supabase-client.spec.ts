import { createClient } from '@supabase/supabase-js';
import { createSiteClient } from './supabase-client';

const URL_ = 'https://projet.supabase.co';
const SESSION_KEY = 'sb-projet-auth-token';

describe('createSiteClient', () => {
  let requests: { url: string; headers: Headers }[];

  beforeEach(() => {
    localStorage.clear();
    requests = [];
    vi.stubGlobal('fetch', async (url: string | URL, init: RequestInit) => {
      requests.push({ url: String(url), headers: new Headers(init.headers) });
      return Response.json([]);
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('range la session au même endroit que le client officiel (personne n’est déconnecté)', () => {
    const official = createClient(URL_, 'cle', { auth: { autoRefreshToken: false } });
    const site = createSiteClient(URL_, 'cle');
    const key = (client: unknown) => (client as { storageKey: string }).storageKey;
    expect(key(site.auth)).toBe(SESSION_KEY);
    expect(key(site.auth)).toBe(key(official.auth));
  });

  it('envoie la clé publique sans compte connecté', async () => {
    await createSiteClient(URL_, 'cle').from('gifts').select('id');
    expect(requests[0].url).toBe(`${URL_}/rest/v1/gifts?select=id`);
    expect(requests[0].headers.get('apikey')).toBe('cle');
    expect(requests[0].headers.get('authorization')).toBe('Bearer cle');
  });

  it('envoie le jeton du compte connecté, pour les données, les fonctions et les images', async () => {
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        access_token: 'jeton',
        refresh_token: 'r',
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id: 'u1' },
      }),
    );
    const site = createSiteClient(URL_, 'cle');
    await site.from('gifts').select('id');
    await site.rpc('is_admin');
    const bucket = (await site.storage()).from('avatars');
    await bucket.upload('public/a.png', new File(['x'], 'a.png'));

    expect(requests.map((r) => r.url)).toEqual([
      `${URL_}/rest/v1/gifts?select=id`,
      `${URL_}/rest/v1/rpc/is_admin`,
      `${URL_}/storage/v1/object/avatars/public/a.png`,
    ]);
    for (const { headers } of requests) {
      expect(headers.get('authorization')).toBe('Bearer jeton');
      expect(headers.get('apikey')).toBe('cle');
    }
    expect(bucket.getPublicUrl('public/a.png').data.publicUrl).toBe(
      `${URL_}/storage/v1/object/public/avatars/public/a.png`,
    );
  });
});
