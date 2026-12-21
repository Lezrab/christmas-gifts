import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Session } from '@supabase/supabase-js';
import { ChooseProfileComponent } from './choose-profile';
import { Supabase } from '../services/supabase';
import { Auth } from '../services/auth';

const fakeClient = {
  auth: {
    getSession: () => Promise.resolve({ data: { session: null } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
  },
};

describe('ChooseProfileComponent', () => {
  let component: ChooseProfileComponent;
  let supabaseMock: Record<string, any>;
  const claim = {
    id: 'c1',
    created_at: '2026-12-20T10:00:00Z',
    profile_id: 'p1',
    profile_name: 'Zoé',
  };

  async function setup(initialClaim: typeof claim | null) {
    supabaseMock = {
      client: fakeClient,
      getMyPendingClaim: vi.fn().mockResolvedValue(initialClaim),
      getUnclaimedProfiles: vi.fn().mockResolvedValue([{ id: 'p1', name: 'Zoé', avatar_url: '' }]),
      claimProfile: vi.fn().mockResolvedValue(undefined),
      cancelMyClaim: vi.fn().mockResolvedValue(undefined),
      getProfileByUserId: vi.fn().mockResolvedValue(null),
      isAdmin: vi.fn().mockResolvedValue(false),
      getMemberships: vi.fn().mockResolvedValue([]),
    };

    await TestBed.configureTestingModule({
      imports: [ChooseProfileComponent],
      providers: [provideRouter([]), { provide: Supabase, useValue: supabaseMock }],
    }).compileComponents();

    const auth = TestBed.inject(Auth);
    await auth.ready();
    auth.session.set({ user: { id: 'u1' } } as Session);
    // refresh() relit la session : on la garde « connectée » pour le test
    vi.spyOn(auth, 'refresh').mockResolvedValue();

    const fixture = TestBed.createComponent(ChooseProfileComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  }

  it('choisir un profil crée une demande en attente (pas d’accès direct)', async () => {
    await setup(null);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    supabaseMock['getMyPendingClaim'].mockResolvedValue(claim);

    await component.choose({ id: 'p1', name: 'Zoé', avatar_url: '' });

    expect(supabaseMock['claimProfile']).toHaveBeenCalledWith('p1');
    expect(component.pendingClaim()).toEqual(claim);
  });

  it('affiche la demande en attente au chargement et permet de l’annuler', async () => {
    await setup(claim);
    expect(component.pendingClaim()).toEqual(claim);

    await component.cancelClaim();

    expect(supabaseMock['cancelMyClaim']).toHaveBeenCalled();
    expect(component.pendingClaim()).toBeNull();
  });
});
