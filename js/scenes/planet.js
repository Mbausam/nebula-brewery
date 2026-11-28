/**
 * Nebula Brewery — worlds
 * One renderer for every round thing you can visit.
 *
 * Each world is a few lines of noise describing its surface. That description is expensive,
 * so it is not run per pixel per frame: it is painted once onto a latitude–longitude map
 * (colour, shininess, the tilt of the ground, anything that glows), and worlds whose weather
 * moves are repainted a thin strip at a time. Drawing a world is then two texture reads,
 * plus the things that are worth doing exactly:
 *
 *   · day and night from the real geometry of a lit sphere; the terminator is soft only
 *     where there is air to scatter light
 *   · Saturn's rings as a true plane: they pass in front of and behind the planet, its
 *     shadow falls across them, and theirs falls on the cloud tops
 *   · craters as bowls with raised rims, shaded by their slope
 *   · bands that shear past each other on the gas giants (differential rotation)
 */

import { GLSL, clamp } from '../gfx/gl.js';
import { SKY_FRAG } from './sky.js';

const HELPERS = `
const float PI = 3.14159265;
vec3 hash33(vec3 p) {
  ivec3 q = ivec3(floor(p));
  uint h = pcg(uint(q.x) + pcg(uint(q.y) + pcg(uint(q.z)))), h2 = pcg(h);
  return vec3(float(h), float(h2), float(pcg(h2))) * (1.0 / 4294967296.0);
}
vec3 spinY(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c + v.z * s, v.y, v.z * c - v.x * s); }
vec3 tiltZ(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z); }
vec3 tiltX(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c); }
`;

/* ── painting a surface map ────────────────────────────────────────── */

const BAKE_HEAD = GLSL.HEAD + GLSL.HASH + GLSL.TNOISE + HELPERS + `
uniform vec3 uSunLocal;             /* where the sun is, in the world's own frame (matters for worlds that keep one face to it) */
uniform float uTime;
in vec2 vUv;
layout(location = 0) out vec4 oA;   /* colour (square-rooted, to keep the darks) and shininess */
layout(location = 1) out vec4 oB;   /* the tilted surface normal, and how much it glows */

float ridge(float x) { return 1.0 - abs(2.0 * x - 1.0); }
float fbm3x(vec3 p) {               /* six octaves: baking can afford the detail */
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 6; i++) { s += a * tnoise3(p); p = p * 2.03 + 11.7; a *= 0.5; }
  return s;
}
/* Impact craters at one scale: darker floors, bright rims, and the normal tipped by each bowl's slope. */
float craters(vec3 s, float k, float density, inout vec3 bn, float depth) {
  vec3 q = s * k, base = floor(q);
  float tone = 1.0;
  for (int i = 0; i < 8; i++) {
    vec3 c = base + vec3(float(i & 1), float((i >> 1) & 1), float(i >> 2));
    vec3 h = hash33(c + 17.0);
    if (h.z > density) continue;
    vec3 f = normalize(c + 0.2 + 0.6 * h);
    vec3 away = s - f;
    float len = length(away), rc = 0.14 + 0.32 * h.x * h.x, x = len * k / rc;
    if (x > 1.6) continue;
    vec3 dir = away / max(len, 1e-5);
    float wall = x < 1.0 ? 2.0 * x : -2.2 * (1.0 - smoothstep(1.0, 1.6, x));
    bn -= dir * wall * depth * (1.0 - smoothstep(1.3, 1.6, x));
    tone *= 1.0 - 0.22 * (1.0 - smoothstep(0.2, 0.9, x)) + 0.16 * exp(-sq((x - 1.0) / 0.14));
  }
  return tone;
}
/* bands that drift at different speeds. Two copies half a cycle apart are cross-faded so the shear never winds up. */
float sheared(vec3 s, float lat, vec3 stretch, float rate, float offset) {
  float ph = uTime / 80.0, f1 = fract(ph), f2 = fract(ph + 0.5);
  float k = rate * sin(lat * 8.0);
  float a = fbm3x(spinY(s, k * (20.0 + f1 * 80.0)) * stretch + offset);
  float b = fbm3x(spinY(s, k * (20.0 + f2 * 80.0)) * stretch + offset);
  return mix(b, a, 1.0 - abs(2.0 * f1 - 1.0));
}
`;
const BAKE_MAIN = `
void main() {
  float lon = (vUv.x - 0.5) * 2.0 * PI, lat = (vUv.y - 0.5) * PI;
  vec3 s = vec3(cos(lat) * cos(lon), sin(lat), cos(lat) * sin(lon));
  vec3 bn = s, albedo = vec3(0.5);
  float glow = 0.0, gloss = 0.0;
  surface(s, dot(s, uSunLocal), albedo, glow, gloss, bn);
  oA = vec4(sqrt(clamp(albedo, 0.0, 1.0)), clamp(gloss, 0.0, 1.0));
  oB = vec4(normalize(bn), glow);
}`;

/* ── drawing a world from its map ──────────────────────────────────── */
/* Every body gets its own rectangle of canvas, so only the pixels it covers do any work.
   (One full-screen shader with "if inside the planet…" costs the same everywhere: on Direct3D
   the branches are flattened and every pixel pays for every moon.) */

const BLIT = GLSL.HEAD + `
uniform sampler2D uSky; uniform float uDim;
in vec2 vUv; out vec4 o;
void main() { o = vec4(textureLod(uSky, vUv, 0.0).rgb * uDim, 1.0); }`;

