// Phase 14B — Reverse Hall 7 & Hall 8 (*The Unstitched Vault* & *The Folded Atlas*) living-diorama backdrop kit:
// indigo binding collar, vellum bays, stitch pockets, a soaring folio-wing arc, stitch pin and the open / mended Spine Beacon.
import { box, deliver, finish, lathe, loft, material, occlude, place, reset, together, torus, tube } from "./lib/kit.js";

await reset(params);
const indigo = material("Binding indigo", "#393c6e", { rough: 0.84 });
const deep = material("Deep indigo", "#272a55", { rough: 0.9 });
const vellum = material("Vellum", "#d9c7a4", { rough: 0.78 });
const paper = material("Folded folio paper", "#d7cbb8", { rough: 0.72 });
const ivory = material("Warm ivory", "#f1e6cf", { rough: 0.66 });
const gold = material("Stitch gold", "#ffbe54", { metal: 0.48, rough: 0.3, glow: 0.36 });
const brass = material("Dark brass", "#a88444", { metal: 0.68, rough: 0.4 });
const silver = material("Indigo silver", "#96a6d6", { metal: 0.55, rough: 0.42 });
const slate = material("Twilight slate", "#4a4c68", { rough: 0.9 });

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

// ---- binding_corner (~390 tris): 1.2 x 1.2 indigo bookbinder bastion, brass bindings and a stitched seam eye ----
const bindingCorner = finish("binding_corner", [
  place(box([1.2, 1.2, 0.34], deep, { bevel: 0.04 }), { at: [0, 0, 0.17] }),
  place(box([0.98, 0.98, 1.12], indigo, { bevel: 0.05 }), { at: [0, 0, 0.9] }),
  place(box([1.04, 1.04, 0.22], vellum), { at: [0, 0, 1.57] }),
  place(box([0.92, 0.92, 0.86], indigo, { bevel: 0.05 }), { at: [0, 0, 2.11] }),
  place(box([1.2, 1.2, 0.2], vellum, { bevel: 0.03 }), { at: [0, 0, 2.62] }),
  place(box([1.02, 1.02, 0.3], indigo), { at: [0, 0, 2.87] }),
  // vellum corbels under the cap
  [-1, 1].flatMap((sx) => [-1, 1].map((sy) => place(box([0.3, 0.18, 0.18], vellum), { at: [sx * 0.5, sy * 0.42, 2.44] }))),
  [-1, 1].flatMap((sy) => [-1, 1].map((sx) => place(box([0.18, 0.3, 0.18], vellum), { at: [sx * 0.42, sy * 0.5, 2.44] }))),
  // dark brass corner bindings on the outer face
  [-0.38, 0.38].map((x) => place(box([0.12, 0.1, 1.9], brass), { at: [x, 0.5, 1.16] })),
  place(box([0.74, 0.1, 0.14], brass), { at: [0, 0.5, 2.06] }),
  place(box([0.74, 0.1, 0.14], brass), { at: [0, 0.5, 0.42] }),
  // stitched seam eye set into the inner face (-y)
  place(lathe([[0.14, 0.02], [0.24, 0.03], [0.24, 0.1], [0.14, 0.11]], brass, { sides: 8, crease: 20 }), { at: [0, -0.5, 1.34], turn: [Math.PI / 2, 0, 0] }),
  [-0.32, 0.32].map((x) => place(box([0.16, 0.06, 0.07], gold), { at: [x, -0.51, 1.34], turn: [0, 0, x > 0 ? 0.5 : -0.5] })),
  place(lathe([[0, 0], [0.42, 0], [0.28, 0.2], [0, 0.32]], vellum, { sides: 4, crease: 20 }), { at: [0, 0, 3.02], turn: [0, 0, Math.PI / 4] }),
]);

