// Phase 14B — Prism Canyons / Reverse Hall 2 & Hall 6 living-diorama backdrop kit: ochre-and-slate mesa collar,
// truss bays, collimator pockets, a soaring canyon ring arc, astrolabe and the broken / mended Prism Spire.
import { box, deliver, finish, lathe, loft, material, occlude, place, reset, together, torus, tube } from "./lib/kit.js";

await reset(params);
const ochre = material("Ochre sandstone", "#c79a5e", { rough: 0.88 });
const sand = material("Pale canyon sand", "#e2c48d", { rough: 0.78 });
const dusk = material("Dusk rose slate", "#8a6560", { rough: 0.86 });
const slate = material("Canyon slate", "#4c5264", { rough: 0.9 });
const obsidian = material("Obsidian shade", "#2e2b36", { rough: 0.92 });
const brass = material("Brass collimator", "#c1964a", { metal: 0.74, rough: 0.34 });
const amber = material("Amber prism", "#ffc65a", { metal: 0.35, rough: 0.28, glow: 0.38 });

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

// ---- mesa_corner (~340 tris): 1.2 x 1.2 banded mesa bastion, 3.24 tall, brass collimator clasp ----
const mesaCorner = finish("mesa_corner", [
  place(box([1.2, 1.2, 0.34], obsidian, { bevel: 0.04 }), { at: [0, 0, 0.17] }),
  place(box([0.98, 0.98, 1.16], ochre, { bevel: 0.05 }), { at: [0, 0, 0.92] }),
  place(box([1.02, 1.02, 0.28], slate), { at: [0, 0, 1.64] }),
  place(box([0.92, 0.92, 0.78], ochre, { bevel: 0.04 }), { at: [0, 0, 2.16] }),
  place(box([1.2, 1.2, 0.2], sand, { bevel: 0.03 }), { at: [0, 0, 2.66] }),
  place(box([1.02, 1.02, 0.26], ochre, { bevel: 0.03 }), { at: [0, 0, 2.89] }),
  // pale sandstone corbels under the caprock
  [-1, 1].flatMap((sx) => [-1, 1].map((sy) => place(box([0.3, 0.18, 0.18], sand), { at: [sx * 0.5, sy * 0.42, 2.44] }))),
  [-1, 1].flatMap((sy) => [-1, 1].map((sx) => place(box([0.18, 0.3, 0.18], sand), { at: [sx * 0.42, sy * 0.5, 2.44] }))),
  // brass truss clasp with amber lens
  place(box([0.1, 0.4, 0.34], brass), { at: [0.51, 0, 1.3] }),
  place(box([0.06, 0.24, 0.2], amber), { at: [0.55, 0, 1.3] }),
  // slit spire pinnacle
  place(lathe([[0, 0], [0.42, 0], [0.28, 0.2], [0, 0.32]], sand, { sides: 4, crease: 25 }), { at: [0, 0, 3.02], turn: [0, 0, Math.PI / 4] }),
]);

// ---- truss_bay (~260 tris): 2.0 wide ochre retaining bay with recessed slot, slate cross-bracing and brass keystone ----
const trussBay = finish("truss_bay", [
  place(box([2.0, 0.56, 0.32], obsidian, { bevel: 0.025 }), { at: [0, 0, 0.16] }),
  place(box([1.9, 0.46, 2.38], ochre, { bevel: 0.03 }), { at: [0, 0, 1.51] }),
  place(box([2.0, 0.58, 0.24], sand, { bevel: 0.03 }), { at: [0, 0, 2.82] }),
  place(box([1.84, 0.5, 0.08], ochre), { at: [0, 0, 2.98] }),
  // inner face (-y): recessed slot, pilasters, slate X-bracing and brass keystone
  place(box([0.92, 0.08, 1.26], obsidian), { at: [0, -0.22, 1.0] }),
  place(box([0.66, 0.1, 0.28], obsidian), { at: [0, -0.22, 1.78] }),
  [-0.58, 0.58].map((x) => place(box([0.16, 0.12, 1.6], sand), { at: [x, -0.22, 1.16] })),
  place(box([0.2, 0.14, 0.2], brass), { at: [0, -0.25, 1.98] }),
  [-0.36, 0.36].map((x) => place(box([0.1, 0.08, 0.86], slate), { at: [x, -0.26, 1.0], turn: [0, 0, x > 0 ? 0.66 : -0.66] })),
  place(box([1.56, 0.07, 0.2], slate), { at: [0, -0.235, 0.44] }),
  place(box([1.72, 0.05, 0.07], sand), { at: [0, -0.25, 0.57] }),
  place(box([0.34, 0.06, 0.1], amber), { at: [0, -0.27, 1.98] }),
]);

