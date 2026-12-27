// All the shaders. Colours are linear light all the way, brighter than 1 where they glow, until the last pass develops the
// picture for the screen. What each solid writes as its alpha is how much of it blooms, as nothing reads opacity from there.
//
// Every material is worked out from noise in the fragment shader: there are no texture files.

import { DEEP } from "./gl_meshes.js";

export const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

// Smooth noise, read from a small table of random numbers that the renderer makes when it starts. Working the
// numbers out for every pixel instead costs several times as much.
export const NOISE_SIZE = 256;
export const NOISE = `
uniform sampler2D uNoise;
float noise(vec2 p) {
  vec2 i = floor(p), f = p - i;
  return textureLod(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / ${NOISE_SIZE}.0, 0.0).r;
}
`;

// Pass 1: depth, as the lantern sees it.
export const SHADOW = {
  vertex: `${HEAD}
layout(location = 0) in vec3 aPosition;
uniform mat4 uLight, uModel;
void main() { gl_Position = uLight * uModel * vec4(aPosition, 1.0); }`,
  fragment: `${HEAD}void main() {}`,
};

// Pass 2: everything solid, and the glass.
export const SOLID = {
  vertex: `${HEAD}
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aPlace;
layout(location = 3) in vec3 aColour;
layout(location = 4) in vec2 aSurface;
uniform mat4 uView, uModel, uLight;
out vec3 vWorld, vNormal, vColour;
out vec4 vShadow;
out vec2 vPlace, vSurface;
void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  // Models are only ever turned and stretched along their own axes, so this undoes the stretch.
  vec3 stretch = vec3(dot(uModel[0], uModel[0]), dot(uModel[1], uModel[1]), dot(uModel[2], uModel[2]));
  vNormal = mat3(uModel) * (aNormal / max(stretch, 1e-6));
  vWorld = world.xyz;
  vColour = aColour;
  vPlace = aPlace;
  vSurface = aSurface;
  // Looking the shadow up from a little off the surface stops a face from shading itself.
  vShadow = uLight * vec4(world.xyz + normalize(vNormal + vec3(0, 1e-5, 0)) * 0.022, 1.0);
  gl_Position = uView * world;
}`,
  fragment: `${HEAD}
precision highp sampler2DShadow;
in vec3 vWorld, vNormal, vColour;
in vec4 vShadow;
in vec2 vPlace, vSurface;
uniform sampler2DShadow uShadowMap;
uniform vec3 uEye, uToLight;
uniform vec4 uTint;   // A colour, and how much of it replaces the painted one.
uniform vec2 uFade;   // Glow, and opacity.
uniform vec2 uMat;    // Half the width and depth of the cards on the table.
uniform float uWarmth;
uniform vec4 uLamp;   // The brass lantern on the table, and how bright it is.
uniform float uDusk;  // How much the room is dimmed, so that its beams stand out.
uniform vec4 uMoon;   // The silver moon on the table, and how bright it is.
uniform vec3 uMood;   // Tints the evening light.
out vec4 outColour;
${NOISE}

const vec3 LANTERN = vec3(1.0, 0.639, 0.254); // #ffd18a
const vec3 TWILIGHT = vec3(0.0467, 0.0843, 0.1878); // #3d5278

float lit() {
  vec3 p = vShadow.xyz / vShadow.w * 0.5 + 0.5;
  if (any(lessThan(p, vec3(0.0))) || any(greaterThan(p, vec3(1.0)))) return 1.0;
  #ifdef CRISP
  return texture(uShadowMap, vec3(p.xy, p.z - 0.0006));
  #else
  vec2 texel = 1.0 / vec2(textureSize(uShadowMap, 0));
  float sum = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) sum += texture(uShadowMap, vec3(p.xy + vec2(x, y) * texel * 1.35, p.z - 0.0006));
  }
  return sum / 9.0;
  #endif
}

vec3 walnut(vec2 p) {
  float board = floor(p.y / 2.3);
  vec2 q = vec2(p.x + board * 7.31, p.y);
  float wave = noise(q * vec2(0.22, 1.1)) * 2.2;
  float rings = 0.5 + 0.5 * sin((q.y * 3.4 + wave) * 6.0);
  #ifdef CRISP
  float fibre = noise(q * vec2(1.6, 34.0));
  #else
  float fibre = noise(q * vec2(1.6, 34.0)) * 0.6 + noise(q * vec2(4.0, 90.0)) * 0.4;
  #endif
  float tone = 0.62 + 0.38 * noise(vec2(board * 17.0, 3.0));
  float seam = smoothstep(0.0, 0.035, abs(fract(p.y / 2.3) - 0.5) * -2.3 + 1.15);
  return vColour * tone * (0.58 + 0.5 * rings * 0.6 + 0.55 * fibre) * mix(0.35, 1.0, seam);
}

// The faint lines between rooms.
float gridLine(vec2 p) {
  vec2 away = abs(fract(p) - 0.5), wide = max(fwidth(p), 0.0001);
  vec2 line = smoothstep(vec2(0.0), wide * 1.2 + 0.012, away);
  vec2 inside = step(abs(p), vec2(2.5));
  return (1.0 - min(line.x, line.y)) * inside.x * inside.y;
}

void main() {
  vec3 n = normalize(vNormal), toEye = normalize(uEye - vWorld);
  int surface = int(vSurface.x + 0.5);
  // A model's faces all wind the same way, which is surer than the angle of a smoothed normal near its outline.
  if (surface > 6 ? !gl_FrontFacing : dot(n, toEye) < 0.0 && surface > 4) n = -n;
  // A model has its shadowed corners painted into its colour, so a tint must not replace that.
  vec3 base = surface == 8 ? vColour * mix(vec3(1.0), uTint.rgb, uTint.a) : mix(vColour, uTint.rgb, uTint.a);
  float rough = 0.46, metal = 0.0;
  float near = clamp(1.4 - fwidth(vPlace.x) * 30.0, 0.0, 1.0); // Fine grain fades out before it can shimmer.

  if (surface == 1) {
    float fibre = noise(vPlace * vec2(9.0, 26.0)) * 0.5 + noise(vPlace.yx * vec2(8.0, 31.0) + 9.0) * 0.5;
    float mottle = noise(vPlace * 1.7 + 4.0);
    base *= 0.95 + (fibre - 0.5) * 0.13 * near + (mottle - 0.5) * 0.07;
    base *= 1.0 - 0.36 * gridLine(vPlace);
    rough = 0.78 + 0.16 * fibre;
  } else if (surface == 2) {
    float grain = noise(vPlace * vec2(21.0, 24.0)), vein = noise(vPlace * vec2(2.2, 3.1) + 11.0);
    base *= 0.94 + (grain - 0.5) * 0.36 * near + (vein - 0.5) * 0.3;
    base = mix(base, vec3(0.55, 0.36, 0.11), 0.3 * gridLine(vPlace));
    rough = 0.44 + 0.2 * vein;
  } else if (surface == 3) {
    rough = 0.3;
    metal = 1.0;
  } else if (surface == 4) {
    base = walnut(vWorld.xz);
    // Old varnish: worn dull along the grain.
    #ifdef CRISP
    rough = 0.46;
    #else
    rough = 0.38 + 0.16 * noise(vWorld.xz * vec2(0.9, 5.0));
    #endif
  } else if (surface == 5) {
    rough = 0.2;
  } else if (surface == 8) {
    rough = clamp(vPlace.x, 0.1, 1.0);
    metal = vPlace.y;
  }

  // A pool of lantern light around the cards.
  float away = length(max(abs(vWorld.xz) - uMat * 0.75, 0.0));
  float pool = mix(1.0, 0.13, smoothstep(0.5, 9.5, away));
  float facing = max(dot(n, uToLight), 0.0);
  float shade = facing > 0.0 && pool > 0.14 ? lit() : 1.0;
  vec3 key = LANTERN * (1.22 * uWarmth) * pool * mix(vec3(1.0), vec3(0.40, 0.42, 0.52), uDusk);
  // Warm light bounced off the parchment from below, and a cool evening sky above.
  vec3 fill = mix(vec3(0.21, 0.13, 0.075), (TWILIGHT * 1.9 + 0.13) * uMood, n.y * 0.5 + 0.5) * mix(1.0, 0.35, smoothstep(1.0, 11.0, away)) * mix(1.0, 0.74, uDusk);
  vec3 halfway = normalize(uToLight + toEye), r = reflect(-toEye, n);
  float slant = max(dot(n, toEye), 0.001), toward = max(dot(r, uToLight), 0.0);
  float rim = 1.0 - slant;
  rim *= rim;
  rim *= rim;
  vec3 colour;

  if (surface == 7) {
    // Cut crystal: each facet mirrors a cold sky or a dark room, and the edges burn with light.
    float facet = smoothstep(-0.4, 0.95, r.y), edge = pow(1.0 - slant, 2.2);
    colour = base * (0.10 + 0.62 * facet * facet + fill * 0.35 + key * facing * shade * 0.3);
    colour += vec3(0.30, 0.66, 0.95) * edge * 0.6;
    colour += vec3(1.0, 0.98, 0.95) * pow(toward, 36.0) * (0.3 + 0.7 * shade) * 2.2;
  } else {
    // Cook-Torrance: a GGX lobe for the lantern, with Smith shadowing and Schlick's Fresnel.
    float a = max(rough * rough, 0.03), a2 = a * a, nh = max(dot(n, halfway), 0.0), bend = nh * nh * (a2 - 1.0) + 1.0;
    float lobe = min(a2 / (bend * bend) * 0.5 / mix(2.0 * facing * slant, facing + slant + 1e-4, a), 14.0);
    vec3 f0 = mix(vec3(0.04), base, metal), direct = key * facing * shade;
    float graze = 1.0 - max(dot(toEye, halfway), 0.0), twice = graze * graze;
    graze *= twice * twice;
    colour = base * (1.0 - metal) * (fill + direct);
    // The room that everything mirrors: dark below, evening above, and the lantern's glow, all blurred by roughness.
    float sky = smoothstep(-0.25 - rough * 0.5, 0.95 + rough * 0.4, r.y);
    vec3 room = mix(vec3(0.13, 0.09, 0.065), vec3(0.74, 0.76, 0.90), sky) * mix(1.0, 0.72, uDusk) + fill * 0.5;
    room += LANTERN * pow(toward, mix(20.0, 3.0, rough)) * (0.25 + 0.75 * shade) * pool * mix(1.5, 0.6, rough);
    // How much of that comes back, by Karis's fit.
    vec4 fit = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
    vec2 back = vec2(-1.04, 1.04) * (min(fit.x * fit.x, exp2(-9.28 * slant)) * fit.x + fit.y) + fit.zw;
    // Black holes and dark ink do not shine.
    float sheen = mix(min(dot(base, vec3(0.3, 0.6, 0.1)) * 9.0, 1.0), 1.0, metal);
    colour += sheen * (direct * lobe * (f0 + (1.0 - f0) * graze) + room * (f0 * back.x + back.y) * mix(0.5, 1.15, metal));
    // Brushed metal scatters some light of its own colour, so that it never goes black.
    colour += metal * base * (direct * 0.4 + fill * 0.4);
  }
  // Metal has little colour of its own to light up, and the two props stand right beside their own lights.
  float takes = surface == 8 ? mix(1.0, 0.36, vPlace.y) : 1.0;
  if (uLamp.w > 0.0) {
    vec3 toLamp = uLamp.xyz - vWorld;
    float far = dot(toLamp, toLamp);
    colour += takes * base * vec3(1.0, 0.56, 0.2) * uLamp.w * uWarmth * max(dot(n, toLamp) / sqrt(far) * 0.8 + 0.2, 0.0) / (0.3 + far * far * 0.35);
  }
  if (uMoon.w > 0.0) {
    vec3 toMoon = uMoon.xyz - vWorld;
    float off = dot(toMoon, toMoon);
    toMoon /= sqrt(off);
    float cool = takes * uMoon.w / (0.4 + off * off * 0.22);
    colour += (base + 0.05) * vec3(0.42, 0.62, 1.0) * cool * max(dot(n, toMoon) * 0.85 + 0.15, 0.0);
    // A silver edge on whatever stands towards it.
    colour += vec3(0.55, 0.72, 1.0) * cool * pow(max(dot(n, normalize(toMoon + toEye)), 0.0), 22.0) * 0.55;
  }
  // A crisp cold edge, from the window behind the table.
  colour += vec3(0.30, 0.42, 0.72) * rim * (surface == 4 ? 0.0 : surface == 8 ? 0.34 : 0.13) * (0.4 + 0.6 * max(n.y, 0.0)) * min(dot(base, vec3(1.0)) * 8.0, 1.0);
  float glow = vSurface.y + uFade.x;
  colour += base * glow * 1.25;

  float opacity = uFade.y;
  if (surface == 7) opacity = clamp(opacity * (0.78 + 0.75 * pow(1.0 - slant, 1.6)) + vSurface.y * 0.2, 0.0, 1.0);
  if (surface == 5 && opacity < 0.999) {
    // The pane itself: almost clear face on, brighter at a slant, with two streaks of reflected light.
    float across = vWorld.x * 0.82 + vWorld.z * 0.57 + uEye.x * 0.12;
    float streak = smoothstep(0.42, 0.5, across) * smoothstep(1.02, 0.94, across) + 0.7 * smoothstep(1.24, 1.3, across) * smoothstep(1.5, 1.44, across);
    float edge = 1.0 - smoothstep(0.6, 0.98, abs(n.y));
    colour = base * 0.85 + LANTERN * (pow(max(dot(n, halfway), 0.0), 18.0) * 1.2 + edge * 0.35);
    colour += vec3(1.0, 0.92, 0.82) * streak * 0.4;
    opacity = clamp(opacity * (0.75 + 0.4 * streak + 1.3 * edge + 0.9 * rim), 0.0, 0.9);
  }
  outColour = vec4(colour * RANGE, uFade.y < 1.0 ? opacity : clamp(glow - 0.06, 0.0, 1.0));
}`,
};

