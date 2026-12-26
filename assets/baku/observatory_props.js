// What the Last Cartographer left on the table: a sea chart, rolled up and tied with twine, and a pair of brass dividers. Both
// lie on z = 0, about their own middles.
import { ball, box, deliver, finish, lathe, loft, material, mix, occludeApart, place, plate, reset, together, torus, tube } from "./lib/kit.js";

await reset(params);
const vellum = material("Vellum", "#cdb78a", { rough: 0.92 }), inside = material("Vellum edge", "#9c8259", { rough: 0.95 });
const ink = material("Sepia ink", "#6b4a2c", { rough: 0.9 }), twine = material("Twine", "#8a6a3e", { rough: 0.95 });
const brass = material("Aged brass", "#a87c36", { metal: 1, rough: 0.42 }), steel = material("Steel", "#8b8f98", { metal: 1, rough: 0.36 });
const TURN = Math.PI * 2;

// The chart: one sheet wound into a spiral, its outer edge lifting a little, about an axis along x.
const HIGH = 0.105, LONG = 1.5;
const spiral = (x) => Array.from({ length: 28 }, (_, j) => {
  const t = j / 27, angle = t * TURN * 2.15 + 0.6, wave = 0.004 * Math.sin(x * 9 + angle * 2), r = mix(0.052, HIGH, t) + wave + (t > 0.93 ? (t - 0.93) * 0.42 : 0);
  return [x + 0.012 * Math.sin(angle * 1.7) * Math.sign(x) * (Math.abs(x) > 0.7 ? 1 : 0), Math.cos(angle) * r, HIGH + Math.sin(angle) * r];
});
const sheet = loft([-LONG / 2, -0.35, 0, 0.35, LONG / 2].map(spiral), vellum, { thick: 0.006, offset: 0, crease: 40 });
// Two lengths of twine round it, and a bow on top.
const loop = (x, r = HIGH + 0.012) => tube(Array.from({ length: 12 }, (_, i) => [x + 0.004 * (i % 2), Math.cos((i / 12) * TURN) * r, HIGH + Math.sin((i / 12) * TURN) * r]), 0.0095, twine, { fine: 0, loop: true });
const bow = (side) => tube([[0, 0, 0.218], [side * 0.05, 0.03, 0.246], [side * 0.11, 0.022, 0.24], [side * 0.112, -0.022, 0.228], [side * 0.05, -0.02, 0.226], [0, 0, 0.218]], 0.0075, twine, { fine: 0 });
const tail = (side) => tube([[0, 0, 0.218], [side * 0.03, -0.07, 0.2], [side * 0.075, -0.122, 0.13]], 0.0065, twine, { fine: 0 });
const chart = finish("chart", [
  sheet, loop(-0.024), loop(0.024), [-1, 1].map(bow), [-1, 1].map(tail), place(ball(0.019, twine, { sides: 6, rings: 4 }), { at: [0, 0, 0.222] }),
  // A neat line, inked round near either end.
  [-0.62, 0.62].map((x) => tube(Array.from({ length: 12 }, (_, i) => [x, Math.cos((i / 12) * TURN) * (HIGH + 0.0035), HIGH + Math.sin((i / 12) * TURN) * (HIGH + 0.0035)]), 0.0035, ink, { fine: 0, loop: true })),
  // A smaller chart wound inside it, showing at the ends.
  tube([[-LONG / 2 + 0.03, 0, HIGH], [LONG / 2 - 0.03, 0, HIGH]], 0.045, inside, { fine: 2 }),
]);

// The dividers lie open on their side: two long legs from a hinge, with a bowed grip over it.
const HINGE = [0, 0.42, 0.034];
const leg = (side) => together([
  loft([[0, 0.034, 0.02], [-0.16, 0.03, 0.019], [-0.4, 0.021, 0.015], [-0.52, 0.019, 0.014]].map(([y, w, h]) => Array.from({ length: 8 }, (_, j) => [Math.cos((j / 8) * TURN + 0.39) * w, y, Math.sin((j / 8) * TURN + 0.39) * h])), brass, { around: true, crease: 50 }),
  place(lathe([[0.022, 0], [0.027, 0.01], [0.027, 0.034], [0.022, 0.044]], brass, { sides: 10, crease: 20 }), { at: [0, -0.5, 0], turn: [Math.PI / 2, 0, 0] }),
  // A steel point.
  place(lathe([[0.014, 0], [0.011, 0.14], [0, 0.29]], steel, { sides: 8, crease: 50 }), { at: [0, -0.53, 0], turn: [Math.PI / 2, 0, 0] }),
  place(box([0.05, 0.012, 0.034], brass, { bevel: 0.003 }), { at: [0, -0.22, 0] }),
], { at: HINGE, turn: [0.034, 0, side * 0.3] });
const dividers = finish("dividers", [
  leg(-1), leg(1),
  place(lathe([[0, -0.03], [0.056, -0.03], [0.062, -0.02], [0.062, 0.02], [0.054, 0.032], [0.03, 0.036], [0.026, 0.046], [0, 0.048]], brass, { sides: 14, crease: 30 }), { at: HINGE }),
  place(torus(0.062, 0.0125, brass, { sides: 16, fine: 6 }), { at: [0, 0.54, 0.034] }),
  // The arc that the legs slide along, with a thumbscrew.
  tube(Array.from({ length: 9 }, (_, i) => { const a = mix(-0.42, 0.42, i / 8); return [Math.sin(a) * 0.27, 0.42 - Math.cos(a) * 0.27, 0.05]; }), 0.0085, steel, { fine: 0 }),
  place(lathe([[0.014, 0], [0.022, 0.008], [0.022, 0.026], [0.012, 0.032], [0, 0.032]], steel, { sides: 8, crease: 25 }), { at: [0.08, 0.162, 0.046] }),
]);
occludeApart([chart, dividers], { reach: 0.2 });
return await deliver([chart, dividers], { ...params, triangles: 2000, look: [0.8, 0, 0.1], far: 3.4, apart: 1.6 });
