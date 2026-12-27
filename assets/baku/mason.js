// The Iron Mason — plinth-free, articulated 7-node rig of weathered steel and burnished brass.
// Faces +y (north in Blender -> -z in glTF), heavy armored boots planted flat on z = 0.
// Brightened upper armor & brass pauldrons pop cleanly against dark Shoals basalt.
// Nodes: pelvis, torso, head, arm_l, arm_r, leg_l, leg_r
import { ball, box, deliver, finish, lathe, material, occlude, place, reset, tube } from "./lib/kit.js";

await reset(params);
const steel = material("Weathered steel", "#707b8a", { metal: 0.48, rough: 0.44 });
const basalt = material("Basalt", "#525a66", { rough: 0.56 });
const dark = material("Dark iron", "#363a42", { metal: 0.9, rough: 0.46 });
const brass = material("Burnished brass", "#dfa744", { metal: 1, rough: 0.26 });
const bright = material("Bright brass", "#f5cb6c", { metal: 1, rough: 0.2 });
const ember = material("Furnace glow", "#ff9c38", { rough: 0.34, glow: 2.6 });

const flats = (sides) => Math.PI / sides;
const eight = (profile, made, sides = 8) => place(lathe(profile, made, { sides, crease: 24 }), { turn: [0, 0, flats(sides)] });
const rivet = (at, turn, made = bright) => place(lathe([[0.014, 0], [0.011, 0.009], [0, 0.013]], made, { sides: 6, crease: 60 }), { at, turn });
const front = [-Math.PI / 2, 0, 0], back = [Math.PI / 2, 0, 0];
const both = (make) => [-1, 1].flatMap(make);

// ---- Pelvis (pivot at [0, 0, 0.22], tucked hip drums) ----
const pelvisNode = finish("pelvis", [
  place(box([0.34, 0.22, 0.095], basalt, { bevel: 0.018 }), { at: [0, 0, 0.222] }),
  place(box([0.36, 0.24, 0.032], brass, { bevel: 0.008 }), { at: [0, 0, 0.256] }),
  both((side) => place(ball(0.068, dark, { sides: 8, rings: 4 }), { at: [side * 0.125, 0, 0.215] })),
]);

// ---- Legs (flat armored boots directly on z = 0; hip pivots at [±0.125, 0, 0.22]) ----
function makeLeg(side, name) {
  return finish(name, [
    place(ball(0.062, dark, { sides: 7, rings: 4 }), { at: [side * 0.125, 0, 0.215] }),
    place(box([0.132, 0.15, 0.14], steel, { bevel: 0.018 }), { at: [side * 0.125, 0, 0.148] }),
    place(box([0.144, 0.164, 0.03], brass, { bevel: 0.007 }), { at: [side * 0.125, 0, 0.132] }),
    // Heavy boot sitting flush on z = 0.
    place(box([0.172, 0.245, 0.078], basalt, { bevel: 0.018 }), { at: [side * 0.125, 0.03, 0.039] }),
    place(box([0.176, 0.056, 0.048], brass, { bevel: 0.009 }), { at: [side * 0.125, 0.132, 0.032] }),
  ]);
}
const legLNode = makeLeg(-1, "leg_l");
const legRNode = makeLeg(1, "leg_r");

// ---- Torso (pivot at [0, 0, 0.25], tucked shoulder sockets) ----
const torsoNode = finish("torso", [
  place(eight([[0, 0], [0.152, 0], [0.172, 0.045], [0.22, 0.17], [0.226, 0.245], [0.184, 0.295], [0, 0.3]], steel), { at: [0, 0, 0.235], turn: [0, 0, flats(8)], size: [1.06, 0.82, 1] }),
  place(eight([[0.155, 0], [0.19, 0], [0.194, 0.034], [0.164, 0.038]], brass), { at: [0, 0, 0.252], turn: [0, 0, flats(8)], size: [1.06, 0.84, 1] }),
  place(eight([[0.204, 0], [0.236, 0.004], [0.236, 0.034], [0.204, 0.038]], brass), { at: [0, 0, 0.455], turn: [0, 0, flats(8)], size: [1.06, 0.84, 1] }),
  // Tucked shoulder balls inside torso sides.
  both((side) => place(ball(0.072, dark, { sides: 8, rings: 4 }), { at: [side * 0.225, 0, 0.472] })),
  // The furnace: bright brass frame + stronger glowing core.
  place(box([0.174, 0.052, 0.128], brass, { bevel: 0.014, segments: 2 }), { at: [0, 0.154, 0.376] }),
  place(box([0.132, 0.022, 0.088], ember), { at: [0, 0.173, 0.376] }),
  [-0.034, 0, 0.034].map((x) => place(box([0.012, 0.014, 0.094], dark), { at: [x, 0.182, 0.376] })),
  both((side) => [0.326, 0.426].map((z) => rivet([side * 0.074, 0.178, z], front))),
  both((side) => rivet([side * 0.132, 0.162, 0.472], front)),
  // Back boiler & dual brass stacks.
  place(box([0.204, 0.072, 0.17], dark, { bevel: 0.02 }), { at: [0, -0.176, 0.394] }),
  both((side) => [
    place(eight([[0.03, 0], [0.026, 0.14], [0.038, 0.15], [0.038, 0.174], [0.022, 0.174], [0.02, 0.13]], brass), { at: [side * 0.058, -0.188, 0.452] }),
    rivet([side * 0.072, -0.212, 0.344], back), rivet([side * 0.072, -0.212, 0.444], back),
  ]),
]);

