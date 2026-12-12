// Canvas rendering for Lumen Maze: the lamp-lit maze, three-state fog
// (unseen / remembered / lit), the gold trail, and the minimap that fills
// in as you explore. The exit is always marked on the minimap — the
// cartographer's chart knows the destination — while in the main view the
// portal itself stays hidden until your lamp finds it.

import { mulberry32 } from './rng.js';

export const PALETTE = {
  bg: '#0b0e14',
  fog: '#120a24',
  floorLit: '#1f3b5c',
  floorDim: '#1d3a5f',
  wall: '#2be0ff',
  wallDim: '#3d7ea6',
  exit: '#00ff66',
  gem: '#ffb700',
  key: '#ff4d6d',
  trail: 'rgba(255,183,0,0.4)',
  ink: '#eaf6ff',
};

export function layout(W, H, maze) {
  const cell = Math.max(8, Math.floor(Math.min(W, H) / maze.w));
  return { cell, ox: Math.floor((W - cell * maze.w) / 2), oy: Math.floor((H - cell * maze.h) / 2) };
}

const particles = [];

export function burst(cx, cy, seed, count = 70) {
  const rng = mulberry32(seed);
  for (let i = 0; i < count && particles.length < 140; i++) {
    const angle = rng() * Math.PI * 2;
    const speed = 0.6 + rng() * 2.4;
    particles.push({
      x: cx,
      y: cy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.8,
      life: 0.7 + rng() * 0.9,
      age: 0,
      hue: [PALETTE.exit, PALETTE.gem, PALETTE.wall][i % 3],
    });
  }
}

