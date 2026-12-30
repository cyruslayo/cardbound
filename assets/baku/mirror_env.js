// Phase 14B — Mirror Archipelago / Reverse Hall 3 living-diorama backdrop kit: white limestone & dark basalt collar,
// silver pockets, a colonnade arc, tilting reflector dish and the broken / mended Mirror Crown.
import { box, deliver, finish, lathe, loft, material, occlude, place, reset, together, torus, tube } from "./lib/kit.js";

await reset(params);
const limestone = material("White limestone", "#e2e0d6", { rough: 0.84 });
const pearl = material("Pearl limestone", "#f4f1e6", { rough: 0.72 });
const basalt = material("Dark basalt", "#3d4652", { rough: 0.9 });
const slate = material("Tide-basin slate", "#566070", { rough: 0.88 });
const silver = material("Mirror silver", "#b9c6d8", { metal: 0.65, rough: 0.38 });
const aqua = material("Aqua glass", "#7fc9c8", { metal: 0.3, rough: 0.3, glow: 0.25 });
const violet = material("Violet echo", "#b98cff", { metal: 0.25, rough: 0.28, glow: 0.4 });

/** Bakes 20-ray hemisphere AO + per-node vertical warmth gradient, keeping pieces apart so they do not shadow each other. */
function bake(objects, settings = {}) {
  const shift = (ob, x) => ob.data.transform(Matrix([[1, 0, 0, x], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]));
  objects.forEach((ob, i) => shift(ob, i * 7));
  for (const ob of objects) occlude([ob], { reach: 0.24, strength: 0.82, table: true, gradient: true, ...settings });
  objects.forEach((ob, i) => shift(ob, i * -7));
}

const RAD = Math.PI / 180;
/** Places a piece on the local xi-yi arc: radial +x, tangent +y, vertical +z (Blender axes). */
const onArc = (ob, angle, radius, z, tiltX = 0) => place(ob, { at: [Math.cos(angle) * radius, -Math.sin(angle) * radius, z], turn: [tiltX, 0, -angle] });

// ---- atoll_corner (~320 tris): 1.2 x 1.2 basalt-and-limestone corner bastion, 3.24 tall ----
const atollCorner = finish("atoll_corner", [
  place(box([1.2, 1.2, 0.34], basalt, { bevel: 0.04 }), { at: [0, 0, 0.17] }),
  place(box([0.98, 0.98, 1.12], limestone, { bevel: 0.05 }), { at: [0, 0, 0.9] }),
  place(box([1.04, 1.04, 0.26], basalt), { at: [0, 0, 1.59] }),
  place(box([0.92, 0.92, 0.9], limestone, { bevel: 0.05 }), { at: [0, 0, 2.17] }),
  place(box([1.2, 1.2, 0.2], pearl, { bevel: 0.03 }), { at: [0, 0, 2.72] }),
  place(box([1.02, 1.02, 0.28], limestone, { bevel: 0.03 }), { at: [0, 0, 2.96] }),
  // pearl corbels under the coping
  [-1, 1].flatMap((sx) => [-1, 1].map((sy) => place(box([0.3, 0.18, 0.18], pearl), { at: [sx * 0.5, sy * 0.42, 2.55] }))),
  [-1, 1].flatMap((sy) => [-1, 1].map((sx) => place(box([0.18, 0.3, 0.18], pearl), { at: [sx * 0.42, sy * 0.5, 2.55] }))),
  // silver mirror band with aqua inlay
  place(box([0.1, 0.4, 0.34], silver), { at: [0.51, 0, 1.32] }),
  place(box([0.06, 0.24, 0.2], aqua), { at: [0.55, 0, 1.32] }),
  place(lathe([[0, 0], [0.42, 0], [0.28, 0.2], [0, 0.32]], pearl, { sides: 4, crease: 25 }), { at: [0, 0, 3.1], turn: [0, 0, Math.PI / 4] }),
]);

