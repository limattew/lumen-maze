// Maze generation for Lumen Maze.
//
// A maze is a square grid of cells. Walls live on cell edges: right[i] is
// the wall east of cell i, down[i] the wall south of it. Three seeded
// generators (recursive backtracker, Kruskal, Prim) carve a spanning tree,
// a braid pass knocks extra holes in dead ends to create loops, then the
// exit, locked doors, keys and gems are placed with BFS proofs:
//   * exit is the BFS-farthest cell from the start;
//   * every door sits on a bridge edge of the main path, so there is no
//     way around it while it is locked;
//   * key i lies in the region reachable with doors i..end still locked;
//   * gems hide in the deepest dead ends, away from junctions.
// If any assertion fails the layout is discarded and the next salt of the
// same seed is tried, so generation is deterministic and always solvable.

import { mulberry32, randInt, shuffle } from './rng.js';

export const ALGOS = ['rbt', 'kruskal', 'prim'];
export const ALGO_NAMES = {
  rbt: 'Recursive Backtracker',
  kruskal: 'Kruskal + Union-Find',
  prim: 'Randomized Prim',
};

export const xy = (m, i) => [i % m.w, Math.floor(i / m.w)];
export const edgeKey = (a, b) => (a < b ? a + '-' + b : b + '-' + a);

function blankGrid(size) {
  return {
    w: size,
    h: size,
    right: new Uint8Array(size * size).fill(1),
    down: new Uint8Array(size * size).fill(1),
  };
}

function carve(m, a, b) {
  if (b === a + 1) m.right[a] = 0;
  else if (a === b + 1) m.right[b] = 0;
  else if (b === a + m.w) m.down[a] = 0;
  else if (a === b + m.w) m.down[b] = 0;
}

function gridNeighbours(m, i) {
  const x = i % m.w;
  const y = Math.floor(i / m.w);
  const out = [];
  if (x > 0) out.push(i - 1);
  if (x < m.w - 1) out.push(i + 1);
  if (y > 0) out.push(i - m.w);
  if (y < m.h - 1) out.push(i + m.w);
  return out;
}

// Open neighbours of a cell, optionally treating some door edges as shut.
export function neighboursOf(m, i, blocked) {
  const x = i % m.w;
  const y = Math.floor(i / m.w);
  const out = [];
  const tryAdd = (j, shut) => {
    if (!shut && !(blocked && blocked.has(edgeKey(i, j)))) out.push(j);
  };
  if (x > 0) tryAdd(i - 1, m.right[i - 1]);
  if (x < m.w - 1) tryAdd(i + 1, m.right[i]);
  if (y > 0) tryAdd(i - m.w, m.down[i - m.w]);
  if (y < m.h - 1) tryAdd(i + m.w, m.down[i]);
  return out;
}

export function bfs(m, from, blocked) {
  const n = m.w * m.h;
  const dist = new Int32Array(n).fill(-1);
  const prev = new Int32Array(n).fill(-1);
  const queue = [from];
  dist[from] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    for (const nxt of neighboursOf(m, cur, blocked)) {
      if (dist[nxt] === -1) {
        dist[nxt] = dist[cur] + 1;
        prev[nxt] = cur;
        queue.push(nxt);
      }
    }
  }
  return { dist, prev };
}

export function pathFrom(prev, to) {
  if (to < 0) return null;
  const path = [];
  for (let cur = to; cur !== -1; cur = prev[cur]) path.push(cur);
  return path.reverse();
}

export function bfsPath(m, from, to, blocked) {
  const { dist, prev } = bfs(m, from, blocked);
  return dist[to] < 0 ? null : pathFrom(prev, to);
}

// --- the three generators -------------------------------------------------

function genBacktracker(m, rng) {
  const seen = new Uint8Array(m.w * m.h);
  const stack = [0];
  seen[0] = 1;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const fresh = gridNeighbours(m, cur).filter((j) => !seen[j]);
    if (!fresh.length) {
      stack.pop();
      continue;
    }
    const nxt = fresh[randInt(rng, fresh.length)];
    carve(m, cur, nxt);
    seen[nxt] = 1;
    stack.push(nxt);
  }
}

