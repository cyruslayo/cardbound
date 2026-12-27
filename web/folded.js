// The shell of the Folded Atlas: sends codes and frame times to Blood, reads flat numbers back, and hands them to the renderer.
// Every rule, route and easing is in core/folded_*.blood. The overworld round the rooms has a shell of its own, in overworld.js: this holds
// the two together, and everything that stands round the picture.

import { DEEDS, Foley, Meadow, playFolded } from "./audio.js";
import { Camera } from "./gl_camera.js";
import { FOLDED_MODELS, FoldedRenderer, readFoldedParts } from "./gl_folded.js";
import { loadGlb } from "./gl_gltf.js";
import { apply, smooth as eased } from "./gl_math.js";
import { TORUS_MODELS, readTorusParts } from "./gl_torus.js";
import { LETTERS, fillJournal } from "./journal_folded.js";
import { Overworld, WAYS } from "./overworld.js";

const UNDO = 5, RESET = 6, FOLD = 7, REFLECT = 8, CYCLE = 9, CHOOSE = 10;
const KEYS = { w: 1, arrowup: 1, d: 2, arrowright: 2, s: 3, arrowdown: 3, a: 4, arrowleft: 4, z: UNDO, backspace: UNDO, r: RESET, f: FOLD, " ": FOLD, e: REFLECT, tab: CYCLE, 1: 10, 2: 11, 3: 12 };
const STATE_FLOATS = 706, SHORE_FLOATS = 16, BYTES = 512, NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const CAST = [{ name: "Cartographer", ring: "#c8922e" }, { name: "Iron Mason", ring: "#d9601a" }, { name: "Glass Wraith", ring: "#1593a8" }];
const LANDS = ["Paper Citadel", "Prism Canyons", "Mirror Archipelago", "Tiderunner Shoals"];
/** What asking a mirror would do, by what `folded_read_shores` calls it. */
const ASKING = ["", "Reflect", "Call Echo", "Release Echo"];
/** Said once on an island that has not been solved yet: with keys, and with a finger. */
const HINTS = {
  0: ["Arrow keys or a click to walk. Tab changes who you lead.", "Tap the floor to walk, and tap a companion to lead them."],
  6: ["Stand in line with a Standing Mirror, and E crosses it to your silver ghost.", "Stand in line with a Standing Mirror, then tap your silver ghost to cross."],
  7: ["An Echo Mirror keeps your image. E calls it up, and it steps as you do.", "An Echo Mirror keeps your image. Call it up, and it steps as you do."],
  8: ["A boulder pushed onto water skips until something stops it.", "A boulder pushed onto water skips until something stops it."],
  9: ["Foam shows which way a Current runs. Whatever floats goes with it.", "Foam shows which way a Current runs. Whatever floats goes with it."],
  10: ["A raft carries whatever is put on it.", "A raft carries whatever is put on it."],
};
/** How far round the camera stands where a mirror faces left and right, so that its glass can be looked into. Less on a phone, where width is dear. */
const ASIDE = -17, ASIDE_NARROW = -10;
/** How far a finger may wobble in a tap, and how close to a companion one has to land, in pixels of the page. */
const WOBBLE = 10, NEAR = 30;
const DEGREE = Math.PI / 180;
/** From this width on, Crisp draws a little under one pixel for each of the page's: integrated graphics can not fill more in time. */
const WIDE = 1440, WIDE_SHARE = 0.85;

const $ = (selector) => document.querySelector(selector), canvas = $("#island");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const setText = (element, text) => { if (element.textContent !== text) element.textContent = text; };

// ---- What is saved: under one key, that nothing else uses ----

const SAVE_KEY = "folded_atlas_v1";
function readSave() {
  const save = { best: {}, muted: false, crisp: false, world: "", lore: [], read: [] };
  try {
    const stored = JSON.parse(localStorage.getItem(SAVE_KEY)) ?? {};
    save.muted = stored.muted === true;
    save.crisp = stored.crisp === true;
    // Where things stand in the overworld, which only Blood can read, and the voices of the conches: those heard, and those looked up since.
    if (typeof stored.world === "string") save.world = stored.world;
    for (const list of ["lore", "read"]) if (Array.isArray(stored[list])) save[list] = [...new Set(stored[list].filter((voice) => Number.isInteger(voice) && LETTERS[voice]))];
    for (const [id, moves] of Object.entries(stored.best ?? {})) if (Number.isInteger(moves) && moves > 0) save.best[id] = moves;
  } catch {
    // Unreadable or blocked storage: start afresh.
  }
  return save;
}
const save = readSave();
function keep() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch (error) {
    console.warn("Progress could not be saved:", error);
  }
}

/** For the checks in a browser: what is on screen, and how to time a frame. Nothing in the game uses it. */
export const glimpse = { rate: 1 };

