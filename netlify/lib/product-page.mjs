// Lecture d'une page produit par le serveur, pour l'aperçu d'un lien : prix et logo du site
// (LinkPreview gratuit ne donne ni l'un ni l'autre), et téléchargement de la photo du produit
// pour en garder une copie.
//
// Le lien vient de la personne qui ajoute l'idée : on ne suit que des adresses publiques
// (jamais le réseau interne de l'hébergeur), avec un temps et une taille limités.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

const MAX_BYTES = 1_500_000; // Les pages produit sont lourdes, mais le prix est dans l'en-tête ou le JSON-LD
const MAX_REDIRECTS = 3;

// --- Adresses autorisées -----------------------------------------------------------------

// Recherche DNS, remplaçable dans les tests (pas de réseau)
let resolveHost = lookup;
export const setResolverForTests = (fn) => (resolveHost = fn ?? lookup);

// Adresse IP privée, locale ou réservée : refusée
export function isPrivateAddress(ip) {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 || // « ce réseau », privé, boucle locale, multicast et réservé
      (a === 100 && b >= 64 && b <= 127) || // Réseau partagé des opérateurs
      (a === 169 && b === 254) || // Lien local (métadonnées des hébergeurs)
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  const v6 = ip.toLowerCase();
  const mapped = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/); // IPv4 écrite en IPv6
  if (mapped) return isPrivateAddress(mapped[1]);
  return (
    v6 === '::' || v6 === '::1' ||
    /^f[cd]/.test(v6) || // Adresses privées
    /^fe[89ab]/.test(v6) || // Lien local
    v6.startsWith('ff') || // Multicast
    v6.startsWith('64:ff9b:') // Passerelle IPv6 → IPv4
  );
}

async function assertPublicUrl(url) {
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('protocole refusé');
  if (url.port && !['80', '443'].includes(url.port)) throw new Error('port refusé');
  if (url.username || url.password) throw new Error('identifiants refusés');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host) ? [{ address: host }] : await resolveHost(host, { all: true });
  if (!addresses.length || addresses.some(({ address }) => isPrivateAddress(address))) {
    throw new Error('adresse non publique');
  }
}

// Réponse d'une adresse publique (redirections vérifiées une à une), ou null
async function safeFetch(target, signal, accept) {
  let url = new URL(target);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicUrl(url);
    const res = await fetch(url, {
      redirect: 'manual',
      signal,
      headers: {
        // Beaucoup de boutiques refusent les robots sans en-têtes de navigateur
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
        Accept: accept,
        'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.5',
      },
    });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const next = res.headers.get('location');
      await res.body?.cancel();
      if (!next) return null;
      url = new URL(next, url);
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel();
      return null;
    }
    return { url, res };
  }
  return null;
}

// Page HTML d'une adresse publique, ou null
export async function fetchPage(target, signal) {
  const found = await safeFetch(target, signal, 'text/html,application/xhtml+xml');
  if (!found) return null;
  if (!/html/i.test(found.res.headers.get('content-type') ?? '')) {
    await found.res.body?.cancel();
    return null;
  }
  return { url: found.url.href, html: new TextDecoder().decode(await readBytes(found.res, MAX_BYTES)) };
}

// Mêmes formats que le stockage Supabase des photos (pas de SVG, qui peut contenir du script)
export const IMAGE_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
};
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // Limite du stockage

