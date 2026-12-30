// The shell of the Folded Atlas: sends codes and frame times to Blood, reads flat numbers back, and hands them to the renderer.
// Every rule, route and easing is in core/folded_*.blood. The overworld round the rooms has a shell of its own, in overworld.js: this holds
// the two together, and everything that stands round the picture.

import { DEEDS, Foley, Meadow, playFolded } from "./audio.js";
import { PARS, chooseCalm, forceCalm, isCalm } from "./feel.js";
import { readPack, writePack } from "./fold_file.js";
import { Camera } from "./gl_camera.js";
import { FOLDED_MODELS, FoldedRenderer, readFoldedParts } from "./gl_folded.js";
import { loadGlb } from "./gl_gltf.js";
import { apply, smooth as eased } from "./gl_math.js";
import { TORUS_MODELS, readTorusParts } from "./gl_torus.js";
import { LETTERS, SIGHTS, fillJournal, onCompass } from "./journal_folded.js";
import { AtlasMap } from "./atlas_map.js";
import { LOCK, Overworld, WAYS } from "./overworld.js";
import { OBELISK_ROOM_IDS, PACKS, roman } from "./packs/manifest.js";
import { ASKING, CAST, CHOOSE, CYCLE, FOLD, FOLD_B, KEYS, Pace, REFLECT, RESET, RoomPlay, UNDO, WOBBLE, codes, fetchModels, fetchPack, nameLands, wakeBlood } from "./room_play.js";
import { PAGE, drawConstellation } from "./sanctuary.js";
import { decodeTPToSheet, readSaveV2, writeSaveV2 } from "./save.js";
import { SPEAKERS, StoryMachine } from "./story.js";

const LANDS = ["Paper Citadel", "Prism Canyons", "Mirror Archipelago", "Tiderunner Shoals"];
/** Minimal inline geometric SVG crests for each Land (unboxed flourish). */
const CRESTS = [
  '<path d="M24 6l12 18-12 18L12 24z"/><path d="M24 14l5 10-5 10-5-10z"/>',
  '<path d="M24 8l16 28H8z"/><path d="M24 20l6 12H18z"/>',
  '<path d="M8 22c4-5 10-5 16 0s12 5 16 0"/><path d="M8 30c4-5 10-5 16 0s12 5 16 0"/><circle cx="24" cy="13" r="4"/>',
  '<path d="M24 7v26M15 16h18M11 28c3 8 23 8 26 0"/><circle cx="24" cy="10" r="2.5"/>',
];
/** Musical spirit progression (0..5) derived from awakened star count and Unfolded Dawn. */
const spiritOf = (awake, dawn) => (dawn || awake >= 39 ? 5 : awake >= 24 ? 4 : awake >= 14 ? 3 : awake >= 6 ? 2 : awake >= 1 ? 1 : 0);
/** The secret finale bound onto the Antipode Arch once Room XII and all 6 Obelisks are complete. */
const ZERO_SEAM_SLOT = 38;
/** What the Sanctuaries are called, by where they stand. One from another pack goes by its land. */
const VAULTS = { "21,4": "The Paper Sanctuary", "11,13": "The Prism Sanctuary", "21,13": "The Mirror Sanctuary", "19,18": "The Tidal Sanctuary", "24,8": "The Crimson Court", "8,21": "The Bridgehead", "16,15": "The Loosed River", "27,13": "The Green Lock", "5,10": "The Thrown Glass", "16,5": "The Crossed Crease", "17,20": "The Sunken Seam", "26,6": "The Twin Lamps", "18,5": "The Unstitched Vault", "14,6": "The Folded Atlas" };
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
/** What a room is called for short: its number, or a star for one from outside. */
const numeral = (id) => (id < 0 || id >= GUESTS ? "✦" : roman(id + 1));
const setText = (element, text) => { if (element.textContent !== text) element.textContent = text; };

// ---- What is saved: keyed Save v2 (`folded_atlas_v2`), with lossless v1 -> v2 migration ----

