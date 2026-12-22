// netlify/functions/link-preview.js
// Relais vers api.linkpreview.net : la clé d'API reste côté serveur (plus dans le code du site).
// Réservé aux comptes associés à un profil (ou admin), 20 aperçus par heure : vérifié auprès
// de Supabase à chaque appel.
//
// Le prix et le logo du site, absents de LinkPreview gratuit, sont lus sur la page elle-même.
//
// Appel : GET /.netlify/functions/link-preview?q=<url>  avec  Authorization: Bearer <jeton Supabase>
// Réponse : { title, image, price, icon } (null pour ce qui n'a pas été trouvé)
//
// Variables d'environnement Netlify (déjà présentes) :
//   LINK_PREVIEW_KEY : clé api.linkpreview.net
//   SUPABASE_URL, SUPABASE_KEY : pour vérifier le jeton de l'utilisateur
import { fetchPage, findIcon, findImage, findPrice, findTitle } from '../lib/product-page.mjs';

const PAGE_TIMEOUT_MS = 6000; // Les fonctions Netlify s'arrêtent à 10 s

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

  // Les deux en même temps : LinkPreview (titre, photo) et la page elle-même (prix, logo)
  const [preview, page] = await Promise.all([linkPreview(target), readPage(target)]);

  // On ne renvoie que ce qui sert au site
  return json({
    title: preview.title || page?.title || null,
    image: preview.image || page?.image || null,
    price: page?.price ?? null,
    icon: page?.icon ?? null,
  });
};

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
