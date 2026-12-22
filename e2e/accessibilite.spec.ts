import AxeBuilder from '@axe-core/playwright';
import { Page } from '@playwright/test';
import { expect, Role, settled, test } from './fixtures';

// Une date par thème saisonnier (voir src/app/theme.ts)
const THEMES: Record<string, string> = {
  classic: '2026-09-15T12:00:00Z',
  newyear: '2026-01-03T12:00:00Z',
  valentine: '2026-02-10T12:00:00Z',
  easter: '2026-04-03T12:00:00Z',
  spring: '2026-05-10T12:00:00Z',
  summer: '2026-07-20T12:00:00Z',
  halloween: '2026-10-20T12:00:00Z',
  christmas: '2026-12-10T12:00:00Z',
};

const PAGES: [string, Role, string][] = [
  ['accueil', 'admin', '/'],
  ['liste', 'membre', '/list/p-hugo'],
  ['historique', 'admin', '/history'],
  ['compte', 'membre', '/account'],
  ['achats', 'membre', '/purchases'],
];

async function check(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const summary = violations.flatMap((v) =>
    v.nodes.map((n) => `${v.id} : ${n.target.join(' ')} — ${n.any[0]?.message ?? v.help}`),
  );
  expect([...new Set(summary)]).toEqual([]);
}

for (const [theme, date] of Object.entries(THEMES)) {
  for (const [name, role, path] of PAGES) {
    test(`${name}, thème ${theme}`, async ({ page, openAs }) => {
      await openAs(role, path, date);
      await expect(page.locator('body')).toHaveClass(theme === 'classic' ? '' : `theme-${theme}`);
      await check(page);
    });
  }
}

// Couleurs identiques dans tous les navigateurs : un seul suffit pour les contrastes
for (const [theme, date] of Object.entries(THEMES)) {
  test(`mode sombre, thème ${theme}`, async ({ page, openAs }, { project }) => {
    test.skip(project.name !== 'chrome');
    test.slow();
    await page.emulateMedia({ colorScheme: 'dark' });
    for (const [, role, path] of PAGES) {
      await openAs(role, path, date);
      await expect(page.locator('html')).toHaveClass(/dark/);
      await check(page);
    }
  });
}

test('mode sombre : connexion et fenêtres', async ({ page, openAs }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/login');
  await settled(page);
  await check(page);
  await openAs('membre', '/list/p-hugo');
  await page.getByRole('button', { name: 'Casque de vélo' }).click();
  await expect(page.getByText('Je l’ai vu en promo !')).toBeVisible();
  await check(page);
  await page.getByRole('button', { name: 'Fermer' }).click();
  await page.getByRole('button', { name: 'Ajouter une idée' }).click();
  await check(page);
});

test('compte admin', async ({ page, openAs }) => {
  await openAs('admin', '/account');
  await check(page);
});

test('« Voir comme » un autre profil, en lecture seule', async ({ page, openAs }) => {
  await openAs('admin', '/');
  await page.getByRole('button', { name: 'Voir comme Lucie' }).first().click();
  const leave = page.getByRole('button', { name: 'Quitter la vue de Lucie' });
  await expect(leave).toBeVisible();
  await expect(leave.locator('.name-avatar')).toBeVisible();
  await settled(page);
  await expect(page.getByRole('button', { name: /^Voir comme/ })).toHaveCount(0);
  await check(page);

  await page.goto('/list/p-hugo'); // Gardé en changeant de page
  await settled(page);
  await expect(page.getByRole('button', { name: 'Ajouter une idée' })).toHaveCount(0);
  await check(page);
  await page.getByRole('button', { name: 'Casque de vélo' }).click();
  await expect(page.getByText('Je l’ai vu en promo !')).toBeVisible();
  await expect(page.getByLabel('Écrire un commentaire')).toHaveCount(0);
  await check(page);
  await page.getByRole('button', { name: 'Fermer' }).click();

  await leave.click();
  await expect(page.getByRole('button', { name: 'Voir comme Lucie' }).first()).toBeVisible();
});

test('connexion', async ({ page }) => {
  await page.goto('/login');
  await settled(page);
  await check(page);
});

test('connexion par code', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('lucie@example.test');
  await check(page);
  await page.getByRole('button', { name: 'J\'ai déjà un code' }).click();
  await check(page);
});

test('fenêtres de cadeau', async ({ page, openAs }) => {
  await openAs('membre', '/list/p-hugo');
  await page.getByRole('button', { name: 'Casque de vélo' }).click();
  await expect(page.getByText('Je l’ai vu en promo !')).toBeVisible();
  await check(page);
  await page.getByRole('button', { name: 'Fermer' }).click();
  await page.getByRole('button', { name: 'Ajouter une idée' }).click();
  await check(page);
});

test('fenêtres de profil et de groupes', async ({ page, openAs }) => {
  await openAs('admin', '/');
  await page.getByRole('button', { name: 'Modifier le profil de Hugo' }).first().click();
  await check(page);
  await page.getByRole('button', { name: 'Annuler' }).click();
  await page.getByRole('button', { name: '👥 Groupes' }).click();
  await check(page);
});
