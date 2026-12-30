// Phase 14A — Paper Citadel living-diorama backdrop kit: travertine & paper-ivory collar, viaduct arc and distant Belfry.
// Each node is authored upright on z = 0; the game places instances around the active island.
import { box, deliver, finish, lathe, loft, material, occlude, place, reset, together, tube } from "./lib/kit.js";

await reset(params);
const travertine = material("Travertine", "#d7c3a0", { rough: 0.86 });
const sand = material("Warm sandstone", "#c8ab7f", { rough: 0.9 });
const ivory = material("Paper ivory", "#f4ead6", { rough: 0.74 });
const shade = material("Citadel shade", "#9d8e75", { rough: 0.92 });
const brass = material("Tarnished brass", "#c59a48", { metal: 0.75, rough: 0.35 });
const amber = material("Folio amber", "#ffc65a", { metal: 0.55, rough: 0.28, glow: 0.3 });
const gold = material("Belfry crown", "#ffd470", { metal: 0.6, rough: 0.26, glow: 0.45 });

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

// ---- corner_pier (~320 tris): 1.2 x 1.2 corner bastion, 3.24 tall, paper-ivory corbels and a brass folio clasp ----
const cornerPier = finish("corner_pier", [
  place(box([1.2, 1.2, 0.34], travertine, { bevel: 0.04 }), { at: [0, 0, 0.17] }),
  place(box([0.98, 0.98, 2.08], sand, { bevel: 0.05 }), { at: [0, 0, 1.38] }),
  place(box([1.2, 1.2, 0.2], ivory, { bevel: 0.03 }), { at: [0, 0, 2.52] }),
  place(box([1.02, 1.02, 0.34], travertine, { bevel: 0.03 }), { at: [0, 0, 2.79] }),
  // pale paper-ivory corbels on all four faces under the cornice
  [-1, 1].flatMap((sx) => [-1, 1].map((sy) => place(box([0.3, 0.18, 0.18], ivory), { at: [sx * 0.5, sy * 0.42, 2.36] }))),
  [-1, 1].flatMap((sy) => [-1, 1].map((sx) => place(box([0.18, 0.3, 0.18], ivory), { at: [sx * 0.42, sy * 0.5, 2.36] }))),
  // tarnished brass folio clasp wrapping the outer face
  place(box([0.1, 0.36, 0.72], brass, { bevel: 0.015 }), { at: [0.52, 0, 1.52] }),
  place(box([0.06, 0.22, 0.38], amber), { at: [0.55, 0, 1.52] }),
  place(lathe([[0, 2.96], [0.5, 2.96], [0.34, 3.14], [0, 3.24]], ivory, { sides: 4, crease: 20 }), { turn: [0, 0, Math.PI / 4] }),
]);

// ---- wall_bay (~240 tris): 2.0 wide retaining wall with recessed archway and dry aqueduct channel ----
const wallBay = finish("wall_bay", [
  place(box([2.0, 0.56, 0.32], travertine, { bevel: 0.025 }), { at: [0, 0, 0.16] }),
  place(box([1.9, 0.46, 2.38], sand, { bevel: 0.03 }), { at: [0, 0, 1.51] }),
  place(box([2.0, 0.58, 0.24], ivory, { bevel: 0.03 }), { at: [0, 0, 2.82] }),
  place(box([1.84, 0.5, 0.08], travertine), { at: [0, 0, 2.98] }),
  // inner face (-y): recessed archway, pilasters and keystone
  place(box([0.86, 0.08, 1.24], shade), { at: [0, -0.22, 1.0] }),
  place(box([0.58, 0.1, 0.28], shade), { at: [0, -0.22, 1.78] }),
  [-0.56, 0.56].map((x) => place(box([0.16, 0.12, 1.6], ivory), { at: [x, -0.22, 1.16] })),
  place(box([0.2, 0.14, 0.2], brass), { at: [0, -0.25, 1.98] }),
  // dry aqueduct channel along the lower wall
  place(box([1.56, 0.07, 0.2], shade), { at: [0, -0.235, 0.44] }),
  place(box([1.72, 0.05, 0.07], ivory), { at: [0, -0.25, 0.57] }),
]);

