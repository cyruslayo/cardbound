// The shell of the Folded Atlas: sends codes and frame times to Blood, reads flat numbers back, and hands them to the renderer.
// Every rule, route and easing is in core/folded_*.blood.

import { DEEDS, Foley, Meadow, playFolded } from "./audio.js";
import { Camera } from "./gl_camera.js";
import { FOLDED_MODELS, FoldedRenderer, readFoldedParts } from "./gl_folded.js";
import { loadGlb } from "./gl_gltf.js";
import { apply } from "./gl_math.js";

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
  const save = { best: {}, muted: false, crisp: false };
  try {
    const stored = JSON.parse(localStorage.getItem(SAVE_KEY)) ?? {};
    save.muted = stored.muted === true;
    save.crisp = stored.crisp === true;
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
    ...FOLDED_MODELS.map((name) => loadGlb(`./assets/${name}.glb${version}`)),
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

  const parts = readFoldedParts(Object.fromEntries(FOLDED_MODELS.map((name, i) => [name, models[i]])));
  let renderer = new FoldedRenderer(canvas, parts), room = null, current = 0, route = [], shown = "", won = false, clock = 0, mirrored = false;
  const count = blood.folded_atlas_count();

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
    const lands = [...new Set([...room.floors, ...room.backs].filter((cell) => cell & 15).map((cell) => cell >> 4))].sort();
    // The trees of the Archipelago lean out past its edge.
    camera.reach = [room.width / 2 + (lands.includes(2) ? 0.35 : 0), room.height / 2];
    halt();
    shown = "";
    won = false;
    ui.won.hidden = true;
    const title = new TextDecoder().decode(readBytes(blood.folded_read_title(game, bytes, BYTES)));
    ui.name.replaceChildren(Object.assign(document.createElement("span"), { textContent: state[12] < 0 ? "✦" : NUMERALS[current] }), ` · ${title.replaceAll("-", "-\u2060")}`);
    document.title = `${title} · Cardbound: The Folded Atlas`;
    ui.biome.hidden = false;
    ui.biome.dataset.land = lands.join("");
    setText(ui.biome, lands.length > 3 ? "Four Lands" : lands.length > 1 ? lands.map((land) => LANDS[land]?.split(" ")[1]).join(" × ") : LANDS[lands[0]] ?? "Uncharted");
    ui.fold.hidden = room.foldMode === 0;
    [...ui.ribbon.querySelectorAll("button")].forEach((button, i) => (i === current && state[12] >= 0 ? button.setAttribute("aria-current", "true") : button.removeAttribute("aria-current")));
    const here = CAST.map((_, who) => state[16 + who * 6] === 1);
    [...ui.cast.children].forEach((button, who) => { button.hidden = !here[who]; });
    ui.cast.hidden = here.filter(Boolean).length < 2;
    const touch = matchMedia("(pointer: coarse)").matches;
    const hint = state[12] >= 0 && HINTS[current] && !save.best[current] ? HINTS[current][touch ? 1 : 0]
      : room.foldMode && !save.best[current] ? (touch ? "This island is hinged. Fold turns its edge over." : "This island is hinged. F turns its edge over.") : "";
    setText(ui.hint, hint);
    ui.hint.hidden = !hint;
    showRibbon();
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

  const ui = Object.fromEntries(["name", "biome", "moves", "visuals", "quality", "sound", "waves", "cross", "hint", "won", "tally", "next", "again", "undo", "reset", "fold", "view", "reflect", "ribbon", "cast", "aloud", "trouble", "top", "bottom"].map((id) => [id, $(`#${id}`)]));
  // Six rooms to a chapter.
  for (let id = 0; id < count; id++) {
    if (id % 6 === 0) ui.ribbon.append(document.createElement("div"));
    const button = Object.assign(document.createElement("button"), { type: "button", textContent: NUMERALS[id] ?? id + 1 });
    button.addEventListener("click", () => { foley.unlock(); deal(id); });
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
      const done = Boolean(save.best[id]);
      button.classList.toggle("done", done);
      button.setAttribute("aria-label", `Room ${NUMERALS[id]}${done ? ", complete" : ""}`);
    });
  }
  function showSettings() {
    setText(ui.quality, save.crisp ? "Crisp" : "High");
    ui.visuals.setAttribute("aria-label", `Visuals: ${save.crisp ? "Crisp" : "High"}`);
    ui.sound.setAttribute("aria-pressed", save.muted);
    ui.waves.style.display = save.muted ? "none" : "";
    ui.cross.style.display = save.muted ? "" : "none";
    renderer.crisp = save.crisp;
    foley.setMuted(save.muted);
  }
  ui.visuals.addEventListener("click", () => { save.crisp = !save.crisp; keep(); freshPace(); showSettings(); });
  ui.sound.addEventListener("click", () => { save.muted = !save.muted; keep(); foley.unlock(); showSettings(); });
  ui.undo.addEventListener("click", () => send(UNDO));
  ui.reset.addEventListener("click", () => send(RESET));
  ui.again.addEventListener("click", () => { send(RESET); canvas.focus({ preventScroll: true }); });
  ui.fold.addEventListener("click", () => send(FOLD));
  ui.reflect.addEventListener("click", (event) => { send(REFLECT); if (event.detail > 0) canvas.focus({ preventScroll: true }); });
  ui.view.addEventListener("click", () => camera.look(!camera.overhead));
  ui.next.addEventListener("click", () => { deal((current + 1) % count); canvas.focus({ preventScroll: true }); });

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

  /** Shown once the Cartographer has come to rest on the star. */
  function celebrate(state) {
    won = true;
    const moves = state[3], built = state[12] >= 0, last = built && current === count - 1;
    if (built && !(save.best[current] <= moves)) { save.best[current] = moves; keep(); }
    showRibbon();
    const all = built && Array.from({ length: count }, (_, id) => save.best[id]).every(Boolean);
    setText($("#won-title"), all && last ? "The Atlas is whole again" : "The way is open");
    setText(ui.tally, `${ui.name.textContent} in ${moves} moves`);
    setText(ui.next, last ? "Back to the first island" : "Next island");
    ui.won.hidden = false;
    ui.next.focus({ preventScroll: true });
    setText(ui.aloud, `Room complete in ${moves} moves`);
  }

  // ---- Keys, fingers and the mouse ----

  window.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase(), on = event.target instanceof Element && event.target.closest("button, a");
    // Whoever tabs through the buttons with Shift, or presses one, means the button.
    if (key === "tab" && (event.shiftKey || on)) return;
    if ((key === " " || key === "enter") && on) return;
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
      if (event.pointerType === "mouse" && room) renderer.stage.hover = pick(here).cell;
      return;
    }
    if (Math.hypot(here[0] - finger.from[0], here[1] - finger.from[1]) > WOBBLE) moved = true;
    if (moved && fingers.size === 1) camera.drag((finger.last[0] - here[0]) * 0.005, (here[1] - finger.last[1]) * 0.005);
    finger.last = here;
    if (fingers.size === 2) {
      const [a, b] = [...fingers.values()].map(({ last }) => last), wide = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (spread) camera.pinch(wide / spread);
      spread = wide;
    }
  });
  canvas.addEventListener("pointerup", (event) => {
    const finger = fingers.get(event.pointerId);
    fingers.delete(event.pointerId);
    spread = 0;
    if (finger && !moved) tap(at(event));
  });
  canvas.addEventListener("pointercancel", (event) => { fingers.delete(event.pointerId); spread = 0; });
  canvas.addEventListener("pointerleave", () => { renderer.stage.hover = null; });
  canvas.addEventListener("wheel", (event) => { event.preventDefault(); camera.pinch(Math.exp(-event.deltaY * 0.001)); }, { passive: false });

  let lost = false;
  canvas.addEventListener("webglcontextlost", (event) => { event.preventDefault(); lost = true; });
  canvas.addEventListener("webglcontextrestored", () => {
    renderer = new FoldedRenderer(canvas, parts);
    renderer.load(room);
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
    camera.room = [Math.min(above, 0.24), Math.min(under, narrow ? 0.42 : 0.3)];
    document.body.style.setProperty("--bar", `${ui.bottom.offsetHeight}px`);
  }
  new ResizeObserver(() => { margins(); freshPace(); }).observe(document.body);
  for (const bar of [ui.top, ui.bottom]) new ResizeObserver(margins).observe(bar);

  let previous = performance.now(), framed = "";
  function frame(now) {
    const ms = Math.max(now - previous, 0);
    previous = now;
    if (lost) return void requestAnimationFrame(frame);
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

    pace(ms);
    resize();
    if (!calm.matches) clock += Math.min(ms, 100) / 1000;
    const { stage } = renderer;
    stage.still = calm.matches;
    stage.pose(state, Math.min(ms, 100), clock, readShores());
    camera.tick(ms);
    camera.corners = stage.corners;
    // Finding the right distance takes a while, and most frames stand where the last one did.
    const framing = [canvas.width / canvas.height, camera.pitch, camera.yaw, camera.zoom, camera.room, camera.reach, camera.corners].join();
    if (framing !== framed) camera.frame(canvas.width / canvas.height);
    framed = framing;
    renderer.draw(camera, clock);
    requestAnimationFrame(frame);
  }

  Object.assign(glimpse, { blood, game, camera, readState, readShores, pick, deal, draw: () => renderer.draw(camera, clock), size: () => [canvas.width, canvas.height], stage: () => renderer.stage,
    /** Deals a room from the bytes of any FOLD file. */
    deck(file) { new Uint8Array(blood.memory.buffer, bytes, BYTES).set(file); const ok = blood.folded_load_binary(game, bytes, file.length); if (ok) show(); return ok === 1; } });
  showSettings();
  // On to the first island that is still unsolved.
  deal(Math.max(Array.from({ length: count }, (_, id) => id).findIndex((id) => !save.best[id]), 0));
  margins();
  requestAnimationFrame(frame);
}

start().catch((error) => {
  console.error(error);
  setText($("#reason"), `${error.message}. Reload the page to try again; nothing that you have saved is lost.`);
  $("#trouble").hidden = false;
});
