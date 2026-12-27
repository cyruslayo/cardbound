// The masonry of a card: small pieces that the renderer repeats and joins into one mesh for each card. All of them stand on z = 0.
// Those for an edge run along x, with the way through towards +y. A piece whose colour is white takes the colour it is drawn in.
//
//   wall, pillar                        stone; the two sides of a card give it two colours
//   gate_posts, gate_arch, gate_chevron the Sky-Gate: what stands, the lintel that sinks, and the marker on it
//   door_posts, door_leaf               the Gilded Door; a leaf runs from its hinge at x = 0, and is the same from both sides
//   umbra_posts, umbra_leaf             the Umbral Door, in the same way
//   bridge_piers, bridge_deck           the Margin Bridge: its stone, and the span that lights up
//   portal_frame, portal_gems           the Looking-Glass: its silver, and the amethysts that glow
import { around, box, deliver, finish, lathe, loft, material, occludeApart, place, plate, reset } from "./lib/kit.js";

await reset(params);
const stone = material("Stone", "#d2cbc2", { rough: 0.88 }), cap = material("Capstone", "#ffffff", { rough: 0.7 });
const cast = material("Tinted metal", "#ffffff", { metal: 1, rough: 0.34 }), worn = material("Tinted dark metal", "#a89c8c", { metal: 1, rough: 0.5 });
const bronze = material("Bronze", "#8d6838", { metal: 1, rough: 0.42 }), brass = material("Brass", "#d2a044", { metal: 1, rough: 0.3 });
const pier = material("Pier stone", "#8c7a62", { rough: 0.86 });
const obsidian = material("Obsidian", "#1d1830", { rough: 0.16 }), silver = material("Silver", "#cdd4e4", { metal: 1, rough: 0.26 });
const moonstone = material("Moonstone", "#b9a6ff", { rough: 0.22, glow: 0.35 });
const amethyst = material("Amethyst", "#9a5cf4", { rough: 0.14, glow: 0.75 }), violet = material("Violet glass", "#7a45e0", { rough: 0.2, glow: 0.6 });

const flats = (count) => Math.PI / count; // Turns a lathe so that its flats, and not its corners, face along the axes.
const post = (profile, made, sides = 8) => place(lathe(profile, made, { sides, crease: 22 }), { turn: [0, 0, flats(sides)] });

// ---- Stone ----

/** A run of stone with the same section all along: [depth, height] points up the front, over the top and down the back. */
const course = (section, stations, made) => {
  const whole = [...section, ...[...section].reverse().map(([y, z]) => [-y, z])];
  return loft(stations.map(([x, slim = 0, low = 0]) => whole.map(([y, z]) => [x, y * (1 - slim), z - low])), made, { crease: 20 });
};
const wall = finish("wall", [
  // A bevelled foot and a dressed face, with one upright joint in it.
  course([[0.058, 0], [0.058, 0.03], [0.044, 0.05], [0.044, 0.186]], [[-0.5], [0.14, 0], [0.155, 0.05], [0.17, 0], [0.5]], stone),
  // Two capstones with a chiselled joint between them. The edges are worn a little unevenly.
  course([[0.044, 0.184], [0.056, 0.192], [0.056, 0.222], [0.04, 0.24]], [[-0.5], [-0.32, 0.03, 0.002], [-0.115, 0], [-0.095, 0.2, 0.014], [-0.075, 0], [0.22, 0.04, 0.003], [0.5]], cap),
]);
const pillar = finish("pillar", [
  post([[0.076, 0], [0.076, 0.034], [0.06, 0.054], [0.058, 0.196]], stone),
  post([[0.058, 0.196], [0.077, 0.212], [0.077, 0.24], [0.05, 0.262], [0, 0.274]], cap),
]);

// ---- The Sky-Gate ----

