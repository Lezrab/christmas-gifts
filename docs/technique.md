# Documentation technique

## 1. Vue d'ensemble

```mermaid
flowchart LR
  navigateur["Site Angular<br/>(navigateur)"]
  netlify["Netlify<br/>site statique + fonctions"]
  supabase["Supabase<br/>Postgres, Auth, Storage"]
  resend["Resend<br/>(mails)"]
  linkpreview["api.linkpreview.net"]
  boutiques["Pages des boutiques"]
  turnstile["Cloudflare Turnstile"]

  navigateur -- "REST / RPC (clé publique + jeton)" --> supabase
  navigateur -- "aperçu d'un lien" --> netlify
  navigateur -- captcha --> turnstile
  netlify -- "link-preview" --> linkpreview
  netlify -- "prix, logo, photo" --> boutiques
  netlify -- "service (clé serveur)" --> supabase
  supabase -- "Database Webhooks" --> netlify
  netlify -- "notify, notify-claim" --> resend
  supabase -- "SMTP (codes de connexion)" --> resend
```

| Brique | Rôle |
| --- | --- |
| **Angular 22** (zoneless, signaux) | Toute l'interface, servie en fichiers statiques par Netlify |
| **Supabase** | Base Postgres (toutes les règles de droits y sont), authentification, stockage des images |
| **Netlify Functions** | Ce qui demande une clé secrète : aperçu des liens, envoi des mails, tâches planifiées |
| **Resend** | Mails : récapitulatif quotidien, notifications admin, codes de connexion (SMTP de Supabase) |
| **GitHub Actions** | Tests à chaque push, mise en ligne manuelle, CodeQL |

Principe de sécurité : **la base est la seule source de vérité des droits.** L'interface masque ce qu'on ne peut
pas faire, mais tout est revérifié en base (RLS, droits par colonne, fonctions `SECURITY DEFINER`).
La clé Supabase du site est publique par conception.

## 2. Arborescence

```
src/app/
  app.ts / app.html / app.routes.ts / app.config.ts   coquille, routes, bandeaux globaux
  landing/            accueil : profils, groupes, demandes, corbeille des profils
  member-list-component/  une liste : idées, achats, cagnotte, commentaires, corbeille
  purchases/          « Mes achats »
  account/            « Mon compte »
  login/              connexion (code mail, Google, passkey)
  choose-profile/     « Qui es-tu ? » (demande de profil)
  history/            historique (super-admin)
  services/           supabase.ts (accès aux données), auth.ts, auth.guards.ts, toast, confirm,
                      theme, mode, install, passkey-offer, supabase-client.ts
  models/             interfaces TypeScript (gift, member, group, purchase, claim, gift-comment)
  theme.ts            thèmes de saison, anniversaire, date de remise habituelle (nextOccasion)
  passkey.ts          disponibilité et vocabulaire des passkeys
  turnstile/ unlock-icon/ birthday-input/ avatar-color.ts   composants et utilitaires
public/               _headers (CSP), _redirects, manifest, sw.js, offline.html, mode.js
netlify/functions/    link-preview, notify, notify-claim, daily-recap, keep-alive
netlify/lib/          product-page (lecture des pages produit), confirm-mail, site-url
netlify/tests/        tests node --test des fonctions
e2e/                  tests Playwright, faux Supabase (server.mjs, mock-data.mjs), captures
scripts/              logos-retroactifs.mjs (rattrapage ponctuel, clé serveur locale)
supabase/migrations/  migrations SQL (ignorées par Git, jouées à la main)
docs/                 cette documentation (ignorée par Git)
```

## 3. Front-end

### 3.1 Choix

- **Zoneless + signaux** : l'état des composants est en `signal()` / `computed()`. Les composants utilisent
  `ChangeDetectionStrategy.Eager`.
- **Routes chargées à la demande** (sauf la connexion) ; `preload()` télécharge la page pendant la vérification
  de la session.
