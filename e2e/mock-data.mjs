// Données fictives des tests navigateur : aucune personne réelle.

// Jeton au format JWT, sans valeur : seul le faux serveur le reconnaît
const jwt = (sub) =>
  [{ alg: 'none' }, { sub, exp: 4102444800, role: 'authenticated' }]
    .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url'))
    .join('.') + '.test';

export const users = {
  admin: { id: 'u-camille', email: 'camille@example.test', admin: true, token: jwt('u-camille') },
  member: { id: 'u-lucie', email: 'lucie@example.test', admin: false, token: jwt('u-lucie') },
  // Compte tout juste créé, sans profil : il doit en choisir un
  newcomer: { id: 'u-nouveau', email: 'nouveau@example.test', admin: false, token: jwt('u-nouveau') },
};

export const authUser = (user) => ({
  id: user.id,
  aud: 'authenticated',
  role: 'authenticated',
  email: user.email,
  app_metadata: { provider: 'email' },
  user_metadata: {},
  created_at: '2026-01-01T00:00:00Z',
  identities: [
    {
      id: user.id,
      identity_id: `i-${user.id}`,
      user_id: user.id,
      provider: 'email',
      identity_data: { email: user.email },
    },
  ],
});

// Session telle que supabase-js la range dans localStorage
export const session = (user) => ({
  access_token: user.token,
  refresh_token: 'test',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: 4102444800,
  user: authUser(user),
});
export const SESSION_KEY = 'sb-localhost-auth-token';

const profile = (id, name, extra = {}) => ({
  id,
  name,
  avatar_url: null,
  user_id: null,
  deleted_at: null,
  birthday: null,
  notes: null,
  sizes: null,
  ...extra,
});
export const profiles = [
  profile('p-camille', 'Camille', { user_id: 'u-camille' }),
  profile('p-lucie', 'Lucie', { user_id: 'u-lucie', avatar_url: '/mock-images/avatar.svg' }),
  profile('p-hugo', 'Hugo', {
    user_id: 'u-hugo',
    sizes: { haut: ['M', 'L'], chaussures: ['43'] },
    notes: 'Pas de laine, merci !',
  }),
  profile('p-anne', 'Anne-Charlotte de la Rivière'), // Nom long : la carte ne doit pas déborder
];

export const groups = [
  { id: 'g-amis', name: 'Amis' },
  { id: 'g-famille', name: 'Famille' },
];
export const memberships = [
  { profile_id: 'p-camille', group_id: 'g-famille', role: 'admin' },
  { profile_id: 'p-lucie', group_id: 'g-famille', role: 'member' },
  { profile_id: 'p-hugo', group_id: 'g-famille', role: 'member' },
  { profile_id: 'p-camille', group_id: 'g-amis', role: 'member' },
  { profile_id: 'p-anne', group_id: 'g-amis', role: 'member' },
];

const gift = (id, member_id, title, extra = {}) => ({
  id,
  member_id,
  title,
  created_at: '2026-11-20T10:00:00Z',
  comment: null,
  url: null,
  price: null,
  image_url: null,
  is_important: false,
  image_from_link_preview: false,
  deleted_at: null,
  quantity: 1,
  position: null,
  proposed_by: null,
  ...extra,
});
export const gifts = [
  gift('c-velo', 'p-hugo', 'Casque de vélo', {
    price: 60,
    is_important: true,
    image_url: '/mock-images/casque.svg',
    url: 'https://example.test/casque',
    site_icon: '/mock-images/logo.svg', // Logo de la boutique, servi par le faux serveur
    comment: 'Taille M, plutôt bleu',
  }),
  gift('c-livre', 'p-hugo', 'Un très long titre de livre pour vérifier que la carte garde sa forme quoi qu’il arrive', {
    price: 18.5,
    quantity: 2,
    comment: 'Un commentaire assez long lui aussi, qui doit être coupé proprement au bout de deux lignes.',
  }),
  gift('c-puzzle', 'p-hugo', 'Puzzle 1000 pièces', { proposed_by: 'Lucie' }),
  // Ajoutée avant les logos : celui de la boutique vient de la table site_icons
  gift('c-tasse', 'p-hugo', 'Tasse', { price: 12, image_url: '/mock-images/tasse.svg', url: 'https://www.boutique.test/tasse' }),
  gift('c-vieux1', 'p-hugo', 'Vieille idée', { deleted_at: '2026-12-01T10:00:00Z' }),
  gift('c-vieux2', 'p-hugo', 'Doublon', { deleted_at: '2026-12-02T10:00:00Z' }),
  gift('c-plaid', 'p-lucie', 'Plaid', { price: 35 }),
  gift('c-vieux3', 'p-lucie', 'Idée abandonnée', { deleted_at: '2026-12-01T10:00:00Z' }),
  gift('c-secret', 'p-lucie', 'Surprise proposée par Hugo', { proposed_by: 'Hugo' }),
];
export const purchased = ['c-tasse', 'c-plaid'];
// Achats par lots : la tasse en entier, et 1 livre sur 2 (pas encore tous pris)
export const lots = [
  { id: 'l-tasse', gift_id: 'c-tasse', buyer_name: 'Lucie', units: 1, reveal_on: '2026-12-25', reveal_chosen: false, user_id: 'u-lucie' },
  { id: 'l-plaid', gift_id: 'c-plaid', buyer_name: 'Hugo', units: 1, reveal_on: '2026-12-25', reveal_chosen: false, user_id: 'u-hugo' },
  { id: 'l-livre', gift_id: 'c-livre', buyer_name: 'Camille', units: 1, reveal_on: '2026-12-30', reveal_chosen: true, user_id: 'u-camille' },
];
// Logos gardés en base, un par site (table site_icons)
export const siteIcons = [{ host: 'boutique.test', icon: '/mock-images/logo-boutique.svg' }];
export const contributions = [
  { id: 'k-velo-camille', gift_id: 'c-velo', contributor_name: 'Camille', amount: 20, created_at: '2026-12-01T10:00:00Z', user_id: 'u-camille' },
  { id: 'k-livre-camille', gift_id: 'c-livre', contributor_name: 'Camille', amount: 25, created_at: '2026-12-01T10:00:00Z', user_id: 'u-camille' },
  { id: 'k-livre-lucie', gift_id: 'c-livre', contributor_name: 'Lucie', amount: 12, created_at: '2026-12-02T10:00:00Z', user_id: 'u-lucie' },
];
// user_id : comme la base, qui rapproche les personnes par compte (deux homonymes restent deux)
export const advances = [{ gift_id: 'c-livre', advancer_name: 'Lucie', user_id: 'u-lucie' }];

