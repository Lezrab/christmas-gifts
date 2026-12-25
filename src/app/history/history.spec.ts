import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HistoryComponent } from './history';
import { GiftEventFilters, Supabase } from '../services/supabase';
import { GiftEvent } from '../models/gift/gift';

const event = (id: number, memberId: string, memberName: string): GiftEvent => ({
  id,
  created_at: '2026-12-20T10:00:00Z',
  gift_id: 'g' + id,
  gift_title: 'Cadeau ' + id,
  member_id: memberId,
  member_name: memberName,
  actor_name: 'Maman',
  action: 'purchased',
  details: null,
});

// 120 événements, du plus récent au plus ancien, comme les renvoie la base
const ALL = Array.from({ length: 120 }, (_, i) =>
  event(120 - i, i % 2 ? 'bob' : 'alice', i % 2 ? 'Bob' : 'Alice'),
);

// Choix des filtres : un identifiant par personne, avec son nom actuel
const ALICE = { id: 'alice', name: 'Alice' };
const BOB = { id: 'bob', name: 'Bob' };
const ZOE = { id: 'zoe', name: 'Zoé' };
const PAPA = { id: 'p-papa', name: 'Papa' };
const MAMAN = { id: 'p-maman', name: 'Maman' };

describe('HistoryComponent', () => {
  let fixture: ComponentFixture<HistoryComponent>;
  let component: HistoryComponent;
  let getPage: ReturnType<typeof vi.fn>;
  let getFilters: ReturnType<typeof vi.fn>;
  let deleteListHistory: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    getPage = vi.fn(async (limit: number, filters: GiftEventFilters, beforeId: number | null) =>
      ALL.filter(
        (e) =>
          (beforeId === null || e.id < beforeId) &&
          (!filters.member || e.member_id === filters.member),
      ).slice(0, limit),
    );
    getFilters = vi.fn(async (groupId?: string) =>
      groupId === 'amis'
        ? { members: [ZOE, BOB], actors: [PAPA] }
        : { members: [ZOE, BOB, ALICE], actors: [PAPA, MAMAN] },
    );
    deleteListHistory = vi.fn().mockResolvedValue(undefined);
    await TestBed.configureTestingModule({
      imports: [HistoryComponent],
      providers: [
        provideRouter([]),
        {
          provide: Supabase,
          useValue: {
            getGiftEventsPage: getPage,
            getGiftEventFilters: getFilters,
            deleteListHistory,
            getGroups: vi.fn().mockResolvedValue([
              { id: 'fam', name: 'Famille' },
              { id: 'amis', name: 'Amis' },
            ]),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(HistoryComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  const ids = () => component.events().map((e) => e.id);
  const moreButton = () =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.history-more');

  it('participation ajoutée ou retirée pour quelqu’un d’autre : nomme le participant', () => {
    const added = { ...event(1, 'bob', 'Bob'), actor_name: 'Lucie', action: 'contribution_added' as const };
    expect(component.labelOf({ ...added, details: { contributor: 'Mamie', amount: 20 } })).toBe(
      '👥 a ajouté Mamie à la cagnotte de',
    );
    expect(component.labelOf({ ...added, action: 'contribution_removed', details: { contributor: 'Mamie' } })).toBe(
      '↩️ a retiré Mamie de la cagnotte de',
    );
    // Sa propre participation : comme avant
    expect(component.labelOf({ ...added, details: { amount: 20 } })).toBe('👥 participe à');
    expect(component.labelOf({ ...added, details: { contributor: 'Lucie' } })).toBe('👥 participe à');
  });

  it('achat par exemplaires : dit combien', () => {
    const lot = { ...event(1, 'bob', 'Bob'), action: 'units_purchased' as const };
    expect(component.labelOf({ ...lot, details: { units: 2, quantity: 3 } })).toBe('🛍️ a acheté 2 exemplaires de');
    expect(component.labelOf({ ...lot, action: 'units_returned', details: { units: 1 } })).toBe('↩️ a annulé 1 exemplaire de');
  });

  it('charge 50 événements puis la suite, sans doublon ni trou', async () => {
    expect(ids()).toEqual(ALL.slice(0, 50).map((e) => e.id));
    expect(component.hasMore()).toBe(true);

    moreButton()!.click();
    await fixture.whenStable();
    expect(ids()).toEqual(ALL.slice(0, 100).map((e) => e.id));

    moreButton()!.click();
    await fixture.whenStable();
    expect(ids()).toEqual(ALL.map((e) => e.id));
    expect(component.hasMore()).toBe(false);
    expect(moreButton()).toBeNull();
  });

  it('affiche « Système » avec une majuscule', () => {
    expect(component.actorLabel('système')).toBe('Système');
    expect(component.actorLabel('Maman')).toBe('Maman');
    expect(component.actorLabel(null)).toBe('?');
  });

  it('demande de profil : montre le mail du compte', async () => {
    component.events.set([
      { ...event(1, 'bob', 'Bob'), action: 'claim_requested', details: { email: 'bob@test.fr' } },
    ]);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('.history-item')?.textContent).toContain('(bob@test.fr)');
  });

  it('ignore un second clic pendant le chargement', async () => {
    const first = component.loadMore();
    await component.loadMore();
    await first;

    expect(getPage).toHaveBeenCalledTimes(2); // première page + une seule suite
    expect(component.events()).toHaveLength(100);
  });

  it('repart de la première page quand un filtre change, et garde le filtre pour la suite', async () => {
    await component.loadMore();
    await component.setMemberFilter('bob');

    expect(component.events()).toHaveLength(50);
    expect(component.events().every((e) => e.member_name === 'Bob')).toBe(true);

    await component.loadMore();
    expect(component.events()).toHaveLength(60);
    expect(component.events().every((e) => e.member_name === 'Bob')).toBe(true);
  });

  it('envoie tous les filtres à la base', async () => {
    await component.setGroupFilter('fam');
    await component.setActorFilter('p-maman');
    await component.setMemberFilter('bob');
    await component.setActionFilter('purchased');

    expect(getPage).toHaveBeenLastCalledWith(
      51,
      { groupId: 'fam', member: 'bob', actor: 'p-maman', action: 'purchased' },
      null,
    );
    expect(component.hasFilters()).toBe(true);

    await component.resetFilters();
    expect(component.hasFilters()).toBe(false);
    expect(getPage).toHaveBeenLastCalledWith(
      51,
      { groupId: '', member: '', actor: '', action: '' },
      null,
    );
  });

  it("ignore une réponse en retard si le filtre a changé depuis", async () => {
    let answerLate!: (rows: GiftEvent[]) => void;
    getPage.mockImplementationOnce(() => new Promise((resolve) => (answerLate = resolve)));
    const slow = component.setMemberFilter('alice');
    await component.setMemberFilter('bob');
    answerLate([event(999, 'alice', 'Alice')]);
    await slow;

    expect(component.events().every((e) => e.member_name === 'Bob')).toBe(true);
    expect(component.isLoading()).toBe(false);
  });

  it('propose les listes et auteurs du groupe choisi, triés', async () => {
    expect(component.members()).toEqual([ALICE, BOB, ZOE]);
    expect(component.actors()).toEqual([MAMAN, PAPA]);

    await component.setGroupFilter('amis');
    expect(component.members()).toEqual([BOB, ZOE]);
    expect(component.actors()).toEqual([PAPA]);
  });

  it('réinitialise la liste et l’auteur choisis seulement s’ils sortent du groupe', async () => {
    await component.setMemberFilter('bob');
    await component.setActorFilter('p-maman');
    await component.setGroupFilter('amis');

    expect(component.memberFilter()).toBe('bob');
    expect(component.actorFilter()).toBe('');
  });

  it('garde les événements affichés si la suite échoue, et permet de réessayer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    getPage.mockRejectedValueOnce(new Error('réseau'));
    await component.loadMore();

    expect(component.events()).toHaveLength(50);
    expect(component.hasMore()).toBe(true);

    await component.loadMore();
    expect(component.events()).toHaveLength(100);
  });

  describe('effacer une liste supprimée', () => {
    const note = () => (fixture.nativeElement as HTMLElement).querySelector('.history-list-note');
    const choose = async (deleted: boolean) => {
      getFilters.mockResolvedValue({ members: [{ ...BOB, deleted }], actors: [PAPA] });
      await component.setGroupFilter('');
      await component.setMemberFilter('bob');
      await fixture.whenStable();
    };
    afterEach(() => vi.restoreAllMocks());

    it('efface après confirmation, puis réinitialise les filtres', async () => {
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
      await choose(true);
      note()!.querySelector('button')!.click();
      await fixture.whenStable();

      expect(confirm).toHaveBeenCalledOnce();
      expect(deleteListHistory).toHaveBeenCalledWith('bob');
      await vi.waitFor(() => expect(component.memberFilter()).toBe(''));
    });

    it('ne touche à rien sans confirmation', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(false);
      await choose(true);
      await component.deleteListHistory();
      expect(deleteListHistory).not.toHaveBeenCalled();
      expect(component.memberFilter()).toBe('bob');
    });

    it('garde le filtre si la base refuse', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      deleteListHistory.mockRejectedValueOnce(new Error('refus'));
      await choose(true);
      await component.deleteListHistory();
      expect(component.memberFilter()).toBe('bob');
      expect(component.isDeletingList()).toBe(false);
    });

    it('profil encore là : explique, sans bouton', async () => {
      await choose(false);
      expect(note()!.textContent).toContain('Corbeille');
      expect(note()!.querySelector('button')).toBeNull();
      await component.deleteListHistory();
      expect(deleteListHistory).not.toHaveBeenCalled();
    });
  });

  it("distingue le type d'événement", () => {
    expect(component.kindOf({ ...event(1, 'a', 'A'), action: 'profile_deleted' })).toBe('profile');
    expect(component.kindOf({ ...event(1, 'a', 'A'), action: 'group_renamed' })).toBe('group');
    expect(component.kindOf({ ...event(1, 'a', 'A'), action: 'group_joined' })).toBe('membership');
    expect(component.kindOf(event(1, 'a', 'A'))).toBe('gift');
  });

  it("calcule l'initiale et une couleur stable pour l'auteur sans photo", () => {
    const e = { ...event(7, 'zoe', 'Zoé'), actor_name: 'maman', actor_profile_id: 'p-maman' };

    expect(component.actorInitial(e)).toBe('M');
    expect(component.actorColor(e)).toBe(component.actorColor({ ...e, id: 8 }));
    expect(component.actorInitial({ ...e, actor_name: 'système' })).toBe('⚙');
  });

  it("affiche la photo de l'auteur quand elle existe", async () => {
    component.events.set([{ ...event(9, 'zoe', 'Zoé'), actor_avatar_url: 'https://x/maman.jpg' }]);
    await fixture.whenStable();

    const img = (fixture.nativeElement as HTMLElement).querySelector('img.actor-avatar');
    expect(img?.getAttribute('src')).toBe('https://x/maman.jpg');
  });
});
