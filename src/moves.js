// Définition des frappes : timings (secondes), dégâts, coût en stamina, zone visée.
// startup = démarrage (armé + trajectoire jusqu'à l'impact), active = fenêtre de contact,
// recovery = retour en garde. Plus la frappe est lourde, plus elle est lente et coûteuse.
export const MOVES = {
  jab: {
    label: 'Jab', key: 'j', limb: 'L', kind: 'punch', zone: 'head',
    startup: 0.13, active: 0.07, recovery: 0.2, damage: 4, stamina: 4,
    ideal: 0.95, range: 1.25, lunge: 0.12, interrupts: 'startup',
  },
  cross: {
    label: 'Cross', key: 'k', limb: 'R', kind: 'punch', zone: 'head',
    startup: 0.2, active: 0.07, recovery: 0.28, damage: 8, stamina: 8,
    ideal: 0.95, range: 1.25, lunge: 0.14, interrupts: 'all',
  },
  hook: {
    label: 'Crochet au corps', key: 'u', limb: 'L', kind: 'punch', zone: 'body',
    startup: 0.22, active: 0.08, recovery: 0.3, damage: 9, stamina: 9,
    ideal: 0.72, range: 1.05, lunge: 0.1, interrupts: 'all',
  },
  uppercut: {
    label: 'Uppercut', key: 'i', limb: 'R', kind: 'punch', zone: 'head',
    startup: 0.25, active: 0.08, recovery: 0.34, damage: 12, stamina: 11,
    ideal: 0.85, range: 1.0, lunge: 0.1, interrupts: 'all',
  },
  lowkick: {
    label: 'Low kick', key: 'l', limb: 'RL', kind: 'kick', zone: 'legs',
    startup: 0.28, active: 0.09, recovery: 0.36, damage: 8, stamina: 11,
    ideal: 1.0, range: 1.3, lunge: 0.08, interrupts: 'all',
  },
  highkick: {
    label: 'High kick', key: 'o', limb: 'RL', kind: 'kick', zone: 'head',
    startup: 0.4, active: 0.1, recovery: 0.48, damage: 17, stamina: 18,
    ideal: 1.0, range: 1.3, lunge: 0.16, interrupts: 'all',
  },
};

export const MOVE_BY_KEY = Object.fromEntries(Object.entries(MOVES).map(([id, m]) => [m.key, id]));
