import { inject, Injectable, InjectionToken } from '@angular/core';
import { createSiteClient, SiteClient } from './supabase-client';
import { environment } from '../../environments/environment';
import {
  ContributionInput,
  Gift,
  GiftAdvance,
  GiftContribution,
  GiftEvent,
  ReceivedGift,
} from '../models/gift/gift';
import { Purchase } from '../models/purchase/purchase';
import { GiftComment } from '../models/gift-comment/gift-comment';
import { Member, MemberSizes } from '../models/member/member';
import { Group, GroupRole, ProfileGroup } from '../models/group/group';
import { ProfileClaim } from '../models/claim/claim';

export type EditableGiftFields = Partial<
  Pick<
    Gift,
    | 'title'
    | 'comment'
    | 'url'
    | 'price'
    | 'image_url'
    | 'is_important'
    | 'image_from_link_preview'
    | 'site_icon'
    | 'quantity'
  >
>;

// Lot d'exemplaires acheté par quelqu'un, offert (donc révélé à son destinataire) à sa date
export interface GiftPurchaseLot {
  id: string;
  gift_id: string;
  buyer_name: string;
  units: number;
  reveal_on: string; // Jour où le lot est offert
  reveal_chosen: boolean; // Sinon : prochain Noël ou anniversaire
  is_mine: boolean;
  can_change: boolean; // Son lot, ou participe / avance l'argent
  user_id?: string | null; // Compte de l'acheteur (deux homonymes restent deux personnes)
}

export interface GiftStatus {
  gift_id: string;
  is_purchased: boolean;
  reserved_by: string | null;
}

// Filtres de l'historique, appliqués par la base (vide = pas de filtre)
export interface GiftEventFilters {
  groupId?: string;
  member?: string; // Identifiant d'un GiftEventChoice
  actor?: string; // Idem
  action?: string;
}

// Une personne dans les filtres de l'historique : la même, quels que soient ses anciens noms
export interface GiftEventChoice {
  id: string;
  name: string;
  deleted?: boolean; // Liste dont le profil a été supprimé définitivement
}

// Client Supabase, remplaçable dans les tests
export const SUPABASE_CLIENT = new InjectionToken<SiteClient>('SupabaseClient', {
  providedIn: 'root',
  factory: () => createSiteClient(environment.supabaseUrl, environment.supabaseKey),
});

@Injectable({
  providedIn: 'root',
})
export class Supabase {
  private supabase = inject(SUPABASE_CLIENT);

  // Colonnes lisibles de la table gifts : l'info « acheté » n'est accessible que via getGiftStatuses,
  // et les idées proposées par d'autres sont filtrées par la base pour le titulaire de la liste
  // (voir supabase/migrations)
  private readonly giftColumns =
    'id, created_at, member_id, title, comment, url, price, image_url, is_important, image_from_link_preview, site_icon, deleted_at, quantity, position, proposed_by';

  // Sans le droit de modifier une ligne, la base répond « OK » sans rien changer :
  // les modifications demandent donc les lignes touchées, et aucune ligne est une erreur
  private changed(data: unknown[] | null, error: Error | null): Error | null {
    return error ?? (data?.length ? null : new Error('Modification refusée'));
  }

  // Client brut, utilisé par le service d'authentification
  get client(): SiteClient {
    return this.supabase;
  }

  // --- Comptes & profils associés ---

  async isAdmin(): Promise<boolean> {
    const { data, error } = await this.supabase.rpc('is_admin');
    if (error) throw error;
    return !!data;
  }

