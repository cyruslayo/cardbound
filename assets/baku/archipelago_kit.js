// The Mirror Archipelago: sea-worn marble, clipped hedges, cypress and pine, and silver. All pieces stand on z = 0 and fill one cell.
//
//   tile, wall, skirt     as in the Paper Citadel: marble round an inlay, a planter with a clipped hedge, and a cliff cut by waves
//   cypress, pine         grow from a ledge of their own, whose top is at z = 0.62. Its back (y = 0) goes against the edge of a tile
//   mirror_frame, echo_frame   a Standing Mirror, in silver and in amethyst: two frames that lean together, so that its panes can be
//                         seen from above. The ridge runs along y, and the panes look towards -x and +x
//   pane                  the glass of the +x side, a little in from its frame. The renderer draws what is seen in it
import { around, ball, box, deliver, finish, lathe, loft, material, occludeApart, place, plate as slab, reset, together, tube } from "./lib/kit.js";
import { chance, crag, squareRing } from "./lib/rock.js";

await reset(params);
const marble = material("Marble", "#f4efe6", { rough: 0.5 }), vein = material("Veined marble", "#dcdde0", { rough: 0.55 }), joint = material("Marble joint", "#c3beb4", { rough: 0.85 });
const teal = material("Sea inlay", "#3f9c98", { rough: 0.32 }), cliff = material("Sea cliff", "#eadfcb", { rough: 0.9 }), wave = material("Wave-cut stone", "#c4b9a4", { rough: 0.92 }), under = material("Drowned stone", "#7f9a9c", { rough: 0.95 });
const hedge = material("Clipped hedge", "#4c7f45", { rough: 0.9 }), dark = material("Cypress", "#2f6140", { rough: 0.9 }), lit = material("Cypress tip", "#578a48", { rough: 0.88 });
const pineLeaf = material("Pine crown", "#3f7d4e", { rough: 0.9 }), pineTop = material("Pine light", "#74a356", { rough: 0.88 }), bark = material("Bark", "#7d5a41", { rough: 0.95 });
const silver = material("Silver", "#e6edf5", { metal: 1, rough: 0.22 }), shade = material("Dark silver", "#8d9bb0", { metal: 1, rough: 0.4 });
const amethyst = material("Amethyst", "#a06be8", { rough: 0.18, glow: 0.35 }), plum = material("Amethyst silver", "#b79be0", { metal: 1, rough: 0.26 }), sea = material("Aquamarine", "#7fe0e6", { rough: 0.15, glow: 0.3 });
const glass = material("Pane", "#dff2fb", { rough: 0.1 });

// Four slabs, each with a corner cut away, round a diamond of sea-green stone.
const cut = 0.2;
const quarter = [[-0.488, 0.488], [-0.488, 0.012], [-cut, 0.012], [-0.012, cut], [-0.012, 0.488]];
const tile = finish("tile", [
  place(box([1, 1, 0.09], joint), { at: [0, 0, 0.045] }),
  around(4, (i) => place(slab(quarter, 0.05, i % 2 ? vein : marble, { bevel: 0.012 }), { at: [0, 0, 0.07] })),
  place(slab([[0.165, 0], [0, 0.165], [-0.165, 0], [0, -0.165]], 0.045, teal, {}), { at: [0, 0, 0.07] }),
]);

const leafy = (rows, made, seed) => loft(rows.map(([half, z, rough]) => squareRing(half, z, 2, rough, seed)), made, { around: true, crease: 26 });
const wall = finish("wall", [
  place(box([1, 1, 0.08], joint), { at: [0, 0, 0.04] }),
  place(box([0.9, 0.9, 0.24], marble), { at: [0, 0, 0.19] }),
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => place(box([0.15, 0.15, 0.28], vein), { at: [x * 0.41, y * 0.41, 0.2] })),
  around(4, () => place(slab([[-0.19, 0], [0.19, 0], [0.19, 0.1], [0.1, 0.16], [-0.1, 0.16], [-0.19, 0.1]], 0.012, teal), { at: [0, -0.449, 0.1], turn: [Math.PI / 2, 0, 0] })),
  place(box([0.98, 0.98, 0.05], marble, { bevel: 0.014 }), { at: [0, 0, 0.345] }),
  leafy([[0.4, 0.36, 0.04], [0.44, 0.45, 0.1], [0.42, 0.55, 0.1], [0.32, 0.615, 0.12], [0.0001, 0.625, 0]], hedge, 4),
]);

