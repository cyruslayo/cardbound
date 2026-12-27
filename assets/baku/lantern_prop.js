// The Observatory Brass Lantern, standing on z = 0. Its lens looks along +x, across the cards, from 0.44 above the table.
// The glowing glass is a node of its own, "flame", so that the game can make it flicker.
import { around, ball, band, deliver, finish, lathe, material, occlude, place, plate, reset, torus, tube } from "./lib/kit.js";

await reset(params);
const brass = material("Brass", "#d09a3c", { metal: 1, rough: 0.28 });
const aged = material("Aged brass", "#7d5520", { metal: 1, rough: 0.48 });
const soot = material("Soot", "#1c120a", { rough: 0.9 });
const glass = material("Amber glass", "#ff9a2c", { rough: 0.2, glow: 0.85 });
const lens = material("Lens", "#ffdf9a", { rough: 0.15, glow: 1.6 });

const SIDES = 24;
const pedestal = [
  around(6, () => place(ball(0.034, brass, { sides: 8, rings: 4, squash: [1, 1, 0.8] }), { at: [0.268, 0, 0.0272] })),
  lathe([[0, 0.034], [0.31, 0.034], [0.322, 0.044], [0.322, 0.056], [0.308, 0.066], [0, 0.066]], aged, { sides: SIDES }),
  // It flares in a long curve from the foot to the gallery.
  lathe([[0, 0.066], [0.292, 0.066], [0.232, 0.096], [0.188, 0.122], [0.17, 0.15], [0.178, 0.17], [0.222, 0.184], [0.236, 0.196], [0.23, 0.216], [0, 0.216]], brass, { sides: SIDES }),
  // Petals round the flare.
  around(10, () => place(plate([[0, -0.026], [0.05, -0.03], [0.086, 0], [0.05, 0.03], [0, 0.026]], 0.008, aged), { at: [0.186, 0, 0.128], turn: [0, 0.6, 0] })),
];
const cage = [
  around(8, () => tube([[0.214, 0, 0.21], [0.226, 0, 0.32], [0.229, 0, 0.44], [0.226, 0, 0.56], [0.212, 0, 0.67]], [0.015, 0.0105, 0.0125, 0.0105, 0.015], brass, { fine: 1 }), Math.PI / 8),
  [0.315, 0.565].map((z) => band(0.216, 0.236, z - 0.008, z + 0.008, aged, { sides: SIDES })),
];
// The lens in its hood, held by the two ribs on either side.
const hood = [
  place(lathe([[0.118, -0.05], [0.136, -0.05], [0.142, 0.02], [0.162, 0.062], [0.162, 0.074], [0.144, 0.074], [0.122, 0.03], [0.118, -0.05]], brass, { sides: 20 }), { at: [0.238, 0, 0.44], turn: [0, Math.PI / 2, 0] }),
  around(4, () => place(ball(0.013, aged, { sides: 6, rings: 3 }), { at: [0.153, 0, 0] })).map((ob) => {
    const { x, y } = ob.location;
    return place(ob, { at: [0.313, x, 0.44 + y] });
  }),
];
const chimney = [
  lathe([[0, 0.66], [0.226, 0.66], [0.254, 0.672], [0.25, 0.69], [0.196, 0.702], [0.19, 0.716], [0.19, 0.768], [0.2, 0.774], [0, 0.774]], brass, { sides: SIDES }),
  // Vents, cut dark into the collar.
  around(10, () => place(plate([[-0.022, 0], [0.022, 0], [0.022, 0.024], [0.012, 0.037], [-0.012, 0.037], [-0.022, 0.024]], 0.006, soot), { at: [0, -0.188, 0.72], turn: [Math.PI / 2, 0, 0] })),
  // A dome with a rolled eave, and a little cupola over the flue.
  lathe([[0, 0.774], [0.228, 0.77], [0.238, 0.778], [0.23, 0.79], [0.206, 0.822], [0.168, 0.858], [0.118, 0.886], [0.07, 0.898], [0.058, 0.904], [0, 0.904]], brass, { sides: SIDES }),
  around(8, () => tube([[0.222, 0, 0.8], [0.172, 0, 0.862], [0.12, 0, 0.892], [0.064, 0, 0.905]], [0.0075, 0.0065, 0.006, 0.005], aged, { fine: 0 })),
  lathe([[0, 0.9], [0.042, 0.9], [0.042, 0.93], [0.062, 0.936], [0.05, 0.956], [0.022, 0.972], [0.016, 0.984], [0.022, 0.994], [0, 1.004]], aged, { sides: 12 }),
];
const ring = place(torus(0.072, 0.0105, brass, { sides: 20, fine: 5 }), { at: [0, 0, 1.068], turn: [Math.PI / 2 - 0.12, 0, 0.35] });

const body = finish("lantern", [pedestal, cage, hood, chimney, ring]);
const flame = finish("flame", [
  lathe([[0, 0.214], [0.168, 0.214], [0.19, 0.28], [0.2, 0.4], [0.198, 0.5], [0.186, 0.6], [0.168, 0.664], [0, 0.664]], glass, { sides: 16, crease: 60 }),
  place(lathe([[0, 0.028], [0.06, 0.021], [0.122, 0]], lens, { sides: 20, crease: 80 }), { at: [0.244, 0, 0.44], turn: [0, Math.PI / 2, 0] }),
]);
occlude([body], { reach: 0.2 });
occlude([flame], { rays: 1 });
return await deliver([body, flame], { ...params, look: [0, 0, 0.52], far: 3.4 });
