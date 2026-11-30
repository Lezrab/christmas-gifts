import { Routes } from '@angular/router';
import { LandingComponent } from './landing/landing';
import { MemberListComponent } from './member-list-component/member-list-component';
import { LoginComponent } from './login/login';
import { ChooseProfileComponent } from './choose-profile/choose-profile';
import { chooseProfileGuard, loginGuard, siteGuard } from './services/auth.guards';

export const routes: Routes = [
  { path: 'login', component: LoginComponent, canActivate: [loginGuard] },
  { path: 'choose-profile', component: ChooseProfileComponent, canActivate: [chooseProfileGuard] },
  { path: '', component: LandingComponent, canActivate: [siteGuard] },
  { path: 'list/:id', component: MemberListComponent, canActivate: [siteGuard] },
  { path: '**', redirectTo: '' },
];
