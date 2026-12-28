// What only the overworld draws: the banks of cloud over what nobody has seen yet, and the glint of a star.

import { HAZE, TO_DISPLAY } from "./gl_folded_shaders.js";
import { HEAD, NOISE } from "./gl_shaders.js";

/** How high the banks reach, and how deep they go. */
const TOP = 1.15, FOOT = -2.4;

// A sheet over the whole view, at the height of the tops of the clouds. Each pixel looks down through a few decks, so that a bank has a side
// as well as a top, and whatever stands taller than it looks out.
export const VEIL = {
  top: TOP,
  vertex: `${HEAD}
layout(location = 0) in vec2 aPlace;
uniform mat4 uView;
uniform vec4 uAt;       // The middle, and half its size.
out vec3 vWorld;
void main() {
  vWorld = vec3(uAt.x + aPlace.x * uAt.w, uAt.y, uAt.z + (aPlace.y * 2.0 - 1.0) * uAt.w);
  gl_Position = uView * vec4(vWorld, 1.0);
}`,
  fragment: `${HEAD}
in vec3 vWorld;
uniform sampler2D uSeen;  // For each cell of the map, how far its cloud has parted.
uniform vec3 uEye;
uniform vec4 uFrame;      // The part of the endless map that is shown clearly: its middle, and half its size.
uniform float uTime, uEdge, uPuff, uGrain, uSheet; // uEdge: how much of a frame of cloud there is. uPuff: cloud everywhere.
out vec4 outColour;
${NOISE}${HAZE}${TO_DISPLAY}
#ifdef CRISP
const int DECKS = 2;
#else
const int DECKS = 6;
#endif
float veiled(vec2 p) {
  float c = 1.0 - texture(uSeen, (p + 0.5) / vec2(textureSize(uSeen, 0))).r;
  vec2 over = abs(p - uFrame.xy) - uFrame.zw;
  c = max(c, uEdge * smoothstep(-0.5, 2.5, max(over.x, over.y)));
  return max(c, uPuff);
}
// The grain of the banks lies aslant to the map and to the view, and finer grain aslant to that: else its rows would show as furrows.
const mat2 ASLANT = mat2(0.79, 0.61, -0.61, 0.79), FINER = mat2(1.13, 2.34, -2.34, 1.13);
float bank(vec2 q) { return noise(q) * 0.66 + noise(FINER * q + 7.3) * 0.34; }
void main() {
  vec3 d = normalize(vWorld - uEye), sum = vec3(0.0);
  vec2 ground = uEye.xz - d.xz * (uEye.y / d.y);
  if (uPuff < 0.01 && uEdge < 0.01 && veiled(ground) < 0.02 && veiled(vWorld.xz) < 0.02) discard;
  float left = 1.0;
  for (int i = 0; i < DECKS; i++) {
    float deep = float(i) / float(DECKS - 1), high = mix(${TOP.toFixed(2)}, ${FOOT.toFixed(2)}, deep * deep);
    vec2 p = uEye.xz + d.xz * ((high - uEye.y) / d.y);
    float c = veiled(p);
    if (c < 0.03) continue;
    vec2 q = ASLANT * p * uGrain + vec2(0.55, -0.35) * deep + vec2(uTime * 0.045, uTime * 0.018);
    #ifdef CRISP
    float puff = i == 0 ? bank(q) : noise(q);
    float toward = noise(q + vec2(-0.15, 0.36));
    #else
    float puff = bank(q);
    float toward = bank(q + vec2(-0.15, 0.36));
    #endif
    float body = puff - mix(0.58, 0.10, sqrt(deep)) - (1.0 - c) * 1.25;
    if (body <= 0.0) continue;
    float lit = clamp(0.66 + (puff - toward) * 2.3 - deep * 0.55, 0.0, 1.0);
    vec3 dayCloud = mix(vec3(0.46, 0.60, 0.96), vec3(1.86, 1.62, 1.34), lit * lit * (3.0 - 2.0 * lit));
    vec3 revCloud = mix(vec3(0.06, 0.08, 0.22), vec3(0.84, 0.56, 0.32), lit * lit * (3.0 - 2.0 * lit));
    vec3 cloud = mix(dayCloud, revCloud, uSheet);
    float share = smoothstep(0.0, 0.34, body) * left;
    sum += cloud * share;
    left -= share;
    if (left < 0.03) break;
  }
  // Nothing at all shows through the heart of a bank.
  float heart = smoothstep(0.75, 1.0, veiled(ground)) * left;
  sum += mix(vec3(0.50, 0.65, 0.98), vec3(0.07, 0.09, 0.22), uSheet) * heart;
  left -= heart;
  float a = 1.0 - left;
  if (a < 0.004) discard;
  #ifdef TORUS
  sum = hazed(sum / a, -d, length(vWorld - uEye), uSheet) * a;
  #endif
  outColour = vec4(toDisplay(sum / max(a, 1e-4)) * a, a);
}`,
};

// A star, seen from anywhere: it always faces the camera.
export const GLINT = {
  vertex: `${HEAD}
layout(location = 0) in vec2 aPlace;
uniform mat4 uView;
uniform vec4 uAt;       // The middle, and half its size.
uniform vec2 uLens;
out vec2 vPlace;
void main() {
  vPlace = vec2(aPlace.x, aPlace.y * 2.0 - 1.0);
  gl_Position = uView * vec4(uAt.xyz, 1.0);
  gl_Position.xy += vPlace * uLens * uAt.w;
}`,
  fragment: `${HEAD}
in vec2 vPlace;
uniform vec4 uLook;     // Colour, and brightness.
uniform float uTime, uSeed;
out vec4 outColour;
${TO_DISPLAY}
float flare(vec2 p, float thin) { return exp(-abs(p.x) * thin) * exp(-abs(p.y) * 4.2) + exp(-abs(p.y) * thin) * exp(-abs(p.x) * 4.2); }
void main() {
  float beat = 0.5 + 0.5 * sin(uTime * 2.1 + uSeed * 5.0), r = length(vPlace);
  vec2 turned = mat2(0.7071, 0.7071, -0.7071, 0.7071) * vPlace;
  float light = flare(vPlace, 34.0) * (0.75 + 0.35 * beat) + flare(turned * 1.7, 30.0) * (0.55 - 0.3 * beat) + exp(-r * r * 26.0) * 0.8 + exp(-r * 5.5) * 0.28;
  light *= smoothstep(1.0, 0.55, r) * uLook.a;
  float white = exp(-r * r * 60.0);
  vec3 gc = mix(uLook.rgb, vec3(1.0), white * 0.7);
  #if defined(TORUS) && defined(CRISP)
  float ga = clamp(light * 0.65, 0.0, 1.0) * smoothstep(1.0, 0.35, r);
  outColour = vec4(toDisplay(gc * 1.35) * ga, ga * 0.35);
  #else
  outColour = vec4(gc * light * 1.6, light * 0.3);
  #endif
}`,
};

export const COMPOSITE = {
  vertex: `${HEAD}
out vec2 vUv;
void main() {
  vec2 at = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vUv = at * 0.5 + 0.5;
  gl_Position = vec4(at, 0.0, 1.0);
}`,
  fragment: `${HEAD}
in vec2 vUv;
uniform sampler2D uCloud;
out vec4 outColour;
void main() {
  outColour = texture(uCloud, vUv);
}`,
};
