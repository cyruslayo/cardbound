// Every solid on the table, built from code: no model files. Shapes are drawn as outlines on the table (x, z)
// and raised, or as profiles (radius, height) turned on a lathe.
//
// A card face is modelled lying flat with its paper at height 0, its middle at 0,0 and its rooms one unit apart.

import { identity, multiply, translate, turn, scale, roll, nod } from "./gl_math.js";

// Codes from core/level.blood.
export const SIZE = 5, EDGE_BYTES = 200;
export const OPEN = 0, WALL = 1, SKY_GATE = 2, GILDED_DOOR = 3, AMBER = 4, MOON = 5, BRIDGE = 6, WINDOW = 7, UMBRA_DOOR = 8;
export const START = 1, EXIT = 2, SPIN_CW = 3, SPIN_CCW = 4, PINHOLE = 5, PLATE = 6, KEY = 7, MIST = 8, SHADOW_SEAL = 9,
  MIRROR_SLASH = 10, MIRROR_BACK = 11, WATER = 12, PORTAL_A = 13, PORTAL_B = 14;

// Surfaces, matching gl_shaders.js.
export const PLAIN = 0, PAPER = 1, SLATE = 2, METAL = 3, WOOD = 4, GLASS = 5, SHAFT = 6, CRYSTAL = 7;

export const HALF = 200 / 72, BOARD = 2.5, THICK = 0.1;
/** Where a creased card folds, from its middle. */
export const CREASE = 0.5;
const FLAP_TIP = BOARD + 0.085;
const NOTCH = { inset: 1 / 6, floor: BOARD - 0.11 };
export const WALL_HIGH = 0.24;
const WALL_HALF = 0.055;
/** The radius of a Pinhole's opening, and how far below the paper the world under it lies. */
export const HOLE = 0.36, DEEP = 0.44;

/** How far below the paper a canal's bed and its water lie, and how high its stone rim stands. A card has a basin on
 * either side in the same place at worst, so a bed is less than half the paper's thickness down. */
export const BED = 0.045, WATERLINE = 0.03;
const KERB = { wide: 0.085, high: 0.034 };

/** Floats for each corner: position, normal, place on the face, colour, surface, glow. */
export const STRIDE = 13;

const colours = new Map();
/** "#rrggbb" as linear light. */
export function linear(hex) {
  if (!colours.has(hex)) {
    colours.set(hex, [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2));
  }
  return colours.get(hex);
}

const FRONT = { wall: "#3a2517", etch: "#7d4a20", stitch: "#c98a1d" };
const BACK = { wall: "#e2b452", etch: "#d8ab5c", stitch: "#ffd45e" };

const area = (points) => points.reduce((sum, [x, y], i) => {
  const [nextX, nextY] = points[(i + 1) % points.length];
  return sum + x * nextY - nextX * y;
}, 0) / 2;

/** Cuts a simple outline into triangles, one ear at a time. Expects a positive `area`. */
function triangulate(points) {
  const left = points.map((_, i) => i), triangles = [];
  const side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  while (left.length > 3) {
    const at = left.findIndex((_, i) => {
      const a = points[left.at(i - 1)], b = points[left[i]], c = points[left[(i + 1) % left.length]];
      if (side(a, b, c) <= 1e-9) return false;
      return left.every((k) => {
        const p = points[k];
        return p === a || p === b || p === c || side(a, b, p) < 0 || side(b, c, p) < 0 || side(c, a, p) < 0;
      });
    });
    const ear = Math.max(at, 0); // Only corners along a straight line are left.
    triangles.push([left.at(ear - 1), left[ear], left[(ear + 1) % left.length]]);
    left.splice(ear, 1);
  }
  triangles.push(left);
  return triangles;
}

/** Collects triangles. Set `colour`, `surface`, `glow` or `matrix` and they apply to whatever comes next. */
export class Builder {
  floats = [];
  matrix = identity();
  colour = [1, 1, 1];
  surface = PLAIN;
  glow = 0;

  paint(hex, surface = PLAIN, glow = 0) {
    this.colour = linear(hex);
    this.surface = surface;
    this.glow = glow;
    return this;
  }

  /** Draws something moved, turned or mirrored by `matrix`. */
  at(matrix, draw) {
    const before = this.matrix;
    this.matrix = multiply(before, matrix);
    draw();
    this.matrix = before;
    return this;
  }

  corner([x, y, z], [nx, ny, nz], [u, v] = [x, z]) {
    const m = this.matrix;
    this.floats.push(
      m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14],
      m[0] * nx + m[4] * ny + m[8] * nz, m[1] * nx + m[5] * ny + m[9] * nz, m[2] * nx + m[6] * ny + m[10] * nz,
      u, v, ...this.colour, this.surface, this.glow,
    );
  }

  quad(points, normals) {
    for (const i of [0, 1, 2, 0, 2, 3]) this.corner(points[i], normals[i] ?? normals[0]);
  }

  /** Raises an outline from `low` to `high`, with a bevel round the top, and round the bottom too if asked. */
  raise(outline, low, high, { bevel = 0, under = false, cap = true } = {}) {
    const points = area(outline) < 0 ? [...outline].reverse() : outline, count = points.length;
    // With x right and z down the page, a positive outline runs clockwise on the table.
    const outward = points.map(([x, z], i) => {
      const [nextX, nextZ] = points[(i + 1) % count], length = Math.hypot(nextX - x, nextZ - z) || 1;
      return [(nextZ - z) / length, (x - nextX) / length];
    });
    const inner = points.map(([x, z], i) => {
      const a = outward[(i + count - 1) % count], b = outward[i], stretch = Math.max(1 + a[0] * b[0] + a[1] * b[1], 0.4);
      return [x - ((a[0] + b[0]) / stretch) * bevel, z - ((a[1] + b[1]) / stretch) * bevel];
    });
    const top = high - bevel, bottom = under ? low + bevel : low, slope = Math.SQRT1_2;
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count, [ax, az] = points[i], [bx, bz] = points[j], [nx, nz] = outward[i];
      this.quad([[ax, bottom, az], [bx, bottom, bz], [bx, top, bz], [ax, top, az]], [[nx, 0, nz]]);
      if (!bevel) continue;
      const [cx, cz] = inner[i], [dx, dz] = inner[j];
      this.quad([[ax, top, az], [bx, top, bz], [dx, high, dz], [cx, high, cz]], [[nx * slope, slope, nz * slope]]);
      if (under) this.quad([[ax, bottom, az], [bx, bottom, bz], [dx, low, dz], [cx, low, cz]], [[nx * slope, -slope, nz * slope]]);
    }
    if (cap) this.sheet(inner, high);
    return this;
  }

  /** A flat outline. Facing down, its places are those of the card's other side. */
  sheet(outline, y, down = false) {
    const points = area(outline) < 0 ? [...outline].reverse() : outline;
    for (const triangle of triangulate(points)) {
      for (const i of triangle) {
        const [x, z] = points[i];
        this.corner([x, y, z], [0, down ? -1 : 1, 0], [down ? -x : x, z]);
      }
    }
    return this;
  }

  box(x0, x1, low, high, z0, z1, bevel = 0) {
    return this.raise([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], low, high, { bevel });
  }

  /** Turns a profile of [radius, height] points, from the bottom up, into a solid. `flat` keeps its edges sharp. */
  lathe(profile, sides = 24, flat = false) {
    const slopes = profile.slice(1).map(([r, y], i) => {
      const dr = r - profile[i][0], dy = y - profile[i][1], length = Math.hypot(dr, dy) || 1;
      return [dy / length, -dr / length];
    });
    const blend = (i) => {
      const a = slopes[Math.max(i - 1, 0)], b = slopes[Math.min(i, slopes.length - 1)];
      const length = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
      return [(a[0] + b[0]) / length, (a[1] + b[1]) / length];
    };
    const point = (r, y, turn) => [Math.cos(turn) * r, y, Math.sin(turn) * r];
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2, b = ((s + 1) / sides) * Math.PI * 2;
      for (let i = 0; i + 1 < profile.length; i++) {
        const low = flat ? slopes[i] : blend(i), high = flat ? slopes[i] : blend(i + 1);
        this.quad(
          [point(...profile[i], a), point(...profile[i], b), point(...profile[i + 1], b), point(...profile[i + 1], a)],
          [point(...low, a), point(...low, b), point(...high, b), point(...high, a)],
        );
      }
    }
    return this;
  }

  ring(inner, outer, low, high, sides = 32) {
    const bevel = Math.min((high - low) / 2, (outer - inner) / 4);
    return this.lathe([[outer, low], [outer, high - bevel], [outer - bevel, high], [inner + bevel, high], [inner, high - bevel], [inner, low]], sides, true);
  }

  disc(radius, y, sides = 32) {
    return this.lathe([[radius, y], [0, y]], sides, true);
  }
}

// ---- Outlines ----

const mirror = (outline) => outline.map(([x, z]) => [-x, z]);
const octagon = (radius) => Array.from({ length: 8 }, (_, i) => {
  const angle = ((i + 0.5) * Math.PI) / 4;
  return [Math.cos(angle) * radius, Math.sin(angle) * radius];
});
const diamond = (radius) => [[0, -radius], [radius, 0], [0, radius], [-radius, 0]];
const CROWN = [[-0.19, 0.12], [-0.22, -0.1], [-0.1, 0], [0, -0.18], [0.1, 0], [0.22, -0.1], [0.19, 0.12]];
const CHEVRON = [[-0.2, 0.1], [0, -0.13], [0.2, 0.1], [0.2, 0.21], [0, -0.01], [-0.2, 0.21]];

