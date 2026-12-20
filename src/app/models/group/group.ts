// Groupe de profils (Famille, Amis...)
export interface Group {
  id: string;
  name: string;
  created_at?: string;
}

export type GroupRole = 'member' | 'admin';

// Appartenance d'un profil à un groupe
export interface ProfileGroup {
  profile_id: string;
  group_id: string;
  role: GroupRole;
}
