/**
 * Nebula Brewery — the far places
 * Four destinations that are not worlds: a comet out in the Oort Cloud, the Andromeda
 * galaxy, the deep field at the edge of what can be seen, and the Void.
 * Each is one full-screen shader over (or instead of) the usual sky.
 */

import { GLSL } from '../gfx/gl.js';

const H = GLSL.HEAD;

/* A comet. Two tails, as real comets have: gas blown straight back by the solar wind (blue,
   narrow), and dust that lags behind along the orbit (pale, broad, curved). The green of the
   coma is real too: diatomic carbon glowing in sunlight. */
const COMET = H + GLSL.HASH + GLSL.TNOISE + `
uniform sampler2D uSky;
uniform vec2 uRes, uHead, uSunAt;
uniform float uTime;
in vec2 vUv; out vec4 o;
void main() {
  vec2 p = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
  vec3 col = textureLod(uSky, vUv, 0.0).rgb * 0.7;

  /* the Sun, from out here: just the brightest star */
  float rs = length(p - uSunAt);
  col += vec3(1.0, 0.95, 0.86) * (exp(-rs * rs / 0.000012) * 5.0 + 0.0009 / (rs * rs + 0.0006));

  vec2 d = p - uHead, away = normalize(uHead - uSunAt), side = vec2(-away.y, away.x);
  float along = dot(d, away), across = dot(d, side), back = max(along, 0.0);

  float wi = 0.004 + 0.022 * back;
  float streak = 0.55 + 0.45 * tnoise(vec2(along * 24.0 - uTime * 0.8, across * 260.0));
  float ion = exp(-across * across / (wi * wi)) * exp(-back * 1.5) * smoothstep(-0.01, 0.03, along) * streak;

  float bend = across - 0.5 * along * along - 0.06 * along;
  float wd = 0.012 + 0.12 * back;
  float grain = 0.5 + 0.5 * tnoise(vec2(along * 8.0 - uTime * 0.12, bend * 26.0));
  float dust = exp(-bend * bend / (wd * wd)) * exp(-back * 2.0) * smoothstep(-0.02, 0.05, along) * grain;

  float r = length(d);
  float coma = exp(-r * r / 0.0008) * 1.5 + exp(-r / 0.04) * 0.45;
  col += vec3(0.32, 0.62, 1.0) * ion * 0.95 + vec3(1.0, 0.86, 0.66) * dust * 0.75 + vec3(0.45, 1.0, 0.78) * coma;
  col += vec3(1.0) * exp(-r * r / 0.00003) * 3.0;
  o = vec4(col, 1.0);
}`;

/* Andromeda: a spiral disc seen 77 degrees from face-on. Old yellow stars in the bulge,
   young blue ones along the arms, dust on the inside edge of each arm, pink where stars are forming. */
const GALAXY = H + GLSL.HASH + GLSL.TNOISE + `
uniform sampler2D uSky;
uniform vec2 uRes, uNudge;
uniform float uTime;
in vec2 vUv; out vec4 o;
void main() {
  vec2 p = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0) - vec2(0.24, 0.0) - uNudge;
  vec3 col = textureLod(uSky, vUv + uNudge * 0.3, 0.0).rgb * 0.8;

  float pa = -0.6, c = cos(pa), s = sin(pa);
  vec2 q = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  float near = q.y;                                   /* which side of the disc tips towards us */
  q.y /= 0.3;
  float r = length(q) / 0.62, th = atan(q.y, q.x);

  float n1 = fbm(q * 8.0 + 3.0), n2 = fbm(q * 24.0 + 9.0);
  float phase = 2.0 * th - 5.4 * log(r + 0.035) + (n1 - 0.5) * 1.7 + uTime * 0.004;
  float arm = pow(0.5 + 0.5 * cos(phase), 2.0);
  float lanes = pow(0.5 + 0.5 * cos(phase + 1.3), 5.0) * smoothstep(0.06, 0.3, r) * (0.4 + 1.2 * n2);
  float disc = exp(-r * 3.1) * (1.0 - smoothstep(0.55, 1.3, r));
  float bulge = exp(-r * r * 70.0) * 1.5 + exp(-r * 13.0) * 0.8;

  vec3 old = vec3(1.0, 0.8, 0.56), young = vec3(0.6, 0.75, 1.0);
  vec3 g = mix(old, young, clamp(arm * smoothstep(0.1, 0.45, r) * 1.25, 0.0, 1.0)) * disc * (0.3 + 1.6 * arm) * (0.65 + 0.7 * n2) * 1.7;
  g += vec3(1.0, 0.36, 0.5) * pow(n2, 5.0) * arm * disc * 5.0;                           /* nurseries */
  g *= 1.0 - clamp(lanes, 0.0, 1.0) * (0.55 + 0.3 * (1.0 - smoothstep(-0.06, 0.02, near)));      /* dust shows best on the near side */
  g += old * bulge;
  /* the grain of a trillion unresolved stars */
  g *= 0.85 + 0.3 * hash21(gl_FragCoord.xy);
  col += g;

  /* its two close companions: M32, small and tight; M110, larger and faint */
  vec2 a = p - vec2(0.07, -0.15), b = p - vec2(-0.26, 0.27);
  col += old * (exp(-dot(a, a) / 0.00028) * 0.9 + exp(-(b.x * b.x * 0.5 + b.y * b.y) / 0.0022) * 0.3);
  o = vec4(col, 1.0);
}`;

