// The shaders of the Folded Atlas: sunlit stone, water and seams, the sky, beams, mist and rings. Colours are linear light,
// and what a solid writes as its alpha is how much of it blooms, as in gl_shaders.js.

import { DEVELOP, HEAD, NOISE } from "./gl_shaders.js";

/** Adds a #define to both parts of a shader. */
export const defined = ({ vertex, fragment }, name) => ({ vertex: vertex.replace(HEAD, `${HEAD}#define ${name}\n`), fragment: fragment.replace(HEAD, `${HEAD}#define ${name}\n`) });
/** The same shader for the overworld: it goes on for ever, its charts repeat, and what is far off is lost in the haze. */
export const onTorus = ({ vertex, fragment }) => Object.fromEntries(Object.entries({ vertex, fragment }).map(([part, text]) => [part, text.replace(HEAD, `${HEAD}#define TORUS\n`)]));
/** The instanced overworld variant: GLINT, RIBBON and PATCH read per-instance attributes with divisor 1. */
export const onTorusInstanced = (source) => onTorus(defined(source, "INSTANCED"));
/** Haze over what is far away, the colour of the sky behind it. */
export const HAZE = `
#ifdef TORUS
uniform vec2 uHaze;   // Where it begins, and where nothing else is left.
vec3 hazed(vec3 colour, vec3 toEye, float far, float sheet) {
  float up = smoothstep(-0.70, -0.16, -toEye.y);
  vec3 dayHaze = mix(vec3(0.62, 0.78, 1.08), vec3(1.40, 1.04, 0.84), up);
  vec3 revHaze = mix(vec3(0.06, 0.08, 0.22), vec3(0.46, 0.28, 0.16), up);
  return mix(colour, mix(dayHaze, revHaze, sheet), smoothstep(uHaze.x, uHaze.y, far));
}
#endif
`;

/** A surface beside MODEL: the glowing stitch between two biomes. */
export const SEAM = 20;

/** The film of the classic table, without its dark edges. */
export const DEVELOP_DAY = { vertex: DEVELOP.vertex, fragment: DEVELOP.fragment.replace(HEAD, `${HEAD}#define DAY\n`) };

/** Direct ACES + fast sRGB curve for Torus Crisp so it can render straight to the canvas without the develop pass. */
export const TO_DISPLAY = `
vec3 toDisplay(vec3 c) {
#if defined(TORUS) && defined(CRISP)
  c *= 0.72;
  c = max(mix(vec3(dot(c, vec3(0.27, 0.67, 0.06))), c, 1.08), 0.0) + 0.0025;
  c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  return sqrt(c);
#else
  return c;
#endif
}
`;

const TONES = `
const vec3 GOLD = vec3(1.0, 0.56, 0.06), EMERALD = vec3(0.06, 0.92, 0.36), VIOLET = vec3(0.50, 0.18, 1.0), CRIMSON = vec3(1.0, 0.07, 0.10);
`;
/** What lies all round an island, by direction: used for reflections. */
const AROUND = `
vec3 around(vec3 d) {
  vec3 above = mix(vec3(1.05, 0.80, 0.58), vec3(0.20, 0.46, 0.95), smoothstep(-0.05, 0.75, d.y));
  return mix(vec3(0.42, 0.44, 0.50), above, smoothstep(-0.25, 0.1, d.y));
}
`;

