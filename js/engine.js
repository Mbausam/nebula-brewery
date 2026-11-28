/**
 * Nebula Brewery — Core Game Engine
 * Handles the game loop, production calculations, purchases, and all core mechanics.
 */

import { state, setState, getState } from './state.js';
import { BUILDINGS, BUILDING_ORDER, getBuilding, getBuildingFlavorText } from './data/buildings.js';
import { CLICK_UPGRADES, BUILDING_UPGRADES, GLOBAL_UPGRADES, SPACE_TECH_UPGRADES, getAllUpgrades, getUpgrade } from './data/upgrades.js';
import { SPACECRAFT, getSpacecraft } from './data/spacecraft.js';
import { ZONES, getZone } from './data/zones.js';
import { ACHIEVEMENTS } from './data/achievements.js';
import { MILESTONE_NEWS } from './data/news.js';
import { getUnlockedPatrons, getPatron } from './data/patrons.js';
import { collect, productionFactor, CURSOR_TAPS, MEMORY_BONUS, NOT_YET } from './effects.js';

/**
 * The engine's clock. Nothing below reads Date.now() or Math.random() for itself: the browser loop
 * hands the real ones to tick(), and the tests and the simulator hand in their own.
 */
const clock = { now: Date.now(), rng: Math.random };

export const PATRON_STAY = 180000;      // a patron stays three minutes
export const PATRON_GAP = 300000;       // and the next is at least five minutes behind
export const AWAY_AFTER = 90;           // seconds without a tick before the time counts as time away
export const AWAY_MIN = 60;             // shorter absences earn nothing extra
export const AWAY_CAP = 8 * 60 * 60;    // at most eight hours of an absence count
export const AWAY_RATE = 0.5;           // and they count at half speed

export const OPEN_FOR_NIGHT_OWL = 6 * 60 * 60;      // seconds the game must stay open in one go

let openSince = null;                               // when the current unbroken stretch at the bar began
let openFor = null;                                 // and for which game (loading another starts the count again)
let lastTick = Date.now();
let tickInterval = null;
let uiCallback = null;

/** The time the engine last heard, in milliseconds. */
export function getNow() {
    return clock.now;
}

// --- Game Loop ---

/**
 * Advance the game by dt seconds, ending at `now`. This is the whole game: the browser calls it
 * ten times a second, the tests and the simulator call it as fast as they like.
 */
export function tick(dt, now = Date.now(), rng = Math.random) {
    clock.now = now;
    clock.rng = rng;
    if (!(dt > 0)) return;

    // Accumulate playtime
    state.totalPlaytime += dt;

    // "Night Owl": the game open for six hours in one go
    if (openFor !== state) { openFor = state; openSince = null; }
    if (openSince === null || now < openSince) openSince = now - dt * 1000;
    if (now - openSince >= OPEN_FOR_NIGHT_OWL * 1000) {
        if (!state.secretFlags) state.secretFlags = {};
        state.secretFlags.openSixHours = true;
    }

    // Add production from buildings, and the taps of the Star Cursors
    const earned = getIdleIncome() * dt;
    if (earned > 0) {
        state.stardust += earned;
        state.totalEarned += earned;
    }

    // Whatever was due by now happens, then the checks
    settle(now);
    checkMilestoneNews();
    checkAchievements();
    checkPatrons(dt);
    checkZoneDiscoveries();
}

/**
 * Time that passed with nobody at the bar: the tab was closed, or the machine slept.
 * Everything that earns on its own works at half speed, for at most eight hours of it (twelve,
 * with the right ingredient or achievement), and whatever was due in that time happens when it
 * was due. Adds what was earned and returns it.
 */
