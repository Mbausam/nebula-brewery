/**
 * Nebula Brewery — the view from the bar
 * The home scene: your star, the nebula it lights, and everything you have built around it.
 *
 * Passes, back to front:
 *   sky       stars, baked once per resize
 *   nebula    drifting gas at half resolution (it is soft, nobody can tell)
 *   backdrop  sky + nebula at full resolution, bent by anything massive you own
 *             (black hole taps, dark matter), torn open by multiverse taps
 *   things    structures on the far side of their orbits
 *   star      granulation, limb darkening, corona; flares when tapped
 *   things    structures on the near side, sparks, motes
 * then the shared bloom and tone-mapping.
 */

import { GLSL, clamp, lerp, TAU, rng } from '../gfx/gl.js';
import { createStructures } from './structures.js';
import { SKY_FRAG } from './sky.js';

const H = GLSL.HEAD;

const NEBULA = H + GLSL.TNOISE + `
uniform vec2 uCentre;
uniform float uTime, uAspect, uGlow;
uniform vec3 uA, uB, uC, uWarm;
in vec2 vUv; out vec4 o;
void main() {
  vec2 p = (vUv - uCentre) * vec2(uAspect, 1.0);
  float t = uTime * 0.011;
  vec2 q = p * 1.25;
  vec2 warp = vec2(fbm(q + vec2(t, 0.0) + 3.1), fbm(q + vec2(0.0, -t) + 7.7)) - 0.5;
  float d1 = fbm(q * 1.15 + warp * 1.9 + 11.0);
  float d2 = fbm(q * 2.6 - warp * 1.3 + 2.0 + t);
  float r = length(p);
  /* gas thins out with distance, and the star has blown a clearing around itself */
  float dens = smoothstep(0.44, 0.84, d1 * 0.74 + d2 * 0.42 - 0.1 * r) * smoothstep(0.1, 0.34, r + 0.12 * d2);
  vec3 col = mix(uA, uB, smoothstep(0.34, 0.7, d2));
  col = mix(col, uC, smoothstep(0.5, 0.82, d1) * 0.7);
  vec3 e = col * dens * (0.1 + 0.95 * exp(-r * 2.4));
  e += uWarm * dens * exp(-r * 5.0) * (0.35 + 0.5 * uGlow);                          /* warmed by the star close in */
  e *= 1.0 - 0.78 * smoothstep(0.5, 0.78, fbm(q * 3.4 + warp * 2.4 + 30.0));        /* dust lanes */
  o = vec4(e, dens * 0.9);
}`;

const BACKDROP = H + `
uniform sampler2D uSky, uNebula;
uniform vec2 uParallax, uCentre;
uniform vec4 uLens[8];                 /* xy: position (uv), z: pull */
uniform int uLensCount;
uniform float uAspect, uCollapse;
in vec2 vUv; out vec4 o;
void main() {
  vec2 asp = vec2(uAspect, 1.0);
  vec2 bend = vec2(0.0);
  /* the end of a universe: everything winds inward around the star */
  vec2 fall = (vUv - uCentre) * asp;
  float fr = length(fall), turn = uCollapse * uCollapse * 2.6 / (fr + 0.25);
  fall = vec2(fall.x * cos(turn) - fall.y * sin(turn), fall.x * sin(turn) + fall.y * cos(turn)) * (1.0 + uCollapse * uCollapse * uCollapse * 7.0);
  bend += fall - (vUv - uCentre) * asp;
  /* anything massive bends the light passing it: deflection falls off as 1/r, softened at the core */
  for (int i = 0; i < 8; i++) {
    if (i >= uLensCount) break;
    vec2 d = (vUv - uLens[i].xy) * asp;
    bend -= d * uLens[i].z / (dot(d, d) + uLens[i].z * 0.6);
  }
  vec2 uv = vUv + bend / asp;
  vec3 sky = textureLod(uSky, uv + uParallax, 0.0).rgb;
  vec4 neb = textureLod(uNebula, uv, 0.0) * (1.0 - uCollapse);
  vec3 col = sky * (1.0 - 0.85 * neb.a) + neb.rgb;
  col += vec3(1.0, 0.8, 0.55) * uCollapse * uCollapse * exp(-fr * (9.0 - 6.0 * uCollapse)) * 3.0;
  o = vec4(col, 1.0);
}`;

