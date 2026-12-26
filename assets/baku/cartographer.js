// The Cloaked Cartographer, on a brass compass plinth. It faces +y (north on its compass), and stands on z = 0.
import { around, ball, band, box, clamp, curve, deliver, finish, lathe, loft, material, mix, occlude, place, plate, reset, together, tube } from "./lib/kit.js";

await reset(params);
const brass = material("Brass", "#c98f35", { metal: 1, rough: 0.32 });
const enamel = material("Cream enamel", "#fff0d0", { rough: 0.45 });
const cloth = material("Crimson wool", "#c4231b", { rough: 0.85 });
const hem = material("Ochre trim", "#e0a53a", { rough: 0.7 });
const tunic = material("Teal tunic", "#2f6470", { rough: 0.85 });
const leather = material("Saddle leather", "#7a441f", { rough: 0.5 });
const felt = material("Umber felt", "#9a6432", { rough: 0.8 });
const skin = material("Skin", "#d99a6c", { rough: 0.6 });
const paper = material("Vellum", "#f3e2b8", { rough: 0.8 });
const flame = material("Lantern glass", "#ffa53c", { rough: 0.3, glow: 1.4 });

/** Out from the middle, by an angle from the front. */
const out = (angle, r, z) => [Math.sin(angle) * r, Math.cos(angle) * r, z];

// The compass: a stepped brass plinth with an enamel ring, eight pips and a needle to the front.
const NORTH = Math.PI / 2;
const plinth = [
  lathe([[0, 0], [0.236, 0], [0.25, 0.012], [0.25, 0.03], [0.238, 0.043], [0.2, 0.046], [0.193, 0.06], [0, 0.06]], brass, { sides: 28, crease: 25 }),
  lathe([[0.231, 0.043], [0.231, 0.0505], [0.201, 0.0505]], enamel, { sides: 28, crease: 25 }),
  around(8, (i) => place(plate([[0.204, -0.007], [0.229, 0], [0.204, 0.007]], 0.006, leather), { at: [0, 0, 0.049], size: i % 2 ? [1, 0.7, 1] : [1, 1.5, 1] }), NORTH),
  place(plate([[-0.03, 0], [0.03, 0], [0, 0.055]], 0.02, brass, { bevel: 0.004 }), { at: [0, 0.225, 0.034] }),
];

// The cloak: open at the front, falling in folds, and swept back at the hem.
const FOOT = 0.068, NECK = 0.468;
const WIDE = [[0, 0.178], [0.2, 0.152], [0.5, 0.126], [0.8, 0.112], [0.92, 0.092], [1, 0.058]];
const cloakAt = (angle, z, lift = 0) => {
  const t = (z - FOOT) / (NECK - FOOT), loose = clamp(1 - t) ** 1.25;
  const folds = 0.02 * loose * Math.cos(9 * angle + 0.9 * Math.sin(2 * angle) + 1.6 * t), swept = 1 + 0.2 * loose * clamp(-Math.cos(angle));
  return out(angle, (curve(WIDE, t) + folds + lift) * swept, z);
};
const COLUMNS = 32, HEM = 0.055, ROWS = [HEM, 0.27, 0.55, 0.82, 1];
const cloakRow = (t, lift = 0) => Array.from({ length: COLUMNS }, (_, j) => {
  const gap = mix(0.5, 0.1, t ** 0.7), angle = mix(gap, Math.PI * 2 - gap, j / (COLUMNS - 1));
  // The front edges roll outwards.
  const edge = Math.min(j, COLUMNS - 1 - j) / 3;
  return cloakAt(angle, mix(FOOT, NECK, t), lift + 0.014 * clamp(1 - edge) * (1 - t));
});
const cloak = [
  loft(ROWS.map((t) => cloakRow(t)), cloth, { thick: 0.012, offset: -1 }),
  loft([0, HEM].map((t) => cloakRow(t, 0.003)), hem, { thick: 0.014, offset: -1 }),
];

