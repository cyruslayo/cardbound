// One room in play: what is asked of Blood, what is drawn, and what a finger means. The game and the Studio both play rooms with this, so that a room
// behaves the same wherever it is tried. What stands round the picture belongs to whoever holds this.

import { DEEDS } from "./audio.js";
import { biomeIn, floorIn, onEdgeFlap, onEdgeLanding } from "./fold_file.js";
import { Feel, PARS } from "./feel.js";
import { apply } from "./gl_math.js";

export const UNDO = 5, RESET = 6, FOLD = 7, REFLECT = 8, CYCLE = 9, CHOOSE = 10, FOLD_B = 13;
export const KEYS = { w: 1, arrowup: 1, d: 2, arrowright: 2, s: 3, arrowdown: 3, a: 4, arrowleft: 4, z: UNDO, backspace: UNDO, r: RESET, f: FOLD, " ": FOLD, g: FOLD_B, e: REFLECT, tab: CYCLE, 1: 10, 2: 11, 3: 12 };
export const CAST = [{ name: "Vesper", ring: "#c8922e" }, { name: "Iron Mason", ring: "#d9601a" }, { name: "Glass Wraith", ring: "#1593a8" }];
/** What asking a mirror would do, by what `folded_read_shores` calls it. */
export const ASKING = ["", "Reflect", "Call Echo", "Release Echo"];
/** What a turn may set going by itself. Whatever visibly follows from it is added to that, and from the second on it rings. */
const CAUSES = [DEEDS.HEAVE, DEEDS.LAUNCH, DEEDS.SAIL, DEEDS.FOLD, DEEDS.PHASE, DEEDS.REFLECT, DEEDS.SPLASH, DEEDS.ECHO], FOLLOWS = new Set(["plate", "land", "brake", "dredge", "gilded", "crimson", "umbral", "mist"]), OPENS = new Set(["gilded", "crimson", "umbral"]);
const PEAL = 90, WAYS = [null, [0, -1], [1, 0], [0, 1], [-1, 0]];
const LANDS = ["Paper Citadel", "Prism Canyons", "Mirror Archipelago", "Tiderunner Shoals"];
const STATE_FLOATS = 706, SHORE_FLOATS = 16, BYTES = 4096;
/** How long a step takes, the last share of it in which a key held down already counts for the next one, and how much quicker the picture takes a move back. */
const GAIT = 220, EARLY = 0.45, BACK = 110 / 90;
/** How far round the camera stands where a mirror faces left and right, so that its glass can be looked into. Less on a phone, where width is dear. */
const ASIDE = -17, ASIDE_NARROW = -10, DEGREE = Math.PI / 180;
/** How far a finger may wobble in a tap, and how close to a companion one has to land, in pixels of the page. */
export const WOBBLE = 10, NEAR = 30;

/** Starts Blood, and lends it memory: `alloc` for good, and `give` for the length of one call. */
/** Asks for a file again, a few times and a little later each time, if the connection itself fails: a small local server turns some away when many are asked for at once. What the server did answer, it is not asked again. */
export async function insist(ask, waits = [200, 500, 1200, 2500]) {
  for (const wait of waits) {
    try { return await ask(); } catch (error) { if (!(error instanceof TypeError)) throw error; }
    await new Promise((done) => setTimeout(done, wait * (0.8 + Math.random() * 0.4)));
  }
  return ask();
}
/** A room pack's bytes, or null if there is none to be had. */
export const fetchPack = (name, version) => insist(async () => {
  const response = await fetch(`./packs/${name}.foldpack${version}`);
  return response.ok ? new Uint8Array(await response.arrayBuffer()) : null;
}).catch(() => null);

