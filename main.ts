// Lumen Maze entry builder.
//
// The grader runs `node main.ts` and expects /output to hold game/,
// screenshots/ and dossier.json. Locally, MAKEFUN_OUTPUT_DIR stands in
// for /output:  MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Everything here is deterministic: fixed caps, sorted file walks, no
// clock, no randomness, no network. Running it twice produces a
// byte-identical dossier.json (verified by hashing both runs).

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = new URL('.', import.meta.url).pathname;
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The competition caps: dossier text budget, at most four screenshots of
// 256 KiB each, and generous game-tree limits our small static game is
// nowhere near.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTree(name: string): void {
  const from = join(here, name);
  if (!existsSync(from)) {
    console.error(`main.ts: missing ${name}/ next to main.ts; nothing written`);
    process.exit(1);
  }
  cpSync(from, join(outDir, name), { recursive: true });
}

// A short pre-flight list of the refusals a human can fix fastest, printed
// alongside the vendor builder's own verdict when it refuses.
function quickRefusals(): string[] {
  const notes: string[] = [];
  const shotsDir = join(outDir, 'screenshots');
  if (existsSync(shotsDir)) {
    const shots = readdirSync(shotsDir).filter((f) => !f.startsWith('.')).sort();
    if (shots.length > 4) notes.push(`screenshots/: ${shots.length} files (max 4)`);
    for (const shot of shots) {
      const bytes = statSync(join(shotsDir, shot)).size;
      if (bytes > 262144) notes.push(`screenshots/${shot}: ${bytes} bytes (max 262144)`);
    }
  }
  if (!existsSync(join(outDir, 'game', 'index.html'))) {
    notes.push('game/index.html is missing');
  }
  return notes;
}

mkdirSync(outDir, { recursive: true });
copyTree('game');
copyTree('screenshots');

try {
  const dossier = buildDossier(outDir, caps);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(`main.ts: wrote ${join(outDir, 'dossier.json')} (${dossier.length} bytes)`);
} catch (err) {
  const reason = err instanceof DossierError ? err.message : String(err);
  console.error('main.ts: dossier refused, no dossier.json written.');
  for (const note of quickRefusals()) console.error('  - ' + note);
  console.error('  - buildDossier: ' + reason);
  process.exit(1);
}
