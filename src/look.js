import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Apparence achetée à la boutique : gants, shorts (motifs) et tatouages.
// - gants MMA modélisés : rembourrage sur les phalanges, paume ouverte, scratch au poignet ;
// - short : motif peint dans une texture enroulée autour des hanches ;
// - tatouages : dessinés au canevas puis projetés sur la peau (cylindre autour d'un membre
//   ou plan sur le torse / le dos), directement dans la texture UV de la peau.
// Les adversaires utilisent les mêmes tatouages (liste « tattoos » du roster).
// ---------------------------------------------------------------------------

export const GLOVES = [
  { id: 'noir', name: 'Noirs', price: 0, base: '#161616', accent: '#2c2c2c', trim: '#d4a017' },
  { id: 'rouge', name: 'Rouges MFC', price: 300, base: '#a3121a', accent: '#f2f2f2', trim: '#f2f2f2' },
  { id: 'bleu', name: 'Bleus', price: 300, base: '#1747b8', accent: '#f2f2f2', trim: '#f2f2f2' },
  { id: 'blanc', name: 'Blancs', price: 400, base: '#e8e8e8', accent: '#151515', trim: '#151515' },
  { id: 'neon', name: 'Néon vert', price: 600, base: '#39d51a', accent: '#111111', trim: '#111111' },
  { id: 'camo', name: 'Camouflage', price: 800, base: '#4b5320', accent: '#2b2b1b', trim: '#c9b98a', pattern: 'camo' },
  { id: 'tricolore', name: 'Tricolores', price: 900, base: '#1f3fa0', accent: '#f2f2f2', trim: '#c8102e', pattern: 'tricolore' },
  { id: 'or', name: 'Or', price: 1500, base: '#d4a017', accent: '#111111', trim: '#111111', metal: 0.55 },
];

export const SHORTS = [
  { id: 'noir', name: 'Noir', price: 0, base: '#141414', trim: '#d4a017' },
  { id: 'rouge', name: 'Rouge', price: 300, base: '#b3141c', trim: '#f2f2f2' },
  { id: 'bleu', name: 'Bleu', price: 300, base: '#1747b8', trim: '#f2f2f2' },
  { id: 'blancor', name: 'Blanc et or', price: 600, base: '#f0f0f0', trim: '#d4a017' },
  { id: 'camo', name: 'Camouflage', price: 800, pattern: 'camo' },
  { id: 'drapeau', name: 'Drapeau français', price: 900, pattern: 'drapeau' },
  { id: 'flammes', name: 'Flammes', price: 1000, pattern: 'flammes' },
  { id: 'leopard', name: 'Léopard', price: 1200, pattern: 'leopard' },
  { id: 'imperial', name: 'Or impérial', price: 2000, pattern: 'imperial' },
];

// emplacements : une manche couvre aussi biceps, avant-bras et épaule du même bras
const CLASH = {
  sleeveR: ['bicepsR', 'forearmR', 'shoulderR'],
  sleeveL: ['bicepsL', 'forearmL', 'shoulderL'],
};
export const TATTOOS = [
  { id: 'etoile', name: 'Étoile nautique (poitrine)', price: 400, slot: 'chestL' },
  { id: 'mfc', name: 'Écriture « MFC » (avant-bras)', price: 450, slot: 'forearmR' },
  { id: 'barbele', name: 'Brassard barbelé (biceps)', price: 500, slot: 'bicepsR' },
  { id: 'cotes', name: 'Écriture sur les côtes', price: 700, slot: 'ribsR' },
  { id: 'tribal', name: 'Tribal (épaule)', price: 800, slot: 'shoulderL' },
  { id: 'rose', name: 'Rose (avant-bras)', price: 900, slot: 'forearmL' },
  { id: 'ailes', name: 'Ailes (dos)', price: 1500, slot: 'back' },
  { id: 'maori', name: 'Manche maorie (bras droit)', price: 2000, slot: 'sleeveR' },
  // réservés aux adversaires
  { id: 'maoriL', name: 'Manche maorie (bras gauche)', price: 0, slot: 'sleeveL', npc: true },
  { id: 'script', name: 'Écriture (avant-bras)', price: 0, slot: 'forearmR', npc: true },
];
export const TATTOO_BY_ID = Object.fromEntries(TATTOOS.map((t) => [t.id, t]));
export const GLOVE_BY_ID = Object.fromEntries(GLOVES.map((t) => [t.id, t]));
export const SHORTS_BY_ID = Object.fromEntries(SHORTS.map((t) => [t.id, t]));

/** Deux tatouages occupent-ils la même place ? */
export function tattooClash(a, b) {
  const sa = TATTOO_BY_ID[a]?.slot;
  const sb = TATTOO_BY_ID[b]?.slot;
  if (!sa || !sb) return false;
  return sa === sb || (CLASH[sa] || []).includes(sb) || (CLASH[sb] || []).includes(sa);
}

// ------------------------------------------------------------------ petits outils de dessin
function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

const INK = '#101418';

