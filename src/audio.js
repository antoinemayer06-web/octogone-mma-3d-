// ---------------------------------------------------------------------------
// Sons générés avec la Web Audio API (aucun fichier audio).
// ---------------------------------------------------------------------------

export class Audio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.7;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(this.ctx.destination);
    // bruit blanc réutilisable
    const len = this.ctx.sampleRate * 2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // bruit brun pour la foule
    const brown = this.ctx.createBuffer(2, len * 2, this.ctx.sampleRate);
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
  }

  get t() {
    return this.ctx.currentTime;
  }

  noiseSource() {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    return s;
  }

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
    src.connect(bp).connect(this.crowdGain).connect(this.master);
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
    src2.connect(f2).connect(this.crowdVoice).connect(this.master);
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

  impact(power, zone) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = this.t;
    // claquement
    const n = this.noiseSource();
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(zone === 'head' ? 2600 : 1600, t);
    lp.frequency.exponentialRampToValueAtTime(300, t + 0.12);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5 + power * 0.6, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14 + power * 0.06);
    n.connect(lp).connect(g).connect(this.master);
    n.start(t);
    n.stop(t + 0.25);
    // sourd
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(zone === 'body' ? 95 : 130, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.15);
    const og = c.createGain();
    og.gain.setValueAtTime(0.6 + power * 0.7, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(og).connect(this.master);
    o.start(t);
    o.stop(t + 0.25);
  }

  /** Craquement sec (membre cassé). */
  crack() {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = this.t;
    for (let i = 0; i < 3; i++) {
      const n = this.noiseSource();
      const hp = c.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1800 + i * 600;
      const g = c.createGain();
      const t0 = t + i * 0.025;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.setValueAtTime(0.7 - i * 0.15, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05);
      n.connect(hp).connect(g).connect(this.master);
      n.start(t);
      n.stop(t0 + 0.08);
    }
  }

  block() {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = this.t;
    const n = this.noiseSource();
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900;
    bp.Q.value = 1.5;
    const g = c.createGain();
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    n.connect(bp).connect(g).connect(this.master);
    n.start(t);
    n.stop(t + 0.12);
    const o = c.createOscillator();
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(80, t + 0.08);
    const og = c.createGain();
    og.gain.setValueAtTime(0.3, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(og).connect(this.master);
    o.start(t);
    o.stop(t + 0.12);
  }

  whoosh(strength = 0.5) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = this.t + 0.05;
    const n = this.noiseSource();
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2;
    bp.frequency.setValueAtTime(300, t);
    bp.frequency.exponentialRampToValueAtTime(1400, t + 0.16);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.08 * strength, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    n.connect(bp).connect(g).connect(this.master);
    n.start(t);
    n.stop(t + 0.3);
  }

  step() {
    if (!this.ctx || Math.random() < 0.5) return;
    const c = this.ctx;
    const t = this.t;
    const n = this.noiseSource();
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 400;
    const g = c.createGain();
    g.gain.setValueAtTime(0.04, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    n.connect(lp).connect(g).connect(this.master);
    n.start(t);
    n.stop(t + 0.08);
  }

  bodyFall() {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = this.t;
    for (let i = 0; i < 2; i++) {
      const tt = t + i * 0.18;
      const o = c.createOscillator();
      o.frequency.setValueAtTime(70, tt);
      o.frequency.exponentialRampToValueAtTime(35, tt + 0.25);
      const g = c.createGain();
      g.gain.setValueAtTime(0.9 - i * 0.4, tt);
      g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.3);
      o.connect(g).connect(this.master);
      o.start(tt);
      o.stop(tt + 0.35);
      const n = this.noiseSource();
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 500;
      const ng = c.createGain();
      ng.gain.setValueAtTime(0.4 - i * 0.2, tt);
      ng.gain.exponentialRampToValueAtTime(0.0001, tt + 0.2);
      n.connect(lp).connect(ng).connect(this.master);
      n.start(tt);
      n.stop(tt + 0.25);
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
        o.connect(g).connect(this.master);
        o.start(t);
        o.stop(t + 2.6);
      });
    }
  }
}
