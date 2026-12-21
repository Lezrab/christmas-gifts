// netlify/functions/daily-recap.js
// Tâche planifiée : demande à la base de préparer le récapitulatif du jour.
// La base ajoute une ligne dans public.notifications, et le webhook appelle « notify », qui envoie
// les mails (voir supabase/migrations/20261221_recap_quotidien.sql).
//
// Deux passages, en heure UTC : 18 h à Paris tombe à 16 h l'été et 17 h l'hiver.
// La base ignore celui qui arrive avant 18 h, et n'envoie qu'un récapitulatif par jour.
export default async () => {
  const { SUPABASE_URL: url, SUPABASE_KEY: key } = process.env;
  const res = await fetch(`${url}/rest/v1/rpc/send_daily_recap`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: '{}',
  });
  if (!res.ok) {
    console.error('Récapitulatif KO :', res.status, await res.text());
    return new Response('error', { status: 500 });
  }
  return new Response('ok');
};

export const config = {
  schedule: '0 16,17 * * *',
};
