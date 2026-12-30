// Phase 14B — Confluence Cairn living-diorama backdrop kit: interlocking pale sandstone & dark river-slate
// masonry collar, runnel bays, terraced valley arc, balanced cairn and the broken / mended Confluence Cairn.
import { box, deliver, finish, lathe, loft, material, occlude, place, reset, together, torus, tube } from "./lib/kit.js";

await reset(params);
const sandstone = material("Pale sandstone", "#d9c39a", { rough: 0.86 });
const cream = material("Cream river stone", "#efe0be", { rough: 0.76 });
const slate = material("Dark river slate", "#4c505c", { rough: 0.9 });
const teal = material("Runnel teal", "#5f9b93", { rough: 0.55, glow: 0.16 });
const brass = material("Cairn brass", "#b28b4e", { metal: 0.66, rough: 0.38 });
const amber = material("Cairn beacon", "#ffd27a", { metal: 0.35, rough: 0.28, glow: 0.36 });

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

// ---- cairn_corner (~300 tris): 1.2 x 1.2 interlocked sandstone-and-slate corner bastion, 3.4 tall ----
const cairnCorner = finish("cairn_corner", [
  place(box([1.2, 1.2, 0.34], slate, { bevel: 0.04 }), { at: [0, 0, 0.17] }),
  place(box([0.98, 0.98, 1.12], sandstone, { bevel: 0.05 }), { at: [0, 0, 0.9] }),
  place(box([1.04, 1.04, 0.22], slate), { at: [0, 0, 1.57] }),
  place(box([0.92, 0.92, 0.86], sandstone, { bevel: 0.05 }), { at: [0, 0, 2.11] }),
  place(box([0.98, 0.98, 0.16], slate), { at: [0, 0, 2.6] }),
  place(box([1.2, 1.2, 0.2], cream, { bevel: 0.03 }), { at: [0, 0, 2.7] }),
  place(box([1.02, 1.02, 0.28], sandstone), { at: [0, 0, 2.94] }),
  // four cream corbels under the capstone
  [-1, 1].flatMap((sx) => [-1, 1].map((sy) => place(box([0.3, 0.18, 0.18], cream), { at: [sx * 0.5, sy * 0.42, 2.46] }))),
  // brass river gauge and teal inlay
  place(box([0.1, 0.4, 0.32], brass), { at: [0.51, 0, 1.3] }),
  place(box([0.06, 0.24, 0.2], teal), { at: [0.55, 0, 1.3] }),
  place(lathe([[0, 0], [0.42, 0], [0.28, 0.2], [0, 0.32]], cream, { sides: 4, crease: 25 }), { at: [0, 0, 3.08], turn: [0, 0, Math.PI / 4] }),
]);

// ---- runnel_bay (~264 tris): 2.0 wide interlocking masonry bay with recessed river runnel ----
const runnelBay = finish("runnel_bay", [
  place(box([2.0, 0.56, 0.32], slate, { bevel: 0.025 }), { at: [0, 0, 0.16] }),
  place(box([1.9, 0.46, 2.38], sandstone, { bevel: 0.03 }), { at: [0, 0, 1.51] }),
  place(box([2.0, 0.58, 0.24], cream, { bevel: 0.03 }), { at: [0, 0, 2.82] }),
  place(box([1.84, 0.5, 0.08], sandstone), { at: [0, 0, 2.98] }),
  // inner face (-y): recessed runnel, pilasters, lintel, brass keystone and teal stream
  place(box([0.94, 0.08, 1.2], slate), { at: [0, -0.22, 0.96] }),
  place(box([0.66, 0.1, 0.26], slate), { at: [0, -0.22, 1.74] }),
  [-0.58, 0.58].map((x) => place(box([0.16, 0.12, 1.56], cream), { at: [x, -0.22, 1.14] })),
  place(box([0.74, 0.12, 0.16], cream), { at: [0, -0.22, 2.02] }),
  place(box([0.2, 0.14, 0.2], brass), { at: [0, -0.25, 1.98] }),
  place(box([1.14, 0.08, 0.1], teal), { at: [0, -0.24, 0.66] }),
  place(box([1.3, 0.06, 0.08], cream), { at: [0, -0.25, 0.56] }),
  [-0.36, 0.36].map((x) => place(box([0.34, 0.14, 0.22], sandstone), { at: [x, -0.24, 0.4] })),
]);

