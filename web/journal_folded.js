// The Cartographer's Journal of the Folded Atlas: what the Resonant Conches have said, and a web of where they were found. It holds no facts of
// its own beside the letters themselves: which of them have been heard is told to it.

/** What each conch says, by its voice: from Master Orin, who drew the first Atlas, to Vesper, who carries his compass. */
export const LETTERS = [
  { name: "The Compass Spire", place: "Where every road begins", at: [50, 50],
    text: "Vesper, if the shell still sings, then the Spire still stands. Four lands were dying apart, so I sewed them edge to edge and round again, until no realm had a border left to bleed from. Walk far enough in any direction and you will come up behind yourself." },
  { name: "The Paper Citadel", place: "Among the northern walls", at: [50, 17],
    text: "The masons here fold their streets away at night. One of them would not leave his post, and so I bound what was left of him in iron, and he thanked me for the weight." },
  { name: "The Prism Canyons", place: "Under the red rock of the west", at: [19, 44],
    text: "Light is the only traveller who never asked me where the map ends. Aim it west, Vesper, and wait in the east." },
  { name: "The Mirror Archipelago", place: "In the sanctuary behind the glass", at: [80, 60],
    text: "She stepped into the mirror to look for the far shore, and only the glass came back. The Wraith is not her ghost. It is the part of her that is still crossing." },
  { name: "The Tiderunner Shoals", place: "On the spit where the south meets the north", at: [38, 83],
    text: "The sea was the hardest to hem. Every tide here is owed to another shore, and the Echoes are only the water remembering who stood in it last." },
  { name: "The Northwest Seam", place: "Beside the golden thread", at: [22, 20],
    text: "Put your ear to the stitching. That hum is all four lands breathing in turn, and I can no longer tell which of them is me." },
  { name: "The Antipode", place: "Where all four corners are one place", at: [88, 91],
    text: "You have come as far from the Spire as the world allows, and any step you take now is a step home. Here I tied the Zero Seam, with my own name for a thread. Do not cut it, Vesper. Finish the hem." },
  { name: "The Northern Stitch", place: "On an island that no road leads to", at: [37, 7],
    text: "So you came by the southern sea. I sewed north to south with the same thread, and left this stone where only a stranger to edges would ever land. The Sanctuaries keep others like it." },
  { name: "The Zero Seam", place: "Where the four bound laws hold on their own", at: [64, 92],
    text: "I felt the last knot go, and held my breath, and nothing drifted. I tied them, Vesper, and I never asked. It holds without them. It always would have." },
  { name: "The Reverse West Island", place: "Behind the light eyelet, on the underside of the Atlas", at: [18, 56],
    text: "If you pushed the beam through the page, Vesper, then you know both sides are the same paper. Keep going. Even the knots want loosening." },
  { name: "The Green Canal", place: "Beside the counterweight pin, under the Prism Canyons", at: [72, 64],
    text: "A stone pressed on the sunlit rim raises brass in the dark canal below. Orin built the Atlas to listen to its own weight." },
  { name: "The Sunken Seam", place: "Off the last causeway, south of the Loosed River", at: [57, 73],
    text: "I hemmed this seam twice below the waterline, one crease over the other, and the tide kept count when I did not. Lift them in the order they were laid, Vesper, last one first. The sea forgives most things. It does not forgive haste." },
];

/** What a room or a shell has taught, and the room where it was already wanted: `from` and `to` are the numbers of rooms, and `voice` that of a shell. The words name the
 *  law, and never a way through. */
export const SIGHTS = [
  { from: 25, to: 20, law: "The Late Echo", note: "An Echo that is held back stays out of step for good." },
  { from: 26, to: 21, law: "The Living Shore", note: "Over open water, the Wraith is a shore to all that floats." },
  { from: 27, to: 22, law: "The Second Skip", note: "What has sunk can still be sent on, by hands that are heavy enough." },
  { from: 28, to: 23, law: "Live Cargo", note: "At the brink violet light throws anything, even a lamp that burns." },
  { from: 29, to: 24, law: "The Blank Page", note: "Paper with nothing on it still covers whatever it comes down on." },
  { voice: 7, to: 21, law: "The Endless Water", note: "The sea has no edge either. South of the last shore lies the first." },
];
/** Where a cell of the world lies on the compass. */
export const onCompass = ({ col, row }, { width, height }) => [12 + 76 * col / (width - 1), 16 + 68 * row / (height - 1)];

const NEAR = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 5], [2, 5], [5, 6], [4, 6], [3, 6], [1, 7], [4, 7], [6, 8], [2, 9], [9, 10], [10, 11]];

