// Rooms and packs as files. This only lays bytes in a row, for the Studio and for tools/build_pack.mjs: what a room may be, and whether a file is any good, is
// for Blood to say (`inspect` in core/folded_format.blood, `read_pack` in core/folded_pack.blood).
//
// A draft is { title, width, height, foldMode, flap, floors, biomes, backFloors, backBiomes, things }. The four lists have a number for each cell, row by row.
// The back of the flap is where it comes to lie once folded, and 0 everywhere else. A thing is { kind, col, row, back, fixed, colour, dir }.

export const MOST_TITLE = 40, MOST_THINGS = 16;
export const NO_FOLD = 0, LEFT_FLAP = 1, RIGHT_FLAP = 2, TOP_FLAP = 3, BOTTOM_FLAP = 4;
export const SECRET_EXIT = 16;
const PLATE = 5, WATER = 11, EMITTER = 6, BOULDER = 11, FIXED = 16, BACK = 32, BACK_B = 64, LAST_COMPANION = 2, LAST_FLOOR_V1 = 11, LAST_KIND_V1 = 6;
const words = new TextEncoder(), text = new TextDecoder();

/** A cell as one byte, and back: its floor, 16 times its biome, and 64 more for the one floor that has no place in the low half. */
export const cellByte = (floor, biome) => floor % 16 + biome * 16 + (floor >> 4) * 64;
export const floorIn = (byte) => (byte & 15) + (byte >> 6) * 16;
export const biomeIn = (byte) => (byte >> 4) & 3;

/** Fletcher's checksum, low byte first. */
export function seal(bytes) {
  let a = 0, b = 0;
  for (const byte of bytes) { a = (a + byte) % 255; b = (b + a) % 255; }
  return [a, b];
}

/** Generalized edge-flap geometry matching core/folded_format.blood. */
export const onEdgeFlap = (mode, flap, width, height, col, row) => (
  mode === LEFT_FLAP ? col < flap
    : mode === RIGHT_FLAP ? col < width && col >= width - flap
      : mode === TOP_FLAP ? row < flap
        : mode === BOTTOM_FLAP && row < height && row >= height - flap
);
export const onEdgeLanding = (mode, flap, width, height, col, row) => (
  mode === LEFT_FLAP ? col >= flap && col < flap * 2
    : mode === RIGHT_FLAP ? col < width - flap && col >= width - flap * 2
      : mode === TOP_FLAP ? row >= flap && row < flap * 2
        : mode === BOTTOM_FLAP && row < height - flap && row >= height - flap * 2
);

/** The first column that Flap A lands on (legacy left/right helper). */
export const landing = ({ foldMode, flap, width }) => (foldMode === LEFT_FLAP ? flap : width - flap * 2);
export const onFlap = ({ foldMode, flap, width }, col) => (foldMode === LEFT_FLAP ? col < flap : foldMode === RIGHT_FLAP && col >= width - flap);
export const onLanding = (draft, col) => (draft.foldMode === LEFT_FLAP || draft.foldMode === RIGHT_FLAP) && col >= landing(draft) && col < landing(draft) + draft.flap;

/** Ordered 5-state floor evaluation: 0 flat, 1 A, 2 B, 3 A->B (B on top), 4 B->A (A on top). */
export function floorAtState(draft, col, row, foldState = 0) {
  const { width, height } = draft, idx = row * width + col;
  const applyFlap = (mode, flap, backFloors, cur) => {
    if (!mode) return cur;
    if (onEdgeFlap(mode, flap, width, height, col, row)) return 0;
    if (onEdgeLanding(mode, flap, width, height, col, row)) return backFloors[idx];
    return cur;
  };
  const base = draft.floors[idx];
  if (foldState === 1) return applyFlap(draft.foldMode, draft.flap, draft.backFloors, base);
  if (foldState === 2) return applyFlap(draft.foldBMode, draft.foldBFlap, draft.backBFloors, base);
  if (foldState === 3) return applyFlap(draft.foldBMode, draft.foldBFlap, draft.backBFloors, applyFlap(draft.foldMode, draft.flap, draft.backFloors, base));
  if (foldState === 4) return applyFlap(draft.foldMode, draft.flap, draft.backFloors, applyFlap(draft.foldBMode, draft.foldBFlap, draft.backBFloors, base));
  return base;
}