- **Client Supabase allégé** (`supabase-client.ts`) : seulement `auth`, `from`, `rpc`, et le stockage chargé au
  premier envoi d'image (environ 75 Ko de moins que `createClient`). Le nom de stockage de session est le même que
  celui de `createClient` : le changer déconnecterait tout le monde.
- **Formulaires** : `FormsModule` / `ngModel` (attribut `name` obligatoire dans un `<form>`).
- **Messages** : `Toast.show(texte, type, action?)`, une action au plus (`{ label, run }`), ex. « Annuler ».
- **Confirmations** : `ConfirmService` (fenêtre du site, pas `window.confirm`).

### 3.2 Routes et gardes

| Route | Garde | Page |
| --- | --- | --- |
| `/login` | `loginGuard` : déjà connecté → `/` | Connexion |
| `/choose-profile` | `chooseProfileGuard` : connecté sans profil | Qui es-tu ? |
| `/` | `siteGuard` : connecté avec profil (ou admin) | Accueil |
| `/list/:id` | `siteGuard` | Liste d'un profil |
| `/purchases` | `accountGuard` : connecté, hors « Voir comme » | Mes achats |
| `/account` | `accountGuard` | Mon compte |
| `/history` | `adminGuard` : super-admin hors vue membre | Historique |
| `**` | | → `/` |

### 3.3 Services principaux

- **`Auth`** : session, profil connecté, super-admin, groupes et rôles, vue membre (`localStorage`),
  « Voir comme » (`sessionStorage` ; `myProfile` et `myMemberships` sont alors ceux de `previewProfile`), connexion
  (code OTP, Google, passkeys), liaison d'identités. `canActOn()` et `canManage()` reflètent les règles de la base.
- **`Supabase`** : toutes les lectures et écritures, une méthode par besoin (tables ou fonctions RPC).
- **`ThemeService`** : thème choisi par l'admin (table `site_settings`, mis en cache dans le navigateur), sinon
  selon la date ; une page peut le remplacer (thème Anniversaire). **`ModeService`** : clair / sombre ;
  `public/mode.js` l'applique avant le premier affichage.
- **`InstallService`**, **`PasskeyOfferService`** : bandeaux d'installation et de passkey.

## 4. Base de données (Supabase)

### 4.1 Tables

| Table | Contenu |
| --- | --- |
| `profiles` | Prénom, photo, couleur, anniversaire (`2000-MM-JJ`), tailles (JSON), précisions, `user_id`, `deleted_at` |
| `gifts` | Idées : titre, lien, prix, photo, logo, quantité, favori, position, `proposed_by`, `is_purchased`, `purchased_at`, `purchased_by`, `deleted_at`, `hidden_from_owner` (idée payée que son titulaire a vidée de sa corbeille : gardée, cachée à lui seul) |
| `gift_purchases` | Achats par exemplaires : idée, acheteur (`user_id` ou `buyer_name`), `units`, `reveal_on` |
| `gift_contributions` | Cagnotte : idée, participant (`user_id` ou `contributor_name`), montant, `is_reimbursed`, `added_by` |
| `gift_advances` | Qui avance l'argent d'une idée |
| `gift_pot_splits` | Idées dont la cagnotte est à parts égales (aucun droit client) |
| `gift_comments` | Commentaires (auteur imposé par la base) |
| `gift_events` | Historique de toutes les actions (`action`, `actor_name`, `details` JSON). `actor_name` est le nom du moment : la lecture (`visible_gift_events`) le remplace par le profil actuel du compte (`user_id`) |
| `groups`, `profile_groups` | Groupes et appartenance (rôle `member` ou `admin`) |
| `admins` | Super-admins |
| `profile_claims` | Demandes d'association compte ↔ profil |
| `list_subscriptions` | Abonnements aux mails, par liste |
| `notifications` | File des mails à envoyer (lue par le webhook) |
| `recap_runs`, `birthday_reminders` | Un récapitulatif par jour, rappels déjà envoyés |
| `site_settings` | Thème du site |
| `site_icons` | Un logo par site marchand |
| `link_preview_calls` | Quota d'aperçus de liens (20 par heure et par compte) |
| `profile_mails_archive` | Anciennes adresses des profils (privée) |
| `keep_alive` | Ping quotidien (le projet gratuit est mis en pause sans activité) ; 30 lignes gardées |

