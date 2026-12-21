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
];

for (const [name, role, path, date] of PAGES) {
  test(name, async ({ page, openAs }) => {
    await openAs(role, path, date);
    await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
  });
}

test('connexion', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-10T12:00:00Z'));
  await page.goto('/login');
  await settled(page);
  await expect(page).toHaveScreenshot('connexion.png');
});

test('détails d’un cadeau', async ({ page, openAs }) => {
  await openAs('membre', '/list/p-hugo');
  await page.getByRole('button', { name: 'Casque de vélo' }).click();
  await expect(page.getByText('Je l’ai vu en promo !')).toBeVisible();
  await expect(page).toHaveScreenshot('details.png');
});