function arcPoints(x, z, radius, from, to, steps = 6) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = from + ((to - from) * i) / steps;
    return [x + Math.cos(angle) * radius, z + Math.sin(angle) * radius];
  });
}

export function roundedBox(halfX, halfZ, radius) {
  const x = halfX - radius, z = halfZ - radius, quarter = Math.PI / 2;
  return [
    ...arcPoints(x, -z, radius, -quarter, 0), ...arcPoints(x, z, radius, 0, quarter),
    ...arcPoints(-x, z, radius, quarter, 2 * quarter), ...arcPoints(-x, -z, radius, 2 * quarter, 3 * quarter),
  ];
}

/** Which rows are cut open at the flap's tip. The cuts are described on the back, at either border. */
export const notches = (layout) => Array.from({ length: SIZE }, (_, row) => {
  const room = (SIZE + row) * SIZE, solid = (edge) => edge === WALL || edge === WINDOW;
  return !solid(layout[(room + SIZE - 1) * 4 + 1]) || !solid(layout[room * 4 + 3]);
});

/** The flap, on the right. Its tip steps in at every notch, and it has a tab to pull it by. */
function flapOutline(cuts) {
  const tab = (CREASE + FLAP_TIP) / 2, points = [
    [CREASE, -HALF], [tab - 0.42, -HALF], [tab - 0.3, -HALF - 0.14], [tab + 0.3, -HALF - 0.14], [tab + 0.42, -HALF],
    ...arcPoints(FLAP_TIP - 0.14, -HALF + 0.14, 0.14, -Math.PI / 2, 0, 4),
  ];
  cuts.forEach((cut, row) => {
    if (!cut) return;
    const top = row - BOARD + NOTCH.inset, bottom = top + 1 - 2 * NOTCH.inset;
    points.push([FLAP_TIP, top], [NOTCH.floor, top + 0.055], [NOTCH.floor, bottom - 0.055], [FLAP_TIP, bottom]);
  });
  return [...points, ...arcPoints(FLAP_TIP - 0.14, HALF - 0.14, 0.14, 0, Math.PI / 2, 4), [CREASE, HALF]];
}

const restOutline = () => [
  [CREASE, HALF], ...arcPoints(-HALF + 0.27, HALF - 0.27, 0.27, Math.PI / 2, Math.PI),
  ...arcPoints(-HALF + 0.27, -HALF + 0.27, 0.27, Math.PI, 1.5 * Math.PI), [CREASE, -HALF],
];

// ---- Cards ----

/** A sheet of thick card stock, its middle at height 0: parchment on top, slate beneath. */
function buildSlab(outline, basins = [[], []]) {
  const b = new Builder(), half = THICK / 2, bevel = 0.022;
  b.paint("#b99a63").raise(outline, -half, half, { bevel, under: true, cap: false });
  const points = area(outline) < 0 ? [...outline].reverse() : outline;
  // The caps reach the outline's very edge and sit a hair inside the bevel, so there is no seam.
  b.paint("#f8eeda", PAPER);
  sheetAround(b, inset(points, bevel), half, basins[0]);
  b.paint("#30363e", SLATE);
  sheetAround(b, inset(points, bevel), -half, basins[1], true);
  return b;
}

/** The corners [x, z] of every canal on one side of a card, as that side sees them. */
function basinsOf(layout, face) {
  const found = [];
  for (let i = 0; i < SIZE * SIZE; i++) if (layout[EDGE_BYTES + face * SIZE * SIZE + i] === WATER) found.push([(i % SIZE) - BOARD, Math.floor(i / SIZE) - BOARD]);
  return found;
}

/** The part of a convex outline on one side of a line: where `axis` is less than `at`, or more if `way` is -1. */
function clip(points, axis, at, way) {
  const out = [], depth = (p) => (at - p[axis]) * way;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length], a = depth(p), b = depth(q);
    if (a >= 0) out.push(p);
    if ((a > 0 && b < 0) || (a < 0 && b > 0)) out.push(p.map((n, k) => (k === axis ? at : n + ((q[k] - n) * a) / (a - b))));
  });
  return out;
}

/** A flat outline with square holes, a room wide, where canals are sunk into it. */
function sheetAround(b, outline, y, basins, down = false) {
  if (!basins.length) return b.sheet(outline, y, down);
  const points = area(outline) < 0 ? [...outline].reverse() : outline;
  let pieces = triangulate(points).map((triangle) => triangle.map((i) => points[i]));
  for (const [left, z] of basins) {
    const x = down ? -left - 1 : left;
    pieces = pieces.flatMap((piece) => {
      const kept = [], keep = (part) => part.length > 2 && Math.abs(area(part)) > 1e-7 && kept.push(part);
      keep(clip(piece, 0, x, 1));
      keep(clip(piece, 0, x + 1, -1));
      const middle = clip(clip(piece, 0, x, -1), 0, x + 1, 1);
      if (middle.length > 2) {
        keep(clip(middle, 1, z, 1));
        keep(clip(middle, 1, z + 1, -1));
      }
      return kept;
    });
  }
  for (const piece of pieces) {
    for (let i = 1; i + 1 < piece.length; i++) {
      for (const [x, z] of [piece[0], piece[i], piece[i + 1]]) b.corner([x, y, z], [0, down ? -1 : 1, 0], [down ? -x : x, z]);
    }
  }
  return b;
}

function inset(points, by) {
  const count = points.length;
  const outward = points.map(([x, z], i) => {
    const [nextX, nextZ] = points[(i + 1) % count], length = Math.hypot(nextX - x, nextZ - z) || 1;
    return [(nextZ - z) / length, (x - nextX) / length];
  });
  return points.map(([x, z], i) => {
    const a = outward[(i + count - 1) % count], b = outward[i], stretch = Math.max(1 + a[0] * b[0] + a[1] * b[1], 0.4);
    return [x - ((a[0] + b[0]) / stretch) * by, z - ((a[1] + b[1]) / stretch) * by];
  });
}

const wallAcross = (b, x0, x1, z) => b.box(x0, x1, 0, WALL_HIGH, z - WALL_HALF, z + WALL_HALF, 0.024);
/** Half the width of the gap that a Lantern Window leaves in the border. */
const SLIT = 0.3;
const wallDown = (b, x, z0, z1) => b.box(x - WALL_HALF, x + WALL_HALF, 0, WALL_HIGH, z0, z1, 0.024);

/** The way out of a room, as a matrix: the middle of that edge, with the way through towards -z. */
export const edgeMatrix = (col, row, dir) => multiply(translate(col - 2, 0, row - 2), turn((dir * Math.PI) / 2), translate(0, 0, -0.5));

/**
 * One side of a card. `still` holds walls and floor features that never change, in up to three groups:
 * `open`, `flap`, and on the front of a creased card `buried`, which is what the flap comes to lie on.
 * `moving` lists the gates, inks, plates and so on, each with its group. `below` is a face as seen through a Pinhole
 * or a Looking-Glass Portal, and `within` says which rooms to build, for a view of only a few.
 */
