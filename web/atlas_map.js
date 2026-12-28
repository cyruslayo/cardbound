// The map of the world: one whole sheet, 32 by 24, at once, always in the same place, with the Compass Spire in its middle. Nothing on it slides, repeats or
// zooms. What is open and what is shut is told by Blood, through the `Overworld`; what comes of a choice is up to whoever made the map.

import { LANDS, LOCK } from "./overworld.js";

const VOID = 0, WALL = 2, PILLAR = 3, PLATE = 5, WATER = 11, CONCH = 16, GLYPH = 17, SPIRE = 18, SANCTUARY = 19, OBELISK = 20, EYELET = 21, GATES = { 6: "#d99a2b", 7: "#c1272d" };
const COLS = 32, ROWS = 24;
/** The ground of each land, seen and still under cloud, and its walls. */
const GROUND = [["#f1e3c3", "#ded3bb", "#cdb98c"], ["#eaa26a", "#dcc0a6", "#b8683a"], ["#a9ddd3", "#c3d8d2", "#5f9d95"], ["#d9c08d", "#d4c9b0", "#8d7347"]];
const SEA = ["#58b4d6", "#bcd3dc"];
/** The edges that meet: one colour and one letter to each pair. */
const EDGES = ["#b3423a", "#2f6fb0", "#3d8a4f", "#8a4fb0", "#c27a14", "#1f8f8a", "#a03d78", "#5b6b2c", "#6b5a45", "#334a86"];
const KEYS = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
const wrap = (n, size) => ((n % size) + size) % size, clamp = (n, low, high) => Math.min(Math.max(n, low), high);
const make = (tag, className = "", text = "") => Object.assign(document.createElement(tag), { className, textContent: text });

/** Where land runs over an edge of the sheet: each stretch once, as { side: "ns" | "we", from, to, letter, colour }. */
export function crossings({ floorAt }) {
  const found = [];
  for (const [side, long] of [["ns", COLS], ["we", ROWS]]) {
    const meets = (i) => i < long && (side === "ns" ? floorAt(i, 0) !== VOID && floorAt(i, ROWS - 1) !== VOID : floorAt(0, i) !== VOID && floorAt(COLS - 1, i) !== VOID);
    for (let i = 0; i < long; i++) {
      if (!meets(i)) continue;
      const from = i;
      while (meets(i + 1)) i++;
      found.push({ side, from, to: i });
    }
  }
  return found.map((one, i) => ({ ...one, letter: String.fromCharCode(65 + i), colour: EDGES[i % EDGES.length] }));
}

/** The next node in the way of an arrow: the nearest one in that direction, or, if there is none, the nearest from the other edge, as the world goes round. */
export function neighbour(nodes, from, [x, y], wide, high) {
  const best = (shift) => {
    let to = null, least = Infinity;
    for (const node of nodes) {
      if (node === from) continue;
      const u = node.x - from.x + x * shift * wide, v = node.y - from.y + y * shift * high, along = u * x + v * y, aside = Math.abs(u * y) + Math.abs(v * x);
      const cost = along + aside * 2 + (aside > along ? 4 * aside : 0);
      if (along > 3 && cost < least) [to, least] = [node, cost];
    }
    return to;
  };
  return best(0) ?? best(1);
}

