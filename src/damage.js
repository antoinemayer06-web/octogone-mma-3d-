import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Matériau des combattants. Chaque sommet reçoit un code de région (peau, short,
// torse, jambes) pour colorer le modèle de secours sans texture. Les blessures
// (texture peinte, gonflements) sont dans injury.js.
// ---------------------------------------------------------------------------

/**
 * Ajoute l'attribut region à une géométrie skinnée (une seule fois).
 * positions : positions des sommets en pose de repos dans l'espace normalisé
 * (mètres, +Y haut, +Z avant, gauche du personnage sur +X).
 * ref : repères tirés du squelette (centre de la tête, hauteur du cou et du bassin).
 */
export function prepareGeometry(geometry, positions, ref) {
  if (geometry.userData.dmgPrepared) return;
  const n = positions.length / 3;
  const region = new Float32Array(n);
  const torsoTop = ref.neckY + 0.02;
  const torsoX = Math.max(0.17, ref.shoulderX * 1.35);
  const legX = ref.legX;
  const shortsLow = ref.hipsY - 0.34;
  const shortsHigh = ref.hipsY + 0.04;
  for (let i = 0; i < n; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    let r = 0; // 0 peau, 1 short, 2 torse, 3 jambes (sous le short)
    const ax = Math.abs(x);
    // régions vêtements
    if (ax < legX * 3.0 && y > shortsLow && y < shortsHigh) r = 1; // short
    else if (ax < torsoX * 1.1 && y >= shortsHigh && y < torsoTop) r = 2; // torse
    else if (ax < legX * 3.3 && y <= shortsLow) r = 3; // bas des jambes
    region[i] = r;
  }
  geometry.setAttribute('region', new THREE.BufferAttribute(region, 1));
  geometry.userData.dmgPrepared = true;
}

/**
 * Matériau PBR du combattant.
 * - modèle sans texture (Xbot de secours) : couleurs par région [peau, short, torse, jambes] ;
 * - modèle texturé : on garde ses textures ; recolore éventuellement le short ;
 * - injury = true (peau des modèles MakeHuman) : blessures peintes dans l'espace UV de la peau
 *   (bleus, coupures, sang), gonflements du maillage et déformation à l'impact (voir injury.js).
 */
export function createFighterMaterial(colors, dmgTexture, base = null, recolorShorts = true, injury = false) {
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
  injury = injury && !!mat.map;
  const uniforms = {
    regionColors: { value: colors.map((c) => new THREE.Color(c)) },
    dmgMap: { value: dmgTexture },
    sweat: { value: 0 },
    flash: { value: 0 },
    useRegion: { value: useRegion },
    recolor: { value: base && recolorShorts ? 1 : 0 },
    uImpact: { value: new THREE.Vector4(0, 0, 0, 0) },
    uImpactN: { value: new THREE.Vector3(0, 0, 1) },
    uImpactT: { value: 0 },
    uImpactR: { value: 0.0016 },
    tatMap: { value: null },
  };
  if (injury) mat.defines = { ...(mat.defines || {}), MFC_INJURY: '' };
  mat.userData.uniforms = uniforms;
  mat.userData.injury = injury;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float region; varying float vRegion;
        #ifdef MFC_INJURY
        attribute float swell; attribute vec3 swellDir; varying float vSwell;
        uniform vec4 uImpact; uniform vec3 uImpactN; uniform float uImpactT; uniform float uImpactR;
        #endif`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vRegion = region;
        #ifdef MFC_INJURY
        // gonflements (arcade, pommette, front, cuisse) et paupière qui se ferme
        transformed += swellDir * swell;
        vSwell = swell;
        // déformation à l'impact : la peau s'enfonce puis rebondit (onde amortie)
        if (uImpact.w > 0.0) {
          vec3 dI = position - uImpact.xyz;
          float wI = exp(-dot(dI, dI) / uImpactR);
          // un seul enfoncement bref qui revient en douceur (plus d'effet « gelée »)
          float xI = uImpactT * 26.0;
          float wave = uImpact.w * xI * exp(1.0 - xI);
          transformed -= uImpactN * wI * wave;
        }
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 regionColors[4]; uniform sampler2D dmgMap; uniform float sweat; uniform float flash;
        uniform float useRegion; uniform float recolor;
        varying float vRegion; float skinMask; float bloodMask;
        #ifdef MFC_TATTOO
        uniform sampler2D tatMap;
        #endif
        #ifdef MFC_INJURY
        varying float vSwell;
        #endif`,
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
        #if defined(MFC_TATTOO) && defined(USE_MAP)
        {
          // tatouages : l'encre est sous la peau (teintée par elle, un peu passée)
          vec4 tt = texture2D(tatMap, vMapUv);
          vec3 ink = tt.rgb * mix(vec3(1.0), diffuseColor.rgb * 1.7, 0.3);
          diffuseColor.rgb = mix(diffuseColor.rgb, ink, tt.a * 0.88);
        }
        #endif
        #if defined(MFC_INJURY) && defined(USE_MAP)
        {
          vec4 dm = texture2D(dmgMap, vMapUv);
          diffuseColor.rgb = mix(diffuseColor.rgb, dm.rgb, dm.a);
          // sang (rouge très sombre, presque sans vert) : brillant et humide
          bloodMask = dm.a * step(dm.g, dm.r * 0.035) * step(0.02, dm.r);
          float sw = smoothstep(0.0, 0.007, vSwell);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(1.07, 0.92, 0.95), sw);
        }
        #endif
        diffuseColor.rgb += vec3(flash * 0.35, flash * 0.05, flash * 0.05) * skinMask;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.3, sweat * skinMask);
        roughnessFactor = mix(roughnessFactor, 0.3, bloodMask);
        #ifdef MFC_INJURY
        roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.6, smoothstep(0.0, 0.007, vSwell));
        #endif`,
      );
  };
  mat.customProgramCacheKey = () => 'fighterMat' + (base ? (base.map ? 'T' : 'B') : 'R') + (injury ? 'I' : '') + ('MFC_TATTOO' in (mat.defines || {}) ? 't' : '');
  return mat;
}

