import * as THREE from 'three';
import { SNAP_BONES } from './fighter.js';

// ---------------------------------------------------------------------------
// Replays : on enregistre en continu les 4 dernières secondes (position des
// combattants + rotation de chaque os, 60 images/s). Après un KO ou à la fin
// d'un round (meilleur coup du round), on rejoue le coup au ralenti (court)
// avec une caméra de cinéma qui tourne autour de l'impact, bandes noires et
// mention REPLAY. Le combat est figé pendant le replay ; on peut le passer.
// ---------------------------------------------------------------------------

const FPS = 60;
const DUR = 4.2;
const EXTRA = ['LeftForeArmBreak', 'RightForeArmBreak', 'LeftLegBreak', 'RightLegBreak'];
const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

export class Replay {
  constructor(game) {
    this.game = game;
    this.fs = [game.player, game.enemy];
    this.lists = this.fs.map((f) => [...SNAP_BONES, ...EXTRA].map((n) => f.bones[n]).filter(Boolean));
    this.offs = [];
    let size = 0;
    for (const l of this.lists) {
      this.offs.push(size);
      size += 10 + l.length * 4; // racine (3 + 4) + bassin (3) + os
    }
    this.size = size;
    this.cap = Math.ceil(DUR * FPS);
    this.buf = new Float32Array(this.cap * size);
    this.times = new Float64Array(this.cap);
    this.live = new Float32Array(size);
    this.reset();
    this.el = document.getElementById('replay');
  }

  reset() {
    this.head = 0;
    this.count = 0;
    this.acc = 0;
    this.time = 0;
    this.events = [];
    this.roundBest = null;
    this.pending = null;
    this.playing = null;
  }

  newRound() {
    this.roundBest = null;
    this.pending = null;
  }

  // ------------------------------------------------------------------ enregistrement
  writeFrame(arr, o) {
    this.fs.forEach((f, i) => {
      let k = o + this.offs[i];
      const r = f.root;
      arr[k++] = r.position.x; arr[k++] = r.position.y; arr[k++] = r.position.z;
      arr[k++] = r.quaternion.x; arr[k++] = r.quaternion.y; arr[k++] = r.quaternion.z; arr[k++] = r.quaternion.w;
      const h = f.bones.Hips.position;
      arr[k++] = h.x; arr[k++] = h.y; arr[k++] = h.z;
      for (const b of this.lists[i]) {
        const q = b.quaternion;
        arr[k++] = q.x; arr[k++] = q.y; arr[k++] = q.z; arr[k++] = q.w;
      }
    });
  }

  /** Applique une image (ou le mélange de deux images, t entre 0 et 1). */
  applyFrame(A, oa, B, ob, t) {
    this.fs.forEach((f, i) => {
      let a = oa + this.offs[i];
      let b = ob + this.offs[i];
      const r = f.root;
      r.position.set(A[a] + (B[b] - A[a]) * t, A[a + 1] + (B[b + 1] - A[a + 1]) * t, A[a + 2] + (B[b + 2] - A[a + 2]) * t);
      _qa.set(A[a + 3], A[a + 4], A[a + 5], A[a + 6]);
      _qb.set(B[b + 3], B[b + 4], B[b + 5], B[b + 6]);
      r.quaternion.copy(_qa).slerp(_qb, t);
      a += 7;
      b += 7;
      f.bones.Hips.position.set(A[a] + (B[b] - A[a]) * t, A[a + 1] + (B[b + 1] - A[a + 1]) * t, A[a + 2] + (B[b + 2] - A[a + 2]) * t);
      a += 3;
      b += 3;
      for (const bone of this.lists[i]) {
        _qa.set(A[a], A[a + 1], A[a + 2], A[a + 3]);
        _qb.set(B[b], B[b + 1], B[b + 2], B[b + 3]);
        bone.quaternion.copy(_qa).slerp(_qb, t);
        a += 4;
        b += 4;
      }
      f.root.updateMatrixWorld(true);
    });
  }

  /** Appelé après chaque pas de simulation (temps de jeu). */
  record(dt) {
    if (this.playing) return;
    this.time += dt;
    this.acc += dt;
    if (this.acc >= 1 / FPS - 1e-6) {
      this.acc = Math.min(this.acc - 1 / FPS, 1 / FPS);
      this.writeFrame(this.buf, this.head * this.size);
      this.times[this.head] = this.time;
      this.head = (this.head + 1) % this.cap;
      this.count = Math.min(this.cap, this.count + 1);
    }
    if (this.pending && this.time >= this.pending.until) {
      const ev = this.pending.ev;
      this.pending = null;
      const clip = this.clip(ev.t - 0.8, ev.t + 0.85);
      if (clip) this.roundBest = { ev, clip };
    }
  }