/** Moves labels off one another, each as little as it takes. `nodes` are { ax, ay, w, h }; sets x and y. */
export function spread(nodes, wide, high) {
  for (const node of nodes) [node.x, node.y] = [node.ax, node.ay];
  const hold = (node) => { node.x = clamp(node.x, node.w / 2 + 1, wide - node.w / 2 - 1); node.y = clamp(node.y, node.h / 2 + 1, high - node.h / 2 - 1); };
  for (let turn = 0; turn < 400; turn++) {
    let busy = false;
    if (turn < 260) for (const node of nodes) { node.x += (node.ax - node.x) * 0.04; node.y += (node.ay - node.y) * 0.04; }
    for (const node of nodes) hold(node);
    for (let i = 0; i < nodes.length; i++) for (let k = i + 1; k < nodes.length; k++) {
      const a = nodes[i], b = nodes[k], x = (a.w + b.w) / 2 + 2 - Math.abs(a.x - b.x), y = (a.h + b.h) / 2 + 2 - Math.abs(a.y - b.y);
      if (x <= 0 || y <= 0) continue;
      busy = true;
      if (x < y) { const by = (x / 2 + 0.2) * (a.x < b.x || (a.x === b.x && i < k) ? 1 : -1); a.x -= by; b.x += by; } else { const by = (y / 2 + 0.2) * (a.y < b.y || (a.y === b.y && i < k) ? 1 : -1); a.y -= by; b.y += by; }
    }
    if (!busy && turn >= 260) break;
  }
  for (const node of nodes) hold(node);
}

export class AtlasMap {
  /** Which sheet is looked at, which may be another than the one that is walked on. */
  view = 0;
  peek = false;
  nodes = [];
  chosen = null;
  #edges = [];
  #cells = null;
  #size = null;
  #hover = -1;

