// The landmarks of the Sunken Atlas, one for each charted island, and the cairn that rises from each Confluence. Each stands on z = 0 about its own middle, and is lit up by the
// game once its Beacon is: what glows has a material of its own, "Lamp glass".
import { around, ball, band, box, deliver, finish, lathe, loft, material, mix, occludeApart, place, plate, reset, together, torus, tube } from "./lib/kit.js";

await reset(params);
const TURN = Math.PI * 2;
const stone = material("Weathered stone", "#b3a58a", { rough: 0.86 }), dark = material("Wet stone", "#6d6a62", { rough: 0.7 });
const pale = material("Pale stone", "#e3d6b8", { rough: 0.8 }), dusk = material("Twilight stone", "#5d6079", { rough: 0.78 });
const sea = material("Sea stone", "#6f8c94", { rough: 0.62 }), basalt = material("Cairn stone", "#5b5049", { rough: 0.88 });
const brass = material("Aged brass", "#b0833a", { metal: 1, rough: 0.38 }), bronze = material("Old bronze", "#8a5a32", { metal: 1, rough: 0.48 });
const night = material("Doorway", "#1d1712", { rough: 0.95 }), roof = material("Verdigris dome", "#4f7a6c", { metal: 1, rough: 0.5 });
const lamp = material("Lamp glass", "#e8c48a", { rough: 0.3 });

// The Sunken Lighthouse: a round tower on a drowned plinth, a brass gallery, a lantern room and a domed cap.
const lighthouse = finish("lighthouse", [
  lathe([[0, 0], [0.27, 0], [0.27, 0.035], [0.225, 0.055], [0.21, 0.1], [0, 0.1]], dark, { sides: 11, crease: 30 }),
  lathe([[0.168, 0.095], [0.142, 0.25], [0.15, 0.256], [0.138, 0.275], [0.12, 0.45], [0.127, 0.456], [0.116, 0.474], [0.108, 0.61]], stone, { sides: 12, crease: 32 }),
  // The corbel and the gallery's floor.
  lathe([[0.106, 0.6], [0.158, 0.645], [0.158, 0.664], [0, 0.664]], stone, { sides: 12, crease: 30 }),
  around(6, () => place(box([0.009, 0.009, 0.062], brass), { at: [0.146, 0, 0.694] })),
  place(torus(0.146, 0.007, brass, { sides: 12, fine: 3 }), { at: [0, 0, 0.727] }),
  lathe([[0.066, 0.664], [0.07, 0.73], [0.064, 0.806]], lamp, { sides: 6, crease: 20 }),
  around(4, () => place(box([0.01, 0.012, 0.15], brass), { at: [0.076, 0, 0.738] }), 0.4),
  lathe([[0.098, 0.8], [0.104, 0.815], [0.082, 0.86], [0.045, 0.892], [0.008, 0.905], [0, 0.965]], roof, { sides: 10, crease: 34 }),
  place(ball(0.017, brass, { sides: 5, rings: 3 }), { at: [0, 0, 0.93] }),
  // A door towards the player, and two slits of window.
  place(box([0.066, 0.03, 0.11], night), { at: [0, -0.158, 0.15] }),
  place(box([0.028, 0.03, 0.05], night), { at: [0.02, -0.132, 0.35] }),
  place(box([0.024, 0.03, 0.045], night), { at: [-0.02, -0.115, 0.53] }),
]);

