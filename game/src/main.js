// main.js — boots Voidrunner: Deep Survey and wires its controls.
//
// Keyboard flies the ship (W thrust, A/D turn, S brake, E scan, R restart),
// the mouse plots courses (click a world to autopilot to it) and the
// ?demo= map / scan / discovery parameters jump straight into a fixed
// mid-survey state, so a screenshot shows the game at its best.

import { VoidrunnerGame } from './game.js';
import { Renderer } from './render.js';
import { Hud } from './ui.js';
import { primeAudio } from './audio.js';

const canvas = document.getElementById('game');
const game = new VoidrunnerGame();
const renderer = new Renderer(canvas);

const params = new URLSearchParams(window.location.search);
const demo = params.get('demo');
if (demo === 'map' || demo === 'scan' || demo === 'discovery') {
  game.applyDemo(demo);
}

const hud = new Hud(
  game,
  (action) => {
    primeAudio();
    if (action === 'begin') game.start();
    else game.tryScan();
  },
  () => {
    primeAudio();
    game.restart();
  },
  (study) => {
    primeAudio();
    game.resolveAnomalyChoice(study);
  },
);

const keys = new Set();

function resize() {
  // Size the canvas from its own box, not the stage: the stage is wider
  // than the canvas (the side panel takes 320px), and sizing from the
  // stage would squash every planet sideways.
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.resize(rect.width, rect.height, dpr);
}
window.addEventListener('resize', resize);
resize();

window.addEventListener('keydown', (event) => {
  primeAudio();
  if (event.repeat) return;
  keys.add(event.code);
  if (event.code === 'Enter' && game.state === 'title') game.start();
  if (event.code === 'KeyE') game.tryScan();
  if (event.code === 'KeyR') game.restart();
  if (event.code === 'Digit1') game.resolveAnomalyChoice(true);
  if (event.code === 'Digit2') game.resolveAnomalyChoice(false);
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
    event.preventDefault();
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());

/** World position under a mouse click on the canvas. */
function canvasToWorld(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: event.clientX - rect.left + renderer.camera.x,
    y: event.clientY - rect.top + renderer.camera.y,
  };
}

canvas.addEventListener('mousedown', (event) => {
  primeAudio();
  if (game.state === 'title') {
    game.start();
    return;
  }
  if (game.state !== 'playing') return;
  const point = canvasToWorld(event);
  const planet = game.map.planets.find(
    (p) => Math.hypot(p.x - point.x, p.y - point.y) < p.radius + 26,
  );
  if (planet) game.setCourse(planet);
  else game.clearCourse();
});
/** Manual flight from the held keys; autopilot owns the ship otherwise. */
function applyKeys(dt) {
  if (game.state !== 'playing' || game.course) return;
  const ship = game.ship;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) ship.turn(-1, dt);
  if (keys.has('KeyD') || keys.has('ArrowRight')) ship.turn(1, dt);
  if (keys.has('KeyW') || keys.has('ArrowUp')) ship.thrust(dt);
  if (keys.has('KeyS') || keys.has('ArrowDown')) ship.brake(dt);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  applyKeys(dt);
  game.update(dt);
  renderer.follow(game.ship);
  renderer.draw(game, now / 1000);
  hud.update();
  requestAnimationFrame(frame);
}

// One frame right away, so the first paint already shows the game.
renderer.follow(game.ship);
renderer.draw(game, 0);
hud.update();
requestAnimationFrame(frame);