// Waves have cut a notch all round, and below it the stone stands out again before it runs down into the mist.
const skirt = finish("skirt", [
  crag([[0.02, 0, 0.6], [0.12, 0.12, 0.5], [0.21, 0.27, 0.42], [0.34, 0.42, 0.3]], under, { seed: 11, steps: 3, crease: 18 }),
  crag([[0.34, 0.42, 0.3], [0.43, 0.52, 0.2], [0.45, 0.62, 0.14], [0.385, 0.71, 0.16]], wave, { seed: 11, steps: 3, crease: 18 }),
  crag([[0.385, 0.71, 0.16], [0.47, 0.8, 0.07], [0.505, 0.92, 0.02], [0.5, 1, 0]], cliff, { seed: 11, steps: 3, crease: 18 }),
]);

/** A shelf of rock that stands out from a cliff, with its top at z = 0. */
const ledge = (wide, deep, seed) => loft([[0.18, -0.62, 0.5], [0.62, -0.3, 0.3], [1, -0.06, 0.14], [0.94, 0, 0.05], [0.0001, 0.01, 0]].map(([r, z, rough]) => Array.from({ length: 7 }, (_, i) => {
  const a = Math.PI * 2 * i / 7, push = 1 + (chance(i, seed, z) - 0.5) * rough;
  return [Math.cos(a) * wide * r * push, deep * 0.75 + Math.sin(a) * deep * r * push, z];
})), cliff, { around: true, crease: 20 });

/** What grows on a ledge is raised, so that the foot of the ledge is at z = 0 and its top at 0.62. */
const up = (objects) => together(objects, { at: [0, 0, 0.62] });

/** A cypress: a flame of foliage, in ridges that wind up round it. */
const flame = (x, y, high, wide, seed) => {
  const rows = [[0.3, 0.05], [0.86, 0.17], [1, 0.36], [0.8, 0.58], [0.5, 0.79], [0, 1]], sides = 7;
  const ring = ([r, z], k) => Array.from({ length: sides }, (_, i) => {
    const a = Math.PI * 2 * (i + k * 0.45) / sides, push = (i % 2 ? 0.86 : 1.12) * (1 + (chance(i, k, seed) - 0.5) * 0.2);
    return [x + Math.cos(a) * (wide * r * push + 0.0002), y + Math.sin(a) * (wide * r * push + 0.0002), z * high + (chance(i, seed, k) - 0.5) * 0.03 * (k && k < 5 ? 1 : 0)];
  });
  const all = rows.map(ring);
  return [loft(all.slice(0, 4), dark, { around: true, crease: 34 }), loft(all.slice(3), lit, { around: true, crease: 34 })];
};
const cypress = finish("cypress", up([ledge(0.32, 0.2, 21), flame(-0.09, 0.16, 1.12, 0.125, 1), flame(0.13, 0.19, 0.78, 0.1, 2)]));