export function away(seconds, now = Date.now(), rng = Math.random) {
    clock.now = now;
    clock.rng = rng;
    if (!(seconds > 0)) return 0;                       // a clock set backwards buys nothing
    if (seconds >= AWAY_CAP) {
        if (!state.secretFlags) state.secretFlags = {};
        state.secretFlags.idleFor8Hours = true;         // "Waiting on the Universe"
    }

    openSince = null;                                   // an absence ends the unbroken stretch
    const m = collect(state);
    const cap = Math.max(AWAY_CAP, m.awayCap * 3600);
    const rate = AWAY_RATE * m.awayRate * (1 + (state.nextAway || 0));

    let t = now - seconds * 1000;                       // where we are in the absence
    let left = seconds >= AWAY_MIN ? Math.min(seconds, cap) : 0;       // seconds that still count
    let earned = 0;
    const work = (until) => {
        const span = Math.min(Math.max((until - t) / 1000, 0), left);
        earned += span * getIdleIncome() * rate;
        left -= span;
        t = Math.max(t, until);
    };
    for (let guard = 0; guard < 1000; guard++) {
        const next = due()[0];
        if (!next || next.at > now) break;
        work(next.at);
        clock.now = Math.max(next.at, now - seconds * 1000);
        next.run(clock.now);
    }
    work(now);
    clock.now = now;

    earned = Math.floor(earned);
    if (earned > 0) {
        state.stardust += earned;
        state.totalEarned += earned;
        state.nextAway = 0;                             // a patron's gift for "the next time you are away" is spent
    }
    return earned;
}

/**
 * What is due to happen at a known time, soonest first. Today that is a patron finishing their
 * drink; ships arriving and specials ending join this list in later releases.
 */
function due() {
    const list = [];
    if (state.activePatron) list.push({ at: state.activePatron.arrivalTime + PATRON_STAY, run: departPatron });
    return list.sort((a, b) => a.at - b.at);
}

/** Let everything that was due by `now` happen, in order. */
function settle(now) {
    for (let guard = 0; guard < 1000; guard++) {
        const next = due()[0];
        if (!next || next.at >= now) return;
        next.run(now);
    }
}

/**
 * The browser's loop. onUpdate runs every animation frame; onAway(earned, seconds) runs when the
 * page comes back from a gap too long to have been playing (a sleeping laptop, a frozen tab).
 */
export function startGameLoop(onUpdate, onAway) {
    uiCallback = onUpdate;
    lastTick = Date.now();

    // Calculation tick every 100ms
    tickInterval = setInterval(() => {
        const now = Date.now();
        const dt = (now - lastTick) / 1000; // seconds since last tick
        lastTick = now;
        if (dt > AWAY_AFTER) {
            const earned = away(dt, now);
            if (onAway) onAway(earned, dt);
        } else {
            tick(dt, now);
        }
    }, 100);

    // UI update via requestAnimationFrame
    function renderLoop() {
        if (uiCallback) uiCallback(state);
        requestAnimationFrame(renderLoop);
    }
    requestAnimationFrame(renderLoop);
}

export function stopGameLoop() {
    if (tickInterval) clearInterval(tickInterval);
    tickInterval = null;
    uiCallback = null;
}

// --- Production Calculations ---
// What each upgrade, ingredient, achievement and gift does is decided in effects.js. This adds it up.

/**
 * What each kind of building makes a second, with its own upgrades counted but before anything
 * that multiplies all production. { buildingId: stardust per second }
 */
export function getBuildingOutputs(m = collect(state)) {
    const out = {};
    for (const building of BUILDINGS) {
        const count = state.buildings[building.id] || 0;
        out[building.id] = count === 0 ? 0 : building.baseProduction * count * (m.buildings[building.id] || 1);
    }
    return out;
}

export function calculateProductionPerSecond() {
    const m = collect(state);
    let totalProduction = 0;
    for (const rate of Object.values(getBuildingOutputs(m))) totalProduction += rate;
    return totalProduction * productionFactor(m);
}

/** Taps a second from one Star Cursor. */
export function getCursorRate() {
    return CURSOR_TAPS * collect(state).cursors;
}

/** Stardust per second from Star Cursors tapping on their own (on top of calculateProductionPerSecond()). */
export function getCursorIncome() {
    const cursorCount = state.buildings.starCursor || 0;
    if (cursorCount <= 0) return 0;
    return getClickValue() * cursorCount * getCursorRate();
}

/**
 * Everything earned in a second without the player: buildings, and Star Cursors tapping.
 * This is the figure on the tally, and what time away is paid from.
 */
export function getIdleIncome() {
    return calculateProductionPerSecond() + getCursorIncome();
}

/** How many hours of an absence count, and at what share of the usual income. */
export function getAwayTerms() {
    const m = collect(state);
    return { hours: Math.max(AWAY_CAP, m.awayCap * 3600) / 3600, rate: AWAY_RATE * m.awayRate * (1 + (state.nextAway || 0)) };
}

