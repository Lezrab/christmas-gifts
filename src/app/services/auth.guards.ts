import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth } from './auth';
import { Supabase } from './supabase';

// Télécharge la page pendant la vérification du compte, au lieu d'attendre qu'elle soit finie.
// Seulement avec une session : sinon on part vers la page de connexion.
export const preload =
  (load: () => Promise<unknown>): CanActivateFn =>
  () => {
    inject(Supabase)
      .client.auth.getSession()
      .then(({ data }) => data.session && load())
      .catch(() => {}); // Le routeur réessaiera et signalera l'erreur
    return true;
  };

// Pages du site : accessibles une fois connecté, avec un profil
export const siteGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  await auth.ready();

  if (auth.isLoggedIn()) {
    if (!auth.myProfile() && !auth.isAdmin()) return router.parseUrl('/choose-profile');
    return true;
  }
  return router.parseUrl('/login');
};

// Page de connexion : inutile si on est déjà connecté
export const loginGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  await auth.ready();
  return auth.isLoggedIn() ? router.parseUrl('/') : true;
};

// Mon compte, Mes achats : il suffit d'être connecté. Fermés pendant « Voir comme » : ce sont les
// données du compte connecté, pas celles du profil regardé.
export const accountGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  await auth.ready();
  if (auth.previewProfile()) return router.parseUrl('/');
  return auth.isLoggedIn() ? true : router.parseUrl('/login');
};

// Pages d'administration (historique) : la base vérifie aussi les droits
export const adminGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  await auth.ready();
  return auth.isAdmin() ? true : router.parseUrl('/');
};

// Choix du profil : seulement pour un compte connecté pas encore associé
export const chooseProfileGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  await auth.ready();
  if (!auth.isLoggedIn()) return router.parseUrl('/login');
  if (auth.myProfile()) return router.parseUrl('/');
  return true;
};
