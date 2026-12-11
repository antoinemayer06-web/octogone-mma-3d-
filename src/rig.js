import * as THREE from 'three';
import { prepareGeometry } from './damage.js';

// ---------------------------------------------------------------------------
// Normalisation d'un modèle humanoïde importé (squelette au nommage Mixamo,
// avec ou sans préfixe « mixamorig ») : orientation face à +Z, gauche du
// personnage sur +X, pieds au sol, hauteur 1,80 m. Fonctionne avec le Xbot
// fourni, les exports Mixamo (FBX converti en GLB), ReadyPlayerMe, etc.
// ---------------------------------------------------------------------------

export const TARGET_HEIGHT = 1.8;

export function boneKey(name) {
  return name.replace(/^mixamorig\d*[:_]?/i, '');
}

export function findBones(root) {
  const bones = {};
  root.traverse((o) => {
    if (o.isBone) {
      const k = boneKey(o.name);
      if (!bones[k]) bones[k] = o;
    }
  });
  return bones;
}

const REQUIRED = [
  'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
  'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand',
  'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot',
];

/**
 * Prépare un modèle chargé (gltf.scene) et renvoie un conteneur prêt à être cloné.
 * Lève une erreur si le squelette n'est pas compatible.
 */
export function prepareTemplate(scene, label = 'modèle') {
  const bones = findBones(scene);
  const missing = REQUIRED.filter((n) => !bones[n]);
  if (missing.length) throw new Error(`${label} : os manquants (${missing.join(', ')})`);
  // Spine1/Spine2 absents sur certains rigs : non géré (Mixamo les a toujours)

  // on part de la pose du fichier (pose de bind, en T ou en A)

  const container = new THREE.Group();
  const norm = new THREE.Group();
  container.add(norm);
  norm.add(scene);
  container.updateMatrixWorld(true);

  const wp = (b) => b.getWorldPosition(new THREE.Vector3());
  // orientation : gauche du personnage vers +X, regard vers +Z
  const right = wp(bones.LeftArm).sub(wp(bones.RightArm)).setY(0).normalize();
  const yaw = Math.atan2(right.z, right.x);
  norm.rotation.y = yaw;
  container.updateMatrixWorld(true);

  // hauteur à partir des os (plus fiable que la boîte englobante)
  const top = bones.HeadTop_End ? wp(bones.HeadTop_End).y : wp(bones.Head).y + 0.1 * (wp(bones.Head).y - wp(bones.Hips).y);
  const footY = Math.min(wp(bones.LeftFoot).y, wp(bones.RightFoot).y);
  const legLen = wp(bones.LeftUpLeg).distanceTo(wp(bones.LeftLeg)) + wp(bones.LeftLeg).distanceTo(wp(bones.LeftFoot));
  const bottom = footY - legLen * 0.095; // cheville -> sol
  const h = top - bottom;
  const s = TARGET_HEIGHT / h;
  norm.scale.setScalar(s);
  container.updateMatrixWorld(true);
  const hips = wp(bones.Hips);
  const newBottom = (Math.min(wp(bones.LeftFoot).y, wp(bones.RightFoot).y)) - legLen * s * 0.095;
  norm.position.set(-hips.x, -newBottom, -hips.z);
  container.updateMatrixWorld(true);

  // repères pour la texture de dégâts
  const B = (n) => wp(bones[n]);
  const headTop = bones.HeadTop_End ? B('HeadTop_End') : B('Head').add(new THREE.Vector3(0, 0.17, 0));
  const ref = {
    headC: B('Head').lerp(headTop, 0.33),
    neckY: B('Neck').y,
    hipsY: B('Hips').y,
    shoulderX: Math.abs(B('LeftArm').x),
    legX: Math.abs(B('LeftUpLeg').x),
  };

  let textured = false;
  const v = new THREE.Vector3();
  scene.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    o.frustumCulled = false;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.some((m) => m.map)) textured = true;
    if (o.geometry.userData.dmgPrepared) return;
    // positions en pose de repos, dans l'espace normalisé du conteneur
    const pos = o.geometry.attributes.position;
    const out = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      o.getVertexPosition(i, v); // applique le skinning
      o.localToWorld(v);
      out[i * 3] = v.x;
      out[i * 3 + 1] = v.y;
      out[i * 3 + 2] = v.z;
    }
    prepareGeometry(o.geometry, out, ref);
  });
  container.userData.textured = textured;
  // options déclarées dans le fichier (outil tools/humans/build.py) : gants modélisés ou non, recoloration du short
  const flags = {};
  scene.traverse((o) => Object.assign(flags, o.userData?.ironcage || {}));
  container.userData.flags = flags;
  container.userData.label = label;
  return container;
}
