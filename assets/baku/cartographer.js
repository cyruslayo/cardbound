// The Cloaked Cartographer — plinth-free, articulated 8-node rig for procedural locomotion.
// Faces +y (north in Blender -> -z in glTF), boots planted flat on z = 0.
// High-contrast palette: deep cobalt-indigo cloak, warm cream-parchment hat, bright ochre-gold trim.
// Nodes: torso, cloak, head, arm_l, arm_r, lamp, leg_l, leg_r
import { around, ball, box, clamp, curve, deliver, finish, lathe, loft, material, mix, occlude, place, plate, reset, together, tube } from "./lib/kit.js";

await reset(params);
const brass = material("Brass", "#d49b38", { metal: 1, rough: 0.28 });
const enamel = material("Cream enamel", "#fff5de", { rough: 0.42 });
const cloth = material("Cobalt indigo wool", "#243d73", { rough: 0.84 });
const hem = material("Ochre trim", "#e8b048", { rough: 0.65 });
const tunic = material("Teal slate tunic", "#386878", { rough: 0.82 });
const trouser = material("Slate trouser", "#2e394a", { rough: 0.88 });
const leather = material("Saddle leather", "#c47e42", { rough: 0.48 });
const bootDark = material("Boot leather", "#8f4f26", { rough: 0.46 });
const felt = material("Parchment felt", "#efe1c2", { rough: 0.82 });
const skin = material("Skin", "#e0a274", { rough: 0.62 });
const paper = material("Vellum", "#f3e5c2", { rough: 0.78 });
const flame = material("Lantern glass", "#ffbc4f", { rough: 0.24, glow: 1.85 });

/** Out from the middle, by an angle from the front (+y). */
const out = (angle, r, z) => [Math.sin(angle) * r, Math.cos(angle) * r, z];

// ---- Cloak (separate node pivoted at upper back [0, -0.02, 0.44]) ----
// Cropped to a mid-thigh surveyor's coat with a wide front split so alternating stepping boots read clearly from 47°.
const FOOT = 0.135, NECK = 0.452;
const WIDE = [[0, 0.155], [0.22, 0.140], [0.52, 0.124], [0.8, 0.110], [0.92, 0.092], [1, 0.056]];
const cloakAt = (angle, z, lift = 0) => {
  const t = (z - FOOT) / (NECK - FOOT), loose = clamp(1 - t) ** 1.2;
  const folds = 0.017 * loose * Math.cos(8 * angle + 0.8 * Math.sin(2 * angle) + 1.4 * t);
  const swept = 1 + 0.16 * loose * clamp(-Math.cos(angle));
  return out(angle, (curve(WIDE, t) + folds + lift) * swept, z);
};
const COLUMNS = 20, HEM = 0.07, ROWS = [HEM, 0.36, 0.70, 1];
const cloakRow = (t, lift = 0) => Array.from({ length: COLUMNS }, (_, j) => {
  const gap = mix(0.96, 0.22, t ** 0.72), angle = mix(gap, Math.PI * 2 - gap, j / (COLUMNS - 1));
  const edge = Math.min(j, COLUMNS - 1 - j) / 2.0;
  return cloakAt(angle, mix(FOOT, NECK, t), lift + 0.012 * clamp(1 - edge) * (1 - t));
});
const cloakNode = finish("cloak", [
  loft(ROWS.map((t) => cloakRow(t)), cloth, { thick: 0.012, offset: -1 }),
  loft([0, HEM].map((t) => cloakRow(t, 0.003)), hem, { thick: 0.014, offset: -1 }),
]);

