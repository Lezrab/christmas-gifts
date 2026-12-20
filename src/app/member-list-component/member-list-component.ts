import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  OnInit,
  signal,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { EditableGiftFields, Supabase } from '../services/supabase';
import { Gift, ReceivedGift } from '../models/gift/gift';
import { ThemeService } from '../services/theme';
import { isBirthdaySoon } from '../theme';
import { GiftComment } from '../models/gift-comment/gift-comment';
import { FormsModule } from '@angular/forms';
import { environment } from '../../environments/environment';
import { Title } from '@angular/platform-browser';
import { Toast } from '../services/toast';
import { Auth } from '../services/auth';
import { MemberSizes, SizeCategory } from '../models/member/member';

@Component({
  selector: 'app-member-list',
  standalone: true,
  templateUrl: './member-list-component.html',
  styleUrl: './member-list-component.css',
  imports: [FormsModule], // Ajoute FormsModule si tu veux éditer les cadeaux ici
})
export class MemberListComponent implements OnInit {
  memberId = '';
  memberName = signal('');
  gifts = signal<Gift[]>([]);
  deletedGifts = signal<Gift[]>([]);
  selectedGift = signal<Gift | null>(null);
  @ViewChild('giftModal') giftModal!: ElementRef<HTMLDialogElement>;
  @ViewChild('detailsModal') detailsModal!: ElementRef<HTMLDialogElement>;
  @ViewChild('trashModal') trashModal!: ElementRef<HTMLDialogElement>;
  private titleService = inject(Title);
  private toastSvc = inject(Toast);
  protected auth = inject(Auth);
  private themeSvc = inject(ThemeService);
  private destroyRef = inject(DestroyRef);
  isUploading = signal(false);

  // Anniversaire du profil dans les 7 jours : bannière + thème Anniversaire
  birthdaySoon = signal(false);

  // Sur sa propre liste : cadeaux achetés pour soi, révélés après Noël / l'anniversaire
  receivedGifts = signal<(Gift & { received: ReceivedGift })[]>([]);

  // Droits sur cette liste
  private currentMemberId = signal('');
  // Groupes du profil affiché : déterminent qui peut agir sur la liste
  private memberGroupIds = signal<string[]>([]);
  readonly isOwnList = computed(
    () => !!this.currentMemberId() && this.auth.myProfile()?.id === this.currentMemberId(),
  );
  // Ajouter / modifier des idées, réserver, acheter : sa liste ou celles de ses groupes
  readonly canEdit = computed(
    () => this.auth.canEdit() && this.auth.canActOn(this.currentMemberId(), this.memberGroupIds()),
  );
  // Infos acheté / réservé / commentaires : jamais pour un visiteur ni sur sa propre liste
  readonly showStatus = computed(() => this.canEdit() && !this.isOwnList());
  // Connecté mais hors des groupes de ce profil : lecture seule
  readonly isOutsider = computed(
    () => this.auth.isLoggedIn() && !!this.currentMemberId() && !this.canEdit(),
  );
  // Tailles & précisions : propriétaire du profil, admin de son groupe ou super-admin
  readonly canEditInfos = computed(
    () => this.isOwnList() || this.auth.canManage(this.memberGroupIds()),
  );

  // Infos du profil (tailles + précisions) affichées en haut de la liste
  readonly sizeCategories: { key: SizeCategory; label: string; options: string[] }[] = [
    { key: 'haut', label: '👕 Haut', options: ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'] },
    {
      key: 'bas',
      label: '👖 Pantalon',
      options: ['34', '36', '38', '40', '42', '44', '46', '48', '50'],
    },
    {
      key: 'chaussures',
      label: '👟 Chaussures',
      options: Array.from({ length: 14 }, (_, i) => String(35 + i)), // 35 à 48
    },
    { key: 'chaussettes', label: '🧦 Chaussettes', options: ['35-38', '39-42', '43-46', '47-50'] },
  ];
  memberSizes = signal<MemberSizes>({});
  memberNotes = signal('');
  hasInfos = computed(
    () => !!this.memberNotes() || Object.values(this.memberSizes()).some((s) => s?.length),
  );
  isEditingInfos = signal(false);
  sizesDraft: MemberSizes = {};
  notesDraft = '';

  // Fil de commentaires du cadeau affiché dans la modale de détails
  comments = signal<GiftComment[]>([]);
  newCommentContent = '';

  // Objet tampon pour le nouveau cadeau (ou celui en cours de modification)
  newGift: Partial<Gift> = {
    title: '',
    comment: '',
    price: undefined,
    url: '',
    image_url: '',
    is_important: false,
    image_from_link_preview: false,
  };

  currentYear = new Date().getFullYear();
  availableYears = [
    this.currentYear,
    this.currentYear + 1,
    this.currentYear + 2,
    this.currentYear + 3,
  ];

  selectedYears = signal<number[]>([]);
  searchQuery = signal('');

  filteredGifts = computed(() => {
    const years = this.selectedYears();
    const query = this.searchQuery().trim().toLowerCase();
    let result = this.gifts();

    if (years.length > 0) {
      result = result.filter((gift) => {
        if (!gift.created_at) return false;
        // Extraction robuste de l'année
        const giftYear = parseInt(gift.created_at.split('-')[0]);
        return years.includes(giftYear);
      });
    }

    if (query) {
      result = result.filter(
        (gift) =>
          gift.title.toLowerCase().includes(query) ||
          (gift.comment ?? '').toLowerCase().includes(query),
      );
    }

    return result;
  });

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private supabaseSvc: Supabase,
  ) {}

