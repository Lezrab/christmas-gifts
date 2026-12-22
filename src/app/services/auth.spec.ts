import { TestBed } from '@angular/core/testing';

import { Auth } from './auth';
import { Supabase } from './supabase';

describe('Auth : « Voir comme »', () => {
  const me = { id: 'moi', name: 'Moi', avatar_url: '', user_id: 'u1' };
  const chloe = { id: 'chloe', name: 'Chloé', avatar_url: '', user_id: null, deleted_at: null as string | null };

  async function setup(admin: boolean, target: object = chloe) {
    const supabaseMock = {
      client: {
        auth: {
          getSession: () => Promise.resolve({ data: { session: { user: { id: 'u1' } } } }),
          onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
          signOut: () => Promise.resolve({ error: null }),
        },
      },
      getProfileByUserId: () => Promise.resolve(me),
      getProfileById: vi.fn().mockResolvedValue(target),
      isAdmin: () => Promise.resolve(admin),
      getMemberships: (id: string) => Promise.resolve([{ profile_id: id, group_id: 'g-' + id, role: 'admin' }]),
    };
    TestBed.configureTestingModule({ providers: [{ provide: Supabase, useValue: supabaseMock }] });
    const auth = TestBed.inject(Auth);
    await auth.ready();
    return { auth, supabaseMock };
  }

  beforeEach(() => sessionStorage.setItem('previewProfileId', 'chloe'));
  afterEach(() => sessionStorage.clear());

  it('le super-admin prend le profil et les groupes regardés, sans aucun droit de modification', async () => {
    const { auth } = await setup(true);

    expect(auth.myProfile()?.id).toBe('chloe');
    expect(auth.ownProfileId()).toBe('moi');
    expect(auth.myGroupIds()).toEqual(['g-chloe']);
    expect(auth.adminGroupIds()).toEqual([]);
    expect(auth.isAdmin()).toBe(false);
    expect(auth.canEdit()).toBe(false);
  });

  it("n'a aucun effet pour quelqu'un qui n'est pas super-admin", async () => {
    const { auth, supabaseMock } = await setup(false);

    expect(auth.previewProfile()).toBeNull();
    expect(auth.myProfile()?.id).toBe('moi');
    expect(supabaseMock.getProfileById).not.toHaveBeenCalled();
  });

  it('un profil parti à la corbeille ramène à la vue normale', async () => {
    const { auth } = await setup(true, { ...chloe, deleted_at: '2026-12-22' });

    expect(auth.previewProfile()).toBeNull();
    expect(auth.isAdmin()).toBe(true);
    expect(sessionStorage.getItem('previewProfileId')).toBeNull();
  });

  it('la déconnexion y met fin', async () => {
    const { auth } = await setup(true);
    await auth.signOut();

    expect(auth.previewProfile()).toBeNull();
    expect(sessionStorage.getItem('previewProfileId')).toBeNull();
  });
});
