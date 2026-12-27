// The Paper Citadel: cream limestone, pale cliffs and brass. All pieces stand on z = 0 and fill one cell.
//
//   tile        the paving, 0.12 high         wall     a block of ashlar with a small crenellated top
//   skirt       the cliff under one cell, 1 high: the renderer stretches it to the depth it wants
//   pillar      bedrock trimmed with obsidian push_block  a dressed cube with brass grips
//   ivy         hangs down a cliff from z = 0.9 plate and shrine lie in the floor
import { around, box, deliver, finish, lathe, loft, material, occludeApart, place, plate as slab, reset } from "./lib/kit.js";
import { chance, crag, squareRing } from "./lib/rock.js";

await reset(params);
const lime = material("Limestone", "#f3e7cf", { rough: 0.82 }), joint = material("Limestone joint", "#d9c7a3", { rough: 0.9 }), ashlar = material("Ashlar", "#e8d8b6", { rough: 0.8 });
const cliff = material("Pale cliff", "#dbcaa8", { rough: 0.94 }), under = material("Cliff shade", "#ab9e8d", { rough: 0.96 });
const bedrock = material("Bedrock", "#a89f96", { rough: 0.82 }), obsidian = material("Bronze slate trim", "#4f4a52", { rough: 0.34 });
const brass = material("Brass", "#d6a548", { metal: 1, rough: 0.3 }), gold = material("Star gold", "#ffcf58", { metal: 1, rough: 0.24, glow: 0.5 });
const walk = material("Wall walk", "#c9b186", { rough: 0.88 }), lapis = material("Lapis", "#24406f", { rough: 0.4 });
const leaf = material("Ivy", "#5f8f46", { rough: 0.8 }), sprig = material("Young ivy", "#92b85c", { rough: 0.8 });
const flat = (made, half, low, high, bevel) => loft([[half, low], [half, high - bevel], [half - bevel, high], [0.0001, high]].map(([r, z]) => squareRing(r, z, 1)), made, { around: true, crease: 20 });

// Four flagstones to a cell, laid a little unevenly over their joint.
const tile = finish("tile", [
  place(box([1, 1, 0.1], joint), { at: [0, 0, 0.05] }),
  [[-0.24, 0.27, 0.5, 0.44], [0.255, 0.27, 0.465, 0.44], [-0.27, -0.23, 0.44, 0.52], [0.225, -0.23, 0.525, 0.52]].map(([x, y, w, d]) => place(box([w, d, 0.05], lime, { bevel: 0.014 }), { at: [x, y, 0.095] })),
]);

const course = (z, high, wide, made, bevel = 0.02) => place(box([wide, wide, high], made, { bevel }), { at: [0, 0, z + high / 2] });
const wall = finish("wall", [
  course(0, 0.1, 1, joint), course(0.1, 0.17, 0.95, ashlar), course(0.28, 0.17, 0.95, ashlar), course(0.45, 0.05, 0.99, walk, 0.012),
  // Four merlons, one at each corner, so that walls side by side make an even row of teeth.
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => place(box([0.24, 0.24, 0.11], lime), { at: [x * 0.36, y * 0.36, 0.55] })),
]);

const skirt = finish("skirt", [
  crag([[0.03, 0, 0.5], [0.2, 0.16, 0.5], [0.33, 0.4, 0.34]], under, { seed: 3 }),
  crag([[0.33, 0.4, 0.34], [0.44, 0.62, 0.2], [0.46, 0.8, 0.12], [0.505, 0.93, 0.03], [0.5, 1, 0]], cliff, { seed: 3 }),
]);

const pillar = finish("pillar", [
  flat(obsidian, 0.47, 0, 0.07, 0.02),
  place(lathe([[0, 0.06], [0.44, 0.06], [0.4, 0.5], [0, 0.5]], bedrock, { sides: 8, crease: 20 }), { turn: [0, 0, Math.PI / 8] }),
  [0.14, 0.34].map((z) => place(lathe([[0.36, z], [0.455, z], [0.455, z + 0.035], [0.36, z + 0.035]], obsidian, { sides: 8, crease: 20 }), { turn: [0, 0, Math.PI / 8] })),
  place(lathe([[0.38, 0.47], [0.46, 0.49], [0.46, 0.55], [0.36, 0.57]], obsidian, { sides: 8, crease: 12 }), { turn: [0, 0, Math.PI / 8] }),
  place(lathe([[0.37, 0.55], [0.2, 0.64], [0, 0.7]], bedrock, { sides: 8, crease: 12 }), { turn: [0, 0, Math.PI / 8] }),
]);

