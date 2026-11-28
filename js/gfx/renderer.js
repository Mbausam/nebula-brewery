/**
 * Nebula Brewery — Renderer
 * Owns the canvas behind the interface. Runs one scene at a time (the view from the bar,
 * or a place you have travelled to), cross-fades between them, and keeps the frame rate up
 * by trading resolution when the machine is struggling.
 *
 * A scene is an object:  { enter?(gfx), resize?(gfx), update?(dt, view), render(gfx, view) → postOptions }
 * render() draws into gfx.post.scene (linear HDR); the renderer blooms and presents it.
 */

import { createGfx, clamp, lerp } from './gl.js';

const params = new URLSearchParams(location.search);
export const CAPTURE = params.has('capture');     // frame-stepped, for recording tools

export function createRenderer(canvas) {
    const gfx = createGfx(canvas);
    if (!gfx) return null;
    const gl = gfx.gl;

    /* what scenes get to know about the world outside them */
    const view = {
        w: 2, h: 2, aspect: 1, t: 0, dt: 0, frame: 0,
        /* the part of the canvas not covered by panels, in 0..1 canvas coordinates (y up) */
        stage: { x0: 0, y0: 0, x1: 1, y1: 1, cx: 0.5, cy: 0.5 },
        pointer: { u: 0.5, v: 0.5, inside: false, down: false },
        quality: 1,                  // 0..1: scenes may thin out particles with it
        reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    };

    /* ── resolution ───────────────────────────────────────── */
    const prCap = Math.min(window.devicePixelRatio || 1, 1.5), prMin = Math.min(0.55, prCap);
    let pr = CAPTURE ? 1 : prCap;
    let scene = null, pending = null, fade = 1, fadeDir = 0, onMid = null;

    function fit(force) {
        const cw = Math.max(1, canvas.clientWidth || window.innerWidth), ch = Math.max(1, canvas.clientHeight || window.innerHeight);
        const w = Math.max(2, Math.round(cw * pr)), h = Math.max(2, Math.round(ch * pr));
        if (!force && w === gfx.w && h === gfx.h) return;
        canvas.width = w;
        canvas.height = h;
        gfx.w = view.w = w;
        gfx.h = view.h = h;
        view.aspect = w / h;
        view.cw = cw;
        view.ch = ch;
        gfx.post.resize(w, h);
        if (scene && scene.resize) scene.resize(gfx, view);
        settle = 20;
    }

    /* ── frame-rate governor (see Afterimage's lab.js for the long explanation) ── */
    let acc = 0, cnt = 0, slow = 0, fast = 0, settle = 30, backoff = 8000, holdUntil = 0, ema = 16.7;
    let target = 16.67, lastGood = pr, raisedAt = -1e9, gpuMs = 0, qOpen = null, qWait = null;
    const tq = CAPTURE ? null : gfx.timer;

    function gpuBegin() {
        if (!tq) return;
        if (qWait && gl.getQueryParameter(qWait, gl.QUERY_RESULT_AVAILABLE)) {
            if (!gl.getParameter(tq.GPU_DISJOINT_EXT)) {
                const ms = gl.getQueryParameter(qWait, gl.QUERY_RESULT) / 1e6;
                gpuMs = gpuMs ? gpuMs + (ms - gpuMs) * 0.12 : ms;
            }
            gl.deleteQuery(qWait);
            qWait = null;
        }
        if (!qWait) {
            qOpen = gl.createQuery();
            gl.beginQuery(tq.TIME_ELAPSED_EXT, qOpen);
        }
    }
    function gpuEnd() {
        if (!qOpen) return;
        gl.endQuery(tq.TIME_ELAPSED_EXT);
        qWait = qOpen;
        qOpen = null;
    }
    function setPr(v) {
        pr = clamp(v, prMin, prCap);
        view.quality = clamp((pr - prMin) / Math.max(prCap - prMin, 1e-3), 0, 1) * 0.6 + 0.4;
        fit();
    }
    function govern(ms) {
        ema += (ms - ema) * 0.08;
        if (CAPTURE || ms > 250) return;
        if (settle > 0) { settle--; return; }
        const now = performance.now();
        const probation = now - raisedAt < 5000 && lastGood < pr;
        acc += ms;
        if (++cnt < (probation ? 14 : 30)) return;
        const avg = acc / cnt;
        acc = 0; cnt = 0;
        if (avg > target * 1.13) {
            fast = 0;
            if ((probation || ++slow >= 2) && pr > prMin + 1e-3) {
                slow = 0;
                if (probation) backoff = Math.min(backoff * 2, 120000);
                holdUntil = now + backoff;
                raisedAt = -1e9;
                gpuMs = 0;
                setPr(probation ? lastGood : pr * (avg > target * 1.8 ? 0.72 : 0.86));
            }
        } else if (avg < target * 1.05) {
            slow = 0;
            const room = !tq || (gpuMs > 0 && gpuMs * 1.22 < target * 0.68);
            if (++fast >= 6 && pr < prCap - 1e-3 && now > holdUntil && room) {
                fast = 0;
                lastGood = pr;
                raisedAt = now;
                gpuMs = 0;
                setPr(pr * 1.08);
            }
        } else {
            slow = 0;
            fast = 0;
        }
    }

    /* ── pointer (canvas space, y up) ─────────────────────── */
    const P = view.pointer;
    function track(e) {
        const r = canvas.getBoundingClientRect();
        P.u = (e.clientX - r.left) / r.width;
        P.v = 1 - (e.clientY - r.top) / r.height;
        P.inside = true;
    }
    window.addEventListener('pointermove', track, { passive: true });
    window.addEventListener('pointerdown', (e) => { track(e); P.down = true; }, { passive: true });
    window.addEventListener('pointerup', () => { P.down = false; }, { passive: true });
    document.addEventListener('pointerleave', () => { P.inside = false; });

    /* ── scenes ───────────────────────────────────────────── */
    function show(next) {
        scene = next;
        if (scene.enter) scene.enter(gfx, view);
        if (scene.resize) scene.resize(gfx, view);
    }

    const api = {
        gfx, view,
        get scene() { return scene; },
        /** switch scene through a dip to black; `mid` runs while the screen is dark */
        go(next, mid) {
            if (!scene) { show(next); if (mid) mid(); return; }
            pending = next;
            onMid = mid || null;
            fadeDir = -1;
        },
        /** set the free area of the screen (CSS pixels from each edge) so scenes can compose around the panels */
        setStage({ left = 0, right = 0, top = 0, bottom = 0 }) {
            const cw = view.cw || window.innerWidth, ch = view.ch || window.innerHeight;
            const s = view.stage;
            s.x0 = left / cw; s.x1 = 1 - right / cw;
            s.y0 = bottom / ch; s.y1 = 1 - top / ch;
            s.cx = (s.x0 + s.x1) / 2; s.cy = (s.y0 + s.y1) / 2;
        },
        stats: () => ({ fps: Math.round(10000 / ema) / 10, ms: Math.round(ema * 100) / 100, gpuMs: Math.round(gpuMs * 100) / 100, pr: Math.round(pr * 100) / 100, w: gfx.w, h: gfx.h, frame: view.frame }),
        /** one frame. Called from the game's animation loop (or stepped by the capture tools). */
        frame(now, forcedDt) {
            const ms = last ? now - last : 16.7;
            last = now;
            if (document.hidden && !CAPTURE) return;
            if (forcedDt == null) govern(ms);
            const dt = forcedDt != null ? forcedDt : Math.min(ms / 1000, 0.05);
            view.dt = dt;
            view.t += dt;
            view.frame++;
            gfx.time = view.t;

            if (fadeDir) {
                fade = clamp(fade + fadeDir * dt * 2.6, 0, 1);
                if (fade <= 0 && fadeDir < 0) {
                    show(pending);
                    pending = null;
                    if (onMid) onMid();
                    fadeDir = 1;
                } else if (fade >= 1 && fadeDir > 0) fadeDir = 0;
            }
            if (!scene) return;

            gpuBegin();
            if (scene.update) scene.update(dt, view);
            const opts = scene.render(gfx, view) || {};
            const ease = fade * fade * (3 - 2 * fade);
            gfx.post.render(Object.assign({}, opts, { fade: (opts.fade == null ? 1 : opts.fade) * ease }));
            gpuEnd();
        },
    };

    let last = 0, resizeTimer = 0;
    window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => fit(), 80); });
    fit(true);

    /* learn the display's refresh interval from a few empty frames, so 48 Hz panels are not mistaken for slowness */
    if (!CAPTURE) {
        const stamps = [];
        const probe = (now) => {
            stamps.push(now);
            if (stamps.length < 10) return requestAnimationFrame(probe);
            const gaps = stamps.slice(1).map((x, i) => x - stamps[i]).sort((a, b) => a - b);
            target = clamp(gaps[gaps.length >> 1], 16.67, 34);
        };
        requestAnimationFrame(probe);
    }
    return api;
}

export { clamp, lerp };
