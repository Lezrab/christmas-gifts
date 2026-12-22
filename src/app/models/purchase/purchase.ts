// Cadeau que j'ai acheté, pour lequel j'avance l'argent, ou auquel je participe
export interface Purchase {
  gift_id: string;
  title: string;
  member_id: string;
  member_name: string;
  total_price: number | null; // Prix × quantité
  is_purchased: boolean;
  purchased_at: string | null;
  is_buyer: boolean;
  is_contributor: boolean;
  my_amount: number | null;
  my_reimbursed: boolean;
  others_amount: number; // Participations des autres
  others_due: number; // ... dont pas encore remboursées
  is_advancer: boolean;
  advancer_name: string | null;
  is_removed?: boolean; // Retiré de sa liste par son titulaire (l'argent reste engagé)
  reveal_on?: string | null; // Jour où son lot (ou le cadeau) est révélé à son destinataire
  reveal_chosen?: boolean; // Date de remise choisie (sinon : prochain Noël ou anniversaire)
  purchase_id?: string | null; // Lot dont on peut changer la date
  my_units?: number | null; // Exemplaires achetés par soi
  quantity?: number | null; // Exemplaires voulus
}

// Ce que le cadeau me coûte vraiment, une fois tout le monde remboursé (null = inconnu).
// La personne qui avance l'argent paie ce que les autres ne couvrent pas ; à défaut, c'est l'acheteur.
export function myCost(p: Purchase): number | null {
  const pays = p.is_advancer || (p.is_buyer && !p.advancer_name);
  if (pays && p.total_price !== null) return Math.max(p.total_price - p.others_amount, 0);
  return p.my_amount;
}

// Ma participation, encore à rembourser à la personne qui avance l'argent
export function iOwe(p: Purchase): number {
  return p.advancer_name && !p.is_advancer && !p.my_reimbursed ? (p.my_amount ?? 0) : 0;
}

// Ce que les autres doivent encore me rembourser
export function owedToMe(p: Purchase): number {
  return p.is_advancer ? p.others_due : 0;
}

const formatter = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });

// 45 → « 45 € », 18.5 → « 18,50 € »
export function euros(amount: number): string {
  return formatter.format(amount).replace(',00', '');
}
