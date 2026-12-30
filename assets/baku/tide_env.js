// Phase 14B — Tiderunner Shoals / Reverse Hall 1 & Hall 5 living-diorama backdrop kit: seafoam limestone collar, tide-gate
// arches, a bobbing buoy-weir and the broken / mended Shoals Lighthouse.
import { band, box, deliver, finish, lathe, loft, material, occlude, place, reset, together, torus, tube } from "./lib/kit.js";

await reset(params);
const foam = material("Seafoam limestone", "#b9d0c4", { rough: 0.86 });
const pale = material("Pale tide ivory", "#e3ead7", { rough: 0.74 });
const slate = material("Wet tide slate", "#465864", { rough: 0.88 });
const deep = material("Caisson shade", "#2e3d4c", { rough: 0.92 });
const teal = material("Shoal teal", "#3f7f88", { rough: 0.6 });
const brass = material("Sea brass", "#b98f4c", { metal: 0.72, rough: 0.36 });
const amber = material("Beacon amber", "#ffcb66", { metal: 0.4, rough: 0.28, glow: 0.35 });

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

// ---- breakwater_corner (~340 tris): 1.2 x 1.2 corner bastion, 3.24 tall, pale ivory corbels and a brass mooring bollard ----
const cornerPier = finish("breakwater_corner", [
  place(box([1.2, 1.2, 0.34], slate, { bevel: 0.04 }), { at: [0, 0, 0.17] }),
  place(box([0.98, 0.98, 2.08], foam, { bevel: 0.05 }), { at: [0, 0, 1.38] }),
  place(box([1.2, 1.2, 0.2], pale, { bevel: 0.03 }), { at: [0, 0, 2.52] }),
  place(box([1.02, 1.02, 0.34], foam, { bevel: 0.03 }), { at: [0, 0, 2.79] }),
  // pale sea-ivory corbels under the coping
  [-1, 1].flatMap((sx) => [-1, 1].map((sy) => place(box([0.3, 0.18, 0.18], pale), { at: [sx * 0.5, sy * 0.42, 2.36] }))),
  [-1, 1].flatMap((sy) => [-1, 1].map((sx) => place(box([0.18, 0.3, 0.18], pale), { at: [sx * 0.42, sy * 0.5, 2.36] }))),
  // weathered brass mooring band and teal tide-mark plaque
  place(box([0.1, 0.42, 0.3], brass), { at: [0.51, 0, 1.08] }),
  place(box([0.06, 0.26, 0.18], teal), { at: [0.55, 0, 1.08] }),
  // bollard ring perched on the cap
  place(lathe([[0, 0], [0.3, 0], [0.26, 0.14], [0.14, 0.36], [0, 0.42]], slate, { sides: 4, crease: 25 }), { at: [0, 0, 2.96], turn: [0, 0, Math.PI / 4] }),
]);

// ---- seawall_bay (~260 tris): 2.0 wide retaining wall with recessed tide-gate arch and dry sluice channel ----
const wallBay = finish("seawall_bay", [
  place(box([2.0, 0.56, 0.32], slate, { bevel: 0.025 }), { at: [0, 0, 0.16] }),
  place(box([1.9, 0.46, 2.38], foam, { bevel: 0.03 }), { at: [0, 0, 1.51] }),
  place(box([2.0, 0.58, 0.24], pale, { bevel: 0.03 }), { at: [0, 0, 2.82] }),
  place(box([1.84, 0.5, 0.08], foam), { at: [0, 0, 2.98] }),
  // inner face (-y): recessed tide gate, pilasters, brass keystone, barred sluice grille
  place(box([0.9, 0.08, 1.18], deep), { at: [0, -0.22, 0.97] }),
  place(box([0.64, 0.1, 0.26], deep), { at: [0, -0.22, 1.72] }),
  [-0.58, 0.58].map((x) => place(box([0.16, 0.12, 1.56], pale), { at: [x, -0.22, 1.14] })),
  place(box([0.2, 0.14, 0.2], brass), { at: [0, -0.25, 1.94] }),
  [-0.22, 0, 0.22].map((x) => place(box([0.06, 0.1, 0.9], teal), { at: [x, -0.26, 0.88] })),
  // dry sluice channel and foam lip
  place(box([1.56, 0.07, 0.2], deep), { at: [0, -0.235, 0.42] }),
  place(box([1.72, 0.05, 0.07], pale), { at: [0, -0.25, 0.55] }),
]);