// Photo d'une adresse publique : { type, bytes }, ou null (pas une image acceptée, trop lourde)
export async function fetchImage(target, signal) {
  const found = await safeFetch(target, signal, 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8');
  if (!found) return null;
  const type = (found.res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (!IMAGE_TYPES[type]) {
    await found.res.body?.cancel();
    return null;
  }
  const bytes = await readBytes(found.res, MAX_IMAGE_BYTES + 1);
  return bytes.length > MAX_IMAGE_BYTES || !bytes.length ? null : { type, bytes };
}

// Corps de la réponse, coupé au-delà de max octets
async function readBytes(res, max) {
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  while (size < max) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = value.subarray(0, max - size);
    size += chunk.length;
    chunks.push(chunk);
  }
  await reader.cancel().catch(() => {});
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

// --- Lecture du HTML ---------------------------------------------------------------------

const decodeEntities = (s) =>
  s
    .replace(/&#x([\da-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

// Attributs de toutes les balises <name ...> de la page
function tags(html, name) {
  const found = [];
  for (const [tag] of html.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gi'))) {
    const attrs = {};
    for (const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
      attrs[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '');
    }
    found.push(attrs);
  }
  return found;
}

const meta = (html, ...keys) =>
  tags(html, 'meta').find((a) => keys.includes((a.property ?? a.name ?? a.itemprop ?? '').toLowerCase()))
    ?.content ?? null;

// « 1 299,99 € », « 29.99 », 29.9 → nombre
export function toAmount(value) {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return NaN;
  let s = value.replace(/[^\d.,]/g, '');
  if (s.includes(',') && s.includes('.')) {
    // Le dernier séparateur est celui des centimes
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else {
    s = s.replace(',', '.');
  }
  return s ? Number(s) : NaN;
}

const typeOf = (node) => [].concat(node?.['@type'] ?? []).map(String);

// Offre d'un produit décrit en JSON-LD (données lues par Google)
function jsonLdOffer(html) {
  const pending = [];
  for (const m of html.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      pending.push(JSON.parse(m[1].trim()));
    } catch {
      /* JSON-LD mal formé : on passe au suivant */
    }
  }
  while (pending.length) {
    const node = pending.shift();
    if (Array.isArray(node)) {
      pending.push(...node);
      continue;
    }
    if (!node || typeof node !== 'object') continue;
    if (node['@graph']) pending.push(node['@graph']);
    if (typeOf(node).some((t) => /Product|ProductGroup/i.test(t)) && node.offers) {
      for (const offer of [].concat(node.offers)) {
        const spec = [].concat(offer?.priceSpecification ?? [])[0];
        const price = offer?.price ?? offer?.lowPrice ?? spec?.price;
        if (price != null) return { price, currency: offer.priceCurrency ?? spec?.priceCurrency };
      }
    }
    if (node.hasVariant) pending.push(node.hasVariant);
  }
  return null;
}

// Prix en euros du produit de la page, ou null (autre devise, rien trouvé)
export function findPrice(html) {
  const offer = jsonLdOffer(html) ?? {
    price: meta(html, 'product:price:amount', 'og:price:amount', 'price'),
    currency: meta(html, 'product:price:currency', 'og:price:currency', 'pricecurrency'),
  };
  if (offer.currency && String(offer.currency).toUpperCase() !== 'EUR') return null;
  const amount = toAmount(offer.price);
  return amount > 0 && amount < 100_000 ? Math.round(amount * 100) / 100 : null;
}

// Logo du site : la plus grande icône déclarée par la page, sinon null
// (le site essaie alors /favicon.ico, qui n'existe pas toujours : rien à garder en base)
export function findIcon(html, pageUrl) {
  const size = (a) => Math.max(0, ...(a.sizes ?? '').split(/\s+/).map((s) => parseInt(s, 10) || 0));
  const icons = tags(html, 'link')
    .filter((a) => a.href && /(^|\s)(icon|apple-touch-icon)(\s|$)/i.test(a.rel ?? '') && !/mask-icon/i.test(a.rel))
    .map((a) => ({ href: a.href, rank: /apple-touch-icon/i.test(a.rel) ? 180 : size(a) || 32 }))
    .sort((a, b) => b.rank - a.rank);
  for (const { href } of icons) {
    try {
      const url = new URL(href, pageUrl);
      if (['http:', 'https:'].includes(url.protocol)) return url.href;
    } catch {
      /* Lien d'icône invalide */
    }
  }
  return null;
}

// Titre et photo de la page, si LinkPreview n'a rien trouvé
export function findTitle(html) {
  const pageTitle = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1];
  const title = meta(html, 'og:title', 'twitter:title') ?? (pageTitle && decodeEntities(pageTitle));
  return title?.trim() || null;
}

export function findImage(html, pageUrl) {
  const image = meta(html, 'og:image', 'og:image:url', 'twitter:image');
  try {
    return image ? new URL(image, pageUrl).href : null;
  } catch {
    return null;
  }
}
