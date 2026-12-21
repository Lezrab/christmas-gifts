// Demande d'association d'un compte à un profil, en attente de validation par un admin
export interface ProfileClaim {
  id: string;
  created_at: string;
  profile_id: string;
  profile_name: string | null;
  email?: string | null; // Visible seulement par les admins
}