function genKruskal(m, rng) {
  const n = m.w * m.h;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (a) => {
    while (parent[a] !== a) {
      parent[a] = parent[parent[a]];
      a = parent[a];
    }
    return a;
  };
  const edges = [];
  for (let i = 0; i < n; i++) {
    const [x, y] = xy(m, i);
    if (x < m.w - 1) edges.push([i, i + 1]);
    if (y < m.h - 1) edges.push([i, i + m.w]);
  }
  shuffle(rng, edges);
  for (const [a, b] of edges) {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      parent[ra] = rb;
      carve(m, a, b);
    }
  }
}

function genPrim(m, rng) {
  const n = m.w * m.h;
  const inside = new Uint8Array(n);
  inside[0] = 1;
  let frontier = gridNeighbours(m, 0).map((j) => [0, j]);
  while (frontier.length) {
    const at = randInt(rng, frontier.length);
    const [a, b] = frontier[at];
    frontier[at] = frontier[frontier.length - 1];
    frontier.pop();
    if (inside[a] && inside[b]) continue;
    const fresh = inside[a] ? b : a;
    carve(m, a, b);
    inside[fresh] = 1;
    for (const j of gridNeighbours(m, fresh)) {
      if (!inside[j]) frontier.push([fresh, j]);
    }
  }
}

const GENERATORS = { rbt: genBacktracker, kruskal: genKruskal, prim: genPrim };

// Knock a few extra holes in dead ends so the maze has loops to get lost in.
function braid(m, rng, p) {
  const n = m.w * m.h;
  for (let i = 0; i < n; i++) {
    if (neighboursOf(m, i).length !== 1) continue;
    if (rng() >= p) continue;
    const shut = gridNeighbours(m, i).filter(
      (j) => !neighboursOf(m, i).includes(j),
    );
    if (shut.length) carve(m, i, shut[randInt(rng, shut.length)]);
  }
}

// Bridge edges of the open graph (Tarjan lowlink). A door on a bridge
// cannot be walked around, which is what makes the key mandatory.
function bridgeEdges(m) {
  const n = m.w * m.h;
  const disc = new Int32Array(n).fill(-1);
  const low = new Int32Array(n);
  const bridges = new Set();
  let clock = 0;
  const visit = (u, parent) => {
    disc[u] = low[u] = clock++;
    for (const v of neighboursOf(m, u)) {
      if (v === parent) continue;
      if (disc[v] === -1) {
        visit(v, u);
        low[u] = Math.min(low[u], low[v]);
        if (low[v] > disc[u]) bridges.add(edgeKey(u, v));
      } else {
        low[u] = Math.min(low[u], disc[v]);
      }
    }
  };
  visit(0, -1);
  return bridges;
}

function doorFractions(count) {
  if (count === 1) return [0.62];
  const out = [];
  for (let i = 0; i < count; i++) out.push(0.22 + (0.62 * i) / Math.max(1, count - 1));
  return out;
}

