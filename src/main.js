import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { settings, saveSettings, LABELS, ORDER, params } from './settings.js';
import { Game } from './game.js';
import { HUD, renderEndScreen } from './hud.js';
import { Audio } from './audio.js';
import { SLOT_KEYS, SPECIAL_KEY } from './moves.js';
import { initSelect, selectedPair } from './select.js';
import { recordResult } from './career.js';
import { LEVELS } from './roster.js';
import { prepareTemplate } from './rig.js';
import { initTouch, isTouchDevice } from './touch.js';

const $ = (id) => document.getElementById(id);

// ------------------------------------------------------------------ entrées clavier
const keys = new Set();
const input = { fwd: 0, side: 0, block: false };
let game = null;
let templates = null;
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
    const slot = SLOT_KEYS.indexOf(k);
    if (slot >= 0) game.playerAttack(slot);
    if (k === SPECIAL_KEY) game.playerAttack('special');
    if (k === 'shift') game.playerDodge(moveDirFromKeys());
  }
  keys.add(k);
  updateAxes();
});
addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  const slot = SLOT_KEYS.indexOf(k);
  if (slot >= 0 && game) game.playerRelease(slot);
  keys.delete(k);
  if (e.key === 'Shift') keys.delete('shift');
  updateAxes();
});
addEventListener('blur', () => {
  keys.clear();
  updateAxes();
  if (game) for (let i = 0; i < SLOT_KEYS.length; i++) game.playerRelease(i);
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

function refreshMatchup() {
  const { player, enemy } = selectedPair();
  $('menu-p1').textContent = `${player.name} (vous)`;
  $('menu-p2').innerHTML = `${enemy.name} <em class="lvl lvl-${enemy.level}">${LEVEL_LABEL[enemy.level]}</em>`;
}
$('btn-controls').onclick = () => $('controls').classList.remove('hidden');
$('btn-controls-close').onclick = () => $('controls').classList.add('hidden');
$('btn-play').onclick = () => {
  $('menu').classList.add('hidden');
  $('select').classList.remove('hidden');
  menuSelect.open();
};
const menuSelect = initSelect({
  onChange: () => {
    refreshMatchup();
    showMenuPair();
  },
  onBack: () => {
    $('select').classList.add('hidden');
    $('menu').classList.remove('hidden');
  },
  onFight: () => startFight(),
});
$('btn-resume').onclick = () => togglePause(false);
$('btn-pause-controls').onclick = () => $('controls').classList.remove('hidden');
$('btn-quit').onclick = () => toMenu();
$('btn-rematch').onclick = () => startFight();
$('btn-menu').onclick = () => toMenu();
$('btn-career').onclick = () => {
  toMenu();
  $('menu').classList.add('hidden');
  $('select').classList.remove('hidden');
  menuSelect.open();
  showMenuPair();
};

// ------------------------------------------------------------------ tactile
const touchMode = isTouchDevice();
let touch = null;
if (touchMode) {
  document.body.classList.add('touch');
  touch = initTouch({
    onAttack: (slot) => game && game.playerAttack(slot),
    onRelease: (slot) => game && game.playerRelease(slot),
    onDodge: (dir) => game && game.playerDodge(dir),
    onPause: () => togglePause(),
  });
  $('hint').innerHTML = `<b>COMMANDES</b>
    <div>Joystick (gauche) : droite = avancer, gauche = reculer, haut/bas = tourner</div>
    <div>Boutons (droite) : frappes (maintenir = coup chargé) · SPÉCIAL · GARDE · ESQUIVE</div>`;
}
const merged = { fwd: 0, side: 0, block: false };
function mergedInput() {
  const t = touch || { fwd: 0, side: 0, block: false };
  merged.fwd = Math.max(-1, Math.min(1, input.fwd + t.fwd));
  merged.side = Math.max(-1, Math.min(1, input.side + t.side));
  merged.block = input.block || t.block;
  return merged;
}

function showHud(v) {
  hud.show(v);
  $('touch').classList.toggle('hidden', !(v && touchMode));
  if (!v) touch?.reset();
}

/** Plein écran + paysage sur mobile (si le navigateur l'autorise). */
async function goFullscreen() {
  if (!touchMode) return;
  try {
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
    await screen.orientation?.lock?.('landscape');
  } catch (e) {
    /* non supporté (iPhone) : l'écran "tournez votre téléphone" s'en charge */
  }
}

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
  showHud(false);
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
    renderer, templates, settings: { ...settings }, profiles: selectedPair(), audio, hud,
    onEnd: (report) => {
      renderEndScreen(report);
      // carrière : points gagnés, niveau suivant débloqué
      const el = $('end-career');
      el.textContent = '';
      if (!params.has('demo')) {
        const won = report.result.winner === report.player;
        const r = recordResult(report.enemy.profile, won);
        el.textContent = `+${r.pts} point${r.pts > 1 ? 's' : ''} à dépenser dans « Carrière »` +
          (r.unlockedNew ? ` — NOUVEL ADVERSAIRE DÉBLOQUÉ : ${r.unlockedNew.name} (${LEVEL_LABEL[r.unlockedNew.level]})` : '');
        refreshMatchup();
      }
    },
  });
  builtQuality = settings.quality;
}

