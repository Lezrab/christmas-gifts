// netlify/functions/link-preview.js
// Relais vers api.linkpreview.net : la clé d'API reste côté serveur (plus dans le code du site).
// Réservé aux comptes associés à un profil (ou admin), 20 aperçus par heure : vérifié auprès
// de Supabase à chaque appel.
//
// Le prix et le logo du site, absents de LinkPreview gratuit, sont lus sur la page elle-même
// (logo de secours : celui que Google connaît pour le site, si la boutique bloque les serveurs).
// La photo du produit est copiée dans le stockage Supabase (comme les photos envoyées à la main) :
// elle reste visible si la boutique la retire, et la boutique ne voit pas qui regarde la liste.
//
// Appel : GET /.netlify/functions/link-preview?q=<url>  avec  Authorization: Bearer <jeton Supabase>
//   &only=page  : juste le prix et le logo (idée enregistrée avant les logos), sans LinkPreview
//   &only=image : q est l'adresse d'une photo à copier (idée enregistrée avant les copies)
// Réponse : { title, image, price, icon } (null pour ce qui n'a pas été trouvé)
//
// Variables d'environnement Netlify (déjà présentes) :
//   LINK_PREVIEW_KEY : clé api.linkpreview.net
//   SUPABASE_URL, SUPABASE_KEY : pour vérifier le jeton de l'utilisateur
import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import {
  isPrivateAddress,
  fetchImage,
  fetchPage,
  findIcon,
  findImage,
  findPrice,
  findTitle,
  IMAGE_TYPES,
} from '../lib/product-page.mjs';

// Les fonctions Netlify s'arrêtent à 10 s : page et LinkPreview en même temps, puis la photo
const PAGE_TIMEOUT_MS = 5000;
const IMAGE_TIMEOUT_MS = 3500;
const BUCKET = 'human_image_url'; // Celui des photos envoyées à la main

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

