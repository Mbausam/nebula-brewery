/**
 * Nebula Brewery — everything you have built, in orbit
 * Each building type has a visible form around the star, and buying more of it adds more of it:
 *
 *   Star Cursor        pointers circling close in, darting down to tap the surface
 *   Observatory        dish satellites on a wider orbit, sweeping the sky with scan beams
 *   Cosmic Distillery  copper stills venting purple plumes
 *   Nebula Farm        lit plots out in the gas
 *   Pulsar Engine      lighthouse beams turning in the distance
 *   Wormhole Pipeline  paired rings with traffic running between them
 *   Dyson Swarm        panels filling in a shell around the star, dark where they cross its face
 *   Galactic Brewery   whole galaxies, small and far away
 *   (Black Hole Taps, Dark Matter Siphons and Multiverse Taps bend and tear the sky itself:
 *    they are drawn by the backdrop shader in home.js.)
 *
 * Everything is one instanced draw of small sprites from an atlas painted at start-up.
 * Positions are a pure function of time and index, so nothing has to be stored per object
 * except the sparks thrown off by a tap.
 */

import { GLSL, clamp, lerp, TAU } from '../gfx/gl.js';

const CELL = 128, COLS = 8, ROWS = 2;
const S = { cursor: 0, dish: 1, still: 2, drone: 3, panel: 4, glow: 5, ring: 6, galaxy: 7, pulsar: 8, sparkle: 9, ship: 10, streak: 11, puff: 12 };
const FLOATS = 10, MAX = 2400;

/* cheap repeatable randomness by index */
const h = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };

/* ── the sprite sheet ──────────────────────────────────────────────── */

