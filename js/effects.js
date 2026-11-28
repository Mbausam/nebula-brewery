/**
 * Nebula Brewery — what everything does
 * The data files say what an upgrade, an ingredient, an achievement or a patron's gift is called
 * and how big it is. This is the one place that says what that means: which number it changes,
 * and how it combines with the others. The engine asks here. So does the interface, for the line
 * that tells the player what a thing does, so the words and the arithmetic cannot drift apart.
 *
 * How production is put together (all of it is in collect() below):
 *
 *   each building's output  =  base × how many × its own multipliers
 *   all production          =  the sum of those
 *                              × (1 + the shares from upgrades)        shares add up within a group,
 *                              × (1 + the shares from technology)      then the groups multiply
 *                              × (1 + the shares from places × the boost to places)
 *                              × every multiplier (achievements, patrons' gifts, Cosmic Memory)
 */

import { CLICK_UPGRADES, BUILDING_UPGRADES, GLOBAL_UPGRADES, SPACE_TECH_UPGRADES } from './data/upgrades.js';
import { ZONES } from './data/zones.js';
import { ACHIEVEMENTS } from './data/achievements.js';
import { getBuilding } from './data/buildings.js';

export const MEMORY_BONUS = 0.10;       // each Cosmic Memory: +10% to production and to taps
export const CURSOR_TAPS = 0.1;         // taps a second from one Star Cursor, before technology

/**
 * What each effect written in the data means, by where it is written ('upgrade', 'ingredient',
 * 'achievement', 'gift') and what it is called there. Each entry turns the data's own record into
 * one of a handful of kinds the engine counts:
 *
 *   share     { group, amount }      adds to a group's share of production (+10% is amount 0.1)
 *   multiply  { factor }             multiplies all production
 *   building  { building, factor }   multiplies one kind of building
 *   boost     { factor }             multiplies what places contribute
 *   tap       { factor }             multiplies what a tap is worth
 *   cursors   { factor }             multiplies how fast Star Cursors tap
 *   upgradeCost, shipCost { factor } multiply those prices
 *   tips      { factor }             multiplies what patrons leave
 *   awayRate  { factor }             multiplies what is earned while nobody is at the bar
 *   awayCap   { hours }              how many hours of an absence count (the longest on offer wins)
 *   opens     { what }               changes no number: it opens something (see the data that asks for it)
 */
const MEANING = {
    'upgrade:allProduction': (e) => ({ kind: 'share', group: 'upgrades', amount: e.value - 1 }),
    'upgrade:passiveProduction': (e) => ({ kind: 'share', group: 'technology', amount: e.value - 1 }),
    'upgrade:allZoneBonus': (e) => ({ kind: 'boost', factor: e.value }),
    'upgrade:buildingMultiplier': (e) => ({ kind: 'building', building: e.buildingId, factor: e.value }),
    'upgrade:passiveClick': (e) => ({ kind: 'cursors', factor: 1 + e.value }),
    'upgrade:spacecraftDiscount': (e) => ({ kind: 'shipCost', factor: e.value }),
    'upgrade:unlockTrappistPlanets': () => ({ kind: 'opens', what: 'the seven TRAPPIST-1 planets' }),

    'ingredient:allProduction': (e) => ({ kind: 'share', group: 'places', amount: e.value - 1 }),
    'ingredient:clickValue': (e) => ({ kind: 'tap', factor: e.value }),
    'ingredient:upgradeCost': (e) => ({ kind: 'upgradeCost', factor: e.value }),
    'ingredient:spacecraftDiscount': (e) => ({ kind: 'shipCost', factor: e.value }),
    'ingredient:tipIncome': (e) => ({ kind: 'tips', factor: e.value }),
    'ingredient:offlineCap': (e) => ({ kind: 'awayCap', hours: e.value }),
    'ingredient:none': () => null,

    'achievement:allProduction': (e) => ({ kind: 'multiply', factor: 1 + e.value }),
    'achievement:clickValue': (e) => ({ kind: 'tap', factor: 1 + e.value }),
    'achievement:buildingProduction': (e) => ({ kind: 'building', building: e.buildingId, factor: 1 + e.value }),
    'achievement:tipIncome': (e) => ({ kind: 'tips', factor: 1 + e.value }),
    'achievement:offlineCap': (e) => ({ kind: 'awayCap', hours: e.value }),
    'achievement:overnightProduction': (e) => ({ kind: 'awayRate', factor: 1 + e.value }),

    'gift:globalProduction': (e) => ({ kind: 'multiply', factor: 1 + e.value }),
    'gift:clickValue': (e) => ({ kind: 'tap', factor: 1 + e.value }),
    'gift:offlineMultiplier': () => null,          // not a standing effect: it is spent on the next absence (engine.js, departPatron)
};

