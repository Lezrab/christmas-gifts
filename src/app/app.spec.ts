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

  it("n'affiche pas la barre du haut sans être connecté", async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('.user-bar')).toBeNull();
  });
});