/* a rectangle centred on uBox.xy with half-size uBox.zw (screen heights); vQ runs −1..1 across it */
const BOX_VS = `#version 300 es
precision highp float;
uniform vec4 uBox;
uniform float uAspect;
out vec2 vQ;
void main() {
  vQ = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  vec2 p = uBox.xy + vQ * uBox.zw;
  gl_Position = vec4(p.x / uAspect * 2.0, p.y * 2.0, 0.0, 1.0);
}`;

/* a sun in the frame: a disc that darkens to its edge, and its glare */
const SUN_FS = GLSL.HEAD + GLSL.TNOISE + `
uniform vec3 uColor; uniform float uPower, uTime, uReach;
in vec2 vQ; out vec4 o;
void main() {
  float rs = length(vQ) * uReach;                          /* in star radii */
  float mu = sqrt(max(1.0 - rs * rs, 0.0));
  float gran = 0.78 + 0.44 * tnoise3(vec3(vQ * uReach * 5.0, uTime * 0.1)) * (0.7 + 0.6 * tnoise3(vec3(vQ * uReach * 14.0, uTime * 0.17)));
  float disc = (1.0 - smoothstep(0.97, 1.0, rs)), out_ = max(rs - 1.0, 0.0);
  vec3 glare = uColor * uPower * (0.5 * exp(-out_ * 5.0) + 0.1 * exp(-out_ * 0.8)) * (1.0 - smoothstep(uReach * 0.6, uReach, rs));
  o = vec4(uColor * uPower * (0.4 + 0.8 * mu) * gran * disc + glare * (1.0 - disc), disc);
}`;

/* companions: moons, sister planets. Simple lit spheres, one small rectangle each. */
const MOON_VS = `#version 300 es
precision highp float;
uniform vec4 uBody[8];
uniform vec3 uBodyTint[8];
uniform float uAspect;
out vec2 vQ;
flat out vec3 vTint;
flat out float vPhase;
void main() {
  vQ = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  vec4 b = uBody[gl_InstanceID];
  vTint = uBodyTint[gl_InstanceID];
  vPhase = b.w + 7.0 * float(gl_InstanceID);
  vec2 p = b.xy + vQ * b.z * 1.06;
  gl_Position = vec4(p.x / uAspect * 2.0, p.y * 2.0, 0.0, 1.0);
}`;
const MOON_FS = GLSL.HEAD + GLSL.TNOISE + `
uniform vec3 uSun, uSunColor;
uniform float uTime, uBodyGlow, uLumpy;
in vec2 vQ; flat in vec3 vTint; flat in float vPhase;
out vec4 o;
void main() {
  vec2 q = vQ * 1.06;
  /* an asteroid is too small for gravity to pull it round: give it an uneven outline */
  vec2 rim = normalize(q + 1e-5) * 1.5 + vPhase * 5.0;
  q /= 1.0 - uLumpy * (0.36 * tnoise(rim) + 0.14 * tnoise(rim * 3.1 + 4.0));
  float r2 = dot(q, q);
  vec3 n = vec3(q, sqrt(max(1.0 - r2, 0.0)));
  float c = cos(vPhase + uTime * 0.02), s = sin(vPhase + uTime * 0.02);
  vec3 sb = vec3(n.x * c + n.z * s, n.y, n.z * c - n.x * s);
  /* a rock is all facets: lean the surface this way and that, so the light breaks up across it */
  vec3 rough = vec3(tnoise3(sb * 2.4 + vPhase + 5.0), tnoise3(sb * 2.4 + vPhase + 17.0), 0.5) - 0.5;
  float facing = dot(normalize(n + uLumpy * 1.2 * rough), uSun);
  float lit = smoothstep(-0.05, 0.2, facing) * mix(1.0, 0.25 + 0.75 * clamp(facing, 0.0, 1.0), uLumpy);
  float tex = 0.72 + 0.4 * tnoise3(sb * 3.0 + vPhase) + 0.15 * tnoise3(sb * 11.0);
  float a = (1.0 - smoothstep(0.94, 1.0, sqrt(r2)));
  o = vec4(vTint * tex * mix((0.015 + lit) * uSunColor, vec3(0.5 + 0.5 * n.z), uBodyGlow) * a, a);
}`;

