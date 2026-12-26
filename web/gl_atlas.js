// The Sunken Atlas: a sea chart on the walnut table, with an island for each shrine and the Cartographer who walks between
// them. It poses itself into the same lists that a Scene does, and is drawn instead of one, so that it costs a shrine nothing.

import { identity, mix, multiply, nod, scale, smooth, translate, turn } from "./gl_math.js";
import { Builder, METAL, PLAIN, linear } from "./gl_meshes.js";

export const SEA_EDGE = 3.42, SEA_LEVEL = 0.03;
const RIM = 3.62, OUT = 2.38, WAVE = 0.05;

/** The islands, by the ids of their shrines. `stand` is where the Cartographer waits, and `lamp` how high its fire burns. */
export const ISLES = [
  { key: "hearth", at: [0, 0], wide: 0.98, high: 0.2, stand: [0.4, 0.5], landmark: "lighthouse", spot: [-0.06, -0.2], size: 1.42, lamp: 0.738, colours: ["#8a6a3e", "#c79a55", "#e0bf7e"] },
  { key: "spire", at: [0, -OUT], wide: 0.74, high: 0.2, stand: [0.4, 0.3], landmark: "spire_monument", spot: [-0.08, -0.08], size: 1.12, lamp: 0.36, colours: ["#a08c68", "#d6c7a0", "#efe4c6"] },
  { key: "belfry", at: [-OUT, 0], wide: 0.74, high: 0.18, stand: [0.4, 0.34], landmark: "belfry_tower", spot: [-0.08, -0.08], size: 1.1, lamp: 0.372, colours: ["#2f3350", "#4a4f72", "#666b90"] },
  { key: "lock", at: [OUT, 0], wide: 0.76, high: 0.14, stand: [-0.42, 0.34], landmark: "tidal_gate", spot: [0.08, -0.08], size: 1.12, lamp: 0.482, colours: ["#1b3a50", "#2d5d78", "#4b86a0"] },
  { key: "foundry", at: [0, OUT], wide: 0.76, high: 0.15, stand: [0.44, 0.22], landmark: "foundry_anvil", spot: [0, 0], size: 1.1, colours: ["#2e2622", "#4a3c33", "#63503f"] },
];
/** The four waters between the islands, numbered on from the islands, and which two Beacons calm each. A cairn rises there. */
export const CONFLUENCES = [[1, -1], [-1, -1], [1, 1], [-1, 1]].map(([x, z]) => [x * 1.72, z * 1.72]);
export const CALMED_BY = { 5: [1, 3], 6: [1, 2], 7: [3, 4], 8: [2, 4] };
/** The Lighthouse is a place of its own, though it stands on the Hearth: the brass door at its foot is the last shrine. */
export const LIGHTHOUSE = 9, OUTER = [1, 2, 3, 4], OBELISKS = [0, 4];
const FIRST_SEA = 5, CAIRN = 1.12;
/** Every place one can go to, by the id of its shrine: where it is, how far it reaches, and where the Cartographer waits there. */
export const NODES = [
  ...ISLES,
  ...CONFLUENCES.map((at) => ({ at, wide: 0.44, high: 0, stand: [-0.46 * Math.sign(at[0]), 0.24], size: 0.85 })),
  { at: ISLES[0].spot, wide: 0.36, high: ISLES[0].high, stand: [-0.4, 0.4], size: 1.5 },
];
/** The inked lanes from each place to its neighbours, and what each bends towards on its way. */
const LANES = [
  [0, 1, [1.12, -0.85]], [0, 2, [-0.9, 0.86]], [0, 3, [1.15, 0.78]], [0, 4, [0.78, 1.55]], [0, LIGHTHOUSE, [0.0, 0.56]],
  [1, 5, [0.95, -1.75]], [3, 5, [1.3, -0.35]], [1, 6, [-0.5, -1.6]], [2, 6, [-1.3, -0.35]],
  [3, 7, [1.4, 1.05]], [4, 7, [0.95, 2.35]], [2, 8, [-1.4, 1.05]], [4, 8, [-0.4, 3.2]],
];
const SPEED = 2.7; // Rooms a second.
const GOLDEN = [...linear("#ffb845"), 1], ASLEEP = [...linear("#4c4438"), 1], EMBER = [1, 0.62, 0.24], GLOW = [1, 0.42, 0.09], MOLTEN = [1, 0.3, 0.05], VIOLET = [0.62, 0.4, 1, 1];
/** How long the Golden Dawn takes to come, and what it does to the light. */
const DAWN_MS = 1800, DAWN_MOOD = [1.62, 1.12, 0.74], FOUNDRY = 4;