function paintAtlas() {
    const cv = document.createElement('canvas');
    cv.width = CELL * COLS;
    cv.height = CELL * ROWS;
    const g = cv.getContext('2d');
    /* each sprite is drawn in a −1..1 box, "forward" pointing up */
    const cell = (i, fn) => {
        g.save();
        g.translate((i % COLS) * CELL + CELL / 2, Math.floor(i / COLS) * CELL + CELL / 2);
        g.scale(CELL * 0.4, CELL * 0.4);
        g.lineJoin = g.lineCap = 'round';
        fn();
        g.restore();
    };
    const radial = (r, stops) => {
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
        stops.forEach(([o, a]) => gr.addColorStop(o, `rgba(255,255,255,${a})`));
        return gr;
    };
    const shade = (x0, y0, x1, y1, a, b) => {
        const gr = g.createLinearGradient(x0, y0, x1, y1);
        gr.addColorStop(0, a);
        gr.addColorStop(1, b);
        return gr;
    };

    cell(S.cursor, () => {                       /* a pointer */
        g.shadowColor = 'rgba(255,255,255,0.9)';
        g.shadowBlur = 14;
        g.fillStyle = '#fff';
        g.beginPath(); g.moveTo(0, -0.95); g.lineTo(0.6, 0.7); g.lineTo(0, 0.3); g.lineTo(-0.6, 0.7); g.closePath(); g.fill();
    });
    cell(S.dish, () => {                         /* a dish satellite */
        g.fillStyle = shade(-1, 0, 1, 0, '#5d6f8c', '#8fa3c4');
        g.fillRect(-1, 0.12, 0.62, 0.3); g.fillRect(0.38, 0.12, 0.62, 0.3);
        g.strokeStyle = 'rgba(10,14,26,0.55)'; g.lineWidth = 0.035;
        for (let x = -0.85; x < 1; x += 0.155) { if (Math.abs(x) < 0.36) continue; g.beginPath(); g.moveTo(x, 0.12); g.lineTo(x, 0.42); g.stroke(); }
        g.fillStyle = shade(-0.2, 0, 0.2, 0, '#cfd8e6', '#7f8ea8');
        g.fillRect(-0.2, -0.05, 0.4, 0.62);
        g.fillStyle = shade(-0.6, -0.8, 0.6, 0, '#ffffff', '#93a4bf');
        g.beginPath(); g.ellipse(0, -0.22, 0.62, 0.36, 0, Math.PI, 0); g.closePath(); g.fill();
        g.strokeStyle = '#e8eef8'; g.lineWidth = 0.05;
        g.beginPath(); g.moveTo(0, -0.24); g.lineTo(0, -0.86); g.stroke();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(0, -0.88, 0.07, 0, TAU); g.fill();
    });
    cell(S.still, () => {                        /* a pot still */
        g.fillStyle = shade(-0.6, 0, 0.6, 0.3, '#ffffff', '#8a8a8a');
        g.beginPath(); g.arc(-0.1, 0.32, 0.56, 0, TAU); g.fill();
        g.beginPath(); g.moveTo(-0.38, -0.02); g.lineTo(-0.2, -0.62); g.lineTo(0, -0.62); g.lineTo(0.18, -0.02); g.closePath(); g.fill();
        g.strokeStyle = '#e9e9e9'; g.lineWidth = 0.13;
        g.beginPath(); g.moveTo(-0.1, -0.62); g.bezierCurveTo(-0.1, -1.0, 0.75, -0.95, 0.72, -0.2); g.stroke();
        g.fillStyle = shade(0.5, 0, 0.95, 0, '#f2f2f2', '#9a9a9a');
        g.beginPath(); g.roundRect(0.5, -0.22, 0.44, 0.78, 0.12); g.fill();
        g.strokeStyle = 'rgba(20,12,6,0.45)'; g.lineWidth = 0.045;
        g.beginPath(); g.arc(-0.1, 0.32, 0.56, 0.25, 2.9); g.stroke();
        g.beginPath(); g.moveTo(-0.62, 0.2); g.lineTo(0.42, 0.2); g.stroke();
        for (let y = -0.08; y < 0.5; y += 0.16) { g.beginPath(); g.moveTo(0.54, y); g.lineTo(0.9, y); g.stroke(); }
        g.fillStyle = 'rgba(255,255,255,0.75)'; g.beginPath(); g.ellipse(-0.32, 0.12, 0.1, 0.2, -0.5, 0, TAU); g.fill();
    });
    cell(S.drone, () => {                        /* a harvester */
        g.strokeStyle = '#fff'; g.lineWidth = 0.13;
        g.beginPath(); g.arc(0, 0, 0.6, 0, TAU); g.stroke();
        g.lineWidth = 0.08;
        g.beginPath(); g.moveTo(-0.95, 0); g.lineTo(0.95, 0); g.moveTo(0, -0.95); g.lineTo(0, 0.95); g.stroke();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, 0.2, 0, TAU); g.fill();
    });
    cell(S.panel, () => {                        /* one panel of the swarm */
        g.fillStyle = shade(-0.8, -0.8, 0.8, 0.8, '#ffffff', '#6b6b6b');
        g.beginPath();
        for (let k = 0; k < 6; k++) g.lineTo(Math.cos(k * TAU / 6) * 0.85, Math.sin(k * TAU / 6) * 0.85);
        g.closePath(); g.fill();
    });
    cell(S.glow, () => {
        g.fillStyle = radial(1, [[0, 1], [0.18, 0.62], [0.45, 0.2], [0.75, 0.05], [1, 0]]);
        g.fillRect(-1, -1, 2, 2);
    });
    cell(S.ring, () => {                         /* a wormhole mouth */
        g.fillStyle = radial(0.8, [[0, 0.05], [0.7, 0.16], [1, 0]]);
        g.beginPath(); g.arc(0, 0, 0.8, 0, TAU); g.fill();
        g.shadowColor = '#fff'; g.shadowBlur = 16;
        g.strokeStyle = '#fff'; g.lineWidth = 0.11;
        g.beginPath(); g.arc(0, 0, 0.74, 0, TAU); g.stroke();
        g.lineWidth = 0.04; g.globalAlpha = 0.6;
        g.beginPath(); g.arc(0, 0, 0.5, 0, TAU); g.stroke();
    });
    cell(S.galaxy, () => {                       /* a spiral, from a few hundred dots */
        g.fillStyle = radial(0.34, [[0, 1], [0.4, 0.45], [1, 0]]);
        g.fillRect(-1, -1, 2, 2);
        for (let arm = 0; arm < 2; arm++) {
            for (let i = 0; i < 260; i++) {
                const t = i / 260, a = arm * Math.PI + t * 4.4, r = 0.1 + t * 0.82;
                const jx = (h(i, arm) - 0.5) * 0.16 * (0.4 + t), jy = (h(i, arm + 9) - 0.5) * 0.16 * (0.4 + t);
                g.globalAlpha = (1 - t) * 0.5 + 0.08;
                g.fillStyle = '#fff';
                g.beginPath(); g.arc(Math.cos(a) * r + jx, Math.sin(a) * r * 0.62 + jy, 0.035 + 0.03 * h(i, 5), 0, TAU); g.fill();
            }
        }
    });
    cell(S.pulsar, () => {                       /* a core and two beams */
        for (const dir of [-1, 1]) {
            const gr = g.createLinearGradient(0, 0, 0, dir);
            gr.addColorStop(0, 'rgba(255,255,255,0.95)');
            gr.addColorStop(1, 'rgba(255,255,255,0)');
            g.fillStyle = gr;
            g.beginPath(); g.moveTo(0, 0); g.lineTo(-0.085, dir); g.lineTo(0.085, dir); g.closePath(); g.fill();
        }
        g.fillStyle = radial(0.3, [[0, 1], [0.35, 0.7], [1, 0]]);
        g.fillRect(-0.3, -0.3, 0.6, 0.6);
    });
    cell(S.sparkle, () => {
        g.fillStyle = '#fff';
        for (const [w, l] of [[0.1, 1], [1, 0.1]]) {
            g.beginPath(); g.moveTo(0, -l); g.lineTo(w, 0); g.lineTo(0, l); g.lineTo(-w, 0); g.closePath(); g.fill();
        }
        g.fillStyle = radial(0.4, [[0, 1], [1, 0]]);
        g.fillRect(-0.4, -0.4, 0.8, 0.8);
    });
    cell(S.ship, () => {
        g.fillStyle = radial(0.5, [[0, 0.9], [1, 0]]);
        g.save(); g.translate(0, 0.62); g.scale(0.6, 1); g.fillRect(-0.5, -0.5, 1, 1); g.restore();
        g.fillStyle = shade(-0.4, 0, 0.4, 0, '#ffffff', '#8b98ad');
        g.beginPath(); g.moveTo(0, -0.95); g.lineTo(0.3, 0.2); g.lineTo(0.72, 0.52); g.lineTo(0.16, 0.5); g.lineTo(0, 0.36); g.lineTo(-0.16, 0.5); g.lineTo(-0.72, 0.52); g.lineTo(-0.3, 0.2); g.closePath(); g.fill();
    });
    cell(S.streak, () => {
        const gr = g.createLinearGradient(0, -1, 0, 1);
        gr.addColorStop(0, 'rgba(255,255,255,0)');
        gr.addColorStop(0.5, 'rgba(255,255,255,1)');
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr;
        g.fillRect(-0.022, -1, 0.044, 2);
    });
    cell(S.puff, () => {
        for (let i = 0; i < 7; i++) {
            g.save();
            g.translate((h(i, 1) - 0.5) * 0.7, (h(i, 2) - 0.5) * 0.7);
            g.fillStyle = radial(0.55, [[0, 0.3], [0.6, 0.12], [1, 0]]);
            g.fillRect(-0.55, -0.55, 1.1, 1.1);
            g.restore();
        }
    });
    return cv;
}

