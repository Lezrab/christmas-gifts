# Documentation fonctionnelle

## 1. Le principe

Chaque personne a un **profil** (prénom, photo, anniversaire, tailles) et une **liste d'idées cadeaux**.
Les membres de ses groupes voient sa liste, achètent des idées, se cotisent à plusieurs et en discutent.

La règle qui guide tout le site : **la surprise**. Sur sa propre liste, on ne voit jamais qui a acheté quoi,
les participations, les commentaires, les idées proposées par les autres, ni les dates de remise.
Un cadeau acheté n'apparaît chez son destinataire que le jour où il lui est offert.

## 2. Qui peut faire quoi

| Rôle | Ce qu'il peut faire |
| --- | --- |
| **Compte sans profil** | Choisir son profil et attendre la validation. Rien d'autre : aucune liste n'est visible. |
| **Membre** | Tenir sa liste ; agir sur les listes des profils de ses groupes (idées, achats, cagnotte, commentaires). |
| **Admin de groupe** | En plus : créer et modifier les profils de son groupe, y ajouter ou retirer des membres, valider les demandes de profil. |
| **Super-admin** | Tout, sur tous les groupes : profils, groupes, historique, thème du site, liens compte ↔ profil. |

- Un profil peut appartenir à plusieurs groupes (ex. Famille et Amis). Les listes des profils hors de ses groupes
  ne s'affichent pas et ne s'ouvrent pas (« Cette liste n'est pas accessible »).
- Un profil peut exister **sans compte** (ex. un enfant, Mamie) : les autres tiennent sa liste pour lui.
- **Vue membre** : un admin peut basculer pour voir et utiliser le site exactement comme un membre simple.
  C'est un mode d'affichage, ses droits en base ne changent pas.
- **👁️ Voir comme** (super-admin) : sur l'accueil, le bouton de chaque profil montre le site tel que cette personne
  le voit comme membre (ses groupes, sa liste sans les surprises, les listes des autres), avec ou sans compte.
  - **Lecture seule** : rien ne peut être modifié au nom de quelqu'un d'autre. « Mes achats » et « Mon compte » sont fermés.
  - « Vue de X × », en haut, revient à la vue admin. La vue s'arrête aussi en fermant l'onglet.
  - Sur sa propre liste, le super-admin ne voit toujours pas les achats ni les idées proposées : la surprise est gardée.

## 3. Se connecter

Page **Connexion**, trois façons, sans mot de passe :

- **Code reçu par mail** : on saisit son adresse, on reçoit un code à 6 chiffres. Un captcha (Cloudflare Turnstile)
  protège l'envoi, sur l'écran de l'adresse seulement : « Renvoyer un code » y ramène et le renvoie tout seul. « J'ai déjà un code » permet de le saisir sans en redemander.
- **Google**.
- **Passkey** : Face ID, Touch ID, Windows Hello, empreinte… selon l'appareil (le site nomme ce que la personne
  utilise vraiment). Après une connexion, un bandeau propose une fois par appareil de l'activer.