// ---- hinge_pocket (~280 tris): 2.0 wide, 2.52 tall (0.50 lower than wall_bay), inlaid amber-gold clasp ----
const hingePocket = finish("hinge_pocket", [
  place(box([2.0, 0.56, 0.32], travertine, { bevel: 0.025 }), { at: [0, 0, 0.16] }),
  place(box([1.9, 0.46, 1.96], sand, { bevel: 0.03 }), { at: [0, 0, 1.3] }),
  // split coping: side caps top out at 2.52 (0.50 lower than wall_bay), lower central trough with brass + amber clasp inlay
  [-0.8, 0.8].map((x) => place(box([0.4, 0.58, 0.24], ivory, { bevel: 0.025 }), { at: [x, 0, 2.4] })),
  place(box([1.2, 0.44, 0.14], shade), { at: [0, 0, 2.35] }),
  place(box([1.0, 0.36, 0.05], brass), { at: [0, 0, 2.39] }),
  place(box([0.82, 0.26, 0.06], amber), { at: [0, 0, 2.41] }),
  // inner face recessed hinge channel and clasp plate
  place(box([0.9, 0.08, 0.9], shade), { at: [0, -0.22, 1.4] }),
  [-0.52, 0.52].map((x) => place(box([0.14, 0.1, 1.5], ivory), { at: [x, -0.22, 1.25] })),
  place(box([0.28, 0.12, 0.42], brass), { at: [0, -0.25, 1.5] }),
  place(box([0.16, 0.06, 0.24], amber), { at: [0, -0.3, 1.5] }),
]);

// ---- viaduct_arc (~1450 tris): 120 degree stepped sandstone viaduct / buttress arc, radius ~10.6 ----
const R = 10.6;
const viaduct = finish("viaduct_arc", [
  // 7 stepped piers around the lower mist
  [-60, -40, -20, 0, 20, 40, 60].flatMap((deg) => {
    const a = deg * RAD;
    return [
      onArc(box([0.98, 0.72, 0.34], travertine), a, R, 0.17),
      onArc(box([0.62, 0.5, 1.16], sand), a, R, 0.92),
      onArc(box([0.84, 0.66, 0.2], ivory), a, R, 1.56),
    ];
  }),
  // arcade deck and stepped parapet
  ...Array.from({ length: 12 }, (_, i) => {
    const a = (-55 + i * 10) * RAD;
    return [
      onArc(box([0.56, 2.02, 0.22], travertine, { bevel: 0.02 }), a, R, 1.22),
      onArc(box([0.2, 1.55, 0.16], ivory), a, R + 0.28, 1.68),
      ...(i % 2 === 0 ? [onArc(box([0.22, 0.56, 0.28], ivory), a, R + 0.28, 1.88)] : []),
    ];
  }).flat(),
  // arched voussoir rings rising from the piers to the deck (kept above z = 0 so every node stays grounded)
  ...Array.from({ length: 6 }, (_, i) => {
    const aMid = (-50 + i * 20) * RAD;
    return Array.from({ length: 5 }, (_, k) => {
      const al = (-48 + k * 24) * RAD, rr = 1.6, tang = Math.sin(al) * rr, zc = (1.05 - rr) + Math.cos(al) * rr;
      const cx = Math.cos(aMid) * R + Math.sin(aMid) * tang, cy = -Math.sin(aMid) * R + Math.cos(aMid) * tang;
      const ob = box([0.34, 0.86, 0.22], shade);
      place(ob, { at: [cx, cy, zc], turn: [al, 0, -aMid] });
      return ob;
    });
  }).flat(),
  // raking buttress fins on the outer face
  [-44, -15, 15, 44].map((deg) => {
    const a = deg * RAD;
    return onArc(box([0.9, 0.28, 1.28], sand), a, R - 0.34, 0.64);
  }),
  // upper steps and broken finials
  [-35, 0, 35].map((deg) => onArc(box([0.36, 1.1, 0.22], travertine), deg * RAD, R - 0.1, 1.86)),
  [-22, 22].map((deg) => onArc(lathe([[0, 0], [0.24, 0], [0.2, 0.42], [0.08, 0.7], [0, 0.76]], ivory, { sides: 6, crease: 20 }), deg * RAD, R, 1.92)),
]);

