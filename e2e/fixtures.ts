import { expect, Page, test as base } from '@playwright/test';
import { SESSION_KEY, session, users } from './mock-data.mjs';

export type Role = 'membre' | 'admin' | 'nouveau';

// Date fixe : le thème et les dates affichées ne dépendent pas du jour où l'on lance les tests
const DEFAULT_DATE = '2026-12-10T12:00:00+01:00';

interface Fixtures {
  errors: string[];
  installBanner: boolean;
  passkeyOffer: boolean;
  openAs: (role: Role, path: string, date?: string) => Promise<void>;
}

export const test = base.extend<Fixtures>({
  // Bandeau « Installe l'application » : déjà refusé, sauf dans installation.spec.ts
  installBanner: [false, { option: true }],
  // Bandeau « Connecte-toi plus vite » : déjà refusé, sauf dans les tests qui le demandent
  passkeyOffer: [false, { option: true }],

  // Toute erreur JavaScript ou requête refusée par le faux serveur fait échouer le test
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (err) => {
        // Verrou déjà pris : supabase-js attrape cette erreur et réessaie, Firefox la signale quand même
        if (/Navigator LockManager lock .* immediately failed/.test(err.message)) return;
        errors.push(`Erreur JS : ${err.message}`);
      });
      // Tout ce que la politique de sécurité (public/_headers) bloquerait en ligne
      await page.addInitScript(() =>
        document.addEventListener('securitypolicyviolation', (e) =>
          console.error(`CSP : ${e.violatedDirective} ${e.blockedURI}`),
        ),
      );
      page.on('console', (msg) => {
        if (msg.text().startsWith('CSP : ')) errors.push(msg.text());
      });
      page.on('response', (res) => {
        if (res.status() >= 500) errors.push(`${res.status()} ${res.url()}`);
      });
      page.on('request', (req) => {
        const { hostname, protocol } = new URL(req.url());
        if (protocol.startsWith('http') && hostname !== 'localhost') {
          errors.push(`Requête vers l'extérieur : ${req.url()}`);
        }
      });
      await use(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],

  openAs: async ({ page, installBanner, passkeyOffer }, use) => {
    await use(async (role, path, date = DEFAULT_DATE) => {
      await page.clock.setFixedTime(new Date(date));
      const stored = [
        SESSION_KEY,
        JSON.stringify(session({ admin: users.admin, membre: users.member, nouveau: users.newcomer }[role])),
      ];
      await page.addInitScript(([key, value]) => localStorage.setItem(key, value), stored);
      if (!installBanner) await page.addInitScript(() => localStorage.setItem('installDismissed', '1'));
      if (!passkeyOffer) await page.addInitScript(() => localStorage.setItem('passkeyOfferDismissed', '1'));
      await page.goto(path);
      await settled(page);
    });
  },
});

// Page chargée : données affichées, polices et images prêtes
export async function settled(page: Page) {
  await expect(page.locator('h1').first()).toBeVisible();
  await expect(page.locator('.spinner')).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

export { expect };
