// The far horizon of the Folded Atlas: what stands out in the open sea and the abyss of the overworld.
// Every piece stands on z = 0, so the game can set it on the water or hang it in the Reverse by its instance matrix.
//
// Obverse:  sea_stack    stepped travertine spire rising from deep water
//           sea_arch     broken coastal aqueduct arch over a water pocket
//           reef_islet   low coral-and-sandstone shoal shelf with ruin and cypress stub
//           far_skiff    small moored wooden skiff with folded paper sail
// Reverse:  abyssal_rib  soaring curved indigo-vellum bookbinding rib
//           binding_chain hanging dark-brass plumb weight and stitched binding arch
//           folio_monolith deep folded-paper monolith crowned with foil and thread
import { around, ball, band, box, deliver, finish, lathe, loft, material, occlude, place, plate, reset, torus, tube } from "./lib/kit.js";

await reset(params);

// ---- Obverse palette ----
const lime = material("Sea-worn travertine", "#cdb58c", { rough: 0.88 });
const pale = material("Pale limestone", "#ded0b2", { rough: 0.80 });
const damp = material("Damp sea stone", "#708680", { rough: 0.92 });
const moss = material("Sea moss", "#467560", { rough: 0.90 });
const coral = material("Rose coral", "#c25e4d", { rough: 0.82 });
const coralPale = material("Pale coral", "#dc8c6a", { rough: 0.80 });
const sand = material("Shoal sandstone", "#b58759", { rough: 0.88 });
const wood = material("Weathered cedar", "#5e4230", { rough: 0.76 });
const woodPale = material("Sun-bleached plank", "#967550", { rough: 0.80 });
const sail = material("Folded paper sail", "#f0e2c4", { rough: 0.78, glow: 0.04 });

// ---- Reverse palette ----
const indigo = material("Deep indigo vellum", "#272a60", { rough: 0.75 });
const indigoDeep = material("Abyssal indigo", "#16183c", { rough: 0.82 });
const violet = material("Twilight violet vellum", "#4d418f", { rough: 0.72 });
const vellum = material("Warm vellum fold", "#efe0bc", { rough: 0.76 });
const brass = material("Dark brass", "#96773c", { metal: 1, rough: 0.34 });
const brassPale = material("Aged brass", "#c9a658", { metal: 1, rough: 0.28 });
const amber = material("Amber stitch thread", "#e0a43c", { rough: 0.35, glow: 0.28 });
const silver = material("Silver-gold foil", "#d8cfb4", { rough: 0.30, glow: 0.12 });

/** A short piece of hanging weed or thread. */
const strand = (points, radii, made, fine = 0) => tube(points, radii, made, { fine, crease: 55 });

// ---- 1. sea_stack (~420 tris): stepped travertine and sea-worn limestone spire ----
const sea_stack = finish("sea_stack", [
  // Broad stepped footing, mostly under the waterline.
  lathe([[0, 0], [0.68, 0], [0.64, 0.10], [0.56, 0.14], [0.52, 0.36], [0.44, 0.40], [0.40, 0.62], [0.30, 0.68], [0, 0.68]], lime, { sides: 8, crease: 22 }),
  // Rising, leaning spire.
  lathe([[0.30, 0.68], [0.26, 0.94], [0.19, 1.16], [0.21, 1.34], [0.14, 1.56], [0.10, 1.78], [0.04, 1.98], [0, 2.08]], pale, { sides: 7, crease: 24 }),
  // Tidal stain around the waist.
  band(0.39, 0.47, 0.60, 0.72, damp, { sides: 8 }),
  // Two jagged crown teeth.
  place(lathe([[0.10, 0], [0.08, 0.22], [0.03, 0.46], [0, 0.58]], pale, { sides: 4, crease: 18 }), { at: [0.12, 0.04, 1.74], turn: [0.10, 0.24, 0.4] }),
  place(lathe([[0.085, 0], [0.06, 0.18], [0.02, 0.34], [0, 0.42]], lime, { sides: 4, crease: 18 }), { at: [-0.11, -0.03, 1.86], turn: [-0.12, -0.30, 1.2] }),
  place(lathe([[0.07, 0], [0.05, 0.16], [0.02, 0.30], [0, 0.36]], damp, { sides: 4, crease: 18 }), { at: [0.04, -0.09, 1.55], turn: [0.16, 0.08, 2.1] }),
  // Sea-worn shelves and ledges.
  place(box([0.34, 0.22, 0.11], lime), { at: [0.34, 0.08, 0.46], turn: [0, 0.10, 0.35] }),
  place(box([0.26, 0.20, 0.09], pale), { at: [-0.36, -0.10, 0.84], turn: [0.06, -0.12, -0.28] }),
  place(box([0.20, 0.17, 0.08], damp), { at: [0.30, -0.16, 1.18], turn: [-0.08, 0.16, 0.55] }),
  // Moss that clings to the lower step.
  place(box([0.26, 0.15, 0.07], moss), { at: [-0.26, 0.27, 0.55], turn: [0.10, 0, 0.7] }),
  place(box([0.20, 0.13, 0.06], moss), { at: [0.35, -0.24, 0.28], turn: [0, -0.12, -0.4] }),
  place(box([0.24, 0.16, 0.075], damp), { at: [-0.42, 0.02, 0.18], turn: [0.04, 0.08, 0.18] }),
  place(box([0.18, 0.14, 0.07], pale), { at: [0.14, 0.24, 1.02], turn: [-0.10, 0.22, 0.62] }),
]);

