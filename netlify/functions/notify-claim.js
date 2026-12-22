// netlify/functions/notify-claim.js
// Appelée par un Database Webhook Supabase à chaque nouvelle demande de profil
// (INSERT sur public.profile_claims) : envoie un mail à l'admin via Resend.
//
// Variables d'environnement Netlify :
//   WEBHOOK_SECRET  : secret partagé, envoyé par Supabase dans l'en-tête x-webhook-secret
//   RESEND_API_KEY  : clé d'API Resend (https://resend.com)
//   ADMIN_EMAIL     : destinataire(s), séparés par des virgules
//   MAIL_FROM       : expéditeur (optionnel, défaut : onboarding@resend.dev)
//   SITE_URL        : adresse du site dans le mail (optionnel, voir lib/site-url.mjs)

import { confirmMail } from '../lib/confirm-mail.mjs';
import { siteUrl } from '../lib/site-url.mjs';

const escapeHtml = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

export default async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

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

  const claim = payload?.record;
  if (payload?.type !== 'INSERT' || payload?.table !== 'profile_claims' || !claim) {
    return new Response('ignored');
  }

  // Clé nettoyée : espaces, retours à la ligne et guillemets collés par erreur dans Netlify
  const apiKey = (process.env.RESEND_API_KEY ?? '').trim().replace(/^["']+|["']+$/g, '').trim();

  // Configuration manquante : on le dit clairement (visible dans net._http_response côté Supabase)
  const recipients = (process.env.ADMIN_EMAIL ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!apiKey || recipients.length === 0) {
    const missing = [!apiKey && 'RESEND_API_KEY', !recipients.length && 'ADMIN_EMAIL']
      .filter(Boolean)
      .join(', ');
    console.error('Variables manquantes :', missing);
    await confirmMail(claim.mail_token, false, `Variables Netlify manquantes : ${missing}`);
    return new Response(`Variables Netlify manquantes : ${missing}`, { status: 500 });
  }

  const profileName = escapeHtml(claim.profile_name ?? 'un profil');
  const email = escapeHtml(claim.email ?? 'adresse inconnue');

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      // Un webhook rejoué n'envoie pas deux fois le même mail
      ...(claim.id && { 'Idempotency-Key': `profile-claim-${claim.id}` }),
    },
    body: JSON.stringify({
      from: process.env.MAIL_FROM || 'Idées Cadeaux <onboarding@resend.dev>',
      to: recipients,
      subject: `Nouvelle demande de profil : ${claim.profile_name ?? ''}`,
      html: `
        <p>Bonjour,</p>
        <p><strong>${email}</strong> demande à être associé(e) au profil <strong>${profileName}</strong>.</p>
        <p>Si ce n'est pas la bonne personne, refuse la demande : elle n'aura accès à rien.</p>
        <p><a href="${escapeHtml(siteUrl())}/">Ouvrir le site pour accepter ou refuser</a></p>
      `,
    }),
  });

  if (!res.ok) {
    // On renvoie la raison donnée par Resend (sans la clé) pour faciliter le diagnostic
    const reason = await res.text();
    console.error('Envoi du mail KO :', res.status, reason);
    if (res.status === 401 || res.status === 403) {
      // Rien de la clé elle-même dans le journal
      console.error('Resend refuse l’envoi : vérifier RESEND_API_KEY dans Netlify et le domaine de MAIL_FROM.');
    }
    await confirmMail(claim.mail_token, false, `Resend ${res.status} : ${reason}`);
    return new Response(`Resend ${res.status} : ${reason}`, { status: 502 });
  }

  await confirmMail(claim.mail_token, true);
  return new Response('ok');
};
