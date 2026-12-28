// Rooms and packs as files. This only lays bytes in a row, for the Studio and for tools/build_pack.mjs: what a room may be, and whether a file is any good, is
// for Blood to say (`inspect` in core/folded_format.blood, `read_pack` in core/folded_pack.blood).
//
// A draft is { title, width, height, foldMode, flap, floors, biomes, backFloors, backBiomes, things }. The four lists have a number for each cell, row by row.
// The back of the flap is where it comes to lie once folded, and 0 everywhere else. A thing is { kind, col, row, back, fixed, colour, dir }.

export const MOST_TITLE = 40, MOST_THINGS = 16;
export const NO_FOLD = 0, LEFT_FLAP = 1, RIGHT_FLAP = 2;
export const SECRET_EXIT = 16;
const PLATE = 5, WATER = 11, EMITTER = 6, BOULDER = 11, FIXED = 16, BACK = 32, LAST_COMPANION = 2, LAST_FLOOR_V1 = 11, LAST_KIND_V1 = 6;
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

/** The first column that the flap lands on. */
export const landing = ({ foldMode, flap, width }) => (foldMode === LEFT_FLAP ? flap : width - flap * 2);
export const onFlap = ({ foldMode, flap, width }, col) => (foldMode === LEFT_FLAP ? col < flap : foldMode === RIGHT_FLAP && col >= width - flap);
export const onLanding = (draft, col) => draft.foldMode !== NO_FOLD && col >= landing(draft) && col < landing(draft) + draft.flap;

export function blank(width, height, title = "") {
  const empty = () => new Array(width * height).fill(0);
  return { title, width, height, foldMode: NO_FOLD, flap: 0, floors: empty(), biomes: empty(), backFloors: empty(), backBiomes: empty(), things: [] };
}

/** The file of a draft. It is always written in the oldest version that can hold it. */
export function writeRoom(draft) {
  const { title, width, height, foldMode, flap, floors, biomes, backFloors, backBiomes } = draft, name = words.encode(title), cells = [], under = [];
  for (let i = 0; i < width * height; i++) cells.push(cellByte(floors[i], biomes[i]));
  if (foldMode) for (let row = 0; row < height; row++) for (let i = 0; i < flap; i++) { const at = row * width + landing(draft) + i; under.push(cellByte(backFloors[at], backBiomes[at])); }
  // Companions first, in their own order, then everything else as it was put there.
  const things = [...draft.things].map((thing, i) => ({ ...thing, i })).sort((a, b) => Math.min(a.kind, 3) - Math.min(b.kind, 3) || a.i - b.i);
  const newest = [...cells, ...under].some((cell) => cell >= 64), newer = [...cells, ...under].some((cell) => cell % 16 > LAST_FLOOR_V1) || things.some(({ kind }) => kind > LAST_KIND_V1);
  const bytes = [70, 79, 76, 68, newest ? 3 : newer ? 2 : 1, width, height, foldMode, flap, name.length, things.length, ...cells, ...under];
  for (const { kind, col, row, back, fixed, colour = 0, dir = 0 } of things) {
    bytes.push(kind + (fixed ? FIXED : 0) + (back ? BACK : 0), row * 16 + col);
    if (kind === EMITTER) bytes.push(colour + dir * 4);
  }
  bytes.push(...name);
  return Uint8Array.from([...bytes, ...seal(bytes)]);
}

/** A draft from a file that Blood has found to be good. */
export function readRoom(bytes) {
  const [, , , , , width, height, foldMode, flap, long, count] = bytes, draft = { ...blank(width, height), foldMode, flap };
  let at = 11;
  for (let i = 0; i < width * height; i++, at++) [draft.floors[i], draft.biomes[i]] = [floorIn(bytes[at]), biomeIn(bytes[at])];
  if (foldMode) for (let row = 0; row < height; row++) for (let i = 0; i < flap; i++, at++) { const cell = row * width + landing(draft) + i; [draft.backFloors[cell], draft.backBiomes[cell]] = [floorIn(bytes[at]), biomeIn(bytes[at])]; }
  for (let i = 0; i < count; i++) {
    const kind = bytes[at] & 15, flags = bytes[at++], cell = bytes[at++], look = kind === EMITTER ? bytes[at++] : 0;
    draft.things.push({ kind, col: cell & 15, row: cell >> 4, back: flags >= BACK, fixed: (flags & FIXED) !== 0, colour: look & 3, dir: look >> 2 });
  }
  draft.title = text.decode(bytes.subarray(at, at + long));
  return draft;
}

/** A pack: `rooms` are { slot, file }, and `stars` { col, row, slot, land, sheet? }. */
export function writePack(title, rooms, stars = []) {
  const name = words.encode(title), two = (n) => [n & 255, n >> 8];
  // Stars that share a cell use version 2; packs with any star on sheet > 0 use version 3 (6 bytes per star).
  const multisheet = stars.some(({ sheet = 0 }) => sheet > 0);
  const clusters = new Set(stars.map(({ col, row, sheet = 0 }) => `${sheet}:${row}:${col}`)).size < stars.length;
  const bytes = [80, 65, 67, 75, multisheet ? 3 : clusters ? 2 : 1, name.length, ...two(rooms.length), ...two(stars.length), ...name];
  for (const { slot, file } of rooms) bytes.push(...two(slot), ...two(file.length), ...file);
  for (const { col, row, slot, land, sheet = 0 } of stars) {
    bytes.push(col, row, ...two(slot), land);
    if (multisheet) bytes.push(sheet);
  }
  return Uint8Array.from([...bytes, ...seal(bytes)]);
}

