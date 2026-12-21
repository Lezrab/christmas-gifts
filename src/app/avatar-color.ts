const COLORS = [
  '#c1666b',
  '#5b7c82',
  '#d9a441',
  '#8a7ca8',
  '#4c6b70',
  '#a34e53',
  '#7a8fa6',
  '#b8894a',
];

// Couleur d'un profil sans photo : toujours la même pour une même personne, sur toutes les pages
export function avatarColor(profileId: string): string {
  let hash = 0;
  for (let i = 0; i < profileId.length; i++) {
    hash = profileId.charCodeAt(i) + ((hash << 5) - hash);
  }
  return COLORS[Math.abs(hash) % COLORS.length];
}
