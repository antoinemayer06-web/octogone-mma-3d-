// ---------------------------------------------------------------------------
// Les combattants : niveau, style, statistiques et frappes propres à chacun.
// Statistiques (1 = moyenne) :
//   power   : dégâts infligés         speed  : vitesse des frappes
//   defense : efficacité de la garde  chin   : résistance aux coups à la tête
//   cardio  : récupération / coût de l'énergie
// L'adversaire choisi détermine aussi le niveau de l'IA.
// Le joueur incarne un combattant débutant (career.js) qu'il améliore au fil des combats.
// ---------------------------------------------------------------------------

export const LEVELS = {
  debutant: { label: 'Débutant', color: '#4caf50', ai: 'easy', rank: 1 },
  intermediaire: { label: 'Intermédiaire', color: '#2196f3', ai: 'normal', rank: 2 },
  confirme: { label: 'Confirmé', color: '#9c27b0', ai: 'confirmed', rank: 3 },
  pro: { label: 'Pro', color: '#ff9800', ai: 'hard', rank: 4 },
  legende: { label: 'Légende', color: '#e53935', ai: 'legend', rank: 5 },
};

// Les 5 adversaires, du niveau 1 au niveau 5 (il faut battre l'un pour affronter le suivant)
export const ROSTER = [
  {
    id: 'diego', name: 'Diego Varela', nick: 'El Toro', country: 'Argentine', level: 'debutant',
    style: 'Bagarreur', model: 'diego.glb', gloves: '#222222',
    stats: { power: 0.9, speed: 0.92, defense: 0.72, chin: 0.9, cardio: 0.82 },
    moves: ['jab', 'cross', 'hook', 'overhand', 'lowkick', 'highkick'],
    special: 'haymaker',
    desc: 'Courageux mais brouillon : il frappe large et laisse des ouvertures.',
  },
  {
    id: 'malik', name: 'Malik Okoro', nick: 'Iron Hands', country: 'Nigeria', level: 'intermediaire',
    style: 'Boxeur', model: 'malik.glb', gloves: '#f5f5f5',
    stats: { power: 0.96, speed: 1.04, defense: 0.88, chin: 0.96, cardio: 0.96 },
    moves: ['jab', 'cross', 'hook', 'uppercut', 'bodyhook', 'lowkick'],
    special: 'flurry',
    desc: 'Mains très rapides, travail au corps. Peu de coups de pied.',
  },
  {
    id: 'kane', name: 'Kane Rivers', nick: 'Hurricane', country: 'États-Unis', level: 'confirme',
    style: 'Muay-thaï', model: 'kane.glb', gloves: '#1b1b1b',
    stats: { power: 1.05, speed: 0.98, defense: 0.95, chin: 1.04, cardio: 1.0 },
    moves: ['jab', 'cross', 'elbow', 'knee', 'lowkick', 'bodykick'],
    special: 'flyingknee',
    desc: 'Coudes, genoux et low kicks : redoutable à courte distance. Attention à vos tibias.',
  },
  {
    id: 'leo', name: 'Leo Marchetti', nick: 'Il Martello', country: 'Italie', level: 'pro',
    style: 'Striker complet', model: 'leo.glb', gloves: '#f2b705',
    stats: { power: 1.1, speed: 1.06, defense: 1.02, chin: 1.08, cardio: 1.06 },
    moves: ['jab', 'cross', 'hook', 'uppercut', 'lowkick', 'highkick'],
    special: 'superman',
    desc: 'Boxe précise et coups de pied tranchants, aucun point faible.',
  },
  {
    id: 'sven', name: 'Sven Lund', nick: 'Le Viking', country: 'Suède', level: 'legende',
    style: 'Kickboxeur', model: 'sven.glb', gloves: '#1f4fd1',
    stats: { power: 1.2, speed: 1.06, defense: 1.12, chin: 1.16, cardio: 1.12 },
    moves: ['jab', 'cross', 'hook', 'uppercut', 'bodykick', 'highkick'],
    special: 'spinkick',
    desc: 'Champion invaincu. Puissant, patient, ses coups de pied cassent les bras.',
  },
];

export const ROSTER_BY_ID = Object.fromEntries(ROSTER.map((f) => [f.id, f]));

// Classement MFC : on monte en battant les combattants classés, jusqu'au champion
export const MFC_RANK = { diego: 4, malik: 3, kane: 2, leo: 1, sven: 0 };
export const rankLabel = (id) => (MFC_RANK[id] === 0 ? 'Champion MFC' : `N°${MFC_RANK[id]} MFC`);

/** Valeur 0..100 pour l'affichage des barres de statistiques. */
export function statPercent(v) {
  return Math.round(Math.max(0, Math.min(1, (v - 0.65) / 0.6)) * 100);
}