// ---- belfry_far_mended (~1200 tris): upright distant Citadel Belfry silhouette with a warm amber-gold crown ----
const mendedParts = [
  place(lathe([[0, 0], [1.02, 0], [1.02, 0.36], [0.82, 0.48], [0.8, 0.88], [0, 0.88]], travertine, { sides: 8, crease: 20 }), {}),
  place(lathe([[0.7, 0.88], [0.66, 2.5], [0.82, 2.62], [0.82, 2.9], [0.62, 3.02], [0.58, 4.25], [0.78, 4.38], [0.78, 4.66], [0, 4.76]], sand, { sides: 8, crease: 20 }), {}),
  // corner buttresses
  [-1, 1].flatMap((sx) => [-1, 1].map((sy) => place(box([0.24, 0.24, 1.6], travertine, { bevel: 0.025 }), { at: [sx * 0.56, sy * 0.56, 0.96] }))),
  // warm lit lancet windows on four faces
  [[0.74, 0], [-0.74, 0], [0, 0.74], [0, -0.74]].map(([x, y], i) => place(box([i < 2 ? 0.12 : 0.24, i < 2 ? 0.24 : 0.12, 0.56], gold), { at: [x, y, 3.5] })),
  // belfry lantern gallery
  place(lathe([[0.52, 4.76], [0.48, 5.5], [0.68, 5.62], [0.68, 5.86], [0.5, 5.96]], ivory, { sides: 8, crease: 20 }), {}),
  [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].map(([x, y], i) => place(box([i < 2 ? 0.12 : 0.2, i < 2 ? 0.2 : 0.12, 0.42], gold), { at: [x, y, 5.28] })),
  // merlons around the balcony
  Array.from({ length: 8 }, (_, i) => { const a = i / 8 * Math.PI * 2; return place(box([0.18, 0.18, 0.24], ivory), { at: [Math.cos(a) * 0.75, Math.sin(a) * 0.75, 4.82] }); }),
  // spire and amber-gold crown
  place(lathe([[0, 5.96], [0.62, 6.06], [0.2, 7.05], [0.08, 7.28], [0, 7.5]], travertine, { sides: 8, crease: 20 }), {}),
  place(lathe([[0.08, 6.14], [0.34, 6.24], [0.3, 6.42], [0.07, 6.5], [0, 6.56]], gold, { sides: 8, crease: 20 }), {}),
  [[0.28, 0], [-0.28, 0], [0, 0.28], [0, -0.28]].map(([x, y]) => place(box([0.07, 0.07, 0.52], gold), { at: [x, y, 6.86] })),
  place(lathe([[0, 7.48], [0.09, 7.62], [0, 7.86]], gold, { sides: 6, crease: 20 }), {}),
  // extra shaft collars, lancet jambs, gallery merlons and crown chimes
  place(lathe([[0.74, 1.0], [0.84, 1.08], [0.84, 1.26], [0.72, 1.32]], ivory, { sides: 8, crease: 20 }), {}),
  place(lathe([[0.63, 3.96], [0.8, 4.04], [0.8, 4.2], [0.6, 4.26]], travertine, { sides: 8, crease: 20 }), {}),
  ...[[0.74, 0], [-0.74, 0], [0, 0.74], [0, -0.74]].flatMap(([x, y], i) => {
    const sx = i < 2 ? 0.24 : 0.07, sy = i < 2 ? 0.07 : 0.24;
    return [place(box([sx, sy, 0.74], ivory), { at: [x * 1.04, y * 1.04, 3.5] }), place(box([sx * 0.8, sy * 0.8, 0.16], ivory), { at: [x * 1.04, y * 1.04, 3.96] })];
  }),
  [Math.PI / 4, 3 * Math.PI / 4, 5 * Math.PI / 4, 7 * Math.PI / 4].map((a) => place(box([0.16, 0.16, 0.26], ivory), { at: [Math.cos(a) * 0.77, Math.sin(a) * 0.77, 4.84] })),
  [1, 3, 5, 7].map((k) => { const a = k * Math.PI / 4; return place(box([0.07, 0.12, 0.28], gold), { at: [Math.cos(a) * 0.36, Math.sin(a) * 0.36, 6.42] }); }),
  place(lathe([[0.5, 4.48], [0.64, 4.54], [0.64, 4.68], [0.5, 4.74]], ivory, { sides: 8, crease: 20 }), {}),
];
const belfryMended = finish("belfry_far_mended", mendedParts);