// ---- collimator_pocket (~300 tris): 2.0 wide, 2.52 tall, split coping with brass collimator lens trough ----
const collimatorPocket = finish("collimator_pocket", [
  place(box([2.0, 0.56, 0.32], obsidian, { bevel: 0.025 }), { at: [0, 0, 0.16] }),
  place(box([1.9, 0.46, 1.96], ochre, { bevel: 0.03 }), { at: [0, 0, 1.3] }),
  [-0.8, 0.8].map((x) => place(box([0.4, 0.58, 0.24], sand, { bevel: 0.025 }), { at: [x, 0, 2.4] })),
  place(box([1.2, 0.44, 0.14], slate), { at: [0, 0, 2.35] }),
  place(box([1.0, 0.36, 0.05], brass), { at: [0, 0, 2.39] }),
  place(box([0.82, 0.26, 0.06], amber), { at: [0, 0, 2.41] }),
  // inner recessed collimator slot, cheek ribs and lens frame
  place(box([0.9, 0.08, 0.9], obsidian), { at: [0, -0.22, 1.4] }),
  [-0.52, 0.52].map((x) => place(box([0.14, 0.1, 1.5], sand), { at: [x, -0.22, 1.25] })),
  place(box([0.3, 0.12, 0.44], brass), { at: [0, -0.25, 1.5] }),
  place(box([0.18, 0.06, 0.26], amber), { at: [0, -0.3, 1.5] }),
  [-0.3, 0.3].map((x) => place(box([0.12, 0.05, 0.14], brass), { at: [x, -0.26, 0.82] })),
]);

// ---- canyon_ring_arc (~1600 tris): 120 degree layered canyon-ring arc, radius ~10.6 ----
const R = 10.6;
const canyonArc = finish("canyon_ring_arc", [
  // stepped mesa piers round the lower mist
  [-60, -40, -20, 0, 20, 40, 60].flatMap((deg, i) => {
    const a = deg * RAD;
    return [
      onArc(box([0.98, 0.72, 0.34], obsidian), a, R, 0.17),
      onArc(box([0.62, 0.5, 1.16], ochre), a, R, 0.92),
      onArc(box([0.84, 0.66, 0.2], sand), a, R, 1.56),
      ...(i % 2 === 0 ? [onArc(box([0.3, 0.42, 0.22], slate), a, R, 0.7)] : []),
    ];
  }),
  // ring deck and stepped parapet
  ...Array.from({ length: 12 }, (_, i) => {
    const a = (-55 + i * 10) * RAD;
    return [
      onArc(box([0.56, 2.02, 0.22], ochre, { bevel: 0.02 }), a, R, 1.22),
      onArc(box([0.2, 1.55, 0.16], sand), a, R + 0.28, 1.68),
      ...(i % 2 === 0 ? [onArc(box([0.22, 0.56, 0.28], sand), a, R + 0.28, 1.88)] : []),
    ];
  }).flat(),
  // voussoir ring arches between the piers
  ...Array.from({ length: 6 }, (_, i) => {
    const aMid = (-50 + i * 20) * RAD;
    return Array.from({ length: 5 }, (_, k) => {
      const al = (-48 + k * 24) * RAD, rr = 1.6, tang = Math.sin(al) * rr, zc = (1.05 - rr) + Math.cos(al) * rr;
      const cx = Math.cos(aMid) * R + Math.sin(aMid) * tang, cy = -Math.sin(aMid) * R + Math.cos(aMid) * tang;
      const ob = box([0.34, 0.86, 0.22], dusk);
      place(ob, { at: [cx, cy, zc], turn: [al, 0, -aMid] });
      return ob;
    });
  }).flat(),
  // raking buttress fins on the outer face
  [-44, -15, 15, 44].map((deg) => {
    const a = deg * RAD;
    return onArc(box([0.9, 0.28, 1.28], slate), a, R - 0.34, 0.64);
  }),
  // upper steps, finials and brass collimator struts
  [-35, 0, 35].map((deg) => onArc(box([0.36, 1.1, 0.22], ochre), deg * RAD, R - 0.1, 1.86)),
  [-22, 22].map((deg) => onArc(lathe([[0, 0], [0.24, 0], [0.2, 0.42], [0.08, 0.7], [0, 0.76]], sand, { sides: 6, crease: 20 }), deg * RAD, R, 1.92)),
  [-30, 30].map((deg) => onArc(box([0.12, 0.34, 0.42], brass), deg * RAD, R + 0.32, 1.5)),
  [-8, 8].map((deg) => onArc(box([0.16, 0.58, 0.16], brass), deg * RAD, R - 0.16, 1.96)),
]);