// A short cape over the shoulders, scalloped by the same folds.
const capeRow = (t) => Array.from({ length: 24 }, (_, j) => {
  const angle = mix(0.16, Math.PI * 2 - 0.16, j / 23), wave = Math.cos(6 * angle + 0.5) * (1 - t);
  return out(angle, curve([[0, 0.152], [0.4, 0.138], [0.75, 0.104], [1, 0.054]], t) + 0.009 * wave, mix(0.352, 0.478, t) + 0.01 * wave - 0.02 * (1 - t) * clamp(-Math.cos(angle)));
});
const cape = loft([0, 0.35, 0.7, 1].map(capeRow), cloth, { thick: 0.012, offset: 1 });
const collar = place(lathe([[0.05, 0], [0.074, 0.008], [0.072, 0.03], [0.05, 0.042]], hem, { sides: 14, crease: 80 }), { at: [0, 0.004, 0.462], turn: [-0.12, 0, 0] });

// What the open front shows: a belted tunic, and boots.
const body = [
  lathe([[0, 0.11], [0.098, 0.115], [0.088, 0.2], [0.074, 0.27], [0.08, 0.38], [0.04, 0.47], [0, 0.47]], tunic, { sides: 12, crease: 60 }),
  lathe([[0.07, 0.252], [0.088, 0.252], [0.088, 0.28], [0.07, 0.28]], leather, { sides: 14, crease: 25 }),
  place(box([0.03, 0.01, 0.034], brass, { bevel: 0.004 }), { at: [0, 0.088, 0.266] }),
  [-1, 1].flatMap((side) => [
    tube([[side * 0.044, 0.05, 0.062], [side * 0.042, 0.05, 0.14]], [0.034, 0.03], leather, { fine: 1 }),
    place(ball(0.036, leather, { sides: 8, rings: 4, squash: [0.95, 1.6, 0.8] }), { at: [side * 0.046, 0.075, 0.078] }),
  ]),
];

const face = [
  place(ball(0.06, skin, { sides: 12, rings: 7, squash: [0.95, 1, 1.12] }), { at: [0, 0.008, 0.532] }),
  place(ball(0.014, skin, { sides: 6, rings: 4, squash: [0.9, 1.3, 1] }), { at: [0, 0.07, 0.528] }),
  // A short grey beard.
  place(ball(0.046, paper, { sides: 8, rings: 5, squash: [1, 0.7, 1.1] }), { at: [0, 0.042, 0.497] }),
];

// The surveyor's hat: a wide brim that dips before and behind, and a tall pinched crown.
const brimAt = (angle, r) => {
  const far = clamp((r - 0.06) / 0.1);
  return out(angle, r * (1 + 0.05 * Math.cos(2 * angle)), 0.024 * far ** 1.6 * (0.35 - 1.2 * Math.cos(2 * angle) - 0.25 * Math.cos(angle)));
};
const crownAt = (angle, t) => {
  const pinch = t > 0.8 ? 1 - 0.22 * Math.cos(angle) ** 2 * clamp((t - 0.8) * 5) : 1;
  return out(angle, curve([[0, 0.071], [0.5, 0.061], [0.85, 0.052], [1, 0.03]], t) * pinch, 0.115 * t - (t === 1 ? 0.018 : 0));
};
const sweep = (count, make) => Array.from({ length: count }, (_, j) => make((j / count) * Math.PI * 2));
const hat = together([
  loft([0.05, 0.1, 0.138, 0.162].map((r) => sweep(24, (a) => brimAt(a, r))), felt, { around: true, thick: 0.01, offset: 0 }),
  loft([...[0, 0.45, 0.85, 0.95, 1].map((t) => sweep(16, (a) => crownAt(a, t))), sweep(16, (a) => out(a, 0.00001, 0.09))], felt, { around: true, crease: 70 }),
  loft([0.03, 0.27].map((t) => sweep(16, (a) => { const [x, y, z] = crownAt(a, t); return [x * 1.06, y * 1.06, z]; })), hem, { around: true, thick: 0.006, offset: 0 }),
  // A quill in the band.
  place(plate([[0, 0], [0.012, 0.03], [0.016, 0.075], [0, 0.125], [-0.012, 0.07], [-0.008, 0.03]], 0.004, enamel), { at: [-0.068, -0.012, 0.03], turn: [1.25, 0, 0.35] }),
], { at: [0, 0.002, 0.566], turn: [0.09, 0.2, -0.12] });

