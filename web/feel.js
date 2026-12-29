// How the Atlas answers a hand: the still beat after a blow, the small give of the camera, and the dust, spray and gilt that fly up.
//
// Nothing in here knows a rule, and nothing in here can hold one up. Blood is told of every key at once; only the picture waits.

const TAU = Math.PI * 2, DEGREE = Math.PI / 180, FIELD = 30 * DEGREE;

// ---- Whether to go gently ----

const asked = matchMedia("(prefers-reduced-motion: reduce)"), CALM_KEY = "folded_atlas_motion_v1";
let chosen = null, forced = null;
try { chosen = { calm: true, full: false }[localStorage.getItem(CALM_KEY)] ?? null; } catch { /* Then what the system says holds. */ }
/** Whether the picture should keep still: what a check asks for, or else what the player chose, or else what the system prefers. */
export const isCalm = () => forced ?? chosen ?? asked.matches;
/** The player's own choice, kept beside the save and not in it. */
export function chooseCalm(calm) { chosen = Boolean(calm); try { localStorage.setItem(CALM_KEY, calm ? "calm" : "full"); } catch { /* It holds for as long as the page does. */ } }
/** For the checks in a browser: true, false, or null to let go of it again. */
export function forceCalm(calm) { forced = calm === null || calm === undefined ? null : Boolean(calm); }

// ---- Blows, and how the camera takes them ----

/** For each weight of blow: how long the picture stands still, and how far it is knocked, in shares of half its height. */
export const BLOWS = { light: { stop: [15, 20], knock: 0.0028, fade: 55 }, medium: { stop: [28, 35], knock: 0.006, fade: 70 }, heavy: { stop: [40, 45], knock: 0.0105, fade: 90 } };
const between = ([low, high]) => low + Math.random() * (high - low);
const MOST_KICK = 2.2, BREATH = 0.0022;

export class Feel {
  /** How long the picture still stands still, and how much time it owes the rules' own clock. */
  #stop = 0;
  #owed = 0;
  #knocks = Array.from({ length: 4 }, () => ({ age: 1e9, far: 0, x: 0, y: 0, quick: 0, fade: 1 }));
  #kicks = Array.from({ length: 3 }, () => ({ age: 1e9, by: 0, long: 1 }));
  #turn = 0;
  /** Where the camera leans to, where it is, and how fast it goes. */
  #lean = { x: 0, y: 0, u: 0, v: 0, tox: 0, toy: 0 };
  #breath = 0;
  #clock = 0;
  /** What was last asked of it, for the checks. */
  told = { light: 0, medium: 0, heavy: 0, stopped: 0, kicks: 0 };