const standAt = (id) => NODES[id].at.map((n, i) => n + NODES[id].stand[i]);
const laneOf = (a, b) => LANES.findIndex(([from, to]) => (from === a && to === b) || (from === b && to === a));
/** A point on a lane, with `t` 0 at the place named first. */
function lanePoint(lane, t) {
  const [a, b, bend] = LANES[lane], from = standAt(a), to = standAt(b), u = 1 - t;
  return [0, 1].map((i) => u * u * from[i] + 2 * u * t * bend[i] + t * t * to[i]);
}
const lengths = LANES.map((_, lane) => {
  let sum = 0;
  for (let i = 0, last = lanePoint(lane, 0); i < 24; i++) {
    const next = lanePoint(lane, (i + 1) / 24);
    sum += Math.hypot(next[0] - last[0], next[1] - last[1]);
    last = next;
  }
  return sum;
});

/** What lies open to the Cartographer, given which Beacons are lit and which obelisks are claimed: a yes or no for each place. */
export function openPlaces(lit, claimed) {
  return NODES.map((_, id) => id < FIRST_SEA || (id === LIGHTHOUSE ? OUTER.every((k) => lit[k]) && OBELISKS.some((k) => claimed[k]) : CALMED_BY[id].every((k) => lit[k])));
}

/** The shortest way between two places over lanes that are open, as { way: the places to come by, long }, or null. */
function chart(from, to, open) {
  const best = new Map([[from, { way: [], long: 0 }]]), left = new Set([from]);
  while (left.size) {
    const here = [...left].reduce((a, b) => (best.get(a).long <= best.get(b).long ? a : b));
    if (here === to) return best.get(to);
    left.delete(here);
    LANES.forEach(([a, b], lane) => {
      const next = a === here ? b : b === here ? a : null;
      if (next === null || !open[next]) return;
      const { way, long } = best.get(here), far = long + lengths[lane];
      if (far >= (best.get(next)?.long ?? Infinity)) return;
      best.set(next, { way: [...way, next], long: far });
      left.add(next);
    });
  }
  return null;
}

/** An uneven coast: a ring of points that the same number always draws the same way. */
function coast(seed, radius, ragged = 0.1, count = 26) {
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2, r = radius * (1 + ragged * (0.55 * Math.sin(a * 3 + seed) + 0.3 * Math.sin(a * 5 + seed * 2.3) + 0.35 * Math.sin(a * 8 + seed * 4.1)));
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
}

