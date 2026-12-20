export type SizeCategory = 'haut' | 'bas' | 'chaussures' | 'chaussettes';
// Plusieurs tailles possibles par catégorie (ex : haut M ou L)
export type MemberSizes = Partial<Record<SizeCategory, string[]>>;

export interface Member {
  id: string;
  name: string;
  mail?: string; // Retiré du formulaire pour le moment (pas encore de notifications par mail)
  avatar_url: string;
  color?: string;
  sizes?: MemberSizes | null;
  notes?: string | null; // Précisions libres (allergies, couleurs préférées...)
  birthday?: string | null; // Anniversaire '2000-MM-JJ' : seuls jour et mois comptent (année fictive)
  deleted_at?: string | null;
  user_id?: string | null; // Compte associé à ce profil (null = profil libre)
}
