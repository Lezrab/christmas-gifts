import { Component, computed, ElementRef, inject, OnInit, signal, ViewChild } from '@angular/core';
import { Supabase } from '../services/supabase';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Member } from '../models/member/member';
import { Group, GroupRole, ProfileGroup } from '../models/group/group';
import { Toast } from '../services/toast';
import { Auth } from '../services/auth';
import { BirthdayInputComponent } from '../birthday-input/birthday-input';

// Section de l'accueil : un groupe (ou les profils sans groupe)
interface ProfileSection {
  id: string | null;
  name: string;
  members: Member[];
  canAdd: boolean;
}

type GroupChoice = 'none' | GroupRole;

@Component({
  selector: 'app-landing',
  standalone: true,
  templateUrl: './landing.html',
  styleUrl: './landing.css',
  imports: [FormsModule, BirthdayInputComponent],
})
export class LandingComponent implements OnInit {
  @ViewChild('profileModal') modal!: ElementRef<HTMLDialogElement>;
  @ViewChild('trashModal') trashModal!: ElementRef<HTMLDialogElement>;
  @ViewChild('groupsModal') groupsModal!: ElementRef<HTMLDialogElement>;
  // On utilise un signal pour une UI réactive
  familyMembers = signal<Member[]>([]);
  deletedMembers = signal<Member[]>([]);
  groups = signal<Group[]>([]);
  memberships = signal<ProfileGroup[]>([]);
  isLoading = signal(true);
  // Objet tampon pour la création/modification
  selectedMember: Partial<Member> = { id: '', name: '', avatar_url: '' };
  // Groupes du profil en cours d'édition : 'none' | 'member' | 'admin' par groupe
  groupDraft: Record<string, GroupChoice> = {};
  // Gestion des groupes (super-admin)
  newGroupName = '';
  groupNameDrafts: Record<string, string> = {};
  private toastSvc = inject(Toast);
  protected auth = inject(Auth);

  // Palette d'avatars par défaut
  private avatarColors = [
    '#c1666b',
    '#5b7c82',
    '#d9a441',
    '#8a7ca8',
    '#4c6b70',
    '#a34e53',
    '#7a8fa6',
    '#b8894a',
  ];

  // Connecté (hors super-admin) : on ne voit que ses groupes. Visiteur et super-admin : tout.
  private readonly restricted = computed(() => this.auth.isLoggedIn() && !this.auth.isAdmin());

  readonly sections = computed<ProfileSection[]>(() => {
    const members = this.familyMembers();
    const memberships = this.memberships();
    const groups = this.groups();

    // Pas encore de groupes (migration non passée) : une seule liste, comme avant
    if (groups.length === 0) {
      return [{ id: null, name: '', members, canAdd: this.auth.isAdmin() }];
    }

    const visibleGroups = this.restricted()
      ? groups.filter((g) => this.auth.myGroupIds().includes(g.id))
      : groups;

    const sections: ProfileSection[] = visibleGroups.map((g) => {
      const ids = new Set(memberships.filter((m) => m.group_id === g.id).map((m) => m.profile_id));
      return {
        id: g.id,
        name: g.name,
        members: members.filter((m) => ids.has(m.id)),
        canAdd: this.auth.isGroupAdmin(g.id),
      };
    });

    if (!this.restricted()) {
      const grouped = new Set(memberships.map((m) => m.profile_id));
      const ungrouped = members.filter((m) => !grouped.has(m.id));
      if (ungrouped.length) {
        sections.push({ id: null, name: 'Sans groupe', members: ungrouped, canAdd: false });
      }
    } else {
      // Sa propre carte reste accessible même sans groupe
      const me = members.find((m) => this.isMe(m));
      if (me && !sections.some((s) => s.members.includes(me))) {
        sections.unshift({ id: null, name: 'Ma liste', members: [me], canAdd: false });
      }
    }

    return sections;
  });

  readonly showSectionTitles = computed(() => this.sections().length > 1);

