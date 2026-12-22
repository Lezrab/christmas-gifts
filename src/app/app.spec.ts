import { Component } from '@angular/core';
import { Session } from '@supabase/supabase-js';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

@Component({ template: '' })
class EmptyPage {}
import { App } from './app';
import { Supabase } from './services/supabase';
import { Auth } from './services/auth';
import { ThemeService } from './services/theme';

// Client Supabase minimal pour le service Auth (personne n'est connecté)
const supabaseMock = {
  getSiteTheme: () => Promise.resolve(null),
  client: {
    auth: {
      getSession: () => Promise.resolve({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  },
};

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([]), { provide: Supabase, useValue: supabaseMock }],
    }).compileComponents();
    await TestBed.inject(Auth).ready();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('applies the current theme class on <body>', async () => {
    const themeSvc = TestBed.inject(ThemeService);
    themeSvc.setOverride('birthday');
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();

    expect(document.body.classList.contains('theme-birthday')).toBe(true);
    themeSvc.setOverride(null);
  });

  it("affiche le bouton maison partout sauf sur l'accueil", async () => {
    TestBed.inject(Auth).session.set({ user: { id: 'u1', email: 'a@b.fr' } } as Session);
    const router = TestBed.inject(Router);
    router.resetConfig([
      { path: '', component: EmptyPage },
      { path: 'list/:id', component: EmptyPage },
    ]);
    const fixture = TestBed.createComponent(App);
    const el = fixture.nativeElement as HTMLElement;

    await router.navigateByUrl('/list/42');
    await fixture.whenStable();
    expect(el.querySelector('.home-button')?.getAttribute('href')).toBe('/');

    await router.navigateByUrl('/');
    await fixture.whenStable();
    expect(el.querySelector('.home-button')).toBeNull();
  });

  it('avatar à côté du prénom : initiale colorée, ou photo ; « Voir comme » ferme les pages du compte', async () => {
    const auth = TestBed.inject(Auth);
    auth.session.set({ user: { id: 'u1', email: 'a@b.fr' } } as Session);
    auth.myProfile.set({ id: 'p1', name: 'Alice', avatar_url: '' });
    const fixture = TestBed.createComponent(App);
    const el = fixture.nativeElement as HTMLElement;
    const menu = () => el.querySelector('.user-menu')!.textContent;
    await fixture.whenStable();
    expect(el.querySelector('.menu-name .name-avatar')?.textContent).toBe('A');
    expect(el.querySelector('.bar-preview')).toBeNull();
    expect(menu()).toContain('Mes achats');

    const zoe = { id: 'p2', name: 'Zoé', avatar_url: 'https://img.test/zoe.jpg' };
    auth.myProfile.set(zoe);
    auth.previewProfile.set(zoe);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('.bar-preview')?.textContent).toContain('Vue de Zoé');
    expect(el.querySelector('.bar-preview img.name-avatar')?.getAttribute('src')).toBe(zoe.avatar_url);
    expect(menu()).toContain('Quitter la vue de Zoé');
    expect(menu()).not.toMatch(/Mes achats|Mon compte/);
  });

  it("n'affiche pas la barre du haut sans être connecté", async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('.user-bar')).toBeNull();
  });
});
