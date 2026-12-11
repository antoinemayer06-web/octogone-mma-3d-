import { MOVES } from './moves.js';

// ---------------------------------------------------------------------------
// IA : machine à états (approche, tourne, attaque en combinaisons, défend,
// recule quand fatiguée, presse quand l'adversaire est sonné). Elle n'utilise
// que les frappes de son combattant ; plus le niveau est haut, plus elle
// réagit vite, pare, contre, charge ses coups et place son attaque spéciale.
// ---------------------------------------------------------------------------

const LEVELS = {
  easy: {
    reaction: 0.5, block: 0.22, dodge: 0.05, parry: 0, counter: 0.15, aggression: 0.32, comboMax: 2,
    think: [0.8, 1.6], rangeErr: 0.22, kickRate: 0.25, charge: 0.05, special: 0.25, feint: 0,
  },
  normal: {
    reaction: 0.3, block: 0.45, dodge: 0.12, parry: 0.05, counter: 0.35, aggression: 0.42, comboMax: 3,
    think: [0.6, 1.2], rangeErr: 0.12, kickRate: 0.35, charge: 0.12, special: 0.5, feint: 0.05,
  },
  confirmed: {
    reaction: 0.24, block: 0.52, dodge: 0.16, parry: 0.1, counter: 0.48, aggression: 0.46, comboMax: 3,
    think: [0.5, 1.05], rangeErr: 0.09, kickRate: 0.38, charge: 0.16, special: 0.65, feint: 0.08,
  },
  hard: {
    reaction: 0.18, block: 0.58, dodge: 0.2, parry: 0.15, counter: 0.6, aggression: 0.5, comboMax: 4,
    think: [0.4, 0.9], rangeErr: 0.06, kickRate: 0.4, charge: 0.2, special: 0.8, feint: 0.1,
  },
  legend: {
    reaction: 0.12, block: 0.62, dodge: 0.26, parry: 0.3, counter: 0.85, aggression: 0.55, comboMax: 4,
    think: [0.3, 0.7], rangeErr: 0.03, kickRate: 0.45, charge: 0.28, special: 1, feint: 0.15,
  },
};

const LEAD = ['jab'];
const POWER = ['cross', 'hook', 'uppercut', 'overhand', 'elbow', 'bodyhook'];
const CLOSE = ['hook', 'uppercut', 'elbow', 'knee', 'bodyhook'];
const KICKS = ['lowkick', 'bodykick', 'highkick'];

/** Combinaisons réalistes construites avec les frappes du combattant. */
function buildCombos(moves) {
  const has = (m) => moves.includes(m);
  const pick = (list) => list.filter(has);
  const lead = pick(LEAD);
  const power = pick(POWER);
  const close = pick(CLOSE);
  const kicks = pick(KICKS);
  const combos = [];
  for (const l of lead) {
    combos.push([l], [l, l]);
    for (const p of power) {
      combos.push([l, p]);
      for (const q of power) if (q !== p) combos.push([l, p, q]);
    }
    for (const k of kicks) combos.push([l, k]);
    if (has('cross')) for (const k of kicks) combos.push([l, 'cross', k]);
  }
  for (const p of power) {
    combos.push([p]);
    for (const k of kicks) combos.push([p, k]);
  }
  for (const c of close) for (const p of power) if (c !== p) combos.push([c, p]);
  for (const k of kicks) combos.push([k]);
  if (has('knee')) combos.push(['jab', 'knee'].filter(has), ['elbow', 'knee'].filter(has));
  if (lead.length && power.length >= 2) combos.push([lead[0], power[0], power[1], lead[0]]);
  return combos.filter((c) => c.length);
}

export class AIController {
  constructor(fighter, opponent, difficulty) {
    this.f = fighter;
    this.o = opponent;
    this.lv = LEVELS[difficulty] || LEVELS.normal;
    this.combos = buildCombos(fighter.moveset);
    this.mode = 'approach';
    this.modeTime = 0;
    this.thinkTimer = 0.5;
    this.combo = [];
    this.circleDir = Math.random() < 0.5 ? 1 : -1;
    this.lastOppSerial = 0;
    this.pendingReact = null;
    this.blockHold = 0;
    this.desiredRange = 1.35;
    this.rangeNoise = 0;
    this.chargeTimer = 0;
  }

  distance() {
    const a = this.f.root.position;
    const b = this.o.root.position;
    return Math.hypot(a.x - b.x, a.z - b.z);
  }

