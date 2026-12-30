// Phase 14A — Reverse Hall 4 (*The Crossed Crease*) living-diorama backdrop kit: indigo vellum bastion, brass clasp pockets,
// soaring folded-paper rib-vault arc, hanging counterweights and the inverted roots of the Belfry.
import { box, deliver, finish, lathe, loft, material, occlude, place, reset, together, torus, tube } from "./lib/kit.js";

await reset(params);
const indigo = material("Indigo vellum", "#3b3e7c", { rough: 0.82 });
const deep = material("Deep indigo", "#282b5e", { rough: 0.88 });
const vellum = material("Parchment vellum", "#cbbda3", { rough: 0.78 });
const silver = material("Indigo silver", "#96a6d6", { metal: 0.55, rough: 0.42 });
const brass = material("Dark brass", "#9e7b3c", { metal: 0.7, rough: 0.42 });
const gold = material("Stitch gold", "#ffbe54", { metal: 0.5, rough: 0.3, glow: 0.28 });
const slate = material("Twilight slate", "#4a4e72", { rough: 0.9 });
const paperRib = material("Folded paper rib", "#d7cbb8", { rough: 0.7 });

/** Bakes 20-ray hemisphere AO + per-node vertical warmth gradient, keeping pieces apart so they do not shadow each other. */
function bake(objects, settings = {}) {
  const shift = (ob, x) => ob.data.transform(Matrix([[1, 0, 0, x], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]));
  objects.forEach((ob, i) => shift(ob, i * 7));
  for (const ob of objects) occlude([ob], { reach: 0.24, strength: 0.82, table: true, gradient: true, ...settings });
  objects.forEach((ob, i) => shift(ob, i * -7));
}

const RAD = Math.PI / 180;
/** Game-angle point on the arc, in Blender coordinates (x right, y away, z up). */
const arcPoint = (deg, radius, tang, z) => {
  const a = deg * RAD;
  return [Math.cos(a) * radius - Math.sin(a) * tang, -(Math.sin(a) * radius + Math.cos(a) * tang), z];
};
const onArc = (ob, deg, radius, z, tiltX = 0) => place(ob, { at: [Math.cos(deg * RAD) * radius, -Math.sin(deg * RAD) * radius, z], turn: [tiltX, 0, -deg * RAD] });

// ---- loom_corner (~340 tris): 1.2 x 1.2 indigo-vellum bookbinder bastion, dark brass binding & stitched seam eye ----
const loomCorner = finish("loom_corner", [
  place(box([1.2, 1.2, 0.34], deep, { bevel: 0.04 }), { at: [0, 0, 0.17] }),
  place(box([0.98, 0.98, 2.08], indigo, { bevel: 0.05 }), { at: [0, 0, 1.38] }),
  place(box([1.2, 1.2, 0.2], vellum, { bevel: 0.03 }), { at: [0, 0, 2.52] }),
  place(box([1.02, 1.02, 0.34], indigo, { bevel: 0.03 }), { at: [0, 0, 2.79] }),
  // dark brass corner bindings down the outer edges
  [-0.46, 0.46].map((x) => place(box([0.12, 0.12, 2.1], brass, { bevel: 0.015 }), { at: [x, 0.5, 1.38] })),
  place(box([0.72, 0.11, 0.16], brass), { at: [0, 0.5, 2.36] }),
  place(box([0.72, 0.11, 0.16], brass), { at: [0, 0.5, 0.42] }),
  // stitched seam eye set into the inner face (-y)
  place(lathe([[0.16, 0.02], [0.26, 0.03], [0.26, 0.1], [0.16, 0.11]], brass, { sides: 8, crease: 20 }), { at: [0, -0.5, 1.5], turn: [Math.PI / 2, 0, 0] }),
  place(lathe([[0, 0.0], [0.15, 0.01], [0.15, 0.07], [0, 0.08]], deep, { sides: 8, crease: 20 }), { at: [0, -0.5, 1.5], turn: [Math.PI / 2, 0, 0] }),
  [-0.34, 0.34].map((x) => place(box([0.16, 0.06, 0.07], gold), { at: [x, -0.51, 1.5], turn: [0, 0, x > 0 ? 0.5 : -0.5] })),
  place(lathe([[0, 2.96], [0.5, 2.96], [0.34, 3.14], [0, 3.24]], vellum, { sides: 4, crease: 20 }), { turn: [0, 0, Math.PI / 4] }),
]);

