import { AuthClient } from '@supabase/auth-js';
import { PostgrestClient } from '@supabase/postgrest-js';
import type { StorageClient } from '@supabase/storage-js';
import type { SupabaseClient } from '@supabase/supabase-js';

// Seulement ce que le site utilise de Supabase. Le client complet (createClient) embarque aussi
// le temps réel et les Edge Functions : environ 75 Ko de JavaScript inutiles à chaque visite.
export type SiteClient = Pick<SupabaseClient, 'auth' | 'from' | 'rpc'> & {
  // Chargé au premier envoi d'image
  storage: () => Promise<StorageClient>;
};

export function createSiteClient(url: string, key: string): SiteClient {
  const base = new URL(url.endsWith('/') ? url : `${url}/`);
  const auth = new AuthClient({
    url: new URL('auth/v1', base).href,
    headers: { Authorization: `Bearer ${key}`, apikey: key },
    // Même nom que createClient : le changer déconnecterait tout le monde
    storageKey: `sb-${base.hostname.split('.')[0]}-auth-token`,
    flowType: 'pkce',
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
  });

  // Chaque requête part avec le jeton du compte connecté, sinon avec la clé publique
  const fetchWithAuth: typeof fetch = async (input, init) => {
    const { data } = await auth.getSession();
    const headers = new Headers(init?.headers);
    headers.set('apikey', key);
    if (!headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${data.session?.access_token ?? key}`);
    }
    return fetch(input, { ...init, headers });
  };

  const rest = new PostgrestClient(new URL('rest/v1', base).href, { fetch: fetchWithAuth });
  let storage: Promise<StorageClient> | null = null;

  return {
    auth,
    from: rest.from.bind(rest),
    rpc: rest.rpc.bind(rest),
    storage: () =>
      (storage ??= import('@supabase/storage-js').then(
        (m) => new m.StorageClient(new URL('storage/v1', base).href, {}, fetchWithAuth),
        (err) => {
          storage = null; // Coupure réseau : on pourra réessayer
          throw err;
        },
      )),
  } as unknown as SiteClient;
}