/* black hole taps: each gets a small square for its shadow, its photon ring and a smear of accretion light */
const HOLE_VS = `#version 300 es
precision highp float;
uniform vec4 uLens[8];
uniform float uAspect;
out vec2 vD;
flat out float vRs;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  vec4 L = uLens[gl_InstanceID];
  vRs = sqrt(L.z) * 0.62;
  vD = q * vRs * 4.0;
  vec2 p = L.xy + vD / vec2(uAspect, 1.0);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
const HOLE_FS = H + `
in vec2 vD; flat in float vRs;
out vec4 o;
void main() {
  float r = length(vD), rs = vRs;
  float shadow = 1.0 - smoothstep(rs * 0.86, rs, r);
  float ring = exp(-sq((r - rs * 1.22) / (rs * 0.07)));
  float disk = exp(-sq(vD.y / (rs * 0.24))) * (1.0 - smoothstep(rs * 1.3, rs * 3.4, abs(vD.x))) * smoothstep(rs * 0.9, rs * 1.3, r + rs * 0.5 * step(0.0, vD.y));
  o = vec4(vec3(1.0, 0.82, 0.55) * ring * 1.4 + vec3(1.0, 0.55, 0.18) * disk * 1.1, shadow);
}`;

/* multiverse taps: a tear, and somebody else's sky behind it */
const RIFT_VS = `#version 300 es
precision highp float;
uniform vec4 uRift[4];                 /* xy: position (uv), z: half-height, w: phase */
uniform float uAspect;
out vec2 vD;
out vec2 vScreen;
flat out vec2 vInfo;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  vec4 Rf = uRift[gl_InstanceID];
  vD = q * vec2(Rf.z * 0.2, Rf.z * 1.04);
  vInfo = vec2(Rf.z, Rf.w);
  vec2 p = Rf.xy + vD / vec2(uAspect, 1.0);
  vScreen = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
const RIFT_FS = H + GLSL.TNOISE + `
uniform sampler2D uSky;
uniform float uTime;
in vec2 vD; in vec2 vScreen; flat in vec2 vInfo;
out vec4 o;
void main() {
  float hh = vInfo.x, y = vD.y / hh, taper = max(1.0 - y * y, 0.0);
  float wobble = 0.5 + 0.5 * sin(y * 9.0 + vInfo.y + uTime * 0.7) * sin(y * 23.0 - uTime * 0.4);
  float halfW = hh * 0.085 * taper * (0.5 + 0.6 * wobble) + 1e-5;
  float open = smoothstep(0.0, 0.12, taper);
  float inside = (1.0 - smoothstep(halfW * 0.5, halfW, abs(vD.x))) * open;
  float rim = exp(-sq((abs(vD.x) - halfW) / (hh * 0.01))) * open;
  /* through the tear: a different sky, in different colours, slightly too bright */
  vec3 other = textureLod(uSky, fract(vScreen * 1.7 + vInfo.y), 0.0).brg * 2.6
             + vec3(0.02, 0.2, 0.16) * (0.3 + 0.7 * tnoise(vD * 46.0 + uTime * 0.25 + vInfo.y));
  o = vec4(other * inside + vec3(0.78, 0.86, 1.0) * rim * 0.55, inside * 0.94);
}`;

