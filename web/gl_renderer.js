// Draws a scene in passes: its depth as the lantern sees it, the lit table with those shadows, and what lies below each
// open Pinhole. Glass, mist and light are laid over that. All of it goes into a picture that holds more light than a screen
// can show, which is then given its bloom and developed.

import { BANKS, BEAM, BELOW, BLUR, BRIGHT, DEVELOP, FOG, MOTE, NOISE_SIZE, OPENING, SEA, SHADOW, SHAFT, SOLID, SPARK, VEIL, WATER, link } from "./gl_shaders.js";
import { toCorners } from "./gl_gltf.js";
import { CRYSTAL, MODEL, STRIDE, buildParts, useKit } from "./gl_meshes.js";
import { lookAt, multiply, normalize, orthographic, translate } from "./gl_math.js";
import { Atlas, SEA_EDGE, SEA_LEVEL } from "./gl_atlas.js";
import { Scene } from "./gl_scene.js";

/** What to ask a canvas for. It only receives the finished picture, so it needs nothing of its own. */
export const CONTEXT = { antialias: false, depth: false, stencil: false, alpha: false };
/** Bloom is worked out at this share of the width and height. */
const BLOOM = 1 / 4;
/** Where the picture, and its bloom, are bound while they are read. */
const PICTURE = 2, GLOW = 3;
const SHADOW_SIZE = 2048;
/** Towards the lantern: beyond the table's top left corner. */
const TO_LIGHT = normalize([-0.52, 0.8, -0.36]);
const SHAFTS = [
  { from: [-10.5, 9.5, -7.5], to: [1.2, 0, -0.6], width: [0.3, 1.5], strength: 0.1 },
  { from: [-11.5, 9.5, -5.0], to: [-1.8, 0, 2.6], width: [0.2, 1.0], strength: 0.09 },
  { from: [-8.5, 9.5, -9.5], to: [4.6, 0, -2.0], width: [0.25, 1.2], strength: 0.08 },
];
const MOTES = 36;

/** The miniatures made in Baku, by file (see assets/baku/). */
export const MODELS = ["cartographer", "skiff", "lantern_prop", "moon_prop", "wraith", "key_prop", "arch_kit", "observatory_props", "atlas_props"];
/** How deep the skiff floats. Its model stands on its keel, and everything else measures from the water. */
const DRAUGHT = 0.045;
/** Which meshes of which model make each part of the scene. */
const MODEL_PARTS = {
  pawn: ["cartographer", ["torso", "cloak", "head", "arm_l", "arm_r", "lamp", "leg_l", "leg_r"]],
  skiff: ["skiff", ["skiff"], translate(0, -DRAUGHT, 0)],
  lantern: ["lantern_prop", ["lantern"]],
  lanternFlame: ["lantern_prop", ["flame"]],
  moonDial: ["moon_prop", ["astrolabe"]],
  moonCrescent: ["moon_prop", ["crescent"]],
  // Its shell is clear, and its heart shines through that.
  wraith: ["wraith", ["body", "arms", "ribbons"]],
  wraithHeart: ["wraith", ["core"]],
  // Hangs and turns about its middle.
  key: ["key_prop", ["key"], translate(0, -0.043, 0)],
  chart: ["observatory_props", ["chart"]],
  dividers: ["observatory_props", ["dividers"]],
  // What moves or changes colour. The rest of the kit is stamped into the cards.
  arch: ["arch_kit", ["gate_arch"]],
  chevron: ["arch_kit", ["gate_chevron"]],
  leaf: ["arch_kit", ["door_leaf"]],
  umbraLeaf: ["arch_kit", ["umbra_leaf"]],
  bridge: ["arch_kit", ["bridge_deck"]],
  portalGems: ["arch_kit", ["portal_gems"]],
  // The landmarks of the Atlas, each apart from the lamp in it.
  ...Object.fromEntries(["lighthouse", "spire_monument", "belfry_tower", "tidal_gate", "foundry_anvil", "confluence_cairn"].flatMap((name) => [
    [name, ["atlas_props", [name], undefined, "body"]], ...(name === "foundry_anvil" ? [] : [[`${name}Lamp`, ["atlas_props", [name], undefined, "lamp"]]]),
  ])),
};
const STAMPED = ["wall", "pillar", "gate_posts", "door_posts", "umbra_posts", "bridge_piers", "portal_frame"];
/** Cut glass is lit in its own way. */
const surfaceOf = (material) => (/crystal/i.test(material) ? CRYSTAL : MODEL);
/** Keeps only the lamp of a landmark, or all but that. */
function share(name, model, only) {
  const LAMP = -1, { floats } = toCorners(model, [name], undefined, (material) => (/lamp glass/i.test(material) ? LAMP : MODEL)), kept = [];
  for (let i = 0; i < floats.length; i += STRIDE) {
    const lamp = floats[i + 11] === LAMP;
    if (lamp === (only === "lamp")) kept.push(...floats.slice(i, i + 11), MODEL, floats[i + 12]);
  }
  if (!kept.length) throw new Error(`"${name}" has no ${only}`);
  return { floats: kept };
}

