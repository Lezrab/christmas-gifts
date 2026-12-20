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
  reserved_by?: string | null; // Nom de la personne qui a réservé le cadeau
  is_purchased?: boolean; // Marqué comme acheté
  deleted_at?: string | null; // Suppression douce (corbeille)
}

// Cadeau de sa propre liste révélé après l'occasion (Noël / anniversaire)
export interface ReceivedGift {
  gift_id: string;
  purchased_at: string;
  revealed_on: string;
  offered_by: string | null;
}

export type GiftEventAction =
  | 'created'
  | 'edited'
  | 'purchased'
  | 'unpurchased'
  | 'reserved'
  | 'unreserved'
  | 'deleted'
  | 'restored'
  | 'permanently_deleted';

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
}
