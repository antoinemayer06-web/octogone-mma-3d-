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

const BUTTONS = [
  { id: 'jab', label: 'JAB', sub: 'tête' },
  { id: 'cross', label: 'CROSS', sub: 'tête' },
  { id: 'uppercut', label: 'UPPER', sub: 'tête' },
  { id: 'hook', label: 'CROCHET', sub: 'corps' },
  { id: 'lowkick', label: 'LOW', sub: 'jambes' },
  { id: 'highkick', label: 'HIGH', sub: 'tête' },
];

export function initTouch({ onAttack, onDodge, onPause }) {
  const state = { fwd: 0, side: 0, block: false, active: false };
  const root = document.getElementById('touch');
  root.innerHTML = `
    <div class="t-stick-zone" id="t-stick-zone">
      <div class="t-stick-base" id="t-stick-base"><div class="t-stick-knob" id="t-stick-knob"></div></div>
      <div class="t-stick-hint">DÉPLACEMENT</div>
    </div>
    <div class="t-right">
      <div class="t-strikes">
        ${BUTTONS.map((b) => `<button class="t-btn t-strike" data-move="${b.id}"><b>${b.label}</b><small>${b.sub}</small></button>`).join('')}
      </div>
      <div class="t-def">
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
    state.side = Math.abs(ny) > 0.3 ? ny : 0;
  });
  const end = (e) => {
    if (e.pointerId === stickId) resetStick();
  };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
  zone.addEventListener('lostpointercapture', end);

  // --- frappes
  for (const btn of root.querySelectorAll('.t-strike')) {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      btn.classList.add('down');
      vibrate(12);
      onAttack(btn.dataset.move);
    });
    const up = () => btn.classList.remove('down');
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('pointerleave', up);
  }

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
