import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { setWorldQuat } from './ik.js';
import { CAGE_APOTHEM } from './settings.js';

// ---------------------------------------------------------------------------
// Ragdoll cannon-es construit à partir de la pose courante du squelette.
// Chaque corps rigide est centré au milieu d'un segment d'os ; à chaque frame
// on recopie l'orientation des corps dans les os (KO = ragdoll complet,
// knockdown = ragdoll amorti puis relevé).
// ---------------------------------------------------------------------------

/** Pas fixe de la physique (s) : petit pas = contacts et articulations stables. */
export const PHYSICS_DT = 1 / 120;

export function createPhysicsWorld() {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
  world.broadphase = new CANNON.SAPBroadphase(world);
  // la mise en sommeil est gérée par le ragdoll entier (voir Ragdoll.tone), jamais os par os
  world.allowSleep = true;
  world.solver.iterations = 20;
  world.solver.tolerance = 1e-5;
  const ground = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() });
  ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  ground.collisionFilterGroup = 1;
  ground.collisionFilterMask = 2;
  world.addBody(ground);
  // grillage : 8 plans verticaux orientés vers l'intérieur
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const nx = -Math.cos(a);
    const nz = -Math.sin(a);
    const wall = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() });
    wall.position.set(-nx * CAGE_APOTHEM, 0, -nz * CAGE_APOTHEM);
    // le plan cannon a sa normale sur +Z local : on l'oriente vers (nx, 0, nz)
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(nx, 0, nz));
    wall.quaternion.set(q.x, q.y, q.z, q.w);
    wall.collisionFilterGroup = 1;
    wall.collisionFilterMask = 2;
    world.addBody(wall);
  }
  const cm = world.defaultContactMaterial;
  cm.friction = 0.8;
  cm.restitution = 0.0;
  // contacts plus "mous" : pas de vibration du corps posé sur la toile
  cm.contactEquationRelaxation = 4;
  cm.frictionEquationRelaxation = 4;
  return world;
}

// bone, endBone (pour la longueur), rayon, masse, parent
const PARTS = [
  { name: 'pelvis', bone: 'Hips', end: 'Spine1', r: 0.14, mass: 12, parent: null },
  { name: 'chest', bone: 'Spine1', end: 'Neck', r: 0.15, mass: 16, parent: 'pelvis', angle: 0.45 },
  { name: 'head', bone: 'Head', end: 'HeadTop_End', r: 0.1, mass: 5, parent: 'chest', angle: 0.6, sphere: true },
  { name: 'upperArmL', bone: 'LeftArm', end: 'LeftForeArm', r: 0.05, mass: 2.5, parent: 'chest', angle: 1.4 },
  { name: 'foreArmL', bone: 'LeftForeArm', end: 'LeftHand', extra: 0.1, r: 0.05, mass: 2, parent: 'upperArmL', hinge: 'elbow', range: 2.5 },
  { name: 'upperArmR', bone: 'RightArm', end: 'RightForeArm', r: 0.05, mass: 2.5, parent: 'chest', angle: 1.4 },
  { name: 'foreArmR', bone: 'RightForeArm', end: 'RightHand', extra: 0.1, r: 0.05, mass: 2, parent: 'upperArmR', hinge: 'elbow', range: 2.5 },
  { name: 'thighL', bone: 'LeftUpLeg', end: 'LeftLeg', r: 0.08, mass: 8, parent: 'pelvis', angle: 1.1 },
  { name: 'shinL', bone: 'LeftLeg', end: 'LeftFoot', r: 0.06, mass: 4, parent: 'thighL', hinge: 'knee', range: 2.4 },
  { name: 'thighR', bone: 'RightUpLeg', end: 'RightLeg', r: 0.08, mass: 8, parent: 'pelvis', angle: 1.1 },
  { name: 'shinR', bone: 'RightLeg', end: 'RightFoot', r: 0.06, mass: 4, parent: 'thighR', hinge: 'knee', range: 2.4 },
];

