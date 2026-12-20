import { Injectable } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';
import { Gift, GiftEvent, ReceivedGift } from '../models/gift/gift';
import { GiftComment } from '../models/gift-comment/gift-comment';
import { Member, MemberSizes } from '../models/member/member';
import { Group, GroupRole, ProfileGroup } from '../models/group/group';

export type EditableGiftFields = Partial<
  Pick<
    Gift,
    'title' | 'comment' | 'url' | 'price' | 'image_url' | 'is_important' | 'image_from_link_preview'
  >
>;

export interface GiftStatus {
  gift_id: string;
  is_purchased: boolean;
  reserved_by: string | null;
}

@Injectable({
  providedIn: 'root',
})
export class Supabase {
  private supabase: SupabaseClient;

  // Colonnes lisibles de la table gifts : les infos acheté / réservé
  // ne sont accessibles que via getGiftStatuses (voir supabase/auth-setup.sql)
  private readonly giftColumns =
    'id, created_at, member_id, title, comment, url, price, image_url, is_important, image_from_link_preview, deleted_at';

  constructor() {
    this.supabase = createClient(environment.supabaseUrl, environment.supabaseKey, {
      auth: { flowType: 'pkce' },
    });
  }

  // Client brut, utilisé par le service d'authentification
  get client(): SupabaseClient {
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

  async getUnclaimedProfiles(): Promise<Member[]> {
    const { data, error } = await this.supabase
      .from('profiles')
      .select('*')
      .is('user_id', null)
      .is('deleted_at', null)
      .order('name');
    if (error) throw error;
    return data || [];
  }

  async claimProfile(profileId: string) {
    const { error } = await this.supabase.rpc('claim_profile', { p_profile_id: profileId });
    if (error) throw error;
  }

  // Réservé aux admins (vérifié côté base)
  async unlinkProfile(profileId: string) {
    const { error } = await this.supabase
      .from('profiles')
      .update({ user_id: null })
      .eq('id', profileId);
    return error;
  }

  // Renvoie une liste vide pour un visiteur ou pour sa propre liste (géré côté base)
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
  async getGiftEvents(limit = 200): Promise<GiftEvent[]> {
    const { data, error } = await this.supabase.rpc('get_gift_events', { p_limit: limit });
    if (error) throw error;
    return data || [];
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
    const { error } = await this.supabase
      .from('profiles')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);
    return error;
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
    const { error } = await this.supabase
      .from('profiles')
      .update({ deleted_at: null })
      .eq('id', id);
    return error;
  }

  async permanentlyDeleteProfile(id: string) {
    const { error } = await this.supabase.from('profiles').delete().eq('id', id);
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
    return { data, error };
  }

  private generateFileName(file: File): string {
    const fileExt = file.name.split('.').pop();
    return `${Math.random()}-${Date.now()}.${fileExt}`;
  }

  async uploadAvatar(file: File) {
    const filePath = `public/${this.generateFileName(file)}`;

    const { error } = await this.supabase.storage.from('avatars').upload(filePath, file);

    if (error) throw error;

    // Récupère l'URL publique
    const { data } = this.supabase.storage.from('avatars').getPublicUrl(filePath);

    return data.publicUrl;
  }

  async getProfileById(id: string) {
    const { data, error } = await this.supabase.from('profiles').select('*').eq('id', id).single();
    if (error) throw error;
    return data;
  }

  // --- Cadeaux ---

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

  async addGift(gift: EditableGiftFields & { member_id: string }): Promise<void> {
    const { error } = await this.supabase.from('gifts').insert([gift]);

    if (error) throw error;
  }

  // Suppression douce : le cadeau part à la corbeille au lieu d'être supprimé
  async deleteGift(id: string) {
    const { error } = await this.supabase
      .from('gifts')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);
    return error;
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
    const { error } = await this.supabase.from('gifts').update({ deleted_at: null }).eq('id', id);
    return error;
  }

  async permanentlyDeleteGift(id: string) {
    const { error } = await this.supabase.from('gifts').delete().eq('id', id);
    return error;
  }

  // Pas de .select() après les updates : les colonnes acheté / réservé ne sont pas lisibles
  async updateGift(id: string, updates: EditableGiftFields) {
    const { error } = await this.supabase.from('gifts').update(updates).eq('id', id);
    if (error) throw error;
  }

  async uploadGiftImage(file: File): Promise<string> {
    const fileName = this.generateFileName(file);

    const { error: uploadError } = await this.supabase.storage
      .from('human_image_url')
      .upload(fileName, file);

    if (uploadError) throw uploadError;

    const { data } = this.supabase.storage.from('human_image_url').getPublicUrl(fileName);

    return data.publicUrl;
  }

  async setGiftPurchased(id: string, isPurchased: boolean) {
    const { error } = await this.supabase
      .from('gifts')
      .update({ is_purchased: isPurchased })
      .eq('id', id);
    return { error };
  }

  async setGiftImportant(id: string, isImportant: boolean) {
    const { error } = await this.supabase
      .from('gifts')
      .update({ is_important: isImportant })
      .eq('id', id);
    return { error };
  }

  async reserveGift(id: string, reservedBy: string | null) {
    const { error } = await this.supabase
      .from('gifts')
      .update({ reserved_by: reservedBy })
      .eq('id', id);
    return { error };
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
