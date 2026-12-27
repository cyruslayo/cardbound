// The modelling kit behind every Cardbound miniature. It runs inside Baku (headless Blender 5.3), as Psychoscript.
//
// Blender's axes: x right, y away from the player, z up. One unit is one room of a card. Baku writes glTF with y up, so a
// figure that faces +y here faces -z in the game, which is how the renderer expects it.
import bpy from "bpy";

const D = bpy.data, C = bpy.context;
const TURN = Math.PI * 2;

export const mix = (a, b, t) => a + (b - a) * t;
export const clamp = (n, low = 0, high = 1) => Math.min(Math.max(n, low), high);
/** A value from [[at, value], ...], eased between its points. */
export function curve(points, at) {
  if (at <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1], [x1, y1] = points[i];
    if (at > x1) continue;
    const slope = (k) => (k <= 0 || k >= points.length - 1 ? null : (points[k + 1][1] - points[k - 1][1]) / (points[k + 1][0] - points[k - 1][0]));
    const span = x1 - x0, t = (at - x0) / span, flat = (y1 - y0) / span, m0 = (slope(i - 1) ?? flat) * span, m1 = (slope(i) ?? flat) * span;
    return (2 * t ** 3 - 3 * t ** 2 + 1) * y0 + (t ** 3 - 2 * t ** 2 + t) * m0 + (3 * t ** 2 - 2 * t ** 3) * y1 + (t ** 3 - t ** 2) * m1;
  }
  return points.at(-1)[1];
}

let draft = false;
/** In a draft, how many triangles each piece took. */
const weights = [];

/** An empty scene. A draft casts fewer rays, for quick looks. */
export async function reset(params = {}) {
  draft = params.draft === true;
  await ba.session.reset({});
  for (const ob of Array.from(D.objects)) D.objects.remove(ob);
}

// ---- Materials ----

const linear = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
const glowing = new Set();

/** A PBR material. Its base colour is multiplied by the occlusion that `finish` paints on the corners. */
export function material(name, hex, { metal = 0, rough = 0.6, glow = 0 } = {}) {
  const made = D.materials.new(name);
  made.use_nodes = true;
  const tree = made.node_tree, shader = tree.nodes.get("Principled BSDF"), colour = [...linear(hex), 1];
  const shade = tree.nodes.new("ShaderNodeVertexColor"), product = tree.nodes.new("ShaderNodeMix");
  shade.layer_name = "Occlusion";
  product.data_type = "RGBA";
  product.blend_type = "MULTIPLY";
  product.inputs.get("Factor").default_value = 1;
  product.inputs.get("B").default_value = colour;
  tree.links.new(shade.outputs.get("Color"), product.inputs.get("A"));
  tree.links.new(product.outputs.get("Result"), shader.inputs.get("Base Color"));
  shader.inputs.get("Metallic").default_value = metal;
  shader.inputs.get("Roughness").default_value = rough;
  if (glow) {
    shader.inputs.get("Emission Color").default_value = colour;
    shader.inputs.get("Emission Strength").default_value = glow;
    glowing.add(name);
  }
  return made;
}

// ---- Shapes. Each returns an object, with its modifiers still live until `finish`. ----

function add(name, data, made, crease = 35) {
  const ob = D.objects.new(name, data);
  C.scene.collection.objects.link(ob);
  if (made) data.materials.append(made);
  ob["crease"] = crease + 0.001;
  return ob;
}

function mesh(name, points, edges, faces, made, crease) {
  const data = D.meshes.new(name);
  data.from_pydata(points, edges, faces);
  return add(name, data, made, crease);
}

const modify = (ob, kind, settings) => {
  const modifier = ob.modifiers.new(kind, kind);
  for (const [key, value] of Object.entries(settings)) modifier[key] = value;
  return ob;
};
const bevelled = (ob, width, segments = 1) => (width ? modify(ob, "BEVEL", { width, segments, limit_method: "ANGLE", angle_limit: 0.6 }) : ob);

