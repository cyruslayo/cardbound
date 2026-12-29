// The sea of the Folded Atlas, and the glass of its Standing Mirrors.
//
// The water is one flat sheet for each cell, and everything on it is worked out for each pixel from a small chart of the room: how
// far it is to the nearest shore, which way the current runs, and where rafts and sunken boulders lie. So foam hugs whatever
// moves, and nothing has to be built anew when it does.

import { HAZE, TO_DISPLAY } from "./gl_folded_shaders.js";
import { HEAD, NOISE } from "./gl_shaders.js";

/** How low the water lies under the floors. */
export const LEVEL = -0.13;
export const ROCKS = 8, RAFTS = 2;

export const SEA = {
  vertex: `${HEAD}
layout(location = 0) in vec3 aPosition;
layout(location = 2) in vec2 aPlace;
uniform mat4 uView, uModel, uLight;
out vec3 vWorld, vShadow;
out vec2 vFlat, vFall;
void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vWorld = world.xyz;
  // Where it lies on the chart, which does not change while a flap turns.
  #ifdef TORUS
  // Unlike the chart, the swell must not know where the map begins again.
  vFlat = world.xz;
  vFall = vec2(aPlace.x, aPlace.y + uModel[3].x + uModel[3].z);
  #else
  vFlat = aPosition.xz;
  vFall = aPlace;
  #endif
  vShadow = (uLight * vec4(world.xyz + vec3(0, 0.03, 0), 1.0)).xyz * 0.5 + 0.5;
  gl_Position = uView * world;
}`,
  fragment: `${HEAD}
precision highp sampler2DShadow;
in vec3 vWorld, vShadow;
in vec2 vFlat, vFall;            // vFall: how far down a fall it is, and where along the edge.
uniform sampler2DShadow uShadowMap;
uniform sampler2D uChart;        // For each cell: 0 void, 0.25 land, 0.5 still water, then running north, east, south and west.
#ifdef TORUS
uniform sampler2D uWaterField;   // Precomputed shore (R), brink (G), flow.x (B), flow.y (A).
#endif
uniform sampler2D uCells;
uniform vec3 uEye, uToLight, uWaterMood;
uniform vec2 uHalf;
uniform int uSide;               // Which fold state it lies in: 0 for the chart of the open island, 1 to 4 for those of the folded ones.
uniform float uTime, uSheet;
uniform vec4 uRocks[${ROCKS}];   // Place, half its width, and how much of it is in the water.
uniform vec4 uRafts[${RAFTS}];   // Place, and how it is moving.
out vec4 outColour;
${NOISE}${HAZE}${TO_DISPLAY}
/** 0 void, 1 land, 2 still water, 3 to 6 running. */
int chart(ivec2 at) {
  #ifdef TORUS
  ivec2 size = textureSize(uChart, 0);
  return int(texelFetch(uChart, ((at % size) + size) % size, 0).r * 8.0 + 0.5) - 1;
  #endif
  if (at.x < 0 || at.y < 0 || at.x > 15 || at.y > 11) return 0;
  return int(texelFetch(uChart, at + ivec2(0, 12 * uSide), 0).r * 8.0 + 0.5) - 1;
}
const vec2 WAYS[4] = vec2[4](vec2(0, -1), vec2(1, 0), vec2(0, 1), vec2(-1, 0));
void main() {
  vec3 toEye = normalize(uEye - vWorld);
  vec3 white = vec3(1.06, 1.05, 1.00);
  if (vFall.x > 0.0) {
    // Over the edge of the world: threads of water that thin out into mist.
    float run = noise(vec2(vFall.y * 11.0, vFall.x * 1.5 - uTime * 2.3)) * 0.6 + noise(vec2(vFall.y * 27.0, vFall.x * 3.1 - uTime * 3.4)) * 0.4;
    if (run < 0.16 + vFall.x * 0.52) discard;
    vec3 fall = mix(vec3(0.05, 0.50, 0.60), white, smoothstep(0.38, 0.72, run + vFall.x * 0.22));
    fall = mix(fall, vec3(0.62, 0.76, 0.96), smoothstep(0.25, 1.0, vFall.x));
    #ifdef TORUS
    fall = hazed(fall, toEye, length(uEye - vWorld), uSheet);
    #endif
    outColour = vec4(toDisplay(fall), 0.0);
    return;
  }
  vec2 spot = vFlat + uHalf, p = vFlat;
  ivec2 cell = ivec2(floor(spot + 0.5));
  vec2 within = spot - vec2(cell);
  // How far it is to the nearest shore, and to the nearest land of any kind, for depth.
  #ifdef TORUS
  vec2 wfSize = vec2(textureSize(uChart, 0));
  vec4 wf = texture(uWaterField, (spot + 0.5) / wfSize);
  float shore = wf.r * 1.5;
  float bakedBrink = wf.g * 0.5;
  vec2 flow = wf.ba * 2.0 - 1.0;
  float runs = min(length(flow), 1.0);
  #else
  float shore = 1.5;
  vec2 flow = vec2(0.0);
  float runs = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    int kind = chart(cell + ivec2(x, y));
    vec2 gap = abs(within - vec2(x, y)) - 0.5;
    if (kind == 1) shore = min(shore, length(max(gap, 0.0)));
    else if (kind > 2) {
      // A current spreads a little over its banks, and round its corners.
      float share = clamp(1.0 - length(max(gap + 0.06, 0.0)) * 5.0, 0.0, 1.0);
      if (x == 0 && y == 0) share *= 2.0;
      flow += WAYS[kind - 3] * share;
      runs = max(runs, share);
    }
  }
  runs = min(runs, 1.0);
  #endif
  int own = chart(cell);
  vec2 stream = own > 2 ? WAYS[own - 3] : (length(flow) > 0.01 ? normalize(flow) : vec2(0.0));
  float bank = shore, wobble = noise(p * 5.2 + uTime * 0.35) - 0.5;
  for (int i = 0; i < ${ROCKS}; i++) {
    if (uRocks[i].w <= 0.01) continue;
    vec2 off = p - uRocks[i].xy;
    #ifdef TORUS
    vec2 size = vec2(textureSize(uChart, 0));
    off -= size * round(off / size);
    #endif
    bank = min(bank, mix(1.5, max(length(off) - uRocks[i].z, 0.0), uRocks[i].w));
  }
  float wake = 0.0;
  #ifndef TORUS
  for (int i = 0; i < ${RAFTS}; i++) {
    if (uRafts[i].x > 90.0) continue;
    vec2 off = p - uRafts[i].xy;
    bank = min(bank, length(max(abs(off) - 0.45, 0.0)) + 0.02);
    float speed = length(uRafts[i].zw);
    if (speed > 0.02) {
      vec2 way = uRafts[i].zw / speed;
      float behind = -dot(off, way), aside = abs(dot(off, vec2(-way.y, way.x)));
      wake = max(wake, speed * smoothstep(0.35, 0.6, behind) * smoothstep(1.9, 0.6, behind) * smoothstep(0.13, 0.02, abs(aside - 0.30 - behind * 0.16)));
    }
  }
  #endif

  // Long swell and small ripples, which bend what is mirrored. Those of a current run along with it, and fade out at its banks.
  vec2 drift = own > 2 ? stream * uTime : vec2(0.0);
  float swept = 0.0, a = noise(p * 2.6 + vec2(uTime * 0.22, uTime * 0.13)), b = noise(p * 5.7 - vec2(uTime * 0.26, -uTime * 0.31));
  if (own > 2) {
    vec2 bankside = step(vec2(0.0), within) * 2.0 - 1.0;
    float acrossX = chart(cell + ivec2(int(bankside.x), 0)) == own ? 0.0 : abs(within.x), acrossY = chart(cell + ivec2(0, int(bankside.y))) == own ? 0.0 : abs(within.y);
    swept = smoothstep(0.5, 0.3, max(acrossX, acrossY));
    a = mix(a, noise(p * 2.6 - drift * 2.1), swept);
    b = mix(b, noise(p * 5.7 - drift * 4.2), swept);
  }
  vec3 n = normalize(vec3((a - 0.5) * 0.30 + (b - 0.5) * 0.22, 1.0, (b - 0.5) * 0.30 - (a - 0.5) * 0.18));

  // Translucent seafoam-teal over shallow shelves, cerulean-sapphire further out.
  float deep = smoothstep(0.0, 0.95, shore + (a - 0.5) * 0.28);
  vec3 body = mix(vec3(0.20, 0.66, 0.64), vec3(0.04, 0.42, 0.58), smoothstep(0.0, 0.42, deep));
  body = mix(body, vec3(0.018, 0.20, 0.46), smoothstep(0.38, 1.0, deep));
  // Sand that shows through right at the edge.
  body = mix(vec3(0.62, 0.66, 0.42), body, smoothstep(-0.02, 0.2, shore + wobble * 0.05));
  body *= uWaterMood;
  body = mix(body, body * vec3(0.72, 0.90, 0.94) + vec3(0.0, 0.03, 0.05), runs * 0.55);

  #ifdef CRISP
  float sun = texture(uShadowMap, vec3(vShadow.xy, vShadow.z - 0.0009));
  #else
  float sun = 0.0;
  vec2 texel = 1.4 / vec2(textureSize(uShadowMap, 0));
  for (int i = 0; i < 4; i++) sun += 0.25 * texture(uShadowMap, vec3(vShadow.xy + texel * vec2(i % 2 == 0 ? -1.0 : 1.0, i < 2 ? -1.0 : 1.0), vShadow.z - 0.0009));
  #endif
  vec3 colour = body * (vec3(1.0, 0.92, 0.76) * 0.98 * sun + vec3(0.30, 0.40, 0.56));

  // Sunlight that the ripples gather into a net on the sea bed.
  // Two nets that slide over each other: where both are bright there are knots of light, and thin threads between them.
  #if !defined(TORUS) || !defined(CRISP)
  vec2 net = p * 4.4 + (vec2(a, b) - 0.5) * 0.9;
  float one = 1.0 - abs(noise(net + vec2(uTime * 0.33, uTime * 0.21)) * 2.0 - 1.0), two = 1.0 - abs(noise(net * 1.27 + vec2(5.2 - uTime * 0.29, 3.1 + uTime * 0.34)) * 2.0 - 1.0);
  float caustic = pow(one * two, 3.5) * 1.5 + pow(max(one, two), 14.0) * 0.16;
  colour += vec3(0.55, 1.0, 0.82) * caustic * (0.42 - 0.24 * deep) * (0.2 + 0.8 * sun) * (1.0 - 0.6 * swept);
  #endif

  // The sky, more of it the flatter one looks, and glints of the sun.
  float facing = max(dot(n, toEye), 0.0), fresnel = 0.03 + 0.97 * pow(1.0 - facing, 5.0);
  vec3 up = reflect(-toEye, n);
  colour = mix(colour, mix(vec3(1.0, 0.82, 0.62), vec3(0.26, 0.52, 0.98), smoothstep(0.0, 0.7, up.y)), fresnel * 0.75);
  float spark = pow(max(dot(n, normalize(uToLight + toEye)), 0.0), 260.0);
  colour += vec3(1.0, 0.90, 0.68) * spark * sun * 1.8;
  // Sparks: at random places on a fine grid, each a small star that comes and goes.
  #if !defined(TORUS) || !defined(CRISP)
  vec2 grain = p * 9.0, seat = floor(grain);
  float lot = fract(sin(dot(seat, vec2(12.9898, 78.233))) * 43758.5453), when = fract(lot * 7.0 + uTime * (0.25 + 0.3 * lot));
  vec2 off_ = fract(grain) - 0.5 - (vec2(fract(lot * 17.0), fract(lot * 31.0)) - 0.5) * 0.5;
  float star = max(smoothstep(0.24, 0.0, length(off_)), smoothstep(0.42, 0.0, abs(off_.x) + abs(off_.y) * 7.0));
  colour += vec3(1.0, 0.95, 0.8) * star * step(0.80, lot) * smoothstep(0.0, 0.12, when) * smoothstep(0.34, 0.12, when) * sun * 1.3;
  #endif

  // Ribbons and arrowheads of foam that run with a current.
  float foam = 0.0;
  if (runs > 0.01) {
    float u = dot(p, stream), v = dot(within, vec2(-stream.y, stream.x));
    float bits = noise(p * 9.0 - stream * uTime * 2.6);
    float arrow = fract(u * 1.5 + abs(v) * 0.95 - uTime * 1.15);
    float head = smoothstep(0.0, 0.05, arrow) * smoothstep(0.25, 0.17, arrow) * smoothstep(0.40, 0.33, abs(v));
    float ribbon = smoothstep(0.66, 0.84, noise(vec2(v * 26.0 + 3.0, u * 2.4 - uTime * 2.9))) * smoothstep(0.5, 0.42, abs(v));
    foam = max(head * (0.66 + 0.5 * bits), ribbon * 0.42) * (own > 2 ? 1.0 : runs * 0.0);
  }
  // A crisp line along every shore, and a fainter one that breathes in and out from it.
  float lap = bank + wobble * 0.055, breath = fract(uTime * 0.16 + a * 0.35);
  float line = smoothstep(0.105, 0.078, lap);
  float ring = smoothstep(0.024, 0.008, abs(lap - 0.12 - breath * 0.17)) * (1.0 - breath) * step(0.3, noise(p * 7.0 + 9.0));
  foam = max(foam, max(line, ring * 0.75));
  // It turns white where it goes over the edge.
  #ifdef TORUS
  float brink = bakedBrink;
  #else
  float brink = 1.0;
  for (int i = 0; i < 4; i++) if (chart(cell + ivec2(WAYS[i])) == 0) brink = min(brink, 0.5 - dot(within, WAYS[i]));
  #endif
  foam = max(foam, smoothstep(0.07, 0.02, brink + wobble * 0.08) * 0.8);
  foam = max(foam, wake * (0.55 + 0.6 * noise(p * 12.0 + uTime)));
  // Subtle depth-attenuated submerged stone tile grid (pure ALU, compatible with WATER_FIELD = 7 Crisp fast-path).
  vec2 tileEdge = abs(fract(spot + 0.5) - 0.5);
  float edgeDist = 0.5 - max(tileEdge.x, tileEdge.y);
  float grout = 1.0 - smoothstep(0.015, 0.046, edgeDist);
  float gridAlpha = grout * (1.0 - clamp(foam, 0.0, 1.0)) * smoothstep(4.2, 0.05, shore) * (0.38 + 0.52 * sun) * (1.0 - 0.35 * swept) * 0.38;
  colour = mix(colour, colour * vec3(0.48, 0.56, 0.68), gridAlpha);
  colour = mix(colour, white * (0.72 + 0.32 * sun), clamp(foam, 0.0, 0.96));

  vec4 light = texture(uCells, (spot + 0.5) / vec2(textureSize(uCells, 0)));
  colour += (vec3(1.0, 0.56, 0.06) * light.r * 0.4 + vec3(0.06, 0.92, 0.36) * light.g * 0.42 + vec3(0.50, 0.18, 1.0) * light.b * 0.5 + vec3(1.0, 0.07, 0.10) * light.a * 0.42) * 0.5;
  #ifdef TORUS
  colour = hazed(colour, toEye, length(uEye - vWorld), uSheet);
  #endif
  outColour = vec4(toDisplay(colour), spark * sun * 0.35);
}`,
};