// ---- stone_pocket (~272 tris): 2.0 wide, 2.52 tall, split coping with stacked-stone clasp and teal seam ----
const stonePocket = finish("stone_pocket", [
  place(box([2.0, 0.56, 0.32], slate, { bevel: 0.025 }), { at: [0, 0, 0.16] }),
  place(box([1.9, 0.46, 1.96], sandstone, { bevel: 0.03 }), { at: [0, 0, 1.3] }),
  [-0.8, 0.8].map((x) => place(box([0.4, 0.58, 0.24], cream, { bevel: 0.025 }), { at: [x, 0, 2.4] })),
  place(box([1.2, 0.44, 0.14], slate), { at: [0, 0, 2.35] }),
  place(box([0.92, 0.34, 0.1], sandstone), { at: [0, 0, 2.38] }),
  place(box([0.7, 0.22, 0.06], teal), { at: [0, 0, 2.42] }),
  // inner recessed seam channel, cheek ribs and brass marker
  place(box([0.9, 0.08, 0.9], slate), { at: [0, -0.22, 1.4] }),
  [-0.52, 0.52].map((x) => place(box([0.14, 0.1, 1.5], cream), { at: [x, -0.22, 1.25] })),
  place(box([0.3, 0.12, 0.44], sandstone), { at: [0, -0.25, 1.5] }),
  place(box([0.16, 0.06, 0.26], brass), { at: [0, -0.3, 1.5] }),
]);

// ---- valley_terrace_arc (~1430 tris): 120 degree terraced valley retaining arc, radius ~10.6 ----
const R = 10.6;
const valleyArc = finish("valley_terrace_arc", [
  // stepped retaining piers round the lower mist
  [-60, -40, -20, 0, 20, 40, 60].flatMap((deg) => {
    const a = deg * RAD;
    return [
      onArc(box([0.98, 0.72, 0.34], slate), a, R, 0.17),
      onArc(box([0.62, 0.5, 1.16], sandstone), a, R, 0.92),
      onArc(box([0.84, 0.66, 0.2], cream), a, R, 1.56),
    ];
  }),
  // terrace deck and stepped parapet
  ...Array.from({ length: 12 }, (_, i) => {
    const a = (-55 + i * 10) * RAD;
    return [
      onArc(box([0.56, 2.02, 0.22], sandstone, { bevel: 0.02 }), a, R, 1.22),
      onArc(box([0.2, 1.55, 0.16], cream), a, R + 0.28, 1.68),
      ...(i % 3 === 1 ? [onArc(box([0.22, 0.56, 0.28], slate), a, R + 0.28, 1.88)] : []),
    ];
  }).flat(),
  // interlocking voussoir rings between the piers
  ...Array.from({ length: 6 }, (_, i) => {
    const aMid = (-50 + i * 20) * RAD;
    return Array.from({ length: 5 }, (_, k) => {
      const al = (-48 + k * 24) * RAD, rr = 1.6, tang = Math.sin(al) * rr, zc = (1.05 - rr) + Math.cos(al) * rr;
      const cx = Math.cos(aMid) * R + Math.sin(aMid) * tang, cy = -Math.sin(aMid) * R + Math.cos(aMid) * tang;
      const ob = box([0.34, 0.86, 0.22], k % 2 ? slate : cream);
      place(ob, { at: [cx, cy, zc], turn: [al, 0, -aMid] });
      return ob;
    });
  }).flat(),
  // raking buttress fins on the outer face
  [-44, -15, 15, 44].map((deg) => {
    const a = deg * RAD;
    return onArc(box([0.9, 0.28, 1.28], slate), a, R - 0.34, 0.64);
  }),
  // upper steps and finials
  [-35, 0, 35].map((deg) => onArc(box([0.36, 1.1, 0.22], sandstone), deg * RAD, R - 0.1, 1.86)),
  [-22, 22].map((deg) => onArc(lathe([[0, 0], [0.24, 0], [0.24, 0.3], [0, 0.68]], cream, { sides: 4, crease: 20 }), deg * RAD, R, 1.92)),
]);