  // Connecté sans aucun groupe : il faut qu'un admin l'ajoute
  readonly hasNoGroup = computed(
    () =>
      this.restricted() &&
      !!this.auth.myProfile() &&
      this.groups().length > 0 &&
      this.auth.myGroupIds().length === 0,
  );

  // Groupes que l'on peut cocher dans la fenêtre de profil
  readonly editableGroups = computed(() =>
    this.groups().filter((g) => this.auth.isGroupAdmin(g.id)),
  );

  readonly canAddSomewhere = computed(
    () => this.auth.isAdmin() || this.auth.adminGroupIds().length > 0,
  );

  constructor(
    private supabaseSvc: Supabase,
    private router: Router,
  ) {}

  async ngOnInit() {
    await this.fetchMembers();
  }

  isMe(member: Member): boolean {
    return !!member.id && this.auth.myProfile()?.id === member.id;
  }

  groupIdsOf(profileId: string): string[] {
    return this.memberships()
      .filter((m) => m.profile_id === profileId)
      .map((m) => m.group_id);
  }

  // Super-admin, admin d'un de ses groupes, ou soi-même
  canEditMember(member: Member): boolean {
    return this.isMe(member) || this.auth.canManage(this.groupIdsOf(member.id));
  }

  async unlinkAccount() {
    const id = this.selectedMember.id;
    if (!id) return;
    if (!confirm(`Dissocier le compte du profil ${this.selectedMember.name} ?`)) return;

    const error = await this.supabaseSvc.unlinkProfile(id);
    if (error) {
      console.error(error);
      this.toastSvc.show('Erreur lors de la dissociation', 'error');
      return;
    }
    this.selectedMember.user_id = null;
    this.toastSvc.show('Compte dissocié : le profil est de nouveau libre');
    await this.fetchMembers();
    await this.auth.refresh();
  }

  async fetchMembers() {
    this.isLoading.set(true);
    try {
      const [members, groups, memberships] = await Promise.all([
        this.supabaseSvc.getProfiles(),
        // Migration des groupes pas encore passée : on continue sans groupes
        this.supabaseSvc.getGroups().catch(() => [] as Group[]),
        this.supabaseSvc.getMemberships().catch(() => [] as ProfileGroup[]),
      ]);
      this.familyMembers.set(members);
      this.groups.set(groups);
      this.memberships.set(memberships);
    } catch (err) {
      console.error(err);
      this.toastSvc.show('Erreur lors du chargement des profils', 'error');
    } finally {
      this.isLoading.set(false);
    }
  }

  openAddModal(groupId: string | null) {
    this.selectedMember = { id: '', name: '', avatar_url: '' };
    this.groupDraft = this.emptyGroupDraft();
    if (groupId) this.groupDraft[groupId] = 'member';
    this.modal.nativeElement.showModal();
  }

  goToMember(id: string) {
    this.router.navigate(['/list', id]);
  }

  async deleteMember(event: Event, id: string) {
    event.stopPropagation();

    const confirmDelete = confirm('Envoyer ce profil à la corbeille ?');
    if (confirmDelete) {
      const error = await this.supabaseSvc.deleteProfile(id);
      if (!error) {
        // Met à jour la liste localement sans recharger toute la page
        this.familyMembers.update((members) => members.filter((m) => m.id !== id));
        this.toastSvc.show('Profil envoyé à la corbeille');
      } else {
        this.toastSvc.show('Erreur lors de la suppression', 'error');
      }
    }
  }

  async openTrash() {
    try {
      const deleted = await this.supabaseSvc.getDeletedProfiles();
      this.deletedMembers.set(deleted);
    } catch (err) {
      console.error(err);
      this.toastSvc.show('Erreur lors du chargement de la corbeille', 'error');
      return;
    }
    this.trashModal.nativeElement.showModal();
  }

  closeTrash() {
    this.trashModal.nativeElement.close();
  }

  async restoreMember(id: string) {
    const error = await this.supabaseSvc.restoreProfile(id);
    if (error) {
      this.toastSvc.show('Erreur lors de la restauration', 'error');
      return;
    }
    this.deletedMembers.update((members) => members.filter((m) => m.id !== id));
    this.toastSvc.show('Profil restauré');
    await this.fetchMembers();
  }

