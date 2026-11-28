// How effects combine. js/effects.js is the one place that decides it; these tests are the rules
// written out, two of each kind at a time, because one of each cannot tell adding from multiplying.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { collect, describe, meaning, KNOWN, NOT_YET } from '../js/effects.js';
import { fresh } from './helpers.js';

const close = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${msg || ''}: expected ${b}, got ${a}`);
const visited = { unlocked: true, visited: true, factsRead: [] };
/** a game making exactly 100 a second before anything is applied */
function hundred() {
    const s = fresh();
    s.buildings.observatory = 1000;
    return s;
}

test('upgrades to all production add up with each other', () => {
    const s = hundred();
    s.upgrades = ['global_stellarSynergy', 'global_cosmicResonance'];           // +10% and +25%
    close(E.calculateProductionPerSecond(), 135, 'not 137.5');
    s.upgrades.push('global_quantumEntanglement');                              // written "x2": one more share of 100%
    close(E.calculateProductionPerSecond(), 235, 'not 270');
});

test('the groups multiply one another', () => {
    const s = hundred();
    s.upgrades = ['global_stellarSynergy', 'tech_solarSail'];                   // +10% from upgrades, +10% from technology
    close(E.calculateProductionPerSecond(), 121);
});

test('what is brought home from places adds up, and technology boosts the sum', () => {
    const s = hundred();
    s.zones = { earthOrbit: visited, mars: visited };                           // +5% and +10%
    close(E.calculateProductionPerSecond(), 115);
    s.upgrades = ['tech_nuclearPulse', 'tech_quantumNav'];                      // boosts of x2 and x1.15
    close(E.calculateProductionPerSecond(), 100 * (1 + 0.15 * 2 * 1.15));
    s.zones.moon = { unlocked: true, visited: false, factsRead: [] };
    close(E.calculateProductionPerSecond(), 100 * (1 + 0.15 * 2 * 1.15), 'a place counts once visited, not once reachable');
});

test('achievements, gifts and Cosmic Memory each multiply', () => {
    const s = hundred();
    s.achievements = ['prod_warmingUp', 'prod_millionaire'];                    // +1% and +2%
    close(E.calculateProductionPerSecond(), 100 * 1.01 * 1.02);
    s.patronBuffs = [{ type: 'globalProduction', value: 0.05, sourceId: 'darkMatter' }, { type: 'globalProduction', value: 0.05, sourceId: 'darkMatter' }];
    close(E.calculateProductionPerSecond(), 100 * 1.01 * 1.02 * 1.05 * 1.05);
    s.cosmicMemory = 3;
    close(E.calculateProductionPerSecond(), 100 * 1.01 * 1.02 * 1.05 * 1.05 * 1.3);
    close(E.getMemoryMultiplier(), 1.3);
    close(E.getMemoryMultiplier(10), 2);
});

test('a building has its own multipliers, and they multiply', () => {
    const s = fresh();
    s.buildings.dysonSwarm = 2;                                                 // 400 a second each
    s.upgrades = ['bldg_dysonSwarm_1', 'bldg_dysonSwarm_2', 'tech_dysonTheory'];      // x2, x2, x3
    close(E.getBuildingOutputs().dysonSwarm, 2 * 400 * 12);
    s.buildings.observatory = 10;
    close(E.getBuildingOutputs().observatory, 1, 'and only that building');
    close(E.calculateProductionPerSecond(), 9601);
    s.achievements = ['bldg_stargazer', 'bldg_obsNetwork'];                     // +1% and +5% to Observatories alone
    close(E.getBuildingOutputs().observatory, 1.01 * 1.05);
    close(E.getBuildingOutputs().dysonSwarm, 9600);
});

test('patrons tip more with the right ingredients, and the Ambassador is tipped double', () => {
    const s = hundred();
    assert.equal(collect(s).tips, 1);
    s.zones = { moon: visited, saturn: visited };                               // tip income +10% and +25%
    close(collect(s).tips, 1.1 * 1.25);
    s.achievements = ['exp_galacticAmbassador'];                                // +100%
    close(collect(s).tips, 1.1 * 1.25 * 2);
    close(E.calculateProductionPerSecond(), 100, 'none of which changes production');
});

test('time away: eight hours count, twelve with Ancient Ice Core or Waiting on the Universe', () => {
    const s = hundred();
    assert.deepEqual(E.getAwayTerms(), { hours: 8, rate: 0.5 });
    s.zones = { trappist1f: visited };
    assert.equal(E.getAwayTerms().hours, 12);
    s.zones = {};
    s.achievements = ['secret_waitingUniverse'];
    assert.equal(E.getAwayTerms().hours, 12);
    s.achievements.push('secret_nightOwl');                                     // +5% while away
    close(E.getAwayTerms().rate, 0.525);
});

test('a tap is worth the best tap upgrade owned, in whatever order they were bought', () => {
    const s = fresh();
    s.upgrades = ['click_quantumFingers', 'click_betterTelescopes'];
    assert.equal(E.getClickValue(), 10);
    s.achievements = ['exp_oneSmallSip'];                                       // +10% a tap
    s.zones = { trappist1: visited };                                           // taps x5
    s.cosmicMemory = 2;
    close(E.getClickValue(), 10 * 1.1 * 5 * 1.2);
});

test('star cursors tap ten times in a hundred seconds, twice that with the beacon', () => {
    const s = fresh();
    s.buildings.starCursor = 10;
    close(E.getCursorRate(), 0.1);
    close(E.getCursorIncome(), 1);
    s.upgrades = ['tech_interstellarBeacon'];
    close(E.getCursorRate(), 0.2);
    close(E.getCursorIncome(), 2);
});

test('what a thing says it does is written from what it does', () => {
    assert.equal(describe('upgrade', { type: 'allProduction', value: 1.25 }), 'All production +25%');
    assert.equal(describe('upgrade', { type: 'allProduction', value: 10 }), 'All production +900%', 'a share of the base, which is what the engine applies');
    assert.equal(describe('upgrade', { type: 'buildingMultiplier', buildingId: 'dysonSwarm', value: 3 }), 'Dyson Swarm output ×3');
    assert.equal(describe('upgrade', { type: 'spacecraftDiscount', value: 0.6 }), 'Ships cost −40%');
    assert.equal(describe('ingredient', { effect: 'clickValue', value: 5 }), 'Each tap ×5');
    assert.equal(describe('ingredient', { effect: 'clickValue', value: 1.15 }), 'Each tap +15%');
    assert.equal(describe('ingredient', { effect: 'upgradeCost', value: 0.97 }), 'Upgrades cost −3%');
    assert.equal(describe('achievement', { type: 'allProduction', value: 0.15 }), 'All production +15%');
    assert.equal(describe('ingredient', { effect: 'none', value: 1 }), '');
    assert.equal(describe('ingredient', { effect: 'tipIncome', value: 1.25 }), 'Patrons tip +25%');
    assert.equal(describe('ingredient', { effect: 'offlineCap', value: 12 }), 'Up to 12 hours away count');
    assert.equal(describe('achievement', { type: 'overnightProduction', value: 0.05 }), 'Time away pays +5%');
    assert.equal(describe('achievement', { type: 'buildingProduction', buildingId: 'observatory', value: 0.05 }), 'Observatory output +5%');
});

test('an effect that does nothing yet promises nothing', () => {
    for (const name of NOT_YET) {
        const [where, type] = name.split(':');
        assert.equal(meaning(where, { type, effect: type, value: 2 }), null, name);
        assert.equal(describe(where, { type, effect: type, value: 2 }), '', name);
    }
    assert.equal(new Set(KNOWN).size, KNOWN.length, 'an effect is listed twice');
});

test('nothing in force on a new game', () => {
    assert.deepEqual(collect(fresh()), { buildings: {}, shares: { upgrades: 0, technology: 0, places: 0 }, boost: 1, multiply: 1, tapBase: 1, tap: 1, cursors: 1, upgradeCost: 1, shipCost: 1, tips: 1, awayRate: 1, awayCap: 0 });
});