// ---- loom_bay (~260 tris): 2.0 wide deep-indigo masonry bay with recessed vellum ribs ----
const loomBay = finish("loom_bay", [
  place(box([2.0, 0.56, 0.32], deep, { bevel: 0.025 }), { at: [0, 0, 0.16] }),
  place(box([1.9, 0.46, 2.38], indigo, { bevel: 0.03 }), { at: [0, 0, 1.51] }),
  place(box([2.0, 0.58, 0.24], vellum, { bevel: 0.03 }), { at: [0, 0, 2.82] }),
  place(box([1.84, 0.5, 0.08], indigo), { at: [0, 0, 2.98] }),
  // recessed panel with three vellum ribs on the inner face (-y)
  place(box([1.5, 0.08, 1.7], deep), { at: [0, -0.22, 1.35] }),
  [-0.48, 0, 0.48].map((x) => place(box([0.18, 0.12, 1.66], vellum, { bevel: 0.015 }), { at: [x, -0.21, 1.3] })),
  place(box([1.42, 0.1, 0.16], vellum), { at: [0, -0.21, 2.02] }),
  place(box([1.42, 0.1, 0.16], vellum), { at: [0, -0.21, 0.62] }),
  // stitched seam ticks
  [-0.48, 0, 0.48].map((x, i) => place(box([0.1, 0.05, 0.08], gold), { at: [x, -0.275, 1.16 + (i % 2) * 0.32] })),
]);

// ---- seam_pocket (~300 tris): 2.0 wide, 2.52 tall (0.50 lower than loom_bay), inlaid brass clasp for Flap A / B edges ----
const seamPocket = finish("seam_pocket", [
  place(box([2.0, 0.56, 0.32], deep, { bevel: 0.025 }), { at: [0, 0, 0.16] }),
  place(box([1.9, 0.46, 1.96], indigo, { bevel: 0.03 }), { at: [0, 0, 1.3] }),
  [-0.8, 0.8].map((x) => place(box([0.4, 0.58, 0.24], vellum, { bevel: 0.025 }), { at: [x, 0, 2.4] })),
  place(box([1.2, 0.44, 0.14], deep), { at: [0, 0, 2.35] }),
  place(box([1.02, 0.36, 0.05], brass), { at: [0, 0, 2.39] }),
  place(box([0.84, 0.26, 0.06], silver), { at: [0, 0, 2.41] }),
  // inner recessed seam channel, cheek ribs and brass clasp
  place(box([0.9, 0.08, 0.9], deep), { at: [0, -0.22, 1.4] }),
  [-0.52, 0.52].map((x) => place(box([0.14, 0.1, 1.5], vellum), { at: [x, -0.22, 1.25] })),
  place(box([0.3, 0.12, 0.44], brass), { at: [0, -0.25, 1.5] }),
  place(box([0.18, 0.06, 0.26], gold), { at: [0, -0.3, 1.5] }),
  [-0.36, 0.36].map((x, i) => place(box([0.12, 0.05, 0.07], gold), { at: [x, -0.26, 0.86 + i * 0.5], turn: [0, 0, x > 0 ? 0.55 : -0.55] })),
]);

