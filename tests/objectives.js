// Run with: node tests/objectives.js
// Mission generation only: node tests/objectives.js --mission-generation
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

function element() {
    const classes = new Set();
    const handlers = {};
    return {
        innerHTML: '', innerText: '', value: '', checked: false, style: {}, handlers, children: [],
        parentElement: { append() {} },
        classList: {
            add: value => classes.add(value),
            remove: value => classes.delete(value),
            contains: value => classes.has(value),
            toggle(value, force) {
                if (force) classes.add(value);
                else classes.delete(value);
            }
        },
        addEventListener(event, handler) { handlers[event] = handler; },
        append() {},
        reportValidity() {
            const number = Number(this.value);
            return this.value !== '' && Number.isSafeInteger(number) &&
                (this.isDefeat ? number < 0 : number > 0);
        },
        setAttribute() {}, removeAttribute() {}, getAttribute() { return 'false'; },
        querySelector() { return element(); }
    };
}
const elements = new Map();
const document = {
    getElementById(id) {
        if (!elements.has(id)) elements.set(id, element());
        return elements.get(id);
    },
    querySelectorAll() { return []; },
    querySelector() { return element(); }
};
const context = vm.createContext({
    document, window: { addEventListener() {} }, console, Math: Object.create(Math),
    setTimeout(fn) { fn(); }, clearTimeout() {}, requestAnimationFrame() {},
    bindBoardInteractions() {}, renderBoard() {}, renderBattleCandidates() {}, renderBattleRolls() {},
    renderBattleLuckyCards() {},
    renderCaptureChoices() {},
    renderCustomSetupBoard() {}, renderCustomSetupPlayers() {},
    renderAllSavedSetups() {}, renderSavedSetups() {}, logAction() {}, logRoundHeader() {},
    Multiplayer: {
        isEditingSetup() { return false; },
        isPendingCommit: () => false,
        getBadge() { return { text: 'Planning', ready: false }; },
        refreshControls() {}, broadcastResolutionStart() {},
        confirmSetup() { context.setupConfirmed = true; },
        async advanceInterceptRound() {},
        beginNextRound() { context.nextRound = true; },
        onGameOver() { context.gameOver = true; }
    }
});
[
    'constants', 'models', 'game-state', 'planning-timer', 'diplomacy-rules', 'setup-utils', 'map-geometry', 'board-utils',
    'capital-rules', 'battle-rules',
    'siege-rules', 'movement-rules', 'planning-rules', 'retreat-rules', 'prisoner-rules', 'objective-rules', 'mission-rules',
    'board-setup', 'starting-position', 'setup-actions', 'resource-purchases', 'mercenaries', 'status-ui',
    'province-food', 'allied-resolution', 'path-planning', 'bot-observation', 'bot-players', 'game'
].forEach(name => vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context));
context.animatePlannedMovements = async () => {};
context.renderMapPreview = () => {};
const api = vm.runInContext(`({
    state: gameState, startNewGame, initializeObjectives, updateObjectiveScores, getObjectiveLabel, getBuilderProgress, reconcileCapitals,
    resolveObjectiveRound, resolveAllMoves, processCollisionGroup, renderObjectives,
    initializeMissions, issueMissionBatches, finishMissionRound, updateMissionProgress,
    getMissionBalanceWeight, chooseWeightedMissionEntry,
    recordMissionBattle, recordMissionAttack, recordMissionRaid, recordMissionCastleOwnership,
    recordMissionSiegeStart, recordMissionSiegeCancel, recordMissionCapture,
    recordMissionPrisonerRelease, recordDefendorCastleLoss,
    recordPacifistAttack, recordPacifistBattle, getProvinceOwners, getProvinceIndex,
    getMissionTargetSquares, getMissionLabel, resolveResourceProduction, registerSiegeStarts,
    getBotObservation, planBot: BotPlayers.plan, getValidMovesForPiece,
    beginCaptureChoices, decideCapture, restorePrisoner, releaseAlliancePrisoners,
    confirmCustomSetup, showCustomSetup, generateCustomMapPreview, isValidSavedSetup,
    queueUnmergePlan, players: PLAYERS,
    getCustomMapSignature, ensureCustomMap, refreshCustomMapPreview,
    getUnitResourceStore, refreshResourceTotals, reconcileProvinceFood, resolveProvinceFood, useLuckyCard,
    getRebelJoinProvinces, settleLatePlayer,
    editCustomSquare, placeCustomPiece, isValidCustomMap,
    getCustomMap: () => customMapPreview?.starting
})`, context);
const state = api.state;
for (const prefix of ['mp-', 'custom-']) {
    document.getElementById(`${prefix}sea-enabled`).checked = false;
    document.getElementById(`${prefix}sea-shape`).value = 'island';
}
const players = api.players;
assert.equal(state.victoryPoints, 24);
assert.equal(state.defeatPoints, -24);
document.getElementById('victory-points').value = '24';
document.getElementById('defeat-points').value = '-24';
document.getElementById('defeat-points').isDefeat = true;

function setup(count = 2) {
    const board = Array.from({ length: 16 }, () => Array(16).fill(null));
    for (let index = 0; index < count; index++) {
        ['r', 'r', 'k', 'q', 'p'].forEach((type, n) => {
            const id = `p${index + 1}-${type}-${n}`;
            const column = [0, 4, 8, 9, 10][n];
            board[index * 4][column] = {
                id, player: index + 1, type,
                contents: [{ id: `${id}-unit`, player: index + 1, type, name: id }]
            };
        });
    }
    return board;
}
function start(count = 2) {
    state.multiplayer = false;
    state.victoryPoints = 20;
    state.defeatPoints = -20;
    api.startNewGame([true, count >= 2, count >= 3, count >= 4], setup(count));
    state.missionBatches = [null, null, null, null];
    state.missionPoints = [0, 0, 0, 0];
    const units = state.board.flat().filter(Boolean).flatMap(piece => piece.contents);
    state.objectives = players.map((player, index) => {
        if (!state.activePlayers[index]) return [];
        const enemy = players.find((other, i) => i !== index && state.activePlayers[i]);
        const king = units.find(unit => unit.player === enemy.id && unit.type === 'k');
        const queen = units.find(unit => unit.player === enemy.id && unit.type === 'q');
        const castle = units.find(unit => unit.player === enemy.id && unit.type === 'r');
        const ownKing = units.find(unit => unit.player === player.id && unit.type === 'k');
        const castleGoal = (unit, kind, points) => ({
            kind, castleId: unit.castleId, castlePlayer: unit.player,
            castleLetter: unit.castleLetter, castleSquare: unit.castleSquare, points
        });
        return [
            { kind: 'defeat', targetPlayer: enemy.id, points: 4 },
            { kind: 'death', unitId: king.id, targetPlayer: enemy.id, unitType: 'king', points: 3 },
            { kind: 'death', unitId: queen.id, targetPlayer: enemy.id, unitType: 'queen', unitName: queen.name, points: 2 },
            castleGoal(castle, 'conquer', 1),
            { kind: 'death', unitId: ownKing.id, targetPlayer: player.id, self: true, label: 'Your king is dead', points: -4 },
            ...units.filter(unit => unit.player === player.id && unit.type === 'r')
                .map(unit => castleGoal(unit, 'lose', -3))
        ].map(objective => ({ ...objective, completed: false }));
    });
    state.scores = [0, 0, 0, 0];
}
function removeType(player, type) {
    state.board.forEach(row => row.forEach((piece, column) => {
        if (!piece || piece.player !== player) return;
        piece.contents = piece.contents.filter(unit => unit.type !== type);
        if (!piece.contents.length) row[column] = null;
    }));
}
function changeCastleOwner(castleId, player) {
    const piece = state.board.flat().find(piece =>
        piece && piece.contents.some(unit => unit.castleId === castleId));
    piece.player = player;
    piece.id += '-captured';
    piece.contents.forEach(unit => {
        unit.player = player;
        unit.id += '-captured';
    });
}

