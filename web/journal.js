// The Cartographer's Journal: what the player has found out so far, as a web of places and one or two lines on each. It holds
// no facts of its own. Everything in it follows from the progress it is given.

/** The places, where each lies on the page (in hundredths), and what they are called. */
export const PLACES = {
  hearth: { at: [50, 56], name: "Hearth Sanctuary" },
  spire: { at: [50, 6.5], name: "The Skyward Spire" },
  belfry: { at: [15, 42], name: "The Amber Belfry" },
  lock: { at: [85, 42], name: "The Drowned Lock" },
  foundry: { at: [50, 80.5], name: "The Gilded Foundry" },
  northeast: { at: [85, 8], name: "Northeast Confluence" },
  northwest: { at: [15, 8], name: "Northwest Confluence" },
  southeast: { at: [85, 78], name: "Southeast Confluence" },
  southwest: { at: [15, 78], name: "Southwest Confluence" },
  lighthouse: { at: [50, 31], name: "The Sunken Lighthouse" },
};
/** The places by the ids of their shrines. */
const KEYS = ["hearth", "spire", "belfry", "lock", "foundry", "northeast", "northwest", "southeast", "southwest", "lighthouse"];
const HEARTH = 0, SPIRE = 1, BELFRY = 2, LOCK = 3, FOUNDRY = 4, NORTHEAST = 5, NORTHWEST = 6, SOUTHEAST = 7, SOUTHWEST = 8, HEART = 9;
export const BADGES = { uncharted: "Uncharted", visited: "Visited", lit: "Beacon Lit", more: "More to Explore Here", charted: "Charted", veiled: "Veiled", sealed: "Sealed", open: "Unsealed" };

/**
 * Everything the journal says, given what the Atlas knows of each shrine by its id (`open`, `visited`, `lit`, and `claimed` for its
 * obelisk), and whether the Lighthouse is `awake` and it is `dawn`: a badge and notes for each place, and the lines between them.
 */
