// Built-in self-test: 200 seeded mazes across every campaign size and all
// three generators. Each layout must prove itself before it counts:
// connected, exit far and locked out without keys, keys and gems placed,
// an optimal route that exists, and the same seed rebuilding the same maze.
// The result is shown as a badge on the title screen, pass or fail.

import { generateMaze, ALGOS } from './maze.js';
import { parSeconds } from './game.js';

const SIZES = [11, 17, 23, 31, 41];

function layoutFingerprint(m) {
  let h = 0;
  for (let i = 0; i < m.right.length; i++) h = (Math.imul(h, 31) + m.right[i] * 2 + m.down[i]) >>> 0;
  return h;
}

export function runSelftest(total = 200) {
  let pass = 0;
  const failures = [];
  for (let i = 0; i < total; i++) {
    const size = SIZES[i % SIZES.length];
    const algo = ALGOS[i % ALGOS.length];
    const spec = {
      size,
      algo,
      braidP: algo === 'rbt' ? 0.25 : 0.15,
      keyCount: i % 4,
      gemCount: 2 + (i % 6),
      seed: 1337 + i * 104729,
    };
    try {
      const m = generateMaze(spec);
      const again = generateMaze(spec);
      const ok =
        Object.values(m.checks).every(Boolean) &&
        m.optSteps > 0 &&
        parSeconds(m.optSteps, 1) > 0 &&
        layoutFingerprint(m) === layoutFingerprint(again) &&
        m.exit === again.exit &&
        m.keys.join(',') === again.keys.join(',');
      if (ok) pass++;
      else failures.push(i);
    } catch {
      failures.push(i);
    }
  }
  return { pass, total, failures };
}
