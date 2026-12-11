// Run with: node tests/river-battles.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const context = vm.createContext({ console });
for (const name of ['constants', 'models', 'game-state', 'board-utils', 'battle-rules']) {
    vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context);
}
const { state, createUnit, getBattleCandidateData } = vm.runInContext(`const gameState = new GameState();
    ({ state: gameState, createUnit, getBattleCandidateData })`, context);
state.biomes = [['river', 'river', 'plains']];
const candidate = (player, types, from, to) => ({
    player, pieceId: `p${player}`, from, to,
    contents: types.map((type, index) => createUnit(player, type, `${player}-${index}`))
});
const strong = candidate(1, ['p', 'p', 'p', 'k'], [0, 0], [0, 1]);
const weak = candidate(2, ['q'], [0, 1], [0, 0]);
const third = candidate(3, ['p'], [0, 1], [0, 1]);
const chances = group => getBattleCandidateData(group).map(entry => entry.probability);
const target = { type: 'TARGET', targetSquare: [0, 1], candidates: [strong, weak] };
assert.deepEqual(Array.from(chances(target)), [0.5, 0.5]);
const lancer = candidate(1, ['p'], [0, 0], [0, 1]);
lancer.contents[0].pawnWeapon = 'spear';
const cavalry = candidate(2, ['n'], [0, 1], [0, 0]);
const riverMatchupData = getBattleCandidateData({
    type: 'TARGET', targetSquare: [0, 1], candidates: [lancer, cavalry]
});
assert.deepEqual(Array.from(riverMatchupData, entry => entry.probability), [0.5, 0.5]);
assert.equal(riverMatchupData[0].matchupBonus, 0, 'River battles ignore type matchup bonuses');
const three = chances({ ...target, candidates: [strong, weak, third] });
three.forEach(chance => assert(Math.abs(chance - 1 / 3) < 1e-10));
assert.deepEqual(Array.from(chances({ type: 'SWAP', candidates: [strong, weak] })), [0.5, 0.5]);
const bankSwap = { type: 'SWAP', candidates: [
    { ...strong, from: [0, 1], to: [0, 2] },
    { ...weak, from: [0, 2], to: [0, 1] }
] };
assert.notEqual(chances(bankSwap)[0], 0.5, 'Riverbank interceptions use ordinary odds');
const land = { ...target, targetSquare: [0, 2] };
assert.notEqual(chances(land)[0], 0.5, 'Land battles use ordinary odds');
const riverData = getBattleCandidateData(target);
const landData = getBattleCandidateData(land);
assert.deepEqual(Array.from(riverData, entry => entry.casualtyProbability),
    Array.from(landData, entry => entry.casualtyProbability), 'River odds do not change casualty rules');
const prisoner = candidate(3, ['p'], [0, 1], [0, 1]);
prisoner.contents[0].prisonerOf = 3;
assert.deepEqual(Array.from(chances({ ...target, candidates: [strong, prisoner] })), [1, 0]);
const waiting = candidate(1, ['p', 'p'], [0, 2], [0, 2]);
waiting.contents[0].riverTransit = { phase: 'embarking', destination: [0, 1], readyRound: 2 };
const equalEnemy = candidate(2, ['p', 'p'], [0, 2], [0, 2]);
let waitingData = getBattleCandidateData({
    type: 'TARGET', targetSquare: [0, 2], candidates: [waiting, equalEnemy]
});
assert.equal(waitingData[0].riverTransitionPenalty, 0.1);
assert(Math.abs(waitingData[0].probability - 0.4) < 1e-10,
    'Only the transitioning share of a combined land defence is penalized');
waiting.contents[1].riverTransit = { phase: 'disembarking', readyRound: 2 };
waitingData = getBattleCandidateData({
    type: 'TARGET', targetSquare: [0, 2], candidates: [waiting, equalEnemy]
});
assert(Math.abs(waitingData[0].probability - 0.3) < 1e-10,
    'Both embarking and disembarking units receive the penalty');
const eliteOpponent = candidate(2, ['q'], [0, 2], [0, 2]);
waitingData = getBattleCandidateData({
    type: 'TARGET', targetSquare: [0, 2], candidates: [waiting, eliteOpponent]
});
assert(Math.abs(waitingData[0].probability - 0.8) < 1e-10,
    'Transition penalties apply even when only one side has counted units');
console.log('River battle tests passed.');