/** Everything on the chart that never changes, as one mesh. */
function sculptLand() {
  const b = new Builder();
  // The frame: a brass compass rose let into the table.
  b.paint("#a67c37", METAL).ring(SEA_EDGE - 0.02, RIM, 0, 0.075, 72);
  b.paint("#2c1a10", PLAIN).ring(3.5, 3.535, 0.07, 0.079, 72);
  for (let i = 0; i < 16; i++) {
    const major = i % 4 === 0, minor = i % 2 === 0, long = major ? 0.46 : minor ? 0.27 : 0.12, half = major ? 0.17 : minor ? 0.12 : 0.045;
    b.at(turn((i / 16) * Math.PI * 2), () => {
      // Each point is cut in two, one side polished and one dark.
      b.paint("#c7974a", METAL).raise([[0, -RIM - long], [half, -RIM + 0.02], [0, -RIM + 0.02]], 0, 0.045, { bevel: 0.008 });
      b.paint("#5b3c1c", METAL).raise([[0, -RIM - long], [0, -RIM + 0.02], [-half, -RIM + 0.02]], 0, 0.045, { bevel: 0.008 });
    });
  }
  for (const [id, { at: [x, z], wide, high, stand, colours: [low, middle, top] }] of ISLES.entries()) {
    b.at(translate(x, 0, z), () => {
      b.paint(low).raise(coast(id * 1.7 + 0.4, wide), 0, high * 0.42, { bevel: 0.03 });
      b.paint(middle).raise(coast(id * 1.7 + 0.9, wide * 0.87), high * 0.4, high * 0.74, { bevel: 0.026 });
      b.paint(top).raise(coast(id * 1.7 + 1.2, wide * 0.75, 0.07), high * 0.72, high, { bevel: 0.02 });
      // Rocks off the coast.
      for (let i = 0; i < 5; i++) {
        const a = id * 2.1 + i * 1.37, r = wide * (1.06 + 0.1 * Math.sin(i * 5.3 + id)), size = 0.035 + 0.03 * Math.abs(Math.sin(i * 3.1 + id));
        b.paint(i % 2 ? low : middle).at(translate(Math.cos(a) * r, 0, Math.sin(a) * r), () => b.lathe([[size * 1.3, 0], [size, size * 1.1], [0, size * 1.8]], 5, true));
      }
      // A landing for the Cartographer, with a jetty into the lane.
      b.paint("#7a5532").at(translate(stand[0], high, stand[1]), () => b.lathe([[0.17, -0.02], [0.17, 0.012], [0.155, 0.02], [0, 0.02]], 14, true));
      const toLane = id === 0 ? 0.5 : Math.atan2(...[1, 0].map((i) => lanePoint(laneOf(0, id), 0.8)[i] - standAt(id)[i]));
      b.at(multiply(translate(stand[0], 0, stand[1]), turn(toLane)), () => {
        for (let i = 0; i < 5; i++) b.paint(i % 2 ? "#8a6239" : "#74502d").box(0.14 + i * 0.088, 0.212 + i * 0.088, high * 0.72 - i * 0.014, high * 0.86 - i * 0.014, -0.085, 0.085);
        for (const side of [-1, 1]) b.paint("#4c331d").box(0.52, 0.56, 0, high * 0.95, side * 0.1 - 0.018, side * 0.1 + 0.018);
      });
    });
  }
  // Two lamp posts on the Hearth's harbour. They, and not the Lighthouse, are what its Beacon lights.
  for (const [x, , z] of HARBOUR) {
    b.paint("#5b4326", METAL).at(translate(x, ISLES[0].high, z), () => b.lathe([[0.05, 0], [0.05, 0.02], [0.016, 0.035], [0.013, 0.24], [0.045, 0.255], [0, 0.255]], 8, true));
    b.paint("#b58a40", METAL).at(translate(x, ISLES[0].high, z), () => b.lathe([[0.056, 0.335], [0.03, 0.36], [0, 0.385]], 8, true));
  }
  // The Lighthouse's own court on the Hearth: a ring of brass let into the ground round its foot, and a step before its door.
  const [lx, lz] = ISLES[0].spot;
  b.paint("#a67c37", METAL).at(translate(lx, 0, lz), () => b.ring(COURT - 0.022, COURT, ISLES[0].high - 0.01, ISLES[0].high + 0.014, 40));
  b.paint("#6d6a62").box(lx - 0.13, lx + 0.13, ISLES[0].high - 0.01, ISLES[0].high + 0.04, lz + 0.34, lz + 0.46, 0.012);
  // The lanes between the islands, as brass dashes laid on the water. Those over the Confluence Waters come up with their cairns.
  LANES.forEach(([from, to], lane) => { if (from < FIRST_SEA && to < FIRST_SEA) dash(b, lane); });
  return b;
}
/** Lays the dashes of a lane, wherever that is over water. */
function dash(b, lane) {
  const dashes = Math.round(lengths[lane] / 0.17), aground = ([x, z]) => NODES.some(({ at, wide }) => Math.hypot(x - at[0], z - at[1]) < wide * 1.08);
  for (let i = 0; i < dashes; i++) {
    const p = lanePoint(lane, (i + 0.25) / dashes), q = lanePoint(lane, (i + 0.75) / dashes);
    if (aground(p) || aground(q)) continue;
    const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
    b.paint("#e3b158", METAL, 0.12).at(multiply(translate(p[0], 0, p[1]), turn(Math.atan2(q[1] - p[1], q[0] - p[0]))), () => b.box(0, long, SEA_LEVEL, SEA_LEVEL + 0.014, -0.014, 0.014));
  }
}
/** The two lanes to one of the Confluence Waters, as a mesh of their own. */
function sculptLanes(id) {
  const b = new Builder();
  LANES.forEach(([, to], lane) => { if (to === id) dash(b, lane); });
  return b;
}
/** The coals that never quite go out at the foot of the Foundry's anvil, and the gold that runs down from them once its Beacon is lit. */
function sculptCoals() {
  const b = new Builder();
  b.paint("#ffffff");
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = 0.05 + 0.022 * i;
    b.at(translate(Math.cos(a) * r, 0, Math.sin(a) * r * 0.55), () => b.lathe([[0.036, 0], [0.03, 0.025 + 0.012 * Math.sin(i * 5)], [0, 0.045]], 5, true));
  }
  return b;
}
/** The Lighthouse's door: two leaves of brass with a seal over the gap. It stands on y = 0 and looks towards the player. */
function sculptDoor() {
  const b = new Builder();
  for (const side of [-1, 1]) {
    b.paint("#b8893f", METAL).box(side < 0 ? -0.068 : 0.004, side < 0 ? -0.004 : 0.068, 0, 0.2, -0.012, 0.012, 0.004);
    b.paint("#5b3c1c", METAL).box(side < 0 ? -0.058 : 0.014, side < 0 ? -0.014 : 0.058, 0.02, 0.085, 0.01, 0.017);
  }
  b.paint("#e9c06a", METAL).at(multiply(translate(0, 0.12, 0.014), nod(Math.PI / 2)), () => b.lathe([[0.034, 0], [0.03, 0.012], [0, 0.014]], 12, true));
  return b;
}
const COURT = 0.47;
const HARBOUR = [[0.62, 0.2, 0.3], [0.12, 0.2, 0.66]];
const CROSS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