let starting = false;
async function startFight() {
  if (starting) return;
  starting = true;
  audio.init();
  goFullscreen();
  const { player, enemy } = selectedPair();
  for (const id of ['pause', 'end', 'break', 'controls', 'menu', 'select']) $(id).classList.add('hidden');
  try {
    await loadPair(player, enemy, true);
  } catch (e) {
    console.error(e);
  }
  createGame();
  hud.setNames(game.player.name, game.enemy.name);
  hud.setMoves(game.player);
  touch?.setMoves(game.player);
  showHud(true);
  menuMode = false;
  game.paused = false;
  game.startMatch();
  starting = false;
}

/** Scène de fond du menu : la paire sélectionnée, en garde. */
let menuPairTimer = null;
function showMenuPair() {
  clearTimeout(menuPairTimer);
  menuPairTimer = setTimeout(async () => {
    if (!menuMode || starting) return;
    const { player, enemy } = selectedPair();
    await loadPair(player, enemy, false);
    if (!menuMode || starting) return;
    createGame();
    game.startMatch();
    game.phase = 'menu';
    game.cam.mode = 'menu';
  }, 150);
}

// ------------------------------------------------------------------ modèles 3D
// Un modèle par combattant (public/models/fighters/<fichier>), chargé à la demande
// puis gardé en mémoire. Xbot.glb ne sert que de secours si un modèle manque.
const modelErrors = [];
const loader = new GLTFLoader();
const modelCache = new Map();
let xbot = null;
function loadXbot() {
  xbot ||= loader.loadAsync(`${import.meta.env.BASE_URL}models/Xbot.glb`).then((g) => prepareTemplate(g.scene, 'Xbot'));
  return xbot;
}
const LEVEL_LABEL = Object.fromEntries(Object.entries(LEVELS).map(([k, v]) => [k, `Niv. ${v.rank} · ${v.label}`]));

function loadModel(profile, onProgress) {
  const key = profile.model;
  if (!modelCache.has(key)) {
    const url = `${import.meta.env.BASE_URL}models/fighters/${profile.model}`;
    modelCache.set(key, loader.loadAsync(url, onProgress).then(
      (g) => prepareTemplate(g.scene, profile.model),
      (e) => {
        console.warn(`Modèle ${profile.model} non chargé :`, e.message);
        modelErrors.push(`${profile.model} : ${e.message}`);
        modelCache.delete(key);
        return loadXbot();
      },
    ));
  }
  return modelCache.get(key);
}

async function loadPair(player, enemy, showLoading) {
  if (showLoading) {
    $('loading').classList.remove('hidden');
    $('loadtext').textContent = `Chargement : ${player.name} contre ${enemy.name}…`;
    $('loadfill').style.width = '10%';
  }
  const prog = {};
  const onProg = (id) => (e) => {
    if (!showLoading || !e.total) return;
    prog[id] = e.loaded / e.total;
    const v = ((prog[player.id] || 0) + (prog[enemy.id] || 0)) / (player.id === enemy.id ? 1 : 2);
    $('loadfill').style.width = `${10 + v * 90}%`;
  };
  const [red, blue] = await Promise.all([loadModel(player, onProg(player.id)), loadModel(enemy, onProg(enemy.id))]);
  templates = { red, blue };
  if (showLoading) $('loading').classList.add('hidden');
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

  $('loadtext').textContent = 'Chargement des combattants…';
  {
    const { player, enemy } = selectedPair();
    await loadPair(player, enemy, false);
  }

  createGame();
  // scène de fond du menu : les combattants en garde
  game.startMatch();
  game.phase = 'menu';
  game.cam.mode = 'menu';
  showHud(false);
  $('loading').classList.add('hidden');
  $('menu').classList.remove('hidden');
  $('version').textContent = `version du ${__BUILD__}` + (modelErrors.length ? ` — modèle non chargé : ${modelErrors.join(' / ')}` : '');
  if (modelErrors.length) $('version').classList.add('err');
  refreshMenu();
  refreshMatchup();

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
        game.update(dt, mergedInput());
        touch?.setSpecialReady(game.player.special >= 100);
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
    for (let i = 0; i < n; i++) game.step(dt, dt, mergedInput());
    game.updateCamera(dt);
    game.hud.update(game);
  };
}

// application installable (PWA) : service worker en production uniquement
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  import('virtual:pwa-register')
    .then(({ registerSW }) =>
      registerSW({
        immediate: true,
        // vérifie les mises à jour à chaque ouverture puis toutes les 30 min
        onRegisteredSW(_url, reg) {
          if (!reg) return;
          reg.update();
          setInterval(() => reg.update(), 30 * 60 * 1000);
          document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && reg.update());
        },
      }),
    )
    .catch(() => {});
}

boot().catch((e) => {
  console.error(e);
  $('loadtext').textContent = 'Erreur de chargement : ' + e.message;
});