// ---- vellum_bay (~276 tris): 2.0 wide deep-indigo masonry bay with recessed vellum folio ribs ----
const vellumBay = finish("vellum_bay", [
  place(box([2.0, 0.56, 0.32], deep, { bevel: 0.025 }), { at: [0, 0, 0.16] }),
  place(box([1.9, 0.46, 2.38], indigo, { bevel: 0.03 }), { at: [0, 0, 1.51] }),
  place(box([2.0, 0.58, 0.24], vellum, { bevel: 0.03 }), { at: [0, 0, 2.82] }),
  place(box([1.84, 0.5, 0.08], indigo), { at: [0, 0, 2.98] }),
  // recessed folio panel with three vellum ribs
  place(box([1.5, 0.08, 1.72], deep), { at: [0, -0.22, 1.35] }),
  [-0.48, 0, 0.48].map((x) => place(box([0.18, 0.12, 1.68], vellum, { bevel: 0.015 }), { at: [x, -0.21, 1.3] })),
  place(box([1.42, 0.1, 0.16], vellum), { at: [0, -0.21, 2.02] }),
  place(box([1.42, 0.1, 0.16], vellum), { at: [0, -0.21, 0.62] }),
  [-0.48, 0, 0.48].map((x, i) => place(box([0.1, 0.05, 0.09], gold), { at: [x, -0.275, 1.16 + (i % 2) * 0.32] })),
  [-0.82, 0.82].map((x) => place(box([0.12, 0.1, 1.7], paper), { at: [x, -0.23, 1.32] })),
  place(box([0.22, 0.12, 0.2], brass), { at: [0, -0.26, 1.4] }),
]);

// ---- stitch_pocket (~296 tris): 2.0 wide, 2.52 tall, split coping with brass & gold stitch inlay ----
const stitchPocket = finish("stitch_pocket", [
  place(box([2.0, 0.56, 0.32], deep, { bevel: 0.025 }), { at: [0, 0, 0.16] }),
  place(box([1.9, 0.46, 1.96], indigo, { bevel: 0.03 }), { at: [0, 0, 1.3] }),
  [-0.8, 0.8].map((x) => place(box([0.4, 0.58, 0.24], vellum, { bevel: 0.025 }), { at: [x, 0, 2.4] })),
  place(box([1.2, 0.44, 0.14], deep), { at: [0, 0, 2.35] }),
  place(box([1.02, 0.36, 0.05], brass), { at: [0, 0, 2.39] }),
  place(box([0.84, 0.26, 0.06], gold), { at: [0, 0, 2.41] }),
  // inner recessed stitch channel, cheek ribs, brass clasp and silver wire
  place(box([0.9, 0.08, 0.9], deep), { at: [0, -0.22, 1.4] }),
  [-0.52, 0.52].map((x) => place(box([0.14, 0.1, 1.5], vellum), { at: [x, -0.22, 1.25] })),
  place(box([0.3, 0.12, 0.44], brass), { at: [0, -0.25, 1.5] }),
  place(box([0.18, 0.06, 0.26], gold), { at: [0, -0.3, 1.5] }),
  [-0.36, 0.36].map((x, i) => place(box([0.12, 0.05, 0.07], gold), { at: [x, -0.26, 0.86 + i * 0.5], turn: [0, 0, x > 0 ? 0.55 : -0.55] })),
  place(box([0.6, 0.04, 0.05], silver), { at: [0, -0.28, 0.7] }),
]);

