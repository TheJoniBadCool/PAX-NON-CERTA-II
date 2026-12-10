// Run with: node tests/bot-missions.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const context = vm.createContext({ console });
for (const name of ['constants', 'models', 'game-state', 'map-geometry', 'board-utils', 'battle-rules',
    'mission-rules', 'retreat-rules', 'prisoner-rules', 'bot-observation', 'bot-players']) {
    vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context);
}
vm.runInContext(`
    const gameState = {};
    function logAction() {}
    function escapeHtml(value) { return String(value); }
    function setupBotMission(size) {
        Object.assign(gameState, {
            boardSize: size, round: 1, phase: 'PLANNING', multiplayer: true,
            fogSight: 'small', turnIndex: 0,
            board: Array.from({ length: size }, () => Array(size).fill(null)),
            biomes: Array.from({ length: size }, () => Array(size).fill('plains')),
            activePlayers: [true, true, false, false], eliminated: [false, false, true, true],
            diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
            provinceResources: Array(16).fill(null),
            provinceFood: Array(16).fill(null), provinceFoodOwners: Array(16).fill(null),
            scores: [0, 0, 0, 0], resources: [{ food: 4, wood: 4 }, {}, {}, {}],
            showResourcesToOthers: false, objectives: [[], [], [], []],
            builderProgress: Array.from({ length: 4 }, () => ({ castles: [], resources: [] })),
            missionPoints: [0, 0, 0, 0],
            missionBatches: [{ startRound: 1, expiresRound: 12, missions: [{
                kind: 'hold-province', status: 'active', targetUnit: { id: 'horse' },
                province: 5, required: 4, streak: 0, points: 2
            }], completedMissions: [] }, null, null, null],
            luckyCards: [[], [], [], []], objectiveIntel: [[], [], [], []],
            plans: [[], [], [], []], forceMarch: [[], [], [], []],
            retreating: [[], [], [], []], deadPieces: [[], [], [], []], sieges: []
        });
        gameState.board[1][1] = {
            id: 'traveller', player: 1, type: 'n',
            contents: [{ id: 'horse', player: 1, type: 'n' }]
        };
    }
`, context);

