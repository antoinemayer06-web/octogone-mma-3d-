import * as THREE from 'three';
import { CAGE_APOTHEM, CAGE_RADIUS, CAGE_HEIGHT } from './settings.js';

// ---------------------------------------------------------------------------
// Arène : octogone (tapis avec logo inventé, grillage, poteaux), projecteurs,
// tribunes sombres avec public stylisé.
// ---------------------------------------------------------------------------

function octagonPoints(r) {
  const pts = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
  }
  return pts;
}

function makeMatTexture() {
  const S = 2048;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  // fond du tapis
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, '#2b2f36');
  grad.addColorStop(1, '#1b1e23');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  // grain de toile
  const img = g.getImageData(0, 0, S, S);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 10;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  const cx = S / 2;
  // bord de l'octogone (bande rouge sombre)
  g.save();
  g.translate(cx, cx);
  g.strokeStyle = '#6d1418';
  g.lineWidth = 34;
  g.beginPath();
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const r = S / 2 - 30;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.stroke();
  // cercle central
  g.strokeStyle = 'rgba(220,220,220,0.55)';
  g.lineWidth = 10;
  g.beginPath();
  g.arc(0, 0, 330, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = 'rgba(200,40,45,0.8)';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(0, 0, 300, 0, Math.PI * 2);
  g.stroke();
  // logo du jeu : "MFC" (Mayer Fighting Club) + octogone stylisé
  g.fillStyle = 'rgba(215,215,215,0.5)';
  g.font = 'bold 190px Impact, Arial Black, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('MFC', 0, -40);
  g.fillStyle = 'rgba(210,40,45,0.95)';
  g.font = 'bold 86px Impact, Arial Black, sans-serif';
  g.fillText('MAYER FIGHTING CLUB', 0, 90);
  g.strokeStyle = 'rgba(230,230,230,0.6)';
  g.lineWidth = 8;
  g.beginPath();
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const x = Math.cos(a) * 120;
    const y = Math.sin(a) * 120 - 230;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.stroke();
  // logos de "sponsors" fictifs sur les côtés
  const sponsors = ['VOLTA ENERGY', 'KORVO', 'NORTHLINE', 'APEX GRIP'];
  g.font = 'bold 70px Arial Black, sans-serif';
  sponsors.forEach((s, i) => {
    g.save();
    g.rotate((i / 4) * Math.PI * 2 + Math.PI / 4);
    g.fillStyle = 'rgba(180,185,195,0.35)';
    g.fillText(s, 0, -720);
    g.restore();
  });
  g.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeFenceTexture() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.clearRect(0, 0, S, S);
  g.strokeStyle = 'rgba(25,25,25,1)';
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(0, S / 2); g.lineTo(S / 2, 0);
  g.moveTo(S / 2, S); g.lineTo(S, S / 2);
  g.moveTo(0, S / 2); g.lineTo(S / 2, S);
  g.moveTo(S / 2, 0); g.lineTo(S, S / 2);
  g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

export function buildArena(scene, quality) {
  const high = quality === 'high';
  const group = new THREE.Group();
  scene.add(group);

  scene.background = new THREE.Color(0x030305);
  scene.fog = new THREE.Fog(0x030305, 14, 40);

  // --- tapis
  const matGeo = new THREE.CircleGeometry(CAGE_RADIUS + 0.02, 8);
  matGeo.rotateX(-Math.PI / 2);
  const matMat = new THREE.MeshStandardMaterial({ map: makeMatTexture(), roughness: 0.82, metalness: 0 });
  const mat = new THREE.Mesh(matGeo, matMat);
  mat.receiveShadow = true;
  group.add(mat);

  // --- plateforme / apron
  const apronShape = new THREE.Shape(octagonPoints(CAGE_RADIUS + 1.0));
  apronShape.holes.push(new THREE.Path(octagonPoints(CAGE_RADIUS + 0.01)));
  const apronGeo = new THREE.ExtrudeGeometry(apronShape, { depth: 1.2, bevelEnabled: false, steps: 1 });
  apronGeo.rotateX(Math.PI / 2);
  apronGeo.translate(0, 0.005, 0);
  const apron = new THREE.Mesh(apronGeo, new THREE.MeshStandardMaterial({ color: 0x0d0e11, roughness: 0.7 }));
  apron.receiveShadow = true;
  group.add(apron);
  const skirtGeo = new THREE.CylinderGeometry(CAGE_RADIUS + 1.0, CAGE_RADIUS + 1.0, 1.2, 8, 1, true);
  // jupe avec un liseré rouge
  const skirt = new THREE.Mesh(skirtGeo, new THREE.MeshStandardMaterial({ color: 0x131318, roughness: 0.6, side: THREE.DoubleSide }));
  skirt.position.y = -0.6;
  group.add(skirt);

  // --- sol de la salle
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 48), new THREE.MeshStandardMaterial({ color: 0x07070a, roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.2;
  floor.receiveShadow = high;
  group.add(floor);

  // --- poteaux, bourrelets, grillage
  const pts = octagonPoints(CAGE_RADIUS);
  const postMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1f, roughness: 0.35, metalness: 0.6 });
  const padMat = new THREE.MeshStandardMaterial({ color: 0x101012, roughness: 0.55 });
  const padRed = new THREE.MeshStandardMaterial({ color: 0x5a0f13, roughness: 0.5 });
  const postGeo = new THREE.CylinderGeometry(0.06, 0.06, CAGE_HEIGHT + 0.1, 12);
  const padGeo = new THREE.CylinderGeometry(0.13, 0.13, CAGE_HEIGHT - 0.1, 16);
  for (const p of pts) {
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(p.x, (CAGE_HEIGHT + 0.1) / 2, p.y);
    post.castShadow = true;
    group.add(post);
    const pad = new THREE.Mesh(padGeo, padRed);
    pad.position.set(p.x * 0.995, CAGE_HEIGHT / 2 - 0.02, p.y * 0.995);
    pad.castShadow = true;
    group.add(pad);
  }
  const fenceTex = makeFenceTexture();
  const fenceMat = new THREE.MeshStandardMaterial({
    color: 0x222226, map: fenceTex, alphaMap: null, transparent: true, opacity: 1,
    alphaTest: 0.25, side: THREE.DoubleSide, metalness: 0.7, roughness: 0.45, depthWrite: true,
  });
  // on utilise la texture comme masque via alphaTest : canal alpha du canvas
  const railMat = padMat;
  for (let i = 0; i < 8; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % 8];
    const len = a.distanceTo(b);
    const mid = new THREE.Vector2().addVectors(a, b).multiplyScalar(0.5);
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const h = CAGE_HEIGHT - 0.32;
    const tex = fenceTex.clone();
    tex.repeat.set(len / 0.09, h / 0.09);
    tex.needsUpdate = true;
    const m = fenceMat.clone();
    m.map = tex;
    const fence = new THREE.Mesh(new THREE.PlaneGeometry(len, h), m);
    fence.position.set(mid.x, 0.3 + h / 2, mid.y);
    fence.rotation.y = -ang;
    group.add(fence);
    // bourrelet bas
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(len, 0.3, 0.12), padMat);
    bottom.position.set(mid.x * 1.005, 0.15, mid.y * 1.005);
    bottom.rotation.y = -ang;
    bottom.castShadow = true;
    bottom.receiveShadow = true;
    group.add(bottom);
    // rail haut rembourré
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, len, 12), railMat);
    top.rotation.z = Math.PI / 2;
    const holder = new THREE.Group();
    holder.position.set(mid.x, CAGE_HEIGHT - 0.02, mid.y);
    holder.rotation.y = -ang;
    holder.add(top);
    top.castShadow = true;
    group.add(holder);
  }

  // --- tribunes et public
  const standMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0e, roughness: 0.9 });
  for (let i = 0; i < 6; i++) {
    const r0 = CAGE_RADIUS + 3.2 + i * 1.1;
    const tier = new THREE.Mesh(new THREE.CylinderGeometry(r0 + 1.1, r0 + 1.1, 0.5, 48, 1, true), standMat);
    tier.position.y = -1.2 + i * 0.55 + 0.25;
    group.add(tier);
    const ring = new THREE.Mesh(new THREE.RingGeometry(r0, r0 + 1.1, 48), standMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -1.2 + i * 0.55 + 0.5;
    group.add(ring);
  }
  const crowdCount = high ? 900 : 380;
  const personGeo = new THREE.CapsuleGeometry(0.2, 0.55, 3, 6);
  personGeo.translate(0, 0.48, 0);
  const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.9, color: 0xffffff });
  const crowd = new THREE.InstancedMesh(personGeo, crowdMat, crowdCount);
  const m4 = new THREE.Matrix4();
  const col = new THREE.Color();
  const crowdData = [];
  for (let i = 0; i < crowdCount; i++) {
    const row = i % 6;
    const r = CAGE_RADIUS + 3.5 + row * 1.1 + Math.random() * 0.3;
    const a = Math.random() * Math.PI * 2;
    const y = -1.2 + row * 0.55 + 0.5;
    const s = 0.85 + Math.random() * 0.3;
    m4.makeScale(s, s, s).setPosition(Math.cos(a) * r, y, Math.sin(a) * r);
    crowd.setMatrixAt(i, m4);
    col.setHSL(Math.random(), 0.25, 0.06 + Math.random() * 0.08);
    crowd.setColorAt(i, col);
    crowdData.push({ a, r, y, s, phase: Math.random() * 10 });
  }
  group.add(crowd);

  // flashs de téléphones / appareils photo
  const flashGeo = new THREE.BufferGeometry();
  const nFlash = high ? 220 : 90;
  const fpos = new Float32Array(nFlash * 3);
  for (let i = 0; i < nFlash; i++) {
    const row = Math.floor(Math.random() * 6);
    const r = CAGE_RADIUS + 3.4 + row * 1.1;
    const a = Math.random() * Math.PI * 2;
    fpos[i * 3] = Math.cos(a) * r;
    fpos[i * 3 + 1] = -1.2 + row * 0.55 + 1.25;
    fpos[i * 3 + 2] = Math.sin(a) * r;
  }
  flashGeo.setAttribute('position', new THREE.BufferAttribute(fpos, 3));
  const flashMat = new THREE.PointsMaterial({ color: 0xbfd4ff, size: 0.06, transparent: true, opacity: 0.8, depthWrite: false });
  const flashes = new THREE.Points(flashGeo, flashMat);
  group.add(flashes);

  // --- structure d'éclairage au-dessus de la cage
  const truss = new THREE.Mesh(
    new THREE.TorusGeometry(3.4, 0.06, 6, 8),
    new THREE.MeshStandardMaterial({ color: 0x15151a, metalness: 0.8, roughness: 0.4 }),
  );
  truss.rotation.x = Math.PI / 2;
  truss.rotation.z = Math.PI / 8;
  truss.position.y = 7.2;
  group.add(truss);

  // --- lumières
  scene.add(new THREE.HemisphereLight(0x8090b0, 0x050505, 0.35));
  const lights = [];
  const main = new THREE.SpotLight(0xfff1e0, 170, 0, Math.PI / 4.2, 0.65, 2);
  main.position.set(0, 8.5, 0);
  main.target.position.set(0, 0, 0);
  main.castShadow = true;
  main.shadow.mapSize.set(high ? 2048 : 1024, high ? 2048 : 1024);
  main.shadow.bias = -0.0002;
  main.shadow.normalBias = 0.02;
  main.shadow.radius = high ? 6 : 3;
  main.shadow.blurSamples = 16;
  main.shadow.camera.near = 3;
  main.shadow.camera.far = 14;
  scene.add(main, main.target);
  lights.push(main);
  const n = high ? 4 : 2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.PI / 4;
    const s = new THREE.SpotLight(0xdfe8ff, 110, 0, Math.PI / 5, 0.7, 2);
    s.position.set(Math.cos(a) * 3.4, 7.2, Math.sin(a) * 3.4);
    s.target.position.set(-Math.cos(a) * 1.2, 0, -Math.sin(a) * 1.2);
    if (high && i < 2) {
      s.castShadow = true;
      s.shadow.mapSize.set(1024, 1024);
      s.shadow.radius = 5;
      s.shadow.bias = -0.0002;
      s.shadow.normalBias = 0.02;
    }
    scene.add(s, s.target);
    lights.push(s);
    // "lampes" visibles
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 0.3, 12), new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xfff3dd, emissiveIntensity: 3 }));
    lamp.position.copy(s.position);
    group.add(lamp);
  }
  // lumière d'appoint rouge/bleue sur le public
  const rim1 = new THREE.PointLight(0xff2a2a, 40, 20, 2);
  rim1.position.set(8, 2, 0);
  const rim2 = new THREE.PointLight(0x2a5cff, 40, 20, 2);
  rim2.position.set(-8, 2, 0);
  scene.add(rim1, rim2);

  let t = 0;
  return {
    group,
    update(dt, excitement) {
      t += dt;
      // flashs qui clignotent
      flashMat.opacity = 0.35 + 0.45 * Math.abs(Math.sin(t * 7.3)) * Math.random() + excitement * 0.2;
      flashMat.size = 0.05 + excitement * 0.04;
      // le public bouge un peu
      if (Math.floor(t * 10) % 2 === 0) {
        const amp = 0.03 + excitement * 0.12;
        for (let i = 0; i < crowdData.length; i += 2) {
          const d = crowdData[i];
          const y = d.y + Math.max(0, Math.sin(t * (3 + excitement * 4) + d.phase)) * amp;
          m4.makeScale(d.s, d.s, d.s).setPosition(Math.cos(d.a) * d.r, y, Math.sin(d.a) * d.r);
          crowd.setMatrixAt(i, m4);
        }
        crowd.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