// ---- basalt_bay (~240 tris): 2.0 wide dark basalt bay with white limestone cornice and recessed mirror niche ----
const basaltBay = finish("basalt_bay", [
  place(box([2.0, 0.56, 0.32], basalt, { bevel: 0.025 }), { at: [0, 0, 0.16] }),
  place(box([1.9, 0.46, 2.38], slate, { bevel: 0.03 }), { at: [0, 0, 1.51] }),
  place(box([2.0, 0.58, 0.24], limestone, { bevel: 0.03 }), { at: [0, 0, 2.82] }),
  place(box([1.84, 0.5, 0.08], basalt), { at: [0, 0, 2.98] }),
  // inner face (-y): recessed arched niche, pearl pilasters, silver keystone and aqua waterline
  place(box([0.86, 0.08, 1.2], basalt), { at: [0, -0.22, 0.98] }),
  place(box([0.58, 0.1, 0.28], basalt), { at: [0, -0.22, 1.76] }),
  [-0.56, 0.56].map((x) => place(box([0.16, 0.12, 1.56], pearl), { at: [x, -0.22, 1.14] })),
  place(box([0.2, 0.14, 0.2], silver), { at: [0, -0.25, 1.94] }),
  place(box([1.56, 0.07, 0.18], aqua), { at: [0, -0.235, 0.4] }),
  place(box([1.72, 0.05, 0.07], pearl), { at: [0, -0.25, 0.54] }),
]);

// ---- silver_pocket (~260 tris): 2.0 wide, 2.52 tall, split coping with silver & aqua mirror trough ----
const silverPocket = finish("silver_pocket", [
  place(box([2.0, 0.56, 0.32], basalt, { bevel: 0.025 }), { at: [0, 0, 0.16] }),
  place(box([1.9, 0.46, 1.96], slate, { bevel: 0.03 }), { at: [0, 0, 1.3] }),
  [-0.8, 0.8].map((x) => place(box([0.4, 0.58, 0.24], limestone, { bevel: 0.025 }), { at: [x, 0, 2.4] })),
  place(box([1.2, 0.44, 0.14], basalt), { at: [0, 0, 2.35] }),
  place(box([1.0, 0.36, 0.05], silver), { at: [0, 0, 2.39] }),
  place(box([0.82, 0.26, 0.06], aqua), { at: [0, 0, 2.41] }),
  // inner recessed glass channel, pearl cheek ribs and silver clasp
  place(box([0.9, 0.08, 0.9], basalt), { at: [0, -0.22, 1.4] }),
  [-0.52, 0.52].map((x) => place(box([0.14, 0.1, 1.5], limestone), { at: [x, -0.22, 1.25] })),
  place(box([0.3, 0.12, 0.44], silver), { at: [0, -0.25, 1.5] }),
  place(box([0.18, 0.06, 0.26], violet), { at: [0, -0.3, 1.5] }),
  place(box([0.12, 0.05, 0.16], silver), { at: [-0.3, -0.26, 0.84] }),
  place(box([0.12, 0.05, 0.16], silver), { at: [0.3, -0.26, 0.84] }),
]);

