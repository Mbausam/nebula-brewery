/**
 * Nebula Brewery — the Galactic Core
 * Sagittarius A*: a Schwarzschild black hole in which every pixel follows a real light path.
 *
 * Around a non-rotating black hole, light obeys   d²u/dφ² + u = 3Mu²   (u = 1/r, φ the angle
 * swept around the hole). Every ray stays in one plane, and seen from a fixed distance its whole
 * path depends on a single number: the angle ψ between the ray and the line to the hole.
 * So the paths are solved once, on the CPU, into a table u(ψ, φ); a pixel then needs about four
 * texture reads to know whether its ray fell in, crossed the accretion disk, or got away, and
 * where it ended up pointing. The disk is flat. Everything curved in the picture is spacetime.
 */

import { GLSL, clamp, lerp, rng } from '../gfx/gl.js';

const NPSI = 1024, NPHI = 256, PHIMAX = 3 * Math.PI;

const FRAG = GLSL.HEAD + `
uniform sampler2D uTable, uEscape, uNoise, uDust;
uniform vec2 uRes, uShift;
uniform vec3 uEye;
uniform mat3 uCam;
uniform float uTime, uFov, uDoppler, uTemp, uRout, uSpin, uPsiC, uDist;
in vec2 vUv; out vec4 o;

const float PI = 3.14159265;
const float PHIMAX = 3.0 * PI;
const float NPHI = ${NPHI}.0;
const float RIN = 3.0;                       /* innermost stable circular orbit, in Schwarzschild radii */

/* smooth value noise from a random texture: one fetch instead of four hashes */
float tnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return textureLod(uNoise, (i + f + 0.5) / 256.0, 0.0).r;
}

/* black-body colour, Kelvin → linear rgb (Tanner Helland's fit) */
vec3 blackbody(float K) {
  float t = clamp(K, 1000.0, 40000.0) / 100.0;
  vec3 c;
  float hot = max(t - 60.0, 1.0);             /* both sides of a ?: are evaluated: keep the unused one finite */
  c.r = t <= 66.0 ? 1.0 : clamp(1.292936 * pow(hot, -0.1332047), 0.0, 1.0);
  c.g = t <= 66.0 ? clamp(0.3900816 * log(t) - 0.6318414, 0.0, 1.0) : clamp(1.1298909 * pow(hot, -0.0755148), 0.0, 1.0);
  c.b = t >= 66.0 ? 1.0 : (t <= 19.0 ? 0.0 : clamp(0.5432068 * log(max(t - 10.0, 1.0)) - 1.1962541, 0.0, 1.0));
  return pow(c, vec3(2.2));
}

float gas(vec2 p, float a) {
  float c = cos(a), s = sin(a);
  vec2 q = mat2(c, -s, s, c) * p;
  return 0.55 * tnoise(q * 1.25) + 0.3 * tnoise(q * 3.3 + 11.0) + 0.15 * tnoise(q * 7.9 + 5.0);
}

/* emission (rgb) and opacity (a) of the disk where a ray pierces it.
   (No early return, and no loop below: Direct3D's compiler falls over on a loop whose exit
   depends on a texture read when the body calls a function that returns early.) */
vec4 disk(vec3 hit, float r, vec3 vdir) {
  float x = (r - RIN) / (uRout - RIN);
  float edge = smoothstep(0.0, 0.05, x) * (1.0 - smoothstep(0.5, 1.0, x));
  float prof = pow(RIN / r, 1.9) * edge;

  /* Keplerian shear: inner gas laps outer gas. Two phases cross-fade so the pattern never winds up. */
  float w = uSpin * 2.4 * pow(r, -1.5);
  float ph = uTime * 0.1;
  float f1 = fract(ph), f2 = fract(ph + 0.5);
  float g = mix(gas(hit.xz, w * (5.0 + f2 * 10.0)), gas(hit.xz, w * (5.0 + f1 * 10.0)), 1.0 - abs(2.0 * f1 - 1.0));
  float bands = (0.5 + 0.5 * tnoise(vec2(r * 2.4, 3.7))) * (0.75 + 0.25 * tnoise(vec2(r * 9.0, 1.3)));
  float tex = smoothstep(0.2, 0.8, g) * bands;

  /* the gas orbits at a good fraction of light speed: the side coming at us is brighter and bluer */
  vec3 tang = normalize(vec3(-hit.z, 0.0, hit.x));
  float beta = sqrt(0.5 / max(r - 1.0, 0.5));
  float delta = sqrt(1.0 - beta * beta) / (1.0 - beta * dot(tang, -vdir));
  float shift = mix(1.0, delta * sqrt(1.0 - 1.0 / r), uDoppler);

  vec3 col = blackbody(uTemp * pow(RIN / r, 0.75) * shift);
  float I = 2.7 * prof * (0.22 + 1.7 * tex * tex) * shift * shift * shift;
  return vec4(col * I, clamp(edge * (0.35 + 0.9 * tex) * (0.4 + 2.0 * prof), 0.0, 0.96));
}

vec3 sky(vec3 d) {
  vec3 c = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    float sc = i == 0 ? 58.0 : 140.0;
    vec3 q = d * sc, id = floor(q), f = q - id;
    ivec2 cell = ivec2(id.xy) + ivec2(id.z) * ivec2(17, 59);
    vec4 h = texelFetch(uNoise, cell & 255, 0);                      /* where the star sits, how bright */
    float warm = texelFetch(uNoise, (cell + ivec2(91, 37)) & 255, 0).g;
    float dist = length(f - (0.15 + 0.7 * h.rgb));
    float lum = pow(h.a, 7.0) * 8.0 + 0.2;
    c += mix(vec3(1.0, 0.7, 0.48), vec3(0.6, 0.77, 1.0), warm) * lum * (1.0 - smoothstep(0.0, i == 0 ? 0.1 : 0.15, dist));
  }
  c += textureLod(uDust, vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5), 0.0).rgb;
  return c;
}

/* rows of the table are packed densely around the critical angle, where the photon ring lives */
float rowOf(float psi) {
  float x = psi < uPsiC ? -pow(max(1.0 - psi / uPsiC, 0.0), 1.0 / 3.0) : pow(max((psi - uPsiC) / (PI - uPsiC), 0.0), 1.0 / 3.0);
  return x * 0.5 + 0.5;
}

/* one place where the ray's plane cuts the plane of the disk */
void crossing(float ph, float row, vec3 e1, vec3 e2, inout vec3 col, inout float T, inout float alive) {
  vec2 g = textureLod(uTable, vec2((ph / PHIMAX * (NPHI - 1.0) + 0.5) / NPHI, row), 0.0).xy;
  alive *= step(ph, PHIMAX) * step(g.x, 0.99) * step(1e-5, g.x);     /* swallowed, or gone, before getting here */
  float r = 1.0 / clamp(g.x, 1e-4, 0.99);
  if (alive > 0.5 && r > RIN && r < uRout) {
    float cs = cos(ph), sn = sin(ph);
    vec3 er = cs * e1 + sn * e2, et = cs * e2 - sn * e1;
    vec4 d = disk(r * er, r, normalize(-g.y / (g.x * g.x) * er + r * et));
    col += T * d.rgb;
    T *= 1.0 - d.a;
  }
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y - uShift;
  vec3 v = normalize(uCam * vec3(uv * uFov, 1.0));

  /* the ray's plane: e1 points from the hole to the camera, e2 is the way the ray swings round */
  vec3 e1 = uEye / uDist;
  float c = clamp(dot(v, -e1), -1.0, 1.0);
  vec3 e2 = v + c * e1;
  float l2 = length(e2);
  e2 = l2 > 1e-5 ? e2 / l2 : vec3(1.0, 0.0, 0.0);
  float row = rowOf(acos(c));

  vec3 col = vec3(0.0);
  float T = 1.0;                              /* how much light from behind still gets through */

  /* this plane meets the disk's plane (y = 0) along a line: at φ0, φ0 + π, φ0 + 2π …
     three crossings cover the direct image, the lensed arcs, and the photon ring */
  float phi0 = mod(atan(-e1.y, e2.y), PI);
  float alive = 1.0;
  crossing(phi0, row, e1, e2, col, T, alive);
  crossing(phi0 + PI, row, e1, e2, col, T, alive);
  crossing(phi0 + 2.0 * PI, row, e1, e2, col, T, alive);

  vec2 esc = textureLod(uEscape, vec2(row, 0.5), 0.0).xy;      /* x: angle it leaves at, y: 1 if it leaves at all */
  vec3 d = cos(esc.x) * e1 + sin(esc.x) * e2;
  /* hard against the photon ring neighbouring rays end up anywhere: no stars to resolve there */
  T *= step(0.5, esc.y) * (1.0 - smoothstep(0.15, 0.6, length(fwidth(d))));
  if (T > 0.004) col += T * sky(d);
  o = vec4(col, 1.0);
}`;

