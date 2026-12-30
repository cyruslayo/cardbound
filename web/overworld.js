// The shell of the overworld: sends codes and frame times to Blood, reads flat numbers back, and hands them to the renderer. Every rule,
// route and easing is in core/torus_*.blood. What stands round the picture belongs to folded.js.

import { DEEDS } from "./audio.js";
import { Feel } from "./feel.js";
import { apply } from "./gl_math.js";
import { MENDING_LANDMARKS, TorusRenderer, WorldCamera, readWorld } from "./gl_torus.js";

const UNDO = 5, RESET = 6, BRIDGE = 7, REFLECT = 8;
export const WAYS = { w: 1, arrowup: 1, d: 2, arrowright: 2, s: 3, arrowdown: 3, a: 4, arrowleft: 4 };
const STATE = 24, FINALE = 8, BYTES = 1 << 16, FLOATS = 4096;
const STEPS = [null, [0, -1], [1, 0], [0, 1], [-1, 0]];
export const LANDS = ["Paper Citadel", "Prism Canyons", "Mirror Archipelago", "Tiderunner Shoals"];
/** The sanctuary behind the standing mirror lies higher than the sea round it: where it begins, how high it is, for how many steps, and how fast it slopes away. */
const SUMMITS = [{ col: 23, row: 19, high: 0.45, flat: 5, slope: 0.15 }];
const NEAR = 30;
/** What `torus_read_locks` says of a star, as `LOCK_...` in core/torus_game.blood. */
export const LOCK = { NONE: 0, VAULT: 1, GATE: 2, SEA: 3, ARCH: 4, SEAM: 5, SHEET: 6, LOST: 7 };
/** The ways over the sea that take no stars, by the rooms they lead to. All the others lie past the bridge. */
const BY_HAND = { 9: "skip the boulders into the strait", 10: "cross at the Standing Mirror on the pier" };

const wrap = (n, size) => ((n % size) + size) % size;
const pack = (bytes) => btoa(String.fromCharCode(...bytes));
const unpack = (text) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));

export class Overworld {
  camera = new WorldCamera();
  route = [];
  /** The way that a key is held down for, the last one pressed first. */
  held = [];
  /** How the picture answers. It never keeps a key from Blood. */
  feel = new Feel();
  #passed = null;
  #balked = false;
  #slow = false;
  /** How much faster than at a stroll a way from the map is walked. */
  #hurry = 1;
  /** What the stars have opened, and what is locked on each sheet, as last asked. */
  #known = { access: null, locks: [] };