const pair = (x, make) => [-1, 1].map((side) => { const made = [make(side)].flat(); for (const ob of made) ob.location = [ob.location.x + side * x, ob.location.y, ob.location.z]; return made; });
const gatePosts = finish("gate_posts", pair(0.43, () => [
  post([[0.092, 0], [0.092, 0.03], [0.064, 0.055], [0.058, 0.235], [0.08, 0.255], [0.08, 0.285], [0.045, 0.3]], bronze),
  place(lathe([[0.034, 0.298], [0.05, 0.33], [0.03, 0.36], [0, 0.392]], brass, { sides: 6, crease: 20 }), {}),
]));
/** An outline of [across, up] points that stands on the floor, `thick` deep and centred. */
const upright = (outline, thick, made, bevel) => place(plate(outline, thick, made, { bevel }), { at: [0, thick / 2, 0], turn: [Math.PI / 2, 0, 0] });
const bow = Array.from({ length: 9 }, (_, i) => [-0.375 + (0.75 * i) / 8, 0.172 + 0.05 * Math.sin((Math.PI * i) / 8)]);
const gateArch = finish("gate_arch", [
  upright([[-0.375, 0.105], ...bow, [0.375, 0.105], [0.2, 0.132], [0, 0.142], [-0.2, 0.132]], 0.088, cast, 0.01),
  [-0.24, -0.08, 0.08, 0.24].map((x) => place(box([0.03, 0.036, 0.132], worn), { at: [x, 0, 0.066] })),
  place(box([0.84, 0.062, 0.022], worn), { at: [0, 0, 0.03] }),
  // A keystone, which carries the marker.
  upright([[-0.05, 0.124], [0.05, 0.124], [0.07, 0.236], [-0.07, 0.236]], 0.112, cast, 0.008),
]);
const chevron = finish("gate_chevron", [
  // A ridge runs along both arms, so that one side of each always catches the light.
  loft([[[-0.21, -0.215, 0], [-0.21, -0.1, 0]], [[-0.198, -0.196, 0.036], [-0.198, -0.11, 0.036]], [[0, 0.004, 0.036], [0, 0.118, 0.036]]].map((row) => row), cast, { crease: 10 }),
].slice(1).concat([-1, 1].flatMap((side) => {
  const rib = (t) => { const x = side * 0.21 * (1 - t), y = -0.215 + 0.23 * t; return [[x, y, 0], [x, y + 0.012, 0.034], [x, y + 0.058, 0.056], [x, y + 0.104, 0.034], [x, y + 0.116, 0]]; };
  return [loft([rib(0), rib(0.5), rib(1)], cast, { crease: 12 }), loft([rib(0), [0, 1, 2, 3, 4].map(() => [side * 0.222, -0.157, 0])], cast, { crease: 12 })];
})));

// ---- The Gilded Door ----

const doorPosts = finish("door_posts", pair(0.45, (side) => [
  place(box([0.1, 0.23, 0.29], pier, { bevel: 0.016 }), { at: [0, 0, 0.145] }),
  place(box([0.12, 0.25, 0.03], brass, { bevel: 0.008 }), { at: [0, 0, 0.292] }),
  place(box([0.03, 0.17, 0.2], brass, { bevel: 0 }), { at: [-side * 0.052, 0, 0.12] }),
]));
const rivet = (x, y, z, up) => place(lathe([[0.017, 0], [0.01, 0.012], [0, 0.013]], cast, { sides: 4, crease: 10 }), { at: [x, y, z], turn: [up ? 0 : y > 0 ? -Math.PI / 2 : Math.PI / 2, 0, 0] });
const leaf = finish("door_leaf", [
  place(box([0.4, 0.11, 0.25], worn, { bevel: 0.012 }), { at: [0.216, 0, 0.125] }),
  // Two straps that go right round it, and a stile where the pair meets.
  [0.075, 0.195].map((z) => place(box([0.405, 0.142, 0.036], cast), { at: [0.2175, 0, z] })),
  place(box([0.044, 0.15, 0.268], cast, { bevel: 0.01 }), { at: [0.4, 0, 0.134] }),
  [0.1, 0.27].flatMap((x) => [1, -1].flatMap((way) => [0.075, 0.195].map((z) => rivet(x, way * 0.071, z)))),
  [0.1, 0.27].map((x) => rivet(x, 0, 0.25, true)),
]);

// ---- The Umbral Door ----

const umbraPosts = finish("umbra_posts", pair(0.42, () => [
  post([[0.11, 0], [0.11, 0.026], [0.09, 0.042]], silver, 6),
  post([[0.09, 0.04], [0.076, 0.33]], obsidian, 6),
  post([[0.076, 0.33], [0.102, 0.35], [0.102, 0.378], [0.05, 0.4]], silver, 6),
  place(lathe([[0.044, 0.396], [0.052, 0.436], [0, 0.53]], moonstone, { sides: 6, crease: 10 }), {}),
]));
/** A thin moon, open to +x, as [across, up]. */
const crescent = (size, steps = 7) => {
  const arc = (x, r, from, to) => Array.from({ length: steps + 1 }, (_, i) => { const a = from + ((to - from) * i) / steps; return [x + Math.cos(a) * r, Math.sin(a) * r]; });
  return [arc(0, size, Math.PI * 0.3, Math.PI * 1.7), arc(size * 0.44, size * 0.83, Math.PI * 0.44, Math.PI * 1.56)];
};
const moon = (way) => {
  // In quads, as an outline this shape would be filled in as a "D". It bulges along its middle.
  const [outer, inner] = crescent(0.092), at = ([x, z], y) => [x + 0.2, way * y, z + 0.18];
  const rows = [outer.map((p) => at(p, 0.058)), outer.map(([x, z], i) => at([(x + inner[i][0]) / 2, (z + inner[i][1]) / 2], i % 7 ? 0.078 : 0.058)), inner.map((p) => at(p, 0.058))];
  return loft(rows, moonstone, { crease: 10 });
};
const umbraLeaf = finish("umbra_leaf", [
  place(box([0.385, 0.116, 0.33], obsidian, { bevel: 0.018 }), { at: [0.2, 0, 0.165] }),
  [0.03, 0.318].map((z) => place(box([0.39, 0.142, 0.026], silver), { at: [0.2, 0, z] })),
  place(box([0.026, 0.146, 0.345], silver, { bevel: 0.006 }), { at: [0.39, 0, 0.1725] }),
  moon(1), moon(-1),
  place(lathe([[0.034, 0], [0.034, 0.012], [0, 0.034]], moonstone, { sides: 4, crease: 10 }), { at: [0.2, 0, 0.33] }),
]);

