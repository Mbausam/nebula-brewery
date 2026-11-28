// The data files are where most of the game lives, and where its bugs have lived too: a patron whose
// unlock condition named a variable that did not exist, an upgrade id spelt two ways, an effect the
// engine never applied. Each of those is one of the checks below.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BUILDINGS, BUILDING_ORDER } from '../js/data/buildings.js';
import { CLICK_UPGRADES, BUILDING_UPGRADES, GLOBAL_UPGRADES, SPACE_TECH_UPGRADES, getAllUpgrades } from '../js/data/upgrades.js';
import { SPACECRAFT } from '../js/data/spacecraft.js';
import { ZONES } from '../js/data/zones.js';
import { ACHIEVEMENTS } from '../js/data/achievements.js';
import { PATRONS } from '../js/data/patrons.js';
import { GENERAL_NEWS, PATRON_NEWS, PRESTIGE_NEWS, MILESTONE_NEWS, ZONE_DISPATCHES } from '../js/data/news.js';
import { PLACES } from '../js/scenes/places.js';
import { fresh, maxed, conditions } from './helpers.js';

const source = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const sorted = (list) => [...new Set(list)].sort();

function unique(what, ids) {
    const seen = new Set();
    for (const id of ids) {
        assert.ok(id, `${what}: something has no id`);
        assert.ok(!seen.has(id), `${what}: "${id}" is used twice`);
        seen.add(id);
    }
}
function onlyKeys(what, items, allowed) {
    for (const item of items) for (const key of Object.keys(item)) assert.ok(allowed.includes(key), `${what} "${item.id || item.name || item.trigger}" has an unknown key "${key}" (a typo?)`);
}

test('every id is used once', () => {
    unique('buildings', BUILDINGS.map((b) => b.id));
    unique('upgrades', getAllUpgrades().map((u) => u.id));
    unique('spacecraft', SPACECRAFT.map((c) => c.id));
    unique('zones', ZONES.map((z) => z.id));
    unique('achievements', ACHIEVEMENTS.map((a) => a.id));
    unique('patrons', PATRONS.map((p) => p.id));
    unique('milestone headlines', MILESTONE_NEWS.map((m) => m.trigger));
    unique('writing', [...GENERAL_NEWS, ...PATRON_NEWS, ...PRESTIGE_NEWS].map((h) => h.id).concat(ZONES.flatMap((z) => z.realFacts.map((f) => f.id)), PATRONS.flatMap((p) => p.dialogue.map((d) => d.id))));
});

test('every headline, fact and patron line has an id and some text', () => {
    for (const h of [...GENERAL_NEWS, ...PATRON_NEWS, ...PRESTIGE_NEWS]) assert.ok(/^(general|patron|prestige)\.\w+$/.test(h.id) && h.text.length > 10, `headline ${h.id}`);
    for (const z of ZONES) for (const f of z.realFacts) assert.ok(f.id.startsWith(z.id + '.') && f.text.length > 20, `fact ${f.id} of ${z.id}`);
    for (const p of PATRONS) for (const d of p.dialogue) assert.ok(d.id.startsWith(p.id + '.') && d.text.length > 10, `line ${d.id} of ${p.id}`);
});

test('no condition throws on a brand new game', () => {
    const state = fresh();
    for (const [name, condition] of conditions()) assert.doesNotThrow(() => condition(state), `${name} cannot be evaluated on a new game`);
});

test('everything can happen: every condition is met in a game where all is done', () => {
    const state = maxed();
    for (const [name, condition] of conditions()) {
        let met;
        assert.doesNotThrow(() => { met = condition(state); }, `${name} cannot be evaluated`);
        assert.ok(met, `${name} can never be met: is an id misspelt?`);
    }
});

test('everything named exists', () => {
    const zones = new Set(ZONES.map((z) => z.id)), buildings = new Set(BUILDINGS.map((b) => b.id));
    assert.deepEqual(sorted(BUILDING_ORDER), sorted([...buildings]), 'BUILDING_ORDER and BUILDINGS list different buildings');
    for (const c of SPACECRAFT) for (const z of c.zones) assert.ok(zones.has(z), `${c.id} flies to "${z}", which is not a zone`);
    for (const u of BUILDING_UPGRADES) assert.ok(buildings.has(u.buildingId), `${u.id} upgrades "${u.buildingId}", which is not a building`);
    for (const u of SPACE_TECH_UPGRADES) if (u.effect.buildingId) assert.ok(buildings.has(u.effect.buildingId), `${u.id} names "${u.effect.buildingId}"`);
    for (const a of ACHIEVEMENTS) if (a.bonus?.buildingId) assert.ok(buildings.has(a.bonus.buildingId), `${a.id} names "${a.bonus.buildingId}"`);
    for (const z of Object.keys(ZONE_DISPATCHES)) assert.ok(zones.has(z), `a dispatch is filed under "${z}", which is not a zone`);
    for (const z of ZONES) assert.ok(PLACES[z.id] && PLACES[z.id].km > 0 && PLACES[z.id].scene, `${z.id} has no place on the chart (js/scenes/places.js)`);
    const engine = source('js/engine.js'), bar = source('js/ui/bar.js');
    for (const m of MILESTONE_NEWS) assert.ok(new RegExp(`\\b${m.trigger}:`).test(engine), `nothing in engine.js fires the "${m.trigger}" headline`);
    for (const p of PATRONS) assert.ok(new RegExp(`\\b${p.id}\\s*:`).test(bar), `${p.id} has no figure to sit at the bar (js/ui/bar.js)`);
});

