import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { MemberListComponent } from './member-list-component';
import { Supabase } from '../services/supabase';
import { Gift } from '../models/gift/gift';
import { ProfileGroup } from '../models/group/group';
import { Auth } from '../services/auth';
import { Toast } from '../services/toast';
import { Session } from '@supabase/supabase-js';

// jsdom n'implémente pas showModal()/close() sur <dialog>
if (!HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
}
if (!HTMLDialogElement.prototype.close) {
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
}
// Ni scrollTo() sur les éléments (ouverture des détails d'une idée)
if (!Element.prototype.scrollTo) {
  Element.prototype.scrollTo = () => {};
}

// Client Supabase minimal pour le service Auth (personne n'est connecté au départ)
const fakeClient = {
  auth: {
    getSession: () => Promise.resolve({ data: { session: null } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
  },
};

describe('MemberListComponent', () => {
  let component: MemberListComponent;
  let fixture: ComponentFixture<MemberListComponent>;
  let auth: Auth;
  let supabaseMock: Record<string, ReturnType<typeof vi.fn>>;

  // Simule un compte connecté avec son profil et ses groupes
  const logInAs = (profileId: string, name: string, groups: ProfileGroup[], admin = false) => {
    auth.session.set({ user: { id: 'user-' + profileId } } as Session);
    auth.myProfile.set({ id: profileId, name, avatar_url: '' });
    auth.isSuperAdmin.set(admin);
    auth.myMemberships.set(groups);
  };

  const gifts: Gift[] = [
    {
      id: 'g1',
      created_at: '2026-01-01T00:00:00.000Z',
      member_id: 'member-1',
      title: 'Zebre en peluche',
      image_url: '',
      is_important: false,
      image_from_link_preview: false,
    },
    {
      id: 'g2',
      created_at: '2026-01-01T00:00:00.000Z',
      member_id: 'member-1',
      title: 'Appareil photo',
      image_url: '',
      is_important: true,
      image_from_link_preview: false,
    },
  ];

  beforeEach(async () => {
    supabaseMock = {
      client: fakeClient as any,
      getMemberships: vi
        .fn()
        .mockResolvedValue([{ profile_id: 'member-1', group_id: 'fam', role: 'member' }]),
      getGiftStatuses: vi.fn().mockResolvedValue([]),
      getReceivedGifts: vi.fn().mockResolvedValue([]),
      getProfileById: vi.fn().mockResolvedValue({ id: 'member-1', name: 'Alice' }),
      getGiftsByMember: vi.fn().mockResolvedValue([...gifts]),
      getSiteIcons: vi.fn().mockResolvedValue({}),
      addGift: vi.fn().mockResolvedValue(undefined),
      updateGift: vi.fn().mockResolvedValue({ data: [], error: null }),
      deleteGift: vi.fn().mockResolvedValue(null),
      getContributions: vi.fn().mockResolvedValue([]),
      getAdvances: vi.fn().mockResolvedValue([]),
      getPotSplits: vi.fn().mockResolvedValue([]),
      setPotSplit: vi.fn().mockResolvedValue(undefined),
      setAdvance: vi.fn().mockResolvedValue(undefined),
      setReimbursed: vi.fn().mockResolvedValue(undefined),
      saveContribution: vi.fn().mockResolvedValue(undefined),
      removeContribution: vi.fn().mockResolvedValue(undefined),
      getProfiles: vi.fn().mockResolvedValue([]),
      getGroups: vi.fn().mockResolvedValue([{ id: 'fam', name: 'Famille' }, { id: 'amis', name: 'Amis' }]),
      getGiftPurchases: vi.fn().mockResolvedValue([]),
      changeMyPurchase: vi.fn().mockResolvedValue(1),
      setPurchaseRevealOn: vi.fn().mockResolvedValue(undefined),
      getMySubscriptions: vi.fn().mockResolvedValue([]),
      setSubscriptions: vi.fn().mockResolvedValue(undefined),
      contributeToGift: vi.fn().mockResolvedValue(undefined),
      withdrawContribution: vi.fn().mockResolvedValue(undefined),
      reorderGifts: vi.fn().mockResolvedValue(undefined),
      setGiftPurchased: vi.fn().mockResolvedValue({ data: [], error: null }),
      setGiftImportant: vi.fn().mockResolvedValue({ data: [], error: null }),
      getDeletedGiftsByMember: vi.fn().mockResolvedValue([]),
      restoreGift: vi.fn().mockResolvedValue(null),
      permanentlyDeleteGift: vi.fn().mockResolvedValue({ error: null, kept: 0 }),
      permanentlyDeleteGifts: vi.fn().mockResolvedValue({ error: null, kept: 0 }),
    };

    await TestBed.configureTestingModule({
      imports: [MemberListComponent],
      providers: [
        provideRouter([]),
        { provide: Supabase, useValue: supabaseMock },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ id: 'member-1' }) },
            paramMap: of(convertToParamMap({ id: 'member-1' })),
          },
        },
      ],
    }).compileComponents();

    auth = TestBed.inject(Auth);
    await auth.ready();
    fixture = TestBed.createComponent(MemberListComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('abonnement aux mails', () => {
    const bell = () =>
      [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find((b) =>
        b.textContent?.includes('Me prévenir par mail'),
      );
    const reload = async () => {
      await component.loadMemberData();
      fixture.detectChanges();
    };

    it("n'est pas abonné par défaut, puis s'abonne et se désabonne", async () => {
      logInAs('bob', 'Bob', [{ profile_id: 'bob', group_id: 'fam', role: 'member' }]);
      await reload();
      expect(component.isSubscribed()).toBe(false);
      expect(bell()?.getAttribute('aria-pressed')).toBe('false');

      await component.toggleSubscription();
      expect(supabaseMock['setSubscriptions']).toHaveBeenLastCalledWith(['member-1'], true);
      expect(component.isSubscribed()).toBe(true);

      await component.toggleSubscription();
      expect(supabaseMock['setSubscriptions']).toHaveBeenLastCalledWith(['member-1'], false);
      expect(component.isSubscribed()).toBe(false);
    });

    it('garde son état si la base refuse', async () => {
      logInAs('bob', 'Bob', [{ profile_id: 'bob', group_id: 'fam', role: 'member' }]);
      await reload();
      vi.spyOn(console, 'error').mockImplementation(() => {});
      supabaseMock['setSubscriptions'].mockRejectedValue(new Error('refusé'));
      await component.toggleSubscription();
      expect(component.isSubscribed()).toBe(false);
    });

    it("n'est proposé ni sur sa propre liste, ni sans compte, ni avant la migration", async () => {
      await reload();
      expect(bell()).toBeUndefined();

      logInAs('member-1', 'Alice', [{ profile_id: 'member-1', group_id: 'fam', role: 'member' }]);
      await reload();
      expect(bell()).toBeUndefined();

      logInAs('bob', 'Bob', [{ profile_id: 'bob', group_id: 'fam', role: 'member' }]);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      supabaseMock['getMySubscriptions'].mockRejectedValue(new Error('table absente'));
      await reload();
      expect(bell()).toBeUndefined();
      expect(component.gifts().length).toBe(2);
    });
  });

  describe('droits selon les groupes', () => {
    it('sans compte, on ne peut rien modifier', () => {
      expect(component.canEdit()).toBe(false);
      expect(component.showStatus()).toBe(false);
    });

    it("un membre du même groupe peut agir et voit les statuts", () => {
      logInAs('bob', 'Bob', [{ profile_id: 'bob', group_id: 'fam', role: 'member' }]);

      expect(component.canEdit()).toBe(true);
      expect(component.showStatus()).toBe(true);
      expect(component.canEditInfos()).toBe(false);
    });

    it("une personne d'un autre groupe ne voit pas la liste, même avec le lien", async () => {
      logInAs('zoe', 'Zoé', [{ profile_id: 'zoe', group_id: 'amis', role: 'member' }]);
      supabaseMock['getProfileById'].mockClear();
      supabaseMock['getGiftsByMember'].mockClear();
      await component.loadMemberData();

      expect(component.canEdit()).toBe(false);
      expect(component.noAccess()).toBe(true);
      expect(component.memberName()).toBe('');
      expect(component.gifts()).toEqual([]);
      expect(supabaseMock['getProfileById']).not.toHaveBeenCalled();
      expect(supabaseMock['getGiftsByMember']).not.toHaveBeenCalled();
    });

    it('un profil présent dans deux groupes reste visible des deux', async () => {
      supabaseMock['getMemberships'].mockResolvedValue([
        { profile_id: 'member-1', group_id: 'fam', role: 'member' },
        { profile_id: 'member-1', group_id: 'amis', role: 'member' },
      ]);
      logInAs('zoe', 'Zoé', [{ profile_id: 'zoe', group_id: 'amis', role: 'member' }]);
      await component.loadMemberData();

      expect(component.noAccess()).toBe(false);
      expect(component.memberName()).toBe('Alice');
      expect(component.canEdit()).toBe(true);
    });

    it("un admin du groupe peut modifier les infos du profil", () => {
      logInAs('bob', 'Bob', [{ profile_id: 'bob', group_id: 'fam', role: 'admin' }]);

      expect(component.canEditInfos()).toBe(true);
    });

    it('le super-admin peut tout faire', () => {
      logInAs('zoe', 'Zoé', [], true);

      expect(component.canEdit()).toBe(true);
      expect(component.canEditInfos()).toBe(true);
    });
  });

  describe('« Voir comme » (super-admin)', () => {
    // Le super-admin (profil « admin ») regarde le site comme ce profil
    const previewAs = async (profileId: string, name: string) => {
      logInAs(profileId, name, [{ profile_id: profileId, group_id: 'fam', role: 'member' }], true);
      auth.previewProfile.set({ id: profileId, name, avatar_url: '', user_id: 'user-' + profileId });
      await component.loadMemberData();
      await fixture.whenStable();
      fixture.detectChanges();
    };

    it('sur la liste du profil regardé : idées proposées et achats cachés, rien à modifier', async () => {
      supabaseMock['getGiftsByMember'].mockResolvedValue([gifts[0], { ...gifts[1], proposed_by: 'Bob' }]);
      supabaseMock['getGiftStatuses'].mockClear();
      await previewAs('member-1', 'Alice');

      expect(component.isOwnList()).toBe(true);
      expect(component.gifts().map((g) => g.id)).toEqual(['g1']);
      expect(supabaseMock['getGiftStatuses']).not.toHaveBeenCalled();
      expect(component.canEdit()).toBe(false);
      expect(component.canEditInfos()).toBe(false);
    });

    it('sur la liste d’un autre : achats visibles du point de vue du profil, en lecture seule', async () => {
      const lot = { gift_id: 'g1', units: 1, reveal_on: '2999-12-25', reveal_chosen: false, can_change: true };
      supabaseMock['getGiftPurchases'].mockResolvedValue([
        { ...lot, id: 'l1', buyer_name: 'Bob', user_id: 'user-bob', is_mine: false },
        { ...lot, id: 'l2', buyer_name: 'Admin', user_id: 'user-admin', is_mine: true },
        { ...lot, id: 'l3', buyer_name: 'Mamie', user_id: null, is_mine: false },
      ]);
      supabaseMock['getMySubscriptions'].mockClear();
      await previewAs('bob', 'Bob');

      expect(component.showStatus()).toBe(true);
      expect(component.canEdit()).toBe(false);
      expect(component.lots().map((l) => l.is_mine)).toEqual([true, false, false]);
      expect(supabaseMock['getMySubscriptions']).not.toHaveBeenCalled();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('.add-gift-card')).toBeNull();
      expect([...el.querySelectorAll<HTMLButtonElement>('.found-toggle')].every((b) => b.disabled)).toBe(true);

      component.openDetailsModal(component.gifts()[0]);
      await fixture.whenStable();
      fixture.detectChanges();
      expect(el.querySelector('.comment-form')).toBeNull();
      expect(el.querySelector('.purchases input')).toBeNull();
    });

    it('sur la vraie liste du super-admin : sa surprise reste gardée', async () => {
      auth.ownProfileId.set('member-1');
      supabaseMock['getGiftStatuses'].mockClear();
      await previewAs('bob', 'Bob');

      expect(component.showStatus()).toBe(false);
      expect(supabaseMock['getGiftStatuses']).not.toHaveBeenCalled();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain("C'est ta vraie liste");
    });
  });

  it('loads the member name and sorts gifts with favorites first', () => {
    expect(component.memberName()).toBe('Alice');
    expect(component.gifts().map((g) => g.title)).toEqual(['Appareil photo', 'Zebre en peluche']);
  });

  it('affiche les prix avec leurs centimes : 8.9 → 8,90 €, et 45 → 45 €', async () => {
    supabaseMock['getGiftsByMember'].mockResolvedValue([
      { ...gifts[0], price: 8.9 },
      { ...gifts[1], price: 45 },
    ]);
    await component.loadMemberData();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const prices = [...el.querySelectorAll('.price-tag')].map((p) => p.textContent?.replace(/\s/g, ' '));
    expect(prices).toEqual(['45 €', '8,90 €']); // Favori d'abord
  });

  it('moves a gift to the end of the list once marked as purchased, even if it is a favorite', async () => {
    const event = new Event('click');

    // "Appareil photo" (favori) est acheté, il doit passer derrière "Zebre en peluche"
    await component.togglePurchased(event, gifts[1]);

    expect(component.gifts().map((g) => g.title)).toEqual([
      'Zebre en peluche',
      'Appareil photo',
    ]);
  });

  it('filters gifts by a text search across title and comment', () => {
    component.searchQuery.set('zebre');
    expect(component.filteredGifts().map((g) => g.title)).toEqual(['Zebre en peluche']);

    component.searchQuery.set('appareil');
    expect(component.filteredGifts().map((g) => g.title)).toEqual(['Appareil photo']);

    component.searchQuery.set('inexistant');
    expect(component.filteredGifts()).toEqual([]);
  });

  it('adds a new gift when the buffer has no id', async () => {
    component.newGift = { title: 'Chaussettes', url: '' };

    await component.saveGift();

    expect(supabaseMock['addGift']).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Chaussettes', member_id: 'member-1' }),
      false,
    );
    expect(supabaseMock['updateGift']).not.toHaveBeenCalled();
  });

  it('updates an existing gift when the buffer has an id', async () => {
    component.newGift = { id: 'g1', title: 'Zebre en peluche XL', url: '' };

    await component.saveGift();

    expect(supabaseMock['updateGift']).toHaveBeenCalledWith(
      'g1',
      expect.objectContaining({ title: 'Zebre en peluche XL' }),
    );
    expect(supabaseMock['addGift']).not.toHaveBeenCalled();
  });

  describe('participations', () => {
    const contribution = (over: object = {}) => ({
      id: 'c-bob',
      gift_id: 'g1',
      contributor_name: 'Bob',
      amount: 20,
      created_at: '2026-12-20T10:00:00Z',
      is_mine: true,
      ...over,
    });

    it('participe en un clic, sans montant, puis recharge la cagnotte', async () => {
      supabaseMock['getContributions'].mockResolvedValue([contribution({ amount: null })]);

      await component.contribute(gifts[0]);

      expect(supabaseMock['contributeToGift']).toHaveBeenCalledWith('g1', null);
      expect(component.myContribution('g1')).toBeTruthy();
      expect(component.isSavingPot()).toBe(false);
    });

    it('calcule le total et retire sa participation', async () => {
      component.contributions.set([
        contribution(),
        contribution({ contributor_name: 'Zoé', amount: 30, is_mine: false }),
        contribution({ gift_id: 'g2', amount: 99 }),
      ]);
      expect(component.contributionsFor('g1')).toHaveLength(2);
      expect(component.contributionTotal('g1')).toBe(50);

      // La cagnotte est relue (à parts égales, la part des autres change)
      supabaseMock['getContributions'].mockResolvedValue([
        contribution({ contributor_name: 'Zoé', amount: 30, is_mine: false }),
      ]);
      await component.withdrawContribution(gifts[0]);

      expect(supabaseMock['withdrawContribution']).toHaveBeenCalledWith('g1');
      expect(component.contributionsFor('g1').map((c) => c.contributor_name)).toEqual(['Zoé']);
    });
  });

  describe('cagnotte', () => {
    const contribution = (over: object = {}) => ({
      id: 'c-zoe',
      gift_id: 'g1',
      contributor_name: 'Zoé',
      amount: 45,
      created_at: '2026-12-20T10:00:00Z',
      is_mine: false,
      user_id: 'u-zoe',
      ...over,
    });

    it("montre l'objectif et ce qu'il reste à payer", () => {
      const gift = { ...gifts[0], price: 30, quantity: 2 };
      component.contributions.set([contribution()]);
      expect([component.potGoal(gift), component.potRemaining(gift), component.potPercent(gift)]).toEqual([60, 15, 75]);

      component.contributions.set([contribution({ amount: 90 })]);
      expect([component.potRemaining(gift), component.potPercent(gift)]).toEqual([0, 100]);

      expect(component.potGoal(gifts[0])).toBeNull(); // Prix inconnu : pas d'objectif
    });

    it("avance l'argent puis recharge la cagnotte", async () => {
      supabaseMock['getAdvances'].mockResolvedValue([{ gift_id: 'g1', advancer_name: 'Bob', is_mine: true }]);
      await component.setAdvance(gifts[0], true);
      expect(supabaseMock['setAdvance']).toHaveBeenCalledWith('g1', true);
      expect(component.advanceFor('g1')?.is_mine).toBe(true);
      expect(component.isSavingPot()).toBe(false);
    });

    it('note un remboursement, et remet la case en place si la base refuse', async () => {
      const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: true });
      await component.setReimbursed(contribution(), box);
      expect(supabaseMock['setReimbursed']).toHaveBeenCalledWith('c-zoe', true);
      expect(box.checked).toBe(true);

      vi.spyOn(console, 'error').mockImplementation(() => {});
      supabaseMock['setReimbursed'].mockRejectedValue(new Error('refusé'));
      await component.setReimbursed(contribution(), box);
      expect(box.checked).toBe(false);
    });

    it('sa propre participation est en tête, les autres dans l’ordre d’arrivée', () => {
      component.contributions.set([
        contribution({ id: 'a', contributor_name: 'Zoé' }),
        contribution({ id: 'b', contributor_name: 'Léo' }),
        contribution({ id: 'c', contributor_name: 'Moi', is_mine: true }),
      ]);
      expect(component.contributionsFor('g1').map((c) => c.id)).toEqual(['c', 'a', 'b']);
    });

    it('additionne au centime : 105 € en 9 parts égales font bien 105 €', () => {
      const gift = { ...gifts[0], price: 105 };
      component.contributions.set(
        Array.from({ length: 9 }, (_, i) => contribution({ id: `c${i}`, amount: i < 6 ? 11.67 : 11.66 })),
      );
      expect(component.contributionTotal('g1')).toBe(105);
      expect(component.potRemaining(gift)).toBe(0);
      expect(component.potPercent(gift)).toBe(100);
    });

    it("pas de case « Remboursé » pour qui avance l'argent : c'est lui qu'on rembourse", () => {
      component.advances.set([{ gift_id: 'g1', advancer_name: 'Zoé', is_mine: false, user_id: 'u-zoe' }]);
      expect(component.canBeReimbursed(gifts[0], contribution())).toBe(false);
      expect(component.canBeReimbursed(gifts[0], contribution({ contributor_name: 'Léo', user_id: 'u-leo' }))).toBe(true);
    });

    it('case « Remboursé » seulement quand quelqu’un a payé', () => {
      component.advances.set([]);
      component.lots.set([]);
      expect(component.showReimbursed(gifts[0], contribution())).toBe(false);
      expect(component.showReimbursed(gifts[0], contribution({ is_reimbursed: true }))).toBe(true); // Déjà noté : reste modifiable

      component.advances.set([{ gift_id: 'g1', advancer_name: 'Léo', is_mine: false, user_id: 'u-leo' }]);
      expect(component.showReimbursed(gifts[0], contribution())).toBe(true);
    });

    const group = async () => {
      supabaseMock['getProfiles'].mockResolvedValue([
        { id: 'p-leo', name: 'Léo', user_id: 'u-leo' },
        { id: 'p-ana', name: 'Ana', user_id: 'u-ana' },
        { id: 'p-dehors', name: 'Inconnu' }, // Pas dans les groupes de la liste
        { id: component.memberId, name: 'Titulaire' },
      ]);
      supabaseMock['getMemberships'].mockResolvedValue([
        { profile_id: 'p-leo', group_id: 'fam' }, // Groupe de la liste
        { profile_id: 'p-ana', group_id: 'fam' },
        { profile_id: component.memberId, group_id: 'fam' },
        { profile_id: 'p-dehors', group_id: 'autre-groupe' },
      ]);
      await component['loadPotPeople']();
    };

    it('propose les membres du groupe en un clic, jamais le titulaire de la liste', async () => {
      await group();
      expect(component.potPeople().map((p) => p.name)).toEqual(['Léo', 'Ana']);
      component.contributions.set([contribution({ contributor_name: 'Ana', user_id: 'u-ana' })]);
      expect(component.missingPeople(gifts[0]).map((p) => p.name)).toEqual(['Léo']); // Ana y est déjà

      await component.addPerson(gifts[0], { id: 'p-leo', name: 'Léo', userId: null, label: 'Léo' });
      expect(supabaseMock['saveContribution']).toHaveBeenCalledWith('g1', {
        profileId: 'p-leo', name: 'Léo', amount: null, reimbursed: false,
      });
    });

    it('un prénom tapé : le membre s’il existe, sinon quelqu’un sans compte', async () => {
      await group();
      component.potNameDraft = 'léo ';
      await component.addName(gifts[0]);
      expect(supabaseMock['saveContribution']).toHaveBeenLastCalledWith('g1', expect.objectContaining({ profileId: 'p-leo', name: 'Léo' }));
      expect(component.potNameDraft).toBe('');

      component.potNameDraft = 'Mamie';
      await component.addName(gifts[0]);
      expect(supabaseMock['saveContribution']).toHaveBeenLastCalledWith('g1', expect.objectContaining({ profileId: null, name: 'Mamie' }));
    });

    it('« Tout le groupe » ajoute tout le monde, soi compris, d’un coup', async () => {
      await group();
      component.contributions.set([]);
      component.potAddOpen.set(true);
      await component.addWholeGroup(gifts[0]);
      expect(component.potAddOpen()).toBe(false); // Plus personne à ajouter : replié
      expect(supabaseMock['contributeToGift']).toHaveBeenCalledWith('g1', null);
      expect(supabaseMock['saveContribution']).toHaveBeenCalledTimes(2); // Léo et Ana, pas le titulaire
      expect(supabaseMock['getContributions']).toHaveBeenCalled(); // Relue une seule fois à la fin
    });

    it('le montant se modifie sur la ligne, pour soi ou pour un autre', async () => {
      const input = document.createElement('input');
      input.value = '50';
      await component.setContributionAmount(gifts[0], contribution({ is_reimbursed: true }), input);
      expect(supabaseMock['saveContribution']).toHaveBeenCalledWith('g1', { id: 'c-zoe', amount: 50, reimbursed: true });

      input.value = '';
      await component.setContributionAmount(gifts[0], contribution({ is_mine: true }), input);
      expect(supabaseMock['contributeToGift']).toHaveBeenCalledWith('g1', null);

      supabaseMock['saveContribution'].mockClear();
      input.value = '-3';
      await component.setContributionAmount(gifts[0], contribution(), input);
      expect(supabaseMock['saveContribution']).not.toHaveBeenCalled();
      expect(input.value).toBe('45'); // Remis à l'ancien montant
    });

    describe('prénoms identiques', () => {
      const homonyms = async () => {
        supabaseMock['getProfiles'].mockResolvedValue([
          { id: 'p-leo1', name: 'Léo', user_id: 'u-leo1' },
          { id: 'p-leo2', name: 'Léo', user_id: 'u-leo2' },
        ]);
        supabaseMock['getMemberships'].mockResolvedValue([
          { profile_id: 'p-leo1', group_id: 'fam' },
          { profile_id: 'p-leo2', group_id: 'amis' },
        ]);
        component['memberGroupIds'].set(['fam', 'amis']);
        component['potPeopleOf'] = ''; // Recalcul
        await component['loadPotPeople']();
      };

      it('distingue deux homonymes par leur groupe, et les compare par compte', async () => {
        await homonyms();
        expect(component.potPeople().map((p) => p.label)).toEqual(['Léo (Famille)', 'Léo (Amis)']);

        // L'un des deux participe : l'autre reste proposé
        component.contributions.set([contribution({ contributor_name: 'Léo', user_id: 'u-leo1' })]);
        expect(component.missingPeople(gifts[0]).map((p) => p.label)).toEqual(['Léo (Amis)']);
        expect(component.contributorLabel(component.contributions()[0])).toBe('Léo (Famille)');
      });

      it('un prénom tapé qui désigne plusieurs membres : rien n’est ajouté', async () => {
        await homonyms();
        component.potNameDraft = 'léo';
        await component.addName(gifts[0]);
        expect(supabaseMock['saveContribution']).not.toHaveBeenCalled();
        expect(TestBed.inject(Toast).messages().at(-1)?.text).toMatch(/plusieurs Léo/);
      });

      it('« Tout le groupe » continue après un refus et dit qui manque', async () => {
        await homonyms();
        component.contributions.set([]);
        supabaseMock['saveContribution'].mockRejectedValueOnce(new Error('Léo participe déjà'));
        await component.addWholeGroup(gifts[0]);
        expect(supabaseMock['saveContribution']).toHaveBeenCalledTimes(2); // Le second Léo est quand même tenté
        expect(TestBed.inject(Toast).messages().at(-1)?.text).toMatch(/Pas pu ajouter : Léo \(Famille\)/);
      });

      it('un achat à part d’un homonyme ne compte pas dans la cagnotte de l’autre', () => {
        const verres = { ...gifts[0], price: 10, quantity: 3 };
        component.contributions.set([contribution({ contributor_name: 'Léo', user_id: 'u-leo1' })]);
        component.lots.set([
          { id: 'l', gift_id: 'g1', buyer_name: 'Léo', units: 1, reveal_on: '2026-12-25', reveal_chosen: false, is_mine: false, can_change: false, user_id: 'u-leo2' },
        ]);
        expect(component.potGoal(verres)).toBe(20); // 3 verres, dont 1 acheté à part par l'autre Léo
      });
    });

    it('retire la participation de quelqu’un d’autre', async () => {
      await component.removeContribution(contribution());
      expect(supabaseMock['removeContribution']).toHaveBeenCalledWith('c-zoe');
    });
  });
  describe('date de remise', () => {
    const day = (offset: number) =>
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(Date.now() + offset * 86_400_000));

    const lot = (over: object = {}) => ({
      id: 'lot1',
      gift_id: 'g1',
      buyer_name: 'Zoé',
      units: 1,
      reveal_on: day(5),
      reveal_chosen: false,
      is_mine: false,
      can_change: true,
      ...over,
    });

    it('la fenêtre « Modifier » change aussi la date de remise de ses achats', async () => {
      vi.spyOn(component, 'showStatus').mockReturnValue(true);
      component.lots.set([lot({ can_change: true }), lot({ id: 'autre', can_change: false })]);
      component.openGiftUpdateModal(gifts[0]);
      expect(component.editableLots().map((l) => l.id)).toEqual(['lot1']); // Seulement ceux qu'on peut changer

      component.revealEdits['lot1'] = day(9);
      await component.saveGift();
      expect(supabaseMock['setPurchaseRevealOn']).toHaveBeenCalledWith('lot1', day(9));

      // Date passée : rien n'est enregistré
      supabaseMock['updateGift'].mockClear();
      component.lots.set([lot({ can_change: true })]);
      component.openGiftUpdateModal(gifts[0]);
      component.revealEdits['lot1'] = '2000-01-01';
      await component.saveGift();
      expect(supabaseMock['updateGift']).not.toHaveBeenCalled();
      expect(component.giftError()).toMatch(/date de remise/);
    });

    it('pas de date dans la fenêtre « Modifier » sur sa propre liste', () => {
      vi.spyOn(component, 'showStatus').mockReturnValue(false);
      component.lots.set([lot({ can_change: true })]);
      component.openGiftUpdateModal(gifts[0]);
      expect(component.editableLots()).toEqual([]);
    });

    it('enregistre le jour où un achat est offert, puis relit les achats', async () => {
      supabaseMock['getGiftPurchases'].mockResolvedValue([lot({ reveal_chosen: true })]);
      await component.changeRevealOn(lot(), day(5));
      expect(supabaseMock['setPurchaseRevealOn']).toHaveBeenCalledWith('lot1', day(5));
      expect(component.lotsFor('g1')[0].reveal_chosen).toBe(true);

      await component.changeRevealOn(lot(), null); // Retour à Noël / l'anniversaire
      expect(supabaseMock['setPurchaseRevealOn']).toHaveBeenLastCalledWith('lot1', null);
    });

    it('refuse une date passée sans rien envoyer', async () => {
      await component.changeRevealOn(lot(), day(-1));
      expect(supabaseMock['setPurchaseRevealOn']).not.toHaveBeenCalled();
    });

    it('nomme la date habituelle', () => {
      expect(component.revealOccasion(lot({ reveal_on: '2026-12-25' }))).toBe('Noël');
      expect(component.revealOccasion(lot({ reveal_on: '2027-03-02' }))).toBe('son anniversaire');
    });
  });

  describe('achat par exemplaires', () => {
    const verres = { ...gifts[0], quantity: 3 };
    const lot = (over: object = {}) => ({
      id: 'lot1', gift_id: 'g1', buyer_name: 'Zoé', units: 2, reveal_on: '2026-12-25',
      reveal_chosen: false, is_mine: false, can_change: false, ...over,
    });

    it('la carte montre le jour où chaque achat est offert (sans l’année en cours)', () => {
      const year = component.today.slice(0, 4);
      component.lots.set([
        lot({ reveal_on: `${year}-12-30` }),
        lot({ id: 'lot2', reveal_on: '2099-03-02' }),
        lot({ id: 'lot3', reveal_on: `${year}-12-30` }), // Même jour : une seule fois
      ]);
      expect(component.revealDatesLabel(verres)).toBe('30 déc. · 2 mars 2099');
      component.lots.set([]);
      expect(component.revealDatesLabel(verres)).toBe('');
    });

    it('compte les exemplaires pris et ceux qui restent', () => {
      component.lots.set([lot(), lot({ id: 'lot2', gift_id: 'g2', units: 5 })]);
      expect([component.boughtUnits(verres), component.remainingUnits(verres)]).toEqual([2, 1]);
      expect(component.purchaseLabel(verres)).toBe('2 sur 3 achetés');
      expect(component.purchaseLabel({ ...verres, is_purchased: true })).toBe('✓ Acheté');
      component.lots.set([]);
      expect(component.purchaseLabel(verres)).toBe('Marquer comme acheté');
    });

    it('achète quelques exemplaires, relit « acheté », et propose d’annuler', async () => {
      const toast = TestBed.inject(Toast);
      const show = vi.spyOn(toast, 'show');
      component.gifts.set([verres]);
      supabaseMock['getGiftStatuses'].mockResolvedValue([{ gift_id: 'g1', is_purchased: true, reserved_by: null }]);

      await component.changeMyPurchase(verres, 3);

      expect(supabaseMock['changeMyPurchase']).toHaveBeenCalledWith('g1', 3);
      expect(component.gifts()[0].is_purchased).toBe(true);
      expect(show).toHaveBeenLastCalledWith('3 exemplaires achetés', 'success', expect.objectContaining({ label: 'Annuler' }));

      await show.mock.lastCall![2]!.run();
      expect(supabaseMock['changeMyPurchase']).toHaveBeenLastCalledWith('g1', -3);
    });

    it('« J’en achète » enregistre aussi le jour où ils seront offerts, s’il a été changé', async () => {
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(Date.now() + 6 * 86_400_000));
      component.gifts.set([verres]);
      supabaseMock['getGiftPurchases'].mockResolvedValue([lot({ id: 'mon-lot', is_mine: true, units: 1, can_change: true })]);

      await component.changeMyPurchase(verres, 1, true, day);
      expect(supabaseMock['setPurchaseRevealOn']).toHaveBeenCalledWith('mon-lot', day);

      // Date pas touchée : la date habituelle reste (rien d'envoyé)
      supabaseMock['setPurchaseRevealOn'].mockClear();
      await component.changeMyPurchase(verres, 1, true, '');
      expect(supabaseMock['setPurchaseRevealOn']).not.toHaveBeenCalled();
    });

    it('« J’en achète » refuse une date passée avant d’acheter', async () => {
      await component.changeMyPurchase(verres, 1, true, '2000-01-01');
      expect(supabaseMock['changeMyPurchase']).not.toHaveBeenCalled();
    });

    it('refuse plus d’exemplaires qu’il n’en reste', async () => {
      component.lots.set([lot()]);
      await component.changeMyPurchase(verres, 2);
      expect(supabaseMock['changeMyPurchase']).not.toHaveBeenCalled();
    });

    it('la cagnotte ne vise que les exemplaires qui ne sont pas achetés à part', () => {
      const gift = { ...verres, price: 10 };
      component.contributions.set([
        { id: 'k1', gift_id: 'g1', contributor_name: 'Léo', amount: 5, created_at: '2026-12-20T10:00:00Z', is_mine: false },
      ]);
      // Zoé en a acheté 2 seule (elle ne participe pas) ; Léo, qui participe, en a acheté 1
      component.lots.set([lot(), lot({ id: 'lot2', buyer_name: 'Léo', units: 1 })]);
      expect(component.potGoal(gift)).toBe(10);
      // Une seule pièce : la cagnotte couvre toujours le cadeau entier
      expect(component.potGoal({ ...gift, quantity: 1 })).toBe(10);
    });

    it('sur la carte, une idée en plusieurs exemplaires ouvre les détails au lieu de tout cocher', async () => {
      const open = vi.spyOn(component, 'openDetailsModal').mockImplementation(() => {});
      await component.togglePurchased(new Event('click'), verres);
      expect(open).toHaveBeenCalledWith(verres);
      expect(supabaseMock['setGiftPurchased']).not.toHaveBeenCalled();
    });
  });

  describe('ordre de préférence', () => {
    it("favoris toujours en haut, puis l'ordre choisi, les achetés restent à la fin", () => {
      component.gifts.set([]);
      const list = [
        { ...gifts[0], id: 'a', title: 'A', position: 2 },
        { ...gifts[0], id: 'b', title: 'B', position: 1 },
        { ...gifts[1], id: 'c', title: 'C (favori non classé)', position: null },
        { ...gifts[0], id: 'd', title: 'D acheté', position: 0, is_purchased: true },
      ];
      // On passe par patchGiftLocally (privé) via un déplacement neutre : on trie directement
      component.gifts.set((component as any).sortGifts(list));

      expect(component.gifts().map((g) => g.id)).toEqual(['c', 'b', 'a', 'd']);
    });

    it("déplace une idée et enregistre l'ordre complet", async () => {
      component.gifts.set([
        { ...gifts[0], id: 'a', title: 'A' },
        { ...gifts[0], id: 'b', title: 'B' },
        { ...gifts[0], id: 'c', title: 'C' },
      ]);

      await component.moveGift(new Event('click'), component.gifts()[2], -1);

      expect(component.gifts().map((g) => g.id)).toEqual(['a', 'c', 'b']);
      expect(component.gifts().map((g) => g.position)).toEqual([1, 2, 3]);
      expect(supabaseMock['reorderGifts']).toHaveBeenCalledWith('member-1', ['a', 'c', 'b']);
    });

    it("remet l'ordre précédent si l'enregistrement échoue", async () => {
      supabaseMock['reorderGifts'].mockRejectedValueOnce(new Error('refusé'));
      component.gifts.set([
        { ...gifts[0], id: 'a', title: 'A' },
        { ...gifts[0], id: 'b', title: 'B' },
      ]);

      await component.moveGift(new Event('click'), component.gifts()[0], 1);

      expect(component.gifts().map((g) => g.id)).toEqual(['a', 'b']);
    });

    it('seul le titulaire ou un admin peut réorganiser', () => {
      logInAs('bob', 'Bob', [{ profile_id: 'bob', group_id: 'fam', role: 'member' }]);
      expect(component.canReorder()).toBe(false);

      logInAs('member-1', 'Alice', [{ profile_id: 'member-1', group_id: 'fam', role: 'member' }]);
      expect(component.canReorder()).toBe(true);
    });
  });

  it('sur sa liste, affiche les cadeaux reçus même proposés par un autre (cachés jusque-là)', async () => {
    logInAs('member-1', 'Alice', [{ profile_id: 'member-1', group_id: 'fam', role: 'member' }]);
    supabaseMock['getReceivedGifts'].mockResolvedValue([
      {
        gift_id: 'g-secret',
        purchased_at: '2026-12-01T10:00:00Z',
        revealed_on: '2026-12-25',
        offered_by: 'Maman, Paul',
        title: 'Vélo',
        comment: null,
        url: null,
        price: 300,
        image_url: null,
        quantity: 1,
        proposed_by: 'Maman',
        created_at: '2026-11-20T10:00:00Z',
      },
      { ...{ gift_id: 'g1', purchased_at: '2026-12-02T10:00:00Z', revealed_on: '2026-12-25' }, offered_by: null, title: 'Zebre en peluche', comment: null, url: null, price: null, image_url: null, quantity: 1, proposed_by: null, created_at: '2026-01-01T00:00:00.000Z' },
    ]);

    await component.loadMemberData();

    expect(component.receivedGifts().map((g) => g.title)).toEqual(['Vélo', 'Zebre en peluche']);
    expect(component.receivedGifts()[0].received.offered_by).toBe('Maman, Paul');
    // Le cadeau reçu sort de la liste active
    expect(component.gifts().map((g) => g.id)).toEqual(['g2']);
  });

  it('cadeaux reçus : même style que « acheté », avec le logo du site et qui l’a offert', async () => {
    logInAs('member-1', 'Alice', [{ profile_id: 'member-1', group_id: 'fam', role: 'member' }]);
    const received = { purchased_at: '2026-12-02T10:00:00Z', revealed_on: '2026-12-25', offered_by: 'Maman, Paul', comment: null, price: null, image_url: null, quantity: 1, proposed_by: null, created_at: '2026-01-01T00:00:00.000Z' };
    supabaseMock['getGiftsByMember'].mockResolvedValue([
      { ...gifts[0], url: 'https://a.fr/x', site_icon: 'https://a.fr/exact.png' },
      gifts[1],
    ]);
    supabaseMock['getReceivedGifts'].mockResolvedValue([
      { ...received, gift_id: 'g1', title: 'Zebre en peluche', url: 'https://a.fr/x' },
      // Idée d'un autre, cachée jusque-là : le logo gardé pour son site
      { ...received, gift_id: 'g-secret', title: 'Vélo', url: 'https://www.shop.fr/velo', proposed_by: 'Maman' },
    ]);
    supabaseMock['getSiteIcons'].mockResolvedValue({ 'shop.fr': 'https://cdn.shop.fr/logo.png' });

    await component.loadMemberData();
    await vi.waitFor(() =>
      expect(component.receivedGifts().map((g) => component.siteIcon(g))).toEqual([
        'https://a.fr/exact.png',
        'https://cdn.shop.fr/logo.png',
      ]),
    );
    fixture.detectChanges();

    const cards = [
      ...fixture.nativeElement.querySelectorAll('.received-section .gift-card.purchased'),
    ] as HTMLElement[];
    expect(cards).toHaveLength(2);
    expect(cards[0].querySelector('.site-icon')).not.toBeNull();
    expect(cards[0].textContent).toContain('✓ Reçu');
    expect(cards[0].textContent).toContain('Offert par Maman, Paul');
  });

  it('sur sa liste, une idée en plusieurs exemplaires reste tant qu’ils ne sont pas tous reçus', async () => {
    logInAs('member-1', 'Alice', [{ profile_id: 'member-1', group_id: 'fam', role: 'member' }]);
    supabaseMock['getGiftsByMember'].mockResolvedValue([{ ...gifts[0], quantity: 3 }, gifts[1]]);
    supabaseMock['getReceivedGifts'].mockResolvedValue([
      { gift_id: 'g1', purchased_at: '2026-12-02T10:00:00Z', revealed_on: '2026-12-25', offered_by: 'Zoé', title: 'Zebre en peluche', comment: null, url: null, price: null, image_url: null, quantity: 2, proposed_by: null, created_at: '2026-01-01T00:00:00.000Z' },
    ]);

    await component.loadMemberData();

    expect(component.receivedGifts().map((g) => [g.title, g.quantity])).toEqual([['Zebre en peluche', 2]]);
    expect(component.gifts().map((g) => g.id)).toEqual(['g2', 'g1']); // Toujours dans la liste
    expect(component.receivedUnits().get('g1')).toBe(2);
  });

  it('enregistre la quantité, bornée entre 1 et 99', async () => {
    component.newGift = { title: 'Verres', url: '', quantity: 150 };

    await component.saveGift();

    expect(supabaseMock['addGift']).toHaveBeenCalledWith(expect.objectContaining({ quantity: 99 }), false);
  });

  describe('aperçu automatique du lien', () => {
    const preview = (data: object) =>
      vi.spyOn(window, 'fetch').mockResolvedValue(new Response(JSON.stringify(data), { status: 200 }));

    afterEach(() => vi.restoreAllMocks());

    it('remplit le titre et la photo pour une nouvelle idée', async () => {
      const fetchSpy = preview({ title: 'Casque', image: 'https://i/c.jpg' });
      component.openGiftModal();
      component.newGift.url = 'https://boutique.fr/casque';

      await component.onUrlPaste();

      expect(fetchSpy).toHaveBeenCalledWith(
        `/.netlify/functions/link-preview?q=${encodeURIComponent('https://boutique.fr/casque')}`,
        expect.anything(),
      );
      expect(component.newGift).toMatchObject({
        title: 'Casque',
        image_url: 'https://i/c.jpg',
        image_from_link_preview: true,
      });
      expect(component.previewFilled()).toBe(true);
    });

    it('ne remplace pas ce qui a été saisi à la main', async () => {
      preview({ title: 'Casque', image: 'https://i/c.jpg' });
      component.openGiftModal();
      Object.assign(component.newGift, {
        url: 'https://boutique.fr/casque',
        title: 'Mon titre',
        image_url: 'https://moi/photo.jpg',
        image_from_link_preview: false,
      });

      await component.onUrlPaste();

      expect(component.newGift).toMatchObject({
        title: 'Mon titre',
        image_url: 'https://moi/photo.jpg',
      });
    });

    it('ajoute https:// et ne relance pas pour le même lien', async () => {
      const fetchSpy = preview({ title: 'Pull' });
      component.openGiftModal();
      component.newGift.url = 'www.boutique.fr/pull';

      await component.onUrlPaste();
      await component.onUrlPaste(); // ex : collage puis sortie du champ

      expect(component.newGift.url).toBe('https://www.boutique.fr/pull');
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it("ne relance pas l'aperçu à l'ouverture d'une idée existante", async () => {
      const fetchSpy = preview({ title: 'Autre' });
      component.openGiftUpdateModal({ ...gifts[0], url: 'https://boutique.fr/zebre', site_icon: 'https://b/l.png' });

      await component.onUrlPaste();

      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('cherche le logo d’une idée enregistrée sans logo, sans toucher au reste', async () => {
      const fetchSpy = preview({ title: 'Autre', price: 1, icon: 'https://boutique.fr/logo.png' });
      component.openGiftUpdateModal({ ...gifts[0], url: 'https://boutique.fr/zebre' });

      await vi.waitFor(() => expect(component.newGift.site_icon).toBe('https://boutique.fr/logo.png'));
      expect(fetchSpy).toHaveBeenCalledWith(
        `/.netlify/functions/link-preview?q=${encodeURIComponent('https://boutique.fr/zebre')}&only=page`,
        expect.anything(),
      );
      expect(component.newGift.title).toBe(gifts[0].title);
      expect(component.newGift.price).toBe(gifts[0].price);
    });

    it('remplit le prix et garde le logo du site', async () => {
      preview({ title: 'Casque', price: 59.9, icon: 'https://boutique.fr/logo.png' });
      component.openGiftModal();
      component.newGift.url = 'https://boutique.fr/casque';

      await component.onUrlPaste();

      expect(component.newGift).toMatchObject({ price: 59.9, site_icon: 'https://boutique.fr/logo.png' });
    });

    it('ne remplace pas un prix saisi, et oublie le logo de l’ancien lien', async () => {
      preview({ price: 59.9 }); // Aperçu sans logo
      component.openGiftUpdateModal({
        ...gifts[0],
        price: 45,
        url: 'https://autre.fr/a',
        site_icon: 'https://autre.fr/logo.png',
      });
      component.newGift.url = 'https://boutique.fr/casque';

      await component.onUrlPaste();

      expect(component.newGift.price).toBe(45);
      expect(component.newGift.site_icon).toBeNull();
    });
  });

  it('logo du site : celui trouvé, sinon l’icône habituelle du site', () => {
    expect(component.siteIcon({ ...gifts[0], url: 'https://b.fr/x', site_icon: 'https://cdn.b.fr/l.png' })).toBe(
      'https://cdn.b.fr/l.png',
    );
    expect(component.siteIcon({ ...gifts[0], url: 'https://www.b.fr/x?y=1' })).toBe('https://www.b.fr/favicon.ico');
    expect(component.siteIcon({ ...gifts[0], url: '' })).toBeNull();
    expect(component.siteIcon({ ...gifts[0], url: 'javascript:alert(1)' })).toBeNull();
    expect(component.siteName({ ...gifts[0], url: 'https://www.b.fr/x' })).toBe('b.fr');
  });

  it('copie chez nous la photo d’une idée encore chez la boutique', async () => {
    const copy = 'https://base.supabase.co/storage/v1/object/public/human_image_url/lien/a.jpg';
    const fetchSpy = vi
      .spyOn(window, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ image: copy }), { status: 200 }));
    const gift = {
      ...gifts[0],
      url: 'https://b.fr/x',
      site_icon: 'https://b.fr/logo.png',
      image_url: 'https://cdn.b.fr/photo.jpg',
      image_from_link_preview: true,
    };

    component.openGiftUpdateModal(gift);

    await vi.waitFor(() => expect(component.newGift.image_url).toBe(copy));
    expect(fetchSpy).toHaveBeenCalledWith(
      `/.netlify/functions/link-preview?q=${encodeURIComponent('https://cdn.b.fr/photo.jpg')}&only=image`,
      expect.anything(),
    );

    // Photo déjà chez nous, ou envoyée à la main : rien à copier
    fetchSpy.mockClear();
    component.openGiftUpdateModal({ ...gift, image_url: copy });
    component.openGiftUpdateModal({ ...gift, image_from_link_preview: false });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('logos gardés en base : pour toutes les idées du site, sans nouvelle recherche', async () => {
    const shop = { ...gifts[0], url: 'https://www.shop.fr/a' };
    supabaseMock['getGiftsByMember'].mockResolvedValue([shop]);
    supabaseMock['getSiteIcons'].mockResolvedValue({ 'shop.fr': 'https://cdn.shop.fr/logo.png' });

    await component.loadMemberData();

    await vi.waitFor(() => expect(component.siteIcon(shop)).toBe('https://cdn.shop.fr/logo.png'));
    expect(supabaseMock['getSiteIcons']).toHaveBeenCalledWith(['shop.fr']);
    const fetchSpy = vi.spyOn(window, 'fetch');
    component.openGiftUpdateModal(shop);
    expect(fetchSpy).not.toHaveBeenCalled(); // Site déjà connu : pas de recherche
    fetchSpy.mockRestore();
  });

  it('validates URLs before accepting them', () => {
    expect(component.isValidUrl('https://example.com')).toBe(true);
    expect(component.isValidUrl('not-a-url')).toBe(false);
    expect(component.isValidUrl('')).toBe(false);
    expect(component.isValidUrl(undefined)).toBe(false);
  });

  it('marks a gift as purchased and toggles it back', async () => {
    const event = new Event('click');

    await component.togglePurchased(event, gifts[0]);
    expect(supabaseMock['setGiftPurchased']).toHaveBeenCalledWith('g1', true);
    expect(component.gifts().find((g) => g.id === 'g1')?.is_purchased).toBe(true);

    const purchased = { ...gifts[0], is_purchased: true };
    await component.togglePurchased(event, purchased);
    expect(supabaseMock['setGiftPurchased']).toHaveBeenCalledWith('g1', false);
  });

  it('marks a gift as favorite and toggles it back', async () => {
    const event = new Event('click');

    await component.toggleImportant(event, gifts[0]);
    expect(supabaseMock['setGiftImportant']).toHaveBeenCalledWith('g1', true);
    expect(component.gifts().find((g) => g.id === 'g1')?.is_important).toBe(true);

    const favorite = { ...gifts[0], is_important: true };
    await component.toggleImportant(event, favorite);
    expect(supabaseMock['setGiftImportant']).toHaveBeenCalledWith('g1', false);
  });

  it('sends the gift to the trash and moves it out of the active list', async () => {
    const event = new Event('click');

    await component.deleteGift(event, 'g1');

    expect(supabaseMock['deleteGift']).toHaveBeenCalledWith('g1');
    expect(component.gifts().find((g) => g.id === 'g1')).toBeUndefined();
  });

  it('loads the deleted gifts when opening the trash', async () => {
    supabaseMock['getDeletedGiftsByMember'].mockResolvedValueOnce([gifts[0]]);

    await component.openTrash();

    expect(supabaseMock['getDeletedGiftsByMember']).toHaveBeenCalledWith('member-1');
    expect(component.deletedGifts()).toEqual([gifts[0]]);
  });

  it('restores a gift from the trash and refreshes the active list', async () => {
    component.deletedGifts.set([gifts[0]]);

    await component.restoreGift('g1');

    expect(supabaseMock['restoreGift']).toHaveBeenCalledWith('g1');
    expect(component.deletedGifts()).toEqual([]);
  });

  it('permanently deletes a gift after confirmation', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    component.deletedGifts.set([gifts[0]]);

    await component.permanentlyDeleteGift('g1');

    expect(supabaseMock['permanentlyDeleteGift']).toHaveBeenCalledWith('g1');
    expect(component.deletedGifts()).toEqual([]);
  });

  it('does not permanently delete a gift when the confirmation is cancelled', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    component.deletedGifts.set([gifts[0]]);

    await component.permanentlyDeleteGift('g1');

    expect(supabaseMock['permanentlyDeleteGift']).not.toHaveBeenCalled();
  });

  it('explique pourquoi une idée sans titre ne part pas', async () => {
    component.newGift = { title: '  ' };
    await component.saveGift();
    expect(supabaseMock['addGift']).not.toHaveBeenCalled();
    expect(component.giftError()).toContain('titre');
  });

  it("affiche l'erreur de la base et garde la saisie", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    supabaseMock['addGift'].mockRejectedValue(new Error('refusé'));
    component.newGift = { title: 'Gants' };
    await component.saveGift();
    expect(component.giftError()).toContain('refusé');
    expect(component.newGift.title).toBe('Gants');
    expect(component.isSavingGift()).toBe(false);
  });

  it('vide la corbeille après confirmation seulement', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    component.deletedGifts.set([...gifts]);
    await component.emptyTrash();
    expect(supabaseMock['permanentlyDeleteGifts']).not.toHaveBeenCalled();

    confirmSpy.mockReturnValue(true);
    await component.emptyTrash();
    component.trashModal.nativeElement.showModal();
    component.deletedGifts.set([...gifts]);
    await component.emptyTrash();
    expect(supabaseMock['permanentlyDeleteGifts']).toHaveBeenLastCalledWith(['g1', 'g2']);
    expect(component.deletedGifts()).toEqual([]);
    expect(component.trashModal.nativeElement.open).toBe(false);
  });

  it('garde la corbeille affichée si la suppression échoue', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    supabaseMock['permanentlyDeleteGifts'].mockResolvedValue({ error: new Error('refusé'), kept: 0 });
    component.deletedGifts.set([...gifts]);
    await component.emptyTrash();
    expect(component.deletedGifts().length).toBe(2);
  });

  it('explique pourquoi une idée payée reste dans la corbeille', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    supabaseMock['permanentlyDeleteGifts'].mockResolvedValue({ error: null, kept: 1 });
    supabaseMock['getDeletedGiftsByMember'].mockResolvedValue([gifts[0]]);
    component.deletedGifts.set([...gifts]);
    await component.emptyTrash();
    expect(component.deletedGifts()).toEqual([gifts[0]]);
    expect(TestBed.inject(Toast).messages().at(-1)?.text).toMatch(/déjà acheté ou avec une cagnotte/);
  });

  describe('cagnotte à parts égales ou à montant libre', () => {
    it('change la répartition puis relit la cagnotte (parts recalculées par la base)', async () => {
      supabaseMock['getPotSplits'].mockResolvedValue(['g1']);
      await component.setPotSplit(gifts[0], true);
      expect(supabaseMock['setPotSplit']).toHaveBeenCalledWith('g1', true);
      expect(supabaseMock['getContributions']).toHaveBeenCalled();
      expect(component.isEqualSplit('g1')).toBe(true);

      // Déjà à parts égales : rien à envoyer
      supabaseMock['setPotSplit'].mockClear();
      await component.setPotSplit(gifts[0], true);
      expect(supabaseMock['setPotSplit']).not.toHaveBeenCalled();
    });

    it('annonce la part de chacun, en comptant la sienne', () => {
      const gift = { ...gifts[0], price: 60, quantity: 1 };
      component.contributions.set([
        { id: 'c1', gift_id: 'g1', contributor_name: 'Zoé', amount: 60, created_at: '', is_mine: false },
      ]);
      expect(component.equalShare(gift)).toBe(30); // Zoé + moi
      expect(component.equalShare({ ...gift, price: undefined })).toBeNull();
    });

    it('se choisit dès l’ajout d’une idée sur la liste d’un autre', async () => {
      vi.spyOn(component, 'showPotChoice').mockReturnValue(true);
      supabaseMock['addGift'].mockResolvedValue('nouvelle');
      component.openGiftModal();
      component.newGift.title = 'Vélo';
      component.splitDraft = true;
      await component.saveGift();
      expect(supabaseMock['addGift']).toHaveBeenCalledWith(expect.objectContaining({ title: 'Vélo' }), true);
      expect(supabaseMock['setPotSplit']).toHaveBeenCalledWith('nouvelle', true);
    });

    it('montant libre à l’ajout : rien de plus n’est envoyé', async () => {
      vi.spyOn(component, 'showPotChoice').mockReturnValue(true);
      component.openGiftModal();
      component.newGift.title = 'Vélo';
      await component.saveGift();
      expect(supabaseMock['addGift']).toHaveBeenCalledWith(expect.anything(), false);
      expect(supabaseMock['setPotSplit']).not.toHaveBeenCalled();
    });

    it('en modification, la cagnotte est tenue dans la fenêtre : « Modifier » ne touche pas à la répartition', async () => {
      vi.spyOn(component, 'showPotChoice').mockReturnValue(true);
      component.gifts.set([...gifts]);
      component.openGiftUpdateModal(gifts[0]);
      expect(component.editedGift()?.id).toBe('g1'); // La section Cagnotte s'affiche pour cette idée
      await component.saveGift();
      expect(supabaseMock['setPotSplit']).not.toHaveBeenCalled();
    });
  });

  describe('« Déjà acheté ? » dans la fenêtre d’ajout / modification', () => {
    const later = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(
      new Date(Date.now() + 9 * 86_400_000),
    );

    beforeEach(() => {
      vi.spyOn(component, 'showPotChoice').mockReturnValue(true);
      supabaseMock['addGift'].mockResolvedValue('nouvelle');
      supabaseMock['changeMyPurchase'].mockResolvedValue(1);
    });

    it('ajoute l’idée, l’achète et enregistre le jour choisi', async () => {
      supabaseMock['getGiftPurchases'].mockResolvedValue([
        { id: 'mon-lot', gift_id: 'nouvelle', buyer_name: 'Moi', units: 1, reveal_on: '2026-12-25', reveal_chosen: false, is_mine: true, can_change: true },
      ]);
      component.openGiftModal();
      expect(component.canBuyInModal()).toBe(true);
      component.newGift.title = 'Vélo';
      component.buyDraft.on = true;
      component.buyDraft.revealOn = later;
      await component.saveGift();

      expect(supabaseMock['addGift']).toHaveBeenCalledWith(expect.anything(), true);
      expect(supabaseMock['changeMyPurchase']).toHaveBeenCalledWith('nouvelle', 1);
      expect(supabaseMock['setPurchaseRevealOn']).toHaveBeenCalledWith('mon-lot', later);
    });

    it('date habituelle gardée : rien de plus à envoyer', async () => {
      component.openGiftModal();
      component.newGift.title = 'Vélo';
      component.buyDraft.on = true;
      await component.saveGift();
      expect(supabaseMock['changeMyPurchase']).toHaveBeenCalledWith('nouvelle', 1);
      expect(supabaseMock['setPurchaseRevealOn']).not.toHaveBeenCalled();
    });

    it('refuse une date passée ou trop d’exemplaires, sans rien enregistrer', async () => {
      component.openGiftModal();
      component.newGift.title = 'Verres';
      component.newGift.quantity = 3;
      component.buyDraft.on = true;
      component.buyDraft.units = 4;
      await component.saveGift();
      expect(component.giftError()).toMatch(/de 1 à 3/);

      component.buyDraft.units = 2;
      component.buyDraft.revealOn = '2000-01-01';
      await component.saveGift();
      expect(component.giftError()).toMatch(/date de remise/);
      expect(supabaseMock['addGift']).not.toHaveBeenCalled();
    });

    it('en modification, seulement si on ne l’a pas déjà acheté', () => {
      component.gifts.set([...gifts]);
      component.openGiftUpdateModal(gifts[0]);
      expect(component.canBuyInModal()).toBe(true);
      component.lots.set([
        { id: 'l', gift_id: 'g1', buyer_name: 'Moi', units: 1, reveal_on: '2026-12-25', reveal_chosen: false, is_mine: true, can_change: true },
      ]);
      expect(component.canBuyInModal()).toBe(false); // Sa date se change avec le champ « Offert le »
    });

    it('la date n’apparaît qu’après « Oui, par moi »', async () => {
      const el = fixture.nativeElement as HTMLElement;
      component.openGiftModal();
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();
      await fixture.whenStable();
      const [no, yes] = el.querySelectorAll<HTMLInputElement>('input[name="giftBought"]');
      expect(no.checked).toBe(true);
      expect(el.querySelector('#gift-buy-reveal')).toBeNull();

      yes.click();
      fixture.detectChanges();
      expect(component.buyDraft.on).toBe(true);
      expect(el.querySelector('#gift-buy-reveal')).not.toBeNull();
    });

    it('jamais sur sa propre liste', () => {
      vi.spyOn(component, 'showPotChoice').mockReturnValue(false);
      component.openGiftModal();
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();
      expect(component.canBuyInModal()).toBe(false);
      expect((fixture.nativeElement as HTMLElement).querySelector('.buy-now')).toBeNull();
    });
  });

  it('marqué comme acheté : le message propose de choisir la date, qui ouvre les détails', async () => {
    const toast = TestBed.inject(Toast);
    const open = vi.spyOn(component, 'openDetailsModal').mockImplementation(() => {});
    await component.togglePurchased(new Event('click'), gifts[0]);
    const message = toast.messages().at(-1)!;
    expect(message.text).toBe('Marqué comme acheté');
    expect(message.action?.label).toBe('Choisir la date');
    await toast.runAction(message.id);
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 'g1' }));

    // Décoché : « Annuler » le remet
    await component.togglePurchased(new Event('click'), { ...gifts[0], is_purchased: true });
    expect(toast.messages().at(-1)!.action?.label).toBe('Annuler');
  });

  it('une idée envoyée à la corbeille se rattrape depuis le message', async () => {
    const toast = TestBed.inject(Toast);
    await component.deleteGift(new Event('click'), 'g1');
    const message = toast.messages().at(-1)!;
    expect(message.action?.label).toBe('Annuler');
    await toast.runAction(message.id);
    expect(supabaseMock['restoreGift']).toHaveBeenCalledWith('g1');
  });

  describe('favoris pendant le classement', () => {
    // Au départ : « Appareil photo » (g2, favori) puis « Zebre en peluche » (g1)
    it('une idée remontée au-dessus d’un favori devient favorite', async () => {
      await component.moveGift(new Event('click'), component.gifts()[1], -1);

      expect(component.gifts().map((g) => [g.id, !!g.is_important])).toEqual([
        ['g1', true],
        ['g2', true],
      ]);
      expect(supabaseMock['setGiftImportant']).toHaveBeenCalledWith('g1', true);
      expect(supabaseMock['reorderGifts']).toHaveBeenCalledWith('member-1', ['g1', 'g2']);
    });

    it('un favori descendu sous une idée ordinaire ne l’est plus', async () => {
      supabaseMock['setGiftImportant'].mockResolvedValue({ error: null });
      await component.moveGift(new Event('click'), component.gifts()[0], 1);

      expect(component.gifts().map((g) => [g.id, !!g.is_important])).toEqual([
        ['g1', false],
        ['g2', false],
      ]);
      expect(supabaseMock['setGiftImportant']).toHaveBeenCalledWith('g2', false);
    });

    it('en cas d’échec, l’ordre et les favoris reviennent comme avant', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      supabaseMock['setGiftImportant'].mockResolvedValue({ error: new Error('refusé') });
      const before = component.gifts();
      await component.moveGift(new Event('click'), component.gifts()[1], -1);

      expect(component.gifts()).toEqual(before);
      expect(supabaseMock['reorderGifts']).not.toHaveBeenCalled();
    });
  });

  it('en passant vite d’une liste à l’autre, l’ancienne ne remplace pas la nouvelle', async () => {
    let finishFirst!: (value: Gift[]) => void;
    supabaseMock['getGiftsByMember']
      .mockImplementationOnce(() => new Promise<Gift[]>((resolve) => (finishFirst = resolve)))
      .mockResolvedValueOnce([gifts[1]]);
    supabaseMock['getGiftsByMember'].mockClear();
    const first = component.loadMemberData();
    await vi.waitFor(() => expect(supabaseMock['getGiftsByMember']).toHaveBeenCalled());
    await component.loadMemberData();
    finishFirst([gifts[0]]);
    await first;
    expect(component.gifts()).toEqual([gifts[1]]);
  });

  it('triggers the browser print dialog', () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    component.printList();

    expect(printSpy).toHaveBeenCalled();
  });
});
