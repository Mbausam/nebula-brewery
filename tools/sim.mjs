// The pacing simulator. It drives the real engine (the same tick() the browser calls) with a
// player who taps for a while, looks in now and then, and buys whatever pays back fastest, and it
// reports when the milestones of the design document arrive. Patrons visit and tip as they do in
// the game. Nothing here is a model of the game: it is the game, played quickly.
//
//   node tools/sim.mjs                 the table, for four kinds of player
//   node tools/sim.mjs --hours 48      follow them for longer (default 12)
//   node tools/sim.mjs --seed 7        another roll of the dice for patrons
//   node tools/sim.mjs --check         also exit 1 if a run breaks a rule that must always hold

import { pathToFileURL } from 'node:url';
import * as S from '../js/state.js';
import * as E from '../js/engine.js';
import { getAllUpgrades } from '../js/data/upgrades.js';
import { SPACECRAFT } from '../js/data/spacecraft.js';
import { ZONES } from '../js/data/zones.js';

/**
 * Who is playing.
 *   taps, tapsFor   taps a second, and for how many seconds of each sitting
 *   looks(t)        whether they are looking at the game at second t of a sitting (looking = buying)
 *   sitting, gone   seconds at the bar, then seconds with the tab closed (omit both: the tab stays open)
 */
export const PLAYERS = {
    engaged: { label: 'engaged', taps: 4, tapsFor: 20 * 60, looks: () => true },
    casual: { label: 'casual', taps: 1, tapsFor: 5 * 60, looks: (t) => t < 600 || t % 300 === 0 },
    idle: { label: 'mostly idle', taps: 1, tapsFor: 60, looks: (t) => t < 120 || t % 1800 === 0 },
    visitor: { label: 'closes the tab', taps: 2, tapsFor: 3 * 60, looks: () => true, sitting: 10 * 60, gone: 8 * 3600 },
};

const UPGRADES = getAllUpgrades();

