// What a room has to be before it may ship. Nothing here asks the author: every mechanic is read off the very bytes that ship, and every claim is put to Blood's own
// referee. tools/build_pack.mjs runs it over all the rooms there are, those inside web/cardbound.wasm too, and tools/enforcer_test.mjs proves that it bites.
//
//   UNUSED_MECHANIC      something on the board could be switched off, and neither the star nor the Obelisk would take a move more or less
//   EXIT_ERASED_BY_FOLD  turning the flap wipes the Exit away, and nobody ever has to turn it
//   TRIVIAL              XIII or later, with a par of 5 or less, or 20 states or fewer
//   DEAD_END_CAP         more lost states than the author signed for, with a reason (none, unless said), or 35% of all states, whatever was signed
//   CLONE_GROUP          the same required laws and the same events in the same order as an earlier room
//   UNPROVEN             the referee found no way out, came to its limit, or found something that never rests. That is no proof of anything, so it fails

import { availableParallelism } from "node:os";
import { createHash } from "node:crypto";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { ALL_LAWS_MASK, LAW_BITS, floorAtState, hasOverlap, readRoom, writeRoom } from "../web/fold_file.js";
import { roman } from "../web/packs/manifest.js";

export const DEEP_STATES = 200000, DEAD_END_CAP = 0.35, LEAST_PAR = 6, LEAST_STATES = 21, INTRO_ROOMS = 12;
export const CODES = ["UNUSED_MECHANIC", "EXIT_ERASED_BY_FOLD", "TRIVIAL", "DEAD_END_CAP", "CLONE_GROUP", "UNPROVEN"];
export const UNSOLVABLE = 1;
const VERIFIED = 2, CAP_REACHED = 3, ROOM = 65536;
const EXIT = 4, MIST = 8, SEAL = 9, WATER = 11, LAST_WATER = 15, STONE = 3, SLASH = 4, BACK = 5, LAMP = 6, SILVER = [7, 8], ECHO = [9, 10], BOULDER = 11, RAFT = 12;
const KIND = ["VESPER", "MASON", "WRAITH", "STONE", "PRISM", "PRISM", "LAMP", "SILVER", "SILVER", "ECHO", "ECHO", "BOULDER", "RAFT"];
const COLOURS = ["gold", "emerald", "violet", "crimson"];
const wet = (floor) => floor >= WATER && floor <= LAST_WATER;

// ---- Blood, once for each thread ----

/** One Blood, and the two buffers through which all is said to it. */
export async function wake(module) {
  const { exports: blood } = await WebAssembly.instantiate(module, {});
  blood.__wasm_call_ctors?.();
  const into = blood.blood_alloc(ROOM, 16) >>> 0, out = blood.blood_alloc(ROOM, 16) >>> 0;
  const give = (bytes) => { new Uint8Array(blood.memory.buffer, into, bytes.length).set(bytes); return [into, bytes.length]; };
  return { blood, out, give, game: 0n };
}
export function ask({ blood, out, give }, file, mask = ALL_LAWS_MASK) {
  if (!blood.folded_referee_verify_laws(...give(file), DEEP_STATES, mask >>> 0, out, 8)) throw new Error("The referee did not answer");
  const [status, fault, par, states, dead, restless, cell, secret] = new Uint32Array(blood.memory.buffer, out, 8);
  return { status, fault, par, states, dead, restless, cell, secret };
}
/** The rooms that are inside the module, as their files. */
export const builtIn = ({ blood, out }) => Array.from({ length: blood.folded_atlas_count() }, (_, id) => new Uint8Array(blood.memory.buffer, out, blood.folded_room_file(id, out, ROOM)).slice());

// ---- What is on a board ----

