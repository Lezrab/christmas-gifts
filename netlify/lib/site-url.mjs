// Adresse du site dans les liens des mails.
//   SITE_URL : adresse à montrer (optionnel, à définir dans Netlify)
//   URL      : domaine principal, fourni automatiquement par Netlify
export const siteUrl = () => (process.env.SITE_URL?.trim() || process.env.URL || '').replace(/\/+$/, '');
