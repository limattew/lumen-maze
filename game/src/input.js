// Input for Lumen Maze: WASD / arrow keys (held keys keep walking),
// Space echo pulse, Tab tactical map, M mute, R restart, mouse click on an
// explored cell to auto-walk there, and touch swipes plus on-screen pad.

const DIRS = {
  arrowup: [0, -1],
  w: [0, -1],
  arrowdown: [0, 1],
  s: [0, 1],
  arrowleft: [-1, 0],
  a: [-1, 0],
  arrowright: [1, 0],
  d: [1, 0],
};

export function attachInput(canvas, handlers) {
  const held = [];
  const currentDir = () => (held.length ? DIRS[held[held.length - 1]] : null);

  window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    if (key === 'tab') {
      e.preventDefault();
      handlers.onMap();
      return;
    }
    if (key === ' ') {
      e.preventDefault();
      if (!e.repeat) handlers.onPulse();
      return;
    }
    if (key === 'm') return handlers.onMute();
    if (key === 'r') return handlers.onRestart();
    if (DIRS[key]) {
      e.preventDefault();
      if (!held.includes(key)) held.push(key);
      handlers.onDir(DIRS[key]);
    }
  });
  window.addEventListener('keyup', (e) => {
    const key = e.key.toLowerCase();
    const at = held.indexOf(key);
    if (at >= 0) held.splice(at, 1);
  });
  window.addEventListener('blur', () => held.splice(0));

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    handlers.onClick(x, y);
  });

  let touchStart = null;
  canvas.addEventListener('touchstart', (e) => {
    const t = e.changedTouches[0];
    touchStart = [t.clientX, t.clientY];
  }, { passive: true });
  canvas.addEventListener('touchend', (e) => {
    if (!touchStart) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStart[0];
    const dy = t.clientY - touchStart[1];
    touchStart = null;
    if (Math.hypot(dx, dy) < 24) return;
    handlers.onDir(Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)]);
  }, { passive: true });

  document.querySelectorAll('[data-dir]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [dx, dy] = btn.dataset.dir.split(',').map(Number);
      handlers.onDir([dx, dy]);
    });
  });

  return { currentDir };
}