  async permanentlyDeleteMember(id: string) {
    const confirmDelete = confirm('Supprimer définitivement ce profil ? Cette action est irréversible.');
    if (!confirmDelete) return;

    const error = await this.supabaseSvc.permanentlyDeleteProfile(id);
    if (error) {
      this.toastSvc.show('Erreur lors de la suppression définitive', 'error');
      return;
    }
    this.deletedMembers.update((members) => members.filter((m) => m.id !== id));
    this.toastSvc.show('Profil supprimé définitivement');
  }

  async editMember(event: Event, member: Member) {
    event.stopPropagation();
    // On crée une copie pour ne pas modifier l'original en direct
    this.selectedMember = { ...member };
    this.groupDraft = this.emptyGroupDraft();
    for (const m of this.memberships().filter((x) => x.profile_id === member.id)) {
      this.groupDraft[m.group_id] = m.role;
    }
    this.modal.nativeElement.showModal();
  }

  closeModal() {
    this.modal.nativeElement.close();
  }

  private emptyGroupDraft(): Record<string, GroupChoice> {
    return Object.fromEntries(this.groups().map((g) => [g.id, 'none' as GroupChoice]));
  }

  // Un admin de groupe ne peut pas retirer / modifier un autre admin (réservé au super-admin)
  isGroupChoiceLocked(groupId: string): boolean {
    return !this.auth.isAdmin() && this.groupDraft[groupId] === 'admin';
  }

  toggleGroup(groupId: string, checked: boolean) {
    this.groupDraft[groupId] = checked ? 'member' : 'none';
  }

  async saveProfile() {
    const name = this.selectedMember.name?.trim();
    if (!name) {
      this.toastSvc.show('Le prénom est obligatoire', 'error');
      return;
    }

    const selectedGroups = this.editableGroups().filter(
      (g) => (this.groupDraft[g.id] ?? 'none') !== 'none',
    );
    if (!this.selectedMember.id && !this.auth.isAdmin() && selectedGroups.length === 0) {
      this.toastSvc.show('Choisis au moins un groupe pour ce profil', 'error');
      return;
    }

    try {
      let profileId = this.selectedMember.id;
      let current = profileId ? this.memberships().filter((m) => m.profile_id === profileId) : [];

      if (profileId) {
        const { error } = await this.supabaseSvc.updateProfile(profileId, {
          name,
          avatar_url: this.selectedMember.avatar_url,
          birthday: this.selectedMember.birthday || null,
        });
        if (error) throw error;
      } else if (this.groups().length === 0) {
        // Migration des groupes pas encore passée : création comme avant (super-admin)
        await this.supabaseSvc.addProfile(
          name,
          this.selectedMember.avatar_url,
          this.selectedMember.birthday,
        );
      } else {
        // Création directement dans le premier groupe choisi, les autres suivent
        const firstGroupId = selectedGroups[0]?.id ?? null;
        profileId = await this.supabaseSvc.createProfileInGroup(
          name,
          firstGroupId,
          this.selectedMember.avatar_url,
          this.selectedMember.birthday,
        );
        current = firstGroupId
          ? [{ profile_id: profileId, group_id: firstGroupId, role: 'member' }]
          : [];
      }

      if (profileId) await this.applyGroupDraft(profileId, current);

      this.toastSvc.show(this.selectedMember.id ? 'Profil mis à jour' : 'Profil ajouté');
      if (profileId && profileId === this.auth.myProfile()?.id) {
        await this.auth.refresh(); // Nom affiché et groupes du compte connecté
      }
      await this.fetchMembers();
      this.closeModal();
    } catch (err: any) {
      console.error(err);
      this.toastSvc.show(err?.message ?? 'Erreur de sauvegarde', 'error');
      await this.fetchMembers();
    }
  }