// ---- stacked_cairn (~310 tris): balanced river-stone cairn, 2.5 tall, with a brass sky-stone marker ----
const stackedCairn = finish("stacked_cairn", [
  place(lathe([[0, 0], [0.56, 0], [0.6, 0.12], [0.48, 0.24], [0, 0.26]], slate, { sides: 7, crease: 25 }), {}),
  place(lathe([[0, 0.26], [0.44, 0.26], [0.5, 0.42], [0.4, 0.6], [0, 0.62]], sandstone, { sides: 7, crease: 25 }), {}),
  place(lathe([[0, 0.62], [0.38, 0.62], [0.44, 0.78], [0.34, 0.96], [0, 0.98]], slate, { sides: 7, crease: 25 }), { at: [0.05, 0.02, 0] }),
  place(lathe([[0, 0.98], [0.32, 0.98], [0.38, 1.14], [0.28, 1.32], [0, 1.34]], cream, { sides: 7, crease: 25 }), { at: [-0.04, 0.03, 0] }),
  place(lathe([[0, 1.34], [0.24, 1.34], [0.28, 1.5], [0.2, 1.66], [0, 1.68]], sandstone, { sides: 6, crease: 25 }), { at: [0.03, -0.03, 0] }),
  place(lathe([[0, 1.68], [0.18, 1.68], [0.22, 1.84], [0.12, 1.98], [0, 2.0]], slate, { sides: 6, crease: 25 }), { at: [-0.03, 0.01, 0] }),
  place(lathe([[0, 2.0], [0.12, 2.0], [0.14, 2.12], [0, 2.28]], cream, { sides: 5, crease: 25 }), {}),
  place(box([0.07, 0.07, 0.5], brass), { at: [0.24, 0, 2.2] }),
  place(box([0.3, 0.04, 0.16], teal), { at: [0.34, 0, 2.36] }),
  place(box([0.22, 0.2, 0.12], sandstone), { at: [-0.44, 0.1, 0.06], turn: [0, 0, 0.3] }),
  place(box([0.18, 0.16, 0.1], slate), { at: [0.46, -0.12, 0.05], turn: [0, 0, -0.4] }),
]);