// The right arm holds a small brass lantern out in front.
const HAND = [0.132, 0.22, 0.4];
const arm = [
  tube([[0.075, 0.03, 0.41], [0.136, 0.09, 0.368], [0.142, 0.155, 0.37], [0.136, 0.197, 0.391]], [0.036, 0.04, 0.036, 0.034], cloth, { fine: 2 }),
  tube([[0.137, 0.189, 0.388], [0.134, 0.204, 0.395]], 0.037, hem, { fine: 2 }),
  place(ball(0.021, skin, { sides: 8, rings: 6 }), { at: HAND }),
];
const lamp = together([
  tube(Array.from({ length: 7 }, (_, i) => [Math.cos((i / 6) * Math.PI) * 0.022, 0, 0.108 + Math.sin((i / 6) * Math.PI) * 0.03]), 0.0042, brass, { fine: 0 }),
  lathe([[0, 0], [0.034, 0], [0.034, 0.01], [0, 0.02]], brass, { sides: 8, crease: 25 }),
  lathe([[0, 0.02], [0.03, 0.02], [0.036, 0.045], [0.028, 0.082], [0, 0.082]], flame, { sides: 8 }),
  lathe([[0, 0.082], [0.029, 0.08], [0.024, 0.094], [0.012, 0.108], [0, 0.112]], brass, { sides: 8, crease: 25 }),
  around(4, () => tube([[0.031, 0, 0.012], [0.037, 0, 0.045], [0.028, 0, 0.086]], 0.0042, brass, { fine: 0 }), Math.PI / 4),
], { at: [HAND[0], HAND[1] + 0.004, HAND[2] - 0.142], size: 1.08 });

// A satchel on the left hip, its strap across the cloak, and a rolled chart.
const strapRow = (width) => Array.from({ length: 20 }, (_, j) => {
  const angle = (j / 20) * Math.PI * 2, z = 0.318 + 0.105 * Math.sin(angle) + width;
  const front = clamp(Math.cos(angle)) ** 4; // Over the open front it follows the tunic, a little proud.
  const [x, y] = cloakAt(angle, z, mix(0.01, 0.004, front));
  return [x, y, z];
});
const satchel = [
  loft([-0.014, 0.014].map(strapRow), leather, { around: true, thick: 0.009, offset: 0, crease: 30 }),
  together([
    place(box([0.05, 0.118, 0.092], leather, { bevel: 0.012 }), {}),
    place(box([0.056, 0.124, 0.05], felt, { bevel: 0.008 }), { at: [-0.001, 0, 0.026] }),
    place(box([0.01, 0.024, 0.026], brass, { bevel: 0.004 }), { at: [-0.029, 0, 0.004] }),
    tube([[0.004, -0.085, 0.045], [0.004, 0.075, 0.072]], 0.0165, paper, { fine: 2 }),
    tube([[0.004, -0.022, 0.0555], [0.004, -0.008, 0.058]], 0.0185, hem, { fine: 2 }),
  ], { at: [-0.176, 0.012, 0.205], turn: [0, 0.12, 0.08] }),
];

const figure = finish("cartographer", [plinth, cloak, cape, collar, body, face, hat, arm, lamp, satchel]);
occlude([figure]);
return await deliver([figure], { ...params, look: [0, 0, 0.32], far: 2.1 });
