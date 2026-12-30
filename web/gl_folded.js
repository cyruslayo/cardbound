// The Folded Atlas in 3D: builds an island from any room that Blood reads out, poses what moves, and draws it in the sun.
//
// One unit is one cell. The middle of the room is at 0,0, x runs right, z towards the player, and a floor is at height 0. The
// flap turns about a line a little under the floor: what is on its back is modelled where it lies once folded.

import { DROP, DUST, GILT, Motes, RIPPLE, SEAMING, SHIMMER, TINTS, spring } from "./feel.js";
import { HERO_NODES, createFigure, poseHeroNodes, stepFigure } from "./gl_animator.js";
import { BOTTOM_FLAP, RIGHT_FLAP, SECRET_EXIT, TOP_FLAP, biomeIn, floorIn, onEdgeFlap, onEdgeLanding } from "./fold_file.js";
import { BLUR, BRIGHT, NOISE_SIZE, SHADOW, link } from "./gl_shaders.js";
import { DAY_SOLID, DAY_SOLID_INSTANCED, DEVELOP_DAY, PATCH, RIBBON, SEAM, SKY } from "./gl_folded_shaders.js";
import { GLASS, LEVEL, RAFTS, ROCKS, SEA } from "./gl_folded_water.js";
import { toCorners } from "./gl_gltf.js";
import { Builder, STRIDE } from "./gl_meshes.js";
import { apply, clamp, identity, invert, lookAt, mix, multiply, nod, normalize, orthographic, roll, scale, smooth, translate, turn } from "./gl_math.js";

// Codes from core/folded_format.blood.
export const VOID = 0, FLOOR = 1, WALL = 2, PILLAR = 3, EXIT = 4, PLATE = 5, GILDED_GATE = 6, CRIMSON_GATE = 7, MIST = 8, SEAL = 9, UMBRAL_DOOR = 10, WATER = 11;
/** Still water, and each kind that runs, north, east, south and west. */
export const isWet = (floor) => floor >= WATER && floor < SECRET_EXIT;
const LEFT_FLAP = 1, PUSH_BLOCK = 3, MIRROR_SLASH = 4, MIRROR_BACK = 5, EMITTER = 6, MIRROR_VERT = 7, MIRROR_HORIZ = 8, ECHO_VERT = 9, ECHO_HORIZ = 10, BOULDER = 11, RAFT = 12;
export const PREFIXES = ["citadel_", "canyon_", "archipelago_", "shoals_"];
const CITADEL = 0, ARCHIPELAGO = 2, SHOALS = 3;
export const CARTOGRAPHER = 0, MASON = 1, WRAITH = 2;
// Places in what `folded_read_state` writes.
const CAST = 16, PROPS = 34, RAYS = 130, LIT = 514, PITCH = 16;

export const SHADOW_SIZE = 2048, CELLS = 4, CHART = 5;
const PICTURE = 2, GLOW = 3;
/** Flat, A, B, A then B, B then A. */
const FOLD_STATES = 5;
export const TO_SUN = normalize([-0.58, 0.74, 0.34]);
/** How thick a tile is, how far a folded flap lies above the floor round it, the extra lift on an overlapping top flap, and the height it turns about. */
export const TILE = 0.12, LIP = 0.06, STACK_GAP = 0.035, HINGE = LIP / 2 - TILE;
/** How high beams run. */
export const BEAM_HIGH = 0.33;
const TONES = [[1, 0.66, 0.16], [0.06, 0.92, 0.36], [0.5, 0.18, 1], [1, 0.07, 0.1]];
const RINGS = [[1.25, 0.6, 0.02], [1.35, 0.26, 0.02], [0.02, 0.75, 1.05]];
const WHITE = [1, 1, 1];
export const SILVER = [0.84, 0.94, 1.06], AMETHYST = [0.80, 0.58, 1.12];
/** How high the tops of things in the water are: a sunken boulder, a stepping stone, and the deck of a raft. */
export const SUNK = -0.56, BOULDER_TOP = 0.08, ROCK = -0.27, ROCK_TOP = 0.01, RAFT_LOW = LEVEL - 0.07, DECK = RAFT_LOW + 0.165;
/** Where the middle of a mirror's pane is, which way it faces, and how small the world in it looks. */
export const PANE = [0.235, 0.43, 0], PANE_FACES = [0.868, 0.497, 0], IN_GLASS = 0.36;

export const FOLDED_MODELS = ["cartographer", "mason", "wraith", "citadel_kit", "canyon_kit", "arch_kit", "archipelago_kit", "shoals_kit", "secret_obelisk", "citadel_env", "hall4_env", "tide_env", "canyon_env", "mirror_env", "cairn_env", "spine_env"];

/** Per-biome water & sky atmosphere tints (Citadel, Prism Canyons, Mirror Archipelago, Tiderunner Shoals). */
export const BIOME_WATER = [[1.0, 1.0, 1.0], [0.96, 1.08, 0.92], [0.92, 1.12, 1.08], [0.76, 0.86, 1.04]];
export const BIOME_SKY = [[1.0, 1.0, 1.0], [1.05, 0.95, 0.88], [0.96, 1.04, 1.06], [0.87, 0.91, 1.02]];
const OBELISK_SKY = [0.93, 0.88, 1.08];

/** Packs multiple articulated nodes of one hero into a single flat float array + per-node vertex ranges. */
function packArticulated(model, nodeNames) {
  const floats = [], ranges = {};
  let first = 0;
  for (const name of nodeNames) {
    const part = toCorners(model, [name]);
    const count = part.floats.length / STRIDE;
    ranges[name] = { first, count };
    for (let i = 0; i < part.floats.length; i++) floats.push(part.floats[i]);
    first += count;
  }
  return { floats, ranges };
}

/** Appends a part's triangles to a merged float buffer, with its model transform applied and its colour baked with `tint`. A `landmark` part is flagged (negative roughness) so the instanced shader sinks and dims it in Overhead. */
function mergePart(out, part, model, tint, landmark = false) {
  const f = part.floats, m = model;
  const s0 = m[0] * m[0] + m[1] * m[1] + m[2] * m[2] || 1, s1 = m[4] * m[4] + m[5] * m[5] + m[6] * m[6] || 1, s2 = m[8] * m[8] + m[9] * m[9] + m[10] * m[10] || 1;
  for (let i = 0; i < f.length; i += STRIDE) {
    const x = f[i], y = f[i + 1], z = f[i + 2], n0 = f[i + 3] / s0, n1 = f[i + 4] / s1, n2 = f[i + 5] / s2;
    let nx = m[0] * n0 + m[4] * n1 + m[8] * n2, ny = m[1] * n0 + m[5] * n1 + m[9] * n2, nz = m[2] * n0 + m[6] * n1 + m[10] * n2;
    const len = Math.hypot(nx, ny, nz) || 1;
    out.push(
      m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14],
      nx / len, ny / len, nz / len, landmark ? -1 : f[i + 6], f[i + 7], f[i + 8] * tint[0], f[i + 9] * tint[1], f[i + 10] * tint[2], f[i + 11], f[i + 12],
    );
  }
}

/** Reads the models into lists of corners, by name. Heroes are packed multi-node into one shared VBO/VAO each. */
export function readFoldedParts(models) {
  const take = (file, names, prefix = "") => names.map((name) => {
    try {
      return [prefix + name, toCorners(models[file], [name])];
    } catch (error) {
      throw new Error(`${file}.glb can not be used: ${error.message}`, { cause: error });
    }
  });
  const hero = (file, names) => {
    try {
      return packArticulated(models[file], names);
    } catch (error) {
      throw new Error(`${file}.glb can not be used: ${error.message}`, { cause: error });
    }
  };
  return Object.fromEntries([
    ["cartographer", hero("cartographer", HERO_NODES[CARTOGRAPHER])],
    ["mason", hero("mason", HERO_NODES[MASON])],
    ["wraith", hero("wraith", HERO_NODES[WRAITH])],
    ...take("citadel_kit", ["tile", "wall", "skirt"], "citadel_"), ...take("canyon_kit", ["tile", "wall", "skirt"], "canyon_"),
    ...take("citadel_kit", ["pillar", "push_block", "ivy", "plate", "shrine"]), ...take("canyon_kit", ["emitter", "lens", "mirror", "crimson_posts", "crimson_bars", "seal"]),
    ...take("archipelago_kit", ["tile", "wall", "skirt"], "archipelago_"), ...take("archipelago_kit", ["cypress", "pine", "mirror_frame", "echo_frame", "pane"]),
    ...take("shoals_kit", ["tile", "wall", "skirt"], "shoals_"), ...take("shoals_kit", ["bollard", "boulder", "rock", "raft"]),
    ["obelisk", take("secret_obelisk", ["secret_obelisk"])[0][1]],
    ...take("arch_kit", ["door_posts", "door_leaf", "umbra_posts", "umbra_leaf"]),
    ...take("citadel_env", ["corner_pier", "wall_bay", "hinge_pocket", "viaduct_arc", "belfry_far_broken", "belfry_far_mended"], "cenv_"),
    ...take("hall4_env", ["loom_corner", "loom_bay", "seam_pocket", "vault_rib_arc", "counterweight", "belfry_roots"], "henv_"),
    ...take("tide_env", ["breakwater_corner", "seawall_bay", "sluice_pocket", "aqueduct_arc", "buoy_weir", "lighthouse_broken", "lighthouse_mended"], "tenv_"),
    ...take("canyon_env", ["mesa_corner", "truss_bay", "collimator_pocket", "canyon_ring_arc", "astrolabe_ring", "spire_broken", "spire_mended"], "cyenv_"),
    ...take("mirror_env", ["atoll_corner", "basalt_bay", "silver_pocket", "colonnade_arc", "reflector_dish", "arch_crown_broken", "arch_crown_mended"], "menv_"),
    ...take("cairn_env", ["cairn_corner", "runnel_bay", "stone_pocket", "valley_terrace_arc", "stacked_cairn", "cairn_far_broken", "cairn_far_mended"], "kenv_"),
    ...take("spine_env", ["binding_corner", "vellum_bay", "stitch_pocket", "folio_wing_arc", "stitch_pin", "spine_beacon_open", "spine_beacon_mended"], "senv_"),
  ]);
}

/** Living-diorama backdrop kits: authored Baku nodes and per-sheet palettes for every region and Reverse Hall. */
const DIORAMA_KITS = {
  citadel: { corner: "cenv_corner_pier", bay: "cenv_wall_bay", pocket: "cenv_hinge_pocket", arc: "cenv_viaduct_arc", broken: "cenv_belfry_far_broken", mended: "cenv_belfry_far_mended", accent: null, scale: 0.62, brokenH: 6.006, mendedH: 7.86 },
  hall4: { corner: "henv_loom_corner", bay: "henv_loom_bay", pocket: "henv_seam_pocket", arc: "henv_vault_rib_arc", broken: "henv_belfry_roots", mended: "henv_belfry_roots", accent: "henv_counterweight", scale: 0.84, brokenH: 5.8, mendedH: 5.8 },
  tide: { corner: "tenv_breakwater_corner", bay: "tenv_seawall_bay", pocket: "tenv_sluice_pocket", arc: "tenv_aqueduct_arc", broken: "tenv_lighthouse_broken", mended: "tenv_lighthouse_mended", accent: "tenv_buoy_weir", scale: 0.74, brokenH: 4.2808, mendedH: 7.16 },
  canyon: { corner: "cyenv_mesa_corner", bay: "cyenv_truss_bay", pocket: "cyenv_collimator_pocket", arc: "cyenv_canyon_ring_arc", broken: "cyenv_spire_broken", mended: "cyenv_spire_mended", accent: "cyenv_astrolabe_ring", scale: 0.75, brokenH: 4.6237, mendedH: 6.94 },
  mirror: { corner: "menv_atoll_corner", bay: "menv_basalt_bay", pocket: "menv_silver_pocket", arc: "menv_colonnade_arc", broken: "menv_arch_crown_broken", mended: "menv_arch_crown_mended", accent: "menv_reflector_dish", scale: 1.12, brokenH: 3.9452, mendedH: 4.26 },
  cairn: { corner: "kenv_cairn_corner", bay: "kenv_runnel_bay", pocket: "kenv_stone_pocket", arc: "kenv_valley_terrace_arc", broken: "kenv_cairn_far_broken", mended: "kenv_cairn_far_mended", accent: "kenv_stacked_cairn", scale: 0.84, brokenH: 4.036, mendedH: 6.06 },
  spine: { corner: "senv_binding_corner", bay: "senv_vellum_bay", pocket: "senv_stitch_pocket", arc: "senv_folio_wing_arc", broken: "senv_spine_beacon_open", mended: "senv_spine_beacon_mended", accent: "senv_stitch_pin", scale: 0.82, brokenH: 2.9172, mendedH: 6.08 },
};

/** Tints for the instanced backdrop: sunlit Obverse vs dark Reverse palettes. */
function dioramaPalette(kind, sheet) {
  const reverse = sheet === 1;
  if (kind === "citadel") return { baseY: -3.2, arcY: -3.2, neutral: [0.31, 0.30, 0.285], corner: [0.36, 0.345, 0.32], pocketA: [0.52, 0.36, 0.16], pocketB: [0.27, 0.32, 0.47], arc: [0.34, 0.33, 0.31], landmark: [0.46, 0.43, 0.38], accentY: -2.6, accent: WHITE };
  if (kind === "hall4") return { baseY: -3.2, arcY: -3.4, neutral: [0.82, 0.83, 0.92], corner: [0.86, 0.87, 0.96], pocketA: [1.08, 0.84, 0.48], pocketB: [0.64, 0.76, 1.08], arc: [0.82, 0.82, 0.90], landmark: [0.86, 0.88, 1.00], accentY: -2.45, accent: [0.88, 0.80, 0.72] };
  if (kind === "tide") return reverse
    ? { baseY: -3.2, arcY: -3.2, neutral: [0.34, 0.38, 0.48], corner: [0.38, 0.43, 0.54], pocketA: [0.62, 0.44, 0.22], pocketB: [0.24, 0.38, 0.62], arc: [0.28, 0.33, 0.44], landmark: [0.48, 0.56, 0.72], accentY: -2.6, accent: [0.46, 0.58, 0.68] }
    : { baseY: -3.2, arcY: -3.2, neutral: [0.44, 0.52, 0.50], corner: [0.48, 0.57, 0.54], pocketA: [0.62, 0.46, 0.22], pocketB: [0.30, 0.48, 0.58], arc: [0.36, 0.45, 0.45], landmark: [0.72, 0.84, 0.80], accentY: -2.6, accent: [0.62, 0.80, 0.78] };
  if (kind === "canyon") return reverse
    ? { baseY: -3.2, arcY: -3.2, neutral: [0.30, 0.27, 0.30], corner: [0.32, 0.29, 0.33], pocketA: [0.62, 0.42, 0.16], pocketB: [0.26, 0.30, 0.46], arc: [0.26, 0.24, 0.30], landmark: [0.52, 0.42, 0.30], accentY: -2.6, accent: [0.58, 0.48, 0.32] }
    : { baseY: -3.2, arcY: -3.2, neutral: [0.46, 0.40, 0.32], corner: [0.50, 0.44, 0.36], pocketA: [0.60, 0.44, 0.18], pocketB: [0.30, 0.36, 0.48], arc: [0.38, 0.34, 0.28], landmark: [0.66, 0.56, 0.40], accentY: -2.6, accent: [0.54, 0.48, 0.38] };
  if (kind === "mirror") return reverse
    ? { baseY: -3.2, arcY: -3.2, neutral: [0.30, 0.33, 0.44], corner: [0.34, 0.37, 0.50], pocketA: [0.56, 0.42, 0.28], pocketB: [0.30, 0.34, 0.62], arc: [0.28, 0.31, 0.46], landmark: [0.52, 0.56, 0.74], accentY: -2.6, accent: [0.50, 0.56, 0.76] }
    : { baseY: -3.2, arcY: -3.2, neutral: [0.46, 0.48, 0.48], corner: [0.50, 0.52, 0.53], pocketA: [0.62, 0.50, 0.26], pocketB: [0.28, 0.40, 0.52], arc: [0.40, 0.43, 0.46], landmark: [0.72, 0.74, 0.74], accentY: -2.6, accent: [0.58, 0.64, 0.70] };
  if (kind === "cairn") return { baseY: -3.2, arcY: -3.2, neutral: [0.48, 0.44, 0.38], corner: [0.52, 0.48, 0.42], pocketA: [0.58, 0.44, 0.20], pocketB: [0.28, 0.42, 0.42], arc: [0.40, 0.37, 0.33], landmark: [0.68, 0.62, 0.50], accentY: -2.6, accent: [0.52, 0.50, 0.44] };
  return { baseY: -3.2, arcY: -3.2, neutral: [0.78, 0.80, 0.96], corner: [0.84, 0.86, 1.02], pocketA: [1.08, 0.84, 0.50], pocketB: [0.58, 0.72, 1.12], arc: [0.76, 0.78, 0.96], landmark: [0.86, 0.88, 1.02], accentY: -2.55, accent: [0.92, 0.86, 0.72] };
}

/** Always the same number from 0 to 1 for the same place. */
export const chance = (...n) => { const x = Math.sin(n.reduce((sum, v, i) => sum + v * (12.9898 + i * 65.137), 4.1)) * 43758.5453; return x - Math.floor(x); };
export const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]];

const MOST_TRIANGLES = 2 ** 21;
/** The same triangles from the top down. A camera looks down on them, so what is hidden is found to be so before it is shaded. */
export function fromAbove({ floats }) {
  const long = STRIDE * 3, all = new Float32Array(floats), count = all.length / long, out = new Float32Array(all.length);
  // Each is filed under one number: its height, highest first, and its old place after that. Plain numbers sort far faster than anything that has to be asked about.
  const high = new Float32Array(1), bits = new Uint32Array(high.buffer), keys = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    high[0] = floats[i * long + 1] + floats[i * long + STRIDE + 1] + floats[i * long + STRIDE * 2 + 1] + 0;
    keys[i] = (bits[0] >>> 31 ? bits[0] : 0x7fffffff - bits[0]) * MOST_TRIANGLES + i;
  }
  keys.sort();
  for (let to = 0; to < count; to++) {
    const from = (keys[to] % MOST_TRIANGLES) * long;
    out.set(all.subarray(from, from + long), to * long);
  }
  return { floats: out };
}

