// The palette of the Studio, tool by tool: what each is called, what it puts down, and a small picture of it.

const picture = (inner) => `<svg viewBox="0 0 32 32" aria-hidden="true">${inner}</svg>`;
const slab = (top, side) => `<path d="M16 7l13 7-13 7L3 14z" fill="${top}"/><path d="M3 14l13 7v5L3 19z" fill="${side}"/><path d="M29 14l-13 7v5l13-7z" fill="${side}" opacity=".78"/>`;
const STONE = slab("#efe2c4", "#c9b58a"), SEA = slab("#35b8df", "#1a74b4");
const block = (top, left, right) => `<path d="M16 3l11 6-11 6L5 9z" fill="${top}"/><path d="M5 9l11 6v14L5 23z" fill="${left}"/><path d="M27 9l-11 6v14l11-6z" fill="${right}"/>`;
const current = (turned) => picture(`${SEA}<g transform="translate(16 14) scale(1.25 .8) rotate(45) rotate(${turned})"><path d="M0-7L6 0H2.300v7h-4.600V0H-6z" fill="#fff"/></g>`);
const gate = (post, bars) => picture(`${STONE}<path d="M7 5h3v17H7zM22 5h3v17h-3zM6 4h20v3H6z" fill="${post}"/>${bars}`);
const lamp = (colour) => picture(`<path d="M16 16h15" stroke="${colour}" stroke-width="4" opacity=".55"/><rect x="4" y="9" width="15" height="14" rx="3" fill="#6b3a1e"/><rect x="6" y="11" width="9" height="10" rx="2" fill="#a8622f"/><circle cx="18" cy="16" r="5" fill="${colour}" stroke="#fff" stroke-width="1.500"/>`);
const person = (cloak, trim) => picture(`<ellipse cx="16" cy="27" rx="9" ry="3" fill="#23344f" opacity=".2"/><path d="M16 11c5 0 7 7 8 15H8c1-8 3-15 8-15z" fill="${cloak}"/><circle cx="16" cy="9" r="4.500" fill="${trim}"/>`);
const leaning = (from, to) => picture(`${STONE}<path d="M${from} 22L${to} 6" stroke="#8a5a1c" stroke-width="6" stroke-linecap="round"/><path d="M${from} 22L${to} 6" stroke="#dff1ff" stroke-width="3" stroke-linecap="round"/>`);
const standing = (across, frame, glass) => picture(across
  ? `<rect x="3" y="7" width="26" height="17" rx="2" fill="${frame}"/><rect x="6" y="10" width="20" height="11" fill="${glass}"/><path d="M9 19l7-8M14 20l6-7" stroke="#fff" stroke-width="1.500" opacity=".8"/>`
  : `<path d="M13 4l7 3v22l-7-3z" fill="${frame}"/><path d="M14.500 7.500l4 1.700v16l-4-1.700z" fill="${glass}"/>`);

