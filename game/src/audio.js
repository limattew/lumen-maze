// Procedural WebAudio sounds for Lumen Maze: no audio files, everything is
// a short oscillator blip. The context is created on the first user input
// (browser autoplay rules) and M toggles mute.

let ctx = null;
let muted = false;
let ambient = null;

export function isMuted() {
  return muted;
}

export function toggleMute() {
  muted = !muted;
  if (ambient) ambient.gain.value = muted ? 0 : 0.012;
  return muted;
}

function ensure() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    // A barely-there 55 Hz room tone under the maze.
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 55;
    gain.gain.value = muted ? 0 : 0.012;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    ambient = gain;
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', vol = 0.08, slideTo = null, delay = 0) {
  if (muted) return;
  const ac = ensure();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export function playSound(event) {
  switch (event) {
    case 'move':
      tone(180, 0.05, 'triangle', 0.025);
      break;
    case 'wall':
      tone(90, 0.09, 'square', 0.05);
      break;
    case 'locked':
      tone(140, 0.12, 'square', 0.06, 110);
      break;
    case 'gem':
      tone(880, 0.16, 'sine', 0.09, 1320);
      break;
    case 'key':
      tone(660, 0.14, 'triangle', 0.09, 990);
      break;
    case 'door':
      tone(440, 0.28, 'triangle', 0.1, 880);
      break;
    case 'pulse':
      tone(220, 0.35, 'sine', 0.08, 330);
      break;
    case 'exit':
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.32, 'triangle', 0.1, null, i * 0.11));
      break;
    default:
      break;
  }
}
