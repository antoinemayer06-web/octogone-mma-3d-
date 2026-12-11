"""
Fabrique les combattants du jeu à partir du corps humain MakeHuman (CC0).

    python3 tools/humans/build.py            # tous les combattants de fighters.json
    python3 tools/humans/build.py leo sven   # seulement ceux-là

Pour chaque combattant (recette dans tools/humans/fighters.json) :
  1. corps : maillage de base + cibles (musculature, poids, taille, visage...)
  2. squelette Mixamo (positions des articulations calculées sur le corps déformé)
     + 4 os « fracture » (avant-bras, tibias) pour montrer un membre cassé
  3. poids de peau MakeHuman (faits à la main par l'équipe MakeHuman)
  4. texture de peau peinte : teint, pilosité (cheveux ras, barbe, sourcils),
     lèvres, ongles, occlusion ambiante, relief des muscles ; short de combat
  5. yeux, short (maillage), export GLB
"""
import io, json, math, os, subprocess, sys, tempfile
import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import mh  # noqa: E402
from glb import GLB  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(HERE))
OUT_DIR = os.path.join(ROOT, 'public', 'models', 'fighters')
TEX = 2048


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ----------------------------------------------------------------------------- bruit
def value_noise3(p, freq, seed=0):
    """Bruit de valeur 3D lissé (p : (n,3) en mètres)."""
    rng = np.random.RandomState(seed)
    perm = rng.randint(0, 1 << 30, size=4096).astype(np.int64)
    q = p * freq
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * (3 - 2 * f)

    def h(ix, iy, iz):
        k = (ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791)
        return (perm[k & 4095] & 0xffff) / 65535.0

    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                out = out + w * h(i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz)
    return out


def fbm(p, freq, octaves=4, seed=0):
    s, a, tot = 0, 1, 0
    for o in range(octaves):
        s = s + a * value_noise3(p, freq * (2 ** o), seed + o * 17)
        tot += a
        a *= 0.5
    return s / tot


# ----------------------------------------------------------------------------- raster UV
def rasterize(uv, tri, attrs, res):
    """Rastérise des triangles dans l'espace UV. attrs : (nverts, k). Renvoie image (res,res,k) + masque."""
    k = attrs.shape[1]
    img = np.zeros((res, res, k), np.float32)
    cov = np.zeros((res, res), bool)
    P = np.stack([uv[:, 0] * res - 0.5, (1 - uv[:, 1]) * res - 0.5], 1)
    for t in tri:
        a, b, c = P[t[0]], P[t[1]], P[t[2]]
        x0 = int(max(0, math.floor(min(a[0], b[0], c[0]))))
        x1 = int(min(res - 1, math.ceil(max(a[0], b[0], c[0]))))
        y0 = int(max(0, math.floor(min(a[1], b[1], c[1]))))
        y1 = int(min(res - 1, math.ceil(max(a[1], b[1], c[1]))))
        if x1 < x0 or y1 < y0:
            continue
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-12:
            continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        l0 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / den
        l1 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / den
        l2 = 1 - l0 - l1
        m = (l0 >= -0.02) & (l1 >= -0.02) & (l2 >= -0.02)
        if not m.any():
            continue
        val = l0[m, None] * attrs[t[0]] + l1[m, None] * attrs[t[1]] + l2[m, None] * attrs[t[2]]
        img[ys[m], xs[m]] = val
        cov[ys[m], xs[m]] = True
    return img, cov


def dilate(img, cov, it=6):
    """Étend les pixels couverts dans les trous (évite les coutures noires)."""
    img = img.copy()
    cov = cov.copy()
    for _ in range(it):
        acc = np.zeros_like(img)
        cnt = np.zeros(cov.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            sh = np.roll(np.roll(img, dy, 0), dx, 1)
            sc = np.roll(np.roll(cov, dy, 0), dx, 1)
            acc += sh * sc[..., None]
            cnt += sc
        new = (~cov) & (cnt > 0)
        img[new] = acc[new] / cnt[new, None]
        cov |= new
    return img, cov


# ----------------------------------------------------------------------------- géométrie
def normals(P, T):
    N = np.zeros_like(P)
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    for k in range(3):
        np.add.at(N, T[:, k], fn)
    return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-12)


