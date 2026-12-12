// ---------------------------------------------------------------------------
// Carrière du joueur : un combattant débutant qui gagne de l'argent en combattant.
// - chaque combat rapporte une bourse (victoire : bourse complète + bonus K.O. ;
//   défaite : 30 % ; revanche contre un adversaire déjà battu : 50 %) ;
// - la salle de sport transforme l'argent en statistiques (et le corps se muscle) ;
// - la boutique vend gants, shorts et tatouages ;
// - dans sa catégorie, battre un adversaire débloque le suivant ; battre le champion
//   donne la ceinture ; une ceinture ouvre le combat contre le boss.
// Sauvegardé dans le navigateur (localStorage).
// ---------------------------------------------------------------------------
import { ROSTER, ROSTER_BY_ID, CLASSES, CLASS_ORDER, TIERS, ladder, BOSS } from './roster.js';
import { params } from './settings.js';

const KEY = 'ironcage-career-v1';
export const STAT_KEYS = ['power', 'speed', 'defense', 'chin', 'cardio'];
export const BASE_STAT = 0.88;
export const STEP = 0.04;
export const MAX_UP = 10;

const fresh = () => ({
  v: 2, name: 'Alex Martin', money: 0, cls: 'moyen',
  up: { power: 0, speed: 0, defense: 0, chin: 0, cardio: 0 },
  wins: 0, losses: 0, draws: 0, kos: 0, beaten: [], belts: [], earned: 0,
  owned: { gloves: ['noir'], shorts: ['noir'], tattoos: [] },
  look: { gloves: 'noir', shorts: 'noir', tattoos: [] },
});

export const career = load();

