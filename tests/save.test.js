// A save must never be lost and never be broken by an update. tests/fixtures holds a save from every
// version of the format: when a release changes what a save means, add its save there and its
// expectations here, and leave the old ones alone.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../js/state.js';
import * as save from '../js/save.js';
import { fakeStorage, fresh, T0 } from './helpers.js';

const KEY = 'nebula-brewery-save', BACKUPS = 'nebula-brewery-backups', UNREADABLE = 'nebula-brewery-save-unreadable';
const DAY = 86400000;
const fixture = (name) => readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8');
const stored = (store, key = KEY) => JSON.parse(store.get(key));
const b64 = (text) => btoa(unescape(encodeURIComponent(text)));

/** an empty device and a new game, with nothing left over from the test before */
function clean() {
    const store = fakeStorage();
    save.loadGame(T0);                  // nothing to load: this only clears what the last test left set
    fresh();
    return store;
}

/** put a fixture on the device and load it, as the game does when the page opens */
function open(name, now = T0) {
    const store = clean();
    store.set(KEY, fixture(name));
    const loaded = save.loadGame(now);
    if (loaded) S.replaceState(loaded);
    return { store, loaded, report: save.loadReport() };
}

test('the format version only goes up', () => {
    assert.equal(save.SAVE_VERSION, 4, 'changed the version? Add a migration, a fixture and its expectations here.');
});

test('a save from the first minutes of v1.0 loads as it was', () => {
    const { loaded, report } = open('v1.0-first-minutes');
    assert.equal(loaded.stardust, 37);
    assert.equal(loaded.buildings.starCursor, 2);
    assert.deepEqual(loaded.achievements, ['click_firstContact', 'prod_firstLight', 'bldg_stargazer']);
    assert.deepEqual(loaded.keepsakes, {}, 'fields added since v1 get their defaults');
    assert.equal(report.migratedFrom, 1);
    assert.equal(report.audit, undefined, 'nothing to audit');
});

test('a v1.0 midgame save keeps every building, upgrade, ship, place and the patron at the bar', () => {
    const before = JSON.parse(fixture('v1.0-midgame'));
    const { loaded } = open('v1.0-midgame', before.lastSaved + 1000);
    for (const key of ['stardust', 'totalEarned', 'totalClicks', 'totalPlaytime', 'buildings', 'upgrades', 'spacecraft', 'zones', 'achievements', 'newsHistory', 'activePatron', 'stats']) {
        assert.deepEqual(loaded[key], before[key], key);
    }
});

test('a v1.0 save that waited before its Big Bang is audited to one Cosmic Memory per Big Bang', () => {
    const { store, loaded, report } = open('v1.0-waited-before-the-big-bang');
    assert.equal(loaded.cosmicMemory, 1);
    assert.equal(loaded.prestigeCount, 1);
    assert.equal(loaded.keepsakes.memoryBeforeAudit, 28812, 'the old figure is kept');
    assert.deepEqual(report.audit, { before: 28812, after: 1 });
    assert.deepEqual(loaded.secretFlags, {}, 'a save from before there were secrets gets the empty set');
    assert.equal(loaded.zones.theVoid, undefined, "the Void that v1's last ship handed out is taken back");
    assert.ok(loaded.zones.earthOrbit.visited);
    const backup = stored(store, BACKUPS).migration;
    assert.equal(backup.version, 1);
    assert.equal(JSON.parse(backup.raw).cosmicMemory, 28812, 'the save as it was before the update is kept');
    assert.deepEqual(loaded.patronBuffs, [], "the Messenger's gifts that never did anything are taken off the books");
    assert.equal(loaded.nextAway, 0.05, 'and one is honoured: a little extra for the next absence');
});

test('a v2.0.1 save keeps its keepsake and its conversations start empty', () => {
    const { loaded, report } = open('v2.0.1-safety-net');
    assert.equal(report.migratedFrom, 3);
    assert.equal(loaded.keepsakes.memoryBeforeAudit, 28812);
    assert.deepEqual(loaded.heard, {});
    assert.deepEqual(loaded.patronBuffs, [{ type: 'globalProduction', value: 0.05, sourceId: 'darkMatter' }]);
    assert.equal(loaded.nextAway, 0.05);
    assert.equal(loaded.activePatron.id, 'student');
});

