// The Silver Lunar Astrolabe, standing on z = 0. Its dial leans back towards the player, so that it reads from in front and
// from straight above, and its silver hand points to +x, the way the tide runs. The crescent is a node of its own.
import { around, ball, band, deliver, finish, lathe, loft, material, occlude, place, plate, reset, together, torus, tube } from "./lib/kit.js";

await reset(params);
const brass = material("Brass", "#c9933a", { metal: 1, rough: 0.32 });
const aged = material("Aged brass", "#80581f", { metal: 1, rough: 0.5 });
const silver = material("Silver", "#c3cee0", { metal: 1, rough: 0.26 });
const night = material("Night enamel", "#17224c", { rough: 0.35 });
const stars = material("Star silver", "#e8f0ff", { metal: 0.6, rough: 0.3, glow: 0.35 });
const moonlight = material("Moonlight", "#c9d8f7", { metal: 0.3, rough: 0.35, glow: 0.3 });

const foot = [
  lathe([[0, 0], [0.292, 0], [0.306, 0.012], [0.306, 0.026], [0.29, 0.04], [0.236, 0.046], [0.226, 0.06], [0.14, 0.07], [0.07, 0.092], [0.044, 0.12], [0.04, 0.16], [0.056, 0.176], [0.04, 0.192], [0, 0.192]], brass, { sides: 32 }),
  band(0.244, 0.282, 0.038, 0.048, silver),
  around(16, (i) => place(plate([[-0.004, -0.014], [0.004, -0.014], [0.004, 0.014], [-0.004, 0.014]], 0.004, aged), { at: [0, 0.263, 0.0465], size: i % 4 ? 1 : [1.8, 1.2, 1] })),
];

// The dial, built flat about its middle and tilted afterwards. Its face looks up.
const RIM = 0.36;
/** The outer and the inner edge of a crescent that is open to +x. */
const crescent = (size) => {
  const arc = (x, r, from, to, steps) => Array.from({ length: steps + 1 }, (_, i) => { const a = from + ((to - from) * i) / steps; return [x + Math.cos(a) * r, Math.sin(a) * r]; });
  return [arc(0, size, Math.PI * 0.3, Math.PI * 1.7, 18), arc(size * 0.44, size * 0.83, Math.PI * 0.44, Math.PI * 1.56, 18)];
};
const TILT = { at: [0, 0, 0.375], turn: [0.62, 0, 0] };
const dial = [
  lathe([[0, -0.022], [RIM - 0.03, -0.022], [RIM - 0.03, 0], [0, 0]], night, { sides: 32, crease: 25 }),
  // The meridian ring, engraved with a division for every ten degrees.
  band(RIM - 0.042, RIM + 0.012, -0.034, 0.024, brass, { sides: 40, bevel: 0.008 }),
  around(36, (i) => place(plate([[-0.0032, -0.011], [0.0032, -0.011], [0.0032, 0.011], [-0.0032, 0.011]], 0.0035, i % 9 ? aged : silver), { at: [0, RIM - 0.0145, 0.0235], size: i % 9 ? 1 : [2.4, 1.25, 1.4] })),
  band(0.256, 0.268, 0, 0.012, silver, { sides: 36 }),
  // The ecliptic, off centre as on a real rete, and a few named stars on their pointers.
  place(band(0.158, 0.168, 0, 0.01, aged, { sides: 28 }), { at: [0.045, 0.045, 0] }),
  [[0.21, 0.16, 1], [-0.12, 0.215, 0.8], [0.235, -0.1, 0.8], [0.13, -0.205, 1.1], [-0.205, -0.13, 0.7], [0.06, 0.2, 0.6]].map(([x, y, size]) =>
    place(plate([[0, -0.02], [0.006, -0.006], [0.02, 0], [0.006, 0.006], [0, 0.02], [-0.006, 0.006], [-0.02, 0], [-0.006, -0.006]], 0.009, stars), { at: [x, y, 0], size: [size, size, 1] })),
  // The hand, pointing the way of the tide.
  plate([[0.2, -0.016], [0.43, -0.012], [0.43, -0.044], [0.545, 0], [0.43, 0.044], [0.43, 0.012], [0.2, 0.016]], 0.016, silver, { bevel: 0.004 }),
].flat(9);
place(dial.at(-1), { at: [0, 0, 0.028] });
// The throne and ring at the top, from which an astrolabe hangs, and a pivot for the axle on either side.
const crown = [
  place(plate([[-0.075, 0], [0.075, 0], [0.05, 0.03], [0.022, 0.04], [0, 0.066], [-0.022, 0.04], [-0.05, 0.03]], 0.026, brass, { bevel: 0.005 }), { at: [0, RIM + 0.004, -0.018] }),
  place(torus(0.034, 0.0075, silver, { sides: 16, fine: 6 }), { at: [0, RIM + 0.09, -0.004], turn: [0.25, 0, 0] }),
  [-1, 1].map((side) => place(ball(0.026, silver, { sides: 10, rings: 6 }), { at: [side * (RIM + 0.022), 0, -0.006] })),
];
const tilted = together([dial, crown], TILT);
// A fork carries the dial by its axle.
const fork = [-1, 1].map((side) => tube([[0, 0.02, 0.165], [side * 0.15, 0.045, 0.172], [side * 0.29, 0.035, 0.225], [side * 0.372, 0.012, 0.31], [side * 0.384, 0.002, 0.372]], [0.024, 0.02, 0.0175, 0.016, 0.018], brass, { fine: 2 }));

/** A crescent with a ridge along its middle, so that it catches the light from any side. */
function horned([outer, inner], high) {
  const ridge = outer.map(([x, y], i) => [(x * 0.55 + inner[i][0] * 0.45), (y * 0.55 + inner[i][1] * 0.45)]);
  const rows = [[outer, 0], [outer, 0.018], [ridge, high], [inner, 0.018], [inner, 0]];
  return place(loft(rows.map(([line, z]) => line.map(([x, y], i) => [x, y, i % 18 ? z : Math.min(z, 0.018)])), moonlight, { crease: 50 }), { at: [-0.045, 0, 0.001] });
}

const body = finish("astrolabe", [foot, fork, tilted]);
const moon = finish("crescent", together([
  horned(crescent(0.15), 0.045),
  place(ball(0.021, moonlight, { sides: 8, rings: 6 }), { at: [0.06, 0, 0.018] }),
], TILT));
occlude([body], { reach: 0.2 });
occlude([moon], { rays: 1 });
return await deliver([body, moon], { ...params, look: [0, 0, 0.34], far: 2.7 });
