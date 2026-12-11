// ---------------------------------------------------------------------------
// Auto-rig d'un personnage « statue » (GLB sans squelette, ex. Sketchfab) :
// crée un squelette au nommage Mixamo à partir de repères (tools/rigs/*.json),
// calcule les poids de skinning (distance aux os + test de visibilité à
// l'intérieur du maillage + lissage), et écrit un GLB skinné prêt pour le jeu.
//
//   node tools/autorig.mjs entree.glb sortie.glb tools/rigs/modele.json [--joints]
//
// --joints : affiche seulement les articulations (après recentrage), sans écrire.
// ---------------------------------------------------------------------------
import fs from 'node:fs';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const [input, output, cfgPath, flag] = process.argv.slice(2);
const flagJoints = flag === '--joints';
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));

// ------------------------------------------------------------------ lecture GLB
function readGLB(buf) {
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  const binLen = buf.readUInt32LE(20 + jsonLen);
  return { json, bin: buf.subarray(binStart, binStart + binLen) };
}
const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function readAccessor(json, bin, i) {
  const a = json.accessors[i];
  const bv = json.bufferViews[a.bufferView];
  const T = COMP[a.componentType];
  const n = NCOMP[a.type];
  const off = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const stride = bv.byteStride || n * T.BYTES_PER_ELEMENT;
  const out = new T(a.count * n);
  const dv = new DataView(bin.buffer, bin.byteOffset);
  for (let k = 0; k < a.count; k++) {
    for (let c = 0; c < n; c++) {
      const o = off + k * stride + c * T.BYTES_PER_ELEMENT;
      out[k * n + c] =
        T === Float32Array ? dv.getFloat32(o, true)
        : T === Uint32Array ? dv.getUint32(o, true)
        : T === Uint16Array ? dv.getUint16(o, true)
        : dv.getUint8(o);
    }
  }
  return out;
}
function nodeMatrix(n) {
  const m = new THREE.Matrix4();
  if (n.matrix) return m.fromArray(n.matrix);
  return m.compose(
    new THREE.Vector3(...(n.translation || [0, 0, 0])),
    new THREE.Quaternion(...(n.rotation || [0, 0, 0, 1])),
    new THREE.Vector3(...(n.scale || [1, 1, 1])),
  );
}

const src = readGLB(fs.readFileSync(input));
const J = src.json;
// premier nœud maillé + sa matrice monde
let meshNode = null;
let meshWorld = null;
(function walk(ids, parentM) {
  for (const id of ids) {
    const n = J.nodes[id];
    const m = parentM.clone().multiply(nodeMatrix(n));
    if (n.mesh !== undefined && !meshNode) {
      meshNode = n;
      meshWorld = m;
    }
    if (n.children) walk(n.children, m);
  }
})(J.scenes[J.scene || 0].nodes, new THREE.Matrix4());
const prim = J.meshes[meshNode.mesh].primitives[0];
const pos = readAccessor(J, src.bin, prim.attributes.POSITION);
const nor = readAccessor(J, src.bin, prim.attributes.NORMAL);
const uv = readAccessor(J, src.bin, prim.attributes.TEXCOORD_0);
const index = readAccessor(J, src.bin, prim.indices);
const nv = pos.length / 3;
// cuit la transformation des nœuds dans la géométrie
{
  const nm = new THREE.Matrix3().getNormalMatrix(meshWorld);
  const v = new THREE.Vector3();
  for (let i = 0; i < nv; i++) {
    v.fromArray(pos, i * 3).applyMatrix4(meshWorld).toArray(pos, i * 3);
    v.fromArray(nor, i * 3).applyMatrix3(nm).normalize().toArray(nor, i * 3);
  }
}
const P = (i) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);

// ------------------------------------------------------------------ squelette
const PARENT = {
  Hips: null, Spine: 'Hips', Spine1: 'Spine', Spine2: 'Spine1', Neck: 'Spine2', Head: 'Neck', HeadTop_End: 'Head',
};
for (const s of ['Left', 'Right']) {
  Object.assign(PARENT, {
    [`${s}Shoulder`]: 'Spine2', [`${s}Arm`]: `${s}Shoulder`, [`${s}ForeArm`]: `${s}Arm`, [`${s}Hand`]: `${s}ForeArm`,
    [`${s}HandMiddle1`]: `${s}Hand`,
    [`${s}UpLeg`]: 'Hips', [`${s}Leg`]: `${s}UpLeg`, [`${s}Foot`]: `${s}Leg`, [`${s}ToeBase`]: `${s}Foot`,
    [`${s}Toe_End`]: `${s}ToeBase`,
  });
}
const NAMES = Object.keys(PARENT);
const LEAVES = new Set(['HeadTop_End', 'LeftHandMiddle1', 'RightHandMiddle1', 'LeftToe_End', 'RightToe_End']);

