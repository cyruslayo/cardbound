// The shell of the Folded Atlas: sends codes and frame times to Blood, reads flat numbers back, and hands them to the renderer.
// Every rule, route and easing is in core/folded_*.blood. The overworld round the rooms has a shell of its own, in overworld.js: this holds
// the two together, and everything that stands round the picture.

import { DEEDS, Foley, Meadow, playFolded } from "./audio.js";
import { readPack, writePack } from "./fold_file.js";
import { Camera } from "./gl_camera.js";
import { FOLDED_MODELS, FoldedRenderer, readFoldedParts } from "./gl_folded.js";
import { loadGlb } from "./gl_gltf.js";
import { smooth as eased } from "./gl_math.js";
import { TORUS_MODELS, readTorusParts } from "./gl_torus.js";
import { LETTERS, fillJournal } from "./journal_folded.js";
import { Overworld, WAYS } from "./overworld.js";
import { ASKING, CAST, CHOOSE, CYCLE, FOLD, KEYS, Pace, REFLECT, RESET, RoomPlay, UNDO, WOBBLE, codes, fetchModels, nameLands, wakeBlood } from "./room_play.js";

const LANDS = ["Paper Citadel", "Prism Canyons", "Mirror Archipelago", "Tiderunner Shoals"];
/** The constellations that come with the game. Their rooms and stars are read from there, and it plays on without any that does not arrive. */
const PACKS = ["constellation_01"];
/** From this slot on lie the rooms that a player has brought along. */
const GUESTS = 512;
/** Said once on an island that has not been solved yet: with keys, and with a finger. */
const HINTS = {
  0: ["Arrow keys or a click to walk. Tab changes who you lead.", "Tap the floor to walk, and tap a companion to lead them."],
  6: ["Stand in line with a Standing Mirror, and E crosses it to your silver ghost.", "Stand in line with a Standing Mirror, then tap your silver ghost to cross."],
  7: ["An Echo Mirror keeps your image. E calls it up, and it steps as you do.", "An Echo Mirror keeps your image. Call it up, and it steps as you do."],
  8: ["A boulder pushed onto water skips until something stops it.", "A boulder pushed onto water skips until something stops it."],
  9: ["Foam shows which way a Current runs. Whatever floats goes with it.", "Foam shows which way a Current runs. Whatever floats goes with it."],
  10: ["A raft carries whatever is put on it.", "A raft carries whatever is put on it."],
};
const $ = (selector) => document.querySelector(selector), canvas = $("#island");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const roman = (n) => [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]].reduce(([left, text], [worth, letter]) => { while (left >= worth) [left, text] = [left - worth, text + letter]; return [left, text]; }, [n, ""])[1];
/** What a room is called for short: its number, or a star for one from outside. */
const numeral = (id) => (id < 0 || id >= GUESTS ? "✦" : roman(id + 1));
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

// Rooms that were brought along are no progress, and lie under a key of their own: the bytes of one pack.
const GUEST_KEY = "folded_atlas_guests_v1";
const toText = (bytes) => btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
const toBytes = (text) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));

/** For the checks in a browser: what is on screen, and how to time a frame. Nothing in the game uses it. */
export const glimpse = { rate: 1 };

