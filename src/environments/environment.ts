import { ThemeSetting } from '../app/theme';

export const environment = {
  production: true,
  supabaseUrl: '',
  supabaseKey: '',
  // Clé publique (site key) Cloudflare Turnstile ; vide = pas de captcha (développement)
  turnstileSiteKey: '',
  theme: 'auto' as ThemeSetting,
};
