import {
  Component,
  computed,
  inject,
  OnInit,
  signal,
  ChangeDetectionStrategy,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { GiftEvent, GiftEventAction } from '../models/gift/gift';
import { Group } from '../models/group/group';
import { euros } from '../models/purchase/purchase';
import { GiftEventChoice, Supabase } from '../services/supabase';
import { ConfirmService } from '../services/confirm';
import { Toast } from '../services/toast';

// Nombre d'événements chargés à la fois
const PAGE_SIZE = 50;

// Historique des actions sur les cadeaux (admin) : qui a acheté, participé, supprimé... et quand
@Component({
  selector: 'app-history',
  standalone: true,
  templateUrl: './history.html',
  styleUrl: './history.css',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule],
})
export class HistoryComponent implements OnInit {
  protected readonly euros = euros;
  private supabaseSvc = inject(Supabase);
  private router = inject(Router);
  private toastSvc = inject(Toast);
  private confirmSvc = inject(ConfirmService);

  events = signal<GiftEvent[]>([]);
  groups = signal<Group[]>([]);
  isLoading = signal(true);
  isLoadingMore = signal(false);
  hasMore = signal(false);
  // Choix proposés dans les filtres (tout l'historique du groupe choisi)
  members = signal<GiftEventChoice[]>([]);
  actors = signal<GiftEventChoice[]>([]);
  groupFilter = signal('');
  memberFilter = signal('');
  actorFilter = signal('');
  actionFilter = signal<'' | GiftEventAction>('');

  // Participation ajoutée ou retirée pour quelqu'un d'autre : c'est l'auteur qui agit, pas le participant
  labelOf(event: GiftEvent): string {
    const units = Number(event.details?.['units']);
    if (units && (event.action === 'units_purchased' || event.action === 'units_returned')) {
      const pieces = `${units} exemplaire${units > 1 ? 's' : ''}`;
      return event.action === 'units_purchased' ? `🛍️ a acheté ${pieces} de` : `↩️ a annulé ${pieces} de`;
    }
    const contributor = event.details?.['contributor'];
    if (typeof contributor === 'string' && contributor !== event.actor_name) {
      if (event.action === 'contribution_added') return `👥 a ajouté ${contributor} à la cagnotte de`;
      if (event.action === 'contribution_removed') return `↩️ a retiré ${contributor} de la cagnotte de`;
    }
    return this.actionLabels[event.action] ?? event.action;
  }

  // Partial : une action ajoutée côté base plus tard s'affiche quand même (nom brut)
  readonly actionLabels: Partial<Record<string, string>> = {
    created: '➕ a ajouté',
    edited: '✏️ a modifié',
    purchased: '🛍️ a marqué comme acheté',
    unpurchased: '↩️ a retiré « acheté » de',
    units_purchased: '🛍️ a acheté des exemplaires de',
    units_returned: '↩️ a annulé des exemplaires de',
    reserved: '🎁 a réservé',
    unreserved: '🔓 a libéré',
    contribution_added: '👥 participe à',
    contribution_removed: '↩️ ne participe plus à',
    deleted: '🗑️ a mis à la corbeille',
    restored: '♻️ a restauré',
    permanently_deleted: '❌ a supprimé définitivement',
    profile_created: '👤 a créé le profil',
    profile_renamed: '✏️ a renommé le profil',
    profile_deleted: '🗑️ a mis à la corbeille le profil',
    profile_restored: '♻️ a restauré le profil',
    profile_permanently_deleted: '❌ a supprimé définitivement le profil',
    account_linked: '🔗 a associé un compte au profil',
    account_unlinked: '⛓️‍💥 a dissocié le compte du profil',
    claim_requested: '🙋 a demandé le profil',
    claim_approved: '✅ a accepté la demande pour le profil',
    claim_rejected: '🚫 a refusé la demande pour le profil',
    mail_sent: '📧 a envoyé le mail',
    mail_failed: '⚠️ n’a pas pu envoyer le mail',
    group_joined: '👥 a ajouté au groupe',
    group_left: '🚪 a retiré du groupe',
    group_role_changed: '⭐ a changé le rôle dans le groupe',
    group_created: '🆕 a créé le groupe',
    group_renamed: '✏️ a renommé le groupe',
    group_deleted: '❌ a supprimé le groupe',
  };

