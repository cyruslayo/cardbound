// The overworld in 3D: any world that Blood reads out, drawn as what it is, a map without edges.
//
// One unit is one cell. A cell's place on the map is its place in space, x to the right and z towards the player, and the whole map is there
// again every `width` and every `height` units, in every direction. Whoever walks over an edge simply walks on: the Cartographer and the
// camera are never put back, and the map is drawn wherever it comes into view, as often as it does. So there is no seam that anything could
// jump at. What has a pattern of its own, such as the swell, the clouds and the haze, follows the endless place; what belongs to a cell is
// looked up in charts that repeat.

import { DROP, DUST, GILT, Motes, RIPPLE, SEAMING, SHIMMER, TINTS, spring } from "./feel.js";
import { createFigure, poseHeroNodes, stepFigure } from "./gl_animator.js";
import { BEAM_HIGH, BIOME_SKY, BIOME_WATER, CELLS, CHART, CRIMSON_GATE, EXIT, GILDED_GATE, LIP, PILLAR, PLATE, PREFIXES, SHADOW_SIZE, SIDES, SILVER, SUNK, TILE, TO_SUN, VOID, WALL, WATER, block, chance, fromAbove, stitch } from "./gl_folded.js";
import { DAY_SOLID, PATCH, RIBBON, SKY, onTorus, onTorusInstanced } from "./gl_folded_shaders.js";
import { GLASS, LEVEL, RAFTS, ROCKS, SEA } from "./gl_folded_water.js";
import { toCorners } from "./gl_gltf.js";
import { Builder, STRIDE } from "./gl_meshes.js";
import { apply, clamp, identity, invert, lookAt, mix, multiply, nod, normalize, orthographic, perspective, roll, scale, smooth, translate, turn } from "./gl_math.js";
import { SHADOW } from "./gl_shaders.js";
import { COMPOSITE, GLINT, VEIL, VISTA } from "./gl_torus_shaders.js";

// Codes from core/torus_world.blood.
const CONCH = 16, GLYPH = 17, SPIRE = 18, OBELISK = 20, EYELET = 21;
export const SANCTUARY = 19;
const PUSH_BLOCK = 3, EMITTER = 6, MIRROR_VERT = 7, MIRROR_HORIZ = 8, BOULDER = 11;
const CITADEL = 0, CANYON = 1, ARCHIPELAGO = 2, SHOALS = 3;
/** How many cells a square of the map has along each side: what is drawn, or left out, at once. */
const EDGE = 8;
const SEEN = 6;
const DEGREE = Math.PI / 180, FIELD = 30 * DEGREE, LENS = 2 * Math.tan(FIELD / 2);
const TORUS_SHADOW_SIZE = 1024, WATER_FIELD = 7, FIELD_SUB = 4;
const BOULDER_TOP = 0.08, ROCK = -0.27, ROCK_TOP = 0.01;
const WHITE = [1, 1, 1], ROSE = [1.0, 0.44, 0.40], GOLDEN = [1.0, 0.70, 0.20], CRIMSON = [1, 0.07, 0.1];
/** The colours of the four lands, for the arch at the Antipode. */
const FACETS = [[1.0, 0.86, 0.55], [1.0, 0.42, 0.16], [0.25, 0.95, 0.85], [0.45, 0.55, 1.0]];
/** Which way from the middle of the arch the leg of each land stands. */
const LEGS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
/** The four cardinal realm sanctuaries whose macro-sightlines converge on the Antipode Arch (0, 0). */
const REALM_ANCHORS = [
  { col: 21, row: 4, colour: [1.0, 0.84, 0.48] },   // Paper Citadel (North)
  { col: 11, row: 13, colour: [1.0, 0.58, 0.24] },  // Prism Canyons (West)
  { col: 24, row: 8, colour: [0.46, 0.94, 0.86] },  // Mirror Archipelago / Crimson Court (East)
  { col: 19, row: 18, colour: [0.64, 0.72, 1.0] },  // Tiderunner Shoals (South)
];
/** Warm Unfolded Dawn palette tints (applied via existing uSkyMood / uWaterMood with zero shader cost). */
const DAWN_SKY = [1.14, 1.05, 0.90], DAWN_WATER = [1.08, 1.06, 0.98];
/** What the sky of the Obverse leans towards once Hall 7 is freed (`freed_halls & 64`): twilight gold, by the same uniform, and how far. */
const SPINE_SKY = [1.42, 1.00, 0.58], SPINE_LEAN = 0.75;
/** The same once Hall 8 is freed and the whole Atlas is mended (`freed_halls & 128`): a warm ivory-gold dawn over the Obverse, and silver-gold in the twilight of the Reverse. */
const MENDED_SKY = [2.55, 1.55, 0.66], MENDED_WATER = [1.42, 1.14, 0.82], MENDED_LEAN = 0.92, UNITY_SKY = [2.05, 1.66, 1.10], UNITY_LEAN = 0.85;
/** And what the ground is tinted with then, by the tint that every piece of it has: 1 for each colour before. */
const MENDED_LAND = [1.13, 1.04, 0.84], UNITY_LAND = [1.08, 1.05, 0.98];
/** How high the bloom over a star hangs. */
const BLOOM_HIGH = 0.60;

/** The six mending overworld landmarks (Phase 10). State 0 = leaning/dark/quiet; State 1 = mended/lit/answering; State 2 = the Reverse Hall that belongs to it is freed. */
export const MENDING_LANDMARKS = [
  { id: "mason_post", land: 0, col: 19.2, row: 2.85, anvilCol: 18.55, anvilRow: 2.85, label: "Mason's Post" },
  { id: "belfry", land: 0, col: 22.0, row: 3.0, label: "Citadel Belfry" },
  { id: "sea_frames", land: 2, col: 23.0, row: 11.0, farCol: 26.0, farRow: 11.0, label: "Archipelago Sea Frames" },
  { id: "lighthouse", land: 3, col: 18.2, row: 19.35, skiffCol: 19.05, skiffRow: 19.48, label: "Shoals Lighthouse" },
  { id: "sewn_bridge", land: 1, col: 10.0, row: 13.0, label: "Canyon Sewn Bridge" },
  { id: "confluence_cairn", land: -1, col: 3.0, row: 0.0, label: "Confluence Cairn" },
];

/** Far overworld vistas (sea stacks, arches, reefs, skiffs; abyssal ribs, chains, monoliths). */
const VISTA_NAMES = ["sea_stack", "sea_arch", "reef_islet", "far_skiff", "abyssal_rib", "binding_chain", "folio_monolith"];
const VISTA_OBVERSE = ["sea_stack", "sea_arch", "reef_islet", "far_skiff"], VISTA_REVERSE = ["abyssal_rib", "binding_chain", "folio_monolith"];
/** Curated sparse counts per sheet (inside the Phase 14C ranges). */
const VISTA_QUOTA = {
  sea_stack: 18, sea_arch: 8, reef_islet: 14, far_skiff: 6,
  abyssal_rib: 16, binding_chain: 10, folio_monolith: 8,
};
/** Subtle nearest-biome tints, per sheet (Citadel, Canyons, Archipelago, Shoals). */
const VISTA_TINT = [
  [[1.04, 1.00, 0.94], [1.09, 0.99, 0.87], [0.95, 1.03, 1.05], [0.99, 1.05, 0.97]],
  [[1.02, 1.01, 1.06], [1.05, 0.99, 0.94], [0.96, 1.03, 1.08], [0.90, 0.94, 1.12]],
];
/** Every dynamic causeway path (Reverse Halls 1..8, Obverse star paths) kept clear by a 2-tile safe zone. */
const VISTA_CAUSEWAYS = [
  // Reverse Hall 7 (18, 10..5) and Hall 8 (14, 9..6), explicitly.
  ...[5, 6, 7, 8, 9, 10].map((row) => [18, row]), ...[6, 7, 8, 9].map((row) => [14, row]),
  // Reverse Halls 1..6 paths and shared spines.
  [16, 6], [16, 7], [16, 8], [16, 9], [26, 7], [26, 8], [26, 9],
  [5, 11], [5, 12], [6, 12], [7, 12], [8, 12], [9, 12], [10, 12], [11, 12], [12, 12],
  [18, 12], [19, 12], [20, 12], [21, 12], [22, 12], [23, 12], [24, 12],
  [17, 15], [17, 16], [17, 17], [17, 18], [17, 19], [18, 19],
  // Obverse star-causeway spans.
  [7, 6], [7, 7], [7, 8], [8, 15], [8, 16], [8, 17], [19, 19], [20, 19], [21, 19], [22, 19],
];

export const TORUS_MODELS = ["torus_props", "sanctuary_pavilion", "atlas_props", "mending_props", "torus_vistas"];
export const readTorusParts = (models) => Object.fromEntries([
  ["sanctuary", toCorners(models.sanctuary_pavilion, ["sanctuary_pavilion"])],
  ...["spire", "needle", "pedestal", "bloom", "conch", "arch", "keystone"].map((name) => [name, toCorners(models.torus_props, [name])]),
  ...["foundry_anvil", "belfry_tower", "lighthouse", "confluence_cairn"].map((name) => [name, toCorners(models.atlas_props, [name])]),
  ...["mason_doorway", "doorway_lamp", "sewn_bridge", "bridge_thread", "shore_skiff"].map((name) => [name, toCorners(models.mending_props, [name])]),
  ...VISTA_NAMES.map((name) => [name, toCorners(models.torus_vistas, [name])]),
]);

const wrap = (n, size) => ((n % size) + size) % size;
const wet = (ground) => ground >= WATER && ground < CONCH;

/** What never changes about a world, from its TORS file. The format is in core/torus_world.blood. */
export function readWorld(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length), two = (at) => view.getUint16(at, true);
  const width = bytes[5], height = bytes[6], [home, stars, conches, things, bridges] = [7, 9, 11, 13, 15].map(two), area = width * height;
  let at = 17;
  const cells = bytes.slice(at, (at += area)), spot = (cell) => ({ col: cell % width, row: Math.floor(cell / width) });
  const list = (count, size, read) => Array.from({ length: count }, () => { const one = read(at); at += size; return one; });
  const world = {
    width, height, home: spot(home), ground: cells.map((cell) => cell & 31), biome: cells.map((cell) => cell >> 5),
    stars: list(stars, 5, (i) => ({ ...spot(two(i)), room: two(i + 2), land: bytes[i + 4] & 7, sealed: bytes[i + 4] > 7 })),
    conches: list(conches, 3, (i) => ({ ...spot(two(i)), voice: bytes[i + 2] })),
    things: list(things, 4, (i) => ({ kind: bytes[i] & 15, fixed: bytes[i] > 15, ...spot(two(i + 1)) })),
    bridges: list(bridges, 6, (i) => ({ ...spot(two(i)), glyph: spot(two(i + 2)), dir: bytes[i + 4], long: bytes[i + 5] })),
  };
  /** The Sanctuaries that have rooms, each with the places of its stars in the list, and the Obelisks, in the order of their cells. */
  world.vaults = [...new Set(cells.keys())].filter((cell) => world.ground[cell] === SANCTUARY).map((cell) => ({ ...spot(cell), cell, stars: [] }));
  world.obelisks = [...cells.keys()].filter((cell) => world.ground[cell] === OBELISK).map(spot);
  world.stars.forEach(({ col, row }, i) => world.vaults.find((vault) => vault.col === col && vault.row === row)?.stars.push(i));
  world.at = (col, row) => wrap(row, height) * width + wrap(col, width);
  world.floorAt = (col, row) => world.ground[world.at(col, row)];
  return world;
}

/** How high each cell is raised in what is drawn: a sanctuary, from which the ground slopes down the further one walks from it. */
function raise(world, summits) {
  const high = new Float32Array(world.width * world.height);
  for (const { col, row, high: top, flat, slope } of summits) {
    const far = new Map([[world.at(col, row), 0]]), queue = [[col, row]];
    for (const [c, r] of queue) {
      const cell = world.at(c, r), steps = far.get(cell), lift = Math.max(top - Math.max(steps - flat, 0) * slope, 0);
      high[cell] = Math.max(high[cell], lift);
      if (!lift) continue;
      for (const [x, z] of SIDES) {
        const to = world.at(c + x, r + z);
        if (far.has(to) || world.ground[to] === VOID || wet(world.ground[to])) continue;
        far.set(to, steps + 1);
        queue.push([c + x, r + z]);
      }
    }
  }
  return high;
}

/** The most that the view can be turned to either side, and every direction from which anything can then be looked at, towards the edges of a wide picture too. */
const TURN = 32 * DEGREE;
const FROM = [10, 35, 60, 88].flatMap((up) => Array.from({ length: 9 }, (_, i) => { const aside = (i / 4 - 1) * 60 * DEGREE, flat = Math.cos(up * DEGREE); return [Math.sin(aside) * flat, Math.sin(up * DEGREE), Math.cos(aside) * flat]; }));

/** The same triangles without those that nobody can ever see: the undersides, and what faces away to the north. */
function visible({ floats }) {
  const list = floats instanceof Float32Array ? floats : new Float32Array(floats), long = STRIDE * 3, out = new Float32Array(list.length);
  let to = 0;
  for (let i = 0; i < list.length; i += long) {
    const p = (k, a) => list[i + k * STRIDE + a], u = [0, 1, 2].map((a) => p(1, a) - p(0, a)), v = [0, 1, 2].map((a) => p(2, a) - p(0, a));
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    // Which side of it is the outer one is told by its corners, whatever way round they run.
    if (n[0] * p(0, 3) + n[1] * p(0, 4) + n[2] * p(0, 5) < 0) n = n.map((c) => -c);
    if (!FROM.some((way) => way[0] * n[0] + way[1] * n[1] + way[2] * n[2] > 0)) continue;
    out.set(list.subarray(i, i + long), to);
    to += long;
  }
  return { floats: out.subarray(0, to) };
}

/** The triangles of a piece that pass, given the outward normal of each, its middle and its size. */
function only({ floats }, pass) {
  const out = [], long = STRIDE * 3;
  for (let i = 0; i < floats.length; i += long) {
    const p = (k, a) => floats[i + k * STRIDE + a], u = [0, 1, 2].map((a) => p(1, a) - p(0, a)), v = [0, 1, 2].map((a) => p(2, a) - p(0, a)), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const size = Math.hypot(...n) || 1e-9, way = n[0] * p(0, 3) + n[1] * p(0, 4) + n[2] * p(0, 5) < 0 ? -1 : 1;
    if (pass(n.map((c) => c * way / size), [0, 1, 2].map((a) => (p(0, a) + p(1, a) + p(2, a)) / 3), size / 2)) for (let k = 0; k < long; k++) out.push(floats[i + k]);
  }
  return { floats: out };
}
/** What one sees of a paving from as far off as this: the tops of its stones, and all round it if there may be nothing beside it. */
function faceOf(part, edge) {
  const face = only(part, (n, [x, y, z], size) => (n[1] > 0.95 && y > 0.05 && size > 0.004) || (edge && y < 0.11 && Math.max(Math.abs(x), Math.abs(z)) > 0.49)), top = topOf(part), { floats } = face;
  // Without the rounded edges of the stones, the joints between them would be too broad: they are drawn paler instead.
  for (let i = 0; i < floats.length; i += STRIDE) if (floats[i + 4] > 0.95 && floats[i + 1] < 0.103) for (const k of [0, 1, 2]) floats[i + 8 + k] = mix(floats[i + 8 + k], top[k], 0.66);
  return face;
}

const shared = new Float32Array(1), sharedBits = new Uint32Array(shared.buffer);
/** A number in 16 bits, as graphics cards read them. */
function half(n) {
  shared[0] = n;
  const bits = sharedBits[0], sign = (bits >>> 16) & 0x8000, power = ((bits >>> 23) & 255) - 112;
  return power <= 0 ? sign : sign | (power << 10) | ((bits >>> 13) & 1023);
}
/** How many bytes a corner takes: its place, its normal, and in 16 bits each its roughness and metalness, its colour, what it is made of and how much it glows. */
const PACKED = 32;

