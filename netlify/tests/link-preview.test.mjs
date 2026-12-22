// Tests de la fonction Netlify « link-preview », sans appel réel (npm run test:functions)
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import linkPreview from '../functions/link-preview.js';
import { setResolverForTests } from '../lib/product-page.mjs';

// Seul nom résolu pendant les tests : le service d'icônes de Google (adresse publique fictive)
setResolverForTests(async (host) => {
  if (host === 'www.google.com') return [{ address: '203.0.113.50' }];
  throw new Error(`DNS hors test : ${host}`);
});

let calls;
let access; // Réponse de Supabase (use_link_preview) pour le compte qui appelle, null = jeton refusé
let preview; // Réponse de LinkPreview, null = en panne
let page; // Page produit (HTML), null = la boutique refuse
let remembered; // Logos gardés en base (remember_site_icon)
let photo; // Photo du produit chez la boutique : { type, body }, null = introuvable
let uploads; // Photos copiées dans le stockage Supabase
let storageStatus; // Réponse du stockage à la copie
let googleIcon; // Google connaît-il le logo du site ?
let googleAsked; // Sites demandés à Google
const realFetch = globalThis.fetch;

// Adresses publiques écrites en chiffres : pas de recherche DNS pendant les tests
const SHOP = 'https://203.0.113.7/casque';
const PHOTO = 'https://203.0.113.9/a.jpg';
const COPY = /^https:\/\/base\.test\/storage\/v1\/object\/public\/human_image_url\/lien\/[\w-]+\.jpg$/;
const PAGE = `<html><head>
  <title>Casque – Boutique</title>
  <link rel="icon" href="/favicon-32.png" sizes="32x32">
  <script type="application/ld+json">{"@type":"Product","offers":{"price":"59.90","priceCurrency":"EUR"}}</script>
</head></html>`;

beforeEach(() => {
  calls = [];
  access = 'ok';
  preview = { title: 'Casque', image: PHOTO, autre: 'x' };
  page = PAGE;
  photo = { type: 'image/jpeg', body: new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]) };
  uploads = [];
  storageStatus = 200;
  googleIcon = true;
  googleAsked = [];
  Object.assign(process.env, {
    SUPABASE_URL: 'https://base.test',
    SUPABASE_KEY: 'anon',
    LINK_PREVIEW_KEY: 'cle',
  });
  remembered = [];
  globalThis.fetch = async (url, init) => {
    url = String(url);
    calls.push(url);
    const { hostname, pathname } = new URL(url);
    if (hostname === 'base.test' && pathname === '/rest/v1/rpc/remember_site_icon') {
      remembered.push({ ...JSON.parse(init.body), authorization: init.headers.Authorization });
      return new Response(null, { status: 204 });
    }
    if (hostname === 'base.test' && pathname.startsWith('/storage/v1/object/')) {
      uploads.push({ path: pathname, type: init.headers['Content-Type'], size: init.body.length, authorization: init.headers.Authorization });
      return new Response('{}', { status: storageStatus });
    }
    if (hostname === 'www.google.com') {
      googleAsked.push(new URL(url).searchParams.get('domain'));
      return googleIcon
        ? new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), { headers: { 'Content-Type': 'image/png' } })
        : new Response('', { status: 404, headers: { 'Content-Type': 'image/png' } });
    }
    if (hostname === '203.0.113.9') {
      return photo
        ? new Response(photo.body, { headers: { 'Content-Type': photo.type } })
        : new Response('', { status: 404 });
    }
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

test('renvoie le titre, la copie de la photo, le prix et le logo du site', async () => {
  const data = await (await get()).json();
  assert.match(data.image, COPY);
  assert.deepEqual({ ...data, image: 'copie' }, {
    title: 'Casque',
    image: 'copie',
    price: 59.9,
    icon: 'https://203.0.113.7/favicon-32.png',
  });
});

test('copie la photo dans le stockage, avec le jeton de la personne', async () => {
  const { image } = await (await get()).json();
  assert.equal(uploads.length, 1);
  assert.deepEqual({ ...uploads[0], path: undefined }, {
    path: undefined,
    type: 'image/jpeg',
    size: 6,
    authorization: 'Bearer jeton',
  });
  assert.ok(image.endsWith(uploads[0].path.replace('/storage/v1/object/human_image_url/', '')));
});

