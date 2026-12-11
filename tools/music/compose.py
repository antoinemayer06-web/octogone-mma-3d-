#!/usr/bin/env python3
"""
Thème musical original de Mayer Fighting Club (MFC), composé et synthétisé par programme
(aucun échantillon, aucune musique existante) : trap sombre en ré mineur harmonique,
150 BPM joué en demi-temps, qui boucle sans coupure.

Usage : python3 tools/music/compose.py          -> public/audio/mfc-theme.mp3
Dépendances : numpy, scipy, ffmpeg (encodeur libmp3lame).
"""
import json
import os
import subprocess
import sys

import numpy as np
from scipy import signal

SR = 44100
BPM = 150.0
BEAT = 60.0 / BPM
BAR = 4 * BEAT
ROOT_DIR = os.path.join(os.path.dirname(__file__), '..', '..')
OUT = os.path.join(ROOT_DIR, 'public', 'audio', 'mfc-theme.mp3')
rng = np.random.default_rng(1977)


def mtof(m):
    return 440.0 * 2 ** ((m - 69) / 12.0)


def sos(kind, f, order=2):
    return signal.butter(order, f, kind, fs=SR, output='sos')


def norm(x, peak=1.0):
    m = np.max(np.abs(x))
    return x * (peak / m) if m > 0 else x


# ----------------------------------------------------------------------------- harmonie
CHORDS = {  # voicings (midi)
    'Dm': [50, 57, 62, 65, 69],
    'Bb': [46, 53, 58, 62, 65],
    'Gm': [43, 55, 58, 62, 67],
    'A': [45, 52, 57, 61, 64],
    'C': [48, 55, 60, 64, 67],
}
ROOT = {'Dm': 38, 'Bb': 34, 'Gm': 31, 'A': 33, 'C': 36}
PROG_A = ['Dm', 'Bb', 'Gm', 'A']
PROG_B = ['Dm', 'C', 'Bb', 'A']

SECTIONS = [
    ('intro', PROG_A, dict(pad=0.7, piano=0.8, dark=True)),
    ('build', PROG_A, dict(pad=0.85, piano=1.0, hats=0.6, riser=True, roll=True, kick_light=True)),
    ('dropA', PROG_A * 2, dict(full=True, piano=1.0, impact=True)),
    ('dropB', PROG_B * 2, dict(full=True, choir=True, stabs=True, piano=0.6)),
    ('break', PROG_A, dict(pad=1.0, piano=1.0, bass=0.7, perc=True)),
    ('dropC', PROG_A * 2, dict(full=True, piano=1.0, choir=True, octave=True, impact=True)),
]
N_BARS = sum(len(p) for _, p, _ in SECTIONS)
LOOP = N_BARS * BAR

# mélodie principale (temps dans la mesure, durée en temps, note) : motif en croches pointées
PHRASE = [
    [(0, 0.75, 74), (0.75, 0.75, 77), (1.5, 1.0, 81), (2.5, 0.5, 79), (3.0, 0.5, 77), (3.5, 0.5, 76)],
    [(0, 0.75, 74), (0.75, 0.75, 77), (1.5, 1.5, 82), (3.0, 1.0, 81)],
    [(0, 0.75, 79), (0.75, 0.75, 82), (1.5, 1.0, 86), (2.5, 0.5, 82), (3.0, 0.5, 81), (3.5, 0.5, 79)],
    [(0, 0.75, 81), (0.75, 0.75, 85), (1.5, 1.0, 88), (2.5, 0.5, 86), (3.0, 1.0, 85)],
]
PHRASE_END = [(0, 0.75, 81), (0.75, 0.75, 85), (1.5, 1.0, 88), (2.5, 0.5, 76), (3.0, 0.5, 73), (3.5, 0.5, 69)]
# contre-chant (accords plaqués courts, section B)
STABS = {'Dm': [74, 77, 81], 'C': [72, 76, 79], 'Bb': [74, 77, 82], 'A': [73, 76, 81]}


# ----------------------------------------------------------------------------- instruments
def kick_sample():
    t = np.arange(int(0.55 * SR)) / SR
    f = 44 + 120 * np.exp(-t * 32) + 18 * np.exp(-t * 7)
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * np.exp(-t * 7.5)
    click = signal.sosfilt(sos('highpass', 2500), rng.standard_normal(len(t))) * np.exp(-t * 320) * 0.35
    return norm(np.tanh(1.8 * (body + click)))


