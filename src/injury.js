import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Blessures visibles (inspiré du « Real Impact System » d'UFC 5) :
// - sites anatomiques (arcades, pommettes, nez, lèvres, mâchoire, côtes, foie, cuisses…) ;
// - bleus qui s'accumulent par site (5 niveaux visibles) et vieillissent : rouge → violet → bleu ;
// - coupures (surtout coudes et gros coups) qui saignent : coulées de sang vers le bas ;
// - gonflements réels du maillage (arcade, pommette, front, cuisse) et œil qui se ferme ;
// - déformation du visage à l'impact (onde amortie, comme dans Fight Night).
// Tout est peint dans l'espace UV de la peau (même dépliage MakeHuman pour tous les
// combattants) : les marques suivent exactement la forme du visage et du corps.
// ---------------------------------------------------------------------------

const HEAD = (k) => k === 'Head' || k === 'Neck';
const BODY = (k) => k === 'Spine' || k === 'Spine1' || k === 'Spine2' || k === 'Hips';
const LEG_L = (k) => k.startsWith('LeftUpLeg') || k.startsWith('LeftLeg');
const LEG_R = (k) => k.startsWith('RightUpLeg') || k.startsWith('RightLeg');
const ARM_L = (k) => k.startsWith('LeftForeArm');
const ARM_R = (k) => k.startsWith('RightForeArm');

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const off = (p, x, y, z) => p.clone().add(v3(x, y, z));
const along = (a, b, t, x, y, z) => a.clone().lerp(b, t).add(v3(x, y, z));

/**
 * Sites anatomiques, définis à partir des yeux et des os (espace du personnage :
 * +Y haut, +Z avant, gauche du combattant sur +X). r : rayon (m), swell : gonflement max (m),
 * cut : propension à s'ouvrir (arcades, front, nez…).
 */
const SITE_DEFS = [
  // visage
  { id: 'browL', zone: 'head', side: 1, sel: HEAD, at: (m) => off(m.eyeL, 0.005, 0.021, 0.03), r: 0.016, swell: 0.006, cut: 1 },
  { id: 'browR', zone: 'head', side: -1, sel: HEAD, at: (m) => off(m.eyeR, -0.005, 0.021, 0.03), r: 0.016, swell: 0.006, cut: 1 },
  { id: 'eyeL', zone: 'head', side: 1, sel: HEAD, at: (m) => off(m.eyeL, 0.004, -0.019, 0.026), r: 0.017, swell: 0.006, cut: 0.3, lid: 1 },
  { id: 'eyeR', zone: 'head', side: -1, sel: HEAD, at: (m) => off(m.eyeR, -0.004, -0.019, 0.026), r: 0.017, swell: 0.006, cut: 0.3, lid: -1 },
  { id: 'cheekL', zone: 'head', side: 1, sel: HEAD, at: (m) => off(m.eyeL, 0.03, -0.045, 0.012), r: 0.022, swell: 0.005, cut: 0.35 },
  { id: 'cheekR', zone: 'head', side: -1, sel: HEAD, at: (m) => off(m.eyeR, -0.03, -0.045, 0.012), r: 0.022, swell: 0.005, cut: 0.35 },
  { id: 'nose', zone: 'head', side: 0, sel: HEAD, at: (m) => off(m.eyeM, 0, -0.032, 0.07), r: 0.014, swell: 0.004, cut: 0.45, nose: true },
  { id: 'bridge', zone: 'head', side: 0, sel: HEAD, at: (m) => off(m.eyeM, 0, 0.004, 0.045), r: 0.012, swell: 0.003, cut: 0.7 },
  { id: 'lips', zone: 'head', side: 0, sel: HEAD, at: (m) => off(m.eyeM, 0, -0.072, 0.055), r: 0.016, swell: 0.005, cut: 0.5 },
  { id: 'chin', zone: 'head', side: 0, sel: HEAD, at: (m) => off(m.eyeM, 0, -0.114, 0.05), r: 0.018, swell: 0.003, cut: 0.15 },
  { id: 'jawL', zone: 'head', side: 1, sel: HEAD, at: (m) => off(m.eyeL, 0.06, -0.088, -0.045), r: 0.022, swell: 0.003, cut: 0.05 },
  { id: 'jawR', zone: 'head', side: -1, sel: HEAD, at: (m) => off(m.eyeR, -0.06, -0.088, -0.045), r: 0.022, swell: 0.003, cut: 0.05 },
  { id: 'templeL', zone: 'head', side: 1, sel: HEAD, at: (m) => off(m.eyeL, 0.06, 0.022, -0.035), r: 0.02, swell: 0.004, cut: 0.2 },
  { id: 'templeR', zone: 'head', side: -1, sel: HEAD, at: (m) => off(m.eyeR, -0.06, 0.022, -0.035), r: 0.02, swell: 0.004, cut: 0.2 },
  { id: 'forehead', zone: 'head', side: 0, sel: HEAD, at: (m) => off(m.eyeM, 0, 0.068, 0.04), r: 0.026, swell: 0.007, cut: 0.8 },
  { id: 'earL', zone: 'head', side: 1, sel: HEAD, at: (m) => off(m.eyeL, 0.09, -0.005, -0.1), r: 0.018, swell: 0.004, cut: 0.05 },
  { id: 'earR', zone: 'head', side: -1, sel: HEAD, at: (m) => off(m.eyeR, -0.09, -0.005, -0.1), r: 0.018, swell: 0.004, cut: 0.05 },
  // corps
  { id: 'ribsL', zone: 'body', side: 1, sel: BODY, at: (m) => off(m.b.Spine1, 0.18, 0.02, 0.0), r: 0.06, swell: 0, cut: 0 },
  { id: 'ribsR', zone: 'body', side: -1, sel: BODY, at: (m) => off(m.b.Spine1, -0.18, 0.02, 0.0), r: 0.06, swell: 0, cut: 0 },
  { id: 'liver', zone: 'body', side: -1, sel: BODY, at: (m) => off(m.b.Spine1, -0.13, -0.04, 0.12), r: 0.055, swell: 0, cut: 0, liver: true },
  { id: 'solar', zone: 'body', side: 0, sel: BODY, at: (m) => off(m.b.Spine1, 0, 0.03, 0.2), r: 0.06, swell: 0, cut: 0 },
  { id: 'chestL', zone: 'body', side: 1, sel: BODY, at: (m) => off(m.b.Spine2, 0.09, 0.0, 0.18), r: 0.055, swell: 0, cut: 0 },
  { id: 'chestR', zone: 'body', side: -1, sel: BODY, at: (m) => off(m.b.Spine2, -0.09, 0.0, 0.18), r: 0.055, swell: 0, cut: 0 },
  // jambes
  { id: 'thighOutL', zone: 'legs', side: 1, leg: 'L', sel: LEG_L, at: (m) => along(m.b.LeftUpLeg, m.b.LeftLeg, 0.5, 0.15, 0, 0), r: 0.06, swell: 0.007, cut: 0 },
  { id: 'thighInL', zone: 'legs', side: 1, leg: 'L', sel: LEG_L, at: (m) => along(m.b.LeftUpLeg, m.b.LeftLeg, 0.55, -0.13, 0, 0.02), r: 0.05, swell: 0.004, cut: 0 },
  { id: 'calfL', zone: 'legs', side: 1, leg: 'L', sel: LEG_L, at: (m) => along(m.b.LeftLeg, m.b.LeftFoot, 0.3, 0.02, 0, -0.13), r: 0.045, swell: 0.004, cut: 0 },
  { id: 'shinL', zone: 'shin', side: 1, leg: 'L', sel: LEG_L, at: (m) => along(m.b.LeftLeg, m.b.LeftFoot, 0.45, 0, 0, 0.13), r: 0.035, swell: 0.004, cut: 0 },
  { id: 'thighOutR', zone: 'legs', side: -1, leg: 'R', sel: LEG_R, at: (m) => along(m.b.RightUpLeg, m.b.RightLeg, 0.5, -0.15, 0, 0), r: 0.06, swell: 0.007, cut: 0 },
  { id: 'thighInR', zone: 'legs', side: -1, leg: 'R', sel: LEG_R, at: (m) => along(m.b.RightUpLeg, m.b.RightLeg, 0.55, 0.13, 0, 0.02), r: 0.05, swell: 0.004, cut: 0 },
  { id: 'calfR', zone: 'legs', side: -1, leg: 'R', sel: LEG_R, at: (m) => along(m.b.RightLeg, m.b.RightFoot, 0.3, -0.02, 0, -0.13), r: 0.045, swell: 0.004, cut: 0 },
  { id: 'shinR', zone: 'shin', side: -1, leg: 'R', sel: LEG_R, at: (m) => along(m.b.RightLeg, m.b.RightFoot, 0.45, 0, 0, 0.13), r: 0.035, swell: 0.004, cut: 0 },
  // avant-bras (coups de pied bloqués)
  { id: 'armL', zone: 'arm', side: 1, sel: ARM_L, at: (m) => along(m.b.LeftForeArm, m.b.LeftHand, 0.4, 0.03, 0.07, 0), r: 0.035, swell: 0.003, cut: 0 },
  { id: 'armR', zone: 'arm', side: -1, sel: ARM_R, at: (m) => along(m.b.RightForeArm, m.b.RightHand, 0.4, -0.03, 0.07, 0), r: 0.035, swell: 0.003, cut: 0 },
];

/**
 * Prépare les données de blessures d'un modèle (une seule fois, partagées par ses clones).
 * mesh : maillage de peau (SkinnedMesh texturé) ; rest : positions de repos dans l'espace du
 * personnage (Float32Array xyz) ; marks : { eyeL, eyeR, b: {Hips, Spine1, ...} } (Vector3).
 */
export function prepareInjuries(mesh, rest, marks, boneKey) {
  const geo = mesh.geometry;
  const uv = geo.attributes.uv;
  if (!uv || geo.userData.injury) return;
  const n = rest.length / 3;
  const nor = geo.attributes.normal;
  const pos = geo.attributes.position;
  const si = geo.attributes.skinIndex;
  const sw = geo.attributes.skinWeight;
  const bones = mesh.skeleton.bones.map((b) => boneKey(b.name));
  // os dominant de chaque sommet
  const dom = new Array(n);
  for (let i = 0; i < n; i++) {
    let best = 0;
    let bw = -1;
    for (let k = 0; k < 4; k++) {
      const w = sw.getComponent(i, k);
      if (w > bw) {
        bw = w;
        best = si.getComponent(i, k);
      }
    }
    dom[i] = bones[best] || '';
  }
  // passage espace personnage -> espace du maillage (directions et longueurs)
  mesh.updateMatrixWorld(true);
  const toObj = mesh.matrixWorld.clone().invert();
  const unit = 1 / mesh.matrixWorld.getMaxScaleOnAxis();
  const restNormal = (i, out) => out.set(nor.getX(i), nor.getY(i), nor.getZ(i)).transformDirection(mesh.matrixWorld);
  const P = (i, out) => out.set(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]);
  // un triangle par sommet (pour le jacobien UV)
  const index = geo.index.array;
  const triOf = new Int32Array(n).fill(-1);
  for (let t = 0; t < index.length; t += 3) {
    for (let k = 0; k < 3; k++) if (triOf[index[t + k]] < 0) triOf[index[t + k]] = t;
  }
  const marksM = { ...marks, eyeM: marks.eyeL.clone().add(marks.eyeR).multiplyScalar(0.5) };
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const sites = [];
  for (const def of SITE_DEFS) {
    let at;
    try {
      at = def.at(marksM);
    } catch (e) {
      continue;
    }
    // sommet le plus proche, parmi ceux de la bonne partie du corps
    let vi = -1;
    let bd = Infinity;
    for (let i = 0; i < n; i++) {
      if (!def.sel(dom[i])) continue;
      const d = (rest[i * 3] - at.x) ** 2 + (rest[i * 3 + 1] - at.y) ** 2 + (rest[i * 3 + 2] - at.z) ** 2;
      if (d < bd) {
        bd = d;
        vi = i;
      }
    }
    if (vi < 0) continue;
    const t = triOf[vi];
    if (t < 0) continue;
    // jacobien : déplacement 3D (m) -> déplacement UV, dans le plan du triangle
    const i0 = index[t];
    const i1 = index[t + 1];
    const i2 = index[t + 2];
    P(i0, a);
    const e1 = P(i1, b).sub(a).clone();
    const e2 = P(i2, c).sub(a).clone();
    const d1 = [uv.getX(i1) - uv.getX(i0), uv.getY(i1) - uv.getY(i0)];
    const d2 = [uv.getX(i2) - uv.getX(i0), uv.getY(i2) - uv.getY(i0)];
    const g11 = e1.dot(e1);
    const g12 = e1.dot(e2);
    const g22 = e2.dot(e2);
    const det = g11 * g22 - g12 * g12 || 1e-12;
    const toUV = (v) => {
      const p1 = v.dot(e1);
      const p2 = v.dot(e2);
      const x = (p1 * g22 - p2 * g12) / det;
      const y = (p2 * g11 - p1 * g12) / det;
      return [x * d1[0] + y * d2[0], x * d1[1] + y * d2[1]];
    };
    const nrm = new THREE.Vector3().crossVectors(e1, e2).normalize();
    const t1 = e1.clone().normalize();
    const t2 = new THREE.Vector3().crossVectors(nrm, t1);
    const s1 = Math.hypot(...toUV(t1));
    const s2 = Math.hypot(...toUV(t2));
    const down = v3(0, -1, 0);
    down.addScaledVector(nrm, -down.dot(nrm));
    let dn = down.lengthSq() > 0.02 ? toUV(down.normalize()) : [0, 1];
    const dl = Math.hypot(dn[0], dn[1]) || 1;
    dn = [dn[0] / dl, dn[1] / dl];
    const site = {
      ...def,
      at: undefined,
      sel: undefined,
      vi,
      uv: [uv.getX(vi), uv.getY(vi)],
      scale: (s1 + s2) / 2, // unités UV par mètre
      down: dn,
      rest: P(vi, new THREE.Vector3()),
      obj: new THREE.Vector3(pos.getX(vi), pos.getY(vi), pos.getZ(vi)),
      objN: new THREE.Vector3(nor.getX(vi), nor.getY(vi), nor.getZ(vi)).normalize(),
      seed: sites.length * 7.31 + 1.7,
    };
    sites.push(site);
  }

  // gonflements : sommets autour de chaque site (poids gaussien), paupières à part
  const swellDir = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    swellDir[i * 3] = nor.getX(i);
    swellDir[i * 3 + 1] = nor.getY(i);
    swellDir[i * 3 + 2] = nor.getZ(i);
  }
  const lidOf = new Int8Array(n);
  const lidDirUp = v3(0, -0.85, 0.5).normalize().transformDirection(toObj);
  const lidDirLow = v3(0, 0.65, 0.5).normalize().transformDirection(toObj);
  for (const site of sites) {
    if (!site.lid) continue;
    const e = site.lid > 0 ? marks.eyeL : marks.eyeR;
    const idx = [];
    const w = [];
    for (let i = 0; i < n; i++) {
      if (!HEAD(dom[i])) continue;
      const x = rest[i * 3] - e.x;
      const y = rest[i * 3 + 1] - e.y;
      const z = rest[i * 3 + 2] - e.z;
      if (Math.abs(x) > 0.019 || z < 0.002 || y < -0.015 || y > 0.017) continue;
      const fx = 1 - (Math.abs(x) / 0.019) ** 2;
      if (y >= 0) {
        const fy = 1 - y / 0.017;
        idx.push(i);
        w.push(fx * (0.35 + 0.65 * fy));
        lidOf[i] = 1;
        swellDir[i * 3] = lidDirUp.x;
        swellDir[i * 3 + 1] = lidDirUp.y;
        swellDir[i * 3 + 2] = lidDirUp.z;
      } else {
        const fy = 1 + y / 0.015;
        idx.push(i);
        w.push(fx * fy * 0.35);
        lidOf[i] = -1;
        swellDir[i * 3] = lidDirLow.x;
        swellDir[i * 3 + 1] = lidDirLow.y;
        swellDir[i * 3 + 2] = lidDirLow.z;
      }
    }
    site.lidIdx = Uint32Array.from(idx);
    site.lidW = Float32Array.from(w);
  }
  const nv = new THREE.Vector3();
  for (const site of sites) {
    if (!site.swell) continue;
    const r = site.r * 1.05;
    const sn = restNormal(site.vi, new THREE.Vector3());
    const idx = [];
    const w = [];
    for (let i = 0; i < n; i++) {
      if (lidOf[i]) continue;
      const d2 = (rest[i * 3] - site.rest.x) ** 2 + (rest[i * 3 + 1] - site.rest.y) ** 2 + (rest[i * 3 + 2] - site.rest.z) ** 2;
      if (d2 > (2.4 * r) ** 2) continue;
      const facing = restNormal(i, nv).dot(sn);
      if (facing < 0.15) continue;
      idx.push(i);
      w.push(Math.exp(-d2 / (r * r)) * Math.min(1, facing * 1.4));
    }
    site.swIdx = Uint32Array.from(idx);
    site.swW = Float32Array.from(w);
  }
  geo.userData.injury = { sites, swellDir, unit, count: n };
}

