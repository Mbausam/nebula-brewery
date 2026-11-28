// Shared by the tests: a stand-in for the browser's localStorage, and game states to start from.

import * as S from '../js/state.js';
import { BUILDINGS } from '../js/data/buildings.js';
import { getAllUpgrades } from '../js/data/upgrades.js';
import { SPACECRAFT } from '../js/data/spacecraft.js';
import { ZONES } from '../js/data/zones.js';
import { ACHIEVEMENTS } from '../js/data/achievements.js';
import { PATRONS } from '../js/data/patrons.js';

/** the moment every test starts at, so nothing depends on today's date */
export const T0 = Date.UTC(2026, 0, 1);

/** Install an empty localStorage and return the Map behind it. */
export function fakeStorage() {
    const store = new Map();
    globalThis.localStorage = {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => { store.set(k, String(v)); },
        removeItem: (k) => { store.delete(k); },
    };
    return store;
}

/** A brand new game. Returns the state. */
export function fresh(now = T0) {
    S.replaceState(S.createInitialState(now));
    return S.state;
}

/** A game in which everything has been bought, visited, earned and found. Returns the state. */
export function maxed(now = T0) {
    const s = fresh(now);
    for (const b of BUILDINGS) s.buildings[b.id] = 1000;
    s.upgrades = getAllUpgrades().map((u) => u.id);
    s.spacecraft = SPACECRAFT.map((c) => c.id);
    for (const z of ZONES) s.zones[z.id] = { unlocked: true, visited: true, factsRead: [] };
    s.stardust = s.totalEarned = 1e30;
    s.totalClicks = 1e7;
    s.totalPlaytime = 1e8;
    s.cosmicMemory = s.prestigeCount = 100;
    s.achievements = ACHIEVEMENTS.map((a) => a.id);
    s.secretFlags = { voidFound: true, idleFor8Hours: true, openSixHours: true, allUpgradesOneRun: true, rapidClicker: true };
    for (const p of PATRONS) s.stats.patronVisits[p.id] = 99;
    return s;
}

/** every function in the data that decides whether something is available yet, with a name for error messages */
export function conditions() {
    const out = [];
    for (const u of getAllUpgrades()) if (u.unlockCondition) out.push([`upgrade ${u.id}`, u.unlockCondition]);
    for (const z of ZONES) if (z.unlockCondition) out.push([`zone ${z.id}`, z.unlockCondition]);
    for (const a of ACHIEVEMENTS) out.push([`achievement ${a.id}`, a.condition]);
    for (const p of PATRONS) {
        out.push([`patron ${p.id}`, p.unlockCondition]);
        for (const d of p.dialogue) out.push([`patron line ${d.id}`, d.cond]);
    }
    return out;
}
