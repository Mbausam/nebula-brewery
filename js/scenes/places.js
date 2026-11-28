/**
 * Nebula Brewery — where things are
 * For every zone: how far it really is, and how its scene is staged.
 * Distances are from Earth (or the Sun where that is the usual way to say it); they drive the
 * star chart, which is a logarithmic ruler from low orbit to the edge of the observable universe.
 *
 * Staging notes: positions are in screen heights from the middle of the view, x to the right.
 * The words sit on the left, so the subject sits right of centre.
 */

const KM_PER_LY = 9.4607e12;
const RED = [1.0, 0.23, 0.065];             /* TRAPPIST-1: an ultra-cool dwarf, about 2,500 K */
const RED_LIGHT = [1.0, 0.52, 0.34];

/* each TRAPPIST world looks back at its star: the closer in, the bigger it hangs in the sky */
const trappist = (world, at, starSize, sun, extra = {}) => Object.assign({
    kind: 'world', world, at, sun, sunColor: RED_LIGHT,
    star: { at: [-0.5, 0.24, starSize], color: RED, power: 1.55 },
}, extra);

export const PLACES = {
    earthOrbit: {
        km: 408, far: '408 km up', light: 'light takes 1.4 milliseconds',
        scene: { kind: 'world', world: 'earth', at: [0.12, -1.34, 1.22], sun: [0.72, 0.5, 0.45], tilt: 0.25, nod: -0.62, spin: 2.2 },
    },
    moon: {
        km: 384400, far: '384,400 km', light: 'light takes 1.3 seconds',
        scene: { kind: 'world', world: 'moon', at: [0.24, -0.03, 0.34], sun: [0.86, 0.22, 0.34], spin: 0.4, bodies: [{ at: [-0.56, 0.3, 0.04], tint: [0.22, 0.42, 0.95], depth: 0.1 }] },
    },
    mars: {
        km: 2.25e8, far: '225 million km, on average', light: 'light takes 12 minutes',
        scene: { kind: 'world', world: 'mars', at: [0.24, 0.0, 0.36], sun: [0.52, 0.3, 0.8], tilt: 0.3, nod: 0.12, spin: -0.3, bodies: [{ at: [-0.36, 0.24, 0.011], tint: [0.5, 0.45, 0.4], depth: 0.8 }, { at: [0.72, -0.22, 0.007], tint: [0.5, 0.46, 0.42], depth: 0.6 }] },
    },
    asteroidBelt: {
        km: 4.14e8, far: '2.8 times as far from the Sun as Earth is', light: 'light takes 23 minutes',
        scene: { kind: 'belt' },
    },
    jupiter: {
        km: 7.78e8, far: '778 million km', light: 'light takes 43 minutes',
        scene: { kind: 'world', world: 'jupiter', at: [0.3, -0.02, 0.43], sun: [0.5, 0.22, 0.84], tilt: 0.05, nod: 0.06, spin: -0.55, bodies: [{ at: [-0.3, 0.1, 0.014], tint: [0.95, 0.8, 0.4], depth: 0.7 }, { at: [0.83, -0.07, 0.011], tint: [0.9, 0.9, 0.88], depth: 0.6 }] },
    },
    saturn: {
        km: 1.43e9, far: '1.4 billion km', light: 'light takes 80 minutes',
        scene: { kind: 'world', world: 'saturn', at: [0.26, 0.0, 0.2], sun: [0.62, 0.3, 0.72], tilt: 0.22, nod: 0.36, bodies: [{ at: [-0.42, -0.2, 0.012], tint: [0.9, 0.7, 0.4], depth: 0.6 }] },
    },
    pluto: {
        km: 5.9e9, far: '5.9 billion km', light: 'light takes 5.5 hours',
        scene: { kind: 'world', world: 'pluto', at: [0.2, -0.02, 0.3], sun: [0.5, 0.25, 0.83], bodies: [{ at: [0.74, 0.24, 0.14], tint: [0.5, 0.47, 0.45], depth: 0.7 }], star: { at: [-0.62, 0.38, 0.003], color: [1.0, 0.96, 0.88], power: 40 } },
    },
    oortCloud: {
        km: 1.0 * KM_PER_LY, far: 'out to 3.2 light-years', light: 'light takes years',
        scene: { kind: 'comet' },
    },
    proximaCentauri: {
        km: 4.24 * KM_PER_LY, far: '4.24 light-years', light: 'the nearest star there is',
        scene: { kind: 'world', world: 'ember', at: [0.36, -0.17, 0.075], sun: [-0.5, 0.3, -0.35], sunColor: [1.0, 0.45, 0.28], star: { at: [0.1, 0.07, 0.3], color: [1.0, 0.22, 0.06], power: 1.25 }, flare: true },
    },
    trappist1: {
        km: 39.5 * KM_PER_LY, far: '39 light-years', light: 'seven worlds round one small star',
        scene: { kind: 'world', world: 'mirror', at: [0, 0, 0], sun: [0, 0, 1], star: { at: [0.2, 0.0, 0.07], color: RED, power: 1.5 }, orrery: true, bodyGlow: 1 },
    },
    trappist1b: { km: 39.5 * KM_PER_LY, far: '39 light-years', light: 'a year lasts 1.5 days', scene: trappist('furnace', [0.4, -0.5, 0.6], 0.3, [-0.62, 0.6, 0.12], { star: { at: [-0.3, 0.2, 0.3], color: RED, power: 1.15 } }) },
    trappist1c: { km: 39.5 * KM_PER_LY, far: '39 light-years', light: 'a year lasts 2.4 days', scene: trappist('mirror', [0.3, -0.08, 0.34], 0.19, [-0.72, 0.3, 0.42]) },
    trappist1d: { km: 39.5 * KM_PER_LY, far: '39 light-years', light: 'a year lasts 4 days', scene: trappist('whisper', [0.28, -0.05, 0.36], 0.14, [-0.8, 0.12, 0.5]) },
    trappist1e: { km: 39.5 * KM_PER_LY, far: '39 light-years', light: 'a year lasts 6.1 days', scene: trappist('hope', [0.27, -0.06, 0.38], 0.105, [-0.62, 0.3, 0.7]) },
    trappist1f: { km: 39.5 * KM_PER_LY, far: '39 light-years', light: 'a year lasts 9.2 days', scene: trappist('iceKeeper', [0.28, -0.05, 0.36], 0.082, [-0.66, 0.3, 0.62]) },
    trappist1g: {
        km: 39.5 * KM_PER_LY, far: '39 light-years', light: 'a year lasts 12.4 days',
        scene: trappist('sentinel', [0.32, -0.1, 0.44], 0.068, [-0.68, 0.32, 0.6], {
            /* the other worlds crossing the face of their star: "nature's orrery" */
            bodies: [-0.048, -0.03, -0.012, 0.008, 0.03, 0.05].map((dx, i) => ({ at: [-0.5 + dx, 0.24 + (i % 2 ? 0.006 : -0.004), 0.004 + 0.0012 * (i % 3)], tint: [0.02, 0.01, 0.01], depth: 0.2 })),
        }),
    },
    trappist1h: { km: 39.5 * KM_PER_LY, far: '39 light-years', light: 'a year lasts 18.8 days', scene: trappist('quiet', [0.26, -0.1, 0.37], 0.045, [-0.7, 0.34, 0.55], { sunColor: [0.75, 0.36, 0.24] }) },
    galacticCore: {
        km: 26000 * KM_PER_LY, far: '26,000 light-years', light: 'the middle of the Milky Way',
        scene: { kind: 'core' },
    },
    andromeda: {
        km: 2.537e6 * KM_PER_LY, far: '2.5 million light-years', light: 'another galaxy',
        scene: { kind: 'galaxy' },
    },
    universeEdge: {
        km: 4.65e10 * KM_PER_LY, far: '46.5 billion light-years', light: 'as far as light has had time to come',
        scene: { kind: 'edge' },
    },
    theVoid: {
        km: 7e8 * KM_PER_LY, far: 'between things', light: '',
        scene: { kind: 'void' },
    },
};

/** "384,400 km" for near things, light-years beyond that */
export function distanceLabel(id) {
    return PLACES[id] ? PLACES[id].far : '';
}
/** position on the chart's logarithmic ruler, in decades of kilometres */
export function decades(id) {
    return PLACES[id] ? Math.log10(PLACES[id].km) : 0;
}
export const RULER = [
    [3, '1,000 km'], [Math.log10(299792), '1 light-second'], [Math.log10(1.496e8), 'Earth–Sun'], [Math.log10(1.079e9), '1 light-hour'],
    [Math.log10(KM_PER_LY), '1 light-year'], [Math.log10(1e3 * KM_PER_LY), '1,000 light-years'], [Math.log10(1e6 * KM_PER_LY), '1 million'], [Math.log10(1e9 * KM_PER_LY), '1 billion'],
];