// Compte associé à un profil (ou admin), dans la limite de 20 aperçus par heure : le quota
// LinkPreview est commun à tout le site. La base compte l'appel et répond 'ok', 'limit' ou
// 'denied' (voir use_link_preview dans supabase/migrations/20261226_securite_3.sql).
async function access(authorization) {
  if (!authorization?.startsWith('Bearer ')) return 'denied';
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/use_link_preview`, {
    method: 'POST',
    headers: {
      apikey: process.env.SUPABASE_KEY,
      Authorization: authorization,
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  return res.ok ? await res.json() : 'denied';
}

export default async (req) => {
  if (req.method !== 'GET') return json({ error: 'Method not allowed' }, 405);

  // Lien invalide : refusé avant de compter l'appel
  const target = new URL(req.url).searchParams.get('q') ?? '';
  let parsed;
  try {
    parsed = new URL(target);
  } catch {
    parsed = null;
  }
  if (!parsed || !['http:', 'https:'].includes(parsed.protocol) || target.length > 2000) {
    return json({ error: 'URL invalide' }, 400);
  }

  const status = await access(req.headers.get('authorization'));
  if (status === 'limit') return json({ error: 'Trop d’aperçus : réessaie dans une heure' }, 429);
  if (status !== 'ok') return json({ error: 'Unauthorized' }, 401);

  const authorization = req.headers.get('authorization');
  const only = new URL(req.url).searchParams.get('only');

  // Photo d'une idée déjà enregistrée : juste la copie
  if (only === 'image') {
    return json({ title: null, image: await copyImage(authorization, target), price: null, icon: null });
  }

  // Les deux en même temps : LinkPreview (titre, photo) et la page elle-même (prix, logo).
  // only=page : sans LinkPreview (pas de quota utilisé)
  const pageOnly = only === 'page';
  const [preview, page] = await Promise.all([pageOnly ? {} : linkPreview(target), readPage(target)]);

  // En même temps : la copie de la photo, et le logo de secours si la page n'en a pas donné
  // (boutique qui bloque les serveurs, ou sans <link rel="icon">)
  const shopImage = pageOnly ? null : preview.image || page?.image || null;
  const [copied, icon] = await Promise.all([
    shopImage ? copyImage(authorization, shopImage) : null,
    page?.icon ?? backupIcon(authorization, parsed.hostname),
  ]);
  // Si la copie échoue, on garde l'adresse de la photo chez la boutique
  const image = copied ?? shopImage;

  // Logo gardé en base pour tout le site : les autres idées de cette boutique l'auront aussi
  if (icon) await rememberIcon(authorization, parsed.hostname, icon);

  // On ne renvoie que ce qui sert au site
  return json({
    title: preview.title || page?.title || null,
    image,
    price: page?.price ?? null,
    icon,
  });
};

// Logo de secours : celui que Google connaît pour le site (404 s'il n'en connaît pas), copié
// dans notre stockage pour que les navigateurs n'aient pas à appeler Google
async function backupIcon(authorization, hostname) {
  const host = hostname.replace(/^www\./, '').replace(/^\[|\]$/g, '');
  // Adresse du réseau interne : pas une boutique, rien à demander
  if (host === 'localhost' || (isIP(host) && isPrivateAddress(host))) return null;
  const google = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
  return copyImage(authorization, google, 'logo');
}

// Copie d'une photo dans le stockage Supabase, avec le jeton de la personne (mêmes règles que
// l'envoi à la main) : adresse publique de la copie, ou null
async function copyImage(authorization, imageUrl, folder = 'lien') {
  try {
    const image = await fetchImage(imageUrl, AbortSignal.timeout(IMAGE_TIMEOUT_MS));
    if (!image) return null;
    const name = `${folder}/${randomUUID()}.${IMAGE_TYPES[image.type]}`;
    const res = await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/${BUCKET}/${name}`, {
      method: 'POST',
      headers: {
        apikey: process.env.SUPABASE_KEY,
        Authorization: authorization,
        'Content-Type': image.type,
        'Cache-Control': 'max-age=31536000', // Une copie ne change jamais
      },
      body: image.bytes,
      signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
    });
    if (!res.ok) {
      console.error('Photo non copiée :', res.status);
      return null;
    }
    return `${process.env.SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${name}`;
  } catch (err) {
    console.error('Photo non copiée :', err.message);
    return null;
  }
}

async function linkPreview(target) {
  try {
    const res = await fetch(`https://api.linkpreview.net/?q=${encodeURIComponent(target)}`, {
      headers: { 'X-Linkpreview-Api-Key': process.env.LINK_PREVIEW_KEY ?? '' },
      signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
    });
    if (res.ok) return (await res.json()) ?? {};
    console.error('LinkPreview KO :', res.status);
  } catch (err) {
    console.error('LinkPreview KO :', err.message);
  }
  return {}; // Pas d'aperçu : le site continue sans image
}

// Table site_icons (voir supabase/migrations/20261228_logos_par_site.sql) ; un échec n'empêche pas l'aperçu
async function rememberIcon(authorization, host, icon) {
  try {
    const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/remember_site_icon`, {
      method: 'POST',
      headers: {
        apikey: process.env.SUPABASE_KEY,
        Authorization: authorization,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_host: host, p_icon: icon }),
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) console.error('Logo non gardé :', res.status);
  } catch (err) {
    console.error('Logo non gardé :', err.message);
  }
}

// Prix et logo lus sur la page (voir netlify/lib/product-page.mjs), ou null
async function readPage(target) {
  try {
    const page = await fetchPage(target, AbortSignal.timeout(PAGE_TIMEOUT_MS));
    if (!page) return null;
    return {
      price: findPrice(page.html),
      icon: findIcon(page.html, page.url),
      title: findTitle(page.html),
      image: findImage(page.html, page.url),
    };
  } catch (err) {
    console.error('Page produit illisible :', err.message); // Boutique qui bloque les robots, délai dépassé…
    return null;
  }
}