// ---- colonnade_arc (~1500 tris): 120 degree white-limestone colonnade arc over dark basalt, radius ~10.6 ----
const R = 10.6;
const colonnadeArc = finish("colonnade_arc", [
  // basalt piers round the lower ink-basin
  [-60, -40, -20, 0, 20, 40, 60].flatMap((deg, i) => {
    const a = deg * RAD;
    return [
      onArc(box([0.98, 0.72, 0.34], basalt), a, R, 0.17),
      onArc(box([0.62, 0.5, 1.16], limestone), a, R, 0.92),
      onArc(box([0.84, 0.66, 0.2], pearl), a, R, 1.56),
      ...(i % 2 === 0 ? [onArc(box([0.32, 0.4, 0.22], slate), a, R, 0.7)] : []),
    ];
  }),
  // limestone deck and stepped parapet
  ...Array.from({ length: 12 }, (_, i) => {
    const a = (-55 + i * 10) * RAD;
    return [
      onArc(box([0.56, 2.02, 0.22], limestone, { bevel: 0.02 }), a, R, 1.22),
      onArc(box([0.2, 1.55, 0.16], pearl), a, R + 0.28, 1.68),
      ...(i % 3 === 1 ? [onArc(box([0.22, 0.56, 0.28], basalt), a, R + 0.28, 1.88)] : []),
    ];
  }).flat(),
  // slender pearl colonnade columns with basalt capitals
  [-50, -30, -10, 10, 30, 50].flatMap((deg, i) => {
    const a = deg * RAD;
    return [
      onArc(lathe([[0, 0], [0.24, 0], [0.2, 0.14], [0.17, 0.9], [0.26, 1.06], [0, 1.06]], pearl, { sides: 6, crease: 25 }), a, R - 0.16, 1.66),
      onArc(box([0.5, 0.5, 0.16], basalt), a, R - 0.16, 2.8),
    ];
  }),
  // arches spanning the columns
  [-40, -20, 0, 20, 40].flatMap((deg) => {
    const a = deg * RAD;
    return [-0.42, 0, 0.42].map((off, k) => onArc(box([0.22, 0.5, 0.16], limestone), a, R - 0.16, 2.98 + (k === 1 ? 0.12 : 0), 0));
  }),
  // buttress fins and finials
  [-44, -15, 15, 44].map((deg) => onArc(box([0.9, 0.28, 1.28], basalt), deg * RAD, R - 0.34, 0.64)),
  [-22, 22].map((deg) => onArc(lathe([[0, 0], [0.24, 0], [0.2, 0.42], [0.08, 0.7], [0, 0.76]], pearl, { sides: 6, crease: 20 }), deg * RAD, R, 1.92)),
  // silver reflecting strips along the parapet
  [-32, 0, 32].map((deg) => onArc(box([0.12, 0.62, 0.12], silver), deg * RAD, R + 0.32, 1.82)),
]);

// ---- reflector_dish (~340 tris): tiltable silver mirror-dish on a basalt-and-limestone pedestal ----
const reflectorDish = finish("reflector_dish", [
  place(lathe([[0, 0], [0.46, 0], [0.42, 0.16], [0.24, 0.26], [0, 0.3]], basalt, { sides: 8, crease: 25 }), {}),
  place(lathe([[0.2, 0.28], [0.16, 0.68], [0.22, 0.76], [0.22, 0.9], [0.12, 0.94], [0, 0.96]], limestone, { sides: 6, crease: 25 }), {}),
  // tilted concave silver dish
  place(lathe([[0, 0], [0.42, 0.08], [0.62, 0.24], [0.68, 0.46], [0.62, 0.5], [0.54, 0.3], [0.34, 0.14], [0, 0.06]], silver, { sides: 10, crease: 25 }), { at: [0, 0, 1.3], turn: [0.58, 0, 0] }),
  place(torus(0.66, 0.055, limestone, { sides: 10, fine: 4 }), { at: [0, 0, 1.62], turn: [0.58, 0, 0] }),
  // focus rod and violet orb
  place(lathe([[0, 0], [0.03, 0.02], [0.03, 0.62], [0, 0.66]], silver, { sides: 4, crease: 25 }), { at: [0, -0.16, 1.56], turn: [-0.58, 0, 0] }),
  place(lathe([[0, 0], [0.13, 0.06], [0.15, 0.18], [0.06, 0.3], [0, 0.34]], violet, { sides: 6, crease: 25 }), { at: [0, -0.36, 2.16] }),
  // basalt counterweight feet and silver side vanes
  place(box([0.3, 0.26, 0.2], limestone), { at: [0.4, 0.06, 0.1], turn: [0, 0, 0.4] }),
  place(box([0.3, 0.26, 0.2], basalt), { at: [-0.4, -0.06, 0.1], turn: [0, 0, -0.4] }),
  place(box([0.08, 0.34, 0.3], aqua), { at: [0, -0.42, 1.26] }),
]);

