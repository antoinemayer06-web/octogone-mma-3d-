// ---------------------------------------------------------------------------
// Carrière du joueur : un combattant débutant (« le Rookie ») qui progresse.
// - chaque combat rapporte des points (plus en cas de victoire, selon le niveau) ;
// - un point = +0,04 dans une statistique (max 10 améliorations par statistique) ;
// - battre l'adversaire d'un niveau débloque le niveau suivant ;
// - le corps du Rookie se muscle avec les améliorations (3 modèles 3D).
// Sauvegardé dans le navigateur (localStorage).
// ---------------------------------------------------------------------------
import { ROSTER, LEVELS, MFC_RANK } from './roster.js';

const KEY = 'ironcage-career-v1';
export const STAT_KEYS = ['power', 'speed', 'defense', 'chin', 'cardio'];
export const BASE_STAT = 0.88;
export const STEP = 0.04;
export const MAX_UP = 10;

const fresh = () => ({
  name: 'Alex Martin', points: 0, up: { power: 0, speed: 0, defense: 0, chin: 0, cardio: 0 },
  unlocked: 1, wins: 0, losses: 0, beaten: [],
});

export const career = load();

function load() {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (c && c.up) return { ...fresh(), ...c, up: { ...fresh().up, ...c.up } };
  } catch (e) {
    /* sauvegarde illisible : nouvelle carrière */
  }
  return fresh();
}

export function saveCareer() {
  try {
    localStorage.setItem(KEY, JSON.stringify(career));
  } catch (e) {
    /* stockage indisponible */
  }
}

export function resetCareer() {
  Object.assign(career, fresh());
  saveCareer();
}

export const totalUpgrades = () => STAT_KEYS.reduce((s, k) => s + career.up[k], 0);

/** Stade physique (1 à 3) : le corps évolue avec les améliorations. */
export function rookieStage() {
  const t = totalUpgrades();
  return t >= 16 ? 3 : t >= 7 ? 2 : 1;
}

export function rookieProfile() {
  const stats = {};
  for (const k of STAT_KEYS) stats[k] = +(BASE_STAT + STEP * career.up[k]).toFixed(2);
  const stage = rookieStage();
  return {
    id: 'rookie', name: career.name || 'Alex Martin', nick: 'Le Rookie', country: 'France', level: 'debutant',
    style: 'Polyvalent', model: `rookie_${stage}.glb`, portrait: `rookie_${stage}`, gloves: '#d4a017',
    stats, moves: ['jab', 'cross', 'hook', 'uppercut', 'lowkick', 'highkick'], special: 'superman', stage,
    desc: 'Votre combattant. Gagnez des combats pour gagner des points et améliorer ses statistiques.',
  };
}

export function upgrade(stat) {
  if (career.points <= 0 || career.up[stat] >= MAX_UP) return false;
  career.points--;
  career.up[stat]++;
  saveCareer();
  return true;
}

export const isUnlocked = (enemy) => LEVELS[enemy.level].rank <= career.unlocked;

/** Place du joueur au classement MFC : celle du meilleur combattant classé qu'il a battu. */
export function playerRank() {
  let best = null;
  for (const id of career.beaten) if (MFC_RANK[id] !== undefined && (best === null || MFC_RANK[id] < best)) best = MFC_RANK[id];
  return best;
}

export function playerRankLabel() {
  const r = playerRank();
  if (r === null) return 'Non classé';
  return r === 0 ? 'CHAMPION MFC' : `N°${r} au classement MFC`;
}

/** Résultat d'un combat de carrière : points gagnés et niveau débloqué. */
export function recordResult(enemy, won) {
  const rank = LEVELS[enemy.level].rank;
  const pts = won ? 2 + rank : 1;
  career.points += pts;
  const rankBefore = playerRank();
  let unlockedNew = null;
  if (won) {
    career.wins++;
    if (!career.beaten.includes(enemy.id)) career.beaten.push(enemy.id);
    if (rank >= career.unlocked && rank < ROSTER.length) {
      career.unlocked = rank + 1;
      unlockedNew = ROSTER.find((f) => LEVELS[f.level].rank === rank + 1);
    }
  } else career.losses++;
  saveCareer();
  const rankAfter = playerRank();
  const promoted = rankAfter !== null && (rankBefore === null || rankAfter < rankBefore);
  return { pts, unlockedNew, promoted, rankLabel: playerRankLabel(), champion: promoted && rankAfter === 0 };
}