// ---- astrolabe_ring (~380 tris): upright brass astrolabe with nested silver rings and amber prism pointer ----
const astrolabe = finish("astrolabe_ring", [
  place(lathe([[0, 0], [0.46, 0], [0.42, 0.14], [0.26, 0.22], [0, 0.24]], obsidian, { sides: 8, crease: 25 }), {}),
  place(lathe([[0.18, 0.22], [0.15, 0.62], [0.1, 0.84], [0, 0.88]], ochre, { sides: 6, crease: 25 }), {}),
  place(lathe([[0.3, 0.78], [0.42, 0.86], [0.4, 1.0], [0.16, 1.04], [0, 1.04]], brass, { sides: 8, crease: 25 }), {}),
  // outer vertical astrolabe ring
  place(torus(0.72, 0.075, brass, { sides: 14, fine: 4 }), { at: [0, 0, 1.58], turn: [Math.PI / 2, 0, 0] }),
  // nested inner silver ring and crossbars
  place(torus(0.42, 0.045, sand, { sides: 10, fine: 4 }), { at: [0.02, 0, 1.58], turn: [Math.PI / 2, 0, 0.5] }),
  place(box([0.84, 0.07, 0.07], slate), { at: [0, 0, 1.58], turn: [0, 0, 0.5] }),
  place(box([0.07, 0.84, 0.07], slate), { at: [0, 0, 1.58], turn: [0, 0.5, 0] }),
  place(lathe([[0, 0], [0.14, 0], [0.1, 0.22], [0, 0.28]], amber, { sides: 5, crease: 20 }), { at: [0, 0, 1.56], turn: [Math.PI / 2, 0, 0.9] }),
  place(box([0.86, 0.26, 0.12], sand), { at: [0.52, 0, 0.06], turn: [0, 0, 0.5] }),
  place(box([0.3, 0.3, 0.22], slate), { at: [-0.5, 0.1, 0.11], turn: [0, 0, 0.2] }),
]);

