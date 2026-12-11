// ---------------------------------------------------------------------------
// Écran de sélection : votre combattant (coin rouge) et l'adversaire (coin bleu).
// Le niveau de l'adversaire choisi fixe la difficulté du combat.
// ---------------------------------------------------------------------------
import { ROSTER, ROSTER_BY_ID, LEVELS, statPercent } from './roster.js';
import { MOVES } from './moves.js';
import { settings, saveSettings } from './settings.js';

const $ = (id) => document.getElementById(id);
const STATS = [
  ['power', 'Puissance'],
  ['speed', 'Vitesse'],
  ['defense', 'Défense'],
  ['chin', 'Menton'],
  ['cardio', 'Cardio'],
];
const ORDERED = [...ROSTER].sort((a, b) => LEVELS[a.level].rank - LEVELS[b.level].rank || (a.id === 'leo' ? -1 : 1));

export function selectedPair() {
  return {
    player: ROSTER_BY_ID[settings.playerId] || ROSTER_BY_ID.leo,
    enemy: ROSTER_BY_ID[settings.enemyId] || ROSTER_BY_ID.diego,
  };
}

const portrait = (f) => `${import.meta.env.BASE_URL}portraits/${f.id}.jpg`;
const badge = (f) => `<em class="lvl" style="background:${LEVELS[f.level].color}">${LEVELS[f.level].label}</em>`;

function detail(f, side) {
  const moves = f.moves.map((id) => MOVES[id].label).join(' · ');
  return `
    <div class="sel-head">
      <img src="${portrait(f)}" alt="" onerror="this.style.visibility='hidden'" />
      <div>
        <div class="sel-name">${f.name}</div>
        <div class="sel-nick">« ${f.nick} » · ${f.country}</div>
        <div class="sel-tags">${badge(f)}<span>${f.style}</span></div>
      </div>
    </div>
    <div class="sel-stats">
      ${STATS.map(([k, l]) => `<div class="sel-stat"><label>${l}</label><div class="sbar"><i style="width:${statPercent(f.stats[k])}%"></i></div></div>`).join('')}
    </div>
    <div class="sel-special"><b>SPÉCIAL :</b> ${MOVES[f.special].label}</div>
    <div class="sel-moves">${moves}</div>
    <div class="sel-desc">${f.desc}${side === 'enemy' ? ` <b>Combat de niveau ${LEVELS[f.level].label.toLowerCase()}.</b>` : ''}</div>`;
}

export function initSelect({ onChange, onBack, onFight }) {
  const root = $('select');
  const render = () => {
    const { player, enemy } = selectedPair();
    for (const [side, cur] of [['player', player], ['enemy', enemy]]) {
      $(`sel-${side}-list`).innerHTML = ORDERED.map((f) => `
        <button class="sel-card${f.id === cur.id ? ' on' : ''}" data-side="${side}" data-id="${f.id}" style="--lvl:${LEVELS[f.level].color}">
          <img src="${portrait(f)}" alt="" onerror="this.style.visibility='hidden'" />
          <span>${f.name.split(' ')[0]}</span>
          <i>${LEVELS[f.level].label}</i>
        </button>`).join('');
      $(`sel-${side}-detail`).innerHTML = detail(cur, side);
    }
  };
  root.addEventListener('click', (e) => {
    const card = e.target.closest('.sel-card');
    if (!card) return;
    const key = card.dataset.side === 'player' ? 'playerId' : 'enemyId';
    if (settings[key] === card.dataset.id) return;
    settings[key] = card.dataset.id;
    saveSettings();
    render();
    onChange();
  });
  $('btn-sel-back').onclick = onBack;
  $('btn-sel-fight').onclick = onFight;
  return { open: render };
}
