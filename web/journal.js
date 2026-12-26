// The Cartographer's Journal: what the player has found out so far, as a web of places and one or two lines on each. It holds
// no facts of its own. Everything in it follows from the progress it is given.

/** The places, where each lies on the page (in hundredths), and what they are called. */
export const PLACES = {
  hearth: { at: [50, 41], name: "Hearth Sanctuary" },
  spire: { at: [50, 7], name: "The Skyward Spire" },
  belfry: { at: [15, 41], name: "The Amber Belfry" },
  lock: { at: [85, 52], name: "The Drowned Lock" },
  lighthouse: { at: [81, 15], name: "The Sunken Lighthouse" },
  south: { at: [50, 75], name: "Uncharted South & Confluence Waters" },
};
const HEARTH = 0, SPIRE = 1, BELFRY = 2, LOCK = 3;
export const BADGES = { uncharted: "Uncharted", visited: "Visited", lit: "Beacon Lit", more: "More to Explore Here", charted: "Charted" };

/** Everything the journal says, given `{ visited, lit, awake }`: a badge and notes for each place, and the lines between them. */
export function readJournal({ visited, lit, awake }) {
  const all = [0, 1, 2, 3].every((id) => lit[id]);
  const place = (id, notes) => ({ badge: lit[id] ? "lit" : visited[id] ? "visited" : "uncharted", notes: notes.filter(([when]) => when).map(([, key, text]) => ({ key, text })) });
  const places = {
    hearth: place(HEARTH, [
      [visited[HEARTH], "hearth.seen", "Turn the paper, and what was shut stands open. A violet door hums in the corner, and nothing I turn makes it mine."],
      [lit[HEARTH], "hearth.lit", "The harbour lamps burn again. Yet the door still hums, and there is an old stone behind it."],
      [lit[HEARTH] && lit[BELFRY] && !awake, "hearth.shadow", "I have a shadow here, too."],
      [awake, "hearth.awake", "I stood in the lantern's way, and the moonstone let me by. The obelisk was cold, and then it was not."],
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
      [lit[LOCK], "lock.lit", "I can not call the boat. I can only turn the sea beneath it."],
    ]),
    lighthouse: { badge: awake ? "charted" : visited[HEARTH] ? "visited" : "uncharted", notes: [
      [visited[HEARTH] && !awake, "lighthouse.dark", "It has stood dark since before my charts. No Beacon I light reaches its lamp."],
      [awake, "lighthouse.awake", "It turns! There is gold in the water where the beam goes by, out where I have drawn nothing."],
    ].filter(([when]) => when).map(([, key, text]) => ({ key, text })) },
    south: { badge: "uncharted", notes: [
      [lit.some(Boolean), "south.fog", "Something sleeps under a bronze ring in the south, and the waters between the islands stir. The fog will not let me by yet."],
      [awake && all, "south.gold", "The beam goes into the fog, and does not come out again. That is where I will go next."],
    ].filter(([when]) => when).map(([, key, text]) => ({ key, text })) },
  };
  if (awake) places.hearth.badge = "charted";
  else if (lit[HEARTH]) places.hearth.badge = "more";
  // Every island hangs on the Hearth by a lane. The dotted ones are sightlines: something seen here explains something there.
  const lines = [["hearth", "spire", "lane", visited[SPIRE]], ["hearth", "belfry", "lane", visited[BELFRY]], ["hearth", "lock", "lane", visited[LOCK]], ["hearth", "south", "fog", true]]
    .map(([from, to, kind, inked]) => ({ from, to, kind: inked ? kind : "fog" }));
  if (lit[BELFRY] && visited[HEARTH]) lines.push({ from: "belfry", to: "hearth", kind: "sight", text: "Shadows unlatch moonstone doors" });
  if (visited[HEARTH]) lines.push({ from: "hearth", to: "lighthouse", kind: awake ? "gold" : "sight", text: awake ? "" : "What would wake it?" });
  return { places, lines };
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
  lighthouse: "M14 34 17 14h6l3 20zM15 14h10M17 14V9h6v5M16 9l4-5 4 5M27 10l8-3M27 13l8 2M13 10 5 7M13 13l-8 2",
  south: "M4 14c4-4 8 4 12 0s8 4 12 0 6 2 8 0M4 22c4-4 8 4 12 0s8 4 12 0 6 2 8 0M4 30c4-4 8 4 12 0s8 4 12 0 6 2 8 0",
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
    this.#lines.replaceChildren(...lines.flatMap(({ from, to, kind, text }, i) => {
      const [[ax, ay], [bx, by]] = [from, to].map((key) => PLACES[key].at.map((n) => n * 10));
      // Sightlines bow away from the lanes they run beside.
      const bend = kind === "sight" || kind === "gold" ? (from === "belfry" ? 190 : 50) : 14, long = Math.hypot(bx - ax, by - ay), middle = [(ax + bx) / 2 - ((by - ay) / long) * bend, (ay + by) / 2 + ((bx - ax) / long) * bend];
      const path = draw("path", { d: `M${ax} ${ay}Q${middle.map(Math.round).join(" ")} ${bx} ${by}`, class: kind, id: `line-${i}`, fill: "none" });
      return [path];
    }));
    this.#web.querySelectorAll(".node, .rumor").forEach((node) => node.remove());
    for (const { from, to, text } of lines) {
      if (!text) continue;
      const rumor = document.createElement("p");
      rumor.className = `rumor ${from}-${to}`;
      rumor.textContent = `“${text}”`;
      this.#web.append(rumor);
    }
    for (const [key, { at: [x, y], name }] of Object.entries(PLACES)) {
      const { badge, notes } = places[key], known = notes.length > 0 || badge !== "uncharted", node = document.createElement("button");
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
      label.textContent = known || key === "south" ? name : "?";
      if (!known && key !== "south") node.setAttribute("aria-label", "An island I have not been to: Uncharted");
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
    heading.textContent = notes.length || badge !== "uncharted" || this.#chosen === "south" ? name : "Not on my chart yet";
    const lines = notes.map(({ key, text }) => {
      const line = document.createElement("p");
      line.textContent = text;
      if (this.#fresh.has(key)) line.className = "fresh";
      return line;
    });
    if (!lines.length) {
      const line = document.createElement("p");
      line.textContent = this.#chosen === "south" ? "Fog, and under it a light that is not the moon's." : "A shape in the mist. I should sail there and see.";
      lines.push(line);
    }
    this.#note.replaceChildren(heading, ...lines);
  }
}
