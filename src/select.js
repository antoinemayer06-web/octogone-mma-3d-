// ---------------------------------------------------------------------------
// Écran « Compétition » : votre combattant, sa catégorie de poids, et l'échelle
// des 3 adversaires de la catégorie (Espoir, Prétendant, Champion) + le boss.
// Chaque combat rapporte une bourse (affichée avant le combat).
// ---------------------------------------------------------------------------
import { ROSTER_BY_ID, CLASSES, CLASS_ORDER, TIERS, BOSS, ladder, statPercent, rankLabel } from './roster.js';
import { MOVES } from './moves.js';
import { settings, saveSettings, params } from './settings.js';
import { career, saveCareer, playerProfile, isUnlocked, purseFor, playerRankLabel, setClass, STAT_KEYS } from './career.js';

const $ = (id) => document.getElementById(id);
export const STAT_LABEL = { power: 'Puissance', speed: 'Vitesse', defense: 'Défense', chin: 'Menton', cardio: 'Cardio' };
export const euros = (n) => `${Math.round(n).toLocaleString('fr-FR')} €`;

/** Adversaire choisi : celui des réglages s'il est accessible, sinon le premier à battre de la catégorie. */
export function selectedPair() {
  let enemy = ROSTER_BY_ID[settings.enemyId];
  const lad = ladder(career.cls);
  const ok = enemy && isUnlocked(enemy) && (enemy.cls === career.cls || enemy.tier === 'boss');
  if (!ok) enemy = lad.find((f) => isUnlocked(f) && !career.beaten.includes(f.id)) || [...lad].reverse().find(isUnlocked) || lad[0];
  // tests automatiques : ?enemy=<id> impose l'adversaire
  if (ROSTER_BY_ID[params.get('enemy')]) enemy = ROSTER_BY_ID[params.get('enemy')];
  return { player: playerProfile(), enemy };
}

const portrait = (f) => `${import.meta.env.BASE_URL}portraits/${f.portrait || f.id}.jpg`;
const tierColor = (f) => (TIERS[f.tier] || TIERS[1]).color;
const badge = (f) => `<em class="lvl" style="background:${tierColor(f)}">${f.tier === 'boss' ? 'BOSS' : `Rang ${f.tier}`} · ${(TIERS[f.tier] || TIERS[1]).label}</em>`;
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const statBars = (f) => STAT_KEYS.map((k) => `<div class="sel-stat"><label>${STAT_LABEL[k]}</label><div class="sbar"><i style="width:${statPercent(f.stats[k])}%"></i></div></div>`).join('');

function playerPanel() {
  const f = playerProfile();
  const moves = f.moves.map((id) => MOVES[id].label).join(' · ');
  const champ = career.belts.length > 0;
  return `
    <div class="sel-head">
      <img src="${portrait(f)}" alt="" onerror="this.style.visibility='hidden'" />
      <div>
        <input id="career-name" class="sel-nameinput" maxlength="22" value="${esc(f.name)}" aria-label="Nom du combattant" />
        <div class="sel-nick">${career.wins} victoire${career.wins > 1 ? 's' : ''} – ${career.losses} défaite${career.losses > 1 ? 's' : ''}${career.kos ? ` · ${career.kos} K.O.` : ''}</div>
        <div class="sel-rank${champ ? ' champ' : ''}">${champ ? '🏆 ' : ''}${playerRankLabel()}</div>
        <div class="sel-money">${euros(career.money)}</div>
      </div>
    </div>
    <div class="sel-classes" role="tablist" aria-label="Catégorie de poids">
      ${CLASS_ORDER.map((c) => {
        const C = CLASSES[c];
        return `<button class="sel-class${career.cls === c ? ' on' : ''}" data-cls="${c}" style="--cls:${C.color}">
          <b>${C.short}</b><small>${C.kg}</small>${career.belts.includes(c) ? '<i>🏆</i>' : ''}</button>`;
      }).join('')}
    </div>
    <div class="sel-clsdesc">${CLASSES[career.cls].desc}</div>
    <div class="sel-stats">${statBars(f)}</div>
    <div class="sel-hint">Améliore tes statistiques à la <b>Salle de sport</b>, ton équipement à la <b>Boutique</b>.</div>
    <div class="sel-special"><b>SPÉCIAL :</b> ${MOVES[f.special].label}</div>
    <div class="sel-moves">${moves}</div>`;
}