export class Atlas {
  #parts;
  #land;
  #ember;
  #coals;
  #door;
  #lanes;
  #eased = new Map();
  items = [];
  waters = [];
  portals = [];
  beams = [];
  veils = [];
  sparks = [];
  corners = [];
  moon = null;
  lamp = null;
  /** Evening over the chart, so that its fires tell. */
  dusk = 0.3;
  raised = 0;
  mood = [1, 1, 1];
  mat = [RIM, RIM];
  sheet = identity();
  isles = new Float32Array(20);
  /** The fog: where each bank lies, how wide and thick it is, and how far it has parted and how high it reaches. The islands' come first. */
  banks = new Float32Array(32);
  parting = new Float32Array(16);
  /** Whether any fog is left on the chart. */
  foggy = true;
  /** The cairns of the four waters: how far each has risen, and how bright it burns. */
  risen = new Float32Array(4);
  burning = new Float32Array(4);
  /** How far the Golden Dawn has come, from 0 to 1. */
  dawn = 0;
  /** Whether to wait with whatever is new, because nobody can see it yet. */
  held = false;
  /** Whether nothing that casts a shadow has moved for a while. */
  steady = false;
  #rest = 0;
  ring = [0, 0, 1, 0];
  sweep = [1, 0, 0];
  /** What the player has done: whether each place is open, was visited and has its Beacon lit, whether the Lighthouse is awake, and whether it is dawn. */
  progress = { visited: [], lit: [], claimed: [], open: NODES.map((_, id) => id < FIRST_SEA), awake: false, dawn: false };
  /** The island the Cartographer is on, or last left. */
  at = 0;
  hover = null;
  still = false;
  #legs = []; // The places still to come by, in order.
  #leg = null; // { from, to, t }
  #figure = { yaw: Math.PI, afloat: 0, last: null };

  constructor(parts, upload) {
    this.#parts = parts;
    this.#land = upload(sculptLand());
    const glass = new Builder();
    glass.paint("#ffffff").lathe([[0.03, 0.255], [0.042, 0.295], [0.034, 0.335]], 8);
    this.#ember = upload(glass);
    this.#coals = upload(sculptCoals());
    this.#door = upload(sculptDoor());
    this.#lanes = CONFLUENCES.map((_, i) => upload(sculptLanes(FIRST_SEA + i)));
  }