def laplacian_curv(P, T, N):
    """Courbure moyenne approchée (Laplacien uniforme projeté sur la normale) : >0 convexe."""
    n = len(P)
    acc = np.zeros_like(P)
    cnt = np.zeros(n)
    for a, b in ((0, 1), (1, 2), (2, 0)):
        np.add.at(acc, T[:, a], P[T[:, b]])
        np.add.at(cnt, T[:, a], 1)
        np.add.at(acc, T[:, b], P[T[:, a]])
        np.add.at(cnt, T[:, b], 1)
    avg = acc / np.maximum(cnt, 1)[:, None]
    return -np.sum((avg - P) * N, axis=1)


def smooth_vals(vals, T, n, it=2):
    for _ in range(it):
        acc = vals.copy()
        cnt = np.ones(n)
        for a, b in ((0, 1), (1, 2), (2, 0)):
            np.add.at(acc, T[:, a], vals[T[:, b]])
            np.add.at(cnt, T[:, a], 1)
        vals = acc / cnt
    return vals


def ambient_occlusion(P, N, T, maxd=0.3):
    with tempfile.TemporaryDirectory() as d:
        fi, fo = os.path.join(d, 'in.bin'), os.path.join(d, 'out.bin')
        with open(fi, 'wb') as f:
            f.write(np.array([len(P), len(T)], np.uint32).tobytes())
            f.write(P.astype(np.float32).tobytes())
            f.write(N.astype(np.float32).tobytes())
            f.write(T.astype(np.uint32).tobytes())
        subprocess.run(['node', os.path.join(HERE, 'ao.mjs'), fi, fo, str(maxd)], check=True, cwd=ROOT)
        return np.frombuffer(open(fo, 'rb').read(), np.float32).copy()


def uv_sphere(center, radius, seg=24, rings=16):
    """Globe oculaire : sphère dont le pôle +Z (regard) est au centre de la texture."""
    P, UV, T = [], [], []
    for r in range(rings + 1):
        th = math.pi * r / rings  # 0 = avant
        for s in range(seg + 1):
            ph = 2 * math.pi * s / seg
            d = np.array([math.sin(th) * math.cos(ph), math.sin(th) * math.sin(ph), math.cos(th)])
            P.append(center + d * radius)
            rr = th / math.pi * 0.5
            UV.append([0.5 + rr * math.cos(ph), 0.5 + rr * math.sin(ph)])
    for r in range(rings):
        for s in range(seg):
            a = r * (seg + 1) + s
            b = a + seg + 1
            T += [[a, b, a + 1], [a + 1, b, b + 1]]
    return np.array(P), np.array(UV), np.array(T)


# ----------------------------------------------------------------------------- textures
def hexrgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)


def srgb_to_lin(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def load_mask(name, res):
    im = Image.open(os.path.join(mh.DATA, 'masks', f'mpfb_{name}.jpg')).convert('L').resize((res, res), Image.BILINEAR)
    return np.asarray(im, np.float32) / 255


def eye_texture(color, res=256):
    y, x = np.mgrid[0:res, 0:res] / (res - 1) * 2 - 1
    r = np.hypot(x, y)
    # r = 0 centre du regard ; l'œil visible couvre r < ~0.35 (≈ 60°)
    sclera = np.array([0.84, 0.8, 0.76])
    iris_c = hexrgb(color)
    ang = np.arctan2(y, x)
    fib = 0.75 + 0.25 * np.sin(ang * 40 + r * 30) * np.cos(ang * 17)
    iris = iris_c[None, None, :] * (0.55 + 0.6 * (1 - r / 0.125))[..., None] * fib[..., None]
    img = np.ones((res, res, 3)) * sclera
    # petits vaisseaux sur le bord
    img *= (1 - 0.15 * smoothstep(0.25, 0.5, r))[..., None]
    m_iris = 1 - smoothstep(0.112, 0.125, r)
    img = img * (1 - m_iris[..., None]) + iris * m_iris[..., None]
    m_limbal = smoothstep(0.09, 0.12, r) * m_iris
    img *= (1 - 0.55 * m_limbal)[..., None]
    m_pupil = 1 - smoothstep(0.04, 0.048, r)
    img *= (1 - 0.95 * m_pupil)[..., None]
    return Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8))


