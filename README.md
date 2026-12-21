# ChristmasGifts

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 22.

Node 24 est requis (voir `.nvmrc`) : Angular 22 refuse les versions antérieures à 22.22.3.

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

## Notifications par mail

Chacun s'abonne liste par liste (bouton 🔔 sur une liste, ou « Mon compte ») ; aucun abonnement par défaut.
Chaque abonné reçoit au plus un récapitulatif par jour, à 18 h (fonction planifiée `daily-recap`).
Il rappelle aussi les anniversaires des listes suivies, un mois puis deux semaines avant.
La base choisit les destinataires et remplit `public.notifications` ; un Database Webhook Supabase (INSERT)
appelle `netlify/functions/notify.js`, qui envoie les mails avec Resend.

```bash
npm run test:functions   # teste la fonction sans envoyer de mail
```

## Mise en ligne

Pousser sur `master` lance les tests (GitHub Actions). S'ils passent tous, le commit est copié sur la branche
`production`, que Netlify met en ligne. S'ils échouent, le site en ligne ne change pas.
Ne pas travailler directement sur `production`.

## Sauvegarde de la base

Chaque nuit, dans un dépôt privé séparé : voir [docs/sauvegarde](docs/sauvegarde/README.md).

## Tests navigateur (Playwright)

Les tests ouvrent le vrai site compilé dans Chrome, Firefox et Safari (ordinateur et téléphone).
Supabase est remplacé par un faux serveur (`e2e/server.mjs`) : la vraie base n'est jamais touchée.

```bash
npx playwright install   # une seule fois : télécharge les navigateurs
npm run e2e              # tous les tests
npm run e2e:update       # accepte les nouvelles captures d'écran après un changement voulu
```

- `parcours` : connexion, ajout d'idée, participation, surprise gardée, historique
- `coherence` : rien ne dépasse de l'écran, les boutons se ressemblent
- `accessibilite` : règles axe sur chaque page et chaque thème de saison
- `captures` : comparaison avec les images de `e2e/captures` (en local seulement, le rendu dépend du système)

## Lighthouse

```bash
npm run lighthouse       # notes mobiles + rapports détaillés dans lighthouse/
```
## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