/** True when Flap A and Flap B overlap and produce at least one different cell between state 3 (A->B) and state 4 (B->A). */
export function hasOverlap(draft) {
  if (!draft.foldMode || !draft.foldBMode) return false;
  for (let row = 0; row < draft.height; row++) {
    for (let col = 0; col < draft.width; col++) {
      if (floorAtState(draft, col, row, 3) !== floorAtState(draft, col, row, 4)) return true;
    }
  }
  return false;
}

export function blank(width, height, title = "") {
  const empty = () => new Array(width * height).fill(0);
  return {
    title, width, height,
    foldMode: NO_FOLD, flap: 0,
    foldBMode: NO_FOLD, foldBFlap: 0,
    floors: empty(), biomes: empty(),
    backFloors: empty(), backBiomes: empty(),
    backBFloors: empty(), backBBiomes: empty(),
    things: [],
  };
}

function collectFlapCells(mode, flap, width, height, backFloors, backBiomes) {
  const out = [];
  if (mode === LEFT_FLAP || mode === RIGHT_FLAP) {
    const first = mode === LEFT_FLAP ? flap : width - flap * 2;
    for (let row = 0; row < height; row++) for (let i = 0; i < flap; i++) { const at = row * width + first + i; out.push(cellByte(backFloors[at], backBiomes[at])); }
  } else if (mode === TOP_FLAP || mode === BOTTOM_FLAP) {
    const first = mode === TOP_FLAP ? flap : height - flap * 2;
    for (let row = first; row < first + flap; row++) for (let col = 0; col < width; col++) { const at = row * width + col; out.push(cellByte(backFloors[at], backBiomes[at])); }
  }
  return out;
}

/** The file of a draft. It is always written in the oldest version that can hold it. */
export function writeRoom(draft) {
  const { title, width, height, foldMode, flap, foldBMode = NO_FOLD, foldBFlap = 0, floors, biomes, backFloors, backBiomes, backBFloors = [], backBBiomes = [] } = draft;
  const name = words.encode(title), cells = [];
  for (let i = 0; i < width * height; i++) cells.push(cellByte(floors[i], biomes[i]));
  const under = foldMode ? collectFlapCells(foldMode, flap, width, height, backFloors, backBiomes) : [];
  const underB = foldBMode ? collectFlapCells(foldBMode, foldBFlap, width, height, backBFloors, backBBiomes) : [];
  // Companions first, in their own order, then everything else as it was put there.
  const things = [...draft.things].map((thing, i) => ({ ...thing, i })).sort((a, b) => Math.min(a.kind, 3) - Math.min(b.kind, 3) || a.i - b.i);
  const dual = foldBMode !== NO_FOLD || foldMode > RIGHT_FLAP;
  const newest = [...cells, ...under, ...underB].some((cell) => cell >= 64);
  const newer = [...cells, ...under, ...underB].some((cell) => cell % 16 > LAST_FLOOR_V1) || things.some(({ kind }) => kind > LAST_KIND_V1);
  const version = dual ? 4 : newest ? 3 : newer ? 2 : 1;
  const bytes = [70, 79, 76, 68, version, width, height, foldMode, flap, name.length, things.length];
  if (dual) bytes.push(foldBMode, foldBFlap);
  bytes.push(...cells, ...under, ...underB);
  for (const { kind, col, row, back, backB, fixed, colour = 0, dir = 0 } of things) {
    bytes.push(kind + (fixed ? FIXED : 0) + (back ? BACK : 0) + (backB ? BACK_B : 0), row * 16 + col);
    if (kind === EMITTER) bytes.push(colour + dir * 4);
  }
  bytes.push(...name);
  return Uint8Array.from([...bytes, ...seal(bytes)]);
}

