import { TestBed } from '@angular/core/testing';
import { ModeService } from './mode';

describe('ModeService', () => {
  let change: (e: { matches: boolean }) => void;
  const html = document.documentElement;
  const create = (systemDark: boolean) => {
    vi.stubGlobal('matchMedia', () => ({
      matches: systemDark,
      addEventListener: (_: string, listener: typeof change) => (change = listener),
    }));
    TestBed.resetTestingModule();
    const svc = TestBed.inject(ModeService);
    TestBed.tick();
    return svc;
  };

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    html.classList.remove('dark');
  });

  it('suit le système par défaut, même s’il change en cours de route', () => {
    const svc = create(true);
    expect(svc.mode()).toBe('system');
    expect(html.classList.contains('dark')).toBe(true);
    change({ matches: false });
    TestBed.tick();
    expect(html.classList.contains('dark')).toBe(false);
  });

  it('garde le choix fait sur cet appareil, quel que soit le système', () => {
    create(false).set('dark');
    TestBed.tick();
    expect(html.classList.contains('dark')).toBe(true);
    expect(create(false).mode()).toBe('dark');

    create(true).set('light');
    TestBed.tick();
    expect(html.classList.contains('dark')).toBe(false);
  });

  it('revient au système et oublie le choix', () => {
    const svc = create(true);
    svc.set('light');
    svc.set('system');
    TestBed.tick();
    expect(html.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('mode')).toBeNull();
  });
});
