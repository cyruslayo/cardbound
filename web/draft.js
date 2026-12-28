// What can be done to a room that is being drawn. Everything here changes a draft as fold_file.js knows it, and nothing on the screen. A draft is always kept
// so that Blood can read it, but for what is still missing: whatever can no longer stand where it is goes away with the ground under it.

import { LEFT_FLAP, MOST_THINGS, NO_FOLD, RIGHT_FLAP, landing, onEdgeFlap, onEdgeLanding, onFlap, onLanding } from "./fold_file.js";

export const VOID = 0, FLOOR = 1, PLATE = 5, MIST = 8, SEAL = 9, WATER = 11, SECRET_EXIT = 16;
export const WRAITH = 2, EMITTER = 6, BOULDER = 11, RAFT = 12;
export const MOST_BYTES = 40;
const isWet = (floor) => floor >= WATER && floor < SECRET_EXIT;

/** Whether something can begin on a floor, as `can_begin` in core/folded_format.blood has it. */
export function canStand(kind, floor) {
  if (kind === RAFT) return isWet(floor);
  if (floor === FLOOR || floor === PLATE || floor === SEAL) return true;
  return kind === WRAITH ? floor === MIST || isWet(floor) : kind === BOULDER && isWet(floor);
}

/** Which side of the paper a column shows while the flap is over: null for the flap's own columns, where there is nothing then. */
export const sideOf = (draft, col, folded) => (!folded || draft.foldMode === NO_FOLD ? false : onFlap(draft, col) ? null : onLanding(draft, col));
export const thingAt = (draft, col, row, back) => draft.things.findIndex((thing) => thing.col === col && thing.row === row && thing.back === back);
export const floorOf = (draft, col, row, back) => (back ? draft.backFloors : draft.floors)[row * draft.width + col];

export function lay(draft, { col, row, back }, floor, land) {
  const at = row * draft.width + col, [floors, lands] = back ? [draft.backFloors, draft.backBiomes] : [draft.floors, draft.biomes];
  if (floors[at] === VOID) lands[at] = floor === VOID ? 0 : land;
  if (floor === VOID) lands[at] = 0;
  floors[at] = floor;
  const there = thingAt(draft, col, row, back);
  if (there >= 0 && !canStand(draft.things[there].kind, floor)) draft.things.splice(there, 1);
}

export function tint(draft, { col, row, back }, land) {
  if (floorOf(draft, col, row, back) !== VOID) (back ? draft.backBiomes : draft.biomes)[row * draft.width + col] = land;
}

/** Whether something may be bolted down there: never on either flap, nor under either one. */
export const canBolt = (draft, { col, row = 0, back, backB }) => back || backB || !(onFlap(draft, col) || onLanding(draft, col) || (draft.foldBMode && (onEdgeFlap(draft.foldBMode, draft.foldBFlap, draft.width, draft.height, col, row) || onEdgeLanding(draft.foldBMode, draft.foldBFlap, draft.width, draft.height, col, row))));

/** Puts somebody or something down, and ground under it if there is none that it can stand on. Returns why not, or "". */
export function put(draft, spot, { kind, colour = 0, dir = 0, fixed = false }, land) {
  const { col, row, back } = spot, there = thingAt(draft, col, row, back), was = draft.things[there];
  if (kind <= WRAITH && back) return "Companions begin on the front of the paper.";
  if (kind > WRAITH && !(was && was.kind > WRAITH) && draft.things.filter((thing) => thing.kind > WRAITH).length >= MOST_THINGS) return `A room holds ${MOST_THINGS} things at most, beside the companions.`;
  // The same lamp again turns it.
  if (was?.kind === EMITTER && kind === EMITTER && was.colour === colour) { was.dir = (was.dir + 1) % 4; return ""; }
  if (there >= 0) draft.things.splice(there, 1);
  if (kind <= WRAITH) draft.things = draft.things.filter((thing) => thing.kind !== kind);
  if (!canStand(kind, floorOf(draft, col, row, back))) lay(draft, spot, kind === RAFT ? WATER : FLOOR, land);
  draft.things.push({ kind, col, row, back, fixed: kind > WRAITH && fixed && canBolt(draft, spot), colour, dir });
  return "";
}