export const DAY_SOLID = {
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
uniform mat4 uView, uModel, uLight;
uniform float uOverhead;   // instanced backdrop only: smoothstep(62deg, 82deg, camera.pitch)
out vec3 vWorld, vNormal, vColour;
out vec3 vShadow;
out vec2 vPlace;
flat out vec2 vSurface;
#ifdef INSTANCED
out float vInstGlow;
#endif
void main() {
#ifdef INSTANCED
  mat4 placing = aInstanceModel;
  // Distant landmark vertices are flagged with a negative roughness (aPlace.x < 0): they sink into the mist and dim as the camera rises.
  float landmark = step(aPlace.x, -0.5);
#else
  mat4 placing = uModel;
#endif
  vec4 world = placing * vec4(aPosition, 1.0);
#ifdef INSTANCED
  world.y -= 3.4 * uOverhead * landmark;
#endif
  vec3 stretch = vec3(dot(placing[0], placing[0]), dot(placing[1], placing[1]), dot(placing[2], placing[2]));
  vNormal = mat3(placing) * (aNormal / max(stretch, 1e-6));
  vWorld = world.xyz;
#ifdef INSTANCED
  vColour = aColour * aInstanceTintGlow.rgb * mix(1.0, 0.42, uOverhead * landmark);
  vInstGlow = aInstanceTintGlow.a * mix(1.0, 0.2, uOverhead * landmark);
#else
  vColour = aColour;
#endif
  vPlace = aPlace;
  vSurface = aSurface;
  vShadow = (uLight * vec4(world.xyz + normalize(vNormal + vec3(0, 1e-5, 0)) * 0.03, 1.0)).xyz * 0.5 + 0.5;
  gl_Position = uView * world;
}`,
  fragment: `${HEAD}
precision highp sampler2DShadow;
in vec3 vWorld, vNormal, vColour;
in vec3 vShadow;
in vec2 vPlace;
flat in vec2 vSurface;
#ifdef INSTANCED
in float vInstGlow;
#endif
uniform sampler2DShadow uShadowMap;
uniform sampler2D uCells;   // The light in each cell: gold, emerald, violet and crimson.
uniform vec3 uEye, uToLight, uTint;
uniform vec2 uHalf;         // From the middle of the island to the middle of its top left cell.
uniform vec4 uFade;         // Glow, opacity, which walls (-1 articulated hero character shading, 0 all, 1 those of stone, 2 those bathed in emerald) or 3 a ghost of silver or 4 of amethyst, and how much beams tint it.
uniform float uTime, uSheet;
out vec4 outColour;
${NOISE}${TONES}${AROUND}${HAZE}${TO_DISPLAY}
float sunlit() {
  #ifdef TORUS
  vec2 aside = abs(vShadow.xy - 0.5);
  if (max(aside.x, aside.y) > 0.495) return 1.0;
  #endif
  #ifdef CRISP
  return texture(uShadowMap, vec3(vShadow.xy, vShadow.z - 0.0007));
  #else
  vec2 texel = 1.0 / vec2(textureSize(uShadowMap, 0));
  float sum = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) sum += texture(uShadowMap, vec3(vShadow.xy + vec2(x, y) * texel * 1.3, vShadow.z - 0.0007));
  return sum / 9.0;
  #endif
}
void main() {
#ifdef INSTANCED
  // Backdrop instance path: the same sun / fill / vertical-haze palette as DAY_SOLID, without shadow-map, metal or beam
  // texture fetches, keeping distant architecture soft and cheap to shade behind the active grid.
  vec3 instN = normalize(vNormal);
  vec3 instAlbedo = vColour * uTint;
  float instFacing = max(dot(instN, uToLight), 0.0), instGlow = vSurface.y + uFade.x + vInstGlow;
  vec3 instSun = mix(vec3(1.04, 0.90, 0.72) * 1.44, vec3(0.84, 0.68, 0.56) * 0.78, uSheet);
  vec3 instFill = mix(mix(vec3(0.25, 0.25, 0.34), vec3(0.22, 0.36, 0.70), instN.y * 0.5 + 0.5), mix(vec3(0.14, 0.12, 0.24), vec3(0.10, 0.14, 0.34), instN.y * 0.5 + 0.5), uSheet);
  instFill += mix(vec3(0.16, 0.11, 0.06), vec3(0.24, 0.14, 0.05), uSheet) * (1.0 - abs(instN.y));
  vec3 instColour = instAlbedo * (instSun * instFacing + instFill) + instAlbedo * instGlow;
  instColour = mix(instColour, mix(vec3(0.50, 0.66, 0.90), vec3(0.08, 0.10, 0.24), uSheet), smoothstep(-0.5, -4.2, vWorld.y) * 0.8);
  outColour = vec4(toDisplay(instColour), clamp(instGlow * 0.45, 0.0, 1.0));
  return;
#endif
  vec3 n = normalize(vNormal), toEye = normalize(uEye - vWorld);
  if (uFade.z > 2.5) {
    // A figure of light: bright where it curves away, with slow bands that climb through it.
    float rim = pow(1.0 - abs(dot(n, toEye)), 1.6), band = 0.5 + 0.5 * sin(vWorld.y * 26.0 - uTime * 3.2), form = 0.5 + 0.5 * dot(n, uToLight);
    bool echo = uFade.z > 3.5;
    // Dark in its hollows, so that it stands out on marble as well as on water.
    vec3 pale = echo ? vec3(1.10, 0.84, 1.45) : vec3(1.05, 1.18, 1.32), dark = echo ? vec3(0.17, 0.05, 0.46) : vec3(0.05, 0.13, 0.30);
    vec3 body = mix(dark, pale * (echo ? vec3(0.52, 0.36, 0.72) : vec3(0.46, 0.56, 0.72)), form * form * 0.72 + 0.4 * min(dot(vColour, vec3(0.6)), 1.0));
    outColour = vec4(toDisplay(mix(body, pale, clamp(rim * 1.1 + band * 0.06 + uFade.x, 0.0, 1.0))), clamp(uFade.y * (0.92 + 0.3 * rim), 0.0, 1.0));
    return;
  }
  int surface = int(vSurface.x + 0.5);
  vec2 cell = vWorld.xz + uHalf;
  float bathed = 0.0;
  if (uFade.z > 0.5) {
    ivec2 own = ivec2(floor(cell - n.xz * 0.06 + 0.5));
    bathed = texelFetch(uCells, clamp(own, ivec2(0), ivec2(15, 11)), 0).g;
    if (uFade.z < 1.5 ? bathed > 0.02 : bathed <= 0.02) discard;
  }
  float rough = clamp(vPlace.x, 0.08, 1.0), metal = vPlace.y, glow = vSurface.y + uFade.x;
#ifdef INSTANCED
  glow += vInstGlow;
#endif
  vec3 albedo = vColour * uTint;
  if (surface == ${SEAM}) {
    float along = vPlace.x, shift = sin(along * 4.5 - uTime * 1.4);
    vec3 thread = mix(vec3(0.95, 0.56, 0.10), vec3(1.12, 0.84, 0.34), 0.5 + 0.5 * shift);
    // Reverse underside: criss-crossed warm backlit stitch threads.
    if (uSheet > 0.5) {
      float criss = abs(fract(along * 6.0) - 0.5) * 2.0;
      thread = mix(vec3(0.32, 0.16, 0.08), vec3(1.22, 0.78, 0.28), smoothstep(0.35, 0.85, criss));
    }
    outColour = vec4(toDisplay(thread * (1.28 + 0.28 * shift) * (0.75 + 0.25 * n.y)), 0.36 + 0.12 * shift);
    return;
  }
  float facing = dot(n, uToLight), isChar = step(uFade.z, -0.5);
  float diffTerm = isChar > 0.5 ? clamp((facing + 0.34) / 1.34, 0.0, 1.0) : max(facing, 0.0);
  float sun = diffTerm > 0.0 ? diffTerm * (isChar > 0.5 ? mix(0.32, 1.0, sunlit()) : sunlit()) : 0.0;
  vec3 daySun = isChar > 0.5 ? vec3(1.08, 0.93, 0.75) * 1.48 : vec3(1.04, 0.90, 0.72) * 1.44;
  vec3 revSun = isChar > 0.5 ? vec3(0.96, 0.84, 0.68) * 1.10 : vec3(0.84, 0.68, 0.56) * 0.78;
  vec3 sunColour = mix(daySun, revSun, uSheet);
  vec3 dayFill = mix(vec3(0.25, 0.25, 0.34), vec3(0.22, 0.36, 0.70), n.y * 0.5 + 0.5);
  vec3 revFill = mix(vec3(0.14, 0.12, 0.24), vec3(0.10, 0.14, 0.34), n.y * 0.5 + 0.5);
  vec3 fill = mix(dayFill, revFill, uSheet);
  // Light that a sunlit floor throws back up the walls beside it (or warm vellum bleed on Reverse).
  fill += mix(vec3(0.16, 0.11, 0.06), vec3(0.24, 0.14, 0.05), uSheet) * (1.0 - abs(n.y));
  if (uSheet > 0.5 && vWorld.y > -0.18 && vWorld.y < 0.06) {
    float pinhole = smoothstep(0.06, -0.12, vWorld.y) * smoothstep(0.55, 0.95, sin(vWorld.x * 1.8) * sin(vWorld.z * 1.8));
    fill += vec3(0.55, 0.34, 0.10) * pinhole;
  }
  // Subtle dark grazing-angle silhouette edge computed only for hero limbs.
  float charEdge = 1.0;
  if (isChar > 0.5) charEdge = mix(1.0, 0.44, pow(1.0 - max(dot(n, toEye), 0.0), 2.4) * 0.68);
  #ifdef CRISP
  vec3 colour = albedo * (1.0 - metal) * (sunColour * sun + fill);
  if (metal >= 0.05) {
    vec3 half_ = normalize(uToLight + toEye);
    float spec = pow(max(dot(n, half_), 0.0), mix(18.0, 64.0, 1.0 - rough));
    vec3 base = mix(vec3(0.04), albedo, metal);
    colour += base * (spec * 0.6 * sunColour * sun + vec3(0.68, 0.65, 0.60) * 0.65);
  }
  // Beams tint whatever is near them. On Torus Crisp, skip cliffs and sub-islets below floor level.
  #ifdef TORUS
  if (vWorld.y > -0.05 && uFade.w > 0.001) {
  #else
  if (vWorld.y > -0.5 && uFade.w > 0.001) {
  #endif
    vec4 light = texture(uCells, (cell + 0.5) / vec2(textureSize(uCells, 0)));
    float near = exp(-max(vWorld.y - 0.35, 0.0) * 2.5) * smoothstep(-0.5, -0.05, vWorld.y);
    colour += (albedo * 0.8 + 0.06) * near * (GOLD * light.r * 0.55 + EMERALD * light.g * 0.6 + VIOLET * light.b * 0.75 + CRIMSON * light.a * 0.62) * uFade.w;
  }
  #else
  vec3 half_ = normalize(uToLight + toEye);
  float nh = max(dot(n, half_), 0.0), fresnel = pow(1.0 - max(dot(n, toEye), 0.0), 5.0), r2 = rough * rough;
  r2 *= r2;
  float lobe = nh * nh * (r2 - 1.0) + 1.0, shine = min(r2 / (3.1416 * lobe * lobe) * 0.25, 6.0);
  vec3 base = mix(vec3(0.04), albedo, metal);
  vec3 colour = albedo * (1.0 - metal) * (sunColour * sun + fill);
  colour += base * shine * sunColour * sun;
  vec3 mirrored = around(reflect(-toEye, n));
  // Polished metal would turn green under a blue sky, so it sees most of that as plain light.
  mirrored = mix(mirrored, vec3(1.0, 0.92, 0.80) * (0.25 + dot(mirrored, vec3(0.3, 0.55, 0.15))), metal * 0.85);
  colour += mirrored * (base + (1.0 - base) * fresnel * (1.0 - rough)) * (metal > 0.5 ? 0.85 : 0.35 * (1.0 - rough));

  // Beams tint whatever is near them.
  if (vWorld.y > -0.5 && uFade.w > 0.001) {
    vec4 light = texture(uCells, (cell + 0.5) / vec2(textureSize(uCells, 0)));
    float near = exp(-max(vWorld.y - 0.35, 0.0) * 2.5) * smoothstep(-0.5, -0.05, vWorld.y);
    colour += (albedo * 0.8 + 0.06) * near * (GOLD * light.r * 0.55 + EMERALD * light.g * 0.6 + VIOLET * light.b * 0.75 + CRIMSON * light.a * 0.62) * uFade.w;
  }
  #endif
  colour += albedo * glow;
  colour *= charEdge;
  // Morning haze gathers under the island (twilight indigo on Reverse).
  colour = mix(colour, mix(vec3(0.50, 0.66, 0.90), vec3(0.08, 0.10, 0.24), uSheet), smoothstep(-0.5, -4.2, vWorld.y) * 0.8);
  if (uFade.z > 1.5) {
    float rim = pow(1.0 - abs(dot(n, toEye)), 2.0), veil = pow(0.5 + 0.5 * sin((vWorld.x + vWorld.z) * 9.0 + sin(vWorld.y * 5.0 - uTime * 2.2) * 1.4), 3.0);
    colour = mix(colour, albedo * 0.35 + EMERALD * (0.5 + 0.9 * veil + 1.1 * rim), bathed);
    outColour = vec4(colour, mix(1.0, 0.20 + 0.22 * veil + 0.3 * rim, bathed));
    return;
  }
  #ifdef TORUS
  colour = hazed(colour, toEye, length(uEye - vWorld), uSheet);
  #endif
  #ifdef CRISP
  outColour = vec4(toDisplay(colour), uFade.y < 1.0 ? uFade.y : clamp(glow * 0.45, 0.0, 1.0));
  #else
  outColour = vec4(colour, uFade.y < 1.0 ? uFade.y + (1.0 - uFade.y) * fresnel : clamp(glow * 0.45, 0.0, 1.0));
  #endif
}`,
};

/** The instanced variant of DAY_SOLID: per-instance model and tint + glow (locations 5..8 and 9, divisor 1). */
export const DAY_SOLID_INSTANCED = defined(DAY_SOLID, "INSTANCED");

// Drawn last, where nothing else was: haze, a shimmering sea, and drifting clouds far below.
export const SKY = {
  vertex: `${HEAD}
uniform mat4 uBack;
uniform vec3 uEye;
out vec3 vWay;
void main() {
  vec2 at = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vec4 far = uBack * vec4(at, 1.0, 1.0);
  vWay = far.xyz / far.w - uEye;
  gl_Position = vec4(at, 1.0, 1.0);
}`,
  fragment: `${HEAD}
in vec3 vWay;
uniform vec3 uEye, uToLight, uSkyMood;
uniform float uTime, uSheet;
out vec4 outColour;
${NOISE}${TO_DISPLAY}
/** One deck of clouds: how thick it is, and how much of the sun reaches it. */
vec2 deck(vec3 d, float height, float size, float drift, float cover) {
  vec2 p = (uEye.xz + d.xz * (height - uEye.y) / d.y) * size + vec2(uTime * drift, uTime * drift * 0.35);
  float big = noise(p), small = noise(p * 2.7 + 7.3), puff = big * 0.62 + small * 0.28;
  #ifndef CRISP
  puff += noise(p * 6.9 + 3.1) * 0.13;
  #else
  puff += 0.065;
  #endif
  float toward = noise(p + vec2(-0.32, 0.16)) * 0.62 + noise(p * 2.7 + 7.3 + vec2(-0.55, 0.28)) * 0.28 + 0.065;
  return vec2(smoothstep(cover, cover + 0.13, puff), clamp(0.55 + (puff - toward) * 2.6, 0.0, 1.0));
}
void main() {
  vec3 d = normalize(vWay);
  // The haze begins well below the true horizon, so that the usual view has a golden far side.
  #ifdef TORUS
  float far = smoothstep(-0.90, -0.12, d.y);
  #else
  float far = smoothstep(-0.95, -0.40, d.y);
  #endif
  vec3 colour = mix(vec3(0.045, 0.27, 0.62), vec3(0.24, 0.56, 0.88), smoothstep(0.0, 0.55, far));
  vec3 gold = vec3(1.7, 1.0, 0.46);
  if (uSheet > 0.5) {
    // Twilight-vellum Reverse sky: deep indigo-ink depths with warm backlit amber pinholes bleeding upward.
    vec3 revBase = mix(vec3(0.03, 0.05, 0.16), vec3(0.09, 0.12, 0.28), smoothstep(0.0, 0.65, far));
    vec2 high = deck(d, -19.0, 0.105, 0.022, 0.54);
    vec3 revCloud = mix(vec3(0.05, 0.07, 0.18), vec3(0.52, 0.36, 0.22), high.y * 0.65);
    revBase = mix(revBase, revCloud, high.x * 0.82);
    vec3 rimGlow = vec3(0.85, 0.52, 0.22) * smoothstep(0.32, 1.0, far) * 0.42;
    outColour = vec4(toDisplay((revBase + rimGlow) * uSkyMood), 0.0);
    return;
  }
  if (d.y < -0.08) {
    #ifndef CRISP
    vec2 sea = uEye.xz + d.xz * (-60.0 - uEye.y) / d.y;
    colour += vec3(1.0, 0.9, 0.7) * pow(noise(sea * vec2(0.9, 1.6) + uTime * 0.3) * noise(sea * 0.31 - uTime * 0.05), 3.0) * 0.7;
    vec2 low = deck(d, -44.0, 0.045, 0.012, 0.5);
    colour = mix(colour, mix(vec3(0.40, 0.58, 0.86), vec3(0.88, 0.90, 0.94), low.y), low.x * 0.6);
    #endif
    float veiled = smoothstep(0.30, 1.0, far);
    vec2 high = deck(d, -19.0, 0.105, 0.03, 0.56);
    vec3 cloud = mix(vec3(0.58, 0.72, 1.04), vec3(2.3, 2.02, 1.66), high.y);
    colour = mix(colour, cloud, high.x * 0.94);
    // Far clouds are pink with morning before all is lost in gold.
    colour = mix(colour, mix(vec3(1.5, 0.86, 0.72), gold, veiled), veiled * (0.62 + 0.3 * veiled));
  } else {
    colour = mix(gold, vec3(0.12, 0.38, 0.88), smoothstep(-0.02, 0.6, d.y));
    colour += vec3(1.3, 1.0, 0.6) * pow(max(dot(d, uToLight), 0.0), 60.0);
  }
  colour *= uSkyMood;
  outColour = vec4(toDisplay(colour), 0.0);
}`,
};

// A beam, turned about its own length to face the camera. Each colour moves in its own way.
export const RIBBON = {
  vertex: `${HEAD}
layout(location = 0) in vec2 aPlace;
#ifdef INSTANCED
layout(location = 1) in vec4 aFromWide;   // from, width
layout(location = 2) in vec4 aToBright;   // to, brightness
layout(location = 3) in vec4 aStyle;      // kind, start, -, -
#else
uniform vec3 uFrom, uTo;
uniform float uWide;
#endif
uniform mat4 uView;
uniform vec3 uEye;
out vec2 vPlace;
out float vLong;
#ifdef INSTANCED
flat out vec3 vStyle;
#endif
void main() {
#ifdef INSTANCED
  vec3 from = aFromWide.xyz, to = aToBright.xyz, axis = to - from, at = mix(from, to, aPlace.y), side = normalize(cross(axis, uEye - at));
  vPlace = vec2(aPlace.x, aPlace.y * length(axis));
  vLong = length(axis);
  vStyle = vec3(aStyle.x, aToBright.w, aStyle.y);
  gl_Position = uView * vec4(at + side * aPlace.x * aFromWide.w, 1.0);
#else
  vec3 axis = uTo - uFrom, at = mix(uFrom, uTo, aPlace.y), side = normalize(cross(axis, uEye - at));
  vPlace = vec2(aPlace.x, aPlace.y * length(axis));
  vLong = length(axis);
  gl_Position = uView * vec4(at + side * aPlace.x * uWide, 1.0);
#endif
}`,
  fragment: `${HEAD}
in vec2 vPlace;
in float vLong;
#ifdef INSTANCED
flat in vec3 vStyle;    // kind, brightness, start
#else
uniform int uKind;       // 0 gold, 1 emerald, 2 violet, 3 crimson, 4 the light that stands over the Exit, 5 a line of sight, 6 the same to an Echo, 7 the light over a star that sleeps, 8 the light over an Obelisk.
uniform float uBright, uStart;
#endif
uniform float uTime;
out vec4 outColour;
${NOISE}${TONES}${TO_DISPLAY}
void main() {
#ifdef INSTANCED
  int kind = int(vStyle.x + 0.5);
  float bright = vStyle.y, start = vStyle.z;
#else
  int kind = uKind;
  float bright = uBright, start = uStart;
#endif
  float v = vPlace.x, u = vPlace.y + start, away = abs(v), halo = pow(max(1.0 - away, 0.0), 2.0), core, more = 0.0;
  vec3 tone;
  if (kind == 0) {
    tone = GOLD;
    core = smoothstep(0.30, 0.10, away);
    // Gold dust drifts along it.
    vec2 grid = vec2(u * 7.0 - uTime * 1.1, v * 3.0), dust = fract(grid) - 0.5;
    float own = textureLod(uNoise, (floor(grid) + 0.5) / 256.0, 0.0).r;
    more = step(0.62, own) * smoothstep(0.34, 0.05, length(dust * vec2(1.0, 1.0))) * (0.6 + 0.4 * sin(uTime * 5.0 + own * 40.0));
  } else if (kind == 1) {
    tone = EMERALD;
    core = smoothstep(0.24, 0.06, away);
    // Upright veils that slide through one another.
    more = pow(0.5 + 0.5 * sin(u * 15.0 - uTime * 2.4), 4.0) * 0.55 + pow(0.5 + 0.5 * sin(u * 9.0 + uTime * 1.7), 6.0) * 0.45;
    more *= smoothstep(1.0, 0.35, away);
  } else if (kind == 2) {
    tone = VIOLET;
    core = smoothstep(0.16, 0.04, away) * 0.6;
    // Chevrons that fly the way it throws.
    float arrow = fract(u * 2.4 + away * 0.62 - uTime * 2.6);
    more = smoothstep(0.0, 0.12, arrow) * smoothstep(0.42, 0.24, arrow) * smoothstep(0.95, 0.7, away) * 1.25;
  } else if (kind == 3) {
    tone = CRIMSON;
    float one = (noise(vec2(u * 5.0, uTime * 11.0)) - 0.5) * 1.3, two = (noise(vec2(u * 9.0 + 40.0, uTime * 15.0)) - 0.5) * 1.6;
    core = smoothstep(0.15, 0.02, abs(v - one)) + 0.7 * smoothstep(0.10, 0.01, abs(v - two));
    more = 0.35 * smoothstep(0.3, 0.1, away);
  } else if (kind == 5 || kind == 6) {
    // Gossamer: a hair of light, with motes that drift towards the image.
    vec3 pale = kind == 5 ? vec3(0.50, 0.80, 1.18) : vec3(0.68, 0.40, 1.20);
    float hair = smoothstep(0.16, 0.02, away) * 0.55, mote = fract(u * 1.6 - uTime * 0.55) - 0.5;
    more = smoothstep(0.30, 0.0, length(vec2(mote * 1.5, v * 0.7)));
    float share = clamp(hair + more * 0.9 + halo * 0.10, 0.0, 1.0) * bright;
    outColour = vec4(toDisplay(pale) * share, share * 0.55);
    return;
  } else {
    float up = vPlace.y / vLong, soft = pow(1.0 - up, 1.6) * smoothstep(1.0, 0.0, away);
    vec3 pillar = kind == 7 ? vec3(1.12, 0.52, 0.46) : kind == 8 ? vec3(0.72, 0.42, 1.25) : vec3(1.0, 0.78, 0.36);
    #if defined(TORUS) && defined(CRISP)
    float pa = clamp(soft * bright * 0.65, 0.0, 1.0);
    outColour = vec4(toDisplay(pillar) * pa, pa * 0.6);
    #else
    outColour = vec4(pillar * soft * bright, soft * bright * 0.42);
    #endif
    return;
  }
  vec3 colour = tone * (halo * 0.75 + more * 1.3) + mix(tone, vec3(1.0), kind == 3 ? 0.06 : 0.36) * core * 1.7;
  float cover = clamp(halo * 0.6 + core * 0.8 + more * 0.45, 0.0, 0.94);
  outColour = vec4(toDisplay(colour * bright), cover * bright);
}`,
};

// Flat things on a floor, and the sheets of mist over it.
export const PATCH = {
  vertex: `${HEAD}
layout(location = 0) in vec2 aPlace;
#ifdef INSTANCED
layout(location = 1) in vec4 aAt;      // The middle, and half its size.
layout(location = 2) in vec4 aLook;    // Colour, and opacity.
layout(location = 3) in vec4 aStyle;   // kind, seed, -, -
#else
uniform vec4 uAt;       // The middle, and half its size.
#endif
uniform mat4 uView;
out vec2 vPlace, vWorld;
#ifdef INSTANCED
flat out vec4 vLook;
flat out vec4 vStyle;
#endif
void main() {
#ifdef INSTANCED
  vec4 at4 = aAt;
#else
  vec4 at4 = uAt;
#endif
  vPlace = vec2(aPlace.x, aPlace.y * 2.0 - 1.0);
  vec3 at = at4.xyz + vec3(vPlace.x, 0.0, vPlace.y) * at4.w;
  vWorld = at.xz;
#ifdef INSTANCED
  vLook = aLook;
  vStyle = aStyle;
  gl_Position = uView * vec4(at, 1.0);
#else
  gl_Position = uView * vec4(at, 1.0);
#endif
}`,
  fragment: `${HEAD}
in vec2 vPlace, vWorld;
#ifdef INSTANCED
flat in vec4 vLook;
flat in vec4 vStyle;
#else
uniform int uKind;      // 0 a ring round whoever has the move, 1 the cell under the mouse, 2 mist, 3 where a mirror leads, 4 a splash, 5 contact shadow, 6 beam impact flare.
uniform vec4 uLook;     // Colour, and opacity.
uniform float uSeed;
#endif
uniform float uTime;
out vec4 outColour;
${NOISE}${TO_DISPLAY}
void main() {
#ifdef INSTANCED
  int kind = int(vStyle.x + 0.5);
  float seed = vStyle.y;
  vec4 look = vLook;
#else
  int kind = uKind;
  float seed = uSeed;
  vec4 look = uLook;
#endif
  float shape, bloom = 0.0;
  if (kind == 0) {
    float r = length(vPlace), angle = atan(vPlace.y, vPlace.x);
    shape = smoothstep(0.13, 0.08, abs(r - 0.76)) + 0.8 * smoothstep(0.05, 0.01, abs(r - 0.94)) * step(0.0, sin(angle * 12.0 + uTime * 1.2));
    shape += 0.16 * smoothstep(0.85, 0.2, r);
    bloom = 0.45;
  } else if (kind == 1) {
    vec2 edge = abs(vPlace);
    float side = max(edge.x, edge.y);
    shape = smoothstep(0.80, 0.86, side) * smoothstep(0.96, 0.90, side) * step(0.38, min(edge.x, edge.y)) + 0.16 * step(side, 0.9);
  } else if (kind == 3) {
    float r = length(vPlace), angle = atan(vPlace.y, vPlace.x), beat = 0.5 + 0.5 * sin(uTime * 2.4);
    shape = 0.9 * smoothstep(0.05, 0.015, abs(r - 0.86)) + 0.5 * smoothstep(0.04, 0.01, abs(r - 0.66 - 0.05 * beat)) + 0.30 * smoothstep(0.9, 0.1, r);
    shape += smoothstep(0.10, 0.0, abs(r - 0.86)) * pow(0.5 + 0.5 * cos(angle * 4.0 + uTime * 0.6), 14.0) * 0.9;
    bloom = 0.35;
  } else if (kind == 4) {
    float r = length(vPlace) + 0.10 * (noise(vWorld * 9.0) - 0.5);
    shape = smoothstep(0.12, 0.03, abs(r - 0.84)) + 0.6 * smoothstep(0.08, 0.02, abs(r - 0.58));
  } else if (kind == 5) {
    // Grounded contact shadow directly under boots / hero plinthless stance.
    float r = length(vPlace * vec2(1.0, 1.12));
    shape = smoothstep(0.95, 0.12, r);
  } else if (kind == 6) {
    // Crisp 4-point luminous impact flare at beam endpoints, mirror bounces, and Violet launch bursts.
    float r = length(vPlace);
    float core = smoothstep(0.42, 0.0, r);
    float star = smoothstep(0.95, 0.0, abs(vPlace.x) * 1.1 + abs(vPlace.y) * 5.2) + smoothstep(0.95, 0.0, abs(vPlace.y) * 1.1 + abs(vPlace.x) * 5.2);
    float pulse = 0.84 + 0.16 * sin(uTime * 7.0 + seed * 6.0);
    shape = clamp((core * 1.15 + star * 0.45) * pulse, 0.0, 1.0);
  } else {
    float puff = noise(vWorld * 2.3 + vec2(uTime * 0.22 + seed * 9.0, seed * 5.0 - uTime * 0.1)) * 0.65 + noise(vWorld * 5.1 - vec2(uTime * 0.3, seed * 7.0)) * 0.35;
    shape = smoothstep(0.24, 0.72, puff) * smoothstep(1.0, 0.55, length(vPlace));
  }
  float a = clamp(shape * look.a, 0.0, 1.0);
  outColour = vec4(toDisplay(look.rgb) * a, a);
}`,
};
