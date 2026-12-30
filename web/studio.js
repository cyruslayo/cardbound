// The Studio: rooms drawn by hand on the very island that they are played on. What a room may be and whether it can be won is for Blood to say; what a stroke
// does to a drawing is in draft.js; how a room is played is in room_play.js. This holds them together.

import { DEEDS, Foley, Meadow, playFolded } from "./audio.js";
import { LEFT_FLAP, canBolt, floorOf, landing, lay, lift, put, reshape, sideOf, spin, thingAt, tint, trimTitle, turnedOver } from "./draft.js";
import { forceCalm, isCalm } from "./feel.js";
import { ALL_LAWS_MASK, BOTTOM_FLAP, LAW_BITS, LAW_LABELS, RIGHT_FLAP, SECRET_EXIT, TOP_FLAP, blank, detectMechanics, fromDrawing, readPack, readRoom, toDrawing, writePack, writeRoom } from "./fold_file.js";
import { Camera } from "./gl_camera.js";
import { FOLDED_MODELS, FoldedRenderer, readFoldedParts } from "./gl_folded.js";
import { loadGlb } from "./gl_gltf.js";
import { apply } from "./gl_math.js";
import { ASKING, CAST, CHOOSE, CYCLE, FOLD, FOLD_B, KEYS, Pace, REFLECT, RESET, RoomPlay, UNDO, WOBBLE, codes, fetchModels, fetchPack, nameLands, wakeBlood } from "./room_play.js";
import { PACKS, roman } from "./packs/manifest.js";
import { FLOORS, LANDS, THINGS } from "./studio_icons.js";

const FIRST_SLOT = 12, EMITTER = 6, WALL = 2, MOST_UNDO = 200;
const $ = (selector) => document.querySelector(selector), canvas = $("#island");
const setText = (element, text) => { if (element.textContent !== text) element.textContent = text; };

// ---- What is kept: the drawing and the constellation, under a key of the Studio's own. The game's progress is only looked at, for its settings. ----

const SAVE_KEY = "folded_studio_v1", GAME_KEY_V2 = "folded_atlas_v2", GAME_KEY = "folded_atlas_v1";
const read = (key) => { try { return JSON.parse(localStorage.getItem(key)) ?? {}; } catch { return {}; } };

/** What Blood finds wrong with a room, by its number, in words. */
const FAULTS = {
  5: "A room is 5 to 16 cells wide and 5 to 12 high.", 6: "The flap can not be wider than half of the room.", 7: "The title is too long, or has a sign in it that can not be kept.",
  10: "There is no Exit yet. Put one down from Terrain.", 11: "The Cartographer is missing. Put her down from Entities.", 14: "Two things share one cell.", 15: "Something stands where it can not stand.",
  16: "Each companion begins once, on the front of the paper.", 17: "There are more than 16 things in the room.", 18: "Something is bolted down on the flap, or under it.",
};
const whatIsWrong = (fault) => FAULTS[fault] ?? "This is not a whole room.";

/** For the checks in a browser. Nothing in the Studio uses it. */
export const glimpse = { rate: 1 };

async function start() {
  const kept = read(SAVE_KEY), gameV2 = read(GAME_KEY_V2), game = gameV2.version === 2 ? gameV2 : read(GAME_KEY), version = new URL(import.meta.url).search;
  const foley = new Foley(playFolded, Meadow), camera = new Camera();
  const soundMode = ["full", "foley", "muted"].includes(game.sound) ? game.sound : (game.muted === true ? "muted" : "full");
  foley.setMode(soundMode);
  const [heart, files, ...packs] = await Promise.all([wakeBlood(), fetchModels(FOLDED_MODELS, loadGlb, version), ...PACKS.map((name) => fetchPack(name, version))]);
  const { blood, give } = heart, parts = readFoldedParts(files), play = new RoomPlay({ ...heart, foley, camera, canvas }), links = codes(heart), pace = new Pace(canvas);
  play.renderer = new FoldedRenderer(canvas, parts);
  const ui = Object.fromEntries([...document.querySelectorAll("[id]")].map((element) => [element.id, element]));
  const toText = (bytes) => btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join("")), toBytes = (text) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));
  const roomFault = (file) => give(file, (at, long) => blood.folded_room_fault(at, long));

  // ---- The drawing ----

  let draft = fresh(), folded = false, tool = { floor: 1 }, land = 0, tab = "terrain", dir = 1;
  /** The drawings before and after this one, as files. */
  let past = [], future = [], dirty = true, marked = false;
  let testing = false, won = false, clock = 0, shown = "";
  /** Optional Repo JSON metadata preserved across edits and exports (epiphany, sanctuary, ablations, star, etc.). */
  let meta = {};
