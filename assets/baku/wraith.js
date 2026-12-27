// The Glass Wraith: a hooded figure of cut crystal that hangs over the floor. It faces +y. Its shell is drawn as clear glass, so
// the glowing heart is a node of its own, which is drawn first and shines through. Materials named "crystal" get cut-glass light.
import { around, clamp, curve, deliver, finish, lathe, loft, material, mix, occlude, place, reset, together, tube } from "./lib/kit.js";

await reset(params);
const cloak = material("Deep crystal", "#3fb2dc", { rough: 0.12, glow: 0.02 });
const pale = material("Pale crystal", "#a9ecfa", { rough: 0.1, glow: 0.1 });
const frost = material("Frost crystal", "#d9f8ff", { rough: 0.1, glow: 0.24 });
const silver = material("Silver", "#d5dfef", { metal: 1, rough: 0.24 });
const heart = material("Heart", "#7fe9ff", { rough: 0.3, glow: 3.2 });
const eyes = material("Eyes", "#e9fdff", { rough: 0.3, glow: 4 });

const TURN = Math.PI * 2;
const out = (angle, r, z) => [Math.sin(angle) * r, Math.cos(angle) * r, z]; // By an angle from the front.
/** A cut shard with four or five flat sides, its widest place `at` along the way up. */
const shard = (wide, high, made, { sides = 4, at = 0.35 } = {}) => lathe([[0, 0], [wide, high * at], [wide * 0.72, high * 0.7], [0, high]], made, { sides, crease: 5 });

// The robe: a slender bell in ten hard facets, open in front, that breaks into long points at the hem and sweeps behind.
const FACETS = 20;
const WIDE = [[0, 0.158], [0.12, 0.15], [0.35, 0.104], [0.6, 0.082], [0.82, 0.094], [1, 0.05]];
const robeAt = (j, t, lift = 0) => {
  const angle = mix(0.34, TURN - 0.34, j / FACETS), back = clamp(-Math.cos(angle)), ridge = j % 2 ? 1 : 0.86;
  const drop = t < 0.05 ? (j % 2 ? 0 : 0.085) - back * 0.05 : 0;
  const [x, y, z] = out(angle, (curve(WIDE, t) + lift) * ridge * (1 + 0.24 * back * (1 - t) ** 2), mix(0.1, 0.5, t) + drop);
  return [x, y - 0.075 * back * (1 - t) ** 2, z];
};
const robe = [
  loft([0, 0.12, 0.35, 0.6, 0.82, 1].map((t) => Array.from({ length: FACETS + 1 }, (_, j) => robeAt(j, t))), cloak, { thick: 0.01, offset: -1, crease: 5 }),
];

// Ribbons of the cloak: each a folded blade that peels off the shoulders, floats out and tapers to a point.
const ribbon = (angle, long, wide, rise, made, sway = 0) => {
  const rows = Array.from({ length: 8 }, (_, i) => {
    const t = i / 7, r = 0.075 + 0.06 * Math.sin(t * 2.2) + long * t ** 1.6, z = 0.47 - 0.4 * t + rise * t ** 2.4 + 0.02 * Math.sin(t * 7), half = wide * Math.sin(Math.PI * (0.16 + 0.84 * t)) + 0.0015;
    const turned = angle + sway * t * t, side = [Math.cos(turned), -Math.sin(turned)], [x, y] = out(turned, r, 0);
    return [-1, 0, 1].map((k) => [x + side[0] * half * k, y + side[1] * half * k, z + (k ? 0 : 0.02 * (1 - t * 0.5))]);
  });
  return loft(rows, made, { thick: 0.007, offset: 0, crease: 5 });
};
const ribbons = [
  ribbon(Math.PI - 0.32, 0.2, 0.05, 0.15, pale, 0.22), ribbon(Math.PI + 0.32, 0.23, 0.05, 0.1, pale, -0.25),
  ribbon(Math.PI, 0.13, 0.055, 0.03, frost), ribbon(1.72, 0.1, 0.044, 0.02, pale, 0.35), ribbon(-1.72, 0.1, 0.044, 0.05, pale, -0.35),
  ribbon(Math.PI - 0.62, 0.11, 0.032, 0.3, cloak, 0.3), ribbon(Math.PI + 0.62, 0.12, 0.032, 0.26, cloak, -0.3),
  ribbon(2.35, 0.17, 0.036, 0.22, frost, 0.2), ribbon(-2.35, 0.15, 0.036, 0.17, frost, -0.2),
];

