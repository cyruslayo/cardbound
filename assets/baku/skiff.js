// The Weathered Oak Skiff. Its bow points to +x (the way of the tide), and its keel rests on z = 0. It floats 0.045 deep.
// The Cartographer's plinth, at the size it has aboard, needs a clear circle of 0.215 on the floor boards at z = 0.091.
import { box, clamp, curve, deliver, finish, lathe, loft, material, mix, occlude, place, reset, together, torus, tube } from "./lib/kit.js";

await reset(params);
const oak = material("Weathered oak", "#8a5a30", { rough: 0.75 });
const pale = material("Sun-bleached oak", "#b5824a", { rough: 0.8 });
const dark = material("Tarred oak", "#5a3419", { rough: 0.65 });
const brass = material("Brass", "#cf9638", { metal: 1, rough: 0.35 });
const flame = material("Lantern glass", "#ffa53c", { rough: 0.3, glow: 1.4 });

// The hull at `t`, from stern (-1) to bow (1).
const LONG = 0.435;
const hull = (t) => {
  const a = Math.abs(t);
  return {
    // The stern is fuller than the prow.
    half: 0.282 * (1 - a ** (t > 0 ? 2.5 : 3.4)) ** 0.78 + 0.012,
    rail: 0.178 + 0.12 * a ** 2.8 + (t > 0 ? 0.045 * t ** 4 : 0),
    keel: 0.1 * a ** 3.6,
    x: (z, rail) => t * LONG + Math.sign(t) * 0.03 * a ** 4 * (z / rail), // The ends rake outwards.
  };
};
/** A place on the skin: `u` runs from the keel (0) to the rail (1). */
const skin = (t, u, side, out = 0) => {
  const { half, rail, keel, x } = hull(t), angle = u * Math.PI * 0.5, z = keel + (rail - keel) * (1 - Math.cos(angle)) ** 0.82;
  return [x(z, rail), side * Math.max(half * Math.sin(angle) ** 0.72 + out, 0.002), z - out * 0.35 * Math.cos(angle)];
};
const stations = (count) => Array.from({ length: count + 1 }, (_, i) => Math.sin(((i / count) * 2 - 1) * Math.PI * 0.5) * 0.5 + ((i / count) * 2 - 1) * 0.5);

// Five strakes a side, each lapping over the one below.
const STRAKES = [0, 0.3, 0.5, 0.68, 0.84, 1], hues = [dark, oak, dark, oak, pale];
const planks = [-1, 1].flatMap((side) => hues.map((made, k) => {
  const low = Math.max(STRAKES[k] - 0.02, 0), high = STRAKES[k + 1];
  return loft([[low, 0.013], [high, 0.001]].map(([u, out]) => stations(14).map((t) => skin(t, u, side, k === 0 && u === 0 ? 0 : out))), made, { thick: 0.011, offset: side, crease: 40 });
}));

// Rail caps, keel, and the raked posts at either end.
const rails = [-1, 1].map((side) => {
  const edge = (inner, up) => stations(16).map((t) => { const { half, rail, x } = hull(t); return [x(rail, rail), side * Math.max(half + inner, 0.004), rail + up]; });
  return loft([edge(-0.022, 0), edge(-0.022, 0.016), edge(0.014, 0.016), edge(0.014, 0), edge(-0.022, 0)], oak, { crease: 30 });
});
const post = (points, radii) => place(tube(points, radii, dark, { fine: 1 }), { size: [1, 0.72, 1] });
const bow = hull(1), stern = hull(-1);
const posts = [
  post([[0.16, 0, 0.006], [0.3, 0, 0.026], [0.385, 0, 0.062], [0.436, 0, 0.13], [0.462, 0, 0.23], [0.47, 0, bow.rail + 0.03], [0.452, 0, bow.rail + 0.075], [0.424, 0, bow.rail + 0.082]], [0.012, 0.018, 0.022, 0.023, 0.023, 0.022, 0.02, 0.014]),
  post([[-0.16, 0, 0.006], [-0.3, 0, 0.026], [-0.385, 0, 0.062], [-0.436, 0, 0.13], [-0.462, 0, 0.23], [-0.466, 0, stern.rail + 0.03]], [0.012, 0.018, 0.022, 0.023, 0.023, 0.022]),
  place(box([0.34, 0.02, 0.014], dark), { at: [0, 0, 0.007] }),
];