/** The title of a pack that Blood has found to be good, its rooms as { slot, file }, and its stars as { col, row, slot, land, sheet }. */
export function readPack(bytes) {
  const two = (at) => bytes[at] + bytes[at + 1] * 256, rooms = [], multisheet = bytes[4] === 3, starSize = multisheet ? 6 : 5;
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

export const ALL_LAWS_MASK = 262143;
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
};

/** Returns the list of ablation law keys relevant to the mechanics actually present in a draft. */
export function detectMechanics(draft) {
  const keys = [];
  const hasFloor = (f) => draft.floors.includes(f) || (draft.foldMode && draft.backFloors.includes(f));
  const hasThing = (k, pred = () => true) => draft.things.some((t) => t.kind === k && pred(t));
  if (draft.foldMode) {
    keys.push("fold", "papering");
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

/** A draft from a drawing: { title, front, lands, fold: { side, back, lands }, lamps: [{ at, colour, way, loose, back }], bolted: [[col, row]] }. */
export function fromDrawing({ title, front, lands, fold, lamps = [], bolted = [] }) {
  const width = front[0].length, height = front.length, draft = blank(width, height, title);
  const lay = (rows, painted, first, back) => {
    if (rows.length !== height) throw new Error(`${title}: ${rows.length} rows are drawn, and ${height} were expected`);
    rows.forEach((line, row) => [...line].forEach((letter, i) => {
      const seen = LETTERS[letter], col = first + i, at = row * width + col;
      if (!seen || line.length !== rows[0].length) throw new Error(`${title}: row ${row + 1} can not be read: "${line}"`);
      const [floor, kind] = seen;
      draft[back ? "backFloors" : "floors"][at] = floor;
      draft[back ? "backBiomes" : "biomes"][at] = Number(typeof painted === "number" ? painted : painted[row][i]);
      if (kind !== undefined) draft.things.push({ kind, col, row, back, fixed: letter === "o", colour: 0, dir: 0 });
    }));
  };
  lay(front, lands, 0, false);
  if (fold) {
    Object.assign(draft, { foldMode: fold.side === "left" ? LEFT_FLAP : RIGHT_FLAP, flap: fold.back[0].length });
    lay(fold.back, fold.lands, landing(draft), true);
  }
  for (const { at: [col, row], colour, way, loose = false, back = false } of lamps) draft.things.push({ kind: EMITTER, col, row, back, fixed: !loose, colour: COLOURS.indexOf(colour), dir: WAYS.indexOf(way) });
  for (const [col, row] of bolted) draft.things.find((thing) => thing.col === col && thing.row === row && !thing.back).fixed = true;
  draft.things.sort((a, b) => (a.kind > LAST_COMPANION) - (b.kind > LAST_COMPANION) || (a.kind <= LAST_COMPANION ? a.kind - b.kind : 0));
  return draft;
}

/** Converts a Studio draft into the exact worlds/constellation_XX JSON drawing schema. Round-trips byte-identically through fromDrawing + writeRoom. */
export function toDrawing(draft, meta = {}) {
  const { width, height, foldMode, flap, floors, biomes, backFloors, backBiomes, things } = draft;
  const lamps = [];
  const bolted = [];
  const byCell = new Map();
  for (const t of things) {
    if (t.kind === EMITTER) {
      const lamp = { at: [t.col, t.row], colour: COLOURS[t.colour & 3], way: WAYS[t.dir & 3] };
      if (!t.fixed) lamp.loose = true;
      if (t.back) lamp.back = true;
      lamps.push(lamp);
      continue;
    }
    byCell.set(`${t.back ? "b" : "f"}:${t.row}:${t.col}`, t);
  }
  const cellChar = (floor, thing) => {
    if (!thing) return FLOOR_LETTERS[floor] ?? "_";
    if (thing.kind === 2 && floor === WATER) return "w";
    if (thing.kind === BOULDER) {
      if (floor === WATER) return thing.fixed ? "o" : "q";
      if (floor === PLATE) return "P";
      return "O";
    }
    if (!thing.back && thing.fixed && thing.kind > LAST_COMPANION) bolted.push([thing.col, thing.row]);
    return THING_LETTERS[thing.kind] ?? FLOOR_LETTERS[floor] ?? ".";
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
  if (foldMode) {
    const start = landing(draft);
    const back = [];
    const blands = [];
    for (let row = 0; row < height; row++) {
      let f = "";
      let l = "";
      for (let i = 0; i < flap; i++) {
        const col = start + i;
        const idx = row * width + col;
        f += cellChar(backFloors[idx], byCell.get(`b:${row}:${col}`));
        l += String(backBiomes[idx] ?? 0);
      }
      back.push(f);
      blands.push(l);
    }
    out.fold = { side: foldMode === LEFT_FLAP ? "left" : "right", back, lands: blands };
  }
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