/** A draft from a file that Blood has found to be good. */
export function readRoom(bytes) {
  const [, , , , version, width, height, foldMode, flap, long, count] = bytes;
  const dual = version === 4;
  let at = 11;
  const foldBMode = dual ? bytes[at++] : NO_FOLD;
  const foldBFlap = dual ? bytes[at++] : 0;
  const draft = { ...blank(width, height), foldMode, flap, foldBMode, foldBFlap };
  for (let i = 0; i < width * height; i++, at++) [draft.floors[i], draft.biomes[i]] = [floorIn(bytes[at]), biomeIn(bytes[at])];
  const readFlap = (mode, size, targetF, targetB) => {
    if (mode === LEFT_FLAP || mode === RIGHT_FLAP) {
      const first = mode === LEFT_FLAP ? size : width - size * 2;
      for (let row = 0; row < height; row++) for (let i = 0; i < size; i++, at++) { const cell = row * width + first + i; [targetF[cell], targetB[cell]] = [floorIn(bytes[at]), biomeIn(bytes[at])]; }
    } else if (mode === TOP_FLAP || mode === BOTTOM_FLAP) {
      const first = mode === TOP_FLAP ? size : height - size * 2;
      for (let row = first; row < first + size; row++) for (let col = 0; col < width; col++, at++) { const cell = row * width + col; [targetF[cell], targetB[cell]] = [floorIn(bytes[at]), biomeIn(bytes[at])]; }
    }
  };
  if (foldMode) readFlap(foldMode, flap, draft.backFloors, draft.backBiomes);
  if (foldBMode) readFlap(foldBMode, foldBFlap, draft.backBFloors, draft.backBBiomes);
  for (let i = 0; i < count; i++) {
    const raw = bytes[at++], kind = raw & 15, cell = bytes[at++], look = kind === EMITTER ? bytes[at++] : 0;
    draft.things.push({ kind, col: cell & 15, row: cell >> 4, back: (raw & BACK) !== 0, backB: (raw & BACK_B) !== 0, fixed: (raw & FIXED) !== 0, colour: look & 3, dir: look >> 2 });
  }
  draft.title = text.decode(bytes.subarray(at, at + long));
  return draft;
}

/** A pack: `rooms` are { slot, file }, and `stars` { col, row, slot, land, sheet? }. */
export function writePack(title, rooms, stars = []) {
  const name = words.encode(title), two = (n) => [n & 255, n >> 8];
  // Version 4 if any room uses FOLD v4 (Second Hinge); version 3 if any star targets sheet > 0; version 2 if stars share a cell.
  const anyV4 = rooms.some(({ file }) => file.length > 4 && file[4] === 4);
  const multisheet = anyV4 || stars.some(({ sheet = 0 }) => sheet > 0);
  const clusters = new Set(stars.map(({ col, row, sheet = 0 }) => `${sheet}:${row}:${col}`)).size < stars.length;
  const version = anyV4 ? 4 : multisheet ? 3 : clusters ? 2 : 1;
  const bytes = [80, 65, 67, 75, version, name.length, ...two(rooms.length), ...two(stars.length), ...name];
  for (const { slot, file } of rooms) bytes.push(...two(slot), ...two(file.length), ...file);
  for (const { col, row, slot, land, sheet = 0 } of stars) {
    bytes.push(col, row, ...two(slot), land);
    if (version >= 3) bytes.push(sheet);
  }
  return Uint8Array.from([...bytes, ...seal(bytes)]);
}

/** The title of a pack that Blood has found to be good, its rooms as { slot, file }, and its stars as { col, row, slot, land, sheet }. */
export function readPack(bytes) {
  const two = (at) => bytes[at] + bytes[at + 1] * 256, rooms = [], multisheet = bytes[4] >= 3, starSize = multisheet ? 6 : 5;
  let at = 10 + bytes[5];
  const title = text.decode(bytes.subarray(10, at));
  for (let i = 0; i < two(6); i++) {
    const long = two(at + 2);
    rooms.push({ slot: two(at), file: bytes.slice(at + 4, at + 4 + long) });
    at += 4 + long;
  }
  const stars = [];
  for (let i = 0; i < two(8); i++, at += starSize) stars.push({ col: bytes[at], row: bytes[at + 1], slot: two(at + 2), land: bytes[at + 4], sheet: multisheet ? bytes[at + 5] : 0 });
  return { title, rooms, stars };
}

// ---- Law-switch bitmask (matches core/folded_referee.blood) ----