  /** `solved` are the rooms whose stars are awake, `heard` the voices already in the journal, `claimed` the Obelisks, `roomObelisks` the Wave 2 room Obelisks claimed (0..5),
   *  `left` legacy v1 TP base64 (or ignored when `sheetSaves` is provided), `sheetSaves` keyed Save v2 sheets `{ obverse, reverse }`, `activeSheet` `"obverse" | "reverse"`,
   *  and `packs` the constellations whose stars belong on the map. */
  constructor({ blood, alloc, give, packs = [], foley, parts, solved, heard, claimed = [], roomObelisks = 0, left = "", sheetSaves = null, activeSheet = "obverse" }) {
    Object.assign(this, { blood, foley, parts });
    this.handle = blood.torus_init(0n);
    for (const pack of packs) give(pack, (at, long) => blood.torus_bind_pack(this.handle, at, long));
    this.bytes = alloc(BYTES);
    this.floats = alloc(FLOATS * 4);
    this.worlds = [];
    for (const sid of [0, 1]) {
      blood.torus_select_sheet(this.handle, sid);
      this.worlds[sid] = readWorld(this.#read("torus_read_world"));
    }
    blood.torus_select_sheet(this.handle, 0);
    this.world = this.worlds[0];
    for (const room of solved) blood.torus_awaken(this.handle, room);
    const restoreBytes = (sid, b64) => {
      if (!b64) return;
      try {
        const file = unpack(b64);
        new Uint8Array(blood.memory.buffer, this.bytes, file.length).set(file);
        blood.torus_restore_sheet(this.handle, sid, this.bytes, file.length);
      } catch {
        // Not a place that this sheet knows: start at its Spire.
      }
    };
    if (sheetSaves) {
      restoreBytes(0, sheetSaves.obverse?.tp);
      restoreBytes(1, sheetSaves.reverse?.tp);
    } else if (left) {
      restoreBytes(0, left);
    }
    for (const voice of heard) {
      for (const sid of [0, 1]) {
        const conch = this.worlds[sid].conches.findIndex((one) => one.voice === voice);
        if (conch >= 0) {
          blood.torus_select_sheet(this.handle, sid);
          blood.torus_hear(this.handle, conch);
        }
      }
    }
    blood.torus_select_sheet(this.handle, 0);
    for (const stone of claimed) blood.torus_claim(this.handle, stone);
    blood.torus_set_room_obelisks(this.handle, roomObelisks);
    const startSheet = activeSheet === "reverse" ? 1 : 0;
    blood.torus_select_sheet(this.handle, startSheet);
    this.world = this.worlds[startSheet];
    blood.torus_take_events(this.handle);
    this.look();
    this.foley?.setSheet?.(startSheet);
  }

  /** Updates how many of the five Wave 2 room Obelisks are claimed. */
  syncRoomObelisks(count) { this.#forget(); return this.blood.torus_set_room_obelisks(this.handle, count); }

  /** Makes everything that lives on the graphics card. Also called when it was lost. */
  furnish(kit) {
    this.renderer = new TorusRenderer(kit, this.parts, this.world, this.activeSheet === 0 ? SUMMITS : []);
    if (this.activeSheet !== 0) this.renderer.swapSheet(this.activeSheet, this.world, []);
    this.#slow = false;
  }

  #read(name) { const long = this.blood[name](this.handle, this.bytes, BYTES); return new Uint8Array(this.blood.memory.buffer, this.bytes, long).slice(); }
  #numbers(name) { const long = this.blood[name](this.handle, this.floats, FLOATS); return new Float32Array(this.blood.memory.buffer, this.floats, long).slice(); }
  look() {
    return (this.view = {
      state: this.#numbers("torus_read_state"),
      finale: this.#numbers("torus_read_finale"),
      sheetInfo: this.#numbers("torus_sheet_info"),
      things: this.#numbers("torus_read_things"),
      shafts: this.#numbers("torus_read_shafts"),
      cells: this.#read("torus_read_cells"),
      marks: this.#read("torus_read_marks"),
    });
  }
  /** Whatever may have opened or shut something calls for this: the answers are asked for anew when they are next needed, and not in every frame. */
  #forget() { this.#known = { access: null, locks: [] }; }
  /** Asks for everything anew: before the map is drawn. */
  refresh() { this.#forget(); this.look(); }
  /** What each cell of a sheet looks like, as in `view.cells`. */
  cellsOf(sheetId) { const long = this.blood.torus_read_sheet_cells(this.handle, sheetId, this.bytes, BYTES); return new Uint8Array(this.blood.memory.buffer, this.bytes, long).slice(); }
  /** What the stars of the Obverse have opened. */
  get access() {
    if (!this.#known.access) {
      const [stars, gate, gateStars, causeways, causewayStars, sealed, a, b, c, d, lit, reverseStars, arch] = this.#numbers("torus_read_access");
      this.#known.access = { stars, gate: gate > 0, gateStars, causeways: causeways > 0, causewayStars, sealed, realms: [a, b, c, d].map(Boolean), lit: lit > 0, reverseStars, arch };
    }
    return this.#known.access;
  }
  /** What is in the way of each star of a sheet, as `LOCK`. */
  locks(sheetId = this.activeSheet) {
    if (!this.#known.locks[sheetId]) {
      // Asked first: the memory may grow while Blood answers, and what looked into the old one is gone then.
      const long = this.blood.torus_read_locks(this.handle, sheetId, this.bytes, BYTES);
      this.#known.locks[sheetId] = new Uint8Array(this.blood.memory.buffer, this.bytes, long).slice();
    }
    return this.#known.locks[sheetId];
  }
  /** What is in the way of a room, on whichever sheet its star is, or null if it has none. */
  lockOf(room) {
    for (const sheetId of [0, 1]) {
      const star = this.worlds[sheetId].stars.findIndex((one) => one.room === room);
      if (star >= 0) return { sheetId, star, lock: this.locks(sheetId)[star] };
    }
    return null;
  }
  /** The same in words: what has to be done first. */
  why(sheetId, star) {
    const { access } = this, own = this.worlds[sheetId].stars[star], lock = this.locks(sheetId)[star];
    // Nothing but its causeway comes to Hall 5, so every way in which it can be out of reach has the one reason.
    if (sheetId === 1 && own.col === 17 && own.row === 20 && (lock === LOCK.GATE || lock === LOCK.SEA || lock === LOCK.LOST)) return "Locked — free The Crossed Crease or wake 12 Reverse stars";
    // And the same goes for Hall 6.
    if (sheetId === 1 && own.col === 26 && own.row === 6 && (lock === LOCK.GATE || lock === LOCK.SEA || lock === LOCK.LOST)) return "Locked — free The Sunken Seam or wake 15 Reverse stars";
    // And for Hall 7.
    if (sheetId === 1 && own.col === 18 && own.row === 5 && (lock === LOCK.GATE || lock === LOCK.SEA || lock === LOCK.LOST)) return "Locked — free The Twin Lamps or wake 18 Reverse stars";
    // And for Hall 8, at the end of the Spine.
    if (sheetId === 1 && own.col === 14 && own.row === 6 && (lock === LOCK.GATE || lock === LOCK.SEA || lock === LOCK.LOST)) return "Locked — free The Unstitched Vault or wake 24 Reverse stars";
    switch (lock) {
      case LOCK.NONE: return "";
      case LOCK.VAULT: return `Sealed — wake 1 ${LANDS[this.worlds[sheetId].biome[this.worlds[sheetId].at(own.col, own.row)]]} star first`;
      case LOCK.GATE: return sheetId === 1 && own.col === 16 && own.row === 5
        ? "Locked — free The Thrown Glass or wake 9 Reverse stars"
        : sheetId === 1 && own.col === 5 && own.row === 10
        ? "Locked — free The Green Lock or wake 6 Reverse stars (or pierce the West Light Eyelet)"
        : `Locked — wake ${access.gateStars} Obverse stars (or aim the West Crimson Lamp) · ${access.stars}/${access.gateStars}`;
      case LOCK.SEA: return sheetId === 1
        ? (own.col === 16 && own.row === 5
          ? "Locked — free The Thrown Glass or wake 9 Reverse stars"
          : own.col === 5 && own.row === 10
          ? "Locked — free The Green Lock or wake 6 Reverse stars (or pierce the West Light Eyelet)"
          : "Locked — free The Loosed River or wake 3 Reverse stars (or press the Obverse Boulder Eyelet)")
        : `Locked — wake ${access.causewayStars} Obverse stars (or ${BY_HAND[own.room] ?? "turn the bridge in the Citadel"}) · ${access.stars}/${access.causewayStars}`;
      case LOCK.ARCH: {
        const missing = LANDS.filter((_, land) => !((access.arch >> land) & 1));
        if (!((access.arch >> 4) & 1)) missing.push("behind the Crimson Gate");
        return `Sealed — wake 1 star in each realm and 1 behind the Crimson Gate · still ${missing.join(", ")}`;
      }
      case LOCK.SEAM: return `Sealed — wake XII and claim all 6 Obelisks · ${this.obelisksClaimed}/6`;
      case LOCK.SHEET: return `Locked — wake XII and ${access.reverseStars} Obverse stars to turn the page · ${access.stars}/${access.reverseStars}`;
      default: return sheetId === 1 && own.col === 16 && own.row === 5
        ? "Locked — free The Thrown Glass or wake 9 Reverse stars"
        : sheetId === 1 && own.col === 5 && own.row === 10
        ? "Locked — free The Green Lock or wake 6 Reverse stars (or pierce the West Light Eyelet)"
        : "Out of reach — turn the page from the ground that lies under it";
    }
  }
  /** Whether a Sanctuary of the Obverse still waits for a star of its land. */
  isSealed({ stars }, sheetId = this.activeSheet) { return stars.some((star) => this.locks(sheetId)[star] === LOCK.VAULT); }
  file() { return pack(this.#read("torus_save")); }
  sheetFile(sheetId) { const long = this.blood.torus_save_sheet(this.handle, sheetId, this.bytes, BYTES); return long ? new Uint8Array(this.blood.memory.buffer, this.bytes, long).slice() : null; }
  readOverlay(sheetId) { const len = this.blood.torus_read_sheet_overlay(this.handle, sheetId, this.bytes, BYTES); return new Uint8Array(this.blood.memory.buffer, this.bytes, len).slice(); }

  get state() { return this.view.state; }
  get finale() { return this.view.finale; }
  get sheetInfo() { return this.view.sheetInfo; }
  get activeSheet() { return Math.round(this.view.sheetInfo?.[0] ?? 0); }
  get reverseUnlocked() { return (this.view.sheetInfo?.[2] ?? 0) > 0.5; }
  get canFlipHere() { return (this.view.sheetInfo?.[3] ?? 0) > 0.5; }
  get flipTarget() { return [Math.round(this.view.sheetInfo?.[4] ?? 16), Math.round(this.view.sheetInfo?.[5] ?? 12)]; }
  get pinFlags() { return Math.round(this.view.sheetInfo?.[6] ?? 0); }
  get freedHalls() { return Math.round(this.view.sheetInfo?.[7] ?? 0); }
  /** The 0..6 total claimed Obelisks (5 Wave 2 room Obelisks + 1 overworld Obelisk). */
  get obelisksClaimed() { return this.finale[0]; }
  /** Lightweight JS envContext for the living diorama: wrapped toroidal bearing & distance (32x24) from `cell` to every paired region landmark,
   *  each with its mending bit (freed_halls 1, 2, 4, 8, 16, 32, 64, 128), plus the active region's resolved { angle, dist, mended }.
   *  `hint` may carry { sheet, slot, biome, solved } (from the room in play); Studio passes none and gets a safe default. */
  envContext(cell = [this.state[0], this.state[1]], hint = null) {
    const freedHalls = this.freedHalls;
    const find = (id, fallback) => MENDING_LANDMARKS.find((one) => one.id === id) ?? fallback;
    const bearing = (col, row) => {
      const [sx, sz] = cell, dx = ((col - sx + 16) % 32 + 32) % 32 - 16, dz = ((row - sz + 12) % 24 + 24) % 24 - 12;
      return { angle: Math.atan2(dz, dx), dist: Math.min(Math.hypot(dx, dz) / Math.hypot(16, 12), 1) };
    };
    const belfry = find("belfry", { col: 22, row: 3 }), canyon = find("sewn_bridge", { col: 10, row: 13 });
    const mirror = find("sea_frames", { col: 23, row: 11 }), shoals = find("lighthouse", { col: 18.2, row: 19.35 });
    const mason = find("mason_post", { col: 19.2, row: 2.85 }), cairn = find("confluence_cairn", { col: 3, row: 0 });
    const spine = this.worlds?.[1]?.home ?? { col: 16, row: 12 };
    const all = {
      belfry: { ...bearing(belfry.col, belfry.row), mended: (freedHalls & 8) !== 0 },
      canyon: { ...bearing(canyon.col, canyon.row), mended: (freedHalls & 2) !== 0 },
      mirror: { ...bearing(mirror.col, mirror.row), mended: (freedHalls & 4) !== 0 },
      shoals: { ...bearing(shoals.col, shoals.row), mended: (freedHalls & 1) !== 0 },
      mason: { ...bearing(mason.col, mason.row), mended: (freedHalls & 16) !== 0 },
      cairn: { ...bearing(cairn.col, cairn.row), mended: (freedHalls & 32) !== 0 },
      spine7: { ...bearing(spine.col, spine.row), mended: (freedHalls & 64) !== 0, solved: hint?.solved ?? 0 },
      spine8: { ...bearing(spine.col, spine.row), mended: (freedHalls & 128) !== 0, solved: 0 },
    };
    // Resolve the active region: Reverse Halls 1-8 by slot, Confluence Cairn stars 51..56, otherwise the room or cell biome.
    const sheet = hint?.sheet ?? this.activeSheet;
    const slot = Math.round(hint?.slot ?? -1);
    let key = "belfry";
    if (sheet === 1 && slot >= 57 && slot <= 104) key = ["shoals", "canyon", "mirror", "belfry", "mason", "cairn", "spine7", "spine8"][Math.min(7, Math.floor((slot - 57) / 6))];
    else if (sheet === 1) key = "spine8";
    else if (slot >= 51 && slot <= 56) key = "cairn";
    else if (hint?.biome != null) key = ["belfry", "canyon", "mirror", "shoals"][hint.biome & 3] ?? "belfry";
    else {
      const w = this.world?.width ?? 32, h = this.world?.height ?? 24;
      const col = ((Math.round(cell[0]) % w) + w) % w, row = ((Math.round(cell[1]) % h) + h) % h;
      key = ["belfry", "canyon", "mirror", "shoals"][(this.world?.biome?.[row * w + col] ?? 0) & 3] ?? "belfry";
    }
    const active = all[key] ?? all.belfry;
    return {
      freedHalls, angle: active.angle, dist: active.dist, mended: active.mended, landmark: key, landmarks: all, solved: active.solved ?? 0,
      belfryAngle: all.belfry.angle, belfryDist: all.belfry.dist, dawnMended: (freedHalls & 128) !== 0,
    };
  }
  get zeroSeamUnlocked() { return this.finale[2] > 0.5; }
  get unfoldedDawn() { return this.finale[3] > 0.5; }

  #syncActiveSheet() {
    const sid = this.activeSheet;
    this.world = this.worlds[sid];
    if (this.renderer) this.renderer.swapSheet(sid, this.world, sid === 0 ? SUMMITS : []);
    this.camera.focus = [this.state[0], this.state[1]];
    this.#forget();
    this.foley?.setSheet?.(sid);
    this.#slow = false;
  }

  /** Executes a Book-Turn across Obverse and Reverse if unlocked and mirrored cell is walkable. */
  flipSheet() {
    this.halt();
    this.held = [];
    const ok = this.blood.torus_flip_sheet(this.handle) === 1;
    if (!ok) return false;
    this.blood.torus_take_events(this.handle);
    this.look();
    this.#syncActiveSheet();
    this.renderer?.stage.arrive([this.state[0], this.state[1]]);
    this.feel.rest();
    this.feel.blow("light", 1, 0);
    this.feel.kick(2, 350);
    return true;
  }

  /** Switches directly to another sheet (used by Tapestry Map fast travel to visited Reverse Halls). */
  selectSheet(sheetId) {
    if (sheetId === this.activeSheet) return true;
    this.halt();
    this.held = [];
    if (this.blood.torus_select_sheet(this.handle, sheetId) !== 1) return false;
    this.look();
    this.#syncActiveSheet();
    return true;
  }
  /** The star that the Cartographer stands on, or -1. */
  get star() { return this.state[9] === 1 ? this.state[10] : -1; }
  /** The Sanctuary that the Cartographer stands in, or null. */
  get vault() { return this.state[9] === 3 ? this.world.vaults.find(({ cell, stars }) => cell === this.state[8] && stars.length) ?? null : null; }
  get here() { return this.world.biome[this.state[8]]; }
  isAwake(star) { return (this.view.marks[star] & 1) !== 0; }
  isHeard(conch) { return (this.view.marks[this.world.stars.length + conch] & 1) !== 0; }
  isClaimed(stone) { return (this.view.marks[this.world.stars.length + this.world.conches.length + stone] & 1) !== 0; }
  resettable() { return this.blood.torus_can_reset(this.handle); }

  halt() { this.route = []; this.#hurry = 1; this.renderer.stage.target = null; }
  send(action) {
    this.halt();
    if (action === UNDO || action === RESET) this.#forget();
    this.foley.unlock();
    this.blood.torus_input(this.handle, action);
    this.renderer.stage.hush = action === UNDO || action === RESET;
  }
  undo() { this.send(UNDO); }
  reset() { this.send(RESET); }
  turnBridge() { this.send(BRIDGE); }
  reflect() { this.send(REFLECT); }
  press(way) { this.held = [way, ...this.held.filter((one) => one !== way)]; this.#balked = false; this.send(way); }
  release(way) { this.held = this.held.filter((one) => one !== way); }
  /** Goes straight to a cell that could be walked to, or whose star is open, on either sheet. If that cannot be, nothing changes. */
  go({ col, row }, sheetId = this.activeSheet) {
    const from = this.activeSheet;
    if (sheetId !== from && !this.selectSheet(sheetId)) return false;
    this.halt();
    this.held = [];
    const ok = this.blood.torus_go(this.handle, col, row) === 1;
    if (!ok && sheetId !== from) this.selectSheet(from);
    if (!ok) return false;
    // She is there at once, as the picture may stand still under a Sanctuary or a room.
    for (let i = 0; i < 40 && this.#numbers("torus_read_state")[5]; i++) this.blood.torus_tick(this.handle, 100);
    this.refresh();
    this.camera.focus = null;
    return true;
  }
  canWalk(col, row) { return this.blood.torus_find_way(this.handle, col, row, this.bytes, BYTES) > 0; }
  /** Sets out for a cell on foot, and returns whether there is a way. */
  walkTo(col, row, hurry = 1) {
    const { width: w, height: h } = this.world, steps = this.blood.torus_find_way(this.handle, wrap(col, w), wrap(row, h), this.bytes, BYTES);
    if (!steps) return false;
    this.halt();
    this.route = [...new Uint8Array(this.blood.memory.buffer, this.bytes, steps)];
    this.renderer.stage.target = { col, row };
    this.#hurry = hurry;
    return true;
  }
  awaken(room) { this.#forget(); return this.blood.torus_awaken(this.handle, room) === 1; }

  /** What lies under a point of the page: a cell of the endless map. */
  pick([x, y], width, height) {
    const { from, way } = this.camera.screenToWorldRay(x, y, width, height), { stage } = this.renderer;
    let col = 0, row = 0, high = 0;
    // The ground is not quite flat.
    for (let i = 0; i < 3; i++) {
      const t = (high - from[1]) / way[1];
      if (t < 0) return null;
      [col, row] = [from[0] + way[0] * t, from[2] + way[2] * t];
      high = stage.ground(col, row);
    }
    [col, row] = [Math.round(col), Math.round(row)];
    const near = (spot, tall) => {
      const [sx, sy] = apply(this.camera.view, [spot.col, tall, spot.row]), [ex] = apply(this.camera.view, [spot.col + 0.5, tall, spot.row]);
      return Math.hypot((sx + 1) / 2 * width - x, (1 - sy) / 2 * height - y) < Math.min(Math.max((ex - sx) / 2 * width * 0.8, 10), NEAR);
    };
    const { state } = this, [own, line] = [Math.round(state[0]), Math.round(state[1])], { ghost } = stage, is = (spot) => spot.col === col && spot.row === row;
    const image = (spot) => ({ col: own + wrap(spot.col - own + this.world.width / 2, this.world.width) - this.world.width / 2, row: line + wrap(spot.row - line + this.world.height / 2, this.world.height) - this.world.height / 2 });
    const glass = ghost && image(ghost.mirror), beside = glass && Math.abs(glass.col - own) + Math.abs(glass.row - line) < 1.5;
    const across = Boolean(ghost) && (is(ghost) || near(ghost, 0.45 + stage.ground(ghost.col, ghost.row)) || (!beside && (is(glass) || near(glass, 0.42))));
    return { col, row, self: col === own && row === line || near({ col: own, row: line }, 0.4 + state[2]), across };
  }

  /** Answers a tap: "star", "hinge" and "vault" if the Cartographer stands on one and it was meant, and nothing else otherwise. */
  tap(point, width, height) {
    this.foley.unlock();
    const at = this.pick(point, width, height);
    if (!at) return null;
    if (at.across) { this.reflect(); return null; }
    if (at.self) return this.state[9] === 1 ? "star" : this.state[9] === 2 ? "hinge" : this.vault ? "vault" : null;
    const { width: w, height: h } = this.world;
    const tappedGround = this.world.floorAt(at.col, at.row);
    if (tappedGround === 16) {
      const dx = wrap(at.col - Math.round(this.state[0]) + w / 2, w) - w / 2;
      const dy = wrap(at.row - Math.round(this.state[1]) + h / 2, h) - h / 2;
      if (Math.hypot(dx, dy) <= 4.5) {
        const conchIdx = this.world.conches.findIndex((c) => c.col === wrap(at.col, w) && c.row === wrap(at.row, h));
        if (conchIdx >= 0) return { type: "conch", index: conchIdx, voice: this.world.conches[conchIdx].voice };
      }
    }
    if (this.walkTo(at.col, at.row)) return null;
    // Right beside whatever is in the way, lean on it.
    const dx = at.col - Math.round(this.state[0]), dy = at.row - Math.round(this.state[1]);
    if (Math.abs(dx) + Math.abs(dy) === 1) this.send(dx === 1 ? 2 : dx === -1 ? 4 : dy === 1 ? 3 : 1);
    else this.foley.play(DEEDS.BUMP);
    return null;
  }

  /** Lets time pass, and returns what happened. `idle` keeps the Cartographer from walking on. */
  tick(ms, idle = false) {
    const { blood, handle } = this;
    ms = this.#passed = this.feel.pass(ms);
    ms *= this.#hurry;
    blood.torus_tick(handle, ms);
    let events = blood.torus_take_events(handle), state = this.#numbers("torus_read_state");
    if (events & (DEEDS.BUMP | DEEDS.LAUNCH | DEEDS.REFLECT | DEEDS.PUSH)) this.halt();
    if (events & DEEDS.BUMP) this.#balked = true;
    // The next step follows on the last without a gap, however long a frame is.
    const ready = !state[5] || (state[6] < Math.min(ms * 0.6, 14) && !(events & DEEDS.PUSH));
    const next = idle || !ready ? 0 : this.route.length ? this.route.shift() : this.held.length && !this.#balked ? this.held[0] : 0;
    if (next) {
      blood.torus_input(handle, next);
      events |= blood.torus_take_events(handle);
    } else if (!this.route.length && !state[5]) {
      this.renderer.stage.target = null;
      this.#hurry = 1;
    }
    if (events) this.foley.play(events);
    // A plain step opens nothing.
    if (events & ~DEEDS.STEP) this.#forget();
    this.look();
    return events;
  }

  #felt = (what, hard) => {
    if (what === "gilded" || what === "crimson") this.foley.warm?.();
    else if (what === "plate" || what === "land") this.foley.thud?.(what, hard);
  };
  /** Poses and draws. */
  draw(ms, clock, aspect, still) {
    const { camera, renderer, view } = this, { stage } = renderer, { state } = view;
    stage.still = camera.still = still;
    stage.locks = this.locks();
    stage.feel = this.feel;
    stage.onImpact = this.#felt;
    stage.pose(view, Math.min(this.#passed ?? ms, 100), clock, this.#slow);
    this.#passed = null;
    this.#slow = true;
    camera.tick(ms, [state[0] + state[3] * 0.5, state[1] + state[4] * 0.5]);
    camera.frame(aspect);
    this.feel.tick(ms);
    renderer.draw(this.feel.through(camera, aspect), clock);
  }

  /** The place that the camera dives to: the star underfoot, at the image where the Cartographer is. */
  heart() { const { state } = this, col = Math.round(state[0]), row = Math.round(state[1]); return [col, this.renderer.globe.highAt(col, row) + 0.35, row]; }
  static STEPS = STEPS;
}
