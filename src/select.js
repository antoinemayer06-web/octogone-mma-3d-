// ---------------------------------------------------------------------------
// Écran de carrière : votre combattant (amélioration des statistiques avec les
// points gagnés) et l'échelle des 5 adversaires (niveau 1 à 5, débloqués un par un).
// ---------------------------------------------------------------------------
import { ROSTER, ROSTER_BY_ID, LEVELS, statPercent, rankLabel } from './roster.js';
import { MOVES } from './moves.js';
import { settings, saveSettings } from './settings.js';
import { career, saveCareer, rookieProfile, upgrade, isUnlocked, playerRankLabel, playerRank, STAT_KEYS, MAX_UP } from './career.js';

const $ = (id) => document.getElementById(id);
const STAT_LABEL = { power: 'Puissance', speed: 'Vitesse', defense: 'Défense', chin: 'Menton', cardio: 'Cardio' };
const ORDERED = [...ROSTER].sort((a, b) => LEVELS[a.level].rank - LEVELS[b.level].rank);

export function selectedPair() {
  let enemy = ROSTER_BY_ID[settings.enemyId];
  if (!enemy || !isUnlocked(enemy)) enemy = [...ORDERED].reverse().find(isUnlocked) || ORDERED[0];
  return { player: rookieProfile(), enemy };
}

const portrait = (f) => `${import.meta.env.BASE_URL}portraits/${f.portrait || f.id}.jpg`;
const badge = (f) => `<em class="lvl" style="background:${LEVELS[f.level].color}">Niv. ${LEVELS[f.level].rank} · ${LEVELS[f.level].label}</em>`;
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function playerPanel() {
  const f = rookieProfile();
  const moves = f.moves.map((id) => MOVES[id].label).join(' · ');
  return `
    <div class="sel-head">
      <img src="${portrait(f)}" alt="" onerror="this.style.visibility='hidden'" />
      <div>
        <input id="career-name" class="sel-nameinput" maxlength="22" value="${esc(f.name)}" aria-label="Nom du combattant" />
        <div class="sel-nick">« ${f.nick} » · ${career.wins} victoire${career.wins > 1 ? 's' : ''} – ${career.losses} défaite${career.losses > 1 ? 's' : ''}</div>
        <div class="sel-rank${playerRank() === 0 ? ' champ' : ''}">${playerRank() === 0 ? '🏆 ' : ''}${playerRankLabel()}</div>
        <div class="sel-points${career.points ? ' has' : ''}">Points à dépenser : <b>${career.points}</b></div>
      </div>
    </div>
    <div class="sel-stats">
      ${STAT_KEYS.map((k) => `<div class="sel-stat"><label>${STAT_LABEL[k]}</label><div class="sbar"><i style="width:${statPercent(f.stats[k])}%"></i></div>
        <button class="sel-up" data-up="${k}" ${career.points > 0 && career.up[k] < MAX_UP ? '' : 'disabled'} aria-label="Améliorer ${STAT_LABEL[k]}">+</button></div>`).join('')}
    </div>
    <div class="sel-special"><b>SPÉCIAL :</b> ${MOVES[f.special].label}</div>
    <div class="sel-moves">${moves}</div>
    <div class="sel-desc">${f.desc} Corps : stade ${f.stage}/3.</div>`;
}

function enemyDetail(f) {
  const moves = f.moves.map((id) => MOVES[id].label).join(' · ');
  return `
    <div class="sel-head">
      <img src="${portrait(f)}" alt="" onerror="this.style.visibility='hidden'" />
      <div>
        <div class="sel-name">${f.name}</div>
        <div class="sel-nick">« ${f.nick} » · ${f.country}</div>
        <div class="sel-tags">${badge(f)}<span>${rankLabel(f.id)} · ${f.style}</span></div>
      </div>
    </div>
    <div class="sel-stats">
      ${STAT_KEYS.map((k) => `<div class="sel-stat"><label>${STAT_LABEL[k]}</label><div class="sbar"><i style="width:${statPercent(f.stats[k])}%"></i></div></div>`).join('')}
    </div>
    <div class="sel-special"><b>SPÉCIAL :</b> ${MOVES[f.special].label}</div>
    <div class="sel-moves">${moves}</div>
    <div class="sel-desc">${f.desc}${career.beaten.includes(f.id) ? ' <b>Déjà battu.</b>' : ''}</div>`;
}

export function initSelect({ onChange, onBack, onFight }) {
  const root = $('select');
  let lastModel = rookieProfile().model;
  const render = () => {
    const { enemy } = selectedPair();
    $('sel-player-detail').innerHTML = playerPanel();
    $('sel-enemy-list').innerHTML = ORDERED.map((f) => {
      const open = isUnlocked(f);
      return `
        <button class="sel-card${f.id === enemy.id ? ' on' : ''}${open ? '' : ' locked'}" data-id="${f.id}" style="--lvl:${LEVELS[f.level].color}" ${open ? '' : 'disabled'}>
          <img src="${portrait(f)}" alt="" onerror="this.style.visibility='hidden'" />
          <span>${open ? f.name.split(' ')[0] : '???'}</span>
          <i>${rankLabel(f.id).replace(' MFC', '')}</i>
          ${career.beaten.includes(f.id) ? '<b class="done">✔</b>' : ''}
        </button>`;
    }).join('');
    $('sel-enemy-detail').innerHTML = enemyDetail(enemy);
    const inp = $('career-name');
    inp.onchange = () => {
      career.name = inp.value.trim().slice(0, 22) || 'Alex Martin';
      saveCareer();
      onChange();
    };
  };
  root.addEventListener('click', (e) => {
    const up = e.target.closest('[data-up]');
    if (up) {
      if (upgrade(up.dataset.up)) {
        render();
        // nouveau stade physique : on recharge le modèle du menu
        const m = rookieProfile().model;
        if (m !== lastModel) {
          lastModel = m;
          onChange();
        }
      }
      return;
    }
    const card = e.target.closest('.sel-card');
    if (!card || card.disabled) return;
    if (settings.enemyId === card.dataset.id) return;
    settings.enemyId = card.dataset.id;
    saveSettings();
    render();
    onChange();
  });
  $('btn-sel-back').onclick = onBack;
  $('btn-sel-fight').onclick = onFight;
  return { open: render };
}