/* the world itself, its air, and its rings */
const WORLD_FS = GLSL.HEAD + GLSL.HASH + GLSL.TNOISE + HELPERS + `
uniform sampler2D uMapA, uMapB;
uniform vec4 uBox;
uniform vec3 uSun, uSunColor, uRingN, uAtmoColor, uGlowLo, uGlowHi;
uniform vec4 uAtmo;                 /* air: limb power, strength over the disc, strength past the limb, scale height */
uniform vec2 uLimb;                 /* limb darkening: floor and power (1, 1 = none) */
uniform float uRadius, uTilt, uNod, uAngle, uRings, uNightGlow, uTerm, uPixel;
in vec2 vQ; out vec4 o;

float ringGrain(float rho) {
  float a = smoothstep(1.2, 1.26, rho) * (1.0 - smoothstep(2.26, 2.3, rho));
  a *= 0.25 + 0.75 * smoothstep(1.5, 1.56, rho);                                   /* the faint C ring */
  a *= 1.0 - 0.92 * smoothstep(1.94, 1.96, rho) * (1.0 - smoothstep(2.02, 2.04, rho));     /* the Cassini division */
  a *= 0.62 + 0.38 * tnoise(vec2(rho * 70.0, 3.0)) * (0.6 + 0.4 * tnoise(vec2(rho * 260.0, 9.0)));
  return a;
}

void main() {
  vec2 d = vQ * uBox.zw;                                    /* from the world's centre, in screen heights */
  float R = uRadius, r2 = dot(d, d), r = sqrt(r2);
  vec3 col = vec3(0.0);
  float alpha = 0.0;

  /* where this line of sight crosses the ring plane */
  float zr = 0.0, ringA = 0.0;
  vec3 ringCol = vec3(0.0);
  if (uRings > 0.5) {
    zr = -(uRingN.x * d.x + uRingN.y * d.y) / uRingN.z;
    vec3 Q = vec3(d, zr);
    float rho = length(Q) / R;
    ringA = ringGrain(rho);
    float along = dot(Q, uSun);
    float lit = (along < 0.0 && length(Q - along * uSun) < R) ? 0.07 : 1.0;          /* the planet's shadow on the rings */
    ringCol = mix(vec3(0.6, 0.5, 0.38), vec3(0.96, 0.9, 0.76), tnoise(vec2(rho * 22.0, 1.0))) * uSunColor * lit * (0.5 + 0.5 * abs(dot(uRingN, uSun)));
  }

  if (r < R) {
    vec3 n = vec3(d, sqrt(R * R - r2)) / R;
    vec3 s = spinY(tiltX(tiltZ(n, -uTilt), -uNod), -uAngle);                         /* the same point in the world's own frame */
    vec2 uv = vec2(atan(s.z, s.x) / (2.0 * PI) + 0.5, asin(clamp(s.y, -1.0, 1.0)) / PI + 0.5);
    vec4 A = textureLod(uMapA, uv, 0.0), B = textureLod(uMapB, uv, 0.0);
    vec3 albedo = A.rgb * A.rgb;
    vec3 bn = normalize(tiltZ(tiltX(spinY(normalize(B.xyz), uAngle), uNod), uTilt)); /* its tilted ground, back in our frame */
    float flat_ = dot(n, uSun), day = dot(bn, uSun);
    float light = smoothstep(-uTerm, uTerm + 0.12, day) * (0.55 + 0.45 * clamp(day, 0.0, 1.0)) * smoothstep(-0.12 - uTerm, 0.02, flat_);
    vec3 lit = albedo * uSunColor * light;
    lit += uSunColor * pow(max(dot(bn, normalize(uSun + vec3(0.0, 0.0, 1.0))), 0.0), 70.0) * A.a * light;
    if (uRings > 0.5) {
      vec3 S = n * R;
      float lam = -dot(uRingN, S) / dot(uRingN, uSun);
      if (lam > 0.0) lit *= 1.0 - 0.75 * ringGrain(length(S + lam * uSun) / R);       /* the rings' shadow on the cloud tops */
    }
    /* air, seen from above: it thickens towards the limb and only glows where the sun reaches it */
    float haze = pow(1.0 - n.z, uAtmo.x) * smoothstep(-0.3, 0.3, flat_);
    lit = mix(lit, uAtmoColor * uSunColor, clamp(haze * uAtmo.y, 0.0, 1.0));
    lit *= uLimb.x + (1.0 - uLimb.x) * pow(n.z, uLimb.y);
    /* things that make their own light: lava everywhere, cities only where it is night */
    vec3 glow = mix(uGlowLo, uGlowHi, clamp(B.a, 0.0, 1.0)) * B.a * mix(1.0, (1.0 - smoothstep(-0.2, 0.03, flat_)), uNightGlow);
    col = lit + glow;
    alpha = (1.0 - smoothstep(R - uPixel, R, r));
    if (uRings > 0.5 && zr > n.z * R) col = mix(col, ringCol, ringA);                /* ring passing in front */
    col *= alpha;
  }
  /* past the limb: the rings, and air seen edge-on */
  float outside = 1.0 - alpha;
  float sunSide = smoothstep(-0.55, 0.5, dot(normalize(vec3(d, 1e-5)), uSun));
  vec3 air = uAtmoColor * uSunColor * exp(-max(r - R, 0.0) / max(R * uAtmo.w, 1e-5)) * uAtmo.z * sunSide;
  col += (ringCol * ringA + air) * outside;
  alpha += ringA * outside;
  o = vec4(col, alpha);
}`;

/* ── the worlds ────────────────────────────────────────────────────── */

const BASE = { live: false, spin: 0.01, term: 0.02, limb: [1, 1], atmoColor: [0.3, 0.55, 1.0], atmo: [3, 0, 0, 0.03], glow: [[1, 0.7, 0.34], [1, 0.7, 0.34]], nightGlow: 0, rings: false };