function buildFace(layout, face, crease, below = false, within = () => true) {
  const look = face === 1 ? BACK : FRONT;
  const groups = { open: new Builder(), buried: new Builder(), flap: new Builder() }, moving = [];
  const water = { open: new Builder(), buried: new Builder(), flap: new Builder() };
  const cuts = crease ? notches(layout) : [];
  const side = crease ? ((crease === 1) === (face === 0) ? -1 : 1) : 0; // Which side of this face folds.
  const groupOf = (col) => {
    if (!crease) return "open";
    if (side * (col - 2) > 0) return "flap";
    return face === 0 && side * (col - 2) > -2 ? "buried" : "open";
  };
  const edge = (col, row, dir) => layout[((face * SIZE + row) * SIZE + col) * 4 + dir];
  const tileAt = (col, row) => layout[EDGE_BYTES + (face * SIZE + row) * SIZE + col];
  for (const b of Object.values(groups)) b.paint(look.wall, face === 1 ? METAL : PLAIN);

  // Walls run a little past their ends to fill the corners, but never over the crease.
  const reach = (x, way) => (crease && Math.abs(x - side * CREASE) < 0.01 ? x : x + way * WALL_HALF);
  const across = (col, z) => wallAcross(groups[groupOf(col)], reach(col - BOARD, -1), reach(col + 1 - BOARD, 1), z);
  for (let row = 0; row < SIZE; row++) {
    for (let col = 0; col < SIZE; col++) {
      if (row > 0 && (within(col, row) || within(col, row - 1)) && edge(col, row, 0) === WALL && edge(col, row - 1, 2) === WALL) across(col, row - BOARD);
      if (col === 0 || !(within(col, row) || within(col - 1, row)) || edge(col, row, 3) !== WALL || edge(col - 1, row, 1) !== WALL) continue;
      const x = col - BOARD, z = row - BOARD, seam = crease && face === 0 && Math.abs(x + side * 1.5) < 0.01;
      // A wall on the crease stays with the rest of the card.
      const group = groups[crease && Math.abs(x - side * CREASE) < 0.01 ? (face === 0 ? "buried" : "open")
        : groupOf(side < 0 || !crease ? col - 1 : col)];
      if (seam && cuts[row]) {
        // Where the flap is notched, this wall is still seen between the two sheets.
        const gap = NOTCH.inset + 0.04;
        wallDown(groups.open, x, z + gap, z + 1 - gap);
        wallDown(groups.buried, x, z - WALL_HALF, z + gap);
        wallDown(groups.buried, x, z + 1 - gap, z + 1 + WALL_HALF);
      } else wallDown(seam ? groups.buried : group, x, z - WALL_HALF, z + 1 + WALL_HALF);
    }
  }
  // The border.
  for (let i = 0; i < SIZE; i++) {
    for (let dir = 0; dir < 4; dir++) {
      const [col, row] = [[i, 0], [SIZE - 1, i], [i, SIZE - 1], [0, i]][dir];
      if (edge(col, row, dir) === BRIDGE || !within(col, row)) continue;
      if (edge(col, row, dir) === WINDOW) {
        // Two stubs of wall. The window itself is a part, because its glass lights up.
        const b = groups[groupOf(col)], x = col - 2, z = row - 2;
        if (dir % 2 === 0) {
          const at = dir ? BOARD : -BOARD;
          wallAcross(b, reach(x - 0.5, -1), x - SLIT, at);
          wallAcross(b, x + SLIT, reach(x + 0.5, 1), at);
        } else {
          const at = dir === 1 ? BOARD : -BOARD;
          wallDown(b, at, z - 0.5 - WALL_HALF, z - SLIT);
          wallDown(b, at, z + SLIT, z + 0.5 + WALL_HALF);
        }
        continue;
      }
      if (dir % 2 === 0) {
        across(col, dir ? BOARD : -BOARD);
        continue;
      }
      const way = dir === 1 ? 1 : -1, x = way * BOARD, z = row - BOARD, b = groups[groupOf(col)];
      if (!crease || way !== side || !cuts[row]) wallDown(b, x, z - WALL_HALF, z + 1 + WALL_HALF);
      else {
        // The flap's tip is cut here. On the back the way out is open; on the front the wall bends round the cut.
        const end = NOTCH.inset - 0.07;
        wallDown(b, x, z - WALL_HALF, z + end);
        wallDown(b, x, z + 1 - end, z + 1 + WALL_HALF);
        if (face === 0) {
          const back = side * (NOTCH.floor - 0.09);
          wallDown(b, back, z + end - WALL_HALF, z + 1 - end + WALL_HALF);
          for (const at of [z + end, z + 1 - end]) wallAcross(b, Math.min(back, x), Math.max(back, x), at);
        }
      }
    }
  }

  // Canals: water, and a stone rim on each side where the canal ends.
  const shoresOf = (col, row) => [0, 1, 2, 3].map((dir) => {
    const [c, r] = [col + [0, 1, 0, -1][dir], row + [-1, 0, 1, 0][dir]];
    const beyond = c >= 0 && c < SIZE && r >= 0 && r < SIZE;
    // A cut at the flap's tip may lead on into more water.
    if (!beyond) return crease && dir % 2 && edge(col, row, dir) !== WALL && face === 1 ? 0 : 1;
    return tileAt(c, r) !== WATER || edge(col, row, dir) === WALL && edge(c, r, (dir + 2) % 4) === WALL ? 1 : 0;
  });
  for (let row = 0; row < SIZE; row++) {
    for (let col = 0; col < SIZE; col++) {
      if (tileAt(col, row) !== WATER || !within(col, row)) continue;
      const group = groupOf(col), x = col - 2, z = row - 2, shore = shoresOf(col, row);
      // Where two sides are open, a shore of the next room may still end in the corner between them.
      let corners = 0;
      for (let dir = 0; dir < 4; dir++) {
        const next = (dir + 1) % 4, step = (d) => [col + [0, 1, 0, -1][d], row + [-1, 0, 1, 0][d]];
        const beside = (d, way) => { const [c, r] = step(d); return c >= 0 && c < SIZE && r >= 0 && r < SIZE && shoresOf(c, r)[way]; };
        if (!shore[dir] && !shore[next] && (beside(dir, next) || beside(next, dir))) corners |= 1 << dir;
      }
      // A sheet of water says which of its sides and corners are shores, and which room it is.
      const sheet = water[group];
      sheet.colour = shore.slice(0, 3);
      sheet.glow = shore[3];
      sheet.surface = row * SIZE + col + corners * 32;
      for (const [u, v] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) sheet.corner([x + u, -WATERLINE, z + v], [0, 1, 0], [u, v]);
      const b = groups[group];
      b.paint(face === 1 ? "#6f7a88" : "#b3a78d", PLAIN);
      shore.forEach((solid, dir) => {
        if (!solid) return;
        const long = 0.5, cut = [shore[(dir + 3) % 4], shore[(dir + 1) % 4]].map((next) => (next ? long - KERB.wide + 0.001 : long));
        b.at(multiply(translate(x, 0, z), turn((dir * Math.PI) / 2)), () => {
          // Long stones along the way, with the corners filled by the next side.
          b.raise([[-long, -0.5], [long, -0.5], [cut[1], -0.5 + KERB.wide], [-cut[0], -0.5 + KERB.wide]], -BED, KERB.high, { bevel: 0.014 });
        });
      });
    }
  }
  for (const b of Object.values(groups)) b.paint(look.wall, face === 1 ? METAL : PLAIN);

  // Gold thread round each cut.
  if (crease && face === 1) {
    const b = groups.flap.paint(look.stitch, METAL, 0.35), from = side * (NOTCH.floor - 0.075), to = side * (FLAP_TIP - 0.03);
    cuts.forEach((cut, row) => {
      if (!cut) return;
      const top = row - BOARD + NOTCH.inset - 0.04, bottom = row - BOARD + 1 - NOTCH.inset + 0.04;
      for (let z = top + 0.02; z < bottom - 0.05; z += 0.12) b.box(from - 0.018, from + 0.018, 0, 0.014, z, z + 0.075);
      for (const z of [top, bottom]) b.box(Math.min(from, to), Math.max(from, to), 0, 0.014, z - 0.018, z + 0.018);
    });
  }

  for (let row = 0; row < SIZE; row++) {
    for (let col = 0; col < SIZE; col++) {
      const tile = tileAt(col, row), group = groupOf(col), room = (face * SIZE + row) * SIZE + col, b = groups[group];
      const place = translate(col - 2, 0, row - 2), here = within(col, row);
      if (!here && !within(col + 1, row) && !within(col, row + 1)) continue;
      if (here) {
        if ([EXIT, PLATE, KEY, MIST, SHADOW_SEAL].includes(tile)) moving.push({ kind: "tile", tile, group, room, place });
        if (tile === PINHOLE) moving.push({ kind: "lid", group, room, place, single: !crease || col - 2 === -side * 2 });
        if (tile === MIRROR_SLASH || tile === MIRROR_BACK) b.at(multiply(place, turn(((tile === MIRROR_BACK ? 1 : -1) * Math.PI) / 4)), () => mirrorStrip(b));
        if (tile === START) b.paint(look.etch).at(place, () => compass(b));
        if (tile === SPIN_CW || tile === SPIN_CCW) b.paint(look.etch).at(multiply(place, scale(tile === SPIN_CCW ? -1 : 1, 1, 1)), () => swirl(b));
        if (tile === PINHOLE) b.at(place, () => (below ? b.paint("#d9a546", METAL).ring(0.2, 0.25, 0, 0.022, 28) : eyelet(b)));
        if (tile === PORTAL_A || tile === PORTAL_B) moving.push({ kind: "portal", tile, group, room, place });
      }
      for (let dir = 0; dir < 4; dir++) {
        const kind = edge(col, row, dir);
        if (kind === OPEN || kind === WALL) continue;
        if (!here && !within(col + [0, 1, 0, -1][dir], row + [-1, 0, 1, 0][dir])) continue;
        const rim = (dir === 3 && col === 0) || (dir === 1 && col === SIZE - 1);
        const inked = kind === AMBER || kind === MOON;
        // A door or an inked edge is listed by the rooms on both sides, and built once.
        if (kind !== SKY_GATE && kind !== BRIDGE && dir !== 1 && dir !== 2 && !rim) continue;
        // Edges across the crease, or where the flap comes to end, belong to the rest of the card.
        const x = dir % 2 ? col - 2 + (dir === 1 ? 0.5 : -0.5) : null;
        const onCrease = crease && x !== null && Math.abs(x - side * CREASE) < 0.01;
        const seam = crease && face === 0 && x !== null && Math.abs(x + side * 1.5) < 0.01;
        moving.push({
          kind: { [SKY_GATE]: "gate", [GILDED_DOOR]: "door", [AMBER]: "amber", [MOON]: "moon", [BRIDGE]: "bridge", [WINDOW]: "window", [UMBRA_DOOR]: "umbra" }[kind],
          group: onCrease ? (face === 0 ? "buried" : "open") : seam ? (cuts[row] ? "open" : "buried") : group,
          dir, place: edgeMatrix(col, row, dir),
          // Across a cut there is no paper, and only this much width.
          notch: (inked || kind === UMBRA_DOOR) && rim, seam: Boolean(seam && cuts[row]),
          bit: dir * SIZE + (dir % 2 ? row : col),
        });
      }
    }
  }
  return { still: groups, water, moving };
}

/**
 * The layout as it lies under the other side of the card: every room moves to column 4 - col, and its ways out to
 * the right and left change places. Moving the data, and not mirroring the picture, keeps every solid the right way out.
 */
export function layoutBelow(layout) {
  const out = new Uint8Array(layout.length);
  for (let room = 0; room < 2 * SIZE * SIZE; room++) {
    const to = roomBelow(room);
    for (let dir = 0; dir < 4; dir++) out[to * 4 + ((4 - dir) % 4)] = layout[room * 4 + dir];
    // Seen from the other side, a mirror leans the other way.
    const tile = layout[EDGE_BYTES + room];
    out[EDGE_BYTES + to] = tile === MIRROR_SLASH ? MIRROR_BACK : tile === MIRROR_BACK ? MIRROR_SLASH : tile;
  }
  return out;
}

