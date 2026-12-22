import { expect, Role, test } from './fixtures';

// Cohérence des pages, dans chaque navigateur et sur téléphone :
// rien ne dépasse, et tous les boutons d'une même famille se ressemblent.
// Dernier élément : profil regardé avec « Voir comme »
const PAGES: [string, Role, string, string?][] = [
  ['accueil membre', 'membre', '/'],
  ['accueil admin', 'admin', '/'],
  ['liste', 'membre', '/list/p-hugo'],
  ['sa liste', 'membre', '/list/p-lucie'],
  ['compte', 'membre', '/account'],
  ['compte admin', 'admin', '/account'],
  ['achats', 'membre', '/purchases'],
  ['historique', 'admin', '/history'],
  ['« Voir comme » un nom long, accueil', 'admin', '/', 'p-anne'],
  ['« Voir comme » un nom long, liste', 'admin', '/list/p-anne', 'p-anne'],
];

for (const [name, role, path, preview] of PAGES) {
  test(`${name} : mise en page`, async ({ page, openAs }) => {
    if (preview) await page.addInitScript((id) => sessionStorage.setItem('previewProfileId', id), preview);
    await openAs(role, path);
    await expect(page.locator('.bar-preview')).toHaveCount(preview ? 1 : 0);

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
  const height = async (name: string) => (await page.getByRole('button', { name }).boundingBox())!.height;
  await page.getByLabel('Email').fill('lucie@example.test');
  expect(await height('J\'ai déjà un code')).toBeGreaterThanOrEqual(48);
  await page.getByRole('button', { name: 'J\'ai déjà un code' }).click();
  expect(await height('Renvoyer un code')).toBeGreaterThanOrEqual(48);
  expect(await height('Changer d\'adresse')).toBeGreaterThanOrEqual(48);
});

test('connexion : la carte ne bouge pas quand son contenu change', async ({ page }) => {
  await page.goto('/login');
  const top = async () => (await page.locator('.auth-card').boundingBox())!.y;
  const before = await top();
  await page.getByLabel('Email').fill('lucie@example.test');
  expect(await top()).toBe(before);
  await page.getByRole('button', { name: 'J\'ai déjà un code' }).click();
  await expect(page.getByLabel('Code reçu par mail')).toBeVisible();
  expect(await page.evaluate(() => document.querySelector('.auth-card')!.getBoundingClientRect().top + scrollY)).toBe(before);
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

test('aucune fenêtre ne défile de côté', async ({ page, openAs }) => {
  const dialog = page.locator('dialog[open]');
  const tooWide = () =>
    dialog.locator('.modal-content').evaluate((content) => {
      const right = content.getBoundingClientRect().right;
      return {
        overflow: content.scrollWidth - content.clientWidth,
        culprits: [...content.querySelectorAll<HTMLElement>('*')]
          .filter((el) => el.getBoundingClientRect().right > right + 1)
          .map((el) => `${el.tagName.toLowerCase()}.${el.className}`),
      };
    });
  const check = async (open: () => Promise<void>) => {
    await open();
    expect(await tooWide()).toEqual({ overflow: 0, culprits: [] });
    await dialog.getByRole('button', { name: 'Fermer', exact: true }).click();
  };

  await openAs('membre', '/list/p-hugo');
  await check(async () => {
    await page.getByRole('button', { name: 'Ajouter une idée' }).click();
    const photo = (await dialog.locator('.image-preview-wrapper').boundingBox())!;
    expect(photo.height, 'cadre de la photo pas écrasé').toBeGreaterThan(150);
  });
  await check(() => page.getByRole('button', { name: 'Casque de vélo' }).click());
  await openAs('admin', '/');
  await check(async () => {
    await page.getByRole('button', { name: /^Modifier le profil de / }).first().click();
    const photo = (await dialog.locator('.avatar-preview').boundingBox())!;
    expect(photo.height, 'photo du profil pas écrasée').toBeGreaterThan(130);
  });
  await check(() => page.getByRole('button', { name: 'Groupes' }).click());
});

test('un clic à côté d’une fenêtre ne la ferme pas : la saisie est gardée', async ({ page, openAs }) => {
  await openAs('membre', '/list/p-hugo');
  const dialog = page.locator('dialog[open]');
  await page.getByRole('button', { name: 'Ajouter une idée' }).click();
  await dialog.getByLabel(/^Titre/).fill('Gants en laine');
  await page.mouse.click(5, 5); // Sur le fond assombri, hors de la fenêtre
  await expect(dialog).toHaveCount(1);
  await expect(dialog.getByLabel(/^Titre/)).toHaveValue('Gants en laine');
});

test('la croix ferme une fenêtre sans avoir à descendre', async ({ page, openAs }) => {
  await openAs('membre', '/list/p-hugo');
  const dialog = page.locator('dialog[open]');
  for (const open of ['Casque de vélo', 'Ajouter une idée']) {
    await page.getByRole('button', { name: open }).click();
    // La croix ne passe pas sur la photo (ni sur son cadre)
    const overlap = await dialog.evaluate((modal) => {
      const cross = modal.querySelector('.modal-close')!.getBoundingClientRect();
      const photo = modal.querySelector('.details-image-container, .image-preview-wrapper')?.getBoundingClientRect();
      return photo ? cross.bottom - photo.top : -1;
    });
    expect(overlap, 'la croix déborde sur la photo').toBeLessThanOrEqual(0);
    await dialog.locator('.modal-content').evaluate((content) => content.scrollTo(0, content.scrollHeight));
    const cross = dialog.getByRole('button', { name: 'Fermer', exact: true });
    // La croix ne passe pas sur la barre de défilement
    const gap = await dialog.locator('.modal-content').evaluate((content: HTMLElement) => {
      const scrollbar = content.offsetWidth - content.clientWidth;
      const crossRight = content.parentElement!.querySelector('.modal-close')!.getBoundingClientRect().right;
      return content.getBoundingClientRect().right - scrollbar - crossRight;
    });
    expect(gap, 'espace entre la croix et la barre de défilement').toBeGreaterThanOrEqual(2);
    await expect(cross).toBeInViewport({ ratio: 1 });
    await cross.click();
    await expect(dialog).toHaveCount(0);
  }
});