// os qui ne sont pas simulés : on les remet à une pose neutre
const FREE_BONES = ['Spine', 'Spine2', 'Neck', 'LeftShoulder', 'RightShoulder', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot'];

const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _c = new THREE.Vector3();
const _sq = new THREE.Quaternion();
const TRACK = ['pelvis', 'chest', 'head', 'foreArmL', 'foreArmR', 'shinL', 'shinR'];

export class Ragdoll {
  constructor(world, fighter) {
    this.world = world;
    this.fighter = fighter;
    this.parts = [];
    this.constraints = [];
    this.active = false;
  }

  /** Construit le ragdoll depuis la pose actuelle et applique l'impulsion du coup. */
  activate(impulse, hitPart = 'head', damping = 0.35, boneVel = null) {
    this.deactivate();
    const f = this.fighter;
    const B = f.bones;
    f.root.updateMatrixWorld(true);
    const byName = {};
    const vel = new CANNON.Vec3(f.moveVel.x + f.knockVel.x, 0, f.moveVel.z + f.knockVel.z);
    for (const def of PARTS) {
      const bone = B[def.bone];
      const end = B[def.end];
      // axe de l'os vers son enfant, exprimé dans le repère local de l'os (mètres)
      const bw = bone.getWorldPosition(new THREE.Vector3());
      const ew = end.getWorldPosition(new THREE.Vector3());
      const bq = bone.getWorldQuaternion(new THREE.Quaternion());
      const invBq = bq.clone().invert();
      let len = bw.distanceTo(ew);
      const dir = ew.clone().sub(bw).applyQuaternion(invBq).normalize();
      if (def.extra) len += def.extra;
      const half = dir.clone().multiplyScalar(len / 2);
      // orientation de la forme : Y le long de l'os, X vers la gauche du modèle
      const leftL = new THREE.Vector3(1, 0, 0).applyQuaternion(f.root.quaternion).applyQuaternion(invBq);
      leftL.addScaledVector(dir, -leftL.dot(dir));
      if (leftL.lengthSq() < 1e-6) leftL.set(1, 0, 0).addScaledVector(dir, -dir.x);
      leftL.normalize();
      const fwdL = new THREE.Vector3().crossVectors(leftL, dir);
      const shapeQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(leftL, dir, fwdL));
      let shape;
      if (def.sphere) {
        shape = new CANNON.Sphere(def.r);
      } else {
        const wide = def.name === 'pelvis' || def.name === 'chest' ? 1.2 : 1;
        const deep = def.name === 'chest' ? 0.75 : 1;
        shape = new CANNON.Box(new CANNON.Vec3(def.r * wide, len / 2, def.r * deep));
      }
      bone.getWorldPosition(_p);
      bone.getWorldQuaternion(_q);
      const center = _v.copy(half).applyQuaternion(_q).add(_p);
      const body = new CANNON.Body({
        mass: def.mass,
        position: new CANNON.Vec3(center.x, center.y, center.z),
        quaternion: new CANNON.Quaternion(_q.x, _q.y, _q.z, _q.w),
        linearDamping: 0.08,
        angularDamping: damping,
      });
      body.addShape(shape, new CANNON.Vec3(0, 0, 0), new CANNON.Quaternion(shapeQ.x, shapeQ.y, shapeQ.z, shapeQ.w));
      body.collisionFilterGroup = 2;
      body.collisionFilterMask = 1;
      // vitesse héritée de la chute animée (continuité du mouvement)
      const bv = boneVel && (boneVel.get(bone) || null);
      const ev = boneVel && (boneVel.get(end) || null);
      if (bv) {
        const v = ev ? bv.clone().add(ev).multiplyScalar(0.5) : bv;
        body.velocity.set(v.x, v.y, v.z);
      } else body.velocity.copy(vel);
      // pas de sommeil os par os (un os endormi tirerait sur ses voisins : tremblements)
      body.allowSleep = false;
      this.world.addBody(body);
      const part = {
        def, bone, body, half: half.clone(), shapeQ: shapeQ.clone(),
        ext: def.sphere ? null : new THREE.Vector3(shape.halfExtents.x, shape.halfExtents.y, shape.halfExtents.z),
        dispQ: _q.clone(), dispP: new THREE.Vector3(),
      };
      byName[def.name] = part;
      this.parts.push(part);
    }
    // articulations
    const leftW = new THREE.Vector3(1, 0, 0).applyQuaternion(f.root.quaternion);
    for (const part of this.parts) {
      const def = part.def;
      if (!def.parent) continue;
      const parent = byName[def.parent];
      const jointW = part.bone.getWorldPosition(new THREE.Vector3());
      const pivotA = toLocal(parent.body, jointW);
      const pivotB = toLocal(part.body, jointW);
      const qA = bodyQuat(parent.body);
      const qB = bodyQuat(part.body);
      const invA = qA.clone().invert();
      const invB = qB.clone().invert();
      const childW = part.half.clone().normalize().applyQuaternion(qB);
      const parentW = parent.half.clone().normalize().applyQuaternion(qA);
      let axisW;
      let refW;
      let angle;
      let twist;
      if (def.hinge) {
        // coude / genou : charnière. Elle plie dans un seul sens, sans se tordre ni plier de côté.
        const bend = parentW.angleTo(childW);
        let hinge = new THREE.Vector3().crossVectors(parentW, childW);
        const anat = leftW.clone().multiplyScalar(def.hinge === 'knee' ? 1 : -1);
        anat.addScaledVector(parentW, -anat.dot(parentW)).normalize();
        let flex = bend;
        if (bend < 0.25 || hinge.lengthSq() < 1e-6) hinge = anat;
        else {
          hinge.normalize();
          if (def.hinge === 'knee' && hinge.dot(anat) < -0.3) {
            // genou en hyper-extension dans l'animation : charnière anatomique, flexion "négative"
            hinge = anat;
            flex = -bend;
          }
        }
        const mid = def.range / 2;
        axisW = parentW.clone().applyAxisAngle(hinge, mid);
        angle = Math.max(mid, Math.abs(mid - flex) + 0.05);
        refW = hinge;
        twist = 0.3;
      } else {
        // épaule, hanche, cou, colonne : rotule centrée sur la pose de départ
        axisW = childW.clone();
        angle = def.angle ?? 0.8;
        refW = leftW.clone().addScaledVector(childW, -leftW.dot(childW));
        if (refW.lengthSq() < 1e-6) refW.set(0, 0, 1).addScaledVector(childW, -childW.z);
        refW.normalize();
        twist = angle + 0.4;
      }
      const v3 = (v) => new CANNON.Vec3(v.x, v.y, v.z);
      const c = new Joint(parent.body, part.body, {
        pivotA, pivotB,
        axisA: v3(axisW.clone().applyQuaternion(invA)),
        axisB: v3(childW.clone().applyQuaternion(invB)),
        refA: v3(refW.clone().applyQuaternion(invA)),
        refB: v3(refW.clone().applyQuaternion(invB)),
        angle,
        twistAngle: twist,
        collideConnected: false,
      });
      this.world.addConstraint(c);
      this.constraints.push(c);
    }
    this.byName = byName;
    // aucun corps sous la toile au départ (sinon la physique le repousse d'un coup sec)
    let lift = 0;
    for (const part of this.parts) lift = Math.max(lift, 0.01 - this.lowestPoint(part));
    if (lift > 0) for (const part of this.parts) part.body.position.y += lift;
    for (const part of this.parts) {
      const b = part.body;
      b.previousPosition.copy(b.position);
      b.interpolatedPosition.copy(b.position);
      b.previousQuaternion.copy(b.quaternion);
      b.interpolatedQuaternion.copy(b.quaternion);
    }
    // impulsion du coup
    const target = byName[hitPart] || byName.head;
    target.body.applyImpulse(new CANNON.Vec3(impulse.x, impulse.y, impulse.z));
    byName.chest.body.applyImpulse(new CANNON.Vec3(impulse.x * 0.6, impulse.y * 0.3, impulse.z * 0.6));
    // genoux qui lâchent
    byName.pelvis.body.applyImpulse(new CANNON.Vec3(-impulse.x * 0.15, boneVel ? -3 : -8, -impulse.z * 0.15));
    this.active = true;
    this.time = 0;
    this.settled = false;
    this.calm = 0;
    this.restTime = 0;
    this.track = null;
    this.trackTimer = 0;
    this.firstApply = true;
    this.baseDamping = damping;
    for (const p of this.parts) p.body.angularDamping = Math.max(damping, 0.85);
  }

  /** Point le plus bas d'une pièce (m), pour éviter qu'elle naisse dans le sol. */
  lowestPoint(part) {
    const b = part.body;
    _c.set(b.position.x, b.position.y, b.position.z);
    if (!part.ext) return _c.y - part.def.r;
    _sq.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w).multiply(part.shapeQ);
    let low = Infinity;
    for (let i = 0; i < 8; i++) {
      _v.set(i & 1 ? part.ext.x : -part.ext.x, i & 2 ? part.ext.y : -part.ext.y, i & 4 ? part.ext.z : -part.ext.z).applyQuaternion(_sq);
      low = Math.min(low, _c.y + _v.y);
    }
    return low;
  }

  /**
   * Tonus musculaire : le corps reste un peu raide au début de la chute puis se relâche.
   * Ensuite, dès que le corps ne bouge presque plus, on freine fort puis on le fige :
   * un combattant au sol reste parfaitement immobile (plus de tremblements).
   */
  tone(dt) {
    if (!this.active || this.settled) return;
    this.time += dt;
    if (this.time < 0.9) {
      const d = THREE.MathUtils.lerp(0.85, this.baseDamping, this.time / 0.9);
      for (const p of this.parts) p.body.angularDamping = d;
    }
    // déplacement réel des parties du corps sur 0,25 s (insensible aux micro-vibrations)
    this.trackTimer += dt;
    if (this.trackTimer >= 0.25 || !this.track) {
      this.trackTimer = 0;
      let moved = 0;
      const now = TRACK.map((n) => {
        const b = this.byName[n].body.position;
        return [b.x, b.y, b.z];
      });
      if (this.track) {
        for (let i = 0; i < now.length; i++) {
          moved = Math.max(moved, Math.hypot(now[i][0] - this.track[i][0], now[i][1] - this.track[i][1], now[i][2] - this.track[i][2]));
        }
        this.lastMoved = moved;
      }
      this.track = now;
    }
    const moved = this.lastMoved ?? 1;
    if (this.time > 0.6) {
      // près du repos : amortissement fort (l'énergie résiduelle disparaît)
      const calm = THREE.MathUtils.clamp(1 - moved / 0.12, 0, 1);
      this.calm = calm;
      for (const p of this.parts) {
        p.body.linearDamping = THREE.MathUtils.lerp(0.08, 0.6, calm);
        p.body.angularDamping = Math.max(p.body.angularDamping, THREE.MathUtils.lerp(this.baseDamping, 0.97, calm));
      }
    }
    const still = moved < (this.time > 3 ? 0.04 : 0.015);
    this.restTime = still && this.time > 1.0 ? this.restTime + dt : 0;
    if (this.restTime > 0.35) this.freeze();
  }

  /** Fige le corps posé au sol. */
  freeze() {
    this.settled = true;
    for (const p of this.parts) {
      p.body.velocity.setZero();
      p.body.angularVelocity.setZero();
      p.body.sleep();
    }
  }

  setDamping(d) {
    this.baseDamping = d;
    this.time = Math.max(this.time || 0, 0.9);
    if (this.settled) return;
    for (const p of this.parts) p.body.angularDamping = Math.max(p.body.angularDamping, d);
  }

  deactivate() {
    for (const c of this.constraints) this.world.removeConstraint(c);
    for (const p of this.parts) this.world.removeBody(p.body);
    this.constraints = [];
    this.parts = [];
    this.active = false;
  }

  pelvisPosition(out) {
    const b = this.byName?.pelvis?.body;
    if (b) out.set(b.interpolatedPosition.x, b.interpolatedPosition.y, b.interpolatedPosition.z);
    return out;
  }

  /**
   * Recopie les corps physiques dans les os.
   * - positions/rotations interpolées entre deux pas de physique (mouvement fluide, même au ralenti) ;
   * - léger lissage quand le corps est presque immobile (aucune vibration visible).
   */
  applyToBones(dt = 1 / 60) {
    const f = this.fighter;
    const B = f.bones;
    for (const n of FREE_BONES) B[n].quaternion.copy(f.rest.localQ.get(B[n]));
    // lissage : nul pendant la chute, fort quand le corps se pose
    const k = this.firstApply ? 1 : this.settled ? 1 : 1 - Math.exp(-dt * THREE.MathUtils.lerp(240, 9, this.calm || 0));
    this.firstApply = false;
    for (const part of this.parts) {
      const b = part.body;
      const iq = b.interpolatedQuaternion;
      _q.set(iq.x, iq.y, iq.z, iq.w);
      if (part.dispQ.dot(_q) < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w);
      part.dispQ.slerp(_q, k);
      if (part.def.name === 'pelvis') {
        // position du bassin = centre du corps - demi-segment
        const ip = b.interpolatedPosition;
        _w.copy(part.half).applyQuaternion(part.dispQ);
        _p.set(ip.x, ip.y, ip.z).sub(_w);
        if (k >= 1) part.dispP.copy(_p);
        else part.dispP.lerp(_p, k);
        f.armature.updateWorldMatrix(true, false);
        B.Hips.position.copy(f.armature.worldToLocal(_p.copy(part.dispP)));
      }
      setWorldQuat(part.bone, part.dispQ);
      part.bone.updateMatrixWorld(true);
    }
  }
}

