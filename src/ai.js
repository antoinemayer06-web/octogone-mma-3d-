import { MOVES } from './moves.js';

// ---------------------------------------------------------------------------
// IA : machine à états (approche, tourne, attaque en combinaisons, défend,
// recule quand fatiguée, presse quand l'adversaire est sonné).
// ---------------------------------------------------------------------------

const LEVELS = {
  easy: { reaction: 0.5, block: 0.25, dodge: 0.06, aggression: 0.3, comboMax: 2, think: [0.8, 1.6], rangeErr: 0.22, kickRate: 0.15 },
  normal: { reaction: 0.3, block: 0.5, dodge: 0.15, aggression: 0.42, comboMax: 3, think: [0.6, 1.2], rangeErr: 0.12, kickRate: 0.25 },
  hard: { reaction: 0.17, block: 0.65, dodge: 0.26, aggression: 0.55, comboMax: 4, think: [0.4, 0.9], rangeErr: 0.06, kickRate: 0.3 },
};

const COMBOS = [
  ['jab'],
  ['jab', 'cross'],
  ['jab', 'jab'],
  ['lowkick'],
  ['cross', 'hook'],
  ['jab', 'cross', 'hook'],
  ['jab', 'highkick'],
  ['jab', 'cross', 'lowkick'],
  ['hook', 'uppercut'],
  ['jab', 'uppercut', 'cross'],
  ['jab', 'cross', 'hook', 'lowkick'],
  ['jab', 'jab', 'cross', 'uppercut'],
  ['cross', 'hook', 'cross', 'highkick'],
];

const PUNCH_RANGE = 1.02;
const KICK_RANGE = 1.15;

export class AIController {
  constructor(fighter, opponent, difficulty) {
    this.f = fighter;
    this.o = opponent;
    this.lv = LEVELS[difficulty] || LEVELS.normal;
    this.mode = 'approach';
    this.modeTime = 0;
    this.thinkTimer = 0.5;
    this.combo = [];
    this.circleDir = Math.random() < 0.5 ? 1 : -1;
    this.lastOppSerial = 0;
    this.pendingReact = null;
    this.blockHold = 0;
    this.desiredRange = 1.4;
  }

  distance() {
    const a = this.f.root.position;
    const b = this.o.root.position;
    return Math.hypot(a.x - b.x, a.z - b.z);
  }

  /** Remplit fighter.input et déclenche frappes / esquives. */
  update(dt) {
    const f = this.f;
    const o = this.o;
    const lv = this.lv;
    const inp = f.input;
    inp.fwd = 0;
    inp.side = 0;
    if (f.state === 'down' || f.state === 'ko' || f.state === 'getup' || f.victory) {
      inp.block = false;
      return;
    }
    const d = this.distance();
    this.modeTime += dt;
    this.thinkTimer -= dt;

    // --- réaction aux attaques adverses
    if (o.state === 'attack' && o.attack && o.attack.serial !== this.lastOppSerial) {
      this.lastOppSerial = o.attack.serial;
      const r = Math.random();
      const tired = f.stamina < 20;
      const dodgeP = lv.dodge * (tired ? 0.5 : 1);
      const blockP = lv.block * (f.state === 'stunned' ? 0.5 : 1);
      if (r < dodgeP) this.pendingReact = { type: 'dodge', t: lv.reaction * (0.6 + Math.random() * 0.6) };
      else if (r < dodgeP + blockP) this.pendingReact = { type: 'block', t: lv.reaction * (0.6 + Math.random() * 0.8) };
      else this.pendingReact = null;
    }
    if (this.pendingReact) {
      this.pendingReact.t -= dt;
      if (this.pendingReact.t <= 0) {
        const pr = this.pendingReact;
        this.pendingReact = null;
        // trop tard si l'impact est déjà passé
        const a = o.attack;
        if (a && o.state === 'attack' && a.t < a.s + a.a * 0.5) {
          if (pr.type === 'dodge' && f.state === 'idle') {
            const dirs = ['left', 'right', 'back', 'slip'];
            f.requestDodge(dirs[Math.floor(Math.random() * dirs.length)]);
          } else if (pr.type === 'block') {
            this.blockHold = 0.45 + Math.random() * 0.3;
          }
        }
      }
    }
    this.blockHold -= dt;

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
        const range = this.combo.length && MOVES[this.combo[0]].kind === 'kick' ? KICK_RANGE : PUNCH_RANGE;
        const r = range - 0.05 + this.rangeNoise;
        if (d > r) inp.fwd = 1;
        else if (d < r - 0.3) inp.fwd = -0.6;
        inp.side = this.mode === 'pressure' ? 0 : this.circleDir * 0.25;
        if (d <= r + 0.05 && this.combo.length && (f.state === 'idle' || f.state === 'attack')) {
          if (f.state === 'idle' || (f.attack && f.attack.t > f.attack.s + f.attack.a)) {
            f.requestAttack(this.combo.shift());
          }
        }
        if (!this.combo.length && f.state === 'idle' && this.mode === 'approach') {
          this.mode = Math.random() < 0.5 ? 'circle' : 'retreat';
          this.retreatTime = 0.5 + Math.random() * 0.6;
          this.modeTime = 0;
        }
        if (!this.combo.length && this.mode === 'pressure') this.combo = this.pickCombo(true);
        break;
      }
      case 'circle': {
        if (d < this.desiredRange - 0.15) inp.fwd = -0.7;
        else if (d > this.desiredRange + 0.25) inp.fwd = 0.7;
        inp.side = this.circleDir;
        if (Math.random() < dt * 0.3) this.circleDir *= -1;
        // garde haute quand l'adversaire est proche
        if (d < 1.25 && Math.random() < lv.block) wantBlock = wantBlock || Math.random() < 0.02;
        break;
      }
      case 'retreat': {
        inp.fwd = -1;
        inp.side = this.circleDir * 0.6;
        if (d < 1.3 && f.stamina < 25) wantBlock = true;
        if (this.modeTime > (this.retreatTime || 1.5) && f.stamina > 30) {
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
    if (Math.hypot(p.x, p.z) > 3.4 && inp.fwd < 0) inp.side = inp.side || this.circleDir;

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
      this.retreatTime = 1.5;
      this.modeTime = 0;
      this.combo = [];
      return;
    }
    if (this.mode === 'approach' && this.combo.length && this.modeTime < 2.5) return;
    const r = Math.random();
    // plus agressive si elle mène aux dégâts ou si l'adversaire est fatigué
    let aggr = lv.aggression + (o.stamina < 30 ? 0.15 : 0) - (f.hp.head < 40 ? 0.15 : 0);
    if (d < 1.15) aggr += 0.1;
    if (r < aggr) {
      this.mode = 'approach';
      this.combo = this.pickCombo(false);
    } else if (r < aggr + 0.1) {
      this.mode = 'guard';
    } else {
      this.mode = 'circle';
      this.desiredRange = 1.35 + Math.random() * 0.5;
      if (Math.random() < 0.4) this.circleDir *= -1;
    }
    this.modeTime = 0;
  }

  pickCombo(aggressive) {
    const max = Math.min(4, this.lv.comboMax + (aggressive ? 1 : 0));
    let list = COMBOS.filter((c) => c.length <= max);
    if (Math.random() > this.lv.kickRate) list = list.filter((c) => !c.some((m) => MOVES[m].kind === 'kick'));
    const c = list[Math.floor(Math.random() * list.length)];
    return c.slice();
  }
}
