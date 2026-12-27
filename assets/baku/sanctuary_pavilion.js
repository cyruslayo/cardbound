// A Sanctuary: a round pavilion of carved stone, open to the sun on all sides, under the brass arches of an astrolabe. One of them holds many rooms.
// Its ring is so high that whoever stands in it is seen beneath, from where the game looks.
// It stands on z = 0 round the middle of its cell, and is a little wider than that: whoever comes in stands on the star in its floor. +y is north.
import { around, band, deliver, finish, lathe, loft, material, occlude, place, reset, torus, tube } from "./lib/kit.js";

await reset(params);
const stone = material("Sunlit limestone", "#f3e3c0", { rough: 0.8 }), pale = material("Dressed limestone", "#fbf1d8", { rough: 0.74 });
const brass = material("Brass", "#e0ac48", { metal: 1, rough: 0.24 }), lapis = material("Night enamel", "#1f3f7a", { rough: 0.3 }), light = material("Star", "#ffd98a", { rough: 0.2, glow: 0.9 });

const POST = 0.545, RING = 1.52;
const ray = (long, wide, high) => loft([[[0.0, -wide, 0], [0.0, 0, high], [0.0, wide, 0]], [[long, -0.002, 0], [long, 0, 0.004], [long, 0.002, 0]]], brass, { crease: 5 });
/** Half a circle over the ring, on its two feet at `a` and across from it. */
const arch = (a, high, thick) => tube(Array.from({ length: 9 }, (_, i) => { const t = Math.PI * i / 8, r = Math.cos(t) * POST; return [Math.cos(a) * r, Math.sin(a) * r, RING + 0.06 + Math.sin(t) * high]; }), thick, brass, { fine: 0 });

const pavilion = finish("sanctuary_pavilion", [
  // Two round steps, and a night sky let into the floor.
  lathe([[0, 0], [0.69, 0], [0.69, 0.045], [0.61, 0.045], [0.61, 0.085], [0.43, 0.085]], stone, { sides: 12, crease: 20 }),
  lathe([[0.43, 0.085], [0, 0.085]], lapis, { sides: 12, crease: 20 }),
  around(4, () => place(ray(0.4, 0.075, 0.022), { at: [0, 0, 0.085] })),
  around(4, () => place(ray(0.27, 0.05, 0.016), { at: [0, 0, 0.085] }), Math.PI / 4),
  // Four posts on the corners, so that every way in is free.
  around(4, () => place(lathe([[0.085, 0.085], [0.05, 0.17], [0.045, 1.36], [0.09, RING - 0.04]], pale, { sides: 6, crease: 30 }), { at: [POST, 0, 0] }), Math.PI / 4),
  band(POST - 0.075, POST + 0.085, RING - 0.04, RING + 0.06, stone, { sides: 12 }),
  // The astrolabe: two arches that cross, the leaning circle of the sun, and a star at the top.
  arch(Math.PI / 4, 0.56, 0.027), arch(-Math.PI / 4, 0.56, 0.027),
  place(torus(0.4, 0.02, brass, { sides: 12, fine: 4 }), { at: [0, 0, RING + 0.27], turn: [0.42, 0.2, 0] }),
  lathe([[0, RING + 0.6], [0.085, RING + 0.74], [0, RING + 0.98]], light, { sides: 4, crease: 4 }),
]);
occlude([pavilion], { reach: 0.32, strength: 0.7, table: false });
return await deliver([pavilion], { ...params, look: [0, 0, 1.1], far: 4.8 });