// ---- sluice_pocket (~280 tris): 2.0 wide, 2.52 tall (0.50 lower than seawall_bay), inlaid brass sluice-wheel ----
const sluicePocket = finish("sluice_pocket", [
  place(box([2.0, 0.56, 0.32], slate, { bevel: 0.025 }), { at: [0, 0, 0.16] }),
  place(box([1.9, 0.46, 1.96], foam, { bevel: 0.03 }), { at: [0, 0, 1.3] }),
  // split coping, lower central sluice trough with brass + amber inlay
  [-0.8, 0.8].map((x) => place(box([0.4, 0.58, 0.24], pale, { bevel: 0.025 }), { at: [x, 0, 2.4] })),
  place(box([1.2, 0.44, 0.14], deep), { at: [0, 0, 2.35] }),
  place(box([1.0, 0.36, 0.05], brass), { at: [0, 0, 2.39] }),
  place(box([0.82, 0.26, 0.06], teal), { at: [0, 0, 2.41] }),
  // inner recessed sluice channel, cheek ribs and brass valve wheel
  place(box([0.9, 0.08, 0.9], deep), { at: [0, -0.22, 1.4] }),
  [-0.52, 0.52].map((x) => place(box([0.14, 0.1, 1.5], pale), { at: [x, -0.22, 1.25] })),
  place(box([0.3, 0.12, 0.44], brass), { at: [0, -0.25, 1.5] }),
  place(box([0.18, 0.06, 0.26], amber), { at: [0, -0.3, 1.5] }),
  place(lathe([[0.16, 0], [0.2, 0.04], [0.2, 0.08], [0.16, 0.12]], brass, { sides: 8, crease: 20 }), { at: [0, -0.3, 0.92], turn: [Math.PI / 2, 0, 0] }),
]);

// ---- aqueduct_arc (~1550 tris): 120 degree tide-aqueduct arc, radius ~10.6 ----
const R = 10.6;
const aqueductArc = finish("aqueduct_arc", [
  // stepped sea piers round the lower mist (some with tide-mark plinths)
  [-60, -40, -20, 0, 20, 40, 60].flatMap((deg, i) => {
    const a = deg * RAD;
    return [
      onArc(box([0.98, 0.72, 0.34], slate), a, R, 0.17),
      onArc(box([0.62, 0.5, 1.16], foam), a, R, 0.92),
      onArc(box([0.84, 0.66, 0.2], pale), a, R, 1.56),
      ...(i % 2 === 0 ? [onArc(box([0.34, 0.38, 0.22], teal), a, R, 0.72)] : []),
    ];
  }),
  // tide aqueduct deck and stepped parapet
  ...Array.from({ length: 12 }, (_, i) => {
    const a = (-55 + i * 10) * RAD;
    return [
      onArc(box([0.56, 2.02, 0.22], foam, { bevel: 0.02 }), a, R, 1.22),
      onArc(box([0.2, 1.55, 0.16], pale), a, R + 0.28, 1.68),
      ...(i % 2 === 0 ? [onArc(box([0.22, 0.56, 0.28], pale), a, R + 0.28, 1.88)] : []),
      ...(i % 3 === 1 ? [onArc(box([0.3, 0.4, 0.14], brass), a, R + 0.3, 1.42)] : []),
    ];
  }).flat(),
  // rounded tide-gate voussoirs between the piers
  ...Array.from({ length: 6 }, (_, i) => {
    const aMid = (-50 + i * 20) * RAD;
    return Array.from({ length: 5 }, (_, k) => {
      const al = (-48 + k * 24) * RAD, rr = 1.6, tang = Math.sin(al) * rr, zc = (1.05 - rr) + Math.cos(al) * rr;
      const cx = Math.cos(aMid) * R + Math.sin(aMid) * tang, cy = -Math.sin(aMid) * R + Math.cos(aMid) * tang;
      const ob = box([0.34, 0.86, 0.22], slate);
      place(ob, { at: [cx, cy, zc], turn: [al, 0, -aMid] });
      return ob;
    });
  }).flat(),
  // raking wave-breaker fins on the outer face
  [-44, -15, 15, 44].map((deg) => {
    const a = deg * RAD;
    return onArc(box([0.9, 0.28, 1.28], slate), a, R - 0.34, 0.64);
  }),
  // upper steps and broken finials
  [-35, 0, 35].map((deg) => onArc(box([0.36, 1.1, 0.22], foam), deg * RAD, R - 0.1, 1.86)),
  [-22, 22].map((deg) => onArc(lathe([[0, 0], [0.24, 0], [0.2, 0.42], [0.08, 0.7], [0, 0.76]], pale, { sides: 6, crease: 20 }), deg * RAD, R, 1.92)),
]);