// ---- vault_rib_arc (~1650 tris): 120 degree soaring folded-paper rib-vault arc, radius ~10.6 ----
const R = 10.6;
/** A folded-paper rib band following a pointed arch in the tangent-vertical plane at game angle `deg`. */
const ribBand = (deg, baseR, span, apex, thick = 0.11) => {
  const rows = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14, side = (t - 0.5) * 2, tang = (t - 0.5) * span, z = apex * (1 - Math.pow(Math.abs(side), 1.55));
    const wide = 0.28 * (1 - 0.45 * Math.abs(side));
    rows.push([arcPoint(deg, baseR, tang - wide * 0.5, z), arcPoint(deg, baseR, tang + wide * 0.5, z)]);
  }
  const ob = loft(rows, paperRib, { thick, crease: 40 });
  return place(ob, {});
};
const vaultArc = finish("vault_rib_arc", [
  // low arcade piers and folded deck
  [-60, -30, 0, 30, 60].flatMap((deg) => [
    onArc(box([0.92, 0.66, 0.32], deep, { bevel: 0.03 }), deg, R, 0.16),
    onArc(box([0.56, 0.46, 1.2], indigo, { bevel: 0.03 }), deg, R, 0.92),
    onArc(box([0.78, 0.6, 0.2], vellum, { bevel: 0.025 }), deg, R, 1.6),
  ]),
  ...Array.from({ length: 12 }, (_, i) => {
    const deg = -55 + i * 10;
    return [
      onArc(box([0.56, 2.04, 0.2], indigo, { bevel: 0.02 }), deg, R, 1.26),
      ...(i % 3 === 1 ? [onArc(box([0.24, 0.52, 0.26], vellum), deg, R + 0.26, 1.5)] : []),
    ];
  }).flat(),
  // three soaring pointed folded-paper rib arches
  ribBand(-38, R, 5.2, 3.05, 0.12),
  ribBand(0, R, 5.6, 3.32, 0.13),
  ribBand(38, R, 5.2, 3.05, 0.12),
  // secondary folding webbing between ribs (triangular paper plates)
  [-19, 19].map((deg) => {
    const rows = [[arcPoint(deg, R, -2.05, 1.36), arcPoint(deg, R, -1.75, 2.18)], [arcPoint(deg, R, -0.55, 2.55), arcPoint(deg, R, 0.55, 2.55)], [arcPoint(deg, R, 1.75, 2.18), arcPoint(deg, R, 2.05, 1.36)]];
    return place(loft(rows, paperRib, { thick: 0.07, crease: 30 }), {});
  }),
  // buttress fins and cresting
  [-50, -15, 15, 50].map((deg) => onArc(box([0.8, 0.26, 1.24], slate, { bevel: 0.02 }), deg, R - 0.32, 0.62)),
  [-24, 24].map((deg) => onArc(lathe([[0, 0], [0.22, 0], [0.18, 0.5], [0.06, 0.86], [0, 0.94]], vellum, { sides: 6, crease: 20 }), deg, R, 1.86)),
]);

// ---- counterweight (~320 tris): hanging brass plumb-weight slung outside the hinge pockets ----
const counterweight = finish("counterweight", [
  // plumb bob body
  place(lathe([[0, 0], [0.1, 0.04], [0.24, 0.2], [0.3, 0.52], [0.2, 0.8], [0.09, 0.94], [0.12, 1.02], [0.07, 1.08], [0, 1.1]], brass, { sides: 8, crease: 20 }), {}),
  place(lathe([[0.2, 0.46], [0.33, 0.52], [0.33, 0.62], [0.2, 0.68]], gold, { sides: 8, crease: 20 }), {}),
  // rod and collars
  place(lathe([[0.05, 1.08], [0.05, 1.9], [0.11, 1.94], [0.11, 2.08], [0.04, 2.12], [0, 2.14]], deep, { sides: 6, crease: 20 }), {}),
  place(lathe([[0.13, 1.16], [0.13, 1.3], [0.06, 1.36], [0, 1.38]], vellum, { sides: 8, crease: 20 }), {}),
  // hanging ring
  place(torus(0.15, 0.035, brass, { sides: 8, fine: 4 }), { at: [0, 0, 2.2], turn: [Math.PI / 2, 0, 0] }),
  // engraved tag plate
  place(box([0.2, 0.06, 0.28], vellum, { bevel: 0.012 }), { at: [0, -0.3, 0.62] }),
]);

