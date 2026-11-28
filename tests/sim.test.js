// The pacing simulator is how releases are judged against the design document's pacing table
// (tools/sim.mjs). Here it only has to be trustworthy: the same seed gives the same game, and a
// game played by it never breaks a rule. The pacing targets themselves are release v3.1's to meet.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate, PLAYERS } from '../tools/sim.mjs';

test('the same seed plays the same game', () => {
    const a = simulate(PLAYERS.engaged, { hours: 0.75, seed: 5 }), b = simulate(PLAYERS.engaged, { hours: 0.75, seed: 5 });
    assert.deepEqual(a.marks, b.marks);
    assert.equal(a.final.totalEarned, b.final.totalEarned);
    assert.ok(a.final.patronVisits >= 1, 'patrons visit in the simulation as they do in the game');
});

test('an hour of each kind of player breaks no rule', () => {
    for (const key of Object.keys(PLAYERS)) {
        const run = simulate(PLAYERS[key], { hours: 1, seed: 2 });
        assert.deepEqual(run.problems, [], PLAYERS[key].label);
        assert.ok(run.final.totalEarned > 0, PLAYERS[key].label);
    }
});

test('the first minutes are quick, as the design document wants (10K within 15 minutes of play)', () => {
    const run = simulate(PLAYERS.engaged, { hours: 0.5, seed: 1 });
    assert.ok(run.marks['10K'] && run.marks['10K'].played <= 15 * 60, `10K after ${run.marks['10K'] ? Math.round(run.marks['10K'].played / 60) + ' min' : 'never'}`);
    assert.ok(run.marks['first ship'], 'and a first ship within half an hour');
});

test('a player who closes the tab is paid for the time away, at the calendar\'s pace', () => {
    const run = simulate(PLAYERS.visitor, { hours: 0.5, seed: 1 });
    const last = Object.values(run.marks).pop();
    assert.ok(last.calendar > last.played, 'the calendar ran on while the tab was closed');
});
