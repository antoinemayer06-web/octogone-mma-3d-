import * as THREE from 'three';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { makeChain, solveTwoBone, setWorldQuat } from './ik.js';
import { makeGloveParts, makeSkinnedGloves, applyShorts, applyTattoos, applyMuscle } from './look.js';
import { createFighterMaterial } from './damage.js';
import { DamageMap } from './injury.js';
import { boneKey } from './rig.js';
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
// accélération d'une frappe : part de l'arrêt, finit à 1,5 fois la vitesse moyenne (avant : 2,6 fois,
// le poing ou le pied « sautait » sur la cible à la dernière image)
const easeStrike = (t) => t * t * (1.5 - 0.5 * t);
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
const _q3 = new THREE.Quaternion();
const _q4 = new THREE.Quaternion();
const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _qc = new THREE.Quaternion();
const _qd = new THREE.Quaternion();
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

export class Fighter {
  constructor(game, template, opts) {
    this.game = game;
    this.name = opts.name;
    this.isPlayer = !!opts.isPlayer;
    // profil du combattant (roster) : stats, frappes, attaque spéciale
    this.profile = opts.profile || null;
    this.attr = { power: 1, speed: 1, defense: 1, chin: 1, cardio: 1, ...(this.profile?.stats || {}) };
    this.moveset = this.profile?.moves || ['jab', 'cross', 'hook', 'uppercut', 'lowkick', 'highkick'];
    this.specialId = this.profile?.special || null;
    // catégorie de poids : taille (échelle du corps), masse (recul encaissé), mobilité
    this.sizeK = opts.scale || 1;
    this.massK = opts.mass || 1;
    this.moveK = opts.moveK || 1;
    this.reachK = this.sizeK;
    this.holdIds = new Set();
    this.yawOffset = 0;
    this.airY = 0;
    this.root = new THREE.Group();
    this.model = skClone(template);
    this.root.add(this.model);
    this.bones = {};
    this.model.traverse((o) => {
      if (o.isBone) {
        const k = boneKey(o.name);
        if (!this.bones[k]) this.bones[k] = o;
      }
    });
    const B = this.bones;
    this.armature = B.Hips.parent;

    // Matériaux : couleurs par région (modèle sans texture) ou textures d'origine
    // + texture de dégâts peinte par-dessus
    // blessures (sites préparés une fois par modèle, voir injury.js)
    let injuryData = null;
    this.model.traverse((o) => {
      if (o.isSkinnedMesh && o.geometry.userData.injury) injuryData = o.geometry.userData.injury;
    });
    this.damageMap = new DamageMap(injuryData, game.settings?.quality === 'low' ? 512 : 1024);
    const colors = [opts.skin, opts.shorts, opts.skin, opts.skin];
    const textured = !!template.userData.textured;
    const flags = template.userData.flags || {};
    this.materials = [];
    const cache = new Map();
    this.model.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      const conv = (m) => {
        if (!cache.has(m) && m.name === 'eyes') cache.set(m, m.clone()); // yeux : pas de marques de coups
        if (!cache.has(m)) {
          const injury = !!(o.geometry.userData.injury && m.map);
          const nm = createFighterMaterial(colors, this.damageMap.texture, textured ? m : null, flags.recolor !== false, injury);
          cache.set(m, nm);
          this.materials.push(nm);
        }
        return cache.get(m);
      };
      o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
      if (o.geometry.userData.injury && !Array.isArray(o.material) && o.material.userData.injury) {
        this.skinMesh = o;
        this.damageMap.bind(o, o.material);
      }
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false;
    });
    this.material = this.skinMesh ? this.skinMesh.material : this.materials[0];

    // Pose de repos (racine à l'identité : monde = espace modèle)
    this.root.updateMatrixWorld(true);
    this.rest = { localQ: new Map(), modelQ: new Map(), modelPos: new Map() };
    for (const bone of Object.values(B)) {
      this.rest.localQ.set(bone, bone.quaternion.clone());
      this.rest.modelQ.set(bone, bone.getWorldQuaternion(new THREE.Quaternion()));
      this.rest.modelPos.set(bone, bone.getWorldPosition(new THREE.Vector3()));
    }
    this.ankleH = Math.max(0.05, Math.min(0.13, this.rest.modelPos.get(B.LeftFoot).y));
    // gardes (cibles des poignets). Gros gants modélisés : le gant dépasse plus du
    // poignet, on abaisse la garde pour ne pas cacher tout le visage.
    this.GUARD_L = GUARD_L.clone(); this.GUARD_R = GUARD_R.clone();
    this.BLOCK_L = BLOCK_L.clone(); this.BLOCK_R = BLOCK_R.clone();
    this.fistReach = 0.07;
    if (flags.gloves && B.LeftHandMiddle1) {
      const reach = this.rest.modelPos.get(B.LeftHandMiddle1).distanceTo(this.rest.modelPos.get(B.LeftHand));
      this.fistReach = THREE.MathUtils.clamp(reach * 0.85, 0.07, 0.16);
      const drop = flags.guardDrop ?? THREE.MathUtils.clamp(reach - 0.07, 0, 0.12);
      for (const g of [this.GUARD_L, this.GUARD_R]) { g.y -= drop; g.z += drop * 0.3; }
      for (const g of [this.BLOCK_L, this.BLOCK_R]) { g.y -= drop * 0.8; g.z += drop * 0.4; }
    }

    // Doigts repliés (poing) : rotation autour de l'axe doigt x paume (paume vers le bas en pose en T)
    this.curlFingers(1.25);

    if (!flags.gloves) this.addGloves(opts.gloveItem || { base: opts.gloves ?? 0x161616, accent: '#151515', trim: opts.shorts ?? '#888888' });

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
      { stance: STANCE_L, yaw: -0.2, planted: new THREE.Vector3(), pos: new THREE.Vector3(), stepping: false, from: new THREE.Vector3(), to: new THREE.Vector3(), t: 0, dur: 0.18, lift: 0.045, chain: this.legL, bone: B.LeftFoot, side: 1 },
      { stance: STANCE_R, yaw: -0.75, planted: new THREE.Vector3(), pos: new THREE.Vector3(), stepping: false, from: new THREE.Vector3(), to: new THREE.Vector3(), t: 0, dur: 0.18, lift: 0.045, chain: this.legR, bone: B.RightFoot, side: -1 },
    ];

    // paramètres de pose lissés
    this.p = {
      crouch: 0.09, hipsYaw: -0.42, spineYaw: 0.12, leanX: 0.08, leanZ: 0, shiftX: 0, shiftZ: 0,
      headPitch: 0.12, headYaw: 0, headRoll: 0, raiseL: 0, raiseR: 0,
      pivotL: 0, pivotR: 0, heelL: 0, heelR: 0,
      handL: this.GUARD_L.clone(), handR: this.GUARD_R.clone(), poleL: POLE_L.clone(), poleR: POLE_R.clone(),
    };
    this.react = { pitch: 0, vpitch: 0, yaw: 0, vyaw: 0, roll: 0, vroll: 0, fold: 0, vfold: 0, buckle: 0, vbuckle: 0 };
    this.ragdoll = null;
    this.snapshot = null;
    // épaules : position de repos (pour le mouvement de l'omoplate qui accompagne le bras)
    this.shoulderRest = { L: this.rest.modelPos.get(B.LeftArm).clone(), R: this.rest.modelPos.get(B.RightArm).clone() };
    this.armLen = this.armL.l1 + this.armL.l2;
    // bras : jamais verrouillés à 100 % (un coup de poing garde le coude très légèrement fléchi)
    this.armL.maxExt = 0.992;
    this.armR.maxExt = 0.992;
    // taille du combattant : tout le repère local est mis à l'échelle (gardes, appuis, frappes)
    for (const c of [this.armL, this.armR, this.legL, this.legR]) c.scale = this.sizeK;
    this.root.scale.setScalar(this.sizeK);
    this.ankleW = this.ankleH * this.sizeK;
    // apparence : short à motif (boutique), tatouages, musculature gagnée à l'entraînement
    if (opts.shortsId) applyShorts(this, opts.shortsId);
    if (opts.tattoos?.length) applyTattoos(this, opts.tattoos);
    if (opts.muscle !== undefined) applyMuscle(this, opts.muscle);
  }

  curlFingers(angle) {
    const B = this.bones;
    const down = V(0, -1, 0);
    for (const side of ['Left', 'Right']) {
      for (const f of ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']) {
        let cum = new THREE.Quaternion();
        for (let i = 1; i <= 3; i++) {
          const bone = B[`${side}Hand${f}${i}`];
          const child = B[`${side}Hand${f}${i + 1}`];
          if (!bone || !child) break;
          const dir = this.rest.modelPos.get(child).clone().sub(this.rest.modelPos.get(bone)).normalize();
          const axis = new THREE.Vector3().crossVectors(dir, down);
          if (axis.lengthSq() < 1e-6) break;
          axis.normalize();
          const a = f === 'Thumb' ? angle * 0.35 : angle;
          cum = new THREE.Quaternion().setFromAxisAngle(axis, a).multiply(cum);
          const w = cum.clone().multiply(this.rest.modelQ.get(bone));
          setWorldQuat(bone, w);
          bone.updateMatrixWorld(true);
        }
      }
    }
  }

  /** Gants MMA (look.js) : item = modèle de la boutique ou couleurs d'un adversaire. */
  addGloves(item) {
    const B = this.bones;
    this.gloveGroups = [];
    this.gloveMats = [];
    // gants moulés sur la main (suivent les doigts) ; sinon, gants simples posés sur l'os de la main
    const sk = this.skinMesh && makeSkinnedGloves(this.skinMesh, item);
    if (sk) {
      for (const m of sk.meshes) {
        this.skinMesh.parent.add(m);
        this.gloveGroups.push(m);
        if (this.muscle) applyMuscle({ model: m }, this.muscle);
      }
      this.gloveMats.push(sk.mat);
      this.gloveBase = sk.base;
      this.setGloveBlood?.(this.gloveBlood || 0);
      return;
    }
    for (const side of ['Left', 'Right']) {
      const hand = B[side + 'Hand'];
      const tip = B[side + 'HandMiddle1'] || B[side + 'HandIndex1'];
      // échelle du modèle seul (sans la taille de la catégorie de poids, appliquée à la racine)
      this.root.updateMatrixWorld(true);
      const sc = hand.getWorldScale(new THREE.Vector3()).x / this.root.scale.x;
      // direction main -> doigts dans le repère local de la main
      const dirModel = tip
        ? this.rest.modelPos.get(tip).clone().sub(this.rest.modelPos.get(hand)).normalize()
        : this.rest.modelPos.get(hand).clone().sub(this.rest.modelPos.get(B[side + 'ForeArm'])).normalize();
      const invQ = this.rest.modelQ.get(hand).clone().invert();
      const dirLocal = dirModel.clone().applyQuaternion(invQ);
      const g = new THREE.Group();
      g.scale.setScalar(1 / sc);
      g.quaternion.setFromUnitVectors(V(1, 0, 0), dirLocal);
      // la paume (vers le bas en pose en T) doit rester sur -Y du gant
      const { parts, padMat, base } = makeGloveParts(item);
      for (const m of parts) g.add(m);
      this.gloveMats.push(padMat);
      this.gloveBase = base;
      hand.add(g);
      this.gloveGroups.push(g);
    }
    this.setGloveBlood?.(this.gloveBlood || 0);
  }

  /** Change de gants (boutique) sans recréer le combattant. */
  setGloves(item) {
    for (const g of this.gloveGroups || []) {
      g.parent?.remove(g);
      g.traverse((o) => {
        if (!o.isMesh) return;
        // géométrie et texture des gants moulés : partagées (cache par modèle / par article)
        if (!o.isSkinnedMesh) {
          o.geometry.dispose();
          o.material.map?.dispose();
        }
        o.material.dispose();
      });
    }
    this.addGloves(item);
  }

  /** Oriente un os : rotation R exprimée dans l'espace du modèle, appliquée à sa pose de repos. */
  setModelRot(bone, R) {
    _q3.copy(this.root.quaternion).multiply(R).multiply(this.rest.modelQ.get(bone));
    setWorldQuat(bone, _q3);
  }

  /** Oriente un os avec une orientation monde "de référence" (comme si l'os était au repos). */
  setFrameRot(bone, Q) {
    _q3.copy(Q).multiply(this.rest.modelQ.get(bone));
    setWorldQuat(bone, _q3);
  }

  resetFight() {
    this.hp = { head: 100, body: 100, legs: 100 };
    // solidité des membres : bras (garde contre les coups de pied), tibias (low kicks checkés)
    this.limbs = { LeftArm: 100, RightArm: 100, LeftLeg: 100, RightLeg: 100 };
    this.broken = null;
    this.limbWarned = false;
    this.shinWarned = false;
    this.clutch = 0;
    if (this.breakState) for (const b of Object.values(this.breakState)) { b.angle = 0; b.target = 0; b.bone.quaternion.identity(); }
    this.stamina = 100;
    this.maxStamina = 100;
    this.deepFatigue = 0;
    this._lastStamina = 100;
    this.lastHitTime = -10;
    this.dodgeCount = 0;
    this.daze = 0;
    this.state = 'idle';
    this.stateTime = 0;
    this.attack = null;
    this.queued = null;
    this.buffer = [];
    this.flurry = null;
    this.special = 0;
    this.counterUntil = -1;
    this.parryUntil = -1;
    this.blockPressTime = -10;
    this.collapse = null;
    this.yawOffset = 0;
    this.airY = 0;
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
    this.moveFatigue = {};
    this.liverTimer = 0;
    this.limp = 0;
    this.limpSide = 1;
    this.stepPulse = 0;
    this.limpDip = 0;
    this.gloveBlood = 0;
    this.setGloveBlood?.(0);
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

  /**
   * Fatigue de 0 (frais) à 1 (épuisé). Elle monte progressivement dès que l'énergie passe
   * sous 70 : frappes plus lentes à partir et surtout à revenir en garde, moins puissantes,
   * enchaînements plus lents (voir chainPoint), garde et jeu de jambes plus lourds.
   */
  fatigue() {
    const s = clamp(this.stamina / 70, 0, 1);
    return 1 - s * s * (3 - 2 * s);
  }

  /** Vitesse générale (déplacements) selon l'énergie. */
  staminaFactor() {
    return 1 - 0.25 * this.fatigue();
  }

  legFactor() {
    // jambes abîmées (bleus récents aux cuisses / mollets) : déplacements plus lents
    const inj = Math.max(this.legPenalty(1), this.legPenalty(-1));
    return (0.5 + 0.5 * clamp(this.hp.legs / 100, 0, 1)) * (1 - 0.3 * inj);
  }

  /** Gêne d'une jambe (1 = gauche, -1 = droite), de 0 à 1. */
  legPenalty(side) {
    const d = this.damageMap;
    return side > 0 ? d.penalty(['thighOutL', 'thighInL', 'calfL']) : d.penalty(['thighOutR', 'thighInR', 'calfR']);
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
      f.planted.copy(f.stance).setY(this.ankleH);
      this.root.localToWorld(f.planted).setY(this.ankleW);
      f.pos.copy(f.planted);
      f.stepping = false;
      f.kicking = false;
      f.poleS = null;
      f.qS = null;
      f.heelS = undefined;
      f.chain.lastN = null;
    }
    this.armL.lastN = null;
    this.armR.lastN = null;
    this.moveVel.set(0, 0, 0);
    this.knockVel.set(0, 0, 0);
  }

  // ------------------------------------------------------------------ actions
  /**
   * Demande de frappe. Si le combattant ne peut pas frapper tout de suite
   * (coup en cours, encaisse un coup, esquive...), la demande est mémorisée
   * dans un tampon et exécutée dès que possible : aucune touche n'est perdue.
   */
  requestAttack(id) {
    if (!id) return;
    if (this.state === 'idle') {
      this.buffer.length = 0;
      this.startAttack(id);
    } else if (this.buffer.length < 2) {
      // plusieurs appuis rapides : jusqu'à 2 frappes en attente
      this.buffer.push({ id, t: this.game.time, during: this.state === 'attack' ? this.attackSerial : -1 });
    }
  }

  /** Attaque spéciale : seulement quand la jauge est pleine. */
  requestSpecial() {
    if (!this.specialId || this.special < 100) return false;
    this.requestAttack(this.specialId);
    return true;
  }

  /** Durée de validité d'une frappe mémorisée hors enchaînement. */
  static get BUFFER_TIME() {
    return 0.6;
  }

  /**
   * Moment (part de la récupération du coup en cours) où la frappe suivante peut partir.
   * L'autre main part presque tout de suite (une-deux) ; le même bras doit d'abord revenir
   * à moitié ; après un coup de pied ou un genou, le pied doit redescendre. Fatigué : plus tard.
   */
  chainPoint(prev, next) {
    // à bout de souffle : plus d'enchaînement, chaque coup doit revenir en garde avant le suivant
    if (this.stamina < 12) return 1;
    const tired = this.fatigue();
    const leg = (m) => m.kind === 'kick' || m.kind === 'knee';
    let c;
    if (prev.special) c = 0.6; // attaque spéciale (saut, rotation) : on se réceptionne d'abord
    else if (leg(prev)) c = 0.72;
    else if (next && leg(next)) c = 0.35;
    else if (next && next.limb === prev.limb) c = 0.5;
    else c = 0.12;
    return clamp(c + tired * 0.55 - (clamp(this.attr.speed, 0.8, 1.3) - 1) * 0.3, 0, 1);
  }

  /** Pas d'appui : le pied avant avance avec le coup (le pied arrière suit ensuite). */
  stepIn(dist, dur) {
    const f = this.feet[0];
    const fwd = _si1.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const to = this.root.localToWorld(_si2.copy(f.stance).setY(this.ankleH)).addScaledVector(fwd, dist).setY(this.ankleW);
    f.from.copy(f.pos);
    f.to.copy(to);
    f.stepping = true;
    f.t = 0;
    f.dur = clamp(dur, 0.1, 0.32);
    f.lift = 0.03;
  }

  startAttack(id, fromFlurry = false) {
    const m = MOVES[id];
    if (!m) return;
    if (m.special && !fromFlurry) {
      if (this.special < 100) return;
      this.special = 0;
      if (m.sequence) {
        this.flurry = { list: m.sequence.slice(1), power: 1.5 };
        this.stamina = Math.max(0, this.stamina - m.stamina);
        this.game.onSpecial?.(this, m);
        this.startAttack(m.sequence[0], true);
        return;
      }
      this.game.onSpecial?.(this, m);
    }
    const fl = fromFlurry && this.flurry;
    // fatigue : le coup part moins vite, revient beaucoup moins vite et frappe moins fort
    const tired = this.fatigue();
    const speed = (1 - 0.3 * tired) * this.attr.speed * (this.state === 'stunned' ? 0.8 : 1) * (fl ? 1.35 : 1);
    const slowBack = 1 + 0.65 * tired;
    // répéter le même coup fatigue les mêmes muscles (comme dans Fight Night Champion) :
    // il coûte plus cher et fait moins mal
    const fat = fl ? 0 : this.moveFatigue[id] || 0;
    const over = Math.max(0, fat - 1.5);
    if (!fl) this.moveFatigue[id] = fat + 1;
    // un œil gonflé gêne la précision
    const blind = Math.max(this.damageMap.eyePenalty(1), this.damageMap.eyePenalty(-1));
    this.attack = {
      id, m, t: 0, speed,
      s: m.startup / speed, a: m.active / speed, r: (m.recovery * slowBack) / speed,
      hitDone: false, power: (1 - 0.35 * tired) * this.attr.power * (fl ? this.flurry.power : 1),
      serial: ++this.attackSerial, footStart: null, target: new THREE.Vector3(), result: null,
      lunge: m.lunge, charge: 0, charging: false,
      canCharge: !m.special && !fl, special: !!m.special || !!fl, chargeOpen: this.holdIds.has(id),
      counter: this.game.time < this.counterUntil,
      repK: 1 / (1 + 0.14 * over), accK: 1 - 0.15 * blind, whiff: false,
    };
    if (this.opponent) {
      const o = this.opponent.root.position;
      const d = Math.hypot(o.x - this.root.position.x, o.z - this.root.position.z);
      // aimantation : le coup avance pour toucher si l'adversaire est un peu loin (pas d'appui).
      // Coups de pied : presque pas (il faut être à la bonne distance).
      const A = this.attack;
      const magnet = m.special ? 0.6 : m.kind === 'kick' ? 0.14 : m.kind === 'knee' ? 0.3 : 0.42;
      const ideal = m.ideal * this.reachK;
      A.lunge = Math.min(m.special ? 1.2 : 0.5, m.lunge + clamp(d - ideal - m.lunge, 0, magnet));
      A.lungeUsed = 0;
      // grand pas : le coup part un peu moins vite (le pas se voit, pas de glissade)
      if (A.lunge > 0.15) A.s *= 1 + (A.lunge - 0.15) * 1.2;
      const stepLen = Math.min(A.lunge, Math.max(0, d - ideal * 0.92));
      if ((m.kind === 'punch' || m.kind === 'elbow') && stepLen > 0.12) this.stepIn(stepLen, A.s + A.a * 0.5);
    }
    this.stamina = Math.max(0, this.stamina - (fl ? 1 : (m.stamina * (1 + 0.1 * over)) / this.attr.cardio));
    this.lastAttackTime = this.game.time;
    this.stats.thrown++;
    if (this.roundStats) this.roundStats.thrown++;
    this.setState('attack');
    this.blocking = false;
    if (m.kind === 'kick' || m.kind === 'knee') {
      const f = this.feet[1];
      this.attack.footStart = this.root.worldToLocal(f.pos.clone());
      f.stepping = false;
    }
    this.game.audio?.whoosh(m.kind === 'kick' || m.special ? 0.8 : 0.5);
  }

  /** Puissance finale (charge comprise) : jusqu'à ×2 pour un coup chargé au maximum. */
  attackPower() {
    const a = this.attack;
    return a.power * (1 + 1.0 * clamp(a.charge / Fighter.MAX_CHARGE, 0, 1));
  }

  static get MAX_CHARGE() {
    // charge courte : on maintient un peu plus longtemps pour frapper beaucoup plus fort
    return 0.3;
  }

  /** Coup dans le vide : le corps part trop loin, plus de fatigue et une récupération plus longue. */
  onWhiff() {
    const a = this.attack;
    if (!a || a.whiff) return;
    a.whiff = true;
    const big = a.m.kind === 'kick' || a.charge > 0.12 || a.special;
    this.stamina = Math.max(0, this.stamina - a.m.stamina * (big ? 0.6 : 0.35));
    a.r *= big ? 1.2 : 1.05;
    this.stats.missed = (this.stats.missed || 0) + 1;
  }

  /** Gants tachés de sang (sang de l'adversaire). */
  addGloveBlood(k) {
    this.gloveBlood = Math.min(1, (this.gloveBlood || 0) + k);
    this.setGloveBlood(this.gloveBlood);
  }

  setGloveBlood(k) {
    for (const m of this.gloveMats || []) {
      m.color.copy(this.gloveBase).lerp(_bloodCol, k * 0.55);
      m.roughness = (m.userData.r0 ??= m.roughness) - k * 0.2;
    }
  }

  /**
   * Esquives (Shift + direction) :
   * - 'slip'  (Shift seul) : la tête sort de l'axe, du côté opposé au bras qui frappe ;
   * - 'duck'  (+ avancer) : on passe sous le coup (crochets, coups de pied hauts) ;
   * - 'back'  (+ reculer) : buste en arrière et petit pas de retrait ;
   * - 'left' / 'right' : pas de côté (les pieds bougent vraiment), on change d'angle.
   */
  requestDodge(dir) {
    // fin d'un coup : on peut sortir de la récupération par une esquive (pas pendant l'armé)
    const a = this.attack;
    const canCancel = this.state === 'attack' && a && !a.special && a.t > a.s + a.a + a.r * 0.35 && a.m.kind !== 'kick';
    if ((this.state !== 'idle' && !canCancel) || this.dodgeCooldown > 0) {
      // mémorisée brièvement (fin de coup, fin de récupération)
      this.dodgeBuffer = { dir, t: this.game.time };
      return;
    }
    const D = DODGES[dir] || DODGES.slip;
    if (this.stamina < D.cost) return;
    if (canCancel) {
      this.attack = null;
      this.buffer.length = 0;
    }
    this.dodgeBuffer = null;
    this.stamina -= D.cost;
    // glissement : du côté opposé au bras qui arrive (on sort de la trajectoire)
    let side = 0;
    if (dir === 'slip') {
      const oa = this.opponent?.attack;
      side = oa && this.opponent.state === 'attack' ? (oa.m.limb === 'L' ? -1 : 1) : this.attackSerial % 2 ? 1 : -1;
    }
    const tired = this.fatigue();
    this.dodge = { dir, t: 0, dur: D.dur * (1 + 0.25 * tired), side, type: D };
    this.dodgeCooldown = D.dur + 0.06;
    this.dodgeCount = (this.dodgeCount || 0) + 1;
    this.setState('dodge');
  }

  /** L'esquive en cours évite-t-elle cette frappe ? */
  dodgeAvoids(atk) {
    const d = this.dodge;
    const m = atk.m;
    if (!d || !this.invuln) return false;
    switch (d.dir) {
      case 'slip':
        return m.zone === 'head' && m.kind !== 'knee';
      case 'duck':
        return m.zone === 'head' && !DUCK_PUNISH.has(atk.id);
      default:
        // reculer ou pas de côté : tout passe à côté, sauf le low kick qui fauche la jambe d'appui
        return m.zone !== 'legs';
    }
  }

  // ------------------------------------------------------------------ dégâts / réactions
  /** Réaction physique d'un coup (secousse de la tête, flexion du corps...). */
  /**
   * fromSide : côté d'où arrive le coup (+1 = gauche du combattant, -1 = droite).
   * Un crochet tourne la tête dans le sens du coup, un direct la renvoie en arrière,
   * un uppercut la relève ; un coup au foie plie le corps du côté touché ; un low kick
   * fait fléchir la jambe touchée.
   */
  applyHitReaction(zone, moveId, power, blocked, fromSide = 0) {
    const r = this.react;
    const k = blocked ? 0.4 : 1.15;
    const side = fromSide || (Math.random() < 0.5 ? 1 : -1);
    const p = power * k;
    if (zone === 'head') {
      if (moveId === 'uppercut' || moveId === 'knee' || moveId === 'flyingknee') {
        // menton relevé, tête projetée vers l'arrière
        r.vpitch -= 10 * p;
        r.vroll += side * 1.5 * p;
      } else if (WIDE_HITS.has(moveId)) {
        // la tête tourne et s'incline à l'opposé de l'impact
        r.vyaw -= side * 10 * p;
        r.vroll += side * 6 * p;
        r.vpitch -= 2.5 * p;
      } else {
        // direct : la tête part en arrière, légèrement de côté
        r.vpitch -= 8 * p;
        r.vyaw -= side * 2.5 * p;
      }
      // gros coup propre : les genoux fléchissent un instant
      if (!blocked && power > 0.9) {
        r.vbuckle += side * (power - 0.9) * 5;
        r.vfold += (power - 0.9) * 3;
      }
    } else if (zone === 'body') {
      // le corps se plie et s'enroule autour de l'impact
      r.vfold += 8 * p;
      r.vroll -= side * 4 * p;
    } else {
      // la jambe touchée fléchit, le bassin s'affaisse de ce côté
      r.vbuckle -= side * 9 * p;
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
    this.flurry = null;
    // déjà sonné par le coup précédent : on ne cumule pas indéfiniment (on peut se couvrir)
    this.hitTimer = this.state === 'hit' ? Math.max(this.hitTimer, duration * 0.7) : duration;
    this.lastHitTime = this.game.time;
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

    this.updateVitals(dt);
    // moment où la garde est montée (pour la parade)
    if (this.input.block && !this._blockHeld) this.blockPressTime = this.game.time;
    this._blockHeld = this.input.block;

    switch (this.state) {
      case 'idle':
        this.blocking = this.input.block && this.stamina > 1;
        if (this.dodgeBuffer && this.dodgeCooldown <= 0) {
          const db = this.dodgeBuffer;
          this.dodgeBuffer = null;
          if (this.game.time - db.t < 0.3) this.requestDodge(db.dir);
          if (this.state === 'dodge') break;
        }
        while (this.buffer.length && this.state === 'idle') {
          const b = this.buffer.shift();
          const fresh = this.game.time - b.t < Fighter.BUFFER_TIME || b.during === this.attackSerial;
          if (fresh) this.startAttack(b.id);
        }
        break;
      case 'attack': {
        const a = this.attack;
        a.t += dt;
        // charge : tant que la touche est maintenue, le coup reste armé et gagne en puissance
        const ext0 = a.s * 0.45;
        a.charging = false;
        // la charge ne vaut que pour l'appui qui a lancé ce coup : relâcher (ou retaper la touche
        // pendant le coup) ne fait jamais revenir le bras en arrière
        if (!this.holdIds.has(a.id) || a.t > ext0 + 0.034) a.chargeOpen = a.chargeOpen && a.charge > 0 && this.holdIds.has(a.id);
        if (a.canCharge && a.chargeOpen && a.t >= ext0 && a.charge < Fighter.MAX_CHARGE && this.stamina > 3) {
          a.t = ext0;
          a.charge += dt;
          a.charging = true;
          this.stamina -= (26 / this.attr.cardio) * dt;
        }
        const end = a.s + a.a + a.r;
        // rafale (attaque spéciale) : coups suivants enchaînés automatiquement
        if (this.flurry && a.t >= a.s + a.a + a.r * 0.15) {
          const next = this.flurry.list.shift();
          if (!this.flurry.list.length) this.flurry.last = true;
          if (next) {
            this.setState('idle');
            this.startAttack(next, true);
            break;
          }
          this.flurry = null;
        }
        // enchaînement : une frappe pressée pendant ce coup part plus ou moins tôt selon l'énergie
        const b = this.buffer[0];
        if (b && b.during === a.serial && a.t >= a.s + a.a + a.r * this.chainPoint(a.m, MOVES[b.id])) {
          this.buffer.shift();
          this.setState('idle');
          this.startAttack(b.id);
        } else if (a.t >= end) {
          this.attack = null;
          this.setState('idle');
        } else if (this.input.block && a.t > a.s + a.a && !this.flurry && this.stamina > 1) {
          // garde demandée pendant le retour du coup : la main revient directement en garde
          // (tout de suite si on vient d'appuyer, un peu plus tard si on gardait la touche enfoncée)
          const rec = (a.t - a.s - a.a) / a.r;
          const fresh = this.blockPressTime > this.lastAttackTime;
          const legMove = a.m.kind === 'kick' || a.m.kind === 'knee' || a.special;
          if (rec >= (legMove ? 0.5 : fresh ? 0 : 0.35)) {
            this.attack = null;
            this.buffer.length = 0;
            this.setState('idle');
            this.blocking = true;
          }
        }
        break;
      }
      case 'collapse':
        if (this.stateTime >= this.collapse.dur) this.endCollapse();
        break;
      case 'dodge': {
        const dg = this.dodge;
        dg.t += dt;
        const u = dg.t / dg.dur;
        this.invuln = u > dg.type.inv[0] && u < dg.type.inv[1];
        if (dg.t >= dg.dur) {
          this.invuln = false;
          this.dodge = null;
          this.setState('idle');
        }
        break;
      }
      case 'hit':
        this.hitTimer -= dt;
        // se couvrir : après un très court sursaut, la garde remonte même si on encaisse encore
        // (un bon combattant n'est pas bloqué sous une rafale)
        this.blocking = this.input.block && this.stamina > 1 && this.stateTime > 0.06;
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
    if (this.state !== 'idle' && this.state !== 'stunned' && this.state !== 'hit') this.blocking = false;
    // garde rapide à monter, un peu plus lente à redescendre ; plus lourde quand on est épuisé
    this.blockAmt = damp(this.blockAmt, this.blocking ? 1 : 0, this.blocking ? 28 - 8 * this.fatigue() : 14, dt);

    this.updateMovement(dt);
    this.updateReact(dt);

    if (this.ragdoll && this.ragdoll.active) {
      this.ragdoll.applyToBones(dt);
    } else if (this.state === 'getup') {
      this.pose(dt);
      this.blendFromSnapshot();
    } else {
      this.pose(dt);
    }
    this.applyBreaks(dt);
    this.damageMap.update(dt);
  }

  /**
   * Membre cassé : l'os intermédiaire (milieu de l'avant-bras ou du tibia) se plie.
   * limb = 'LeftArm' | 'RightArm' | 'LeftLeg' | 'RightLeg'
   */
  breakLimb(limb) {
    this.broken = limb;
    const name = limb.endsWith('Arm') ? limb.replace('Arm', 'ForeArmBreak') : limb + 'Break';
    const st = this.breakState?.[name];
    if (st) st.target = limb.endsWith('Arm') ? 1.0 : 0.75;
  }

  applyBreaks(dt) {
    if (!this.breakState) {
      // os de cassure présents dans les modèles générés (tools/humans)
      this.breakState = {};
      for (const n of ['LeftForeArmBreak', 'RightForeArmBreak', 'LeftLegBreak', 'RightLegBreak']) {
        const bone = this.bones[n];
        const child = bone?.children.find((c) => c.isBone);
        if (!child) continue;
        const d = child.position.clone().normalize();
        const ref = Math.abs(d.z) < 0.8 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
        const axis = new THREE.Vector3().crossVectors(d, ref).normalize();
        this.breakState[n] = { bone, axis, angle: 0, target: 0 };
      }
    }
    for (const b of Object.values(this.breakState)) {
      if (b.target === 0 && b.angle === 0) continue;
      b.angle += (b.target - b.angle) * Math.min(1, dt * 14);
      b.bone.quaternion.setFromAxisAngle(b.axis, b.angle);
    }
  }

  updateVitals(dt) {
    const attacking = this.state === 'attack' || this.game.time - this.lastAttackTime < 0.5;
    let regen = attacking ? 2 : this.blocking ? 7 : this.state === 'dodge' ? 3 : 12;
    if (this.state === 'down' || this.state === 'ko') regen = 4;
    // se déplacer coûte aussi : on récupère moins en bougeant beaucoup
    const mv = Math.min(1, Math.hypot(this.moveVel.x, this.moveVel.z) / 1.6);
    regen *= 1 - 0.3 * mv;
    // nez cassé / en sang : respiration plus difficile, récupération plus lente
    regen *= 1 - 0.35 * this.damageMap.penalty(['nose']);
    // côtes et foie touchés : réserve d'énergie plus petite
    const bodyInj = this.damageMap.penalty(['liver', 'ribsL', 'ribsR', 'solar']);
    // fatigue de fond : chaque effort entame la réserve du combat (récupérée en partie entre les rounds)
    const spent = Math.max(0, (this._lastStamina ?? this.stamina) - this.stamina);
    this.deepFatigue = Math.min(32, (this.deepFatigue || 0) + (spent * 0.014) / this.attr.cardio);
    this.maxStamina = clamp(55 + 0.45 * this.hp.body - 14 * bodyInj - this.deepFatigue, 30, 100);
    this.stamina = Math.min(this.maxStamina, this.stamina + regen * this.attr.cardio * dt);
    this._lastStamina = this.stamina;
    for (const k in this.moveFatigue) this.moveFatigue[k] = Math.max(0, this.moveFatigue[k] - dt * 0.45);
    // boiterie : jambe la plus touchée
    const lpL = this.legPenalty(1);
    const lpR = this.legPenalty(-1);
    this.limp = Math.max(lpL, lpR, 1 - this.hp.legs / 100 > 0.6 ? 0.5 : 0);
    this.limpSide = lpL >= lpR ? 1 : -1;
    this.daze = Math.max(0, this.daze - dt * 10);
    this.unansweredTimer += dt;
    if (this.unansweredTimer > 1.5 && this.unanswered > 0) {
      this.unanswered--;
      this.unansweredTimer = 0;
    }
    // la sueur vient avec l'effort (plus vite quand on est fatigué)
    this.sweat = Math.min(1, this.sweat + dt * (0.005 + 0.02 * this.fatigue()));
    // les coupures saignent
    // les coupures saignent : gouttes qui tombent sur la toile
    if (this.game.violence !== 'off') {
      const cuts = this.damageMap.bleedingCuts();
      if (cuts.length) {
        this.bleedTimer -= dt;
        if (this.bleedTimer <= 0) {
          const c = cuts[Math.floor(Math.random() * cuts.length)];
          this.bleedTimer = (1.8 + Math.random()) / (cuts.length * (0.5 + c.bleed));
          this.game.fx?.drip(this.damageMap.siteWorld(c.site, _v3), this.game.violence);
        }
      }
    }
  }

  updateMovement(dt) {
    const opp = this.opponent;
    const root = this.root;
    const grounded = this.state === 'down' || this.state === 'ko' || this.state === 'getup' || this.state === 'collapse';
    if (!grounded) {
      const target = opp ? opp.root.position : this.lookTarget;
      const dx = target.x - root.position.x;
      const dz = target.z - root.position.z;
      if (dx * dx + dz * dz > 0.0001) {
        const turnK = this.state === 'stunned' ? 3 : this.state === 'attack' ? 9 : 12;
        this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), turnK, dt);
      }
    }
    root.rotation.set(0, this.yaw + this.yawOffset, 0);

    const fwd = _v1.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const left = _v2.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    let f = this.input.fwd;
    let s = this.input.side;
    const len = Math.hypot(f, s);
    if (len > 1) {
      f /= len;
      s /= len;
    }
    // déplacements réalistes : pas de course dans la cage, pas chassés courts
    // (catégorie de poids : les légers sont plus mobiles que les lourds ; fatigue : jambes lourdes)
    let speed = (f > 0.1 ? 1.7 : 1.45) * this.legFactor() * this.staminaFactor() * this.moveK;
    const sideK = 0.72; // déplacement latéral un peu plus court
    let mult = 1;
    switch (this.state) {
      case 'attack': mult = 0.25; break;
      case 'hit': mult = 0.3; break;
      case 'stunned': mult = 0.4; break;
      case 'dodge': case 'down': case 'ko': case 'getup': case 'collapse': mult = 0; break;
      default: mult = this.blocking ? 0.5 : 1;
    }
    // chaque pas pousse le corps (appui puis glissé) au lieu d'un déplacement continu de patineur
    const pulse = 0.9 + 0.2 * this.stepPulse;
    const desired = _v3.set(0, 0, 0).addScaledVector(fwd, f * speed * mult * pulse).addScaledVector(left, s * speed * sideK * mult * pulse);
    // tourner autour de l'adversaire : on garde la même distance (arc de cercle, pas une tangente)
    if (opp && Math.abs(s) > 0.05 && mult > 0) {
      const d = Math.hypot(opp.root.position.x - root.position.x, opp.root.position.z - root.position.z);
      const vt = s * speed * sideK * mult;
      // (le corps se tourne vers l'adversaire avec un léger retard : sans correction il s'éloignerait)
      desired.addScaledVector(fwd, (0.09 * vt * vt) / Math.max(0.8, d));
    }
    if (this.state === 'stunned') {
      desired.addScaledVector(left, Math.sin(this.t * 2.3) * 0.5).addScaledVector(fwd, Math.sin(this.t * 1.3) * 0.3);
    }
    // inertie : départ explosif, arrêt net (appuis plantés), comme un vrai combattant ;
    // un poids lourd démarre et s'arrête moins vite qu'un poids léger
    const inertia = 1 / (0.75 + 0.25 * this.massK);
    const accel = (desired.lengthSq() > this.moveVel.lengthSq() ? 14 : 16) * inertia;
    this.moveVel.x = damp(this.moveVel.x, desired.x, accel, dt);
    this.moveVel.z = damp(this.moveVel.z, desired.z, accel, dt);
    if (f > 0.3 && mult > 0) this.stats.forwardTime += dt;
    if (this.roundStats && f > 0.3 && mult > 0) this.roundStats.forwardTime += dt;

    // élan des frappes / esquives
    if (this.state === 'attack') {
      const a = this.attack;
      if (a.lunge > 0 && a.t < a.s + a.a && this.opponent) {
        // le pas d'appui suit l'adversaire : on avance juste ce qu'il faut pour toucher,
        // avec une vitesse douce (le pied avant fait le pas, voir stepIn)
        const o = this.opponent.root.position;
        const d = Math.hypot(o.x - root.position.x, o.z - root.position.z);
        const need = Math.max(0, d - a.m.ideal * this.reachK * 0.92);
        const want = a.lunge * smooth(clamp(a.t / (a.s + a.a * 0.5), 0, 1));
        const step = clamp(want - a.lungeUsed, 0, need);
        a.lungeUsed += step;
        root.position.addScaledVector(fwd, step);
        // coup de pied / genou : le pied d'appui glisse avec le corps (petit pas chassé)
        if (step > 0 && (a.m.kind === 'kick' || a.m.kind === 'knee')) {
          const sf = this.feet[0];
          sf.planted.addScaledVector(fwd, step);
          sf.pos.addScaledVector(fwd, step);
          if (sf.stepping) {
            sf.from.addScaledVector(fwd, step);
            sf.to.addScaledVector(fwd, step);
          }
        }
      }
    }
    if (this.state === 'dodge') {
      // déplacement de l'esquive : rapide au début (explosif), freiné à la fin (appuis)
      const d = this.dodge;
      const u = d.t / d.dur;
      const sp = u < 0.55 ? 1 : u < 0.8 ? 0.35 : 0.05;
      if (d.dir === 'back') root.position.addScaledVector(fwd, -1.55 * sp * dt);
      else if (d.dir === 'left') root.position.addScaledVector(left, 1.6 * sp * dt);
      else if (d.dir === 'right') root.position.addScaledVector(left, -1.6 * sp * dt);
      else if (d.dir === 'duck') root.position.addScaledVector(fwd, 0.35 * sp * dt);
    }
    root.position.addScaledVector(this.moveVel, dt).addScaledVector(this.knockVel, dt);
    this.knockVel.multiplyScalar(Math.exp(-6 * dt));
    root.position.y = this.airY;
  }

  updateReact(dt) {
    const r = this.react;
    const spring = (x, v, k, c) => {
      const a = -k * r[x] - c * r[v];
      r[v] += a * dt;
      r[x] += r[v] * dt;
    };
    spring('pitch', 'vpitch', 140, 19);
    spring('yaw', 'vyaw', 140, 19);
    spring('roll', 'vroll', 120, 17);
    spring('fold', 'vfold', 110, 16);
    spring('buckle', 'vbuckle', 100, 15);
  }

  // ------------------------------------------------------------------ zones de frappe
  headCenter(out) {
    const B = this.bones;
    B.Head.getWorldPosition(out);
    if (B.HeadTop_End) out.lerp(B.HeadTop_End.getWorldPosition(_v3), 0.45);
    else out.y += 0.08;
    // léger décalage vers le visage
    B.Head.getWorldQuaternion(_q3).multiply(_q4.copy(this.rest.modelQ.get(B.Head)).invert());
    return out.addScaledVector(_v3.set(0, 0, 1).applyQuaternion(_q3), 0.025 * this.sizeK);
  }

  /** Zones du corps pour les collisions : sphère (tête) et capsules (corps, jambes). */
  getZones() {
    const B = this.bones;
    if (!this._zones) {
      // tailles à l'échelle du combattant (un poids lourd est plus grand et plus épais)
      const k = this.sizeK;
      const g = 0.9 + 0.1 * this.massK;
      this._zones = {
        head: { type: 'sphere', c: new THREE.Vector3(), r: 0.12 * k },
        body: { type: 'capsule', a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.17 * k * g },
        legL: { type: 'capsule', a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.1 * k * g },
        legR: { type: 'capsule', a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0.1 * k * g },
      };
    }
    const z = this._zones;
    this.headCenter(z.head.c);
    // du bas-ventre au haut du torse
    B.Spine.getWorldPosition(z.body.a).lerp(B.Hips.getWorldPosition(_v3), 0.55);
    B.Spine2.getWorldPosition(z.body.b).lerp(B.Neck.getWorldPosition(_v3), 0.7);
    B.LeftUpLeg.getWorldPosition(z.legL.a);
    B.LeftLeg.getWorldPosition(z.legL.b).lerp(B.LeftFoot.getWorldPosition(_v3), 0.27);
    B.RightUpLeg.getWorldPosition(z.legR.a);
    B.RightLeg.getWorldPosition(z.legR.b).lerp(B.RightFoot.getWorldPosition(_v3), 0.27);
    return z;
  }

  /** Points de frappe actifs (poing ou tibia/pied). */
  getStrikePoints(out) {
    const a = this.attack;
    out.length = 0;
    if (!a) return out;
    const B = this.bones;
    const k = a.m.kind;
    const sc = this.sizeK;
    if (k === 'punch') {
      const hand = a.m.limb === 'L' ? B.LeftHand : B.RightHand;
      const fore = a.m.limb === 'L' ? B.LeftForeArm : B.RightForeArm;
      const p = hand.getWorldPosition(new THREE.Vector3());
      const dir = p.clone().sub(fore.getWorldPosition(_v3)).normalize();
      out.push({ p: p.addScaledVector(dir, this.fistReach * sc), r: 0.075 * sc });
    } else if (k === 'elbow') {
      const fore = a.m.limb === 'L' ? B.LeftForeArm : B.RightForeArm;
      const hand = a.m.limb === 'L' ? B.LeftHand : B.RightHand;
      const e = fore.getWorldPosition(new THREE.Vector3());
      out.push({ p: e, r: 0.085 * sc });
      out.push({ p: e.clone().lerp(hand.getWorldPosition(_v3), 0.3), r: 0.08 * sc });
    } else if (k === 'knee') {
      const knee = B.RightLeg.getWorldPosition(new THREE.Vector3());
      out.push({ p: knee, r: 0.12 * sc });
      out.push({ p: B.RightUpLeg.getWorldPosition(new THREE.Vector3()).lerp(knee, 0.75), r: 0.09 * sc });
    } else {
      const foot = B.RightFoot.getWorldPosition(new THREE.Vector3());
      out.push({ p: foot, r: 0.08 * sc });
      out.push({ p: B.RightLeg.getWorldPosition(new THREE.Vector3()).lerp(foot, 0.68), r: 0.08 * sc });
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
      out.lerpVectors(z.body.a, z.body.b, m.kind === 'knee' ? 0.3 : m.kind === 'kick' ? 0.5 : 0.45);
      // côté droit de l'adversaire (foie) pour un crochet du bras avant
      if (a.id === 'bodyhook') out.addScaledVector(_v2.set(-Math.cos(opp.yaw), 0, Math.sin(opp.yaw)), 0.07);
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
    if (st === 'attack' && this._blendSerial !== this.attack.serial) {
      // nouveau coup (enchaînement compris) : on part de la pose actuelle, sans saut
      this._blendSerial = this.attack.serial;
      const F = this.pFrom || (this.pFrom = {});
      for (const key of P_SCALARS) F[key] = P[key];
      for (const key of P_VECTORS) (F[key] || (F[key] = new THREE.Vector3())).copy(P[key]);
    }
    // fatigue visible : mains qui tombent, buste penché, souffle court, appuis à plat
    const fatigue = Math.pow(this.fatigue(), 1.3);

    // --- cibles de base
    let crouch = 0.09;
    let hipsYaw = -0.42;
    let spineYaw = 0.12;
    let leanX = 0.08 + fatigue * 0.1;
    let leanZ = 0;
    let shiftX = 0;
    let shiftZ = 0;
    let headPitch = 0.12;
    let headYaw = 0;
    let headRoll = 0;
    let raiseL = 0;
    let raiseR = 0;
    const handL = _hL.copy(this.GUARD_L);
    const handR = _hR.copy(this.GUARD_R);
    const poleL = _pL.copy(POLE_L);
    const poleR = _pR.copy(POLE_R);
    let kickFoot = null;
    let kickRes = null;
    // sur l'avant-pied quand on est frais (talon arrière levé), à plat quand on est fatigué
    let pivotL = 0;
    let pivotR = 0;
    let heelL = 0.05 * (1 - fatigue);
    let heelR = 0.28 * (1 - fatigue);
    let k = 12; // vitesse de lissage
    let worldHandL = false;
    let worldHandR = false;
    let exactL = false;
    let exactR = false;

    // rebond sur l'avant-pied quand on est frais, à plat (et souffle court) quand on est fatigué
    const bounce = Math.sin(this.t * Math.PI * 2 * (1.5 - 0.35 * fatigue)) * (0.004 + 0.009 * (1 - fatigue) + fatigue * 0.004);
    crouch += bounce;
    if (this.limpDip > 0) {
      crouch += this.limpDip * 0.045;
      leanZ -= this.limpSide * this.limpDip * 0.08;
    }
    {
      handL.y -= fatigue * 0.14;
      handR.y -= fatigue * 0.12;
      handL.z -= fatigue * 0.04;
      const sw = Math.sin(this.t * 1.1) * 0.04;
      handL.x += sw * 0.3;
      handR.y += sw * 0.3;
      hipsYaw += Math.sin(this.t * 0.9) * 0.04;
      // respiration : lente et discrète au repos, rapide et ample à bout de souffle
      // (le phase avance avec une fréquence qui varie, sans à-coup)
      this.breathPhase = (this.breathPhase || 0) + dt * Math.PI * 2 * (0.32 + 0.55 * fatigue);
      const br = Math.sin(this.breathPhase);
      const amp = 0.15 + 0.85 * fatigue;
      raiseL += br * 0.18 * amp;
      raiseR += br * 0.18 * amp;
      leanX += br * 0.025 * amp;
      headPitch -= br * 0.03 * amp;
      crouch += fatigue * 0.025;
    }
    // le poids du corps suit le déplacement : penché en avançant, en arrière en reculant
    if (st === 'idle' || st === 'stunned') {
      const vf = this.moveVel.x * Math.sin(this.yaw) + this.moveVel.z * Math.cos(this.yaw);
      const vl = this.moveVel.x * Math.cos(this.yaw) - this.moveVel.z * Math.sin(this.yaw);
      leanX += clamp(vf, -1.8, 1.8) * 0.035;
      leanZ -= clamp(vl, -1.8, 1.8) * 0.03;
    }

    let kHand = 0;
    if (st === 'idle' || st === 'hit' || st === 'stunned') {
      if (this.blockAmt > 0.01) {
        // garde fermée : gants contre les tempes, coudes serrés, menton rentré ;
        // sous une série de coups on se recroqueville davantage
        const b = this.blockAmt;
        const shell = clamp(1 - (this.game.time - this.lastHitTime) / 1.2, 0, 1) * b;
        handL.lerp(this.BLOCK_L, b);
        handR.lerp(this.BLOCK_R, b);
        handL.y -= 0.02 * shell;
        handR.y -= 0.02 * shell;
        poleL.lerp(_v3.set(0.15, -1, 0), b);
        poleR.lerp(_v3.set(-0.15, -1, 0), b);
        headPitch += 0.18 * b + 0.08 * shell;
        crouch += 0.03 * b + 0.04 * shell;
        leanX += 0.08 * b + 0.06 * shell;
      }
      // les mains montent vite quand on demande la garde (réflexe)
      if (this.blocking) kHand = 30 - 10 * fatigue;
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
      const u = clamp(d.t / d.dur, 0, 1);
      // mouvement explosif (la tête sort vite de la trajectoire), tenu, puis retour en garde
      const w = u < 0.32 ? easeOut(u / 0.32) : u < 0.68 ? 1 : 1 - easeInOut((u - 0.68) / 0.32);
      if (d.dir === 'back') {
        // retrait du buste : menton rentré, poids sur la jambe arrière
        leanX -= 0.3 * w;
        headPitch += 0.16 * w;
        shiftZ -= 0.06 * w;
        crouch += 0.02 * w;
      } else if (d.dir === 'duck') {
        // on plie les genoux et on passe sous le coup, le buste vers l'avant
        crouch += 0.24 * w;
        leanX += 0.32 * w;
        headPitch += 0.22 * w;
        shiftZ += 0.04 * w;
        hipsYaw += 0.12 * w;
      } else if (d.dir === 'slip') {
        // glissement : la tête sort de l'axe, les épaules roulent, petite flexion
        const sd = d.side || 1;
        shiftX += sd * 0.07 * w;
        leanZ -= sd * 0.34 * w;
        leanX += 0.1 * w;
        hipsYaw += sd * 0.16 * w;
        crouch += 0.07 * w;
        headRoll -= sd * 0.1 * w;
      } else {
        // pas de côté : on se penche dans le sens du déplacement, appuis fléchis
        const dir = d.dir === 'right' ? -1 : 1;
        crouch += 0.08 * w;
        leanZ -= dir * 0.14 * w;
        shiftX += dir * 0.04 * w;
        hipsYaw += dir * 0.1 * w;
        leanX += 0.06 * w;
      }
      handL.copy(this.BLOCK_L);
      handR.copy(this.BLOCK_R);
      k = 30;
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
      shiftZ += res.shiftZ;
      pivotL += res.pivotL;
      pivotR += res.pivotR;
      heelL = Math.max(heelL, res.heelL);
      heelR = Math.max(heelR, res.heelR);
      if (res.handL) handL.copy(res.handL);
      if (res.handR) handR.copy(res.handR);
      exactL = this.attack.m.limb === 'L';
      exactR = this.attack.m.limb === 'R';
      if (res.poleL) poleL.copy(res.poleL);
      if (res.poleR) poleR.copy(res.poleR);
      kickFoot = res.foot;
      kickRes = res;
      // saut (superman, genou volant) : on monte vite et on retombe en douceur, même si un coup s'enchaîne
      this.airY = res.air >= this.airY ? res.air : damp(this.airY, res.air, 22, dt);
    } else if (st === 'collapse') {
      // les jambes lâchent, le corps bascule dans le sens du coup
      const c = this.collapse;
      const e = easeIn(clamp(this.stateTime / c.dur, 0, 1));
      crouch += (c.kind === 'ko' ? 0.42 : 0.5) * e;
      leanX += (c.dir === 'front' ? 0.75 : c.dir === 'side' ? 0.25 : -0.55) * e;
      leanZ += c.side * 0.45 * e;
      headPitch += (c.dir === 'front' ? 0.5 : -0.6) * e;
      headRoll += c.side * 0.4 * e;
      hipsYaw *= 1 - e;
      handL.set(0.28, lerp(1.3, 0.85, e), lerp(0.25, 0.05, e));
      handR.set(-0.28, lerp(1.3, 0.8, e), lerp(0.2, 0.0, e));
      poleL.set(1, -0.5, 0);
      poleR.set(-1, -0.5, 0);
      k = 40;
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

    if (st !== 'attack') {
      // fin (ou interruption) d'un coup retourné : le corps finit de tourner en douceur
      if (this.yawOffset) {
        const tgt = this.yawOffset < -Math.PI ? -Math.PI * 2 : 0;
        this.yawOffset = damp(this.yawOffset, tgt, 12, dt);
        if (Math.abs(this.yawOffset - tgt) < 0.01) this.yawOffset = 0;
      }
      this.airY = damp(this.airY, 0, 20, dt);
    }
    if (st === 'stunned' || st === 'collapse' || st === 'getup' || st === 'dodge') {
      heelL = 0;
      heelR = 0;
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
    P.pivotL = damp(P.pivotL, pivotL, k, dt);
    P.pivotR = damp(P.pivotR, pivotR, k, dt);
    P.heelL = damp(P.heelL, heelL, k, dt);
    P.heelR = damp(P.heelR, heelR, k, dt);
    const kh = worldHandL ? 1000 : Math.max(k, kHand);
    const khr = worldHandR ? 1000 : Math.max(k, kHand);
    dampVec(P.handL, handL, kh, dt);
    dampVec(P.handR, handR, khr, dt);
    dampVec(P.poleL, poleL, Math.max(k, kHand * 0.8), dt);
    dampVec(P.poleR, poleR, Math.max(k, kHand * 0.8), dt);
    // début d'un coup : fondu depuis la pose de départ (fin du coup précédent, garde...)
    if (st === 'attack') {
      const a = this.attack;
      const bd = Math.min(a.s * 0.45, clamp(a.s * 0.6, 0.05, 0.1));
      if (a.t < bd) {
        const w = smooth(clamp(a.t / bd, 0, 1));
        const F = this.pFrom;
        for (const key of P_SCALARS) P[key] = F[key] + (P[key] - F[key]) * w;
        for (const key of P_VECTORS) P[key].lerpVectors(F[key], P[key], w);
      }
    }

    // --- application au squelette
    const rootQ = this.root.quaternion;
    // bassin : position (espace modèle -> repère du parent du bassin)
    const hp = _v1.copy(this.rest.modelPos.get(B.Hips)).add(_v2.set(P.shiftX, -P.crouch, P.shiftZ));
    this.root.updateMatrixWorld(true);
    this.root.localToWorld(hp);
    B.Hips.parent.worldToLocal(hp);
    B.Hips.position.copy(hp);
    // bassin + colonne : rotations cumulées dans l'espace du modèle
    const Rh = _qa.setFromEuler(_e.set(P.leanX * 0.3, P.hipsYaw, P.leanZ * 0.3, 'YXZ'));
    this.setModelRot(B.Hips, Rh);
    const Rs = _qb.setFromEuler(_e.set(P.leanX * 0.24, P.spineYaw / 3, P.leanZ * 0.24, 'YXZ'));
    const Rc = _qc.copy(Rh).multiply(Rs);
    this.setModelRot(B.Spine, Rc);
    Rc.multiply(Rs);
    this.setModelRot(B.Spine1, Rc);
    Rc.multiply(Rs);
    this.setModelRot(B.Spine2, Rc);
    // (épaules : réglées avec les bras, plus bas)
    (this._Rc || (this._Rc = new THREE.Quaternion())).copy(Rc);
    B.LeftHand.quaternion.copy(this.rest.localQ.get(B.LeftHand));
    B.RightHand.quaternion.copy(this.rest.localQ.get(B.RightHand));

    // tête : regarde l'adversaire
    const spinU = clamp(-this.yawOffset, 0, Math.PI * 2);
    _q2.setFromAxisAngle(_yAxis, this.yaw + this.yawOffset - 0.3 * Math.min(spinU, Math.PI * 2 - spinU) + P.headYaw);
    _q1.setFromEuler(_e.set(P.headPitch, 0, P.headRoll, 'YXZ'));
    _q2.multiply(_q1);
    _q1.copy(this.root.quaternion).multiply(Rc).slerp(_q2, 0.5);
    this.setFrameRot(B.Neck, _q1);
    this.setFrameRot(B.Head, _q2);
    this.root.updateMatrixWorld(true);

    // pieds
    this.updateFeet(dt, kickFoot);
    const ry = this.yaw + this.yawOffset;
    for (const f of this.feet) {
      const kick = kickFoot && f.side === -1;
      const custom = kick && kickRes && kickRes.footPole;
      // pivot sur l'avant-pied (frappes) et talon levé : la cheville monte, la pointe reste au sol
      const piv = kick ? 0 : f.side > 0 ? P.pivotL : P.pivotR;
      // talon levé lissé par pied (avant : il retombait d'un coup au début de chaque pas -> genou qui tremble)
      const heelT = kick ? 0 : clamp(f.side > 0 ? P.heelL : P.heelR, 0, 1);
      f.heelS = f.heelS === undefined ? heelT : damp(f.heelS, heelT, 18, dt);
      const heel = f.heelS;
      const pole = custom ? _v3.copy(kickRes.footPole) : _v3.set(f.side * 0.25, kick ? 0.6 : 0, 1);
      _q1.setFromAxisAngle(_yAxis, ry + (kick && !custom ? 0.6 : custom && kickRes.footPoleAbs ? 0 : f.yaw * 0.5 + piv * 0.7));
      pole.applyQuaternion(_q1);
      if (!f.poleS) f.poleS = pole.clone();
      dampVec(f.poleS, pole, 22, dt);
      if (f.poleS.lengthSq() < 0.05) f.poleS.copy(pole);
      const tgt = heel > 0.001 ? _ft.copy(f.pos).setY(f.pos.y + heel * 0.06 * this.sizeK) : f.pos;
      solveTwoBone(f.chain, tgt, _lp.copy(f.poleS), rootQ);
      if (custom) {
        _q2.setFromAxisAngle(_yAxis, ry + kickRes.footYaw);
        _q2.multiply(_q1.setFromAxisAngle(V3X, kickRes.footPitch));
      } else {
        _q2.setFromAxisAngle(_yAxis, ry + f.yaw + piv + (kick ? 1.2 : 0));
        if (kick) _q2.multiply(_q1.setFromAxisAngle(V3X, 0.9));
        else if (heel > 0.001) _q2.multiply(_q1.setFromAxisAngle(V3X, heel * 0.45));
      }
      if (!f.qS) f.qS = _q2.clone();
      else f.qS.slerp(_q2, 1 - Math.exp(-26 * dt));
      this.setFrameRot(f.bone, f.qS);
      f.bone.updateMatrixWorld(true);
    }

    // bras (un bras cassé pend le long du corps)
    if (this.broken === 'LeftArm' && !worldHandL) P.handL.lerp(_v3.set(0.26, 0.85, 0.1), Math.min(1, dt * 6));
    if (this.broken === 'RightArm' && !worldHandR) P.handR.lerp(_v3.set(-0.26, 0.85, 0.1), Math.min(1, dt * 6));
    // bras cassé : l'autre main vient tenir l'avant-bras blessé (debout, pas pendant une chute)
    const armBroken = this.broken === 'LeftArm' || this.broken === 'RightArm';
    const canClutch = armBroken && (st === 'stunned' || st === 'idle' || st === 'hit' || st === 'block');
    this.clutch = damp(this.clutch || 0, canClutch ? 1 : 0, 5, dt);
    if (this.clutch > 0.01) {
      const left = this.broken === 'LeftArm';
      (left ? B.LeftForeArm : B.RightForeArm).getWorldPosition(_clA);
      (left ? B.LeftHand : B.RightHand).getWorldPosition(_clB);
      _clA.lerp(_clB, 0.5);
      // un peu devant l'avant-bras, côté ventre
      _clB.set(left ? -0.03 : 0.03, 0.01, 0.06).applyQuaternion(rootQ);
      _clA.add(_clB);
    }
    const tL = worldHandL ? _v1.copy(P.handL) : this.root.localToWorld(_v1.copy(P.handL));
    if (this.clutch > 0.01 && this.broken === 'RightArm') tL.lerp(_clA, this.clutch);
    this.solveArm(this.armL, B.LeftShoulder, 1, tL, _v2.copy(P.poleL).applyQuaternion(rootQ).normalize(), P.raiseL, dt);
    const tR = worldHandR ? _v1.copy(P.handR) : this.root.localToWorld(_v1.copy(P.handR));
    if (this.clutch > 0.01 && this.broken === 'LeftArm') tR.lerp(_clA, this.clutch);
    this.solveArm(this.armR, B.RightShoulder, -1, tR, _v2.copy(P.poleR).applyQuaternion(rootQ).normalize(), P.raiseR, dt);
    if (st === 'collapse') {
      this.root.updateMatrixWorld(true);
      this.trackBones(dt);
    }
  }

  /**
   * Bras + épaule. Comme chez un vrai combattant, l'omoplate accompagne le bras : elle avance
   * quand le bras part vers l'avant ou croise devant le corps (protraction) et monte quand le
   * coude monte (crochet, overhand). Sans ça, l'articulation de l'épaule tournait seule et la
   * peau se déformait (poitrine gonflée, épaule écrasée, bras trop étiré).
   */
  solveArm(chain, clav, side, target, pole, raise, dt) {
    const Rc = this._Rc;
    const rootQ = this.root.quaternion;
    // 1) épaule au repos du buste (+ haussement demandé par l'animation), premier calcul du bras
    this.setModelRot(clav, _cq.copy(Rc).multiply(_cq2.setFromAxisAngle(V3Z, side * raise * 0.35)));
    chain.upper.getWorldPosition(_cs);
    const elbow = _ce.copy(solveTwoBone(chain, target, pole, rootQ));
    // 2) direction du haut du bras dans le repère du buste
    const u = elbow.sub(_cs).applyQuaternion(_cq.copy(rootQ).multiply(Rc).invert()).normalize();
    const elevA = Math.acos(clamp(-u.y, -1, 1)); // 0 = bras le long du corps, π/2 = horizontal
    const lift = clamp(Math.sin(elevA) * 1.15, 0, 1);
    const fwd = clamp(u.z, 0, 1) * lift;
    const inward = clamp(-side * u.x, 0, 1) * lift;
    const prot = 0.24 * fwd + 0.14 * inward;
    const elev = 0.34 * smooth(clamp((elevA - 0.65) / 1.3, 0, 1));
    const st = side > 0 ? 'clavL' : 'clavR';
    const cur = this[st] || (this[st] = { prot, elev });
    const kk = 1 - Math.exp(-30 * dt);
    cur.prot += (prot - cur.prot) * kk;
    cur.elev += (elev - cur.elev) * kk;
    // 3) omoplate déplacée, puis le bras repart de la nouvelle position de l'épaule
    _cq.copy(Rc).multiply(_cq2.setFromAxisAngle(_yAxis, -side * cur.prot)).multiply(_cq3.setFromAxisAngle(V3Z, side * (raise * 0.35 + cur.elev)));
    this.setModelRot(clav, _cq);
    solveTwoBone(chain, target, pole, rootQ);
  }

  /**
   * Jeu de jambes : pas glissés (« step-drag »). Le pied du côté où l'on va part le premier
   * (pied avant pour avancer, pied arrière pour reculer, pied gauche pour aller à gauche...),
   * l'autre suit sans jamais croiser. Pas rasants et rapides quand on est frais, plus lents et
   * à plat quand on est fatigué ; une jambe abîmée fait boiter.
   */
  updateFeet(dt, kickFoot) {
    const vel = _v2.copy(this.moveVel);
    const speed = vel.length();
    const fatigue = 1 - clamp(this.stamina / 35, 0, 1);
    let pulse = 0;
    this.limpDip = 0;
    for (const f of this.feet) {
      if (kickFoot && f.side === -1) {
        f.pos.copy(kickFoot);
        f.planted.copy(kickFoot).setY(this.ankleW);
        f.stepping = false;
        f.kicking = true;
        continue;
      }
      if (f.kicking) {
        // coup de pied fini ou interrompu : le pied redescend se poser (pas de saut d'une image à l'autre)
        f.kicking = false;
        const home = this.root.localToWorld(_v3.copy(f.stance).setY(this.ankleH)).setY(this.ankleW);
        const far = f.pos.distanceTo(home);
        if (far > 0.03) {
          f.from.copy(f.pos);
          f.to.copy(home);
          f.stepping = true;
          f.t = 0;
          f.dur = clamp(0.07 + far * 0.3, 0.08, 0.2);
          f.lift = 0;
        }
      }
      if (f.stepping) {
        f.t += dt / f.dur;
        const t = Math.min(1, f.t);
        const e = easeInOut(t);
        f.pos.lerpVectors(f.from, f.to, e);
        f.pos.y = lerp(f.from.y, f.to.y, e) + Math.sin(t * Math.PI) * f.lift;
        pulse = Math.max(pulse, Math.sin(t * Math.PI));
        // boiterie : quand la bonne jambe avance, tout le poids est sur la jambe blessée
        if (this.limp > 0.3 && f.side !== this.limpSide) this.limpDip = Math.max(this.limpDip, Math.sin(t * Math.PI) * this.limp);
        if (t >= 1) {
          f.stepping = false;
          f.planted.copy(f.to);
          f.pos.copy(f.to);
        }
      } else {
        f.pos.copy(f.planted);
      }
    }
    this.stepPulse = pulse;
    const grounded = this.state === 'getup';
    // direction du déplacement dans le repère du combattant
    const lv = this.root.worldToLocal(_v1.copy(this.root.position).add(vel));
    lv.y = 0;
    const moving = speed > 0.15;
    // déclenche un pas si le pied est trop loin de sa position idéale
    let best = null;
    let bestScore = -Infinity;
    let bestErr = 0;
    for (const f of this.feet) {
      if (f.stepping || (kickFoot && f.side === -1)) continue;
      // pied « meneur » : celui qui est du côté où l'on va
      const lead = moving ? f.stance.x * lv.x + f.stance.z * lv.z : 0;
      const reach = moving ? (lead > 0 ? 0.22 : 0.08) : 0.14;
      const desired = this.root.localToWorld(_v3.copy(f.stance).setY(this.ankleH).add(_v1.set(this.p.shiftX * 0.5, 0, 0)));
      desired.addScaledVector(vel, reach).setY(this.ankleW);
      const err = desired.distanceTo(f.planted);
      if (err > (grounded ? 0.05 : moving ? 0.08 : 0.1)) {
        const score = err + (lead > 0 ? 0.12 : 0);
        if (score > bestScore) {
          bestScore = score;
          bestErr = err;
          best = f;
          f._desired = (f._desired || new THREE.Vector3()).copy(desired);
        }
      }
    }
    const other = best && this.feet[best === this.feet[0] ? 1 : 0];
    if (best && (!other.stepping || bestErr > (this.state === 'attack' ? 0.16 : 0.32))) {
      best.stepping = true;
      best.t = 0;
      const limping = this.limp > 0.3 && best.side === this.limpSide;
      best.dur = clamp(0.2 - speed * 0.025, 0.12, 0.2) * (1 + 0.35 * fatigue) * (limping ? 1 + 0.5 * this.limp : 1);
      best.lift = (0.045 - 0.02 * fatigue) * (limping ? 0.6 : 1);
      best.from.copy(best.planted);
      best.to.copy(best._desired);
      // jambe blessée : pas plus court
      if (limping) best.to.lerp(best.from, 0.3 * this.limp);
      this.game.audio?.step(this);
    }
  }

  /** Trajectoires des frappes : anticipation -> impact -> retour en garde. */
  attackPose() {
    const a = this.attack;
    const m = a.m;
    const res = _res;
    res.crouch = 0; res.hipsYaw = 0; res.spineYaw = 0; res.leanX = 0; res.leanZ = 0; res.shiftX = 0;
    res.raiseL = 0; res.raiseR = 0; res.headPitch = 0; res.air = 0; res.yawOffset = 0;
    res.handL = null; res.handR = null; res.poleL = null; res.poleR = null; res.foot = null;
    res.footPole = null; res.footYaw = 0; res.footPitch = 0; res.footPoleAbs = false;
    // transfert du poids (shiftZ), pivot des pieds sur l'avant-pied et talons levés
    res.shiftZ = 0; res.pivotL = 0; res.pivotR = 0; res.heelL = 0; res.heelR = 0;

    const ext0 = a.s * 0.45;
    // poids des phases
    let wind; // 0->1 pendant l'armé
    let ext; // 0->1 pendant l'extension
    let rec; // 0->1 pendant le retour
    if (a.t < ext0) {
      wind = easeInOut(a.t / ext0); ext = 0; rec = 0;
    } else if (a.t < a.s) {
      wind = 1; ext = easeStrike((a.t - ext0) / (a.s - ext0)); rec = 0;
    } else if (a.t < a.s + a.a) {
      wind = 1; ext = 1; rec = 0;
    } else {
      wind = 1; ext = 1; rec = easeInOut(clamp((a.t - a.s - a.a) / a.r, 0, 1));
    }
    // charge : l'armé se creuse un peu plus et tremble
    const ch = clamp(a.charge / Fighter.MAX_CHARGE, 0, 1) * (1 - ext);
    const body = (wv, iv) => lerp(lerp(lerp(0, wv * (1 + ch * 0.6), wind), iv, ext), 0, rec);
    const shake = a.charging ? Math.sin(this.t * 70) * 0.006 * ch : 0;

    // cible suivie jusqu'à l'impact
    if (a.t < a.s + a.a * 0.5) this.computeTarget(a.target);

    if (m.kind === 'punch') {
      const isL = m.limb === 'L';
      const guard = isL ? this.GUARD_L : this.GUARD_R;
      const shoulder = (isL ? this.bones.LeftArm : this.bones.RightArm).getWorldPosition(_v3);
      // poignet placé pour que le gant touche la surface de la cible
      const dir = _v1.subVectors(a.target, shoulder).normalize();
      const impactW = _impact.copy(a.target).addScaledVector(dir, -(this.fistReach + 0.05) * this.sizeK);
      if (a.id === 'uppercut') impactW.y -= 0.1;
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
          res.shiftZ = body(0, 0.05);
          res.heelR = body(0.1, 0.35);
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
          // pied arrière qui pivote, talon levé : la hanche passe devant
          res.shiftZ = body(-0.02, 0.08);
          res.pivotR = body(0.1, 0.85);
          res.heelR = body(0.3, 1);
          res.pivotL = body(0, 0.1);
          break;
        case 'hook':
          // crochet à la tête : coude à hauteur d'épaule, trajectoire horizontale ; le buste
          // tourne vers la droite (comme le pied avant qui pivote), le poids passe sur la jambe avant
          windup = _w.set(0.2, 1.4, 0.3);
          ctrl = _c.set(impactL.x + 0.42, impactL.y + 0.02, impactL.z - 0.1);
          pole = _po.set(1, 0.35, -0.15);
          res.hipsYaw = body(0.18, -0.42);
          res.spineYaw = body(0.08, -0.3);
          res.leanZ = body(-0.04, -0.1);
          res.crouch = body(0.03, 0.05);
          res.leanX = body(0.03, 0.1);
          res.raiseL = body(0.25, 0.75);
          // pivot sur le pied avant (talon vers l'extérieur)
          res.pivotL = body(0.15, -0.75);
          res.heelL = body(0.1, 0.8);
          res.shiftX = body(0.02, 0.04);
          res.shiftZ = body(0.02, 0.03);
          break;
        case 'bodyhook':
          // crochet au foie : on plie les genoux, on s'incline sur la gauche, le buste tourne vers la droite
          windup = _w.set(0.22, 1.22, 0.28);
          ctrl = _c.set(impactL.x + 0.38, impactL.y + 0.05, impactL.z - 0.05);
          pole = _po.set(1, 0.2, -0.2);
          res.hipsYaw = body(0.15, -0.38);
          res.spineYaw = body(0.08, -0.26);
          res.leanZ = body(-0.06, -0.18);
          res.crouch = body(0.06, 0.12);
          res.leanX = body(0.05, 0.14);
          res.raiseL = body(0.1, 0.4);
          res.pivotL = body(0.1, -0.6);
          res.heelL = body(0.1, 0.6);
          res.shiftX = body(0.03, 0.05);
          break;
        case 'overhand':
          // coup en arc par-dessus la garde
          windup = _w.set(-0.26, 1.5, -0.04);
          ctrl = _c.set(impactL.x - 0.28, impactL.y + 0.32, impactL.z - 0.12);
          pole = _po.set(-0.7, 0.5, -0.4);
          res.hipsYaw = body(-0.2, 0.9);
          res.spineYaw = body(-0.1, 0.35);
          res.leanX = body(-0.04, 0.3);
          res.leanZ = body(0.1, -0.22);
          res.crouch = body(0, 0.08);
          res.raiseR = body(0.35, 0.8);
          res.shiftZ = body(-0.03, 0.1);
          res.pivotR = body(0.15, 1);
          res.heelR = body(0.4, 1);
          res.pivotL = body(0, 0.15);
          break;
        case 'haymaker':
          // très large crochet arrière, tout le poids du corps
          windup = _w.set(-0.42, 1.42, -0.1);
          ctrl = _c.set(impactL.x - 0.52, impactL.y + 0.08, impactL.z - 0.05);
          pole = _po.set(-1, 0.35, -0.1);
          res.hipsYaw = body(-0.4, 1.05);
          res.spineYaw = body(-0.25, 0.45);
          res.leanZ = body(0.16, -0.2);
          res.leanX = body(-0.02, 0.24);
          res.crouch = body(0.02, 0.08);
          res.raiseR = body(0.3, 0.65);
          res.shiftZ = body(-0.04, 0.1);
          res.pivotR = body(0.2, 1.1);
          res.heelR = body(0.4, 1);
          res.pivotL = body(0, 0.2);
          break;
        case 'superman': {
          // impulsion sur la jambe arrière, saut vers l'avant et direct du droit
          windup = _w.set(-0.15, 1.34, 0.02);
          pole = _po.set(-0.5, -0.8, -0.4);
          res.hipsYaw = body(-0.25, 0.85);
          res.spineYaw = body(-0.1, 0.3);
          res.leanX = body(-0.06, 0.34);
          res.raiseR = body(0.2, 0.7);
          res.crouch = body(0.14, -0.04);
          res.air = Math.sin(clamp(ext, 0, 1) * Math.PI * 0.5) * (1 - rec) * 0.2;
          res.shiftZ = body(-0.05, 0.12);
          break;
        }
        case 'uppercut':
        default:
          // le poing descend à hauteur du plexus (pas de la ceinture), coude collé au corps,
          // les jambes fléchissent puis poussent : le coup monte avec tout le corps
          windup = _w.set(-0.1, 1.22, 0.14);
          ctrl = _c.set(impactL.x, impactL.y - 0.3, impactL.z - 0.1);
          pole = _po.set(-0.25, -1, -0.35);
          res.hipsYaw = body(-0.2, 0.55);
          res.spineYaw = body(-0.1, 0.25);
          res.leanZ = body(0.2, -0.05);
          res.crouch = body(0.12, -0.03);
          res.leanX = body(0.1, 0.05);
          // le genou arrière plie, la hanche monte en pivotant
          res.shiftZ = body(-0.03, 0.04);
          res.pivotR = body(0.1, 0.6);
          res.heelR = body(0.3, 0.8);
          break;
      }
      windup.y -= ch * 0.03;
      windup.z -= ch * 0.06;
      // trajectoire de la main (repère local)
      const h = _h;
      if (rec > 0) {
        h.lerpVectors(impactL, guard, rec);
        if (a.whiff) {
          // coup dans le vide : le bras et le corps partent trop loin avant de revenir
          const o = Math.sin(clamp(rec / 0.5, 0, 1) * Math.PI) ** 2;
          h.addScaledVector(_wd.subVectors(impactL, windup).setY(0).normalize(), 0.11 * o);
          res.leanX += 0.1 * o;
          res.hipsYaw += (isL ? -0.12 : 0.18) * o;
          res.shiftZ += 0.05 * o;
        }
      } else if (ext > 0) {
        if (ctrl) {
          const t = ext;
          h.copy(windup).multiplyScalar((1 - t) * (1 - t)).addScaledVector(ctrl, 2 * (1 - t) * t).addScaledVector(impactL, t * t);
        } else {
          h.lerpVectors(windup, impactL, ext);
        }
      } else {
        h.lerpVectors(guard, windup, wind);
      }
      h.x += shake;
      h.y += shake;
      // l'autre main protège le menton
      const otherGuard = isL ? _o.copy(this.GUARD_R).setY(this.GUARD_R.y + 0.04) : _o.copy(this.GUARD_L).setY(this.GUARD_L.y + 0.03);
      if (isL) {
        res.handL = h; res.poleL = pole.normalize();
        res.handR = otherGuard;
      } else {
        res.handR = h; res.poleR = pole.normalize();
        res.handL = otherGuard;
      }
    } else if (m.kind === 'elbow') {
      // coude horizontal du bras arrière : la main revient près de la tempe, le coude balaie
      const targetL = this.root.worldToLocal(_impactL.copy(a.target));
      const elbowAt = _c.copy(targetL).add(_po.set(-0.05, -0.02, -0.07));
      const handAt = _h.copy(elbowAt).add(_po.set(0.2, 0.03, -0.17));
      const windup = _w.set(-0.3, 1.5, 0.05);
      const guard = this.GUARD_R;
      const hh = _o;
      if (rec > 0) hh.lerpVectors(handAt, guard, rec);
      else if (ext > 0) hh.lerpVectors(windup, handAt, ext);
      else hh.lerpVectors(guard, windup, wind);
      hh.x += shake;
      res.handR = hh.clone();
      res.poleR = _po.set(-0.9 + ext * 0.6, 0.5, 0.6 + ext * 0.5).normalize().clone();
      res.handL = _w2.copy(this.GUARD_L).setY(this.GUARD_L.y + 0.04);
      res.hipsYaw = body(-0.25, 0.95);
      res.spineYaw = body(-0.15, 0.45);
      res.leanX = body(0.02, 0.2);
      res.leanZ = body(0.08, -0.12);
      res.crouch = body(0.03, 0.05);
      res.raiseR = body(0.4, 0.9);
      res.shiftZ = body(0, 0.06);
      res.pivotR = body(0.15, 0.8);
      res.heelR = body(0.3, 0.9);
    } else if (m.kind === 'knee') {
      // genou de la jambe arrière, mains qui tirent vers le bas (clinch) ; genou volant = saut
      const flying = a.id === 'flyingknee';
      const targetL = this.root.worldToLocal(_impactL.copy(a.target));
      // le genou vise la surface de la cible (ventre / menton), dans l'axe du corps
      const kneeAt = _c.copy(targetL).add(_po.set(0, flying ? -0.06 : -0.02, flying ? -0.12 : -0.17));
      kneeAt.x = clamp(kneeAt.x, -0.15, 0.3);
      // genou monté juste au-dessus de la hanche : portée maximale vers l'avant
      const hipY = this.root.worldToLocal(this.bones.RightUpLeg.getWorldPosition(_w)).y;
      kneeAt.y = Math.min(kneeAt.y, hipY + (flying ? 0.22 : 0.12));
      const footAt = _h.copy(kneeAt).add(_po.set(-0.02, -0.4, -0.1));
      const start = a.footStart || _w.copy(STANCE_R).setY(this.ankleH);
      const chamber = _w2.set(-0.08, flying ? 0.5 : 0.35, flying ? -0.1 : 0.05);
      const fp = _o;
      if (rec > 0) {
        const back = _po.copy(STANCE_R).setY(this.ankleH);
        fp.lerpVectors(footAt, back, easeInOut(rec));
      } else if (ext > 0) {
        fp.lerpVectors(chamber, footAt, ext);
      } else {
        fp.lerpVectors(start, chamber, wind);
        fp.y = Math.max(fp.y, this.ankleH);
      }
      res.foot = this.root.localToWorld(_kf.copy(fp));
      res.footPole = _fp.set(0.15, 0.5, 1);
      res.footPitch = -0.6;
      res.footPoleAbs = true;
      res.hipsYaw = body(0.25, 0.55);
      res.leanX = body(-0.05, -0.28);
      res.crouch = body(0.02, -0.06);
      res.headPitch = body(0.05, 0.2);
      res.shiftZ = body(0.06, 0.12);
      res.shiftX = body(0.03, 0.06);
      if (!flying) {
        res.pivotL = body(0.1, 0.35);
        res.heelL = body(0.3, 0.8);
      }
      if (flying) res.air = Math.sin(clamp((a.t - ext0) / (a.s + a.a - ext0), 0, 1) * Math.PI * 0.6) * (1 - rec) * 0.42;
      // mains : clinch (tirent la tête adverse) ou équilibre pendant le saut
      const hy = lerp(this.GUARD_L.y, 1.5, ext * (1 - rec));
      const hz = lerp(this.GUARD_L.z, flying ? 0.35 : 0.48, ext * (1 - rec));
      res.handL = _ha.set(0.13, hy, hz);
      res.handR = _hb.set(-0.13, hy - (flying ? 0.25 : 0), hz);
    } else if (m.spin) {
      // coup de pied retourné : demi-tour sur le pied avant puis talon dans le corps
      const turn = a.t < a.s ? smooth(clamp(a.t / a.s, 0, 1)) : 1;
      res.yawOffset = -Math.PI * turn - Math.PI * smooth(rec);
      this.yawOffset = res.yawOffset;
      this.root.rotation.set(0, this.yaw + this.yawOffset, 0);
      this.root.updateMatrixWorld(true);
      const targetL = this.root.worldToLocal(_impactL.copy(a.target));
      const start = a.footStart || _w.copy(STANCE_R).setY(this.ankleH);
      const chamber = _c.set(-0.06, 0.6, 0.08);
      const fp = _h;
      if (rec > 0) {
        const back = _po.copy(STANCE_R).setY(this.ankleH);
        fp.lerpVectors(targetL, back, easeInOut(rec));
      } else if (ext > 0) {
        fp.lerpVectors(chamber, targetL, easeOut(ext));
      } else {
        fp.lerpVectors(start, chamber, wind);
        fp.y = Math.max(fp.y, this.ankleH);
      }
      res.foot = this.root.localToWorld(_kf.copy(fp));
      res.footPole = _fp.set(0, -0.2, -1);
      res.footYaw = Math.PI;
      res.footPitch = 0.3;
      res.leanX = body(0.15, 0.45);
      res.leanZ = body(0.05, 0.1);
      res.headPitch = body(0, -0.2);
      res.crouch = body(0.05, 0.02);
      res.handL = _ha.copy(this.BLOCK_L);
      res.handR = _hb.copy(this.BLOCK_R);
    } else {
      // coup de pied circulaire de la jambe arrière (droite) : bas, corps ou tête
      const level = a.id === 'highkick' ? 2 : a.id === 'bodykick' ? 1 : 0;
      const impactW = _impact.copy(a.target);
      const impactL = this.root.worldToLocal(_impactL.copy(impactW));
      // la cheville dépasse la cible : c'est le tibia qui frappe
      impactL.x += [0.12, 0.13, 0.14][level];
      impactL.z -= 0.02;
      const start = a.footStart || _w.copy(STANCE_R).setY(this.ankleH);
      const chamber = _c.set(-0.05, [0.45, 0.65, 0.85][level], 0.2);
      const f = _h;
      if (rec > 0) {
        const back = _o.copy(STANCE_R).setY(this.ankleH);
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
        f.y = Math.max(f.y, this.ankleH);
      }
      // coup de pied dans le vide : la jambe continue sa course, le corps tourne avec elle
      const wo = a.whiff && rec > 0 ? Math.sin(clamp(rec / 0.6, 0, 1) * Math.PI) ** 2 : 0;
      if (wo) {
        f.x -= 0.32 * wo;
        f.z -= 0.1 * wo;
      }
      res.foot = this.root.localToWorld(_kf.copy(f));
      res.hipsYaw = body(0.4, [0.9, 1.05, 1.25][level]) + 0.45 * wo;
      res.spineYaw = body(0.1, [-0.1, -0.15, -0.2][level]);
      res.leanX = body(-0.08, [-0.12, -0.22, -0.32][level]);
      res.leanZ = body(-0.12, [-0.2, -0.32, -0.45][level]);
      res.shiftX = body(0.04, 0.07);
      res.crouch = body(-0.02, level === 2 ? -0.05 : 0.0);
      res.headPitch = body(0.05, [0.12, 0.18, 0.25][level]);
      res.handR = _o.set(-0.25, lerp(1.35, 1.05, ext * (1 - rec)), lerp(0.1, -0.2, ext * (1 - rec)));
      res.handL = _w2.copy(this.GUARD_L).setY(this.GUARD_L.y + 0.05);
      // le pied d'appui pivote (talon vers la cible) et le poids passe sur la jambe avant
      res.pivotL = body(0.3, [1.0, 1.25, 1.45][level]);
      res.heelL = body(0.2, [0.45, 0.6, 0.75][level]);
      res.shiftZ = body(0.05, 0.1);
      res.leanZ -= 0.1 * wo;
    }
    return res;
  }

  // ------------------------------------------------------------------ chute / relevé
  /**
   * Chute réaliste en deux temps : les jambes lâchent et le corps bascule
   * (animation), puis la physique prend le relais à la même vitesse.
   */
  beginCollapse({ kind, impulse, part, dir, side = 0, damping = 0.4 }) {
    this.attack = null;
    this.flurry = null;
    this.buffer.length = 0;
    this.yawOffset = 0;
    this.airY = 0;
    this.collapse = { kind, impulse: impulse.clone(), part, dir, side, damping, dur: kind === 'ko' ? 0.32 : 0.42 };
    this.prevBonePos = null;
    this.setState('collapse');
  }

  endCollapse() {
    const c = this.collapse;
    this.ragdoll.activate(c.impulse, c.part, c.damping, this.boneVelocities());
    this.setState(c.kind === 'ko' ? 'ko' : 'down');
    this.game.audio?.bodyFall();
  }

  /** Vitesse de chaque os pendant la chute animée (transmise au ragdoll). */
  boneVelocities() {
    if (!this.prevBonePos || !this.curBonePos || !this.prevDt) return null;
    const out = new Map();
    for (const [bone, p] of this.curBonePos) {
      const q = this.prevBonePos.get(bone);
      if (!q) continue;
      const v = p.clone().sub(q).divideScalar(this.prevDt);
      if (v.length() > 5) v.setLength(5);
      out.set(bone, v);
    }
    return out;
  }

  trackBones(dt) {
    if (!this.curBonePos) this.curBonePos = new Map();
    this.prevBonePos = new Map();
    for (const [b, p] of this.curBonePos) this.prevBonePos.set(b, p.clone());
    for (const n of SNAP_BONES) {
      const b = this.bones[n];
      this.curBonePos.set(b, b.getWorldPosition(this.curBonePos.get(b) || new THREE.Vector3()));
    }
    this.prevDt = dt;
  }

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
      f.planted.copy(f.stance).setY(this.ankleH);
      this.root.localToWorld(f.planted).setY(this.ankleW);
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

const _bloodCol = new THREE.Color(0x4a0306);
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
const _fp = new THREE.Vector3();
const _ha = new THREE.Vector3();
const _hb = new THREE.Vector3();
const _res = {};
// esquives : durée (s), fenêtre d'invulnérabilité (fraction de la durée), coût en énergie
const DODGES = {
  slip: { dur: 0.3, inv: [0.08, 0.8], cost: 5 },
  duck: { dur: 0.38, inv: [0.12, 0.8], cost: 7 },
  back: { dur: 0.36, inv: [0.08, 0.8], cost: 6 },
  left: { dur: 0.34, inv: [0.08, 0.78], cost: 6 },
  right: { dur: 0.34, inv: [0.08, 0.78], cost: 6 },
};
// passer sous un coup qui monte (uppercut, genou) : on se jette dedans
const DUCK_PUNISH = new Set(['uppercut', 'knee', 'flyingknee']);
// frappes qui arrivent sur le côté de la tête
const WIDE_HITS = new Set(['hook', 'overhand', 'haymaker', 'elbow', 'highkick', 'spinkick']);
const _wd = new THREE.Vector3();
const _ft = new THREE.Vector3();
const _cs = new THREE.Vector3();
const _clA = new THREE.Vector3();
const _clB = new THREE.Vector3();
const _ce = new THREE.Vector3();
const _cq = new THREE.Quaternion();
const _cq2 = new THREE.Quaternion();
const _cq3 = new THREE.Quaternion();
const _si1 = new THREE.Vector3();
const _si2 = new THREE.Vector3();
const _lp = new THREE.Vector3();
// paramètres de pose (lissés) recopiés pour le fondu au début d'un coup
const P_SCALARS = ['crouch', 'hipsYaw', 'spineYaw', 'leanX', 'leanZ', 'shiftX', 'shiftZ', 'headPitch', 'headYaw', 'headRoll',
  'raiseL', 'raiseR', 'pivotL', 'pivotR', 'heelL', 'heelR'];
const P_VECTORS = ['handL', 'handR', 'poleL', 'poleR'];

function dampVec(v, t, k, dt) {
  const f = 1 - Math.exp(-k * dt);
  v.x += (t.x - v.x) * f;
  v.y += (t.y - v.y) * f;
  v.z += (t.z - v.z) * f;
}

export { SNAP_BONES };