// Marks the Pinholes of a card in the stencil buffer, or empties the depth buffer inside them.
export const OPENING = {
  vertex: `${HEAD}
layout(location = 0) in vec3 aMiddle;
layout(location = 1) in vec3 aOut;
layout(location = 4) in vec2 aKind;
uniform mat4 uView, uModel;
uniform vec2 uOpen;
uniform bool uFar;
void main() {
  gl_Position = uView * uModel * vec4(aMiddle + aOut * (aKind.x < 0.5 ? uOpen.x : uOpen.y), 1.0);
  if (uFar) gl_Position.z = gl_Position.w;
}`,
  fragment: `${HEAD}void main() {}`,
};

// The world under a card. It never reads the shadow map: light falls in through round holes, so where it lands can
// be worked out.
export const BELOW = {
  vertex: `${HEAD}
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aPlace;
layout(location = 3) in vec3 aColour;
layout(location = 4) in vec2 aSurface;
uniform mat4 uView, uModel, uSheet;
out vec3 vWorld, vNormal, vColour, vLocal;
out vec2 vPlace, vSurface;
void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vec3 stretch = vec3(dot(uModel[0], uModel[0]), dot(uModel[1], uModel[1]), dot(uModel[2], uModel[2]));
  vNormal = mat3(uModel) * (aNormal / max(stretch, 1e-6));
  vWorld = world.xyz;
  // The sheet overhead is only ever turned and moved, so its transpose undoes it.
  vLocal = (world.xyz - uSheet[3].xyz) * mat3(uSheet);
  vColour = aColour;
  vPlace = aPlace;
  vSurface = aSurface;
  gl_Position = uView * world;
}`,
  fragment: `${HEAD}
in vec3 vWorld, vNormal, vColour, vLocal;
in vec2 vPlace, vSurface;
uniform mat4 uSheet;
uniform vec3 uEye, uToLight;
uniform vec4 uTint;
uniform vec2 uFade;
uniform vec3 uHoles[4]; // Middle and radius.
uniform int uCount;
uniform float uWarmth;
out vec4 outColour;
${NOISE}

void main() {
  vec3 n = normalize(vNormal), toEye = normalize(uEye - vWorld), lamp = uToLight * mat3(uSheet);
  int surface = int(vSurface.x + 0.5);
  if (surface > 6 && !gl_FrontFacing) n = -n;
  vec3 base = surface == 8 ? vColour * mix(vec3(1.0), uTint.rgb, uTint.a) : mix(vColour, uTint.rgb, uTint.a);

  // Follow the light back up to the sheet overhead. It is lit only if it came through a hole.
  vec2 from = vLocal.xz + lamp.xz * (-vLocal.y / max(lamp.y, 0.2));
  float beam = 0.0, sky = 0.0;
  for (int i = 0; i < uCount; i++) {
    vec3 hole = uHoles[i];
    beam = max(beam, smoothstep(hole.z * 1.08, hole.z * 0.8, distance(from, hole.xy)));
    sky = max(sky, 1.0 - smoothstep(hole.z * 0.35, hole.z * 2.7, distance(vLocal.xz, hole.xy)));
  }
  float deep = clamp(-vLocal.y / ${DEEP}, 0.0, 1.0);
  float hearth = 1.0 - smoothstep(0.05, 0.62, length(fract(vLocal.xz + 0.5) - 0.5)); // The middle of each room.
  float facing = max(dot(n, uToLight), 0.0);

  if (surface == 1 || surface == 2) {
    base *= 0.9 + 0.2 * noise(vPlace * (surface == 1 ? vec2(9.0, 26.0) : vec2(21.0, 24.0)));
    vec2 away = abs(fract(vPlace) - 0.5);
    float line = smoothstep(0.026, 0.01, min(away.x, away.y));
    base = surface == 1 ? base * (1.0 - 0.3 * line) : mix(base, vec3(0.55, 0.36, 0.11), 0.4 * line);
  }

  vec3 lantern = vec3(1.0, 0.639, 0.254) * uWarmth;
  vec3 ambient = mix(vec3(0.17, 0.17, 0.21), vec3(0.62, 0.52, 0.42), sky) * mix(1.0, 0.72, deep) * (0.72 + 0.28 * n.y);
  ambient += lantern * 0.16 * hearth * deep;
  vec3 colour = base * (ambient + lantern * facing * beam * (surface == 2 ? 1.9 : 1.0));

  if (surface == 3 || surface == 6 || (surface == 8 && vPlace.y > 0.5)) {
    vec3 r = reflect(-toEye, n);
    colour += base * mix(vec3(0.05), vec3(0.5, 0.47, 0.44), smoothstep(-0.2, 0.9, r.y)) * (0.35 + 0.65 * sky);
    colour += vec3(1.0, 0.86, 0.6) * pow(max(dot(r, uToLight), 0.0), 24.0) * beam * 0.7;
  }
  if (surface == 7) {
    float facet = smoothstep(-0.4, 0.95, reflect(-toEye, n).y);
    colour = base * (0.3 + 0.7 * facet) + vec3(0.50, 0.82, 1.0) * pow(1.0 - abs(dot(n, toEye)), 2.2) * 0.8;
  }
  if (surface == 6) {
    // The far lip of the shaft catches the lantern when it is looked at from the side.
    vec2 across = normalize(toEye.xz + vec2(1e-5));
    float far = pow(max(dot(normalize(n.xz + vec2(1e-5)), across), 0.0), 7.0);
    float lip = smoothstep(-0.08, 0.03, vLocal.y);
    colour *= mix(0.45, 1.0, lip);
    colour += lantern * far * lip * smoothstep(0.12, 0.6, length(toEye.xz)) * 0.55;
  }
  float glow = vSurface.y + uFade.x;
  colour += base * glow * 1.05;
  outColour = vec4(colour * RANGE, clamp(glow - 0.06, 0.0, 1.0) * 0.8);
}`,
};