// ---- folio_wing_arc (~1750 tris): 120 degree soaring folio-wing arc, radius ~10.6 ----
const R = 10.6;
/** A folded-paper wing band following a pointed arch in the tangent-vertical plane at game angle deg. */
const wingBand = (deg, baseR, span, apex, thick = 0.12, rows = 15) => {
  const list = [];
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, side = (t - 0.5) * 2, tang = (t - 0.5) * span, z = apex * (1 - Math.pow(Math.abs(side), 1.55));
    const wide = 0.28 * (1 - 0.45 * Math.abs(side));
    list.push([arcPoint(deg, baseR, tang - wide * 0.5, z), arcPoint(deg, baseR, tang + wide * 0.5, z)]);
  }
  return loft(list, paper, { thick, crease: 40 });
};
const folioArc = finish("folio_wing_arc", [
  // arcade piers and folded deck
  [-60, -40, -20, 0, 20, 40, 60].flatMap((deg) => [
    onArc(box([0.92, 0.68, 0.32], deep), deg, R, 0.16),
    onArc(box([0.56, 0.46, 1.2], indigo), deg, R, 0.92),
    onArc(box([0.78, 0.6, 0.2], vellum), deg, R, 1.6),
  ]),
  ...Array.from({ length: 12 }, (_, i) => {
    const deg = -55 + i * 10;
    return [
      onArc(box([0.56, 2.04, 0.2], indigo, { bevel: 0.02 }), deg, R, 1.26),
      ...(i % 2 === 0 ? [onArc(box([0.24, 0.52, 0.26], vellum), deg, R + 0.26, 1.5)] : []),
    ];
  }).flat(),
  // three soaring pointed folio wing arches
  wingBand(-38, R, 5.2, 3.05, 0.12, 15),
  wingBand(0, R, 5.6, 3.32, 0.13, 15),
  wingBand(38, R, 5.2, 3.05, 0.12, 15),
  // secondary folding webbing between the wings
  [-19, 19].map((deg) => {
    const rows = [[arcPoint(deg, R, -2.05, 1.36), arcPoint(deg, R, -1.75, 2.18)], [arcPoint(deg, R, -0.55, 2.55), arcPoint(deg, R, 0.55, 2.55)], [arcPoint(deg, R, 1.75, 2.18), arcPoint(deg, R, 2.05, 1.36)]];
    return place(loft(rows, paper, { thick: 0.07, crease: 30 }), {});
  }),
  // shorter outer feather wings
  wingBand(-52, R, 2.8, 2.3, 0.09, 9),
  wingBand(52, R, 2.8, 2.3, 0.09, 9),
  // buttress fins, cresting and stitch crossbars
  [-50, -15, 15, 50].map((deg) => onArc(box([0.8, 0.26, 1.24], slate), deg, R - 0.32, 0.62)),
  [-24, 24].map((deg) => onArc(lathe([[0, 0], [0.22, 0], [0.18, 0.5], [0.06, 0.86], [0, 0.94]], vellum, { sides: 6, crease: 20 }), deg, R, 1.86)),
  [-30, 0, 30].map((deg) => onArc(box([0.14, 0.5, 0.14], brass), deg, R + 0.3, 1.76)),
  [-10, 10].map((deg) => onArc(box([0.14, 0.34, 0.14], gold), deg, R - 0.16, 1.98)),
]);

// ---- stitch_pin (~280 tris): upright needle-and-thread stitch pin on a bobbin base, 2.5 tall ----
const stitchPin = finish("stitch_pin", [
  place(lathe([[0, 0], [0.46, 0], [0.48, 0.1], [0.34, 0.2], [0.2, 0.24], [0, 0.24]], deep, { sides: 8, crease: 25 }), {}),
  place(lathe([[0.2, 0.24], [0.32, 0.3], [0.32, 0.56], [0.2, 0.64]], vellum, { sides: 8, crease: 25 }), {}),
  place(lathe([[0, 0.64], [0.1, 0.64], [0.09, 1.4], [0.04, 2.1], [0, 2.16]], silver, { sides: 5, crease: 25 }), {}),
  place(lathe([[0, 0.68], [0.16, 0.68], [0.12, 0.84], [0, 0.86]], brass, { sides: 6, crease: 25 }), {}),
  // needle eye and gold thread
  place(torus(0.16, 0.035, brass, { sides: 8, fine: 4 }), { at: [0, 0, 2.3], turn: [Math.PI / 2, 0, 0] }),
  place(box([0.08, 0.05, 0.5], gold), { at: [0.24, 0, 1.56], turn: [0, 0.18, 0] }),
  place(box([0.24, 0.05, 0.07], gold), { at: [0.12, 0, 1.82], turn: [0, 0, 0.4] }),
  place(box([0.4, 0.18, 0.06], brass), { at: [-0.34, 0.06, 0.03], turn: [0, 0, 0.5] }),
]);