/**
 * Written in the data and shown to the player, but applied by nothing yet. Each is a promise the
 * game makes and does not keep; each leaves this list when it is given a meaning above.
 */
export const NOT_YET = [
    'upgrade:explorationSpeed', 'upgrade:unlockZones', 'upgrade:revealUpgrade',
];

/** every effect name the game understands, working or not (tests/data.test.js holds the data to this) */
export const KNOWN = [...Object.keys(MEANING), ...NOT_YET];

/** The meaning of one effect record from the data, or null if it changes no number. */
export function meaning(where, effect) {
    const name = effect.type || effect.effect;              // upgrades and gifts say `type`, ingredients say `effect`
    const fn = MEANING[`${where}:${name}`];
    return fn ? fn(effect) : null;
}

/**
 * Everything that is in force right now, added up.
 * Returns { buildings: { id: factor }, shares: { upgrades, technology, places }, boost, multiply,
 *           tapBase, tap, cursors, upgradeCost, shipCost, tips, awayRate, awayCap }.
 */
export function collect(state) {
    const m = { buildings: {}, shares: { upgrades: 0, technology: 0, places: 0 }, boost: 1, multiply: 1, tapBase: 1, tap: 1, cursors: 1, upgradeCost: 1, shipCost: 1, tips: 1, awayRate: 1, awayCap: 0 };
    const count = (r) => {
        if (!r) return;
        if (r.kind === 'share') m.shares[r.group] += r.amount;
        else if (r.kind === 'awayCap') m.awayCap = Math.max(m.awayCap, r.hours);
        else if (r.kind === 'building') m.buildings[r.building] = (m.buildings[r.building] || 1) * r.factor;
        else if (r.kind in m) m[r.kind] *= r.factor;       // multiply, boost, tap, cursors, upgradeCost, shipCost, tips, awayRate
    };
    const owned = new Set(state.upgrades);

    for (const u of CLICK_UPGRADES) if (owned.has(u.id)) m.tapBase = u.clickValue;             // the last one owned sets what a tap is worth
    for (const u of BUILDING_UPGRADES) if (owned.has(u.id)) count({ kind: 'building', building: u.buildingId, factor: u.multiplier });
    for (const u of GLOBAL_UPGRADES) if (owned.has(u.id)) count(meaning('upgrade', u.effect));
    for (const u of SPACE_TECH_UPGRADES) if (owned.has(u.id)) count(meaning('upgrade', u.effect));
    for (const z of ZONES) if (state.zones[z.id]?.visited) count(meaning('ingredient', z.ingredient));
    for (const a of ACHIEVEMENTS) if (a.bonus && state.achievements.includes(a.id)) count(meaning('achievement', a.bonus));
    for (const gift of state.patronBuffs || []) count(meaning('gift', gift));
    if (state.cosmicMemory > 0) {
        m.multiply *= 1 + state.cosmicMemory * MEMORY_BONUS;
        m.tap *= 1 + state.cosmicMemory * MEMORY_BONUS;
    }
    return m;
}

/** The factor every building's output is multiplied by, once its own multipliers are in. */
export function productionFactor(m) {
    return (1 + m.shares.upgrades) * (1 + m.shares.technology) * (1 + m.shares.places * m.boost) * m.multiply;
}

/* ── the words ────────────────────────────────────────────── */

const percent = (x) => `${x >= 0 ? '+' : '−'}${Math.round(Math.abs(x) * 100)}%`;
const times = (x) => `×${Number(x.toFixed(2))}`;

/**
 * One line saying what an effect does, written from its meaning, not from the data's own
 * description. Returns '' for an effect that does nothing yet, so nothing is promised.
 */
export function describe(where, effect) {
    const r = meaning(where, effect);
    if (!r) return '';
    switch (r.kind) {
        case 'share': return `All production ${percent(r.amount)}`;
        case 'multiply': return `All production ${percent(r.factor - 1)}`;
        case 'building': return `${getBuilding(r.building)?.name || 'Building'} output ${r.factor >= 2 ? times(r.factor) : percent(r.factor - 1)}`;
        case 'boost': return `Everything brought home from a place counts ${times(r.factor)}`;
        case 'tap': return `Each tap ${r.factor >= 2 ? times(r.factor) : percent(r.factor - 1)}`;
        case 'cursors': return `Star cursors tap ${times(r.factor)} as fast`;
        case 'upgradeCost': return `Upgrades cost ${percent(r.factor - 1)}`;
        case 'shipCost': return `Ships cost ${percent(r.factor - 1)}`;
        case 'tips': return `Patrons tip ${percent(r.factor - 1)}`;
        case 'awayRate': return `Time away pays ${percent(r.factor - 1)}`;
        case 'awayCap': return `Up to ${r.hours} hours away count`;
        case 'opens': return `Opens ${r.what}`;
        default: return '';
    }
}