// Floor boards at the height the renderer stands the Cartographer on, ribs, and a bench at either end of the clear circle.
const boards = Array.from({ length: 7 }, (_, i) => {
  const y = (i - 3) * 0.068, reach = 0.375 * (1 - Math.abs(y / 0.262) ** 2.6) ** 0.6;
  return place(box([reach * 2, 0.062, 0.02], i % 2 ? pale : oak, { bevel: 0.004 }), { at: [0, y, 0.081] });
});
const rib = (t) => tube([0.98, 0.72, 0.5, 0.36].map((u) => skin(t, u, 1, -0.017)), 0.011, dark, { fine: 0 });
const ribs = [-0.56, -0.2, 0.2, 0.56].flatMap((t) => [rib(t), place(rib(t), { size: [1, -1, 1] })]);
const bench = (x, deep, z) => { const { half } = hull(x / LONG); return place(box([deep, half * 2 - 0.028, 0.018], pale, { bevel: 0.005 }), { at: [x, 0, z] }); };
const benches = [
  bench(-0.272, 0.082, 0.15),
  place(box([0.05, 0.022, 0.06], dark), { at: [-0.272, 0, 0.115] }),
  bench(0.292, 0.06, 0.158),
];

// Brass: straps at the ends, a mooring ring at the bow, rowlocks, and a lantern on a post at the stern.
const fittings = [
  place(torus(0.021, 0.0058, brass, { sides: 14, fine: 6 }), { at: [0.49, 0, 0.196], turn: [Math.PI / 2, 0.25, 0] }),
  place(lathe([[0, 0], [0.013, 0], [0.013, 0.012], [0, 0.018]], brass, { sides: 8 }), { at: [0.474, 0, 0.214], turn: [0, Math.PI / 2, 0] }),
  [-1, 1].map((side) => place(lathe([[0, 0], [0.013, 0], [0.013, 0.02], [0.008, 0.026], [0.008, 0.034], [0, 0.036]], brass, { sides: 8 }), { at: [-0.05, side * 0.29, 0.192] })),
];
const lamp = together([
  tube([[0, 0, -0.03], [0, 0, 0.115], [0.012, 0, 0.142], [0.036, 0, 0.15], [0.056, 0, 0.14]], [0.0085, 0.0075, 0.0065, 0.0065, 0.0065], brass, { fine: 1 }),
  together([
    lathe([[0, 0], [0.025, 0], [0.025, 0.008], [0.019, 0.013], [0, 0.013]], brass, { sides: 8, crease: 25 }),
    lathe([[0, 0.013], [0.018, 0.013], [0.021, 0.034], [0.018, 0.055], [0, 0.055]], flame, { sides: 8 }),
    lathe([[0, 0.054], [0.028, 0.053], [0.02, 0.066], [0.007, 0.076], [0, 0.08]], brass, { sides: 8, crease: 25 }),
  ], { at: [0.056, 0, 0.063] }),
], { at: [-0.455, 0, stern.rail + 0.02] });

// One short oar, tucked along the starboard rail with its blade astern.
const oar = together([
  tube([[-0.13, 0, 0], [0.19, 0, 0]], 0.0105, pale, { fine: 1 }),
  tube([[0.19, 0, 0], [0.235, 0, 0]], [0.0135, 0.012], dark, { fine: 1 }),
  place(box([0.13, 0.046, 0.0095], pale, { bevel: 0.004 }), { at: [-0.18, 0, 0] }),
  place(box([0.012, 0.049, 0.012], brass), { at: [-0.24, 0, 0] }),
], { at: [0, -0.262, 0.206], turn: [0.3, 0, 0.03] });

// A little shorter than drawn, so that neither end runs into the wall of the next room.
const boat = finish("skiff", together([planks, rails, posts, boards, ribs, benches, fittings, lamp, oar], { size: [0.93, 1, 1] }));
occlude([boat], { reach: 0.16, table: false });
return await deliver([boat], { ...params, look: [0, 0, 0.16], far: 2 });