async function start() {
  const foley = new Foley(playFolded, Meadow), camera = new Camera();
  camera.limits = { diorama: 47 * DEGREE, overhead: 88 * DEGREE, yaw: 40 * DEGREE, lowest: 20 * DEGREE, highest: 84 * DEGREE, reach: 120 };
  camera.pitch = camera.limits.diorama;
  const version = new URL(import.meta.url).search;
  const [code, ...models] = await Promise.all([
    fetch("./cardbound.wasm", { cache: "no-store" }).then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status} loading cardbound.wasm`);
      return response.arrayBuffer();
    }),
    ...[...FOLDED_MODELS, ...TORUS_MODELS].map((name) => loadGlb(`./assets/${name}.glb${version}`)),
  ]);
  const blood = (await WebAssembly.instantiate(code, {})).instance.exports;
  blood.__wasm_call_ctors?.();
  const game = blood.folded_init(0n);
  const alloc = (bytes) => {
    const pointer = blood.blood_alloc(bytes, 16) >>> 0;
    if (pointer === 0) throw new Error("blood_alloc failed");
    return pointer;
  };
  const floats = alloc(STATE_FLOATS * 4), tides = alloc(SHORE_FLOATS * 4), bytes = alloc(BYTES);
  // Views are made fresh each time: older ones break if WebAssembly memory grows.
  const readState = () => {
    blood.folded_read_state(game, floats, STATE_FLOATS);
    return new Float32Array(blood.memory.buffer, floats, STATE_FLOATS);
  };
  const readShores = () => {
    blood.folded_read_shores(game, tides, SHORE_FLOATS);
    return new Float32Array(blood.memory.buffer, tides, SHORE_FLOATS);
  };
  const readBytes = (length) => new Uint8Array(blood.memory.buffer, bytes, length).slice();

  const files = Object.fromEntries([...FOLDED_MODELS, ...TORUS_MODELS].map((name, i) => [name, models[i]])), parts = readFoldedParts(files);
  let renderer = new FoldedRenderer(canvas, parts), room = null, lands = [], current = 0, route = [], shown = "", won = false, clock = 0, mirrored = false;
  const count = blood.folded_atlas_count();
  const titles = Array.from({ length: count }, (_, id) => { blood.folded_open_room(game, id); return new TextDecoder().decode(readBytes(blood.folded_read_title(game, bytes, BYTES))); });
  const world = new Overworld({ blood, alloc, foley, parts: readTorusParts(files), solved: Object.keys(save.best).map(Number), heard: save.lore, left: save.world });
  world.furnish(renderer.lend());
  /** Where one is: out in the world, or down in a room. And the way between the two, as { down, t, then }, while on it. */
  let outside = true, passage = null, chart = false;

  // ---- The room in play ----

  function readRoom() {
    const data = readBytes(blood.folded_read_room(game, bytes, BYTES)), [width, height, foldMode, flap] = data, area = width * height;
    return { width, height, foldMode, flap, floors: data.subarray(4, 4 + area), backs: data.subarray(4 + area, 4 + area * 2) };
  }

  function deal(id) {
    if (!blood.folded_open_room(game, id)) return;
    current = id;
    show();
  }

  /** Puts whatever room Blood holds on the screen. */
  function show() {
    const state = readState();
    room = readRoom();
    renderer.load(room);
    const kinds = Array.from({ length: state[11] }, (_, i) => state[34 + i * 6]);
    mirrored = kinds.some((kind) => kind >= 7 && kind <= 10);
    camera.home = kinds.some((kind) => kind === 7 || kind === 9) ? (canvas.clientWidth < 760 ? ASIDE_NARROW : ASIDE) * DEGREE : 0;
    camera.look(camera.overhead);
    lands = [...new Set([...room.floors, ...room.backs].filter((cell) => cell & 15).map((cell) => cell >> 4))].sort();
    // The trees of the Archipelago lean out past its edge.
    camera.reach = [room.width / 2 + (lands.includes(2) ? 0.35 : 0), room.height / 2];
    halt();
    shown = "";
    won = false;
    ui.won.hidden = true;
    if (!outside) dress();
  }

  /** What stands round the room in play: its name, and the buttons that it has a use for. */
  function dress() {
    const state = readState();
    const title = new TextDecoder().decode(readBytes(blood.folded_read_title(game, bytes, BYTES)));
    ui.name.replaceChildren(Object.assign(document.createElement("span"), { textContent: state[12] < 0 ? "✦" : NUMERALS[current] }), ` · ${title.replaceAll("-", "-\u2060")}`);
    document.title = `${title} · Cardbound: The Folded Atlas`;
    ui.biome.hidden = false;
    ui.biome.dataset.land = lands.join("");
    setText(ui.biome, lands.length > 3 ? "Four Lands" : lands.length > 1 ? lands.map((land) => LANDS[land]?.split(" ")[1]).join(" × ") : LANDS[lands[0]] ?? "Uncharted");
    ui.fold.hidden = room.foldMode === 0;
    const here = CAST.map((_, who) => state[16 + who * 6] === 1);
    [...ui.cast.children].forEach((button, who) => { button.hidden = !here[who]; });
    ui.cast.hidden = here.filter(Boolean).length < 2;
    const touch = matchMedia("(pointer: coarse)").matches;
    const hint = state[12] >= 0 && HINTS[current] && !save.best[current] ? HINTS[current][touch ? 1 : 0]
      : room.foldMode && !save.best[current] ? (touch ? "This island is hinged. Fold turns its edge over." : "This island is hinged. F turns its edge over.") : "";
    setText(ui.hint, hint);
    ui.hint.hidden = !hint;
    setText(ui.aloud, `Room ${NUMERALS[current]}, ${title}`);
  }

  function halt() {
    route = [];
    renderer.stage.target = null;
  }

  function send(action) {
    halt();
    foley.unlock();
    blood.folded_input(game, action);
  }

  // ---- What stands round the island ----

  const ui = Object.fromEntries(["name", "biome", "moves", "visuals", "quality", "sound", "waves", "cross", "hint", "won", "tally", "next", "again", "undo", "reset", "fold", "view", "reflect", "ribbon", "cast", "aloud", "trouble", "top", "bottom", "leave", "map", "journal", "charts", "menu", "drawer", "act", "pins", "mist", "whisper", "words", "hush", "book", "page", "shut"].map((id) => [id, $(`#${id}`)]));
  // Six rooms to a chapter.
  for (let id = 0; id < count; id++) {
    if (id % 6 === 0) ui.ribbon.append(document.createElement("div"));
    const button = Object.assign(document.createElement("button"), { type: "button", textContent: NUMERALS[id] ?? id + 1 });
    button.addEventListener("click", () => { foley.unlock(); openDrawer(false); enter(id); });
    ui.ribbon.lastElementChild.append(button);
  }
  CAST.forEach(({ name, ring }, who) => {
    const button = Object.assign(document.createElement("button"), { type: "button", title: `${who + 1}, or Tab` });
    button.style.setProperty("--ring", ring);
    const [first, last] = name.split(" ");
    button.append(document.createElement("i"), Object.assign(document.createElement("span"), { textContent: last ?? first }), Object.assign(document.createElement("kbd"), { textContent: who + 1 }));
    button.setAttribute("aria-label", name);
    button.addEventListener("click", () => send(CHOOSE + who));
    ui.cast.append(button);
  });
  function showRibbon() {
    [...ui.ribbon.querySelectorAll("button")].forEach((button, id) => {
      const done = Boolean(save.best[id]), star = world.world.stars.findIndex(({ room }) => room === id), open = done || star < 0 || world.isKnown(star);
      button.classList.toggle("done", done);
      button.disabled = !open;
      button.title = open ? titles[id] : "";
      button.setAttribute("aria-label", open ? `Room ${NUMERALS[id]}, ${titles[id]}${done ? ", complete" : ""}` : `Room ${NUMERALS[id]}, not found yet`);
      if (!outside && id === current) button.setAttribute("aria-current", "true"); else button.removeAttribute("aria-current");
    });
  }
  function showSettings() {
    setText(ui.quality, save.crisp ? "Crisp" : "High");
    ui.visuals.setAttribute("aria-label", `Visuals: ${save.crisp ? "Crisp" : "High"}`);
    ui.sound.setAttribute("aria-pressed", save.muted);
    ui.waves.style.display = save.muted ? "none" : "";
    ui.cross.style.display = save.muted ? "" : "none";
    renderer.crisp = world.renderer.crisp = save.crisp;
    foley.setMuted(save.muted);
  }
  ui.visuals.addEventListener("click", () => { save.crisp = !save.crisp; keep(); freshPace(); showSettings(); });
  ui.sound.addEventListener("click", () => { save.muted = !save.muted; keep(); foley.unlock(); showSettings(); });
  ui.undo.addEventListener("click", () => (outside ? world.undo() : send(UNDO)));
  ui.reset.addEventListener("click", () => (outside ? world.reset() : send(RESET)));
  ui.again.addEventListener("click", () => { send(RESET); canvas.focus({ preventScroll: true }); });
  ui.fold.addEventListener("click", () => send(FOLD));
  ui.reflect.addEventListener("click", (event) => { if (outside) world.reflect(); else send(REFLECT); if (event.detail > 0) canvas.focus({ preventScroll: true }); });
  ui.view.addEventListener("click", () => camera.look(!camera.overhead));
  ui.next.addEventListener("click", () => { leave(); canvas.focus({ preventScroll: true }); });
  ui.leave.addEventListener("click", leave);
  ui.map.addEventListener("click", () => openMap(!chart));
  ui.journal.addEventListener("click", () => openBook(ui.book.hidden));
  ui.shut.addEventListener("click", () => openBook(false));
  ui.menu.addEventListener("click", () => openDrawer(ui.drawer.hidden));
  ui.hush.addEventListener("click", () => { ui.whisper.hidden = true; canvas.focus({ preventScroll: true }); });
  ui.act.addEventListener("click", (event) => { if (event.detail > 0) canvas.focus({ preventScroll: true }); act(); });

  // A button pressed with a mouse or a finger hands the keys back to the island. One pressed from the keyboard keeps them.
  for (const bar of [ui.top, ui.bottom]) bar.addEventListener("click", (event) => { if (event.detail > 0) canvas.focus({ preventScroll: true }); });

  function showState(state) {
    // The button is there only while a mirror would answer, and stays while whoever asked is still on the way across.
    const asking = readShores()[6];
    if (state[5] || asking || !state[10]) ui.reflect.hidden = !asking || state[5] === 1;
    if (asking) setText(ui.reflect.querySelector("span"), ASKING[asking]);
    const key = `${state[1]} ${state[2]} ${state[3]} ${state[4]} ${state[5]} ${camera.overhead}`;
    if (key === shown) return;
    shown = key;
    margins();
    setText(ui.moves, `Moves: ${state[3]}`);
    ui.undo.disabled = state[4] !== 1;
    setText(ui.fold.lastElementChild, state[1] ? "Unfold" : "Fold");
    ui.view.setAttribute("aria-pressed", camera.overhead);
    setText(ui.view.lastElementChild, camera.overhead ? "Diorama" : "Overhead");
    [...ui.cast.children].forEach((button, who) => button.setAttribute("aria-pressed", who === state[2]));
    if (state[3] > 0) ui.hint.hidden = true;
    if (state[5] !== 1) { won = false; ui.won.hidden = true; }
  }

  // ---- Out in the world ----

  /** What Enter does where the Cartographer stands. */
  function act() {
    if (!outside || passage || chart) return;
    if (world.star >= 0) enter(world.world.stars[world.star].room);
    else if (world.state[9] === 2) world.turnBridge();
  }

  /** Down into a room. Its island is built while the world is still on screen. */
  function enter(id) {
    if (passage) return;
    if (chart) openMap(false);
    ui.whisper.hidden = true;
    world.halt();
    world.held = [];
    // A room that was left half way is as it was.
    const same = room && id === current && !won && blood.folded_read_state(game, floats, STATE_FLOATS) && readState()[12] === id && readState()[5] !== 1;
    if (same) { halt(); shown = ""; } else deal(id);
    if (!outside) return;
    foley.play(DEEDS.DIVE);
    passage = { down: true, t: 0 };
  }

  /** Back up, onto the very cell that one went down from. */
  function leave() {
    if (outside || passage) return;
    halt();
    ui.won.hidden = true;
    foley.play(DEEDS.RISE);
    passage = { down: false, t: 0 };
  }

  function cross(out) {
    outside = out;
    freshPace();
    document.body.classList.toggle("roomy", !out);
    for (const id of ["leave", "view"]) ui[id].hidden = out;
    ui.charts.hidden = !out;
    if (out) {
      for (const id of ["fold", "cast", "won", "hint", "reflect"]) ui[id].hidden = true;
      ui.undo.title = "Z or Backspace";
      document.title = "Cardbound: The Folded Atlas";
      place = "";
    } else {
      for (const id of ["act", "hint"]) ui[id].hidden = true;
      shown = "";
      dress();
    }
    framed = "";
    showRibbon();
    margins();
  }

  function openMap(open) {
    if (!outside || passage || chart === open) return;
    chart = world.camera.overhead = open;
    foley.unlock();
    foley.play(DEEDS.RISE);
    world.halt();
    world.held = [];
    ui.map.setAttribute("aria-pressed", open);
    setText(ui.map.lastElementChild, open ? "Back" : "Map");
    ui.act.hidden = ui.reflect.hidden = true;
    place = "";
    setText(ui.aloud, open ? "The map of the world. Choose a star that you have stood on to go there." : "Back in the world");
  }

  function openBook(open) {
    if (ui.book.hidden === !open) return;
    foley.unlock();
    openDrawer(false);
    ui.book.hidden = !open;
    ui.journal.setAttribute("aria-expanded", open);
    if (!open) return void canvas.focus({ preventScroll: true });
    ui.whisper.hidden = true;
    fillJournal(ui.page, save.lore, save.lore.filter((voice) => !save.read.includes(voice)));
    save.read = [...save.lore];
    keep();
    ui.journal.classList.remove("news");
    ui.shut.focus({ preventScroll: true });
  }
  function openDrawer(open) {
    if (ui.drawer.hidden === !open) return;
    if (open) { showRibbon(); openBook(false); }
    ui.drawer.hidden = !open;
    ui.menu.setAttribute("aria-expanded", open);
  }

  /** A conch has spoken: its words stand in the margin for a while, and stay in the journal. */
  let hushed = 0;
  function whisper(voice) {
    const { name, text } = LETTERS[voice];
    setText(ui.words, `“${text}”`);
    ui.whisper.hidden = false;
    hushed = performance.now() + 5000 + text.length * 62;
    if (save.lore.includes(voice)) return;
    save.lore.push(voice);
    ui.journal.classList.add("news");
    setText(ui.aloud, `${name}. ${text}`);
  }

  // One button on the map for each star that is known of, one for the Spire, and a dot for the Cartographer.
  const pins = world.world.stars.map(({ room: id }, star) => {
    const button = Object.assign(document.createElement("button"), { type: "button", textContent: NUMERALS[id] ?? id + 1 });
    button.addEventListener("click", () => travel(star));
    ui.pins.append(button);
    return button;
  });
  const spire = Object.assign(document.createElement("button"), { type: "button", textContent: "Spire", className: "spire" });
  spire.style.margin = "-46px 0 0 -28px";
  spire.addEventListener("click", () => travel(-1));
  const you = document.createElement("i");
  ui.pins.append(spire, you);
  function travel(star) {
    if (!chart || !world.travel(star)) return void foley.play(DEEDS.BUMP);
    openMap(false);
    canvas.focus({ preventScroll: true });
  }
  function showPins() {
    ui.pins.hidden = !chart || world.camera.risen < 0.75;
    if (ui.pins.hidden) return;
    const wide = canvas.clientWidth, high = canvas.clientHeight, put = (element, spot, tall) => { const { x, y } = world.whereIs(spot, wide, high, tall); element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; };
    world.world.stars.forEach((star, i) => {
      const known = world.isKnown(i), awake = world.isAwake(i);
      pins[i].hidden = !known;
      if (!known) return;
      pins[i].className = awake ? "awake" : "asleep";
      const label = `Go to ${NUMERALS[star.room]}, ${titles[star.room]}${awake ? ", awake" : ""}`;
      if (pins[i].title !== label) { pins[i].title = label; pins[i].setAttribute("aria-label", label); }
      put(pins[i], star, 0.6);
    });
    put(spire, world.world.home, 0.2);
    put(you, { col: world.state[0], row: world.state[1] }, 0.2);
  }

  let place = "", saved = "", told = false, stirred = false;
  /** Everything round the picture that follows from where the Cartographer stands. */
  function showWorld(events) {
    const { state } = world, awake = world.world.stars.filter((_, i) => world.isAwake(i)).length;
    // Goes by what was heard, and not by where one stands: a frame can be long enough to have walked on.
    if (events & DEEDS.VOICE) world.world.conches.forEach(({ voice }, i) => { if (world.isHeard(i) && !save.lore.includes(voice)) whisper(voice); });
    if (!ui.whisper.hidden && performance.now() > hushed) ui.whisper.hidden = true;
    // Kept as soon as everything has come to rest, and at once if something was found.
    if (events || state[5]) stirred = true;
    if (stirred && !state[5] || events & (DEEDS.VOICE | DEEDS.UNVEIL)) { stirred = Boolean(state[5]); stash(); }
    const settled = !passage && !chart, star = settled ? world.star : -1, hinge = settled && state[9] === 2, land = LANDS[world.here];
    const key = [star, hinge, chart, land, awake, state[7], state[12], world.resettable(), star >= 0 && world.isAwake(star), state[5] && hinge].join();
    if (key === place) return;
    const before = ui.act.hidden;
    place = key;
    ui.name.replaceChildren(chart ? "The World, Entire" : "The Folded Atlas");
    ui.biome.hidden = chart;
    ui.biome.dataset.land = world.here;
    setText(ui.biome, land);
    setText(ui.moves, awake ? `✦ ${awake} awake` : "");
    ui.undo.disabled = !state[7] || chart;
    ui.reset.disabled = !world.resettable() || chart;
    ui.reset.title = "R: puts what was moved in this land back where it was. Stars and letters stay yours.";
    ui.act.hidden = star < 0 && !hinge;
    ui.reflect.hidden = !settled || !state[12] || !ui.act.hidden;
    setText(ui.reflect.querySelector("span"), "Reflect");
    if (star >= 0) {
      const { room: id } = world.world.stars[star];
      ui.act.classList.toggle("waking", !world.isAwake(star));
      setText(ui.act.children[1], `${NUMERALS[id]} · ${titles[id].replaceAll("-", "\u2011")}`);
      setText(ui.act.children[2], "Enter");
      ui.act.setAttribute("aria-label", `Enter room ${NUMERALS[id]}, ${titles[id]}`);
      if (before) setText(ui.aloud, `A Star-Blossom: room ${NUMERALS[id]}, ${titles[id]}`);
    } else if (hinge) {
      ui.act.classList.remove("waking");
      setText(ui.act.children[1], "Turn the bridge");
      setText(ui.act.children[2], "F");
      ui.act.setAttribute("aria-label", "Turn the bridge on its hinge");
    }
    margins();
  }
  function stash() {
    const file = world.file();
    if (file === saved && told === save.lore.length) return;
    saved = save.world = file;
    told = save.lore.length;
    keep();
  }

  addEventListener("pagehide", stash);
  document.addEventListener("visibilitychange", () => { if (document.hidden) stash(); });

  /** Shown once the Cartographer has come to rest on the star. */
  function celebrate(state) {
    won = true;
    const moves = state[3], built = state[12] >= 0, last = built && current === count - 1;
    if (built && !(save.best[current] <= moves)) { save.best[current] = moves; keep(); }
    // Its star wakes, out in the world.
    if (built && world.awaken(current)) stash();
    showRibbon();
    const all = built && Array.from({ length: count }, (_, id) => save.best[id]).every(Boolean);
    setText($("#won-title"), all && last ? "The Atlas is whole again" : "The star is awake");
    setText(ui.tally, `${ui.name.textContent} in ${moves} moves`);
    ui.won.hidden = false;
    ui.next.focus({ preventScroll: true });
    setText(ui.aloud, `Room complete in ${moves} moves`);
  }

  // ---- Keys, fingers and the mouse ----

  window.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase(), on = event.target instanceof Element && event.target.closest("button, a");
    if (key === "escape") {
      if (!ui.book.hidden) openBook(false);
      else if (!ui.drawer.hidden) openDrawer(false);
      else if (chart) openMap(false);
      else if (!outside) leave();
      else ui.whisper.hidden = true;
      return;
    }
    if (key === "j" && !event.repeat && (outside || !ui.book.hidden)) return openBook(ui.book.hidden);
    if (!ui.book.hidden || passage) return;
    // Whoever tabs through the buttons with Shift, or presses one, means the button.
    if (key === "tab" && (event.shiftKey || on)) return;
    if ((key === " " || key === "enter") && on) return;
    if (outside) {
      if (key === "m") { if (!event.repeat) openMap(!chart); return; }
      if (chart) return;
      if (WAYS[key]) {
        event.preventDefault();
        if (!event.repeat) world.press(WAYS[key]);
      } else if (event.repeat) {
        if (key === " ") event.preventDefault();
      } else if (key === "enter" || key === " " || key === "f") {
        event.preventDefault();
        if (key !== "f" || world.state[9] === 2) act();
      } else if (key === "e") world.reflect();
      else if (key === "z" || key === "backspace") world.undo();
      else if (key === "r") world.reset();
      return;
    }
    if (key === "v") { if (!event.repeat) camera.look(!camera.overhead); return; }
    if (key === "enter" && !ui.won.hidden) return void ui.next.click();
    const action = KEYS[key];
    if (!action) return;
    if (action === CYCLE && ui.cast.hidden) return;
    event.preventDefault();
    // A key held down goes on once the last step is over, but folds and switches only once.
    if (event.repeat && (action > UNDO || readState()[10])) return;
    send(action);
  });

  window.addEventListener("keyup", (event) => { const way = WAYS[event.key.toLowerCase()]; if (way) world.release(way); });
  window.addEventListener("blur", () => { world.held = []; });

  const at = (event) => { const box = canvas.getBoundingClientRect(); return [event.clientX - box.left, event.clientY - box.top]; };
  /** What is under a point of the page: a companion, or a cell. */
  function pick([x, y]) {
    const state = readState(), { stage } = renderer, wide = canvas.clientWidth, high_ = canvas.clientHeight;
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
    const { from, way } = camera.screenToWorldRay(x, y, wide, high_), t = -from[1] / way[1];
    const col = Math.round(from[0] + way[0] * t + (room.width - 1) / 2), row = Math.round(from[2] + way[2] * t + (room.height - 1) / 2);
    const inside = t > 0 && col >= 0 && row >= 0 && col < room.width && row < room.height && stage.island.floorAt(col, row, state[1] === 1) !== 0;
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

  function tap(point) {
    foley.unlock();
    const { who, cell, state, across } = pick(point);
    if (who >= 0 && who !== state[2]) return send(CHOOSE + who);
    if (state[5]) return;
    if (across) return send(REFLECT);
    if (!cell) return;
    const steps = blood.folded_find_walk_path(game, cell.col, cell.row, bytes, BYTES);
    if (steps) {
      halt();
      route = [...readBytes(steps)];
      renderer.stage.target = cell;
      return;
    }
    // Right beside whoever has the move, lean on it, to show that it will not give.
    const own = 16 + state[2] * 6, dx = cell.col - Math.round(state[own + 1]), dy = cell.row - Math.round(state[own + 2]);
    if (Math.abs(dx) + Math.abs(dy) === 1) send(dx === 1 ? 2 : dx === -1 ? 4 : dy === 1 ? 3 : 1);
    else foley.play(DEEDS.BUMP);
  }

  /** Closer, or further off. Out in the world, far enough off is the map, and close enough to that is the world again. */
  function pinch(by) {
    if (!outside) return camera.pinch(by);
    if (passage) return;
    const own = world.camera;
    if (chart) {
      own.lens = Math.min(Math.max(own.lens * by, 0.9), 2.2);
      if (own.lens > 2.15 && by > 1) { openMap(false); own.zoom = 1; }
    } else {
      own.zoom = Math.min(Math.max(own.zoom * by, 0.72), 1.6);
      if (own.zoom < 0.75 && by < 1) { openMap(true); own.zoom = 1; }
    }
  }

  const fingers = new Map();
  let spread = 0, moved = false;
  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    if (!fingers.size) moved = false;
    fingers.set(event.pointerId, { from: at(event), last: at(event) });
    if (fingers.size > 1) moved = true;
    spread = 0;
  });
  canvas.addEventListener("pointermove", (event) => {
    const finger = fingers.get(event.pointerId), here = at(event);
    if (!finger) {
      if (event.pointerType !== "mouse" || passage) return;
      if (outside) world.renderer.stage.hover = chart ? null : world.pick(here, canvas.clientWidth, canvas.clientHeight);
      else renderer.stage.hover = pick(here).cell;
      return;
    }
    if (Math.hypot(here[0] - finger.from[0], here[1] - finger.from[1]) > WOBBLE) moved = true;
    if (moved && fingers.size === 1 && outside && chart) world.camera.slide((here[0] - finger.last[0]) / canvas.clientHeight, (here[1] - finger.last[1]) / canvas.clientHeight);
    else if (moved && fingers.size === 1) (outside ? world.camera : camera).drag((finger.last[0] - here[0]) * 0.005, (here[1] - finger.last[1]) * 0.005);
    finger.last = here;
    if (fingers.size === 2) {
      const [a, b] = [...fingers.values()].map(({ last }) => last), wide = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (spread) pinch(wide / spread);
      spread = wide;
    }
  });
  canvas.addEventListener("pointerup", (event) => {
    const finger = fingers.get(event.pointerId);
    fingers.delete(event.pointerId);
    spread = 0;
    if (!finger || moved || passage) return;
    openDrawer(false);
    if (!outside) return tap(at(event));
    if (chart) return void foley.unlock();
    if (world.tap(at(event), canvas.clientWidth, canvas.clientHeight)) act();
  });
  canvas.addEventListener("pointercancel", (event) => { fingers.delete(event.pointerId); spread = 0; });
  canvas.addEventListener("pointerleave", () => { renderer.stage.hover = world.renderer.stage.hover = null; });
  canvas.addEventListener("wheel", (event) => { event.preventDefault(); pinch(Math.exp(-event.deltaY * 0.001)); }, { passive: false });

  let lost = false;
  canvas.addEventListener("webglcontextlost", (event) => { event.preventDefault(); lost = true; });
  canvas.addEventListener("webglcontextrestored", () => {
    renderer = new FoldedRenderer(canvas, parts);
    if (room) renderer.load(room);
    world.furnish(renderer.lend());
    showSettings();
    lost = false;
  });

  // ---- Every frame ----

  // High gives up some of its sharpness if frames come late, and takes it back when they have not for a while.
  const LATE_MS = 1000 / 48, LOT = 45;
  let sharpness = 1, seen = 0, late = 0, smooth = 0, patience = 4;
  function freshPace() { sharpness = 1; seen = late = smooth = 0; patience = 4; }
  function pace(ms) {
    if (save.crisp || document.hidden || ms > 250) return;
    seen++;
    if (ms > LATE_MS) late++;
    if (seen < LOT) return;
    const share = late / seen;
    seen = late = 0;
    smooth = share < 0.03 ? smooth + 1 : 0;
    if (share > 0.1 && sharpness > 0.65) sharpness -= 0.1;
    else if (smooth >= patience && sharpness < 0.95) { sharpness += 0.1; smooth = 0; patience *= 2; }
  }
  function resize() {
    const dense = window.devicePixelRatio || 1, ratio = save.crisp ? Math.min(dense, 1) * (canvas.clientWidth > WIDE ? WIDE_SHARE : 1) : Math.min(dense, 2) * sharpness;
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio)), height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
  }
  /** Keeps the island clear of what stands above and below it. */
  function margins() {
    const high = canvas.clientHeight, narrow = canvas.clientWidth < 760;
    const above = (narrow ? ui.top.offsetHeight + 26 : camera.overhead ? ui.top.offsetHeight + 24 : 44) / high, under = (ui.bottom.offsetHeight + (narrow ? 24 : 30) + (mirrored ? 40 : 0)) / high;
    const { camera: far } = world;
    // The middle of the play lies between the bars, and a little low, as there is more to see ahead than behind.
    far.shift = [(narrow ? 0.02 : 0.10) - (ui.bottom.offsetHeight / high) * (narrow ? 0.9 : 0.5), ((ui.top.offsetHeight - ui.bottom.offsetHeight) / high) * 0.9];
    camera.room = [Math.min(above, 0.24), Math.min(under, narrow ? 0.42 : 0.3)];
    document.body.style.setProperty("--bar", `${ui.bottom.offsetHeight}px`);
  }
  new ResizeObserver(() => { margins(); freshPace(); }).observe(document.body);
  for (const bar of [ui.top, ui.bottom]) new ResizeObserver(margins).observe(bar);

  let previous = performance.now(), framed = "";
  /** The way down into a star, and up again: half of it out in the world, half over the island, and light in between. */
  function travelOn(ms) {
    const { down } = passage, was = passage.t, t = (passage.t = calm.matches ? 1 : Math.min(was + ms / 440, 1)), half = 0.52, deep = down ? t : 1 - t;
    if (was < half && t >= half || calm.matches) cross(!down);
    if (outside) world.camera.dive = { to: world.heart(), t: eased(0, half, deep) };
    camera.approach = outside ? 1 : 1 - 0.36 * (1 - eased(half, 1, deep));
    ui.mist.style.opacity = t === 1 ? 0 : Math.pow(1 - Math.min(Math.abs(deep - half) / 0.3, 1), 0.8).toFixed(3);
    if (t < 1) return;
    world.camera.dive = null;
    camera.approach = 1;
    passage = null;
    place = "";
  }
  function frame(now) {
    const ms = Math.max(now - previous, 0);
    previous = now;
    if (lost) return void requestAnimationFrame(frame);
    if (passage) travelOn(ms);
    pace(ms);
    resize();
    if (!calm.matches) clock += Math.min(ms, 100) / 1000;
    if (outside) {
      showWorld(world.tick(ms * glimpse.rate, Boolean(passage) || chart));
      world.draw(Math.min(ms, 100), clock, canvas.width / canvas.height, calm.matches);
      showPins();
      return void requestAnimationFrame(frame);
    }
    blood.folded_tick(game, ms * glimpse.rate);
    const events = blood.folded_take_events(game);
    if (events) foley.play(events);
    // A step at a time, and no further once anything out of the ordinary has happened.
    if (events & (DEEDS.LAUNCH | DEEDS.BUMP | DEEDS.REFLECT | DEEDS.SAIL)) halt();
    let state = readState();
    if (route.length && !state[10]) {
      blood.folded_input(game, route.shift());
      state = readState();
    } else if (!route.length && renderer.stage.target && !state[10]) {
      halt();
    }
    showState(state);
    if (state[5] === 1 && !state[10] && !won) celebrate(state);

    const { stage } = renderer;
    stage.still = calm.matches;
    stage.pose(state, Math.min(ms, 100), clock, readShores());
    camera.tick(ms);
    camera.corners = stage.corners;
    // Finding the right distance takes a while, and most frames stand where the last one did.
    const framing = [canvas.width / canvas.height, camera.pitch, camera.yaw, camera.zoom, camera.approach, camera.room, camera.reach, camera.corners].join();
    if (framing !== framed) camera.frame(canvas.width / canvas.height);
    framed = framing;
    renderer.draw(camera, clock);
    requestAnimationFrame(frame);
  }

  Object.assign(glimpse, { blood, game, camera, readState, readShores, pick, world, enter, leave, openMap, outside: () => outside, busy: () => Boolean(passage),
    deal: (id) => { if (outside) { deal(id); passage = null; world.camera.dive = null; cross(false); } else deal(id); }, draw: () => renderer.draw(camera, clock), size: () => [canvas.width, canvas.height], stage: () => renderer.stage,
    /** Deals a room from the bytes of any FOLD file. */
    deck(file) { new Uint8Array(blood.memory.buffer, bytes, BYTES).set(file); const ok = blood.folded_load_binary(game, bytes, file.length); if (ok) show(); return ok === 1; } });
  showSettings();
  if (save.lore.some((voice) => !save.read.includes(voice))) ui.journal.classList.add("news");
  cross(true);
  if (!save.world) {
    setText(ui.hint, matchMedia("(pointer: coarse)").matches ? "Tap the ground to walk." : "Arrow keys or a click to walk. M for the map.");
    ui.hint.hidden = false;
    setTimeout(() => { if (outside) ui.hint.hidden = true; }, 7000);
  }
  requestAnimationFrame(frame);
}

start().catch((error) => {
  console.error(error);
  setText($("#reason"), `${error.message}. Reload the page to try again; nothing that you have saved is lost.`);
  $("#trouble").hidden = false;
});