export function lift(draft, { col, row, back }) {
  const there = thingAt(draft, col, row, back);
  if (there >= 0) draft.things.splice(there, 1);
  return there >= 0;
}

/** Turns a lamp a quarter round. */
export function spin(draft, { col, row, back }) {
  const thing = draft.things[thingAt(draft, col, row, back)];
  if (thing?.kind !== EMITTER) return false;
  thing.dir = (thing.dir + 1) % 4;
  return true;
}

/** How far a column lies from the hinge, on the side that the flap comes down on. */
const fromHinge = ({ foldMode, flap, width }, col) => (foldMode === LEFT_FLAP ? col - flap : width - flap - 1 - col);

/** Another size, or another flap. What is on the paper stays where it was, counted from the top left corner, and what is on the back stays as far from the hinge. */
export function reshape(draft, { width = draft.width, height = draft.height, foldMode = draft.foldMode, flap = draft.flap }) {
  flap = foldMode === NO_FOLD ? 0 : Math.min(Math.max(flap, 1), Math.floor(width / 2));
  const next = { ...draft, width, height, foldMode, flap }, fill = () => new Array(width * height).fill(0);
  [next.floors, next.biomes, next.backFloors, next.backBiomes] = [fill(), fill(), fill(), fill()];
  const within = (col, row) => col >= 0 && row >= 0 && col < draft.width && row < draft.height;
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const at = row * width + col, was = row * draft.width + col;
      if (within(col, row)) [next.floors[at], next.biomes[at]] = [draft.floors[was], draft.biomes[was]];
      if (!onLanding(next, col)) continue;
      const far = fromHinge(next, col), kept = draft.foldMode === foldMode && far < draft.flap;
      const from = draft.foldMode === LEFT_FLAP ? draft.flap + far : draft.width - draft.flap - 1 - far;
      if (kept && within(from, row)) [next.backFloors[at], next.backBiomes[at]] = [draft.backFloors[row * draft.width + from], draft.backBiomes[row * draft.width + from]];
      else {
        // A new flap is plain ground on the back wherever there is ground on its front.
        const front = foldMode === LEFT_FLAP ? flap - 1 - far : width - flap + far;
        if (within(front, row) && draft.floors[row * draft.width + front] !== VOID) [next.backFloors[at], next.backBiomes[at]] = [FLOOR, draft.biomes[row * draft.width + front]];
      }
    }
  }
  next.things = draft.things.flatMap((thing) => {
    let { col, row } = thing;
    if (thing.back) {
      const far = fromHinge(draft, col);
      if (foldMode !== draft.foldMode || far >= flap) return [];
      col = foldMode === LEFT_FLAP ? flap + far : width - flap - 1 - far;
    }
    if (col >= width || row >= height) return [];
    return [{ ...thing, col, fixed: thing.fixed && canBolt(next, { col, back: thing.back }) }];
  });
  return next;
}

/** The draft as it looks with the flap over: whoever stands where that comes down is left out, as the flap would never move with them there. */
export const turnedOver = (draft) => ({ ...draft, things: draft.things.filter(({ col, row = 0, back, backB }) => back || backB || !(onFlap(draft, col) || onLanding(draft, col) || (draft.foldBMode && (onEdgeFlap(draft.foldBMode, draft.foldBFlap, draft.width, draft.height, col, row) || onEdgeLanding(draft.foldBMode, draft.foldBFlap, draft.width, draft.height, col, row))))) });

/** As much of a title as fits into a file. */
export function trimTitle(title) {
  const plain = [...title.replace(/[\u0000-\u001f\u007f]/g, "")];
  while (new TextEncoder().encode(plain.join("")).length > MOST_BYTES) plain.pop();
  return plain.join("");
}
export { LEFT_FLAP, NO_FOLD, RIGHT_FLAP, landing, onFlap, onLanding };
