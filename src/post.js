import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';

// Post-processing : SSAO (qualité haute), bloom léger, vignettage + étalonnage, sortie ACES.
const VignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    strength: { value: 0.55 },
    redPulse: { value: 0 },
    desat: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float strength; uniform float redPulse; uniform float desat; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = vUv - 0.5;
      float v = 1.0 - dot(d, d) * strength * 2.2;
      c.rgb *= clamp(v, 0.0, 1.0);
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      c.rgb = mix(c.rgb, vec3(l), desat);
      c.rgb += vec3(redPulse * 0.25, 0.0, 0.0) * (1.0 - v);
      gl_FragColor = c;
    }`,
};

export function createComposer(renderer, scene, camera, quality) {
  const high = quality === 'high';
  const size = renderer.getSize(new THREE.Vector2());
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  let ssao = null;
  if (high) {
    ssao = new SSAOPass(scene, camera, size.x, size.y);
    ssao.kernelRadius = 0.25;
    ssao.minDistance = 0.001;
    ssao.maxDistance = 0.05;
    composer.addPass(ssao);
  }
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), high ? 0.3 : 0.2, 0.45, 1.05);
  composer.addPass(bloom);
  const vignette = new ShaderPass(VignetteShader);
  composer.addPass(vignette);
  composer.addPass(new OutputPass());
  return { composer, vignette, ssao, bloom };
}