Stockage : `avatars` (photos de profil) et `human_image_url` (photos des idées, envoyées ou copiées depuis
les boutiques). Envoi réservé aux comptes associés à un profil, 5 Mo, images seulement.

> Le schéma de départ (`profiles`, `gifts`, `gift_comments`, `admins`, `gift_events`, `keep_alive`) et les fonctions
> `gift_reveal_date` / `next_occasion` existent en base mais dans aucune migration du dossier. La structure complète
> est gardée chaque nuit par la [sauvegarde](sauvegarde/README.md) (`structure/AAAA-MM-JJ.sql`).

### 4.2 Droits

- **RLS** sur toutes les tables. Lecture des profils et des idées : seulement un compte validé, dans ses groupes.
  Aucune lecture sans compte (fin du mode visiteur).
- **Droits par colonne** sur `gifts` : `is_purchased`, `purchased_at`, `purchased_by` ne sont pas lisibles par les
  clients (ni filtrables). Le statut passe par des fonctions qui excluent la liste de l'appelant.
- **Fonctions `SECURITY DEFINER`** pour tout ce qui touche à la surprise ou au calcul : elles vérifient
  `auth.uid()` puis appliquent les règles. Aides communes : `my_profile_id()`, `is_admin()`,
  `can_act_on_list(member_id)`, `current_actor_name()`, `pot_gift(gift_id)`.
- **Triggers** : historique (`gift_events`), notifications, horodatage d'achat, et protections, par exemple
  `gifts_owner_cannot_purchase` (le titulaire ne touche pas à « acheté » sur sa liste). Les triggers d'une table
  s'exécutent par ordre alphabétique.

### 4.3 La surprise, en base

| Donnée | Protection |
| --- | --- |
| Statut acheté | Colonnes non lisibles ; `get_gift_statuses` exclut sa propre liste |
| Achats et dates | `gift_purchases` sans aucun droit client ; `get_gift_purchases` refuse sa propre liste |
| Cagnotte, avance | `get_contributions`, `get_advances` : jamais sur sa propre liste |
| Commentaires | RLS : pas sur sa propre liste |
| Idées proposées | RLS : `proposed_by` non nul invisible pour le titulaire |
| Corbeille vidée | `purge_trash` garde les idées payées avec `hidden_from_owner` (RLS : invisibles pour le titulaire) |
| Historique | Pas de lecture directe ; les fonctions excluent sa propre liste. `delete_list_history` (super-admin) n'efface que les événements d'un profil qui n'existe plus |
| Mails | Le titulaire n'est jamais destinataire |
| Cadeaux reçus | `get_received_gifts` : seulement les achats dont la date de remise est passée |

### 4.4 Achats par exemplaires et date de remise

- `gift_purchases` : un achat par acheteur et par idée. `gifts.is_purchased` reste vrai « quand tous les
  exemplaires sont pris » : la base le recalcule (`sync_gift_purchased`). Le reste du site (récap, corbeille) n'a
  donc pas changé.
- Cocher « acheté » sur la carte (`update gifts set is_purchased`) : le trigger `gifts_set_purchased_at` crée
  l'achat des exemplaires restants. Décocher supprime les achats. Pendant la synchronisation interne,
  `set_config('app.lots_sync', 'on', true)` désactive les protections.
