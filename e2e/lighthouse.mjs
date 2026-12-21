// Mesure Lighthouse (mobile) des pages principales, sur le site de test (npm run lighthouse).
// Échoue sous 100 en accessibilité, bonnes pratiques et SEO, ou sous 90 en performance
// (la performance varie un peu d'une machine et d'une mesure à l'autre).
import { chromium } from '@playwright/test';
import lighthouse from 'lighthouse';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { SESSION_KEY, session, users } from './mock-data.mjs';

const SITE = 'http://localhost:4210';
const PORT = 9333;
const MINIMUM = { performance: 90, accessibility: 100, 'best-practices': 100, seo: 100 };
// /list, /account et /history sont volontairement exclus des moteurs (robots.txt) : pas de note SEO
const PAGES = [
  ['connexion', '/login', null, true],
  ['accueil', '/', users.member, true],
  ['liste', '/list/p-hugo', users.member, false],
  ['historique', '/history', users.admin, false],
];

const server = spawn(process.execPath, ['e2e/server.mjs'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((resolve, reject) => {
  server.stdout.once('data', resolve);
  server.once('exit', () => reject(new Error('Le serveur de test n’a pas démarré (port 4210 occupé ?)')));
});

const browser = await chromium.launchPersistentContext('', {
  args: [`--remote-debugging-port=${PORT}`],
});
let failed = false;
try {
  await mkdir('lighthouse', { recursive: true });
  for (const [name, path, user, seo] of PAGES) {
    const page = await browser.newPage();
    await page.goto(`${SITE}/robots.txt`);
    await page.evaluate(
      ([key, value]) => {
        localStorage.clear();
        if (value) localStorage.setItem(key, value);
      },
      [SESSION_KEY, user && JSON.stringify(session(user))],
    );
    await page.close();

    const categories = Object.keys(MINIMUM).filter((c) => seo || c !== 'seo');
    const result = await lighthouse(SITE + path, {
      port: PORT,
      output: 'html',
      onlyCategories: categories,
      disableStorageReset: true, // Garde la session
    });
    await writeFile(`lighthouse/${name}.html`, result.report);

    const { lhr } = result;
    if (new URL(lhr.finalDisplayedUrl).pathname !== path) throw new Error(`${name} : redirigé vers ${lhr.finalDisplayedUrl}`);
    const scores = categories.map((c) => [c, Math.round(lhr.categories[c].score * 100)]);
    console.log(name.padEnd(11), scores.map(([c, s]) => `${c} ${s}`).join('   '));
    for (const [category, score] of scores) {
      if (score >= MINIMUM[category]) continue;
      failed = true;
      for (const { id, weight } of lhr.categories[category].auditRefs) {
        const audit = lhr.audits[id];
        if (weight && audit.score !== null && audit.score < 0.9) {
          console.log(`   ✗ ${category} : ${audit.title} ${audit.displayValue ?? ''}`);
        }
      }
    }
  }
} finally {
  await browser.close();
  server.kill();
}
console.log('Rapports détaillés : dossier lighthouse/');
process.exitCode = failed ? 1 : 0;
