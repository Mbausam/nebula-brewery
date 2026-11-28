/**
 * Nebula Brewery — the places you can go
 * Turns a zone id into a scene the renderer can show. Worlds share the planet renderer;
 * the stranger destinations (the belt, a comet, the black hole, a galaxy, the edge, the void)
 * each bring their own.
 */

import { PLACES } from './places.js';
import { createPlanetRenderer } from './planet.js';

/* TRAPPIST-1's seven planets: orbital periods in days (they sit in a chain of resonances) and relative sizes */
const SEVEN = [[1.51, 1.12], [2.42, 1.1], [4.05, 0.79], [6.1, 0.92], [9.21, 1.05], [12.35, 1.13], [18.77, 0.76]];
const SEVEN_TINT = [[1.0, 0.42, 0.2], [0.92, 0.88, 0.82], [0.5, 0.75, 0.7], [0.3, 0.75, 0.8], [0.8, 0.9, 1.0], [0.5, 0.62, 0.86], [0.4, 0.44, 0.56]];

/* The asteroid belt is mostly empty space; this is the crowded version everybody imagines, with Ceres
   (round, because it is big enough) in the middle of it and 16 Psyche glinting like the metal it is. */
const h = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
const ROCKS = Array.from({ length: 34 }, (_, i) => {
    const big = h(i, 1) > 0.86, size = big ? 0.03 + 0.03 * h(i, 2) : 0.004 + 0.016 * h(i, 2) * h(i, 3);
    const shade = 0.075 + 0.12 * h(i, 4), stony = h(i, 9) < 0.35;     /* most of the belt is as dark as coal; some of it is stone */
    return {
        x: (h(i, 5) - 0.5) * 2.2, y: (h(i, 6) - 0.5) * 1.1, size, drift: (0.004 + size * 0.5) * (0.6 + 0.8 * h(i, 7)),
        tint: i === 3 ? [0.46, 0.41, 0.33] : stony ? [shade * 1.5, shade * 1.22, shade * 0.95] : [shade, shade, shade * 1.04], phase: h(i, 8) * 40,
    };
});
const BELT = { kind: 'world', world: 'ceres', at: [0.34, -0.04, 0.17], sun: [0.86, 0.36, 0.36], spin: 0.3, lumpy: 1, belt: true };

export function createPlaces(gfx) {
    const planets = createPlanetRenderer(gfx);
    const cache = {}, special = {};

    /** let a specialised scene (black hole, galaxy…) register itself for a kind */
    function register(kind, factory) { special[kind] = factory; }

    function worldScene(id, cfg) {
        const place = Object.assign({}, cfg);
        return {
            id,
            resize(g, view) { planets.resize(view); },
            update(dt, view) {
                if (cfg.orrery) {
                    /* a clockwork: 3 seconds of ours to one day of theirs, orbits seen nearly edge-on */
                    const [sx, sy] = cfg.star.at, t = view.t / 3;
                    place.bodies = SEVEN.map(([period, size], i) => {
                        const a = (t / period) * Math.PI * 2 + i * 1.7, r = 0.16 + 0.062 * i;
                        return { at: [sx + Math.cos(a) * r, sy + Math.sin(a) * r * 0.2, 0.011 * size * (1 + 0.25 * Math.sin(a))], tint: SEVEN_TINT[i], depth: 0.3, phase: i };
                    });
                }
                if (cfg.belt) {
                    place.bodies = ROCKS.map((r, i) => {
                        const x = ((((r.x - view.t * r.drift) % 2.2) + 2.2 + 1.1) % 2.2) - 1.1;
                        return { at: [x, r.y + 0.01 * Math.sin(view.t * 0.2 + i), r.size], tint: r.tint, phase: r.phase + view.t * 0.4 * (i % 2 ? 1 : -1), depth: 0.3 + r.size * 14 };
                    });
                }
                if (cfg.flare) {
                    /* red dwarfs flare: now and then the whole star jumps in brightness for a moment */
                    const cycle = (view.t * 0.13) % 1, burst = cycle < 0.05 ? Math.sin((cycle / 0.05) * Math.PI) : 0;
                    place.star = Object.assign({}, cfg.star, { power: cfg.star.power * (1 + 1.6 * burst * burst) });
                }
            },
            render(g, view) {
                const nudge = view.reducedMotion ? [0, 0] : [(view.pointer.u - 0.5) * -0.02, (view.pointer.v - 0.5) * -0.02];
                planets.draw(view, place, nudge);
                return { strength: 0.5, threshold: 1.0, knee: 0.6, exposure: 1.0, vignette: 0.55, grain: 0.03 };
            },
        };
    }

    function get(id) {
        if (cache[id]) return cache[id];
        const p = PLACES[id];
        const cfg = p ? p.scene : { kind: 'void' };
        let scene;
        if (cfg.kind === 'world') scene = worldScene(id, cfg);
        else if (cfg.kind === 'belt') scene = worldScene(id, BELT);
        else if (special[cfg.kind]) scene = special[cfg.kind](gfx, { planets, id });
        else {
            /* nothing built for this yet: an empty sky */
            scene = {
                id,
                resize(g, view) { planets.resize(view); },
                render(g, view) { planets.draw(view, { world: 'mirror', at: [0, 0, 0] }); return { strength: 0.4, vignette: 0.6 }; },
            };
        }
        return (cache[id] = scene);
    }

    return { get, register, planets };
}
