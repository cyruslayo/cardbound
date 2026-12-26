// Draws a scene in passes: its depth as the lantern sees it, the lit table with those shadows, and what lies below each
// open Pinhole. Glass, mist and light are laid over that at the end.

import { BEAM, BELOW, FOG, MOTE, NOISE_SIZE, OPENING, SHADOW, SHAFT, SOLID, SPARK, VEIL, WATER, link } from "./gl_shaders.js";
import { toCorners } from "./gl_gltf.js";
import { STRIDE, buildParts } from "./gl_meshes.js";
import { lookAt, multiply, normalize, orthographic, translate } from "./gl_math.js";
import { Scene } from "./gl_scene.js";

/** What to ask a canvas for. The stencil buffer marks the Pinholes that can be seen through. */
export const CONTEXT = { antialias: true, depth: true, stencil: true, alpha: false };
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
export const MODELS = ["cartographer", "skiff", "lantern_prop", "moon_prop"];
/** How deep the skiff floats. Its model stands on its keel, and everything else measures from the water. */
const DRAUGHT = 0.045;
/** Which meshes of which model make each part of the scene. */
const MODEL_PARTS = {
  pawn: ["cartographer", ["cartographer"]],
  skiff: ["skiff", ["skiff"], translate(0, -DRAUGHT, 0)],
  lantern: ["lantern_prop", ["lantern"]],
  lanternFlame: ["lantern_prop", ["flame"]],
  moonDial: ["moon_prop", ["astrolabe"]],
  moonCrescent: ["moon_prop", ["crescent"]],
};

/** The models' share of the scene's parts, ready to upload. `models` has each parsed .glb by its name in MODELS. */
export function readParts(models) {
  return Object.fromEntries(Object.entries(MODEL_PARTS).map(([part, [file, names, placing]]) => {
    try {
      return [part, toCorners(models[file], names, placing)];
    } catch (error) {
      throw new Error(`${file}.glb can not be used: ${error.message}`, { cause: error });
    }
  }));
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
  scene;

  /**
   * Throws if the browser can not do WebGL2. `corners` is what `readParts` made of the models. They are read before this, as
   * a lost graphics context is rebuilt at once.
   */
  constructor(canvas, corners) {
    const gl = canvas.getContext("webgl2", CONTEXT);
    if (!gl) throw new Error("WebGL2 is not available");
    this.#gl = gl;
    this.canvas = canvas;
    this.#programs = { shadow: link(gl, SHADOW), solid: link(gl, SOLID), fog: link(gl, FOG), shaft: link(gl, SHAFT), mote: link(gl, MOTE), opening: link(gl, OPENING), below: link(gl, BELOW),
      beam: link(gl, BEAM), veil: link(gl, VEIL), spark: link(gl, SPARK), water: null };
    this.#shadow = this.#makeShadowMap();
    this.#fogPlane = this.#flat(new Float32Array([-60, 0, -60, 60, 0, -60, 60, 0, 60, -60, 0, -60, 60, 0, 60, -60, 0, 60]), 3);
    this.#shaftStrip = this.#flat(new Float32Array(Array.from({ length: 17 }, (_, i) => [-1, i / 16, 1, i / 16]).flat()), 2);
    let seed = 11;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    this.#noise = this.#makeNoise(random);
    this.#motes = this.#flat(new Float32Array(Array.from({ length: MOTES * 4 }, random)), 4);
    this.#parts = Object.fromEntries(Object.entries({ ...buildParts(), ...corners }).map(([name, builder]) => [name, this.#upload(builder)]));
    this.scene = new Scene(this.#parts, (builder) => this.#upload(builder), (mesh) => this.#release(mesh));
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
  }

  /** The canals' program is made for the first card that has any. */
  #waterProgram() { return (this.#programs.water ??= link(this.#gl, WATER)); }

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
  #drawLight(camera, time, onFloor) {
    const gl = this.#gl, { scene } = this, { beam, veil, spark } = this.#programs, sheet = scene.sheet;
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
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

  /** Draws the scene as posed. `time` is in seconds and only drives mist, dust and the lantern's warmth. */
  draw(camera, time) {
    const gl = this.#gl, { scene, canvas } = this, { shadow, solid, fog, shaft, mote } = this.#programs;
    const reach = Math.hypot(...scene.mat) + 2.6;
    const light = multiply(orthographic(reach, 1, 40), lookAt(TO_LIGHT.map((n) => n * 18), [0, 0, 0], [0, 1, 0]));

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

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.05, 0.028, 0.018, 1);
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
    const warmth = 1 + 0.02 * Math.sin(time * 1.7) + 0.014 * Math.sin(time * 4.3 + 1);
    gl.uniform1f(solid.at.uWarmth, warmth);
    gl.uniform4fv(solid.at.uLamp, scene.lamp ?? CLEAR);
    gl.uniform4fv(solid.at.uMoon, scene.moon ?? CLEAR);
    gl.uniform1f(solid.at.uDusk, scene.dusk);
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
    // The table comes last, so that no wood is worked out where a card hides it.
    paint({ mesh: this.#parts.table, model: IDENTITY, tint: CLEAR, glow: 0, alpha: 1 });

    if (scene.portals.length) {
      this.#drawBelow(camera, warmth, light, time);
      gl.useProgram(solid.program);
    }

    gl.enable(gl.BLEND);
    gl.depthMask(false);
    const glows = scene.lamp || scene.moon;
    if (glows) {
      this.#drawLight(camera, time, true);
      gl.useProgram(solid.program);
    }
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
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
      this.#drawLight(camera, time, false);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }

    gl.useProgram(fog.program);
    gl.uniformMatrix4fv(fog.at.uView, false, camera.view);
    gl.uniform2fv(fog.at.uMat, scene.mat);
    gl.uniform1i(fog.at.uNoise, 1);
    gl.bindVertexArray(this.#fogPlane.vao);
    for (const [height, density, speed] of [[0.15, 0.4, 0.035], [0.65, 0.27, -0.05]]) {
      gl.uniform1f(fog.at.uHeight, height);
      gl.uniform1f(fog.at.uDensity, density);
      gl.uniform2f(fog.at.uDrift, time * speed + height * 9, time * speed * 0.4);
      gl.drawArrays(gl.TRIANGLES, 0, this.#fogPlane.count);
    }

    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(shaft.program);
    gl.uniformMatrix4fv(shaft.at.uView, false, camera.view);
    gl.uniform3fv(shaft.at.uEye, camera.eye);
    gl.uniform1f(shaft.at.uTime, time);
    gl.uniform1i(shaft.at.uNoise, 1);
    gl.bindVertexArray(this.#shaftStrip.vao);
    SHAFTS.forEach(({ from, to, width, strength }, i) => {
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
    gl.bindVertexArray(null);
  }
}

const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const CLEAR = [0, 0, 0, 0];
const AMBER_TONE = [1, 0.7, 0.3];
