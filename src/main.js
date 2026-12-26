// FORMICARY — Main Loop, Brush Input, Pheromone Lens & Colony UI

import { FormicarySim, COLS, ROWS, MILESTONES } from './sim.js';
import { FormicaryRenderer } from './renderer.js';
import { ColonyAudio } from './audio.js';

const app = {
  tool: 'dig',
  chamberType: 'fungus',
  brushRadius: 2.3,
  showPheromones: false,
  speedMul: 1,
  titleOpen: true,
  pointerDown: false,
  hoverCell: null,
  toastTimer: null,
};

const canvas = document.getElementById('colony-canvas');
const ctx = canvas.getContext('2d');
const titleOverlay = document.getElementById('title-overlay');
const colonyToast = document.getElementById('colony-toast');
const toastKicker = document.getElementById('toast-kicker');
const toastMsg = document.getElementById('toast-msg');

const hudDay = document.getElementById('hud-day');
const hudAnts = document.getElementById('hud-ants');
const hudFood = document.getElementById('hud-food');
const hudGoals = document.getElementById('hud-goals');

const btnTitle = document.getElementById('btn-title');
const btnEnter = document.getElementById('btn-enter');
const btnPher = document.getElementById('btn-pher');
const btnSpeed = document.getElementById('btn-speed');
const btnReset = document.getElementById('btn-reset');
const btnMute = document.getElementById('btn-mute');
const btnWorker = document.getElementById('btn-worker');
const btnSoldier = document.getElementById('btn-soldier');
const chamberSelect = document.getElementById('chamber-select');

const audio = new ColonyAudio();
const renderer = new FormicaryRenderer();

function showToast(kicker, msg) {
  toastKicker.textContent = kicker;
  toastMsg.textContent = msg;
  colonyToast.classList.remove('is-hidden');
  clearTimeout(app.toastTimer);
  app.toastTimer = setTimeout(() => colonyToast.classList.add('is-hidden'), 3400);
}

let sim = null;

function updateHUD() {
  if (!sim) return;
  const weather = sim.raining ? 'RAIN' : sim.dayTime > 0.72 ? 'DUSK' : 'SUNNY';
  hudDay.textContent = `DAY ${sim.dayCount} · ${weather}`;
  hudAnts.textContent = `${sim.ants.length} / ${sim.maxPopulation()}`;
  hudFood.textContent = String(Math.floor(sim.food));
  hudGoals.textContent = `${sim.completedMilestones.size} / ${MILESTONES.length}`;
  btnWorker.disabled = sim.food < 8 || sim.ants.length >= sim.maxPopulation();
  btnSoldier.disabled = sim.food < 14 || sim.ants.length >= sim.maxPopulation();
}

sim = new FormicarySim(audio, {
  onToast: showToast,
  onUpdate: updateHUD,
});

function setTool(t) {
  app.tool = t;
  document.querySelectorAll('.tool-chip').forEach((el) => {
    el.classList.toggle('is-active', el.dataset.tool === t);
  });
}

function getCell(ev) {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor(((ev.clientX - rect.left) / rect.width) * COLS);
  const y = Math.floor(((ev.clientY - rect.top) / rect.height) * ROWS);
  return {
    x: Math.max(0, Math.min(COLS - 1, x)),
    y: Math.max(0, Math.min(ROWS - 1, y)),
  };
}

canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  if (app.titleOpen) return;
  canvas.setPointerCapture(e.pointerId);
  const cell = getCell(e);
  app.hoverCell = cell;
  app.pointerDown = true;
  sim.applyTool(cell.x, cell.y, app.tool, Math.round(app.brushRadius), app.chamberType);
  updateHUD();
});

canvas.addEventListener('pointermove', (e) => {
  const cell = getCell(e);
  app.hoverCell = cell;
  if (app.pointerDown && !app.titleOpen && app.tool !== 'chamber' && app.tool !== 'feast') {
    sim.applyTool(cell.x, cell.y, app.tool, Math.round(app.brushRadius), app.chamberType);
  }
});

canvas.addEventListener('pointerup', () => { app.pointerDown = false; });
canvas.addEventListener('pointerleave', () => { app.pointerDown = false; app.hoverCell = null; });

document.querySelectorAll('.tool-chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.unlock();
    setTool(btn.dataset.tool);
  });
});

chamberSelect.addEventListener('change', () => {
  app.chamberType = chamberSelect.value;
  setTool('chamber');
});

btnEnter.addEventListener('click', () => {
  audio.unlock();
  app.titleOpen = false;
  titleOverlay.classList.add('is-hidden');
  audio.playKalimba(3, 0.13);
});

btnTitle.addEventListener('click', () => {
  app.titleOpen = true;
  titleOverlay.classList.remove('is-hidden');
});

btnPher.addEventListener('click', () => {
  audio.unlock();
  app.showPheromones = !app.showPheromones;
  btnPher.classList.toggle('is-active', app.showPheromones);
  btnPher.setAttribute('aria-pressed', String(app.showPheromones));
});

btnSpeed.addEventListener('click', () => {
  app.speedMul = app.speedMul === 1 ? 2 : 1;
  btnSpeed.textContent = `${app.speedMul}×`;
  btnSpeed.classList.toggle('is-active', app.speedMul === 2);
});

btnReset.addEventListener('click', () => {
  audio.unlock();
  sim.resetWorld();
  updateHUD();
});

btnMute.addEventListener('click', () => {
  audio.unlock();
  const next = !audio.muted;
  audio.setMuted(next);
  btnMute.setAttribute('aria-pressed', String(next));
  btnMute.textContent = next ? 'Muted' : 'Sound';
});

btnWorker.addEventListener('click', () => { audio.unlock(); sim.buyAnt('worker'); });
btnSoldier.addEventListener('click', () => { audio.unlock(); sim.buyAnt('soldier'); });

window.addEventListener('keydown', (e) => {
  if (e.target && e.target.tagName === 'SELECT') return;
  const k = e.key.toLowerCase();
  audio.unlock();
  if (app.titleOpen && (k === 'enter' || k === ' ')) {
    btnEnter.click();
    return;
  }
  const map = { '1': 'dig', '2': 'soil', '3': 'forage', '4': 'alarm', '5': 'chamber', '6': 'feast' };
  if (map[k]) setTool(map[k]);
  else if (k === 'p') btnPher.click();
  else if (k === 'q') sim.buyAnt('worker');
  else if (k === 'e') sim.buyAnt('soldier');
  else if (k === 'r') btnReset.click();
  else if (k === 'm') btnMute.click();
});

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(600, Math.round(rect.width * dpr));
  const h = Math.max(370, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}
window.addEventListener('resize', resizeCanvas);

let lastTs = performance.now();
let hudAcc = 0;

function tick(now) {
  const dt = Math.min(0.05, (now - lastTs) / 1000);
  lastTs = now;
  resizeCanvas();

  for (let s = 0; s < app.speedMul; s++) {
    sim.step(dt);
  }
  renderer.render(ctx, sim, canvas.width, canvas.height, app.showPheromones, app.titleOpen ? null : app.hoverCell, app.brushRadius);

  hudAcc += dt;
  if (hudAcc >= 0.25) {
    hudAcc = 0;
    updateHUD();
  }
  requestAnimationFrame(tick);
}

updateHUD();
requestAnimationFrame(tick);
