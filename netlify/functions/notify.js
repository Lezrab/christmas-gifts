// netlify/functions/notify.js
// Appelée par un Database Webhook Supabase à chaque INSERT sur public.notifications :
//   - digest          : le récapitulatif du jour et rappels d'anniversaire, un mail par abonné
//   - profile_created : prévient l'admin
//   - claim_approved  : prévient la personne dont la demande de profil est acceptée
// Les destinataires sont choisis par la base (jamais le titulaire d'une liste),
// voir supabase/migrations/20261222_anniversaires_achats.sql.
//
// Variables d'environnement Netlify (les mêmes que notify-claim) :
//   WEBHOOK_SECRET, RESEND_API_KEY, ADMIN_EMAIL, MAIL_FROM
//   SUPABASE_URL, SUPABASE_KEY : pour noter l'envoi dans l'historique

import { confirmMail } from '../lib/confirm-mail.mjs';
import { siteUrl } from '../lib/site-url.mjs';

const escapeHtml = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

const listUrl = (memberId) => escapeHtml(`${siteUrl()}/list/${encodeURIComponent(memberId ?? '')}`);
const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;

// Une ligne du récapitulatif (valeurs déjà échappées : ce sont des textes saisis par les membres)
const LINES = {
  gift_created: (actor, gift) => `💡 <strong>${actor}</strong> a ajouté « ${gift} »`,
  purchased: (actor, gift) => `🛍️ <strong>${actor}</strong> a marqué « ${gift} » comme acheté`,
  contribution: (actor, gift) => `👥 <strong>${actor}</strong> participe à « ${gift} »`,
  // Quelques exemplaires d'une idée en plusieurs exemplaires (content : combien)
  units: (actor, gift, content) =>
    `🛍️ <strong>${actor}</strong> a acheté ${plural(Number(content) || 1, 'exemplaire')} de « ${gift} »`,
  comment: (actor, gift, content) =>
    `💬 <strong>${actor}</strong> a commenté « ${gift} » : <em style="white-space:pre-wrap">${content}</em>`,
};

// 18.5 → « 18,50 € », 45 → « 45 € » (comme sur le site)
const euros = (n) =>
  `${Number(n).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(',00', '')} €`;

// Rappel d'anniversaire : la date et les idées pas encore achetées
function birthdaySection({ member_id, member_name, birthday, days, count, gifts }) {
  const date = new Date(`${birthday}T12:00:00Z`).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  const ideas = gifts
    .map((g) => `<li style="margin:4px 0">🎁 ${escapeHtml(g.title)}${g.price ? ` (${euros(g.price)})` : ''}</li>`)
    .join('');
  const more = count - gifts.length;
  return `<h2 style="font-size:17px;margin:20px 0 6px">🎂 Anniversaire de <a href="${listUrl(member_id)}">${escapeHtml(member_name)}</a> le ${date}, dans ${plural(days, 'jour')}</h2>
    ${
      count
        ? `<p style="margin:0 0 4px">Pas encore acheté :</p><ul style="margin:0;padding-left:0;list-style:none">${ideas}</ul>`
        : '<p style="margin:0">Il ne reste aucune idée à acheter sur sa liste : tu peux en proposer une.</p>'
    }
    ${more > 0 ? `<p style="margin:4px 0">… et ${plural(more, 'autre')} sur sa liste</p>` : ''}`;
}

function digestSubject(items, lists, birthdays) {
  const news = `${plural(items.length, 'nouveauté')} sur ${plural(lists.size, 'liste')}`;
  if (birthdays.length === 0) return `Idées cadeaux : ${news}`;
  const [first] = birthdays;
  const title =
    birthdays.length === 1
      ? `🎂 Anniversaire de ${first.member_name} dans ${plural(first.days, 'jour')}`
      : `🎂 ${birthdays.length} anniversaires approchent`;
  return items.length ? `${title}, et ${news}` : title;
}