async function start() {
  const foley = new Foley(playFolded, Meadow), camera = new Camera(), version = new URL(import.meta.url).search;
  const fetchPack = (name) => fetch(`./packs/${name}.foldpack${version}`).then((response) => (response.ok ? response.arrayBuffer() : null)).then((data) => data && new Uint8Array(data)).catch(() => null);
  const [heart, files, ...packs] = await Promise.all([wakeBlood(), fetchModels([...FOLDED_MODELS, ...TORUS_MODELS], loadGlb, version), ...PACKS.map(fetchPack)]);
  const { blood, alloc, give } = heart, parts = readFoldedParts(files), play = new RoomPlay({ blood, alloc, give, foley, camera, canvas }), links = codes(heart);
  const { game } = play, readState = () => play.readState();
  play.renderer = new FoldedRenderer(canvas, parts);

  // ---- Every room there is ----

  /** The rooms that come with the game, by their numbers, and what they are called. Those of a constellation have the numbers of their slots. */
  const chapters = [{ rooms: Array.from({ length: blood.folded_atlas_count() }, (_, id) => id) }], titles = {};
  const good = packs.filter((data) => data && give(data, (at, long) => blood.folded_register_pack(game, at, long)));
  for (const data of good) { const { title, rooms } = readPack(data); chapters.push({ title, rooms: rooms.map(({ slot }) => slot) }); }
  const count = chapters[0].rooms.length, atlas = chapters.flatMap(({ rooms }) => rooms);
  for (const id of atlas) { play.open(id); titles[id] = play.title; }
  /** Those that a player has brought along, as { slot, file }. */
  let guests = [];

  let current = 0, shown = "", won = false, clock = 0;
  /** The code of the room that a link led to, while that is in play. */
  let shared = null;
  const world = new Overworld({ blood, alloc, give, packs: good, foley, parts: readTorusParts(files), solved: Object.keys(save.best).map(Number), heard: save.lore, left: save.world });
  world.furnish(play.renderer.lend());
  /** Where one is: out in the world, or down in a room. And the way between the two, as { down, t, then }, while on it. */
  let outside = true, passage = null, chart = false;

  // ---- The room in play ----

  function deal(id) {
    if (!play.open(id)) return;
    current = id;
    show();
  }

  /** Puts whatever room Blood holds on the screen. */
  function show() {
    play.show();
    shared = null;
    shown = "";
    won = false;
    ui.won.hidden = true;
    if (!outside) dress();
  }

  /** What stands round the room in play: its name, and the buttons that it has a use for. */
  function dress() {
    const state = readState(), { title, lands } = play, built = state[12] >= 0, own = built && state[12] < GUESTS;
    ui.name.replaceChildren(Object.assign(document.createElement("span"), { textContent: numeral(state[12]) }), ` · ${title.replaceAll("-", "-\u2060")}`);
    document.title = `${title} · Cardbound: The Folded Atlas`;
    ui.biome.hidden = false;
    ui.biome.dataset.land = lands.join("");
    setText(ui.biome, nameLands(lands));
    ui.shared.hidden = !shared;
    ui.fold.hidden = play.room.foldMode === 0;
    const here = CAST.map((_, who) => state[16 + who * 6] === 1);
    [...ui.cast.children].forEach((button, who) => { button.hidden = !here[who]; });
    ui.cast.hidden = here.filter(Boolean).length < 2;
    const touch = matchMedia("(pointer: coarse)").matches;
    const hint = own && HINTS[current] && !save.best[current] ? HINTS[current][touch ? 1 : 0]
      : play.room.foldMode && !(own && save.best[current]) ? (touch ? "This island is hinged. Fold turns its edge over." : "This island is hinged. F turns its edge over.") : "";
    setText(ui.hint, hint);
    ui.hint.hidden = !hint;
    setText(ui.aloud, own ? `Room ${numeral(current)}, ${title}` : `${title}, a room that ${shared ? "was shared with you" : "you brought along"}`);
  }

  const send = (action) => play.send(action);

  // ---- What stands round the island ----

  const ui = Object.fromEntries(["name", "biome", "moves", "visuals", "quality", "sound", "waves", "cross", "hint", "won", "tally", "next", "again", "undo", "reset", "fold", "view", "reflect", "ribbon", "cast", "aloud", "trouble", "top", "bottom", "leave", "map", "journal", "charts", "menu", "drawer", "act", "pins", "mist", "whisper", "words", "hush", "book", "page", "shut", "shared", "remix", "onward", "notice", "news", "dismiss", "guests", "bring", "bringing", "forget", "wonder"].map((id) => [id, $(`#${id}`)]));
  // Six rooms to a line in the Atlas itself, and a chapter for each constellation.
  const buttons = new Map();
  const openFrom = (id) => () => { foley.unlock(); openDrawer(false); enter(id); };
  for (const { title, rooms } of chapters) {
    if (title) ui.ribbon.append(Object.assign(document.createElement("h3"), { textContent: title }));
    rooms.forEach((id, i) => {
      if (i % 6 === 0 && !title || i === 0) ui.ribbon.append(Object.assign(document.createElement("div"), { className: title ? "wide" : "" }));
      const button = Object.assign(document.createElement("button"), { type: "button", textContent: numeral(id) });
      button.addEventListener("click", openFrom(id));
      ui.ribbon.lastElementChild.append(button);
      buttons.set(id, button);
    });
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
    for (const [id, button] of buttons) {
      const done = Boolean(save.best[id]), star = world.world.stars.findIndex(({ room }) => room === id), open = done || star < 0 || world.isKnown(star);
      button.classList.toggle("done", done);
      button.disabled = !open;
      button.title = open ? titles[id] : "";
      button.setAttribute("aria-label", open ? `Room ${numeral(id)}, ${titles[id]}${done ? ", complete" : ""}` : `Room ${numeral(id)}, not found yet`);
      if (!outside && !shared && id === current) button.setAttribute("aria-current", "true"); else button.removeAttribute("aria-current");
    }
  }
  function showSettings() {
    setText(ui.quality, save.crisp ? "Crisp" : "High");
    ui.visuals.setAttribute("aria-label", `Visuals: ${save.crisp ? "Crisp" : "High"}`);
    ui.sound.setAttribute("aria-pressed", save.muted);
    ui.waves.style.display = save.muted ? "none" : "";
    ui.cross.style.display = save.muted ? "" : "none";
    play.renderer.crisp = world.renderer.crisp = pace.crisp = save.crisp;
    foley.setMuted(save.muted);
  }
  ui.visuals.addEventListener("click", () => { save.crisp = !save.crisp; keep(); pace.fresh(); showSettings(); });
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

  // ---- Rooms from outside ----

  /** Says something in passing, over whatever is on screen. */
  function notify(text, bad = false) {
    setText(ui.news, text);
    ui.notice.classList.toggle("bad", bad);
    ui.notice.hidden = false;
  }
  ui.dismiss.addEventListener("click", () => { ui.notice.hidden = true; canvas.focus({ preventScroll: true }); });
  const tidyAddress = () => { if (location.hash) history.replaceState(null, "", location.pathname + location.search); };
  const toStudio = () => { location.href = `./studio.html#room=${shared}`; };
  ui.remix.addEventListener("click", toStudio);
  ui.wonder.addEventListener("click", toStudio);
  ui.onward.addEventListener("click", leave);

  /** Goes straight into the room that a link carries. One that is damaged changes nothing, and is said in words. */
  function followLink() {
    const file = links.fromHash(location.hash);
    if (file === undefined) return;
    if (!file || !play.deal(file)) {
      tidyAddress();
      return notify("That link does not hold a whole room. A letter may have been lost on the way: ask for it again. Your own Atlas is untouched.", true);
    }
    ui.notice.hidden = ui.whisper.hidden = true;
    openBook(false);
    openDrawer(false);
    if (chart) openMap(false);
    world.halt();
    world.held = [];
    passage = world.camera.dive = null;
    camera.approach = 1;
    ui.mist.style.opacity = 0;
    show();
    shared = links.write(file);
    if (outside) cross(false); else { dress(); showRibbon(); }
    margins();
  }
  addEventListener("hashchange", followLink);

  /** Lists the rooms that were brought along. They are played like any other, but wake no star and are not part of the Atlas. */
  function showGuests() {
    ui.guests.replaceChildren(...guests.map(({ slot, name }) => {
      const button = Object.assign(document.createElement("button"), { type: "button", textContent: name });
      button.addEventListener("click", openFrom(slot));
      return button;
    }));
    $("#shelf").hidden = ui.guests.hidden = ui.forget.hidden = !guests.length;
  }
  /** Takes the rooms of a FOLD file or a pack in, next to those already there. Returns how many were new, or -1 if Blood finds anything wrong. */
  function welcome(data) {
    const single = give(data, (at, long) => blood.folded_room_fault(at, long)) === 0;
    if (!single && give(data, (at, long) => blood.folded_pack_fault(at, long)) !== 0) return -1;
    let fresh = 0;
    for (const file of single ? [data] : readPack(data).rooms.map(({ file }) => file)) {
      const slot = GUESTS + guests.length;
      if (guests.some((own) => own.file.length === file.length && own.file.every((byte, i) => byte === file[i]))) continue;
      if (!give(file, (at, long) => blood.folded_register_room_slot(game, slot, at, long))) break;
      guests.push({ slot, file, name: nameOf(file) });
      fresh++;
    }
    return fresh;
  }
  const nameOf = (file) => new TextDecoder().decode(file.subarray(file.length - 2 - file[9], file.length - 2)) || "Untitled";
  function keepGuests() {
    try {
      if (guests.length) localStorage.setItem(GUEST_KEY, toText(writePack("Brought along", guests))); else localStorage.removeItem(GUEST_KEY);
    } catch (error) {
      console.warn("The rooms that were brought along could not be kept:", error);
    }
  }
  ui.bring.addEventListener("click", () => ui.bringing.click());
  ui.bringing.addEventListener("change", async () => {
    let fresh = 0, bad = 0;
    for (const file of ui.bringing.files) { const got = welcome(new Uint8Array(await file.arrayBuffer())); if (got < 0) bad++; else fresh += got; }
    ui.bringing.value = "";
    if (fresh) keepGuests();
    showGuests();
    if (bad) notify(`${bad === 1 ? "That file is" : "Some of those files are"} not a whole room or constellation, and ${bad === 1 ? "was" : "were"} left out.`, true);
    else notify(fresh ? `${fresh} ${fresh === 1 ? "room has" : "rooms have"} joined your shelf.` : "Those rooms are on your shelf already.");
  });
  ui.forget.addEventListener("click", () => {
    if (!outside && readState()[12] >= GUESTS) leave();
    guests = [];
    keepGuests();
    showGuests();
    ui.bring.focus({ preventScroll: true });
  });

  // A button pressed with a mouse or a finger hands the keys back to the island. One pressed from the keyboard keeps them.
  for (const bar of [ui.top, ui.bottom]) bar.addEventListener("click", (event) => { if (event.detail > 0) canvas.focus({ preventScroll: true }); });

  function showState(state) {
    // The button is there only while a mirror would answer, and stays while whoever asked is still on the way across.
    const asking = play.readShores()[6];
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
    const same = play.room && !shared && id === current && !won && readState()[12] === id && readState()[5] !== 1;
    if (same) { play.halt(); shown = ""; } else deal(id);
    tidyAddress();
    if (!outside) return;
    foley.play(DEEDS.DIVE);
    passage = { down: true, t: 0 };
  }

  /** Back up, onto the very cell that one went down from. */
  function leave() {
    if (outside || passage) return;
    play.halt();
    tidyAddress();
    ui.won.hidden = ui.shared.hidden = true;
    foley.play(DEEDS.RISE);
    passage = { down: false, t: 0 };
  }

  function cross(out) {
    outside = out;
    pace.fresh();
    document.body.classList.toggle("roomy", !out);
    for (const id of ["leave", "view"]) ui[id].hidden = out;
    ui.charts.hidden = !out;
    if (out) {
      for (const id of ["fold", "cast", "won", "hint", "reflect", "shared"]) ui[id].hidden = true;
      ui.undo.title = "Z or Backspace";
      document.title = "Cardbound: The Folded Atlas";
      place = "";
    } else {
      for (const id of ["act", "hint"]) ui[id].hidden = true;
      shown = "";
      dress();
    }
    play.reframe();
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
    const button = Object.assign(document.createElement("button"), { type: "button", textContent: numeral(id) });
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
      const label = `Go to ${numeral(star.room)}, ${titles[star.room]}${awake ? ", awake" : ""}`;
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
      setText(ui.act.children[1], `${numeral(id)} · ${titles[id].replaceAll("-", "\u2011")}`);
      setText(ui.act.children[2], "Enter");
      ui.act.setAttribute("aria-label", `Enter room ${numeral(id)}, ${titles[id]}`);
      if (before) setText(ui.aloud, `A Star-Blossom: room ${numeral(id)}, ${titles[id]}`);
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
    const moves = state[3], id = state[12], own = id >= 0 && id < GUESTS, first = own && !save.best[id];
    if (own && !(save.best[id] <= moves)) { save.best[id] = moves; keep(); }
    // Its star wakes, out in the world.
    if (own && world.awaken(id)) stash();
    showRibbon();
    const done = (rooms) => rooms.every((room) => save.best[room]);
    const whole = own && (id === count - 1 && done(chapters[0].rooms) || first && done(atlas));
    setText($("#won-title"), whole ? "The Atlas is whole again" : own ? "The star is awake" : "The way is open");
    setText(ui.tally, `${ui.name.textContent} in ${moves} ${moves === 1 ? "move" : "moves"}`);
    setText(ui.next, shared ? "Enter Toroidal World" : "Return to the world");
    ui.wonder.hidden = !shared;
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
    play.press(action, event.repeat);
  });

  window.addEventListener("keyup", (event) => { const way = WAYS[event.key.toLowerCase()]; if (way) world.release(way); });
  window.addEventListener("blur", () => { world.held = []; });

  const at = (event) => { const box = canvas.getBoundingClientRect(); return [event.clientX - box.left, event.clientY - box.top]; };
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
      else play.renderer.stage.hover = play.pick(here).cell;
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
    if (!outside) return play.tap(at(event));
    if (chart) return void foley.unlock();
    if (world.tap(at(event), canvas.clientWidth, canvas.clientHeight)) act();
  });
  canvas.addEventListener("pointercancel", (event) => { fingers.delete(event.pointerId); spread = 0; });
  canvas.addEventListener("pointerleave", () => { play.renderer.stage.hover = world.renderer.stage.hover = null; });
  canvas.addEventListener("wheel", (event) => { event.preventDefault(); pinch(Math.exp(-event.deltaY * 0.001)); }, { passive: false });

  let lost = false;
  canvas.addEventListener("webglcontextlost", (event) => { event.preventDefault(); lost = true; });
  canvas.addEventListener("webglcontextrestored", () => {
    play.renderer = new FoldedRenderer(canvas, parts);
    if (play.room) play.renderer.load(play.room);
    world.furnish(play.renderer.lend());
    showSettings();
    lost = false;
  });

  // ---- Every frame ----

  const pace = new Pace(canvas);
  /** Keeps the island clear of what stands above and below it. */
  function margins() {
    const high = canvas.clientHeight, narrow = canvas.clientWidth < 760;
    const above = (narrow ? ui.top.offsetHeight + (shared ? 74 : 26) : camera.overhead ? ui.top.offsetHeight + 24 : shared ? ui.top.offsetHeight + 66 : 44) / high, under = (ui.bottom.offsetHeight + (narrow ? 24 : 30) + (play.mirrored ? 40 : 0)) / high;
    const { camera: far } = world;
    // The middle of the play lies between the bars, and a little low, as there is more to see ahead than behind.
    far.shift = [(narrow ? 0.02 : 0.10) - (ui.bottom.offsetHeight / high) * (narrow ? 0.9 : 0.5), ((ui.top.offsetHeight - ui.bottom.offsetHeight) / high) * 0.9];
    camera.room = [Math.min(above, shared ? 0.32 : 0.24), Math.min(under, narrow ? 0.42 : 0.3)];
    document.body.style.setProperty("--bar", `${ui.bottom.offsetHeight}px`);
    document.body.style.setProperty("--head", `${$("#plaque").offsetHeight}px`);
  }
  new ResizeObserver(() => { margins(); pace.fresh(); }).observe(document.body);
  for (const bar of [ui.top, ui.bottom]) new ResizeObserver(margins).observe(bar);

  let previous = performance.now();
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
    pace.tick(ms);
    if (!calm.matches) clock += Math.min(ms, 100) / 1000;
    if (outside) {
      showWorld(world.tick(ms * glimpse.rate, Boolean(passage) || chart));
      world.draw(Math.min(ms, 100), clock, canvas.width / canvas.height, calm.matches);
      showPins();
      return void requestAnimationFrame(frame);
    }
    const state = play.tick(ms * glimpse.rate);
    showState(state);
    if (state[5] === 1 && !state[10] && !won) celebrate(state);
    play.draw(ms, clock, calm.matches, state);
    requestAnimationFrame(frame);
  }

  Object.assign(glimpse, { blood, game, camera, readState, play, readShores: () => play.readShores(), pick: (point) => play.pick(point), world, enter, leave, openMap, links, outside: () => outside, busy: () => Boolean(passage),
    deal: (id) => { if (outside) { deal(id); passage = null; world.camera.dive = null; cross(false); } else deal(id); }, draw: () => play.renderer.draw(camera, clock), size: () => [canvas.width, canvas.height], stage: () => play.renderer.stage,
    /** Deals a room from the bytes of any FOLD file. */
    deck(file) { const ok = play.deal(file); if (ok) show(); return ok; } });
  showSettings();
  if (save.lore.some((voice) => !save.read.includes(voice))) ui.journal.classList.add("news");
  try { const kept = localStorage.getItem(GUEST_KEY); if (kept) welcome(toBytes(kept)); } catch { /* Unreadable: the shelf starts empty. */ }
  showGuests();
  cross(true);
  followLink();
  if (!save.world && outside) {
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
