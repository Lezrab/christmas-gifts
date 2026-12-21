# ChristmasGifts

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 22.

Node 24 is required (see `.nvmrc`): Angular 22 rejects versions older than 22.22.3.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Email notifications

People subscribe list by list (🔔 button on a list, or the « Mon compte » page); there are no subscriptions by default.
Each subscriber gets at most one summary per day, at 6 pm (scheduled function `daily-recap`).
It also gives birthday reminders for the lists they follow, one month and then two weeks ahead.
The database picks the recipients and fills `public.notifications`; a Supabase Database Webhook (INSERT)
calls `netlify/functions/notify.js`, which sends the emails through Resend.

```bash
npm run test:functions   # tests the functions without sending any email
```

## Deployment

1. Push to `master`: the tests run (GitHub Actions), and the live site does not change.
2. Once they are green: **Actions > Mise en ligne > Run workflow**. The latest `master` commit is copied
   to the `production` branch, which Netlify publishes. If the tests are not green, nothing is deployed.

Do not work directly on `production`. SQL migrations still have to be run by hand in Supabase.

## Database backup

Every night, in a separate private repository: see [docs/sauvegarde](docs/sauvegarde/README.md).

## Browser tests (Playwright)

The tests open the real compiled site in Chrome, Firefox and Safari (desktop and phone).
Supabase is replaced by a fake server (`e2e/server.mjs`): the real database is never touched.

```bash
npx playwright install   # once only: downloads the browsers
npm run e2e              # all tests
npm run e2e:update       # accepts the new screenshots after an intended change
```

- `parcours`: login, adding an idea, contributing, keeping the surprise, history
- `coherence`: nothing overflows the screen, buttons look alike
- `accessibilite`: axe rules on every page and every seasonal theme
- `captures`: comparison with the images in `e2e/captures` (local only, as rendering depends on the system)

## Lighthouse

```bash
npm run lighthouse       # mobile scores + detailed reports in lighthouse/
```

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
