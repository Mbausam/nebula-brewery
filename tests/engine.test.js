// The rules of the game, on a clock the test controls. tick(dt, now, rng) is everything the browser
// does ten times a second; away(seconds, now) is what happens when nobody was at the bar.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/state.js';
import * as E from '../js/engine.js';
import { fresh, T0 } from './helpers.js';

const never = () => 0.999999, always = () => 0;        /* the dice: no patron comes; a patron comes at once */
const close = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${msg || ''} expected ${b}, got ${a}`);

test('a tick pays for buildings and for star cursors tapping', () => {
    const s = fresh();
    s.buildings.observatory = 10;                       // 10 x 0.1 a second
    s.buildings.starCursor = 5;                         // 5 x 0.1 a second, and 5 x 0.1 taps a second worth 1 each
    close(E.calculateProductionPerSecond(), 1.5, 'buildings');
    close(E.getCursorIncome(), 0.5, 'cursor taps');
    E.tick(10, T0 + 10000, never);
    close(s.stardust, 20);
    close(s.totalEarned, 20);
    close(s.totalPlaytime, 10);
    assert.equal(E.getNow(), T0 + 10000);
});

test('ten short ticks earn what one long tick earns', () => {
    const a = fresh(); a.buildings.observatory = 10;
    E.tick(1, T0 + 1000, never);
    const one = a.stardust;
    const b = fresh(); b.buildings.observatory = 10;
    for (let i = 1; i <= 10; i++) E.tick(0.1, T0 + i * 100, never);
    close(b.stardust, one);
});

test('a tick of no time, or of negative time, changes nothing', () => {
    const s = fresh(); s.buildings.observatory = 10;
    E.tick(0, T0, never);
    E.tick(-5, T0, never);
    assert.equal(s.stardust, 0);
    assert.equal(s.totalPlaytime, 0);
});

test('a patron comes after the gap, stays three minutes, tips and leaves', () => {
    const s = fresh();
    s.buildings.pulsarEngine = 1;                       // Castor & Pollux are regulars from the first Pulsar Engine
    E.tick(1, T0 + 1000, always);
    assert.equal(s.activePatron, null, 'nobody comes in the first five minutes');
    E.tick(1, T0 + E.PATRON_GAP + 1000, always);
    assert.equal(s.activePatron.id, 'binaryStars');
    assert.equal(s.activePatron.arrivalTime, T0 + E.PATRON_GAP + 1000);
    assert.equal(s.stats.patronVisits.binaryStars, 1);

    const arrived = s.activePatron.arrivalTime;
    E.tick(1, arrived + E.PATRON_STAY - 1000, never);
    assert.ok(s.activePatron, 'still at the bar a second before time');
    const before = s.stardust, second = E.calculateProductionPerSecond(), tapWorth = E.getClickValue();
    E.tick(1, arrived + E.PATRON_STAY + 1000, never);
    assert.equal(s.activePatron, null);
    assert.equal(s.lastPatronVisit, arrived + E.PATRON_STAY + 1000);
    close(s.stardust - before, second + 1000 * tapWorth, 'a second of brewing, and a tip worth 1000 taps:');
    assert.ok(E.popPendingNews().some((line) => line.includes('Castor & Pollux')), 'the ticker hears about it');
    E.tick(1, arrived + E.PATRON_STAY + 2000, always);
    assert.equal(s.activePatron, null, 'the next patron keeps the five minute gap');
});

test('the odds of a patron do not depend on how long a tick is', () => {
    const visits = (dt) => {
        let seed = 42, n = 0;
        const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
        const s = fresh(); s.buildings.pulsarEngine = 1;
        for (let t = dt; t <= 4 * 3600; t += dt) { E.tick(dt, T0 + t * 1000, rng); if (s.activePatron && s.activePatron.arrivalTime === T0 + t * 1000) n++; }
        return n;
    };
    const fine = visits(0.1), coarse = visits(1);
    assert.ok(fine >= 24 && fine <= 30, `ticking ten times a second: ${fine} visits in four hours`);
    assert.ok(coarse >= 24 && coarse <= 30, `ticking once a second: ${coarse} visits in four hours`);
});

test('time away pays half, for at most eight hours, and nothing for less than a minute', () => {
    const start = (seconds, now = T0 + seconds * 1000) => { const s = fresh(); s.buildings.observatory = 1000; return [s, E.away(seconds, now, never)]; };     // 100 a second
    let [s, earned] = start(3600);
    assert.equal(earned, 180000);
    assert.equal(s.stardust, 180000);
    assert.equal(s.totalEarned, 180000);
    assert.equal(s.secretFlags.idleFor8Hours, undefined);
    [s, earned] = start(30);
    assert.equal(earned, 0);
    [s, earned] = start(20 * 3600);
    assert.equal(earned, 8 * 3600 * 100 * 0.5);
    assert.equal(s.secretFlags.idleFor8Hours, true, '"Waiting on the Universe"');
    [s, earned] = start(-500);
    assert.equal(earned, 0, 'a clock set backwards buys nothing');
    assert.equal(s.stardust, 0);
});

test('time away does not count star cursors yet (the tally on screen does not either)', () => {
    const s = fresh(); s.buildings.starCursor = 100;
    assert.equal(E.away(3600, T0 + 3600000, never), Math.floor(3600 * E.calculateProductionPerSecond() * 0.5));
});

test('a patron who was at the bar leaves on time while you are away, and tips', () => {
    const s = fresh(); s.buildings.observatory = 1000;
    s.activePatron = { id: 'binaryStars', arrivalTime: T0, dialogueTriggered: false };
    const earned = E.away(3600, T0 + 3600000, never);
    assert.equal(s.activePatron, null);
    assert.equal(s.lastPatronVisit, T0 + E.PATRON_STAY, 'they left when their drink was finished, not when you came back');
    assert.equal(earned, 180000, 'the tip is not part of what the buildings earned');
    close(s.stardust, 180000 + 1000 * E.getClickValue());
});

test('what a patron leaves behind counts from the moment they left', () => {
    const s = fresh(); s.buildings.observatory = 1000;                              // 100 a second
    s.activePatron = { id: 'darkMatter', arrivalTime: T0, dialogueTriggered: false };      // leaves +5% production behind
    const earned = E.away(3600, T0 + 3600000, never);
    assert.equal(s.patronBuffs.length, 1);
    assert.equal(earned, Math.floor(180 * 100 * 0.5 + 3420 * 105 * 0.5), 'three minutes at the old rate, the rest at the new one');
});

test('a Big Bang pays one Cosmic Memory, whatever was earned', () => {
    const s = fresh();
    assert.equal(E.performPrestige(), false, 'not before the threshold');
    s.totalEarned = E.getPrestigeThreshold();
    assert.equal(E.getPrestigeReward(), 1);
    s.totalEarned = 7e14;
    assert.equal(E.getPrestigeReward(), 1);
    assert.deepEqual(E.performPrestige(), { cosmicMemory: 1, prestigeCount: 1, reward: 1 });
    assert.equal(E.getPrestigeThreshold(), 750000000, 'and the next one needs half as much again');
});

test('a Big Bang takes the universe and leaves what is yours', () => {
    const s = fresh();
    E.tick(0, T0 + 5000, never);
    Object.assign(s, { stardust: 9e9, totalEarned: 9e9, totalClicks: 800, totalPlaytime: 7200, cosmicMemory: 2, prestigeCount: 2 });
    s.buildings.observatory = 50; s.upgrades = ['click_betterTelescopes']; s.spacecraft = ['starHopper'];
    s.zones.moon = { unlocked: true, visited: true, factsRead: [] };
    s.achievements = ['prod_firstLight']; s.settings.music = false; s.secretFlags.voidFound = true; s.newsHistory = ['firstClick'];
    s.patronBuffs = [{ type: 'globalProduction', value: 0.05, sourceId: 'darkMatter' }];
    s.stats.patronVisits = { comet: 4 }; s.keepsakes.memoryBeforeAudit = 99;
    s.activePatron = { id: 'comet', arrivalTime: T0, dialogueTriggered: true };
    E.performPrestige();
    assert.deepEqual([s.stardust, s.totalEarned, s.totalClicks], [0, 0, 0]);
    assert.ok(Object.values(s.buildings).every((n) => n === 0));
    assert.deepEqual([s.upgrades, s.spacecraft, s.zones, s.activePatron], [[], [], {}, null]);
    assert.deepEqual([s.cosmicMemory, s.prestigeCount, s.totalPlaytime], [3, 3, 7200]);
    assert.deepEqual(s.achievements, ['prod_firstLight']);
    assert.equal(s.settings.music, false);
    assert.equal(s.secretFlags.voidFound, true);
    assert.deepEqual(s.newsHistory, ['firstClick']);
    assert.equal(s.patronBuffs.length, 1);
    assert.deepEqual(s.stats.patronVisits, { comet: 4 });
    assert.equal(s.keepsakes.memoryBeforeAudit, 99);
    assert.equal(s.lastPatronVisit, T0 + 5000, 'on the engine\'s clock, not the wall\'s');
});

test('buildings cost 15% more each time, and buying in bulk costs what buying singly would', () => {
    fresh();
    assert.equal(E.getBuildingCost('observatory', 0), 15);
    assert.equal(E.getBuildingCost('observatory', 10), Math.floor(15 * 1.15 ** 10));
    assert.equal(E.getBuildingCost('no such building', 0), Infinity);
    for (const [id, owned, n] of [['observatory', 0, 10], ['nebulaFarm', 37, 100], ['multiverseTap', 5, 3]]) {
        let singles = 0;
        for (let i = 0; i < n; i++) singles += E.getBuildingCost(id, owned + i);
        const bulk = E.getBulkBuyCost(id, owned, n);
        assert.ok(bulk >= singles && bulk < singles + n, `${n} x ${id}: ${bulk} in bulk, ${singles} singly (each single price is rounded down)`);
    }
});

test('buying, selling and "max" agree with the prices', () => {
    const s = fresh();
    s.stardust = E.getBulkBuyCost('observatory', 0, 7);
    assert.equal(E.getMaxAffordable('observatory'), 7);
    assert.ok(E.purchaseBuilding('observatory', 7));
    assert.equal(s.buildings.observatory, 7);
    assert.equal(s.stardust, 0);
    assert.equal(E.purchaseBuilding('observatory', 1), false);
    const price = E.getSellPrice('observatory');
    assert.equal(price, Math.floor(E.getBuildingCost('observatory', 6) * 0.5), 'half of what the last one cost');
    assert.equal(E.sellBuilding('observatory'), price);
    assert.equal(s.buildings.observatory, 6);
    assert.equal(s.stardust, price);
});

test('the next kind of building shows once you own one of the kind before', () => {
    const s = fresh();
    assert.deepEqual(E.getUnlockedBuildings().map((b) => b.status), ['unlocked', 'silhouette']);
    s.buildings.starCursor = 1;
    assert.deepEqual(E.getUnlockedBuildings().map((b) => b.status), ['unlocked', 'unlocked', 'silhouette']);
});

test('discounts are what the data says they are', () => {
    const s = fresh();
    assert.equal(E.getUpgradeCostDiscount(), 1);
    s.zones.trappist1c = { unlocked: true, visited: true, factsRead: [] };
    close(E.getUpgradeCostDiscount(), 0.97);
    assert.equal(E.getSpacecraftCostDiscount(), 1);
    s.upgrades.push('tech_gravityAssist');
    s.zones.trappist1g = { unlocked: true, visited: true, factsRead: [] };
    close(E.getSpacecraftCostDiscount(), 0.48);
});

test('a ship opens its places, and a place counts once visited', () => {
    const s = fresh();
    s.stardust = 1000;
    assert.ok(E.purchaseSpacecraft('starHopper'));
    assert.equal(E.purchaseSpacecraft('starHopper'), false, 'not twice');
    assert.ok(s.zones.earthOrbit.unlocked && s.zones.moon.unlocked);
    s.buildings.observatory = 100;
    const before = E.calculateProductionPerSecond();
    assert.ok(E.visitZone('earthOrbit'));
    assert.equal(E.visitZone('earthOrbit'), false);
    close(E.calculateProductionPerSecond(), before * 1.05, 'Zero-G Stardust: +5%');
    assert.equal(E.visitZone('mars'), false, 'no ship goes there yet');
});

test('the first tap makes the news once', () => {
    fresh();
    E.popPendingNews();                                 // whatever earlier tests left on the wire
    E.handleClick();
    E.tick(0.1, T0 + 100, never);
    const first = E.popPendingNews();
    assert.equal(first.length, 1);
    assert.ok(first[0].includes('clicks star for first time'));
    E.handleClick();
    E.tick(0.1, T0 + 200, never);
    assert.deepEqual(E.popPendingNews(), []);
});

test('achievements are earned once, and the ones with a bonus pay it', () => {
    const s = fresh();
    s.buildings.observatory = 100;                      // 10 a second
    const before = E.calculateProductionPerSecond();
    s.totalEarned = 1000;
    E.tick(0.1, T0 + 100, never);
    assert.ok(s.achievements.includes('prod_warmingUp'));
    assert.ok(E.popNewAchievements().some((a) => a.id === 'prod_warmingUp'));
    E.tick(0.1, T0 + 200, never);
    assert.ok(!E.popNewAchievements().some((a) => a.id === 'prod_warmingUp'));
    close(E.calculateProductionPerSecond(), before * 1.01, 'Warming Up: +1%');
});