// The canals. One sheet for each group of rooms on a side of the card, lit in one pass with no reflections: the waves are
// three moving sines, and the rest is read from the noise table. Everything runs in table space, so whichever way the
// card lies, the ripples run to the right of the screen, towards the moon.
export const WATER = {
  vertex: `${HEAD}
layout(location = 0) in vec3 aPosition;
layout(location = 2) in vec2 aPlace;
layout(location = 3) in vec3 aShore;
layout(location = 4) in vec2 aRoom;
uniform mat4 uView, uModel, uLight;
out vec3 vWorld;
out vec4 vShadow;
out vec2 vPlace;
flat out vec4 vShore;  // Which sides are shores: up, right, down and left on the card.
flat out vec4 vCorner; // Which corners are, clockwise from the upper right.
flat out int vRoom;
void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vWorld = world.xyz;
  vPlace = aPlace;
  vShore = vec4(aShore, aRoom.y);
  int marks = int(aRoom.x + 0.5);
  vRoom = marks & 31;
  vCorner = vec4((ivec4(marks) >> ivec4(5, 6, 7, 8)) & 1);
  vShadow = uLight * vec4(world.xyz + vec3(0.0, 0.03, 0.0), 1.0);
  gl_Position = uView * world;
}`,
  fragment: `${HEAD}
precision highp sampler2DShadow;
in vec3 vWorld;
in vec4 vShadow;
in vec2 vPlace;
flat in vec4 vShore;
flat in vec4 vCorner;
flat in int vRoom;
uniform sampler2DShadow uShadowMap;
uniform vec3 uEye, uToLight;
uniform float uTime, uWarmth, uDusk;
uniform float uDeep;       // 1 for water that is seen through a Pinhole.
uniform float uLit[25];    // How much of the lantern's light each room has.
uniform vec4 uLamp, uMoon;
uniform vec4 uPieces[3];   // Middle, 1 for a bead and 2 for the skiff, and how fast it goes.
out vec4 outColour;
${NOISE}
void main() {
  vec2 p = vWorld.xz;
  float t = uTime;
  // Slopes of the waves. All three have a share of the way east.
  float a = p.x * 5.1 + p.y * 2.3 - t * 1.5, b = p.x * 3.3 - p.y * 5.7 - t * 1.15, c = p.x * 11.0 + p.y * 7.0 - t * 2.6;
  float rough = noise(p * 3.1 - vec2(t * 0.28, t * 0.06)) - 0.5;
  vec2 slope = vec2(5.1, 2.3) * cos(a) * 0.021 + vec2(3.3, -5.7) * cos(b) * 0.017 + vec2(11.0, 7.0) * cos(c + rough * 3.0) * 0.006;
  float high = sin(a) * 0.4 + sin(b) * 0.35 + rough * 0.9;

  float foamy = 0.0;
  for (int i = 0; i < 3; i++) {
    if (uPieces[i].z < 0.5) continue;
    vec2 off = p - uPieces[i].xy;
    bool boat = uPieces[i].z > 1.5;
    float r = boat ? length(off * vec2(0.68, 1.0)) - 0.27 : length(off) - 0.2;
    // Rings that widen and fade.
    float ring = sin(r * 42.0 - t * 4.2) * exp(-r * 8.5) * step(0.0, r);
    slope += normalize(off + 1e-4) * ring * (boat ? 0.13 : 0.3);
    foamy += smoothstep(0.045, 0.0, abs(r - 0.012)) * 0.5 + max(ring, 0.0) * (boat ? 0.16 : 0.42);
    if (boat) {
      // The wake streams out behind it, to the left.
      float behind = -off.x - 0.2, wide = 0.1 + behind * 0.34;
      float trail = smoothstep(0.0, 0.12, behind) * exp(-behind * 1.7) * smoothstep(0.07, 0.0, abs(abs(off.y) - wide));
      foamy += trail * (0.16 + uPieces[i].w * 1.1) * (0.6 + 0.8 * noise(vec2(p.x * 9.0 + t * 1.6, p.y * 9.0)));
    }
  }
  vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y)), toEye = normalize(uEye - vWorld);

  // How far it is to the nearest shore, where the water is shallow and breaks into foam.
  vec4 gap = mix(vec4(1.0), vec4(vPlace.y, -vPlace.x, -vPlace.y, vPlace.x) + 0.5 - 0.085, vShore);
  float shore = min(min(gap.x, gap.y), min(gap.z, gap.w));
  vec4 tips = vec4(length(vPlace - vec2(0.5, -0.5)), length(vPlace - vec2(0.5)), length(vPlace - vec2(-0.5, 0.5)), length(vPlace + vec2(0.5)));
  tips = mix(vec4(1.0), tips - 0.085, vCorner);
  shore = min(shore, min(min(tips.x, tips.y), min(tips.z, tips.w)));
  float shallow = 1.0 - smoothstep(0.0, 0.3, shore + rough * 0.08);
  vec3 body = mix(vec3(0.003, 0.030, 0.105), vec3(0.008, 0.115, 0.190), 0.5 + 0.5 * high);
  body = mix(body, vec3(0.030, 0.330, 0.350), shallow * 0.72);
  float fleck = noise(p * 15.0 + vec2(-t * 0.5, t * 0.17));
  float lap = 0.030 + 0.022 * sin(t * 1.35 + p.x * 3.0 + p.y * 4.0) + 0.04 * (fleck - 0.4);
  foamy += smoothstep(lap + 0.016, lap - 0.006, shore) * smoothstep(0.25, 0.6, fleck + 0.12);
  foamy += smoothstep(0.022, 0.0, abs(shore - lap - 0.075)) * smoothstep(0.52, 0.72, fleck) * 0.55;
  // Thin streaks on the current.
  float streak = noise(vec2(p.x * 1.5 - t * 0.85, p.y * 11.0)) * noise(vec2(p.x * 3.4 - t * 1.3, p.y * 7.0 + 5.0));
  streak = smoothstep(0.36, 0.62, streak);

  vec3 at = vShadow.xyz / vShadow.w * 0.5 + 0.5;
  float open = uDeep > 0.5 ? 0.45 : texture(uShadowMap, vec3(at.xy, at.z - 0.001));
  vec3 lantern = vec3(1.0, 0.639, 0.254) * uWarmth * mix(1.0, 0.45, uDusk);
  float fresnel = 0.03 + 0.5 * pow(1.0 - max(dot(n, toEye), 0.0), 4.0);
  vec3 colour = body * (vec3(0.62, 0.72, 0.86) * mix(1.0, 0.82, uDusk) + lantern * open * 1.25);
  colour += mix(vec3(0.10, 0.09, 0.09), vec3(0.24, 0.30, 0.46), n.x * 2.0 + 0.5) * fresnel;
  colour += lantern * pow(max(dot(n, normalize(uToLight + toEye)), 0.0), 170.0) * open * 1.1;
  colour += vec3(0.10, 0.20, 0.27) * streak * (0.55 + uMoon.w * 0.5);
  if (uMoon.w > 0.0) {
    vec3 toMoon = uMoon.xyz + vec3(0.0, 0.9, 0.0) - vWorld;
    float off = length(toMoon), near = 1.0 / (0.5 + off * off * 0.16);
    float glint = pow(max(dot(n, normalize(toMoon / off + toEye)), 0.0), 60.0);
    colour += vec3(0.62, 0.78, 1.0) * uMoon.w * (glint * 0.9 + 0.035) * near;
  }
  float lit = uLit[vRoom], golden = 0.0;
  if (lit > 0.01) {
    // Light through moving water draws a net of bright threads.
    vec2 q = p * 5.2 + slope * 4.0;
    float web = 1.0 - abs(noise(q + vec2(t * 0.45, -t * 0.2)) - noise(q * 1.25 + vec2(-t * 0.35, t * 0.3) + 7.0)) * 3.4;
    web = pow(clamp(web, 0.0, 1.0), 3.0);
    colour = mix(colour, colour * vec3(0.9, 0.5, 0.2) + vec3(0.36, 0.17, 0.018), lit * 0.8) + vec3(1.0, 0.56, 0.12) * web * 1.15 * lit;
    golden = lit * (0.16 + 0.8 * web);
  }
  if (uLamp.w > 0.0) {
    vec3 toLamp = uLamp.xyz + vec3(0.0, 0.5, 0.0) - vWorld;
    float off = length(toLamp);
    colour += vec3(1.0, 0.60, 0.22) * pow(max(dot(n, normalize(toLamp / off + toEye)), 0.0), 60.0) * uLamp.w / (0.5 + off * off * 0.2);
  }
  // Foam turns to gold in the lantern's light, and thins there so that the bright threads show.
  vec3 foam = mix(vec3(0.74, 0.84, 0.90) * (0.42 + 0.5 * open) * mix(1.0, 0.8, uDusk), vec3(0.95, 0.60, 0.17), lit * 0.85);
  colour = mix(colour, foam, clamp(foamy, 0.0, 0.88) * (1.0 - 0.35 * lit));
  outColour = vec4(colour * mix(1.0, 0.85, uDeep) * RANGE, golden);
}`,
};