  /** How much of a frame's time passes in the picture. What is held back is handed over again right after, so that no walk takes longer. */
  pass(ms) {
    const held = Math.min(this.#stop, ms);
    this.#stop -= held;
    this.#owed += held;
    const back = held > 0 ? 0 : Math.min(this.#owed, ms * 0.5);
    this.#owed -= back;
    return ms - held + back;
  }
  get standing() { return this.#stop > 0; }

  /** A blow from a direction on the screen: x to the right, y up. No two are quite alike. */
  blow(weight, x = 0, y = -1, share = 1) {
    this.told[weight]++;
    if (isCalm()) return;
    const { stop, knock, fade } = BLOWS[weight], own = this.#knocks[this.#turn++ % 4], angle = Math.atan2(y, x) + (Math.random() - 0.5) * 0.8;
    this.#stop = Math.max(this.#stop, between(stop));
    this.told.stopped = Math.max(this.told.stopped, this.#stop);
    own.age = 0;
    own.far = knock * share * (0.88 + Math.random() * 0.24);
    own.x = Math.cos(angle);
    own.y = Math.sin(angle);
    own.quick = 0.050 + Math.random() * 0.012;
    own.fade = fade * (0.85 + Math.random() * 0.3);
  }

  /** Opens the lens by so many degrees for a moment. */
  kick(degrees, long = 280) {
    this.told.kicks++;
    if (isCalm()) return;
    let own = this.#kicks[0];
    for (const one of this.#kicks) if (one.age / one.long > own.age / own.long) own = one;
    own.age = 0;
    own.by = degrees * (0.92 + Math.random() * 0.16);
    own.long = long;
  }

  /** Where the camera should lean, in shares of half the picture. */
  lean(x = 0, y = 0) { this.#lean.tox = x; this.#lean.toy = y; }

  /** Lets time pass for the camera. It goes on while the picture stands still, or the blow would not be felt. */
  tick(ms, { overhead = false, breathe = false } = {}) {
    const calm = isCalm(), own = this.#lean, long = Math.min(ms, 100) / 1000;
    for (const one of this.#knocks) one.age += ms;
    for (const one of this.#kicks) one.age += ms;
    this.#clock += long;
    if (calm || overhead) own.tox = own.toy = 0;
    // A critically damped spring, in short steps, so that a late frame can not throw it.
    for (let left = long; left > 0; left -= 0.016) {
      const dt = Math.min(left, 0.016), stiff = 46, damp = 2 * Math.sqrt(stiff);
      own.u += ((own.tox - own.x) * stiff - own.u * damp) * dt;
      own.v += ((own.toy - own.y) * stiff - own.v * damp) * dt;
      own.x += own.u * dt;
      own.y += own.v * dt;
    }
    if (!own.tox && !own.toy && Math.hypot(own.x, own.y) < 2e-5 && Math.hypot(own.u, own.v) < 2e-4) own.x = own.y = own.u = own.v = 0;
    const wanted = breathe && !overhead && !calm ? 1 : 0;
    // From straight above, it holds its breath at once: that view is there to be read.
    this.#breath = overhead || calm ? 0 : this.#breath + (wanted - this.#breath) * (1 - Math.exp(-ms / 900));
  }

  /** What there is to do to the picture now: [right, up, larger], or null if it stands as it should. */
  offset(aspect = 1, overhead = false) {
    if (isCalm()) return null;
    let x = overhead ? 0 : this.#lean.x, y = overhead ? 0 : this.#lean.y, wide = 0;
    for (const { age, far, x: dx, y: dy, quick, fade } of this.#knocks) {
      if (age > fade * 6) continue;
      const now = far * (overhead ? 0.4 : 1) * Math.exp(-age / fade) * Math.cos(age * quick);
      x += dx * now / aspect;
      y += dy * now;
    }
    for (const { age, by, long } of this.#kicks) {
      if (age >= long) continue;
      const t = age / long;
      // Up in the first fifth, and gently down from there.
      wide += by * (t < 0.2 ? Math.sin(t / 0.2 * Math.PI / 2) : (1 - (t - 0.2) / 0.8) ** 2);
    }
    let large = wide > 0 ? Math.tan(FIELD / 2) / Math.tan((FIELD + Math.min(wide, MOST_KICK) * (overhead ? 0.5 : 1) * DEGREE) / 2) : 1;
    if (this.#breath > 0.001) {
      large *= 1 + BREATH * this.#breath * Math.sin(this.#clock * 0.62);
      y += BREATH * 0.8 * this.#breath * Math.sin(this.#clock * 0.47 + 1);
    }
    return x || y || large !== 1 ? [x, y, large] : null;
  }

  /** The camera as it is drawn with. The one that fingers and labels go by stays where it is, and is what comes back whenever nothing stirs. */
  through(camera, aspect, overhead = false) {
    const off = this.offset(aspect, overhead);
    if (!off) return camera;
    const [x, y, large] = off, view = Float32Array.from(camera.view);
    for (let col = 0; col < 16; col += 4) {
      view[col] = view[col] * large + x * view[col + 3];
      view[col + 1] = view[col + 1] * large + y * view[col + 3];
    }
    const seen = Object.create(camera);
    Object.defineProperty(seen, "view", { value: view });
    return seen;
  }

  /** Forgets every blow. */
  rest() {
    this.#stop = this.#owed = 0;
    for (const one of [...this.#knocks, ...this.#kicks]) one.age = 1e9;
    Object.assign(this.#lean, { x: 0, y: 0, u: 0, v: 0, tox: 0, toy: 0 });
  }
}

/** A blow to something that gives: how far it has sprung, from 1 downward, after so many ms, with a small swing past the middle. */
export const spring = (age, long, swings = 1.25) => (age >= long ? 0 : Math.exp(-4.2 * age / long) * Math.cos(age / long * TAU * swings) * (1 - age / long));

// ---- What flies up ----

const MOST = 96, FLOATS = 9;
export const DUST = 0, DROP = 1, GILT = 2, SEAMING = 3, SHIMMER = 4, RIPPLE = 5;
/** Of each kind: how it falls, how the air slows it, how long it lasts, how large it is, how much it grows, and what is left of its speed where it lands. */
const KINDS = [
  { fall: 1.3, drag: 3.4, long: [0.45, 0.85], size: [0.12, 0.21], grow: 1.1, bounce: 0 },
  { fall: 6.2, drag: 0.5, long: [0.45, 0.80], size: [0.045, 0.092], grow: 0, bounce: -1 },
  { fall: -0.30, drag: 1.5, long: [0.9, 1.7], size: [0.060, 0.112], grow: -0.35, bounce: 0.3 },
  { fall: 1.7, drag: 2.3, long: [0.55, 1.05], size: [0.062, 0.118], grow: -0.2, bounce: 0.35 },
  { fall: -0.05, drag: 2.6, long: [0.4, 0.8], size: [0.060, 0.110], grow: -0.4, bounce: 0 },
  { fall: 0, drag: 0, long: [0.55, 0.65], size: [0.46, 0.50], grow: 0.5, bounce: 0 },
];
/** What things are made of. */
export const TINTS = { chalk: [0.74, 0.65, 0.53], sand: [1.00, 0.90, 0.74], sea: [0.62, 1.02, 1.06], twilight: [0.62, 0.76, 1.08], amber: [1.10, 0.52, 0.06], indigo: [0.26, 0.32, 1.00], gold: [1.20, 0.70, 0.08], violet: [0.62, 0.22, 1.30], silver: [0.72, 0.94, 1.20], emerald: [0.08, 0.85, 0.34], crimson: [1.20, 0.14, 0.12], amethyst: [0.66, 0.34, 1.20], umbra: [0.42, 0.34, 0.90] };

const VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aAt;
layout(location = 1) in vec4 aLook;
layout(location = 2) in float aKind;
uniform mat4 uView;
uniform vec2 uLens;
out vec2 vAt;
out vec4 vLook;
flat out int vKind;
void main() {
  vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  vKind = int(aKind);
  // What is behind the point is how far it has turned.
  float turned = fract(aKind) * 6.2832;
  vec2 way = vec2(cos(turned), sin(turned));
  vAt = corner;
  vLook = aLook;
  if (vKind == 5) {
    gl_Position = uView * vec4(aAt.xyz + vec3(corner.x, 0.0, corner.y) * aAt.w, 1.0);
  } else {
    gl_Position = uView * vec4(aAt.xyz, 1.0);
    gl_Position.xy += (corner.x * way + corner.y * vec2(-way.y, way.x)) * aAt.w * uLens;
  }
}`;
const FRAGMENT = `#version 300 es
precision mediump float;
in vec2 vAt;
in vec4 vLook;
flat in int vKind;
uniform float uShown;
uniform float uRange;
out vec4 oColour;
void main() {
  float round_ = length(vAt), cut = abs(vAt.x) + abs(vAt.y), alpha, light = 1.0, shine;
  if (vKind == 0) {
    // A puff of chalk with a few flat sides to it.
    float side = max(max(abs(vAt.x), abs(vAt.y)), cut * 0.72);
    alpha = smoothstep(1.0, 0.15, mix(round_, side, 0.4)) * 0.85;
    light = 0.92 + 0.14 * vAt.y;
    shine = 0.10;
  } else if (vKind == 1) {
    alpha = smoothstep(1.0, 0.72, round_);
    // Dark at the rim, as a drop is, so that it shows over the water it came from.
    light = mix(1.15, 0.50, smoothstep(0.45, 0.9, round_)) + 0.9 * smoothstep(0.5, 0.0, length(vAt - vec2(-0.25, 0.32)));
    shine = 0.10;
  } else if (vKind == 5) {
    alpha = smoothstep(1.0, 0.86, round_) * smoothstep(0.55, 0.88, round_) * 0.8 + 0.12 * smoothstep(1.0, 0.0, round_);
    shine = 0.85;
  } else {
    // Leaf and glass: a cut face, one side of it brighter, in a little glow.
    float face = smoothstep(0.72, 0.60, cut);
    alpha = max(face, 0.34 * smoothstep(1.0, 0.0, round_));
    light = mix(1.0, (vAt.x + vAt.y > 0.0 ? 1.45 : 0.92) * mix(1.0, 0.62, smoothstep(0.42, 0.62, cut)), face);
    shine = mix(0.7, vKind == 3 ? 0.05 : 0.25, face);
  }
  alpha *= vLook.a;
  vec3 colour = vLook.rgb * light;
  if (uShown > 0.5) colour = pow(min(colour, vec3(1.0)), vec3(0.4545));
  oColour = vec4(colour * alpha * uRange, alpha * (1.0 - shine));
}`;

function build(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`The motes can not be drawn: ${gl.getShaderInfoLog(shader)}`);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`The motes can not be drawn: ${gl.getProgramInfoLog(program)}`);
  return { program, at: Object.fromEntries(["uView", "uLens", "uShown", "uRange"].map((name) => [name, gl.getUniformLocation(program, name)])) };
}

/** Everything small that flies, in lists that are made once: one draw for all of it, and none at all once it has come to rest. */
export class Motes {
  active = 0;
  /** How many were ever sent up, for the checks. */
  sent = 0;
  #x = new Float32Array(MOST);
  #y = new Float32Array(MOST);
  #z = new Float32Array(MOST);
  #u = new Float32Array(MOST);
  #v = new Float32Array(MOST);
  #w = new Float32Array(MOST);
  #floor = new Float32Array(MOST);
  #age = new Float32Array(MOST);
  #long = new Float32Array(MOST);
  #size = new Float32Array(MOST);
  #r = new Float32Array(MOST);
  #g = new Float32Array(MOST);
  #b = new Float32Array(MOST);
  #spin = new Float32Array(MOST);
  #kind = new Uint8Array(MOST);
  #out = new Float32Array(MOST * FLOATS);
  #lens = new Float32Array(2);
  #lists = [this.#x, this.#y, this.#z, this.#u, this.#v, this.#w, this.#floor, this.#age, this.#long, this.#size, this.#r, this.#g, this.#b, this.#spin, this.#kind];
  #gl;
  #own;
  #vao;
  #buffer;
  #range;

  /** `range` is how bright the picture can hold a colour before it is developed. */
  constructor(gl, range = 1) {
    this.#gl = gl;
    this.#range = range;
    this.#own = build(gl);
    this.#vao = gl.createVertexArray();
    this.#buffer = gl.createBuffer();
    gl.bindVertexArray(this.#vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.#out.byteLength, gl.DYNAMIC_DRAW);
    for (const [i, size, from] of [[0, 4, 0], [1, 4, 16], [2, 1, 32]]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, FLOATS * 4, from);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
  }

  /** Sends up `count` of a kind from a place, with a speed that each keeps to within `stray`. When all are in the air, the oldest makes room. */
  emit(kind, count, x, y, z, u, v, w, stray, tint, floor = -9, wide = 0.08, large = 1) {
    const { long, size } = KINDS[kind], calm = isCalm();
    // Those who asked for calm still see what happened, only less of it.
    const many = calm && kind !== RIPPLE ? Math.ceil(count * 0.5) : Math.round(count), soft = calm ? 0.6 : 1;
    for (let n = 0; n < many; n++) {
      let i = this.active;
      if (i < MOST) this.active++;
      else {
        i = 0;
        for (let k = 1; k < MOST; k++) if (this.#age[k] / this.#long[k] > this.#age[i] / this.#long[i]) i = k;
      }
      this.sent++;
      this.#x[i] = x + (Math.random() - 0.5) * 2 * wide;
      this.#y[i] = y + (kind === RIPPLE ? 0 : Math.random() * wide * 0.5);
      this.#z[i] = z + (Math.random() - 0.5) * 2 * wide;
      this.#u[i] = (u + (Math.random() - 0.5) * 2 * stray) * soft;
      this.#v[i] = (v * (0.7 + Math.random() * 0.6)) * soft;
      this.#w[i] = (w + (Math.random() - 0.5) * 2 * stray) * soft;
      this.#floor[i] = floor;
      this.#age[i] = 0;
      this.#long[i] = between(long);
      this.#size[i] = between(size) * large;
      const pale = 0.92 + Math.random() * 0.16;
      this.#r[i] = tint[0] * pale;
      this.#g[i] = tint[1] * pale;
      this.#b[i] = tint[2] * pale;
      this.#spin[i] = Math.random();
      this.#kind[i] = kind;
    }
  }

  /** Sends them out in a ring over the ground. */
  ring(kind, count, x, y, z, fast, up, tint, floor = -9, from = 0.12, large = 1) {
    const first = Math.random() * TAU, many = Math.max(count, 1);
    for (let n = 0; n < many; n++) {
      const angle = first + n / many * TAU, c = Math.cos(angle), s = Math.sin(angle), own = fast * (0.92 + Math.random() * 0.16);
      if (isCalm() && n % 2) continue;
      this.emit(kind, 1, x + c * from, y, z + s * from, c * own, up, s * own, 0.05, tint, floor, 0.01, large);
    }
  }

  clear() { this.active = 0; }

  tick(ms) {
    const dt = Math.min(ms, 100) / 1000;
    if (!dt) return;
    for (let i = 0; i < this.active; i++) {
      const kind = KINDS[this.#kind[i]];
      this.#age[i] += dt;
      const slow = Math.exp(-kind.drag * dt);
      this.#v[i] = (this.#v[i] - kind.fall * dt) * slow;
      this.#u[i] *= slow;
      this.#w[i] *= slow;
      this.#x[i] += this.#u[i] * dt;
      this.#y[i] += this.#v[i] * dt;
      this.#z[i] += this.#w[i] * dt;
      if (this.#y[i] < this.#floor[i] && this.#v[i] < 0) {
        this.#y[i] = this.#floor[i];
        // A drop is gone where it falls. Everything else skips once, or lies down.
        if (kind.bounce < 0) this.#age[i] = this.#long[i];
        this.#v[i] *= -kind.bounce;
        this.#u[i] *= 0.55;
        this.#w[i] *= 0.55;
      }
      if (this.#age[i] < this.#long[i]) continue;
      // The last one takes its place, and is looked at next.
      const last = --this.active;
      if (last !== i) for (const list of this.#lists) list[i] = list[last];
      i--;
    }
  }

  /** Draws them all at once, and returns how many draws that took. Blending has to be on. `shown`: the picture goes to the screen as it is, and is not developed. */
  draw(view, shown = false) {
    if (!this.active) return 0;
    const gl = this.#gl, out = this.#out, { program, at } = this.#own;
    for (let i = 0, to = 0; i < this.active; i++, to += FLOATS) {
      const kind = this.#kind[i], t = this.#age[i] / this.#long[i], twinkle = kind === GILT || kind === SHIMMER ? 0.78 + 0.22 * Math.sin(this.#age[i] * 17 + this.#spin[i] * TAU) : 1;
      out[to] = this.#x[i];
      out[to + 1] = this.#y[i];
      out[to + 2] = this.#z[i];
      out[to + 3] = this.#size[i] * (1 + KINDS[kind].grow * t);
      out[to + 4] = this.#r[i];
      out[to + 5] = this.#g[i];
      out[to + 6] = this.#b[i];
      out[to + 7] = Math.min(t * 12, 1) * (1 - t * t) * twinkle;
      out[to + 8] = kind + Math.min((this.#spin[i] + t * 0.35) % 1, 0.999);
    }
    // How large a unit is on the screen, whichever way the camera looks: the lens without what shifts it.
    for (const row of [0, 1]) {
      const [a, b, c] = [view[row], view[4 + row], view[8 + row]], [p, q, r] = [view[3], view[7], view[11]], along = (a * p + b * q + c * r) / (p * p + q * q + r * r || 1);
      this.#lens[row] = Math.hypot(a - along * p, b - along * q, c - along * r);
    }
    gl.useProgram(program);
    gl.uniformMatrix4fv(at.uView, false, view);
    gl.uniform2fv(at.uLens, this.#lens);
    gl.uniform1f(at.uShown, shown ? 1 : 0);
    gl.uniform1f(at.uRange, shown ? 1 : this.#range);
    gl.bindVertexArray(this.#vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, out, 0, this.active * FLOATS);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.active);
    gl.bindVertexArray(null);
    return 1;
  }

  free() {
    const gl = this.#gl;
    gl.deleteProgram(this.#own.program);
    gl.deleteVertexArray(this.#vao);
    gl.deleteBuffer(this.#buffer);
  }
}

// ---- What a room can be done in ----

/** The fewest moves for each room of the Atlas, by its slot, as `folded_referee_deepen` in cardbound.wasm finds them. A room that is not here has no par to beat. */
export const PARS = [21, 22, 23, 21, 16, 27, 17, 12, 26, 27, 14, 24, 21, 23, 26, 25, 19, 16, 14, 17, 7, 10, 9, 7, 15, 7, 7, 11, 12, 14, 10, 12, 12, 6, 15, 9, 23, 26, 16, 11, 6, 8, 7, 11, 15, 12, 10, 7, 6, 11, 11, 15, 10, 8, 13, 7, 11, 9, 9, 11, 19, 14, 16, 15, 15, 11, 8, 10, 12, 7, 6, 12, 6, 16, 11, 12, 20, 16, 8, 14, 22];