// The Skyward Spire: a sheet of stone folded into a tall arch, one leg higher than the other, with a brass pin at the seam.
const blade = (side, high) => loft([[0, 0.21, 0.075], [0.16, 0.185, 0.066], [0.4, 0.12, 0.052], [high, 0.012, 0.03]].map(([z, x, deep]) => {
  const wide = mix(0.085, 0.04, z / high);
  return [[side * (x + wide / 2), -deep, z], [side * (x + wide / 2), deep, z], [side * (x - wide / 2), deep * 0.55, z], [side * (x - wide / 2), -deep * 0.55, z]];
}), pale, { around: true, crease: 20 });
const spire_monument = finish("spire_monument", [
  lathe([[0, 0], [0.33, 0], [0.33, 0.03], [0.3, 0.042], [0.29, 0.042], [0.29, 0.066], [0.26, 0.078], [0, 0.078]], pale, { sides: 8, crease: 25 }),
  blade(-1, 0.72), blade(1, 0.72),
  loft([[0.62, 0.05, 0.036], [0.78, 0.032, 0.024], [0.97, 0.002, 0.002]].map(([z, x, y]) => [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]]), pale, { around: true, crease: 20 }),
  // Folds scored across each leg.
  [-1, 1].map((side) => [0.2, 0.34].map((z) => place(box([0.1, 0.13, 0.012], brass), { at: [side * mix(0.21, 0.12, z / 0.42), 0, z] }))),
  place(torus(0.07, 0.009, brass, { sides: 12, fine: 3 }), { at: [0, 0, 0.36], turn: [Math.PI / 2, 0, 0] }),
  place(ball(0.036, lamp, { sides: 8, rings: 6 }), { at: [0, 0, 0.36] }),
  tube([[0, 0, 0.42], [0, 0, 0.63]], 0.006, brass, { fine: 0 }),
]);

// The Amber Belfry: four posts of twilight stone, a pitched roof, and one brass lamp hanging where a bell would.
const belfry_tower = finish("belfry_tower", [
  box([0.46, 0.46, 0.05], dusk, { bevel: 0.012 }), place(box([0.37, 0.37, 0.06], dusk), { at: [0, 0, 0.05] }),
  [-1, 1].flatMap((x) => [-1, 1].map((y) => [
    place(box([0.062, 0.062, 0.5], dusk), { at: [x * 0.135, y * 0.135, 0.32] }),
  ])),
  place(box([0.36, 0.36, 0.04], dusk, { bevel: 0.01 }), { at: [0, 0, 0.585] }),
  loft([[0.6, 0.205], [0.625, 0.21], [0.76, 0.085], [0.92, 0.004]].map(([z, r]) => [[-r, -r, z], [r, -r, z], [r, r, z], [-r, r, z]]), dusk, { around: true, crease: 18 }),
  place(ball(0.02, brass, { sides: 6, rings: 4 }), { at: [0, 0, 0.925] }),
  tube([[0, 0, 0.57], [0, 0, 0.47]], 0.007, brass, { fine: 0 }),
  lathe([[0, 0.485], [0.03, 0.478], [0.075, 0.435], [0.078, 0.425], [0.05, 0.422]], brass, { sides: 10, crease: 30 }),
  lathe([[0.05, 0.424], [0.058, 0.38], [0.05, 0.32]], lamp, { sides: 8, crease: 25 }),
  lathe([[0.054, 0.324], [0.06, 0.312], [0.034, 0.294], [0, 0.284]], brass, { sides: 10, crease: 30 }),
  around(4, () => place(box([0.007, 0.007, 0.11], brass), { at: [0.06, 0, 0.372] }), 0.4),
]);

// The Drowned Lock: two piers of sea stone, a brass sluice hung between them from an arch, and a lamp on either pier.
const pier = (x) => [
  place(box([0.17, 0.25, 0.05], sea), { at: [x, 0, 0.025] }),
  loft([[0.04, 0.066, 0.1], [0.3, 0.056, 0.085], [0.42, 0.054, 0.082]].map(([z, w, d]) => [[x - w, -d, z], [x + w, -d, z], [x + w, d, z], [x - w, d, z]]), sea, { around: true, crease: 20 }),
  place(box([0.142, 0.2, 0.032], sea, { bevel: 0.008 }), { at: [x, 0, 0.43] }),
  place(ball(0.038, lamp, { sides: 7, rings: 4 }), { at: [x, 0, 0.482] }),
];
const arch = Array.from({ length: 9 }, (_, i) => { const a = Math.PI * (i / 8); return [Math.cos(a) * 0.2, 0, 0.42 + Math.sin(a) * 0.17]; });
const tidal_gate = finish("tidal_gate", [
  pier(-0.225), pier(0.225),
  tube(arch, 0.018, brass, { fine: 0 }),
  // The sluice, half drawn up, with its wheel on the crown of the arch.
  [-0.1, 0, 0.1].map((x) => place(box([0.014, 0.014, 0.33], brass), { at: [x, 0, 0.35] })),
  [0.2, 0.32].map((z) => place(box([0.3, 0.018, 0.02], brass), { at: [0, 0, z] })),
  place(torus(0.05, 0.009, brass, { sides: 9, fine: 3 }), { at: [0, -0.024, 0.6], turn: [Math.PI / 2, 0, 0] }),
]);

