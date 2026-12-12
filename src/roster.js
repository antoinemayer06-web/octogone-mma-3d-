// ---------------------------------------------------------------------------
// Les combattants : catégories de poids, niveaux, styles, statistiques et frappes.
// Statistiques (1 = moyenne) :
//   power   : dégâts infligés         speed  : vitesse des frappes
//   defense : efficacité de la garde  chin   : résistance aux coups à la tête
//   cardio  : récupération / coût de l'énergie
// Trois catégories de poids, trois adversaires chacune (Espoir, Prétendant, Champion),
// puis le boss, « L'Empereur », débloqué dès qu'on a gagné une ceinture.
// ---------------------------------------------------------------------------

/**
 * Catégories de poids. scale = taille (tout le corps, allonge comprise), mass = inertie
 * (recul sous les coups, élan), moveK = vitesse de déplacement ; mods = ajustement des stats.
 */
export const CLASSES = {
  leger: {
    id: 'leger', label: 'Poids légers', short: 'Léger', kg: '70 kg', color: '#36c26b',
    scale: 0.965, mass: 0.85, moveK: 1.06,
    mods: { power: -0.06, speed: 0.06, defense: 0, chin: -0.04, cardio: 0.08 },
    desc: 'Rapides et endurants : beaucoup de déplacements, des coups moins lourds.',
  },
  moyen: {
    id: 'moyen', label: 'Poids moyens', short: 'Moyen', kg: '84 kg', color: '#2f8cf0',
    scale: 1, mass: 1, moveK: 1,
    mods: { power: 0, speed: 0, defense: 0, chin: 0, cardio: 0 },
    desc: 'L\'équilibre entre vitesse et puissance.',
  },
  lourd: {
    id: 'lourd', label: 'Poids lourds', short: 'Lourd', kg: '110 kg', color: '#e53935',
    scale: 1.045, mass: 1.3, moveK: 0.93,
    mods: { power: 0.1, speed: -0.06, defense: 0, chin: 0.08, cardio: -0.08 },
    desc: 'Chaque coup peut finir le combat, mais le souffle part vite.',
  },
};
export const CLASS_ORDER = ['leger', 'moyen', 'lourd'];

/** Rang dans la catégorie : niveau de l'IA et bourse (€) pour une victoire. */
export const TIERS = {
  1: { label: 'Espoir', ai: 'easy', purse: 1000, color: '#4caf50' },
  2: { label: 'Prétendant', ai: 'confirmed', purse: 2500, color: '#9c27b0' },
  3: { label: 'Champion', ai: 'legend', purse: 6000, color: '#e53935' },
  boss: { label: 'Empereur', ai: 'boss', purse: 15000, color: '#d4a017' },
};