/** a small seeded random number generator, so a run can be repeated exactly */
export function seeded(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** everything earned in a second without the player: buildings, and star cursors tapping */
const idleIncome = () => E.calculateProductionPerSecond() + E.getCursorIncome();

/** Buy, in order of how fast each thing pays for itself, until nothing affordable is worth it. */
function shop(tapsPerSecond) {
    const s = S.state;
    for (let guard = 0; guard < 60; guard++) {
        const income = () => idleIncome() + E.getClickValue() * tapsPerSecond;
        const base = income();
        let best = null;
        for (const b of E.getUnlockedBuildings()) {
            if (b.status !== 'unlocked') continue;
            const cost = E.getBuildingCost(b.id, s.buildings[b.id] || 0);
            if (cost > s.stardust) continue;
            s.buildings[b.id] = (s.buildings[b.id] || 0) + 1;
            const gain = income() - base;
            s.buildings[b.id] -= 1;
            if (!best || gain / cost > best.score) best = { score: gain / cost, buy: () => E.purchaseBuilding(b.id, 1) };
        }
        for (const u of UPGRADES) {
            if (!E.isUpgradeUnlocked(u.id) || !E.canAffordUpgrade(u.id)) continue;
            const cost = Math.floor(u.cost * E.getUpgradeCostDiscount());
            s.upgrades.push(u.id);
            const gain = income() - base;
            s.upgrades.pop();
            /* an upgrade that opens something rather than paying (or that does nothing) is bought once it is pocket change */
            const score = gain > 0 ? gain / cost : (cost < base * 120 ? 1e-12 : -1);
            if (score > 0 && (!best || score > best.score)) best = { score, buy: () => E.purchaseUpgrade(u.id) };
        }
        for (let i = 0; i < SPACECRAFT.length; i++) {
            const craft = SPACECRAFT[i];
            if (s.spacecraft.includes(craft.id)) continue;
            if (E.canAffordSpacecraft(craft.id)) best = { score: Infinity, buy: () => E.purchaseSpacecraft(craft.id) };      /* a new ship is always bought at once */
            break;
        }
        if (!best) return;
        best.buy();
    }
}

/**
 * Play one universe from nothing. Returns { marks, problems, final }.
 * marks hold seconds since the start, on two clocks: `played` (the game was open) and `calendar`.
 */
export function simulate(player, { hours = 12, seed = 1, start = Date.UTC(2026, 0, 1) } = {}) {
    const rng = seeded(seed);
    let now = start, played = 0;
    S.replaceState(S.createInitialState(now));
    E.tick(0, now, rng);                        /* set the engine's clock before anything reads it */
    const s = () => S.state;
    const marks = {}, problems = [];
    const mark = (key) => { if (!(key in marks)) marks[key] = { played, calendar: (now - start) / 1000 }; };
    let things = 0, lastNew = 0, longestWait = 0, lastEarned = 0;

    const limit = hours * 3600;
    for (let sitting = 0; played < limit; sitting++) {
        const length = player.sitting || limit;
        for (let t = 0; t < length && played < limit; t++) {
            const looking = player.looks(t), taps = looking && t < player.tapsFor ? player.taps : 0;
            for (let i = 0; i < taps; i++) E.handleClick();
            now += 1000;
            played += 1;
            E.tick(1, now, rng);
            E.popPendingNews();
            E.popNewAchievements();
            if (looking) {
                for (const z of ZONES) if (s().zones[z.id]?.unlocked && !s().zones[z.id].visited) E.visitZone(z.id);
                shop(taps);
            }

            const st = s();
            if (!(st.stardust >= 0) || !Number.isFinite(st.stardust)) problems.push(`stardust is ${st.stardust} at ${played} s`);
            if (st.totalEarned < lastEarned) problems.push(`total earned went down at ${played} s`);
            lastEarned = st.totalEarned;
            if (st.totalEarned >= 1e4) mark('10K');
            if (st.totalEarned >= 1e6) mark('1M');
            if (st.totalEarned >= 1e9) mark('1B');
            if (st.spacecraft.length >= 1) mark('first ship');
            if (st.spacecraft.length >= SPACECRAFT.length) mark('all ships');
            if (st.zones.universeEdge?.visited) mark('Edge');
            if (E.canPrestige()) mark('Big Bang');
            if (E.getShelf().every((u) => st.upgrades.includes(u.id))) mark('every upgrade');      /* every one the shop sells */
            /* how long the player went without anything new: a kind of building, an upgrade, a ship, a place */
            const count = Object.values(st.buildings).filter((n) => n > 0).length + st.upgrades.length + st.spacecraft.length + Object.values(st.zones).filter((z) => z.visited).length;
            if (count > things) { things = count; if (!('Big Bang' in marks)) longestWait = Math.max(longestWait, played - lastNew); lastNew = played; }
            if (problems.length > 5) break;
        }
        if (player.gone && played < limit) {
            now += player.gone * 1000;
            E.away(player.gone, now, rng);
        }
    }
    if (E.getPrestigeReward() !== 1) problems.push(`a Big Bang would pay ${E.getPrestigeReward()} Cosmic Memory, not 1`);
    const st = s();
    return { marks, problems, longestWait, final: { stardust: st.stardust, totalEarned: st.totalEarned, perSecond: idleIncome(), patronVisits: Object.values(st.stats.patronVisits || {}).reduce((a, b) => a + b, 0) } };
}

/* ── run from the command line ───────────────────────────── */

const clock = (seconds) => seconds === undefined ? 'never' : seconds < 3600 ? Math.round(seconds / 60) + ' min' : seconds < 86400 ? (seconds / 3600).toFixed(1) + ' h' : (seconds / 86400).toFixed(1) + ' d';

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
    const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i > 0 ? +process.argv[i + 1] : fallback; };
    const hours = arg('hours', 12), seed = arg('seed', 1), check = process.argv.includes('--check');
    const COLUMNS = ['10K', '1M', '1B', 'first ship', 'all ships', 'Edge', 'Big Bang', 'every upgrade'];
    console.log(`Nebula Brewery pacing: the real engine and a simulated player (seed ${seed}, ${hours} h at the bar)`);
    console.log('The design document (2.3) asks for: 10K by 15 min · 1M by 2 h · 1B by 10 h · first Big Bang at 8 to 20 h · Universe Edge after days\n');
    console.log('player'.padEnd(16) + COLUMNS.map((c) => c.padEnd(15)).join('') + 'longest wait for anything new');
    let failed = 0;
    for (const key of Object.keys(PLAYERS)) {
        const run = simulate(PLAYERS[key], { hours, seed });
        /* time at the bar; a player who closes the tab also gets the calendar time, in brackets */
        const cell = (m) => (m ? clock(m.played) + (PLAYERS[key].gone ? ` (${clock(m.calendar)})` : '') : 'never');
        console.log(PLAYERS[key].label.padEnd(16) + COLUMNS.map((c) => cell(run.marks[c]).padEnd(15)).join('') + clock(run.longestWait));
        for (const p of run.problems) { failed++; console.log('  PROBLEM: ' + p); }
        if (check) {
            const again = simulate(PLAYERS[key], { hours: Math.min(hours, 2), seed }), first = simulate(PLAYERS[key], { hours: Math.min(hours, 2), seed });
            if (JSON.stringify(again.marks) !== JSON.stringify(first.marks)) { failed++; console.log('  PROBLEM: the same seed gave two different runs'); }
        }
    }
    if (check) console.log(failed ? `\n${failed} problem(s)` : '\nNo rule broken. (The pacing targets themselves are not enforced yet: that is release v3.1.)');
    process.exit(check && failed ? 1 : 0);
}
