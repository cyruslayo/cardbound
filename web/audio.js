// Tabletop sounds, and the coast outside with its music, all synthesised on the spot. Blood decides what happened on a card; this
// only gives it a voice.

// Event bits, matching core/game.blood.
export const STEP = 1, BUMP = 2, SPIN = 4, FLIP = 8, GATE_UNLOCK = 16, UNDO = 32, WIN = 64,
  BEAD_ROLL = 128, GILDED_LATCH = 256, FOLD = 512, GLASS = 1024, KEY_PICKUP = 2048, TABLE_SLIDE = 4096,
  MIST_PART = 8192, UMBRA_LATCH = 16384, SPLASH = 32768, SKIFF_DRIFT = 65536,
  PORTAL_WARP = 131072, CHAR_SWAP = 262144, SECRET_WIN = 524288;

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
  if (events & SECRET_WIN) {
    // The Ancient Obelisk: a deep bell struck far below, an open chord that swells up out of it, and a slow glitter over that.
    const at = now + ARRIVED;
    [[73.42, 0.2, 5.2], [110, 0.12, 4.6], [174.61, 0.05, 3.4], [277.18, 0.022, 2.4]].forEach(([hz, gain, length]) => tone(ctx, out, at, { from: hz, gain, attack: 0.012, length }));
    [146.83, 220, 329.63, 349.23, 493.88].forEach((hz, i) => {
      for (const drift of [0.997, 1.003]) tone(ctx, out, at + 0.12 + i * 0.16, { from: hz * drift, type: "triangle", gain: 0.042, attack: 0.5, length: 4.4 - i * 0.3 });
    });
    [1174.66, 1479.98, 1760, 2349.32, 2959.96].forEach((hz, i) => tone(ctx, out, at + 0.9 + i * 0.23, { from: hz, gain: 0.02, attack: 0.02, length: 1.9 }));
    rustle(ctx, out, at, { sweep: [300, 1600, 500], q: 0.6, gain: 0.07, attack: 0.9, length: 3 });
  } else if (events & WIN) {
    [293.66, 369.99, 440, 587.33].forEach((hz, i) => {
      const at = now + ARRIVED + i * 0.07;
      tone(ctx, out, at, { from: hz, type: "triangle", gain: 0.085, attack: 0.008, length: 1.7 });
      tone(ctx, out, at, { from: hz * 2, gain: 0.02, attack: 0.008, length: 0.8 });
    });
  }
}

// ---- The coast, and its music ----

const midi = (note) => 440 * 2 ** ((note - 69) / 12);
/** D Dorian without its half steps, from the D below middle C, and what the pad plays under it, a chord every twelve seconds. */
const HARP = [50, 53, 55, 57, 60, 62, 65, 67, 69, 72, 74], CHORDS = [[38, 45, 53, 57], [41, 48, 53, 60], [36, 43, 52, 60], [43, 50, 55, 59]];
/** By dawn the coast has gone over to D major: wide chords of the major ninth, and a harp that keeps to the open notes of them. */
const DAWN_HARP = [50, 54, 57, 59, 62, 64, 66, 69, 71, 74, 76], DAWN_CHORDS = [[38, 45, 54, 61, 64], [43, 50, 59, 66, 69], [38, 45, 57, 61, 64], [45, 52, 61, 68, 71]];
const CHORD = 12, THEME = [[0, 62], [1.5, 65], [2.25, 67], [3, 69], [4.5, 72], [6, 69], [7.5, 67], [8.25, 65], [9, 64], [10.5, 62]];

/** Six seconds of pink noise, by Paul Kellet's filter, whose end runs into its beginning. */
function pinkNoise(ctx) {
  const rate = ctx.sampleRate, count = rate * 6, fade = rate, buffer = ctx.createBuffer(1, count, rate), data = buffer.getChannelData(0), raw = new Float32Array(count + fade);
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < raw.length; i++) {
    const white = Math.random() * 2 - 1;
    a = 0.99765 * a + white * 0.099046;
    b = 0.963 * b + white * 0.2965164;
    c = 0.57 * c + white * 1.0526913;
    raw[i] = (a + b + c + white * 0.1848) * 0.12;
  }
  for (let i = 0; i < count; i++) {
    const t = i / fade;
    data[i] = t < 1 ? raw[i] * Math.sqrt(t) + raw[count + i] * Math.sqrt(1 - t) : raw[i];
  }
  return buffer;
}

/**
 * Surf, the hum of the observatory's hearth, and a harp that never plays the same thing twice. `spirit` is how far the Atlas has
 * come alive: 0 a harp alone, 1 a warm pad under it, 2 or 3 glass bells above, 4 the theme of the awakened Lighthouse,
 * and 5 the Golden Dawn: long major ninths and sea bells over a calm morning surf.
 * All of it is planned a little ahead of time by `plan`, so that it can also be rendered without a loudspeaker.
 */
export class Soundscape {
  #ctx;
  #out;
  #echo;
  #surf;
  #hiss;
  #at = { swell: 0, note: 0, chord: 0, bell: 0 };
  #chord = 0;
  #last = 5;
  spirit = 0;

  constructor(ctx, out, begin = ctx.currentTime) {
    this.#ctx = ctx;
    const ceiling = ctx.createBiquadFilter(), trim = ctx.createGain();
    ceiling.type = "lowpass";
    ceiling.frequency.value = 2200;
    ceiling.Q.value = 0.55;
    trim.gain.value = 0.32;
    ceiling.connect(trim).connect(out);
    this.#out = ceiling;
    const filter = (type, frequency) => {
      const made = ctx.createBiquadFilter();
      made.type = type;
      made.frequency.value = frequency;
      made.Q.value = 0.5;
      return made;
    };
    const level = (value) => { const g = ctx.createGain(); g.gain.value = value; return g; };
    // A dark echo gives the harp a room to ring in.
    const delay = ctx.createDelay(1), again = level(0.36), dull = filter("lowpass", 1500);
    this.#echo = level(0.42);
    delay.delayTime.value = 0.43;
    this.#echo.connect(delay).connect(dull).connect(ceiling);
    dull.connect(again).connect(delay);

    const noise = pinkNoise(ctx), sea = (type, frequency, gain, from) => {
      const source = ctx.createBufferSource(), loud = level(gain);
      source.buffer = noise;
      source.loop = true;
      source.connect(filter(type, frequency)).connect(loud).connect(ceiling);
      source.start(begin, from);
      return loud;
    };
    this.#surf = sea("lowpass", 420, 0.035, 0);
    this.#hiss = sea("bandpass", 1700, 0.0018, 3);
    // The hearth: a low fifth that breathes, just above what one can hear.
    const hum = level(0.014), warm = filter("lowpass", 210), breath = ctx.createOscillator(), depth = level(0.004);
    for (const hz of [73.42, 73.7, 110.1]) {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = hz;
      osc.connect(warm);
      osc.start(begin);
    }
    breath.frequency.value = 0.09;
    breath.connect(depth).connect(hum.gain);
    breath.start(begin);
    warm.connect(hum).connect(ceiling);
    this.#at = { swell: begin + 0.5, note: begin + 2, chord: begin + 1, bell: begin + 6 };
  }