// ---- belfry_far_broken (~1200 tris): tilted / split distant belfry silhouette (stump + slipped upper tower) ----
const stump = [
  place(lathe([[0, 0], [1.02, 0], [1.02, 0.36], [0.82, 0.48], [0.8, 0.8], [0.72, 1.2], [0.78, 1.42], [0.7, 2.4], [0.62, 2.88], [0.37, 2.52], [0.24, 2.96], [0, 2.7]], travertine, { sides: 8, crease: 20 }), {}),
  [-1, 1].flatMap((sx) => [-1, 1].map((sy) => place(box([0.24, 0.24, 1.4], sand, { bevel: 0.025 }), { at: [sx * 0.56, sy * 0.56, 0.86] }))),
  [-1, 1].flatMap((sx) => [-1, 1].map((sy) => place(box([0.3, 0.26, 1.5], travertine, { bevel: 0.02 }), { at: [sx * 0.7, sy * 0.7, 0.86], turn: [0, 0, Math.atan2(sy, sx)] }))),
  place(lathe([[0.74, 0.82], [0.84, 0.9], [0.84, 1.06], [0.72, 1.12]], ivory, { sides: 8, crease: 20 }), {}),
  place(box([0.3, 0.42, 0.5], gold), { at: [0.72, 0, 1.36] }),
  place(box([0.36, 0.32, 0.44], gold), { at: [0, 0.72, 1.2] }),
  place(box([0.09, 0.3, 0.62], sand), { at: [0.75, 0.02, 1.66] }),
  place(box([0.32, 0.08, 0.58], sand), { at: [0.02, 0.76, 1.62] }),
  place(box([0.34, 0.34, 0.26], travertine, { bevel: 0.02 }), { at: [1.55, 0.5, 0.13], turn: [0, 0, 0.9] }),
  place(box([0.42, 0.24, 0.22], sand, { bevel: 0.02 }), { at: [-0.75, -1.15, 0.11], turn: [0, 0, 0.35] }),
  place(box([0.3, 0.38, 0.22], ivory, { bevel: 0.02 }), { at: [0.4, -1.3, 0.11], turn: [0, 0, -0.5] }),
  // splintered stone shards leaning from the stump
  place(box([0.28, 0.5, 1.36], sand, { bevel: 0.02 }), { at: [0.32, 0.22, 2.9], turn: [0.34, 0.22, 0.2] }),
  place(box([0.22, 0.4, 1.05], travertine, { bevel: 0.02 }), { at: [-0.26, -0.2, 2.74], turn: [-0.3, 0.28, 0.1] }),
  // fallen rubble at its foot
  place(box([0.46, 0.36, 0.28], ivory, { bevel: 0.03 }), { at: [1.32, -0.42, 0.14], turn: [0, 0, 0.5] }),
  place(box([0.34, 0.3, 0.24], travertine, { bevel: 0.025 }), { at: [-1.15, 0.62, 0.12], turn: [0, 0, -0.4] }),
  place(box([0.5, 0.3, 0.16], shade, { bevel: 0.02 }), { at: [-0.25, -1.12, 0.08], turn: [0, 0, 0.2] }),
];
const slipped = [
  place(lathe([[0.52, 0], [0.66, 0.14], [0.66, 0.42], [0.48, 0.54], [0.44, 1.48], [0.64, 1.6], [0.64, 1.86], [0, 1.96]], sand, { sides: 8, crease: 20 }), {}),
  [[0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]].map(([x, y], i) => place(box([i < 2 ? 0.12 : 0.2, i < 2 ? 0.2 : 0.12, 0.44], gold), { at: [x, y, 0.96] })),
  place(lathe([[0, 1.96], [0.5, 2.06], [0.17, 2.86], [0, 3.08]], ivory, { sides: 8, crease: 20 }), {}),
  place(lathe([[0.07, 2.14], [0.28, 2.24], [0.24, 2.4], [0, 2.48]], gold, { sides: 8, crease: 20 }), {}),
  place(box([0.06, 0.06, 0.4], gold), { at: [0, 0, 2.66] }),
];
const tilted = together(slipped, { at: [0.78, -0.18, 3.2], turn: [0.26, 0.34, 0.18] });
const belfryBroken = finish("belfry_far_broken", [...stump, ...tilted]);

const kit = [cornerPier, wallBay, hingePocket, viaduct, belfryBroken, belfryMended];
bake(kit, { reach: 0.26, strength: 0.8 });
return await deliver(kit, { ...params, triangles: 5200, look: [4.0, -1.2, 0.6], far: 12.5, apart: 3.4 });
