import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { settings, saveSettings, LABELS, ORDER, params } from './settings.js';
import { Game, FIGHTERS } from './game.js';
import { HUD, renderEndScreen } from './hud.js';
import { Audio } from './audio.js';
import { MOVE_BY_KEY } from './moves.js';
import { prepareTemplate } from './rig.js';
import MODEL_FILES from 'virtual:models';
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

// ------------------------------------------------------------------ tactile
const touchMode = isTouchDevice();
let touch = null;
if (touchMode) {
  document.body.classList.add('touch');
  touch = initTouch({
    onAttack: (id) => game && game.playerAttack(id),
    onDodge: (dir) => game && game.playerDodge(dir),
    onPause: () => togglePause(),
  });
  $('hint').innerHTML = `<b>COMMANDES</b>
    <div>Joystick (gauche) : droite = avancer, gauche = reculer, haut/bas = tourner</div>
    <div>Boutons (droite) : frappes · GARDE (maintenir) · ESQUIVE (+ direction)</div>`;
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
    renderer, templates, settings: { ...settings }, audio, hud,
    onEnd: (report) => {
      renderEndScreen(report);
    },
  });
  builtQuality = settings.quality;
}

function startFight() {
  audio.init();
  goFullscreen();
  for (const id of ['pause', 'end', 'break', 'controls', 'menu']) $(id).classList.add('hidden');
  createGame();
  hud.setNames(FIGHTERS.player.name, FIGHTERS.ai.name);
  showHud(true);
  menuMode = false;
  game.paused = false;
  game.startMatch();
}

// ------------------------------------------------------------------ modèles 3D
// Modèles optionnels (voir public/models/LISEZMOI.txt) :
//   fighter-red.glb / fighter-blue.glb (un par coin) ou fighter.glb (les deux)
// Sinon : Xbot.glb (mannequin fourni).
const modelErrors = [];
async function loadTemplates() {
  const base = `${import.meta.env.BASE_URL}models/`;
  const loader = new GLTFLoader();
  // nom réel du fichier (insensible à la casse : « Fighter-Red.GLB » est accepté)
  const actual = (file) => MODEL_FILES.find((f) => f.toLowerCase() === file.toLowerCase());
  // essaie nom.glb puis nom.fbx (export Mixamo direct)
  const tryLoad = async (name) => {
    for (const ext of ['glb', 'fbx']) {
      const file = actual(`${name}.${ext}`);
      if (!file) continue;
      try {
        $('loadtext').textContent = `Chargement de ${file}…`;
        const obj = ext === 'glb' ? (await loader.loadAsync(base + file)).scene : await new FBXLoader().loadAsync(base + file);
        return prepareTemplate(obj, file);
      } catch (e) {
        console.warn(`Modèle ${file} ignoré :`, e.message);
        modelErrors.push(`${file} : ${e.message}`);
      }
    }
    return null;
  };
  $('loadtext').textContent = 'Chargement des combattants…';
  const xbot = prepareTemplate((await loader.loadAsync(base + 'Xbot.glb', (e) => {
    if (e.total) $('loadfill').style.width = `${(e.loaded / e.total) * 60}%`;
  })).scene, 'Xbot');
  const shared = await tryLoad('fighter');
  const red = (await tryLoad('fighter-red')) || shared || xbot;
  const blue = (await tryLoad('fighter-blue')) || shared || xbot;
  return { red, blue, referee: xbot };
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

  templates = await loadTemplates();
  $('loadfill').style.width = '100%';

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
