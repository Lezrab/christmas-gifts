import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { MemberListComponent } from './member-list-component';
import { Supabase } from '../services/supabase';
import { Gift } from '../models/gift/gift';
import { ProfileGroup } from '../models/group/group';
import { Auth } from '../services/auth';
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

// Client Supabase minimal pour le service Auth (visiteur non connecté au départ)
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
    auth.isAdmin.set(admin);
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
      addGift: vi.fn().mockResolvedValue(undefined),
      updateGift: vi.fn().mockResolvedValue({ data: [], error: null }),
      deleteGift: vi.fn().mockResolvedValue(null),
      reserveGift: vi.fn().mockResolvedValue({ data: [], error: null }),
      setGiftPurchased: vi.fn().mockResolvedValue({ data: [], error: null }),
      setGiftImportant: vi.fn().mockResolvedValue({ data: [], error: null }),
      getDeletedGiftsByMember: vi.fn().mockResolvedValue([]),
      restoreGift: vi.fn().mockResolvedValue(null),
      permanentlyDeleteGift: vi.fn().mockResolvedValue(null),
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

  describe('droits selon les groupes', () => {
    it('un visiteur ne peut rien modifier', () => {
      expect(component.canEdit()).toBe(false);
      expect(component.showStatus()).toBe(false);
      expect(component.isOutsider()).toBe(false);
    });

    it("un membre du même groupe peut agir et voit les statuts", () => {
      logInAs('bob', 'Bob', [{ profile_id: 'bob', group_id: 'fam', role: 'member' }]);

      expect(component.canEdit()).toBe(true);
      expect(component.showStatus()).toBe(true);
      expect(component.canEditInfos()).toBe(false);
    });

    it("une personne d'un autre groupe est en lecture seule", () => {
      logInAs('zoe', 'Zoé', [{ profile_id: 'zoe', group_id: 'amis', role: 'member' }]);

      expect(component.canEdit()).toBe(false);
      expect(component.isOutsider()).toBe(true);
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

  it('loads the member name and sorts gifts with favorites first', () => {
    expect(component.memberName()).toBe('Alice');
    expect(component.gifts().map((g) => g.title)).toEqual(['Appareil photo', 'Zebre en peluche']);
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

  it('filters gifts by selected years', () => {
    component.toggleYearFilter(2026);
    expect(component.filteredGifts().length).toBe(2);

    component.toggleYearFilter(2026); // désélection -> plus aucun filtre
    expect(component.filteredGifts().length).toBe(2);

    component.toggleYearFilter(2099);
    expect(component.filteredGifts().length).toBe(0);
  });

  it('filters gifts by a text search across title and comment', () => {
    component.searchQuery.set('zebre');
    expect(component.filteredGifts().map((g) => g.title)).toEqual(['Zebre en peluche']);

    component.searchQuery.set('appareil');
    expect(component.filteredGifts().map((g) => g.title)).toEqual(['Appareil photo']);

    component.searchQuery.set('inexistant');
    expect(component.filteredGifts()).toEqual([]);
  });

  it('resets both the year filter and the search query', () => {
    component.toggleYearFilter(2026);
    component.searchQuery.set('zebre');

    component.resetFilters();

    expect(component.selectedYears()).toEqual([]);
    expect(component.searchQuery()).toBe('');
  });

  it('adds a new gift when the buffer has no id', async () => {
    component.newGift = { title: 'Chaussettes', url: '' };

    await component.saveGift();

    expect(supabaseMock['addGift']).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Chaussettes', member_id: 'member-1' }),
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

  it('marks a gift as reserved under the connected name and updates it locally', async () => {
    logInAs('bob', 'Bob', [{ profile_id: 'bob', group_id: 'fam', role: 'member' }]);
    const event = new Event('click');

    await component.reserveGift(event, gifts[0]);

    expect(supabaseMock['reserveGift']).toHaveBeenCalledWith('g1', 'Bob');
    expect(component.gifts().find((g) => g.id === 'g1')?.reserved_by).toBe('Bob');
  });

  it('does not reserve a gift without a connected account', async () => {
    const event = new Event('click');

    await component.reserveGift(event, gifts[0]);

    expect(supabaseMock['reserveGift']).not.toHaveBeenCalled();
  });

  it('releases a reserved gift', async () => {
    const reserved = { ...gifts[0], reserved_by: 'Bob' };
    component.gifts.set([reserved, gifts[1]]);
    const event = new Event('click');

    await component.releaseGift(event, reserved);

    expect(supabaseMock['reserveGift']).toHaveBeenCalledWith('g1', null);
    expect(component.gifts().find((g) => g.id === 'g1')?.reserved_by).toBeNull();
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

  it('triggers the browser print dialog', () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    component.printList();

    expect(printSpy).toHaveBeenCalled();
  });
});