  // Type de mail (details.kind)
  readonly mailLabels: Partial<Record<string, string>> = {
    digest: 'Récapitulatif du jour',
    gift_created: 'Nouvelle idée',
    purchased: 'Cadeau acheté',
    comment: 'Nouveau commentaire',
    contribution: 'Nouvelle participation',
    profile_created: 'Nouveau profil',
    claim_requested: 'Nouvelle demande de profil',
    claim_approved: 'Demande de profil acceptée',
  };

  // Filtre « type d'action », regroupé pour rester lisible
  readonly actionGroups: { label: string; actions: GiftEventAction[] }[] = [
    {
      label: 'Cadeaux',
      actions: [
        'created',
        'edited',
        'purchased',
        'unpurchased',
        'units_purchased',
        'units_returned',
        'contribution_added',
        'contribution_removed',
        'reserved',
        'unreserved',
        'deleted',
        'restored',
        'permanently_deleted',
      ],
    },
    {
      label: 'Profils',
      actions: [
        'profile_created',
        'profile_renamed',
        'profile_deleted',
        'profile_restored',
        'profile_permanently_deleted',
        'account_linked',
        'account_unlinked',
        'claim_requested',
        'claim_approved',
        'claim_rejected',
      ],
    },
    { label: 'Mails', actions: ['mail_sent', 'mail_failed'] },
    {
      label: 'Groupes',
      actions: [
        'group_joined',
        'group_left',
        'group_role_changed',
        'group_created',
        'group_renamed',
        'group_deleted',
      ],
    },
  ];

  // Type d'événement, pour construire la phrase affichée
  kindOf(event: GiftEvent): 'gift' | 'profile' | 'membership' | 'group' | 'mail' {
    if (event.action.startsWith('mail_')) return 'mail';
    if (
      event.action.startsWith('profile_') ||
      event.action.startsWith('account_') ||
      event.action.startsWith('claim_')
    ) {
      return 'profile';
    }
    if (['group_joined', 'group_left', 'group_role_changed'].includes(event.action)) {
      return 'membership';
    }
    if (event.action.startsWith('group_')) return 'group';
    return 'gift';
  }

  detail(event: GiftEvent, key: string): string {
    const value = event.details?.[key];
    return typeof value === 'string' ? value : '';
  }

  // Pastille de l'auteur sans photo : initiale + couleur stable (mêmes couleurs que l'accueil)
  private readonly avatarColors = [
    '#c1666b',
    '#5b7c82',
    '#d9a441',
    '#8a7ca8',
    '#4c6b70',
    '#a34e53',
    '#7a8fa6',
    '#b8894a',
  ];

  // La base enregistre « système » ; la majuscule n'est que pour l'affichage
  actorLabel(name: string | null): string {
    return name === 'système' ? 'Système' : (name ?? '?');
  }

  actorInitial(event: GiftEvent): string {
    const name = event.actor_name ?? '';
    return name && name !== 'système' ? name.charAt(0).toUpperCase() : '⚙';
  }

  actorColor(event: GiftEvent): string {
    // Même clé que l'accueil (id du profil) pour retrouver la même couleur
    const key = event.actor_profile_id ?? event.actor_name ?? '';
    if (!key || event.actor_name === 'système') return 'var(--color-muted)';
    let hash = 0;
    for (let i = 0; i < key.length; i++) {
      hash = key.charCodeAt(i) + ((hash << 5) - hash);
    }
    return this.avatarColors[Math.abs(hash) % this.avatarColors.length];
  }

  roleLabel(role: string): string {
    return role === 'admin' ? 'admin' : 'membre';
  }

  readonly hasFilters = computed(
    () =>
      !!(this.groupFilter() || this.memberFilter() || this.actorFilter() || this.actionFilter()),
  );

  readonly selectedList = computed(() => this.members().find((m) => m.id === this.memberFilter()));
  isDeletingList = signal(false);