/** Puts triangles on the graphics card with each corner only once, and packed: they are read so often that it halves the time. */
function pack(gl, { floats: list }) {
  const floats = list instanceof Float32Array ? list : new Float32Array(list), words = new Int32Array(floats.buffer, floats.byteOffset, floats.length), count = floats.length / STRIDE;
  const index = new Uint32Array(count), own = new Float32Array(floats.length), slots = new Int32Array(1 << Math.ceil(Math.log2(count * 2 + 16))).fill(-1), mask = slots.length - 1, held = new Int32Array(own.buffer);
  let corners = 0;
  for (let i = 0; i < count; i++) {
    let hash = 17;
    for (let k = 0; k < STRIDE; k++) hash = Math.imul(hash ^ words[i * STRIDE + k], 0x01000193) ^ (hash >>> 15);
    for (let slot = hash & mask; ; slot = (slot + 1) & mask) {
      const at = slots[slot];
      if (at < 0) {
        slots[slot] = index[i] = corners;
        own.set(floats.subarray(i * STRIDE, (i + 1) * STRIDE), corners++ * STRIDE);
        break;
      }
      let same = true;
      for (let k = 0; same && k < STRIDE; k++) same = held[at * STRIDE + k] === words[i * STRIDE + k];
      if (same) { index[i] = at; break; }
    }
  }
  const packed = new ArrayBuffer(corners * PACKED), places = new Float32Array(packed), bytes = new Int8Array(packed), halves = new Uint16Array(packed);
  for (let i = 0; i < corners; i++) {
    const at = i * STRIDE, to = i * PACKED;
    for (let k = 0; k < 3; k++) {
      places[to / 4 + k] = own[at + k];
      bytes[to + 12 + k] = Math.round(clamp(own[at + 3 + k], -1, 1) * 127);
      halves[to / 2 + 10 + k] = half(own[at + 8 + k]);
    }
    for (let k = 0; k < 2; k++) {
      halves[to / 2 + 8 + k] = half(own[at + 6 + k]);
      halves[to / 2 + 13 + k] = half(own[at + 11 + k]);
    }
  }
  const vao = gl.createVertexArray(), buffer = gl.createBuffer(), indices = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, packed, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  [[3, gl.FLOAT, false, 0], [3, gl.BYTE, true, 12], [2, gl.HALF_FLOAT, false, 16], [3, gl.HALF_FLOAT, false, 20], [2, gl.HALF_FLOAT, false, 26]].forEach(([size, type, norm, offset], i) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, size, type, norm, PACKED, offset);
  });
  gl.bindVertexArray(null);
  return { vao, buffer, indices, count };
}
function drawMesh(gl, { vao, indices, count }) {
  gl.bindVertexArray(vao);
  if (indices) gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
  else gl.drawArrays(gl.TRIANGLES, 0, count);
}

/** The colour of a piece from high up. */
function topOf({ floats }) {
  const sum = [0, 0, 0];
  let all = 0;
  for (let i = 0; i < floats.length; i += STRIDE) {
    if (floats[i + 4] < 0.9 || floats[i + 1] < 0.08) continue;
    all++;
    for (const k of [0, 1, 2]) sum[k] += floats[i + 8 + k];
  }
  return sum.map((n) => n / (all || 1));
}


/** A deterministic 0..1 hash over a cell and salt for vista curation. */
const vistaHash = (col, row, salt) => {
  let h = Math.imul(col + 1, 0x9e3779b1) ^ Math.imul(row + 1, 0x85ebca77) ^ Math.imul(salt + 1, 0xc2b2ae3d);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

/** Deterministic, sparse, safe-zone vista placements for one sheet: VOID or deep-water cells at Chebyshev >= 2 from land, stars, sanctuaries, conches and every causeway. */
function buildVistas(world, sheetId) {
  const { width, height, ground, biome } = world, area = width * height, blocked = new Uint8Array(area);
  const block = (col, row) => { for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) blocked[wrap(row + dr, height) * width + wrap(col + dc, width)] = 1; };
  for (let row = 0; row < height; row++) for (let col = 0; col < width; col++) {
    const kind = ground[row * width + col];
    if (kind !== VOID && kind !== WATER) block(col, row);
  }
  for (const star of world.stars) block(star.col, star.row);
  for (const conch of world.conches) block(conch.col, conch.row);
  for (const bridge of world.bridges) {
    for (let k = 0; k < bridge.long; k++) block(bridge.col + SIDES[bridge.dir][0] * k, bridge.row + SIDES[bridge.dir][1] * k);
    block(bridge.col, bridge.row); block(bridge.glyph.col, bridge.glyph.row);
  }
  for (const [col, row] of VISTA_CAUSEWAYS) block(col, row);

  const candidates = [];
  for (let row = 0; row < height; row++) for (let col = 0; col < width; col++) {
    const cell = row * width + col, kind = ground[cell];
    if (blocked[cell] || (kind !== VOID && kind !== WATER)) continue;
    candidates.push({ col, row, kind, order: vistaHash(col, row, sheetId * 131 + 7) });
  }
  candidates.sort((a, b) => a.order - b.order || a.row - b.row || a.col - b.col);

  const placements = Object.fromEntries(VISTA_NAMES.map((name) => [name, []]));
  const used = new Uint8Array(area), spaced = new Uint8Array(area);
  const mark = (col, row) => { for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) spaced[wrap(row + dr, height) * width + wrap(col + dc, width)] = 1; };
  const add = (type, col, row, kind) => {
    const cell = row * width + col, tint = VISTA_TINT[sheetId][biome[cell] & 3] ?? WHITE;
    const h1 = vistaHash(col, row, sheetId * 197 + 11), h2 = vistaHash(col, row, sheetId * 197 + 23), h3 = vistaHash(col, row, sheetId * 197 + 37), h4 = vistaHash(col, row, sheetId * 197 + 53), h5 = vistaHash(col, row, sheetId * 197 + 71);
    let sx, sy, y, height, radius, bob = 0;
    if (type === "sea_stack") { sx = 0.62 + h4 * 0.16; sy = sx; y = LEVEL - 0.58; height = 2.3006 * sy; radius = 0.68 * sx + 0.08; }
    else if (type === "sea_arch") { sx = 0.42 + h4 * 0.06; sy = sx; y = -1.30; height = 1.8820 * sy; radius = 1.769 * sx + 0.08; }
    else if (type === "reef_islet") { sx = 0.42 + h4 * 0.06; sy = sx; y = -0.80; height = 0.9081 * sy; radius = 1.02 * sx + 0.08; }
    else if (type === "far_skiff") { sx = 0.42 + h4 * 0.10; sy = sx; y = kind === WATER ? LEVEL + 0.012 : -0.72; height = 1.0604 * sy; radius = 0.83 * sx + 0.08; bob = 1; }
    else if (type === "abyssal_rib") { sx = 0.92 + h4 * 0.20; sy = 7.9 / 4.260; y = -9.5; height = 7.9; radius = 1.10 * sx + 0.12; }
    else if (type === "binding_chain") { sx = 0.84 + h4 * 0.20; sy = 7.9 / 2.9688; y = -9.5; height = 7.9; radius = 0.69 * sx + 0.10; }
    else { sx = 0.88 + h4 * 0.22; sy = 8.7 / 4.260; y = -10.0; height = 8.7; radius = 0.77 * sx + 0.10; }
    placements[type].push({
      x: col + (h1 - 0.5) * 0.18, z: row + (h5 - 0.5) * 0.18, y, sx, sy,
      rot: h2 * Math.PI * 2, phase: h3 * Math.PI * 2, bob,
      r: tint[0], g: tint[1], b: tint[2], glow: type === "far_skiff" ? 0.03 : 0,
      hx: radius, yc: y + height * 0.5, hy: height * 0.5 + 0.05,
    });
  };
  const suites = sheetId === 0
    ? [["sea_arch", VOID], ["reef_islet", VOID], ["far_skiff", WATER], ["sea_stack", null]]
    : [["folio_monolith", null], ["abyssal_rib", null], ["binding_chain", null]];
  const pick = (type, kind, spread) => {
    for (const c of candidates) {
      if (placements[type].length >= VISTA_QUOTA[type]) break;
      if (kind !== null && c.kind !== kind) continue;
      const cell = c.row * width + c.col;
      if (used[cell] || (spread && spaced[cell])) continue;
      used[cell] = 1;
      if (spread) mark(c.col, c.row);
      add(type, c.col, c.row, c.kind);
    }
  };
  // First pass keeps every vista at least two tiles from the next; later passes relax only that display spacing, never the safe zone.
  for (const [type, kind] of suites) pick(type, kind, 1);
  for (const [type, kind] of suites) pick(type, kind, 0);
  for (const [type] of suites) pick(type, null, 0);
  return placements;
}

