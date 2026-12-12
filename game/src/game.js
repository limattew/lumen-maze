// Campaign, run state and scoring for Lumen Maze.
//
// Scoring is deliberately public and recomputable; the win panel prints
// every input next to the formula:
//   E = clamp(opt / steps, 0, 1)            step efficiency vs BFS optimum
//   T = clamp(par / seconds, 0, 1.5) / 1.5  time efficiency vs par
//   score = floor(1000 * (0.60*E + 0.40*T) + 15 * gems)
//   par = ceil(opt * 0.22 + level * 4) seconds (0.22s/step at 6 cells/s
//   leaves decision room; the level term covers bigger maps' detours)
// Grades: S needs score >= 900 and every gem; A >= 750; B >= 550; else C.

import { generateMaze, neighboursOf, edgeKey, ALGOS } from './maze.js';
import { hashSeed } from './rng.js';

export const LEVELS = [
  { size: 11, algo: 'rbt', braid: 0.25, keys: 0, gems: 2, note: 'Learn the lamp and the map' },
  { size: 13, algo: 'kruskal', braid: 0.15, keys: 1, gems: 3, note: 'First locked door' },
  { size: 17, algo: 'prim', braid: 0.15, keys: 1, gems: 3, note: 'Echo pulse: Space' },
  { size: 19, algo: 'rbt', braid: 0.25, keys: 2, gems: 4, note: 'Two doors deep' },
  { size: 23, algo: 'kruskal', braid: 0.15, keys: 2, gems: 5, note: 'The cartographer’s test' },
  { size: 25, algo: 'prim', braid: 0.15, keys: 2, gems: 5, note: 'Branching dark' },
  { size: 29, algo: 'rbt', braid: 0.25, keys: 3, gems: 6, note: 'Long corridors' },
  { size: 31, algo: 'kruskal', braid: 0.15, keys: 3, gems: 7, note: 'Loops everywhere' },
  { size: 35, algo: 'prim', braid: 0.15, keys: 3, gems: 8, note: 'Deep branches' },
  { size: 37, algo: 'rbt', braid: 0.25, keys: 4, gems: 9, note: 'Four locks' },
  { size: 39, algo: 'kruskal', braid: 0.15, keys: 4, gems: 10, note: 'Nearly unmapped' },
  { size: 41, algo: 'prim', braid: 0.15, keys: 5, gems: 12, note: 'The final chart' },
];

export function levelSpec(level, seedOverride) {
  if (level <= LEVELS.length) {
    const base = LEVELS[level - 1];
    return { ...base, level, seed: seedOverride ?? 1337 + level * 7919, endless: false };
  }
  const n = level;
  return {
    level: n,
    size: Math.min(81, 13 + 2 * Math.floor(n / 3)),
    algo: ALGOS[n % 3],
    braid: n % 3 === 0 ? 0.25 : 0.15,
    keys: 1 + Math.floor(n / 5),
    gems: 2 + Math.floor(n / 4),
    note: 'Endless chart ' + (n - LEVELS.length),
    seed: seedOverride ?? hashSeed('lumen-endless-' + n) % 2147483648,
    endless: true,
  };
}

export function parSeconds(optSteps, level) {
  return Math.ceil(optSteps * 0.22 + level * 4);
}

export function scoreRun({ opt, steps, seconds, par, gems, gemTotal }) {
  const E = Math.min(1, Math.max(0, opt / Math.max(1, steps)));
  const T = Math.min(1.5, Math.max(0, par / Math.max(0.01, seconds))) / 1.5;
  const score = Math.floor(1000 * (0.6 * E + 0.4 * T) + 15 * gems);
  const grade = score >= 900 && gems >= gemTotal ? 'S' : score >= 750 ? 'A' : score >= 550 ? 'B' : 'C';
  return { E, T, score, grade };
}