/** Each mechanic that a board holds, and the bodies that make it up. Mist and seals speak of gold even where no lamp stands, and a boulder that is fixed is still a boulder. */
export function mechanicsOf(draft) {
  const floors = [...draft.floors, ...(draft.foldMode ? draft.backFloors : []), ...(draft.foldBMode ? draft.backBFloors : [])], kind = (...kinds) => (thing) => kinds.includes(thing.kind), found = {};
  const add = (name, body) => { if (draft.things.some(body)) found[name] = body; }, lamp = (colour) => (thing) => thing.kind === LAMP && thing.colour === colour;
  if (draft.foldMode) found.fold = null;
  if (draft.foldBMode) found.second_hinge = null;
  add("mason", kind(1));
  add("wraith", kind(2));
  COLOURS.forEach((name, colour) => add(name, lamp(colour)));
  if (!found.gold && floors.some((floor) => floor === MIST || floor === SEAL)) found.gold = null;
  add("prisms", kind(SLASH, BACK));
  add("silver", kind(...SILVER));
  add("echo", kind(...ECHO));
  add("boulders", kind(BOULDER));
  if (floors.some((floor) => floor > WATER && floor <= LAST_WATER)) found.currents = null;
  add("rafts", kind(RAFT));
  return found;
}
/** Whether the Exit is gone in any reachable fold state (1 for single-hinge; 1, 2, 3, 4 for dual-hinge). */
export const isExitErased = (draft) => {
  if (!draft.foldMode) return false;
  const states = draft.foldBMode ? [1, 2, 3, 4] : [1];
  for (const fs of states) {
    let seen = false;
    for (let row = 0; row < draft.height && !seen; row++) {
      for (let col = 0; col < draft.width; col++) {
        if (floorAtState(draft, col, row, fs) === EXIT) { seen = true; break; }
      }
    }
    if (!seen) return true;
  }
  return false;
};

/** How the room does without one mechanic. An answer that came to the limit without a way out says nothing. */
function outcome(base, without, goal) {
  if (!base[goal]) return null;
  if (without[goal]) return without[goal] === base[goal] ? "SAME" : without[goal] < base[goal] ? "HAZARD" : "SHORTCUT";
  return without.status === CAP_REACHED ? "UNKNOWN" : "REQUIRED";
}
const WORTH = ["REQUIRED", "HAZARD", "SHORTCUT", "UNKNOWN", "SAME"];

// ---- What is done in a room ----

const DID = { BUMP: 2, PUSH: 4, HEAVE: 8, PHASE: 16, LAUNCH: 32, PINNED: 128, WIN: 2048, GILDED: 4096, CRIMSON: 8192, UMBRAL: 16384, MIST: 32768, SPLASH: 65536, SAIL: 131072, REFLECT: 262144, ECHO: 524288, ECHO_GONE: 1048576, DULL: 2097152 };
const ACTIONS = { "^": 1, ">": 2, v: 3, "<": 4, E: 8, F: 7, G: 13 };