const VS = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aPlace;       /* x, y (pixels), half-size (pixels), rotation */
layout(location = 1) in vec4 aTint;        /* rgb (may exceed 1), opacity */
layout(location = 2) in vec2 aKind;        /* sprite index, 1 = additive */
uniform vec2 uRes;
out vec2 vUv;
out vec4 vTint;
out float vAdd;
void main() {
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vec2 q = c * 2.0 - 1.0;
  float cs = cos(aPlace.w), sn = sin(aPlace.w);
  vec2 p = aPlace.xy + vec2(q.x * cs - q.y * sn, q.x * sn + q.y * cs) * aPlace.z;
  float col = mod(aKind.x, ${COLS}.0), row = floor(aKind.x / ${COLS}.0);
  vUv = vec2((col + c.x) / ${COLS}.0, 1.0 - (row + 1.0 - c.y) / ${ROWS}.0);
  vTint = aTint;
  vAdd = aKind.y;
  gl_Position = vec4(p / uRes * 2.0 - 1.0, 0.0, 1.0);
}`;
const FS = GLSL.HEAD + `
uniform sampler2D uAtlas;
in vec2 vUv; in vec4 vTint; in float vAdd;
out vec4 o;
void main() {
  vec4 t = texture(uAtlas, vUv);                         /* premultiplied */
  o = vec4(t.rgb * vTint.rgb * vTint.a, t.a * vTint.a * (1.0 - vAdd));
}`;

export function createStructures(gfx) {
    const gl = gfx.gl;
    const prog = gfx.program(FS, VS, 'structures');
    const atlas = gfx.textureFrom(paintAtlas());
    const data = new Float32Array(MAX * FLOATS);
    const vao = gl.createVertexArray(), vbo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    [[0, 4, 0], [1, 4, 16], [2, 2, 32]].forEach(([loc, n, off]) => {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, n, gl.FLOAT, false, FLOATS * 4, off);
        gl.vertexAttribDivisor(loc, 1);
    });
    gl.bindVertexArray(null);

    let world = { buildings: {}, spacecraft: 0, pps: 0 };
    let back = 0, front = 0;                       /* far-side instances fill from the start, near-side from the end */
    let collapse = 0, pullX = 0, pullY = 0;        /* the Big Bang drags everything into the star */
    let infall = 0;                                /* …and before it, when the time has come, stars start drifting in */
    const sparks = [];

    function put(far, x, y, size, rot, sprite, r, g, b, a, add) {
        if (back + front >= MAX) return;
        if (collapse > 0) {
            const k = Math.pow(1 - collapse, 1.7), turn = collapse * collapse * 4, c = Math.cos(turn), s = Math.sin(turn);
            const dx = x - pullX, dy = y - pullY;
            x = pullX + (dx * c - dy * s) * k;
            y = pullY + (dx * s + dy * c) * k;
            size *= 0.35 + 0.65 * k;
        }
        const i = (far ? back++ : MAX - 1 - front++) * FLOATS;
        data[i] = x; data[i + 1] = y; data[i + 2] = size; data[i + 3] = rot;
        data[i + 4] = r; data[i + 5] = g; data[i + 6] = b; data[i + 7] = a;
        data[i + 8] = sprite; data[i + 9] = add;
    }

    function build(view, star) {
        back = front = 0;
        const t = view.t, R = star.radius, cx = star.u * view.w, cy = star.v * view.h;
        pullX = cx; pullY = cy;
        const B = world.buildings, q = view.quality;
        const sx0 = view.stage.x0 * view.w, sx1 = view.stage.x1 * view.w, sy0 = view.stage.y0 * view.h, sy1 = view.stage.y1 * view.h;
        const many = (n, cap) => Math.round(Math.min(n || 0, cap) * (n > cap * 0.5 ? q : 1));
        /* a point on a tilted ring around the star: returns [x, y, depth] with depth > 0 on our side */
        const ring = (a, r, tilt, plane) => {
            const ca = Math.cos(a), sa = Math.sin(a), cp = Math.cos(plane), sp = Math.sin(plane);
            return [cx + R * r * (ca * cp - sa * tilt * sp), cy + R * r * (ca * sp + sa * tilt * cp), -sa];
        };

        /* galactic breweries: far, small, patient */
        for (let i = 0, n = many(B.galacticBrewery, 7); i < n; i++) {
            const x = lerp(sx0, sx1, 0.06 + 0.88 * h(i, 31)), y = lerp(sy0, sy1, 0.5 + 0.44 * (h(i, 32) > 0.5 ? 1 : -1) * (0.45 + 0.5 * h(i, 33)));
            const s = R * (0.24 + 0.3 * h(i, 34));
            put(true, x, y, s, t * 0.02 * (h(i, 35) > 0.5 ? 1 : -1) + h(i, 36) * TAU, S.galaxy, 0.8, 0.86, 1.1, 0.42, 1);
        }

        /* pulsar engines: lighthouses */
        for (let i = 0, n = many(B.pulsarEngine, 9); i < n; i++) {
            const side = i % 2 ? 1 : -1;
            const x = cx + side * R * (3.6 + 2.6 * h(i, 41)), y = cy + R * (h(i, 42) - 0.5) * 5.2;
            if (x < sx0 + 20 || x > sx1 - 20) continue;
            const spin = t * (2.2 + 4.5 * h(i, 43)) + h(i, 44) * TAU;
            const flash = 0.55 + 0.45 * Math.pow(Math.abs(Math.cos(spin)), 6);
            put(true, x, y, R * (0.5 + 0.35 * h(i, 45)), spin, S.pulsar, 0.7, 0.86, 1.2, flash, 1);
        }

        /* nebula farms: lit plots out in the gas, a harvester working each one */
        for (let i = 0, n = many(B.nebulaFarm, 26); i < n; i++) {
            const a = h(i, 51) * TAU, d = R * (3.0 + 2.9 * h(i, 52));
            const px = clamp(cx + Math.cos(a) * d * 1.35, sx0 + 30, sx1 - 30), py = clamp(cy + Math.sin(a) * d * 0.8, sy0 + 50, sy1 - 30);
            const ang = h(i, 53) * 0.8 - 0.4, ca = Math.cos(ang), sa = Math.sin(ang), step = R * 0.085;
            for (let k = 0; k < 6; k++) {
                const gx = ((k % 3) - 1) * step, gy = (Math.floor(k / 3) - 0.5) * step;
                const pulse = 0.55 + 0.45 * Math.sin(t * 1.3 + i * 1.7 + k);
                put(true, px + gx * ca - gy * sa, py + gx * sa + gy * ca, R * 0.045, 0, S.glow, 0.25, 1.0, 0.72, 0.55 * pulse, 1);
            }
            const sweep = Math.sin(t * 0.5 + i * 2.1) * step * 1.4;
            put(true, px + sweep * ca, py + sweep * sa, R * 0.05, t * 0.9 + i, S.drone, 0.7, 1.0, 0.9, 0.9, 0);
        }

        /* wormhole pipelines: two mouths and the traffic between them */
        for (let i = 0, n = many(B.wormholePipeline, 6); i < n; i++) {
            const a = h(i, 61) * TAU, d0 = R * (2.6 + 1.2 * h(i, 62)), d1 = R * (4.4 + 1.8 * h(i, 63));
            const ax = cx + Math.cos(a) * d0 * 1.2, ay = cy + Math.sin(a) * d0 * 0.72;
            const bx = clamp(cx + Math.cos(a + 0.7) * d1 * 1.25, sx0 + 20, sx1 - 20), by = clamp(cy + Math.sin(a + 0.7) * d1 * 0.75, sy0 + 40, sy1 - 20);
            const rs = R * 0.13;
            put(true, ax, ay, rs, 0, S.ring, 0.75, 0.55, 1.3, 0.95, 1);
            put(true, bx, by, rs, 0, S.ring, 0.45, 0.95, 1.3, 0.95, 1);
            for (let k = 0; k < 5; k++) {
                const s = (t * 0.22 + k / 5 + h(i, 64)) % 1, e = Math.sin(s * Math.PI);
                const mx = (ax + bx) / 2 + (ay - by) * 0.18, my = (ay + by) / 2 + (bx - ax) * 0.18;     /* a gentle arc */
                const x = (1 - s) * (1 - s) * ax + 2 * s * (1 - s) * mx + s * s * bx, y = (1 - s) * (1 - s) * ay + 2 * s * (1 - s) * my + s * s * by;
                put(true, x, y, R * 0.03, 0, S.glow, lerp(0.75, 0.45, s), lerp(0.55, 0.95, s), 1.3, e, 1);
            }
        }

        /* cosmic distilleries: stills with a purple plume ("purple and smells like ambition") */
        for (let i = 0, n = many(B.cosmicDistillery, 22); i < n; i++) {
            const lane = i % 2, r = 2.62 + 0.34 * lane + 0.1 * h(i, 71), speed = 0.045 / (1 + lane * 0.2);
            const a = (i / Math.max(n, 1)) * TAU + t * speed + lane * 0.4;
            const [x, y, d] = ring(a, r, 0.34, -0.42);
            const s = R * 0.16 * (1 + 0.16 * d);
            for (let k = 1; k <= 3; k++) {
                const [px, py] = ring(a - k * 0.05, r + k * 0.07, 0.34, -0.42);
                put(d < 0, px, py + k * R * 0.03, s * (0.55 + 0.3 * k), k + i, S.puff, 0.62, 0.3, 1.0, 0.5 / k, 1);
            }
            put(d < 0, x, y, s, 0.08 * Math.sin(t * 0.4 + i), S.still, 1.0, 0.5, 0.22, 1, 0);
        }

        /* observatories: dishes facing outward, now and then a scan beam */
        for (let i = 0, n = many(B.observatory, 36); i < n; i++) {
            const lane = i % 2, r = 1.98 + 0.26 * lane, a = (i / Math.max(n, 1)) * TAU + t * (0.075 - 0.02 * lane) + lane;
            const [x, y, d] = ring(a, r, 0.5, 0.25);
            const out = Math.atan2(y - cy, x - cx) - Math.PI / 2;
            const s = R * 0.1 * (1 + 0.16 * d);
            const scan = (t * 0.07 + h(i, 81)) % 1;
            if (scan < 0.07) {
                const len = R * (0.4 + 0.5 * h(i, 82)), e = Math.sin((scan / 0.07) * Math.PI);
                put(d < 0, x + Math.cos(out + Math.PI / 2) * len, y + Math.sin(out + Math.PI / 2) * len, len, out, S.streak, 0.5, 1.2, 1.6, 0.8 * e, 1);
            }
            put(d < 0, x, y, s, out, S.dish, 0.86, 0.93, 1.05, 1, 0);
        }

        /* the Dyson swarm: slots on two shells, filled in a fixed order so the shell visibly completes */
        const slots = 520, filled = Math.min(Math.round(((B.dysonSwarm || 0) / 110) * slots), slots);
        const skip = q < 0.7 ? 2 : 1;
        for (let i = 0; i < filled; i += skip) {
            const shell = i % 3 === 0 ? 2.12 : 1.78;
            const band = Math.floor(h(i, 91) * 9), lat = (band - 4) * 0.19, lon = h(i, 92) * TAU + t * (0.1 + 0.02 * band) * (band % 2 ? 1 : -1);
            const x3 = Math.cos(lat) * Math.cos(lon), y3 = Math.sin(lat), z3 = Math.cos(lat) * Math.sin(lon);
            const ty = y3 * 0.86 - z3 * 0.5, tz = y3 * 0.5 + z3 * 0.86;                   /* tip the whole shell towards us */
            const x = cx + x3 * R * shell, y = cy + ty * R * shell;
            const overDisc = tz > 0 && Math.hypot(x - cx, y - cy) < R * 0.98;
            const s = R * 0.034 * (1 + 0.25 * tz);
            if (overDisc) put(false, x, y, s, lon, S.panel, 0.02, 0.012, 0.0, 0.92, 0);          /* a silhouette against the star */
            else {
                const glint = Math.pow(Math.max(0, Math.sin(lon * 2 + t * 0.9 + band)), 12);
                put(tz < 0, x, y, s, lon, S.panel, 1.0 + 3 * glint, 0.72 + 2.2 * glint, 0.38 + 1.2 * glint, tz < 0 ? 0.5 : 0.92, 0);
            }
        }

        /* star cursors: close in, pointing at the star, each darting down to tap it every ten seconds */
        for (let i = 0, n = many(B.starCursor, 90); i < n; i++) {
            const lane = i % 3, r0 = 1.3 + lane * 0.15;
            const a = (i / Math.max(n, 1)) * TAU * 3 + t * (0.42 - 0.07 * lane);
            const tap = (t * 0.1 + h(i, 101)) % 1, dart = tap < 0.035 ? Math.sin((tap / 0.035) * Math.PI) : 0;
            const [x, y, d] = ring(a, lerp(r0, 1.05, dart), 0.38, -0.18);
            const aim = Math.atan2(cy - y, cx - x) - Math.PI / 2;
            put(d < 0, x, y, R * 0.07 * (1 + 0.18 * d), aim, S.cursor, 1.25, 1.1, 0.8, 1, 0);
            if (dart > 0.6 && d > -0.2) put(false, lerp(x, cx, 0.06), lerp(y, cy, 0.06), R * 0.11 * dart, t * 3 + i, S.sparkle, 1.6, 1.3, 0.8, dart, 1);
        }

        /* your fleet, crossing the view now and then */
        for (let i = 0; i < Math.min(world.spacecraft || 0, 8); i++) {
            const period = 34 + i * 9, s = ((t + i * 13.7) % period) / 9;
            if (s > 1) continue;
            const dir = i % 2 ? 1 : -1, ang = (h(i, 111) - 0.5) * 0.5;
            const x0 = dir > 0 ? sx0 - 40 : sx1 + 40, x1 = dir > 0 ? sx1 + 40 : sx0 - 40;
            const yb = lerp(sy0 + 80, sy1 - 40, 0.2 + 0.7 * h(i, 112));
            const x = lerp(x0, x1, s), y = yb + (x - x0) * Math.tan(ang) * dir;
            const heading = Math.atan2(Math.tan(ang) * dir, dir) - Math.PI / 2;
            const sz = R * (0.09 + 0.012 * i);
            put(true, x - Math.cos(heading + Math.PI / 2) * sz * 2.4, y - Math.sin(heading + Math.PI / 2) * sz * 2.4, sz * 2.2, heading, S.streak, 0.5, 0.85, 1.3, 0.5, 1);
            put(true, x, y, sz, heading, S.ship, 1.0, 0.98, 0.94, 1, 0);
        }

        /* stardust on its way to the bar: the more you make, the busier the stream */
        const pps = world.pps || 0, motes = Math.round(clamp(Math.log10(1 + pps) * 5, 0, 44) * q);
        const tx = lerp(sx0, sx1, 0.5), ty = sy0 + 6;
        for (let i = 0; i < motes; i++) {
            const s = (t * (0.16 + 0.1 * h(i, 121)) + h(i, 122)) % 1;
            const a0 = -Math.PI / 2 + (h(i, 123) - 0.5) * 2.2;
            const x0 = cx + Math.cos(a0) * R, y0 = cy + Math.sin(a0) * R;
            const mx = x0 + (h(i, 124) - 0.5) * R * 2.4, my = lerp(y0, ty, 0.45);
            const x = (1 - s) * (1 - s) * x0 + 2 * s * (1 - s) * mx + s * s * tx, y = (1 - s) * (1 - s) * y0 + 2 * s * (1 - s) * my + s * s * ty;
            const fade = Math.sin(s * Math.PI), sz = R * (0.04 + 0.03 * h(i, 125));
            put(false, x, y, sz, 0, S.glow, 2.2, 1.5, 0.6, fade, 1);
            put(false, x, y, sz * 0.45, t * 2 + i, S.sparkle, 2.4, 1.9, 1.0, fade * 0.8, 1);
        }

        /* a universe ready to end: stars from all over slide towards the middle, winding as they go */
        if (infall > 0.01) {
            const reach = Math.hypot(sx1 - sx0, sy1 - sy0) * 0.62;
            for (let i = 0, n = Math.round(54 * q); i < n; i++) {
                const s = (t * (0.03 + 0.03 * h(i, 131)) + h(i, 132)) % 1, fall = s * s;            /* slow far out, quick at the end */
                const a = h(i, 133) * TAU + fall * 4.2, d = lerp(reach, R * 1.02, fall);
                const fade = Math.min(1, s * 6) * Math.min(1, (1 - s) * 9) * infall;
                const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * 0.86;
                put(s < 0.5, x, y, R * (0.06 + 0.05 * h(i, 134)), a, S.streak, 0.85, 0.8, 1.3, 0.5 * fade, 1);
                put(s < 0.5, x, y, R * (0.022 + 0.02 * h(i, 134)), 0, S.glow, 1.6, 1.5, 1.9, fade, 1);
            }
        }

        /* sparks thrown off by taps */
        for (const p of sparks) {
            const k = p.life / p.span;
            put(false, p.x, p.y, p.size * (0.4 + 0.6 * k), p.rot, p.star ? S.sparkle : S.glow, 1.7, 1.15 + 0.3 * k, 0.5 * k + 0.25, k, 1);
        }
    }

    return {
        setWorld(w) { world = w; },
        setCollapse(c) { collapse = c; },
        setInfall(v) { infall = v; },
        /** a burst at canvas point (u, v); amount ~ how big the tap was (0..1) */
        spark(u, v, amount = 0.3) {
            const n = Math.round(6 + amount * 16);
            for (let i = 0; i < n && sparks.length < 260; i++) {
                const a = Math.random() * TAU, sp = 60 + Math.random() * 240 * (0.5 + amount);
                sparks.push({ u, v, x: 0, y: 0, fresh: true, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + 40, life: 0, span: 0.45 + Math.random() * 0.55, size: 3 + Math.random() * 7 * (0.6 + amount), rot: Math.random() * TAU, star: Math.random() < 0.3 });
            }
        },
        update(dt, view, star) {
            const scale = view.h / 768;
            for (let i = sparks.length - 1; i >= 0; i--) {
                const p = sparks[i];
                if (p.fresh) { p.x = p.u * view.w; p.y = p.v * view.h; p.life = p.span; p.fresh = false; p.size *= scale; p.vx *= scale; p.vy *= scale; }
                p.life -= dt;
                if (p.life <= 0) { sparks.splice(i, 1); continue; }
                p.x += p.vx * dt; p.y += p.vy * dt;
                p.vx *= Math.exp(-dt * 2.4); p.vy *= Math.exp(-dt * 2.4);
                p.rot += dt * 3;
            }
            build(view, star);
            gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
            if (back) gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, back * FLOATS);
            if (front) gl.bufferSubData(gl.ARRAY_BUFFER, (MAX - front) * FLOATS * 4, data, (MAX - front) * FLOATS, front * FLOATS);
        },
        /** side < 0: the far half (before the star is drawn); side > 0: the near half */
        render(view, star, side) {
            const count = side < 0 ? back : front;
            if (!count) return;
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            prog.use().set({ uAtlas: atlas, uRes: [view.w, view.h] });
            gl.bindVertexArray(vao);
            gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
            /* WebGL2 has no base instance, so the near half is reached by moving the attribute offsets */
            const first = side < 0 ? 0 : MAX - front;
            for (const [loc, n, off] of [[0, 4, 0], [1, 4, 16], [2, 2, 32]]) gl.vertexAttribPointer(loc, n, gl.FLOAT, false, FLOATS * 4, off + first * FLOATS * 4);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
        },
    };
}
