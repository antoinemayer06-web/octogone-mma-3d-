import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Texture de dégâts peinte dans un canvas et appliquée au matériau du combattant.
// Atlas 1024x512 :  [ tête 0..512 ][ torse 512..768 ][ jambe G 768..896 ][ jambe D 896..1024 ]
// Chaque sommet reçoit des coordonnées "duv" calculées par projection cylindrique
// dans l'espace de bind (pose en T), plus un code de région (peau, short, torse, jambes).
// ---------------------------------------------------------------------------

const W = 1024;
const H = 512;
const TAU = Math.PI * 2;

/**
 * Ajoute les attributs duv + region à une géométrie skinnée (une seule fois).
 * positions : positions des sommets en pose de repos dans l'espace normalisé
 * (mètres, +Y haut, +Z avant, gauche du personnage sur +X).
 * ref : repères tirés du squelette (centre de la tête, hauteur du cou et du bassin).
 */
export function prepareGeometry(geometry, positions, ref) {
  if (geometry.userData.dmgPrepared) return;
  const n = positions.length / 3;
  const duv = new Float32Array(n * 2);
  const region = new Float32Array(n);
  const hc = ref.headC;
  const headY0 = ref.neckY - 0.02;
  const headDY = 0.34;
  const torsoY0 = ref.hipsY - 0.09;
  const torsoTop = ref.neckY + 0.02;
  const torsoDY = torsoTop - torsoY0;
  const torsoX = Math.max(0.17, ref.shoulderX * 1.35);
  const legX = ref.legX;
  const shortsLow = ref.hipsY - 0.34;
  const shortsHigh = ref.hipsY + 0.04;
  for (let i = 0; i < n; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    let u = -1;
    let v = -1;
    let r = 0; // 0 peau, 1 short, 2 torse, 3 jambes (sous le short)
    const ax = Math.abs(x);
    if (y > ref.neckY && ax < 0.16) {
      const a = Math.atan2(x - hc.x, z - hc.z);
      u = (0.5 + a / TAU) * 0.5;
      v = THREE.MathUtils.clamp((y - headY0) / headDY, 0, 1);
    } else if (y >= torsoY0 && y <= torsoTop && ax < torsoX) {
      const a = Math.atan2(x, z);
      u = 0.5 + (0.5 + a / TAU) * 0.25;
      v = THREE.MathUtils.clamp((y - torsoY0) / torsoDY, 0, 1);
    } else if (y < torsoY0 && ax < legX * 3.3) {
      const side = x > 0 ? 0 : 1;
      const x0 = x > 0 ? legX : -legX;
      const a = Math.atan2(x - x0, z);
      u = 0.75 + side * 0.125 + (0.5 + a / TAU) * 0.125;
      v = THREE.MathUtils.clamp(y / torsoY0, 0, 1);
    }
    // régions vêtements
    if (ax < legX * 3.0 && y > shortsLow && y < shortsHigh) r = 1; // short
    else if (ax < torsoX * 1.1 && y >= shortsHigh && y < torsoTop) r = 2; // torse
    else if (ax < legX * 3.3 && y <= shortsLow) r = 3; // bas des jambes
    duv[i * 2] = u;
    duv[i * 2 + 1] = v;
    region[i] = r;
  }
  geometry.setAttribute('duv', new THREE.BufferAttribute(duv, 2));
  geometry.setAttribute('region', new THREE.BufferAttribute(region, 1));
  geometry.userData.dmgPrepared = true;
}

/**
 * Matériau PBR du combattant : texture de dégâts peinte par-dessus.
 * - modèle sans texture (Xbot) : couleurs par région [peau, short, torse, jambes]
 * - modèle texturé : on garde ses textures et on recolore seulement le short
 *   (pour distinguer les deux coins même avec le même modèle).
 */