export function readJournal({ open, visited, lit, claimed, awake, dawn }) {
  const place = (id, notes) => ({
    badge: claimed[id] ? "charted" : lit[id] ? (id === HEARTH || id === FOUNDRY ? "more" : "lit") : visited[id] ? "visited" : open[id] ? "uncharted" : "veiled",
    notes: notes.filter(([when]) => when).map(([, key, text]) => ({ key, text })),
  });
  const places = {
    hearth: place(HEARTH, [
      [visited[HEARTH], "hearth.seen", "Turn the paper, and what was shut stands open. A violet door hums in the corner, and nothing I turn makes it mine."],
      [lit[HEARTH], "hearth.lit", "The harbour lamps burn again. Yet the door still hums, and there is an old stone behind it."],
      [lit[HEARTH] && lit[BELFRY] && !claimed[HEARTH], "hearth.shadow", "I have a shadow here, too."],
      [claimed[HEARTH], "hearth.awake", "I stood in the lantern's way, and the moonstone let me by. The obelisk was cold, and then it was not."],
    ]),
    spire: place(SPIRE, [
      [visited[SPIRE], "spire.seen", "The Beacon stands in its own small court, and there is a hole in the page. Something turns on the other side."],
      [lit[SPIRE], "spire.lit", "The back of the page is the same page. What I turned there stayed turned."],
    ]),
    belfry: place(BELFRY, [
      [visited[BELFRY], "belfry.seen", "One beam, one seal, one door. Nobody here but me and the light."],
      [lit[BELFRY], "belfry.lit", "The light wanted something to fall on, and I was enough. Shadows unlatch moonstone doors."],
    ]),
    lock: place(LOCK, [
      [visited[LOCK], "lock.seen", "The silver moon hangs in the east, and the skiff strains at its mooring towards it, whichever way the page lies."],
      [lit[LOCK], "lock.lit", "I can not call the boat. I can only turn the sea beneath it. What is too heavy to float, the water keeps."],
    ]),
    foundry: place(FOUNDRY, [
      [visited[FOUNDRY], "foundry.seen", "A gold bead, a brass plate, and nothing in the shaft to hold the one upon the other. Nothing yet."],
      [lit[FOUNDRY], "foundry.lit", "It was warm on my shoulders. The door stayed open for as long as I did."],
      [lit[FOUNDRY] && !claimed[FOUNDRY], "foundry.alcove", "Past the shaft there is a flooded alcove, and an old stone on its far side."],
      [claimed[FOUNDRY], "foundry.claimed", "I let the gold go, and the water kept it for me. I crossed dry, and the second stone woke."],
    ]),
    northeast: place(NORTHEAST, [
      [visited[NORTHEAST], "northeast.seen", "The canal runs to the edge of the page and stops. The page does not."],
      [lit[NORTHEAST], "northeast.lit", "A fold is a harbour, if one is already aboard."],
    ]),
    northwest: place(NORTHWEST, [
      [visited[NORTHWEST], "northwest.seen", "The lantern shines across bare paper and finds nothing here to wake."],
      [lit[NORTHWEST], "northwest.lit", "What the light was looking for lay on the other side. I only brought it round."],
    ]),
    southeast: place(SOUTHEAST, [
      [visited[SOUTHEAST], "southeast.seen", "The skiff goes by the quay each time, and never stops for me."],
      [lit[SOUTHEAST], "southeast.lit", "Give the sea a stone, and it becomes a shore. Heavy gold is good for more than doors."],
    ]),
    southwest: place(SOUTHWEST, [
      [visited[SOUTHWEST], "southwest.seen", "I can part the mist, or I can shade the seal. I am only one Cartographer."],
      [lit[SOUTHWEST], "southwest.lit", "The gold stood where I could not, and the sun went out behind it."],
    ]),
    lighthouse: {
      badge: dawn ? "charted" : visited[HEART] ? "visited" : open[HEART] ? "open" : "sealed",
      notes: place(HEART, [
        [visited[HEARTH] && !awake, "lighthouse.dark", "It has stood dark since before my charts. No Beacon I light reaches its lamp."],
        [awake && !open[HEART], "lighthouse.awake", "It turns! But the brass door at its foot is shut. Four studs of gold are set before it, and one of violet."],
        [open[HEART] && !dawn, "lighthouse.open", "All five studs burn, and the brass door has gone down into the stone. There is a lens inside, and somebody waits behind the glass."],
        [visited[HEART] && !dawn, "lighthouse.seen", "She goes where I can not, and I am heavier than she is. Between us we may be enough."],
        [dawn, "lighthouse.dawn", "The light went in at one glass and came out at the other, and it was morning. The sea remembers its shores."],
      ]).notes,
    },
  };
  // The lanes to the first four islands start at the Hearth, and those over a Confluence at the two islands beside it.
  const lines = [[HEARTH, SPIRE], [HEARTH, BELFRY], [HEARTH, LOCK], [HEARTH, FOUNDRY], [SPIRE, NORTHEAST], [LOCK, NORTHEAST], [SPIRE, NORTHWEST], [BELFRY, NORTHWEST],
    [LOCK, SOUTHEAST], [FOUNDRY, SOUTHEAST], [BELFRY, SOUTHWEST], [FOUNDRY, SOUTHWEST]].map(([from, to]) => ({ from: KEYS[from], to: KEYS[to], kind: visited[to] ? "lane" : "fog" }));
  lines.push({ from: "hearth", to: "lighthouse", kind: awake ? "gold" : "fog", bend: 0 });
  // The dotted ones are sightlines: something seen here explains something there. Once it has, the ink is whole.
  if (lit[BELFRY] && visited[HEARTH]) lines.push({ from: "belfry", to: "hearth", kind: claimed[HEARTH] ? "sight known" : "sight", text: "Shadows unlatch moonstone doors", via: [[30, 37], [42, 47]] });
  if (lit[LOCK] || lit[SOUTHEAST]) lines.push({ from: lit[LOCK] ? "lock" : "southeast", to: "foundry", kind: claimed[FOUNDRY] ? "rumour known" : "rumour", text: "Heavy gold sinks to bridge open water", via: lit[LOCK] ? [[70, 42], [75, 67]] : [[76, 71], [64, 71]] });
  return { places, lines, dawn };
}

