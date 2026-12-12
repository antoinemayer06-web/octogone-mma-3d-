// ---------------------------------------------------------------------------
// Commandes tactiles (mobile / tablette) : joystick virtuel à gauche,
// boutons de frappe, blocage (maintenu) et esquive à droite. Multi-touch.
// ---------------------------------------------------------------------------

export function isTouchDevice() {
  // écran tactile comme pointeur principal (téléphone, tablette) ; un PC portable
  // tactile avec souris garde le clavier. ?touch=1 force le mode tactile.
  if (new URLSearchParams(location.search).has('touch')) return true;
  return window.matchMedia?.('(pointer: coarse)').matches && navigator.maxTouchPoints > 0;
}

import { MOVES } from './moves.js';

export function initTouch({ onAttack, onRelease, onDodge, onPause }) {
  const state = { fwd: 0, side: 0, block: false, active: false };
  const root = document.getElementById('touch');
  root.innerHTML = `
    <div class="t-stick-zone" id="t-stick-zone">
      <div class="t-stick-base" id="t-stick-base"><div class="t-stick-knob" id="t-stick-knob"></div></div>
      <div class="t-stick-hint">DÉPLACEMENT</div>
    </div>
    <div class="t-right">
      <div class="t-strikes">
        ${[0, 1, 2, 3, 4, 5].map((i) => `<button class="t-btn t-strike" data-slot="${i}"><b></b><small></small><u></u></button>`).join('')}
      </div>
      <div class="t-def">
        <button class="t-btn t-special" id="t-special"><b>SPÉCIAL</b><small></small></button>
        <button class="t-btn t-block" id="t-block"><b>GARDE</b><small>maintenir</small></button>
        <button class="t-btn t-dodge" id="t-dodge"><b>ESQUIVE</b></button>
      </div>
    </div>
    <button class="t-pause" id="t-pause" aria-label="Pause">II</button>`;
  state.active = true;

  const vibrate = (ms) => {
    try {
      navigator.vibrate?.(ms);
    } catch (e) {
      /* ignore */
    }
  };

  // --- joystick flottant
  const zone = document.getElementById('t-stick-zone');
  const base = document.getElementById('t-stick-base');
  const knob = document.getElementById('t-stick-knob');
  let stickId = null;
  let cx = 0;
  let cy = 0;
  const R = 55;
  const resetStick = () => {
    stickId = null;
    state.fwd = 0;
    state.side = 0;
    knob.style.transform = 'translate(-50%, -50%)';
    base.classList.remove('on');
  };
  resetStick();
  zone.addEventListener('pointerdown', (e) => {
    if (stickId !== null) return;
    e.preventDefault();
    stickId = e.pointerId;
    zone.setPointerCapture(e.pointerId);
    const r = zone.getBoundingClientRect();
    cx = e.clientX;
    cy = e.clientY;
    base.style.left = `${e.clientX - r.left}px`;
    base.style.top = `${e.clientY - r.top}px`;
    base.classList.add('on');
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickId) return;
    e.preventDefault();
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > R) {
      dx = (dx / d) * R;
      dy = (dy / d) * R;
    }
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    // zone morte + axes : droite = avancer, haut = tourner (s'éloigner de la caméra)
    const nx = dx / R;
    const ny = -dy / R;
    state.fwd = Math.abs(nx) > 0.22 ? nx : 0;
    // déplacement latéral plus léger (on tourne doucement autour de l'adversaire)
    state.side = Math.abs(ny) > 0.35 ? Math.sign(ny) * Math.min(1, (Math.abs(ny) - 0.35) / 0.65) * 0.8 : 0;
  });
  const end = (e) => {
    if (e.pointerId === stickId) resetStick();
  };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
  zone.addEventListener('lostpointercapture', end);

  // --- frappes : appui = frappe, maintien = coup chargé (relâcher pour frapper)
  for (const btn of root.querySelectorAll('.t-strike')) {
    const slot = Number(btn.dataset.slot);
    let pid = null;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      pid = e.pointerId;
      try {
        btn.setPointerCapture(e.pointerId);
      } catch (err) {
        /* ignore */
      }
      btn.classList.add('down');
      vibrate(12);
      onAttack(slot);
    });
    const up = (e) => {
      if (e.pointerId !== pid) return;
      pid = null;
      btn.classList.remove('down');
      onRelease?.(slot);
    };
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', up);
  }
  const special = document.getElementById('t-special');
  special.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    vibrate(30);
    special.classList.add('down');
    onAttack('special');
  });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) special.addEventListener(ev, () => special.classList.remove('down'));

  /** Étiquettes des boutons selon les frappes du combattant. */
  state.setMoves = (f) => {
    root.querySelectorAll('.t-strike').forEach((btn, i) => {
      const m = MOVES[f.moveset[i]];
      btn.querySelector('b').textContent = m.short;
      btn.querySelector('small').textContent = m.zoneLabel;
    });
    special.querySelector('small').textContent = MOVES[f.specialId].short.toLowerCase();
  };
  /** Bouton SPÉCIAL allumé quand la jauge est pleine. */
  state.setSpecialReady = (v) => special.classList.toggle('ready', v);

  // --- garde (maintenue)
  const block = document.getElementById('t-block');
  let blockId = null;
  block.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    blockId = e.pointerId;
    block.setPointerCapture(e.pointerId);
    block.classList.add('down');
    state.block = true;
  });
  const blockEnd = (e) => {
    if (e.pointerId !== blockId) return;
    blockId = null;
    block.classList.remove('down');
    state.block = false;
  };
  block.addEventListener('pointerup', blockEnd);
  block.addEventListener('pointercancel', blockEnd);
  block.addEventListener('lostpointercapture', blockEnd);

  // --- esquive (direction donnée par le joystick)
  const dodge = document.getElementById('t-dodge');
  dodge.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    vibrate(20);
    dodge.classList.add('down');
    let dir = 'slip';
    if (state.fwd < -0.3) dir = 'back';
    else if (state.side > 0.3) dir = 'left';
    else if (state.side < -0.3) dir = 'right';
    else if (state.fwd > 0.3) dir = 'duck';
    onDodge(dir);
  });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) dodge.addEventListener(ev, () => dodge.classList.remove('down'));

  document.getElementById('t-pause').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    onPause();
  });

  // empêche le zoom / défilement pendant le jeu
  root.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());

  state.reset = () => {
    resetStick();
    state.block = false;
    blockId = null;
    block.classList.remove('down');
  };
  return state;
}
