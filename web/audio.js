// Tabletop sounds, synthesised on the spot. Blood decides what happened; this only gives it a voice.

// Event bits, matching core/game.blood.
export const STEP = 1, BUMP = 2, SPIN = 4, FLIP = 8, GATE_UNLOCK = 16, UNDO = 32, WIN = 64,
  BEAD_ROLL = 128, GILDED_LATCH = 256, FOLD = 512, GLASS = 1024, KEY_PICKUP = 2048, TABLE_SLIDE = 4096,
  MIST_PART = 8192, UMBRA_LATCH = 16384, SPLASH = 32768, SKIFF_DRIFT = 65536,
  PORTAL_WARP = 131072, CHAR_SWAP = 262144;

// Seconds after the key press at which the card starts to turn, and at which a gate opens or the pawn
// reaches the seal. These follow the timings in core/motion.blood.
const TURN = 0.11, OPENED = 0.24, ARRIVED = 0.2;
// Beads roll once the card has stopped turning, for about this long.
const SPUN = 0.31, FLIPPED = 0.35, FOLDED = 0.24, GLAZED = 0.2, SLID = 0.2, ROLL = 0.16;

const noises = new WeakMap();
function noiseBuffer(ctx) {
  if (!noises.has(ctx)) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noises.set(ctx, buffer);
  }
  return noises.get(ctx);
}

function envelope(ctx, out, at, { gain, attack = 0.003, length }) {
  const level = ctx.createGain();
  level.gain.setValueAtTime(0.0001, at);
  level.gain.exponentialRampToValueAtTime(gain, at + attack);
  level.gain.exponentialRampToValueAtTime(0.0001, at + length);
  level.connect(out);
  return level;
}

function tone(ctx, out, at, { from, to = from, type = "sine", ...shape }) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + shape.length);
  osc.connect(envelope(ctx, out, at, shape));
  osc.start(at);
  osc.stop(at + shape.length + 0.02);
}

function rustle(ctx, out, at, { sweep, filter = "bandpass", q = 1, ...shape }) {
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(ctx);
  source.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = filter;
  band.Q.value = q;
  band.frequency.setValueAtTime(sweep[0], at);
  sweep.slice(1).forEach((hz, i) => {
    band.frequency.exponentialRampToValueAtTime(hz, at + (shape.length * (i + 1)) / (sweep.length - 1));
  });
  source.connect(band).connect(envelope(ctx, out, at, shape));
  source.start(at, Math.random() * 0.4);
  source.stop(at + shape.length + 0.02);
}