// The pane of a Standing Mirror. First what lies behind everything seen in it, then a sheen over all that.
export const GLASS = {
  vertex: `${HEAD}
layout(location = 0) in vec3 aPosition;
uniform mat4 uView, uModel;
uniform int uKind;
out vec3 vWorld, vOwn;
void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vWorld = world.xyz;
  vOwn = aPosition;
  gl_Position = uView * world;
  // As far off as anything can be, so that all that is seen in the glass comes before it.
  if (uKind == 0) gl_Position.z = gl_Position.w * 0.99999;
}`,
  fragment: `${HEAD}
in vec3 vWorld, vOwn;
uniform int uKind;       // 0 the far side, 1 the sheen, 2 a mark and nothing else.
uniform vec3 uEye, uTone;
uniform float uTime, uFlash, uAwake;
out vec4 outColour;
${TO_DISPLAY}
void main() {
  if (uKind == 2) { outColour = vec4(0.0); return; }
  // The pane runs along z, and leans from its foot to its top.
  float up = clamp((vOwn.y - 0.09) / 0.68, 0.0, 1.0), across = vOwn.z / 0.36;
  if (uKind == 0) {
    outColour = vec4(toDisplay(mix(mix(vec3(0.30, 0.60, 0.86), vec3(0.74, 0.88, 1.0), up), uTone, 0.16)), 0.0);
    return;
  }
  float edge = max(abs(across), abs(up * 2.0 - 1.0)), slope = across * 0.55 + up;
  float streak = smoothstep(0.05, 0.0, abs(fract(slope * 0.5 + 0.18) - 0.32) - 0.035) * 0.20 + smoothstep(0.02, 0.0, abs(fract(slope * 0.5 + 0.18) - 0.44) - 0.008) * 0.26;
  float rim = smoothstep(0.80, 1.0, edge), sweep = smoothstep(0.12, 0.0, abs(slope - fract(uTime * 0.22) * 2.6 + 0.8)) * uAwake;
  float a = clamp(0.05 + streak + rim * 0.42 + sweep * 0.35 + uFlash * 0.85, 0.0, 1.0);
  outColour = vec4(toDisplay(mix(uTone, vec3(1.25), 0.45 + 0.5 * uFlash)) * a, a * 0.8 + uFlash * 0.3);
}`,
};