for (const size of [12, 16]) {
    context.size = size;
    vm.runInContext('setupBotMission(size)', context);
    for (let round = 1; round <= 12; round++) {
        context.round = round;
        vm.runInContext(`{
            gameState.round = round;
            const order = BotPlayers.plan(getBotObservation(1)).find(entry => entry.pieceId === 'traveller');
            if (order) {
                const piece = gameState.board[order.from[0]][order.from[1]];
                gameState.board[order.from[0]][order.from[1]] = null;
                gameState.board[order.to[0]][order.to[1]] = piece;
            }
            updateMissionProgress(round);
        }`, context);
        if (vm.runInContext('gameState.missionPoints[0]', context) === 2) break;
    }
    assert.equal(vm.runInContext('gameState.missionPoints[0]', context), 2,
        `A bot earns actual mission points on a ${size}x${size} board`);
    assert.equal(vm.runInContext('gameState.missionBatches[0].completedMissions[0].status', context),
        'completed');
    vm.runInContext(`{
        setupBotMission(size);
        const step = size / 4;
        gameState.board[step + 2][step] = { id: 'enemy-tower', player: 2, type: 'r',
            contents: [{ id: 'enemy-castle', player: 2, type: 'r', gate: [0, 1] }] };
        gameState.missionBatches[0].missions = [{
            kind: 'raid-count', status: 'active', targetPlayer: 2,
            province: 5, square: [step + 1, step + 1], required: 4, turns: 0, points: 3
        }];
    }`, context);
    for (let round = 1; round <= 12; round++) {
        context.round = round;
        vm.runInContext(`{
            gameState.round = round;
            const order = BotPlayers.plan(getBotObservation(1)).find(entry => entry.pieceId === 'traveller');
            if (order) {
                const piece = gameState.board[order.from[0]][order.from[1]];
                gameState.board[order.from[0]][order.from[1]] = null;
                gameState.board[order.to[0]][order.to[1]] = piece;
            }
            updateMissionProgress(round);
        }`, context);
        if (vm.runInContext('gameState.missionPoints[0]', context) === 3) break;
    }
    assert.equal(vm.runInContext('gameState.missionPoints[0]', context), 3,
        `A bot completes a real raid mission on a ${size}x${size} board`);
    vm.runInContext(`{
        setupBotMission(size);
        gameState.round = 11;
        gameState.missionBatches[0].missions = [
            { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'horse' },
                square: [1, 2], required: 1, streak: 0, points: 2 },
            { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'horse' },
                square: [1, 1], required: 6, streak: 1, points: 1 }
        ];
        const order = BotPlayers.plan(getBotObservation(1)).find(entry => entry.pieceId === 'traveller');
        if (!order || order.to[0] !== 1 || order.to[1] !== 2) {
            throw new Error('Bot did not leave the infeasible hold for the achievable mission');
        }
        gameState.board[1][2] = gameState.board[1][1];
        gameState.board[1][1] = null;
        finishMissionRound(11);
        gameState.round = 12;
        finishMissionRound(12);
    }`, context);
    assert.equal(vm.runInContext('gameState.missionPoints[0]', context), 2,
        `A bot earns available points instead of holding an impossible mission on a ${size}x${size} board`);
    vm.runInContext(`{
        setupBotMission(size);
        const unit = { id: 'enemy', player: 2, type: 'n' };
        gameState.missionBatches[0].missions = [
            { kind: 'capture-unit', status: 'active', targetPlayer: 2,
                targetUnit: { id: 'enemy' }, points: 3 },
            { kind: 'kill-unit', status: 'active', targetPlayer: 2,
                targetUnit: { id: 'enemy' }, points: 3 }
        ];
        if (BotPlayers.captureFate(getBotObservation(1), unit) !== 'keep') {
            throw new Error('Bot failed to retain the capture target');
        }
        gameState.phase = 'RESOLVING';
        gameState.captureRecipient = gameState.board[1][1];
        gameState.pendingCapture = { id: 'capture', player: 1, contents: [unit], destination: [1, 1] };
        if (!decideCapture(1, 'capture', unit.id, 'keep')) throw new Error('Capture rejected');
        updateMissionProgress(1);
        gameState.round = 2;
        gameState.phase = 'PLANNING';
        const action = BotPlayers.plan(getBotObservation(1)).find(order => order.unitId === 'enemy');
        if (action?.prisonerAction !== 'execute') throw new Error('Bot failed to pursue the kill after capture');
        gameState.plans[0] = [action];
        resolvePrisonerPlans();
        updateMissionProgress(2);
    }`, context);
    assert.equal(vm.runInContext('gameState.missionPoints[0]', context), 6,
        `A bot earns capture and later kill points on a ${size}x${size} board`);
    vm.runInContext(`{
        setupBotMission(size);
        const prisoner = { id: 'enemy-royal', player: 1, type: 'q', originalPlayer: 2,
            prisonerOf: 1, prisonerSinceRound: 1 };
        gameState.board[1][1].contents.push(prisoner);
        gameState.missionBatches[0].missions = [
            { kind: 'hold-prisoner', status: 'active', targetPlayer: 2, streak: 0,
                targetUnit: { id: prisoner.id }, points: 3 },
            { kind: 'kill-royal', status: 'active', targetPlayer: 2,
                targetUnit: { id: prisoner.id }, points: 5 }
        ];
        for (let round = 1; round <= 9; round++) {
            gameState.round = round;
            if (BotPlayers.plan(getBotObservation(1)).some(order => order.prisonerAction)) {
                throw new Error('Bot abandoned the hold before earning its points');
            }
            updateMissionProgress(round);
        }
        gameState.round = 10;
        const action = BotPlayers.plan(getBotObservation(1)).find(order => order.unitId === prisoner.id);
        if (action?.prisonerAction !== 'execute') throw new Error('Bot did not pursue the remaining kill');
        gameState.plans[0] = [action];
        resolvePrisonerPlans();
        updateMissionProgress(10);
    }`, context);
    assert.equal(vm.runInContext('gameState.missionPoints[0]', context), 8,
        `A bot earns hold and higher-value kill points on a ${size}x${size} board`);
    vm.runInContext(`{
        setupBotMission(size);
        const prisoner = { id: 'enemy', player: 1, type: 'n', originalPlayer: 2,
            prisonerOf: 1, prisonerSinceRound: 0 };
        gameState.board[1][1].contents.push(prisoner);
        gameState.missionBatches[0].missions = [
            { kind: 'release-prisoner', status: 'active', targetPlayer: 2,
                targetUnit: { id: prisoner.id }, points: 5 },
            { kind: 'kill-unit', status: 'active', targetPlayer: 2,
                targetUnit: { id: prisoner.id }, points: 3 }
        ];
        const action = BotPlayers.plan(getBotObservation(1)).find(order => order.unitId === prisoner.id);
        if (action?.prisonerAction !== 'release') throw new Error('Bot did not choose the higher-value release');
        gameState.plans[0] = [action];
        resolvePrisonerPlans();
        updateMissionProgress(1);
        if (gameState.retreating[1][0]?.contents[0].id !== prisoner.id) {
            throw new Error('Released prisoner did not enter the normal retreat');
        }
    }`, context);
    assert.equal(vm.runInContext('gameState.missionPoints[0]', context), 5,
        `A bot earns release points through real prisoner resolution on a ${size}x${size} board`);
}
console.log('Bot mission progress checks passed.');