// Mist that hugs the table and thins out to nothing over the cards.
export const FOG = {
  vertex: `${HEAD}
layout(location = 0) in vec3 aPosition;
uniform mat4 uView;
uniform float uHeight;
out vec2 vPlace;
void main() {
  vPlace = aPosition.xz * 0.6;
  gl_Position = uView * vec4(vPlace.x, uHeight, vPlace.y, 1.0);
}`,
  fragment: `${HEAD}
in vec2 vPlace;
uniform vec2 uMat, uDrift;
uniform float uDensity;
uniform vec3 uMood;
out vec4 outColour;
${NOISE}
void main() {
  vec2 q = abs(vPlace) - uMat;
  float away = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  float clear = smoothstep(0.75, 3.6, away) * (1.0 - smoothstep(12.0, 26.0, away));
  if (clear <= 0.001) discard;
  float puff = noise(vPlace * 0.42 + uDrift) * 0.62 + noise(vPlace * 1.15 - uDrift * 1.7) * 0.38;
  float amount = smoothstep(0.34, 0.86, puff) * clear * uDensity * 0.3;
  outColour = vec4(mix(vec3(0.148, 0.181, 0.325), vec3(0.612, 0.349, 0.164), smoothstep(8.0, 1.0, away) * 0.6) * uMood * RANGE, amount);
}`,
};

