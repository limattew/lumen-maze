// Deterministic screenshot scenes, driven by ?shot=start|play|end|map
// (&seed=1337). Each scene builds the same seeded level-5 maze and walks
// the real BFS optimal route through the real step rules — no staged
// pixels — then freezes the clock and raises window.__shotReady so the
// screenshot script knows the frame is final.

export function runShot(app, name, seed) {
  app.frozen = true;
  if (name === 'start') {
    app.start(5, seed);
    app.showTitle();
  } else if (name === 'play' || name === 'map') {
    app.start(5, seed);
    app.walkRoute(0.45);
    app.run.seconds = app.run.steps * 0.24;
    app.run.clock = 10;
    if (name === 'map') {
      app.run.pulseUntil = app.run.clock + 1.2;
      app.openMap(true);
    }
  } else if (name === 'end') {
    app.start(5, seed);
    app.run.seconds = app.run.par * 0.78;
    app.walkRoute(1);
    app.run.clock = 10;
    app.showWin();
  }
  app.snapPlayer();
  app.render(0);
  window.__shotReady = true;
}
