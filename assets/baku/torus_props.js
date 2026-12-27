// What stands on the overworld: the Compass Spire, the pedestals of the Star-Blossoms, the Resonant Conches, and the arch at the Antipode.
// Each piece stands on z = 0 in the middle of its own cell. +y is north.
//
//   spire      an observatory of weathered limestone with a sundial for a crown, about 3 high      needle    its compass needle, which swings over the dial
//   pedestal   a lotus round a compass, low enough to stand on                                       bloom     the crystal star that hangs over it: it takes the colour of its light
//   conch      a shell on a post at the back of its cell, and a surveyor's plaque in front of it
//   arch       a leg for each land on the four cells that touch its own cornerwise                   keystone  the golden end of all four, above the middle
import { around, band, box, deliver, finish, lathe, loft, material, occludeApart, place, reset, tube } from "./lib/kit.js";

await reset(params);
const lime = material("Weathered limestone", "#e6d6b4", { rough: 0.86 }), pale = material("Dressed limestone", "#f5ead0", { rough: 0.78 }), worn = material("Limestone in shade", "#b9a988", { rough: 0.92 });
const brass = material("Brass", "#d6a548", { metal: 1, rough: 0.28 }), lapis = material("Lapis", "#24406f", { rough: 0.35 }), crimson = material("Enamel", "#b3261e", { rough: 0.3 });
const sand = material("Red sandstone", "#c4562d", { rough: 0.88 }), band_ = material("Sandstone band", "#e58a4e", { rough: 0.86 });
const marble = material("Turquoise marble", "#4fb3a6", { rough: 0.3 }), vein = material("Marble vein", "#d9f1ea", { rough: 0.3 });
const basalt = material("Dark basalt", "#343a49", { rough: 0.72 }), slate = material("Slate", "#5b6373", { rough: 0.76 });
const shell = material("Shell", "#f6d9c4", { rough: 0.32 }), lip = material("Mother of pearl", "#ffc0ac", { rough: 0.18, glow: 0.12 });
const crystal = material("Crystal", "#ffffff", { rough: 0.12, glow: 0.35 }), zero = material("Zero seam", "#ffd27a", { rough: 0.2, glow: 1.1 });

const spire = finish("spire", [
  // Three steps, and a tower that leans in as it climbs.
  lathe([[0, 0], [0.49, 0], [0.49, 0.1], [0.43, 0.1], [0.43, 0.2], [0.37, 0.2], [0.37, 0.3], [0, 0.3]], lime, { sides: 8, crease: 20 }),
  lathe([[0.3, 0.3], [0.255, 0.9], [0.225, 1.55], [0.3, 1.68], [0.3, 1.75]], pale, { sides: 8, crease: 20 }),
  lathe([[0.2, 1.13], [0.275, 1.13], [0.27, 1.19], [0.2, 1.19]], brass, { sides: 8, crease: 20 }),
  // A buttress on each of the four sides, towards each of the lands.
  around(4, () => place(box([0.13, 0.1, 0.62], worn), { at: [0.3, 0, 0.58] })),
  around(4, () => place(box([0.05, 0.085, 0.24], lapis), { at: [0.225, 0, 1.38] })),
  // The dial: a wide stone bowl with hours of brass, and the fin that throws its shadow.
  lathe([[0.2, 1.72], [0.47, 1.86], [0.5, 1.95], [0.44, 1.95], [0.42, 1.9], [0, 1.9]], lime, { sides: 12, crease: 24 }),
  around(8, (i) => place(box([i % 2 ? 0.05 : 0.09, 0.026, 0.02], i === 2 ? crimson : brass), { at: [0.385, 0, 1.91] })),
  // Four ribs that meet over it, and a star.
  around(4, () => tube([[0.46, 0, 1.94], [0.42, 0, 2.3], [0.24, 0, 2.62], [0.02, 0, 2.74]], [0.024, 0.02, 0.018, 0.016], brass, { fine: 0 }), Math.PI / 4),
  lathe([[0, 2.7], [0.05, 2.76], [0.022, 2.84], [0, 3.04]], brass, { sides: 6, crease: 20 }),
]);
const hand = (long, wide, made) => loft([[[0, -wide, 0], [0, 0, 0.022], [0, wide, 0]], [[long, -0.004, 0], [long, 0, 0.004], [long, 0.004, 0]]], made, { thick: 0.012, crease: 10 });
const needle = finish("needle", [
  place(hand(0.33, 0.055, crimson), { at: [0, 0, 2.1], turn: [0, 0, Math.PI / 2] }), place(hand(0.33, 0.055, brass), { at: [0, 0, 2.1], turn: [0, 0, -Math.PI / 2] }),
  lathe([[0, 1.9], [0.018, 1.9], [0.018, 2.08], [0.045, 2.1], [0, 2.16]], brass, { sides: 6, crease: 30 }),
]);

