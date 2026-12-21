import { ThemeSetting } from '../app/theme';

// Tests navigateur et Lighthouse : faux Supabase servi par e2e/server.mjs, jamais la vraie base
export const environment = {
  production: true,
  supabaseUrl: 'http://localhost:4210/supabase',
  supabaseKey: 'cle-de-test',
  turnstileSiteKey: '',
  theme: 'auto' as ThemeSetting,
};