// ---- Torso (tunic, belt, cape, bright ochre collar, satchel, and tucked hip/shoulder socket balls) ----
const capeRow = (t) => Array.from({ length: 14 }, (_, j) => {
  const angle = mix(0.24, Math.PI * 2 - 0.24, j / 13), wave = Math.cos(6 * angle + 0.4) * (1 - t);
  return out(angle, curve([[0, 0.152], [0.45, 0.136], [0.78, 0.102], [1, 0.056]], t) + 0.008 * wave, mix(0.338, 0.458, t) + 0.009 * wave - 0.018 * (1 - t) * clamp(-Math.cos(angle)));
});
const strapRow = (width) => Array.from({ length: 12 }, (_, j) => {
  const angle = (j / 12) * Math.PI * 2, z = 0.295 + 0.1 * Math.sin(angle) + width;
  const front = clamp(Math.cos(angle)) ** 3;
  const [x, y] = cloakAt(angle, z, mix(0.009, 0.003, front));
  return [x, y, z];
});
const torsoNode = finish("torso", [
  lathe([[0, 0.145], [0.092, 0.15], [0.088, 0.22], [0.076, 0.275], [0.086, 0.385], [0.046, 0.455], [0, 0.455]], tunic, { sides: 10, crease: 60 }),
  lathe([[0.072, 0.228], [0.092, 0.228], [0.092, 0.258], [0.072, 0.258]], leather, { sides: 10, crease: 25 }),
  place(box([0.034, 0.014, 0.036], brass, { bevel: 0.004 }), { at: [0, 0.091, 0.243] }),
  // Tucked hip pelvis plug & shoulder socket caps so swinging limbs never expose gaps.
  place(ball(0.074, trouser, { sides: 8, rings: 4, squash: [1.18, 0.9, 0.72] }), { at: [0, 0.0, 0.17] }),
  [-1, 1].map((side) => place(ball(0.046, cloth, { sides: 7, rings: 4 }), { at: [side * 0.086, 0.014, 0.405] })),
  loft([0, 0.5, 1].map(capeRow), cloth, { thick: 0.012, offset: 1 }),
  place(lathe([[0.046, 0], [0.082, 0.009], [0.082, 0.036], [0.048, 0.046]], hem, { sides: 12, crease: 75 }), { at: [0, 0.006, 0.44], turn: [-0.08, 0, 0] }),
  // Satchel & rolled chart on the left hip, tucked slightly clear of arm_l.
  loft([-0.013, 0.013].map(strapRow), leather, { around: true, thick: 0.008, offset: 0, crease: 30 }),
  together([
    place(box([0.046, 0.11, 0.086], leather, { bevel: 0.01 }), {}),
    place(box([0.052, 0.116, 0.046], felt, { bevel: 0.007 }), { at: [-0.001, 0, 0.024] }),
    place(box([0.01, 0.022, 0.024], brass, { bevel: 0.003 }), { at: [-0.026, 0, 0.004] }),
    tube([[0.004, -0.078, 0.042], [0.004, 0.068, 0.066]], 0.016, paper, { fine: 1 }),
    tube([[0.004, -0.02, 0.052], [0.004, -0.006, 0.054]], 0.018, hem, { fine: 1 }),
  ], { at: [-0.158, -0.022, 0.195], turn: [0, 0.12, 0.12] }),
]);

// ---- Legs (separate boots planted flat on z = 0; hip pivots at [±0.068, 0, 0.19]) ----
function makeLeg(side, name) {
  const x = side * 0.068;
  return finish(name, [
    // Tucked hip ball so ±43 deg swings stay seamlessly connected to pelvis.
    place(ball(0.042, trouser, { sides: 7, rings: 4 }), { at: [x, 0.0, 0.19] }),
    tube([[x, 0.0, 0.19], [x, 0.008, 0.105]], [0.040, 0.036], trouser, { fine: 1 }),
    // Contrasting saddle-leather cuff + sturdy shaft + flat-bottomed boot sole right at z = 0.
    lathe([[0.032, 0.088], [0.044, 0.090], [0.044, 0.112], [0.032, 0.114]], leather, { sides: 8, crease: 25 }),
    place(lathe([[0, 0], [0.042, 0], [0.044, 0.024], [0.037, 0.092], [0, 0.092]], bootDark, { sides: 8, crease: 28 }), { at: [x, 0.014, 0] }),
    place(box([0.078, 0.146, 0.048], bootDark, { bevel: 0.016 }), { at: [x, 0.046, 0.024] }),
    place(box([0.076, 0.142, 0.018], leather, { bevel: 0.005 }), { at: [x, 0.048, 0.009] }),
  ]);
}
const legLNode = makeLeg(-1, "leg_l");
const legRNode = makeLeg(1, "leg_r");