function stepParticles(ctx, dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.age += dt;
    if (p.age >= p.life) {
      particles.splice(i, 1);
      continue;
    }
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.045;
    ctx.globalAlpha = 1 - p.age / p.life;
    ctx.fillStyle = p.hue;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function cellCentre(L, maze, i) {
  return [L.ox + (i % maze.w + 0.5) * L.cell, L.oy + (Math.floor(i / maze.w) + 0.5) * L.cell];
}

export function drawScene(ctx, W, H, run, dt = 0.016) {
  const m = run.maze;
  const L = layout(W, H, m);
  const pulseOn = run.clock < run.pulseUntil;
  const pcx = run.cell % m.w;
  const pcy = Math.floor(run.cell / m.w);

  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(0, 0, W, H);

  const stateOf = (i) => {
    const dx = (i % m.w) - pcx;
    const dy = Math.floor(i / m.w) - pcy;
    const d = Math.hypot(dx, dy);
    if (d <= 2.6) return 2;
    if (pulseOn && d <= 4.2) return 2;
    return run.explored.has(i) ? 1 : 0;
  };

  // Floors and fog.
  for (let i = 0; i < m.w * m.h; i++) {
    const x = L.ox + (i % m.w) * L.cell;
    const y = L.oy + Math.floor(i / m.w) * L.cell;
    const s = stateOf(i);
    if (s === 0) {
      ctx.fillStyle = PALETTE.fog;
      ctx.fillRect(x, y, L.cell, L.cell);
      ctx.fillStyle = 'rgba(125,160,220,0.13)';
      ctx.fillRect(x + L.cell / 2 - 1, y + L.cell / 2 - 1, 2, 2);
    } else {
      const d = Math.hypot((i % m.w) - pcx, Math.floor(i / m.w) - pcy);
      const glow = s === 2 ? Math.max(0, 1 - d / 3.4) : 0;
      ctx.fillStyle = s === 2 ? PALETTE.floorLit : PALETTE.floorDim;
      ctx.fillRect(x, y, L.cell, L.cell);
      if (glow > 0) {
        ctx.fillStyle = 'rgba(120,220,255,' + (glow * 0.22).toFixed(3) + ')';
        ctx.fillRect(x, y, L.cell, L.cell);
      }
    }
  }

  // Gold trail of where you have walked.
  if (run.trail.length > 1) {
    ctx.strokeStyle = PALETTE.trail;
    ctx.lineWidth = Math.max(2, L.cell * 0.14);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const stride = Math.max(1, Math.floor(run.trail.length / 400));
    for (let i = 0; i < run.trail.length; i += stride) {
      const [x, y] = cellCentre(L, m, run.trail[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    const [lx, ly] = cellCentre(L, m, run.trail[run.trail.length - 1]);
    ctx.lineTo(lx, ly);
    ctx.stroke();
  }

  // Items, only where the lamp or memory can see them.
  const bob = Math.sin(run.clock * 3.2) * L.cell * 0.06;
  for (const g of m.gems) {
    if (run.gemsTaken.has(g) || stateOf(g) === 0) continue;
    const [x, y] = cellCentre(L, m, g);
    const r = L.cell * 0.26;
    ctx.fillStyle = PALETTE.gem;
    ctx.shadowColor = PALETTE.gem;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(x, y - r + bob);
    ctx.lineTo(x + r * 0.75, y + bob);
    ctx.lineTo(x, y + r + bob);
    ctx.lineTo(x - r * 0.75, y + bob);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  m.keys.forEach((k, i) => {
    if (run.keysTaken.has(i) || stateOf(k) === 0) return;
    const [x, y] = cellCentre(L, m, k);
    ctx.strokeStyle = PALETTE.key;
    ctx.lineWidth = Math.max(2, L.cell * 0.11);
    ctx.shadowColor = PALETTE.key;
    ctx.shadowBlur = 9;
    ctx.beginPath();
    ctx.arc(x - L.cell * 0.12, y, L.cell * 0.17, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + L.cell * 0.03, y);
    ctx.lineTo(x + L.cell * 0.3, y);
    ctx.lineTo(x + L.cell * 0.3, y + L.cell * 0.16);
    ctx.stroke();
    ctx.shadowBlur = 0;
  });

  // Exit portal.
  if (stateOf(m.exit) > 0) {
    const [x, y] = cellCentre(L, m, m.exit);
    for (let ring = 0; ring < 3; ring++) {
      const r = L.cell * (0.16 + ring * 0.13) + Math.sin(run.clock * 4 - ring) * 1.5;
      ctx.strokeStyle = PALETTE.exit;
      ctx.globalAlpha = 0.95 - ring * 0.28;
      ctx.lineWidth = 2.4;
      ctx.shadowColor = PALETTE.exit;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(2, r), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
  }

  // Walls: bright inside the lamp, dim in memory, absent in the fog.
  ctx.lineCap = 'round';
  const drawWall = (x1, y1, x2, y2, s) => {
    ctx.strokeStyle = s === 2 ? PALETTE.wall : PALETTE.wallDim;
    ctx.lineWidth = s === 2 ? Math.max(2, L.cell * 0.1) : 1.6;
    ctx.shadowColor = PALETTE.wall;
    ctx.shadowBlur = s === 2 ? 6 : 0;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.shadowBlur = 0;
  };
  for (let i = 0; i < m.w * m.h; i++) {
    const s = stateOf(i);
    if (s === 0) continue;
    const x = L.ox + (i % m.w) * L.cell;
    const y = L.oy + Math.floor(i / m.w) * L.cell;
    const cx = i % m.w;
    const cy = Math.floor(i / m.w);
    if (cx === 0) drawWall(x, y, x, y + L.cell, s);
    if (cy === 0) drawWall(x, y, x + L.cell, y, s);
    if (m.right[i]) drawWall(x + L.cell, y, x + L.cell, y + L.cell, s);
    if (m.down[i]) drawWall(x, y + L.cell, x + L.cell, y + L.cell, s);
  }

  // Locked doors as rose bars across their edge.
  m.doors.forEach((door, i) => {
    if (run.doorsOpen.has(i)) return;
    if (stateOf(door.a) === 0 && stateOf(door.b) === 0) return;
    const [ax, ay] = cellCentre(L, m, door.a);
    const [bx, by] = cellCentre(L, m, door.b);
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    const horizontal = ay === by;
    ctx.strokeStyle = PALETTE.key;
    ctx.lineWidth = Math.max(3, L.cell * 0.2);
    ctx.shadowColor = PALETTE.key;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    if (horizontal) {
      ctx.moveTo(mx, my - L.cell * 0.42);
      ctx.lineTo(mx, my + L.cell * 0.42);
    } else {
      ctx.moveTo(mx - L.cell * 0.42, my);
      ctx.lineTo(mx + L.cell * 0.42, my);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath();
    ctx.arc(mx, my, Math.max(2, L.cell * 0.09), 0, Math.PI * 2);
    ctx.fill();
  });

  // Pulse ring while the echo is sounding.
  if (pulseOn) {
    const [x, y] = [L.ox + run.px * L.cell, L.oy + run.py * L.cell];
    const t = 1 - (run.pulseUntil - run.clock) / 1.2;
    ctx.strokeStyle = 'rgba(43,224,255,' + (0.75 * (1 - t)).toFixed(3) + ')';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, L.cell * 4.2 * t, 0, Math.PI * 2);
    ctx.stroke();
  }

  // The cartographer: a lamp orb with a bright core.
  const px = L.ox + run.px * L.cell;
  const py = L.oy + run.py * L.cell;
  const halo = ctx.createRadialGradient(px, py, 0, px, py, L.cell * 2.6);
  halo.addColorStop(0, 'rgba(160,235,255,0.5)');
  halo.addColorStop(0.4, 'rgba(80,190,255,0.16)');
  halo.addColorStop(1, 'rgba(80,190,255,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(px - L.cell * 2.6, py - L.cell * 2.6, L.cell * 5.2, L.cell * 5.2);
  ctx.fillStyle = '#dff6ff';
  ctx.shadowColor = PALETTE.wall;
  ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(3.5, L.cell * 0.24), 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#0b3b52';
  ctx.beginPath();
  ctx.arc(px, py, Math.max(1.6, L.cell * 0.1), 0, Math.PI * 2);
  ctx.fill();

  stepParticles(ctx, dt);
  return L;
}

export function drawMinimap(ctx, size, run) {
  const m = run.maze;
  const cell = size / m.w;
  ctx.fillStyle = '#070a12';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < m.w * m.h; i++) {
    if (!run.explored.has(i)) continue;
    const x = (i % m.w) * cell;
    const y = Math.floor(i / m.w) * cell;
    ctx.fillStyle = '#2f5a8a';
    ctx.fillRect(x, y, Math.ceil(cell), Math.ceil(cell));
    ctx.fillStyle = 'rgba(234,246,255,0.75)';
    if (m.right[i]) ctx.fillRect(x + cell - 1, y, 1, cell);
    if (m.down[i]) ctx.fillRect(x, y + cell - 1, cell, 1);
  }
  if (run.trail.length > 1) {
    ctx.strokeStyle = PALETTE.trail;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const stride = Math.max(1, Math.floor(run.trail.length / 300));
    for (let i = 0; i < run.trail.length; i += stride) {
      const c = run.trail[i];
      const x = (c % m.w + 0.5) * cell;
      const y = (Math.floor(c / m.w) + 0.5) * cell;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const dot = (i, colour, r) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc((i % m.w + 0.5) * cell, (Math.floor(i / m.w) + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const g of m.gems) if (!run.gemsTaken.has(g) && run.explored.has(g)) dot(g, PALETTE.gem, 2.4);
  m.doors.forEach((d, i) => {
    if (!run.doorsOpen.has(i) && (run.explored.has(d.a) || run.explored.has(d.b))) dot(d.a, PALETTE.key, 2.6);
  });
  // Exit: always on the chart, ringed so it reads at a glance.
  const ex = (m.exit % m.w + 0.5) * cell;
  const ey = (Math.floor(m.exit / m.w) + 0.5) * cell;
  ctx.strokeStyle = PALETTE.exit;
  ctx.lineWidth = 2;
  ctx.shadowColor = PALETTE.exit;
  ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.arc(ex, ey, Math.max(3, Math.min(cell * 0.55, ex - 2, ey - 2, size - ex - 2, size - ey - 2)), 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
  dot(m.exit, PALETTE.exit, 1.8);
  dot(run.cell, '#7df3ff', Math.max(2.6, cell * 0.42));
  ctx.strokeStyle = 'rgba(43,224,255,0.55)';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, size - 1, size - 1);
}