/** The compass and its web: a node for every shell that was heard, a thread between two that are neighbours, and a rumour of the rest. */
function web(heard, fresh, sights, fullSights = false) {
  const at = (i) => LETTERS[i].at, on = (i) => heard.has(i);
  const rays = Array.from({ length: 32 }, (_, i) => { const a = Math.PI * i / 16, long = i % 8 === 0 ? 45 : i % 4 === 0 ? 41 : 38; return `<path d="M${50 + Math.sin(a) * 34} ${50 - Math.cos(a) * 34}L${50 + Math.sin(a) * long} ${50 - Math.cos(a) * long}"/>`; }).join("");
  const rose = Array.from({ length: 8 }, (_, i) => `<path transform="rotate(${i * 45} 50 50)" d="M50 ${i % 2 ? 33 : 23}L${i % 2 ? 52.2 : 53} 47L50 50L${i % 2 ? 47.8 : 47} 47Z" class="${i % 2 ? "minor" : "major"}"/>`).join("");
  const threads = NEAR.filter(([a, b]) => on(a) || on(b)).map(([a, b]) => {
    const [[x, y], [u, v]] = [at(a), at(b)], bend = 0.10, both = on(a) && on(b);
    return `<path class="${both ? "thread" : "rumour"}" d="M${x} ${y}Q${(x + u) / 2 + (v - y) * bend} ${(y + v) / 2 - (u - x) * bend} ${u} ${v}"/>`;
  }).join("");
  const nodes = LETTERS.map((_, i) => {
    const [x, y] = at(i);
    return on(i) ? `<g class="node${fresh.has(i) ? " fresh" : ""}"><circle cx="${x}" cy="${y}" r="4.6"/><path transform="translate(${x} ${y}) scale(.21)" d="M-13 5c-3-12 6-20 15-18 9 2 12 12 6 17-5 4-12 1-11-5 1-4 7-4 7 0M-13 5c6 8 18 9 26 1"/></g>` : `<circle class="unheard" cx="${x}" cy="${y}" r="1.5"/>`;
  }).join("");
  // A sightline runs from what taught a law to where that law was wanted. Until its Obelisk is claimed (or fullSights is toggled on),
  // draw only the origin dot and a short directional stub of the golden Bezier so discovery remains mysterious.
  const pin = (v) => Math.max(6, Math.min(94, v));
  const stub = (x, y, p, q, u, v, t = 0.28) => {
    const cp1x = x + (p - x) * t, cp1y = y + (q - y) * t;
    const p1x = p + (u - p) * t, p1y = q + (v - q) * t;
    const ex = cp1x + (p1x - cp1x) * t, ey = cp1y + (p1y - cp1y) * t;
    return `M${x} ${y}Q${cp1x.toFixed(2)} ${cp1y.toFixed(2)} ${ex.toFixed(2)} ${ey.toFixed(2)}`;
  };
  const lines = sights.filter(({ from, to }) => Array.isArray(from) && Array.isArray(to) && Number.isFinite(from[0]) && Number.isFinite(from[1]) && Number.isFinite(to[0]) && Number.isFinite(to[1])).map(({ from: [fx, fy], to: [tx, ty], fresh: is, claimed }, i) => {
    const [x, y, u, v] = [pin(fx), pin(fy), pin(tx), pin(ty)];
    const bend = [0.16, -0.16, 0.3, -0.3][i % 4], [p, q] = [(x + u) / 2 + (v - y) * bend, (y + v) / 2 - (u - x) * bend];
    if (claimed || fullSights) {
      return `<path class="insight${is ? " fresh" : ""}" pathLength="1" d="M${x} ${y}Q${p} ${q} ${u} ${v}"/><circle class="lesson" cx="${x}" cy="${y}" r="1.500"/><path class="${claimed ? "goal claimed" : "goal"}" transform="translate(${u} ${v})" d="M0-3.600L2.100 0 0 3.600-2.100 0Z"/>`;
    }
    return `<path class="insight stub${is ? " fresh" : ""}" pathLength="1" d="${stub(x, y, p, q, u, v)}"/><circle class="lesson" cx="${x}" cy="${y}" r="1.500"/>`;
  }).join("");
  return `<svg class="web" viewBox="0 0 100 100" role="img" aria-label="A compass rose, with a thread between the shells that you have heard"><g class="rose"><circle cx="50" cy="50" r="34"/><circle cx="50" cy="50" r="36.500"/>${rays}${rose}<text x="50" y="10.500">N</text><text x="93" y="51.500">E</text><text x="50" y="95">S</text><text x="7" y="51.500">W</text></g>${threads}${lines}${nodes}</svg>`;
}

/** Fills the page. `heard` are the voices in the order in which they were heard, and `fresh` those that are new since the journal was last open.
 *  `sights` are the lines that were inked: { from, to, law, note, lesson, goal, claimed, fresh }, with the first two as places on the compass. */
export function fillJournal(page, heard, fresh, sights = [], fullSights = false) {
  const known = new Set(heard), added = new Set(fresh), list = document.createElement("ol");
  for (const voice of heard) {
    const { name, place, text } = LETTERS[voice], item = document.createElement("li"), add = (tag, words) => item.append(Object.assign(document.createElement(tag), { textContent: words }));
    if (added.has(voice)) item.className = "fresh";
    add("h3", name);
    add("p", `“${text}”`);
    add("small", place);
    list.append(item);
  }
  if (sights.length) list.append(Object.assign(document.createElement("li"), { className: "part", textContent: "Sightlines" }));
  for (const { law, note, lesson, goal, claimed, fresh: is, finale } of sights) {
    const item = document.createElement("li"), add = (tag, words) => item.append(Object.assign(document.createElement(tag), { textContent: words }));
    item.className = `sight${is ? " fresh" : ""}${claimed ? " claimed" : ""}${finale ? " finale" : ""}`;
    add("h3", law);
    add("p", note);
    add("small", finale ? `${lesson} · ${goal}` : (claimed || fullSights) ? `${lesson}  →  ${goal}${claimed ? " · claimed" : ""}` : `${lesson}`);
    list.append(item);
  }
  if (!heard.length && !sights.length) list.append(Object.assign(document.createElement("li"), { className: "blank", textContent: "Nothing yet. They say that there are shells in this world that have kept a voice." }));
  page.innerHTML = web(known, added, sights, fullSights);
  page.append(list);
}