export const ROSTER = [
  // ---------------------------------------------------------------- poids légers
  {
    id: 'hiro', name: 'Hiro Tanaka', nick: 'Le Sabre', country: 'Japon', cls: 'leger', tier: 1,
    style: 'Karaté', model: 'hiro.glb', gloves: '#f2f2f2', size: 0.97,
    stats: { power: 0.86, speed: 0.98, defense: 0.84, chin: 0.84, cardio: 0.92 },
    moves: ['jab', 'cross', 'lowkick', 'bodykick', 'highkick', 'uppercut'],
    special: 'superman', tattoos: [],
    desc: 'Karatéka de distance : il entre et sort très vite, frappe des jambes. Fragile s\'il est coincé.',
  },
  {
    id: 'malik', name: 'Malik Okoro', nick: 'Iron Hands', country: 'Nigeria', cls: 'leger', tier: 2,
    style: 'Boxeur', model: 'malik.glb', gloves: '#f5f5f5', size: 1.0,
    stats: { power: 0.98, speed: 1.08, defense: 0.94, chin: 0.96, cardio: 1.02 },
    moves: ['jab', 'cross', 'hook', 'uppercut', 'bodyhook', 'lowkick'],
    special: 'flurry', tattoos: ['etoile'],
    desc: 'Mains très rapides, travail au corps, esquives du buste. Peu de coups de pied.',
  },
  {
    id: 'kane', name: 'Kane Rivers', nick: 'Hurricane', country: 'États-Unis', cls: 'leger', tier: 3,
    style: 'Muay-thaï', model: 'kane.glb', gloves: '#1b1b1b', size: 1.0,
    stats: { power: 1.08, speed: 1.12, defense: 1.04, chin: 1.04, cardio: 1.14 },
    moves: ['jab', 'cross', 'elbow', 'knee', 'lowkick', 'bodykick'],
    special: 'flyingknee', tattoos: ['tribal', 'script'],
    desc: 'Champion des légers. Coudes, genoux et low kicks : redoutable à courte distance.',
  },
  // ---------------------------------------------------------------- poids moyens
  {
    id: 'yanis', name: 'Yanis Belkacem', nick: 'Le Lynx', country: 'France', cls: 'moyen', tier: 1,
    style: 'Boxe française', model: 'yanis.glb', gloves: '#1b2a4a', size: 0.99,
    stats: { power: 0.9, speed: 0.94, defense: 0.86, chin: 0.9, cardio: 0.9 },
    moves: ['jab', 'cross', 'hook', 'lowkick', 'bodykick', 'highkick'],
    special: 'spinkick', tattoos: ['mfc'],
    desc: 'Technicien des jambes, il garde la distance. Ses mains sont moins dangereuses.',
  },
  {
    id: 'bruno', name: 'Bruno Costa', nick: 'Le Jaguar', country: 'Brésil', cls: 'moyen', tier: 2,
    style: 'Muay-thaï', model: 'bruno.glb', gloves: '#118a3c', size: 0.99,
    stats: { power: 1.04, speed: 1.0, defense: 0.96, chin: 1.04, cardio: 1.0 },
    moves: ['jab', 'cross', 'hook', 'knee', 'lowkick', 'highkick'],
    special: 'flyingknee', tattoos: ['rose', 'barbele'],
    desc: 'Agressif et solide, il cherche le corps-à-corps pour placer genoux et crochets.',
  },
  {
    id: 'leo', name: 'Leo Marchetti', nick: 'Il Martello', country: 'Italie', cls: 'moyen', tier: 3,
    style: 'Striker complet', model: 'leo.glb', gloves: '#f2b705', size: 1.0,
    stats: { power: 1.14, speed: 1.08, defense: 1.08, chin: 1.1, cardio: 1.08 },
    moves: ['jab', 'cross', 'hook', 'uppercut', 'lowkick', 'highkick'],
    special: 'superman', tattoos: ['cotes'],
    desc: 'Champion des moyens. Boxe précise et coups de pied tranchants, aucun point faible.',
  },
  // ---------------------------------------------------------------- poids lourds
  {
    id: 'diego', name: 'Diego Varela', nick: 'El Toro', country: 'Argentine', cls: 'lourd', tier: 1,
    style: 'Bagarreur', model: 'diego.glb', gloves: '#222222', size: 0.98,
    stats: { power: 0.98, speed: 0.86, defense: 0.74, chin: 0.98, cardio: 0.78 },
    moves: ['jab', 'cross', 'hook', 'overhand', 'lowkick', 'highkick'],
    special: 'haymaker', tattoos: ['maori'],
    desc: 'Courageux mais brouillon : il frappe large et fort, et s\'essouffle vite.',
  },
  {
    id: 'ivan', name: 'Ivan Petrov', nick: 'L\'Ours', country: 'Russie', cls: 'lourd', tier: 2,
    style: 'Sambo / boxe', model: 'ivan.glb', gloves: '#c8102e', size: 1.01,
    stats: { power: 1.12, speed: 0.92, defense: 1.0, chin: 1.14, cardio: 0.94 },
    moves: ['jab', 'cross', 'hook', 'uppercut', 'overhand', 'lowkick'],
    special: 'haymaker', tattoos: ['etoile', 'barbele'],
    desc: 'Un mur. Il avance garde haute et frappe très lourd. Menton en béton.',
  },
  {
    id: 'sven', name: 'Sven Lund', nick: 'Le Viking', country: 'Suède', cls: 'lourd', tier: 3,
    style: 'Kickboxeur', model: 'sven.glb', gloves: '#1f4fd1', size: 1.02,
    stats: { power: 1.24, speed: 1.02, defense: 1.14, chin: 1.2, cardio: 1.06 },
    moves: ['jab', 'cross', 'hook', 'uppercut', 'bodykick', 'highkick'],
    special: 'spinkick', tattoos: ['ailes'],
    desc: 'Champion des lourds. Puissant, patient, ses coups de pied cassent les bras.',
  },
  // ---------------------------------------------------------------- le boss
  {
    id: 'dante', name: 'Dante Kross', nick: 'L\'Empereur', country: 'France', cls: 'lourd', tier: 'boss',
    style: 'MMA complet', model: 'dante.glb', gloves: '#d4a017', size: 1.03, massK: 0.97,
    // au-dessus d'un joueur entraîné au maximum dans presque tout (presque imbattable)
    stats: { power: 1.42, speed: 1.3, defense: 1.36, chin: 1.42, cardio: 1.36 },
    moves: ['jab', 'cross', 'hook', 'uppercut', 'knee', 'highkick'],
    special: 'superman', tattoos: ['maori', 'maoriL', 'ailes', 'cotes'],
    shorts: 'imperial',
    desc: 'Invaincu, hors catégorie. Garde hermétique, contres immédiats, frappe de poids lourd à la vitesse d\'un léger.',
  },
];

export const ROSTER_BY_ID = Object.fromEntries(ROSTER.map((f) => [f.id, f]));
export const BOSS = ROSTER_BY_ID.dante;

/** Les 3 adversaires d'une catégorie, du rang 1 au champion. */
export const ladder = (cls) => ROSTER.filter((f) => f.cls === cls && f.tier !== 'boss').sort((a, b) => a.tier - b.tier);

export const tierOf = (f) => TIERS[f.tier] || TIERS[1];

export function rankLabel(f) {
  if (typeof f === 'string') f = ROSTER_BY_ID[f];
  if (!f) return '';
  if (f.tier === 'boss') return 'Hors catégorie';
  return f.tier === 3 ? `Champion ${CLASSES[f.cls].short.toLowerCase()}` : `${TIERS[f.tier].label} ${CLASSES[f.cls].short.toLowerCase()}`;
}

/** Valeur 0..100 pour l'affichage des barres de statistiques. */
export function statPercent(v) {
  return Math.round(Math.max(0, Math.min(1, (v - 0.65) / 0.7)) * 100);
}
