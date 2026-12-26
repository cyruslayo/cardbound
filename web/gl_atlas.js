// The Sunken Atlas: a sea chart on the walnut table, with an island for each shrine and the Cartographer who walks between
// them. It poses itself into the same lists that a Scene does, and is drawn instead of one, so that it costs a shrine nothing.

import { identity, mix, multiply, nod, scale, smooth, translate, turn } from "./gl_math.js";
import { Builder, METAL, PLAIN, linear } from "./gl_meshes.js";

export const SEA_EDGE = 3.42, SEA_LEVEL = 0.03;
const RIM = 3.62, OUT = 2.38, WAVE = 0.05;

/** The islands. The first four are the shrines, by their ids. `stand` is where the Cartographer waits, and `lamp` how high its fire burns. */
export const ISLES = [
  { key: "hearth", at: [0, 0], wide: 0.98, high: 0.2, stand: [0.4, 0.5], landmark: "lighthouse", spot: [-0.06, -0.2], size: 1.42, lamp: 0.738, colours: ["#8a6a3e", "#c79a55", "#e0bf7e"] },
  { key: "spire", at: [0, -OUT], wide: 0.74, high: 0.2, stand: [0.4, 0.3], landmark: "spire_monument", spot: [-0.08, -0.08], size: 1.12, lamp: 0.36, colours: ["#a08c68", "#d6c7a0", "#efe4c6"] },
  { key: "belfry", at: [-OUT, 0], wide: 0.74, high: 0.18, stand: [0.4, 0.34], landmark: "belfry_tower", spot: [-0.08, -0.08], size: 1.1, lamp: 0.372, colours: ["#2f3350", "#4a4f72", "#666b90"] },
  { key: "lock", at: [OUT, 0], wide: 0.76, high: 0.14, stand: [-0.42, 0.34], landmark: "tidal_gate", spot: [0.08, -0.08], size: 1.12, lamp: 0.482, colours: ["#1b3a50", "#2d5d78", "#4b86a0"] },
  { key: "foundry", at: [0, OUT], wide: 0.7, high: 0.15, stand: [0, 0], landmark: "foundry_anvil", spot: [0, 0], size: 1.1, colours: ["#2e2622", "#4a3c33", "#63503f"] },
];
export const SOUTH = 4;
/** The four waters between the islands, all still under the fog: numbered on from the islands. */
export const CONFLUENCES = [[1, -1], [-1, -1], [1, 1], [-1, 1]].map(([x, z]) => [x * 1.72, z * 1.72]);
/** The inked lanes from the Hearth to each other shrine, bent round its lighthouse. */
const LANES = { 1: [1.12, -0.85], 2: [-0.9, 0.86], 3: [1.15, 0.78] };
const SPEED = 2.7; // Rooms a second.
const GOLDEN = [...linear("#ffb845"), 1], ASLEEP = [...linear("#4c4438"), 1], EMBER = [1, 0.62, 0.24], GLOW = [1, 0.42, 0.09];

const standAt = (id) => ISLES[id].at.map((n, i) => n + ISLES[id].stand[i]);
/** A point on the lane between the Hearth and an island, with `t` 0 at the Hearth. */
function lanePoint(id, t) {
  const from = standAt(0), bend = LANES[id], to = standAt(id), u = 1 - t;
  return [0, 1].map((i) => u * u * from[i] + 2 * u * t * bend[i] + t * t * to[i]);
}
const lengths = Object.fromEntries(Object.keys(LANES).map((id) => {
  let sum = 0;
  for (let i = 0, last = lanePoint(id, 0); i < 24; i++) {
    const next = lanePoint(id, (i + 1) / 24);
    sum += Math.hypot(next[0] - last[0], next[1] - last[1]);
    last = next;
  }
  return [id, sum];
}));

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
      if (id === SOUTH) return;
      // A landing for the Cartographer, with a jetty into the lane.
      b.paint("#7a5532").at(translate(stand[0], high, stand[1]), () => b.lathe([[0.17, -0.02], [0.17, 0.012], [0.155, 0.02], [0, 0.02]], 14, true));
      const toLane = id === 0 ? 0.5 : Math.atan2(...[1, 0].map((i) => lanePoint(id, 0.8)[i] - standAt(id)[i]));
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
  // The lanes, as brass dashes laid on the water.
  for (const id of Object.keys(LANES)) {
    const dashes = Math.round(lengths[id] / 0.17);
    for (let i = 0; i < dashes; i++) {
      const p = lanePoint(id, (i + 0.25) / dashes), q = lanePoint(id, (i + 0.75) / dashes), ground = (point) => ISLES.some(({ at, wide }) => Math.hypot(point[0] - at[0], point[1] - at[1]) < wide * 1.08);
      if (ground(p) || ground(q)) continue;
      const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
      b.paint("#e3b158", METAL, 0.12).at(multiply(translate(p[0], 0, p[1]), turn(Math.atan2(q[1] - p[1], q[0] - p[0]))), () => b.box(0, long, SEA_LEVEL, SEA_LEVEL + 0.014, -0.014, 0.014));
    }
  }
  return b;
}
const HARBOUR = [[0.62, 0.2, 0.3], [0.12, 0.2, 0.66]];
const CROSS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

