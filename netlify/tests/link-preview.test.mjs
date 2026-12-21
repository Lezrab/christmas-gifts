// Tests de la fonction Netlify « link-preview », sans appel réel (npm run test:functions)
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import linkPreview from '../functions/link-preview.js';

let calls;
let account; // Réponses de Supabase pour le compte qui appelle
const realFetch = globalThis.fetch;

beforeEach(() => {
  calls = [];
  account = { my_profile_id: 'p1', is_admin: false };
  Object.assign(process.env, {
    SUPABASE_URL: 'https://base.test',
    SUPABASE_KEY: 'anon',
    LINK_PREVIEW_KEY: 'cle',
  });
  globalThis.fetch = async (url) => {
    calls.push(url);
    if (new URL(url).hostname === 'base.test') {
      return account ? Response.json(account[url.split('/').at(-1)]) : new Response('', { status: 401 });
    }
    return Response.json({ title: 'Casque', image: 'https://img.test/a.jpg', autre: 'x' });
  };
});
afterEach(() => (globalThis.fetch = realFetch));

const get = (q = 'https://boutique.test/casque', headers = { authorization: 'Bearer jeton' }) =>
  linkPreview(new Request(`https://site.test/f?q=${encodeURIComponent(q)}`, { headers }));
const previews = () => calls.filter((url) => new URL(url).hostname === 'api.linkpreview.net').length;

test('renvoie le titre et l’image à un compte associé à un profil', async () => {
  assert.deepEqual(await (await get()).json(), { title: 'Casque', image: 'https://img.test/a.jpg' });
});

test('accepte un admin sans profil', async () => {
  account = { my_profile_id: null, is_admin: true };
  assert.equal((await get()).status, 200);
});

test('refuse sans connexion, avec un jeton invalide ou sans profil validé', async () => {
  assert.equal((await get(undefined, {})).status, 401);
  assert.equal(calls.length, 0);
  account = { my_profile_id: null, is_admin: false };
  assert.equal((await get()).status, 401);
  account = null;
  assert.equal((await get()).status, 401);
  assert.equal(previews(), 0, 'le quota n’est pas utilisé');
});

test('refuse une adresse qui n’est pas un lien web', async () => {
  for (const q of ['javascript:alert(1)', 'file:///etc/passwd', 'rien']) {
    assert.equal((await get(q)).status, 400);
  }
  assert.equal(previews(), 0);
});
