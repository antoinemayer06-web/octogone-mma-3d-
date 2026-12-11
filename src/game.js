import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildArena } from './arena.js';
import { Fighter } from './fighter.js';
import { Ragdoll, createPhysicsWorld } from './ragdoll.js';
import { FX } from './fx.js';
import { AIController } from './ai.js';
import { createComposer } from './post.js';
import { MOVES } from './moves.js';
import { ROSTER_BY_ID, LEVELS } from './roster.js';
import { ROUND_TIME, ROUNDS, BREAK_TIME, CAGE_APOTHEM, params } from './settings.js';

const clamp = THREE.MathUtils.clamp;
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _pts = [];
const _yAxis = new THREE.Vector3(0, 1, 0);

function distPointSegment(p, a, b) {
  const ab = _v2.subVectors(b, a);
  const t = clamp(_v.subVectors(p, a).dot(ab) / Math.max(1e-6, ab.lengthSq()), 0, 1);
  return _v.copy(a).addScaledVector(ab, t).distanceTo(p);
}

/** Options d'affichage d'un combattant à partir de sa fiche (roster). */
function fighterOpts(profile, corner) {
  const [first, ...rest] = profile.name.split(' ');
  return {
    profile,
    name: `${first.toUpperCase()} « ${profile.nick.toUpperCase()} » ${rest.join(' ').toUpperCase()}`,
    short: rest.join(' ').toUpperCase(),
    skin: 0xc68e6a, shorts: corner === 'red' ? 0xb3141c : 0x1747b8, gloves: 0x141414,
  };
}

export class Game {
  constructor({ renderer, templates, settings, audio, hud, onEnd }) {
    this.renderer = renderer;
    this.settings = settings;
    this.audio = audio;
    this.hud = hud;
    this.onEnd = onEnd;
    this.violence = settings.violence;
    this.time = 0;
    this.paused = false;

    const scene = (this.scene = new THREE.Scene());
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.12;
    this.camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.05, 120);
    this.camera.position.set(0, 3, 7);
    this.arena = buildArena(scene, settings.quality);
    this.physics = createPhysicsWorld();
    this.fx = new FX(scene);
    this.fx.setViolence(this.violence);

    const pP = ROSTER_BY_ID[settings.playerId] || ROSTER_BY_ID.leo;
    const pE = ROSTER_BY_ID[settings.enemyId] || ROSTER_BY_ID.diego;
    this.player = new Fighter(this, templates.red, { ...fighterOpts(pP, 'red'), isPlayer: true });
    this.enemy = new Fighter(this, templates.blue, fighterOpts(pE, 'blue'));
    this.referee = new Fighter(this, templates.referee, { name: 'Arbitre', referee: true, skin: 0xc69072 });
    this.player.opponent = this.enemy;
    this.enemy.opponent = this.player;
    for (const f of [this.player, this.enemy, this.referee]) {
      scene.add(f.root);
      f.ragdoll = new Ragdoll(this.physics, f);
    }
    // niveau de l'IA = niveau de l'adversaire choisi
    this.aiLevel = params.get('ai') || LEVELS[pE.level].ai;
    this.ai = new AIController(this.enemy, this.player, this.aiLevel);
    this.demo = params.has('demo');
    if (this.demo) this.playerAI = new AIController(this.player, this.enemy, params.get('demo') || LEVELS[pP.level].ai);

    const post = createComposer(renderer, scene, this.camera, settings.quality);
    this.composer = post.composer;
    this.vignette = post.vignette;
    this.ssao = post.ssao;