/** The meshes of a world, in squares. */
function buildGlobe(world, parts, upload, summits = [], sheetId = 0) {
  const { width, height, floorAt } = world, high = raise(world, summits), biome = (col, row) => world.biome[world.at(col, row)], highAt = (col, row) => high[world.at(col, row)];
  const spans = new Set(), gates = [], squares = [];
  for (const { col, row, dir, long } of world.bridges) for (let k = 0; k < long; k++) spans.add(world.at(col + SIDES[dir][0] * k, row + SIDES[dir][1] * k));
  const faces = [false, true].map((edge) => PREFIXES.map((land) => faceOf(parts[`${land}tile`], edge)));
  const ivy = only(parts.ivy, (n, _, size) => n[2] > 0.3 && size > 0.0015);
  const isVoid = (col, row) => floorAt(col, row) === VOID;
  const inland = (col, row) => {
    let far = 4;
    for (let r = -3; r <= 3; r++) for (let c = -3; c <= 3; c++) if (isVoid(col + c, row + r)) far = Math.min(far, Math.hypot(c, r));
    return far;
  };
  const lay = (col, row, { solid, cliff, decor, sea, cast }) => {
    const kind = floorAt(col, row);
    if (kind === VOID) return void adorn(col, row, decor);
    const own = biome(col, row), land = PREFIXES[own], lift = highAt(col, row), at = translate(col, lift, row), quarter = turn(Math.floor(chance(col, row, 3) * 4) * Math.PI / 2), water = wet(kind);
    const open = SIDES.map(([x, z]) => isVoid(col + x, row + z)), rim = open.some(Boolean) || [[-1, -1], [1, -1], [1, 1], [-1, 1]].some(([x, z]) => isVoid(col + x, row + z));
    // A raised cell needs something under it, too, where its neighbour is lower.
    const step = lift > 0.02 && !rim && SIDES.some(([x, z]) => (wet(floorAt(col + x, row + z)) ? LEVEL : highAt(col + x, row + z)) < lift - 0.05);
    if (water) {
      const face = (points, places) => { for (const i of [0, 1, 2, 0, 2, 3]) sea.corner(points[i], [0, 1, 0], places[i]); };
      sea.at(at, () => face([[-0.5, LEVEL, -0.5], [0.5, LEVEL, -0.5], [0.5, LEVEL, 0.5], [-0.5, LEVEL, 0.5]], Array(4).fill([0, 0])));
      SIDES.forEach((_, i) => {
        if (!open[i]) return;
        const from = i % 2 ? row : col, long = 1.1 + 0.8 * chance(col, row, i + 20);
        sea.at(multiply(at, turn(i * Math.PI / 2)), () => {
          const points = [[-0.5, LEVEL, -0.5], [0.5, LEVEL, -0.5], [0.5, LEVEL - 0.05, -0.53], [-0.5, LEVEL - 0.05, -0.53]], under = [points[3], points[2], [0.5, LEVEL - long, -0.6], [-0.5, LEVEL - long, -0.6]];
          face(points, [[0.001, from], [0.001, from + 1], [0.05, from + 1], [0.05, from]]);
          face(under, [[0.05, from], [0.05, from + 1], [1, from + 1], [1, from]]);
        });
      });
    } else {
      solid.stamp(faces[rim || lift > 0 ? 1 : 0][own], multiply(at, translate(0, -TILE, 0), quarter), { hex: ["#ffffff", "#f3f0ea", "#fbf4ea", "#ebe8e4"][Math.floor(chance(col, row, 9) * 4)] });
      cast.at(at, () => { for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) cast.corner([x, -0.03, z], [0, 1, 0]); });
    }
    if (step) cliff.stamp(parts[`${land}skirt`], multiply(at, translate(0, -0.1 - lift - 0.3, 0), scale(1, lift + 0.3, 1), quarter));
    if (rim) {
      // The rock under the middle hangs lowest, but nobody can ever see that.
      const deep = 1.15 + Math.min(inland(col, row), 2) * 0.55 + 0.8 * chance(col, row, 1) + lift, down = (water ? LEVEL - 0.04 - 0.045 * deep : -0.1) - deep;
      // Of its sides, those that look out over nothing, and none that only the north can see.
      const model = multiply(at, translate(0, down, 0), scale(1, deep, 1), quarter), corner = (x, z) => isVoid(col + x, row + z);
      const out = [[1, 0, open[1] || corner(1, 1)], [-1, 0, open[3] || corner(-1, 1)], [0, 1, open[2] || corner(-1, 1) || corner(1, 1)]].filter(([, , is]) => is);
      if (out.length) cliff.stamp(only(parts[`${land}skirt`], (n) => { const x = model[0] * n[0] + model[8] * n[2], z = model[2] * n[0] + model[10] * n[2]; return out.some(([a, b]) => x * a + z * b > (b ? -0.05 : 0.2)); }), model);
      if (own === CITADEL) SIDES.forEach((_, i) => { if (i && open[i] && chance(col, row, i + 5) > 0.45) cliff.stamp(ivy, multiply(at, turn((i - 2) * Math.PI / 2), translate(0, -0.99, 0.51))); });
    }
    if (rim && !water) {
      SIDES.forEach(([x, z], i) => {
        if (!open[i] || spans.has(world.at(col + x, row + z))) return;
        const luck = chance(col, row, i + 11), side = multiply(at, turn(i * Math.PI / 2));
        if (own === ARCHIPELAGO && i !== 2 && luck > 0.42 && isVoid(col + 2 * x, row + 2 * z)) {
          const small = 0.86 + 0.36 * chance(col, row, i + 31), slide = (chance(col, row, i + 41) - 0.5) * 0.3, m = multiply(side, translate(slide, -0.62 * small, -0.47), scale(small)), tree = parts[luck > 0.72 ? "cypress" : "pine"];
          for (const b of [solid, cast]) b.stamp(tree, m);
        } else if (own === SHOALS && i !== 2 && luck > 0.55) {
          for (const b of [solid, cast]) b.stamp(parts.bollard, multiply(side, translate((chance(col, row, i + 41) - 0.5) * 0.5, -0.3, -0.43)));
        }
      });
    }
    const both = (part, m, look) => { solid.stamp(part, m, look); cast.stamp(part, m); };
    if (kind === WALL) {
      both(parts[`${land}wall`], at);
    } else if (kind === PILLAR && world.stars.some((star) => star.sealed && LEGS.some(([x, z]) => world.at(star.col + x, star.row + z) === world.at(col, row)))) {
      // A leg of the arch stands here.
    } else if (kind === PILLAR) {
      both(parts.pillar, at);
    } else if (kind === EXIT) { for (const b of [solid, cast]) b.stamp(parts.pedestal, at); }
    else if (kind === SANCTUARY) { for (const b of [solid, cast]) b.stamp(parts.sanctuary, at); }
    else if (kind === OBELISK) { for (const b of [solid, cast]) b.stamp(parts.obelisk, at); }
    else if (kind === PLATE) solid.stamp(parts.plate, at);
    else if (kind === CONCH) { for (const b of [solid, cast]) b.stamp(parts.conch, at); }
    else if (kind === SPIRE) { for (const b of [solid, cast]) b.stamp(parts.spire, at); }
    else if (kind === GLYPH) glyph(solid, at);
    else if (kind === EYELET) eyelet(solid, at);
    else if (kind === GILDED_GATE || kind === CRIMSON_GATE) {
      const free = (c, r) => { const k = floorAt(c, r); return k === VOID || k === WALL || k === PILLAR ? 0 : 1; };
      const across = free(col - 1, row) + free(col + 1, row) > free(col, row - 1) + free(col, row + 1), model = multiply(at, turn(across ? Math.PI / 2 : 0));
      if (kind === CRIMSON_GATE) both(parts.crimson_posts, model);
      else both(parts.door_posts, multiply(model, scale(1, 1.65, 1.2)), { hex: "#f0dcb0" });
      gates.push({ kind, col, row, model });
    }

    // Two lands are sewn together wherever they meet, also over the edge of the map.
    for (const [x, z] of [[1, 0], [0, 1]]) {
      const to = [col + x, row + z];
      if (isVoid(...to) || biome(...to) === own) continue;
      const ends = [-1, 1].map((way) => isVoid(col + z * way, row + x * way) && isVoid(to[0] + z * way, to[1] + x * way));
      const y = Math.max(water ? LEVEL + 0.035 : lift, wet(floorAt(...to)) ? LEVEL + 0.035 : highAt(...to)), m = multiply(translate(col + x / 2, y, row + z / 2), turn(x ? Math.PI / 2 : 0));
      stitch(solid, m, ends, col * 3 + row);
    }
  };

  /** The glyph of a hinge: a brass knuckle let into the floor, with a leaf to either side. */
  const glyph = (b, at) => {
    b.at(at, () => {
      b.paint("#24406f");
      b.surface = 8;
      block(b, [-0.4, 0.4], [0, 0.022], [-0.4, 0.4], [0.4, 0]);
      b.paint("#e0ac48");
      b.surface = 8;
      b.glow = 0.35;
      for (const x of [-0.36, 0.36]) block(b, [x - 0.03, x + 0.03], [0, 0.04], [-0.39, 0.39], [0.3, 1]);
      for (const z of [-0.36, 0.36]) block(b, [-0.39, 0.39], [0, 0.04], [z - 0.03, z + 0.03], [0.3, 1]);
      for (const z of [-0.2, 0, 0.2]) block(b, [-0.05, 0.05], [0, 0.075], [z - 0.085, z + 0.085], [0.25, 1]);
      for (const [x, z] of [[-0.17, -0.1], [-0.17, 0.1], [0.17, -0.1], [0.17, 0.1]]) block(b, [x - 0.1, x + 0.1], [0, 0.045], [z - 0.035, z + 0.035], [0.3, 1]);
      b.glow = 0;
    });
  };

  /** A recessed Brass Light Eyelet piercing straight through the vellum page between Obverse and Reverse. */
  const eyelet = (b, at) => {
    b.at(at, () => {
      b.paint("#2e1824");
      b.surface = 8;
      block(b, [-0.28, 0.28], [0, 0.018], [-0.28, 0.28], [0.35, 0]);
      b.paint("#e0ac48");
      b.surface = 8;
      b.glow = 0.28;
      for (const x of [-0.32, 0.32]) block(b, [x - 0.055, x + 0.055], [0, 0.052], [-0.375, 0.375], [0.28, 1]);
      for (const z of [-0.32, 0.32]) block(b, [-0.375, 0.375], [0, 0.052], [z - 0.055, z + 0.055], [0.28, 1]);
      b.glow = 0;
    });
  };

  /** Crumbs of land that hang far below, where there is nothing else. Nobody could ever walk there, and they are too low to look as if. */
  const adorn = (col, row, decor) => {
    if (chance(col, row, 51) < 0.62) return;
    let own = -1, near = 99;
    for (let r = -4; r <= 4; r++) for (let c = -4; c <= 4; c++) {
      const far = Math.hypot(c, r);
      if ((!isVoid(col + c, row + r) || spans.has(world.at(col + c, row + r))) && far < near) [near, own] = [far, biome(col + c, row + r)];
    }
    if (near < 2.1 || own < 0) return;
    // Only one to each neighbourhood.
    for (let r = -1; r <= 1; r++) for (let c = -1; c <= 1; c++) if ((c || r) && chance(wrap(col + c, width), wrap(row + r, height), 51) > chance(col, row, 51)) return;
    const wide = 0.8 + 0.9 * chance(col, row, 52), low = -1.9 - 1.9 * chance(col, row, 53), land = PREFIXES[own], at = multiply(translate(col, low, row), turn(chance(col, row, 54) * 6.28), scale(wide));
    decor.stamp(parts[`${land}tile`], multiply(at, translate(0, -TILE, 0)));
    decor.stamp(parts[`${land}skirt`], multiply(at, translate(0, -1.7, 0), scale(1, 1.6, 1)));
    if (own === ARCHIPELAGO || own === CITADEL) for (const [i, name] of ["cypress", "pine"].entries()) decor.stamp(parts[name], multiply(at, translate(i ? 0.22 : -0.2, 0, i ? 0.1 : -0.15), scale(0.75 + 0.3 * chance(col, row, 55 + i))));
    else if (own === CANYON) decor.stamp(parts.canyon_wall, multiply(at, scale(0.5, 1.3, 0.5)));
    else decor.stamp(parts.rock, at);
    // The map leaves them out: from straight above they would look like places to go to.
  };

  for (let z = 0; z < height; z += EDGE) {
    for (let x = 0; x < width; x += EDGE) {
      const own = Object.fromEntries(["solid", "cliff", "decor", "sea", "cast"].map((name) => [name, new Builder()])), wide = Math.min(EDGE, width - x), long = Math.min(EDGE, height - z);
      for (let row = z; row < z + long; row++) for (let col = x; col < x + wide; col++) lay(col, row, own);
      // solid and cliff share DAY_SOLID, landMood and CULL_FACE: one merged, top-down mesh and one draw per square.
      if (own.cliff.floats.length) own.solid.floats = own.solid.floats.concat(own.cliff.floats);
      own.cliff.floats = [];
      const made = Object.fromEntries(Object.entries(own).map(([name, b]) => [name, b.floats.length ? upload(name === "sea" || name === "cast" ? b : fromAbove(visible(b))) : null]));
      squares.push({ x: x - 0.5, z: z - 0.5, wide, long, ...made });
    }
  }
  // The deck of each bridge: planks of cedar on two girders, with a rail of brass. It runs from its hinge towards -z, and lies at the height of the floor.
  const decks = world.bridges.map(({ long }) => {
    const b = new Builder();
    b.surface = 8;
    for (let i = 0; i < long * 4; i++) {
      b.paint(i % 3 ? "#d8b88c" : "#bfa47f");
      b.surface = 8;
      block(b, [-0.44, 0.44], [-0.1, 0], [-0.012 - (i + 1) * 0.25, -0.03 - i * 0.25], [0.85, 0]);
    }
    b.paint("#d6a548");
    b.surface = 8;
    for (const x of [-0.45, 0.45]) block(b, [x - 0.045, x + 0.045], [-0.13, 0.035], [-long + 0.01, -0.01], [0.3, 1]);
    for (let i = 0; i <= long; i++) block(b, [-0.46, 0.46], [-0.125, -0.095], [-Math.min(i + 0.08, long), -Math.max(i - 0.08, 0)], [0.3, 1]);
    return upload(b);
  });
  /** The causeways that have risen, each in one piece: pale paper slabs, edged and sewn with gold. `cells` has an 8 where one lies, and `highOf` is the height of the ground. */
  const span = (cells, highOf) => {
    const left = new Set([...cells.keys()].filter((cell) => cells[cell] & 8)), found = [];
    while (left.size) {
      const first = Math.min(...left), run = [first], along = left.has(first + 1);
      left.delete(first);
      for (let next = first; left.delete((next += along ? 1 : width)); ) run.push(next);
      const b = new Builder(), [col, row] = [first % width, Math.floor(first / width)];
      const slab = (x, z, wide, long, low, tall, look) => block(b, [x - wide, x + wide], [low, tall], [z - long, z + long], look);
      run.forEach((_, k) => {
        for (const half of [-0.25, 0.25]) {
          const at = k + half, high = highOf(col + (along ? at : 0), row + (along ? 0 : at)), put = (side, ahead, w, l, low, tall, look) => (along ? slab(at + ahead, side, l, w, high + low, high + tall, look) : slab(side, at + ahead, w, l, high + low, high + tall, look));
          b.paint((k * 2 + (half > 0)) % 2 ? "#f3e6c6" : "#e9d8b0");
          b.surface = 8;
          put(0, 0, 0.44, 0.24, -0.11, 0, [0.85, 0]);
          b.paint("#dba53a");
          b.surface = 8;
          for (const side of [-0.45, 0.45]) put(side, 0, 0.04, 0.25, -0.13, 0.03, [0.3, 1]);
          b.glow = 0.4;
          // The stitches, over the joint and along both edges: no more than their tops.
          const sew = (side, ahead, w, l) => {
            const [x, z, u, v] = along ? [at + ahead, side, l, w] : [side, at + ahead, w, l], y = high + 0.013;
            for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) b.corner([x + p * u, y, z + q * v], [0, 1, 0], [0.3, 1]);
          };
          for (const side of [-0.24, 0, 0.24]) sew(side, 0.25, 0.03, 0.1);
          for (const side of [-0.36, 0.36]) sew(side, 0, 0.022, 0.1);
          b.glow = 0;
        }
      });
      found.push({ mesh: upload(fromAbove(b)), col, row, big: run.length });
    }
    return found;
  };
  const chart = Uint8Array.from(world.ground, (ground) => (ground === VOID ? 1 : wet(ground) ? ground - WATER + 3 : 2) * 32 - 1);
  // Precomputed 4x4 sub-cell water field: R = shore / 1.5, G = brink / 0.5, B = flow.x * 0.5 + 0.5, A = flow.y * 0.5 + 0.5.
  const fw = width * FIELD_SUB, fh = height * FIELD_SUB, waterField = new Uint8Array(fw * fh * 4);
  const cellKind = (c, r) => {
    const g = world.floorAt(c, r);
    return g === VOID ? 0 : wet(g) ? g - WATER + 2 : 1;
  };
  for (let sy = 0; sy < fh; sy++) {
    for (let sx = 0; sx < fw; sx++) {
      const fx = (sx + 0.5) / FIELD_SUB - 0.5, fy = (sy + 0.5) / FIELD_SUB - 0.5;
      const cx = Math.floor(fx + 0.5), cy = Math.floor(fy + 0.5);
      const wx = fx - cx, wy = fy - cy;
      let shore = 1.5, brink = 0.5, flowX = 0, flowY = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const k = cellKind(cx + dx, cy + dy);
        const gx = Math.max(Math.abs(wx - dx) - 0.5, 0), gy = Math.max(Math.abs(wy - dy) - 0.5, 0);
        if (k === 1) shore = Math.min(shore, Math.hypot(gx, gy));
        else if (k > 2) {
          const gxp = Math.max(Math.abs(wx - dx) - 0.44, 0), gyp = Math.max(Math.abs(wy - dy) - 0.44, 0);
          let share = clamp(1 - Math.hypot(gxp, gyp) * 5, 0, 1);
          if (dx === 0 && dy === 0) share *= 2;
          flowX += SIDES[k - 3][0] * share;
          flowY += SIDES[k - 3][1] * share;
        }
      }
      for (let i = 0; i < 4; i++) {
        if (cellKind(cx + SIDES[i][0], cy + SIDES[i][1]) === 0) {
          brink = Math.min(brink, 0.5 - (wx * SIDES[i][0] + wy * SIDES[i][1]));
        }
      }
      const fl = Math.hypot(flowX, flowY);
      if (fl > 1) { flowX /= fl; flowY /= fl; }
      const at = (sy * fw + sx) * 4;
      waterField[at] = Math.round(clamp(shore / 1.5, 0, 1) * 255);
      waterField[at + 1] = Math.round(clamp(brink / 0.5, 0, 1) * 255);
      waterField[at + 2] = Math.round((clamp(flowX, -1, 1) * 0.5 + 0.5) * 255);
      waterField[at + 3] = Math.round((clamp(flowY, -1, 1) * 0.5 + 0.5) * 255);
    }
  }
  const vistas = buildVistas(world, sheetId);
  return { world, high, highAt, gates, squares, decks, span, chart, waterField, fw, fh, spans, vistas };
}

/** Follows the Cartographer over the endless map, rises until all of it is in sight, and comes down to a star. */
export class WorldCamera {
  static PLAY = 41 * DEGREE;
  focus = null;
  yaw = 0;
  pitch = WorldCamera.PLAY;
  zoom = 1;
  /** What to come right down to, as { to: [x, y, z], t }. */
  dive = null;
  still = false;
  /** How far the picture is moved up or down: a share of half its height. */
  shift = 0.06;
  eye = [0, 10, 10];
  view = identity();
  far = 20;

  drag(yaw, pitch) {
    this.yaw = clamp(this.yaw + yaw, -TURN, TURN);
    this.pitch = clamp(this.pitch + pitch, 34 * DEGREE, 72 * DEGREE);
  }

  /** `at` is where the Cartographer stands. */
  tick(ms, at) {
    if (!this.focus) this.focus = [...at];
    const away = Math.hypot(at[0] - this.focus[0], at[1] - this.focus[1]), ease = this.still ? 1 : 1 - Math.exp(-ms / (away > 3 ? 240 : 130));
    this.focus = this.focus.map((n, i) => n + (at[i] - n) * ease);
  }

  frame(aspect) {
    const { pitch, yaw } = this, far = Math.max(22, 8.6 / (LENS * aspect)) / this.zoom, flat = Math.cos(pitch) * far;
    const [x, z] = this.focus, to = [x, 0.2, z];
    this.far = far;
    this.middle = [x, z];
    this.eye = [x + Math.sin(yaw) * flat, to[1] + Math.sin(pitch) * far, z + Math.cos(yaw) * flat];
    this.haze = [far + 4, far + 27];
    // How far one can see over the ground, for what need not be drawn.
    this.reach = Math.min(this.haze[1], far * 1.4 + 6);
    let look = to, slide = this.shift;
    if (this.dive?.t > 0) {
      const { to: star, t: near_ } = this.dive, way = normalize(this.eye.map((n, i) => n - to[i])), close = star.map((n, i) => n + way[i] * 1.5);
      this.eye = this.eye.map((n, i) => mix(n, close[i], near_));
      look = to.map((n, i) => mix(n, star[i], Math.min(near_ * 1.6, 1)));
      slide *= 1 - near_;
    }
    const stands = Math.hypot(...this.eye.map((n, i) => n - look[i]));
    this.lensing = perspective(FIELD, aspect, Math.max(stands * 0.22, 0.3), stands + 75);
    this.view = multiply(translate(0, -slide, 0), this.lensing, lookAt(this.eye, look, [0, 1, 0]));
  }

  /** The line of sight through a point of the screen, in pixels: { from, way }. */
  screenToWorldRay(x, y, width, height) {
    const back = invert(this.view), at = [(2 * x) / width - 1, 1 - (2 * y) / height], near = apply(back, [...at, -1]), far = apply(back, [...at, 1]);
    return { from: near, way: normalize(far.map((n, i) => n - near[i])) };
  }
}

/** Poses a world from Blood's numbers, as lists of things to draw. Everything is given its place on the map once, and `spots` tells where that is in view. */
class TorusStage {
  items = [];
  beams = [];
  patches = [];
  puffs = [];
  glints = [];
  panes = [];
  rocks = new Float32Array(ROCKS * 4);
  hover = null;
  target = null;
  ghost = null;
  still = false;
  mark = "";
  #open = [];
  #afloat = [];
  /** What flies up, how the camera takes a blow, and whether both keep quiet, as while a move is taken back. */
  motes = null;
  feel = null;
  hush = false;
  /** Told of everything that lands, opens or strikes: (what, how hard). */
  onImpact = null;
  /** What everything was doing a frame ago, how far she leans into a turn, and how she still gives after a landing. */
  #was = null;
  #bank = 0;
  #landed = 1e9;
  #bloom = [];
  #belfryStand = 0;
  landmarkStates = [0, 0, 0, 0, 0, 0];
  activeSheet = 0;
  pinFlags = 0;
  freedHalls = 0;
  #figure = createFigure();
  #prevProps = [];
  #pushHold = 0;
  #needleAngle = null;
  #risen = 0;
  needleTarget = null;
  sealedVaults = null;
  /** What is in the way of each star, 0 for nothing. */
  locks = null;
  waterMood = [1, 1, 1];
  skyMood = [1, 1, 1];
  landMood = [1, 1, 1];

  constructor(globe, parts) {
    const area = globe.world.width * globe.world.height;
    Object.assign(this, { globe, parts });
    this.cells = new Uint8Array(area * 4);
    this.light = new Float32Array(area);
    this.seen = new Uint8Array(area);
    this.parted = new Float32Array(area).fill(-1);
  }

  /** The height of the floor at a place. */
  ground(col, row) {
    const c = Math.floor(col), r = Math.floor(row), { highAt } = this.globe;
    return mix(mix(highAt(c, r), highAt(c + 1, r), col - c), mix(highAt(c, r + 1), highAt(c + 1, r + 1), col - c), row - r);
  }

