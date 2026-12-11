// ---------------------------------------------------------------------------
// Sons du jeu (Web Audio API).
// - effets (coups, pas, cloche...) et public : synthétisés, aucun fichier ;
// - musique : thème original MFC (public/audio/mfc-theme.mp3, tools/music/compose.py)
//   ou musique choisie par le joueur sur son appareil (gardée dans le navigateur, jamais envoyée).
// Quatre bus de volume réglables : général, musique, coups/effets, public.
// ---------------------------------------------------------------------------

const DB_NAME = 'mfc-audio';
const MUSIC_GAIN = { menu: 0.9, break: 0.75, replay: 0.8, fight: 0.3, silent: 0 };

/** Petite base IndexedDB pour la musique personnelle (un seul fichier). */
function idb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function idbGet(key) {
  const db = await idb();
  return new Promise((resolve) => {
    const tx = db.transaction('files', 'readonly').objectStore('files').get(key);
    tx.onsuccess = () => resolve(tx.result || null);
    tx.onerror = () => resolve(null);
  });
}
async function idbSet(key, value) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', 'readwrite');
    if (value == null) tx.objectStore('files').delete(key);
    else tx.objectStore('files').put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export class Audio {
  constructor() {
    this.ctx = null;
    this.vol = { master: 0.8, music: 0.6, sfx: 0.9, crowd: 0.7 };
    this.musicMode = 'menu';
    this.musicSource = 'mfc';
    this.pitch = 1;
    this.customName = null;
  }

  /** À appeler sur une action de l'utilisateur (règle des navigateurs). */
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    // iPhone : le jeu reste audible même avec le bouton « silencieux » (Safari 16.4+)
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
    } catch (e) {
      /* non supporté */
    }
    const c = (this.ctx = new AC());
    this.master = c.createGain();
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(c.destination);
    this.sfx = c.createGain();
    this.crowdBus = c.createGain();
    this.musicBus = c.createGain();
    this.musicDuck = c.createGain();
    this.musicBus.connect(this.musicDuck).connect(this.master);
    this.sfx.connect(this.master);
    this.crowdBus.connect(this.master);
    this.applyVolumes();
    // bruit blanc réutilisable
    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // bruit brun pour la foule
    const brown = c.createBuffer(2, len * 2, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const b = brown.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < b.length; i++) {
        last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
        b[i] = last * 3.5;
      }
    }
    this.brown = brown;
    this.startCrowd();
    this.startMusic();
  }

  get t() {
    return this.ctx.currentTime;
  }

  // ------------------------------------------------------------------ volumes
  /** v : { master, music, sfx, crowd } entre 0 et 1. */
  setVolumes(v) {
    Object.assign(this.vol, v);
    this.applyVolumes();
  }

  applyVolumes() {
    if (!this.ctx) return;
    const curve = (x) => Math.pow(Math.max(0, Math.min(1, x)), 1.6); // échelle proche de l'oreille
    const t = this.t;
    this.master.gain.setTargetAtTime(curve(this.vol.master) * 1.1, t, 0.03);
    this.sfx.gain.setTargetAtTime(curve(this.vol.sfx), t, 0.03);
    this.crowdBus.gain.setTargetAtTime(curve(this.vol.crowd) * 1.2, t, 0.03);
    this.musicBus.gain.setTargetAtTime(curve(this.vol.music) * 0.8, t, 0.03);
  }

  // ------------------------------------------------------------------ musique
  /** menu | fight | break | replay | silent */
  setMusicMode(mode) {
    this.musicMode = mode;
    if (!this.ctx) return;
    this.musicDuck.gain.setTargetAtTime(MUSIC_GAIN[mode] ?? 0.5, this.t, mode === 'fight' ? 1.2 : 0.5);
  }

  /** Lance (ou relance) la musique choisie : fichier du joueur, sinon thème MFC. */
  async startMusic() {
    if (!this.ctx) return;
    this.setMusicMode(this.musicMode);
    const token = (this.musicToken = (this.musicToken || 0) + 1);
    if (this.musicSource === 'custom') {
      if (!this.customBuffer) {
        const blob = await idbGet('custom').catch(() => null);
        if (blob) {
          try {
            this.customBuffer = await this.ctx.decodeAudioData(await blob.arrayBuffer());
            this.customName = blob.name || 'ma musique';
          } catch (e) {
            console.warn('Musique personnelle illisible', e);
          }
        }
      }
      if (this.customBuffer) {
        if (token === this.musicToken) this.playBuffer(this.customBuffer, null);
        return;
      }
    }
    if (!this.themeBuffer) {
      const base = import.meta.env.BASE_URL;
      try {
        const [res, info] = await Promise.all([
          fetch(`${base}audio/mfc-theme.mp3`),
          fetch(`${base}audio/mfc-theme.json`).then((r) => r.json()).catch(() => null),
        ]);
        const buffer = await this.ctx.decodeAudioData(await res.arrayBuffer());
        // boucle exacte : on saute le silence ajouté au début par l'encodeur MP3
        const d = buffer.getChannelData(0);
        let s = 0;
        while (s < d.length && Math.abs(d[s]) < 1e-4) s++;
        const start = s / buffer.sampleRate;
        const len = info?.loopSeconds || buffer.duration - start;
        this.themeLoop = { start, end: Math.min(buffer.duration, start + len) };
        this.themeBuffer = buffer;
      } catch (e) {
        console.warn('Thème musical non chargé', e);
        return;
      }
    }
    if (token === this.musicToken) this.playBuffer(this.themeBuffer, this.themeLoop);
  }

  playBuffer(buffer, loop) {
    const c = this.ctx;
    if (this.musicSrc) {
      const old = this.musicSrc;
      this.musicSrcGain.gain.setTargetAtTime(0, this.t, 0.15);
      setTimeout(() => {
        try {
          old.stop();
        } catch (e) {
          /* déjà arrêtée */
        }
      }, 900);
    }
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    if (loop) {
      src.loopStart = loop.start;
      src.loopEnd = loop.end;
    }
    const g = c.createGain();
    g.gain.setValueAtTime(0, this.t);
    g.gain.setTargetAtTime(1, this.t, 0.3);
    src.connect(g).connect(this.musicBus);
    src.start(this.t, loop ? loop.start : 0);
    this.musicSrc = src;
    this.musicSrcGain = g;
  }

  /** 'mfc' (thème original) ou 'custom' (fichier choisi par le joueur). */
  async setMusicSource(src) {
    this.musicSource = src;
    if (this.ctx) await this.startMusic();
  }

  /**
   * Fichier audio choisi sur l'appareil : il est décodé ici et gardé dans le navigateur
   * (IndexedDB), jamais envoyé sur internet. Lève une erreur si le fichier est illisible.
   */
  async setCustomMusic(file) {
    this.init();
    const buffer = await this.ctx.decodeAudioData(await file.arrayBuffer());
    this.customBuffer = buffer;
    this.customName = file.name;
    try {
      await idbSet('custom', file);
    } catch (e) {
      console.warn('Musique non mémorisée (navigation privée ?)', e);
    }
    this.musicSource = 'custom';
    this.musicToken = (this.musicToken || 0) + 1;
    this.setMusicMode(this.musicMode);
    this.playBuffer(buffer, null);
  }

  async customMusicName() {
    if (this.customName) return this.customName;
    const b = await idbGet('custom').catch(() => null);
    this.customName = b ? b.name || 'ma musique' : null;
    return this.customName;
  }

  // ------------------------------------------------------------------ outils
  noiseSource() {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    s.loopStart = Math.random();
    return s;
  }

  /** Bruit filtré avec enveloppe percussive. */
  burst(t, { type = 'bandpass', freq = 1000, q = 1, gain = 0.5, attack = 0.002, decay = 0.1, out = this.sfx }) {
    const c = this.ctx;
    const n = this.noiseSource();
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq * this.pitch;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay / this.pitch);
    n.connect(f).connect(g).connect(out);
    n.start(t, Math.random());
    n.stop(t + attack + decay / this.pitch + 0.05);
  }

  /** Oscillateur avec glissement de hauteur et décroissance. */
  thump(t, { f0 = 120, f1 = 45, gain = 0.6, decay = 0.18, type = 'sine', out = this.sfx }) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0 * this.pitch, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1 * this.pitch), t + decay * 0.8 / this.pitch);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay / this.pitch);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + decay / this.pitch + 0.05);
  }

  /** Ralenti (replays) : les sons deviennent plus graves et plus longs. */
  setPitch(p) {
    this.pitch = p;
  }

  // ------------------------------------------------------------------ public
  startCrowd() {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.brown;
    src.loop = true;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 500;
    bp.Q.value = 0.6;
    this.crowdGain = c.createGain();
    this.crowdGain.gain.value = 0.0;
    src.connect(bp).connect(this.crowdGain).connect(this.crowdBus);
    src.start();
    // "murmure" : formants
    const src2 = this.noiseSource();
    const f2 = c.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.value = 900;
    f2.Q.value = 3;
    this.crowdVoice = c.createGain();
    this.crowdVoice.gain.value = 0.0;
    this.crowdVoiceFilter = f2;
    src2.connect(f2).connect(this.crowdVoice).connect(this.crowdBus);
    src2.start();
    this.crowdLevel = 0.25;
  }

  setCrowd(level) {
    if (!this.ctx) return;
    this.crowdLevel = level;
    this.crowdGain.gain.setTargetAtTime(0.18 + level * 0.35, this.t, 0.4);
    this.crowdVoice.gain.setTargetAtTime(0.012 + level * 0.05, this.t, 0.3);
  }

  /** La foule réagit (gros coup, knockdown). */
  roar(amount = 1) {
    if (!this.ctx) return;
    const g = this.crowdVoice.gain;
    const t = this.t;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0.05 + amount * 0.14, t + 0.15);
    g.setTargetAtTime(0.012 + this.crowdLevel * 0.05, t + 0.6, 0.8);
    this.crowdVoiceFilter.frequency.setValueAtTime(700, t);
    this.crowdVoiceFilter.frequency.linearRampToValueAtTime(1100 + amount * 300, t + 0.3);
    this.crowdVoiceFilter.frequency.linearRampToValueAtTime(800, t + 1.4);
  }

  /** « Ooooh ! » du public sur un très gros coup. */
  ooh(amount = 1) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = this.t + 0.08;
    const n = this.noiseSource();
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16 * amount, t + 0.25);
    g.gain.setTargetAtTime(0.0001, t + 0.7, 0.35);
    for (const [f, q, k] of [[420, 5, 1], [820, 6, 0.6], [2600, 8, 0.15]]) {
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(f * 0.9, t);
      bp.frequency.linearRampToValueAtTime(f * 1.05, t + 0.4);
      bp.frequency.linearRampToValueAtTime(f * 0.85, t + 1.4);
      bp.Q.value = q;
      const kg = c.createGain();
      kg.gain.value = k * 3;
      n.connect(bp).connect(kg).connect(g);
    }
    g.connect(this.crowdBus);
    n.start(t);
    n.stop(t + 2.4);
  }

  // ------------------------------------------------------------------ coups
  /**
   * Impact : claquement (gant / tibia), « chair » et coup sourd.
   * kind : punch | kick | knee | elbow ; zone : head | body | legs
   */
  impact(power, zone, kind = 'punch') {
    if (!this.ctx) return;
    const t = this.t;
    const p = Math.min(1.6, power);
    const kick = kind === 'kick' || kind === 'knee';
    // claquement : gant en cuir (tête) ou tibia (pied)
    this.burst(t, {
      freq: zone === 'head' ? (kick ? 1700 : 2400) : kick ? 1300 : 1500, q: 0.9,
      gain: 0.35 + p * 0.45, attack: 0.0015, decay: 0.05 + p * 0.03,
    });
    this.burst(t, { type: 'highpass', freq: 3500, q: 0.7, gain: 0.1 + p * 0.12, attack: 0.001, decay: 0.03 });
    // chair : bruit grave court
    this.burst(t + 0.002, { type: 'lowpass', freq: zone === 'body' ? 500 : 700, q: 0.7, gain: 0.35 + p * 0.4, attack: 0.003, decay: 0.09 + p * 0.05 });
    // coup sourd (corps, cuisses, gros coups)
    const deep = zone === 'body' || kick ? 1 : 0.55;
    this.thump(t, { f0: zone === 'body' ? 105 : zone === 'legs' ? 120 : 140, f1: 42, gain: (0.4 + p * 0.6) * deep, decay: 0.16 + p * 0.08 });
    // cuir du gant
    if (!kick) this.thump(t, { f0: 420, f1: 260, gain: 0.12 + p * 0.1, decay: 0.035, type: 'triangle' });
  }

  /** Coup bloqué : bruit étouffé de garde (cuir contre avant-bras). */
  block() {
    if (!this.ctx) return;
    const t = this.t;
    this.burst(t, { freq: 900, q: 1.5, gain: 0.32, attack: 0.002, decay: 0.08 });
    this.thump(t, { f0: 180, f1: 80, gain: 0.28, decay: 0.1 });
  }

  /** Craquement sec (membre cassé). */
  crack() {
    if (!this.ctx) return;
    const t = this.t;
    for (let i = 0; i < 3; i++) {
      this.burst(t + i * 0.025, { type: 'highpass', freq: 1800 + i * 600, q: 0.7, gain: 0.7 - i * 0.15, attack: 0.001, decay: 0.05 });
    }
  }

  whoosh(strength = 0.5) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = this.t + 0.04;
    const n = this.noiseSource();
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2;
    bp.frequency.setValueAtTime(300 * this.pitch, t);
    bp.frequency.exponentialRampToValueAtTime(1400 * this.pitch, t + 0.16 / this.pitch);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.08 * strength, t + 0.08 / this.pitch);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22 / this.pitch);
    n.connect(bp).connect(g).connect(this.sfx);
    n.start(t);
    n.stop(t + 0.3 / this.pitch);
  }

  /** Pas sur la toile (léger frottement). */
  step(f, heavy = 0) {
    if (!this.ctx || Math.random() < 0.35 - heavy) return;
    const t = this.t;
    this.burst(t, { type: 'lowpass', freq: 420, q: 0.7, gain: 0.035 + heavy * 0.05, attack: 0.002, decay: 0.05 });
    if (Math.random() < 0.3) this.burst(t + 0.01, { type: 'bandpass', freq: 2600, q: 2, gain: 0.012, attack: 0.004, decay: 0.05 });
  }

  bodyFall() {
    if (!this.ctx) return;
    const t = this.t;
    for (let i = 0; i < 2; i++) {
      const tt = t + i * 0.18;
      this.thump(tt, { f0: 70, f1: 35, gain: 0.9 - i * 0.4, decay: 0.3 });
      this.burst(tt, { type: 'lowpass', freq: 500, q: 0.7, gain: 0.4 - i * 0.2, attack: 0.002, decay: 0.2 });
    }
  }

  /** Cloche du round (count coups). */
  bell(count = 1) {
    if (!this.ctx) return;
    const c = this.ctx;
    const partials = [1, 2.76, 5.4, 8.93];
    for (let k = 0; k < count; k++) {
      const t = this.t + k * 0.32;
      partials.forEach((p, i) => {
        const o = c.createOscillator();
        o.type = 'sine';
        o.frequency.value = 620 * p;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.22 / (i + 1), t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4 / (i * 0.5 + 1));
        o.connect(g).connect(this.sfx);
        o.start(t);
        o.stop(t + 2.6);
      });
    }
  }

  /** Petit « tic » d'interface. */
  click() {
    if (!this.ctx) return;
    this.thump(this.t, { f0: 900, f1: 600, gain: 0.08, decay: 0.04, type: 'triangle' });
  }
}
