import * as THREE from 'three';
import { prepareGeometry } from './damage.js';
import { prepareInjuries } from './injury.js';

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
  const restOf = new Map();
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
    restOf.set(o, out);
    // positions de repos gardées : tatouages et motifs de short y sont projetés en jeu (look.js)
    o.geometry.userData.rest = out;
    // passage normales du fichier -> espace du personnage (pour projeter les tatouages)
    o.geometry.userData.restNm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
    o.geometry.userData.restScale = new THREE.Vector3().setFromMatrixScale(o.matrixWorld).x;
    prepareGeometry(o.geometry, out, ref);
  });
  // blessures : sites anatomiques repérés à partir des yeux et des os (modèles texturés)
  const eyes = [];
  for (const [o, out] of restOf) {
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (m?.name !== 'eyes') continue;
    const c = new THREE.Vector3();
    for (let i = 0; i < out.length; i += 3) c.add(v.set(out[i], out[i + 1], out[i + 2]));
    eyes.push(c.divideScalar(out.length / 3));
  }
  let skin = null;
  for (const [o] of restOf) {
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (m?.map && o.geometry.attributes.uv && (!skin || o.geometry.attributes.position.count > skin.geometry.attributes.position.count)) skin = o;
  }
  // articulations (espace du personnage) : repères des tatouages
  const joints = {};
  for (const [k, b] of Object.entries(bones)) joints[k] = wp(b);
  container.userData.joints = joints;
  if (skin) skin.geometry.userData.joints = joints;
  if (skin && eyes.length === 2) {
    eyes.sort((a, b) => b.x - a.x); // gauche du combattant (+X) d'abord
    const b = {};
    for (const n of ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot', 'LeftForeArm', 'LeftHand', 'RightForeArm', 'RightHand']) b[n] = B(n);
    try {
      prepareInjuries(skin, restOf.get(skin), { eyeL: eyes[0], eyeR: eyes[1], b }, boneKey);
    } catch (e) {
      console.warn('Blessures non préparées :', e);
    }
  }
  container.userData.textured = textured;
  // options déclarées dans le fichier (outil tools/humans/build.py) : gants modélisés ou non, recoloration du short
  const flags = {};
  scene.traverse((o) => Object.assign(flags, o.userData?.ironcage || {}));
  container.userData.flags = flags;
  container.userData.label = label;
  return container;
}
