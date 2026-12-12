import { MOVES } from './moves.js';

// ---------------------------------------------------------------------------
// IA : machine à états (approche, tourne, attaque en combinaisons, défend,
// recule quand fatiguée, presse quand l'adversaire est sonné). Elle n'utilise
// que les frappes de son combattant ; plus le niveau est haut, plus elle
// réagit vite, pare, contre, et choisit ses coups intelligemment
// (œil gonflé, jambe abîmée, adversaire fatigué...).
// Rythme vif : entre deux attaques, l'IA souffle brièvement, tourne et revient.
// ---------------------------------------------------------------------------

const LEVELS = {
  easy: {
    reaction: 0.45, block: 0.22, dodge: 0.05, parry: 0, counter: 0.15, aggression: 0.4, comboMax: 2,
    think: [0.6, 1.2], rest: [1.6, 2.8], rangeErr: 0.2, kickRate: 0.25, charge: 0.04, special: 0.25, iq: 0, cover: 0.25, footwork: 0.1,
  },
  normal: {
    reaction: 0.28, block: 0.45, dodge: 0.12, parry: 0.05, counter: 0.35, aggression: 0.48, comboMax: 3,
    think: [0.45, 0.9], rest: [1.1, 2.1], rangeErr: 0.12, kickRate: 0.35, charge: 0.07, special: 0.5, iq: 0.3, cover: 0.45, footwork: 0.3,
  },
  confirmed: {
    reaction: 0.22, block: 0.52, dodge: 0.16, parry: 0.1, counter: 0.48, aggression: 0.52, comboMax: 3,
    think: [0.38, 0.8], rest: [0.95, 1.8], rangeErr: 0.09, kickRate: 0.38, charge: 0.09, special: 0.65, iq: 0.55, cover: 0.6, footwork: 0.5,
  },
  hard: {
    reaction: 0.17, block: 0.58, dodge: 0.2, parry: 0.15, counter: 0.6, aggression: 0.56, comboMax: 4,
    think: [0.3, 0.65], rest: [0.85, 1.6], rangeErr: 0.06, kickRate: 0.4, charge: 0.11, special: 0.8, iq: 0.8, cover: 0.72, footwork: 0.7,
  },
  legend: {
    reaction: 0.12, block: 0.62, dodge: 0.26, parry: 0.3, counter: 0.85, aggression: 0.6, comboMax: 4,
    think: [0.25, 0.55], rest: [0.75, 1.4], rangeErr: 0.03, kickRate: 0.45, charge: 0.13, special: 1, iq: 1, cover: 0.85, footwork: 0.85,
  },
  // le boss : réflexes de champion, garde hermétique, contre-attaques systématiques
  boss: {
    reaction: 0.09, block: 0.66, dodge: 0.32, parry: 0.38, counter: 0.95, aggression: 0.64, comboMax: 4,
    think: [0.2, 0.45], rest: [0.6, 1.15], rangeErr: 0.02, kickRate: 0.45, charge: 0.15, special: 1, iq: 1, cover: 0.95, footwork: 1,
  },
};

/** Esquive adaptée au coup qui arrive (comme un vrai combattant : on ne recule pas devant tout). */
function dodgeFor(m, iq) {
  const r = Math.random();
  if (m.zone === 'legs') return 'back';
  if (m.kind === 'kick' || m.kind === 'knee') return r < 0.6 ? 'back' : r < 0.8 ? 'left' : 'right';
  if (m.zone === 'body') return r < 0.5 ? 'back' : r < 0.75 ? 'left' : 'right';
  if (m.id === 'uppercut') return r < 0.6 ? 'back' : r < 0.8 ? 'left' : 'right';
  if (WIDE.includes(m.id)) {
    // crochet : passer dessous (les bons le font plus souvent)
    if (r < 0.35 + 0.25 * iq) return 'duck';
    return r < 0.8 ? 'back' : 'slip';
  }
  // coup droit : rotation du buste
  if (r < 0.4 + 0.3 * iq) return 'slip';
  return r < 0.85 ? 'back' : Math.random() < 0.5 ? 'left' : 'right';
}

