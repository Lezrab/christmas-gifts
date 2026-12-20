import { Routes } from '@angular/router';
import { LandingComponent } from './landing/landing';
import { MemberListComponent } from './member-list-component/member-list-component';
import { LoginComponent } from './login/login';
import { ChooseProfileComponent } from './choose-profile/choose-profile';
import {
  accountGuard,
  adminGuard,
  chooseProfileGuard,
  loginGuard,
  siteGuard,
} from './services/auth.guards';

export const routes: Routes = [
  { path: 'login', component: LoginComponent, canActivate: [loginGuard] },
  // Sans guard : on y arrive depuis le lien du mail, avant d'avoir une session
  {
    path: 'reset-password',
    loadComponent: () =>
      import('./reset-password/reset-password').then((m) => m.ResetPasswordComponent),
  },
  { path: 'choose-profile', component: ChooseProfileComponent, canActivate: [chooseProfileGuard] },
  {
    path: 'account',
    canActivate: [accountGuard],
    loadComponent: () => import('./account/account').then((m) => m.AccountComponent),
  },
  {
    path: 'history',
    canActivate: [adminGuard],
    loadComponent: () => import('./history/history').then((m) => m.HistoryComponent),
  },
  { path: '', component: LandingComponent, canActivate: [siteGuard] },
  { path: 'list/:id', component: MemberListComponent, canActivate: [siteGuard] },
  { path: '**', redirectTo: '' },
];
