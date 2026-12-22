// netlify/functions/link-preview.js
// Relais vers api.linkpreview.net : la clé d'API reste côté serveur (plus dans le code du site).
// Réservé aux comptes associés à un profil (ou admin), 20 aperçus par heure : vérifié auprès
// de Supabase à chaque appel.
//
// Appel : GET /.netlify/functions/link-preview?q=<url>  avec  Authorization: Bearer <jeton Supabase>
// Réponse : { title, image } (ou { } si rien trouvé)
//
// Variables d'environnement Netlify (déjà présentes) :
//   LINK_PREVIEW_KEY : clé api.linkpreview.net
//   SUPABASE_URL, SUPABASE_KEY : pour vérifier le jeton de l'utilisateur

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

  const res = await fetch(`https://api.linkpreview.net/?q=${encodeURIComponent(target)}`, {
    headers: { 'X-Linkpreview-Api-Key': process.env.LINK_PREVIEW_KEY ?? '' },
  });
  if (!res.ok) {
    console.error('LinkPreview KO :', res.status);
    return json({}, 200); // Pas d'aperçu : le site continue sans image
  }

  const data = await res.json();
  // On ne renvoie que ce qui sert au site
  return json({ title: data?.title ?? null, image: data?.image ?? null });
};