/** The models' share of the scene's parts, ready to upload. `models` has each parsed .glb by its name in MODELS. */
export function readParts(models) {
  const read = (list) => Object.fromEntries(list.map(([part, [file, names, placing, only]]) => {
    try {
      return [part, only ? share(names[0], models[file], only) : toCorners(models[file], names, placing, surfaceOf)];
    } catch (error) {
      throw new Error(`${file}.glb can not be used: ${error.message}`, { cause: error });
    }
  }));
  return { parts: read(Object.entries(MODEL_PARTS)), kit: read(STAMPED.map((name) => [name, ["arch_kit", [name]]])) };
}

export class Renderer {
  #gl;
  #programs;
  #shadow;
  #noise;
  #fogPlane;
  #shaftStrip;
  #motes;
  #parts;
  #blank;
  #screen = null;
  #sea;
  /** Whether the shadow map still holds the Atlas as it stands. */
  #shadowed = false;
  /** How light is stored, and what it is multiplied by there. */
  #light;
  scene;
  /** The table with the sea chart on it. Drawn instead of the scene, and never with it. */
  atlas;
  /** Whether to leave out bloom, softened edges and whatever else costs more than it shows. */
  crisp = false;
  /** How far the picture has sunk into the dark. */
  shade = 0;

  /**
   * Throws if the browser can not do WebGL2. `corners` is what `readParts` made of the models. They are read before this, as
   * a lost graphics context is rebuilt at once.
   */
  constructor(canvas, corners) {
    const gl = canvas.getContext("webgl2", CONTEXT);
    if (!gl) throw new Error("WebGL2 is not available");
    this.#gl = gl;
    this.canvas = canvas;
    // Half floats hold any brightness. Without them, eight bits must do, with room left for what is brighter than paper.
    const wide = gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float");
    this.packed = Boolean(gl.getExtension("EXT_color_buffer_float"));
    this.#light = wide ? { format: gl.RGBA16F, range: 1 } : { format: gl.SRGB8_ALPHA8, range: 0.4 };
    if (wide && !this.#holds(gl.RGBA16F)) this.#light = { format: gl.SRGB8_ALPHA8, range: 0.4 };
    this.#programs = Object.fromEntries(Object.entries({ shadow: SHADOW, solid: SOLID, fog: FOG, shaft: SHAFT, mote: MOTE, opening: OPENING, below: BELOW,
      beam: BEAM, veil: VEIL, spark: SPARK, bright: BRIGHT, blur: BLUR, develop: DEVELOP }).map(([name, source]) => [name, link(gl, source, this.#light.range)]));
    for (const [name, source] of [["solidCrisp", SOLID], ["developCrisp", DEVELOP]]) this.#programs[name] = link(gl, source, this.#light.range, true);
    this.#blank = gl.createVertexArray();
    this.#shadow = this.#makeShadowMap();
    this.#fogPlane = this.#flat(new Float32Array([-60, 0, -60, 60, 0, -60, 60, 0, 60, -60, 0, -60, 60, 0, 60, -60, 0, 60]), 3);
    this.#shaftStrip = this.#flat(new Float32Array(Array.from({ length: 17 }, (_, i) => [-1, i / 16, 1, i / 16]).flat()), 2);
    let seed = 11;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    this.#noise = this.#makeNoise(random);
    this.#motes = this.#flat(new Float32Array(Array.from({ length: MOTES * 4 }, random)), 4);
    this.#parts = Object.fromEntries(Object.entries({ ...buildParts(), ...corners.parts }).map(([name, builder]) => [name, this.#upload(builder)]));
    useKit(corners.kit);
    this.scene = new Scene(this.#parts, (builder) => this.#upload(builder), (mesh) => this.#release(mesh));
    this.atlas = new Atlas(this.#parts, (builder) => this.#upload(builder));
    this.#sea = this.#flat(new Float32Array(Array.from({ length: 64 }, (_, i) => [0, 0, ...[i + 1, i].flatMap((k) => [Math.cos((k / 32) * Math.PI) * SEA_EDGE, Math.sin((k / 32) * Math.PI) * SEA_EDGE])])
      .flatMap(([a, b, c, d, e, f]) => [a, SEA_LEVEL, b, c, SEA_LEVEL, d, e, SEA_LEVEL, f])), 3);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
  }

  /** Lays the fog banks over the chart and its islands. Expects blending to be on, and depth not to be written. */
  #drawBanks({ camera, time }) {
    const gl = this.#gl, { program, at } = (this.#programs.banks ??= link(gl, BANKS, this.#light.range)), { atlas } = this;
    gl.useProgram(program);
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    gl.uniformMatrix4fv(at.uView, false, camera.view);
    gl.uniform4fv(at["uBanks[0]"], atlas.banks);
    gl.uniform2fv(at["uParting[0]"], atlas.parting);
    gl.uniform1f(at.uTime, time);
    gl.uniform1i(at.uNoise, 1);
    gl.bindVertexArray(this.#sea.vao);
    for (const height of [0.14, 0.36]) {
      gl.uniform1f(at.uHeight, height);
      gl.drawArrays(gl.TRIANGLES, 0, this.#sea.count);
    }
  }

  /** The sea's program is made for the first look at the Atlas. */
  #drawSea({ camera, light, time, warmth }) {
    const gl = this.#gl, { program, at } = (this.#programs.sea ??= link(gl, SEA, this.#light.range)), { atlas } = this;
    gl.useProgram(program);
    gl.uniformMatrix4fv(at.uView, false, camera.view);
    gl.uniformMatrix4fv(at.uLight, false, light);
    gl.uniform3fv(at.uEye, camera.eye);
    gl.uniform3fv(at.uToLight, TO_LIGHT);
    gl.uniform1i(at.uShadowMap, 0);
    gl.uniform1i(at.uNoise, 1);
    gl.uniform1f(at.uTime, time);
    gl.uniform1f(at.uWarmth, warmth * (1 - 0.5 * atlas.dusk));
    gl.uniform1f(at.uEdge, SEA_EDGE);
    gl.uniform4fv(at["uIsles[0]"], atlas.isles);
    gl.uniform4fv(at.uRing, atlas.ring);
    gl.uniform3fv(at.uSweep, atlas.sweep);
    gl.uniform4fv(at.uRisen, atlas.risen);
    gl.uniform4fv(at.uBurning, atlas.burning);
    gl.uniform1f(at.uDawn, atlas.dawn);
    gl.bindVertexArray(this.#sea.vao);
    gl.drawArrays(gl.TRIANGLES, 0, this.#sea.count);
  }

  /** The canals' program is made for the first card that has any. */
  #waterProgram() { return (this.#programs.water ??= link(this.#gl, WATER, this.#light.range)); }

  /** Draws every sheet of water in a list. What they share is set once. */
  #drawWater(sheets, { camera, light, time, warmth, deep }) {
    const gl = this.#gl, { program, at } = this.#waterProgram(), { scene } = this;
    gl.useProgram(program);
    gl.uniformMatrix4fv(at.uView, false, camera.view);
    gl.uniformMatrix4fv(at.uLight, false, light);
    gl.uniform3fv(at.uEye, camera.eye);
    gl.uniform3fv(at.uToLight, TO_LIGHT);
    gl.uniform1i(at.uShadowMap, 0);
    gl.uniform1i(at.uNoise, 1);
    gl.uniform1f(at.uTime, time);
    gl.uniform1f(at.uWarmth, warmth);
    gl.uniform1f(at.uDusk, scene.dusk);
    gl.uniform1f(at.uDeep, deep ? 1 : 0);
    gl.uniform4fv(at.uLamp, (!deep && scene.lamp) || CLEAR);
    gl.uniform4fv(at.uMoon, (!deep && scene.moon) || CLEAR);
    for (const { mesh, model, lit, pieces } of sheets) {
      gl.uniformMatrix4fv(at.uModel, false, model);
      gl.uniform1fv(at["uLit[0]"], lit);
      gl.uniform4fv(at["uPieces[0]"], pieces);
      gl.bindVertexArray(mesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    }
  }

  /** Whether a format can be drawn to. */
  #holds(format) {
    const gl = this.#gl, { frame, texture } = this.#target(format, 4, 4), status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(frame);
    gl.deleteTexture(texture);
    return status === gl.FRAMEBUFFER_COMPLETE || gl.isContextLost();
  }

  /** A picture to draw into, and to read from afterwards. Leaves it bound. */
  #target(format, width, height) {
    const gl = this.#gl, texture = gl.createTexture(), frame = gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE0 + PICTURE);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { texture, frame, width, height };
  }

  /** The picture for a canvas of this size, with depth and the stencil that marks what can be seen through, and two small ones for bloom. */
  #fit(width, height) {
    const crisp = this.crisp, held = this.#screen;
    if (held?.scene.width === width && held.scene.height === height && held.crisp === crisp) return held;
    // Without bloom nothing reads the alpha, so a crisp picture needs only half the memory for the same range of light.
    const gl = this.#gl, format = crisp && this.packed && this.#light.format === gl.RGBA16F ? gl.R11F_G11F_B10F : this.#light.format;
    for (const { frame, texture } of this.#screen ? [this.#screen.scene, ...this.#screen.bloom] : []) {
      gl.deleteFramebuffer(frame);
      gl.deleteTexture(texture);
    }
    if (this.#screen) gl.deleteRenderbuffer(this.#screen.depth);
    const small = [width, height].map((n) => Math.max(1, Math.round(n * BLOOM)));
    const bloom = crisp ? [] : [this.#target(format, ...small), this.#target(format, ...small)], scene = this.#target(format, width, height), depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, width, height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, depth);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error(`The picture is not complete: 0x${status.toString(16)}`);
    return (this.#screen = { scene, bloom, depth, crisp });
  }

  /** Gives the finished scene its bloom, and develops it onto the canvas. */
  #develop({ scene, bloom: [a, b] }) {
    const gl = this.#gl, { bright, blur } = this.#programs, develop = a ? this.#programs.develop : this.#programs.developCrisp;
    const pass = (target, { program, at }, from) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target?.frame ?? null);
      gl.viewport(0, 0, target?.width ?? scene.width, target?.height ?? scene.height);
      gl.useProgram(program);
      gl.activeTexture(gl.TEXTURE0 + PICTURE);
      gl.bindTexture(gl.TEXTURE_2D, from.texture);
      gl.uniform1i(at.uScene, PICTURE);
    };
    const cover = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_STENCIL_ATTACHMENT]);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(this.#blank);
    if (a) {
      pass(a, bright, scene);
      cover();
      pass(b, blur, a);
      gl.uniform2f(blur.at.uStep, 1 / a.width, 0);
      cover();
      pass(a, blur, b);
      gl.uniform2f(blur.at.uStep, 0, 1 / a.height);
      cover();
      gl.activeTexture(gl.TEXTURE0 + GLOW);
      gl.bindTexture(gl.TEXTURE_2D, a.texture);
    }
    pass(null, develop, scene);
    gl.uniform1f(develop.at.uShade, this.shade);
    if (a) gl.uniform1i(develop.at.uBloom, GLOW);
    cover();
    // Nothing may be bound to read from while it is drawn to.
    for (const unit of [PICTURE, GLOW]) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    gl.bindVertexArray(null);
    gl.enable(gl.DEPTH_TEST);
  }