// repères : côté gauche donné, côté droit = miroir en X (sauf si précisé)
const joints = {};
for (const [name, p] of Object.entries(cfg.joints)) {
  joints[name] = new THREE.Vector3(...p);
  if (name.startsWith('Left') && !cfg.joints['Right' + name.slice(4)]) {
    joints['Right' + name.slice(4)] = new THREE.Vector3(-p[0], p[1], p[2]);
  }
}
for (const n of NAMES) if (!joints[n]) throw new Error('repère manquant : ' + n);

// recentrage : milieu de la section du membre autour du repère
function recenter(name, axis, r, half, keep = []) {
  const p = joints[name];
  const a = new THREE.Vector3(...axis).normalize();
  const u = new THREE.Vector3(0, 0, 1).cross(a);
  if (u.lengthSq() < 1e-4) u.set(1, 0, 0).cross(a);
  u.normalize();
  const w = new THREE.Vector3().crossVectors(a, u);
  let mnU = Infinity, mxU = -Infinity, mnW = Infinity, mxW = -Infinity, cnt = 0;
  const d = new THREE.Vector3();
  for (let i = 0; i < nv; i++) {
    d.set(pos[i * 3] - p.x, pos[i * 3 + 1] - p.y, pos[i * 3 + 2] - p.z);
    const t = d.dot(a);
    if (Math.abs(t) > half) continue;
    const du = d.dot(u);
    const dw = d.dot(w);
    if (du * du + dw * dw > r * r) continue;
    cnt++;
    mnU = Math.min(mnU, du); mxU = Math.max(mxU, du);
    mnW = Math.min(mnW, dw); mxW = Math.max(mxW, dw);
  }
  if (cnt < 8) return;
  const np = p.clone().addScaledVector(u, (mnU + mxU) / 2).addScaledVector(w, (mnW + mxW) / 2);
  for (const k of keep) np[k] = p[k];
  p.copy(np);
}
for (const [name, axis, r, half, keep, bias] of cfg.recenter || []) {
  const names = name.startsWith('*') ? ['Left' + name.slice(1), 'Right' + name.slice(1)] : [name];
  for (const n of names) {
    const ax = n.startsWith('Right') ? [-axis[0], axis[1], axis[2]] : axis;
    recenter(n, ax, r, half, keep || []);
    if (bias) joints[n].add(new THREE.Vector3(n.startsWith('Right') ? -bias[0] : bias[0], bias[1], bias[2]));
  }
}
if (flagJoints) {
  for (const n of NAMES) console.log(n.padEnd(18), joints[n].toArray().map((x) => x.toFixed(3)).join('  '));
  fs.writeFileSync(output, JSON.stringify(Object.fromEntries(NAMES.map((n) => [n, joints[n].toArray()]))));
  process.exit(0);
}

// ------------------------------------------------------------------ poids
// segment de chaque os déformant : de l'articulation vers son enfant principal
const CHILD = { Hips: 'Spine', Spine: 'Spine1', Spine1: 'Spine2', Spine2: 'Neck', Neck: 'Head', Head: 'HeadTop_End' };
for (const s of ['Left', 'Right']) {
  Object.assign(CHILD, {
    [`${s}Shoulder`]: `${s}Arm`, [`${s}Arm`]: `${s}ForeArm`, [`${s}ForeArm`]: `${s}Hand`, [`${s}Hand`]: `${s}HandMiddle1`,
    [`${s}UpLeg`]: `${s}Leg`, [`${s}Leg`]: `${s}Foot`, [`${s}Foot`]: `${s}ToeBase`, [`${s}ToeBase`]: `${s}Toe_End`,
  });
}
const DEFORM = NAMES.filter((n) => !LEAVES.has(n));
const segs = DEFORM.map((n) => {
  let a = joints[n].clone();
  let b = joints[CHILD[n]].clone();
  if (n === 'Hips') a = a.clone().lerp(joints.LeftUpLeg.clone().lerp(joints.RightUpLeg, 0.5), 1.0).add(new THREE.Vector3(0, -0.03, 0));
  if (n.endsWith('Hand')) b = b.clone().lerp(a, -0.15); // poing entier
  return { n, a, b };
});
function closestOnSeg(p, s, out) {
  const ab = s.b.clone().sub(s.a);
  const t = THREE.MathUtils.clamp(p.clone().sub(s.a).dot(ab) / ab.lengthSq(), 0, 1);
  return out.copy(s.a).addScaledVector(ab, t);
}

