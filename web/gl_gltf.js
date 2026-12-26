// Reads .glb files (binary glTF 2.0) and turns them into the renderer's own vertices. It is only a loader: it knows nothing
// of Cardbound, and needs no library.
//
// Read: node trees with matrices or translation, rotation and scale; triangles with POSITION, NORMAL, TEXCOORD_0 and
// COLOR_0, indexed or not; metallic-roughness materials with KHR_materials_emissive_strength; and embedded images.
// Refused, with a reason: other required extensions, sparse accessors, files beside the .glb, and lines, points or strips.
// Skins and animations are left out, and `warnings` says so.

import { identity, multiply, normalize } from "./gl_math.js";
import { MODEL } from "./gl_meshes.js";

const MAGIC = 0x46546c67, JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942, TRIANGLES = 4;
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
/** How to read each type of number, its size, and what a normalized one is divided by. */
const NUMBERS = {
  5120: ["getInt8", 1, 127], 5121: ["getUint8", 1, 255], 5122: ["getInt16", 2, 32767], 5123: ["getUint16", 2, 65535],
  5125: ["getUint32", 4, 1], 5126: ["getFloat32", 4, 1],
};
const KNOWN = ["KHR_materials_emissive_strength"];

function chunks(buffer) {
  const view = new DataView(buffer);
  if (buffer.byteLength < 20 || view.getUint32(0, true) !== MAGIC) throw new Error("it is not a .glb file");
  if (view.getUint32(4, true) !== 2) throw new Error(`it is glTF version ${view.getUint32(4, true)}, not 2`);
  const length = view.getUint32(8, true);
  if (length > buffer.byteLength) throw new Error(`it is cut short, at ${buffer.byteLength} of ${length} bytes`);
  let json = null, bin = null;
  for (let at = 12; at + 8 <= length;) {
    const size = view.getUint32(at, true), kind = view.getUint32(at + 4, true), from = at + 8;
    if (from + size > length) throw new Error("one of its chunks is cut short");
    if (kind === JSON_CHUNK) json ??= JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, from, size)));
    else if (kind === BIN_CHUNK) bin ??= new DataView(buffer, from, size);
    at = from + size;
  }
  if (!json) throw new Error("it has no JSON chunk");
  return { json, bin };
}

/** One number after another from an accessor, with normalized integers as fractions. */
function readAccessor({ json, bin }, index) {
  const { bufferView, byteOffset = 0, componentType, normalized, count, type, sparse } = json.accessors[index];
  if (sparse) throw new Error("it has a sparse accessor");
  const wide = WIDTH[type], [method, bytes, most] = NUMBERS[componentType] ?? [];
  if (!wide || !method) throw new Error(`it has an accessor of an unknown type, ${type} ${componentType}`);
  const out = componentType === 5125 ? new Uint32Array(count * wide) : new Float32Array(count * wide);
  if (bufferView === undefined) return out; // Zeros, by the specification.
  const view = json.bufferViews[bufferView], stride = view.byteStride ?? bytes * wide, start = (view.byteOffset ?? 0) + byteOffset;
  if (view.buffer !== 0 || json.buffers[0].uri !== undefined || !bin) throw new Error("its numbers are in another file");
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < wide; k++) {
      const n = bin[method](start + i * stride + k * bytes, true);
      out[i * wide + k] = normalized ? Math.max(n / most, -1) : n;
    }
  }
  return out;
}

function localMatrix({ matrix, translation: [x, y, z] = [0, 0, 0], rotation: [i, j, k, w] = [0, 0, 0, 1], scale: [a, b, c] = [1, 1, 1] }) {
  if (matrix) return new Float32Array(matrix);
  return new Float32Array([
    (1 - 2 * (j * j + k * k)) * a, 2 * (i * j + k * w) * a, 2 * (i * k - j * w) * a, 0,
    2 * (i * j - k * w) * b, (1 - 2 * (i * i + k * k)) * b, 2 * (j * k + i * w) * b, 0,
    2 * (i * k + j * w) * c, 2 * (j * k - i * w) * c, (1 - 2 * (i * i + j * j)) * c, 0,
    x, y, z, 1,
  ]);
}

/** An embedded image, or null if a material has none in that place. */
function readImage({ json, bin }, use) {
  const image = use && json.images?.[json.textures[use.index].source];
  if (!image) return null;
  if (image.bufferView === undefined) throw new Error("one of its images is in another file");
  const { byteOffset = 0, byteLength } = json.bufferViews[image.bufferView];
  return { type: image.mimeType, bytes: new Uint8Array(bin.buffer, bin.byteOffset + byteOffset, byteLength), coordinates: use.texCoord ?? 0 };
}

/** A material with everything the file leaves out filled in from the specification. */
function readMaterial(file, index) {
  const { name = "default", pbrMetallicRoughness: pbr = {}, emissiveFactor = [0, 0, 0], extensions, normalTexture } = file.json.materials?.[index] ?? {};
  const strength = extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1;
  return {
    name, colour: pbr.baseColorFactor ?? [1, 1, 1, 1], metallic: pbr.metallicFactor ?? 1, roughness: pbr.roughnessFactor ?? 1,
    emissive: emissiveFactor.map((n) => n * strength),
    images: { colour: readImage(file, pbr.baseColorTexture), surface: readImage(file, pbr.metallicRoughnessTexture), normal: readImage(file, normalTexture) },
  };
}

