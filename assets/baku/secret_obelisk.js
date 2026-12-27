// The Ancient Obelisk, the other way out of a room: a slender needle of amethyst bound in gold, on an octagonal compass.
// The compass fills its cell and is low enough to stand on. The needle rises at the back of it, so that there is room before it. +y is north.
import { around, deliver, finish, lathe, loft, material, occlude, place, reset } from "./lib/kit.js";

await reset(params);
const stone = material("Violet slate", "#4a4166", { rough: 0.6 }), gold = material("Gold", "#f0bd55", { metal: 1, rough: 0.22 });
const amethyst = material("Amethyst", "#9450e8", { rough: 0.1, glow: 0.42 }), heart = material("Amethyst light", "#d9b2ff", { rough: 0.1, glow: 0.95 });

const BACK = 0.2;
const ring = (r, z, sides = 6, lean = 0) => Array.from({ length: sides }, (_, i) => { const a = Math.PI * 2 * (i + 0.5) / sides; return [Math.cos(a) * r + lean * z, Math.sin(a) * r, z]; });
const needle = (r, low, high, made, sides = 6, lean = 0) => loft([ring(r * 0.72, low, sides, lean), ring(r, low + (high - low) * 0.16, sides, lean), ring(r * 0.62, low + (high - low) * 0.8, sides, lean), ring(0.0005, high, sides, lean)], made, { around: true, crease: 4 });
const ray = (long, wide, high) => loft([[[0, -wide, 0], [0, 0, high], [0, wide, 0]], [[long, -0.002, 0], [long, 0, 0.004], [long, 0.002, 0]]], gold, { crease: 5 });

const obelisk = finish("secret_obelisk", [
  place(lathe([[0, 0], [0.47, 0], [0.47, 0.035], [0.4, 0.065], [0, 0.065]], stone, { sides: 8, crease: 20 }), { turn: [0, 0, Math.PI / 8] }),
  around(4, () => place(ray(0.4, 0.045, 0.02), { at: [0, 0, 0.065] })),
  around(4, () => place(ray(0.25, 0.035, 0.014), { at: [0, 0, 0.065] }), Math.PI / 4),
  // The needle, in a socket of gold and with a collar below its point.
  place(lathe([[0.17, 0.065], [0.17, 0.12], [0.115, 0.2], [0.09, 0.2]], gold, { sides: 8, crease: 20 }), { at: [0, BACK, 0] }),
  place(needle(0.128, 0.15, 1.42, amethyst), { at: [0, BACK, 0] }),
  place(lathe([[0.075, 1.0], [0.115, 1.03], [0.105, 1.09], [0.07, 1.1]], gold, { sides: 6, crease: 20 }), { at: [0, BACK, 0], turn: [0, 0, Math.PI / 6] }),
  // Two splinters that grew beside it.
  place(needle(0.058, 0.07, 0.56, heart, 5, 0.16), { at: [0.13, BACK + 0.02, 0] }), place(needle(0.046, 0.07, 0.42, heart, 5, -0.2), { at: [-0.13, BACK - 0.01, 0] }),
]);
occlude([obelisk], { reach: 0.24, strength: 0.7, table: false });
return await deliver([obelisk], { ...params, look: [0, 0, 0.6], far: 3.2 });