// ---- 2. sea_arch (~580 tris): broken weathered coastal aqueduct spanning a water pocket ----
/** A voussoir block placed on an elliptical arch around the middle of the bay. */
const archBlock = (angle, spanX, springZ, riseZ, depth, tall, made) => {
  const x = Math.cos(angle) * spanX, z = springZ + Math.sin(angle) * riseZ;
  const theta = Math.atan2(riseZ * Math.cos(angle), -spanX * Math.sin(angle));
  return place(box([0.34, depth, tall], made), { at: [x, 0, z], turn: [0, -theta, 0] });
};
const sea_arch = finish("sea_arch", [
  // Left pier: stepped plinth, tapered shaft, capital.
  place(box([0.54, 0.52, 0.18], damp), { at: [-0.92, 0, 0.09] }),
  place(box([0.46, 0.46, 0.10], lime), { at: [-0.92, 0, 0.23] }),
  place(lathe([[0.17, 0], [0.145, 0.42], [0.16, 0.54], [0.135, 0.70], [0.19, 0.78], [0.19, 0.86], [0, 0.86]], pale, { sides: 8, crease: 24 }), { at: [-0.92, 0, 0.28] }),
  place(box([0.46, 0.46, 0.12], lime), { at: [-0.92, 0, 1.20] }),
  place(box([0.52, 0.40, 0.07], damp), { at: [-0.92, 0, 1.29], turn: [0, 0.04, 0] }),
  // Right pier: broken short, its crown torn away.
  place(box([0.50, 0.50, 0.16], damp), { at: [0.92, 0, 0.08] }),
  place(box([0.42, 0.42, 0.10], sand), { at: [0.92, 0, 0.21] }),
  place(lathe([[0.16, 0], [0.14, 0.38], [0.165, 0.48], [0.13, 0.62], [0, 0.66]], lime, { sides: 7, crease: 24 }), { at: [0.92, 0, 0.26] }),
  place(box([0.40, 0.38, 0.10], sand), { at: [0.92, 0.02, 0.94], turn: [0.12, 0.2, 0.08] }),
  // Five surviving voussoirs sweep up from the left, with one broken block hanging by the right pier.
  archBlock(2.50, 0.86, 0.86, 0.56, 0.34, 0.18, lime),
  archBlock(2.08, 0.86, 0.86, 0.56, 0.34, 0.18, pale),
  archBlock(1.66, 0.86, 0.86, 0.56, 0.34, 0.18, lime),
  archBlock(1.24, 0.86, 0.86, 0.56, 0.34, 0.18, pale),
  place(box([0.32, 0.34, 0.17], sand), { at: [0.78, 0, 1.13], turn: [0, -0.35, 0.08] }),
  // Extrados spine of the arch and a broken tendon of stone below it.
  tube([[-0.82, 0.10, 1.14], [-0.58, 0.08, 1.36], [-0.22, 0.04, 1.55], [0.16, 0.02, 1.60], [0.46, 0.0, 1.48], [0.66, -0.02, 1.30]], [0.072, 0.066, 0.060, 0.056, 0.052, 0.046], sand, { fine: 0, crease: 40 }),
  // A second low arch rib and the broken lintel tendons beneath the crown.
  tube([[-0.78, -0.12, 1.10], [-0.54, -0.10, 1.31], [-0.20, -0.08, 1.49], [0.14, -0.06, 1.54], [0.42, -0.05, 1.43], [0.62, -0.04, 1.26]], [0.064, 0.058, 0.052, 0.046, 0.040, 0.034], pale, { fine: 0, crease: 40 }),
  place(box([0.30, 0.16, 0.12], lime), { at: [0.28, 0.16, 1.50], turn: [0.08, 0.24, 0.10] }),
  // Keystone and carved band.
  place(box([0.20, 0.40, 0.22], sand), { at: [0.12, 0, 1.70], turn: [0, 0.16, 0] }),
  place(box([0.22, 0.42, 0.09], lime), { at: [0.12, 0, 1.82], turn: [0, 0.16, 0] }),
  // Weathered abutments stepping down into the water.
  place(box([0.56, 0.36, 0.28], lime), { at: [-1.46, 0.06, 0.14], turn: [0, 0, 0.05] }),
  place(box([0.42, 0.32, 0.20], sand), { at: [1.42, -0.05, 0.12], turn: [0, 0.04, -0.06] }),
  place(box([0.30, 0.24, 0.14], damp), { at: [0.42, -0.22, 0.10], turn: [0, 0.10, 0.46] }),
  place(box([0.24, 0.20, 0.12], lime), { at: [-0.18, 0.20, 0.08], turn: [0.08, 0, -0.34] }),
  place(box([0.34, 0.26, 0.16], pale), { at: [-1.58, -0.08, 0.11], turn: [0, 0.06, -0.12] }),
  place(box([0.30, 0.22, 0.12], lime), { at: [1.58, 0.08, 0.36], turn: [0.06, 0.0, 0.05] }),
  place(box([0.12, 0.30, 0.10], damp), { at: [0.92, 0.02, 1.02], turn: [0.24, 0.20, 0.06] }),
  // Dark moss on the left pier foot and trailing weed.
  place(box([0.26, 0.18, 0.09], moss), { at: [-1.20, -0.10, 0.18], turn: [0.06, 0, -0.25] }),
  strand([[-0.72, -0.17, 0.96], [-0.70, -0.19, 0.72], [-0.74, -0.18, 0.50]], [0.032, 0.026, 0.014], moss),
  strand([[-0.32, 0.18, 1.30], [-0.30, 0.20, 1.10], [-0.34, 0.19, 0.92]], [0.028, 0.022, 0.012], moss),
  // A little bronze mooring ring under the crown.
  place(torus(0.10, 0.028, brassPale, { sides: 8, fine: 3 }), { at: [0.12, -0.24, 1.52], turn: [Math.PI / 2, 0, 0] }),
]);

