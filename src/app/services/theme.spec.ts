import { TestBed } from '@angular/core/testing';
import { Supabase } from './supabase';
import { ThemeService } from './theme';

describe('ThemeService', () => {
  let supabase: Record<string, ReturnType<typeof vi.fn>>;
  const create = () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: Supabase, useValue: supabase }] });
    return TestBed.inject(ThemeService);
  };

  beforeEach(() => {
    localStorage.clear();
    supabase = {
      getSiteTheme: vi.fn().mockResolvedValue('halloween'),
      setSiteTheme: vi.fn().mockResolvedValue(undefined),
    };
  });
  afterEach(() => localStorage.clear());

  it('applique le thème choisi par l’admin, et le retrouve tout de suite à la visite suivante', async () => {
    const svc = create();
    await svc.load();
    expect(svc.theme()).toBe('halloween');
    expect(create().theme()).toBe('halloween'); // Avant même la réponse de la base
  });

  it('garde le réglage habituel si rien n’est choisi, si la valeur est inconnue ou si la base ne répond pas', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const usual = create().theme();
    for (const answer of [Promise.resolve(null), Promise.resolve('pirate'), Promise.reject(new Error('panne'))]) {
      supabase['getSiteTheme'].mockReturnValue(answer);
      const svc = create();
      await svc.load();
      expect(svc.theme()).toBe(usual);
    }
  });

  it('change le thème pour tout le monde, sauf si la base refuse', async () => {
    const svc = create();
    await svc.save('summer');
    expect(supabase['setSiteTheme']).toHaveBeenCalledWith('summer');
    expect(svc.theme()).toBe('summer');

    supabase['setSiteTheme'].mockRejectedValue(new Error('refusé'));
    await expect(svc.save('easter')).rejects.toThrow('refusé');
    expect(svc.theme()).toBe('summer');
  });

  it('laisse la priorité au thème Anniversaire d’une liste', async () => {
    const svc = create();
    svc.setOverride('birthday');
    await svc.load();
    expect(svc.theme()).toBe('birthday');
    svc.setOverride(null);
    expect(svc.theme()).toBe('halloween');
  });
});
