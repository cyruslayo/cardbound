// Reads .glb files straight from their bytes, apart from both Baku and the game's own loader, and reports what is in them.
//
//   node assets/baku/verify.mjs [file.glb ...]     web/assets/*.glb if none are named
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const READ = { 5121: ["readUInt8", 1], 5123: ["readUInt16LE", 2], 5125: ["readUInt32LE", 4], 5126: ["readFloatLE", 4] };

export function inspect(path) {
  const file = readFileSync(path), faults = [], fault = (text) => faults.push(text);
  if (file.toString("latin1", 0, 4) !== "glTF" || file.readUInt32LE(4) !== 2) return { faults: ["not a glTF 2.0 binary"] };
  if (file.readUInt32LE(8) !== file.length) fault("the length in the header is wrong");
  const size = file.readUInt32LE(12), json = JSON.parse(file.toString("utf8", 20, 20 + size)), bin = file.subarray(28 + size);
  const read = (index) => {
    const { bufferView, byteOffset = 0, componentType, count, type } = json.accessors[index], view = json.bufferViews[bufferView];
    const [method, bytes] = READ[componentType], wide = WIDTH[type], stride = view.byteStride ?? bytes * wide, from = (view.byteOffset ?? 0) + byteOffset;
    return Array.from({ length: count }, (_, i) => Array.from({ length: wide }, (_, k) => bin[method](from + i * stride + k * bytes)));
  };
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  const parts = {};
  let triangles = 0, vertices = 0, slivers = 0, backwards = 0;
  for (const node of json.nodes) {
    if (node.matrix || node.rotation || node.scale || node.translation) fault(`${node.name} is moved, though its transform should be applied`);
    if (node.mesh === undefined) continue;
    for (const { attributes, indices, material, mode = 4 } of json.meshes[node.mesh].primitives) {
      if (mode !== 4) fault(`${node.name} is not made of triangles`);
      if (material === undefined) fault(`${node.name} has a part without a material`);
      const points = read(attributes.POSITION), normals = read(attributes.NORMAL), order = read(indices).flat();
      for (const colour of read(attributes.COLOR_0)) if (!colour.every((c) => c >= 0 && c <= 1)) fault(`${node.name} has a colour out of range`);
      vertices += points.length;
      triangles += order.length / 3;
      parts[node.name] = (parts[node.name] ?? 0) + order.length / 3;
      for (const p of points) p.forEach((n, axis) => { low[axis] = Math.min(low[axis], n); high[axis] = Math.max(high[axis], n); });
      if (points.flat().some((n) => !Number.isFinite(n))) fault(`${node.name} has a point that is not a number`);
      if (normals.some((n) => Math.abs(Math.hypot(...n) - 1) > 0.01)) fault(`${node.name} has a normal that is not of length 1`);
      for (let i = 0; i < order.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => points[order[i + k]]), u = b.map((n, k) => n - a[k]), v = c.map((n, k) => n - a[k]);
        const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        if (Math.hypot(...face) < 1e-10) slivers++;
        const mean = [0, 1, 2].map((k) => normals[order[i]][k] + normals[order[i + 1]][k] + normals[order[i + 2]][k]);
        if (face[0] * mean[0] + face[1] * mean[1] + face[2] * mean[2] < -1e-9) backwards++;
      }
    }
  }
  if (Math.abs(low[1]) > 0.002) fault(`its base is at y = ${low[1].toFixed(4)}, not 0`);
  if (backwards) fault(`${backwards} triangles face away from their normals`);
  const materials = json.materials.map(({ name }) => name), box = low.map((n, k) => `${n.toFixed(3)}..${high[k].toFixed(3)}`);
  return {
    triangles, vertices, materials, parts, low, high, faults,
    row: { bytes: file.length, triangles, vertices, slivers, nodes: json.nodes.length > 3 ? `${json.nodes.length} pieces` : json.nodes.map(({ name }) => name).join("+"), materials: materials.length, images: json.images?.length ?? 0,
      x: box[0], y: box[1], z: box[2], sha256: createHash("sha256").update(file).digest("hex").slice(0, 12), faults: faults.join("; ") || "none" },
  };
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const home = join(dirname(fileURLToPath(import.meta.url)), "../../web/assets");
  const files = process.argv.length > 2 ? process.argv.slice(2) : readdirSync(home).filter((name) => name.endsWith(".glb")).map((name) => join(home, name));
  const seen = Object.fromEntries(files.map((file) => [file.split(/[\\/]/).at(-1), inspect(file)]));
  console.table(Object.fromEntries(Object.entries(seen).map(([name, { row, faults }]) => [name, row ?? { faults: faults.join("; ") }])));
  for (const [name, { parts = {} }] of Object.entries(seen)) if (Object.keys(parts).length > 3) console.log(name, parts);
  if (Object.values(seen).some(({ faults }) => faults.length)) process.exitCode = 1;
}