// ---- buoy_weir (~280 tris): floating bell-buoy / weir marker, 2.6 tall ----
const buoyWeir = finish("buoy_weir", [
  place(lathe([[0, 0], [0.58, 0], [0.7, 0.18], [0.58, 0.42], [0.3, 0.52], [0.3, 0.66], [0, 0.66]], teal, { sides: 6, crease: 25 }), {}),
  place(lathe([[0, 0.86], [0.58, 0.86], [0.66, 0.94], [0.66, 1.04], [0.54, 1.12], [0, 1.12]], pale, { sides: 6, crease: 25 }), {}),
  // open brass cage posts and lantern bell
  place(box([0.12, 0.12, 0.44], brass), { at: [0.3, 0, 1.34] }),
  place(box([0.12, 0.12, 0.44], brass), { at: [-0.3, 0, 1.34] }),
  place(box([0.12, 0.12, 0.44], brass), { at: [0, 0.3, 1.34] }),
  place(box([0.12, 0.12, 0.44], brass), { at: [0, -0.3, 1.34] }),
  place(lathe([[0, 1.16], [0.2, 1.2], [0.24, 1.46], [0.12, 1.7], [0, 1.76]], amber, { sides: 6, crease: 25 }), {}),
  place(lathe([[0.03, 1.72], [0.03, 2.22], [0.09, 2.24], [0.09, 2.26], [0, 2.34]], brass, { sides: 5, crease: 20 }), {}),
  place(box([0.5, 0.05, 0.22], pale), { at: [0.25, 0, 2.34] }),
  place(box([0.34, 0.04, 0.14], teal), { at: [0.2, 0, 2.34] }),
  place(torus(0.36, 0.045, brass, { sides: 8, fine: 4 }), { at: [0, 0, 0.82] }),
]);