// ------------------------------------------------------------------ peinture
const BRUISE_FRESH = [178, 52, 48];
const BRUISE_MID = [118, 38, 74];
const BRUISE_OLD = [72, 46, 96];

function bruiseColor(age) {
  // rouge (frais) -> violet (≈ 25 s) -> bleu-violet (≈ 90 s)
  const t1 = THREE.MathUtils.clamp(age / 25, 0, 1);
  const t2 = THREE.MathUtils.clamp((age - 25) / 65, 0, 1);
  const c = BRUISE_FRESH.map((v, i) => v + (BRUISE_MID[i] - v) * t1);
  return c.map((v, i) => Math.round(v + (BRUISE_OLD[i] - v) * t2));
}

function hash(x) {
  const s = Math.sin(x * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Blessures d'un combattant : état (bleus, coupures, gonflements) + texture peinte.
 * data : données du modèle (prepareInjuries) ou null (modèle de secours sans UV : rien d'affiché).
 */
export class DamageMap {
  constructor(data = null, size = 1024) {
    this.data = data;
    this.S = size;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = size;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.flipY = false; // même convention que les textures glTF
    this.texture.anisotropy = 4;
    this.sites = data ? data.sites : [];
    this.byId = Object.fromEntries(this.sites.map((s) => [s.id, s]));
    this.mesh = null;
    this.material = null;
    this.reset();
  }

  /** Relie la texture au maillage de peau du combattant (gonflements, déformations). */
  bind(mesh, material) {
    this.mesh = mesh;
    this.material = material;
    if (!this.data) return;
    const g0 = mesh.geometry;
    // géométrie propre à ce combattant (les autres attributs restent partagés)
    const g = new THREE.BufferGeometry();
    g.index = g0.index;
    for (const [k, v] of Object.entries(g0.attributes)) g.setAttribute(k, v);
    g.groups = g0.groups;
    g.boundingBox = g0.boundingBox;
    g.boundingSphere = g0.boundingSphere;
    g.userData = g0.userData;
    if (!g0.userData.swellDirAttr) g0.userData.swellDirAttr = new THREE.BufferAttribute(this.data.swellDir, 3);
    g.setAttribute('swellDir', g0.userData.swellDirAttr);
    this.swellAttr = new THREE.BufferAttribute(new Float32Array(this.data.count), 1);
    this.swellAttr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('swell', this.swellAttr);
    mesh.geometry = g;
  }

  reset() {
    this.time = 0;
    this.state = {};
    for (const s of this.sites) this.state[s.id] = { level: 0, swell: 0, born: 0, last: -999, hits: 0 };
    this.cuts = [];
    this.nosebleed = 0;
    this.noseLen = 0;
    this.headDamage = 0;
    this.bodyDamage = 0;
    this.impact = null;
    this.dirty = true;
    this.redrawTimer = 0;
    this.swellDirty = true;
    if (this.swellAttr) {
      this.swellAttr.array.fill(0);
      this.swellAttr.needsUpdate = true;
    }
    this.redraw();
  }

  level(id) {
    return this.state[id]?.level || 0;
  }

  /** Gêne en combat : forte si le site a été touché il y a moins de 30 s, plus faible ensuite. */
  penalty(ids) {
    let p = 0;
    for (const id of ids) {
      const st = this.state[id];
      if (!st) continue;
      const recent = this.time - st.last < 30 ? 1 : 0.4;
      p = Math.max(p, st.level * recent);
    }
    return p;
  }

  eyePenalty(side) {
    return this.penalty(side > 0 ? ['eyeL', 'browL'] : ['eyeR', 'browR']);
  }

  /** Résumé pour l'affichage (icônes du HUD). */
  summary() {
    const cut = this.cuts.reduce((m, c) => Math.max(m, c.sev), 0);
    return {
      cut,
      eye: Math.max(this.level('eyeL'), this.level('eyeR'), this.level('browL') * 0.8, this.level('browR') * 0.8),
      nose: this.level('nose'),
      body: Math.max(this.level('liver'), this.level('ribsL'), this.level('ribsR'), this.level('solar')),
      legs: Math.max(this.level('thighOutL'), this.level('thighOutR'), this.level('calfL'), this.level('calfR'), this.level('thighInL'), this.level('thighInR')),
    };
  }

  /** Nouveau round : les gênes s'atténuent (comme dans UFC 5). */
  onRoundStart() {
    for (const st of Object.values(this.state)) st.last = -999;
  }

  /**
   * Pause entre les rounds : le soigneur nettoie le sang, met de la vaseline sur les
   * coupures (saignent moins) et dégonfle un peu avec le fer froid.
   */
  cornerWork() {
    for (const c of this.cuts) {
      c.bleed *= 0.35;
      for (const tr of c.trails) tr.len *= 0.15;
      c.fresh = 0;
    }
    for (const st of Object.values(this.state)) st.swell *= 0.75;
    this.nosebleed = (this.nosebleed || 0) * 0.3;
    this.swellDirty = true;
    this.dirty = true;
  }

  /** Position monde actuelle d'un site (le maillage suit le squelette). */
  siteWorld(site, out) {
    if (!this.mesh || !site) return out;
    this.mesh.getVertexPosition(site.vi, out);
    return this.mesh.localToWorld(out);
  }

  /** Site le plus proche du point d'impact (monde), parmi ceux de la zone touchée. */
  pickSite(zone, point, filter = null) {
    if (!this.sites.length || !this.mesh) return null;
    let best = null;
    let second = null;
    let bd = Infinity;
    let sd = Infinity;
    const p = new THREE.Vector3();
    for (const s of this.sites) {
      if (s.zone !== zone || (filter && !filter(s))) continue;
      const d = this.siteWorld(s, p).distanceToSquared(point);
      if (d < bd) {
        second = best;
        sd = bd;
        best = s;
        bd = d;
      } else if (d < sd) {
        second = s;
        sd = d;
      }
    }
    // un peu de variété quand deux sites sont presque à égale distance
    if (second && sd < bd * 1.35 && Math.random() < 0.3) return second;
    return best;
  }

  /**
   * Un coup touche. Renvoie le site touché et l'éventuelle coupure ouverte.
   * hit : { zone, point, dmg, kind, moveId, blocked, violence, leg, power }
   */
  onHit(hit) {
    if (!this.sites.length) return { site: null };
    const { zone, point, dmg, kind, blocked, violence } = hit;
    let site;
    if (blocked && kind === 'kick' && zone !== 'legs') site = this.pickSite('arm', point);
    else if (zone === 'legs') site = this.pickSite('legs', point, hit.leg ? (s) => s.leg === hit.leg : null);
    else site = this.pickSite(zone, point);
    if (!site) return { site: null };
    const st = this.state[site.id];
    const k = blocked ? 0.25 : 1;
    // bleus : s'accumulent (5 niveaux visibles), plus vite pour les coups de pied et genoux
    // (rendements décroissants : un site déjà très abîmé monte plus lentement vers le maximum)
    const add = (dmg / (zone === 'head' ? 85 : 95)) * k * (kind === 'kick' || kind === 'knee' ? 1.2 : 1) * (1 - 0.5 * st.level);
    if (st.level < 0.02) st.born = this.time;
    st.level = Math.min(1, st.level + add);
    st.last = this.time;
    st.hits++;
    if (zone === 'head') this.headDamage += dmg * k;
    else if (zone === 'body') this.bodyDamage += dmg * k;
    // déformation du visage / du corps à l'impact
    if (!blocked) {
      const amp = (zone === 'head' ? 0.004 : 0.006) + Math.min(1.6, hit.power || dmg / 14) * (zone === 'head' ? 0.006 : 0.008);
      this.impact = { site, t: 0, amp, r: zone === 'head' ? 0.04 : zone === 'body' ? 0.08 : 0.07 };
    }
    // coupures : coudes surtout, puis genoux, coups de pied à la tête, gros coups de poing,
    // plus facilement sur une peau déjà abîmée et gonflée
    let cut = null;
    let newCut = false;
    if (!blocked && zone === 'head' && violence !== 'off') {
      const kindK = kind === 'elbow' ? 0.16 : kind === 'knee' ? 0.08 : kind === 'kick' ? 0.045 : 0.012;
      const chance = site.cut * kindK * Math.min(1.5, dmg / 12) * (0.35 + st.level * 1.3);
      const existing = this.cuts.find((c) => c.site === site);
      if (existing) {
        // une coupure touchée à nouveau s'agrandit et saigne plus
        existing.sev = Math.min(1.2, existing.sev + 0.04 + (dmg / 12) * (kind === 'elbow' ? 0.13 : 0.06));
        existing.bleed = Math.min(1, existing.bleed + 0.25);
        existing.fresh = 1;
        cut = existing;
      } else if (Math.random() < chance) {
        cut = this.openCut(site, 0.3 + Math.random() * 0.25 + (kind === 'elbow' ? 0.2 : 0));
        newCut = true;
      }
      // saignement de nez
      if (site.nose && dmg >= 8 && Math.random() < 0.35 + st.level * 0.5) this.nosebleed = Math.min(1, (this.nosebleed || 0) + 0.45);
    }
    this.dirty = true;
    this.swellDirty = true;
    return { site, cut, newCut };
  }

  /** Bleu direct sur un site (ex. tibia de l'attaquant quand son low kick est « checké »). */
  bruise(id, amount) {
    const st = this.state[id];
    if (!st) return;
    if (st.level < 0.02) st.born = this.time;
    st.level = Math.min(1, st.level + amount);
    st.last = this.time;
    this.dirty = true;
    this.swellDirty = true;
  }

  openCut(site, sev) {
    const trails = [];
    const nT = 2 + Math.floor(hash(site.seed + this.cuts.length) * 3);
    for (let i = 0; i < nT; i++) {
      trails.push({ o: (hash(site.seed * 3.1 + i) - 0.5) * 0.8, len: 0, max: 0.03 + hash(site.seed * 5.7 + i) * 0.06, w: 0.6 + hash(i + site.seed) * 0.8, seed: site.seed + i * 13.7 });
    }
    const c = { site, sev, bleed: 0.6 + sev * 0.4, trails, fresh: 1, angle: (hash(site.seed * 9.1) - 0.5) * 0.5, checked: false };
    this.cuts.push(c);
    this.dirty = true;
    return c;
  }

  /** Coupures qui saignent (pour les gouttes et le contrôle du médecin). */
  bleedingCuts() {
    return this.cuts.filter((c) => c.bleed > 0.15);
  }

  update(dt) {
    if (!this.data) return;
    this.time += dt;
    // le sang coule : les coulées s'allongent
    let bleeding = false;
    for (const c of this.cuts) {
      if (c.bleed <= 0.02) continue;
      bleeding = true;
      for (const tr of c.trails) {
        if (tr.len < tr.max) tr.len = Math.min(tr.max, tr.len + dt * 0.012 * c.bleed * tr.w);
      }
      c.bleed = Math.max(0.1 * c.sev, c.bleed - dt * 0.004);
      c.fresh = Math.max(0, c.fresh - dt * 0.3);
    }
    if (this.nosebleed > 0.02) {
      bleeding = true;
      this.noseLen = Math.min(0.05, (this.noseLen || 0) + dt * 0.01 * this.nosebleed);
      this.nosebleed = Math.max(0, this.nosebleed - dt * 0.01);
    }
    // gonflement progressif (quelques secondes après le coup)
    for (const s of this.sites) {
      if (!s.swell) continue;
      const st = this.state[s.id];
      const target = st.level * st.level * s.swell + (st.level > 0.6 ? (st.level - 0.6) * s.swell : 0);
      if (Math.abs(target - st.swell) > 1e-5) {
        st.swell += (target - st.swell) * Math.min(1, dt * 0.35);
        this.swellDirty = true;
      }
    }
    // déformation à l'impact
    const u = this.material?.userData.uniforms;
    if (u?.uImpact) {
      if (this.impact) {
        this.impact.t += dt;
        const im = this.impact;
        u.uImpact.value.set(im.site.obj.x, im.site.obj.y, im.site.obj.z, im.amp * this.data.unit);
        u.uImpactN.value.copy(im.site.objN);
        u.uImpactT.value = im.t;
        u.uImpactR.value = (im.r * this.data.unit) ** 2;
        if (im.t > 0.7) {
          this.impact = null;
          u.uImpact.value.w = 0;
        }
      }
    }
    this.redrawTimer -= dt;
    if (this.redrawTimer <= 0 && (this.dirty || bleeding)) {
      // 4 fois par seconde au plus (texture envoyée à la carte graphique)
      this.redrawTimer = bleeding ? 0.25 : 0.1;
      this.redraw();
      this.dirty = false;
    } else if (this.redrawTimer < -3) {
      // vieillissement des bleus (couleur)
      this.redrawTimer = 0;
      this.dirty = true;
    }
    // gonflements envoyés à la carte graphique 8 fois par seconde au plus (économise les mobiles)
    this.swellTimer = (this.swellTimer || 0) - dt;
    if (this.swellDirty && this.swellAttr && this.swellTimer <= 0) {
      this.swellTimer = 0.125;
      this.applySwelling();
    }
  }

  applySwelling() {
    this.swellDirty = false;
    const a = this.swellAttr.array;
    a.fill(0);
    const unit = this.data.unit;
    for (const s of this.sites) {
      const st = this.state[s.id];
      if (st.swell < 1e-5) continue;
      if (s.swIdx) {
        const amt = st.swell * unit;
        for (let i = 0; i < s.swIdx.length; i++) a[s.swIdx[i]] += amt * s.swW[i];
      }
      if (s.lidIdx) {
        // œil qui se ferme : la paupière descend (jusqu'à ~8 mm)
        const amt = Math.min(1, st.swell / s.swell) * 0.0085 * unit;
        for (let i = 0; i < s.lidIdx.length; i++) a[s.lidIdx[i]] += amt * s.lidW[i];
      }
    }
    this.swellAttr.needsUpdate = true;
  }

  /** Repeint toute la texture à partir de l'état (rapide : quelques dizaines de formes). */
  redraw() {
    const ctx = this.ctx;
    const S = this.S;
    ctx.clearRect(0, 0, S, S);
    if (!this.data) {
      this.texture.needsUpdate = true;
      return;
    }
    // bleus
    for (const s of this.sites) {
      const st = this.state[s.id];
      if (st.level < 0.015) continue;
      const [x, y] = [s.uv[0] * S, s.uv[1] * S];
      const rPx = s.r * (0.75 + 0.55 * st.level) * s.scale * S;
      const col = bruiseColor(this.time - st.born);
      const alpha = Math.min(0.72, 0.12 + st.level * 0.62);
      // plusieurs taches irrégulières plutôt qu'un rond parfait
      for (let i = 0; i < 4; i++) {
        const ox = (hash(s.seed + i * 1.3) - 0.5) * rPx * 0.7;
        const oy = (hash(s.seed + i * 2.9) - 0.5) * rPx * 0.7;
        const rr = rPx * (i === 0 ? 1 : 0.45 + hash(s.seed + i * 4.1) * 0.35);
        const aa = alpha * (i === 0 ? 0.75 : 0.5);
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rr);
        g.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},${aa})`);
        g.addColorStop(0.55, `rgba(${col[0]},${col[1]},${col[2]},${aa * 0.55})`);
        g.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, rr, 0, Math.PI * 2);
        ctx.fill();
      }
      // pétéchies (petits points rouges) sur les gros coups récents
      if (st.level > 0.45 && this.time - st.last < 40) {
        ctx.fillStyle = 'rgba(150,20,25,0.5)';
        for (let i = 0; i < 10; i++) {
          const px = x + (hash(s.seed + i * 7.7) - 0.5) * rPx;
          const py = y + (hash(s.seed + i * 3.3) - 0.5) * rPx;
          ctx.fillRect(px, py, 1.2, 1.2);
        }
      }
    }
    // coupures + sang
    for (const c of this.cuts) this.drawCut(c);
    if (this.noseLen > 0.002 && this.byId.nose) this.drawNosebleed(this.byId.nose);
    this.texture.needsUpdate = true;
  }

  drawCut(c) {
    const ctx = this.ctx;
    const S = this.S;
    const s = c.site;
    const x = s.uv[0] * S;
    const y = s.uv[1] * S;
    const px = s.scale * S; // pixels par mètre à cet endroit
    const [dx, dy] = s.down;
    // la coupure suit la peau, perpendiculaire à la gravité (arcade : horizontale)
    const ca = Math.cos(c.angle);
    const sa = Math.sin(c.angle);
    const tx = -dy * ca - dx * sa;
    const ty = dx * ca - dy * sa;
    const half = (0.007 + 0.012 * c.sev) * px;
    // bord gonflé et rouge
    const rim = ctx.createRadialGradient(x, y, 0, x, y, half * 1.6);
    rim.addColorStop(0, 'rgba(150,25,30,0.75)');
    rim.addColorStop(1, 'rgba(150,25,30,0)');
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.arc(x, y, half * 1.6, 0, Math.PI * 2);
    ctx.fill();
    // coulées de sang vers le bas
    for (const tr of c.trails) {
      if (tr.len < 0.001) continue;
      const sx = x + tx * half * tr.o;
      const sy = y + ty * half * tr.o;
      const L = tr.len * px;
      const steps = 10;
      const wid = (1.2 + 2.2 * c.bleed * tr.w) * Math.max(0.6, px / 900);
      ctx.strokeStyle = `rgba(${105 + 40 * c.fresh},6,10,0.85)`;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let k = 0; k < 2; k++) {
        ctx.lineWidth = k === 0 ? wid : wid * 0.45;
        if (k === 1) ctx.strokeStyle = 'rgba(70,0,4,0.6)';
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        for (let i = 1; i <= steps; i++) {
          const f = i / steps;
          const wob = Math.sin(f * 5 + tr.seed) * 0.12 * L * f;
          ctx.lineTo(sx + dx * L * f + tx * wob, sy + dy * L * f + ty * wob);
        }
        ctx.stroke();
      }
      // goutte au bout
      ctx.fillStyle = 'rgba(95,4,8,0.9)';
      ctx.beginPath();
      ctx.arc(sx + dx * L, sy + dy * L, wid * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    // la plaie
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(40,0,4,0.95)';
    ctx.lineWidth = Math.max(1.5, (0.0012 + 0.0016 * c.sev) * px);
    ctx.beginPath();
    ctx.moveTo(x - tx * half, y - ty * half);
    ctx.quadraticCurveTo(x + dx * half * 0.25, y + dy * half * 0.25, x + tx * half, y + ty * half);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(190,40,45,0.7)';
    ctx.lineWidth *= 0.4;
    ctx.stroke();
    ctx.restore();
  }

  drawNosebleed(s) {
    const ctx = this.ctx;
    const S = this.S;
    const px = s.scale * S;
    const [dx, dy] = s.down;
    const tx = -dy;
    const ty = dx;
    // narines : un peu sous la pointe du nez, de chaque côté
    for (const side of [-1, 1]) {
      const sx = s.uv[0] * S + dx * 0.012 * px + tx * side * 0.008 * px;
      const sy = s.uv[1] * S + dy * 0.012 * px + ty * side * 0.008 * px;
      const L = this.noseLen * px;
      ctx.strokeStyle = 'rgba(120,6,10,0.85)';
      ctx.lineWidth = Math.max(1.5, 0.0035 * px);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + dx * L + tx * side * 0.1 * L, sy + dy * L + ty * side * 0.1 * L);
      ctx.stroke();
    }
  }
}
