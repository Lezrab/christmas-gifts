import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  OnInit,
  signal,
  ViewChild,
  ChangeDetectionStrategy,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { EditableGiftFields, GiftPurchaseLot, Supabase } from '../services/supabase';
import { Gift, GiftAdvance, GiftContribution, ReceivedGift } from '../models/gift/gift';
import { ThemeService } from '../services/theme';
import { isBirthdaySoon, nextOccasion, revealedUntil } from '../theme';
import { GiftComment } from '../models/gift-comment/gift-comment';
import { FormsModule } from '@angular/forms';
import { Title } from '@angular/platform-browser';
import { Toast } from '../services/toast';
import { ConfirmService } from '../services/confirm';
import { Auth } from '../services/auth';
import { Member, MemberSizes, SizeCategory } from '../models/member/member';
import { euros } from '../models/purchase/purchase';

// Membre du groupe proposé dans une cagnotte (userId : son compte, null s'il n'en a pas)
interface PotPerson {
  id: string;
  name: string;
  userId: string | null;
  label: string;
}

// Idées que la base refuse d'effacer : les comptes de la cagnotte en dépendent
const KEPT_MESSAGE =
  'Gardé dans la corbeille : déjà acheté ou avec une cagnotte, l’effacer ferait perdre les comptes';

@Component({
  selector: 'app-member-list',
  standalone: true,
  templateUrl: './member-list-component.html',
  styleUrl: './member-list-component.css',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule, RouterLink],
})
export class MemberListComponent implements OnInit {
  private readonly injector = inject(Injector);
  memberId = '';
  memberName = signal('');
  memberBirthday = signal<string | null>(null); // Pour la date de remise habituelle
  // Le profil affiché a-t-il un compte ? (sinon les idées ajoutées ne sont pas « proposées »)
  memberHasAccount = signal(false);
  gifts = signal<Gift[]>([]);
  deletedGifts = signal<Gift[]>([]);
  selectedGift = signal<Gift | null>(null);
  @ViewChild('giftModal') giftModal!: ElementRef<HTMLDialogElement>;
  @ViewChild('detailsModal') detailsModal!: ElementRef<HTMLDialogElement>;
  @ViewChild('trashModal') trashModal!: ElementRef<HTMLDialogElement>;
  private titleService = inject(Title);
  private toastSvc = inject(Toast);
  private confirmSvc = inject(ConfirmService);
  protected auth = inject(Auth);
  private themeSvc = inject(ThemeService);
  private destroyRef = inject(DestroyRef);
  isUploading = signal(false);
  // Premier chargement de la liste (pas les rafraîchissements après une action)
  isLoading = signal(true);

  // Anniversaire du profil dans les 7 jours : bannière + thème Anniversaire
  birthdaySoon = signal(false);

  // Sur sa propre liste : cadeaux achetés pour soi, révélés le jour où ils sont offerts
  receivedGifts = signal<(Gift & { received: ReceivedGift })[]>([]);

  // Droits sur cette liste
  private currentMemberId = signal('');
  // Groupes du profil affiché : déterminent qui peut agir sur la liste
  private memberGroupIds = signal<string[]>([]);
  readonly isOwnList = computed(
    () => !!this.currentMemberId() && this.auth.myProfile()?.id === this.currentMemberId(),
  );
  // Ajouter / modifier des idées, acheter, participer : sa liste ou celles de ses groupes
  readonly canEdit = computed(
    () => this.auth.canEdit() && this.auth.canActOn(this.currentMemberId(), this.memberGroupIds()),
  );
  // Infos acheté / participations / commentaires : jamais hors de ses groupes ni sur sa propre liste
  // (« Voir comme » : visibles sans pouvoir agir, donc showStatus sans canEdit)
  readonly showStatus = computed(
    () =>
      this.auth.canActOn(this.currentMemberId(), this.memberGroupIds()) &&
      !this.isOwnList() &&
      !this.isSurpriseForMe(),
  );
  // « Voir comme » quelqu'un, sur la vraie liste du super-admin : la base lui en cache les achats
  readonly isSurpriseForMe = computed(
    () => !!this.auth.previewProfile() && this.auth.ownProfileId() === this.currentMemberId(),
  );
  // Profil hors de ses groupes (ex : la famille vue par un ami, via un lien) : liste fermée.
  // Un profil présent dans deux groupes reste visible des deux. La base fait la même vérification.
  readonly noAccess = signal(false);
  // Tailles & précisions : propriétaire du profil, admin de son groupe ou super-admin
  readonly canEditInfos = computed(
    () =>
      !this.auth.previewProfile() &&
      (this.isOwnList() || this.auth.canManage(this.memberGroupIds())),
  );
  // Ordre de préférence : mêmes droits que les infos du profil
  readonly canReorder = this.canEditInfos;
  isReordering = signal(false);

  // Abonné aux mails de cette liste ? null = indisponible (sa propre liste, hors de ses groupes...)
  isSubscribed = signal<boolean | null>(null);
  isSavingSubscription = signal(false);

  // Participations (cagnotte) : visibles comme les statuts, jamais sur sa propre liste
  contributions = signal<GiftContribution[]>([]);
  advances = signal<GiftAdvance[]>([]);
  // Idées dont la cagnotte est à parts égales (les autres : montant libre)
  potSplits = signal<Set<string>>(new Set());
  isSavingPot = signal(false); // Enregistrement en cours (avance ou remboursement)
  protected readonly euros = euros;
  contributionAmountDraft: number | null = null;
  private readonly contributionsByGift = computed(() => {
    const map = new Map<string, GiftContribution[]>();
    for (const c of this.contributions()) {
      map.set(c.gift_id, [...(map.get(c.gift_id) ?? []), c]);
    }
    // Sa propre participation en tête, les autres dans l'ordre d'arrivée
    for (const [giftId, list] of map) {
      map.set(giftId, [...list.filter((c) => c.is_mine), ...list.filter((c) => !c.is_mine)]);
    }
    return map;
  });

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
  openSizeCategory = signal<SizeCategory | null>(null);
  siteIcons = signal<Record<string, string>>({}); // Logos gardés en base, par site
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

  searchQuery = signal('');

