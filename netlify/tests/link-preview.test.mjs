// Tests de la fonction Netlify « link-preview », sans appel réel (npm run test:functions)
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import linkPreview from '../functions/link-preview.js';

let calls;
let access; // Réponse de Supabase (use_link_preview) pour le compte qui appelle, null = jeton refusé
let preview; // Réponse de LinkPreview, null = en panne
let page; // Page produit (HTML), null = la boutique refuse
const realFetch = globalThis.fetch;

// Adresse publique écrite en chiffres : pas de recherche DNS pendant les tests
const SHOP = 'https://203.0.113.7/casque';
const PAGE = `<html><head>
  <title>Casque – Boutique</title>
  <link rel="icon" href="/favicon-32.png" sizes="32x32">
  <script type="application/ld+json">{"@type":"Product","offers":{"price":"59.90","priceCurrency":"EUR"}}</script>
</head></html>`;

beforeEach(() => {
  calls = [];
  access = 'ok';
  preview = { title: 'Casque', image: 'https://img.test/a.jpg', autre: 'x' };
  page = PAGE;
  Object.assign(process.env, {
    SUPABASE_URL: 'https://base.test',
    SUPABASE_KEY: 'anon',
    LINK_PREVIEW_KEY: 'cle',
  });
  globalThis.fetch = async (url) => {
    url = String(url);
    calls.push(url);
    const { hostname, pathname } = new URL(url);
    if (hostname === 'base.test') {
      assert.equal(pathname, '/rest/v1/rpc/use_link_preview');
      return access ? Response.json(access) : new Response('', { status: 401 });
    }
    if (hostname === 'api.linkpreview.net') {
      return preview ? Response.json(preview) : new Response('', { status: 500 });
    }
    return page
      ? new Response(page, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
      : new Response('Accès refusé', { status: 403 });
  };
});
afterEach(() => (globalThis.fetch = realFetch));

const get = (q = SHOP, headers = { authorization: 'Bearer jeton' }) =>
  linkPreview(new Request(`https://site.test/f?q=${encodeURIComponent(q)}`, { headers }));
const previews = () => calls.filter((url) => new URL(url).hostname === 'api.linkpreview.net').length;

test('renvoie le titre, la photo, le prix et le logo du site', async () => {
  assert.deepEqual(await (await get()).json(), {
    title: 'Casque',
    image: 'https://img.test/a.jpg',
    price: 59.9,
    icon: 'https://203.0.113.7/favicon-32.png',
  });
});

test('page illisible : garde l’aperçu de LinkPreview, sans prix ni logo', async () => {
  page = null;
  assert.deepEqual(await (await get()).json(), {
    title: 'Casque',
    image: 'https://img.test/a.jpg',
    price: null,
    icon: null,
  });
});

test('LinkPreview en panne : le titre vient de la page', async () => {
  preview = null;
  const data = await (await get()).json();
  assert.equal(data.title, 'Casque – Boutique');
  assert.equal(data.price, 59.9);
});

test('refuse sans connexion, avec un jeton invalide ou sans profil validé', async () => {
  assert.equal((await get(undefined, {})).status, 401);
  assert.equal(calls.length, 0);
  access = 'denied';
  assert.equal((await get()).status, 401);
  access = null;
  assert.equal((await get()).status, 401);
  assert.equal(previews(), 0, 'le quota n’est pas utilisé');
  assert.equal(calls.filter((url) => url.startsWith(SHOP)).length, 0, 'la page n’est pas lue');
});

test('au-delà de la limite par heure, n’appelle plus LinkPreview', async () => {
  access = 'limit';
  const res = await get();
  assert.equal(res.status, 429);
  assert.match((await res.json()).error, /une heure/);
  assert.equal(previews(), 0);
});

test('refuse une adresse qui n’est pas un lien web, sans compter l’appel', async () => {
  for (const q of ['javascript:alert(1)', 'file:///etc/passwd', 'rien']) {
    assert.equal((await get(q)).status, 400);
  }
  assert.equal(calls.length, 0);
});

test('ne lit jamais une adresse du réseau interne', async () => {
  for (const q of ['http://127.0.0.1/admin', 'http://169.254.169.254/latest/meta-data', 'http://[::1]/']) {
    const data = await (await get(q)).json();
    assert.equal(data.price, null);
  }
  assert.deepEqual(
    calls.filter((url) => /127\.0\.0\.1|169\.254|\[::1\]/.test(url) && !url.includes('linkpreview')),
    [],
  );
});
