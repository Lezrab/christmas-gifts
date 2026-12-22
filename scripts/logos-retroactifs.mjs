// Ajoute d'un coup le logo de chaque boutique déjà présente dans les idées (table site_icons),
// au lieu de rouvrir les idées une par une. À lancer depuis son ordinateur : les boutiques y
// bloquent moins les lectures de page que depuis les serveurs de Netlify.
//
//   npm run logos:retro             → montre ce qui serait fait, sans rien écrire
//   npm run logos:retro -- --ecrire → enregistre les logos
//   ajouter --tout                  → refait aussi les sites qui ont déjà un logo
//
// Variables (dans .env.local, jamais commité, ou dans le terminal) :
//   SUPABASE_URL              : https://<projet>.supabase.co
//   SUPABASE_SERVICE_ROLE_KEY : clé « secret » (Supabase > Project Settings > API Keys).
//                               Elle contourne les règles de sécurité : ne jamais la mettre dans le site.
import { randomUUID } from 'node:crypto';
import { fetchImage, fetchPage, findIcon, IMAGE_TYPES } from '../netlify/lib/product-page.mjs';

const WRITE = process.argv.includes('--ecrire');
const ALL = process.argv.includes('--tout');
const BASE = process.env.SUPABASE_URL?.replace(/\/$/, '');
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!BASE || !KEY) {
  console.error('Il manque SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY (voir en tête du script).');
  process.exit(1);
}

const headers = { apikey: KEY, Authorization: `Bearer ${KEY}` };

async function rest(path, init = {}) {
  const res = await fetch(`${BASE}/rest/v1/${path}`, { ...init, headers: { ...headers, ...init.headers } });
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path} : ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

// « https://www.Boutique.fr/x » → « boutique.fr » (comme le site et la table site_icons)
function hostOf(url) {
  try {
    const parsed = new URL(url);
    return /^https?:$/.test(parsed.protocol) ? parsed.hostname.toLowerCase().replace(/^www\./, '') : null;
  } catch {
    return null;
  }
}

// Logo de secours de Google, copié dans le stockage (les navigateurs n'appellent pas Google)
async function googleIcon(host) {
  const image = await fetchImage(
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`,
    AbortSignal.timeout(8000),
  );
  if (!image) return null;
  if (!WRITE) return '(logo Google, copié dans le stockage)';
  const name = `logo/${randomUUID()}.${IMAGE_TYPES[image.type]}`;
  const res = await fetch(`${BASE}/storage/v1/object/human_image_url/${name}`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': image.type, 'Cache-Control': 'max-age=31536000' },
    body: image.bytes,
  });
  if (!res.ok) throw new Error(`copie du logo : ${res.status} ${await res.text()}`);
  return `${BASE}/storage/v1/object/public/human_image_url/${name}`;
}

async function findLogo(host, pageUrl) {
  try {
    const page = await fetchPage(pageUrl, AbortSignal.timeout(10000));
    const icon = page && findIcon(page.html, page.url);
    if (icon) return { icon, source: 'page' };
  } catch (err) {
    console.log(`   page illisible (${err.message})`);
  }
  const icon = await googleIcon(host);
  return icon ? { icon, source: 'Google' } : null;
}

// --- Sites à traiter ---------------------------------------------------------------------
const gifts = await rest('gifts?select=url&url=not.is.null', { headers: { Range: '0-9999' } });
const known = new Set((await rest('site_icons?select=host')).map((row) => row.host));

const pages = new Map(); // site → un lien produit de ce site
for (const { url } of gifts) {
  const host = hostOf(url);
  if (host && !pages.has(host)) pages.set(host, url);
}
const todo = [...pages].filter(([host]) => ALL || !known.has(host));

console.log(
  `${pages.size} sites dans les idées, ${known.size} logos déjà gardés, ${todo.length} à chercher` +
    (WRITE ? '' : ' (essai : rien n’est écrit, ajouter --ecrire)'),
);

const found = [];
const missing = [];
for (const [host, url] of todo) {
  console.log(`• ${host}`);
  try {
    const logo = await findLogo(host, url);
    if (!logo) {
      missing.push(host);
      console.log('   aucun logo trouvé');
      continue;
    }
    console.log(`   ${logo.source} : ${logo.icon}`);
    if (WRITE) {
      await rest('site_icons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
        body: JSON.stringify({ host, icon: logo.icon, updated_at: new Date().toISOString() }),
      });
    }
    found.push(host);
  } catch (err) {
    missing.push(host);
    console.log(`   erreur : ${err.message}`);
  }
  await new Promise((r) => setTimeout(r, 1000)); // Une boutique à la fois, sans se presser
}

console.log(`\n${found.length} logo(s) ${WRITE ? 'enregistré(s)' : 'trouvé(s)'}, ${missing.length} sans logo.`);
if (missing.length) console.log(`Sans logo : ${missing.join(', ')}`);