- `change_my_purchase(p_gift_id, p_delta)` : prend ou rend des exemplaires (verrou sur l'idée, contrôle du reste),
  renvoie ses exemplaires, note `units_purchased` / `units_returned` dans l'historique.
- `set_purchase_reveal_on(p_id, p_reveal_on)` : de aujourd'hui à +730 jours ; acheteur, participant, avanceur
  ou super-admin, jamais le titulaire. `null` = date habituelle.
- Révélation : un achat est révélé quand sa date effective est ≤ `reveal_today()`, le dernier jour déjà révélé
  (heure de Paris moins 20 h : le jour même à partir de 20 h). Côté site : `revealedUntil()` dans `theme.ts`.
  Un achat révélé n'accepte plus de changement de date.
- Date effective : `gift_reveal_on(reveal_on, purchased_at, birthday)` = la date choisie, sinon le prochain Noël ou
  anniversaire après l'achat. Le site fait le même calcul pour préremplir le formulaire (`nextOccasion` dans `theme.ts`).
- `get_my_purchases` : coût réel, montants dus, achat et date de chacun.

### 4.5 Cagnotte

`save_contribution` (ajout ou modification, pour soi ou pour un autre : membre ou simple prénom),
`remove_contribution`, `set_reimbursed`, `contribute_to_gift` / `withdraw_contribution` (pour soi),
`set_advance`, `set_pot_split` / `get_pot_splits` (répartition). À parts égales, `contribution_amount(c)` calcule
la part de chacun à la lecture (`pot_goal` divisé par le nombre de participants, centimes restants aux premiers
inscrits) : `get_contributions` et `get_my_purchases` la renvoient à la place du montant saisi. Une participation ajoutée pour un autre est notée avec `details.contributor` dans l'historique.

Homonymes : un compte est unique par cagnotte, un prénom l'est seulement pour les personnes sans compte (index `gift_contributions_gift_name` partiel). `same_person(user_a, name_a, user_b, name_b)` rapproche acheteurs, participants et personne qui avance l'argent par compte, le prénom ne servant que sans compte des deux côtés (`pot_goal`, `get_my_purchases` ; même règle côté site, `samePerson`). `get_gift_purchases` et `get_advances` renvoient le `user_id`.

### 4.6 Migrations

Dans `supabase/migrations/`, **ignoré par Git**, jouées à la main dans **Supabase > SQL Editor**. Chacune est
rejouable et dit en tête **dans quel ordre** la jouer et **quand déployer** le site (avant, après, ou le même jour
avant 18 h quand le récapitulatif change). Certaines remplacent une fonction d'une migration plus ancienne :
ne pas rejouer l'ancienne ensuite (c'est indiqué en tête).

## 5. Fonctions Netlify

| Fonction | Déclenchement | Rôle |
| --- | --- | --- |
| `link-preview` | Le site, avec le jeton Supabase | Titre et photo via LinkPreview ; prix et logo lus sur la page (logo de secours : Google) ; photo copiée dans le stockage. Vérifie le compte et le quota (`use_link_preview`), refuse les adresses privées. `&only=page` / `&only=image` pour les rattrapages |
| `notify` | Webhook Supabase (INSERT sur `notifications`) | Mails `digest` (récapitulatif + anniversaires), `profile_created`, `claim_approved` ; note l'envoi (`confirm_mail`) |
| `notify-claim` | Webhook Supabase (INSERT sur `profile_claims`) | Mail à l'admin pour une nouvelle demande |
| `daily-recap` | Planifiée, 16 h et 17 h UTC | Appelle `send_daily_recap` ; la base ignore le passage d'avant 18 h (heure de Paris) et n'envoie qu'une fois par jour |
| `keep-alive` | Planifiée, 6 h UTC | Ping pour éviter la mise en pause du projet Supabase |