/* the star, drawn on one square of canvas. vP is in star radii: the disc is |vP| < 1 */
const STAR_VS = `#version 300 es
precision highp float;
uniform vec2 uCentre, uRes;
uniform float uRadius;                 /* pixels */
out vec2 vP;
const float REACH = 3.4;
void main() {
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  vP = c * REACH;
  gl_Position = vec4((uCentre * uRes + vP * uRadius) / uRes * 2.0 - 1.0, 0.0, 1.0);
}`;
const STAR_FS = H + GLSL.TNOISE + `
uniform float uTime, uPulse, uActivity, uFever;
uniform vec3 uHot, uCool, uHalo;
in vec2 vP; out vec4 o;
void main() {
  float r = length(vP);
  vec3 surf = vec3(0.0), sky = vec3(0.0);
  float disc = (1.0 - smoothstep(0.975, 1.0, r));

  if (r < 1.0) {
    /* the photosphere: a sphere of boiling granules, darker towards the limb */
    float z = sqrt(1.0 - r * r);
    vec3 n = vec3(vP, z);
    float spin = uTime * 0.04;
    vec3 s = vec3(n.x * cos(spin) + n.z * sin(spin), n.y, n.z * cos(spin) - n.x * sin(spin));
    float boil = uTime * 0.15;
    float cells = fbm3(s * 5.2 + vec3(0.0, 0.0, boil));
    float fine = tnoise3(s * 17.0 + vec3(boil * 1.7));
    float gran = smoothstep(0.28, 0.76, cells * 0.76 + fine * 0.28);
    float spots = smoothstep(0.64, 0.74, tnoise3(s * 2.1 + vec3(4.0, 1.0, uTime * 0.012)) * 0.6 + cells * 0.42) * (0.3 + 0.4 * uActivity);
    float limb = 0.34 + 0.66 * pow(z, 0.5);
    surf = mix(uCool, uHot, gran * gran) * (0.34 + 0.8 * gran) * limb * (1.0 - 0.75 * spots);
    surf *= 1.05 + 1.2 * uPulse + 0.45 * uFever;
  }
  if (r > 0.96) {
    /* the corona: warm streamers close in, fading to a cool halo; loops lifting off the limb */
    float out_ = max(r - 1.0, 0.0), ang = atan(vP.y, vP.x);
    float rays = 0.5 + 0.5 * tnoise(vec2(ang * 3.2 + 4.0, out_ * 1.5 - uTime * 0.1)) + 0.3 * tnoise(vec2(ang * 9.0, out_ * 4.0 - uTime * 0.26));
    float inner = exp(-out_ * (5.2 - 1.6 * uActivity - 1.2 * uFever)) * rays * (0.55 + 1.5 * uPulse + 0.7 * uFever);
    float halo = exp(-out_ * 1.25) * (0.07 + 0.05 * uFever);
    float loops = smoothstep(0.6, 0.8, tnoise(vec2(ang * 5.5 + 1.0, uTime * 0.07))) * exp(-sq((out_ - 0.08) / 0.06)) * 1.1 * uActivity;
    sky = mix(uCool, uHot, 0.5) * (inner + loops) + uHalo * halo;
    /* being tapped: a ring of light leaves the surface */
    float ringR = 1.0 + (1.0 - uPulse) * 1.6;
    sky += uHot * exp(-sq((r - ringR) / 0.06)) * uPulse * uPulse * 1.6;
  }
  o = vec4(surf * disc + sky * (1.0 - disc), disc);
}`;