/* What the engine does with each kind of effect today. The second list in each pair is effects that
   are written in the data and shown to the player but applied by nothing: release v2.1 empties
   those lists. A kind of effect that appears in neither list is a typo or a forgotten feature. */
test('every effect is one the engine knows', () => {
    const upgrades = [...GLOBAL_UPGRADES, ...SPACE_TECH_UPGRADES].map((u) => u.effect.type);
    assert.deepEqual(sorted(upgrades), sorted([
        'allProduction', 'passiveProduction', 'allZoneBonus', 'buildingMultiplier', 'passiveClick', 'spacecraftDiscount', 'unlockTrappistPlanets',
        /* does nothing yet: */ 'explorationSpeed', 'unlockZones', 'revealUpgrade',
    ]), 'upgrade effects');
    assert.deepEqual(sorted(ZONES.map((z) => z.ingredient.effect)), sorted([
        'allProduction', 'clickValue', 'upgradeCost', 'spacecraftDiscount', 'none',
        /* does nothing yet: */ 'tipIncome', 'offlineCap',
    ]), 'ingredient effects');
    assert.deepEqual(sorted(ACHIEVEMENTS.filter((a) => a.bonus).map((a) => a.bonus.type)), sorted([
        'allProduction', 'clickValue',
        /* does nothing yet: */ 'buildingProduction', 'overnightProduction',
    ]), 'achievement bonuses');
    assert.deepEqual(sorted(PATRONS.filter((p) => p.buffData).map((p) => p.buffData.type)), sorted([
        'globalProduction',
        /* does nothing yet: */ 'offlineMultiplier',
    ]), 'patron buffs');
    assert.deepEqual(sorted(PATRONS.map((p) => p.tipType)), ['buff', 'stardust'], 'patron tips');
});

test('nothing has a key the game does not read (a misspelt key would silently do nothing)', () => {
    onlyKeys('building', BUILDINGS, ['id', 'name', 'baseCost', 'baseProduction', 'isAutoclicker', 'description', 'theme', 'flavorText']);
    onlyKeys('click upgrade', CLICK_UPGRADES, ['id', 'name', 'cost', 'clickValue', 'unlockCondition', 'flavorText']);
    onlyKeys('building upgrade', BUILDING_UPGRADES, ['id', 'buildingId', 'name', 'cost', 'multiplier', 'requiredCount', 'flavorText']);
    onlyKeys('upgrade', [...GLOBAL_UPGRADES, ...SPACE_TECH_UPGRADES], ['id', 'name', 'cost', 'effect', 'unlockCondition', 'flavorText']);
    onlyKeys('spacecraft', SPACECRAFT, ['id', 'name', 'cost', 'range', 'zones', 'specialAbility', 'realInspiration', 'flavorText']);
    onlyKeys('zone', ZONES, ['id', 'name', 'order', 'unlockCondition', 'discoveryText', 'realFacts', 'ingredient', 'upgradeUnlock', 'secret']);
    onlyKeys('ingredient', ZONES.map((z) => ({ id: z.id, ...z.ingredient })), ['id', 'name', 'effect', 'value', 'description', 'revealed']);
    onlyKeys('achievement', ACHIEVEMENTS, ['id', 'name', 'category', 'condition', 'bonus', 'flavorText', 'hidden']);
    onlyKeys('patron', PATRONS, ['id', 'name', 'description', 'drink', 'unlockCondition', 'firstEncounter', 'dialogue', 'tipType', 'tipMultiplier', 'buffData']);
    onlyKeys('patron line', PATRONS.flatMap((p) => p.dialogue), ['id', 'cond', 'text']);
    onlyKeys('milestone headline', MILESTONE_NEWS, ['trigger', 'text', 'oneTime']);
});

test('prices and rates are positive numbers', () => {
    for (const b of BUILDINGS) assert.ok(b.baseCost > 0 && b.baseProduction > 0, b.id);
    for (const u of getAllUpgrades()) assert.ok(u.cost > 0, u.id);
    for (const c of SPACECRAFT) assert.ok(c.cost > 0, c.id);
    for (let i = 1; i < SPACECRAFT.length; i++) assert.ok(SPACECRAFT[i].cost > SPACECRAFT[i - 1].cost, `${SPACECRAFT[i].id} is cheaper than the ship before it`);
});