function load() {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (c && c.up) {
      const f = fresh();
      const out = { ...f, ...c, up: { ...f.up, ...c.up }, owned: { ...f.owned, ...(c.owned || {}) }, look: { ...f.look, ...(c.look || {}) } };
      if (!c.v) {
        // ancienne carrière (points) : chaque point non dépensé devient 400 €
        out.money = (c.points || 0) * 400;
        out.v = 2;
        delete out.points;
        delete out.unlocked;
        // anciens adversaires battus : on garde, les ceintures se déduisent
        for (const cls of CLASS_ORDER) {
          const champ = ladder(cls)[2];
          if (champ && out.beaten.includes(champ.id) && !out.belts.includes(cls)) out.belts.push(cls);
        }
      }
      if (!CLASSES[out.cls]) out.cls = 'moyen';
      return out;
    }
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

/** Musculature visible (0 à 1) : progresse avec les entraînements de force, vitesse et cardio. */
export function muscleLevel() {
  const u = career.up;
  return Math.min(1, (u.power * 1.3 + u.speed * 0.6 + u.cardio * 0.5 + u.chin * 0.8 + u.defense * 0.4) / 36);
}

/** Profil de combat du joueur (statistiques entraînées + catégorie de poids). */
export function playerProfile() {
  // ?cls=leger|moyen|lourd : catégorie imposée (tests automatiques)
  const cls = CLASSES[params.get('cls')] || CLASSES[career.cls] || CLASSES.moyen;
  const stats = {};
  for (const k of STAT_KEYS) stats[k] = +(BASE_STAT + STEP * career.up[k] + cls.mods[k]).toFixed(3);
  return {
    id: 'player', name: career.name || 'Alex Martin', nick: 'Le Rookie', country: 'France', cls: cls.id, tier: 1,
    style: 'Polyvalent', model: `player_${cls.id}.glb`, portrait: `player_${cls.id}`,
    gloves: null, look: career.look, muscle: muscleLevel(),
    stats, moves: ['jab', 'cross', 'hook', 'uppercut', 'lowkick', 'highkick'], special: 'superman',
    desc: 'Votre combattant. Gagnez de l\'argent en combattant, entraînez-vous à la salle de sport.',
  };
}

// ------------------------------------------------------------------ salle de sport
/** Prix de la prochaine séance d'une statistique. */
export const trainingCost = (stat) => 250 + 150 * career.up[stat];

export function train(stat) {
  if (career.up[stat] >= MAX_UP) return false;
  const cost = trainingCost(stat);
  if (career.money < cost) return false;
  career.money -= cost;
  career.up[stat]++;
  saveCareer();
  return true;
}

// ------------------------------------------------------------------ boutique
export function buy(kind, id, price) {
  const list = career.owned[kind] || (career.owned[kind] = []);
  if (list.includes(id) || career.money < price) return false;
  career.money -= price;
  list.push(id);
  saveCareer();
  return true;
}

export function owns(kind, id) {
  return (career.owned[kind] || []).includes(id);
}

export function equip(kind, id) {
  if (!owns(kind, id)) return false;
  career.look[kind] = id;
  saveCareer();
  return true;
}

/** Tatouage porté / retiré. clash(a, b) : vrai si deux tatouages occupent la même place (on retire l'ancien). */
export function toggleTattoo(id, clash) {
  if (!owns('tattoos', id)) return false;
  const cur = career.look.tattoos || [];
  if (cur.includes(id)) career.look.tattoos = cur.filter((t) => t !== id);
  else career.look.tattoos = [...cur.filter((t) => !clash(t, id)), id];
  saveCareer();
  return true;
}

// ------------------------------------------------------------------ compétition
export function setClass(cls) {
  if (!CLASSES[cls]) return;
  career.cls = cls;
  saveCareer();
}

/** Adversaire accessible ? Rang 1 toujours ; ensuite il faut avoir battu le rang précédent. */
export function isUnlocked(enemy) {
  if (!enemy) return false;
  if (enemy.tier === 'boss') return career.belts.length > 0;
  if (enemy.tier === 1) return true;
  const prev = ladder(enemy.cls).find((f) => f.tier === enemy.tier - 1);
  return !prev || career.beaten.includes(prev.id);
}

/** Bourse annoncée pour un combat. */
export function purseFor(enemy) {
  const base = (TIERS[enemy.tier] || TIERS[1]).purse;
  const rematch = career.beaten.includes(enemy.id);
  return { win: Math.round(base * (rematch ? 0.5 : 1)), lose: Math.round(base * 0.3), rematch };
}

export function playerRankLabel() {
  if (career.belts.includes('boss')) return 'EMPEREUR DU MFC';
  if (career.belts.length) return `Champion ${career.belts.map((c) => CLASSES[c]?.short.toLowerCase()).filter(Boolean).join(' / ')}`;
  const lad = ladder(career.cls);
  const best = lad.filter((f) => career.beaten.includes(f.id)).pop();
  return best ? `A battu : ${best.name}` : 'Non classé';
}

/** Résultat d'un combat (won : true, false, ou null pour un match nul) : argent gagné, adversaire débloqué, ceinture. */
export function recordResult(enemy, won, method = '') {
  const p = purseFor(enemy);
  const finish = /K\.?O|TKO|ARRÊT|ABANDON/i.test(method);
  let money = won ? p.win : p.lose;
  let bonus = 0;
  if (won && finish) {
    bonus = Math.round(p.win * 0.25);
    money += bonus;
  }
  career.money += money;
  career.earned = (career.earned || 0) + money;
  let unlockedNew = null;
  let belt = null;
  if (won) {
    career.wins++;
    if (finish) career.kos = (career.kos || 0) + 1;
    const first = !career.beaten.includes(enemy.id);
    if (first) career.beaten.push(enemy.id);
    if (enemy.tier === 'boss') {
      if (!career.belts.includes('boss')) {
        career.belts.push('boss');
        belt = 'boss';
      }
    } else if (enemy.tier === 3) {
      if (!career.belts.includes(enemy.cls)) {
        career.belts.push(enemy.cls);
        belt = enemy.cls;
        if (career.belts.filter((b) => b !== 'boss').length === 1) unlockedNew = BOSS;
      }
    } else if (first) {
      unlockedNew = ladder(enemy.cls).find((f) => f.tier === enemy.tier + 1) || null;
    }
  } else if (won === null) career.draws = (career.draws || 0) + 1;
  else career.losses++;
  saveCareer();
  return { money, bonus, rematch: p.rematch, unlockedNew, belt };
}

export { ROSTER, ROSTER_BY_ID };
