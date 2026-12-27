// A Sanctuary from within: one place on the map that many rooms share, drawn as a constellation on sunlit parchment. This lays the stars out and draws them, for
// however many there are. Which rooms those are, and what became of them, is told to it.

/** How many stars one page of sky holds. */
export const PAGE = 6;
/** The figure of each land, faint behind its rooms: its stars, and which of them are joined. In hundredths, from the top left, on a sky wider than high. */
const FIGURES = [
  { stars: [[13, 84], [13, 34], [27, 14], [38, 30], [50, 12], [62, 30], [73, 14], [87, 34], [87, 84]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8]] },
  { stars: [[4, 58], [50, 8], [27, 86], [73, 86], [96, 24], [97, 42], [96, 60]], lines: [[1, 2], [2, 3], [3, 1], [0, 2], [1, 4], [3, 6], [4, 5], [5, 6]] },
  { stars: [[50, 6], [50, 92], [32, 17], [11, 38], [22, 84], [68, 17], [89, 38], [78, 84]], lines: [[0, 2], [2, 3], [3, 4], [4, 1], [0, 5], [5, 6], [6, 7], [7, 1]] },
  { stars: [[4, 74], [16, 58], [30, 88], [44, 74], [57, 90], [72, 72], [90, 86], [84, 12], [92, 24], [80, 26]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [7, 8], [8, 9]] },
];
const FEW = [[], [[50, 45]], [[29, 50], [71, 38]], [[19, 47], [50, 31], [81, 47]]];
/** Where the rooms of a page stand, up to three on one path, and more on a path that winds back below itself. A tall sky has two such paths side by side. */
export function layOut(count, tall = false) {
  if (FEW[count]) return FEW[count].map(([x, y]) => (tall ? [y, x] : [x, y]));
  const first = Math.ceil(count / 2), along = (i, n) => (n === 1 ? 0.5 : i / (n - 1));
  return Array.from({ length: count }, (_, i) => {
    const back = i >= first, t = back ? 1 - along(i - first, count - first) : along(i, first);
    return tall ? [back ? 74 : 26, 11 + 65 * t] : [15 + 70 * t, (back ? 64 : 15) + 6 * Math.sin(t * Math.PI)];
  });
}

const SPARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.500l2.600 7.900L22.500 12l-7.900 2.600L12 22.500l-2.600-7.900L1.500 12l7.900-2.600z"/></svg>';
const make = (tag, className, text) => Object.assign(document.createElement(tag), { className, textContent: text ?? "" });

/** Fills the sky. `rooms` are { id, numeral, title, best, secret, claimed }: `best` is in how many moves its star was woken, if it was, and `secret` whether there is an
 *  Obelisk in it. `enter` is called with the id of the one that is chosen. Returns the buttons, in their order. */
export function drawConstellation(sky, { land, rooms, page = 0, enter }) {
  // A sky that is higher than it is wide is the same one turned on its side.
  const tall = sky.clientHeight > sky.clientWidth, set = ([x, y]) => (tall ? [y, x] : [x, y]);
  const shown = rooms.slice(page * PAGE, (page + 1) * PAGE), spots = layOut(shown.length, tall), { stars, lines } = FIGURES[land] ?? FIGURES[0], faint = stars.map(set);
  // Each room hangs by a thread on the nearest stars of the figure.
  const ties = shown.length > 3 ? [] : spots.flatMap((spot) => faint.map((star) => ({ star, far: Math.hypot(star[0] - spot[0], star[1] - spot[1]) })).sort((a, b) => a.far - b.far).slice(0, 2).map(({ star }) => [spot, star]));
  const line = (name, [a, b]) => `<path class="${name}" d="M${a.join(" ")}L${b.join(" ")}"/>`;
  const paths = [...lines.map(([a, b]) => line("faint", [faint[a], faint[b]])), ...ties.map((tie) => line("tie", tie)), ...spots.slice(1).map((spot, i) => line(shown[i].best && shown[i + 1].best ? "link lit" : "link", [spots[i], spot]))].join("");
  const speck = ([x, y], i) => `<i class="speck" style="left:${x}%;top:${y}%;--late:${(i * 0.7) % 3}s"></i>`;
  sky.classList.toggle("dense", shown.length > 3);
  sky.innerHTML = `<svg class="lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${paths}</svg>${faint.map(speck).join("")}`;
  return shown.map(({ id, numeral, title, best, secret, claimed }, i) => {
    const mystery = Boolean(best && secret && !claimed), button = make("button", `star ${best ? "awake" : "asleep"}${claimed ? " claimed" : ""}${mystery ? " mystery" : ""}`), ring = make("i", "ring");
    button.type = "button";
    button.style.left = `${spots[i][0]}%`;
    button.style.top = `${spots[i][1]}%`;
    ring.innerHTML = SPARK;
    const says = [best ? `Awake · ${best} ${best === 1 ? "move" : "moves"}` : "Asleep", ...(claimed ? ["Obelisk claimed"] : [])];
    button.append(ring, make("b", "", numeral), make("span", "", title), ...says.map((text, k) => make("small", k ? "gem" : "", text)));
    if (mystery) button.append(make("em", "", "✦ Uncharted Mystery"));
    button.setAttribute("aria-label", `Room ${numeral}, ${title}. ${says.join(". ")}${mystery ? ". Uncharted Mystery" : ""}`);
    button.addEventListener("click", () => enter(id));
    sky.append(button);
    return button;
  });
}
