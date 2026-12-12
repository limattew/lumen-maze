// Lumen Maze entry point: wires the maze engine, renderer, input and
// audio together, owns the animation loop and HUD, and routes the
// deterministic ?shot= scenes used for screenshots.

import { newRun, stepTo, firePulse, blockedDoors, loadBest, saveBest, campaignTotal, LEVELS } from './game.js';
import { bfsPath, ALGO_NAMES } from './maze.js';
import { drawScene, drawMinimap, layout, burst } from './render.js';
import { attachInput } from './input.js';
import { playSound, toggleMute, isMuted } from './audio.js';
import { runSelftest } from './selftest.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d');
const minimap = $('minimap');
const bigmap = $('bigmap');

const app = {
  run: null,
  level: 5,
  seed: null,
  playing: false,
  frozen: false,
  mapOpen: false,
  lampMode: false,
  moveTimer: 0,
  best: loadBest(),
};

function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return String(m).padStart(2, '0') + ':' + s.toFixed(1).padStart(4, '0');
}

function buildLevelGrid() {
  const grid = $('levelGrid');
  grid.innerHTML = '';
  LEVELS.forEach((lv, i) => {
    const btn = document.createElement('button');
    const best = app.best[i + 1];
    btn.innerHTML =
      'Chart ' + (i + 1) +
      (best ? ' <span class="grade">' + best.grade + '</span>' : '') +
      '<small>' + lv.size + '×' + lv.size + ' · ' + lv.keys + ' key' + (lv.keys === 1 ? '' : 's') +
      ' · ' + lv.gems + ' gems</small>';
    btn.title = lv.note;
    btn.addEventListener('click', () => app.start(i + 1, null));
    grid.appendChild(btn);
  });
  const total = campaignTotal(app.best);
  $('bestLine').textContent = total
    ? 'Campaign best total: ' + total + ' across ' + Object.keys(app.best).length + ' charts'
    : 'Campaign best: no charts finished yet — chart 1 takes a minute.';
}

app.start = (level, seed) => {
  app.level = level;
  app.seed = seed;
  app.lampMode = $('lampMode').checked;
  app.run = newRun(level, seed ?? undefined);
  app.playing = true;
  app.mapOpen = false;
  app.snapPlayer();
  $('titleOverlay').classList.remove('open');
  $('winOverlay').classList.remove('open');
  $('mapOverlay').classList.remove('open');
  const spec = app.run.spec;
  $('hudLevel').textContent =
    (spec.endless ? 'Endless chart ' + (level - LEVELS.length) : 'Chart ' + level + ' of 12') +
    ' · ' + spec.size + '×' + spec.size + ' · ' + ALGO_NAMES[spec.algo] + ' · ' + spec.note;
  $('footSeed').textContent = 'Share this maze: #seed=' + spec.seed + '&level=' + level;
  try {
    history.replaceState(null, '', '#seed=' + spec.seed + '&level=' + level);
  } catch {
    /* file:// history may refuse; play continues */
  }
  app.render(0);
};

app.snapPlayer = () => {
  const m = app.run.maze;
  app.run.px = (app.run.cell % m.w) + 0.5;
  app.run.py = Math.floor(app.run.cell / m.w) + 0.5;
};

// Walk the BFS optimal route through the real rules (screenshot scenes
// and the verification script); fraction 1 finishes the run.
app.walkRoute = (fraction) => {
  const route = app.run.maze.optRoute;
  const target = Math.floor((route.length - 1) * fraction);
  for (let i = 1; i <= target; i++) stepTo(app.run, route[i]);
  app.snapPlayer();
};

app.showTitle = () => {
  app.playing = false;
  buildLevelGrid();
  $('titleOverlay').classList.add('open');
  app.render(0);
};

app.openMap = (open) => {
  app.mapOpen = open ?? !app.mapOpen;
  $('mapOverlay').classList.toggle('open', app.mapOpen);
  app.render(0);
};