// ---- The Margin Bridge. It runs out over the edge of the card, from y = -0.07 to y = 0.375. ----

const bridgePiers = finish("bridge_piers", pair(0.375, () => [
  place(box([0.12, 0.17, 0.2], pier, { bevel: 0.016 }), { at: [0, -0.012, 0.1] }),
  place(box([0.142, 0.192, 0.034], pier, { bevel: 0.01 }), { at: [0, -0.012, 0.21] }),
  place(lathe([[0.05, 0.226], [0.054, 0.25], [0.034, 0.27], [0.042, 0.296], [0, 0.33]], brass, { sides: 6, crease: 20 }), { at: [0, -0.012, 0] }),
]));
const rail = (side) => {
  // Seen from the side, an arch with a flat foot.
  const top = Array.from({ length: 7 }, (_, i) => [0.045 + 0.33 * (i / 6), 0.1 + 0.115 * Math.sin((Math.PI * (i + 0.6)) / 7.2)]);
  const ob = plate([[0.045, 0.02], [0.13, 0.02], [0.21, 0.085], [0.29, 0.02], [0.375, 0.02], ...[...top].reverse()], 0.05, cast, { bevel: 0.007 });
  return place(ob, { at: [side * 0.345 - 0.025, 0, 0], turn: [Math.PI / 2, 0, Math.PI / 2] });
};
const bridgeDeck = finish("bridge_deck", [
  rail(-1), rail(1),
  Array.from({ length: 5 }, (_, i) => place(box([0.62, 0.066, 0.034], worn), { at: [0, 0.008 + i * 0.0825, 0.022] })),
]);

// ---- The Looking-Glass. Its opening has a radius of 0.36, corner to middle. ----

const HOLE = 0.36, eight = (profile, made) => place(lathe(profile, made, { sides: 8, crease: 20 }), { turn: [0, 0, flats(8)] });
const portalFrame = finish("portal_frame", [
  eight([[HOLE + 0.03, 0], [0.486, 0], [0.486, 0.02], [0.468, 0.036], [0.452, 0.036], [0.444, 0.05], [0.41, 0.056], [HOLE + 0.03, 0.044], [HOLE + 0.03, 0]], silver),
  // A claw at each corner, and a carved leaf on each side.
  around(8, () => place(lathe([[0.05, 0.03], [0.046, 0.058], [0.034, 0.062]], silver, { sides: 5, crease: 15 }), { at: [0.436, 0, 0] }), flats(8)),
  around(8, () => place(lathe([[0.052, 0], [0, 0.017]], silver, { sides: 4, crease: 5 }), { at: [0.402, 0, 0.05], size: [0.42, 1.25, 1] })),
]);
const portalGems = finish("portal_gems", [
  eight([[HOLE + 0.031, 0.006], [HOLE + 0.031, 0.05], [HOLE + 0.018, 0.06], [HOLE, 0.046], [HOLE, 0.006]], violet),
  around(8, () => place(lathe([[0.035, 0.052], [0.03, 0.074], [0.014, 0.088], [0, 0.088]], amethyst, { sides: 6, crease: 8 }), { at: [0.436, 0, 0] }), flats(8)),
]);

const kit = [wall, pillar, gatePosts, gateArch, chevron, doorPosts, leaf, umbraPosts, umbraLeaf, bridgePiers, bridgeDeck, portalFrame, portalGems];
occludeApart(kit, { reach: 0.16, strength: 0.8 });
return await deliver(kit, { ...params, look: [2.4, -1.6, 0.1], far: 5.4, apart: 1.6 });
