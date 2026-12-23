import {
  Component,
  computed,
  ElementRef,
  inject,
  OnInit,
  signal,
  ViewChild,
  ChangeDetectionStrategy,
} from '@angular/core';
import { Supabase } from '../services/supabase';
import { avatarColor } from '../avatar-color';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Member } from '../models/member/member';
import { Group, GroupRole, ProfileGroup } from '../models/group/group';
import { ProfileClaim } from '../models/claim/claim';
import { Toast } from '../services/toast';
import { ConfirmService } from '../services/confirm';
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

// « Chloé » → « chloe »
const searchable = (text: string) =>
  text.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();

@Component({
  selector: 'app-landing',
  standalone: true,
  templateUrl: './landing.html',
  styleUrl: './landing.css',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule, RouterLink, BirthdayInputComponent],
})
export class LandingComponent implements OnInit {
  @ViewChild('profileModal') modal!: ElementRef<HTMLDialogElement>;
  @ViewChild('photoInput') photoInput!: ElementRef<HTMLInputElement>;
  @ViewChild('trashModal') trashModal!: ElementRef<HTMLDialogElement>;
  @ViewChild('groupsModal') groupsModal!: ElementRef<HTMLDialogElement>;
  // On utilise un signal pour une UI réactive
  familyMembers = signal<Member[]>([]);
  deletedMembers = signal<Member[]>([]);
  groups = signal<Group[]>([]);
  memberships = signal<ProfileGroup[]>([]);
  // Demandes de profil à valider (super-admin et admins de groupe)
  pendingClaims = signal<ProfileClaim[]>([]);
  isLoading = signal(true);
  // Objet tampon pour la création/modification
  selectedMember: Partial<Member> = { id: '', name: '', avatar_url: '' };
  isUploading = signal(false); // Photo en cours d'envoi
  // Groupes du profil en cours d'édition : 'none' | 'member' | 'admin' par groupe
  groupDraft: Record<string, GroupChoice> = {};
  // Gestion des groupes (super-admin)
  newGroupName = '';
  groupNameDrafts: Record<string, string> = {};
  private toastSvc = inject(Toast);
  private confirmSvc = inject(ConfirmService);
  protected auth = inject(Auth);

  // Palette d'avatars par défaut

  // On ne voit que ses groupes, sauf le super-admin qui voit tout
  private readonly restricted = computed(() => !this.auth.isAdmin());

  readonly sections = computed<ProfileSection[]>(() => {
    // Son propre profil en tête de chaque groupe, les autres par ordre alphabétique
    const all = this.familyMembers();
    const members = [...all.filter((m) => this.isMe(m)), ...all.filter((m) => !this.isMe(m))];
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

  // Recherche d'un profil par son prénom, sans tenir compte des accents ni des majuscules
  readonly searchQuery = signal('');
  readonly isSearching = computed(() => !!searchable(this.searchQuery()));

  // Inutile avec un seul profil à l'écran (mais jamais retirée pendant une recherche)
  readonly showSearch = computed(
    () => this.isSearching() || new Set(this.sections().flatMap((s) => s.members.map((m) => m.id))).size > 1,
  );

  // Sections affichées : pendant une recherche, seulement les profils trouvés (sans « Ajouter »)
  readonly visibleSections = computed<ProfileSection[]>(() => {
    const query = searchable(this.searchQuery());
    if (!query) return this.sections();
    return this.sections()
      .map((s) => ({ ...s, canAdd: false, members: s.members.filter((m) => searchable(m.name).includes(query)) }))
      .filter((s) => s.members.length > 0);
  });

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

  constructor(private supabaseSvc: Supabase) {}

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
    if (this.auth.previewProfile()) return false; // « Voir comme » : lecture seule
    return this.isMe(member) || this.auth.canManage(this.groupIdsOf(member.id));
  }

  // « Voir comme » (super-admin) : le site tel que ce profil le voit, en lecture seule
  previewAs(member: Member) {
    this.auth.setPreviewId(member.id);
    window.location.reload();
  }

  async unlinkAccount() {
    const id = this.selectedMember.id;
    if (!id) return;
    if (!(await this.confirmSvc.ask(`Dissocier le compte du profil ${this.selectedMember.name} ?`, 'Dissocier'))) return;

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
      await this.loadPendingClaims();
    } catch (err) {
      console.error(err);
      this.toastSvc.show('Erreur lors du chargement des profils', 'error');
    } finally {
      this.isLoading.set(false);
    }
  }

  private async loadPendingClaims() {
    if (!this.canAddSomewhere()) {
      this.pendingClaims.set([]);
      return;
    }
    // Migration pas encore passée : pas de demandes
    this.pendingClaims.set(await this.supabaseSvc.getPendingClaims().catch(() => []));
  }

