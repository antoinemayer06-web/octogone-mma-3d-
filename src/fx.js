import * as THREE from 'three';
import { CAGE_APOTHEM } from './settings.js';

// ---------------------------------------------------------------------------
// Particules de sang / sueur + gouttes persistantes au sol (nombre limité).
// ---------------------------------------------------------------------------

function makeSplatTexture() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(255,255,255,1)';
  const blob = (x, y, r) => {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };
  blob(S / 2, S / 2, S * 0.2);
  for (let i = 0; i < 12; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = S * (0.12 + Math.random() * 0.25);
    blob(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, S * (0.02 + Math.random() * 0.06));
  }
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

const MAX_P = 1600;

export class FX {
  constructor(scene) {
    this.scene = scene;
    // particules
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAX_P * 3);
    this.col = new Float32Array(MAX_P * 4);
    this.size = new Float32Array(MAX_P);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      uniforms: { scale: { value: 600 } },
      vertexShader: `
        attribute float size; attribute vec4 color; varying vec4 vColor; uniform float scale;
        void main(){ vColor = color; vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `
        varying vec4 vColor;
        void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d,d); if (r > 0.25) discard;
          float a = vColor.a * smoothstep(0.25, 0.12, r);
          gl_FragColor = vec4(vColor.rgb * (1.0 - r * 1.5), a); }`,
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.parts = [];
    for (let i = 0; i < MAX_P; i++) this.parts.push({ alive: false, p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, kind: 0, s: 0 });
    this.cursor = 0;

    // gouttes au sol
    this.maxDecals = 260;
    const dgeo = new THREE.PlaneGeometry(1, 1);
    dgeo.rotateX(-Math.PI / 2);
    const dmat = new THREE.MeshStandardMaterial({
      color: 0x5a0408, alphaMap: makeSplatTexture(), transparent: true, depthWrite: false,
      roughness: 0.25, metalness: 0.0, polygonOffset: true, polygonOffsetFactor: -2,
    });
    this.decals = new THREE.InstancedMesh(dgeo, dmat, this.maxDecals);
    this.decals.count = 0;
    this.decals.receiveShadow = true;
    this.decals.frustumCulled = false;
    scene.add(this.decals);
    this.decalCursor = 0;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._s = new THREE.Vector3();
    this.setViolence('full');
  }

  setViolence(v) {
    this.violence = v;
    this.decalLimit = v === 'full' ? this.maxDecals : v === 'reduced' ? 70 : 0;
  }

  clear() {
    for (const p of this.parts) p.alive = false;
    this.decals.count = 0;
    this.decalCursor = 0;
  }

  spawn(kind, p, v, size, life) {
    const part = this.parts[this.cursor];
    this.cursor = (this.cursor + 1) % MAX_P;
    part.alive = true;
    part.kind = kind;
    part.p.copy(p);
    part.v.copy(v);
    part.s = size;
    part.life = life;
    part.maxLife = life;
  }

  /** Impact : sang + sueur proportionnels à la puissance. dir = direction du coup. */
  impact(point, dir, power, bloodFactor) {
    const v = this.violence;
    const nSweat = Math.round(8 + power * 18);
    const tmp = new THREE.Vector3();
    for (let i = 0; i < nSweat; i++) {
      tmp.copy(dir).multiplyScalar(1 + Math.random() * 2.5 * power)
        .add(new THREE.Vector3((Math.random() - 0.5) * 2.2, Math.random() * 1.8, (Math.random() - 0.5) * 2.2));
      this.spawn(0, point, tmp, 0.012 + Math.random() * 0.014, 0.5 + Math.random() * 0.5);
    }
    if (v === 'off' || bloodFactor <= 0) return;
    const mult = v === 'full' ? 1 : 0.35;
    const nBlood = Math.round((4 + power * 30) * bloodFactor * mult);
    for (let i = 0; i < nBlood; i++) {
      tmp.copy(dir).multiplyScalar(0.8 + Math.random() * 2.2 * power)
        .add(new THREE.Vector3((Math.random() - 0.5) * 1.6, Math.random() * 1.4 - 0.2, (Math.random() - 0.5) * 1.6));
      this.spawn(1, point, tmp, 0.01 + Math.random() * 0.022 * (0.5 + power), 1.5 + Math.random());
    }
  }

  /** Coup bloqué : petite bouffée de sueur sur la garde, jamais de sang. */
  blocked(point, dir) {
    const tmp = new THREE.Vector3();
    for (let i = 0; i < 6; i++) {
      tmp.copy(dir).multiplyScalar(-0.4 + Math.random() * 0.4)
        .add(new THREE.Vector3((Math.random() - 0.5) * 1.4, Math.random() * 0.9, (Math.random() - 0.5) * 1.4));
      this.spawn(0, point, tmp, 0.008 + Math.random() * 0.008, 0.3 + Math.random() * 0.25);
    }
  }

  /** Gouttes qui tombent d'une coupure. */
  drip(point, violence) {
    if (violence === 'off') return;
    const n = violence === 'full' ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const p = point.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.08, -0.05, 0.08));
      this.spawn(1, p, new THREE.Vector3((Math.random() - 0.5) * 0.3, -0.2, (Math.random() - 0.5) * 0.3), 0.012 + Math.random() * 0.01, 2.5);
    }
  }

  addDecal(x, z, size) {
    if (this.decalLimit <= 0) return;
    if (Math.hypot(x, z) > CAGE_APOTHEM + 0.3) return;
    const i = this.decalCursor;
    this.decalCursor = (this.decalCursor + 1) % this.decalLimit;
    this.decals.count = Math.min(this.decalLimit, Math.max(this.decals.count, i + 1));
    this._q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI * 2);
    this._s.set(size, 1, size * (0.8 + Math.random() * 0.4));
    this._m.compose(new THREE.Vector3(x, 0.004 + (i % 7) * 0.0004, z), this._q, this._s);
    this.decals.setMatrixAt(i, this._m);
    this.decals.instanceMatrix.needsUpdate = true;
  }

  update(dt) {
    const pos = this.pos;
    const col = this.col;
    const size = this.size;
    for (let i = 0; i < MAX_P; i++) {
      const p = this.parts[i];
      if (!p.alive) {
        size[i] = 0;
        continue;
      }
      p.life -= dt;
      p.v.y -= 9.8 * dt;
      p.v.multiplyScalar(Math.exp(-(p.kind === 0 ? 1.8 : 0.6) * dt));
      p.p.addScaledVector(p.v, dt);
      if (p.p.y <= 0.004) {
        if (p.kind === 1 && Math.random() < 0.55) this.addDecal(p.p.x, p.p.z, 0.03 + p.s * 3 + Math.random() * 0.05);
        p.alive = false;
      }
      if (p.life <= 0) p.alive = false;
      pos[i * 3] = p.p.x;
      pos[i * 3 + 1] = p.p.y;
      pos[i * 3 + 2] = p.p.z;
      const fade = Math.min(1, p.life / 0.3);
      if (p.kind === 0) {
        col[i * 4] = 0.85; col[i * 4 + 1] = 0.88; col[i * 4 + 2] = 0.95; col[i * 4 + 3] = 0.45 * fade;
      } else {
        col[i * 4] = 0.42; col[i * 4 + 1] = 0.01; col[i * 4 + 2] = 0.02; col[i * 4 + 3] = 0.95 * fade;
      }
      size[i] = p.alive ? p.s : 0;
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.attributes.size.needsUpdate = true;
  }
}