export async function wakeBlood(url = "./cardbound.wasm") {
  const [response, body] = await insist(async () => { const got = await fetch(url, { cache: "no-store" }); return [got, await got.arrayBuffer()]; });
  if (!response.ok) throw new Error(`HTTP ${response.status} loading cardbound.wasm`);
  const blood = (await WebAssembly.instantiate(body, {})).instance.exports;
  blood.__wasm_call_ctors?.();
  const alloc = (bytes) => {
    const pointer = blood.blood_alloc(bytes, 16) >>> 0;
    if (pointer === 0) throw new Error("blood_alloc failed");
    return pointer;
  };
  /** Calls `use` with where the bytes lie and how many they are. */
  const give = (bytes, use) => {
    const size = Math.max(bytes.length, 1), pointer = alloc(size);
    try {
      new Uint8Array(blood.memory.buffer, pointer, bytes.length).set(bytes);
      return use(pointer, bytes.length);
    } finally {
      blood.blood_free(pointer, size);
    }
  };
  return { blood, alloc, give };
}

/** Rooms as text for a link. Blood says what is good, and these only carry bytes to it. */
export function codes({ blood, alloc, give }) {
  const out = alloc(BYTES), taken = (long) => new Uint8Array(blood.memory.buffer, out, long).slice();
  return {
    /** The code of a room's file, or "" if there is anything wrong with it. */
    write: (file) => new TextDecoder().decode(taken(give(file, (at, long) => blood.folded_write_code(at, long, out, BYTES)))),
    /** The file of a code, or null if it is no code of a good room. */
    read(code) {
      const letters = new TextEncoder().encode(code);
      if (!letters.length || letters.length > BYTES) return null;
      const long = give(letters, (at, count) => blood.folded_read_code(at, count, out, BYTES));
      return long ? taken(long) : null;
    },
    /** What the address of this page carries: undefined if no room, null if a damaged one, and else its file. */
    fromHash(hash) {
      const found = /^#room=(.*)$/s.exec(hash);
      if (!found) return undefined;
      let code = found[1];
      try { code = decodeURIComponent(code); } catch { /* Then it is no code either, and Blood says so. */ }
      return this.read(code.trim());
    },
  };
}

/** The name of the lands that a room lies in. */
export const nameLands = (lands) => (lands.length > 3 ? "Four Lands" : lands.length > 1 ? lands.map((land) => LANDS[land]?.split(" ")[1]).join(" × ") : LANDS[lands[0]] ?? "Uncharted");

/** Explains why a hinged room refused to fold, matching core/folded_rules.blood Room.turn_flap / turn_flap_b. */
export function foldBlockReason(room, state, which = "A") {
  const isB = which === "B";
  const mode = isB ? room?.foldBMode : room?.foldMode;
  if (!mode) return null;
  const size = isB ? room.foldBFlap : room.flap;
  const fs = state[1] | 0;
  if ((!isB && fs === 3) || (isB && fs === 4)) return "Unfold the upper flap first.";
  const folded = isB ? (fs === 2 || fs === 3 || fs === 4) : (fs === 1 || fs === 3 || fs === 4);
  const pins = (col, row) => onEdgeLanding(mode, size, room.width, room.height, col, row) || (!folded && onEdgeFlap(mode, size, room.width, room.height, col, row));
  for (let i = 0; i < 3; i++) {
    if (state[16 + i * 6] === 1 && pins(Math.round(state[17 + i * 6]), Math.round(state[18 + i * 6]))) {
      return isB ? "Step clear of the indigo flap to fold." : "Step clear of the hinged paper to fold.";
    }
  }
  const count = Math.min(16, state[11] | 0);
  for (let i = 0; i < count; i++) {
    const at = 34 + i * 6, flags = state[at + 4] | 0;
    if ((flags & 10) === 0 && pins(Math.round(state[at + 1]), Math.round(state[at + 2]))) {
      return isB ? "Something blocks the indigo flap from folding." : "Something blocks the paper from folding.";
    }
  }
  return isB ? "The indigo crease cannot turn right now." : "The crease cannot turn right now.";
}

