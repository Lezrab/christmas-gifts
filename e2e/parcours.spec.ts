import { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// La cagnotte se tient dans la fenêtre « Modifier » de l'idée (plus dans les détails)
async function openPot(page: Page, title: string) {
  await page.locator('.gift-card', { hasText: title }).getByRole('button', { name: 'Modifier le cadeau' }).click();
}

// Répond « oui » à la fenêtre de confirmation du site (elle passe par-dessus une fenêtre déjà ouverte)
const confirmWith = (page: Page, label: string) =>
  page.locator('dialog.confirm-modal').getByRole('button', { name: label }).click();

test.describe('Accès', () => {
  test('sans compte : toujours la page de connexion, même après un ancien passage en visiteur', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('guestMode', '1'));
    for (const path of ['/', '/list/p-hugo', '/purchases', '/account']) {
      await page.goto(path);
      await expect(page).toHaveURL('/login');
    }
    await expect(page.getByRole('button', { name: 'Recevoir un code' })).toBeVisible();
    await expect(page.getByText(/visiteur/i)).toHaveCount(0);
  });

  test("un membre n'a pas accès à l'historique", async ({ page, openAs }) => {
    await openAs('membre', '/history');
    await expect(page).toHaveURL('/');
    await page.getByRole('button', { name: 'Menu' }).click();
    await expect(page.getByRole('menuitem', { name: 'Mes achats' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Historique' })).toHaveCount(0);
  });

  test('un membre ne voit que les profils de ses groupes', async ({ page, openAs }) => {
    await openAs('membre', '/');
    await expect(page.getByRole('link', { name: 'Hugo' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Anne-Charlotte/ })).toHaveCount(0);
  });

  test('la liste d’un profil hors de ses groupes reste fermée, même avec le lien', async ({ page, openAs }) => {
    await openAs('membre', '/list/p-anne');
    await expect(page.getByText('Cette liste n\'est pas accessible')).toBeVisible();
    await expect(page.getByText(/Anne-Charlotte/)).toHaveCount(0);
    await expect(page.locator('.gift-card')).toHaveCount(0);
    await page.getByRole('link', { name: 'Retour à l’accueil' }).click();
    await expect(page).toHaveURL('/');
  });
});

test('connexion avec un code reçu par mail', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('lucie@example.test');
  await page.getByRole('button', { name: 'Recevoir un code' }).click();
  await expect(page.getByLabel('Code reçu par mail')).toBeFocused();
  await page.getByLabel('Code reçu par mail').fill('123 456');
  await page.getByRole('button', { name: 'Me connecter' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('link', { name: 'Hugo' })).toBeVisible();
});

test('passkey : ajoutée dans Mon compte, puis utilisée toute seule à l’arrivée', async ({ page, context, openAs }, { project }) => {
  test.skip(project.name !== 'chrome', 'Lecteur d’empreinte simulé : Chrome seulement');
  const reader = async (target: Page) => {
    const cdp = await context.newCDPSession(target);
    await cdp.send('WebAuthn.enable');
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true },
    });
    return { cdp, authenticatorId };
  };
  const first = await reader(page);
  await openAs('membre', '/account');
  await page.getByRole('button', { name: 'Activer Windows Hello' }).click(); // Chrome de Playwright : se dit Windows
  await expect(page.getByText('C’est prêt')).toBeVisible();
  const { credentials } = await first.cdp.send('WebAuthn.getCredentials', { authenticatorId: first.authenticatorId });
  expect(credentials).toHaveLength(1);

  // Après une déconnexion voulue : pas d'ouverture automatique de la fenêtre
  await first.cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId: first.authenticatorId });
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('menuitem', { name: 'Se déconnecter' }).click();
  await expect(page.getByRole('button', { name: 'Utiliser Windows Hello' })).toBeEnabled();

  // Nouvelle visite sur le même appareil : connecté sans rien toucher
  const visit = await context.newPage();
  const second = await reader(visit);
  await second.cdp.send('WebAuthn.addCredential', { authenticatorId: second.authenticatorId, credential: credentials[0] });
  await visit.goto('/');
  await expect(visit.getByRole('link', { name: 'Hugo' })).toBeVisible();
  await expect(visit).toHaveURL('/');
});

test('passkey : aucun bouton sur un appareil qui n’en a pas utilisé', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Continuer avec Google' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Utiliser / })).toHaveCount(0);
  await expect(page.getByLabel('Email')).toHaveAttribute('autocomplete', /webauthn$/);
});

test.describe('Bandeau passkey', () => {
  test.use({ passkeyOffer: true });
  const banner = (page: Page) => page.getByRole('region', { name: 'Se connecter plus vite' });

  // Sans lecteur d'empreinte (CI sous Linux), le bandeau ne s'affiche pas : on en simule un
  test.beforeEach(async ({ page, context }, { project }) => {
    test.skip(project.name !== 'chrome', 'Lecteur d’empreinte simulé : Chrome seulement');
    const cdp = await context.newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true },
    });
  });

  test('proposé après la connexion, accepté une fois pour toutes', async ({ page, openAs }) => {
    await openAs('membre', '/');
    await banner(page).getByRole('button', { name: 'Activer' }).click();
    await expect(page.getByText('C’est prêt')).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('link', { name: 'Hugo' })).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
  });

  test('« Plus tard » est retenu', async ({ page, openAs }) => {
    await openAs('membre', '/');
    await banner(page).getByRole('button', { name: 'Plus tard' }).click();
    await expect(banner(page)).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('link', { name: 'Hugo' })).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
  });
});

test('passkey : on peut la retirer', async ({ page, openAs }) => {
  await openAs('membre', '/account');
  const section = page.locator('section', { has: page.getByRole('heading', { name: 'Connexion rapide' }) });
  test.skip(!(await page.evaluate(() => 'PublicKeyCredential' in window)), 'Navigateur sans passkeys');
  await section.getByRole('button', { name: 'Retirer' }).click();
  await confirmWith(page, 'Retirer');
  await expect(page.getByText('Appareil retiré')).toBeVisible();
  await expect(section.getByRole('listitem')).toHaveCount(0);
});

