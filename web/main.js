// A dumb shell: sends action codes and frame times to Blood, reads flat buffers, hands them to the renderer,
// plays a sound for each event and remembers best scores. The puzzles, rules, undo and easing live in core/.

import { BUMP, Foley, SECRET_WIN, WIN } from "./audio.js";
import { Atlas, CALMED_BY, LIGHTHOUSE, OBELISKS, openPlaces } from "./gl_atlas.js";
import { Camera } from "./gl_camera.js";
import { apply } from "./gl_math.js";
import { HALF } from "./gl_meshes.js";
import { loadGlb } from "./gl_gltf.js";
import { CONTEXT, MODELS, Renderer, readParts } from "./gl_renderer.js";
import { Journal, notesIn, readJournal } from "./journal.js";

const UP = 1, RIGHT = 2, DOWN = 3, LEFT = 4, UNDO = 5, RESET = 6, FOLD = 7, GLASS = 8, SWAP = 9;
// On a spread: added to a card's number, from 0.
const TURN_CARD = 10, SLIDE_CARD = 20;
const KEYS = {
  w: UP, arrowup: UP,
  d: RIGHT, arrowright: RIGHT,
  s: DOWN, arrowdown: DOWN,
  a: LEFT, arrowleft: LEFT,
  z: UNDO, backspace: UNDO,
  r: RESET,
  f: FOLD, " ": FOLD,
  g: GLASS,
  tab: SWAP,
};

// Buffer layouts and codes, matching core/api.blood and core/level.blood.
const LAYOUT_BYTES = 250, SNAPSHOT_FLOATS = 30, SPREAD_FLOATS = 63, INFO_FLOATS = 6, LANTERN_FLOATS = 272, TIDAL_FLOATS = 7, GLASSY_FLOATS = 18, REALM_FLOATS = 547, ROUTE_BYTES = 75;
/** How long each step of a walk takes, how far a finger may wobble in a tap, and how soon a second tap makes a double. */
const STEP_MS = 115, WOBBLE = 10, DOUBLE_MS = 350;
const $ = (selector) => document.querySelector(selector);
const canvas = $("#table");
const ui = {
  title: $("#title"), toTable: $("#to-table"), sound: $("#sound"),
  spread: $("#spread"), cards: $("#cards"), controls: $("#controls"),
  tabs: $("#tabs"), face: $("#face"), plates: $("#plates"), shadows: $("#shadows"), moves: $("#moves"), par: $("#par"), undo: $("#undo"), fold: $("#fold"), glass: $("#glass"), swap: $("#swap-traveller"), who: $("#who"), other: $("#other"),
  banner: $("#banner"), seal: $("#seal"), result: $("#result"), detail: $("#detail"),
  next: $("#next"), replay: $("#replay"), back: $("#back"),
  hands: $("#hands"), tableTools: $("#table-tools"), key: $("#key"), total: $("#total"),
  archive: $("#spread"), suitTitle: $("#suit-title"), openArchive: $("#open-archive"), openJournal: $("#open-journal"), closeJournal: $("#close-journal"),
  dot: $("#open-journal .dot"), soundLabel: $("#sound-label"), visuals: $("#visuals"), quality: $("#quality"), openMix: $("#open-mix"), mix: $("#mix"), mixCoast: $("#mix-coast"), mixEffects: $("#mix-effects"),
  epilogue: $("#epilogue"), atlasSeal: $("#atlas-seal"), verse: $("#verse"), lastBeacons: $("#last-beacons"), lastObelisks: $("#last-obelisks"), toArchive: $("#epilogue-archive"),
  plaque: $("#plaque"), isle: $("#isle"), shrine: $("#shrine"), beacon: $("#beacon"), mystery: $("#mystery"), enter: $("#enter"), toAtlas: $("#to-atlas"),
  camera: $("#camera"), view: $("#view"), padToggle: $("#pad-toggle"), pad: $("#pad"), unsupported: $("#unsupported"),
};

const NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII",
  "XIII", "XIV", "XV", "XVI", "XVII", "XVIII",
  "XIX", "XX", "XXI", "XXII", "XXIII", "XXIV",
  "XXV", "XXVI", "XXVII", "XXVIII", "XXIX", "XXX",
  "XXXI", "XXXII", "XXXIII", "XXXIV", "XXXV", "XXXVI",
  "XXXVII", "XXXVIII", "XXXIX", "XL", "XLI", "XLII",
  "XLIII", "XLIV", "XLV", "XLVI", "XLVII", "XLVIII",
  "XLIX", "L", "LI", "LII", "LIII", "LIV"];
const SUITS = [
  { id: 1, tab: ["I", "Inked"], name: "The Inked Suit", title: "Suit I: The Inked Suit" },
  { id: 2, tab: ["II", "Gilded"], name: "The Gilded Suit", title: "Suit II: The Gilded Suit" },
  { id: 3, tab: ["III", "Creased"], name: "The Creased Suit", title: "Suit III: The Creased Suit" },
  { id: 4, tab: ["IV", "Glass"], name: "The Glass Suit", title: "Suit IV: The Glass Suit" },
  { id: 5, tab: ["V", "Sovereign"], name: "The Sovereign Spread", title: "Suit V: The Sovereign Spread" },
  { id: 6, tab: ["VI", "Lantern"], name: "The Lantern Realm", title: "Suit VI: The Lantern Realm" },
  { id: 7, tab: ["VII", "Tidal"], name: "The Tidal Realm", title: "Suit VII: The Tidal Realm" },
  { id: 8, tab: ["VIII", "Looking-Glass"], name: "The Looking-Glass Realm", title: "Suit VIII: The Looking-Glass Realm" },
  { id: 9, tab: ["IX", "Confluence"], name: "The Grand Confluence", title: "Suit IX: The Grand Confluence" },
];

/** The islands by name, with the light of each: what the evening in its shrine is tinted by. */
const PLACES = [
  { name: "Hearth Sanctuary", mood: [1.18, 1.0, 0.8] },
  { name: "The Skyward Spire", mood: [1.2, 1.14, 0.96] },
  { name: "The Amber Belfry", mood: [0.86, 0.8, 1.16] },
  { name: "The Drowned Lock", mood: [0.74, 0.98, 1.26] },
  { name: "The Gilded Foundry", mood: [1.75, 0.88, 0.46] },
  // Gold and violet over the four seas, each leaning towards the two islands beside it.
  { name: "Northeast Confluence", mood: [1.14, 1.0, 1.2] },
  { name: "Northwest Confluence", mood: [1.12, 0.92, 1.24] },
  { name: "Southeast Confluence", mood: [1.16, 0.98, 1.1] },
  { name: "Southwest Confluence", mood: [1.24, 0.92, 1.04] },
  { name: "The Sunken Lighthouse", mood: [1.5, 1.22, 1.3] },
];
/** How long the camera takes down to an island, and then onto its card; and the same back up. */
const DIVE_MS = 230, LAND_MS = 170;

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

const readCard = (state, k) => state.subarray(20 + k * 14, 34 + k * 14);

/** From this width on, Crisp draws a little under one pixel for each of the page's: integrated graphics can not fill more in time. */
const WIDE = 1440, WIDE_SHARE = 0.85;

/** Match the canvas to the page, at `sharpness` times its full resolution. Crisp never draws more than one pixel for each of the page's. */
function resize(sharpness, crisp) {
  const dense = window.devicePixelRatio || 1, ratio = crisp ? Math.min(dense, 1) * (canvas.clientWidth > WIDE ? WIDE_SHARE : 1) : Math.min(dense, 2) * sharpness;
  const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
  const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
  if (canvas.width === width && canvas.height === height) return;
  canvas.width = width;
  canvas.height = height;
}