export const FLOORS = [
  [1, "Floor", picture(STONE)], [2, "Wall", picture(block("#fbf3dd", "#d9c69a", "#bfa871"))], [3, "Pillar", picture(`${STONE}<path d="M11 5h10v13H11z" fill="#3b3c5c"/><ellipse cx="16" cy="18" rx="5" ry="2.500" fill="#2a2b47"/><ellipse cx="16" cy="5" rx="5" ry="2.500" fill="#6a6b90"/>`)], [0, "Void", picture(`<path d="M16 8l12 7-12 7-12-7z" fill="none" stroke="#7f8ea6" stroke-width="1.600" stroke-dasharray="3 3"/>`)],
  [11, "Water", picture(`${SEA}<path d="M9 14q3-2 6 0t6 0" stroke="#fff" stroke-width="1.400" fill="none"/>`)], [8, "Mist", picture(`${STONE}<g fill="#fff" stroke="#b9c2dc" stroke-width=".8"><circle cx="11" cy="13" r="5"/><circle cx="20" cy="13" r="5.500"/><circle cx="16" cy="9" r="5"/></g>`)], [5, "Plate", picture(`${STONE}<ellipse cx="16" cy="14" rx="7" ry="3.800" fill="#d9a032" stroke="#8c5f10"/>`)], [4, "Exit", picture(`${slab("#2a3f78", "#1d2b52")}<path d="M16 9l1.600 3.800L24 14l-6.400 1.200L16 19l-1.600-3.800L8 14l6.400-1.200z" fill="#ffd257"/>`)], [16, "Obelisk", picture(`${slab("#54497a", "#383052")}<path d="M16 1l3.500 5-1 12h-5l-1-12z" fill="#9a58ee"/><path d="M16 1l3.500 5-1 12H16z" fill="#6f35c0"/><path d="M12 17h8l1.500 3h-11z" fill="#eab94f"/>`)],
  [12, "Current N", current(0)], [13, "Current E", current(90)], [14, "Current S", current(180)], [15, "Current W", current(270)],
  [6, "Gilded Gate", gate("#e2cfa0", `<path d="M10 7h6v15h-6zM16.500 7H22v15h-5.500z" fill="#e9b13b" stroke="#96690f" stroke-width=".8"/>`)], [7, "Crimson Gate", gate("#8b4a30", `<path d="M12 7v15M16 7v15M20 7v15" stroke="#e0323a" stroke-width="2"/>`)], [9, "Shadow Seal", picture(`${STONE}<ellipse cx="16" cy="14" rx="7" ry="3.800" fill="#4b3a78"/><path d="M13 12.500a4 2.200 0 1 0 5 3 5 2.600 0 0 1-5-3z" fill="#e9defa"/>`)], [10, "Umbral Door", gate("#5b4a86", `<path d="M10 7h6v15h-6zM16.500 7H22v15h-5.500z" fill="#6d55a8" stroke="#2f2154" stroke-width=".8"/>`)],
];
export const LANDS = ["Paper Citadel", "Prism Canyons", "Mirror Archipelago", "Tiderunner Shoals"];
export const THINGS = [
  [{ kind: 0 }, "Carto­grapher", person("#c2362b", "#e0a43a")], [{ kind: 1 }, "Iron Mason", person("#566173", "#d9601a")], [{ kind: 2 }, "Glass Wraith", person("#8fe0ea", "#d8fbff")], [null, "Remove", picture(`<path d="M9 9l14 14M23 9L9 23" stroke="#b03a2c" stroke-width="3" stroke-linecap="round"/>`)],
  [{ kind: 3 }, "Push Block", picture(block("#f7edd0", "#dcc48c", "#b9964f"))], [{ kind: 11 }, "Gold Boulder", picture(`<path d="M7 20l2-9 7-4 8 4 2 9-5 6H11z" fill="#8f98a6"/><path d="M9 11l7-4 8 4-7 4z" fill="#8fbf3f"/><path d="M8 17l9 3 8-4" stroke="#e8b53a" stroke-width="2" fill="none"/>`)], [{ kind: 12 }, "Raft", picture(`${SEA}<path d="M16 8l9 5-9 5-9-5z" fill="#b9773b"/><path d="M12 10.300l9 5M9.500 11.700l9 5" stroke="#7b4a1e" stroke-width="1.200"/>`)], [{ kind: 4 }, "Mirror /", leaning(10, 22)],
  [{ kind: 6, colour: 0 }, "Gold", lamp("#ffb42e")], [{ kind: 6, colour: 1 }, "Emerald", lamp("#1fc96a")], [{ kind: 6, colour: 2 }, "Violet", lamp("#8a4df0")], [{ kind: 6, colour: 3 }, "Crimson", lamp("#ee2b3a")],
  [{ kind: 5 }, "Mirror \\", leaning(22, 10)], [{ kind: 7 }, "Standing |", standing(false, "#b98a35", "#cfe8f8")], [{ kind: 8 }, "Standing —", standing(true, "#b98a35", "#cfe8f8")], [{ kind: 9 }, "Echo |", standing(false, "#6d4aa8", "#d9c2fa")], [{ kind: 10 }, "Echo —", standing(true, "#6d4aa8", "#d9c2fa")],
];
