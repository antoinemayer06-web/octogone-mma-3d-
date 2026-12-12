// ---------------------------------------------------------------------------
// Boutique (gants, shorts, tatouages) et Salle de sport (entraînements payants).
// Le combattant du joueur est affiché seul à droite de l'écran : chaque article
// s'essaie en direct, la caméra se tourne vers l'endroit concerné (dos, bras…).
// ---------------------------------------------------------------------------
import { career, buy, owns, equip, toggleTattoo, train, trainingCost, muscleLevel, STAT_KEYS, MAX_UP } from './career.js';
import { GLOVES, SHORTS, TATTOOS, GLOVE_BY_ID, TATTOO_BY_ID, tattooClash, applyShorts, applyTattoos, applyMuscle, applyLook, itemThumb } from './look.js';
import { euros, STAT_LABEL } from './select.js';

const $ = (id) => document.getElementById(id);

// vue de la caméra pour chaque article : yaw = angle autour du combattant (0 = de face,
// positif = vers sa gauche, π = de dos), dist = distance, y = hauteur visée (m)
const VIEW = {
  full: { yaw: null, dist: 3.1, y: 1.0 },
  gloves: { yaw: 0.45, dist: 1.75, y: 1.32 },
  shorts: { yaw: 0.3, dist: 2.3, y: 0.92 },
  chestL: { yaw: 0.25, dist: 1.75, y: 1.33 },
  forearmR: { yaw: -0.75, dist: 1.65, y: 1.28 },
  bicepsR: { yaw: -1.15, dist: 1.75, y: 1.38 },
  ribsR: { yaw: -1.45, dist: 1.85, y: 1.18 },
  shoulderL: { yaw: 1.15, dist: 1.75, y: 1.42 },
  forearmL: { yaw: 0.75, dist: 1.65, y: 1.28 },
  back: { yaw: Math.PI, dist: 2.05, y: 1.36 },
  sleeveR: { yaw: -1.0, dist: 2.0, y: 1.3 },
};

const LISTS = {
  gloves: GLOVES,
  shorts: SHORTS,
  tattoos: TATTOOS.filter((t) => !t.npc),
};

/** Fait glisser la vue (doigt ou souris) pour tourner autour du combattant. */
function dragRotate(el, getGame) {
  let last = null;
  el.addEventListener('pointerdown', (e) => {
    last = e.clientX;
    el.setPointerCapture?.(e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    if (last == null) return;
    const g = getGame();
    if (g) g.rotateShowcase((e.clientX - last) * -0.012);
    last = e.clientX;
  });
  const end = () => (last = null);
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}

// ------------------------------------------------------------------ boutique
export function initShop({ getGame, onBack }) {
  let tab = 'gloves';
  let sel = { gloves: career.look.gloves, shorts: career.look.shorts, tattoos: null };
  let msgTimer = null;
  const say = (t, cls = '') => {
    const el = $('shop-msg');
    el.textContent = t;
    el.className = `tip ${cls}`;
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => {
      el.textContent = 'Touche un article pour l\'essayer.';
      el.className = 'tip';
    }, 2600);
  };

  /** Habille le combattant affiché : tenue portée + article essayé. */
  const preview = () => {
    const g = getGame();
    if (!g) return;
    const P = g.player;
    const look = career.look;
    P.setGloves(GLOVE_BY_ID[tab === 'gloves' && sel.gloves ? sel.gloves : look.gloves] || GLOVE_BY_ID.noir);
    applyShorts(P, tab === 'shorts' && sel.shorts ? sel.shorts : look.shorts);
    let tats = look.tattoos || [];
    if (tab === 'tattoos' && sel.tattoos && !tats.includes(sel.tattoos)) tats = [...tats.filter((t) => !tattooClash(t, sel.tattoos)), sel.tattoos];
    applyTattoos(P, tats);
    const v = tab === 'tattoos' ? VIEW[TATTOO_BY_ID[sel.tattoos]?.slot] || VIEW.full : VIEW[tab];
    g.focusShowcase(v);
  };

  const status = (it) => {
    const own = owns(tab, it.id);
    if (tab === 'tattoos') {
      const worn = (career.look.tattoos || []).includes(it.id);
      if (worn) return { txt: 'Retirer', act: 'toggle', note: 'Tatoué', cls: 'worn' };
      if (own) return { txt: 'Porter', act: 'toggle', note: 'Acheté', cls: 'owned' };
    } else {
      if (career.look[tab] === it.id) return { txt: 'Équipé ✔', act: '', note: 'Équipé', cls: 'worn' };
      if (own) return { txt: 'Équiper', act: 'equip', note: 'Acheté', cls: 'owned' };
    }
    const can = career.money >= it.price;
    return { txt: `Acheter ${euros(it.price)}`, act: can ? 'buy' : 'poor', note: it.price ? euros(it.price) : 'Gratuit', cls: can ? 'buy' : 'poor' };
  };

  const render = () => {
    $('shop-money').textContent = euros(career.money);
    for (const b of document.querySelectorAll('#shop-tabs [data-tab]')) b.classList.toggle('on', b.dataset.tab === tab);
    $('shop-list').innerHTML = LISTS[tab].map((it) => {
      const s = status(it);
      const on = sel[tab] === it.id;
      return `<div class="shop-item ${s.cls}${on ? ' on' : ''}" data-id="${it.id}">
        <img src="${itemThumb(tab, it.id)}" alt="" />
        <div class="si-name">${it.name}<small>${s.note}</small></div>
        <button class="si-act ${s.cls}" data-act="${s.act}" ${s.act ? '' : 'disabled'}>${s.txt}</button>
      </div>`;
    }).join('');
  };

  $('shop-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b || b.dataset.tab === tab) return;
    tab = b.dataset.tab;
    render();
    preview();
  });

  $('shop-list').addEventListener('click', (e) => {
    const row = e.target.closest('.shop-item');
    if (!row) return;
    const id = row.dataset.id;
    const it = LISTS[tab].find((x) => x.id === id);
    const btn = e.target.closest('[data-act]');
    sel[tab] = id;
    if (btn) {
      const act = btn.dataset.act;
      if (act === 'buy') {
        if (buy(tab, id, it.price)) {
          if (tab === 'tattoos') toggleTattoo(id, tattooClash);
          else equip(tab, id);
          say(`${it.name} : acheté !`, 'ok');
        }
      } else if (act === 'poor') {
        say(`Pas assez d'argent : il manque ${euros(it.price - career.money)}. Gagne des combats !`, 'bad');
      } else if (act === 'equip') {
        equip(tab, id);
      } else if (act === 'toggle') {
        toggleTattoo(id, tattooClash);
        if (!(career.look.tattoos || []).includes(id)) sel.tattoos = null;
      }
    }
    render();
    preview();
  });

  dragRotate($('shop-view'), getGame);
  $('btn-shop-back').onclick = () => {
    const g = getGame();
    if (g) applyLook(g.player, career.look);
    onBack();
  };

  return {
    open() {
      tab = 'gloves';
      sel = { gloves: career.look.gloves, shorts: career.look.shorts, tattoos: null };
      render();
      preview();
    },
  };
}