/** What Cosmic Memory multiplies production and taps by. */
export function getMemoryMultiplier(memory = state.cosmicMemory) {
    return 1 + memory * MEMORY_BONUS;
}

// --- Click Handling ---

export function getClickValue() {
    const m = collect(state);
    return m.tapBase * m.tap;
}

export function handleClick() {
    const value = getClickValue();
    state.stardust += value;
    state.totalEarned += value;
    state.totalClicks += 1;
    return value;
}

// --- Building Purchases ---

const GROWTH_RATE = 1.15;

export function getBuildingCost(buildingId, currentCount) {
    const building = getBuilding(buildingId);
    if (!building) return Infinity;
    return Math.floor(building.baseCost * Math.pow(GROWTH_RATE, currentCount));
}

/**
 * Calculate total cost to buy N buildings using geometric series:
 * Total = baseCost * r^currentCount * (r^N - 1) / (r - 1)
 */
export function getBulkBuyCost(buildingId, currentCount, quantity) {
    const building = getBuilding(buildingId);
    if (!building) return Infinity;
    if (quantity <= 0) return 0;

    const B = building.baseCost;
    const r = GROWTH_RATE;
    const c = currentCount;

    // Sum of geometric series: B*r^c + B*r^(c+1) + ... + B*r^(c+N-1)
    const total = B * Math.pow(r, c) * (Math.pow(r, quantity) - 1) / (r - 1);
    return Math.floor(total);
}

/**
 * Find the maximum number of buildings affordable with current stardust.
 */
export function getMaxAffordable(buildingId) {
    const building = getBuilding(buildingId);
    if (!building) return 0;
    const count = state.buildings[buildingId] || 0;
    const budget = state.stardust;

    if (budget < getBuildingCost(buildingId, count)) return 0;

    // Binary search for max N where getBulkBuyCost(id, count, N) <= budget
    let lo = 1, hi = 10000, best = 0;
    while (lo <= hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (getBulkBuyCost(buildingId, count, mid) <= budget) {
            best = mid;
            lo = mid + 1;
        } else {
            hi = mid - 1;
        }
    }
    return best;
}

export function canAffordBuilding(buildingId, quantity = 1) {
    const count = state.buildings[buildingId] || 0;
    return state.stardust >= getBulkBuyCost(buildingId, count, quantity);
}

export function purchaseBuilding(buildingId, quantity = 1) {
    const count = state.buildings[buildingId] || 0;
    const cost = getBulkBuyCost(buildingId, count, quantity);

    if (state.stardust < cost) return false;

    state.stardust -= cost;
    state.buildings[buildingId] = count + quantity;
    state.stats.totalBuildingsPurchased += quantity;

    return true;
}

/**
 * Sell one building at 50% of its original purchase cost.
 * Always sells one at a time to prevent accidents.
 */
export function getSellPrice(buildingId) {
    const count = state.buildings[buildingId] || 0;
    if (count <= 0) return 0;
    // Sell price = 50% of what the LAST building cost
    const lastBuildingCost = getBuildingCost(buildingId, count - 1);
    return Math.floor(lastBuildingCost * 0.5);
}

export function sellBuilding(buildingId) {
    const count = state.buildings[buildingId] || 0;
    if (count <= 0) return false;

    const sellPrice = getSellPrice(buildingId);
    state.stardust += sellPrice;
    state.buildings[buildingId] = count - 1;

    return sellPrice;
}

// --- Upgrade Purchases ---

export function getUpgradeCostDiscount() {
    return collect(state).upgradeCost;
}

export function canAffordUpgrade(upgradeId) {
    const upgrade = getUpgrade(upgradeId);
    if (!upgrade) return false;
    if (state.upgrades.includes(upgradeId)) return false;
    const cost = Math.floor(upgrade.cost * getUpgradeCostDiscount());
    return state.stardust >= cost;
}

/**
 * Whether an upgrade is something the shop sells at all. One whose effect nothing applies yet
 * (effects.js, NOT_YET) is kept off the shelf: the game does not sell what does nothing.
 */
export function isOnTheShelf(upgrade) {
    return !(upgrade.effect && NOT_YET.includes('upgrade:' + upgrade.effect.type));
}