  #upload({ floats }) {
    const gl = this.#gl, vao = gl.createVertexArray(), buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(floats), gl.STATIC_DRAW);
    let offset = 0;
    [3, 3, 2, 3, 2].forEach((size, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, STRIDE * 4, offset);
      offset += size * 4;
    });
    gl.bindVertexArray(null);
    return { vao, buffer, count: floats.length / STRIDE };
  }

  #release({ vao, buffer }) {
    this.#gl.deleteVertexArray(vao);
    this.#gl.deleteBuffer(buffer);
  }

  #flat(data, size) {
    const gl = this.#gl, vao = gl.createVertexArray(), buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, size, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    return { vao, count: data.length / size };
  }

  #makeShadowMap() {
    const gl = this.#gl, texture = gl.createTexture(), frame = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE);
    for (const [name, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL],
    ]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error(`The shadow map is not complete: 0x${status.toString(16)}`);
    return { texture, frame };
  }

  #makeNoise(random) {
    const gl = this.#gl, texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    const numbers = Uint8Array.from({ length: NOISE_SIZE * NOISE_SIZE }, () => random() * 256);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, NOISE_SIZE, NOISE_SIZE, 0, gl.RED, gl.UNSIGNED_BYTE, numbers);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return texture;
  }

  /**
   * Draws what lies below inside each opening, over the finished table: the hidden side of a card in its Pinholes (mark 1),
   * and a few rooms round its partner in each Looking-Glass Portal (marks 2 and 3).
   */
  #drawBelow(camera, warmth, light, time) {
    const gl = this.#gl, { opening, below } = this.#programs;
    gl.useProgram(opening.program);
    gl.uniformMatrix4fv(opening.at.uView, false, camera.view);
    gl.useProgram(below.program);
    gl.uniformMatrix4fv(below.at.uView, false, camera.view);
    gl.uniform3fv(below.at.uEye, camera.eye);
    gl.uniform3fv(below.at.uToLight, TO_LIGHT);
    gl.uniform1f(below.at.uWarmth, warmth);
    gl.uniform1i(below.at.uNoise, 1);
    gl.enable(gl.STENCIL_TEST);
    this.scene.portals.forEach(({ mark, openings, sheet, open, holes, items, waters }, i) => {
      // The frame began with a clean one. Only the cards of a spread share a mark.
      if (i > 0 && mark === 1) gl.clear(gl.STENCIL_BUFFER_BIT);
      // Mark the openings, but not where a wall or a piece stands in front of them.
      gl.useProgram(opening.program);
      gl.uniformMatrix4fv(opening.at.uModel, false, sheet);
      gl.uniform2fv(opening.at.uOpen, open);
      gl.uniform1i(opening.at.uFar, 0);
      gl.bindVertexArray(openings.vao);
      gl.colorMask(false, false, false, false);
      gl.depthMask(false);
      gl.stencilFunc(gl.ALWAYS, mark, 0xff);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
      gl.drawArrays(gl.TRIANGLES, 0, openings.count);
      // Push the depth inside the marks as far away as it goes.
      gl.uniform1i(opening.at.uFar, 1);
      gl.depthMask(true);
      gl.depthFunc(gl.ALWAYS);
      gl.stencilFunc(gl.EQUAL, mark, 0xff);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
      gl.drawArrays(gl.TRIANGLES, 0, openings.count);
      // Draw what lies below, inside the marks only.
      gl.colorMask(true, true, true, true);
      gl.depthFunc(gl.LEQUAL);
      gl.useProgram(below.program);
      gl.uniformMatrix4fv(below.at.uSheet, false, sheet);
      gl.uniform3fv(below.at["uHoles[0]"], holes.flat());
      gl.uniform1i(below.at.uCount, holes.length);
      for (const { mesh, model, tint, glow } of items) {
        gl.uniformMatrix4fv(below.at.uModel, false, model);
        gl.uniform4fv(below.at.uTint, tint);
        gl.uniform2f(below.at.uFade, glow, 1);
        gl.bindVertexArray(mesh.vao);
        gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
      }
      if (waters.length) this.#drawWater(waters, { camera, light, time, warmth, deep: true });
    });
    gl.disable(gl.STENCIL_TEST);
  }

  /**
   * What the brass lantern lights: first what lies on the floor, then, once the glass is drawn, mist, beams and glints.
   * All of it is a few small strips and patches, read against the depth of the solid table.
   */
  #drawLight(scene, camera, time, onFloor) {
    const gl = this.#gl, { beam, veil, spark } = this.#programs, sheet = scene.sheet;
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    gl.bindVertexArray(this.#shaftStrip.vao);
    const strip = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.#shaftStrip.count);

    gl.useProgram(veil.program);
    gl.uniformMatrix4fv(veil.at.uView, false, camera.view);
    gl.uniform1i(veil.at.uNoise, 1);
    gl.uniform1f(veil.at.uTime, time);
    for (const { model, lit, alpha, size, height, drift, seed, mist } of scene.veils) {
      if (mist === onFloor) continue;
      gl.uniformMatrix4fv(veil.at.uModel, false, model);
      gl.uniform3f(veil.at.uSpread, size, height, drift);
      gl.uniform4f(veil.at.uLook, lit, alpha, seed, mist ? 1 : 0);
      strip();
    }

    // Beams bloom, and their shadows do not.
    if (!onFloor) gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    gl.useProgram(beam.program);
    gl.uniformMatrix4fv(beam.at.uView, false, camera.view);
    gl.uniform1i(beam.at.uNoise, 1);
    gl.uniform1f(beam.at.uTime, time);
    for (const { from, to, width, upright, look, table, sheet: own } of scene.beams) {
      if ((look[3] === 1) !== onFloor) continue;
      gl.uniformMatrix4fv(beam.at.uSheet, false, table ? IDENTITY : own ?? sheet);
      gl.uniform3fv(beam.at.uFrom, from);
      gl.uniform3fv(beam.at.uTo, to);
      gl.uniform4fv(beam.at.uLook, look);
      gl.uniform3f(beam.at.uShape, width[0], width[1], 0);
      strip();
      if (!upright) continue;
      gl.uniform3f(beam.at.uShape, upright, upright, 1);
      strip();
    }

    if (!onFloor && scene.sparks.length) {
      gl.useProgram(spark.program);
      gl.uniformMatrix4fv(spark.at.uView, false, camera.view);
      gl.uniform3fv(spark.at.uEye, camera.eye);
      for (const { at, size, bright, tone = AMBER_TONE } of scene.sparks) {
        gl.uniform3fv(spark.at.uTone, tone);
        gl.uniform3fv(spark.at.uAt, at);
        gl.uniform1f(spark.at.uSize, size);
        gl.uniform1f(spark.at.uBright, bright);
        strip();
      }
    }
  }

  /** Draws the scene, or the Atlas, as posed. `time` is in seconds and only drives mist, dust and the lantern's warmth. */
  draw(camera, time, scene = this.scene) {
    const gl = this.#gl, { canvas, crisp } = this, { shadow, fog, shaft, mote } = this.#programs, solid = crisp ? this.#programs.solidCrisp : this.#programs.solid;
    const reach = Math.hypot(...scene.mat) + 2.6;
    const light = multiply(orthographic(reach, 1, 40), lookAt(TO_LIGHT.map((n) => n * 18), [0, 0, 0], [0, 1, 0]));

    // Nothing on the Atlas moves while the Cartographer stands, so neither do its shadows.
    if (!(scene === this.atlas && scene.steady && this.#shadowed)) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.#shadow.frame);
      gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(shadow.program);
      gl.uniformMatrix4fv(shadow.at.uLight, false, light);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.2, 2);
      for (const { mesh, model, shadow: casts } of scene.items) {
        if (!casts) continue;
        gl.uniformMatrix4fv(shadow.at.uModel, false, model);
        gl.bindVertexArray(mesh.vao);
        gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
      this.#shadowed = scene === this.atlas && scene.steady;
    }

    const screen = this.#fit(canvas.width, canvas.height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, screen.scene.frame);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.0014, 0.0004, 0.0001, 0);
    gl.clearStencil(0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.useProgram(solid.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.#shadow.texture);
    gl.uniform1i(solid.at.uShadowMap, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.#noise);
    gl.uniform1i(solid.at.uNoise, 1);
    gl.uniformMatrix4fv(solid.at.uView, false, camera.view);
    gl.uniformMatrix4fv(solid.at.uLight, false, light);
    gl.uniform3fv(solid.at.uEye, camera.eye);
    gl.uniform3fv(solid.at.uToLight, TO_LIGHT);
    gl.uniform2fv(solid.at.uMat, scene.mat);
    const warmth = 1 + 0.3 * (scene.dawn ?? 0) + 0.02 * Math.sin(time * 1.7) + 0.014 * Math.sin(time * 4.3 + 1);
    gl.uniform1f(solid.at.uWarmth, warmth);
    gl.uniform4fv(solid.at.uLamp, scene.lamp ?? CLEAR);
    gl.uniform4fv(solid.at.uMoon, scene.moon ?? CLEAR);
    gl.uniform1f(solid.at.uDusk, scene.dusk);
    gl.uniform3fv(solid.at.uMood, scene.mood);
    const paint = ({ mesh, model, tint, glow, alpha }) => {
      gl.uniformMatrix4fv(solid.at.uModel, false, model);
      gl.uniform4fv(solid.at.uTint, tint);
      gl.uniform2f(solid.at.uFade, glow, alpha);
      gl.bindVertexArray(mesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    };
    for (const item of scene.items) if (item.alpha === 1) paint(item);
    if (scene.waters.length) {
      this.#drawWater(scene.waters, { camera, light, time, warmth, deep: false });
      gl.useProgram(solid.program);
    }
    if (scene === this.atlas) {
      this.#drawSea({ camera, light, time, warmth });
      gl.useProgram(solid.program);
    }
    // The table comes last, so that no wood is worked out where a card hides it.
    paint({ mesh: this.#parts.table, model: IDENTITY, tint: CLEAR, glow: 0, alpha: 1 });

    if (scene.portals.length) {
      this.#drawBelow(camera, warmth, light, time);
      gl.useProgram(solid.program);
    }

    gl.enable(gl.BLEND);
    gl.depthMask(false);
    if (scene === this.atlas && scene.foggy) this.#drawBanks({ camera, time });
    const glows = scene.lamp || scene.moon;
    if (glows) {
      this.#drawLight(scene, camera, time, true);
      gl.useProgram(solid.program);
    }
    // Whatever is laid over the scene leaves how much that blooms as it is.
    const over = () => gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    over();
    for (const item of scene.items) {
      if (item.alpha === 1) continue;
      if (item.whole) {
        // Only the nearest side of a solid piece of glass shows: lay down its depth before its colour.
        gl.colorMask(false, false, false, false);
        gl.depthMask(true);
        paint(item);
        gl.colorMask(true, true, true, true);
        gl.depthMask(false);
      }
      paint(item);
    }
    if (glows) {
      this.#drawLight(scene, camera, time, false);
      over();
    }

    gl.useProgram(fog.program);
    gl.uniformMatrix4fv(fog.at.uView, false, camera.view);
    gl.uniform2fv(fog.at.uMat, scene.mat);
    gl.uniform3fv(fog.at.uMood, scene.mood);
    gl.uniform1i(fog.at.uNoise, 1);
    gl.bindVertexArray(this.#fogPlane.vao);
    for (const [height, density, speed] of [[0.15, 0.4, 0.035], [0.65, 0.27, -0.05]].slice(crisp ? 2 : 0)) {
      gl.uniform1f(fog.at.uHeight, height);
      gl.uniform1f(fog.at.uDensity, density * (1 - 0.8 * (scene.dawn ?? 0)));
      gl.uniform2f(fog.at.uDrift, time * speed + height * 9, time * speed * 0.4);
      gl.drawArrays(gl.TRIANGLES, 0, this.#fogPlane.count);
    }

    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    gl.useProgram(shaft.program);
    gl.uniformMatrix4fv(shaft.at.uView, false, camera.view);
    gl.uniform3fv(shaft.at.uEye, camera.eye);
    gl.uniform1f(shaft.at.uTime, time);
    gl.uniform1i(shaft.at.uNoise, 1);
    gl.bindVertexArray(this.#shaftStrip.vao);
    SHAFTS.slice(crisp ? 3 : 0).forEach(({ from, to, width, strength }, i) => {
      const sweep = Math.sin(time * 0.17 + i * 2.1) * 0.7;
      gl.uniform3fv(shaft.at.uFrom, from);
      gl.uniform3f(shaft.at.uTo, to[0] + sweep, to[1], to[2] - sweep * 0.5);
      gl.uniform2fv(shaft.at.uWidth, width);
      gl.uniform1f(shaft.at.uStrength, strength * (0.85 + 0.15 * Math.sin(time * 0.31 + i)));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.#shaftStrip.count);
    });

    gl.useProgram(mote.program);
    gl.uniformMatrix4fv(mote.at.uView, false, camera.view);
    gl.uniform2fv(mote.at.uMat, scene.mat);
    gl.uniform1f(mote.at.uTime, time);
    gl.uniform1f(mote.at.uSize, canvas.height * 0.13);
    gl.bindVertexArray(this.#motes.vao);
    gl.drawArrays(gl.POINTS, 0, this.#motes.count);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    this.#develop(screen);
  }
}

const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const CLEAR = [0, 0, 0, 0];
const AMBER_TONE = [1, 0.7, 0.3];