function digestMail({ email, items: allItems, birthdays = [] }) {
  // Ligne d'un type inconnu (base mise à jour avant le site) : ignorée plutôt que tout le mail perdu
  const items = allItems.filter((item) => LINES[item.kind]);
  const lists = new Map();
  for (const item of items) {
    lists.set(item.member_id, [...(lists.get(item.member_id) ?? []), item]);
  }
  const sections = [...lists].map(([memberId, rows]) => {
    const lines = rows
      .map((r) => LINES[r.kind](escapeHtml(r.actor_name), escapeHtml(r.gift_title), escapeHtml(r.content)))
      .map((line) => `<li style="margin:4px 0">${line}</li>`)
      .join('');
    return `<h2 style="font-size:17px;margin:20px 0 6px">Liste de <a href="${listUrl(memberId)}">${escapeHtml(rows[0].member_name)}</a></h2>
      <ul style="margin:0;padding-left:0;list-style:none">${lines}</ul>`;
  });
  return {
    to: email,
    subject: digestSubject(items, lists, birthdays),
    html: `${birthdays.map(birthdaySection).join('')}
      ${items.length ? `<p>Voici ce qui a bougé sur les listes que tu suis :</p>${sections.join('')}` : ''}
      <p style="color:#5a6672;font-size:13px;margin-top:24px">Un seul mail par jour, et seulement s'il y a du nouveau.
      <a href="${escapeHtml(siteUrl())}/account">Gérer mes abonnements</a></p>`,
    headers: { 'List-Unsubscribe': `<${siteUrl()}/account>` },
  };
}

// Mails à envoyer pour chaque type de notification
const MAILS = {
  digest: ({ data }) => (data?.mails ?? []).map(digestMail),
  profile_created: ({ data }) =>
    (process.env.ADMIN_EMAIL ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((to) => ({
        to,
        subject: `Nouveau profil : ${data.member_name}`,
        html: `<p><strong>${escapeHtml(data.actor_name)}</strong> a créé le profil <strong>${escapeHtml(data.member_name)}</strong>.</p>
          <p><a href="${listUrl(data.member_id)}">Voir la liste</a></p>`,
      })),
  claim_approved: ({ data, recipients }) =>
    (recipients ?? []).map((to) => ({
      to,
      subject: 'Ta demande de profil est acceptée',
      html: `<p>Ton compte est maintenant associé au profil <strong>${escapeHtml(data.member_name)}</strong>. Tu peux ajouter tes idées et participer aux cadeaux des autres.</p>
        <p><a href="${listUrl(data.member_id)}">Voir ma liste</a></p>`,
    })),
};

export default async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const secret = process.env.WEBHOOK_SECRET;
  if (!secret || req.headers.get('x-webhook-secret') !== secret) {
    return new Response('Unauthorized', { status: 401 });
  }

  let payload;
  try {
    payload = await req.json();
  } catch {
    return new Response('Bad request', { status: 400 });
  }

  const record = payload?.record;
  const build = Object.hasOwn(MAILS, record?.kind ?? '') ? MAILS[record.kind] : null;
  if (payload?.type !== 'INSERT' || payload?.table !== 'notifications' || !build) {
    return new Response('ignored');
  }

  const mails = build(record);
  if (mails.length === 0) {
    if (record.kind === 'profile_created') {
      await confirmMail(record.mail_token, false, 'Variable Netlify manquante : ADMIN_EMAIL');
    }
    return new Response('no recipient');
  }

  const apiKey = (process.env.RESEND_API_KEY ?? '').trim().replace(/^["']+|["']+$/g, '').trim();
  if (!apiKey || !process.env.MAIL_FROM) {
    const reason = 'Variables Netlify manquantes : RESEND_API_KEY ou MAIL_FROM';
    console.error(reason);
    await confirmMail(record.mail_token, false, reason);
    return new Response(reason, { status: 500 });
  }

  // Un mail par personne : personne ne voit l'adresse des autres. 100 mails maximum par appel.
  const emails = mails.map((mail) => ({
    ...mail,
    from: process.env.MAIL_FROM,
    to: [mail.to],
    subject: mail.subject.replace(/\s+/g, ' '),
  }));
  for (let i = 0; i < emails.length; i += 100) {
    const res = await fetch('https://api.resend.com/emails/batch', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        // Un webhook rejoué n'envoie pas deux fois le même mail
        'Idempotency-Key': `notification-${record.id}-${i}`,
      },
      body: JSON.stringify(emails.slice(i, i + 100)),
    });
    if (!res.ok) {
      const reason = await res.text();
      console.error('Envoi des mails KO :', res.status, reason);
      await confirmMail(record.mail_token, false, `Resend ${res.status} : ${reason}`);
      return new Response(`Resend ${res.status} : ${reason}`, { status: 502 });
    }
  }
  await confirmMail(record.mail_token, true);
  return new Response('ok');
};