Un compte qui se connecte pour la première fois arrive sur **« Qui es-tu ? »** : il choisit son profil parmi ceux
sans compte. C'est une **demande** : un admin l'accepte ou la refuse (l'admin reçoit un mail, la personne aussi
quand c'est accepté). En attendant : « Vérifier si c'est validé » ou « Annuler ma demande ».

## 4. L'accueil

- Les profils de ses groupes, avec leur photo (ou une initiale colorée) ; un clic ouvre la liste.
- **Recherche** d'un profil par son prénom, sans tenir compte des accents ni des majuscules (dès deux profils affichés).
- Pour les admins :
  - **Demandes de profil en attente** : Accepter / Refuser ;
  - ajout, modification (prénom, photo, anniversaire, groupes) et suppression de profils ;
  - **Dissocier le compte** d'un profil (super-admin) ;
  - **👥 Groupes** : créer, renommer, supprimer un groupe ;
  - **🗑️ Corbeille** des profils : restaurer, supprimer définitivement, tout vider.
- Bandeaux : installer l'application, activer la passkey.

## 5. Une liste

### 5.1 Les idées

Une idée a un titre, un lien, un prix, une photo, une quantité et des détails (taille, couleur…).
Un clic sur la carte ouvre la **vue** de l'idée (détails, achats, commentaires) ; le bouton ⋮ ouvre la fenêtre
**Modifier** (champs de l'idée et, sur la liste d'un autre, la cagnotte).

- **Lien du produit** : en collant un lien, le site va chercher le titre, la photo, le prix et le logo de la boutique
  (20 aperçus par heure et par compte). La photo est copiée chez nous : elle reste visible si la boutique la retire.
- **Photo** : on peut aussi envoyer la sienne (5 Mo maximum).
- **Favori ⭐** : les favoris restent en haut de la liste.
- **↕️ Réorganiser** (sa propre liste) : ordre de préférence avec ▲ ▼ ou par glisser-déposer. Une idée glissée
  parmi les favoris devient favorite.
- **Recherche** dans la liste, **🖨️ Imprimer**.
- **Corbeille** : une idée supprimée y part et se restaure (ou depuis le message « Annuler »). On peut la supprimer
  définitivement, sauf si elle est déjà achetée, avancée ou avec une cagnotte : les comptes de chacun en dépendent.
  Pour son titulaire, elle disparaît quand même de la corbeille, sans rien lui révéler.

### 5.2 Idées proposées

Une idée ajoutée par quelqu'un d'autre sur la liste d'un profil **qui a un compte** porte « 💡 Idée proposée par X »
et reste **invisible pour le titulaire**. Sur un profil sans compte, c'est une idée comme une autre.

### 5.3 Infos utiles

Tailles par catégorie (haut, bas, chaussures, chaussettes, plusieurs valeurs possibles) et précisions libres
(allergies, couleurs préférées…). Modifiables par le titulaire et par ceux qui gèrent son profil.

### 5.4 Thème anniversaire

De 7 jours avant l'anniversaire du titulaire jusqu'au lendemain, sa liste prend le thème Anniversaire
avec un bandeau « C'est bientôt l'anniversaire de… ».

## 6. Acheter

### 6.1 Une seule pièce

Bouton **« Marquer comme acheté »** sur la carte. Le message de confirmation propose **« Choisir la date »**, qui
ouvre les détails sur la date de remise. Le **✓ Acheté** de la carte annule l'achat (avec « Annuler » pour revenir
en arrière).

### 6.2 Plusieurs exemplaires

Pour une idée en plusieurs exemplaires (ex. 3 verres), chacun en prend quelques-uns : c'est un **achat** (ou « lot »).

- La carte affiche « 1 sur 3 achetés » ; son bouton ouvre les détails.
- Dans les détails, section **🛒 Achats** : la liste des achats (qui, combien, quand), puis le formulaire
  **« J'en achète [n] offert le [date] · Acheter »** tant qu'il en reste. On ne peut pas en prendre plus qu'il n'en reste.
- « Annuler mon achat » retire son propre achat.
- L'idée est « achetée » quand tous les exemplaires sont pris.

### 6.3 Ajouter une idée déjà achetée

Dans la fenêtre d'ajout ou de modification, sur la liste de quelqu'un d'autre : bloc **🛒 Déjà acheté ?**
(« Non » par défaut). Avec « Oui, par moi », on indique le nombre d'exemplaires et le jour où ce sera offert.
Ce bloc n'existe jamais sur sa propre liste. Tout est enregistré d'un coup, sans repasser par « Marquer comme acheté ».

### 6.4 La date de remise

C'est le jour où le cadeau est offert, donc celui où son destinataire le découvre, **à partir de 20 h**
(heure de Paris). Une fois révélé, la date d'un achat ne se change plus.

