/**
 * Nebula Brewery — WebGL2 toolkit
 * Small helpers shared by every scene: shader programs with self-describing uniforms,
 * render targets, a bloom/finishing chain, and GLSL building blocks.
 *
 * Rules learned the hard way on integrated graphics (Direct3D via ANGLE):
 *   · sample with textureLod(…, 0.0) inside loops and branches, never texture();
 *   · no loop whose exit depends on a texture read around a function that returns early;
 *   · Direct3D runs both sides of every branch, so an expensive "if" costs every pixel:
 *     draw each expensive thing on its own small quad instead.
 * And two for other people's phones, where undefined behaviour really is undefined:
 *   · smoothstep(a, b, x) needs a < b: write 1.0 - smoothstep(b, a, x) for a falling edge;
 *   · pow(x, y) needs x >= 0: use sq(x) for squares of signed values.
 */

export const GLSL = {
    HEAD: '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\nfloat sq(float x) { return x * x; }\n',

    /* one oversized triangle covering the viewport; vUv runs 0..1 */
    VERT: `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`,

    HASH: `
uint pcg(uint v) {
  uint s = v * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
float hash21(vec2 p) { ivec2 q = ivec2(floor(p)); return float(pcg(uint(q.x) + pcg(uint(q.y)))) * (1.0 / 4294967296.0); }
vec2 hash22(vec2 p) { ivec2 q = ivec2(floor(p)); uint h = pcg(uint(q.x) + pcg(uint(q.y))); return vec2(float(h), float(pcg(h))) * (1.0 / 4294967296.0); }
vec3 hash23(vec2 p) { ivec2 q = ivec2(floor(p)); uint h = pcg(uint(q.x) + pcg(uint(q.y))); uint h2 = pcg(h); return vec3(float(h), float(h2), float(pcg(h2))) * (1.0 / 4294967296.0); }
float hash31(vec3 p) { ivec3 q = ivec3(floor(p)); return float(pcg(uint(q.x) + pcg(uint(q.y) + pcg(uint(q.z))))) * (1.0 / 4294967296.0); }
`,

    /* smooth value noise read from a 256² random texture: one fetch instead of four hashes.
       Declare `uniform sampler2D uNoise;` by including this chunk, and bind gfx.noise to it. */
    TNOISE: `
uniform sampler2D uNoise;
float tnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return textureLod(uNoise, (i + f + 0.5) / 256.0, 0.0).r;
}
vec2 tnoise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return textureLod(uNoise, (i + f + 0.5) / 256.0, 0.0).rg;
}
/* 3D value noise from the same texture: two slices of the 2D lookup, offset per layer */
float tnoise3(vec3 p) {
  float iz = floor(p.z), fz = fract(p.z);
  fz = fz * fz * (3.0 - 2.0 * fz);
  vec2 o = vec2(37.0, 17.0) * iz;
  vec2 i = floor(p.xy), f = fract(p.xy);
  f = f * f * (3.0 - 2.0 * f);
  vec2 uv = i + f + 0.5;
  float a = textureLod(uNoise, (uv + o) / 256.0, 0.0).r;
  float b = textureLod(uNoise, (uv + o + vec2(37.0, 17.0)) / 256.0, 0.0).r;
  return mix(a, b, fz);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 5; i++) { s += a * tnoise(p); p = p * 2.03 + 17.3; a *= 0.5; }
  return s;
}
float fbm3(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * tnoise3(p); p = p * 2.02 + 11.7; a *= 0.5; }
  return s;
}
`,

    /* filmic tone curve, gamma, and a pinch of dither so dark gradients never band */
    FINISH: `
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
vec3 toScreen(vec3 linearColor, vec2 fragCoord, float t) {
  vec3 c = pow(max(linearColor, 0.0), vec3(1.0 / 2.2));
  ivec2 q = ivec2(fragCoord);
  uint h = pcg(uint(q.x) + pcg(uint(q.y) + pcg(uint(int(t * 60.0)))));
  return c + (float(h) * (1.0 / 4294967296.0) - 0.5) * (1.5 / 255.0);
}
`,
};