/** The same place in the other numbering. Works both ways. */
export const roomBelow = (room) => room - (room % SIZE) + SIZE - 1 - (room % SIZE);

/**
 * What can be seen through the Pinholes of `face`, or null if it has none. It is placed by that face's own columns
 * and rows, with its floor at height 0 and the paper overhead at DEEP.
 */
function buildBelow(layout, face, crease) {
  const holes = [], other = 1 - face, side = crease ? ((crease === 1) === (face === 0) ? -1 : 1) : 0;
  for (let i = 0; i < SIZE * SIZE; i++) {
    if (layout[EDGE_BYTES + face * SIZE * SIZE + i] !== PINHOLE) continue;
    const x = (i % SIZE) - 2;
    // Folded, only the column that neither lies on the flap nor under it is a single sheet.
    holes.push({ x, z: Math.floor(i / SIZE) - 2, single: !crease || x === -side * 2 });
  }
  if (!holes.length) return null;
  const under = layoutBelow(layout), { still, water, moving } = buildFace(under, other, crease && 3 - crease, true);
  const b = still.open, z = HALF - 0.02;
  if (other === 0) b.paint("#f8eeda", PAPER);
  else b.paint("#47515e", SLATE);
  sheetAround(b, roundedBox(HALF, HALF, 0.05), 0, basinsOf(under, other));
  b.paint("#2a1b10");
  for (const way of [-1, 1]) {
    b.quad([[way * z, 0, -z], [way * z, 0, z], [way * z, DEEP, z], [way * z, DEEP, -z]], [[-way, 0, 0]]);
    b.quad([[-z, 0, way * z], [z, 0, way * z], [z, DEEP, way * z], [-z, DEEP, way * z]], [[0, 0, -way]]);
  }
  b.paint("#a5762c", SHAFT);
  for (const { x, z: row } of holes) {
    b.at(translate(x, DEEP, row), () => b.lathe([[HOLE, 0.055], [HOLE, -0.055], [HOLE - 0.012, -0.062], [HOLE - 0.012, -0.08]], 40, true));
  }
  // Folded over the front, the flap covers what was there.
  const lap = new Builder();
  if (crease && other === 0) lap.paint("#30363e", SLATE).box(...(side < 0 ? [-CREASE, 1.5] : [-1.5, CREASE]), 0, THICK + 0.03, -HALF, HALF);
  const near = ({ place }) => holes.some(({ x, z: row }) => Math.abs(place[12] - x) < 1.7 && Math.abs(place[14] - row) < 1.7);
  return {
    still, water, lap, holes,
    moving: moving.filter((thing) => thing.kind !== "lid" && near(thing)).map((thing) => ({ ...thing, room: roomBelow(thing.room) })),
    openings: buildOpenings(holes),
  };
}

/**
 * What can be seen through each Looking-Glass Portal, or null for a card without them: the room that its partner is in and
 * those round it, nine at most. It is placed by the face that the partner is on. If that is the other side of the card, the
 * rooms are those of `layoutBelow`, so that left and right are as they would be if one looked straight through the paper.
 */
function buildMirrors(layout) {
  const [a, b] = [PORTAL_A, PORTAL_B].map((tile) => portalIn(layout, tile));
  return a && b ? [buildView(layout, a, b, a.face !== b.face), buildView(layout, b, a, a.face !== b.face)] : null;
}

/** The room of a portal, or null if the card does not have it. */
function portalIn(layout, tile) {
  const room = layout.indexOf(tile, EDGE_BYTES) - EDGE_BYTES;
  return room < 0 ? null : { face: Math.floor(room / (SIZE * SIZE)), col: room % SIZE, row: Math.floor(room / SIZE) % SIZE };
}

/**
 * The same for portals on two cards of a spread, or null. `k` is the card of each. The view keeps the partner's own columns
 * and rows, and the scene turns it as that card lies. The sides of the hole come apart, as they belong to the other card.
 */
export function buildCrossViews(layouts) {
  const [a, b] = [PORTAL_A, PORTAL_B].map((tile) => layouts.map((layout, k) => ({ ...portalIn(layout, tile), k })).find(({ face }) => face !== undefined));
  if (!a || !b || a.k === b.k) return null;
  return [[a, b], [b, a]].map(([from, to]) => buildView(layouts[to.k], from, to, false, true));
}

/** The view from one portal to the rooms round another, which lie on the sheet of `layout`. */
function buildView(layout, from, to, through, apart = false) {
  const source = through ? layoutBelow(layout) : layout, col = through ? SIZE - 1 - to.col : to.col;
  const { still, water, moving } = buildFace(source, to.face, 0, true, (c, r) => Math.abs(c - col) < 2 && Math.abs(r - to.row) < 2);
  const x = col - 2, z = to.row - 2, edge = HALF - 0.02, b = still.open;
  const [left, right, top, bottom] = [Math.max(x - 1.5, -edge), Math.min(x + 1.5, edge), Math.max(z - 1.5, -edge), Math.min(z + 1.5, edge)];
  b.paint(...(to.face === 0 ? ["#f8eeda", PAPER] : ["#47515e", SLATE]));
  sheetAround(b, [[left, top], [right, top], [right, bottom], [left, bottom]], 0, basinsOf(source, to.face)
    .filter(([u, v]) => Math.abs(u + 0.5 - x) < 2 && Math.abs(v + 0.5 - z) < 2));
  b.paint("#1b1230");
  b.quad([[left, 0, top], [left, 0, bottom], [left, DEEP, bottom], [left, DEEP, top]], [[1, 0, 0]]);
  b.quad([[right, 0, top], [right, 0, bottom], [right, DEEP, bottom], [right, DEEP, top]], [[-1, 0, 0]]);
  b.quad([[left, 0, top], [right, 0, top], [right, DEEP, top], [left, DEEP, top]], [[0, 0, 1]]);
  b.quad([[left, 0, bottom], [right, 0, bottom], [right, DEEP, bottom], [left, DEEP, bottom]], [[0, 0, -1]]);
  // Straight sides through the paper, in the shape of the frame.
  const shaft = octagon(HOLE), at = [from.col - 2, from.row - 2], rim = apart ? new Builder() : null;
  (rim ?? b).paint("#7d5fc0", SHAFT).at(apart ? translate(at[0], 0, at[1]) : translate(x, DEEP, z), () => shaft.forEach(([ax, az], k) => {
    const [bx, bz] = shaft[(k + 1) % 8], angle = ((k + 1) * Math.PI) / 4;
    (rim ?? b).quad([[ax, 0.05, az], [bx, 0.05, bz], [bx, -0.07, bz], [ax, -0.07, az]], [[Math.cos(angle), 0, Math.sin(angle)]]);
  }));
  const opening = new Builder();
  shaft.forEach((out, k) => { for (const [ox, oz] of [[0, 0], out, shaft[(k + 1) % 8]]) opening.corner([at[0], 0.006, at[1]], [ox, 0, oz]); });
  return {
    from, to, through, x, z, at, still: b, water: water.open, opening, rim,
    moving: moving.map((thing) => (through && thing.room !== undefined ? { ...thing, room: roomBelow(thing.room) } : thing)),
  };
}

/** Every opening of one face as flat discs. A corner is its middle, and in place of a normal its way out from there. */
function buildOpenings(holes) {
  const b = new Builder(), sides = 40, rim = (i) => [Math.cos((i / sides) * 2 * Math.PI) * HOLE, 0, Math.sin((i / sides) * 2 * Math.PI) * HOLE];
  for (const { x, z, single } of holes) {
    b.surface = single ? 0 : 1; // Which of two amounts says how far it is open.
    for (let i = 0; i < sides; i++) for (const out of [[0, 0, 0], rim(i), rim(i + 1)]) b.corner([x, 0.006, z], out);
  }
  return b;
}

/** Everything about one card that is worked out once, when it is dealt. */
export function buildCard(layout, { crease = 0, pinned = false } = {}) {
  const side = crease === 1 ? -1 : 1, cuts = crease ? notches(layout) : [];
  const turnSide = (outline) => (side < 0 ? mirror(outline) : outline);
  const faces = [0, 1].map((face) => buildFace(layout, face, crease));
  const rest = crease ? turnSide(restOutline()) : roundedBox(HALF, HALF, 0.27);
  if (area(rest) < 0) rest.reverse();
  const basins = [0, 1].map((face) => basinsOf(layout, face)), slabs = { rest: buildSlab(rest, basins) };
  if (crease) {
    const flap = turnSide(flapOutline(cuts));
    if (area(flap) < 0) flap.reverse();
    slabs.flap = buildSlab(flap, basins);
  }
  if (pinned) {
    for (const { still } of faces) {
      for (const x of [-1, 1]) for (const z of [-1, 1]) still.open.at(translate(x * (HALF - 0.17), 0, z * (HALF - 0.17)), () => tack(still.open));
    }
  }
  const score = new Builder();
  if (crease) {
    // The same line on either side of the paper.
    score.paint("#2c1c10").box(-0.024, 0.024, 0, 0.006, -HALF, HALF);
    score.paint("#e8b545", METAL, 0.2);
    for (let z = -HALF + 0.03; z < HALF - 0.1; z += 0.21) score.box(-0.017, 0.017, 0, 0.012, z, z + 0.125);
  }
  return { slabs, faces, score, crease, side, below: [0, 1].map((face) => buildBelow(layout, face, crease)), mirrors: buildMirrors(layout) };
}