// ---- spire_mended (~1050 tris): upright Prism Spire with mirrored prism collars and an amber crystal crown ----
const spireMended = finish("spire_mended", [
  // stepped octagonal base
  place(lathe([[0, 0], [1.02, 0], [1.02, 0.28], [0.86, 0.42], [0, 0.42]], obsidian, { sides: 8, crease: 25 }), {}),
  place(lathe([[0, 0.42], [0.8, 0.42], [0.76, 0.7], [0.6, 0.82], [0, 0.82]], ochre, { sides: 8, crease: 25 }), {}),
  // tapering prism shaft with stacked collars
  place(lathe([[0.56, 0.82], [0.54, 1.6], [0.6, 1.68], [0.6, 1.84], [0.48, 1.92], [0.42, 2.9], [0.48, 2.98], [0.48, 3.12], [0.36, 3.2], [0.34, 4.05], [0.5, 4.15], [0.5, 4.32], [0, 4.38]], ochre, { sides: 8, crease: 25 }), {}),
  place(lathe([[0.54, 1.48], [0.66, 1.56], [0.66, 1.76], [0.54, 1.82]], brass, { sides: 8, crease: 25 }), {}),
  place(lathe([[0.44, 2.8], [0.58, 2.88], [0.58, 3.06], [0.44, 3.12]], brass, { sides: 8, crease: 25 }), {}),
  // prism lantern crown
  place(lathe([[0.4, 4.32], [0.62, 4.44], [0.62, 4.62], [0.4, 4.7]], sand, { sides: 8, crease: 25 }), {}),
  [[0.44, 0], [-0.44, 0], [0, 0.44], [0, -0.44]].map(([x, y], i) => place(box([i < 2 ? 0.12 : 0.26, i < 2 ? 0.26 : 0.12, 0.48], amber), { at: [x, y, 5.0] })),
  place(lathe([[0, 5.24], [0.54, 5.36], [0.18, 6.06], [0.08, 6.3], [0, 6.56]], obsidian, { sides: 8, crease: 25 }), {}),
  place(lathe([[0.06, 5.46], [0.3, 5.56], [0.26, 5.74], [0.06, 5.82], [0, 5.88]], brass, { sides: 8, crease: 25 }), {}),
  place(lathe([[0, 6.52], [0.1, 6.68], [0, 6.94]], amber, { sides: 6, crease: 25 }), {}),
  // railing merlons around the lantern gallery
  Array.from({ length: 8 }, (_, i) => { const a = i / 8 * Math.PI * 2; return place(box([0.18, 0.18, 0.22], sand), { at: [Math.cos(a) * 0.68, Math.sin(a) * 0.68, 4.62] }); }),
  // corner buttresses, prism fins and glowing lancets
  [-1, 1].flatMap((sx) => [-1, 1].map((sy) => place(box([0.24, 0.24, 1.6], slate, { bevel: 0.02 }), { at: [sx * 0.66, sy * 0.66, 0.9] }))),
  [[0, 1], [0, -1], [1, 0], [-1, 0]].flatMap(([dx, dz]) => [
    place(box([0.18, 0.18, 1.3], dusk), { at: [dx * 0.7, dz * 0.7, 2.4], turn: [dz * 0.22, 0, dx * -0.22] }),
    place(box([0.1, 0.1, 0.5], amber), { at: [dx * 0.48, dz * 0.48, 3.3] }),
  ]),
  Array.from({ length: 4 }, (_, i) => { const a = i * Math.PI / 2 + Math.PI / 4; return place(lathe([[0, 0], [0.2, 0], [0.12, 0.44], [0, 0.56]], sand, { sides: 4, crease: 25 }), { at: [Math.cos(a) * 0.78, Math.sin(a) * 0.78, 1.66] }); }),
  place(torus(0.84, 0.06, brass, { sides: 12, fine: 4 }), { at: [0, 0, 0.94] }),
]);

