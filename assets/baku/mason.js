// The Iron Mason: a broad tabletop automaton of basalt and burnished brass. It faces +y, and stands on z = 0.
import { around, ball, box, deliver, finish, lathe, material, occlude, place, plate, reset, tube } from "./lib/kit.js";

await reset(params);
const basalt = material("Basalt", "#4b4f58", { rough: 0.62 });
const dark = material("Dark iron", "#33343a", { metal: 1, rough: 0.5 });
const brass = material("Burnished brass", "#c78f3c", { metal: 1, rough: 0.3 });
const bright = material("Bright brass", "#e6b75a", { metal: 1, rough: 0.24 });
const ember = material("Furnace glow", "#ff8a26", { rough: 0.4, glow: 2.2 });

const flats = (sides) => Math.PI / sides;
const eight = (profile, made, sides = 8) => place(lathe(profile, made, { sides, crease: 24 }), { turn: [0, 0, flats(sides)] });
const rivet = (at, turn, made = bright) => place(lathe([[0.014, 0], [0.011, 0.009], [0, 0.013]], made, { sides: 6, crease: 60 }), { at, turn });
const front = [-Math.PI / 2, 0, 0], back = [Math.PI / 2, 0, 0];
const both = (make) => [-1, 1].flatMap(make);

// A square plinth of iron, like a chess piece's, that carries his weight.
const plinth = [
  place(box([0.56, 0.46, 0.045], dark, { bevel: 0.014, segments: 2 }), { at: [0, 0, 0.0225] }),
  place(box([0.5, 0.4, 0.024], brass, { bevel: 0.007 }), { at: [0, 0, 0.056] }),
];

const legs = both((side) => [
  place(box([0.17, 0.25, 0.075], basalt, { bevel: 0.018 }), { at: [side * 0.125, 0.03, 0.105] }),
  place(box([0.176, 0.05, 0.05], brass, { bevel: 0.01 }), { at: [side * 0.125, 0.14, 0.096] }),
  place(box([0.13, 0.15, 0.13], basalt, { bevel: 0.018 }), { at: [side * 0.115, 0, 0.2] }),
  place(box([0.142, 0.162, 0.03], brass, { bevel: 0.007 }), { at: [side * 0.115, 0, 0.176] }),
]);

// A barrel chest, wider at the shoulders, banded with brass.
const torso = [
  place(eight([[0, 0], [0.15, 0], [0.165, 0.04], [0.215, 0.17], [0.222, 0.25], [0.18, 0.305], [0, 0.31]], basalt), { at: [0, 0, 0.245], turn: [0, 0, flats(8)], size: [1.06, 0.8, 1] }),
  place(eight([[0.15, 0], [0.186, 0], [0.19, 0.035], [0.16, 0.04]], brass), { at: [0, 0, 0.262], turn: [0, 0, flats(8)], size: [1.06, 0.82, 1] }),
  place(eight([[0.2, 0], [0.232, 0.004], [0.232, 0.032], [0.2, 0.036]], brass), { at: [0, 0, 0.47], turn: [0, 0, flats(8)], size: [1.06, 0.82, 1] }),
  // The furnace: a brass frame with glowing slots, proud of the chest.
  place(box([0.17, 0.05, 0.125], brass, { bevel: 0.014, segments: 2 }), { at: [0, 0.152, 0.392] }),
  place(box([0.128, 0.02, 0.085], ember), { at: [0, 0.171, 0.392] }),
  [-0.034, 0, 0.034].map((x) => place(box([0.012, 0.014, 0.092], dark), { at: [x, 0.18, 0.392] })),
  both((side) => [0.342, 0.442].map((z) => rivet([side * 0.072, 0.176, z], front))),
  both((side) => rivet([side * 0.13, 0.158, 0.486], front)),
  // A boiler on his back, with two short stacks.
  place(box([0.2, 0.07, 0.17], dark, { bevel: 0.02 }), { at: [0, -0.175, 0.41] }),
  both((side) => [
    place(eight([[0.03, 0], [0.026, 0.14], [0.036, 0.15], [0.036, 0.172], [0.022, 0.172], [0.02, 0.13]], brass), { at: [side * 0.056, -0.186, 0.468] }),
    rivet([side * 0.07, -0.21, 0.36], back), rivet([side * 0.07, -0.21, 0.46], back),
  ]),
];

const arms = both((side) => [
  // Square pauldrons, each with a raised brass plate.
  place(box([0.17, 0.23, 0.115], basalt, { bevel: 0.026, segments: 2 }), { at: [side * 0.272, 0, 0.535], turn: [0, side * 0.16, 0] }),
  place(box([0.15, 0.246, 0.032], brass, { bevel: 0.008 }), { at: [side * 0.276, 0, 0.568], turn: [0, side * 0.16, 0] }),
  [-0.08, 0, 0.08].map((y) => rivet([side * 0.288, y, 0.582], [0, side * 0.16, 0])),
  tube([[side * 0.29, 0.0, 0.5], [side * 0.306, 0.012, 0.41], [side * 0.3, 0.06, 0.335]], [0.05, 0.043, 0.047], dark, { fine: 2 }),
  place(ball(0.052, brass, { sides: 8, rings: 5 }), { at: [side * 0.306, 0.012, 0.41] }),
  place(eight([[0.058, 0], [0.066, 0.012], [0.066, 0.05], [0.055, 0.06]], brass), { at: [side * 0.3, 0.068, 0.29], turn: [0.25, 0, flats(8)] }),
  // Blocky fists: a palm, four knuckles and a thumb.
  place(box([0.12, 0.125, 0.105], basalt, { bevel: 0.018 }), { at: [side * 0.3, 0.098, 0.245] }),
  [-0.042, -0.014, 0.014, 0.042].map((z) => place(box([0.106, 0.036, 0.024], dark, { bevel: 0.006 }), { at: [side * 0.3, 0.168, 0.245 + z] })),
  place(box([0.03, 0.07, 0.04], dark, { bevel: 0.007 }), { at: [side * 0.234, 0.13, 0.262] }),
]);

// A flat, crowned brow over two embers, with an iron jaw.
const head = [
  place(eight([[0.075, 0], [0.085, 0.012], [0.085, 0.03], [0.07, 0.04]], brass), { at: [0, 0.01, 0.545] }),
  place(box([0.165, 0.15, 0.12], basalt, { bevel: 0.022, segments: 2 }), { at: [0, 0.02, 0.632] }),
  place(box([0.126, 0.045, 0.045], dark, { bevel: 0.01 }), { at: [0, 0.092, 0.598] }),
  place(box([0.13, 0.014, 0.026], dark), { at: [0, 0.095, 0.643] }),
  both((side) => place(box([0.036, 0.016, 0.017], ember), { at: [side * 0.036, 0.1, 0.643] })),
  place(box([0.196, 0.185, 0.034], brass, { bevel: 0.009 }), { at: [0, 0.026, 0.682] }),
  // The crown: five square teeth in front and at the sides, a mason's wall in small.
  [-0.076, 0, 0.076].map((x) => place(box([0.04, 0.03, 0.038], bright, { bevel: 0.006 }), { at: [x, 0.098, 0.714] })),
  both((side) => place(box([0.03, 0.04, 0.034], bright, { bevel: 0.006 }), { at: [side * 0.08, -0.02, 0.713] })),
  place(eight([[0.05, 0], [0.036, 0.024], [0, 0.03]], dark), { at: [0, 0.01, 0.698] }),
];

const figure = finish("mason", [plinth, legs, torso, arms, head]);
occlude([figure]);
return await deliver([figure], { ...params, look: [0, 0, 0.34], far: 2.1 });