# ----------------------------------------------------------------------------- construction
def build(fid, rc, base):
    V0, VT, faces = base
    print(f'== {fid}')
    w = mh.macro_targets(rc['macro'])
    w.update(mh.expand_sided(rc.get('targets', {})))
    V = mh.apply_targets(V0, w) * 0.1  # décimètres -> mètres
    rig, weights, cubes = mh.load_rig(faces)

    # ---- maillage du corps (sommets dupliqués aux coutures UV)
    body_faces = [(vs, ts) for g, vs, ts in faces if g == 'body']
    key = {}
    vid, tid, tris = [], [], []
    for vs, ts in body_faces:
        ids = []
        for v, t in zip(vs, ts):
            k = (v, t)
            if k not in key:
                key[k] = len(vid)
                vid.append(v)
                tid.append(t)
            ids.append(key[k])
        tris.append([ids[0], ids[1], ids[2]])
        tris.append([ids[0], ids[2], ids[3]])
    vid = np.array(vid)
    T = np.array(tris, np.int64)
    UV = VT[np.array(tid)]

    # normales lissées sur les sommets d'origine (sans couture)
    bodyv = np.unique(vid)
    remap = -np.ones(len(V), np.int64)
    remap[bodyv] = np.arange(len(bodyv))
    Po = V[bodyv]
    To = remap[vid[T]]
    No = normals(Po, To)

    ground = Po[:, 1].min()
    V[:, 1] -= ground
    Po = V[bodyv]

    # ---- squelette
    J = {}
    for name, b in rig.items():
        J[name] = mh.joint_pos(b['head'], V, cubes)
    J['mixamorig:HeadTop_End'] = mh.joint_pos(rig['mixamorig:Head']['tail'], V, cubes)
    parent = {n: b['parent'] for n, b in rig.items()}
    parent['mixamorig:HeadTop_End'] = 'mixamorig:Head'
    # os de fracture (au milieu de l'avant-bras / du tibia), insérés avant la main / le pied
    breaks = {}
    for side in ('Left', 'Right'):
        for up, down, nm in (('ForeArm', 'Hand', 'ForeArmBreak'), ('Leg', 'Foot', 'LegBreak')):
            a, b, n = f'mixamorig:{side}{up}', f'mixamorig:{side}{down}', f'mixamorig:{side}{nm}'
            J[n] = (J[a] + J[b]) / 2
            parent[n] = a
            parent[b] = n
            breaks[n] = (a, J[a], J[b])
    # ordre parent -> enfant
    order = []
    def visit(n):
        if n in order:
            return
        if parent.get(n):
            visit(parent[n])
        order.append(n)
    for n in J:
        visit(n)
    bidx = {n: i for i, n in enumerate(order)}

    # ---- poids de peau (indices du maillage d'origine)
    nb = len(V)
    W = np.zeros((nb, len(order)), np.float32)
    for bone, lst in weights.items():
        bi = bidx[bone]
        for v, wt in lst:
            W[v, bi] += wt
    # fracture : la moitié basse de l'avant-bras / du tibia suit l'os de fracture
    for n, (a, ja, jb) in breaks.items():
        ai, ni = bidx[a], bidx[n]
        axis = jb - ja
        t = ((V - ja) @ axis) / (axis @ axis)
        f = smoothstep(0.38, 0.62, t)
        moved = W[:, ai] * f
        W[:, ai] -= moved
        W[:, ni] += moved

    # ---- yeux
    eyes = {}
    for side, g in (('l', 'helper-l-eye'), ('r', 'helper-r-eye')):
        ev = mh.group_vertices(faces, g)
        c = V[ev].mean(axis=0)
        rad = (V[ev].max(0) - V[ev].min(0)).max() / 2
        eyes[side] = (c, rad)

    # ---- landmarks
    eyeC = (eyes['l'][0] + eyes['r'][0]) / 2
    headJ = J['mixamorig:Head']
    neckJ = J['mixamorig:Neck']
    hipsJ = J['mixamorig:Hips']

    # ---- attributs par sommet (mesh d'origine)
    print('   occlusion ambiante…')
    ao = ambient_occlusion(Po, No, To)
    ao = smooth_vals(ao, To, len(Po), 1)
    curv = laplacian_curv(Po, To, No)
    curv = smooth_vals(curv, To, len(Po), 2)
    curv = curv / (np.percentile(np.abs(curv), 95) + 1e-9)

    # short : bassin + haut des cuisses (selon les poids)
    sh = rc.get('shorts', {})
    wHip = W[bodyv][:, [bidx['mixamorig:Hips'], bidx['mixamorig:LeftUpLeg'], bidx['mixamorig:RightUpLeg'], bidx['mixamorig:Spine']]].sum(1)
    kneeY = (J['mixamorig:LeftLeg'][1] + J['mixamorig:LeftUpLeg'][1]) / 2
    legLen = J['mixamorig:LeftUpLeg'][1] - J['mixamorig:LeftLeg'][1]
    cutY = J['mixamorig:LeftUpLeg'][1] - legLen * sh.get('length', 0.5)
    waistY = hipsJ[1] + sh.get('rise', 0.06)
    # bras exclus (pose en A : les mains descendent près des cuisses)
    armW = W[bodyv][:, [bidx[n] for n in order if any(k in n for k in ('Arm', 'Hand', 'Shoulder'))]].sum(1)
    inShorts = (Po[:, 1] > cutY) & (Po[:, 1] < waistY) & (armW < 0.05)
    nearShorts = (Po[:, 1] > cutY - 0.05) & (Po[:, 1] < waistY + 0.05) & (armW < 0.05)
    shortsMask = inShorts.astype(np.float32)

    attrs = np.concatenate([Po, No, ao[:, None], curv[:, None], shortsMask[:, None],
                            ((Po[:, 1] - cutY) / (waistY - cutY))[:, None]], 1)
    # vers les sommets UV
    A = attrs[remap[vid]]
    print('   peinture de la peau…')
    img, cov = rasterize(UV, T, A.astype(np.float32), TEX)
    img, cov = dilate(img, cov, 10)
    p = img[..., 0:3].reshape(-1, 3)
    n = img[..., 3:6].reshape(-1, 3)
    aoT = img[..., 6].reshape(-1)
    cvT = img[..., 7].reshape(-1)
    shT = img[..., 8].reshape(-1)
    shY = img[..., 9].reshape(-1)

    sk = rc['skin']
    base_col = srgb_to_lin(hexrgb(sk['tone']))
    col = np.tile(base_col, (len(p), 1))
    # variations de teint (basses fréquences) + grain
    n1 = fbm(p, 6, 4, seed=1) - 0.5
    n2 = value_noise3(p, 220, seed=5) - 0.5
    col *= (1 + n1[:, None] * 0.22)
    col *= (1 + n2[:, None] * 0.06)
    # zones plus rouges / plus sombres : visage (joues, nez, oreilles), coudes, genoux, mains, pieds
    red = np.array([1.12, 0.9, 0.86])
    rel = p - eyeC
    face_front = smoothstep(0.0, 0.06, rel[:, 2]) * smoothstep(0.12, 0.05, np.abs(rel[:, 1] + 0.02)) * smoothstep(0.1, 0.03, np.abs(rel[:, 0]))
    cheeks = np.exp(-((np.abs(rel[:, 0]) - 0.04) ** 2 + (rel[:, 1] + 0.03) ** 2) / 0.0006) * smoothstep(0.0, 0.05, rel[:, 2])
    nose = np.exp(-((rel[:, 0]) ** 2 + (rel[:, 1] + 0.03) ** 2 + (rel[:, 2] - 0.1) ** 2) / 0.0004)
    def near(jn, r):
        return np.exp(-np.sum((p - J[jn]) ** 2, 1) / (r * r))
    joints_red = sum(near(f'mixamorig:{s}{j}', r) for s in ('Left', 'Right') for j, r in (('ForeArm', 0.05), ('Leg', 0.06), ('Hand', 0.06), ('Foot', 0.07)))
    rk = np.clip(cheeks * 0.6 + nose * 0.5 + joints_red * 0.35 + face_front * 0.15, 0, 1) * sk.get('redness', 1.0)
    col *= (1 + (red - 1)[None, :] * rk[:, None])
    # masques MakeHuman (dans l'espace UV)
    def M(name):
        return load_mask(name, TEX).reshape(-1)
    lips = M('lips')
    col = col * (1 - lips[:, None] * 0.55) + lips[:, None] * srgb_to_lin(hexrgb(sk.get('lips', '#9a5a50')))[None, :] * 0.55 * (1 + n1[:, None] * 0.2)
    ears = M('ears')
    col *= (1 + (red - 1)[None, :] * ears[:, None] * 0.6)
    areo = M('aureolae')
    col = col * (1 - areo[:, None] * 0.6) + areo[:, None] * 0.6 * base_col[None, :] * np.array([0.6, 0.42, 0.38])
    lids = M('eyelids')
    col *= (1 - lids[:, None] * 0.18)
    nails = np.maximum(M('fingernails'), M('toenails'))
    col = col * (1 - nails[:, None] * 0.6) + nails[:, None] * 0.6 * np.array([0.62, 0.48, 0.44])

    # pilosité : cheveux ras, barbe, sourcils
    hair = rc.get('hair', {})
    hcol = srgb_to_lin(hexrgb(hair.get('color', '#1d1510')))
    th = np.arctan2(rel[:, 0], rel[:, 2])  # 0 = devant
    hl = hair.get('line', 0.065)  # hauteur du front au-dessus des yeux
    hline = hl * 0.21 + (hl + 0.07) * 0.5 * np.cos(th) + (-0.0025 - hl * 0.21) * np.cos(2 * th)
    skullC = eyeC + np.array([0, 0.03, -0.085])
    dsk = np.linalg.norm(p - skullC, axis=1)
    scalp = smoothstep(hline - 0.006, hline + 0.012, rel[:, 1]) * (1 - smoothstep(0.5, 0.9, ears))
    scalp *= smoothstep(-0.12, -0.08, rel[:, 1])
    dens = hair.get('density', 0.7)
    speck = value_noise3(p, 900, seed=9)
    hairA = np.clip(scalp * dens * (0.8 + 0.25 * value_noise3(p, 2600, seed=22) + 0.15 * speck), 0, 1)
    if hair.get('style') == 'bald':
        hairA *= 0.12
    col = col * (1 - hairA[:, None]) + hcol[None, :] * hairA[:, None]

    beard = rc.get('beard', {})
    if beard.get('density', 0) > 0:
        bcol = srgb_to_lin(hexrgb(beard.get('color', hair.get('color', '#1d1510'))))
        top = -0.062 - 0.012 * np.clip(np.cos(th), 0, 1)
        jaw = smoothstep(top, top - 0.02, rel[:, 1]) * smoothstep(-0.16, -0.12, rel[:, 1])  # du dessous des pommettes au menton
        side = smoothstep(1.45, 1.1, np.abs(th))  # jusqu'aux oreilles
        neck_cut = smoothstep(-0.135, -0.11, rel[:, 1] + 0.04 * (1 - np.cos(th)))
        must = np.exp(-((rel[:, 0]) ** 2 / 0.0006 + (rel[:, 1] + 0.058) ** 2 / 0.00006)) * smoothstep(0.06, 0.09, rel[:, 2])
        area = np.clip(jaw * side * neck_cut + must * beard.get('mustache', 1.0), 0, 1) * (1 - lips * 1.5).clip(0, 1)
        area *= smoothstep(0.0, 0.04, rel[:, 2] + 0.06)
        # pattes : relient la barbe aux cheveux devant les oreilles
        burns = smoothstep(1.4, 1.55, np.abs(th)) * smoothstep(1.85, 1.72, np.abs(th)) * smoothstep(-0.07, -0.045, rel[:, 1]) * smoothstep(0.02, -0.005, rel[:, 1])
        area = np.maximum(area, burns * (1 - ears) * beard.get('burns', 0.0))
        fine = value_noise3(p, 700, seed=21)
        bA = np.clip(area * beard['density'] * (0.5 + 0.6 * fine), 0, 1) * 0.8
        bcol = bcol * 0.7 + np.array([0.02, 0.025, 0.03]) * 0.3
        col = col * (1 - bA[:, None]) + bcol[None, :] * bA[:, None]

    brow_c = srgb_to_lin(hexrgb(hair.get('brows', hair.get('color', '#1d1510'))))
    for s in (1, -1):
        ex = eyes['l' if s > 0 else 'r'][0]
        d = p - ex
        dx = d[:, 0] * s  # vers l'extérieur
        arch = 0.021 + 0.004 * np.cos((dx - 0.006) / 0.025 * 1.3) - 0.004 * smoothstep(0.012, 0.03, dx)
        thick = 0.0042 + 0.0016 * smoothstep(0.02, -0.01, dx)
        b = smoothstep(thick, thick * 0.5, np.abs(d[:, 1] - arch)) * smoothstep(-0.016, -0.008, dx) * smoothstep(0.034, 0.024, dx)
        b *= smoothstep(-0.02, 0.0, d[:, 2]) * (0.55 + 0.6 * value_noise3(p, 1500, seed=3))
        col = col * (1 - b[:, None] * 0.85) + brow_c[None, :] * b[:, None] * 0.85

    # relief musculaire + occlusion
    cdef = rc.get('definition', 0.6)
    col *= (1 + np.clip(cvT, -2, 2)[:, None] * 0.13 * cdef)
    col *= (0.35 + 0.65 * aoT ** 1.3)[:, None]

    # tatouages simples (bandes tribales sur le bras / dos) en option
    tat = rc.get('tattoo')
    if tat:
        jn = f"mixamorig:{tat['side']}Arm"
        a0, a1 = J[jn], J[f"mixamorig:{tat['side']}ForeArm"]
        ax = a1 - a0
        t = ((p - a0) @ ax) / (ax @ ax)
        q = p - a0 - t[:, None] * ax
        ang = np.arctan2(q[:, 1], q[:, 2])
        band = (t > 0.25) & (t < 0.85)
        pat = np.sin(ang * 3 + t * 14) + 0.6 * np.sin(ang * 7 - t * 25)
        ink = band * smoothstep(0.55, 0.85, pat) * (np.linalg.norm(q, axis=1) < 0.08)
        col = col * (1 - ink[:, None] * 0.8) + np.array([0.02, 0.025, 0.035]) * ink[:, None] * 0.8

    # rugosité : peau légèrement grasse, plus mate sur les cheveux
    rough = 0.55 - 0.08 * smoothstep(0.3, 1.0, face_front) + 0.1 * hairA - 0.05 * np.clip(cvT, 0, 1)

    # sous le short : peau assombrie (jamais visible, évite un liseré clair)
    col *= (1 - 0.6 * np.clip(shT, 0, 1))[:, None]

    col = lin_to_srgb(col)
    color_img = Image.fromarray((col.reshape(TEX, TEX, 3) * 255).astype(np.uint8))
    rough = np.clip(rough, 0, 1).reshape(TEX, TEX)
    # métal/rugosité glTF : G = rugosité, B = métal
    mr = np.zeros((TEX // 2, TEX // 2, 3), np.uint8)
    rsmall = np.asarray(Image.fromarray((rough * 255).astype(np.uint8)).resize((TEX // 2, TEX // 2), Image.BILINEAR))
    mr[..., 1] = rsmall
    mr[..., 0] = 255
    mr_img = Image.fromarray(mr)

    # ---- maillage du short : triangles du bassin (sur le maillage sans couture),
    # bords coupés net à hauteur constante, décalé vers l'extérieur
    To_in = inShorts[To].any(1) & nearShorts[To].all(1)
    ST = To[To_in]
    sv = np.unique(ST)
    srm = -np.ones(len(Po), np.int64)
    srm[sv] = np.arange(len(sv))
    SP = Po[sv].copy()
    SN = No[sv]
    SP[:, 1] = np.clip(SP[:, 1], cutY, waistY)
    hy = (SP[:, 1] - cutY) / (waistY - cutY)
    off = 0.009 + 0.024 * smoothstep(0.8, 0.0, hy) * sh.get('loose', 1.0)
    SP += SN * off[:, None]
    STT = srm[ST]
    SPv = bodyv[sv]  # sommet d'origine (pour les poids)
    # couleurs du short (par sommet) : fond, bandes latérales, ceinture, ourlet
    scol = hexrgb(sh.get('color', '#b3141c'))
    s2 = hexrgb(sh.get('trim', '#ffffff'))
    ang = np.arctan2(SP[:, 0] - hipsJ[0], SP[:, 2] - hipsJ[2])
    sideBand = smoothstep(0.13, 0.08, np.abs(np.abs(ang) - math.pi / 2)) * sh.get('stripe', 1.0) * smoothstep(0.1, 0.3, hy) * smoothstep(0.1, 0.13, np.hypot(SP[:, 0] - hipsJ[0], SP[:, 2] - hipsJ[2]))
    waistB = smoothstep(0.8, 0.86, hy)
    hemB = smoothstep(0.07, 0.03, hy) * sh.get('hem', 0.0)
    deco = np.clip(np.maximum(sideBand, np.maximum(waistB * sh.get('waist', 1.0), hemB)), 0, 1)
    wcol = hexrgb(sh['waistColor']) if 'waistColor' in sh else scol * 0.3
    SC = scol[None, :] * (1 - deco[:, None]) + np.where(waistB[:, None] > 0.5, wcol[None, :], s2[None, :]) * deco[:, None]
    SC *= (0.9 + 0.1 * value_noise3(SP, 60, seed=4))[:, None]
    SC = srgb_to_lin(SC)

    # ---- assemblage final : corps + short + yeux
    meshes = []
    BP = V[vid]
    BN = No[remap[vid]]
    meshes.append(('body', BP, BN, UV, T, vid))
    shorts_part = (SP, SN, STT, SPv, SC)
    eye_parts = []
    for side in ('l', 'r'):
        c, r = eyes[side]
        EP, EUV, ET = uv_sphere(c, r * 0.98)
        EN = (EP - c) / np.linalg.norm(EP - c, axis=1, keepdims=True)
        eye_parts.append((EP, EN, EUV, ET))

    # ---- export
    g = GLB()
    # os
    node_of = {}
    for name in order:
        pn = parent.get(name)
        t = J[name] - (J[pn] if pn else 0)
        node_of[name] = g.node({'name': name, 'translation': [float(x) for x in t]})
    for name in order:
        kids = [node_of[c] for c in order if parent.get(c) == name]
        if kids:
            g.j['nodes'][node_of[name]]['children'] = kids
    ibm = np.zeros((len(order), 16), np.float32)
    for i, name in enumerate(order):
        m = np.eye(4, dtype=np.float32)
        m[:3, 3] = -J[name]
        ibm[i] = m.T.reshape(-1)  # colonne d'abord
    ibm_acc = g.accessor(ibm, 'MAT4')
    g.j['skins'].append({'joints': [node_of[n] for n in order], 'inverseBindMatrices': ibm_acc, 'skeleton': node_of['mixamorig:Hips']})

    def jw(orig_ids):
        ww = W[orig_ids]
        top = np.argsort(-ww, axis=1)[:, :4]
        tw = np.take_along_axis(ww, top, 1)
        s = tw.sum(1, keepdims=True)
        tw = np.where(s > 0, tw / np.maximum(s, 1e-9), 0)
        top = np.where(s > 0, top, bidx['mixamorig:Hips'])
        tw[s[:, 0] == 0, 0] = 1
        return top.astype(np.uint8), tw.astype(np.float32)

    buf = io.BytesIO()
    color_img.save(buf, 'JPEG', quality=88)
    tex_c = g.image(buf.getvalue(), 'image/jpeg')
    buf = io.BytesIO()
    mr_img.save(buf, 'JPEG', quality=90)
    tex_mr = g.image(buf.getvalue(), 'image/jpeg')
    skin_mat = g.material({'name': 'skin', 'pbrMetallicRoughness': {'baseColorTexture': {'index': tex_c}, 'metallicRoughnessTexture': {'index': tex_mr}, 'metallicFactor': 0.0, 'roughnessFactor': 1.0}})
    buf = io.BytesIO()
    eye_texture(rc.get('eyes', '#5a3b22')).save(buf, 'JPEG', quality=90)
    tex_e = g.image(buf.getvalue(), 'image/jpeg')
    eye_mat = g.material({'name': 'eyes', 'pbrMetallicRoughness': {'baseColorTexture': {'index': tex_e}, 'metallicFactor': 0.0, 'roughnessFactor': 0.15}})

    prims = []
    for name, P_, N_, UV_, T_, orig in meshes:
        j_, w_ = jw(orig)
        prims.append({'attributes': {
            'POSITION': g.accessor(P_.astype(np.float32), 'VEC3', 34962, True),
            'NORMAL': g.accessor(N_.astype(np.float32), 'VEC3', 34962),
            'TEXCOORD_0': g.accessor(np.stack([UV_[:, 0], 1 - UV_[:, 1]], 1).astype(np.float32), 'VEC2', 34962),
            'JOINTS_0': g.accessor(j_, 'VEC4', 34962),
            'WEIGHTS_0': g.accessor(w_, 'VEC4', 34962)},
            'indices': g.accessor(T_.reshape(-1).astype(np.uint16 if T_.max() < 65535 else np.uint32), 'SCALAR', 34963),
            'material': skin_mat})
    shorts_mat = g.material({'name': 'shorts', 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'metallicFactor': 0.0, 'roughnessFactor': 0.8}, 'doubleSided': True})
    SP, SN, STT, SPv, SC = shorts_part
    j_, w_ = jw(SPv)
    prims.append({'attributes': {
        'POSITION': g.accessor(SP.astype(np.float32), 'VEC3', 34962, True),
        'NORMAL': g.accessor(SN.astype(np.float32), 'VEC3', 34962),
        'COLOR_0': g.accessor(np.concatenate([SC, np.ones((len(SC), 1))], 1).astype(np.float32), 'VEC4', 34962),
        'JOINTS_0': g.accessor(j_, 'VEC4', 34962),
        'WEIGHTS_0': g.accessor(w_, 'VEC4', 34962)},
        'indices': g.accessor(STT.reshape(-1).astype(np.uint16), 'SCALAR', 34963),
        'material': shorts_mat})
    head_i = bidx['mixamorig:Head']
    for EP, EN, EUV, ET in eye_parts:
        nv = len(EP)
        jj = np.zeros((nv, 4), np.uint8); jj[:, 0] = head_i
        ww = np.zeros((nv, 4), np.float32); ww[:, 0] = 1
        prims.append({'attributes': {
            'POSITION': g.accessor(EP.astype(np.float32), 'VEC3', 34962, True),
            'NORMAL': g.accessor(EN.astype(np.float32), 'VEC3', 34962),
            'TEXCOORD_0': g.accessor(EUV.astype(np.float32), 'VEC2', 34962),
            'JOINTS_0': g.accessor(jj, 'VEC4', 34962),
            'WEIGHTS_0': g.accessor(ww, 'VEC4', 34962)},
            'indices': g.accessor(ET.reshape(-1).astype(np.uint16), 'SCALAR', 34963),
            'material': eye_mat})
    g.j['meshes'].append({'name': fid, 'primitives': prims})
    height = float(J['mixamorig:HeadTop_End'][1])
    mesh_node = g.node({'name': fid, 'mesh': 0, 'skin': 0,
                        'extras': {'ironcage': {'gloves': False, 'recolor': False, 'height': round(height, 3)}}})
    armature = g.node({'name': 'Armature', 'children': [node_of['mixamorig:Hips']]})
    g.j['scenes'][0]['nodes'] = [armature, mesh_node]
    os.makedirs(OUT_DIR, exist_ok=True)
    out = os.path.join(OUT_DIR, f'{fid}.glb')
    g.write(out)
    print(f'   {out} ({os.path.getsize(out) / 1e6:.2f} Mo, taille {height:.2f} m)')
    if os.environ.get('SAVE_TEX'):
        color_img.save(os.path.join(os.environ['SAVE_TEX'], f'{fid}_color.jpg'), quality=90)


def main():
    recipes = json.load(open(os.path.join(HERE, 'fighters.json')))
    ids = sys.argv[1:] or list(recipes)
    base = mh.load_obj()
    for fid in ids:
        build(fid, recipes[fid], base)


if __name__ == '__main__':
    main()