// Ribbons of lantern light. Each is a flat strip from the lantern to the table, bright along its middle.
export const SHAFT = {
  vertex: `${HEAD}
layout(location = 0) in vec2 aCorner;
uniform mat4 uView;
uniform vec3 uFrom, uTo, uEye;
uniform vec2 uWidth;
out vec2 vPlace;
void main() {
  vec3 at = mix(uFrom, uTo, aCorner.y);
  vec3 across = normalize(cross(uTo - uFrom, uEye - at));
  vPlace = aCorner;
  gl_Position = uView * vec4(at + across * aCorner.x * mix(uWidth.x, uWidth.y, aCorner.y), 1.0);
}`,
  fragment: `${HEAD}
in vec2 vPlace;
uniform float uStrength;
uniform float uTime;
out vec4 outColour;
${NOISE}
void main() {
  float across = 1.0 - vPlace.x * vPlace.x;
  float along = smoothstep(0.0, 0.25, vPlace.y) * (1.0 - smoothstep(0.55, 1.0, vPlace.y));
  float dust = 0.72 + 0.56 * noise(vec2(vPlace.x * 2.2 + uTime * 0.05, vPlace.y * 5.0 - uTime * 0.09));
  outColour = vec4(vec3(1.0, 0.55, 0.15) * across * across * along * dust * uStrength * 0.34 * RANGE, 0.0);
}`,
};

// The brass lantern's beams, as Blood traced them. Each stretch is two crossed ribbons: one lying flat a little above
// the floor, one standing up. A shadow is one dark ribbon on the floor. Colours are multiplied by their opacity already.
export const BEAM = {
  vertex: `${HEAD}
layout(location = 0) in vec2 aCorner;
uniform mat4 uView, uSheet;
uniform vec3 uFrom, uTo;
uniform vec3 uShape;  // Half the width at either end, and 1 if it stands up.
out vec2 vPlace;
out float vLong;
void main() {
  vec3 way = uTo - uFrom, across = uShape.z > 0.5 ? vec3(0.0, 1.0, 0.0) : normalize(vec3(-way.z, 0.0, way.x));
  vPlace = aCorner;
  vLong = length(way);
  vec3 at = mix(uFrom, uTo, aCorner.y) + across * aCorner.x * mix(uShape.x, uShape.y, aCorner.y);
  gl_Position = uView * uSheet * vec4(at, 1.0);
}`,
  fragment: `${HEAD}
in vec2 vPlace;
in float vLong;
uniform float uTime;
uniform vec4 uLook;   // Brightness, how soft its beginning and its end are, and 1 for a shadow.
out vec4 outColour;
${NOISE}
void main() {
  float side = abs(vPlace.x), along = vPlace.y * vLong;
  float ends = smoothstep(0.0, max(uLook.y, 0.001), along) * smoothstep(0.0, max(uLook.z, 0.001), vLong - along);
  if (uLook.w > 0.5) {
    float dark = smoothstep(1.0, 0.72, side) * ends * uLook.x;
    outColour = vec4(vec3(0.0004, 0.0004, 0.002) * dark * RANGE, dark);
    return;
  }
  float body = smoothstep(1.0, 0.35, side), core = smoothstep(0.42, 0.0, side);
  float dust = 0.78 + 0.44 * noise(vec2(along * 3.1 - uTime * 0.5, vPlace.x * 2.4 + uTime * 0.21));
  float bright = uLook.x * ends;
  outColour = vec4((vec3(1.0, 0.42, 0.06) * body * dust * 0.62 + vec3(1.0, 0.70, 0.22) * core * 1.5) * RANGE, body * 0.42) * bright;
}`,
};