export const ALL_LAWS_MASK = 2097151;
export const LAW_BITS = {
  fold: 1,
  gold: 2,
  emerald: 4,
  violet: 8,
  crimson: 16,
  prisms: 32,
  silver: 64,
  echo: 128,
  boulders: 256,
  currents: 512,
  rafts: 1024,
  mason: 2048,
  wraith: 4096,
  chain: 8192,
  dredging: 16384,
  braking: 32768,
  desync: 65536,
  papering: 131072,
  second_hinge: 262144,
  forbid_ab: 524288,
  forbid_ba: 1048576,
};
export const LAW_LABELS = {
  fold: "Fold",
  gold: "Gold Beam",
  emerald: "Emerald Beam",
  violet: "Violet Beam",
  crimson: "Crimson Beam",
  prisms: "90° Prisms",
  silver: "Silver Mirror",
  echo: "Echo Mirror",
  boulders: "Boulders",
  currents: "Currents",
  rafts: "Rafts",
  mason: "Iron Mason",
  wraith: "Glass Wraith",
  chain: "Mason Chain Push",
  dredging: "Mason Dredging",
  braking: "Wraith Braking",
  desync: "Echo Desync",
  papering: "Paper Overwrite",
  second_hinge: "Second Hinge",
  fold_order: "Fold Order",
};

/** Returns the list of ablation law keys relevant to the mechanics actually present in a draft. */
export function detectMechanics(draft) {
  const keys = [];
  const hasFloor = (f) => draft.floors.includes(f) || (draft.foldMode && draft.backFloors.includes(f)) || (draft.foldBMode && draft.backBFloors?.includes(f));
  const hasThing = (k, pred = () => true) => draft.things.some((t) => t.kind === k && pred(t));
  if (draft.foldMode) {
    keys.push("fold", "papering");
  }
  if (draft.foldBMode) {
    keys.push("second_hinge");
    if (hasOverlap(draft)) keys.push("fold_order");
  }
  if (hasThing(EMITTER, (t) => t.colour === 0)) keys.push("gold");
  if (hasThing(EMITTER, (t) => t.colour === 1)) keys.push("emerald");
  if (hasThing(EMITTER, (t) => t.colour === 2)) keys.push("violet");
  if (hasThing(EMITTER, (t) => t.colour === 3)) keys.push("crimson");
  if (hasThing(4) || hasThing(5)) keys.push("prisms");
  if (hasThing(7) || hasThing(8)) keys.push("silver");
  if (hasThing(9) || hasThing(10)) keys.push("echo", "desync");
  if (hasThing(BOULDER, (t) => !t.fixed)) keys.push("boulders");
  if (hasFloor(12) || hasFloor(13) || hasFloor(14) || hasFloor(15)) keys.push("currents");
  if (hasThing(12)) keys.push("rafts");
  if (hasThing(1)) {
    keys.push("mason", "chain");
    if (hasThing(BOULDER, (t) => !t.fixed)) keys.push("dredging");
  }
  if (hasThing(2)) {
    keys.push("wraith");
    if (hasFloor(11) || hasFloor(12) || hasFloor(13) || hasFloor(14) || hasFloor(15)) keys.push("braking");
  }
  return keys;
}

// ---- Drawings, as the rooms in worlds/ are written ----

/** What a letter stands for: a floor, and who or what stands on it. The letters are those of core/folded_rooms.blood, and `q`: a boulder that has sunk and can still
 *  be pushed on, where `o` is one that stays. */
const LETTERS = {
  _: [0], ".": [1], "#": [2], "@": [3], X: [4], Z: [SECRET_EXIT], p: [PLATE], "=": [6], "!": [7], m: [8], s: [9], u: [10], "~": [WATER], "^": [12], ">": [13], v: [14], "<": [15],
  C: [1, 0], M: [1, 1], W: [1, 2], w: [WATER, 2], B: [1, 3], "/": [1, 4], N: [1, 5], "|": [1, 7], "-": [1, 8], I: [1, 9], H: [1, 10], O: [1, BOULDER], P: [PLATE, BOULDER], o: [WATER, BOULDER], q: [WATER, BOULDER], R: [WATER, 12],
};
const FLOOR_LETTERS = {
  0: "_", 1: ".", 2: "#", 3: "@", 4: "X", [SECRET_EXIT]: "Z", [PLATE]: "p", 6: "=", 7: "!", 8: "m", 9: "s", 10: "u", [WATER]: "~", 12: "^", 13: ">", 14: "v", 15: "<",
};
const THING_LETTERS = { 0: "C", 1: "M", 2: "W", 3: "B", 4: "/", 5: "N", 7: "|", 8: "-", 9: "I", 10: "H", 12: "R" };
const COLOURS = ["gold", "emerald", "violet", "crimson"], WAYS = ["north", "east", "south", "west"];