const SOUND_MODES = ["full", "foley", "muted"], SOUND_LABELS = { full: "Full", foley: "Foley", muted: "Muted" };
const { save, migrated: saveMigrated } = readSaveV2(localStorage, null, (voice) => Boolean(LETTERS[voice]));
function keep() {
  try {
    writeSaveV2(save, localStorage);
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
  const [heart, files, ...packs] = await Promise.all([wakeBlood(), fetchModels([...FOLDED_MODELS, ...TORUS_MODELS], loadGlb, version), ...PACKS.map((name) => fetchPack(name, version))]);
  const { blood, alloc, give } = heart, parts = readFoldedParts(files), play = new RoomPlay({ blood, alloc, give, foley, camera, canvas }), links = codes(heart);
  const { game } = play, readState = () => play.readState();
  play.renderer = new FoldedRenderer(canvas, parts);

  // ---- Every room there is ----

  /** The rooms that come with the game, by their numbers, and what they are called. Those of a constellation have the numbers of their slots. */
  const chapters = [{ rooms: Array.from({ length: blood.folded_atlas_count() }, (_, id) => id) }], titles = {};
  /** The rooms with an Ancient Obelisk in them: only those need version 3 of the file. */
  const secrets = new Set();
  const good = packs.filter((data) => data && give(data, (at, long) => blood.folded_register_pack(game, at, long)));
  for (const data of good) { const { title, rooms } = readPack(data); chapters.push({ title, rooms: rooms.map(({ slot }) => slot) }); for (const { slot, file } of rooms) if (file[4] === 3) secrets.add(slot); }
  const count = chapters[0].rooms.length, atlas = chapters.flatMap(({ rooms }) => rooms);
  for (const id of atlas) { play.open(id); titles[id] = play.title; }
  /** Those that a player has brought along, as { slot, file }. */
  let guests = [];

  let current = 0, shown = "", won = false, clock = 0;
  /** The code of the room that a link led to, while that is in play. */
  let shared = null;
  const countRoomObelisks = () => OBELISK_ROOM_IDS.filter((id) => Boolean(save.secrets[id])).length;
  const world = new Overworld({ blood, alloc, give, packs: good, foley, parts: readTorusParts(files), solved: Object.keys(save.best).map(Number), heard: save.lore, claimed: save.claimed, roomObelisks: countRoomObelisks(), sheetSaves: save.sheets, activeSheet: save.activeSheet });
  if (saveMigrated) {
    if (save.sheets.obverse?.tp) {
      const obBytes = toBytes(save.sheets.obverse.tp);
      save.sheets.obverse = decodeTPToSheet(obBytes, world.worlds[0], "obverse");
    }
    keep();
  }
  world.furnish(play.renderer.lend());
  const story = new StoryMachine({
    save,
    keep,
    foley,
    showSpeech: (_speech, text, speaker) => {
      badgeKey = "";
      setText(ui.aloud, `${SPEAKERS[speaker] ?? speaker}: ${text}`);
    },
    showWhisper: (speaker, text, duration) => showLine(SPEAKERS[speaker] ?? speaker, text, speaker, duration),
  });
  story.resetWrapOrigin(world.state[0], world.state[1]);
  story.snapshotBoulders(world.view.things, world.state[22] | 0);
  play.onTurn = (turn) => {
    if (!outside && !shared) story.onRoomTurn({ ...turn, room: play.room, roomId: current });
    if (turn.events & DEEDS.FOLD) { clearFoldCue(); ui.hint.hidden = true; }
  };
  play.onBlockedFold = (reason) => { if (!outside && reason) showFoldCue(reason); };
  const syncMusic = () => {
    const awakeCount = world.world.stars.filter((_, i) => world.isAwake(i)).length;
    foley.setSpirit(spiritOf(awakeCount, world.unfoldedDawn));
    foley.setLand(outside ? world.here : (play.lands[0] ?? 0));
    foley.setSheet?.(outside ? world.activeSheet : 0);
  };
  let wasEyeletLit = (world.pinFlags & 1) !== 0;
  let wasHall1Freed = (world.freedHalls & 1) !== 0;
  let wasHall2Freed = (world.freedHalls & 2) !== 0;
  let wasHall3Freed = (world.freedHalls & 4) !== 0;
  let wasHall4Freed = (world.freedHalls & 8) !== 0;
  let wasHall5Freed = (world.freedHalls & 16) !== 0;
  let wasHall6Freed = (world.freedHalls & 32) !== 0;
  let wasHall7Freed = (world.freedHalls & 64) !== 0;
  let pendingHall2Story = false;
  let pendingHall3Story = false;
  let pendingHall4Story = false;
  let pendingHall5Story = false;
  // Also after a reload on the Reverse: no older save can have Hall 6 free, so this never speaks out of turn.
  let pendingHall6Story = wasHall6Freed && !story.hasSaid("rev17");
  // The same for Hall 7. It is told at the Spire of the Reverse, whose court lies round where that sheet begins.
  let pendingSpineStory = wasHall7Freed && !story.hasSaid("rev19");
  // And Hall 8, which mends the whole Atlas. What is due is read off the save, so a reload between the last star and the way up loses nothing.
  const isMended = () => (world.freedHalls & 128) !== 0;
  const isFinaleDue = () => isMended() && !save.seenFinale && world.activeSheet === 1;
  const isAtReverseSpire = () => {
    const { home, width } = world.worlds[1], cell = world.state[8];
    return world.activeSheet === 1 && Math.abs((cell % width) - home.col) <= 2 && Math.abs(Math.floor(cell / width) - home.row) <= 2;
  };
  let wasReverseUnlocked = world.reverseUnlocked;
  let flipping = false;
  let spireSteps = 0;
  let wasCitadelLit = false;
  const isCitadelLit = () => world.world.stars.some((s, idx) => s.land === 0 && world.isAwake(idx));
  wasCitadelLit = isCitadelLit();
  /** Whether one may go into a Sanctuary where one stands. Blood knows: an outer one is sealed until a star out in its own land is awake, whoever has stood before it. */
  const isVaultUnlocked = (v) => Boolean(v) && !world.isSealed(v);
  /** What opens as stars wake, and what to say of it. What was open when the play was taken up is no news. */
  const OPENINGS = [
    [() => world.access.gate, () => "✦ Four stars are awake: the Crimson Gate stands open."],
    [() => world.access.causeways, () => "✦ Six stars are awake: golden causeways have risen to the outer islands."],
    ...LANDS.map((land, i) => [() => !world.access.realms[i], () => `✦ ${VAULTS[Object.keys(VAULTS)[i]]} is unsealed: a star of the ${land} is awake.`]),
  ];
  const opened = OPENINGS.map(([is]) => is());
  function tellOpenings() {
    const fresh = OPENINGS.filter(([is], i) => !opened[i] && (opened[i] = is())).map(([, says]) => says());
    for (const line of fresh) notify(line);
  }
  /** Says why a Sanctuary is shut. */
  const tellSeal = (v) => { foley.play(DEEDS.DULL); showLine("Compass Spire", world.why(world.activeSheet, v.stars.find((star) => world.locks()[star])), "orin", 5200); };
  /** Where one is: out in the world, or down in a room. And the way between the two, as { down, t, then }, while on it. */
  let outside = true, passage = null, chart = false;
  /** The clock of the moment between coming up from the last room and the epilogue, or 0. */
  let finaleTimer = 0;

  // ---- The room in play ----

  function deal(id) {
    if (!play.open(id)) return;
    current = id;
    show();
  }

  /** The sheet a room belongs to, read from the stars already loaded on both worlds. */
  const sheetOfRoom = (id) => (world.worlds[0].stars.some((star) => star.room === id) ? 0 : world.worlds[1].stars.some((star) => star.room === id) ? 1 : 0);
  /** Lightweight envContext for the living diorama, straight from the already-loaded torus state (the room's biome is filled in by the renderer). */
  function envFor(slot) {
    const here = [world.state[0], world.state[1]];
    const sheet = slot >= 0 ? sheetOfRoom(slot) : 0;
    const solved = slot >= 93 && slot <= 98 ? Object.keys(save.best).filter((id) => Number(id) >= 93 && Number(id) <= 98).length : 0;
    return { ...world.envContext(here, { sheet, slot, solved }), sheet, roomSlot: slot };
  }
  const liveSlot = () => { const state = readState(), id = state?.[12]; return id >= 0 && id < GUESTS ? Math.round(id) : -1; };

  /** Puts whatever room Blood holds on the screen. */
  function show() {
    play.show(false, envFor(liveSlot()));
    clearFoldCue();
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
    ui.fold.classList.toggle("dual", play.room.foldBMode !== 0);
    ui["fold-b"].hidden = play.room.foldBMode === 0;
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

  const ui = Object.fromEntries(["name", "biome", "moves", "visuals", "quality", "sound", "sound-state", "wave-in", "wave-out", "cross", "hint", "won", "tally", "more", "next", "again", "undo", "reset", "fold", "fold-b", "view", "reflect", "ribbon", "cast", "aloud", "trouble", "top", "bottom", "leave", "map", "journal", "charts", "menu", "drawer", "toggle-lines", "lines-state", "toggle-calm", "calm-state", "par", "act", "act-finale", "badges", "crest", "mist", "whisper", "words", "speaker", "hush", "book", "page", "book-footer", "full-sights", "shut", "shared", "remix", "onward", "notice", "notice-count", "news", "dismiss", "sanctum", "sanctum-name", "sanctum-count", "sky", "sanctum-shut", "earlier", "later", "sanctum-page", "guests", "bring", "bringing", "forget", "wonder", "turn-page", "vellum-peek", "page-turn", "atlas-map", "atlas-title", "atlas-count", "atlas-turn", "atlas-shut", "chart", "plate", "chart-land", "chart-peek", "nodes", "you", "card", "card-name", "card-status", "mended", "map-mended", "replay", "epilogue", "epilogue-close"].map((id) => [id, $(`#${id}`)]));

  /** Unboxed Land Crest + Serif Title flourish when crossing into a new Land or entering a Sanctuary. */
  let crestTimer = 0, lastLand = -1;
  function showCrest(land, title) {
    if (!ui.crest) return;
    ui.crest.querySelector("svg").innerHTML = CRESTS[land] ?? CRESTS[0];
    setText(ui.crest.querySelector("span"), title);
    ui.crest.classList.add("show");
    clearTimeout(crestTimer);
    crestTimer = setTimeout(() => ui.crest.classList.remove("show"), 2400);
  }

  /** Projects clean, unboxed world-space micro-badges beside mirrors, hinges, and active Torus landmarks. */
  let badgeKey = "";
  function updateBadges(state) {
    const items = [];
    const speeches = [];
    const wide = canvas.clientWidth, high = canvas.clientHeight;
    const minY = Math.max(ui.top.offsetHeight + 36, 86);
    const maxY = Math.max(minY + 10, high - ui.bottom.offsetHeight - 62);
    const project = (worldPt, label, key, cls = "") => {
      const [sx, sy] = apply(outside ? world.camera.view : camera.view, worldPt);
      if (sx < -1.15 || sx > 1.15 || sy < -1.15 || sy > 1.15) return;
      const x = Math.min(Math.max((sx + 1) / 2 * wide, 68), wide - 68);
      const y = Math.min(Math.max((1 - sy) / 2 * high, minY), maxY);
      items.push({ x, y, label, key, cls });
    };
    const projectSpeech = (worldPt, speaker, text) => {
      const [sx, sy] = apply(outside ? world.camera.view : camera.view, worldPt);
      const halfW = Math.min(132, Math.max(90, wide * 0.34));
      const x = Math.min(Math.max((sx + 1) / 2 * wide, halfW + 10), Math.max(halfW + 10, wide - halfW - 10));
      const y = Math.min(Math.max((1 - sy) / 2 * high, Math.max(ui.top.offsetHeight + 68, 118)), Math.max(128, high - ui.bottom.offsetHeight - 54));
      speeches.push({ x, y, speaker, text });
    };
    const blocked = Boolean(passage || vault || !ui.book.hidden || !ui.drawer.hidden || chart);
    if (!blocked) {
      if (outside) {
        const ws = world.state, col = ws[0], row = ws[1], foot = world.renderer.stage.footing(col, row);
        if (ws[12] > 0) project([col, foot + 1.05, row], "Reflect", "E", "echo");
        else if (ws[9] === 1 && world.star >= 0) project([col, foot + 1.08, row], titles[world.world.stars[world.star].room] ?? "Enter", "↵");
        else if (ws[9] === 2) project([col, foot + 1.05, row], "Turn bridge", "F", "fold");
        else if (world.vault) project([col, foot + 1.25, row], nameOfVault(world.vault), isVaultUnlocked(world.vault) ? "↵" : "🔒");
        if (ws[9] === 1 && world.star >= 0 && world.world.stars[world.star].room === 11 && world.zeroSeamUnlocked && titles[ZERO_SEAM_SLOT]) {
          project([col, foot + 1.56, row], "The Zero Seam", "X", "fold");
        }
      } else if (state && state[5] !== 1) {
        const shores = play.readShores(), asking = shores[6], { island } = play.renderer.stage;
        if (asking > 0 && asking <= 3 && island) {
          const at = 34 + shores[7] * 6, mcol = state[at + 1], mrow = state[at + 2];
          project([mcol - island.half[0], 0.96, mrow - island.half[1]], ASKING[asking], "E", "echo");
        }
        if (play.room?.foldMode && island && !save.best[current] && state[3] < 4) {
          project([island.hinge, 0.72, 0], state[1] ? "Unfold" : "Fold", "F", "fold");
        }
        const sp = story.speech;
        if (sp && performance.now() < sp.until && island) {
          if (sp.isEcho && shores[0] > 0.5) {
            projectSpeech([shores[1] - island.half[0], 1.18, shores[2] - island.half[1]], sp.speaker, sp.text);
          } else {
            const who = sp.who ?? (state[2] | 0);
            const cat = 16 + who * 6;
            if (state[cat] === 1) projectSpeech([state[cat + 1] - island.half[0], 1.24 + state[cat + 3], state[cat + 2] - island.half[1]], sp.speaker, sp.text);
          }
        } else if (sp && performance.now() >= sp.until) {
          story.speech = null;
        }
      }
    }
    const nextKey = items.map((b) => `${b.label}:${b.key}:${b.x.toFixed(0)}:${b.y.toFixed(0)}`).join("|")
      + "||" + speeches.map((s) => `${s.speaker}:${s.text}:${s.x.toFixed(0)}:${s.y.toFixed(0)}`).join("|");
    if (nextKey === badgeKey) return;
    badgeKey = nextKey;
    ui.badges.replaceChildren(
      ...items.map(({ x, y, label, key, cls }) => {
        const el = document.createElement("div");
        el.className = `badge ${cls}`.trim();
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
        const k = document.createElement("kbd");
        k.textContent = key;
        el.append(k, document.createTextNode(label));
        return el;
      }),
      ...speeches.map(({ x, y, speaker, text }) => {
        const el = document.createElement("div");
        el.className = "speech";
        el.dataset.speaker = speaker;
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
        const who = document.createElement("b");
        who.textContent = SPEAKERS[speaker] ?? speaker;
        el.append(who, document.createTextNode(`“${text}”`));
        return el;
      }),
    );
  }
  // The rooms, by where their stars are: each land with its Sanctuaries, and the Reverse after the Obverse.
  const buttons = new Map(), groups = [];
  const openFrom = (id) => () => {
    const why = whyShut(id);
    if (!why) return void launch(id);
    foley.unlock();
    foley.play(DEEDS.DULL);
    setText(ui.aloud, `Room ${numeral(id)}, ${titles[id]}: ${why}`);
    const button = buttons.get(id);
    button.classList.remove("nudge");
    void button.offsetWidth;
    button.classList.add("nudge");
  };
  world.worlds.forEach((own, sheet) => {
    const held = new Set(own.vaults.flatMap(({ stars }) => stars)), part = Object.assign(document.createElement("section"), { className: "sheet" });
    part.append(Object.assign(document.createElement("h3"), { textContent: sheet ? "The Reverse" : "The Obverse", className: "side" }));
    ui.ribbon.append(part);
    const group = (title, land, rooms) => {
      if (!rooms.length) return;
      const head = document.createElement("h3"), note = Object.assign(document.createElement("p"), { hidden: true }), rows = document.createElement("div");
      head.append(document.createElement("i"), title, document.createElement("small"));
      head.dataset.land = land;
      for (const id of rooms) {
        const button = Object.assign(document.createElement("button"), { type: "button" });
        button.append(...[numeral(id), titles[id], ""].map((text, i) => Object.assign(document.createElement(["b", "span", "small"][i]), { textContent: text })));
        button.addEventListener("click", openFrom(id));
        rows.append(button);
        buttons.set(id, button);
      }
      part.append(head, note, rows);
      groups.push({ rooms, note, count: head.lastElementChild });
    };
    LANDS.forEach((name, land) => {
      group(name, land, own.stars.filter((star, i) => !held.has(i) && own.biome[own.at(star.col, star.row)] === land).map(({ room }) => room).sort((a, b) => a - b));
      for (const v of own.vaults) if (own.biome[v.cell] === land) group(nameOfVault(v, sheet), land, v.stars.map((star) => own.stars[star].room));
    });
  });
  CAST.forEach(({ name, ring }, who) => {
    const button = Object.assign(document.createElement("button"), { type: "button", title: `${who + 1}, or Tab` });
    button.style.setProperty("--ring", ring);
    const [first, last] = name.split(" ");
    button.append(document.createElement("i"), Object.assign(document.createElement("span"), { textContent: last ?? first }), Object.assign(document.createElement("kbd"), { textContent: who + 1 }));
    button.setAttribute("aria-label", name);
    button.addEventListener("click", () => send(CHOOSE + who));
    ui.cast.append(button);
  });
  /** Whether the star of a room is awake, and its Obelisk still untouched. */
  const isMystery = (id) => Boolean(secrets.has(id) && save.best[id] && !save.secrets[id]);
  /** What is in the way of a room, in words, or nothing. A room that was solved is never shut again. */
  const whyShut = (id) => { const at = save.best[id] ? null : world.lockOf(id); return at && at.lock !== LOCK.NONE ? world.why(at.sheetId, at.star) : ""; };
  function showRibbon() {
    world.renderer.stage.uncharted = new Set(world.world.vaults.filter(({ stars }) => stars.some((star) => isMystery(world.world.stars[star].room))).map(({ cell }) => cell));
    world.renderer.stage.sealedVaults = new Set(world.world.vaults.filter((v) => world.isSealed(v)).map(({ cell }) => cell));
    for (const [id, button] of buttons) {
      const done = Boolean(save.best[id]), why = whyShut(id), [, , note] = button.children;
      button.classList.toggle("done", done);
      button.classList.toggle("mystery", isMystery(id));
      button.classList.toggle("claimed", Boolean(save.secrets[id]));
      button.setAttribute("aria-disabled", Boolean(why));
      setText(note, done ? `Best ${save.best[id]}` : why || "Open");
      button.setAttribute("aria-label", `Room ${numeral(id)}, ${titles[id]}. ${why || (done ? `Complete, best ${save.best[id]}` : "Open")}${isMystery(id) ? ", Uncharted Mystery" : save.secrets[id] ? ", Obelisk claimed" : ""}`);
      if (!outside && !shared && id === current) button.setAttribute("aria-current", "true"); else button.removeAttribute("aria-current");
    }
    // What is in the way of all that is left of a Sanctuary is said once, over it.
    for (const { rooms, note, count } of groups) {
      const whys = rooms.map(whyShut).filter(Boolean), one = whys.length > 1 && new Set(whys).size === 1;
      note.hidden = !one;
      setText(note, one ? whys[0] : "");
      setText(count, `${rooms.filter((id) => save.best[id]).length}/${rooms.length}`);
      if (one) for (const id of rooms) if (whyShut(id)) setText(buttons.get(id).children[2], whys[0].split(" —")[0]);
    }
    ui.ribbon.children[1].hidden = !world.reverseUnlocked;
  }
  function showSettings() {
    setText(ui.quality, save.crisp ? "Crisp" : "High");
    ui.visuals.setAttribute("aria-label", `Visuals: ${save.crisp ? "Crisp" : "High"}`);
    const label = SOUND_LABELS[save.sound] ?? "Full";
    setText(ui["sound-state"], label);
    ui.sound.setAttribute("aria-label", `Sound: ${label}`);
    ui.sound.dataset.mode = save.sound;
    ui["wave-in"].style.display = save.sound === "muted" ? "none" : "";
    ui["wave-out"].style.display = save.sound === "full" ? "" : "none";
    ui.cross.style.display = save.sound === "muted" ? "" : "none";
    setText(ui["lines-state"], save.lines ? "On" : "Off");
    ui["toggle-lines"].setAttribute("aria-pressed", save.lines);
    setText(ui["calm-state"], isCalm() ? "On" : "Off");
    ui["toggle-calm"].setAttribute("aria-pressed", isCalm());
    document.body.classList.toggle("calm", isCalm());
    ui["full-sights"].checked = Boolean(save.fullSights);
    play.renderer.crisp = world.renderer.crisp = pace.crisp = save.crisp;
    foley.setMode(save.sound);
  }
  ui["toggle-lines"].addEventListener("click", () => {
    save.lines = !save.lines;
    if (!save.lines) story.clearTimers();
    keep();
    badgeKey = "";
    showSettings();
  });
  ui["toggle-calm"].addEventListener("click", () => { chooseCalm(!isCalm()); showSettings(); });
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", showSettings);
  ui["full-sights"].addEventListener("change", () => {
    save.fullSights = ui["full-sights"].checked;
    keep();
    if (!ui.book.hidden) renderJournal();
  });
  ui.visuals.addEventListener("click", () => { save.crisp = !save.crisp; keep(); pace.fresh(); showSettings(); });
  ui.sound.addEventListener("click", () => {
    save.sound = SOUND_MODES[(SOUND_MODES.indexOf(save.sound) + 1) % SOUND_MODES.length];
    save.muted = save.sound === "muted";
    keep();
    foley.unlock();
    showSettings();
  });
  ui.undo.addEventListener("click", () => (outside ? world.undo() : send(UNDO)));
  ui.reset.addEventListener("click", () => {
    if (outside) { world.reset(); story.resetWrapOrigin(world.state[0], world.state[1]); }
    else send(RESET);
  });
  ui.again.addEventListener("click", () => { send(RESET); canvas.focus({ preventScroll: true }); });
  ui.fold.addEventListener("click", () => send(FOLD));
  ui["fold-b"].addEventListener("click", () => send(FOLD_B));
  ui.reflect.addEventListener("click", (event) => { if (outside) world.reflect(); else send(REFLECT); if (event.detail > 0) canvas.focus({ preventScroll: true }); });
  ui.view.addEventListener("click", () => camera.look(!camera.overhead));
  ui.next.addEventListener("click", () => { leave(); canvas.focus({ preventScroll: true }); });
  ui.leave.addEventListener("click", leave);
  ui.map.addEventListener("click", () => openMap(!chart));
  ui["turn-page"].addEventListener("click", () => turnPage());
  ui.journal.addEventListener("click", () => openBook(ui.book.hidden));
  ui.shut.addEventListener("click", () => openBook(false));
  ui.menu.addEventListener("click", () => openDrawer(ui.drawer.hidden));
  ui.hush.addEventListener("click", () => { ui.whisper.hidden = true; canvas.focus({ preventScroll: true }); });
  ui.act.addEventListener("click", (event) => { if (event.detail > 0) canvas.focus({ preventScroll: true }); act(); });
  ui["act-finale"].addEventListener("click", (event) => { if (event.detail > 0) canvas.focus({ preventScroll: true }); actFinale(); });

  // ---- Rooms from outside ----

  // ---- Unlock toast queue & transient fold-refusal cue ----

  const NOTICE_IDLE_MS = 5500, NOTICE_QUEUED_MS = 3800;
  const noticeQueue = [];
  let noticeCurrent = null, noticeTimer = 0, noticePaused = false, foldCueTimer = 0;

  function renderNoticeCount() {
    const waiting = noticeQueue.length;
    ui["notice-count"].hidden = waiting === 0;
    if (waiting > 0) setText(ui["notice-count"], `+${waiting} more`);
  }
  function scheduleNotice() {
    clearTimeout(noticeTimer);
    noticeTimer = 0;
    if (!noticeCurrent || noticePaused) return;
    noticeTimer = setTimeout(() => advanceNotice(false), noticeQueue.length ? NOTICE_QUEUED_MS : NOTICE_IDLE_MS);
  }
  function advanceNotice(fromUser = false) {
    clearTimeout(noticeTimer);
    noticeTimer = 0;
    if (!noticeQueue.length) {
      noticeCurrent = null;
      ui.notice.hidden = true;
      ui["notice-count"].hidden = true;
      if (fromUser) canvas.focus({ preventScroll: true });
      return;
    }
    noticeCurrent = noticeQueue.shift();
    setText(ui.news, noticeCurrent.text);
    ui.notice.classList.toggle("bad", Boolean(noticeCurrent.bad));
    ui.notice.hidden = false;
    renderNoticeCount();
    scheduleNotice();
  }
  function clearNotices() {
    clearTimeout(noticeTimer);
    noticeTimer = 0;
    noticeQueue.length = 0;
    noticeCurrent = null;
    ui.notice.hidden = true;
    ui["notice-count"].hidden = true;
  }
  /** Says something in passing, strictly one banner at a time (FIFO queue with deduplication). */
  function notify(text, bad = false) {
    const msg = String(text ?? "").trim();
    if (!msg) return;
    if (noticeCurrent?.text === msg || noticeQueue.some((item) => item.text === msg)) return;
    noticeQueue.push({ text: msg, bad: Boolean(bad) });
    if (!noticeCurrent) advanceNotice(false);
    else { renderNoticeCount(); scheduleNotice(); }
  }
  function clearFoldCue() { clearTimeout(foldCueTimer); foldCueTimer = 0; }
  function showFoldCue(text) {
    clearFoldCue();
    setText(ui.hint, text);
    ui.hint.hidden = false;
    setText(ui.aloud, text);
    foldCueTimer = setTimeout(() => { if (!outside && ui.hint.textContent === text) ui.hint.hidden = true; }, 2200);
  }
  ui.dismiss.addEventListener("click", () => advanceNotice(true));
  ui.notice.addEventListener("pointerenter", () => { noticePaused = true; clearTimeout(noticeTimer); noticeTimer = 0; });
  ui.notice.addEventListener("pointerleave", () => { noticePaused = false; scheduleNotice(); });
  ui.notice.addEventListener("focusin", () => { noticePaused = true; clearTimeout(noticeTimer); noticeTimer = 0; });
  ui.notice.addEventListener("focusout", () => { noticePaused = false; scheduleNotice(); });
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
    dropFinale();
    clearNotices();
    ui.whisper.hidden = true;
    openBook(false);
    openDrawer(false);
    openVault(null);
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
    const fs = state[1] | 0, hasB = Boolean(play.room?.foldBMode);
    const aFolded = fs === 1 || fs === 3 || fs === 4, bFolded = fs === 2 || fs === 3 || fs === 4;
    setText(ui.fold.lastElementChild, hasB ? (aFolded ? "Unfold A" : "Fold A") : (aFolded ? "Unfold" : "Fold"));
    setText(ui["fold-b"].lastElementChild, bFolded ? "Unfold B" : "Fold B");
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
    else if (world.vault) {
      if (!isVaultUnlocked(world.vault)) {
        foley.unlock();
        return tellSeal(world.vault);
      }
      openVault(world.vault);
    }
  }
  /** Enters the 6-Obelisk secret finale from the Antipode Arch when unsealed. */
  function actFinale() {
    if (!outside || passage || chart || !world.zeroSeamUnlocked || !titles[ZERO_SEAM_SLOT]) return;
    if (world.star >= 0 && world.world.stars[world.star].room === 11) enter(ZERO_SEAM_SLOT);
  }

  // ---- In a Sanctuary ----

  /** The Sanctuary that is open, which page of its sky is, and the stars on that. */
  let vault = null, page = 0, sky = [];
  const roomsOf = ({ stars }) => stars.map((star) => world.world.stars[star].room);
  function nameOfVault({ col, row }, sheet = world.activeSheet) { return VAULTS[`${col},${row}`] ?? `Sanctuary of the ${LANDS[world.worlds[sheet].biome[world.worlds[sheet].at(col, row)]]}`; }
  function openVault(which) {
    if (vault === which) return;
    if (which) { openBook(false); openDrawer(false); world.halt(); world.held = []; ui.whisper.hidden = true; foley.unlock(); foley.play(DEEDS.ARRIVE); ui.crest.classList.remove("show"); }
    vault = which;
    ui.sanctum.hidden = !which;
    place = "";
    if (!which) return void canvas.focus({ preventScroll: true });
    const rooms = roomsOf(which), next = rooms.findIndex((id) => !save.best[id] || isMystery(id));
    page = Math.floor(Math.max(next, 0) / PAGE);
    showVault();
    (sky[Math.max(next, 0) % PAGE] ?? sky[0])?.focus({ preventScroll: true });
    setText(ui.aloud, `${nameOfVault(which)}: ${rooms.length} ${rooms.length === 1 ? "room" : "rooms"}`);
  }
  function showVault() {
    if (!vault) return;
    const rooms = roomsOf(vault), pages = Math.ceil(rooms.length / PAGE), awake = rooms.filter((id) => save.best[id]).length, claimed = rooms.filter((id) => save.secrets[id]).length;
    ui.sanctum.dataset.land = world.world.biome[vault.cell];
    setText(ui["sanctum-name"], nameOfVault(vault));
    setText(ui["sanctum-count"], `${awake} of ${rooms.length} awake${claimed ? ` · ${claimed} ${claimed === 1 ? "Obelisk" : "Obelisks"}` : ""}`);
    for (const id of ["earlier", "later", "sanctum-page"]) ui[id].hidden = pages < 2;
    ui.earlier.disabled = page === 0;
    ui.later.disabled = page === pages - 1;
    setText(ui["sanctum-page"], `${page + 1} / ${pages}`);
    sky = drawConstellation(ui.sky, { land: world.world.biome[vault.cell], page, enter: (id) => { foley.unlock(); openVault(null); enter(id); },
      rooms: rooms.map((id) => ({ id, numeral: numeral(id), title: titles[id], best: save.best[id], secret: secrets.has(id), claimed: Boolean(save.secrets[id]) })) });
  }
  const leaf = (by) => { page += by; showVault(); sky[0]?.focus({ preventScroll: true }); };
  ui.earlier.addEventListener("click", () => leaf(-1));
  ui.later.addEventListener("click", () => leaf(1));
  ui["sanctum-shut"].addEventListener("click", () => openVault(null));
  ui.sanctum.addEventListener("click", (event) => { if (event.target === ui.sanctum) openVault(null); });
  /** The next star over, in the way of an arrow. */
  function glance(x, y) {
    const middle = (button) => { const box = button.getBoundingClientRect(); return [box.left + box.width / 2, box.top + box.height / 2]; }, from = sky.includes(document.activeElement) ? middle(document.activeElement) : null;
    if (!from) return void sky[0]?.focus({ preventScroll: true });
    const [to] = sky.map((button) => { const [u, v] = middle(button), along = (u - from[0]) * x + (v - from[1]) * y, aside = Math.abs((u - from[0]) * y) + Math.abs((v - from[1]) * x); return { button, along, worth: along + aside * 2 }; }).filter(({ along }) => along > 8).sort((a, b) => a.worth - b.worth);
    to?.button.focus({ preventScroll: true });
  }

  /** Down into a room. Its island is built while the world is still on screen. */
  function enter(id) {
    if (passage || finaleTimer) return;
    openVault(null);
    if (chart) openMap(false);
    ui.whisper.hidden = true;
    world.halt();
    world.held = [];
    // A room that was left half way is as it was.
    const same = play.room && !shared && id === current && !won && readState()[12] === id && readState()[5] !== 1;
    if (same) { play.halt(); shown = ""; } else deal(id);
    if (!shared) story.enterRoom({ state: readState(), room: play.room, roomId: current });
    foley.setLand(play.lands[0] ?? 0);
    tidyAddress();
    if (!outside) return;
    foley.play(DEEDS.DIVE);
    passage = { down: true, t: 0 };
  }

  /** Back up, onto the very cell that one went down from. */
  function leave() {
    if (outside || passage) return;
    play.halt();
    story.leaveRoom();
    tidyAddress();
    ui.won.hidden = ui.shared.hidden = true;
    foley.play(DEEDS.RISE);
    passage = { down: false, t: 0 };
  }

  function cross(out) {
    outside = out;
    clearFoldCue();
    // Nothing that was said out in the world is still up in a room.
    if (!out) ui.whisper.hidden = true;
    pace.fresh();
    document.body.classList.toggle("roomy", !out);
    for (const id of ["leave", "view"]) ui[id].hidden = out;
    ui.charts.hidden = !out;
    if (out) {
      foley.setDeep(false);
      for (const id of ["fold", "fold-b", "cast", "won", "hint", "reflect", "shared", "act-finale"]) ui[id].hidden = true;
      ui.undo.title = "Z or Backspace";
      document.title = "Cardbound: The Folded Atlas";
      place = "";
    } else {
      for (const id of ["act", "act-finale", "hint"]) ui[id].hidden = true;
      shown = "";
      dress();
    }
    play.reframe();
    showRibbon();
    margins();
  }

  // ---- The finale, and what comes after it ----

  /** How long the gold leaf and the chord have to themselves before the epilogue comes up, in ms. */
  const FINALE_BEAT = 1800;
  /** The crest on the plaque and on the map, and the way back to the epilogue: there for good once Hall 8 is freed. */
  function showMended() {
    ui.mended.hidden = ui["map-mended"].hidden = !isMended();
    ui.replay.hidden = !isMended() || !save.seenFinale;
  }
  function beginFinale() {
    if (finaleTimer || ui.epilogue.open) return;
    openBook(false);
    openDrawer(false);
    world.halt();
    world.held = [];
    for (const bar of [ui.top, ui.bottom, ui.act]) bar.inert = true;
    story.onAtlasMended();
    world.renderer.stage.mend([world.state[0], world.state[1]]);
    foley.mended();
    finaleTimer = setTimeout(() => {
      dropFinale();
      // It counts as seen once it is really there, and not before.
      openEpilogue();
      save.seenFinale = true;
      keep();
      showMended();
    }, FINALE_BEAT);
  }
  /** Lets go of a finale that has not come up yet, and of an epilogue that has. One that was never seen is still due. */
  function dropFinale() {
    clearTimeout(finaleTimer);
    finaleTimer = 0;
    for (const bar of [ui.top, ui.bottom, ui.act]) bar.inert = false;
    if (ui.epilogue.open) ui.epilogue.close();
  }
  /** What the player has done, counted off the save each time that it is shown. */
  function countDeeds() {
    const awake = atlas.filter((id) => save.best[id]).length, par = atlas.filter((id) => save.best[id] && save.best[id] <= PARS[id]).length;
    const conches = LETTERS.filter((_, voice) => save.lore.includes(voice)).length;
    let halls = 0;
    for (let bits = world.freedHalls; bits; bits >>= 1) halls += bits & 1;
    return { awake, par, conches, halls, rooms: atlas.length, letters: LETTERS.length };
  }
  function openEpilogue() {
    if (ui.epilogue.open) return;
    openDrawer(false);
    openBook(false);
    openVault(null);
    ui.whisper.hidden = true;
    world.halt();
    world.held = [];
    play.release();
    const { awake, par, conches, halls, rooms, letters } = countDeeds(), whole = awake === rooms && conches === letters;
    for (const [id, text] of [["stars", `${awake} / ${rooms}`], ["pars", `${par} / ${rooms}`], ["conches", `${conches} / ${letters}`], ["halls", `${halls} / 8`]]) setText($(`#deed-${id}`), text);
    ui.epilogue.classList.toggle("whole", whole);
    setText($("#epilogue-line"), whole ? "Every crease, shore, and lamp across both sheets stands whole." : "The spine holds true—unlit stars and quiet shores still await your return.");
    overlayKey = "";
    ui.epilogue.showModal();
    ui["epilogue-close"].focus({ preventScroll: true });
    $("#credits").scrollTop = 0;
  }
  /** Back to walking about, with every room, letter and page as free as before. */
  function closeEpilogue() {
    if (!ui.epilogue.open) return;
    ui.epilogue.close();
    place = "";
    canvas.focus({ preventScroll: true });
  }
  ui["epilogue-close"].addEventListener("click", closeEpilogue);
  ui.epilogue.addEventListener("cancel", (event) => { event.preventDefault(); closeEpilogue(); });
  ui.replay.addEventListener("click", () => { foley.unlock(); openEpilogue(); });

  function openMap(open) {
    if (!outside || passage || chart === open) return;
    if (open) { openBook(false); openDrawer(false); openVault(null); ui.whisper.hidden = true; }
    chart = open;
    foley.unlock();
    foley.play(DEEDS.RISE);
    world.halt();
    world.held = [];
    world.refresh();
    ui.map.setAttribute("aria-expanded", open);
    ui.act.hidden = ui["act-finale"].hidden = ui.reflect.hidden = true;
    place = "";
    atlasMap.show(open);
    if (!open) canvas.focus({ preventScroll: true });
    setText(ui.aloud, open ? "The map of the world. Arrow keys go from star to star, Enter goes there." : "Back in the world");
  }

  // ---- Straight to a place ----

  /** Stands on a cell of either sheet at once. */
  function goTo(cell, sheet = world.activeSheet) {
    const from = world.activeSheet;
    if (!world.go(cell, sheet)) return false;
    if (from !== world.activeSheet) syncMusic();
    story.resetWrapOrigin(world.state[0], world.state[1]);
    stood = world.state[8];
    stirred = true;
    place = "";
    return true;
  }
  /** Goes to the star of a room and right into it, so that one comes up again there. False if the way is barred. */
  function launch(id) {
    if (passage || finaleTimer) return false;
    const at = world.lockOf(id);
    if (outside && at && !goTo(world.worlds[at.sheetId].stars[at.star], at.sheetId) && !save.best[id]) return false;
    openDrawer(false);
    enter(id);
    return true;
  }
  const atlasMap = new AtlasMap({
    ui, world, crests: CRESTS, vaultName: nameOfVault,
    room: (id) => ({ numeral: numeral(id), title: titles[id], best: save.best[id], mystery: isMystery(id) }),
    play: launch,
    visit(which, sheet) {
      if (!goTo(which, sheet)) return false;
      openMap(false);
      openVault(world.vault);
      return true;
    },
    walk(col, row) {
      const { state } = world, here = Math.round(state[0]) === col && Math.round(state[1]) === row;
      if (!here && !world.canWalk(col, row)) return false;
      openMap(false);
      if (!here) world.walkTo(col, row, 1.7);
      return true;
    },
    home(sheet) {
      if (!goTo(world.worlds[sheet].home, sheet)) return false;
      openMap(false);
      return true;
    },
    refuse() { foley.unlock(); foley.play(DEEDS.DULL); },
    shut: () => openMap(false),
  });

  /** Executes a Book-Turn between Obverse and Reverse with a crisp ~450 ms single-canvas fold sweep. */
  function turnPage() {
    if (!outside || passage || chart || flipping || !world.reverseUnlocked) return;
    foley.unlock();
    if (!world.canFlipHere) {
      foley.playPageSnap();
      document.body.classList.remove("page-snap");
      void document.body.offsetWidth;
      document.body.classList.add("page-snap");
      setTimeout(() => document.body.classList.remove("page-snap"), 240);
      notify("Open sky beneath this stone — check Vellum Peek on the Map");
      story.onFirstBlockedFlip();
      return;
    }
    flipping = true;
    const snap = ui["page-turn"];
    const useAnim = !isCalm() && canvas.width > 0 && canvas.height > 0;
    if (useAnim) {
      snap.width = canvas.width;
      snap.height = canvas.height;
      const ctx = snap.getContext("2d");
      if (ctx) {
        try { ctx.drawImage(canvas, 0, 0); } catch { /* Skip snapshot on tainted/empty canvas. */ }
      }
      snap.hidden = false;
      snap.classList.remove("folding");
      void snap.offsetWidth;
      snap.classList.add("folding");
    }
    world.flipSheet();
    foley.playPageTurn();
    syncMusic();
    stash();
    place = "";
    if (world.activeSheet === 1) story.onFirstFlipReverse();
    showCrest(world.here, world.activeSheet === 1 ? "The Reverse" : "The Obverse");
    const finish = () => {
      snap.hidden = true;
      snap.classList.remove("folding");
      flipping = false;
    };
    if (useAnim) setTimeout(finish, 460);
    else finish();
  }

  /** The sightlines that were earned, each with its place in the list, and where a room lies on the compass of the journal. */
  const starOf = (id) => world.world.stars.find(({ room }) => room === id);
  const sightlines = () => SIGHTS.map((sight, i) => ({ ...sight, i })).filter(({ from, voice, to }) => starOf(to) && (from === undefined ? save.lore.includes(voice) : save.best[from] && starOf(from)));
  const compassOf = (id) => onCompass(starOf(id), world.world);
  function renderJournal() {
    const earned = sightlines();
    const lines = earned.map(({ i, from, voice, to, law, note }) => ({
      law, note, fresh: !save.sighted.includes(i), claimed: from === undefined ? save.claimed.length > 0 : Boolean(save.secrets[to]),
      from: from === undefined ? LETTERS[voice].at : compassOf(from), to: compassOf(to),
      lesson: from === undefined ? LETTERS[voice].name : `${numeral(from)} ${titles[from]}`, goal: from === undefined ? VAULTS["19,18"] : `${numeral(to)} ${titles[to]}`,
    }));
    if (world.unfoldedDawn) {
      lines.push({
        law: "The Unfolded Dawn",
        note: "All six Ancient Obelisks resonate in concert across the Torus. The Zero Seam holds on its own, and the four bound laws breathe beneath a golden sky.",
        fresh: !save.read.includes(8),
        claimed: true,
        finale: true,
        from: null,
        to: null,
        lesson: "XXXIX The Zero Seam",
        goal: "The Unfolded Dawn",
      });
    }
    ui["book-footer"].hidden = !earned.some(({ from, to }) => !(from === undefined ? save.claimed.length > 0 : Boolean(save.secrets[to])));
    ui["full-sights"].checked = Boolean(save.fullSights);
    fillJournal(ui.page, save.lore, save.lore.filter((voice) => !save.read.includes(voice)), lines, Boolean(save.fullSights));
  }
  function openBook(open) {
    if (ui.book.hidden === !open) return;
    foley.unlock();
    openDrawer(false);
    if (open) openVault(null);
    ui.book.hidden = !open;
    ui.journal.setAttribute("aria-expanded", open);
    if (!open) return void canvas.focus({ preventScroll: true });
    ui.whisper.hidden = true;
    renderJournal();
    save.read = [...save.lore];
    ui.page.querySelector("li.fresh")?.scrollIntoView({ block: "nearest" });
    save.sighted = sightlines().map(({ i }) => i);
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

  /** Shows a dynamic speaker whisper in the footer banner. */
  let hushed = 0;
  function showLine(speakerLabel, text, speakerKey = "orin", duration = 5600) {
    setText(ui.words, `“${text}”`);
    setText(ui.speaker, speakerLabel);
    ui.whisper.dataset.speaker = speakerKey;
    ui.whisper.hidden = false;
    hushed = performance.now() + duration;
    setText(ui.aloud, `${speakerLabel}. ${text}`);
  }
  function whisper(voice) {
    const { name, text } = LETTERS[voice];
    // Whoever goes straight to a star past a shell hears it on the way down into the room. It waits in the Journal then, and does not hang over the room.
    const away = !outside || Boolean(passage?.down);
    if (!away) showLine(SPEAKERS.orin, text, "orin", 5000 + text.length * 62);
    if (save.lore.includes(voice)) return;
    save.lore.push(voice);
    ui.journal.classList.add("news");
    if (!away) setText(ui.aloud, `${name}. ${text}`);
  }

  let place = "", saved = "", told = false, stirred = false, stood = -1;
  /** Everything round the picture that follows from where the Cartographer stands. */
  function showWorld(events) {
    const { state } = world, awake = world.world.stars.filter((_, i) => world.isAwake(i)).length;
    // Trigger Master Orin's opening Compass Spire whisper after the player's first 2-3 steps.
    if ((events & DEEDS.STEP) && !save.lore.includes(0) && !world.isHeard(0)) {
      spireSteps++;
      if (spireSteps >= 2) {
        blood.torus_hear(world.handle, 0);
        foley.play(DEEDS.VOICE);
        whisper(0);
        stash();
      }
    }
    // Goes by what was heard, and not by where one stands: a frame can be long enough to have walked on.
    if (events & DEEDS.VOICE) world.world.conches.forEach(({ voice }, i) => { if (world.isHeard(i) && !save.lore.includes(voice)) whisper(voice); });
    if (events & DEEDS.CLAIM) {
      world.world.obelisks.forEach((_, i) => { if (world.isClaimed(i) && !save.claimed.includes(i)) save.claimed.push(i); });
      keep();
      notify("✦ An Ancient Obelisk is claimed, on ground that no road leads to.");
    }
    story.onWorldTick({ events, state, things: world.view.things, world: world.world });
    // Whoever steps into a Sanctuary sees its sky at once (or hears a gentle prompt if sealed).
    if (!state[5] && !passage && state[8] !== stood) {
      if (stood >= 0 && world.vault && !chart) {
        if (isVaultUnlocked(world.vault)) openVault(world.vault);
        else tellSeal(world.vault);
      }
      stood = state[8];
    }
    const hereLand = world.here;
    if (lastLand >= 0 && hereLand !== lastLand) {
      foley.setLand(hereLand);
      if (!chart && !passage && !vault) showCrest(hereLand, LANDS[hereLand]);
    }
    lastLand = hereLand;
    if (!ui.whisper.hidden && performance.now() > hushed) ui.whisper.hidden = true;
    // Kept as soon as everything has come to rest, and at once if something was found.
    if (events || state[5]) stirred = true;
    if (stirred && !state[5] || events & (DEEDS.VOICE | DEEDS.UNVEIL | DEEDS.CLAIM)) { stirred = Boolean(state[5]); stash(); }
    const settled = !passage && !chart, star = settled ? world.star : -1, hinge = settled && state[9] === 2, inside = settled && !vault ? world.vault : null, land = LANDS[world.here];
    const atAntipode = star >= 0 && world.world.stars[star].room === 11;
    const obelisks = world.obelisksClaimed, finaleOpen = world.zeroSeamUnlocked && Boolean(titles[ZERO_SEAM_SLOT]);
    const revUnlocked = world.reverseUnlocked, eyeletLit = (world.pinFlags & 1) !== 0, hall1Freed = (world.freedHalls & 1) !== 0, hall2Freed = (world.freedHalls & 2) !== 0, hall3Freed = (world.freedHalls & 4) !== 0, hall4Freed = (world.freedHalls & 8) !== 0, hall5Freed = (world.freedHalls & 16) !== 0, hall6Freed = (world.freedHalls & 32) !== 0, hall7Freed = (world.freedHalls & 64) !== 0;
    if (revUnlocked && !wasReverseUnlocked) { wasReverseUnlocked = true; story.onReverseUnlock(); }
    if (eyeletLit && !wasEyeletLit) { wasEyeletLit = true; story.onFirstEyeletPierced(); }
    if (settled) tellOpenings();
    if (hall1Freed && !wasHall1Freed) { wasHall1Freed = true; story.onHall1Freed(); }
    if (hall2Freed && !wasHall2Freed) {
      wasHall2Freed = true;
      pendingHall2Story = true;
      notify("✦ The Green Lock is freed — the Prism Canyons bridge answers on the Obverse.");
    }
    if (pendingHall2Story && world.activeSheet === 0 && settled) {
      pendingHall2Story = false;
      story.onHall2Freed();
    }
    if (hall3Freed && !wasHall3Freed) {
      wasHall3Freed = true;
      pendingHall3Story = true;
      notify("✦ The Thrown Glass is freed — the Mirror Archipelago sea frames answer on the Obverse.");
    }
    if (pendingHall3Story && world.activeSheet === 0 && settled) {
      pendingHall3Story = false;
      story.onHall3Freed();
    }
    if (hall4Freed && !wasHall4Freed) {
      wasHall4Freed = true;
      pendingHall4Story = true;
      notify("✦ The Crossed Crease is freed — the Paper Citadel belfry stands true on the Obverse.");
    }
    if (pendingHall4Story && world.activeSheet === 0 && settled) {
      pendingHall4Story = false;
      story.onHall4Freed();
    }
    if (hall5Freed && !wasHall5Freed) {
      wasHall5Freed = true;
      pendingHall5Story = true;
      notify("✦ The Sunken Seam is freed — the Mason's Post keeps its footing on the Obverse.");
    }
    if (pendingHall5Story && world.activeSheet === 0 && settled) {
      pendingHall5Story = false;
      story.onHall5Freed();
    }
    if (hall6Freed && !wasHall6Freed) {
      wasHall6Freed = true;
      pendingHall6Story = true;
      notify("✦ The Twin Lamps are freed — the Confluence Cairn burns clear on the Obverse.");
    }
    if (pendingHall6Story && world.activeSheet === 0 && settled) {
      pendingHall6Story = false;
      story.onHall6Freed();
    }
    if (hall7Freed && !wasHall7Freed) {
      wasHall7Freed = true;
      pendingSpineStory = true;
      notify("✦ The Unstitched Vault is freed — the Spire of the Reverse burns brighter.");
    }
    if (pendingSpineStory && settled && !vault && isAtReverseSpire()) {
      pendingSpineStory = false;
      story.onSpineAwake();
    }
    if (settled && !vault && !flipping && isFinaleDue()) beginFinale();
    if (ui.mended.hidden === isMended()) showMended();
    ui["turn-page"].hidden = !settled || !revUnlocked;
    ui["turn-page"].dataset.sheet = String(world.activeSheet);
    setText(ui["turn-page"].lastElementChild, world.activeSheet === 1 ? "Obverse" : "Turn Page");
    const key = [world.activeSheet, revUnlocked, world.canFlipHere, star, hinge, inside?.cell, chart, land, awake, state[7], state[12], world.resettable(), star >= 0 && world.isAwake(star), state[5] && hinge, obelisks, finaleOpen, world.unfoldedDawn].join();
    if (key === place) return;
    const before = ui.act.hidden;
    place = key;
    ui.name.replaceChildren(world.activeSheet === 1 ? "The Reverse" : world.unfoldedDawn ? "The Unfolded Atlas" : "The Folded Atlas");
    ui.biome.hidden = false;
    ui.biome.dataset.land = world.here;
    setText(ui.biome, land);
    setText(ui.moves, awake ? `✦ ${awake} awake` : "");
    ui.undo.disabled = !state[7];
    ui.reset.disabled = !world.resettable();
    ui.reset.title = "R: puts what was moved in this land back where it was. Stars and letters stay yours.";
    ui.act.hidden = star < 0 && !hinge && !inside;
    ui["act-finale"].hidden = !settled || !atAntipode || !finaleOpen;
    if (!ui["act-finale"].hidden) {
      setText(ui["act-finale"].children[1], `XXXIX · ${titles[ZERO_SEAM_SLOT]}${world.unfoldedDawn ? " (Replay)" : ""}`);
      ui["act-finale"].setAttribute("aria-label", `Enter room XXXIX, ${titles[ZERO_SEAM_SLOT]}`);
    }
    ui.reflect.hidden = !settled || !state[12] || !ui.act.hidden;
    setText(ui.reflect.querySelector("span"), "Reflect");
    if (star >= 0) {
      const { room: id } = world.world.stars[star];
      ui.act.classList.toggle("waking", !world.isAwake(star));
      setText(ui.act.children[1], `${numeral(id)} · ${titles[id].replaceAll("-", "\u2011")}`);
      setText(ui.act.children[2], atAntipode && !finaleOpen && world.isAwake(star) ? `${obelisks}/6` : "Enter");
      ui.act.setAttribute("aria-label", `Enter room ${numeral(id)}, ${titles[id]}${atAntipode && !finaleOpen && world.isAwake(star) ? ` (${obelisks} of 6 Obelisks claimed toward the Zero Seam)` : ""}`);
      if (before) setText(ui.aloud, atAntipode && world.isAwake(star) && !finaleOpen ? `Antipode Arch: ${obelisks} of 6 Ancient Obelisks claimed` : `A Star-Blossom: room ${numeral(id)}, ${titles[id]}`);
    } else if (inside) {
      const unlocked = isVaultUnlocked(inside);
      ui.act.classList.toggle("waking", unlocked && inside.stars.some((i) => !world.isAwake(i)));
      setText(ui.act.children[1], nameOfVault(inside));
      setText(ui.act.children[2], unlocked ? "Enter" : "Sealed");
      ui.act.setAttribute("aria-label", unlocked ? `Look at the constellation of ${nameOfVault(inside)}` : `${nameOfVault(inside)}. ${world.why(world.activeSheet, inside.stars.find((i) => world.locks()[i]))}`);
    } else if (hinge) {
      ui.act.classList.remove("waking");
      setText(ui.act.children[1], "Turn the bridge");
      setText(ui.act.children[2], "F");
      ui.act.setAttribute("aria-label", "Turn the bridge on its hinge");
    }
    margins();
  }
  function stash() {
    const obBytes = world.sheetFile(0);
    const revBytes = world.sheetFile(1);
    const obStr = obBytes ? toText(obBytes) : "";
    const revStr = revBytes ? toText(revBytes) : "";
    const key = `${world.activeSheet}:${obStr}:${revStr}:${save.lore.length}`;
    if (key === saved) return;
    saved = key;
    save.activeSheet = world.activeSheet === 1 ? "reverse" : "obverse";
    if (obBytes) save.sheets.obverse = decodeTPToSheet(obBytes, world.worlds[0], "obverse");
    if (revBytes) save.sheets.reverse = decodeTPToSheet(revBytes, world.worlds[1], "reverse");
    told = save.lore.length;
    keep();
  }

  addEventListener("pagehide", stash);
  document.addEventListener("visibilitychange", () => { if (document.hidden) stash(); });

  /** Shown once the Cartographer has come to rest on the star. */
  function celebrate(state) {
    won = true;
    const moves = state[3], id = state[12], secret = play.winKind === 2;
    ui.won.classList.toggle("secret", secret);
    const mastered = play.crown();
    ui.won.classList.toggle("par", mastered);
    ui.par.hidden = !mastered;
    if (secret) return claim(moves, id);
    const  own = id >= 0 && id < GUESTS, first = own && !save.best[id];
    if (own && !(save.best[id] <= moves)) { save.best[id] = moves; keep(); }
    // Its star wakes, out in the world.
    if (own && world.awaken(id)) {
      const citadelNow = isCitadelLit();
      if (citadelNow && !wasCitadelLit) { wasCitadelLit = true; foley.distantBell(); }
      stash();
      syncMusic();
    }
    showRibbon();
    const done = (rooms) => rooms.every((room) => save.best[room]);
    const finale = own && id === ZERO_SEAM_SLOT;
    const isTwelve = own && id === 11;
    const allDone = own && done(atlas);
    const remainingObs = Math.max(0, 6 - world.obelisksClaimed);
    const wonTitle = finale ? "The Zero Seam holds"
      : allDone ? "The Atlas is whole again"
      : isTwelve ? "The four roads meet"
      : own ? "The star is awake"
      : "The way is open";
    setText($("#won-title"), wonTitle);
    const sight = first && SIGHTS.some(({ from }) => from === id);
    if (sight || finale) ui.journal.classList.add("news");
    setText(ui.tally, `${ui.name.textContent} in ${moves} ${moves === 1 ? "move" : "moves"}`);
    const moreText = finale ? "Master Orin's final Concord awaits across the Unfolded Dawn"
      : isTwelve && !allDone ? (remainingObs === 0 ? "The Zero Seam awaits at the Antipode" : `Yet the Antipode still holds ${remainingObs === 6 ? "six" : remainingObs} empty ${remainingObs === 1 ? "socket" : "sockets"}`)
      : sight ? "A new sightline is inked in your journal" : "";
    setText(ui.more, moreText);
    present(moves);
  }
  /** The other way out: it wakes no star, and is kept apart from what does. */
  function claim(moves, id) {
    const own = id >= 0 && id < GUESTS;
    if (own && !(save.secrets[id] <= moves)) { save.secrets[id] = moves; keep(); }
    world.syncRoomObelisks(countRoomObelisks());
    showRibbon();
    setText($("#won-title"), "The Obelisk is claimed");
    setText(ui.tally, `${ui.name.textContent} in ${moves} ${moves === 1 ? "move" : "moves"}`);
    setText(ui.more, own && !save.best[id] ? "Its star is still asleep" : "");
    present(moves);
  }
  function present(moves) {
    ui.more.hidden = !ui.more.textContent;
    setText(ui.next, shared ? "Enter Toroidal World" : "Return to the world");
    ui.wonder.hidden = !shared;
    ui.won.hidden = false;
    ui.next.focus({ preventScroll: true });
    setText(ui.aloud, `Room complete in ${moves} moves${ui.par.hidden ? "" : ", as few as it takes"}`);
  }

  // ---- Keys, fingers and the mouse ----

  window.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    // The epilogue has the keys for as long as it is open, and nothing else is begun in the moment before it.
    if (ui.epilogue.open) {
      if (event.key === "Enter" || event.key === "Escape") { event.preventDefault(); if (!event.repeat) closeEpilogue(); }
      return;
    }
    if (finaleTimer) return void event.preventDefault();
    const key = event.key.toLowerCase(), on = event.target instanceof Element && event.target.closest("button, a");
    // The map has the keys as long as it is open, wherever the focus went.
    if (chart) return atlasMap.key(event);
    if (key === "escape") {
      if (!ui.book.hidden) openBook(false);
      else if (vault) openVault(null);
      else if (!ui.drawer.hidden) openDrawer(false);
      else if (!outside) leave();
      else ui.whisper.hidden = true;
      return;
    }
    if (key === "j" && !event.repeat && (outside || !ui.book.hidden)) return openBook(ui.book.hidden);
    if (!ui.book.hidden || passage) return;
    if (vault) {
      const way = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] }[key];
      if (way) { event.preventDefault(); glance(...way); }
      return;
    }
    // Whoever tabs through the buttons with Shift, or presses one, means the button.
    if (key === "tab" && (event.shiftKey || on)) return;
    if ((key === " " || key === "enter") && on) return;
    if (outside) {
      if (key === "m") { if (!event.repeat) { event.preventDefault(); openMap(true); } return; }
      if (WAYS[key]) {
        event.preventDefault();
        if (!event.repeat) world.press(WAYS[key]);
      } else if (event.repeat) {
        if (key === " ") event.preventDefault();
      } else if (key === "enter" || key === " " || key === "f") {
        event.preventDefault();
        if (key !== "f" || world.state[9] === 2) act();
      } else if (key === "x") actFinale();
      else if (key === "t") { if (!event.repeat) turnPage(); }
      else if (key === "e") world.reflect();
      else if (key === "z" || key === "backspace") world.undo();
      else if (key === "r") { world.reset(); story.resetWrapOrigin(world.state[0], world.state[1]); }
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

  window.addEventListener("keyup", (event) => {
    const key = event.key.toLowerCase();
    if (WAYS[key]) world.release(WAYS[key]);
    if (KEYS[key]) play.release(KEYS[key]);
  });
  window.addEventListener("blur", () => { world.held = []; play.release(); });

  const at = (event) => { const box = canvas.getBoundingClientRect(); return [event.clientX - box.left, event.clientY - box.top]; };
  /** Closer, or further off. Out in the world, far enough off is the map. */
  function pinch(by) {
    if (!outside) return camera.pinch(by);
    if (passage || chart) return;
    const own = world.camera;
    own.zoom = Math.min(Math.max(own.zoom * by, 0.72), 1.6);
    if (own.zoom < 0.75 && by < 1) { openMap(true); own.zoom = 1; }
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
      if (outside) world.renderer.stage.hover = world.pick(here, canvas.clientWidth, canvas.clientHeight);
      else play.renderer.stage.hover = play.pick(here).cell;
      return;
    }
    if (Math.hypot(here[0] - finger.from[0], here[1] - finger.from[1]) > WOBBLE) moved = true;
    if (moved && fingers.size === 1) (outside ? world.camera : camera).drag((finger.last[0] - here[0]) * 0.005, (here[1] - finger.last[1]) * 0.005);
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
    if (!finger || moved || passage || finaleTimer) return;
    openDrawer(false);
    if (!outside) return play.tap(at(event));
    const tapped = world.tap(at(event), canvas.clientWidth, canvas.clientHeight);
    if (tapped && typeof tapped === "object" && tapped.type === "conch") {
      if (!world.isHeard(tapped.index)) {
        blood.torus_hear(world.handle, tapped.index);
        foley.play(DEEDS.VOICE);
        whisper(tapped.voice);
        stash();
      } else {
        whisper(tapped.voice);
      }
    } else if (tapped) act();
  });
  canvas.addEventListener("pointercancel", (event) => { fingers.delete(event.pointerId); spread = 0; });
  canvas.addEventListener("pointerleave", () => { play.renderer.stage.hover = world.renderer.stage.hover = null; });
  canvas.addEventListener("wheel", (event) => { event.preventDefault(); pinch(Math.exp(-event.deltaY * 0.001)); }, { passive: false });

  let lost = false;
  canvas.addEventListener("webglcontextlost", (event) => { event.preventDefault(); lost = true; });
  canvas.addEventListener("webglcontextrestored", () => {
    play.renderer = new FoldedRenderer(canvas, parts);
    if (play.room) play.renderer.load(play.room, false, envFor(liveSlot()));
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
    far.shift = (narrow ? 0.02 : 0.10) - (ui.bottom.offsetHeight / high) * (narrow ? 0.9 : 0.5);
    camera.room = [Math.min(above, shared ? 0.32 : 0.24), Math.min(under, narrow ? 0.42 : 0.3)];
    document.body.style.setProperty("--bar", `${ui.bottom.offsetHeight}px`);
    document.body.style.setProperty("--head", `${$("#plaque").offsetHeight}px`);
  }
  new ResizeObserver(() => { margins(); pace.fresh(); }).observe(document.body);
  new ResizeObserver(() => { if (vault) { const at = sky.indexOf(document.activeElement); showVault(); sky[at]?.focus({ preventScroll: true }); } }).observe(ui.sky);
  for (const bar of [ui.top, ui.bottom]) new ResizeObserver(margins).observe(bar);

  let previous = performance.now(), overlayKey = "";
  /** The way down into a star, and up again: half of it out in the world, half over the island, and light in between. */
  function travelOn(ms) {
    const { down } = passage, was = passage.t, t = (passage.t = isCalm() ? 1 : Math.min(was + ms / 440, 1)), half = 0.52, deep = down ? t : 1 - t;
    if (was < half && t >= half || isCalm()) cross(!down);
    if (outside) world.camera.dive = { to: world.heart(), t: eased(0, half, deep) };
    camera.approach = outside ? 1 : 1 - 0.36 * (1 - eased(half, 1, deep));
    ui.mist.style.opacity = t === 1 ? 0 : Math.pow(1 - Math.min(Math.abs(deep - half) / 0.3, 1), 0.8).toFixed(3);
    if (t < 1) return;
    world.camera.dive = null;
    camera.approach = 1;
    passage = null;
    place = "";
    // Back in the Sanctuary that one went down from, its sky shows what has changed.
    if (!down && current === ZERO_SEAM_SLOT && world.unfoldedDawn) {
      syncMusic();
      showCrest(0, "The Unfolded Dawn");
      if (!save.lore.includes(8)) { whisper(8); stash(); }
    }
    // Only the finale comes before the constellation, the one time that it is due.
    if (!down && world.vault && isVaultUnlocked(world.vault) && roomsOf(world.vault).includes(current) && !isFinaleDue()) openVault(world.vault);
  }
  function frame(now) {
    const ms = Math.max(now - previous, 0);
    previous = now;
    if (lost) { overlayKey = ""; return void requestAnimationFrame(frame); }
    if (passage) travelOn(ms);
    // Behind the epilogue the picture stands still: one frame for each size of the window, and then none.
    if (ui.epilogue.open && !outside) {
      const key = `room:${canvas.clientWidth}x${canvas.clientHeight}`;
      if (key !== overlayKey) { pace.tick(0); play.draw(0, clock, isCalm(), play.readState()); overlayKey = key; }
      return void requestAnimationFrame(frame);
    }
    if (!isCalm()) clock += Math.min(ms, 100) / 1000;
    if (outside) {
      document.body.classList.remove("solving");
      const covered = !passage && (chart || Boolean(vault) || !ui.book.hidden || !ui.drawer.hidden || ui.epilogue.open);
      if (covered) {
        const key = `${canvas.clientWidth}x${canvas.clientHeight}:${save.crisp}:${Boolean(vault)}:${!ui.book.hidden}:${!ui.drawer.hidden}:${chart}:${ui.epilogue.open}`;
        if (key === overlayKey) return void requestAnimationFrame(frame);
        pace.wide = true;
        pace.tick(0);
        showWorld(world.tick(ms * glimpse.rate, true));
        world.draw(Math.min(ms, 100), clock, canvas.width / canvas.height, isCalm());
        updateBadges(null);
        overlayKey = key;
        return void requestAnimationFrame(frame);
      }
      overlayKey = "";
      pace.wide = true;
      pace.tick(ms);
      showWorld(world.tick(ms * glimpse.rate, Boolean(passage)));
      world.draw(Math.min(ms, 100), clock, canvas.width / canvas.height, isCalm());
      updateBadges(null);
      return void requestAnimationFrame(frame);
    }
    overlayKey = "";
    pace.wide = false;
    pace.tick(ms);
    let state = play.tick(ms * glimpse.rate);
    play.renderer.stage.obeliskClaimed = Boolean(save.secrets[current]);
    document.body.classList.toggle("solving", !won && !passage && !vault && ui.book.hidden && ui.drawer.hidden);
    showState(state);
    if (state[5] === 1 && !state[10] && !won) {
      celebrate(state);
      // Waking a star and saving can make Blood's memory grow, and that breaks every older view of it.
      state = play.readState();
    }
    play.draw(ms, clock, isCalm(), state);
    updateBadges(state);
    requestAnimationFrame(frame);
  }

  Object.assign(glimpse, { blood, game, camera, readState, play, calm: (want) => { forceCalm(want); showSettings(); }, isCalm, story, roman, isVaultUnlocked, readShores: () => play.readShores(), pick: (point) => play.pick(point), world, enter, leave, openMap, turnPage, openVault, vault: () => vault, sightlines, save, links, countDeeds, openEpilogue, closeEpilogue, isMended, finaleSoon: () => Boolean(finaleTimer), outside: () => outside, busy: () => Boolean(passage), atlasMap, launch, sealedCount: () => world.access.sealed, notify, notices: () => ({ visible: !ui.notice.hidden, current: noticeCurrent?.text ?? null, queued: noticeQueue.length }),
    deal: (id) => { if (outside) { deal(id); passage = null; world.camera.dive = null; cross(false); } else deal(id); }, draw: () => play.renderer.draw(camera, clock), size: () => [canvas.width, canvas.height], stage: () => play.renderer.stage,
    /** Deals a room from the bytes of any FOLD file. */
    deck(file) { const ok = play.deal(file); if (ok) show(); return ok; } });
  showSettings();
  showRibbon();
  showMended();
  syncMusic();
  if (save.lore.some((voice) => !save.read.includes(voice)) || sightlines().some(({ i }) => !save.sighted.includes(i))) ui.journal.classList.add("news");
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