  /** Lance une frappe (éventuellement chargée). */
  strike(id) {
    const f = this.f;
    const m = MOVES[id];
    if (!m) return;
    if (!m.special && Math.random() < this.lv.charge && (m.kind !== 'punch' || id !== 'jab')) {
      f.holdIds.add(id);
      this.chargeTimer = 0.06 + Math.random() * 0.26;
      this.chargeId = id;
    }
    f.requestAttack(id);
  }

  /** Remplit fighter.input et déclenche frappes / esquives. */
  update(dt) {
    const f = this.f;
    const o = this.o;
    const lv = this.lv;
    const inp = f.input;
    inp.fwd = 0;
    inp.side = 0;
    if (this.chargeTimer > 0) {
      this.chargeTimer -= dt;
      if (this.chargeTimer <= 0) f.holdIds.delete(this.chargeId);
    }
    if (f.state === 'down' || f.state === 'ko' || f.state === 'getup' || f.state === 'collapse' || f.victory) {
      inp.block = false;
      f.holdIds.clear();
      return;
    }
    const d = this.distance();
    this.modeTime += dt;
    this.thinkTimer -= dt;
    const now = f.game.time;

    // --- réaction aux attaques adverses
    if (o.state === 'attack' && o.attack && o.attack.serial !== this.lastOppSerial) {
      this.lastOppSerial = o.attack.serial;
      const r = Math.random();
      const tired = f.stamina < 20;
      const dodgeP = lv.dodge * (tired ? 0.5 : 1) * (o.attack.m.special ? 1.6 : 1);
      const blockP = lv.block * (f.state === 'stunned' ? 0.5 : 1);
      const parryP = o.attack.m.kind === 'kick' || o.attack.m.special ? 0 : lv.parry;
      if (r < dodgeP) this.pendingReact = { type: 'dodge', t: lv.reaction * (0.6 + Math.random() * 0.6) };
      else if (r < dodgeP + parryP) this.pendingReact = { type: 'parry' };
      else if (r < dodgeP + parryP + blockP) this.pendingReact = { type: 'block', t: lv.reaction * (0.6 + Math.random() * 0.8) };
      else this.pendingReact = null;
    }
    if (this.pendingReact) {
      const pr = this.pendingReact;
      const a = o.attack;
      if (!a || o.state !== 'attack') this.pendingReact = null;
      else if (pr.type === 'parry') {
        // garde montée juste avant l'impact
        if (a.t >= a.s - 0.13) {
          this.blockHold = 0.35;
          this.pendingReact = null;
        }
      } else {
        pr.t -= dt;
        if (pr.t <= 0) {
          this.pendingReact = null;
          if (a.t < a.s + a.a * 0.5) {
            if (pr.type === 'dodge' && f.state === 'idle') {
              const dirs = a.m.zone === 'legs' ? ['back'] : ['left', 'right', 'back', 'left', 'right'];
              f.requestDodge(dirs[Math.floor(Math.random() * dirs.length)]);
            } else if (pr.type === 'block') {
              this.blockHold = 0.45 + Math.random() * 0.3;
            }
          }
        }
      }
    }
    this.blockHold -= dt;

    // --- contre après une esquive ou une parade réussie
    if (now < f.counterUntil && f.state === 'idle' && !this.countered) {
      this.countered = true;
      if (Math.random() < lv.counter && d < 1.5) {
        const opts = f.moveset.filter((m) => POWER.includes(m) || m === 'jab');
        this.strike(opts[Math.floor(Math.random() * opts.length)] || f.moveset[0]);
        this.blockHold = 0;
      }
    }
    if (now >= f.counterUntil) this.countered = false;

    // --- attaque spéciale quand la jauge est pleine et la distance bonne
    if (f.special >= 100 && f.state === 'idle' && f.specialId) {
      const sm = MOVES[f.specialId];
      const okRange = d < sm.ideal + sm.lunge + 0.25 && d > sm.ideal - 0.35;
      const chance = (o.state === 'stunned' || o.state === 'hit' ? 4 : 0.6) * lv.special * dt;
      if (okRange && Math.random() < chance) {
        f.requestSpecial();
        return;
      }
    }

    // --- choix du mode
    if (this.thinkTimer <= 0) {
      this.thinkTimer = lv.think[0] + Math.random() * (lv.think[1] - lv.think[0]);
      this.decide(d);
    }

    // --- exécution
    let wantBlock = this.blockHold > 0;
    switch (this.mode) {
      case 'approach':
      case 'pressure': {
        const first = this.combo.length ? MOVES[this.combo[0]] : null;
        const r = (first ? first.ideal + Math.min(0.12, first.lunge) : 1.0) + this.rangeNoise;
        if (d > r + 0.05) inp.fwd = 1;
        else if (d < r - 0.3) inp.fwd = -0.6;
        inp.side = this.mode === 'pressure' ? 0 : this.circleDir * 0.2;
        if (d <= r + 0.12 && this.combo.length && (f.state === 'idle' || f.state === 'attack')) {
          if (f.state === 'idle' || (f.attack && f.attack.t > f.attack.s)) {
            this.strike(this.combo.shift());
          }
        }
        if (!this.combo.length && f.state === 'idle' && this.mode === 'approach') {
          this.mode = Math.random() < 0.55 ? 'circle' : 'retreat';
          this.retreatTime = 0.4 + Math.random() * 0.5;
          this.modeTime = 0;
        }
        if (!this.combo.length && this.mode === 'pressure') this.combo = this.pickCombo(true);
        break;
      }
      case 'circle': {
        if (d < this.desiredRange - 0.15) inp.fwd = -0.6;
        else if (d > this.desiredRange + 0.25) inp.fwd = 0.6;
        inp.side = this.circleDir * 0.6;
        if (Math.random() < dt * 0.4) this.circleDir *= -1;
        // feinte : petit pas avant puis retrait
        if (Math.random() < lv.feint * dt * 3) inp.fwd = 1;
        if (d < 1.2 && Math.random() < lv.block * 0.03) this.blockHold = 0.4;
        break;
      }
      case 'retreat': {
        inp.fwd = -1;
        inp.side = this.circleDir * 0.5;
        if (d < 1.3 && f.stamina < 25) wantBlock = true;
        if (this.modeTime > (this.retreatTime || 1.2) && f.stamina > 30) {
          this.mode = 'circle';
          this.modeTime = 0;
        }
        break;
      }
      case 'guard':
      default:
        wantBlock = true;
        inp.fwd = d > 1.6 ? 0.4 : 0;
        if (this.modeTime > 0.8) this.mode = 'circle';
        break;
    }
    // ne pas reculer dans le grillage : tourner
    const p = f.root.position;
    if (Math.hypot(p.x, p.z) > 3.2 && inp.fwd < 0) {
      inp.fwd *= 0.3;
      inp.side = inp.side || this.circleDir;
    }

    inp.block = wantBlock && f.state !== 'attack';
  }