  get moving() { return this.#leg !== null; }
  /** Where the Cartographer is going, or is. */
  get heading() { return this.#legs.at(-1) ?? this.#leg?.to ?? this.at; }

  /** Puts the Cartographer straight on an island, with everything as the progress has it and nothing still on its way there. */
  land(id) {
    this.dawn = this.progress.dawn ? 1 : 0;
    this.#eased.clear();
    this.at = id;
    this.#leg = null;
    this.#legs = [];
    this.#rest = 0;
    this.#figure.last = null;
    this.#figure.yaw = Math.PI;
  }

  /** Sends the Cartographer to a shrine, by the shortest way over the lanes that are open, from wherever that is now. */
  go(id) {
    const { open } = this.progress, leg = this.#leg;
    if (!leg) this.#legs = chart(this.at, id, open)?.way ?? [];
    else {
      // On a lane one can go on, or turn round if that is shorter.
      const long = lengths[laneOf(leg.from, leg.to)], on = chart(leg.to, id, open), back = chart(leg.from, id, open);
      if (!on || !back) return;
      if (back.long + long * leg.t < on.long + long * (1 - leg.t)) {
        this.#leg = { from: leg.to, to: leg.from, t: 1 - leg.t };
        this.#legs = back.way;
      } else this.#legs = on.way;
    }
    this.#next();
  }

  /** The place one comes to from another by an arrow key, or null. */
  static beside(id, way) {
    const [dx, dz] = CROSS[way], [x, z] = NODES[id].at;
    let best = null, least = 0.35;
    NODES.forEach(({ at }, k) => {
      // The Lighthouse is a step from the Hearth, and not a stop on the way across it.
      if (k === id || (k === LIGHTHOUSE && id !== 0)) return;
      const far = Math.hypot(at[0] - x, at[1] - z), straight = ((at[0] - x) * dx + (at[1] - z) * dz) / far;
      if (straight > least && straight - far * 0.05 > (best?.score ?? -1)) best = { k, score: straight - far * 0.05 };
    });
    return best?.k ?? null;
  }

  #next() {
    if (this.#leg || !this.#legs.length) return;
    this.#leg = { from: this.at, to: this.#legs.shift(), t: 0 };
  }

  /** The place under a ray, by the id of its shrine, or null. */
  pick(ray) {
    let best = null, nearest = 1;
    const look = (id, [x, z], from, to, wide) => {
      for (let y = from; y <= to; y += 0.2) {
        const t = (y - ray.from[1]) / ray.way[1], away = Math.hypot(ray.from[0] + ray.way[0] * t - x, ray.from[2] + ray.way[2] * t - z) / wide;
        if (away < nearest) [best, nearest] = [id, away];
      }
    };
    // The tower comes first, or the ground behind it would take what is aimed at it.
    const tower = NODES[LIGHTHOUSE];
    look(LIGHTHOUSE, tower.at, 0.25, tower.size, tower.wide);
    if (best !== null) return best;
    ISLES.forEach(({ at, wide, size }, id) => {
      look(id, at, 0.05, 0.3, wide * 1.12);
      if (id !== 0) look(id, at, 0.45, size, wide * 0.5);
    });
    if (best === null) CONFLUENCES.forEach((at, i) => look(FIRST_SEA + i, at, 0.05, 0.7, 0.62));
    return best;
  }

  /** Where to look at an island, for the camera. */
  focus(id) { return [NODES[id].at[0], NODES[id].high + (id < FIRST_SEA ? 0 : 0.3), NODES[id].at[1]]; }

  #ease(name, target, ms, slow) {
    const now = this.#eased.get(name) ?? target, next = Math.abs(target - now) < 0.002 ? target : now + (target - now) * (1 - Math.exp(-ms / slow));
    this.#eased.set(name, next);
    return next;
  }

  #add(mesh, model, { tint = [0, 0, 0, 0], glow = 0, shadow = true } = {}) { this.items.push({ mesh, model, tint, glow, alpha: 1, whole: false, shadow }); }

  pose(ms, time) {
    this.items = [];
    this.beams = [];
    this.veils = [];
    this.sparks = [];
    const parts = this.#parts, { visited, lit, awake, open, dawn } = this.progress;
    // What changed while a shrine was on the table waits until the chart can be seen again.
    const spent = this.held ? 0 : ms, was = this.dawn;
    this.dawn = dawn ? (this.still ? 1 : Math.min(1, this.dawn + spent / DAWN_MS)) : 0;
    const day = smooth(0, 1, this.dawn), turning = was < 1 && this.dawn > 0;
    this.dusk = mix(0.3, 0.02, day);
    this.mood = DAWN_MOOD.map((n) => mix(1, n, day));
    let still = !turning; // Whether all that casts a shadow stands.
    this.#add(this.#land, identity());
    const woken = this.#ease("awake", awake ? 1 : 0, spent, 900);
    this.#aimBeam(time, day);
    // As the dawn comes, each shrine answers as the beam goes by.
    const answer = ([x, z]) => {
      const far = Math.hypot(x, z);
      return turning && far > 0.5 ? smooth(0.8, 1, (x * this.sweep[0] + z * this.sweep[1]) / far) : 0;
    };

    ISLES.forEach(({ at: [x, z], wide, high, landmark, spot, size, lamp }, id) => {
      const stands = multiply(translate(x + spot[0], high - 0.005, z + spot[1]), scale(size)), burns = this.#ease(`lit${id}`, lit[id] ? 1 : 0, spent, 700);
      const flicker = 1 + 0.05 * Math.sin(time * 7.1 + id * 2) + 0.05 * Math.sin(time * 4.3 + id), fresh = Math.max(burns * (1 - burns) * 4, answer([x, z]));
      this.#add(parts[landmark], stands, landmark === "foundry_anvil" ? { tint: [1.0, 0.72, 0.42, 0.45 * burns], glow: 0.06 + 0.2 * burns } : {});
      if (lamp) {
        const glow = id === 0 ? Math.max(woken, day) : burns;
        this.#add(parts[`${landmark}Lamp`], stands, { tint: ASLEEP.map((n, i) => mix(n * 1.6, GOLDEN[i] * 1.6, glow)).with(3, 1), glow: glow * 1.5 * flicker, shadow: false });
        if (glow > 0.01 && id !== 0) {
          for (const side of landmark === "tidal_gate" ? [-0.225, 0.225] : [0]) {
            this.sparks.push({ at: [x + spot[0] + side * size, high + lamp * size, z + spot[1]], size: 0.42 + 0.45 * fresh, bright: (0.5 + 0.8 * fresh) * glow * flicker, tone: EMBER });
          }
          // The fire hangs inside its monument. A wide soft glow stands before that, and a pool of light lies round its foot.
          this.sparks.push({ at: [x + spot[0], high + lamp * size * 0.8, z + spot[1] + 0.3], size: 0.85 + 0.6 * fresh, bright: (0.3 + 0.5 * fresh) * glow * flicker, tone: GLOW });
          this.#pool(x + spot[0], high + 0.012, z + spot[1] + 0.12, 0.46, (0.6 + fresh) * glow * flicker);
        }
      }
      if (landmark === "foundry_anvil") this.#poseForge(x, high, z, burns, fresh, flicker, time);
      this.isles.set([x, z, wide, burns * flicker * 0.9 + (id === 0 ? woken * 0.5 : id === FOUNDRY ? 0.22 * (1 - burns) : 0)], id * 4);
      if (id === 0) {
        for (const [hx, hy, hz] of HARBOUR) {
          this.#add(this.#ember, translate(hx, hy, hz), { tint: ASLEEP.map((n, i) => mix(n, GOLDEN[i], burns)).with(3, 1), glow: burns * 1.5 * flicker, shadow: false });
          if (burns > 0.01) this.sparks.push({ at: [hx, hy + 0.295, hz], size: 0.3 + 0.4 * fresh, bright: (0.32 + 0.8 * fresh) * burns * flicker, tone: GLOW });
        }
        if (burns > 0.01) this.#pool(0.38, high + 0.012, 0.42, 0.5, (0.5 + fresh) * burns * flicker);
        return;
      }
      // Mist lies on every island whose Beacon is dark, thinner once it has been visited. The fire drives it back.
      const thick = this.#ease(`mist${id}`, visited[id] ? 0.5 : id === FOUNDRY ? 0.62 : 0.8, spent, 700);
      this.#bank(id - 1, x, z, wide * 1.3, burns > 0.985 ? 0 : thick, burns, 1, time);
    });

    CONFLUENCES.forEach((at, i) => {
      const id = FIRST_SEA + i, calm = this.#ease(`calm${id}`, open[id] ? 1 : 0, spent, 620), burns = this.#ease(`lit${id}`, lit[id] ? 1 : 0, spent, 700);
      const flicker = 1 + 0.05 * Math.sin(time * 6.7 + id * 2) + 0.05 * Math.sin(time * 4.1 + id);
      this.#bank(4 + i, ...at, 0.86, calm > 0.985 ? 0 : 0.9 + 0.08 * Math.sin(time * 0.35 + i * 1.6), calm, 0.2, time);
      if (calm > 0 && calm < 1) still = false;
      this.risen[i] = calm;
      this.burning[i] = burns * flicker;
      if (calm < 0.01) return;
      const [x, z] = at, y = SEA_LEVEL - 0.03 - (1 - calm) * 0.9, fresh = Math.max(burns * (1 - burns) * 4, calm < 1 ? smooth(1, 0.4, calm) : 0, answer(at));
      const stands = multiply(translate(x, y, z), scale(CAIRN));
      this.#add(parts.confluence_cairn, stands);
      this.#add(parts.confluence_cairnLamp, stands, { tint: ASLEEP.map((n, k) => mix(n * 1.6, GOLDEN[k] * 1.6, burns)).with(3, 1), glow: burns * 1.5 * flicker, shadow: false });
      this.#add(this.#lanes[i], translate(0, (calm - 1) * 0.06, 0), { shadow: false });
      const bright = Math.max(burns, 0.5 * fresh);
      if (bright > 0.01) {
        this.sparks.push({ at: [x, y + 0.7 * CAIRN, z], size: 0.42 + 0.45 * fresh, bright: (0.5 + 0.7 * fresh) * bright * flicker, tone: EMBER });
        this.sparks.push({ at: [x, y + 0.5 * CAIRN, z + 0.26], size: 0.72 + 0.5 * fresh, bright: (0.22 + 0.4 * fresh) * bright * flicker, tone: GLOW });
      }
    });

    this.#poseDoor(open[LIGHTHOUSE], lit, awake, spent, time);
    this.#poseTraveller(ms, time);
    this.#rest = this.#leg || !still ? 0 : this.#rest + ms;
    this.steady = this.#rest > 900;
    this.#poseBeam(woken, day, time);
    const shown = this.hover ?? (this.moving ? this.heading : null), pulse = this.still ? 1 : 0.85 + 0.15 * Math.sin(time * 3);
    if (shown !== null && shown !== LIGHTHOUSE) this.ring = [...NODES[shown].at, NODES[shown].wide * 1.2, 0];
    this.ring[3] = this.#ease("ring", shown !== null && shown !== LIGHTHOUSE && open[shown] ? 1 : 0, ms, 90) * pulse;
    this.foggy = this.banks.some((n, i) => i % 4 === 3 && n > 0);
  }

  /** The Foundry has no lamp: its coals glow even while its Beacon is dark, and flare up and spill gold once that is lit. */
  #poseForge(x, high, z, burns, fresh, flicker, time) {
    const heat = 0.32 + 0.68 * burns, front = z + 0.38;
    this.#add(this.#coals, translate(x - 0.02, high, front), { tint: [1.0, mix(0.16, 0.34, burns), mix(0.02, 0.06, burns), 1], glow: heat * 1.7 * flicker, shadow: false });
    this.sparks.push({ at: [x, high + 0.12, front], size: 0.4 + 0.34 * burns + 0.4 * fresh, bright: (0.3 + 0.12 * burns + 0.4 * fresh) * heat * flicker, tone: MOLTEN });
    this.sparks.push({ at: [x, high + 0.42, z + 0.24], size: 0.9 + 0.5 * fresh, bright: (0.06 + 0.1 * burns + 0.4 * fresh) * flicker, tone: MOLTEN });
    this.#pool(x, high + 0.012, z + 0.24, 0.5, (0.3 + 0.3 * burns + fresh) * flicker);
    if (burns < 0.05 || this.still) return;
    for (let i = 0; i < 4; i++) {
      const t = (time * 0.42 + i * 0.27) % 1;
      this.sparks.push({ at: [x + Math.sin(i * 4.1 + time * 0.8) * 0.13, high + 0.2 + t * 0.6, z + 0.2], size: 0.07, bright: burns * (1 - t) * 1.2, tone: EMBER });
    }
  }

