"""Lecture des données MakeHuman (CC0) : maillage de base, cibles (morphs), squelette Mixamo, poids."""
import gzip, io, json, os
import numpy as np

DATA = os.environ.get('MH_DATA', os.path.join(os.path.dirname(__file__), 'mh'))


def load_obj():
    """Maillage de base hm08 : sommets (unités MakeHuman = dm), UV, faces par groupe."""
    V, VT, faces = [], [], []
    group = None
    with open(os.path.join(DATA, 'base.obj')) as f:
        for line in f:
            if line.startswith('v '):
                V.append([float(x) for x in line.split()[1:4]])
            elif line.startswith('vt '):
                VT.append([float(x) for x in line.split()[1:3]])
            elif line.startswith('g '):
                group = line.split()[1]
            elif line.startswith('f '):
                vs, ts = [], []
                for tok in line.split()[1:]:
                    p = tok.split('/')
                    vs.append(int(p[0]) - 1)
                    ts.append(int(p[1]) - 1 if len(p) > 1 and p[1] else -1)
                faces.append((group, vs, ts))
    return np.array(V, dtype=np.float64), np.array(VT, dtype=np.float64), faces


_tcache = {}
# cibles MakeHuman (CC0) : seules celles utilisées sont gardées dans le dépôt ; une cible absente
# est téléchargée depuis le dépôt officiel mpfb2 puis conservée dans tools/humans/mh/targets
MPFB_URL = 'https://raw.githubusercontent.com/makehumancommunity/mpfb2/master/src/mpfb/data/targets/'


def _fetch(name, path):
    import urllib.request
    os.makedirs(os.path.dirname(path), exist_ok=True)
    url = MPFB_URL + name + '.target.gz'
    print(f'   (téléchargement de la cible {name})')
    with urllib.request.urlopen(url, timeout=60) as r:
        data = r.read()
    # contrôle : un fichier gzip de lignes « indice dx dy dz »
    with gzip.open(io.BytesIO(data), 'rt') as f:
        for line in f:
            line = line.strip()
            if line and line[0] != '#':
                p = line.split()
                int(p[0]); float(p[1]); float(p[2]); float(p[3])
                break
    with open(path, 'wb') as f:
        f.write(data)


def target(name):
    """Cible : décalages par sommet (mêmes unités que le maillage)."""
    if name not in _tcache:
        idx, d = [], []
        path = os.path.join(DATA, 'targets', name + '.target.gz')
        if not os.path.exists(path):
            _fetch(name, path)
        with gzip.open(path, 'rt') as f:
            for line in f:
                line = line.strip()
                if not line or line[0] == '#':
                    continue
                p = line.split()
                idx.append(int(p[0]))
                d.append([float(p[1]), float(p[2]), float(p[3])])
        _tcache[name] = (np.array(idx, dtype=np.int64), np.array(d, dtype=np.float64).reshape(-1, 3))
    return _tcache[name]


def _pair(v, lo, mid, hi):
    """Poids de 3 niveaux (min, moyen, max) pour v dans [0,1], moyen à 0.5."""
    if v < 0.5:
        return {lo: 1 - v * 2, mid: v * 2, hi: 0.0}
    return {lo: 0.0, mid: 1 - (v - 0.5) * 2, hi: (v - 0.5) * 2}


def macro_targets(m):
    """Combinaison des cibles « macro » comme MakeHuman (homme adulte uniquement ici)."""
    gender = {'female': 1 - m.get('gender', 1.0), 'male': m.get('gender', 1.0)}
    age = {'young': 1.0}  # 25 ans
    muscle = _pair(m.get('muscle', 0.5), 'minmuscle', 'averagemuscle', 'maxmuscle')
    weight = _pair(m.get('weight', 0.5), 'minweight', 'averageweight', 'maxweight')
    h = m.get('height', 0.5)
    height = {'minheight': max(0, (0.5 - h) * 2), 'maxheight': max(0, (h - 0.5) * 2)}
    p = m.get('proportions', 0.5)
    prop = {'idealproportions': max(0, (p - 0.5) * 2), 'uncommonproportions': max(0, (0.5 - p) * 2)}
    race = m.get('race', {'caucasian': 1.0})
    out = {}
    for g, gw in gender.items():
        if gw <= 0:
            continue
        for a, aw in age.items():
            for r, rw in race.items():
                if rw > 0:
                    out[f'macrodetails/{r}-{g}-{a}'] = gw * aw * rw
            for mu, mw in muscle.items():
                for we, ww in weight.items():
                    w = gw * aw * mw * ww
                    if w <= 0:
                        continue
                    out[f'macrodetails/universal-{g}-{a}-{mu}-{we}'] = w
                    for hh, hw in height.items():
                        if hw > 0:
                            out[f'macrodetails/height/{g}-{a}-{mu}-{we}-{hh}'] = w * hw
                    for pp, pw in prop.items():
                        if pw > 0:
                            out[f'macrodetails/proportions/{g}-{a}-{mu}-{we}-{pp}'] = w * pw
    return out


def apply_targets(V, weights):
    V = V.copy()
    for name, w in weights.items():
        if abs(w) < 1e-6:
            continue
        idx, d = target(name)
        V[idx] += d * w
    return V


def expand_sided(targets):
    """'arms/{s}-upperarm-muscle-incr': 0.4 -> versions l- et r-."""
    out = {}
    for k, v in targets.items():
        if '{s}' in k:
            out[k.replace('{s}', 'l')] = v
            out[k.replace('{s}', 'r')] = v
        else:
            out[k] = v
    return out


def group_vertices(faces, name):
    s = set()
    for g, vs, _ in faces:
        if g == name:
            s.update(vs)
    return sorted(s)


def load_rig(faces):
    rig = json.load(open(os.path.join(DATA, 'rig.mixamo.json')))['bones']
    weights = json.load(open(os.path.join(DATA, 'weights.mixamo.json')))['weights']
    cubes = {}
    for g, vs, _ in faces:
        if g and g.startswith('joint-'):
            cubes.setdefault(g, set()).update(vs)
    return rig, weights, {k: sorted(v) for k, v in cubes.items()}


def joint_pos(spec, V, cubes):
    if spec['strategy'] == 'CUBE':
        return V[cubes[spec['cube_name']]].mean(axis=0)
    return V[spec['vertex_indices']].mean(axis=0)