  // Applique les groupes cochés : ajouts, retraits et changements de rôle
  private async applyGroupDraft(profileId: string, current: ProfileGroup[]) {
    for (const group of this.editableGroups()) {
      const wanted = this.groupDraft[group.id] ?? 'none';
      const existing = current.find((m) => m.group_id === group.id);
      const now: GroupChoice = existing?.role ?? 'none';
      if (wanted === now || this.isGroupChoiceLocked(group.id)) continue;

      if (wanted === 'none') {
        await this.supabaseSvc.removeProfileFromGroup(profileId, group.id);
      } else if (now === 'none') {
        await this.supabaseSvc.addProfileToGroup(profileId, group.id, wanted);
      } else {
        await this.supabaseSvc.setGroupRole(profileId, group.id, wanted);
      }
    }
  }

  // --- Gestion des groupes (super-admin) ---

  openGroupsModal() {
    this.newGroupName = '';
    this.groupNameDrafts = Object.fromEntries(this.groups().map((g) => [g.id, g.name]));
    this.groupsModal.nativeElement.showModal();
  }

  closeGroupsModal() {
    this.groupsModal.nativeElement.close();
  }

  memberCount(groupId: string): number {
    return this.memberships().filter((m) => m.group_id === groupId).length;
  }

  async createGroup() {
    const name = this.newGroupName.trim();
    if (!name) return;
    try {
      await this.supabaseSvc.createGroup(name);
      this.newGroupName = '';
      this.toastSvc.show(`Groupe « ${name} » créé`);
      await this.reloadGroups();
    } catch (err: any) {
      console.error(err);
      this.toastSvc.show(
        err?.code === '23505' ? 'Un groupe porte déjà ce nom' : 'Erreur lors de la création du groupe',
        'error',
      );
    }
  }

  async renameGroup(group: Group) {
    const name = this.groupNameDrafts[group.id]?.trim();
    if (!name || name === group.name) return;
    try {
      await this.supabaseSvc.renameGroup(group.id, name);
      this.toastSvc.show('Groupe renommé');
      await this.reloadGroups();
    } catch (err) {
      console.error(err);
      this.toastSvc.show('Erreur lors du renommage', 'error');
    }
  }

  async deleteGroup(group: Group) {
    const count = this.memberCount(group.id);
    const warning = count
      ? `Supprimer le groupe « ${group.name} » ? Ses ${count} profil(s) ne seront pas supprimés, seulement retirés du groupe.`
      : `Supprimer le groupe « ${group.name} » ?`;
    if (!confirm(warning)) return;

    try {
      await this.supabaseSvc.deleteGroup(group.id);
      this.toastSvc.show('Groupe supprimé');
      await this.reloadGroups();
    } catch (err) {
      console.error(err);
      this.toastSvc.show('Erreur lors de la suppression du groupe', 'error');
    }
  }

  private async reloadGroups() {
    await this.fetchMembers();
    this.groupNameDrafts = Object.fromEntries(this.groups().map((g) => [g.id, g.name]));
    await this.auth.refresh();
  }

  async onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) {
      try {
        const publicUrl = await this.supabaseSvc.uploadAvatar(file);
        this.selectedMember.avatar_url = publicUrl; // Met à jour l'aperçu
      } catch (err) {
        this.toastSvc.show("Erreur lors de l'upload", 'error');
      }
    }
  }

  onBackdropClick(event: MouseEvent) {
    // On récupère l'élément dialog
    const dialogElement = event.target as HTMLDialogElement;

    // Si l'élément cliqué est le dialog lui-même (et non ses enfants comme la div modal-content)
    // cela signifie qu'on a cliqué sur le "backdrop" (le fond sombre)
    if (dialogElement.tagName === 'DIALOG') {
      dialogElement.close();
    }
  }

  // Couleur stable par membre : dérivée de son id, pas recalculée à chaque
  // cycle de détection de changement (sinon elle "clignote" à l'écran).
  getAvatarColor(member: Member): string {
    let hash = 0;
    for (let i = 0; i < member.id.length; i++) {
      hash = member.id.charCodeAt(i) + ((hash << 5) - hash);
    }
    const index = Math.abs(hash) % this.avatarColors.length;
    return this.avatarColors[index];
  }
}
