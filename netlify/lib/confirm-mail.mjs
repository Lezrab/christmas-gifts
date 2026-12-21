// Note dans l'historique du site qu'un mail est parti (ou pas).
// token : jeton du mail, reçu de Supabase dans le webhook (voir confirm_mail dans
// supabase/migrations/20261221_notifications_mail_2.sql).
// Un souci ici ne change rien à l'envoi du mail : il est seulement signalé dans les logs.
export async function confirmMail(token, ok, error = null) {
  const { SUPABASE_URL: url, SUPABASE_KEY: key } = process.env;
  if (!token || !url || !key) return;
  try {
    const res = await fetch(`${url}/rest/v1/rpc/confirm_mail`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: token, p_ok: ok, p_error: error }),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) console.error('Historique du mail KO :', res.status, await res.text());
  } catch (err) {
    console.error('Historique du mail KO :', err);
  }
}