// ------------------------------------------------------------------ salle de sport
const TRAININGS = {
  power: { name: 'Musculation', desc: 'Des coups plus lourds, des K.O. plus faciles.', move: ['cross'] },
  speed: { name: 'Vitesse et explosivité', desc: 'Des frappes plus rapides et plus dures à voir venir.', move: ['jab', 'cross'] },
  defense: { name: 'Sparring défensif', desc: 'Une garde plus solide, des esquives plus sûres.', dodge: 'slip' },
  chin: { name: 'Renforcement du cou', desc: 'Encaisser les coups à la tête sans tomber.', move: ['hook'] },
  cardio: { name: 'Course et corde à sauter', desc: 'Plus de souffle : tu récupères plus vite et tiens 3 rounds.', move: ['jab', 'jab'] },
};

export function initGym({ getGame, onBack }) {
  let msgTimer = null;
  const say = (t, cls = '') => {
    const el = $('gym-msg');
    el.textContent = t;
    el.className = `tip ${cls}`;
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => {
      el.textContent = '';
      el.className = 'tip';
    }, 2600);
  };
  const render = () => {
    $('gym-money').textContent = euros(career.money);
    $('gym-list').innerHTML = STAT_KEYS.map((k) => {
      const T = TRAININGS[k];
      const lv = career.up[k];
      const max = lv >= MAX_UP;
      const cost = trainingCost(k);
      const can = !max && career.money >= cost;
      const pips = Array.from({ length: MAX_UP }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
      return `<div class="gym-item">
        <div class="gi-txt"><b>${T.name}</b> <span>${STAT_LABEL[k]} ${lv}/${MAX_UP}</span><small>${T.desc}</small><div class="pips">${pips}</div></div>
        <button class="si-act ${max ? 'worn' : can ? 'buy' : 'poor'}" data-train="${k}" ${max ? 'disabled' : ''}>${max ? 'Maximum' : `S'entraîner<br><b>${euros(cost)}</b>`}</button>
      </div>`;
    }).join('');
    $('gym-muscle').style.width = `${Math.round(muscleLevel() * 100)}%`;
  };
  $('gym-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-train]');
    if (!b) return;
    const k = b.dataset.train;
    const cost = trainingCost(k);
    if (career.up[k] >= MAX_UP) return;
    if (!train(k)) {
      say(`Pas assez d'argent : il manque ${euros(cost - career.money)}. Gagne des combats !`, 'bad');
      return;
    }
    say(`${STAT_LABEL[k]} +1 !`, 'ok');
    render();
    const g = getGame();
    if (g) {
      // le corps change tout de suite, et le combattant montre ce qu'il a appris
      applyMuscle(g.player, muscleLevel());
      const T = TRAININGS[k];
      if (T.dodge) g.player.requestDodge(T.dodge);
      for (const m of T.move || []) g.player.requestAttack(m);
    }
  });
  dragRotate($('gym-view'), getGame);
  $('btn-gym-back').onclick = onBack;
  return {
    open() {
      render();
      getGame()?.focusShowcase(VIEW.full);
    },
  };
}