const SIDES_BY_NAME = { left: LEFT_FLAP, right: RIGHT_FLAP, top: TOP_FLAP, bottom: BOTTOM_FLAP };
const SIDE_NAMES = { [LEFT_FLAP]: "left", [RIGHT_FLAP]: "right", [TOP_FLAP]: "top", [BOTTOM_FLAP]: "bottom" };

/** A draft from a drawing: { title, front, lands, fold: { side, back, lands }, fold_b?: { side, back, lands }, lamps: [{ at, colour, way, loose, back, back_b }], bolted: [[col, row]] }. */
export function fromDrawing({ title, front, lands, fold, fold_b: foldB, lamps = [], bolted = [] }) {
  const width = front[0].length, height = front.length, draft = blank(width, height, title);
  const lay = (rows, painted, firstCol, firstRow, layer) => {
    rows.forEach((line, r) => [...line].forEach((letter, c) => {
      const seen = LETTERS[letter], col = firstCol + c, row = firstRow + r, at = row * width + col;
      if (!seen || line.length !== rows[0].length) throw new Error(`${title}: row ${row + 1} can not be read: "${line}"`);
      const [floor, kind] = seen;
      const targetF = layer === 2 ? draft.backBFloors : layer === 1 ? draft.backFloors : draft.floors;
      const targetB = layer === 2 ? draft.backBBiomes : layer === 1 ? draft.backBiomes : draft.biomes;
      targetF[at] = floor;
      targetB[at] = Number(typeof painted === "number" ? painted : painted[r][c]);
      if (kind !== undefined) draft.things.push({ kind, col, row, back: layer === 1, backB: layer === 2, fixed: letter === "o", colour: 0, dir: 0 });
    }));
  };
  const layFlap = (spec, layer) => {
    const mode = SIDES_BY_NAME[spec.side];
    if (!mode) throw new Error(`${title}: unknown fold side "${spec.side}"`);
    const isVert = mode === TOP_FLAP || mode === BOTTOM_FLAP;
    const size = isVert ? spec.back.length : spec.back[0].length;
    if (isVert && spec.back[0].length !== width) throw new Error(`${title}: expected ${width} columns in ${spec.side} flap`);
    if (!isVert && spec.back.length !== height) throw new Error(`${title}: ${spec.back.length} rows are drawn, and ${height} were expected`);
    if (layer === 2) { draft.foldBMode = mode; draft.foldBFlap = size; } else { draft.foldMode = mode; draft.flap = size; }
    const firstCol = mode === LEFT_FLAP ? size : mode === RIGHT_FLAP ? width - size * 2 : 0;
    const firstRow = mode === TOP_FLAP ? size : mode === BOTTOM_FLAP ? height - size * 2 : 0;
    lay(spec.back, spec.lands, firstCol, firstRow, layer);
  };
  if (front.length !== height) throw new Error(`${title}: ${front.length} rows are drawn, and ${height} were expected`);
  lay(front, lands, 0, 0, 0);
  if (fold) layFlap(fold, 1);
  if (foldB) layFlap(foldB, 2);
  for (const { at: [col, row], colour, way, loose = false, back = false, back_b: backB = false } of lamps) {
    draft.things.push({ kind: EMITTER, col, row, back, backB, fixed: !loose, colour: COLOURS.indexOf(colour), dir: WAYS.indexOf(way) });
  }
  for (const [col, row] of bolted) draft.things.find((thing) => thing.col === col && thing.row === row && !thing.back && !thing.backB).fixed = true;
  draft.things.sort((a, b) => (a.kind > LAST_COMPANION) - (b.kind > LAST_COMPANION) || (a.kind <= LAST_COMPANION ? a.kind - b.kind : 0));
  return draft;
}

