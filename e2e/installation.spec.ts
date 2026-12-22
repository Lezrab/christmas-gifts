import { Page } from '@playwright/test';
import { expect, test } from './fixtures';

test.use({ installBanner: true });

const banner = (page: Page) => page.getByRole('region', { name: 'Installer l’application' });

// Le navigateur de test n'envoie pas cet événement : on l'imite
const offerInstall = (page: Page, outcome: 'accepted' | 'dismissed') =>
  page.evaluate((outcome) => {
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: async () => void ((window as any).prompted = true),
      userChoice: Promise.resolve({ outcome }),
    });
    window.dispatchEvent(event);
  }, outcome);

test('Android : le bouton ouvre la fenêtre d’installation, un refus est retenu', async ({ page, openAs }, { project }) => {
  test.skip(project.name !== 'android');
  await openAs('membre', '/');
  await expect(banner(page)).toHaveCount(0); // Rien tant que le navigateur ne le permet pas
  await offerInstall(page, 'dismissed');
  await banner(page).getByRole('button', { name: 'Installer' }).click();
  expect(await page.evaluate(() => (window as any).prompted)).toBe(true);
  await expect(banner(page)).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Idées Cadeaux' })).toBeVisible();
  await offerInstall(page, 'accepted');
  await expect(banner(page)).toHaveCount(0);
  // Toujours possible depuis Mon compte
  await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('menuitem', { name: 'Mon compte' }).click();
  await expect(page.getByRole('button', { name: 'Installer l’application' })).toBeVisible();
});

test('iPhone : explique comment faire, seulement sur l’accueil', async ({ page, openAs }, { project }) => {
  test.skip(project.name !== 'iphone');
  await openAs('membre', '/list/p-hugo');
  await expect(banner(page)).toHaveCount(0);
  await page.goto('/');
  await expect(banner(page)).toContainText('Sur l’écran d’accueil');
  const box = (await banner(page).boundingBox())!;
  const screen = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(screen.width);
  expect(box.y + box.height).toBeLessThanOrEqual(screen.height);

  await banner(page).getByRole('button', { name: 'Non merci' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Idées Cadeaux' })).toBeVisible();
  await expect(banner(page)).toHaveCount(0);
});

test('ordinateur : pas de bandeau', async ({ page, openAs }, { project }) => {
  test.skip(project.name !== 'chrome');
  await openAs('membre', '/');
  await offerInstall(page, 'accepted');
  await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('menuitem', { name: 'Mon compte' }).click();
  await expect(page.getByRole('button', { name: 'Installer l’application' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Idées Cadeaux' })).toBeVisible();
  await expect(banner(page)).toHaveCount(0);
});