// ---- Head + tilted surveyor hat (tilted back +14° around Blender +X to reveal face from Diorama) ----
const brimAt = (angle, r) => {
  const far = clamp((r - 0.06) / 0.1);
  return out(angle, r * (1 + 0.05 * Math.cos(2 * angle)), 0.022 * far ** 1.5 * (0.35 - 1.15 * Math.cos(2 * angle) - 0.15 * Math.cos(angle)));
};
const crownAt = (angle, t) => {
  const pinch = t > 0.8 ? 1 - 0.22 * Math.cos(angle) ** 2 * clamp((t - 0.8) * 5) : 1;
  return out(angle, curve([[0, 0.072], [0.5, 0.062], [0.85, 0.053], [1, 0.032]], t) * pinch, 0.118 * t - (t === 1 ? 0.018 : 0));
};
const sweep = (count, make) => Array.from({ length: count }, (_, j) => make((j / count) * Math.PI * 2));
const headNode = finish("head", [
  // Neck plug tucked inside collar.
  place(lathe([[0, 0], [0.034, 0], [0.032, 0.055], [0, 0.055]], skin, { sides: 8, crease: 60 }), { at: [0, 0.008, 0.45] }),
  place(ball(0.062, skin, { sides: 10, rings: 6, squash: [0.95, 1, 1.1] }), { at: [0, 0.01, 0.518] }),
  place(ball(0.014, skin, { sides: 6, rings: 3, squash: [0.9, 1.3, 1] }), { at: [0, 0.072, 0.515] }),
  // Beard.
  place(ball(0.048, paper, { sides: 7, rings: 4, squash: [1, 0.72, 1.08] }), { at: [0, 0.044, 0.484] }),
  // Hat tilted back ~14 deg (positive X lifts front brim up toward sky, revealing face & collar).
  together([
    loft([0.052, 0.11, 0.165].map((r) => sweep(16, (a) => brimAt(a, r))), felt, { around: true, thick: 0.011, offset: 0 }),
    loft([...[0, 0.5, 0.88, 1].map((t) => sweep(12, (a) => crownAt(a, t))), sweep(12, (a) => out(a, 0.00001, 0.092))], felt, { around: true, crease: 70 }),
    // Bright ochre hatband that pops from top-down.
    loft([0.02, 0.30].map((t) => sweep(12, (a) => { const [x, y, z] = crownAt(a, t); return [x * 1.07, y * 1.07, z]; })), hem, { around: true, thick: 0.008, offset: 0 }),
    place(plate([[0, 0], [0.012, 0.03], [0.017, 0.078], [0, 0.128], [-0.012, 0.07], [-0.008, 0.03]], 0.005, enamel), { at: [-0.068, -0.012, 0.032], turn: [1.2, 0, 0.35] }),
  ], { at: [0, -0.006, 0.556], turn: [0.245, 0.08, -0.06] }),
]);

// ---- Arms (pivots at [±0.088, 0.015, 0.41], tucked shoulder balls) ----
const HAND_R = [0.132, 0.215, 0.388];
const armRNode = finish("arm_r", [
  place(ball(0.044, cloth, { sides: 7, rings: 4 }), { at: [0.088, 0.015, 0.41] }),
  tube([[0.088, 0.015, 0.41], [0.134, 0.085, 0.365], [0.142, 0.15, 0.366], [0.135, 0.195, 0.382]], [0.038, 0.04, 0.036, 0.034], cloth, { fine: 1 }),
  tube([[0.137, 0.186, 0.379], [0.134, 0.202, 0.386]], 0.038, hem, { fine: 1 }),
  place(ball(0.022, skin, { sides: 7, rings: 4 }), { at: HAND_R }),
]);

const HAND_L = [-0.142, 0.125, 0.305];
const armLNode = finish("arm_l", [
  place(ball(0.044, cloth, { sides: 7, rings: 4 }), { at: [-0.088, 0.015, 0.41] }),
  tube([[-0.088, 0.015, 0.41], [-0.136, 0.042, 0.352], [-0.146, 0.085, 0.318], [-0.142, 0.114, 0.308]], [0.038, 0.039, 0.035, 0.033], cloth, { fine: 1 }),
  tube([[-0.144, 0.105, 0.31], [-0.142, 0.118, 0.307]], 0.037, hem, { fine: 1 }),
  place(ball(0.022, skin, { sides: 7, rings: 4 }), { at: HAND_L }),
]);

// ---- Lamp (separate node pivoted at right wrist [0.132, 0.22, 0.39]) ----
const lampNode = finish("lamp", [
  tube(Array.from({ length: 5 }, (_, i) => [Math.cos((i / 4) * Math.PI) * 0.022, 0, 0.112 + Math.sin((i / 4) * Math.PI) * 0.03]), 0.0045, brass, { fine: 0 }),
  lathe([[0, 0], [0.036, 0], [0.036, 0.011], [0, 0.02]], brass, { sides: 6, crease: 25 }),
  lathe([[0, 0.02], [0.032, 0.02], [0.038, 0.048], [0.03, 0.086], [0, 0.086]], flame, { sides: 6 }),
  lathe([[0, 0.086], [0.031, 0.084], [0.025, 0.098], [0.012, 0.112], [0, 0.116]], brass, { sides: 6, crease: 25 }),
  around(4, () => tube([[0.032, 0, 0.012], [0.039, 0, 0.048], [0.03, 0, 0.089]], 0.0042, brass, { fine: 0 }), Math.PI / 4),
].map((ob) => together([ob], { at: [HAND_R[0], HAND_R[1] + 0.005, HAND_R[2] - 0.146], size: 1.12 })));

const parts = [torsoNode, cloakNode, headNode, armLNode, armRNode, lampNode, legLNode, legRNode];
occlude(parts, { reach: 0.22, strength: 0.78, gradient: true });
return await deliver(parts, { ...params, triangles: 3000, look: [0, 0, 0.34], far: 2.0 });