const geom = new THREE.BufferGeometry();
geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
geom.setIndex(new THREE.BufferAttribute(index, 1));
const bvh = new MeshBVH(geom);
const ray = new THREE.Ray();

const NB = DEFORM.length;
const W = new Float32Array(nv * NB);
const c = new THREE.Vector3();
const dir = new THREE.Vector3();
let blind = 0;
for (let i = 0; i < nv; i++) {
  const p = P(i);
  const n = new THREE.Vector3(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]);
  const ds = segs.map((s, k) => ({ k, d: closestOnSeg(p, s, new THREE.Vector3()).distanceTo(p), c: closestOnSeg(p, s, new THREE.Vector3()) }));
  ds.sort((x, y) => x.d - y.d);
  const dmin = ds[0].d;
  const vis = [];
  for (const e of ds) {
    if (e.d > dmin * 1.6 + 0.02 || vis.length >= 4) break;
    const o = p.clone().addScaledVector(n, -0.004);
    dir.subVectors(e.c, o);
    const L = dir.length();
    dir.divideScalar(L);
    ray.set(o, dir);
    const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0.0005, Math.max(0.001, L - 0.003));
    if (!hit) vis.push(e);
  }
  if (!vis.length) {
    vis.push(ds[0]);
    blind++;
  }
  const dv = vis[0].d;
  for (const e of vis) {
    if (e.d > dv * 1.35 + 0.015) continue;
    W[i * NB + e.k] = 1 / Math.pow(e.d + 0.01, 4);
  }
  let sum = 0;
  for (let k = 0; k < NB; k++) sum += W[i * NB + k];
  for (let k = 0; k < NB; k++) W[i * NB + k] /= sum;
}
// lissage sur le maillage (voisinage topologique)
const nbrs = Array.from({ length: nv }, () => new Set());
for (let t = 0; t < index.length; t += 3) {
  const [a, b, d] = [index[t], index[t + 1], index[t + 2]];
  nbrs[a].add(b).add(d); nbrs[b].add(a).add(d); nbrs[d].add(a).add(b);
}
// soude les sommets dupliqués (coutures UV) pour que le lissage traverse les coutures
{
  const key = (i) => `${Math.round(pos[i * 3] * 1e4)},${Math.round(pos[i * 3 + 1] * 1e4)},${Math.round(pos[i * 3 + 2] * 1e4)}`;
  const groups = new Map();
  for (let i = 0; i < nv; i++) {
    const k = key(i);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(i);
  }
  for (const g of groups.values()) if (g.length > 1) for (const a of g) for (const b of g) if (a !== b) for (const x of nbrs[b]) nbrs[a].add(x);
}
const iters = cfg.smooth ?? 4;
let cur = W;
for (let it = 0; it < iters; it++) {
  const nx = new Float32Array(cur.length);
  for (let i = 0; i < nv; i++) {
    const ns = nbrs[i];
    for (let k = 0; k < NB; k++) {
      let s = 0;
      for (const j of ns) s += cur[j * NB + k];
      nx[i * NB + k] = cur[i * NB + k] * 0.5 + (ns.size ? (s / ns.size) * 0.5 : cur[i * NB + k] * 0.5);
    }
  }
  cur = nx;
}
// 4 influences max
const JOINT_INDEX = Object.fromEntries(NAMES.map((n, i) => [n, i]));
const jointsArr = new Uint16Array(nv * 4);
const weightsArr = new Float32Array(nv * 4);
for (let i = 0; i < nv; i++) {
  const list = [];
  for (let k = 0; k < NB; k++) if (cur[i * NB + k] > 0.01) list.push([k, cur[i * NB + k]]);
  list.sort((a, b) => b[1] - a[1]);
  const top = list.slice(0, 4);
  const s = top.reduce((a, b) => a + b[1], 0);
  top.forEach(([k, w], j) => {
    jointsArr[i * 4 + j] = JOINT_INDEX[DEFORM[k]];
    weightsArr[i * 4 + j] = w / s;
  });
}
console.log(`${nv} sommets, ${blind} sans os visible (os le plus proche utilisé)`);