// Flat patches over one room: a pool of light on the floor, or one layer of Dense Mist.
export const VEIL = {
  vertex: `${HEAD}
layout(location = 0) in vec2 aCorner;
uniform mat4 uView, uModel;
uniform vec3 uSpread;  // Half its size, its height, and which way it drifts.
out vec2 vPlace;
void main() {
  vPlace = vec2(aCorner.x, aCorner.y * 2.0 - 1.0);
  gl_Position = uView * uModel * vec4(vPlace.x * uSpread.x, uSpread.y, vPlace.y * uSpread.x, 1.0);
}`,
  fragment: `${HEAD}
in vec2 vPlace;
uniform vec4 uLook;   // How lit the room is, opacity, a number that sets this room apart, and 1 for mist.
uniform vec3 uSpread;
uniform float uTime;
out vec4 outColour;
${NOISE}
void main() {
  vec2 q = abs(vPlace);
  float box = smoothstep(1.0, 0.78, max(q.x, q.y));
  if (uLook.w < 0.5) {
    float pool = box * (0.5 + 0.5 * smoothstep(1.15, 0.1, length(vPlace))) * uLook.x * uLook.y;
    outColour = vec4(vec3(1.0, 0.52, 0.11) * 0.34 * RANGE, 0.30) * pool;
    return;
  }
  float lit = uLook.x, away = length(vPlace);
  vec2 drift = vec2(uTime * 0.13, uTime * 0.07) * uSpread.z, at = vPlace * 1.7 + uLook.z;
  float swirl = noise(at + drift) - 0.5;
  // It is pushed outwards as it parts.
  at += vec2(-vPlace.y, vPlace.x) * swirl * 0.9 - vPlace * lit * 1.6;
  float puff = noise(at * 0.95 - drift * 1.4) * 0.66 + noise(at * 2.3 + drift * 1.9) * 0.34;
  // Its outline billows: a rounded square, eaten into by the noise.
  float rim = mix(max(q.x, q.y), length(vPlace) * 0.86, 0.55);
  float edge = smoothstep(1.02, 0.6, rim + (puff - 0.5) * 0.5);
  float hole = smoothstep(lit * 1.7 - 0.5, lit * 1.7, away + (puff - 0.5) * 0.7);
  float high = clamp(uSpread.y / 0.36, 0.0, 1.0);
  float amount = edge * mix(0.92, smoothstep(0.22, 0.62, puff), 0.35 + 0.5 * high) * hole * (1.0 - lit) * uLook.y;
  // Dark and blue below, silver where the tops catch the light, each puff brighter towards the lantern above.
  float top = smoothstep(0.3, 0.72, puff + (noise(at * 0.95 - drift * 1.4 + 0.22) - puff) * -1.1);
  vec3 colour = mix(vec3(0.030, 0.036, 0.120), vec3(0.23, 0.27, 0.50), top * 0.75 + high * 0.2);
  colour = mix(colour, vec3(0.74, 0.78, 0.93), top * high * 0.75);
  colour = mix(colour, vec3(1.0, 0.49, 0.11), smoothstep(0.0, 0.7, lit));
  outColour = vec4(colour * amount * RANGE, amount);
}`,
};

// A glint where a beam turns at a mirror or strikes a piece. It always faces the player.
export const SPARK = {
  vertex: `${HEAD}
layout(location = 0) in vec2 aCorner;
uniform mat4 uView;
uniform vec3 uAt, uEye;
uniform float uSize;
out vec2 vPlace;
void main() {
  vec3 out_ = normalize(uEye - uAt), right = normalize(cross(vec3(0.0, 1.0, 0.0), out_)), up = cross(out_, right);
  vPlace = vec2(aCorner.x, aCorner.y * 2.0 - 1.0);
  gl_Position = uView * vec4(uAt + (right * vPlace.x + up * vPlace.y) * uSize + out_ * 0.12, 1.0);
}`,
  fragment: `${HEAD}
in vec2 vPlace;
uniform float uBright;
uniform vec3 uTone;
out vec4 outColour;
void main() {
  float d = length(vPlace), soft = pow(max(1.0 - d, 0.0), 2.6);
  vec2 q = abs(vPlace);
  float rays = max(0.0, 1.0 - q.x * 1.05) * smoothstep(0.075, 0.0, q.y) + max(0.0, 1.0 - q.y * 1.05) * smoothstep(0.075, 0.0, q.x);
  outColour = vec4((uTone * soft * 0.6 + mix(uTone, vec3(1.0), 0.6) * (rays * 0.45 * (1.0 - d * 0.6) + pow(soft, 4.0) * 1.6)) * uBright * RANGE, 0.0);
}`,
};

export const MOTE = {
  vertex: `${HEAD}
layout(location = 0) in vec4 aSeed;
uniform mat4 uView;
uniform vec2 uMat;
uniform float uTime, uSize;
out float vBright;
void main() {
  float t = uTime * (0.02 + aSeed.w * 0.03) + aSeed.z * 10.0;
  vec3 at = vec3((aSeed.x * 2.0 - 1.0) * (uMat.x + 2.4) + sin(t * 3.1 + aSeed.y * 6.0) * 0.5,
    0.5 + fract(aSeed.z + t * 0.35) * 3.4, (aSeed.y * 2.0 - 1.0) * (uMat.y + 2.0) + cos(t * 2.3 + aSeed.x * 6.0) * 0.5);
  float life = fract(aSeed.z + t * 0.35);
  vBright = smoothstep(0.0, 0.2, life) * smoothstep(1.0, 0.7, life) * (0.55 + 0.45 * sin(t * 21.0 + aSeed.x * 40.0));
  gl_Position = uView * vec4(at, 1.0);
  gl_PointSize = uSize * (0.6 + aSeed.w) / gl_Position.w;
}`,
  fragment: `${HEAD}
in float vBright;
out vec4 outColour;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  outColour = vec4(vec3(1.0, 0.58, 0.13) * pow(max(1.0 - d, 0.0), 2.0) * vBright * 0.3 * RANGE, 0.0);
}`,
};

