const fs = require('fs');
const path = require('path');

// On cible le fichier de prod
const targetPath = path.join(__dirname, './src/environments/environment.ts');

// Thème : 'auto' (selon la date) par défaut, ou forcé via SITE_THEME=christmas, spring...
// La liste vient de src/app/theme.ts : un thème ajouté au site est accepté ici sans rien changer.
const themeFile = fs.readFileSync(path.join(__dirname, 'src/app/theme.ts'), 'utf8');
const themeList = themeFile.match(/export const THEMES: Theme\[\] = \[([^\]]*)\]/);
if (!themeList) throw new Error('Liste THEMES introuvable dans src/app/theme.ts');
const themes = ['auto', ...[...themeList[1].matchAll(/'(\w+)'/g)].map((m) => m[1])];
const theme = themes.includes(process.env.SITE_THEME) ? process.env.SITE_THEME : 'auto';

const envConfigFile = `import { ThemeSetting } from '../app/theme';

export const environment = {
  production: true,
  supabaseUrl: '${process.env.SUPABASE_URL}',
  supabaseKey: '${process.env.SUPABASE_KEY}',
  // LINK_PREVIEW_KEY n'est plus injectée ici : elle reste côté serveur (netlify/functions/link-preview.js)
  turnstileSiteKey: '${process.env.TURNSTILE_SITE_KEY ?? ''}',
  theme: '${theme}' as ThemeSetting,
};
`;

fs.writeFileSync(targetPath, envConfigFile);
console.log('Environnement de prod généré avec succès.');