/** The keys of all notes there are, to tell which are new. */
export const notesIn = (page) => Object.values(page.places).flatMap(({ notes }) => notes.map(({ key }) => key));

const SVG = "http://www.w3.org/2000/svg";
function draw(tag, attributes, text) {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (text) node.textContent = text;
  return node;
}

/** A small emblem for each place, in a box of 40. */
const EMBLEMS = {
  hearth: "M8 30h24M12 30V18l8-7 8 7v12M20 30v-7M17 6c1-2 3-2 3-4 2 2 3 4 0 6",
  spire: "M9 33 20 5l11 28M14 21h12M20 5v28",
  belfry: "M9 33h22M12 33V16M28 33V16M8 16h24L20 5zM20 16v5M16 27c0-4 1-6 4-6s4 2 4 6z",
  lock: "M7 33V15h6v18M27 33V15h6v18M13 17c1-9 13-9 14 0M17 13v18M23 13v18M13 25h14",
  foundry: "M7 15h20c1 0 6 0 7-3-6 0-7-3-13-3H7c0 4 4 6 9 6M16 15v7h9v-7M12 31l3-9h11l3 9zM9 34h23",
  northeast: "M20 6v28M20 6l13 5v23l-13-0M20 6 8 9v23l12 2M8 24c3-2 5 2 8 0s4 1 4 0M24 24c3-2 5 2 9 0",
  northwest: "M20 6v28M20 6l13 5v23H20M20 6 8 9v23l12 2M3 18l14 0M17 18l0 10M14 25l3 4 3-4",
  southeast: "M5 24c4-4 8 4 12 0s8 4 12 0 5 2 7 0M5 32c4-4 8 4 12 0s8 4 12 0 5 2 7 0M20 9a5 5 0 1 0 .1 0",
  southwest: "M20 11a9 9 0 1 0 .1 0M20 11a9 9 0 0 1 0 18M20 3v4M20 33v4M3 20h4M33 20h4M8 8l3 3M32 8l-3 3M8 32l3-3M32 32l-3-3",
  lighthouse: "M14 34 17 14h6l3 20zM15 14h10M17 14V9h6v5M16 9l4-5 4 5M27 10l8-3M27 13l8 2M13 10 5 7M13 13l-8 2",
};

/** The notebook itself, in a <dialog> of the page. */
export class Journal {
  #dialog;
  #web;
  #lines;
  #note;
  #chosen = "hearth";
  #page = null;
  #fresh = new Set();
  /** What to do when the player asks to read the Epilogue again. */
  onEpilogue = null;

  constructor(dialog) {
    this.#dialog = dialog;
    this.#web = dialog.querySelector("#web");
    this.#lines = dialog.querySelector("#sightlines");
    this.#note = dialog.querySelector("#field-note");
  }

