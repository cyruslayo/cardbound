// The Prism Canyons: burnt sandstone in terraces, copper, and cut crystal. All pieces stand on z = 0 and fill one cell.
//
//   tile, wall, skirt        as in the Paper Citadel, but of layered red rock
//   emitter, lens            a hammered copper lamp that shines along +x, and its crystal, which takes the colour of its beam
//   mirror                   a crystal reflector on a turntable. Its face runs along x, so it is drawn turned by 45 degrees
//   crimson_posts, crimson_bars   what stands of the Crimson Gate, with the way through along y, and what sinks
//   seal                     a moonstone sigil in the floor
import { around, box, deliver, finish, lathe, loft, material, occludeApart, place, reset } from "./lib/kit.js";
import { crag, squareRing } from "./lib/rock.js";

await reset(params);
const sand = material("Sandstone", "#cf8a52", { rough: 0.88 }), pale = material("Pale sandstone", "#dca46c", { rough: 0.86 }), rust = material("Rust stone", "#b9683c", { rough: 0.9 });
const red = material("Red rock", "#b35c38", { rough: 0.95 }), deep = material("Deep rock", "#7d4336", { rough: 0.96 });
const copper = material("Hammered copper", "#c9713d", { metal: 1, rough: 0.36 }), worn = material("Dark copper", "#7c4a35", { metal: 1, rough: 0.5 }), brass = material("Brass", "#d6a548", { metal: 1, rough: 0.3 });
const lensGlass = material("Lens", "#ffffff", { rough: 0.15, glow: 1.1 }), silver = material("Mirror silver", "#e4ecf6", { metal: 1, rough: 0.08 }), iron = material("Dark iron", "#3a2a30", { metal: 1, rough: 0.45 });
const ruby = material("Ruby", "#ff3045", { rough: 0.2, glow: 0.9 }), moon = material("Moonstone", "#b9a6ff", { rough: 0.25, glow: 0.35 }), night = material("Night stone", "#2b2540", { rough: 0.3 });
const HALF_TURN = Math.PI / 8;

const tile = finish("tile", [
  place(box([1, 1, 0.09], rust), { at: [0, 0, 0.045] }),
  // Slabs that the wind has rounded, not squared.
  [[-0.2, 0.2, 0.57, 0.57], [0.29, 0.25, 0.39, 0.47], [-0.3, -0.29, 0.37, 0.39], [0.19, -0.245, 0.59, 0.48]].map(([x, y, w, d], i) => place(box([w, d, 0.05], i % 2 ? pale : sand, { bevel: 0.02 }), { at: [x, y, 0.095] })),
]);

/** A terrace of rock, a little uneven round its edge. */
const terrace = (low, high, half, made, seed) => loft([[half, low, 0], [half * 0.985, (low + high) / 2, 0.035], [half * 0.95, high, 0.02], [0.0001, high, 0]].map(([r, z, rough]) => squareRing(r, z, 2, rough, seed)), made, { around: true, crease: 14 });
const wall = finish("wall", [terrace(0, 0.17, 0.5, rust, 1), terrace(0.17, 0.33, 0.475, sand, 2), terrace(0.33, 0.45, 0.445, red, 3), terrace(0.45, 0.58, 0.4, pale, 4)]);

const skirt = finish("skirt", [
  crag([[0.04, 0, 0.5], [0.17, 0.1, 0.4], [0.31, 0.3, 0.3]], deep, { seed: 5 }),
  crag([[0.31, 0.3, 0.3], [0.3, 0.42, 0.2], [0.42, 0.48, 0.16], [0.41, 0.64, 0.1]], red, { seed: 5 }),
  // Terraces: each layer stands out over the one below it.
  crag([[0.41, 0.64, 0.1], [0.48, 0.69, 0.06], [0.47, 0.84, 0.04], [0.505, 0.88, 0.02], [0.5, 1, 0]], rust, { seed: 5 }),
]);