/** Plays Blood's own shortest way with the real inputs, and tells what it sets off, in order. Steps are left out: they are how long a room is, and not what it is. */
export function retell(own, file) {
  const { blood, out, give } = own, long = blood.folded_referee_way(...give(file), DEEP_STATES, out, ROOM);
  if (!long) return null;
  const way = new TextDecoder().decode(new Uint8Array(blood.memory.buffer, out, long).slice()), draft = readRoom(file);
  own.game = blood.folded_init(own.game);
  if (!blood.folded_load_binary(own.game, ...give(file))) return null;
  const look = () => {
    let s;
    for (let i = 0; i < 400; i++) {
      blood.folded_read_state(own.game, out, 706);
      s = new Float32Array(blood.memory.buffer, out, 706);
      if (s[10] === 0) break;
      blood.folded_tick(own.game, 50);
    }
    const cell = (at) => Math.round(s[at + 1]) * 16 + Math.round(s[at]);
    const one = { foldState: s[1] | 0, folded: s[1] === 1, moves: s[3], cast: [0, 1, 2].map((i) => (s[16 + i * 6] ? cell(17 + i * 6) : 255)), props: Array.from({ length: s[11] }, (_, i) => ({ kind: s[34 + i * 6], at: cell(35 + i * 6), asleep: (s[38 + i * 6] & 10) !== 0 })) };
    blood.folded_read_shores(own.game, out, 16);
    const e = new Float32Array(blood.memory.buffer, out, 16);
    one.echo = e[6] === 3 ? Math.round(e[2]) * 16 + Math.round(e[1]) : -1;
    return one;
  };
  const floorAt = (cell, foldState) => floorAtState(draft, cell & 15, cell >> 4, foldState);
  // The same again is one event, unless the move has passed to another in between: then it is a second turn at it, and that is how I differs from XIII.
  const told = [];
  let last = "";
  const say = (...words) => { for (const word of words) if (word && last !== word) told.push(last = word); }, apart = (a, b) => [(b & 15) - (a & 15), (b >> 4) - (a >> 4)];
  let who = 0, from = look(), won = false, refused = 0;
  for (const letter of way) {
    if ("CMW".includes(letter)) { who = "CMW".indexOf(letter); blood.folded_input(own.game, 10 + who); from = look(); last = ""; continue; }
    const action = ACTIONS[letter];
    blood.folded_take_events(own.game);
    blood.folded_input(own.game, action);
    const e = blood.folded_take_events(own.game), to = look();
    if (e & (DID.BUMP | DID.PINNED | DID.DULL)) refused++;
    const moved = to.props.map((_, k) => k).filter((k) => to.props[k].at !== from.props[k].at && !from.props[k].asleep), rafts = moved.filter((k) => to.props[k].kind === RAFT), rest = moved.filter((k) => to.props[k].kind !== RAFT);
    const braked = (k) => to.cast[2] !== 255 && Math.abs(apart(to.props[k].at, to.cast[2])[0]) + Math.abs(apart(to.props[k].at, to.cast[2])[1]) === 1 && wet(floorAt(to.cast[2], to.foldState));
    if (action === 7) say((to.foldState === 1 || to.foldState === 3 || to.foldState === 4) ? "FOLD" : "UNFOLD");
    if (action === 13) say((to.foldState === 2 || to.foldState === 3 || to.foldState === 4) ? "FOLD_B" : "UNFOLD_B");
    if (action < 5) {
      const aboard = (s) => s.props.some(({ kind, at }) => kind === RAFT && at === s.cast[who]), now = aboard(to), was = aboard(from);
      if (e & DID.PHASE) say("PHASE");
      if (e & DID.HEAVE) say("HEAVE");
      else if (who === 1 && rest.some((k) => to.props[k].kind === BOULDER && wet(floorAt(from.props[k].at, from.foldState)))) say("DREDGE");
      else if (e & DID.PUSH) say(...rest.map((k) => `PUSH_${KIND[to.props[k].kind]}`), !rest.length && "SHOVE_RAFT");
      if (e & DID.SPLASH) say("SPLASH", rest.some((k) => to.props[k].kind === BOULDER && braked(k)) && "BRAKE");
      if (now && !was) say("BOARD");
      if (e & DID.SAIL) say(now ? "SAIL" : "SAIL_EMPTY", rafts.some(braked) && "BRAKE");
      if (was && !now && !(e & DID.WIN)) say("DISEMBARK");
      if (to.props.some(({ kind, at }) => kind === BOULDER && at === to.cast[who] && wet(floorAt(at, to.foldState)))) say("STEP_ON_BOULDER");
      if (from.echo >= 0 && to.echo >= 0 && from.cast[who] !== to.cast[who]) {
        const [x, y] = apart(from.cast[who], to.cast[who]), [u, v] = apart(from.echo, to.echo);
        if (Math.abs(x) !== Math.abs(u) || Math.abs(y) !== Math.abs(v)) say("DESYNC");
      }
    } else if (action === 7 && e & DID.SAIL) say("SAIL_BY_FLAP");
    if (e & DID.LAUNCH) {
      const far = (a, b) => { const [x, y] = apart(a, b); return Math.abs(x) + Math.abs(y); };
      say(...to.cast.map((c, k) => far(from.cast[k], c) > (action < 5 && k === who ? 1 : 0) && `LAUNCH_${KIND[k]}`), rest.some((k) => far(from.props[k].at, to.props[k].at) > 1) && "LAUNCH_THING");
    }
    for (const [bit, name] of [["REFLECT", "REFLECT"], ["ECHO", "CALL_ECHO"], ["GILDED", "GILDED_GATE"], ["CRIMSON", "CRIMSON_GATE"], ["UMBRAL", "UMBRAL_DOOR"], ["MIST", "MIST"]]) if (e & DID[bit]) say(name);
    if (e & DID.ECHO_GONE && !(e & DID.ECHO)) say("RELEASE_ECHO");
    won = Boolean(e & DID.WIN);
    from = to;
  }
  // The engine has to agree with the referee, or the two are not the same game.
  if (!won || refused) throw new Error(`"${draft.title}": the referee's way "${way}" is not won in the engine`);
  return { way, moves: from.moves, story: told.join(" > ") };
}

// ---- Every thread has a Blood of its own, and keeps it ----

