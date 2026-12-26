// Turns the numbers Blood gives into solids in their places. Nothing here decides anything about the game: it
// only poses cards and pieces, and eases things that Blood switches at once, such as a gate that opens.

import { apply, clamp, identity, invert, mix, multiply, nod, roll, scale, smooth, spin, translate, turn } from "./gl_math.js";
import { BOARD, CREASE, DEEP, EDGE_BYTES, EXIT, HALF, HOLE, KEY, MIST, PINHOLE, PLATE, PORTAL_A, PORTAL_B, SECRET_EXIT, SHADOW_SEAL, SIZE, THICK, WATER, WATERLINE, WINDOW, buildCard, buildCrossViews, buildPane, linear, notches } from "./gl_meshes.js";

const TOP = THICK / 2;
/** Space left between the sheets of a folded card, so that they never touch. */
const PAPER_GAP = 0.03;
const STACK = THICK + 2 * PAPER_GAP;
const BEAD = 0.2;
const UP = 0.3; // Half the traveller's height.

const NONE = [0, 0, 0, 0];
const VIOLET = [0.66, 0.42, 1];
const tint = (hex, amount = 1) => [...linear(hex), amount];
const blend = (a, b, t) => a.map((n, i) => mix(n, b[i], t));

const BRONZE = [tint("#7a6038"), tint("#a8b0ba")]; // Shut gates, on parchment and on slate.
const ARROW = [tint("#4d3310"), tint("#c3ccd6")];
const GOLD = tint("#ffbe2a");
const TARNISH = tint("#86683a");
const RIM = tint("#96783f");
const DARK = tint("#6b5838");
const BRASS = [tint("#6d5226"), tint("#8a7446")]; // Lantern Windows turned away, on parchment and on slate.
const NIGHT = tint("#2a2030");
const SUNLIT = tint("#ffc04a");
const AMETHYST = tint("#a868ff");
const CANDLE = tint("#f0962a"), PALE = tint("#b09468");
const SCORCHED = tint("#8a4a1c");
const SILVERY = tint("#8df0ff");
const BRIGHT = tint("#ffb53c");
/** Which traveller has the next move, matching core/looking_glass.blood. */
const WALKER = 0, WRAITH = 1;
/** Where the numbers are in what Blood writes about the Looking-Glass, matching core/api.blood. */
const ACTIVE = 1, WRAITH_AT = 2, HAS_PORTAL = 7, PORTALS_AT = 8, PLUGGED = 14, RIPPLE = 16, WALKER_FACE = 17;

/** Where the numbers for the light are in what Blood writes, matching core/api.blood. */
const LIT = 7, BEAMS = 32, SHADOWS = 192;
/** The same for everything about the three realms on a spread, which Blood writes in one piece. */
const REALM = {
  LANTERN: 0, UMBRA: 1, SHADED: 2, SEALS: 3, BEAM_COUNT: 4, SHADOW_COUNT: 5, TIDE: 6, HAS_SKIFF: 7, SKIFF: 8, HAS_WRAITH: 14, ACTIVE: 15,
  WRAITH: 16, WRAITH_BUMP: 20, WALKER_UP: 23, HAS_PORTALS: 24, PORTALS: 25, RIPPLE: 37, LIT: 40, BEAMS: 115, SHADOWS: 403,
};
/** How high a piece rises over the gap between two cards, to clear the bridges. */
const OVER_BRIDGE = 0.1;
/** How high over the floor the beams skim, and where the brass lantern stands beyond the card. */
const SKIM = 0.13, LAMP_GAP = 0.6, LAMP_HIGH = 0.44;
/** Where the silver moon lies beyond the card, and its colour. */
const MOON_GAP = 0.66, SILVER = [0.5, 0.68, 1];
/** How high the middle of a sunken bead is, and how high a traveller stands on one, and on the skiff's deck. */
const SUNK = 0.015, ON_BEAD = 0.212, ON_DECK = 0.046 - WATERLINE;

/** What the host reads from Blood for a card, single or not, in one shape. */
function readCards(state, single) {
  if (single) {
    return [{ x: 0, y: 0, face: state[0], angle: state[1], flat: state[2], lift: state[3], gateRot: state[13], lit: 0, pinned: false }];
  }
  return Array.from({ length: 3 }, (_, k) => {
    const s = state.subarray(20 + k * 14, 34 + k * 14);
    return { x: s[0], y: s[1], face: s[2], angle: s[3], flat: s[4], lift: s[5], pinned: s[6] === 1, gateRot: s[8], lit: s[11] };
  });
}

/** The upper side of a posed card, at the height of its paper. */
const sheetOf = ({ lying, card }) => multiply(lying, card.face === 1 ? roll(Math.PI) : identity(), translate(0, TOP, 0));

/** The one bead of a spread and whether it is face up, or null. */
const beadOf = (state) => (state[16] || state[17] || state[14] ? { k: state[15], col: state[16], row: state[17], up: state[14] === 1 } : null);

/** How a traveller stood in the last frame: `yaw` on the table, and `facing` by the paper under its feet. */
const figure = () => ({ at: null, seen: false, yaw: Math.PI, facing: Math.PI, stride: 0 });

export class Scene {
  #parts;
  #upload;
  #release;
  #cards = [];
  #own = []; // Meshes made for this deal, thrown away with it.
  #eased = new Map();
  #figures = [figure(), figure()]; // The walker and the wraith.
  #beads = new Map();
  #lids = [];
  items = [];
  /** How the cards lay in the last frame, for whatever points at them. */
  #stage = null;
  /** The room under the mouse, as { k, col, row, open }, and the one being walked to, as { k, col, row, who }. */
  hover = null;
  target = null;
  #views = null; // Through the portals of a spread, from one card to another.
  /** For each card with a Pinhole open: its openings, how far open they are, and everything that lies below. */
  portals = [];
  /** The brass lantern as [x, y, z, brightness], or null. */
  lamp = null;
  /** The silver moon in the same way, how dim the room is, and the canals' sheets of water. */
  moon = null;
  dusk = 0;
  waters = [];
  #skiff = { at: null, speed: 0 };
  /** The card's upper side, as a matrix, and the stretches of beam and shadow that lie on it. */
  sheet = identity();
  beams = [];
  /** Pools of light and layers of mist, and glints. */
  veils = [];
  sparks = [];
  /** The height of the highest card above where it lies. */
  raised = 0;
  /** Where the corners of any card that is turning over are now. */
  corners = [];
  /** Half the width and depth of the cards. */
  mat = [HALF, HALF];
  /** What the evening light of the room and its mist are tinted by. White leaves them as they are. */
  mood = [1, 1, 1];

  constructor(parts, upload, release) {
    this.#parts = parts;
    this.#upload = upload;
    this.#release = release;
  }