  /** Copie des images entre t0 et t1 (temps de jeu). */
  clip(t0, t1) {
    const idx = [];
    for (let i = 0; i < this.count; i++) {
      const j = (this.head - this.count + i + this.cap) % this.cap;
      const t = this.times[j];
      if (t >= t0 && t <= t1) idx.push(j);
    }
    if (idx.length < 20) return null;
    const data = new Float32Array(idx.length * this.size);
    const times = new Float64Array(idx.length);
    idx.forEach((j, k) => {
      data.set(this.buf.subarray(j * this.size, (j + 1) * this.size), k * this.size);
      times[k] = this.times[j];
    });
    return { data, times };
  }

  /** Coup marquant (appelé par le jeu à chaque coup qui touche). */
  markHit(info) {
    const score = info.blocked ? 0 : info.dmg * (info.charged ? 1.3 : 1) * (info.counter ? 1.2 : 1) * (info.zone === 'head' ? 1.15 : 1);
    const ev = { ...info, t: this.time, score };
    this.events.push(ev);
    if (this.events.length > 30) this.events.shift();
    const best = Math.max(this.roundBest?.ev.score || 0, this.pending?.ev.score || 0);
    if (!info.blocked && score >= 11 && score > best) this.pending = { ev, until: this.time + 0.9 };
  }

  /** Dernier coup reçu par ce combattant (pour le replay d'un knockdown / KO). */
  lastHitOn(f, maxAge = 4) {
    for (let i = this.events.length - 1; i >= 0; i--) {
      const e = this.events[i];
      if (e.def === f && !e.blocked && this.time - e.t < maxAge) return e;
    }
    return null;
  }

  // ------------------------------------------------------------------ lecture
  /** Rejoue le dernier coup reçu par f (knockdown, KO). */
  playLastHit(f, onEnd, label = 'REPLAY') {
    const ev = this.lastHitOn(f);
    if (!ev) return false;
    const clip = this.clip(ev.t - 0.8, Math.min(this.time, ev.t + 0.95));
    if (!clip) return false;
    this.play(clip, ev, onEnd, label);
    return true;
  }

  /** Rejoue le meilleur coup du round (pause entre les rounds). */
  playRoundBest(onEnd) {
    if (this.pending) {
      // le meilleur coup vient juste d'arriver : on prend ce qu'on a
      const ev = this.pending.ev;
      this.pending = null;
      const clip = this.clip(ev.t - 0.8, Math.min(this.time, ev.t + 0.85));
      if (clip) this.roundBest = { ev, clip };
    }
    if (!this.roundBest) return false;
    this.play(this.roundBest.clip, this.roundBest.ev, onEnd, 'MEILLEUR COUP DU ROUND');
    this.roundBest = null;
    return true;
  }

  play(clip, ev, onEnd, label) {
    const g = this.game;
    this.writeFrame(this.live, 0);
    const t0 = clip.times[0];
    const t1 = clip.times[clip.times.length - 1];
    // côté caméra : profil des deux combattants, du côté qui reste dans la cage
    const att = ev.att.root.position;
    const def = ev.def.root.position;
    const axis = _v.subVectors(def, att).setY(0).normalize();
    const side = new THREE.Vector3(axis.z, 0, -axis.x);
    const c = ev.point.clone();
    const probe = (s) => g.insideMargin(c.clone().addScaledVector(side, s * 1.6));
    const sgn = probe(1) >= probe(-1) ? 1 : -1;
    this.playing = {
      clip, ev, t: t0, t0, t1, onEnd, sgn, side, axis: axis.clone(), center: c,
      fov: g.camera.fov, fxTriggered: false, real: 0,
    };
    this.ripple = null;
    g.audio.setMusicMode?.('replay');
    g.audio.setPitch?.(0.62);
    if (this.el) {
      this.el.querySelector('.tag').textContent = label;
      this.el.classList.remove('hidden');
      document.body.classList.add('replaying');
    }
  }

  /** Vitesse de lecture : vitesse normale, gros ralenti juste autour de l'impact (≈ 3 s en tout). */
  rate(tRel) {
    if (tRel < -0.3) return 1;
    if (tRel < -0.12) return THREE.MathUtils.lerp(1, 0.3, (tRel + 0.3) / 0.18);
    if (tRel < 0.2) return 0.3;
    if (tRel < 0.4) return THREE.MathUtils.lerp(0.3, 0.75, (tRel - 0.2) / 0.2);
    return 0.75;
  }