export function createFighterMaterial(colors, dmgTexture, base = null, recolorShorts = true) {
  let mat;
  if (base) {
    mat = base.clone();
    if (!mat.isMeshStandardMaterial) {
      mat = new THREE.MeshStandardMaterial({ map: base.map || null, color: base.color || 0xffffff, normalMap: base.normalMap || null });
    }
  } else {
    mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.0 });
  }
  const useRegion = base ? 0 : 1;
  const uniforms = {
    regionColors: { value: colors.map((c) => new THREE.Color(c)) },
    dmgMap: { value: dmgTexture },
    sweat: { value: 0 },
    flash: { value: 0 },
    useRegion: { value: useRegion },
    recolor: { value: base && recolorShorts ? 1 : 0 },
  };
  mat.userData.uniforms = uniforms;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 duv; attribute float region;
        varying vec2 vDuv; varying float vRegion;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vDuv = duv; vRegion = region;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 regionColors[4]; uniform sampler2D dmgMap; uniform float sweat; uniform float flash;
        uniform float useRegion; uniform float recolor;
        varying vec2 vDuv; varying float vRegion; float skinMask; float bloodMask;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        bool isShorts = vRegion > 0.5 && vRegion < 1.5;
        if (useRegion > 0.5) {
          vec3 rc = regionColors[0];
          if (isShorts) rc = regionColors[1];
          else if (vRegion >= 1.5 && vRegion < 2.5) rc = regionColors[2];
          else if (vRegion >= 2.5) rc = regionColors[3];
          diffuseColor.rgb = rc;
          skinMask = (distance(rc, regionColors[0]) < 0.001) ? 1.0 : 0.0;
        } else {
          skinMask = isShorts ? 0.0 : 1.0;
          if (isShorts && recolor > 0.5) {
            float l = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
            diffuseColor.rgb = regionColors[1] * (0.35 + l * 1.4);
          }
        }
        bloodMask = 0.0;
        if (vDuv.x >= 0.0 && skinMask > 0.5) {
          vec4 dm = texture2D(dmgMap, vDuv);
          diffuseColor.rgb = mix(diffuseColor.rgb, dm.rgb, dm.a);
          bloodMask = dm.a * step(dm.g * 2.2, dm.r) * step(0.35, dm.r);
        }
        diffuseColor.rgb += vec3(flash * 0.35, flash * 0.05, flash * 0.05) * skinMask;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.3, sweat * skinMask);
        roughnessFactor = mix(roughnessFactor, 0.18, bloodMask);`,
      );
  };
  mat.customProgramCacheKey = () => 'fighterMat' + (base ? (base.map ? 'T' : 'B') : 'R');
  return mat;
}

// Positions sémantiques sur l'atlas (u local tête : 0.5 = face avant, côté gauche du combattant = u > 0.5)
function headUV(uLocal, vLocal) {
  return [uLocal * 0.5 * W, (1 - vLocal) * H];
}
function torsoUV(uLocal, vLocal) {
  return [(0.5 + uLocal * 0.25) * W, (1 - vLocal) * H];
}
function legUV(side, uLocal, vLocal) {
  return [(0.75 + side * 0.125 + uLocal * 0.125) * W, (1 - vLocal) * H];
}

export class DamageMap {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.reset();
  }

  reset() {
    this.ctx.clearRect(0, 0, W, H);
    this.headDamage = 0;
    this.bodyDamage = 0;
    this.legDamage = [0, 0];
    this.cuts = []; // {x, y, len, bleed}
    this.hasCut = { arcadeL: false, arcadeR: false, nose: false };
    this.dirty = true;
  }

  blot(x, y, radius, color, alpha) {
    const g = this.ctx.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, `rgba(${color},${alpha})`);
    g.addColorStop(0.6, `rgba(${color},${alpha * 0.45})`);
    g.addColorStop(1, `rgba(${color},0)`);
    this.ctx.fillStyle = g;
    this.ctx.beginPath();
    this.ctx.arc(x, y, radius, 0, TAU);
    this.ctx.fill();
    this.dirty = true;
  }

  /**
   * Enregistre un coup. zone: head|body|legs ; side: -1 (droite du défenseur), 0 face, +1 (gauche)
   * violence: off|reduced|full
   */
  onHit(zone, damage, side, height, violence) {
    const k = damage / 10;
    if (zone === 'head') {
      this.headDamage += damage;
      const u = 0.5 + side * 0.13 + (Math.random() - 0.5) * 0.06;
      const v = height + (Math.random() - 0.5) * 0.08;
      const [x, y] = headUV(u, v);
      // rougeur
      this.blot(x, y, 26 + 20 * k, '190,40,35', 0.1 + 0.08 * k);
      // hématomes progressifs (pommettes, arcades)
      if (this.headDamage > 22) {
        const [bx, by] = headUV(u + (Math.random() - 0.5) * 0.03, 0.52 + Math.random() * 0.06);
        this.blot(bx, by, 14 + 10 * k, '75,22,55', 0.12 + 0.06 * k);
      }
      if (violence !== 'off') {
        if (this.headDamage > 38 && !this.hasCut.arcadeL && side >= 0) this.addCut('arcadeL');
        else if (this.headDamage > 38 && !this.hasCut.arcadeR && side < 0) this.addCut('arcadeR');
        if (this.headDamage > 62 && !this.hasCut.nose) this.addCut('nose');
        if (this.headDamage > 85) {
          if (!this.hasCut.arcadeL) this.addCut('arcadeL');
          if (!this.hasCut.arcadeR) this.addCut('arcadeR');
        }
      }
    } else if (zone === 'body') {
      this.bodyDamage += damage;
      const u = 0.5 + side * 0.17 + (Math.random() - 0.5) * 0.08;
      const v = 0.35 + Math.random() * 0.35;
      const [x, y] = torsoUV(u, v);
      this.blot(x, y, 20 + 12 * k, '185,45,40', 0.1 + 0.07 * k);
      if (this.bodyDamage > 35) this.blot(x, y, 10 + 8 * k, '85,25,60', 0.1 + 0.05 * k);
    } else if (zone === 'legs') {
      const s = side >= 0 ? 0 : 1; // jambe gauche (côté +X) ou droite
      this.legDamage[s] += damage;
      const u = 0.5 + 0.2 * (s === 0 ? 1 : -1) + (Math.random() - 0.5) * 0.1; // extérieur de la cuisse
      const v = 0.6 + Math.random() * 0.2;
      const [x, y] = legUV(s, u, v);
      this.blot(x, y, 14 + 8 * k, '190,45,40', 0.14 + 0.08 * k);
      if (this.legDamage[s] > 25) this.blot(x, y, 9 + 6 * k, '80,25,60', 0.16 + 0.06 * k);
    }
  }

  addCut(where) {
    this.hasCut[where] = true;
    let u;
    let v;
    let len;
    let angle;
    if (where === 'arcadeL') {
      u = 0.555; v = 0.6; len = 16; angle = -0.25;
    } else if (where === 'arcadeR') {
      u = 0.445; v = 0.6; len = 16; angle = 0.25;
    } else {
      u = 0.5; v = 0.47; len = 8; angle = 1.3;
    }
    const [x, y] = headUV(u, v);
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.strokeStyle = 'rgba(70,5,8,0.95)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-len / 2, 0);
    ctx.quadraticCurveTo(0, 2, len / 2, 0);
    ctx.stroke();
    ctx.restore();
    this.blot(x, y, 12, '150,10,15', 0.55);
    this.cuts.push({ x, y, streak: 0, where });
    this.dirty = true;
  }

  /** Fait couler le sang des coupures (appelé régulièrement). */
  bleed(amount) {
    if (!this.cuts.length) return;
    const ctx = this.ctx;
    for (const c of this.cuts) {
      if (c.streak > 70) continue;
      const n = 1 + Math.floor(Math.random() * 2);
      for (let i = 0; i < n; i++) {
        const sx = c.x + (Math.random() - 0.5) * 8;
        const sy = c.y + c.streak * (0.5 + Math.random() * 0.5);
        const l = 6 + Math.random() * 10 * amount;
        ctx.strokeStyle = `rgba(${120 + Math.random() * 40},8,10,${0.35 + 0.3 * Math.random()})`;
        ctx.lineWidth = 1.5 + Math.random() * 2;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + (Math.random() - 0.5) * 2, sy + l);
        ctx.stroke();
      }
      c.streak += 2 + 3 * amount;
    }
    this.dirty = true;
  }

  update() {
    if (this.dirty) {
      this.texture.needsUpdate = true;
      this.dirty = false;
    }
  }
}