export const WORLDS = {
    earth: {
        live: true, spin: 0.012, term: 0.1, atmoColor: [0.22, 0.5, 1.0], atmo: [2.6, 0.85, 0.9, 0.018], nightGlow: 1, glow: [[1.0, 0.62, 0.28], [1.0, 0.8, 0.5]],
        surface: `
  float cont = fbm3x(s * 1.6 + 3.0) + 0.14 * fbm3x(s * 5.0 + 11.0);
  float land = smoothstep(0.55, 0.575, cont), lat = abs(s.y);
  vec3 sea = mix(vec3(0.006, 0.04, 0.15), vec3(0.02, 0.2, 0.3), smoothstep(0.46, 0.57, cont));
  float veg = fbm3x(s * 6.5 + 40.0);
  vec3 ground = mix(vec3(0.045, 0.15, 0.035), vec3(0.42, 0.32, 0.17), smoothstep(0.42, 0.6, veg + 0.5 * exp(-sq((lat - 0.36) / 0.15))));
  ground = mix(ground, vec3(0.36, 0.34, 0.32), smoothstep(0.63, 0.7, cont));
  ground = mix(ground, vec3(0.92), smoothstep(0.76, 0.86, lat + 0.1 * veg));
  sea = mix(sea, vec3(0.86), smoothstep(0.9, 0.95, lat + 0.06 * veg));
  albedo = mix(sea, ground, land);
  gloss = (1.0 - land) * 0.85;
  /* weather: broad systems with ragged edges, drifting east */
  vec3 cs = spinY(s, uTime * 0.006);
  float sys = fbm3x(cs * 3.6 + vec3(0.0, uTime * 0.002, 9.0));
  float cl = smoothstep(0.56, 0.7, sys * 0.7 + 0.4 * fbm3x(cs * 11.0 + 2.0) - 0.06);
  albedo = mix(albedo, vec3(0.94), cl * 0.9);
  gloss *= 1.0 - cl;
  float cities = land * (1.0 - cl) * smoothstep(0.6, 0.78, tnoise3(s * 70.0)) * smoothstep(0.42, 0.6, tnoise3(s * 9.0 + 5.0)) * (1.0 - smoothstep(0.6, 0.75, lat));
  glow = cities * 1.3;`,
    },
    moon: {
        spin: 0.004, term: 0.0,
        surface: `
  float mare = smoothstep(0.5, 0.6, fbm3x(s * 1.4 + 7.0));
  float dust = 0.8 + 0.34 * fbm3x(s * 8.0 + 1.0);
  float tone = craters(s, 4.0, 0.6, bn, 0.55) * craters(s, 9.0, 0.6, bn, 0.42) * craters(s, 21.0, 0.55, bn, 0.3) * craters(s, 47.0, 0.5, bn, 0.2);
  albedo = vec3(0.4, 0.39, 0.38) * dust * tone * mix(1.0, 0.46, mare);`,
    },
    mars: {
        live: true, spin: 0.01, term: 0.04, atmoColor: [0.95, 0.6, 0.38], atmo: [3.4, 0.5, 0.28, 0.012],
        surface: `
  float base = fbm3x(s * 2.1 + 5.0), fine = fbm3x(s * 8.0 + 9.0);
  albedo = mix(vec3(0.46, 0.18, 0.07), vec3(0.78, 0.4, 0.18), base * 0.7 + fine * 0.4);
  albedo = mix(albedo, vec3(0.18, 0.08, 0.05), smoothstep(0.5, 0.62, fbm3x(s * 1.5 + 21.0)) * 0.85);       /* old dark basalt */
  /* Olympus Mons: a shield three times the height of Everest, with a caldera on top */
  vec3 mons = normalize(vec3(-0.42, 0.3, 0.86));
  float dm = length(s - mons) / 0.19;
  if (dm < 1.3) {
    bn -= normalize(s - mons + 1e-4) * (dm < 0.14 ? 0.9 : -0.42 * (1.0 - smoothstep(0.25, 1.3, dm)));
    albedo = mix(albedo, vec3(0.84, 0.5, 0.28), (1.0 - smoothstep(0.3, 1.2, dm)) * 0.55);
    albedo *= 1.0 - 0.45 * (1.0 - smoothstep(0.09, 0.14, dm));
  }
  /* Valles Marineris: a canyon as long as the United States is wide */
  vec3 a1 = normalize(vec3(0.1, 0.99, 0.08)), b1 = normalize(vec3(0.62, -0.1, 0.78));
  float across = dot(s, a1) + 0.1 + 0.05 * (fine - 0.5) + 0.03 * sin(dot(s, b1) * 14.0);
  float canyon = (1.0 - smoothstep(0.005, 0.024, abs(across))) * smoothstep(0.5, 0.74, dot(s, b1));
  albedo *= 1.0 - 0.62 * canyon;
  albedo *= craters(s, 7.0, 0.38, bn, 0.34) * craters(s, 17.0, 0.36, bn, 0.24) * craters(s, 41.0, 0.3, bn, 0.14);
  albedo = mix(albedo, vec3(0.93, 0.91, 0.89), smoothstep(0.86, 0.92, abs(s.y) + 0.05 * fine));
  /* dust lifted by the wind */
  albedo = mix(albedo, vec3(0.86, 0.6, 0.38), 0.5 * smoothstep(0.56, 0.72, fbm3x(s * 2.8 + vec3(uTime * 0.01, 0.0, 30.0))));`,
    },
    jupiter: {
        live: true, spin: 0.02, term: 0.06, limb: [0.4, 0.6], atmoColor: [0.9, 0.75, 0.55], atmo: [3, 0, 0.05, 0.01],
        surface: `
  float lat = asin(clamp(s.y, -1.0, 1.0));
  float turb = sheared(s, lat, vec3(2.4, 8.0, 2.4), 0.02, 3.0);
  float fine = sheared(s, lat, vec3(6.0, 24.0, 6.0), 0.03, 8.0);
  float curl = fbm3x(s * vec3(9.0, 18.0, 9.0) + 2.0);
  /* belts and zones of uneven width, their edges torn into festoons */
  float v = lat * 6.6 + 0.6 * sin(lat * 3.1 + 0.6) + (turb - 0.5) * 1.3 + (fine - 0.5) * 0.5;
  float belt = smoothstep(-0.32, 0.32, sin(v * PI));
  vec3 zone = mix(vec3(0.74, 0.66, 0.53), vec3(0.9, 0.85, 0.75), fine);
  vec3 dark = mix(vec3(0.4, 0.22, 0.12), vec3(0.6, 0.4, 0.25), curl);
  albedo = mix(dark, zone, belt);
  albedo *= 0.86 + 0.26 * tnoise(vec2(lat * 120.0 + turb * 9.0, atan(s.z, s.x) * 3.0 + fine * 4.0));   /* streaks drawn out along the wind */
  albedo = mix(albedo, vec3(0.5, 0.52, 0.56), 0.35 * smoothstep(0.55, 0.75, curl) * (1.0 - belt));          /* slate-blue hot spots in the belts */
  albedo = mix(albedo, vec3(0.94, 0.92, 0.88), 0.5 * smoothstep(0.66, 0.8, fbm3x(s * vec3(14.0, 30.0, 14.0) + 5.0)) * belt);   /* white ovals */
  albedo = mix(albedo, vec3(0.36, 0.4, 0.48), smoothstep(0.95, 1.3, abs(lat)));                            /* blue-grey poles */
  /* the Great Red Spot: an anticyclone wider than Earth */
  float lon = atan(s.z, s.x);
  vec2 g = vec2(atan(sin(lon - 1.25), cos(lon - 1.25)) * 0.92, lat + 0.385);
  float e = dot(g / vec2(0.27, 0.125), g / vec2(0.27, 0.125));
  if (e < 2.6) {
    float a = 3.2 * (1.0 - min(e, 1.0)) + uTime * 0.1;
    vec2 w = vec2(g.x * cos(a) - g.y * sin(a), g.x * sin(a) + g.y * cos(a));
    float swirl = tnoise(w * 30.0 + 5.0) * 0.6 + tnoise(w * 70.0) * 0.4;
    albedo = mix(albedo, vec3(0.92, 0.86, 0.76), (1.0 - smoothstep(1.15, 2.6, e)) * smoothstep(0.92, 1.15, e) * 0.75);   /* the pale collar round it */
    albedo = mix(albedo, mix(vec3(0.6, 0.15, 0.06), vec3(0.86, 0.36, 0.16), swirl), (1.0 - smoothstep(0.72, 1.06, e)));
  }`,
    },
    saturn: {
        live: true, spin: 0.02, term: 0.06, limb: [0.45, 0.6], atmoColor: [0.95, 0.85, 0.6], atmo: [3, 0, 0.05, 0.01], rings: true,
        surface: `
  float lat = asin(clamp(s.y, -1.0, 1.0));
  float turb = sheared(s, lat, vec3(2.0, 10.0, 2.0), 0.015, 3.0);
  float v = lat * 5.2 + (turb - 0.5) * 0.5;
  albedo = mix(vec3(0.64, 0.5, 0.3), vec3(0.92, 0.82, 0.6), smoothstep(-0.5, 0.5, sin(v * PI)));
  albedo = mix(albedo, vec3(0.8, 0.72, 0.5), 0.3 * turb);
  albedo = mix(albedo, vec3(0.5, 0.54, 0.5), smoothstep(1.0, 1.35, abs(lat)));`,
    },
    pluto: {
        spin: 0.004, term: 0.02, atmoColor: [0.3, 0.5, 1.0], atmo: [5, 0.25, 0.35, 0.02],
        surface: `
  float base = fbm3x(s * 2.4 + 2.0), fine = fbm3x(s * 9.0 + 6.0);
  albedo = mix(vec3(0.46, 0.32, 0.24), vec3(0.8, 0.69, 0.56), base * 0.8 + fine * 0.3);
  albedo = mix(albedo, vec3(0.17, 0.085, 0.06), smoothstep(0.48, 0.6, fbm3x(s * 1.7 + 14.0)) * (1.0 - smoothstep(0.2, 0.55, abs(s.y + 0.15))));   /* the dark band along the equator */
  albedo *= craters(s, 9.0, 0.32, bn, 0.3) * craters(s, 23.0, 0.3, bn, 0.2);
  /* Tombaugh Regio: a heart of nitrogen ice, smooth because it is young */
  vec3 hc = normalize(vec3(0.12, -0.1, 0.98)), ex = normalize(cross(vec3(0.0, 1.0, 0.0), hc)), ey = cross(hc, ex);
  if (dot(s, hc) > 0.0) {
    vec2 q = vec2(dot(s, ex), dot(s, ey) + 0.06) / 0.36 + 0.035 * (fine - 0.5);
    float hq = q.x * q.x + q.y * q.y - 1.0;
    float heart = hq * hq * hq - q.x * q.x * q.y * q.y * q.y;
    float ice = (1.0 - smoothstep(-0.04, 0.02, heart));
    albedo = mix(albedo, vec3(0.95, 0.9, 0.82) * (0.92 + 0.12 * fine), ice);
    bn = mix(bn, s, ice);
  }`,
    },
    /* TRAPPIST-1b: too close to its star */
    furnace: {
        live: true, spin: 0, term: 0.03, atmoColor: [1.0, 0.35, 0.1], atmo: [3, 0.3, 0.4, 0.02], glow: [[1.0, 0.1, 0.01], [1.0, 0.5, 0.1]],
        surface: `
  float crust = fbm3x(s * 3.0 + 4.0);
  albedo = mix(vec3(0.045, 0.036, 0.034), vec3(0.15, 0.095, 0.075), crust) * craters(s, 8.0, 0.3, bn, 0.3);
  /* the crust has split into plates; what shows between them is the mantle */
  float wide = ridge(fbm3x(s * 2.6 + vec3(0.0, uTime * 0.004, 0.0))), fine = ridge(fbm3x(s * 7.0 + 9.0));
  float cracks = smoothstep(0.9, 0.995, wide) + 0.4 * smoothstep(0.93, 0.998, fine);
  float hot = smoothstep(-0.4, 0.9, day);
  glow = cracks * (0.22 + 0.5 * hot) + hot * hot * smoothstep(0.55, 0.8, crust) * 0.06;`,
    },
    /* TRAPPIST-1c: bright bare rock */
    mirror: {
        spin: 0, term: 0.0,
        surface: `
  float base = fbm3x(s * 2.2 + 12.0);
  albedo = mix(vec3(0.6, 0.56, 0.52), vec3(0.95, 0.93, 0.88), base) * craters(s, 6.0, 0.45, bn, 0.34) * craters(s, 15.0, 0.42, bn, 0.24) * craters(s, 37.0, 0.36, bn, 0.14);
  gloss = 0.25;`,
    },
    /* TRAPPIST-1d: one face always to the star; life, if any, in the ring of permanent dusk */
    whisper: {
        live: true, spin: 0, term: 0.12, atmoColor: [0.5, 0.75, 0.8], atmo: [3, 0.6, 0.5, 0.02],
        surface: `
  float base = fbm3x(s * 2.6 + 3.0), fine = fbm3x(s * 8.0);
  vec3 scorched = mix(vec3(0.5, 0.36, 0.22), vec3(0.72, 0.6, 0.42), base);
  vec3 frozen = mix(vec3(0.5, 0.6, 0.72), vec3(0.85, 0.9, 0.96), fine);
  albedo = mix(frozen, scorched, smoothstep(-0.1, 0.2, day));
  float dusk = exp(-sq((day - 0.04) / 0.13));
  albedo = mix(albedo, mix(vec3(0.03, 0.2, 0.16), vec3(0.02, 0.12, 0.25), smoothstep(0.45, 0.6, base)), dusk * 0.85);
  float cl = smoothstep(0.5, 0.7, fbm3x(s * 4.0 + vec3(uTime * 0.006, 0.0, 5.0))) * smoothstep(-0.2, 0.5, day);
  albedo = mix(albedo, vec3(0.92), cl * 0.6);`,
    },
    /* TRAPPIST-1e: the most hopeful address in the universe */
    hope: {
        live: true, spin: 0.008, term: 0.1, atmoColor: [0.3, 0.8, 0.85], atmo: [2.6, 0.8, 0.8, 0.02],
        surface: `
  float cont = fbm3x(s * 1.9 + 17.0) + 0.14 * fbm3x(s * 6.0 + 2.0);
  float land = smoothstep(0.56, 0.585, cont);
  vec3 sea = mix(vec3(0.01, 0.1, 0.16), vec3(0.03, 0.34, 0.34), smoothstep(0.46, 0.58, cont));
  vec3 ground = mix(vec3(0.3, 0.12, 0.16), vec3(0.56, 0.4, 0.3), fbm3x(s * 7.0 + 30.0));
  ground = mix(ground, vec3(0.9), smoothstep(0.8, 0.9, abs(s.y)));
  albedo = mix(sea, ground, land);
  gloss = (1.0 - land) * 0.8;
  vec3 cs = spinY(s, uTime * 0.005);
  float cl = smoothstep(0.52, 0.7, fbm3x(cs * 2.6 + 6.0) * 0.72 + 0.36 * fbm3x(cs * 10.0) - 0.05);
  albedo = mix(albedo, vec3(0.96, 0.9, 0.9), cl * 0.9);
  gloss *= 1.0 - cl;`,
    },
    /* TRAPPIST-1f: ice, and maybe an ocean under it */
    iceKeeper: {
        spin: 0.003, term: 0.03, atmoColor: [0.6, 0.8, 1.0], atmo: [4, 0.3, 0.3, 0.012],
        surface: `
  float base = fbm3x(s * 3.0 + 8.0);
  albedo = mix(vec3(0.6, 0.72, 0.85), vec3(0.94, 0.97, 1.0), base);
  float lines = pow(ridge(fbm3x(s * 2.2 + 4.0)), 14.0) + 0.6 * pow(ridge(fbm3x(s * 5.5 + 19.0)), 16.0) + 0.4 * pow(ridge(fbm3x(s * 12.0 + 3.0)), 18.0);
  albedo = mix(albedo, vec3(0.5, 0.26, 0.16), clamp(lines, 0.0, 1.0) * 0.75);                  /* cracks stained from below, like Europa */
  gloss = 0.7;`,
    },
    /* TRAPPIST-1g: the largest, out in the cold */
    sentinel: {
        live: true, spin: 0.01, term: 0.1, limb: [0.5, 0.5], atmoColor: [0.45, 0.62, 0.9], atmo: [2.4, 0.75, 0.6, 0.025],
        surface: `
  float lat = asin(clamp(s.y, -1.0, 1.0));
  float turb = sheared(s, lat, vec3(2.4, 7.0, 2.4), 0.012, 3.0);
  albedo = mix(vec3(0.2, 0.28, 0.42), vec3(0.62, 0.7, 0.8), smoothstep(-0.6, 0.6, sin((lat * 4.0 + (turb - 0.5) * 1.1) * PI)));
  albedo = mix(albedo, vec3(0.86, 0.9, 0.95), 0.5 * smoothstep(0.55, 0.75, fbm3x(s * 4.0 + 20.0)));`,
    },
    /* TRAPPIST-1h: the farthest out. Very cold. Very still. */
    quiet: {
        spin: 0.002, term: 0.01, atmoColor: [0.4, 0.5, 0.8], atmo: [5, 0.15, 0.12, 0.012],
        surface: `
  float base = fbm3x(s * 2.6 + 31.0), fine = fbm3x(s * 10.0 + 3.0);
  albedo = mix(vec3(0.14, 0.16, 0.22), vec3(0.4, 0.44, 0.52), base) * craters(s, 7.0, 0.38, bn, 0.34) * craters(s, 19.0, 0.34, bn, 0.2);
  albedo = mix(albedo, vec3(0.8, 0.86, 0.95), smoothstep(0.6, 0.78, fine + 0.35 * abs(s.y)));      /* frost that has never melted */
  gloss = 0.3;`,
    },
    /* Proxima b: a small world seen against its star */
    ember: {
        spin: 0, term: 0.08, atmoColor: [1.0, 0.4, 0.25], atmo: [3, 0.4, 0.6, 0.03],
        surface: `
  float base = fbm3x(s * 2.4 + 5.0);
  albedo = mix(vec3(0.2, 0.12, 0.1), vec3(0.5, 0.36, 0.3), base);
  albedo = mix(albedo, vec3(0.05, 0.1, 0.16), smoothstep(0.5, 0.6, fbm3x(s * 1.6 + 40.0)) * 0.7);
  albedo *= craters(s, 10.0, 0.3, bn, 0.25);`,
    },
    /* Ceres: the largest thing in the asteroid belt, and round */
    ceres: {
        spin: 0.006, term: 0.0,
        surface: `
  float base = fbm3x(s * 2.2 + 9.0);
  float tone = craters(s, 4.0, 0.6, bn, 0.5) * craters(s, 10.0, 0.6, bn, 0.36) * craters(s, 25.0, 0.5, bn, 0.24);
  albedo = mix(vec3(0.16, 0.15, 0.14), vec3(0.34, 0.32, 0.3), base) * tone;
  /* the bright salt deposits in Occator crater */
  vec3 spot = normalize(vec3(0.3, 0.25, 0.92));
  albedo = mix(albedo, vec3(0.95), (1.0 - smoothstep(0.012, 0.035, length(s - spot))) + (1.0 - smoothstep(0.006, 0.02, length(s - normalize(vec3(0.38, 0.22, 0.9))))));`,
    },
};

