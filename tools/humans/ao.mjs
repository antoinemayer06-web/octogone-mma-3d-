// Occlusion ambiante par sommet (lancer de rayons, three-mesh-bvh).
// Usage : node ao.mjs in.bin out.bin  (in = nv, nt, positions f32, normales f32, indices u32)
import fs from 'node:fs';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const buf = fs.readFileSync(process.argv[2]);
const nv = buf.readUInt32LE(0);
const nt = buf.readUInt32LE(4);
let o = 8;
const pos = new Float32Array(buf.buffer.slice(buf.byteOffset + o, buf.byteOffset + o + nv * 12)); o += nv * 12;
const nor = new Float32Array(buf.buffer.slice(buf.byteOffset + o, buf.byteOffset + o + nv * 12)); o += nv * 12;
const idx = new Uint32Array(buf.buffer.slice(buf.byteOffset + o, buf.byteOffset + o + nt * 12));
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
geo.setIndex(new THREE.BufferAttribute(idx, 1));
const bvh = new MeshBVH(geo);
const RAYS = 64;
const MAXD = Number(process.argv[4] || 0.3);
const out = new Float32Array(nv);
const ray = new THREE.Ray();
const n = new THREE.Vector3();
const t1 = new THREE.Vector3();
const t2 = new THREE.Vector3();
const d = new THREE.Vector3();
let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
for (let i = 0; i < nv; i++) {
  n.set(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]).normalize();
  t1.set(Math.abs(n.x) < 0.9 ? 1 : 0, Math.abs(n.x) < 0.9 ? 0 : 1, 0).cross(n).normalize();
  t2.crossVectors(n, t1);
  let occ = 0;
  for (let r = 0; r < RAYS; r++) {
    const u = rnd(), v = rnd();
    const rr = Math.sqrt(u), th = 2 * Math.PI * v;
    d.copy(n).multiplyScalar(Math.sqrt(1 - u)).addScaledVector(t1, rr * Math.cos(th)).addScaledVector(t2, rr * Math.sin(th));
    ray.origin.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]).addScaledVector(n, 0.0015);
    ray.direction.copy(d);
    const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, MAXD);
    if (hit) occ += 1 - hit.distance / MAXD * 0.5;
  }
  out[i] = 1 - occ / RAYS;
}
fs.writeFileSync(process.argv[3], Buffer.from(out.buffer));
