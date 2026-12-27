// Rough stone for the two island kits: every number comes from its place, so that a rebuild gives the same rock.
import { loft } from "./kit.js";

export const chance = (...n) => { const x = Math.sin(n.reduce((sum, v, i) => sum + v * (12.9898 + i * 65.137), 4.1)) * 43758.5453; return x - Math.floor(x); };

/** A square with its corners cut, as points round it: `steps` along each side. */
export const squareRing = (half, z, steps, wobble = 0, seed = 0) => Array.from({ length: steps * 4 }, (_, i) => {
  const side = Math.floor(i / steps), t = (i % steps) / steps * 2 - 1, [x, y] = [[t, -1], [1, t], [-t, 1], [-1, -t]][side];
  const push = 1 + (chance(i, seed, z) - 0.5) * wobble;
  return [x * half * push, y * half * push, z + (wobble ? (chance(i, seed + 7, z) - 0.5) * wobble * 0.14 : 0)];
});

/** Rock that hangs from a flat top: rings of [half width, height, roughness], from the bottom up. The bottom comes to a point. */
export const crag = (rings, made, { steps = 2, seed = 1, crease = 12 } = {}) => loft(rings.map(([half, z, rough]) => squareRing(half, z, steps, rough, seed)), made, { around: true, crease });