export class RoomPlay {
  route = [];
  room = null;
  lands = [];
  /** How the room was won: 0 not yet, 1 its star is awake, 2 its Ancient Obelisk is claimed. */
  get winKind() { return this.blood.folded_win_kind(this.game); }
  /** Whether there is a Standing Mirror about, whose button needs its place. */
  mirrored = false;
  /** Optional callback fired on non-zero room turn events (disabled in Studio). */
  onTurn = null;
  /** Optional callback fired with a reason string when a fold is refused by Room.turn_flap. */
  onBlockedFold = null;
  renderer = null;
  #floats;
  #tides;
  #bytes;
  #before = null;
  #litSnap = null;
  #lastBlockedFold = 0;
  #lastFoldWhich = "A";
  /** How the picture answers. It never keeps a key from Blood. */
  feel = new Feel();
  /** What Blood said to each thing it was asked, one by one, so that two in one frame are not taken for one. */
  #said = [];
  /** A key held down that has asked for the next step a little early, and how long this one has been under way. */
  #next = 0;
  #under = 0;
  #backing = false;
  /** How many things have followed from this turn, the one that waits for its first frame, and the chimes still to come. */
  chain = 0;
  #turn = null;
  #peals = [];
  #action = 0;
  /** How much time passed in the picture, if Blood was told of any. */
  #passed = null;