// The sea of the Atlas: a chart painted on vellum, whose water moves.
export const SEA = {
  vertex: `${HEAD}
layout(location = 0) in vec3 aPosition;
uniform mat4 uView, uLight;
out vec3 vWorld;
out vec4 vShadow;
void main() {
  vWorld = aPosition;
  vShadow = uLight * vec4(aPosition + vec3(0.0, 0.03, 0.0), 1.0);
  gl_Position = uView * vec4(aPosition, 1.0);
}`,
  fragment: `${HEAD}
precision highp sampler2DShadow;
in vec3 vWorld;
in vec4 vShadow;
uniform sampler2DShadow uShadowMap;
uniform vec3 uEye, uToLight;
uniform vec4 uIsles[5];  // Where each island is, how wide, and how brightly its Beacon burns.
uniform vec4 uRing;      // The island pointed at, how wide the ring round it is, and how strong.
uniform vec3 uSweep;     // Which way the Lighthouse looks, and how bright it is.
uniform vec4 uRisen, uBurning; // How far the cairn of each Confluence has risen, and how brightly it burns: NE, NW, SE, SW.
uniform float uTime, uWarmth, uEdge, uDawn;
out vec4 outColour;
${NOISE}
void main() {
  vec2 p = vWorld.xz;
  float r = length(p), swell = noise(p * 2.3 + vec2(uTime * 0.16, uTime * 0.07)), chop = noise(p * 7.0 - vec2(uTime * 0.23, uTime * -0.31));
  float shore = 9.0, warm = 0.0;
  for (int i = 0; i < 5; i++) {
    float d = length(p - uIsles[i].xy) - uIsles[i].z;
    shore = min(shore, d);
    warm += uIsles[i].w * exp(-max(d, 0.0) * 2.6);
  }
  // The cairns lie where the table's four quarters mirror each other, so one distance does for all.
  float e = length(abs(p) - vec2(1.72)), high = 0.0, fire = 0.0;
  int quarter = (p.x < 0.0 ? 1 : 0) + (p.y > 0.0 ? 2 : 0);
  high = uRisen[quarter];
  fire = uBurning[quarter];
  shore = min(shore, e - 0.36 * high + (1.0 - high) * 2.0);
  warm += fire * exp(-max(e - 0.36, 0.0) * 2.8) * 0.8;
  float wave = swell * 0.65 + chop * 0.35 - 0.5;
  vec3 deep = mix(vec3(0.010, 0.040, 0.075), vec3(0.018, 0.075, 0.105), swell), shallow = vec3(0.075, 0.23, 0.22);
  deep = mix(deep, vec3(0.030, 0.115, 0.170) * (0.75 + 0.5 * swell), uDawn);
  vec3 base = mix(shallow, deep, smoothstep(0.0, 0.62, shore + wave * 0.25));
  // Engraved as a chart is: lines of foam that follow each coast, waves in rows, and the rhumb lines of the compass.
  float coast = smoothstep(0.55, 0.92, sin(shore * 34.0 - uTime * 1.1 + swell * 5.0)) * smoothstep(0.46, 0.06, shore);
  float rows = smoothstep(0.90, 1.0, sin(p.y * 30.0 + sin(p.x * 9.0 + swell * 4.0) * 1.3 + uTime * 0.35)) * smoothstep(0.42, 0.7, chop) * smoothstep(0.35, 0.7, shore);
  float angle = atan(p.y, p.x), rhumb = smoothstep(0.012, 0.004, abs(sin(angle * 8.0)) * r / 8.0) * smoothstep(0.9, 1.4, r);
  base += vec3(0.42, 0.52, 0.48) * coast * 0.5 + vec3(0.20, 0.30, 0.32) * rows * 0.35 + vec3(0.40, 0.27, 0.10) * rhumb * 0.22;
  // The painted water ends in bare vellum.
  float vellum = smoothstep(uEdge - 0.42, uEdge - 0.26, r + wave * 0.2);
  float ink = smoothstep(0.022, 0.008, abs(r + wave * 0.2 - uEdge + 0.36));
  vec3 skin = vec3(0.62, 0.45, 0.25) * (0.86 + 0.28 * noise(p * vec2(9.0, 23.0)));
  base = mix(base, skin * (1.0 - 0.7 * ink), vellum);

  vec3 q = vShadow.xyz * 0.5 + 0.5;
  float shade = texture(uShadowMap, vec3(q.xy, q.z - 0.0008));
  vec3 n = normalize(vec3((swell - 0.5) * 0.5 + (chop - 0.5) * 0.55, 1.0, (chop - 0.5) * 0.6 - (swell - 0.5) * 0.4)), toEye = normalize(uEye - vWorld);
  vec3 key = vec3(1.0, 0.70, 0.36) * 1.15 * uWarmth, fill = vec3(0.24, 0.30, 0.46);
  vec3 colour = base * (fill + key * max(uToLight.y, 0.0) * shade);
  float wet = 1.0 - vellum, glint = pow(max(dot(normalize(vec3(n.x * 0.5, 1.0, n.z * 0.5)), normalize(uToLight + toEye)), 0.0), 14.0) * smoothstep(0.80, 0.95, noise(p * vec2(17.0, 31.0) + uTime * vec2(0.3, -0.5))) * wet;
  colour += key * glint * shade * 0.55 + vec3(0.10, 0.14, 0.22) * wet * pow(1.0 - max(dot(n, toEye), 0.0), 3.0);
  // Light from the Beacons lies on the water in broken streaks.
  colour += vec3(1.0, 0.36, 0.05) * warm * (0.055 + 0.34 * smoothstep(0.60, 0.88, noise(p * vec2(9.0, 26.0) + uTime * vec2(0.12, -0.35)))) * mix(0.5, 1.0, wet);
  // Far under the four Confluence Waters something golden stirs.
  float stir = smoothstep(0.35, 1.0, sin(e * 17.0 - uTime * 1.3)) * exp(-e * e * 3.2) * (0.6 + 0.4 * sin(uTime * 0.5 + angle)) * (1.0 - 0.8 * high);
  colour = mix(colour, vec3(1.0, 0.52, 0.09) * 0.62, stir * 0.55 * wet);
  // The dawn comes in low from behind the table, and lies amber on the backs of the waves.
  float gild = smoothstep(0.50, 0.72, swell * 0.38 + chop * 0.42 + 0.10 + 0.13 * sin(p.y * 24.0 + swell * 9.0 - uTime * 0.6)) * uDawn * wet;
  colour = mix(colour, vec3(1.0, 0.60, 0.24) * (0.50 + 0.30 * smoothstep(2.0, -3.4, p.y)), gild * 0.55);
  colour *= mix(vec3(1.0), vec3(1.22, 1.06, 0.88), uDawn);
  float along = dot(p / max(r, 0.01), uSweep.xy), sweep = smoothstep(0.972, 0.998, along) * smoothstep(0.75, 1.3, r) * uSweep.z;
  colour += vec3(1.0, 0.66, 0.26) * sweep * (0.16 + 0.55 * chop) * (0.35 + 0.65 * wet);
  float ring = smoothstep(0.035, 0.012, abs(length(p - uRing.xy) - uRing.z)) * uRing.w;
  colour += vec3(1.0, 0.68, 0.24) * ring * 0.9;
  outColour = vec4(colour * RANGE, clamp(ring * 0.35 + stir * 0.10 + sweep * 0.2 + glint * 0.2, 0.0, 1.0));
}`,
};

// All the fog banks of the Atlas in one sheet, drawn once low and once higher up: far cheaper than a patch for each.
export const BANKS = {
  vertex: `${HEAD}
layout(location = 0) in vec3 aPosition;
uniform mat4 uView;
uniform float uHeight;
out vec2 vPlace;
void main() {
  vPlace = aPosition.xz;
  gl_Position = uView * vec4(aPosition.x, uHeight, aPosition.z, 1.0);
}`,
  fragment: `${HEAD}
in vec2 vPlace;
uniform vec4 uBanks[8];  // Where each bank lies, how wide, and how thick.
uniform vec2 uParting[8];// How far its Beacon has driven it off, and how high it reaches.
uniform float uTime, uHeight;
out vec4 outColour;
${NOISE}
void main() {
  // Banks do not overlap by much, so only the nearest counts.
  float best = 9.0;
  vec4 bank = vec4(0.0);
  vec2 parting = vec2(0.0);
  for (int i = 0; i < 8; i++) {
    float d = length(vPlace - uBanks[i].xy) / uBanks[i].z;
    if (d < best && uBanks[i].w > 0.0) {
      best = d;
      bank = uBanks[i];
      parting = uParting[i];
    }
  }
  if (best > 1.25 || uHeight > parting.y) discard;
  float side = uHeight > 0.2 ? -1.0 : 1.0, lit = parting.x;
  vec2 q = vPlace - bank.xy, drift = uTime * vec2(0.055, 0.03) * side, at = vPlace * 2.0 + uHeight * 23.0;
  float swirl = noise(at + drift) - 0.5;
  at += vec2(-q.y, q.x) * swirl * 1.3 - q * lit * 1.8;
  float puff = noise(at * 0.95 - drift * 1.4) * 0.64 + noise(at * 2.5 + drift * 1.9) * 0.36;
  float edge = smoothstep(1.12, 0.52, best + (puff - 0.5) * 0.75);
  float hole = smoothstep(lit * 1.9 - 0.5, lit * 1.9, best + (puff - 0.5) * 0.7);
  float amount = edge * mix(0.95, smoothstep(0.25, 0.66, puff), parting.y < 0.3 ? 0.3 : 0.62) * hole * (1.0 - lit) * bank.w;
  float top = smoothstep(0.32, 0.70, puff);
  vec3 colour = mix(vec3(0.045, 0.055, 0.16), vec3(0.42, 0.47, 0.70), top * (side < 0.0 ? 1.0 : 0.8));
  // A golden veil lies over the four Confluence Waters, whose fog keeps low.
  if (parting.y < 0.3) colour = mix(vec3(0.34, 0.225, 0.17), vec3(0.92, 0.62, 0.29), top);
  colour = mix(colour, vec3(1.0, 0.49, 0.11), smoothstep(0.0, 0.7, lit));
  outColour = vec4(colour * amount * RANGE, amount);
}`,
};

