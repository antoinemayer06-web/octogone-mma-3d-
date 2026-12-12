import { MOVES } from './moves.js';
// HUD (style diffusion TV) + écrans de pause entre rounds et de fin.
const $ = (id) => document.getElementById(id);

export class HUD {
  constructor() {
    this.el = $('hud');
    this.bars = {};
    for (const p of ['p1', 'p2']) {
      for (const k of ['head', 'body', 'legs', 'stam', 'spec']) this.bars[`${p}-${k}`] = $(`${p}-${k}`);
    }
    this.clock = $('hud-clock');
    this.roundEl = $('hud-round');
    this.ann = $('announce');
    this.fps = $('fps');
    this.frames = 0;
    this.fpsTime = 0;
    this.annTimer = null;
  }

  show(v) {
    this.el.classList.toggle('hidden', !v);
  }

  setNames(a, b) {
    $('hud-p1').textContent = a;
    $('hud-p2').textContent = b;
  }

  announce(text, dur = 1.2) {
    this.ann.textContent = text;
    this.ann.classList.add('show');
    clearTimeout(this.annTimer);
    this.annTimer = setTimeout(() => this.ann.classList.remove('show'), dur * 1000);
  }

  /** kind : '' (normal), 'small' (info discrète), 'special' (attaque spéciale) */
  flashText(fighter, text, kind = '') {
    const el = fighter.isPlayer ? $('flash-left') : $('flash-right');
    el.textContent = text;
    el.className = `flashtext ${fighter.isPlayer ? 'left' : 'right'} ${kind} show`;
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), kind === 'small' ? 900 : 1600);
  }

  /** Frappes du joueur (touches J K U I L O), affichées dans l'écran « Contrôles » (plus d'aide à l'écran en combat). */
  setMoves(f) {
    const keys = ['J', 'K', 'U', 'I', 'L', 'O'];
    const el = $('controls-moves');
    if (!el) return;
    el.innerHTML = ' : ' + f.moveset.map((id, i) => `<kbd>${keys[i]}</kbd> ${MOVES[id].label.toLowerCase()}`).join(' · ') +
      (f.specialId ? ` · <kbd>P</kbd> <b style="color:#ffcf3a">${MOVES[f.specialId].label}</b>` : '');
  }

  setBar(id, v) {
    const pct = Math.max(0, Math.min(100, v));
    const el = this.bars[id];
    el.style.width = pct + '%';
    if (id.endsWith('stam') || id.endsWith('spec')) return;
    el.style.background = pct > 50 ? 'linear-gradient(#ffd34d,#e8a118)' : pct > 25 ? 'linear-gradient(#ff9a3d,#d9661a)' : 'linear-gradient(#ff4a4a,#b81818)';
  }

  update(game) {
    const P = game.player;
    const E = game.enemy;
    for (const [id, f] of [['p1', P], ['p2', E]]) {
      this.setBar(`${id}-head`, f.hp.head);
      this.setBar(`${id}-body`, f.hp.body);
      this.setBar(`${id}-legs`, f.hp.legs);
      this.setBar(`${id}-stam`, f.stamina);
      this.setBar(`${id}-spec`, f.special);
      this.bars[`${id}-spec`].parentNode.classList.toggle('full', f.special >= 100);
      // fatigue de fond : la partie hachurée de la jauge d'énergie ne se recharge plus
      const cap = (this.caps ||= {})[id] || (this.caps[id] = $(`${id}-stamcap`));
      const w = `${Math.max(0, Math.min(100, 100 - (f.maxStamina ?? 100))).toFixed(1)}%`;
      if (cap && cap._w !== w) {
        cap.style.width = w;
        cap._w = w;
      }
    }
    const c = Math.max(0, Math.ceil(game.clock ?? 0));
    this.clock.textContent = `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`;
    this.roundEl.textContent = `ROUND ${game.round} / 3`;
    // icônes de blessures (comme UFC 5) : coupure, œil, nez, corps, jambes, sonné
    this.injTimer = (this.injTimer || 0) - 1;
    if (this.injTimer <= 0) {
      this.injTimer = 12;
      for (const [id, f] of [['p1', P], ['p2', E]]) {
        const s = f.damageMap.summary();
        const lv = (v) => (v > 0.8 ? 3 : v > 0.5 ? 2 : 1);
        const tags = [];
        if (s.cut > 0.05) tags.push(['COUPURE', lv(s.cut)]);
        if (s.eye > 0.35) tags.push(['ŒIL', lv(s.eye)]);
        if (s.nose > 0.4) tags.push(['NEZ', lv(s.nose)]);
        if (s.body > 0.4) tags.push(['CÔTES', lv(s.body)]);
        if (s.legs > 0.4) tags.push(['JAMBE', lv(s.legs)]);
        // bras (à force de bloquer des coups de pied) et tibias (coups de pied bloqués)
        const limb = (v) => (v < 15 ? 3 : v < 30 ? 2 : 1);
        if (f.broken?.endsWith('Arm')) tags.push(['BRAS CASSÉ', 3]);
        else {
          const arm = Math.min(f.limbs.LeftArm, f.limbs.RightArm);
          if (arm < 50) tags.push(['BRAS', limb(arm)]);
        }
        if (f.broken?.endsWith('Leg')) tags.push(['JAMBE CASSÉE', 3]);
        else {
          const shin = Math.min(f.limbs.LeftLeg, f.limbs.RightLeg);
          if (shin < 50) tags.push(['TIBIA', limb(shin)]);
        }
        if (f.state === 'stunned' || f.daze > 45) tags.push(['SONNÉ', 3]);
        const html = tags.map(([t, l]) => `<b class="l${l}">${t}</b>`).join('');
        const el = (this.inj ||= {})[id] || (this.inj[id] = $(`${id}-inj`));
        if (el && el._html !== html) {
          el.innerHTML = html;
          el._html = html;
        }
      }
    }
    // FPS
    this.frames++;
    const now = performance.now();
    if (now - this.fpsTime > 1000) {
      this.fps.textContent = `${this.frames} FPS`;
      this.frames = 0;
      this.fpsTime = now;
    }
  }

  showBreak(game) {
    $('break').classList.remove('hidden');
    $('break-title').textContent = `FIN DU ROUND ${game.round}`;
    const P = game.player;
    const E = game.enemy;
    const row = (label, a, b) => `<tr><td style="text-align:right">${a}</td><td style="text-align:center;color:#999">${label}</td><td>${b}</td></tr>`;
    $('break-stats').innerHTML = `<table>
      ${row('', `<b style="color:#ff5a63">${P.name.split(' ').pop()}</b>`, `<b style="color:#6c93ff">${E.name.split(' ').pop()}</b>`)}
      ${row('Coups significatifs (round)', P.roundStats.significant, E.roundStats.significant)}
      ${row('Coups tentés (round)', P.roundStats.thrown, E.roundStats.thrown)}
      ${row('Knockdowns (round)', P.roundStats.knockdowns, E.roundStats.knockdowns)}
    </table>`;
  }

  updateBreak(n) {
    $('break-count').textContent = n;
  }

  hideBreak() {
    $('break').classList.add('hidden');
  }
}