// ---- lighthouse_mended (~1100 tris): upright distant Shoals Lighthouse with a warm amber-beacon lantern crown ----
const towerBase = (mat) => [
  place(lathe([[0, 0], [1.12, 0], [1.12, 0.3], [0.94, 0.46], [0.86, 0.86], [0.72, 0.98], [0, 0.98]], slate, { sides: 10, crease: 25 }), {}),
];
const lighthouseMended = finish("lighthouse_mended", [
  ...towerBase(),
  // banded tapering tower
  place(lathe([[0.72, 0.98], [0.68, 2.0], [0.74, 2.1], [0.74, 2.32], [0.62, 2.44], [0.56, 3.6], [0.62, 3.7], [0.62, 3.88], [0, 3.88]], foam, { sides: 10, crease: 25 }), {}),
  place(lathe([[0.68, 1.72], [0.78, 1.8], [0.78, 2.0], [0.68, 2.06]], pale, { sides: 10, crease: 25 }), {}),
  place(lathe([[0.6, 3.98], [0.86, 4.1], [0.86, 4.3], [0.56, 4.38]], pale, { sides: 10, crease: 25 }), {}),
  // gallery railing merlons
  Array.from({ length: 8 }, (_, i) => { const a = i / 8 * Math.PI * 2; return place(box([0.16, 0.16, 0.28], pale), { at: [Math.cos(a) * 0.74, Math.sin(a) * 0.74, 4.55] }); }),
  // lantern room with warm amber panes
  place(lathe([[0.52, 4.62], [0.5, 5.24], [0.66, 5.32], [0.66, 5.46], [0.46, 5.54]], pale, { sides: 8, crease: 25 }), {}),
  [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].map(([x, y], i) => place(box([i < 2 ? 0.12 : 0.24, i < 2 ? 0.24 : 0.12, 0.44], amber), { at: [x, y, 4.96] })),
  // conical roof, brass vent and beacon finial
  place(lathe([[0, 5.54], [0.62, 5.64], [0.2, 6.42], [0.08, 6.62], [0, 6.82]], slate, { sides: 8, crease: 25 }), {}),
  place(lathe([[0.08, 5.72], [0.32, 5.82], [0.28, 5.98], [0.07, 6.04], [0, 6.1]], brass, { sides: 8, crease: 25 }), {}),
  place(lathe([[0, 6.8], [0.09, 6.94], [0, 7.16]], amber, { sides: 6, crease: 25 }), {}),
  // corner buttresses and warm lit lancets
  [-1, 1].flatMap((sx) => [-1, 1].map((sy) => place(box([0.22, 0.22, 1.3], slate, { bevel: 0.02 }), { at: [sx * 0.62, sy * 0.62, 0.82] }))),
  ...[[0.66, 0], [-0.66, 0], [0, 0.66], [0, -0.66]].flatMap(([x, y], i) => {
    const sx = i < 2 ? 0.12 : 0.05, sy = i < 2 ? 0.05 : 0.12;
    return [place(box([sx, sy, 0.44], amber), { at: [x, y, 2.7] }), place(box([sx * 1.8, sy * 1.8, 0.1], pale), { at: [x, y, 2.46] })];
  }),
  // doorway and lower sea-gate
  place(box([0.34, 0.1, 0.56], deep), { at: [0.72, 0, 0.5] }),
  place(box([0.42, 0.1, 0.12], brass), { at: [0.72, 0, 0.84] }),
  // spiral stair ribs and brass base ring
  [0, 1, 2, 3].map((i) => { const a = i * 1.6 + 0.5; return place(box([0.1, 0.18, 0.24], slate), { at: [Math.cos(a) * 0.68, Math.sin(a) * 0.68, 1.3 + i * 0.5], turn: [0, 0, a] }); }),
  place(torus(0.84, 0.06, brass, { sides: 12, fine: 4 }), { at: [0, 0, 1.0] }),
]);