// ---- cairn_far_mended (~915 tris): upright distant Confluence Cairn with interlocked banded tower and amber beacon ----
const cairnMended = finish("cairn_far_mended", [
  place(lathe([[0, 0], [1.04, 0], [1.04, 0.28], [0.88, 0.42], [0, 0.42]], slate, { sides: 8, crease: 25 }), {}),
  place(lathe([[0, 0.42], [0.84, 0.42], [0.8, 0.68], [0.62, 0.82], [0, 0.82]], sandstone, { sides: 8, crease: 25 }), {}),
  // balanced banded tower
  place(lathe([[0, 0.82], [0.56, 0.82], [0.6, 1.12], [0.5, 1.42], [0.56, 1.8], [0.46, 2.2], [0.5, 2.6], [0.4, 3.0], [0.44, 3.36], [0.3, 3.72], [0, 3.78]], sandstone, { sides: 8, crease: 25 }), {}),
  place(lathe([[0.58, 1.06], [0.68, 1.14], [0.68, 1.32], [0.58, 1.38]], slate, { sides: 8, crease: 25 }), {}),
  place(lathe([[0.44, 2.44], [0.56, 2.52], [0.56, 2.68], [0.44, 2.74]], slate, { sides: 8, crease: 25 }), {}),
  // lantern cap, amber beacon, roof and finial
  place(lathe([[0, 3.78], [0.5, 3.86], [0.5, 4.04], [0.3, 4.12], [0, 4.14]], cream, { sides: 8, crease: 25 }), {}),
  place(lathe([[0, 4.14], [0.26, 4.22], [0.3, 4.5], [0.14, 4.78], [0, 4.86]], amber, { sides: 6, crease: 25 }), {}),
  place(lathe([[0, 4.82], [0.48, 4.92], [0.14, 5.52], [0, 5.74]], slate, { sides: 8, crease: 25 }), {}),
  place(lathe([[0, 5.7], [0.09, 5.84], [0, 6.06]], amber, { sides: 5, crease: 25 }), {}),
  // interlocking corner buttresses, sky-stone blocks and glowing slits
  [-1, 1].flatMap((sx) => [-1, 1].map((sy) => place(box([0.24, 0.24, 1.5], slate, { bevel: 0.02 }), { at: [sx * 0.62, sy * 0.62, 0.86] }))),
  [0, 1, 2, 3].flatMap((i) => { const a = i * Math.PI / 2 + Math.PI / 4; return [
    place(box([0.3, 0.3, 0.22], cream), { at: [Math.cos(a) * 0.7, Math.sin(a) * 0.7, 1.68] }),
    place(box([0.1, 0.1, 0.44], amber), { at: [Math.cos(a - 0.5) * 0.46, Math.sin(a - 0.5) * 0.46, 3.76] }),
  ]; }),
  [-1, 1].flatMap((sx) => [-1, 1].map((sy) => place(lathe([[0, 0], [0.14, 0], [0.1, 0.3], [0, 0.54]], cream, { sides: 4, crease: 25 }), { at: [sx * 0.78, sy * 0.78, 1.62] }))),
  place(torus(0.86, 0.06, brass, { sides: 10, fine: 4 }), { at: [0, 0, 0.96] }),
  // extra river stones stacked at the base
  [0, 1].flatMap((i) => { const a = i * Math.PI + 0.3; return [
    place(box([0.3, 0.24, 0.16], slate), { at: [Math.cos(a) * 1.18, Math.sin(a) * 1.18, 0.08], turn: [0, 0, a] }),
    place(box([0.24, 0.2, 0.14], cream), { at: [Math.cos(a + 0.8) * 1.05, Math.sin(a + 0.8) * 1.05, 0.07], turn: [0, 0, a + 0.5] }),
  ]; }),
]);

