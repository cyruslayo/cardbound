// What only the overworld draws: the banks of cloud over what nobody has seen yet, and the glint of a star.

import { HAZE, TO_DISPLAY, onTorusInstanced } from "./gl_folded_shaders.js";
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
uniform float uTime, uSheet;
out vec4 outColour;
${NOISE}${HAZE}${TO_DISPLAY}
#ifdef CRISP
const int DECKS = 2;
#else
const int DECKS = 6;
#endif
float veiled(vec2 p) { return 1.0 - texture(uSeen, (p + 0.5) / vec2(textureSize(uSeen, 0))).r; }
// The grain of the banks lies aslant to the map and to the view, and finer grain aslant to that: else its rows would show as furrows.
const mat2 ASLANT = mat2(0.79, 0.61, -0.61, 0.79), FINER = mat2(1.13, 2.34, -2.34, 1.13);
float bank(vec2 q) { return noise(q) * 0.66 + noise(FINER * q + 7.3) * 0.34; }
void main() {
  vec3 d = normalize(vWorld - uEye), sum = vec3(0.0);
  vec2 ground = uEye.xz - d.xz * (uEye.y / d.y);
  if (veiled(ground) < 0.02 && veiled(vWorld.xz) < 0.02) discard;
  float left = 1.0;
  for (int i = 0; i < DECKS; i++) {
    float deep = float(i) / float(DECKS - 1), high = mix(${TOP.toFixed(2)}, ${FOOT.toFixed(2)}, deep * deep);
    vec2 p = uEye.xz + d.xz * ((high - uEye.y) / d.y);
    float c = veiled(p);
    if (c < 0.03) continue;
    vec2 q = ASLANT * p * 0.46 + vec2(0.55, -0.35) * deep + vec2(uTime * 0.045, uTime * 0.018);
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
#ifdef INSTANCED
layout(location = 1) in vec4 aAt;      // The middle, and half its size.
layout(location = 2) in vec4 aLook;    // Colour, and brightness.
layout(location = 3) in vec4 aStyle;   // Seed, -, -, -
#else
uniform vec4 uAt;       // The middle, and half its size.
#endif
uniform mat4 uView;
uniform vec2 uLens;
out vec2 vPlace;
#ifdef INSTANCED
flat out vec4 vLook;
flat out float vSeed;
#endif
void main() {
#ifdef INSTANCED
  vec4 at4 = aAt;
#else
  vec4 at4 = uAt;
#endif
  vPlace = vec2(aPlace.x, aPlace.y * 2.0 - 1.0);
  gl_Position = uView * vec4(at4.xyz, 1.0);
  gl_Position.xy += vPlace * uLens * at4.w;
#ifdef INSTANCED
  vLook = aLook;
  vSeed = aStyle.x;
#endif
}`,
  fragment: `${HEAD}
in vec2 vPlace;
#ifdef INSTANCED
flat in vec4 vLook;
flat in float vSeed;
#else
uniform vec4 uLook;     // Colour, and brightness.
uniform float uSeed;
#endif
uniform float uTime;
out vec4 outColour;
${TO_DISPLAY}
float flare(vec2 p, float thin) { return exp(-abs(p.x) * thin) * exp(-abs(p.y) * 4.2) + exp(-abs(p.y) * thin) * exp(-abs(p.x) * 4.2); }
void main() {
#ifdef INSTANCED
  vec4 look = vLook;
  float seed = vSeed;
#else
  vec4 look = uLook;
  float seed = uSeed;
#endif
  float beat = 0.5 + 0.5 * sin(uTime * 2.1 + seed * 5.0), r = length(vPlace);
  #if defined(TORUS) && defined(CRISP)
  if (r > 0.84) discard; // Less than half a step of 8-bit colour: nothing of it would be seen.
  #endif
  vec2 turned = mat2(0.7071, 0.7071, -0.7071, 0.7071) * vPlace;
  float light = flare(vPlace, 34.0) * (0.75 + 0.35 * beat) + flare(turned * 1.7, 30.0) * (0.55 - 0.3 * beat) + exp(-r * r * 26.0) * 0.8 + exp(-r * 5.5) * 0.28;
  light *= smoothstep(1.0, 0.55, r) * look.a;
  float white = exp(-r * r * 60.0);
  vec3 gc = mix(look.rgb, vec3(1.0), white * 0.7);
  #if defined(TORUS) && defined(CRISP)
  float ga = clamp(light * 0.65, 0.0, 1.0) * smoothstep(1.0, 0.35, r);
  outColour = vec4(toDisplay(gc * 1.35) * ga, ga * 0.35);
  #else
  outColour = vec4(gc * light * 1.6, light * 0.3);
  #endif
}`,
};

// Far overworld vistas: the same packed vertex layout as DAY_SOLID, drawn in one instanced call per piece with
// back-face culling, radial uHaze mist and the vertical under-island fade. No shadow-map, metal or beam fetches.
const VISTA_SOURCE = {
  vertex: `${HEAD}
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aPlace;
layout(location = 3) in vec3 aColour;
layout(location = 4) in vec2 aSurface;
#ifdef INSTANCED
layout(location = 5) in mat4 aInstanceModel;
layout(location = 9) in vec4 aInstanceTintGlow;
#endif
uniform mat4 uView;
out vec3 vWorld, vNormal, vColour;
out vec2 vPlace;
flat out vec2 vSurface;
out float vInstGlow;
void main() {
#ifdef INSTANCED
  mat4 placing = aInstanceModel;
#else
  mat4 placing = mat4(1.0);
#endif
  vec4 world = placing * vec4(aPosition, 1.0);
  vec3 stretch = vec3(dot(placing[0], placing[0]), dot(placing[1], placing[1]), dot(placing[2], placing[2]));
  vNormal = mat3(placing) * (aNormal / max(stretch, 1e-6));
  vWorld = world.xyz;
#ifdef INSTANCED
  vColour = aColour * aInstanceTintGlow.rgb;
  vInstGlow = aInstanceTintGlow.a;
#else
  vColour = aColour;
  vInstGlow = 0.0;
#endif
  vPlace = aPlace;
  vSurface = aSurface;
  gl_Position = uView * world;
}`,
  fragment: `${HEAD}
in vec3 vWorld, vNormal, vColour;
in vec2 vPlace;
flat in vec2 vSurface;
in float vInstGlow;
uniform vec3 uEye, uToLight;
uniform float uSheet;
out vec4 outColour;
${HAZE}${TO_DISPLAY}
void main() {
  vec3 n = normalize(vNormal);
  vec3 albedo = vColour;
  float glow = vSurface.y + vInstGlow;
  vec3 sunColour = mix(vec3(1.04, 0.90, 0.72) * 1.44, vec3(0.84, 0.68, 0.56) * 0.78, uSheet);
  vec3 fill = mix(mix(vec3(0.25, 0.25, 0.34), vec3(0.22, 0.36, 0.70), n.y * 0.5 + 0.5), mix(vec3(0.14, 0.12, 0.24), vec3(0.10, 0.14, 0.34), n.y * 0.5 + 0.5), uSheet);
  fill += mix(vec3(0.16, 0.11, 0.06), vec3(0.24, 0.14, 0.05), uSheet) * (1.0 - abs(n.y));
  vec3 colour = albedo * (sunColour * max(dot(n, uToLight), 0.0) + fill) + albedo * glow;
  colour = mix(colour, mix(vec3(0.50, 0.66, 0.90), vec3(0.08, 0.10, 0.24), uSheet), smoothstep(-0.5, -4.2, vWorld.y) * 0.8);
  vec3 toEye = uEye - vWorld;
  float far = length(toEye);
  colour = hazed(colour, toEye / max(far, 1e-4), far, uSheet);
  outColour = vec4(toDisplay(colour), clamp(glow * 0.45, 0.0, 1.0));
}`,
};
export const VISTA = onTorusInstanced(VISTA_SOURCE);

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
