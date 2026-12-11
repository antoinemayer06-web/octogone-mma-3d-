import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Texture de dégâts peinte dans un canvas et appliquée au matériau du combattant.
// Atlas 1024x512 :  [ tête 0..512 ][ torse 512..768 ][ jambe G 768..896 ][ jambe D 896..1024 ]
// Chaque sommet reçoit des coordonnées "duv" calculées par projection cylindrique
// dans l'espace de bind (pose en T), plus un code de région (peau, short, torse, jambes).
// ---------------------------------------------------------------------------

const W = 1024;
const H = 512;
const HEAD_C = new THREE.Vector3(0, 1.66, 0.0);
const HEAD_Y0 = 1.48;
const HEAD_DY = 0.34;
const TORSO_Y0 = 0.95;
const TORSO_DY = 0.57;
const LEG_DY = 0.95;

const TAU = Math.PI * 2;

/** Ajoute les attributs duv + region à une géométrie skinnée (une seule fois). */
export function prepareGeometry(geometry) {
  if (geometry.userData.dmgPrepared) return;
  const pos = geometry.attributes.position;
  const n = pos.count;
  const duv = new Float32Array(n * 2);
  const region = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    let u = -1;
    let v = -1;
    let r = 0; // 0 peau, 1 short, 2 torse, 3 jambes (sous le short)
    const ax = Math.abs(x);
    if (y > 1.5 && ax < 0.16) {
      const a = Math.atan2(x - HEAD_C.x, z - HEAD_C.z);
      u = (0.5 + a / TAU) * 0.5;
      v = THREE.MathUtils.clamp((y - HEAD_Y0) / HEAD_DY, 0, 1);
    } else if (y >= TORSO_Y0 && y <= 1.52 && ax < 0.215) {
      const a = Math.atan2(x, z);
      u = 0.5 + (0.5 + a / TAU) * 0.25;
      v = THREE.MathUtils.clamp((y - TORSO_Y0) / TORSO_DY, 0, 1);
    } else if (y < TORSO_Y0 && ax < 0.3) {
      const side = x > 0 ? 0 : 1;
      const x0 = x > 0 ? 0.09 : -0.09;
      const a = Math.atan2(x - x0, z);
      u = 0.75 + side * 0.125 + (0.5 + a / TAU) * 0.125;
      v = THREE.MathUtils.clamp(y / LEG_DY, 0, 1);
    }
    // régions vêtements
    if (ax < 0.26 && y > 0.7 && y < 1.08) r = 1; // short
    else if (ax < 0.24 && y >= 1.08 && y < 1.52) r = 2; // torse
    else if (ax < 0.3 && y <= 0.7) r = 3; // bas des jambes
    duv[i * 2] = u;
    duv[i * 2 + 1] = v;
    region[i] = r;
  }
  geometry.setAttribute('duv', new THREE.BufferAttribute(duv, 2));
  geometry.setAttribute('region', new THREE.BufferAttribute(region, 1));
  geometry.userData.dmgPrepared = true;
}

/**
 * Crée le matériau PBR du combattant avec couleurs par région + texture de dégâts.
 * colors: [peau, short, torse, jambes]
 */
export function createFighterMaterial(colors, dmgTexture) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.0 });
  const uniforms = {
    regionColors: { value: colors.map((c) => new THREE.Color(c)) },
    dmgMap: { value: dmgTexture },
    sweat: { value: 0 },
    flash: { value: 0 },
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
        varying vec2 vDuv; varying float vRegion; float skinMask; float bloodMask;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 rc = regionColors[0];
        if (vRegion > 0.5 && vRegion < 1.5) rc = regionColors[1];
        else if (vRegion >= 1.5 && vRegion < 2.5) rc = regionColors[2];
        else if (vRegion >= 2.5) rc = regionColors[3];
        diffuseColor.rgb = rc;
        skinMask = (distance(rc, regionColors[0]) < 0.001) ? 1.0 : 0.0;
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
  mat.customProgramCacheKey = () => 'fighterMat';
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
