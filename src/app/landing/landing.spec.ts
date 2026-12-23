import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Session } from '@supabase/supabase-js';

import { LandingComponent } from './landing';
import { Supabase } from '../services/supabase';
import { Toast } from '../services/toast';
import { Auth } from '../services/auth';
import { Member } from '../models/member/member';
import { Group, ProfileGroup } from '../models/group/group';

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

// Client Supabase minimal pour le service Auth (personne n'est connecté)
const fakeClient = {
  auth: {
    getSession: () => Promise.resolve({ data: { session: null } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
  },
};

describe('Landing', () => {
  let component: LandingComponent;
  let fixture: ComponentFixture<LandingComponent>;
  let auth: Auth;
  let supabaseMock: Record<string, ReturnType<typeof vi.fn>> & { client: typeof fakeClient };

  const members: Member[] = [
    { id: '1', name: 'Alice', avatar_url: '' },
    { id: '2', name: 'Bob', avatar_url: '' },
    { id: '3', name: 'Chloé', avatar_url: '' },
  ];
  const groups: Group[] = [
    { id: 'fam', name: 'Famille' },
    { id: 'amis', name: 'Amis' },
  ];
  const memberships: ProfileGroup[] = [
    { profile_id: '1', group_id: 'fam', role: 'member' },
    { profile_id: '1', group_id: 'amis', role: 'member' },
    { profile_id: '2', group_id: 'fam', role: 'member' },
    // Chloé (3) n'est dans aucun groupe
  ];

  // Simule un compte connecté avec un profil et ses groupes
  const logInAs = (profileId: string, opts: { admin?: boolean; groups?: ProfileGroup[] } = {}) => {
    auth.session.set({ user: { id: 'user-' + profileId } } as Session);
    auth.myProfile.set(members.find((m) => m.id === profileId) ?? null);
    auth.isSuperAdmin.set(!!opts.admin);
    auth.myMemberships.set(opts.groups ?? memberships.filter((m) => m.profile_id === profileId));
  };

  const sectionNames = () => component.sections().map((s) => s.name);
  const sectionOf = (name: string) =>
    component
      .sections()
      .find((s) => s.name === name)
      ?.members.map((m) => m.name);

  async function setup(withGroups: boolean) {
    supabaseMock = {
      client: fakeClient,
      getProfiles: vi.fn().mockResolvedValue(members),
      getGroups: vi.fn().mockResolvedValue(withGroups ? groups : []),
      getMemberships: vi.fn().mockResolvedValue(withGroups ? memberships : []),
      addProfile: vi.fn().mockResolvedValue([]),
      createProfileInGroup: vi.fn().mockResolvedValue('new-id'),
      getPendingClaims: vi.fn().mockResolvedValue([]),
      decideClaim: vi.fn().mockResolvedValue(undefined),
      addProfileToGroup: vi.fn().mockResolvedValue(undefined),
      removeProfileFromGroup: vi.fn().mockResolvedValue(undefined),
      setGroupRole: vi.fn().mockResolvedValue(undefined),
      uploadAvatar: vi.fn().mockResolvedValue('https://img.test/a.jpg'),
      updateProfile: vi.fn().mockResolvedValue({ data: [], error: null }),
      deleteProfile: vi.fn().mockResolvedValue(null),
      getDeletedProfiles: vi.fn().mockResolvedValue([]),
      restoreProfile: vi.fn().mockResolvedValue(null),
      permanentlyDeleteProfile: vi.fn().mockResolvedValue(null),
      permanentlyDeleteProfiles: vi.fn().mockResolvedValue(null),
    } as any;

    await TestBed.configureTestingModule({
      imports: [LandingComponent],
      providers: [provideRouter([]), { provide: Supabase, useValue: supabaseMock }],
    }).compileComponents();

    auth = TestBed.inject(Auth);
    await auth.ready();
    fixture = TestBed.createComponent(LandingComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  }

  describe('sans groupes (avant migration)', () => {
    beforeEach(() => setup(false));

    it('should create', () => {
      expect(component).toBeTruthy();
    });

    it('loads the family members on init and stops loading', () => {
      expect(supabaseMock['getProfiles']).toHaveBeenCalled();
      expect(component.familyMembers()).toEqual(members);
      expect(component.isLoading()).toBe(false);
      expect(component.sections()).toHaveLength(1);
    });

    it('opens the profile modal with an empty buffer for a new profile', () => {
      component.selectedMember = { id: '1', name: 'Alice', avatar_url: '' };

      component.openAddModal(null);

      expect(component.selectedMember).toEqual({ id: '', name: '', avatar_url: '' });
    });

    describe('photo de profil', () => {
      const click = new Event('click');
      const choose = (target = { files: [new File(['x'], 'a.jpg')], value: 'a.jpg' }) =>
        component.onFileSelected({ target } as unknown as Event);

      it('oublie le fichier choisi pour le profil précédent', () => {
        // jsdom interdit d'écrire autre chose que '' : on observe donc la remise à zéro
        const reset = vi.spyOn(component.photoInput.nativeElement, 'value', 'set');
        component.editMember(click, members[0]);
        component.openAddModal(null);
        expect(reset.mock.calls).toEqual([[''], ['']]);
      });

      it("n'attribue jamais une photo envoyée lentement au profil suivant", async () => {
        let finish!: (url: string) => void;
        supabaseMock['uploadAvatar'].mockReturnValue(new Promise((resolve) => (finish = resolve)));
        component.editMember(click, members[0]);
        const upload = choose();
        expect(component.isUploading()).toBe(true); // Enregistrer est bloqué

        component.editMember(click, members[1]);
        expect(component.isUploading()).toBe(false);
        finish('https://img.test/alice.jpg');
        await upload;
        expect(component.selectedMember).toEqual(members[1]);
      });

      it('garde la photo du profil ouvert, et vide le champ si l’envoi échoue', async () => {
        component.editMember(click, members[0]);
        await choose();
        expect(component.selectedMember.avatar_url).toBe('https://img.test/a.jpg');
        expect(component.isUploading()).toBe(false);

        vi.spyOn(console, 'error').mockImplementation(() => {});
        supabaseMock['uploadAvatar'].mockRejectedValue(new Error('panne'));
        const target = { files: [new File(['x'], 'b.jpg')], value: 'b.jpg' };
        await choose(target);
        expect(target.value).toBe('');
        expect(component.isUploading()).toBe(false);
      });
    });

    it('adds a new profile and refreshes the list', async () => {
      logInAs('1', { admin: true });
      component.openAddModal(null);
      component.selectedMember.name = 'Charlie';

      await component.saveProfile();

      expect(supabaseMock['addProfile']).toHaveBeenCalledWith('Charlie', '', undefined);
      expect(supabaseMock['getProfiles']).toHaveBeenCalledTimes(2);
    });

    it('does not save a profile without a name', async () => {
      component.openAddModal(null);

      await component.saveProfile();

      expect(supabaseMock['addProfile']).not.toHaveBeenCalled();
    });

    it('removes a member locally after a successful deletion', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true);

      await component.deleteMember(new Event('click'), '1');

      expect(supabaseMock['deleteProfile']).toHaveBeenCalledWith('1');
      expect(component.familyMembers().map((m) => m.id)).toEqual(['2', '3']);
    });

    it('returns the same avatar color for the same member on repeated calls', () => {
      expect(component.getAvatarColor(members[0])).toBe(component.getAvatarColor(members[0]));
    });

    it('shows an error toast and stops loading when fetching profiles fails', async () => {
      supabaseMock['getProfiles'].mockRejectedValueOnce(new Error('network down'));

      await component.fetchMembers();

      expect(component.isLoading()).toBe(false);
      expect(TestBed.inject(Toast).messages().some((m) => m.type === 'error')).toBe(true);
    });

    it('loads the deleted members when opening the trash', async () => {
      supabaseMock['getDeletedProfiles'].mockResolvedValueOnce([members[0]]);

      await component.openTrash();

      expect(component.deletedMembers()).toEqual([members[0]]);
    });

    it('restores a member from the trash and refreshes the active list', async () => {
      component.deletedMembers.set([members[0]]);

      await component.restoreMember('1');

      expect(supabaseMock['restoreProfile']).toHaveBeenCalledWith('1');
      expect(component.deletedMembers()).toEqual([]);
    });

    it('vide la corbeille après confirmation', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      component.deletedMembers.set([members[0]]);

      await component.emptyTrash();

      expect(supabaseMock['permanentlyDeleteProfiles']).toHaveBeenCalledWith(['1']);
      expect(component.deletedMembers()).toEqual([]);
    });

    it('permanently deletes a member after confirmation', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      component.deletedMembers.set([members[0]]);

      await component.permanentlyDeleteMember('1');

      expect(supabaseMock['permanentlyDeleteProfile']).toHaveBeenCalledWith('1');
      expect(component.deletedMembers()).toEqual([]);
    });
  });

  describe('avec groupes', () => {
    beforeEach(() => setup(true));

    it('un membre connecté ne voit que ses groupes', () => {
      logInAs('2'); // Bob : Famille seulement

      expect(sectionNames()).toEqual(['Famille']);
      expect(component.showSectionTitles()).toBe(false);
    });

    it("un compte sans groupe garde sa propre carte et un message", () => {
      logInAs('3'); // Chloé : aucun groupe

      expect(sectionNames()).toEqual(['Ma liste']);
      expect(component.hasNoGroup()).toBe(true);
    });

    it('son propre profil est en tête de chacun de ses groupes, les autres par ordre alphabétique', () => {
      logInAs('2', { admin: true }); // Bob
      expect(sectionOf('Famille')).toEqual(['Bob', 'Alice']);
      logInAs('1', { admin: true }); // Alice, déjà première
      expect(sectionOf('Famille')).toEqual(['Alice', 'Bob']);
      expect(sectionOf('Amis')).toEqual(['Alice']);
    });

    it('le super-admin voit tout', () => {
      logInAs('2', { admin: true });

      expect(sectionNames()).toEqual(['Famille', 'Amis', 'Sans groupe']);
      expect(sectionOf('Famille')).toEqual(['Bob', 'Alice']); // Son propre profil en tête
      expect(sectionOf('Amis')).toEqual(['Alice']);
      expect(sectionOf('Sans groupe')).toEqual(['Chloé']);
      expect(component.sections().filter((s) => s.canAdd).map((s) => s.name)).toEqual([
        'Famille',
        'Amis',
      ]);
    });

    it('recherche un profil sans accents ni majuscules, dans tous ses groupes', () => {
      logInAs('2', { admin: true });
      const found = () => component.visibleSections().map((s) => [s.name, s.members.map((m) => m.name)]);

      component.searchQuery.set(' CHLOE ');
      expect(found()).toEqual([['Sans groupe', ['Chloé']]]);
      component.searchQuery.set('ali');
      expect(found()).toEqual([['Famille', ['Alice']], ['Amis', ['Alice']]]);
      expect(component.visibleSections().some((s) => s.canAdd)).toBe(false);

      component.searchQuery.set('zzz');
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('.search-empty')?.textContent).toContain('Aucun profil');
      el.querySelector<HTMLButtonElement>('.search-empty button')!.click();
      expect(component.visibleSections()).toEqual(component.sections());
    });

    it('pas de recherche quand on ne voit que sa propre carte', () => {
      logInAs('3');
      expect(component.showSearch()).toBe(false);
      logInAs('2'); // Famille : Alice et Bob
      expect(component.showSearch()).toBe(true);
    });

    it('en vue membre, le super-admin voit le site comme un membre simple', () => {
      logInAs('2', { admin: true }); // Bob : Famille seulement
      auth.setViewAsMember(true);

      expect(auth.isAdmin()).toBe(false);
      expect(auth.canSwitchView()).toBe(true); // le bouton reste là pour revenir
      expect(sectionNames()).toEqual(['Famille']);
      expect(component.sections().some((s) => s.canAdd)).toBe(false);
      expect(component.canEditMember(members[0])).toBe(false);

      auth.setViewAsMember(false);
      expect(sectionNames()).toEqual(['Famille', 'Amis', 'Sans groupe']);
    });

    it('« Voir comme » : proposé au super-admin pour tous les autres profils, à personne d’autre', async () => {
      const buttons = () => {
        fixture.detectChanges();
        return [...(fixture.nativeElement as HTMLElement).querySelectorAll('.preview-btn')].map((b) =>
          b.getAttribute('aria-label'),
        );
      };
      logInAs('2');
      expect(buttons()).toEqual([]);
      logInAs('2', { admin: true }); // Alice est dans deux groupes, Chloé dans aucun
      expect(buttons()).toEqual([
        'Voir comme Alice',
        'Voir comme Alice',
        'Voir comme Chloé',
      ]);
    });

    it('« Voir comme » : les groupes du profil regardé, sans rien pouvoir modifier', () => {
      logInAs('2', { admin: true });
      auth.previewProfile.set(members[1]);

      expect(sectionNames()).toEqual(['Famille']);
      expect(component.canAddSomewhere()).toBe(false);
      expect(component.canEditMember(members[1])).toBe(false); // Même « son » profil
    });

    it('en vue membre, un admin de groupe perd aussi ses droits de groupe', () => {
      logInAs('1', { groups: [{ profile_id: '1', group_id: 'amis', role: 'admin' }] });
      expect(component.editableGroups().map((g) => g.id)).toEqual(['amis']);

      auth.setViewAsMember(true);
      expect(component.editableGroups()).toEqual([]);
      expect(auth.canSwitchView()).toBe(true);
      auth.setViewAsMember(false);
    });

    it("un admin de groupe ne peut ajouter que dans son groupe et gérer ses profils", () => {
      logInAs('1', {
        groups: [
          { profile_id: '1', group_id: 'fam', role: 'member' },
          { profile_id: '1', group_id: 'amis', role: 'admin' },
        ],
      });

      expect(component.sections().filter((s) => s.canAdd).map((s) => s.name)).toEqual(['Amis']);
      expect(component.editableGroups().map((g) => g.id)).toEqual(['amis']);
      expect(component.canEditMember(members[1])).toBe(false); // Bob : Famille seulement
    });

    it('un admin de groupe crée un profil directement dans son groupe', async () => {
      logInAs('1', {
        groups: [{ profile_id: '1', group_id: 'amis', role: 'admin' }],
      });
      component.openAddModal('amis');
      component.selectedMember.name = 'David';

      await component.saveProfile();

      expect(supabaseMock['createProfileInGroup']).toHaveBeenCalledWith('David', 'amis', '', undefined);
      expect(supabaseMock['addProfileToGroup']).not.toHaveBeenCalled();
    });

    it("refuse de créer un profil sans groupe pour un admin de groupe", async () => {
      logInAs('1', {
        groups: [{ profile_id: '1', group_id: 'amis', role: 'admin' }],
      });
      component.openAddModal(null);
      component.selectedMember.name = 'David';

      await component.saveProfile();

      expect(supabaseMock['createProfileInGroup']).not.toHaveBeenCalled();
    });

    it("charge les demandes de profil pour un admin, pas pour un simple membre", async () => {
      const claim = {
        id: 'c1',
        created_at: '2026-12-20T10:00:00Z',
        profile_id: '3',
        profile_name: 'Chloé',
        email: 'chloe@example.com',
      };
      supabaseMock['getPendingClaims'].mockResolvedValue([claim]);

      logInAs('2');
      await component.fetchMembers();
      expect(component.pendingClaims()).toEqual([]);

      logInAs('2', { admin: true });
      await component.fetchMembers();
      expect(component.pendingClaims()).toEqual([claim]);

      vi.spyOn(window, 'confirm').mockReturnValue(true);
      await component.decideClaim(claim, true);
      expect(supabaseMock['decideClaim']).toHaveBeenCalledWith('c1', true);
    });

    it("ne valide rien si l'admin annule la confirmation", async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(false);
      await component.decideClaim(
        { id: 'c1', created_at: '', profile_id: '3', profile_name: 'Chloé', email: null },
        false,
      );
      expect(supabaseMock['decideClaim']).not.toHaveBeenCalled();
    });

    it("le super-admin change les groupes d'un profil (ajout, retrait, rôle)", async () => {
      logInAs('2', { admin: true });
      await component.editMember(new Event('click'), members[0]); // Alice : Famille + Amis
      component.groupDraft['fam'] = 'admin';
      component.groupDraft['amis'] = 'none';

      await component.saveProfile();

      expect(supabaseMock['setGroupRole']).toHaveBeenCalledWith('1', 'fam', 'admin');
      expect(supabaseMock['removeProfileFromGroup']).toHaveBeenCalledWith('1', 'amis');
      expect(supabaseMock['addProfileToGroup']).not.toHaveBeenCalled();
    });
  });
});
