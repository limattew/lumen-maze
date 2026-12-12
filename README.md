# Lumen Maze

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/limattew/lumen-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/limattew/lumen-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

An entry for make.fun's **Make the best maze game** bounty. You are the
cartographer of a lightless maze: your lamp reveals a few steps, everything
you walk stays on your chart, and the exit portal is always ringed on the
minimap even while the maze itself hides it. Find the key, open the rose
door, collect the gems hiding in dead ends, and step out — in as few steps
and seconds as you can.

![Cover: chart 5 mid-run, fog, minimap and HUD](screenshots/1-cover.jpg)

## Play

Open `game/index.html` in a desktop browser (or `node serve.ts` and visit
http://127.0.0.1:8080/). No network requests, no build step.

- **Move** WASD / arrow keys (hold to keep walking), swipe or the on-screen
  pad on touch, or click explored ground to auto-walk there.
- **Space** echo pulse: briefly reveals walls and items within 4 cells.
- **Tab** tactical chart · **R** restart · **M** mute.

## What's inside

- **12 campaign charts** (11×11 → 41×41) plus endless charts, custom seeds,
  and shareable `#seed=1337&level=5` links. Best grades persist locally.
- **Three seeded generators** — recursive backtracker, Kruskal with
  union-find, randomized Prim — each braided so dead ends sometimes open
  into loops. Every layout is reproducible from its seed; the game contains
  no unseeded randomness.
- **Proven layouts**: the exit is the BFS-farthest cell; each locked door
  sits on a bridge edge of the main path so it cannot be walked around;
  each key is placed in the region reachable while its door is still
  locked; gems hide in the deepest dead ends. A built-in self-test checks
  200 seeded mazes on load and shows the result on the title screen.
- **Fog and chart**: unseen cells are black, remembered ground is dim,
  the lamp radius is bright. The minimap fills as you explore, draws your
  gold trail, and always rings the exit.
- **Honest scoring**, printed in full on the win panel:
  `E = clamp(opt/steps, 0, 1)`, `T = clamp(par/seconds, 0, 1.5)/1.5`,
  `score = floor(1000×(0.60E + 0.40T) + 15×gems)`,
  `par = ceil(opt×0.22 + level×4)` seconds, where `opt` is the BFS optimal
  route including key detours. S needs ≥900 with every gem.
- **Procedural WebAudio** sound (steps, gems, keys, doors, pulse, win
  arpeggio, quiet room tone) — no audio files.

## Screenshots

Deterministic scenes via `?shot=start|play|end|map&seed=1337`: the same
seeded chart-5 maze, walked along the real BFS route through the real step
rules, clock frozen. `1-cover.jpg` is a mid-run frame with maze, fog,
minimap and HUD in one shot.

## Build / dossier

`MAKEFUN_OUTPUT_DIR=out node main.ts` copies `game/` and `screenshots/` to
the output directory and writes `dossier.json` via the vendored
`vendor/makefun-game.ts` builder. Two runs produce byte-identical output.

## Layout

```
game/index.html     shell, HUD, title / win / tactical-chart overlays
game/src/rng.js     mulberry32 + seed hashing
game/src/maze.js    three generators, braid, BFS, doors/keys/gems, proofs
game/src/game.js    campaign table, run state, scoring, best scores
game/src/render.js  canvas maze, fog, trail, minimap, particles
game/src/input.js   keyboard, click-to-walk, touch
game/src/audio.js   procedural WebAudio
game/src/shots.js   deterministic screenshot scenes
game/src/selftest.js 200-seed layout assertions
main.ts             dossier builder entry
serve.ts            local static server for play-testing
```

MIT licensed. Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200).