  /** Lay out a new puzzle, or nothing. */
  deal(puzzle, layouts = [], pinned = []) {
    for (const mesh of this.#own) this.#release(mesh);
    this.#own = [];
    this.#eased.clear();
    this.#beads.clear();
    this.#figures = [figure(), figure()];
    this.#skiff = { at: null, speed: 0 };
    this.#stage = this.hover = this.target = null;
    this.puzzle = puzzle;
    this.mood = puzzle?.mood ?? [1, 1, 1];
    this.mat = [HALF, HALF];
    const keep = (builder) => {
      if (builder.floats.length === 0) return null;
      const mesh = this.#upload(builder);
      this.#own.push(mesh);
      return mesh;
    };
    this.#cards = layouts.map((layout, k) => {
      const card = buildCard(layout, { crease: puzzle.crease, pinned: pinned[k] });
      return {
        crease: card.crease, side: card.side, cuts: puzzle.crease ? notches(layout) : [],
        rest: keep(card.slabs.rest), flap: card.slabs.flap && keep(card.slabs.flap), score: keep(card.score),
        faces: card.faces.map(({ still, water, moving }) => ({
          moving, open: keep(still.open), buried: keep(still.buried), flap: keep(still.flap),
          water: Object.fromEntries(Object.entries(water).map(([group, builder]) => [group, keep(builder)])),
        })),
        below: card.below.map((below) => below && {
          holes: below.holes, moving: below.moving, openings: keep(below.openings), lap: keep(below.lap),
          water: Object.fromEntries(Object.entries(below.water).map(([group, builder]) => [group, keep(builder)])),
          still: Object.fromEntries(Object.entries(below.still).map(([group, builder]) => [group, keep(builder)])),
        }),
        mirrors: card.mirrors?.map((mirror) => ({ ...mirror, still: keep(mirror.still), water: keep(mirror.water), opening: keep(mirror.opening) })),
        plates: layout.subarray(200).includes(PLATE), layout,
      };
    });
    this.#views = (puzzle?.spread && buildCrossViews(layouts))
      ?.map((view) => ({ ...view, still: keep(view.still), water: keep(view.water), opening: keep(view.opening), rim: keep(view.rim) })) ?? null;
    if (puzzle?.spread) {
      const { cols, rows, pitch } = puzzle.spread;
      this.mat = [HALF + ((cols - 1) * pitch) / 2, HALF + ((rows - 1) * pitch) / 2];
      this.origin = [-((cols - 1) * pitch) / 2, -((rows - 1) * pitch) / 2];
    } else this.origin = [0, 0];
    if (puzzle?.glass) {
      this.pane = keep(buildPane(-HALF, HALF));
      this.shortPane = puzzle.crease ? [keep(buildPane(-CREASE, HALF)), keep(buildPane(-HALF, CREASE))] : null;
    }
  }

  /** Whether anything on the table is still moving, so that a finger might miss what it points at. */
  get busy() {
    const quarter = (angle) => Math.abs(Math.sin(2 * angle)) < 0.01, whole = (n) => Math.abs(n - Math.round(n)) < 0.01;
    return !this.#stage || !whole(this.#stage.fold) || this.#stage.poses.some(({ card, tilt }) => tilt !== 0 || card.lift > 0.01 || !quarter(card.angle) || !whole(card.x) || !whole(card.y));
  }

  /** The room under a ray, by the side of its card that shows: { k, col, row }, or null off the rooms. `k` is -1 off every card. */
  pick(ray) {
    let best = null;
    this.#stage?.poses.forEach((pose, k) => {
      if (pose.tilt) return;
      const { model, card } = pose, back = invert(sheetOf(pose)), side = card.face === 0 ? model.side : -model.side, folded = model.crease && this.#stage.fold > 0.5;
      const from = apply(back, ray.from), to = apply(back, ray.from.map((n, i) => n + ray.way[i]));
      const at = (high) => { const t = (high - from[1]) / (to[1] - from[1]); return t > 0 && [from[0] + (to[0] - from[0]) * t, from[2] + (to[2] - from[2]) * t, t]; };
      const keep = ([x, z, t], paper) => {
        if (Math.abs(x) > HALF || Math.abs(z) > HALF || !paper || t >= (best?.t ?? Infinity)) return;
        const col = Math.floor(x + BOARD), row = Math.floor(z + BOARD);
        best = { k, col, row, t, room: col >= 0 && col < SIZE && row >= 0 && row < SIZE };
      };
      // Folded over the front, the flap lies higher than the rest, and there is no paper where it was.
      const past = (x) => side * x;
      const high = folded && card.face === 0 && at(STACK), low = at(0);
      if (high && past(high[0]) < CREASE && past(high[0]) > -1.5) keep(high, true);
      else if (low) keep(low, !folded || past(low[0]) < CREASE);
    });
    return best ?? { k: -1, room: false };
  }

  /** How near a ray passes to a traveller on the table: how far along it that is, or Infinity if it misses. */
  strikes(who, ray) {
    const { at, seen } = this.#figures[who];
    if (!at || !seen) return Infinity;
    let nearest = Infinity;
    for (let high = 0.12; high < 0.8; high += 0.12) {
      const off = [at[0] - ray.from[0], at[1] + high - ray.from[1], at[2] - ray.from[2]], t = off.reduce((sum, n, i) => sum + n * ray.way[i], 0);
      if (Math.hypot(...off.map((n, i) => n - ray.way[i] * t)) < 0.2) nearest = Math.min(nearest, t);
    }
    return nearest;
  }

  /** Where on the table the middle of a room is, and the sheet it lies on. */
  #roomAt({ k, col, row }) {
    const pose = this.#stage.poses[k];
    return multiply(sheetOf(pose), translate(col - 2, this.#step(pose.model, pose.card.face, col, this.#stage.fold), row - 2));
  }

  /** Marks the room under the mouse, and the one that was tapped. */
  #poseMarks(ms) {
    const { hover, target } = this;
    if (hover && !this.busy) this.#add(this.#parts.cursor, multiply(this.#roomAt(hover), translate(0, 0.02, 0)), { tint: hover.open ? CANDLE : PALE, glow: hover.open ? 0.35 : 0, alpha: hover.open ? 0.72 : 0.22 });
    if (!target) return;
    target.age = (target.age ?? 0) + ms / 620;
    if (target.age >= 1) return void (this.target = null);
    for (const lag of [0, 0.25]) {
      const spent = clamp((target.age - lag) / (1 - lag)), wide = mix(0.1, 0.44, 1 - (1 - spent) ** 2.4);
      if (target.age >= lag) this.#add(this.#parts.target, multiply(this.#roomAt(target), translate(0, 0.022, 0), scale(wide, 1, wide)), { tint: target.who === WRAITH ? SILVERY : GOLD, glow: 0.7, alpha: 0.75 * (1 - spent) + 0.001 });
    }
  }

  /** The middle of a slot, on the table. */
  slot(x, y) {
    const pitch = this.puzzle?.spread?.pitch ?? 0;
    return [this.origin[0] + x * pitch, this.origin[1] + y * pitch];
  }

  /** Follow something that Blood switches at once, over about a tenth of a second. */
  #ease(name, target, ms) {
    const now = this.#eased.get(name) ?? target;
    const next = Math.abs(target - now) < 0.004 ? target : now + (target - now) * (1 - Math.exp(-ms / 55));
    this.#eased.set(name, next);
    return next;
  }

  #add(mesh, model, { tint: colour = NONE, glow = 0, alpha = 1, shadow = true, whole = false } = {}) {
    if (mesh && alpha > 0.004) this.items.push({ mesh, model, tint: colour, glow, alpha, whole, shadow: shadow && alpha === 1 });
  }

  /** Pose everything for one frame. `progress` is how far a card is through turning over, `light` is what the lantern lights, `tide` is the skiff, and `glassy` is the wraith and the Looking-Glass Portals.
   * On a spread, `realms` holds all of that at once. */
  pose(state, progress, ms, time, light = null, tide = null, glassy = null, realms = null) {
    this.items = [];
    this.waters = [];
    this.moon = null;
    this.dusk = 0;
    this.lamp = null;
    this.beams = [];
    this.veils = [];
    this.sparks = [];
    this.portals = [];
    this.raised = 0;
    this.corners = [];
    const { puzzle } = this;
    if (!puzzle || !state) return;
    const single = !puzzle.spread, parts = this.#parts;
    const fold = single ? state[24] : 0, glass = single ? state[28] : 0;
    const hasKey = !single && state[3] === 1, needsKey = !single && state[4] === 1;
    const doors = state[single ? 23 : 5] === 1;
    const cards = readCards(state, single).slice(0, this.#cards.length);
    if (puzzle.spread?.cards === 3) {
      for (let slot = 0; slot < 4; slot++) {
        const [x, z] = this.slot(slot % 2, slot >> 1);
        this.#add(parts.slot, translate(x, 0, z), { shadow: false });
      }
    }

    this.#poseProps();
    const poses = cards.map((card, k) => {
      const model = this.#cards[k];
      // Blood gives the size of a turning card on screen; its angle follows from that, and from which half it is in.
      const angle = Math.acos(clamp(card.flat)) * (progress >= 0.5 ? -1 : 1), tilt = card.flat < 1 ? angle : 0;
      const stood = Math.abs(Math.sin(tilt));
      // A folded card that lies on its front lies on its flap too. One that folds there swings it underneath.
      const under = card.face === 1 ? 1 - stood / 2 : stood / 2;
      const swing = model.crease ? Math.sin(Math.PI * clamp(fold)) * (card.face === 1 ? 2.15 : 0) : 0;
      const height = TOP + 0.01 + Math.max(card.lift * 2, stood * 2.95, swing) + STACK * fold * under;
      const [x, z] = this.slot(card.x, card.y);
      const lying = multiply(translate(x, height, z), roll(tilt), turn(card.angle), card.face === 1 ? roll(Math.PI) : identity());
      // A face that is turned down flattens its walls, so that it can lie on the table or on another sheet.
      const turned = smooth(0.06, 0.55, Math.abs(tilt));
      const shown = [card.face === 0 ? 1 : turned, card.face === 1 ? 1 : turned];
      const hinge = multiply(translate(model.side * CREASE, TOP + PAPER_GAP, 0), roll(model.side * Math.PI * fold), translate(-model.side * CREASE, -TOP - PAPER_GAP, 0));
      // How far Pinholes are open: those with a single sheet around them, and those that folding doubles.
      const iris = 1 - smooth(0.04, 0.5, Math.abs(tilt)), open = [iris, iris * (1 - smooth(0.005, 0.05, fold))];
      return { card, model, tilt, open, lying, flap: multiply(lying, hinge), shown, height };
    });

    this.raised = Math.max(0, ...poses.map(({ height, tilt }) => (tilt === 0 ? height - TOP - 0.01 - STACK : 0)));
    this.corners = poses.filter(({ tilt }) => tilt !== 0)
      .flatMap(({ lying }) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => apply(lying, [x * HALF, 0, z * HALF])));
    if (realms) {
      // Where the numbers that hold for the whole table go on a single card. Those of one card are read with its own.
      if (realms[REALM.LANTERN]) light = [1, realms[REALM.UMBRA], realms[REALM.SHADED], realms[REALM.SEALS], 1];
      const k = realms[REALM.SKIFF], up = realms[REALM.SKIFF + 3] === 1;
      tide = [1, realms[REALM.HAS_SKIFF], k < 0 ? 0 : up ? cards[k].face : 1 - cards[k].face, realms[REALM.SKIFF + 1], realms[REALM.SKIFF + 2]];
      glassy = [];
      glassy[0] = realms[REALM.HAS_WRAITH];
      glassy[ACTIVE] = realms[REALM.ACTIVE];
      glassy[RIPPLE] = realms[REALM.RIPPLE];
    }
    this.#stage = { poses, fold };
    const now = { state, single, fold, glass, doors, hasKey, needsKey, ms, time, light, tide, glassy, realms, poses };
    if (light?.[0]) this.dusk = 1;
    if (realms ? realms[REALM.TIDE] : tide?.[0]) this.#poseMoon(poses, time);
    poses.forEach((pose, k) => {
      this.#poseCard(pose, k, now);
      this.#poseBelow(pose, k, now);
    });
    this.#posePieces(poses, { state, single, fold, hasKey, progress, ms, time, tide, glassy, realms });
    this.#poseGlass(poses[0], fold, glass, state);
    this.#poseMarks(ms);
    if (realms) {
      const rays = light ? this.#poseSpreadLight(poses, now) : [[], [], []];
      this.#views?.forEach((view, i) => {
        const near = poses[view.from.k], far = poses[view.to.k];
        // Both must lie face up and still. A card that turns on the table may go on turning.
        if (near.tilt || !this.#seesThrough(i, now)) return;
        const sheet = sheetOf(near), there = sheetOf(far);
        const [px, py, pz] = apply(sheet, [view.at[0], 0, view.at[1]]), [qx, qy, qz] = apply(there, [view.x, 0, view.z]);
        this.#poseMirror(view, i, { ...now, k: view.to.k }, rays[view.to.k], sheet, multiply(translate(px - qx, py - qy - DEEP, pz - qz), there));
      });
      return;
    }
    const rays = light?.[0] ? this.#poseLight(poses[0], { state, fold, light, time, tide, glassy }) : [];
    if (glassy?.[HAS_PORTAL] && poses[0].tilt === 0) {
      const { card, model } = poses[0], sheet = sheetOf(poses[0]);
      model.mirrors.forEach((mirror, i) => {
        if (mirror.from.face !== card.face || !this.#seesThrough(i, now)) return;
        this.#poseMirror(mirror, i, { ...now, k: 0 }, rays, sheet, multiply(sheet, translate(mirror.at[0] - mirror.x, -DEEP, mirror.at[1] - mirror.z)));
      });
    }
  }

  /** How lit a room of paper looks, or 0 if it is out of sight. `f` is its side of the card. */
  #litAt(room, f, { light, state, fold, realms, poses, k }) {
    if (!light?.[0]) return 0;
    if (realms) return poses[k].card.face === f ? smooth(0, 1, realms[REALM.LIT + k * SIZE * SIZE + (room % (SIZE * SIZE))]) : 0;
    let col = room % SIZE;
    const { crease } = this.#cards[0], shows = state[0];
    if (crease && fold > 0.5) {
      const flap = crease === 1 ? col >= 3 : col <= 1; // On the back.
      if (shows === 0 && f === 1 && flap) col += crease === 1 ? -1 : 1;
      else if (shows !== f || (f === 0 && col !== (crease === 1 ? 4 : 0)) || (f === 1 && flap)) return 0;
    } else if (shows !== f) return 0;
    return smooth(0, 1, light[LIT + (Math.floor(room / SIZE) % SIZE) * SIZE + col]);
  }

  /** How far the cards reach to the left (-1) or right (1) of the middle of the table, with the corners of any that turns. */
  #reach(poses, way) {
    const edge = (slot, angle) => way * this.slot(slot, 0)[0] + HALF * (Math.abs(Math.cos(angle)) + Math.abs(Math.sin(angle)));
    // An empty slot takes up its room too.
    return Math.max(edge(way > 0 ? (this.puzzle.spread?.cols ?? 1) - 1 : 0, 0), ...poses.map(({ card }) => edge(card.x, card.angle)));
  }

  /** What the Last Cartographer left lying about: always outside the cards, however they lie or turn, and in the dark. */
  #poseProps() {
    const [x, z] = this.mat;
    this.#add(this.#parts.chart, multiply(translate(-x - 1.95, 0, z - 0.25), turn(-0.42)));
    this.#add(this.#parts.dividers, multiply(translate(x + 1.95, 0, -z + 0.35), turn(0.5)));
  }

  /** The silver astrolabe on the table, to the right: its moon pulls the skiff the way that its hand points. */
  #poseMoon(poses, time) {
    const x = this.#reach(poses, 1) + MOON_GAP;
    const pulse = 1 + 0.06 * Math.sin(time * 1.1), stand = translate(x, 0, 0);
    this.#add(this.#parts.moonDial, stand);
    this.#add(this.#parts.moonCrescent, stand, { glow: 0.1 * Math.sin(time * 1.1) });
    this.moon = [x - 0.25, 0.62, 0.05, 0.62 * pulse];
    this.sparks.push({ at: [x - 0.13, 0.46, 0.06], size: 0.78, bright: 0.42 * pulse, tone: SILVER });
  }

  /** Whether the room at a place on one side is a canal, by the paper that shows there. */
  #isWater(model, face, col, row, fold) {
    let [f, c] = [face, Math.round(col)];
    const r = Math.round(row);
    if (model.crease && fold > 0.5 && face === 0) {
      const past = model.crease === 1 ? c === 2 || c === 3 : c === 1 || c === 2;
      if (past) [f, c] = [1, model.crease === 1 ? c + 1 : c - 1];
    }
    return model.layout[EDGE_BYTES + (f * SIZE + r) * SIZE + c] === WATER;
  }

  /** The beads on a side of a single card that lie in a canal, as [col, row]. */
  #sunken(model, state, face, fold) {
    return Array.from({ length: state[14] }, (_, i) => state.subarray(15 + i * 3, 18 + i * 3))
      .filter(([f, col, row]) => f === face && this.#isWater(model, face, col, row, fold)).map(([, col, row]) => [col, row]);
  }

  /** What floats or lies in the water of one side, for its ripples. `place` turns a room into a place on the table. */
  #ripples(model, face, { state, fold, tide, realms, poses }, place, k = 0) {
    const out = new Float32Array(12);
    // A single card may have water without a moon to pull at it.
    if (realms && !tide?.[0]) return out;
    let n = 0;
    if (realms) {
      const float = (at, col, row, kind, speed) => {
        // Between two cards, it is already placed on the table.
        const spot = at < 0 ? this.#onMat(col, row) : place(col, row), x = spot[0], z = spot.at(-1);
        out.set([x, z, kind, speed], 4 * n++);
      };
      const up = poses[k].card.face === face;
      const skiff = realms[REALM.SKIFF];
      if (realms[REALM.HAS_SKIFF] && (skiff < 0 ? up : skiff === k && tide[2] === face)) float(skiff, tide[3], tide[4], 2, this.#skiff.speed);
      const bead = beadOf(state), wet = bead && (bead.k < 0 ? up && this.#wetAt(poses, ...this.#onMat(bead.col, bead.row)) > 0.6
        : bead.k === k && bead.up === up && this.#isWater(model, face, bead.col, bead.row, 0));
      if (wet) float(bead.k, bead.col, bead.row, 1, 0);
      return out;
    }
    const put = (col, row, kind, speed) => {
      const [x, , z] = place(col, row);
      out.set([x, z, kind, speed], 4 * n++);
    };
    if (tide?.[1] && tide[2] === face) put(tide[3], tide[4], 2, this.#skiff.speed);
    for (const [col, row] of this.#sunken(model, state, face, fold)) put(col, row, 1, 0);
    return out;
  }

  /** A place between cards, in rooms from the middle of the first slot, on the table. */
  #onMat(col, row) {
    const [x, z] = this.slot(0, 0);
    return [x + col, z + row];
  }

  /** How much of what lies under a place on the table is a canal, from 0 to 1. It changes softly from room to room. */
  #wetAt(poses, x, z) {
    let wet = 0;
    for (const [dx, dz] of [[0, 0], [0.07, 0], [-0.07, 0], [0, 0.07], [0, -0.07], [0.14, 0], [-0.14, 0], [0, 0.14], [0, -0.14]]) {
      for (const { card, model } of poses) {
        const [mx, mz] = this.slot(card.x, card.y), [u, v] = [x + dx - mx, z + dz - mz], c = Math.cos(card.angle), s = Math.sin(card.angle);
        const col = Math.round(u * c + v * s) + 2, row = Math.round(v * c - u * s) + 2;
        if (col >= 0 && col < SIZE && row >= 0 && row < SIZE && this.#isWater(model, card.face, col, row, 0)) wet += 1 / 9;
      }
    }
    return wet;
  }

  /** The lantern beside the table, on its left. Returns where its middle is, and how its flame flickers. */
  #poseLamp(poses, time) {
    const parts = this.#parts, flicker = 1 + 0.03 * Math.sin(time * 7.3) + 0.03 * Math.sin(time * 4.1 + 1);
    const lampX = -this.#reach(poses, -1) - LAMP_GAP, stand = translate(lampX, 0, 0);
    this.#add(parts.lantern, stand);
    this.#add(parts.lanternFlame, stand, { glow: 0.3 * (flicker - 1) * 10, shadow: false });
    this.lamp = [lampX + 0.42, 0.62, 0, 0.75 * flicker];
    return [lampX, flicker];
  }

  /**
   * The light over a whole spread. A stretch lies on the sheet of its card, or over the gap between two cards. Returns the
   * beams on each card as they look, for the views through the Looking-Glass.
   */
  #poseSpreadLight(poses, { state, time, tide, realms }) {
    const [lampX, flicker] = this.#poseLamp(poses, time), rays = poses.map(() => []);
    const list = (from, count) => Array.from({ length: count }, (_, i) => {
      const [k, col0, row0, col1, row1, bright] = realms.subarray(from + i * 6, from + i * 6 + 6);
      return { k, a: [col0, row0], b: [col1, row1], bright };
    }).filter(({ bright }) => bright > 0.004);
    const sheets = poses.map((pose) => multiply(pose.lying, pose.card.face === 1 ? roll(Math.PI) : identity()));
    const lying = Math.max(...poses.filter(({ tilt }) => !tilt).map(({ height }) => height), 0);
    // A place on a sheet, or on the table for the gaps.
    const point = (k, [col, row], high) => (k < 0 ? [this.#onMat(col, row)[0], lying + TOP + high, this.#onMat(col, row)[1]] : [col - 2, TOP + high, row - 2]);
    const world = (k, at, high = 0) => (k < 0 ? point(k, at, high) : apply(sheets[k], point(k, at, high)));
    const middle = (n) => Math.abs(n - Math.round(n)) < 0.1, inside = ([col, row]) => middle(col) && middle(row);
    const near = (p, q, far) => Math.hypot(p[0] - q[0], p[2] - q[2]) < far;
    const beams = list(REALM.BEAMS, realms[REALM.BEAM_COUNT]).filter(({ k }) => k < 0 || !poses[k].tilt);
    for (const beam of beams) [beam.from, beam.to] = [world(beam.k, beam.a), world(beam.k, beam.b)];

    const pieces = poses.map(() => []), bead = beadOf(state);
    const stands = (k, up, col, row, size) => { if (k >= 0 && up) pieces[k].push([col, row, size]); };
    stands(state[8], realms[REALM.WALKER_UP] === 1, state[9], state[10], 0.17);
    if (bead) stands(bead.k, bead.up, bead.col, bead.row, 0.17);
    if (tide[1]) stands(realms[REALM.SKIFF], realms[REALM.SKIFF + 3] === 1, tide[3], tide[4], 0.24);

    beams.forEach((beam, i) => {
      const { k, a, b, bright, from, to } = beam, long = Math.hypot(b[0] - a[0], b[1] - a[1]), way = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
      const goesOn = beams.some((other) => other !== beam && near(other.from, to, 0.06)), ending = k >= 0 && inside(b);
      const spark = (at, high, size, light, tone) => this.sparks.push({ at: world(k, at, high), size, bright: light, ...(tone && { tone }) });
      const portal = (at) => k >= 0 && inside(at) && [PORTAL_A, PORTAL_B].includes(this.#tileAt(poses[k], at));
      const close = ([col, row]) => Math.hypot(col - b[0], row - b[1]) < 0.75;
      const sinks = ending && !goesOn && portal(b) && !pieces[k].some(close);
      let end = b;
      if (ending && !goesOn && !sinks) {
        const hit = pieces[k].find(close) ?? [...b, 0.17];
        const at = Math.max((hit[0] - a[0]) * way[0] + (hit[1] - a[1]) * way[1] - hit[2], 0.05);
        end = [a[0] + way[0] * at, a[1] + way[1] * at];
        spark(end, 0.2, 0.3, bright * flicker);
      } else if (ending && goesOn) spark(b, 0.14, 0.34, bright * (0.95 + 0.15 * Math.sin(time * 5 + i)));
      for (const [at, there] of [[b, sinks], [a, portal(a) && !beams.some((other) => other !== beam && near(other.to, from, 0.06))]]) {
        if (there) spark(at, 0.12, 0.5, bright * (0.8 + 0.12 * Math.sin(time * 4 + i)), VIOLET);
      }
      if (k >= 0) rays[k].push([...a, ...end, bright]);
      this.beams.push({ from: point(k, a, SKIM), to: point(k, end, SKIM), width: [0.17, 0.17], upright: 0.1, look: [bright * flicker, 0.001, ending || goesOn ? 0.001 : 0.12, 0],
        ...(k < 0 ? { table: true } : { sheet: sheets[k] }) });
      if (k < 0) {
        // It gilds the wood that shows between the cards.
        this.veils.push({ model: translate((from[0] + to[0]) / 2, 0, (from[2] + to[2]) / 2), lit: bright, alpha: 1.5, size: 0.4, height: 0.012, drift: 0, seed: 0, mist: false });
        return;
      }
      if (!this.#isWindow(poses[k], a)) return;
      const gate = world(k, a, 0.2), lens = [lampX + 0.33, LAMP_HIGH, 0];
      this.beams.push({ from: lens, to: gate, width: [0.1, 0.17], upright: 0.09, look: [bright * 0.75, 0.02, 0.001, 0], table: true });
      this.sparks.push({ at: gate, size: 0.32, bright: bright * 0.6 });
    });
    for (const { k, a, b, bright } of list(REALM.SHADOWS, realms[REALM.SHADOW_COUNT])) {
      if (k >= 0 && poses[k].tilt) continue;
      this.beams.push({ from: point(k, a, k < 0 ? 0.02 - lying - TOP + 0.01 : 0.02), to: point(k, b, k < 0 ? 0.02 - lying - TOP + 0.01 : 0.02), width: [0.2, 0.24], upright: 0,
        look: [bright * 0.62, k >= 0 && inside(a) ? 0.1 : 0.001, 0.05, 1], ...(k < 0 ? { table: true } : { sheet: sheets[k] }) });
    }
    poses.forEach((pose, k) => {
      if (pose.tilt) return;
      for (let i = 0; i < SIZE * SIZE; i++) {
        const lit = smooth(0, 1, realms[REALM.LIT + k * SIZE * SIZE + i]), at = [i % SIZE, Math.floor(i / SIZE)];
        if (lit < 0.01 || [PINHOLE, WATER, PORTAL_A, PORTAL_B].includes(this.#tileAt(pose, at))) continue;
        this.veils.push({ model: multiply(sheets[k], translate(...point(k, at, 0))), lit, alpha: 1, size: 0.47, height: 0.014, drift: 0, seed: 0, mist: false });
      }
    });
    this.sparks.push({ at: [lampX + 0.34, LAMP_HIGH, 0], size: 0.62, bright: 0.8 * flicker });
    return rays;
  }

  /** What is in a room on the side of a card that shows. */
  #tileAt({ card, model }, [col, row]) { return model.layout[EDGE_BYTES + (card.face * SIZE + Math.round(row)) * SIZE + Math.round(col)]; }

  /** Whether a place on the rim of the side that shows is a Lantern Window. */
  #isWindow({ card, model }, [col, row]) {
    const dir = row < -0.4 ? 0 : col > SIZE - 0.6 ? 1 : row > SIZE - 0.6 ? 2 : col < -0.4 ? 3 : -1;
    if (dir < 0) return false;
    return model.layout[((card.face * SIZE + Math.round(clamp(row, 0, SIZE - 1))) * SIZE + Math.round(clamp(col, 0, SIZE - 1))) * 4 + dir] === WINDOW;
  }

  /** How bright the light is that comes in by a Lantern Window. */
  #through({ dir, room }, { realms, poses, k }) {
    const at = [room % SIZE + [0, 0.5, 0, -0.5][dir], Math.floor(room / SIZE) % SIZE + [-0.5, 0, 0.5, 0][dir]];
    if (poses[k].card.face !== Math.floor(room / (SIZE * SIZE))) return 0;
    for (let i = 0; i < realms[REALM.BEAM_COUNT]; i++) {
      const [on, col, row, , , bright] = realms.subarray(REALM.BEAMS + i * 6, REALM.BEAMS + i * 6 + 6);
      if (on === k && Math.abs(col - at[0]) < 0.1 && Math.abs(row - at[1]) < 0.1) return bright;
    }
    return 0;
  }

  /**
   * The lantern itself, and everything its light makes, from the stretches that Blood traced. Returns the beams as they
   * look, as [from_col, from_row, to_col, to_row], for the views through the Looking-Glass.
   */
  #poseLight({ card, model, lying, tilt }, { state, fold, light, time, tide, glassy }) {
    const face = card.face, count = light[5], strength = light[4];
    // It moves aside for the corners of a turning card.
    const [lampX, flicker] = this.#poseLamp([{ card }], time);
    this.sheet = multiply(lying, face === 1 ? roll(Math.PI) : identity());
    if (tilt !== 0) return [];

    const point = (col, row, high) => [col - 2, TOP + this.#step(model, face, col, fold) + high, row - 2];
    const middle = (n) => Math.abs(n - Math.round(n)) < 0.1;
    const list = (from, length) => Array.from({ length }, (_, i) => light.subarray(from + i * 4, from + i * 4 + 4));
    const beams = list(BEAMS, count);
    // Where pieces really are: a beam ends on the piece, and not in the middle of the room it is crossing.
    const pieces = [...((glassy?.[WALKER_FACE] ?? face) === face ? [[state[6], state[7], 0.17]] : []), ...Array.from({ length: state[14] }, (_, i) => state.subarray(15 + i * 3, 18 + i * 3))
      .filter(([on]) => on === face).map(([, col, row]) => [col, row, 0.17])];
    if (tide?.[1] && tide[2] === face) pieces.push([tide[3], tide[4], 0.24]);
    const rays = [];
    const isPortal = (col, row) => [PORTAL_A, PORTAL_B].includes(model.layout[EDGE_BYTES + (face * SIZE + row) * SIZE + col]);
    beams.forEach(([col0, row0, col1, row1], i) => {
      const long = Math.hypot(col1 - col0, row1 - row0), way = [(col1 - col0) / long, (row1 - row0) / long];
      const entering = !middle(col0) || !middle(row0), ending = middle(col1) && middle(row1);
      const goesOn = ending && beams.some(([col, row], j) => j !== i && col === col1 && row === row1);
      const near = ([col, row]) => Math.hypot(col - col1, row - row1) < 0.75;
      // Light that enters a Looking-Glass Portal goes on from the other one.
      const sinks = ending && !goesOn && isPortal(Math.round(col1), Math.round(row1)) && !pieces.some(near);
      const struck = ending && !goesOn && !sinks;
      let end = [col1, row1];
      if (struck) {
        const hit = pieces.find(near) ?? [col1, row1, 0.17];
        const at = Math.max((hit[0] - col0) * way[0] + (hit[1] - row0) * way[1] - hit[2], 0.05);
        end = [col0 + way[0] * at, row0 + way[1] * at];
        this.sparks.push({ at: apply(this.sheet, point(end[0], end[1], 0.2)), size: 0.3, bright: strength * flicker });
      } else if (goesOn) {
        this.sparks.push({ at: apply(this.sheet, point(col1, row1, 0.14)), size: 0.34, bright: strength * (0.95 + 0.15 * Math.sin(time * 5 + i)) });
      }
      for (const [at, there] of [[[col1, row1], sinks], [[col0, row0], !entering && isPortal(Math.round(col0), Math.round(row0))]]) {
        if (there) this.sparks.push({ at: apply(this.sheet, point(...at, 0.12)), size: 0.5, bright: strength * (0.8 + 0.12 * Math.sin(time * 4 + i)), tone: VIOLET });
      }
      rays.push([col0, row0, ...end]);
      const from = point(col0, row0, SKIM), to = point(...end, SKIM);
      this.beams.push({ from, to, width: [0.17, 0.17], upright: 0.1, look: [strength * flicker, 0.001, ending ? 0.001 : 0.12, 0] });
      if (!entering) return;
      // From the lantern to the window.
      const gate = apply(this.sheet, point(col0, row0, 0.2)), lens = [lampX + 0.33, LAMP_HIGH, 0];
      this.beams.push({ from: lens, to: gate, width: [0.1, 0.17], upright: 0.09, look: [strength * 0.75, 0.02, 0.001, 0], table: true });
      this.sparks.push({ at: gate, size: 0.32, bright: strength * 0.6 });
    });
    for (const [col0, row0, col1, row1] of list(SHADOWS, light[6])) {
      const starts = middle(col0) && middle(row0);
      this.beams.push({ from: point(col0, row0, 0.02), to: point(col1, row1, 0.02), width: [0.2, 0.24], upright: 0, look: [strength * 0.62, starts ? 0.1 : 0.001, 0.05, 1] });
    }
    for (let i = 0; i < SIZE * SIZE; i++) {
      const lit = smooth(0, 1, light[LIT + i]);
      if (lit < 0.01 || model.layout[EDGE_BYTES + face * SIZE * SIZE + i] === PINHOLE || isPortal(i % SIZE, Math.floor(i / SIZE)) || this.#isWater(model, face, i % SIZE, Math.floor(i / SIZE), fold)) continue;
      this.veils.push({ model: multiply(this.sheet, translate(...point(i % SIZE, Math.floor(i / SIZE), 0))), lit, alpha: 1, size: 0.47, height: 0.014, drift: 0, seed: 0, mist: false });
    }
    this.sparks.push({ at: [lampX + 0.34, LAMP_HIGH, 0], size: 0.62, bright: 0.8 * flicker });
    return rays;
  }

  #poseCard({ card, model, lying, flap, shown, tilt, open }, k, now) {
    const { state, single, fold, ms } = now, parts = this.#parts, closing = 1 - smooth(0.6, 0.97, fold);
    this.#add(model.rest, lying);
    this.#add(model.flap, flap);
    model.faces.forEach((face, f) => {
      const sheet = f === 1 ? roll(Math.PI) : identity();
      const rise = {
        open: shown[f],
        buried: shown[f] * closing,
        flap: f === 0 ? shown[0] * closing : Math.max(shown[1] * closing, shown[0] * smooth(0.03, 0.25, fold)),
      };
      const surface = (group) => multiply(group === "flap" ? flap : lying, sheet, translate(0, TOP, 0), scale(1, Math.max(rise[group], 0.001), 1));
      for (const group of ["open", "buried", "flap"]) {
        if (rise[group] > 0.01) this.#add(face[group], surface(group));
        // A canal that is turned down, or that the flap covers, is out of sight.
        if (!face.water[group] || rise[group] <= 0.01) continue;
        const seen = multiply(lying, card.face === 1 ? roll(Math.PI) : identity());
        this.waters.push({
          mesh: face.water[group], model: surface(group),
          lit: Float32Array.from({ length: SIZE * SIZE }, (_, i) => this.#litAt(f * SIZE * SIZE + i, f, { ...now, k }) * (now.light?.[4] ?? 0)),
          pieces: this.#ripples(model, card.face, now, (col, row) => apply(seen, [col - 2, 0, row - 2]), k),
        });
      }
      if (model.crease && fold < 0.5 && rise.open > 0.01) {
        const side = f === 0 ? model.side : -model.side;
        this.#add(model.score, multiply(surface("open"), translate(side * CREASE, 0, 0)), { shadow: false });
      }

      face.moving.forEach((thing, i) => {
        if (rise[thing.group] <= 0.01) return;
        const name = `${k}.${f}.${i}`, at = multiply(surface(thing.group), thing.place);
        if (thing.kind === "lid") {
          if (open[thing.single ? 0 : 1] < 1) this.#add(parts.plug, at, { shadow: false });
        } else this.#fixture(thing, at, name, f, { ...now, k, lit: card.lit, gateRot: card.gateRot, flat: shown[f] === 1 && tilt === 0 });
      });

      // Rivets in the card's top margin: one lit for each plate weighed down on either side.
      const total = state[single ? 21 : 7];
      if (total && (single || model.plates) && rise.open > 0.01) {
        const middle = !model.crease ? (single ? 0 : 0.5) : f === 0 ? -2 * model.side : 2 * model.side;
        for (let i = 0; i < total; i++) {
          const lit = this.#ease(`rivet.${k}.${i}`, i < state[single ? 22 : 6] ? 1 : 0, ms);
          this.#add(parts.rivet, multiply(surface("open"), translate(middle + (i - (total - 1) / 2) * 0.33, 0, -(BOARD + HALF) / 2 - 0.01)), { tint: blend(DARK, GOLD, lit), glow: lit * 0.45, shadow: false });
        }
      }
    });
  }

  /** Anything on side `f` of card `k` that can move or change, standing at `at`. */
  #fixture(thing, at, name, f, now) {
    const { k, state, single, fold, glass, doors, hasKey, needsKey, lit: bridges, gateRot, flat, below, deep, light, ms, time, glassy } = now;
    const parts = this.#parts, bronze = BRONZE[f];
    if (thing.kind === "gate") {
      const open = this.#ease(name, (thing.dir + gateRot) % 4 === 0 ? 1 : 0, ms);
      const beat = 0.08 * Math.sin(time * 2.4), glow = open * (0.34 + beat);
      if (open < 0.97) this.#add(parts.arch, multiply(at, scale(1, 1 - open, 1)), { tint: blend(bronze, GOLD, open) });
      if (open > 0.05) this.#add(parts.gateLight, multiply(at, scale(1, mix(0.8, 1, open), 1)), { glow: beat - 0.6 * (1 - open), shadow: false });
      // Shut, the arrow rides high on the bar, over the side it leads to. Open, it lies in the doorway.
      this.#add(parts.chevron, multiply(at, translate(0, mix(0.236, 0.02, open), mix(-0.11, -0.02, open)), scale(1.12, 1, 1.08)), { tint: blend(ARROW[f], GOLD, open), glow });
    } else if (thing.kind === "door") {
      const open = this.#ease(name, doors ? 1 : 0, ms), colour = blend(TARNISH, GOLD, open), glow = open * 0.32;
      for (const way of [-1, 1]) {
        // The leaves glide apart, into the posts.
        const hinge = multiply(at, translate(way * 0.425, 0, 0), turn(way > 0 ? Math.PI : 0));
        this.#add(parts.leaf, multiply(hinge, scale(mix(1, 0.2, open), 1, 1)), { tint: colour, glow });
      }
      if (open < 0.95) this.#add(parts.latch, multiply(at, scale(1 - open)), { tint: blend(tint("#a88548"), GOLD, open) });
    } else if (thing.kind === "window") {
      // Lit from outside when it faces the lantern.
      const lit = below ? 0 : now.realms ? this.#through(thing, now) : this.#ease(name, (thing.dir + gateRot) % 4 === 3 ? 1 : 0, ms) * (light?.[4] ?? 0);
      this.#add(parts.window, at, { tint: blend(BRASS[f], tint("#e8a63a"), lit), glow: lit * 0.25 });
      this.#add(parts.windowPane, at, { tint: blend(NIGHT, SUNLIT, lit), glow: lit * (0.95 + 0.08 * Math.sin(time * 3.1)), shadow: false });
    } else if (thing.kind === "umbra") {
      const open = this.#ease(name, light?.[1] ? 1 : 0, ms), wide = thing.notch ? 0.72 : 1;
      const frame = multiply(at, scale(wide, 1, 1)), pulse = open * (0.2 + 0.06 * Math.sin(time * 2.1));
      for (const way of [-1, 1]) {
        const hinge = multiply(frame, translate(way * 0.405, 0, 0), turn(way > 0 ? Math.PI : 0));
        this.#add(parts.umbraLeaf, multiply(hinge, scale(mix(1, 0.14, open), 1, 1)), { glow: pulse });
      }
      if (open < 0.95) this.#add(parts.umbraBar, multiply(frame, scale(1 - open)));
      if (open > 0.05) this.#add(parts.umbraSill, multiply(frame, scale(open, 1, 1)), { glow: 0.2 + pulse, shadow: false });
    } else if (thing.kind === "tile" && thing.tile === SHADOW_SEAL) {
      const lit = below ? 0 : this.#litAt(thing.room, f, now), shade = 1 - lit;
      this.#add(parts.shadowSeal, at, { shadow: false });
      this.#add(parts.sealMoon, at, { tint: blend(SCORCHED, AMETHYST, shade), glow: shade * (0.75 + 0.15 * Math.sin(time * 1.7)) + lit * 0.12, shadow: false });
    } else if (thing.kind === "tile" && thing.tile === MIST) {
      if (below || (deep && this.#litAt(thing.room, f, now) < 0.5)) return void this.#add(parts.mistBank, at, { shadow: false });
      const lit = this.#litAt(thing.room, f, now), seed = (thing.room * 3.7) % 11;
      this.#add(parts.mistMark, at, { tint: blend(tint(f ? "#7f8bb8" : "#8d8fae"), tint("#e0a24a"), lit), glow: 0.05, shadow: false });
      if (lit > 0.985 || deep) return;
      // Its walls lie flat while it is turned down, and the mist with them.
      const height = Math.hypot(at[4], at[5], at[6]);
      // Three layers that narrow as they rise, so that it stands in the room like a bank of cloud.
      [[0.06, 0.95, 0.49, 1], [0.2, 0.85, 0.45, -1.3], [0.34, 0.75, 0.37, 0.8]].forEach(([high, alpha, size, drift], layer) =>
        this.veils.push({ model: at, lit, alpha: alpha * clamp(height * 1.5 - 0.5), size: size + 0.012 * Math.sin(time * 0.9 + seed + layer * 2), height: high + lit * 0.18, drift, seed: seed + layer * 2.3, mist: true }));
    } else if (thing.kind === "portal") {
      const flash = glassy?.[RIPPLE] ?? 0;
      // Looked at through its partner, a portal is only a mark on the floor, so that it hides nothing of its room.
      if (deep) return void this.#add(parts.portalMark, at, { glow: 0.2 + 0.1 * Math.sin(time * 1.6) + flash, shadow: false });
      const open = this.#seesThrough(thing.tile - PORTAL_A, now);
      this.#add(parts.portalGems, at, { glow: 0.12 + 0.07 * Math.sin(time * 1.6) + flash * 0.9 });
      if (!open) this.#add(parts.portalShut, at, { shadow: false });
      // One looks through only from above, and only while the card lies still.
      else if (below || !flat) this.#add(parts.portalVeil, at, { glow: 0.12 * Math.sin(time * 1.6), shadow: false });
      if (flash > 0.01 && flat && !below) {
        for (const lag of [0, 0.22]) {
          const spent = clamp(1 - flash - lag);
          if (spent > 0 || !lag) this.#add(parts.ripple, multiply(at, translate(0, 0.012, 0), scale(mix(0.4, 0.86, spent), 1, mix(0.4, 0.86, spent))), { alpha: clamp((1 - spent) * flash * 1.3 + 0.004), shadow: false });
        }
      }
    } else if (thing.kind === "amber" || thing.kind === "moon") {
      const solid = thing.kind === "amber" ? 1 - glass : glass;
      const wide = thing.notch ? 0.72 : thing.seam ? mix(1, 0.6, smooth(0.4, 0.9, fold)) : 1;
      if (solid > 0.02) this.#add(parts[thing.kind], multiply(at, scale(wide, solid, 1)));
      if (solid < 0.98) this.#add(parts[`${thing.kind}Trace`], multiply(at, scale(wide, 1, 1)), { glow: 0.12 * Math.sin(time * 2.2 + thing.place[12] + thing.place[14] * 5), shadow: false });
    } else if (thing.kind === "bridge") {
      const lit = this.#ease(name, (bridges >> thing.bit) & 1, ms);
      this.#add(parts.bridge, multiply(at, scale(1, 1, mix(0.76, 1, lit))), { tint: blend(f === 0 ? RIM : tint("#a08a5a"), GOLD, lit), glow: lit * (0.5 + 0.08 * Math.sin(time * 2)) });
    } else if (thing.kind === "tile" && thing.tile === EXIT) {
      const open = needsKey ? this.#ease(`${name}.seal`, hasKey ? 1 : 0, ms) : 1;
      if (open > 0.5) this.#add(parts.seal, multiply(at, scale(mix(0.7, 1, open * 2 - 1))), { glow: 0.12 + 0.1 * Math.sin(time * 1.9), shadow: false });
      else this.#add(parts.vault, multiply(at, scale(mix(1, 0.7, open * 2))), { shadow: false });
    } else if (thing.kind === "tile" && thing.tile === SECRET_EXIT) {
      this.#add(parts.obelisk, at, { glow: 0.12 + 0.12 * Math.sin(time * 1.3) });
    } else if (thing.kind === "tile" && thing.tile === PLATE) {
      const pressed = single ? state[26] === thing.room || state[27] === thing.room : state[18] === thing.room && state[19] === k;
      const lit = this.#ease(name, pressed ? 1 : 0, ms);
      this.#add(parts.plate, at, { tint: tint("#ffab2a", 0.45 * lit), glow: lit * 0.5, shadow: false });
    } else if (thing.kind === "tile" && thing.tile === KEY) {
      this.#add(parts.keyPrint, at, { shadow: false });
      const left = this.#ease(`${name}.key`, hasKey ? 0 : 1, ms);
      // It leans towards the player as it turns, and never shows only its edge.
      if (left > 0.05 && flat) {
        const [x, y, z] = apply(at, [0, 0, 0]);
        this.#add(parts.key, multiply(translate(x, y + 0.24 + 0.035 * Math.sin(time * 2.1), z), nod(0.3), turn(0.55 * Math.sin(time * 0.9)), scale(1.12 * left)), { glow: 0.12 });
      }
    }
  }

  /**
   * What lies under a card that can be seen through its Pinholes. Those close while the card turns over, and folded,
   * a Pinhole with two sheets under it stays shut.
   */
  #poseBelow({ card, model, lying, open }, k, now) {
    const { state, single, fold } = now, below = model.below[card.face];
    const holes = (below?.holes ?? []).map(({ x, z, single: lone }) => [x, z, HOLE * open[lone ? 0 : 1]]).filter(([, , radius]) => radius > 0);
    if (!holes.length) return;
    // From here on, things are added to what this card hides and not to the table.
    const table = this.items;
    this.items = [];
    const sheet = multiply(lying, card.face === 1 ? roll(Math.PI) : identity(), translate(0, TOP, 0)), floor = multiply(sheet, translate(0, -DEEP, 0));
    const folded = fold > 0.05, f = 1 - card.face, parts = this.#parts;
    this.#add(below.still.open, floor);
    if (folded) this.#add(below.lap, floor);
    else for (const group of ["buried", "flap"]) this.#add(below.still[group], floor);
    const pieces = this.#ripples(model, f, now, (col, row) => apply(floor, [2 - col, 0, row - 2]), k);
    const waters = ["open", ...(folded ? [] : ["buried", "flap"])].filter((group) => below.water[group])
      .map((group) => ({ mesh: below.water[group], model: floor, lit: new Float32Array(SIZE * SIZE), pieces }));
    below.moving.forEach((thing, i) => {
      if (folded && thing.group !== "open") return;
      // The glass lies on the other side, so ink down here is never seen through it. Nor do bridges down here meet.
      this.#fixture(thing, multiply(floor, thing.place), `${k}.below.${f}.${i}`, f, { ...now, k, glass: 0, lit: 0, gateRot: card.gateRot, flat: true, below: true });
    });
    const beads = single
      ? Array.from({ length: state[14] }, (_, i) => state.subarray(15 + i * 3, 18 + i * 3)).filter(([face]) => face !== card.face)
      : state[14] !== 1 && state[15] === k && (state[16] || state[17] || state[18] >= 0) ? [[f, state[16], state[17]]] : [];
    beads.forEach(([, col, row], i) => {
      const high = single || now.realms ? mix(BEAD, SUNK, this.#sink(model, f, col, row, fold)) : BEAD;
      this.#rollBead(`${k}.below.${i}`, apply(floor, [2 - col, high, row - 2]), 1);
    });
    // Each side is pulled to its own right, which is the left when seen from behind.
    const { tide } = now;
    if (tide?.[1] && tide[2] === f && (!now.realms || now.realms[REALM.SKIFF] === k)) {
      const at = apply(floor, [2 - tide[3], -WATERLINE + this.#bob(now.time), tide[4] - 2]);
      this.#add(parts.skiff, multiply(translate(...at), turn(Math.PI)));
    }
    if (now.glassy) {
      for (const traveller of this.#travellers(now, card.face)) {
        if (traveller.k === k && traveller.face === f) this.#figureBelow(floor, traveller, 2 - traveller.col, traveller.row - 2, true, now.time);
      }
    }
    this.portals.push({ mark: 1, openings: below.openings, sheet, open, holes, items: this.items, waters });
    this.items = table;
  }

  /** Whether the paper leaves both portals open, so that one shows what is under the other. */
  #seesThrough(i, { glassy, fold, realms, poses }) {
    if (realms) {
      const [k, , , , up] = realms.subarray(REALM.PORTALS + (1 - i) * 6);
      return up === 1 && poses[k].tilt === 0;
    }
    return Boolean(glassy) && fold < 0.01 && glassy[PORTALS_AT + (1 - i) * 3] >= 0;
  }

  /** Where the travellers are: whose, its card, its side of that, its place with any recoil, and how it recoils. */
  #travellers({ state, glassy, realms, poses }, shows) {
    if (realms) {
      const side = (k, up) => (k < 0 ? 0 : up ? poses[k].card.face : 1 - poses[k].card.face);
      const [k, col, row, up, bumpX, bumpY] = realms.subarray(REALM.WRAITH);
      const walker = { who: WALKER, k: state[8], face: side(state[8], realms[REALM.WALKER_UP] === 1), col: state[9], row: state[10], bump: [state[11], state[12]] };
      return realms[REALM.HAS_WRAITH] ? [walker, { who: WRAITH, k, face: side(k, up === 1), col, row, bump: [bumpX, bumpY] }] : [walker];
    }
    const list = [{ who: WALKER, k: 0, face: glassy?.[WALKER_FACE] ?? shows, col: state[6], row: state[7], bump: [state[8], state[9]] }];
    if (glassy?.[0]) list.push({ who: WRAITH, k: 0, face: glassy[WRAITH_AT], col: glassy[WRAITH_AT + 1], row: glassy[WRAITH_AT + 2], bump: [glassy[WRAITH_AT + 3], glassy[WRAITH_AT + 4]] });
    return list;
  }

  /** How high the wraith hangs over the paper. */
  #hover(time) { return 0.035 + (this.still ? 0 : 0.028 * Math.sin(time * 1.9)); }

  /** A traveller in the world under the card. `mirrored` if that shows its side of the paper from behind. */
  #figureBelow(floor, { who, bump }, x, z, mirrored, time) {
    const way = mirrored ? -1 : 1, { facing } = this.#figures[who];
    const model = multiply(floor, translate(x + bump[0] * way, who === WRAITH ? this.#hover(time) : 0, z + bump[1]), turn(facing * way));
    this.#add(who === WRAITH ? this.#parts.wraith : this.#parts.pawn, model, { glow: who === WRAITH ? 0.12 : 0.05 });
    if (who === WRAITH) this.#add(this.#parts.wraithHeart, model);
  }

  /**
   * What shows in an open Looking-Glass Portal: the few rooms round its partner on card `now.k`, on a `floor` set under it so
   * that the two portals are one hole. Whatever stands on the partner stands in the middle of the view.
   */
  #poseMirror(mirror, i, now, rays, sheet, floor) {
      const { state, single, fold, glass, time, light, k } = now, { card, model } = now.poses[k], { to, through, x, z, at } = mirror;
      const table = this.items;
      this.items = [];
      if (mirror.rim) this.#add(mirror.rim, sheet);
      const place = (col, row) => [through ? 2 - col : col - 2, row - 2];
      const near = ([px, pz], far = 1.62) => Math.abs(px - x) < far && Math.abs(pz - z) < far;
      this.#add(mirror.still, floor);
      mirror.moving.forEach((thing, n) => {
        if (thing.kind === "lid") return;
        this.#fixture(thing, multiply(floor, thing.place), `mirror.${i}.${n}`, to.face,
          { ...now, glass: through ? 0 : glass, lit: now.realms ? card.lit : 0, gateRot: card.gateRot, flat: true, below: through, deep: true });
      });
      const bead = !single && beadOf(state);
      const beads = single ? Array.from({ length: state[14] }, (_, n) => state.subarray(15 + n * 3, 18 + n * 3))
        : bead && bead.k === k && bead.up ? [[card.face, bead.col, bead.row]] : [];
      for (const [n, [face, col, row]] of beads.entries()) {
        const spot = place(col, row);
        if (face !== to.face || !near(spot)) continue;
        this.#rollBead(`mirror.${i}.${n}`, apply(floor, [spot[0], mix(BEAD, SUNK, this.#sink(model, face, col, row, fold)), spot[1]]), 1);
      }
      const skiff = now.realms?.[REALM.HAS_SKIFF] && now.realms[REALM.SKIFF] === k && now.tide[2] === to.face && place(now.tide[3], now.tide[4]);
      if (skiff && near(skiff)) this.#add(this.#parts.skiff, translate(...apply(floor, [skiff[0], this.#bob(time) - WATERLINE, skiff[1]])));
      for (const traveller of this.#travellers(now, card.face)) {
        const spot = place(traveller.col, traveller.row);
        if (traveller.k === k && traveller.face === to.face && near(spot)) this.#figureBelow(floor, traveller, ...spot, through, time);
      }
      const strength = light?.[4] ?? 0;
      if (!through && strength > 0.05) {
        for (const [col0, row0, col1, row1, bright = strength] of rays) {
          // Only the part of a beam that is within these rooms.
          const clip = (n, middle) => clamp(n - middle, -1.5, 1.5) + middle;
          const [x0, z0, x1, z1] = [clip(col0 - 2, x), clip(row0 - 2, z), clip(col1 - 2, x), clip(row1 - 2, z)], long = Math.hypot(x1 - x0, z1 - z0);
          const inside = Math.abs(x0 - (col0 - 2)) < 1e-3 || Math.abs(x1 - (col1 - 2)) < 1e-3 || Math.abs(row0 - row1) < 1e-3;
          if (long < 0.05 || !inside || !near([(x0 + x1) / 2, (z0 + z1) / 2], 1.5) || (Math.abs(row0 - row1) < 1e-3 ? Math.abs(row0 - 2 - z) : Math.abs(col0 - 2 - x)) > 1.5) continue;
          this.#add(this.#parts.ray, multiply(floor, translate(x0, SKIM, z0), turn(Math.atan2(z1 - z0, x1 - x0)), scale(long, 1, 1)), { tint: [...BRIGHT.slice(0, 3), 0.1], glow: bright - 1 });
        }
      }
      const waters = mirror.water ? [{
        mesh: mirror.water, model: floor, pieces: this.#ripples(model, to.face, now, (col, row) => { const [px, pz] = place(col, row); return apply(floor, [px, 0, pz]); }, k),
        lit: Float32Array.from({ length: SIZE * SIZE }, (_, n) => (through || !light ? 0 : this.#litAt(to.face * SIZE * SIZE + n, to.face, now) * strength)),
      }] : [];
      this.portals.push({ mark: 2 + i, openings: mirror.opening, sheet, open: [1, 1], holes: [[at[0], at[1], HOLE]], items: this.items, waters });
      this.items = table;
  }

  /** How far a bead at a place has sunk into a canal, from 0 to 1. It drops over the rim, and climbs back the same way. */
  #sink(model, face, col, row, fold) {
    const c = Math.floor(col), r = Math.floor(row), u = col - c, v = row - r;
    const wet = (x, y) => (x < SIZE && y < SIZE && this.#isWater(model, face, x, y, fold) ? 1 : 0);
    // It rolls one way at a time, so only two rooms matter.
    const [a, b, t] = u > v ? [wet(c, r), wet(c + 1, r), u] : [wet(c, r), wet(c, r + 1), v];
    return mix(a, b, smooth(0.36, 0.64, t));
  }

  #bob(time) { return this.still ? 0 : 0.007 * Math.sin(time * 2.1); }

  /** Rolls a bead to `middle` without slipping. */
  #rollBead(name, middle, size) {
    const known = this.#beads.get(name) ?? { at: middle, turned: identity() };
    const dx = middle[0] - known.at[0], dz = middle[2] - known.at[2], gone = Math.hypot(dx, dz);
    if (gone > 1e-5) {
      known.turned = multiply(spin(dz / gone, 0, -dx / gone, gone / BEAD), known.turned);
      known.at = middle;
    }
    this.#beads.set(name, known);
    this.#add(this.#parts.bead, multiply(translate(...middle), known.turned, roll(0.5), scale(size)));
  }

  /** How far above the paper a piece stands here: more on a flap that lies folded over the front. */
  #step(model, face, col, fold) {
    if (!model.crease || face === 1 || fold < 0.5) return 0;
    const past = model.side * (col - 2); // The flap comes to lie from the crease to 1.5 the other way.
    return STACK * smooth(-1.75, -1.4, past);
  }

  #posePieces(poses, { state, single, fold, hasKey, progress, ms, time, tide, glassy, realms }) {
    const parts = this.#parts;
    // Where a piece stands, and which card carries it.
    const stand = (k, face, col, row) => {
      const pose = poses[k], { model, lying, card } = pose;
      const sheet = multiply(lying, face === 1 ? roll(Math.PI) : identity());
      return { pose, sheet, at: apply(sheet, [col - 2, TOP + this.#step(model, face, col, fold), row - 2]), shown: card.face === face };
    };
    const between = (col, row) => {
      const [x, z] = this.#onMat(col, row), { cols = 1, rows = 1, pitch = 0 } = this.puzzle.spread ?? {};
      // Over the gap, a piece rises to clear the bridges.
      const gap = Math.min(cols === 2 ? Math.abs(x) : 9, rows === 2 ? Math.abs(z) : 9, pitch);
      return [x, Math.max(...poses.map((pose) => pose.height)) + TOP + (realms ? OVER_BRIDGE * smooth(0.95, 0.5, gap) : 0), z];
    };

    const beads = single
      ? Array.from({ length: state[14] }, (_, i) => ({ k: 0, face: state[15 + i * 3], col: state[16 + i * 3], row: state[17 + i * 3] }))
      : state[16] || state[17] || state[14] ? [{ k: state[15], face: null, col: state[16], row: state[17] }] : [];
    beads.forEach((bead, i) => {
      let at, size = 1, up = [0, 1, 0], high = BEAD;
      if (bead.k < 0) {
        if (state[14] !== 1) return;
        at = between(bead.col, bead.row);
        if (realms) high = mix(BEAD, SUNK, this.#wetAt(poses, at[0], at[2]));
      } else {
        const shows = poses[bead.k].card.face, face = bead.face ?? (state[14] === 1 ? shows : 1 - shows);
        const stood = stand(bead.k, face, bead.col, bead.row);
        size = stood.shown ? 1 : smooth(0.15, 0.6, Math.abs(stood.pose.tilt)); // Under a card, it is out of sight.
        if (size < 0.02) return;
        up = [stood.sheet[4], stood.sheet[5], stood.sheet[6]];
        at = stood.at;
        if (tide?.[0] || single) high = mix(BEAD, SUNK, this.#sink(poses[bead.k].model, face, bead.col, bead.row, fold));
      }
      const middle = at.map((n, axis) => n + up[axis] * high * size);
      this.#rollBead(i, middle, size);
    });

    // The skiff. Its bow always points at the moon, however the card turns beneath it.
    const [afloat, side, skiffCol, skiffRow] = tide?.[1] ? [true, tide[2], tide[3], tide[4]] : [false, 0, 0, 0];
    if (afloat) {
      const aboard = realms ? realms[REALM.SKIFF] : 0;
      const { sheet, at, shown, pose } = aboard < 0 ? { sheet: identity(), at: between(skiffCol, skiffRow), shown: true, pose: { tilt: 0 } } : stand(aboard, side, skiffCol, skiffRow);
      const skiff = this.#skiff;
      if (realms) skiff.on = [at[0], at[2]];
      const here = realms ? skiff.on : [skiffCol, skiffRow], last = skiff.at ?? here, gone = Math.hypot(here[0] - last[0], here[1] - last[1]);
      skiff.at = here;
      skiff.speed += (Math.min(gone / (Math.max(ms, 1) / 1000) / 8, 1) - skiff.speed) * (1 - Math.exp(-ms / (gone > 0 ? 40 : 260)));
      const up = [sheet[4], sheet[5], sheet[6]], size = shown ? 1 : smooth(0.15, 0.6, Math.abs(pose.tilt));
      const middle = at.map((n, axis) => n + up[axis] * (this.#bob(time) - WATERLINE));
      const pitch = this.still ? 0 : 0.03 * Math.sin(time * 1.7) + skiff.speed * 0.09;
      if (size > 0.02) this.#add(parts.skiff, multiply(translate(...middle), roll(pose.tilt), shown ? identity() : roll(Math.PI), roll(pitch), nod(this.still ? 0 : 0.035 * Math.sin(time * 1.3)), scale(size)));
    }

    // The travellers. A card that turns over takes one of them through it, and the other along on its paper.
    const shows = poses[0].card.face, rides = glassy?.[0] ? glassy[ACTIVE] : WALKER;
    const walks = single ? 0 : state[8];
    const party = single || realms ? this.#travellers({ state, glassy, realms, poses }, shows)
      : [{ who: WALKER, k: walks, face: walks < 0 ? 0 : poses[walks].card.face, col: state[9], row: state[10], bump: [state[11], state[12]] }];
    const bead = realms && beadOf(state);
    for (const { who, k, face, col, row, bump: [bumpX, bumpY] } of party) {
      let at, tilt = 0, recoil = [0, 0], perch = 0, stood = null;
      if (k < 0) {
        at = between(col, row);
        if (realms && who === WALKER) {
          const over = [];
          this.#footholds(over, poses, { at: [at[0], at[2]], recoil, bead, skiff: afloat && (realms[REALM.SKIFF + 3] === 1 || realms[REALM.SKIFF] < 0) });
          for (const [away, high, hop = 0] of over) {
            const on = smooth(0.92, 0.48, away);
            at[1] += high * on + hop * Math.sin(Math.PI * clamp((away - 0.1) / 0.85));
            perch = Math.max(perch, on);
          }
        }
      } else {
        stood = stand(k, face, col + bumpX, row + bumpY);
        ({ at } = stood);
        ({ tilt } = stood.pose);
        const s = stood.sheet;
        recoil = [s[0] * bumpX + s[8] * bumpY, s[2] * bumpX + s[10] * bumpY];
        if ((tide?.[0] || single) && who === WALKER) {
          // Stepping up onto a sunken bead, or over the skiff's rail. The step comes early enough to clear them.
          const over = [];
          if (realms) this.#footholds(over, poses, { at: [at[0], at[2]], recoil, bead, skiff: afloat && (realms[REALM.SKIFF + 3] === 1 || realms[REALM.SKIFF] < 0) });
          else for (const [c, r] of this.#sunken(poses[0].model, state, face, fold)) over.push([Math.hypot(col - c, row - r), ON_BEAD]);
          if (!realms && afloat && side === face) over.push([Math.hypot(col - skiffCol, row - skiffRow), ON_DECK, 0.2]);
          for (const [away, high, hop = 0] of over) {
            const on = smooth(0.92, 0.48, away);
            at = at.map((n, axis) => n + (axis === 1 ? high * on + hop * Math.sin(Math.PI * clamp((away - 0.1) / 0.85)) : 0));
            perch = Math.max(perch, on);
          }
        }
      }
      const own = this.#figures[who], mesh = who === WRAITH ? parts.wraith : parts.pawn;
      const look = who === WRAITH ? { glow: 0.12 + 0.05 * Math.sin(time * 1.9), alpha: 0.82, whole: true } : { glow: 0.05 };
      const stands = (model) => {
        this.#add(mesh, model, look);
        if (who === WRAITH) this.#add(parts.wraithHeart, model, { glow: 0.3 * Math.sin(time * 1.9), shadow: false });
      };
      const hover = who === WRAITH ? this.#hover(time) : 0, bob = this.still || who === WRAITH ? 0 : Math.sin(time * 2.3);
      if (stood && glassy && (!stood.shown || (tilt !== 0 && who !== rides))) {
        // It keeps its place on the paper, and is out of sight once that lies face down.
        const size = stood.shown ? 1 : smooth(0.15, 0.6, Math.abs(tilt)), { sheet } = stood;
        const way = [Math.sin(own.facing), -Math.cos(own.facing)];
        own.yaw = Math.atan2(sheet[0] * way[0] + sheet[8] * way[1], -(sheet[2] * way[0] + sheet[10] * way[1]));
        own.at = null;
        own.seen = false;
        own.stride = 0;
        if (size > 0.02 && who === WRAITH) this.#add(parts.halo, multiply(sheet, translate(col - 2, TOP + 0.01, row - 2), scale(size)), { alpha: 0.3 * size });
        if (size > 0.02) stands(multiply(sheet, translate(col - 2, TOP + hover * size, row - 2), turn(own.facing), scale(size)));
        continue;
      }
      const last = own.at ?? at, seconds = Math.max(ms, 1) / 1000;
      const dx = at[0] - last[0], dz = at[2] - last[2], gone = Math.hypot(dx, dz), speed = gone / seconds;
      own.at = at;
      own.seen = !stood || stood.shown;
      // Nobody walks this far in a frame: it came out of a Looking-Glass Portal, or a move was taken back.
      const leapt = Boolean(glassy) && gone > Math.max(0.6, seconds * (realms ? 36 : 14));
      const walking = speed > 0.25 && !recoil[0] && !recoil[1] && tilt === 0 && !leapt;
      if (walking || recoil[0] || recoil[1]) {
        const want = walking ? Math.atan2(dx, -dz) : Math.atan2(recoil[0], -recoil[1]);
        const off = Math.atan2(Math.sin(want - own.yaw), Math.cos(want - own.yaw));
        own.yaw += off * (1 - Math.exp(-ms / 45));
      }
      if (stood && tilt === 0) {
        const { sheet } = stood, way = [Math.sin(own.yaw), -Math.cos(own.yaw)];
        own.facing = Math.atan2(sheet[0] * way[0] + sheet[2] * way[1], -(sheet[8] * way[0] + sheet[10] * way[1]));
      }
      own.stride += ((walking ? Math.min(speed / 9, 1) : 0) - own.stride) * (1 - Math.exp(-ms / 40));
      // Tapping a wall tips it back from what it hit; walking leans it forward.
      const lean = own.stride * (who === WRAITH ? 0.42 : 0.3) - Math.hypot(...recoil) * 1.5;
      // While its card turns over it stays near upright, small enough to drop through the hole it stands on.
      const dip = progress > 0 && tilt !== 0 ? Math.sin(Math.PI * progress) : 0;
      const sway = dip ? -Math.sin(2 * Math.PI * progress) * -0.4 : 0;
      const model = multiply(translate(...at), translate(0, own.stride * 0.05 + hover, 0), roll(sway), turn(own.yaw), nod(-lean),
        scale((1 - 0.5 * dip ** 2) * (1 - 0.17 * perch)), scale(1 + bob * 0.006, 1 + bob * 0.018, 1 + bob * 0.006));
      if (who === WRAITH) this.#add(parts.halo, translate(at[0], at[1] + 0.01, at[2]), { alpha: 0.3 * (1 - dip) });
      stands(model);
      if (glassy?.[0] && glassy[ACTIVE] === who && state[12] !== 1) {
        // Lies at the foot of whoever has the next move.
        const beat = this.still ? 0 : Math.sin(time * 3.2), size = (1 - dip) * (1 + 0.025 * beat);
        this.#add(parts.focus, multiply(translate(at[0], at[1] + 0.012, at[2]), turn(this.still ? 0 : time * 0.5), scale(size, 1, size)),
          { tint: who === WRAITH ? SILVERY : GOLD, glow: 0.85 + 0.2 * beat, shadow: false });
      }
      if (hasKey && who === WALKER) {
        const turnAround = this.still ? 0.8 : time * 1.3, reach = 0.4;
        this.#add(parts.key, multiply(translate(at[0] + Math.cos(turnAround) * reach, at[1] + UP * 1.5 + 0.03 * Math.sin(time * 3), at[2] + Math.sin(turnAround) * reach),
          nod(0.5), turn(time * 0.8), scale(0.55)), { glow: 0.3 });
      }
    }
  }

  /** What a traveller on the table can step up on: how far away, how high, and how much of a hop it takes. */
  #footholds(over, poses, { at, recoil, bead, skiff }) {
    const x = at[0] - recoil[0], z = at[1] - recoil[1];
    if (bead && (bead.k < 0 || bead.up)) {
      const spot = bead.k < 0 ? this.#onMat(bead.col, bead.row) : apply(sheetOf(poses[bead.k]), [bead.col - 2, 0, bead.row - 2]);
      const [bx, bz] = [spot[0], spot[spot.length - 1]], wet = this.#wetAt(poses, bx, bz);
      if (wet > 0) over.push([Math.hypot(x - bx, z - bz), ON_BEAD * wet]);
    }
    if (skiff) over.push([Math.hypot(x - this.#skiff.on[0], z - this.#skiff.on[1]), ON_DECK, 0.2]);
  }

  #poseGlass(pose, fold, glass, state) {
    if (!this.puzzle.glass || glass <= 0.002) return;
    const { card, model, lying } = pose, parts = this.#parts;
    const folded = model.crease && fold > 0.5, flapLeft = (model.crease === 1) === (card.face === 0);
    const left = folded && flapLeft ? -CREASE : -HALF, right = folded && !flapLeft ? CREASE : HALF;
    const mesh = folded ? this.shortPane[flapLeft ? 0 : 1] : this.pane;
    // It comes down over the paper, and lies at the foot of the walls and pieces, so it never covers them.
    const rest = TOP + 0.012 + (folded && card.face === 0 ? STACK : 0);
    const sheet = multiply(lying, card.face === 1 ? roll(Math.PI) : identity());
    const at = multiply(sheet, translate(0, rest + (1 - glass) * 1.7, 0));
    const frame = Math.min(glass * 3, 1);
    for (const [x, z] of [[left, -HALF], [right, -HALF], [left, HALF], [right, HALF]]) {
      this.#add(parts.corner, multiply(at, translate(x, 0, z), scale((x === left ? 1 : -1) * frame, 1, (z < 0 ? 1 : -1) * frame)));
    }
    model.faces.forEach(({ moving }, f) => {
      for (const lid of moving) {
        if (lid.kind !== "lid") continue;
        // Only holes that can be seen are covered.
        const over = lid.group === "flap" ? folded ? f === 1 && card.face === 0 : f === card.face : f === card.face && !(folded && lid.group === "buried");
        if (!over) continue;
        const base = lid.group === "flap" ? pose.flap : lying;
        const place = multiply(base, f === 1 ? roll(Math.PI) : identity(), translate(0, TOP + 0.03 + (1 - glass) * 1.7, 0), lid.place);
        this.#add(parts.lidRim, multiply(place, scale(frame)));
        this.#lids.push({ mesh: parts.lid, model: multiply(place, scale(frame)), tint: NONE, glow: 0, alpha: 0.5 * glass, shadow: false });
      }
    });
    this.items.push({ mesh, model: at, tint: NONE, glow: 0, alpha: 0.26 * glass, shadow: false }, ...this.#lids.splice(0));
  }
}
