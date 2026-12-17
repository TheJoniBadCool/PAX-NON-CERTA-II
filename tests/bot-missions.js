// Run with: node tests/bot-missions.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const context = vm.createContext({ console });
for (const name of ['constants', 'models', 'game-state', 'diplomacy-rules', 'map-geometry', 'board-utils', 'movement-rules', 'battle-rules',
    'mission-rules', 'objective-rules', 'retreat-rules', 'prisoner-rules', 'bot-observation', 'bot-players']) {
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
            victoryPoints: 20,
            showResourcesToOthers: false, objectives: [[], [], [], []],
            builderProgress: Array.from({ length: 4 }, () => ({ castles: [], resources: [] })),
            missionPoints: [0, 0, 0, 0],
            executionCounts: [0, 0, 0, 0],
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
        const map = getTerritoryMap(size);
        const start = map.provinceCells.findIndex(province => province === 5);
        const source = [Math.floor(start / size), start % size];
        const traveller = gameState.board[1][1];
        gameState.board[1][1] = {
            id: 'home-castle', player: 1, type: 'r',
            contents: [{ id: 'home-tower', player: 1, type: 'r',
                castleId: 'home-castle', gate: [0, 1] }]
        };
        gameState.board[source[0]][source[1]] = traveller;
        gameState.missionBatches[0].missions = [{
            kind: 'return-unit', status: 'active', targetUnit: { id: 'horse' },
            province: 0, points: 3
        }];
        for (let round = 1; round <= 12; round++) {
            gameState.round = round;
            const order = BotPlayers.plan(getBotObservation(1)).find(entry =>
                entry.pieceId === 'traveller');
            if (order) {
                const piece = gameState.board[order.from[0]][order.from[1]];
                const destination = gameState.board[order.to[0]][order.to[1]];
                if (destination) destination.contents.push(...piece.contents);
                else gameState.board[order.to[0]][order.to[1]] = piece;
                gameState.board[order.from[0]][order.from[1]] = null;
            }
            updateMissionProgress(round);
            if (gameState.missionPoints[0] === 3) break;
        }
    }`, context);
    assert.equal(vm.runInContext('gameState.missionPoints[0]', context), 3,
        `A bot returns the named unit to its owned destination on a ${size}x${size} board`);
    vm.runInContext(`{
        setupBotMission(size);
        const map = getTerritoryMap(size);
        const target = map.provinceCells.findIndex(province => province === 5);
        const targetSquare = [Math.floor(target / size), target % size];
        gameState.board[targetSquare[0]][targetSquare[1]] = {
            id: 'enemy-castle', player: 2, type: 'r',
            contents: [{ id: 'enemy-tower', player: 2, type: 'r',
                castleId: 'enemy-castle', gate: [0, 1] }]
        };
        gameState.missionBatches[0].missions = [{
            kind: 'enter-enemy-province', status: 'active', targetPlayer: 2,
            targetUnit: { id: 'horse' }, province: 5, points: 3
        }];
        for (let round = 1; round <= 12; round++) {
            gameState.round = round;
            const order = BotPlayers.plan(getBotObservation(1)).find(entry =>
                entry.pieceId === 'traveller');
            if (order) {
                const piece = gameState.board[order.from[0]][order.from[1]];
                const destination = gameState.board[order.to[0]][order.to[1]];
                if (destination) destination.contents.push(...piece.contents);
                else gameState.board[order.to[0]][order.to[1]] = piece;
                gameState.board[order.from[0]][order.from[1]] = null;
            }
            updateMissionProgress(round);
            if (gameState.missionPoints[0] === 3) break;
        }
    }`, context);
    assert.equal(vm.runInContext('gameState.missionPoints[0]', context), 3,
        `A bot enters the named opponent province on a ${size}x${size} board`);
    vm.runInContext(`{
        setupBotMission(size);
        const map = getTerritoryMap(size);
        const start = map.provinceCells.findIndex(province => province === 5);
        const source = [Math.floor(start / size), start % size];
        const home = map.provinceCells.findIndex(province => province === 0);
        const homeSquare = [Math.floor(home / size), home % size];
        const traveller = gameState.board[1][1];
        gameState.board[1][1] = null;
        gameState.board[source[0]][source[1]] = traveller;
        gameState.board[homeSquare[0]][homeSquare[1]] = {
            id: 'fallback-home', player: 1, type: 'r',
            contents: [{ id: 'fallback-tower', player: 1, type: 'r',
                castleId: 'fallback-home', gate: [0, 1] }]
        };
        gameState.missionBatches[0].missions = [{
            kind: 'fallback', status: 'active', units: [{ id: 'horse' }],
            all: false, points: 3
        }];
        for (let round = 1; round <= 12; round++) {
            gameState.round = round;
            const order = BotPlayers.plan(getBotObservation(1)).find(entry =>
                entry.pieceId === 'traveller');
            if (order) {
                const piece = gameState.board[order.from[0]][order.from[1]];
                const destination = gameState.board[order.to[0]][order.to[1]];
                if (destination) destination.contents.push(...piece.contents);
                else gameState.board[order.to[0]][order.to[1]] = piece;
                gameState.board[order.from[0]][order.from[1]] = null;
            }
            updateMissionProgress(round);
            if (gameState.missionPoints[0] === 3) break;
        }
    }`, context);
    assert.equal(vm.runInContext('gameState.missionPoints[0]', context), 3,
        `A bot falls back to owned territory on a ${size}x${size} board`);
    vm.runInContext(`{
        setupBotMission(size);
        const map = getTerritoryMap(size);
        const target = map.provinceCells.findIndex(province => province === 5);
        const targetSquare = [Math.floor(target / size), target % size];
        gameState.board[targetSquare[0]][targetSquare[1]] = {
            id: 'capture-target', player: 2, type: 'r',
            contents: [{ id: 'capture-target-tower', player: 2, type: 'r',
                castleId: 'capture-target' }]
        };
        gameState.missionBatches[0].missions = [{
            kind: 'capture-castle', status: 'active', targetPlayer: 2,
            castleId: 'capture-target', square: targetSquare, points: 3
        }];
        updateMissionProgress(1);
        if (gameState.missionPoints[0] !== 0) {
            throw new Error('Occupying a hostile castle was mistaken for capturing it');
        }
        gameState.board[targetSquare[0]][targetSquare[1]].player = 1;
        gameState.board[targetSquare[0]][targetSquare[1]].contents[0].player = 1;
        updateMissionProgress(2);
    }`, context);
    assert.equal(vm.runInContext('gameState.missionPoints[0]', context), 3,
        `A capture-castle mission scores only after ownership changes on a ${size}x${size} board`);
    vm.runInContext(`{
        setupBotMission(size);
        const step = size / 4;
        gameState.board[step + 2][step] = { id: 'enemy-tower', player: 2, type: 'r',
            contents: [{ id: 'enemy-castle', player: 2, type: 'r', gate: [0, 1] }] };
        gameState.provinceResources[5] = [{
            type: 'wood', productionChance: 1, row: step + 1, column: step + 1
        }];
        gameState.missionBatches[0].missions = [{
            kind: 'raid-count', status: 'active', targetPlayer: 2,
            province: 5, resourceType: 'wood', square: [step + 1, step + 1],
            required: 4, turns: 0, points: 3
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
        const step = size / 4;
        gameState.board[step + 1][step + 1] = gameState.board[1][1];
        gameState.board[1][1] = null;
        gameState.board[step + 2][step] = { id: 'enemy-tower', player: 2, type: 'r',
            contents: [{ id: 'enemy-castle', player: 2, type: 'r', gate: [0, 1] }] };
        gameState.provinceResources[5] = [{
            type: 'wood', productionChance: 1, row: step + 1, column: step + 1
        }];
        gameState.round = 11;
        gameState.missionBatches[0].missions = [
            { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'horse' },
                square: [step + 1, step + 2], required: 1, streak: 0, points: 2 },
            { kind: 'raid-count', status: 'active', targetPlayer: 2, province: 5,
                resourceType: 'wood', square: [step + 1, step + 1],
                required: 4, turns: 1, points: 3 }
        ];
        const order = BotPlayers.plan(getBotObservation(1)).find(entry => entry.pieceId === 'traveller');
        if (!order || order.to[0] !== step + 1 || order.to[1] !== step + 2) {
            throw new Error('Bot did not leave the infeasible last raid for the achievable mission');
        }
        gameState.board[order.to[0]][order.to[1]] = gameState.board[order.from[0]][order.from[1]];
        gameState.board[order.from[0]][order.from[1]] = null;
        finishMissionRound(11);
        gameState.round = 12;
        finishMissionRound(12);
    }`, context);
    assert.equal(vm.runInContext('gameState.missionPoints[0]', context), 2,
        `A bot scores a competing mission instead of an infeasible raid on a ${size}x${size} board`);
    vm.runInContext(`{
        setupBotMission(size);
        const step = size / 4;
        gameState.board[step + 1][step + 1] = gameState.board[1][1];
        gameState.board[1][1] = null;
        gameState.board[step + 2][step] = { id: 'enemy-tower', player: 2, type: 'r',
            contents: [{ id: 'enemy-castle', player: 2, type: 'r', gate: [0, 1] }] };
        gameState.provinceResources[5] = [{ type: 'wood', row: step + 1, column: step + 1,
            productionChance: 0 }];
        gameState.resourceProductionInterval = 4;
        gameState.lastResourceProductionRound = 0;
        gameState.resources[0].wood = 10;
        gameState.missionBatches[0].missions = [
            { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'horse' },
                square: [step + 1, step + 2], required: 1, streak: 0, points: 2 },
            { kind: 'raid', status: 'active', targetPlayer: 2, province: 5,
                resourceType: 'wood', square: [step + 1, step + 1], points: 3 }
        ];
        for (let round = 1; round <= 4; round++) {
            gameState.round = round;
            if (BotPlayers.plan(getBotObservation(1)).some(order => order.pieceId === 'traveller')) {
                throw new Error('Legacy raider left before the production round');
            }
            resolveResourceProduction(round, () => 1);
            updateMissionProgress(round);
        }
        gameState.round = 5;
        if (!BotPlayers.plan(getBotObservation(1)).some(order => order.pieceId === 'traveller')) {
            throw new Error('Legacy raider did not resume the competing mission after scoring');
        }
    }`, context);
    assert.equal(vm.runInContext('gameState.missionPoints[0]', context), 3,
        `A legacy raid scores on a production round even when production fails on a ${size}x${size} board`);
    vm.runInContext(`{
        setupBotMission(size);
        const step = size / 4;
        gameState.board[step + 2][step] = { id: 'enemy-tower', player: 2, type: 'r',
            contents: [{ id: 'enemy-castle', player: 2, type: 'r', gate: [0, 1] }] };
        gameState.provinceResources[5] = [{ type: 'wood', row: step + 1, column: step + 1,
            productionChance: 0 }];
        gameState.resourceProductionInterval = 4;
        gameState.lastResourceProductionRound = 0;
        gameState.resources[0].wood = 10;
        gameState.round = 10;
        gameState.missionBatches[0].missions = [
            { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'horse' },
                square: [1, 2], required: 1, streak: 0, points: 2 },
            { kind: 'raid', status: 'active', targetPlayer: 2, province: 5,
                resourceType: 'wood', square: [step + 1, step + 1], points: 6 }
        ];
        const order = BotPlayers.plan(getBotObservation(1)).find(entry => entry.pieceId === 'traveller');
        if (!order || order.to[0] !== 1 || order.to[1] !== 2) {
            throw new Error('Bot did not choose the achievable mission over the late legacy raid');
        }
        gameState.board[1][2] = gameState.board[1][1];
        gameState.board[1][1] = null;
        for (let round = 10; round <= 12; round++) {
            gameState.round = round;
            resolveResourceProduction(round, () => 1);
            finishMissionRound(round);
        }
    }`, context);
    assert.equal(vm.runInContext('gameState.missionPoints[0]', context), 2,
        `A bot scores a competing mission when a legacy raid misses production on a ${size}x${size} board`);
    vm.runInContext(`{
        setupBotMission(size);
        const step = size / 4;
        gameState.board[2][step + 2] = { id: 'enemy-tower', player: 2, type: 'r',
            contents: [{ id: 'enemy-castle', player: 2, type: 'r', gate: [0, -1] }] };
        gameState.provinceResources[1] = [{ type: 'wood', row: 1, column: step + 1,
            productionChance: 0 }];
        gameState.resourceProductionInterval = 4;
        gameState.lastResourceProductionRound = 0;
        gameState.missionBatches[0].missions = [
            { kind: 'raid', status: 'active', targetPlayer: 2, province: 1,
                resourceType: 'wood', square: [1, step + 1], points: 3 }
        ];
        for (let round = 13 - step; round <= 12; round++) {
            gameState.round = round;
            const order = BotPlayers.plan(getBotObservation(1)).find(entry => entry.pieceId === 'traveller');
            if (!order) throw new Error('Bot did not pursue the attainable legacy raid');
            gameState.board[order.to[0]][order.to[1]] = gameState.board[order.from[0]][order.from[1]];
            gameState.board[order.from[0]][order.from[1]] = null;
            resolveResourceProduction(round, () => 1);
            finishMissionRound(round);
        }
    }`, context);
    assert.equal(vm.runInContext('gameState.missionPoints[0]', context), 3,
        `A legacy raider arriving on the last production round scores on a ${size}x${size} board`);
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
        gameState.round = 9;
        gameState.missionBatches[0].missions = [
            { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'horse' },
                square: [1, 2], required: 1, streak: 0, points: 2 },
            { kind: 'stay-still', status: 'active', targetUnit: { id: 'horse' },
                lastSquare: [1, 1], required: 6, streak: 4, points: 1 }
        ];
        for (let round = 9; round <= 10; round++) {
            gameState.round = round;
            if (BotPlayers.plan(getBotObservation(1)).some(order => order.pieceId === 'traveller')) {
                throw new Error('Bot interrupted an attainable stay-still streak');
            }
            updateMissionProgress(round);
        }
        gameState.round = 11;
        const order = BotPlayers.plan(getBotObservation(1)).find(entry => entry.pieceId === 'traveller');
        if (!order || order.to[0] !== 1 || order.to[1] !== 2) {
            throw new Error('Bot did not resume the competing mission after staying still');
        }
        gameState.board[1][2] = gameState.board[1][1];
        gameState.board[1][1] = null;
        updateMissionProgress(11);
    }`, context);
    assert.equal(vm.runInContext('gameState.missionPoints[0]', context), 3,
        `A bot scores an attainable stay-still streak and its competing mission on a ${size}x${size} board`);
    vm.runInContext(`{
        setupBotMission(size);
        gameState.round = 11;
        gameState.missionBatches[0].missions = [
            { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'horse' },
                square: [1, 2], required: 1, streak: 0, points: 2 },
            { kind: 'stay-still', status: 'active', targetUnit: { id: 'horse' },
                lastSquare: [1, 3], required: 6, streak: 4, points: 1 }
        ];
        const order = BotPlayers.plan(getBotObservation(1)).find(entry => entry.pieceId === 'traveller');
        if (!order || order.to[0] !== 1 || order.to[1] !== 2) {
            throw new Error('Bot retained an infeasible interrupted stay-still streak');
        }
        gameState.board[1][2] = gameState.board[1][1];
        gameState.board[1][1] = null;
        finishMissionRound(11);
        if (gameState.missionBatches[0].missions[0].streak !== 0) {
            throw new Error('A displaced stay-still streak did not reset through mission progress');
        }
        gameState.round = 12;
        finishMissionRound(12);
    }`, context);
    assert.equal(vm.runInContext('gameState.missionPoints[0]', context), 2,
        `A bot scores a competing mission when a displaced stay-still streak cannot finish on a ${size}x${size} board`);
    vm.runInContext(`{
        setupBotMission(size);
        gameState.board[1][3] = gameState.board[1][1];
        gameState.board[1][1] = null;
        gameState.missionBatches[0].missions = [
            { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'horse' },
                square: [2, 1], required: 1, streak: 0, points: 2 },
            { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'horse' },
                square: [1, 3], required: 4, streak: 0, points: 6 }
        ];
        for (let round = 7; round <= 9; round++) updateMissionProgress(round);
        gameState.board[1][1] = gameState.board[1][3];
        gameState.board[1][3] = null;
        gameState.round = 10;
        const order = BotPlayers.plan(getBotObservation(1)).find(entry => entry.pieceId === 'traveller');
        if (!order || order.to[0] !== 2 || order.to[1] !== 1) {
            throw new Error('Bot pursued an interrupted hold instead of the achievable mission');
        }
        gameState.board[2][1] = gameState.board[1][1];
        gameState.board[1][1] = null;
        updateMissionProgress(10);
        if (gameState.missionBatches[0].missions[0].streak !== 0) {
            throw new Error('Interrupted hold did not reset through mission progress');
        }
    }`, context);
    assert.equal(vm.runInContext('gameState.missionPoints[0]', context), 2,
        `A bot earns the attainable mission when an old streak cannot survive travel on a ${size}x${size} board`);
    vm.runInContext(`{
        setupBotMission(size);
        gameState.round = 11;
        gameState.missionBatches[0].missions = [
            { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'horse' },
                square: [1, 3], required: 4, streak: 3, points: 2 }
        ];
        for (let round = 11; round <= 12; round++) {
            gameState.round = round;
            if (BotPlayers.plan(getBotObservation(1)).some(order => order.pieceId === 'traveller')) {
                throw new Error('Bot pursued a hold that cannot finish before removal');
            }
            finishMissionRound(round);
        }
        if (gameState.missionBatches[0].missions.length ||
            gameState.missionBatches[0].completedMissions.length) {
            throw new Error('The infeasible hold did not expire unfinished');
        }
    }`, context);
    assert.equal(vm.runInContext('gameState.missionPoints[0]', context), -2,
        `The real refresh removes the infeasible hold without awarding points on a ${size}x${size} board`);
    vm.runInContext(`{
        setupBotMission(size);
        gameState.round = 11;
        gameState.missionBatches[0].missions = [
            { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'horse' },
                square: [1, 2], required: 5, streak: 3, points: 2 }
        ];
        const order = BotPlayers.plan(getBotObservation(1)).find(entry => entry.pieceId === 'traveller');
        if (!order || order.to[0] !== 1 || order.to[1] !== 2) {
            throw new Error('Bot did not return immediately to preserve the hold streak');
        }
        gameState.board[1][2] = gameState.board[1][1];
        gameState.board[1][1] = null;
        finishMissionRound(11);
        gameState.round = 12;
        if (BotPlayers.plan(getBotObservation(1)).some(entry => entry.pieceId === 'traveller')) {
            throw new Error('Bot abandoned a hold that can score at expiry');
        }
        finishMissionRound(12);
    }`, context);
    assert.equal(vm.runInContext('gameState.missionPoints[0]', context), 2,
        `An immediate return preserves the streak and scores at refresh on a ${size}x${size} board`);
    vm.runInContext(`{
        setupBotMission(size);
        const target = { id: 'named-kill-target', player: 2, type: 'n' };
        const mission = { kind: 'kill-unit', status: 'active', targetPlayer: 2,
            targetUnit: { id: target.id }, points: 4 };
        gameState.missionBatches[0].missions = [mission];
        gameState.board[5][5] = { id: 'target-stack', player: 2, type: 'n', contents: [target] };
        updateMissionProgress(1);
        if (mission.status !== 'active') throw new Error('A living target completed its kill mission');
        gameState.round = 2;
        gameState.board[5][5] = null;
        updateMissionProgress(2);
        if (mission.status !== 'active') throw new Error('A temporarily absent target counted as killed');
        gameState.round = 3;
        gameState.retreating[1] = [{ player: 2, contents: [target] }];
        updateMissionProgress(3);
        if (mission.status !== 'active') throw new Error('A retreating target counted as killed');
        gameState.round = 4;
        gameState.retreating[1] = [];
        gameState.board[1][1].contents.push({ ...target, player: 1,
            originalPlayer: 2, prisonerOf: 1 });
        updateMissionProgress(4);
        if (mission.status !== 'active') throw new Error('A captured target counted as killed');
        gameState.round = 5;
        gameState.board[1][1].contents.pop();
        gameState.deadPieces[1].push(target);
        updateMissionProgress(5);
        if (mission.status !== 'completed' || gameState.missionPoints[0] !== 4) {
            throw new Error('A confirmed dead target did not complete and score its kill mission');
        }
    }`, context);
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
    for (const captureRound of [4, 5]) {
        context.captureRound = captureRound;
        vm.runInContext(`{
            setupBotMission(size);
            gameState.round = captureRound;
            const royal = { id: 'deadline-royal', player: 2, type: 'q' };
            const mission = { kind: 'hold-prisoner', status: 'active', targetPlayer: 2,
                targetUnit: { id: royal.id }, streak: 7, points: 3 };
            gameState.missionBatches[0].missions = [mission];
            const view = getBotObservation(1);
            const goal = { square: [1, 2], weight: 35, mission: view.missions.missions[0] };
            const value = BotPlayers.scoreGoal(view, goal, 1, null);
            if ((value > 0) !== (captureRound === 4)) {
                throw new Error('Prisoner pursuit deadline did not match capture timing');
            }
            gameState.phase = 'RESOLVING';
            gameState.captureRecipient = gameState.board[1][1];
            gameState.pendingCapture = {
                id: 'deadline-capture', player: 1, contents: [royal], destination: [1, 1]
            };
            if (!decideCapture(1, 'deadline-capture', royal.id, 'keep')) {
                throw new Error('Capture rejected');
            }
            for (let round = captureRound; round <= 12; round++) {
                gameState.round = round;
                finishMissionRound(round);
                if (round === captureRound && mission.streak !== 0) {
                    throw new Error('Recapture did not reset the previous custody streak');
                }
            }
        }`, context);
        assert.equal(vm.runInContext('gameState.missionPoints[0]', context),
            captureRound === 4 ? 3 : -2,
            `Prisoner capture in round ${captureRound} ${captureRound === 4 ? 'scores' : 'expires'} on ${size}x${size}`);
        assert.equal(vm.runInContext('gameState.missionBatches[0].missions.length', context), 0,
            'The completed or expired hold is removed at refresh');
    }
    vm.runInContext(`{
        setupBotMission(size);
        const royal = { id: 'bounty-target', player: 2, type: 'q' };
        gameState.objectives[0] = [
            { kind: 'bounty', points: 6, completed: false },
            { kind: 'executioner', points: 4, completed: false }
        ];
        gameState.missionBatches[0].expiresRound = 10;
        gameState.missionBatches[0].missions = [{ kind: 'kill-unit', status: 'active',
            targetPlayer: 2, targetUnit: { id: royal.id }, points: 3 }];
        gameState.phase = 'RESOLVING';
        gameState.captureRecipient = gameState.board[1][1];
        gameState.pendingCapture = { id: 'bounty-capture', player: 1, contents: [royal], destination: [1, 1] };
        const fate = BotPlayers.captureFate(getBotObservation(1), royal);
        if (fate !== 'keep' || !decideCapture(1, 'bounty-capture', royal.id, fate)) {
            throw new Error('Bot did not retain the royal for Bounty');
        }
        for (let round = 1; round <= 9; round++) {
            gameState.round = round;
            gameState.phase = 'PLANNING';
            if (BotPlayers.plan(getBotObservation(1)).some(order => order.prisonerAction)) {
                throw new Error('Bot executed the royal before Bounty scored');
            }
            updateMissionProgress(round);
            gameState.round = round + 1;
            updateObjectiveScores();
            if (round < 9 && gameState.objectives[0][0].completed) {
                throw new Error('Bounty scored before eight full rounds of custody');
            }
        }
        if (!gameState.objectives[0][0].completed || gameState.scores[0] !== 6) {
            throw new Error('Bounty did not score after eight full rounds of custody');
        }
        const action = BotPlayers.plan(getBotObservation(1)).find(order => order.unitId === royal.id);
        if (action?.prisonerAction !== 'execute') throw new Error('Bot did not execute after Bounty scored');
        gameState.plans[0] = [action];
        resolvePrisonerPlans();
        updateMissionProgress(10);
        gameState.round = 11;
        updateObjectiveScores();
        if (gameState.executionCounts[0] !== 1 || gameState.objectives[0][1].completed !== true) {
            throw new Error('The real prisoner execution did not advance and score Executioner');
        }
    }`, context);
    assert.equal(vm.runInContext('gameState.scores[0]', context), 13,
        `A bot scores Bounty before a real prisoner execution advances Executioner on ${size}x${size}`);
    for (const inRetreat of [false, true]) {
        context.inRetreat = inRetreat;
        vm.runInContext(`{
            setupBotMission(size);
            gameState.objectives[0] = [{ kind: 'bounty', points: 6, completed: false }];
            gameState.missionBatches[0].missions = [];
            gameState.committed = [false, false, false, false];
            gameState.lockedPieceIds = new Set();
            const prisoner = { id: 'alliance-royal', player: 1, type: 'q', originalPlayer: 2,
                prisonerOf: 1, prisonerSinceRound: 1 };
            if (inRetreat) {
                gameState.retreating[0] = [{ player: 1, contents: [prisoner], battleSquare: [1, 1] }];
            } else {
                gameState.board[1][1].contents.push(prisoner);
            }
            gameState.diplomacy[0].requestedBy = 1;
            const response = BotPlayers.wantsAlliance(getBotObservation(1), 2) ? 'accept' : 'decline';
            if (response !== 'decline' || applyDiplomacyAction(0, 1, response) !== null) {
                throw new Error('Bot failed to decline an alliance that releases its Bounty royal');
            }
            for (let round = 2; round <= 10; round++) {
                gameState.round = round;
                updateObjectiveScores();
            }
            if (!gameState.objectives[0][0].completed || gameState.scores[0] !== 6) {
                throw new Error('Retained royal did not score Bounty');
            }
            if (applyDiplomacyAction(1, 0, 'request') !== null ||
                !BotPlayers.wantsAlliance(getBotObservation(1), 2) ||
                applyDiplomacyAction(0, 1, 'accept') !== null) {
                throw new Error('Bot did not accept the alliance after Bounty scored');
            }
            updateObjectiveScores();
            if (gameState.scores[0] !== 6 ||
                !gameState.retreating[1].some(entry =>
                    entry.released && entry.contents.some(unit => unit.id === prisoner.id))) {
                throw new Error('Alliance did not release the royal while preserving Bounty points');
            }
        }`, context);
    }
    vm.runInContext(`{
        setupBotMission(size);
        const royal = { id: 'bounty-target', player: 2, type: 'q' };
        gameState.objectives[0] = [{ kind: 'bounty', points: 2, completed: false }];
        gameState.missionBatches[0].expiresRound = 9;
        gameState.missionBatches[0].missions = [{ kind: 'kill-unit', status: 'active',
            targetPlayer: 2, targetUnit: { id: royal.id }, points: 3 }];
        gameState.phase = 'RESOLVING';
        gameState.captureRecipient = gameState.board[1][1];
        gameState.pendingCapture = { id: 'bounty-capture', player: 1, contents: [royal], destination: [1, 1] };
        const fate = BotPlayers.captureFate(getBotObservation(1), royal);
        if (fate !== 'execute' || !decideCapture(1, 'bounty-capture', royal.id, fate)) {
            throw new Error('Bot did not choose the higher-value expiring kill over Bounty');
        }
        updateMissionProgress(1);
        gameState.round = 2;
        updateObjectiveScores();
    }`, context);
    assert.equal(vm.runInContext('gameState.scores[0]', context), 3,
        `A bot scores a higher-value expiring kill instead of Bounty on ${size}x${size}`);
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
    for (const kind of ['hold-unit-group-castle', 'hold-unit-type-castle']) {
        context.kind = kind;
        vm.runInContext(`{
            setupBotMission(size);
            gameState.round = 11;
            gameState.board[1][4] = { id: 'castle', player: 1, type: 'r', contents: [
                { id: 'tower', player: 1, type: 'r', castleId: 'castle', gate: [0, -1] }
            ] };
            const hold = { kind, status: 'active', castleId: 'castle',
                required: 4, streak: 3, points: 6 };
            if (kind === 'hold-unit-group-castle') hold.targetTypes = ['n'];
            else hold.targetType = 'n';
            gameState.missionBatches[0].missions = [
                { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'horse' },
                    square: [2, 1], required: 1, streak: 0, points: 2 },
                hold
            ];
            const order = BotPlayers.plan(getBotObservation(1))
                .find(entry => entry.pieceId === 'traveller');
            if (!order || order.to[0] !== 2 || order.to[1] !== 1) {
                throw new Error('Bot did not select the feasible competing hold');
            }
            gameState.board[2][1] = gameState.board[1][1];
            gameState.board[1][1] = null;
            finishMissionRound(11);
            gameState.round = 12;
            finishMissionRound(12);
        }`, context);
        assert.equal(vm.runInContext('gameState.missionPoints[0]', context), 2,
            `A bot scores a competing hold rather than an infeasible ${kind} on ${size}x${size}`);
        vm.runInContext(`{
            setupBotMission(size);
            gameState.round = 12;
            gameState.board[1][2] = gameState.board[1][1];
            gameState.board[1][1] = null;
            gameState.board[1][3] = { id: 'castle', player: 1, type: 'r', contents: [
                { id: 'tower', player: 1, type: 'r', castleId: 'castle', gate: [0, -1] }
            ] };
            const hold = { kind, status: 'active', castleId: 'castle',
                required: 4, streak: 3, points: 6 };
            if (kind === 'hold-unit-group-castle') hold.targetTypes = ['n'];
            else hold.targetType = 'n';
            gameState.missionBatches[0].missions = [hold];
            const order = BotPlayers.plan(getBotObservation(1))
                .find(entry => entry.pieceId === 'traveller');
            if (!order?.mergeAccepted || order.to[0] !== 1 || order.to[1] !== 3) {
                throw new Error('Bot did not enter the castle in time to preserve the hold');
            }
            gameState.board[1][3].contents.push(...gameState.board[1][2].contents);
            gameState.board[1][2] = null;
            finishMissionRound(12);
        }`, context);
        assert.equal(vm.runInContext('gameState.missionPoints[0]', context), 6,
            `A bot preserves and completes an immediate ${kind} on ${size}x${size}`);
        vm.runInContext(`{
            setupBotMission(size);
            gameState.board[1][3] = { id: 'castle', player: 1, type: 'r', contents: [
                { id: 'tower', player: 1, type: 'r', castleId: 'castle', gate: [0, -1] }
            ] };
            const mission = { kind, status: 'active', castleId: 'castle',
                required: 3, streak: 0, points: 2 };
            if (kind === 'hold-unit-group-castle') mission.targetTypes = ['p', 'n'];
            else mission.targetType = 'n';
            gameState.missionBatches[0].missions = [mission];
        }`, context);
        for (let round = 1; round <= 12; round++) {
            context.round = round;
            vm.runInContext(`{
                gameState.round = round;
                const order = BotPlayers.plan(getBotObservation(1))
                    .find(entry => entry.pieceId === 'traveller');
                if (order) {
                    if (order.isUnmerge) throw new Error('Unexpected split in garrison scenario');
                    const piece = gameState.board[order.from[0]][order.from[1]];
                    const destination = gameState.board[order.to[0]][order.to[1]];
                    gameState.board[order.from[0]][order.from[1]] = null;
                    if (destination) {
                        if (!order.mergeAccepted || order.mergeWithPieceId !== destination.id) {
                            throw new Error('Garrison entry did not request a merge');
                        }
                        destination.contents.push(...piece.contents);
                    } else gameState.board[order.to[0]][order.to[1]] = piece;
                }
                updateMissionProgress(round);
            }`, context);
            if (vm.runInContext('gameState.missionPoints[0]', context) === 2) break;
        }
        assert.equal(vm.runInContext('gameState.missionPoints[0]', context), 2,
            `A bot completes ${kind} on a ${size}x${size} board with simulated movement`);
    }
}
const auditedKinds = [...new Set([...fs.readFileSync('js/mission-rules.js', 'utf8')
    .matchAll(/case '([^']+)':/g)].map(match => match[1]))];
assert.equal(auditedKinds.length, 31, 'The information audit covers every labeled mission schema');
for (const kind of auditedKinds) {
    context.auditedKind = kind;
    vm.runInContext(`{
        setupBotMission(12);
        const ownTarget = ['protect-unit', 'avoid-capture', 'avoid-kill', 'hold-province',
            'return-unit', 'enter-enemy-province', 'hold-nearby', 'stay-still'].includes(auditedKind);
        gameState.missionBatches[0].missions = [{
            kind: auditedKind, status: 'active', points: 4, targetPlayer: 2,
            targetUnit: { id: ownTarget ? 'horse' : 'hidden-target' },
            castleId: 'hidden-castle', siegeId: 'hidden-siege', pieceId: 'traveller',
            province: 5, resourceType: 'wood', square: [10, 10], lastSquare: [1, 1],
            required: 4, streak: 0, turns: 0, units: [{ id: 'horse' }],
            targetTypes: ['n'], targetType: 'n', all: false
        }];
        gameState.board[10][10] = {
            id: 'hidden-stack', player: 2, type: 'n',
            contents: [{ id: 'hidden-target', player: 2, type: 'n', armour: 0 }]
        };
        const before = getBotObservation(1);
        if (before.board[10][10].length) throw new Error('The information-audit target must be hidden');
        const policy = view => {
            const plan = BotPlayers.plan(view);
            return JSON.stringify({
                plan, assignments: plan.goalAssignments,
                alliance: BotPlayers.wantsAlliance(view, 2),
                hostileAction: BotPlayers.mayUseHostileAction(view, 2),
                capture: BotPlayers.captureFate(view, { id: 'hidden-target', player: 2, type: 'n' })
            });
        };
        const decision = policy(before);
        gameState.board[10][10].contents = [
            { id: 'hidden-target', player: 2, type: 'q', armour: 3, experience: 3 },
            { id: 'another-hidden-unit', player: 2, type: 'b' }
        ];
        gameState.retreating[1] = [{ player: 2, contents: [
            { id: 'hidden-custody', player: 2, type: 'k', originalPlayer: 3, prisonerOf: 2 }
        ] }];
        gameState.plans[1] = [{ pieceId: 'hidden-stack', from: [10, 10], to: [10, 9] }];
        gameState.missionBatches[1] = {
            startRound: 1, expiresRound: 12, missions: [{ kind: 'attack-player',
                targetPlayer: 1, status: 'active', points: 100 }]
        };
        gameState.resources[1] = { food: 100, wood: 100, gold: 100 };
        const after = getBotObservation(1);
        if (JSON.stringify(before) !== JSON.stringify(after)) {
            throw new Error(auditedKind + ': hidden mutations changed the observation');
        }
        if (decision !== policy(after)) {
            throw new Error(auditedKind + ': hidden state influenced the mission decision');
        }
    }`, context);
}

vm.runInContext(`{
    setupBotMission(12);
    gameState.biomes = Array.from({ length: 12 }, () => Array(12).fill('mountain'));
    for (let column = 1; column <= 4; column++) gameState.biomes[1][column] = 'plains';
    gameState.biomes[1][2] = 'river';
    gameState.missionBatches[0].missions = [{
        kind: 'hold-nearby', status: 'active', targetUnit: { id: 'horse' },
        square: [1, 4], required: 1, streak: 0, points: 2
    }];
    const piece = gameState.board[1][1];
    const enter = BotPlayers.plan(getBotObservation(1)).find(order => order.pieceId === piece.id);
    if (!enter || enter.to[0] !== 1 || enter.to[1] !== 2) {
        throw new Error('Expected embarkation: ' + JSON.stringify(enter));
    }
    startRiverTransition(piece.contents, 'embarking', piece.id, enter.to);
    gameState.round = 2;
    if (canMoveWholePiece(piece, [], false) || BotPlayers.plan(getBotObservation(1)).some(order =>
        order.pieceId === piece.id)) throw new Error('Embarking stack must wait');
    const departure = getRiverDepartures().find(order => order.pieceId === piece.id);
    if (!departure || departure.to[0] !== 1 || departure.to[1] !== 2) {
        throw new Error('Expected automatic river departure');
    }
    gameState.board[1][1] = null;
    piece.contents.forEach(unit => { delete unit.riverTransit; });
    gameState.board[1][2] = piece;
    gameState.round = 3;
    const leave = BotPlayers.plan(getBotObservation(1)).find(order => order.pieceId === piece.id);
    if (!leave || leave.to[0] !== 1 || leave.to[1] !== 3) throw new Error('Expected disembarkation');
    startRiverTransition(piece.contents, 'disembarking', piece.id);
    gameState.board[1][2] = null;
    gameState.board[1][3] = piece;
    gameState.round = 4;
    if (canMoveWholePiece(piece, [], false) || BotPlayers.plan(getBotObservation(1)).some(order =>
        order.pieceId === piece.id)) throw new Error('Disembarking stack must wait');
    finishRiverDisembarkations();
    gameState.round = 5;
    const onward = BotPlayers.plan(getBotObservation(1)).find(order => order.pieceId === piece.id);
    if (!onward || onward.to[0] !== 1 || onward.to[1] !== 4) {
        throw new Error('Expected onward movement after disembarkation');
    }
    gameState.board[1][3] = null;
    gameState.board[1][4] = piece;
    updateMissionProgress(5);
}`, context);
assert.equal(vm.runInContext('gameState.missionPoints[0]', context), 2,
    'A bot waits for real river transitions and completes a mission with simulated movement');
vm.runInContext(`{
    setupBotMission(12);
    gameState.horde = [true, false, false, false];
    gameState.missionBatches[0].missions = [];
    gameState.resources[0] = { food: 0, wood: 0, gold: 0 };
    gameState.resourceProductionInterval = 1;
    gameState.lastResourceProductionRound = 0;
    gameState.immobilizedUntilRound = [0, 0, 0, 0];
    gameState.retreating[0] = [{
        player: 1, contents: [{ id: 'horde-king', player: 1, type: 'k' }]
    }];
    const site = [1, 3];
    const siteProvince = getProvinceIndex(...site, gameState.boardSize);
    gameState.provinceResources[siteProvince] = {
        type: 'wood', row: site[0], column: site[1], productionChance: 100,
        productionUpgraded: true
    };
    for (let round = 1; round <= 4; round++) {
        gameState.round = round;
        const order = BotPlayers.plan(getBotObservation(1)).find(entry => entry.pieceId === 'traveller');
        if (order) {
            const piece = gameState.board[order.from[0]][order.from[1]];
            gameState.board[order.from[0]][order.from[1]] = null;
            gameState.board[order.to[0]][order.to[1]] = piece;
        }
        resolveResourceProduction(round, () => 0);
    }
}`, context);
assert(vm.runInContext('gameState.resources[0].wood', context) >= 2,
    'A Horde bot reaches a site and stores actual upgraded raid production on its retreating King');
assert.equal(vm.runInContext('gameState.board[1][3]?.id', context), 'traveller',
    'The Horde keeps its raider on the site across production rounds');
console.log('Bot mission progress checks passed.');