const purchase = (gift_id, title, member_name, extra = {}) => ({
  gift_id,
  title,
  member_id: 'p-hugo',
  member_name,
  total_price: null,
  is_purchased: true,
  purchased_at: '2026-12-05T10:00:00Z',
  is_buyer: false,
  is_contributor: false,
  my_amount: null,
  my_reimbursed: false,
  others_amount: 0,
  others_due: 0,
  is_advancer: false,
  advancer_name: null,
  reveal_on: '2026-12-25', // Date habituelle : Noël
  reveal_chosen: false,
  ...extra,
});
export const purchases = [
  purchase('c-livre', 'Un très long titre de livre pour vérifier que la ligne garde sa forme quoi qu’il arrive', 'Hugo', {
    is_purchased: false,
    purchased_at: null,
    reveal_on: null,
    total_price: 37,
    is_contributor: true,
    my_amount: 12,
    others_amount: 25,
    others_due: 25,
    is_advancer: true,
    advancer_name: 'Lucie',
  }),
  purchase('c-tasse', 'Tasse', 'Hugo', { total_price: 12, is_buyer: true, purchase_id: 'l-tasse', my_units: 1, quantity: 1 }),
  purchase('c-jeu', 'Jeu de société', 'Camille', {
    member_id: 'p-camille',
    total_price: 45,
    is_contributor: true,
    my_amount: 15,
    others_amount: 30,
    advancer_name: 'Hugo',
  }),
  purchase('c-ancien', 'Écharpe', 'Camille', {
    member_id: 'p-camille',
    is_buyer: true,
    purchased_at: '2025-12-05T10:00:00Z',
    reveal_on: '2025-12-25', // Déjà révélé
  }),
];
export const comments = [
  {
    id: 'm1',
    gift_id: 'c-velo',
    author: 'Camille',
    content: 'Je l’ai vu en promo !',
    created_at: '2026-12-02T10:00:00Z',
    user_id: 'u-camille',
  },
];
export const claims = [
  {
    id: 'd1',
    created_at: '2026-12-20T10:00:00Z',
    profile_id: 'p-anne',
    profile_name: 'Anne-Charlotte de la Rivière',
    email: 'anne@example.test',
  },
];

// 120 événements, du plus récent au plus ancien
export const events = Array.from({ length: 120 }, (_, i) => {
  const id = 120 - i;
  const hugo = id % 2 === 0;
  return {
    id,
    created_at: new Date(Date.UTC(2026, 11, 20, 12) - i * 3600_000).toISOString(),
    gift_id: `x${id}`,
    gift_title: `Cadeau ${id}`,
    member_id: hugo ? 'p-hugo' : 'p-lucie',
    member_name: hugo ? 'Hugo' : 'Lucie',
    actor_name: id % 3 ? 'Lucie' : 'Hugo',
    actor_profile_id: id % 3 ? 'p-lucie' : 'p-hugo',
    actor_avatar_url: id % 3 ? '/mock-images/avatar.svg' : null,
    action: ['purchased', 'created', 'contribution_added', 'deleted'][id % 4],
    details: id % 4 === 2 ? { amount: 15 } : null,
  };
});
// Les deux plus récents : un mail envoyé, un mail refusé
Object.assign(events[0], {
  actor_name: 'système',
  actor_profile_id: null,
  actor_avatar_url: null,
  action: 'mail_sent',
  gift_title: null,
  member_id: null,
  member_name: null,
  details: { kind: 'digest', recipients: 'Camille, Lucie', profile_name: null },
});
Object.assign(events[1], {
  actor_name: 'système',
  actor_profile_id: null,
  actor_avatar_url: null,
  action: 'mail_failed',
  gift_title: null,
  details: { kind: 'claim_approved', recipients: 'Lucie', profile_name: 'Lucie', error: 'Resend 429 : quota' },
});

export const image = (path) => {
  if (path.includes('logo')) {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="30" fill="#d9822b"/></svg>';
  }
  const color = path.includes('avatar') ? '#8a7ca8' : '#5b7c82';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="${color}"/><circle cx="200" cy="200" r="110" fill="#fff"/></svg>`;
};