  /** Plans everything that begins before `until`. */
  plan(until) {
    const at = this.#at;
    // After a pause, go on from now and not from all that was missed.
    for (const key in at) if (at[key] < until - 4) at[key] = until - 0.5;
    while (at.swell < until) {
      const calm = this.spirit >= 5, long = (calm ? 11 : 8) + Math.random() * 4, high = (0.10 + Math.random() * 0.05) * (calm ? 0.62 : 1);
      this.#surf.gain.setTargetAtTime(high, at.swell, long * 0.16);
      this.#surf.gain.setTargetAtTime(0.035, at.swell + long * 0.42, long * 0.2);
      // The wave breaks as it is highest, and hisses back down the shingle.
      this.#hiss.gain.setTargetAtTime(high * 0.16, at.swell + long * 0.3, long * 0.07);
      this.#hiss.gain.setTargetAtTime(0.002, at.swell + long * 0.5, long * 0.15);
      at.swell += long;
    }
    while (at.chord < until) {
      const chords = this.spirit >= 5 ? DAWN_CHORDS : CHORDS;
      if (this.spirit >= 1) this.#pad(at.chord, chords[this.#chord % chords.length]);
      if (this.spirit === 4 && this.#chord % 2 === 0) for (const [beat, note] of THEME) this.#pluck(at.chord + beat, note + 12, 0.055);
      this.#chord++;
      at.chord += CHORD;
    }
    while (at.note < until) {
      // It wanders by small steps, and now and then lets a second string ring with the first.
      this.#last = Math.min(Math.max(this.#last + Math.floor(Math.random() * 5) - 2, 0), HARP.length - 1);
      const harp = this.spirit >= 5 ? DAWN_HARP : HARP;
      this.#pluck(at.note, harp[this.#last], 0.075);
      if (Math.random() < 0.3) this.#pluck(at.note + 0.19, harp[Math.min(this.#last + 2, HARP.length - 1)], 0.05);
      at.note += (this.spirit >= 4 ? 2.4 : 2.8) + Math.random() * 2.6;
    }
    while (at.bell < until) {
      if (this.spirit >= 5) this.#seaBell(at.bell, DAWN_HARP[4 + Math.floor(Math.random() * 6)] + 12);
      else if (this.spirit >= 2) this.#bell(at.bell, HARP[5 + Math.floor(Math.random() * 6)] + 24);
      at.bell += (this.spirit >= 3 ? 3.5 : 5.5) + Math.random() * 4;
    }
  }

  #pluck(at, note, gain) {
    const hz = midi(note), soft = gain * 0.65;
    for (const out of [this.#out, this.#echo]) {
      tone(this.#ctx, out, at, { from: hz, type: "triangle", gain: soft, attack: 0.014, length: 2.6 });
      tone(this.#ctx, out, at, { from: hz * 2.003, gain: soft * 0.22, attack: 0.016, length: 1.1 });
    }
    rustle(this.#ctx, this.#out, at, { sweep: [Math.min(hz * 2.4, 1500)], q: 1.8, gain: soft * 0.14, attack: 0.012, length: 0.045 });
  }

  #bell(at, note) {
    for (const [ratio, gain, length] of [[1, 0.008, 3.4], [2.76, 0.0028, 1.7], [5.4, 0.0008, 0.8]]) tone(this.#ctx, this.#echo, at, { from: midi(note) * ratio, gain, attack: 0.016, length });
  }

  /** A bell on a buoy, far out: a soft strike with the uneven overtones of cast bronze, rocked once more by the swell. */
  #seaBell(at, note) {
    for (const [delay, loud] of [[0, 1], [0.9 + Math.random() * 0.5, 0.4]]) {
      for (const [ratio, gain, length] of [[0.5, 0.006, 4.2], [1, 0.01, 3.8], [1.19, 0.0045, 2.9], [2, 0.0035, 2.2], [2.74, 0.0018, 1.5]]) {
        tone(this.#ctx, this.#echo, at + delay, { from: midi(note) * ratio, gain: gain * loud, attack: 0.02, length });
      }
    }
  }

  #pad(at, chord) {
    const ctx = this.#ctx, soft = ctx.createBiquadFilter(), swell = ctx.createGain(), dawn = this.spirit >= 5, loud = dawn ? 0.017 : this.spirit >= 4 ? 0.02 : 0.012;
    soft.type = "lowpass";
    soft.frequency.value = dawn ? 1150 : this.spirit >= 4 ? 900 : 560;
    swell.gain.setValueAtTime(0, at);
    swell.gain.linearRampToValueAtTime(loud, at + 3.5);
    swell.gain.setValueAtTime(loud, at + CHORD - 1.5);
    swell.gain.linearRampToValueAtTime(0, at + CHORD + 2.5);
    soft.connect(swell).connect(this.#out);
    for (const note of chord) {
      for (const cents of [-5, 5]) {
        const osc = ctx.createOscillator();
        osc.type = "sawtooth";
        osc.frequency.value = midi(note + 12);
        osc.detune.value = cents;
        osc.connect(soft);
        osc.start(at);
        osc.stop(at + CHORD + 2.6);
      }
    }
  }
}

/** Sound for the page. Browsers allow audio only after a gesture, so nothing exists until `unlock`. */
export class Foley {
  #ctx = null;
  #out = null;
  #limiter = null;
  #effects = null;
  #coast = null;
  #scape = null;
  #spirit = 0;
  #land = 0;
  #sheet = 0;
  #lastBeamStrike = 0;
  #deep = false;
  muted = false;
  mode = "full";
  #voice;
  #Scape;
  /** `voice` plays events, and `Scape` is what sounds all the time: those of the classic table, unless told otherwise. */
  constructor(voice = playEvents, Scape = Soundscape) {
    this.#voice = voice;
    this.#Scape = Scape;
  }

  /** How loud the tabletop, and the sea and its music are, from 0 to 1. */
  balance = { effects: 1, coast: 0.42 };

  unlock() {
    if (!this.#ctx) {
      const ctx = (this.#ctx = new AudioContext()), gain = (value, to) => {
        const node = ctx.createGain();
        node.gain.value = value;
        node.connect(to);
        return node;
      };
      const limiter = (this.#limiter = ctx.createDynamicsCompressor());
      limiter.threshold.value = -3;
      limiter.knee.value = 6;
      limiter.ratio.value = 8;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.08;
      limiter.connect(ctx.destination);
      this.#out = gain(this.mode === "muted" ? 0 : 1, limiter);
      this.#effects = gain(this.balance.effects, this.#out);
      this.#coast = gain(0, this.#out);
      this.#scape = new this.#Scape(ctx, this.#coast);
      this.#scape.spirit = this.#spirit;
      if ("land" in this.#scape) this.#scape.land = this.#land;
      if ("sheet" in this.#scape) this.#scape.sheet = this.#sheet;
      if (this.#deep) this.#scape.deepen?.(true);
      // It comes in slowly, as if a window had been opened.
      if (this.mode === "full") this.#coast.gain.setTargetAtTime(this.balance.coast, ctx.currentTime + 0.3, 2.2);
      const plan = () => ctx.state === "running" && this.mode === "full" && this.#scape.plan(ctx.currentTime + 1.6);
      plan();
      setInterval(plan, 500);
      document.addEventListener("visibilitychange", () => (document.hidden ? ctx.suspend() : ctx.resume()).catch(() => {}));
    }
    // Also wakes audio that the browser paused in the background.
    if (this.#ctx.state !== "running" && !document.hidden) this.#ctx.resume().catch(() => {});
  }

  setMode(mode) {
    if (!["full", "foley", "muted"].includes(mode)) return;
    this.mode = mode;
    this.muted = mode === "muted";
    if (!this.#ctx) return;
    const now = this.#ctx.currentTime;
    this.#out.gain.setTargetAtTime(mode === "muted" ? 0 : 1, now, 0.015);
    this.#coast.gain.cancelScheduledValues(now);
    this.#coast.gain.setTargetAtTime(mode === "full" ? this.balance.coast : 0, now, mode === "full" ? 0.15 : 0.04);
  }

  setMuted(muted) {
    this.setMode(muted ? "muted" : "full");
  }

  setBalance(balance) {
    this.balance = { ...this.balance, ...balance };
    this.#effects?.gain.setTargetAtTime(this.balance.effects, this.#ctx.currentTime, 0.05);
    if (!this.#coast) return;
    this.#coast.gain.cancelScheduledValues(this.#ctx.currentTime);
    this.#coast.gain.setTargetAtTime(this.mode === "full" ? this.balance.coast : 0, this.#ctx.currentTime, 0.1);
  }

  /** How far the Atlas has come alive, from 0 to 5. */
  setSpirit(spirit) {
    this.#spirit = spirit;
    if (this.#scape) this.#scape.spirit = spirit;
  }

  /** Sets the active cardinal land (0 Citadel, 1 Canyons, 2 Archipelago, 3 Shoals) for subtle musical color. */
  setLand(land) {
    const next = Math.max(0, Math.min(3, Math.floor(Number(land) || 0)));
    this.#land = next;
    if (this.#scape && "land" in this.#scape) this.#scape.land = next;
  }

  /** Sets the active Atlas sheet (0 Obverse, 1 Reverse) for subtle twilight voicing. */
  setSheet(sheet) {
    const next = sheet ? 1 : 0;
    this.#sheet = next;
    if (this.#scape && "sheet" in this.#scape) this.#scape.sheet = next;
  }

  /** Crisp tactile parchment-fold sweep for Book-Turn (~450 ms, <= 2200 Hz). */
  playPageTurn() {
    if (!this.#ctx || this.muted) return;
    playPageTurn(this.#ctx, ceilingOf(this.#ctx, this.#effects), this.#ctx.currentTime);
  }

  /** Taut paper-snap when Book-Turn is blocked by Void/Water on the opposite sheet. */
  playPageSnap() {
    if (!this.#ctx || this.muted) return;
    playPageSnap(this.#ctx, ceilingOf(this.#ctx, this.#effects), this.#ctx.currentTime);
  }

  play(events, opts = undefined) {
    if (events && this.#ctx && !this.muted) this.#voice(this.#ctx, this.#effects, events, this.#ctx.currentTime, opts);
  }

  /** Something comes to rest where all can see it: "plate", "land", "brake", "dredge" or "stack", with how much weight there is behind it. */
  thud(kind, energy = 1) {
    if (this.#ctx && !this.muted) playThud(this.#ctx, this.#effects, kind, energy, this.#ctx.currentTime);
  }
  /** One more thing has followed from a single turn: the first, the second, and so on up the scale. */
  chain(step) {
    if (this.#ctx && !this.muted) playChain(this.#ctx, this.#effects, step, this.#ctx.currentTime);
  }
  /** A room was done in no more moves than it needs. */
  mastered() {
    if (this.#ctx && !this.muted) playMastered(this.#ctx, this.#effects, this.#ctx.currentTime);
  }
  /** The last hall is freed and the whole Atlas is mended: the music steps back for as long as the chords of it take to settle. */
  mended() {
    if (!this.#ctx || this.muted) return;
    const now = this.#ctx.currentTime;
    playMended(this.#ctx, this.#effects, now);
    if (this.mode !== "full" || !this.#coast) return;
    this.#coast.gain.cancelScheduledValues(now);
    this.#coast.gain.setTargetAtTime(this.balance.coast * 0.18, now, 0.3);
    this.#coast.gain.setTargetAtTime(this.balance.coast, now + MENDED_LONG - 2.5, 1.2);
  }
  /** Something has opened, and the music warms for a moment. */
  warm() { if (this.#ctx && this.mode === "full") this.#scape.warm?.(this.#ctx.currentTime); }
  /** Both flaps lie on one another, and a low fifth sounds under the music for as long as they do. */
  setDeep(deep) {
    if (deep === this.#deep) return;
    this.#deep = deep;
    this.#scape?.deepen?.(deep);
  }

  /** Emits a soft, debounced crystal strike when a beam newly illuminates a wall, gate, mirror, or seal. */
  beamStrike() {
    if (!this.#ctx || this.muted) return;
    const now = performance.now();
    if (now - this.#lastBeamStrike < 180) return;
    this.#lastBeamStrike = now;
    playBeamStrike(this.#ctx, ceilingOf(this.#ctx, this.#effects), this.#ctx.currentTime);
  }

  /** Plays a restrained signature chime for a companion or narrator micro-moment. */
  speak(speaker) {
    if (!this.#ctx || this.muted) return;
    playSpeakerChime(this.#ctx, ceilingOf(this.#ctx, this.#effects), speaker, this.#ctx.currentTime);
  }

  /** Plays a single distant resonant bell tone when the Paper Citadel Belfry stands upright (State 0 -> State 1). */
  distantBell() {
    if (!this.#ctx || this.muted) return;
    playDistantBell(this.#ctx, ceilingOf(this.#ctx, this.#effects), this.#ctx.currentTime);
  }
}

// ---- The Folded Atlas ----

// Event bits, matching core/folded_game.blood and core/torus_game.blood.
export const DEEDS = { STEP: 1, BUMP: 2, PUSH: 4, HEAVE: 8, PHASE: 16, LAUNCH: 32, FOLD: 64, PINNED: 128, SWAP: 256, UNDO: 512, RESET: 1024, WIN: 2048, GILDED: 4096, CRIMSON: 8192, UMBRAL: 16384, MIST: 32768, SPLASH: 65536, SAIL: 131072, REFLECT: 262144, ECHO: 524288, ECHO_GONE: 1048576, DULL: 2097152, VOICE: 4194304, UNVEIL: 8388608, ARRIVE: 16777216, UNSEAL: 33554432,
  // An Ancient Obelisk is claimed. The world says so by itself, and room_play.js for a room.
  CLAIM: 67108864,
  // These two are the shell's own: down into a star, and up over the map.
  DIVE: 134217728, RISE: 268435456,
  // Together with WIN: the Cartographer claimed an Ancient Obelisk (disjoint from ECHO on bit 19).
  SECRET_WIN: 536870912,
  // Book-Turn across Obverse and Reverse sheets (bit 30).
  FLIP_SHEET: 1073741824 };

/** Tactile parchment page-turn sweep (~450 ms), strictly under the 2200 Hz warm ceiling. */
export function playPageTurn(ctx, out, now = ctx.currentTime) {
  rustle(ctx, out, now, { sweep: [380, 1480, 620], filter: "bandpass", q: 0.72, gain: 0.24, attack: 0.04, length: 0.34 });
  rustle(ctx, out, now + 0.14, { sweep: [1850, 740], filter: "lowpass", q: 0.65, gain: 0.18, attack: 0.03, length: 0.24 });
  tone(ctx, out, now + 0.32, { from: 146.8, to: 108, type: "triangle", gain: 0.09, attack: 0.014, length: 0.16 });
  tone(ctx, out, now + 0.32, { from: 440, type: "sine", gain: 0.022, attack: 0.018, length: 0.28 });
}

/** Taut paper-snap when Book-Turn is refused over open sky/water on the opposite sheet. */
export function playPageSnap(ctx, out, now = ctx.currentTime) {
  rustle(ctx, out, now, { sweep: [1650, 620], filter: "lowpass", q: 0.85, gain: 0.22, attack: 0.012, length: 0.09 });
  tone(ctx, out, now, { from: 210, to: 132, type: "triangle", gain: 0.11, attack: 0.012, length: 0.11 });
}

/** Soft crystal tone when a player move causes a beam to newly strike a wall, gate, mirror, or seal (<= 2200 Hz). */
export function playBeamStrike(ctx, out, now = ctx.currentTime) {
  tone(ctx, out, now + 0.04, { from: 880, type: "sine", gain: 0.042, attack: 0.012, length: 0.28 });
  tone(ctx, out, now + 0.04, { from: 1318.5, type: "sine", gain: 0.022, attack: 0.014, length: 0.22 });
  tone(ctx, out, now + 0.04, { from: 1760, type: "sine", gain: 0.009, attack: 0.016, length: 0.16 });
}

/** Subtle signature chime for micro-moment speakers, strictly under the 2200 Hz warm ceiling. */
export function playSpeakerChime(ctx, out, speaker, now = ctx.currentTime) {
  if (speaker === "mason") {
    tone(ctx, out, now, { from: 146.8, type: "triangle", gain: 0.052, attack: 0.014, length: 0.34 });
    tone(ctx, out, now + 0.01, { from: 220, type: "sine", gain: 0.024, attack: 0.016, length: 0.28 });
  } else if (speaker === "wraith") {
    tone(ctx, out, now, { from: 1318.5, type: "sine", gain: 0.024, attack: 0.018, length: 0.42 });
    tone(ctx, out, now + 0.04, { from: 1975.5, type: "sine", gain: 0.014, attack: 0.02, length: 0.38 });
  } else if (speaker === "echo") {
    tone(ctx, out, now, { from: 659.3, type: "sine", gain: 0.028, attack: 0.014, length: 0.32 });
    tone(ctx, out, now, { from: 987.8, type: "sine", gain: 0.015, attack: 0.016, length: 0.28 });
    tone(ctx, out, now + 0.095, { from: 659.3, type: "sine", gain: 0.014, attack: 0.014, length: 0.3 });
  } else if (speaker === "orin") {
    tone(ctx, out, now, { from: 293.7, type: "sine", gain: 0.036, attack: 0.02, length: 0.48 });
    tone(ctx, out, now + 0.05, { from: 440, type: "sine", gain: 0.02, attack: 0.022, length: 0.42 });
  } else {
    // Vesper: warm parchment reed/pluck
    tone(ctx, out, now, { from: 587.3, type: "triangle", gain: 0.04, attack: 0.012, length: 0.32 });
    tone(ctx, out, now + 0.015, { from: 880, type: "sine", gain: 0.018, attack: 0.014, length: 0.26 });
  }
}

/** Distant cast-bronze bell toll for the mending Paper Citadel Belfry (<= 2200 Hz). */
export function playDistantBell(ctx, out, now = ctx.currentTime) {
  [[293.66, 0.062, 3.8], [587.33, 0.028, 2.8], [880.0, 0.014, 1.9], [1174.66, 0.008, 1.2]].forEach(([hz, gain, length]) =>
    tone(ctx, out, now + 0.08, { from: hz, type: "sine", gain, attack: 0.022, length }));
}

const ceilings = new WeakMap();
/** Everything on the islands is heard through paper and warm air: nothing much above 2200 Hz gets through. One for each place that sound goes to. */
export function ceilingOf(ctx, out) {
  if (!ceilings.has(out)) {
    const stages = [0.518, 0.707, 1.932].map((q) => {
      const own = ctx.createBiquadFilter();
      own.type = "lowpass";
      own.frequency.value = 1950;
      // For a lowpass, Web Audio takes its Q in decibels.
      own.Q.value = 20 * Math.log10(q);
      return own;
    });
    stages.reduce((from, to) => from.connect(to)).connect(out);
    ceilings.set(out, stages[0]);
  }
  return ceilings.get(out);
}
/** No hand does the same thing twice: up to 4 % of pitch, 6 % of colour, and 8 ms. Chimes are never put out of tune. */
const human = () => ({ vary: 0.96 + Math.random() * 0.08, fvary: 0.94 + Math.random() * 0.12, late: Math.random() * 0.008 });

/** Things that come to rest, heard when they are seen to. */
export function playThud(ctx, out, kind, energy = 1, now = ctx.currentTime) {
  out = ceilingOf(ctx, out);
  const { vary, fvary, late } = human(), at = now + late, far = Math.min(energy, 6);
  if (kind === "plate") {
    tone(ctx, out, at, { from: 168 * vary, to: 92, gain: 0.16, attack: 0.003, length: 0.1 });
    tone(ctx, out, at + 0.03, { from: 330 * vary, to: 262, type: "triangle", gain: 0.05, attack: 0.003, length: 0.12 });
  } else if (kind === "land") {
    tone(ctx, out, at, { from: 128 * vary, to: 54, gain: 0.12 + 0.03 * far, attack: 0.003, length: 0.11 + 0.02 * far });
    rustle(ctx, out, at, { sweep: [(520 + 60 * far) * fvary, 240], filter: "lowpass", gain: 0.12 + 0.02 * far, length: 0.12 });
  } else if (kind === "brake") {
    rustle(ctx, out, at, { sweep: [900 * fvary, 1400 * fvary, 420], q: 0.7, gain: 0.2, attack: 0.01, length: 0.3 });
    tone(ctx, out, at, { from: 232 * vary, to: 142, type: "triangle", gain: 0.14, attack: 0.003, length: 0.08 });
    for (const i of [0, 1, 2]) tone(ctx, out, at + 0.1 + i * 0.06 + Math.random() * 0.02, { from: 420 + i * 120, to: 720 + i * 160, gain: 0.028, attack: 0.006, length: 0.06 });
  } else if (kind === "dredge") {
    rustle(ctx, out, at, { sweep: [240, 1500 * fvary, 500], q: 0.5, gain: 0.4, attack: 0.03, length: 0.42 });
    tone(ctx, out, at, { from: 74 * vary, to: 46, type: "triangle", gain: 0.26, attack: 0.012, length: 0.28 });
    for (let i = 0; i < 5; i++) tone(ctx, out, at + 0.14 + i * 0.055 + Math.random() * 0.03, { from: 360 + i * 95, to: 640 + i * 120, gain: 0.036, attack: 0.006, length: 0.06 });
  } else if (kind === "stack") {
    tone(ctx, out, at, { from: 72 * vary, to: 36, gain: 0.3, attack: 0.004, length: 0.36 });
    rustle(ctx, out, at, { sweep: [620 * fvary, 220], filter: "lowpass", gain: 0.2, length: 0.2 });
  }
}

const RUNGS = [587.3, 659.3, 784, 880, 987.8, 1174.7, 1318.5];
/** One thing leads to the next: a glass chime for each, up five notes that always agree. */
export function playChain(ctx, out, step, now = ctx.currentTime) {
  out = ceilingOf(ctx, out);
  const hz = RUNGS[Math.min(step, RUNGS.length) - 1], full = Math.min(1 + 0.1 * step, 1.5);
  tone(ctx, out, now, { from: hz, gain: 0.05 * full, attack: 0.006, length: 0.7 });
  tone(ctx, out, now, { from: hz / 2, type: "triangle", gain: 0.03 * full, attack: 0.008, length: 0.5 });
  if (step > 2) tone(ctx, out, now + 0.012, { from: hz * 1.5, gain: 0.012 * full, attack: 0.01, length: 0.55 });
}

/** In as few moves as it takes: over the chime of any solved room, gold leaf that settles on a wide chord. */
export function playMastered(ctx, out, now = ctx.currentTime) {
  out = ceilingOf(ctx, out);
  [[98, 0.09], [146.8, 0.06], [196, 0.045]].forEach(([hz, gain]) => tone(ctx, out, now + 0.3, { from: hz, type: "triangle", gain, attack: 0.05, length: 2.6 }));
  [587.3, 784, 987.8, 1174.7, 1568, 1174.7, 1568, 1760].forEach((hz, i) => {
    tone(ctx, out, now + 0.34 + i * 0.075, { from: hz, gain: 0.046 - i * 0.003, attack: 0.008, length: 1.7 });
    tone(ctx, out, now + 0.34 + i * 0.075, { from: hz / 2, type: "triangle", gain: 0.022, attack: 0.01, length: 1.1 });
  });
  rustle(ctx, out, now + 0.34, { sweep: [900, 1900, 1200], q: 1.6, gain: 0.03, attack: 0.3, length: 1.1 });
}

/** How long the chords of the finale take to die away, in seconds. */
export const MENDED_LONG = 9.5;
/** Both sheets hold as one: from G with its ninth, by way of an open A, home to a wide D with its major seventh and ninth, which blooms in fifths from the bass up. */
export function playMended(ctx, out, now = ctx.currentTime) {
  out = ceilingOf(ctx, out);
  const chord = (at, notes, gain, attack, length, apart) => notes.forEach((hz, i) => {
    tone(ctx, out, at + i * apart, { from: hz, type: "triangle", gain: gain * (1 - i * 0.075), attack, length: length - i * apart });
    tone(ctx, out, at + i * apart, { from: hz * 1.0016, gain: gain * 0.45 * (1 - i * 0.075), attack: attack * 1.3, length: length - i * apart });
  });
  chord(now + 0.05, [98, 146.8, 246.9, 293.7, 440], 0.058, 0.18, 2.2, 0.05);
  chord(now + 1.25, [110, 164.8, 220, 293.7, 493.9], 0.058, 0.18, 2.2, 0.05);
  chord(now + 2.5, [73.4, 110, 146.8, 220, 277.2, 329.6, 440], 0.074, 0.32, 6.8, 0.09);
  // Fifths that open over it, one from the last.
  [587.3, 880, 659.3, 987.8, 1108.7, 1318.5].forEach((hz, i) => {
    tone(ctx, out, now + 2.95 + i * 0.26, { from: hz, gain: 0.034 - i * 0.003, attack: 0.03, length: 4.6 - i * 0.2 });
  });
  rustle(ctx, out, now + 2.4, { sweep: [320, 900, 420], q: 0.7, gain: 0.026, attack: 1.1, length: 4.2 });
}

/** The sounds of the sunlit islands, for one input's events. `opts` tells who did it and with how much weight: { wraith, foldB, stones, stacked }. */
export function playFolded(ctx, out, events, now = ctx.currentTime, opts = {}) {
  out = ceilingOf(ctx, out);
  const { vary, fvary, late } = human(), E = DEEDS, { stones = 1, stacked = false } = opts ?? {};
  now += late;
  const ring = (at, notes, attack = 0.008) => { for (const [from, gain, length] of notes) tone(ctx, out, at, { from, gain, attack, length }); };
  if (events & E.STEP && !(events & (E.PUSH | E.HEAVE))) {
    if (opts && opts.wraith) {
      // Silent-footed Glass Wraith: airy breath of glass whisper (<= 2200 Hz, zero booted footsteps).
      rustle(ctx, out, now, { sweep: [1550 * fvary, 1950 * fvary], q: 2.8, gain: 0.048, attack: 0.014, length: 0.095 });
      tone(ctx, out, now, { from: 1174.7 * vary, to: 1318.5 * vary, type: "sine", gain: 0.018, attack: 0.016, length: 0.14 });
      tone(ctx, out, now + 0.01, { from: 1760 * vary, type: "sine", gain: 0.009, attack: 0.018, length: 0.12 });
    } else {
      rustle(ctx, out, now, { sweep: [1450 * fvary], q: 1.2 * (0.96 + Math.random() * 0.08), gain: 0.16, attack: 0.004, length: 0.042 });
      tone(ctx, out, now, { from: 260 * vary, to: 170 * vary, gain: 0.12, attack: 0.004, length: 0.062 });
    }
  }
  if (events & E.PUSH) {
    rustle(ctx, out, now, { sweep: [320 * fvary, 560 * fvary, 300 * fvary], q: 0.8, gain: 0.34, attack: 0.02, length: 0.16 });
    tone(ctx, out, now + 0.11, { from: 120 * vary, to: 74 * vary, gain: 0.2, attack: 0.006, length: 0.09 });
  }
  if (events & E.HEAVE) {
    // The Mason: stone grinding on stone, a groan of iron, and each block of the chain settling against the next.
    const mass = Math.min(Math.max(stones, 1), 3), heavy = 0.7 + 0.15 * mass, low = 1.06 - 0.06 * mass;
    rustle(ctx, out, now, { sweep: [130 * low * fvary, 260 * low * fvary, 150 * low], q: 0.7, gain: 0.75 * heavy, attack: 0.04, length: 0.27 });
    rustle(ctx, out, now + 0.02, { sweep: [700 * fvary, 1100 * fvary, 620 * fvary], q: 1.4, gain: 0.12 * heavy, attack: 0.04, length: 0.22 });
    tone(ctx, out, now, { from: 62 * vary * low, to: 48 * low, type: "triangle", gain: 0.3 * heavy, attack: 0.02, length: 0.26 });
    for (const [delay, gain] of [[0.15, 0.24], [0.19, 0.15], [0.225, 0.09]].slice(0, mass + 1)) tone(ctx, out, now + delay, { from: 150 * vary, to: 70, gain, attack: 0.002, length: 0.08 });
  }
  if (events & E.BUMP) {
    tone(ctx, out, now, { from: 104 * vary, to: 62, gain: 0.26, attack: 0.006, length: 0.13 });
    rustle(ctx, out, now, { sweep: [300], filter: "lowpass", gain: 0.15, length: 0.07 });
  }
  if (events & E.PHASE) {
    // Stepping into bathed stone: a hum of three close notes that beat against each other.
    for (const [hz, gain] of [[174.6, 0.075], [176.2, 0.075], [261.6, 0.045], [349.2, 0.03], [351.4, 0.022]]) tone(ctx, out, now, { from: hz, gain, attack: 0.12, length: 0.95 });
    rustle(ctx, out, now, { sweep: [900, 2600, 1100], q: 3, gain: 0.045, attack: 0.15, length: 0.7 });
  }
  if (events & E.LAUNCH) {
    const at = now + 0.09;
    rustle(ctx, out, at, { sweep: [380, 3200, 900], q: 0.9, gain: 0.32, attack: 0.05, length: 0.42 });
    tone(ctx, out, at, { from: 190 * vary, to: 760 * vary, gain: 0.1, attack: 0.03, length: 0.3 });
    tone(ctx, out, at, { from: 285 * vary, to: 1140 * vary, type: "triangle", gain: 0.045, attack: 0.05, length: 0.32 });
    tone(ctx, out, at + 0.36, { from: 130, to: 70, gain: 0.2, attack: 0.003, length: 0.1 });
  }
  if (events & E.FOLD) {
    // A whole quarter of an island turns over and lands. Flap B uses a subtle lower pitch (~0.88x).
    const pitch = (opts && opts.foldB ? 0.88 : 1.0) * (stacked ? 0.92 : 1) * fvary;
    rustle(ctx, out, now, { sweep: [160 * pitch, 420 * pitch, 200 * pitch], q: 0.6, gain: 0.5, attack: 0.15, length: 0.6 });
    rustle(ctx, out, now + 0.05, { sweep: [900 * pitch, 2100 * pitch, 700 * pitch], q: 0.8, gain: 0.09, attack: 0.2, length: 0.5 });
    tone(ctx, out, now + 0.57, { from: 96 * pitch, to: 44 * pitch, gain: 0.5, attack: 0.004, length: 0.3 });
    rustle(ctx, out, now + 0.57, { sweep: [900 * pitch, 300 * pitch], filter: "lowpass", gain: 0.34, attack: 0.003, length: 0.16 });
    const note = opts && opts.foldB ? 0.88 : 1;
    ring(now + 0.6, [[523.3 * note, 0.03, 0.9], [784 * note, 0.022, 0.8]]);
  }
  if (events & E.PINNED) {
    playPageSnap(ctx, out, now);
  }
  if (events & E.SWAP) ring(now, [[1046.5, 0.05, 0.4], [1568, 0.03, 0.34], [2093, 0.012, 0.2]]);
  if (events & E.UNDO) tone(ctx, out, now, { from: 520 * vary, to: 330 * fvary, type: "triangle", gain: 0.075, attack: 0.005, length: 0.08 });
  if (events & E.RESET) rustle(ctx, out, now, { sweep: [2200, 700], q: 0.8, gain: 0.12, attack: 0.03, length: 0.24 });
  if (events & E.SPLASH) {
    // A boulder skips: each touch is a slap, a burst of spray, and a drop's rising note, closer and softer, until it goes under.
    const at = now + 0.16;
    for (const [i, delay] of [0, 0.12, 0.225].entries()) {
      const soft = 1 - i * 0.24;
      rustle(ctx, out, at + delay, { sweep: [2600 * vary, 900], q: 0.6, gain: 0.26 * soft, attack: 0.003, length: 0.13 });
      tone(ctx, out, at + delay, { from: 210 * vary * (1 + i * 0.14), to: 120, gain: 0.2 * soft, attack: 0.002, length: 0.07 });
      tone(ctx, out, at + delay + 0.03, { from: 520 * vary * (1 + i * 0.16), to: 980 * (1 + i * 0.16), gain: 0.05 * soft, attack: 0.006, length: 0.09 });
    }
    rustle(ctx, out, at + 0.34, { sweep: [900, 260], filter: "lowpass", gain: 0.36, attack: 0.02, length: 0.34 });
    for (let i = 0; i < 4; i++) tone(ctx, out, at + 0.46 + i * 0.075 + Math.random() * 0.02, { from: 300 + i * 90, to: 560 + i * 130, gain: 0.045 - i * 0.008, attack: 0.008, length: 0.07 });
  }
  if (events & E.SAIL) {
    // Water that parts round wooden logs, a creak of rope, and a knock as they come to rest.
    rustle(ctx, out, now, { sweep: [420, 1050, 700, 380], q: 0.7, gain: 0.26, attack: 0.12, length: 0.85 });
    rustle(ctx, out, now + 0.06, { sweep: [2400, 3400, 2000], q: 1.1, gain: 0.05, attack: 0.2, length: 0.7 });
    tone(ctx, out, now + 0.05, { from: 148 * vary, to: 172 * vary, type: "triangle", gain: 0.05, attack: 0.05, length: 0.22 });
    tone(ctx, out, now + 0.42, { from: 166 * vary, to: 139 * vary, type: "triangle", gain: 0.04, attack: 0.05, length: 0.24 });
    for (const [delay, gain] of [[0.7, 0.13], [0.77, 0.07]]) tone(ctx, out, now + delay, { from: 236 * vary, to: 150, type: "triangle", gain, attack: 0.002, length: 0.07 });
  }
  if (events & E.REFLECT) {
    // Through the glass: a chime that climbs to the pane, and answers itself from the far side.
    const notes = [1174.7, 1568, 1975.5, 2349.3];
    notes.forEach((hz, i) => ring(now + i * 0.042, [[hz, 0.05 - i * 0.006, 0.7], [hz * 2.76, 0.01, 0.28]], 0.002));
    [...notes].reverse().forEach((hz, i) => ring(now + 0.21 + i * 0.05, [[hz / 2, 0.034 - i * 0.004, 0.95]], 0.004));
    rustle(ctx, out, now + 0.03, { sweep: [4200, 8200, 5200], q: 2.2, gain: 0.045, attack: 0.1, length: 0.42 });
  }
  // An Echo hums: pairs of notes so close that they swell and fade against each other.
  if (events & E.ECHO) {
    for (const [hz, gain, delay] of [[293.7, 0.06, 0], [295.6, 0.06, 0], [440, 0.04, 0.08], [442.7, 0.036, 0.08], [880, 0.016, 0.16], [884.4, 0.014, 0.16]]) tone(ctx, out, now + delay, { from: hz, gain, attack: 0.18, length: 1.7 });
    ring(now + 0.05, [[1760, 0.02, 0.8]]);
  }
  if (events & E.ECHO_GONE) {
    for (const [hz, gain] of [[442.7, 0.045], [440, 0.045], [295.6, 0.03]]) tone(ctx, out, now, { from: hz, to: hz * 0.75, gain, attack: 0.03, length: 0.55 });
    rustle(ctx, out, now, { sweep: [3600, 1200], q: 1.6, gain: 0.035, attack: 0.06, length: 0.4 });
  }
  if (events & E.DULL) {
    tone(ctx, out, now, { from: 740 * vary, to: 700, type: "triangle", gain: 0.045, attack: 0.002, length: 0.07 });
    rustle(ctx, out, now, { sweep: [1800, 900], q: 1.5, gain: 0.05, length: 0.06 });
  }
  const settled = now + (events & E.FOLD ? 0.62 : events & E.LAUNCH ? 0.4 : 0.14);
  if (events & E.GILDED) {
    tone(ctx, out, settled, { from: 330, to: 200, type: "triangle", gain: 0.16, attack: 0.002, length: 0.1 });
    ring(settled + 0.05, [[587.3, 0.06, 0.8], [880, 0.036, 0.7], [1760, 0.012, 0.4]]);
  }
  if (events & E.CRIMSON) {
    // The Crimson Gate shimmers: a fast, thin tremble of high notes.
    for (let i = 0; i < 7; i++) tone(ctx, out, settled + i * 0.05, { from: [1318.5, 1661.2, 1975.5][i % 3] * (1 + i * 0.004), gain: 0.034 - i * 0.003, attack: 0.008, length: 0.34 });
    rustle(ctx, out, settled, { sweep: [5200, 7400, 4200], q: 2.4, gain: 0.05, attack: 0.05, length: 0.5 });
  }
  if (events & E.UMBRAL) ring(settled, [[138.6, 0.15, 1.3], [207.7, 0.08, 1.1], [329.6, 0.045, 0.9], [622.3, 0.022, 0.7]], 0.01);
  if (events & E.MIST) rustle(ctx, out, settled, { sweep: [700, 2400, 900], q: 0.5, gain: 0.11, attack: 0.16, length: 0.7 });
  if (events & E.VOICE) {
    // A shell held to the ear: the sea in it, and over that its own low note with every harmonic that a shell has.
    rustle(ctx, out, now, { sweep: [420, 900, 520, 760, 380], q: 0.8, gain: 0.07, attack: 0.5, length: 3.2 });
    [1, 2, 3, 4, 5, 6.02, 8.05].forEach((k, i) => tone(ctx, out, now + 0.05 + i * 0.085, { from: 146.8 * k, gain: 0.075 / (1 + i * 0.75), attack: 0.16 + i * 0.03, length: 3.1 - i * 0.24 }));
    ring(now + 0.75, [[1174.7, 0.014, 1.6], [1761, 0.009, 1.3]], 0.05);
  }
  if (events & E.ARRIVE) ring(now + 0.06, [[1318.5, 0.022, 0.7], [1975.5, 0.012, 0.6]], 0.01);
  if (events & E.UNVEIL) {
    rustle(ctx, out, now, { sweep: [240, 900, 2600, 700], q: 0.5, gain: 0.13, attack: 0.9, length: 2.8 });
    [196, 293.7, 392, 587.3, 784].forEach((hz, i) => tone(ctx, out, now + i * 0.22, { from: hz, gain: 0.05 - i * 0.005, attack: 0.35, length: 2.8 }));
  }
  if (events & E.UNSEAL) [293.7, 370, 440, 587.3, 740, 880, 1174.7].forEach((hz, i) => ring(now + 0.3 + i * 0.12, [[hz, 0.05 - i * 0.004, 1.9], [hz * 2.01, 0.014, 0.9]], 0.01));
  if (events & E.DIVE) {
    rustle(ctx, out, now, { sweep: [500, 2400, 700], q: 0.6, gain: 0.12, attack: 0.16, length: 0.46 });
    ring(now + 0.1, [[587.3, 0.03, 0.8], [880, 0.024, 0.9], [1174.7, 0.014, 0.9]], 0.02);
  }
  if (events & E.RISE) rustle(ctx, out, now, { sweep: [380, 1300, 800], q: 0.5, gain: 0.10, attack: 0.18, length: 0.55 });
  if (events & (E.CLAIM | E.SECRET_WIN)) {
    // Something very old wakes: a deep glass bell, and its overtones one by one, in a scale that nothing else here uses.
    for (const [hz, gain] of [[92.5, 0.13], [185, 0.09], [186.3, 0.07]]) tone(ctx, out, now + 0.1, { from: hz, gain, attack: 0.03, length: 3.2 });
    [370, 554.4, 698.5, 830.6, 1108.7, 1396.9, 1661.2].forEach((hz, i) => ring(now + 0.18 + i * 0.13, [[hz, 0.06 - i * 0.005, 2.2], [hz * 2.76, 0.011, 0.8]], 0.004));
    rustle(ctx, out, now + 0.1, { sweep: [3200, 7800, 4600], q: 2.2, gain: 0.04, attack: 0.5, length: 1.8 });
  }
  if ((events & E.WIN) && !(events & E.SECRET_WIN)) {
    [392, 493.9, 587.3, 784, 987.8].forEach((hz, i) => {
      tone(ctx, out, now + 0.16 + i * 0.085, { from: hz, type: "triangle", gain: 0.085, attack: 0.005, length: 1.8 });
      tone(ctx, out, now + 0.16 + i * 0.085, { from: hz * 2, gain: 0.022, attack: 0.005, length: 0.9 });
    });
  }
}

/** Broken chords of G major with open strings ringing through, from the bass up, a bar of four beats each. */
const BARS = [[43, 50, 55, 59, 62, 67], [40, 47, 55, 59, 64, 67], [48, 52, 55, 62, 64, 67], [50, 57, 62, 64, 66, 69]];
/** Unfolded Dawn: warm D major-ninth voicings staying strictly within the 2200 Hz ceiling. */
const MEADOW_DAWN_BARS = [[50, 57, 61, 64, 66, 69], [43, 50, 57, 59, 64, 66], [47, 54, 57, 61, 64, 66], [45, 52, 57, 61, 64, 69]];
/** Reverse twilight-vellum voicing: D minor-9th / inverted underside picking, <= 2200 Hz. */
const MEADOW_REV_BARS = [[50, 53, 57, 60, 64, 69], [46, 53, 57, 62, 65, 69], [43, 50, 53, 58, 62, 67], [45, 52, 55, 60, 64, 69]];
const PICKING = [0, 3, 2, 4, 5, 3, 4, 2], MELODY = [71, 74, 76, 79, 78, 74, 71, 69];
const REV_PICKING = [5, 2, 4, 1, 3, 0, 2, 4];
const DAWN_MELODY = [69, 73, 74, 76, 78, 74, 73, 69];

/** Morning on an island: a soft breeze, and a guitar that picks slowly, with a harp now and then high above it.
 *  When `spirit >= 5` (Unfolded Dawn), shifts gently into serene warm major-ninth voicings and a soft dawn drone.
 *  When `sheet === 1` (Reverse), shifts into a twilight inverted minor-9th voicing under the 2200 Hz ceiling. */
export class Meadow {
  #ctx;
  #out;
  #echo;
  #at;
  #beat = 0;
  #dawnAt = 0;
  #low = null;
  #warmed = -9;
  spirit = 0;
  land = 0;
  sheet = 0;

  constructor(ctx, out, begin = ctx.currentTime) {
    this.#ctx = ctx;
    const ceiling = ctx.createBiquadFilter();
    ceiling.type = "lowpass";
    ceiling.frequency.value = 2200;
    ceiling.Q.value = 0.55;
    ceiling.connect(out);
    this.#out = ceiling;
    const delay = ctx.createDelay(1), again = ctx.createGain(), dull = ctx.createBiquadFilter();
    this.#echo = ctx.createGain();
    this.#echo.gain.value = 0.32;
    delay.delayTime.value = 0.37;
    again.gain.value = 0.32;
    dull.type = "lowpass";
    dull.frequency.value = 1800;
    this.#echo.connect(delay).connect(dull).connect(ceiling);
    dull.connect(again).connect(delay);
    const wind = ctx.createBufferSource(), band = ctx.createBiquadFilter(), loud = ctx.createGain(), slow = ctx.createOscillator(), depth = ctx.createGain();
    wind.buffer = pinkNoise(ctx);
    wind.loop = true;
    band.type = "lowpass";
    band.frequency.value = 540;
    loud.gain.value = 0.022;
    slow.frequency.value = 0.07;
    depth.gain.value = 0.01;
    slow.connect(depth).connect(loud.gain);
    wind.connect(band).connect(loud).connect(ceiling);
    wind.start(begin);
    slow.start(begin);
    this.#at = begin + 1.2;
    this.#dawnAt = begin + 1.0;
  }

  /** Something has opened: a few high strings, one after another, as when the sun comes out. */
  warm(now) {
    if (now - this.#warmed < 0.6) return;
    this.#warmed = now;
    [69, 74, 78, 81].forEach((note, i) => this.#harp(now + 0.12 + i * 0.13, this.sheet === 1 && note === 78 ? 77 : note, 0.022 - i * 0.003));
  }

  /** A low D and the A over it, for as long as both flaps lie on one another. It comes slowly, and goes slower still. */
  deepen(deep) {
    const ctx = this.#ctx, now = ctx.currentTime;
    if (deep && !this.#low) {
      const level = ctx.createGain(), soft = ctx.createBiquadFilter();
      level.gain.value = 0.0001;
      soft.type = "lowpass";
      soft.frequency.value = 420;
      soft.connect(level).connect(this.#out);
      const voices = [[38, 0.6, -3], [38, 0.6, 3], [45, 0.42, 2], [57, 0.12, -2]].map(([note, share, cents]) => {
        const osc = ctx.createOscillator(), own = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.value = midi(note);
        osc.detune.value = cents;
        own.gain.value = share;
        osc.connect(own).connect(soft);
        osc.start(now);
        return osc;
      });
      this.#low = { level, voices };
      level.gain.setTargetAtTime(0.045, now, 0.7);
    } else if (!deep && this.#low) {
      const { level, voices } = this.#low;
      this.#low = null;
      level.gain.cancelScheduledValues(now);
      level.gain.setTargetAtTime(0.0001, now, 0.9);
      for (const osc of voices) osc.stop(now + 7);
    }
  }

  /** Plans everything that begins before `until`. */
  plan(until) {
    const rev = this.sheet === 1, dawn = !rev && this.spirit >= 5, sp = Math.max(0, Math.min(5, Math.floor(this.spirit))), land = this.land;
    if (this.#at < until - 4) this.#at = until - 0.5;
    if (this.#dawnAt < until - 14) this.#dawnAt = until - 0.5;
    while (this.#at < until) {
      const bar = Math.floor(this.#beat / 8), step = this.#beat % 8, set = rev ? MEADOW_REV_BARS : dawn ? MEADOW_DAWN_BARS : BARS, chord = set[bar % set.length], push = Math.random() * 0.018;
      // Sparse rests at low spirit; breathes fuller as stars awaken.
      if (bar % 10 < (sp === 0 ? 6 : 8)) {
        const pick = rev ? REV_PICKING : PICKING;
        const note = chord[pick[step]];
        const baseGain = step === 0 ? 0.058 : 0.036 + Math.random() * 0.010;
        // Scale density gently by spirit level while keeping the warm ambient RMS ceiling intact.
        if (sp >= 1 || step % 2 === 0) this.#string(this.#at + push, note, baseGain * (0.90 + sp * 0.025), land);
        if (sp >= 1 && step === 0) this.#root(this.#at + push, chord[0] - 12, land);
        if (sp >= 3 && step === 4) this.#harp(this.#at + push, note + 12, land === 2 ? 0.024 : 0.016);
        const tune = dawn ? DAWN_MELODY : MELODY;
        if (!rev && sp >= 2 && bar % 2 === 1 && step % 4 === 2 && Math.random() < (0.45 + sp * 0.08)) this.#harp(this.#at + push, tune[(bar * 3 + step) % tune.length], land === 2 ? 0.030 : 0.024);
      }
      this.#beat++;
      this.#at += rev ? 0.54 : dawn ? 0.50 : 0.44;
    }
    if (rev || dawn || sp >= 4) {
      while (this.#dawnAt < until) {
        const chord = (rev ? MEADOW_REV_BARS : dawn ? MEADOW_DAWN_BARS : BARS)[Math.floor(this.#beat / 16) % 4];
        this.#dawnPad(this.#dawnAt, chord.slice(0, dawn ? 5 : 4), rev ? 0.0034 : dawn ? 0.0040 : 0.0030);
        this.#dawnAt += 10.5;
      }
    }
  }

  /** A gentle, warm harmonic bed for late progression & Unfolded Dawn, staying strictly under the 2200 Hz ceiling. */
  #dawnPad(at, chord, peak = 0.011) {
    const ctx = this.#ctx, soft = ctx.createBiquadFilter(), swell = ctx.createGain();
    soft.type = "lowpass";
    soft.frequency.value = 920;
    soft.Q.value = 0.5;
    swell.gain.setValueAtTime(0.0001, at);
    swell.gain.linearRampToValueAtTime(peak, at + 3.2);
    swell.gain.setValueAtTime(peak, at + 7.5);
    swell.gain.linearRampToValueAtTime(0.0001, at + 11.5);
    soft.connect(swell).connect(this.#out);
    for (const note of chord) {
      for (const cents of [-4, 4]) {
        const osc = ctx.createOscillator();
        osc.type = "triangle";
        osc.frequency.value = midi(note);
        osc.detune.value = cents;
        osc.connect(soft);
        osc.start(at);
        osc.stop(at + 11.7);
      }
    }
  }

  /** Subtle bass/cello swell undertone on bar downbeats (especially warm in Tiderunner Shoals). */
  #root(at, note, land) {
    const hz = midi(note);
    const gain = land === 3 ? 0.028 : 0.014;
    const len = land === 3 ? 2.9 : 1.9;
    tone(this.#ctx, this.#out, at, { from: hz, type: "triangle", gain, attack: land === 3 ? 0.14 : 0.04, length: len });
    if (land === 3) tone(this.#ctx, this.#echo, at, { from: hz * 1.5, type: "sine", gain: 0.008, attack: 0.2, length: 2.4 });
  }

  /** A plucked string colored softly by the active cardinal land (all strictly <= 2200 Hz). */
  #string(at, note, gain, land = 0) {
    const hz = midi(note);
    if (land === 1) {
      // Prism Canyons: hollow sunlit fifths / warm marimba woodiness.
      for (const out of [this.#out, this.#echo]) {
        tone(this.#ctx, out, at, { from: hz, type: "triangle", gain: gain * 0.9, attack: 0.012, length: 1.5 });
        tone(this.#ctx, out, at, { from: hz * 1.498, type: "sine", gain: gain * 0.26, attack: 0.014, length: 0.9 });
      }
      rustle(this.#ctx, this.#out, at, { sweep: [Math.min(hz * 2.0, 1200)], q: 2.4, gain: gain * 0.1, attack: 0.012, length: 0.035 });
      return;
    }
    if (land === 2) {
      // Mirror Archipelago: glassy crystalline bell harmonics.
      for (const out of [this.#out, this.#echo]) {
        tone(this.#ctx, out, at, { from: hz, type: "sine", gain: gain * 0.85, attack: 0.014, length: 2.4 });
        if (hz * 2.002 <= 2150) tone(this.#ctx, out, at, { from: hz * 2.002, type: "sine", gain: gain * 0.34, attack: 0.016, length: 1.6 });
        if (hz * 2.76 <= 2150) tone(this.#ctx, out, at, { from: hz * 2.76, type: "sine", gain: gain * 0.11, attack: 0.018, length: 1.1 });
      }
      return;
    }
    // Paper Citadel (0) and Tiderunner Shoals (3): warm nylon harp/lute foundation.
    for (const out of [this.#out, this.#echo]) for (const [ratio, share, length] of [[1, 1, 2.1], [2.002, 0.36, 1.2], [3.006, 0.16, 0.7], [4.01, 0.06, 0.4]]) if (hz * ratio <= 2200) tone(this.#ctx, out, at, { from: hz * ratio, gain: gain * share, attack: 0.014, length });
    rustle(this.#ctx, this.#out, at, { sweep: [Math.min(hz * 2.5, 1600)], q: 2, gain: gain * 0.14, attack: 0.012, length: 0.04 });
  }

  #harp(at, note, gain = 0.025) {
    const hz = midi(note);
    for (const out of [this.#out, this.#echo]) tone(this.#ctx, out, at, { from: hz, type: "triangle", gain, attack: 0.015, length: 2.4 });
  }
}