// The Gilded Foundry: a cairn asleep inside a fallen ring of bronze.
const rock = (at, size, turn) => place(ball(0.1, basalt, { sides: 6, rings: 4 }), { at, size, turn: [0, 0, turn] });
const foundry_anvil = finish("foundry_anvil", [
  lathe([[0, 0], [0.32, 0], [0.32, 0.028], [0.28, 0.05], [0, 0.05]], basalt, { sides: 9, crease: 25 }),
  rock([-0.1, 0.03, 0.1], [1.35, 1.2, 0.85], 0.3), rock([0.11, 0.05, 0.095], [1.2, 1.3, 0.8], 1.1), rock([0.01, -0.1, 0.09], [1.3, 1.05, 0.75], 2.0),
  rock([0, 0.02, 0.21], [1.15, 1.05, 0.75], 0.8),
  // The anvil on top.
  place(box([0.13, 0.09, 0.05], bronze, { bevel: 0.008 }), { at: [0, 0, 0.3] }),
  loft([[-0.2, 0.004, 0.36, 0.372], [-0.09, 0.05, 0.33, 0.385], [0.13, 0.055, 0.33, 0.385]].map(([x, y, low, high]) => [[x, -y, low], [x, y, low], [x, y, high], [x, -y, high]]), bronze, { around: true, crease: 20 }),
  place(torus(0.265, 0.02, bronze, { sides: 18, fine: 5 }), { at: [0, 0, 0.13], turn: [0.32, 0.18, 0] }),
]);

// The Confluence Cairn: a carved beacon plinth of sea stone, bound with gold, that carries a basin of light. Its foot is wide and
// rough, because the sea comes up to the first step.
const confluence_cairn = finish("confluence_cairn", [
  lathe([[0, 0], [0.3, 0], [0.28, 0.055], [0.225, 0.07], [0.215, 0.13], [0, 0.13]], sea, { sides: 8, crease: 25 }),
  // Boulders round the foot.
  [[0.25, 0.09, 0.4], [-0.2, 0.18, 1.7]].map(([x, y, turned]) => place(ball(0.075, dark, { sides: 6, rings: 4 }), { at: [x, y, 0.045], size: [1.2, 1, 0.8], turn: [0, 0, turned] })),
  // The shaft: eight sides, narrowing, with a waist where the golden ring holds it.
  lathe([[0.15, 0.125], [0.118, 0.33], [0.128, 0.345], [0.108, 0.5], [0.142, 0.545], [0.142, 0.575], [0, 0.575]], sea, { sides: 8, crease: 25 }),
  place(torus(0.13, 0.017, brass, { sides: 10, fine: 4 }), { at: [0, 0, 0.338] }),
  // The basin, and the light in it.
  lathe([[0.06, 0.572], [0.1, 0.61], [0.125, 0.655], [0.108, 0.655], [0, 0.63]], brass, { sides: 9, crease: 30 }),
  place(ball(0.068, lamp, { sides: 6, rings: 4 }), { at: [0, 0, 0.69] }),
]);
const all = [lighthouse, spire_monument, belfry_tower, tidal_gate, foundry_anvil, confluence_cairn];
occludeApart(all, { reach: 0.2 });
return await deliver(all, { ...params, triangles: 2800, look: [1.6, 0, 0.35], far: 5.2, apart: 1.05 });