export class Atlas {
  #parts;
  #land;
  #ember;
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
  ring = [0, 0, 1, 0];
  sweep = [1, 0, 0];
  /** What the player has done: whether each island was visited and its Beacon lit, and whether the Lighthouse is awake. */
  progress = { visited: [], lit: [], awake: false };
  /** The island the Cartographer is on, or last left. */
  at = 0;
  hover = null;
  still = false;
  #legs = []; // The islands still to come by, in order.
  #leg = null; // { from, to, t }
  #figure = { yaw: Math.PI, afloat: 0, last: null };

  constructor(parts, upload) {
    this.#parts = parts;
    this.#land = upload(sculptLand());
    const glass = new Builder();
    glass.paint("#ffffff").lathe([[0.03, 0.255], [0.042, 0.295], [0.034, 0.335]], 8);
    this.#ember = upload(glass);
  }

  get moving() { return this.#leg !== null; }
  /** Where the Cartographer is going, or is. */
  get heading() { return this.#legs.at(-1) ?? this.#leg?.to ?? this.at; }

  /** Puts the Cartographer straight on an island. */
  land(id) {
    this.at = id;
    this.#leg = null;
    this.#legs = [];
    this.#figure.last = null;
    this.#figure.yaw = Math.PI;
  }

  /** Sends the Cartographer to a shrine's island, along the lanes, from wherever that is now. */
  go(id) {
    const way = (from, to) => (from === to ? [] : from === 0 || to === 0 ? [to] : [0, to]);
    if (!this.#leg) this.#legs = way(this.at, id);
    else {
      const ahead = way(this.#leg.to, id);
      // Turn round on the lane, if the way leads back.
      if (ahead[0] === this.#leg.from) {
        this.#leg = { from: this.#leg.to, to: this.#leg.from, t: 1 - this.#leg.t };
        ahead.shift();
      }
      this.#legs = ahead;
    }
    this.#next();
  }

  /** The island one comes to from another by an arrow key, or null. The waters in the south can be looked at only. */
  static beside(id, way) {
    const [dx, dz] = CROSS[way], [x, z] = ISLES[id].at;
    let best = null, least = 0.35;
    ISLES.forEach(({ at }, k) => {
      const far = Math.hypot(at[0] - x, at[1] - z), straight = k === id ? 0 : ((at[0] - x) * dx + (at[1] - z) * dz) / far;
      if (straight > least && straight - far * 0.05 > (best?.score ?? -1)) best = { k, score: straight - far * 0.05 };
    });
    return best?.k ?? null;
  }

  #next() {
    if (this.#leg || !this.#legs.length) return;
    this.#leg = { from: this.at, to: this.#legs.shift(), t: 0 };
  }

  /** The island under a ray, or a stretch of fog from 5 on, or null. */
  pick(ray) {
    let best = null, nearest = 1;
    const look = (id, [x, z], wide, high) => {
      for (let y = 0.05; y <= high; y += 0.2) {
        const t = (y - ray.from[1]) / ray.way[1], away = Math.hypot(ray.from[0] + ray.way[0] * t - x, ray.from[2] + ray.way[2] * t - z) / (y > 0.35 ? wide * 0.5 : wide * 1.12);
        if (away < nearest) [best, nearest] = [id, away];
      }
    };
    ISLES.forEach(({ at, wide, size }, id) => look(id, at, wide, size));
    if (best === null) CONFLUENCES.forEach((at, i) => look(5 + i, at, 0.62, 0.2));
    return best;
  }

  /** Where to look at an island, for the camera. */
  focus(id) { return [ISLES[id].at[0], ISLES[id].high, ISLES[id].at[1]]; }

  /** Carries on with what was lit before, with no show of it. */
  settle() { this.#eased.clear(); }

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
    const parts = this.#parts, { visited, lit, awake } = this.progress;
    this.#add(this.#land, identity());
    const woken = this.#ease("awake", awake ? 1 : 0, ms, 900);

    ISLES.forEach(({ at: [x, z], wide, high, landmark, spot, size, lamp }, id) => {
      const stands = multiply(translate(x + spot[0], high - 0.005, z + spot[1]), scale(size)), burns = id === SOUTH ? 0 : this.#ease(`lit${id}`, lit[id] ? 1 : 0, ms, 700);
      const flicker = 1 + 0.05 * Math.sin(time * 7.1 + id * 2) + 0.05 * Math.sin(time * 4.3 + id), fresh = burns * (1 - burns) * 4;
      this.#add(parts[landmark], stands);
      if (lamp) {
        const glow = id === 0 ? woken : burns;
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
      this.isles.set([x, z, wide, burns * flicker * 0.9 + (id === 0 ? woken * 0.5 : 0)], id * 4);
      if (id === 0) {
        for (const [hx, hy, hz] of HARBOUR) {
          this.#add(this.#ember, translate(hx, hy, hz), { tint: ASLEEP.map((n, i) => mix(n, GOLDEN[i], burns)).with(3, 1), glow: burns * 1.5 * flicker, shadow: false });
          if (burns > 0.01) this.sparks.push({ at: [hx, hy + 0.295, hz], size: 0.3 + 0.4 * fresh, bright: (0.32 + 0.8 * fresh) * burns * flicker, tone: GLOW });
        }
        if (burns > 0.01) this.#pool(0.38, high + 0.012, 0.42, 0.5, (0.5 + fresh) * burns * flicker);
        return;
      }
      // Mist lies on every island whose Beacon is dark, thinner once it has been visited. The fire drives it back.
      const thick = id === SOUTH ? 0.86 : this.#ease(`mist${id}`, visited[id] ? 0.42 : 0.66, ms, 700), layers = id === SOUTH ? [[0.16, 1.12, 1], [0.34, 1.0, -1.2], [0.52, 0.72, 0.8]] : [[0.13, 1.06, 1], [0.27, 0.84, -1.2]];
      if (burns < 0.985) layers.forEach(([height, wider, drift], i) => this.#mist(x, z, { lit: burns, alpha: thick, size: wider, height, drift, seed: id * 3.7 + i * 2.3, time }));
    });
    CONFLUENCES.forEach(([x, z], i) => this.#mist(x * 1.02, z * 1.02, { lit: 0, alpha: 0.5 + 0.12 * Math.sin(time * 0.35 + i * 1.6), size: 0.8, height: 0.1 + 0.05 * (i % 2), drift: i % 2 ? 0.9 : -1.1, seed: 20 + i * 2.9, time }));

    this.#poseTraveller(ms, time);
    this.#poseBeam(woken, time);
    const shown = this.hover ?? (this.moving ? this.heading : null), pulse = this.still ? 1 : 0.85 + 0.15 * Math.sin(time * 3);
    if (shown !== null && shown < 5) this.ring = [...ISLES[shown].at, ISLES[shown].wide * 1.2, 0];
    this.ring[3] = this.#ease("ring", shown !== null && shown < SOUTH ? 1 : 0, ms, 90) * pulse;
  }

  #pool(x, y, z, size, alpha) { this.veils.push({ model: translate(x, y, z), lit: 1, alpha, size, height: 0, drift: 0, seed: 0, mist: false }); }

  #mist(x, z, { lit, alpha, size, height, drift, seed, time }) {
    const wander = this.still ? 0 : 0.05;
    this.veils.push({ model: translate(x + wander * Math.sin(time * 0.21 + seed), 0, z + wander * Math.cos(time * 0.17 + seed)), lit, alpha, size, height, drift: drift * 0.55, seed, mist: true });
  }

  /** The Lighthouse, once it is awake: a warm light over the whole chart, and a beam that sweeps round it. */
  #poseBeam(woken, time) {
    const { spot, high, lamp, size } = ISLES[0], [x, y, z] = [spot[0], high + lamp * size, spot[1]], angle = this.still ? 0.6 : time * 0.42;
    const way = [Math.cos(angle), Math.sin(angle)];
    this.sweep = [...way, woken];
    // Without any light at all the mist would not be drawn either.
    this.lamp = [x, y + 0.25, z, woken * 0.75];
    if (woken < 0.01) return;
    for (const [side, bright] of [[1, 0.6], [-1, 0.22]]) {
      const reach = 3.5, from = [x + way[0] * side * 0.1, y, z + way[1] * side * 0.1], to = [x + way[0] * side * reach, y - 0.55, z + way[1] * side * reach];
      this.beams.push({ from, to, width: [0.05, 0.55], upright: 0, look: [bright * woken, 0.05, 2.4, 0], table: true });
    }
    this.sparks.push({ at: [x, y, z], size: 0.75 * woken, bright: (0.9 + 0.1 * Math.sin(time * 5)) * woken, tone: EMBER });
  }

  #poseTraveller(ms, time) {
    if (this.#leg) {
      const lane = this.#leg.from || this.#leg.to;
      // Off gently and in gently, and no slower in between if the way goes on.
      this.#leg.t += ((ms / 1000) * SPEED) / lengths[lane];
      if (this.#leg.t >= 1) {
        this.at = this.#leg.to;
        this.#leg = null;
        this.#next();
      }
    }
    const own = this.#figure, leg = this.#leg;
    const along = leg && smooth(0, 1, leg.t), [x, z] = leg ? lanePoint(leg.from || leg.to, leg.from === 0 ? along : 1 - along) : standAt(this.at);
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

  /** Where the Cartographer stands, for tests. */
  get place() { return this.#figure.last ?? standAt(this.at); }
}