const along = (profile, made, sides, at = [0, 0, 0]) => place(lathe(profile, made, { sides, crease: 22 }), { at, turn: [0, Math.PI / 2, 0] });
const BORE = 0.33;
const emitter = finish("emitter", [
  place(box([0.66, 0.66, 0.07], worn), { at: [0, 0, 0.035] }),
  [-1, 1].map((side) => place(box([0.2, 0.07, 0.3], worn), { at: [-0.04, side * 0.245, 0.2] })),
  along([[0, 0], [0.15, 0], [0.205, 0.05], [0.215, 0.32], [0.18, 0.38], [0.19, 0.46], [0.245, 0.62], [0.215, 0.62], [0.16, 0.48], [0, 0.48]], copper, 8, [-0.3, 0, BORE]),
  along([[0.21, 0], [0.24, 0.008], [0.24, 0.04], [0.21, 0.048]], brass, 8, [-0.2, 0, BORE]),
  along([[0.21, 0], [0.24, 0.008], [0.24, 0.04], [0.21, 0.048]], brass, 8, [-0.03, 0, BORE]),
]);
const lens = finish("lens", [
  along([[0.155, 0], [0.185, 0.012], [0.185, 0.038], [0.16, 0.046]], brass, 8, [0.16, 0, BORE]),
  along([[0, 0], [0.145, 0.018], [0.175, 0.068], [0.125, 0.132], [0.052, 0.17], [0, 0.185]], lensGlass, 8, [0.18, 0, BORE]),
]);

const mirror = finish("mirror", [
  place(lathe([[0, 0], [0.36, 0], [0.36, 0.04], [0.31, 0.065], [0.31, 0.09], [0, 0.09]], brass, { sides: 12, crease: 22 }), {}),
  place(box([0.74, 0.15, 0.05], worn), { at: [0, 0, 0.11] }),
  // A slab of crystal, silvered on both sides, in a brass frame.
  place(box([0.64, 0.05, 0.46], silver, { bevel: 0.016 }), { at: [0, 0, 0.36] }),
  [-1, 1].map((side) => place(box([0.05, 0.1, 0.52], brass), { at: [side * 0.34, 0, 0.37] })),
  place(box([0.73, 0.1, 0.045], brass, { bevel: 0.012 }), { at: [0, 0, 0.62] }),
  place(lathe([[0.04, 0.64], [0.055, 0.68], [0, 0.75]], silver, { sides: 6, crease: 10 }), {}),
]);

const crimsonPosts = finish("crimson_posts", [-1, 1].map((side) => [
  place(lathe([[0, 0], [0.115, 0], [0.115, 0.05], [0.08, 0.08], [0.07, 0.5], [0.1, 0.54], [0.1, 0.58], [0, 0.58]], iron, { sides: 6, crease: 20 }), { at: [side * 0.42, 0, 0] }),
  place(lathe([[0.055, 0.575], [0.07, 0.63], [0, 0.74]], ruby, { sides: 6, crease: 10 }), { at: [side * 0.42, 0, 0] }),
]));
const crimsonBars = finish("crimson_bars", [
  [-0.24, -0.08, 0.08, 0.24].map((x) => place(lathe([[0, 0.02], [0.03, 0.05], [0.03, 0.44], [0, 0.52]], ruby, { sides: 4, crease: 10 }), { at: [x, 0, 0] })),
  [0.14, 0.38].map((z) => place(box([0.7, 0.05, 0.03], iron), { at: [0, 0, z] })),
]);

const eight = (profile, made) => place(lathe(profile, made, { sides: 8, crease: 20 }), { turn: [0, 0, HALF_TURN] });
const seal = finish("seal", [
  eight([[0, 0], [0.42, 0], [0.42, 0.02], [0.39, 0.032], [0, 0.032]], night),
  eight([[0.33, 0.032], [0.33, 0.044], [0.365, 0.044], [0.365, 0.032]], moon),
  // A crescent, laid out in quads, as an outline of this shape would be filled in.
  (() => {
    const arc = (x, r, from, to) => Array.from({ length: 9 }, (_, i) => { const a = from + ((to - from) * i) / 8; return [x + Math.cos(a) * r, Math.sin(a) * r]; });
    const outer = arc(0, 0.22, Math.PI * 0.3, Math.PI * 1.7), inner = arc(0.1, 0.18, Math.PI * 0.44, Math.PI * 1.56);
    return loft([outer.map(([x, y]) => [x - 0.02, y, 0.032]), outer.map(([x, y], i) => [(x + inner[i][0]) / 2 - 0.02, (y + inner[i][1]) / 2, 0.055]), inner.map(([x, y]) => [x - 0.02, y, 0.032])], moon, { crease: 10 });
  })(),
]);

const kit = [tile, wall, skirt, emitter, lens, mirror, crimsonPosts, crimsonBars, seal];
occludeApart(kit, { reach: 0.3, strength: 0.72, table: false });
return await deliver(kit, { ...params, look: [2.4, -1.6, 0.1], far: 5.6, apart: 1.6 });