/** '#rrggbb' in sRGB → linear-light [r, g, b] */
export function srgb(hex) {
    const n = parseInt(hex.replace('#', ''), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.pow(c / 255, 2.2));
}

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const TAU = Math.PI * 2;

/** small deterministic random generator (mulberry32) */
export function rng(seed) {
    let a = seed >>> 0;
    return function () {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function compile(gl, type, src, label) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s) || 'unknown error';
        const m = /ERROR: \d+:(\d+)/.exec(log);
        let around = '';
        if (m) {
            const n = +m[1], lines = src.split('\n');
            around = lines.slice(Math.max(0, n - 3), n + 2).map((l, i) => `${Math.max(1, n - 2) + i}: ${l}`).join('\n');
        }
        throw new Error(`Shader "${label}" failed to compile.\n${log}\n${around}`);
    }
    return s;
}

const FORMATS = (gl) => ({
    rgba8: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE],
    rgba16f: [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT],
    rg16f: [gl.RG16F, gl.RG, gl.HALF_FLOAT],
    r16f: [gl.R16F, gl.RED, gl.HALF_FLOAT],
    rgba32f: [gl.RGBA32F, gl.RGBA, gl.FLOAT],
    rg32f: [gl.RG32F, gl.RG, gl.FLOAT],
});

/**
 * Wrap a canvas in a WebGL2 context plus helpers. Returns null if WebGL2 or float targets are missing.
 */