if (!isMainThread && workerData?.enforcer) {
  const own = await wake(workerData.enforcer);
  parentPort.on("message", ({ id, file, mask }) => {
    try { parentPort.postMessage({ id, got: mask === null ? retell(own, file) : ask(own, file, mask) }); } catch (error) { parentPort.postMessage({ id, wrong: String(error.message ?? error) }); }
  });
}
function crew(module, size) {
  const queue = [], waiting = new Map(), idle = [], hands = Array.from({ length: size }, () => new Worker(new URL(import.meta.url), { workerData: { enforcer: module } }));
  let count = 0;
  const feed = (hand) => { const job = queue.shift(); if (job) hand.postMessage(job); else idle.push(hand); };
  for (const hand of hands) {
    hand.on("message", ({ id, got, wrong }) => { const { yes, no } = waiting.get(id); waiting.delete(id); if (wrong) no(new Error(wrong)); else yes(got); feed(hand); });
    hand.on("error", (error) => { for (const { no } of waiting.values()) no(error); });
    idle.push(hand);
  }
  return {
    run: (file, mask) => new Promise((yes, no) => { const id = count++; waiting.set(id, { yes, no }); queue.push({ id, file, mask }); const hand = idle.pop(); if (hand) feed(hand); }),
    end: () => Promise.all(hands.map((hand) => hand.terminate())),
  };
}

// ---- The judgement ----

/** Judges rooms, as { slot, file, allowed, note }, all against one another; `allowed` is how many dead ends the author signs for, and `note` is why. Returns for each what is on it, what each mechanic is worth, and `defects`, by their codes. */
export async function judgeAll(module, rooms) {
  const { run, end } = crew(module, Math.min(Math.max(availableParallelism() - 1, 1), 7));
  try {
    const judged = await Promise.all(rooms.map(async ({ slot, file, allowed = 0, note = "" }) => {
      const draft = readRoom(file), bodies = mechanicsOf(draft), names = Object.keys(bodies), checkOrder = Boolean(draft.foldBMode && hasOverlap(draft));
      const without = (name) => run(file, (ALL_LAWS_MASK ^ LAW_BITS[name]) >>> 0);
      const orderJobs = checkOrder ? [run(file, (ALL_LAWS_MASK ^ LAW_BITS.forbid_ab) >>> 0), run(file, (ALL_LAWS_MASK ^ LAW_BITS.forbid_ba) >>> 0)] : [];
      const [base, trace, ...rest] = await Promise.all([run(file, ALL_LAWS_MASK), run(file, null), ...names.map(without), ...orderJobs]);
      const bare = rest.slice(0, names.length), orderBare = checkOrder ? rest.slice(names.length) : [];
      const room = { slot, numeral: roman(slot + 1), title: draft.title, board: createHash("sha256").update(file).digest("hex").slice(0, 16), ...base, trace, laws: {}, notes: [], defects: {} };
      const blame = (code, what) => (room.defects[code] ??= []).push(what);
      if (base.status !== VERIFIED || base.restless) { blame("UNPROVEN", base.restless ? "it never comes to rest" : base.status === CAP_REACHED ? `more than ${DEEP_STATES} states` : base.status === UNSOLVABLE ? "no way out" : `fault ${base.fault} in cell ${base.cell}`); return room; }
      if (!trace) blame("UNPROVEN", "no way to retell");
      else if (trace.moves !== base.par) blame("UNPROVEN", `its way takes ${trace.moves} moves, and par is ${base.par}`);

      for (const [i, name] of names.entries()) {
        const star = outcome(base, bare[i], "par"), secret = outcome(base, bare[i], "secret"), is = WORTH.find((worth) => star === worth || secret === worth);
        room.laws[name] = { is, star, secret };
        if (is === "UNKNOWN") blame("UNPROVEN", `${name}: the referee came to its limit`);
        if (is !== "REQUIRED" && is !== "SAME") room.notes.push(`${name} is a ${is.toLowerCase()} on the way to the ${star === is ? "star" : "Obelisk"}: par ${star === is ? base.par : base.secret} becomes ${star === is ? bare[i].par : bare[i].secret} without it`);
        if (is === "SAME") blame("UNUSED_MECHANIC", name);
        if (is !== "SAME" || !bodies[name]) continue;
        // A law switch can leave the thing itself standing. If only that still tells, a plain wall would do as well: it is no use of the mechanic, but whoever mends the room should know.
        const bald = await run(writeRoom({ ...draft, things: draft.things.filter((thing) => !bodies[name](thing)) }), ALL_LAWS_MASK);
        if (bald.par !== base.par || bald.secret !== base.secret) room.notes.push(`${name} is only in the way: its law does nothing, and yet the room changes when the thing is lifted off`);
      }
      if (checkOrder) {
        const [noAB, noBA] = orderBare;
        const sAB = outcome(base, noAB, "par"), sBA = outcome(base, noBA, "par");
        const secAB = outcome(base, noAB, "secret"), secBA = outcome(base, noBA, "secret");
        const star = WORTH.find((w) => sAB === w || sBA === w), secret = WORTH.find((w) => secAB === w || secBA === w);
        const is = WORTH.find((w) => star === w || secret === w) ?? "SAME";
        room.laws.fold_order = { is, star, secret };
        if (is === "REQUIRED") room.notes.push("fold_order is non-commutative: A->B and B->A are not interchangeable");
      }

      if (isExitErased(draft)) {
        // Whoever has to fold, and can not win while folded, has to unfold: then the hidden Exit is the puzzle, and proven to be. II and XIV are such rooms.
        const story = trace?.story.split(" > ") ?? [], backA = room.laws.fold?.star === "REQUIRED" && story.lastIndexOf("UNFOLD") > story.indexOf("FOLD") && story.includes("FOLD");
        const backB = room.laws.second_hinge?.star === "REQUIRED" && story.lastIndexOf("UNFOLD_B") > story.indexOf("FOLD_B") && story.includes("FOLD_B");
        if (backA || backB) room.notes.push("folding hides the Exit, and it can not be won without folding and unfolding"); else blame("EXIT_ERASED_BY_FOLD", "exit");
      }
      if (slot >= INTRO_ROOMS && (base.par < LEAST_PAR || base.states < LEAST_STATES)) blame("TRIVIAL", `par ${base.par}, ${base.states} states`);
      if (base.dead / base.states >= DEAD_END_CAP) blame("DEAD_END_CAP", `${base.dead} of ${base.states}`);
      else if (base.dead > (String(note).trim() ? allowed : 0)) blame("DEAD_END_CAP", `${base.dead} and only ${String(note).trim() ? allowed : 0} signed for`);
      return room;
    }));

    // The first of its kind is the original, and those after it are the copies. What a room needs counts, and not what lies about in it: scenery makes no copy new.
    const kinds = new Map(), loops = new Map();
    for (const room of [...judged].sort((a, b) => a.slot - b.slot)) {
      if (!room.trace) continue;
      const needs = Object.keys(room.laws).filter((name) => room.laws[name].is === "REQUIRED").sort().join("+"), key = `${needs}: ${room.trace.story}`, first = kinds.get(key), alike = loops.get(room.trace.story);
      if (first) room.defects.CLONE_GROUP = [first.numeral]; else kinds.set(key, room);
      if (!first && alike) room.notes.push(`tells the same story as ${alike.numeral}, but needs other laws`);
      if (!alike) loops.set(room.trace.story, room);
    }
    return judged;
  } finally { await end(); }
}

