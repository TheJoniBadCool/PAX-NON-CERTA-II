// Run with: node tests/score-thresholds.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const inputs = {
    'victory-points': { value: '24', reportValidity() { return this.valid; }, valid: true },
    'defeat-points': { value: '-24', reportValidity() { return this.valid; }, valid: true }
};
const context = vm.createContext({
    document: { getElementById: id => inputs[id] },
    createResourceStockpiles: () => [],
    PLAYERS: [{ name: 'Red' }, { name: 'Blue' }, { name: 'Green' }, { name: 'Yellow' }],
    logAction() {}
});
vm.runInContext(fs.readFileSync('js/game-state.js', 'utf8'), context);
vm.runInContext(fs.readFileSync('js/objective-rules.js', 'utf8'), context);
vm.runInContext(`
    const gameState = new GameState();
    updateObjectiveScores = () => { gameState.scores = [...testScores]; };
`, context);
const api = vm.runInContext('({ state: gameState, resolveObjectiveRound, readScoreThresholds })', context);
const state = api.state;
assert.equal(state.victoryPoints, 24);
assert.equal(state.defeatPoints, -24);
assert.equal(api.readScoreThresholds().victoryPoints, 24);
inputs['victory-points'].valid = false;
assert.equal(api.readScoreThresholds(), null);
inputs['victory-points'].valid = true;
inputs['defeat-points'].valid = false;
assert.equal(api.readScoreThresholds(), null);
inputs['defeat-points'].valid = true;

function resolve(scores) {
    context.testScores = scores;
    return api.resolveObjectiveRound();
}
state.activePlayers = [true, true, false, false];
let result = resolve([23, -23, 100, -100]);
assert.equal(result.winners.length, 0);
assert.equal(state.eliminated[1], false);
result = resolve([24, -24, 100, -100]);
assert.deepEqual(Array.from(result.winners), [0]);
assert.equal(state.eliminated[1], true);

state.eliminated = [false, false, false, false];
state.victoryPoints = 7;
state.defeatPoints = -11;
result = resolve([6, -10, 0, 0]);
assert.equal(result.winners.length, 0);
assert.equal(state.eliminated[1], false);
result = resolve([7, -11, 0, 0]);
assert.deepEqual(Array.from(result.winners), [0]);
assert.equal(state.eliminated[1], true);
result = resolve([8, 0, 0, 0]);
assert.equal(state.eliminated[1], true, 'Elimination stays permanent');

state.eliminated = [false, false, false, false];
result = resolve([7, 9, 0, 0]);
assert.deepEqual(Array.from(result.winners), [0, 1], 'Simultaneous winners share victory');
state.eliminated = [false, false, false, false];
result = resolve([-11, -12, 0, 0]);
assert.equal(result.draw, true);

console.log('Score threshold checks passed.');