// ---- 3. reef_islet (~360 tris): low terraced coral-and-sandstone shoal shelf ----
const reef_islet = finish("reef_islet", [
  // Tiered shoal shelf.
  lathe([[0, 0], [1.02, 0], [0.98, 0.10], [0.82, 0.14], [0.78, 0.24], [0.52, 0.30], [0.42, 0.38], [0.18, 0.44], [0, 0.46]], sand, { sides: 9, crease: 26 }),
  // A second low coral head.
  lathe([[0.30, 0.42], [0.26, 0.50], [0.18, 0.56], [0, 0.60]], coral, { sides: 7, crease: 28 }),
  // Branching coral.
  strand([[0.44, -0.12, 0.44], [0.46, -0.10, 0.66], [0.56, -0.04, 0.84]], [0.055, 0.046, 0.022], coral),
  strand([[0.46, -0.10, 0.64], [0.34, -0.06, 0.78], [0.28, -0.02, 0.90]], [0.038, 0.030, 0.016], coralPale),
  strand([[-0.16, -0.30, 0.40], [-0.12, -0.34, 0.58], [-0.20, -0.38, 0.72]], [0.045, 0.036, 0.018], coralPale),
  // Coral knob.
  place(ball(0.13, coral, { sides: 6, rings: 4, squash: [1.0, 0.9, 0.72] }), { at: [0.70, 0.14, 0.38] }),
  // Tiny weathered ruin stub and fallen capital.
  place(box([0.24, 0.22, 0.26], pale), { at: [-0.30, 0.18, 0.47] }),
  place(box([0.30, 0.26, 0.08], lime), { at: [-0.30, 0.18, 0.62], turn: [0.05, 0.08, 0.12] }),
  place(box([0.18, 0.16, 0.10], damp), { at: [-0.06, -0.14, 0.40], turn: [0.10, 0.06, -0.42] }),
  place(lathe([[0.09, 0], [0.075, 0.12], [0.09, 0.22], [0, 0.26]], pale, { sides: 6, crease: 24 }), { at: [-0.46, 0.08, 0.22] }),
  // A cypress stub at the edge of the shelf.
  place(lathe([[0.055, 0], [0.09, 0.10], [0.035, 0.30], [0, 0.38]], moss, { sides: 5, crease: 24 }), { at: [0.44, 0.28, 0.30] }),
  // Sandstone slabs along the waterline.
  place(box([0.28, 0.20, 0.12], sand), { at: [0.56, 0.30, 0.14], turn: [0, 0, 0.3] }),
]);