/** Turns a profile of [radius, height] points about the z axis, with a Screw modifier. */
export function lathe(profile, made, { sides = 24, crease = 35 } = {}) {
  const ob = mesh("lathe", profile.map(([r, z]) => [r, 0, z]), profile.slice(1).map((_, i) => [i, i + 1]), [], made, crease);
  return modify(ob, "SCREW", { steps: sides, render_steps: sides, use_merge_vertices: true, merge_threshold: 0.0001 });
}

/** A sheet through rows of points, thickened with a Solidify modifier. `around` joins the ends of each row. */
export function loft(rows, made, { around = false, thick = 0, offset = 0, crease = 60 } = {}) {
  const wide = rows[0].length, faces = [];
  for (let i = 0; i + 1 < rows.length; i++) {
    for (let j = 0; j < (around ? wide : wide - 1); j++) {
      const k = (j + 1) % wide;
      faces.push([i * wide + j, i * wide + k, (i + 1) * wide + k, (i + 1) * wide + j]);
    }
  }
  const ob = mesh("loft", rows.flat(), [], faces, made, crease);
  return thick ? modify(ob, "SOLIDIFY", { thickness: thick, offset, use_even_offset: false }) : ob;
}

/** A round bar along points, thicker or thinner by `radii`. `fine` 0 has 4 sides, 1 has 6, 2 has 8. */
export function tube(points, radii, made, { fine = 1, loop = false, crease = 50 } = {}) {
  const data = D.curves.new("tube", "CURVE"), widest = Math.max(...[radii].flat());
  data.dimensions = "3D";
  data.bevel_depth = widest;
  data.bevel_resolution = fine;
  data.use_fill_caps = !loop;
  const line = data.splines.new("POLY");
  line.points.add(points.length - 1);
  points.forEach((p, i) => {
    line.points[i].co = [...p, 1];
    line.points[i].radius = (Array.isArray(radii) ? radii[i] : radii) / widest;
  });
  line.use_cyclic_u = loop;
  return add("tube", data, made, crease);
}

export function box([x, y, z], made, { bevel = 0, segments = 1 } = {}) {
  bpy.ops.mesh.primitive_cube_add({ size: 1 });
  const ob = C.active_object;
  ob.data.transform(scaling(x, y, z));
  ob.data.materials.append(made);
  ob["crease"] = 35.001;
  return bevelled(ob, bevel, segments);
}

export function ball(radius, made, { sides = 12, rings = 8, squash = [1, 1, 1] } = {}) {
  bpy.ops.mesh.primitive_uv_sphere_add({ radius, segments: sides, ring_count: rings });
  const ob = C.active_object;
  ob.data.transform(scaling(...squash));
  ob.data.materials.append(made);
  ob["crease"] = 80.001;
  return ob;
}

export function torus(radius, thick, made, { sides = 24, fine = 6 } = {}) {
  bpy.ops.mesh.primitive_torus_add({ major_radius: radius, minor_radius: thick, major_segments: sides, minor_segments: fine });
  const ob = C.active_object;
  ob.data.materials.append(made);
  ob["crease"] = 80.001;
  return ob;
}

/** A flat outline of [x, y] points, standing `thick` high from z = 0. */
export function plate(outline, thick, made, { bevel = 0, crease = 30 } = {}) {
  const ob = mesh("plate", outline.map(([x, y]) => [x, y, 0]), [], [outline.map((_, i) => i)], made, crease);
  // Solidify follows the normal, which depends on the way round the outline runs.
  const turned = outline.reduce((sum, [x, y], i) => { const [u, v] = outline[(i + 1) % outline.length]; return sum + x * v - u * y; }, 0);
  return bevelled(modify(ob, "SOLIDIFY", { thickness: thick, offset: turned > 0 ? 1 : -1 }), bevel);
}