export function createHomeScene(gfx) {
    const gl = gfx.gl;
    const P = {
        sky: gfx.program(SKY_FRAG, null, 'home.sky'),
        nebula: gfx.program(NEBULA, null, 'home.nebula'),
        backdrop: gfx.program(BACKDROP, null, 'home.backdrop'),
        hole: gfx.program(HOLE_FS, HOLE_VS, 'home.hole'),
        rift: gfx.program(RIFT_FS, RIFT_VS, 'home.rift'),
        star: gfx.program(STAR_FS, STAR_VS, 'home.star'),
    };
    const things = createStructures(gfx);
    let sky = null, nebula = null;

    /* what the game tells the scene (see setWorld) and what the scene eases towards */
    const world = { buildings: {}, clickTier: 0, spacecraft: 0, pps: 0, prestige: 0, bang: 0 };
    const look = { heat: 0, activity: 0.25, pulse: 0, glow: 0, fever: 0, flash: 0, collapse: 0, birth: 1, fade: 1, white: 0, restless: 0, infall: 0 };
    let cine = null;
    const star = { u: 0.5, v: 0.55, radius: 80 };
    const lens = new Float32Array(32), rift = new Float32Array(16);
    let lensCount = 0, riftCount = 0, holeCount = 0;
    const rand = rng(7), lensSpots = [], riftSpots = [];
    for (let i = 0; i < 8; i++) lensSpots.push([rand(), rand(), rand() * TAU]);
    for (let i = 0; i < 4; i++) riftSpots.push([rand(), rand(), rand() * TAU]);

    const scene = {
        star,
        /** the game calls this whenever something the scene shows has changed */
        setWorld(w) { Object.assign(world, w); things.setWorld(world); },
        /** a tap on the star (or a purchase worth a flicker). Fast tapping works the star into a fever. */
        tap(strength = 1) {
            look.pulse = Math.min(1, look.pulse + 0.5 * strength);
            if (strength >= 1) look.fever = Math.min(1, look.fever + 0.07);
        },
        /** every thousandth tap: the whole view goes gold for a moment */
        jubilee() { look.flash = 1; },
        /**
         * The Big Bang, as a seven-second film: everything you built spirals into the star, white,
         * black, and then a new star lights. onPeak fires in the white (that is when the game resets);
         * onDone when the new universe is up.
         */
        bigBang({ onPeak, onDone }) { cine = { t: 0, peaked: false, born: false, onPeak, onDone }; },
        get busy() { return !!cine; },
        /** is this canvas point (uv, y up) on the star? */
        hitsStar(u, v, view) {
            const dx = (u - star.u) * view.w, dy = (v - star.v) * view.h;
            return dx * dx + dy * dy < Math.pow(star.radius * 1.2, 2);
        },
        spark(u, v, amount) { things.spark(u, v, amount); },

        resize(g, view) {
            if (sky) { sky.dispose(); nebula.dispose(); }
            sky = gfx.target(view.w, view.h, { format: 'rgba16f', wrap: 'repeat' });
            nebula = gfx.target(Math.max(2, view.w >> 1), Math.max(2, view.h >> 1), { format: 'rgba16f' });
            sky.bind();
            gl.disable(gl.BLEND);
            P.sky.use();
            gfx.tri();
        },

        update(dt, view) {
            const s = view.stage, k = 1 - Math.exp(-dt * 4);
            /* the star sits in the middle of the free space, a little above centre (the bar is below) */
            star.u = lerp(star.u, s.cx, k);
            star.v = lerp(star.v, s.y0 + (s.y1 - s.y0) * 0.5, k);
            const free = Math.min((s.x1 - s.x0) * view.w, (s.y1 - s.y0) * view.h);
            star.radius = lerp(star.radius, clamp(free * 0.118, 30, 150), k);
            star.shown = Math.max(0.5, star.radius * look.birth * (1 - 0.86 * look.collapse));

            const slow = 1 - Math.exp(-dt);
            look.heat = lerp(look.heat, clamp(world.clickTier / 8, 0, 1), slow);
            const owned = Object.values(world.buildings).reduce((a, b) => a + b, 0);
            look.activity = lerp(look.activity, clamp(0.25 + Math.log10(1 + owned) * 0.22, 0.25, 1), slow);
            look.glow = lerp(look.glow, clamp(Math.log10(1 + owned) * 0.25, 0, 1), slow);
            look.pulse *= Math.exp(-dt * 3.4);
            look.fever *= Math.exp(-dt * 0.9);
            look.flash *= Math.exp(-dt * 2.2);
            /* a universe that is nearly spent gets restless: from nine tenths of the way to a Big Bang the
               star flickers, and once it is time the sky itself begins to slide towards the middle */
            const ripe = clamp(((world.bang || 0) - 0.9) / 0.1, 0, 1);
            look.restless = view.reducedMotion ? 0 : ripe * (0.04 + 0.2 * Math.max(0, Math.sin(view.t * 9.1) * Math.sin(view.t * 3.7)));
            look.infall = lerp(look.infall, (world.bang || 0) >= 1 && !cine ? 1 : 0, slow);
            if (cine) {
                const c = cine;
                c.t += dt;
                const t = c.t;
                if (t < 2.4) {
                    look.collapse = Math.pow(t / 2.4, 2.2);
                    look.white = Math.pow(clamp((t - 1.5) / 0.9, 0, 1), 2) * 2.4;
                    look.pulse = Math.max(look.pulse, look.collapse);
                } else if (t < 5.0) {
                    if (!c.peaked) { c.peaked = true; if (c.onPeak) c.onPeak(); }
                    look.collapse = 1;
                    look.white = 2.4 * Math.exp(-(t - 2.4) * 7);
                    look.fade = clamp(1 - (t - 2.5) / 0.7, 0, 1);
                    look.birth = 0;
                } else if (t < 7.2) {
                    if (!c.born) { c.born = true; look.pulse = 1; things.spark(star.u, star.v, 4); }
                    const k = (t - 5.0) / 2.2;
                    look.collapse = 0;
                    look.fade = clamp(k * 1.6, 0, 1);
                    look.birth = 1 - Math.pow(1 - clamp(k * 1.4, 0, 1), 3) + 0.12 * Math.sin(k * 9) * (1 - k);
                    look.white = 0;
                } else {
                    look.collapse = 0; look.birth = 1; look.fade = 1; look.white = 0;
                    const done = c.onDone;
                    cine = null;
                    if (done) done();
                }
            }
            things.setCollapse(look.collapse);
            things.setInfall(look.infall);
            things.update(dt, view, star);

            /* massive things you own bend the sky: black hole taps (which also cast shadows), then dark matter */
            const B = world.buildings;
            const holes = Math.min(B.blackHoleTap || 0, 4), dark = Math.min(B.darkMatterSiphon || 0, 4);
            lensCount = 0;
            holeCount = holes;                              /* the holes come first in the list, so they can be drawn as a run */
            for (let i = 0; i < 8; i++) {
                const isHole = i < 4, j = isHole ? i : i - 4;
                if (j >= (isHole ? holes : dark)) continue;
                const [a, b, ph] = lensSpots[i];
                const th = ph + view.t * (isHole ? 0.012 : 0.03);
                const ring = isHole ? 0.36 + 0.1 * a : 0.26 + 0.2 * a, o = lensCount * 4;
                lens[o] = star.u + ((Math.cos(th) * ring * (isHole ? 1.25 : 1)) / view.aspect) * (0.8 + 0.4 * b);
                lens[o + 1] = star.v + Math.sin(th) * ring * 0.62;
                const grow = Math.min((B[isHole ? 'blackHoleTap' : 'darkMatterSiphon'] || 0) / 60, 1);
                lens[o + 2] = isHole ? 0.00035 + 0.00075 * grow : 0.0008 + 0.0022 * grow;
                lens[o + 3] = isHole ? 1 : 0;
                lensCount++;
            }
            riftCount = Math.min(B.multiverseTap || 0, 4);
            for (let i = 0; i < riftCount; i++) {
                const [a, b, ph] = riftSpots[i];
                rift[i * 4] = star.u + (((i % 2 ? 1 : -1) * (0.3 + 0.16 * a)) / view.aspect) * (i > 1 ? 1.35 : 1);
                rift[i * 4 + 1] = star.v + (b - 0.5) * 0.34;
                rift[i * 4 + 2] = 0.07 + 0.05 * Math.min((B.multiverseTap || 0) / 40, 1) + 0.008 * Math.sin(view.t * 0.6 + ph);
                rift[i * 4 + 3] = ph;
            }
        },

        render(g, view) {
            const t = view.t, asp = view.aspect;
            /* colour temperature: an amber dwarf at first, hotter and whiter as your taps get stronger */
            const hot = [lerp(1.0, 0.92, look.heat), lerp(0.78, 0.96, look.heat), lerp(0.4, 1.0, look.heat)];
            const cool = [lerp(0.95, 0.5, look.heat), lerp(0.3, 0.64, look.heat), lerp(0.04, 0.95, look.heat)];

            gl.disable(gl.BLEND);
            nebula.bind();
            P.nebula.use().set({
                uNoise: gfx.noise, uCentre: [star.u, star.v], uTime: t, uAspect: asp, uGlow: look.glow,
                uA: [0.1, 0.035, 0.42], uB: [0.5, 0.07, 0.26], uC: [0.03, 0.3, 0.42], uWarm: [hot[0], hot[1] * 0.6, hot[2] * 0.28],
            });
            gfx.tri();

            gfx.post.scene.bind();
            const par = view.reducedMotion ? [0, 0] : [(view.pointer.u - 0.5) * -0.006, (view.pointer.v - 0.5) * -0.006];
            P.backdrop.use().set({
                uSky: sky, uNebula: nebula, uParallax: par, uLens: lens, uLensCount: lensCount, uAspect: asp,
                uCentre: [star.u, star.v], uCollapse: look.collapse,
            });
            gfx.tri();

            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            gfx.bindEmpty();
            const calm = 1 - look.collapse;                 /* these have their own small squares, so the rest of the sky does not pay for them */
            if (holeCount > 0 && calm > 0.3) {
                P.hole.use().set({ uLens: lens, uAspect: asp });
                gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, holeCount);
            }
            if (riftCount > 0 && calm > 0.3) {
                P.rift.use().set({ uSky: sky, uNoise: gfx.noise, uRift: rift, uAspect: asp, uTime: t });
                gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, riftCount);
            }
            things.render(view, star, -1);                                   /* the far side of every orbit */

            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);                    /* star: opaque disc, additive corona */
            gfx.bindEmpty();
            P.star.use().set({
                uNoise: gfx.noise, uCentre: [star.u, star.v], uRes: [view.w, view.h], uRadius: star.shown || star.radius,
                uTime: t, uPulse: look.pulse, uActivity: look.activity, uFever: Math.min(1, look.fever + look.restless * 2.2),
                uHot: hot, uCool: cool, uHalo: [0.3, 0.28, 0.95],
            });
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

            things.render(view, star, 1);                                    /* the near side, sparks, motes */
            gl.disable(gl.BLEND);

            const f = look.flash, w = look.white;
            return { strength: 0.55, threshold: 1.05, knee: 0.7, exposure: 1.0, vignette: 0.6, grain: 0.03, fade: look.fade, flash: [0.9 * f + w, 0.62 * f + w, 0.2 * f + w] };
        },
    };
    return scene;
}
