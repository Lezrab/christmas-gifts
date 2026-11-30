import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth } from './auth';

// Pages du site : accessibles une fois connecté (avec un profil) ou en mode visiteur
export const siteGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  await auth.ready();

  if (auth.isLoggedIn()) {
    if (!auth.myProfile() && !auth.isAdmin()) return router.parseUrl('/choose-profile');
    return true;
  }
  if (auth.isGuest()) return true;
  return router.parseUrl('/login');
};

// Page de connexion : inutile si on est déjà connecté
export const loginGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  await auth.ready();
  return auth.isLoggedIn() ? router.parseUrl('/') : true;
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