  get open() { return this.#dialog.open; }

  /** Opens it, or closes it. It is not modal: the table stays in play beneath it. */
  toggle(page, fresh) {
    if (this.open) return this.close();
    this.#page = page;
    this.#fresh = new Set(fresh);
    // Straight to what is new, if anything is.
    this.#chosen = Object.keys(PLACES).find((key) => page.places[key].notes.some((note) => this.#fresh.has(note.key))) ?? this.#chosen;
    this.#dialog.show();
    this.#paint();
    this.#web.querySelector(`[data-place="${this.#chosen}"]`).focus({ focusVisible: false });
  }

  close() { this.#dialog.close(); }

  #paint() {
    const { places, lines } = this.#page;
    this.#lines.replaceChildren(...lines.map(({ from, to, kind, via, bend = 12 }, i) => {
      const [[ax, ay], [bx, by]] = [from, to].map((key) => PLACES[key].at.map((n) => n * 10));
      // A sightline goes its own way, clear of the names.
      if (via) return draw("path", { d: `M${ax} ${ay}C${via.flat().map((n) => n * 10).join(" ")} ${bx} ${by}`, class: kind, id: `line-${i}`, fill: "none" });
      const long = Math.hypot(bx - ax, by - ay), middle = [(ax + bx) / 2 - ((by - ay) / long) * bend, (ay + by) / 2 + ((bx - ax) / long) * bend];
      return draw("path", { d: `M${ax} ${ay}Q${middle.map(Math.round).join(" ")} ${bx} ${by}`, class: kind, id: `line-${i}`, fill: "none" });
    }));
    this.#web.querySelectorAll(".node, .rumor").forEach((node) => node.remove());
    for (const { from, to, kind, text } of lines) {
      if (!text) continue;
      const rumor = document.createElement("p");
      rumor.className = `rumor of-${to} ${kind}`;
      rumor.textContent = `“${text}”`;
      this.#web.append(rumor);
    }
    for (const [key, { at: [x, y], name }] of Object.entries(PLACES)) {
      const { badge, notes } = places[key], known = badge !== "uncharted" || /west|east/.test(key), node = document.createElement("button");
      node.type = "button";
      node.className = `node ${badge}${notes.some((note) => this.#fresh.has(note.key)) ? " fresh" : ""}`;
      node.dataset.place = key;
      node.style.left = `${x}%`;
      node.style.top = `${y}%`;
      node.setAttribute("aria-pressed", key === this.#chosen);
      const emblem = draw("svg", { viewBox: "0 0 40 40", "aria-hidden": "true" });
      emblem.append(draw("path", { d: EMBLEMS[key] }));
      const label = document.createElement("span"), state = document.createElement("span");
      label.className = "place";
      label.textContent = known ? name : "?";
      if (!known) node.setAttribute("aria-label", "An island I have not been to: Uncharted");
      state.className = "badge";
      state.textContent = `${badge === "more" ? "✦ " : ""}${BADGES[badge]}`;
      node.append(emblem, label, state);
      node.addEventListener("click", () => {
        this.#chosen = key;
        for (const each of this.#web.querySelectorAll(".node")) each.setAttribute("aria-pressed", each === node);
        node.classList.remove("fresh");
        this.#write();
      });
      this.#web.append(node);
    }
    this.#write();
  }

  #write() {
    const { notes, badge } = this.#page.places[this.#chosen], { name } = PLACES[this.#chosen], heading = document.createElement("h3");
    heading.textContent = badge === "uncharted" && !/west|east/.test(this.#chosen) ? "Not on my chart yet" : name;
    const lines = notes.map(({ key, text }) => {
      const line = document.createElement("p");
      line.textContent = text;
      if (this.#fresh.has(key)) line.className = "fresh";
      return line;
    });
    if (!lines.length) {
      const line = document.createElement("p");
      line.textContent = badge === "veiled" ? "Golden fog, and something carved beneath it. Two Beacons would calm these waters: the two on either side."
        : badge === "sealed" ? "A dark tower on the Hearth, with a door of brass." : /west|east/.test(this.#chosen) ? "The fog has gone, and a cairn stands where it was. I should sail there and see."
        : "A shape in the mist. I should sail there and see.";
      lines.push(line);
    }
    this.#note.replaceChildren(heading, ...lines);
    if (this.#chosen !== "lighthouse" || !this.#page.dawn) return;
    const again = document.createElement("button");
    again.type = "button";
    again.textContent = "Read the Epilogue";
    again.addEventListener("click", () => this.onEpilogue?.());
    this.#note.append(again);
  }
}