  /** The door of the Lighthouse, and the five studs on its court: one for each outer Beacon, and a violet one for the obelisks. */
  #poseDoor(unsealed, lit, awake, ms, time) {
    const [x, z] = ISLES[0].spot, { high } = ISLES[0], ajar = this.#ease("door", unsealed ? 1 : 0, ms, 800), front = z + 0.262;
    // Its leaves sink into the step, and leave a doorway full of light.
    if (ajar < 0.99) this.#add(this.#door, multiply(translate(x, high + 0.1 - ajar * 0.23, front), scale(0.95)), { glow: 0.12, shadow: false });
    const beckons = this.hover === LIGHTHOUSE || (this.moving && this.heading === LIGHTHOUSE) ? 0.5 : 0, pulse = this.still ? 1 : 0.85 + 0.15 * Math.sin(time * 1.9);
    if (ajar > 0.01) {
      this.sparks.push({ at: [x, high + 0.2, front + 0.03], size: 0.42 + 0.3 * ajar * (1 - ajar) * 4, bright: 1.1 * ajar * pulse, tone: EMBER });
      this.#pool(x, high + 0.02, front + 0.2, 0.34, (0.9 + beckons) * ajar * pulse);
    } else if (beckons) this.#pool(x, high + 0.02, front + 0.2, 0.34, 0.5);
    [1, 2, 4, 3].forEach((id, i) => this.#stud(x, high, z, [-0.86, -0.43, 0.43, 0.86][i], this.#ease(`stud${id}`, lit[id] ? 1 : 0, ms, 500), GOLDEN, EMBER));
    this.#stud(x, high, z, 0, this.#ease("stud", awake ? 1 : 0, ms, 500), VIOLET, VIOLET.slice(0, 3));
  }