/* the dust never changes, so it is painted once onto a latitude–longitude map */
const DUST = GLSL.HEAD + GLSL.TNOISE + `
in vec2 vUv; out vec4 o;
void main() {
  float lon = (vUv.x - 0.5) * 6.2831853, lat = (vUv.y - 0.5) * 3.1415927;
  vec3 d = vec3(cos(lat) * cos(lon), sin(lat), cos(lat) * sin(lon));
  float band = exp(-sq(dot(d, normalize(vec3(0.35, 0.9, 0.25))) * 2.6));    /* the plane of the galaxy, thick with dust this close in */
  float n = fbm3(d * 2.1 + 3.0);
  vec3 c = mix(vec3(0.04, 0.05, 0.11), vec3(0.14, 0.07, 0.06), fbm3(d * 1.3 - 4.0)) * pow(n, 2.4) * (0.5 + 3.4 * band);
  o = vec4(c, 1.0);
}`;

/* ── the geodesic table ────────────────────────────────── */

const table = new Float32Array(NPSI * NPHI * 2);      /* u and du/dφ along each ray */
const escape = new Float32Array(NPSI * 2);            /* final angle, and whether the ray escapes */
let builtFor = 0, psiC = 0;

function buildTable(D) {
  psiC = Math.atan(1 / Math.sqrt((4 * D * D) / 27 - 1 + 1 / D));     /* rays inside this cone fall in */
  const h = PHIMAX / (NPHI - 1);
  for (let i = 0; i < NPSI; i++) {
    const x = ((i + 0.5) / NPSI) * 2 - 1;
    const psi = x < 0 ? psiC * (1 + x * x * x) : psiC + (Math.PI - psiC) * x * x * x;
    let u = 1 / D, w = Math.cos(psi) / (Math.sin(psi) * D);
    let fill = 0, out = 0, away = 0, o = i * NPHI * 2;
    for (let j = 0; j < NPHI; j++, o += 2) {
      if (fill) { table[o] = fill; table[o + 1] = 0; continue; }
      table[o] = u;
      table[o + 1] = w;
      /* one RK4 step of  u″ = −u + 1.5u² */
      const a1 = -u + 1.5 * u * u;
      const u2 = u + 0.5 * h * w, w2 = w + 0.5 * h * a1, a2 = -u2 + 1.5 * u2 * u2;
      const u3 = u + 0.5 * h * w2, w3 = w + 0.5 * h * a2, a3 = -u3 + 1.5 * u3 * u3;
      const u4 = u + h * w3, w4 = w + h * a3, a4 = -u4 + 1.5 * u4 * u4;
      const nu = u + (h / 6) * (w + 2 * w2 + 2 * w3 + w4), nw = w + (h / 6) * (a1 + 2 * a2 + 2 * a3 + a4);
      if (!(nu < 1)) fill = 2;                                /* crossed the horizon */
      else if (nu <= 0) { fill = -1; out = 1; away = (j + u / (u - nu)) * h; }   /* reached infinity */
      u = nu;
      w = nw;
    }
    escape[i * 2] = away;
    escape[i * 2 + 1] = out;
  }
  builtFor = D;
}