  async getProfileByUserId(userId: string): Promise<Member | null> {
    const { data, error } = await this.supabase
      .from('profiles')
      .select('*')
      .eq('user_id', userId)
      .is('deleted_at', null)
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  // Prénom et photo des profils libres : un compte pas encore validé ne lit pas la table profiles
  async getUnclaimedProfiles(): Promise<Member[]> {
    const { data, error } = await this.supabase.rpc('get_unclaimed_profiles');
    if (error) throw error;
    return data || [];
  }

  // Crée une demande, validée ensuite par un admin (voir decideClaim)
  async claimProfile(profileId: string) {
    const { error } = await this.supabase.rpc('claim_profile', { p_profile_id: profileId });
    if (error) throw error;
  }

  async getMyPendingClaim(): Promise<ProfileClaim | null> {
    const { data, error } = await this.supabase.rpc('get_my_pending_claim');
    if (error) throw error;
    return data?.[0] ?? null;
  }

  async cancelMyClaim() {
    const { error } = await this.supabase.rpc('cancel_my_claim');
    if (error) throw error;
  }

  // Demandes que l'on peut valider (super-admin, ou admin d'un groupe du profil)
  async getPendingClaims(): Promise<ProfileClaim[]> {
    const { data, error } = await this.supabase.rpc('get_pending_claims');
    if (error) throw error;
    return data || [];
  }

  async decideClaim(claimId: string, approve: boolean) {
    const { error } = await this.supabase.rpc('decide_profile_claim', {
      p_claim_id: claimId,
      p_approve: approve,
    });
    if (error) throw error;
  }

  // Réservé aux admins (vérifié côté base)
  async unlinkProfile(profileId: string) {
    const { data, error } = await this.supabase
      .from('profiles')
      .update({ user_id: null })
      .eq('id', profileId)
      .select('id');
    return this.changed(data, error);
  }

  // Renvoie une liste vide pour sa propre liste ou hors de ses groupes (géré côté base)
  async getGiftStatuses(memberId: string): Promise<GiftStatus[]> {
    const { data, error } = await this.supabase.rpc('get_gift_statuses', {
      p_member_id: memberId,
    });
    if (error) throw error;
    return data || [];
  }

  // Cadeaux de sa propre liste révélés après Noël / l'anniversaire (géré côté base)
  async getReceivedGifts(memberId: string): Promise<ReceivedGift[]> {
    const { data, error } = await this.supabase.rpc('get_received_gifts', {
      p_member_id: memberId,
    });
    if (error) throw error;
    return data || [];
  }

  // Historique des actions sur les cadeaux : réservé aux admins (vérifié côté base)
  // Du plus récent au plus ancien ; beforeId = dernier événement déjà affiché.
  async getGiftEventsPage(
    limit: number,
    filters: GiftEventFilters = {},
    beforeId: number | null = null,
  ): Promise<GiftEvent[]> {
    const { data, error } = await this.supabase.rpc('get_gift_events_page', {
      p_limit: limit,
      p_before_id: beforeId,
      p_group_id: filters.groupId || null,
      p_member: filters.member || null,
      p_actor: filters.actor || null,
      p_action: filters.action || null,
    });
    if (error) throw error;
    return data || [];
  }

  // Listes et auteurs présents dans tout l'historique (éventuellement d'un groupe)
  async getGiftEventFilters(groupId?: string): Promise<{
    members: GiftEventChoice[];
    actors: GiftEventChoice[];
  }> {
    const { data, error } = await this.supabase.rpc('get_gift_event_filters', {
      p_group_id: groupId || null,
    });
    if (error) throw error;
    return { members: data?.member_choices ?? [], actors: data?.actor_choices ?? [] };
  }

  // Efface de l'historique une liste dont le profil n'existe plus (super-admin, vérifié côté base)
  async deleteListHistory(memberId: string) {
    const { error } = await this.supabase.rpc('delete_list_history', { p_member_id: memberId });
    if (error) throw error;
  }

  // --- Groupes ---

  async getGroups(): Promise<Group[]> {
    const { data, error } = await this.supabase.from('groups').select('*').order('name');
    if (error) throw error;
    return data || [];
  }

  // Toutes les appartenances (ou celles d'un profil)
  async getMemberships(profileId?: string): Promise<ProfileGroup[]> {
    let query = this.supabase.from('profile_groups').select('profile_id, group_id, role');
    if (profileId) query = query.eq('profile_id', profileId);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  }

  // Super-admin uniquement (vérifié côté base)
  async createGroup(name: string) {
    const { error } = await this.supabase.from('groups').insert([{ name }]);
    if (error) throw error;
  }

  async renameGroup(id: string, name: string) {
    const { error } = await this.supabase.from('groups').update({ name }).eq('id', id);
    if (error) throw error;
  }

  async deleteGroup(id: string) {
    const { error } = await this.supabase.from('groups').delete().eq('id', id);
    if (error) throw error;
  }

  // Admin du groupe (rôle 'member') ou super-admin (tout rôle)
  async addProfileToGroup(profileId: string, groupId: string, role: GroupRole = 'member') {
    const { error } = await this.supabase
      .from('profile_groups')
      .insert([{ profile_id: profileId, group_id: groupId, role }]);
    if (error) throw error;
  }

  async removeProfileFromGroup(profileId: string, groupId: string) {
    const { error } = await this.supabase
      .from('profile_groups')
      .delete()
      .eq('profile_id', profileId)
      .eq('group_id', groupId);
    if (error) throw error;
  }

  // Super-admin uniquement
  async setGroupRole(profileId: string, groupId: string, role: GroupRole) {
    const { error } = await this.supabase
      .from('profile_groups')
      .update({ role })
      .eq('profile_id', profileId)
      .eq('group_id', groupId);
    if (error) throw error;
  }

  // Crée un profil directement dans un groupe (admin du groupe ou super-admin)
  async createProfileInGroup(
    name: string,
    groupId: string | null,
    avatarUrl?: string,
    birthday?: string | null,
  ): Promise<string> {
    const { data, error } = await this.supabase.rpc('create_profile_in_group', {
      p_name: name,
      p_avatar_url: avatarUrl || null,
      p_birthday: birthday || null,
      p_group_id: groupId,
    });
    if (error) throw error;
    return data as string;
  }

  // --- Profils ---

  async getProfiles() {
    const { data, error } = await this.supabase
      .from('profiles')
      .select('*')
      .is('deleted_at', null)
      .order('name');
    if (error) throw error;
    return data || [];
  }

  async addProfile(name: string, avatarUrl?: string, birthday?: string | null) {
    const { data, error } = await this.supabase
      .from('profiles')
      .insert([{ name, avatar_url: avatarUrl || null, birthday: birthday || null }])
      .select();
    if (error) throw error;
    return data;
  }

  // Suppression douce : le profil part à la corbeille au lieu d'être supprimé
  async deleteProfile(id: string) {
    const { data, error } = await this.supabase
      .from('profiles')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id)
      .select('id');
    return this.changed(data, error);
  }