  constructor({ blood, alloc, give, foley, camera, canvas }) {
    Object.assign(this, { blood, give, foley, camera, canvas, game: blood.folded_init(0n) });
    [this.#floats, this.#tides, this.#bytes] = [alloc(STATE_FLOATS * 4), alloc(SHORE_FLOATS * 4), alloc(BYTES)];
    camera.limits = { diorama: 47 * DEGREE, overhead: 88 * DEGREE, yaw: 40 * DEGREE, lowest: 20 * DEGREE, highest: 84 * DEGREE, reach: 120 };
    camera.pitch = camera.limits.diorama;
  }

  // Views are made fresh each time: older ones break if WebAssembly memory grows.
  readState() {
    this.blood.folded_read_state(this.game, this.#floats, STATE_FLOATS);
    return new Float32Array(this.blood.memory.buffer, this.#floats, STATE_FLOATS);
  }
  readShores() {
    this.blood.folded_read_shores(this.game, this.#tides, SHORE_FLOATS);
    return new Float32Array(this.blood.memory.buffer, this.#tides, SHORE_FLOATS);
  }
  #read(long) { return new Uint8Array(this.blood.memory.buffer, this.#bytes, long).slice(); }
  #readRoom() {
    const data = this.#read(this.blood.folded_read_room(this.game, this.#bytes, BYTES)), [width, height, foldMode, flap] = data, area = width * height;
    const hasB = data.length >= 6 + area * 3;
    return {
      width, height, foldMode, flap,
      floors: data.subarray(4, 4 + area),
      backs: data.subarray(4 + area, 4 + area * 2),
      foldBMode: hasB ? data[4 + area * 2] : 0,
      foldBFlap: hasB ? data[5 + area * 2] : 0,
      backsB: hasB ? data.subarray(6 + area * 2, 6 + area * 3) : null,
    };
  }
  get title() { return new TextDecoder().decode(this.#read(this.blood.folded_read_title(this.game, this.#bytes, BYTES))); }
  /** The file of any room that Blood knows by a number, or null. */
  file(id) { const long = this.blood.folded_slot_file(this.game, id, this.#bytes, BYTES); return long ? this.#read(long) : null; }

  /** Deals a room by its number, or from the bytes of any FOLD file. Returns whether there was one, and changes nothing if not. */
  open(id) { return this.blood.folded_open_room(this.game, id) === 1; }
  deal(file) { return this.give(file, (at, long) => this.blood.folded_load_binary(this.game, at, long)) === 1; }

  /** Lays out a room that is still being drawn, as it is before anything moves. */
  sketch(file, folded) { return this.give(file, (at, long) => this.blood.folded_load_draft(this.game, at, long, folded ? 1 : 0)) === 1; }

  /** Puts whatever room Blood holds on the screen. With `keep` it is the last one with something altered, and nobody looks away from it. */
  show(keep = false, envContext = null) {
    const state = this.readState(), room = (this.room = this.#readRoom());
    this.renderer.load(room, keep, envContext);
    const kinds = Array.from({ length: state[11] }, (_, i) => state[34 + i * 6]);
    this.mirrored = kinds.some((kind) => kind >= 7 && kind <= 10);
    this.camera.home = kinds.some((kind) => kind === 7 || kind === 9) ? (this.canvas.clientWidth < 760 ? ASIDE_NARROW : ASIDE) * DEGREE : 0;
    if (!keep) this.camera.look(this.camera.overhead);
    this.lands = [...new Set([...room.floors, ...room.backs, ...(room.backsB ?? [])].filter((cell) => floorIn(cell)).map(biomeIn))].sort();
    // The trees of the Archipelago lean out past its edge.
    this.camera.reach = [room.width / 2 + (this.lands.includes(2) ? 0.35 : 0), room.height / 2];
    this.#before = null;
    this.#litSnap = this.#snapshotLit(state, room);
    this.#lastBlockedFold = 0;
    this.#said = [];
    this.#backing = false;
    this.chain = 0;
    this.#turn = null;
    this.#peals = [];
    this.feel.rest();
    this.halt();
  }

  #snapshotLit(state, room = this.room) {
    if (!room) return null;
    const snap = new Uint8Array(room.width * room.height);
    for (let row = 0; row < room.height; row++) {
      for (let col = 0; col < room.width; col++) {
        snap[row * room.width + col] = state[514 + row * 16 + col] & 15;
      }
    }
    return snap;
  }

  #captureBefore() {
    this.#before = { state: this.readState().slice(), shores: this.readShores().slice() };
  }

  #newlyIlluminated(after, room = this.room) {
    if (!room) return false;
    const prev = this.#litSnap;
    const next = this.#snapshotLit(after, room);
    this.#litSnap = next;
    if (!prev) return false;
    const mirrors = new Set();
    const propsCount = Math.min(16, after[11] | 0);
    for (let i = 0; i < propsCount; i++) {
      const at = 34 + i * 6, kind = after[at] | 0, flags = after[at + 4] | 0;
      if ((flags & 4) && (kind === 4 || kind === 5 || (kind >= 7 && kind <= 10))) {
        mirrors.add((Math.round(after[at + 2]) * room.width) + Math.round(after[at + 1]));
      }
    }
    const folded = after[13] === 1;
    for (let row = 0; row < room.height; row++) {
      for (let col = 0; col < room.width; col++) {
        const idx = row * room.width + col;
        const gained = (next[idx] & ~prev[idx]) !== 0;
        if (!gained) continue;
        const back = folded && room.backs ? floorIn(room.backs[idx]) : 0;
        const f = back || floorIn(room.floors[idx]);
        if (f === 2 || f === 6 || f === 7 || f === 9 || f === 10 || mirrors.has(idx)) return true;
      }
    }
    return false;
  }

  halt() {
    this.route = [];
    this.#next = 0;
    this.renderer.stage.target = null;
  }

  send(action) {
    if (action === FOLD) this.#lastFoldWhich = "A";
    else if (action === FOLD_B) this.#lastFoldWhich = "B";
    this.halt();
    this.foley.unlock();
    this.#ask(action);
  }

  #ask(action) {
    this.#captureBefore();
    this.#action = action;
    const { stage } = this.renderer, back = action === UNDO || action === RESET;
    this.blood.folded_input(this.game, action);
    this.#hear();
    stage.hush = back;
    this.#backing = action === UNDO;
    // Taken back in the middle of a step, everything goes back from where it was seen.
    if (this.#backing && this.#before.state[10]) stage.slide(this.#before.state, this.readState());
  }

  #hear() {
    const events = this.blood.folded_take_events(this.game);
    if (events) this.#said.push({ events, before: this.#before, action: this.#action });
  }

  /** How many stones stood in a row in front of the Iron Mason. */
  #stones({ state }, action) {
    const way = WAYS[action], at = [state[17 + state[2] * 6], state[18 + state[2] * 6]].map(Math.round);
    let count = 0;
    if (way) for (;;) {
      at[0] += way[0];
      at[1] += way[1];
      let found = false;
      for (let i = 0; i < Math.min(state[11], 16); i++) if (Math.round(state[35 + i * 6]) === at[0] && Math.round(state[36 + i * 6]) === at[1] && !(state[38 + i * 6] & 1)) found = true;
      if (!found) return Math.max(count, 1);
      count++;
    }
    return 1;
  }

  /** The island tells of something that is seen to land, open or strike. */
  #felt = (what, x, z, hard) => {
    const { foley } = this;
    if (what === "flapA" || what === "flapB") { if (hard > 1) foley.thud("stack"); return; }
    if (what === "plate" || what === "land" || what === "brake" || what === "dredge") foley.thud(what, hard);
    if (OPENS.has(what)) foley.warm();
    if (!FOLLOWS.has(what)) return;
    this.chain++;
    if (this.chain < 2) return;
    // The first one is heard only now, as it takes two to make a chain.
    if (this.chain === 2) this.#peals.push({ step: 1 });
    this.#peals.push({ step: this.chain, x, z });
  };
  #wait = 0;
  #ring(ms) {
    this.#wait = Math.max(this.#wait - ms, 0);
    if (!this.#peals.length || this.#wait > 0) return;
    const { step, x, z } = this.#peals.shift();
    this.#wait = PEAL;
    this.foley.chain(step);
    if (x !== undefined) this.renderer.stage.resonate(step, x, z);
  }

  /** The fewest moves that this room can be done in, or 0 for one that is not of the Atlas. */
  get par() { return PARS[this.readState()[12]] ?? 0; }
  /** The room is won, and the island shows it. Returns whether that took no more moves than it has to. */
  crown(par = this.par) {
    const state = this.readState(), secret = this.winKind === 2, mastered = !secret && par > 0 && state[3] <= par;
    this.renderer.stage.crown(state, { mastered, secret, chain: this.chain });
    if (mastered) this.foley.mastered();
    this.foley.setDeep(false);
    return mastered;
  }

  /** Answers a key that is in KEYS. One held down goes on once the last step is over, but folds and switches only once. */
  press(action, repeated) {
    if (!repeated) return this.send(action);
    if (action > UNDO) return;
    if (!this.readState()[10]) this.send(action);
    else if (action === UNDO || this.#under >= GAIT * (1 - EARLY)) this.#next = action;
  }
  /** The key was let go: what it asked for early, but has not had yet, is not wanted any more. */
  release(action = this.#next) { if (this.#next === action) this.#next = 0; }

  /** What is under a point of the page: a companion, or a cell. */
  pick([x, y]) {
    const state = this.readState(), { camera, room } = this, { stage } = this.renderer, wide = this.canvas.clientWidth, high_ = this.canvas.clientHeight;
    let who = -1, least = NEAR;
    for (let i = 0; i < 3; i++) {
      const spot = stage.spot(state, i);
      if (!spot) continue;
      const [sx, sy] = apply(camera.view, spot), far = Math.hypot((sx + 1) / 2 * wide - x, (1 - sy) / 2 * high_ - y);
      // On a small screen a cell may be narrower than that, and its neighbours have to stay in reach: above all the one behind,
      // whose middle is hardly further from this chest than the companion's own feet.
      const [ex] = apply(camera.view, [spot[0] + 0.5, spot[1], spot[2]]), limit = Math.min(least, Math.max((ex - sx) / 2 * wide * 0.8, 10));
      if (far < limit) [who, least] = [i, far];
    }
    const { col, row, inside: within } = this.cellAt([x, y]), inside = within && stage.island.floorAt(col, row, state[1] === 1) !== 0;
    // The cell somebody stands on is theirs too, down to their feet.
    if (who < 0) who = [0, 1, 2].findIndex((i) => state[16 + i * 6] && Math.round(state[17 + i * 6]) === col && Math.round(state[18 + i * 6]) === row);
    // The silver ghost, and the glass that leads to it, stand taller than their cells.
    const { ghost } = stage, half = stage.island.half;
    const near = ({ col: c, row: r }, high) => {
      const spot = [c - half[0], high, r - half[1]], [sx, sy] = apply(camera.view, spot), [ex] = apply(camera.view, [spot[0] + 0.5, high, spot[2]]);
      return Math.hypot((sx + 1) / 2 * wide - x, (1 - sy) / 2 * high_ - y) < Math.max((ex - sx) / 2 * wide * 0.8, 10);
    };
    const own = 16 + state[2] * 6, beside = ghost && Math.abs(ghost.mirror.col - state[own + 1]) + Math.abs(ghost.mirror.row - state[own + 2]) < 1.5;
    const is = (place) => inside && col === place.col && row === place.row;
    // Right beside a mirror, a tap on it leans on it, as on anything else that can be pushed.
    const across = Boolean(ghost) && (is(ghost) || near(ghost, 0.42) || (!beside && (is(ghost.mirror) || near(ghost.mirror, 0.42))));
    return { who, cell: inside ? { col, row } : null, state, across };
  }

  /** The cell that a point of the page falls on, whatever lies there, and whether that is still part of the room. */
  cellAt([x, y]) {
    const { from, way } = this.camera.screenToWorldRay(x, y, this.canvas.clientWidth, this.canvas.clientHeight), t = -from[1] / way[1], { room } = this;
    const col = Math.round(from[0] + way[0] * t + (room.width - 1) / 2), row = Math.round(from[2] + way[2] * t + (room.height - 1) / 2);
    return { col, row, inside: t > 0 && col >= 0 && row >= 0 && col < room.width && row < room.height };
  }

  /** Taps a point: leads another companion, asks a mirror, or walks. */
  tap(point) {
    this.foley.unlock();
    const { who, cell, state, across } = this.pick(point);
    if (who >= 0 && who !== state[2]) return this.send(CHOOSE + who);
    if (state[5]) return;
    if (across) return this.send(REFLECT);
    if (!cell) return;
    const steps = this.blood.folded_find_walk_path(this.game, cell.col, cell.row, this.#bytes, BYTES);
    if (steps) {
      this.halt();
      this.route = [...this.#read(steps)];
      this.renderer.stage.target = cell;
      return;
    }
    // Right beside whoever has the move, lean on it, to show that it will not give.
    const own = 16 + state[2] * 6, dx = cell.col - Math.round(state[own + 1]), dy = cell.row - Math.round(state[own + 2]);
    if (Math.abs(dx) + Math.abs(dy) === 1) this.send(dx === 1 ? 2 : dx === -1 ? 4 : dy === 1 ? 3 : 1);
    else this.foley.play(DEEDS.BUMP);
  }

  /** Lets time pass, walks on along the route, and returns how things stand then. */
  tick(ms) {
    const { blood, game } = this, own = (this.#passed = this.feel.pass(ms)) * (this.#backing ? BACK : 1);
    // What is handed over again after a blow goes in by itself: Blood takes no more than 50 ms at once.
    blood.folded_tick(game, Math.min(own, ms));
    if (own > ms) blood.folded_tick(game, own - ms);
    this.#hear();
    const said = this.#said, events = said.reduce((all, one) => all | one.events, 0);
    this.#said = [];
    const state = this.readState();
    this.#under = state[10] ? this.#under + own : 0;
    if (!state[10]) this.#backing = false;
    if (events) {
      for (const { events: own_, before, action } of said) {
        this.foley.play(own_, { wraith: state[2] === 2, foldB: this.#lastFoldWhich === "B", stones: own_ & DEEDS.HEAVE ? this.#stones(before, action) : 1, stacked: state[1] >= 3 || before.state[1] >= 3 });
        this.#turn = own_ & (DEEDS.UNDO | DEEDS.RESET) ? 0 : CAUSES.filter((one) => own_ & one).length;
      }
      const litChange = this.#newlyIlluminated(state);
      if (litChange && !(events & (DEEDS.UNDO | DEEDS.RESET | DEEDS.WIN))) this.foley.beamStrike();
      if (events & DEEDS.PINNED) {
        const which = this.#lastFoldWhich;
        if (which === "B" ? this.room?.foldBMode : this.room?.foldMode) {
          this.renderer?.stage?.pulseCrease?.(which);
          const now = performance.now();
          if (now - this.#lastBlockedFold >= 250) {
            this.#lastBlockedFold = now;
            this.onBlockedFold?.(foldBlockReason(this.room, state, which));
          }
        }
      }
      if (this.onTurn) {
        const shores = this.readShores();
        for (const one of said) this.onTurn({ ...one, after: state, shores });
      }
    }
    this.#ring(ms);
    this.foley.setDeep(state[1] >= 3 && !state[5]);
    // A step at a time, and no further once anything out of the ordinary has happened.
    if (events & (DEEDS.LAUNCH | DEEDS.BUMP | DEEDS.REFLECT | DEEDS.SAIL)) this.halt();
    if (this.route.length && !state[10]) {
      this.#ask(this.route.shift());
      this.#under = 0;
      return this.readState();
    }
    if (this.#next && !state[10]) {
      this.send(this.#next);
      this.#under = 0;
      return this.readState();
    }
    if (!this.route.length && this.renderer.stage.target && !state[10]) this.halt();
    return state;
  }

  #framed = "";
  /** Makes the next frame look for the right distance again. */
  reframe() { this.#framed = ""; }
  /** Poses the island as it stands, and draws it on a canvas of the given shape. */
  draw(ms, clock, still, state = this.readState()) {
    const { camera, canvas, renderer, feel } = this, { stage } = renderer, played = this.#passed !== null;
    stage.still = still;
    stage.feel = feel;
    stage.onImpact = this.#felt;
    stage.pose(state, Math.min(this.#passed ?? ms, 100), clock, this.readShores());
    this.#passed = null;
    // What the last turn still brought about in this frame was its own.
    if (this.#turn !== null) { this.chain = this.#turn; this.#turn = null; }
    camera.tick(ms);
    feel.tick(ms, { overhead: camera.overhead, breathe: played });
    camera.corners = stage.corners;
    // Finding the right distance takes a while, and most frames stand where the last one did.
    const framing = [canvas.width / canvas.height, camera.pitch, camera.yaw, camera.zoom, camera.approach, camera.room, camera.aside, camera.reach, camera.corners].join(), moved = framing !== this.#framed;
    if (moved) camera.frame(canvas.width / canvas.height);
    this.#framed = framing;
    renderer.draw(feel.through(camera, canvas.width / canvas.height, camera.overhead), clock);
    return moved;
  }
}

/** Finds how many pixels to draw. High gives up some of its sharpness if frames come late, and takes it back when they have not for a while. */
export class Pace {
  crisp = false;
  /** Whether the whole world is in view. It has far more to fill than a room. */
  wide = false;
  #sharpness = 1;
  #seen = 0;
  #late = 0;
  #smooth = 0;
  #patience = 4;
  constructor(canvas) { this.canvas = canvas; }
  fresh() { this.#sharpness = 1; this.#seen = this.#late = this.#smooth = 0; this.#patience = 4; }
  tick(ms) {
    if (!this.crisp && !document.hidden && ms <= 250) this.#judge(ms);
    this.#resize();
  }
  #judge(ms) {
    this.#seen++;
    if (ms > 1000 / 48) this.#late++;
    if (this.#seen < 45) return;
    const share = this.#late / this.#seen;
    this.#seen = this.#late = 0;
    this.#smooth = share < 0.03 ? this.#smooth + 1 : 0;
    if (share > 0.1 && this.#sharpness > 0.65) this.#sharpness -= 0.1;
    else if (this.#smooth >= this.#patience && this.#sharpness < 0.95) { this.#sharpness += 0.1; this.#smooth = 0; this.#patience *= 2; }
  }
  #resize() {
    // From this width on, Crisp draws a little under one pixel for each of the page's: integrated graphics can not fill more in time.
    const { canvas } = this, dense = window.devicePixelRatio || 1, ratio = this.crisp ? Math.min(dense, 1) * (canvas.clientWidth > 1440 ? (this.wide ? 0.80 : 0.85) : 1) : Math.min(dense, 2) * this.#sharpness;
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio)), height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
  }
}

/** Every model that rooms and the world are made of, by name. */
export async function fetchModels(names, loadGlb, version) {
  return Object.fromEntries((await Promise.all(names.map((name) => insist(() => loadGlb(`./assets/${name}.glb${version}`))))).map((model, i) => [names[i], model]));
}