function testMissionGeneration() {
    {
        assert.equal(api.getMissionBalanceWeight(0, 0), 1);
        assert.equal(api.getMissionBalanceWeight(0, 5), 3);
        assert.equal(api.getMissionBalanceWeight(0, 10), 5);
        assert.equal(api.getMissionBalanceWeight(-15, -5), 5, 'Negative totals use the same point gap');
        assert.equal(api.getMissionBalanceWeight(0, 1000), 5, 'Large leads are capped');
        assert.equal(api.getMissionBalanceWeight(10, 0), 1, 'Hostility toward trailing players is not boosted');
        assert.equal(api.getMissionBalanceWeight(10, 0, true), 5);
        assert.equal(api.getMissionBalanceWeight(0, 10, true), 1);
        const weighted = [{ weight: 5 }, { weight: 1 }];
        assert.equal(api.chooseWeightedMissionEntry(weighted, () => 0.8), weighted[0]);
        assert.equal(api.chooseWeightedMissionEntry(weighted, () => 0.9), weighted[1]);

        start(4);
        state.provinceResources = Array.from({ length: 16 }, () => []);
        for (const opponent of [2, 3, 4]) {
            const row = (opponent - 1) * 4;
            state.provinceResources[(opponent - 1) * 4] = [
                { type: 'gold', productionChance: 100, row: row + 1, column: 1 }
            ];
            state.board[0][8].contents.push({
                id: `captive-${opponent}`, type: 'q', player: 1,
                originalPlayer: opponent, prisonerOf: 1
            });
        }
        state.sieges = [2, 3, 4].map(opponent => ({
            id: `siege-${opponent}`, towerSquare: [(opponent - 1) * 4, 0],
            attackers: [{ player: 1, pieceId: 'p1-p-4' }]
        }));
        const hostileKinds = ['attack-player', 'attack-unit', 'kill-unit', 'capture-unit',
            'kill-royal', 'hold-prisoner', 'raid-count', 'capture-castle', 'enter-enemy-province'];
        const helpfulKinds = ['no-attack-player', 'no-siege-castle', 'cancel-siege', 'release-prisoner'];
        const sample = scores => {
            state.scores = scores;
            state.missionBatches = scores.map(() => ({ startRound: 13, missions: [] }));
            state.missionBatches[0] = { startRound: 1, nextMissionCount: 60000, missions: [] };
            let seed = 97531;
            api.issueMissionBatches(13, () => {
                seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
                return seed / 4294967296;
            });
            const counts = new Map();
            for (const mission of state.missionBatches[0].missions) {
                assert.equal(mission.points, Math.max(1, Math.round(state.victoryPoints * 0.05)),
                    `${mission.kind}: every generated mission uses five percent of the victory threshold`);
                const target = mission.kind === 'cancel-siege'
                    ? Number(mission.siegeId.slice(-1)) : mission.targetPlayer;
                const key = `${mission.kind}:${target}`;
                counts.set(key, (counts.get(key) || 0) + 1);
                counts.set(mission.kind, (counts.get(mission.kind) || 0) + 1);
            }
            return counts;
        };
        const assertRatio = (actual, expected, message) =>
            assert(Math.abs(actual / expected - 1) < 0.2, `${message}: got ${actual}, expected ${expected}`);
        const tied = sample([0, 0, 0, 0]);
        for (const kind of [...hostileKinds, ...helpfulKinds]) {
            assertRatio(tied.get(kind) / tied.get('stay-still'), 1, `${kind}: equal-score type odds`);
            assertRatio(tied.get(`${kind}:2`) / tied.get(`${kind}:4`), 1, `${kind}: equal-score targets`);
        }
        for (const scores of [[0, 10, 0, -10], [0, -10, 0, 10]]) {
            const counts = sample(scores);
            const leader = scores[1] > 0 ? 2 : 4;
            const trailing = leader === 2 ? 4 : 2;
            for (const kind of hostileKinds) {
                assertRatio(counts.get(`${kind}:${leader}`) / counts.get(`${kind}:3`), 5,
                    `${kind}: leaders attract hostile targets`);
                assertRatio(counts.get(`${kind}:${trailing}`) / counts.get(`${kind}:3`), 1,
                    `${kind}: non-boosted targets remain possible`);
                assertRatio(counts.get(kind) / counts.get('stay-still'), 7 / 3,
                    `${kind}: type weight averages target weights without compounding`);
            }
            for (const kind of helpfulKinds) {
                assertRatio(counts.get(`${kind}:${trailing}`) / counts.get(`${kind}:3`), 5,
                    `${kind}: trailing players attract helpful targets`);
                assertRatio(counts.get(`${kind}:${leader}`) / counts.get(`${kind}:3`), 1,
                    `${kind}: help for leaders remains possible`);
                assertRatio(counts.get(kind) / counts.get('stay-still'), 7 / 3,
                    `${kind}: helpful type odds also increase`);
            }
        }
        const carried = state.missionBatches[0].missions[0];
        state.missionBatches[0].nextMissionCount = 1;
        state.scores = [0, 0, 0, 0];
        api.issueMissionBatches(25, () => 0);
        assert.equal(state.missionBatches[0].missions[1], carried, 'New scores never retarget carried missions');
        const refreshed = state.missionBatches[0];
        api.issueMissionBatches(25, () => 0.99);
        assert.equal(state.missionBatches[0], refreshed, 'Weighted generation remains idempotent');
        state.activePlayers[2] = false;
        state.eliminated[3] = true;
        const duel = sample([0, 10, 1000, 1000]);
        for (const kind of [...hostileKinds, ...helpfulKinds.filter(kind => kind !== 'cancel-siege')]) {
            assert(!duel.has(`${kind}:3`), `${kind}: inactive opponents remain excluded`);
            assert(!duel.has(`${kind}:4`), `${kind}: eliminated opponents remain excluded`);
        }
        assertRatio(duel.get('attack-player') / duel.get('stay-still'), 5,
            'A sole opponent ten points ahead boosts hostile mission weight fivefold');
        assertRatio(duel.get('no-attack-player') / duel.get('stay-still'), 1,
            'Restraint toward a leader keeps neutral weight');
    }

    start();
    state.provinceResources[0] = [{ type: 'gold', productionChance: 0, row: 1, column: 1 }];
    state.provinceResources[4] = [{ type: 'wood', productionChance: 100, row: 5, column: 1 }];
    const kinds = new Set();
    const towerHoldGroups = new Set();
    let seed = 43;
    const random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
    for (let i = 0; i < 200; i++) {
        state.missionBatches = [null, null, null, null];
        api.issueMissionBatches(1, random);
        for (const batch of state.missionBatches.filter(Boolean)) {
            assert.equal(batch.missions.length, 3);
            assert.equal(batch.startRound, 1);
            assert.equal(batch.expiresRound, 12);
            batch.missions.forEach(mission => {
                kinds.add(mission.kind);
                if (mission.kind === 'hold-unit-group-castle') {
                    towerHoldGroups.add([...mission.targetTypes].sort().join(','));
                }
                assert.equal(mission.points, Math.max(1, Math.round(state.victoryPoints * 0.05)));
                if (mission.required) assert([2, 3, 4, 6, 12].includes(mission.required) ||
                    mission.required >= 4 && mission.required <= 8);
                if (mission.kind === 'raid-count') assert.equal(mission.required, 4);
                if (mission.kind === 'hold-unit-group-castle') assert.equal(mission.required, 6);
            });
        }
    }
    for (const [victoryPoints, expectedMissionPoints] of [[40, 2], [1, 1]]) {
        state.victoryPoints = victoryPoints;
        state.missionBatches = [null, null, null, null];
        api.issueMissionBatches(1, () => 0);
        assert(state.missionBatches.filter(Boolean).flatMap(batch => batch.missions)
            .every(mission => mission.points === expectedMissionPoints),
        `Missions use 5% of ${victoryPoints} victory points, with a one-point minimum`);
    }
    for (const kind of ['attack-player', 'attack-unit', 'kill-royal',
        'hold-prisoner', 'raid-count', 'fallback', 'hold-province',
        'kill-unit', 'capture-unit', 'no-attack-player',
        'capture-castle', 'no-siege-castle', 'hold-unit-group-castle',
        'enter-enemy-province', 'hold-nearby', 'stay-still']) {
        assert(kinds.has(kind), `Mission generation must include ${kind}`);
    }
    for (const kind of ['avoid-player', 'protect-unit', 'protect-resource', 'protect-castle',
        'avoid-capture', 'avoid-kill', 'keep-enemies-out']) {
        assert(!kinds.has(kind), `${kind} requires a previous opposing mission`);
    }
    for (const kind of ['raid', 'raid-three', 'hold-castle', 'hold-unit-type-castle',
        'avoid-attack-unit', 'protect-king']) {
        assert(!kinds.has(kind), `Mission generation must no longer include ${kind}`);
    }
    assert(towerHoldGroups.has('k,q'));
    assert(towerHoldGroups.has('n,p'));
    assert(!kinds.has('defeat-player'), 'Defeat-player missions are no longer offered');
    assert(!kinds.has('protect-player'), 'Protect-player missions are no longer offered');
    assert(!kinds.has('take-castle'), 'Take-castle missions are no longer offered');

    {
        start(3);
        state.provinceResources = Array.from({ length: 16 }, () => []);
        state.provinceResources[0] = [{ type: 'gold', productionChance: 100, row: 1, column: 1 }];
        const king = state.board[0][8].contents[0];
        const castle = state.board[0][0].contents[0];
        const defenses = ['avoid-player', 'protect-unit', 'avoid-capture', 'avoid-kill',
            'protect-resource', 'protect-castle', 'keep-enemies-out'];
        const sampleThreats = (threats, attackerBatch = {}) => {
            state.missionBatches = [
                { startRound: 1, nextMissionCount: 8000, missions: [] },
                { startRound: 1, nextMissionCount: 0, missions: threats, ...attackerBatch },
                { startRound: 1, nextMissionCount: 0, missions: [] },
                null
            ];
            let seed = 89123;
            api.issueMissionBatches(13, () => {
                seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
                return seed / 4294967296;
            });
            return state.missionBatches[0].missions;
        };
        const active = (kind, extra = {}) => ({ kind, status: 'active', targetPlayer: 1, ...extra });
        const countKind = (missions, kind) => missions.filter(mission => mission.kind === kind).length;
        let generated = sampleThreats([active('attack-player')]);
        for (const kind of defenses) assert(countKind(generated, kind), `Player-wide threat enables ${kind}`);
        assert(generated.filter(mission => mission.kind === 'avoid-player')
            .every(mission => mission.targetPlayer === 2), 'Avoidance names the threatening player');
        const ratio = countKind(generated, 'protect-unit') / countKind(generated, 'stay-still');
        assert(Math.abs(ratio / 2 - 1) < 0.2, `A qualifying defensive mission has double weight: ${ratio}`);
        generated = sampleThreats([active('attack-player'), active('attack-player')]);
        const duplicateRatio = countKind(generated, 'protect-unit') / countKind(generated, 'stay-still');
        assert(Math.abs(duplicateRatio / 2 - 1) < 0.2, 'Multiple threats do not compound the weight');

        generated = sampleThreats([active('attack-unit', { targetUnit: { id: king.id } })]);
        for (const kind of ['protect-unit', 'avoid-capture', 'avoid-kill']) {
            assert(generated.some(mission => mission.kind === kind && mission.targetUnit.id === king.id),
                `${kind} can target the threatened unit`);
        }
        assert(!countKind(generated, 'protect-castle'), 'A threat in another province does not threaten a Tower');
        assert(!countKind(generated, 'protect-resource'), 'A threat in another province does not threaten a site');
        assert(!countKind(generated, 'keep-enemies-out'), 'Unowned provinces do not threaten owned territory');

        generated = sampleThreats([active('capture-castle', { castleId: castle.castleId })]);
        assert(generated.some(mission => mission.kind === 'protect-castle' &&
            mission.castleId === castle.castleId), 'The named Tower is protected');
        assert(countKind(generated, 'protect-resource'), 'A site in the threatened province is eligible');
        assert(countKind(generated, 'keep-enemies-out'), 'A threat in an owned province qualifies');
        generated = sampleThreats([active('enter-enemy-province', { province: 0 })]);
        assert(countKind(generated, 'avoid-player'), 'An invasion threatens player-wide avoidance');
        assert(countKind(generated, 'protect-castle'), 'An invasion threatens assets in its destination');
        assert(countKind(generated, 'keep-enemies-out'), 'An invasion threatens territory');
        for (const kind of ['kill-unit', 'capture-unit', 'kill-royal', 'hold-prisoner']) {
            generated = sampleThreats([active(kind, { targetUnit: { id: king.id } })]);
            assert(countKind(generated, 'avoid-player') && countKind(generated, 'protect-unit'),
                `${kind} qualifies as a threat`);
        }
        generated = sampleThreats([active('hold-prisoner', { targetUnit: { id: 'off-board-royal' } })]);
        assert(countKind(generated, 'avoid-player'), 'An off-board target still threatens avoidance');
        assert(defenses.filter(kind => kind !== 'avoid-player').every(kind => !countKind(generated, kind)),
            'An off-board target does not threaten an arbitrary board province');
        generated = sampleThreats([active('raid-count', { province: 0 })]);
        assert(countKind(generated, 'protect-resource'), 'A raid threatens the resource province');

        for (const threat of [
            active('attack-player', { status: 'failed' }),
            active('attack-player', { status: 'completed' }),
            active('no-attack-player'),
            active('attack-player', { targetPlayer: 3 })
        ]) {
            generated = sampleThreats([threat]);
            assert(defenses.every(kind => !countKind(generated, kind)), 'Unrelated or inactive missions do not qualify');
        }
        generated = sampleThreats([active('attack-player')], { startRound: 13 });
        assert(defenses.every(kind => !countKind(generated, kind)), 'Same-refresh missions are excluded');
        state.eliminated[1] = true;
        generated = sampleThreats([active('attack-player')]);
        assert(defenses.every(kind => !countKind(generated, kind)), 'Eliminated opponents do not qualify');
        state.eliminated[1] = false;

        state.missionBatches = [
            { startRound: 1, expiresRound: 12, nextMissionCount: 0, missions: [] },
            { startRound: 1, expiresRound: 12, missions: [active('attack-player')] },
            null, null
        ];
        api.finishMissionRound(12);
        assert.equal(state.missionBatches[1].missions.length, 0, 'Refresh removes the oldest unfinished mission');
        state.missionBatches[0].nextMissionCount = 8000;
        api.issueMissionBatches(13, random);
        assert(defenses.every(kind => !countKind(state.missionBatches[0].missions, kind)),
            'Removed missions cannot create a threat');
    }

}

