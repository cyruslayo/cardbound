// The Folded Atlas in 3D: builds an island from any room that Blood reads out, poses what moves, and draws it in the sun.
//
// One unit is one cell. The middle of the room is at 0,0, x runs right, z towards the player, and a floor is at height 0. The
// flap turns about a line a little under the floor: what is on its back is modelled where it lies once folded.

import { HERO_NODES, createFigure, poseHeroNodes, stepFigure } from "./gl_animator.js";
import { BOTTOM_FLAP, RIGHT_FLAP, SECRET_EXIT, TOP_FLAP, biomeIn, floorIn, onEdgeFlap, onEdgeLanding } from "./fold_file.js";
import { BLUR, BRIGHT, NOISE_SIZE, SHADOW, link } from "./gl_shaders.js";
import { DAY_SOLID, DEVELOP_DAY, PATCH, RIBBON, SEAM, SKY } from "./gl_folded_shaders.js";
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

export const FOLDED_MODELS = ["cartographer", "mason", "wraith", "citadel_kit", "canyon_kit", "arch_kit", "archipelago_kit", "shoals_kit", "secret_obelisk"];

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
  ]);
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
    const groupNames = hasB ? ["base", "covered", "holes", "top", "bare", "back", "backAB", "coveredB", "holesB", "topB", "bareB", "backB", "backBA"] : ["base", "covered", "holes", "top", "bare", "back"];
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
    /** What the water needs to know: a number for each cell of the open island, and under that for each of the folded one. */
    this.chart = new Uint8Array(16 * 24);
    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col++) {
        [floor, afterA].forEach((look, side) => {
          const kind = look(col, row);
          this.chart[(side * 12 + row) * 16 + col] = (kind === VOID ? 1 : isWet(kind) ? kind - WATER + 3 : 2) * 32 - 1;
        });
      }
    }
    this.hasWater = this.chart.some((n) => n > 64) || (hasB && backsB.some((c) => isWet(floorIn(c))));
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
        const group = onA ? "top" : onB ? "topB" : landA ? (back(col, row) === VOID ? "holes" : "covered") : landB ? (backB(col, row) === VOID ? "holesB" : "coveredB") : "base";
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
      if (hasB) this.groups.base.cliff.join(this.groups.coveredB.cliff);
    } else {
      this.groups.base.cliff.floats = this.groups.base.cliff.floats.concat(this.groups.covered.cliff.floats);
      this.groups.covered.cliff.floats = [];
      if (hasB) {
        this.groups.base.cliff.floats = this.groups.base.cliff.floats.concat(this.groups.coveredB.cliff.floats);
        this.groups.coveredB.cliff.floats = [];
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

  /** Where each group is with Flap A at `p` (0..1), Flap B at `pB` (0..1), and logical `foldState` (0..4). */
  place(p, pB = 0, foldState = p > 0.5 ? 1 : 0) {
    const signA = this.foldMode === LEFT_FLAP || this.foldMode === BOTTOM_FLAP ? -1 : 1;
    const angle = Math.PI * p * signA, over = this.#aboutHinge(this.foldMode, this.hinge, angle);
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
      const angleB = Math.PI * pB * signB, overB = this.#aboutHinge(this.foldBMode, this.hingeB, angleB);
      const settleB = smooth(0.5, 0.95, pB), riseB = smooth(0.3, 0.8, pB);
      const backBModel = multiply(this.#aboutHinge(this.foldBMode, this.hingeB, angleB - Math.PI * signB), translate(0, lipB, 0));
      out.backAB = { model: backModel, walls: Math.max(rise, 0.02), cliff: 1, rise, gone: p === 0 || bTop };
      out.coveredB = { model: translate(0, -0.21 * settleB, 0), walls: 1 - settleB * 0.98, cliff: 1 };
      out.holesB = { model: translate(0, -7 * settleB * settleB, 0), walls: 1, cliff: 1, gone: pB === 1 };
      out.topB = { model: overB, walls: 1 - riseB * 0.98, cliff: 1 - smooth(0.35, 0.92, pB) * 0.97 };
      out.bareB = { model: overB, walls: 1, cliff: 1 - 0.45 * smooth(0.35, 0.92, pB) };
      out.backB = { model: backBModel, walls: Math.max(riseB, 0.02), cliff: 1, rise: riseB, gone: pB === 0 };
      out.backBA = { model: backBModel, walls: Math.max(riseB, 0.02), cliff: 1, rise: riseB, gone: pB === 0 || aTop };
    }
    return out;
  }

  meshes() { return Object.values(this.groups).flatMap(({ floor, walls, cliff, sea }) => [floor, walls, cliff, sea]).filter(Boolean); }
}

/** Poses an island from Blood's flat numbers, as lists of things to draw. */
class Stage {
  island = null;
  items = [];
  ghosts = [];
  beams = [];
  patches = [];
  mists = [];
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
  #splashes = [];
  #dust = [];
  #prevProps = [];
  #pushHold = [0, 0, 0];
  #launchFlashes = [];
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
    this.#splashes = [];
    this.#dust = [];
    this.#prevProps = [];
    this.#pushHold = [0, 0, 0];
    this.#launchFlashes = [];
    this.#creasePulse = 0;
    const dom = island.biome ?? 0;
    this.waterMood = [...BIOME_WATER[dom]];
    this.skyMood = island.hasObelisk && !this.obeliskClaimed ? [...OBELISK_SKY] : [...BIOME_SKY[dom]];
    if (keep) return;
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
    const { island } = this, [x, z] = [Math.floor(col), Math.floor(row)], at = (c, r) => (isWet(island.floorAt(c, r, folded)) ? LEVEL : this.ground(c, folded, r));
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

  /** `state` and `shores` are what Blood writes with `folded_read_state` and `folded_read_shores`. */
  pose(state, ms, time, shores) {
    const { island, parts } = this, { half, width, height } = island, fold = state[0], foldB = state[14] || 0, foldState = state[13] | 0, folded = foldState;
    if (this.#creasePulse > 0) this.#creasePulse = Math.max(0, this.#creasePulse - ms);
    const pulse = this.#creasePulse > 0 && island.foldMode ? Math.sin((this.#creasePulse / 180) * Math.PI) : 0;
    const isPulseB = this.#creasePulseWhich === "B" && island.hasB;
    const aFolded = foldState === 1 || foldState === 3 || foldState === 4;
    const bFolded = foldState === 2 || foldState === 3 || foldState === 4;
    const tugA = pulse && !isPulseB && !this.still ? pulse * 0.028 * (aFolded ? -1 : 1) : 0;
    const tugB = pulse && isPulseB && !this.still ? pulse * 0.028 * (bFolded ? -1 : 1) : 0;
    const groups = island.place(Math.min(Math.max(fold + tugA, 0), 1), Math.min(Math.max(foldB + tugB, 0), 1), foldState);
    const ease = (speed) => (this.still ? 1 : 1 - Math.exp(-ms / speed));
    const items = (this.items = []), ghosts = (this.ghosts = []);
    this.beams = [];
    this.patches = [];
    this.mists = [];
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
      if (sea) this.seas.push({ mesh: sea, model: own.model, side: name === "back" || (name === "base" && fold > 0.5) ? 1 : 0, still: true });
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
      const showing = gate.folded === folded || (gate.group === "base");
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
      const model = multiply(own ? own.model : identity(), translate(col - half[0], y, row - half[1]), own ? scale(1, Math.max(own.rise, 0.02), 1) : identity());
      if (kind === PUSH_BLOCK) add(parts.push_block, model);
      else if (kind === MIRROR_SLASH || kind === MIRROR_BACK) {
        const aboard = this.#afloat.some((other) => other?.raft && Math.hypot(other.at[0] - col, other.at[1] - row) < 0.6);
        const prismModel = multiply(own ? own.model : identity(), translate(col - half[0], below ? lift : this.#footing(col, row, folded) + lift, row - half[1]), own ? scale(1, Math.max(own.rise, 0.02), 1) : identity(), scale(aboard ? 0.88 : 1), turn((kind === MIRROR_BACK ? 1 : -1) * Math.PI / 4));
        add(parts.mirror, prismModel);
      }
      else if (kind === BOULDER) add(fixed ? parts.rock : parts.boulder, multiply(model, turn((chance(i, 7) + floating.rolled) * Math.PI * 2)));
      else if (kind === RAFT) add(parts.raft, multiply(model, nod(floating.pitch)));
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
          this.panes.push({ model: multiply(own, turn(way > 0 ? 0 : Math.PI)), to: asked && Math.sign(side) !== way ? [state[here + 1], state[here + 2]] : to, tone: echo ? AMETHYST : SILVER, flash: shores[10] * (echo ? 0.6 : 1), awake: asked ? 1 : 0, plain: fold > 0 && fold < 1 });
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
      const hover = who === WRAITH ? 0.06 + (over ? 0.02 : 0) + (this.still ? 0 : 0.015 * Math.sin(time * 1.9) * (1 - clamp(own.speed, 0, 1))) : 0;
      const y = foot + lift + hover;
      const baseModel = multiply(translate(col + leanX - half[0], y, row + leanZ - half[1]), turn(own.facing), scale(who === MASON ? 1.12 : 1.18));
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

      // Light footstep / heave dust puffs (capped <= 12 active).
      if ((own.footstep || (isPushingNow && Math.random() < 0.12)) && !this.still && !over && lift < 0.02 && this.#dust.length < 12) {
        const ox = (Math.sin(own.facing) * 0.08 * own.stepFoot);
        const oz = (Math.cos(own.facing) * 0.08 * own.stepFoot);
        this.#dust.push({ x: col - half[0] + ox, y: foot + 0.03, z: row - half[1] + oz, age: 0, size: own.pushBlend > 0.3 ? 0.24 : 0.16 });
      }
      // Subtle Violet launch burst when a companion is flying.
      if (lift > 0.12 && !this.still && this.#launchFlashes.length < 6) {
        this.#launchFlashes.push({ x: col - half[0], y: foot + lift + 0.25, z: row - half[1], age: 0, tone: [0.68, 0.42, 1.35] });
      }
      if (state[2] === who) {
        this.patches.push({ at: [col - half[0], (who === WRAITH ? this.level(col, row, folded) : foot) + 0.03, row - half[1]], size: this.still ? 0.66 : 0.66 + 0.015 * Math.sin(time * 3), kind: 0, look: [...RINGS[who], 0.95] });
      }
    }

    // Animate dust puffs.
    for (const puff of this.#dust) {
      puff.age += ms / 420;
      if (puff.age < 1) {
        const t = puff.age;
        this.patches.push({ at: [puff.x, puff.y + t * 0.14, puff.z], size: puff.size * (0.65 + t * 0.95), kind: 2, seed: puff.x + puff.z, look: [0.92, 0.88, 0.80, (1 - t) * 0.42] });
      }
    }
    this.#dust = this.#dust.filter(({ age }) => age < 1);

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
    for (const { col, row, group, secret } of island.columns) {
      const own = groups[group];
      if (own.gone || (group !== "base" && fold > 0 && fold < 1)) continue;
      const x = col - half[0], z = row - half[1], won = state[5] === 1 && Math.round(state[CAST + 1]) === col && Math.round(state[CAST + 2]) === row;
      this.beams.push({ from: [x, 0.05, z], to: [x, won ? 2.6 : secret ? 1.9 : 1.25, z], wide: won ? 0.42 : 0.3, kind: secret ? 8 : 4, bright: won ? 1.1 : 0.55, start: 0 });
    }
    for (const { col, row, group } of island.mists) {
      if (groups[group].gone) continue;
      // Gold light burns it away.
      const thick = 1 - 0.86 * this.#light[(row * 16 + col) * 4];
      for (let i = 0; i < 5; i++) this.mists.push({ at: [col - half[0], 0.06 + i * 0.13, row - half[1]], size: 0.72 - i * 0.05, kind: 2, seed: i, look: [1.12, 1.08, 1.24, thick * (0.8 - i * 0.09)] });
    }

    const rayEnds = new Map();
    for (let i = 0; i < state[9]; i++) {
      const at = RAYS + i * 6, [colour, fromCol, fromRow, toCol, toRow] = state.subarray(at, at + 5);
      const from = [fromCol - half[0], BEAM_HIGH, fromRow - half[1]], to = [toCol - half[0], BEAM_HIGH, toRow - half[1]];
      this.beams.push({ from, to, wide: 0.2, kind: colour, bright: state[6], start: 0 });
      // Crisp luminous impact flares at beam endpoints and 90-degree mirror bounce vertices.
      const k = `${Math.round(toCol * 4)},${Math.round(toRow * 4)}`;
      if (!rayEnds.has(k)) {
        rayEnds.set(k, true);
        const tone = TONES[colour] ?? WHITE;
        this.patches.push({ at: [to[0], BEAM_HIGH + 0.01, to[2]], size: 0.28, kind: 6, seed: i * 1.3, look: [tone[0] * 1.25 + 0.2, tone[1] * 1.25 + 0.2, tone[2] * 1.25 + 0.2, state[6] * 0.9] });
      }
    }
    for (const fl of this.#launchFlashes) {
      fl.age += ms / 320;
      if (fl.age < 1) this.patches.push({ at: [fl.x, fl.y, fl.z], size: 0.34 * (0.6 + fl.age * 0.7), kind: 6, seed: fl.x, look: [...fl.tone, (1 - fl.age) * 0.85] });
    }
    this.#launchFlashes = this.#launchFlashes.filter(({ age }) => age < 1);

    for (const splash of this.#splashes) {
      splash.age += ms / 620;
      const { x, z, age, size } = splash, gone = 1 - age;
      if (gone <= 0) continue;
      this.patches.push({ at: [x, LEVEL + 0.02, z], size: size * (0.25 + 0.75 * Math.sqrt(age)), kind: 4, look: [1.1, 1.1, 1.05, gone] });
      for (let i = 0; i < 4; i++) this.mists.push({ at: [x, LEVEL + 0.05 + i * 0.11 * Math.sin(Math.min(age * 1.7, 1) * Math.PI), z], size: size * (0.5 - i * 0.08), kind: 2, seed: i + x, look: [1.15, 1.15, 1.12, gone * 0.9] });
    }
    this.#splashes = this.#splashes.filter(({ age }) => age < 1);

    // The tip of a turning flap has to stay in sight.
    const x = island.width / 2, z = island.height / 2;
    this.corners = [-1, 1].flatMap((a) => [-1, 1].map((b) => [a * (x - 0.3), -0.7, b * (z - 0.15)]));
    // So has the tip of an Obelisk.
    for (const { col, row, group, secret } of island.columns) if (secret && !groups[group].gone && (group === "base" || fold === 0 || fold === 1)) this.corners.push([col - half[0], 1.5, row - half[1] - 0.2]);
    if (fold > 0 && fold < 1) {
      const long = island.flap, angle = Math.PI * fold, way = island.foldMode === LEFT_FLAP ? -1 : 1;
      for (const side of [-z, z]) this.corners.push([island.hinge + way * Math.cos(angle) * long, Math.sin(angle) * long, side]);
    }
    this.mark = `${fold} ${foldB} ${foldState} ${Array.from(state.subarray(CAST, RAYS), (n) => n.toFixed(3)).join()} ${[...this.#open.values()].join()} ${this.#figures.map(({ facing }) => facing.toFixed(2))} ${this.#afloat.map((a) => (a && !a.raft ? a.high.toFixed(3) : ""))}`;
  }

  /** Works out how each boulder and raft lies in the water, and what that does to the water. */
  #float(state, ms, time, folded) {
    const { island } = this, { half } = island, seconds = Math.max(ms, 1) / 1000;
    let rocks = 0, rafts = 0;
    for (let i = 0; i < state[11]; i++) {
      const p = PROPS + i * 6, kind = state[p], [col, row, lift, flags] = state.subarray(p + 1, p + 5);
      if (kind !== BOULDER && kind !== RAFT) continue;
      const below = (flags & 2) !== 0, fixed = (flags & 1) !== 0, was = this.#afloat[i];
      const wet = isWet(island.floorAt(Math.round(col), Math.round(row), folded || below)), x = col - half[0], z = row - half[1];
      const own = (this.#afloat[i] = was ?? { at: null, sunk: wet ? 1 : 0, rolled: 0, speed: [0, 0], high: 0, top: null, lift: 0, pitch: 0, raft: kind === RAFT });
      const go = own.at ? [col - own.at[0], row - own.at[1]] : [0, 0], step = Math.hypot(...go), moving = step > 0.0005 && step < 1.5;
      own.at = [col, row];
      const ease = this.still ? 1 : 1 - Math.exp(-ms / 110);
      if (own.raft) {
        for (const k of [0, 1]) own.speed[k] = mix(own.speed[k], moving ? go[k] / seconds : 0, ease);
        const bob = this.still ? 0 : 0.012 * Math.sin(time * 1.7 + i) + 0.006 * Math.sin(time * 2.9);
        own.high = RAFT_LOW + bob;
        own.top = DECK + bob;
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
      if (wet && moving && !this.still && lift < 0.09 && own.lift >= 0.09) this.#splashes.push({ x, z, age: 0, size: 0.75 });
      if (wet && !moving && own.moved) this.#splashes.push({ x, z, age: 0, size: 1.05 });
      const wanted = wet && !moving && !flying ? 1 : 0;
      own.sunk += (wanted - own.sunk) * (moving && !wet ? 1 : ease);
      if (Math.abs(wanted - own.sunk) < 0.004) own.sunk = wanted;
      if (moving) own.rolled += step * 0.11;
      own.moved = moving;
      own.lift = lift;
      const ground = below ? 0 : this.ground(col, folded);
      own.high = lift + mix(wet && moving ? LEVEL * 0.6 : ground, SUNK, own.sunk);
      own.top = wet && own.sunk > 0.5 ? BOULDER_TOP : null;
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
    this.#chart = this.#texture(gl.R8, 16, 24, gl.NEAREST);
    this.#parts = Object.fromEntries(Object.entries(corners).map(([name, builder]) => {
      const uploaded = this.#upload(builder);
      if (builder.ranges) uploaded.ranges = builder.ranges;
      return [name, uploaded];
    }));
    // White metal takes the colour it is drawn in.
    for (const [name, hex] of [["door_leaf", "#ffc24a"]]) this.#parts[name] = this.#upload(new Builder().stamp(corners[name], identity(), { hex }));
    this.corners = corners;
    this.stage = new Stage(this.#parts);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
  }

  /** Builds the island of a room, and lets go of the last one. */
  load(room, keep = false) {
    const gl = this.#gl;
    for (const { vao, buffer } of this.stage.island?.meshes() ?? []) {
      gl.deleteVertexArray(vao);
      gl.deleteBuffer(buffer);
    }
    this.stage.settle(new Island(room, this.corners, (builder) => this.#upload(builder), keep), keep);
    this.#marked = null;
    for (const cut of this.#cuts.values()) this.#drop(cut);
    this.#cuts.clear();
    this.#bind(CHART, this.#chart);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 16, 24, gl.RED, gl.UNSIGNED_BYTE, this.stage.island.chart);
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
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    this.#develop(screen);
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