app.showWin = () => {
  const run = app.run;
  const r = run.result;
  if (!r) return;
  if (app.lampMode && run.seconds > run.par * 1.5 + 30 && !r.lampPenalty) {
    r.score = Math.max(0, r.score - 100);
    r.lampPenalty = true;
  }
  app.best = saveBest(app.level, r);
  $('winGrade').textContent = r.grade;
  $('winSub').textContent =
    (app.run.spec.endless ? 'Endless chart' : 'Chart ' + app.level) +
    ' cleared · seed ' + app.run.spec.seed + ' · ' + ALGO_NAMES[app.run.spec.algo];
  $('winTime').textContent = fmtTime(run.seconds) + ' / par ' + fmtTime(run.par);
  $('winSteps').textContent = run.steps + ' / optimum ' + run.maze.optSteps;
  $('winE').textContent = r.E.toFixed(3);
  $('winT').textContent = r.T.toFixed(3);
  $('winGems').textContent = run.gemsTaken.size + ' / ' + run.maze.gems.length + ' (+' + run.gemsTaken.size * 15 + ')';
  $('winScore').textContent = r.score + (r.lampPenalty ? ' (lamp oil overrun −100)' : '');
  $('winTotal').textContent = campaignTotal(app.best);
  $('winFormula').textContent =
    'score = floor(1000 × (0.60×E + 0.40×T) + 15×gems) = floor(1000 × (0.60×' +
    r.E.toFixed(3) + ' + 0.40×' + r.T.toFixed(3) + ') + ' + run.gemsTaken.size * 15 +
    ') = ' + r.score + '. Par = ceil(optimum × 0.22 + level × 4) = ' + run.par +
    's. S needs ≥900 with every gem; A ≥750; B ≥550.';
  $('winOverlay').classList.add('open');
  app.render(0);
};

function handleEvent(event) {
  if (event === 'idle') return;
  playSound(event);
  if (event === 'exit') {
    const m = app.run.maze;
    const L = layout(canvas.width, canvas.height, m);
    burst(L.ox + ((m.exit % m.w) + 0.5) * L.cell, L.oy + (Math.floor(m.exit / m.w) + 0.5) * L.cell, app.run.spec.seed);
    setTimeout(() => app.showWin(), app.frozen ? 0 : 650);
  }
  if (event === 'locked') app.run.queue = [];
}

function tryDir([dx, dy]) {
  if (!app.playing || app.run.finished || app.mapOpen) return;
  app.run.queue = [];
  const m = app.run.maze;
  const x = (app.run.cell % m.w) + dx;
  const y = Math.floor(app.run.cell / m.w) + dy;
  if (x < 0 || y < 0 || x >= m.w || y >= m.h) return handleEvent('wall');
  handleEvent(stepTo(app.run, y * m.w + x));
}

const input = attachInput(canvas, {
  onDir: tryDir,
  onPulse: () => {
    if (app.playing && firePulse(app.run)) playSound('pulse');
  },
  onMap: () => {
    if (app.playing) app.openMap();
  },
  onMute: () => {
    $('hudLevel').dataset.muted = toggleMute() ? 'muted (M)' : '';
  },
  onRestart: () => {
    if (app.playing) app.start(app.level, app.seed);
  },
  onClick: (px, py) => {
    if (!app.playing || app.run.finished) return;
    const m = app.run.maze;
    const L = layout(canvas.width, canvas.height, m);
    const cx = Math.floor((px - L.ox) / L.cell);
    const cy = Math.floor((py - L.oy) / L.cell);
    if (cx < 0 || cy < 0 || cx >= m.w || cy >= m.h) return;
    const target = cy * m.w + cx;
    if (!app.run.explored.has(target)) return;
    const blocked = app.run.heldKeys > 0 ? null : blockedDoors(app.run);
    const path = bfsPath(m, app.run.cell, target, blocked);
    if (path && path.length > 1) app.run.queue = path.slice(1);
  },
});