/** A flat ring with square edges, standing from `low` to `high`. */
export const band = (inner, outer, low, high, made, { sides = 32, bevel = 0 } = {}) => lathe(bevel
  ? [[inner, low], [outer, low], [outer, high - bevel], [outer - bevel, high], [inner + bevel, high], [inner, high - bevel], [inner, low]]
  : [[inner, low], [outer, low], [outer, high], [inner, high], [inner, low]], made, { sides, crease: 25 });

// ---- Placing ----

const scaling = (x, y, z) => Matrix([[x, 0, 0, 0], [0, y, 0, 0], [0, 0, z, 0], [0, 0, 0, 1]]);

/** Turns (radians, about x, then y, then z), stretches and moves an object. */
export function place(ob, { at = [0, 0, 0], turn = [0, 0, 0], size = 1 } = {}) {
  ob.rotation_mode = "XYZ";
  ob.scale = Array.isArray(size) ? size : [size, size, size];
  ob.rotation_euler = turn;
  ob.location = at;
  return ob;
}

/** `count` copies of what `make(i, angle)` returns, turned about the z axis. It must only be placed by `at` and `size`. */
export function around(count, make, start = 0) {
  return Array.from({ length: count }, (_, i) => {
    const angle = start + (i / count) * TURN, ob = make(i, angle), { x, y, z } = ob.location;
    ob.rotation_euler = [ob.rotation_euler.x, ob.rotation_euler.y, ob.rotation_euler.z + angle];
    ob.location = [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle), z];
    return ob;
  });
}

/** Moves whole groups of objects at once, through a parent that is thrown away. */
export function together(objects, placing) {
  const pivot = D.objects.new("pivot", null), list = objects.flat(9);
  C.scene.collection.objects.link(pivot);
  C.view_layer.update();
  place(pivot, placing);
  C.view_layer.update();
  const { matrix_world } = pivot;
  for (const ob of list) ob.matrix_world = matrix_world.matmul(ob.matrix_world);
  C.view_layer.update();
  D.objects.remove(pivot);
  return list;
}

// ---- Finishing ----

function select(objects) {
  bpy.ops.object.select_all({ action: "DESELECT" });
  for (const ob of objects) ob.select_set(true);
  C.view_layer.objects.active = objects[0];
}

/** Applies every modifier, points all faces outwards, shades by angle, and joins the pieces into one named object. */
export function finish(name, pieces) {
  const objects = pieces.flat(9);
  C.view_layer.update();
  select(objects);
  bpy.ops.object.convert({ target: "MESH" });
  bpy.ops.object.make_single_user({ object: true, obdata: true });
  bpy.ops.object.transform_apply({ location: true, rotation: true, scale: true });
  bpy.ops.object.mode_set({ mode: "EDIT" });
  bpy.ops.mesh.select_all({ action: "SELECT" });
  bpy.ops.mesh.remove_doubles({ threshold: 0.00005 });
  bpy.ops.mesh.dissolve_degenerate({ threshold: 0.00005 });
  bpy.ops.mesh.normals_make_consistent({ inside: false });
  // Triangles here, and not in the exporter, so that hollow outlines are cut properly.
  bpy.ops.mesh.quads_convert_to_tris({ quad_method: "SHORTEST_DIAGONAL", ngon_method: "BEAUTY" });
  bpy.ops.object.mode_set({ mode: "OBJECT" });
  for (const ob of objects) {
    ob.data.shade_smooth();
    ob.data.set_sharp_from_angle({ angle: (ob["crease"] * Math.PI) / 180 });
    // The renderer works its grain out from noise, so nothing needs these.
    while (ob.data.uv_layers.length) ob.data.uv_layers.remove(ob.data.uv_layers[0]);
  }
  if (draft) weights.push([name, ...objects.map((ob) => ob.data.polygons.length)]);
  select(objects);
  if (objects.length > 1) bpy.ops.object.join();
  const whole = C.active_object;
  whole.name = whole.data.name = name;
  for (const key of Array.from(whole.keys())) delete whole[key];
  return whole;
}