/** Every upgrade that can be bought in this version of the game. */
export function getShelf() {
    return getAllUpgrades().filter(isOnTheShelf);
}

export function isUpgradeUnlocked(upgradeId) {
    const upgrade = getUpgrade(upgradeId);
    if (!upgrade) return false;
    if (state.upgrades.includes(upgradeId)) return false;
    if (!isOnTheShelf(upgrade)) return false;

    // Check unlock condition
    if (upgrade.unlockCondition && !upgrade.unlockCondition(state)) return false;

    // For building upgrades, check the required building count
    if (upgrade.buildingId) {
        const count = state.buildings[upgrade.buildingId] || 0;
        if (count < upgrade.requiredCount) return false;
    }

    return true;
}

export function purchaseUpgrade(upgradeId) {
    const upgrade = getUpgrade(upgradeId);
    if (!upgrade) return false;
    if (state.upgrades.includes(upgradeId)) return false;
    const cost = Math.floor(upgrade.cost * getUpgradeCostDiscount());
    if (state.stardust < cost) return false;

    state.stardust -= cost;
    state.upgrades.push(upgradeId);

    return true;
}

// --- Spacecraft Purchases ---

export function getSpacecraftCostDiscount() {
    return collect(state).shipCost;
}

export function canAffordSpacecraft(spacecraftId) {
    const craft = getSpacecraft(spacecraftId);
    if (!craft) return false;
    if (state.spacecraft.includes(spacecraftId)) return false;

    const cost = Math.floor(craft.cost * getSpacecraftCostDiscount());
    return state.stardust >= cost;
}

export function purchaseSpacecraft(spacecraftId) {
    const craft = getSpacecraft(spacecraftId);
    if (!craft) return false;
    if (state.spacecraft.includes(spacecraftId)) return false;

    const cost = Math.floor(craft.cost * getSpacecraftCostDiscount());

    if (state.stardust < cost) return false;

    state.stardust -= cost;
    state.spacecraft.push(spacecraftId);

    // Unlock associated zones
    for (const zoneId of craft.zones) {
        if (!state.zones[zoneId]) {
            state.zones[zoneId] = { unlocked: true, visited: false, factsRead: [] };
        } else {
            state.zones[zoneId].unlocked = true;
        }
    }

    return true;
}

// --- Zone Exploration ---

export function visitZone(zoneId) {
    const zone = getZone(zoneId);
    if (!zone) return false;
    if (!state.zones[zoneId]?.unlocked) return false;
    if (state.zones[zoneId]?.visited) return false;

    state.zones[zoneId].visited = true;
    state.stats.zonesVisited += 1;

    return true;
}

export function checkZoneDiscoveries() {
    for (const zone of ZONES) {
        if (!state.zones[zone.id]) {
            if (zone.unlockCondition && zone.unlockCondition(state)) {
                state.zones[zone.id] = { unlocked: true, visited: false, factsRead: [] };
            }
        } else if (!state.zones[zone.id].unlocked) {
            if (zone.unlockCondition && zone.unlockCondition(state)) {
                state.zones[zone.id].unlocked = true;
            }
        }
    }
}

// --- Building Unlock Check ---

export function getUnlockedBuildings() {
    const unlocked = [];
    for (let i = 0; i < BUILDING_ORDER.length; i++) {
        if (i === 0) {
            unlocked.push({ id: BUILDING_ORDER[i], status: 'unlocked' });
        } else {
            const prevId = BUILDING_ORDER[i - 1];
            if ((state.buildings[prevId] || 0) >= 1) {
                unlocked.push({ id: BUILDING_ORDER[i], status: 'unlocked' });
            } else {
                unlocked.push({ id: BUILDING_ORDER[i], status: 'silhouette' });
                break;
            }
        }
    }
    return unlocked;
}

// --- Prestige ---

export function getPrestigeThreshold() {
    const base = 500000000; // 500M
    const scaling = Math.pow(1.5, state.prestigeCount);
    return Math.floor(base * scaling);
}

export function getPrestigeReward() {
    // One Cosmic Memory per Big Bang. The design document counts them as the same thing
    // ("at least 5 Cosmic Memory points (prestiges)", GDD 9.1), and a reward that grew with the
    // stardust earned paid millions of points to anyone who waited half an hour before collapsing.
    return 1;
}