def clap_sample():
    n = int(0.5 * SR)
    t = np.arange(n) / SR
    env = np.zeros(n)
    for i, d in enumerate([0, 0.010, 0.021, 0.033]):
        env += (t >= d) * np.exp(-np.maximum(t - d, 0) * (220 if i < 3 else 14))
    x = signal.sosfilt(sos('bandpass', [850, 5200]), rng.standard_normal(n)) * env
    body = np.sin(2 * np.pi * 182 * t) * np.exp(-t * 28) * 0.6
    snap = signal.sosfilt(sos('highpass', 4000), rng.standard_normal(n)) * np.exp(-t * 60) * 0.4
    return norm(x + body + snap)


def hat_sample(open_=False):
    n = int((0.42 if open_ else 0.08) * SR)
    t = np.arange(n) / SR
    metal = sum(signal.square(2 * np.pi * f * 2.3 * t) for f in (205.3, 304.4, 369.6, 522.7, 540.0, 800.0))
    x = signal.sosfilt(sos('highpass', 7200, 4), metal * 0.6 + rng.standard_normal(n))
    return norm(x * np.exp(-t * (8 if open_ else 75)))


def perc_sample():
    t = np.arange(int(0.12 * SR)) / SR
    x = np.sin(2 * np.pi * 820 * t) * np.exp(-t * 55) + 0.4 * np.sin(2 * np.pi * 1640 * t) * np.exp(-t * 80)
    return norm(x)


def b808(dur, midi, glide_from=None):
    n = int((dur + 0.12) * SR)
    t = np.arange(n) / SR
    f1 = mtof(midi)
    f = np.full(n, f1)
    if glide_from is not None:
        f = f1 + (mtof(glide_from) - f1) * np.exp(-t / 0.045)
    ph = 2 * np.pi * np.cumsum(f) / SR
    env = np.minimum(1, t / 0.004) * np.exp(-t * 0.9)
    env *= np.where(t > dur, np.exp(-(t - dur) * 40), 1.0)
    x = np.sin(ph) + 0.12 * np.sin(2 * ph + 0.3)
    sub = np.tanh(2.0 * x * env)
    # couche saturée (harmoniques) : la ligne de basse reste audible sur un téléphone
    grit = signal.sosfilt(sos('bandpass', [140, 1400]), np.tanh(6.0 * x * env))
    return sub * 0.55 + grit * 0.5