  async getDeletedProfiles() {
    const { data, error } = await this.supabase
      .from('profiles')
      .select('*')
      .not('deleted_at', 'is', null)
      .order('deleted_at', { ascending: false });
    if (error) throw error;
    return data || [];
  }

  async restoreProfile(id: string) {
    const { data, error } = await this.supabase
      .from('profiles')
      .update({ deleted_at: null })
      .eq('id', id)
      .select('id');
    return this.changed(data, error);
  }

  async permanentlyDeleteProfile(id: string) {
    const { error } = await this.supabase.from('profiles').delete().eq('id', id);
    return error;
  }

  // Vide la corbeille : seulement les profils listés, et s'ils y sont encore
  async permanentlyDeleteProfiles(ids: string[]) {
    const { error } = await this.supabase
      .from('profiles')
      .delete()
      .in('id', ids)
      .not('deleted_at', 'is', null);
    return error;
  }

  async updateProfile(
    id: string,
    updates: {
      name?: string;
      mail?: string;
      avatar_url?: string;
      sizes?: MemberSizes | null;
      notes?: string | null;
      birthday?: string | null;
    },
  ) {
    const { data, error } = await this.supabase
      .from('profiles')
      .update(updates)
      .eq('id', id)
      .select();
    return { data, error: this.changed(data, error) };
  }

