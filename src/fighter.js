import * as THREE from 'three';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { makeChain, solveTwoBone, setWorldQuat } from './ik.js';
import { DamageMap, createFighterMaterial, prepareGeometry } from './damage.js';
import { MOVES } from './moves.js';

// ---------------------------------------------------------------------------
// Combattant : modèle skinné Xbot animé 100 % en procédural (os + IK).
// Repère local du combattant : +Z = vers l'adversaire, +X = gauche du combattant, +Y = haut.
// Garde orthodoxe : main/pied gauche devant.
// ---------------------------------------------------------------------------

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeIn = (t) => t * t * (0.4 + 0.6 * t);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const smooth = (t) => t * t * (3 - 2 * t);
function dampAngle(a, b, k, dt) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * (1 - Math.exp(-k * dt));
}

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _yAxis = new THREE.Vector3(0, 1, 0);

// Postures de base (repère local)
const GUARD_L = V(0.12, 1.42, 0.3);
const GUARD_R = V(-0.1, 1.45, 0.17);
const BLOCK_L = V(0.085, 1.53, 0.2);
const BLOCK_R = V(-0.085, 1.53, 0.18);
const POLE_L = V(0.55, -1, -0.35).normalize();
const POLE_R = V(-0.55, -1, -0.35).normalize();
const STANCE_L = V(0.13, 0, 0.21);
const STANCE_R = V(-0.14, 0, -0.23);
const ANKLE_H = 0.085;

export class Fighter {
  constructor(game, template, opts) {
    this.game = game;
    this.name = opts.name;
    this.isReferee = !!opts.referee;
    this.isPlayer = !!opts.isPlayer;
    this.root = new THREE.Group();
    this.model = skClone(template);
    this.root.add(this.model);
    this.bones = {};
    this.model.traverse((o) => {
      if (o.isBone) this.bones[o.name.replace(/^mixamorig:?/, '')] = o;
    });
    const B = this.bones;
    this.armature = B.Hips.parent;
    this.hipsRest = B.Hips.position.clone();

    // Matériau : couleurs par région + texture de dégâts peinte
    this.damageMap = new DamageMap();
    const colors = this.isReferee
      ? [opts.skin, 0x111114, 0x2b3a55, 0x111114]
      : [opts.skin, opts.shorts, opts.skin, opts.skin];
    this.material = createFighterMaterial(colors, this.damageMap.texture);
    this.model.traverse((o) => {
      if (o.isSkinnedMesh) {
        prepareGeometry(o.geometry);
        o.material = this.material;
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
      }
    });

    // Doigts repliés (poing)
    for (const [n, bone] of Object.entries(B)) {
      const m = n.match(/^(Left|Right)Hand(Index|Middle|Ring|Pinky|Thumb)(\d)$/);
      if (!m) continue;
      const s = m[1] === 'Left' ? -1 : 1;
      if (m[2] === 'Thumb') bone.quaternion.setFromEuler(new THREE.Euler(0.3, -s * 0.4, s * 0.5));
      else if (m[3] !== '4') bone.quaternion.setFromAxisAngle(V(0, 0, 1), s * (this.isReferee ? 0.35 : 1.35));
    }

    if (!this.isReferee) this.addGloves(opts.gloves ?? 0x161616, opts.shorts);

    this.root.updateMatrixWorld(true);
    this.armL = makeChain(B.LeftArm, B.LeftForeArm, B.LeftHand, V(0, 0, 1));
    this.armR = makeChain(B.RightArm, B.RightForeArm, B.RightHand, V(0, 0, 1));
    this.legL = makeChain(B.LeftUpLeg, B.LeftLeg, B.LeftFoot, V(0, 0, -1));
    this.legR = makeChain(B.RightUpLeg, B.RightLeg, B.RightFoot, V(0, 0, -1));

    this.opponent = null;
    this.lookTarget = new THREE.Vector3();
    this.yaw = 0;
    this.moveVel = new THREE.Vector3();
    this.knockVel = new THREE.Vector3();
    this.input = { fwd: 0, side: 0, block: false };
    this.resetFight();

    // pieds
    this.feet = [
      { stance: STANCE_L, yaw: -0.2, planted: new THREE.Vector3(), pos: new THREE.Vector3(), stepping: false, from: new THREE.Vector3(), to: new THREE.Vector3(), t: 0, dur: 0.18, chain: this.legL, bone: B.LeftFoot, side: 1 },
      { stance: STANCE_R, yaw: -0.75, planted: new THREE.Vector3(), pos: new THREE.Vector3(), stepping: false, from: new THREE.Vector3(), to: new THREE.Vector3(), t: 0, dur: 0.18, chain: this.legR, bone: B.RightFoot, side: -1 },
    ];
    if (this.isReferee) {
      this.feet[0].stance = V(0.12, 0, 0.0);
      this.feet[1].stance = V(-0.12, 0, 0.0);
      this.feet[0].yaw = 0.15;
      this.feet[1].yaw = -0.15;
    }

    // paramètres de pose lissés
    this.p = {
      crouch: 0.09, hipsYaw: -0.42, spineYaw: 0.12, leanX: 0.08, leanZ: 0, shiftX: 0, shiftZ: 0,
      headPitch: 0.12, headYaw: 0, headRoll: 0, raiseL: 0, raiseR: 0,
      handL: GUARD_L.clone(), handR: GUARD_R.clone(), poleL: POLE_L.clone(), poleR: POLE_R.clone(),
    };
    this.react = { pitch: 0, vpitch: 0, yaw: 0, vyaw: 0, roll: 0, vroll: 0, fold: 0, vfold: 0, buckle: 0, vbuckle: 0 };
    this.ragdoll = null;
    this.snapshot = null;
  }