/* The edge of the observable universe: nothing but galaxies, the further the smaller and redder,
   over the faint mottled glow of the oldest light there is. */
const EDGE = H + GLSL.HASH + GLSL.TNOISE + `
uniform vec2 uRes, uNudge;
uniform float uTime;
in vec2 vUv; out vec4 o;
vec3 layer(vec2 px, float cell, float seed, float bright, float redshift) {
  vec2 g = px / cell, id = floor(g), f = g - id;
  vec3 h = hash23(id + seed);
  vec2 d = (f - (0.2 + 0.6 * h.xy)) * cell;
  float ang = hash21(id + seed + 9.0) * 3.14159, flat_ = 0.22 + 0.78 * hash21(id + seed + 21.0);
  vec2 e = vec2(d.x * cos(ang) + d.y * sin(ang), (d.y * cos(ang) - d.x * sin(ang)) / flat_);
  float size = cell * (0.022 + 0.07 * pow(hash21(id + seed + 33.0), 2.0));
  float r = length(e) / size;
  /* each galaxy lives in one cell of a grid: its light has to be gone before the cell's edge, or the grid shows */
  float room = 1.0 - smoothstep(0.5, 1.0, length(d) / (0.2 * cell));
  float lum = (exp(-r * r) + 0.26 * exp(-r * r * 0.3)) * room * step(h.z, 0.6);
  vec3 tint = mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.5, 0.26), clamp(redshift + 0.5 * (hash21(id + seed + 47.0) - 0.5), 0.0, 1.0));
  return tint * lum * bright;
}
void main() {
  vec2 px = gl_FragCoord.xy * (768.0 / uRes.y);
  vec2 p = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
  /* the cosmic microwave background, shifted up into colours we can see */
  float cmb = fbm(p * 5.0 + 20.0) + 0.5 * fbm(p * 17.0);
  vec3 col = mix(vec3(0.007, 0.01, 0.024), vec3(0.021, 0.011, 0.012), smoothstep(0.55, 1.1, cmb)) * (0.85 + 0.15 * sin(uTime * 0.2));
  col += layer(px + uNudge * 500.0, 22.0, 11.0, 0.5, 0.85);
  col += layer(px + uNudge * 900.0, 44.0, 23.0, 0.8, 0.55);
  col += layer(px + uNudge * 1500.0, 96.0, 37.0, 1.3, 0.25);
  col += layer(px + uNudge * 2400.0, 230.0, 51.0, 1.8, 0.05);
  o = vec4(col, 1.0);
}`;

/* The Void. "The stars are wrong": here they are holes, not lights. Stay, and they come back:
   uFound runs 0 → 1 while the sky fills, until it looks like a photograph of the real one. */
