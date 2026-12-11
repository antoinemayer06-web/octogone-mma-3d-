// Réglages persistants (menu) + paramètres d'URL (tests).
const KEY = 'octogone-mma-settings-v1';

const defaults = {
  difficulty: 'normal', // easy | normal | hard
  violence: 'full', // off | reduced | full
  quality: 'high', // low | high
};

let stored = {};
try {
  stored = JSON.parse(localStorage.getItem(KEY) || '{}');
} catch (e) {
  stored = {};
}

export const settings = Object.assign({}, defaults, stored);

// Premier lancement sur mobile / tablette : qualité basse par défaut
const touch = !!window.matchMedia?.('(pointer: coarse)').matches && navigator.maxTouchPoints > 0;
if (touch && !stored.quality) settings.quality = 'low';

export function saveSettings() {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch (e) {
    /* stockage indisponible : on ignore */
  }
}

export const params = new URLSearchParams(location.search);

export const LABELS = {
  difficulty: { easy: 'Facile', normal: 'Normal', hard: 'Difficile' },
  violence: { off: 'Off', reduced: 'Réduite', full: 'Complète' },
  quality: { low: 'Basse', high: 'Haute' },
};

export const ORDER = {
  difficulty: ['easy', 'normal', 'hard'],
  violence: ['off', 'reduced', 'full'],
  quality: ['low', 'high'],
};

// Constantes du match
export const ROUND_TIME = Number(params.get('roundtime')) || 120; // secondes
export const ROUNDS = 3;
export const BREAK_TIME = 10;

// Dimensions de l'octogone (mètres)
export const CAGE_APOTHEM = 4.4; // distance centre -> milieu d'un côté
export const CAGE_RADIUS = CAGE_APOTHEM / Math.cos(Math.PI / 8); // centre -> poteau
export const CAGE_HEIGHT = 1.8;