/** Sheet of each registered pack slot, so Studio can show the matching living-diorama backdrop. */
const slotSheet = new Map();
  /** The last verdict, the file that it is about, and the cell that it points at. */
  let verdict = null, wrong = null;
  let shelf = [];
  /** The cell under the mouse or the keys. */
  let cursor = null;

  /** Something to begin with: a small courtyard, and nobody has to start from nothing. */
  function fresh() {
    const room = blank(9, 7, "Untitled");
    for (let row = 1; row < 6; row++) for (let col = 1; col < 8; col++) lay(room, { col, row, back: false }, col === 7 && row === 1 ? 4 : 1, 0);
    put(room, { col: 1, row: 5, back: false }, { kind: 0 }, 0);
    return room;
  }

  const spotOf = ({ col, row }) => { const back = sideOf(draft, col, folded); return back === null ? null : { col, row, back }; };

  /** Does something to the drawing, and remembers how it was. A stroke of many cells is one step back. */
  let stroke = null;
  function change(work) {
    const before = stroke ?? writeRoom(draft);
    work();
    if (!stroke) settle(before);
    dirty = true;
  }
  function settle(before) {
    const now = writeRoom(draft);
    if (now.length === before.length && now.every((byte, i) => byte === before[i])) return;
    past.push(before);
    if (past.length > MOST_UNDO) past.shift();
    future = [];
    after(now);
  }
  function after(now = writeRoom(draft)) {
    if (!draft.foldMode) folded = false;
    dirty = true;
    wrong = null;
    if (verdict && toText(now) !== verdict.of) { verdict = null; showVerdict("", "Changed since it was verified"); }
    else if (!verdict) showVerdict("", "Not verified yet");
    ui.sharing.hidden = true;
    save();
    showDesk();
  }
  function goTo(from, to) {
    if (!from.length || testing) return;
    to.push(writeRoom(draft));
    draft = readRoom(from.pop());
    after();
  }
  const undo = () => goTo(past, future), redo = () => goTo(future, past);

  /** Lets another room take the place of the drawing, which can still be gone back to. */
  function replace(file, nextMeta = {}) {
    const before = writeRoom(draft);
    draft = readRoom(file);
    meta = nextMeta;
    folded = false;
    cursor = verdict = null;
    ui["ablation-results"].replaceChildren();
    settle(before);
    // Even if it is the very same room, what is shown of it may not be.
    after();
    camera.look(camera.overhead);
  }

  let saving = 0;
  function save() {
    clearTimeout(saving);
    saving = setTimeout(stash, 250);
  }
  function stash() {
    clearTimeout(saving);
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ draft: toText(writeRoom(draft)), shelf: shelf.length ? toText(writePack("Constellation", shelf.map((file, i) => ({ slot: FIRST_SLOT + i, file })))) : "", crisp: pace.crisp }));
    } catch (error) {
      console.warn("The drawing could not be kept:", error);
    }
  }
  addEventListener("pagehide", stash);

  // ---- The palette ----

  const pressed = (button, is) => button.setAttribute("aria-pressed", is);
  const tools = [];
  function addTool(box, own, name, picture, choose) {
    const button = document.createElement("button");
    button.type = "button";
    button.innerHTML = picture;
    button.append(Object.assign(document.createElement("span"), { textContent: name }));
    button.addEventListener("click", () => { choose(); showDesk(); });
    box.append(button);
    tools.push({ button, is: own });
  }
  for (const [floor, name, picture] of FLOORS) addTool(ui.floors, () => tool.floor === floor, name, picture, () => { tool = { floor }; });
  for (const [thing, name, picture] of THINGS) addTool(ui.kinds, () => (thing ? tool.thing?.kind === thing.kind && tool.thing.colour === thing.colour : tool.lift === true), name, picture, () => { tool = thing ? { thing } : { lift: true }; });
  LANDS.forEach((name, own) => {
    addTool(ui.biomes, () => land === own, name, "<i></i>", () => { land = own; tool = { land: own }; });
    ui.biomes.lastElementChild.dataset.land = own;
  });
  const tabs = ["terrain", "lands", "things", "room"];
  function openTab(name) {
    tab = name;
    for (const one of tabs) {
      ui[one].hidden = one !== name;
      ui[`tab-${one}`].setAttribute("aria-selected", one === name);
      ui[`tab-${one}`].tabIndex = one === name ? 0 : -1;
    }
    ui.panels.scrollTop = 0;
    // The brush follows the palette that is open.
    if (name === "lands" && tool.land === undefined) tool = { land };
    if (name === "terrain" && tool.floor === undefined) tool = { floor: 1 };
    if (name === "things" && !tool.thing && !tool.lift) tool = { thing: { kind: 3 } };
    showDesk();
  }
  tabs.forEach((name, i) => {
    ui[`tab-${name}`].addEventListener("click", () => openTab(name));
    ui[`tab-${name}`].addEventListener("keydown", (event) => {
      const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key], to = event.key === "Home" ? 0 : event.key === "End" ? 3 : by ? (i + by + 4) % 4 : -1;
      if (to < 0) return;
      event.preventDefault();
      event.stopPropagation();
      openTab(tabs[to]);
      ui[`tab-${tabs[to]}`].focus();
    });
  });

  /** Everything round the drawing that follows from it. */
  function showDesk() {
    for (const { button, is } of tools) pressed(button, is());
    setText(ui.ground, `New ground is ${LANDS[land]}. Choose another land under Biomes.`);
    if (document.activeElement !== ui.title) ui.title.value = draft.title;
    if (ui.epiphany && document.activeElement !== ui.epiphany) ui.epiphany.value = meta.epiphany ?? "";
    for (const name of ["width", "height", "flap"]) { ui[name].value = draft[name] || 1; setText(ui[name].nextElementSibling, String(draft[name])); }
    ui.flap.max = Math.floor(draft.width / 2);
    for (const button of ui.folds.children) pressed(button, Number(button.dataset.fold) === draft.foldMode);
    ui.flapping.hidden = ui.flip.hidden = !draft.foldMode;
    pressed(ui.front, !folded);
    pressed(ui.back, folded);
    pressed(ui.flip, folded);
    ui.undo.disabled = !past.length;
    ui.redo.disabled = !future.length;
    ui["export-pack"].disabled = !shelf.length;
    const lands = [...new Set([...draft.floors.map((floor, i) => (floor ? draft.biomes[i] : -1)), ...draft.backFloors.map((floor, i) => (floor ? draft.backBiomes[i] : -1))])].filter((own) => own >= 0).sort();
    setText(ui.name, draft.title || "Untitled");
    if (!testing) setText(ui.facts, `${lands.length ? nameLands(lands) : "Nothing yet"} · ${draft.width}×${draft.height}`);
    marked = false;
  }

  ui.title.addEventListener("input", () => change(() => { draft.title = trimTitle(ui.title.value); }));
  ui.title.addEventListener("change", () => { ui.title.value = draft.title; });
  ui.epiphany.addEventListener("input", () => { meta.epiphany = ui.epiphany.value.trim(); });
  for (const name of ["width", "height", "flap"]) ui[name].addEventListener("input", () => {
    // One pull of the slider is one step back, whatever it went through.
    if (!stroke) { stroke = writeRoom(draft); ui[name].addEventListener("change", endStroke, { once: true }); }
    change(() => { draft = reshape(readRoom(stroke), { [name]: Number(ui[name].value) }); });
    showDesk();
  });
  function endStroke() {
    if (!stroke) return;
    const before = stroke;
    stroke = null;
    settle(before);
  }
  for (const button of ui.folds.children) button.addEventListener("click", () => change(() => { draft = reshape(draft, { foldMode: Number(button.dataset.fold), flap: draft.flap || Math.min(2, Math.floor(draft.width / 2)) }); }));
  const turnOver = (back) => { if (!draft.foldMode || testing) return; folded = back; dirty = true; showDesk(); };
  ui.front.addEventListener("click", () => turnOver(false));
  ui.back.addEventListener("click", () => turnOver(true));
  ui.flip.addEventListener("click", () => turnOver(!folded));
  ui.undo.addEventListener("click", undo);
  ui.redo.addEventListener("click", redo);
  ui.fresh.addEventListener("click", () => { replace(writeRoom(fresh())); notify("A new room. Undo brings the last one back."); });

  // ---- Rooms to begin from ----

  const rooms = Array.from({ length: blood.folded_atlas_count() }, (_, id) => id), waves = packs.filter((pack) => pack && give(pack, (at, long) => blood.folded_register_pack(play.game, at, long))).map(readPack);
  for (const wave of waves) for (const star of wave.stars ?? []) slotSheet.set(star.slot, star.sheet ?? 0);
  for (const [name, list] of [["The Folded Atlas", rooms], ...waves.map((wave) => [wave.title, wave.rooms.map(({ slot }) => slot)])]) {
    const group = Object.assign(document.createElement("optgroup"), { label: name });
    for (const id of list) group.append(Object.assign(document.createElement("option"), { value: id, textContent: `${roman(id + 1)} · ${readRoom(play.file(id)).title}` }));
    ui.remixes.append(group);
  }
  ui.remixes.addEventListener("change", () => {
    const slot = Number(ui.remixes.value), file = ui.remixes.value === "" ? null : play.file(slot);
    ui.remixes.value = "";
    if (file) replace(file, { slot });
  });

  // ---- Drawing on the island ----

  /** Draws in a cell with the tool in hand. `begun` is false while a stroke goes on: things are put down one at a time. */
  function draw(cell, begun = true) {
    const spot = spotOf(cell);
    if (!spot) { if (begun) notify("The flap has been turned over from there. Draw on its front to change that side."); return; }
    change(() => {
      if (tool.floor !== undefined) lay(draft, spot, tool.floor, land);
      else if (tool.land !== undefined) tint(draft, spot, tool.land);
      else if (tool.lift) lift(draft, spot);
      else if (begun) {
        const { kind } = tool.thing, there = draft.things[thingAt(draft, spot.col, spot.row, spot.back)];
        const why = put(draft, spot, { ...tool.thing, dir, fixed: ui.bolt.checked }, land);
        if (why) notify(why, true);
        else if (kind === EMITTER) dir = draft.things[thingAt(draft, spot.col, spot.row, spot.back)].dir;
        if (!why && ui.bolt.checked && kind > 2 && !there && !canBolt(draft, spot)) notify("Nothing can be bolted down on a flap or under one, so this is loose.");
      }
    });
  }
  /** Takes away whoever stands in a cell, or else the ground. */
  function erase(cell) {
    const spot = spotOf(cell);
    if (spot) change(() => { if (!lift(draft, spot)) lay(draft, spot, 0, land); });
  }

  /** The living-diorama context for a chosen remix slot; omitted (safe defaults) for a fresh drawing. */
  const remixEnv = () => (meta.slot !== undefined ? { sheet: slotSheet.get(meta.slot) ?? 0, roomSlot: meta.slot } : null);

  /** Shows the drawing again after something was changed in it. */
  function redraw() {
    dirty = false;
    const file = writeRoom(folded ? turnedOver(draft) : draft);
    // Nothing that can be drawn is ever refused. If it were, the last picture would stay, and the referee would say why.
    if (!play.sketch(file, folded)) return;
    play.show(true, remixEnv());
    // A drawing is always looked at straight on, whatever stands in it.
    camera.home = 0;
    marked = false;
  }

  // ---- Lines over the picture: empty cells, the edge of the flap, the cursor, and whatever is wrong ----

  const outline = (col, row, high, inset = 0.02) => {
    const [x, z] = [col - (draft.width - 1) / 2, row - (draft.height - 1) / 2], far = 0.5 - inset;
    return `M${[[-far, -far], [far, -far], [far, far], [-far, far]].map(([a, b]) => point(x + a, high, z + b)).join("L")}Z`;
  };
  const point = (x, y, z) => { const [sx, sy] = apply(camera.view, [x, y, z]); return `${((sx + 1) / 2 * canvas.clientWidth).toFixed(1)} ${((1 - sy) / 2 * canvas.clientHeight).toFixed(1)}`; };
  const highOf = ({ col, row }) => { const back = sideOf(draft, col, folded), floor = back === null ? 0 : floorOf(draft, col, row, back); return (back ? 0.06 : 0) + (floor === WALL ? 0.62 : 0.01); };
  function mark() {
    marked = true;
    let empty = "";
    if (!testing) for (let row = 0; row < draft.height; row++) for (let col = 0; col < draft.width; col++) { const back = sideOf(draft, col, folded); if (back !== null && floorOf(draft, col, row, back) === 0) empty += outline(col, row, 0, 0.05); }
    ui.empty.setAttribute("d", empty);
    let edge = "", edgeB = "";
    const drawEdge = (mode, size) => {
      if (mode === TOP_FLAP || mode === BOTTOM_FLAP) {
        const hinge = (mode === TOP_FLAP ? size : draft.height - size) - draft.height / 2, half = draft.width / 2 + 0.15;
        return `M${point(-half, 0.08, hinge)}L${point(half, 0.08, hinge)}`;
      }
      const hinge = (mode === LEFT_FLAP ? size : draft.width - size) - draft.width / 2, half = draft.height / 2 + 0.15;
      return `M${point(hinge, 0.08, -half)}L${point(hinge, 0.08, half)}`;
    };
    if (!testing && draft.foldMode) {
      edge = drawEdge(draft.foldMode, draft.flap);
      if (folded && (draft.foldMode === LEFT_FLAP || draft.foldMode === RIGHT_FLAP)) {
        const from = landing(draft) - draft.width / 2, far = draft.foldMode === LEFT_FLAP ? from + draft.flap : from, half = draft.height / 2 + 0.15;
        edge += `M${point(far, 0.08, -half)}L${point(far, 0.08, half)}`;
      }
    }
    if (!testing && draft.foldBMode) edgeB = drawEdge(draft.foldBMode, draft.foldBFlap);
    ui["flap-edge"].setAttribute("d", edge);
    if (ui["flap-edge-b"]) ui["flap-edge-b"].setAttribute("d", edgeB);
    ui.wrong.setAttribute("d", wrong && !testing ? outline(wrong.col, wrong.row, highOf(wrong)) : "");
    ui.cursor.setAttribute("d", cursor && !testing ? outline(cursor.col, cursor.row, highOf(cursor)) : "");
    ui.cursor.classList.toggle("shut", Boolean(cursor && !spotOf(cursor)));
  }
  function pointAt(cell) {
    if (cell?.col === cursor?.col && cell?.row === cursor?.row) return;
    cursor = cell;
    marked = false;
  }

  // ---- What Blood says ----

  function showVerdict(look, text) {
    ui.verdict.className = look;
    setText(ui.verdict, text);
  }
  let referee = null, asked = 0;
  const waiting = new Map();
  /** Asks the referee, off to one side. If there can be no worker, it is asked right here. */
  function ensureWorker() {
    if (referee === null) {
      try {
        referee = new Worker(new URL(`./referee.js${version}`, import.meta.url));
        referee.onmessage = ({ data }) => { if (data.progress) return void waiting.get(data.id)?.progress?.(data.progress); if (data.more) return void waiting.get(data.id)?.more?.(data); waiting.get(data.id)?.answer(data); waiting.delete(data.id); };
        referee.onerror = (event) => { event.preventDefault(); referee = false; for (const { answer } of waiting.values()) answer({ error: "gone" }); waiting.clear(); };
      } catch { referee = false; }
    }
    return Boolean(referee);
  }
  function judge(file, more) {
    const here = () => {
      const out = heart.alloc(32);
      give(file, (at, long) => blood.folded_referee_verify(at, long, out, 8));
      const numbers = [...new Uint32Array(blood.memory.buffer, out, 8)];
      blood.blood_free(out, 32);
      return numbers;
    };
    if (!ensureWorker()) return Promise.resolve({ verdict: here(), ms: 0 });
    return new Promise((answer) => { const id = ++asked; waiting.set(id, { answer, more }); referee.postMessage({ id, file }); }).then((data) => (data.verdict ? data : { verdict: here(), ms: 0 }));
  }
  function judgeAblations(file, checks, onProgress) {
    const here = () => checks.map((c) => {
      const out = heart.alloc(32);
      const runMask = (mask) => {
        give(file, (at, long) => blood.folded_referee_verify_laws(at, long, 200000, mask >>> 0, out, 8));
        return [...new Uint32Array(blood.memory.buffer, out, 8)];
      };
      let res;
      if (c.masks) {
        const [ab, ba] = c.masks.map(runMask);
        const status = ab[0] === 1 || ba[0] === 1 ? 1 : (ab[0] === 3 || ba[0] === 3 ? 3 : 2);
        res = { key: c.key, label: c.label, status, par: Math.max(ab[2], ba[2]), states: Math.max(ab[3], ba[3]) };
      } else {
        const [status, , par, states] = runMask(c.mask);
        res = { key: c.key, label: c.label, status, par, states };
      }
      blood.blood_free(out, 32);
      onProgress?.({ result: res });
      return res;
    });
    if (!ensureWorker()) return Promise.resolve({ results: here(), ms: 0 });
    return new Promise((answer) => { const id = ++asked; waiting.set(id, { answer, progress: onProgress }); referee.postMessage({ id, file, mode: "ablations", checks }); }).then((data) => (data.results ? data : { results: here(), ms: 0 }));
  }
  function renderAblationItem({ label, status, par }) {
    const li = document.createElement("li");
    const name = Object.assign(document.createElement("b"), { textContent: label });
    const badge = document.createElement("span");
    if (status === 1) {
      li.className = "req";
      badge.textContent = `REQUIRED (Unsolvable without ${label})`;
    } else if (status === 2) {
      li.className = "opt";
      badge.textContent = `OPTIONAL (Still Par ${par})`;
    } else {
      li.className = "cap";
      badge.textContent = "CAP REACHED";
    }
    li.append(name, badge);
    return li;
  }
  async function checkAblations() {
    const file = whole();
    if (!file) return;
    const keys = detectMechanics(draft);
    if (!keys.length) {
      ui["ablation-results"].replaceChildren(Object.assign(document.createElement("li"), { textContent: "No ablatable mechanics detected in this draft." }));
      return;
    }
    const checks = keys.map((key) => (
      key === "fold_order"
        ? { key, label: LAW_LABELS[key] ?? key, masks: [(ALL_LAWS_MASK ^ LAW_BITS.forbid_ab) >>> 0, (ALL_LAWS_MASK ^ LAW_BITS.forbid_ba) >>> 0] }
        : { key, label: LAW_LABELS[key] ?? key, mask: (ALL_LAWS_MASK ^ LAW_BITS[key]) >>> 0 }
    ));
    ui["check-ablations"].disabled = true;
    setText(ui["check-ablations"], "Checking…");
    const streamed = [];
    ui["ablation-results"].replaceChildren(Object.assign(document.createElement("li"), { textContent: `Running 0/${checks.length} ablation proofs in background…` }));
    try {
      const { results } = await judgeAblations(file, checks, ({ result }) => {
        streamed.push(result);
        const statusLi = Object.assign(document.createElement("li"), { textContent: `Running ${streamed.length}/${checks.length} ablation proofs in background…` });
        ui["ablation-results"].replaceChildren(...streamed.map(renderAblationItem), ...(streamed.length < checks.length ? [statusLi] : []));
      });
      const required = results.filter((r) => r.status === 1).map((r) => r.key);
      ui["ablation-results"].replaceChildren(...results.map(renderAblationItem));
      meta.ablations = required;
      showVerdict(required.length ? "good" : "fair", `Ablations: ${required.length}/${results.length} required`);
    } finally {
      ui["check-ablations"].disabled = false;
      setText(ui["check-ablations"], "Check Ablations");
    }
  }
  ui["check-ablations"].addEventListener("click", checkAblations);
  // It is woken early, so that the first answer comes as fast as the rest.
  setTimeout(() => judge(play.file(0)), 600);
  const many = (n) => n.toLocaleString("en-US"), some = (n, one) => `${many(n)} ${one}${n === 1 ? "" : "s"}`;
  const drawnObelisk = () => draft.floors.includes(SECRET_EXIT) || draft.backFloors.includes(SECRET_EXIT);
  async function verify() {
    const file = writeRoom(draft), of = toText(file), mine = asked + 1;
    showVerdict("busy", "Blood is looking at every way through…");
    const { verdict: [status, fault, par, states, dead, restless, cell, secret], ms } = await judge(file, () => { if (asked === mine && toText(writeRoom(draft)) === of) showVerdict("busy", "More than 24,000 states. Blood is still looking…"); });
    // It may have been drawn on meanwhile.
    if (toText(writeRoom(draft)) !== of) return;
    verdict = { of, status, par, secret, states, dead, ms };
    wrong = status === 0 && cell < 255 ? { col: cell % 16, row: cell >> 4 } : null;
    marked = false;
    // What Blood found out about the Obelisk, if one was drawn.
    const stone = !drawnObelisk() ? "" : secret ? ` · Secret Par ${secret}` : " · The Obelisk can not be reached";
    if (status === 0) showVerdict("poor", `${whatIsWrong(fault)}${wrong ? ` Look at column ${wrong.col + 1}, row ${wrong.row + 1}.` : ""}`);
    else if (status === 1) showVerdict("poor", `The Exit can not be reached. Blood tried all ${some(states, "state")}.`);
    else if (status === 3) showVerdict("fair", par ? `Solvable · Par ${par}${secret ? stone : ""} · Too large to look for dead ends past ${many(states)} states` : `No way out among the first ${many(states)} states. A smaller room can be settled.`);
    else if (restless) showVerdict("fair", `Solvable · Par ${par}${stone} · Some light or water never comes to rest`);
    else if (dead) showVerdict("fair", `Solvable · Par ${par}${stone} · ${some(dead, "Dead End")}`);
    else if (stone && !secret) showVerdict("fair", `Solvable · Par ${par}${stone}`);
    else showVerdict("good", `Verified · Par ${par}${stone} · 0 Dead Ends · ${some(states, "State")}`);
  }
  ui.verify.addEventListener("click", verify);

  /** The drawing as a file that can be played. Says what is missing, and returns null, if it is not one yet. */
  function whole() {
    const file = writeRoom(draft), fault = roomFault(file);
    if (!fault) return file;
    const cell = fault >> 8;
    wrong = cell < 255 ? { col: cell % 16, row: cell >> 4 } : null;
    marked = false;
    showVerdict("poor", whatIsWrong(fault & 255));
    return null;
  }

  // ---- Playing it ----

  let foldCueTimer = 0;
  function clearFoldCue() { clearTimeout(foldCueTimer); foldCueTimer = 0; if (ui.hint) ui.hint.hidden = true; }
  function showFoldCue(text) {
    if (!ui.hint) return;
    clearTimeout(foldCueTimer);
    setText(ui.hint, text);
    ui.hint.hidden = false;
    foldCueTimer = setTimeout(() => { if (testing && ui.hint.textContent === text) ui.hint.hidden = true; }, 2200);
  }
  play.onBlockedFold = (reason) => { if (testing && reason) showFoldCue(reason); };
  play.onTurn = ({ events }) => { if (events & DEEDS.FOLD) clearFoldCue(); };

  function playtest() {
    const file = whole();
    if (!file || !play.deal(file)) return;
    testing = true;
    won = false;
    shown = "";
    cursor = wrong = null;
    clearFoldCue();
    ui.sharing.hidden = ui.notice.hidden = true;
    document.body.classList.add("playing");
    ui.verdict.hidden = ui.making.hidden = ui.visuals.hidden = ui.flip.hidden = true;
    ui.playing.hidden = false;
    play.show(false, remixEnv());
    const state = play.readState(), here = CAST.map((_, who) => state[16 + who * 6] === 1);
    [...ui.cast.children].forEach((button, who) => { button.hidden = !here[who]; });
    ui.cast.hidden = here.filter(Boolean).length < 2;
    ui["play-fold"].hidden = !draft.foldMode;
    ui["play-fold"].classList.toggle("dual", Boolean(draft.foldBMode));
    ui["play-fold-b"].hidden = !draft.foldBMode;
    marked = false;
    canvas.focus({ preventScroll: true });
  }
  /** Back to the drawing, which has not changed in the least. */
  function stop() {
    if (!testing) return;
    testing = false;
    foley.setDeep(false);
    clearFoldCue();
    document.body.classList.remove("playing");
    ui.verdict.hidden = ui.making.hidden = ui.visuals.hidden = false;
    ui.playing.hidden = ui.cast.hidden = ui.won.hidden = true;
    redraw();
    camera.look(camera.overhead);
    showDesk();
    canvas.focus({ preventScroll: true });
  }
  CAST.forEach(({ name, ring }, who) => {
    const button = Object.assign(document.createElement("button"), { type: "button", title: `${who + 1}, or Tab` });
    button.style.setProperty("--ring", ring);
    button.append(document.createElement("i"), name.split(" ").at(-1));
    button.setAttribute("aria-label", name);
    button.addEventListener("click", () => play.send(CHOOSE + who));
    ui.cast.append(button);
  });
  ui.playtest.addEventListener("click", playtest);
  ui.stop.addEventListener("click", stop);
  ui.done.addEventListener("click", stop);
  for (const [id, action] of [["play-undo", UNDO], ["play-reset", RESET], ["again", RESET], ["play-fold", FOLD], ["play-fold-b", FOLD_B], ["play-reflect", REFLECT]]) ui[id].addEventListener("click", (event) => { play.send(action); if (event.detail > 0 || id === "again") canvas.focus({ preventScroll: true }); });

  function showPlay(state) {
    const asking = play.readShores()[6], par = verdict?.par;
    if (state[5] || asking || !state[10]) ui["play-reflect"].hidden = !asking || state[5] === 1;
    if (asking) setText(ui["play-reflect"], ASKING[asking]);
    const key = [state[1], state[2], state[3], state[4], state[5]].join();
    if (key !== shown) {
      shown = key;
      setText(ui.facts, `Playtest · Moves: ${state[3]}${par ? ` · Par ${par}` : ""}${verdict?.secret ? ` · Secret Par ${verdict.secret}` : ""}`);
      ui["play-undo"].disabled = state[4] !== 1;
      const fs = state[1] | 0, hasB = Boolean(draft.foldBMode);
      const aFolded = fs === 1 || fs === 3 || fs === 4, bFolded = fs === 2 || fs === 3 || fs === 4;
      setText(ui["play-fold"], hasB ? (aFolded ? "Unfold A" : "Fold A") : (aFolded ? "Unfold" : "Fold"));
      setText(ui["play-fold-b"], bFolded ? "Unfold B" : "Fold B");
      [...ui.cast.children].forEach((button, who) => pressed(button, who === state[2]));
      if (state[5] !== 1) { won = false; ui.won.hidden = true; }
    }
    if (state[5] !== 1 || state[10] || won) return;
    won = true;
    const mastered = play.crown(par ?? 0);
    ui.won.classList.toggle("par", mastered);
    ui.par.hidden = !mastered;
    const secret = play.winKind === 2, best = secret ? verdict?.secret : par;
    ui.won.classList.toggle("secret", secret);
    setText(ui["won-title"], secret ? "The Obelisk is claimed" : "The way is open");
    setText(ui.tally, `${some(state[3], "move")}${best ? (state[3] === best ? ", which is par" : `, and par is ${best}`) : ""}`);
    ui.won.hidden = false;
    ui.done.focus({ preventScroll: true });
  }

  // ---- Links and files ----

  function notify(text, bad = false) {
    setText(ui.news, text);
    ui.notice.classList.toggle("bad", bad);
    ui.notice.hidden = false;
    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => { ui.notice.hidden = true; }, 7000);
  }
  ui.dismiss.addEventListener("click", () => { ui.notice.hidden = true; });
  ui.share.addEventListener("click", async () => {
    const file = whole();
    if (!file) return;
    const link = new URL(`./#room=${links.write(file)}`, location.href).href;
    ui.link.value = ui["open-link"].href = link;
    let copied = true;
    try { await navigator.clipboard.writeText(link); } catch { copied = false; }
    setText(ui["sharing-title"], copied ? "Link copied" : "Copy this link");
    setText(ui["sharing-note"], `The whole room is in it: ${file.length} bytes, and nothing is sent anywhere.`);
    ui.sharing.hidden = false;
    ui.notice.hidden = true;
    if (copied) ui["shared-done"].focus({ preventScroll: true }); else { ui.link.focus({ preventScroll: true }); ui.link.select(); }
  });
  ui["shared-done"].addEventListener("click", () => { ui.sharing.hidden = true; canvas.focus({ preventScroll: true }); });
  ui.link.addEventListener("focus", () => ui.link.select());

  function download(bytes, name) {
    const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" })), download: name });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  }
  const fileName = (title) => title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "room";
  ui["export-room"].addEventListener("click", () => { const file = whole(); if (file) download(file, `${fileName(draft.title)}.fold`); });
  const exportRepoJson = () => toDrawing(draft, meta);
  const importRepoJson = (source) => {
    const obj = typeof source === "string" ? JSON.parse(source) : source;
    const nextDraft = fromDrawing(obj);
    const file = writeRoom(nextDraft);
    const fault = roomFault(file);
    if (fault) return false;
    const nextMeta = {
      ...(obj.numeral ? { numeral: obj.numeral } : {}),
      ...(obj.slot !== undefined ? { slot: obj.slot } : {}),
      ...(obj.sanctuary ? { sanctuary: obj.sanctuary } : {}),
      ...(obj.epiphany ? { epiphany: obj.epiphany } : {}),
      ...(obj.idea ? { idea: obj.idea } : {}),
      ...(Array.isArray(obj.ablations) ? { ablations: [...obj.ablations] } : {}),
      ...(obj.star ? { star: obj.star } : {}),
      ...(obj.allowed_dead_ends ? { allowed_dead_ends: obj.allowed_dead_ends, dead_end_note: obj.dead_end_note } : {}),
    };
    replace(file, nextMeta);
    notify(`Imported Repo JSON “${nextDraft.title || "Untitled"}”.`);
    return true;
  };
  ui["export-json"].addEventListener("click", () => {
    if (!whole()) return;
    const json = JSON.stringify(exportRepoJson(), null, 2) + "\n";
    download(new TextEncoder().encode(json), `${fileName(draft.title)}.json`);
  });
  ui["import-json"].addEventListener("click", () => ui.files.click());
  const packed = () => writePack("Constellation", shelf.map((file, i) => ({ slot: FIRST_SLOT + i, file })));
  ui["export-pack"].addEventListener("click", () => download(packed(), "constellation.foldpack"));
  const same = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i]);
  function gather(list) {
    const news = list.filter((file) => !shelf.some((own) => same(own, file)));
    shelf.push(...news);
    save();
    showShelf();
    return news.length;
  }
  ui.gather.addEventListener("click", () => { const file = whole(); if (file) notify(gather([file]) ? `“${draft.title || "Untitled"}” has joined the constellation.` : "That very room is in the constellation already."); });
  function showShelf() {
    ui["shelf-hint"].hidden = shelf.length > 0;
    ui.shelf.replaceChildren(...shelf.map((file, i) => {
      const { title } = readRoom(file), line = document.createElement("li"), open = Object.assign(document.createElement("button"), { type: "button", textContent: `${i + 1}. ${title || "Untitled"}` }), away = Object.assign(document.createElement("button"), { type: "button", textContent: "×" });
      open.addEventListener("click", () => replace(file));
      away.setAttribute("aria-label", `Take ${title || "Untitled"} out`);
      away.addEventListener("click", () => { shelf.splice(i, 1); save(); showShelf(); });
      line.append(open, away);
      return line;
    }));
    showDesk();
  }
  /** Takes in the bytes of a room or a pack. Returns whether Blood found them good. */
  function bringIn(bytes) {
    if (!roomFault(bytes)) { replace(bytes); notify(`“${readRoom(bytes).title || "Untitled"}” is on the table. Undo brings the last one back.`); return true; }
    if (give(bytes, (at, long) => blood.folded_pack_fault(at, long))) return false;
    const { title, rooms: list } = readPack(bytes);
    gather(list.map(({ file }) => file));
    notify(`${some(list.length, "room")} from “${title || "a constellation"}” ${list.length === 1 ? "is" : "are"} on the shelf under Room.`);
    return true;
  }
  ui.import.addEventListener("click", () => ui.files.click());
  ui.files.addEventListener("change", async () => {
    let bad = 0;
    for (const file of ui.files.files) {
      if (file.name.toLowerCase().endsWith(".json")) {
        try { if (!importRepoJson(await file.text())) bad++; } catch { bad++; }
      } else if (!bringIn(new Uint8Array(await file.arrayBuffer()))) bad++;
    }
    ui.files.value = "";
    if (bad) notify("That file is not a whole room, constellation, or Repo JSON. Nothing was changed.", true);
  });

  // ---- Settings ----

  function showSettings() {
    setText(ui.quality, pace.crisp ? "Crisp" : "High");
    ui.visuals.setAttribute("aria-label", `Visuals: ${pace.crisp ? "Crisp" : "High"}`);
    play.renderer.crisp = pace.crisp;
  }
  ui.visuals.addEventListener("click", () => { pace.crisp = !pace.crisp; pace.fresh(); showSettings(); save(); });
  function look(overhead) {
    camera.look(overhead);
    pressed(ui.view, overhead);
    setText(ui.view.querySelector("span"), overhead ? "Diorama" : "Overhead");
    ui.view.setAttribute("aria-label", overhead ? "Diorama" : "Overhead");
  }
  ui.view.addEventListener("click", () => look(!camera.overhead));

  // ---- Keys, fingers and the mouse ----

  addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase(), field = event.target instanceof Element && event.target.closest("input:not([type=range], [type=checkbox]), select"), on = event.target instanceof Element && event.target.closest("button, a, input, select");
    if (key === "escape") {
      if (!ui.sharing.hidden) ui.sharing.hidden = true;
      else if (testing) stop();
      else ui.notice.hidden = true;
      return;
    }
    if (field) return;
    if ((event.ctrlKey || event.metaKey) && !testing && (key === "z" || key === "y")) { event.preventDefault(); if (key === "y" || event.shiftKey) redo(); else undo(); return; }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (key === "v") { if (!event.repeat) look(!camera.overhead); return; }
    if ((key === " " || key === "enter" || key.startsWith("arrow")) && on) return;
    if (testing) {
      if (key === "tab" && (event.shiftKey || on)) return;
      const action = KEYS[key];
      if (!action || (action === CYCLE && ui.cast.hidden)) return;
      event.preventDefault();
      play.press(action, event.repeat);
      return;
    }
    const step = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] }[key];
    if (step) {
      event.preventDefault();
      pointAt(cursor ? { col: Math.min(Math.max(cursor.col + step[0], 0), draft.width - 1), row: Math.min(Math.max(cursor.row + step[1], 0), draft.height - 1) } : { col: draft.width >> 1, row: draft.height >> 1 });
    } else if (key === "f") turnOver(!folded);
    else if (cursor && (key === "enter" || key === " ")) { event.preventDefault(); draw(cursor); }
    else if (cursor && (key === "delete" || key === "backspace")) { event.preventDefault(); erase(cursor); }
    else if (cursor && key === "r") { const spot = spotOf(cursor); if (spot) change(() => { if (spin(draft, spot)) dir = draft.things[thingAt(draft, spot.col, spot.row, spot.back)].dir; }); }
  });

  addEventListener("keyup", (event) => { const action = KEYS[event.key.toLowerCase()]; if (action) play.release(action); });
  addEventListener("blur", () => play.release());

  const at = (event) => { const box = canvas.getBoundingClientRect(); return [event.clientX - box.left, event.clientY - box.top]; };
  const cellUnder = (place) => { const { col, row, inside } = play.cellAt(place); return inside ? { col, row } : null; };
  const fingers = new Map();
  let spread = 0, moved = false, last = null;
  /** Every cell between two, so that a quick stroke leaves no gaps. */
  function between(a, b) {
    const long = Math.max(Math.abs(b.col - a.col), Math.abs(b.row - a.row));
    return Array.from({ length: long }, (_, i) => ({ col: Math.round(a.col + (b.col - a.col) * (i + 1) / long), row: Math.round(a.row + (b.row - a.row) * (i + 1) / long) }));
  }
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  canvas.addEventListener("pointerdown", (event) => {
    canvas.setPointerCapture(event.pointerId);
    canvas.focus({ preventScroll: true });
    if (!fingers.size) { moved = false; last = null; }
    fingers.set(event.pointerId, { from: at(event), last: at(event), button: event.button });
    spread = 0;
    if (testing) { if (fingers.size > 1) moved = true; return; }
    if (fingers.size > 1) {
      // A second finger means looking, and not drawing.
      if (stroke) { draft = readRoom(stroke); stroke = null; dirty = true; }
      moved = true;
      return;
    }
    if (event.button !== 0) return;
    const cell = cellUnder(at(event));
    if (!cell) { moved = true; return; }
    stroke = writeRoom(draft);
    pointAt(cell);
    last = cell;
    draw(cell);
  });
  canvas.addEventListener("pointermove", (event) => {
    const finger = fingers.get(event.pointerId), here = at(event);
    if (!finger) {
      if (event.pointerType !== "mouse") return;
      if (testing) play.renderer.stage.hover = play.pick(here).cell; else pointAt(cellUnder(here));
      return;
    }
    if (Math.hypot(here[0] - finger.from[0], here[1] - finger.from[1]) > WOBBLE) moved = true;
    if (stroke && fingers.size === 1) {
      const cell = cellUnder(here);
      if (cell && last && (cell.col !== last.col || cell.row !== last.row)) { for (const one of between(last, cell)) draw(one, false); last = cell; pointAt(cell); }
    } else if (moved && fingers.size === 1) camera.drag((finger.last[0] - here[0]) * 0.005, (here[1] - finger.last[1]) * 0.005);
    if (moved && !stroke && !camera.overhead && ui.view.getAttribute("aria-pressed") === "true") { pressed(ui.view, false); setText(ui.view.querySelector("span"), "Overhead"); }
    finger.last = here;
    if (fingers.size === 2) {
      const [a, b] = [...fingers.values()].map((one) => one.last), wide = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (spread) camera.pinch(wide / spread);
      spread = wide;
    }
  });
  function lifted(event) {
    const finger = fingers.get(event.pointerId);
    fingers.delete(event.pointerId);
    spread = 0;
    if (!finger) return;
    if (stroke) return endStroke();
    if (moved || event.type === "pointercancel") return;
    if (testing) { if (finger.button === 0) play.tap(at(event)); return; }
    const cell = cellUnder(at(event));
    if (cell && finger.button === 2) erase(cell);
  }
  canvas.addEventListener("pointerup", lifted);
  canvas.addEventListener("pointercancel", lifted);
  canvas.addEventListener("pointerleave", () => { play.renderer.stage.hover = null; if (!fingers.size) pointAt(null); });
  canvas.addEventListener("wheel", (event) => { event.preventDefault(); camera.pinch(Math.exp(-event.deltaY * 0.001)); }, { passive: false });

  let lost = false;
  canvas.addEventListener("webglcontextlost", (event) => { event.preventDefault(); lost = true; });
  canvas.addEventListener("webglcontextrestored", () => {
    play.renderer = new FoldedRenderer(canvas, parts);
    play.renderer.load(play.room, false, remixEnv());
    showSettings();
    lost = false;
  });

  // ---- Every frame ----

  function margins() {
    const high = Math.max(canvas.clientHeight, 1);
    camera.room = [Math.min((ui.top.offsetHeight + 22) / high, 0.3), Math.min((ui.bottom.offsetHeight + 24) / high, 0.36)];
  }
  new ResizeObserver(() => { margins(); pace.fresh(); marked = false; }).observe(canvas);
  for (const bar of [ui.top, ui.bottom]) new ResizeObserver(margins).observe(bar);
  let previous = performance.now();
  function frame(now) {
    const ms = Math.max(now - previous, 0);
    previous = now;
    requestAnimationFrame(frame);
    if (lost) return;
    pace.tick(ms);
    if (!isCalm()) clock += Math.min(ms, 100) / 1000;
    if (dirty && !testing) redraw();
    const state = testing ? play.tick(ms * glimpse.rate) : play.readState();
    if (testing) showPlay(state);
    // While drawing, nobody is about to move.
    if (play.draw(ms, clock, isCalm(), state) || !marked) mark();
  }

  // ---- To begin with: the room in the address, or the drawing that was left, or a new one ----

  pace.crisp = typeof kept.crisp === "boolean" ? kept.crisp : game.crisp === true;
  try { if (typeof kept.draft === "string") { const bytes = toBytes(kept.draft); if (play.sketch(bytes, false)) draft = readRoom(bytes); } } catch { /* Not a drawing any more. */ }
  try { if (kept.shelf) { const bytes = toBytes(kept.shelf); if (!give(bytes, (where, long) => blood.folded_pack_fault(where, long))) shelf = readPack(bytes).rooms.map(({ file }) => file); } } catch { /* Not a pack any more. */ }
  function followLink() {
    const file = links.fromHash(location.hash);
    if (file === undefined) return;
    history.replaceState(null, "", location.pathname + location.search);
    if (testing) stop();
    if (file) { replace(file); notify(`Remixing “${readRoom(file).title || "Untitled"}”.`); } else notify("That link does not hold a whole room. A letter may have been lost on the way. Your drawing is untouched.", true);
  }
  followLink();
  addEventListener("hashchange", followLink);
  document.body.classList.toggle("calm", isCalm());
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", () => document.body.classList.toggle("calm", isCalm()));
  showSettings();
  showShelf();
  openTab("terrain");
  redraw();
  camera.look(false);
  margins();
  Object.assign(glimpse, { play, camera, calm: (want) => { forceCalm(want); document.body.classList.toggle("calm", isCalm()); }, isCalm, links, roman, exportRepoJson, importRepoJson, checkAblations, draft: () => draft, meta: () => meta, verdict: () => verdict, testing: () => testing, folded: () => folded, size: () => [canvas.width, canvas.height], draw: () => play.renderer.draw(camera, clock), redraw,
    /** Where the middle of a cell is on the page. */
    where: (col, row, high = 0) => { const [x, y] = point(col - (draft.width - 1) / 2, high, row - (draft.height - 1) / 2).split(" ").map(Number), box = canvas.getBoundingClientRect(); return [x + box.left, y + box.top]; } });
  requestAnimationFrame(frame);
}

start().catch((error) => {
  console.error(error);
  setText($("#reason"), `${error.message}. Reload the page to try again; your drawing is kept.`);
  $("#trouble").hidden = false;
});