export function canPrestige() {
    return state.totalEarned >= getPrestigeThreshold();
}

export function getPrestigeProgress() {
    return Math.min(state.totalEarned / getPrestigeThreshold(), 1);
}

export function performPrestige() {
    if (!canPrestige()) return false;

    const reward = getPrestigeReward();

    // Preserve
    const cosmicMemory = state.cosmicMemory + reward;
    const prestigeCount = state.prestigeCount + 1;
    const achievements = [...state.achievements];
    const totalPlaytime = state.totalPlaytime;
    const settings = { ...state.settings };
    const secretFlags = { ...state.secretFlags };
    const newsHistory = [...state.newsHistory];
    const patronBuffs = state.patronBuffs ? [...state.patronBuffs] : [];
    const patronVisits = state.stats.patronVisits ? { ...state.stats.patronVisits } : {};
    const keepsakes = { ...(state.keepsakes || {}) };
    const heard = { ...(state.heard || {}) };
    const nextAway = state.nextAway || 0;

    // Reset buildings, upgrades, stardust, spacecraft, zones
    state.stardust = 0;
    state.totalEarned = 0;
    state.totalClicks = 0;
    state.buildings = {
        starCursor: 0, observatory: 0, cosmicDistillery: 0, nebulaFarm: 0, pulsarEngine: 0,
        blackHoleTap: 0, wormholePipeline: 0, dysonSwarm: 0, galacticBrewery: 0,
        darkMatterSiphon: 0, multiverseTap: 0,
    };
    state.upgrades = [];
    state.spacecraft = [];
    state.zones = {};

    // Restore persistent data
    state.cosmicMemory = cosmicMemory;
    state.prestigeCount = prestigeCount;
    state.achievements = achievements;
    state.totalPlaytime = totalPlaytime;
    state.settings = settings;
    state.secretFlags = secretFlags;
    state.newsHistory = newsHistory;
    state.patronBuffs = patronBuffs;
    state.keepsakes = keepsakes;
    state.heard = heard;
    state.nextAway = nextAway;
    state.activePatron = null;
    state.lastPatronVisit = clock.now;
    state.stats = { totalBuildingsPurchased: 0, zonesVisited: 0, factsRead: 0, patronVisits };
    state.sessionStart = clock.now;
    state.lastSaved = clock.now;

    return { cosmicMemory, prestigeCount, reward };
}

// --- Achievement Checking ---

const newlyEarned = [];

export function checkAchievements() {
    for (const ach of ACHIEVEMENTS) {
        if (state.achievements.includes(ach.id)) continue;
        try {
            if (ach.condition(state)) {
                state.achievements.push(ach.id);
                newlyEarned.push(ach);
            }
        } catch (e) {
            // Condition may reference undefined state paths
        }
    }
}

export function popNewAchievements() {
    return newlyEarned.splice(0, newlyEarned.length);
}

// --- Milestone News Checking ---

const pendingNews = [];

function checkMilestoneNews() {
    const s = state;
    const triggers = {
        firstClick: s.totalClicks >= 1,
        stardust10: s.totalEarned >= 10,
        firstObservatory: s.buildings.observatory >= 1,
        stardust100: s.totalEarned >= 100,
        firstDistillery: s.buildings.cosmicDistillery >= 1,
        stardust1000: s.totalEarned >= 1000,
        firstNebulaFarm: s.buildings.nebulaFarm >= 1,
        stardust10000: s.totalEarned >= 10000,
        tenOfAny: Object.values(s.buildings).some(c => c >= 10),
        stardust100000: s.totalEarned >= 100000,
        firstSpacecraft: s.spacecraft.length >= 1,
        moonZone: s.zones.moon?.visited,
        stardust1000000: s.totalEarned >= 1000000,
        firstPrestige: s.prestigeCount >= 1,
        fivePrestige: s.prestigeCount >= 5,
    };

    for (const news of MILESTONE_NEWS) {
        if (s.newsHistory.includes(news.trigger)) continue;
        if (triggers[news.trigger]) {
            s.newsHistory.push(news.trigger);
            pendingNews.push(news.text);
        }
    }
}

export function popPendingNews() {
    return pendingNews.splice(0, pendingNews.length);
}

// --- Patron System ---