// ------------------------------------------------------------------ dessins des tatouages
// chaque dessin remplit un canevas transparent ; l'encre est opaque, la peau fait le reste
const DRAW = {
  barbele(ctx, W, H) {
    // deux fils torsadés tout autour du bras, avec des pointes
    ctx.strokeStyle = INK;
    ctx.lineCap = 'round';
    const tw = 7;
    for (const ph of [0, Math.PI]) {
      ctx.lineWidth = H * 0.07;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 4) {
        const y = H / 2 + Math.sin((x / W) * tw * Math.PI * 2 + ph) * H * 0.2;
        if (x) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    ctx.lineWidth = H * 0.045;
    for (let k = 0; k < tw * 2; k++) {
      const x = ((k + 0.5) / (tw * 2)) * W;
      const y = H / 2;
      const s = H * 0.16;
      ctx.beginPath();
      ctx.moveTo(x - s, y - s);
      ctx.lineTo(x + s, y + s);
      ctx.moveTo(x + s, y - s);
      ctx.lineTo(x - s, y + s);
      ctx.stroke();
    }
  },
  etoile(ctx, W, H) {
    const cx = W / 2;
    const cy = H / 2;
    const R = W * 0.46;
    const r = R * 0.42;
    const pt = (i, rad) => {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      return [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad];
    };
    for (let i = 0; i < 10; i += 2) {
      const o = pt(i, R);
      const l = pt(i - 1, r);
      const rr = pt(i + 1, r);
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(...l);
      ctx.lineTo(...o);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#9c1b1f';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(...o);
      ctx.lineTo(...rr);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = W * 0.018;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i <= 10; i++) {
      const p = pt(i, i % 2 ? r : R);
      if (i) ctx.lineTo(...p);
      else ctx.moveTo(...p);
    }
    ctx.stroke();
  },
  mfc(ctx, W, H) {
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `italic 900 ${Math.round(H * 0.62)}px Georgia, "Times New Roman", serif`;
    ctx.fillText('MFC', W / 2, H * 0.47);
    ctx.fillRect(W * 0.16, H * 0.82, W * 0.68, H * 0.045);
    ctx.font = `700 ${Math.round(H * 0.13)}px Georgia, serif`;
    ctx.fillText('MAYER FIGHTING CLUB', W / 2, H * 0.94);
  },
  script(ctx, W, H) {
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `italic 700 ${Math.round(H * 0.5)}px "Brush Script MT", "Segoe Script", cursive, Georgia, serif`;
    ctx.fillText('Loyauté', W / 2, H / 2);
  },
  cotes(ctx, W, H) {
    // écriture verticale le long des côtes
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `italic 700 ${Math.round(W * 0.32)}px "Brush Script MT", "Segoe Script", cursive, Georgia, serif`;
    ctx.fillText('Sans peur', 0, -W * 0.18);
    ctx.font = `italic 700 ${Math.round(W * 0.24)}px "Brush Script MT", "Segoe Script", cursive, Georgia, serif`;
    ctx.fillText('sans limite', 0, W * 0.2);
    ctx.restore();
  },
  tribal(ctx, W, H) {
    // épines courbes qui rayonnent depuis le haut de l'épaule
    ctx.fillStyle = INK;
    const cx = W * 0.5;
    const cy = H * 0.2;
    for (let k = 0; k < 7; k++) {
      const a = Math.PI * (0.12 + (k / 6) * 0.76);
      const len = H * (0.55 + 0.25 * Math.sin(k * 1.7));
      const curl = (k % 2 ? 1 : -1) * 0.5;
      const ex = cx + Math.cos(a) * len;
      const ey = cy + Math.sin(a) * len;
      const w = W * 0.07;
      const nx = -Math.sin(a);
      const ny = Math.cos(a);
      ctx.beginPath();
      ctx.moveTo(cx + nx * w, cy + ny * w);
      ctx.quadraticCurveTo(cx + Math.cos(a + curl) * len * 0.6 + nx * w * 0.6, cy + Math.sin(a + curl) * len * 0.6 + ny * w * 0.6, ex, ey);
      ctx.quadraticCurveTo(cx + Math.cos(a + curl) * len * 0.55 - nx * w * 0.4, cy + Math.sin(a + curl) * len * 0.55 - ny * w * 0.4, cx - nx * w, cy - ny * w);
      ctx.closePath();
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(cx, cy, W * 0.16, H * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.ellipse(cx, cy, W * 0.07, H * 0.05, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  },
  rose(ctx, W, H) {
    const cx = W * 0.5;
    const cy = H * 0.38;
    // tige et feuilles
    ctx.strokeStyle = '#1f3a1c';
    ctx.lineWidth = W * 0.025;
    ctx.beginPath();
    ctx.moveTo(cx, cy + H * 0.15);
    ctx.bezierCurveTo(cx - W * 0.05, cy + H * 0.35, cx + W * 0.06, cy + H * 0.45, cx, cy + H * 0.6);
    ctx.stroke();
    ctx.fillStyle = '#2d5a26';
    for (const [dx, dy, a] of [[-0.12, 0.32, -0.6], [0.11, 0.44, 0.7]]) {
      ctx.save();
      ctx.translate(cx + dx * W, cy + dy * H);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.ellipse(0, 0, W * 0.09, W * 0.04, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // pétales : couronnes d'arcs du plus grand au plus petit
    const rand = rng(11);
    for (let ring = 0; ring < 4; ring++) {
      const R = W * (0.22 - ring * 0.045);
      const n = 5 + ring;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + ring * 0.6 + rand() * 0.3;
        const px = cx + Math.cos(a) * R * 0.45;
        const py = cy + Math.sin(a) * R * 0.38;
        ctx.fillStyle = ring % 2 ? '#b0181f' : '#7d0f14';
        ctx.beginPath();
        ctx.ellipse(px, py, R * 0.62, R * 0.42, a, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = W * 0.01;
        ctx.beginPath();
        ctx.ellipse(px, py, R * 0.62, R * 0.42, a, Math.PI * 0.1, Math.PI * 1.1);
        ctx.stroke();
      }
    }
  },
  ailes(ctx, W, H) {
    // deux ailes déployées de part et d'autre de la colonne
    const cy = H * 0.3;
    for (const sd of [-1, 1]) {
      for (let row = 0; row < 4; row++) {
        const n = 7 - row;
        for (let i = 0; i < n; i++) {
          const t = i / (n - 1);
          const x0 = W / 2 + sd * W * 0.04;
          const ang = (-0.35 + t * 1.25 + row * 0.08) * Math.PI * 0.5;
          const len = W * (0.44 - row * 0.07) * (0.55 + 0.45 * Math.sin(t * Math.PI * 0.9 + 0.2));
          const bx = x0 + sd * Math.cos(ang) * W * 0.08 * (row + 1);
          const by = cy + Math.sin(ang) * H * 0.07 * (row + 1) + row * H * 0.05;
          const ex = bx + sd * Math.cos(ang) * len;
          const ey = by + Math.sin(ang) * len * 0.7;
          ctx.fillStyle = row === 0 ? INK : row === 1 ? '#22282e' : '#353c44';
          ctx.beginPath();
          ctx.moveTo(bx, by - H * 0.012);
          ctx.quadraticCurveTo((bx + ex) / 2, (by + ey) / 2 - H * 0.05, ex, ey);
          ctx.quadraticCurveTo((bx + ex) / 2, (by + ey) / 2 + H * 0.02, bx, by + H * 0.016);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
  },
  maori(ctx, W, H) {
    // manche maorie : bandes, dents de requin, spirales koru (x = tour du bras, y = épaule -> poignet)
    ctx.fillStyle = INK;
    ctx.strokeStyle = INK;
    const bands = [0.02, 0.16, 0.3, 0.44, 0.6, 0.76, 0.9];
    const rand = rng(5);
    for (let b = 0; b < bands.length - 1; b++) {
      const y0 = bands[b] * H;
      const y1 = bands[b + 1] * H;
      const hh = y1 - y0;
      ctx.fillRect(0, y0, W, hh * 0.1);
      ctx.fillRect(0, y1 - hh * 0.06, W, hh * 0.06);
      const kind = b % 3;
      if (kind === 0) {
        // dents de requin
        const n = 18;
        for (let i = 0; i < n; i++) {
          const x = (i / n) * W;
          ctx.beginPath();
          ctx.moveTo(x, y0 + hh * 0.12);
          ctx.lineTo(x + W / n, y0 + hh * 0.12);
          ctx.lineTo(x + W / n / 2, y0 + hh * 0.62);
          ctx.closePath();
          ctx.fill();
        }
      } else if (kind === 1) {
        // spirales koru
        const n = 7;
        ctx.lineWidth = hh * 0.07;
        for (let i = 0; i < n; i++) {
          const cx = ((i + 0.5) / n) * W;
          const cy = y0 + hh * 0.55;
          const R = Math.min(W / n, hh) * 0.4;
          ctx.beginPath();
          for (let a = 0; a < Math.PI * 4.2; a += 0.15) {
            const r = R * (1 - a / (Math.PI * 4.6));
            const x = cx + Math.cos(a + i) * r;
            const y = cy + Math.sin(a + i) * r;
            if (a) ctx.lineTo(x, y);
            else ctx.moveTo(x, y);
          }
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(cx, cy, R * 0.16, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // lignes parallèles ondulées
        ctx.lineWidth = hh * 0.06;
        for (let l = 0; l < 4; l++) {
          ctx.beginPath();
          for (let x = 0; x <= W; x += 6) {
            const y = y0 + hh * (0.25 + l * 0.18) + Math.sin((x / W) * Math.PI * 6 + rand() * 0.2) * hh * 0.05;
            if (x) ctx.lineTo(x, y);
            else ctx.moveTo(x, y);
          }
          ctx.stroke();
        }
      }
    }
  },
};
DRAW.maoriL = DRAW.maori;

/**
 * Projections : chaîne d'os (cylindre) ou plan. Positions en mètres dans l'espace du combattant
 * normalisé (1,80 m, gauche = +X, devant = +Z). doms : os dont la peau peut recevoir le dessin.
 */
const PROJ = {
  barbele: { cyl: ['RightArm', 'RightForeArm'], t: [0.42, 0.62], th: [-Math.PI, Math.PI], size: [1024, 128], doms: /RightArm$/ },
  etoile: { plane: { c: ['Spine2', 0.095, 0.075], n: [0, 0, 1], ex: [1, 0, 0], w: 0.11, h: 0.11 }, size: [512, 512], doms: /Spine|LeftShoulder/ },
  mfc: { cyl: ['RightForeArm', 'RightHand'], t: [0.18, 0.82], th: [-1.25, 1.25], swap: true, size: [1024, 300], doms: /RightForeArm|RightHand$/ },
  script: { cyl: ['RightForeArm', 'RightHand'], t: [0.15, 0.85], th: [-1.2, 1.2], swap: true, size: [1024, 260], doms: /RightForeArm|RightHand$/ },
  cotes: { plane: { c: ['Spine1', -0.13, 0.03], n: [-1, 0, 0], ex: [0, 0, 1], w: 0.1, h: 0.26 }, size: [256, 640], doms: /Spine|Hips/ },
  tribal: { cyl: ['LeftArm', 'LeftForeArm'], t: [-0.22, 0.5], th: [-1.55, 1.55], ref: 'out', size: [512, 512], doms: /LeftArm$|LeftShoulder|Spine2/ },
  rose: { cyl: ['LeftForeArm', 'LeftHand'], t: [0.2, 0.8], th: [-1.1, 1.1], size: [512, 600], doms: /LeftForeArm|LeftHand$/ },
  ailes: { plane: { c: ['Spine2', 0, -0.02], n: [0, 0, -1], ex: [-1, 0, 0], w: 0.44, h: 0.33 }, size: [1024, 768], doms: /Spine|Shoulder|Neck/ },
  maori: { cyl: ['RightArm', 'RightForeArm', 'RightHand'], t: [0.0, 0.93], th: [-Math.PI, Math.PI], size: [1024, 1536], doms: /RightArm$|RightForeArm|RightHand$|RightShoulder/ },
  maoriL: { cyl: ['LeftArm', 'LeftForeArm', 'LeftHand'], t: [0.0, 0.93], th: [-Math.PI, Math.PI], size: [1024, 1536], doms: /LeftArm$|LeftForeArm|LeftHand$|LeftShoulder/ },
};

const decalCache = new Map();
function decal(id) {
  if (!decalCache.has(id)) {
    const pr = PROJ[id];
    const [W, H] = pr.size;
    const c = canvas(W, H);
    DRAW[id](c.getContext('2d'), W, H);
    decalCache.set(id, { W, H, data: c.getContext('2d').getImageData(0, 0, W, H).data });
  }
  return decalCache.get(id);
}

const _a = new THREE.Vector3();
const _q = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();

/** Coordonnées (u, v) du dessin pour chaque sommet (NaN si hors du membre / mauvaise face). */
function projectVertices(id, rest, nrm, dom, J) {
  const pr = PROJ[id];
  const n = rest.length / 3;
  const out = new Float32Array(n * 2).fill(NaN);
  const P = new THREE.Vector3();
  if (pr.cyl) {
    const segs = [];
    let total = 0;
    for (let i = 0; i < pr.cyl.length - 1; i++) {
      const A = J[pr.cyl[i]];
      const B = J[pr.cyl[i + 1]];
      if (!A || !B) return out;
      const ax = B.clone().sub(A);
      const L = ax.length();
      segs.push({ A, ax, L, u: ax.clone().divideScalar(L), off: total });
      total += L;
    }
    for (let i = 0; i < n; i++) {
      if (!pr.doms.test(dom[i])) continue;
      P.set(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]);
      let best = null;
      let bd = Infinity;
      for (const s of segs) {
        const t = _a.copy(P).sub(s.A).dot(s.u) / s.L;
        if (t < -0.35 || t > 1.08) continue;
        _q.copy(P).sub(s.A).addScaledVector(s.u, -t * s.L);
        const r = _q.length();
        if (r < bd) {
          bd = r;
          best = { s, t };
        }
      }
      if (!best || bd > 0.1) continue;
      const { s, t } = best;
      _q.copy(P).sub(s.A).addScaledVector(s.u, -t * s.L);
      // référence d'angle : devant du corps (ou l'extérieur du bras pour l'épaule)
      if (pr.ref === 'out') _e1.set(Math.sign(s.A.x) || 1, 0, 0);
      else _e1.set(0, 0, 1);
      _e1.addScaledVector(s.u, -_e1.dot(s.u)).normalize();
      _e2.crossVectors(s.u, _e1);
      const th = Math.atan2(_q.dot(_e2), _q.dot(_e1));
      const tt = (s.off + t * s.L) / total;
      const a = (th - pr.th[0]) / (pr.th[1] - pr.th[0]);
      const b = (tt - pr.t[0]) / (pr.t[1] - pr.t[0]);
      out[i * 2] = pr.swap ? b : a;
      out[i * 2 + 1] = pr.swap ? a : b;
    }
  } else {
    const pl = pr.plane;
    const base = J[pl.c[0]];
    if (!base) return out;
    const nn = new THREE.Vector3(...pl.n);
    const ex = new THREE.Vector3(...pl.ex);
    const ey = new THREE.Vector3().crossVectors(nn, ex).normalize();
    // ey = vers le haut si ex x n est orienté comme +Y, sinon on l'inverse
    if (ey.y < 0) ey.negate();
    // centre : articulation + décalage latéral (x) et vertical (y)
    const C = base.clone();
    C.x += pl.c[1];
    C.y += pl.c[2];
    for (let i = 0; i < n; i++) {
      if (!pr.doms.test(dom[i])) continue;
      const nx = nrm[i * 3];
      const ny = nrm[i * 3 + 1];
      const nz = nrm[i * 3 + 2];
      if (nx * nn.x + ny * nn.y + nz * nn.z < 0.25) continue;
      P.set(rest[i * 3] - C.x, rest[i * 3 + 1] - C.y, rest[i * 3 + 2] - C.z);
      out[i * 2] = P.dot(ex) / pl.w + 0.5;
      out[i * 2 + 1] = 0.5 - P.dot(ey) / pl.h;
    }
  }
  return out;
}

function sampleDecal(d, u, v, wrapU) {
  if (wrapU) u -= Math.floor(u);
  if (u < 0 || u > 1 || v < 0 || v > 1) return null;
  const x = u * (d.W - 1);
  const y = v * (d.H - 1);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(d.W - 1, x0 + 1);
  const y1 = Math.min(d.H - 1, y0 + 1);
  const fx = x - x0;
  const fy = y - y0;
  const D = d.data;
  const res = [0, 0, 0, 0];
  for (const [xx, yy, w] of [[x0, y0, (1 - fx) * (1 - fy)], [x1, y0, fx * (1 - fy)], [x0, y1, (1 - fx) * fy], [x1, y1, fx * fy]]) {
    const k = (yy * d.W + xx) * 4;
    const a = (D[k + 3] / 255) * w;
    res[0] += D[k] * a;
    res[1] += D[k + 1] * a;
    res[2] += D[k + 2] * a;
    res[3] += a;
  }
  if (res[3] < 1e-3) return null;
  return [res[0] / res[3], res[1] / res[3], res[2] / res[3], res[3]];
}

/** Données de projection de la peau (calculées une fois par modèle). */
function skinData(mesh) {
  const geo = mesh.geometry;
  if (geo.userData.tatBase) return geo.userData.tatBase;
  const rest = geo.userData.rest;
  const J = geo.userData.joints;
  if (!rest || !J || !geo.attributes.uv) return null;
  const n = rest.length / 3;
  // os dominant de chaque sommet
  const si = geo.attributes.skinIndex;
  const sw = geo.attributes.skinWeight;
  const names = mesh.skeleton.bones.map((b) => b.name.replace(/^mixamorig\d*[:_]?/i, ''));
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
    dom[i] = names[best] || '';
  }
  // normales de repos (espace du personnage)
  const nor = geo.attributes.normal;
  // matrice du modèle de référence (pas celle du combattant, qui a pu tourner ou bouger)
  const m = geo.userData.restNm || new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const nrm = new Float32Array(n * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.set(nor.getX(i), nor.getY(i), nor.getZ(i)).applyMatrix3(m).normalize();
    nrm[i * 3] = v.x;
    nrm[i * 3 + 1] = v.y;
    nrm[i * 3 + 2] = v.z;
  }
  geo.userData.tatBase = { rest, nrm, dom, J };
  return geo.userData.tatBase;
}

/**
 * Texture de tatouages (RGBA dans l'espace UV de la peau) pour une liste d'identifiants.
 * Rendu une fois par combinaison et par modèle (cache).
 */
export function tattooTexture(mesh, ids, res = 1024) {
  ids = (ids || []).filter((id) => PROJ[id]);
  if (!ids.length) return null;
  const base = skinData(mesh);
  if (!base) return null;
  const geo = mesh.geometry;
  const key = ids.slice().sort().join(',') + '@' + res;
  geo.userData.tatTex ||= new Map();
  if (geo.userData.tatTex.has(key)) return geo.userData.tatTex.get(key);
  const uv = geo.attributes.uv;
  const index = geo.index.array;
  const img = new Uint8ClampedArray(res * res * 4);
  for (const id of ids) {
    const pr = PROJ[id];
    const d = decal(id);
    const map = projectVertices(id, base.rest, base.nrm, base.dom, base.J);
    const wrapU = pr.cyl && pr.th[1] - pr.th[0] > 6 && !pr.swap;
    for (let t = 0; t < index.length; t += 3) {
      const i0 = index[t];
      const i1 = index[t + 1];
      const i2 = index[t + 2];
      const ua = [map[i0 * 2], map[i1 * 2], map[i2 * 2]];
      const va = [map[i0 * 2 + 1], map[i1 * 2 + 1], map[i2 * 2 + 1]];
      if (ua.some(Number.isNaN)) continue;
      // tour complet du bras : pas de saut 1 -> 0 dans un triangle
      if (wrapU && Math.max(...ua) - Math.min(...ua) > 0.5) for (let k = 0; k < 3; k++) if (ua[k] < 0.5) ua[k] += 1;
      if (!wrapU && (Math.max(...ua) < 0 || Math.min(...ua) > 1)) continue;
      if (Math.max(...va) < 0 || Math.min(...va) > 1) continue;
      // triangle dans l'espace UV (pixels)
      const px = [uv.getX(i0) * res, uv.getX(i1) * res, uv.getX(i2) * res];
      const py = [uv.getY(i0) * res, uv.getY(i1) * res, uv.getY(i2) * res];
      const x0 = Math.max(0, Math.floor(Math.min(...px)) - 1);
      const x1 = Math.min(res - 1, Math.ceil(Math.max(...px)) + 1);
      const y0 = Math.max(0, Math.floor(Math.min(...py)) - 1);
      const y1 = Math.min(res - 1, Math.ceil(Math.max(...py)) + 1);
      const den = (py[1] - py[2]) * (px[0] - px[2]) + (px[2] - px[1]) * (py[0] - py[2]);
      if (Math.abs(den) < 1e-9) continue;
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const cx = x + 0.5;
          const cy = y + 0.5;
          const l0 = ((py[1] - py[2]) * (cx - px[2]) + (px[2] - px[1]) * (cy - py[2])) / den;
          const l1 = ((py[2] - py[0]) * (cx - px[2]) + (px[0] - px[2]) * (cy - py[2])) / den;
          const l2 = 1 - l0 - l1;
          // léger débord (évite les fentes entre triangles)
          if (l0 < -0.04 || l1 < -0.04 || l2 < -0.04) continue;
          const s = sampleDecal(d, l0 * ua[0] + l1 * ua[1] + l2 * ua[2], l0 * va[0] + l1 * va[1] + l2 * va[2], wrapU);
          if (!s) continue;
          const k = (y * res + x) * 4;
          const a0 = img[k + 3] / 255;
          const a = s[3] + a0 * (1 - s[3]);
          for (let c = 0; c < 3; c++) img[k + c] = (s[c] * s[3] + img[k + c] * a0 * (1 - s[3])) / Math.max(a, 1e-4);
          img[k + 3] = a * 255;
        }
      }
    }
  }
  const c = canvas(res, res);
  c.getContext('2d').putImageData(new ImageData(img, res, res), 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false; // même convention que la texture de peau (glTF)
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  geo.userData.tatTex.set(key, tex);
  return tex;
}

// ------------------------------------------------------------------ gants
function gloveTexture(item) {
  if (!item.pattern) return null;
  const c = canvas(256, 256);
  const ctx = c.getContext('2d');
  if (item.pattern === 'camo') {
    ctx.fillStyle = '#4b5320';
    ctx.fillRect(0, 0, 256, 256);
    const r = rng(3);
    for (const col of ['#2f3419', '#6b6b3a', '#1d1f12', '#8a7f55']) {
      ctx.fillStyle = col;
      for (let i = 0; i < 26; i++) {
        ctx.beginPath();
        ctx.ellipse(r() * 256, r() * 256, 10 + r() * 22, 6 + r() * 14, r() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (item.pattern === 'tricolore') {
    const cols = ['#1f3fa0', '#f2f2f2', '#c8102e'];
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = cols[i];
      ctx.fillRect((i * 256) / 3, 0, 256 / 3 + 1, 256);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/**
 * Gants MMA (4 oz) dans le repère de la main : +X vers les doigts, -Y = paume.
 * Rembourrage sur le dos de la main et les phalanges, paume et doigts libres, scratch au poignet.
 */
export function makeGloveParts(item) {
  const tex = gloveTexture(item);
  const padMat = new THREE.MeshStandardMaterial({
    color: tex ? 0xffffff : item.base, map: tex, roughness: item.metal ? 0.35 : 0.5, metalness: item.metal || 0.02, side: THREE.DoubleSide,
  });
  const strapMat = new THREE.MeshStandardMaterial({ color: item.accent, roughness: 0.6, metalness: 0.02 });
  const trimMat = new THREE.MeshStandardMaterial({ color: item.trim, roughness: 0.45, metalness: item.metal ? 0.4 : 0.05 });
  const parts = [];
  // rembourrage : calotte posée sur le dos de la main, qui enveloppe les phalanges
  const pad = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.6), padMat);
  pad.scale.set(0.054, 0.04, 0.05);
  pad.rotation.z = -0.55;
  pad.position.set(0.062, 0.006, 0);
  parts.push(pad);
  // bourrelet frontal des phalanges (surface de frappe)
  const knuckle = new THREE.Mesh(new THREE.CapsuleGeometry(0.019, 0.05, 6, 14), padMat);
  knuckle.rotation.x = Math.PI / 2;
  knuckle.position.set(0.098, -0.008, 0);
  parts.push(knuckle);
  // paume : fine bande de cuir autour de la main
  const palm = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 22, 1, true), padMat);
  palm.scale.set(0.043, 0.05, 0.047);
  palm.rotation.z = Math.PI / 2;
  palm.position.set(0.035, -0.006, 0);
  parts.push(palm);
  // scratch du poignet
  const strap = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.04, 1, 22, 1, false), strapMat);
  strap.scale.set(0.044, 0.062, 0.042);
  strap.rotation.z = Math.PI / 2;
  strap.position.set(-0.012, 0, 0);
  parts.push(strap);
  // liserés
  for (const x of [-0.042, 0.018]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.08, 6, 24), trimMat);
    ring.scale.set(0.044, 0.042, 0.06);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(x, 0, 0);
    parts.push(ring);
  }
  // écusson MFC sur le dos du poignet
  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.026), trimMat);
  badge.position.set(-0.012, 0.044, 0);
  parts.push(badge);
  for (const p of parts) p.castShadow = true;
  return { parts, padMat, base: padMat.color.clone() };
}

// ------------------------------------------------------------------ gants moulés sur la main
// Le gant est une coque tirée de la peau de la main : les sommets de la main, des premières
// phalanges et du poignet sont repoussés le long de leur normale (rembourrage épais sur le dos
// de la main et les phalanges, cuir fin dans la paume), avec les mêmes poids de squelette :
// quand le poing se ferme, le rembourrage suit les doigts et couvre l'avant du poing.
const sstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function gloveGeometry(mesh, side) {
  const geo = mesh.geometry;
  const key = 'glove' + side;
  if (geo.userData[key] !== undefined) return geo.userData[key];
  geo.userData[key] = null;
  const base = skinData(mesh);
  if (!base || !geo.index) return null;
  const { rest, nrm, dom, J } = base;
  const Wr = J[side + 'Hand'];
  const El = J[side + 'ForeArm'];
  const M1 = J[side + 'HandMiddle1'];
  const I1 = J[side + 'HandIndex1'];
  const P1 = J[side + 'HandPinky1'];
  if (!Wr || !El || !M1 || !I1 || !P1) return null;
  const M2 = J[side + 'HandMiddle2'];
  // repère de la main : ax vers les doigts, back = dos de la main, lat = sur le côté
  const ax = M1.clone().sub(Wr).normalize();
  const t = I1.clone().sub(P1).normalize();
  const back = side === 'Left' ? t.clone().cross(ax) : ax.clone().cross(t);
  back.addScaledVector(ax, -back.dot(ax)).normalize();
  const lat = ax.clone().cross(back);
  const arm = Wr.clone().sub(El).normalize();
  const fax = M2 ? M2.clone().sub(M1).normalize() : ax;
  const handLen = M1.distanceTo(Wr);
  const sc = geo.userData.restScale || 1;
  const fingerRx = new RegExp(`^${side}Hand(Index1|Middle1|Ring1|Pinky1)$`);
  const n = rest.length / 3;
  const keep = new Uint8Array(n);
  const thick = new Float32Array(n);
  const slide = new Float32Array(n);
  const STRAP_END = -0.064;
  // axe du bras dans l'espace du fichier (pour faire glisser les sommets le long du bras)
  const armB = arm.clone().applyMatrix3(geo.userData.restNm ? geo.userData.restNm.clone().transpose() : new THREE.Matrix3()).normalize();
  const U = new Float32Array(n);
  const V = new Float32Array(n);
  const P = new THREE.Vector3();
  const N = new THREE.Vector3();
  const d = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const b = dom[i];
    if (!b.startsWith(side)) continue;
    P.set(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]);
    d.subVectors(P, Wr);
    const along = d.dot(arm);
    const isFinger = fingerRx.test(b);
    const isThumb = b === side + 'HandThumb1';
    const isHand = b === side + 'Hand';
    // avant-bras : os « ForeArmBreak » près du poignet (fractures, voir injury.js)
    const isArm = (b === side + 'ForeArm' || b === side + 'ForeArmBreak') && along > -0.1;
    if (!isFinger && !isThumb && !isHand && !isArm) continue;
    keep[i] = 1;
    N.set(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]);
    const dorsal = sstep(-0.35, 0.6, N.dot(back));
    // position le long du gant (m) : négatif sur l'avant-bras, 0 au poignet, ~handLen aux phalanges
    let sAl;
    if (isArm) {
      // bord du scratch bien droit : les sommets au-delà sont ramenés sur le plan de coupe
      if (along < STRAP_END) slide[i] = STRAP_END - along;
      sAl = Math.max(along, STRAP_END);
    }
    else if (isFinger) sAl = handLen + d.clone().sub(M1.clone().sub(Wr)).dot(fax);
    else sAl = d.dot(ax);
    let th;
    if (isArm || sAl < 0.012) th = 0.0055; // scratch du poignet
    else if (isThumb) th = 0.0025 + 0.003 * dorsal;
    else if (isFinger) th = 0.0035 + 0.0145 * dorsal;
    else {
      // dos de la main : plus épais vers les phalanges
      const k = sstep(0.02, handLen * 0.92, sAl);
      th = 0.0028 + (0.007 + 0.008 * k) * dorsal;
    }
    thick[i] = th;
    U[i] = (sAl + 0.08) / 0.26;
    const ang = Math.atan2(d.dot(lat), d.dot(back)) / (Math.PI * 2);
    V[i] = 0.5 - ang;
  }
  // triangles gardés + bords (pour fermer l'épaisseur du rembourrage)
  const idx = geo.index.array;
  const tris = [];
  const edges = new Map();
  for (let k = 0; k < idx.length; k += 3) {
    const a = idx[k];
    const b = idx[k + 1];
    const c = idx[k + 2];
    if (!keep[a] || !keep[b] || !keep[c]) continue;
    tris.push(a, b, c);
    for (const [x, y] of [[a, b], [b, c], [c, a]]) {
      const kk = x < y ? x * n + y : y * n + x;
      const e = edges.get(kk);
      if (e) e.c++;
      else edges.set(kk, { x, y, c: 1 });
    }
  }
  if (tris.length < 30) return null;
  const rim = [];
  for (const e of edges.values()) if (e.c === 1) rim.push(e.x, e.y);
  const nv = tris.length + (rim.length / 2) * 6;
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const si = geo.attributes.skinIndex;
  const sw = geo.attributes.skinWeight;
  const outP = new Float32Array(nv * 3);
  const outN = new Float32Array(nv * 3);
  const outUV = new Float32Array(nv * 2);
  const outSI = new Uint16Array(nv * 4);
  const outSW = new Float32Array(nv * 4);
  const morph = geo.morphAttributes.position?.[0];
  const outM = morph ? new Float32Array(nv * 3) : null;
  let w = 0;
  const put = (i, off) => {
    const nx = nor.getX(i);
    const ny = nor.getY(i);
    const nz = nor.getZ(i);
    const o = off / sc;
    const sl = slide[i] / sc;
    outP[w * 3] = pos.getX(i) + nx * o + armB.x * sl;
    outP[w * 3 + 1] = pos.getY(i) + ny * o + armB.y * sl;
    outP[w * 3 + 2] = pos.getZ(i) + nz * o + armB.z * sl;
    outN[w * 3] = nx;
    outN[w * 3 + 1] = ny;
    outN[w * 3 + 2] = nz;
    outUV[w * 2] = U[i];
    outUV[w * 2 + 1] = V[i];
    for (let c = 0; c < 4; c++) {
      outSI[w * 4 + c] = si.getComponent(i, c);
      outSW[w * 4 + c] = sw.getComponent(i, c);
    }
    if (outM) {
      outM[w * 3] = morph.getX(i);
      outM[w * 3 + 1] = morph.getY(i);
      outM[w * 3 + 2] = morph.getZ(i);
    }
    w++;
  };
  for (let k = 0; k < tris.length; k++) put(tris[k], thick[tris[k]]);
  for (let k = 0; k < rim.length; k += 2) {
    const a = rim[k];
    const b = rim[k + 1];
    put(a, thick[a]);
    put(b, thick[b]);
    put(b, 0.0007);
    put(a, thick[a]);
    put(b, 0.0007);
    put(a, 0.0007);
  }
  // pas de saut de texture dans la paume (couture du motif)
  for (let k = 0; k < nv; k += 3) {
    const vs = [outUV[k * 2 + 1], outUV[k * 2 + 3], outUV[k * 2 + 5]];
    if (Math.max(...vs) - Math.min(...vs) > 0.5) for (let c = 0; c < 3; c++) if (vs[c] < 0.5) outUV[(k + c) * 2 + 1] += 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(outP, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(outN, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(outUV, 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(outSI, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(outSW, 4));
  if (outM) {
    const m = new THREE.BufferAttribute(outM, 3);
    m.name = 'muscle';
    g.morphAttributes.position = [m];
    g.morphTargetsRelative = geo.morphTargetsRelative;
  }
  geo.userData[key] = g;
  return g;
}

const gloveTexCache = new Map();
/** Texture du gant : u le long de la main (scratch du poignet à gauche), v autour (dos de la main au milieu). */
const css = (c) => (typeof c === 'number' ? `#${c.toString(16).padStart(6, '0')}` : c);
function gloveSkinTexture(item) {
  const key = item.id || `${css(item.base)}|${css(item.accent)}|${css(item.trim)}`;
  if (gloveTexCache.has(key)) return gloveTexCache.get(key);
  const W = 512;
  const H = 256;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  const uOf = (s) => ((s + 0.08) / 0.26) * W;
  // rembourrage
  const pat = gloveTexture(item);
  ctx.fillStyle = pat ? ctx.createPattern(pat.image, 'repeat') : css(item.base);
  ctx.fillRect(0, 0, W, H);
  // paume : cuir plus fin, un peu plus sombre
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(0,0,0,0.28)');
  g.addColorStop(0.2, 'rgba(0,0,0,0)');
  g.addColorStop(0.8, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = g;
  ctx.fillRect(uOf(0.012), 0, W, H);
  // coutures du rembourrage (phalanges, dos de la main)
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 2;
  for (const s of [0.105, 0.125]) {
    ctx.beginPath();
    ctx.moveTo(uOf(s), H * 0.22);
    ctx.lineTo(uOf(s), H * 0.78);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(uOf(0.13), H * 0.3, uOf(0.17) - uOf(0.13), H * 0.4);
  // scratch du poignet + liserés
  ctx.fillStyle = css(item.accent);
  ctx.fillRect(0, 0, uOf(0.006), H);
  ctx.fillStyle = css(item.trim);
  ctx.fillRect(0, 0, uOf(-0.058), H);
  ctx.fillRect(uOf(-0.002), 0, uOf(0.009) - uOf(-0.002), H);
  // écusson MFC sur le dos du poignet (écrit autour du poignet)
  const bx = uOf(-0.05);
  const bw = uOf(-0.012) - bx;
  ctx.fillRect(bx, H * 0.385, bw, H * 0.23);
  ctx.fillStyle = css(item.accent);
  ctx.font = `900 ${Math.round(H * 0.075)}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.translate(bx + bw / 2, H * 0.5);
  ctx.rotate(Math.PI / 2);
  ctx.fillText('MFC', 0, 1);
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  gloveTexCache.set(key, tex);
  return tex;
}

/**
 * Gants moulés (maillage animé avec la main) pour un combattant.
 * Renvoie null si le modèle ne s'y prête pas (on garde alors les gants simples).
 */
export function makeSkinnedGloves(skinMesh, item) {
  if (!skinMesh?.skeleton) return null;
  const mat = new THREE.MeshStandardMaterial({
    map: gloveSkinTexture(item), roughness: item.metal ? 0.36 : 0.52, metalness: item.metal || 0.03, side: THREE.DoubleSide,
  });
  // cuir clair (blanc, jaune, néon) : albédo plafonné, sinon le gant « brille » comme une lampe avec le bloom
  const bc = new THREE.Color(css(item.base ?? '#161616'));
  const lum = 0.2126 * bc.r + 0.7152 * bc.g + 0.0722 * bc.b;
  mat.color.setScalar(lum > 0.6 ? 0.5 : lum > 0.4 ? 0.66 : 0.9);
  if (lum > 0.4 && !item.metal) mat.roughness = 0.62;
  const meshes = [];
  for (const side of ['Left', 'Right']) {
    const g = gloveGeometry(skinMesh, side);
    if (!g) return null;
    const m = new THREE.SkinnedMesh(g, mat);
    m.name = `gant${side}`;
    m.position.copy(skinMesh.position);
    m.quaternion.copy(skinMesh.quaternion);
    m.scale.copy(skinMesh.scale);
    m.bindMode = skinMesh.bindMode;
    m.bind(skinMesh.skeleton, skinMesh.bindMatrix);
    if (g.morphAttributes.position) m.updateMorphTargets();
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    meshes.push(m);
  }
  return { meshes, mat, base: mat.color.clone() };
}

// ------------------------------------------------------------------ short
function shortsCanvas(item) {
  const W = 1024;
  const H = 512;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  // x : tour des hanches (0 = dos, 0,5 = devant, 0,25 = côté droit) ; y : 0 = ceinture, H = ourlet
  const waist = H * 0.14;
  const trimBands = (base, trim) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = trim;
    ctx.fillRect(0, 0, W, waist);
    for (const x of [0.25, 0.75]) ctx.fillRect(x * W - W * 0.012, waist, W * 0.024, H);
    ctx.fillRect(0, H - H * 0.04, W, H * 0.04);
  };
  const logo = (col) => {
    ctx.fillStyle = col;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `italic 900 ${Math.round(H * 0.12)}px Georgia, serif`;
    ctx.fillText('MFC', W * 0.6, H * 0.5);
  };
  const r = rng(9);
  switch (item.pattern) {
    case 'camo':
      ctx.fillStyle = '#4b5320';
      ctx.fillRect(0, 0, W, H);
      for (const col of ['#2f3419', '#6b6b3a', '#1d1f12', '#8a7f55']) {
        ctx.fillStyle = col;
        for (let i = 0; i < 70; i++) {
          ctx.beginPath();
          ctx.ellipse(r() * W, r() * H, 18 + r() * 40, 10 + r() * 24, r() * 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.fillStyle = '#1d1f12';
      ctx.fillRect(0, 0, W, waist);
      logo('#c9b98a');
      break;
    case 'drapeau': {
      const bands = [[0, 0.08, '#f2f2f2'], [0.08, 0.25, '#c8102e'], [0.25, 0.42, '#1f3fa0'], [0.42, 0.58, '#f2f2f2'], [0.58, 0.75, '#c8102e'], [0.75, 0.92, '#1f3fa0'], [0.92, 1, '#f2f2f2']];
      for (const [a, b, col] of bands) {
        ctx.fillStyle = col;
        ctx.fillRect(a * W, 0, (b - a) * W + 1, H);
      }
      ctx.fillStyle = '#111';
      ctx.fillRect(0, 0, W, waist);
      break;
    }
    case 'flammes': {
      ctx.fillStyle = '#0e0e0e';
      ctx.fillRect(0, 0, W, H);
      for (const [col, sc] of [['#b3200e', 1], ['#f06d0c', 0.75], ['#ffc21a', 0.45]]) {
        ctx.fillStyle = col;
        for (let i = 0; i < 26; i++) {
          const x = (i / 26) * W + r() * 20;
          const h = H * (0.35 + r() * 0.35) * sc;
          const w = (W / 26) * 1.4;
          ctx.beginPath();
          ctx.moveTo(x - w / 2, H);
          ctx.bezierCurveTo(x - w * 0.6, H - h * 0.5, x + w * 0.4, H - h * 0.6, x + w * 0.1, H - h);
          ctx.bezierCurveTo(x + w * 0.2, H - h * 0.55, x + w * 0.7, H - h * 0.4, x + w / 2, H);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.fillStyle = '#0e0e0e';
      ctx.fillRect(0, 0, W, waist);
      ctx.fillStyle = '#f06d0c';
      ctx.fillRect(0, waist - 6, W, 6);
      break;
    }
    case 'leopard': {
      ctx.fillStyle = '#c9a063';
      ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 150; i++) {
        const x = r() * W;
        const y = r() * H;
        const s = 9 + r() * 12;
        ctx.fillStyle = '#8a5a26';
        ctx.beginPath();
        ctx.ellipse(x, y, s, s * 0.8, r() * 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1a120a';
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2 + r();
          ctx.beginPath();
          ctx.ellipse(x + Math.cos(a) * s * 1.05, y + Math.sin(a) * s * 0.85, s * 0.42, s * 0.24, a + Math.PI / 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.fillStyle = '#1a120a';
      ctx.fillRect(0, 0, W, waist);
      break;
    }
    case 'imperial': {
      ctx.fillStyle = '#0b0b0b';
      ctx.fillRect(0, 0, W, H);
      const gold = ctx.createLinearGradient(0, 0, 0, H);
      gold.addColorStop(0, '#f6d77a');
      gold.addColorStop(0.5, '#c8961c');
      gold.addColorStop(1, '#8f6a12');
      ctx.fillStyle = gold;
      ctx.fillRect(0, 0, W, waist);
      ctx.fillRect(0, H - H * 0.06, W, H * 0.06);
      // bandes latérales à la grecque
      for (const x of [0.25, 0.75]) {
        const x0 = x * W - W * 0.035;
        ctx.fillRect(x0, waist, W * 0.07, H);
        ctx.fillStyle = '#0b0b0b';
        for (let y = waist + 10; y < H - 30; y += 34) {
          ctx.fillRect(x0 + 8, y, W * 0.07 - 16, 6);
          ctx.fillRect(x0 + 8, y, 6, 22);
          ctx.fillRect(x0 + W * 0.07 - 14, y + 12, 6, 16);
        }
        ctx.fillStyle = gold;
      }
      // couronne sur la cuisse avant gauche
      ctx.save();
      ctx.translate(W * 0.62, H * 0.48);
      ctx.beginPath();
      ctx.moveTo(-44, 26);
      ctx.lineTo(-48, -18);
      ctx.lineTo(-22, 6);
      ctx.lineTo(0, -32);
      ctx.lineTo(22, 6);
      ctx.lineTo(48, -18);
      ctx.lineTo(44, 26);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      break;
    }
    default:
      trimBands(item.base || '#141414', item.trim || '#d4a017');
      logo(item.trim || '#d4a017');
  }
  return c;
}

/** Géométrie du short avec coordonnées de motif (calculée une fois par modèle). */
function shortsGeometry(mesh) {
  const src = mesh.geometry;
  if (src.userData.patternGeo) return src.userData.patternGeo;
  const rest = src.userData.rest;
  if (!rest) return null;
  const geo = src.index ? src.toNonIndexed() : src.clone();
  // positions de repos dans le même ordre que la géométrie non indexée
  const idx = src.index ? src.index.array : null;
  const n = geo.attributes.position.count;
  let ymin = Infinity;
  let ymax = -Infinity;
  for (let i = 1; i < rest.length; i += 3) {
    ymin = Math.min(ymin, rest[i]);
    ymax = Math.max(ymax, rest[i]);
  }
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const s = idx ? idx[i] : i;
    const x = rest[s * 3];
    const y = rest[s * 3 + 1];
    const z = rest[s * 3 + 2];
    uv[i * 2] = Math.atan2(x, z) / (Math.PI * 2) + 0.5;
    uv[i * 2 + 1] = 1 - (y - ymin) / Math.max(1e-4, ymax - ymin);
  }
  // pas de saut du motif au milieu du dos
  for (let t = 0; t < n; t += 3) {
    const us = [uv[t * 2], uv[t * 2 + 2], uv[t * 2 + 4]];
    if (Math.max(...us) - Math.min(...us) > 0.5) for (let k = 0; k < 3; k++) if (us[k] < 0.5) uv[(t + k) * 2] += 1;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (geo.attributes.color) geo.deleteAttribute('color');
  // la géométrie à motif remplace l'originale sur le combattant : elle se retrouve elle-même
  src.userData.patternGeo = geo;
  geo.userData.patternGeo = geo;
  return geo;
}

const shortsTexCache = new Map();
export function shortsTexture(item) {
  if (!shortsTexCache.has(item.id)) {
    const t = new THREE.CanvasTexture(shortsCanvas(item));
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 4;
    shortsTexCache.set(item.id, t);
  }
  return shortsTexCache.get(item.id);
}

/** Habille le short d'un combattant avec un modèle de la boutique. */
export function applyShorts(fighter, id) {
  const item = SHORTS_BY_ID[id];
  if (!item) return;
  fighter.model.traverse((o) => {
    if (!o.isSkinnedMesh || o.material?.name !== 'shorts') return;
    const geo = shortsGeometry(o);
    if (!geo) return;
    o.geometry = geo;
    const m = o.material;
    m.vertexColors = false;
    m.map = shortsTexture(item);
    m.color.set(0xffffff);
    m.roughness = item.pattern === 'imperial' ? 0.55 : 0.78;
    m.userData.uniforms && (m.userData.uniforms.recolor.value = 0);
    m.needsUpdate = true;
  });
}

/** Tatouages : texture ajoutée au matériau de la peau. */
export function applyTattoos(fighter, ids) {
  const mesh = fighter.skinMesh;
  if (!mesh) return;
  const mat = mesh.material;
  const tex = ids && ids.length ? tattooTexture(mesh, ids, fighter.game?.settings?.quality === 'low' ? 512 : 1024) : null;
  mat.userData.uniforms.tatMap.value = tex;
  const want = !!tex;
  const has = 'MFC_TATTOO' in (mat.defines || {});
  if (want !== has) {
    mat.defines = { ...(mat.defines || {}) };
    if (want) mat.defines.MFC_TATTOO = '';
    else delete mat.defines.MFC_TATTOO;
    mat.needsUpdate = true;
  }
}

/** Musculature visible (morph « muscle » des modèles du joueur). */
export function applyMuscle(fighter, k) {
  fighter.muscle = k;
  fighter.model.traverse((o) => {
    const d = o.morphTargetDictionary;
    if (d && 'muscle' in d) o.morphTargetInfluences[d.muscle] = k;
  });
}

/** Habille un combattant d'un coup (gants, short, tatouages). */
export function applyLook(fighter, look) {
  if (!look) return;
  if (look.gloves && GLOVE_BY_ID[look.gloves]) fighter.setGloves(GLOVE_BY_ID[look.gloves]);
  if (look.shorts) applyShorts(fighter, look.shorts);
  applyTattoos(fighter, look.tattoos || []);
}

// ------------------------------------------------------------------ vignettes de la boutique
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const thumbCache = new Map();
/** Petite image (data URL) d'un article : gant, short ou tatouage. */
export function itemThumb(kind, id) {
  const key = `${kind}:${id}`;
  if (thumbCache.has(key)) return thumbCache.get(key);
  const S = 112;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  if (kind === 'gloves') {
    const it = GLOVE_BY_ID[id];
    const tex = gloveTexture(it);
    const fill = tex ? ctx.createPattern(tex.image, 'repeat') : it.base;
    // poing ganté vu de face : rembourrage, phalanges, scratch du poignet
    ctx.fillStyle = fill;
    roundRect(ctx, 22, 14, 68, 54, 22);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    roundRect(ctx, 30, 18, 52, 14, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2;
    for (const x of [39, 56, 73]) {
      ctx.beginPath();
      ctx.moveTo(x, 36);
      ctx.lineTo(x, 54);
      ctx.stroke();
    }
    ctx.fillStyle = it.accent;
    roundRect(ctx, 30, 64, 52, 36, 6);
    ctx.fill();
    ctx.fillStyle = it.trim;
    ctx.fillRect(30, 66, 52, 4);
    ctx.fillRect(30, 94, 52, 4);
    ctx.fillRect(48, 76, 16, 10);
  } else if (kind === 'shorts') {
    const it = SHORTS_BY_ID[id];
    const src = shortsCanvas(it);
    // silhouette d'un short de MMA, motif vu de face
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(16, 18);
    ctx.lineTo(96, 18);
    ctx.lineTo(104, 92);
    ctx.lineTo(62, 98);
    ctx.lineTo(56, 62);
    ctx.lineTo(50, 98);
    ctx.lineTo(8, 92);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(src, src.width * 0.25, 0, src.width * 0.5, src.height, 4, 18, 104, 82);
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else if (kind === 'tattoos') {
    const pr = PROJ[id];
    if (pr) {
      const [W, H] = pr.size;
      const d = canvas(W, H);
      DRAW[id](d.getContext('2d'), W, H);
      ctx.fillStyle = '#c99a78';
      roundRect(ctx, 2, 2, S - 4, S - 4, 14);
      ctx.fill();
      const k = Math.min((S - 16) / W, (S - 16) / H);
      ctx.drawImage(d, (S - W * k) / 2, (S - H * k) / 2, W * k, H * k);
    }
  }
  const url = c.toDataURL();
  thumbCache.set(key, url);
  return url;
}