// ---- arch_crown_mended (~960 tris): upright Mirror Crown — twin columns, limestone arch and silver halo — ----
const crownBase = () => [
  place(lathe([[0, 0], [1.04, 0], [1.04, 0.26], [0.88, 0.4], [0, 0.4]], basalt, { sides: 8, crease: 25 }), {}),
  place(lathe([[0, 0.4], [0.82, 0.4], [0.78, 0.66], [0.62, 0.78], [0, 0.78]], limestone, { sides: 8, crease: 25 }), {}),
  [-0.52, 0.52].flatMap((x) => [-0.52, 0.52].map((z) => place(box([0.26, 0.26, 0.22], pearl), { at: [x, z, 0.12] }))),
];
const crownArch = (rows) => {
  // A semicircular loft band in the x-z plane (Blender x horizontal, z up), thickness along y.
  const list = [];
  for (let i = 0; i < rows; i++) {
    const t = i / (rows - 1), a = Math.PI * t, x = Math.cos(a) * 0.62, z = 0.66 + Math.sin(a) * 0.84;
    list.push([[x, -0.22, z], [x, 0.22, z]]);
  }
  return loft(list, limestone, { thick: 0.22, crease: 45 });
};
const archCrownMended = finish("arch_crown_mended", [
  ...crownBase(),
  // twin pearl columns
  [-0.62, 0.62].map((x) => place(lathe([[0, 0], [0.2, 0], [0.16, 0.18], [0.14, 1.5], [0.22, 1.66], [0, 1.66]], pearl, { sides: 8, crease: 25 }), { at: [x, 0, 0.78] })),
  [-0.62, 0.62].flatMap((x) => [place(box([0.46, 0.46, 0.14], silver), { at: [x, 0, 0.84] }), place(box([0.48, 0.48, 0.16], basalt), { at: [x, 0, 2.38] })]),
  // full elliptical limestone arch
  place(crownArch(13), { at: [0, 0, 1.8] }),
  // silver halo crown ring, violet gem and basalt keystone
  place(torus(0.5, 0.085, silver, { sides: 14, fine: 4 }), { at: [0, 0, 3.42], turn: [Math.PI / 2, 0, 0] }),
  place(lathe([[0, 0], [0.2, 0.08], [0.24, 0.26], [0.12, 0.44], [0, 0.54]], violet, { sides: 6, crease: 25 }), { at: [0, 0, 3.2] }),
  place(box([0.24, 0.3, 0.32], basalt), { at: [0, 0, 4.1] }),
  place(box([0.14, 0.3, 0.18], aqua), { at: [0, 0, 3.22] }),
  // pinnacle finials and gallery balusters
  [-1, 1].flatMap((sx) => [-1, 1].map((sy) => place(lathe([[0, 0], [0.16, 0], [0.12, 0.34], [0, 0.6]], pearl, { sides: 4, crease: 25 }), { at: [sx * 0.52, sy * 0.52, 0.72] }))),
  [-0.42, -0.2, 0, 0.2, 0.42].flatMap((x) => [place(lathe([[0, 0], [0.07, 0], [0.05, 0.26], [0, 0.32]], silver, { sides: 4, crease: 25 }), { at: [x, 0.26, 2.98] }), place(box([0.2, 0.14, 0.1], aqua), { at: [x, 0.26, 3.32] })]),
  // hanging silver pendants beneath the arch
  [-0.3, 0, 0.3].map((x) => place(box([0.1, 0.12, 0.26], silver), { at: [x, 0, 2.5] })),
]);