/** Reads a whole .glb: every mesh in its scene as { name, matrix, primitives }, and `warnings` about what was left out. */
export function parseGlb(buffer) {
  const file = chunks(buffer), { json } = file, warnings = [];
  const missing = (json.extensionsRequired ?? []).filter((name) => !KNOWN.includes(name));
  if (missing.length) throw new Error(`it needs ${missing.join(" and ")}`);
  if (json.skins?.length || json.animations?.length) warnings.push("skins and animations are left out");
  const meshes = [], seen = new Set();
  const walk = (index, above) => {
    if (seen.has(index)) throw new Error("its nodes run in a circle");
    seen.add(index);
    const node = json.nodes[index], matrix = multiply(above, localMatrix(node));
    if (node.mesh !== undefined) {
      meshes.push({ name: node.name ?? json.meshes[node.mesh].name ?? `node ${index}`, matrix, primitives: json.meshes[node.mesh].primitives.map(({ attributes, indices, material, mode = TRIANGLES }) => {
        if (mode !== TRIANGLES) throw new Error("it has lines, points or strips");
        if (attributes.POSITION === undefined) throw new Error("it has a mesh without positions");
        const read = (name) => (attributes[name] === undefined ? null : readAccessor(file, attributes[name]));
        const made = readMaterial(file, material);
        if (Object.values(made.images).some(Boolean)) warnings.push(`the images of ${made.name} are read, but not drawn`);
        return {
          positions: read("POSITION"), normals: read("NORMAL"), places: read("TEXCOORD_0"), colours: read("COLOR_0"),
          colourWidth: attributes.COLOR_0 === undefined ? 0 : WIDTH[json.accessors[attributes.COLOR_0].type],
          indices: indices === undefined ? null : readAccessor(file, indices), material: made,
        };
      }) });
    }
    for (const child of node.children ?? []) walk(child, matrix);
  };
  const { nodes = json.nodes.map((_, i) => i).filter((i) => !json.nodes.some(({ children }) => children?.includes(i))) } = json.scenes?.[json.scene ?? 0] ?? {};
  for (const root of nodes) walk(root, identity());
  return { meshes, warnings };
}

/** Turns directions the right way under a matrix that may stretch or mirror: its cofactors. */
function normalMatrix(m) {
  return [
    m[5] * m[10] - m[6] * m[9], m[6] * m[8] - m[4] * m[10], m[4] * m[9] - m[5] * m[8],
    m[9] * m[2] - m[10] * m[1], m[10] * m[0] - m[8] * m[2], m[8] * m[1] - m[9] * m[0],
    m[1] * m[6] - m[2] * m[5], m[2] * m[4] - m[0] * m[6], m[0] * m[5] - m[1] * m[4],
  ];
}

/**
 * The named meshes of a model as one list of corners, in the layout of gl_meshes.js. Where that has a place on a face,
 * these have their roughness and metalness. `placing` moves all of it.
 */
export function toCorners({ meshes }, names, placing = identity()) {
  const floats = [];
  for (const name of names) {
    const mesh = meshes.find((each) => each.name === name);
    if (!mesh) throw new Error(`it has no "${name}", only ${meshes.map((each) => `"${each.name}"`).join(", ")}`);
    const m = multiply(placing, mesh.matrix), n = normalMatrix(m), mirrored = m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < 0;
    for (const { positions, normals, colours, colourWidth, indices, material } of mesh.primitives) {
      const { colour, metallic, roughness, emissive } = material, count = indices ? indices.length : positions.length / 3;
      // The shader's glow is a share of the colour, so something that glows takes the colour of its light.
      const light = Math.max(...emissive), brightest = Math.max(...colour.slice(0, 3));
      const [hue, glow] = light === 0 ? [colour, 0] : brightest === 0 ? [emissive.map((c) => c / light), light] : [colour, light / brightest];
      const spot = (i) => [0, 1, 2].map((k) => m[k] * positions[i * 3] + m[4 + k] * positions[i * 3 + 1] + m[8 + k] * positions[i * 3 + 2] + m[12 + k]);
      for (let i = 0; i + 2 < count; i += 3) {
        const corners = (mirrored ? [0, 2, 1] : [0, 1, 2]).map((k) => (indices ? indices[i + k] : i + k)), spots = corners.map(spot);
        let flat = null;
        if (!normals) {
          // Without normals, faces are flat, by the specification.
          const [u, v] = [1, 2].map((k) => spots[k].map((c, axis) => c - spots[0][axis]));
          flat = normalize([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
        }
        corners.forEach((c, k) => {
          const way = flat ?? normalize([0, 1, 2].map((a) => (n[a] * normals[c * 3] + n[3 + a] * normals[c * 3 + 1] + n[6 + a] * normals[c * 3 + 2]) * (mirrored ? -1 : 1)));
          const shade = (a) => hue[a] * (colours ? colours[c * colourWidth + a] : 1); // Both are linear light already.
          floats.push(...spots[k], ...way, roughness, metallic, shade(0), shade(1), shade(2), MODEL, glow);
        });
      }
    }
  }
  return { floats };
}

/** Fetches and reads one .glb. Tries twice, as a phone's connection may drop for a moment. */
export async function loadGlb(url) {
  const name = url.split("/").at(-1).split("?")[0];
  const fetchOnce = async () => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.arrayBuffer();
  };
  try {
    const model = parseGlb(await fetchOnce().catch(fetchOnce));
    for (const warning of model.warnings) console.warn(`${name}: ${warning}`);
    return model;
  } catch (error) {
    throw new Error(`${name} could not be loaded: ${error.message}`, { cause: error });
  }
}
