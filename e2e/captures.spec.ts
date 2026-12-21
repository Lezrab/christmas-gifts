import { expect, Role, settled, test } from './fixtures';

// Captures comparées pixel par pixel à celles du dossier e2e/captures (en local seulement).
// Après un changement voulu : npm run e2e:update, puis relire les images modifiées.
const PAGES: [string, Role, string, string?][] = [
  ['accueil', 'membre', '/'],
  ['accueil-admin', 'admin', '/'],
  ['liste', 'membre', '/list/p-hugo'],
  ['compte', 'membre', '/account'],
  ['compte-admin', 'admin', '/account'],
  ['achats', 'membre', '/purchases'],
  ['liste-classique', 'membre', '/list/p-hugo', '2026-09-15T12:00:00Z'],
  ['accueil-printemps', 'membre', '/', '2026-05-10T12:00:00Z'],
  ['accueil-ete', 'membre', '/', '2026-07-20T12:00:00Z'],
];

for (const [name, role, path, date] of PAGES) {
  test(name, async ({ page, openAs }) => {
    await openAs(role, path, date);
    if (path === '/account') await expect(page.getByText('Notifications par mail')).toBeVisible();
    await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
  });
}

for (const [name, role, path, date] of PAGES.filter(([n]) => /^(accueil|liste|compte)(-ete|-printemps)?$/.test(n))) {
  test(`${name}, mode sombre`, async ({ page, openAs }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await openAs(role, path, date);
    if (path === '/account') await expect(page.getByText('Notifications par mail')).toBeVisible();
    await expect(page).toHaveScreenshot(`${name}-sombre.png`, { fullPage: true });
  });
}

test('connexion', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-10T12:00:00Z'));
  await page.goto('/login');
  await settled(page);
  await expect(page).toHaveScreenshot('connexion.png');
  await page.getByLabel('Email').fill('lucie@example.test');
  await page.getByRole('button', { name: 'J\'ai déjà un code' }).click();
  await expect(page.getByLabel('Code reçu par mail')).toBeFocused();
  await expect(page).toHaveScreenshot('connexion-code.png');
});

test('détails d’un cadeau', async ({ page, openAs }) => {
  await openAs('membre', '/list/p-hugo');
  await page.getByRole('button', { name: 'Casque de vélo' }).click();
  await expect(page.getByText('Je l’ai vu en promo !')).toBeVisible();
  await expect(page).toHaveScreenshot('details.png');
});