// ---- Floor features, embossed on the paper ----

function compass(b) {
  b.ring(0.235, 0.27, 0, 0.02);
  for (let i = 0; i < 4; i++) {
    b.at(turn((i * Math.PI) / 2), () => b.raise([[0, -0.36], [0.065, -0.06], [0, 0], [-0.065, -0.06]], 0, 0.03, { bevel: 0.01 }));
    b.at(turn(((i + 0.5) * Math.PI) / 2), () => b.raise([[0, -0.2], [0.04, -0.05], [0, 0], [-0.04, -0.05]], 0, 0.022));
  }
}

/** Clockwise. */
function swirl(b) {
  const from = -Math.PI * 0.95, to = Math.PI * 0.42, r = 0.2, half = 0.034;
  b.raise([...arcPoints(0, 0, r + half, from, to, 22), ...arcPoints(0, 0, r - half, to, from, 22)], 0, 0.035, { bevel: 0.01 });
  b.at(turn(to), () => b.raise([[r - 0.115, -0.02], [r + 0.115, -0.02], [r - 0.01, 0.17]], 0, 0.035, { bevel: 0.01 }));
}

/** A brass mirror that lies from left to right: a low prism of polished silver in a gilded frame. */
function mirrorStrip(b) {
  b.paint("#7a5316", METAL).box(-0.45, 0.45, 0, 0.03, -0.095, 0.095, 0.012);
  b.paint("#f3f6fb", METAL, 0.3);
  // Its ridge runs along the middle, so that both faces catch the light.
  const low = 0.03, high = 0.135, end = 0.4;
  for (const way of [-1, 1]) {
    b.quad([[-end, low, way * 0.066], [end, low, way * 0.066], [end, high, way * 0.012], [-end, high, way * 0.012]], [[0, 0.45, way * 0.89]]);
  }
  b.quad([[-end, high, 0.012], [end, high, 0.012], [end, high, -0.012], [-end, high, -0.012]], [[0, 1, 0]]);
  b.paint("#e8b545", METAL, 0.1);
  for (const x of [-0.42, 0.42]) b.at(translate(x, 0, 0), () => b.lathe([[0.07, 0], [0.07, 0.12], [0.045, 0.15], [0, 0.17]], 12));
}

function eyelet(b) {
  b.paint("#c8973c", METAL).ring(HOLE, 0.43, 0, 0.055, 40);
}

function tack(b) {
  b.paint("#8a621d", METAL).lathe([[0.15, 0], [0.15, 0.03], [0.125, 0.05]], 20, true);
  b.paint("#e3b04a", METAL).lathe([[0.125, 0.05], [0.115, 0.085], [0.08, 0.115], [0.04, 0.128], [0, 0.132]], 20);
}

/** An outline of one height, drawn once for each of the shapes that move or change. */
const part = (draw) => {
  const b = new Builder();
  draw(b);
  return b;
};

/** An upright arch, `half` wide and `high` to the top, its foot on the floor. The points are [across, up]. */
const lancet = (half, spring, high) => [[-half, 0], ...Array.from({ length: 13 }, (_, i) => {
  const t = i / 6 - 1; // From one side over the point to the other.
  return [half * t, spring + (high - spring) * (1 - Math.abs(t) ** 1.7)];
}), [half, 0]];
/** Raises an outline of [across, up] points into a slab standing on the floor, between two depths. */
function standing(b, outline, back, front) {
  const flat = outline.map(([x, y]) => [x, -y]);
  b.at(nod(Math.PI / 2), () => b.raise(flat, back, front, { bevel: 0.012 }).sheet(flat, back, true));
}
const crescent = (size) => [...arcPoints(0, 0, size, Math.PI * 0.32, Math.PI * 1.68, 18),
  ...arcPoints(size * 0.42, 0, size * 0.79, Math.PI * 1.56, Math.PI * 0.44, 16)];

const KEY_OUTLINE = [[-0.05, -0.032], [0.28, -0.032], [0.28, 0.032], [0.255, 0.032], [0.255, 0.14], [0.19, 0.14], [0.19, 0.085], [0.15, 0.085],
  [0.15, 0.125], [0.085, 0.125], [0.085, 0.032], [-0.05, 0.032]];

/** The skiff's outline: how wide it is, how high its rail, and how deep its keel, at `t` from stern (-1) to bow (1). */
const hull = (t) => ({
  x: t * 0.43, wide: 0.265 * (1 - Math.abs(t) ** 2.6) ** 0.8 + 0.012,
  rail: 0.135 + 0.15 * Math.abs(t) ** 3 + (t > 0 ? 0.05 * t ** 4 : 0), keel: -0.045 + 0.09 * Math.abs(t) ** 4,
});

/** A little clinker-built boat of dark oak and brass. Its bow points to the right, and the waterline is at height 0. */
function skiffHull(b) {
  const steps = 18, ribs = 8, ts = Array.from({ length: steps + 1 }, (_, i) => (i / steps) * 2 - 1);
  const shell = (thin) => ts.map((t) => {
    const { x, wide, rail, keel } = hull(t);
    return Array.from({ length: ribs + 1 }, (_, j) => {
      const a = (j / ribs) * Math.PI;
      return [x * (1 - thin * 0.4), rail - (rail - keel - thin) * Math.sin(a) ** 0.75, -Math.cos(a) * Math.max(wide - thin, 0.002)];
    });
  });
  const normalAt = (grid, i, j, way) => {
    const a = grid[Math.min(i + 1, steps)][j], c = grid[Math.max(i - 1, 0)][j], d = grid[i][Math.min(j + 1, ribs)], e = grid[i][Math.max(j - 1, 0)];
    const u = a.map((n, k) => n - c[k]), v = d.map((n, k) => n - e[k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], length = Math.hypot(...n) || 1;
    // Out of the hull is away from its middle line, and down.
    const [, y, z] = grid[i][j], out = Math.sign(n[2] * z + n[1] * (y - 0.3)) || 1;
    return n.map((m) => (m * out * way) / length);
  };
  const skin = (grid, way, hues) => {
    for (let i = 0; i < steps; i++) {
      for (let j = 0; j < ribs; j++) {
        b.paint(hues[Math.min(j, ribs - 1 - j) % hues.length], PLAIN);
        b.quad([grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]],
          [normalAt(grid, i, j, way), normalAt(grid, i + 1, j, way), normalAt(grid, i + 1, j + 1, way), normalAt(grid, i, j + 1, way)]);
      }
    }
  };
  skin(shell(0), 1, ["#7a4a26", "#54301a", "#6b3f20", "#472814"]);
  skin(shell(0.03), -1, ["#8a5a32", "#6e4526"]);
  // Deck boards above the water, a thwart at either end, and a brass rail all the way round.
  b.paint("#9a6a3c");
  for (let k = -3; k <= 3; k++) {
    const z = k * 0.066, reach = 0.35 * (1 - Math.abs(k / 3.9) ** 2.4);
    b.box(-reach, reach, 0.02, 0.044, z - 0.029, z + 0.029, 0.006);
  }
  b.paint("#5e3819");
  for (const x of [-0.27, 0.27]) b.box(x - 0.035, x + 0.035, 0.1, 0.125, -0.17, 0.17, 0.008);
  b.paint("#e3ae48", METAL, 0.08);
  for (const side of [-1, 1]) {
    for (let i = 0; i < steps; i++) {
      const [p, q] = [hull(ts[i]), hull(ts[i + 1])], half = 0.02;
      const at = (s, out, up) => [s.x, s.rail + up, side * Math.max(s.wide + out, 0)];
      b.quad([at(p, -half, 0.016), at(q, -half, 0.016), at(q, half, 0.016), at(p, half, 0.016)], [[0, 1, 0]]);
      b.quad([at(p, half, -0.016), at(q, half, -0.016), at(q, half, 0.016), at(p, half, 0.016)], [[0, 0, side]]);
      b.quad([at(p, -half, -0.016), at(q, -half, -0.016), at(q, -half, 0.016), at(p, -half, 0.016)], [[0, 0, -side]]);
    }
  }
  // Curled stem and stern posts. The bow carries a small silver moon.
  for (const [t, high] of [[1, 0.13], [-1, 0.06]]) {
    const { x, rail } = hull(t);
    b.paint("#e3ae48", METAL, 0.08).at(translate(x, rail - 0.05, 0), () => b.lathe([[0.03, 0], [0.026, high], [0.04, high + 0.02], [0.03, high + 0.05], [0, high + 0.065]], 12));
  }
  b.paint("#e8eefc", METAL, 0.5).at(multiply(translate(hull(1).x, hull(1).rail + 0.2, 0), turn(Math.PI / 2), nod(Math.PI / 2)), () => {
    b.raise(crescent(0.075), -0.014, 0.014, { bevel: 0.005 });
    b.sheet(crescent(0.075), -0.014, true);
  });
}