// ------------------------------------------------------------------ écriture GLB
function writeOut(outPath, srcJ, srcBin, pos, nor, uv, index, joints) {
  const nv = pos.length / 3;
  const chunks = [];
  let binLen = 0;
  const views = [];
  function addView(bytes, target) {
    const pad = (4 - (binLen % 4)) % 4;
    if (pad) { chunks.push(Buffer.alloc(pad)); binLen += pad; }
    views.push({ buffer: 0, byteOffset: binLen, byteLength: bytes.byteLength, ...(target ? { target } : {}) });
    chunks.push(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    binLen += bytes.byteLength;
    return views.length - 1;
  }
  const accessors = [];
  function addAccessor(arr, type, componentType, target, minmax = false) {
    const view = addView(arr, target);
    const n = NCOMP[type];
    const acc = { bufferView: view, componentType, count: arr.length / n, type };
    if (minmax) {
      const mn = Array(n).fill(Infinity);
      const mx = Array(n).fill(-Infinity);
      for (let i = 0; i < arr.length; i++) { mn[i % n] = Math.min(mn[i % n], arr[i]); mx[i % n] = Math.max(mx[i % n], arr[i]); }
      acc.min = mn; acc.max = mx;
    }
    accessors.push(acc);
    return accessors.length - 1;
  }
  const aPos = addAccessor(pos, 'VEC3', 5126, 34962, true);
  const aNor = addAccessor(nor, 'VEC3', 5126, 34962);
  const aUv = addAccessor(uv, 'VEC2', 5126, 34962);
  const aJ = addAccessor(jointsArr, 'VEC4', 5123, 34962);
  const aW = addAccessor(weightsArr, 'VEC4', 5126, 34962);
  const idx = nv < 65536 ? Uint16Array.from(index) : Uint32Array.from(index);
  const aIdx = addAccessor(idx, 'SCALAR', idx instanceof Uint16Array ? 5123 : 5125, 34963);
  const ibm = new Float32Array(NAMES.length * 16);
  NAMES.forEach((n, i) => new THREE.Matrix4().makeTranslation(-joints[n].x, -joints[n].y, -joints[n].z).toArray(ibm, i * 16));
  const aIbm = addAccessor(ibm, 'MAT4', 5126);

  // textures : couleur (+ rugosité/métal si le fichier en a une)
  const srcMat = srcJ.materials?.[srcJ.meshes[0].primitives[0].material ?? 0] || {};
  const pbr = srcMat.pbrMetallicRoughness || {};
  const colorTex = cfg.colorTexture ?? pbr.baseColorTexture?.index ?? 0;
  const mrTex = cfg.colorTexture === undefined ? pbr.metallicRoughnessTexture?.index : undefined;
  const images = [];
  const textures = [];
  function addTex(ti) {
    const img = srcJ.images[srcJ.textures[ti].source];
    const ibv = srcJ.bufferViews[img.bufferView];
    const bytes = srcBin.subarray(ibv.byteOffset || 0, (ibv.byteOffset || 0) + ibv.byteLength);
    images.push({ bufferView: addView(new Uint8Array(bytes)), mimeType: img.mimeType });
    textures.push({ source: images.length - 1, sampler: 0 });
    return textures.length - 1;
  }
  const material = { name: 'Body', doubleSided: true, pbrMetallicRoughness: { baseColorTexture: { index: addTex(colorTex) }, metallicFactor: 0 } };
  if (mrTex !== undefined) {
    material.pbrMetallicRoughness.metallicRoughnessTexture = { index: addTex(mrTex) };
    material.pbrMetallicRoughness.roughnessFactor = cfg.roughness ?? 1;
  } else {
    material.pbrMetallicRoughness.roughnessFactor = cfg.roughness ?? 0.62;
  }

  const nodes = [];
  nodes.push({ name: 'Armature', children: [], extras: { ironcage: cfg.flags || {} } });
  nodes.push({ name: 'Body', mesh: 0, skin: 0 });
  nodes[0].children.push(1);
  const nodeOf = {};
  for (const n of NAMES) {
    nodeOf[n] = nodes.length;
    const par = PARENT[n];
    const t = par ? joints[n].clone().sub(joints[par]) : joints[n].clone();
    nodes.push({ name: 'mixamorig:' + n, translation: t.toArray() });
  }
  for (const n of NAMES) {
    const par = PARENT[n];
    const holder = par ? nodes[nodeOf[par]] : nodes[0];
    (holder.children ||= []).push(nodeOf[n]);
  }
  const gltf = {
    asset: { version: '2.0', generator: 'ironcage autorig', extras: srcJ.asset.extras },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes,
    meshes: [{ name: 'Body', primitives: [{ attributes: { POSITION: aPos, NORMAL: aNor, TEXCOORD_0: aUv, JOINTS_0: aJ, WEIGHTS_0: aW }, indices: aIdx, material: 0 }] }],
    skins: [{ joints: NAMES.map((n) => nodeOf[n]), inverseBindMatrices: aIbm, skeleton: nodeOf.Hips }],
    materials: [material],
    textures,
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    images,
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: 0 }],
  };
  let binBuf = Buffer.concat(chunks);
  binBuf = Buffer.concat([binBuf, Buffer.alloc((4 - (binBuf.length % 4)) % 4)]);
  gltf.buffers[0].byteLength = binBuf.length;
  let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc((4 - (jsonBuf.length % 4)) % 4, 0x20)]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + binBuf.length, 8);
  const ch = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
  fs.writeFileSync(outPath, Buffer.concat([header, ch(jsonBuf.length, 0x4e4f534a), jsonBuf, ch(binBuf.length, 0x004e4942), binBuf]));
  console.log('écrit', outPath, (fs.statSync(outPath).size / 1e6).toFixed(2), 'Mo');
}