// ---- arch_crown_broken (~990 tris): fractured Mirror Crown — one standing column, snapped arch and fallen halo ----
const archCrownBroken = finish("arch_crown_broken", [
  ...crownBase(),
  // one full column and one broken stump
  place(lathe([[0, 0], [0.2, 0], [0.16, 0.18], [0.14, 1.5], [0.22, 1.66], [0, 1.66]], pearl, { sides: 8, crease: 25 }), { at: [-0.62, 0, 0.78] }),
  place(box([0.46, 0.46, 0.14], silver), { at: [-0.62, 0, 0.84] }),
  place(box([0.48, 0.48, 0.16], basalt), { at: [-0.62, 0, 2.38] }),
  place(lathe([[0, 0], [0.2, 0], [0.16, 0.16], [0.18, 0.62], [0.08, 0.54], [0, 0.72]], pearl, { sides: 8, crease: 25 }), { at: [0.62, 0, 0.78] }),
  place(box([0.46, 0.46, 0.14], silver), { at: [0.62, 0, 0.84] }),
  // snapped arch stub
  place(loft(Array.from({ length: 7 }, (_, i) => { const t = i / 6, a = Math.PI * (0.52 + 0.44 * t), x = Math.cos(a) * 0.62, z = 0.66 + Math.sin(a) * 0.84; return [[x, -0.22, z], [x, 0.22, z]]; }), limestone, { thick: 0.22, crease: 45 }), { at: [0, 0, 2.34] }),
  place(box([0.3, 0.36, 0.24], basalt), { at: [-0.58, 0, 3.36], turn: [0, 0, 0.24] }),
  // fallen silver halo ring on the ground
  place(torus(0.5, 0.085, silver, { sides: 12, fine: 4 }), { at: [0.86, -0.36, 0.27], turn: [0.24, 0.2, 0.36] }),
  // fallen violet gem and glowing shards
  place(lathe([[0, 0], [0.2, 0.08], [0.24, 0.26], [0.12, 0.44], [0, 0.54]], violet, { sides: 6, crease: 25 }), { at: [0.92, 0.62, 0.26], turn: [1.18, 0.3, 0.5] }),
  // rubble blocks, fallen column drums and splinters
  place(box([0.5, 0.42, 0.24], basalt, { bevel: 0.02 }), { at: [1.32, -0.2, 0.12], turn: [0, 0, 0.46] }),
  place(box([0.42, 0.32, 0.2], limestone, { bevel: 0.02 }), { at: [-1.16, 0.44, 0.1], turn: [0, 0, -0.4] }),
  place(box([0.46, 0.28, 0.18], pearl), { at: [-0.24, -1.16, 0.09], turn: [0, 0, 0.24] }),
  place(box([0.36, 0.28, 0.2], limestone), { at: [0.86, 0.98, 0.1], turn: [0, 0, 0.82] }),
  place(box([0.3, 0.24, 0.16], slate), { at: [-0.94, -0.74, 0.08], turn: [0, 0, -0.62] }),
  place(box([0.3, 0.3, 0.18], silver), { at: [0.3, -0.94, 0.09], turn: [0, 0, 0.32] }),
  place(box([0.28, 0.22, 0.18], aqua), { at: [-0.56, 0.96, 0.09], turn: [0, 0, -0.5] }),
  place(box([0.24, 0.2, 0.16], violet), { at: [1.06, 0.34, 0.08], turn: [0, 0, 0.72] }),
  place(lathe([[0, 0], [0.2, 0], [0.17, 0.32], [0, 0.38]], pearl, { sides: 6, crease: 20 }), { at: [-1.02, 0.92, 0.28], turn: [1.1, 0.2, 0.7] }),
  place(lathe([[0, 0], [0.18, 0], [0.14, 0.36], [0, 0.44]], pearl, { sides: 6, crease: 20 }), { at: [1.42, 0.7, 0.3], turn: [1.2, 0.3, 0.4] }),
  place(lathe([[0, 0], [0.16, 0], [0.12, 0.36], [0, 0.56]], limestone, { sides: 5, crease: 20 }), { at: [0.2, 1.18, 0.3], turn: [0.4, 0.3, 1.1] }),
  [-0.3, 0.1].map((x) => place(box([0.14, 0.12, 0.34], silver), { at: [x, -0.5, 0.22], turn: [0.2, 0.1, x * 0.4] })),
  [0.1, 0.3].map((x) => place(box([0.22, 0.16, 0.14], basalt), { at: [x + 0.4, 0.62, 0.1], turn: [0, 0, x * 3] })),
]);

const kit = [atollCorner, basaltBay, silverPocket, colonnadeArc, reflectorDish, archCrownBroken, archCrownMended];
bake(kit, { reach: 0.26, strength: 0.8 });
return await deliver(kit, { ...params, triangles: 4800, look: [4.0, -1.2, 0.6], far: 12.5, apart: 3.4 });