- Par défaut : le **prochain Noël ou anniversaire**, le plus proche (date « habituelle »).
- Elle s'affiche sur la carte (« 🎁 25 déc. », toutes les dates si plusieurs achats).
- Elle se choisit au moment de l'achat et se change ensuite : dans les détails (🛒 Achats), dans la fenêtre
  « Modifier » de l'idée, ou dans « Mes achats ». À l'ajout d'une idée, elle n'est demandée que si on l'a déjà achetée (6.3).
  « Date habituelle » revient au calcul par défaut. Pas de date passée, pas plus de deux ans à l'avance.
- La changer : la personne qui a acheté, qui participe à la cagnotte ou qui avance l'argent. La voir : tout le groupe.
- **Jamais visible par le titulaire de la liste.** Une idée qu'on ajoute à sa propre liste n'a pas de date.
- Chaque achat a sa propre date : avec 3 verres achetés par deux personnes, le destinataire peut en découvrir 2 à Noël
  et 1 à son anniversaire.

### 6.5 Côté destinataire

- Tant que rien n'est révélé, l'idée reste dans sa liste, comme si de rien n'était (il ne peut pas toucher à « acheté »
  sur sa propre liste : décocher effacerait en secret les achats des autres).
- Le jour venu, l'idée passe dans **🎉 Cadeaux reçus**, avec « Offert par… » (acheteurs, et participants une fois
  tous les exemplaires révélés). Même carte qu'une idée achetée (photo en noir et blanc, titre barré, logo du site),
  avec une barre « ✓ Reçu ». Pour plusieurs exemplaires : « 2 déjà reçus » tant que tout n'est pas révélé.
- Une idée proposée par quelqu'un d'autre y arrive **sans son prix** (la base ne l'envoie pas) ; le lien reste.
  Ses propres idées gardent le leur. La cagnotte n'y montre que des prénoms, jamais de montant.

## 7. Cadeau à plusieurs (cagnotte)

Dans la fenêtre **Modifier** de l'idée (plus dans la vue). À l'ajout d'une idée sur la liste de quelqu'un d'autre,
on choisit déjà la répartition :

- **Vide**, la section « Cadeau à plusieurs » ne propose que **Je participe** et **Ajouter quelqu'un d'autre**. Dès
  qu'il y a un participant : la barre et le reste à payer, puis les participants, puis qui avance l'argent.
- **Partage**, au choix, à côté des participants :
  - **Libre** (« Montant libre » à l'ajout, par défaut) : chacun indique sa participation ;
  - **Égal** (« À parts égales » à l'ajout) : le prix est partagé entre les participants, au centime près. Les parts se recalculent
    quand quelqu'un rejoint ou quitte la cagnotte. Les montants libres déjà saisis sont gardés et reviennent si
    on repasse en montant libre.

- **Je participe** : un clic suffit ; on indique ensuite son montant sur sa ligne, et × pour se retirer.
- **+ Ajouter quelqu'un** déplie « Qui participe aussi ? », où chaque clic ajoute aussitôt : un bouton par membre du groupe (il retrouvera la participation
  dans « Mes achats »), **Tout le groupe** (tout le monde d'un coup, soi compris, jamais le titulaire de la liste),
  ou un autre prénom suivi d'Entrée (quelqu'un sans compte). On retire ensuite qui ne participe pas avec ×.
- **Prénoms identiques** : deux membres du même prénom sont deux personnes (rapprochées par leur compte), affichées
  avec leur groupe : « Léo (Famille) », « Léo (Amis) ». Un prénom tapé qui en désigne plusieurs n'ajoute personne :
  on choisit avec les boutons. Deux personnes sans compte ne peuvent pas avoir le même prénom dans une cagnotte.
- **Montant** : modifiable directement sur la ligne de chacun (montant libre), enregistré en quittant le champ.
- **J'avance l'argent** : une personne paie le cadeau et note qui l'a **remboursée** (case « Remboursé », que tout
  le groupe peut cocher). La case n'apparaît qu'une fois l'argent avancé ou le cadeau acheté.
- **Objectif** : le prix × les exemplaires, moins ceux achetés séparément par des personnes hors de la cagnotte.
- Rien de tout cela n'est visible du titulaire.

## 8. Commentaires

Dans la vue de chaque idée (pas dans la fenêtre Modifier), pour s'organiser (« je m'en occupe », « existe en bleu ? »). Invisibles pour le titulaire.
L'auteur est imposé par la base : impossible de commenter au nom d'un autre.