/** The parts shared by every card. */
export function buildParts() {
  const white = "#ffffff"; // Tinted when drawn.
  return {
    table: part((b) => b.paint("#472b1a", WOOD).quad([[-60, 0, -60], [60, 0, -60], [60, 0, 60], [-60, 0, 60]], [[0, 1, 0]])),
    slot: part((b) => {
      const frame = (half, radius, width, high) => {
        const outer = roundedBox(half, half, radius), inner = roundedBox(half - width, half - width, radius - width);
        outer.forEach((_, i) => {
          const j = (i + 1) % outer.length;
          b.quad([[outer[i][0], high, outer[i][1]], [outer[j][0], high, outer[j][1]], [inner[j][0], high, inner[j][1]], [inner[i][0], high, inner[i][1]]], [[0, 1, 0]]);
        });
      };
      b.paint("#140a05").sheet(roundedBox(HALF - 0.05, HALF - 0.05, 0.27), 0.003);
      b.paint("#c0923f", METAL);
      frame(HALF - 0.05, 0.27, 0.055, 0.007);
      frame(HALF - 0.24, 0.16, 0.022, 0.007);
      for (const x of [-1, 1]) for (const z of [-1, 1]) b.at(translate(x * (HALF - 0.48), 0, z * (HALF - 0.48)), () => b.sheet(diamond(0.1), 0.007));
    }),

    // Edges, with the way through towards -z.
    posts: part((b) => {
      for (const x of [-1, 1]) {
        b.paint(white, METAL).at(translate(x * 0.43, 0, 0), () => {
          b.raise(octagon(0.085), 0, 0.29, { bevel: 0.03 });
          b.at(translate(0, 0.28, 0), () => b.lathe([[0.03, 0], [0.055, 0.03], [0.045, 0.075], [0, 0.1]], 12));
        });
      }
    }),
    // A bar with an arched top, that sinks out of the way.
    arch: part((b) => {
      const top = Array.from({ length: 13 }, (_, i) => [-0.4 + (0.8 * i) / 12, 0.13 + 0.08 * Math.sin((Math.PI * i) / 12)]);
      const outline = [...top, [0.4, 0], [-0.4, 0]];
      b.paint(white, METAL).at(nod(Math.PI / 2), () => b.raise(outline.map(([x, y]) => [x, -y]), -0.05, 0.05, { bevel: 0.015 }));
      b.at(nod(Math.PI / 2), () => b.sheet(outline.map(([x, y]) => [x, -y]), -0.05, true));
      for (const x of [-0.27, 0, 0.27]) b.box(x - 0.022, x + 0.022, 0, 0.17 + (x === 0 ? 0.05 : 0.02), -0.07, 0.07, 0.01);
    }),
    chevron: part((b) => b.paint(white, METAL).raise(CHEVRON, 0, 0.05, { bevel: 0.016 })),
    // Half of a pair of doors, reaching from its post at x = 0 to the middle.
    leaf: part((b) => {
      b.paint(white, METAL).box(0, 0.425, 0, 0.27, -0.095, 0.095, 0.028);
      for (const x of [0.1, 0.32]) b.box(x - 0.03, x + 0.03, 0, 0.29, -0.112, 0.112, 0.012);
    }),
    bracket: part((b) => {
      b.paint(white, METAL).box(-0.06, 0.04, 0, 0.3, -0.13, 0.13, 0.025);
      for (const z of [-0.105, 0.105]) b.box(0.03, 0.19, 0, 0.2, z - 0.035, z + 0.035, 0.015);
    }),
    latch: part((b) => {
      b.paint(white, METAL).at(translate(0, 0.24, 0), () => b.raise(octagon(0.165), 0, 0.075, { bevel: 0.02 }));
      b.paint("#1b1007").box(-0.024, 0.024, 0.31, 0.32, -0.08, 0.08);
    }),
    // Two rails for amber ink and one heavy bar for moon ink, each with what is left on the floor without it.
    amber: part((b) => {
      b.paint("#d63c18", GLASS, 0.32);
      for (const z of [-0.055, 0.055]) b.box(-0.5, 0.5, 0, 0.25, z - 0.036, z + 0.036, 0.022);
      b.paint("#ff7a3c", GLASS, 0.6);
      for (const x of [-0.34, 0, 0.34]) b.box(x - 0.035, x + 0.035, 0, 0.2, -0.05, 0.05, 0.01);
    }),
    amberTrace: part((b) => {
      b.paint("#e2552c", PLAIN, 0.4);
      for (let x = -0.44; x < 0.45; x += 0.147) b.box(x - 0.024, x + 0.024, 0, 0.012, -0.024, 0.024);
    }),
    moon: part((b) => {
      b.paint("#1a2566", GLASS, 0.3).box(-0.54, 0.54, 0, 0.25, -0.078, 0.078, 0.03);
      b.paint("#5b8dff", GLASS, 0.9);
      for (const z of [-0.055, 0.055]) b.box(-0.53, 0.53, 0.23, 0.262, z - 0.017, z + 0.017);
    }),
    moonTrace: part((b) => {
      b.paint("#4f7fe6", PLAIN, 0.35);
      for (let x = -0.4; x < 0.41; x += 0.2) b.box(x - 0.062, x + 0.062, 0, 0.014, -0.024, 0.024);
    }),
    // A lancet window in the border, seen from inside: a stone-dark arch of brass with a pane that lights up.
    window: part((b) => {
      b.paint(white, METAL);
      const outer = lancet(SLIT + 0.05, 0.26, 0.5), inner = lancet(SLIT - 0.055, 0.22, 0.4);
      for (let i = 0; i + 1 < outer.length; i++) {
        const [ax, ay] = outer[i], [bx, by] = outer[i + 1], [cx, cy] = inner[i + 1], [dx, dy] = inner[i];
        const length = Math.hypot(bx - ax, by - ay) || 1, out = [(ay - by) / length, (bx - ax) / length], z = 0.085;
        for (const way of [-1, 1]) b.quad([[ax, ay, way * z], [bx, by, way * z], [cx, cy, way * z], [dx, dy, way * z]], [[0, 0, way]]);
        b.quad([[ax, ay, -z], [bx, by, -z], [bx, by, z], [ax, ay, z]], [[out[0], out[1], 0]]);
        b.quad([[dx, dy, -z], [cx, cy, -z], [cx, cy, z], [dx, dy, z]], [[-out[0], -out[1], 0]]);
      }
      b.box(-SLIT - 0.07, SLIT + 0.07, 0, 0.035, -0.12, 0.12, 0.01);
      b.box(-0.016, 0.016, 0.03, 0.4, -0.03, 0.03);
    }),
    windowPane: part((b) => {
      b.paint(white, PLAIN);
      standing(b, lancet(SLIT - 0.05, 0.22, 0.4), -0.012, 0.012);
    }),
    // Half of a pair of obsidian doors, from its post at x = 0 to the middle, and one silver post.
    umbraLeaf: part((b) => {
      b.paint("#120f1c", PLAIN, 0).box(0, 0.4, 0, 0.36, -0.075, 0.075, 0.022);
      b.paint("#c9cfdf", METAL, 0.1);
      for (const y of [0.045, 0.3]) b.box(0.02, 0.4, y, y + 0.03, -0.092, 0.092, 0.008);
      b.box(0.375, 0.402, 0.02, 0.38, -0.092, 0.092, 0.008);
      b.at(translate(0.2, 0.375, 0), () => b.raise(diamond(0.055), -0.03, 0.03, { bevel: 0.012 }));
    }),
    umbraPost: part((b) => {
      b.paint("#1a1628").raise(octagon(0.095), 0, 0.4, { bevel: 0.03 });
      b.paint("#cfd5e4", METAL, 0.12);
      for (const y of [0, 0.33]) b.at(translate(0, y, 0), () => b.lathe([[0.115, 0], [0.115, 0.03], [0.1, 0.045]], 8, true));
      b.at(translate(0, 0.39, 0), () => b.lathe([[0.05, 0], [0.065, 0.035], [0.03, 0.09], [0, 0.16]], 8, true));
    }),
    // Lies in the open doorway.
    umbraSill: part((b) => {
      b.paint("#8f63ff", PLAIN, 0.7).box(-0.32, 0.32, 0, 0.016, -0.03, 0.03);
      for (const z of [-0.085, 0.085]) b.box(-0.32, 0.32, 0, 0.012, z - 0.009, z + 0.009);
    }),
    // The crescent that bars the doors while they are shut.
    umbraBar: part((b) => {
      b.paint("#aab2c8", METAL, 0.12).at(translate(0, 0.36, 0), () => b.raise(crescent(0.15), 0, 0.075, { bevel: 0.016 }));
    }),
    shadowSeal: part((b) => {
      b.paint("#8b90a8", METAL).ring(0.36, 0.4, 0, 0.034, 40);
      b.paint("#171326").disc(0.365, 0.006, 40);
      b.paint("#4a4266", METAL).ring(0.31, 0.325, 0.006, 0.014, 40);
    }),
    sealMoon: part((b) => {
      b.paint(white, PLAIN).at(turn(-0.5), () => {
        b.at(translate(0.04, 0, 0), () => b.raise(crescent(0.235), 0.006, 0.03, { bevel: 0.01 }));
        b.at(translate(0.12, 0, 0), () => b.raise(diamond(0.06), 0.006, 0.028, { bevel: 0.008 }));
      });
    }),
    // A cloud drawn on the floor where mist lies, and the mist itself as it looks through a Pinhole.
    mistMark: part((b) => {
      b.paint(white);
      for (const [x, z, r] of [[-0.17, 0.05, 0.13], [0.02, -0.07, 0.17], [0.2, 0.05, 0.12]]) b.at(translate(x, 0, z), () => b.ring(r - 0.022, r, 0, 0.008, 24));
    }),
    mistBank: part((b) => {
      for (const [x, z, r, hex] of [[-0.2, 0.12, 0.2, "#77809f"], [0.18, 0.16, 0.19, "#8890ad"], [0.05, -0.14, 0.25, "#6d7597"], [-0.24, -0.2, 0.16, "#828aa8"], [0.27, -0.17, 0.15, "#7a83a2"]]) {
        b.paint(hex, PLAIN, 0.1).at(multiply(translate(x, 0, z), scale(1, 0.6, 1)), () => b.lathe(Array.from({ length: 6 }, (_, i) => [r * Math.cos((i * Math.PI) / 10), r * Math.sin((i * Math.PI) / 10)]), 16));
      }
    }),
    // The lantern on the table, and its light.
    lantern: part((b) => {
      b.paint("#8a5f1c", METAL).lathe([[0.32, 0], [0.33, 0.035], [0.31, 0.07], [0.235, 0.1], [0.225, 0.15], [0.25, 0.17], [0.25, 0.2], [0.18, 0.215]], 32);
      b.paint("#d9a441", METAL);
      for (let i = 0; i < 6; i++) b.at(multiply(turn(((i + 0.5) * Math.PI) / 3), translate(0.212, 0, 0)), () => b.lathe([[0.024, 0.19], [0.018, 0.24], [0.018, 0.64], [0.026, 0.68]], 8));
      for (const y of [0.3, 0.55]) b.ring(0.205, 0.226, y, y + 0.02, 24);
      b.paint("#a87626", METAL).lathe([[0.2, 0.665], [0.27, 0.67], [0.275, 0.7], [0.2, 0.76], [0.105, 0.86], [0.1, 0.9], [0.125, 0.915], [0.12, 0.94], [0.05, 0.975], [0, 0.985]], 32);
      b.paint("#e8b545", METAL).at(multiply(translate(0, 1.04, 0), nod(Math.PI / 2)), () => b.ring(0.07, 0.092, -0.012, 0.012, 24));
      // A hood on the far side, so that it plainly points at the card.
      b.at(translate(0.235, 0, 0), () => b.at(multiply(translate(0, 0.44, 0), roll(-Math.PI / 2)), () => b.ring(0.125, 0.165, -0.02, 0.075, 24)));
    }),
    lanternFlame: part((b) => {
      b.paint("#ffb648", PLAIN, 1.5).lathe([[0.17, 0.2], [0.185, 0.3], [0.185, 0.56], [0.17, 0.665]], 24);
      b.paint("#fff0c0", PLAIN, 2.4).at(translate(0.31, 0.44, 0), () => b.at(roll(-Math.PI / 2), () => b.disc(0.12, 0, 24)));
    }),
    skiff: part(skiffHull),
    // The tide's compass on the table: a silver dish with a crescent moon, engraved waves, and a needle to the right.
    moonDial: part((b) => {
      b.paint("#5f6a80", METAL).lathe([[0.47, 0], [0.48, 0.03], [0.46, 0.075], [0.42, 0.09], [0.405, 0.06], [0.39, 0.05]], 48);
      b.paint("#131b3a").disc(0.395, 0.05, 48);
      b.paint("#aab6d0", METAL, 0.1).ring(0.335, 0.35, 0.05, 0.062, 48);
      for (let i = 0; i < 24; i++) b.at(multiply(turn((i * Math.PI) / 12), translate(0, 0, -0.372)), () => b.box(-0.006, 0.006, 0.05, 0.062, i % 6 ? -0.012 : -0.022, 0.014));
      for (const z of [0.13, 0.19]) {
        const wave = (y) => Array.from({ length: 17 }, (_, i) => [-0.16 + i * 0.03, z + y + 0.018 * Math.sin(i * 1.18)]);
        b.paint("#6fa6d8", METAL, 0.3).raise([...wave(-0.008), ...wave(0.008).reverse()], 0.05, 0.064);
      }
      b.paint("#dfe7f7", METAL, 0.2).raise([[0.3, -0.055], [0.62, 0], [0.3, 0.055], [0.345, 0]], 0.085, 0.115, { bevel: 0.012 });
    }),
    moonCrescent: part((b) => {
      b.paint("#dbe6ff", METAL, 0.62).at(translate(-0.02, 0, -0.05), () => b.raise(crescent(0.235), 0.05, 0.16, { bevel: 0.04 }));
      b.paint("#f4f8ff", PLAIN, 0.9).at(translate(0.1, 0, -0.05), () => b.raise(diamond(0.045), 0.05, 0.1, { bevel: 0.014 }));
    }),
    // Runs out over the card's margin to the middle of the gap between two cards.
    bridge: part((b) => {
      b.paint(white, METAL);
      for (let z = 0.03; z > -0.37; z -= 0.082) b.box(-0.3, 0.3, 0, 0.045, z - 0.068, z, 0.008);
      const from = 0.07, to = -0.375, arch = Array.from({ length: 13 }, (_, i) => {
        const t = i / 12;
        return [from + (to - from) * t, 0.1 + 0.15 * Math.sin(Math.PI * t)];
      });
      for (const x of [-0.345, 0.345]) {
        // Each rail is an arch seen from the side.
        b.at(multiply(translate(x, 0, 0), turn(Math.PI / 2), nod(Math.PI / 2)), () => {
          const outline = [...arch, ...[...arch].reverse().map(([z, y]) => [z, Math.max(y - 0.085, 0.02)])].map(([z, y]) => [z, -y]);
          b.raise(outline, -0.04, 0.04, { bevel: 0.012 });
          b.sheet(outline, -0.04, true);
        });
        for (const z of [from, to + 0.03]) b.at(translate(x, 0, z), () => b.lathe([[0.07, 0], [0.07, 0.13], [0.045, 0.15], [0.065, 0.185], [0.045, 0.23], [0, 0.245]], 14));
      }
    }),

    // Floor features that change.
    seal: part((b) => {
      b.paint("#a86f12", METAL).raise(diamond(0.375), 0, 0.03, { bevel: 0.012 });
      b.paint("#f7a81c", METAL, 0.5).raise(diamond(0.32), 0.03, 0.05, { bevel: 0.012 });
      b.at(translate(0, 0, 0.02), () => {
        b.paint("#7a4300").raise(CROWN.map(([x, z]) => [x * 0.95, z * 1.0]), 0.05, 0.07);
        b.paint("#fff8dc", PLAIN, 0.6).raise(CROWN.map(([x, z]) => [x * 0.78, z * 0.74 + 0.004]), 0.07, 0.105, { bevel: 0.012 });
      });
    }),
    vault: part((b) => {
      b.paint("#c0923f", METAL).raise(diamond(0.375), 0, 0.03, { bevel: 0.012 });
      b.paint("#2e2621").raise(diamond(0.32), 0.03, 0.05, { bevel: 0.012 });
      b.paint("#ffd98a", METAL, 0.3).at(translate(0, 0, -0.05), () => b.lathe([[0.088, 0.05], [0.088, 0.066], [0, 0.066]], 20, true));
      b.raise([[-0.034, -0.02], [0.034, -0.02], [0.076, 0.17], [-0.076, 0.17]], 0.05, 0.066);
    }),
    plate: part((b) => {
      const outer = octagon(0.365), inner = octagon(0.29);
      b.paint("#c69a4c", METAL);
      outer.forEach((_, i) => {
        const j = (i + 1) % 8, up = (points, k, y) => [points[k][0], y, points[k][1]], turned = ((i + 1) * Math.PI) / 4;
        const out = [Math.cos(turned), 0, Math.sin(turned)];
        b.quad([up(outer, i, 0), up(outer, j, 0), up(outer, j, 0.05), up(outer, i, 0.05)], [out]);
        b.quad([up(outer, i, 0.05), up(outer, j, 0.05), up(inner, j, 0.05), up(inner, i, 0.05)], [[0, 1, 0]]);
        b.quad([up(inner, i, 0.05), up(inner, j, 0.05), up(inner, j, 0.008), up(inner, i, 0.008)], [out.map((n) => -n)]);
      });
      b.paint("#33240f").sheet(inner, 0.008);
      b.paint("#a37c3c", METAL).ring(0.205, 0.235, 0.008, 0.024).ring(0.11, 0.14, 0.008, 0.02).disc(0.055, 0.016, 16);
    }),
    // What a Pinhole shows while it can not be seen through.
    plug: part((b) => {
      b.paint("#050302").disc(HOLE + 0.003, 0.004, 40);
      b.paint("#1c110a").ring(0.29, HOLE, 0, 0.014, 40);
    }),
    lid: part((b) => {
      b.paint("#ffb866", GLASS).disc(0.39, 0.03, 40);
      b.ring(0.345, 0.395, 0.0, 0.045, 40);
    }),
    lidRim: part((b) => b.paint("#9a4a20", METAL).ring(0.395, 0.44, 0, 0.05, 40)),
    rivet: part((b) => b.paint(white, METAL).lathe([[0.085, 0], [0.085, 0.02], [0.06, 0.05], [0, 0.062]], 14)),

    // The traveller, facing -z, and what it finds.
    pawn: part((b) => {
      b.paint("#6e4715", METAL).lathe([[0.245, 0], [0.255, 0.02], [0.255, 0.045], [0.235, 0.06]], 32);
      b.paint("#fff6e2").lathe([[0.237, 0.06], [0.222, 0.078], [0.172, 0.085]], 32, true);
      b.paint("#c4201a", PLAIN, 0.06).lathe([[0.185, 0.08], [0.178, 0.13], [0.15, 0.24], [0.118, 0.35], [0.1, 0.42]], 28);
      b.paint("#fff6e2");
      // The open front of the cloak, and its hem.
      b.raise([[-0.055, -0.165], [0.055, -0.165], [0.05, -0.09], [-0.05, -0.09]], 0.09, 0.3, { bevel: 0.01 });
      b.lathe([[0.19, 0.082], [0.194, 0.1], [0.181, 0.12]], 28);
      b.paint("#e0ab42", METAL).lathe([[0.1, 0.405], [0.128, 0.42], [0.128, 0.44], [0.085, 0.462]], 24);
      b.paint("#fff6e2").lathe([[0.08, 0.455], [0.112, 0.5], [0.116, 0.54], [0.09, 0.59], [0.045, 0.615], [0, 0.622]], 24);
      b.paint("#c4201a").at(translate(0, 0.615, 0), () => b.lathe([[0.04, 0], [0.034, 0.022], [0, 0.045]], 12));
      // A lantern, held out in front.
      b.paint("#6e4715", METAL).box(-0.062, 0.062, 0.225, 0.245, -0.292, -0.168).box(-0.062, 0.062, 0.375, 0.4, -0.292, -0.168, 0.008);
      b.paint("#ffc65a", PLAIN, 2.2).box(-0.05, 0.05, 0.245, 0.375, -0.28, -0.18);
    }),
    // The Glass Wraith, also facing -z. It hangs above the floor: a cut-crystal cloak that ends in shards, with a tall crest.
    wraith: part((b) => {
      const shard = (x, z, low, high, wide, lean = 0, out = 0) => b.at(multiply(translate(x, low, z), turn(out), nod(lean)), () => {
        b.lathe([[0, 0], [wide, (high - low) * 0.35], [0, high - low]], 4, true);
      });
      b.paint("#2ea6d6", CRYSTAL, 0.02).lathe([[0.05, 0.1], [0.168, 0.145], [0.178, 0.2], [0.112, 0.38], [0.066, 0.49]], 8, true);
      b.paint("#5fcdea", CRYSTAL, 0.08);
      for (let i = 0; i < 8; i++) {
        const angle = ((i + 0.5) * Math.PI) / 4, long = i % 2 ? 0.035 : 0.075;
        b.at(translate(Math.cos(angle) * 0.135, 0, Math.sin(angle) * 0.135), () => b.lathe([[0, long], [0.052, 0.165], [0, 0.215]], 4, true));
      }
      // Two long tails of the cloak stream out behind.
      for (const x of [-0.075, 0.075]) shard(x, 0.13, 0.1, 0.4, 0.05, -0.42);
      b.paint("#dfe9f7", METAL, 0.2).ring(0.062, 0.118, 0.455, 0.49, 8);
      for (const x of [-1, 1]) b.at(multiply(translate(x * 0.135, 0.42, 0), roll(x * -0.5)), () => b.lathe([[0, -0.03], [0.05, 0.01], [0, 0.085]], 4, true));
      b.paint("#a5ecfb", CRYSTAL, 0.12).lathe([[0, 0.475], [0.082, 0.55], [0.078, 0.6], [0.035, 0.665], [0, 0.68]], 6, true);
      // The crest: five blades in a fan, the middle one highest.
      b.paint("#c9f6ff", CRYSTAL, 0.25);
      for (const k of [-2, -1, 0, 1, 2]) {
        b.at(multiply(translate(k * 0.032, 0.61, 0.012), roll(-k * 0.36)), () => b.lathe([[0, 0], [0.024, 0.05], [0, 0.235 - Math.abs(k) * 0.045]], 4, true));
      }
      // Its eyes, and a cold spark that it holds before it.
      b.paint("#ffffff", CRYSTAL, 1.6);
      for (const x of [-0.03, 0.03]) b.box(x - 0.011, x + 0.011, 0.572, 0.592, -0.083, -0.062);
      b.at(translate(0, 0.33, -0.205), () => b.lathe([[0, -0.055], [0.04, 0], [0, 0.065]], 4, true));
    }),
    // Lies round the foot of whichever traveller has the next move.
    focus: part((b) => {
      b.paint(white, PLAIN).ring(0.285, 0.318, 0, 0.014, 40);
      for (let i = 0; i < 4; i++) b.at(multiply(turn((i * Math.PI) / 2), translate(0, 0, -0.34)), () => b.raise([[-0.036, 0.012], [0, -0.036], [0.036, 0.012]], 0, 0.014));
    }),
    // A Looking-Glass Portal: an eight-sided frame of silver set with amethysts, and what fills it when it shows nothing.
    portalFrame: part((b) => {
      const band = (inner, outer, low, high, slope = 0.02) => {
        const [a, c, d] = [octagon(outer), octagon(outer - slope), octagon(inner)];
        a.forEach((_, i) => {
          const j = (i + 1) % 8, angle = ((i + 1) * Math.PI) / 4, out = [Math.cos(angle), 0, Math.sin(angle)], up = (points, k, y) => [points[k][0], y, points[k][1]];
          b.quad([up(a, i, low), up(a, j, low), up(c, j, high), up(c, i, high)], [[out[0] * 0.8, 0.6, out[2] * 0.8]]);
          b.quad([up(c, i, high), up(c, j, high), up(d, j, high - 0.01), up(d, i, high - 0.01)], [[-out[0] * 0.12, 0.99, -out[2] * 0.12]]);
          b.quad([up(d, i, low), up(d, j, low), up(d, j, high - 0.01), up(d, i, high - 0.01)], [out.map((n) => -n)]);
        });
      };
      b.paint("#c3cbe0", METAL, 0.04);
      band(HOLE + 0.028, 0.475, 0, 0.046);
      b.paint("#8d5cf0", GLASS, 0.55);
      band(HOLE, HOLE + 0.03, 0, 0.056, 0.008);
      for (let i = 0; i < 8; i++) {
        const angle = ((i + 0.5) * Math.PI) / 4, long = i % 2;
        b.at(multiply(translate(Math.cos(angle) * 0.428, 0.036, Math.sin(angle) * 0.428), turn(angle)), () => {
          b.paint("#e9eefa", METAL, 0.1).lathe([[0.045, 0], [0.04, 0.018], [0.03, 0.022]], 8, true);
          b.paint(long ? "#b98cff" : "#8347f0", GLASS, 0.6).lathe([[0.032, 0.018], [0.027, 0.036], [0, 0.05]], 6, true);
        });
      }
    }),
    portalShut: part((b) => {
      b.paint("#150c28").sheet(octagon(HOLE + 0.004), 0.004);
      b.paint("#5b3d9c", PLAIN, 0.3).ring(0.2, 0.215, 0, 0.012, 32);
    }),
    portalVeil: part((b) => {
      b.paint("#4a2f8c", PLAIN, 0.35).sheet(octagon(HOLE + 0.004), 0.008);
      b.paint("#b79bff", PLAIN, 0.5).ring(0.13, 0.15, 0.004, 0.016, 28).ring(0.245, 0.26, 0.004, 0.014, 32);
    }),
    portalMark: part((b) => b.paint("#7a52d8", PLAIN, 0.3).ring(0.3, 0.325, 0, 0.006, 32)),
    // Light that falls through the wraith onto the floor.
    halo: part((b) => b.paint("#3f9fc8", PLAIN, 0.4).ring(0, 0.2, 0, 0.004, 28).paint("#8fe9ff", PLAIN, 0.7).ring(0.2, 0.235, 0, 0.005, 28)),
    // Spreads over the floor from both frames as something comes out.
    ripple: part((b) => b.paint("#b48cff", PLAIN, 1.1).ring(0.9, 1, 0, 0.02, 48)),
    // A stretch of beam as it looks through a portal, one room long to the right.
    ray: part((b) => {
      b.paint("#ffb53c", PLAIN, 1.5).box(0, 1, -0.03, 0.03, -0.1, 0.1, 0.012);
      b.paint("#fff0c4", PLAIN, 2.4).box(0, 1, 0.026, 0.04, -0.035, 0.035);
    }),
    bead: part((b) => {
      const ball = (from, to) => b.lathe(Array.from({ length: 7 }, (_, i) => {
        const angle = from + ((to - from) * i) / 6;
        return [Math.max(Math.cos(angle) * 0.2, 0), Math.sin(angle) * 0.2];
      }), 28);
      const band = 0.13;
      // A dark engraved band shows that it rolls.
      b.paint("#f2b632", METAL, 0.05);
      ball(-Math.PI / 2, -band);
      ball(band, Math.PI / 2);
      b.paint("#6d3f08", METAL);
      ball(-band, band);
    }),
    key: part((b) => {
      b.paint("#ffc42e", METAL, 0.28);
      b.at(translate(-0.17, 0, 0), () => b.ring(0.062, 0.135, -0.03, 0.03, 24));
      b.raise(KEY_OUTLINE, -0.026, 0.026, { bevel: 0.01, under: true });
      b.sheet(KEY_OUTLINE, -0.026, true);
    }),
    keyPrint: part((b) => {
      b.paint("#a98c62");
      b.at(translate(-0.17, 0, 0), () => b.ring(0.08, 0.115, 0, 0.006, 20)).sheet(KEY_OUTLINE, 0.006);
    }),
    // One corner of the glass's frame, drawn for the corner at -x, -z.
    corner: part((b) => b.paint("#dcae4c", METAL).raise([[-0.045, -0.045], [0.5, -0.045], [0.5, 0.05], [0.05, 0.05], [0.05, 0.5], [-0.045, 0.5]], -0.012, 0.075, { bevel: 0.018 })),
  };
}

/** The amber pane, from `left` to `right`. */
export function buildPane(left, right) {
  const middle = (left + right) / 2, outline = roundedBox((right - left) / 2, HALF, 0.12).map(([x, z]) => [x + middle, z]);
  return new Builder().paint("#ff8a4a", GLASS).raise(outline, 0, 0.05, { bevel: 0.02 });
}