export function createGfx(canvas) {
    const gl = canvas.getContext('webgl2', {
        alpha: false, antialias: false, depth: false, stencil: false,
        powerPreference: 'high-performance', preserveDrawingBuffer: false,
    });
    /* everything is drawn into half-float targets; either extension makes those renderable */
    if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) return null;
    const floatLinear = !!gl.getExtension('OES_texture_float_linear');
    const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');

    const vao = gl.createVertexArray();
    const gfx = { gl, canvas, floatLinear, timer, w: 2, h: 2, time: 0 };

    gfx.bindEmpty = () => gl.bindVertexArray(vao);
    /** draw the fullscreen triangle with whatever program is bound */
    gfx.tri = () => { gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    gfx.screen = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, gfx.w, gfx.h); };

    /**
     * program(fragmentSource, vertexSource?, label?) → { use(), set({ uName: value }) }
     * Uniform types come from the shader; textures bind themselves to fixed units.
     */
    gfx.program = (fs, vs, label = 'shader') => {
        const prog = gl.createProgram();
        gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, vs || GLSL.VERT, label + '.vert'));
        gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, fs, label + '.frag'));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
            throw new Error(`Program "${label}" failed to link.\n${gl.getProgramInfoLog(prog) || '(no log: the GPU process may have rejected the shader)'}`);
        }
        const U = {};
        gl.useProgram(prog);
        let units = 0;
        const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < count; i++) {
            const info = gl.getActiveUniform(prog, i);
            const u = { loc: gl.getUniformLocation(prog, info.name), type: info.type, size: info.size };
            if (info.type === gl.SAMPLER_2D) {
                u.unit = units++;
                gl.uniform1i(u.loc, u.unit);
            }
            U[info.name.replace(/\[0\]$/, '')] = u;
        }
        const api = {
            prog,
            use() { gl.useProgram(prog); return api; },
            set(values) {
                for (const k in values) {
                    const u = U[k];
                    if (!u) continue;
                    const v = values[k];
                    switch (u.type) {
                        case gl.FLOAT: if (u.size > 1) gl.uniform1fv(u.loc, v); else gl.uniform1f(u.loc, v); break;
                        case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, v); break;
                        case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, v); break;
                        case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, v); break;
                        case gl.INT: case gl.BOOL: if (u.size > 1) gl.uniform1iv(u.loc, v); else gl.uniform1i(u.loc, v); break;
                        case gl.FLOAT_MAT2: gl.uniformMatrix2fv(u.loc, false, v); break;
                        case gl.FLOAT_MAT3: gl.uniformMatrix3fv(u.loc, false, v); break;
                        case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.loc, false, v); break;
                        case gl.SAMPLER_2D:
                            gl.activeTexture(gl.TEXTURE0 + u.unit);
                            gl.bindTexture(gl.TEXTURE_2D, v && v.tex ? v.tex : v);
                            break;
                    }
                }
                return api;
            },
        };
        return api;
    };

    /** target(w, h, { format, filter, wrap, data }) → { tex, fbo, w, h, texel, bind(), dispose() } */
    gfx.target = (w, h, opt) => {
        const o = Object.assign({ format: 'rgba16f', filter: 'linear', wrap: 'clamp', data: null }, opt);
        const [internal, format, type] = FORMATS(gl)[o.format];
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        const f = o.filter === 'nearest' ? gl.NEAREST : gl.LINEAR;
        const wr = o.wrap === 'repeat' ? gl.REPEAT : o.wrap === 'mirror' ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE;
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wr);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wr);
        gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, o.data);
        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        if (!o.data) {
            gl.viewport(0, 0, w, h);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
        }
        return {
            tex, fbo, w, h, texel: [1 / w, 1 / h],
            bind() { gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, w, h); },
            dispose() { gl.deleteTexture(tex); gl.deleteFramebuffer(fbo); },
        };
    };

    gfx.double = (w, h, opt) => {
        const d = {
            read: gfx.target(w, h, opt), write: gfx.target(w, h, opt), w, h, texel: [1 / w, 1 / h],
            swap() { const t = d.read; d.read = d.write; d.write = t; },
            dispose() { d.read.dispose(); d.write.dispose(); },
        };
        return d;
    };

    /** upload a 2D canvas (or image) as an sRGB-looking RGBA8 texture, flipped to GL orientation */
    gfx.textureFrom = (source, { filter = 'linear', mipmap = true } = {}) => {
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === 'nearest' ? gl.NEAREST : gl.LINEAR);
        if (mipmap) {
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        } else {
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        }
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return { tex, w: source.width, h: source.height };
    };

    /* a tileable sheet of random bytes: the source of all cheap noise */
    {
        const rnd = rng(20261128), bytes = new Uint8Array(256 * 256 * 4);
        for (let i = 0; i < bytes.length; i++) bytes[i] = rnd() * 256;
        gfx.noise = gfx.target(256, 256, { format: 'rgba8', wrap: 'repeat', data: bytes });
    }

    gfx.post = createPost(gfx);
    return gfx;
}

/* ── bloom + finishing pass ─────────────────────────────────────────── */