Récapitulatif : `build_daily_recap` choisit les lignes de chaque abonné (jamais le titulaire ni l'auteur),
`notify.js` les met en forme (`LINES`, une entrée par type ; un type inconnu est ignoré). Ajouter un type de ligne
demande donc de modifier les deux, et de déployer le site le jour même de la migration, avant 18 h.

## 6. Configuration

### 6.1 Variables Netlify

| Variable | Utilisée par | Note |
| --- | --- | --- |
| `SUPABASE_URL`, `SUPABASE_KEY` | Build (`set-env.js`) et fonctions | Clé publique (anon) |
| `TURNSTILE_SITE_KEY` | Build | Publique, exclue du scan de secrets (`netlify.toml`) |
| `SITE_THEME` | Build | Thème forcé (optionnel, défaut `auto`) |
| `LINK_PREVIEW_KEY` | `link-preview` | Secrète |
| `RESEND_API_KEY`, `MAIL_FROM` | `notify`, `notify-claim` | Secrète ; expéditeur du domaine validé |
| `WEBHOOK_SECRET` | `notify`, `notify-claim` | Envoyé par Supabase dans `x-webhook-secret` |
| `ADMIN_EMAIL` | `notify`, `notify-claim` | Destinataires admin, séparés par des virgules |
| `SITE_URL` | Mails | Optionnel (sinon `URL` fournie par Netlify) |

Build : `npm run build` = `set-env.js` (écrit `environment.ts` depuis les variables) + `ng build` + `preconnect.js`
(ajoute la connexion anticipée à Supabase dans `index.html`).

La **clé serveur Supabase** (service role) n'est jamais dans le site ni le dépôt : seulement dans `.env.local`
(ignoré par Git) pour les scripts locaux comme `npm run logos:retro`.

### 6.2 Réglages hors du code

- **Supabase Auth** : SMTP Resend et modèles de mail avec `{{ .Token }}` ([connexion-par-code.md](connexion-par-code.md)),
  captcha Turnstile, fournisseur Google avec « Manual linking », passkeys ([passkeys.md](passkeys.md)).
- **Supabase Database Webhooks** : `notifications` → `notify`, `profile_claims` → `notify-claim`, avec l'en-tête secret.
- **En-têtes de sécurité** : `public/_headers` (CSP stricte). Un nouveau service externe doit y être ajouté.

## 7. Tests

| Commande | Quoi |
| --- | --- |
| `npx ng test --watch=false` | Tests unitaires (Vitest + jsdom), composants et services avec Supabase simulé |
| `npm run test:functions` | Fonctions Netlify (`node --test`), sans envoyer de mail |
| `npm run e2e` | Playwright sur le site compilé (`e2e:build`), face au faux Supabase `e2e/server.mjs` |
| `npm run e2e:rapide` | Seulement Chrome et Android |
| `npm run e2e:update` | Accepte les nouvelles captures après un changement voulu |
| `npm run lighthouse` | Scores mobiles et rapports dans `lighthouse/` |

- Projets Playwright : `chrome`, `firefox`, `safari`, `android`, `iphone`.
- Fichiers : `parcours` (parcours complets et surprise), `coherence` (débordements, boutons homogènes),
  `accessibilite` (axe, sur chaque page et chaque thème), `captures` (comparaison d'images, en local seulement),
  `application`, `installation`.
- Données de test : `e2e/mock-data.mjs` ; le compte « membre » est Lucie. Le faux serveur implémente chaque RPC
  utilisée : une nouvelle fonction côté site doit y être ajoutée.
- Le SQL n'est pas testé automatiquement : il est relu, puis vérifié après exécution dans Supabase.

## 8. Mise en ligne

1. Push sur `master` : **CI** (build de production, tests unitaires, tests et syntaxe des fonctions, Playwright
   sur les trois moteurs). Le site en ligne ne change pas.
2. **Actions > Mise en ligne > Run workflow** : si la CI de ce commit est verte, il est poussé sur `production`
   (sans `--force`), la seule branche que Netlify publie.
3. Les migrations SQL se jouent à la main, à l'ordre et au moment indiqués en tête de chacune.

Autour : **CodeQL** (chaque push et chaque lundi), **Dependabot**, et la **sauvegarde** nocturne de la base dans un
dépôt privé ([sauvegarde/README.md](sauvegarde/README.md)).

## 9. Conventions

- Interface, commentaires et messages de commit **en français** ; Prettier (`.prettierrc`), `.editorconfig`.
- Commits courts au format `type(portée): description` (`feat`, `fix`…).
- Node 24 (`.nvmrc`).
- Une règle de droits s'écrit **d'abord en base**, puis se reflète dans l'interface.
- Tout ce qui touche à la surprise se vérifie du point de vue du titulaire : rien ne doit lui parvenir, ni par
  l'interface, ni par une lecture directe de l'API, ni par un mail, ni par l'historique.
