import * as THREE from 'three';

// IK à deux os analytique (bras, jambes) pour un squelette dont la pose de repos
// a toutes ses rotations locales à l'identité (cas du modèle Mixamo Xbot).

const _A = new THREE.Vector3();
const _B = new THREE.Vector3();
const _C = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _n = new THREE.Vector3();
const _elbow = new THREE.Vector3();
const _up = new THREE.Vector3();
const _low = new THREE.Vector3();
const _bend = new THREE.Vector3();
const _rx = new THREE.Vector3();
const _ry = new THREE.Vector3();
const _rz = new THREE.Vector3();
const _tz = new THREE.Vector3();
const _m1 = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _pq = new THREE.Quaternion();
const _t = new THREE.Vector3();
const _np = new THREE.Vector3();
const _ax = new THREE.Vector3();
// déplacement max. (m) du coude / genou d'une image à l'autre quand le plan du membre tourne
// (évite les retournements brusques ; un membre très plié tourne donc moins vite)
const MAX_BEND_MOVE = 0.06;

export function setWorldQuat(bone, qWorld) {
  bone.parent.getWorldQuaternion(_pq);
  bone.quaternion.copy(_pq.invert().multiply(qWorld));
}

/** Quaternion monde qui amène (restDir, restBend) sur (dir, bend). rootQ = orientation de repos. */
function frameQuat(restDir, restBend, rootQ, dir, bend, out) {
  // les axes locaux des os au repos coïncident avec les axes du modèle :
  // le quaternion monde recherché envoie directement restDir -> dir.
  _rx.copy(restDir);
  _ry.copy(restBend);
  _rz.crossVectors(_rx, _ry);
  _tz.crossVectors(dir, bend);
  _m1.makeBasis(dir, bend, _tz);
  _m2.makeBasis(_rx, _ry, _rz).transpose();
  _m1.multiply(_m2);
  return out.setFromRotationMatrix(_m1);
}

/**
 * chain = { upper, lower, end, restDirU, restDirL, restBendU, restBendL, l1, l2 }
 * target, pole : Vector3 monde (pole = direction vers laquelle pointe le coude / genou)
 */
export function solveTwoBone(chain, target, poleDir, rootQ) {
  const { upper, lower } = chain;
  upper.getWorldPosition(_A);
  // longueurs en mètres « monde » (le combattant peut être mis à l'échelle : catégories de poids)
  const sc = chain.scale || 1;
  const l1 = chain.l1 * sc;
  const l2 = chain.l2 * sc;
  _dir.subVectors(target, _A);
  let d = _dir.length();
  if (d < 1e-5) {
    _dir.set(0, -1, 0);
    d = 1e-5;
  }
  _dir.divideScalar(d);
  d = THREE.MathUtils.clamp(d, Math.abs(l1 - l2) + 0.02 * sc, (l1 + l2) * (chain.maxExt || 0.9995));
  // direction du pôle orthogonale à l'axe
  _n.copy(poleDir).addScaledVector(_dir, -poleDir.dot(_dir));
  const pl = _n.length() / Math.max(1e-6, poleDir.length()); // sinus de l'angle pôle / membre
  if (_n.lengthSq() < 1e-8) {
    _n.set(0, -1, 0).addScaledVector(_dir, -_dir.y);
    if (_n.lengthSq() < 1e-8) _n.set(1, 0, 0);
  }
  _n.normalize();
  // pôle presque dans l'axe du membre (poing près de l'épaule, épaule qui tourne...) : sa direction
  // devient instable et le coude « saute » d'un côté à l'autre. On garde alors le pli précédent.
  if (chain.lastN && pl < 0.55) {
    _np.copy(chain.lastN).addScaledVector(_dir, -chain.lastN.dot(_dir));
    if (_np.lengthSq() > 1e-6) {
      const u = 1 - pl / 0.55;
      const w = u * u * (3 - 2 * u);
      _n.multiplyScalar(1 - w).addScaledVector(_np.normalize(), w);
      if (_n.lengthSq() < 1e-8) _n.copy(_np);
      _n.normalize();
    }
  }
  if (chain.lastN) {
    // le coude ne peut pas changer de côté d'un coup : il tourne autour du membre, vite mais progressivement
    _np.copy(chain.lastN).addScaledVector(_dir, -chain.lastN.dot(_dir));
    if (_np.lengthSq() > 1e-6) {
      _np.normalize();
      const ang = Math.acos(THREE.MathUtils.clamp(_np.dot(_n), -1, 1));
      const a0 = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
      const h0 = Math.sqrt(Math.max(0, l1 * l1 - a0 * a0));
      const maxTurn = THREE.MathUtils.clamp(MAX_BEND_MOVE / Math.max(h0, 0.05), 0.1, 0.35);
      if (ang > maxTurn) {
        const sgn = _ax.crossVectors(_np, _n).dot(_dir) >= 0 ? 1 : -1;
        _n.copy(_np).applyAxisAngle(_dir, sgn * maxTurn);
      }
    }
  }
  (chain.lastN || (chain.lastN = new THREE.Vector3())).copy(_n);
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  _elbow.copy(_A).addScaledVector(_dir, a).addScaledVector(_n, h);
  _t.copy(_A).addScaledVector(_dir, d);
  _up.subVectors(_elbow, _A).normalize();
  _low.subVectors(_t, _elbow).normalize();
  _bend.crossVectors(_n, _dir).normalize();

  frameQuat(chain.restDirU, chain.restBendU, rootQ, _up, _bend, _q);
  _q.multiply(chain.restQU);
  setWorldQuat(upper, _q);
  upper.updateMatrixWorld(true);
  // orthogonalise le pli pour l'os inférieur
  frameQuat(chain.restDirL, chain.restBendL, rootQ, _low, _bend, _q);
  _q.multiply(chain.restQL);
  setWorldQuat(lower, _q);
  lower.updateMatrixWorld(true);
  return _elbow;
}

/**
 * Prépare une chaîne à partir de la pose de repos. À appeler quand la racine du
 * combattant est à l'identité (espace monde = espace modèle).
 * bendToward = direction (espace modèle) vers laquelle le membre se plie.
 */
export function makeChain(upper, lower, end, bendToward) {
  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  upper.updateWorldMatrix(true, true);
  upper.getWorldPosition(p0);
  lower.getWorldPosition(p1);
  end.getWorldPosition(p2);
  const restDirU = p1.clone().sub(p0).normalize();
  const restDirL = p2.clone().sub(p1).normalize();
  const restBendU = new THREE.Vector3().crossVectors(restDirU, bendToward).normalize();
  // membre déjà plié au repos (ex. modèle sculpté en garde) : on prend le vrai axe du pli
  const hinge = new THREE.Vector3().crossVectors(restDirU, restDirL);
  if (hinge.length() > 0.25) {
    hinge.normalize();
    if (hinge.dot(restBendU) < 0) hinge.negate();
    restBendU.copy(hinge);
  }
  // l'axe du pli est commun aux deux os
  const restBendL = restBendU.clone().addScaledVector(restDirL, -restBendU.dot(restDirL)).normalize();
  return {
    upper, lower, end, restDirU, restDirL, restBendU, restBendL,
    restQU: upper.getWorldQuaternion(new THREE.Quaternion()),
    restQL: lower.getWorldQuaternion(new THREE.Quaternion()),
    l1: p0.distanceTo(p1), l2: p1.distanceTo(p2),
  };
}