function createPost(gfx) {
    const gl = gfx.gl, H = GLSL.HEAD, levels = 5;
    const pre = gfx.program(H + `
uniform sampler2D uTex; uniform vec2 uTexel; uniform float uThreshold, uKnee;
in vec2 vUv; out vec4 o;
void main() {
  vec3 c = 0.25 * (texture(uTex, vUv + uTexel * vec2(-1, -1)).rgb + texture(uTex, vUv + uTexel * vec2(1, -1)).rgb
                 + texture(uTex, vUv + uTexel * vec2(-1, 1)).rgb + texture(uTex, vUv + uTexel * vec2(1, 1)).rgb);
  c = min(c, vec3(64.0));
  float br = max(c.r, max(c.g, c.b));
  float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  soft = soft * soft / (4.0 * uKnee + 1e-4);
  o = vec4(c * max(soft, br - uThreshold) / max(br, 1e-4), 1.0);
}`, null, 'bloom.pre');
    const down = gfx.program(H + `
uniform sampler2D uTex; uniform vec2 uTexel;
in vec2 vUv; out vec4 o;
void main() {
  vec3 s = texture(uTex, vUv).rgb * 4.0;
  s += texture(uTex, vUv + uTexel).rgb + texture(uTex, vUv - uTexel).rgb;
  s += texture(uTex, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture(uTex, vUv - vec2(uTexel.x, -uTexel.y)).rgb;
  o = vec4(s * 0.125, 1.0);
}`, null, 'bloom.down');
    const up = gfx.program(H + `
uniform sampler2D uTex; uniform vec2 uTexel;
in vec2 vUv; out vec4 o;
void main() {
  vec2 h = uTexel * 0.5;
  vec3 s = texture(uTex, vUv + vec2(-2.0 * h.x, 0)).rgb + texture(uTex, vUv + vec2(2.0 * h.x, 0)).rgb
         + texture(uTex, vUv + vec2(0, 2.0 * h.y)).rgb + texture(uTex, vUv + vec2(0, -2.0 * h.y)).rgb;
  s += 2.0 * (texture(uTex, vUv + vec2(-h.x, h.y)).rgb + texture(uTex, vUv + vec2(h.x, h.y)).rgb
            + texture(uTex, vUv + vec2(h.x, -h.y)).rgb + texture(uTex, vUv + vec2(-h.x, -h.y)).rgb);
  o = vec4(s / 12.0, 1.0);
}`, null, 'bloom.up');
    const comp = gfx.program(H + GLSL.HASH + GLSL.FINISH + `
uniform sampler2D uScene, uBloom;
uniform float uStrength, uExposure, uVignette, uGrain, uTime, uFade;
uniform vec3 uFlash;
in vec2 vUv; out vec4 o;
void main() {
  vec3 c = texture(uScene, vUv).rgb + texture(uBloom, vUv).rgb * uStrength;
  vec2 q = vUv - 0.5;
  c *= uExposure * (1.0 - uVignette * smoothstep(0.1, 0.95, dot(q, q) * 2.0));
  c = aces(c * uFade + uFlash);
  vec3 s = toScreen(c, gl_FragCoord.xy, uTime);
  s += (hash21(gl_FragCoord.xy + fract(uTime) * 311.0) - 0.5) * uGrain;
  o = vec4(s, 1.0);
}`, null, 'bloom.comp');

    const post = { scene: null, mips: [] };
    post.resize = (w, h) => {
        if (post.scene && post.scene.w === w && post.scene.h === h) return;
        if (post.scene) post.scene.dispose();
        post.mips.forEach((m) => m.dispose());
        post.scene = gfx.target(w, h, { format: 'rgba16f' });
        post.mips = [];
        let mw = w, mh = h;
        for (let i = 0; i < levels; i++) {
            mw = Math.max(2, mw >> 1);
            mh = Math.max(2, mh >> 1);
            post.mips.push(gfx.target(mw, mh, { format: 'rgba16f' }));
        }
    };
    /** bloom the scene buffer and present it. fade: 0 = black, flash: additive white-out colour */
    post.render = (o) => {
        const s = Object.assign({ strength: 0.6, threshold: 0.8, knee: 0.5, exposure: 1, vignette: 0.35, grain: 0.03, fade: 1, flash: [0, 0, 0] }, o);
        const m = post.mips;
        gl.disable(gl.BLEND);
        m[0].bind();
        pre.use().set({ uTex: post.scene, uTexel: post.scene.texel, uThreshold: s.threshold, uKnee: s.knee });
        gfx.tri();
        down.use();
        for (let i = 1; i < m.length; i++) {
            m[i].bind();
            down.set({ uTex: m[i - 1], uTexel: m[i - 1].texel });
            gfx.tri();
        }
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        up.use();
        for (let i = m.length - 1; i > 0; i--) {
            m[i - 1].bind();
            up.set({ uTex: m[i], uTexel: m[i].texel });
            gfx.tri();
        }
        gl.disable(gl.BLEND);
        gfx.screen();
        comp.use().set({
            uScene: post.scene, uBloom: m[0], uStrength: s.strength, uExposure: s.exposure,
            uVignette: s.vignette, uGrain: s.grain, uTime: gfx.time, uFade: s.fade, uFlash: s.flash,
        });
        gfx.tri();
    };
    return post;
}