test('connexion : un bouton bloqué est grisé', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('lucie@example.test');
  const send = page.getByRole('button', { name: 'Recevoir un code' });
  const cursor = () => send.evaluate((button) => getComputedStyle(button).cursor);
  expect(await cursor()).toBe('pointer');
  await page.route('**/auth/v1/otp*', async (route) => {
    await new Promise((done) => setTimeout(done, 1500));
    await route.continue();
  });
  await send.click();
  const sending = page.getByRole('button', { name: '...' });
  await expect(sending).toBeDisabled();
  expect(await sending.evaluate((button) => getComputedStyle(button).cursor)).toBe('not-allowed');
  await expect(page.getByLabel('Code reçu par mail')).toBeFocused();
});

test('connexion : « Précédent » ramène du code à l’adresse', async ({ page }) => {
  await page.goto('/login');
  for (const back of [() => page.goBack(), () => page.getByRole('button', { name: 'Changer d\'adresse' }).click()]) {
    await page.getByLabel('Email').fill('lucie@example.test');
    await page.getByRole('button', { name: 'Recevoir un code' }).click();
    await expect(page.getByLabel('Code reçu par mail')).toBeFocused();
    await back();
    await expect(page.getByRole('button', { name: 'Recevoir un code' })).toBeEnabled();
    await expect(page).toHaveURL('/login');
    await expect(page.getByLabel('Email')).toHaveValue('lucie@example.test');
  }
});

test('connexion : pas de captcha sur l’écran du code ; « Renvoyer un code » repasse par l’adresse', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('lucie@example.test');
  await page.getByRole('button', { name: 'J\'ai déjà un code' }).click();
  await expect(page.locator('app-turnstile')).toHaveCount(0);

  const sent = page.waitForRequest('**/auth/v1/otp*');
  await page.getByRole('button', { name: 'Renvoyer un code' }).click();
  expect((await sent).postDataJSON()).toMatchObject({ email: 'lucie@example.test' });
  await expect(page.getByLabel('Code reçu par mail')).toBeFocused(); // L'écran du code revient
});

test('la politique de sécurité bloque un script ajouté à la page', async ({ page, errors }) => {
  await page.goto('/login');
  await page.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'window.pirate = true';
    document.body.append(script);
  });
  await expect.poll(() => errors.length).toBe(1);
  expect(await page.evaluate(() => 'pirate' in window)).toBe(false);
  expect(errors.splice(0)[0]).toMatch(/^CSP : script-src/); // Attendu : ne fait pas échouer le test
});

test.describe('La surprise est gardée', () => {
  test('sur sa propre liste : ni achat, ni participation, ni idée proposée', async ({ page, openAs }) => {
    await openAs('membre', '/list/p-lucie');
    await expect(page.getByText('Plaid')).toBeVisible();
    await expect(page.getByText(/Marquer comme acheté|✓ Acheté/)).toHaveCount(0);
    await expect(page.getByText('Surprise proposée par Hugo')).toHaveCount(0);

    await page.getByRole('button', { name: 'Plaid' }).click();
    const details = page.locator('dialog[open]');
    await expect(details).toBeVisible();
    await expect(details.getByText(/Participations|Commentaires/)).toHaveCount(0);
  });
});