export function newRun(level, seedOverride) {
  const spec = levelSpec(level, seedOverride);
  const maze = generateMaze({
    size: spec.size,
    algo: spec.algo,
    braidP: spec.braid,
    keyCount: spec.keys,
    gemCount: spec.gems,
    seed: spec.seed,
  });
  const run = {
    spec,
    maze,
    par: parSeconds(maze.optSteps, level),
    cell: maze.start,
    px: 0.5,
    py: 0.5,
    steps: 0,
    seconds: 0,
    started: false,
    finished: false,
    heldKeys: 0,
    doorsOpen: new Set(),
    keysTaken: new Set(),
    gemsTaken: new Set(),
    explored: new Set(),
    trail: [maze.start],
    pulses: 2 + Math.floor(level / 3),
    pulseUntil: -1,
    pulseReadyAt: 0,
    clock: 0,
    queue: [],
    result: null,
  };
  revealAround(run);
  return run;
}

// Fog memory: cells within lamp radius of the player become explored.
export function revealAround(run) {
  const m = run.maze;
  const cx = run.cell % m.w;
  const cy = Math.floor(run.cell / m.w);
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || y < 0 || x >= m.w || y >= m.h) continue;
      if (Math.hypot(dx, dy) <= 2.6) run.explored.add(y * m.w + x);
    }
  }
}

export function blockedDoors(run) {
  const blocked = new Set();
  run.maze.doors.forEach((door, i) => {
    if (!run.doorsOpen.has(i)) blocked.add(edgeKey(door.a, door.b));
  });
  return blocked;
}

// Try to step into an adjacent cell. Returns an event word for sound/FX:
// 'move' | 'wall' | 'locked' | 'door' | 'key' | 'gem' | 'exit' | 'idle'.
export function stepTo(run, target) {
  if (run.finished || target === run.cell) return 'idle';
  const m = run.maze;
  const doorIndex = m.doors.findIndex(
    (d) => (d.a === run.cell && d.b === target) || (d.b === run.cell && d.a === target),
  );
  const open = neighboursOf(m, run.cell);
  if (!open.includes(target)) return 'wall';
  let event = 'move';
  if (doorIndex >= 0 && !run.doorsOpen.has(doorIndex)) {
    if (run.heldKeys <= 0) return 'locked';
    run.heldKeys--;
    run.doorsOpen.add(doorIndex);
    event = 'door';
  }
  run.cell = target;
  run.steps++;
  run.started = true;
  run.trail.push(target);
  if (run.trail.length > 4000) run.trail.splice(0, 1000);
  revealAround(run);
  const keyAt = m.keys.indexOf(target);
  if (keyAt >= 0 && !run.keysTaken.has(keyAt)) {
    run.keysTaken.add(keyAt);
    run.heldKeys++;
    event = 'key';
  }
  if (m.gems.includes(target) && !run.gemsTaken.has(target)) {
    run.gemsTaken.add(target);
    event = 'gem';
  }
  if (target === m.exit) {
    run.finished = true;
    run.result = scoreRun({
      opt: m.optSteps,
      steps: run.steps,
      seconds: run.seconds,
      par: run.par,
      gems: run.gemsTaken.size,
      gemTotal: m.gems.length,
    });
    event = 'exit';
  }
  return event;
}

export function firePulse(run) {
  if (run.finished || run.pulses <= 0 || run.clock < run.pulseReadyAt) return false;
  run.pulses--;
  run.pulseUntil = run.clock + 1.2;
  run.pulseReadyAt = run.clock + 5;
  return true;
}

// --- best scores in localStorage (guarded: file:// may refuse) -----------

const STORE_KEY = 'lumen-maze-best-v1';

export function loadBest() {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
  } catch {
    return {};
  }
}

export function saveBest(level, result) {
  const best = loadBest();
  const prev = best[level];
  if (!prev || result.score > prev.score) {
    best[level] = { score: result.score, grade: result.grade };
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(best));
    } catch {
      /* storage unavailable; the run still counts */
    }
  }
  return best;
}

export function campaignTotal(best) {
  return Object.values(best).reduce((sum, b) => sum + (b.score || 0), 0);
}