  filteredGifts = computed(() => {
    const query = this.searchQuery().trim().toLowerCase();
    if (!query) return this.gifts();
    return this.gifts().filter(
      (gift) =>
        gift.title.toLowerCase().includes(query) ||
        (gift.comment ?? '').toLowerCase().includes(query),
    );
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
      this.isSubscribed.set(null);
      this.searchQuery.set('');

      if (this.memberId) {
        this.isLoading.set(true);
        this.loadMemberData();
      } else {
        this.isLoading.set(false);
      }
    });
  }

  getListTitle(name: string) {
    if (!name) return 'Idées cadeaux';
    return `Idées cadeaux pour ${name}`;
  }

  // Numéro du dernier chargement : en passant vite d'une liste à l'autre, un chargement plus
  // ancien peut finir après le nouveau, et ne doit alors rien afficher
  private loadId = 0;

  async loadMemberData() {
    const loadId = ++this.loadId;
    const stale = () => loadId !== this.loadId;
    try {
      // D'abord ses groupes : hors des siens, on n'en lit pas plus (pas même le prénom)
      const memberships = await this.supabaseSvc.getMemberships(this.memberId).catch((err) => {
        console.error(err); // Migration des groupes pas encore passée
        return [];
      });
      if (stale()) return;
      this.memberGroupIds.set(memberships.map((m) => m.group_id));
      // (Sans compte validé, siteGuard ne laisse pas arriver jusqu'ici)
      this.noAccess.set(
        this.auth.isLoggedIn() && !this.auth.canActOn(this.memberId, this.memberGroupIds()),
      );
      if (this.noAccess()) {
        this.memberName.set('');
        this.gifts.set([]);
        this.receivedGifts.set([]);
        this.memberSizes.set({});
        this.memberNotes.set('');
        this.birthdaySoon.set(false);
        this.memberBirthday.set(null);
        this.themeSvc.setOverride(null);
        this.titleService.setTitle('Liste non accessible');
        return;
      }

      const profile = await this.supabaseSvc.getProfileById(this.memberId);
      if (stale()) return;
      this.memberName.set(profile?.name || 'Inconnu');
      this.memberHasAccount.set(!!profile?.user_id);
      this.memberSizes.set(profile?.sizes ?? {});
      this.memberNotes.set(profile?.notes ?? '');
      this.titleService.setTitle(this.getListTitle(this.memberName()));

      this.birthdaySoon.set(isBirthdaySoon(profile?.birthday));
      this.memberBirthday.set(profile?.birthday ?? null);
      this.themeSvc.setOverride(this.birthdaySoon() ? 'birthday' : null);

      // On récupère les cadeaux liés à ce membre
      // (les idées proposées par d'autres sont filtrées par la base sur sa propre liste)
      let data = await this.supabaseSvc.getGiftsByMember(this.memberId);
      if (stale()) return;

      // Sa propre liste : les cadeaux révélés partent dans la section « Reçus ».
      // La base renvoie leurs détails complets, y compris les idées proposées qui étaient cachées.
      if (this.isOwnList()) {
        // « Voir comme » : la base répond au super-admin, on cache ici ce qu'elle cache au titulaire
        if (this.auth.previewProfile()) data = data.filter((g) => !g.proposed_by);
        const received = await this.supabaseSvc.getReceivedGifts(this.memberId).catch((err) => {
          console.error(err); // Migration SQL pas encore passée : on garde la liste telle quelle
          return [] as ReceivedGift[];
        });
        if (stale()) return;
        // Idée en plusieurs exemplaires : elle reste dans la liste tant qu'il en manque
        const quantities = new Map(data.map((g) => [g.id, g.quantity ?? 1]));
        const receivedIds = new Set(
          received.filter((r) => (r.quantity ?? 1) >= (quantities.get(r.gift_id) ?? 1)).map((r) => r.gift_id),
        );
        this.receivedUnits.set(new Map(received.map((r) => [r.gift_id, r.quantity ?? 1])));
        this.receivedGifts.set(
          received.map((r) => ({
            id: r.gift_id,
            created_at: r.created_at,
            member_id: this.memberId,
            title: r.title,
            comment: r.comment ?? undefined,
            url: r.url ?? undefined,
            price: r.price ?? undefined,
            image_url: r.image_url ?? '',
            quantity: r.quantity ?? 1,
            proposed_by: r.proposed_by,
            is_important: false,
            image_from_link_preview: false,
            is_purchased: true,
            received: r,
          })),
        );
        data = data.filter((g) => !receivedIds.has(g.id!));
      } else {
        this.receivedGifts.set([]);
        this.receivedUnits.set(new Map());
      }

      // Infos acheté / participations : la base ne les renvoie qu'aux personnes autorisées
      if (this.showStatus()) {
        const [statuses, contributions, advances, subscriptions] = await Promise.all([
          this.supabaseSvc.getGiftStatuses(this.memberId),
          this.supabaseSvc.getContributions(this.memberId).catch((err) => {
            console.error(err); // Migration SQL pas encore passée
            return [] as GiftContribution[];
          }),
          this.supabaseSvc.getAdvances(this.memberId).catch((err) => {
            console.error(err); // Migration SQL pas encore passée
            return [] as GiftAdvance[];
          }),
          // « Voir comme » : ce seraient les abonnements du super-admin
          this.auth.previewProfile()
            ? null
            : this.supabaseSvc.getMySubscriptions().catch((err) => {
                console.error(err); // Migration SQL pas encore passée
                return null;
              }),
        ]);
        if (stale()) return;
        this.isSubscribed.set(subscriptions && subscriptions.includes(this.memberId));
        const byId = new Map(statuses.map((s) => [s.gift_id, s]));
        for (const gift of data) {
          gift.is_purchased = byId.get(gift.id!)?.is_purchased ?? false;
        }
        this.contributions.set(this.asViewer(contributions));
        this.advances.set(this.asViewer(advances));
        void this.loadLots();
        void this.loadPotSplits();
      } else {
        this.contributions.set([]);
        this.advances.set([]);
        this.lots.set([]);
        this.potSplits.set(new Set());
        this.isSubscribed.set(null);
      }

      this.gifts.set(this.sortGifts(data));
      void this.loadSiteIcons(data);
    } catch (err) {
      if (stale()) return;
      console.error(err);
      this.toastSvc.show('Erreur lors du chargement des données', 'error');
    } finally {
      if (!stale()) this.isLoading.set(false);
    }
  }

  // « Voir comme » : la base calcule is_mine pour le super-admin, on le refait pour le profil regardé
  private asViewer<T extends { is_mine: boolean; user_id?: string | null }>(rows: T[]): T[] {
    const viewer = this.auth.previewProfile();
    if (!viewer) return rows;
    return rows.map((r) => ({ ...r, is_mine: !!r.user_id && r.user_id === viewer.user_id }));
  }

  async toggleSubscription() {
    if (this.isSavingSubscription()) return;
    const subscribe = !this.isSubscribed();
    this.isSavingSubscription.set(true);
    try {
      await this.supabaseSvc.setSubscriptions([this.memberId], subscribe);
      this.isSubscribed.set(subscribe);
      this.toastSvc.show(
        subscribe
          ? 'Cette liste sera dans ton récapitulatif du soir 🔔'
          : 'Tu ne recevras plus de mail pour cette liste',
      );
    } catch (err) {
      console.error(err);
      this.toastSvc.show("Erreur lors de l'enregistrement de l'abonnement", 'error');
    } finally {
      this.isSavingSubscription.set(false);
    }
  }

  startEditingInfos() {
    this.sizesDraft = structuredClone(this.memberSizes());
    this.notesDraft = this.memberNotes();
    this.openSizeCategory.set(null);
    this.isEditingInfos.set(true);
  }

  toggleSizeCategory(category: SizeCategory) {
    this.openSizeCategory.update((open) => (open === category ? null : category));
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

  openGiftModal() {
    this.giftError.set('');
    this.newGift = {
      member_id: this.memberId,
      title: '',
      comment: '',
      url: '',
      is_important: false,
      image_url: '',
      quantity: 1,
    };
    this.splitDraft = false;
    this.buyDraft = { on: false, units: 1, revealOn: nextOccasion(this.today, this.memberBirthday()) };
    this.lastPreviewedUrl = '';
    this.previewFilled.set(false);
    this.giftModal.nativeElement.showModal();
  }

  // Achats de l'idée en cours de modification dont on peut changer la date de remise
  // (jamais sur sa propre liste : les achats n'y sont pas chargés)
  editableLots(): GiftPurchaseLot[] {
    if (!this.newGift.id || !this.showStatus()) return [];
    return this.lotsFor(this.newGift.id).filter((l) => l.can_change && l.reveal_on > this.revealedUntil);
  }

  // Répartition de la cagnotte choisie dans la fenêtre d'ajout / modification (liste d'un autre seulement)
  splitDraft = false;

  showPotChoice(): boolean {
    return this.showStatus() && !this.isOwnList();
  }

  // Idée en cours de modification, telle que la liste la connaît (cagnotte, achats)
  editedGift(): Gift | null {
    return this.newGift.id ? (this.gifts().find((g) => g.id === this.newGift.id) ?? null) : null;
  }

  // « Je l'ai acheté » dans la fenêtre d'ajout / modification, avec le jour où ce sera offert :
  // évite d'ajouter l'idée, puis de la marquer comme achetée, puis de choisir la date
  buyDraft = { on: false, units: 1, revealOn: '' };

  canBuyInModal(): boolean {
    if (!this.showPotChoice()) return false;
    if (!this.newGift.id) return true;
    const gift = this.editedGift();
    return !!gift && !gift.is_purchased && this.remainingUnits(gift) > 0 && !this.lotsFor(gift.id).some((l) => l.is_mine);
  }

  // Exemplaires qu'on peut encore prendre, avec la quantité saisie dans la fenêtre
  private buyableUnits(): number {
    const quantity = Math.min(99, Math.max(1, Math.round(Number(this.newGift.quantity) || 1)));
    const gift = this.editedGift();
    return Math.max(quantity - (gift ? this.boughtUnits(gift) : 0), 0);
  }

  // Dates de remise saisies dans la fenêtre « Modifier », par achat ; enregistrées avec « Modifier »
  revealEdits: Record<string, string> = {};

  openGiftUpdateModal(gift: Gift) {
    this.newGift = { ...gift };
    this.revealEdits = {};
    this.splitDraft = this.isEqualSplit(gift.id);
    this.buyDraft = {
      on: false,
      units: Math.max(this.remainingUnits(gift), 1),
      revealOn: nextOccasion(this.today, this.memberBirthday()),
    };
    // La cagnotte est tenue dans cette fenêtre (plus dans les détails)
    this.potNameDraft = '';
    if (this.showPotChoice()) void this.loadPotPeople();
    this.contributionAmountDraft = null;
    // Lien déjà enregistré : pas de nouvel aperçu tant qu'on ne le change pas
    this.lastPreviewedUrl = gift.url?.trim() ?? '';
    this.giftError.set('');
    this.previewFilled.set(false);
    this.giftModal.nativeElement.showModal();
    // Idée enregistrée sans logo, d'un site encore jamais vu : on le cherche maintenant
    // (gardé en base pour tout le site, et pour l'idée avec « Modifier »)
    const host = this.siteHost(gift.url);
    if (!gift.site_icon && host && !this.siteIcons()[host]) void this.findSiteIcon(gift);
    // Photo encore chez la boutique (idée enregistrée avant les copies) : on la copie chez nous,
    // gardée avec « Modifier »
    if (gift.image_from_link_preview && gift.image_url && !this.isStoredImage(gift.image_url)) {
      void this.copyShopImage(gift);
    }
  }

  // Photo déjà dans le stockage Supabase (envoyée à la main, ou copiée depuis la boutique)
  private isStoredImage(url: string): boolean {
    return url.includes('/storage/v1/object/public/');
  }

  private async copyShopImage(gift: Gift) {
    try {
      const token = this.auth.session()?.access_token;
      const response = await fetch(
        `/.netlify/functions/link-preview?q=${encodeURIComponent(gift.image_url)}&only=image`,
        { headers: token ? { Authorization: `Bearer ${token}` } : {} },
      );
      if (!response.ok) return;
      const { image }: { image?: string | null } = await response.json();
      // Toujours la même idée, avec la même photo
      if (image && this.newGift.id === gift.id && this.newGift.image_url === gift.image_url) {
        this.newGift.image_url = image;
      }
    } catch (err) {
      console.error(err); // Pas de copie : l'idée garde la photo de la boutique
    }
  }

  // Logos gardés en base pour les sites des idées qui n'ont pas le leur
  private async loadSiteIcons(gifts: Gift[]) {
    const hosts = [
      ...new Set(gifts.filter((g) => !g.site_icon).map((g) => this.siteHost(g.url))),
    ].filter((host): host is string => !!host && !this.siteIcons()[host]);
    if (!hosts.length) return;
    const found = await this.supabaseSvc.getSiteIcons(hosts);
    this.siteIcons.update((icons) => ({ ...icons, ...found }));
  }

  private async findSiteIcon(gift: Gift) {
    try {
      const token = this.auth.session()?.access_token;
      const response = await fetch(
        `/.netlify/functions/link-preview?q=${encodeURIComponent(gift.url!.trim())}&only=page`,
        { headers: token ? { Authorization: `Bearer ${token}` } : {} },
      );
      if (!response.ok) return;
      const { icon }: { icon?: string | null } = await response.json();
      // Toujours la même idée, avec le même lien
      if (!icon) return;
      const host = this.siteHost(gift.url)!;
      this.siteIcons.update((icons) => ({ ...icons, [host]: icon })); // Les autres cartes du site aussi
      if (this.newGift.id === gift.id && this.newGift.url?.trim() === gift.url!.trim()) {
        this.newGift.site_icon = icon;
      }
    } catch (err) {
      console.error(err); // Pas de logo : la carte garde l'icône habituelle du site
    }
  }

  closeGiftModal() {
    this.giftModal.nativeElement.close();
    this.newGift = {};
  }

  openDetailsModal(gift: Gift) {
    this.selectedGift.set(gift);
    this.contributionAmountDraft = null;
    this.unitsDraft = 1;
    this.revealDraft = '';
    this.comments.set([]);
    this.newCommentContent = '';
    this.detailsModal.nativeElement.showModal();
    // Le contenu n'est rendu qu'après : on place ensuite le focus sur le titre, en haut,
    // plutôt que sur un bouton ou un champ plus bas (défilement / zoom automatique sur mobile)
    setTimeout(() => {
      const dialog = this.detailsModal.nativeElement;
      dialog.querySelector<HTMLElement>('.details-title')?.focus({ preventScroll: true });
      dialog.querySelector('.modal-content')?.scrollTo({ top: 0 });
    });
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
    if (this.auth.previewProfile()) return false;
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

  // Affiché dans la fenêtre d'ajout, sous les champs
  giftError = signal('');
  isSavingGift = signal(false);

  async saveGift() {
    if (this.isSavingGift()) return; // Double clic : un seul ajout
    this.giftError.set('');
    if (!this.newGift.title?.trim()) {
      this.giftError.set('Donne un titre à ton idée pour pouvoir l’enregistrer.');
      document.getElementById('gift-title')?.focus();
      return;
    }

    // Uniquement les champs modifiables (jamais « acheté », protégé côté base)
    const giftData: EditableGiftFields = {
      title: this.newGift.title,
      comment: this.newGift.comment,
      url: this.newGift.url,
      price: this.newGift.price,
      image_url: this.newGift.image_url,
      is_important: this.newGift.is_important ?? false,
      image_from_link_preview: this.newGift.image_from_link_preview ?? false,
      site_icon: this.newGift.site_icon ?? null,
      quantity: Math.min(99, Math.max(1, Math.round(Number(this.newGift.quantity) || 1))),
    };
    const isUpdate = !!this.newGift.id;

    // On ajoute l'URL seulement si elle passe le test
    if (!this.isValidUrl(this.newGift.url)) {
      giftData.url = '';
      giftData.site_icon = null;
      if (giftData.image_from_link_preview) {
        giftData.image_url = '';
      }
    }

    const revealChanges = this.editableLots().filter((l) => {
      const draft = this.revealEdits[l.id];
      return draft && draft !== l.reveal_on;
    });
    if (revealChanges.some((l) => this.revealEdits[l.id] < this.today)) {
      this.giftError.set('Choisis une date de remise à partir d’aujourd’hui.');
      return;
    }
    const buy = this.canBuyInModal() && this.buyDraft.on;
    const buyUnits = Math.round(Number(this.buyDraft.units) || 0);
    if (buy && (!this.buyDraft.revealOn || this.buyDraft.revealOn < this.today)) {
      this.giftError.set('Choisis une date de remise à partir d’aujourd’hui.');
      return;
    }
    if (buy && (buyUnits < 1 || buyUnits > this.buyableUnits())) {
      this.giftError.set(`Tu peux en acheter de 1 à ${this.buyableUnits()}.`);
      return;
    }

    this.isSavingGift.set(true);
    try {
      if (this.newGift.id) {
        // MODIFICATION
        await this.supabaseSvc.updateGift(this.newGift.id, giftData);
        // Date de remise de ses achats, changée dans la fenêtre
        for (const l of revealChanges) {
          await this.supabaseSvc.setPurchaseRevealOn(l.id, this.revealEdits[l.id]);
        }
        if (revealChanges.length) await this.loadLots();
        // La répartition de la cagnotte se change directement dans la section Cagnotte de la fenêtre
        if (buy) await this.buyFromModal(this.newGift.id, buyUnits);
      } else {
        // AJOUT (à parts égales ou déjà acheté : il faut l'identifiant de l'idée créée)
        const split = this.showPotChoice() && this.splitDraft;
        const id = await this.supabaseSvc.addGift({ ...giftData, member_id: this.memberId }, split || buy);
        if (split && id) await this.supabaseSvc.setPotSplit(id, true);
        if (buy && id) await this.buyFromModal(id, buyUnits);
      }
      this.closeGiftModal();
      await this.loadMemberData(); // Rafraîchit la liste dans tous les cas
      this.toastSvc.show(
        (isUpdate ? 'Cadeau modifié' : 'Cadeau ajouté') + (buy ? ' et marqué comme acheté' : ''),
      );
    } catch (err: any) {
      console.error(err);
      const reason = err?.message ? ` (${err.message})` : '';
      this.giftError.set(`L’enregistrement a échoué${reason}. Réessaie dans un instant.`);
    } finally {
      this.isSavingGift.set(false);
    }
  }

  // Achat fait depuis la fenêtre d'ajout / modification, à la date choisie (date habituelle : rien à envoyer)
  private async buyFromModal(giftId: string, units: number) {
    await this.supabaseSvc.changeMyPurchase(giftId, units);
    if (this.buyDraft.revealOn === nextOccasion(this.today, this.memberBirthday())) return;
    const mine = (await this.supabaseSvc.getGiftPurchases(this.memberId)).find(
      (l) => l.gift_id === giftId && l.is_mine,
    );
    if (mine) await this.supabaseSvc.setPurchaseRevealOn(mine.id, this.buyDraft.revealOn);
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
    // Pas de confirmation, mais un clic accidentel (au doigt, sur la liste d'un autre) se rattrape
    this.toastSvc.show('Cadeau envoyé à la corbeille', 'success', {
      label: 'Annuler',
      run: () => this.restoreGift(id),
    });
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

  private closeTrashIfEmpty() {
    if (this.deletedGifts().length === 0) this.closeTrash();
  }

  async restoreGift(id: string) {
    const error = await this.supabaseSvc.restoreGift(id);
    if (error) {
      this.toastSvc.show('Erreur lors de la restauration', 'error');
      return;
    }
    this.deletedGifts.update((current) => current.filter((g) => g.id !== id));
    this.toastSvc.show('Cadeau restauré');
    this.closeTrashIfEmpty();
    await this.loadMemberData();
  }

  async permanentlyDeleteGift(id: string) {
    const confirmDelete = await this.confirmSvc.ask(
      'Supprimer définitivement ce cadeau ? Cette action est irréversible.',
      'Supprimer',
    );
    if (!confirmDelete) return;

    const { error, kept } = await this.supabaseSvc.permanentlyDeleteGift(id);
    if (error) {
      this.toastSvc.show('Erreur lors de la suppression définitive', 'error');
      return;
    }
    if (kept) {
      this.toastSvc.show(KEPT_MESSAGE, 'error');
      return;
    }
    this.deletedGifts.update((current) => current.filter((g) => g.id !== id));
    this.toastSvc.show('Cadeau supprimé définitivement');
    this.closeTrashIfEmpty();
  }

  async emptyTrash() {
    const ids = this.deletedGifts().map((g) => g.id!);
    if (
      !(await this.confirmSvc.ask(
        `Supprimer définitivement tout le contenu de la corbeille (${ids.length}) ? Cette action est irréversible.`,
        'Tout supprimer',
      ))
    ) {
      return;
    }

    const { error, kept } = await this.supabaseSvc.permanentlyDeleteGifts(ids);
    if (error) {
      console.error(error);
      this.toastSvc.show('Erreur lors de la suppression définitive', 'error');
      return;
    }
    if (kept) {
      // Seulement sur la liste d'un autre : le titulaire ne doit pas apprendre qu'une idée est achetée
      this.toastSvc.show(KEPT_MESSAGE, 'error');
      this.deletedGifts.set(await this.supabaseSvc.getDeletedGiftsByMember(this.memberId));
      return;
    }
    this.deletedGifts.set([]);
    this.toastSvc.show('Corbeille vidée');
    this.closeTrashIfEmpty();
  }

  async togglePurchased(event: Event, gift: Gift) {
    event.stopPropagation();
    if (!gift.id) return;

    // Plusieurs exemplaires : on choisit combien (ou on annule le sien) dans les détails,
    // sans jamais décocher d'un coup les achats des autres
    if ((gift.quantity ?? 1) > 1) {
      this.openDetailsModal(gift);
      return;
    }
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
    void this.loadLots(); // La base crée (ou annule) les lots : date de remise proposée

    if (withUndo) {
      // Acheté : on propose tout de suite le jour où le cadeau sera offert (le ✓ de la carte
      // annule toujours l'achat) ; plus acheté : on peut revenir en arrière
      this.toastSvc.show(
        value ? 'Marqué comme acheté' : 'Plus marqué comme acheté',
        'success',
        value
          ? { label: 'Choisir la date', run: () => this.chooseRevealDate(giftId) }
          : { label: 'Annuler', run: () => this.setPurchased(giftId, !value, false) },
      );
    }
  }

  // Ouvre les détails sur la date de remise de son achat
  async chooseRevealDate(giftId: string) {
    await this.loadLots();
    const gift = this.gifts().find((g) => g.id === giftId);
    if (!gift) return;
    this.openDetailsModal(gift);
    afterNextRender(
      () => {
        const input = this.detailsModal.nativeElement.querySelector<HTMLInputElement>('.purchases input[type="date"]');
        input?.scrollIntoView({ block: 'center' });
        input?.focus();
      },
      { injector: this.injector },
    );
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

  // Tri : achetés à la fin, favoris d'abord (toujours groupés en haut), puis l'ordre de
  // préférence choisi par le titulaire, puis (idées pas encore classées) par titre
  private sortGifts(gifts: Gift[]): Gift[] {
    return [...gifts].sort((a, b) => {
      if (!!a.is_purchased !== !!b.is_purchased) {
        return a.is_purchased ? 1 : -1;
      }
      if (!!a.is_important !== !!b.is_important) {
        return a.is_important ? -1 : 1;
      }
      const pa = a.position ?? Number.POSITIVE_INFINITY;
      const pb = b.position ?? Number.POSITIVE_INFINITY;
      if (pa !== pb) return pa - pb;
      return a.title.localeCompare(b.title);
    });
  }

  // Les favoris restent groupés en haut : une idée déplacée sous une idée ordinaire n'est
  // plus favorite, une idée ordinaire placée au-dessus d'un favori le devient
  private applyFavoriteBlock(ordered: Gift[], movedId: string): Gift[] {
    const i = ordered.findIndex((g) => g.id === movedId);
    const gift = ordered[i];
    const above = ordered[i - 1];
    const below = ordered[i + 1];
    let isImportant = !!gift.is_important;
    if (isImportant && above && !above.is_important) isImportant = false;
    else if (!isImportant && below?.is_important && !below.is_purchased) isImportant = true;
    if (isImportant === !!gift.is_important) return ordered;
    return ordered.map((g) => (g.id === movedId ? { ...g, is_important: isImportant } : g));
  }

  // --- Ordre de préférence ---

  toggleReordering() {
    this.isReordering.update((v) => !v);
    if (this.isReordering()) this.searchQuery.set(''); // On classe toute la liste
  }

  // Idées à classer : les achetées restent en fin de liste
  readonly reorderableGifts = computed(() => this.gifts().filter((g) => !g.is_purchased));

  // Déplace une idée d'un cran (-1 : plus haut, +1 : plus bas) puis enregistre tout l'ordre
  async moveGift(event: Event, gift: Gift, direction: -1 | 1) {
    event.stopPropagation();
    const ordered = [...this.gifts()];
    const index = ordered.findIndex((g) => g.id === gift.id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ordered.length) return;
    if (!!ordered[target].is_purchased !== !!gift.is_purchased) return; // On ne mélange pas avec les achetés

    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
    const previous = this.gifts();
    this.gifts.set(this.applyFavoriteBlock(ordered, gift.id!));
    await this.saveOrder(previous);
  }

  // Glisser-déposer (souris) : la liste se réordonne pendant le geste, enregistrée au lâcher
  readonly draggedId = signal<string | null>(null);
  private orderBeforeDrag: Gift[] | null = null;

  onDragStart(event: DragEvent, gift: Gift) {
    this.draggedId.set(gift.id!);
    this.orderBeforeDrag = this.gifts();
    event.dataTransfer?.setData('text/plain', gift.id!); // Requis par Firefox
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  onDragOver(event: DragEvent, target: Gift) {
    const id = this.draggedId();
    if (!id) return;
    event.preventDefault(); // Autorise le dépôt ici
    if (id === target.id || target.is_purchased) return;
    const ordered = [...this.gifts()];
    const from = ordered.findIndex((g) => g.id === id);
    const to = ordered.findIndex((g) => g.id === target.id);
    const [moved] = ordered.splice(from, 1);
    ordered.splice(to, 0, moved);
    this.gifts.set(this.applyFavoriteBlock(ordered, id)); // L'étoile suit le geste, en direct
  }

  async onDragEnd() {
    const previous = this.orderBeforeDrag;
    this.draggedId.set(null);
    this.orderBeforeDrag = null;
    const unchanged = (g: Gift, i: number) =>
      g.id === this.gifts()[i]?.id && !!g.is_important === !!this.gifts()[i]?.is_important;
    if (!previous || previous.every(unchanged)) return;
    await this.saveOrder(previous);
  }

  // Enregistre l'ordre affiché, et les favoris gagnés ou perdus en route ;
  // en cas d'échec, revient à la liste d'avant
  private async saveOrder(previous: Gift[]) {
    const ordered = this.gifts().map((g, i) => ({ ...g, position: i + 1 }));
    this.gifts.set(ordered);
    const wasImportant = new Map(previous.map((g) => [g.id, !!g.is_important]));
    const favoriteChanges = ordered.filter((g) => wasImportant.get(g.id) !== !!g.is_important);
    try {
      for (const gift of favoriteChanges) {
        const { error } = await this.supabaseSvc.setGiftImportant(gift.id!, !!gift.is_important);
        if (error) throw error;
      }
      await this.supabaseSvc.reorderGifts(
        this.memberId,
        ordered.map((g) => g.id!),
      );
      for (const gift of favoriteChanges) {
        this.toastSvc.show(
          gift.is_important ? `⭐ « ${gift.title} » devient favori` : `« ${gift.title} » n’est plus favori`,
        );
      }
    } catch (err) {
      console.error(err);
      this.gifts.set(previous);
      this.toastSvc.show("Impossible d'enregistrer l'ordre", 'error');
    }
  }

  // --- Participations ---

  contributionsFor(giftId: string | undefined): GiftContribution[] {
    return giftId ? (this.contributionsByGift().get(giftId) ?? []) : [];
  }

  myContribution(giftId: string | undefined): GiftContribution | undefined {
    return this.contributionsFor(giftId).find((c) => c.is_mine);
  }

  // Arrondi au centime : additionner des montants à virgule donne sinon 104,99999999999999
  contributionTotal(giftId: string | undefined): number {
    const cents = this.contributionsFor(giftId).reduce((sum, c) => sum + Math.round((Number(c.amount) || 0) * 100), 0);
    return cents / 100;
  }

  // Objectif de la cagnotte : prix × exemplaires qu'elle finance (null si le prix est inconnu).
  // En plusieurs exemplaires, ceux achetés à part (par quelqu'un qui ne participe pas et n'avance
  // pas l'argent) n'en font pas partie. Même règle côté base, dans « Mes achats ».
  potGoal(gift: Gift): number | null {
    if (!gift.price) return null;
    const quantity = gift.quantity ?? 1;
    if (quantity <= 1) return gift.price;
    // Rapprochés par compte : deux homonymes restent deux personnes (même règle que pot_goal en base)
    const inPot = this.contributionsFor(gift.id);
    const advance = this.advanceFor(gift.id);
    const apart = this.lotsFor(gift.id)
      .filter(
        (l) =>
          !inPot.some((c) => this.samePerson(c.user_id, c.contributor_name, l.user_id, l.buyer_name)) &&
          !(advance && this.samePerson(advance.user_id, advance.advancer_name, l.user_id, l.buyer_name)),
      )
      .reduce((sum, l) => sum + l.units, 0);
    return gift.price * Math.max(quantity - apart, 0);
  }

  potRemaining(gift: Gift): number {
    return Math.max(Math.round(((this.potGoal(gift) ?? 0) - this.contributionTotal(gift.id)) * 100) / 100, 0);
  }

  potPercent(gift: Gift): number {
    const goal = this.potGoal(gift);
    return goal ? Math.min(Math.round((this.contributionTotal(gift.id) / goal) * 100), 100) : 0;
  }

  advanceFor(giftId: string | undefined): GiftAdvance | undefined {
    return this.advances().find((a) => a.gift_id === giftId);
  }

  async setAdvance(gift: Gift, advance: boolean) {
    await this.savePot(
      () => this.supabaseSvc.setAdvance(gift.id!, advance),
      advance ? "C'est noté : tu avances l'argent 💳" : "Tu n'avances plus l'argent",
    );
  }

  // --- Achats par lots : qui a pris combien d'exemplaires, offerts (donc révélés) à quelle date ---

  lots = signal<GiftPurchaseLot[]>([]);
  // Sa propre liste : exemplaires déjà reçus (révélés) par idée
  receivedUnits = signal(new Map<string, number>());
  savingLots = signal(false);
  unitsDraft = 1; // Exemplaires à acheter (détails d'une idée en plusieurs exemplaires)
  // Aujourd'hui en heure de Paris (AAAA-MM-JJ), comme la base
  readonly today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
  // Dernier jour déjà révélé au destinataire (le jour même à partir de 20 h) : sa date ne se change plus
  readonly revealedUntil = revealedUntil();

  private async loadLots() {
    const memberId = this.memberId;
    const lots = await this.supabaseSvc.getGiftPurchases(memberId).catch((err) => {
      console.error(err); // Migration SQL pas encore passée
      return [] as GiftPurchaseLot[];
    });
    if (memberId === this.memberId) this.lots.set(this.asViewer(lots));
  }

  lotsFor(giftId: string | undefined): GiftPurchaseLot[] {
    return this.lots().filter((l) => l.gift_id === giftId);
  }

  // Jours où les achats d'une idée seront (ou ont été) offerts, pour la carte : « 25 déc. · 30 déc. »
  // Vide sur sa propre liste : les achats n'y sont pas chargés
  revealDatesLabel(gift: Gift): string {
    const days = [...new Set(this.lotsFor(gift.id).map((l) => l.reveal_on).filter(Boolean))].sort();
    const thisYear = this.today.slice(0, 4);
    return days
      .map((day) =>
        new Intl.DateTimeFormat('fr-FR', {
          day: 'numeric',
          month: 'short',
          year: day.startsWith(thisYear) ? undefined : 'numeric',
          timeZone: 'UTC',
        }).format(new Date(`${day}T00:00:00Z`)),
      )
      .join(' · ');
  }

  boughtUnits(gift: Gift): number {
    return this.lotsFor(gift.id).reduce((sum, l) => sum + l.units, 0);
  }

  remainingUnits(gift: Gift): number {
    return Math.max((gift.quantity ?? 1) - this.boughtUnits(gift), 0);
  }

  // Bouton de la carte : coche tout d'un coup ; en plusieurs exemplaires, ouvre les détails
  purchaseLabel(gift: Gift): string {
    if (gift.is_purchased) return '✓ Acheté';
    const bought = this.boughtUnits(gift);
    if ((gift.quantity ?? 1) > 1 && bought) return `${bought} sur ${gift.quantity} achetés`;
    return 'Marquer comme acheté';
  }

  // Date habituelle : Noël, sinon l'anniversaire du destinataire
  revealOccasion(l: GiftPurchaseLot): string {
    return l.reveal_on.endsWith('-12-25') ? 'Noël' : 'son anniversaire';
  }

  revealLongDate(date: string): string {
    return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(
      new Date(`${date}T12:00:00`),
    );
  }

  // Date proposée dans « J'en achète » : celle de son achat s'il en a déjà un, sinon la date habituelle
  revealDraft = '';

  buyRevealValue(gift: Gift): string {
    return (
      this.revealDraft ||
      this.lotsFor(gift.id).find((l) => l.is_mine)?.reveal_on ||
      nextOccasion(this.today, this.memberBirthday())
    );
  }

  // Prend (delta > 0) ou rend (delta < 0) des exemplaires, avec « Annuler » après un achat.
  // revealOn : jour où ils seront offerts, choisi dans le formulaire (sinon rien ne change)
  async changeMyPurchase(gift: Gift, delta: number, withUndo = true, revealOn = '') {
    if (!gift.id) return;
    const units = Math.round(Number(delta));
    if (!Number.isFinite(units) || units === 0 || (units > 0 && units > this.remainingUnits(gift))) {
      this.toastSvc.show(`Il reste ${this.remainingUnits(gift)} exemplaire(s) à acheter`, 'error');
      return;
    }
    if (revealOn && revealOn < this.today) {
      this.toastSvc.show('Choisis une date à partir d’aujourd’hui', 'error');
      return;
    }
    this.savingLots.set(true);
    try {
      const mine = await this.supabaseSvc.changeMyPurchase(gift.id, units);
      await this.refreshPurchaseStatus(gift.id);
      const myLot = this.lotsFor(gift.id).find((l) => l.is_mine);
      if (revealOn && myLot && revealOn !== myLot.reveal_on) {
        await this.supabaseSvc.setPurchaseRevealOn(myLot.id, revealOn);
        await this.loadLots();
      }
      this.revealDraft = '';
      const message =
        units > 0 ? `${units} exemplaire${units > 1 ? 's' : ''} acheté${units > 1 ? 's' : ''}` : mine ? 'Achat modifié' : 'Achat annulé';
      this.toastSvc.show(
        message,
        'success',
        withUndo && units > 0 ? { label: 'Annuler', run: () => this.changeMyPurchase(gift, -units, false) } : undefined,
      );
      this.unitsDraft = 1;
    } catch (err: any) {
      console.error(err);
      this.toastSvc.show(err?.message ?? "L'achat n'a pas pu être enregistré", 'error');
      await this.refreshPurchaseStatus(gift.id).catch(() => {});
    } finally {
      this.savingLots.set(false);
    }
  }

  // Après un changement de lots : relit les lots et « acheté » (tous les exemplaires pris)
  private async refreshPurchaseStatus(giftId: string) {
    const [statuses] = await Promise.all([this.supabaseSvc.getGiftStatuses(this.memberId), this.loadLots()]);
    const status = statuses.find((s) => s.gift_id === giftId);
    if (status) this.patchGiftLocally(giftId, { is_purchased: status.is_purchased });
  }

  async changeRevealOn(lot: GiftPurchaseLot, date: string | null) {
    if (date === '' || (date && date < this.today)) {
      this.toastSvc.show('Choisis une date à partir d’aujourd’hui', 'error');
      this.lots.update((list) => [...list]); // Remet la date enregistrée dans le champ
      return;
    }
    this.savingLots.set(true);
    try {
      await this.supabaseSvc.setPurchaseRevealOn(lot.id, date);
      this.toastSvc.show(
        date ? `${this.memberName()} le découvrira le ${this.revealLongDate(date)}` : 'Date habituelle remise',
      );
    } catch (err: any) {
      console.error(err);
      this.toastSvc.show(err?.message ?? 'La date n’a pas pu être enregistrée', 'error');
    } finally {
      await this.loadLots();
      this.savingLots.set(false);
    }
  }

  // Tout le groupe peut noter un remboursement (pas seulement qui avance l'argent)
  async setReimbursed(c: GiftContribution, checkbox: HTMLInputElement) {
    const reimbursed = checkbox.checked;
    const saved = await this.savePot(
      () => this.supabaseSvc.setReimbursed(c.id, reimbursed),
      reimbursed ? `${c.contributor_name} a remboursé` : 'Remboursement annulé',
    );
    if (!saved) checkbox.checked = !reimbursed;
  }

  // --- Répartition de la cagnotte : à parts égales (calculées par la base) ou montant libre ---

  private async loadPotSplits() {
    const memberId = this.memberId;
    try {
      const ids = await this.supabaseSvc.getPotSplits(memberId);
      if (memberId === this.memberId) this.potSplits.set(new Set(ids));
    } catch (err) {
      console.error(err); // Migration SQL pas encore passée : tout reste en montant libre
    }
  }

  isEqualSplit(giftId: string | undefined): boolean {
    return !!giftId && this.potSplits().has(giftId);
  }

  async setPotSplit(gift: Gift, equal: boolean) {
    if (!gift.id || equal === this.isEqualSplit(gift.id)) return;
    await this.savePot(
      () => this.supabaseSvc.setPotSplit(gift.id!, equal),
      equal ? 'Cagnotte à parts égales' : 'Cagnotte à montant libre',
    );
  }

  // Part de chacun à parts égales (null : prix inconnu, ou personne ne participe encore)
  equalShare(gift: Gift): number | null {
    const goal = this.potGoal(gift);
    const count = this.contributionsFor(gift.id).length;
    return goal ? Math.round((goal / (count + (this.myContribution(gift.id) ? 0 : 1))) * 100) / 100 : null;
  }

  // Le remboursement n'a pas de sens pour qui avance l'argent : c'est lui qu'on rembourse
  canBeReimbursed(gift: Gift, c: GiftContribution): boolean {
    const advance = this.advanceFor(gift.id);
    return !advance || !this.samePerson(c.user_id, c.contributor_name, advance.user_id, advance.advancer_name);
  }

  // --- Participants ajoutés par n'importe qui du groupe : en un clic, sans formulaire à enregistrer ---

  // Membres des groupes de la liste (sauf son titulaire et soi), proposés en boutons « + Prénom ».
  // label : le prénom, suivi du groupe quand deux membres portent le même (« Léo (Amis) »)
  potPeople = signal<PotPerson[]>([]);
  potNameDraft = ''; // « Autre prénom » : quelqu'un sans compte

  private potPeopleOf = ''; // Liste pour laquelle potPeople a été calculé (son titulaire en est exclu)

  private async loadPotPeople() {
    const memberId = this.memberId;
    if (this.potPeopleOf === memberId) return;
    this.potPeople.set([]);
    try {
      const [profiles, memberships, groupList] = await Promise.all([
        this.supabaseSvc.getProfiles(),
        this.supabaseSvc.getMemberships(),
        this.supabaseSvc.getGroups().catch(() => []),
      ]);
      if (memberId !== this.memberId) return; // Changé de liste entre-temps
      const groups = new Set(this.memberGroupIds());
      const groupName = new Map(groupList.map((g) => [g.id, g.name]));
      const me = this.auth.myProfile()?.id;
      const people = profiles
        .filter((p: Member) => p.id !== memberId && p.id !== me)
        .filter((p: Member) => memberships.some((m) => m.profile_id === p.id && groups.has(m.group_id)));
      const count = (name: string) => people.filter((p: Member) => p.name.toLowerCase() === name.toLowerCase()).length;
      const labels = new Map<string, number>();
      this.potPeopleOf = memberId;
      this.potPeople.set(
        people.map((p: Member) => {
          let label = p.name;
          if (count(p.name) > 1) {
            const where = memberships
              .filter((m) => m.profile_id === p.id && groups.has(m.group_id))
              .map((m) => groupName.get(m.group_id))
              .filter(Boolean)
              .join(', ');
            label = where ? `${p.name} (${where})` : p.name;
            // Même prénom et mêmes groupes : un numéro pour les distinguer
            const seen = (labels.get(label) ?? 0) + 1;
            labels.set(label, seen);
            if (seen > 1) label = `${label} ${seen}`;
          }
          return { id: p.id!, name: p.name, userId: p.user_id ?? null, label };
        }),
      );
    } catch (err) {
      console.error(err); // On peut toujours taper un prénom
    }
  }

  // Même personne : même compte, ou, sans compte des deux côtés, même prénom (comme same_person en base)
  samePerson(userA: string | null | undefined, nameA: string, userB: string | null | undefined, nameB: string): boolean {
    if (userA || userB) return userA === userB;
    return nameA.trim().toLowerCase() === nameB.trim().toLowerCase();
  }

  // Nom affiché d'un participant : distingue deux homonymes du groupe
  contributorLabel(c: GiftContribution): string {
    if (c.is_mine) return 'Toi';
    return (c.user_id && this.potPeople().find((p) => p.userId === c.user_id)?.label) || c.contributor_name;
  }

  // Membres pas encore dans la cagnotte
  missingPeople(gift: Gift): PotPerson[] {
    const inPot = this.contributionsFor(gift.id);
    return this.potPeople().filter(
      (p) => !inPot.some((c) => this.samePerson(c.user_id, c.contributor_name, p.userId, p.name)),
    );
  }

  private addToPot(giftId: string, person: { id: string | null; name: string }) {
    return this.supabaseSvc.saveContribution(giftId, {
      profileId: person.id,
      name: person.name,
      amount: null,
      reimbursed: false,
    });
  }

  async addPerson(gift: Gift, person: PotPerson) {
    if (!gift.id) return;
    await this.savePot(() => this.addToPot(gift.id!, person), `${person.label} participe 👥`);
  }

  // Un prénom tapé : le membre du groupe de ce nom (son compte est relié), sinon quelqu'un sans compte.
  // Plusieurs membres de ce nom : on ne devine pas, il faut choisir avec les boutons.
  async addName(gift: Gift) {
    const name = this.potNameDraft.trim();
    if (!gift.id || !name) return;
    const matches = this.potPeople().filter((p) => p.name.toLowerCase() === name.toLowerCase());
    if (matches.length > 1) {
      this.toastSvc.show(`Il y a plusieurs ${matches[0].name} : choisis avec les boutons`, 'error');
      return;
    }
    const person = matches[0];
    const saved = await this.savePot(
      () => this.addToPot(gift.id!, person ?? { id: null, name }),
      `${person?.label ?? name} participe 👥`,
    );
    if (saved) this.potNameDraft = '';
  }

  // Tout le groupe d'un coup, soi compris (jamais le titulaire de la liste) ; on retire ensuite qui ne participe pas.
  // Un refus (déjà ajouté entre-temps...) n'arrête pas les autres : on dit qui n'a pas pu l'être.
  async addWholeGroup(gift: Gift) {
    if (!gift.id) return;
    const giftId = gift.id;
    const missing = this.missingPeople(gift);
    const meToo = !this.myContribution(giftId);
    await this.savePot(async () => {
      const failed: string[] = [];
      if (meToo) await this.supabaseSvc.contributeToGift(giftId, null).catch(() => failed.push('toi'));
      for (const person of missing) {
        await this.addToPot(giftId, person).catch(() => failed.push(person.label));
      }
      if (failed.length) throw new Error(`Pas pu ajouter : ${failed.join(', ')}`);
    }, 'Tout le groupe participe 👥');
  }
  // Montant modifié sur la ligne d'un participant (vide : sans montant)
  async setContributionAmount(gift: Gift, c: GiftContribution, input: HTMLInputElement) {
    const raw = input.value.trim();
    const amount = raw === '' ? null : Number(raw);
    if (amount !== null && (!Number.isFinite(amount) || amount <= 0)) {
      this.toastSvc.show('Montant invalide', 'error');
      input.value = c.amount === null || c.amount === undefined ? '' : String(c.amount);
      return;
    }
    if (amount === (c.amount ?? null) || !gift.id) return;
    await this.savePot(
      () =>
        c.is_mine
          ? this.supabaseSvc.contributeToGift(gift.id!, amount)
          : this.supabaseSvc.saveContribution(gift.id!, { id: c.id, amount, reimbursed: !!c.is_reimbursed }),
      'Montant enregistré',
    );
  }

  async removeContribution(c: GiftContribution) {
    await this.savePot(
      () => this.supabaseSvc.removeContribution(c.id),
      `${c.contributor_name} ne participe plus`,
    );
  }

  // Enregistre puis recharge la cagnotte ; en cas de refus, affiche la raison donnée par la base
  private async savePot(save: () => Promise<void>, message: string): Promise<boolean> {
    this.isSavingPot.set(true);
    try {
      await save();
      this.toastSvc.show(message);
      return true;
    } catch (err: any) {
      console.error(err);
      this.toastSvc.show(err?.message ?? "Erreur lors de l'enregistrement", 'error');
      return false;
    } finally {
      // Même après un refus : quelqu'un d'autre a pu changer la cagnotte entre-temps
      await this.reloadPot().catch((err) => console.error(err));
      this.isSavingPot.set(false);
    }
  }

  private async reloadPot() {
    const [contributions, advances] = await Promise.all([
      this.supabaseSvc.getContributions(this.memberId),
      this.supabaseSvc.getAdvances(this.memberId),
      this.loadPotSplits(),
    ]);
    this.contributions.set(contributions);
    this.advances.set(advances);
  }

  async contribute(gift: Gift) {
    if (!gift.id) return;
    const raw = this.contributionAmountDraft;
    const amount =
      raw === null || raw === undefined || (raw as unknown) === '' ? null : Number(raw);
    if (amount !== null && (!Number.isFinite(amount) || amount <= 0)) {
      this.toastSvc.show('Montant invalide', 'error');
      return;
    }
    const isUpdate = !!this.myContribution(gift.id);
    try {
      await this.supabaseSvc.contributeToGift(gift.id, amount);
      this.contributions.set(await this.supabaseSvc.getContributions(this.memberId));
      this.contributionAmountDraft = null;
      this.toastSvc.show(isUpdate ? 'Participation modifiée' : 'Participation enregistrée 👥');
    } catch (err: any) {
      console.error(err);
      this.toastSvc.show(err?.message ?? "Impossible d'enregistrer la participation", 'error');
    }
  }

  async withdrawContribution(gift: Gift) {
    if (!gift.id) return;
    try {
      await this.supabaseSvc.withdrawContribution(gift.id);
      // Relu plutôt que retiré localement : à parts égales, la part des autres change
      this.contributions.set(await this.supabaseSvc.getContributions(this.memberId));
      this.toastSvc.show('Participation retirée');
    } catch (err) {
      console.error(err);
      this.toastSvc.show('Impossible de retirer la participation', 'error');
    }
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

  // Aperçu automatique du lien : titre et photo
  isSearching = signal(false);
  previewFilled = signal(false); // ✨ : l'aperçu a rempli au moins un champ
  private lastPreviewedUrl = '';

  // Au collage, la valeur du champ n'est pas encore à jour : on attend le tour suivant
  onUrlPasted() {
    setTimeout(() => this.onUrlPaste());
  }

  async onUrlPaste() {
    let url = this.newGift.url?.trim() ?? '';
    // « www.boutique.fr/produit » collé sans https://
    if (url && !/^https?:\/\//i.test(url) && /^[\w-]+(\.[\w-]+)+/.test(url)) {
      url = `https://${url}`;
      this.newGift.url = url;
    }
    // Pas de nouvel appel pour le même lien (collage puis sortie du champ)
    if (!this.isValidUrl(url) || url === this.lastPreviewedUrl) return;
    this.lastPreviewedUrl = url;
    this.newGift.site_icon = null; // Nouveau lien : le logo de l'ancien site ne vaut plus

    this.isSearching.set(true);
    this.previewFilled.set(false);

    try {
      // Relais Netlify : la clé LinkPreview reste côté serveur, réservé aux comptes connectés
      const token = this.auth.session()?.access_token;
      const response = await fetch(
        `/.netlify/functions/link-preview?q=${encodeURIComponent(url)}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        },
      );
      // Le lien a changé pendant la recherche : on ignore cette réponse
      if (this.newGift.url?.trim() !== url) return;
      if (response.status === 429) {
        this.toastSvc.show('Trop d’aperçus de liens pour l’instant : remplis à la main, ou réessaie dans une heure');
        return;
      }
      if (!response.ok) return;

      const data: {
        title?: string | null;
        image?: string | null;
        price?: number | null;
        icon?: string | null;
      } = await response.json();
      let filled = false;
      this.newGift.site_icon = data.icon ?? null;
      const host = this.siteHost(url);
      if (data.icon && host) this.siteIcons.update((icons) => ({ ...icons, [host]: data.icon! }));

      // On ne remplace jamais ce que la personne a saisi elle-même :
      // photo envoyée à la main, titre déjà renseigné
      if (data.image && (!this.newGift.image_url || this.newGift.image_from_link_preview)) {
        this.newGift.image_url = data.image;
        this.newGift.image_from_link_preview = true;
        filled = true;
      }
      if (data.title && !this.newGift.title?.trim()) {
        this.newGift.title = data.title;
        filled = true;
      }
      // Prix trouvé sur la page : seulement si le champ est vide
      if (data.price && (this.newGift.price == null || String(this.newGift.price) === '')) {
        this.newGift.price = data.price;
        filled = true;
      }
      this.previewFilled.set(filled);
    } catch (err) {
      console.error(err); // Pas d'aperçu : la personne remplit à la main
    } finally {
      this.isSearching.set(false);
    }
  }

  // Logo du site marchand : celui de l'idée, sinon celui gardé en base pour le site,
  // sinon l'icône habituelle du site (cachée si elle n'existe pas)
  siteIcon(gift: Gift): string | null {
    if (gift.site_icon) return gift.site_icon;
    const host = this.siteHost(gift.url);
    if (!host) return null;
    return this.siteIcons()[host] ?? `${new URL(gift.url!).origin}/favicon.ico`;
  }

  siteName(gift: Gift): string {
    return this.siteHost(gift.url) ?? '';
  }

  // « www.Boutique.fr » → « boutique.fr » (comme la table site_icons)
  private siteHost(url: string | undefined | null): string | null {
    try {
      const parsed = new URL(url ?? '');
      return /^https?:$/.test(parsed.protocol) ? parsed.hostname.replace(/^www\./, '') : null;
    } catch {
      return null;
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

  async onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    input.value = ''; // Permet de reprendre le même fichier pour une autre idée
    const gift = this.newGift; // La fenêtre peut servir à une autre idée avant la fin de l'envoi

    try {
      this.isUploading.set(true);

      // 1. Upload vers le bucket
      const publicUrl = await this.supabaseSvc.uploadGiftImage(file);

      // 2. Mise à jour de l'URL
      gift.image_url = publicUrl;

      // 3. CRUCIAL : On indique que l'image est maintenant MANUELLE
      // Cela "écrase" l'état précédent du LinkPreview
      gift.image_from_link_preview = false;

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