/** Schedules the sounds for one input's events on any audio context, live or offline. */
export function playEvents(ctx, out, events, now = ctx.currentTime) {
  const vary = 0.95 + Math.random() * 0.1; // No two taps are quite alike.
  if (events & STEP) {
    rustle(ctx, out, now, { sweep: [1100 * vary], q: 1.4, gain: 0.22, length: 0.045 });
    tone(ctx, out, now, { from: 210 * vary, to: 130, gain: 0.16, length: 0.07 });
  }
  if (events & BUMP) {
    tone(ctx, out, now, { from: 98 * vary, to: 54, gain: 0.34, attack: 0.006, length: 0.15 });
    rustle(ctx, out, now, { sweep: [240], filter: "lowpass", gain: 0.2, length: 0.08 });
  }
  // A card turned by hand starts at once, with no step to wait for.
  const early = events & SPIN && !(events & STEP) ? TURN : 0;
  if (events & SPIN) {
    rustle(ctx, out, now + TURN - early, { sweep: [1800, 5200], q: 0.9, gain: 0.13, attack: 0.03, length: 0.15 });
    rustle(ctx, out, now + TURN - early + 0.13, { sweep: [3200], q: 2, gain: 0.12, length: 0.03 });
  }
  if (events & FLIP) {
    rustle(ctx, out, now + TURN, { sweep: [450, 2300, 600], q: 0.8, gain: 0.26, attack: 0.09, length: 0.26 });
  }
  if (events & FOLD) {
    // Stiff card bending, then the crease snapping flat.
    rustle(ctx, out, now, { sweep: [2600, 1300], q: 1.2, gain: 0.12, attack: 0.02, length: 0.11 });
    rustle(ctx, out, now + 0.12, { sweep: [5200, 3000], q: 0.7, gain: 0.34, attack: 0.001, length: 0.03 });
    tone(ctx, out, now + 0.12, { from: 330 * vary, to: 140, type: "triangle", gain: 0.2, attack: 0.001, length: 0.045 });
    rustle(ctx, out, now + 0.15, { sweep: [1900], q: 1.5, gain: 0.07, length: 0.05 });
  }
  if (events & GLASS) {
    // A pane touching down: a bright clink, a softer second contact, and a thin ring that hangs in the air.
    rustle(ctx, out, now + 0.09, { sweep: [8200], q: 2.5, gain: 0.07, attack: 0.001, length: 0.012 });
    [[2637, 0.07, 0.5], [4186, 0.05, 0.65], [6790, 0.028, 0.4], [9410, 0.012, 0.22]].forEach(([hz, gain, length]) => {
      tone(ctx, out, now + 0.09, { from: hz * vary, gain, attack: 0.001, length });
      tone(ctx, out, now + 0.16, { from: hz * vary * 1.122, gain: gain * 0.4, attack: 0.001, length: length * 0.8 });
    });
  }
  if (events & TABLE_SLIDE) {
    // Stiff card sliding over wood, then coming to rest.
    rustle(ctx, out, now, { sweep: [260, 620, 300], q: 0.6, gain: 0.5, attack: 0.05, length: 0.24 });
    rustle(ctx, out, now, { sweep: [1500, 2600, 1200], q: 0.8, gain: 0.09, attack: 0.06, length: 0.21 });
    tone(ctx, out, now + 0.19, { from: 150 * vary, to: 88, gain: 0.2, attack: 0.003, length: 0.09 });
  }
  if (events & KEY_PICKUP) {
    // Two small brass bells, the second a fourth higher.
    [[1174.7, 0.1], [1568, 0.22]].forEach(([hz, delay]) =>
      [[1, 0.1, 1.1], [2.01, 0.05, 0.8], [2.98, 0.03, 0.5], [5.4, 0.012, 0.25]].forEach(([ratio, gain, length]) =>
        tone(ctx, out, now + delay, { from: hz * ratio, gain, attack: 0.002, length })));
  }
  if (events & GATE_UNLOCK) {
    [[784, 0.05, 0.9], [1177, 0.032, 0.7], [2163, 0.016, 0.45], [3340, 0.008, 0.3]].forEach(([hz, gain, length]) =>
      tone(ctx, out, now + OPENED - early, { from: hz, gain, attack: 0.006, length }));
  }
  const roll = now - early + (events & TABLE_SLIDE ? SLID : events & GLASS ? GLAZED : events & FOLD ? FOLDED : events & FLIP ? FLIPPED : events & SPIN ? SPUN : TURN);
  if (events & BEAD_ROLL) {
    rustle(ctx, out, roll, { sweep: [900, 2600], q: 3, gain: 0.1, attack: 0.09, length: ROLL });
    [[2310, 0.045, 0.13], [3720, 0.026, 0.09], [5480, 0.012, 0.06]].forEach(([hz, gain, length]) => {
      tone(ctx, out, roll + ROLL, { from: hz * vary, gain, attack: 0.002, length });
      tone(ctx, out, roll + ROLL + 0.07, { from: hz * vary, gain: gain * 0.35, attack: 0.002, length });
    });
  }
  if (events & GILDED_LATCH) {
    const at = roll + ROLL + 0.03; // As beads land. Doors shut on screen a little sooner.
    rustle(ctx, out, at, { sweep: [3000], q: 1.5, gain: 0.26, attack: 0.001, length: 0.025 });
    tone(ctx, out, at, { from: 330, to: 190, type: "triangle", gain: 0.2, attack: 0.002, length: 0.1 });
    rustle(ctx, out, at + 0.06, { sweep: [1700], q: 2, gain: 0.24, attack: 0.001, length: 0.035 });
    [[523, 0.06, 0.6], [1318, 0.03, 0.45], [2093, 0.012, 0.3]].forEach(([hz, gain, length]) =>
      tone(ctx, out, at + 0.06, { from: hz, gain, attack: 0.003, length }));
  }
  if (events & SPLASH) {
    // A drop into deep water: a plop that rises as the hole closes, and a little spray.
    const at = events & BEAD_ROLL ? roll + ROLL * 0.55 : now + 0.02, loud = events & BEAD_ROLL ? 1 : 0.55;
    tone(ctx, out, at, { from: 210 * vary, to: 95, gain: 0.2 * loud, attack: 0.003, length: 0.07 });
    tone(ctx, out, at + 0.05, { from: 310 * vary, to: 820 * vary, gain: 0.13 * loud, attack: 0.008, length: 0.09 });
    rustle(ctx, out, at, { sweep: [2600, 1100], q: 0.7, gain: 0.17 * loud, attack: 0.004, length: 0.16 });
    rustle(ctx, out, at + 0.06, { sweep: [5200, 3000], q: 1.1, gain: 0.045 * loud, attack: 0.02, length: 0.24 });
  }
  if (events & SKIFF_DRIFT) {
    // Water rushing along a wooden hull.
    const at = roll + (events & BEAD_ROLL ? ROLL : 0);
    rustle(ctx, out, at, { sweep: [320, 950, 420], q: 0.6, gain: 0.24, attack: 0.09, length: 0.42 });
    rustle(ctx, out, at + 0.03, { sweep: [1500, 2700, 1300], q: 0.8, gain: 0.05, attack: 0.12, length: 0.36 });
    tone(ctx, out, at + 0.19, { from: 128 * vary, to: 92, type: "triangle", gain: 0.07, attack: 0.02, length: 0.12 });
  }
  // The light changes once everything has come to rest.
  const settled = roll + (events & BEAD_ROLL ? ROLL : 0);
  if (events & MIST_PART) {
    // A breath let out, with a thin shimmer on top.
    rustle(ctx, out, settled, { sweep: [700, 2400, 900], q: 0.5, gain: 0.13, attack: 0.16, length: 0.7 });
    [[1661, 0.02, 0.05], [2217, 0.016, 0.13], [2794, 0.012, 0.21], [3520, 0.008, 0.29]].forEach(([hz, gain, delay]) =>
      tone(ctx, out, settled + delay, { from: hz * vary, gain, attack: 0.06, length: 0.75 }));
  }
  if (events & UMBRA_LATCH) {
    // Heavy glass doors: a low knock, then a dark silver bell.
    const at = settled + 0.05;
    rustle(ctx, out, at, { sweep: [420, 260], filter: "lowpass", q: 0.8, gain: 0.3, attack: 0.004, length: 0.12 });
    [[138.6, 0.17, 1.5], [207.7, 0.09, 1.3], [329.6, 0.05, 1.1], [622.3, 0.028, 0.9], [1108.7, 0.012, 0.6]].forEach(([hz, gain, length]) =>
      tone(ctx, out, at + 0.02, { from: hz, gain, attack: 0.01, length }));
  }
  if (events & PORTAL_WARP) {
    // Through the glass: a rush of air that turns inside out, and a chord of thin crystal that climbs after it.
    const at = events & BEAD_ROLL && !(events & STEP) ? roll + ROLL * 0.6 : now + 0.09;
    rustle(ctx, out, at, { sweep: [600, 4800, 1500], q: 1.1, gain: 0.15, attack: 0.09, length: 0.34 });
    tone(ctx, out, at, { from: 330 * vary, to: 990 * vary, gain: 0.07, attack: 0.05, length: 0.26 });
    [[880, 0.04, 0.05], [1318.5, 0.034, 0.1], [1760, 0.028, 0.15], [2637, 0.02, 0.2], [3951, 0.01, 0.25]].forEach(([hz, gain, delay]) => {
      tone(ctx, out, at + delay, { from: hz * 0.97, to: hz, gain, attack: 0.02, length: 0.85 });
      tone(ctx, out, at + delay, { from: hz * 1.006, gain: gain * 0.5, attack: 0.03, length: 0.7 });
    });
  }
  if (events & CHAR_SWAP) {
    // Two small silver pings, a fifth apart.
    [[1396.9, 0], [2093, 0.075]].forEach(([hz, delay]) =>
      [[1, 0.06, 0.42], [2.76, 0.022, 0.24], [5.4, 0.007, 0.12]].forEach(([ratio, gain, length]) =>
        tone(ctx, out, now + delay, { from: hz * ratio, gain, attack: 0.002, length })));
  }
  if (events & UNDO) {
    tone(ctx, out, now, { from: 520 * vary, to: 300, type: "triangle", gain: 0.08, length: 0.08 });
  }
  if (events & WIN) {
    [293.66, 369.99, 440, 587.33].forEach((hz, i) => {
      const at = now + ARRIVED + i * 0.07;
      tone(ctx, out, at, { from: hz, type: "triangle", gain: 0.085, attack: 0.008, length: 1.7 });
      tone(ctx, out, at, { from: hz * 2, gain: 0.02, attack: 0.008, length: 0.8 });
    });
  }
}

/** Sound for the page. Browsers allow audio only after a gesture, so nothing exists until `unlock`. */
export class Foley {
  #ctx = null;
  #out = null;
  muted = false;

  unlock() {
    if (!this.#ctx) {
      this.#ctx = new AudioContext();
      this.#out = this.#ctx.createGain();
      this.#out.gain.value = this.muted ? 0 : 1;
      this.#out.connect(this.#ctx.destination);
    }
    // Also wakes audio that the browser paused in the background.
    if (this.#ctx.state !== "running") this.#ctx.resume().catch(() => {});
  }

  setMuted(muted) {
    this.muted = muted;
    this.#out?.gain.setTargetAtTime(muted ? 0 : 1, this.#ctx.currentTime, 0.015);
  }

  play(events) {
    if (events && this.#ctx && !this.muted) playEvents(this.#ctx, this.#out, events);
  }
}