  private generateFileName(file: File): string {
    const fileExt = file.name.split('.').pop();
    return `${Math.random()}-${Date.now()}.${fileExt}`;
  }

  async uploadAvatar(file: File) {
    const filePath = `public/${this.generateFileName(file)}`;

    const bucket = (await this.supabase.storage()).from('avatars');
    const { error } = await bucket.upload(filePath, file);

    if (error) throw error;

    // Récupère l'URL publique
    const { data } = bucket.getPublicUrl(filePath);

    return data.publicUrl;
  }

  async getProfileById(id: string) {
    const { data, error } = await this.supabase.from('profiles').select('*').eq('id', id).single();
    if (error) throw error;
    return data;
  }

  // --- Cadeaux ---

  // Logos des sites marchands gardés en base (site → adresse du logo), pour les sites demandés
  async getSiteIcons(hosts: string[]): Promise<Record<string, string>> {
    if (!hosts.length) return {};
    const { data, error } = await this.supabase.from('site_icons').select('host, icon').in('host', hosts);
    if (error) {
      console.error(error); // Pas de logo gardé : les cartes essaient /favicon.ico
      return {};
    }
    return Object.fromEntries((data ?? []).map((row: { host: string; icon: string }) => [row.host, row.icon]));
  }

  async getGiftsByMember(memberId: string): Promise<Gift[]> {
    const { data, error } = await this.supabase
      .from('gifts')
      .select(this.giftColumns)
      .eq('member_id', memberId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data as unknown as Gift[]) || [];
  }

  // withId : renvoie l'identifiant de l'idée créée (seulement sur la liste d'un autre, que l'on peut relire)
  async addGift(gift: EditableGiftFields & { member_id: string }, withId = false): Promise<string | null> {
    if (!withId) {
      const { error } = await this.supabase.from('gifts').insert([gift]);
      if (error) throw error;
      return null;
    }
    const { data, error } = await this.supabase.from('gifts').insert([gift]).select('id');
    if (error) throw error;
    return (data as { id: string }[] | null)?.[0]?.id ?? null;
  }

