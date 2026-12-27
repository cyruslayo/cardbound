// The camera: it frames whatever is on the table, tilts between two views, and can be pushed around a little.

import { apply, clamp, invert, lookAt, mix, multiply, normalize, perspective, translate } from "./gl_math.js";

const DEGREE = Math.PI / 180;
export const DIORAMA = 57 * DEGREE, OVERHEAD = 87 * DEGREE;
const YAW = 28 * DEGREE, LOWEST = 42 * DEGREE, HIGHEST = 82 * DEGREE;
const EASE_MS = 260, FIELD = 30 * DEGREE, NEAREST = 1.7, FARTHEST = 0.8;

export class Camera {
  /** Its two views, and how far it can be pushed: the table's own, unless told otherwise. */
  limits = { diorama: DIORAMA, overhead: OVERHEAD, yaw: YAW, lowest: LOWEST, highest: HIGHEST, reach: 90 };
  yaw = 0;
  /** Where `look` turns to in the view that is not from overhead, for a table that shows itself better from a little to one side. */
  home = 0;
  pitch = DIORAMA;
  overhead = false;
  #ease = null;
  /** Half the width and depth that has to stay in view, in rooms. */
  reach = [3.1, 3.4];
  /** How high something is being lifted. The camera backs away a little to keep it in view. */
  headroom = 0;
  /** The corners of a card that is turning over, which also have to stay in view. */
  corners = [];
  /** Room for something beside the mat, to its left and to its right. */
  beside = [0, 0];
  /** How much closer than needed it stands. */
  zoom = 1;
  /** Like `zoom`, but the game's own: a card is come down to from further off. */
  approach = 1;
  /** What to come right down to, as { to: [x, y, z], t }, with `t` from 0 to 1. */
  dive = null;
  /** The share of the picture's height that is kept free at its top and bottom. */
  room = [0, 0];
  /** How far the picture is moved to the left, for what lies over its right: a share of half its width. */
  aside = 0;
  eye = [0, 10, 6];
  view = translate(0, 0, 0);

  /** Glide to one of the two views, straight on and with everything in sight. */
  look(overhead) {
    this.overhead = overhead;
    this.#ease = { yaw: this.yaw, pitch: this.pitch, zoom: this.zoom, to: overhead ? this.limits.overhead : this.limits.diorama, spent: 0 };
  }

  /** Push the view around, by angles. Leaves the overhead view if that was on. */
  drag(yaw, pitch) {
    this.#ease = null;
    this.overhead = false;
    this.yaw = clamp(this.yaw + yaw, -this.limits.yaw, this.limits.yaw);
    this.pitch = clamp(this.pitch + pitch, this.limits.lowest, this.limits.highest);
  }

  /** Come closer, or stand back, by a factor. */
  pinch(by) { this.zoom = clamp(this.zoom * by, FARTHEST, NEAREST); }

  tick(ms) {
    const ease = this.#ease;
    if (!ease) return;
    ease.spent += ms;
    const t = clamp(ease.spent / EASE_MS), along = t * t * (3 - 2 * t);
    this.yaw = mix(ease.yaw, this.overhead ? 0 : this.home, along);
    this.pitch = mix(ease.pitch, ease.to, along);
    this.zoom = mix(ease.zoom, 1, along);
    if (t === 1) this.#ease = null;
  }

  /** Stand just far enough back for the whole mat to fit, and centre it. */
  frame(aspect) {
    const [x, z] = this.reach, corners = [...this.corners];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [0, 0.55 + this.headroom * 0.8]) corners.push([sx * x, y, sz * z]);
    this.beside.forEach((far, i) => {
      if (far) for (const y of [0, i ? 0.68 : 1.16]) for (const depth of [-0.35, 0.35]) corners.push([i ? far : -far, y, depth]);
    });
    const lensAt = (distance) => perspective(FIELD, aspect, Math.max(distance * 0.25, 0.5), distance + 70), [above, under] = this.room;
    const place = (distance) => {
      const flat = Math.cos(this.pitch) * distance;
      this.eye = [Math.sin(this.yaw) * flat, Math.sin(this.pitch) * distance, Math.cos(this.yaw) * flat];
      const view = multiply(lensAt(distance), lookAt(this.eye, [0, 0, 0], [0, 1, 0]));
      const seen = corners.map((corner) => apply(view, corner));
      const span = (axis) => [Math.min(...seen.map((p) => p[axis])), Math.max(...seen.map((p) => p[axis]))];
      return { view, x: span(0), y: span(1) };
    };
    let near = 6, far = this.limits.reach;
    for (let i = 0; i < 18; i++) {
      const middle = (near + far) / 2, at = place(middle);
      if (at.x[1] - at.x[0] < 1.96 && at.y[1] - at.y[0] < 1.96 - 2 * (above + under)) far = middle;
      else near = middle;
    }
    const at = place(far / (this.zoom * this.approach));
    // Shifting the lens centres the mat without turning the camera.
    const shift = [-(at.x[0] + at.x[1]) / 2 - this.aside, under - above - (at.y[0] + at.y[1]) / 2];
    if (this.dive?.t > 0) {
      const { to, t } = this.dive, way = normalize(this.eye), close = to.map((n, i) => n + way[i] * 2.1);
      this.eye = this.eye.map((n, i) => mix(n, close[i], t));
      const look = to.map((n) => n * t);
      this.view = multiply(translate(shift[0] * (1 - t), shift[1] * (1 - t), 0), lensAt(Math.hypot(...this.eye.map((n, i) => n - look[i]))), lookAt(this.eye, look, [0, 1, 0]));
      return this.view;
    }
    this.view = multiply(translate(...shift, 0), at.view);
    return this.view;
  }

  /** The line of sight through a point on the screen, in pixels from its top left corner: { from, way }, on the table. */
  screenToWorldRay(x, y, width, height) {
    const back = invert(this.view), at = [(2 * x) / width - 1, 1 - (2 * y) / height];
    const near = apply(back, [...at, -1]), far = apply(back, [...at, 1]), way = normalize(far.map((n, i) => n - near[i]));
    return { from: near, way };
  }
}
