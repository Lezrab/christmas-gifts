export interface Gift {
  id?: string; // Optionnel car généré par Supabase à l'insertion
  created_at: string; // Date de création gérée par la DB
  member_id: string; // Clé étrangère vers le profil du membre
  title: string; // Nom du cadeau
  comment?: string; // Détails (taille, couleur, etc.)
  url?: string; // Lien vers un site marchand (Amazon, etc.)
  price?: number; // Montant estimé,
  image_url: string;
  is_important: boolean;
  image_from_link_preview: boolean;
  site_icon?: string | null; // Logo du site marchand, trouvé avec l'aperçu du lien
  quantity?: number; // Nombre d'exemplaires souhaités (1 par défaut)
  position?: number | null; // Ordre de préférence choisi par le titulaire (null = non classé)
  proposed_by?: string | null; // Prénom de qui a proposé l'idée (invisible pour le titulaire)
  is_purchased?: boolean; // Marqué comme acheté
  deleted_at?: string | null; // Suppression douce (corbeille)
}

// Cadeau de sa propre liste révélé après l'occasion (Noël / anniversaire)
export interface ReceivedGift {
  gift_id: string;
  purchased_at: string;
  revealed_on: string;
  offered_by: string | null; // Acheteur + participants
  title: string;
  comment: string | null;
  url: string | null;
  price: number | null;
  image_url: string | null;
  quantity: number | null;
  proposed_by: string | null;
  created_at: string;
}

// Participation à un cadeau (cagnotte), invisible pour le titulaire de la liste
export interface GiftContribution {
  id: string;
  gift_id: string;
  contributor_name: string;
  amount: number | null;
  created_at: string;
  is_mine: boolean;
  user_id?: string | null; // Vide : quelqu'un sans compte, ajouté par un autre
  is_reimbursed?: boolean | null;
}

// Participation ajoutée ou modifiée pour quelqu'un d'autre
export interface ContributionInput {
  id?: string; // Absent : nouvelle participation
  profileId?: string | null; // Un membre (son compte est relié), sinon name
  name?: string;
  amount: number | null;
  reimbursed: boolean;
}

// Personne qui avance l'argent d'un cadeau à plusieurs
export interface GiftAdvance {
  gift_id: string;
  advancer_name: string;
  is_mine: boolean;
  user_id?: string | null; // Compte de qui avance l'argent
}

export type GiftEventAction =
  | 'created'
  | 'edited'
  | 'purchased'
  | 'unpurchased'
  | 'units_purchased' // Quelques exemplaires d'une idée en plusieurs exemplaires
  | 'units_returned'
  | 'reserved' // anciennes réservations (fonction retirée, gardée pour l'historique)
  | 'unreserved'
  | 'contribution_added'
  | 'contribution_removed'
  | 'deleted'
  | 'restored'
  | 'permanently_deleted'
  // Profils
  | 'profile_created'
  | 'profile_renamed'
  | 'profile_deleted'
  | 'profile_restored'
  | 'profile_permanently_deleted'
  | 'account_linked'
  | 'account_unlinked'
  | 'claim_requested'
  | 'claim_approved'
  | 'claim_rejected'
  // Mails
  | 'mail_sent'
  | 'mail_failed'
  // Groupes
  | 'group_joined'
  | 'group_left'
  | 'group_role_changed'
  | 'group_created'
  | 'group_renamed'
  | 'group_deleted';

// Ligne de l'historique des actions (admin)
export interface GiftEvent {
  id: number;
  created_at: string;
  gift_id: string | null;
  gift_title: string | null;
  member_id: string | null;
  member_name: string | null;
  actor_name: string | null;
  action: GiftEventAction;
  details: Record<string, unknown> | null;
  actor_profile_id?: string | null; // Profil de l'auteur (null : compte sans profil, ou « système »)
  actor_avatar_url?: string | null;
}