async function run() {
    if (process.argv.includes('--mission-generation')) {
        context.Math.random = () => 0.5;
        state.planningTimeSeconds = 0;
        testMissionGeneration();
        console.log('Mission generation checks passed');
        return;
    }
    delete context.Math.random;
    document.getElementById('mp-resource-mode').value = '8';
    document.getElementById('mp-resource-balance').value = 'off';
    document.getElementById('mp-resource-capitals').checked = false;
    document.getElementById('mp-fog-sight').value = 'small';
    document.getElementById('mp-map-seed').value = 'same-seed';
    api.showCustomSetup([true, true, false, false], setup());
    assert.equal(state.resourceMode, '8', 'Custom placement inherits the lobby resource mode');
    assert.equal(state.resourceBalance, 'off', 'Custom placement inherits the lobby resource balance');
    const generatedKinds = new Set();
    const generatedCounts = new Set();
    const generatedPoints = new Set();
    let randomSeed = 123456;
    context.Math.random = () => {
        randomSeed = (Math.imul(randomSeed, 1664525) + 1013904223) >>> 0;
        return randomSeed / 4294967296;
    };
    for (let i = 0; i < 200; i++) {
        start(i % 2 ? 2 : 4);
        state.victoryPoints = 100;
        state.provinceResources[0] = { type: 'gold', productionChance: 100 };
        api.initializeObjectives();
        assert(state.objectives.flat().filter(objective => objective.kind === 'pacifist').length <= 1,
            'Only one Pacifist is assigned in a game');
        state.objectives.forEach((objectives, index) => {
            if (!state.activePlayers[index]) {
                assert.equal(objectives.length, 0);
                return;
            }
            assert.equal(objectives.length, 6);
            generatedCounts.add(objectives.length);
            const randomObjectives = objectives.slice(0, 3);
            const penalties = objectives.slice(3);
            assert.equal(randomObjectives.reduce((sum, objective) => sum + objective.points, 0), 60,
                'The three permanent objectives add up to sixty percent of the victory threshold');
            assert.equal(new Set(randomObjectives.map(objective => objective.kind)).size, 3,
                'A player cannot receive the same permanent positive objective twice');
            assert(randomObjectives.filter(objective => objective.kind === 'defendor').length <= 1,
                'Defendor cannot repeat');
            assert(!(randomObjectives.some(objective => objective.kind === 'pacifist') &&
                randomObjectives.some(objective => objective.kind === 'homewrecker')),
            'Pacifist and Homewrecker cannot be assigned to the same player');
            randomObjectives.forEach(objective => {
                generatedKinds.add(objective.kind);
                generatedPoints.add(Math.abs(objective.points));
                assert(objective.points >= 15 && objective.points <= 25,
                    'Each permanent objective is worth 15% to 25% of the victory threshold');
                assert(['expansionist', 'monopolist', 'richest', 'army', 'executioner', 'builder', 'homewrecker', 'clean-dynasty', 'plotter', 'defendor', 'pacifist'].includes(objective.kind));
                if (objective.kind === 'defendor') {
                    assert(objective.completed);
                } else if (objective.kind === 'pacifist') {
                    assert(objective.completed);
                } else {
                    assert(!objective.completed);
                }
                if (objective.kind === 'homewrecker') {
                    assert.notEqual(objective.targetPlayer, index + 1);
                    assert(state.activePlayers[objective.targetPlayer - 1]);
                }
                if (objective.kind === 'monopolist') {
                    assert.equal(objective.resourceTypes.length, 2);
                    assert.equal(new Set(objective.resourceTypes).size, 2,
                        'Monopolist assigns two distinct resource types');
                    assert.match(objective.label, / and .* production sites$/);
                }
                if (objective.kind === 'plotter') {
                    assert.notEqual(objective.targetPlayer, index + 1);
                    assert(state.activePlayers[objective.targetPlayer - 1]);
                    assert(objective.royalUnits.some(unit => unit.type === 'k'));
                    assert(objective.royalUnits.some(unit => unit.type === 'q'));
                    assert.match(api.getObjectiveLabel(objective, index + 1), /Plotter: .*King and Queen/);
                }
            });
            assert.deepEqual(Array.from(penalties, objective => objective.kind), [
                'royal-death-penalty', 'royal-death-penalty', 'capital-loss-penalty'
            ]);
            assert(penalties.every(objective => objective.points === -6 && !objective.completed),
                'All permanent penalties start incomplete at -6 points');
            assert.equal(state.scores[index], objectives.reduce((sum, objective) =>
                sum + (objective.completed ? objective.points : 0), 0));
        });
    }
    context.Math.random = Math.random;
    assert.deepEqual([...generatedCounts], [6]);
    assert([...generatedPoints].every(points => points >= 15 && points <= 25));
    for (const kind of ['expansionist', 'monopolist', 'richest', 'army', 'executioner', 'builder', 'homewrecker', 'clean-dynasty', 'plotter', 'defendor', 'pacifist']) {
        assert(generatedKinds.has(kind), `Expected random objective kind ${kind}`);
    }
    assert(!generatedKinds.has('castle-lord'), 'Castle Lord is no longer a random objective');

    start(4);
    state.victoryPoints = 24;
    api.initializeObjectives();
    state.objectives.filter((_, index) => state.activePlayers[index]).forEach(objectives => {
        const points = objectives.slice(0, 3).map(objective => objective.points);
        assert(points.every(Number.isInteger), 'Permanent objective rewards are integers');
        assert(points.every(value => value >= 1), 'Permanent objectives always award at least one point');
        assert(Math.abs(points.reduce((sum, value) => sum + value, 0) - 24 * 0.6) <= 1,
            'Rounded objective rewards stay within one point of sixty percent of the threshold');
    });
    const otherPlayersObjectives = state.objectives.slice(1).map(objectives => JSON.stringify(objectives));
    api.initializeObjectives(0);
    assert.equal(new Set(state.objectives[0].slice(0, 3).map(objective => objective.kind)).size, 3,
        'Selective objective initialization also avoids duplicates');
    assert.deepEqual(state.objectives.slice(1).map(objectives => JSON.stringify(objectives)),
        otherPlayersObjectives, 'Selective objective initialization leaves other players unchanged');

    start();
    state.objectives = [
        [{ kind: 'executioner', points: 5 }],
        [{ kind: 'executioner', points: 5 }],
        [], []
    ];
    state.executionCounts = [2, 1, 0, 0];
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 5, 'Executioner scores while strictly leading in executions');
    assert.equal(state.scores[1], 0);
    state.executionCounts[1] = 2;
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'Tied execution counts do not complete Executioner');
    state.executionCounts[1] = 3;
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'Another player can steal the Executioner lead');
    assert.equal(state.scores[1], 5, 'The new execution leader earns Executioner points');
    assert.match(api.getObjectiveLabel(state.objectives[1][0], 2), /\(3\)$/);
    state.executionCounts = [0, 0, 0, 0];
    api.updateObjectiveScores();
    assert.equal(state.scores[1], 0, 'No executions means no Executioner lead');
    assert.equal(api.getObjectiveLabel({ kind: 'conquer' }), 'Control the named Castle');
    assert.equal(api.getObjectiveLabel({ kind: 'lose' }), 'You lost the named Castle');
    assert.equal(api.getObjectiveLabel({ kind: 'death' }), 'Death: target player unavailable');
    assert.equal(api.getObjectiveLabel({ kind: 'plotter' }),
        'Plotter: capture the named King and Queen');

    state.executionCounts[0] = 4;
    start();
    assert.deepEqual(Array.from(state.executionCounts), Array(players.length).fill(0),
        'Starting a new game resets execution counts');
    const pacifist = {
        kind: 'pacifist',
        label: 'Pacifist: never attack another player outside provinces you own',
        points: 6, completed: true };
    state.objectives = [[pacifist], [], [], []];
    const provinces = api.getProvinceOwners(state.board);
    const squares = state.board.flatMap((row, r) =>
        row.map((_, c) => [r, c, provinces[api.getProvinceIndex(r, c, state.boardSize)]]));
    const ownedSquare = squares.find(([, , owner]) => owner === 1)?.slice(0, 2);
    const outsideSquare = squares.find(([, , owner]) => owner !== 1)?.slice(0, 2);
    assert(ownedSquare && outsideSquare, 'Pacifist tests need owned and unowned provinces');
    const attacker = { player: 1, pieceId: 'attacker', contents: [{ id: 'a', player: 1, type: 'p' }],
        visibleTargetIds: ['defender'] };
    const pacifistDefender = { player: 2, pieceId: 'defender', contents: [{ id: 'd', player: 2, type: 'p' }],
        isStationary: true };
    api.recordPacifistBattle({ type: 'TARGET', targetSquare: outsideSquare,
        candidates: [pacifistDefender, { ...attacker, visibleTargetIds: [] }] });
    api.recordPacifistBattle({ type: 'TARGET', targetSquare: outsideSquare,
        candidates: [attacker, { ...pacifistDefender, isStationary: false }] });
    api.recordPacifistBattle({ type: 'SWAP', candidates: [attacker, pacifistDefender] });
    api.recordPacifistBattle({ type: 'SALLY', candidates: [attacker, pacifistDefender] });
    api.recordPacifistAttack(1, 0, outsideSquare);
    api.recordPacifistBattle({ type: 'TARGET', targetSquare: ownedSquare,
        candidates: [attacker, pacifistDefender] });
    api.recordPacifistAttack(1, 2, ownedSquare);
    state.diplomacy.find(pair => pair.players.includes(0) && pair.players.includes(1)).status = 'allied';
    api.recordPacifistAttack(1, 2, outsideSquare);
    state.diplomacy.find(pair => pair.players.includes(0) && pair.players.includes(1)).status = 'war';
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 6,
        'Attacks in owned provinces, ambushes, defense, simultaneous collisions and rebels preserve Pacifist');
    api.recordPacifistBattle({ type: 'TARGET', targetSquare: outsideSquare,
        candidates: [attacker, pacifistDefender] });
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'Attacking a visible stationary player outside owned provinces fails Pacifist');
    assert.match(api.getObjectiveLabel(pacifist), /failed permanently/);
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'Pacifist cannot be restored');

    start();
    const opponentRoyals = state.board.flat().flatMap(piece => piece?.contents || [])
        .filter(unit => unit.player === 2 && ['k', 'q'].includes(unit.type))
        .map(unit => ({ id: unit.id, type: unit.type }));
    const plotterKing = opponentRoyals.find(unit => unit.type === 'k');
    const plotterQueen = opponentRoyals.find(unit => unit.type === 'q');
    state.objectives = [[{
        kind: 'plotter', targetPlayer: 2, royalUnits: opponentRoyals, points: 4
    }], [], [], []];
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'Living target royals do not complete Plotter');
    const plotterKingPiece = state.board.flat().find(piece =>
        piece?.contents.some(unit => unit.id === plotterKing.id));
    const plotterKingUnit = plotterKingPiece.contents.find(unit => unit.id === plotterKing.id);
    plotterKingPiece.contents = plotterKingPiece.contents.filter(unit => unit.id !== plotterKing.id);
    state.board[0][0].contents.push({
        ...plotterKingUnit, prisonerOf: 1, originalPlayer: 2, player: 1
    });
    const plotterQueenPiece = state.board.flat().find(piece =>
        piece?.contents.some(unit => unit.id === plotterQueen.id));
    const plotterQueenUnit = plotterQueenPiece.contents.find(unit => unit.id === plotterQueen.id);
    plotterQueenPiece.contents = plotterQueenPiece.contents.filter(unit => unit.id !== plotterQueen.id);
    state.board[4][0].contents.push({
        ...plotterQueenUnit, prisonerOf: 3, originalPlayer: 2, player: 3
    });
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'A target royal held by another player does not satisfy Plotter');
    state.board[4][0].contents = state.board[4][0].contents.filter(unit => unit.id !== plotterQueen.id);
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 4, 'Plotter completes when both target royals are dead or held by the objective owner');
    state.board[0][0].contents = state.board[0][0].contents.filter(unit => unit.id !== plotterKing.id);
    state.board[4][0].contents.push({ ...plotterQueenUnit, player: 2 });
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'A living, uncaptured target royal revokes Plotter points');

    start();
    api.initializeObjectives();
    for (const index of [0, 1]) {
        const penalties = state.objectives[index].filter(objective =>
            objective.kind.endsWith('-penalty'));
        assert.equal(penalties.length, 3, 'Every active player gets all three permanent penalties');
        assert(penalties.every(objective => objective.points === -6 && !objective.completed),
            'Penalties begin incomplete and are each worth -6');
    }
    const ownPenalties = state.objectives[0].filter(objective =>
        objective.kind.endsWith('-penalty'));
    state.objectives = [ownPenalties, [], [], []];
    const ownKing = state.board.flat().find(piece =>
        piece?.contents.some(unit => unit.player === 1 && unit.type === 'k'));
    const kingUnitToLose = ownKing.contents.find(unit => unit.player === 1 && unit.type === 'k');
    ownKing.contents = ownKing.contents.filter(unit => unit !== kingUnitToLose);
    api.updateObjectiveScores();
    assert.equal(state.scores[0], -6, 'Losing any starting King applies one permanent penalty');
    const ownQueen = state.board.flat().find(piece =>
        piece?.contents.some(unit => unit.player === 1 && unit.type === 'q'));
    const queenUnitToLose = ownQueen.contents.find(unit => unit.player === 1 && unit.type === 'q');
    ownQueen.contents = ownQueen.contents.filter(unit => unit !== queenUnitToLose);
    api.updateObjectiveScores();
    assert.equal(state.scores[0], -12, 'Losing the starting Queen applies its separate penalty');
    ownKing.contents.push(kingUnitToLose);
    ownQueen.contents.push(queenUnitToLose);
    api.updateObjectiveScores();
    assert.equal(state.scores[0], -12, 'Royal death penalties remain after the units are restored');

    start();
    api.initializeObjectives();
    const capitalPenalty = state.objectives[0].find(objective =>
        objective.kind === 'capital-loss-penalty');
    state.objectives = [[capitalPenalty], [], [], []];
    api.recordDefendorCastleLoss(1, capitalPenalty.castleId);
    api.updateObjectiveScores();
    assert.equal(state.scores[0], -6,
        'The capital loss penalty remains even if the capital is recaptured before scoring');

    start();
    removeType(2, 'q');
    context.Math.random = () => 0.999;
    api.initializeObjectives();
    context.Math.random = Math.random;
    assert(state.objectives[0].every(objective => objective.kind !== 'plotter'),
        'Plotter is not assigned when no opponent starts with both royal types');

    start();
    context.Math.random = () => 0.999;
    removeType(1, 'r');
    api.initializeObjectives();
    assert.equal(state.objectives[0].filter(objective => objective.kind === 'defendor').length, 1);
    const defendor = state.objectives[0].find(objective => objective.kind === 'defendor');
    assert(defendor.points >= 3 && defendor.points <= 5);
    assert.equal(state.scores[0], state.objectives[0].reduce((score, objective) =>
        score + (objective.completed ? objective.points : 0), 0),
    'Completed objectives score immediately, even for a starting Horde');
    state.objectives[0] = state.objectives[0].filter(objective => objective.kind === 'defendor');
    api.updateObjectiveScores();
    assert.equal(state.scores[0], defendor.points);
    api.recordDefendorCastleLoss(1);
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'One castle loss permanently fails Defendor');
    assert.match(api.getObjectiveLabel(state.objectives[0][0], 1), /failed permanently/);
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0);
    context.Math.random = Math.random;

    start();
    state.objectives = [[{ kind: 'defendor', label: 'Defendor', points: 4, completed: true }], [], [], []];
    api.reconcileProvinceFood();
    state.provinceFood[0] = 1;
    api.resolveProvinceFood(4);
    assert.equal(state.board[0][0].player, 0);
    assert(state.objectives[0][0].castleLost, 'Scheduled starvation records the loss');
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0);
    state.board[0][0].player = 1;
    state.board[0][0].contents.forEach(unit => { unit.player = 1; });
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'Recapture cannot restore Defendor');

    start();
    state.objectives = [
        [{ kind: 'pacifist', label: 'Pacifist', points: 6, completed: true }],
        [{ kind: 'defendor', label: 'Defendor', points: 4, completed: true }],
        [], []
    ];
    api.reconcileProvinceFood();
    state.provinceFood[4] = 2;
    state.luckyCards[0] = [{ id: 'sabotage-test', type: 'sabotage' }];
    assert.equal(api.useLuckyCard(1, 'sabotage-test', 4), null);
    assert(state.objectives[1][0].castleLost, 'Planning-phase sabotage records rebellion immediately');
    assert(!state.objectives[0][0].attackedPlayer,
        'A hostile planning card is not a direct attack under the Pacifist rules');
    api.updateObjectiveScores();
    assert.equal(state.scores[1], 0);
    assert.equal(state.scores[0], 6, 'Special actions do not fail Pacifist');

    start();
    state.objectives = [[{ kind: 'defendor', label: 'Defendor', points: 4, completed: true }], [], [], []];
    state.missionPoints[0] = 16;
    await api.resolveAllMoves();
    assert.equal(state.scores[0], 20);
    assert.equal(state.phase, 'GAME_OVER', 'Defendor contributes to normal round-end victory');

    start();
    state.builderProgress[0] = {
        castles: ['castle-1', 'castle-2', 'castle-3'],
        resources: ['0:0', '1:0', '2:0']
    };
    state.objectives = [[{ kind: 'builder', points: 4 }], [], [], []];
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 4, 'Upgrading three Castles and three resources completes Builder');
    assert.match(api.getObjectiveLabel(state.objectives[0][0], 1),
        /Castles 3\/3 and resources 3\/3/, 'Builder shows progress for both upgrade goals');
    api.renderObjectives();
    assert.match(document.getElementById('objectives-list').innerHTML,
        /Castles 3\/3 and resources 3\/3/, 'The objective checklist displays both Builder counters');
    state.builderProgress[0].resources.pop();
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'Fewer than three resource upgrades do not complete Builder');
    assert.match(api.getObjectiveLabel(state.objectives[0][0], 1),
        /Castles 3\/3 and resources 2\/3/);
    state.builderProgress[0].resources.push('2:0');
    const builderCastles = state.board.flat().find(piece =>
        piece?.contents.some(unit => unit.type === 'r'));
    builderCastles.player = 2;
    builderCastles.contents.filter(unit => unit.type === 'r').forEach(unit => { unit.player = 2; });
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 4, 'Builder progress remains after losing upgraded Castles');
    assert.equal(api.getBuilderProgress(1).castles, 3);
    assert.equal(api.getBuilderProgress(1).resources, 3);

    start();
    const duplicateQueen = state.board.flat().flatMap(piece => piece?.contents || [])
        .find(unit => unit.player === 1 && unit.type === 'q');
    const duplicateQueenPiece = state.board.flat().find(piece =>
        piece?.contents.some(unit => unit.id === duplicateQueen.id));
    duplicateQueenPiece.contents.push({ ...duplicateQueen, id: 'extra-own-queen' });
    const allOwnRoyals = state.board.flat().flatMap(piece => piece?.contents || [])
        .filter(unit => unit.player === 1 && ['k', 'q'].includes(unit.type))
        .map(unit => ({ id: unit.id, type: unit.type }));
    state.objectives = [[{
        kind: 'clean-dynasty', royalUnits: allOwnRoyals, points: 2
    }], [], [], []];
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 2, 'All starting Kings and Queens alive completes Clean dynasty');
    duplicateQueenPiece.contents = duplicateQueenPiece.contents.filter(unit => unit.id !== 'extra-own-queen');
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'Every duplicate King and Queen must survive Clean dynasty');

    start();
    const ownRoyals = state.board.flat().flatMap(piece => piece?.contents || [])
        .filter(unit => unit.player === 1 && ['k', 'q'].includes(unit.type))
        .map(unit => ({ id: unit.id, type: unit.type }));
    state.objectives = [[
        { kind: 'clean-dynasty', royalUnits: ownRoyals, points: 4 }
    ], [], [], []];
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 4, 'Keeping the King and Queen alive earns Clean dynasty points');
    const dynastyKing = ownRoyals.find(unit => unit.type === 'k');
    const kingPiece = state.board.flat().find(piece =>
        piece?.contents.some(unit => unit.id === dynastyKing.id));
    const kingUnit = kingPiece.contents.find(unit => unit.id === dynastyKing.id);
    kingPiece.contents = kingPiece.contents.filter(unit => unit.id !== dynastyKing.id);
    state.retreating[0].push({ player: 1, contents: [kingUnit] });
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 4, 'A retreating King still counts as alive for Clean dynasty');
    state.retreating[0] = [];
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'Losing any recorded royal revokes Clean dynasty points');

    start();
    const queen = state.board.flat().flatMap(piece => piece?.contents || [])
        .find(unit => unit.player === 1 && unit.type === 'q');
    const queenPiece = state.board.flat().find(piece =>
        piece?.contents.some(unit => unit.id === queen.id));
    queenPiece.contents = queenPiece.contents.filter(unit => unit.id !== queen.id);
    queen.prisonerOf = 2;
    queen.originalPlayer = 1;
    const captorPiece = state.board.flat().find(piece => piece?.player === 2);
    captorPiece.contents.push(queen);
    state.objectives = [[{
        kind: 'clean-dynasty',
        royalUnits: state.board.flat().flatMap(piece => piece?.contents || [])
            .filter(unit => unit.player === 1 && ['k', 'q'].includes(unit.type))
            .map(unit => ({ id: unit.id, type: unit.type }))
            .concat({ id: queen.id, type: queen.type }),
        points: 3
    }], [], [], []];
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 3, 'A captured Queen remains alive for Clean dynasty until executed');
    captorPiece.contents = captorPiece.contents.filter(unit => unit.id !== queen.id);
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'An executed Queen revokes Clean dynasty points');

    start();
    removeType(1, 'q');
    context.Math.random = () => 0.61;
    api.initializeObjectives();
    context.Math.random = Math.random;
    assert(state.objectives[0].some(objective => objective.kind === 'clean-dynasty'),
        'Clean dynasty remains assignable when the player starts without a Queen');
    api.updateObjectiveScores();
    const cleanDynasty = state.objectives[0].find(objective => objective.kind === 'clean-dynasty');
    assert.equal(cleanDynasty.completed, false, 'Clean dynasty fails when a player starts without a Queen');

    start(4);
    state.objectives = [[{ kind: 'homewrecker', targetPlayer: 2, points: 5 }], [], [], []];
    assert.match(api.getObjectiveLabel(state.objectives[0][0]), /Homewrecker: .* is a Horde/);
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'An opponent with Towers does not satisfy Homewrecker');
    const enemyCastles = state.board.flat().filter(piece => piece && piece.player === 2 &&
        piece.contents.some(unit => unit.type === 'r')).map(piece => piece.contents[0].castleId);
    changeCastleOwner(enemyCastles[0], 3);
    api.reconcileCapitals();
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'One remaining Tower prevents Homewrecker');
    changeCastleOwner(enemyCastles[1], 3);
    api.reconcileCapitals();
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 5, 'A Horde target scores even when another player took the Towers');
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 5, 'Homewrecker points do not accumulate');
    changeCastleOwner(enemyCastles[0], 2);
    api.reconcileCapitals();
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'Regaining a Tower revokes Homewrecker points');
    changeCastleOwner(enemyCastles[0], 3);
    api.reconcileCapitals();
    state.eliminated[1] = true;
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 5, 'A named eliminated opponent still counts while a Horde');

    start();
    removeType(2, 'r');
    api.reconcileCapitals();
    state.objectives = [[{ kind: 'homewrecker', targetPlayer: 2, points: 3 }], [], [], []];
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 3, 'A target already in a Horde satisfies Homewrecker');

    start();
    state.objectives = [[{ kind: 'homewrecker', targetPlayer: 2, points: 4 }], [], [], []];
    const roundCastles = state.board.flat().filter(piece => piece && piece.player === 2 &&
        piece.contents.some(unit => unit.type === 'r')).map(piece => piece.contents[0].castleId);
    roundCastles.forEach(id => changeCastleOwner(id, 1));
    assert.equal(state.scores[0], 0, 'Tower ownership changes do not score before round resolution');
    await api.resolveAllMoves();
    assert.equal(state.scores[0], 4, 'Round resolution awards Homewrecker after the target becomes a Horde');
    changeCastleOwner(roundCastles[0], 2);
    assert.equal(state.scores[0], 4, 'Regaining a Tower waits for round-end scoring');
    await api.resolveAllMoves();
    assert.equal(state.scores[0], 0, 'Round resolution revokes Homewrecker after the target regains a Tower');

    api.startNewGame([true, false, false, false], setup(1));
    for (let i = 0; i < 50; i++) {
        api.initializeObjectives();
        assert.equal(new Set(state.objectives[0].slice(0, 3).map(objective => objective.kind)).size, 3,
            'Single-player setups still receive three distinct objective kinds');
        assert(state.objectives[0].every(objective => objective.kind !== 'homewrecker'),
            'Homewrecker is not assigned without an opponent');
    }

    start();
    state.provinceResources = Array(16).fill(null);
    context.Math.random = () => 0.15;
    api.initializeObjectives();
    assert.equal(state.objectives[0].slice(0, 3).filter(objective =>
        objective.kind === 'monopolist').length, 1,
    'Monopolist remains assignable but cannot be repeated');
    assert.equal(new Set(state.objectives[0].slice(0, 3).map(objective => objective.kind)).size, 3,
        'Unique objective assignment still fills all three slots');
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'A monopoly with no matching sites cannot be completed');
    context.Math.random = Math.random;

    start();
    state.objectives = [[
        { kind: 'expansionist', points: 2 },
        { kind: 'army', points: 4 },
        { kind: 'richest', points: 5 },
        { kind: 'monopolist', resourceTypes: ['gold', 'wood'], points: 6 }
    ], [], [], []];
    state.provinceResources = Array(16).fill(null);
    state.provinceResources[0] = [{ type: 'gold', productionChance: 100 }];
    state.provinceResources[4] = [{ type: 'gold', productionChance: 0 }];
    state.provinceResources[0].push({ type: 'wood', productionChance: 100 });
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'Ties, zero gold, and split production do not score');
    const enemyCastle = state.board[4][0].contents[0].castleId;
    changeCastleOwner(enemyCastle, 1);
    state.resources[0].gold = 2;
    state.resources[1].gold = 1;
    state.board[4][10] = null;
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 17, 'Each unique lead and complete monopoly earns its reward');
    state.resources[1].gold = 2;
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 12, 'A tied gold stockpile revokes the reward');
    state.eliminated[1] = true;
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 17, 'Eliminated players do not prevent a unique lead');
    state.eliminated[1] = false;
    changeCastleOwner(enemyCastle, 2);
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 4, 'Losing province, castle, and resource leads revokes those rewards');
    state.retreating[1].push({ player: 2, contents: [{ id: 'retreat', player: 2, type: 'p' }] });
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'Retreating combat units count towards the army tie');
    state.retreating[1][0].contents[0].prisonerOf = 2;
    state.retreating[1][0].contents[0].originalPlayer = 1;
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 4, 'Prisoners do not count as combat units');
    state.provinceResources[4] = null;
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 10, 'Controlling every remaining site establishes a monopoly');
    state.objectives[0][3] = { kind: 'monopolist', resourceType: 'gold', points: 6 };
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 10, 'Legacy singular resourceType snapshots retain their monopoly score');
    state.objectives[0][3] = { kind: 'monopolist', points: 6 };
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 4, 'A snapshot without either resource field is incomplete, not an error');
    state.objectives[0][3] = { kind: 'monopolist', resourceTypes: ['gold'], points: 6 };
    state.provinceResources[0] = null;
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 4, 'A nonexistent resource is not a monopoly');
    state.objectives[0] = [
        { kind: 'death', points: 6 },
        { kind: 'conquer', points: 6 },
        { kind: 'lose', points: -6 }
    ];
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'Legacy objectives missing their named unit or Castle remain incomplete');
    assert(state.objectives[0].every(objective => !objective.completed),
        'Missing objective references do not become false death or Castle-loss successes');

    start();
    state.provinceResources = Array(16).fill(null);
    state.provinceResources[0] = [{ type: 'gold', productionChance: 100 }];
    state.provinceResources[4] = [{ type: 'wood', productionChance: 100 }];
    state.provinceResources[0].push({ type: 'metal', productionChance: 100 });
    state.provinceResources[4].push({ type: 'stone', productionChance: 100 });
    state.objectives = [
        [{ kind: 'monopolist', resourceTypes: ['gold', 'metal'], points: 2 }],
        [{ kind: 'monopolist', resourceTypes: ['wood', 'stone'], points: 3 }],
        [], []
    ];
    api.updateObjectiveScores();
    assert.deepEqual([...state.scores.slice(0, 2)], [2, 3],
        'Players can complete distinct resource monopolies simultaneously');

    start();
    state.provinceResources = Array(16).fill(null);
    state.provinceResources[0] = [{ type: 'wood', productionChance: 100, row: 1, column: 0 }];
    state.provinceResources[4] = [{ type: 'gold', productionChance: 100, row: 4, column: 1 }];
    state.resourceProductionInterval = 1;
    state.lastResourceProductionRound = 0;
    state.objectives = [[{ kind: 'monopolist', resourceTypes: ['gold', 'wood'],
        points: 12, completed: false }], [], [], []];
    const monopolyRaider = state.board[0][10];
    state.board[0][10] = null;
    state.board[4][1] = monopolyRaider;
    const monopolyTower = state.board[4][0];
    monopolyTower.contents.find(unit => unit.type === 'r').gate = [0, 1];
    state.biomes[4][1] = 'plains';
    const monopolyStore = api.getUnitResourceStore(state.board[0][0].contents[0], true);
    monopolyStore.food = 2;
    monopolyStore.wood = 2;
    api.refreshResourceTotals();
    api.resolveResourceProduction(1, () => 0);
    assert.equal(state.resources[0].gold, 1, 'The occupying Pawn actually receives the raid production');
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'Raiding the site does not confer ownership or Monopolist points');
    const monopolyOrder = api.planBot(api.getBotObservation(1)).find(order =>
        order.pieceId === monopolyRaider.id);
    assert(monopolyOrder && monopolyOrder.to.join(':') === '4:0' && !monopolyOrder.isUnmerge,
        'The observed raider plans a whole-stack siege of the controlling Tower');
    assert(api.getValidMovesForPiece(4, 1, monopolyRaider.id).some(square => square.join(':') === '4:0'),
        'The normal movement rules accept the Tower gate');
    const monopolySiege = { ...monopolyOrder, player: 1 };
    api.registerSiegeStarts([monopolySiege]);
    assert(monopolySiege.siegeStart, 'Normal siege rules accept and pay for the proposed siege');
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'Starting a siege still does not confer control');
    changeCastleOwner(monopolyTower.contents[0].castleId, 1);
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 12, 'A Tower ownership change scores the monopoly');

    start();
    state.provinceResources = Array(16).fill(null);
    state.provinceResources[0] = { type: 'gold', productionChance: 100 };
    state.objectives = [[{ kind: 'richest', points: 20 }], [], [], []];
    context.Math.random = () => 0;
    await api.resolveAllMoves();
    context.Math.random = Math.random;
    assert.equal(state.resources[0].gold, 1);
    assert.equal(state.scores[0], 20, 'Gold produced this round counts before scoring');
    assert.equal(state.phase, 'GAME_OVER', 'A production-driven lead can win immediately');

    start();
    state.objectives = [[{ kind: 'bounty', points: 5 }], [], [], []];
    const captiveKing = state.board[4][8].contents[0];
    state.board[4][8] = null;
    state.phase = 'RESOLVING';
    api.beginCaptureChoices(1, [captiveKing], [0, 9]);
    assert(api.decideCapture(1, state.pendingCapture.id, captiveKing.id, 'keep'));
    let prisoner = state.board[0][9].contents.find(unit => unit.id === captiveKing.id);
    assert.equal(prisoner.prisonerSinceRound, 1);
    for (let round = 2; round <= 9; round++) {
        state.round = round;
        api.updateObjectiveScores();
        assert.equal(state.scores[0], 0, 'Capture round is not a full round in captivity');
    }
    state.retreating[0] = [{ player: 1, contents: [prisoner] }];
    state.board[0][9].contents = state.board[0][9].contents.filter(unit => unit.id !== prisoner.id);
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'Retreat does not prematurely complete the bounty');
    state.retreating[0] = [];
    state.board[0][9].contents.push(prisoner);
    const released = api.restorePrisoner(prisoner);
    state.board[0][9].contents = state.board[0][9].contents.filter(unit => unit.id !== prisoner.id);
    api.beginCaptureChoices(1, [released], [0, 9]);
    assert(api.decideCapture(1, state.pendingCapture.id, released.id, 'keep'));
    prisoner = state.board[0][9].contents.find(unit => unit.id === released.id);
    assert.equal(prisoner.prisonerSinceRound, 9, 'Recapture starts a new captivity period');
    state.round = 17;
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0);
    state.round = 18;
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 5, 'Eight full consecutive rounds complete the bounty');
    state.board[0][9].contents = state.board[0][9].contents.filter(unit => unit.id !== prisoner.id);
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 5, 'A completed bounty remains earned after release');

    start(4);
    state.objectives = [
        [{ kind: 'protector', targetPlayer: 2, points: -20 }],
        [{ kind: 'protector', targetPlayer: 3, points: -20 }],
        [{ kind: 'death', unitId: 'missing', points: -20 }],
        [{ kind: 'defeat', targetPlayer: 1, points: 20 }]
    ];
    const cascadingResult = api.resolveObjectiveRound();
    assert(state.eliminated[0] && state.eliminated[1] && state.eliminated[2],
        'Protector penalties cascade until no further players are defeated');
    assert.equal(cascadingResult.winners[0], 3);

    api.startNewGame([true, true, false, false], null, 16, 'province-castles');
    for (let player = 1; player <= 2; player++) {
        const castle = state.board.flat().find(piece => piece && piece.player === player);
        assert.equal(state.board.flat().filter(piece => piece && piece.player === player).length, 1);
        assert.equal(castle.contents.length, 8);
        assert(state.objectives[player - 1].filter(objective => objective.kind === 'lose')
            .every(objective => objective.castleId === castle.contents.find(unit => unit.type === 'r').castleId),
            'Loss objectives must refer to the physical starting castle');
    }

    start();
    state.provinceResources[0] = { type: 'food', productionChance: 100 };
    context.Math.random = () => 0.99;
    for (let completed = 1; completed <= 4; completed++) {
        await api.resolveAllMoves();
        assert.equal(state.resources[0].food, completed,
            'Default production happens after each completed round');
        assert.equal(state.lastResourceProductionRound, completed);
    }
    assert.equal(state.round, 5);
    assert.equal(state.lastResourceProductionRound, 4);
    context.Math.random = Math.random;
    start();
    assert.equal(state.resources[0].food, 0, 'New games reset accumulated resources');
    assert.equal(state.lastResourceProductionRound, null, 'New games reset production history');
    const blueCastle = state.objectives[0].find(objective => objective.kind === 'conquer');
    const blueLoss = state.objectives[1].find(objective => objective.castleId === blueCastle.castleId);
    changeCastleOwner(blueCastle.castleId, 1);
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 1);
    assert.equal(state.scores[1], -3);
    assert(blueCastle.completed && blueLoss.completed);
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 1, 'Repeated evaluation must not accumulate points');
    changeCastleOwner(blueCastle.castleId, 2);
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0);
    assert.equal(state.scores[1], 0);
    assert(!blueCastle.completed && !blueLoss.completed);

    start();
    const king = state.board[4][8];
    state.board[4][8] = null;
    state.retreating[1].push({ contents: king.contents, reentryRound: 99, battleSquare: [4, 8] });
    api.updateObjectiveScores();
    assert.equal(state.scores[1], 0, 'A retreating king is alive');
    state.retreating[1] = [];
    const result = api.resolveObjectiveRound();
    assert.equal(state.scores[0], 3);
    assert.equal(state.scores[1], -4);
    assert(!state.eliminated[1] && !result.winners.length, 'King death alone is not defeat');
    state.board[4][8] = king;
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 0, 'Restoring the condition reverses the reward');
    assert.equal(state.scores[1], 0, 'Restoring the condition reverses the penalty');

    start();
    state.customSetupBoard = setup();
    state.customSetupBoard[4][9] = null;
    api.confirmCustomSetup();
    assert.equal(context.setupConfirmed, true, 'Custom setup confirmation is sent to the multiplayer host');
    assert.equal(state.phase, 'PLANNING', 'Sandbox matches may start without required objective units');
    assert(state.objectives.flat().every(objective => objective.kind !== 'death' || objective.unitId),
        'Missing sandbox units must not create invalid death objectives');
    assert(!api.isValidSavedSetup({ activePlayers: [true, true, false, false], board: state.customSetupBoard }));
    assert(api.isValidSavedSetup({ sandbox: true,
        activePlayers: [true, true, false, false], board: state.customSetupBoard }));

    for (const size of [12, 16]) {
        state.boardSize = size;
        document.getElementById('mp-fog-sight').value = 'small';
        api.showCustomSetup([true, true, false, false]);
        assert.equal(state.fogSight, 'small', 'Custom setup uses the lobby sight setting');
        document.getElementById('custom-map-seed').value = 'sandbox-persistence';
        api.generateCustomMapPreview();
        const mapBefore = JSON.stringify(api.getCustomMap().biomes);
        const resourcesBefore = JSON.stringify(api.getCustomMap().provinceResources);
        context.Math.random = () => 0.25;
        context.Multiplayer.isEditingSetup = () => true;
        document.getElementById('btn-custom-random-seed').handlers.click();
        assert.equal(document.getElementById('custom-map-seed').value, '1073741824');
        assert.equal(document.getElementById('mp-map-seed').value, '1073741824');
        assert.equal(JSON.stringify(api.getCustomMap().biomes), mapBefore);
        assert.equal(JSON.stringify(api.getCustomMap().provinceResources), resourcesBefore);
        context.Multiplayer.isEditingSetup = () => false;
        delete context.Math.random;
        for (const [type, column] of [['k', 0], ['k', 0], ['r', 1], ['r', 2]]) {
            state.customSetupType = type;
            api.placeCustomPiece(0, column);
        }
        assert.equal(JSON.stringify(api.getCustomMap().biomes), mapBefore,
            'Adding duplicate kings and adjacent towers must preserve generated terrain');
        assert.equal(JSON.stringify(api.getCustomMap().provinceResources), resourcesBefore);
        document.getElementById('custom-edit-tool').value = 'biome';
        document.getElementById('custom-biome').value = 'mountain';
        api.editCustomSquare(0, 0);
        assert.equal(api.getCustomMap().biomes[0][0], 'mountain',
            'Sandbox terrain may be painted even underneath pieces');
        document.getElementById('custom-edit-tool').value = 'resource';
        const chance = document.getElementById('custom-resource-chance');
        chance.checkValidity = () => true;
        chance.value = '100';
        document.getElementById('custom-resource-type').value = 'gold';
        api.editCustomSquare(0, 0);
        chance.value = '0';
        document.getElementById('custom-resource-type').value = 'wood';
        api.editCustomSquare(0, 0);
        chance.value = '12.5';
        document.getElementById('custom-resource-type').value = 'gold';
        api.editCustomSquare(0, 0);
        let resources = api.getCustomMap().provinceResources[0];
        assert.equal(resources.length, 2, 'Different resource types may share a square');
        assert.equal(resources.find(resource => resource.type === 'gold').productionChance, 12.5,
            'Painting the same resource updates its individual probability');
        assert(api.isValidCustomMap(api.getCustomMap(), size));
        const expectedMap = JSON.parse(JSON.stringify(api.getCustomMap()));
        const customSeed = document.getElementById('custom-map-seed').value;
        context.setupConfirmed = false;
        api.confirmCustomSetup();
        assert.equal(context.setupConfirmed, true, 'The multiplayer host receives confirmed sandbox placement');
        api.startNewGame([true, true, false, false], state.customSetupBoard, size, customSeed, expectedMap);
        assert.equal(state.fogSight, 'small', 'Starting a custom game preserves the selected lobby sight');
        assert.equal(JSON.stringify(state.biomes), JSON.stringify(expectedMap.biomes));
        assert.equal(JSON.stringify(state.provinceResources), JSON.stringify(expectedMap.provinceResources));
        assert.equal(state.board[0][0].contents.filter(unit => unit.type === 'k').length, 2);
        api.showCustomSetup([true, true, false, false], state.customSetupBoard, expectedMap);
        document.getElementById('custom-edit-tool').value = 'erase-resource';
        api.editCustomSquare(0, 0);
        assert.equal(api.getCustomMap().provinceResources[0].length, 0);
        document.getElementById('custom-edit-tool').value = 'erase-piece';
        api.editCustomSquare(0, 0);
        assert.equal(state.customSetupBoard[0][0], null);
        assert.equal(api.getCustomMap().biomes[0][0], 'mountain',
            'Erasing pieces and resources must leave painted biomes intact');
        state.customSetupType = 'p';
        for (const column of [3, 4, 5]) api.placeCustomPiece(1, column);
        document.getElementById('custom-edit-tool').value = 'erase-piece';
        api.editCustomSquare(1, 4);
        api.placeCustomPiece(1, 6);
        const names = state.customSetupBoard.flat().filter(Boolean)
            .flatMap(piece => piece.contents).map(unit => unit.name);
        assert.equal(new Set(names).size, names.length,
            'Erasing and replacing pieces must not duplicate existing unit names');
    }
    state.boardSize = 16;

    start();
    state.objectives[0] = [
        { kind: 'richest', label: 'Richest: have the largest gold stockpile', points: 2, completed: false },
        { kind: 'monopolist', label: 'Monopolist: control all Gold and Wood production sites', points: 3, completed: false },
        { kind: 'army', label: 'Powerful: have the most living combat units', points: 4, completed: false }
    ];
    state.objectives[1] = [
        { kind: 'expansionist', label: 'Expansionist: hold more provinces than any other player', points: 2, completed: false }
    ];
    api.renderObjectives();
    assert(document.getElementById('objectives-list').innerHTML.includes('Richest:'));
    assert.equal((document.getElementById('objectives-list').innerHTML.match(/<li /g) || []).length, 3,
        'The permanent checklist must retain every objective');
    assert(!document.getElementById('objectives-list').innerHTML.includes('<tr'),
        'Checklist entries must use list markup');
    state.missionBatches[0] = {
        expiresRound: 12,
        missions: [{ kind: 'attack-player', targetPlayer: 2, points: 2, status: 'active' }]
    };
    players[1].name = 'Blue Commander';
    api.renderObjectives();
    assert.equal(document.getElementById('temporary-objectives-summary').innerText,
        'Refresh after round 12 · −2 if none succeed (when available)');
    state.victoryPoints = 40;
    api.renderObjectives();
    assert.equal(document.getElementById('temporary-objectives-summary').innerText,
        'Refresh after round 12 · −4 if none succeed (when available)');
    state.victoryPoints = 20;
    const previousMissionPoints = state.missionPoints[0];
    state.missionPoints[0] = 3;
    api.renderObjectives();
    assert(!document.getElementById('temporary-objectives-summary').innerText.includes('mission points'));
    state.missionPoints[0] = previousMissionPoints;
    assert(!document.getElementById('objectives-list').innerHTML.includes('Attack Blue Commander'));
    const temporaryObjectives = document.getElementById('temporary-objectives-list').innerHTML;
    assert(temporaryObjectives.includes('Attack Blue Commander'));
    players[1].name = players[1].colorName;
    assert(temporaryObjectives.includes('<input type="checkbox" disabled'));
    assert(!temporaryObjectives.includes('· active'), 'Temporary objectives use a checkbox instead of status text');
    assert(!document.getElementById('temporary-objectives-panel').classList.contains('hidden'));
    state.missionBatches[0].completedMissions = [{ ...state.missionBatches[0].missions[0], status: 'completed' }];
    state.missionBatches[0].missions = [];
    state.objectives[0][0].completed = true;
    api.renderObjectives();
    assert.equal(document.getElementById('temporary-objectives-list').innerHTML, '');
    assert(document.getElementById('completed-missions-list').innerHTML.includes('Attack Blue'));
    assert(document.getElementById('completed-objectives-list').innerHTML.includes('Richest'));
    state.objectives[0][0].completed = false;
    api.renderObjectives();
    assert(!document.getElementById('completed-objectives-list').innerHTML.includes('Richest'));
    state.missionBatches[0] = null;
    api.renderObjectives();
    assert(document.getElementById('temporary-objectives-panel').classList.contains('hidden'));
    state.missionBatches[0] = {
        expiresRound: 12, missions: [], completedMissions: [
            { kind: 'attack-player', targetPlayer: 2, points: 2, status: 'completed' }
        ]
    };
    api.renderObjectives();
    document.getElementById('completed-goals').open = true;
    assert(document.getElementById('completed-missions-list').innerHTML.includes('Attack Blue'));
    state.phase = 'RESOLVING';
    api.renderObjectives();
    assert(document.getElementById('objectives-list').innerHTML.includes('Richest:'),
        'The local multiplayer player keeps their objectives visible during resolution');
    state.turnIndex = 1;
    api.renderObjectives();
    assert(document.getElementById('objectives-score').innerText.includes('Win: 20 | Defeat: -20'));
    assert(document.getElementById('objectives-list').innerHTML.includes('Expansionist:'));
    assert.equal((document.getElementById('objectives-list').innerHTML.match(/<li /g) || []).length, 1);

    // Exercise the real capture code, which changes unit IDs and names.
    start();
    const tower = state.board[4][0];
    const castleId = tower.contents[0].castleId;
    const towerUnit = tower.contents.find(unit => unit.type === 'r');
    api.getUnitResourceStore(towerUnit, true).gold = 2;
    let rolls = 0;
    context.Math.random = () => rolls++ === 0 ? 0 : 0.99;
    const battleAttacker = state.board[0][10];
    state.objectives[0].push({ kind: 'pacifist', label: 'Pacifist', points: 6, completed: true });
    state.objectives[1].push({ kind: 'defendor', label: 'Defendor', points: 4, completed: true });
    const battleMission = { kind: 'attack-player', targetPlayer: 2, points: 1, status: 'active' };
    state.missionBatches[0] = { startRound: 1, expiresRound: 12, missions: [battleMission] };
    const battle = api.processCollisionGroup({
        type: 'TARGET', targetSquare: [4, 0],
        candidates: [
            { player: 1, pieceId: battleAttacker.id, from: [0, 10], to: [4, 0],
                pieceType: 'p', contents: battleAttacker.contents, visibleTargetIds: [tower.id] },
            { player: 2, pieceId: tower.id, from: [4, 0], to: [4, 0],
                pieceType: 'r', contents: tower.contents, isStationary: true }
        ]
    });
    document.getElementById('btn-start-battle').onclick();
    document.getElementById('btn-proceed-battle').onclick();
    await battle;
    assert(battleMission.triggered, 'Real collision battles record mission attacks');
    assert(state.objectives[0].find(objective => objective.kind === 'pacifist').attackedPlayer,
        'Real collision battles record Pacifist attacks before merging candidates');
    assert.equal(state.board[4][0].player, 1);
    assert(state.objectives[1].find(objective => objective.kind === 'defendor').castleLost,
        'Real battle capture records the former owner’s loss');
    assert.equal(state.board[4][0].contents.find(unit => unit.type === 'r').castleId, castleId);
    assert.equal(state.board[4][0].contents.find(unit => unit.type === 'r').resourceStockpile.gold, 2,
        'Tower stock follows its Tower unit when captured');
    api.refreshResourceTotals();
    assert.equal(state.resources[0].gold, 2);
    assert.equal(state.resources[1].gold, 0,
        'Player totals are reassigned to the new Tower owner after capture');
    api.updateObjectiveScores();
    assert(state.objectives[1].find(objective => objective.castleId === castleId).completed);
    state.objectives[0].push({ kind: 'defendor', label: 'Defendor', points: 4, completed: true });
    const newOwnerCastle = state.board[4][0];
    const counterAttacker = state.board[4][10];
    state.phase = 'RESOLVING';
    rolls = 0;
    context.Math.random = () => rolls++ === 0 ? 0.999999 : 0.99;
    const counterBattle = api.processCollisionGroup({
        type: 'TARGET', targetSquare: [4, 0],
        candidates: [
            { player: 2, pieceId: counterAttacker.id, from: [4, 10], to: [4, 0],
                pieceType: 'p', contents: counterAttacker.contents },
            { player: 1, pieceId: newOwnerCastle.id, from: [4, 0], to: [4, 0],
                pieceType: 'r', contents: newOwnerCastle.contents, isStationary: true }
        ]
    });
    document.getElementById('btn-start-battle').onclick();
    if (state.pendingCapture) {
        for (const unit of [...state.pendingCapture.contents]) {
            assert(api.decideCapture(2, state.pendingCapture.id, unit.id, 'execute'));
        }
    }
    document.getElementById('btn-proceed-battle').onclick();
    await counterBattle;
    assert(state.objectives[0].find(objective => objective.kind === 'defendor').castleLost,
        'Losing a newly acquired Castle also fails Defendor');
    api.updateObjectiveScores();
    assert(!state.objectives[1].find(objective => objective.kind === 'defendor').completed,
        'Recapturing a Castle does not restore Defendor');
    context.Math.random = Math.random;

    start();
    const routedRoyal = state.board[0][9].contents[0];
    Object.assign(routedRoyal, { routedStacks: 2, routedUntilRound: 10, experience: 2, armour: 1 });
    const royalStack = state.board[0][8];
    royalStack.contents.push(routedRoyal);
    state.board[0][9] = null;
    api.queueUnmergePlan(royalStack, {
        from: [0, 8], type: 'q', unitId: routedRoyal.id, name: routedRoyal.name, heldIndex: 1
    }, [1, 8], null);
    assert.equal(state.plans[0][0].contents[0].routedStacks, 2, 'Unmerge planning preserves routed status');
    await api.resolveAllMoves();
    const splitRoyal = state.board[1][8];
    assert.equal(splitRoyal.contents[0].routedStacks, 2, 'Unmerge resolution preserves routed stacks');
    assert.equal(splitRoyal.contents[0].routedUntilRound, 10, 'Unmerge must not refresh the cooldown');
    assert.equal(splitRoyal.contents[0].experience, 2, 'Unmerge preserves experience');
    assert.equal(splitRoyal.contents[0].armour, 1, 'Unmerge preserves armour');
    api.queueUnmergePlan(splitRoyal, {
        from: [1, 8], type: 'q', unitId: routedRoyal.id, name: routedRoyal.name, heldIndex: 0
    }, [0, 8], royalStack);
    await api.resolveAllMoves();
    assert.equal(state.board[1][8], null, 'Transferred single units leave no source piece');
    const transferredRoyal = state.board[0][8].contents.find(unit => unit.id === routedRoyal.id);
    assert.equal(transferredRoyal.routedStacks, 2, 'Transfer and merge preserve routed stacks');
    assert.equal(transferredRoyal.routedUntilRound, 10, 'Transfer and merge must not reset cooldown');
    assert.equal(state.board[0][8].contents.find(unit => unit.type === 'k').routedStacks, undefined,
        'Fresh allies must not inherit the routed penalty');

    start();
    const blueQueen = state.board[4][9];
    state.board[4][0].contents.push(...blueQueen.contents);
    state.board[4][9] = null;
    const besieger = state.board[0][10];
    state.board[4][1] = besieger;
    state.board[0][10] = null;
    state.sieges = [{
        id: 'test-siege', towerSquare: [4, 0], towerTimer: 0, startedRound: 0,
        attackers: [{ pieceId: besieger.id, player: 1, sourceSquare: [4, 1], timer: 0 }]
    }];
    await api.resolveAllMoves();
    assert.equal(state.scores[0], 2, 'Siege casualties score in the same completed round');

    start();
    const retreatKing = state.board[0][8];
    state.board[0][8] = null;
    state.retreating[0] = [{ contents: retreatKing.contents, reentryRound: 2, battleSquare: [0, 8], player: 1 }];
    state.board.forEach((row, r) => row.forEach((piece, c) => {
        if (!piece) row[c] = {
            id: `filler-${r}-${c}`, player: 1, type: 'p',
            contents: [{ id: `filler-unit-${r}-${c}`, type: 'p', player: 1 }]
        };
    }));
    await api.resolveAllMoves();
    assert.equal(state.scores[0], 0, 'A blocked retreat re-entry does not score a death');
    assert.equal(state.retreating[0].length, 1, 'A retreat waits for an available re-entry square');
    assert.equal(state.scores[1], 0);

    start();
    state.eliminated[1] = true;
    await api.resolveAllMoves();
    assert.notEqual(state.phase, 'GAME_OVER', 'The last player must still reach 20');
    assert.equal(state.scores[0], 4);

    start();
    state.objectives[0] = [{ kind: 'death', unitId: 'missing', targetPlayer: 2, points: 19 }];
    state.objectives[1] = [{ kind: 'death', unitId: 'missing', targetPlayer: 1, points: -19 }];
    await api.resolveAllMoves();
    assert.notEqual(state.phase, 'GAME_OVER', 'Nineteen points must not win');
    assert(!state.eliminated[1], 'Minus nineteen must not defeat a player');

    start();
    removeType(2, 'k');
    removeType(2, 'q');
    state.board.flat().filter(piece => piece && piece.player === 2 && piece.type === 'r')
        .forEach(piece => changeCastleOwner(piece.contents[0].castleId, 1));
    state.objectives[0] = [{ kind: 'defeat', targetPlayer: 2, points: 20 }];
    state.objectives[1] = [{ kind: 'death', unitId: 'missing', targetPlayer: 1, points: -20 }];
    state.multiplayer = true;
    await api.resolveAllMoves();
    assert(state.eliminated[1], 'A -20 player is defeated');
    assert.equal(state.scores[0], 20, 'Enemy-defeat rewards apply before checking victory');
    assert.equal(state.scores[1], -20);
    assert.equal(state.phase, 'GAME_OVER');
    assert(context.gameOver, 'Multiplayer must receive the game-over notification');

    start(4);
    state.eliminated[2] = state.eliminated[3] = true;
    state.objectives[0] = [{ kind: 'defeat', targetPlayer: 3, points: 20 }];
    state.objectives[1] = [{ kind: 'defeat', targetPlayer: 4, points: 21 }];
    await api.resolveAllMoves();
    assert.equal(state.phase, 'GAME_OVER', 'Scores above 20 also win');
    assert.equal(document.getElementById('gameover-title').innerText, 'Red & Blue Win!');

    start();
    state.objectives[0] = [{ kind: 'death', unitId: 'missing', targetPlayer: 2, points: -20 }];
    state.objectives[1] = [{ kind: 'death', unitId: 'missing', targetPlayer: 1, points: -21 }];
    await api.resolveAllMoves();
    assert.equal(state.phase, 'GAME_OVER');
    assert.equal(document.getElementById('gameover-title').innerText, 'Draw!');
    assert(state.eliminated[0] && state.eliminated[1]);
    state.objectives[0] = [];
    api.resolveObjectiveRound();
    assert(state.eliminated[0], 'Defeat remains permanent if the score recovers');

    start();
    state.victoryPoints = 24;
    state.defeatPoints = -24;
    state.objectives[0] = [{ kind: 'death', unitId: 'missing', targetPlayer: 2, points: 23 }];
    state.objectives[1] = [{ kind: 'death', unitId: 'missing', targetPlayer: 1, points: -23 }];
    let thresholdResult = api.resolveObjectiveRound();
    assert.equal(thresholdResult.winners.length, 0);
    assert(!state.eliminated[1], 'Default defeat threshold is not reached at -23');
    state.objectives[0][0].points = 24;
    state.objectives[1][0].points = -24;
    thresholdResult = api.resolveObjectiveRound();
    assert.deepEqual(Array.from(thresholdResult.winners), [0], 'Default victory threshold is inclusive');
    assert(state.eliminated[1], 'Default defeat threshold is inclusive');

    start();
    state.victoryPoints = 7;
    state.defeatPoints = -11;
    state.objectives[0] = [{ kind: 'death', unitId: 'missing', targetPlayer: 2, points: 6 }];
    state.objectives[1] = [{ kind: 'death', unitId: 'missing', targetPlayer: 1, points: -10 }];
    thresholdResult = api.resolveObjectiveRound();
    assert.equal(thresholdResult.winners.length, 0);
    assert(!state.eliminated[1]);
    state.objectives[0][0].points = 7;
    state.objectives[1][0].points = -11;
    thresholdResult = api.resolveObjectiveRound();
    assert.deepEqual(Array.from(thresholdResult.winners), [0]);
    assert(state.eliminated[1], 'Custom independent thresholds apply on the boundary');
    api.renderObjectives(0);
    assert(document.getElementById('objectives-score').innerText.includes('Win: 7 | Defeat: -11'));

    testMissionGeneration();

    const mission = (kind, extra = {}) => ({ kind, points: 2, status: 'active', ...extra });
    const setBatch = (index, missions, startRound = 1) => {
        state.missionBatches[index] = { startRound, expiresRound: startRound + 11, missions };
    };
    for (const completedCount of [0, 1, 2, 3, 4]) {
        start();
        const missions = Array.from({ length: 5 }, (_, index) =>
            mission('attack-player', { targetPlayer: 2, triggered: index < completedCount }));
        setBatch(0, missions);
        state.round = 2;
        api.finishMissionRound(1);
        const batch = state.missionBatches[0];
        assert.equal(batch.completedMissions.length, completedCount);
        assert.deepEqual(Array.from(batch.missions), missions.slice(completedCount));
        api.finishMissionRound(12);
        api.finishMissionRound(12);
        assert.equal(state.missionPoints[0], completedCount ? completedCount * 2 : -2);
        assert.equal(batch.missions.length, 4 - completedCount);
        api.issueMissionBatches(13, () => 0);
        const refreshed = state.missionBatches[0];
        const added = Math.min(3, completedCount + 1);
        assert.equal(refreshed.missions.length, 4 - completedCount + added);
        assert.deepEqual(Array.from(refreshed.missions.slice(added)), missions.slice(completedCount, -1),
            'New missions are prepended and only the oldest unfinished mission is discarded');
        assert.equal(refreshed.completedMissions.length, completedCount);
        api.issueMissionBatches(13, () => 0);
        assert.equal(state.missionBatches[0].missions.length, 4 - completedCount + added,
            'A refresh cannot add missions twice');
    }

    start();
    const onlyMission = mission('attack-player', { targetPlayer: 2, triggered: true });
    setBatch(0, [onlyMission]);
    api.finishMissionRound(1);
    api.finishMissionRound(12);
    api.issueMissionBatches(13, () => 0);
    assert.equal(state.missionBatches[0].missions.length, 3,
        'Completing the entire list grants three new missions even after one success');

    start();
    setBatch(0, []);
    state.missionBatches[0].hadMissionsThisCycle = false;
    api.finishMissionRound(12);
    assert.equal(state.missionPoints[0], 0, 'No penalty when no missions were available');
    api.issueMissionBatches(13, () => 0);
    assert.equal(state.missionBatches[0].missions.length, 1);

    start();
    state.board = state.board.map(row => row.map(() => null));
    state.activePlayers = [true, false, false, false];
    state.provinceResources = Array(16).fill(null);
    state.missionBatches = [null, null, null, null];
    api.issueMissionBatches(1, () => 0);
    assert.equal(state.missionBatches[0].missions.length, 0);
    api.finishMissionRound(12);
    api.issueMissionBatches(13, () => 0);
    api.finishMissionRound(24);
    assert.equal(state.missionPoints[0], 0, 'An empty custom setup never incurs unavailable-mission penalties');

    start();
    const carriedProtection = mission('avoid-player', { targetPlayer: 2 });
    const oldFailure = mission('attack-player', { targetPlayer: 2, status: 'failed' });
    setBatch(0, [carriedProtection, oldFailure]);
    api.finishMissionRound(12);
    assert.equal(carriedProtection.status, 'completed');
    assert.equal(state.missionPoints[0], 2);
    api.issueMissionBatches(13, () => 0);
    api.finishMissionRound(24);
    assert.equal(carriedProtection.status, 'completed', 'Protection missions finish after their 12-round cycle');
    assert.equal(state.missionPoints[0], 0);
    assert(state.missionBatches[0].completedMissions.includes(carriedProtection));

    start();
    state.objectives = [[], [], [], []];
    const redTower = state.board[0][0].contents[0];
    const castleRetention = mission('protect-castle', {
        castleId: redTower.castleId, castleName: 'your Tower'
    });
    setBatch(0, [castleRetention]);
    state.round = 13;
    api.finishMissionRound(12);
    assert.equal(castleRetention.status, 'completed',
        'All surviving protection missions succeed at refresh');
    assert.equal(state.missionPoints[0], 2);
    assert.equal(state.missionBatches[0].missions.length, 0,
        'Completed protection missions are removed from the active batch');

    start();
    state.objectives = [[], [], [], []];
    const enemyKing = state.board[4][8].contents[0];
    const royalDeath = mission('kill-royal', {
        targetPlayer: 2, targetUnit: { id: enemyKing.id, name: enemyKing.name, type: 'k' }
    });
    setBatch(0, [royalDeath]);
    state.board[4][8] = null;
    state.eliminated[1] = true;
    state.round = 2;
    api.finishMissionRound(1);
    assert.equal(royalDeath.status, 'completed', 'Removing a royal completes its temporary elimination mission');
    assert.equal(state.missionPoints[0], 2);

    start();
    state.objectives = [[], [], [], []];
    const heldKing = state.board[4][8].contents[0];
    state.board[4][8] = null;
    state.board[0][10].contents.push({
        ...heldKing, prisonerOf: 1, originalPlayer: 2, prisonerSinceRound: 1
    });
    const bounty = mission('hold-prisoner', {
        targetPlayer: 2,
        targetUnit: { id: heldKing.id, name: heldKing.name, type: 'k' },
        streak: 0
    });
    setBatch(0, [bounty], 2);
    for (let round = 2; round <= 9; round++) api.finishMissionRound(round);
    assert.equal(bounty.status, 'completed', 'Eight complete rounds of custody fulfill the temporary bounty');
    assert.equal(state.missionPoints[0], 2);

    start();
    state.objectives = [[], [], [], []];
    const red = state.board[0][10];
    const blue = state.board[4][10];
    const targetUnit = { id: blue.contents[0].id, name: blue.contents[0].name };
    const redUnit = { id: red.contents[0].id, name: red.contents[0].name };
    const attack = mission('attack-player', { targetPlayer: 2 });
    const attackUnit = mission('attack-unit', { targetPlayer: 2, targetUnit });
    const protectedUnit = mission('protect-unit', { targetUnit: redUnit });
    setBatch(0, [attack, attackUnit, protectedUnit]);
    api.recordMissionBattle([red, blue]);
    state.round = 2;
    api.finishMissionRound(1);
    api.updateObjectiveScores();
    assert.equal(attack.status, 'completed');
    assert.equal(attackUnit.status, 'completed');
    assert.equal(protectedUnit.status, 'failed');
    assert.equal(state.scores[0], 4, 'Successful missions add permanent points once');
    api.finishMissionRound(1);
    assert.equal(state.missionPoints[0], 4, 'Re-evaluation does not duplicate mission rewards');
    state.round = 13;
    api.finishMissionRound(12);
    api.updateObjectiveScores();
    assert.equal(state.scores[0], 4, 'Completed rewards survive batch expiration');

    start();
    const prisonerOnly = { player: 2, contents: [{ id: 'captured-only', player: 2,
        type: 'p', prisonerOf: 2, originalPlayer: 1 }] };
    const noBattle = mission('attack-player', { targetPlayer: 2 });
    setBatch(0, [noBattle]);
    api.recordMissionBattle([state.board[0][10], prisonerOnly]);
    assert(!noBattle.triggered, 'Capturing an unopposed prisoner is not a battle');

    start();
    const raidingPawn = state.board[0][10];
    const defenderCastle = state.board[4][0];
    state.board[0][10] = null;
    state.board[4][1] = raidingPawn;
    const siegeAttack = mission('attack-player', { targetPlayer: 2 });
    const siegeProtection = mission('avoid-player', { targetPlayer: 1 });
    setBatch(0, [siegeAttack]);
    setBatch(1, [siegeProtection]);
    const siegeStore = api.getUnitResourceStore(state.board[0][0].contents[0], true);
    siegeStore.food = 2;
    siegeStore.wood = 2;
    api.refreshResourceTotals();
    api.registerSiegeStarts([{
        player: 1, pieceId: raidingPawn.id, from: [4, 1], to: [4, 0],
        contents: raidingPawn.contents
    }]);
    assert(siegeAttack.triggered, 'Starting a siege records an attack');
    assert.equal(siegeProtection.status, 'failed', 'A siege breaks player protection');
    assert(defenderCastle === state.board[4][0]);

    start();
    const siegePawn = state.board[0][10];
    const siegeTower = state.board[4][0];
    state.board[0][10] = null;
    state.board[4][1] = siegePawn;
    siegeTower.contents.find(unit => unit.type === 'r').gate = [0, 1];
    state.biomes[4][0] = 'forest';
    const siegeFood = api.getUnitResourceStore(state.board[0][0].contents[0], true);
    siegeFood.food = 2;
    siegeFood.wood = 2;
    api.refreshResourceTotals();
    state.objectives = [[{ kind: 'pacifist', label: 'Pacifist', points: 6, completed: true }], [], [], []];
    state.plans[0] = [{ pieceId: siegePawn.id, from: [4, 1], to: [4, 0] }];
    await api.resolveAllMoves();
    assert(state.objectives[0][0].attackedPlayer,     'A real siege on a visible Tower outside owned provinces fails Pacifist');
    assert.equal(state.scores[0], 0, 'Siege failure is scored at round end');

    for (const scenario of ['visible', 'concealed', 'simultaneous']) {
        start();
        const movingPawn = state.board[0][10];
        const stationaryPawn = state.board[4][10];
        state.board[0][10] = state.board[4][10] = null;
        state.board[3][3] = movingPawn;
        const simultaneous = scenario === 'simultaneous';
        state.board[3][simultaneous ? 5 : 4] = stationaryPawn;
        state.biomes[3][4] = scenario === 'concealed' ? 'forest' : 'plains';
        state.objectives = [[{ kind: 'pacifist', label: 'Pacifist', points: 6, completed: true }], [], [], []];
        state.plans[0] = [{ pieceId: movingPawn.id, from: [3, 3], to: [3, 4] }];
        if (simultaneous) state.plans[1] = [{ pieceId: stationaryPawn.id, from: [3, 5], to: [3, 4] }];
        const resolution = api.resolveAllMoves();
        for (let tick = 0; tick < 10; tick++) await Promise.resolve();
        const targetProvinceOwner = api.getProvinceOwners(state.board)[
            api.getProvinceIndex(3, 4, state.boardSize)];
        assert.equal(Boolean(state.objectives[0][0].attackedPlayer),
            scenario === 'visible' && targetProvinceOwner !== 1,
            'Real movement fails Pacifist only for visible attacks outside owned provinces');
        document.getElementById('btn-start-battle').onclick();
        if (state.pendingCapture) {
            for (const unit of [...state.pendingCapture.contents]) {
                assert(api.decideCapture(state.pendingCapture.player, state.pendingCapture.id, unit.id, 'execute'));
            }
        }
        document.getElementById('btn-proceed-battle').onclick();
        await resolution;
        assert.equal(state.scores[0], scenario === 'visible' && targetProvinceOwner !== 1 ? 0 : 6);
    }

    start();
    state.objectives = [[], [], [], []];
    const avoid = mission('avoid-player', { targetPlayer: 2 });
    setBatch(0, [avoid, mission('attack-player', { targetPlayer: 2 }), mission('attack-player', { targetPlayer: 2 })]);
    api.recordMissionAttack(state.board[4][10], state.board[0][10]);
    assert.equal(avoid.status, 'failed');
    state.round = 13;
    api.finishMissionRound(12);
    api.updateObjectiveScores();
    assert.equal(state.scores[0], -2, 'A batch with no successes has one permanent penalty');
    api.finishMissionRound(12);
    assert.equal(state.missionPoints[0], -2, 'The expiration penalty applies only once');

    for (const [victoryPoints, expectedPenalty] of [[40, -4], [10, -2]]) {
        start();
        state.victoryPoints = victoryPoints;
        setBatch(0, [mission('attack-player', { targetPlayer: 2 })]);
        api.finishMissionRound(12);
        assert.equal(state.missionPoints[0], expectedPenalty,
            `No mission success incurs 10% of ${victoryPoints} victory points, with a two-point minimum`);
    }

    start();
    state.objectives = [[], [], [], []];
    const safe = mission('avoid-player', { targetPlayer: 2 });
    setBatch(0, [safe]);
    state.round = 12;
    api.finishMissionRound(11);
    assert.equal(safe.status, 'active');
    state.round = 13;
    api.finishMissionRound(12);
    assert.equal(safe.status, 'completed', 'Protection missions complete on the last round');
    assert.equal(state.missionPoints[0], 2);

    start();
    const blueUnit = state.board[4][10].contents[0];
    blueUnit.type = 'b';
    const blueUnitInfo = { id: blueUnit.id, name: blueUnit.name, type: blueUnit.type };
    const protectedOwnUnit = state.board[0][10].contents[0];
    protectedOwnUnit.type = 'n';
    const protectedOwnUnitInfo = {
        id: protectedOwnUnit.id, name: protectedOwnUnit.name, type: protectedOwnUnit.type
    };
    const killSpecific = mission('kill-unit', { targetPlayer: 2, targetUnit: blueUnitInfo });
    const captureSpecific = mission('capture-unit', { targetPlayer: 2, targetUnit: blueUnitInfo });
    const avoidCapture = mission('avoid-capture', { targetUnit: protectedOwnUnitInfo });
    const avoidKill = mission('avoid-kill', { targetUnit: protectedOwnUnitInfo });
    setBatch(0, [killSpecific, captureSpecific, avoidCapture, avoidKill]);
    state.board[4][10] = null;
    const captive = {
        ...blueUnit, player: 1, originalPlayer: 2, prisonerOf: 1, prisonerSinceRound: 1
    };
    state.board[0][0].contents.push(captive);
    api.recordMissionCapture(1, captive);
    api.finishMissionRound(1);
    assert.equal(captureSpecific.status, 'completed');
    assert.equal(avoidCapture.status, 'active');
    assert.equal(killSpecific.status, 'active');
    assert.equal(avoidKill.status, 'active', 'Capture is not the same as death');
    state.board[0][0].contents = state.board[0][0].contents.filter(unit => unit.id !== blueUnit.id);
    state.deadPieces[1].push(captive);
    api.finishMissionRound(2);
    assert.equal(killSpecific.status, 'completed');
    assert.equal(avoidKill.status, 'active');
    state.board[0][10].contents = state.board[0][10].contents
        .filter(unit => unit.id !== protectedOwnUnit.id);
    api.recordMissionCapture(2, {
        ...protectedOwnUnit, player: 2, originalPlayer: 1, prisonerOf: 2
    });
    assert.equal(avoidCapture.status, 'failed', 'A confirmed capture immediately fails protection');
    state.board[4][0].contents.push({
        ...protectedOwnUnit, player: 2, originalPlayer: 1, prisonerOf: 2
    });
    api.finishMissionRound(3);
    state.board[4][0].contents = state.board[4][0].contents
        .filter(unit => unit.id !== protectedOwnUnit.id);
    state.deadPieces[0].push(protectedOwnUnit);
    api.finishMissionRound(4);
    assert.equal(avoidKill.status, 'failed');

    start();
    const neverCaptured = state.board[4][10].contents[0];
    const impossibleCapture = mission('capture-unit', {
        targetPlayer: 2, targetUnit: { id: neverCaptured.id, name: neverCaptured.name }
    });
    setBatch(0, [impossibleCapture]);
    state.board[4][10] = null;
    state.deadPieces[1].push(neverCaptured);
    api.finishMissionRound(1);
    assert.equal(impossibleCapture.status, 'failed',
        'A capture mission fails when its target dies before the capture event');

    start();
    const doomedCaptive = {
        ...state.board[4][10].contents[0], player: 1, originalPlayer: 2,
        prisonerOf: 1, prisonerSinceRound: 1
    };
    state.board[0][0].contents.push(doomedCaptive);
    const impossibleHold = mission('hold-prisoner', {
        targetPlayer: 2, targetUnit: { id: doomedCaptive.id, name: doomedCaptive.name }, streak: 0
    });
    setBatch(0, [impossibleHold]);
    api.finishMissionRound(1);
    state.board[0][0].contents = state.board[0][0].contents.filter(unit => unit.id !== doomedCaptive.id);
    state.deadPieces[1].push(doomedCaptive);
    api.finishMissionRound(2);
    assert.equal(impossibleHold.status, 'failed',
        'A custody mission fails when its required captive dies');

    start();
    const releasedEnemy = state.board[4][10].contents[0];
    state.board[4][10] = null;
    const enemyCaptive = {
        ...releasedEnemy, player: 1, originalPlayer: 2, prisonerOf: 1
    };
    state.board[0][0].contents.push(enemyCaptive);
    const releaseMission = mission('release-prisoner', {
        targetPlayer: 2, targetUnit: { id: releasedEnemy.id, name: releasedEnemy.name }
    });
    const freedOwn = state.board[0][10].contents[0];
    state.board[0][10].contents = state.board[0][10].contents.filter(unit => unit.id !== freedOwn.id);
    const ownCaptive = { ...freedOwn, player: 2, originalPlayer: 1, prisonerOf: 2 };
    state.board[4][0].contents.push(ownCaptive);
    const freeMission = mission('free-prisoner', {
        targetPlayer: 2, targetUnit: { id: ownCaptive.id, name: ownCaptive.name }
    });
    setBatch(0, [releaseMission, freeMission]);
    state.board[0][0].contents = state.board[0][0].contents.filter(unit => unit.id !== releasedEnemy.id);
    api.recordMissionPrisonerRelease(1, enemyCaptive);
    state.retreating[1].push({ player: 2, contents: [api.restorePrisoner(releasedEnemy)] });
    api.releaseAlliancePrisoners(1, 2);
    api.finishMissionRound(1);
    assert.equal(releaseMission.status, 'completed', 'Releasing a held enemy prisoner fulfills its mission');
    assert.equal(freeMission.status, 'completed', 'An own piece released by any means fulfills its mission');

    start();
    const stationary = state.board[0][10].contents[0];
    const stationaryInfo = { id: stationary.id, name: stationary.name };
    const stillMission = mission('stay-still', {
        targetUnit: stationaryInfo, lastSquare: [0, 10], required: 6, streak: 0
    });
    const nearbyMission = mission('hold-nearby', {
        targetUnit: stationaryInfo, square: [0, 10], required: 4, streak: 0
    });
    setBatch(0, [stillMission, nearbyMission]);
    for (let round = 1; round <= 6; round++) api.finishMissionRound(round);
    assert.equal(nearbyMission.status, 'completed');
    assert.equal(stillMission.status, 'completed');

    start();
    state.provinceResources = Array(16).fill(null);
    state.provinceResources[4] = [{ type: 'wood', row: 5, column: 1 }];
    const raider = state.board[0][10];
    state.board[0][10] = null;
    state.board[5][1] = raider;
    const fourTurnRaid = mission('raid-count', {
        targetPlayer: 2, province: 4, resourceType: 'wood', square: [5, 1], required: 4, turns: 0
    });
    setBatch(0, [fourTurnRaid]);
    api.finishMissionRound(1);
    assert.equal(fourTurnRaid.turns, 1);
    state.board[5][1] = null;
    state.board[5][2] = raider;
    api.finishMissionRound(2);
    assert.equal(fourTurnRaid.turns, 1, 'A missed turn does not erase raid progress');
    state.board[5][2] = null;
    state.board[5][1] = raider;
    api.finishMissionRound(3);
    assert.equal(fourTurnRaid.turns, 2);
    assert.equal(fourTurnRaid.status, 'active');
    state.board[5][1] = null;
    state.board[5][2] = raider;
    api.finishMissionRound(4);
    assert.equal(fourTurnRaid.turns, 2);
    state.board[5][2] = null;
    state.board[5][1] = raider;
    api.finishMissionRound(5);
    assert.equal(fourTurnRaid.turns, 3);
    api.finishMissionRound(6);
    assert.equal(fourTurnRaid.status, 'completed', 'Four raid turns succeed even when nonconsecutive');
    assert.equal(state.missionPoints[0], 2, 'Completing the raid awards its permanent mission points');
    assert.equal(api.getMissionLabel(fourTurnRaid),
        "Raid Blue's Wood site on 4 non-consecutive turns (4/4)");

    start();
    state.provinceResources = Array(16).fill(null);
    state.provinceResources[4] = [{ type: 'wood', row: 5, column: 1 }];
    const legacyRaider = state.board[0][10];
    state.board[0][10] = null;
    state.board[5][1] = legacyRaider;
    const productionRaid = mission('raid', {
        targetPlayer: 2, province: 4, resourceType: 'wood', square: [5, 1]
    });
    setBatch(0, [productionRaid]);
    api.recordMissionRaid(4, { type: 'wood' }, [5, 1], 2, [1], 1);
    assert(productionRaid.triggered, 'A legacy raid triggers only for its matching production site');
    api.finishMissionRound(1);
    assert.equal(productionRaid.status, 'completed',
        'Legacy raid completes from its production event, not occupied-round count');

    start();
    state.provinceResources = Array(16).fill(null);
    state.provinceResources[4] = [{ type: 'wood', row: 5, column: 1 }];
    const countRaider = state.board[0][10];
    state.board[0][10] = null;
    state.board[5][1] = countRaider;
    const threeTurnRaid = mission('raid-three', {
        targetPlayer: 2, province: 4, resourceType: 'wood', square: [5, 1],
        required: 3, turns: 0
    });
    setBatch(0, [threeTurnRaid]);
    api.finishMissionRound(1);
    assert.equal(threeTurnRaid.turns, 1);
    state.board[5][1] = null;
    state.board[5][2] = countRaider;
    api.finishMissionRound(2);
    assert.equal(threeTurnRaid.turns, 1, 'A missed turn does not erase legacy three-turn raid progress');
    state.board[5][2] = null;
    state.board[5][1] = countRaider;
    api.finishMissionRound(3);
    api.finishMissionRound(4);
    assert.equal(threeTurnRaid.status, 'completed',
        'Legacy raid-three counts three qualifying rounds rather than waiting for production');

    start();
    const enemyTower = state.board[4][0];
    const enemyCastleId = enemyTower.contents.find(unit => unit.type === 'r').castleId;
    const castleCapture = mission('capture-castle', { castleId: enemyCastleId });
    const noSiege = mission('no-siege-castle', {
        targetPlayer: 2, castleId: enemyCastleId, required: 12, status: 'active'
    });
    const noAttack = mission('no-attack-player', { targetPlayer: 2, required: 12, streak: 0 });
    setBatch(0, [castleCapture, noSiege, noAttack]);
    api.recordMissionSiegeStart({ player: 1 }, enemyTower);
    assert.equal(noSiege.status, 'failed', 'Starting a siege fails the matching no-siege mission');
    api.recordMissionSiegeCancel({ player: 1, pieceId: 'siege-piece' }, { id: 'other-siege' });
    enemyTower.player = 1;
    enemyTower.contents.forEach(unit => { unit.player = 1; });
    api.finishMissionRound(1);
    assert.equal(castleCapture.status, 'completed', 'Taking the named enemy Tower fulfills the mission');
    assert.equal(noAttack.status, 'active');
    api.recordMissionAttack(state.board[0][10], { player: 2, contents: [{ id: 'target', type: 'p' }] });
    assert.equal(noAttack.status, 'failed');

    start();
    const siegeCancellation = mission('cancel-siege', {
        siegeId: 'siege-test', pieceId: 'siege-piece'
    });
    setBatch(0, [siegeCancellation]);
    api.recordMissionSiegeCancel({ player: 1, pieceId: 'siege-piece' }, {
        id: 'siege-test', attackers: [{ player: 1, pieceId: 'other-siege-piece' }]
    });
    assert(!siegeCancellation.triggered, 'Withdrawing one of multiple besiegers does not cancel the siege');
    api.recordMissionSiegeCancel({ player: 1, pieceId: 'siege-piece' }, {
        id: 'siege-test', attackers: []
    });
    api.finishMissionRound(1);
    assert.equal(siegeCancellation.status, 'completed', 'Withdrawing the last own besieger cancels the siege');

    start();
    const territoryMission = mission('keep-enemies-out', { required: 12, streak: 0 });
    setBatch(0, [territoryMission]);
    const invader = state.board[4][10];
    state.board[4][10] = null;
    state.board[2][2] = invader;
    api.finishMissionRound(1);
    assert.equal(territoryMission.status, 'failed',
        'An enemy occupying owned territory at round-end fails the protection mission');

    start();
    state.objectives = [[], [], [], []];
    const goldSite = { province: 0, resourceType: 'gold', square: [1, 1] };
    state.provinceResources = Array(16).fill(null);
    state.provinceResources[0] = [{ type: 'gold', productionChance: 0, row: 1, column: 1 }];
    const raid = mission('raid-count', {
        ...goldSite, targetPlayer: 1, required: 4, turns: 0
    });
    const protectSite = mission('protect-resource', { ...goldSite, targetPlayer: 1 });
    setBatch(0, [protectSite]);
    setBatch(1, [raid]);
    state.board[1][1] = state.board[4][10];
    state.board[4][10] = null;
    assert(api.resolveResourceProduction(1, () => 0.99));
    assert.equal(protectSite.status, 'failed', 'A raid attempt fails protection even when production fails');
    state.round = 2;
    api.finishMissionRound(1);
    assert.equal(raid.turns, 1, 'The first occupied round counts even when production fails');
    for (let round = 2; round <= 4; round++) {
        state.round = round + 1;
        api.finishMissionRound(round);
    }
    assert.equal(raid.status, 'completed', 'Four qualifying rounds complete the raid mission');

    start();
    state.objectives = [[], [], [], []];
    state.provinceResources = Array(16).fill(null);
    state.provinceResources[0] = [{ type: 'gold', productionChance: 0, row: 1, column: 1 }];
    const lastRoundRaid = mission('raid-count', {
        ...goldSite, targetPlayer: 1, required: 4, turns: 3
    });
    const lastRoundProtection = mission('protect-resource', { ...goldSite, targetPlayer: 1 });
    setBatch(0, [lastRoundProtection]);
    setBatch(1, [lastRoundRaid]);
    state.board[1][1] = state.board[4][10];
    state.board[4][10] = null;
    state.round = 12;
    await api.resolveAllMoves();
    assert.equal(lastRoundRaid.status, 'completed', 'Raids on the final round are recorded before expiry');
    assert.equal(lastRoundProtection.status, 'failed');
    assert.equal(state.scores[0], -2);
    assert.equal(state.scores[1], 2);

    start();
    state.objectives = [[], [], [], []];
    const pawn = state.board[0][10];
    const pawnInfo = { id: pawn.contents[0].id, name: pawn.contents[0].name };
    const destination = 4;
    const hold = mission('hold-province', { targetUnit: pawnInfo, province: destination, required: 4, streak: 0 });
    const fallback = mission('fallback', { units: [pawnInfo], all: false });
    setBatch(0, [hold, fallback]);
    state.board[4][10] = pawn;
    state.board[0][10] = null;
    state.board[4][1] = pawn;
    state.board[4][10] = null;
    for (let round = 1; round <= 3; round++) {
        state.round = round + 1;
        api.finishMissionRound(round);
    }
    assert.equal(hold.streak, 3);
    api.finishMissionRound(3);
    assert.equal(hold.streak, 3, 'A round is never counted twice');
    assert.equal(fallback.status, 'active', 'An enemy-owned province does not satisfy fallback');
    state.board[8][1] = pawn;
    state.board[4][1] = null;
    state.round = 5;
    api.finishMissionRound(4);
    assert.equal(hold.streak, 0, 'Leaving the province resets the consecutive streak');
    state.board[4][1] = pawn;
    state.board[8][1] = null;
    for (let round = 5; round <= 8; round++) {
        state.round = round + 1;
        api.finishMissionRound(round);
    }
    assert.equal(hold.status, 'completed');
    state.board[0][1] = pawn;
    state.board[4][1] = null;
    state.round = 10;
    api.finishMissionRound(9);
    assert.equal(fallback.status, 'completed');

    start();
    const allFallback = mission('fallback', { all: true, units: [] });
    setBatch(0, [allFallback]);
    const ownCastle = state.board[0][0];
    for (const column of [8, 9, 10]) {
        ownCastle.contents.push(...state.board[0][column].contents);
        state.board[0][column] = null;
    }
    state.retreating[0] = [{ player: 1, contents: [{ id: 'fallback-retreat', player: 1, type: 'p' }] }];
    state.round = 2;
    api.finishMissionRound(1);
    assert.equal(allFallback.status, 'active', 'Fallback-all waits for retreating units');
    state.retreating[0] = [];
    state.round = 3;
    api.finishMissionRound(2);
    assert.equal(allFallback.status, 'completed');

    start();
    state.objectives = [[], [], [], []];
    const redCastle = state.board[0][0];
    const redPawn = state.board[0][10];
    const redKingPiece = state.board[0][8];
    const garrison = mission('hold-unit-group-castle', { targetTypes: ['p', 'n'],
        castleId: redCastle.contents[0].castleId, required: 6, streak: 0, castleName: 'your Tower' });
    const royalGarrison = mission('hold-unit-group-castle', { targetTypes: ['q', 'k'],
        castleId: redCastle.contents[0].castleId, required: 6, streak: 0, castleName: 'your Tower' });
    setBatch(0, [garrison, royalGarrison]);
    redCastle.contents.push(...redPawn.contents, ...redKingPiece.contents);
    state.board[0][10] = null;
    state.board[0][8] = null;
    for (let round = 1; round <= 6; round++) {
        state.round = round + 1;
        api.finishMissionRound(round);
    }
    assert.equal(garrison.status, 'completed', 'A qualifying unit type must stay in the specified Tower');
    assert.equal(api.getMissionLabel(garrison),
        'Keep a Pawn or Horse in your Tower for 6 consecutive rounds (6/6)');
    assert.equal(royalGarrison.status, 'completed');
    assert.equal(api.getMissionLabel(royalGarrison),
        'Keep a Queen or King in your Tower for 6 consecutive rounds (6/6)');

    const interruptedGarrison = mission('hold-unit-group-castle', {
        targetTypes: ['q', 'k'], castleId: redCastle.contents[0].castleId,
        required: 6, streak: 0, castleName: 'your Tower'
    });
    setBatch(0, [interruptedGarrison], 7);
    for (let round = 7; round <= 9; round++) {
        state.round = round + 1;
        api.finishMissionRound(round);
    }
    redCastle.contents = redCastle.contents.filter(unit => !redKingPiece.contents.includes(unit));
    state.board[0][8] = redKingPiece;
    state.round = 11;
    api.finishMissionRound(10);
    assert.equal(interruptedGarrison.streak, 0, 'Removing all qualifying types resets the Tower streak');
    redCastle.contents.push(...redKingPiece.contents);
    state.board[0][8] = null;
    for (let round = 11; round <= 16; round++) {
        state.round = round + 1;
        api.finishMissionRound(round);
    }
    assert.equal(interruptedGarrison.status, 'completed',
        'The Tower streak completes after six consecutive qualifying rounds');

    start();
    state.objectives = [[], [], [], []];
    const redCastleId = state.board[0][0].contents[0].castleId;
    const castleProtection = mission('protect-castle', {
        castleId: redCastleId, castleName: 'your Tower'
    });
    setBatch(0, [castleProtection]);
    changeCastleOwner(redCastleId, 2);
    api.recordMissionCastleOwnership();
    assert.equal(castleProtection.status, 'failed', 'Losing a protected castle fails the mission');

    start();
    state.objectives = [[], [], [], []];
    setBatch(0, [mission('attack-player', { targetPlayer: 2 })]);
    const firstBatch = state.missionBatches[0];
    state.round = 8;
    await api.resolveAllMoves();
    assert.equal(state.missionBatches[0], firstBatch, 'Missions do not refresh at the former 8-round boundary');
    state.round = 11;
    await api.resolveAllMoves();
    assert.equal(state.missionBatches[0], firstBatch, 'Missions remain active through round 12');
    state.round = 12;
    await api.resolveAllMoves();
    assert.equal(state.missionPoints[0], -2);
    assert.equal(state.scores[0], -2);
    assert.equal(state.missionBatches[0].startRound, 13, 'A fresh batch starts after the twelfth round');
    assert.equal(state.missionBatches[0].expiresRound, 24, 'The next batch lasts a full 12 rounds');
    assert.equal(state.missionBatches[0].missions.length, 1);
    state.round = 24;
    await api.resolveAllMoves();
    assert.equal(state.missionBatches[0].startRound, 25, 'Later batches refresh on the same cycle');

    start();
    state.objectives = [[], [], [], []];
    const realPawn = state.board[0][10];
    state.board[0][10] = null;
    state.board[0][1] = realPawn;
    setBatch(0, [mission('fallback', { units: [{ id: realPawn.contents[0].id, name: 'pawn' }], all: false })]);
    await api.resolveAllMoves();
    assert.equal(state.scores[0], 2, 'A mission success contributes to the actual end-of-round score');

    start();
    state.objectives = [[{ kind: 'death', unitId: 'missing', targetPlayer: 2, points: -18 }], [], [], []];
    setBatch(0, [mission('attack-player', { targetPlayer: 2 })]);
    state.round = 12;
    await api.resolveAllMoves();
    assert.equal(state.scores[0], -20);
    assert(state.eliminated[0], 'Batch expiration can eliminate a player in the same round');
    assert.equal(state.missionBatches[0].startRound, 1, 'Eliminated players receive no new missions');

    state.multiplayer = true;
    api.startNewGame([true, true, false, false], setup());
    assert.equal(state.missionBatches[0].startRound, 1, 'The first mission batch is available at game start');
    assert.equal(state.missionBatches[0].missions.length, 3);
    const trackedUnit = state.board[4][10].contents[0];
    const tracked = mission('attack-unit', { targetPlayer: 2, targetUnit: { id: trackedUnit.id, name: trackedUnit.name } });
    setBatch(0, [tracked]);
    const boardElement = document.getElementById('board');
    boardElement.children = Array.from({ length: 256 }, () => element());
    const fogSquare = boardElement.children[4 * 16 + 10];
    fogSquare.classList.add('sq-fog');
    const button = { dataset: { missionIndex: '0' }, title: '', closest: () => button };
    document.getElementById('temporary-objectives-list').handlers.click({ target: button });
    assert(fogSquare.classList.contains('sq-mission-target'));
    assert(fogSquare.classList.contains('sq-fog'), 'Highlighting must not alter fog');
    state.board[5][10] = state.board[4][10];
    state.board[4][10] = null;
    document.getElementById('temporary-objectives-list').handlers.click({ target: button });
    assert(!fogSquare.classList.contains('sq-mission-target'));
    assert(boardElement.children[5 * 16 + 10].classList.contains('sq-mission-target'),
        'The target highlight follows the named unit');
    const playerTarget = mission('attack-player', { targetPlayer: 2 });
    const capitalTarget = api.getMissionTargetSquares(playerTarget, 1);
    assert.equal(capitalTarget.length, 1, 'Player-only missions locate only the capital');
    const capitalColumn = state.board[4][0].contents[0].id === state.capitalTowerIds[1] ? 0 : 4;
    assert.deepEqual(Array.from(capitalTarget[0]), [4, capitalColumn]);

    start();
    assert(state.scores.every((score, index) =>
        score === 4 * state.objectives[index].filter(objective => objective.kind === 'defendor').length));
    assert(state.objectives.flat().every(objective =>
        objective.completed === (objective.kind === 'defendor') && !objective.castleLost), 'Restart clears progress');
    state.biomes[3][3] = 'hill';
    const defender = state.board[0][10];
    const enemy = state.board[4][10];
    const ally = state.board[0][9];
    state.board[0][10] = state.board[4][10] = state.board[0][9] = null;
    state.board[3][3] = defender;
    state.board[2][3] = enemy;
    state.board[3][2] = ally;
    state.hillHeld = Array.from({ length: 16 }, () => Array(16).fill(null));
    state.hillHeld[3][3] = { player: 1, ids: defender.contents.map(unit => unit.id) };
    let displayedBattle;
    context.renderBattleCandidates = group => { displayedBattle = group; };
    api.processCollisionGroup({
        type: 'TARGET', targetSquare: [3, 3], candidates: [
            { player: 1, pieceId: defender.id, from: [3, 3], to: [3, 3],
                pieceType: defender.type, contents: defender.contents, isStationary: true },
            { player: 1, pieceId: ally.id, from: [3, 2], to: [3, 3],
                pieceType: ally.type, contents: ally.contents },
            { player: 2, pieceId: enemy.id, from: [2, 3], to: [3, 3],
                pieceType: enemy.type, contents: enemy.contents }
        ]
    });
    assert.equal(displayedBattle.candidates.find(candidate => candidate.player === 1).terrainBonus, 0.25,
        'The held hill bonus must survive the real same-player merge');
    assert.equal(displayedBattle.candidates.find(candidate => candidate.player === 2).terrainBonus, 0,
        'Arriving attackers must not receive the hill bonus');
    start();
    api.initializeMissions();
    state.round = 5;
    state.board[8][8] = { id: 'rebel-castle', player: 0, type: 'r', contents: [
        { id: 'rebel-tower', castleId: 'original-tower', player: 0, type: 'r', name: 'Old tower', gate: [0, 1],
            resourceStockpile: { gold: 4 } },
        { id: 'garrison', player: 0, type: 'p', name: 'Rebel' },
        { id: 'prisoner', player: 0, originalPlayer: 2, prisonerOf: 0, type: 'n', name: 'Prisoner' }
    ] };
    state.board[8][8] = [state.board[8][8], { id: 'visiting-army', player: 1, type: 'n', contents: [
        { id: 'visitor', player: 1, type: 'n', name: 'Visitor' }
    ] }];
    state.board[8][9] = { id: 'second-castle', player: 0, type: 'r', contents: [
        { id: 'second-tower', player: 0, type: 'r', name: 'Second tower', gate: [1, 0] }
    ] };
    state.board[9][8] = { id: 'rebel-roamer', player: 0, type: 'p', contents: [
        { id: 'roamer', player: 0, type: 'p', name: 'Rebel' }
    ] };
    state.board[9][9] = { id: 'besieger', player: 1, type: 'p', contents: [
        { id: 'besieger-unit', player: 1, type: 'p', name: 'Besieger' }
    ] };
    state.sieges = [{ id: 'siege', towerSquare: [8, 8], towerTimer: 2,
        attackers: [{ pieceId: 'besieger', player: 1, sourceSquare: [9, 9], timer: 1 }] }];
    state.board[0][1] = { id: 'contested-rebel', player: 0, type: 'r', contents: [
        { id: 'contested-tower', player: 0, type: 'r', name: 'Rebel tower' }
    ] };
    const oldObjectives = JSON.stringify(state.objectives.slice(0, 2));
    const oldMissions = JSON.stringify(state.missionBatches.slice(0, 2));
    const oldScores = JSON.stringify(state.scores.slice(0, 2));
    assert(api.getRebelJoinProvinces().includes(10));
    assert(!api.getRebelJoinProvinces().includes(0), 'A contested province is not rebel-owned');
    api.settleLatePlayer(2, 10);
    assert.equal(state.board[8][8][0].player, 3);
    assert.equal(state.board[8][8][1].id, 'visiting-army');
    assert.equal(state.board[8][9].player, 3);
    assert.equal(state.board[9][8], null);
    assert.equal(state.board[9][9].id, 'besieger');
    assert.equal(state.sieges[0].attackers[0].pieceId, 'besieger');
    assert.equal(state.retreating[1].at(-1).contents[0].id, 'prisoner');
    assert(state.retreating[1].at(-1).released, 'Prisoners are released without loss');
    assert.deepEqual(Array.from(state.board[8][8][0].contents.map(unit => unit.type)).sort(),
        ['b', 'k', 'n', 'p', 'p', 'q', 'r']);
    assert.equal(state.board[8][8][0].contents[0].resourceStockpile.gold, 4);
    assert.equal(state.capitalTowerIds[2], 'rebel-tower');
    assert.equal(state.board[8][8][0].contents[0].castleId, 'original-tower');
    assert.equal(state.objectives[2].find(objective => objective.kind === 'capital-loss-penalty').castleId,
        'original-tower');
    assert.equal(state.provinceFood[10], 6);
    api.reconcileCapitals();
    assert.equal(state.capitalTowerIds[2], 'rebel-tower', 'A shared castle square retains the capital');
    assert.equal(state.objectives[2].length, 6);
    assert.equal(state.missionBatches[2].startRound, 5);
    assert.equal(state.missionBatches[2].expiresRound, 12);
    assert.equal(JSON.stringify(state.objectives.slice(0, 2)), oldObjectives);
    assert.equal(JSON.stringify(state.missionBatches.slice(0, 2)), oldMissions);
    assert.equal(JSON.stringify(state.scores.slice(0, 2)), oldScores);
    assert(!api.getRebelJoinProvinces().includes(10));
    console.log('Objective rules, capture, privacy and round-resolution checks passed');
}
run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
