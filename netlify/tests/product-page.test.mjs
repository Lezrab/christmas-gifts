// Tests de la lecture des pages produit : prix, logo, adresses refusées (npm run test:functions)
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import {
  fetchImage,
  fetchPage,
  findIcon,
  findImage,
  findPrice,
  findTitle,
  isPrivateAddress,
  toAmount,
} from '../lib/product-page.mjs';

const realFetch = globalThis.fetch;
afterEach(() => (globalThis.fetch = realFetch));

const ld = (data) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;

test('adresses privées, locales ou réservées', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.1', '192.168.1.1', '169.254.169.254',
    '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1']) {
    assert.equal(isPrivateAddress(ip), true, ip);
  }
  for (const ip of ['8.8.8.8', '172.32.0.1', '203.0.113.7', '2a00:1450:4007::1', '::ffff:8.8.8.8']) {
    assert.equal(isPrivateAddress(ip), false, ip);
  }
});

test('montants écrits à la française ou à l’anglaise', () => {
  assert.equal(toAmount('29.99'), 29.99);
  assert.equal(toAmount('29,99 €'), 29.99);
  assert.equal(toAmount('1 299,99'), 1299.99);
  assert.equal(toAmount('1.299,99'), 1299.99);
  assert.equal(toAmount('1,299.99'), 1299.99);
  assert.equal(toAmount(45), 45);
  assert.ok(Number.isNaN(toAmount('')));
});

test('prix du produit décrit pour Google (JSON-LD)', () => {
  assert.equal(findPrice(ld({ '@type': 'Product', offers: { price: '59.90', priceCurrency: 'EUR' } })), 59.9);
  // Plusieurs blocs, @graph, offres en liste, fourchette de prix
  const graph = ld({ '@graph': [{ '@type': 'WebPage' }, { '@type': ['Product'], offers: [{ price: 12, priceCurrency: 'EUR' }] }] });
  assert.equal(findPrice(ld({ '@type': 'Organization' }) + graph), 12);
  assert.equal(findPrice(ld({ '@type': 'Product', offers: { '@type': 'AggregateOffer', lowPrice: '19,5' } })), 19.5);
  assert.equal(findPrice(ld({ '@type': 'ProductGroup', hasVariant: [{ '@type': 'Product', offers: { price: 30 } }] })), 30);
  assert.equal(findPrice('<script type="application/ld+json">{ cassé </script>'), null);
});

test('prix dans les balises meta, en euros seulement', () => {
  assert.equal(findPrice('<meta property="product:price:amount" content="24,90"><meta property="product:price:currency" content="EUR">'), 24.9);
  assert.equal(findPrice('<meta content="15" property="og:price:amount">'), 15);
  assert.equal(findPrice('<meta itemprop="price" content="9.99">'), 9.99);
  assert.equal(findPrice(ld({ '@type': 'Product', offers: { price: 59, priceCurrency: 'USD' } })), null);
  assert.equal(findPrice('<meta property="product:price:amount" content="0">'), null);
  assert.equal(findPrice('<html>rien</html>'), null);
});

test('logo du site : la plus grande icône déclarée, sinon rien', () => {
  const page = 'https://boutique.test/produits/casque';
  assert.equal(
    findIcon('<link rel="icon" href="/i16.png" sizes="16x16"><link rel="apple-touch-icon" href="/apple.png"><link rel="mask-icon" href="/m.svg">', page),
    'https://boutique.test/apple.png',
  );
  assert.equal(
    findIcon('<link rel="shortcut icon" href="i32.png" sizes="32x32"><link rel="icon" href="//cdn.test/i192.png" sizes="192x192">', page),
    'https://cdn.test/i192.png',
  );
  // Boutique Shopify : adresse sans « https: » et &amp; dans le lien
  assert.equal(
    findIcon('<link rel="icon" type="image/png" href="//shop.test/cdn/fav.jpg?crop=center&amp;height=32&amp;width=32">', page),
    'https://shop.test/cdn/fav.jpg?crop=center&height=32&width=32',
  );
  assert.equal(findIcon('<link rel="icon" href="javascript:alert(1)">', page), null);
  assert.equal(findIcon('<html></html>', page), null);
});

test('titre et photo de la page', () => {
  assert.equal(findTitle('<meta property="og:title" content="Pull &amp; bonnet">'), 'Pull & bonnet');
  assert.equal(findTitle('<title> Casque &#8211; Boutique </title>'), 'Casque – Boutique');
  assert.equal(findImage('<meta property="og:image" content="/p.jpg">', 'https://b.test/x'), 'https://b.test/p.jpg');
  assert.equal(findImage('<p></p>', 'https://b.test/x'), null);
});

test('ne suit pas une redirection vers le réseau interne', async () => {
  const visited = [];
  globalThis.fetch = async (url) => {
    visited.push(String(url));
    return new Response(null, { status: 302, headers: { Location: 'http://169.254.169.254/latest' } });
  };
  await assert.rejects(fetchPage('https://203.0.113.7/casque'), /non publique/);
  assert.deepEqual(visited, ['https://203.0.113.7/casque']);
});

test('refuse les ports inhabituels, les identifiants et les noms locaux', async () => {
  globalThis.fetch = async () => assert.fail('aucun appel');
  await assert.rejects(fetchPage('https://203.0.113.7:8080/'), /port/);
  await assert.rejects(fetchPage('https://moi:secret@203.0.113.7/'), /identifiants/);
  await assert.rejects(fetchPage('http://localhost/'), /non publique/);
});

test('ignore ce qui n’est pas une page web', async () => {
  globalThis.fetch = async () => new Response('%PDF', { headers: { 'Content-Type': 'application/pdf' } });
  assert.equal(await fetchPage('https://203.0.113.7/notice.pdf'), null);
});

test('photo : formats du stockage seulement, 5 Mo au plus', async () => {
  let response;
  globalThis.fetch = async () => response();
  response = () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'image/webp' } });
  assert.deepEqual(await fetchImage('https://203.0.113.7/a.webp'), { type: 'image/webp', bytes: new Uint8Array([1, 2, 3]) });
  response = () => new Response('<svg onload="x()"/>', { headers: { 'Content-Type': 'image/svg+xml' } });
  assert.equal(await fetchImage('https://203.0.113.7/a.svg'), null);
  response = () => new Response('<html>', { headers: { 'Content-Type': 'text/html' } });
  assert.equal(await fetchImage('https://203.0.113.7/a.jpg'), null);
  response = () => new Response(new Uint8Array(6 * 1024 * 1024), { headers: { 'Content-Type': 'image/png' } });
  assert.equal(await fetchImage('https://203.0.113.7/enorme.png'), null);
  await assert.rejects(fetchImage('http://10.0.0.1/a.png'), /non publique/);
});

test('suit une redirection publique et coupe les pages trop lourdes', async () => {
  globalThis.fetch = async (url) =>
    String(url).endsWith('/court')
      ? new Response(null, { status: 301, headers: { Location: '/produit' } })
      : new Response('a'.repeat(3_000_000), { headers: { 'Content-Type': 'text/html' } });
  const page = await fetchPage('https://203.0.113.7/court');
  assert.equal(page.url, 'https://203.0.113.7/produit');
  assert.ok(page.html.length < 2_000_000);
});