// ---- Saved progress ----

const SAVE_KEY = "cardbound.save";

function readSave() {
  const save = { best: {}, muted: false };
  try {
    const stored = JSON.parse(localStorage.getItem(SAVE_KEY)) ?? {};
    save.muted = stored.muted === true;
    for (const [id, moves] of Object.entries(stored.best ?? {})) {
      if (Number.isInteger(moves) && moves > 0) save.best[id] = moves;
    }
  } catch {
    // Unreadable or blocked storage: start afresh.
  }
  return save;
}

function writeSave(save) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch (error) {
    console.warn("Progress could not be saved:", error);
  }
}

/** Progress in the Atlas has a key of its own, so that it never touches the scores of the Archive. */
const ATLAS_KEY = "cardbound.atlas", LOOKS_KEY = "cardbound.visuals", MIX_KEY = "cardbound.balance";

function readStored(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? {};
  } catch {
    return {}; // Unreadable or blocked storage: start afresh.
  }
}

function store(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn("This could not be saved:", error);
  }
}

/** { visited, beacons, obelisks, seen, at, epilogue, sealed }: islands visited, the fewest moves to each Beacon and obelisk, journal notes read, where the Cartographer is, and whether the Epilogue and the Atlas Seal were shown. Saves from before the last two have neither. */
function readAtlas(count) {
  const stored = readStored(ATLAS_KEY), moves = (from) => Object.fromEntries(Object.entries(from ?? {}).filter(([id, n]) => /^\d+$/.test(id) && id < count && Number.isInteger(n) && n > 0));
  return {
    visited: Array.isArray(stored.visited) ? stored.visited.filter((id) => Number.isInteger(id) && id >= 0 && id < count) : [],
    beacons: moves(stored.beacons), obelisks: moves(stored.obelisks),
    seen: Array.isArray(stored.seen) ? stored.seen.filter((key) => typeof key === "string") : [],
    at: Number.isInteger(stored.at) && stored.at >= 0 && stored.at < count ? stored.at : 0,
    epilogue: stored.epilogue === true, sealed: stored.sealed === true,
  };
}

// ---- The spread ----

