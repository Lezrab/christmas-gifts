// netlify/functions/link-preview.js
// Relais vers api.linkpreview.net : la clé d'API reste côté serveur (plus dans le code du site).
// Réservé aux comptes associés à un profil (ou admin) : vérifié auprès de Supabase à chaque appel.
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

// Le jeton est-il celui d'un compte associé à un profil, ou d'un admin ?
async function isAllowed(authorization) {
  if (!authorization?.startsWith('Bearer ')) return false;
  const ask = async (name) => {
    const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: {
        apikey: process.env.SUPABASE_KEY,
        Authorization: authorization,
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    return res.ok && !!(await res.json());
  };
  return (await Promise.all([ask('my_profile_id'), ask('is_admin')])).some(Boolean);
}

export default async (req) => {
  if (req.method !== 'GET') return json({ error: 'Method not allowed' }, 405);

  if (!(await isAllowed(req.headers.get('authorization')))) {
    return json({ error: 'Unauthorized' }, 401);
  }

  // Seulement des liens http(s) de taille raisonnable
  const target = new URL(req.url).searchParams.get('q') ?? '';
  let parsed;
  try {
    parsed = new URL(target);
  } catch {
    return json({ error: 'URL invalide' }, 400);
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || target.length > 2000) {
    return json({ error: 'URL invalide' }, 400);
  }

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