def piano_note(midi, dur, vel=1.0):
    f0 = mtof(midi)
    n = int((dur + 1.4) * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    B = 0.00032
    for k in range(1, 14):
        fk = k * f0 * np.sqrt(1 + B * k * k)
        if fk > 11000:
            break
        amp = 1.0 / k ** 1.15
        dec = 1.1 + 0.75 * k + f0 / 500
        x += amp * np.sin(2 * np.pi * fk * t + rng.uniform(0, 6.283)) * np.exp(-t * dec)
    x += signal.sosfilt(sos('bandpass', [1500, 6000]), rng.standard_normal(n)) * np.exp(-t * 90) * 0.05
    x *= np.minimum(1, t / 0.0015) * np.where(t > dur, np.exp(-(t - dur) * 9), 1.0)
    return norm(x, 0.42) * vel


def saw(f, t, phase=0.0):
    return 2.0 * np.mod(f * t + phase, 1.0) - 1.0


def pad_chord(notes, dur, bright=1.0):
    n = int((dur + 0.6) * SR)
    t = np.arange(n) / SR
    L = np.zeros(n)
    R = np.zeros(n)
    for m in notes[1:]:
        f = mtof(m)
        for j, cents in enumerate((-9, 0, 8)):
            v = saw(f * 2 ** (cents / 1200), t, rng.random()) * (0.9 if j != 1 else 0.6)
            if j == 0:
                L += v
            elif j == 2:
                R += v
            else:
                L += v * 0.7
                R += v * 0.7
    env = np.minimum(1, t / 0.35) * np.where(t > dur, np.exp(-(t - dur) * 6), 1.0)
    cut = 900 + 2400 * bright
    f_ = sos('lowpass', cut, 4)
    return np.stack([signal.sosfilt(f_, L) * env, signal.sosfilt(f_, R) * env], 1) * 0.18


def choir_chord(notes, dur):
    n = int((dur + 0.8) * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    for m in notes[2:]:
        f = mtof(m + 12)
        vib = 1 + 0.006 * np.sin(2 * np.pi * 5.2 * t + rng.random() * 6)
        ph = np.cumsum(f * vib) / SR
        x += 2.0 * np.mod(ph, 1.0) - 1.0
    y = np.zeros(n)
    for fc, g, q in ((760, 1.0, 6), (1150, 0.55, 8), (2800, 0.22, 10)):
        b, a = signal.iirpeak(fc, q, fs=SR)
        y += g * signal.lfilter(b, a, x)
    env = np.minimum(1, t / 0.5) * np.where(t > dur, np.exp(-(t - dur) * 4), 1.0)
    return y * env * 0.12


def stab(notes, dur=0.18):
    n = int((dur + 0.25) * SR)
    t = np.arange(n) / SR
    x = sum(saw(mtof(m) * d, t, rng.random()) for m in notes for d in (0.997, 1.003))
    cut = 600 + 3200 * np.exp(-t * 18)
    # filtre qui se referme : approximation par fondu entre deux versions
    bright = signal.sosfilt(sos('lowpass', 3800), x)
    dark = signal.sosfilt(sos('lowpass', 700), x)
    w = (cut - 600) / 3200
    y = bright * w + dark * (1 - w)
    env = np.minimum(1, t / 0.003) * np.where(t > dur, np.exp(-(t - dur) * 25), 1.0) * np.exp(-t * 3)
    return y * env * 0.08


def riser(dur):
    n = int(dur * SR)
    noise = rng.standard_normal(n)
    f, tt, Z = signal.stft(noise, SR, nperseg=1024)
    prog = (tt / dur)[None, :]
    center = 300 * (40 ** prog)
    band = np.exp(-((np.log(np.maximum(f[:, None], 1)) - np.log(center)) ** 2) / 0.5)
    _, y = signal.istft(Z * band * (0.2 + prog ** 2), SR, nperseg=1024)
    y = y[:n]
    t = np.arange(len(y)) / SR
    tone = np.sin(2 * np.pi * np.cumsum(110 * (8 ** (t / dur))) / SR) * (t / dur) ** 2 * 0.15
    return norm(y + tone) * 0.5


def impact():
    t = np.arange(int(2.0 * SR)) / SR
    boom = np.sin(2 * np.pi * np.cumsum(38 + 40 * np.exp(-t * 6)) / SR) * np.exp(-t * 1.8)
    hit = signal.sosfilt(sos('lowpass', 2500), rng.standard_normal(len(t))) * np.exp(-t * 9) * 0.5
    return norm(np.tanh(1.5 * (boom + hit)))


def reverb_ir(decay, length, bright=6000):
    n = int(length * SR)
    t = np.arange(n) / SR
    ir = rng.standard_normal((n, 2)) * np.exp(-t / decay)[:, None]
    ir = signal.sosfilt(sos('lowpass', bright), ir, axis=0)
    ir[: int(0.012 * SR)] = 0
    return ir / np.sqrt(np.sum(ir ** 2) / 2)


# ----------------------------------------------------------------------------- rendu
def render():
    total = int((2 * LOOP + 4) * SR)
    bus = {k: np.zeros((total, 2)) for k in ('drums', 'bass', 'pad', 'keys', 'choir', 'fx')}
    kicks = []

    def add(name, start, x, gain=1.0, pan=0.0):
        i = int(round(start * SR))
        if i >= total:
            return
        if x.ndim == 1:
            l = np.sqrt(0.5 * (1 - pan))
            r = np.sqrt(0.5 * (1 + pan))
            x = np.stack([x * l, x * r], 1) * np.sqrt(2)
        n = min(len(x), total - i)
        bus[name][i:i + n] += x[:n] * gain

    K, CL, HC, HO, PC = kick_sample(), clap_sample(), hat_sample(), hat_sample(True), perc_sample()
    IMP = impact()

    for loop in range(2):
        t0 = loop * LOOP
        bar_i = 0
        for name, prog, fl in SECTIONS:
            nb = len(prog)
            sec_start = t0 + bar_i * BAR
            if fl.get('riser'):
                add('fx', sec_start, riser(nb * BAR), 0.55)
            if fl.get('impact'):
                add('fx', sec_start, IMP, 0.7)
            for j, ch in enumerate(prog):
                b0 = t0 + (bar_i + j) * BAR
                last = j == nb - 1
                notes = CHORDS[ch]
                # nappe
                if fl.get('pad') or fl.get('full'):
                    bright = 0.15 + 0.85 * (j / max(1, nb - 1)) if fl.get('dark') else 1.0
                    add('pad', b0, pad_chord(notes, BAR, bright), fl.get('pad', 0.9))
                if fl.get('choir'):
                    add('choir', b0, choir_chord(notes, BAR), 1.0, pan=0.0)
                # piano : phrase de 4 mesures
                if fl.get('piano'):
                    ph = PHRASE_END if (j % 4 == 3 and (j // 4) % 2 == 1) else PHRASE[j % 4]
                    for (bt, d, m) in ph:
                        oc = 12 if fl.get('octave') and (j % 2 == 1) else 0
                        x = piano_note(m + oc, d * BEAT, 0.85 + 0.15 * rng.random())
                        add('keys', b0 + bt * BEAT, x, fl['piano'], pan=-0.15)
                        add('keys', b0 + bt * BEAT + 0.013, x, fl['piano'] * 0.6, pan=0.5)
                        if fl.get('octave') and j % 2 == 0:
                            add('keys', b0 + bt * BEAT, piano_note(m - 12, d * BEAT, 0.6), fl['piano'] * 0.5)
                if fl.get('stabs'):
                    for bt in (0.5, 1.5, 2.75, 3.5):
                        add('keys', b0 + bt * BEAT, stab(STABS[ch]), 1.0, pan=0.25 if bt % 1 else -0.25)
                # batterie
                full = fl.get('full')
                if full or fl.get('kick_light'):
                    pattern = [0, 1.5, 2.5] if not last else [0, 1.5, 2.5, 3.25]
                    if fl.get('kick_light'):
                        pattern = [0] if j < nb - 1 else [0, 2]
                    for bt in pattern:
                        add('drums', b0 + bt * BEAT, K, 0.95)
                        kicks.append(b0 + bt * BEAT)
                if full:
                    add('drums', b0 + 2 * BEAT, CL, 0.62)
                    if last and j % 2 == 1:
                        add('drums', b0 + 3.75 * BEAT, CL, 0.25)
                if full or fl.get('hats'):
                    hv = fl.get('hats', 1.0)
                    roll = full and j % 2 == 1
                    steps = []
                    for k in range(8):
                        bt = k * 0.5
                        if roll and bt >= 3.0:
                            continue
                        steps.append((bt, 1.0 if k % 2 == 0 else 0.7))
                    if roll:
                        for k in range(6):  # triolets de doubles croches
                            steps.append((3.0 + k / 6, 0.55 + 0.07 * k))
                    for bt, v in steps:
                        add('drums', b0 + bt * BEAT, HC, 0.3 * v * hv, pan=0.3 if int(bt * 2) % 2 else -0.2)
                    if full and j % 4 == 3:
                        add('drums', b0 + 3.5 * BEAT, HO, 0.18, pan=0.35)
                if fl.get('perc') or full:
                    for bt in (1.25, 3.75):
                        add('drums', b0 + bt * BEAT, PC, 0.2, pan=0.5 if bt < 2 else -0.5)
                if fl.get('roll') and last:
                    # roulement de caisse claire qui accélère avant le drop
                    k = 0
                    for bt in np.concatenate([np.arange(0, 2, 0.5), np.arange(2, 3, 0.25), np.arange(3, 4, 0.125)]):
                        add('drums', b0 + bt * BEAT, CL, 0.12 + 0.35 * (bt / 4) ** 2)
                        k += 1
                # 808
                if full or fl.get('bass'):
                    r = ROOT[ch]
                    bv = fl.get('bass', 1.0)
                    prev = ROOT[prog[j - 1]] if j > 0 else None
                    add('bass', b0, b808(1.3 * BEAT, r, prev if prev is not None and prev != r else None), bv)
                    add('bass', b0 + 1.5 * BEAT, b808(0.6 * BEAT, r), bv * 0.85)
                    add('bass', b0 + 2.5 * BEAT, b808(0.9 * BEAT, r), bv * 0.9)
                    if j % 2 == 1:
                        add('bass', b0 + 3.5 * BEAT, b808(0.45 * BEAT, r + 12, r), bv * 0.8)
            bar_i += nb

    # sidechain : la nappe, le piano et les choeurs s'effacent sous la grosse caisse
    duck = np.ones(total)
    t = np.arange(int(0.35 * SR)) / SR
    shape = 1 - 0.55 * np.exp(-t / 0.09)
    for kt in kicks:
        i = int(kt * SR)
        n = min(len(shape), total - i)
        if n > 0:
            duck[i:i + n] = np.minimum(duck[i:i + n], shape[:n])
    for b in ('pad', 'choir'):
        bus[b] *= duck[:, None]
    bus['keys'] *= (1 - 0.35 * (1 - duck))[:, None]

    # réverbérations
    from scipy.signal import fftconvolve
    big = reverb_ir(1.1, 3.0, 5000)
    room = reverb_ir(0.35, 1.0, 7000)

    def wet(x, ir, amt):
        y = np.stack([fftconvolve(x[:, c], ir[:, c])[: len(x)] for c in range(2)], 1)
        return x + y * amt

    bus['pad'] = wet(bus['pad'], big, 0.35)
    bus['choir'] = wet(bus['choir'], big, 0.6)
    bus['keys'] = wet(bus['keys'], big, 0.32)
    bus['fx'] = wet(bus['fx'], big, 0.4)
    drums = bus['drums']
    bus['drums'] = drums + np.stack([fftconvolve(drums[:, c], room[:, c])[: len(drums)] for c in range(2)], 1) * 0.12

    mix = (bus['drums'] * 0.8 + bus['bass'] * 0.5 + bus['pad'] * 1.1 + bus['keys'] * 2.1
           + bus['choir'] * 2.2 + bus['fx'] * 0.9)
    # extraction de la 2e boucle : les traînes de la fin rejoignent le début -> boucle parfaite
    a = int(LOOP * SR)
    if os.environ.get('MFC_DEBUG'):
        seg = slice(a + int(16 * BAR * SR), a + int(24 * BAR * SR))
        for k, v in bus.items():
            print(f'  {k:6s} rms {np.sqrt(np.mean(v[seg] ** 2)):.3f} peak {np.max(np.abs(v[seg])):.2f}')
    out = mix[a:a + int(LOOP * SR)]
    out = signal.sosfilt(sos('highpass', 28, 2), out, axis=0)
    # mastering : niveau d'entrée calé sur les crêtes, saturation douce puis limiteur
    out = out / np.percentile(np.abs(out), 99.95) * 0.85
    out = np.tanh(out * 1.1) / np.tanh(1.1)
    from scipy.ndimage import maximum_filter1d
    peak = np.max(np.abs(out), axis=1)
    win = int(0.006 * SR)
    env = maximum_filter1d(peak, size=win * 2)  # anticipation de ~6 ms
    gain = np.minimum(1.0, 0.9 / np.maximum(env, 1e-9))
    gain = np.convolve(gain, np.ones(win) / win, 'same')
    out = out * gain[:, None]
    out = norm(out, 0.95)
    return out.astype(np.float32)


def main():
    out = render()
    rms = float(np.sqrt(np.mean(out ** 2)))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    p = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2',
                        '-i', '-', '-c:a', 'libmp3lame', '-b:a', '144k', OUT], input=out.tobytes())
    if p.returncode:
        sys.exit('ffmpeg a échoué')
    info = {'loopSeconds': LOOP, 'bpm': BPM, 'bars': N_BARS}
    with open(os.path.join(os.path.dirname(OUT), 'mfc-theme.json'), 'w') as f:
        json.dump(info, f)
    print(f'{OUT} : {LOOP:.2f} s, rms {rms:.3f}, {os.path.getsize(OUT) / 1e6:.2f} Mo')


if __name__ == '__main__':
    main()