function element(tag, className, text = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function mark(symbol, className, label) {
  const node = element("span", className);
  node.innerHTML = `<svg viewBox="0 0 100 100" role="img" aria-label="${label}"><use href="#${symbol}"/></svg>`;
  return node;
}

function dealTabs(cards, best, chosen, onPick) {
  ui.tabs.replaceChildren(...SUITS.map((suit) => {
    const own = cards.filter((card) => card.suit === suit.id);
    const sealed = own.filter((card) => best[card.id] <= card.par).length;
    const tab = element("button", "tab");
    tab.append(element("span", "word", "Suit "), element("span", "suit-number", suit.tab[0]),
      element("span", "word", " · "), element("span", "suit-name", suit.tab[1]));
    tab.type = "button";
    tab.id = `suit-${suit.id}`;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-selected", suit === chosen);
    tab.setAttribute("aria-controls", "cards-panel");
    tab.tabIndex = suit === chosen ? 0 : -1;
    const count = element("span", "sealed", `${sealed} / ${own.length}`);
    count.append(element("span", "word", " sealed"));
    tab.append(count);
    tab.addEventListener("click", () => onPick(suit));
    return tab;
  }));
}

function dealSpread(cards, best, onPick) {
  const next = cards.find((card) => !best[card.id]);
  ui.cards.replaceChildren(...cards.map((card) => {
    const moves = best[card.id];
    const button = element("button", card === next ? "card next" : "card");
    button.type = "button";
    button.dataset.card = card.id;
    if (card.crease) button.dataset.crease = card.crease;
    const score = element("span", "score");
    score.append(element("span", "", `Par: ${card.par}`),
      element("span", "best", moves ? `Best: ${moves}` : "Unsolved"));
    const frame = element("span", "face");
    button.append(frame, element("span", "numeral", card.numeral), element("span", "name", card.title), score);
    if (moves) {
      button.append(moves <= card.par
        ? mark("gold-seal", "mark", "Sealed at par")
        : mark("silver-check", "mark check", "Solved over par"));
    }
    button.addEventListener("click", () => onPick(card.id));
    const item = document.createElement("li");
    item.append(button);
    return item;
  }));
}

/** The number that this script was loaded with, so that models change with the scripts that draw them. */
const VERSION = new URL(import.meta.url).search;

/** Reads every miniature, and names all of those that fail. */
async function readModels() {
  const read = await Promise.allSettled(MODELS.map((name) => loadGlb(`./assets/${name}.glb${VERSION}`)));
  const faults = read.filter(({ status }) => status === "rejected").map(({ reason }) => reason.message);
  if (faults.length) throw new Error(faults.join("; "));
  return readParts(Object.fromEntries(MODELS.map((name, i) => [name, read[i].value])));
}

async function start() {
  let renderer, parts;
  if (canvas.getContext("webgl2", CONTEXT)) parts = await readModels();
  try {
    renderer = new Renderer(canvas, parts);
  } catch (error) {
    if (canvas.getContext("webgl2")) throw error; // A fault of ours, not of the browser.
    ui.unsupported.hidden = false;
    return;
  }
  const camera = new Camera(), chart = new Camera(); // One for cards, and one for the Atlas.
  const response = await fetch("./cardbound.wasm", { cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status} loading cardbound.wasm`);
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), {});
  const blood = instance.exports;
  blood.__wasm_call_ctors?.();

  const game = blood.init(0n); // An opaque BigInt handle to state owned by Blood.
  const alloc = (bytes) => {
    const pointer = blood.blood_alloc(bytes, 16) >>> 0;
    if (pointer === 0) throw new Error("blood_alloc failed");
    return pointer;
  };
  const bytes = alloc(LAYOUT_BYTES); // Shared by card titles and layouts.
  const floats = alloc(SPREAD_FLOATS * 4);
  const lanternFloats = alloc(LANTERN_FLOATS * 4); // Apart, so that it can be read beside the state.
  const tidalFloats = alloc(TIDAL_FLOATS * 4);
  const glassyFloats = alloc(GLASSY_FLOATS * 4);
  const realmFloats = alloc(REALM_FLOATS * 4);
  const routeBytes = alloc(ROUTE_BYTES);
  // Views are made fresh each time: older ones break if WebAssembly memory grows.
  const readBytes = (length) => new Uint8Array(blood.memory.buffer, bytes, length).slice();

  // The shape of a spread, or null for a single card.
  function readSpread(id) {
    if (blood.spread_info(id, floats, INFO_FLOATS) !== INFO_FLOATS) return null;
    const [count, cols, rows, needsKey, , pitch] = new Float32Array(blood.memory.buffer, floats, INFO_FLOATS);
    return { cards: count, cols, rows, needsKey: needsKey === 1, pitch };
  }

  const cards = Array.from({ length: blood.card_count() }, (_, id) => ({
    id,
    numeral: NUMERALS[id],
    suit: blood.card_suit(id),
    crease: blood.card_crease(id),
    glass: blood.card_has_glass(id) === 1,
    lantern: blood.card_has_lantern(id) === 1,
    spread: readSpread(id),
    par: blood.card_par(id),
    title: new TextDecoder().decode(readBytes(blood.read_card_title(id, bytes, LAYOUT_BYTES))),
  }));

  const shrines = Array.from({ length: blood.atlas_count() }, (_, id) => ({
    id: null, shrine: id, numeral: NUMERALS[id], suit: null, crease: blood.atlas_crease(id), glass: false, lantern: false, spread: null,
    par: blood.atlas_shrine_par(id), secretPar: blood.atlas_secret_par(id), mood: PLACES[id].mood,
    title: new TextDecoder().decode(readBytes(blood.read_atlas_title(id, bytes, LAYOUT_BYTES))),
  }));

  // How sharp the picture is, and how the last frames went. The Atlas and the cards take different time, so each starts afresh.
  let sharpness = 1, seen = 0, late = 0, smooth = 0, patience = 4;
  function freshPace() {
    sharpness = 1;
    seen = late = smooth = 0;
    patience = 4;
  }

  const save = readSave(), voyage = readAtlas(shrines.length);
  const foley = new Foley();
  // Open the first suit that still has an unsolved card.
  let suit = SUITS.find(({ id }) => cards.some((card) => card.suit === id && !save.best[card.id])) ?? SUITS[0];
  let active = null; // The card in play, or null at the table.
  let layouts = []; // Its artwork, or that of each card in the spread.
  let painted = "";

  function showSound() {
    foley.setMuted(save.muted);
    setText(ui.soundLabel, save.muted ? "Muted" : "Sound On");
    ui.sound.setAttribute("aria-pressed", save.muted);
    ui.sound.setAttribute("aria-label", save.muted ? "Sound: muted" : "Sound: on");
  }

  // ---- The Atlas ----

  const journal = new Journal($("#journal"));
  let charting = false; // Whether the Atlas is on the table, and not a card.
  let passage = null; // On the way between the two: { spent, turned, island, down, swap }.
  let eager = false; // Whether to go in as soon as the Cartographer is there.
  let aimed = null; // The island or water under the mouse, or that was tapped last though nobody can go there.
  let told = ""; // What the plaque was last painted from.

  function progress() {
    const lit = shrines.map((_, id) => id in voyage.beacons), claimed = shrines.map((_, id) => id in voyage.obelisks);
    return { visited: shrines.map((_, id) => voyage.visited.includes(id)), lit, claimed, open: openPlaces(lit, claimed), awake: OBELISKS.some((id) => claimed[id]), dawn: lit[LIGHTHOUSE] };
  }
  const isOpen = (id) => progress().open[id];
  const count = (which) => Object.keys(which).length, whole = () => count(voyage.beacons) === shrines.length && count(voyage.obelisks) === OBELISKS.length;
  const saveVoyage = () => store(ATLAS_KEY, voyage);
  /** Hands the state of the voyage to all that shows it. */
  function showVoyage() {
    const now = progress(), lit = now.lit.filter(Boolean).length;
    if (renderer) renderer.atlas.progress = now;
    foley.setSpirit(now.dawn ? 5 : now.awake ? 4 : Math.min(lit, 3));
    const page = readJournal(now);
    ui.dot.hidden = notesIn(page).every((key) => voyage.seen.includes(key));
    return page;
  }

  function showJournal() {
    const page = showVoyage(), keys = notesIn(page);
    journal.toggle(page, keys.filter((key) => !voyage.seen.includes(key)));
    if (journal.open) {
      voyage.seen = keys;
      saveVoyage();
      ui.dot.hidden = true;
    }
    ui.openJournal.setAttribute("aria-expanded", journal.open);
  }
  function closeJournal() {
    journal.close();
    ui.openJournal.setAttribute("aria-expanded", false);
    if (document.activeElement === document.body) ui.openJournal.focus({ focusVisible: false });
  }

  /** The Cartographer's Epilogue. It comes once by itself, with the first dawn, and once more with the Atlas Seal when nothing is left to find. */
  function showEpilogue() {
    if (ui.epilogue.open) return;
    if (journal.open) closeJournal();
    voyage.epilogue = true;
    voyage.sealed = whole();
    saveVoyage();
    ui.epilogue.classList.toggle("whole", voyage.sealed);
    ui.atlasSeal.hidden = !voyage.sealed;
    setText(ui.lastBeacons, `${count(voyage.beacons)} / ${shrines.length}`);
    setText(ui.lastObelisks, `${count(voyage.obelisks)} / ${OBELISKS.length}`);
    setText(ui.verse, voyage.sealed ? "Every Beacon burns, and both old stones are awake. There is no fog left on the page, and nothing I would draw again."
      : "Where I drew fog, there is water. Where I drew water, there are names. I leave the lamp lit, for whoever sails here next.");
    ui.epilogue.showModal();
  }
  journal.onEpilogue = showEpilogue;

  /** What the page looks like on the Atlas, or with a card in play. */
  function dress() {
    document.body.classList.toggle("charting", charting);
    document.body.classList.toggle("playing", !charting);
    document.body.classList.toggle("archived", !charting && active?.shrine === undefined);
    ui.controls.hidden = ui.toTable.hidden = ui.camera.hidden = charting;
    ui.plaque.hidden = !charting;
    ui.mix.hidden = true;
    ui.openMix.setAttribute("aria-expanded", false);
    freshPace();
  }

  /** Puts the Atlas on the table at once. */
  function showAtlas() {
    halt();
    active = null;
    painted = told = "";
    charting = true;
    aimed = null;
    ui.hands.hidden = true;
    ui.banner.classList.remove("won");
    canvas.classList.remove("open");
    if (renderer) renderer.scene.deal(null);
    setText(ui.title, "Cardbound");
    document.title = "Cardbound: The Sunken Atlas";
    showVoyage();
    dress();
  }

  /** Goes down into the shrine that the Cartographer stands at. */
  function enter() {
    if (!charting || passage || !renderer) return;
    if (renderer.atlas.moving) return void (eager = true);
    eager = false;
    passage = { spent: 0, turned: false, down: true, island: renderer.atlas.at };
  }

  /** Comes back up from a shrine to the Atlas. */
  function leave() {
    if (passage || !active) return;
    halt();
    passage = { spent: 0, turned: false, down: false, island: active.shrine };
  }

  function playShrine(id) {
    if (blood.load_atlas_shrine(game, id) !== 1) throw new Error(`load_atlas_shrine(${id}) failed`);
    if (!voyage.visited.includes(id)) voyage.visited.push(id);
    voyage.at = id;
    saveVoyage();
    active = shrines[id];
    if (blood.read_lantern_state(game, lanternFloats, LANTERN_FLOATS) !== LANTERN_FLOATS) throw new Error("reading the light failed");
    active.lantern = new Float32Array(blood.memory.buffer, lanternFloats, 1)[0] === 1;
    setOut();
    showVoyage();
  }

  /** Moves the camera between the Atlas and a card. The one gives way to the other halfway, in the dark. */
  function pass(ms) {
    if (!passage) return;
    const { down, island } = passage, first = down ? DIVE_MS : LAND_MS, last = down ? LAND_MS : DIVE_MS;
    passage.spent += ms;
    if (!passage.turned && passage.spent >= first) {
      passage.turned = true;
      // Dealing a card may take a frame. The way goes on from there.
      passage.spent = first;
      if (down) {
        charting = false;
        playShrine(island);
      } else showAtlas();
    }
    const t = passage.turned ? (passage.spent - first) / last : passage.spent / first, over = passage.turned && t >= 1;
    // How near the camera is to the island, or how far still from the card: both 0 when all is still.
    const near = Math.min(passage.turned ? 1 - t : t, 1), eased = calm.matches ? 0 : near;
    chart.dive = charting && !over ? { to: renderer.atlas.focus(island), t: down ? eased * eased : 1 - (1 - eased) ** 2 } : null;
    camera.approach = charting || over ? 1 : 1 - 0.42 * eased * eased;
    renderer.shade = over ? 0 : near ** 2.2;
    if (over) passage = null;
  }

  /** The plaque: where the Cartographer is, or what is pointed at. */
  function showPlaque() {
    const { atlas } = renderer, id = aimed ?? atlas.heading, here = id === atlas.heading, key = `${id} ${atlas.heading} ${atlas.moving} ${Object.keys(voyage.beacons)} ${Object.keys(voyage.obelisks)} ${voyage.visited}`;
    if (key === told) return;
    told = key;
    const shrine = shrines[id], lit = id in voyage.beacons, mystery = Boolean(shrine?.secretPar) && lit && !(id in voyage.obelisks);
    const open = isOpen(id);
    setText(ui.isle, PLACES[id].name);
    setText(ui.shrine, open ? `${shrine.numeral} · ${shrine.title}` : id === LIGHTHOUSE ? "Its brass door waits for the four outer Beacons, and for one Ancient Obelisk."
      : `Veiled. The Beacons of ${CALMED_BY[id].map((k) => PLACES[k].name.replace(/^T/, "t")).join(" and ")} calm these waters.`);
    setText(ui.beacon, !open ? "" : lit ? "Beacon Lit" : voyage.visited.includes(id) ? "Beacon Dark" : "Uncharted");
    ui.beacon.classList.toggle("lit", lit);
    ui.mystery.hidden = !mystery;
    ui.enter.hidden = !open;
    // The Lighthouse stands on the Hearth, so one walks between them.
    setText(ui.enter, here ? "Enter Shrine" : id + atlas.heading === LIGHTHOUSE && !(id && atlas.heading) ? "Walk Over" : "Set Sail");
  }

  /** Sails to an island, or goes in if the Cartographer is there. */
  function visit(id) {
    const { atlas } = renderer;
    aimed = null;
    eager = false;
    if (!isOpen(id)) return void (aimed = id);
    if (id === atlas.heading) return enter();
    atlas.go(id);
    foley.play(1);
    voyage.at = id;
    saveVoyage();
  }

  const ARROWS = { arrowup: "up", w: "up", arrowdown: "down", s: "down", arrowleft: "left", a: "left", arrowright: "right", d: "right" };
  /** The keys of the Atlas. Returns whether the key was one of them. */
  function chartKey(event) {
    const key = event.key.toLowerCase(), way = ARROWS[key];
    if (way) {
      const next = Atlas.beside(aimed ?? renderer.atlas.heading, way);
      point = null; // A mouse that only lies there does not point at anything now.
      if (next !== null && next !== renderer.atlas.heading) visit(next);
      else if (next !== null) aimed = null;
    } else if (key === "enter" || key === " ") {
      if (event.target.closest?.("button, input, dialog")) return false;
      visit(aimed ?? renderer.atlas.heading);
    } else return false;
    return true;
  }

  const countSeals = () => cards.filter((card) => save.best[card.id] <= card.par).length;

  /** Opens the drawer of the 54 prototypes, over whatever is on the table. */
  function showArchive() {
    const left = active?.id;
    if (journal.open) closeJournal();
    showSuit(left == null ? suit : SUITS[active.suit - 1]);
    if (!ui.archive.open) ui.archive.showModal();
    if (left != null) ui.cards.querySelector(`[data-card="${left}"]`).focus();
  }

  /** Leaves the card in play: a shrine for its island, and a prototype for the drawer it came from, with the Atlas beneath. */
  function putAway() {
    if (active?.shrine !== undefined) return leave();
    const left = active;
    showAtlas();
    active = left;
    showArchive();
    active = null;
  }

  function showSuit(chosen) {
    suit = chosen;
    dealTabs(cards, save.best, suit, pickSuit);
    dealSpread(cards.filter((card) => card.suit === suit.id), save.best, play);
    ui.spread.classList.toggle("gilded", suit.id === 2);
    ui.spread.classList.toggle("creased", suit.id === 3);
    ui.spread.classList.toggle("glazed", suit.id === 4);
    ui.spread.classList.toggle("sovereign", suit.id === 5);
    ui.spread.classList.toggle("lanterned", suit.id === 6);
    ui.spread.classList.toggle("tidal", suit.id === 7);
    ui.spread.classList.toggle("mirrored", suit.id === 8);
    ui.spread.classList.toggle("confluent", suit.id === 9);
    setText(ui.total, `Total Seals: ${countSeals()} / ${cards.length}`);
    $("#cards-panel").setAttribute("aria-labelledby", `suit-${suit.id}`);
    setText(ui.suitTitle, suit.title);
  }

  function pickSuit(chosen) {
    showSuit(chosen);
    $(`#suit-${chosen.id}`).focus();
  }

  // Set out the current puzzle in the scene, or clear the table.
  function lay() {
    const spread = active?.spread, state = spread && snapshot();
    renderer.scene.deal(active, active ? layouts : [], layouts.map((_, k) => Boolean(state) && readCard(state, k)[6] === 1));
    // Leaves room for the corners of a turning card, and for the buttons around a spread.
    const [x, z] = renderer.scene.mat;
    camera.reach = spread ? [x + 0.72, z + 0.75] : [3.05, 3.2];
    // The lantern, and the moon, stand outside the whole spread.
    camera.beside = [active?.lantern ? x + 1 : 0, tidal() || confluence()?.[6] ? x + 1.32 : 0];
  }

  function play(id) {
    if (blood.load_card(game, id) !== 1) throw new Error(`load_card(${id}) failed`);
    ui.archive.close();
    charting = false;
    passage = null;
    renderer.shade = 0;
    camera.approach = 1;
    active = cards[id];
    setOut();
  }

  /** Sets out the puzzle that Blood has just dealt. */
  function setOut() {
    halt();
    const { id, spread } = active;
    layouts = Array.from({ length: spread?.cards ?? 1 }, (_, k) => {
      const read = spread ? blood.read_spread_layout(id, k, bytes, LAYOUT_BYTES) : blood.read_card_layout(game, bytes, LAYOUT_BYTES);
      if (read !== LAYOUT_BYTES) throw new Error(`reading the layout of ${active.title} failed`);
      return readBytes(LAYOUT_BYTES);
    });
    painted = "";
    lay();
    dress();
    const shrine = active.shrine !== undefined;
    setText(ui.toTable, shrine ? "Atlas" : "Archive");
    setText(ui.title, `${active.numeral} · ${active.title}`);
    setText(ui.par, `Par: ${active.par}`);
    document.title = `Cardbound: ${active.title}`;
    ui.next.hidden = shrine || id + 1 >= cards.length;
    ui.back.hidden = shrine;
    ui.toAtlas.hidden = !shrine;
    ui.banner.classList.remove("secret", "won");
    ui.fold.hidden = !active.crease;
    ui.glass.hidden = !active.glass;
    ui.swap.hidden = !hasWraith();
    ui.controls.classList.toggle("for-pair", hasWraith());
    ui.banner.classList.toggle("finale", id === cards.length - 1);
    ui.hands.hidden = ui.tableTools.hidden = !spread;
    ui.key.hidden = !spread?.needsKey;
    ui.controls.classList.toggle("for-spread", Boolean(spread));
    for (const button of tools) button.hidden = Number(button.dataset.mat) !== spread?.cards;
  }

  function snapshot() {
    const length = active.spread ? SPREAD_FLOATS : SNAPSHOT_FLOATS;
    const read = active.spread ? blood.read_spread_state : blood.read_render_state;
    if (read(game, floats, length) !== length) throw new Error("reading the state failed");
    return new Float32Array(blood.memory.buffer, floats, length);
  }

  /** What the brass lantern lights, or null without one. */
  function lanternLight() {
    if (!active?.lantern || active.spread) return null;
    if (blood.read_lantern_state(game, lanternFloats, LANTERN_FLOATS) !== LANTERN_FLOATS) throw new Error("reading the light failed");
    return new Float32Array(blood.memory.buffer, lanternFloats, LANTERN_FLOATS);
  }

  /** The moon and the skiff, or null without them. */
  function tidal() {
    if (!active || active.spread) return null;
    if (blood.read_tidal_state(game, tidalFloats, TIDAL_FLOATS) !== TIDAL_FLOATS) throw new Error("reading the tide failed");
    const tide = new Float32Array(blood.memory.buffer, tidalFloats, TIDAL_FLOATS);
    return tide[0] === 1 ? tide : null;
  }

  /** The Glass Wraith and the Looking-Glass Portals, or null on a card with neither. */
  function lookingGlass() {
    if (!active || active.spread) return null;
    if (blood.read_looking_glass_state(game, glassyFloats, GLASSY_FLOATS) !== GLASSY_FLOATS) throw new Error("reading the Looking-Glass failed");
    const glassy = new Float32Array(blood.memory.buffer, glassyFloats, GLASSY_FLOATS);
    return glassy[0] === 1 || glassy[7] === 1 ? glassy : null;
  }

  /** All that a spread of Suit IX has from the three realms, or null on any other card. */
  function confluence() {
    if (!active?.spread) return null;
    if (blood.read_spread_elements(game, realmFloats, REALM_FLOATS) !== REALM_FLOATS) throw new Error("reading the realms failed");
    const realms = new Float32Array(blood.memory.buffer, realmFloats, REALM_FLOATS);
    return realms[0] || realms[6] || realms[14] || realms[24] ? realms : null;
  }

  const hasWraith = () => (confluence()?.[14] ?? lookingGlass()?.[0]) === 1;

  // ---- Walking to where one taps ----

  let route = []; // The steps still to take.
  let rested = 0; // How long ago the last one was.
  let point = null; // Where the mouse is over the table, in pixels.
  let looked = ""; // The room and the state that the mouse was last looked at in.

  function halt() {
    route = [];
    if (renderer) renderer.scene.target = null;
  }

  /** The way to a room, as Blood finds it: action codes, or none if it can not be walked to. */
  function wayTo({ k, col, row }) {
    const length = blood.find_walk_path(game, k, col, row, routeBytes, ROUTE_BYTES);
    return [...new Uint8Array(blood.memory.buffer, routeBytes, length)];
  }

  /** The travellers that show, with the one to move first: { who, k, col, row }. */
  function travellers() {
    const state = snapshot(), realms = confluence(), glassy = lookingGlass(), list = [];
    if (active.spread) {
      if (!realms || realms[23] === 1) list.push({ who: 0, k: state[8], col: state[9], row: state[10] });
      if (realms?.[14] && realms[19] === 1) list.push({ who: 1, k: realms[16], col: realms[17], row: realms[18] });
    } else {
      if (!glassy || glassy[17] === state[0]) list.push({ who: 0, k: 0, col: state[6], row: state[7] });
      if (glassy?.[0] && glassy[2] === state[0]) list.push({ who: 1, k: 0, col: glassy[3], row: glassy[4] });
    }
    const turn = mover();
    return list.sort((a, b) => Math.abs(a.who - turn) - Math.abs(b.who - turn));
  }
  const mover = () => (hasWraith() ? confluence()?.[15] ?? lookingGlass()[1] : 0);

  const rayAt = ([x, y]) => camera.screenToWorldRay(x, y, canvas.clientWidth, canvas.clientHeight);
  /** Whether a place on the screen is the traveller that is waiting, or its room. */
  function isWaiting(ray, room) {
    const turn = mover(), other = travellers().find(({ who }) => who !== turn);
    if (!other) return false;
    const hit = renderer.scene.strikes(other.who, ray);
    if (hit < renderer.scene.strikes(turn, ray)) return true;
    return room.room && room.k === other.k && Math.abs(room.col - other.col) < 0.1 && Math.abs(room.row - other.row) < 0.1;
  }

  /** A tap or a click on the table. Returns false if it was beside all the cards. */
  function tap(at) {
    halt();
    const ray = rayAt(at), room = renderer.scene.pick(ray);
    // What a finger points at must stay under it.
    if (renderer.scene.busy) return true;
    if (hasWraith() && isWaiting(ray, room)) send(SWAP);
    else if (room.room) {
      const way = wayTo(room);
      if (way.length) {
        route = way;
        rested = STEP_MS;
        renderer.scene.target = { ...room, who: mover() };
      }
    }
    return room.k >= 0;
  }

  /** Takes the next step once it is time. */
  function walk(ms) {
    rested += ms;
    if (!route.length || rested < STEP_MS) return;
    // Evenly, as long as frames come in time.
    rested = Math.min(rested - STEP_MS, STEP_MS / 2);
    if (act(route.shift()) & BUMP) route = [];
  }

  /** Follows the mouse with a faint frame round the room under it. */
  function hover(state) {
    const { scene } = renderer, room = point && active && !route.length && !scene.busy ? scene.pick(rayAt(point)) : null;
    if (!room?.room || state[active.spread ? 2 : 12] === 1) {
      scene.hover = null;
      looked = "";
      canvas.classList.remove("open");
      return;
    }
    const key = `${room.k} ${room.col} ${room.row} ${painted}`;
    if (key === looked) return;
    looked = key;
    const here = travellers()[0], own = here && here.k === room.k && Math.round(here.col) === room.col && Math.round(here.row) === room.row;
    const open = wayTo(room).length > 0 || (hasWraith() && isWaiting(rayAt(point), room));
    scene.hover = own ? null : { ...room, open };
    canvas.classList.toggle("open", open);
  }

  /** What the player asks for. It stops any walk at once. */
  function send(action) {
    halt();
    act(action);
  }

  function act(action) {
    if (!active || passage) return 0;
    blood.input(game, action);
    const events = blood.take_events(game);
    foley.play(events);
    if (events & WIN) {
      const moves = snapshot()[active.spread ? 0 : 10];
      if (active.shrine !== undefined) {
        const won = events & SECRET_WIN ? voyage.obelisks : voyage.beacons;
        won[active.shrine] = Math.min(moves, won[active.shrine] ?? Infinity);
        saveVoyage();
        showVoyage();
        return events;
      }
      save.best[active.id] = Math.min(moves, save.best[active.id] ?? Infinity);
      writeSave(save);
    }
    return events;
  }

  function showState(state, light, glassy) {
    const moves = state[10], won = state[12] === 1;
    const folded = state[25] === 1, glazed = state[29] === 1;
    setText(ui.face, (state[4] === 1 ? "Back" : "Front") + (folded ? " · Folded" : "") + (glazed ? " · Glass" : ""));
    setText(ui.fold.lastElementChild, folded ? "Unfold" : "Fold");
    ui.fold.disabled = ui.glass.disabled = won;
    setText(ui.glass.lastElementChild, glazed ? "Lift Glass" : "Glass");
    ui.glass.classList.toggle("laid", glazed);
    setText(ui.moves, `Moves: ${moves}`);
    ui.undo.disabled = state[11] !== 1;
    ui.plates.hidden = state[21] === 0;
    setText(ui.plates, `Plates: ${state[22]} / ${state[21]}`);
    showShadows(light);
    if (glassy?.[0]) showTravellers(glassy[1] === 1, glassy[2] !== glassy[17], won);
    showResult(won, moves);
  }

  function showShadows(light) {
    // A shrine explains nothing.
    ui.shadows.hidden = !light?.[3] || active.shrine !== undefined;
    if (!ui.shadows.hidden) setText(ui.shadows, `Shadows: ${light[2]} / ${light[3]}`);
  }

  // Which of the two has the next move, and whether the other is out of sight on the far side of a card.
  function showTravellers(wraith, apart, won) {
    setText(ui.who, wraith ? "Wraith" : "Walker");
    setText(ui.other, apart ? `${wraith ? "Walker" : "Wraith"} on reverse` : `Switch to ${wraith ? "Walker" : "Wraith"}`);
    ui.swap.classList.toggle("wraith", wraith);
    ui.swap.classList.toggle("apart", apart);
    ui.swap.disabled = won;
  }

  function showResult(won, moves) {
    if (won && active.shrine !== undefined) {
      const secret = blood.atlas_win_kind(game) === 2, par = secret ? active.secretPar : active.par;
      ui.banner.classList.toggle("secret", secret);
      ui.seal.hidden = moves > par;
      setText(ui.result, secret ? "The Obelisk Wakes" : "Beacon Lit");
      setText(ui.detail, `${active.title} in ${moves} moves${moves > par ? `. Par is ${par}` : ", at par"}`);
    } else if (won) {
      const sealed = moves <= active.par, last = active.id === cards.length - 1;
      ui.seal.hidden = !sealed && !last;
      setText(ui.result, last ? "The Grand Confluence is yours!" : sealed ? "Par Sealed!" : `Solved — Par is ${active.par}`);
      const how = `${active.title} in ${moves} moves`;
      setText(ui.detail, !last ? how
        : `${how}${sealed ? ", sealed at par" : `. Par is ${active.par}`}. All nine Suits meet here, and the campaign of ${cards.length} puzzles is complete: ${countSeals()} of ${cards.length} seals earned.`);
    }
    ui.banner.classList.toggle("won", won);
  }

  // ---- Moving the cards of a spread by hand ----

  const tools = [...ui.tableTools.querySelectorAll("button")];
  const handButton = (className, label) => {
    const button = element("button", className);
    button.type = "button";
    button.innerHTML = label;
    button.hidden = true;
    ui.hands.append(button);
    return button;
  };
  const arrow = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 9h-5v9H9v-9H4z"/></svg>';
  const turns = [0, 1, 2].map((k) => handButton("turn", `<span>${k + 1}</span><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#turn"/></svg>`));
  const slides = [0, 1, 2].map(() => handButton("slide", arrow));
  const swap = handButton("swap", '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#swap"/></svg>');
  const canTurn = (state, k) => k < layouts.length && readCard(state, k)[9] === 1;

  function pressHand(button, act) {
    button.addEventListener("click", (event) => {
      act();
      // After a tap, the keyboard goes back to the game: Space should swap, not press this again.
      if (event.detail > 0) button.blur();
    });
  }
  // On a pair, only the card without the pawn can turn, so one key is enough.
  const turnAny = () => {
    const state = snapshot();
    send(TURN_CARD + Math.max(0, layouts.findIndex((_, k) => canTurn(state, k))));
  };
  turns.forEach((button, k) => pressHand(button, () => send(TURN_CARD + k)));
  slides.forEach((button, k) => pressHand(button, () => send(SLIDE_CARD + k)));
  pressHand(swap, () => send(SLIDE_CARD));
  for (const button of tools) pressHand(button, () => (button.dataset.hand === "turn" ? turnAny() : send(Number(button.dataset.hand))));

  // The keys that move cards. Returns whether the key was one of them.
  function handKey(key) {
    if (key === "t") turnAny();
    else if (layouts.length === 2) {
      if (key === " ") send(SLIDE_CARD);
      else if (key === "q" || key === "e") turnAny();
      else if (key === "1" || key === "2") send(TURN_CARD + Number(key) - 1);
      else return false;
    } else if (key === "1" || key === "2") send(SLIDE_CARD + Number(key) - 1);
    else if (key === "q" || key === "e") send(TURN_CARD + (key === "q" ? 0 : 1));
    else return false;
    return true;
  }

  // ---- The camera, and touching the table ----

  /** A place on the table, in page pixels from the canvas's corner. */
  const project = (point) => {
    const [x, y] = apply(camera.view, point);
    return [((x + 1) / 2) * canvas.clientWidth, ((1 - y) / 2) * canvas.clientHeight];
  };

  const toggleCamera = () => camera.look(!camera.overhead);
  ui.camera.addEventListener("click", (event) => {
    toggleCamera();
    if (event.detail > 0) ui.camera.blur();
  });
  ui.view.addEventListener("click", toggleCamera);
  ui.padToggle.addEventListener("click", () => {
    const open = ui.controls.classList.toggle("pad-open");
    ui.padToggle.setAttribute("aria-expanded", open);
  });
  const fingers = new Map(); // Every pointer that is down on the table, and where.
  let grip = null; // Where a single one went down, and whether it has moved since.
  let gap = 0; // How far apart two are.
  let missed = { at: -Infinity, x: 0, y: 0 }; // The last tap beside the cards.
  const apart = () => {
    const [[ax, ay], [bx, by]] = fingers.values();
    return Math.hypot(ax - bx, ay - by);
  };
  canvas.addEventListener("pointerdown", (event) => {
    if ((!active && !charting) || passage || event.button !== 0 || fingers.size > 1) return;
    ui.mix.hidden = true;
    ui.openMix.setAttribute("aria-expanded", false);
    fingers.set(event.pointerId, [event.clientX, event.clientY]);
    canvas.setPointerCapture(event.pointerId);
    if (fingers.size === 1) grip = { x: event.clientX, y: event.clientY, moving: false };
    else {
      // From here on it is a pinch, whichever finger lifts first.
      grip.moving = true;
      gap = apart();
    }
  });
  canvas.addEventListener("pointermove", (event) => {
    if (event.pointerType === "mouse") point = fingers.size ? null : [event.offsetX, event.offsetY];
    if (!fingers.has(event.pointerId)) return;
    fingers.set(event.pointerId, [event.clientX, event.clientY]);
    if (fingers.size === 2) {
      const now = apart();
      if (gap > 0) (charting ? chart : camera).pinch(now / gap);
      gap = now;
      return;
    }
    const dx = event.clientX - grip.x, dy = event.clientY - grip.y;
    // A tap may wobble a little.
    if (!grip.moving && Math.hypot(dx, dy) < WOBBLE) return;
    grip.moving = true;
    grip.x = event.clientX;
    grip.y = event.clientY;
    (charting ? chart : camera).drag(-dx * 0.0045, dy * 0.0045);
    canvas.classList.add("held");
  });
  for (const over of ["pointerup", "pointercancel", "lostpointercapture"]) {
    canvas.addEventListener(over, (event) => {
      if (!fingers.delete(event.pointerId)) return;
      const [last] = fingers.values();
      if (last) {
        // The finger that stays goes on from where it is.
        [grip.x, grip.y] = last;
        return;
      }
      canvas.classList.remove("held");
      if (event.type !== "pointerup" || grip.moving || !renderer || passage) return;
      if (charting) {
        const isle = renderer.atlas.pick(chart.screenToWorldRay(event.offsetX, event.offsetY, canvas.clientWidth, canvas.clientHeight));
        aimed = null;
        if (isle !== null) visit(isle);
        return;
      }
      if (!active) return;
      if (tap([event.offsetX, event.offsetY])) return;
      // Two taps on the bare table look straight at it again.
      const twice = event.timeStamp - missed.at < DOUBLE_MS && Math.hypot(event.clientX - missed.x, event.clientY - missed.y) < 40;
      missed = twice ? { at: -Infinity, x: 0, y: 0 } : { at: event.timeStamp, x: event.clientX, y: event.clientY };
      if (twice) camera.look(false);
    });
  }
  canvas.addEventListener("pointerleave", () => (point = null));
  // Keep the buttons on the table beside their cards, wherever the camera is.
  function placeHands(state) {
    const { spread } = active, { scene } = renderer;
    // `dx` and `dy` are pixels: they keep a button off the card, and its bridges, however small the card is.
    const move = (button, x, z, dx = 0, dy = 0) => {
      const [left, top] = project([x, 0.1, z]);
      const inside = (at, size) => Math.min(Math.max(at, 32), size - 32);
      button.style.left = `${inside(left + dx, canvas.clientWidth).toFixed(1)}px`;
      button.style.top = `${inside(top + dy, canvas.clientHeight).toFixed(1)}px`;
    };
    turns.forEach((button, k) => {
      if (button.hidden) return;
      const [slotX, slotY] = readCard(state, k), [x, z] = scene.slot(slotX, slotY);
      // At the corner of the card that is on the outside of the mat.
      const right = spread.cols === 1 || slotX > 0.5, below = slotY > 0.5;
      move(button, x + (right ? 1 : -1) * HALF, z + (below ? 1 : -1) * HALF, 0, below ? 20 : -20);
    });
    slides.forEach((button, k) => {
      if (button.hidden) return;
      const [slotX, slotY, , , , , , , , , dir] = readCard(state, k), [x, z] = scene.slot(slotX, slotY);
      // On a phone the cards are small, and it must not cover the rooms at their edge.
      const off = canvas.clientWidth < 600 ? 14 : 0;
      move(button, x + [0, 1, 0, -1][dir] * (HALF + 0.6), z + [-1, 0, 1, 0][dir] * (HALF + 0.6), [0, off, 0, -off][dir], [-off, 0, off, 0][dir]);
    });
    if (swap.hidden) return;
    if (spread.cols === 2) move(swap, 0, -HALF, 0, -28);
    else move(swap, -HALF, 0, -28);
  }

  function showSpreadState(state, realms) {
    const moves = state[0], won = state[2] === 1, { spread } = active;
    turns.forEach((button, k) => {
      button.hidden = !canTurn(state, k);
      button.setAttribute("aria-label", `Turn card ${k + 1} clockwise`);
    });
    slides.forEach((button, k) => {
      const dir = k < layouts.length && spread.cards === 3 ? readCard(state, k)[10] : -1;
      button.hidden = dir < 0;
      if (button.hidden) return;
      button.firstElementChild.style.rotate = `${dir * 90}deg`;
      button.setAttribute("aria-label", `Slide card ${k + 1} ${["up", "right", "down", "left"][dir]}`);
    });
    swap.hidden = spread.cards !== 2 || readCard(state, 0)[10] < 0;
    swap.setAttribute("aria-label", "Swap the two cards");

    const on = readCard(state, state[13]);
    setText(ui.face, `Card ${state[13] + 1} · ${on[13] === 1 ? "Back" : "Front"}`);
    setText(ui.key.lastElementChild, state[3] === 1 ? "Key: found" : "Key: missing");
    ui.key.classList.toggle("found", state[3] === 1);
    setText(ui.moves, `Moves: ${moves}`);
    ui.undo.disabled = state[1] !== 1;
    ui.plates.hidden = state[7] === 0;
    showShadows(realms);
    if (realms?.[14]) {
      // If the other one's side is face down, or the one with the move is itself out of sight, say so.
      const wraith = realms[15] === 1;
      showTravellers(wraith, (wraith ? realms[23] : realms[19]) !== 1, won);
    }
    setText(ui.plates, `Plates: ${state[6]} / ${state[7]}`);
    for (const button of tools) {
      const code = Number(button.dataset.hand);
      button.disabled = won || (code >= SLIDE_CARD ? readCard(state, code - SLIDE_CARD)[10] < 0 : code >= TURN_CARD && !canTurn(state, code - TURN_CARD));
    }
    showResult(won, moves);
  }

  for (const button of document.querySelectorAll("button[data-action]")) {
    button.addEventListener("click", () => send(Number(button.dataset.action)));
  }
  ui.toTable.addEventListener("click", putAway);
  ui.back.addEventListener("click", putAway);
  ui.toAtlas.addEventListener("click", putAway);
  ui.enter.addEventListener("click", () => {
    visit(aimed ?? renderer.atlas.heading);
    ui.enter.blur();
  });
  // The mouse never gives a button up there the focus, not even when a dialog hands it back: Enter and Space belong to the table.
  $("#pills").addEventListener("mousedown", (event) => {
    if (!event.target.closest("#mix")) event.preventDefault();
  });
  ui.openArchive.addEventListener("click", showArchive);
  ui.toArchive.addEventListener("click", () => {
    ui.epilogue.close();
    showArchive();
  });
  ui.openJournal.addEventListener("click", showJournal);
  ui.closeJournal.addEventListener("click", closeJournal);
  ui.openMix.addEventListener("click", () => {
    ui.mix.hidden = !ui.mix.hidden;
    ui.openMix.setAttribute("aria-expanded", !ui.mix.hidden);
  });
  const mix = { effects: 1, coast: 0.6 }, storedMix = readStored(MIX_KEY);
  for (const [input, name] of [[ui.mixCoast, "coast"], [ui.mixEffects, "effects"]]) {
    if (storedMix[name] >= 0 && storedMix[name] <= 1) mix[name] = storedMix[name];
    input.value = mix[name] * 100;
    input.addEventListener("input", () => {
      mix[name] = input.valueAsNumber / 100;
      foley.setBalance(mix);
      store(MIX_KEY, mix);
    });
  }
  foley.setBalance(mix);
  let crisp = readStored(LOOKS_KEY).crisp === true;
  function showLooks() {
    if (renderer) renderer.crisp = crisp;
    setText(ui.quality, crisp ? "Crisp" : "High");
    ui.visuals.setAttribute("aria-pressed", crisp);
    ui.visuals.setAttribute("aria-label", `Visuals: ${crisp ? "Crisp" : "High"}`);
    freshPace();
  }
  ui.visuals.addEventListener("click", () => {
    crisp = !crisp;
    store(LOOKS_KEY, { crisp });
    showLooks();
  });
  ui.next.addEventListener("click", () => play(active.id + 1));
  ui.tabs.addEventListener("keydown", (event) => {
    const last = SUITS.length - 1, here = SUITS.indexOf(suit);
    const to = { ArrowLeft: here ? here - 1 : last, ArrowRight: here < last ? here + 1 : 0, Home: 0, End: last }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    pickSuit(SUITS[to]);
  });
  ui.sound.addEventListener("click", () => {
    save.muted = !save.muted;
    writeSave(save);
    showSound();
  });
  // Lets Enter carry on to the next card once the banner has faded in.
  ui.banner.addEventListener("transitionend", (event) => {
    if (event.target !== ui.banner || event.propertyName !== "opacity") return;
    if (ui.banner.classList.contains("won")) (!ui.next.hidden ? ui.next : ui.toAtlas.hidden ? ui.back : ui.toAtlas).focus();
  });

  for (const gesture of ["pointerdown", "pointerup", "keydown"]) {
    window.addEventListener(gesture, () => foley.unlock(), { capture: true });
  }
  window.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || ui.archive.open || ui.epilogue.open || !renderer) return;
    if (event.key.toLowerCase() === "j" && (charting || active?.shrine !== undefined) && !passage) {
      event.preventDefault();
      if (!event.repeat) journal.open ? closeJournal() : showJournal();
      return;
    }
    if (event.key === "Escape" && (journal.open || !ui.mix.hidden)) {
      if (!ui.mix.hidden) ui.openMix.click();
      else closeJournal();
      return;
    }
    // The way down or up can not be broken off.
    if (passage) return;
    if (charting) {
      if (!event.repeat && !event.target.closest?.("input") && chartKey(event)) event.preventDefault();
      return;
    }
    if (!active) return;
    halt();
    if (event.key === "Escape") {
      // Or the same press would shut the drawer that it opens.
      event.preventDefault();
      return putAway();
    }
    if (event.key.toLowerCase() === "v") {
      event.preventDefault();
      if (!event.repeat) toggleCamera();
      return;
    }
    if (active.spread && !(event.key === " " && event.target.closest?.("button"))) {
      const key = event.key.toLowerCase();
      if (event.repeat ? /^[ teq12]$/.test(key) : handKey(key)) return event.preventDefault();
    }
    const action = KEYS[event.key.toLowerCase()];
    if (!action || (action === FOLD && !active.crease) || (action === GLASS && !active.glass) || (action === SWAP && (event.shiftKey || !hasWraith()))) return;
    // Space already clicks a focused button.
    if (event.key === " " && event.target.closest?.("button")) return;
    event.preventDefault();
    // One step per press: a held key would run on after the card turns under it.
    if (!event.repeat) send(action);
  });

  // One small card for each Suit, for the end of the campaign.
  $("#suits").append(...SUITS.map(({ tab: [numeral] }) => element("li", "", numeral)));
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  showSuit(suit);
  // A tall screen has room to look at the chart from higher up.
  if (innerHeight > innerWidth) chart.pitch = 1.2;
  if (!isOpen(voyage.at)) voyage.at = 0;
  renderer.atlas.progress = progress();
  renderer.atlas.land(voyage.at);
  showSound();
  showAtlas();
  showLooks();

  // Browsers may take the graphics card away and give it back. The game itself is untouched.
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    renderer = null;
  });
  canvas.addEventListener("webglcontextrestored", () => {
    renderer = new Renderer(canvas, parts);
    renderer.atlas.progress = progress();
    renderer.atlas.land(voyage.at);
    passage = chart.dive = null;
    camera.approach = 1;
    showVoyage();
    showLooks();
    lay();
  });

  let previous = performance.now(), clock = 0;
  // On a slow machine the picture gets a little softer instead of jerky. Frames are judged in lots, by how many came late for a
  // screen of 60 a second, as one long pause says nothing about how fast the picture is drawn.
  const LOT = 60, LATE_MS = 21;
  function pace(ms) {
    // Crisp keeps to the one size that it has for this window.
    if (crisp || document.hidden || ms > 250) return;
    seen++;
    if (ms > LATE_MS) late++;
    if (seen < LOT) return;
    const share = late / seen;
    seen = late = 0;
    smooth = share < 0.03 ? smooth + 1 : 0;
    if (share > 0.1 && sharpness > 0.65) sharpness -= 0.1;
    else if (smooth >= patience && sharpness < 0.95) {
      // Sharpen again, but wait twice as long before the next try, in case it can not keep up.
      sharpness += 0.1;
      smooth = 0;
      patience *= 2;
    }
  }

  /** The Atlas in place of a card: nothing of either is worked out or drawn while the other is on the table. */
  function drawAtlas(ms) {
    const { atlas } = renderer, wide = canvas.clientWidth, high = canvas.clientHeight;
    const over = point && !passage && !fingers.size ? atlas.pick(chart.screenToWorldRay(...point, wide, high)) : null;
    if (over !== null || point) aimed = over !== null && over !== atlas.heading ? over : point ? null : aimed;
    atlas.hover = over;
    canvas.classList.toggle("open", over !== null && isOpen(over));
    atlas.still = calm.matches;
    atlas.held = Boolean(passage);
    atlas.pose(ms, clock);
    if (atlas.dawn === 1 && !passage && !journal.open && (!voyage.epilogue || (whole() && !voyage.sealed))) showEpilogue();
    if (eager && !atlas.moving) enter();
    showPlaque();
    chart.tick(ms);
    // The points of the compass may run off the sides of a narrow screen, but nothing else.
    chart.reach = [wide < high ? 3.68 : 4, 4];
    // Clear of the title above and the plaque below.
    chart.room = [Math.min((wide > high ? 12 : 70) / high, 0.09), Math.min(96 / high, 0.14)];
    // Beside the journal, where there is room for both.
    const aside = journal.open && wide > 1000 ? 580 / wide : 0;
    chart.aside = calm.matches || Math.abs(aside - chart.aside) < 0.001 ? aside : chart.aside + (aside - chart.aside) * (1 - Math.exp(-ms / 90));
    chart.frame(canvas.width / canvas.height);
    renderer.draw(chart, clock, atlas);
  }

  function frame(now) {
    const ms = now - previous;
    previous = now;
    // The drawer covers the whole table, so nothing need be drawn under it.
    if (ui.archive.open) return void requestAnimationFrame(frame);
    if (renderer) pass(Math.min(ms, 60));
    walk(ms);
    blood.tick(game, ms);
    if (active) {
      const state = snapshot(), light = lanternLight(), glassy = lookingGlass(), realms = confluence();
      const key = `${state.join()} ${light?.[2]} ${glassy?.[1]} ${glassy?.[2]} ${glassy?.[17]} ${realms && [2, 15, 19, 23].map((i) => realms[i])}`;
      if (key !== painted) {
        painted = key;
        if (active.spread) showSpreadState(state, realms);
        else showState(state, light, glassy);
      }
    }
    if (renderer) {
      pace(ms);
      resize(sharpness, crisp);
      if (!calm.matches) clock += Math.min(ms, 100) / 1000;
      if (charting) {
        drawAtlas(Math.min(ms, 100));
        return void requestAnimationFrame(frame);
      }
      renderer.scene.still = calm.matches;
      const progress = blood.flip_progress(game), state = active && snapshot();
      if (active) hover(state);
      renderer.scene.pose(state, progress, Math.min(ms, 100), clock, lanternLight(), tidal(), lookingGlass(), confluence());
      camera.tick(ms);
      camera.headroom = renderer.scene.raised;
      camera.corners = renderer.scene.corners;
      camera.frame(canvas.width / canvas.height);
      renderer.draw(camera, clock);
      if (active?.spread) placeHands(state);
      setText(ui.camera.firstElementChild, camera.overhead ? "3D View" : "Overhead");
      ui.view.setAttribute("aria-pressed", camera.overhead);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

start().catch((error) => {
  setText(ui.title, `Could not start: ${error.message}`);
  console.error(error);
});
