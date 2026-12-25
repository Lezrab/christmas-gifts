// Serveur des tests navigateur et de Lighthouse (aucune dépendance) :
//   - sert le site compilé (dist/e2e/browser), compressé comme sur Netlify ;
//   - imite Supabase sous /supabase avec des données fictives (mock-data.mjs).
// Il ne garde aucun état : les écritures répondent « OK » sans rien changer,
// donc les tests peuvent tourner en parallèle sans se gêner.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import * as db from './mock-data.mjs';

const PORT = 4210;
const DIST = fileURLToPath(new URL('../dist/e2e/browser', import.meta.url));
const TYPES = {
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

// Mêmes en-têtes de sécurité que Netlify (public/_headers)
const SECURITY = Object.fromEntries(
  [...readFileSync(join(DIST, '_headers'), 'utf8').matchAll(/^ {2}([\w-]+): (.+?)\r?$/gm)].map((m) => [m[1], m[2]]),
);
if (!SECURITY['Content-Security-Policy']) throw new Error('public/_headers illisible');

// Filtres de l'historique : une entrée par personne
const choices = (pairs) => [...new Map(pairs)].map(([id, name]) => ({ id, name }));

function send(req, res, status, body, type) {
  let data = Buffer.from(body);
  const headers = { ...SECURITY, 'Content-Type': type };
  if (type !== 'font/woff2' && /gzip/.test(req.headers['accept-encoding'] ?? '')) {
    data = gzipSync(data);
    headers['Content-Encoding'] = 'gzip';
  }
  res.writeHead(status, headers).end(data);
}

// Filtres PostgREST utilisés par le site : colonne=eq.x, is.null, not.is.null
function applyFilters(rows, params) {
  for (const [column, condition] of params) {
    if (['select', 'order', 'limit', 'columns'].includes(column)) continue;
    if (condition === 'is.null') rows = rows.filter((r) => r[column] == null);
    else if (condition === 'not.is.null') rows = rows.filter((r) => r[column] != null);
    else if (condition.startsWith('eq.')) rows = rows.filter((r) => String(r[column]) === condition.slice(3));
    else if (condition.startsWith('in.(')) {
      const values = condition.slice(4, -1).split(',').map((v) => v.replace(/^"|"$/g, ''));
      rows = rows.filter((r) => values.includes(String(r[column])));
    }
    else throw new Error(`Filtre non géré : ${column}=${condition}`);
  }
  return rows;
}

function rpc(name, args, user) {
  const me = user && db.profiles.find((p) => p.user_id === user.id);
  const isAdmin = !!user?.admin;
  const giftIds = new Set(db.gifts.filter((g) => g.member_id === args.p_member_id).map((g) => g.id));
  const hidden = !user || me?.id === args.p_member_id;
  switch (name) {
    case 'is_admin':
      return isAdmin;
    case 'get_my_pending_claim':
      return [];
    case 'get_unclaimed_profiles':
      return db.profiles
        .filter((p) => !p.user_id && !p.deleted_at)
        .map(({ id, name, avatar_url }) => ({ id, name, avatar_url }));
    case 'purge_trash':
      return [{ removed: args.p_gift_ids.length, kept: 0 }];
    case 'claim_profile':
      return null;
    case 'get_pending_claims':
      return isAdmin ? db.claims : [];
    case 'get_gift_statuses':
      return hidden
        ? []
        : db.gifts.filter((g) => giftIds.has(g.id)).map((g) => ({
            gift_id: g.id,
            is_purchased: db.purchased.includes(g.id),
            reserved_by: null,
          }));
    case 'get_contributions':
      return hidden
        ? []
        : db.contributions
            .filter((c) => giftIds.has(c.gift_id))
            .map((c) => ({ ...c, is_mine: c.contributor_name === me?.name, is_reimbursed: false }));
    case 'get_advances':
      return hidden ? [] : db.advances.filter((a) => giftIds.has(a.gift_id)).map((a) => ({ ...a, is_mine: a.advancer_name === me?.name }));
    case 'set_purchase_reveal_on':
      return null;
    case 'get_pot_splits':
      // Jamais pour le titulaire de la liste ; aucune cagnotte à parts égales dans les données de test
      return [];
    case 'set_pot_split':
      return null;
    case 'change_my_purchase':
      return Math.max(args.p_delta, 0);
    case 'get_gift_purchases':
      // Jamais pour le titulaire de la liste
      return hidden
        ? []
        : db.lots
            .filter((l) => giftIds.has(l.gift_id))
            .map((l) => ({ ...l, is_mine: l.buyer_name === me?.name, can_change: l.buyer_name === me?.name }));
    case 'get_my_purchases':
      return user ? db.purchases : [];
    case 'get_received_gifts':
      return [];
    case 'get_gift_events_page':
      return db.events
        .filter(
          (e) =>
            (args.p_before_id == null || e.id < args.p_before_id) &&
            (!args.p_member || e.member_id === args.p_member) &&
            (!args.p_actor || (e.actor_profile_id ?? e.actor_name) === args.p_actor) &&
            (!args.p_action || e.action === args.p_action),
        )
        .slice(0, args.p_limit);
    case 'get_gift_event_filters':
      return {
        member_choices: choices(db.events.filter((e) => e.member_id).map((e) => [e.member_id, e.member_name])).map((c) => ({
          ...c,
          deleted: !db.profiles.some((p) => p.id === c.id),
        })),
        actor_choices: choices(db.events.map((e) => [e.actor_profile_id ?? e.actor_name, e.actor_name])),
      };
    case 'delete_list_history':
    case 'contribute_to_gift':
    case 'withdraw_contribution':
    case 'set_site_theme':
    case 'set_advance':
    case 'set_reimbursed':
    case 'save_contribution':
    case 'remove_contribution':
    case 'reorder_gifts':
      return null;
    default:
      throw new Error(`Fonction non gérée : ${name}`);
  }
}

function supabase(req, url, body) {
  const token = (req.headers.authorization ?? '').replace('Bearer ', '');
  const user = Object.values(db.users).find((u) => u.token === token);
  const path = url.pathname.replace('/supabase/', '');

  if (path === 'auth/v1/user') return user ? [200, db.authUser(user)] : [401, { message: 'non connecté' }];
  if (path === 'auth/v1/logout') return [204, null];
  // Passkeys : le navigateur fait la vraie cérémonie, le serveur accepte tout
  if (path.startsWith('auth/v1/passkeys')) {
    const challenge = { challenge_id: 'defi', expires_at: 4102444800 };
    const laptop = { id: 'pk-1', friendly_name: 'Ordinateur du salon', created_at: '2026-12-01T10:00:00Z' };
    if (path.endsWith('/authentication/options')) {
      return [200, { ...challenge, options: { challenge: 'ZGVmaQ', rpId: 'localhost', userVerification: 'preferred' } }];
    }
    if (path.endsWith('/authentication/verify')) return [200, db.session(db.users.member)];
    if (!user) return [401, { code: 401, error_code: 'no_authorization', msg: 'non connecté' }];
    if (path.endsWith('/registration/options')) {
      const options = {
        challenge: 'ZGVmaQ',
        rp: { id: 'localhost', name: 'Idées Cadeaux' },
        user: { id: 'dS1sdWNpZQ', name: user.email, displayName: user.email },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
      };
      return [200, { ...challenge, options }];
    }
    if (path.endsWith('/registration/verify')) return [200, { ...laptop, id: 'pk-2' }];
    if (req.method === 'DELETE') return [204, null];
    return [200, [laptop]];
  }
  if (path === 'auth/v1/otp') return [200, {}]; // Code de connexion « envoyé » : 123456
  if (path === 'auth/v1/verify') {
    const { type, email, token: code } = JSON.parse(body);
    const known = Object.values(db.users).find((u) => u.email === email);
    if (type === 'email' && code === '123456' && known) return [200, db.session(known)];
    return [403, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }];
  }
  if (path.startsWith('rest/v1/rpc/')) {
    return [200, rpc(path.slice('rest/v1/rpc/'.length), body ? JSON.parse(body) : {}, user)];
  }

  if (path.startsWith('storage/v1/object/')) return [200, { Id: 'photo', Key: path }];

  const table = path.replace('rest/v1/', '');
  // Suppression qui demande les lignes effacées : toutes celles visées par id=in.(...)
  if (req.method === 'DELETE' && url.searchParams.has('select')) {
    const ids = url.searchParams.get('id').replace(/^in\.\(|\)$/g, '').split(',');
    return [200, ids.map((id) => ({ id }))];
  }
  // Modification qui demande les lignes touchées : celle visée par id=eq.x
  if (req.method === 'PATCH' && url.searchParams.has('select')) {
    return [200, [{ id: (url.searchParams.get('id') ?? '').replace(/^eq\./, '') }]];
  }
  // Ajout qui demande l'identifiant créé (idée déjà achetée, ou cagnotte à parts égales)
  if (req.method === 'POST' && url.searchParams.has('select')) return [201, [{ id: `nouvelle-${table}` }]];
  if (req.method !== 'GET') return [req.method === 'POST' ? 201 : 204, null];

  if (table === 'site_settings') return [200, []]; // Lisible par tous ; aucun thème choisi
  // Comme la base : aucune lecture sans compte
  if (!user) return [401, { code: '42501', message: `permission denied for table ${table}` }];

  const tables = {
    profiles: db.profiles,
    groups: db.groups,
    profile_groups: db.memberships,
    gift_comments: db.comments,
    list_subscriptions: [], // Personne n'est abonné par défaut
    site_icons: db.siteIcons,
    // Comme la base : les idées proposées sont cachées au titulaire
    gifts: db.gifts.filter((g) => {
      const owner = db.profiles.find((p) => p.id === g.member_id);
      return !g.proposed_by || owner?.user_id !== user.id;
    }),
  };
  if (!tables[table]) throw new Error(`Table non gérée : ${table}`);
  const rows = applyFilters(tables[table], url.searchParams);
  if (req.headers.accept?.includes('vnd.pgrst.object')) {
    return rows.length === 1 ? [200, rows[0]] : [406, { code: 'PGRST116', message: 'aucune ligne' }];
  }
  return [200, rows];
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  try {
    if (url.pathname.startsWith('/mock-images/')) {
      return send(req, res, 200, db.image(url.pathname), 'image/svg+xml');
    }
    if (url.pathname.startsWith('/supabase/')) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const [status, data] = supabase(req, url, Buffer.concat(chunks).toString());
      if (status === 204) return res.writeHead(204).end();
      return send(req, res, status, JSON.stringify(data), 'application/json');
    }
    // Fichier du site, sinon index.html (comme public/_redirects)
    let file = join(DIST, normalize(decodeURIComponent(url.pathname)));
    if (!file.startsWith(DIST) || !extname(file) || !existsSync(file)) file = join(DIST, 'index.html');
    send(req, res, 200, await readFile(file), TYPES[extname(file)] ?? 'application/octet-stream');
  } catch (err) {
    // 501 : le faux serveur ne connaît pas cette requête ; les tests échouent en le signalant
    send(req, res, 501, JSON.stringify({ message: String(err.message ?? err) }), 'application/json');
  }
}).listen(PORT, 'localhost', () => console.log(`Site de test : http://localhost:${PORT}`));