export function checkPatrons(dt = 0.1) {
    // A patron who is here stays until settle() sees them out
    if (state.activePatron) return;

    // Cooldown between patron visits: 5 minutes
    if (clock.now - state.lastPatronVisit < PATRON_GAP) return;

    // One chance in 200 every tenth of a second, whatever the length of the tick
    if (clock.rng() < 1 - Math.pow(0.995, dt * 10)) {
        const available = getUnlockedPatrons(state);
        // Ensure they aren't the exact same one that just left? (Nah)
        if (available.length > 0) {
            const chosen = available[Math.floor(clock.rng() * available.length)];
            spawnPatron(chosen.id);
        }
    }
}

export function spawnPatron(id) {
    state.activePatron = {
        id: id,
        arrivalTime: clock.now,
        dialogueTriggered: false
    };
    state.lastPatronVisit = clock.now;

    if (!state.stats.patronVisits) state.stats.patronVisits = {};
    state.stats.patronVisits[id] = (state.stats.patronVisits[id] || 0) + 1;
}

/**
 * What a patron leaves when they go, in stardust: so many minutes of everything the brewery
 * earns on its own, so that a tip matters as much late in the game as early, and never more than
 * the patron's own generosity. Ingredients and achievements that raise tips multiply it.
 */
export function getTip(patron) {
    return Math.floor((patron.tipMinutes || 0) * 60 * getIdleIncome() * collect(state).tips);
}

export function departPatron(at = clock.now) {
    if (!state.activePatron) return;
    const patron = getPatron(state.activePatron.id);
    if (patron) {
        // Apply tip!
        if (patron.tipType === 'stardust' && patron.tipMinutes) {
            const tipVal = getTip(patron);
            state.stardust += tipVal;
            state.totalEarned += tipVal;
            pendingNews.push(`Patron '${patron.name}' has left the bar. Left a tip of ${tipVal.toLocaleString()} stardust.`);
        } else if (patron.tipType === 'buff' && patron.buffData && patron.buffData.type === 'offlineMultiplier') {
            // A gift for the next time the bar is left alone: spent by the next absence that pays
            state.nextAway = Math.max(state.nextAway || 0, patron.buffData.value - 1);
            pendingNews.push(`Patron '${patron.name}' left. The taps will run a little faster the next time you are away.`);
        } else if (patron.tipType === 'buff' && patron.buffData) {
            if (!state.patronBuffs) state.patronBuffs = [];
            // Cap at 5 permanent buffs per patron type to avoid infinite scaling
            const count = state.patronBuffs.filter(b => b.sourceId === patron.id).length;
            if (count < 5) {
                state.patronBuffs.push({ ...patron.buffData, sourceId: patron.id });
                pendingNews.push(`Patron '${patron.name}' left. A strange lasting effect remains.`);
            } else {
                pendingNews.push(`Patron '${patron.name}' left. They seem satisfied with their work.`);
            }
        }
    }
    state.activePatron = null;
    state.lastPatronVisit = at;
}

/**
 * What the patron at the bar says when spoken to. The first visit is their first-encounter line.
 * After that they work through the lines whose condition holds, in the order written, each one
 * once; when all of those have been said, one of them again. What has been said is remembered
 * across Big Bangs, and a patron says the same thing for the whole of one visit.
 * Returns { id, text }, or null if nobody is there.
 */
export function patronLine() {
    const active = state.activePatron;
    const patron = active && getPatron(active.id);
    if (!patron) return null;
    active.dialogueTriggered = true;
    if (active.line) {
        const again = active.line === 'first' ? { id: 'first', text: patron.firstEncounter } : patron.dialogue.find((d) => d.id === active.line);
        if (again) return { id: active.line, text: again.text };
    }
    let pick = { id: 'first', text: patron.firstEncounter };
    if ((state.stats.patronVisits?.[active.id] || 0) > 1) {
        const can = patron.dialogue.filter((d) => { try { return d.cond(state); } catch (e) { return false; } });
        if (!state.heard) state.heard = {};
        const heard = state.heard[active.id] || (state.heard[active.id] = []);
        const fresh = can.find((d) => !heard.includes(d.id));
        const line = fresh || can[Math.floor(clock.rng() * can.length)];
        if (line) {
            if (fresh) heard.push(line.id);
            pick = { id: line.id, text: line.text };
        }
    }
    active.line = pick.id;
    return pick;
}