test.describe('« Voir comme » (super-admin)', () => {
  test.beforeEach(async ({ page, openAs }) => {
    await openAs('admin', '/');
    await page.getByRole('button', { name: 'Voir comme Lucie' }).click();
    await expect(page.getByRole('button', { name: 'Quitter la vue de Lucie' })).toBeVisible();
  });

  test('sa liste, sans les surprises que l’admin connaît', async ({ page }) => {
    await expect(page.getByRole('link', { name: /Anne-Charlotte/ })).toHaveCount(0); // Pas dans ses groupes
    await page.getByRole('link', { name: 'Lucie (moi)' }).click();
    await expect(page.getByText('Plaid')).toBeVisible();
    await expect(page.getByText('Surprise proposée par Hugo')).toHaveCount(0);
    await expect(page.getByText(/Marquer comme acheté|✓ Acheté/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Ajouter une idée' })).toHaveCount(0);
  });

  test('sur la vraie liste de l’admin, sa surprise reste gardée', async ({ page }) => {
    await page.getByRole('link', { name: 'Camille' }).click();
    await expect(page.getByText('C\'est ta vraie liste')).toBeVisible();
    await expect(page.getByText(/Marquer comme acheté|✓ Acheté/)).toHaveCount(0);
  });

  test('« Mes achats », « Mon compte » et l’historique sont fermés', async ({ page }) => {
    await page.getByRole('button', { name: 'Menu' }).click();
    await expect(page.getByRole('menuitem', { name: 'Ma liste · Lucie' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /Mes achats|Mon compte|Historique/ })).toHaveCount(0);
    for (const path of ['/purchases', '/account', '/history']) {
      await page.goto(path);
      await expect(page).toHaveURL('/');
    }
  });
});

test('la photo choisie pour un profil n’est pas gardée pour le suivant', async ({ page, openAs }) => {
  await openAs('admin', '/');
  const photo = page.getByLabel(/(Ajouter une|Changer la) photo/);
  await page.getByRole('button', { name: 'Modifier le profil de Hugo' }).first().click();
  await photo.setInputFiles({ name: 'hugo.png', mimeType: 'image/png', buffer: Buffer.from('x') });
  await expect(page.getByRole('button', { name: 'Enregistrer' })).toBeEnabled(); // Envoi terminé
  await expect(photo).toHaveValue(/hugo\.png$/);
  // Aperçu, comme pour une idée (la fausse image ne s'affiche pas partout : on vérifie son adresse)
  await expect(page.locator('dialog[open] .avatar-preview img')).toHaveAttribute('src', /./);
  await page.getByRole('button', { name: 'Annuler' }).click();
  await page.getByRole('button', { name: 'Modifier le profil de Lucie' }).first().click();
  await expect(photo).toHaveValue('');
});

test.describe('Liste de cadeaux', () => {
  test('ouvrir un profil depuis l’accueil, en cliquant n’importe où sur la carte', async ({ page, openAs }) => {
    await openAs('membre', '/');
    await page.locator('.card.profile', { hasText: 'Hugo' }).click({ position: { x: 20, y: 200 } });
    await expect(page).toHaveURL('/list/p-hugo');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Idées cadeaux pour Hugo');
  });

  test('ouvrir les détails au clavier', async ({ page, openAs }) => {
    await openAs('membre', '/list/p-hugo');
    await page.getByRole('button', { name: 'Casque de vélo' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('dialog[open]').getByText('Je l’ai vu en promo !')).toBeVisible();
  });

  test('ajouter une idée envoie les bonnes données', async ({ page, openAs }) => {
    await openAs('membre', '/list/p-hugo');
    await page.getByRole('button', { name: 'Ajouter une idée' }).click();
    await page.getByLabel('Titre').fill('Gants');
    await page.getByLabel('Prix', { exact: true }).fill('25');
    const request = page.waitForRequest((r) => r.method() === 'POST' && new URL(r.url()).pathname.endsWith('/gifts'));
    await page.getByRole('button', { name: 'Ajouter à la liste' }).click();

    const [sent] = (await request).postDataJSON();
    expect(sent).toMatchObject({ title: 'Gants', price: 25, member_id: 'p-hugo', quantity: 1 });
    expect(sent).not.toHaveProperty('is_purchased');
    await expect(page.getByText('Cadeau ajouté')).toBeVisible();
  });

  test('un ajout impossible est expliqué, sans perdre la saisie', async ({ page, openAs }) => {
    await openAs('membre', '/list/p-hugo');
    await page.getByRole('button', { name: 'Ajouter une idée' }).click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByRole('button', { name: 'Ajouter à la liste' }).click();
    await expect(dialog.getByRole('alert')).toContainText('Donne un titre');
    await expect(dialog.getByLabel('Titre (obligatoire)')).toHaveAttribute('aria-invalid', 'true');
    await expect(dialog.getByLabel('Titre (obligatoire)')).toBeFocused();

    await page.route('**/rest/v1/gifts*', (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 403, json: { code: '42501', message: 'accès refusé' } })
        : route.continue(),
    );
    await dialog.getByLabel('Titre').fill('Gants');
    await dialog.getByRole('button', { name: 'Ajouter à la liste' }).click();
    await expect(dialog.getByRole('alert')).toContainText('accès refusé');
    await expect(dialog.getByLabel('Titre')).toHaveValue('Gants');
  });

  test('les messages passent au-dessus des fenêtres', async ({ page, openAs }) => {
    await openAs('membre', '/list/p-hugo');
    await openPot(page, 'Casque de vélo');
    const dialog = page.locator('dialog[open]');
    await dialog.getByLabel('Montant (Camille)').fill('-1');
    await dialog.getByLabel('Montant (Camille)').blur();
    const toast = page.locator('.toast');
    await expect(toast).toBeVisible();
    const onTop = await toast.evaluate((el) => {
      const r = el.getBoundingClientRect();
      // Hors de la fenêtre active, le message ne reçoit pas les clics : on vérifie la couche
      return el.parentElement!.matches(':popover-open') && r.bottom <= innerHeight && r.width > 0;
    });
    expect(onTop).toBe(true);
  });

  test('la cagnotte montre le reste à payer et qui avance l’argent', async ({ page, openAs }) => {
    await openAs('membre', '/list/p-hugo');
    const dialog = page.locator('dialog[open]');
    await openPot(page, 'Casque de vélo');
    await expect(dialog.getByRole('progressbar', { name: 'Cagnotte' })).toHaveAttribute('aria-valuenow', '33');
    await expect(dialog.getByText(/reste\s+40\s€/)).toBeVisible();
    const sent = page.waitForRequest(/rpc\/set_advance/);
    await dialog.getByRole('button', { name: 'J\'avance l\'argent' }).click();
    expect((await sent).postDataJSON()).toEqual({ p_gift_id: 'c-velo', p_advance: true });
    await dialog.getByRole('button', { name: 'Fermer' }).click();

    await openPot(page, 'Un très long titre');
    await expect(dialog.getByText('cagnotte complète')).toBeVisible();
    await expect(dialog.getByLabel('Remboursé')).toHaveCount(1); // Pas de case pour sa propre part
    const paid = page.waitForRequest(/rpc\/set_reimbursed/);
    await dialog.getByLabel('Remboursé').check({ force: true });
    expect((await paid).postDataJSON()).toEqual({ p_id: 'k-livre-camille', p_reimbursed: true });
  });

  test('cagnotte : ajouter quelqu’un d’autre, modifier ou retirer sa part', async ({ page, openAs }) => {
    await openAs('membre', '/list/p-hugo');
    const dialog = page.locator('dialog[open]');
    await openPot(page, 'Casque de vélo');

    // Quelqu'un sans compte : son prénom puis Entrée, rien d'autre à enregistrer
    await expect(dialog.getByLabel('Ajouter un participant par son prénom')).toHaveCount(0); // Replié
    await dialog.getByRole('button', { name: "Ajouter quelqu'un" }).click();
    const added = page.waitForRequest(/rpc\/save_contribution/);
    await dialog.getByLabel('Ajouter un participant par son prénom').fill('Mamie');
    await dialog.getByLabel('Ajouter un participant par son prénom').press('Enter');
    expect((await added).postDataJSON()).toEqual({
      p_gift_id: 'c-velo', p_id: null, p_profile_id: null, p_name: 'Mamie', p_amount: null, p_reimbursed: false,
    });
    await expect(dialog.getByLabel('Ajouter un participant par son prénom')).toHaveValue('');
    await expect(dialog.getByRole('button', { name: 'Modifier la participation de Camille' })).toHaveCount(0); // Plus de crayon

    // La part de Camille : montant modifié sur sa ligne, puis retirée
    const edited = page.waitForRequest(/rpc\/save_contribution/);
    await dialog.getByLabel('Montant (Camille)').fill('25');
    await dialog.getByLabel('Montant (Camille)').blur();
    expect((await edited).postDataJSON()).toMatchObject({ p_id: 'k-velo-camille', p_amount: 25, p_name: null });
    const removed = page.waitForRequest(/rpc\/remove_contribution/);
    await dialog.getByRole('button', { name: 'Retirer la participation de Camille' }).click();
    expect((await removed).postDataJSON()).toEqual({ p_id: 'k-velo-camille' });
  });

  test('mes achats : toutes les listes et le total', async ({ page, openAs }) => {
    await openAs('membre', '/');
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('menuitem', { name: 'Mes achats' }).click();
    await expect(page.getByRole('heading', { name: 'Pas encore acheté' })).toBeVisible();
    await expect(page.getByText(/On te doit\s+25\s€/)).toBeVisible();
    await expect(page.getByText(/Tu dois\s+15\s€/)).toBeVisible();
    await expect(page.getByText(/Pour toi :\s+27\s€/)).toBeVisible(); // Tasse 12 + part du jeu 15
    await page.getByRole('link', { name: 'Hugo' }).first().click();
    await expect(page).toHaveURL(/list\/p-hugo/);
  });

  test('participer à une cagnotte : un clic, puis son montant sur sa ligne', async ({ page, openAs }) => {
    await openAs('membre', '/list/p-hugo');
    await openPot(page, 'Casque de vélo');
    const dialog = page.locator('dialog[open]');
    const joined = page.waitForRequest(/rpc\/contribute_to_gift/);
    await dialog.getByRole('button', { name: 'Je participe' }).click();
    expect((await joined).postDataJSON()).toEqual({ p_gift_id: 'c-velo', p_amount: null });
    await dialog.getByRole('button', { name: 'Fermer' }).click();

    // Déjà participant : montant et × sur sa ligne, plus de « Je participe »
    await openPot(page, 'Un très long titre');
    await expect(dialog.getByRole('button', { name: 'Je participe' })).toHaveCount(0);
    const edited = page.waitForRequest(/rpc\/contribute_to_gift/);
    await dialog.getByLabel('Montant (toi)').fill('15');
    await dialog.getByLabel('Montant (toi)').blur();
    expect((await edited).postDataJSON()).toEqual({ p_gift_id: 'c-livre', p_amount: 15 });
    const left = page.waitForRequest(/rpc\/withdraw_contribution/);
    await dialog.getByRole('button', { name: 'Retirer ma participation' }).click();
    expect((await left).postDataJSON()).toEqual({ p_gift_id: 'c-livre' });
  });

  test('marquer comme acheté, choisir la date, puis décocher', async ({ page, openAs }) => {
    await openAs('membre', '/list/p-hugo');
    const card = page.locator('.gift-card', { hasText: 'Casque de vélo' });
    await card.getByRole('button', { name: 'Marquer comme acheté' }).click();
    await expect(card.getByRole('button', { name: '✓ Acheté' })).toBeVisible();

    // Le message propose tout de suite le jour où le cadeau sera offert
    await page.getByRole('button', { name: 'Choisir la date' }).click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog.getByRole('heading', { name: 'Casque de vélo' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Fermer' }).click();

    // Le ✓ de la carte annule l'achat, avec « Annuler » pour revenir en arrière
    await card.getByRole('button', { name: '✓ Acheté' }).click();
    await expect(card.getByRole('button', { name: 'Marquer comme acheté' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Annuler' })).toBeVisible();
  });

  test('rechercher un cadeau', async ({ page, openAs }) => {
    await openAs('membre', '/list/p-hugo');
    await page.getByLabel('Rechercher un cadeau').fill('tasse');
    await expect(page.locator('.gift-card h3')).toHaveText([/Tasse/]);
  });
});

test.describe('Notifications par mail', () => {
  test('s’abonner à une liste, puis se désabonner', async ({ page, openAs }) => {
    await openAs('membre', '/list/p-hugo');
    const bell = page.getByRole('button', { name: 'Me prévenir par mail' });
    await expect(bell).toHaveAttribute('aria-pressed', 'false');

    const added = page.waitForRequest(
      (r) => r.method() === 'POST' && new URL(r.url()).pathname.endsWith('/list_subscriptions'),
    );
    await bell.click();
    expect((await added).postDataJSON()).toEqual([{ member_id: 'p-hugo' }]);
    await expect(bell).toHaveAttribute('aria-pressed', 'true');

    const removed = page.waitForRequest((r) => r.method() === 'DELETE');
    await bell.click();
    expect(new URL((await removed).url()).searchParams.get('member_id')).toBe('in.(p-hugo)');
    await expect(bell).toHaveAttribute('aria-pressed', 'false');
  });

  test('pas d’abonnement sur sa propre liste', async ({ page, openAs }) => {
    await openAs('membre', '/list/p-lucie');
    await expect(page.getByText('Plaid')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Me prévenir par mail' })).toHaveCount(0);
  });

  test('Mon compte : les listes de ses groupes, aucune cochée', async ({ page, openAs }) => {
    await openAs('membre', '/account');
    const boxes = page.getByRole('checkbox');
    await expect(page.locator('.subscription-name')).toHaveText(['Camille', 'Hugo']);
    for (const box of await boxes.all()) await expect(box).not.toBeChecked();
    await page.getByLabel('Hugo').check();
    await expect(page.getByText('Abonné à la liste de Hugo')).toBeVisible();
    await expect(page.getByLabel('Hugo')).toBeChecked();
  });

  test('Mon compte : s’abonner à toutes les listes, puis se désabonner', async ({ page, openAs }) => {
    await openAs('membre', '/account');
    const request = page.waitForRequest((r) => r.method() === 'POST' && r.url().includes('/list_subscriptions'));
    await page.getByRole('button', { name: 'M\'abonner à toutes les listes' }).click();
    expect((await request).postDataJSON()).toEqual([{ member_id: 'p-camille' }, { member_id: 'p-hugo' }]);
    await expect(page.getByLabel('Camille')).toBeChecked();
    await expect(page.getByLabel('Hugo')).toBeChecked();
    await page.getByRole('button', { name: 'Me désabonner de toutes les listes' }).click();
    await expect(page.getByLabel('Camille')).not.toBeChecked();
    await expect(page.getByLabel('Hugo')).not.toBeChecked();
  });
});

test.describe('Mode clair ou sombre', () => {
  const background = (page: Page) =>
    page.evaluate(() => getComputedStyle(document.body).backgroundColor);

  test('suit le système par défaut, puis garde le choix après rechargement', async ({ page, openAs }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await openAs('membre', '/account');
    const html = page.locator('html');
    await expect(page.getByRole('button', { name: 'Système' })).toHaveAttribute('aria-pressed', 'true');
    const light = await background(page);
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(html).toHaveClass(/dark/);
    expect(await background(page)).not.toBe(light);

    await page.getByRole('button', { name: '☀️ Clair' }).click();
    await expect(html).not.toHaveClass(/dark/);
    await page.reload();
    await expect(page.getByRole('button', { name: '☀️ Clair' })).toHaveAttribute('aria-pressed', 'true');
    expect(await background(page)).toBe(light);
  });

  test('le mode sombre est appliqué avant le démarrage du site', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.route(/main-.*\.js/, (route) => route.abort());
    await page.goto('/login');
    await expect(page.locator('html')).toHaveClass(/dark/);
  });

  test('une liste s’imprime en clair', async ({ page, openAs }) => {
    await openAs('membre', '/account');
    await page.getByRole('button', { name: '☀️ Clair' }).click();
    await page.goto('/list/p-hugo');
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('h1')).toBeVisible();
    const ink = () => page.evaluate(() => getComputedStyle(document.querySelector('h1')!).color);
    const light = await ink();
    await page.emulateMedia({ media: 'screen' });
    await page.goto('/account');
    await page.getByRole('button', { name: '🌙 Sombre' }).click();
    await page.goto('/list/p-hugo');
    await expect(page.locator('html')).toHaveClass(/dark/);
    await expect(page.locator('h1')).toBeVisible();
    expect(await ink(), 'clair sur fond sombre à l’écran').not.toBe(light);
    await page.emulateMedia({ media: 'print' });
    expect(await ink()).toBe(light);
  });
});

test.describe('Thème du site', () => {
  test('le thème choisi par l’admin s’applique à tous, même sur la page de connexion', async ({ page }) => {
    await page.route(/rest\/v1\/site_settings/, (route) => route.fulfill({ json: [{ theme: 'halloween' }] }));
    await page.goto('/login');
    await expect(page.locator('body')).toHaveClass('theme-halloween');
  });

  test('un admin change le thème pour tout le monde', async ({ page, openAs }) => {
    await openAs('admin', '/account');
    const apply = page.getByRole('button', { name: 'Appliquer à tout le monde' });
    await expect(apply).toBeDisabled();
    await page.getByLabel('Thème').selectOption('summer');
    const sent = page.waitForRequest(/rpc\/set_site_theme/);
    await apply.click();
    expect((await sent).postDataJSON()).toEqual({ p_theme: 'summer' });
    await expect(page.locator('body')).toHaveClass('theme-summer');
    await expect(apply).toBeDisabled();
  });

  test('un membre ne peut pas changer le thème', async ({ page, openAs }) => {
    await openAs('membre', '/account');
    await expect(page.getByRole('heading', { name: 'Mon compte' })).toBeVisible();
    await expect(page.getByText('Thème du site')).toHaveCount(0);
  });
});

test.describe('Corbeille', () => {
  test('un admin vide la corbeille d’une liste', async ({ page, openAs }) => {
    await openAs('admin', '/list/p-hugo');
    await page.getByRole('button', { name: 'Corbeille' }).click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog.getByText('Vieille idée')).toBeVisible();
    const request = page.waitForRequest(/rpc\/purge_trash/);
    await dialog.first().getByRole('button', { name: 'Tout supprimer' }).click();
    await confirmWith(page, 'Tout supprimer');
    // La base n'efface que ce qui est encore à la corbeille, et jamais une idée payée
    expect((await request).postDataJSON()).toEqual({ p_gift_ids: ['c-vieux1', 'c-vieux2'] });
    await expect(dialog).toHaveCount(0); // La corbeille vidée se ferme
    await expect(page.getByText('Corbeille vidée')).toBeVisible();
  });

  test('chacun peut vider la corbeille de sa propre liste', async ({ page, openAs }) => {
    await openAs('membre', '/list/p-lucie');
    await page.getByRole('button', { name: 'Corbeille' }).click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog.getByText('Idée abandonnée')).toBeVisible();
    await dialog.first().getByRole('button', { name: 'Tout supprimer' }).click();
    await confirmWith(page, 'Tout supprimer');
    await expect(dialog).toHaveCount(0);
  });

  test('un membre ne peut pas vider la corbeille de quelqu’un d’autre', async ({ page, openAs }) => {
    await openAs('membre', '/list/p-hugo');
    await page.getByRole('button', { name: 'Corbeille' }).click();
    await expect(page.locator('dialog[open]').getByText('Vieille idée')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tout supprimer' })).toHaveCount(0);
  });
});

test.describe('Historique (admin)', () => {
  test('montre les mails envoyés et refusés', async ({ page, openAs }) => {
    await openAs('admin', '/history');
    const items = page.locator('.history-item');
    await expect(items.nth(0)).toContainText('📧 a envoyé le mail « Récapitulatif du jour » à Camille, Lucie');
    await expect(items.nth(1)).toContainText('Resend 429 : quota');
    await page.getByLabel('Filtrer par action').selectOption('mail_sent');
    await expect(items).toHaveCount(1);
  });

  test('filtre par auteur : toutes les actions de la personne', async ({ page, openAs }) => {
    await openAs('admin', '/history');
    await page.getByLabel('Filtrer par auteur').selectOption({ label: 'Fait par Hugo' });
    const authors = page.locator('.history-item p > strong:first-child');
    await expect(authors).toHaveCount(39); // 1 sur 3, moins le mail du système
    await expect(authors.filter({ hasNotText: 'Hugo' })).toHaveCount(0);
  });

  test('charge la suite par pages de 50', async ({ page, openAs }) => {
    await openAs('admin', '/history');
    const items = page.locator('.history-item');
    const more = page.getByRole('button', { name: 'Charger plus' });
    await expect(items).toHaveCount(50);
    await more.click();
    await expect(items).toHaveCount(100);
    await more.click();
    await expect(items).toHaveCount(120);
    await expect(more).toHaveCount(0);
  });

  test('les filtres portent sur tout l’historique', async ({ page, openAs }) => {
    await openAs('admin', '/history');
    await page.getByLabel('Filtrer par liste').selectOption({ label: 'Liste de Hugo' });
    const items = page.locator('.history-item');
    await expect(items.filter({ hasText: 'Lucie' }).filter({ hasText: 'liste de Lucie' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Charger plus' }).click();
    await expect(items).toHaveCount(59);
    await page.getByRole('button', { name: 'Réinitialiser' }).click();
    await expect(items).toHaveCount(50);
  });
});

test.describe('Ordre de préférence', () => {
  test('monter une idée avec les gros boutons, enregistré tout de suite', async ({ page, openAs }) => {
    await openAs('admin', '/list/p-hugo');
    await page.getByRole('button', { name: 'Réorganiser' }).click();
    const titles = page.locator('.reorder-item .reorder-title');
    const before = await titles.allTextContents();
    expect(before.length).toBeGreaterThan(1);

    const up = page.getByRole('button', { name: `Monter « ${before[1]} »` });
    const box = (await up.boundingBox())!;
    expect(box.width, 'facile à toucher').toBeGreaterThanOrEqual(44);
    const saved = page.waitForRequest(/rpc\/reorder_gifts/);
    await up.click();
    await saved;
    await expect(titles).toHaveText([before[1], before[0], ...before.slice(2)]);
    await expect(page.getByRole('button', { name: `Monter « ${before[1]} »` })).toBeDisabled();
    // Remontée au-dessus d'un favori : elle devient favorite (Hugo : « Casque de vélo » est favori)
    await expect(page.locator('.reorder-item').nth(0)).toHaveClass(/favorite/);
    await expect(page.getByText(`⭐ « ${before[1]} » devient favori`)).toBeVisible();

    await page.getByRole('button', { name: 'Terminer' }).click();
    await expect(page.locator('.reorder-list')).toHaveCount(0);
  });

  test('glisser-déposer à la souris', async ({ page, openAs }, { project }) => {
    test.skip(!!project.use.isMobile, 'Sur téléphone : les boutons ▲ ▼');
    await openAs('admin', '/list/p-hugo');
    await page.getByRole('button', { name: 'Réorganiser' }).click();
    const titles = page.locator('.reorder-item .reorder-title');
    const before = await titles.allTextContents();
    test.skip(before.length < 3, 'Pas assez d’idées');
    const saved = page.waitForRequest(/rpc\/reorder_gifts/);
    await page.locator('.reorder-item').nth(2).dragTo(page.locator('.reorder-item').nth(0));
    await saved;
    await expect(titles).toHaveText([before[2], before[0], before[1], ...before.slice(3)]);
    await expect(page.locator('.reorder-item').nth(0)).toHaveClass(/favorite/);
  });
});

test('la barre reste en haut : on change de page même en bas de la liste', async ({ page, openAs }) => {
  await openAs('membre', '/list/p-hugo');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.getByRole('link', { name: 'Retour à l\'accueil' })).toBeInViewport();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('menuitem', { name: 'Mes achats' }).click();
  await expect(page).toHaveURL('/purchases');
  await expect(page.getByRole('menu')).toBeHidden(); // Le menu se ferme après le choix
});

test('le logo de la boutique s’affiche en vignette sur la carte', async ({ page, openAs }) => {
  await openAs('membre', '/list/p-hugo');
  const logo = page.locator('.gift-card', { hasText: 'Casque de vélo' }).locator('img.site-icon');
  await expect(logo).toBeVisible();
  await expect(logo).toHaveAttribute('title', 'example.test');
  expect(await logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

  // Aussi dans la fenêtre de modification, en bas à gauche de la photo
  await page.locator('.gift-card', { hasText: 'Casque de vélo' }).getByRole('button', { name: 'Modifier le cadeau' }).click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog.locator('.image-preview-wrapper img.site-icon')).toBeVisible();
  await expect(dialog.getByLabel('Prix', { exact: true })).toHaveValue('60');
  await expect(dialog.locator('.input-suffix', { has: page.getByLabel('Prix', { exact: true }) })).toContainText('€');
});

test.describe('Logo trouvé sur la page (<link rel="icon" href>)', () => {
  const ICON = '/mock-images/logo-trouve.svg';

  test.beforeEach(async ({ page }) => {
    // Fonction Netlify imitée : le logo n'est connu qu'après la lecture de la page
    await page.route('**/.netlify/functions/link-preview*', (route) =>
      route.fulfill({ json: { title: 'Bonnet', image: null, price: 15, icon: ICON } }),
    );
    // La boutique n'a pas de /favicon.ico (comme beaucoup de boutiques Shopify)
    await page.route('**/favicon.ico', (route) => route.fulfill({ status: 404, body: '' }));
  });

  test('ajout : le logo apparaît sous la photo dès que le lien est lu', async ({ page, openAs }) => {
    await openAs('membre', '/list/p-hugo');
    await page.getByRole('button', { name: 'Ajouter une idée' }).click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByLabel('Lien du produit').fill('http://localhost:4210/boutique/bonnet');
    await dialog.getByLabel('Lien du produit').blur();
    await expect(dialog.locator('img.site-icon')).toHaveAttribute('src', ICON);
    await expect(dialog.locator('img.site-icon')).toBeVisible();
  });

  test('modification d’une idée sans logo : il apparaît tout seul, sur la carte aussi', async ({ page, openAs }) => {
    // Idée enregistrée avant les logos, d'une boutique encore inconnue
    await page.route('**/rest/v1/gifts?*', async (route) => {
      const gifts = await (await route.fetch()).json();
      for (const gift of gifts) if (gift.id === 'c-livre') gift.url = 'http://localhost:4210/boutique/livre';
      await route.fulfill({ json: gifts });
    });
    await openAs('membre', '/list/p-hugo');
    const card = page.locator('.gift-card', { hasText: 'Un très long titre' });
    await card.getByRole('button', { name: 'Modifier le cadeau' }).click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog.locator('img.site-icon')).toHaveAttribute('src', ICON);
    await expect(dialog.locator('img.site-icon')).toBeVisible();
    await dialog.getByRole('button', { name: 'Fermer', exact: true }).click();
    await expect(card.locator('img.site-icon')).toBeVisible(); // Gardé pour tout le site
  });
});

test('une idée sans logo prend celui gardé en base pour sa boutique', async ({ page, openAs }) => {
  const lookups: string[] = [];
  page.on('request', (r) => r.url().includes('link-preview') && lookups.push(r.url()));
  await openAs('membre', '/list/p-hugo');
  const card = page.locator('.gift-card', { hasText: 'Tasse' });
  const logo = card.locator('img.site-icon');
  await expect(logo).toBeVisible();
  await expect(logo).toHaveAttribute('src', '/mock-images/logo-boutique.svg');
  await card.getByRole('button', { name: 'Modifier le cadeau' }).click();
  await expect(page.locator('dialog[open] .image-preview-wrapper img.site-icon')).toBeVisible();
  expect(lookups, 'site déjà connu : aucune recherche').toEqual([]);
});

test('carte : favori, modifier et supprimer sur la ligne du prix, à droite', async ({ page, openAs }) => {
  await openAs('membre', '/list/p-hugo');
  const card = page.locator('.gift-card', { hasText: 'Casque de vélo' });
  const price = (await card.locator('.price-tag').boundingBox())!;
  for (const name of ['Marquer comme favori', 'Modifier le cadeau', 'Supprimer le cadeau']) {
    const button = (await card.getByRole('button', { name }).boundingBox())!;
    expect(Math.abs(button.y + button.height / 2 - (price.y + price.height / 2)), name).toBeLessThan(4);
    expect(button.x, name).toBeGreaterThan(price.x + price.width);
  }
  const photo = (await card.locator('.gift-image-preview').boundingBox())!;
  const remove = (await card.getByRole('button', { name: 'Supprimer le cadeau' }).boundingBox())!;
  expect(remove.y, 'sous la photo').toBeGreaterThan(photo.y + photo.height);
});

test('détails d’un cadeau acheté : choisir le jour où il est offert', async ({ page, openAs }) => {
  await openAs('membre', '/list/p-hugo');
  const dialog = page.locator('dialog[open]');
  await page.getByRole('button', { name: 'Tasse' }).click();
  const date = dialog.getByLabel('Offert le');
  await expect(date).toHaveValue('2026-12-25');
  await expect(dialog).toContainText('(Noël)');
  await expect(dialog).toContainText('Hugo découvre chaque achat dans sa liste le jour où il est offert');

  const saved = page.waitForRequest(/rpc\/set_purchase_reveal_on/);
  await date.fill('2026-12-30');
  await date.dispatchEvent('change');
  expect((await saved).postDataJSON()).toEqual({ p_id: 'l-tasse', p_reveal_on: '2026-12-30' });

  // Pas acheté : pas de date
  await dialog.getByRole('button', { name: 'Fermer' }).click();
  await page.getByRole('button', { name: 'Casque de vélo' }).click();
  await expect(dialog.getByText(/offert le/i)).toHaveCount(0);
});

test('idée en plusieurs exemplaires : chacun en achète quelques-uns, avec sa date', async ({ page, openAs }) => {
  await openAs('membre', '/list/p-hugo');
  const card = page.locator('.gift-card', { hasText: 'très long titre' });
  const button = card.getByRole('button', { name: '1 sur 2 achetés' });
  await expect(button).toBeVisible();
  await expect(card.locator('.reveal-badge')).toHaveText(/30 déc\./); // Visible dès la carte

  // La carte ouvre les détails : on choisit combien
  await button.click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog).toContainText('Achats (1 sur 2)');
  await expect(dialog).toContainText('Camille');
  await expect(dialog).toContainText('sera offert le 30 décembre 2026'); // Le lot d'un autre : lu seulement
  await expect(dialog).toContainText('Il en reste 1.');

  // Le jour où il sera offert se choisit en achetant (par défaut : Noël ou l'anniversaire)
  const date = dialog.getByLabel('offert le', { exact: true });
  await expect(date).toHaveValue(/^\d{4}-\d\d-\d\d$/);
  await date.fill('2026-12-30');
  await date.dispatchEvent('change');

  const bought = page.waitForRequest(/rpc\/change_my_purchase/);
  await dialog.getByLabel('J\'en achète').fill('1');
  await dialog.getByRole('button', { name: 'Acheter', exact: true }).click();
  expect((await bought).postDataJSON()).toEqual({ p_gift_id: 'c-livre', p_delta: 1 });
  await expect(page.locator('.toast')).toContainText('1 exemplaire acheté');
});

test('la carte et la fenêtre « Modifier » montrent le jour où c’est offert', async ({ page, openAs }) => {
  await openAs('membre', '/list/p-hugo');
  const card = page.locator('.gift-card', { hasText: 'Tasse' });
  await expect(card.locator('.reveal-badge')).toHaveText(/25 déc\./);

  await card.getByRole('button', { name: 'Modifier le cadeau' }).click();
  const dialog = page.locator('dialog[open]');
  const date = dialog.getByLabel(/Offert le/);
  await expect(date).toHaveValue('2026-12-25');
  await date.fill('2026-12-30');
  await date.dispatchEvent('change');

  const saved = page.waitForRequest(/rpc\/set_purchase_reveal_on/);
  await dialog.getByRole('button', { name: 'Modifier', exact: true }).click();
  expect((await saved).postDataJSON()).toEqual({ p_id: 'l-tasse', p_reveal_on: '2026-12-30' });
});

test('cagnotte : dans « Modifier » (plus dans les détails), partage libre ou égal', async ({ page, openAs }) => {
  await openAs('membre', '/list/p-hugo');
  const dialog = page.locator('dialog[open]');
  await page.getByRole('button', { name: 'Casque de vélo' }).click();
  await expect(dialog.getByText(/Cagnotte|Participations/)).toHaveCount(0);
  await expect(dialog.getByText('Détails', { exact: true })).toBeVisible(); // Ex-« Commentaire »
  await expect(dialog.getByRole('heading', { name: 'Commentaires' }).or(dialog.getByText('Commentaires', { exact: true }))).toBeVisible();
  await dialog.getByRole('button', { name: 'Fermer' }).click();

  await openPot(page, 'Casque de vélo');
  await expect(dialog.getByText('Commentaires', { exact: true })).toHaveCount(0); // On commente dans la vue
  await expect(dialog.getByRole('button', { name: 'Libre', exact: true })).toHaveAttribute('aria-pressed', 'true');

  const saved = page.waitForRequest(/rpc\/set_pot_split/);
  await dialog.getByRole('button', { name: 'Égal', exact: true }).click();
  expect((await saved).postDataJSON()).toEqual({ p_gift_id: 'c-velo', p_equal: true });
  await dialog.getByRole('button', { name: 'Fermer' }).click();

  // Proposé aussi à l'ajout d'une idée
  await page.getByRole('button', { name: 'Ajouter une idée' }).click();
  await expect(page.locator('dialog[open]').getByLabel('👥 Cadeau à plusieurs')).toBeVisible();
});

test('ajouter une idée déjà achetée, avec le jour où elle sera offerte', async ({ page, openAs }) => {
  await openAs('membre', '/list/p-hugo');
  await page.getByRole('button', { name: 'Ajouter une idée' }).click();
  const dialog = page.locator('dialog[open]');
  await dialog.getByLabel('Titre').fill('Gourde');
  await dialog.getByLabel('Oui, par moi').check();
  await dialog.getByLabel('🎁 Offert le').fill('2026-12-30');

  const bought = page.waitForRequest(/rpc\/change_my_purchase/);
  await dialog.getByRole('button', { name: 'Ajouter à la liste' }).click();
  expect((await bought).postDataJSON()).toEqual({ p_gift_id: 'nouvelle-gifts', p_delta: 1 });
  await expect(page.locator('.toast')).toContainText('Cadeau ajouté et marqué comme acheté');
});

test('une fenêtre ouverte : la page derrière ne défile plus', async ({ page, openAs }) => {
  await openAs('membre', '/list/p-hugo');
  const scroll = () => page.evaluate(() => getComputedStyle(document.documentElement).overflow);
  expect(await scroll()).not.toBe('hidden');
  await page.getByRole('button', { name: 'Casque de vélo' }).click();
  await expect(page.locator('dialog[open]')).toBeVisible();
  expect(await scroll()).toBe('hidden');
  await page.locator('dialog[open]').getByRole('button', { name: 'Fermer' }).click();
  await expect.poll(scroll).not.toBe('hidden');
});

test('sur sa propre liste, aucune date de remise (même pour un cadeau acheté)', async ({ page, openAs }) => {
  await openAs('membre', '/list/p-lucie');
  const plaid = page.locator('.gift-card', { hasText: 'Plaid' });
  await expect(plaid.locator('.reveal-badge')).toHaveCount(0);
  await page.getByRole('button', { name: 'Plaid' }).click();
  await expect(page.locator('dialog[open]')).toBeVisible();
  await expect(page.locator('dialog[open]').getByText(/offert le|Achats/i)).toHaveCount(0);
  await page.locator('dialog[open]').getByRole('button', { name: 'Fermer' }).click();

  await plaid.getByRole('button', { name: 'Modifier le cadeau' }).click();
  await expect(page.locator('dialog[open]').getByLabel(/Offert le/)).toHaveCount(0);
  await expect(page.locator('dialog[open]').getByLabel(/Cadeau à plusieurs/)).toHaveCount(0); // Ni la cagnotte
});

test('mes achats : choisir le jour où le cadeau est offert (révélé ce jour-là)', async ({ page, openAs }) => {
  await openAs('membre', '/purchases');
  const tasse = page.locator('.purchase-list li', { hasText: 'Tasse' });
  const date = tasse.getByLabel(/Offert le/);
  await expect(date).toHaveValue('2026-12-25');
  await expect(tasse).toContainText('(Noël)');

  const saved = page.waitForRequest(/rpc\/set_purchase_reveal_on/);
  await date.fill('2026-12-30');
  await date.dispatchEvent('change');
  expect((await saved).postDataJSON()).toEqual({ p_id: 'l-tasse', p_reveal_on: '2026-12-30' });

  // Déjà révélé : rappel, sans champ ; pas encore acheté : rien
  const echarpe = page.locator('.purchase-list li', { hasText: 'Écharpe' });
  await expect(echarpe).toContainText('Révélé à Camille le 25 décembre 2025');
  await expect(echarpe.locator('input[type="date"]')).toHaveCount(0);
  await expect(page.locator('.purchase-list li', { hasText: 'très long titre' }).locator('input[type="date"]')).toHaveCount(0);
});

test('défiler à la molette ne change pas un prix saisi', async ({ page, openAs }, { project }) => {
  test.skip(project.name === 'android' || project.name === 'iphone', 'Pas de molette sur téléphone');
  await openAs('membre', '/list/p-hugo');
  await page.getByRole('button', { name: 'Ajouter une idée' }).click();
  const price = page.getByLabel('Prix', { exact: true });
  await price.fill('18.90');
  await price.hover();
  for (let i = 0; i < 5; i++) {
    await page.mouse.wheel(0, 100);
    await page.waitForTimeout(100); // Un cran à la fois, comme à la main
  }
  expect(Number(await price.inputValue())).toBe(18.9);
});

test('infos utiles : les tailles se choisissent catégorie par catégorie', async ({ page, openAs }) => {
  await openAs('membre', '/list/p-lucie');
  const infos = page.locator('.profile-notes');
  await infos.getByRole('button', { name: /Ajouter/ }).click();
  await expect(infos.locator('.btn-year')).toHaveCount(0); // Tout est replié au départ

  const haut = infos.getByRole('button', { name: /Haut/ });
  const chaussures = infos.getByRole('button', { name: /Chaussures/ });
  await haut.click();
  await infos.getByRole('button', { name: 'M', exact: true }).click();
  await expect(haut).toContainText('M');
  await chaussures.click();
  await expect(haut).toHaveAttribute('aria-expanded', 'false'); // Une seule catégorie ouverte
  await infos.getByRole('button', { name: '43', exact: true }).click();

  const saved = page.waitForRequest((r) => r.method() === 'PATCH' && r.url().includes('/profiles'));
  await infos.getByRole('button', { name: 'Enregistrer' }).click();
  expect((await saved).postDataJSON()).toMatchObject({ sizes: { haut: ['M'], chaussures: ['43'] } });
  await expect(infos).toContainText('👕 Haut');
  await expect(infos.locator('.size-picker')).toHaveCount(0);
});

test('choisir son profil demande une confirmation, dans le site', async ({ page, openAs }) => {
  await openAs('nouveau', '/');
  await expect(page).toHaveURL('/choose-profile');
  const choice = page.locator('.profile-choice').first();
  const name = (await choice.locator('.name').textContent())!.trim();
  const claimed = page.waitForRequest(/rpc\/claim_profile/);

  await choice.click();
  const confirm = page.locator('dialog.confirm-modal');
  await expect(confirm).toContainText(`Tu es bien ${name}`);
  await confirm.getByRole('button', { name: 'Annuler' }).click();
  await expect(confirm).toBeHidden();

  await choice.click();
  await confirm.getByRole('button', { name: 'Oui, c’est moi' }).click();
  await claimed;
});
