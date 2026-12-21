import { expect, Role, test } from './fixtures';

// Cohérence des pages, dans chaque navigateur et sur téléphone :
// rien ne dépasse, et tous les boutons d'une même famille se ressemblent.
const PAGES: [string, Role, string][] = [
  ['accueil membre', 'membre', '/'],
  ['accueil admin', 'admin', '/'],
  ['liste', 'membre', '/list/p-hugo'],
  ['sa liste', 'membre', '/list/p-lucie'],
  ['compte', 'membre', '/account'],
  ['compte admin', 'admin', '/account'],
  ['achats', 'membre', '/purchases'],
  ['historique', 'admin', '/history'],
];

for (const [name, role, path] of PAGES) {
  test(`${name} : mise en page`, async ({ page, openAs }) => {
    await openAs(role, path);

    const report = await page.evaluate(() => {
      const visible = [...document.querySelectorAll<HTMLElement>('main *, .user-bar *')].filter(
        (el) => el.checkVisibility() && el.getBoundingClientRect().width > 0,
      );
      const label = (el: HTMLElement) =>
        `${el.tagName.toLowerCase()}.${el.className} « ${el.textContent?.trim().slice(0, 30)} »`;
      const width = document.documentElement.clientWidth;
      const buttons = visible.filter((el) =>
        el.matches('.btn-save, .btn-cancel, .btn-icon-text, .btn-trash, .bar-btn, .btn-year'),
      );
      return {
        pageOverflow: document.documentElement.scrollWidth - width,
        outside: visible
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.left < -1 || r.right > width + 1;
          })
          .map(label),
        // Texte plus large que son bouton
        clipped: buttons.filter((el) => el.scrollWidth > el.clientWidth + 1).map(label),
        styles: [
          ...new Set(
            buttons.map((el) => {
              const s = getComputedStyle(el);
              return `${s.fontFamily} | ${s.borderRadius} | ${s.fontWeight === '700' ? '600' : s.fontWeight}`;
            }),
          ),
        ],
      };
    });

    expect(report.pageOverflow, 'défilement horizontal').toBeLessThanOrEqual(0);
    expect(report.outside, "éléments hors de l'écran").toEqual([]);
    expect(report.clipped, 'boutons au texte coupé').toEqual([]);
    expect(report.styles.length, `styles de boutons : ${report.styles.join(' / ')}`).toBeLessThanOrEqual(1);
  });
}

test('connexion : les liens sont faciles à toucher', async ({ page }) => {
  await page.goto('/login');
  const box = async (name: string) => (await page.getByRole('button', { name }).boundingBox())!;
  const forgot = await box('Mot de passe oublié ?');
  const field = (await page.locator('#password').boundingBox())!;
  const submit = await box('Se connecter');
  expect(forgot.height).toBeGreaterThanOrEqual(48);
  expect(forgot.y, 'sous le champ').toBeGreaterThanOrEqual(field.y + field.height - 0.5);
  expect(forgot.y + forgot.height, 'au-dessus du bouton').toBeLessThanOrEqual(submit.y + 0.5);

  await page.getByRole('button', { name: 'Mot de passe oublié ?' }).click();
  expect((await box('Retour à la connexion')).height).toBeGreaterThanOrEqual(48);
});

test('le titre de l’accueil et ses emojis tiennent sur une ligne', async ({ page, openAs }) => {
  await openAs('membre', '/');
  const title = page.locator('h1');
  expect((await title.boundingBox())!.height).toBeLessThan(60);
  expect(await title.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});

test('téléphone : plusieurs profils et le premier cadeau visibles sans trop défiler', async ({ page, openAs }) => {
  const { width, height } = page.viewportSize()!;
  test.skip(width > 600);
  await openAs('membre', '/');
  const [first, second] = await page.locator('.card.profile').all();
  expect((await second.boundingBox())!.y, 'côte à côte').toBe((await first.boundingBox())!.y);
  await openAs('membre', '/list/p-hugo');
  expect((await page.locator('.add-gift-card').boundingBox())!.height).toBeLessThan(80);
  const gift = page.locator('.gift-card:not(.add-gift-card)').first();
  expect((await gift.boundingBox())!.y).toBeLessThan(height + 60);
});

test('le champ de recherche affiche tout son texte', async ({ page, openAs }) => {
  await openAs('membre', '/list/p-hugo');
  const box = (await page.getByLabel('Rechercher un cadeau').boundingBox())!;
  expect(box.width).toBeGreaterThan(300);
});

test('les fenêtres tiennent dans l’écran', async ({ page, openAs }) => {
  await openAs('membre', '/list/p-hugo');
  const size = page.viewportSize()!;
  const dialog = page.locator('dialog[open]');

  for (const [open, close] of [
    ['Ajouter une idée', 'Annuler'],
    ['Casque de vélo', 'Fermer'],
  ]) {
    await page.getByRole('button', { name: open }).click();
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    expect(box.height).toBeLessThanOrEqual(size.height);
    if (open === 'Casque de vélo') {
      const photo = (await dialog.locator('.details-image-container').boundingBox())!;
      expect(photo.height, 'photo visible').toBeGreaterThan(150);
    }
    await dialog.getByRole('button', { name: close }).click();
    await expect(dialog).toHaveCount(0);
  }
});