const VOID = H + GLSL.HASH + GLSL.TNOISE + `
uniform sampler2D uSky;
uniform vec2 uRes, uNudge;
uniform float uTime, uFound;
in vec2 vUv; out vec4 o;
void main() {
  float asp = uRes.x / uRes.y;
  vec2 p = (vUv - 0.5) * vec2(asp, 1.0);
  float breath = 0.5 + 0.5 * sin(uTime * 0.25);
  float haze = 0.03 + 0.022 * fbm(p * 1.6 + vec2(uTime * 0.01, 0.0)) + 0.008 * breath;
  vec3 near = textureLod(uSky, vUv + uNudge * 0.4, 0.0).rgb;
  float holes = clamp(dot(near, vec3(0.6)), 0.0, 1.0);

  /* the stars return a patch at a time, in no order at all */
  float when = tnoise(p * 7.0 + 3.0) * 0.62 + hash21(floor(gl_FragCoord.xy / 3.0)) * 0.28;
  float lit = smoothstep(when, when + 0.1, uFound * 1.02);

  /* more of them than anywhere else: the same sky at three depths */
  vec3 far1 = textureLod(uSky, fract(vUv * 1.31 + 0.37 + uNudge * 0.25), 0.0).rgb;
  vec3 far2 = textureLod(uSky, fract(vec2(1.0 - vUv.x, vUv.y) * 1.77 + vec2(0.61, 0.23) + uNudge * 0.15), 0.0).rgb;
  /* and the band of our own galaxy across it, with its dust */
  vec2 q = vec2(p.x * 0.79 + p.y * 0.61, p.y * 0.79 - p.x * 0.61);
  float band = exp(-sq(q.y / 0.2));
  float lane = smoothstep(0.42, 0.62, fbm(q * vec2(2.4, 7.0) + 5.0)) * exp(-sq(q.y / 0.085));
  vec3 glow = mix(vec3(0.1, 0.13, 0.24), vec3(0.4, 0.31, 0.25), band) * band * (0.2 + 0.9 * fbm(q * 3.2 + 1.0)) * (1.0 - 0.82 * lane);
  vec3 photo = near * 1.05 + far1 * (0.45 + 0.9 * band) * (1.0 - 0.6 * lane) + far2 * (0.2 + 0.9 * band) * (1.0 - 0.75 * lane) + glow * 0.42;

  vec3 col = vec3(0.75, 0.7, 1.0) * haze * (1.0 - holes * (1.0 - lit)) * (1.0 - 0.8 * uFound);
  col += photo * lit;
  /* quantum foam: the nothing is not quite still */
  col += (hash21(floor(gl_FragCoord.xy / 2.0) + floor(uTime * 14.0) * 31.0) - 0.5) * 0.012 * (1.0 - uFound);
  o = vec4(max(col, 0.0), 1.0);
}`;

/** attach the four scenes to the places registry */
export function registerDeepScenes(places) {
    const make = (frag, label, uniforms, post) => (gfx, { planets, id }) => {
        const prog = gfx.program(frag, null, label);
        return {
            id,
            resize(g, view) { planets.resize(view); },
            render(g, view) {
                const nudge = view.reducedMotion ? [0, 0] : [(view.pointer.u - 0.5) * -0.02, (view.pointer.v - 0.5) * -0.02];
                gfx.post.scene.bind();
                gfx.gl.disable(gfx.gl.BLEND);
                prog.use().set(Object.assign({ uSky: planets.sky, uNoise: gfx.noise, uRes: [view.w, view.h], uTime: view.t, uNudge: nudge }, uniforms ? uniforms(view, nudge) : null));
                gfx.tri();
                return post;
            },
        };
    };
    places.register('comet', make(COMET, 'deep.comet', (view, n) => ({ uHead: [0.36 + n[0], 0.02 + n[1] + 0.01 * Math.sin(view.t * 0.2)], uSunAt: [0.02, -0.38] }), { strength: 0.8, threshold: 0.7, knee: 0.6, vignette: 0.6, grain: 0.035 }));
    places.register('galaxy', make(GALAXY, 'deep.galaxy', null, { strength: 0.55, threshold: 0.8, knee: 0.6, vignette: 0.55, grain: 0.035 }));
    places.register('edge', make(EDGE, 'deep.edge', null, { strength: 0.5, threshold: 0.8, knee: 0.6, vignette: 0.6, grain: 0.04 }));
    /* the Void keeps one thing back: reveal() lets the stars return (see the Void Essence in ui/chart.js) */
    places.register('void', (gfx, { planets, id }) => {
        const prog = gfx.program(VOID, null, 'deep.void');
        let found = 0, rate = 0;
        return {
            id,
            enter() { found = 0; rate = 0; },
            /** let the sky fill, over this many seconds */
            reveal(seconds = 24) { rate = 1 / seconds; },
            resize(g, view) { planets.resize(view); },
            update(dt) { found = Math.min(1, found + dt * rate); },
            render(g, view) {
                const nudge = view.reducedMotion ? [0, 0] : [(view.pointer.u - 0.5) * -0.02, (view.pointer.v - 0.5) * -0.02];
                const k = found * found * (3 - 2 * found);
                gfx.post.scene.bind();
                gfx.gl.disable(gfx.gl.BLEND);
                prog.use().set({ uSky: planets.sky, uNoise: gfx.noise, uRes: [view.w, view.h], uTime: view.t, uNudge: nudge, uFound: k });
                gfx.tri();
                return { strength: 0.2 + 0.4 * k, threshold: 1.0 - 0.3 * k, knee: 0.6, vignette: 0.7 - 0.2 * k, grain: 0.05 - 0.015 * k };
            },
        };
    });
}