  async decideClaim(claim: ProfileClaim, approve: boolean) {
    const question = approve
      ? `Associer ${claim.email ?? 'ce compte'} au profil ${claim.profile_name} ?`
      : `Refuser la demande de ${claim.email ?? 'ce compte'} pour le profil ${claim.profile_name} ?`;
    if (!(await this.confirmSvc.ask(question, approve ? 'Associer' : 'Refuser'))) return;

    try {
      await this.supabaseSvc.decideClaim(claim.id, approve);
      this.toastSvc.show(approve ? 'Demande acceptée ✅' : 'Demande refusée');
      await this.fetchMembers();
    } catch (err: any) {
      console.error(err);
      this.toastSvc.show(err?.message ?? 'Erreur lors de la validation', 'error');
      await this.loadPendingClaims();
    }
  }

  openAddModal(groupId: string | null) {
    this.selectedMember = { id: '', name: '', avatar_url: '' };
    this.groupDraft = this.emptyGroupDraft();
    if (groupId) this.groupDraft[groupId] = 'member';
    this.showProfileModal();
  }

  // La fenêtre sert à tous les profils : on oublie le fichier choisi pour le précédent
  private showProfileModal() {
    this.photoInput.nativeElement.value = '';
    this.isUploading.set(false);
    this.modal.nativeElement.showModal();
  }

  async deleteMember(event: Event, id: string) {
    event.stopPropagation();

    const confirmDelete = await this.confirmSvc.ask('Envoyer ce profil à la corbeille ?', 'Envoyer à la corbeille');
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

  private closeTrashIfEmpty() {
    if (this.deletedMembers().length === 0) this.closeTrash();
  }

  async restoreMember(id: string) {
    const error = await this.supabaseSvc.restoreProfile(id);
    if (error) {
      this.toastSvc.show('Erreur lors de la restauration', 'error');
      return;
    }
    this.deletedMembers.update((members) => members.filter((m) => m.id !== id));
    this.toastSvc.show('Profil restauré');
    this.closeTrashIfEmpty();
    await this.fetchMembers();
  }

  async permanentlyDeleteMember(id: string) {
    const confirmDelete = await this.confirmSvc.ask(
      'Supprimer définitivement ce profil ? Cette action est irréversible.',
      'Supprimer',
    );
    if (!confirmDelete) return;

    const error = await this.supabaseSvc.permanentlyDeleteProfile(id);
    if (error) {
      this.toastSvc.show('Erreur lors de la suppression définitive', 'error');
      return;
    }
    this.deletedMembers.update((members) => members.filter((m) => m.id !== id));
    this.toastSvc.show('Profil supprimé définitivement');
    this.closeTrashIfEmpty();
  }

  async emptyTrash() {
    const ids = this.deletedMembers().map((m) => m.id);
    if (
      !(await this.confirmSvc.ask(
        `Supprimer définitivement tous les profils de la corbeille (${ids.length}), avec leurs listes de cadeaux ? Cette action est irréversible.`,
        'Tout supprimer',
      ))
    ) {
      return;
    }

    const error = await this.supabaseSvc.permanentlyDeleteProfiles(ids);
    if (error) {
      console.error(error);
      this.toastSvc.show('Erreur lors de la suppression définitive', 'error');
      return;
    }
    this.deletedMembers.set([]);
    this.toastSvc.show('Corbeille vidée');
    this.closeTrashIfEmpty();
  }

  async editMember(event: Event, member: Member) {
    event.stopPropagation();
    // On crée une copie pour ne pas modifier l'original en direct
    this.selectedMember = { ...member };
    this.groupDraft = this.emptyGroupDraft();
    for (const m of this.memberships().filter((x) => x.profile_id === member.id)) {
      this.groupDraft[m.group_id] = m.role;
    }
    this.showProfileModal();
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
        err?.code === '23505'
          ? 'Un groupe porte déjà ce nom'
          : 'Erreur lors de la création du groupe',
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
    if (!(await this.confirmSvc.ask(warning, 'Supprimer'))) return;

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
    if (!file) return;

    // Le profil ouvert au moment du choix : la fenêtre peut servir à un autre avant la fin de l'envoi
    const member = this.selectedMember;
    this.isUploading.set(true);
    try {
      member.avatar_url = await this.supabaseSvc.uploadAvatar(file);
    } catch (err) {
      console.error(err);
      if (this.selectedMember === member) input.value = ''; // La photo n'est pas partie
      this.toastSvc.show("Erreur lors de l'envoi de la photo", 'error');
    } finally {
      if (this.selectedMember === member) this.isUploading.set(false);
    }
  }

  // Couleur stable par membre : dérivée de son id, pas recalculée à chaque
  // cycle de détection de changement (sinon elle "clignote" à l'écran).
  getAvatarColor(member: Member): string {
    return avatarColor(member.id);
  }
}