$('seedPlay').addEventListener('click', () => {
  const seed = Number.parseInt($('seedInput').value, 10);
  app.start(5, Number.isFinite(seed) ? seed : 1337);
});
$('endlessPlay').addEventListener('click', () => app.start(LEVELS.length + 1, null));
$('nextBtn').addEventListener('click', () => app.start(app.level + 1, null));
$('replayBtn').addEventListener('click', () => app.start(app.level, app.seed));
$('titleBtn').addEventListener('click', () => app.showTitle());
$('bigMapBtn').addEventListener('click', () => app.openMap());
$('mapSizeBtn').addEventListener('click', () => {
  const next = minimap.width === 160 ? 240 : 160;
  minimap.width = next;
  minimap.height = next;
  $('mapSizeBtn').textContent = 'Map ' + next;
  app.render(0);
});

function updateHud() {
  const run = app.run;
  if (!run) return;
  $('hudTimer').innerHTML = fmtTime(run.seconds) + ' <small>par ' + fmtTime(run.par) + (isMuted() ? ' · muted' : '') + '</small>';
  $('stSteps').textContent = run.steps;
  $('stOpt').textContent = run.maze.optSteps;
  $('stGems').textContent = run.gemsTaken.size + '/' + run.maze.gems.length;
  $('stKeys').textContent = run.heldKeys;
  $('stDoors').textContent = run.doorsOpen.size + '/' + run.maze.doors.length;
  $('stPulse').textContent = run.pulses;
  $('stSeed').textContent = run.spec.seed;
  $('stAlgo').textContent = run.spec.algo.toUpperCase();
  $('parBar').style.width = Math.min(100, (run.seconds / run.par) * 100) + '%';
  const pct = Math.round((run.explored.size / (run.maze.w * run.maze.h)) * 100);
  $('mapPct').textContent = pct + '% explored';
}

app.render = (dt) => {
  if (!app.run) return;
  drawScene(ctx, canvas.width, canvas.height, app.run, dt);
  drawMinimap(minimap.getContext('2d'), minimap.width, app.run);
  if (app.mapOpen) drawMinimap(bigmap.getContext('2d'), bigmap.width, app.run);
  updateHud();
};

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!app.frozen && app.run) {
    const run = app.run;
    run.clock += dt;
    if (app.playing && run.started && !run.finished) run.seconds += dt;
    // Queued auto-walk (click-to-move), one cell per 120 ms.
    app.moveTimer -= dt;
    if (app.playing && !run.finished && app.moveTimer <= 0) {
      if (run.queue.length) {
        handleEvent(stepTo(run, run.queue.shift()));
        app.moveTimer = 0.12;
      } else {
        const dir = input.currentDir();
        if (dir) {
          tryDir(dir);
          app.moveTimer = 0.12;
        }
      }
    }
    // Smooth glide toward the current cell centre.
    const m = run.maze;
    const tx = (run.cell % m.w) + 0.5;
    const ty = Math.floor(run.cell / m.w) + 0.5;
    const k = Math.min(1, dt * 11);
    run.px += (tx - run.px) * k;
    run.py += (ty - run.py) * k;
    app.render(dt);
  }
  requestAnimationFrame(frame);
}

// Boot: self-test badge first (honest either way), then route by URL.
const selftest = runSelftest(200);
window.__selftest = selftest;
$('selftestBadge').textContent =
  'SELFTEST ' + selftest.pass + '/' + selftest.total + (selftest.pass === selftest.total ? ' OK' : ' — FAILURES') +
  ' · 3 algorithms · seed 1337';
if (selftest.pass !== selftest.total) $('selftestBadge').style.color = '#ff4d6d';

const params = new URLSearchParams(location.search);
const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
window.__lumen = app;

if (params.has('shot')) {
  const seed = Number.parseInt(params.get('seed') || '1337', 10);
  import('./shots.js').then(({ runShot }) => runShot(app, params.get('shot'), seed));
} else if (hash.has('level')) {
  const level = Math.max(1, Number.parseInt(hash.get('level'), 10) || 1);
  const seed = hash.has('seed') ? Number.parseInt(hash.get('seed'), 10) : null;
  app.start(level, seed);
} else {
  app.start(5, 1337);
  app.showTitle();
}
requestAnimationFrame(frame);