// ---- spire_broken (~1050 tris): fractured Prism Spire stump with slipped prism crown and fallen shards ----
const spireStump = [
  place(lathe([[0, 0], [1.02, 0], [1.02, 0.28], [0.86, 0.42], [0, 0.42]], obsidian, { sides: 8, crease: 25 }), {}),
  place(lathe([[0, 0.42], [0.8, 0.42], [0.76, 0.7], [0.6, 0.82], [0, 0.82]], ochre, { sides: 8, crease: 25 }), {}),
  // jagged cracked shaft stump
  place(lathe([[0.56, 0.82], [0.54, 1.6], [0.6, 1.68], [0.6, 1.84], [0.48, 1.92], [0.44, 2.42], [0.34, 2.18], [0.22, 2.66], [0.12, 2.32], [0, 2.5]], ochre, { sides: 8, crease: 25 }), {}),
  place(lathe([[0.54, 1.48], [0.66, 1.56], [0.66, 1.76], [0.54, 1.82]], brass, { sides: 8, crease: 25 }), {}),
  [-1, 1].flatMap((sx) => [-1, 1].map((sy) => place(box([0.24, 0.24, 1.3], slate, { bevel: 0.02 }), { at: [sx * 0.66, sy * 0.66, 0.76] }))),
  // splintered prism ribs leaning from the stump
  place(box([0.24, 0.34, 1.1], dusk, { bevel: 0.02 }), { at: [0.32, 0.2, 2.06], turn: [0.34, 0.2, 0.16] }),
  place(box([0.2, 0.28, 0.86], ochre), { at: [-0.24, -0.2, 2.0], turn: [-0.3, 0.26, 0.1] }),
  place(box([0.18, 0.18, 0.56], brass), { at: [0.08, 0.38, 2.24], turn: [0.42, 0.12, 0.3] }),
  // fallen prism blocks, shards and broken amber crystals
  place(box([0.54, 0.42, 0.24], slate, { bevel: 0.02 }), { at: [1.4, -0.36, 0.12], turn: [0, 0, 0.52] }),
  place(box([0.42, 0.32, 0.2], ochre, { bevel: 0.02 }), { at: [-1.22, 0.46, 0.1], turn: [0, 0, -0.42] }),
  place(box([0.46, 0.28, 0.18], sand), { at: [-0.3, -1.2, 0.09], turn: [0, 0, 0.22] }),
  place(box([0.36, 0.26, 0.2], ochre), { at: [0.96, 0.96, 0.1], turn: [0, 0, 0.88] }),
  place(box([0.3, 0.24, 0.16], dusk), { at: [-1.05, -0.72, 0.08], turn: [0, 0, -0.66] }),
  place(box([0.22, 0.2, 0.3], amber), { at: [0.6, -0.96, 0.15], turn: [0, 0, 0.34] }),
  place(box([0.2, 0.18, 0.26], amber), { at: [-0.84, 0.94, 0.14], turn: [0, 0, -0.5] }),
  place(lathe([[0, 0], [0.18, 0], [0.14, 0.36], [0, 0.52]], sand, { sides: 5, crease: 20 }), { at: [1.5, 0.66, 0.32], turn: [0.5, 0.2, 1.0] }),
  place(torus(0.5, 0.05, brass, { sides: 10, fine: 4 }), { at: [-0.78, 0.78, 0.32], turn: [0.4, 0.24, 0] }),
];
const slippedCrown = [
  place(lathe([[0.4, 0], [0.62, 0.12], [0.62, 0.3], [0.4, 0.38]], sand, { sides: 8, crease: 25 }), {}),
  [[0.44, 0], [-0.44, 0], [0, 0.44], [0, -0.44]].map(([x, y], i) => place(box([i < 2 ? 0.12 : 0.26, i < 2 ? 0.26 : 0.12, 0.48], amber), { at: [x, y, 0.68] })),
  place(lathe([[0, 0.92], [0.54, 1.04], [0.18, 1.74], [0, 2.24]], obsidian, { sides: 8, crease: 25 }), {}),
  place(lathe([[0.06, 1.14], [0.3, 1.24], [0.26, 1.42], [0, 1.5]], brass, { sides: 8, crease: 25 }), {}),
  place(lathe([[0, 2.2], [0.1, 2.36], [0, 2.62]], amber, { sides: 6, crease: 25 }), {}),
  Array.from({ length: 4 }, (_, i) => { const a = i * Math.PI / 2; return place(box([0.18, 0.18, 0.22], sand), { at: [Math.cos(a) * 0.68, Math.sin(a) * 0.68, 0.3] }); }),
  place(box([0.18, 0.18, 1.3], dusk), { at: [0.7, 0.1, 0.5], turn: [0.1, 0, -0.2] }),
];
const spireBroken = finish("spire_broken", [
  ...spireStump,
  ...together(slippedCrown, { at: [0.86, -0.34, 2.3], turn: [0.42, 0.24, 0.34] }),
]);

const kit = [mesaCorner, trussBay, collimatorPocket, canyonArc, astrolabe, spireBroken, spireMended];
bake(kit, { reach: 0.26, strength: 0.8 });
return await deliver(kit, { ...params, triangles: 5200, look: [4.0, -1.2, 0.6], far: 12.5, apart: 3.4 });