// ---- Arms (shoulder pivots at [±0.23, 0, 0.48]) ----
function makeArm(side, name) {
  return finish(name, [
    // Tucked shoulder joint ball.
    place(ball(0.068, dark, { sides: 8, rings: 4 }), { at: [side * 0.23, 0, 0.472] }),
    // Bright burnished-brass pauldron caps over steel shoulders.
    place(box([0.172, 0.232, 0.11], steel, { bevel: 0.022 }), { at: [side * 0.274, 0, 0.515], turn: [0, side * 0.15, 0] }),
    place(box([0.162, 0.248, 0.036], bright, { bevel: 0.008 }), { at: [side * 0.28, 0, 0.55], turn: [0, side * 0.15, 0] }),
    [-0.08, 0, 0.08].map((y) => rivet([side * 0.292, y, 0.566], [0, side * 0.15, 0])),
    tube([[side * 0.286, 0.0, 0.48], [side * 0.304, 0.012, 0.39], [side * 0.298, 0.06, 0.315]], [0.052, 0.044, 0.048], dark, { fine: 1 }),
    place(ball(0.054, brass, { sides: 8, rings: 4 }), { at: [side * 0.304, 0.012, 0.39] }),
    place(eight([[0.058, 0], [0.068, 0.012], [0.068, 0.05], [0.056, 0.06]], brass), { at: [side * 0.298, 0.068, 0.272], turn: [0.25, 0, flats(8)] }),
    // Blocky steel fists.
    place(box([0.122, 0.126, 0.106], steel, { bevel: 0.018 }), { at: [side * 0.298, 0.098, 0.226] }),
    [-0.036, 0, 0.036].map((z) => place(box([0.106, 0.036, 0.026], dark, { bevel: 0.005 }), { at: [side * 0.298, 0.168, 0.226 + z] })),
    place(box([0.03, 0.07, 0.04], dark, { bevel: 0.007 }), { at: [side * 0.232, 0.13, 0.244] }),
  ]);
}
const armLNode = makeArm(-1, "arm_l");
const armRNode = makeArm(1, "arm_r");

// ---- Head (neck pivot at [0, 0.015, 0.51]) ----
const headNode = finish("head", [
  place(eight([[0.078, 0], [0.088, 0.012], [0.088, 0.034], [0.072, 0.046]], brass), { at: [0, 0.01, 0.525] }),
  place(box([0.168, 0.152, 0.122], steel, { bevel: 0.02 }), { at: [0, 0.02, 0.614] }),
  place(box([0.128, 0.046, 0.046], dark, { bevel: 0.01 }), { at: [0, 0.092, 0.58] }),
  place(box([0.132, 0.014, 0.026], dark), { at: [0, 0.096, 0.625] }),
  both((side) => place(box([0.038, 0.017, 0.018], ember), { at: [side * 0.036, 0.102, 0.625] })),
  place(box([0.2, 0.188, 0.036], brass, { bevel: 0.009 }), { at: [0, 0.026, 0.664] }),
  [-0.078, 0, 0.078].map((x) => place(box([0.04, 0.03, 0.038], bright, { bevel: 0.006 }), { at: [x, 0.098, 0.696] })),
  both((side) => place(box([0.03, 0.04, 0.034], bright, { bevel: 0.006 }), { at: [side * 0.08, -0.02, 0.695] })),
  place(eight([[0.05, 0], [0.036, 0.024], [0, 0.03]], dark), { at: [0, 0.01, 0.68] }),
]);

const parts = [pelvisNode, torsoNode, headNode, armLNode, armRNode, legLNode, legRNode];
occlude(parts, { reach: 0.24, strength: 0.78, gradient: true });
return await deliver(parts, { ...params, triangles: 3000, look: [0, 0, 0.34], far: 2.1 });