// Shards that hang free below the hem.
const drops = around(11, (i) => place(shard(0.02 + 0.006 * (i % 2), 0.12 + 0.035 * (i % 3), i % 2 ? pale : cloak, { at: 0.68 }), { at: [0, 0.075 + 0.018 * (i % 2), 0.012 * (i % 3)] }), 0.3);

// Winged shoulders, and a silver collar with a clasp.
const shoulders = [-1, 1].flatMap((side) => [
  place(shard(0.044, 0.19, pale), { at: [side * 0.052, -0.004, 0.44], turn: [0.1, side * 1.12, 0] }),
  place(shard(0.032, 0.15, frost), { at: [side * 0.052, -0.022, 0.452], turn: [0.34, side * 0.8, 0] }),
]);
const collar = [
  lathe([[0.05, 0.474], [0.082, 0.486], [0.078, 0.504], [0.05, 0.508]], silver, { sides: 10, crease: 20 }),
  place(shard(0.018, 0.05, silver, { at: 0.5 }), { at: [0, 0.074, 0.462] }),
];

// The hood: a prism with a sharp brow, hollow in front, where there is only light.
const HOOD = 10, hoodAt = (j, t) => {
  const angle = mix(0.62 - 0.36 * t, TURN - 0.62 + 0.36 * t, j / HOOD), front = clamp(Math.cos(angle));
  const [x, y, z] = out(angle, curve([[0, 0.062], [0.35, 0.088], [0.7, 0.07], [1, 0.012]], t) * (j % 2 ? 1 : 0.93), mix(0.495, 0.69, t));
  return [x * 0.92, y + 0.034 * front * t + 0.012, z + 0.012 * front];
};
const hood = loft([0, 0.35, 0.7, 1].map((t) => Array.from({ length: HOOD + 1 }, (_, j) => hoodAt(j, t))), cloak, { thick: 0.009, offset: -1, crease: 5 });
// The crest: seven blades in a fan, swept back, the middle one tallest. No hat could be taken for it.
const crest = [-3, -2, -1, 0, 1, 2, 3].map((k) => place(shard(0.019 - Math.abs(k) * 0.0015, 0.235 - 0.042 * Math.abs(k), Math.abs(k) % 2 ? pale : frost, { at: 0.28 }),
  { at: [k * 0.021, -0.014 - Math.abs(k) * 0.006, 0.655 - Math.abs(k) * 0.014], turn: [0.32, k * 0.3, 0] }));

// Hands held out below a drifting spark, on sleeves that taper to nothing.
const arms = [-1, 1].map((side) => [
  loft([[0.07, 0.02, 0.43, 0.036], [0.108, 0.09, 0.372, 0.034], [0.072, 0.158, 0.352, 0.026], [0.04, 0.182, 0.36, 0.004]].map(([x, y, z, r]) =>
    Array.from({ length: 6 }, (_, j) => [side * x + Math.cos((j / 6) * TURN) * r, y, z + Math.sin((j / 6) * TURN) * r * 1.25 - r * 0.3])), pale, { around: true, crease: 5 }),
  tube([[side * 0.108, 0.088, 0.345], [side * 0.12, 0.07, 0.27], [side * 0.112, 0.045, 0.205]], [0.022, 0.014, 0.001], cloak, { fine: 0, crease: 5 }),
]);

const body = finish("body", [robe, drops, shoulders, collar, hood, crest]);
const armsNode = finish("arms", [arms]);
const ribbonsNode = finish("ribbons", [ribbons]);
const core = finish("core", [
  // A tall flame of light in the breast, the two eyes, and the spark between its hands.
  place(shard(0.036, 0.25, heart, { sides: 8, at: 0.55 }), { at: [0, 0.004, 0.2] }),
  [-1, 1].map((side) => place(lathe([[0, -0.011], [0.0105, 0], [0, 0.011]], eyes, { sides: 6, crease: 5 }), { at: [side * 0.026, 0.079, 0.588], turn: [0, side * 0.35, 0], size: [1.5, 0.8, 0.8] })),
  place(shard(0.026, 0.088, eyes, { sides: 6, at: 0.45 }), { at: [0, 0.186, 0.372] }),
  around(3, (i) => place(shard(0.006, 0.026, heart, { at: 0.5 }), { at: [0, 0.046, 0.385 + i * 0.018] })).map((ob) => together([ob], { at: [0, 0.186, 0] })),
]);
occlude([body, armsNode, ribbonsNode], { strength: 0.55, table: false, gradient: true });
occlude([core], { rays: 1, strength: 0, gradient: false });
return await deliver([body, armsNode, ribbonsNode, core], { ...params, triangles: 3000, look: [0, 0, 0.45], far: 2.2 });