  // Liste d'un profil déjà supprimé définitivement : efface aussi ses événements
  async deleteListHistory() {
    const list = this.selectedList();
    if (!list?.deleted || this.isDeletingList()) return;
    const confirmed = await this.confirmSvc.ask(
      `Effacer de l'historique toutes les actions de la liste de ${list.name} ? Cette action est irréversible.`,
      'Effacer',
    );
    if (!confirmed) return;

    this.isDeletingList.set(true);
    try {
      await this.supabaseSvc.deleteListHistory(list.id);
    } catch (err) {
      console.error(err);
      this.toastSvc.show("Erreur lors de la suppression de l'historique", 'error');
      return;
    } finally {
      this.isDeletingList.set(false);
    }
    this.toastSvc.show(`Liste de ${list.name} effacée de l'historique`);
    await this.resetFilters();
  }

  async ngOnInit() {
    const [groups] = await Promise.all([
      this.supabaseSvc.getGroups().catch(() => [] as Group[]),
      this.loadFilterChoices(),
      this.reload(),
    ]);
    this.groups.set(groups);
  }

  async setGroupFilter(groupId: string) {
    this.groupFilter.set(groupId);
    this.isLoading.set(true);
    await this.loadFilterChoices();
    if (this.groupFilter() !== groupId) return; // Un autre groupe a été choisi entre-temps
    // La liste ou l'auteur choisi n'est peut-être pas dans ce groupe
    if (!this.members().some((m) => m.id === this.memberFilter())) this.memberFilter.set('');
    if (!this.actors().some((a) => a.id === this.actorFilter())) this.actorFilter.set('');
    await this.reload();
  }

  setMemberFilter(member: string) {
    this.memberFilter.set(member);
    return this.reload();
  }

  setActorFilter(actor: string) {
    this.actorFilter.set(actor);
    return this.reload();
  }

  setActionFilter(action: '' | GiftEventAction) {
    this.actionFilter.set(action);
    return this.reload();
  }

  resetFilters() {
    this.memberFilter.set('');
    this.actorFilter.set('');
    this.actionFilter.set('');
    return this.setGroupFilter('');
  }

  // Première page, avec les filtres actuels
  reload(): Promise<void> {
    return this.loadPage(null);
  }

  async loadMore() {
    const last = this.events().at(-1);
    if (!last || !this.hasMore() || this.isLoading() || this.isLoadingMore()) return;
    await this.loadPage(last.id);
  }

  // Numéro de la dernière requête : une réponse en retard (filtre changé depuis) est ignorée
  private requestId = 0;

  private async loadPage(beforeId: number | null) {
    const request = ++this.requestId;
    this.isLoading.set(beforeId === null);
    this.isLoadingMore.set(beforeId !== null);
    try {
      // Un événement de plus que la page : sert seulement à savoir s'il y a une suite
      const rows = await this.supabaseSvc.getGiftEventsPage(
        PAGE_SIZE + 1,
        {
          groupId: this.groupFilter(),
          member: this.memberFilter(),
          actor: this.actorFilter(),
          action: this.actionFilter(),
        },
        beforeId,
      );
      if (request !== this.requestId) return;
      const page = rows.slice(0, PAGE_SIZE);
      this.hasMore.set(rows.length > PAGE_SIZE);
      this.events.update((current) => (beforeId === null ? page : [...current, ...page]));
    } catch (err) {
      if (request !== this.requestId) return;
      console.error(err);
      if (beforeId === null) {
        this.events.set([]);
        this.hasMore.set(false);
      }
      this.toastSvc.show("Erreur lors du chargement de l'historique", 'error');
    } finally {
      if (request === this.requestId) {
        this.isLoading.set(false);
        this.isLoadingMore.set(false);
      }
    }
  }

  private async loadFilterChoices() {
    const groupId = this.groupFilter();
    try {
      const { members, actors } = await this.supabaseSvc.getGiftEventFilters(groupId);
      if (this.groupFilter() !== groupId) return;
      this.members.set([...members].sort((a, b) => a.name.localeCompare(b.name)));
      this.actors.set([...actors].sort((a, b) => a.name.localeCompare(b.name)));
    } catch (err) {
      console.error(err); // L'historique reste lisible, sans ces deux filtres
    }
  }

  formatDate(dateString: string): string {
    return new Intl.DateTimeFormat('fr-FR', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(dateString));
  }

  openList(event: GiftEvent) {
    if (event.member_id) this.router.navigate(['/list', event.member_id]);
  }
}
