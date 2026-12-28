// Minimal mending overworld props for Phase 10:
//   mason_doorway   a lone weathered limestone doorway with a sill and two worn stone bootprints facing outward
//   doorway_lamp    the warm amber brass lamp mounted beside the doorway (lit in State 1)
//   sewn_bridge     a broken sandstone canyon arch/span whose halves lean slightly apart
//   bridge_thread   taut golden stitch-thread ties binding the broken sandstone span (glows warmly in State 1)
// Every node stands cleanly on z = 0 (y = 0 in glTF) and stays well under 450 triangles total.
import { box, deliver, finish, loft, material, occludeApart, place, reset, tube } from "./lib/kit.js";

await reset(params);
const lime = material("Weathered limestone", "#e2d2b0", { rough: 0.86 });
const darkStone = material("Worn sill stone", "#9e9078", { rough: 0.90 });
const bootStone = material("Worn bootprint", "#6f6556", { rough: 0.92 });
const sand = material("Red sandstone", "#c4562d", { rough: 0.88 });
const sandBand = material("Sandstone band", "#e38a52", { rough: 0.84 });
const brass = material("Aged brass", "#c49642", { metal: 1, rough: 0.36 });
const lampGlass = material("Lamp glass", "#f0c272", { rough: 0.25 });
const thread = material("Golden thread", "#eab448", { metal: 0.65, rough: 0.30 });
const cedar = material("Cedar hull", "#7d5132", { rough: 0.78 });
const gunwale = material("Dark gunwale", "#4e311d", { rough: 0.72 });

// 1. Mason's standalone doorway + worn bootprints facing outward (+y in Blender = -z toward north/viewer).
// Wait: viewer looks from +z in glTF (-y in Blender), so facing outward towards viewer is -y in Blender.
const mason_doorway = finish("mason_doorway", [
  // Threshold sill
  place(box([0.62, 0.22, 0.05], darkStone), { at: [0, 0, 0.025] }),
  // Left and right limestone jambs
  place(box([0.11, 0.16, 0.66], lime), { at: [-0.23, 0, 0.36] }),
  place(box([0.11, 0.16, 0.66], lime), { at: [0.23, 0, 0.36] }),
  // Lintel beam + cap molding
  place(box([0.64, 0.18, 0.11], lime), { at: [0, 0, 0.72] }),
  place(box([0.70, 0.22, 0.04], darkStone), { at: [0, 0, 0.79] }),
  // Small iron/brass bracket for the doorway lamp on the right jamb
  place(box([0.09, 0.03, 0.03], brass), { at: [0.30, -0.05, 0.56] }),
  // Two worn stone bootprints stepping outward in front of the threshold
  place(box([0.075, 0.13, 0.02], bootStone), { at: [-0.08, -0.22, 0.01], turn: [0, 0, -0.10] }),
  place(box([0.075, 0.13, 0.02], bootStone), { at: [0.09, -0.34, 0.01], turn: [0, 0, 0.08] }),
]);

const doorway_lamp = finish("doorway_lamp", [
  place(box([0.075, 0.075, 0.095], lampGlass), { at: [0.34, -0.05, 0.50] }),
  place(box([0.095, 0.095, 0.022], brass), { at: [0.34, -0.05, 0.555] }),
  place(box([0.088, 0.088, 0.018], brass), { at: [0.34, -0.05, 0.445] }),
]);

// 2. Broken sandstone arch/bridge span leaning slightly apart across a chasm.
const archHalf = (side) => [
  // Footing pier on y = 0
  place(box([0.28, 0.36, 0.18], sand), { at: [side * 0.54, 0, 0.09] }),
  // Rising sandstone voussoir slab leaning inward toward center break
  loft([
    [[side * 0.62, -0.17, 0.16], [side * 0.62, 0.17, 0.16], [side * 0.40, 0.17, 0.16], [side * 0.40, -0.17, 0.16]],
    [[side * 0.42, -0.16, 0.38], [side * 0.42, 0.16, 0.38], [side * 0.15, 0.16, 0.34], [side * 0.15, -0.16, 0.34]],
  ], sand, { around: true, crease: 20 }),
  // Sunlit deck cap band
  place(box([0.32, 0.38, 0.055], sandBand), { at: [side * 0.34, 0, 0.39], turn: [0, side * -0.11, 0] }),
];

const sewn_bridge = finish("sewn_bridge", [
  archHalf(-1),
  archHalf(1),
]);

// Taut golden stitch-thread ties binding the central fracture (3 diagonal/horizontal stitches).
const bridge_thread = finish("bridge_thread", [
  tube([[-0.19, -0.12, 0.40], [0, -0.12, 0.37], [0.19, -0.12, 0.40]], 0.015, thread, { fine: 0, sides: 5 }),
  tube([[-0.19, 0.0, 0.37], [0, 0.0, 0.41], [0.19, 0.0, 0.37]], 0.016, thread, { fine: 0, sides: 5 }),
  tube([[-0.19, 0.12, 0.40], [0, 0.12, 0.37], [0.19, 0.12, 0.40]], 0.015, thread, { fine: 0, sides: 5 }),
  tube([[-0.18, -0.10, 0.34], [0.18, 0.10, 0.39]], 0.012, thread, { fine: 0, sides: 4 }),
  tube([[-0.18, 0.10, 0.34], [0.18, -0.10, 0.39]], 0.012, thread, { fine: 0, sides: 4 }),
]);

// 3. Lean shoreline skiff pulled up beside the Tiderunner Shoals lighthouse (<= 150 tris so total landmarks stay <= 3,000 tris).
const shore_skiff = finish("shore_skiff", [
  loft([
    [[-0.36, -0.05, 0.14], [-0.22, -0.17, 0.11], [0.16, -0.18, 0.11], [0.38, 0.0, 0.16], [0.16, 0.18, 0.11], [-0.22, 0.17, 0.11], [-0.36, 0.05, 0.14]],
    [[-0.28, -0.04, 0.0], [-0.17, -0.11, 0.0], [0.12, -0.12, 0.0], [0.27, 0.0, 0.02], [0.12, 0.12, 0.0], [-0.17, 0.11, 0.0], [-0.28, 0.04, 0.0]],
  ], cedar, { around: true, crease: 22 }),
  // Two wooden rowing thwarts and bow post
  place(box([0.075, 0.30, 0.022], gunwale), { at: [-0.08, 0, 0.095] }),
  place(box([0.075, 0.28, 0.022], gunwale), { at: [0.12, 0, 0.095] }),
  place(box([0.04, 0.04, 0.14], gunwale), { at: [0.33, 0, 0.11] }),
  // Stern transom cap
  place(box([0.04, 0.14, 0.11], gunwale), { at: [-0.32, 0, 0.075] }),
]);

const all = [mason_doorway, doorway_lamp, sewn_bridge, bridge_thread, shore_skiff];
occludeApart(all, { reach: 0.2, table: false });
return await deliver(all, { ...params, triangles: 450, look: [0.5, -0.8, 0.35], far: 3.2, apart: 1.5 });