/** Paints how open each corner is to the sky, by casting rays at every part of the model, and at the table if it stands on one.
 *  When `gradient` is true, also bakes a subtle top-to-bottom value and warmth gradient into COLOR_0 at zero runtime GPU cost. */
export function occlude(objects, { reach = 0.22, strength = 0.85, rays = draft ? 6 : 20, table = true, gradient = true } = {}) {
  C.view_layer.update();
  const view = C.evaluated_depsgraph_get(), scene = C.scene;
  // Compute vertical bounds across all objects for consistent top-to-bottom grounding gradient.
  let minZ = Infinity, maxZ = -Infinity;
  if (gradient) {
    for (const ob of objects) {
      const pts = new Float32Array(ob.data.vertices.length * 3);
      ob.data.vertices.foreach_get("co", pts);
      for (let i = 2; i < pts.length; i += 3) {
        if (pts[i] < minZ) minZ = pts[i];
        if (pts[i] > maxZ) maxZ = pts[i];
      }
    }
  }
  const zSpan = maxZ - minZ;
  // An even spread of directions over a hemisphere, more of them near the pole.
  const spread = Array.from({ length: rays }, (_, i) => {
    const up = Math.sqrt(1 - (i + 0.5) / rays), flat = Math.sqrt(1 - up * up), angle = i * 2.399963;
    return [Math.cos(angle) * flat, Math.sin(angle) * flat, up];
  });
  for (const ob of objects) {
    const { data } = ob, corners = data.loops.length, points = new Float32Array(data.vertices.length * 3), normals = new Float32Array(corners * 3), index = new Int32Array(corners);
    data.vertices.foreach_get("co", points);
    data.corner_normals.foreach_get("vector", normals);
    data.loops.foreach_get("vertex_index", index);
    const slots = new Int32Array(data.polygons.length), totals = new Int32Array(data.polygons.length);
    data.polygons.foreach_get("material_index", slots);
    data.polygons.foreach_get("loop_total", totals);
    const lit = Array.from(data.materials).map((made) => glowing.has(made.name));
    const colours = new Float32Array(corners * 4).fill(1), known = new Map();
    let corner = 0;
    for (let face = 0; face < slots.length; face++) {
      for (let k = 0; k < totals[face]; k++, corner++) {
        if (lit[slots[face]]) continue;
        const n = normals.subarray(corner * 3, corner * 3 + 3), p = points.subarray(index[corner] * 3, index[corner] * 3 + 3);
        const key = `${index[corner]},${n[0].toFixed(1)},${n[1].toFixed(1)},${n[2].toFixed(1)}`;
        let open = known.get(key);
        if (open === undefined) {
          const side = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
          let u = [n[1] * side[2] - n[2] * side[1], n[2] * side[0] - n[0] * side[2], n[0] * side[1] - n[1] * side[0]];
          const long = Math.hypot(...u);
          u = u.map((c) => c / long);
          const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
          const from = [0, 1, 2].map((a) => p[a] + n[a] * 0.003);
          let hidden = 0;
          for (const [a, b, c] of spread) {
            const way = [0, 1, 2].map((k) => u[k] * a + v[k] * b + n[k] * c);
            const [hit, spot] = scene.ray_cast(view, from, way, { distance: reach });
            let far = hit ? Math.hypot(spot.x - from[0], spot.y - from[1], spot.z - from[2]) : reach;
            if (table && way[2] < 0) far = Math.min(far, Math.max(from[2] / -way[2], 0));
            hidden += 1 - far / reach;
          }
          open = 1 - (hidden / rays) * strength;
          known.set(key, open);
        }
        if (gradient && zSpan > 0.001) {
          // Grounded top-to-bottom value & warmth gradient: feet ~27% darker/cooler, crown/shoulders ~11% warmer.
          const h = clamp((p[2] - minZ) / zSpan, 0, 1);
          const vLift = mix(0.73, 1.11, h ** 0.85);
          const wr = mix(0.95, 1.03, h), wg = mix(0.98, 1.00, h), wb = mix(1.05, 0.94, h);
          colours.set([clamp(open * vLift * wr, 0, 1), clamp(open * vLift * wg, 0, 1), clamp(open * vLift * wb, 0, 1)], corner * 4);
        } else {
          // Shadowed corners keep a little warmth.
          colours.set([Math.min(open * 1.02, 1), open, open * 0.98], corner * 4);
        }
      }
    }
    const layer = data.color_attributes.new({ name: "Occlusion", type: "FLOAT_COLOR", domain: "CORNER" });
    layer.data.foreach_set("color", colours);
    data.color_attributes.active_color = layer;
  }
}