// ---- belfry_roots (~1400 tris): inverted subterranean roots/spires of the Belfry (flipped 180 degrees in the room) ----
const roots = [
  place(lathe([[0, 0], [0.92, 0], [0.92, 0.36], [0.66, 0.52], [0, 0.56]], slate, { sides: 8, crease: 20 }), {}),
  place(lathe([[0.62, 0.5], [0.62, 0.78], [0.84, 0.88], [0.84, 1.14], [0.58, 1.24]], indigo, { sides: 8, crease: 20 }), {}),
  // four tapering spires climbing out of the inverted capital
  [[0.5, 0.16, 4.6, 0.25], [-0.46, 0.3, 3.9, 0.22], [0.14, -0.52, 4.25, 0.24], [-0.36, -0.4, 3.2, 0.19]].map(([x, y, high, r]) => place(lathe([[0.001, 1.2], [r, 1.3], [r * 0.62, 1.2 + high * 0.45], [r * 0.22, 1.2 + high * 0.85], [0, 1.2 + high]], indigo, { sides: 6, crease: 20 }), { at: [x * 1.3, y * 1.3, 0] })),
  // curling root tendrils
  ...[[0.66, 0.1, 2.6, 0.2], [-0.6, -0.18, 2.3, 0.22], [0.18, 0.62, 2.1, 0.18], [-0.12, -0.6, 2.8, 0.2], [0.58, -0.44, 1.9, 0.16]].map(([x, y, high, curl], i) =>
    tube([[x * 0.5, y * 0.5, 1.08], [x * 0.9, y * 0.9, 1.1 + high * 0.34], [x * 1.35 + curl * 0.4 * (i % 2 ? 1 : -1), y * 1.35, 1.1 + high * 0.7], [x * 1.15, y * 1.2 + curl * 0.3, 1.1 + high]], [0.16, 0.12, 0.075, 0.02], slate, { fine: 1 })),
  // cross-bracing stone ribs and hanging chains
  [0, 1, 2, 3].map((i) => { const a = i * Math.PI / 2 + 0.4; return place(box([0.18, 0.72, 0.5], slate, { bevel: 0.02 }), { at: [Math.cos(a) * 0.78, Math.sin(a) * 0.78, 0.92], turn: [0, 0, a] }); }),
  // extra winding tendrils, folded spires and binding collars
  ...[[-0.42, 0.52, 2.4, 0.18], [0.48, 0.38, 2.9, 0.2], [-0.18, -0.5, 3.1, 0.16]].map(([x, y, high, curl], i) =>
    tube([[x * 0.4, y * 0.4, 1.12], [x * 0.85, y * 0.85, 1.2 + high * 0.3], [x * 1.3 + curl * 0.35 * (i % 2 ? -1 : 1), y * 1.25, 1.25 + high * 0.68], [x * 1.1, y * 1.1 + curl * 0.25, 1.25 + high]], [0.14, 0.1, 0.06, 0.018], indigo, { fine: 1 })),
  [[0.28, -0.18, 2.2, 0.17], [-0.3, 0.48, 1.9, 0.15], [0.36, 0.44, 2.0, 0.16]].map(([x, y, high, r]) => place(lathe([[0.001, 1.3], [r, 1.4], [r * 0.6, 1.4 + high * 0.45], [r * 0.2, 1.4 + high * 0.85], [0, 1.4 + high]], slate, { sides: 6, crease: 20 }), { at: [x * 1.4, y * 1.4, 0] })),
  place(lathe([[0.56, 1.28], [0.72, 1.36], [0.72, 1.5], [0.54, 1.56]], brass, { sides: 8, crease: 20 }), {}),
  place(lathe([[0.46, 1.88], [0.58, 1.96], [0.58, 2.08], [0.44, 2.14]], vellum, { sides: 8, crease: 20 }), {}),
  place(lathe([[0.04, 2.5], [0.2, 2.58], [0.24, 2.78], [0.08, 2.9], [0, 2.94]], slate, { sides: 6, crease: 20 }), {}),
  place(lathe([[0.05, 1.2], [0.05, 3.6], [0.2, 3.72], [0.2, 3.98], [0.04, 4.08], [0, 4.1]], brass, { sides: 6, crease: 20 }), {}),
  place(lathe([[0, 4.05], [0.2, 4.2], [0.26, 4.5], [0.09, 4.7], [0, 4.78]], gold, { sides: 8, crease: 20 }), {}),
  // scattered root knots
  [[0.85, 0.5, 1.6], [-0.9, 0.25, 1.9], [0.4, -0.95, 1.5], [-0.5, -0.8, 1.75]].map(([x, y, z]) => place(lathe([[0, 0], [0.2, 0.04], [0.24, 0.26], [0.12, 0.42], [0, 0.46]], slate, { sides: 6, crease: 20 }), { at: [x, y, z] })),
];
const belfryRoots = finish("belfry_roots", roots);

const kit = [loomCorner, loomBay, seamPocket, vaultArc, counterweight, belfryRoots];
bake(kit, { reach: 0.26, strength: 0.8 });
return await deliver(kit, { ...params, triangles: 5200, look: [4.0, -1.2, 0.6], far: 12.5, apart: 3.4 });