const slate = material("Dressed slate", "#525864", { rough: 0.68 }), slateTop = material("Slate cap", "#6a7280", { rough: 0.56 });
const pushBlock = finish("push_block", [
  place(box([0.74, 0.74, 0.56], slate, { bevel: 0.045 }), { at: [0, 0, 0.29] }),
  place(box([0.54, 0.54, 0.036], slateTop, { bevel: 0.012 }), { at: [0, 0, 0.582] }),
  // Bright inlaid brass corner brackets for instant separation from pale Citadel walls.
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => place(box([0.11, 0.11, 0.046], brass), { at: [sx * 0.32, sy * 0.32, 0.555] })),
  // On each side a sunken grip: a brass frame and pull bar.
  around(4, () => place(box([0.03, 0.34, 0.2], brass), { at: [0.368, 0, 0.31] })),
  around(4, () => place(box([0.03, 0.25, 0.12], obsidian), { at: [0.373, 0, 0.31] })),
  around(4, () => place(box([0.044, 0.28, 0.036], brass), { at: [0.39, 0, 0.325] })),
]);

// Three strands that fall down the front (-y) of a cliff.
const ivy = finish("ivy", [[-0.28, 0.62, 1], [0.02, 0.85, 2], [0.3, 0.48, 3]].flatMap(([x, long, seed]) => Array.from({ length: Math.round(long * 11) }, (_, i) => {
  const size = 0.075 * (1 - i * 0.045) * (0.8 + chance(seed, i) * 0.5), turn = chance(i, seed) * 2 - 1;
  return place(slab([[0, -size], [size * 0.8, 0], [0, size * 0.7], [-size * 0.8, 0]], 0.008, i % 3 ? leaf : sprig), { at: [x + turn * 0.055, -0.035 - chance(seed, i, 2) * 0.03, 0.9 - i * 0.085], turn: [1.25, turn * 0.5, turn] });
})));

const plate = finish("plate", [
  place(lathe([[0.4, 0], [0.43, 0.012], [0.43, 0.03], [0.36, 0.036], [0.35, 0.012]], brass, { sides: 4, crease: 20 }), { turn: [0, 0, Math.PI / 4] }),
  place(lathe([[0, 0.02], [0.33, 0.02], [0.31, 0.05], [0, 0.05]], bedrock, { sides: 4, crease: 20 }), { turn: [0, 0, Math.PI / 4] }),
  // A weight's mark: a square inside a square.
  place(lathe([[0.13, 0.05], [0.13, 0.062], [0.18, 0.062], [0.18, 0.05]], brass, { sides: 4, crease: 20 }), { turn: [0, 0, 0] }),
]);

/** One of eight points of the compass, ridged down its middle. */
const ray = (long, wide, high) => loft([[[0.03, -wide, 0], [0.03, 0, high], [0.03, wide, 0]], [[long, -0.002, 0], [long, 0, 0.004], [long, 0.002, 0]]], gold, { crease: 5 });
const shrine = finish("shrine", [
  place(lathe([[0, 0], [0.46, 0], [0.46, 0.035], [0.42, 0.055], [0, 0.055]], lapis, { sides: 16, crease: 20 }), {}),
  lathe([[0.33, 0.055], [0.33, 0.078], [0.375, 0.078], [0.375, 0.055]], brass, { sides: 16, crease: 20 }),
  around(4, () => place(ray(0.41, 0.062, 0.07), { at: [0, 0, 0.056] })),
  around(4, () => place(ray(0.27, 0.05, 0.05), { at: [0, 0, 0.056] }), Math.PI / 4),
]);

const kit = [tile, wall, skirt, pillar, pushBlock, ivy, plate, shrine];
occludeApart(kit, { reach: 0.3, strength: 0.72, table: false });
return await deliver(kit, { ...params, look: [2.4, -1.0, 0.1], far: 5.2, apart: 1.6 });