// ---- The quarantine ----

const alike = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
/** Holds what was found against the ledger. A room is let off only if it is the very board that was put there, with the very defects that are written down. Returns what is wrong, in words. */
export function settle(judged, ledger) {
  const wrong = [], held = [], clean = [], entries = new Map(Object.entries(ledger.rooms));
  const tell = (defects) => Object.entries(defects).map(([code, what]) => `${code} (${what.join(", ")})`).join("; ") || "nothing";
  for (const room of judged) {
    const entry = entries.get(room.numeral), bad = Object.keys(room.defects).length > 0, name = `${room.numeral} "${room.title}"`;
    entries.delete(room.numeral);
    if (!entry) { if (bad) wrong.push(`${name} fails: ${tell(room.defects)}`); else clean.push(room); continue; }
    held.push(room);
    if (!bad) wrong.push(`${name} is mended: take it out of tools/quarantine.json`);
    else if (entry.board !== room.board) wrong.push(`${name} is not the board that was put in quarantine, and is let off nothing: ${tell(room.defects)}`);
    else if (!alike(entry.defects, room.defects)) wrong.push(`${name} has other defects than the ledger says. Found: ${tell(room.defects)}. Written: ${tell(entry.defects)}`);
  }
  for (const numeral of entries.keys()) wrong.push(`${numeral} is in quarantine, and there is no such room`);
  return { wrong, held, clean };
}