// ---- After the scene ----

// One triangle that covers the whole picture.
export const COVER = `${HEAD}
out vec2 vPlace;
void main() {
  vPlace = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0;
  gl_Position = vec4(vPlace * 2.0 - 1.0, 0.0, 1.0);
}`;

// What blooms, at a quarter of the width and height: whatever says that it glows, and anything far brighter than paper.
export const BRIGHT = {
  vertex: COVER,
  fragment: `${HEAD}
in vec2 vPlace;
uniform sampler2D uScene;
out vec4 outColour;
vec3 part(vec2 off) {
  vec4 c = texture(uScene, vPlace + off / vec2(textureSize(uScene, 0)));
  vec3 light = c.rgb / RANGE;
  float over = max(max(light.r, max(light.g, light.b)) - 1.9, 0.0);
  // Heavy for its brightness, a single bright pixel would flicker.
  vec3 kept = light * max(c.a, over / (over + 1.2));
  return kept / (1.0 + max(kept.r, max(kept.g, kept.b)) * 0.25);
}
void main() {
  outColour = vec4((part(vec2(-1.0)) + part(vec2(1.0, -1.0)) + part(vec2(-1.0, 1.0)) + part(vec2(1.0))) * 0.25 * RANGE, 1.0);
}`,
};

// Half of a Gaussian blur, 13 pixels wide in 7 reads.
export const BLUR = {
  vertex: COVER,
  fragment: `${HEAD}
in vec2 vPlace;
uniform sampler2D uScene;
uniform vec2 uStep;
out vec4 outColour;
void main() {
  vec3 sum = texture(uScene, vPlace).rgb * 0.1370;
  sum += (texture(uScene, vPlace + uStep * 1.4584).rgb + texture(uScene, vPlace - uStep * 1.4584).rgb) * 0.2393;
  sum += (texture(uScene, vPlace + uStep * 3.4039).rgb + texture(uScene, vPlace - uStep * 3.4039).rgb) * 0.1394;
  sum += (texture(uScene, vPlace + uStep * 5.3510).rgb + texture(uScene, vPlace - uStep * 5.3510).rgb) * 0.0528;
  outColour = vec4(sum, 1.0);
}`,
};

// Develops the picture: bloom, a warm vignette, the ACES film curve, softened edges, and sRGB.
export const DEVELOP = {
  vertex: COVER,
  fragment: `${HEAD}
in vec2 vPlace;
uniform sampler2D uScene, uBloom;
uniform float uShade;  // How far the picture has sunk into the dark, on the way between the Atlas and a shrine.
out vec4 outColour;
/** Squeezes any light under 1, so that a very bright pixel does not outweigh the dark one beside it. */
vec3 look(vec2 place) {
  vec3 c = texture(uScene, place).rgb * (1.0 / RANGE);
  return c / (1.0 + max(c.r, max(c.g, c.b)));
}
float tone(vec3 c) { return sqrt(dot(c, vec3(0.299, 0.587, 0.114))); }
/** Narkowicz's fit of the ACES curve. */
vec3 film(vec3 c) {
  // The curve bends each colour by itself, which bleaches paper and reddens the dark. This gives some of that back.
  c = max(mix(vec3(dot(c, vec3(0.27, 0.67, 0.06))), c, 1.08), 0.0) + 0.0025;
  return clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
}
void main() {
  vec2 pixel = 1.0 / vec2(textureSize(uScene, 0)), off = vPlace - 0.5;
  // FXAA: finds which way an edge runs from the corners round each pixel, and blurs along it. Smooth places skip it.
  #ifdef CRISP
  // Every pixel as it was drawn, with no bloom and no softened edges.
  vec3 colour = texelFetch(uScene, ivec2(gl_FragCoord.xy), 0).rgb;
  #else
  vec3 colour = look(vPlace);
  float m = tone(colour), nw = tone(look(vPlace - pixel)), ne = tone(look(vPlace + pixel * vec2(1.0, -1.0)));
  float sw = tone(look(vPlace + pixel * vec2(-1.0, 1.0))), se = tone(look(vPlace + pixel));
  float low = min(m, min(min(nw, ne), min(sw, se))), high = max(m, max(max(nw, ne), max(sw, se)));
  if (high - low > max(0.035, high * 0.09)) {
    vec2 way = vec2(sw + se - nw - ne, nw + sw - ne - se);
    float soft = max((nw + ne + sw + se) * 0.03125, 0.0078);
    way = clamp(way / (min(abs(way.x), abs(way.y)) + soft), -8.0, 8.0) * pixel;
    vec3 close = 0.5 * (look(vPlace - way / 6.0) + look(vPlace + way / 6.0));
    vec3 wide = close * 0.5 + 0.25 * (look(vPlace - way * 0.5) + look(vPlace + way * 0.5));
    float t = tone(wide);
    colour = t < low || t > high ? close : wide;
  }
  colour /= max(1.0 - max(colour.r, max(colour.g, colour.b)), 0.001);
  colour += texture(uBloom, vPlace).rgb * (0.55 / RANGE);
  #endif
  #ifdef DAY
  colour = film(colour * 0.7);
  #else
  float vignette = smoothstep(0.38, 0.86, length(off * vec2(1.0, 1.08))) * 0.62;
  colour = film(colour * 0.86 * mix(vec3(1.0), vec3(0.50, 0.42, 0.40), vignette));
  #endif
  colour = mix(colour, vec3(0.008, 0.010, 0.022), uShade);
  colour = mix(colour * 12.92, 1.055 * pow(colour, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, colour));
  // A grain finer than one step of the screen's colours hides the steps in the dark.
  outColour = vec4(colour + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0, 1.0);
}`,
};

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    throw new Error(`Shader did not compile: ${gl.getShaderInfoLog(shader)}`);
  }
  return shader;
}

/**
 * Links a program and looks up every uniform it uses, by name. `range` is what light is multiplied by where it is stored: less
 * than 1 leaves room for the brightest parts in a target that can not hold more than 1. `crisp` leaves out what only softens.
 */
export function link(gl, { vertex, fragment }, range = 1, crisp = false) {
  const program = gl.createProgram(), own = fragment.replace(HEAD, `${HEAD}#define RANGE ${range.toFixed(3)}\n${crisp ? "#define CRISP\n" : ""}`);
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vertex));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, own));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(`Shaders did not link: ${gl.getProgramInfoLog(program)}`);
  }
  const at = {}, count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) ?? 0;
  for (let i = 0; i < count; i++) {
    const { name } = gl.getActiveUniform(program, i);
    at[name] = gl.getUniformLocation(program, name);
  }
  return { program, at };
}
