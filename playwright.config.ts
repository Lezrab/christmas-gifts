import { defineConfig, devices } from '@playwright/test';

// Tests navigateur : le vrai site compilé, face à un faux Supabase (voir e2e/server.mjs).
//   npm run e2e          : compile puis lance tous les tests
//   npm run e2e:update   : accepte les nouvelles captures d'écran après un changement voulu
export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  fullyParallel: true,
  timeout: 20_000,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['github'], ['html', { open: 'never' }]] : 'list',
  // Les polices et emojis changent d'un système à l'autre : captures comparées seulement en local
  ignoreSnapshots: !!process.env['CI'],
  snapshotPathTemplate: '{testDir}/captures/{projectName}/{arg}-{platform}{ext}',
  expect: { toHaveScreenshot: { maxDiffPixels: 50 } },
  use: {
    baseURL: 'http://localhost:4210',
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    trace: 'retain-on-failure',
    contextOptions: { reducedMotion: 'reduce' },
    serviceWorkers: 'block', // Testé à part (application.spec.ts)
  },
  projects: [
    { name: 'chrome', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: devices['Desktop Firefox'], testIgnore: /captures|accessibilite/ },
    { name: 'safari', use: devices['Desktop Safari'], testIgnore: /captures|accessibilite/ },
    { name: 'android', use: devices['Pixel 7'], testIgnore: /accessibilite/ },
    { name: 'iphone', use: devices['iPhone 14'], testIgnore: /captures|accessibilite/ },
  ],
  webServer: {
    command: 'node e2e/server.mjs',
    url: 'http://localhost:4210',
    reuseExistingServer: !process.env['CI'],
  },
});