test('a v2.0.0 save loads unchanged', () => {
    const before = JSON.parse(fixture('v2.0.0-third-universe'));
    const { loaded, report } = open('v2.0.0-third-universe', before.lastSaved + 1000);
    assert.equal(loaded.cosmicMemory, 2);
    assert.equal(report.migratedFrom, 2);
    assert.equal(report.audit, undefined);
    for (const key of ['stardust', 'buildings', 'upgrades', 'spacecraft', 'zones', 'achievements', 'secretFlags', 'patronBuffs', 'stats']) assert.deepEqual(loaded[key], before[key], key);
});

test('every fixture can be loaded, saved and loaded again without changing', () => {
    for (const name of ['v1.0-first-minutes', 'v1.0-midgame', 'v1.0-waited-before-the-big-bang', 'v2.0.0-third-universe', 'v2.0.1-safety-net']) {
        const { store, loaded } = open(name);
        assert.ok(save.saveGame(), name);
        assert.equal(stored(store).version, save.SAVE_VERSION, name);
        const again = save.loadGame(T0);
        delete again.lastSaved; delete loaded.lastSaved;
        assert.deepEqual(again, { ...loaded, version: save.SAVE_VERSION }, name);
        assert.equal(save.loadReport().migratedFrom, undefined, name + ': already current, nothing to migrate');
    }
});

test('a save from a newer release is neither loaded nor written over', () => {
    const store = clean(), newer = JSON.stringify({ ...S.createInitialState(T0), version: save.SAVE_VERSION + 1, stardust: 555 });
    store.set(KEY, newer);
    assert.equal(save.loadGame(T0), null);
    assert.equal(save.newerSave(), save.SAVE_VERSION + 1);
    assert.equal(save.saveGame(), false);
    assert.equal(save.backupNow('bang'), false);
    assert.equal(store.get(KEY), newer);
    assert.equal(decodeURIComponent(escape(atob(save.storedSave()))), newer, 'the player can still copy it out');
});

test('a save that cannot be read is put aside, and the newest readable backup is used', () => {
    const store = clean();
    S.state.totalClicks = 5230; save.saveGame();
    save.loadGame(T0);                                          // the first visit of a day leaves a backup
    store.set(KEY, '{"stardust": 12, "buildin');                // then the save is cut short, as a full disk might do
    const loaded = save.loadGame(T0 + 5000);
    assert.equal(loaded.totalClicks, 5230, 'back to the backup');
    assert.equal(save.loadReport().recoveredFrom.kind, 'day');
    assert.equal(store.get(UNREADABLE), '{"stardust": 12, "buildin', 'the unreadable text is kept, not thrown away');
});

test('with no backup to fall back on, an unreadable save starts a new game and is still kept', () => {
    const store = clean();
    store.set(KEY, 'not a save at all');
    assert.equal(save.loadGame(T0), null);
    assert.equal(save.loadReport().unreadable, true);
    assert.equal(store.get(UNREADABLE), 'not a save at all');
});

test('a backup is kept on the first visit of each day, three at most', () => {
    const { store } = open('v1.0-first-minutes', T0);
    save.loadGame(T0 + 3600000);                                // later the same day: no second copy
    assert.equal(stored(store, BACKUPS).days.length, 1);
    for (let d = 1; d <= 4; d++) { fresh(); S.state.stardust = 100 * d; save.saveGame(); save.loadGame(T0 + d * DAY); }
    const days = stored(store, BACKUPS).days;
    assert.deepEqual(days.map((x) => x.day), ['2026-01-05', '2026-01-04', '2026-01-03']);
    assert.equal(JSON.parse(days[0].raw).stardust, 400);
});

test('a backup can be restored, and what it replaces becomes a backup itself', () => {
    const store = clean();
    S.state.stardust = 1000; S.state.prestigeCount = 0;
    assert.ok(save.backupNow('bang'));
    S.state.stardust = 5;                                       // the universe after the Big Bang
    save.saveGame();
    const list = save.listBackups();
    assert.deepEqual(list.map((b) => [b.id, b.stardust]), [['bang', 1000]]);
    assert.ok(save.restoreBackup('bang'));
    assert.equal(stored(store).stardust, 1000);
    assert.equal(save.saveGame(), false, 'the page that restored must not save its own state over it before reloading');
    assert.equal(save.loadGame(T0).stardust, 1000);
    assert.equal(save.listBackups().find((b) => b.id === 'replaced').stardust, 5);
    assert.equal(save.restoreBackup('no such backup'), false);
});