// ---- 4. far_skiff (~240 tris): tiny moored cedar skiff with folded paper sail ----
const hullRows = [
  [-0.52, 0.17, 0.20], [-0.30, 0.24, 0.18], [-0.04, 0.26, 0.18], [0.22, 0.22, 0.195], [0.44, 0.13, 0.24], [0.58, 0.03, 0.27],
].map(([x, w, top]) => [
  [x, -w, top], [x, -w * 0.72, 0.06 + (top - 0.18) * 0.6], [x, 0, 0.0], [x, w * 0.72, 0.06 + (top - 0.18) * 0.6], [x, w, top],
]);
const far_skiff = finish("far_skiff", [
  // Hull shell, outer skin only; deck, thwarts and rim close it from every view.
  loft(hullRows, wood, { crease: 55 }),
  // One bronze-brown rim tube around gunwale.
  tube([
    [-0.52, -0.17, 0.20], [-0.30, -0.24, 0.18], [-0.04, -0.26, 0.18], [0.22, -0.22, 0.195], [0.44, -0.13, 0.24], [0.58, -0.03, 0.27],
    [0.58, 0.03, 0.27], [0.44, 0.13, 0.24], [0.22, 0.22, 0.195], [-0.04, 0.26, 0.18], [-0.30, 0.24, 0.18], [-0.52, 0.17, 0.20],
  ], 0.024, woodPale, { fine: 0, loop: true, crease: 55 }),
  // Stern transom and a thwart.
  place(box([0.045, 0.32, 0.20], wood), { at: [-0.545, 0, 0.105] }),
  place(box([0.07, 0.42, 0.035], woodPale), { at: [-0.18, 0, 0.145] }),
  // Short deck strip inside so the open hull never shows sky from above.
  place(box([0.52, 0.26, 0.025], wood), { at: [0.02, 0, 0.10] }),
  // Mast, boom and folded paper sails.
  place(box([0.10, 0.10, 0.07], wood), { at: [0.03, 0, 0.155] }),
  tube([[0.03, 0, 0.16], [0.03, 0, 0.62], [0.02, 0, 1.06]], [0.030, 0.024, 0.016], woodPale, { fine: 0, crease: 45 }),
  tube([[0.02, 0.02, 0.88], [0.02, -0.34, 0.84]], [0.020, 0.014], woodPale, { fine: 0, crease: 45 }),
  place(plate([[0, 0], [0.34, 0.04], [0.28, 0.24], [0.06, 0.38]], 0.018, sail), { at: [0.045, 0.035, 0.44], turn: [Math.PI / 2, 0, 0] }),
  place(plate([[0, 0], [0.22, 0.03], [0.12, 0.27], [0.01, 0.29]], 0.016, sail), { at: [0.045, -0.035, 0.46], turn: [Math.PI / 2, 0, Math.PI] }),
  // Crease rib on the sail and a little trailing mooring line from the bow.
  place(box([0.022, 0.022, 0.40], coralPale), { at: [0.19, 0.062, 0.63] }),
  strand([[0.58, 0, 0.27], [0.72, 0.02, 0.20], [0.82, 0.04, 0.08]], [0.016, 0.013, 0.009], woodPale),
]);

