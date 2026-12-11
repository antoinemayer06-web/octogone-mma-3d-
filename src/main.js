import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { settings, saveSettings, LABELS, ORDER, params } from './settings.js';
import { Game, FIGHTERS } from './game.js';
import { HUD, renderEndScreen } from './hud.js';
import { Audio } from './audio.js';
import { MOVE_BY_KEY } from './moves.js';

const $ = (id) => document.getElementById(id);

// ------------------------------------------------------------------ entrées clavier
const keys = new Set();
const input = { fwd: 0, side: 0, block: false };
let game = null;
let template = null;
let renderer = null;
const audio = new Audio();
const hud = new HUD();

function inGame() {
  return game && !$('hud').classList.contains('hidden');
}

function moveDirFromKeys() {
  if (keys.has('q') || keys.has('a') || keys.has('arrowleft')) return 'back';
  if (keys.has('z') || keys.has('w') || keys.has('arrowup')) return 'left';
  if (keys.has('s') || keys.has('arrowdown')) return 'right';
  return 'slip';
}

function updateAxes() {
  const f = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('q') || keys.has('a') || keys.has('arrowleft') ? 1 : 0);
  const s = (keys.has('z') || keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
  input.fwd = f;
  input.side = s;
  input.block = keys.has(' ');
}

addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
  if (!inGame()) return;
  if (k === 'escape') {
    togglePause();
    return;
  }
  if (k === 'enter' && game.phase === 'break') game.skipBreak = true;
  if (!e.repeat) {
    if (MOVE_BY_KEY[k]) game.playerAttack(MOVE_BY_KEY[k]);
    if (k === 'shift') game.playerDodge(moveDirFromKeys());
  }
  keys.add(k);
  updateAxes();
});
addEventListener('keyup', (e) => {
  keys.delete(e.key.toLowerCase());
  if (e.key === 'Shift') keys.delete('shift');
  updateAxes();
});
addEventListener('blur', () => {
  keys.clear();
  updateAxes();
});

// ------------------------------------------------------------------ menu
function refreshMenu() {
  for (const btn of document.querySelectorAll('[data-setting]')) {
    const s = btn.dataset.setting;
    btn.querySelector('b').textContent = LABELS[s][settings[s]];
  }
}

for (const btn of document.querySelectorAll('[data-setting]')) {
  btn.addEventListener('click', () => {
    const s = btn.dataset.setting;
    const order = ORDER[s];
    settings[s] = order[(order.indexOf(settings[s]) + 1) % order.length];
    saveSettings();
    refreshMenu();
  });
}

$('menu-p1').textContent = FIGHTERS.player.name + ' (vous)';
$('menu-p2').textContent = FIGHTERS.ai.name;
$('btn-controls').onclick = () => $('controls').classList.remove('hidden');
$('btn-controls-close').onclick = () => $('controls').classList.add('hidden');
$('btn-play').onclick = () => startFight();
$('btn-resume').onclick = () => togglePause(false);
$('btn-pause-controls').onclick = () => $('controls').classList.remove('hidden');
$('btn-quit').onclick = () => toMenu();
$('btn-rematch').onclick = () => startFight();
$('btn-menu').onclick = () => toMenu();

function togglePause(force) {
  if (!game) return;
  const v = force ?? !game.paused;
  if (game.phase === 'stoppage' || $('end').classList.contains('hidden') === false) return;
  game.paused = v;
  $('pause').classList.toggle('hidden', !v);
  if (v) hud.showControlsHint(true);
}

function toMenu() {
  if (game) game.paused = true;
  for (const id of ['pause', 'end', 'break', 'controls']) $(id).classList.add('hidden');
  hud.show(false);
  $('menu').classList.remove('hidden');
  menuMode = true;
}

let menuMode = true;
let builtQuality = null;

function createGame() {
  if (game) {
    // on reconstruit la scène pour appliquer qualité / difficulté
    game.dispose();
  }
  renderer.shadowMap.enabled = true;
  renderer.setPixelRatio(settings.quality === 'high' ? Math.min(devicePixelRatio, 1.5) : Math.min(devicePixelRatio, 1) * 0.85);
  game = new Game({
    renderer, template, settings: { ...settings }, audio, hud,
    onEnd: (report) => {
      renderEndScreen(report);
    },
  });
  builtQuality = settings.quality;
}

function startFight() {
  audio.init();
  for (const id of ['pause', 'end', 'break', 'controls', 'menu']) $(id).classList.add('hidden');
  createGame();
  hud.setNames(FIGHTERS.player.name, FIGHTERS.ai.name);
  hud.show(true);
  menuMode = false;
  game.paused = false;
  game.startMatch();
}

// ------------------------------------------------------------------ démarrage
async function boot() {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setSize(innerWidth, innerHeight);
  $('app').appendChild(renderer.domElement);

  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/Xbot.glb`, (e) => {
    if (e.total) $('loadfill').style.width = `${(e.loaded / e.total) * 100}%`;
  });
  template = gltf.scene;
  $('loadfill').style.width = '100%';

  createGame();
  // scène de fond du menu : les combattants en garde
  game.startMatch();
  game.phase = 'menu';
  game.cam.mode = 'menu';
  hud.show(false);
  $('loading').classList.add('hidden');
  $('menu').classList.remove('hidden');
  refreshMenu();

  addEventListener('resize', () => game && game.resize());

  let last = performance.now();
  const loop = (now) => {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    if (game) {
      if (menuMode) {
        game.paused = false;
        game.cam.mode = 'menu';
        game.update(dt, { fwd: 0, side: 0, block: false });
      } else {
        game.update(dt, input);
      }
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  // modes de test automatisés (?autostart / ?demo)
  if (params.has('autostart') || params.has('demo')) startFight();
  // outils de test automatisé (sans effet en jeu normal)
  window.__game = () => game;
  window.__advance = (sec, dt = 1 / 60) => {
    const n = Math.round(sec / dt);
    for (let i = 0; i < n; i++) game.step(dt, dt, input);
    game.updateCamera(dt);
    game.hud.update(game);
  };
}

boot().catch((e) => {
  console.error(e);
  $('loadtext').textContent = 'Erreur de chargement : ' + e.message;
});