  #stud(x, high, z, angle, on, colour, tone) {
    const at = [x + Math.sin(angle) * (COURT + 0.04), high - 0.09, z + Math.cos(angle) * (COURT + 0.04)];
    // The glass of a harbour lamp, set low in the ground.
    this.#add(this.#ember, multiply(translate(at[0], high - 0.13, at[2]), scale(0.8, 0.62, 0.8)), { tint: ASLEEP.map((n, i) => mix(n, colour[i], on)).with(3, 1), glow: on * 1.5, shadow: false });
    if (on > 0.01) this.sparks.push({ at: [at[0], high + 0.05, at[2]], size: 0.17, bright: 0.55 * on, tone });
  }

  #pool(x, y, z, size, alpha) { this.veils.push({ model: translate(x, y, z), lit: 1, alpha, size, height: 0, drift: 0, seed: 0, mist: false }); }

  #bank(i, x, z, wide, thick, parted, high, time) {
    const wander = this.still ? 0 : 0.05;
    this.banks.set([x + wander * Math.sin(time * 0.21 + i * 2), z + wander * Math.cos(time * 0.17 + i * 3), wide, thick], i * 4);
    this.parting.set([parted, high], i * 2);
  }

  /** Where the Lighthouse looks. With the dawn it goes once round all of the chart, so that it passes over every shrine. */
  #aimBeam(time, day) {
    const angle = (this.still ? 0.6 : time * 0.42) + day * Math.PI * 2;
    this.sweep = [Math.cos(angle), Math.sin(angle), this.sweep[2]];
  }

  /** The Lighthouse, once it is awake: a warm light over the whole chart, and a beam that sweeps round it. */
  #poseBeam(woken, day, time) {
    const { spot, high, lamp, size } = ISLES[0], [x, y, z] = [spot[0], high + lamp * size, spot[1]], way = this.sweep, flare = Math.sin(Math.PI * day);
    this.sweep[2] = Math.max(woken, day) * (1 + 0.9 * flare);
    this.lamp = [x, y + 0.25, z, woken * 0.75 + day * 0.25 + flare * 0.6];
    if (this.sweep[2] < 0.01) return;
    for (const [side, bright] of [[1, 0.6], [-1, 0.22]]) {
      const reach = 3.5, from = [x + way[0] * side * 0.1, y, z + way[1] * side * 0.1], to = [x + way[0] * side * reach, y - 0.55, z + way[1] * side * reach];
      this.beams.push({ from, to, width: [0.05, 0.55 + 0.2 * flare], upright: 0, look: [bright * this.sweep[2], 0.05, 2.4, 0], table: true });
    }
    this.sparks.push({ at: [x, y, z], size: 0.75 * Math.min(this.sweep[2], 1) + 0.7 * flare, bright: (0.9 + 0.1 * Math.sin(time * 5)) * this.sweep[2], tone: EMBER });
  }

  #poseTraveller(ms, time) {
    if (this.#leg) {
      const lane = laneOf(this.#leg.from, this.#leg.to);
      // Off gently and in gently, and no slower in between if the way goes on.
      this.#leg.t += ((ms / 1000) * SPEED) / lengths[lane];
      if (this.#leg.t >= 1) {
        this.at = this.#leg.to;
        this.#leg = null;
        this.#next();
      }
    }
    const own = this.#figure, leg = this.#leg;
    const lane = leg && laneOf(leg.from, leg.to), along = leg && smooth(0, 1, leg.t), [x, z] = leg ? lanePoint(lane, LANES[lane][0] === leg.from ? along : 1 - along) : standAt(this.at);
    // On an island it walks on the ground, and between them it stands in its skiff.
    let ground = 0;
    for (const { at, wide, high } of ISLES) ground = Math.max(ground, high * smooth(wide * 1.12, wide * 0.78, Math.hypot(x - at[0], z - at[1])));
    const sea = smooth(0.09, 0.02, ground), bob = this.still ? 0 : Math.sin(time * 2.1);
    const gone = own.last ? Math.hypot(x - own.last[0], z - own.last[1]) : 0;
    const want = gone > 1e-4 ? Math.atan2(x - own.last[0], -(z - own.last[1])) : leg ? own.yaw : Math.PI;
    own.yaw += Math.atan2(Math.sin(want - own.yaw), Math.cos(want - own.yaw)) * (1 - Math.exp(-ms / 110));
    own.last = [x, z];
    const stride = leg && !this.still && sea < 0.5 ? Math.abs(Math.sin(time * 11)) * 0.035 : 0, y = Math.max(ground + 0.02, SEA_LEVEL + sea * (WAVE + 0.012 * bob)) + stride;
    if (sea > 0.02) this.#add(this.#parts.skiff, multiply(translate(x, SEA_LEVEL + 0.012 * bob, z), turn(own.yaw - Math.PI / 2), scale(0.62 * sea)));
    this.#add(this.#parts.pawn, multiply(translate(x, y, z), turn(own.yaw), nod(leg ? -0.1 : 0), scale(0.78, 0.78 * (1 + 0.012 * bob), 0.78)), { glow: 0.08 });
  }
}