const LEAD = ['jab'];
const POWER = ['cross', 'hook', 'uppercut', 'overhand', 'elbow', 'bodyhook'];
const CLOSE = ['hook', 'uppercut', 'elbow', 'knee', 'bodyhook'];
const KICKS = ['lowkick', 'bodykick', 'highkick'];
// coups qui arrivent par le côté (profitent d'un œil gonflé qui voit mal)
const WIDE = ['hook', 'overhand', 'elbow', 'highkick'];
const BODY = ['bodyhook', 'bodykick', 'knee'];
// longueur des combinaisons : surtout 1 ou 2 coups, parfois 3, rarement 4
const LEN_W = [0, 0.36, 0.4, 0.19, 0.05];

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

const rand = (a, b) => a + Math.random() * (b - a);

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
    this.restUntil = 0;
    this.lastHitSeen = fighter.lastHitTime ?? -10;
    this.coverUntil = 0;
    this.blockedSerial = 0;
    this.bounceT = Math.random();
    this.exitTime = 0;
  }

  distance() {
    const a = this.f.root.position;
    const b = this.o.root.position;
    return Math.hypot(a.x - b.x, a.z - b.z);
  }

  /** L'adversaire est en difficulté (sonné, touché, à bout de souffle) : on peut charger ses coups. */
  oppHurt() {
    const o = this.o;
    // à bout de souffle : on n'en profite que si l'on a soi-même encore du jus
    return o.state === 'stunned' || o.state === 'getup' || o.daze > 35 || (o.stamina < 15 && this.f.stamina > o.stamina + 20);
  }

  /** Lance une frappe (éventuellement chargée). */
  strike(id) {
    const f = this.f;
    const m = MOVES[id];
    if (!m) return;
    // coups chargés : rares, surtout quand l'adversaire est touché, jamais sur un jab
    const p = this.lv.charge * (this.oppHurt() ? 3 : 1) * (f.stamina > 45 ? 1 : 0.35);
    if (!m.special && id !== 'jab' && Math.random() < p) {
      f.holdIds.add(id);
      this.chargeTimer = 0.1 + Math.random() * 0.22;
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
              f.requestDodge(dodgeFor({ ...a.m, id: a.id }, lv.iq));
            } else if (pr.type === 'block') {
              this.blockHold = 0.45 + Math.random() * 0.3;
            }
          }
        }
      }
    }
    this.blockHold -= dt;

    // --- sous une rafale : se couvrir (garde fermée, menton rentré) au lieu de rester les bras ballants.
    // Un vrai combattant touché ne repart pas tout de suite : il se protège puis contre.
    if ((f.lastHitTime ?? -10) > this.lastHitSeen) {
      this.lastHitSeen = f.lastHitTime;
      if (Math.random() < lv.cover) this.coverUntil = Math.max(this.coverUntil, now + rand(0.45, 0.85));
    }
    // l'adversaire continue d'attaquer pendant qu'on est en garde : on la garde
    if (o.state === 'attack' && o.attack && o.attack.serial !== this.blockedSerial && (f.blocking || now < this.coverUntil) && d < 1.8) {
      this.blockedSerial = o.attack.serial;
      if (Math.random() < lv.cover) this.coverUntil = Math.max(this.coverUntil, now + 0.4);
    }
    const covering = now < this.coverUntil;
    // fin de la rafale adverse : on contre depuis la garde
    const tiredK = 1 - 0.5 * (f.fatigue ? f.fatigue() : 0); // fatigué : moins de contres (les bras sont lourds)
    if (this.wasCovering && !covering && o.state !== 'attack' && f.state === 'idle' && d < 1.5 * f.reachK && Math.random() < lv.counter * 0.55 * tiredK) {
      const opts = f.moveset.filter((m) => m === 'jab' || m === 'cross' || m === 'hook' || m === 'uppercut');
      if (opts.length) this.strike(opts[Math.floor(Math.random() * opts.length)]);
    }
    this.wasCovering = covering;

    // --- contre après une esquive ou une parade réussie
    if (now < f.counterUntil && f.state === 'idle' && !this.countered) {
      this.countered = true;
      if (Math.random() < lv.counter * (this.recover ? 0.45 : 1) * tiredK && d < 1.5 * f.reachK) {
        const opts = f.moveset.filter((m) => POWER.includes(m) || m === 'jab');
        this.strike(opts[Math.floor(Math.random() * opts.length)] || f.moveset[0]);
        this.blockHold = 0;
      }
    }
    if (now >= f.counterUntil) this.countered = false;

    // --- attaque spéciale quand la jauge est pleine et la distance bonne
    if (f.special >= 100 && f.state === 'idle' && f.specialId) {
      const sm = MOVES[f.specialId];
      const okRange = d < sm.ideal * f.reachK + sm.lunge + 0.25 && d > sm.ideal * f.reachK - 0.35;
      // épuisé : pas de saut ni de rotation (sauf pour finir un adversaire sonné)
      const chance = (o.state === 'stunned' || o.state === 'hit' ? 4 : 0.6) * lv.special * dt * (f.stamina > 35 || o.state === 'stunned' ? 1 : 0.2);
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
    let wantBlock = this.blockHold > 0 || covering;
    const reach = f.reachK || 1;
    switch (this.mode) {
      case 'approach':
      case 'pressure': {
        const first = this.combo.length ? MOVES[this.combo[0]] : null;
        const r = (first ? first.ideal * reach + Math.min(0.12, first.lunge) : 1.0 * reach) + this.rangeNoise;
        if (d > r + 0.05) inp.fwd = 1;
        else if (d < r - 0.3) inp.fwd = -0.6;
        inp.side = this.mode === 'pressure' ? 0 : this.circleDir * 0.2;
        // garde haute en entrant dans la distance
        if (d < r + 0.5 && f.state === 'idle' && d > r + 0.08) wantBlock = wantBlock || Math.random() < lv.block * 0.04;
        if (d <= r + 0.12 && this.combo.length && !covering && (f.state === 'idle' || f.state === 'attack')) {
          if (f.state === 'idle' || (f.attack && f.attack.t > f.attack.s)) {
            // à bout de souffle : on ne finit pas la combinaison (les bras ne suivent plus), sauf pour achever
            const fat = f.fatigue ? f.fatigue() : 0;
            if (this.mode === 'approach' && this.comboN > 0 && f.stamina < 40 && !this.oppHurt() && Math.random() < fat * 0.8) {
              this.combo = [];
              this.startRest(now);
            } else {
              this.strike(this.combo.shift());
              this.comboN = (this.comboN || 0) + 1;
              wantBlock = false;
              this.blockHold = 0;
              if (!this.combo.length && this.mode === 'approach') this.startRest(now);
            }
          }
        }
        if (!this.combo.length && f.state === 'idle' && this.mode === 'approach') {
          // combinaison terminée : on sort de la distance en angle (pivot), puis on souffle
          this.mode = Math.random() < 0.55 ? 'circle' : 'retreat';
          this.retreatTime = 0.4 + Math.random() * 0.5;
          this.modeTime = 0;
          if (Math.random() < lv.footwork) {
            this.exitTime = 0.35;
            this.circleDir = Math.random() < 0.5 ? 1 : -1;
          }
        }
        if (!this.combo.length && this.mode === 'pressure') this.combo = this.pickCombo(true);
        break;
      }
      case 'circle': {
        const want = this.desiredRange * reach;
        if (d < want - 0.15) inp.fwd = -0.6;
        else if (d > want + 0.25) inp.fwd = 0.6;
        inp.side = this.circleDir * 0.6;
        if (Math.random() < dt * (0.4 + 0.5 * lv.footwork)) this.circleDir *= -1;
        // jeu de jambes « in & out » : petits pas d'entrée / sortie pour piéger la distance
        this.bounceT -= dt * (0.9 + 0.8 * lv.footwork);
        if (this.bounceT < 0) this.bounceT = 1 + Math.random() * 0.6;
        if (lv.footwork > 0.25) {
          if (this.bounceT < 0.18) inp.fwd = 0.9;
          else if (this.bounceT < 0.36) inp.fwd = -0.9;
        }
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
        inp.side = this.circleDir * 0.25;
        if (this.modeTime > 0.8) this.mode = 'circle';
        break;
    }
    // sortie en angle : pas de côté + recul (on ne reste pas devant l'adversaire après avoir frappé)
    if (this.exitTime > 0) {
      this.exitTime -= dt;
      inp.side = this.circleDir;
      inp.fwd = Math.min(inp.fwd, -0.5);
    }
    // en garde fermée : on bouge peu (petits pas pour sortir de l'angle)
    if (covering) {
      inp.fwd = Math.min(inp.fwd, d < 1 ? -0.4 : 0);
      inp.side = this.circleDir * 0.3;
    }
    // ne pas reculer dans le grillage : tourner
    const p = f.root.position;
    if (Math.hypot(p.x, p.z) > 3.2 && inp.fwd < 0) {
      inp.fwd *= 0.3;
      inp.side = inp.side || this.circleDir;
    }

    inp.block = wantBlock && f.state !== 'attack';
  }

  /** Combinaison lancée : temps de récupération avant la prochaine attaque (plus long si fatigué). */
  startRest(now) {
    const tired = Math.max(1 - Math.min(1, this.f.stamina / 60), this.f.fatigue ? this.f.fatigue() : 0);
    // fatigué : on souffle nettement plus longtemps entre deux attaques (rythme cohérent avec l'énergie)
    this.restUntil = now + rand(this.lv.rest[0], this.lv.rest[1]) * (1 + tired * 1.5);
  }

  decide(d) {
    const f = this.f;
    const o = this.o;
    const lv = this.lv;
    const now = f.game.time;
    // combinaison en cours : on la termine avant de décider autre chose
    if (this.mode === 'approach' && !this.combo.length && f.state === 'attack') return;
    this.rangeNoise = (Math.random() - 0.4) * lv.rangeErr;
    if (o.state === 'stunned' || o.state === 'getup') {
      this.mode = 'pressure';
      this.combo = this.pickCombo(true);
      this.modeTime = 0;
      return;
    }
    // gestion de l'énergie : à bout de souffle, on souffle vraiment (cercle, garde) avant de repartir
    // les meilleurs gèrent leur réservoir : ils lèvent le pied plus tôt
    if (f.stamina < 30 + 8 * lv.iq) this.recover = true;
    else if (f.stamina > Math.min(60, f.maxStamina * 0.75)) this.recover = false;
    if (f.stamina < 22) {
      this.mode = 'retreat';
      this.retreatTime = 1.2;
      this.modeTime = 0;
      this.combo = [];
      return;
    }
    if (this.recover) {
      this.combo = [];
      this.mode = Math.random() < 0.65 ? 'circle' : 'guard';
      this.desiredRange = 1.45 + Math.random() * 0.25;
      this.modeTime = 0;
      return;
    }
    if (this.mode === 'approach' && this.combo.length && this.modeTime < 2.5) return;
    // touché (sonné, tête abîmée) : on se protège et on recule davantage
    const hurt = f.daze > 30 || f.hp.head < 35;
    const r = Math.random();
    let aggr = lv.aggression + (o.stamina < 30 ? 0.15 : 0) - (f.hp.head < 40 ? 0.15 : 0);
    if (d < 1.15) aggr += 0.1;
    // pause entre deux attaques (sauf si l'adversaire est en difficulté)
    if (now < this.restUntil && !this.oppHurt()) aggr *= 0.2;
    // fatigué : moins d'envie d'attaquer (les bras sont lourds), sauf pour finir un adversaire en difficulté
    if (!this.oppHurt()) aggr *= 1 - 0.45 * (f.fatigue ? f.fatigue() : 0);
    if (r < aggr) {
      this.mode = 'approach';
      this.combo = this.pickCombo(false);
    } else if (r < aggr + (hurt ? 0.35 : 0.12)) {
      this.mode = hurt && Math.random() < 0.5 ? 'retreat' : 'guard';
      this.retreatTime = 0.8;
    } else {
      this.mode = 'circle';
      this.desiredRange = 1.2 + Math.random() * 0.3;
      if (Math.random() < 0.4) this.circleDir *= -1;
    }
    this.modeTime = 0;
  }

  /** Poids d'une frappe selon la situation : l'IA intelligente vise les points faibles. */
  moveWeight(id) {
    const iq = this.lv.iq;
    const f = this.f;
    const o = this.o;
    let w = 1;
    // éviter de répéter le même coup (fatigue musculaire, adversaire qui s'adapte)
    const fat = f.moveFatigue?.[id] || 0;
    w /= 1 + Math.max(0, fat - 1) * (0.25 + 0.75 * iq);
    if (!iq) return w;
    const dm = o.damageMap;
    if (!dm) return w;
    const eye = Math.max(dm.eyePenalty(1), dm.eyePenalty(-1));
    if (eye > 0.3 && WIDE.includes(id)) w *= 1 + eye * 1.5 * iq;
    const body = dm.penalty(['liver', 'ribsL', 'ribsR', 'solar']);
    if ((o.stamina < 40 || body > 0.3) && BODY.includes(id)) w *= 1 + (0.6 + body) * iq;
    const leg = Math.max(o.legPenalty?.(1) || 0, o.legPenalty?.(-1) || 0);
    if (leg > 0.25 && id === 'lowkick') w *= 1 + leg * 2.2 * iq;
    // menton fragile / tête abîmée : on cherche le K.O.
    if (o.hp.head < 45 && (id === 'cross' || id === 'hook' || id === 'highkick' || id === 'uppercut')) w *= 1 + 0.6 * iq;
    return w;
  }

  pickCombo(aggressive) {
    this.comboN = 0;
    // fatigué : combinaisons plus courtes
    const st = this.f.stamina;
    const tiredCut = st < 35 ? 2 : st < 55 ? 1 : 0;
    const max = Math.max(1, Math.min(4, this.lv.comboMax + (aggressive ? 1 : 0) - tiredCut));
    // longueur de la combinaison
    let tot = 0;
    for (let n = 1; n <= max; n++) tot += LEN_W[n];
    let x = Math.random() * tot;
    let len = 1;
    for (let n = 1; n <= max; n++) {
      x -= LEN_W[n];
      if (x <= 0) {
        len = n;
        break;
      }
    }
    let list = this.combos.filter((c) => c.length === len);
    if (!list.length) list = this.combos.filter((c) => c.length <= max);
    if (Math.random() > this.lv.kickRate) {
      const noKick = list.filter((c) => !c.some((m) => MOVES[m].kind === 'kick'));
      if (noKick.length) list = noKick;
    }
    // choix pondéré
    const weights = list.map((c) => c.reduce((w, m) => w * this.moveWeight(m), 1));
    let sum = weights.reduce((a, b) => a + b, 0);
    let y = Math.random() * sum;
    for (let i = 0; i < list.length; i++) {
      y -= weights[i];
      if (y <= 0) return list[i].slice();
    }
    return list[list.length - 1].slice();
  }
}
