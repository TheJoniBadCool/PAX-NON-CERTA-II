// Run with: node tests/sea-army-consumers.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const elements = new Map();
const context = vm.createContext({
    console, escapeHtml: value => String(value),
    document: {
        getElementById(id) {
            if (!elements.has(id)) elements.set(id, { innerHTML: '', addEventListener() {} });
            return elements.get(id);
        }
    },
    logAction() {}, renderRetreatTable() {}, syncSieges() {},
    getSiegeAtSquare: () => null,
    isPubliclyVisiblePiece: () => true,
    isPlayerImmobilized: () => false,
    isPassableSquare: () => true,
    getAdjacentMoves: () => [],
    getTerritoriesInRange: () => [{ square: [4, 1], distance: 1 }]
});
for (const name of ['constants', 'models', 'game-state', 'board-utils', 'battle-rules',
    'mission-rules', 'objective-rules', 'prisoner-rules', 'mercenaries', 'capital-rules',
    'allied-resolution', 'status-ui', 'retreat-rules']) {
    vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context);
}
context.isPubliclyVisiblePiece = () => true;
const api = vm.runInContext(`const gameState = new GameState(); ({
    state: gameState, createUnit, getMissionBoardUnits, updateMissionProgress,
    updateObjectiveScores, recordPacifistAttack, getMercenaryTargets, placeMercenary,
    expireMercenaryContracts, managePrisoner, resolvePrisonerPlans,
    releaseAlliancePrisoners, addSharedSquareConflicts, renderPrisoners,
    getOwnedCapitalTowers, processRetreatsAtRoundStart, getBattleCandidateData
})`, context);
const state = api.state;
state.boardSize = 4;
state.board = Array.from({ length: 4 }, () => Array(4).fill(null));
state.biomes = Array.from({ length: 4 }, () => Array(4).fill('plains'));
state.seaEnabled = true;
state.seaBoard = [null, null];
const queen = api.createUnit(1, 'q', 'sea-queen');
queen.riverTransit = { phase: 'arrival', boatId: 'boat', readyRound: 1 };
state.seaBoard[0] = { id: 'boat', player: 1, type: 'q', contents: [queen] };
assert.deepEqual(Array.from(api.getMissionBoardUnits(), entry => Array.from(entry.square)), [[4, 0]]);
assert.equal(api.getMercenaryTargets(1)[0].piece.id, 'boat');
assert.equal(api.getOwnedCapitalTowers(1).length, 0, 'Sea armies do not provide a capital');

state.objectives[0] = [
    { kind: 'royal-death-penalty', unitIds: [queen.id], points: -6, completed: false },
    { kind: 'army', points: 4 },
    { kind: 'pacifist', points: 4 }
];
api.updateObjectiveScores();
assert.equal(state.objectives[0][0].completed, false, 'A royal at sea is still alive');
assert.equal(state.objectives[0][1].completed, true, 'Sea combat units count for Powerful');
api.recordPacifistAttack(1, 2, [4, 0]);
assert.equal(state.objectives[0][2].attackedPlayer, true, 'Sea is outside owned provinces');
state.objectives[0][2].attackedPlayer = false;
api.recordPacifistAttack(1, 2, [4, 20]);
assert.equal(state.objectives[0][2].attackedPlayer, false, 'Invalid sea references are rejected');

state.missionBatches[0] = {
    startRound: 1, expiresRound: 12, missions: [{
        kind: 'hold-nearby', targetUnit: { id: queen.id }, square: [4, 0],
        required: 1, streak: 0, points: 2, status: 'active'
    }]
};
api.updateMissionProgress(1);
assert.equal(state.missionPoints[0], 2, 'Named sea mission targets progress normally');

state.multiplayer = true;
state.mercenaryContracts = [{
    companyId: 'A', player: 1, unitId: 'sea-mercenary', expiresRound: 13, pendingPlacement: true
}];
assert.equal(api.placeMercenary(1, 'A', 'boat'), null);
const mercenary = state.seaBoard[0].contents.find(unit => unit.id === 'sea-mercenary');
assert.deepEqual(JSON.parse(JSON.stringify(mercenary.riverTransit)),
    JSON.parse(JSON.stringify(queen.riverTransit)), 'Mercenaries inherit the target boat state');