/** A flat cushion of needles. */
const cushion = (x, y, z, r, seed) => {
  const ring = (share, height, k) => Array.from({ length: 7 }, (_, i) => {
    const a = Math.PI * 2 * i / 7 + k * 0.3, push = 1 + (chance(i, seed, k) - 0.5) * 0.3;
    return [x + Math.cos(a) * r * share * push, y + Math.sin(a) * r * share * push, z + height * r];
  });
  return [loft([ring(0.0004, -0.14, 0), ring(0.8, -0.14, 0), ring(1, 0.08, 0)], pineLeaf, { around: true, crease: 30 }), loft([ring(1, 0.08, 0), ring(0.68, 0.36, 1), ring(0.0004, 0.46, 2)], pineTop, { around: true, crease: 30 })];
};
const pine = finish("pine", up([
  ledge(0.3, 0.2, 33),
  tube([[0.02, 0.14, -0.02], [0.05, 0.17, 0.28], [-0.04, 0.2, 0.55]], [0.042, 0.03, 0.02], bark, { fine: 0 }),
  tube([[0.045, 0.17, 0.26], [0.17, 0.2, 0.42]], [0.022, 0.014], bark, { fine: 0 }),
  cushion(-0.06, 0.2, 0.6, 0.25, 5), cushion(0.19, 0.21, 0.46, 0.16, 6), cushion(-0.24, 0.16, 0.47, 0.12, 7),
]));

// ---- Standing Mirrors ----

/** Where the frame of the +x side runs: from its foot to the ridge. The pane lies in the same plane. */
const FOOT = [0.43, 0.085], RIDGE = [0.035, 0.775], long = Math.hypot(FOOT[0] - RIDGE[0], RIDGE[1] - FOOT[1]), LEAN = Math.atan2(FOOT[0] - RIDGE[0], RIDGE[1] - FOOT[1]);
const HALF = 0.36;
/** Lays what is drawn flat, with x across the frame and y up it, into the plane of one side. */
const lean = (objects, side) => together(objects, { at: [side * FOOT[0], 0, FOOT[1]], turn: [Math.PI / 2 - LEAN, 0, side * Math.PI / 2] });
const standing = (name, metal, trim, gem) => finish(name, [
  // Two runners along the floor, and a tie between them at each end.
  [-1, 1].map((x) => place(box([0.11, 0.86, 0.06], trim), { at: [x * 0.43, 0, 0.045] })),
  [-1, 1].map((y) => place(box([0.8, 0.035, 0.035], trim), { at: [0, y * 0.37, 0.05] })),
  [-1, 1].map((side) => lean([
    [-1, 1].map((x) => place(box([0.055, long, 0.05], metal), { at: [x * (HALF + 0.02), long / 2, 0] })),
    // The corners of the pane are filled, which makes an arch of it.
    [-1, 1].map((x) => place(slab([[x * HALF, long], [x * 0.1, long], [x * 0.25, long - 0.07], [x * (HALF - 0.025), long - 0.22], [x * HALF, long - 0.24]], 0.03, metal), { at: [0, 0, -0.01] })),
    place(slab([[0.05, 0], [0, 0.05], [-0.05, 0], [0, -0.05]], 0.03, gem), { at: [0, 0.035, 0.012] }),
  ], side)),
  // The ridge, with a crest.
  place(box([0.09, 0.84, 0.05], metal), { at: [0, 0, 0.79] }),
  [-1, 1].map((y) => place(lathe([[0.045, 0.79], [0.052, 0.835], [0, 0.93]], gem, { sides: 5, crease: 10 }), { at: [0, y * 0.38, 0] })),
  place(lathe([[0.03, 0.8], [0.065, 0.86], [0, 1.0]], gem, { sides: 6, crease: 10 }), {}),
]);
const mirrorFrame = standing("mirror_frame", silver, shade, sea), echoFrame = standing("echo_frame", plum, amethyst, amethyst);
const pane = finish("pane", [lean([place(slab([[-HALF, 0.02], [HALF, 0.02], [HALF, long - 0.02], [-HALF, long - 0.02]], 0.004, glass), {})], 1)]);

const kit = [tile, wall, skirt, cypress, pine, mirrorFrame, echoFrame, pane];
occludeApart(kit, { reach: 0.3, strength: 0.72, table: false });
return await deliver(kit, { ...params, look: [2.4, -0.8, 0.2], far: 5.2, apart: 1.6 });
