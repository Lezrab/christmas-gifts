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