test('copie impossible : garde l’adresse de la photo chez la boutique', async () => {
  storageStatus = 403;
  assert.equal((await (await get()).json()).image, PHOTO);
  storageStatus = 200;
  photo = { type: 'image/svg+xml', body: new TextEncoder().encode('<svg/>') }; // Refusé : peut contenir du script
  assert.equal((await (await get()).json()).image, PHOTO);
  photo = null;
  assert.equal((await (await get()).json()).image, PHOTO);
  assert.equal(uploads.length, 1, 'seule la première tentative a envoyé quelque chose');
});

test('only=image : copie la photo d’une idée déjà enregistrée, sans LinkPreview', async () => {
  const res = await linkPreview(
    new Request(`https://site.test/f?q=${encodeURIComponent(PHOTO)}&only=image`, {
      headers: { authorization: 'Bearer jeton' },
    }),
  );
  assert.match((await res.json()).image, COPY);
  assert.equal(previews(), 0);
  assert.equal(calls.filter((url) => url.startsWith(SHOP)).length, 0, 'la page n’est pas lue');
});

test('only=image : rien à copier, rien renvoyé', async () => {
  photo = null;
  const res = await linkPreview(
    new Request(`https://site.test/f?q=${encodeURIComponent(PHOTO)}&only=image`, {
      headers: { authorization: 'Bearer jeton' },
    }),
  );
  assert.equal((await res.json()).image, null);
});

test('garde le logo en base pour tout le site, avec le jeton de la personne', async () => {
  await get();
  assert.deepEqual(remembered, [
    { p_host: '203.0.113.7', p_icon: 'https://203.0.113.7/favicon-32.png', authorization: 'Bearer jeton' },
  ]);
});

test('page avec son logo : Google n’est pas sollicité', async () => {
  await get();
  assert.deepEqual(googleAsked, []);
});

const LOGO_COPY = /^https:\/\/base\.test\/storage\/v1\/object\/public\/human_image_url\/logo\/[\w-]+\.png$/;

test('page sans icône déclarée : logo de secours de Google, copié chez nous et gardé', async () => {
  page = '<html><head><title>Casque</title></head></html>';
  const { icon } = await (await get()).json();
  assert.match(icon, LOGO_COPY);
  assert.deepEqual(googleAsked, ['203.0.113.7']);
  assert.deepEqual(remembered.map((r) => r.p_icon), [icon]);
});

test('boutique qui bloque le serveur : logo de secours ; Google ne le connaît pas : rien', async () => {
  page = null;
  const data = await (await get()).json();
  assert.match(data.image, COPY);
  assert.match(data.icon, LOGO_COPY);
  assert.deepEqual({ ...data, image: 'copie', icon: 'logo' }, { title: 'Casque', image: 'copie', price: null, icon: 'logo' });

  googleIcon = false;
  remembered = [];
  assert.equal((await (await get()).json()).icon, null);
  assert.deepEqual(remembered, []);
});

test('LinkPreview en panne : le titre vient de la page', async () => {
  preview = null;
  const data = await (await get()).json();
  assert.equal(data.title, 'Casque – Boutique');
  assert.equal(data.price, 59.9);
});

test('only=page : logo et prix sans utiliser LinkPreview', async () => {
  const res = await linkPreview(
    new Request(`https://site.test/f?q=${encodeURIComponent(SHOP)}&only=page`, {
      headers: { authorization: 'Bearer jeton' },
    }),
  );
  const data = await res.json();
  assert.equal(data.icon, 'https://203.0.113.7/favicon-32.png');
  assert.equal(previews(), 0);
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
  // Photo indiquée par LinkPreview, ou à copier pour une idée enregistrée
  preview.image = 'http://169.254.169.254/latest/photo.jpg';
  await get();
  await linkPreview(
    new Request(`https://site.test/f?q=${encodeURIComponent('http://127.0.0.1/a.png')}&only=image`, {
      headers: { authorization: 'Bearer jeton' },
    }),
  );
  assert.deepEqual(
    calls.filter((url) => /127\.0\.0\.1|169\.254|\[::1\]/.test(url) && !url.includes('linkpreview')),
    [],
  );
});
