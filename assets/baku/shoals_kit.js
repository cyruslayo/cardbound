// The Tiderunner Shoals: columns of dark basalt, sun-bleached cedar, moss and gold. All pieces stand on z = 0 and fill one cell.
//
//   tile          a jetty of basalt with cedar boards let into it     wall     a sea wall of basalt columns, belted with cedar
//   skirt         the columns under a cell, 1 high                    bollard  a mooring post with rope, for the edge of a jetty, 0.3 below which it begins
//   boulder       mossy, with a vein of gold: it skips                rock     the same worn flat: a stepping stone that stays
//   raft          its deck is 0.13 over its keel, and wide enough for a figure or a Standing Mirror
import { around, box, deliver, finish, lathe, loft, material, occludeApart, place, reset, torus, tube } from "./lib/kit.js";
import { chance } from "./lib/rock.js";

await reset(params);
const basalt = material("Basalt", "#4d525e", { rough: 0.86 }), slate = material("Worn basalt", "#6b7079", { rough: 0.84 }), deep = material("Wet basalt", "#343a49", { rough: 0.7 });
const cedar = material("Bleached cedar", "#d8b88c", { rough: 0.84 }), grey = material("Grey cedar", "#bfa47f", { rough: 0.88 }), red = material("Cedar heart", "#a4683f", { rough: 0.8 });
const rope = material("Rope", "#e9d7a8", { rough: 0.95 }), brass = material("Brass", "#d6a548", { metal: 1, rough: 0.3 });
const stone = material("Boulder", "#8d8a86", { rough: 0.9 }), moss = material("Moss", "#7c9a45", { rough: 0.95 }), gold = material("Gold vein", "#ffc53d", { metal: 1, rough: 0.25, glow: 0.45 });

const tile = finish("tile", [
  place(box([1, 1, 0.1], slate), { at: [0, 0, 0.05] }),
  // Boards of uneven length across two bearers.
  [-0.375, -0.125, 0.125, 0.375].map((y, i) => place(box([0.93 - chance(i, 3) * 0.05, 0.225, 0.045], i % 3 === 1 ? grey : cedar, { bevel: 0.012 }), { at: [(chance(i, 8) - 0.5) * 0.025, y, 0.0975] })),
  [-0.31, 0.31].map((x) => [-0.375, 0.125].map((y) => place(box([0.035, 0.035, 0.012], deep), { at: [x, y, 0.124] }))),
]);

/** A column of basalt with six sides. Its top slopes a little, as they do. */
const column = (x, y, r, low, high, made, seed, foot = r) => {
  const ring = (radius, z, tilt = 0) => Array.from({ length: 6 }, (_, i) => { const a = Math.PI / 3 * i + 0.2 * (chance(seed) - 0.5); return [x + Math.cos(a) * radius, y + Math.sin(a) * radius, z + tilt * Math.cos(a)]; });
  return loft([ring(0, low), ring(foot, low), ring(r, high, 0.02 * (chance(seed, 4) - 0.5) * 2), ring(0, high)], made, { around: true, crease: 15 });
};
/** Columns side by side in rows that are set off against each other, over a whole cell. */
const HIVE = [-0.33, 0, 0.33].flatMap((y, row) => (row === 1 ? [-0.375, 0, 0.375] : [-0.2, 0.2]).map((x) => [x, y]));
const wall = finish("wall", [
  place(box([1, 1, 0.08], deep), { at: [0, 0, 0.04] }),
  HIVE.map(([x, y], i) => column(x * (Math.abs(x) > 0.3 ? 0.76 : 1), y * 0.78, 0.235, 0.05, 0.5 + chance(i, 5) * 0.14, i % 3 ? basalt : slate, i)),
  // Cedar belts, held by brass at the corners.
  [-1, 1].map((y) => place(box([0.98, 0.055, 0.1], cedar), { at: [0, y * 0.455, 0.27] })),
  [-1, 1].map((x) => place(box([0.055, 0.98, 0.1], grey), { at: [x * 0.455, 0, 0.27] })),
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => place(box([0.085, 0.085, 0.13], brass), { at: [x * 0.452, y * 0.452, 0.27] })),
]);

// The outer ones end higher up than those in the middle, so that the whole hangs in a point.
const skirt = finish("skirt", [
  [[-0.3, -0.3], [0.05, -0.32], [0.34, -0.27], [-0.33, 0.04], [0, 0], [0.33, 0.06], [-0.28, 0.33], [0.06, 0.31], [0.33, 0.33]].map(([x, y], i) => {
    const out = Math.max(Math.abs(x), Math.abs(y)) > 0.1, low = out ? 0.3 + chance(i, 2) * 0.34 : 0;
    return column(x, y, 0.215, low, 0.98, i % 4 === 1 ? slate : basalt, i, out ? 0.17 : 0.06);
  }),
  place(box([1, 1, 0.08], deep), { at: [0, 0, 0.96] }),
]);

