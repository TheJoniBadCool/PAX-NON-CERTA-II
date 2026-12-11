// Run with: node tests/river-transition-rules.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const context = vm.createContext({ console });
for (const name of ['constants', 'models', 'game-state', 'board-utils', 'movement-rules', 'planning-rules', 'path-planning']) {
    vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context);
}
const api = vm.runInContext(`
    const gameState = new GameState();
    function isEliminatedPiece() { return false; }
    function hasForceMarchAllowance() { return false; }
    function getSiegeAtSquare() { return null; }
    ({ state: gameState, createUnit, canMoveWholePiece, canMoveHeldUnit,
       getValidMovesForPiece, getHeldSelectionUnavailableReason, detachHeldGroup,
       pathNeedsRest, getPathScheduleRound })
`, context);
const { state } = api;
state.round = 1;
const first = api.createUnit(1, 'n', 'first');
const second = api.createUnit(1, 'q', 'second');
const piece = { id: 'army', player: 1, type: 'n', contents: [first, second] };
state.board = [[piece]];
assert.equal(api.canMoveWholePiece(piece), true);
for (const phase of ['embarking', 'disembarking']) {
    first.riverTransit = { phase, readyRound: 2 };
    assert.equal(api.canMoveWholePiece(piece), false, `${phase} blocks the whole stack`);
    assert.equal(api.canMoveWholePiece(piece, [], true), false, 'Force March cannot bypass waiting');
    assert.equal(api.canMoveHeldUnit(first), false);
    assert.equal(api.canMoveHeldUnit(second), false, 'Other units cannot move independently while the stack waits');
    assert.equal(api.getHeldSelectionUnavailableReason(piece, second, [0, 0]),
        'This stack is embarking or disembarking.', 'Other units cannot split from a waiting stack');
    assert.equal(api.detachHeldGroup({ unitIds: ['second'] }, piece), false);
    assert.equal(api.getValidMovesForPiece(0, 0).length, 0);
}
delete first.riverTransit;
assert.equal(api.canMoveWholePiece(piece), true);
const pawn = api.createUnit(1, 'p', 'pawn');
const prisoner = { ...api.createUnit(1, 'p', 'prisoner'), prisonerOf: 1, originalPlayer: 2 };
piece.contents.push(pawn, prisoner);
state.round = 2;
state.biomes = [['river']];
assert.equal(api.canMoveWholePiece(piece), true, 'Pawn and prisoner stacks can move on water in even rounds');
assert.equal(api.canMoveHeldUnit(pawn), true, 'Pawns can split on water in even rounds');
assert.equal(api.canMoveHeldUnit(prisoner), true, 'Prisoners can split on water in even rounds');
first.riverTransit = { phase: 'embarking', destination: [0, 0], readyRound: 2 };
assert.equal(api.canMoveWholePiece(piece), false, 'Boarding still overrides water mobility');
assert.equal(api.canMoveHeldUnit(pawn), false, 'No unit can split from a waiting boat');
delete first.riverTransit;
assert.equal(api.pathNeedsRest([pawn], 2, [0, 0]), false);
assert.equal(api.getPathScheduleRound({ steps: [{ round: 1, from: [0, 0], to: [0, 0] }] }, [pawn]), 2);
state.biomes = [['plains']];
assert.equal(api.canMoveWholePiece(piece), false, 'Land pawn rest remains unchanged');
assert.equal(api.canMoveHeldUnit(pawn), false);
assert.equal(api.canMoveHeldUnit(prisoner), false);
assert.equal(api.pathNeedsRest([pawn], 2, [0, 0]), true);
assert.equal(api.getPathScheduleRound({ steps: [{ round: 1, from: [0, 0], to: [0, 0] }] }, [pawn]), 3);
state.biomes = [['plains', 'river']];
assert.equal(api.getPathScheduleRound({ steps: [{ round: 1, from: [0, 0], to: [0, 1] }] }, [pawn]), 3,
    'Embarkation reserves a round before a boat can move');
assert.equal(api.getPathScheduleRound({ steps: [{ round: 1, from: [0, 1], to: [0, 0] }] }, [pawn]), 3,
    'Disembarkation reserves a round before a land stack can move');
assert.equal(api.getPathScheduleRound({ steps: [{ round: 2, from: [0, 1], to: [0, 0] }] }, [pawn]), 5,
    'Pawn rest still applies after the disembarkation wait');
console.log('River transition movement checks passed.');