state.round = 13;
state.seaBoard[1] = { id: 'expired-only', player: 1, type: 'p', contents: [mercenary] };
api.expireMercenaryContracts();
assert.equal(state.seaBoard[0].contents.length, 1, 'Expired sea mercenaries are removed');
assert.equal(state.seaBoard[1], null, 'An expired final mercenary clears its sea square');

const captive = {
    ...api.createUnit(1, 'p', 'sea-prisoner'), prisonerOf: 1, originalPlayer: 2
};
state.seaBoard[0].contents.push(captive);
api.renderPrisoners();
assert.match(elements.get('prisoners-p1').innerHTML, /prisoner-unit/, 'Sea prisoners appear in status');
assert.equal(api.managePrisoner(1, captive.id, 'release'), true);
assert.deepEqual(Array.from(state.plans[0][0].from), [4, 0]);
state.phase = 'RESOLVING';
api.resolvePrisonerPlans();
assert.equal(state.seaBoard[0].contents.length, 1);
assert.equal(state.retreating[1].length, 1, 'Released sea prisoners enter retreat');
state.seaBoard[0].contents.push({ ...captive, id: 'alliance-captive' });
api.releaseAlliancePrisoners(1, 2);
assert.equal(state.seaBoard[0].contents.length, 1, 'Alliance release scans sea');
assert.equal(state.retreating[1].length, 2);

const enemy = { id: 'enemy-boat', player: 2, contents: [api.createUnit(2, 'p', 'enemy')] };
state.seaBoard[0] = [state.seaBoard[0], enemy];
const groups = [];
api.addSharedSquareConflicts(groups, []);
assert.equal(groups.length, 1, 'Hostile shared sea armies fight');
assert.deepEqual(Array.from(groups[0].targetSquare), [4, 0]);
const battle = api.getBattleCandidateData(groups[0]);
assert.deepEqual(Array.from(battle, entry => entry.probability), [0.5, 0.5]);
const swap = api.getBattleCandidateData({
    type: 'SWAP', candidates: groups[0].candidates.map((candidate, index) => ({
        ...candidate, from: index ? [0, 0] : [4, 0], to: index ? [4, 0] : [0, 0]
    }))
});
state.biomes[0][0] = 'river';
const waterSwap = api.getBattleCandidateData({
    type: 'SWAP', candidates: swap.map(entry => entry.candidate)
});
assert.deepEqual(Array.from(waterSwap, entry => entry.probability), [0.5, 0.5],
    'River-mouth swaps use shared water odds');
state.biomes[0][0] = 'plains';
const bankBattle = api.getBattleCandidateData({
    type: 'TARGET', targetSquare: [0, 0], candidates: groups[0].candidates.map(candidate => ({
        ...candidate,
        contents: candidate.contents.map(unit => ({
            ...unit, type: 'p',
            ...(candidate.player === 1 ? { riverTransit: { phase: 'disembarking' } } : {})
        }))
    }))
});
assert.equal(bankBattle[0].riverTransitionPenalty, 0.2, 'Sea disembarkation keeps the land penalty');
assert(Math.abs(bankBattle[0].probability - 0.3) < 1e-10);

state.retreating[1] = [];
state.round += 3;
api.processRetreatsAtRoundStart();
assert.equal(state.seaBoard[1]?.player, undefined, 'No pending army creates sea contents');
state.retreating[0] = [{
    id: 'returning', player: 1, contents: [queen], battleSquare: [4, 0], reentryRound: state.round
}];
api.processRetreatsAtRoundStart();
assert.equal(state.seaBoard[1].id, 'returning', 'Retreat recovery can return to sea');
assert.equal(state.seaBoard[1].contents[0].riverTransit.phase, 'arrival');
assert.equal(state.board.length, 4, 'Sea processing never appends to the physical land board');
console.log('Sea army consumer tests passed.');