  decide(d) {
    const f = this.f;
    const o = this.o;
    const lv = this.lv;
    this.rangeNoise = (Math.random() - 0.4) * lv.rangeErr;
    if (o.state === 'stunned' || o.state === 'getup') {
      this.mode = 'pressure';
      this.combo = this.pickCombo(true);
      this.modeTime = 0;
      return;
    }
    if (f.stamina < 22) {
      this.mode = 'retreat';
      this.retreatTime = 1.2;
      this.modeTime = 0;
      this.combo = [];
      return;
    }
    if (this.mode === 'approach' && this.combo.length && this.modeTime < 2.5) return;
    const r = Math.random();
    let aggr = lv.aggression + (o.stamina < 30 ? 0.15 : 0) - (f.hp.head < 40 ? 0.15 : 0);
    if (d < 1.15) aggr += 0.1;
    if (r < aggr) {
      this.mode = 'approach';
      this.combo = this.pickCombo(false);
    } else if (r < aggr + 0.12) {
      this.mode = 'guard';
    } else {
      this.mode = 'circle';
      this.desiredRange = 1.25 + Math.random() * 0.35;
      if (Math.random() < 0.4) this.circleDir *= -1;
    }
    this.modeTime = 0;
  }

  pickCombo(aggressive) {
    const max = Math.min(4, this.lv.comboMax + (aggressive ? 1 : 0));
    let list = this.combos.filter((c) => c.length <= max);
    if (Math.random() > this.lv.kickRate) {
      const noKick = list.filter((c) => !c.some((m) => MOVES[m].kind === 'kick'));
      if (noKick.length) list = noKick;
    }
    const c = list[Math.floor(Math.random() * list.length)];
    return c.slice();
  }
}
