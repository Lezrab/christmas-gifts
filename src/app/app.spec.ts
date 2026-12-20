import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { Supabase } from './services/supabase';
import { Auth } from './services/auth';
import { ThemeService } from './services/theme';

// Client Supabase minimal pour le service Auth (visiteur non connecté)
const supabaseMock = {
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

  it('shows the visitor bar when guest mode is on', async () => {
    TestBed.inject(Auth).setGuest(true);
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).querySelector('.user-bar')?.textContent).toContain(
      'Mode visiteur',
    );
    TestBed.inject(Auth).setGuest(false);
  });
});