/** A box whose corners all have the same place, for its roughness and metalness, or its place along a seam. */
export function block(b, [x0, x1], [y0, y1], [z0, z1], place) {
  const p = (x, y, z) => [x ? x1 : x0, y ? y1 : y0, z ? z1 : z0];
  for (const [n, a, c, d, e] of [
    [[0, 1, 0], [0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], [[0, 0, 1], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [[0, 0, -1], [1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]],
    [[1, 0, 0], [1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], [[-1, 0, 0], [0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
  ]) for (const corner of [a, c, d, a, d, e]) b.corner(p(...corner), n, place);
}

/** A run of golden thread along x: a cord, stitches across it, and tails that hang down the cliff where it ends in the open. */
export function stitch(b, matrix, open, from) {
  b.surface = SEAM;
  b.colour = [1, 1, 1];
  b.glow = 0;
  b.at(matrix, () => {
    block(b, [-0.5, 0.5], [-0.04, 0.022], [-0.028, 0.028], [from, 0]);
    for (let i = 0; i < 5; i++) b.at(multiply(translate(-0.4 + i * 0.2, 0, 0), turn(i % 2 ? 0.5 : -0.5)), () => block(b, [-0.022, 0.022], [-0.024, 0.032], [-0.125, 0.125], [from + i * 0.2, 0]));
    open.forEach((is, i) => {
      if (!is) return;
      const end = i ? 0.5 : -0.5;
      block(b, [end - 0.026, end + 0.026], [-0.56, 0.016], [-0.02, 0.02], [from + i, 0]);
      for (let k = 0; k < 3; k++) block(b, [end - 0.03, end + 0.03], [-0.14 - k * 0.16, -0.105 - k * 0.16], [-0.09, 0.09], [from + i + k * 0.2, 0]);
    });
  });
}

/** A builder for an island that is still being drawn. Most of it was there a stroke ago, so every part that was once put in a place is kept, ready to be laid there again. */
const KEPT_FLOATS = 8e6;
class Pile extends Builder {
  static #kept = new Map();
  static #size = 0;
  #done = [];

  #file() { if (this.floats.length) { this.#done.push(new Float32Array(this.floats)); this.floats = []; } }

  stamp(part, matrix, look = {}) {
    this.#file();
    let places = Pile.#kept.get(part);
    if (!places) Pile.#kept.set(part, places = new Map());
    const own = `${multiply(this.matrix, matrix).join()} ${look.hex}`;
    let floats = places.get(own);
    if (!floats) {
      if (Pile.#size > KEPT_FLOATS) { Pile.#kept.clear(); Pile.#size = 0; Pile.#kept.set(part, places = new Map()); }
      const fresh = new Builder();
      fresh.matrix = this.matrix;
      places.set(own, floats = new Float32Array(fresh.stamp(part, matrix, look).floats));
      Pile.#size += floats.length;
    }
    this.#done.push(floats);
    return this;
  }

  /** Takes over what is on another pile. */
  join(other) {
    this.#file();
    other.#file();
    this.#done.push(...other.#done);
    other.#done = [];
  }

  /** Everything on the pile, which is empty after that. */
  take() {
    this.#file();
    const all = new Float32Array(this.#done.reduce((sum, { length }) => sum + length, 0));
    let to = 0;
    for (const floats of this.#done) { all.set(floats, to); to += floats.length; }
    this.#done = [];
    return all;
  }
}

/** The island of one room: its meshes, and where everything in it stands. */
class Island {
  /** With `live` it is a drawing that will soon change again: made fast, and only its walls are sorted from the top down, as light shows through those. */
  constructor(room, parts, upload, live = false) {
    const Pencil = live ? Pile : Builder;
    const { width, height, floors, backs, foldMode, flap, foldBMode = 0, foldBFlap = 0, backsB = null } = room;
    const hasB = foldBMode !== 0 && Boolean(backsB);
    Object.assign(this, { width, height, floors, backs, foldMode, flap, foldBMode: hasB ? foldBMode : 0, foldBFlap: hasB ? foldBFlap : 0, backsB, hasB });
    this.half = [(width - 1) / 2, (height - 1) / 2];
    const left = foldMode === LEFT_FLAP;
    const hingeOf = (mode, size) => {
      if (mode === LEFT_FLAP) return size - 0.5 - this.half[0];
      if (mode === RIGHT_FLAP) return width - size - 0.5 - this.half[0];
      if (mode === TOP_FLAP) return size - 0.5 - this.half[1];
      if (mode === BOTTOM_FLAP) return height - size - 0.5 - this.half[1];
      return 0;
    };
    this.hinge = hingeOf(foldMode, flap);
    this.hingeB = hasB ? hingeOf(foldBMode, foldBFlap) : 0;
    this.onFlap = (col, row = 0) => foldMode !== 0 && onEdgeFlap(foldMode, flap, width, height, col, row);
    this.landing = (col, row = 0) => foldMode !== 0 && onEdgeLanding(foldMode, flap, width, height, col, row);
    this.onFlapB = (col, row) => hasB && onEdgeFlap(foldBMode, foldBFlap, width, height, col, row);
    this.landingB = (col, row) => hasB && onEdgeLanding(foldBMode, foldBFlap, width, height, col, row);
    /** What moves together, each with its floors and decoration, its walls, and its cliffs. Single-hinge rooms allocate zero extra groups. */
    const groupNames = hasB ? ["base", "covered", "holes", "top", "bare", "back", "backAB", "coveredB", "holesB", "topB", "bareB", "backB", "backBA", "crossed", "crossedA", "crossedB", "crossedAB"] : ["base", "covered", "holes", "top", "bare", "back"];
    this.groups = Object.fromEntries(groupNames.map((name) => [name, { floor: new Pencil(), walls: new Pencil(), cliff: new Pencil(), sea: new Pencil() }]));
    this.gates = [];
    this.columns = [];
    this.mists = [];
    const floor = (col, row) => (col < 0 || row < 0 || col >= width || row >= height ? VOID : floorIn(floors[row * width + col]));
    const back = (col, row) => (col < 0 || row < 0 || col >= width || row >= height ? VOID : floorIn(backs[row * width + col]));
    const backB = (col, row) => (!hasB || col < 0 || row < 0 || col >= width || row >= height ? VOID : floorIn(backsB[row * width + col]));
    /** What a cell holds once Flap A (or B, or either order) is folded. */
    const afterA = (col, row) => (this.onFlap(col, row) ? VOID : this.landing(col, row) ? back(col, row) : floor(col, row));
    const afterB = (col, row) => (this.onFlapB(col, row) ? VOID : this.landingB(col, row) ? backB(col, row) : floor(col, row));
    const afterState = (col, row, fs) => {
      if (fs === 1) return afterA(col, row);
      if (fs === 2) return afterB(col, row);
      if (fs === 3) return this.onFlapB(col, row) ? VOID : this.landingB(col, row) ? backB(col, row) : afterA(col, row);
      if (fs === 4) return this.onFlap(col, row) ? VOID : this.landing(col, row) ? back(col, row) : afterB(col, row);
      return floor(col, row);
    };
    this.floorAt = (col, row, folded) => afterState(col, row, typeof folded === "number" ? folded : (folded ? 1 : 0));
    const biome = (col, row, fs) => {
      if (fs === 1 && this.landing(col, row)) return biomeIn(backs[row * width + col]);
      if (fs === 2 && this.landingB(col, row)) return biomeIn(backsB[row * width + col]);
      if (fs === 3) return this.landingB(col, row) ? biomeIn(backsB[row * width + col]) : this.landing(col, row) ? biomeIn(backs[row * width + col]) : biomeIn(floors[row * width + col]);
      if (fs === 4) return this.landing(col, row) ? biomeIn(backs[row * width + col]) : this.landingB(col, row) ? biomeIn(backsB[row * width + col]) : biomeIn(floors[row * width + col]);
      return biomeIn(floors[row * width + col]);
    };
    /** What the water needs to know: a number for each cell of the open island, and under that for each of the folded ones, one chart to a fold state. */
    this.chart = new Uint8Array(16 * 12 * FOLD_STATES);
    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col++) {
        for (let side = 0; side < (hasB ? FOLD_STATES : 2); side++) {
          const kind = afterState(col, row, side);
          this.chart[(side * 12 + row) * 16 + col] = (kind === VOID ? 1 : isWet(kind) ? kind - WATER + 3 : 2) * 32 - 1;
        }
      }
    }
    this.hasWater = this.chart.some((n) => n > 64);
    // Dominant biome tint for water and sky atmosphere.
    const counts = [0, 0, 0, 0];
    for (let i = 0; i < floors.length; i++) if (floorIn(floors[i])) counts[biomeIn(floors[i])]++;
    let dom = 0;
    for (let b = 1; b < 4; b++) if (counts[b] > counts[dom]) dom = b;
    this.biome = dom;
    this.hasObelisk = floors.some((c) => floorIn(c) === SECRET_EXIT) || backs.some((c) => floorIn(c) === SECRET_EXIT) || (hasB && backsB.some((c) => floorIn(c) === SECRET_EXIT));
    // How far inland a cell is, so that the rock under the middle hangs lowest.
    const inland = (col, row) => {
      let far = 9;
      for (let r = -1; r <= height; r++) for (let c = -1; c <= width; c++) if (floor(c, r) === VOID) far = Math.min(far, Math.hypot(c - col, r - row));
      return far;
    };

    const lay = (group, col, row, look, foldedState) => {
      const kind = look(col, row), own = biome(col, row, typeof foldedState === "number" ? foldedState : (foldedState ? 1 : 0)), land = PREFIXES[own], at = translate(col - this.half[0], 0, row - this.half[1]);
      const { floor: b, walls, cliff, sea } = this.groups[group], wet = isWet(kind), isBack = Boolean(foldedState);
      const isTopGroup = group === "top" || group === "topB";
      const quarter = turn(Math.floor(chance(col, row, 3) * 4) * Math.PI / 2);
      if (wet) {
        const face = (points, places) => { for (const i of [0, 1, 2, 0, 2, 3]) sea.corner(points[i], [0, 1, 0], places[i]); };
        sea.at(at, () => face([[-0.5, LEVEL, -0.5], [0.5, LEVEL, -0.5], [0.5, LEVEL, 0.5], [-0.5, LEVEL, 0.5]], Array(4).fill([0, 0])));
        // Where there is nothing to hold it, it runs over the edge of the world.
        SIDES.forEach(([x, z], i) => {
          if (look(col + x, row + z) !== VOID) return;
          const from = i % 2 ? row : col, long = 0.75 + 0.35 * chance(col, row, i + 20);
          sea.at(multiply(at, turn(i * Math.PI / 2)), () => {
            const points = [[-0.5, LEVEL, -0.5], [0.5, LEVEL, -0.5], [0.5, LEVEL - 0.05, -0.53], [-0.5, LEVEL - 0.05, -0.53]], under = [points[3], points[2], [0.5, LEVEL - long, -0.6], [-0.5, LEVEL - long, -0.6]];
            face(points, [[0.001, from], [0.001, from + 1], [0.05, from + 1], [0.05, from]]);
            face(under, [[0.05, from], [0.05, from + 1], [1, from + 1], [1, from]]);
          });
        });
      } else {
        // No two slabs have weathered alike.
        b.stamp(parts[`${land}tile`], multiply(at, translate(0, -TILE, 0), quarter), { hex: ["#ffffff", "#f3f0ea", "#fbf4ea", "#ebe8e4"][Math.floor(chance(col, row, 9) * 4)] });
      }
      if (!isBack) {
        const deep = isTopGroup ? 0.5 + 0.12 * chance(col, row) : 0.95 + Math.min(inland(col, row), 3.2) * 0.62 + 0.45 * chance(col, row, 1);
        // Where nothing is built on the underside of the flap, its rock stays, and stands up once it lies face down.
        let under = cliff;
        if (group === "top") {
          const mirrorCol = foldMode === LEFT_FLAP || foldMode === RIGHT_FLAP ? 2 * (left ? flap : width - flap) - 1 - col : col;
          const mirrorRow = foldMode === TOP_FLAP || foldMode === BOTTOM_FLAP ? 2 * (foldMode === TOP_FLAP ? flap : height - flap) - 1 - row : row;
          if (back(mirrorCol, mirrorRow) === VOID) under = this.groups.bare.cliff;
        } else if (group === "topB") {
          const mirrorCol = foldBMode === LEFT_FLAP || foldBMode === RIGHT_FLAP ? 2 * (foldBMode === LEFT_FLAP ? foldBFlap : width - foldBFlap) - 1 - col : col;
          const mirrorRow = foldBMode === TOP_FLAP || foldBMode === BOTTOM_FLAP ? 2 * (foldBMode === TOP_FLAP ? foldBFlap : height - foldBFlap) - 1 - row : row;
          if (backB(mirrorCol, mirrorRow) === VOID) under = this.groups.bareB.cliff;
        }
        under.stamp(parts[`${land}skirt`], multiply(at, translate(0, (wet ? LEVEL - 0.04 - 0.045 * deep : -0.1) - deep, 0), scale(1, deep, 1), quarter));
        if (own === CITADEL && !isTopGroup) {
          SIDES.forEach(([x, z], i) => {
            if (look(col + x, row + z) === VOID && chance(col, row, i + 5) > 0.45) cliff.stamp(parts.ivy, multiply(at, turn((i - 2) * Math.PI / 2), translate(0, -0.99, 0.51)));
          });
        }
      }
      if (!isBack && (group === "base" || group === "holes" || group === "holesB") && !wet) {
        // Trees lean out over the edge, and mooring posts line the quays, wherever nobody could want to look past them.
        SIDES.forEach(([x, z], i) => {
          if (look(col + x, row + z) !== VOID) return;
          const luck = chance(col, row, i + 11), side = multiply(at, turn(i * Math.PI / 2));
          if (own === ARCHIPELAGO && i !== 2 && luck > 0.42 && look(col + 2 * x, row + 2 * z) === VOID) {
            const small = 0.82 + 0.3 * chance(col, row, i + 31);
            b.stamp(parts[luck > 0.72 ? "cypress" : "pine"], multiply(side, translate((chance(col, row, i + 41) - 0.5) * 0.3, -0.62 * small, -0.47), scale(small)));
          } else if (own === SHOALS && i !== 2 && luck > 0.55) {
            b.stamp(parts.bollard, multiply(side, translate((chance(col, row, i + 41) - 0.5) * 0.5, -0.3, -0.43)));
          }
        });
      }
      if (kind === WALL) walls.stamp(parts[`${land}wall`], at);
      else if (kind === PILLAR) b.stamp(parts.pillar, at);
      else if (kind === EXIT) { b.stamp(parts.shrine, at); this.columns.push({ col, row, group }); }
      else if (kind === SECRET_EXIT) { b.stamp(parts.obelisk, at); this.columns.push({ col, row, group, secret: true }); }
      else if (kind === PLATE) b.stamp(parts.plate, at);
      else if (kind === SEAL) b.stamp(parts.seal, at);
      else if (kind === MIST) this.mists.push({ col, row, group });
      else if (kind === GILDED_GATE || kind === CRIMSON_GATE || kind === UMBRAL_DOOR) {
        // The way through runs between whichever neighbours can be stood on.
        const free = (c, r) => (look(c, r) === VOID || look(c, r) === WALL || look(c, r) === PILLAR ? 0 : 1);
        const across = free(col - 1, row) + free(col + 1, row) > free(col, row - 1) + free(col, row + 1);
        const own = multiply(at, turn(across ? Math.PI / 2 : 0));
        if (kind === CRIMSON_GATE) b.stamp(parts.crimson_posts, own);
        else b.stamp(parts[kind === GILDED_GATE ? "door_posts" : "umbra_posts"], multiply(own, scale(1, 1.65, 1.2)), kind === GILDED_GATE ? { hex: "#f0dcb0" } : {});
        this.gates.push({ kind, col, row, group, model: own, folded: isBack });
      }
    };
    // Subtle color-keyed rim strip around a dual-hinge flap's underside so A (amber-gold) vs. B (indigo-silver) read at a glance.
    const addFlapRim = (group, col, row, hex, look) => {
      const b = this.groups[group].floor, at = translate(col - this.half[0], 0, row - this.half[1]);
      b.paint(hex);
      b.surface = 8;
      SIDES.forEach(([x, z], i) => {
        if (look(col + x, row + z) !== VOID) return;
        b.at(multiply(at, turn(i * Math.PI / 2)), () => block(b, [-0.5, 0.5], [-0.045, 0.02], [-0.5, -0.44], [0.45, 0.85]));
      });
    };
    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col++) {
        const onA = this.onFlap(col, row), onB = this.onFlapB(col, row), landA = this.landing(col, row), landB = this.landingB(col, row);
        // Ground that both flaps can come down on goes under with whichever does: right away where that flap has nothing to cover it with.
        const group = onA ? "top" : onB ? "topB" : landA && landB ? `crossed${back(col, row) === VOID ? "A" : ""}${backB(col, row) === VOID ? "B" : ""}` : landA ? (back(col, row) === VOID ? "holes" : "covered") : landB ? (backB(col, row) === VOID ? "holesB" : "coveredB") : "base";
        if (floor(col, row) !== VOID) lay(group, col, row, floor, 0);
        if (landA && back(col, row) !== VOID) {
          const grp = hasB && landB ? "backAB" : "back";
          lay(grp, col, row, afterA, 1);
          if (hasB) addFlapRim(grp, col, row, "#d9a038", afterA);
        }
        if (landB && backB(col, row) !== VOID) {
          const grp = landA ? "backBA" : "backB";
          lay(grp, col, row, afterB, 2);
          addFlapRim(grp, col, row, "#7b8ed4", afterB);
        }
      }
    }
    // The cliffs under a covered floor stay where they are.
    if (live) {
      this.groups.base.cliff.join(this.groups.covered.cliff);
      if (hasB) for (const name of ["coveredB", "crossed"]) this.groups.base.cliff.join(this.groups[name].cliff);
    } else {
      this.groups.base.cliff.floats = this.groups.base.cliff.floats.concat(this.groups.covered.cliff.floats);
      this.groups.covered.cliff.floats = [];
      if (hasB) {
        for (const name of ["coveredB", "crossed"]) {
          this.groups.base.cliff.floats = this.groups.base.cliff.floats.concat(this.groups[name].cliff.floats);
          this.groups[name].cliff.floats = [];
        }
      }
    }

    // Two biomes are sewn together wherever they meet.
    const sew = (look, fs) => {
      for (let row = 0; row < height; row++) {
        for (let col = 0; col < width; col++) {
          for (const [x, z] of [[1, 0], [0, 1]]) {
            if (!look(col, row) || !look(col + x, row + z) || biome(col, row, fs) === biome(col + x, row + z, fs)) continue;
            const cells = [[col, row], [col + x, row + z]];
            if (fs === 1 && !cells.some(([c, r]) => this.landing(c, r))) continue;
            if (fs === 2 && !cells.some(([c, r]) => this.landingB(c, r))) continue;
            const group = fs === 2 ? "backB" : fs === 1 ? "back" : cells.some(([c, r]) => this.onFlap(c, r)) ? "top" : cells.some(([c, r]) => this.onFlapB(c, r)) ? "topB" : cells.some(([c, r]) => this.landing(c, r)) ? "covered" : cells.some(([c, r]) => this.landingB(c, r)) ? "coveredB" : "base";
            const open = [-1, 1].map((way) => look(col + z * way, row + x * way) === VOID && look(col + x + z * way, row + z + x * way) === VOID);
            stitch(this.groups[group].floor, multiply(translate(col + x / 2 - this.half[0], isWet(look(col, row)) && isWet(look(col + x, row + z)) ? LEVEL + 0.035 : 0, row + z / 2 - this.half[1]), turn(x ? Math.PI / 2 : 0)), open, col * 3 + row, x === 1);
          }
        }
      }
    };
    sew(floor, 0);
    const drawKnuckles = (mode, size, hingePos, hex) => {
      const b = this.groups.base.floor;
      b.paint(hex);
      b.surface = 8;
      if (mode === LEFT_FLAP || mode === RIGHT_FLAP) {
        const inner = mode === LEFT_FLAP ? size : width - size - 1, outer = mode === LEFT_FLAP ? size - 1 : width - size;
        for (let row = 0; row < height; row++) {
          if (hasB && floor(inner, row) === VOID && floor(outer, row) === VOID && back(inner, row) === VOID) continue;
          if (!hasB && (floor(inner, row) === VOID || floor(outer, row) === VOID)) continue;
          for (const z of [-0.3, 0.3]) block(b, [hingePos - 0.05, hingePos + 0.05], [-0.1, 0.022], [row - this.half[1] + z - 0.09, row - this.half[1] + z + 0.09], [0.3, 1]);
        }
      } else if (mode === TOP_FLAP || mode === BOTTOM_FLAP) {
        for (let col = 0; col < width; col++) {
          for (const x of [-0.3, 0.3]) block(b, [col - this.half[0] + x - 0.09, col - this.half[0] + x + 0.09], [-0.1, 0.022], [hingePos - 0.05, hingePos + 0.05], [0.3, 1]);
        }
      }
    };
    if (foldMode) {
      sew(afterA, 1);
      drawKnuckles(foldMode, flap, this.hinge, "#d6a548");
    }
    if (hasB) {
      sew(afterB, 2);
      drawKnuckles(foldBMode, foldBFlap, this.hingeB, "#7b8ed4");
    }
    for (const group of Object.values(this.groups)) for (const name of ["floor", "walls", "cliff", "sea"]) {
      const made = live ? { floats: group[name].take() } : group[name];
      group[name] = made.floats.length ? upload(live && name !== "walls" ? made : fromAbove(made)) : null;
    }
  }

  /** Computes the pivot rotation matrix for a hinge edge (`left | right | top | bottom`). */
  #aboutHinge(mode, hingePos, angle) {
    if (mode === TOP_FLAP || mode === BOTTOM_FLAP) {
      return multiply(translate(0, HINGE, hingePos), nod(angle), translate(0, -HINGE, -hingePos));
    }
    return multiply(translate(hingePos, HINGE, 0), roll(angle), translate(-hingePos, -HINGE, 0));
  }

  /** Where each group is with Flap A at `p` (0..1), Flap B at `pB` (0..1), and logical `foldState` (0..4). `giveA` and `giveB` are how far each springs back from where it has landed, in half turns. */
  place(p, pB = 0, foldState = p > 0.5 ? 1 : 0, giveA = 0, giveB = 0) {
    const signA = this.foldMode === LEFT_FLAP || this.foldMode === BOTTOM_FLAP ? -1 : 1;
    const angle = Math.PI * (p > 0.5 ? p - giveA : p + giveA) * signA, over = this.#aboutHinge(this.foldMode, this.hinge, angle);
    const settle = smooth(0.5, 0.95, p), rise = smooth(0.3, 0.8, p);
    const aTop = foldState === 4, bTop = foldState === 3;
    const lipA = LIP + (aTop ? STACK_GAP : 0), lipB = LIP + (bTop ? STACK_GAP : 0);
    const backModel = multiply(this.#aboutHinge(this.foldMode, this.hinge, angle - Math.PI * signA), translate(0, lipA, 0));
    const out = {
      base: { model: identity(), walls: 1, cliff: 1 },
      covered: { model: translate(0, -0.21 * settle, 0), walls: 1 - settle * 0.98, cliff: 1 },
      holes: { model: translate(0, -7 * settle * settle, 0), walls: 1, cliff: 1, gone: p === 1 },
      top: { model: over, walls: 1 - rise * 0.98, cliff: 1 - smooth(0.35, 0.92, p) * 0.97 },
      bare: { model: over, walls: 1, cliff: 1 - 0.45 * smooth(0.35, 0.92, p) },
      back: { model: backModel, walls: Math.max(rise, 0.02), cliff: 1, rise, gone: p === 0 },
    };
    if (this.hasB) {
      const signB = this.foldBMode === LEFT_FLAP || this.foldBMode === BOTTOM_FLAP ? -1 : 1;
      const angleB = Math.PI * (pB > 0.5 ? pB - giveB : pB + giveB) * signB, overB = this.#aboutHinge(this.foldBMode, this.hingeB, angleB);
      const settleB = smooth(0.5, 0.95, pB), riseB = smooth(0.3, 0.8, pB);
      const backBModel = multiply(this.#aboutHinge(this.foldBMode, this.hingeB, angleB - Math.PI * signB), translate(0, lipB, 0));
      out.backAB = { model: backModel, walls: Math.max(rise, 0.02), cliff: 1, rise, gone: p === 0 || bTop };
      out.coveredB = { model: translate(0, -0.21 * settleB, 0), walls: 1 - settleB * 0.98, cliff: 1 };
      out.holesB = { model: translate(0, -7 * settleB * settleB, 0), walls: 1, cliff: 1, gone: pB === 1 };
      out.topB = { model: overB, walls: 1 - riseB * 0.98, cliff: 1 - smooth(0.35, 0.92, pB) * 0.97 };
      out.bareB = { model: overB, walls: 1, cliff: 1 - 0.45 * smooth(0.35, 0.92, pB) };
      out.backB = { model: backBModel, walls: Math.max(riseB, 0.02), cliff: 1, rise: riseB, gone: pB === 0 };
      out.backBA = { model: backBModel, walls: Math.max(riseB, 0.02), cliff: 1, rise: riseB, gone: pB === 0 || aTop };
      const sunkA = [0.21 * settle, 7 * settle * settle], sunkB = [0.21 * settleB, 7 * settleB * settleB];
      for (const [name, a, b] of [["crossed", 0, 0], ["crossedA", 1, 0], ["crossedB", 0, 1], ["crossedAB", 1, 1]]) {
        out[name] = { model: translate(0, -Math.max(sunkA[a], sunkB[b]), 0), walls: 1 - Math.max(a ? 0 : settle, b ? 0 : settleB) * 0.98, cliff: 1, gone: (a && p === 1) || (b && pB === 1) };
      }
    }
    return out;
  }

  /** Which chart the water of a group goes by: the one of the state it is seen in. What is on its way out keeps to the chart of the state that is ending,
   *  and what is on its way in already goes by that of the state to come. */
  seaSide(group, fs) {
    const a = fs === 1 || fs === 3 || fs === 4, b = fs === 2 || fs === 3 || fs === 4;
    switch (group) {
      case "top": case "covered": case "holes": return !a ? fs : fs === 1 ? 0 : 2;
      case "topB": case "coveredB": case "holesB": return !b ? fs : fs === 2 ? 0 : 1;
      case "crossed": case "crossedA": case "crossedB": case "crossedAB": return 0;
      case "back": case "backAB": return a ? fs : fs === 0 ? 1 : 4;
      case "backB": case "backBA": return b ? fs : fs === 0 ? 2 : 3;
      default: return fs;
    }
  }

  /** Whether what a group holds is what lies on top, for a logical `foldState`. */
  shows(group, fs) {
    const a = fs === 1 || fs === 3 || fs === 4, b = fs === 2 || fs === 3 || fs === 4;
    switch (group) {
      case "base": return true;
      case "top": case "covered": case "holes": return !a;
      case "topB": case "coveredB": case "holesB": return !b;
      case "crossed": case "crossedA": case "crossedB": case "crossedAB": return !a && !b;
      case "back": return a;
      case "backAB": return a && fs !== 3;
      case "backB": return b;
      case "backBA": return b && fs !== 4;
      default: return false;
    }
  }

  meshes() { return Object.values(this.groups).flatMap(({ floor, walls, cliff, sea }) => [floor, walls, cliff, sea]).filter(Boolean); }
}

/** What everything was doing a frame ago: three companions, and then the things. */
const blankWatch = () => ({ ready: false, fs: 0, fold: [0, 0], rest: [0, 0], echo: 0, flash: 0, lit: new Uint8Array(192), walled: new Uint8Array(3), ...Object.fromEntries(["x", "z", "lift", "fx", "fz", "ux", "uz"].map((name) => [name, new Float32Array(19)])), ...Object.fromEntries(["go", "flew", "flags"].map((name) => [name, new Uint8Array(19)])), kind: new Int8Array(19) });

/** Poses an island from Blood's flat numbers, as lists of things to draw. */
class Stage {
  island = null;
  items = [];
  ghosts = [];
  beams = [];
  patches = [];
  mists = [];
  /** Distant diorama backdrop instances: { mesh, model, tint, glow, midground }, drawn once before SKY and skipped by mirrors, shadows and corners. */
  backdrop = [];
  /** Static layout for the living diorama backdrop of the current room (built by the renderer on load). */
  backdropPlan = null;
  /** Eased vault-rib tint for Hall 4's dual-order ambient rim shift (neutral vellum-slate / warm / cool). */
  rimMood = [0.82, 0.82, 0.90];
  corners = [];
  waterMood = [1, 1, 1];
  skyMood = [1, 1, 1];
  obeliskClaimed = false;
  /** The water: { mesh, model, side }. */
  seas = [];
  /** The panes of the Standing Mirrors: { model, to, tone, flash, awake, plain }, where `to` is the spot on the island seen in it, or nothing but sky if it is plain. */
  panes = [];
  rocks = new Float32Array(ROCKS * 4);
  rafts = new Float32Array(RAFTS * 4);
  /** What each thing on the water was doing, by its place in the room. */
  #afloat = [];
  #prevProps = [];
  #pushHold = [0, 0, 0];
  /** What flies up, how the camera takes a blow, and whether both are to keep quiet, as while a move is taken back. */
  motes = null;
  feel = null;
  hush = false;
  /** Told of everything that lands, opens or strikes: (what, x, z, how hard). */
  onImpact = null;
  /** How far the room has woken, from 0 to 1: the more of it stands open, and the nearer the Cartographer is to the way out. */
  wake = 0;
  #was = blankWatch();
  #raw = new Float32Array(RAYS - CAST);
  #heave = null;
  #slip = { left: 0, long: 1, by: new Float32Array(RAYS - CAST), fold: 0, foldB: 0 };
  /** Springs that are still swinging: the two flaps, everything that was set down, and the three companions. */
  #flaps = [{ age: 1e9, far: 0, long: 1 }, { age: 1e9, far: 0, long: 1 }];
  #jolts = Array.from({ length: 16 }, () => ({ age: 1e9, long: 1, hop: 0, tilt: 0, squash: 0, x: 0, z: 0 }));
  #braces = Array.from({ length: 3 }, () => ({ age: 1e9, long: 1, squash: 0, tilt: 0 }));
  #spray = 0;
  #creasePulse = 0;
  #creasePulseWhich = "A";
  /** The light in each cell, as the shader reads it, eased so that nothing blinks. */
  cells = new Uint8Array(16 * 12 * 4);
  #light = new Float32Array(16 * 12 * 4);
  #open = new Map();
  #figures = [createFigure(), createFigure(), createFigure()];
  #lastNodes = [[], [], []];
  /** The cell under the mouse, and the one being walked to, as { col, row }. */
  hover = null;
  target = null;
  still = false;
  /** Changes whenever a shadow might. */
  mark = "";

  constructor(parts) { this.parts = parts; }

  /** Puts another island in place. With `keep` it is the same one with something altered, and its light, its gates and its figures stay as they are. */
  settle(island, keep) {
    this.island = island;
    this.#afloat = [];
    this.#prevProps = [];
    this.#pushHold = [0, 0, 0];
    this.#creasePulse = 0;
    this.#was.ready = false;
    this.#heave = null;
    this.#slip.left = 0;
    for (const one of [...this.#flaps, ...this.#jolts, ...this.#braces]) one.age = 1e9;
    this.motes?.clear();
    const dom = island.biome ?? 0;
    this.waterMood = [...BIOME_WATER[dom]];
    this.skyMood = island.hasObelisk && !this.obeliskClaimed ? [...OBELISK_SKY] : [...BIOME_SKY[dom]];
    if (!keep) this.rimMood = [0.82, 0.82, 0.90];
    if (keep) return;
    this.wake = 0;
    this.#light.fill(0);
    this.#open.clear();
    this.#figures = [createFigure(), createFigure(), createFigure()];
    this.#lastNodes = [[], [], []];
    this.hover = this.target = null;
  }

  /** The height of the floor someone stands on, accounting for stacked dual-hinge elevation. */
  ground(col, folded, row = 0) {
    const fs = typeof folded === "number" ? folded : (folded ? 1 : 0);
    const c = Math.round(col), r = Math.round(row);
    const onA = (fs === 1 || fs === 3 || fs === 4) && this.island.landing(c, r);
    const onB = (fs === 2 || fs === 3 || fs === 4) && this.island.landingB(c, r);
    if (fs === 3 && onB) return LIP + STACK_GAP;
    if (fs === 4 && onA) return LIP + STACK_GAP;
    return onA || onB ? LIP : 0;
  }

  /** The height of whatever lies at a place, floor or water. */
  level(col, row, folded) {
    const { island } = this, [x, z] = [Math.floor(col), Math.floor(row)], at = (c, r) => (isWet(island.floorAt(c, r, folded)) ? LEVEL : 0) + this.ground(c, folded, r);
    return mix(mix(at(x, z), at(Math.ceil(col), z), col - x), mix(at(x, Math.ceil(row)), at(Math.ceil(col), Math.ceil(row)), col - x), row - z);
  }

  /** How high somebody stands who may be on a raft or a boulder, or stepping onto one. */
  #footing(col, row, folded) {
    let high = this.ground(col, folded, row), least = 0.75;
    for (const { at, top } of this.#afloat.filter(Boolean)) {
      if (top === null) continue;
      const far = Math.max(Math.abs(at[0] - col), Math.abs(at[1] - row));
      if (far < least) [least, high] = [far, mix(top, this.ground(col, folded, row), smooth(0.25, 0.75, far))];
    }
    return high;
  }

  /** Where companion `who` stands on the island, at about the height of its chest. */
  spot(state, who) {
    const at = CAST + who * 6, { half } = this.island;
    return state[at] ? [state[at + 1] - half[0], 0.36 + state[at + 3], state[at + 2] - half[1]] : null;
  }

  /** Triggers a brief (~180 ms) resisted-crease shudder and seam glow when a fold is blocked. */
  pulseCrease(which = "A") { this.#creasePulse = 180; this.#creasePulseWhich = which === "B" ? "B" : "A"; }

  /** A move is taken back while something was still under way: from where it was seen, everything slides over to the way back, and nothing jumps. */
  slide(before, after, long = 90) {
    const { by } = this.#slip;
    for (let i = 0; i < by.length; i++) {
      const off = i % 6 >= 1 && i % 6 <= 3 && before[CAST + i - (i % 6)] ? before[CAST + i] - after[CAST + i] : 0;
      by[i] = Math.abs(off) < 2.5 ? off : 0;
    }
    Object.assign(this.#slip, { left: long, long, fold: before[0] - after[0], foldB: before[14] - after[14] });
  }

  /** The same numbers, as they are to be seen: a heave gathers way slowly, as all that stone would. Nothing moves in between, so nothing is copied. */
  #shaped(state, ms) {
    const raw = this.#raw, slip = this.#slip, mason = 6, dx = state[CAST + mason + 1] - raw[mason + 1], dz = state[CAST + mason + 2] - raw[mason + 2], step = Math.abs(dx) + Math.abs(dz);
    const frac = (n) => Math.abs(n - Math.round(n)) > 0.0005;
    let pushed = false;
    if (this.#was.ready && !this.hush && step > 0.0005 && step < 0.85) {
      for (let i = 18; i < 18 + state[11] * 6; i += 6) if (Math.abs(state[CAST + i + 1] - raw[i + 1] - dx) + Math.abs(state[CAST + i + 2] - raw[i + 2] - dz) < 0.001) pushed = true;
      this.#heave = pushed ? { x: Math.sign(Math.round(dx * 1e4)), z: Math.sign(Math.round(dz * 1e4)) } : null;
    } else if (!frac(state[CAST + mason + 1]) && !frac(state[CAST + mason + 2])) this.#heave = null;
    raw.set(state.subarray(CAST, RAYS));
    if (!this.#heave && slip.left <= 0) return state;
    const out = state.slice();
    if (this.#heave && !this.hush) {
      const { x, z } = this.#heave, k = x ? 1 : 2, way = x || z, own = state[CAST + mason + k], done = way > 0 ? own - Math.floor(own) : Math.ceil(own) - own, off = (done ** 1.32 - done) * way;
      if (done > 0) {
        out[CAST + mason + k] += off;
        for (let i = PROPS; i < PROPS + state[11] * 6; i += 6) {
          const n = state[i + k], gone = way > 0 ? n - Math.floor(n) : Math.ceil(n) - n;
          if (gone > 0 && Math.abs(gone - done) < 0.002) out[i + k] += off;
        }
      }
    }
    if (slip.left > 0) {
      const share = (slip.left / slip.long) ** 2;
      for (let i = 0; i < slip.by.length; i++) out[CAST + i] += slip.by[i] * share;
      out[0] = clamp(out[0] + slip.fold * share);
      out[14] = clamp(out[14] + slip.foldB * share);
      slip.left -= ms;
    }
    return out;
  }

  /** Sets one of the springs going. */
  #strike(one, long, how) { Object.assign(one, { age: 0, long }, how); }

  /** `state` and `shores` are what Blood writes with `folded_read_state` and `folded_read_shores`. */
  pose(state, ms, time, shores) {
    state = this.#shaped(state, ms);
    for (const one of [...this.#flaps, ...this.#jolts, ...this.#braces]) one.age += ms;
    const [giveA, giveB] = this.#flaps.map(({ age, far, long }) => (this.still ? 0 : far * Math.abs(spring(age, long))));
    const { island, parts } = this, { half, width, height } = island, fold = state[0], foldB = state[14] || 0, foldState = state[13] | 0, folded = foldState, turning = (fold > 0 && fold < 1) || (foldB > 0 && foldB < 1);
    if (this.#creasePulse > 0) this.#creasePulse = Math.max(0, this.#creasePulse - ms);
    const pulse = this.#creasePulse > 0 && island.foldMode ? Math.sin((this.#creasePulse / 180) * Math.PI) : 0;
    const isPulseB = this.#creasePulseWhich === "B" && island.hasB;
    const aFolded = foldState === 1 || foldState === 3 || foldState === 4;
    const bFolded = foldState === 2 || foldState === 3 || foldState === 4;
    const tugA = pulse && !isPulseB && !this.still ? pulse * 0.028 * (aFolded ? -1 : 1) : 0;
    const tugB = pulse && isPulseB && !this.still ? pulse * 0.028 * (bFolded ? -1 : 1) : 0;
    const groups = island.place(Math.min(Math.max(fold + tugA, 0), 1), Math.min(Math.max(foldB + tugB, 0), 1), foldState, giveA, giveB);
    const ease = (speed) => (this.still ? 1 : 1 - Math.exp(-ms / speed));
    const items = (this.items = []), ghosts = (this.ghosts = []);
    this.beams = [];
    this.patches = [];
    this.mists = [];
    this.backdrop = [];
    this.seas = [];
    this.panes = [];
    this.rocks.fill(0);
    this.rafts.fill(99);
    const add = (mesh, model, { tint = WHITE, glow = 0, alpha = 1, walls = 0, shadow = true, late = false, tinted = 1, still = false, first = 0, count = mesh?.count ?? 0 } = {}) => items.push({ mesh, model, tint, glow, alpha, walls, shadow, late, tinted, still, first, count });

    // Light first, as walls need it.
    const lit = (col, row) => state[LIT + row * PITCH + col];
    let bathed = false;
    for (let i = 0; i < 16 * 12; i++) {
      for (let k = 0; k < 4; k++) {
        const wanted = i % 16 < width && i / 16 < height && (state[LIT + i] >> k) & 1 ? state[6] : 0, at = i * 4 + k;
        this.#light[at] += (wanted - this.#light[at]) * ease(70);
        if (Math.abs(wanted - this.#light[at]) < 0.004) this.#light[at] = wanted;
        this.cells[at] = Math.round(this.#light[at] * 255);
        if (k === 1 && this.cells[at] > 5) bathed = true;
      }
    }

    for (const [name, { floor, walls, cliff, sea }] of Object.entries(island.groups)) {
      const own = groups[name];
      if (own.gone) continue;
      if (floor) add(floor, own.model, { still: true });
      if (sea) this.seas.push({ mesh: sea, model: own.model, side: island.seaSide(name, foldState), still: true });
      if (cliff) add(cliff, multiply(own.model, translate(0, -TILE, 0), scale(1, own.cliff, 1), translate(0, TILE, 0)), { late: true, still: true });
      if (walls) {
        const model = multiply(own.model, scale(1, own.walls, 1));
        add(walls, model, { walls: 1, still: true });
        if (bathed) ghosts.push({ mesh: walls, model, tint: WHITE, glow: 0, alpha: 1, walls: 2, still: true });
      }
    }

    for (const gate of island.gates) {
      const own = groups[gate.group];
      if (own.gone) continue;
      const showing = island.shows(gate.group, foldState);
      const key = `${gate.group}${gate.col},${gate.row}`, wanted = showing && lit(gate.col, gate.row) & 16 ? 1 : 0;
      const was = this.#open.get(key) ?? wanted, open = Math.abs(wanted - was) < 0.003 ? wanted : was + (wanted - was) * ease(110);
      this.#open.set(key, open);
      const base = multiply(own.model, gate.group === "base" ? identity() : scale(1, own.walls, 1), gate.model);
      if (gate.kind === CRIMSON_GATE) {
        add(parts.crimson_bars, multiply(base, translate(0, -0.6 * open, 0)), { glow: 0.5 });
      } else {
        const leaf = gate.kind === GILDED_GATE ? parts.door_leaf : parts.umbra_leaf, at = gate.kind === GILDED_GATE ? 0.44 : 0.41;
        for (const way of [0, 1]) add(leaf, multiply(base, turn(way * Math.PI), translate(-at, 0, 0), turn((way ? -1 : 1) * open * 1.62), scale(1, 1.65, 1.2)));
      }
    }

    const count = state[11];
    this.#float(state, ms, time, folded);
    for (let i = 0; i < count; i++) {
      const at = PROPS + i * 6, kind = state[at], [col, row, lift, flags, look] = state.subarray(at + 1, at + 6), fixed = (flags & 1) !== 0;
      // By the rules a block is loose as soon as the flap is past upright, but it rides on it until that has landed. Nothing else
      // can be there: whatever stands in the way keeps the flap from turning.
      const belowA = (flags & 2) !== 0 || (fold > 0 && fold < 1 && island.landing(Math.round(col), Math.round(row)));
      const belowB = (flags & 8) !== 0 || (island.hasB && foldB > 0 && foldB < 1 && island.landingB(Math.round(col), Math.round(row)));
      const below = belowA || belowB;
      const own = belowB ? groups.backB : belowA ? groups.back : null;
      if (own?.gone) continue;
      const floating = this.#afloat[i], standing = kind >= MIRROR_VERT && kind <= ECHO_HORIZ;
      const y = floating ? floating.high : (below ? 0 : standing ? this.#footing(col, row, folded) : this.ground(col, folded, row)) + lift;
      const model = multiply(own ? own.model : identity(), translate(col - half[0], y + this.#ride(col, row, foldState, giveA, giveB), row - half[1]), own ? scale(1, Math.max(own.rise, 0.02), 1) : identity(), this.#settling(i));
      if (kind === PUSH_BLOCK) add(parts.push_block, model);
      else if (kind === MIRROR_SLASH || kind === MIRROR_BACK) {
        const aboard = this.#afloat.some((other) => other?.raft && Math.hypot(other.at[0] - col, other.at[1] - row) < 0.6);
        const prismModel = multiply(own ? own.model : identity(), translate(col - half[0], below ? lift : this.#footing(col, row, folded) + lift, row - half[1]), own ? scale(1, Math.max(own.rise, 0.02), 1) : identity(), this.#settling(i), scale(aboard ? 0.88 : 1), turn((kind === MIRROR_BACK ? 1 : -1) * Math.PI / 4));
        add(parts.mirror, prismModel);
      }
      else if (kind === BOULDER) add(fixed ? parts.rock : parts.boulder, multiply(model, turn((chance(i, 7) + floating.rolled) * Math.PI * 2)));
      else if (kind === RAFT) add(parts.raft, multiply(model, nod(floating.pitch + floating.dipZ), roll(floating.dipX)));
      else if (standing) {
        const echo = kind >= ECHO_VERT, across = kind === MIRROR_HORIZ || kind === ECHO_HORIZ, aboard = this.#afloat.some((other) => other?.raft && Math.hypot(other.at[0] - col, other.at[1] - row) < 0.6);
        const own = multiply(model, scale(aboard ? 0.84 : 1), turn(across ? -Math.PI / 2 : 0));
        if (fixed) add(parts.pillar, multiply(model, scale(1.12, 0.05, 1.12)));
        add(echo ? parts.echo_frame : parts.mirror_frame, own);
        const asked = shores[6] > 0 && shores[6] < 3 && shores[7] === i, here = CAST + state[2] * 6;
        for (const way of [1, -1]) {
          // The glass on the active companion's side shows where it leads. The other side shows where that companion stands.
          const side = across ? state[here + 2] - row : state[here + 1] - col;
          const far = asked ? -side * (Math.sign(side) === way ? 1 : -1) : -2 * way, to = across ? [col, row + far] : [col + far, row];
          this.panes.push({ model: multiply(own, turn(way > 0 ? 0 : Math.PI)), to: asked && Math.sign(side) !== way ? [state[here + 1], state[here + 2]] : to, tone: echo ? AMETHYST : SILVER, flash: shores[10] * (echo ? 0.6 : 1), awake: asked ? 1 : 0, plain: turning });
        }
      }
      else if (kind === EMITTER) {
        const colour = look & 3, dir = look >> 2, aim = multiply(model, turn((dir - 1) * Math.PI / 2)), on = (flags & 4) !== 0;
        // One that is bolted down stands on a slab of obsidian.
        if (fixed) add(parts.pillar, multiply(model, scale(1.0, 0.16, 1.0)));
        add(parts.emitter, multiply(aim, translate(0, fixed ? 0.05 : 0, 0)), { tint: fixed ? [0.72, 0.62, 0.62] : WHITE });
        add(parts.lens, multiply(aim, translate(0, fixed ? 0.05 : 0, 0)), { tint: TONES[colour], glow: on ? 0.7 : -0.8 });
      }
    }

    // Update sky tint for unclaimed Ancient Obelisks.
    const wantSky = island.hasObelisk && !this.obeliskClaimed ? OBELISK_SKY : BIOME_SKY[island.biome ?? 0];
    this.skyMood = wantSky;

    // Track prop deltas to detect active pushing & Violet launches.
    const movedProps = [];
    const curProps = [];
    for (let i = 0; i < count; i++) {
      const at = PROPS + i * 6, [col, row] = state.subarray(at + 1, at + 3);
      curProps.push([col, row]);
      const prev = this.#prevProps[i];
      if (prev) {
        const pdx = col - prev[0], pdz = row - prev[1], pdist = Math.hypot(pdx, pdz);
        if (pdist > 0.002 && pdist < 0.85) movedProps.push({ col, row, dx: pdx, dz: pdz });
      }
    }
    this.#prevProps = curProps;

    const wonNow = state[5] === 1;
    for (let who = 0; who < 3; who++) {
      const at = CAST + who * 6, own = this.#figures[who];
      if (!state[at]) continue;
      const [col, row, lift, leanX, leanZ] = state.subarray(at + 1, at + 6);
      const isPushingNow = movedProps.some((p) => {
        const vx = p.col - col, vz = p.row - row, d = Math.hypot(vx, vz);
        return d < 1.55 && (vx * p.dx + vz * p.dz) > 0;
      });
      if (isPushingNow) this.#pushHold[who] = 0.24;
      else if (this.#pushHold[who] > 0) this.#pushHold[who] = Math.max(0, this.#pushHold[who] - ms / 1000);
      const aboard = who !== WRAITH && this.#afloat.some((other) => other?.raft && Math.hypot(other.at[0] - col, other.at[1] - row) < 0.65);

      stepFigure(own, {
        col, row, leanX, leanZ, ms,
        pushing: this.#pushHold[who] > 0 && lift < 0.02,
        celebrating: wonNow && who === CARTOGRAPHER,
        aboard,
        still: this.still,
        easeFn: ease,
      });

      const over = isWet(island.floorAt(Math.round(col), Math.round(row), folded)), foot = who === WRAITH ? this.ground(col, folded, row) : this.#footing(col, row, folded);
      const hover = who === WRAITH ? 0.075 + (over ? 0.02 : 0) + (this.still ? 0 : 0.018 * Math.sin(time * 1.8)) : 0;
      const y = foot + lift + hover;
      const baseModel = multiply(translate(col + leanX - half[0], y, row + leanZ - half[1]), turn(own.facing), this.#bearing(who, own, col, row, lift, aboard, time), scale(who === MASON ? 1.12 : 1.18));
      const nodes = poseHeroNodes(who, own, baseModel, time);
      this.#lastNodes[who] = nodes;

      const mesh = who === MASON ? parts.mason : who === WRAITH ? parts.wraith : parts.cartographer;
      const ranges = mesh.ranges ?? {};
      for (const { node, model } of nodes) {
        const range = ranges[node];
        if (!range) continue;
        if (who === WRAITH) {
          if (node === "core") add(mesh, model, { glow: 1.2, shadow: false, first: range.first, count: range.count });
          else add(mesh, model, { alpha: 0.52, shadow: false, tint: [0.75, 1, 1.1], glow: 0.14, first: range.first, count: range.count });
        } else {
          // walls: -1 activates lean character shading (wrapped key-light + subtle silhouette edge) in both Crisp and High.
          add(mesh, model, { tinted: 0.3, walls: -1, first: range.first, count: range.count });
        }
      }
      own.model = [y, 0];

      // Subtle grounded contact shadow beneath plinth-free boots (or hovering wraith).
      const shadowScale = who === WRAITH ? 0.34 : who === MASON ? 0.44 : 0.36;
      const shadowAlpha = who === WRAITH ? 0.24 : Math.max(0.14, 0.40 - lift * 0.6);
      this.patches.push({ at: [col + leanX - half[0], (who === WRAITH ? Math.max(this.level(col, row, folded), foot) : foot) + 0.012, row + leanZ - half[1]], size: shadowScale, kind: 5, look: [0.08, 0.09, 0.16, shadowAlpha] });

      // A breath of chalk under each boot. The Wraith has none.
      if (own.footstep && this.motes && !this.hush && who !== WRAITH && !over && !aboard && lift < 0.02) this.motes.emit(DUST, who === MASON ? 2 : 1, col - half[0] + Math.cos(own.facing) * 0.08 * own.stepFoot, foot + 0.02, row - half[1] + Math.sin(own.facing) * 0.08 * own.stepFoot, 0, 0.22, 0, 0.12, this.#grit, foot, 0.03, who === MASON ? 1 : 0.8);
      if (state[2] === who) {
        this.patches.push({ at: [col - half[0], (who === WRAITH ? this.level(col, row, folded) : foot) + 0.03, row - half[1]], size: this.still ? 0.66 : 0.66 + 0.015 * Math.sin(time * 3), kind: 0, look: [...RINGS[who], 0.95] });
      }
    }

    this.#mirrored(state, shores, time, folded);

    for (const [cell, strength] of [[this.hover, 0.55], [this.target, 1]]) {
      if (cell) this.patches.push({ at: [cell.col - half[0], Math.max(this.level(cell.col, cell.row, folded), this.#footing(cell.col, cell.row, folded) - (isWet(island.floorAt(cell.col, cell.row, folded)) && this.#footing(cell.col, cell.row, folded) === this.ground(cell.col, folded, cell.row) ? 9 : 0)) + (island.floorAt(cell.col, cell.row, folded) === WALL ? 0.62 : 0.035), cell.row - half[1]], size: 0.5, kind: 1, look: [1.3, 1.05, 0.55, strength] });
    }
    if (pulse > 0) {
      const pMode = isPulseB ? island.foldBMode : island.foldMode;
      const pHinge = isPulseB ? island.hingeB : island.hinge;
      const pColor = isPulseB ? [0.58, 0.72, 1.35] : [1.25, 0.85, 0.25];
      if (pMode === TOP_FLAP || pMode === BOTTOM_FLAP) {
        for (let col = 0; col < width; col++) {
          this.patches.push({ at: [col - half[0], 0.045, pHinge], size: 0.42 + pulse * 0.14, kind: 6, seed: col * 1.1, look: [...pColor, 0.72 * pulse] });
        }
      } else {
        for (let row = 0; row < height; row++) {
          this.patches.push({ at: [pHinge, 0.045, row - half[1]], size: 0.42 + pulse * 0.14, kind: 6, seed: row * 1.1, look: [...pColor, 0.72 * pulse] });
        }
      }
    }
    this.#watch(state, shores, ms, foldState);
    this.motes?.tick(ms);
    for (const { col, row, group, secret } of island.columns) {
      const own = groups[group];
      if (own.gone || (group !== "base" && turning)) continue;
      const x = col - half[0], z = row - half[1], won = state[5] === 1 && Math.round(state[CAST + 1]) === col && Math.round(state[CAST + 2]) === row;
      this.beams.push({ from: [x, 0.05, z], to: [x, won ? 2.6 : secret ? 1.9 : 1.25, z], wide: won ? 0.42 : 0.3 + (secret ? 0 : 0.07 * this.wake), kind: secret ? 8 : 4, bright: won ? 1.1 : 0.55 + (secret ? 0 : 0.4 * this.wake), start: 0 });
    }
    for (const { col, row, group } of island.mists) {
      if (groups[group].gone) continue;
      // Gold light burns it away.
      const thick = 1 - 0.86 * this.#light[(row * 16 + col) * 4];
      for (let i = 0; i < 5; i++) this.mists.push({ at: [col - half[0], 0.06 + i * 0.13, row - half[1]], size: 0.72 - i * 0.05, kind: 2, seed: i, look: [1.12, 1.08, 1.24, thick * (0.8 - i * 0.09)] });
    }

    const rayEnds = new Map();
    let beamSympathy = false;
    for (let i = 0; i < state[9]; i++) {
      const at = RAYS + i * 6, [colour, fromCol, fromRow, toCol, toRow] = state.subarray(at, at + 5);
      const from = [fromCol - half[0], BEAM_HIGH, fromRow - half[1]], to = [toCol - half[0], BEAM_HIGH, toRow - half[1]];
      if ((colour === 0 || colour === 3) && state[6] > 0.01) beamSympathy = true;
      this.beams.push({ from, to, wide: 0.2, kind: colour, bright: state[6], start: 0 });
      // Crisp luminous impact flares at beam endpoints and 90-degree mirror bounce vertices.
      const k = `${Math.round(toCol * 4)},${Math.round(toRow * 4)}`;
      if (!rayEnds.has(k)) {
        rayEnds.set(k, true);
        const tone = TONES[colour] ?? WHITE;
        this.patches.push({ at: [to[0], BEAM_HIGH + 0.01, to[2]], size: 0.28, kind: 6, seed: i * 1.3, look: [tone[0] * 1.25 + 0.2, tone[1] * 1.25 + 0.2, tone[2] * 1.25 + 0.2, state[6] * 0.9] });
      }
    }
    this.#poseBackdrop(state, ms, time, fold, foldB, foldState, beamSympathy, shores);
    // The tip of a turning flap has to stay in sight.
    const x = island.width / 2, z = island.height / 2;
    this.corners = [-1, 1].flatMap((a) => [-1, 1].map((b) => [a * (x - 0.3), -0.7, b * (z - 0.15)]));
    // So has the tip of an Obelisk.
    for (const { col, row, group, secret } of island.columns) if (secret && !groups[group].gone && (group === "base" || fold === 0 || fold === 1)) this.corners.push([col - half[0], 1.5, row - half[1] - 0.2]);
    if (fold > 0 && fold < 1) {
      const long = island.flap, angle = Math.PI * fold, way = island.foldMode === LEFT_FLAP ? -1 : 1;
      for (const side of [-z, z]) this.corners.push([island.hinge + way * Math.cos(angle) * long, Math.sin(angle) * long, side]);
    }
    this.mark = `${fold} ${foldB} ${foldState} ${Array.from(state.subarray(CAST, RAYS), (n) => n.toFixed(3)).join()} ${[...this.#open.values()].join()} ${this.#figures.map(({ facing }) => facing.toFixed(2))} ${this.#afloat.map((a) => (a && !a.raft ? a.high.toFixed(3) : ""))} ${giveA.toFixed(4)} ${giveB.toFixed(4)} ${this.#jolts.some(({ age, long }) => age < long) ? time.toFixed(3) : ""}`;
  }

  /** Builds this frame's stage.backdrop instances: merged static collar + far landmark, instanced corners, arcs, weights and accents. */
  #poseBackdrop(state, ms, time, fold, foldB, foldState, beamSympathy, shores) {
    const plan = this.backdropPlan, out = this.backdrop;
    if (!plan?.kind) return;
    if (plan.merged) out.push({ mesh: plan.merged, model: identity(), tint: WHITE, glow: 0 });
    const pulse = beamSympathy ? 0.12 * (0.75 + 0.25 * Math.sin(time * 4.0)) : 0;
    const ease = this.still ? 1 : 1 - Math.exp(-Math.max(ms, 1) / 180);
    // Active beam colours (0 gold, 1 emerald, 2 violet, 3 crimson) for Hall 6 collimator corners and the Mirror dish.
    const tone = [0, 0, 0, 0];
    for (let i = 0; i < state[9]; i++) { const c = Math.round(state[RAYS + i * 6]); if (c >= 0 && c < 4 && state[6] > 0.01) tone[c] = 1; }
    for (let i = 0; i < plan.corners.length; i++) {
      const corner = plan.corners[i];
      let tint = corner.tint, glow = pulse;
      if (plan.beamCorners && tone[i]) {
        const t = TONES[i], wave = 0.6 + 0.4 * Math.sin(time * 2.4 + i * 1.7);
        tint = corner.tint.map((n, k) => n * (1 + 0.10 * tone[i]) + t[k] * 0.16 * tone[i] * wave);
        glow = pulse + 0.08 * tone[i] * wave;
      }
      out.push({ mesh: plan.cornerMesh, model: corner.model, tint, glow });
    }
    // Eased arc tint: Hall 4 dual-order rim shift, or Hall 8 warm ivory-gold mending.
    let want = plan.arcTint;
    if (plan.kind === "hall4") want = foldState === 3 ? [1.12, 0.84, 0.62] : foldState === 4 ? [0.66, 0.78, 1.14] : [0.82, 0.82, 0.90];
    else if (plan.mendMood) want = plan.mendMood();
    if (want) {
      if (!plan.mood) plan.mood = [...want];
      for (let i = 0; i < 3; i++) plan.mood[i] += (want[i] - plan.mood[i]) * ease;
      if (plan.kind === "hall4") this.rimMood = plan.mood;
    }
    const arcTint = plan.mood ?? plan.arcTint;
    const arcGlow = plan.mendGlow ? plan.mendGlow() : 0;
    const wingTilt = plan.hall8 ? 0.055 * (Math.sin(Math.PI * clamp(fold, 0, 1)) - Math.sin(Math.PI * clamp(foldB, 0, 1))) : 0;
    for (let i = 0; i < plan.arcs.length; i++) {
      const arc = plan.arcs[i];
      const model = wingTilt ? multiply(translate(0, plan.arcY, 0), turn(arc.angle), nod(wingTilt * (i % 2 ? -1 : 1))) : arc.model;
      out.push({ mesh: plan.arcMesh, model, tint: arcTint, glow: arcGlow, midground: true });
    }
    const liftA = 0.65 * Math.sin(Math.PI * clamp(fold, 0, 1)), liftB = -0.65 * Math.sin(Math.PI * clamp(foldB, 0, 1));
    for (const weight of plan.weights) {
      const lift = weight.side === 1 ? liftA : liftB;
      out.push({ mesh: plan.weightMesh, model: lift ? multiply(translate(0, lift, 0), weight.model) : weight.model, tint: weight.tint, glow: 0 });
    }
    if (plan.accents.length) {
      let bob = plan.bob ?? 0, weir = plan.weir ?? 0, ring = plan.ringActive ?? 0, dish = plan.dishTilt ?? 0;
      if (plan.kind === "tide") {
        // Buoy-weir bobs gently on a sailing raft or a dredged boulder; Hall 5 shifts its weir height with the dual fold order.
        let moving = 0;
        for (const a of this.#afloat) if (a?.dredged) moving = 1;
        const count = state[11] | 0, prev = plan.prevProps ?? (plan.prevProps = []);
        for (let i = 0; i < count; i++) {
          const at = PROPS + i * 6, kind = Math.round(state[at]), col = state[at + 1], row = state[at + 2], was = prev[i];
          if (was && (kind === RAFT || kind === BOULDER) && Math.hypot(col - was[0], row - was[1]) > 0.0015) moving = 1;
          prev[i] = [col, row];
        }
        prev.length = count;
        plan.bob = bob = bob + (moving - bob) * ease;
        const wantWeir = plan.hall === 5 ? (foldState === 3 ? 0.28 : foldState === 4 ? -0.28 : 0) : 0;
        plan.weir = weir = weir + (wantWeir - weir) * ease;
      } else if (plan.kind === "canyon") {
        // Astrolabe rings rotate subtly, faster when a gate unlocks (open gate or active Gold/Crimson ray).
        let gate = 0;
        for (const v of this.#open.values()) gate = Math.max(gate, v);
        plan.ringActive = ring = ring + (Math.max(gate, beamSympathy ? 1 : 0) - ring) * ease;
        plan.ringAngle = (plan.ringAngle ?? 0) + (this.still ? 0 : Math.max(ms, 0) / 1000) * (0.14 + 0.95 * ring);
      } else if (plan.kind === "mirror") {
        // Reflector dishes tilt subtly on a Violet launch or an active Echo.
        const active = tone[2] > 0 || Boolean(shores && shores[6] === 2);
        plan.dishTilt = dish = dish + ((active ? 0.24 : 0) - dish) * ease;
      }
      const pinned = plan.kind === "spine" && plan.hall7 ? clamp(plan.progress, 0, 6) / 6 : 0;
      for (const a of plan.accents) {
        let model, glow = 0;
        if (plan.kind === "tide") {
          const y = a.y + weir + Math.sin(time * 1.25 + a.phase) * 0.035 + bob * 0.15 * Math.sin(time * 3.4 + a.phase * 1.7);
          model = multiply(translate(a.x, y, a.z), turn(a.phase * 0.6), roll(bob * 0.06 * Math.sin(time * 2.7 + a.phase)));
          glow = 0.05 * bob;
        } else if (plan.kind === "canyon") {
          model = multiply(translate(a.x, a.y + Math.sin(time * 1.4 + a.phase) * 0.025, a.z), turn(a.phase + (plan.ringAngle ?? 0)));
          glow = 0.07 * ring;
        } else if (plan.kind === "mirror") {
          model = multiply(translate(a.x, a.y, a.z), turn(a.phase * 0.5), nod(dish), roll(dish * 0.55 * Math.sin(a.phase)));
          glow = 0.10 * (dish / 0.24);
        } else if (plan.kind === "spine") {
          // Hall 7 stitch pins tighten and glow per solved star; Hall 8 glows warm ivory-gold when the Atlas is mended.
          const warm = plan.hall8 && plan.mended ? 1 : 0, sc = 1 + 0.03 * pinned, sy = 1 - 0.05 * pinned;
          model = multiply(translate(a.x, a.y + Math.sin(time * 1.5 + a.phase) * 0.025 - 0.1 * pinned, a.z), turn(a.phase + 0.3), scale(sc, sy, sc));
          glow = 0.12 * pinned + warm * 0.08 * (0.8 + 0.2 * Math.sin(time * 2.6));
        } else {
          model = multiply(translate(a.x, a.y, a.z), turn(a.phase));
        }
        out.push({ mesh: plan.accentMesh, model, tint: a.tint, glow });
      }
    }
  }

  /** How high the paper lifts whatever stands on it, while it springs back. */
  #ride(col, row, fs, giveA, giveB) {
    if (!giveA && !giveB) return 0;
    const { island } = this, c = Math.round(col), r = Math.round(row), far = (mode, hinge) => Math.abs((mode === TOP_FLAP || mode === BOTTOM_FLAP ? row - island.half[1] : col - island.half[0]) - hinge);
    let high = 0;
    if (giveA && (fs === 1 || fs === 3 || fs === 4) && island.landing(c, r)) high = far(island.foldMode, island.hinge) * Math.PI * giveA;
    if (giveB && fs >= 2 && island.landingB(c, r)) high = Math.max(high, far(island.foldBMode, island.hingeB) * Math.PI * giveB);
    return high;
  }

  /** How something that was just set down still rocks. */
  #settling(i) {
    const one = this.#jolts[i];
    if (!one || one.age >= one.long || this.still) return identity();
    const s = spring(one.age, one.long, 1.6);
    return multiply(translate(0, one.hop * Math.abs(s), 0), nod(one.tilt * one.z * s), roll(-one.tilt * one.x * s), scale(1 + one.squash * s * 0.5, 1 - one.squash * s, 1 + one.squash * s * 0.5));
  }

  /** How a companion carries themself over what their joints already do: she skips a little, he bears down, and the glass drifts in an eight. */
  #bearing(who, own, col, row, lift, aboard, time) {
    if (this.still) return identity();
    const { pushBlend: push } = own, speed = aboard ? 0 : clamp(own.speed), off = Math.max(Math.abs(col - Math.round(col)), Math.abs(row - Math.round(row))), stride = lift > 0.02 ? 0 : Math.sin(off * Math.PI) * speed, brace = this.#braces[who], s = spring(brace.age, brace.long, 1.1), breath = Math.sin(time * 2.1 + who * 1.3) * (1 - speed);
    if (who === WRAITH) return multiply(translate(0.026 * Math.sin(time * 0.9), 0, 0.013 * Math.sin(time * 1.8)), nod(brace.tilt * s), roll(0.035 * Math.sin(time * 0.9 + 0.8)));
    const heavy = who === MASON, squash = (heavy ? 0.065 : 0.045) * push * (1 - lift) + brace.squash * s + (heavy ? 0.022 * (speed - stride) : 0) - 0.006 * breath - (heavy ? 0 : 0.02 * stride);
    return multiply(translate(0, heavy ? 0 : 0.034 * stride * (1 - push), 0), nod(-(heavy ? 0.10 * push + 0.03 * stride : 0.05 * push + 0.045 * stride) + brace.tilt * s), scale(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5));
  }

  /** The dust round here: pale over sandstone, and dark over pale stone. */
  get #grit() { return this.island.biome === 1 ? TINTS.sand : TINTS.chalk; }
  /** The colour of the water round here, once it is in the air. */
  get #water() { return this.island.biome === SHOALS ? TINTS.twilight : TINTS.sea; }

  /** Looks at what has changed since the last frame, and lets it be felt. Everything goes by what is seen to happen, and not by when a key was pressed. */
  #watch(state, shores, ms, fs) {
    // While the picture stands still, nothing happens in it.
    if (!ms) return;
    const { island, motes } = this, { half, width } = island, was = this.#was, count = Math.min(state[11], 16), quiet = !was.ready || this.hush || !motes;
    const { x: wx, z: wz, lift: wl, go, fx, fz, kind: wk, lit: wlit } = was;
    const tell = (what, x, z, hard = 1) => this.onImpact?.(what, x, z, hard);
    const blow = (weight, dx = 0, dz = 0, share = 1) => this.feel?.blow(weight, dx, dx || dz ? -dz * 0.7 : -1, share);
    let leanX = 0, leanZ = 0, begun = 0, ended = 0, lastDx = 0, lastDz = 0, lastX = 0, lastZ = 0;
    this.#spray += ms;
    const spray = this.#spray >= 34;
    if (spray) this.#spray %= 34;
    const lit = (col, row) => state[LIT + row * PITCH + col], floorHere = (x, z) => island.floorAt(Math.round(x), Math.round(z), fs);
    const heaving = state[2] === MASON;

    for (let e = 0; e < 3 + count; e++) {
      const prop = e - 3, at = prop < 0 ? CAST + e * 6 : PROPS + prop * 6, here = prop < 0 ? state[at] : 1, kind = prop < 0 ? -1 : state[at], flags = prop < 0 ? 0 : state[at + 4] | 0;
      const x = state[at + 1], z = state[at + 2], lift = state[at + 3], dx = x - wx[e], dz = z - wz[e], step = Math.hypot(dx, dz), moving = here && step > 0.0004 && step < 1.5, home = Math.abs(x - Math.round(x)) + Math.abs(z - Math.round(z)) < 0.003;
      if (!quiet && here) {
        const px = x - half[0], pz = z - half[1], raft = kind === RAFT, long = step || 1, ux = dx / long, uz = dz / long, ground = prop < 0 ? this.#footing(x, z, fs) : this.ground(x, fs, z);
        const aboard = !raft && this.#afloat.some((other) => other?.raft && Math.hypot(other.at[0] - x, other.at[1] - z) < 0.6);
        if (moving && !go[e]) { fx[e] = wx[e]; fz[e] = wz[e]; }
        if (raft) {
          const own = this.#afloat[prop];
          if (moving) {
            leanX = ux; leanZ = uz;
            if (!go[e]) { Object.assign(own, { rock: 0, rockLong: 760, rockX: ux * 0.075, rockZ: uz * 0.075 }); motes.emit(DROP, 6, px + ux * 0.45, LEVEL + 0.03, pz + uz * 0.45, ux * 0.8, 1.2, uz * 0.8, 0.5, this.#water, LEVEL, 0.16); }
            else if (spray) motes.emit(DROP, 2, px + ux * 0.5, LEVEL + 0.03, pz + uz * 0.5, ux * 0.7, 0.95, uz * 0.7, 0.55, this.#water, LEVEL, 0.2);
            was.ux[e] = ux; was.uz[e] = uz;
          } else if (go[e] && home) {
            const bx = was.ux[e], bz = was.uz[e], glass = CAST + WRAITH * 6, ahead = [state[glass + 1] - x, state[glass + 2] - z], braked = state[glass] && Math.abs(ahead[0] * bz - ahead[1] * bx) < 0.4 && ahead[0] * bx + ahead[1] * bz > -0.5 && ahead[0] * bx + ahead[1] * bz < 1.4;
            Object.assign(own, { rock: 0, rockLong: 900, rockX: bx * (braked ? 0.11 : 0.06), rockZ: bz * (braked ? 0.11 : 0.06) });
            motes.emit(DROP, braked ? 16 : 7, px + bx * 0.48, LEVEL + 0.04, pz + bz * 0.48, bx * 1.0, braked ? 1.9 : 1.2, bz * 1.0, 0.8, this.#water, LEVEL, 0.2);
            motes.emit(RIPPLE, 1, px + bx * 0.3, LEVEL + 0.03, pz + bz * 0.3, 0, 0, 0, 0, this.#water, -9, 0, 1.3);
            if (braked) { this.#strike(this.#braces[WRAITH], 620, { tilt: 0.24, squash: 0 }); blow("medium", bx, bz); tell("brake", px, pz); }
          }
        } else if (wl[e] > 0.02 && lift <= 0.02 && kind !== BOULDER) {
          // Down again after a flight.
          const far = Math.hypot(x - fx[e], z - fz[e]), hx = far ? (x - fx[e]) / far : 0, hz = far ? (z - fz[e]) / far : 0, weight = far >= 2.5 ? "heavy" : "medium";
          motes.emit(DUST, 5 + Math.min(far, 6) * 1.5, px, ground + 0.03, pz, 0, 0.6, 0, 1.0, this.#grit, ground, 0.2);
          motes.ring(SHIMMER, 9 + Math.min(far, 6), px, ground + 0.12, pz, 1.1, 0.5, TINTS.violet);
          if (prop < 0) this.#strike(this.#braces[e], 380, { squash: 0.16, tilt: 0 });
          else this.#strike(this.#jolts[prop], 520, { hop: 0.05 + 0.012 * Math.min(far, 5), tilt: 0.13, squash: 0.08, x: hx, z: hz });
          blow(weight, hx, hz);
          tell("land", px, pz, far);
          was.flew[e] = 1;
        } else if (lift > 0.02 && kind !== BOULDER) {
          if (wl[e] <= 0.02) { this.feel?.kick(1.1, 320); motes.emit(SHIMMER, 10, px, ground + 0.2, pz, 0, 0.5, 0, 0.8, TINTS.violet, ground, 0.18); }
          else motes.emit(SHIMMER, 2, px, ground + lift + 0.24, pz, -ux * 0.3, 0.1, -uz * 0.3, 0.22, TINTS.violet, ground, 0.12);
          leanX = ux; leanZ = uz;
        } else if (prop >= 0 && !aboard) {
          if (moving && !go[e]) {
            if (this.#afloat[prop]?.dredged) {
              motes.emit(DROP, 20, px, LEVEL + 0.05, pz, ux * 0.6, 2.3, uz * 0.6, 1.0, this.#water, LEVEL, 0.24, 1.15);
              motes.emit(RIPPLE, 1, px, LEVEL + 0.03, pz, 0, 0, 0, 0, this.#water, -9, 0, 1.7);
              this.#strike(this.#jolts[prop], 620, { hop: 0.07, tilt: 0.12, squash: 0.05, x: ux, z: uz });
              blow("heavy", 0, 0);
              tell("dredge", px, pz);
            } else if (step < 0.9) {
              begun++;
              motes.emit(DUST, heaving ? 9 : 5, px - ux * 0.5, ground + 0.08, pz - uz * 0.5, -ux * 1.2, 0.95, -uz * 1.2, 0.8, this.#grit, ground + 0.05, 0.26, heaving ? 1.2 : 1);
            }
          } else if (!moving && go[e] && home && !was.flew[e]) {
            const far = Math.hypot(x - fx[e], z - fz[e]) || 1, hx = (x - fx[e]) / far, hz = (z - fz[e]) / far;
            ended++;
            [lastDx, lastDz, lastX, lastZ] = [hx, hz, px, pz];
            if (floorHere(x, z) === PLATE) {
              this.#strike(this.#jolts[prop], 420, { hop: 0.03, tilt: 0.05, squash: 0.05, x: hx, z: hz });
              motes.ring(DUST, 6, px, ground + 0.03, pz, 0.75, 0.25, this.#grit, ground, 0.4);
              motes.emit(GILT, 4, px, ground + 0.1, pz, 0, 0.5, 0, 0.35, TINTS.gold, ground, 0.35);
              blow("light", 0, 0);
              tell("plate", px, pz);
            } else this.#strike(this.#jolts[prop], 300, { hop: 0, tilt: heaving ? 0.045 : 0.03, squash: heaving ? 0.035 : 0.02, x: hx, z: hz });
            if (kind === BOULDER && isWet(floorHere(x, z))) blow("light", 0, 0);
          }
        }
        if (prop < 0) {
          // Into bathed stone, and out of it.
          const walled = floorHere(x, z) === WALL ? 1 : 0;
          if (walled !== was.walled[e]) { motes.emit(SHIMMER, 9, px, 0.4, pz, 0, 0.3, 0, 0.55, TINTS.emerald, -9, 0.3); was.walled[e] = walled; }
          // Straight through a glass: there and here at once.
          if (step >= 1.5 && lift <= 0.02) for (const [sx, sz] of [[wx[e], wz[e]], [x, z]]) motes.emit(SHIMMER, 9, sx - half[0], ground + 0.45, sz - half[1], 0, 0.4, 0, 0.6, TINTS.silver, -9, 0.24);
        } else if (kind !== EMITTER && kind !== PUSH_BLOCK && kind !== BOULDER && (flags & 4) && !(was.flags[e] & 4) && wk[e] === kind) {
          const tone = [TINTS.gold, TINTS.emerald, TINTS.violet, TINTS.crimson][[0, 1, 2, 3].find((k) => (lit(Math.round(x), Math.round(z)) >> k) & 1) ?? 0];
          motes.emit(SHIMMER, 6, px, ground + BEAM_HIGH + 0.05, pz, 0, 0.25, 0, 0.6, tone, -9, 0.1);
          blow("light", 1, 0, 0.7);
        }
      }
      if (!was.ready && prop < 0) was.walled[e] = here && floorHere(x, z) === WALL ? 1 : 0;
      if (!moving && home) was.flew[e] = 0;
      wx[e] = x; wz[e] = z; wl[e] = lift; wk[e] = kind; was.flags[e] = flags;
      go[e] = moving ? 1 : home ? 0 : go[e];
    }
    // All of a chain sets off and comes to rest together, and is felt as one.
    if (begun >= 2) this.feel?.kick(0.8, 240);
    if (ended >= 2 || (ended && heaving)) {
      const twin = ended >= 2;
      if (heaving) this.#strike(this.#braces[MASON], 420, { squash: -0.06, tilt: 0.05 });
      if (twin) blow("medium", lastDx, lastDz);
      motes?.emit(DUST, twin ? 8 : 4, lastX + lastDx * 0.4, this.ground(lastX + half[0], fs, lastZ + half[1]) + 0.03, lastZ + lastDz * 0.4, lastDx * 0.4, 0.8, lastDz * 0.4, 0.8, this.#grit, 0.05, 0.3);
    }

    // Doors that open and mist that burns away. Those that shut are nothing to be glad of.
    let open = 0, doors = 0;
    for (const { kind, col, row, group } of island.gates) {
      if (!island.shows(group, fs)) continue;
      const cell = row * PITCH + col, now = lit(col, row) & 16 ? 1 : 0, x = col - half[0], z = row - half[1];
      doors++;
      open += now;
      if (!quiet && now && !(wlit[cell] & 16)) {
        const [what, tint] = kind === GILDED_GATE ? ["gilded", TINTS.gold] : kind === CRIMSON_GATE ? ["crimson", TINTS.crimson] : ["umbral", TINTS.umbra];
        motes.emit(GILT, 9, x, 0.12, z, 0, 0.85, 0, 0.4, tint, 0, 0.36);
        blow("medium", 0, 0, 0.8);
        tell(what, x, z);
        for (const exit of island.columns) if (!exit.secret && island.shows(exit.group, fs)) motes.emit(GILT, 5, exit.col - half[0], 0.2, exit.row - half[1], 0, 0.7, 0, 0.18, TINTS.gold, 0, 0.2);
      }
    }
    for (const { col, row, group } of island.mists) {
      if (quiet || !island.shows(group, fs) || !(lit(col, row) & 1) || wlit[row * PITCH + col] & 1) continue;
      motes.emit(SHIMMER, 7, col - half[0], 0.2, row - half[1], 0, 0.7, 0, 0.35, TINTS.gold, 0, 0.36);
      tell("mist", col - half[0], row - half[1]);
    }
    for (let i = 0; i < 192; i++) wlit[i] = state[LIT + i];

    // A flap comes down: whichever it was, and on whichever side.
    const foldNow = [state[0], state[14] || 0];
    foldNow.forEach((p, k) => {
      const mode = k ? island.foldBMode : island.foldMode, before = was.fold[k];
      if (mode && !quiet && (p === 0 || p === 1) && before > 0 && before < 1 && p !== was.rest[k]) {
        const hinge = k ? island.hingeB : island.hinge, stacked = fs >= 3 || was.fs >= 3, along = mode === TOP_FLAP || mode === BOTTOM_FLAP, long = along ? width : island.height, size = k ? island.foldBFlap : island.flap, side = (mode === LEFT_FLAP || mode === TOP_FLAP ? 1 : -1) * (p === 1 ? 1 : -1);
        this.#strike(this.#flaps[k], stacked ? 210 : 150, { far: stacked ? 0.0095 : 0.006 });
        const tint = k ? TINTS.indigo : TINTS.amber, high = (p === 1 ? LIP : 0) + (stacked ? STACK_GAP : 0) + 0.04, each = Math.max(Math.round((stacked ? 56 : 42) / long), 2);
        for (let i = 0; i < long; i++) {
          const off = i - (long - 1) / 2, [x, z] = along ? [off, hinge] : [hinge, off];
          for (const way of [-1, 1]) motes.emit(SEAMING, each / 2, x, high, z, along ? 0 : way * 1.0, 1.05, along ? way * 1.0 : 0, 0.35, tint, 0.01, 0.24, stacked ? 1.15 : 1);
          // The air that the paper pushes out from under its far edge.
          if (i % 2 === 0) { const edge = hinge + side * (size - 0.1); motes.emit(DUST, 1, along ? off : edge, high, along ? edge : off, along ? 0 : side * 0.9, 0.3, along ? side * 0.9 : 0, 0.2, this.#grit, 0, 0.15); }
        }
        blow(stacked ? "medium" : "light", 0, 0);
        if (stacked) this.feel?.kick(1.4, 300);
        tell(k ? "flapB" : "flapA", along ? 0 : hinge, along ? hinge : 0, stacked ? 2 : 1);
      }
      if (p === 0 || p === 1) was.rest[k] = p;
      was.fold[k] = p;
    });
    was.fs = fs;

    if (!quiet && shores[0] > 0 && was.echo <= 0) motes.emit(SHIMMER, 14, shores[1] - half[0], 0.4, shores[2] - half[1], 0, 0.4, 0, 0.5, TINTS.amethyst, -9, 0.28);
    was.echo = shores[0];
    if (!quiet && shores[10] > 0 && was.flash <= 0) blow("light", 1, 0);
    was.flash = shores[10];

    // The room wakes as it opens, and once more as she comes near the way out.
    const vesper = [state[CAST + 1], state[CAST + 2]], near = Math.max(0, ...island.columns.filter(({ secret, group }) => !secret && island.shows(group, fs)).map(({ col, row }) => 1 - smooth(1, 4.5, Math.hypot(col - vesper[0], row - vesper[1]))));
    const wanted = clamp((doors ? open / doors : 1) * (0.45 + 0.55 * near));
    this.wake = was.ready && !this.still ? this.wake + (wanted - this.wake) * (1 - Math.exp(-ms / 380)) : wanted;
    if (this.feel) this.feel.lean(-leanX * 0.034, leanZ * 0.024);
    // Once all of it is back where it was, things are felt again.
    if (this.hush && !state[10] && this.#slip.left <= 0 && !go.some(Boolean)) this.hush = false;
    was.ready = true;
  }

  /** One more thing has followed from a single turn: each in its turn is a little brighter than the last. */
  resonate(step, x, z) {
    if (!this.motes) return;
    const y = 0.05 + this.ground(x + this.island.half[0], this.#was.fs, z + this.island.half[1]);
    this.motes.emit(RIPPLE, 1, x, y, z, 0, 0, 0, 0, TINTS.gold, -9, 0, 0.9 + 0.16 * Math.min(step, 5));
    this.motes.emit(GILT, Math.min(4 + step * 3, 18), x, y + 0.05, z, 0, 0.8 + 0.12 * step, 0, 0.45, TINTS.gold, 0, 0.3, 1 + 0.05 * step);
  }

  /** The way out was taken. `mastered`: in no more moves than it needs. */
  crown(state, { mastered = false, secret = false, chain = 0 } = {}) {
    const { motes, feel, island } = this, x = state[CAST + 1] - island.half[0], z = state[CAST + 2] - island.half[1], tint = secret ? TINTS.amethyst : TINTS.gold;
    if (!motes) return;
    feel?.blow("heavy", 0, 1, mastered ? 1 : 0.8);
    feel?.kick(mastered ? 2.2 : 1.6, mastered ? 350 : 300);
    motes.emit(GILT, (mastered ? 20 : 16) + Math.min(chain, 4) * 2, x, 0.3, z, 0, 1.25, 0, 0.42, tint, 0, 0.24, mastered ? 1.2 : 1);
    if (!mastered) return;
    // Two rings of gilt, one inside the other.
    // They fly at the height of the walls, or those would hide them.
    motes.ring(GILT, 22, x, 0.85, z, 1.7, 0.30, TINTS.gold, 0.6, 0.25, 1.25);
    motes.ring(GILT, 30, x, 0.80, z, 3.3, 0.42, TINTS.gold, 0.6, 0.4, 1.25);
    for (const large of [1.6, 2.7]) motes.emit(RIPPLE, 1, x, 0.09, z, 0, 0, 0, 0, TINTS.gold, -9, 0, large);
  }

  /** What is swinging or flying, for the checks. */
  get lively() { return { motes: this.motes?.active ?? 0, sent: this.motes?.sent ?? 0, flaps: this.#flaps.map(({ age, long, far }) => (age < long ? far : 0)), jolts: this.#jolts.filter(({ age, long }) => age < long).length, wake: this.wake }; }

  /** Works out how each boulder and raft lies in the water, and what that does to the water. */
  #float(state, ms, time, folded) {
    const { island } = this, { half } = island, seconds = Math.max(ms, 1) / 1000;
    let rocks = 0, rafts = 0;
    for (let i = 0; i < state[11]; i++) {
      const p = PROPS + i * 6, kind = state[p], [col, row, lift, flags] = state.subarray(p + 1, p + 5);
      if (kind !== BOULDER && kind !== RAFT) continue;
      const below = (flags & 2) !== 0, fixed = (flags & 1) !== 0, was = this.#afloat[i];
      const wet = isWet(island.floorAt(Math.round(col), Math.round(row), folded || below)), x = col - half[0], z = row - half[1];
      const own = (this.#afloat[i] = was ?? { at: null, sunk: wet ? 1 : 0, rolled: 0, speed: [0, 0], high: 0, top: null, bed: null, lift: 0, pitch: 0, dipX: 0, dipZ: 0, rock: 1e9, rockLong: 1, rockX: 0, rockZ: 0, dredged: false, raft: kind === RAFT });
      const go = own.at ? [col - own.at[0], row - own.at[1]] : [0, 0], step = Math.hypot(...go), moving = step > 0.0005 && step < 1.5;
      own.at = [col, row];
      const ease = this.still ? 1 : 1 - Math.exp(-ms / 110);
      // Water on the back of a flap lies as much higher as that flap does, and so does all that floats on it.
      const bed = below ? 0 : this.ground(col, folded, row);
      own.bed = own.bed === null ? bed : own.bed + (bed - own.bed) * ease;
      if (own.raft) {
        for (const k of [0, 1]) own.speed[k] = mix(own.speed[k], moving ? go[k] / seconds : 0, ease);
        const bob = this.still ? 0 : 0.015 * Math.sin(time * 1.7 + i * 2.1) + 0.006 * Math.sin(time * 2.9 + i), rock = this.still ? 0 : spring(own.rock += ms, own.rockLong, 1.6);
        own.dipX = -own.rockX * rock;
        own.dipZ = own.rockZ * rock;
        own.high = RAFT_LOW + bob + own.bed;
        own.top = DECK + bob + own.bed;
        own.pitch = this.still ? 0 : 0.014 * Math.sin(time * 1.3 + i * 2);
        if (rafts < RAFTS) this.rafts.set([x, z, ...own.speed.map((n) => clamp(n / 8, -1, 1))], rafts++ * 4);
        continue;
      }
      if (fixed) {
        own.high = wet ? ROCK : 0;
        own.top = wet ? ROCK_TOP : ROCK_TOP - ROCK;
        if (wet && !(below && !folded) && rocks < ROCKS) this.rocks.set([x, z, 0.33, 1], rocks++ * 4);
        continue;
      }
      // It touches the water wherever it stops falling, and goes under where it comes to rest.
      const flying = lift > 0.004;
      own.dredged = moving && !own.moved && own.sunk > 0.5;
      const plunge = wet && !moving && own.moved && ms > 0;
      if (this.motes && !this.hush && (plunge || (wet && moving && lift < 0.09 && own.lift >= 0.09))) {
        this.motes.emit(DROP, plunge ? 16 : 10, x, LEVEL + 0.04, z, 0, plunge ? 2.1 : 1.6, 0, 0.8, this.#water, LEVEL, 0.2);
        this.motes.emit(RIPPLE, 1, x, LEVEL + 0.03, z, 0, 0, 0, 0, this.#water, -9, 0, plunge ? 1.7 : 1.2);
      }
      const wanted = wet && !moving && !flying ? 1 : 0;
      own.sunk += (wanted - own.sunk) * (moving && !wet ? 1 : ease);
      if (Math.abs(wanted - own.sunk) < 0.004) own.sunk = wanted;
      if (moving) own.rolled += step * 0.11;
      own.moved = moving;
      own.lift = lift;
      own.high = lift + own.bed + mix(wet && moving ? LEVEL * 0.6 : 0, SUNK, own.sunk);
      own.top = wet && own.sunk > 0.5 ? BOULDER_TOP + own.bed : null;
      if (own.sunk > 0.01 && rocks < ROCKS) this.rocks.set([x, z, 0.34, own.sunk], rocks++ * 4);
    }
  }

  /** The Mirror-Echo, or the ghost of where a mirror would lead, and the threads of light that tie them to who casts them. */
  #mirrored(state, shores, time, folded) {
    const { parts, island } = this, { half } = island, pulse = this.still ? 0.5 : 0.5 + 0.5 * Math.sin(time * 2.4);
    const show = (who, col, row, sideways, silver, seen, lift = 0) => {
      const own = this.#figures[who], [high] = own.model ?? [0, 0], from = CAST + who * 6;
      if (!state[from] || seen <= 0.01) return;
      const y = who === WRAITH ? high : this.#footing(col, row, folded) + lift, x = col - half[0], z = row - half[1];
      const base = multiply(translate(x, y, z), turn(sideways ? -own.facing : Math.PI - own.facing), scale(who === MASON ? 1.12 : 1.18));
      const mesh = who === MASON ? parts.mason : who === WRAITH ? parts.wraith : parts.cartographer;
      const ranges = mesh.ranges ?? {};
      const look = { alpha: (silver ? 0.78 + 0.12 * pulse : 0.9) * seen, shadow: false, walls: silver ? 3 : 4, glow: silver ? 0.08 * pulse : 0.02 };
      // Mirror Preview Ghosts and Mirror-Echoes inherit the exact articulated pose and walk stride!
      const nodes = poseHeroNodes(who, own, base, time);
      for (const { node, model } of nodes) {
        const range = ranges[node];
        if (!range) continue;
        this.items.push({ mesh, model, tint: WHITE, late: false, tinted: 0, still: false, first: range.first, count: range.count, ...look });
      }
      const tone = silver ? [0.36, 0.68, 1.16] : [0.56, 0.28, 1.16];
      this.patches.push({ at: [x, (who === WRAITH ? this.level(col, row, folded) : y) + 0.028, z], size: 0.56, kind: 3, look: [...tone, (silver ? 0.95 : 0.6) * seen] });
      // A thread for each eye, so that it reads as gossamer and not as a beam.
      const a = [state[from + 1] - half[0], 0.5 + high, state[from + 2] - half[1]];
      for (const drop of [0, 0.11]) this.beams.push({ from: [a[0], a[1] - drop, a[2]], to: [x, y + 0.5 - drop, z], wide: 0.1, kind: silver ? 5 : 6, bright: (silver ? 0.75 : 0.95) * seen, start: drop });
    };
    if (shores[0] > 0) show(shores[4], shores[1], shores[2], shores[5] === 1, false, shores[0], shores[3]);
    this.ghost = null;
    if ((shores[6] === 1 || shores[6] === 2) && state[10] === 0 && state[5] !== 1) {
      const across = state[PROPS + shores[7] * 6], who = state[2];
      show(who, shores[8], shores[9], across === MIRROR_VERT || across === ECHO_VERT, true, 1);
      this.ghost = { col: shores[8], row: shores[9], mirror: { col: state[PROPS + shores[7] * 6 + 1], row: state[PROPS + shores[7] * 6 + 2] } };
    }
  }
}

export class FoldedRenderer {
  #gl;
  #programs = {};
  #range;
  #format;
  #shadow;
  #noise;
  #cells;
  #chart;
  /** What is seen in each pane, cut from the island's own meshes, by which mesh and where. */
  #cuts = new Map();
  #strip;
  #blank;
  #screen = null;
  #marked = null;
  #parts;
  #instances = new Map();
  #backdropMesh = null;
  /** Lightweight room/world context for the living diorama: { sheet, biome, roomSlot, freedHalls, belfryAngle, belfryDist, dawnMended }. */
  envContext = null;
  stage;
  crisp = false;

  constructor(canvas, corners) {
    const gl = canvas.getContext("webgl2", { antialias: false, depth: true, stencil: true, alpha: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("WebGL2 is not available");
    this.#gl = gl;
    this.canvas = canvas;
    const float = gl.getExtension("EXT_color_buffer_float"), half = float ?? gl.getExtension("EXT_color_buffer_half_float");
    [this.#format, this.#range] = half ? [gl.RGBA16F, 1] : [gl.SRGB8_ALPHA8, 0.4];
    this.packed = Boolean(float);
    this.#blank = gl.createVertexArray();
    this.#strip = this.#makeStrip();
    this.#noise = this.#makeNoise();
    this.#shadow = this.#makeShadow();
    this.#cells = this.#texture(gl.RGBA8, 16, 12);
    this.#chart = this.#texture(gl.R8, 16, 12 * FOLD_STATES, gl.NEAREST);
    this.#parts = Object.fromEntries(Object.entries(corners).map(([name, builder]) => {
      const uploaded = this.#upload(builder);
      if (builder.ranges) uploaded.ranges = builder.ranges;
      return [name, uploaded];
    }));
    // White metal takes the colour it is drawn in.
    for (const [name, hex] of [["door_leaf", "#ffc24a"]]) this.#parts[name] = this.#upload(new Builder().stamp(corners[name], identity(), { hex }));
    this.corners = corners;
    this.stage = new Stage(this.#parts);
    this.stage.motes = new Motes(gl, this.#range);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
  }

  /** Builds the island of a room, and lets go of the last one. `envContext` comes from the already-loaded torus state; Studio omits it and gets safe defaults. */
  load(room, keep = false, envContext = null) {
    const gl = this.#gl;
    for (const { vao, buffer } of this.stage.island?.meshes() ?? []) {
      gl.deleteVertexArray(vao);
      gl.deleteBuffer(buffer);
    }
    const island = new Island(room, this.corners, (builder) => this.#upload(builder), keep);
    this.stage.settle(island, keep);
    const base = { sheet: room.sheet ?? 0, biome: room.biome ?? island.biome ?? 0, roomSlot: room.slot ?? 0, freedHalls: 0, angle: -2.1, dist: 0.4, mended: false, solved: 0, landmarks: null, belfryAngle: -2.1, belfryDist: 0.4, dawnMended: false };
    if (envContext) this.envContext = { ...base, ...envContext, biome: room.biome ?? envContext.biome ?? island.biome ?? 0 };
    else this.envContext = { ...base, biome: room.biome ?? island.biome ?? 0 };
    this.stage.envContext = this.envContext;
    this.#planBackdrop(island, this.envContext);
    this.#marked = null;
    for (const cut of this.#cuts.values()) this.#drop(cut);
    this.#cuts.clear();
    this.#bind(CHART, this.#chart);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 16, 12 * FOLD_STATES, gl.RED, gl.UNSIGNED_BYTE, this.stage.island.chart);
  }

  /** What the overworld is drawn with too: the same canvas, programs, shadow map and picture. */
  lend() {
    return {
      gl: this.#gl, parts: this.#parts, corners: this.corners, strip: this.#strip, blank: this.#blank, noise: this.#noise, shadow: this.#shadow,
      program: (...asked) => this.#program(...asked), upload: (builder) => this.#upload(builder), texture: (...asked) => this.#texture(...asked), drop: (mesh) => this.#drop(mesh),
      bind: (unit, texture) => this.#bind(unit, texture), fit: (width, height, crisp) => { this.crisp = crisp; return this.#fit(width, height); }, develop: (screen) => this.#develop(screen),
      /** To be called by whoever has drawn on the shadow map. */
      used: () => { this.#marked = null; },
    };
  }

  #drop(cut) {
    if (!cut?.vao) return;
    this.#gl.deleteVertexArray(cut.vao);
    this.#gl.deleteBuffer(cut.buffer);
  }

  /** The part of a mesh that lies on the nine cells round a place. It is cut once, and kept until the place or the mesh's own place changes. */
  #cut({ mesh, model }, slot, col, row) {
    const key = `${col} ${row} ${model.join()}`, held = this.#cuts.get(slot);
    if (held?.key === key && held.mesh === mesh) return held;
    this.#drop(held);
    const { floats } = mesh, long = STRIDE * 3, some = [];
    for (let i = 0; i < floats.length; i += long) {
      const x = (floats[i] + floats[i + STRIDE] + floats[i + STRIDE * 2]) / 3, y = (floats[i + 1] + floats[i + STRIDE + 1] + floats[i + STRIDE * 2 + 1]) / 3, z = (floats[i + 2] + floats[i + STRIDE + 2] + floats[i + STRIDE * 2 + 2]) / 3;
      const wx = model[0] * x + model[4] * y + model[8] * z + model[12], wz = model[2] * x + model[6] * y + model[10] * z + model[14], wy = model[1] * x + model[5] * y + model[9] * z + model[13];
      if (Math.abs(wx - col) < 1.5 && Math.abs(wz - row) < 1.5 && wy > -0.6) some.push(floats.subarray(i, i + long));
    }
    const all = new Float32Array(some.length * long);
    some.forEach((part, i) => all.set(part, i * long));
    const cut = { ...(some.length ? this.#upload({ floats: all }) : { count: 0 }), key, mesh };
    this.#cuts.set(slot, cut);
    return cut;
  }

  #program(name, source, crisp = false) { return (this.#programs[name + (crisp ? " crisp" : "")] ??= link(this.#gl, source, this.#range, crisp)); }

  #upload({ floats: list }) {
    const floats = list instanceof Float32Array ? list : new Float32Array(list);
    const gl = this.#gl, vao = gl.createVertexArray(), buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, floats, gl.STATIC_DRAW);
    let offset = 0;
    [3, 3, 2, 3, 2].forEach((size, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, STRIDE * 4, offset);
      offset += size * 4;
    });
    gl.bindVertexArray(null);
    return { vao, buffer, count: floats.length / STRIDE, floats };
  }

  #makeStrip() {
    const gl = this.#gl, vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    return vao;
  }

  #texture(format, width, height, filter = this.#gl.LINEAR) {
    const gl = this.#gl, texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + PICTURE);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
    for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, name, filter);
    for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE);
    return texture;
  }

  #makeNoise() {
    const gl = this.#gl, texture = this.#texture(gl.R8, NOISE_SIZE, NOISE_SIZE);
    let seed = 11;
    const numbers = Uint8Array.from({ length: NOISE_SIZE * NOISE_SIZE }, () => ((seed = (seed * 48271) % 2147483647) / 2147483647) * 256);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NOISE_SIZE, NOISE_SIZE, gl.RED, gl.UNSIGNED_BYTE, numbers);
    for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.REPEAT);
    return texture;
  }

  #check(what) {
    const gl = this.#gl, status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error(`${what} is not complete: 0x${status.toString(16)}`);
  }

  #makeShadow() {
    const gl = this.#gl, texture = this.#texture(gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE), frame = gl.createFramebuffer();
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    this.#check("The shadow map");
    return { texture, frame };
  }

  #target(format, width, height) {
    const gl = this.#gl, texture = this.#texture(format, width, height), frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { texture, frame, width, height };
  }

  #fit(width, height) {
    const gl = this.#gl, held = this.#screen, { crisp } = this;
    if (held?.scene.width === width && held.scene.height === height && held.crisp === crisp) return held;
    if (held) {
      for (const { frame, texture } of [held.scene, ...held.bloom]) {
        gl.deleteFramebuffer(frame);
        gl.deleteTexture(texture);
      }
      gl.deleteRenderbuffer(held.depth);
    }
    const format = crisp && this.packed ? gl.R11F_G11F_B10F : this.#format, small = [width, height].map((n) => Math.max(1, Math.round(n / 4)));
    const bloom = crisp ? [] : [this.#target(format, ...small), this.#target(format, ...small)], scene = this.#target(format, width, height), depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, width, height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, depth);
    this.#check("The picture");
    return (this.#screen = { scene, bloom, depth, crisp });
  }

  #bind(unit, texture) {
    const gl = this.#gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
  }

  /** Draws the island as posed. `time` is in seconds. */
  draw(camera, time) {
    const gl = this.#gl, { canvas, stage, crisp } = this, { island } = stage;
    const screen = this.#fit(canvas.width, canvas.height), { width, height } = canvas;
    const reach = Math.hypot(island.width, island.height) / 2 + 0.9, light = multiply(orthographic(reach, 1, 40), lookAt(TO_SUN.map((n) => n * 20), [0, 0, 0], [0, 1, 0]));

    if (stage.mark !== this.#marked) {
      this.#marked = stage.mark;
      const { program, at } = this.#program("shadow", SHADOW);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.#shadow.frame);
      gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(program);
      gl.uniformMatrix4fv(at.uLight, false, light);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.2, 2);
      let lastVao = null;
      for (const { mesh, model, shadow, first = 0, count = mesh.count } of stage.items) {
        if (!shadow) continue;
        gl.uniformMatrix4fv(at.uModel, false, model);
        if (mesh.vao !== lastVao) { gl.bindVertexArray(mesh.vao); lastVao = mesh.vao; }
        gl.drawArrays(gl.TRIANGLES, first, count);
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, screen.scene.frame);
    gl.viewport(0, 0, width, height);
    // The sky fills in all that the island leaves, so only depth has to be cleared, but doing both is what tilers like.
    gl.clearColor(0.2, 0.4, 0.7, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    this.#bind(0, this.#shadow.texture);
    this.#bind(1, this.#noise);
    this.#bind(CHART, this.#chart);
    this.#bind(CELLS, this.#cells);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 16, 12, gl.RGBA, gl.UNSIGNED_BYTE, stage.cells);

    const solid = this.#program("solid", DAY_SOLID, crisp);
    gl.useProgram(solid.program);
    gl.uniformMatrix4fv(solid.at.uView, false, camera.view);
    gl.uniformMatrix4fv(solid.at.uLight, false, light);
    gl.uniform3fv(solid.at.uEye, camera.eye);
    gl.uniform3fv(solid.at.uToLight, TO_SUN);
    gl.uniform2fv(solid.at.uHalf, island.half);
    gl.uniform1i(solid.at.uShadowMap, 0);
    gl.uniform1i(solid.at.uNoise, 1);
    gl.uniform1i(solid.at.uCells, CELLS);
    gl.uniform1f(solid.at.uTime, time);
    let boundVao = null;
    const paint = ({ mesh, model, tint, glow, alpha, walls, tinted = 1, first = 0, count = mesh.count }) => {
      gl.uniformMatrix4fv(solid.at.uModel, false, model);
      gl.uniform3fv(solid.at.uTint, tint);
      gl.uniform4f(solid.at.uFade, glow, alpha, walls, tinted);
      if (mesh.vao !== boundVao) { gl.bindVertexArray(mesh.vao); boundVao = mesh.vao; }
      gl.drawArrays(gl.TRIANGLES, first, count);
    };
    // What stands on the island hides some of its floor, and that hides most of its rock, so they are drawn in that order.
    for (const late of [false, true]) {
      if (late) gl.enable(gl.CULL_FACE);
      for (let i = stage.items.length - 1; i >= 0; i--) if (stage.items[i].alpha === 1 && stage.items[i].late === late) paint(stage.items[i]);
    }
    gl.disable(gl.CULL_FACE);
    this.#seas(camera, stage.seas, light, time);
    this.#paintBackdrop(camera, light, time);

    const sky = this.#program("sky", SKY, crisp);
    gl.useProgram(sky.program);
    gl.uniformMatrix4fv(sky.at.uBack, false, invert(camera.view));
    gl.uniform3fv(sky.at.uEye, camera.eye);
    gl.uniform3fv(sky.at.uToLight, TO_SUN);
    if (sky.at.uSkyMood) gl.uniform3fv(sky.at.uSkyMood, stage.skyMood);
    gl.uniform1i(sky.at.uNoise, 1);
    gl.uniform1f(sky.at.uTime, time);
    gl.bindVertexArray(this.#blank);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (stage.panes.length) { boundVao = null; this.#mirrors(camera, solid, paint, light, time); }

    gl.enable(gl.BLEND);
    gl.useProgram(solid.program);
    boundVao = null;
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    if (stage.ghosts.length) {
      gl.enable(gl.CULL_FACE);
      for (const item of stage.ghosts) paint(item);
      gl.disable(gl.CULL_FACE);
    }
    for (const item of stage.items) {
      if (item.alpha === 1) continue;
      // Only the nearest side of a clear figure shows.
      gl.colorMask(false, false, false, false);
      gl.depthMask(true);
      paint(item);
      gl.colorMask(true, true, true, true);
      gl.depthMask(false);
      paint(item);
    }

    const patch = this.#program("patch", PATCH);
    gl.useProgram(patch.program);
    gl.uniformMatrix4fv(patch.at.uView, false, camera.view);
    gl.uniform1i(patch.at.uNoise, 1);
    gl.uniform1f(patch.at.uTime, time);
    gl.bindVertexArray(this.#strip);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    const lay = ({ at, size, kind, look, seed = 0 }) => {
      gl.uniform4f(patch.at.uAt, ...at, size);
      gl.uniform1i(patch.at.uKind, kind);
      gl.uniform4fv(patch.at.uLook, look);
      gl.uniform1f(patch.at.uSeed, seed);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    stage.patches.forEach(lay);

    const ribbon = this.#program("ribbon", RIBBON);
    gl.useProgram(ribbon.program);
    gl.uniformMatrix4fv(ribbon.at.uView, false, camera.view);
    gl.uniform3fv(ribbon.at.uEye, camera.eye);
    gl.uniform1i(ribbon.at.uNoise, 1);
    gl.uniform1f(ribbon.at.uTime, time);
    for (const { from, to, wide, kind, bright, start } of stage.beams) {
      gl.uniform3fv(ribbon.at.uFrom, from);
      gl.uniform3fv(ribbon.at.uTo, to);
      gl.uniform1f(ribbon.at.uWide, wide);
      gl.uniform1i(ribbon.at.uKind, kind);
      gl.uniform1f(ribbon.at.uBright, bright);
      gl.uniform1f(ribbon.at.uStart, start);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    if (stage.mists.length) {
      gl.useProgram(patch.program);
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      stage.mists.forEach(lay);
    }
    stage.motes.draw(camera.view);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    this.#develop(screen);
  }

  /** The per-mesh VAO + dynamic instance buffer for the instanced DAY_SOLID backdrop (locations 5..9, divisor 1). */
  #instanceBatch(mesh) {
    let batch = this.#instances.get(mesh.vao);
    if (!batch) {
      const gl = this.#gl, vao = gl.createVertexArray(), buffer = gl.createBuffer(), cap = 16;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
      let offset = 0;
      [3, 3, 2, 3, 2].forEach((size, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, STRIDE * 4, offset); offset += size * 4; });
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, cap * 80, gl.DYNAMIC_DRAW);
      for (let k = 0; k < 5; k++) {
        gl.enableVertexAttribArray(5 + k);
        gl.vertexAttribPointer(5 + k, 4, gl.FLOAT, false, 80, k * 16);
        gl.vertexAttribDivisor(5 + k, 1);
      }
      gl.bindVertexArray(null);
      batch = { vao, buffer, data: new Float32Array(cap * 20), cap };
      this.#instances.set(mesh.vao, batch);
    }
    return batch;
  }

  /** Drops the previous room's merged static backdrop mesh (and its instanced VAO/buffer) before building a new one. */
  #dropBackdropMesh() {
    const mesh = this.#backdropMesh;
    if (!mesh) return;
    const gl = this.#gl, batch = this.#instances.get(mesh.vao);
    if (batch) {
      gl.deleteVertexArray(batch.vao);
      gl.deleteBuffer(batch.buffer);
      this.#instances.delete(mesh.vao);
    }
    gl.deleteVertexArray(mesh.vao);
    gl.deleteBuffer(mesh.buffer);
    this.#backdropMesh = null;
  }

  /**
   * Plans the living diorama backdrop for every region: all 105 shrines resolve to one of seven Baku kits (Obverse biomes + the
   * Confluence Cairn stars, and Reverse Halls 1-8). Static collar bays, pockets and the distant landmark (projected onto the visible
   * upper-back horizon arc [-148deg, -32deg] around -Z at a frustum-aware radius) are merged into one mesh, while corner piers,
   * three 120-degree midground arcs and the kit's accent stay instanced. Nothing is placed inside [-hx,+hx] x [-hz,+hz]; CV skips
   * its accent draw so it keeps +3 backdrop draws.
   */
  #planBackdrop(island, env) {
    this.#dropBackdropMesh();
    const parts = this.#parts, plan = {
      kind: null, merged: null, corners: [], arcs: [], weights: [], accents: [], arcTint: null, mood: null, arcY: -3.2,
      hall: 0, mended: false, progress: 0, hall7: false, hall8: false, beamCorners: false,
    };
    this.stage.backdropPlan = plan;
    const slot = Math.round(env?.roomSlot ?? -1);
    const sheet = env?.sheet === 1 ? 1 : 0;
    const biome = (env?.biome ?? island.biome ?? 0) & 3;
    const hall = sheet === 1 && slot >= 57 && slot <= 104 ? Math.floor((slot - 57) / 6) + 1 : 0;
    let kind = null;
    if (hall) kind = ["tide", "canyon", "mirror", "hall4", "tide", "canyon", "spine", "spine"][hall - 1];
    else if (sheet === 0) kind = slot >= 51 && slot <= 56 ? "cairn" : ["citadel", "canyon", "mirror", "tide"][biome];
    const K = DIORAMA_KITS[kind];
    if (!K) return;
    const cornerMesh = parts[K.corner], bay = parts[K.bay], pocket = parts[K.pocket], arcMesh = parts[K.arc];
    if (!cornerMesh || !bay || !pocket || !arcMesh) return;
    const pal = dioramaPalette(kind, sheet);
    plan.kind = kind; plan.sheet = sheet; plan.hall = hall; plan.arcTint = pal.arc; plan.arcY = pal.arcY;
    const bit = hall ? 1 << (hall - 1) : kind === "citadel" ? 8 : kind === "tide" ? 1 : kind === "canyon" ? 2 : kind === "mirror" ? 4 : 32;
    const lmKey = hall ? ["shoals", "canyon", "mirror", "belfry", "mason", "cairn", "spine7", "spine8"][hall - 1] : kind === "citadel" ? "belfry" : kind === "tide" ? "shoals" : kind;
    const lm = env?.landmarks?.[lmKey] ?? { angle: env?.angle ?? -2.1, dist: env?.dist ?? 0.4, mended: env?.mended ?? (((env?.freedHalls ?? 0) & bit) !== 0), solved: env?.solved ?? 0 };
    const mended = Boolean(lm.mended);
    plan.mended = mended;
    plan.progress = Number(lm.solved ?? (lmKey === "spine7" ? env?.solved : 0) ?? 0);
    plan.hall7 = kind === "spine" && hall === 7;
    plan.hall8 = kind === "spine" && hall === 8;
    plan.beamCorners = kind === "canyon" && hall === 6;
    if (plan.hall8) {
      plan.mendMood = () => (mended ? [1.14, 1.02, 0.80] : [0.76, 0.78, 0.96]);
      plan.mendGlow = () => (mended ? 0.06 : 0);
    }
    const hx = island.width / 2, hz = island.height / 2, merged = [];
    const EDGE = { 1: "W", 2: "E", 3: "N", 4: "S" };
    const edgeA = EDGE[island.foldMode] ?? null, edgeB = EDGE[island.foldBMode] ?? null;
    const edges = {
      N: { rot: 0, cx: 0, cz: -(hz + 0.83), tx: 1, tz: 0, span: island.width + 1.1 },
      S: { rot: Math.PI, cx: 0, cz: hz + 0.83, tx: -1, tz: 0, span: island.width + 1.1 },
      E: { rot: Math.PI / 2, cx: hx + 0.83, cz: 0, tx: 0, tz: 1, span: island.height + 1.1 },
      W: { rot: -Math.PI / 2, cx: -(hx + 0.83), cz: 0, tx: 0, tz: -1, span: island.height + 1.1 },
    };
    const bakeEdge = (name, isPocket, tint) => {
      const e = edges[name], n = Math.max(2, Math.round(e.span / 2.0)), unit = e.span / n, tangentScale = unit / 2.0;
      for (let k = 0; k < n; k++) {
        const s = (k - (n - 1) / 2) * unit;
        const model = multiply(translate(e.cx + e.tx * s, pal.baseY, e.cz + e.tz * s), turn(e.rot), scale(tangentScale, 1, 1));
        mergePart(merged, isPocket ? pocket : bay, model, tint);
      }
    };
    for (const name of ["N", "S", "E", "W"]) {
      if (name === edgeA) bakeEdge(name, true, pal.pocketA);
      else if (name === edgeB) bakeEdge(name, true, pal.pocketB);
      else bakeEdge(name, false, pal.neutral);
    }
    for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      plan.corners.push({ model: multiply(translate(sx * (hx + 1.15), pal.baseY, sz * (hz + 1.15)), turn(Math.atan2(sz, sx))), tint: pal.corner });
    }
    plan.cornerMesh = cornerMesh;
    plan.arcMesh = arcMesh;
    const theta0 = ((slot * 0.71 + 0.37) % (Math.PI * 2)) + 0.12;
    for (let k = 0; k < 3; k++) {
      const angle = theta0 + k * Math.PI * 2 / 3;
      plan.arcs.push({ angle, model: multiply(translate(0, pal.arcY, 0), turn(angle)) });
    }
    // Distant mending landmark: frustum-aware radius just outside the collar corners (scaled by toroidal distance) and the toroidal
    // bearing projected onto the upper-back horizon arc [-148deg, -32deg] around -Z (East stays right, West stays left). Its crown is
    // anchored at y = -0.9 (clear of the haze) so the silhouette sits visibly in the top corners of the default 47deg Diorama frame.
    const lmAngle = lm.angle ?? -2.1, lmDist = clamp(lm.dist ?? 0.4, 0, 1);
    const cornerR = Math.hypot(hx + 1.75, hz + 1.75);
    const radius = cornerR + 0.3 + lmDist * 0.2 + 0.07 * Math.max(0, Math.max(hx, hz) - 3.5);
    let delta = lmAngle + Math.PI / 2;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    const span = 58 * Math.PI / 180, minArc = 22 * Math.PI / 180;
    const arc = Math.sign(delta || 1) * clamp(Math.abs(delta) * 1.65, minArc, span);
    const bearing = -Math.PI / 2 + arc;
    const lmPart = parts[mended ? K.mended : K.broken];
    if (lmPart) {
      const lmTint = kind === "hall4" && mended ? [1.02, 0.95, 0.82] : pal.landmark;
      const height = (mended ? K.mendedH : K.brokenH) * K.scale;
      mergePart(merged, lmPart, multiply(translate(Math.cos(bearing) * radius, -0.9 - height, Math.sin(bearing) * radius), turn(bearing), scale(K.scale, K.scale, K.scale)), lmTint, true);
    }
    if (merged.length) {
      const floats = new Float32Array(merged.length);
      floats.set(merged);
      const mesh = this.#upload({ floats });
      this.#backdropMesh = mesh;
      plan.merged = mesh;
    }
    // Accent kit piece: hanging counterweights for Hall 4, or four instanced bobbing/rotating/tilting/tightening accents for the new kits.
    const accentMesh = K.accent ? parts[K.accent] : null;
    if (accentMesh) {
      plan.accentMesh = accentMesh;
      if (kind === "hall4") {
        plan.weightMesh = accentMesh;
        for (const [edge, side] of [[edgeA, 1], [edgeB, 2]]) {
          if (!edge) continue;
          const e = edges[edge], ox = Math.sign(e.cx), oz = Math.sign(e.cz), n = Math.max(2, Math.round(e.span / 2.0)), unit = e.span / n;
          for (const along of [-1, 1]) {
            const s = along * unit * 0.9;
            const px = e.cx + e.tx * s + ox * 0.63, pz = e.cz + e.tz * s + oz * 0.63;
            plan.weights.push({ model: multiply(translate(px, pal.accentY, pz), turn(e.rot)), tint: pal.accent, side });
          }
        }
      } else if (!(kind === "spine" && slot === 104)) {
        // CV (*The Folded Atlas*, slot 104) skips the separate stitch_pin draw to stay at +3 backdrop draws.
        const diagonal = kind === "canyon" || kind === "mirror" || kind === "cairn";
        const spots = diagonal ? [[1, 1], [-1, 1], [-1, -1], [1, -1]] : [[0, 1], [0, -1], [1, 0], [-1, 0]];
        for (let i = 0; i < 4; i++) {
          const [sx, sz] = spots[i];
          plan.accents.push({ x: sx * (hx + 2.6), z: sz * (hz + 2.6), y: pal.accentY, phase: i * (diagonal ? Math.PI / 2 : 1.7) + 0.4 + ((slot * 0.37) % 1) * 1.6, tint: pal.accent });
        }
      }
    }
  }

  /** Draws stage.backdrop once in the main opaque pass, before SKY. Mirrors, shadows and corners never see it. */
  #paintBackdrop(camera, light, time) {
    const gl = this.#gl, list = this.stage.backdrop;
    if (!list.length) return;
    // Overhead (V): dim backdrop tints and sink the midground arcs so the active grid stays dominant.
    const overhead = smooth(62 * Math.PI / 180, 82 * Math.PI / 180, camera.pitch), dim = mix(1, 0.58, overhead);
    const groups = new Map();
    for (const item of list) {
      let group = groups.get(item.mesh);
      if (!group) groups.set(item.mesh, group = []);
      let model = item.model;
      if (item.midground && overhead > 0) model = multiply(translate(0, -1.8 * overhead, 0), model);
      group.push({ model, tint: item.tint.map((n) => n * dim), glow: item.glow ?? 0 });
    }
    const { program, at } = this.#program("solid instanced", DAY_SOLID_INSTANCED, this.crisp);
    gl.useProgram(program);
    gl.uniformMatrix4fv(at.uView, false, camera.view);
    gl.uniformMatrix4fv(at.uLight, false, light);
    gl.uniform3fv(at.uEye, camera.eye);
    gl.uniform3fv(at.uToLight, TO_SUN);
    gl.uniform2fv(at.uHalf, this.stage.island.half);
    gl.uniform3fv(at.uTint, WHITE);
    gl.uniform4f(at.uFade, 0, 1, 0, 0);
    gl.uniform1i(at.uShadowMap, 0);
    gl.uniform1i(at.uNoise, 1);
    gl.uniform1i(at.uCells, CELLS);
    gl.uniform1f(at.uTime, time);
    gl.uniform1f(at.uOverhead, overhead);
    // Every backdrop mesh is closed with outward-facing normals: cull back faces so the collar/arcs do not shade twice.
    gl.enable(gl.CULL_FACE);
    for (const [mesh, instances] of groups) {
      const batch = this.#instanceBatch(mesh);
      if (instances.length > batch.cap) {
        while (instances.length > batch.cap) batch.cap *= 2;
        batch.data = new Float32Array(batch.cap * 20);
        gl.bindBuffer(gl.ARRAY_BUFFER, batch.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, batch.cap * 80, gl.DYNAMIC_DRAW);
      }
      const { data } = batch;
      instances.forEach(({ model, tint, glow }, i) => {
        const at_ = i * 20;
        data.set(model, at_);
        data[at_ + 16] = tint[0];
        data[at_ + 17] = tint[1];
        data[at_ + 18] = tint[2];
        data[at_ + 19] = glow;
      });
      gl.bindVertexArray(batch.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, batch.buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, instances.length * 20);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.count, instances.length);
    }
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(null);
  }

  #seas({ view, eye }, seas, light, time) {
    if (!seas.length) return;
    const gl = this.#gl, { program, at } = this.#program("sea", SEA, this.crisp), { stage } = this;
    gl.useProgram(program);
    gl.uniformMatrix4fv(at.uView, false, view);
    gl.uniformMatrix4fv(at.uLight, false, light);
    gl.uniform3fv(at.uEye, eye);
    gl.uniform3fv(at.uToLight, TO_SUN);
    if (at.uWaterMood) gl.uniform3fv(at.uWaterMood, stage.waterMood);
    gl.uniform2fv(at.uHalf, stage.island.half);
    for (const [name, unit] of [["uShadowMap", 0], ["uNoise", 1], ["uCells", CELLS], ["uChart", CHART]]) gl.uniform1i(at[name], unit);
    gl.uniform1f(at.uTime, time);
    gl.uniform4fv(at["uRocks[0]"], stage.rocks);
    gl.uniform4fv(at["uRafts[0]"], stage.rafts);
    for (const { mesh, model, side } of seas) {
      if (!mesh.count) continue;
      gl.uniformMatrix4fv(at.uModel, false, model);
      gl.uniform1i(at.uSide, side);
      gl.bindVertexArray(mesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    }
  }

  /**
   * Looks into each Standing Mirror. The pane is marked in the stencil, and what lies round the place it leads to is drawn small
   * inside the mark, from the same side as the island itself, lit by the same shadows. Only nine cells of it, and nothing twice.
   */
  #mirrors({ view, eye }, solid, paint, light, time) {
    const gl = this.#gl, { stage } = this, { island } = stage, glass = this.#program("glass", GLASS), pane = this.#parts.pane;
    const cover = (kind, { model, tone, flash, awake }) => {
      gl.useProgram(glass.program);
      gl.uniformMatrix4fv(glass.at.uView, false, view);
      gl.uniformMatrix4fv(glass.at.uModel, false, model);
      gl.uniform1i(glass.at.uKind, kind);
      gl.uniform3fv(glass.at.uTone, tone);
      gl.uniform1f(glass.at.uTime, time);
      gl.uniform1f(glass.at.uFlash, flash);
      gl.uniform1f(glass.at.uAwake, awake);
      gl.bindVertexArray(pane.vao);
      gl.drawArrays(gl.TRIANGLES, 0, pane.count);
    };
    const look = (own, i, middle) => {
      const [col, row] = own.to, near = [Math.round(col) - island.half[0], Math.round(row) - island.half[1]];
      const inside = multiply(view, translate(...middle), scale(IN_GLASS), translate(island.half[0] - col, -0.12, island.half[1] - row));
      const spy = { view: inside, eye: eye.map((n, k) => (n - middle[k]) / IN_GLASS + [col - island.half[0], 0.12, row - island.half[1]][k]) };
      const seen = ({ still, model }) => still || (Math.abs(model[12] - near[0]) < 1.6 && Math.abs(model[14] - near[1]) < 1.6);
      const part = (item, k) => (item.still ? { ...item, mesh: this.#cut(item, `${i} ${k}`, ...near) } : item);
      gl.useProgram(solid.program);
      gl.uniformMatrix4fv(solid.at.uView, false, spy.view);
      gl.uniform3fv(solid.at.uEye, spy.eye);
      stage.items.forEach((item, k) => { if (item.alpha === 1 && seen(item)) paint(part(item, k)); });
      this.#seas(spy, stage.seas.map((sea, k) => part(sea, `sea ${k}`)), light, time);
      gl.useProgram(solid.program);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      for (const item of stage.items) if (item.alpha !== 1 && seen(item)) paint(item);
    };
    gl.enable(gl.STENCIL_TEST);
    stage.panes.forEach((own, i) => {
      const middle = apply(own.model, PANE), out = apply(own.model, PANE.map((n, k) => n + PANE_FACES[k])).map((n, k) => n - middle[k]);
      if (out.reduce((sum, n, k) => sum + n * (eye[k] - middle[k]), 0) <= 0) return;
      gl.stencilFunc(gl.ALWAYS, i + 1, 255);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
      gl.colorMask(false, false, false, false);
      cover(2, own);
      gl.colorMask(true, true, true, true);
      gl.stencilFunc(gl.EQUAL, i + 1, 255);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
      gl.depthMask(true);
      gl.depthFunc(gl.ALWAYS);
      cover(0, own);
      gl.depthFunc(gl.LEQUAL);
      if (!own.plain) look(own, i, middle);
      // The glass itself, which from here on hides what is behind it again.
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
      gl.depthFunc(gl.ALWAYS);
      cover(1, own);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(false);
      gl.disable(gl.BLEND);
    });
    gl.disable(gl.STENCIL_TEST);
    gl.useProgram(solid.program);
    gl.uniformMatrix4fv(solid.at.uView, false, view);
    gl.uniform3fv(solid.at.uEye, eye);
  }

  #develop({ scene, bloom: [a, b] }) {
    const gl = this.#gl, blur = this.#program("blur", BLUR), bright = this.#program("bright", BRIGHT), develop = this.#program("develop", DEVELOP_DAY, !a);
    const pass = (target, { program, at }, from) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target?.frame ?? null);
      gl.viewport(0, 0, target?.width ?? scene.width, target?.height ?? scene.height);
      gl.useProgram(program);
      this.#bind(PICTURE, from.texture);
      gl.uniform1i(at.uScene, PICTURE);
    };
    gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_STENCIL_ATTACHMENT]);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.#blank);
    if (a) {
      for (const [to, how, from, step] of [[a, bright, scene], [b, blur, a, [1 / a.width, 0]], [a, blur, b, [0, 1 / a.height]]]) {
        pass(to, how, from);
        if (step) gl.uniform2fv(how.at.uStep, step);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      this.#bind(GLOW, a.texture);
    }
    pass(null, develop, scene);
    if (a) gl.uniform1i(develop.at.uBloom, GLOW);
    gl.uniform1f(develop.at.uShade, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    for (const unit of [PICTURE, GLOW]) this.#bind(unit, null);
    gl.bindVertexArray(null);
    gl.enable(gl.DEPTH_TEST);
  }
}