// ---- 5. abyssal_rib (~640 tris): soaring curved indigo-vellum bookbinding rib ----
const ribStations = [
  [-0.86, 0.0, 0.00, 0.25], [-0.80, 0.02, 0.52, 0.23], [-0.62, 0.05, 1.08, 0.20], [-0.32, 0.05, 1.68, 0.165],
  [0.06, 0.00, 2.32, 0.135], [0.40, -0.05, 2.92, 0.11], [0.64, -0.05, 3.46, 0.082], [0.76, -0.02, 3.92, 0.045], [0.80, 0.0, 4.26, 0.018],
];
/** A ring of six points around a rib station. */
const ribRing = ([x, y, z, r], sides = 6, twist = 0) => Array.from({ length: sides }, (_, i) => {
  const a = twist + (i / sides) * Math.PI * 2, k = i % 2 ? 0.86 : 1.04;
  return [x + Math.cos(a) * r * k, y + Math.sin(a) * r * 0.78 * k, z];
});
const abyssal_rib = finish("abyssal_rib", [
  // Main curved rib.
  loft(ribStations.map((s, i) => ribRing(s, 6, i * 0.16)), indigo, { around: true, crease: 50 }),
  // A smaller companion rib sweeping up beside it.
  loft([
    [0.42, 0.24, 0.00, 0.13], [0.46, 0.22, 0.48, 0.115], [0.55, 0.18, 1.02, 0.095], [0.70, 0.12, 1.54, 0.075], [0.84, 0.06, 2.02, 0.052], [0.90, 0.02, 2.42, 0.024],
  ].map((s, i) => ribRing(s, 5, 0.4 + i * 0.2)), violet, { around: true, crease: 50 }),
  // Three dark ribs behind to give the curve depth.
  loft([
    [-0.36, 0.46, 0.00, 0.12], [-0.34, 0.44, 0.46, 0.10], [-0.24, 0.40, 0.96, 0.082], [-0.04, 0.34, 1.46, 0.06], [0.16, 0.28, 1.88, 0.034],
  ].map((s, i) => ribRing(s, 5, 0.2 + i * 0.2)), indigoDeep, { around: true, crease: 50 }),
  // A tall thin third rib rising behind the main sweep.
  loft([
    [-0.60, -0.30, 0.00, 0.10], [-0.52, -0.28, 0.44, 0.09], [-0.32, -0.24, 0.94, 0.075], [-0.02, -0.18, 1.46, 0.058], [0.30, -0.12, 1.94, 0.040], [0.52, -0.06, 2.28, 0.020],
  ].map((s, i) => ribRing(s, 5, 0.6 + i * 0.18)), indigoDeep, { around: true, crease: 50 }),
  // Vellum membranes stretched along the inner curve.
  place(plate([[-0.02, 0.0], [0.58, 0.0], [0.42, 0.30], [0.10, 0.62]], 0.03, vellum), { at: [0.12, 0.14, 1.18], turn: [0.06, 0.10, 0.12] }),
  place(plate([[0.0, 0.0], [0.50, 0.04], [0.34, 0.34], [0.08, 0.56]], 0.028, violet), { at: [0.34, 0.02, 1.82], turn: [-0.05, 0.16, 0.10] }),
  place(plate([[0.0, 0.0], [0.42, 0.02], [0.28, 0.28], [0.06, 0.46]], 0.026, indigo), { at: [0.52, -0.04, 2.42], turn: [0.08, 0.22, -0.06] }),
  place(plate([[-0.46, 0.0], [0.10, 0.02], [0.04, 0.26], [-0.26, 0.44]], 0.028, violet), { at: [-0.42, 0.20, 1.42], turn: [0.0, -0.18, 0.16] }),
  // Folded page vanes catching the twilight.
  place(plate([[0, 0], [0.38, 0.08], [0.24, 0.30], [0, 0.26]], 0.024, vellum), { at: [0.08, -0.24, 2.02], turn: [0.12, 0, 0.28] }),
  place(plate([[0, 0], [0.34, 0.06], [0.26, 0.26], [0.04, 0.34]], 0.022, silver), { at: [0.36, -0.20, 2.72], turn: [-0.08, 0, 0.22] }),
  place(plate([[-0.30, 0.0], [0.08, 0.04], [0.02, 0.30], [-0.24, 0.22]], 0.024, vellum), { at: [-0.68, -0.14, 0.72], turn: [0.16, 0.0, -0.36] }),
  place(plate([[0, 0], [0.30, 0.04], [0.20, 0.26], [0.02, 0.32]], 0.022, indigo), { at: [-0.14, -0.16, 1.40], turn: [0.10, 0.0, 0.44] }),
  place(plate([[0, 0], [0.26, 0.04], [0.18, 0.22], [0.02, 0.28]], 0.020, silver), { at: [0.56, -0.10, 2.30], turn: [-0.06, 0.0, 0.34] }),
  // Dark brass binding collars at three heights.
  place(box([0.44, 0.34, 0.10], brass), { at: [-0.80, 0.02, 0.54], turn: [0.06, 0.10, 0.12] }),
  place(box([0.38, 0.30, 0.09], brassPale), { at: [-0.58, 0.05, 1.10], turn: [0.08, 0.24, 0.08] }),
  place(box([0.30, 0.26, 0.08], brass), { at: [-0.28, 0.05, 1.68], turn: [0.06, 0.34, 0.04] }),
  place(box([0.24, 0.22, 0.07], brassPale), { at: [0.10, 0.0, 2.34], turn: [0.02, 0.42, 0.02] }),
  place(box([0.20, 0.18, 0.06], brass), { at: [0.44, -0.05, 2.94], turn: [0.0, 0.50, 0.02] }),
  place(box([0.18, 0.16, 0.055], brassPale), { at: [0.64, -0.04, 3.46], turn: [0.0, 0.56, 0.02] }),
  // Amber stitch threads running along the leading edge.
  strand([[-0.80, -0.21, 0.20], [-0.66, -0.16, 0.82], [-0.36, -0.11, 1.44], [0.04, -0.09, 2.08], [0.40, -0.12, 2.66], [0.62, -0.09, 3.14]], [0.022, 0.020, 0.018, 0.016, 0.013, 0.010], amber),
  strand([[-0.62, 0.24, 0.34], [-0.50, 0.22, 0.92], [-0.24, 0.18, 1.52], [0.12, 0.12, 2.16], [0.44, 0.08, 2.74]], [0.018, 0.016, 0.014, 0.012, 0.009], amber),
  strand([[0.72, -0.22, 2.02], [0.80, -0.20, 2.48], [0.82, -0.18, 2.92], [0.78, -0.16, 3.36], [0.70, -0.14, 3.74]], [0.016, 0.014, 0.012, 0.010, 0.007], silver),
  // Root cluster anchoring the rib in the abyss.
  place(plate([[-0.16, -0.10], [0.34, -0.16], [0.46, 0.10], [0.10, 0.26], [-0.22, 0.14]], 0.10, indigoDeep), { at: [-0.86, 0.0, 0.0], turn: [0, 0, 0.12] }),
  place(box([0.32, 0.26, 0.16], indigoDeep), { at: [-0.52, -0.20, 0.11], turn: [0.08, 0, -0.28] }),
  place(box([0.26, 0.22, 0.14], brass), { at: [-0.42, 0.22, 0.10], turn: [0, 0.10, 0.36] }),
  place(plate([[0, 0], [0.34, 0.05], [0.24, 0.30], [0.02, 0.36]], 0.024, violet), { at: [0.22, -0.18, 1.56], turn: [0.12, 0.0, 0.28] }),
  place(box([0.22, 0.20, 0.06], brass), { at: [-0.70, 0.03, 0.78], turn: [0.05, 0.12, 0.18] }),
]);