// ---- cairn_far_broken (~1000 tris): toppled distant Confluence Cairn with slipped capstone and fallen stones ----
const cairnStump = [
  place(lathe([[0, 0], [1.04, 0], [1.04, 0.28], [0.88, 0.42], [0, 0.42]], slate, { sides: 8, crease: 25 }), {}),
  place(lathe([[0, 0.42], [0.84, 0.42], [0.8, 0.68], [0.62, 0.82], [0, 0.82]], sandstone, { sides: 8, crease: 25 }), {}),
  // jagged broken tower stump
  place(lathe([[0, 0.82], [0.56, 0.82], [0.6, 1.12], [0.5, 1.42], [0.56, 1.8], [0.46, 2.16], [0.36, 1.98], [0.26, 2.42], [0.14, 2.12], [0, 2.26]], sandstone, { sides: 8, crease: 25 }), {}),
  place(lathe([[0.58, 1.06], [0.68, 1.14], [0.68, 1.32], [0.58, 1.38]], slate, { sides: 8, crease: 25 }), {}),
  [-1, 1].flatMap((sx) => [-1, 1].map((sy) => place(box([0.24, 0.24, 1.3], slate, { bevel: 0.02 }), { at: [sx * 0.62, sy * 0.62, 0.76] }))),
  // splintered stones leaning from the stump
  place(box([0.26, 0.36, 1.1], cream, { bevel: 0.02 }), { at: [0.32, 0.2, 2.0], turn: [0.34, 0.2, 0.16] }),
  place(box([0.2, 0.3, 0.84], sandstone), { at: [-0.24, -0.2, 1.98], turn: [-0.3, 0.26, 0.1] }),
  place(box([0.18, 0.2, 0.56], slate), { at: [0.08, 0.4, 2.2], turn: [0.42, 0.12, 0.3] }),
  // fallen stacked stones, blocks and broken amber crystal at its foot
  place(lathe([[0, 0], [0.42, 0], [0.48, 0.16], [0.36, 0.34], [0, 0.36]], cream, { sides: 6, crease: 25 }), { at: [1.4, -0.34, 0], turn: [0, 0, 0.5] }),
  place(lathe([[0, 0], [0.36, 0], [0.42, 0.16], [0.3, 0.32], [0, 0.34]], sandstone, { sides: 6, crease: 25 }), { at: [-1.2, 0.46, 0], turn: [0, 0, -0.4] }),
  place(lathe([[0, 0], [0.36, 0], [0.42, 0.16], [0.3, 0.32], [0, 0.34]], slate, { sides: 6, crease: 25 }), { at: [-0.34, -1.16, 0], turn: [0, 0, 0.24] }),
  place(lathe([[0, 0], [0.34, 0], [0.38, 0.14], [0.26, 0.28], [0, 0.3]], cream, { sides: 6, crease: 25 }), { at: [0.94, 0.94, 0], turn: [0, 0, 0.88] }),
  place(box([0.54, 0.42, 0.24], slate, { bevel: 0.02 }), { at: [1.34, 0.38, 0.12], turn: [0, 0, 0.46] }),
  place(box([0.44, 0.34, 0.2], sandstone, { bevel: 0.02 }), { at: [-1.0, -0.66, 0.1], turn: [0, 0, -0.6] }),
  place(box([0.42, 0.28, 0.18], cream), { at: [0.2, 1.2, 0.09], turn: [0, 0, 0.3] }),
  place(box([0.24, 0.2, 0.3], amber), { at: [0.62, -0.98, 0.15], turn: [0, 0, 0.34] }),
];
const slippedCap = [
  place(lathe([[0, 0], [0.5, 0.06], [0.5, 0.24], [0.3, 0.32], [0, 0.34]], cream, { sides: 8, crease: 25 }), {}),
  place(lathe([[0, 0.34], [0.26, 0.42], [0.3, 0.7], [0.14, 0.98], [0, 1.06]], amber, { sides: 6, crease: 25 }), {}),
  place(lathe([[0, 1.02], [0.46, 1.12], [0.14, 1.72], [0, 1.94]], slate, { sides: 8, crease: 25 }), {}),
  place(lathe([[0, 1.9], [0.08, 2.04], [0, 2.26]], amber, { sides: 5, crease: 25 }), {}),
  [0, 1].flatMap((i) => { const a = i * Math.PI + 0.2; return [
    place(box([0.14, 0.14, 0.42], amber), { at: [Math.cos(a) * 0.28, Math.sin(a) * 0.28, 0.66] }),
    place(box([0.2, 0.2, 0.16], cream), { at: [Math.cos(a + 0.4) * 0.42, Math.sin(a + 0.4) * 0.42, 0.12] }),
  ]; }),
  place(torus(0.44, 0.05, brass, { sides: 10, fine: 4 }), { at: [0, 0, 0.22] }),
];
const cairnBroken = finish("cairn_far_broken", [
  ...cairnStump,
  ...together(slippedCap, { at: [0.92, -0.4, 2.06], turn: [0.44, 0.26, 0.36] }),
]);

const kit = [cairnCorner, runnelBay, stonePocket, valleyArc, stackedCairn, cairnBroken, cairnMended];
bake(kit, { reach: 0.26, strength: 0.8 });
return await deliver(kit, { ...params, triangles: 4600, look: [4.0, -1.2, 0.6], far: 12.5, apart: 3.4 });
