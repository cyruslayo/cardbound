// The Brass Observatory Key, lying flat along x with its bow at -x, as the old one did. Its middle is half its thickness up.
import { deliver, finish, lathe, material, occlude, place, plate, reset, tube } from "./lib/kit.js";

await reset(params);
const brass = material("Brass", "#f2b43a", { metal: 1, rough: 0.24, glow: 0 });
const pale = material("Pale brass", "#ffdf8c", { metal: 1, rough: 0.2 });

const ring = (x, y, r, thick) => place(tube(Array.from({ length: 8 }, (_, i) => [Math.cos((i / 8) * Math.PI * 2) * r, Math.sin((i / 8) * Math.PI * 2) * r, 0]), thick, brass, { fine: 0, loop: true, crease: 25 }), { at: [x, y, 0] });
/** A collar about the shank, which runs along x. */
const collar = (x, r, long, made) => place(lathe([[0, 0], [r, 0], [r, long], [0, long]], made, { sides: 6, crease: 25 }), { at: [x, 0, 0], turn: [0, Math.PI / 2, 0] });
const key = finish("key", [
  // A trefoil bow round a pale boss.
  ring(-0.245, 0, 0.055, 0.0185), ring(-0.165, 0.063, 0.052, 0.0185), ring(-0.165, -0.063, 0.052, 0.0185),
  place(lathe([[0, -0.024], [0.03, -0.012], [0.03, 0.012], [0, 0.024]], pale, { sides: 6, crease: 20 }), { at: [-0.17, 0, 0] }),
  collar(-0.105, 0.043, 0.02, pale), collar(-0.075, 0.034, 0.016, brass),
  place(lathe([[0, 0], [0.023, 0], [0.023, 0.33], [0.012, 0.35], [0, 0.35]], brass, { sides: 6, crease: 25 }), { at: [-0.06, 0, 0], turn: [0, Math.PI / 2, 0] }),
  collar(0.115, 0.032, 0.014, pale),
  // The bit: two wards, cut with notches.
  place(plate([[0.152, 0.015], [0.262, 0.015], [0.262, 0.132], [0.232, 0.132], [0.232, 0.092], [0.214, 0.092], [0.214, 0.142], [0.18, 0.142], [0.18, 0.07], [0.152, 0.07]], 0.03, brass, { bevel: 0.0055 }), { at: [0, 0, -0.015] }),
]);
occlude([key], { reach: 0.1, strength: 0.7, table: false });
return await deliver([key], { ...params, triangles: 450, look: [0, 0, 0], far: 1.1 });
