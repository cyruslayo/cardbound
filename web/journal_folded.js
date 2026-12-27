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
];

const NEAR = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 5], [2, 5], [5, 6], [4, 6], [3, 6]];

/** The compass and its web: a node for every shell that was heard, a thread between two that are neighbours, and a rumour of the rest. */
function web(heard, fresh) {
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
  return `<svg class="web" viewBox="0 0 100 100" role="img" aria-label="A compass rose, with a thread between the shells that you have heard"><g class="rose"><circle cx="50" cy="50" r="34"/><circle cx="50" cy="50" r="36.500"/>${rays}${rose}<text x="50" y="10.500">N</text><text x="93" y="51.500">E</text><text x="50" y="95">S</text><text x="7" y="51.500">W</text></g>${threads}${nodes}</svg>`;
}

/** Fills the page. `heard` are the voices in the order in which they were heard, and `fresh` those that are new since the journal was last open. */
export function fillJournal(page, heard, fresh) {
  const known = new Set(heard), added = new Set(fresh), list = document.createElement("ol");
  for (const voice of heard) {
    const { name, place, text } = LETTERS[voice], item = document.createElement("li"), add = (tag, words) => item.append(Object.assign(document.createElement(tag), { textContent: words }));
    if (added.has(voice)) item.className = "fresh";
    add("h3", name);
    add("p", `“${text}”`);
    add("small", place);
    list.append(item);
  }
  if (!heard.length) list.append(Object.assign(document.createElement("li"), { className: "blank", textContent: "Nothing yet. They say that there are shells in this world that have kept a voice." }));
  page.innerHTML = web(known, added);
  page.append(list);
}