export function renderEndScreen(report) {
  const { result, player: P, enemy: E, judges } = report;
  const title = $('end-title');
  if (!result.winner) {
    title.textContent = 'MATCH NUL';
    title.className = '';
  } else if (result.winner === P) {
    title.textContent = 'VICTOIRE !';
    title.className = 'win';
  } else {
    title.textContent = 'DÉFAITE';
    title.className = 'lose';
  }
  const t = Math.max(0, Math.round(result.time));
  const timeStr = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  const winnerName = result.winner ? result.winner.name : '';
  $('end-method').textContent = result.winner
    ? `${winnerName} gagne par ${result.method} — Round ${result.round}, ${timeStr}`
    : `${result.method} après 3 rounds`;
  if (result.totals) {
    $('end-judges').innerHTML = 'Cartes des juges : ' + result.totals.map(([a, b]) => `<b>${a}-${b}</b>`).join(' · ');
  } else {
    $('end-judges').innerHTML = judges[0].length ? 'Cartes des juges (rounds terminés) : ' + judges.map((r) => {
      const s = r.reduce((acc, [a, b]) => [acc[0] + a, acc[1] + b], [0, 0]);
      return `<b>${s[0]}-${s[1]}</b>`;
    }).join(' · ') : '';
  }
  const acc = (f) => (f.stats.thrown ? Math.round((f.stats.landed / f.stats.thrown) * 100) : 0) + ' %';
  const rows = [
    ['Coups tentés', P.stats.thrown, E.stats.thrown],
    ['Coups portés (y c. bloqués)', P.stats.landed, E.stats.landed],
    ['Précision', acc(P), acc(E)],
    ['Coups significatifs', P.stats.significant, E.stats.significant],
    ['— à la tête', P.stats.head, E.stats.head],
    ['— au corps', P.stats.body, E.stats.body],
    ['— aux jambes', P.stats.legs, E.stats.legs],
    ['Knockdowns', P.stats.knockdowns, E.stats.knockdowns],
    ['Coups dans le vide', P.stats.missed || 0, E.stats.missed || 0],
    ['Coups bloqués', P.stats.blocked, E.stats.blocked],
    ['Esquives réussies', P.stats.dodges, E.stats.dodges],
    ['Dégâts infligés', Math.round(P.stats.damage), Math.round(E.stats.damage)],
    ['Santé tête restante', Math.round(P.hp.head), Math.round(E.hp.head)],
    ['Coupures', P.damageMap.cuts.length, E.damageMap.cuts.length],
  ];
  $('end-stats').innerHTML = `<tr><th style="color:#ff5a63">${P.name}</th><th></th><th style="color:#6c93ff">${E.name}</th></tr>` +
    rows.map(([l, a, b]) => `<tr><td>${a}</td><td>${l}</td><td>${b}</td></tr>`).join('');
  $('end').classList.remove('hidden');
}