writeOut(output, J, src.bin, pos, nor, uv, index, joints);

// ------------------------------------------------------------------ variantes
// Même maillage (même ordre des sommets), autres proportions : on garde les poids
// et on déplace chaque articulation comme les sommets qui l'entourent.
//   --variants autre.glb:sortie.glb,autre2.glb:sortie2.glb
const vi = process.argv.indexOf('--variants');
if (vi > 0) {
  for (const pair of process.argv[vi + 1].split(',')) {
    const [vin, vout] = pair.split(':');
    const vs = readGLB(fs.readFileSync(vin));
    const vp = vs.json.meshes[0].primitives[0];
    const vpos = readAccessor(vs.json, vs.bin, vp.attributes.POSITION);
    if (vpos.length !== pos.length) throw new Error(vin + ' : maillage différent');
    const vnor = readAccessor(vs.json, vs.bin, vp.attributes.NORMAL);
    const vuv = readAccessor(vs.json, vs.bin, vp.attributes.TEXCOORD_0);
    const vidx = readAccessor(vs.json, vs.bin, vp.indices);
    const vj = {};
    for (const n of NAMES) {
      const p = joints[n];
      let sw = 0;
      const d = new THREE.Vector3();
      for (let i = 0; i < nv; i++) {
        const dx = pos[i * 3] - p.x, dy = pos[i * 3 + 1] - p.y, dz = pos[i * 3 + 2] - p.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist > 0.15) continue;
        const w = 1 / (dist + 0.02) ** 2;
        sw += w;
        d.x += (vpos[i * 3] - pos[i * 3]) * w;
        d.y += (vpos[i * 3 + 1] - pos[i * 3 + 1]) * w;
        d.z += (vpos[i * 3 + 2] - pos[i * 3 + 2]) * w;
      }
      vj[n] = p.clone().add(sw ? d.divideScalar(sw) : d);
      if (Math.abs(p.x) < 1e-6) vj[n].x = 0; // axe central
    }
    // symétrie gauche/droite (comme le modèle de base)
    for (const n of NAMES) if (n.startsWith('Left')) {
      const r = 'Right' + n.slice(4);
      const avg = new THREE.Vector3((vj[n].x - vj[r].x) / 2, (vj[n].y + vj[r].y) / 2, (vj[n].z + vj[r].z) / 2);
      if (Math.abs(joints[n].x + joints[r].x) < 1e-4 && Math.abs(joints[n].y - joints[r].y) < 1e-4 && Math.abs(joints[n].z - joints[r].z) < 1e-4) {
        vj[n].copy(avg); vj[r].set(-avg.x, avg.y, avg.z);
      }
    }
    writeOut(vout, vs.json, vs.bin, vpos, vnor, vuv, vidx, vj);
  }
}