function attempt(spec, salt) {
  const { size, algo, braidP, keyCount, gemCount, seed } = spec;
  const rng = mulberry32((seed ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0);
  const m = blankGrid(size);
  GENERATORS[algo](m, rng);
  braid(m, rng, braidP);

  const start = 0;
  const { dist, prev } = bfs(m, start);
  let exit = 0;
  for (let i = 0; i < dist.length; i++) if (dist[i] > dist[exit]) exit = i;
  if (dist[exit] < m.w + m.h) return null; // exit too trivial; reseed
  const mainPath = pathFrom(prev, exit);
  const onMain = new Set(mainPath);

  // Doors on bridge edges of the main path, near the target fractions.
  const bridges = bridgeEdges(m);
  const doors = [];
  const usedEdges = new Set();
  for (const frac of doorFractions(keyCount)) {
    const target = Math.floor(frac * (mainPath.length - 1));
    let best = -1;
    let bestGap = Infinity;
    for (let i = 1; i < mainPath.length - 1; i++) {
      const key = edgeKey(mainPath[i], mainPath[i + 1]);
      if (!bridges.has(key) || usedEdges.has(key)) continue;
      const gap = Math.abs(i - target);
      if (gap < bestGap) {
        bestGap = gap;
        best = i;
      }
    }
    if (best < 0) return null;
    usedEdges.add(edgeKey(mainPath[best], mainPath[best + 1]));
    doors.push({ a: mainPath[best], b: mainPath[best + 1], at: best });
  }
  doors.sort((d1, d2) => d1.at - d2.at);

  // Keys: key i must be reachable while doors i..end are still locked.
  const keys = [];
  for (let i = 0; i < doors.length; i++) {
    const blocked = new Set(doors.slice(i).map((d) => edgeKey(d.a, d.b)));
    const region = bfs(m, start, blocked).dist;
    let pool = [];
    for (let c = 0; c < region.length; c++) {
      if (region[c] < 3 || c === start || c === exit || keys.includes(c)) continue;
      if (neighboursOf(m, c).length === 1 && !onMain.has(c)) pool.push(c);
    }
    if (!pool.length) {
      for (let c = 0; c < region.length; c++) {
        if (region[c] >= 2 && !onMain.has(c) && c !== exit && !keys.includes(c)) pool.push(c);
      }
    }
    if (!pool.length) return null;
    pool.sort((a, b) => region[b] - region[a]);
    keys.push(pool[randInt(rng, Math.min(pool.length, 8))]);
  }

  // Gems in the deepest dead ends: depth = distance to the nearest junction.
  const depth = new Int32Array(m.w * m.h).fill(-1);
  const queue = [];
  for (let i = 0; i < depth.length; i++) {
    if (neighboursOf(m, i).length >= 3) {
      depth[i] = 0;
      queue.push(i);
    }
  }
  for (let head = 0; head < queue.length; head++) {
    for (const nxt of neighboursOf(m, queue[head])) {
      if (depth[nxt] === -1) {
        depth[nxt] = depth[queue[head]] + 1;
        queue.push(nxt);
      }
    }
  }
  const gemPool = [];
  for (let i = 0; i < depth.length; i++) {
    if (i === start || i === exit || keys.includes(i)) continue;
    if (neighboursOf(m, i).length === 1) gemPool.push(i);
  }
  shuffle(rng, gemPool);
  gemPool.sort((a, b) => depth[b] - depth[a]);
  const gems = [];
  for (const spacing of [4, 2, 0]) {
    for (const c of gemPool) {
      if (gems.length >= gemCount) break;
      if (gems.includes(c)) continue;
      const [cx, cy] = xy(m, c);
      const far = gems.every((g) => {
        const [gx, gy] = xy(m, g);
        return Math.abs(gx - cx) + Math.abs(gy - cy) >= spacing;
      });
      if (far) gems.push(c);
    }
  }

  Object.assign(m, { start, exit, doors, keys, gems, mainPath });

  // Optimal route: start -> key 1 -> door 1 -> key 2 -> ... -> exit.
  const route = [start];
  let cursor = start;
  const appendLeg = (leg) => {
    if (!leg) return false;
    for (let i = 1; i < leg.length; i++) route.push(leg[i]);
    cursor = leg[leg.length - 1];
    return true;
  };
  for (let i = 0; i < doors.length; i++) {
    const blocked = new Set(doors.slice(i).map((d) => edgeKey(d.a, d.b)));
    if (!appendLeg(bfsPath(m, cursor, keys[i], blocked))) return null;
    const near = bfs(m, cursor, blocked).dist[doors[i].a] >= 0 ? doors[i].a : doors[i].b;
    const far = near === doors[i].a ? doors[i].b : doors[i].a;
    if (!appendLeg(bfsPath(m, cursor, near, blocked))) return null;
    route.push(far);
    cursor = far;
  }
  if (!appendLeg(bfsPath(m, cursor, exit, null))) return null;

  // Assertions, checked on every generated maze (self-test relies on them).
  const allBlocked = new Set(doors.map((d) => edgeKey(d.a, d.b)));
  const checks = {
    connected: dist.every((d) => d >= 0),
    exitFar: dist[exit] >= m.w + m.h,
    exitLockedOut: doors.length === 0 || bfs(m, start, allBlocked).dist[exit] < 0,
    routeExists: route[route.length - 1] === exit,
    keysPlaced: keys.length === keyCount,
    gemsPlaced: gems.length === Math.min(gemCount, gemPool.length),
  };
  if (!Object.values(checks).every(Boolean)) return null;

  m.optRoute = route;
  m.optSteps = route.length - 1;
  m.checks = checks;
  m.attempts = salt + 1;
  return m;
}

export function generateMaze(spec) {
  for (let salt = 0; salt < 300; salt++) {
    const m = attempt(spec, salt);
    if (m) return m;
  }
  throw new Error('maze generation failed for ' + JSON.stringify(spec));
}