/**
 * Articulation : rotule (point fixe) + cône de mouvement + limite de torsion.
 * Contrairement au ConeTwistConstraint de cannon, la torsion est mesurée avec deux vecteurs
 * de référence choisis identiques au départ : l'articulation part "au repos", sans force parasite
 * (la cause des membres qui tournoyaient et tremblaient au sol).
 */
class Joint extends CANNON.ConeTwistConstraint {
  constructor(bodyA, bodyB, opts) {
    super(bodyA, bodyB, opts);
    this.refA = opts.refA;
    this.refB = opts.refB;
  }

  update() {
    CANNON.PointToPointConstraint.prototype.update.call(this);
    const cone = this.coneEquation;
    const twist = this.twistEquation;
    this.bodyA.vectorToWorldFrame(this.axisA, cone.axisA);
    this.bodyB.vectorToWorldFrame(this.axisB, cone.axisB);
    this.bodyA.vectorToWorldFrame(this.refA, twist.axisA);
    this.bodyB.vectorToWorldFrame(this.refB, twist.axisB);
    cone.angle = this.angle;
    twist.maxAngle = this.twistAngle;
  }
}

function bodyQuat(body) {
  const q = body.quaternion;
  return new THREE.Quaternion(q.x, q.y, q.z, q.w);
}

function toLocal(body, worldPoint) {
  const q = body.quaternion;
  const inv = new THREE.Quaternion(q.x, q.y, q.z, q.w).invert();
  const v = worldPoint.clone().sub(new THREE.Vector3(body.position.x, body.position.y, body.position.z)).applyQuaternion(inv);
  return new CANNON.Vec3(v.x, v.y, v.z);
}