  // Suppression douce : le cadeau part à la corbeille au lieu d'être supprimé
  async deleteGift(id: string) {
    const { data, error } = await this.supabase
      .from('gifts')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id)
      .select('id');
    return this.changed(data, error);
  }

  async getDeletedGiftsByMember(memberId: string): Promise<Gift[]> {
    const { data, error } = await this.supabase
      .from('gifts')
      .select(this.giftColumns)
      .eq('member_id', memberId)
      .not('deleted_at', 'is', null)
      .order('deleted_at', { ascending: false });
    if (error) throw error;
    return (data as unknown as Gift[]) || [];
  }

  async restoreGift(id: string) {
    const { data, error } = await this.supabase
      .from('gifts')
      .update({ deleted_at: null })
      .eq('id', id)
      .select('id');
    return this.changed(data, error);
  }

  permanentlyDeleteGift(id: string) {
    return this.permanentlyDeleteGifts([id]);
  }

  // Vide la corbeille : seulement les cadeaux listés, et s'ils y sont encore.
  // Une idée achetée ou avec une cagnotte n'est jamais effacée (les comptes en dépendent) :
  // kept = idées laissées dans la corbeille pour cette raison (jamais sur sa propre liste).
  async permanentlyDeleteGifts(ids: string[]): Promise<{ error: Error | null; kept: number }> {
    const { data, error } = await this.supabase.rpc('purge_trash', { p_gift_ids: ids });
    if (error) return { error, kept: 0 };
    const [{ removed, kept }] = data as { removed: number; kept: number }[];
    return { error: removed || kept ? null : new Error('Aucun cadeau supprimé'), kept };
  }

  // Seulement « id » après les updates : les colonnes acheté / réservé ne sont pas lisibles
  async updateGift(id: string, updates: EditableGiftFields) {
    const { data, error } = await this.supabase
      .from('gifts')
      .update(updates)
      .eq('id', id)
      .select('id');
    const refused = this.changed(data, error);
    if (refused) throw refused;
  }

  async uploadGiftImage(file: File): Promise<string> {
    const fileName = this.generateFileName(file);

    const bucket = (await this.supabase.storage()).from('human_image_url');
    const { error: uploadError } = await bucket.upload(fileName, file);

    if (uploadError) throw uploadError;

    const { data } = bucket.getPublicUrl(fileName);

    return data.publicUrl;
  }

  async setGiftPurchased(id: string, isPurchased: boolean) {
    const { data, error } = await this.supabase
      .from('gifts')
      .update({ is_purchased: isPurchased })
      .eq('id', id)
      .select('id');
    return { error: this.changed(data, error) };
  }

  async setGiftImportant(id: string, isImportant: boolean) {
    const { data, error } = await this.supabase
      .from('gifts')
      .update({ is_important: isImportant })
      .eq('id', id)
      .select('id');
    return { error: this.changed(data, error) };
  }

  // Ordre de préférence (titulaire de la liste ou admin, vérifié côté base)
  async reorderGifts(memberId: string, giftIds: string[]) {
    const { error } = await this.supabase.rpc('reorder_gifts', {
      p_member_id: memberId,
      p_gift_ids: giftIds,
    });
    if (error) throw error;
  }

  // --- Participations (cagnotte), jamais visibles par le titulaire de la liste ---

  async getContributions(memberId: string): Promise<GiftContribution[]> {
    const { data, error } = await this.supabase.rpc('get_contributions', {
      p_member_id: memberId,
    });
    if (error) throw error;
    return data || [];
  }

  // Montant facultatif ; rappeler la fonction modifie sa participation
  async contributeToGift(giftId: string, amount: number | null) {
    const { error } = await this.supabase.rpc('contribute_to_gift', {
      p_gift_id: giftId,
      p_amount: amount,
    });
    if (error) throw error;
  }

  async withdrawContribution(giftId: string) {
    const { error } = await this.supabase.rpc('withdraw_contribution', { p_gift_id: giftId });
    if (error) throw error;
  }

  // Idées dont la cagnotte est à parts égales (les autres : montant libre)
  async getPotSplits(memberId: string): Promise<string[]> {
    const { data, error } = await this.supabase.rpc('get_pot_splits', { p_member_id: memberId });
    if (error) throw error;
    return (data as string[] | null) ?? [];
  }

  async setPotSplit(giftId: string, equal: boolean) {
    const { error } = await this.supabase.rpc('set_pot_split', { p_gift_id: giftId, p_equal: equal });
    if (error) throw error;
  }

  // Qui avance l'argent, par cadeau
  async getAdvances(memberId: string): Promise<GiftAdvance[]> {
    const { data, error } = await this.supabase.rpc('get_advances', { p_member_id: memberId });
    if (error) throw error;
    return data || [];
  }

  async setAdvance(giftId: string, advance: boolean) {
    const { error } = await this.supabase.rpc('set_advance', {
      p_gift_id: giftId,
      p_advance: advance,
    });
    if (error) throw error;
  }

  // Tout le groupe, sauf le titulaire de la liste (vérifié côté base)
  async setReimbursed(contributionId: string, reimbursed: boolean) {
    const { error } = await this.supabase.rpc('set_reimbursed', {
      p_id: contributionId,
      p_reimbursed: reimbursed,
    });
    if (error) throw error;
  }

  // Ajoute ou modifie la participation de quelqu'un d'autre (membre, ou prénom sans compte)
  async saveContribution(giftId: string, input: ContributionInput) {
    const { error } = await this.supabase.rpc('save_contribution', {
      p_gift_id: giftId,
      p_id: input.id ?? null,
      p_profile_id: input.profileId ?? null,
      p_name: input.name ?? null,
      p_amount: input.amount,
      p_reimbursed: input.reimbursed,
    });
    if (error) throw error;
  }

  async removeContribution(contributionId: string) {
    const { error } = await this.supabase.rpc('remove_contribution', { p_id: contributionId });
    if (error) throw error;
  }

  // Cadeaux achetés, avancés ou à plusieurs du compte connecté, toutes listes confondues
  async getMyPurchases(): Promise<Purchase[]> {
    const { data, error } = await this.supabase.rpc('get_my_purchases');
    if (error) throw error;
    return data || [];
  }

  // Lots achetés des idées d'une liste (jamais pour son titulaire : liste vide)
  async getGiftPurchases(memberId: string): Promise<GiftPurchaseLot[]> {
    const { data, error } = await this.supabase.rpc('get_gift_purchases', { p_member_id: memberId });
    if (error) throw error;
    return data || [];
  }

  // Prend (delta > 0) ou rend (delta < 0) des exemplaires ; renvoie la taille de son lot
  async changeMyPurchase(giftId: string, delta: number): Promise<number> {
    const { data, error } = await this.supabase.rpc('change_my_purchase', {
      p_gift_id: giftId,
      p_delta: delta,
    });
    if (error) throw error;
    return data ?? 0;
  }

  // Jour où un lot est offert, donc révélé à son destinataire (null : prochain Noël ou
  // anniversaire). Réservé à son acheteur, et à qui participe ou avance l'argent (vérifié côté base).
  async setPurchaseRevealOn(purchaseId: string, date: string | null) {
    const { error } = await this.supabase.rpc('set_purchase_reveal_on', {
      p_id: purchaseId,
      p_reveal_on: date,
    });
    if (error) throw error;
  }

  // --- Thème du site, commun à tout le monde (null : rien de choisi) ---

  async getSiteTheme(): Promise<string | null> {
    const { data, error } = await this.supabase.from('site_settings').select('theme').maybeSingle();
    if (error) throw error;
    return data?.theme ?? null;
  }

  async setSiteTheme(theme: string) {
    const { error } = await this.supabase.rpc('set_site_theme', { p_theme: theme });
    if (error) throw error;
  }

  // --- Notifications par mail : abonnements du compte connecté (aucun par défaut) ---

  // Identifiants des profils dont on suit la liste
  async getMySubscriptions(): Promise<string[]> {
    const { data, error } = await this.supabase.from('list_subscriptions').select('member_id');
    if (error) throw error;
    return (data || []).map((s) => s.member_id);
  }

  // user_id est rempli automatiquement par la base (auth.uid())
  async setSubscriptions(memberIds: string[], subscribed: boolean) {
    const table = this.supabase.from('list_subscriptions');
    const { error } = subscribed
      ? await table.upsert(
          memberIds.map((id) => ({ member_id: id })),
          { onConflict: 'user_id,member_id', ignoreDuplicates: true },
        )
      : await table.delete().in('member_id', memberIds);
    if (error) throw error;
  }

  // --- Commentaires ---

  async getCommentsByGift(giftId: string): Promise<GiftComment[]> {
    const { data, error } = await this.supabase
      .from('gift_comments')
      .select('*')
      .eq('gift_id', giftId)
      .order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  }

  // user_id est rempli automatiquement par la base (auth.uid())
  async addComment(comment: GiftComment): Promise<GiftComment> {
    const { data, error } = await this.supabase
      .from('gift_comments')
      .insert([comment])
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async deleteComment(id: string) {
    const { error } = await this.supabase.from('gift_comments').delete().eq('id', id);
    return error;
  }
}