  update(dtReal) {
    const p = this.playing;
    if (!p) return;
    const g = this.game;
    const ev = p.ev;
    p.real += dtReal;
    const dt = dtReal * this.rate(p.t - ev.t);
    p.t += dt;
    if (p.t >= p.t1) {
      this.stop();
      return;
    }
    // image interpolée
    const T = p.clip.times;
    let i = 0;
    while (i < T.length - 2 && T[i + 1] < p.t) i++;
    const k = THREE.MathUtils.clamp((p.t - T[i]) / Math.max(1e-6, T[i + 1] - T[i]), 0, 1);
    this.applyFrame(p.clip.data, i * this.size, p.clip.data, (i + 1) * this.size, k);
    // impact rejoué : sang, son plus grave, déformation du visage
    if (!p.fxTriggered && p.t >= ev.t) {
      p.fxTriggered = true;
      const dir = _w.subVectors(ev.def.root.position, ev.att.root.position).setY(0).normalize().multiplyScalar(0.6).add(_v.set(0, 0.4, 0));
      const bleeding = ev.def.damageMap.bleedingCuts().length;
      const blood = ev.zone === 'head' ? 0.3 + bleeding * 0.3 : 0.05;
      g.fx.impact(ev.point, dir.clone(), ev.power, g.violence === 'off' ? 0 : blood);
      g.audio.impact(ev.power, ev.zone, ev.kind || 'punch');
      g.audio.ooh(0.9);
      if (ev.site) ev.def.damageMap.impact = { site: ev.site, t: 0, amp: (ev.zone === 'head' ? 0.004 : 0.006) + ev.power * 0.007, r: ev.zone === 'head' ? 0.04 : 0.08 };
    }
    g.fx.update(dt);
    for (const f of this.fs) f.damageMap.update(dt);
    this.camera(dtReal);
  }

  camera(dtReal) {
    const p = this.playing;
    const g = this.game;
    const cam = g.camera;
    const tRel = p.t - p.ev.t;
    const u = THREE.MathUtils.clamp((p.t - p.t0) / Math.max(0.1, p.t1 - p.t0), 0, 1);
    // orbite lente autour du point d'impact, de plus en plus près jusqu'au coup
    const ang = (u - 0.5) * 0.9 * p.sgn;
    const dist = tRel < 0 ? THREE.MathUtils.lerp(2.0, 1.15, THREE.MathUtils.clamp((tRel + 0.8) / 0.8, 0, 1)) : THREE.MathUtils.lerp(1.15, 1.6, THREE.MathUtils.clamp(tRel / 0.9, 0, 1));
    const dir = p.side.clone().multiplyScalar(p.sgn).applyAxisAngle(_v.set(0, 1, 0), ang);
    const head = p.ev.def.headCenter(new THREE.Vector3());
    const look = p.center.clone().lerp(head, p.ev.zone === 'head' ? 0.6 : 0.25);
    if (p.ev.zone === 'legs') look.y = Math.max(look.y, 0.55);
    const pos = look.clone().addScaledVector(dir, dist);
    pos.y = look.y + 0.12 + (1 - u) * 0.1;
    g.keepInside(pos, look);
    const c = g.cam;
    if (!p.camInit) {
      p.camInit = true;
      c.pos.copy(pos);
      c.look.copy(look);
    }
    const f = 1 - Math.exp(-6 * dtReal);
    c.pos.lerp(pos, f);
    c.look.lerp(look, f);
    cam.position.copy(c.pos);
    cam.lookAt(c.look);
    if (Math.abs(cam.fov - 30) > 0.05) {
      cam.fov = 30;
      cam.updateProjectionMatrix();
    }
  }

  skip() {
    if (this.playing) this.stop();
  }

  stop() {
    const p = this.playing;
    if (!p) return;
    const g = this.game;
    this.playing = null;
    this.applyFrame(this.live, 0, this.live, 0, 0);
    g.camera.fov = p.fov;
    g.cam.fov = p.fov;
    g.camera.updateProjectionMatrix();
    g.audio.setPitch?.(1);
    g.audio.setMusicMode?.(g.musicModeFor());
    if (this.el) this.el.classList.add('hidden');
    document.body.classList.remove('replaying');
    p.onEnd?.();
  }
}