  ngOnInit() {
    // Récupère l'ID passé dans l'URL (/list/ID). On s'abonne plutôt que lire le snapshot :
    // en passant d'une liste à une autre (ex : clic sur son prénom), Angular réutilise le composant.
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      this.memberId = params.get('id') ?? '';
      this.currentMemberId.set(this.memberId);
      this.isEditingInfos.set(false);
      this.resetFilters();

      if (this.memberId) {
        this.loadMemberData();
      }
    });
  }

  getListTitle(name: string) {
    if (!name) return 'Idées cadeaux';
    return `Idées cadeaux pour ${name}`;
  }

  async loadMemberData() {
    try {
      // On récupère le profil (nom) et ses groupes (droits) avant tout le reste
      const [profile, memberships] = await Promise.all([
        this.supabaseSvc.getProfileById(this.memberId),
        this.supabaseSvc.getMemberships(this.memberId).catch((err) => {
          console.error(err); // Migration des groupes pas encore passée
          return [];
        }),
      ]);
      this.memberGroupIds.set(memberships.map((m) => m.group_id));
      this.memberName.set(profile?.name || 'Inconnu');
      this.memberSizes.set(profile?.sizes ?? {});
      this.memberNotes.set(profile?.notes ?? '');
      this.titleService.setTitle(this.getListTitle(this.memberName()));

      this.birthdaySoon.set(isBirthdaySoon(profile?.birthday));
      this.themeSvc.setOverride(this.birthdaySoon() ? 'birthday' : null);

      // On récupère les cadeaux liés à ce membre
      let data = await this.supabaseSvc.getGiftsByMember(this.memberId);

      // Sa propre liste : les cadeaux révélés partent dans la section « Reçus »
      if (this.isOwnList()) {
        const received = await this.supabaseSvc.getReceivedGifts(this.memberId).catch((err) => {
          console.error(err); // Migration SQL pas encore passée : on garde la liste telle quelle
          return [] as ReceivedGift[];
        });
        const byId = new Map(received.map((r) => [r.gift_id, r]));
        this.receivedGifts.set(
          data
            .filter((g) => byId.has(g.id!))
            .map((g) => ({ ...g, is_purchased: true, received: byId.get(g.id!)! }))
            .sort((a, b) => b.received.purchased_at.localeCompare(a.received.purchased_at)),
        );
        data = data.filter((g) => !byId.has(g.id!));
      } else {
        this.receivedGifts.set([]);
      }

      // Infos acheté / réservé : la base ne les renvoie qu'aux personnes autorisées
      if (this.showStatus()) {
        const statuses = await this.supabaseSvc.getGiftStatuses(this.memberId);
        const byId = new Map(statuses.map((s) => [s.gift_id, s]));
        for (const gift of data) {
          const status = byId.get(gift.id!);
          gift.is_purchased = status?.is_purchased ?? false;
          gift.reserved_by = status?.reserved_by ?? null;
        }
      }

      this.gifts.set(this.sortGifts(data));
    } catch (err) {
      console.error(err);
      this.toastSvc.show('Erreur lors du chargement des données', 'error');
    }
  }

  goBack() {
    this.router.navigate(['/']);
  }

  startEditingInfos() {
    this.sizesDraft = structuredClone(this.memberSizes());
    this.notesDraft = this.memberNotes();
    this.isEditingInfos.set(true);
  }

  cancelEditingInfos() {
    this.isEditingInfos.set(false);
  }

  isSizeSelected(category: SizeCategory, size: string): boolean {
    return this.sizesDraft[category]?.includes(size) ?? false;
  }

  toggleSize(category: SizeCategory, size: string) {
    const current = this.sizesDraft[category] ?? [];
    const options = this.sizeCategories.find((c) => c.key === category)!.options;
    const next = current.includes(size) ? current.filter((s) => s !== size) : [...current, size];
    // On garde l'ordre des options (S, M, L... plutôt que l'ordre de clic)
    this.sizesDraft[category] = next.sort((a, b) => options.indexOf(a) - options.indexOf(b));
  }

  async saveInfos() {
    const notes = this.notesDraft.trim();
    // On ne stocke pas les catégories vides
    const sizes: MemberSizes = {};
    for (const { key } of this.sizeCategories) {
      if (this.sizesDraft[key]?.length) sizes[key] = this.sizesDraft[key];
    }

    const { error } = await this.supabaseSvc.updateProfile(this.memberId, {
      sizes,
      notes: notes || null,
    });
    if (error) {
      console.error(error);
      this.toastSvc.show("Erreur lors de l'enregistrement des infos", 'error');
      return;
    }
    this.memberSizes.set(sizes);
    this.memberNotes.set(notes);
    this.isEditingInfos.set(false);
    this.toastSvc.show('Infos enregistrées');
  }

  resetFilters() {
    this.selectedYears.set([]);
    this.searchQuery.set('');
  }

  openGiftModal() {
    this.newGift = {
      member_id: this.memberId,
      title: '',
      comment: '',
      url: '',
      is_important: false,
      image_url: '',
    };
    this.giftModal.nativeElement.showModal();
  }

  openGiftUpdateModal(gift: Gift) {
    this.newGift = { ...gift };
    this.giftModal.nativeElement.showModal();
  }

  closeGiftModal() {
    this.giftModal.nativeElement.close();
    this.newGift = {};
  }

  openDetailsModal(gift: Gift) {
    this.selectedGift.set(gift);
    this.comments.set([]);
    this.newCommentContent = '';
    this.detailsModal.nativeElement.showModal();
    if (this.showStatus()) {
      this.loadComments(gift.id!);
    }
  }

  closeDetailsModal() {
    this.detailsModal.nativeElement.close();
    this.selectedGift.set(null);
  }

  async loadComments(giftId: string) {
    try {
      const data = await this.supabaseSvc.getCommentsByGift(giftId);
      // On ignore la réponse si l'utilisateur a changé de cadeau entre-temps
      if (this.selectedGift()?.id === giftId) {
        this.comments.set(data);
      }
    } catch (err) {
      console.error(err);
      this.toastSvc.show('Erreur lors du chargement des commentaires', 'error');
    }
  }

  async addComment() {
    const gift = this.selectedGift();
    const author = this.auth.displayName();
    const content = this.newCommentContent.trim();
    if (!gift?.id || !author || !content) return;

    try {
      const created = await this.supabaseSvc.addComment({ gift_id: gift.id, author, content });
      this.comments.update((current) => [...current, created]);
      this.newCommentContent = '';
    } catch (err) {
      console.error(err);
      this.toastSvc.show("Erreur lors de l'ajout du commentaire", 'error');
    }
  }

  canDeleteComment(comment: GiftComment): boolean {
    const userId = this.auth.session()?.user.id;
    return this.auth.isAdmin() || (!!userId && comment.user_id === userId);
  }

  async deleteComment(id: string) {
    const error = await this.supabaseSvc.deleteComment(id);
    if (error) {
      this.toastSvc.show('Erreur lors de la suppression du commentaire', 'error');
      return;
    }
    this.comments.update((current) => current.filter((c) => c.id !== id));
  }

  formatCommentDate(dateString?: string): string {
    if (!dateString) return '';
    return new Intl.DateTimeFormat('fr-FR', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(dateString));
  }

  async saveGift() {
    if (!this.newGift.title) return;

    // Uniquement les champs modifiables (jamais acheté / réservé, protégés côté base)
    const giftData: EditableGiftFields = {
      title: this.newGift.title,
      comment: this.newGift.comment,
      url: this.newGift.url,
      price: this.newGift.price,
      image_url: this.newGift.image_url,
      is_important: this.newGift.is_important ?? false,
      image_from_link_preview: this.newGift.image_from_link_preview ?? false,
    };
    const isUpdate = !!this.newGift.id;

    // On ajoute l'URL seulement si elle passe le test
    if (!this.isValidUrl(this.newGift.url)) {
      giftData.url = '';
      if (giftData.image_from_link_preview) {
        giftData.image_url = '';
      }
    }

    try {
      if (this.newGift.id) {
        // MODIFICATION
        await this.supabaseSvc.updateGift(this.newGift.id, giftData);
      } else {
        // AJOUT
        await this.supabaseSvc.addGift({ ...giftData, member_id: this.memberId });
      }
      this.closeGiftModal();
      await this.loadMemberData(); // Rafraîchit la liste dans tous les cas
      this.toastSvc.show(isUpdate ? 'Cadeau modifié' : 'Cadeau ajouté');
    } catch (err) {
      console.error(err);
      this.toastSvc.show("Erreur lors de l'enregistrement du cadeau", 'error');
    }
  }

  onBackdropClick(event: MouseEvent) {
    const dialogElement = event.target as HTMLDialogElement;
    if (dialogElement.tagName !== 'DIALOG') return;

    dialogElement.close();
    if (dialogElement === this.giftModal?.nativeElement) {
      this.newGift = {};
    }
    if (dialogElement === this.detailsModal?.nativeElement) {
      this.selectedGift.set(null);
    }
  }

  // Suppression douce : le cadeau part à la corbeille
  async deleteGift(event: Event, id: string) {
    event.stopPropagation(); // Empêche de déclencher d'autres clics
    const error = await this.supabaseSvc.deleteGift(id);
    if (error) {
      this.toastSvc.show('Erreur lors de la suppression', 'error');
      return;
    }
    this.gifts.update((current) => current.filter((g) => g.id !== id));
    this.toastSvc.show('Cadeau envoyé à la corbeille');
  }

  async openTrash() {
    try {
      const deleted = await this.supabaseSvc.getDeletedGiftsByMember(this.memberId);
      this.deletedGifts.set(deleted);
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

  async restoreGift(id: string) {
    const error = await this.supabaseSvc.restoreGift(id);
    if (error) {
      this.toastSvc.show('Erreur lors de la restauration', 'error');
      return;
    }
    this.deletedGifts.update((current) => current.filter((g) => g.id !== id));
    this.toastSvc.show('Cadeau restauré');
    await this.loadMemberData();
  }

  async permanentlyDeleteGift(id: string) {
    const confirmDelete = confirm(
      'Supprimer définitivement ce cadeau ? Cette action est irréversible.',
    );
    if (!confirmDelete) return;

    const error = await this.supabaseSvc.permanentlyDeleteGift(id);
    if (error) {
      this.toastSvc.show('Erreur lors de la suppression définitive', 'error');
      return;
    }
    this.deletedGifts.update((current) => current.filter((g) => g.id !== id));
    this.toastSvc.show('Cadeau supprimé définitivement');
  }

  async togglePurchased(event: Event, gift: Gift) {
    event.stopPropagation();
    if (!gift.id) return;

    await this.setPurchased(gift.id, !gift.is_purchased, true);
  }

  // withUndo : affiche un toast « Annuler » pour rattraper un clic accidentel
  private async setPurchased(giftId: string, value: boolean, withUndo: boolean) {
    const { error } = await this.supabaseSvc.setGiftPurchased(giftId, value);
    if (error) {
      this.toastSvc.show('Erreur lors de la mise à jour', 'error');
      return;
    }
    this.patchGiftLocally(giftId, { is_purchased: value });

    if (withUndo) {
      this.toastSvc.show(value ? 'Marqué comme acheté' : 'Plus marqué comme acheté', 'success', {
        label: 'Annuler',
        run: () => this.setPurchased(giftId, !value, false),
      });
    }
  }

  formatShortDate(dateString: string): string {
    return new Intl.DateTimeFormat('fr-FR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date(dateString));
  }

  async toggleImportant(event: Event, gift: Gift) {
    event.stopPropagation();
    if (!gift.id) return;

    const nextValue = !gift.is_important;
    const { error } = await this.supabaseSvc.setGiftImportant(gift.id, nextValue);
    if (error) {
      this.toastSvc.show('Erreur lors de la mise à jour', 'error');
      return;
    }
    this.patchGiftLocally(gift.id, { is_important: nextValue });
  }

  // Tri : cadeaux achetés à la fin, puis favoris d'abord, puis par titre
  private sortGifts(gifts: Gift[]): Gift[] {
    return [...gifts].sort((a, b) => {
      if (a.is_purchased !== b.is_purchased) {
        return a.is_purchased ? 1 : -1;
      }
      if (a.is_important === b.is_important) {
        return a.title.localeCompare(b.title);
      }
      return a.is_important ? -1 : 1;
    });
  }

  // Met à jour un cadeau localement (liste + modale de détails si ouverte) sans tout recharger
  private patchGiftLocally(giftId: string, patch: Partial<Gift>) {
    this.gifts.update((current) =>
      this.sortGifts(current.map((g) => (g.id === giftId ? { ...g, ...patch } : g))),
    );
    if (this.selectedGift()?.id === giftId) {
      this.selectedGift.update((g) => (g ? { ...g, ...patch } : g));
    }
  }

  printList() {
    window.print();
  }

  async reserveGift(event: Event, gift: Gift) {
    event.stopPropagation();
    if (!gift.id) return;

    const name = this.auth.displayName();
    if (!name) return;

    const { error } = await this.supabaseSvc.reserveGift(gift.id, name);
    if (error) {
      this.toastSvc.show('Erreur lors de la réservation', 'error');
      return;
    }
    this.patchGiftLocally(gift.id, { reserved_by: name });
    this.toastSvc.show('Réservation enregistrée');
  }

  async releaseGift(event: Event, gift: Gift) {
    event.stopPropagation();
    if (!gift.id) return;

    const { error } = await this.supabaseSvc.reserveGift(gift.id, null);
    if (error) {
      this.toastSvc.show('Erreur lors de la libération du cadeau', 'error');
      return;
    }
    this.patchGiftLocally(gift.id, { reserved_by: null });
    this.toastSvc.show('Réservation annulée');
  }

  // Dans ta classe MemberListComponent
  isSearching = signal(false);

  async onUrlPaste() {
    const url = this.newGift.url;

    if (!url || url.trim() === '') {
      this.newGift.image_url = undefined;
      return;
    }

    // On lance le chargement
    this.isSearching.set(true);

    try {
      const response = await fetch(`https://api.linkpreview.net/?q=${url}`, {
        headers: { 'X-Linkpreview-Api-Key': environment.linkPreviewKey },
      });

      if (response.ok) {
        const data = await response.json();
        if (data && data.image) {
          this.newGift.image_url = data.image;
          this.newGift.title = data.title;
          this.newGift.image_from_link_preview = true;
        }
      } else {
        this.newGift.image_url = undefined;
      }
    } catch (err) {
      this.newGift.image_url = undefined;
    } finally {
      // Dans tous les cas (succès ou erreur), on arrête la roue
      this.isSearching.set(false);
    }
  }

  isValidUrl(url: string | undefined): boolean {
    if (!url || url.trim() === '') return false;
    try {
      new URL(url); // Tente de construire l'URL
      return true;
    } catch {
      return false;
    }
  }

  formatDateFr(dateString: string): string {
    if (!dateString) return '';

    const date = new Date(dateString);

    // Configuration du formatage en français
    const formatter = new Intl.DateTimeFormat('fr-FR', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    const formattedDate = formatter.format(date);

    // Optionnel : Mettre la première lettre en majuscule (Lundi...)
    return formattedDate.charAt(0).toUpperCase() + formattedDate.slice(1);
  }

  toggleYearFilter(year: number) {
    const currentFilters = this.selectedYears();

    if (currentFilters.includes(year)) {
      // Si l'année est déjà là, on la retire (Désélection)
      this.selectedYears.set(currentFilters.filter((y) => y !== year));
    } else {
      // Sinon, on l'ajoute au tableau (Cumul)
      this.selectedYears.set([...currentFilters, year]);
    }
  }

  async onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    try {
      this.isUploading.set(true);

      // 1. Upload vers le bucket
      const publicUrl = await this.supabaseSvc.uploadGiftImage(file);

      // 2. Mise à jour de l'URL
      this.newGift.image_url = publicUrl;

      // 3. CRUCIAL : On indique que l'image est maintenant MANUELLE
      // Cela "écrase" l'état précédent du LinkPreview
      this.newGift.image_from_link_preview = false;

      this.isUploading.set(false);
    } catch (err) {
      console.error("Échec de l'upload immédiat :", err);
      this.isUploading.set(false);
      this.toastSvc.show("Erreur lors de l'envoi de l'image.", 'error');
    }
  }

  ngOnDestroy() {
    // Remet le titre d'origine de ton app
    this.titleService.setTitle('Idées Cadeaux');
    this.themeSvc.setOverride(null); // Retour au thème de la date
  }
}