// ---- 6. binding_chain (~460 tris): hanging dark-brass plumb weight and stitched binding arch ----
const chainLinks = [1, 2, 3].map((i) => place(
  torus(0.125, 0.034, i % 2 ? brass : brassPale, { sides: 8, fine: 2 }),
  { at: [i % 2 ? 0.016 : -0.016, 0, 0.93 + i * 0.22], turn: [Math.PI / 2, i % 2 ? Math.PI / 2 : 0, 0] },
));
const binding_chain = finish("binding_chain", [
  // Plumb weight at the foot.
  lathe([[0, 0], [0.20, 0], [0.28, 0.06], [0.30, 0.20], [0.24, 0.36], [0.15, 0.44], [0.10, 0.58], [0.08, 0.74], [0, 0.74]], brass, { sides: 6, crease: 26 }),
  // Foil collar around its neck and a brass swivel link.
  band(0.085, 0.145, 0.57, 0.66, brassPale, { sides: 7 }),
  place(torus(0.075, 0.028, brass, { sides: 6, fine: 2 }), { at: [0, 0, 0.80], turn: [Math.PI / 2, 0, 0] }),
  // Three interlocked chain links.
  ...chainLinks,
  // Stitched binding arch above the chain.
  place(box([0.34, 0.18, 0.14], indigo), { at: [-0.48, 0, 2.28], turn: [0, -0.58, 0] }),
  place(box([0.34, 0.18, 0.14], violet), { at: [-0.20, 0, 2.66], turn: [0, -0.38, 0] }),
  place(box([0.36, 0.18, 0.14], indigo), { at: [0.18, 0, 2.66], turn: [0, 0.38, 0] }),
  place(box([0.34, 0.18, 0.14], indigoDeep), { at: [0.48, 0, 2.28], turn: [0, 0.58, 0] }),
  // Vellum binding strip and amber stitches along the arch.
  place(box([0.88, 0.24, 0.06], vellum), { at: [0, 0, 2.93], turn: [0, 0.02, 0] }),
  strand([[-0.62, -0.17, 2.16], [-0.44, -0.17, 2.48], [-0.16, -0.17, 2.82], [0.16, -0.17, 2.82], [0.44, -0.17, 2.48], [0.62, -0.17, 2.16]], [0.026, 0.024, 0.022, 0.022, 0.024, 0.026], amber),
  strand([[-0.58, 0.15, 2.20], [-0.36, 0.16, 2.56], [0, 0.16, 2.86], [0.36, 0.16, 2.56], [0.58, 0.15, 2.20]], [0.020, 0.019, 0.018, 0.019, 0.020], brassPale),
  // Two hanging vellum page tabs from the arch shoulders.
  place(plate([[0, 0], [0.24, 0.02], [0.20, 0.34], [0.03, 0.40]], 0.024, vellum), { at: [-0.54, -0.10, 1.82], turn: [0.06, 0, 0.10] }),
  // Brass knuckle at the left arch foot.
  place(ball(0.085, brass, { sides: 6, rings: 4 }), { at: [-0.62, 0, 2.12] }),
]);