  addGloves(color, accent) {
    const gm = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.05 });
    const am = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.5 });
    const geo = new THREE.SphereGeometry(1, 20, 14);
    const cuffGeo = new THREE.CylinderGeometry(0.047, 0.05, 0.07, 16);
    for (const side of ['Left', 'Right']) {
      const s = side === 'Left' ? 1 : -1;
      const hand = this.bones[side + 'Hand'];
      const g = new THREE.Group();
      g.scale.setScalar(100); // os à l'échelle 0.01
      const fist = new THREE.Mesh(geo, gm);
      fist.scale.set(0.068, 0.048, 0.054);
      fist.position.set(s * 0.065, -0.012, 0.004);
      const cuff = new THREE.Mesh(cuffGeo, am);
      cuff.rotation.z = Math.PI / 2;
      cuff.position.set(s * 0.005, 0, 0);
      for (const m of [fist, cuff]) {
        m.castShadow = true;
        g.add(m);
      }
      hand.add(g);
    }
  }

  resetFight() {
    this.hp = { head: 100, body: 100, legs: 100 };
    this.stamina = 100;
    this.maxStamina = 100;
    this.daze = 0;
    this.state = 'idle';
    this.stateTime = 0;
    this.attack = null;
    this.queued = null;
    this.queueTime = 0;
    this.blocking = false;
    this.blockAmt = 0;
    this.dodge = null;
    this.dodgeCooldown = 0;
    this.hitTimer = 0;
    this.stunTimer = 0;
    this.invuln = false;
    this.unanswered = 0;
    this.unansweredTimer = 0;
    this.knockdownsTaken = 0;
    this.attackSerial = 0;
    this.lastAttackTime = -10;
    this.sweat = 0;
    this.flash = 0;
    this.bleedTimer = 0;
    this.stats = {
      thrown: 0, landed: 0, significant: 0, head: 0, body: 0, legs: 0, blocked: 0,
      knockdowns: 0, damage: 0, dodges: 0, forwardTime: 0,
    };
    this.roundStats = null;
    this.damageMap?.reset();
    this.t = Math.random() * 10;
  }

  // ------------------------------------------------------------------ helpers
  get forward() {
    return _v1.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  canAct() {
    return this.state === 'idle';
  }

  staminaFactor() {
    return 0.62 + 0.38 * clamp(this.stamina / 40, 0, 1);
  }

  legFactor() {
    return 0.5 + 0.5 * clamp(this.hp.legs / 100, 0, 1);
  }

  setState(s) {
    this.state = s;
    this.stateTime = 0;
  }

  /** Place le combattant (début de round). */
  placeAt(x, z, yaw) {
    this.root.position.set(x, 0, z);
    this.yaw = yaw;
    this.root.rotation.set(0, yaw, 0);
    this.root.updateMatrixWorld(true);
    for (const f of this.feet) {
      f.planted.copy(f.stance).setY(ANKLE_H);
      this.root.localToWorld(f.planted);
      f.pos.copy(f.planted);
      f.stepping = false;
    }
    this.moveVel.set(0, 0, 0);
    this.knockVel.set(0, 0, 0);
  }

  // ------------------------------------------------------------------ actions
  requestAttack(id) {
    if (this.isReferee) return;
    if (this.state === 'idle') {
      this.startAttack(id);
    } else if (this.state === 'attack' && this.attack) {
      // tampon pour enchaîner
      this.queued = id;
      this.queueTime = 0.35;
    }
  }

  startAttack(id) {
    const m = MOVES[id];
    const speed = this.staminaFactor() * (this.state === 'stunned' ? 0.8 : 1);
    this.attack = {
      id, m, t: 0, speed,
      s: m.startup / speed, a: m.active / speed, r: m.recovery / speed,
      hitDone: false, power: this.staminaFactor(), serial: ++this.attackSerial,
      footStart: null, target: new THREE.Vector3(), result: null,
    };
    this.stamina = Math.max(0, this.stamina - m.stamina);
    this.lastAttackTime = this.game.time;
    this.stats.thrown++;
    if (this.roundStats) this.roundStats.thrown++;
    this.setState('attack');
    this.blocking = false;
    if (m.kind === 'kick') {
      const f = this.feet[1];
      this.attack.footStart = this.root.worldToLocal(f.pos.clone());
      f.stepping = false;
    }
    this.game.audio?.whoosh(m.kind === 'kick' ? 0.8 : 0.5);
  }

  requestDodge(dir) {
    if (this.isReferee || this.state !== 'idle' || this.dodgeCooldown > 0 || this.stamina < 6) return;
    this.stamina -= 7;
    this.dodge = { dir, t: 0, dur: 0.42 };
    this.dodgeCooldown = 0.6;
    this.setState('dodge');
  }

  // ------------------------------------------------------------------ dégâts / réactions
  /** Réaction physique d'un coup (secousse de la tête, flexion du corps...). */
  applyHitReaction(zone, moveId, power, blocked) {
    const r = this.react;
    const k = blocked ? 0.35 : 1;
    if (zone === 'head') {
      if (moveId === 'uppercut') r.vpitch -= 9 * power * k;
      else if (moveId === 'highkick') {
        r.vyaw -= 9 * power * k;
        r.vroll += 7 * power * k;
      } else {
        r.vpitch -= 7 * power * k;
        r.vyaw += (Math.random() - 0.5) * 4 * power * k;
      }
    } else if (zone === 'body') {
      r.vfold += 7 * power * k;
      r.vroll += 3 * power * k;
    } else {
      r.vbuckle += 8 * power * k;
    }
    this.flash = blocked ? 0 : Math.min(1, 0.4 + power * 0.4);
  }

  interruptForHit(duration) {
    if (this.state === 'down' || this.state === 'ko' || this.state === 'getup') return;
    if (this.state === 'stunned') {
      this.stunTimer = Math.max(this.stunTimer, duration);
      return;
    }
    this.attack = null;
    this.queued = null;
    this.hitTimer = duration;
    this.setState('hit');
  }

  stun(duration) {
    this.attack = null;
    this.queued = null;
    this.stunTimer = duration;
    this.setState('stunned');
  }

  // ------------------------------------------------------------------ mise à jour
  update(dt) {
    this.t += dt;
    this.stateTime += dt;
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    this.flash = Math.max(0, this.flash - dt * 4);
    this.material.userData.uniforms.flash.value = this.flash;
    this.material.userData.uniforms.sweat.value = this.sweat;

    if (!this.isReferee) this.updateVitals(dt);

    switch (this.state) {
      case 'idle':
        this.blocking = this.input.block && this.stamina > 1;
        break;
      case 'attack': {
        const a = this.attack;
        a.t += dt;
        this.queueTime -= dt;
        if (a.t >= a.s + a.a + a.r * 0.55 && this.queued && this.queueTime > 0) {
          const q = this.queued;
          this.queued = null;
          this.setState('idle');
          this.startAttack(q);
        } else if (a.t >= a.s + a.a + a.r) {
          this.attack = null;
          this.setState('idle');
        }
        break;
      }
      case 'dodge':
        this.dodge.t += dt;
        this.invuln = this.dodge.t > 0.03 && this.dodge.t < 0.34;
        if (this.dodge.t >= this.dodge.dur) {
          this.invuln = false;
          this.dodge = null;
          this.setState('idle');
        }
        break;
      case 'hit':
        this.hitTimer -= dt;
        if (this.hitTimer <= 0) this.setState('idle');
        break;
      case 'stunned':
        this.stunTimer -= dt;
        this.blocking = this.input.block && this.stamina > 1;
        if (this.stunTimer <= 0) this.setState('idle');
        break;
      default:
        break;
    }
    if (this.state !== 'idle' && this.state !== 'stunned') this.blocking = false;
    this.blockAmt = damp(this.blockAmt, this.blocking ? 1 : 0, 18, dt);

    this.updateMovement(dt);
    this.updateReact(dt);

    if (this.ragdoll && this.ragdoll.active) {
      this.ragdoll.applyToBones();
    } else if (this.state === 'getup') {
      this.pose(dt);
      this.blendFromSnapshot();
    } else {
      this.pose(dt);
    }
    this.damageMap.update();
  }

  updateVitals(dt) {
    const attacking = this.state === 'attack' || this.game.time - this.lastAttackTime < 0.5;
    let regen = attacking ? 2 : this.blocking ? 5 : 13;
    if (this.state === 'down' || this.state === 'ko') regen = 4;
    this.maxStamina = clamp(55 + 0.45 * this.hp.body, 40, 100);
    this.stamina = Math.min(this.maxStamina, this.stamina + regen * dt);
    this.daze = Math.max(0, this.daze - dt * 7);
    this.unansweredTimer += dt;
    if (this.unansweredTimer > 1.5 && this.unanswered > 0) {
      this.unanswered--;
      this.unansweredTimer = 0;
    }
    this.sweat = Math.min(1, this.sweat + dt * 0.006);
    // les coupures saignent
    const cuts = this.damageMap.cuts.length;
    if (cuts && this.game.violence !== 'off') {
      this.bleedTimer -= dt;
      if (this.bleedTimer <= 0) {
        this.bleedTimer = 1.6 / cuts;
        this.damageMap.bleed(this.game.violence === 'full' ? 1 : 0.5);
        const head = this.headCenter(_v3);
        this.game.fx?.drip(head, this.game.violence);
      }
    }
  }

  updateMovement(dt) {
    const opp = this.opponent;
    const root = this.root;
    const grounded = this.state === 'down' || this.state === 'ko' || this.state === 'getup';
    if (!grounded) {
      const target = opp ? opp.root.position : this.lookTarget;
      const dx = target.x - root.position.x;
      const dz = target.z - root.position.z;
      if (dx * dx + dz * dz > 0.0001) {
        const turnK = this.state === 'stunned' ? 3 : this.state === 'attack' ? 9 : 12;
        this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), turnK, dt);
      }
    }
    root.rotation.set(0, this.yaw, 0);

    const fwd = _v1.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const left = _v2.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    let f = this.input.fwd;
    let s = this.input.side;
    const len = Math.hypot(f, s);
    if (len > 1) {
      f /= len;
      s /= len;
    }
    let speed = (f > 0.1 ? 2.1 : 1.85) * this.legFactor() * (0.75 + 0.25 * this.staminaFactor());
    if (this.isReferee) speed = 2.4;
    let mult = 1;
    switch (this.state) {
      case 'attack': mult = 0.2; break;
      case 'hit': mult = 0.2; break;
      case 'stunned': mult = 0.4; break;
      case 'dodge': case 'down': case 'ko': case 'getup': mult = 0; break;
      default: mult = this.blocking ? 0.5 : 1;
    }
    const desired = _v3.set(0, 0, 0).addScaledVector(fwd, f * speed * mult).addScaledVector(left, s * speed * mult);
    if (this.state === 'stunned') {
      desired.addScaledVector(left, Math.sin(this.t * 2.3) * 0.5).addScaledVector(fwd, Math.sin(this.t * 1.3) * 0.3);
    }
    this.moveVel.x = damp(this.moveVel.x, desired.x, 10, dt);
    this.moveVel.z = damp(this.moveVel.z, desired.z, 10, dt);
    if (f > 0.3 && mult > 0) this.stats.forwardTime += dt;
    if (this.roundStats && f > 0.3 && mult > 0) this.roundStats.forwardTime += dt;

    // élan des frappes / esquives
    if (this.state === 'attack') {
      const a = this.attack;
      const ext0 = a.s * 0.45;
      if (a.t > ext0 && a.t < a.s + a.a) root.position.addScaledVector(fwd, (a.m.lunge / (a.s - ext0 + a.a)) * dt);
    }
    if (this.state === 'dodge') {
      const d = this.dodge;
      const sp = d.t < d.dur * 0.6 ? 1 : 0.2;
      if (d.dir === 'back') root.position.addScaledVector(fwd, -1.6 * sp * dt);
      else if (d.dir === 'left') root.position.addScaledVector(left, 1.1 * sp * dt);
      else if (d.dir === 'right') root.position.addScaledVector(left, -1.1 * sp * dt);
    }
    root.position.addScaledVector(this.moveVel, dt).addScaledVector(this.knockVel, dt);
    this.knockVel.multiplyScalar(Math.exp(-6 * dt));
    root.position.y = 0;
  }

  updateReact(dt) {
    const r = this.react;
    const spring = (x, v, k, c) => {
      const a = -k * r[x] - c * r[v];
      r[v] += a * dt;
      r[x] += r[v] * dt;
    };
    spring('pitch', 'vpitch', 140, 13);
    spring('yaw', 'vyaw', 140, 13);
    spring('roll', 'vroll', 120, 12);
    spring('fold', 'vfold', 110, 12);
    spring('buckle', 'vbuckle', 100, 11);
  }

  // ------------------------------------------------------------------ zones de frappe
  headCenter(out) {
    return this.bones.Head.localToWorld(out.set(0, 8, 2.5));
  }

  /** Zones du corps pour les collisions : sphère (tête) et capsules (corps, jambes). */
  getZones() {
    const B = this.bones;
    if (!this._zones) {
      this._zones = {
        head: { type: 'sphere', c: new THREE.Vector3(), r: 0.12 },
        body: { type: 'capsule', a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.17 },
        legL: { type: 'capsule', a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.1 },
        legR: { type: 'capsule', a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.1 },
      };
    }
    const z = this._zones;
    this.headCenter(z.head.c);
    B.Hips.localToWorld(z.body.a.set(0, 12, 0));
    B.Spine2.localToWorld(z.body.b.set(0, 12, 2));
    B.LeftUpLeg.getWorldPosition(z.legL.a);
    B.LeftLeg.localToWorld(z.legL.b.set(0, -12, 0));
    B.RightUpLeg.getWorldPosition(z.legR.a);
    B.RightLeg.localToWorld(z.legR.b.set(0, -12, 0));
    return z;
  }

  /** Points de frappe actifs (poing ou tibia/pied). */
  getStrikePoints(out) {
    const a = this.attack;
    out.length = 0;
    if (!a) return out;
    const B = this.bones;
    if (a.m.kind === 'punch') {
      const s = a.m.limb === 'L' ? 1 : -1;
      const hand = a.m.limb === 'L' ? B.LeftHand : B.RightHand;
      out.push({ p: hand.localToWorld(new THREE.Vector3(s * 7, -1, 0)), r: 0.065 });
    } else {
      out.push({ p: B.RightFoot.getWorldPosition(new THREE.Vector3()), r: 0.08 });
      out.push({ p: B.RightLeg.localToWorld(new THREE.Vector3(0, -30, 0)), r: 0.08 });
    }
    return out;
  }

  /** Point visé sur l'adversaire pour la frappe en cours (monde). */
  computeTarget(out) {
    const opp = this.opponent;
    const a = this.attack;
    const z = opp.getZones();
    const m = a.m;
    if (m.zone === 'head') {
      out.copy(z.head.c);
      if (a.id === 'uppercut') out.y -= 0.06;
    } else if (m.zone === 'body') {
      out.lerpVectors(z.body.a, z.body.b, 0.45);
      // côté droit de l'adversaire (foie) pour un crochet du bras avant
      out.addScaledVector(_v2.set(-Math.cos(opp.yaw), 0, Math.sin(opp.yaw)), 0.07);
    } else {
      // cuisse avant de l'adversaire
      out.lerpVectors(z.legL.a, z.legL.b, 0.45);
    }
    return out;
  }

  // ------------------------------------------------------------------ animation procédurale
  pose(dt) {
    const B = this.bones;
    const P = this.p;
    const st = this.state;
    const ref = this.isReferee;
    const fatigue = ref ? 0 : 1 - clamp(this.stamina / 35, 0, 1);

    // --- cibles de base
    let crouch = ref ? 0.0 : 0.09;
    let hipsYaw = ref ? 0 : -0.42;
    let spineYaw = ref ? 0 : 0.12;
    let leanX = ref ? 0.02 : 0.08 + fatigue * 0.1;
    let leanZ = 0;
    let shiftX = 0;
    let shiftZ = 0;
    let headPitch = ref ? 0.05 : 0.12;
    let headYaw = 0;
    let headRoll = 0;
    let raiseL = 0;
    let raiseR = 0;
    const handL = _hL.copy(GUARD_L);
    const handR = _hR.copy(GUARD_R);
    const poleL = _pL.copy(POLE_L);
    const poleR = _pR.copy(POLE_R);
    let kickFoot = null;
    let k = 12; // vitesse de lissage
    let worldHandL = false;
    let worldHandR = false;
    let exactL = false;
    let exactR = false;

    // respiration / rebond
    const bounce = ref ? 0 : Math.sin(this.t * Math.PI * 2 * 1.5) * (0.01 + fatigue * 0.012);
    crouch += bounce;
    if (!ref) {
      handL.y -= fatigue * 0.12;
      handR.y -= fatigue * 0.1;
      const sw = Math.sin(this.t * 1.1) * 0.04;
      handL.x += sw * 0.3;
      handR.y += sw * 0.3;
      hipsYaw += Math.sin(this.t * 0.9) * 0.04;
    }

    if (ref) {
      handL.set(0.24, 0.95, 0.02);
      handR.set(-0.24, 0.95, 0.02);
      poleL.set(0.2, 0, -1);
      poleR.set(-0.2, 0, -1);
      if (this.refAction === 'stop') {
        // l'arbitre arrête le combat : bras croisés au-dessus de la tête
        const w = Math.sin(this.t * 8) * 0.12;
        handL.set(0.1 + w, 1.95, 0.25);
        handR.set(-0.1 - w, 1.95, 0.25);
        poleL.set(1, 0, 0);
        poleR.set(-1, 0, 0);
      } else if (this.refAction === 'separate') {
        handL.set(0.25, 1.35, 0.45);
        handR.set(-0.25, 1.35, 0.45);
      } else if (this.refAction === 'raise') {
        handR.set(-0.45, 1.6, 0.25);
      }
    } else if (st === 'idle' || st === 'hit' || st === 'stunned') {
      if (this.blockAmt > 0.01) {
        handL.lerp(BLOCK_L, this.blockAmt);
        handR.lerp(BLOCK_R, this.blockAmt);
        poleL.lerp(_v3.set(0.15, -1, 0), this.blockAmt);
        poleR.lerp(_v3.set(-0.15, -1, 0), this.blockAmt);
        headPitch += 0.18 * this.blockAmt;
        crouch += 0.03 * this.blockAmt;
        leanX += 0.08 * this.blockAmt;
      }
      if (st === 'stunned') {
        leanZ += Math.sin(this.t * 2.1) * 0.16;
        shiftX += Math.sin(this.t * 1.7) * 0.06;
        headRoll += Math.sin(this.t * 2.6) * 0.25;
        headPitch -= 0.1;
        handL.y -= 0.3;
        handR.y -= 0.3;
        handL.x += 0.06;
        crouch += 0.04;
        k = 5;
      }
      if (this.victory) {
        handL.set(0.35, 2.0, 0.15);
        handR.set(-0.35, 2.0, 0.15);
        poleL.set(1, 0, -0.3);
        poleR.set(-1, 0, -0.3);
        crouch = 0.02;
        leanX = -0.12;
        headPitch = -0.3;
        hipsYaw = -0.1;
        spineYaw = 0;
        k = 4;
      }
    } else if (st === 'dodge') {
      const d = this.dodge;
      const w = Math.sin(clamp(d.t / d.dur, 0, 1) * Math.PI);
      const dir = d.dir === 'right' ? -1 : d.dir === 'left' ? 1 : (this.attackSerial % 2 ? 1 : -1);
      if (d.dir === 'back') {
        leanX -= 0.2 * w;
        headPitch += 0.1 * w;
      } else {
        crouch += 0.14 * w;
        shiftX += dir * 0.13 * w;
        leanZ += -dir * 0.32 * w;
        leanX += 0.22 * w;
      }
      handL.copy(BLOCK_L);
      handR.copy(BLOCK_R);
      k = 25;
    } else if (st === 'attack') {
      k = 1000;
      const res = this.attackPose();
      crouch += res.crouch;
      hipsYaw += res.hipsYaw;
      spineYaw += res.spineYaw;
      leanX += res.leanX;
      leanZ += res.leanZ;
      shiftX += res.shiftX;
      raiseL += res.raiseL;
      raiseR += res.raiseR;
      headPitch += res.headPitch;
      if (res.handL) handL.copy(res.handL);
      if (res.handR) handR.copy(res.handR);
      exactL = this.attack.m.limb === 'L';
      exactR = this.attack.m.limb === 'R';
      if (res.poleL) poleL.copy(res.poleL);
      if (res.poleR) poleR.copy(res.poleR);
      kickFoot = res.foot;
    } else if (st === 'getup') {
      // se relève : à genou puis debout
      const t = clamp(this.stateTime / this.getupDur, 0, 1);
      const kneel = 1 - smooth(clamp((t - 0.25) / 0.75, 0, 1));
      crouch += 0.48 * kneel;
      leanX += 0.55 * kneel;
      handL.lerp(_v3.set(0.25, 0.42, 0.35), kneel);
      handR.lerp(_v3.set(-0.22, 0.6, 0.3), kneel);
      headPitch += 0.2 * kneel;
      k = 30;
    }

    // réactions aux coups
    const r = this.react;
    headPitch += r.pitch * 0.6;
    leanX += r.pitch * 0.25 + r.fold * 0.5;
    headYaw += r.yaw * 0.7;
    spineYaw += r.yaw * 0.2;
    headRoll += r.roll * 0.5;
    leanZ += r.roll * 0.15;
    crouch += r.fold * 0.08 + Math.abs(r.buckle) * 0.08;
    leanZ += r.buckle * 0.12;

    // garde basse relative à l'accroupissement
    if (!exactL) handL.y -= crouch - 0.09;
    if (!exactR) handR.y -= crouch - 0.09;

    // --- lissage
    P.crouch = damp(P.crouch, crouch, k, dt);
    P.hipsYaw = damp(P.hipsYaw, hipsYaw, k, dt);
    P.spineYaw = damp(P.spineYaw, spineYaw, k, dt);
    P.leanX = damp(P.leanX, leanX, k, dt);
    P.leanZ = damp(P.leanZ, leanZ, k, dt);
    P.shiftX = damp(P.shiftX, shiftX, k, dt);
    P.shiftZ = damp(P.shiftZ, shiftZ, k, dt);
    P.headPitch = damp(P.headPitch, headPitch, Math.max(k, 14), dt);
    P.headYaw = damp(P.headYaw, headYaw, Math.max(k, 14), dt);
    P.headRoll = damp(P.headRoll, headRoll, Math.max(k, 14), dt);
    P.raiseL = damp(P.raiseL, raiseL, k, dt);
    P.raiseR = damp(P.raiseR, raiseR, k, dt);
    const kh = worldHandL ? 1000 : k;
    const khr = worldHandR ? 1000 : k;
    dampVec(P.handL, handL, kh, dt);
    dampVec(P.handR, handR, khr, dt);
    dampVec(P.poleL, poleL, k, dt);
    dampVec(P.poleR, poleR, k, dt);

    // --- application au squelette
    const rootQ = this.root.quaternion;
    B.Hips.position.set(
      this.hipsRest.x + P.shiftX * 100,
      this.hipsRest.y - P.crouch * 100,
      this.hipsRest.z + P.shiftZ * 100,
    );
    B.Hips.quaternion.setFromEuler(_e.set(P.leanX * 0.3, P.hipsYaw, P.leanZ * 0.3, 'YXZ'));
    const sy = P.spineYaw / 3;
    _q1.setFromEuler(_e.set(P.leanX * 0.24, sy, P.leanZ * 0.24, 'YXZ'));
    B.Spine.quaternion.copy(_q1);
    B.Spine1.quaternion.copy(_q1);
    B.Spine2.quaternion.copy(_q1);
    B.LeftShoulder.quaternion.setFromAxisAngle(V3Z, P.raiseL * 0.35);
    B.RightShoulder.quaternion.setFromAxisAngle(V3Z, -P.raiseR * 0.35);
    B.LeftHand.quaternion.identity();
    B.RightHand.quaternion.identity();
    this.root.updateMatrixWorld(true);

    // tête : regarde l'adversaire
    _q2.setFromAxisAngle(_yAxis, this.yaw + P.headYaw);
    _q1.setFromEuler(_e.set(P.headPitch, 0, P.headRoll, 'YXZ'));
    _q2.multiply(_q1);
    B.Spine2.getWorldQuaternion(_q1);
    _q1.slerp(_q2, 0.5);
    setWorldQuat(B.Neck, _q1);
    B.Neck.updateMatrixWorld(true);
    setWorldQuat(B.Head, _q2);
    B.Head.updateMatrixWorld(true);

    // pieds
    this.updateFeet(dt, kickFoot);
    for (const f of this.feet) {
      const kick = kickFoot && f.side === -1;
      const pole = _v3.set(f.side * 0.25, kick ? 0.6 : 0, 1);
      _q1.setFromAxisAngle(_yAxis, this.yaw + (kick ? 0.6 : f.yaw * 0.5));
      pole.applyQuaternion(_q1);
      solveTwoBone(f.chain, f.pos, pole, rootQ);
      _q2.setFromAxisAngle(_yAxis, this.yaw + f.yaw + (kick ? 1.2 : 0));
      if (kick) _q2.multiply(_q1.setFromAxisAngle(V3X, 0.9));
      setWorldQuat(f.bone, _q2);
      f.bone.updateMatrixWorld(true);
    }

    // bras
    const tL = worldHandL ? _v1.copy(P.handL) : this.root.localToWorld(_v1.copy(P.handL));
    solveTwoBone(this.armL, tL, _v2.copy(P.poleL).applyQuaternion(rootQ).normalize(), rootQ);
    const tR = worldHandR ? _v1.copy(P.handR) : this.root.localToWorld(_v1.copy(P.handR));
    solveTwoBone(this.armR, tR, _v2.copy(P.poleR).applyQuaternion(rootQ).normalize(), rootQ);
  }

  updateFeet(dt, kickFoot) {
    const vel = _v2.copy(this.moveVel);
    const speed = vel.length();
    for (const f of this.feet) {
      if (kickFoot && f.side === -1) {
        f.pos.copy(kickFoot);
        f.planted.copy(kickFoot).setY(ANKLE_H);
        f.stepping = false;
        continue;
      }
      if (f.stepping) {
        f.t += dt / f.dur;
        const t = Math.min(1, f.t);
        f.pos.lerpVectors(f.from, f.to, easeInOut(t));
        f.pos.y = ANKLE_H + Math.sin(t * Math.PI) * 0.07;
        if (t >= 1) {
          f.stepping = false;
          f.planted.copy(f.to);
          f.pos.copy(f.to);
        }
      } else {
        f.pos.copy(f.planted);
      }
    }
    const grounded = this.state === 'getup';
    // déclenche un pas si le pied est trop loin de sa position idéale
    let best = null;
    let bestErr = 0;
    for (const f of this.feet) {
      if (f.stepping || (kickFoot && f.side === -1)) continue;
      const desired = this.root.localToWorld(_v3.copy(f.stance).setY(ANKLE_H).add(_v1.set(this.p.shiftX * 0.5, 0, 0)));
      desired.addScaledVector(vel, 0.14);
      const err = desired.distanceTo(f.planted);
      if (err > (grounded ? 0.05 : 0.1) && err > bestErr) {
        bestErr = err;
        best = f;
        f._desired = (f._desired || new THREE.Vector3()).copy(desired);
      }
    }
    const other = best && this.feet[best === this.feet[0] ? 1 : 0];
    if (best && (!other.stepping || bestErr > 0.28)) {
      best.stepping = true;
      best.t = 0;
      best.dur = clamp(0.2 - speed * 0.025, 0.12, 0.2);
      best.from.copy(best.planted);
      best.to.copy(best._desired);
      this.game.audio?.step(this);
    }
  }

  /** Trajectoires des frappes : anticipation -> impact -> retour en garde. */
  attackPose() {
    const a = this.attack;
    const m = a.m;
    const res = _res;
    res.crouch = 0; res.hipsYaw = 0; res.spineYaw = 0; res.leanX = 0; res.leanZ = 0; res.shiftX = 0;
    res.raiseL = 0; res.raiseR = 0; res.headPitch = 0;
    res.handL = null; res.handR = null; res.poleL = null; res.poleR = null; res.foot = null;
    res.handLWorld = false; res.handRWorld = false;

    const ext0 = a.s * 0.45;
    // poids des phases
    let wind; // 0->1 pendant l'armé
    let ext; // 0->1 pendant l'extension
    let rec; // 0->1 pendant le retour
    if (a.t < ext0) {
      wind = easeInOut(a.t / ext0); ext = 0; rec = 0;
    } else if (a.t < a.s) {
      wind = 1; ext = easeIn((a.t - ext0) / (a.s - ext0)); rec = 0;
    } else if (a.t < a.s + a.a) {
      wind = 1; ext = 1; rec = 0;
    } else {
      wind = 1; ext = 1; rec = easeInOut(clamp((a.t - a.s - a.a) / a.r, 0, 1));
    }
    // poids "corps" : windup -> impact -> retour
    const body = (wv, iv) => lerp(lerp(lerp(0, wv, wind), iv, ext), 0, rec);

    // cible suivie jusqu'à l'impact
    if (a.t < a.s + a.a * 0.5) this.computeTarget(a.target);

    if (m.kind === 'punch') {
      const isL = m.limb === 'L';
      const guard = isL ? GUARD_L : GUARD_R;
      const shoulder = (isL ? this.bones.LeftArm : this.bones.RightArm).getWorldPosition(_v3);
      // poignet : un peu avant le centre de la zone pour que le poing touche la surface
      const dir = _v1.subVectors(a.target, shoulder).normalize();
      const impactW = _impact.copy(a.target).addScaledVector(dir, -0.12);
      if (a.id === 'uppercut') impactW.copy(a.target).addScaledVector(dir, -0.1).y -= 0.12;
      const impactL = this.root.worldToLocal(_impactL.copy(impactW));
      let windup;
      let ctrl = null;
      let pole;
      switch (a.id) {
        case 'jab':
          windup = _w.set(0.12, 1.38, 0.24);
          pole = _po.set(0.5, -1, -0.2);
          res.hipsYaw = body(0.05, -0.2);
          res.spineYaw = body(0, -0.1);
          res.leanX = body(0.03, 0.1);
          res.raiseL = body(0.2, 0.6);
          res.headPitch = body(0.05, 0.1);
          break;
        case 'cross':
          windup = _w.set(-0.12, 1.38, 0.08);
          pole = _po.set(-0.5, -1, -0.3);
          res.hipsYaw = body(-0.1, 0.75);
          res.spineYaw = body(-0.05, 0.3);
          res.leanX = body(0.02, 0.18);
          res.raiseR = body(0.1, 0.6);
          res.crouch = body(0.02, 0.04);
          res.shiftX = body(0, 0.05);
          break;
        case 'hook':
          windup = _w.set(0.32, 1.25, 0.16);
          ctrl = _c.set(impactL.x + 0.38, impactL.y + 0.05, impactL.z - 0.05);
          pole = _po.set(1, 0.25, -0.2);
          res.hipsYaw = body(-0.3, 0.55);
          res.spineYaw = body(-0.15, 0.35);
          res.leanZ = body(-0.1, 0.2);
          res.crouch = body(0.06, 0.1);
          res.leanX = body(0.05, 0.12);
          res.raiseL = body(0.1, 0.4);
          break;
        case 'uppercut':
        default:
          windup = _w.set(-0.12, 1.08, 0.16);
          ctrl = _c.set(impactL.x, impactL.y - 0.32, impactL.z - 0.08);
          pole = _po.set(-0.3, -1, -0.5);
          res.hipsYaw = body(-0.2, 0.55);
          res.spineYaw = body(-0.1, 0.25);
          res.leanZ = body(0.2, -0.05);
          res.crouch = body(0.1, -0.03);
          res.leanX = body(0.1, 0.05);
          break;
      }
      // trajectoire de la main (repère local)
      const h = _h;
      if (rec > 0) {
        h.lerpVectors(impactL, guard, rec);
      } else if (ext > 0) {
        if (ctrl) {
          // Bézier quadratique windup -> ctrl -> impact
          const t = ext;
          h.copy(windup).multiplyScalar((1 - t) * (1 - t)).addScaledVector(ctrl, 2 * (1 - t) * t).addScaledVector(impactL, t * t);
        } else {
          h.lerpVectors(windup, impactL, ext);
        }
      } else {
        h.lerpVectors(guard, windup, wind);
      }
      // l'autre main protège le menton
      const otherGuard = isL ? _o.copy(GUARD_R).setY(GUARD_R.y + 0.04) : _o.copy(GUARD_L).setY(GUARD_L.y + 0.03);
      if (isL) {
        res.handL = h; res.poleL = pole.normalize();
        res.handR = otherGuard;
      } else {
        res.handR = h; res.poleR = pole.normalize();
        res.handL = otherGuard;
      }
    } else {
      // coup de pied circulaire de la jambe arrière (droite)
      const high = a.id === 'highkick';
      const impactW = _impact.copy(a.target);
      const impactL = this.root.worldToLocal(_impactL.copy(impactW));
      // la cheville dépasse la cible : c'est le tibia qui frappe
      impactL.x += high ? 0.14 : 0.12;
      impactL.z -= 0.02;
      const start = a.footStart || _w.copy(STANCE_R).setY(ANKLE_H);
      const chamber = _c.set(-0.05, high ? 0.85 : 0.45, 0.2);
      const f = _h;
      if (rec > 0) {
        const back = _o.copy(STANCE_R).setY(ANKLE_H);
        if (rec < 0.5) {
          f.lerpVectors(impactL, _po.copy(chamber).setY(chamber.y * 0.8), easeOut(rec * 2));
        } else {
          f.lerpVectors(_po.copy(chamber).setY(chamber.y * 0.8), back, easeInOut((rec - 0.5) * 2));
        }
      } else if (ext > 0) {
        f.copy(chamber).multiplyScalar((1 - ext) * (1 - ext))
          .addScaledVector(_po.set(impactL.x - 0.45, impactL.y + 0.05, impactL.z + 0.05), 2 * (1 - ext) * ext)
          .addScaledVector(impactL, ext * ext);
      } else {
        f.lerpVectors(start, chamber, wind);
        f.y = Math.max(f.y, ANKLE_H);
      }
      res.foot = this.root.localToWorld(_kf.copy(f));
      res.hipsYaw = body(0.4, high ? 1.25 : 0.9);
      res.spineYaw = body(0.1, high ? -0.2 : -0.1);
      res.leanX = body(-0.08, high ? -0.32 : -0.12);
      res.leanZ = body(-0.12, high ? -0.45 : -0.2);
      res.shiftX = body(0.04, 0.07);
      res.crouch = body(-0.02, high ? -0.05 : 0.0);
      res.headPitch = body(0.05, high ? 0.25 : 0.12);
      res.handR = _o.set(-0.25, lerp(1.35, 1.05, ext * (1 - rec)), lerp(0.1, -0.2, ext * (1 - rec)));
      res.handL = _w2.copy(GUARD_L).setY(GUARD_L.y + 0.05);
    }
    return res;
  }

  // ------------------------------------------------------------------ chute / relevé
  snapshotPose() {
    const B = this.bones;
    if (!this.snapshot) this.snapshot = { q: {}, hipsWorld: new THREE.Vector3(), hipsWorldQ: new THREE.Quaternion() };
    for (const n of SNAP_BONES) {
      this.snapshot.q[n] = (this.snapshot.q[n] || new THREE.Quaternion()).copy(B[n].quaternion);
    }
    B.Hips.getWorldPosition(this.snapshot.hipsWorld);
    B.Hips.getWorldQuaternion(this.snapshot.hipsWorldQ);
  }

  beginGetup(duration) {
    // replace le "root" sous le bassin, face à l'adversaire
    this.snapshotPose();
    const hp = this.snapshot.hipsWorld;
    this.root.position.set(hp.x, 0, hp.z);
    const opp = this.opponent;
    if (opp) this.yaw = Math.atan2(opp.root.position.x - hp.x, opp.root.position.z - hp.z);
    this.root.rotation.set(0, this.yaw, 0);
    this.root.updateMatrixWorld(true);
    // recalcule hanche locale pour le nouveau repère
    this.armature.updateMatrixWorld(true);
    this.snapshot.hipsLocal = this.armature.worldToLocal(hp.clone());
    _q1.copy(this.root.quaternion).invert().multiply(this.snapshot.hipsWorldQ);
    this.snapshot.q.Hips.copy(_q1);
    for (const f of this.feet) {
      f.planted.copy(f.stance).setY(ANKLE_H);
      this.root.localToWorld(f.planted);
      f.pos.copy(f.planted);
      f.stepping = false;
    }
    this.getupDur = duration;
    this.setState('getup');
  }

  blendFromSnapshot() {
    const s = this.snapshot;
    if (!s) return;
    const w = smooth(clamp(this.stateTime / (this.getupDur * 0.55), 0, 1));
    if (w >= 1) return;
    const B = this.bones;
    for (const n of SNAP_BONES) {
      const target = _q1.copy(B[n].quaternion);
      B[n].quaternion.copy(s.q[n]).slerp(target, w);
    }
    B.Hips.position.lerpVectors(s.hipsLocal, B.Hips.position, w);
    this.root.updateMatrixWorld(true);
  }
}

const SNAP_BONES = [
  'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'RightShoulder',
  'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot',
];

const V3X = new THREE.Vector3(1, 0, 0);
const V3Z = new THREE.Vector3(0, 0, 1);
const _hL = new THREE.Vector3();
const _hR = new THREE.Vector3();
const _pL = new THREE.Vector3();
const _pR = new THREE.Vector3();
const _impact = new THREE.Vector3();
const _impactL = new THREE.Vector3();
const _w = new THREE.Vector3();
const _w2 = new THREE.Vector3();
const _c = new THREE.Vector3();
const _po = new THREE.Vector3();
const _h = new THREE.Vector3();
const _o = new THREE.Vector3();
const _kf = new THREE.Vector3();
const _res = {};

function dampVec(v, t, k, dt) {
  const f = 1 - Math.exp(-k * dt);
  v.x += (t.x - v.x) * f;
  v.y += (t.y - v.y) * f;
  v.z += (t.z - v.z) * f;
}

export { SNAP_BONES };
