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

export function createPhysicsWorld() {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
  world.broadphase = new CANNON.SAPBroadphase(world);
  world.allowSleep = true;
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
  world.defaultContactMaterial.friction = 0.7;
  world.defaultContactMaterial.restitution = 0.05;
  return world;
}

// bone, endBone (pour la longueur), rayon, masse, parent
const PARTS = [
  { name: 'pelvis', bone: 'Hips', end: 'Spine1', r: 0.14, mass: 12, parent: null },
  { name: 'chest', bone: 'Spine1', end: 'Neck', r: 0.15, mass: 16, parent: 'pelvis', angle: 0.45 },
  { name: 'head', bone: 'Head', end: 'HeadTop_End', r: 0.1, mass: 5, parent: 'chest', angle: 0.6, sphere: true },
  { name: 'upperArmL', bone: 'LeftArm', end: 'LeftForeArm', r: 0.05, mass: 2.5, parent: 'chest', angle: 1.4 },
  { name: 'foreArmL', bone: 'LeftForeArm', end: 'LeftHand', extra: 0.1, r: 0.05, mass: 2, parent: 'upperArmL', angle: 1.3 },
  { name: 'upperArmR', bone: 'RightArm', end: 'RightForeArm', r: 0.05, mass: 2.5, parent: 'chest', angle: 1.4 },
  { name: 'foreArmR', bone: 'RightForeArm', end: 'RightHand', extra: 0.1, r: 0.05, mass: 2, parent: 'upperArmR', angle: 1.3 },
  { name: 'thighL', bone: 'LeftUpLeg', end: 'LeftLeg', r: 0.08, mass: 8, parent: 'pelvis', angle: 1.1 },
  { name: 'shinL', bone: 'LeftLeg', end: 'LeftFoot', r: 0.06, mass: 4, parent: 'thighL', angle: 1.0 },
  { name: 'thighR', bone: 'RightUpLeg', end: 'RightLeg', r: 0.08, mass: 8, parent: 'pelvis', angle: 1.1 },
  { name: 'shinR', bone: 'RightLeg', end: 'RightFoot', r: 0.06, mass: 4, parent: 'thighR', angle: 1.0 },
];

// os qui ne sont pas simulés : on les remet à une pose neutre
const FREE_BONES = ['Spine', 'Spine2', 'Neck', 'LeftShoulder', 'RightShoulder', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot'];

const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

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
      body.sleepSpeedLimit = 0.15;
      body.sleepTimeLimit = 0.6;
      this.world.addBody(body);
      const part = { def, bone, body, half: half.clone() };
      byName[def.name] = part;
      this.parts.push(part);
    }
    // articulations
    for (const part of this.parts) {
      const def = part.def;
      if (!def.parent) continue;
      const parent = byName[def.parent];
      const jointW = part.bone.getWorldPosition(new THREE.Vector3());
      const pivotA = toLocal(parent.body, jointW);
      const pivotB = toLocal(part.body, jointW);
      const axisB = part.half.clone().normalize();
      // axe de l'enfant exprimé dans le repère du parent (pose actuelle)
      const qa = parent.body.quaternion;
      const qb = part.body.quaternion;
      const qA = new THREE.Quaternion(qa.x, qa.y, qa.z, qa.w);
      const qB = new THREE.Quaternion(qb.x, qb.y, qb.z, qb.w);
      const axisA = axisB.clone().applyQuaternion(qB).applyQuaternion(qA.clone().invert());
      const c = new CANNON.ConeTwistConstraint(parent.body, part.body, {
        pivotA, pivotB,
        axisA: new CANNON.Vec3(axisA.x, axisA.y, axisA.z),
        axisB: new CANNON.Vec3(axisB.x, axisB.y, axisB.z),
        angle: def.angle ?? 0.8,
        twistAngle: 0.35,
        collideConnected: false,
      });
      this.world.addConstraint(c);
      this.constraints.push(c);
    }
    this.byName = byName;
    // impulsion du coup
    const target = byName[hitPart] || byName.head;
    target.body.applyImpulse(new CANNON.Vec3(impulse.x, impulse.y, impulse.z));
    byName.chest.body.applyImpulse(new CANNON.Vec3(impulse.x * 0.6, impulse.y * 0.3, impulse.z * 0.6));
    // genoux qui lâchent
    byName.pelvis.body.applyImpulse(new CANNON.Vec3(-impulse.x * 0.15, boneVel ? -3 : -8, -impulse.z * 0.15));
    this.active = true;
    this.time = 0;
    this.baseDamping = damping;
    for (const p of this.parts) p.body.angularDamping = Math.max(damping, 0.85);
  }

  /** Tonus musculaire : le corps reste un peu raide au début de la chute puis se relâche. */
  tone(dt) {
    if (!this.active) return;
    this.time += dt;
    if (this.time < 0.9) {
      const d = THREE.MathUtils.lerp(0.85, this.baseDamping, this.time / 0.9);
      for (const p of this.parts) p.body.angularDamping = d;
    }
  }

  setDamping(d) {
    this.baseDamping = d;
    this.time = Math.max(this.time || 0, 0.9);
    for (const p of this.parts) p.body.angularDamping = d;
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
    if (b) out.set(b.position.x, b.position.y, b.position.z);
    return out;
  }

  /** Recopie les corps physiques dans les os. */
  applyToBones() {
    const f = this.fighter;
    const B = f.bones;
    for (const n of FREE_BONES) B[n].quaternion.copy(f.rest.localQ.get(B[n]));
    for (const part of this.parts) {
      const b = part.body;
      _q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
      if (part.def.name === 'pelvis') {
        // position du bassin = centre du corps - demi-segment
        _w.copy(part.half).applyQuaternion(_q);
        _p.set(b.position.x, b.position.y, b.position.z).sub(_w);
        f.armature.updateWorldMatrix(true, false);
        B.Hips.position.copy(f.armature.worldToLocal(_p));
      }
      setWorldQuat(part.bone, _q);
      part.bone.updateMatrixWorld(true);
    }
  }
}

function toLocal(body, worldPoint) {
  const q = body.quaternion;
  const inv = new THREE.Quaternion(q.x, q.y, q.z, q.w).invert();
  const v = worldPoint.clone().sub(new THREE.Vector3(body.position.x, body.position.y, body.position.z)).applyQuaternion(inv);
  return new CANNON.Vec3(v.x, v.y, v.z);
}
