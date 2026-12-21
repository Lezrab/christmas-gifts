// Après « ng build » (postbuild) : la page ouvre la connexion à Supabase sans attendre le JavaScript.
// L'adresse vient des variables Netlify, elle n'est donc pas écrite dans src/index.html.
const fs = require('fs');
const path = require('path');

const { outputPath } = require('./angular.json').projects['christmas-gifts'].architect.build.options;
const base = typeof outputPath === 'string' ? outputPath : (outputPath?.base ?? 'dist/christmas-gifts');
const file = path.join(__dirname, base, 'browser', 'index.html');

if (!process.env.SUPABASE_URL) {
  console.log('Preconnect : SUPABASE_URL absente, rien à faire.');
} else if (!fs.existsSync(file)) {
  console.warn(`Preconnect : ${file} introuvable, page laissée telle quelle.`);
} else {
  const { origin } = new URL(process.env.SUPABASE_URL);
  const link = `<link rel="preconnect" href="${origin}" crossorigin>`;
  const html = fs.readFileSync(file, 'utf8');
  if (!html.includes(link)) fs.writeFileSync(file, html.replace('<meta charset="utf-8">', `$&\n  ${link}`));
  console.log('Preconnect : connexion anticipée à Supabase ajoutée.');
}