  /** The height somebody stands at who may be on a boulder, or on a bridge that is folded back. */
  footing(col, row) {
    const { world } = this.globe, near = (a, b, size) => { const d = wrap(a - b, size); return Math.min(d, size - d); };
    let high = this.ground(col, row), least = 0.75;
    for (const own of this.#afloat) {
      if (!own || own.top === null) continue;
      const far = Math.max(near(own.at[0], col, world.width), near(own.at[1], row, world.height));
      if (far < least) [least, high] = [far, mix(own.top, high, smooth(0.25, 0.75, far))];
    }
    world.bridges.forEach((bridge, i) => {
      if ((this.turned?.[i] ?? 0) > 0.02) return;
      const [x, z] = SIDES[bridge.dir];
      let far = 9;
      for (let k = 1; k <= bridge.long; k++) far = Math.min(far, Math.max(near(bridge.col - x * k, col, world.width), near(bridge.row - z * k, row, world.height)));
      high += 0.14 * smooth(0.75, 0.4, far);
    });
    return high;
  }

  /** `view` is what Blood tells: { state, finale, sheetInfo, things, shafts, cells, marks }. `slowly`: whether clouds take their time to part. */
  pose({ state, finale = [], sheetInfo = [], things, shafts, cells, marks }, ms, time, slowly = true) {
    this.activeSheet = Math.round(sheetInfo[0] ?? 0);
    this.pinFlags = Math.round(sheetInfo[6] ?? 0);
    this.freedHalls = Math.round(sheetInfo[7] ?? 0);
    const { globe, parts } = this, { world } = globe, { width, height } = world, ease = (speed) => (this.still ? 1 : 1 - Math.exp(-ms / speed)), clearing = this.#cleared(cells);
    const items = (this.items = []);
    this.beams = [];
    this.patches = [];
    this.puffs = [];
    this.glints = [];
    this.panes = [];
    this.rocks.fill(0);
    const add = (mesh, model, { tint = WHITE, glow = 0, alpha = 1, walls = 0, shadow = true, tinted = 1, big = 1, first = 0, count = mesh?.count ?? 0 } = {}) => items.push({ mesh, model, tint, glow, alpha, walls, shadow, tinted, big, first, count });

    this.fresh = false;
    this.cellsFresh = false;
    for (let i = 0; i < cells.length; i++) {
      const lit = cells[i] & 1;
      this.light[i] += (lit - this.light[i]) * ease(90);
      if (Math.abs(lit - this.light[i]) < 0.004) this.light[i] = lit;
      const litByte = Math.round(this.light[i] * 255);
      if (this.cells[i * 4 + 3] !== litByte) { this.cells[i * 4 + 3] = litByte; this.cellsFresh = true; }
      const clear = clearing[i], was = this.parted[i];
      const now = was < 0 || !slowly || this.still ? clear : was + clamp(clear - was, -1, ms / 1500);
      if (now !== was) { this.parted[i] = now; this.seen[i] = Math.round(smooth(0, 1, now) * 255); this.fresh = true; }
    }

    globe.gates.forEach((gate, i) => {
      const wanted = cells[world.at(gate.col, gate.row)] & 2 ? 1 : 0, was = this.#open[i] ?? wanted, open = Math.abs(wanted - was) < 0.003 ? wanted : was + (wanted - was) * ease(130);
      this.#open[i] = open;
      if (gate.kind === CRIMSON_GATE) return add(parts.crimson_bars, multiply(gate.model, translate(0, -0.6 * open, 0)), { glow: 0.5 });
      for (const way of [0, 1]) add(parts.door_leaf, multiply(gate.model, turn(way * Math.PI), translate(-0.44, 0, 0), turn((way ? -1 : 1) * open * 1.62), scale(1, 1.65, 1.2)));
    });

    // The causeways, once enough stars are awake: they come up out of the sea and the sky.
    const up = cells.some((cell) => cell & 8);
    if (up) {
      // Another hall may have opened since the first ones rose: what already stands stays put, and only what is new comes up.
      const old = (globe.causeways ??= []), stood = (globe.spanned ??= new Set());
      if (cells.some((cell, i) => cell & 8 && !stood.has(i))) {
        const fresh = cells.map((cell, i) => (stood.has(i) ? 0 : cell & 8));
        for (const piece of old) piece.stands = true;
        old.push(...globe.span(fresh, (col, row) => this.ground(col, row)));
        fresh.forEach((is, i) => { if (is) stood.add(i); });
        this.#risen = slowly && !this.still ? 0 : 1;
      }
    }
    // Once both sheets are mended, one glow of silver and gold is on the Spire, on the Spine and in the sky behind them.
    const mended = (this.freedHalls & 128) !== 0, unity = mended && this.activeSheet === 1, unityBeat = this.still ? 0.5 : 0.5 + 0.5 * Math.sin(time * 1.1);
    if (up) {
      this.#risen = Math.min(this.#risen + ms / 1400, 1);
      const sink = -1.6 * (1 - this.#risen) ** 3;
      for (const { mesh, col, row, big, stands } of globe.causeways) add(mesh, translate(col, stands ? 0 : sink, row), { big, shadow: false, tint: unity ? [1.20, 1.10, 0.90] : WHITE, glow: unity ? 0.22 + 0.08 * unityBeat : 0 });
    }

    // The bridges. Each lies face down on the ground behind its hinge until it is turned.
    const count = state[22];
    this.turned = world.bridges.map((_, i) => things[count * 6 + i]);
    world.bridges.forEach((bridge, i) => {
      const over = this.turned[i], [x, z] = SIDES[bridge.dir];
      add(globe.decks[i], multiply(translate(bridge.col - x * 0.5, 0.012, bridge.row - z * 0.5), turn(bridge.dir * Math.PI / 2), nod(Math.PI * (1 - over))), { big: bridge.long });
    });

    let rocks = 0;
    for (let i = 0; i < count; i++) {
      const [kind, col, row, lift, fixed, look] = things.subarray(i * 6, i * 6 + 6), water = wet(world.floorAt(Math.round(col), Math.round(row)));
      let y = this.ground(col, row) + lift;
      if (kind === BOULDER) {
        const own = (this.#afloat[i] ??= { at: [col, row], sunk: water ? 1 : 0, rolled: 0, high: 0, top: null, lift: 0, moved: false }), step = Math.hypot(col - own.at[0], row - own.at[1]), moving = step > 0.0005 && step < 1.5;
        own.at = [col, row];
        if (fixed) {
          own.high = ROCK;
          own.top = ROCK_TOP;
          if (rocks < ROCKS) this.rocks.set([col, row, 0.33, 1], rocks++ * 4);
        } else {
          const plunge = water && !moving && own.moved && ms > 0;
          if (this.motes && !this.hush && (plunge || (water && moving && lift < 0.09 && own.lift >= 0.09))) {
            const [x, z] = this.#nearest(state, col, row);
            this.motes.emit(DROP, plunge ? 16 : 10, x, LEVEL + 0.04, z, 0, plunge ? 2.1 : 1.6, 0, 0.8, TINTS.sea, LEVEL, 0.2);
            this.motes.emit(RIPPLE, 1, x, LEVEL + 0.03, z, 0, 0, 0, 0, TINTS.sea, -9, 0, plunge ? 1.7 : 1.2);
            if (plunge) { this.feel?.blow("medium"); this.onImpact?.("splash", 1); }
          }
          const wanted = water && !moving && lift < 0.004 ? 1 : 0;
          own.sunk += (wanted - own.sunk) * (moving && !water ? 1 : ease(110));
          if (Math.abs(wanted - own.sunk) < 0.004) own.sunk = wanted;
          if (moving) own.rolled += step * 0.11;
          Object.assign(own, { moved: moving, lift, high: lift + mix(water && moving ? LEVEL * 0.6 : y - lift, SUNK, own.sunk), top: water && own.sunk > 0.5 ? BOULDER_TOP : null });
          if (own.sunk > 0.01 && rocks < ROCKS) this.rocks.set([wrap(col, width), wrap(row, height), 0.34, own.sunk], rocks++ * 4);
        }
        y = own.high;
        add(fixed ? parts.rock : parts.boulder, multiply(translate(col, y, row), turn((chance(i, 7) + own.rolled) * Math.PI * 2)));
        continue;
      }
      const model = translate(col, y, row);
      if (kind === PUSH_BLOCK) add(parts.push_block, model);
      else if (kind === EMITTER) {
        const aim = multiply(model, turn(((look >> 2) - 1) * Math.PI / 2));
        if (fixed) add(parts.pillar, multiply(model, scale(1.0, 0.16, 1.0)));
        add(parts.emitter, aim);
        add(parts.lens, aim, { tint: CRIMSON, glow: 0.7 });
      } else if (kind === MIRROR_VERT || kind === MIRROR_HORIZ) {
        const own = multiply(model, turn(kind === MIRROR_HORIZ ? -Math.PI / 2 : 0));
        if (fixed) add(parts.pillar, multiply(model, scale(1.12, 0.05, 1.12)));
        add(parts.mirror_frame, own);
        const asked = state[12] > 0 && state[15] === i;
        for (const way of [0, 1]) this.panes.push({ model: multiply(own, turn(way * Math.PI)), tone: SILVER, flash: asked || state[16] > 0 ? state[16] : 0, awake: asked ? 1 : 0 });
      }
    }

    this.#cartographer(state, ms, time, ease, add, things);
    this.#watch(state, things, cells, marks, ms, slowly);
    this.motes?.tick(ms);

    // The needle of the Spire points smoothly along the shortest wrapped toroidal vector to Room I until it wakes,
    // and thereafter toward the nearest reachable sleeping star (respecting locked gates and sealed Sanctuaries).
    for (let cell = 0; cell < world.ground.length; cell++) {
      if (world.ground[cell] !== SPIRE) continue;
      const x = cell % width, z = Math.floor(cell / width);
      const roomOneIdx = world.stars.findIndex((s) => s.room === 0);
      let target = null;
      const toDelta = (star) => {
        const dx = wrap(star.col - x + width / 2, width) - width / 2;
        const dz = wrap(star.row - z + height / 2, height) - height / 2;
        return { room: star.room, col: star.col, row: star.row, dx, dz, d2: dx * dx + dz * dz };
      };
      if (roomOneIdx >= 0 && !(marks[roomOneIdx] & 1)) {
        target = toDelta(world.stars[roomOneIdx]);
      } else {
        for (let si = 0; si < world.stars.length; si++) {
          if (marks[si] & 1) continue;
          const star = world.stars[si];
          if (this.locks?.[si]) continue;
          const cand = toDelta(star);
          if (!target || cand.d2 < target.d2) target = cand;
        }
      }
      const targetAngle = target ? Math.atan2(-target.dx, -target.dz) : 0;
      if (this.#needleAngle === null || this.still) {
        this.#needleAngle = targetAngle;
      } else {
        const delta = ((targetAngle - this.#needleAngle + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
        this.#needleAngle += delta * ease(260);
      }
      const flutter = this.still ? 0 : 0.024 * Math.sin(time * 2.1);
      this.needleTarget = target ? { ...target, angle: targetAngle } : null;
      add(parts.needle, multiply(translate(x, globe.high[cell], z), turn(this.#needleAngle + flutter)), { shadow: false, big: 2 });
      // On the Reverse it burns brighter once Hall 7 is freed, as the Spine is open then. It is the same one glint.
      const spineAwake = this.activeSheet === 1 && (this.freedHalls & 64) !== 0, spineBeat = this.still ? 0.5 : 0.5 + 0.5 * Math.sin(time * 1.3);
      this.glints.push({ at: [x, 3.02, z], size: unity ? 2.8 + 0.3 * unityBeat : spineAwake ? 2.1 + 0.25 * spineBeat : 0.75, look: unity ? [1.50, 1.30, 0.94, 1] : spineAwake ? [1.50, 1.06, 0.46, 1] : [...GOLDEN, 0.55], seed: 3 });
    }
    world.vaults.forEach(({ col, row, cell, stars }, i) => {
      if (!stars.length) return;
      // One light for all its rooms: rose while any sleeps, and gold after that. Sealed outer Sanctuaries stay dim until a star of their land wakes.
      const sealedVault = Boolean(this.sealedVaults?.has(cell));
      const awake = stars.filter((star) => marks[star] & 1).length / stars.length, tone = sealedVault ? [0.78, 0.72, 0.78] : ROSE.map((n, k) => mix(n, GOLDEN[k], awake === 1 ? 1 : awake * 0.6)), clear = this.parted[cell], y = globe.high[cell], beat = this.still ? 0.5 : 0.5 + 0.5 * Math.sin(time * 1.4 + i);
      const beamDim = sealedVault ? 0.22 : 1, glintDim = sealedVault ? 0.28 : 1;
      if (clear > 0.005) this.beams.push({ from: [col, y + 2.27, row], to: [col, y + 4.4, row], wide: 0.34, kind: awake === 1 ? 4 : 7, bright: 0.62 * clear * beamDim, start: 0 });
      const glowAlpha = mix(0.62 + 0.3 * beat, 0.95, awake) * mix(0.6, 1, clear) * glintDim;
      if (glowAlpha > 0.005) this.glints.push({ at: [col, y + 2.3, row], size: sealedVault ? 1.2 : 1.7, look: [...tone, glowAlpha], seed: i + 40 });
      if (!sealedVault && this.uncharted?.has(cell) && clear > 0.005) this.glints.push({ at: [col, y + 0.95, row], size: 0.95 + 0.25 * beat, look: [0.72, 0.42, 1.3, (0.5 + 0.4 * beat) * clear], seed: i + 50 });
    });
    world.obelisks.forEach(({ col, row }, i) => {
      const claimed = marks[world.stars.length + world.conches.length + i] & 1, clear = this.parted[world.at(col, row)], y = globe.highAt(col, row);
      if (clear > 0.005) this.beams.push({ from: [col, y + 0.06, row], to: [col, y + (claimed ? 3.4 : 2.4), row], wide: 0.34, kind: 8, bright: (claimed ? 0.9 : 0.6) * clear, start: 0 });
      if (clear > 0.5) this.glints.push({ at: [col, y + 1.42, row - 0.2], size: claimed ? 1.2 : 0.85, look: [0.72, 0.42, 1.3, 0.8 * clear], seed: i + 60 });
    });
    // Deduplicate shared non-Sanctuary star cells (e.g. Room XII and Room XXXIX both bound at Antipode (0, 0)).
    const drawnStarCells = new Set();
    world.stars.forEach((star, i) => {
      if (world.floorAt(star.col, star.row) === SANCTUARY) return;
      const cell = world.at(star.col, star.row);
      if (drawnStarCells.has(cell)) return;
      drawnStarCells.add(cell);
      let awake = (marks[i] & 1) !== 0, sealed = (marks[i] & 4) !== 0, anySealed = star.sealed;
      for (let j = i + 1; j < world.stars.length; j++) {
        if (world.at(world.stars[j].col, world.stars[j].row) !== cell) continue;
        awake = awake || (marks[j] & 1) !== 0;
        sealed = sealed && (marks[j] & 4) !== 0;
        anySealed = anySealed || world.stars[j].sealed;
      }
      const y = globe.highAt(star.col, star.row), was = this.#bloom[i] ?? (awake ? 1 : 0), own = Math.abs(awake - was) < 0.003 ? +awake : was + (awake - was) * ease(420);
      this.#bloom[i] = own;
      const clear = this.parted[cell], tone = ROSE.map((n, k) => mix(n, GOLDEN[k], own)), beat = this.still ? 0.5 : 0.5 + 0.5 * Math.sin(time * 1.6 + i);
      // It makes room for whoever comes to stand under it.
      const near = smooth(1.3, 0.35, Math.hypot(...[[star.col, state[0], width], [star.row, state[1], height]].map(([a, b, size]) => { const d = wrap(a - b, size); return Math.min(d, size - d); })));
      const hang = BLOOM_HIGH + y + 0.62 * near + (this.still ? 0 : 0.045 * Math.sin(time * 1.15 + i * 1.9)), dim = sealed ? 0.35 : 1;
      if (!anySealed || state[17]) {
        add(parts.bloom, multiply(translate(star.col, hang, star.row), turn(this.still ? 0 : time * (0.35 + 0.25 * own) + i)), { tint: tone, glow: mix(0.35 + 0.35 * beat, 0.95, own) * dim, shadow: false, tinted: 0.2 });
        if (clear > 0.005) this.beams.push({ from: [star.col, y + 0.05, star.row], to: [star.col, y + mix(2.1, 3.4, own), star.row], wide: mix(0.26, 0.34, own), kind: own > 0.5 ? 4 : 7, bright: (0.45 + 0.3 * own) * dim * clear, start: 0 });
        // A star that sleeps under the clouds is a glow in them.
        const starAlpha = mix(0.42 + 0.5 * beat, 0.9, own) * dim * mix(0.6, 1, clear);
        if (starAlpha > 0.005) this.glints.push({ at: [star.col, hang + 0.05, star.row], size: mix(1.15, 1.35, own) * (0.8 + 0.2 * clear), look: [...tone, starAlpha], seed: i, star: i });
      }
      if (!anySealed || !state[17]) return;
      const m = translate(star.col, y, star.row);
      add(parts.arch, m, { big: 2.6 });
      add(parts.keystone, m, { glow: 0.5 + 0.35 * beat + 0.5 * own, big: 2.6, shadow: false });
      if (clear > 0.005) {
        this.glints.push({ at: [star.col, y + 2.42, star.row], size: 1.5 + 0.2 * beat, look: [...GOLDEN, (state[19] ? 1.0 : 0.45) * clear], seed: 7 });
        // All four lands are lit, and still it is shut: what it waits for shines in it, the red of the gate in the east.
        if ((state[18] & 31) === 15 && !state[19]) this.glints.push({ at: [star.col, y + 2.42, star.row], size: 1.9 + 0.5 * beat, look: [1.4, 0.12, 0.14, (0.55 + 0.4 * beat) * clear], seed: 9 });
        LEGS.forEach(([x, z], land) => { if ((state[18] >> land) & 1) this.glints.push({ at: [star.col + x, y + 1.05, star.row + z], size: 0.8, look: [...FACETS[land], 0.8 * clear], seed: land * 2 }); });
        // Six inlaid keystone sockets across the crown of the Antipode Arch (amethyst-gold when claimed, recessed stone while empty).
        const claimedCount = Math.round(finale[0] ?? 0), zeroAwake = (finale[3] ?? 0) > 0.5;
        for (let k = 0; k < 6; k++) {
          const ang = (k / 5 - 0.5) * 1.18, sx = star.col + Math.sin(ang) * 0.92, sy = y + 2.02 + Math.cos(ang) * 0.42;
          const lit = k < claimedCount || zeroAwake;
          const pipColour = lit ? (k % 2 ? [1.28, 0.92, 0.36] : [0.96, 0.62, 1.38]) : [0.22, 0.20, 0.28];
          this.glints.push({ at: [sx, sy, star.row + 0.16], size: lit ? 0.34 + 0.05 * beat : 0.21, look: [...pipColour, (lit ? 0.95 : 0.38) * clear], seed: 80 + k });
        }
        if (zeroAwake) this.glints.push({ at: [star.col, y + 2.48, star.row], size: 2.3 + 0.25 * beat, look: [1.35, 1.02, 0.48, 0.92 * clear], seed: 99 });
      }
    });
    // Feather-light overworld macro-sightlines inside existing beams_fx pass (Obverse only, zero new shaders or passes).
    const dawnActive = this.activeSheet === 0 && (finale[3] ?? 0) > 0.5;
    if (this.activeSheet === 0) {
      const anti = world.stars.find((s) => s.sealed) ?? { col: 0, row: 0 };
      const shortestDelta = (from, to, size) => { const d = wrap(to - from, size); return d * 2 <= size ? d : d - size; };
      REALM_ANCHORS.forEach(({ col, row }, idx) => {
        if (!dawnActive && (finale[4 + idx] ?? 0) < 0.5) return;
        const dx = shortestDelta(col, anti.col, width), dz = shortestDelta(row, anti.row, height);
        const yFrom = globe.highAt(col, row) + 2.45, yTo = globe.highAt(anti.col, anti.row) + 2.45;
        this.beams.push({ from: [col, yFrom, row], to: [col + dx, yTo, row + dz], wide: dawnActive ? 0.18 : 0.13, kind: 0, bright: dawnActive ? 0.78 : 0.50, start: idx * 0.4 });
      });
    }
    world.conches.forEach((conch, i) => {
      const heard = marks[world.stars.length + i] & 1, clear = this.parted[world.at(conch.col, conch.row)], y = globe.highAt(conch.col, conch.row);
      if (clear > 0.5) this.glints.push({ at: [conch.col, y + 0.52, conch.row - 0.24], size: heard ? 0.42 : 0.7, look: [0.78, 0.95, 1.1, (heard ? 0.28 : 0.62) * clear], seed: i + 20 });
    });

    // Brass Eyelets piercing through the paper: Light Eyelet (bit 0) and Boulder Pin Eyelet (bit 1).
    const eyeletLit = (this.pinFlags & 1) !== 0;
    const boulderPinSet = (this.pinFlags & 2) !== 0;
    const eyeletBeat = this.still ? 0.5 : 0.5 + 0.5 * Math.sin(time * 3.1);
    for (let cell = 0; cell < world.ground.length; cell++) {
      if (world.ground[cell] !== EYELET) continue;
      const ex = cell % width, ez = Math.floor(cell / width), ey = globe.high[cell];
      const isBoulderEyelet = this.activeSheet === 0 && ex === 10 && ez === 15;
      if (isBoulderEyelet) {
        if (boulderPinSet) {
          this.glints.push({ at: [ex, ey + 0.28, ez], size: 0.72 + 0.12 * eyeletBeat, look: [0.58, 1.32, 0.78, 0.92], seed: 142 });
        } else {
          this.glints.push({ at: [ex, ey + 0.16, ez], size: 0.36, look: [0.76, 0.88, 0.42, 0.48], seed: 143 });
        }
      } else if (eyeletLit) {
        this.beams.push({ from: [ex, ey + 0.02, ez], to: [ex, ey + 2.2, ez], wide: 0.24, kind: 3, bright: 0.85, start: 0 });
        this.glints.push({ at: [ex, ey + 0.25, ez], size: 0.85 + 0.14 * eyeletBeat, look: [1.35, 0.18, 0.22, 0.95], seed: 140 });
      } else {
        this.glints.push({ at: [ex, ey + 0.16, ez], size: 0.36, look: [0.95, 0.72, 0.28, 0.45], seed: 141 });
      }
    }
    // Reverse Boulder Counterweight Pin at (22, 15) — reuses existing pedestal mesh when pin_flags & 2 is set.
    if (this.activeSheet === 1) {
      if (boulderPinSet) {
        add(parts.pedestal, multiply(translate(22, LEVEL - 0.14, 15), scale(0.95, 0.42, 0.95)), { tint: [0.95, 0.88, 0.68], glow: 0.25 });
        this.glints.push({ at: [22, LEVEL + 0.36, 15], size: 0.68 + 0.10 * eyeletBeat, look: [0.58, 1.32, 0.78, 0.90], seed: 144 });
      } else {
        this.glints.push({ at: [22, LEVEL + 0.10, 15], size: 0.30, look: [0.46, 0.68, 0.56, 0.42], seed: 145 });
      }
    }

    // ---- Six Mending Overworld Landmarks (Obverse only; State 0 -> State 1 -> State 2 from freed_halls) ----
    if (this.activeSheet === 0) {
    const landAwake = [0, 1, 2, 3].map((land) =>
      world.stars.some((s, idx) => s.land === land && (marks[idx] & 1)) ? 1 : 0);
    const realmsLit = landAwake[0] + landAwake[1] + landAwake[2] + landAwake[3];
    const freed = this.freedHalls;
    this.landmarkStates = [
      (freed & 16) ? 2 : landAwake[0], // 0: Mason's Post
      (freed & 8) ? 2 : landAwake[0],  // 1: Citadel Belfry
      (freed & 4) ? 2 : landAwake[2],  // 2: Archipelago Sea Frames (Hall 3 The Thrown Glass!)
      (freed & 1) ? 2 : landAwake[3],  // 3: Shoals Lighthouse + shore_skiff (Hall 1 The Loosed River!)
      (freed & 2) ? 2 : landAwake[1],  // 4: Canyon Sewn Bridge (Hall 2 The Green Lock!)
      (freed & 32) ? 2 : (realmsLit > 0 ? 1 : 0), // 5: Antipode Confluence Cairn
    ];
    const [lmMason, lmBelfry, lmFrames, lmLight, lmBridge, lmCairn] = MENDING_LANDMARKS;
    // Ease the Belfry gently upright when Citadel's first star wakes (or Hall 4 is freed).
    const belfryFreed = this.landmarkStates[1] === 2;
    const targetStand = (landAwake[0] || belfryFreed) ? 1 : 0;
    if (this.still) this.#belfryStand = targetStand;
    else this.#belfryStand += (targetStand - this.#belfryStand) * ease(420);
    if (Math.abs(targetStand - this.#belfryStand) < 0.004) this.#belfryStand = targetStand;
    const belfryLean = 0.165 * (1 - this.#belfryStand);
    const lmBeat = this.still ? 0.5 : 0.5 + 0.5 * Math.sin(time * 1.9);

    // 1. Paper Citadel — Mason's Post: foundry_anvil + lone limestone doorway + worn bootprints. It takes `freed_halls & 16` as the one landmark that is all
    // foundation stone: State 2 (Hall 5 The Sunken Seam) stands level a little higher, in tidal gold over indigo (0 extra draw calls). Hall 6 (& 32) keeps the Cairn.
    if (parts.mason_doorway && parts.foundry_anvil) {
      const mY = globe.highAt(Math.round(lmMason.col), Math.round(lmMason.row));
      const aY = globe.highAt(Math.round(lmMason.anvilCol), Math.round(lmMason.anvilRow));
      const postFreed = this.landmarkStates[0] === 2, postLift = postFreed ? 0.05 : 0;
      const doorM = multiply(translate(lmMason.col, mY + postLift, lmMason.row), scale(postFreed ? 1.05 : 1));
      add(parts.mason_doorway, doorM, { big: 1.0, tint: postFreed ? [1.10, 1.02, 1.12] : WHITE, glow: postFreed ? 0.18 : 0 });
      add(parts.doorway_lamp, doorM, { glow: postFreed ? 1.45 : landAwake[0] ? 1.15 : 0.0, big: 0.8, shadow: false });
      add(parts.foundry_anvil, multiply(translate(lmMason.anvilCol, aY + postLift * 0.6, lmMason.anvilRow), scale(0.92)), { big: 0.9, tint: postFreed ? [0.92, 0.94, 1.26] : WHITE, glow: postFreed ? 0.14 : 0 });
      if ((landAwake[0] || postFreed) && this.parted[world.at(Math.round(lmMason.col), Math.round(lmMason.row))] > 0.2) {
        this.glints.push({ at: [lmMason.col + 0.34, mY + (postFreed ? 0.60 : 0.52), lmMason.row + 0.05], size: (postFreed ? 0.86 : 0.52) + (postFreed ? 0.08 : 0.05) * lmBeat, look: postFreed ? [1.44, 1.02, 0.46, 0.94] : [1.35, 0.82, 0.28, 0.88], seed: 111 });
      }
    }

    // 2. Paper Citadel — Belfry: leans on a golden stitch thread until Citadel wakes; State 2 (freed_halls & 8): upright with subtle lift & twin-crease amber-indigo gold (0 extra draw calls).
    if (parts.belfry_tower) {
      const bY = globe.highAt(Math.round(lmBelfry.col), Math.round(lmBelfry.row));
      const bM = multiply(translate(lmBelfry.col, bY + (belfryFreed ? 0.06 : 0), lmBelfry.row), nod(belfryLean), scale(belfryFreed ? 1.22 : 1.18));
      add(parts.belfry_tower, bM, { big: 1.4, tint: belfryFreed ? [1.08, 1.02, 1.14] : WHITE, glow: belfryFreed ? 0.22 : 0 });
      if (this.#belfryStand < 0.98) {
        this.beams.push({ from: [lmBelfry.col + 0.48, bY + 0.04, lmBelfry.row + 0.04], to: [lmBelfry.col + 0.14, bY + 0.72, lmBelfry.row], wide: 0.032, kind: 0, bright: 0.72 * (1 - this.#belfryStand * 0.7), start: 0 });
      }
      if ((landAwake[0] || belfryFreed) && this.parted[world.at(Math.round(lmBelfry.col), Math.round(lmBelfry.row))] > 0.2) {
        this.glints.push({ at: [lmBelfry.col, bY + (belfryFreed ? 0.56 : 0.45), lmBelfry.row], size: (belfryFreed ? 0.92 : 0.62) + (belfryFreed ? 0.09 : 0.06) * lmBeat, look: belfryFreed ? [1.46, 1.08, 0.68, 0.94] : [1.38, 0.98, 0.38, 0.82], seed: 112 });
      }
    }

    // 3. Mirror Archipelago — Sea Frames: single empty frame facing open turquoise sea -> second matching frame manifests across the strait.
    // State 2 (freed_halls & 4, Hall 3 The Thrown Glass): right both frames upright with subtle lift & violet-silver sheen (0 extra draw calls).
    if (parts.mirror_frame) {
      const framesFreed = this.landmarkStates[2] === 2;
      const fY = globe.highAt(lmFrames.col, lmFrames.row);
      const nearM = multiply(translate(lmFrames.col, fY + (framesFreed ? 0.045 : 0), lmFrames.row), turn(-Math.PI / 2), roll(framesFreed ? 0 : 0.05), scale(1.1));
      add(parts.mirror_frame, nearM, { big: 1.0 });
      if (landAwake[2] || framesFreed) {
        const farM = multiply(translate(lmFrames.farCol, LEVEL + 0.02 + (framesFreed ? 0.06 : 0), lmFrames.farRow), turn(Math.PI / 2), roll(framesFreed ? 0 : -0.06), scale(1.1));
        add(parts.mirror_frame, farM, { big: 1.0 });
        for (const m of [nearM, farM]) for (const way of [0, 1]) {
          this.panes.push({ model: multiply(m, turn(way * Math.PI)), tone: framesFreed ? [0.78, 0.72, 1.05] : SILVER, flash: (framesFreed ? 0.34 : 0.18) * lmBeat + (framesFreed ? 0.14 : 0), awake: 1 });
        }
        if (this.parted[world.at(lmFrames.col, lmFrames.row)] > 0.2) {
          this.glints.push({ at: [lmFrames.farCol, LEVEL + (framesFreed ? 0.72 : 0.66), lmFrames.farRow], size: (framesFreed ? 0.96 : 0.75) + 0.08 * lmBeat, look: framesFreed ? [0.84, 0.74, 1.28, 0.92] : [0.55, 0.96, 1.05, 0.72], seed: 113 });
        }
      }
    }

    // 4. Tiderunner Shoals — Lighthouse + shore_skiff (State 0/1: pulled up beside pier; State 2: Hall 1 freed, skiff departs & lamp shines free).
    if (parts.lighthouse && parts.shore_skiff) {
      const lY = globe.highAt(Math.round(lmLight.col), Math.round(lmLight.row));
      const lightFreed = this.landmarkStates[3] === 2;
      add(parts.lighthouse, multiply(translate(lmLight.col, lY, lmLight.row), scale(1.16)), { big: 1.3 });
      if (!lightFreed) {
        add(parts.shore_skiff, multiply(translate(lmLight.skiffCol, LEVEL + 0.01, up ? 20.12 : lmLight.skiffRow), turn(0.55), scale(1.05)), { big: 0.8 });
      }
      if ((landAwake[3] || lightFreed) && this.parted[world.at(Math.round(lmLight.col), Math.round(lmLight.row))] > 0.2) {
        const sway = this.still ? 0 : time * (lightFreed ? 0.68 : 0.95);
        this.glints.push({ at: [lmLight.col, lY + 0.86, lmLight.row], size: (lightFreed ? 1.05 : 0.78) + 0.14 * lmBeat, look: [1.42, lightFreed ? 1.12 : 1.02, lightFreed ? 0.54 : 0.42, lightFreed ? 1.0 : 0.92], seed: 114 });
        this.beams.push({ from: [lmLight.col, lY + 0.86, lmLight.row], to: [lmLight.col + Math.cos(sway) * (lightFreed ? 3.2 : 2.1), lY + 0.62, lmLight.row + Math.sin(sway) * (lightFreed ? 3.2 : 2.1)], wide: lightFreed ? 0.20 : 0.14, kind: 0, bright: lightFreed ? 0.68 : 0.44, start: 0 });
      }
    }

    // 5. Prism Canyons — Sewn Bridge: broken sandstone arch bound by taut golden thread (State 2: Hall 2 freed, emerald-gold sunlit lift).
    if (parts.sewn_bridge && parts.bridge_thread) {
      const bridgeFreed = this.landmarkStates[4] === 2;
      const sM = translate(lmBridge.col, bridgeFreed ? 0.04 : 0.0, lmBridge.row);
      add(parts.sewn_bridge, sM, { big: 1.2 });
      add(parts.bridge_thread, sM, { tint: bridgeFreed ? [0.68, 1.32, 0.84] : WHITE, glow: bridgeFreed ? 1.38 : (landAwake[1] ? 1.05 : 0.06), big: 0.9, shadow: false });
      if ((landAwake[1] || bridgeFreed) && this.parted[world.at(lmBridge.col, lmBridge.row)] > 0.2) {
        this.glints.push({ at: [lmBridge.col, bridgeFreed ? 0.50 : 0.44, lmBridge.row], size: (bridgeFreed ? 0.88 : 0.56) + (bridgeFreed ? 0.08 : 0.06) * lmBeat, look: bridgeFreed ? [0.62, 1.36, 0.82, 0.92] : [1.38, 0.92, 0.34, 0.76], seed: 115 });
      }
    }

    // 6. Antipode — Confluence Cairn: lights up one bound stone per awakened cardinal realm (0..4).
    // State 2 (freed_halls & 32, Hall 6 The Twin Lamps): stands a little higher in amber-gold, its stones lit in pairs, emerald over violet (0 extra draw calls).
    if (parts.confluence_cairn) {
      const cairnFreed = this.landmarkStates[5] === 2, cY = globe.highAt(lmCairn.col, lmCairn.row) + (cairnFreed ? 0.05 : 0);
      add(parts.confluence_cairn, multiply(translate(lmCairn.col, cY, lmCairn.row), scale(cairnFreed ? 1.14 : 1.08)), { big: 1.0, tint: cairnFreed ? [1.16, 1.04, 0.92] : WHITE, glow: cairnFreed ? 0.20 : 0 });
      if (this.parted[world.at(lmCairn.col, lmCairn.row)] > 0.2) {
        const stoneOffsets = [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]];
        stoneOffsets.forEach(([ox, oz], landIdx) => {
          const lit = landAwake[landIdx] === 1;
          if (cairnFreed) this.glints.push({ at: [lmCairn.col + ox, cY + 0.38, lmCairn.row + oz], size: 0.40 + 0.05 * lmBeat, look: [...(landIdx % 3 ? [0.74, 0.46, 1.34] : [0.40, 1.34, 0.70]), 0.95], seed: 120 + landIdx });
          else this.glints.push({ at: [lmCairn.col + ox, cY + 0.36, lmCairn.row + oz], size: lit ? 0.34 + 0.04 * lmBeat : 0.18, look: lit ? [...FACETS[landIdx], 0.95] : [0.20, 0.20, 0.24, 0.35], seed: 120 + landIdx });
        });
        if (realmsLit > 0 || cairnFreed) {
          this.glints.push({ at: [lmCairn.col, cY + (cairnFreed ? 0.84 : 0.76), lmCairn.row], size: cairnFreed ? 0.94 + 0.08 * lmBeat : 0.42 + 0.08 * realmsLit, look: cairnFreed ? [1.46, 1.04, 0.42, 0.96] : [...GOLDEN, 0.32 + 0.16 * realmsLit], seed: 125 });
        }
      }
    }
    } // end activeSheet === 0

    const hereBiome = world.biome[state[8]] ?? 0;
    const dayWater = dawnActive ? BIOME_WATER[hereBiome].map((n, k) => mix(n, DAWN_WATER[k], 0.62)) : BIOME_WATER[hereBiome];
    const daySky = dawnActive ? BIOME_SKY[hereBiome].map((n, k) => mix(n, DAWN_SKY[k], 0.68)) : BIOME_SKY[hereBiome];
    const targetWater = mended && this.activeSheet === 0 ? dayWater.map((n, k) => mix(n, MENDED_WATER[k], MENDED_LEAN)) : dayWater;
    const [leanTo, lean] = mended ? (this.activeSheet === 0 ? [MENDED_SKY, MENDED_LEAN] : [UNITY_SKY, UNITY_LEAN]) : this.activeSheet === 0 && (this.freedHalls & 64) ? [SPINE_SKY, SPINE_LEAN] : [daySky, 0];
    const targetSky = daySky.map((n, k) => mix(n, leanTo[k], lean));
    const moodEase = this.still ? 1 : 1 - Math.exp(-ms / 420);
    for (let k = 0; k < 3; k++) {
      this.waterMood[k] += (targetWater[k] - this.waterMood[k]) * moodEase;
      this.skyMood[k] += (targetSky[k] - this.skyMood[k]) * moodEase;
      this.landMood[k] += ((mended ? (this.activeSheet === 0 ? MENDED_LAND : UNITY_LAND)[k] : 1) - this.landMood[k]) * moodEase;
    }

    for (let i = 0; i < shafts.length; i += 5) {
      const [col, row, dir, cellsLong, ending] = shafts.subarray(i, i + 5), long = cellsLong + (ending === 1 ? 0.5 : 0), [x, z] = SIDES[dir], y = BEAM_HIGH + globe.highAt(col, row);
      this.beams.push({ from: [col, y, row], to: [col + x * long, y, row + z * long], wide: 0.2, kind: 3, bright: 1, start: 0 });
      this.patches.push({ at: [col + x * long, y + 0.01, row + z * long], size: 0.28, kind: 6, seed: i, look: [1.3, 0.25, 0.25, 0.85] });
    }
    for (const [cell, strength] of [[this.hover, 0.55], [this.target, 1]]) if (cell) this.patches.push({ at: [cell.col, this.level(cell.col, cell.row) + 0.035, cell.row], size: 0.5, kind: 1, look: [1.3, 1.05, 0.55, strength] });
    // Key shadow-map cache off static/moving object roots + hero root (ignoring sub-millimeter idle breathing/sway)
    // so the 1024x1024 Torus shadow map stays cached at ~0 ms while standing idle.
    const heroMark = `${state[0].toFixed(3)},${state[1].toFixed(3)},${state[2].toFixed(3)},${this.#figure.facing.toFixed(2)},${this.#figure.stride.toFixed(2)}`;
    const propMark = items.filter(({ shadow, mesh }) => shadow && mesh !== parts.cartographer).map(({ model }) => Array.from(model, (n) => n.toFixed(3)).join()).join(";");
    const lmMark = `${this.landmarkStates.join("")}:${Math.round(this.#belfryStand * 100)}`;
    this.mark = `${heroMark}|${propMark}|${lmMark}`;
  }

  /** Where a place of the map is nearest to the Cartographer, who walks on without end. */
  #nearest(state, col, row) {
    const { width, height } = this.globe.world;
    return [state[0] + wrap(col - state[0] + width / 2, width) - width / 2, state[1] + wrap(row - state[1] + height / 2, height) - height / 2];
  }

  /** Looks at what has changed since the last frame, and lets it be felt. */
  #watch(state, things, cells, marks, ms, slowly) {
    if (!ms) return;
    const { globe, motes } = this, { world } = globe, count = state[22], was = this.#was, gates = globe.gates.map(({ col, row }) => (cells[world.at(col, row)] & 2 ? 1 : 0)), stars = world.stars.map((_, i) => marks[i] & 1), turned = [...(this.turned ?? [])], now = { things: things.slice(0, count * 6), go: new Uint8Array(count), lift: state[2], gates, stars, turned };
    this.#was = now;
    if (!was || !motes || was.go.length !== count) return;
    const quiet = this.hush || !slowly, near = (x, z) => Math.hypot(x - state[0], z - state[1]) < 14;
    let ended = 0;
    for (let i = 0; i < count; i++) {
      const at = i * 6, kind = things[at], dx = things[at + 1] - was.things[at + 1], dz = things[at + 2] - was.things[at + 2], step = Math.hypot(dx, dz), moving = step > 0.0005 && step < 1.5, rested = Math.abs(things[at + 1] - Math.round(things[at + 1])) + Math.abs(things[at + 2] - Math.round(things[at + 2])) < 0.003;
      now.go[i] = moving ? 1 : rested ? 0 : was.go[i];
      if (quiet || kind === BOULDER) continue;
      const [x, z] = this.#nearest(state, things[at + 1], things[at + 2]), y = this.ground(things[at + 1], things[at + 2]);
      if (moving && !was.go[i]) motes.emit(DUST, 6, x - dx / step * 0.42, y + 0.03, z - dz / step * 0.42, -dx / step * 1.1, 0.55, -dz / step * 1.1, 0.45, world.biome[world.at(Math.round(x), Math.round(z))] === CANYON ? TINTS.sand : TINTS.chalk, y, 0.16);
      if (!moving && was.go[i] && rested) {
        ended++;
        const plate = world.floorAt(Math.round(x), Math.round(z)) === PLATE;
        if (plate) { motes.ring(DUST, 6, x, y + 0.03, z, 0.75, 0.25, TINTS.chalk, y, 0.4); this.feel?.blow("light"); this.onImpact?.("plate", 1); }
      }
    }
    if (quiet) {
      // Once all of it is back where it was, things are felt again.
      if (this.hush && !state[5] && !now.go.some(Boolean)) this.hush = false;
      return;
    }
    if (ended >= 2) this.feel?.blow("medium");
    if (was.lift > 0.02 && state[2] <= 0.02) {
      const y = this.footing(state[0], state[1]);
      motes.emit(DUST, 8, state[0], y + 0.03, state[1], 0, 0.6, 0, 1.0, TINTS.chalk, y, 0.2);
      this.#landed = 0;
      this.feel?.blow("medium");
      this.onImpact?.("land", 2);
    } else if (state[2] > 0.02) motes.emit(SHIMMER, 1, state[0], this.footing(state[0], state[1]) + state[2] + 0.2, state[1], 0, 0.1, 0, 0.2, TINTS.violet, -9, 0.12);
    gates.forEach((open, i) => {
      if (!open || was.gates[i]) return;
      const gate = globe.gates[i], [x, z] = this.#nearest(state, gate.col, gate.row);
      if (!near(x, z)) return;
      const y = this.ground(gate.col, gate.row);
      motes.emit(GILT, 10, x, y + 0.12, z, 0, 0.85, 0, 0.4, gate.kind === CRIMSON_GATE ? TINTS.crimson : TINTS.gold, y, 0.36);
      this.feel?.blow("medium", 0, 0, 0.8);
      this.onImpact?.(gate.kind === CRIMSON_GATE ? "crimson" : "gilded", 1);
    });
    turned.forEach((over, i) => {
      if ((over !== 0 && over !== 1) || was.turned[i] === over || was.turned[i] === 0 || was.turned[i] === 1) return;
      const bridge = world.bridges[i], [sx, sz] = SIDES[bridge.dir], way = over === 1 ? 1 : -1, [x, z] = this.#nearest(state, bridge.col - sx * 0.5, bridge.row - sz * 0.5);
      motes.emit(SEAMING, 14, x, 0.06, z, 0, 0.9, 0, 0.5, TINTS.amber, 0.01, 0.3);
      for (let k = 1; k <= bridge.long; k++) motes.emit(DUST, 2, x + sx * way * k, 0.05, z + sz * way * k, 0, 0.35, 0, 0.6, TINTS.chalk, 0, 0.3);
      this.feel?.blow("light");
      this.onImpact?.("flapA", 1);
    });
    stars.forEach((awake, i) => {
      if (!awake || was.stars[i]) return;
      const { col, row } = world.stars[i], [x, z] = this.#nearest(state, col, row);
      if (!near(x, z)) return;
      const y = this.ground(col, row);
      motes.emit(GILT, 18, x, y + 0.4, z, 0, 1.2, 0, 0.4, TINTS.gold, y, 0.2, 1.2);
      motes.ring(GILT, 20, x, y + 0.2, z, 1.7, 0.4, TINTS.gold, y, 0.2);
      this.feel?.kick(1.6, 350);
    });
  }

  /** The whole Atlas is mended: gold leaf goes up round her, in three rings and a plume. It takes the one draw that motes always take, and none once they are down. */
  mend([col, row]) {
    if (!this.motes) return;
    const y = this.ground(col, row);
    this.motes.clear();
    this.motes.ring(GILT, 26, col, y + 0.2, row, 1.5, 1.1, TINTS.gold, y, 0.3, 1.3);
    this.motes.ring(GILT, 26, col, y + 0.3, row, 2.6, 0.8, TINTS.silver, y, 0.5, 1.2);
    this.motes.emit(GILT, 40, col, y + 0.5, row, 0, 2.2, 0, 0.9, TINTS.gold, y, 0.4, 1.4);
    this.feel?.kick(1.2, 600);
  }

  /** The leaf has turned over, and she stands on its other side. */
  arrive([col, row]) {
    if (!this.motes) return;
    const y = this.ground(col, row);
    this.motes.clear();
    this.motes.ring(SEAMING, 18, col, y + 0.05, row, 1.5, 0.9, TINTS.amber, y, 0.2);
    this.motes.ring(SEAMING, 18, col, y + 0.05, row, 2.3, 0.6, TINTS.indigo, y, 0.3);
    this.motes.emit(DUST, 6, col, y + 0.03, row, 0, 0.4, 0, 0.9, TINTS.chalk, y, 0.25);
    this.#landed = 0;
  }

  #apart = new Uint8Array(0);
  #parting = new Uint8Array(0);
  /** Which cells are free of cloud: those that the rules say, and what little would be left between two of them, as no bank is so thin. */
  #cleared(cells) {
    const { world } = this.globe, { width, height } = world, own = this.#parting.length ? this.#parting : (this.#parting = new Uint8Array(cells.length).fill(2));
    let same = true;
    for (let i = 0; i < cells.length; i++) { const now = (cells[i] >> 2) & 1; if (own[i] !== now) { own[i] = now; same = false; } }
    if (same) return this.#apart;
    const out = own.slice(), reach = (col, row, dx, dy) => { for (let k = 1; k <= 3; k++) if (own[world.at(col + dx * k, row + dy * k)]) return k; return 9; };
    for (let row = 0; row < height; row++) for (let col = 0; col < width; col++) {
      if (own[row * width + col]) continue;
      if (reach(col, row, 1, 0) + reach(col, row, -1, 0) <= 4 || reach(col, row, 0, 1) + reach(col, row, 0, -1) <= 4) out[row * width + col] = 1;
    }
    return (this.#apart = out);
  }

  /** Whether any cloud is left over a square, or right beside it. */
  isVeiled(col, row, wide, long) {
    const { world } = this.globe;
    for (let r = row - 1; r <= row + long; r++) for (let c = col - 1; c <= col + wide; c++) if (this.seen[world.at(c, r)] < 250) return true;
    return false;
  }

  /** Whether a square and its 1-cell border are completely buried under opaque cloud. */
  isFullyVeiled(col, row, wide, long) {
    const { world } = this.globe;
    for (let r = row - 1; r <= row + long; r++) for (let c = col - 1; c <= col + wide; c++) if (this.seen[world.at(c, r)] > 0) return false;
    return true;
  }

  /** The height of whatever lies at a cell. */
  level(col, row) {
    const kind = this.globe.world.floorAt(col, row), stood = this.footing(col, row);
    return wet(kind) && stood === this.ground(col, row) ? LEVEL : stood + (kind === WALL ? 0.62 : 0);
  }

  #cartographer(state, ms, time, ease, add, things) {
    const { parts, globe } = this, { world } = globe, own = this.#figure, [col, row, lift, leanX, leanZ] = state;
    const count = state[22];
    let isPushing = false;
    const curProps = [];
    for (let i = 0; i < count; i++) {
      const [pcol, prow] = things.subarray(i * 6 + 1, i * 6 + 3);
      curProps.push([pcol, prow]);
      const prev = this.#prevProps[i];
      if (prev) {
        const pdx = pcol - prev[0], pdz = prow - prev[1], pdist = Math.hypot(pdx, pdz);
        if (pdist > 0.002 && pdist < 0.85) {
          const vx = pcol - col, vz = prow - row;
          if (Math.hypot(vx, vz) < 1.55 && vx * pdx + vz * pdz > 0) isPushing = true;
        }
      }
    }
    this.#prevProps = curProps;
    if (isPushing) this.#pushHold = 0.24;
    else if (this.#pushHold > 0) this.#pushHold = Math.max(0, this.#pushHold - ms / 1000);

    const faced = own.facing;
    stepFigure(own, {
      col, row, leanX, leanZ, ms,
      pushing: this.#pushHold > 0 && lift < 0.02,
      celebrating: false,
      aboard: false,
      still: this.still,
      easeFn: ease,
      pace: 7.4,
      gait: 0.6,
    });

    const foot = this.footing(col, row), y = foot + lift;
    const baseModel = multiply(translate(col + leanX, y, row + leanZ), turn(own.facing), this.#bearing(own, col, row, lift, faced, ms, time), scale(1.18));
    const mesh = parts.cartographer, ranges = mesh.ranges ?? {};
    for (const { node, model } of poseHeroNodes(0, own, baseModel, time)) {
      const range = ranges[node];
      if (range) add(mesh, model, { tinted: 0.3, walls: -1, first: range.first, count: range.count });
    }
    // Grounded contact shadow beneath plinth-free boots.
    this.patches.push({ at: [col + leanX, foot + 0.012, row + leanZ], size: 0.36, kind: 5, look: [0.08, 0.09, 0.16, Math.max(0.14, 0.40 - lift * 0.6)] });
    if (own.footstep && this.motes && !this.hush && lift < 0.02 && !wet(world.floorAt(Math.round(col), Math.round(row)))) this.motes.emit(DUST, 1, col + Math.cos(own.facing) * 0.08 * own.stepFoot, foot + 0.02, row + Math.sin(own.facing) * 0.08 * own.stepFoot, 0, 0.22, 0, 0.12, TINTS.chalk, foot, 0.03, 0.8);
    this.patches.push({ at: [col, foot + 0.03, row], size: this.still ? 0.66 : 0.66 + 0.015 * Math.sin(time * 3), kind: 0, look: [1.25, 0.6, 0.02, 0.95] });
    this.foot = [col, foot, row];

    this.ghost = null;
    if (!state[12] || state[5]) return;
    const mirror = things.subarray(state[15] * 6, state[15] * 6 + 6), to = [col + state[13], row + state[14]], pulse = this.still ? 0.5 : 0.5 + 0.5 * Math.sin(time * 2.4), high = this.footing(...to);
    const ghostBase = multiply(translate(to[0], high, to[1]), turn(mirror[0] === MIRROR_VERT ? -own.facing : Math.PI - own.facing), scale(1.18));
    for (const { node, model } of poseHeroNodes(0, own, ghostBase, time)) {
      const range = ranges[node];
      if (range) add(mesh, model, { alpha: 0.78 + 0.12 * pulse, shadow: false, walls: 3, glow: 0.08 * pulse, tinted: 0, first: range.first, count: range.count });
    }
    this.patches.push({ at: [to[0], high + 0.028, to[1]], size: 0.56, kind: 3, look: [0.36, 0.68, 1.16, 0.95] });
    for (const drop of [0, 0.11]) this.beams.push({ from: [col, 0.5 + foot - drop, row], to: [to[0], high + 0.5 - drop, to[1]], wide: 0.1, kind: 5, bright: 0.75, start: drop });
    this.ghost = { col: to[0], row: to[1], mirror: { col: mirror[1], row: mirror[2] } };
  }

  /** How she carries herself over what her joints already do: a breath, a little skip, and a lean into every turn. */
  #bearing(own, col, row, lift, faced, ms, time) {
    this.#landed += ms;
    if (this.still) { this.#bank = 0; return identity(); }
    const round = Math.atan2(Math.sin(own.facing - faced), Math.cos(own.facing - faced)), speed = clamp(own.speed);
    if (ms) this.#bank += (clamp(round / ms * 14, -0.13, 0.13) * speed - this.#bank) * (1 - Math.exp(-ms / 90));
    if (Math.abs(this.#bank) < 1e-4) this.#bank = 0;
    const off = Math.max(Math.abs(col - Math.round(col)), Math.abs(row - Math.round(row))), stride = lift > 0.02 ? 0 : Math.sin(off * Math.PI) * speed, push = own.pushBlend, squash = 0.045 * push + 0.14 * spring(this.#landed, 380, 1.1) - 0.006 * Math.sin(time * 2.1) * (1 - speed) - 0.02 * stride;
    return multiply(translate(0, 0.03 * stride * (1 - push), 0), nod(-(0.05 * push + 0.04 * stride)), roll(-this.#bank), scale(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5));
  }
}

/** A per-instance quad batch: a four-corner strip at location 0 with three vec4 instance attributes (locations 1..3, divisor 1). */
class InstancedQuads {
  data = new Float32Array(12 * 64);
  cap = 64;
  count = 0;
  constructor(gl) {
    this.gl = gl;
    this.vao = gl.createVertexArray();
    this.quad = gl.createBuffer();
    this.buffer = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (let k = 0; k < 3; k++) {
      gl.enableVertexAttribArray(1 + k);
      gl.vertexAttribPointer(1 + k, 4, gl.FLOAT, false, 48, k * 16);
      gl.vertexAttribDivisor(1 + k, 1);
    }
    gl.bindVertexArray(null);
  }
  reset() { this.count = 0; }
  push3(a, b, c) {
    if (this.count === this.cap) {
      const grown = new Float32Array(this.data.length * 2);
      grown.set(this.data);
      this.data = grown;
      this.cap *= 2;
      this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.buffer);
      this.gl.bufferData(this.gl.ARRAY_BUFFER, this.data.byteLength, this.gl.DYNAMIC_DRAW);
    }
    const at = this.count * 12;
    this.data.set(a, at);
    this.data.set(b, at + 4);
    this.data.set(c, at + 8);
    this.count++;
  }
  draw() {
    if (!this.count) return false;
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * 12);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    return true;
  }
  free() {
    const gl = this.gl;
    gl.deleteVertexArray(this.vao);
    gl.deleteBuffer(this.buffer);
    gl.deleteBuffer(this.quad);
  }
}

/** Conservative world-AABB against the camera clip planes (view matrix, column-major). */
function vistaInView(m, cx, cy, cz, hx, hy, hz) {
  let nx = m[0] + m[3], ny = m[4] + m[7], nz = m[8] + m[11];
  if (nx * cx + ny * cy + nz * cz + m[12] + m[15] + Math.abs(nx) * hx + Math.abs(ny) * hy + Math.abs(nz) * hz < 0) return false;
  nx = m[3] - m[0]; ny = m[7] - m[4]; nz = m[11] - m[8];
  if (nx * cx + ny * cy + nz * cz + m[15] - m[12] + Math.abs(nx) * hx + Math.abs(ny) * hy + Math.abs(nz) * hz < 0) return false;
  nx = m[1] + m[3]; ny = m[5] + m[7]; nz = m[9] + m[11];
  if (nx * cx + ny * cy + nz * cz + m[13] + m[15] + Math.abs(nx) * hx + Math.abs(ny) * hy + Math.abs(nz) * hz < 0) return false;
  nx = m[3] - m[1]; ny = m[7] - m[5]; nz = m[11] - m[9];
  if (nx * cx + ny * cy + nz * cz + m[15] - m[13] + Math.abs(nx) * hx + Math.abs(ny) * hy + Math.abs(nz) * hz < 0) return false;
  nx = m[2] + m[3]; ny = m[6] + m[7]; nz = m[10] + m[11];
  if (nx * cx + ny * cy + nz * cz + m[14] + m[15] + Math.abs(nx) * hx + Math.abs(ny) * hy + Math.abs(nz) * hz < 0) return false;
  nx = m[3] - m[2]; ny = m[7] - m[6]; nz = m[11] - m[10];
  if (nx * cx + ny * cy + nz * cz + m[15] - m[14] + Math.abs(nx) * hx + Math.abs(ny) * hy + Math.abs(nz) * hz < 0) return false;
  return true;
}

/** One instanced vista piece: packed vertices re-bound with a mat4 model + vec4 tint/glow per instance (locations 5..9, divisor 1). */
function makeVistaBatch(gl, corners, cap = 128) {
  const packed = pack(gl, corners), vao = gl.createVertexArray(), inst = gl.createBuffer(), data = new Float32Array(cap * 20);
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, packed.buffer);
  [[3, gl.FLOAT, false, 0], [3, gl.BYTE, true, 12], [2, gl.HALF_FLOAT, false, 16], [3, gl.HALF_FLOAT, false, 20], [2, gl.HALF_FLOAT, false, 26]].forEach(([size, type, norm, offset], i) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, size, type, norm, PACKED, offset);
  });
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, packed.indices);
  gl.bindBuffer(gl.ARRAY_BUFFER, inst);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  for (let k = 0; k < 4; k++) {
    gl.enableVertexAttribArray(5 + k);
    gl.vertexAttribPointer(5 + k, 4, gl.FLOAT, false, 80, k * 16);
    gl.vertexAttribDivisor(5 + k, 1);
  }
  gl.enableVertexAttribArray(9);
  gl.vertexAttribPointer(9, 4, gl.FLOAT, false, 80, 64);
  gl.vertexAttribDivisor(9, 1);
  gl.bindVertexArray(null);
  gl.deleteVertexArray(packed.vao);
  return { vao, buffer: packed.buffer, indices: packed.indices, count: packed.count, inst, data, cap, used: 0 };
}

export class TorusRenderer {
  #kit;
  #quads;
  #seen;
  #cells;
  #chart;
  #waterField;
  #shadow;
  #cloud = null;
  #vista = new Map();
  #lit = "";
  #light = identity();
  #parts;
  #sheets = new Map();
  #activeSheet = 0;
  crisp = false;

  /** `kit` is what the renderer of the rooms lends, and `parts` the corners of the overworld's own pieces. */
  constructor(kit, parts, world, summits) {
    const { gl } = kit, vistaNames = new Set(VISTA_NAMES), own = Object.fromEntries(Object.entries(parts).filter(([name]) => !vistaNames.has(name)).map(([name, corners]) => [name, kit.upload(corners)]));
    this.#kit = kit;
    this.#parts = { corners: { ...kit.corners, ...parts }, meshes: { ...kit.parts, ...own } };
    this.solid = onTorus(DAY_SOLID);
    this.sea = onTorus(SEA);
    this.veil = onTorus(VEIL);
    this.sky = onTorus(SKY);
    this.patch = onTorusInstanced(PATCH);
    this.ribbon = onTorusInstanced(RIBBON);
    this.glass = onTorus(GLASS);
    this.glint = onTorusInstanced(GLINT);
    this.vista = VISTA;
    for (const name of VISTA_NAMES) if (parts[name]) this.#vista.set(name, makeVistaBatch(gl, parts[name]));
    this.#quads = { patch: new InstancedQuads(gl), ribbon: new InstancedQuads(gl), glint: new InstancedQuads(gl) };
    this.composite = COMPOSITE;
    const stex = kit.texture(gl.DEPTH_COMPONENT24, TORUS_SHADOW_SIZE, TORUS_SHADOW_SIZE), sframe = gl.createFramebuffer();
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sframe);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, stex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.#shadow = { texture: stex, frame: sframe };
    this.motes = new Motes(gl);
    this.swapSheet(0, world, summits);
  }

  /** Lazily builds and activates ONE sheet at a time — Obverse and Reverse are never drawn together. */
  swapSheet(sheetId, world, summits = []) {
    const kit = this.#kit, { gl } = kit;
    let slot = this.#sheets.get(sheetId);
    if (!slot) {
      const { width, height } = world;
      const globe = buildGlobe(world, this.#parts.corners, (builder) => pack(gl, builder), summits, sheetId);
      const stage = new TorusStage(globe, this.#parts.meshes);
      const chart = (format, filter) => {
        const texture = kit.texture(format, width, height, filter);
        for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.REPEAT);
        return texture;
      };
      const cells = chart(gl.RGBA8, gl.LINEAR);
      const seen = chart(gl.R8, gl.LINEAR);
      const chartTex = chart(gl.R8, gl.NEAREST);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RED, gl.UNSIGNED_BYTE, globe.chart);
      const waterField = kit.texture(gl.RGBA8, globe.fw, globe.fh, gl.LINEAR);
      for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.REPEAT);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, globe.fw, globe.fh, gl.RGBA, gl.UNSIGNED_BYTE, globe.waterField);
      slot = { globe, stage, cells, seen, chart: chartTex, waterField };
      this.#sheets.set(sheetId, slot);
    }
    this.#activeSheet = sheetId;
    this.globe = slot.globe;
    this.stage = slot.stage;
    this.stage.motes = this.motes;
    this.motes.clear();
    this.#cells = slot.cells;
    this.#seen = slot.seen;
    this.#chart = slot.chart;
    this.#waterField = slot.waterField;
    this.#lit = "";
    this.stage.fresh = true;
    this.stage.cellsFresh = true;
  }

  #fitCloud(width, height) {
    const { gl } = this.#kit, cw = Math.max(1, Math.ceil(width / 2)), ch = Math.max(1, Math.ceil(height / 2));
    if (this.#cloud?.width === cw && this.#cloud?.height === ch) return this.#cloud;
    if (this.#cloud) {
      gl.deleteFramebuffer(this.#cloud.frame);
      gl.deleteTexture(this.#cloud.texture);
    }
    const texture = this.#kit.texture(gl.RGBA8, cw, ch, gl.LINEAR), frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return (this.#cloud = { frame, texture, width: cw, height: ch });
  }

  /** Every place at which a box on the map is in view, as [x, z] to move it by. */
  #spots(view, [x, z], reach, [x0, x1], [y0, y1], [z0, z1]) {
    const { width, height } = this.globe.world, found = [];
    for (let k = Math.floor((x - reach - x1) / width) + 1; k * width + x0 <= x + reach; k++) {
      for (let m = Math.floor((z - reach - z1) / height) + 1; m * height + z0 <= z + reach; m++) {
        const out = [0, 0, 0, 0, 0];
        for (const px of [x0 + k * width, x1 + k * width]) for (const py of [y0, y1]) for (const pz of [z0 + m * height, z1 + m * height]) {
          const cx = view[0] * px + view[4] * py + view[8] * pz + view[12], cy = view[1] * px + view[5] * py + view[9] * pz + view[13], cw = view[3] * px + view[7] * py + view[11] * pz + view[15];
          if (cx < -cw) out[0]++;
          if (cx > cw) out[1]++;
          if (cy < -cw) out[2]++;
          if (cy > cw) out[3]++;
          if (cw < 0) out[4]++;
        }
        if (!out.includes(8)) found.push([k * width, m * height]);
      }
    }
    return found;
  }

  /** The sun's view of what lies round a place. It moves by whole dots of the shadow map, so that no edge shimmers. */
  #sunlight([x, z], reach) {
    const from = [x, 0, z], light = multiply(orthographic(reach, 1, 90), lookAt(from.map((n, i) => n + TO_SUN[i] * 40), from, [0, 1, 0])), dots = TORUS_SHADOW_SIZE / 2;
    for (const i of [12, 13]) {
      // Where the middle of the world lies, which must always be the same share of a dot.
      light[i] = Math.round(light[i] * dots) / dots;
    }
    return light;
  }

  /** `time` is in seconds. The camera has been framed. */
  draw(camera, time) {
    const kit = this.#kit, { gl, bind, program, strip } = kit, { canvas } = gl, { stage, globe, crisp } = this, { view, eye, middle, reach } = camera, { width, height } = canvas;
    const screen = crisp ? null : kit.fit(width, height, crisp), world = globe.world;
    const list = [];
    for (const square of globe.squares) {
      const { x, z, wide, long } = square;
      if (stage.isFullyVeiled(x + 0.5, z + 0.5, wide, long)) continue;
      for (const [dx, dz] of this.#spots(view, middle, reach, [x - 0.7, x + wide + 0.7], [-4.5, 2.6], [z - 0.6, z + long + 0.6])) {
        list.push({ square, model: translate(dx, 0, dz), far: Math.hypot(x + wide / 2 + dx - eye[0], z + long / 2 + dz - eye[2]) });
      }
    }
    list.sort((a, b) => a.far - b.far);
    const items = [];
    for (const item of stage.items) {
      const [x, y, z] = item.model.subarray(12, 15), { big } = item;
      for (const [dx, dz] of this.#spots(view, middle, reach, [x - big, x + big], [y - big, y + big + 0.6], [z - big, z + big])) {
        const model = item.model.slice();
        model[12] += dx;
        model[14] += dz;
        items.push({ ...item, model, far: Math.hypot(x + dx - eye[0], z + dz - eye[2]) });
      }
    }
    items.sort((a, b) => a.far - b.far);
    this.told = { squares: list.length, items: items.length };

    let draws = 0, tris = 0, vistaDraws = 0, vistaTris = 0, vistaInstances = 0;
    const countDraw = (mode, count) => {
      draws++;
      if (mode === gl.TRIANGLES) tris += count / 3;
      else if (mode === gl.TRIANGLE_STRIP || mode === gl.TRIANGLE_FAN) tris += Math.max(0, count - 2);
    };
    const drawIndexedOrArrays = (mesh, first, count) => {
      if (mesh.indices) gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
      else gl.drawArrays(gl.TRIANGLES, first, count);
      countDraw(gl.TRIANGLES, count);
    };

    // Shadows are drawn anew when something moved, or when the camera has gone a little way.
    const step = 2, sun = Math.min(14.5 * Math.max(camera.far / 19, 0.8), 23), stood = middle.map((n) => Math.round(n / step) * step), key = `${stood} ${sun.toFixed(1)} ${stage.mark}`;
    if (key !== this.#lit) {
      this.#lit = key;
      this.#light = this.#sunlight(stood, sun);
      const { program: shadow, at } = program("shadow", SHADOW);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.#shadow.frame);
      gl.viewport(0, 0, TORUS_SHADOW_SIZE, TORUS_SHADOW_SIZE);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(shadow);
      gl.uniformMatrix4fv(at.uLight, false, this.#light);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.2, 2);
      let lastCastVao = null;
      const cast = (mesh, model, first = 0, count = mesh.count) => {
        gl.uniformMatrix4fv(at.uModel, false, model);
        if (mesh.vao !== lastCastVao) { gl.bindVertexArray(mesh.vao); lastCastVao = mesh.vao; }
        drawIndexedOrArrays(mesh, first, count);
      };
      for (const { cast: mesh, x, z, wide, long } of globe.squares) if (mesh) for (const [dx, dz] of this.#spots(this.#light, stood, sun * 1.5, [x - 0.6, x + wide + 0.6], [-0.2, 3], [z - 0.6, z + long + 0.6])) cast(mesh, translate(dx, 0, dz));
      for (const { mesh, model, shadow: is, big, first = 0, count = mesh.count } of stage.items) {
        if (!is) continue;
        const [x, y, z] = model.subarray(12, 15);
        for (const [dx, dz] of this.#spots(this.#light, stood, sun * 1.5, [x - big, x + big], [y - big, y + big], [z - big, z + big])) { const at_ = model.slice(); at_[12] += dx; at_[14] += dz; cast(mesh, at_, first, count); }
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, screen ? screen.scene.frame : null);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0.2, 0.4, 0.7, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    bind(0, this.#shadow.texture);
    bind(1, kit.noise);
    bind(CHART, this.#chart);
    bind(WATER_FIELD, this.#waterField);
    bind(SEEN, this.#seen);
    if (stage.fresh) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, world.width, world.height, gl.RED, gl.UNSIGNED_BYTE, stage.seen);
    bind(CELLS, this.#cells);
    if (stage.cellsFresh || stage.cellsFresh === undefined) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, world.width, world.height, gl.RGBA, gl.UNSIGNED_BYTE, stage.cells);

    const solid = program("solid torus", this.solid, crisp), use = (own) => {
      gl.useProgram(own.program);
      gl.uniformMatrix4fv(own.at.uView, false, view);
      for (const [name, value] of [["uShadowMap", 0], ["uNoise", 1], ["uCells", CELLS], ["uChart", CHART], ["uWaterField", WATER_FIELD], ["uSeen", SEEN]]) if (own.at[name]) gl.uniform1i(own.at[name], value);
      if (own.at.uLight) gl.uniformMatrix4fv(own.at.uLight, false, this.#light);
      if (own.at.uEye) gl.uniform3fv(own.at.uEye, eye);
      if (own.at.uToLight) gl.uniform3fv(own.at.uToLight, TO_SUN);
      if (own.at.uHalf) gl.uniform2f(own.at.uHalf, 0, 0);
      if (own.at.uTime) gl.uniform1f(own.at.uTime, time);
      if (own.at.uSheet) gl.uniform1f(own.at.uSheet, this.#activeSheet);
      if (own.at.uHaze) gl.uniform2fv(own.at.uHaze, camera.haze);
      return own.at;
    };
    let lastVao = null;
    const paint = ({ mesh, model, tint = WHITE, glow = 0, alpha = 1, walls = 0, tinted = 1, first = 0, count = mesh.count }) => {
      gl.uniformMatrix4fv(solid.at.uModel, false, model);
      gl.uniform3fv(solid.at.uTint, tint);
      gl.uniform4f(solid.at.uFade, glow, alpha, walls, tinted);
      if (mesh.vao !== lastVao) { gl.bindVertexArray(mesh.vao); lastVao = mesh.vao; }
      drawIndexedOrArrays(mesh, first, count);
    };
    use(solid);
    for (const item of items) if (item.alpha === 1) paint(item);
    gl.enable(gl.CULL_FACE);
    for (const { square, model } of list) if (square.solid) paint({ mesh: square.solid, model, tint: stage.landMood });
    for (const { square, model, far } of list) if (square.decor && far <= 22) paint({ mesh: square.decor, model });
    gl.disable(gl.CULL_FACE);

    if (list.some(({ square }) => square.sea)) {
      const at = use(program("sea torus", this.sea, crisp));
      gl.uniform1i(at.uSide, 0);
      if (at.uWaterMood) gl.uniform3fv(at.uWaterMood, stage.waterMood);
      gl.uniform4fv(at["uRocks[0]"], stage.rocks);
      gl.uniform4fv(at["uRafts[0]"], new Float32Array(RAFTS * 4).fill(99));
      for (const { square, model } of list) {
        if (!square.sea) continue;
        gl.uniformMatrix4fv(at.uModel, false, model);
        drawMesh(gl, square.sea);
        countDraw(gl.TRIANGLES, square.sea.count);
      }
    }

    // Far overworld vistas: back-face-culled instanced draws after terrain/water and before SKY and VEIL.
    if (globe.vistas) {
      use(program("vista torus", this.vista, crisp));
      gl.enable(gl.CULL_FACE);
      const mended = (stage.freedHalls & 128) !== 0, seam = (stage.freedHalls & 64) !== 0;
      let mr = 1, mg = 1, mb = 1, glowAdd = 0;
      if (stage.activeSheet === 0) {
        if (mended) { mr = 1.15; mg = 1.05; mb = 0.87; glowAdd = 0.05; }
      } else {
        if (seam) { mr *= 1.11; mg *= 1.02; mb *= 0.88; glowAdd += 0.05; }
        if (mended) { mr *= 1.05; mg *= 1.05; mb *= 1.02; glowAdd += 0.03; }
      }
      const tx = middle[0], tz = middle[1], R = 26, R2 = R * R;
      for (let vi = 0; vi < VISTA_NAMES.length; vi++) {
        const name = VISTA_NAMES[vi], batch = this.#vista.get(name), places = globe.vistas[name];
        if (!batch || !places || !places.length) continue;
        batch.used = 0;
        const data = batch.data, cap = batch.cap;
        for (let pi = 0; pi < places.length; pi++) {
          const p = places[pi];
          // One nearest wrapped copy around the camera target, culled beyond 26 tiles.
          const dx = wrap(p.x - tx + world.width / 2, world.width) - world.width / 2;
          const dz = wrap(p.z - tz + world.height / 2, world.height) - world.height / 2;
          if (dx * dx + dz * dz > R2) continue;
          const wx = tx + dx, wz = tz + dz;
          let y = p.y, rot = p.rot;
          if (p.bob) { y += Math.sin(time * 0.8 + p.phase) * 0.032; rot += Math.sin(time * 0.55 + p.phase) * 0.045; }
          if (!vistaInView(view, wx, p.yc + (y - p.y), wz, p.hx, p.hy, p.hx)) continue;
          if (batch.used >= cap) break;
          const c = Math.cos(rot), s = Math.sin(rot), o = batch.used * 20;
          data[o] = c * p.sx; data[o + 1] = 0; data[o + 2] = -s * p.sx; data[o + 3] = 0;
          data[o + 4] = 0; data[o + 5] = p.sy; data[o + 6] = 0; data[o + 7] = 0;
          data[o + 8] = s * p.sx; data[o + 9] = 0; data[o + 10] = c * p.sx; data[o + 11] = 0;
          data[o + 12] = wx; data[o + 13] = y; data[o + 14] = wz; data[o + 15] = 1;
          data[o + 16] = p.r * mr; data[o + 17] = p.g * mg; data[o + 18] = p.b * mb; data[o + 19] = p.glow + glowAdd;
          batch.used++;
        }
        if (!batch.used) continue;
        gl.bindVertexArray(batch.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, batch.inst);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, batch.used * 20);
        gl.drawElementsInstanced(gl.TRIANGLES, batch.count, gl.UNSIGNED_INT, 0, batch.used);
        draws++; vistaDraws++; vistaInstances += batch.used;
        const nTris = (batch.count / 3) * batch.used;
        tris += nTris; vistaTris += nTris;
      }
      gl.disable(gl.CULL_FACE);
    }

    const skyAt = use(program("sky torus", this.sky, crisp));
    gl.uniformMatrix4fv(skyAt.uBack, false, invert(view));
    if (skyAt.uSkyMood) gl.uniform3fv(skyAt.uSkyMood, stage.skyMood);
    gl.bindVertexArray(kit.blank);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    countDraw(gl.TRIANGLES, 3);
    this.#panes(camera, use, time);

    gl.enable(gl.BLEND);
    use(solid);
    lastVao = null;
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    for (let i = items.length - 1; i >= 0; i--) {
      if (items[i].alpha === 1) continue;
      gl.colorMask(false, false, false, false);
      gl.depthMask(true);
      paint(items[i]);
      gl.colorMask(true, true, true, true);
      gl.depthMask(false);
      paint(items[i]);
    }

    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    const patch = program("patch torus", this.patch, crisp);
    const batchPatches = (items, sizeOf) => {
      const batch = this.#quads.patch;
      batch.reset();
      for (const one of items) {
        const s = sizeOf(one), [x, y, z] = one.at;
        for (const [dx, dz] of this.#spots(view, middle, reach, [x - s, x + s], [y - s, y + s], [z - s, z + s])) {
          batch.push3([x + dx, y, z + dz, s], [one.look[0], one.look[1], one.look[2], one.look[3]], [one.kind, one.seed ?? 0, 0, 0]);
        }
      }
      if (batch.draw()) countDraw(gl.TRIANGLE_STRIP, 4);
    };
    use(patch);
    batchPatches(stage.patches, ({ size }) => size);

    const ribbon = use(program("ribbon torus", this.ribbon, crisp));
    const batchRibbon = this.#quads.ribbon;
    batchRibbon.reset();
    for (const { from, to, wide, kind, bright, start } of stage.beams) {
      const span = [0, 1, 2].map((i) => [Math.min(from[i], to[i]) - wide, Math.max(from[i], to[i]) + wide]);
      for (const [dx, dz] of this.#spots(view, middle, reach, ...span)) {
        const near = Math.hypot((from[0] + to[0]) / 2 + dx - eye[0], (from[2] + to[2]) / 2 + dz - eye[2]);
        batchRibbon.push3([from[0] + dx, from[1], from[2] + dz, wide], [to[0] + dx, to[1], to[2] + dz, bright * (kind === 3 ? 1 : 1 - 0.85 * smooth(...camera.haze, near))], [kind, start, 0, 0]);
      }
    }
    if (batchRibbon.draw()) countDraw(gl.TRIANGLE_STRIP, 4);
    if (stage.puffs.length) {
      use(patch);
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      batchPatches(stage.puffs, ({ size }) => size);
    }
    gl.bindVertexArray(strip);

    // The clouds over what nobody has seen. Once there are none left in sight, they cost nothing.
    const hasClouds = list.some(({ square: { x, z, wide, long } }) => stage.isVeiled(x + 0.5, z + 0.5, wide, long));
    if (hasClouds) {
      const veil = use(program("veil", this.veil, crisp));
      gl.uniform4f(veil.uAt, middle[0], VEIL.top, middle[1], camera.reach + 12);
      if (crisp) {
        const cloud = this.#fitCloud(width, height);
        // The clouds of this leaner picture lie over everything, so they need nothing of its depth.
        gl.bindFramebuffer(gl.FRAMEBUFFER, cloud.frame);
        gl.viewport(0, 0, cloud.width, cloud.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        countDraw(gl.TRIANGLE_STRIP, 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, screen ? screen.scene.frame : null);
        gl.viewport(0, 0, width, height);
        gl.disable(gl.DEPTH_TEST);
        gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        const comp = program("composite torus", this.composite);
        gl.useProgram(comp.program);
        bind(WATER_FIELD, cloud.texture);
        gl.uniform1i(comp.at.uCloud, WATER_FIELD);
        gl.bindVertexArray(kit.blank);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        countDraw(gl.TRIANGLES, 3);
        gl.bindVertexArray(strip);
        gl.enable(gl.DEPTH_TEST);
      } else {
        gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        countDraw(gl.TRIANGLE_STRIP, 4);
      }
    }

    const glint = use(program("glint torus", this.glint, crisp));
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform2f(glint.uLens, camera.lensing[0], camera.lensing[5]);
    const batchGlint = this.#quads.glint;
    batchGlint.reset();
    for (const { size, look, seed, at: [x, y, z] } of stage.glints) {
      for (const [dx, dz] of this.#spots(view, middle, reach, [x - size, x + size], [y - size, y + size], [z - size, z + size])) {
        const alpha = look[3] * (1 - 0.7 * smooth(...camera.haze, Math.hypot(x + dx - eye[0], z + dz - eye[2])));
        batchGlint.push3([x + dx, y, z + dz, size], [look[0], look[1], look[2], alpha], [seed, 0, 0, 0]);
      }
    }
    if (batchGlint.draw()) countDraw(gl.TRIANGLE_STRIP, 4);
    if (stage.motes.draw(view, crisp)) countDraw(gl.TRIANGLE_STRIP, 4);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    this.told = { squares: list.length, items: items.length, draws, tris: Math.round(tris), vistas: vistaDraws, vistaInstances, vistaTris: Math.round(vistaTris) };
    if (screen) kit.develop(screen);
  }

  /** The panes of the Standing Mirrors, with the sky in them. */
  #panes({ view, middle, reach }, use, time) {
    const { gl, program, parts: { pane } } = this.#kit, at = use(program("glass torus", this.glass, this.crisp));
    for (const { model, tone, flash, awake } of this.stage.panes) {
      const [x, y, z] = model.subarray(12, 15);
      for (const [dx, dz] of this.#spots(view, middle, reach, [x - 0.5, x + 0.5], [y, y + 1], [z - 0.5, z + 0.5])) {
        const own = model.slice();
        own[12] += dx;
        own[14] += dz;
        gl.uniformMatrix4fv(at.uModel, false, own);
        gl.uniform3fv(at.uTone, tone);
        gl.uniform1f(at.uTime, time);
        gl.uniform1f(at.uFlash, flash);
        gl.uniform1f(at.uAwake, awake);
        gl.bindVertexArray(pane.vao);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
        gl.uniform1i(at.uKind, 1);
        gl.drawArrays(gl.TRIANGLES, 0, pane.count);
        gl.disable(gl.BLEND);
      }
    }
  }

  /** Lets go of everything that is its own. */
  free() {
    const { drop, gl } = this.#kit, gone = (mesh) => { if (mesh) gl.deleteBuffer(mesh.indices); drop(mesh); };
    for (const slot of this.#sheets.values()) {
      for (const { solid, cliff, decor, sea, cast } of slot.globe.squares) [solid, cliff, decor, sea, cast].forEach(gone);
      slot.globe.decks.forEach(gone);
      for (const texture of [slot.cells, slot.seen, slot.chart, slot.waterField]) gl.deleteTexture(texture);
    }
    this.#sheets.clear();
    for (const batch of this.#vista.values()) {
      gl.deleteVertexArray(batch.vao);
      gl.deleteBuffer(batch.buffer);
      gl.deleteBuffer(batch.indices);
      gl.deleteBuffer(batch.inst);
    }
    this.#vista.clear();
    for (const batch of Object.values(this.#quads)) batch.free();
    this.motes.free();
    gl.deleteTexture(this.#shadow.texture);
    gl.deleteFramebuffer(this.#shadow.frame);
    if (this.#cloud) { gl.deleteFramebuffer(this.#cloud.frame); gl.deleteTexture(this.#cloud.texture); }
  }
}