// ---- lighthouse_broken (~1100 tris): fractured distant Lighthouse stump with a slipped lantern cap and fallen masonry ----
const lhStump = [
  ...towerBase(),
  // cracked lower shaft with jagged break
  place(lathe([[0.72, 0.98], [0.68, 1.86], [0.74, 1.96], [0.7, 2.28], [0.56, 2.14], [0.48, 2.5], [0.34, 2.32], [0.22, 2.66], [0, 2.5]], foam, { sides: 10, crease: 25 }), {}),
  place(lathe([[0.68, 1.72], [0.78, 1.8], [0.78, 2.0], [0.68, 2.06]], pale, { sides: 10, crease: 25 }), {}),
  [-1, 1].flatMap((sx) => [-1, 1].map((sy) => place(box([0.22, 0.22, 1.2], slate, { bevel: 0.02 }), { at: [sx * 0.62, sy * 0.62, 0.76] }))),
  place(box([0.34, 0.1, 0.56], deep), { at: [0.72, 0, 0.5] }),
  // splintered stone ribs leaning from the stump
  place(box([0.26, 0.42, 1.2], foam, { bevel: 0.02 }), { at: [0.3, 0.2, 2.42], turn: [0.32, 0.2, 0.18] }),
  place(box([0.2, 0.34, 0.96], slate, { bevel: 0.02 }), { at: [-0.25, -0.2, 2.3], turn: [-0.28, 0.26, 0.1] }),
  place(box([0.22, 0.3, 0.64], pale), { at: [0.1, 0.44, 2.6], turn: [0.4, 0.1, 0.3] }),
  // fallen rubble, blocks and shards at its foot
  place(box([0.56, 0.42, 0.26], slate, { bevel: 0.025 }), { at: [1.42, -0.32, 0.13], turn: [0, 0, 0.5] }),
  place(box([0.42, 0.34, 0.22], foam, { bevel: 0.02 }), { at: [-1.28, 0.5, 0.11], turn: [0, 0, -0.4] }),
  place(box([0.5, 0.3, 0.18], pale, { bevel: 0.02 }), { at: [-0.3, -1.24, 0.09], turn: [0, 0, 0.24] }),
  place(box([0.38, 0.26, 0.2], pale), { at: [1.05, 1.02, 0.1], turn: [0, 0, 0.9] }),
  place(box([0.3, 0.24, 0.16], foam), { at: [-1.1, -0.7, 0.08], turn: [0, 0, -0.7] }),
  place(box([0.42, 0.2, 0.12], brass), { at: [0.62, -1.02, 0.06], turn: [0, 0, 0.32] }),
  place(torus(0.52, 0.05, brass, { sides: 10, fine: 4 }), { at: [-0.86, 0.84, 0.26], turn: [0.35, 0.2, 0] }),
  place(lathe([[0, 0], [0.2, 0], [0.17, 0.36], [0.07, 0.58], [0, 0.64]], pale, { sides: 6, crease: 20 }), { at: [1.56, 0.72, 0.34], turn: [0.4, 0.3, 1.1] }),
];
const slippedCap = [
  place(lathe([[0.86, 0.06], [0.86, 0.26], [0.56, 0.34]], pale, { sides: 8, crease: 25 }), {}),
  // lantern cage, tilted with the cap
  place(lathe([[0.46, 0.36], [0.44, 0.9], [0.58, 0.98], [0.58, 1.1], [0.4, 1.18]], foam, { sides: 8, crease: 25 }), {}),
  [[0.46, 0], [-0.46, 0], [0, 0.46], [0, -0.46]].map(([x, y], i) => place(box([i < 2 ? 0.1 : 0.22, i < 2 ? 0.22 : 0.1, 0.38], amber), { at: [x, y, 0.62] })),
  place(lathe([[0, 1.18], [0.56, 1.28], [0.18, 1.96], [0, 2.14]], slate, { sides: 8, crease: 25 }), {}),
  place(lathe([[0, 2.12], [0.08, 2.24], [0, 2.44]], amber, { sides: 6, crease: 25 }), {}),
  place(box([0.16, 0.16, 0.24], pale), { at: [Math.cos(0.6) * 0.62, Math.sin(0.6) * 0.62, 0.24] }),
  place(box([0.16, 0.16, 0.24], pale), { at: [Math.cos(3.2) * 0.62, Math.sin(3.2) * 0.62, 0.24] }),
];
const lhBroken = finish("lighthouse_broken", [
  ...lhStump,
  ...together(slippedCap, { at: [0.88, -0.42, 2.06], turn: [0.38, 0.2, 0.3] }),
]);

const kit = [cornerPier, wallBay, sluicePocket, aqueductArc, buoyWeir, lhBroken, lighthouseMended];
bake(kit, { reach: 0.26, strength: 0.8 });
return await deliver(kit, { ...params, triangles: 5200, look: [4.0, -1.2, 0.6], far: 12.5, apart: 3.4 });