// ---- spine_beacon_mended (~1040 tris): upright Folded-Atlas Spine Beacon with open-book crown and warm ivory-gold beacon ----
const beaconBase = () => [
  place(lathe([[0, 0], [1.04, 0], [1.04, 0.28], [0.88, 0.42], [0, 0.42]], deep, { sides: 8, crease: 25 }), {}),
  place(lathe([[0, 0.42], [0.84, 0.42], [0.8, 0.68], [0.62, 0.8], [0, 0.8]], indigo, { sides: 8, crease: 25 }), {}),
];
const spineMended = finish("spine_beacon_mended", [
  ...beaconBase(),
  // banded tilt-free spine tower
  place(lathe([[0, 0.8], [0.56, 0.8], [0.6, 1.2], [0.5, 1.6], [0.54, 2.0], [0.46, 2.4], [0.48, 2.8], [0.38, 3.2], [0, 3.24]], indigo, { sides: 8, crease: 25 }), {}),
  place(lathe([[0.58, 1.1], [0.7, 1.18], [0.7, 1.36], [0.58, 1.42]], vellum, { sides: 8, crease: 25 }), {}),
  place(lathe([[0.44, 2.32], [0.56, 2.4], [0.56, 2.56], [0.44, 2.62]], brass, { sides: 8, crease: 25 }), {}),
  // four folded-page fins
  [0, 1, 2, 3].flatMap((i) => { const a = i * Math.PI / 2 + Math.PI / 4; return [
    place(box([0.12, 0.5, 1.2], vellum), { at: [Math.cos(a) * 0.66, Math.sin(a) * 0.66, 1.7], turn: [0, 0, a + 0.35] }),
    place(box([0.1, 0.42, 0.9], paper), { at: [Math.cos(a + 0.5) * 0.58, Math.sin(a + 0.5) * 0.58, 2.2], turn: [0, 0, a + 0.7] }),
    place(lathe([[0, 0], [0.14, 0], [0.1, 0.3], [0, 0.54]], ivory, { sides: 4, crease: 20 }), { at: [Math.cos(a - 0.4) * 0.78, Math.sin(a - 0.4) * 0.78, 1.42] }),
    place(box([0.1, 0.1, 0.44], gold), { at: [Math.cos(a + 0.3) * 0.46, Math.sin(a + 0.3) * 0.46, 2.9] }),
  ]; }),
  // open-book crown with glowing page block
  place(box([0.9, 0.34, 0.14], ivory, { bevel: 0.025 }), { at: [-0.38, 0, 3.62], turn: [0, -0.42, 0] }),
  place(box([0.9, 0.34, 0.14], ivory, { bevel: 0.025 }), { at: [0.38, 0, 3.62], turn: [0, 0.42, 0] }),
  place(box([0.34, 0.3, 0.26], gold), { at: [0, 0, 3.28] }),
  place(box([0.12, 0.42, 0.24], brass), { at: [0, 0, 3.5] }),
  place(box([0.1, 0.42, 0.42], gold), { at: [0, 0.1, 3.0], turn: [0.2, 0, 0] }),
  // amber beacon orb, silver halo ring, roof and finial
  place(lathe([[0, 3.62], [0.24, 3.7], [0.28, 3.96], [0.14, 4.24], [0, 4.34]], gold, { sides: 6, crease: 25 }), {}),
  place(torus(0.56, 0.07, silver, { sides: 12, fine: 4 }), { at: [0, 0, 3.96], turn: [Math.PI / 2, 0, 0] }),
  place(lathe([[0, 4.3], [0.56, 4.42], [0.16, 5.2], [0.08, 5.46], [0, 5.7]], indigo, { sides: 8, crease: 25 }), {}),
  place(lathe([[0, 5.66], [0.1, 5.82], [0, 6.08]], gold, { sides: 5, crease: 25 }), {}),
  // corner buttresses and merlons
  [-1, 1].flatMap((sx) => [-1, 1].map((sy) => place(box([0.24, 0.24, 1.5], slate, { bevel: 0.02 }), { at: [sx * 0.62, sy * 0.62, 0.86] }))),
  Array.from({ length: 4 }, (_, i) => { const a = i * Math.PI / 2 + 0.4; return place(box([0.2, 0.16, 0.26], vellum), { at: [Math.cos(a) * 0.62, Math.sin(a) * 0.62, 3.36], turn: [0, 0, a] }); }),
  place(torus(0.86, 0.06, brass, { sides: 10, fine: 4 }), { at: [0, 0, 0.94] }),
]);