export function createBlackHole(gfx, { planets }) {
    const gl = gfx.gl;
    const prog = gfx.program(FRAG, null, 'core');

    const dust = gfx.target(1024, 512, { format: 'rgba16f', wrap: 'repeat' });
    dust.bind();
    gl.disable(gl.BLEND);
    gfx.program(DUST, null, 'core.dust').use().set({ uNoise: gfx.noise });
    gfx.tri();

    /* its own sheet of random bytes: this shader reads all four channels for the stars */
    const rnd = rng(7), bytes = new Uint8Array(256 * 256 * 4);
    for (let i = 0; i < bytes.length; i++) bytes[i] = rnd() * 256;
    const noise = gfx.target(256, 256, { format: 'rgba8', wrap: 'repeat', data: bytes });

    const dataTexture = (w, h) => {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
        for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gfx.floatLinear ? gl.RG32F : gl.RG16F, w, h);
        return t;
    };
    const texTable = dataTexture(NPHI, NPSI), texEscape = dataTexture(NPSI, 1);

    const cam = { yaw: 0.6, pitch: 0.12, dist: 17 };

    return {
        id: 'galacticCore',
        update(dt, view) {
            /* a slow orbit; the camera rises and sinks so the lensed arcs open and close; the pointer leans it a little */
            cam.yaw += dt * 0.03;
            const want = 0.13 + 0.075 * Math.sin(view.t * 0.11) + (view.reducedMotion ? 0 : (view.pointer.v - 0.5) * 0.16);
            cam.pitch = lerp(cam.pitch, want, 1 - Math.exp(-dt * 0.6));
        },
        render(g, view) {
            const D = cam.dist;
            if (Math.abs(D - builtFor) > D * 2e-4) {          /* the table belongs to one camera distance */
                buildTable(D);
                gl.bindTexture(gl.TEXTURE_2D, texTable);
                gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NPHI, NPSI, gl.RG, gl.FLOAT, table);
                gl.bindTexture(gl.TEXTURE_2D, texEscape);
                gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NPSI, 1, gl.RG, gl.FLOAT, escape);
            }
            const yaw = cam.yaw + (view.reducedMotion ? 0 : (view.pointer.u - 0.5) * 0.2), cp = Math.cos(cam.pitch);
            const e = [D * cp * Math.sin(yaw), D * Math.sin(cam.pitch), D * cp * Math.cos(yaw)];
            const f = [-e[0] / D, -e[1] / D, -e[2] / D];
            let r = [-f[2], 0, f[0]];
            const rl = Math.hypot(r[0], r[2]) || 1;
            r = [r[0] / rl, 0, r[2] / rl];
            const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
            const roll = -0.2, c = Math.cos(roll), s = Math.sin(roll);
            const R = r.map((x, i) => x * c + u[i] * s), U = u.map((x, i) => x * c - r[i] * s);

            gfx.post.scene.bind();
            gl.disable(gl.BLEND);
            prog.use().set({
                uTable: texTable, uEscape: texEscape, uNoise: noise, uDust: dust,
                uRes: [view.w, view.h], uShift: [0.2 * clamp(view.aspect - 0.8, 0, 1), 0.02],
                uEye: e, uDist: D, uPsiC: psiC,
                uCam: [R[0], R[1], R[2], U[0], U[1], U[2], f[0], f[1], f[2]],
                uFov: 2 * Math.tan((52 * Math.PI) / 360), uTime: view.t,
                /* Sgr A* is quiet for its size: a cooler, smaller disk than a feeding quasar's */
                uDoppler: 0.6, uTemp: 5200, uRout: 11, uSpin: 1,
            });
            gfx.tri();
            return { strength: 0.85, threshold: 0.65, knee: 0.7, exposure: 1.0, vignette: 0.5, grain: 0.035 };
        },
    };
}