test('a save survives being copied out as text and pasted back', () => {
    clean();
    const s = S.state; s.stardust = 4242; s.buildings.observatory = 9; s.keepsakes.memoryBeforeAudit = 7;
    const text = save.exportSave();
    fresh();
    assert.ok(save.importSave(text));
    assert.equal(save.importProblem(), null);
    assert.equal(S.state.stardust, 4242);
    assert.equal(S.state.buildings.observatory, 9);
    assert.equal(S.state.keepsakes.memoryBeforeAudit, 7);
});

test('a save file holds the game and its postcards, and loads on a device that has neither', () => {
    let store = clean();
    const s = S.state; s.stardust = 777; s.spacecraft = ['starHopper'];
    store.set(save.POSTCARDS_KEY, JSON.stringify({ moon: 'data:image/jpeg;base64,AAAA' }));
    const file = save.exportFile();
    assert.equal(JSON.parse(file).game, 'nebula-brewery');

    store = clean();                                            // another device
    assert.ok(save.importFile(file));
    assert.equal(S.state.stardust, 777);
    assert.deepEqual(S.state.spacecraft, ['starHopper']);
    assert.deepEqual(stored(store, save.POSTCARDS_KEY), { moon: 'data:image/jpeg;base64,AAAA' });
    assert.equal(stored(store).version, save.SAVE_VERSION);
});

test('a file holding only the text form of a save loads too, and an old save is migrated on the way in', () => {
    const store = clean();
    S.state.stardust = 1; save.saveGame();
    assert.ok(save.importFile(b64(fixture('v1.0-waited-before-the-big-bang'))));
    assert.equal(S.state.cosmicMemory, 1);
    assert.equal(S.state.keepsakes.memoryBeforeAudit, 28812);
    assert.equal(stored(store).version, save.SAVE_VERSION);
    assert.equal(save.listBackups().find((b) => b.id === 'replaced').stardust, 1, 'the game that was here before the load is kept');
    assert.ok(save.importFile(fixture('v1.0-first-minutes')), 'a bare save object in a file');
    assert.equal(S.state.stardust, 37);
});

test('what is not a save is refused, and says why', (t) => {
    t.mock.method(console, 'error', () => {});          // the refusal is logged; that is not what is being tested
    clean();
    S.state.stardust = 5;
    assert.equal(save.importSave('hello'), false);
    assert.equal(save.importProblem(), 'invalid');
    assert.equal(save.importFile('{"game":"something-else"}'), false);
    assert.equal(save.importProblem(), 'invalid');
    const future = JSON.stringify({ game: 'nebula-brewery', format: 1, save: { ...S.createInitialState(T0), version: 99 } });
    assert.equal(save.importFile(future), false);
    assert.equal(save.importProblem(), 'newer');
    assert.equal(S.state.stardust, 5, 'a refused load changes nothing');
});

test('starting over keeps the old game as a backup', () => {
    const store = clean();
    S.state.stardust = 31337; save.saveGame();
    save.wipeSave();
    assert.equal(store.has(KEY), false);
    assert.equal(S.state.stardust, 0);
    assert.equal(save.listBackups().find((b) => b.id === 'replaced').stardust, 31337);
});

test('times left in the future by a clock that was set back are pulled to now', () => {
    const store = clean();
    const s = S.createInitialState(T0 + 9 * DAY);
    s.activePatron = { id: 'cartographer', arrivalTime: T0 + 9 * DAY, dialogueTriggered: false };
    store.set(KEY, JSON.stringify({ ...s, version: save.SAVE_VERSION }));
    const loaded = save.loadGame(T0);
    assert.equal(loaded.lastSaved, T0);
    assert.equal(loaded.lastPatronVisit, T0);
    assert.equal(loaded.activePatron.arrivalTime, T0);
});

test('when another tab takes the game, this one stops writing', () => {
    const store = clean();
    S.state.stardust = 1; save.saveGame();
    save.freeze();
    S.state.stardust = 2;
    assert.equal(save.saveGame(), false);
    assert.equal(stored(store).stardust, 1);
    save.loadGame(T0);                                          // loading again (a reload) makes this the owner once more
    assert.equal(save.saveGame(), true);
});