    this.cam = {
      pos: new THREE.Vector3(0, 3, 7), look: new THREE.Vector3(0, 1, 0), shake: 0, mode: 'tv', koTime: 0, ang: 0, fov: 40,
    };
    this.timeScale = 1;
    this.hitstop = 0;
    this.slowmo = 0;
    this.slowmoScale = 1;
    this.excitement = 0.2;
    this.resize();
  }

  resize() {
    const w = innerWidth;
    const h = innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  }

  // ------------------------------------------------------------------ match
  startMatch() {
    this.round = 1;
    this.result = null;
    this.endShown = false;
    this.judges = [[], [], []];
    this.roundHistory = [];
    this.player.resetFight();
    this.enemy.resetFight();
    this.fx.clear();
    this.hud.showControlsHint(true);
    this.startRound();
  }

  startRound() {
    this.clock = ROUND_TIME;
    this.phase = 'intro';
    this.phaseTime = 0;
    for (const f of [this.player, this.enemy]) {
      f.ragdoll.deactivate();
      f.victory = false;
      f.attack = null;
      f.queued = null;
      f.setState('idle');
      f.roundStats = { thrown: 0, landed: 0, significant: 0, damage: 0, knockdowns: 0, forwardTime: 0 };
      f.unanswered = 0;
      f.daze = 0;
    }
    this.player.placeAt(-1.6, 0, Math.PI / 2);
    this.enemy.placeAt(1.6, 0, -Math.PI / 2);
    this.referee.placeAt(0, -2.4, 0);
    this.referee.refAction = 'separate';
    this.cam.mode = 'intro';
    this.cam.koTime = 0;
    this.hud.announce(`ROUND ${this.round}`, 1.4);
    this.audio.setCrowd(0.5);
  }

  // ------------------------------------------------------------------ entrées
  /** slot 0..5 = frappes du combattant, 'special' = attaque spéciale. Maintenir = coup chargé. */
  playerAttack(slot) {
    if (this.phase !== 'fight' || this.paused || this.demo) return;
    const P = this.player;
    if (slot === 'special') {
      if (!P.requestSpecial()) this.hud.flashText(P, 'JAUGE INCOMPLÈTE', 'small');
      return;
    }
    const id = P.moveset[slot];
    P.holdIds.add(id);
    P.requestAttack(id);
  }

  playerRelease(slot) {
    if (slot === 'special') return;
    this.player.holdIds.delete(this.player.moveset[slot]);
  }

  playerDodge(dir) {
    if (this.phase !== 'fight' || this.paused || this.demo) return;
    this.player.requestDodge(dir);
  }

  // ------------------------------------------------------------------ boucle
  update(dtReal, input) {
    if (this.paused) {
      this.render();
      return;
    }
    dtReal = Math.max(0, Math.min(dtReal, 1 / 20));
    // temps de jeu (ralenti, hit-stop)
    let scale = 1;
    if (this.hitstop > 0) {
      this.hitstop -= dtReal;
      scale = 0.06;
    } else if (this.slowmo > 0) {
      this.slowmo -= dtReal;
      scale = this.slowmoScale;
    }
    const simMul = Number(params.get('speed')) || 1;
    // sous-pas de 1/60 s max : les collisions des frappes ne ratent jamais une frame,
    // même quand le jeu tourne lentement (mobile).
    const sub = Math.max(1, Math.ceil(dtReal / (1 / 60 + 1e-4)));
    const steps = Math.max(1, Math.round(simMul)) * sub;
    for (let i = 0; i < steps; i++) this.step((dtReal * scale) / sub, dtReal / sub, input);
    this.updateCamera(dtReal);
    this.arena.update(dtReal, this.excitement);
    this.adaptQuality(dtReal);
    this.hud.update(this);
    this.render();
  }

  step(dt, dtReal, input) {
    this.time += dt;
    this.phaseTime += dt;
    const P = this.player;
    const E = this.enemy;

    // --- contrôles
    const fighting = this.phase === 'fight';
    if (fighting) {
      if (this.demo) this.playerAI.update(dt);
      else {
        P.input.fwd = input.fwd;
        P.input.side = input.side;
        P.input.block = input.block;
      }
      this.ai.update(dt);
    } else {
      for (const f of [P, E]) {
        f.input.fwd = 0;
        f.input.side = 0;
        f.input.block = false;
      }
    }

    this.updatePhase(dt);

    // --- combattants
    P.update(dt);
    E.update(dt);
    this.updateReferee(dt);
    this.referee.update(dt);

    // --- collisions frappes
    if (this.phase === 'fight') {
      this.checkHits(P, E);
      this.checkHits(E, P);
    }
    this.separate();

    // --- physique (ragdolls)
    if (P.ragdoll.active || E.ragdoll.active) {
      P.ragdoll.tone(dt);
      E.ragdoll.tone(dt);
      this.physics.step(1 / 60, dt, 4);
    }

    this.fx.update(dt);
    this.excitement = Math.max(0.15, this.excitement - dt * 0.08);
  }

  updatePhase(dt) {
    const P = this.player;
    const E = this.enemy;
    switch (this.phase) {
      case 'intro':
        if (this.phaseTime > 1.6 && !this.fightCalled) {
          this.fightCalled = true;
          this.hud.announce('FIGHT !', 1.0);
          this.audio.bell(1);
          this.audio.roar(0.6);
        }
        if (this.phaseTime > 2.2) {
          this.fightCalled = false;
          this.phase = 'fight';
          this.phaseTime = 0;
          this.cam.mode = 'tv';
          this.referee.refAction = null;
        }
        break;
      case 'fight':
        this.clock -= dt;
        if (this.clock <= 0) {
          this.clock = 0;
          this.endRound();
        }
        break;
      case 'knockdown': {
        const down = this.downFighter;
        const other = down.opponent;
        // l'autre combattant recule en zone neutre
        const d = Math.hypot(other.root.position.x - down.root.position.x, other.root.position.z - down.root.position.z);
        other.input.fwd = d < 2.4 ? -1 : 0;
        other.input.side = d < 2.4 ? 0.4 : 0;
        if (down.state === 'down') {
          if (this.phaseTime > 1.0) down.ragdoll.setDamping(0.9);
          if (this.phaseTime > down.getupAt) {
            if (down.hp.head <= 8) {
              // ne se relève pas
              this.finish(other, down, 'KO');
              break;
            }
            down.ragdoll.deactivate();
            down.beginGetup(1.7);
          }
        } else if (down.state === 'getup' && down.stateTime > down.getupDur) {
          down.setState('idle');
          down.daze = 15;
          this.phase = 'fight';
          this.phaseTime = 0;
          this.referee.refAction = null;
          this.hud.announce('REPRENEZ !', 0.8);
        }
        break;
      }
      case 'stoppage':
        if (this.phaseTime > 1.4 && this.result) {
          this.result.winner.victory = true;
          this.referee.refAction = this.result.method === 'TKO' ? 'stop' : 'stop';
        }
        if (this.phaseTime > 2.6 && this.result.loser.state === 'stunned') {
          // le perdant d'un TKO s'effondre
          const L = this.result.loser;
          L.beginCollapse({ kind: 'ko', impulse: _v.set(0, -1, 0), part: 'chest', dir: 'front', side: Math.random() < 0.5 ? -1 : 1, damping: 0.6 });
        }
        if (this.phaseTime > 5.5 && !this.endShown) {
          this.endShown = true;
          this.onEnd(this.buildReport());
        }
        break;
      case 'break':
        // pause entre les rounds (récupération)
        if (this.phaseTime > BREAK_TIME || this.skipBreak) {
          this.skipBreak = false;
          this.hud.hideBreak();
          this.round++;
          this.startRound();
        } else {
          this.hud.updateBreak(Math.ceil(BREAK_TIME - this.phaseTime));
        }
        break;
      default:
        break;
    }
  }

  endRound() {
    this.audio.bell(3);
    this.scoreRound();
    if (this.round >= ROUNDS) {
      this.decision();
      return;
    }
    this.phase = 'break';
    this.phaseTime = 0;
    // récupération partielle
    for (const f of [this.player, this.enemy]) {
      f.stamina = Math.min(f.maxStamina, f.stamina + 60);
      f.hp.head = Math.min(100, f.hp.head + 18);
      f.hp.body = Math.min(100, f.hp.body + 15);
      f.hp.legs = Math.min(100, f.hp.legs + 15);
      f.daze = 0;
      f.stun(0);
      f.setState('idle');
    }
    this.hud.showBreak(this);
  }

  scoreRound() {
    const P = this.player;
    const E = this.enemy;
    const pts = (f) => {
      const s = f.roundStats;
      return s.significant * 1.0 + s.damage * 0.12 + s.knockdowns * 10 + s.forwardTime * 0.06 + s.thrown * 0.04;
    };
    const a = pts(P);
    const b = pts(E);
    const rec = { p: [], e: [] };
    for (let j = 0; j < 3; j++) {
      const na = a * (1 + (Math.random() - 0.5) * 0.25);
      const nb = b * (1 + (Math.random() - 0.5) * 0.25);
      let sp = 10;
      let se = 10;
      const kdDiff = P.roundStats.knockdowns - E.roundStats.knockdowns;
      if (Math.abs(na - nb) >= 1.2 || kdDiff !== 0) {
        const pWins = kdDiff !== 0 ? kdDiff > 0 : na > nb;
        const dominant = Math.abs(kdDiff) >= 2 || Math.max(na, nb) > 2.6 * Math.max(1, Math.min(na, nb)) + 8;
        if (pWins) se = dominant ? 8 : 9;
        else sp = dominant ? 8 : 9;
      }
      this.judges[j].push([sp, se]);
      rec.p.push(sp);
      rec.e.push(se);
    }
    this.roundHistory.push(rec);
  }

  decision() {
    const totals = this.judges.map((rounds) => rounds.reduce((acc, [p, e]) => [acc[0] + p, acc[1] + e], [0, 0]));
    let pw = 0;
    let ew = 0;
    let dr = 0;
    for (const [p, e] of totals) {
      if (p > e) pw++;
      else if (e > p) ew++;
      else dr++;
    }
    let method;
    let winner = null;
    if (pw === 3 || ew === 3) method = 'Décision unanime';
    else if ((pw === 2 && ew === 1) || (ew === 2 && pw === 1)) method = 'Décision partagée';
    else if ((pw === 2 && dr === 1) || (ew === 2 && dr === 1)) method = 'Décision majoritaire';
    else method = 'Match nul';
    if (pw > ew && method !== 'Match nul') winner = this.player;
    else if (ew > pw && method !== 'Match nul') winner = this.enemy;
    this.result = {
      winner, loser: winner ? winner.opponent : null, method, round: this.round, time: ROUND_TIME, totals,
    };
    this.phase = 'decisionWait';
    this.phaseTime = 0;
    if (winner) winner.victory = true;
    this.referee.refAction = 'raise';
    this.hud.announce(method.toUpperCase(), 2.5);
    this.audio.roar(1);
    setTimeout(() => {
      if (!this.endShown) {
        this.endShown = true;
        this.onEnd(this.buildReport());
      }
    }, Number(params.get('speed')) > 1 ? 300 : 3500);
  }

  finish(winner, loser, method) {
    if (this.phase === 'stoppage') return;
    this.phase = 'stoppage';
    this.phaseTime = 0;
    this.endShown = false;
    const elapsed = ROUND_TIME - this.clock;
    this.result = { winner, loser, method, round: this.round, time: elapsed };
    this.referee.refAction = 'stop';
    loser.attack = null;
    if (loser.state === 'collapse') {
      loser.collapse.kind = 'ko';
      if (method === 'KO') this.cam.mode = 'ko';
    } else if (method === 'KO') {
      if (!loser.ragdoll.active) {
        _dir.subVectors(loser.root.position, winner.root.position).setY(0).normalize();
        const how = this.fallStyle(winner, loser);
        loser.beginCollapse({ kind: 'ko', impulse: _v.copy(_dir).multiplyScalar(how.push).setY(1), part: how.part, dir: how.dir, side: how.side, damping: 0.3 });
      } else loser.setState('ko');
      this.cam.mode = 'ko';
      this.cam.koTime = 0;
      this.slowmo = 2.4;
      this.slowmoScale = 0.25;
      this.cam.shake = 0.35;
    } else if (loser.ragdoll.active) {
      loser.setState('ko');
    } else {
      loser.stun(10);
    }
    this.hud.announce(method === 'KO' ? 'K.O. !' : 'T.K.O. !', 2.6);
    this.audio.bell(5);
    this.audio.roar(1.4);
    this.audio.setCrowd(1);
    this.excitement = 1;
  }

  buildReport() {
    return {
      result: this.result,
      player: this.player,
      enemy: this.enemy,
      judges: this.judges,
      rounds: this.round,
    };
  }

  // ------------------------------------------------------------------ combat
  checkHits(att, def) {
    const a = att.attack;
    if (att.state !== 'attack' || !a || a.hitDone) return;
    if (a.t < a.s - 0.05) return;
    if (def.state === 'down' || def.state === 'ko' || def.state === 'getup' || def.state === 'collapse') return;
    if (a.t > a.s + a.a) {
      a.hitDone = true;
      // la zone visée n'a pas été atteinte : le coup touche ce qu'il a rencontré (ou rien)
      if (a.fallback) this.resolveHit(att, def, a.fallback.zone, a.fallback.point, a.fallback.name);
      return;
    }
    const pts = att.getStrikePoints(_pts);
    const zones = def.getZones();
    let best = null;
    let bestScore = Infinity;
    for (const sp of pts) {
      for (const [name, z] of Object.entries(zones)) {
        let d;
        if (z.type === 'sphere') d = sp.p.distanceTo(z.c);
        else d = distPointSegment(sp.p, z.a, z.b);
        const reach = z.r + sp.r + 0.03;
        if (d < reach) {
          const zone = name.startsWith('leg') ? 'legs' : name;
          // priorité à la zone visée
          const score = d - reach - (zone === a.m.zone ? 0.35 : 0);
          if (score < bestScore) {
            bestScore = score;
            best = { zone, name, point: sp.p.clone() };
          }
        }
      }
    }
    if (!best) return;
    // ex. uppercut qui frôle le torse en montant : on attend d'atteindre le menton
    if (best.zone !== a.m.zone && !a.fallback) {
      a.fallback = best;
      return;
    }
    if (best.zone !== a.m.zone) return;
    a.hitDone = true;
    this.resolveHit(att, def, best.zone, best.point, best.name);
  }

  resolveHit(att, def, zone, point, zoneName) {
    const a = att.attack;
    const m = a.m;
    _dir.subVectors(def.root.position, att.root.position).setY(0).normalize();
    const flash = (f, txt, kind) => this.hud.flashText(f, txt, kind);

    // --- esquive : un pas de côté évite tout sauf le low kick ; reculer évite tout
    if (def.invuln && (def.dodge?.dir === 'back' || a.id !== 'lowkick')) {
      def.stats.dodges++;
      def.counterUntil = this.time + 0.75; // fenêtre de contre
      this.audio.whoosh(1);
      if (def.isPlayer || att.isPlayer) flash(def, 'ESQUIVE', 'small');
      return;
    }

    let dmg = m.damage * att.attackPower() * (0.9 + Math.random() * 0.2);
    const charged = a.charge > 0.2;
    // contre : frappe lancée juste après une esquive / parade, ou qui cueille l'adversaire en train d'armer
    const intercept = def.state === 'attack' && def.attack && def.attack.t < def.attack.s * 0.85;
    const counter = a.counter || intercept;
    if (counter) dmg *= 1.3;
    if (def.state === 'stunned') dmg *= 1.15;

    // --- défense
    let blocked = def.blocking && def.blockAmt > 0.45;
    let parried = false;
    let checked = false;
    if (blocked) {
      // parade : garde montée au dernier moment (moins de 0,2 s avant l'impact)
      if (!m.special && this.time - def.blockPressTime < 0.2 && m.kind !== 'kick') parried = true;
      const cost = (m.stamina * 0.6 + (charged ? 4 : 0)) / def.attr.defense;
      if (!parried && def.stamina < cost) {
        // garde brisée par la fatigue
        def.stamina = 0;
        blocked = false;
        dmg *= 0.85;
        flash(def, 'GARDE BRISÉE');
      } else if (!parried) {
        def.stamina -= cost;
        // ce qui passe à travers la garde dépend du type de coup
        let through;
        if (zone === 'legs') {
          through = 0.3; // coup de pied « checké » avec le tibia
          checked = true;
        } else if (m.kind === 'kick') through = zone === 'head' ? 0.34 : 0.42;
        else if (m.kind === 'elbow' || m.kind === 'knee') through = 0.35;
        else if (zone === 'body') through = 0.45; // garde haute : le corps reste exposé
        else through = 0.16;
        if (m.special) through *= 1.7;
        if (charged) through *= 1.3;
        dmg *= Math.min(0.9, through / def.attr.defense);
      }
    }
    if (parried) {
      // parade réussie : aucun dégât, l'attaquant est déséquilibré, contre possible
      def.stats.blocked++;
      def.counterUntil = this.time + 0.8;
      att.interruptForHit(0.42);
      att.knockVel.addScaledVector(_dir, -0.6);
      this.audio.block();
      this.hitstop = 0.06;
      flash(def, 'PARADE !');
      def.special = Math.min(100, def.special + 6);
      return;
    }
    if (checked) {
      // le tibia adverse fait mal
      att.hp.legs = Math.max(0, att.hp.legs - 2.5);
      if (def.isPlayer || att.isPlayer) flash(def, 'CHECK !', 'small');
    }
    // le menton : résistance aux coups à la tête
    if (zone === 'head') dmg /= def.attr.chin;
    const power = clamp(dmg / 14, 0.15, 1.6);

    // --- dégâts
    const HP_SCALE = { head: 0.17, body: 0.3, legs: 0.38 };
    def.hp[zone] = Math.max(0, def.hp[zone] - dmg * HP_SCALE[zone]);
    att.stats.landed++;
    att.roundStats.landed++;
    att.unanswered = 0;
    att.stats.damage += dmg;
    att.roundStats.damage += dmg;
    if (!blocked) {
      att.stats.significant++;
      att.roundStats.significant++;
      att.stats[zone]++;
      def.unanswered++;
      def.unansweredTimer = 0;
    } else {
      def.stats.blocked++;
    }
    // jauge d'attaque spéciale : se remplit en touchant (et un peu en encaissant)
    if (!a.special) att.special = Math.min(100, att.special + (blocked ? 2.5 : 6 + dmg * 0.35));
    def.special = Math.min(100, def.special + (blocked ? 1 : 3));
    if (zone === 'head') def.daze += dmg * (blocked ? 0.2 : 0.72);
    if (zone === 'body') def.stamina = Math.max(0, def.stamina - dmg * (blocked ? 0.3 : 1.0));

    // --- réactions
    def.applyHitReaction(zone, a.id, power, blocked);
    def.knockVel.addScaledVector(_dir, (0.25 + dmg * 0.045) * (blocked ? 0.6 : 1));
    if (!blocked) {
      const interrupt = m.interrupts === 'all' || (def.state === 'attack' && def.attack && def.attack.t < def.attack.s);
      // une attaque spéciale lancée ne s'arrête pas sur un petit coup (élan)
      const armored = def.state === 'attack' && def.attack?.m.special && def.attack.t < def.attack.s + def.attack.a && dmg < 14;
      if ((interrupt || def.state !== 'attack') && !armored) def.interruptForHit(0.16 + dmg * 0.014);
    }

    // --- marques et sang
    const local = def.root.worldToLocal(_v.copy(point));
    let side = Math.abs(local.x) > 0.04 ? Math.sign(local.x) : 0;
    if (zone === 'legs') side = zoneName === 'legL' ? 1 : -1;
    const headC = def.headCenter(new THREE.Vector3());
    const height = a.id === 'uppercut' ? 0.32 : clamp(0.5 + (point.y - headC.y) / 0.34, 0.3, 0.7);
    // les coudes ouvrent plus facilement l'arcade
    if (!blocked) def.damageMap.onHit(zone, m.cut ? dmg * 1.6 : dmg, side, height, this.violence);
    const cuts = def.damageMap.cuts.length;
    const bloodFactor = blocked ? 0 : zone === 'head' ? (0.25 + cuts * 0.5 + def.damageMap.headDamage / 120) : 0.12;
    const fxDir = _v2.copy(_dir).multiplyScalar(0.6).add(new THREE.Vector3(0, 0.4, 0));
    this.fx.impact(point, fxDir, power, bloodFactor);

    // --- son, caméra, temps
    if (blocked) this.audio.block();
    else this.audio.impact(power, zone);
    this.hitstop = blocked ? 0.03 : 0.045 + power * 0.04;
    this.cam.shake = Math.max(this.cam.shake, blocked ? 0.02 : 0.04 + power * 0.09);
    this.excitement = Math.min(1, this.excitement + power * 0.25);
    if (!blocked && (dmg >= 12 || a.special)) {
      this.slowmo = a.special ? 0.5 : 0.35;
      this.slowmoScale = 0.3;
      this.audio.roar(0.7);
    }
    if (!blocked && a.counter && (att.isPlayer || def.isPlayer)) flash(att, 'CONTRE !');
    else if (!blocked && charged && (att.isPlayer || def.isPlayer)) flash(att, 'COUP CHARGÉ');

    // --- conséquences
    if (blocked) return;
    const hpHead = def.hp.head;
    if (hpHead <= 0) {
      this.finish(att, def, 'KO');
      return;
    }
    let kd = false;
    let kdPart = 'head';
    if (zone === 'head') {
      // un gros coup propre peut éteindre n'importe qui, surtout un combattant déjà touché
      const chance = dmg >= 11 ? (0.01 + (1 - hpHead / 100) * 0.3) * (dmg / 14) + (counter ? 0.05 : 0) + (a.special ? 0.12 : 0) : 0;
      if (Math.random() < chance || def.daze > 105 || (def.state === 'stunned' && dmg >= 10 && hpHead < 60 && Math.random() < 0.15)) kd = true;
    } else if (zone === 'body' && def.hp.body <= 0) {
      kd = true;
      kdPart = 'chest';
      def.hp.body = 25;
    } else if (zone === 'legs' && def.hp.legs <= 0) {
      kd = true;
      kdPart = 'thighL';
      def.hp.legs = 25;
    }
    // l'arbitre arrête le combat : trop de coups sans répondre
    const tko = def.unanswered >= 18 || (def.unanswered >= 10 && def.state === 'stunned' && hpHead < 40);
    if (tko) {
      this.finish(att, def, 'TKO');
      return;
    }
    if (kd) {
      def.knockdownsTaken++;
      this.knockdown(att, def, power, kdPart);
      if (def.knockdownsTaken >= 3) this.finish(att, def, 'TKO');
    } else if (zone === 'head' && def.daze > 55 && def.state !== 'stunned') {
      def.stun(2.0 + def.daze / 40);
      this.hud.flashText(def, 'SONNÉ !');
      this.audio.roar(0.6);
    }
  }

  /** Comment le combattant tombe, selon le dernier coup reçu. */
  fallStyle(att, def) {
    const id = att.attack?.id || 'cross';
    const side = Math.random() < 0.5 ? -1 : 1;
    if (id === 'lowkick') return { dir: 'side', side: -1, part: 'thighL', push: 1.2 };
    if (id === 'bodykick' || id === 'bodyhook' || id === 'knee' || id === 'spinkick') return { dir: 'front', side, part: 'chest', push: 1.5 };
    if (id === 'hook' || id === 'highkick' || id === 'elbow' || id === 'haymaker' || id === 'overhand') {
      return { dir: 'side', side: id === 'highkick' ? -1 : 1, part: 'head', push: 2.5 };
    }
    // direct, uppercut, genou volant, superman : chute en arrière
    return { dir: 'back', side: side * 0.3, part: 'head', push: 3 };
  }

  knockdown(att, def, power, part) {
    att.stats.knockdowns++;
    att.roundStats.knockdowns++;
    def.attack = null;
    def.queued = null;
    _dir.subVectors(def.root.position, att.root.position).setY(0).normalize();
    const how = this.fallStyle(att, def);
    def.beginCollapse({
      kind: 'kd', impulse: _v.copy(_dir).multiplyScalar(how.push + power * 2).setY(0.5),
      part: how.part === 'head' ? part : how.part, dir: how.dir, side: how.side, damping: 0.5,
    });
    def.getupAt = 2.4 + (1 - def.hp.head / 100) * 2.5;
    this.downFighter = def;
    this.phase = 'knockdown';
    this.phaseTime = 0;
    this.referee.refAction = 'separate';
    this.slowmo = 0.8;
    this.slowmoScale = 0.3;
    this.cam.shake = 0.25;
    this.excitement = 1;
    this.audio.roar(1.2);
    this.hud.announce('KNOCKDOWN !', 1.5);
  }

  /** Attaque spéciale déclenchée : annonce et ralenti. */
  onSpecial(f, m) {
    this.hud.flashText(f, m.label.toUpperCase() + ' !', 'special');
    this.audio.roar(0.5);
    this.excitement = Math.min(1, this.excitement + 0.3);
  }

  /** Empêche les combattants de se traverser et de sortir de la cage. */
  separate() {
    const fs = [this.player, this.enemy, this.referee];
    for (let i = 0; i < fs.length; i++) {
      for (let j = i + 1; j < fs.length; j++) {
        const a = fs[i];
        const b = fs[j];
        if (a.ragdoll.active || b.ragdoll.active) continue;
        const dx = b.root.position.x - a.root.position.x;
        const dz = b.root.position.z - a.root.position.z;
        const d = Math.hypot(dx, dz);
        // 0,6 m : distance de clinch (coudes, genoux)
        const min = a.isReferee || b.isReferee ? 0.7 : 0.6;
        if (d < min && d > 1e-4) {
          const push = (min - d) / 2;
          a.root.position.x -= (dx / d) * push;
          a.root.position.z -= (dz / d) * push;
          b.root.position.x += (dx / d) * push;
          b.root.position.z += (dz / d) * push;
        }
      }
    }
    for (const f of fs) {
      if (f.ragdoll.active) continue;
      const p = f.root.position;
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const nx = Math.cos(ang);
        const nz = Math.sin(ang);
        const lim = CAGE_APOTHEM - 0.4;
        const dd = p.x * nx + p.z * nz;
        if (dd > lim) {
          p.x -= nx * (dd - lim);
          p.z -= nz * (dd - lim);
        }
      }
    }
  }

  updateReferee() {
    const R = this.referee;
    const P = this.player;
    const E = this.enemy;
    const mid = _v.addVectors(P.root.position, E.root.position).multiplyScalar(0.5);
    let target;
    if (this.phase === 'knockdown' && this.downFighter) {
      // se place entre les deux
      const down = this.downFighter;
      target = _v2.lerpVectors(down.root.position, down.opponent.root.position, 0.45);
      if (down.ragdoll.active) down.ragdoll.pelvisPosition(_dir).setY(0);
      R.lookTarget.copy(down.ragdoll.active ? _dir : down.root.position);
    } else if (this.phase === 'stoppage' && this.result) {
      const L = this.result.loser;
      target = _v2.copy(L.root.position);
      if (L.ragdoll.active) L.ragdoll.pelvisPosition(target).setY(0);
      _dir.subVectors(this.result.winner.root.position, target).setY(0).normalize();
      target.addScaledVector(_dir, 0.8);
      R.lookTarget.copy(this.result.winner.root.position);
    } else {
      // à distance, du côté opposé à la caméra
      const ax = _dir.subVectors(E.root.position, P.root.position).setY(0).normalize();
      const L = new THREE.Vector3(ax.z, 0, -ax.x);
      target = _v2.copy(mid).addScaledVector(L, 2.3);
      R.lookTarget.copy(mid);
    }
    // limite dans la cage
    const r = Math.hypot(target.x, target.z);
    if (r > CAGE_APOTHEM - 0.6) target.multiplyScalar((CAGE_APOTHEM - 0.6) / r);
    const dx = target.x - R.root.position.x;
    const dz = target.z - R.root.position.z;
    const d = Math.hypot(dx, dz);
    // conversion en entrée locale (le référentiel suit lookTarget)
    const yaw = R.yaw;
    const fwd = Math.sin(yaw) * dx + Math.cos(yaw) * dz;
    const left = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
    const k = d > 0.25 ? 1 / Math.max(d, 0.6) : 0;
    R.input.fwd = clamp(fwd * k, -1, 1);
    R.input.side = clamp(left * k, -1, 1);
  }

  // ------------------------------------------------------------------ caméra
  updateCamera(dt) {
    dt = Math.max(0, dt);
    const c = this.cam;
    if (c.mode === 'free') return;
    const cam = this.camera;
    if (c.mode !== 'tv' && Math.abs(cam.fov - 40) > 0.05) {
      c.fov = 40;
      cam.fov = 40;
      cam.updateProjectionMatrix();
    }
    const P = this.player;
    const E = this.enemy;
    const pp = P.ragdoll.active ? P.ragdoll.pelvisPosition(new THREE.Vector3()).setY(0) : P.root.position;
    const ep = E.ragdoll.active ? E.ragdoll.pelvisPosition(new THREE.Vector3()).setY(0) : E.root.position;
    const mid = new THREE.Vector3().addVectors(pp, ep).multiplyScalar(0.5);
    const axis = new THREE.Vector3().subVectors(ep, pp).setY(0);
    const sep = axis.length();
    if (sep > 1e-3) axis.divideScalar(sep);
    else axis.set(1, 0, 0);
    // regard perpendiculaire à l'axe : le joueur reste à gauche de l'écran
    const look = new THREE.Vector3(axis.z, 0, -axis.x);
    let targetPos;
    let targetLook;
    let k = 2.6;
    if (c.mode === 'ko' && this.result) {
      c.koTime += dt;
      const L = this.result.loser;
      const head = L.headCenter(new THREE.Vector3());
      const ang = c.koTime * 0.25 + 0.6;
      targetPos = new THREE.Vector3(head.x + Math.cos(ang) * 1.7, Math.max(0.5, head.y + 0.65), head.z + Math.sin(ang) * 1.7);
      this.keepInside(targetPos, head);
      targetLook = head;
      k = c.koTime < 0.2 ? 30 : 3;
    } else if (c.mode === 'menu') {
      const ang = this.time * 0.08;
      targetPos = new THREE.Vector3(Math.sin(ang) * 6.2, 2.3, Math.cos(ang) * 6.2);
      targetLook = new THREE.Vector3(0, 1.1, 0);
      k = 2;
    } else if (c.mode === 'intro') {
      const t = Math.min(this.phaseTime, 4);
      const ang = -0.9 + t * 0.35;
      targetPos = new THREE.Vector3(Math.sin(ang) * 3.7, 1.9 + t * 0.15, Math.cos(ang) * 3.7);
      targetLook = new THREE.Vector3(0, 1.2, 0);
      k = this.phaseTime < 0.1 ? 50 : 3;
    } else {
      // caméra dans la cage, au plus près, en cadrant les deux combattants en entier
      const r = this.tvFraming(mid, look, sep, dt);
      targetPos = r.pos;
      targetLook = r.look;
      k = 4;
    }
    const f = 1 - Math.exp(-k * dt);
    c.pos.lerp(targetPos, f);
    c.look.lerp(targetLook, Math.min(1, f * 1.6));
    cam.position.copy(c.pos);
    if (c.shake > 0.001) {
      cam.position.x += (Math.random() - 0.5) * c.shake;
      cam.position.y += (Math.random() - 0.5) * c.shake;
      cam.position.z += (Math.random() - 0.5) * c.shake;
      c.shake *= Math.exp(-8 * dt);
    }
    cam.lookAt(c.look);
    // effets écran : rouge quand le joueur est en danger, désaturation sur KO
    const danger = clamp(1 - P.hp.head / 35, 0, 1);
    this.vignette.uniforms.redPulse.value = danger * (0.5 + 0.5 * Math.sin(this.time * 6));
    this.vignette.uniforms.desat.value = c.mode === 'ko' ? Math.min(0.45, c.koTime * 0.3) : P.state === 'stunned' ? 0.25 : 0;
  }

  /** Distance maximale au centre (dans la direction p) pour rester dans la cage. */
  insideMargin(p) {
    let worst = -Infinity;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      worst = Math.max(worst, p.x * Math.cos(a) + p.z * Math.sin(a));
    }
    return CAGE_APOTHEM - 0.35 - worst; // > 0 : dedans
  }

  /** Ramène un point de caméra à l'intérieur de la cage (le long de la ligne vers la cible). */
  keepInside(pos, target) {
    if (this.insideMargin(pos) >= 0) return pos;
    let lo = 0;
    let hi = 1;
    const p = new THREE.Vector3();
    for (let i = 0; i < 14; i++) {
      const m = (lo + hi) / 2;
      p.lerpVectors(target, pos, m);
      if (this.insideMargin(p) >= 0) lo = m;
      else hi = m;
    }
    return pos.lerpVectors(target, pos, lo);
  }

  /**
   * Vue TV rapprochée : distance minimale pour voir les deux combattants de la tête aux pieds,
   * en tournant autour d'eux (sans jamais inverser les côtés) plutôt que de sortir de la cage.
   */
  tvFraming(mid, look, sep, dt) {
    const c = this.cam;
    const cam = this.camera;
    const baseFov = 40;
    const tanV = Math.tan(THREE.MathUtils.degToRad(baseFov) / 2);
    const H = 2.2; // hauteur à cadrer (du sol au-dessus des têtes)
    const W = sep + 1.5; // largeur : les deux corps + les frappes
    const need = Math.max(H / 2 / tanV, W / 2 / (tanV * cam.aspect)) + 0.25;
    const camH = 1.3;
    const lookY = 1.0;
    // choix de l'angle : le plus proche de la vue de profil qui tient dans la cage
    const tryAng = (ang) => {
      const d = look.clone().applyAxisAngle(_yAxis, ang);
      return mid.clone().addScaledVector(d, -need);
    };
    let bestAng = 0;
    let bestMargin = -Infinity;
    for (const ang of [0, 0.2, -0.2, 0.4, -0.4, 0.6, -0.6, 0.8, -0.8, 1.0, -1.0]) {
      const m = this.insideMargin(tryAng(ang));
      if (m >= 0) {
        bestAng = ang;
        bestMargin = m;
        break;
      }
      if (m > bestMargin) {
        bestMargin = m;
        bestAng = ang;
      }
    }
    c.ang += (bestAng - c.ang) * (1 - Math.exp(-2.5 * dt));
    const pos = tryAng(c.ang);
    pos.y = camH;
    const target = new THREE.Vector3(mid.x, lookY, mid.z);
    this.keepInside(pos, target);
    // si la caméra a dû se rapprocher : on élargit l'angle de vue
    const dist = Math.max(0.8, Math.hypot(pos.x - mid.x, pos.z - mid.z) - 0.25);
    const fovNeed = THREE.MathUtils.radToDeg(2 * Math.atan(Math.max(H / 2 / dist, W / 2 / dist / cam.aspect)));
    const fov = clamp(Math.max(baseFov, fovNeed), baseFov, 75);
    c.fov += (fov - c.fov) * (1 - Math.exp(-4 * dt));
    if (Math.abs(cam.fov - c.fov) > 0.05) {
      cam.fov = c.fov;
      cam.updateProjectionMatrix();
    }
    return { pos, look: target };
  }

  /** Si la machine n'arrive pas à suivre en qualité haute, on coupe le SSAO puis on baisse la résolution. */
  adaptQuality(dt) {
    if (!this.ssao && this.adaptStage === 2) return;
    this.warm = (this.warm || 0) + dt;
    if (this.warm < 5) return; // ignore la compilation des shaders au démarrage
    this.perfTime = (this.perfTime || 0) + dt;
    this.perfFrames = (this.perfFrames || 0) + 1;
    if (this.perfTime < 3) return;
    const fps = this.perfFrames / this.perfTime;
    this.perfTime = 0;
    this.perfFrames = 0;
    if (fps > 45 || params.has('norender')) return;
    if (this.ssao && this.ssao.enabled) {
      this.ssao.enabled = false;
      console.info('[qualité] SSAO désactivé automatiquement (' + fps.toFixed(0) + ' FPS)');
    } else if (!this.adaptStage) {
      this.adaptStage = 2;
      this.renderer.setPixelRatio(Math.max(0.6, this.renderer.getPixelRatio() * 0.75));
      this.resize();
      console.info('[qualité] résolution réduite automatiquement');
    }
  }

  dispose() {
    this.composer.dispose?.();
    this.scene.traverse((o) => {
      o.geometry?.dispose?.();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) {
        for (const v of Object.values(m)) if (v && v.isTexture) v.dispose();
        m.dispose();
      }
    });
    for (const f of [this.player, this.enemy, this.referee]) f.damageMap.texture.dispose();
    this.scene.environment?.dispose?.();
  }

  render() {
    if (params.has('norender')) return;
    this.composer.render();
  }
}

export { MOVES };
