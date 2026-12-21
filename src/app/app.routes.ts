import { Routes } from '@angular/router';
import { LoginComponent } from './login/login';
import {
  accountGuard,
  adminGuard,
  chooseProfileGuard,
  loginGuard,
  preload,
  siteGuard,
} from './services/auth.guards';

const landing = () => import('./landing/landing').then((m) => m.LandingComponent);
const account = () => import('./account/account').then((m) => m.AccountComponent);
const purchases = () => import('./purchases/purchases').then((m) => m.PurchasesComponent);
const history = () => import('./history/history').then((m) => m.HistoryComponent);
const list = () =>
  import('./member-list-component/member-list-component').then((m) => m.MemberListComponent);

// La page de connexion est la seule chargée d'office : c'est la première vue sans compte
export const routes: Routes = [
  { path: 'login', component: LoginComponent, canActivate: [loginGuard] },
  // Sans guard : on y arrive depuis le lien du mail, avant d'avoir une session
  {
    path: 'reset-password',
    loadComponent: () =>
      import('./reset-password/reset-password').then((m) => m.ResetPasswordComponent),
  },
  {
    path: 'choose-profile',
    canActivate: [chooseProfileGuard],
    loadComponent: () =>
      import('./choose-profile/choose-profile').then((m) => m.ChooseProfileComponent),
  },
  { path: 'account', canActivate: [preload(account), accountGuard], loadComponent: account },
  { path: 'purchases', canActivate: [preload(purchases), accountGuard], loadComponent: purchases },
  { path: 'history', canActivate: [preload(history), adminGuard], loadComponent: history },
  { path: '', pathMatch: 'full', canActivate: [preload(landing), siteGuard], loadComponent: landing },
  { path: 'list/:id', canActivate: [preload(list), siteGuard], loadComponent: list },
  { path: '**', redirectTo: '' },
];