/** Converts a Studio draft into the exact worlds/constellation_XX JSON drawing schema. Round-trips byte-identically through fromDrawing + writeRoom. */
export function toDrawing(draft, meta = {}) {
  const { width, height, foldMode, flap, foldBMode = NO_FOLD, foldBFlap = 0, floors, biomes, backFloors, backBiomes, backBFloors = [], backBBiomes = [], things } = draft;
  const lamps = [];
  const bolted = [];
  const byCell = new Map();
  for (const t of things) {
    if (t.kind === EMITTER) {
      const lamp = { at: [t.col, t.row], colour: COLOURS[t.colour & 3], way: WAYS[t.dir & 3] };
      if (!t.fixed) lamp.loose = true;
      if (t.back) lamp.back = true;
      if (t.backB) lamp.back_b = true;
      lamps.push(lamp);
      continue;
    }
    byCell.set(`${t.backB ? "c" : t.back ? "b" : "f"}:${t.row}:${t.col}`, t);
  }
  const cellChar = (floor, thing) => {
    if (!thing) return FLOOR_LETTERS[floor] ?? "_";
    if (thing.kind === 2 && floor === WATER) return "w";
    if (thing.kind === BOULDER) {
      if (floor === WATER) return thing.fixed ? "o" : "q";
      if (floor === PLATE) return "P";
      return "O";
    }
    if (!thing.back && !thing.backB && thing.fixed && thing.kind > LAST_COMPANION) bolted.push([thing.col, thing.row]);
    return THING_LETTERS[thing.kind] ?? FLOOR_LETTERS[floor] ?? ".";
  };
  const encodeFlap = (mode, size, fArr, bArr, tag) => {
    const isVert = mode === TOP_FLAP || mode === BOTTOM_FLAP;
    const r0 = mode === TOP_FLAP ? size : mode === BOTTOM_FLAP ? height - size * 2 : 0;
    const r1 = isVert ? r0 + size : height;
    const c0 = mode === LEFT_FLAP ? size : mode === RIGHT_FLAP ? width - size * 2 : 0;
    const c1 = isVert ? width : c0 + size;
    const back = [], blands = [];
    for (let row = r0; row < r1; row++) {
      let f = "", l = "";
      for (let col = c0; col < c1; col++) {
        const idx = row * width + col;
        f += cellChar(fArr[idx], byCell.get(`${tag}:${row}:${col}`));
        l += String(bArr[idx] ?? 0);
      }
      back.push(f);
      blands.push(l);
    }
    return { side: SIDE_NAMES[mode], back, lands: blands };
  };
  const front = [];
  const lands = [];
  for (let row = 0; row < height; row++) {
    let f = "";
    let l = "";
    for (let col = 0; col < width; col++) {
      const idx = row * width + col;
      f += cellChar(floors[idx], byCell.get(`f:${row}:${col}`));
      l += String(biomes[idx] ?? 0);
    }
    front.push(f);
    lands.push(l);
  }
  const out = {};
  if (meta.numeral) out.numeral = meta.numeral;
  if (meta.slot !== undefined) out.slot = meta.slot;
  out.title = draft.title;
  if (meta.sanctuary) out.sanctuary = meta.sanctuary;
  if (meta.epiphany) out.epiphany = meta.epiphany;
  if (meta.idea) out.idea = meta.idea;
  out.front = front;
  out.lands = lands;
  if (foldMode) out.fold = encodeFlap(foldMode, flap, backFloors, backBiomes, "b");
  if (foldBMode) out.fold_b = encodeFlap(foldBMode, foldBFlap, backBFloors, backBBiomes, "c");
  if (lamps.length) out.lamps = lamps;
  if (bolted.length) out.bolted = bolted;
  if (Array.isArray(meta.ablations) && meta.ablations.length) out.ablations = meta.ablations;
  if (meta.star) out.star = meta.star;
  if (meta.allowed_dead_ends) {
    out.allowed_dead_ends = meta.allowed_dead_ends;
    if (meta.dead_end_note) out.dead_end_note = meta.dead_end_note;
  }
  return out;
}