/** A petal that opens outwards along x. */
const petal = (from, to, wide, low, high, made) => loft([
  [[from, -wide * 0.55, low], [from, 0, low + 0.014], [from, wide * 0.55, low]],
  [[from + (to - from) * 0.55, -wide, low + (high - low) * 0.4], [from + (to - from) * 0.6, 0, low + (high - low) * 0.34], [from + (to - from) * 0.55, wide, low + (high - low) * 0.4]],
  [[to, -0.006, high], [to, 0, high], [to, 0.006, high]],
], made, { crease: 50 });
const ray = (long, wide, high) => loft([[[0.03, -wide, 0], [0.03, 0, high], [0.03, wide, 0]], [[long, -0.002, 0], [long, 0, 0.004], [long, 0.002, 0]]], brass, { crease: 5 });
const pedestal = finish("pedestal", [
  lathe([[0, 0], [0.4, 0], [0.4, 0.03], [0.36, 0.05], [0, 0.05]], lapis, { sides: 12, crease: 20 }),
  lathe([[0.295, 0.049], [0.31, 0.066], [0.335, 0.049]], brass, { sides: 12, crease: 20 }),
  around(8, () => petal(0.34, 0.49, 0.105, 0.03, 0.15, pale), Math.PI / 8),
  around(4, () => place(ray(0.29, 0.05, 0.03), { at: [0, 0, 0.05] })),
  around(4, () => place(ray(0.2, 0.04, 0.022), { at: [0, 0, 0.05] }), Math.PI / 4),
]);
/** A star of crystal: `points` long tips round a double pyramid. */
const star = (points, out, inner, low, middle, high, shift = 0) => {
  const ring = (r, k, z) => Array.from({ length: points * 2 }, (_, i) => { const a = Math.PI * i / points + shift, far = i % 2 ? k : r; return [Math.cos(a) * far, Math.sin(a) * far, z]; });
  return loft([ring(0.0001, 0.0001, low), ring(out, inner, middle), ring(0.0001, 0.0001, high)], crystal, { around: true, crease: 4 });
};
const bloom = finish("bloom", [star(4, 0.25, 0.075, 0, 0.27, 0.56), star(4, 0.155, 0.06, 0.12, 0.27, 0.42, Math.PI / 4)]);

/** The whorls of the shell, from its tip to its mouth. */
const WHORL = Array.from({ length: 12 }, (_, i) => {
  const t = i / 11, a = t * 14.5, r = 0.012 + 0.1 * t * t;
  return { at: [Math.cos(a) * r - 0.17 + t * 0.27, Math.sin(a) * r + 0.02, 0.53 + Math.sin(a * 0.5) * 0.004 + (1 - t) * 0.075], thick: 0.014 + 0.1 * Math.pow(t, 1.5) };
});
const conch = finish("conch", [
  // It stands at the back of the cell, so that there is room before it.
  place(lathe([[0, 0], [0.17, 0], [0.17, 0.05], [0.085, 0.09], [0.07, 0.34], [0.13, 0.4], [0.13, 0.43], [0, 0.43]], lime, { sides: 6, crease: 24 }), { at: [0, 0.28, 0] }),
  place(tube(WHORL.map(({ at }) => at), WHORL.map(({ thick }) => thick), shell, { fine: 1, crease: 60 }), { at: [0, 0.28, 0] }),
  place(loft([0, 1].map((k) => Array.from({ length: 8 }, (_, i) => { const a = Math.PI * 2 * i / 8, r = k ? 0.155 : 0.1; return [k ? 0.05 : 0, Math.cos(a) * r, Math.sin(a) * r * 0.85]; })), lip, { around: true, thick: 0.014, crease: 50 }), { at: [0.09, 0.24, 0.55], turn: [0, 0.2, -0.5] }),
  // The plaque: brass on a sloping stone, with a compass cut into it.
  place(box([0.36, 0.14, 0.16], lime), { at: [0, 0.4, 0.08] }),
  place(box([0.3, 0.02, 0.11], brass), { at: [0, 0.325, 0.09], turn: [-0.25, 0, 0] }),
  place(box([0.24, 0.02, 0.014], lapis), { at: [0, 0.312, 0.108], turn: [-0.25, 0, 0] }),
  place(box([0.18, 0.02, 0.014], lapis), { at: [0, 0.319, 0.076], turn: [-0.25, 0, 0] }),
]);

/** A leg, a column and half an arch in the stone of one land, towards the corner [x, y]. */
const leg = ([x, y], stone, trim, sides) => [
  place(box([0.62, 0.62, 0.14], stone), { at: [x, y, 0.07] }),
  place(box([0.46, 0.46, 0.1], trim), { at: [x, y, 0.19] }),
  place(lathe([[0.17, 0.24], [0.135, 0.98], [0.21, 1.06], [0.21, 1.14], [0, 1.14]], stone, { sides, crease: 24 }), { at: [x, y, 0], turn: [0, 0, Math.PI / sides] }),
  tube([[1, 1.1], [0.97, 1.42], [0.8, 1.8], [0.5, 2.1], [0.13, 2.26]].map(([r, z]) => [x * r, y * r, z]), [0.15, 0.135, 0.125, 0.115, 0.105], stone, { fine: 0, crease: 30 }),
  [[0.955, 1.52], [0.67, 1.97]].map(([r, z], i) => place(box([0.25, 0.25, 0.07], trim), { at: [x * r, y * r, z], turn: [y * -(0.35 + i * 0.5), x * (0.35 + i * 0.5), 0] })),
];
const arch = finish("arch", [
  leg([1, -1], lime, brass, 8), leg([1, 1], sand, band_, 4), leg([-1, -1], marble, vein, 8), leg([-1, 1], basalt, slate, 6),
  place(band(0.1, 0.25, 2.2, 2.32, brass, { sides: 8 }), { turn: [0, 0, Math.PI / 8] }),
]);
const keystone = finish("keystone", [
  lathe([[0, 2.08], [0.13, 2.28], [0.15, 2.42], [0, 2.72]], zero, { sides: 4, crease: 4 }),
  // The seam itself, which runs down each of the four arches.
  [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, y]) => tube([[0.5, 2.235], [0.8, 1.935], [0.975, 1.5]].map(([r, z]) => [x * r * 1.02, y * r * 1.02, z]), [0.02, 0.022, 0.012], zero, { fine: 0 })),
]);

const kit = [spire, needle, pedestal, bloom, conch, arch, keystone];
occludeApart(kit, { reach: 0.32, strength: 0.74, table: false });
return await deliver(kit, { ...params, look: [3.6, -1.2, 0.9], far: 9.5, apart: 2.6 });