function enemyDetail(f) {
  const moves = f.moves.map((id) => MOVES[id].label).join(' · ');
  const p = purseFor(f);
  const C = CLASSES[f.cls];
  return `
    <div class="sel-head">
      <img src="${portrait(f)}" alt="" onerror="this.style.visibility='hidden'" />
      <div>
        <div class="sel-name">${f.name}</div>
        <div class="sel-nick">« ${f.nick} » · ${f.country} · ${f.style}</div>
        <div class="sel-tags">${badge(f)}<span>${f.tier === 'boss' ? 'Hors catégorie' : `${C.label} · ${C.kg}`}</span></div>
      </div>
    </div>
    <div class="sel-purse">BOURSE : <b>${euros(p.win)}</b> si tu gagnes <small>(+25 % par K.O.)</small> · ${euros(p.lose)} si tu perds${p.rematch ? ' <small>— revanche : bourse réduite</small>' : ''}</div>
    <div class="sel-stats">${statBars(f)}</div>
    <div class="sel-special"><b>SPÉCIAL :</b> ${MOVES[f.special].label}</div>
    <div class="sel-moves">${moves}</div>
    <div class="sel-desc">${f.desc}${career.beaten.includes(f.id) ? ' <b>Déjà battu.</b>' : ''}</div>`;
}

function card(f, selId) {
  const open = isUnlocked(f);
  const boss = f.tier === 'boss';
  const lockMsg = boss ? 'Gagne une ceinture' : 'Bats le rang précédent';
  return `
    <button class="sel-card${boss ? ' boss' : ''}${f.id === selId ? ' on' : ''}${open ? '' : ' locked'}" data-id="${f.id}" style="--lvl:${tierColor(f)}" ${open ? '' : 'disabled'}
      title="${open ? '' : lockMsg}">
      <img src="${portrait(f)}" alt="" onerror="this.style.visibility='hidden'" />
      <span>${open ? f.name.split(' ')[0] : '???'}</span>
      <i>${open ? rankLabel(f) : lockMsg}</i>
      ${career.beaten.includes(f.id) ? '<b class="done">✔</b>' : ''}
    </button>`;
}

export function initSelect({ onChange, onBack, onFight }) {
  const root = $('select');
  const render = () => {
    const { enemy } = selectedPair();
    const C = CLASSES[career.cls];
    $('sel-player-detail').innerHTML = playerPanel();
    $('sel-ladder-title').innerHTML = `${C.label.toUpperCase()} <small>${C.kg} · bats les 3 rangs pour la ceinture</small>`;
    $('sel-enemy-list').innerHTML = ladder(career.cls).map((f) => card(f, enemy.id)).join('') + card(BOSS, enemy.id);
    $('sel-enemy-detail').innerHTML = enemyDetail(enemy);
    const inp = $('career-name');
    inp.onchange = () => {
      career.name = inp.value.trim().slice(0, 22) || 'Alex Martin';
      saveCareer();
      onChange();
    };
  };
  root.addEventListener('click', (e) => {
    const cls = e.target.closest('[data-cls]');
    if (cls) {
      if (cls.dataset.cls === career.cls) return;
      setClass(cls.dataset.cls);
      // nouvelle catégorie : premier adversaire à battre
      settings.enemyId = '';
      saveSettings();
      render();
      onChange();
      return;
    }
    const c = e.target.closest('.sel-card');
    if (!c || c.disabled) return;
    if (settings.enemyId === c.dataset.id) return;
    settings.enemyId = c.dataset.id;
    saveSettings();
    render();
    onChange();
  });
  $('btn-sel-back').onclick = onBack;
  $('btn-sel-fight').onclick = onFight;
  return { open: render };
}