/** Paints each piece of a kit by itself. They all stand in the same place, so each is moved clear of the others while it is painted. */
export function occludeApart(objects, settings) {
  const shift = (ob, x) => ob.data.transform(Matrix([[1, 0, 0, x], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]));
  objects.forEach((ob, i) => shift(ob, i * 4));
  occlude(objects, { gradient: false, ...settings });
  objects.forEach((ob, i) => shift(ob, i * -4));
}

/** Writes the .glb, refusing one over `triangles`, and optionally a contact sheet to look at, with the pieces `apart`. Returns what Baku measured. */
export async function deliver(objects, { path, sheet, triangles = 4000, look = [0, 0, 0.35], far = 2.2, apart = 0 }) {
  const names = objects.map((ob) => ob.name);
  // Stand the whole model exactly on z = 0.
  const heights = objects.flatMap((ob) => Array.from(ob.data.vertices).map(({ co }) => co.z)), base = Math.min(...heights);
  for (const ob of objects) ob.data.transform(Matrix([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, -base], [0, 0, 0, 1]]));
  C.view_layer.update();
  const { gltf, bytes } = await ba.asset.export({ path, objects: names, export_animations: false, ...(!draft && { budget: { triangles } }) });
  if (sheet) {
    // Four to a row, for the picture only.
    if (apart) objects.forEach((ob, i) => { ob.location = [(i % 4) * apart, Math.floor(i / 4) * -apart, 0]; });
    const sun = (energy, turn, colour) => {
      const data = D.lights.new("sun", "SUN"), ob = add("sun", data);
      Object.assign(data, { energy, angle: 0.1 });
      data.color = colour;
      ob.rotation_euler = turn;
    };
    sun(4, [0.62, -0.45, 0], [1, 0.86, 0.66]);
    sun(1.2, [0.9, 1.2, 0], [0.6, 0.75, 1]);
    bpy.ops.mesh.primitive_plane_add({ size: 30 });
    C.active_object.data.materials.append(material("Table", "#8a6a4a"));
    const world = D.worlds.new("World");
    world.color = [0.25, 0.25, 0.28];
    C.scene.world = world;
    C.scene.render.engine = "CYCLES";
    C.scene.cycles.device = "CPU";
    C.scene.cycles.samples = 8;
    C.scene.view_settings.view_transform = "Standard";
    const [x, y, z] = look, from = (dx, dy, dz) => ({ location: [x + dx * far, y + dy * far, z + dz * far], target: look, lens: 60 });
    await ba.render.contact_sheet({
      path: sheet, preset: "scene", tile_width: 340, tile_height: 340, cols: 4,
      views: [{ label: "Diorama", ...from(0, -0.55, 0.84) }, { label: "Front", ...from(0.45, 0.85, 0.35) }, { label: "Side", ...from(0.95, -0.2, 0.25) }, { label: "Overhead", ...from(0, -0.05, 1) }],
    });
  }
  return { triangles: gltf.triangles, materials: gltf.materials, primitives: gltf.primitives, bytes, ...(draft && { weights }) };
}