// ---- 7. folio_monolith (~720 tris): deep subterranean folded-paper monolith ----
const monolithRings = [
  [0.42, 0.000, 0.00, 0.32, 0.23, 0.00],
  [1.06, 0.030, -0.02, 0.35, 0.25, 0.10],
  [1.76, 0.020, 0.02, 0.31, 0.22, 0.20],
  [2.44, -0.030, 0.02, 0.26, 0.18, 0.30],
  [3.06, 0.020, 0.00, 0.21, 0.145, 0.40],
  [3.58, -0.010, 0.00, 0.16, 0.11, 0.30],
  [3.96, 0.015, 0.00, 0.10, 0.07, 0.20],
  [4.26, 0.000, 0.00, 0.025, 0.02, 0.10],
];
/** An octagonal folded-paper ring, alternating fold depth. */
const foldRing = ([z, x, y, rx, ry, twist]) => Array.from({ length: 8 }, (_, i) => {
  const a = twist + (i / 8) * Math.PI * 2, k = i % 2 ? 0.80 : 1.05;
  return [x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k, z];
});
const folio_monolith = finish("folio_monolith", [
  // Stepped hexagonal plinth.
  lathe([[0, 0], [0.66, 0], [0.62, 0.10], [0.52, 0.14], [0.50, 0.26], [0.40, 0.30], [0, 0.30]], indigoDeep, { sides: 6, crease: 30 }),
  place(box([0.68, 0.50, 0.11], indigo), { at: [0.02, 0, 0.36], turn: [0, 0, 0.14] }),
  place(box([0.54, 0.40, 0.09], violet), { at: [-0.03, 0.01, 0.45], turn: [0, 0, -0.10] }),
  // Folded-paper monolith shaft.
  loft(monolithRings.map(foldRing), indigo, { around: true, crease: 46 }),
  // Broad folded page wings around the shaft.
  place(plate([[0, 0], [0.46, 0.10], [0.32, 0.42], [0.04, 0.34]], 0.032, violet), { at: [0.18, 0.02, 1.08], turn: [0.04, 0, 0.30] }),
  place(plate([[0, 0], [0.40, 0.06], [0.30, 0.38], [0.02, 0.30]], 0.030, vellum), { at: [-0.24, -0.06, 1.52], turn: [-0.06, 0, -0.42] }),
  place(plate([[0, 0], [0.36, 0.05], [0.24, 0.32], [0.02, 0.26]], 0.028, indigo), { at: [0.20, 0.04, 2.10], turn: [0.08, 0, 0.48] }),
  place(plate([[0, 0], [0.30, 0.06], [0.20, 0.28], [0.02, 0.22]], 0.026, silver), { at: [-0.20, -0.04, 2.64], turn: [-0.08, 0, -0.36] }),
  place(plate([[0, 0], [0.24, 0.04], [0.16, 0.24], [0.01, 0.18]], 0.024, violet), { at: [0.14, 0.02, 3.16], turn: [0.10, 0, 0.58] }),
  place(plate([[0, 0], [0.30, 0.06], [0.22, 0.32], [0.03, 0.30]], 0.026, indigo), { at: [-0.12, 0.14, 1.94], turn: [0.10, 0, -0.72] }),
  place(plate([[0, 0], [0.26, 0.04], [0.18, 0.28], [0.02, 0.26]], 0.024, vellum), { at: [0.12, -0.10, 2.70], turn: [-0.10, 0, 0.84] }),
  // Crown shards folded upward from the apex.
  place(plate([[0, 0], [0.20, 0.04], [0.08, 0.40], [-0.06, 0.28]], 0.022, vellum), { at: [-0.08, 0.02, 3.86], turn: [0.06, 0.10, -0.20] }),
  place(plate([[0, 0], [0.16, 0.06], [0.02, 0.34], [-0.10, 0.22]], 0.020, silver), { at: [0.10, -0.02, 3.80], turn: [-0.08, 0.14, 0.34] }),
  place(plate([[0, 0], [0.14, 0.04], [0.02, 0.28], [-0.08, 0.18]], 0.020, violet), { at: [0.0, 0.10, 3.70], turn: [0.16, 0, 0.12] }),
  place(plate([[0, 0], [0.16, 0.02], [0.06, 0.30], [-0.04, 0.20]], 0.018, indigo), { at: [0.04, -0.08, 3.76], turn: [-0.10, 0, -0.46] }),
  place(plate([[0, 0], [0.14, 0.04], [0.04, 0.26], [-0.06, 0.16]], 0.018, silver), { at: [-0.10, 0.04, 3.62], turn: [0.04, 0.10, 0.68] }),
  // Brass bands and seam stitches binding the folds.
  place(box([0.54, 0.40, 0.07], brass), { at: [0.02, -0.01, 0.70], turn: [0, 0, 0.10] }),
  place(box([0.46, 0.34, 0.065], brassPale), { at: [0.01, 0.02, 1.60], turn: [0, 0, -0.12] }),
  place(box([0.36, 0.28, 0.055], brass), { at: [-0.02, 0.01, 2.62], turn: [0, 0, 0.14] }),
  place(box([0.28, 0.21, 0.05], brassPale), { at: [0.01, 0, 3.30], turn: [0, 0, -0.16] }),
  place(box([0.50, 0.38, 0.06], brassPale), { at: [0.02, 0, 1.16], turn: [0.03, 0, 0.06] }),
  place(box([0.42, 0.31, 0.055], brass), { at: [-0.01, 0.01, 2.14], turn: [-0.03, 0, -0.08] }),
  strand([[-0.08, -0.26, 0.36], [-0.12, -0.24, 1.02], [-0.04, -0.20, 1.70], [0.06, -0.16, 2.38], [0.04, -0.12, 3.02], [-0.02, -0.08, 3.62]], [0.024, 0.023, 0.022, 0.020, 0.018, 0.012], amber),
  strand([[0.28, -0.16, 0.42], [0.24, -0.14, 1.08], [0.14, -0.12, 1.74], [0.04, -0.10, 2.42], [0.02, -0.07, 3.06], [0.02, -0.04, 3.56]], [0.020, 0.019, 0.018, 0.016, 0.014, 0.010], silver),
  strand([[-0.34, 0.14, 0.44], [-0.30, 0.12, 1.10], [-0.16, 0.10, 1.76], [-0.02, 0.08, 2.44], [0.02, 0.06, 3.06], [0.02, 0.04, 3.52]], [0.018, 0.017, 0.016, 0.014, 0.012, 0.009], amber),
  // A few folded tablets and page ribbons at the foot.
  place(box([0.30, 0.22, 0.13], indigoDeep), { at: [0.58, 0.08, 0.14], turn: [0.08, 0.12, 0.34] }),
  place(box([0.24, 0.18, 0.10], violet), { at: [-0.58, -0.12, 0.12], turn: [-0.06, 0.10, -0.44] }),
  place(plate([[0, 0], [0.20, 0.02], [0.16, 0.28], [0.02, 0.34]], 0.02, vellum), { at: [-0.44, 0.26, 0.16], turn: [0.10, 0, -0.28] }),
  place(plate([[0, 0], [0.18, 0.03], [0.14, 0.26], [0.02, 0.30]], 0.02, silver), { at: [0.40, -0.28, 0.18], turn: [-0.08, 0, 0.42] }),
  place(box([0.26, 0.20, 0.11], indigo), { at: [0.48, 0.28, 0.14], turn: [0.06, -0.08, -0.22] }),
  place(box([0.22, 0.18, 0.10], vellum), { at: [-0.36, 0.34, 0.12], turn: [-0.05, 0.06, 0.52] }),
  place(plate([[0, 0], [0.26, 0.03], [0.20, 0.28], [0.02, 0.34]], 0.022, violet), { at: [0.20, 0.36, 0.16], turn: [0.08, 0.0, -0.32] }),
  strand([[0.58, 0.30, 0.26], [0.60, 0.26, 0.62], [0.56, 0.22, 0.94]], [0.020, 0.016, 0.010], amber),
  strand([[-0.42, 0.38, 0.24], [-0.44, 0.32, 0.60], [-0.40, 0.26, 0.90]], [0.018, 0.015, 0.009], silver),
]);

// ---- AO + vertical warmth gradient (20 rays per node, baked per node so every node keeps its own foot-to-crown ramp) ----
const nodes = [sea_stack, sea_arch, reef_islet, far_skiff, abyssal_rib, binding_chain, folio_monolith];
const shift = (ob, x) => ob.data.transform(Matrix([[1, 0, 0, x], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]));
nodes.forEach((ob, i) => shift(ob, i * 6));
for (const ob of nodes) occlude([ob], { reach: 0.46, strength: 0.74, table: false, gradient: true });
nodes.forEach((ob, i) => shift(ob, i * -6));

return await deliver(nodes, { ...params, look: [2.2, -0.6, 1.4], far: 11, apart: 4.2 });
