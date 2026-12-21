import { expect, test } from './fixtures';

// Le site installé comme une application (public/manifest.webmanifest et public/sw.js)
test.use({ serviceWorkers: 'allow' });

test('la fiche d’application et ses icônes sont valides', async ({ page, request }) => {
  await page.goto('/login');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = await (await request.get(`/${href}`)).json();
  expect(manifest).toMatchObject({ start_url: '/', display: 'standalone' });
  const icons = [...manifest.icons, { src: '/icons/apple-touch-icon.png', sizes: '180x180' }];
  for (const { src, sizes } of icons) {
    const png = await (await request.get(src)).body();
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, src).toBe(sizes);
  }
});

test('la barre du navigateur suit la couleur de la page', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/login');
  const same = () =>
    page.evaluate(
      () =>
        document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content ===
        getComputedStyle(document.body).backgroundColor,
    );
  await expect.poll(same).toBe(true);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect.poll(same).toBe(true);
});

test('sans connexion, une page l’explique ; rien d’autre n’est gardé', async ({ page, context }, { project }) => {
  test.skip(project.name !== 'chrome', 'Service worker : pris en charge par Playwright dans Chrome seulement');
  await page.goto('/login');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const cached = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys())
      for (const req of await (await caches.open(name)).keys()) urls.push(new URL(req.url).pathname);
    return urls;
  });
  expect(cached).toEqual(['/offline.html']);

  await context.setOffline(true);
  await page.goto('/list/p-hugo');
  await expect(page.getByRole('heading', { name: 'Pas de connexion' })).toBeVisible();
  await context.setOffline(false);
  await page.getByRole('link', { name: 'Réessayer' }).click();
  await expect(page.getByRole('heading', { name: 'Idées Cadeaux' })).toBeVisible();
});