  /** `ui` has the elements by their ids; `room(id)` tells { numeral, title, best, mystery, claimed }, `vaultName(vault, sheet)` what a Sanctuary is called. What is chosen goes to
   *  `play(id)`, `visit(vault, sheet)`, `walk(col, row)`, which returns whether there is a way, and `home()`; `refuse()` is a dull sound, and `shut()` closes the map. */
  constructor({ ui, world, crests, room, vaultName, play, visit, walk, home, refuse, shut }) {
    Object.assign(this, { ui, world, crests, room, vaultName, play, visit, walk, home, refuse, shut });
    ui["atlas-shut"].addEventListener("click", () => shut());
    ui["vellum-peek"].addEventListener("click", () => this.togglePeek());
    ui["atlas-turn"].addEventListener("click", () => this.turn());
    ui["atlas-map"].addEventListener("click", (event) => { if (event.target === ui["atlas-map"]) shut(); });
    ui["atlas-map"].addEventListener("keydown", (event) => this.key(event));
    const { chart } = ui;
    chart.addEventListener("pointermove", (event) => { if (event.pointerType !== "touch" && !event.target.closest("button")) this.#over(this.cellAt(event)); });
    chart.addEventListener("pointerleave", () => { this.#over(-1); if (this.chosen) this.#tell(this.chosen); });
    chart.addEventListener("click", (event) => this.#press(event));
    new ResizeObserver(() => { if (this.open) this.render(); }).observe(chart);
  }

  get open() { return !this.ui["atlas-map"].hidden; }

  show(open) {
    this.ui["atlas-map"].hidden = !open;
    if (!open) return void (this.peek = false);
    this.ui.card.classList.remove("nudge");
    this.view = this.world.activeSheet;
    this.chosen = null;
    this.render();
    const { state } = this.world, near = (node) => Math.hypot(...[[node.col, state[0], COLS], [node.row, state[1], ROWS]].map(([a, b, size]) => { const far = wrap(a - b, size); return Math.min(far, size - far); }));
    // On what one stands on, or else on the nearest star that can be played and still sleeps.
    const first = this.nodes.find((node) => near(node) < 0.5) ?? this.nodes.filter(({ state: is }) => is === "open").sort((a, b) => near(a) - near(b))[0] ?? this.nodes[0];
    this.choose(first);
  }

  togglePeek() {
    if (!this.world.reverseUnlocked) return this.refuse();
    this.peek = !this.peek;
    this.#drawPeek();
    this.ui["vellum-peek"].setAttribute("aria-pressed", this.peek);
    this.#say(this.peek ? "Vellum Peek" : "The World, Entire", this.peek ? this.#beneath() : "The other side of the page is out of sight again", "note");
  }
  turn() {
    if (!this.world.reverseUnlocked) return this.refuse();
    this.view = 1 - this.view;
    this.chosen = null;
    this.render();
    this.choose(this.nodes.find(({ state }) => state === "open") ?? this.nodes[0]);
  }

  // ---- What is on it ----

  /** Every star out in the world and every Sanctuary of a sheet, each with what it is, and why it is shut if it is. */
  #gather(sheet) {
    const own = this.world.worlds[sheet], locks = this.world.locks(sheet), held = new Set(own.vaults.flatMap(({ stars }) => stars)), found = [];
    own.stars.forEach(({ col, row, room: id }, star) => {
      if (held.has(star)) return;
      const { numeral, title, best, mystery } = this.room(id), shut = !best && locks[star] !== LOCK.NONE;
      found.push({ kind: "star", id, col, row, text: numeral, name: `${numeral} · ${title}`, mystery, state: best ? "awake" : shut ? "locked" : "open",
        status: best ? `Awake · Best ${best}` : shut ? this.world.why(sheet, star) : "Available — Click or press Enter to play" });
    });
    for (const vault of own.vaults) {
      if (!vault.stars.length) continue;
      const rooms = vault.stars.map((star) => this.room(own.stars[star].room)), awake = rooms.filter(({ best }) => best).length, shut = vault.stars.find((star) => locks[star] !== LOCK.NONE), all = awake === rooms.length;
      found.push({ kind: "vault", vault, col: vault.col, row: vault.row, text: `${awake}/${rooms.length}`, land: own.biome[vault.cell], name: `${this.vaultName(vault, sheet).replace(/^The /, "")} · ${awake}/${rooms.length}`, mystery: rooms.some((room) => room.mystery),
        state: shut !== undefined ? "locked" : all ? "awake" : "open", status: shut !== undefined ? this.world.why(sheet, shut) : `${all ? "All awake" : "Available"} — Click or press Enter to look in` });
    }
    const { col, row } = own.home;
    found.push({ kind: "spire", col, row, text: "✦", name: "The Compass Spire", state: "spire", status: "Home — Click or press Enter to go there" });
    return found;
  }

  render() {
    const { ui, world } = this, { chart } = ui, unlocked = world.reverseUnlocked, chosen = this.chosen && `${this.chosen.kind}${this.chosen.id ?? ""}${this.chosen.col},${this.chosen.row}`;
    const wide = chart.clientWidth, high = chart.clientHeight, own = world.worlds[this.view];
    if (!wide || !high) return;
    const rim = Math.max(15, Math.min(wide, high) * 0.028), across = (wide - rim * 2) / COLS, cw = Math.min(across, (high - rim * 2) / ROWS, 46), ch = clamp((high - rim * 2) / ROWS, cw, cw * 1.5);
    this.#size = { wide: cw * COLS + rim * 2, high: ch * ROWS + rim * 2, rim, cw, ch };
    ui.plate.style.width = `${this.#size.wide}px`;
    ui.plate.style.height = `${this.#size.high}px`;
    this.#cells = world.cellsOf(this.view);
    this.#edges = crossings(own);
    this.nodes = this.#gather(this.view);
    const small = cw < 20, tall = small ? 19 : 25;
    ui.plate.classList.toggle("small", small);
    for (const node of this.nodes) {
      [node.ax, node.ay] = this.#at(node.col, node.row);
      node.h = node.kind === "vault" ? tall + 3 : tall;
      node.w = node.kind === "vault" ? (small ? 35 : 52) : node.kind === "spire" ? tall : Math.max(tall, node.text.length * (small ? 6.4 : 8.6) + (small ? 7 : 11));
    }
    spread(this.nodes, this.#size.wide, this.#size.high);
    ui.nodes.replaceChildren(...this.nodes.map((node) => this.#button(node)));
    this.chosen = this.nodes.find((node) => `${node.kind}${node.id ?? ""}${node.col},${node.row}` === chosen) ?? null;
    if (this.chosen) this.chosen.button.tabIndex = 0;
    this.#draw();
    this.#drawPeek();
    ui["vellum-peek"].hidden = ui["atlas-turn"].hidden = !unlocked;
    ui["vellum-peek"].setAttribute("aria-pressed", this.peek);
    ui["atlas-turn"].querySelector("span").textContent = this.view ? "Obverse" : "Reverse";
    ui["atlas-title"].textContent = this.view ? "The Reverse, Entire" : "The World, Entire";
    ui["atlas-count"].textContent = `✦ ${world.access.stars} awake${unlocked && this.view !== world.activeSheet ? " · Vesper is on the other side of this page" : ""}`;
  }

  #button(node) {
    const button = make("button", `node ${node.kind} ${node.state}${node.mystery ? " mystery" : ""}`);
    button.type = "button";
    button.tabIndex = -1;
    Object.assign(button.style, { left: `${node.x}px`, top: `${node.y}px`, width: `${node.w}px`, height: `${node.h}px` });
    if (node.kind === "vault") { button.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true">${this.crests[node.land]}</svg>`; button.dataset.land = node.land; }
    button.append(make("span", "", node.text));
    button.setAttribute("aria-label", `${node.name}. ${node.status}`);
    button.addEventListener("focus", () => this.choose(node, false));
    button.addEventListener("pointerenter", (event) => { if (event.pointerType !== "touch") { this.#over(-1); this.#tell(node); } });
    button.addEventListener("click", (event) => { event.stopPropagation(); this.#act(node); });
    return (node.button = button);
  }

  // ---- What is chosen ----

  choose(node, focus = true) {
    if (!node) return;
    if (this.chosen?.button) this.chosen.button.tabIndex = -1;
    this.chosen = node;
    node.button.tabIndex = 0;
    if (focus) node.button.focus({ preventScroll: true });
    this.#tell(node);
  }
  #tell(node) { this.#say(node.name, node.status, node.state); }
  #say(title, status, state) {
    const { ui } = this;
    ui["card-name"].textContent = title;
    ui["card-status"].textContent = status;
    ui.card.dataset.state = state;
  }
  /** Says no, so that nobody can miss it. */
  #no(title, status) {
    this.refuse();
    this.#say(title, status, "locked");
    this.ui.card.classList.remove("nudge");
    void this.ui.card.offsetWidth;
    this.ui.card.classList.add("nudge");
  }
  #act(node) {
    this.choose(node);
    if (node.state === "locked") return this.#no(node.name, node.status);
    const gone = node.kind === "star" ? this.play(node.id) : node.kind === "vault" ? this.visit(node.vault, this.view) : this.home(this.view);
    if (gone === false) this.#no(node.name, "Something stands in the way there — reset that land first");
  }

  #at(col, row) { const { rim, cw, ch } = this.#size; return [rim + (col + 0.5) * cw, rim + (row + 0.5) * ch]; }
  /** The cell under the pointer, or -1 past the edge. */
  cellAt(event) {
    const box = this.ui.plate.getBoundingClientRect(), { rim, cw, ch } = this.#size, col = Math.floor((event.clientX - box.left - rim) / cw), row = Math.floor((event.clientY - box.top - rim) / ch);
    return col < 0 || row < 0 || col >= COLS || row >= ROWS ? -1 : row * COLS + col;
  }
  /** What is at a cell, in words, and whether one could think of walking there. */
  #ground(cell) {
    const own = this.world.worlds[this.view], kind = own.ground[cell], seen = this.#cells[cell] & 4, land = LANDS[own.biome[cell]], raised = this.#cells[cell] & 8;
    if (!seen && kind !== VOID) return { name: "Under cloud", status: "Not discovered yet — walk nearer to part the clouds", go: false };
    if (raised) return { name: "Golden causeway", status: "Click to walk here", go: true };
    if (kind === VOID) return { name: "Open sky", status: "Nothing to stand on", go: false };
    if (kind === WALL || kind === PILLAR || kind === SPIRE || kind === CONCH) return { name: kind === SPIRE ? "The Compass Spire" : kind === CONCH ? "A Resonant Conch" : `${land}: a wall`, status: "Solid — nobody stands here", go: false };
    if (kind >= WATER && kind < CONCH) return { name: "The sea", status: "Click to walk here, if a stone lies in it", go: true };
    return { name: kind === EYELET ? "The Light Eyelet" : kind === OBELISK ? "An Ancient Obelisk" : land, status: "Click to walk here", go: true };
  }
  #beneath(cell = -1) {
    const { world } = this;
    if (cell < 0) return this.view !== world.activeSheet ? "The side that Vesper stands on shows through the page" : world.canFlipHere ? "Solid ground lies beneath Vesper: T turns the page, out in the world" : "No ground lies beneath Vesper: the page does not turn here";
    const kind = world.worlds[1 - this.view].ground[Math.floor(cell / COLS) * COLS + (COLS - (cell % COLS)) % COLS];
    return `Beneath: ${kind === VOID ? "open sky" : kind >= WATER && kind < CONCH ? "the sea" : [WALL, PILLAR, CONCH, SPIRE].includes(kind) ? "a wall" : "solid ground"}`;
  }
  #over(cell) {
    if (cell === this.#hover) return;
    this.#hover = cell;
    this.ui.chart.style.cursor = "";
    if (cell < 0) return;
    const { name, status, go } = this.#ground(cell), here = this.view === this.world.activeSheet;
    this.ui.chart.style.cursor = go && here ? "pointer" : "";
    this.#say(name, `${go && !here ? "Turn the page to walk on this side" : status}${this.peek ? ` · ${this.#beneath(cell)}` : ""}`, "note");
  }
  #press(event) {
    const box = this.ui.plate.getBoundingClientRect(), x = event.clientX - box.left, y = event.clientY - box.top;
    // A fingertip is broader than what it means.
    if (event.pointerType === "touch") {
      const far = (node) => Math.hypot(Math.max(Math.abs(node.x - x) - node.w / 2, 0), Math.max(Math.abs(node.y - y) - node.h / 2, 0)), [near] = [...this.nodes].sort((a, b) => far(a) - far(b));
      if (far(near) < 9) return this.#act(near);
    }
    const cell = this.cellAt(event);
    if (cell < 0) return this.#no("The edge of the page", "Edges with the same letter are one and the same: whoever walks off here comes back there");
    const { name, status, go } = this.#ground(cell);
    if (!go) return this.#no(name, status);
    if (this.view !== this.world.activeSheet) return this.#no(name, "Turn the page to walk on this side");
    if (!this.walk(cell % COLS, Math.floor(cell / COLS))) this.#no(name, "No way there on foot from where Vesper stands");
  }

  key(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase(), way = KEYS[key];
    event.stopPropagation();
    if (way) {
      event.preventDefault();
      const from = this.chosen ?? this.nodes[0];
      return this.choose(document.activeElement === from.button ? neighbour(this.nodes, from, way, this.#size.wide, this.#size.high) ?? from : from);
    }
    if (key === "escape" || key === "m") { event.preventDefault(); if (!event.repeat) this.shut(); return; }
    if (key === "v" || key === "t") { if (!event.repeat) (key === "v" ? this.togglePeek() : this.turn()); return; }
    if ((key === "enter" || key === " ") && !(document.activeElement instanceof HTMLButtonElement) && this.chosen) { event.preventDefault(); return this.#act(this.chosen); }
    if (key !== "tab") return;
    // Round and round within the map, as long as it is open.
    const list = [...this.ui["atlas-map"].querySelectorAll("button")].filter((button) => button.tabIndex === 0 && button.offsetParent), at = list.indexOf(document.activeElement);
    event.preventDefault();
    list[wrap(at + (event.shiftKey ? -1 : 1), list.length)]?.focus({ preventScroll: true });
  }

  // ---- What is drawn ----

  #paper(canvas) {
    const { wide, high } = this.#size, dots = Math.min(devicePixelRatio || 1, 2), pen = canvas.getContext("2d");
    canvas.width = Math.round(wide * dots);
    canvas.height = Math.round(high * dots);
    pen.setTransform(dots, 0, 0, dots, 0, 0);
    return pen;
  }

  #draw() {
    const { world } = this, own = world.worlds[this.view], pen = this.#paper(this.ui["chart-land"]), { rim, cw, ch } = this.#size, cells = this.#cells;
    const box = (cell, by = 0) => [rim + (cell % COLS) * cw + by, rim + Math.floor(cell / COLS) * ch + by, cw - by * 2, ch - by * 2], far = Math.max(cw * 0.05, 0.5);
    pen.fillStyle = this.view ? "#d9d8e6" : "#dcebf5";
    pen.fillRect(rim, rim, COLS * cw, ROWS * ch);
    const spans = new Set(own.bridges.flatMap(({ col, row, dir, long }, i) => (this.view === world.activeSheet && world.view.things[world.state[22] * 6 + i] > 0.5 ? Array.from({ length: long }, (_, k) => own.at(col + [0, 1, 0, -1][dir] * k, row + [-1, 0, 1, 0][dir] * k)) : [])));
    for (let cell = 0; cell < COLS * ROWS; cell++) {
      const kind = own.ground[cell], seen = cells[cell] & 4 ? 0 : 1, tones = GROUND[own.biome[cell]] ?? GROUND[0];
      if (kind !== VOID) {
        pen.fillStyle = kind >= WATER && kind < CONCH ? SEA[seen] : tones[seen];
        pen.fillRect(...box(cell, kind >= WATER && kind < CONCH ? 0 : far));
      }
      if (cells[cell] & 8 || spans.has(cell)) { pen.fillStyle = "#e8b23c"; pen.fillRect(...box(cell, far)); pen.fillStyle = "#fbe7b0"; pen.fillRect(...box(cell, cw * 0.2)); }
      if (seen) continue;
      if (kind === WALL || kind === PILLAR) { pen.fillStyle = kind === PILLAR ? "#5b5866" : tones[2]; pen.fillRect(...box(cell, cw * 0.12)); }
      else if (kind === PLATE || GATES[kind]) { pen.fillStyle = GATES[kind] ?? "#b98a35"; pen.fillRect(...box(cell, GATES[kind] ? cw * 0.18 : cw * 0.3)); }
      else if ([CONCH, OBELISK, GLYPH, EYELET].includes(kind)) this.#dot(pen, cell, 0.3, { [CONCH]: "#4b8fa8", [OBELISK]: "#7a46c8", [GLYPH]: "#24406f", [EYELET]: "#c1272d" }[kind], kind === OBELISK);
    }
    // What can be pushed, where it lies now.
    if (this.view === world.activeSheet) for (let i = 0; i < world.state[22]; i++) {
      const [kind, col, row] = world.view.things.subarray(i * 6, i * 6 + 3), cell = own.at(Math.round(col), Math.round(row));
      if (cells[cell] & 4) this.#dot(pen, cell, 0.32, kind === 6 ? "#c1272d" : kind === 11 ? "#4a4d58" : kind === 3 ? "#8a6a3a" : "#3a8ea8", kind !== 11);
    }
    this.#rim(pen);
    // Each label hangs by a thread on the place that it means.
    for (const { x, y, ax, ay, w, h } of this.nodes) {
      if (Math.abs(x - ax) < w / 2 && Math.abs(y - ay) < h / 2) continue;
      pen.strokeStyle = "rgb(70 50 20 / 0.75)";
      pen.lineWidth = 1.2;
      pen.beginPath();
      pen.moveTo(ax, ay);
      pen.lineTo(x, y);
      pen.stroke();
      pen.fillStyle = "#46320f";
      pen.beginPath();
      pen.arc(ax, ay, 2, 0, Math.PI * 2);
      pen.fill();
    }
    const { you } = this.ui, here = this.view === world.activeSheet, [x, y] = this.#at(wrap(Math.round(world.state[0]), COLS), wrap(Math.round(world.state[1]), ROWS));
    // On the corner of a label, so that it can still be read.
    const under = this.nodes.find((node) => Math.abs(node.x - x) < node.w / 2 + 3 && Math.abs(node.y - y) < node.h / 2 + 3);
    you.hidden = !here;
    Object.assign(you.style, { left: `${under ? under.x - under.w / 2 : x}px`, top: `${under ? under.y + under.h / 2 : y}px` });
  }
  #dot(pen, cell, size, colour, sharp) {
    const [x, y] = this.#at(cell % COLS, Math.floor(cell / COLS)), long = this.#size.cw * size;
    pen.fillStyle = colour;
    pen.beginPath();
    if (sharp) { pen.moveTo(x, y - long); pen.lineTo(x + long, y); pen.lineTo(x, y + long); pen.lineTo(x - long, y); } else pen.arc(x, y, long, 0, Math.PI * 2);
    pen.fill();
  }
  /** The edges: what leaves the page on one side comes in on the other, under the same letter. */
  #rim(pen) {
    const { wide, high, rim, cw, ch } = this.#size, band = 4;
    pen.strokeStyle = "rgb(110 80 34 / 0.55)";
    pen.lineWidth = 1;
    pen.strokeRect(rim - 0.5, rim - 0.5, COLS * cw + 1, ROWS * ch + 1);
    pen.font = `700 ${Math.round(clamp(rim * 0.62, 9, 15))}px "Segoe UI", system-ui, sans-serif`;
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    for (const { side, from, to, letter, colour } of this.#edges) {
      const along = side === "ns", size = along ? cw : ch, start = rim + from * size, long = (to - from + 1) * size;
      pen.fillStyle = colour;
      for (const last of [false, true]) {
        const edge = last ? (along ? high : wide) - rim + 1 : rim - band - 1, text = last ? (along ? high : wide) - (rim - band) / 2 + 0.5 : (rim - band) / 2;
        if (along) { pen.fillRect(start, edge, long, band); pen.fillText(letter, start + long / 2, text); } else { pen.fillRect(edge, start, band, long); pen.fillText(letter, text, start + long / 2); }
      }
    }
  }

  /** The other side of the page, as it shows through, turned over about the upright crease through the Spire: column c lies under column (32 - c) % 32. */
  #drawPeek() {
    const { world, ui } = this, canvas = ui["chart-peek"], on = this.peek && world.reverseUnlocked;
    canvas.hidden = !on;
    if (!on) return;
    const pen = this.#paper(canvas), { rim, cw, ch } = this.#size, map = world.readOverlay(1 - this.view);
    for (let cell = 0; cell < map.length; cell++) {
      const code = map[cell];
      if (!code) continue;
      const x = rim + ((COLS - (cell % COLS)) % COLS) * cw, y = rim + Math.floor(cell / COLS) * ch;
      pen.fillStyle = [null, "rgb(66 44 120 / 0.42)", "rgb(26 62 140 / 0.3)", "rgb(238 170 40 / 0.8)", "rgb(218 42 62 / 0.8)"][code];
      pen.fillRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
      pen.strokeStyle = "rgb(255 246 214 / 0.75)";
      pen.strokeRect(x + 1, y + 1, cw - 2, ch - 2);
    }
    pen.strokeStyle = "rgb(168 112 15 / 0.75)";
    pen.setLineDash([5, 5]);
    pen.beginPath();
    pen.moveTo(rim + 16.5 * cw, rim);
    pen.lineTo(rim + 16.5 * cw, rim + ROWS * ch);
    pen.stroke();
    pen.setLineDash([]);
    // Where Vesper would come out.
    const col = wrap(Math.round(world.state[0]), COLS), [x, y] = this.#at(this.view === world.activeSheet ? col : (COLS - col) % COLS, wrap(Math.round(world.state[1]), ROWS));
    pen.strokeStyle = world.canFlipHere ? "#1fa354" : "#e0352b";
    pen.lineWidth = 3;
    pen.beginPath();
    pen.arc(x, y, Math.max(cw * 0.75, 11), 0, Math.PI * 2);
    pen.stroke();
  }
}