// ---- spine_beacon_open (~1030 tris): splayed, unlit Spine Beacon with split folio pages and fallen stitches ----
const spineOpen = finish("spine_beacon_open", [
  ...beaconBase(),
  // cracked spine tower stump with split pages
  place(lathe([[0, 0.8], [0.56, 0.8], [0.6, 1.2], [0.5, 1.6], [0.54, 2.0], [0.4, 1.86], [0.22, 2.36], [0, 2.18]], indigo, { sides: 8, crease: 25 }), {}),
  place(lathe([[0.58, 1.1], [0.7, 1.18], [0.7, 1.36], [0.58, 1.42]], vellum, { sides: 8, crease: 25 }), {}),
  [-1, 1].flatMap((sx) => [-1, 1].map((sy) => place(box([0.24, 0.24, 1.3], slate, { bevel: 0.02 }), { at: [sx * 0.62, sy * 0.62, 0.76] }))),
  // splayed open cover slabs and dark unlit crystal
  place(box([0.84, 0.32, 0.14], ivory, { bevel: 0.025 }), { at: [-0.46, 0.06, 2.62], turn: [0.1, -0.62, 0] }),
  place(box([0.84, 0.32, 0.14], paper, { bevel: 0.025 }), { at: [0.5, -0.04, 2.52], turn: [-0.12, 0.7, 0.1] }),
  place(box([0.6, 0.22, 0.08], vellum), { at: [-0.34, -0.36, 2.24], turn: [0.3, -0.3, 0.2] }),
  place(box([0.5, 0.2, 0.08], vellum), { at: [0.56, 0.34, 2.18], turn: [-0.26, 0.44, -0.2] }),
  place(lathe([[0, 2.06], [0.26, 2.14], [0.3, 2.42], [0.14, 2.66], [0, 2.74]], slate, { sides: 6, crease: 25 }), {}),
  place(box([0.1, 0.1, 0.4], brass), { at: [0.08, 0, 2.16], turn: [0.3, 0.2, 0.2] }),
  // fallen halo ring resting on the ground
  place(torus(0.52, 0.07, silver, { sides: 12, fine: 4 }), { at: [0.9, -0.4, 0.44], turn: [0.22, 0.24, 0.34] }),
  // fallen folio pages, shards and stitch pins
  [0, 1, 2, 3].flatMap((i) => { const a = i * Math.PI / 2 + 0.3; return [
    place(box([0.56, 0.34, 0.1], vellum), { at: [Math.cos(a) * 1.3, Math.sin(a) * 1.3, 0.07], turn: [0, 0, a] }),
    place(box([0.44, 0.28, 0.1], paper), { at: [Math.cos(a + 0.6) * 1.1, Math.sin(a + 0.6) * 1.1, 0.08], turn: [0, 0, a + 0.5] }),
    place(box([0.18, 0.14, 0.16], gold), { at: [Math.cos(a - 0.4) * 1.0, Math.sin(a - 0.4) * 1.0, 0.08], turn: [0, 0, a] }),
    place(lathe([[0, 0], [0.16, 0], [0.12, 0.32], [0, 0.48]], indigo, { sides: 4, crease: 20 }), { at: [Math.cos(a + 0.9) * 1.42, Math.sin(a + 0.9) * 1.42, 0.26], turn: [1.1, 0.2, a] }),
  ]; }),
  place(box([0.5, 0.36, 0.2], slate, { bevel: 0.02 }), { at: [-1.2, -0.6, 0.1], turn: [0, 0, -0.5] }),
  place(box([0.42, 0.3, 0.16], indigo), { at: [0.3, 1.24, 0.08], turn: [0, 0, 0.34] }),
  place(box([0.34, 0.26, 0.16], vellum), { at: [-0.9, 1.0, 0.08], turn: [0, 0, -0.6] }),
  place(box([0.24, 0.2, 0.26], gold), { at: [0.66, -0.94, 0.13], turn: [0, 0, 0.3] }),
  place(box([0.16, 0.16, 0.44], silver), { at: [0.54, 0.86, 0.3], turn: [0.4, 0.2, 0.5] }),
  place(box([0.16, 0.16, 0.4], brass), { at: [-0.7, -0.96, 0.28], turn: [-0.32, 0.24, -0.4] }),
  place(torus(0.86, 0.06, brass, { sides: 10, fine: 4 }), { at: [0.06, 0.04, 0.26], turn: [0.14, 0.08, 0] }),
]);

const kit = [bindingCorner, vellumBay, stitchPocket, folioArc, stitchPin, spineOpen, spineMended];
bake(kit, { reach: 0.26, strength: 0.8 });
return await deliver(kit, { ...params, triangles: 5400, look: [4.0, -1.2, 0.6], far: 12.5, apart: 3.4 });