const bollard = finish("bollard", [
  place(lathe([[0, 0], [0.075, 0], [0.07, 0.6], [0.09, 0.62], [0.075, 0.67], [0, 0.69]], red, { sides: 7, crease: 24 }), {}),
  [0.43, 0.47, 0.51].map((z) => place(torus(0.078, 0.021, rope, { sides: 7, fine: 3 }), { at: [0, 0, z] })),
]);

/** A rounded rock: rings of [radius, height], pushed about by their place. */
const SIDES = 9;
const surface = (i, r, z, seed, rough) => { const a = Math.PI * 2 * i / SIDES, push = 1 + (chance(i % SIDES, seed, z) - 0.5) * rough; return [Math.cos(a) * r * push, Math.sin(a) * r * push, z]; };
const lump = (rings, made, seed, rough) => loft(rings.map(([r, z]) => Array.from({ length: SIDES }, (_, i) => surface(i, r, z, seed, r > 0.01 ? rough : 0))), made, { around: true, crease: 30 });
const ROUND = [[0, 0], [0.24, 0.015], [0.365, 0.16], [0.385, 0.33], [0.3, 0.52], [0.16, 0.615], [0, 0.64]];
const boulder = finish("boulder", [
  lump(ROUND, stone, 7, 0.14),
  // Moss lies over its crown, and hangs lower on one side.
  loft([[0, 0.655], [0.12, 0.645], [0.2, 0.62], [0.25, 0.592]].map(([r, z], k) => Array.from({ length: SIDES }, (_, i) => {
    const p = surface(i, r, z, 7, r > 0.01 ? 0.14 : 0), drop = k === 3 ? chance(i, 9) * 0.05 : 0;
    return [p[0] * (1 + drop * 0.35), p[1] * (1 + drop * 0.35), p[2] - drop];
  })), moss, { around: true, crease: 40 }),
  // Two veins that run down from under the moss and right round it.
  [[0, 1], [3, 1], [6, -1]].map(([from, way], k) => tube([[0.27, 0.575], [0.36, 0.47], [0.405, 0.34], [0.385, 0.2], [0.27, 0.035]].map(([r, z], i) => { const a = Math.PI * 2 * (from + 0.5 + way * i * 0.42) / SIDES; return [Math.cos(a) * r, Math.sin(a) * r, z]; }), [0.012, 0.026, 0.034, 0.028, 0.012], gold, { fine: 0, crease: 40 })),
]);
const rock = finish("rock", [
  lump([[0.32, 0], [0.42, 0.14], [0.41, 0.24], [0.36, 0.275], [0, 0.28]], stone, 15, 0.13),
  loft([[0, 0.287], [0.17, 0.287], [0.235, 0.272]].map(([r, z]) => Array.from({ length: SIDES }, (_, i) => { const p = surface(i, r, z, 16, r > 0.01 ? 0.5 : 0); return [p[0] + 0.1, p[1] - 0.07, z]; })), moss, { around: true, crease: 40 }),
]);

const raft = finish("raft", [
  // Three logs, with the deck across them.
  [-0.3, 0, 0.3].map((y) => place(lathe([[0, -0.46], [0.07, -0.46], [0.075, 0.46], [0, 0.46]], red, { sides: 6, crease: 30 }), { at: [0, y, 0.07], turn: [0, Math.PI / 2, 0] })),
  [-0.36, -0.18, 0, 0.18, 0.36].map((x, i) => place(box([0.168, 0.9 - (i % 2) * 0.03, 0.04], i % 2 ? grey : cedar), { at: [x, 0, 0.145] })),
  // A low rail along two sides, that keeps nothing from being pushed aboard.
  [-1, 1].map((y) => place(box([0.9, 0.05, 0.045], red), { at: [0, y * 0.435, 0.18] })),
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => [
    place(box([0.075, 0.075, 0.09], brass), { at: [x * 0.43, y * 0.435, 0.17] }),
    place(box([0.05, 0.064, 0.055], rope), { at: [x * 0.27, y * 0.435, 0.18] }),
  ]),
]);

const kit = [tile, wall, skirt, bollard, boulder, rock, raft];
occludeApart(kit, { reach: 0.3, strength: 0.72, table: false });
return await deliver(kit, { ...params, look: [2.4, -0.8, 0.2], far: 5.2, apart: 1.6 });