const STRIPS = 36;          /* a moving world is repainted this many frames per full pass */

export function createPlanetRenderer(gfx) {
    const gl = gfx.gl, bakers = {}, maps = {};
    const KEEP = 2;             /* painted maps kept: this world's and the one before it (they run to 24 MB each) */
    let uses = 0;
    const free = (m) => { gl.deleteTexture(m.A); gl.deleteTexture(m.B); gl.deleteFramebuffer(m.fbo); };
    const P = {
        sky: gfx.program(SKY_FRAG, null, 'place.sky'),
        blit: gfx.program(BLIT, null, 'world.blit'),
        sun: gfx.program(SUN_FS, BOX_VS, 'world.sun'),
        moon: gfx.program(MOON_FS, MOON_VS, 'world.moon'),
        world: gfx.program(WORLD_FS, BOX_VS, 'world.draw'),
    };
    let sky = null;

    function baker(name) {
        if (bakers[name]) return bakers[name];
        const src = BAKE_HEAD + `
void surface(vec3 s, float day, out vec3 albedo, out float glow, out float gloss, inout vec3 bn) {
  albedo = vec3(0.5); glow = 0.0; gloss = 0.0;
${WORLDS[name].surface}
}` + BAKE_MAIN;
        return (bakers[name] = gfx.program(src, null, 'world.' + name));
    }

    function makeMap(w, h) {
        const tex = (internal, format, type) => {
            const t = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, t);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
            return t;
        };
        const A = tex(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE), B = tex(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, A, 0);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, B, 0);
        gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
        return { A, B, fbo, w, h, strip: 0, fresh: true };
    }

    /* paint rows y0..y1 of a world's map */
    function paint(name, map, y0, y1, time, sunLocal) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, map.fbo);
        gl.viewport(0, 0, map.w, map.h);
        gl.disable(gl.BLEND);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(0, y0, map.w, y1 - y0);
        baker(name).use().set({ uNoise: gfx.noise, uTime: time, uSunLocal: sunLocal });
        gfx.tri();
        gl.disable(gl.SCISSOR_TEST);
    }

    const rotY = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0] * c + v[2] * s, v[1], v[2] * c - v[0] * s]; };
    const rotZ = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]]; };
    const rotX = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c]; };
    const body = new Float32Array(32), tint = new Float32Array(24);

    return {
        resize(view) {
            if (sky && sky.w === view.w && sky.h === view.h) return;
            if (sky) sky.dispose();
            sky = gfx.target(view.w, view.h, { format: 'rgba16f' });
            sky.bind();
            gl.disable(gl.BLEND);
            P.sky.use();
            gfx.tri();
        },
        get sky() { return sky; },
        /**
         * Draw one world into the scene buffer, over the starry sky (or over `background`, any texture).
         * place: { world, at: [x, y, radius], sun, sunColor, tilt, nod, spin, bodies: [{ at, tint, phase, depth }], star: { at, color, power }, skyDim, bodyGlow }
         */
        draw(view, place, nudge = [0, 0], background = null) {
            const W = Object.assign({}, BASE, WORLDS[place.world]);
            const sun = place.sun || [0.6, 0.3, 0.74], l = Math.hypot(sun[0], sun[1], sun[2]);
            const S = [sun[0] / l, sun[1] / l, sun[2] / l];
            const sunColor = place.sunColor || [1.0, 0.97, 0.92];
            const tilt = place.tilt || 0, nod = place.nod || 0, angle = (place.spin || 0) + view.t * W.spin;
            const R = place.at[2], asp = view.aspect;

            let map = maps[place.world];
            if (R > 0) {
                /* a map about twice as wide as the world appears, so it is neither blurred nor aliased */
                const want = clamp(R * view.h * 4, 512, 2048), mw = want > 1400 ? 2048 : want > 700 ? 1024 : 512;
                if (!map || map.w !== mw) {
                    if (map) free(map);
                    map = maps[place.world] = makeMap(mw, mw / 2);
                    /* a phone cannot hold a map for every place visited: let go of the ones not drawn lately */
                    const rest = Object.keys(maps).filter((k) => k !== place.world).sort((a, b) => maps[b].used - maps[a].used);
                    for (const k of rest.slice(KEEP - 1)) { free(maps[k]); delete maps[k]; }
                }
                map.used = ++uses;
                const sunLocal = rotY(rotX(rotZ(S, -tilt), -nod), -angle);
                if (map.fresh) {
                    paint(place.world, map, 0, map.h, view.t, sunLocal);
                    map.fresh = false;
                } else if (W.live) {
                    const k = map.strip++ % STRIPS, y0 = Math.floor((k * map.h) / STRIPS), y1 = Math.floor(((k + 1) * map.h) / STRIPS);
                    if (y1 > y0) paint(place.world, map, y0, y1, view.t, sunLocal);
                }
            }

            gfx.post.scene.bind();
            gl.disable(gl.BLEND);
            P.blit.use().set({ uSky: background || sky, uDim: place.skyDim == null ? 1 : place.skyDim });
            gfx.tri();

            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            gfx.bindEmpty();

            const st = place.star;
            if (st) {
                const reach = st.at[2] > 0.02 ? 5 : 26;          /* a distant sun is mostly glare */
                P.sun.use().set({
                    uNoise: gfx.noise, uAspect: asp, uTime: view.t, uReach: reach, uColor: st.color, uPower: st.power || 2.5,
                    uBox: [st.at[0] + nudge[0] * 0.2, st.at[1] + nudge[1] * 0.2, st.at[2] * reach, st.at[2] * reach],
                });
                gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            }

            const all = place.bodies || [];
            for (let from = 0; from < all.length; from += 8) {              /* eight to a batch */
                const bodies = all.slice(from, from + 8);
                body.fill(0);
                bodies.forEach((b, i) => {
                    body.set([b.at[0] + nudge[0] * (b.depth || 0.4), b.at[1] + nudge[1] * (b.depth || 0.4), b.at[2], b.phase || (from + i) * 2.1], i * 4);
                    tint.set(b.tint || [0.6, 0.6, 0.6], i * 3);
                });
                P.moon.use().set({ uNoise: gfx.noise, uAspect: asp, uTime: view.t, uBody: body, uBodyTint: tint, uSun: S, uSunColor: sunColor, uBodyGlow: place.bodyGlow || 0, uLumpy: place.lumpy || 0 });
                gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, bodies.length);
            }

            if (R > 0 && map) {
                /* room for the air past the limb, or for the rings */
                const reach = W.rings ? 2.36 : 1 + Math.max(0.02, W.atmo[3] * 7);
                const pole = rotZ(rotX([0, 1, 0], nod), tilt);       /* the rings lie in the equator */
                P.world.use().set({
                    uNoise: gfx.noise, uMapA: map.A, uMapB: map.B, uAspect: asp,
                    uBox: [place.at[0] + nudge[0], place.at[1] + nudge[1], R * reach, R * reach],
                    uRadius: R, uPixel: 1.5 / view.h, uSun: S, uSunColor: sunColor, uRingN: pole,
                    uAtmoColor: W.atmoColor, uAtmo: W.atmo, uLimb: W.limb, uGlowLo: W.glow[0], uGlowHi: W.glow[1],
                    uTilt: tilt, uNod: nod, uAngle: angle, uTerm: W.term, uNightGlow: W.nightGlow, uRings: W.rings ? 1 : 0,
                });
                gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            }
            gl.disable(gl.BLEND);
        },
        /** forget every painted map (after a context change, say) */
        forget() { for (const k in maps) maps[k].fresh = true; },
    };
}