## 9. Mes achats

Tout ce qu'on a acheté, avancé ou auquel on participe, regroupé par personne et par occasion :

- ce que ça coûte vraiment une fois tout le monde remboursé ;
- « On te doit encore… » ou « À rembourser à X… » ;
- « Tu en as acheté 2 sur 3 » pour les idées en plusieurs exemplaires ;
- la date de remise, modifiable, puis « Révélé à X le… » une fois passée ;
- les idées retirées de sa liste par leur titulaire restent (l'argent est engagé).

## 10. Mon compte

- **🔑 Méthodes de connexion** : lier son compte Google, ajouter ou retirer des passkeys.
- **🎂 Anniversaire** : seuls le jour et le mois comptent.
- **📲 Application** : installer le site sur l'écran d'accueil (sur iPhone, explication de la marche à suivre).
- **🌓 Apparence** : clair, sombre ou selon le système (propre à chaque appareil).
- **🎨 Thème du site** (super-admin) : imposé à tout le monde, ou automatique selon la date.
- **🔔 Notifications par mail** : les listes suivies.

## 11. Notifications par mail

- **Aucun abonnement par défaut** : on s'abonne liste par liste (🔔 « Me prévenir par mail » sur une liste,
  ou dans Mon compte).
- **Un seul mail par jour au maximum**, vers 18 h, qui résume toutes les listes suivies : idées ajoutées,
  commentaires, achats (y compris quelques exemplaires), participations (y compris ajoutées pour quelqu'un d'autre).
  Rien de neuf : pas de mail.
- **Rappels d'anniversaire** des listes suivies, un mois puis deux semaines avant.
- Jamais prévenus : **le titulaire de la liste** (même abonné à la sienne) et l'auteur de l'action.
- Immédiats : nouveau profil et nouvelle demande de profil (à l'admin), demande acceptée (à la personne).

## 12. Historique (super-admin)

Toutes les actions, paginées et filtrables : idées (ajout, modification, achat, exemplaires, corbeille),
cagnotte, profils, comptes, demandes, groupes, et mails envoyés ou en échec. L'historique d'un admin ne montre
jamais les événements de sa propre liste.

Chaque personne n'apparaît qu'une fois dans les filtres, sous son nom actuel, même si elle a agi avant d'avoir un
profil (mail) ou sous un ancien nom.

**Effacer une liste** (par exemple une liste de test) : une fois son profil supprimé définitivement (accueil,
🗑️ Corbeille), la choisir dans le filtre par liste puis « Effacer cette liste de l'historique ». Irréversible.
Une liste dont le profil existe encore ne peut pas être effacée.

## 13. Thèmes

En mode automatique, selon la date : Nouvel An (1er–6 janvier), Saint-Valentin (1er–14 février), Pâques
(deux semaines avant jusqu'au lundi), Printemps, Été, Halloween (octobre), Noël (15 novembre–31 décembre),
Classique le reste du temps. Anniversaire : sur une liste, voir 5.4. Se combine avec le mode clair ou sombre.

## 14. Application et hors connexion

Le site s'installe comme une application (Android, ordinateur ; sur iPhone via « Sur l'écran d'accueil »).
Sans réseau, une page claire l'explique. Aucune donnée n'est gardée sur l'appareil.
