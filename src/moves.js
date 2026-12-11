// Définition des frappes : timings (secondes, à vitesse 1), dégâts, coût en stamina, zone visée.
// (V6 : frappes plus vives, surtout le retour en garde)
// startup = armé + trajectoire jusqu'à l'impact, active = fenêtre de contact, recovery = retour en garde.
// ideal = distance (m) entre les deux combattants où le coup touche sans avancer ;
// lunge = avancée du corps pendant le coup (s'ajoute automatiquement si l'adversaire est un peu loin).
// kind : punch (poing), elbow (coude), knee (genou), kick (pied/tibia).
export const MOVES = {
  jab: {
    label: 'Jab', short: 'JAB', zoneLabel: 'tête', limb: 'L', kind: 'punch', zone: 'head',
    startup: 0.1, active: 0.06, recovery: 0.14, damage: 4, stamina: 3.5,
    ideal: 0.95, lunge: 0.12, interrupts: 'startup',
  },
  cross: {
    label: 'Cross', short: 'CROSS', zoneLabel: 'tête', limb: 'R', kind: 'punch', zone: 'head',
    startup: 0.15, active: 0.06, recovery: 0.2, damage: 8, stamina: 7,
    ideal: 0.95, lunge: 0.14, interrupts: 'all',
  },
  hook: {
    label: 'Crochet', short: 'CROCHET', zoneLabel: 'tête', limb: 'L', kind: 'punch', zone: 'head',
    startup: 0.17, active: 0.07, recovery: 0.22, damage: 10, stamina: 9,
    ideal: 0.62, lunge: 0.16, interrupts: 'all',
  },
  bodyhook: {
    label: 'Crochet au corps', short: 'CORPS', zoneLabel: 'foie', limb: 'L', kind: 'punch', zone: 'body',
    startup: 0.18, active: 0.07, recovery: 0.24, damage: 9, stamina: 8,
    ideal: 0.6, lunge: 0.16, interrupts: 'all',
  },
  uppercut: {
    label: 'Uppercut', short: 'UPPER', zoneLabel: 'menton', limb: 'R', kind: 'punch', zone: 'head',
    startup: 0.19, active: 0.07, recovery: 0.25, damage: 12, stamina: 10,
    ideal: 0.82, lunge: 0.14, interrupts: 'all',
  },
  overhand: {
    label: 'Overhand', short: 'OVERHAND', zoneLabel: 'tête', limb: 'R', kind: 'punch', zone: 'head',
    startup: 0.24, active: 0.07, recovery: 0.3, damage: 14, stamina: 13,
    ideal: 0.95, lunge: 0.24, interrupts: 'all',
  },
  elbow: {
    label: 'Coude', short: 'COUDE', zoneLabel: 'tête', limb: 'R', kind: 'elbow', zone: 'head',
    startup: 0.15, active: 0.08, recovery: 0.24, damage: 13, stamina: 10,
    ideal: 0.68, lunge: 0.3, interrupts: 'all', cut: true,
  },
  knee: {
    label: 'Genou', short: 'GENOU', zoneLabel: 'corps', limb: 'RL', kind: 'knee', zone: 'body',
    startup: 0.18, active: 0.09, recovery: 0.26, damage: 12, stamina: 11,
    ideal: 0.66, lunge: 0.3, interrupts: 'all',
  },
  lowkick: {
    label: 'Low kick', short: 'LOW', zoneLabel: 'jambe', limb: 'RL', kind: 'kick', zone: 'legs',
    startup: 0.22, active: 0.08, recovery: 0.27, damage: 8, stamina: 10,
    ideal: 1.0, lunge: 0.08, interrupts: 'all',
  },
  bodykick: {
    label: 'Middle kick', short: 'MIDDLE', zoneLabel: 'corps', limb: 'RL', kind: 'kick', zone: 'body',
    startup: 0.26, active: 0.08, recovery: 0.32, damage: 12, stamina: 14,
    ideal: 1.0, lunge: 0.12, interrupts: 'all',
  },
  highkick: {
    label: 'High kick', short: 'HIGH', zoneLabel: 'tête', limb: 'RL', kind: 'kick', zone: 'head',
    startup: 0.32, active: 0.09, recovery: 0.37, damage: 17, stamina: 17,
    ideal: 1.0, lunge: 0.16, interrupts: 'all',
  },

  // ---------------------------------------------------------------- attaques spéciales
  // jauge pleine requise ; très gros dégâts, mais lentes et esquivables
  superman: {
    label: 'Superman punch', short: 'SUPERMAN', zoneLabel: 'tête', limb: 'R', kind: 'punch', zone: 'head',
    startup: 0.36, active: 0.08, recovery: 0.34, damage: 26, stamina: 14,
    ideal: 1.15, lunge: 0.5, interrupts: 'all', special: true,
  },
  haymaker: {
    label: 'Haymaker', short: 'HAYMAKER', zoneLabel: 'tête', limb: 'R', kind: 'punch', zone: 'head',
    startup: 0.36, active: 0.08, recovery: 0.4, damage: 24, stamina: 16,
    ideal: 0.95, lunge: 0.35, interrupts: 'all', special: true,
  },
  flurry: {
    // rafale : 4 coups rapides et renforcés, enchaînés automatiquement
    label: 'Rafale', short: 'RAFALE', zoneLabel: 'tête', limb: 'L', kind: 'punch', zone: 'head',
    startup: 0.09, active: 0.06, recovery: 0.09, damage: 7, stamina: 14,
    ideal: 0.9, lunge: 0.14, interrupts: 'all', special: true,
    sequence: ['jab', 'cross', 'hook', 'uppercut'],
  },
  flyingknee: {
    label: 'Genou volant', short: 'GENOU VOLANT', zoneLabel: 'tête', limb: 'RL', kind: 'knee', zone: 'head',
    startup: 0.3, active: 0.09, recovery: 0.36, damage: 28, stamina: 16,
    ideal: 0.72, lunge: 0.6, interrupts: 'all', special: true,
  },
  spinkick: {
    label: 'Coup de pied retourné', short: 'RETOURNÉ', zoneLabel: 'corps', limb: 'RL', kind: 'kick', zone: 'body',
    startup: 0.38, active: 0.09, recovery: 0.38, damage: 27, stamina: 16,
    ideal: 1.0, lunge: 0.18, interrupts: 'all', special: true, spin: true,
  },
};

/** Touches clavier des 6 emplacements de frappe (l'emplacement 7 = attaque spéciale). */
export const SLOT_KEYS = ['j', 'k', 'u', 'i', 'l', 'o'];
export const SPECIAL_KEY = 'p';
