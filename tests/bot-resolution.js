// Run with: node tests/bot-resolution.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function element() {
    const classes = new Set();
    return {
        children: [], style: {}, dataset: {}, innerText: '', innerHTML: '', className: '',
        disabled: false, parentElement: null,
        classList: {
            add: value => classes.add(value),
            remove: value => classes.delete(value),
            contains: value => classes.has(value),
            toggle: (value, enabled) => enabled ? classes.add(value) : classes.delete(value)
        },
        addEventListener() {},
        append(...items) { this.children.push(...items); },
        appendChild(item) { this.children.push(item); },
        querySelector() { return element(); },
        querySelectorAll() { return []; },
        setAttribute(name, value) { this[name] = value; },
        removeAttribute(name) { delete this[name]; },
        getBoundingClientRect() { return { left: 0, top: 0, right: 100, bottom: 100 }; }
    };
}

const elements = new Map();
const getElement = id => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
};
const context = vm.createContext({
    console,
    document: {
        getElementById: getElement, createElement: element,
        querySelector: () => element(), querySelectorAll: () => []
    },
    window: { addEventListener() {} },
    setTimeout(callback) { callback(); return 1; },
    clearTimeout() {},
    saveCustomSetup() {},
    renderStartingPositionSelection() {},
    Multiplayer: {
        isPendingCommit: () => false,
        refreshControls() {},
        onBoardRendered() {},
        isHost: () => true,
        getMyIndex: () => 0,
        syncAlliedState() {},
        broadcastResolutionStart() {},
        requestBattleProgress(stage, progressId, action) { action(); },
        advanceInterceptRound: async () => {},
        beginNextRound() {},
        getBadge: () => ({ text: '', ready: false })
    }
});

for (const name of [
    'constants', 'models', 'game-state', 'planning-timer', 'setup-utils',
    'diplomacy-rules', 'map-geometry', 'board-utils', 'capital-rules',
    'movement-rules', 'planning-rules', 'battle-rules', 'siege-rules',
    'retreat-rules', 'prisoner-rules', 'objective-rules', 'mission-rules',
    'bot-observation', 'bot-players', 'board-renderer', 'resource-purchases',
    'status-ui', 'battle-ui', 'province-food', 'allied-resolution',
    'path-planning', 'mercenaries', 'game'
]) {
    vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context, { filename: `${name}.js` });
}

const multiplayerSource = fs.readFileSync('js/multiplayer.js', 'utf8');
const sanitizePlanStart = multiplayerSource.indexOf('    function sanitizePlan(index, plan) {');
const sanitizePlanEnd = multiplayerSource.indexOf('\n    function handleArmourRequest', sanitizePlanStart);
assert(sanitizePlanStart >= 0 && sanitizePlanEnd > sanitizePlanStart,
    'Host plan sanitizer is available for bot integration tests');
vm.runInContext(`${multiplayerSource.slice(sanitizePlanStart, sanitizePlanEnd)}
    this.sanitizeBotPlan = sanitizePlan;`, context, { filename: 'multiplayer.js' });

vm.runInContext(`
    renderBoard = () => {};
    renderPlanArrows = () => {};
    logAction = () => {};
    logRoundHeader = () => {};
    animatePlannedMovements = async () => {};
    wait = async () => {};
    openBattleLuckyCardWindow = async () => {};
    setBattleTarget = () => {};
    clearBattleTarget = () => {};
    updatePlayerCards = () => {};
    updateRoundDisplay = () => {};
`, context);

const api = vm.runInContext(`({
    state: gameState, BotPlayers, getBotObservation, resolveAllMoves, createUnit,
    sanitizeBotPlan, decideCapture
})`, context);

const resetState = api.state.reset.bind(api.state);
api.state.reset = () => {
    resetState();
    api.state.seaEnabled = false;
};

const resolveAllMoves = api.resolveAllMoves;
api.resolveAllMoves = async () => {
    let settled = false;
    let failure;
    const resolution = resolveAllMoves().then(
        () => { settled = true; },
        error => { failure = error; settled = true; }
    );
    for (let step = 0; step < 100 && !settled; step++) {
        await new Promise(resolve => setImmediate(resolve));
        const pending = api.state.pendingCapture;
        if (pending) {
            for (const unit of [...pending.contents]) {
                const fate = api.BotPlayers.captureFate(api.getBotObservation(pending.player), unit);
                assert(api.decideCapture(pending.player, pending.id, unit.id, fate),
                    'The normal capture validator accepts the bot decision');
            }
        }
        const start = getElement('btn-start-battle');
        const proceed = getElement('btn-proceed-battle');
        if (!start.classList.contains('hidden')) start.onclick?.();
        if (!api.state.pendingCapture && !proceed.classList.contains('hidden')) proceed.onclick?.();
    }
    assert(settled, 'Round resolution must finish rather than silently exit at an unanswered prompt');
    await resolution;
    if (failure) throw failure;
};

async function resolveWithCaptureBattleRolls() {
    const battleMath = vm.runInContext('Math', context);
    const originalRandom = battleMath.random;
    let roll = 0;
    // The first candidate wins; winners survive and fully routed defenders are captured.
    battleMath.random = () => roll++ === 0 ? 0 : 0.99;
    try {
        await api.resolveAllMoves();
    } finally {
        battleMath.random = originalRandom;
    }
}

async function run() {
    const state = api.state;
    const progressionCoverage = new Set();
    const conflictCoverage = new Set();
    const coverMissions = (kinds, scope = 'both') => {
        for (const kind of kinds) {
            if (scope !== 'conflict') progressionCoverage.add(kind);
            if (scope !== 'progression') conflictCoverage.add(kind);
        }
    };
    state.reset();
    state.boardSize = 12;
    state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
    state.biomes = Array.from({ length: 12 }, () => Array(12).fill('plains'));
    state.activePlayers = [true, true, false, false];
    state.eliminated = [false, false, true, true];
    state.multiplayer = true;
    state.phase = 'PLANNING';
    state.round = 1;
    state.turnIndex = 0;
    state.mapSeed = 'bot-resolution';
    state.provinceDistribution = 'legacy';
    state.provinceSizeVariety = 'same';
    state.diplomacy = [{ players: [0, 1], status: 'war', requestedBy: null }];
    state.objectives = [[], [], [], []];
    state.missionPoints = [0, 0, 0, 0];
    state.missionBatches = [{
        startRound: 1, expiresRound: 12, missions: [{
            kind: 'hold-nearby', status: 'active', targetUnit: { id: 'mission-runner' },
            square: [1, 2], required: 2, streak: 0, points: 2
        }], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
    }, null, null, null];
    const runner = {
        id: 'mission-runner-stack', player: 1, type: 'n',
        contents: [api.createUnit(1, 'n', 'mission-runner')]
    };
    state.board[1][1] = runner;

    const firstProposal = api.BotPlayers.plan(api.getBotObservation(1));
    assert(firstProposal.some(order => order.pieceId === runner.id &&
        order.to[0] === 1 && order.to[1] === 2),
    'Bot plans the adjacent move toward its named-unit hold mission');
    const firstPlan = api.sanitizeBotPlan(0, firstProposal);
    assert(firstPlan && firstPlan.some(order => order.pieceId === runner.id &&
        order.to[0] === 1 && order.to[1] === 2),
    'The host sanitizer accepts the legal bot mission move');
    state.plans[0] = firstPlan;
    await api.resolveAllMoves();
    assert.equal(state.board[1][2]?.id, runner.id,
        'The simultaneous resolver applies the bot movement');
    assert.equal(state.missionBatches[0].missions[0].streak, 1,
        'The accepted move advances mission progress through normal round resolution');

    state.phase = 'PLANNING';
    const secondProposal = api.BotPlayers.plan(api.getBotObservation(1));
    state.plans[0] = api.sanitizeBotPlan(0, secondProposal);
    assert(state.plans[0], 'The host sanitizer accepts the bot hold on its second progress round');
    assert(!state.plans[0].some(order => order.pieceId === runner.id),
        'The bot does not leave the exact-square hold during its second progress round');
    await api.resolveAllMoves();
    assert.equal(state.missionPoints[0], 2,
        'Normal resolution completes and scores the multi-round mission');

    const adjacentProvince = vm.runInContext(`(() => {
        const map = getTerritoryMap(gameState.boardSize, gameState.mapSeed,
            gameState.provinceDistribution, gameState.provinceSizeVariety);
        const from = [1, 2];
        const currentProvince = getProvinceIndex(...from, gameState.boardSize, map);
        const square = getTerritoryNeighbors(...from, map).find(next =>
            getProvinceIndex(...next, gameState.boardSize, map) !== currentProvince);
        return square && {
            square,
            province: getProvinceIndex(...square, gameState.boardSize, map)
        };
    })()`, context);
    assert(adjacentProvince, 'Fixture has a neighboring province for the hold mission');
    state.phase = 'PLANNING';
    state.missionPoints[0] = 0;
    state.missionBatches[0] = {
        startRound: state.round, expiresRound: state.round + 10,
        missions: [{
            kind: 'hold-province', status: 'active', targetUnit: { id: 'mission-runner' },
            province: adjacentProvince.province, required: 2, streak: 0, points: 3
        }], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
    };
    for (let attempt = 0; attempt < 6 && state.missionPoints[0] !== 3; attempt++) {
        state.phase = 'PLANNING';
        const proposal = api.BotPlayers.plan(api.getBotObservation(1));
        const accepted = api.sanitizeBotPlan(0, proposal);
        assert(accepted, 'The host sanitizer accepts each hold-province proposal');
        state.plans[0] = accepted;
        await api.resolveAllMoves();
    }
    assert.equal(state.missionPoints[0], 3,
        'The bot reaches and holds a neighboring province through sanitized multi-round resolution');

    const runnerLocation = state.board.flatMap((row, r) =>
        row.flatMap((piece, c) => piece?.id === runner.id ? [[r, c]] : []))[0];
    state.board[runnerLocation[0]][runnerLocation[1]] = null;
    state.board[1][2] = runner;
    context.holdProvinceTarget = adjacentProvince.province;
    const competingGoals = vm.runInContext(`(() => {
        const map = getTerritoryMap(gameState.boardSize, gameState.mapSeed,
            gameState.provinceDistribution, gameState.provinceSizeVariety);
        const from = [1, 2];
        const holdNearby = getTerritoriesInRange(from, 3, map)
            .filter(entry => entry.distance > 0)
            .map(entry => ({
                square: entry.square,
                province: getProvinceIndex(...entry.square, gameState.boardSize, map)
            })).find(choice => choice.province !== holdProvinceTarget);
        return holdNearby && holdNearby.province !== holdProvinceTarget ? { holdNearby } : null;
    })()`, context);
    assert(competingGoals, 'Fixture has two neighboring provinces for competing holds');
    state.phase = 'PLANNING';
    state.missionPoints[0] = 0;
    state.missionBatches[0] = {
        startRound: state.round, expiresRound: state.round + 10,
        missions: [
            {
                kind: 'hold-province', status: 'active', targetUnit: { id: 'mission-runner' },
                province: adjacentProvince.province, required: 2, streak: 0, points: 1
            },
            {
                kind: 'hold-nearby', status: 'active', targetUnit: { id: 'mission-runner' },
                square: competingGoals.holdNearby.square, required: 1, streak: 0, points: 10
            }
        ], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
    };
    const competingProposal = api.BotPlayers.plan(api.getBotObservation(1));
    const competingPlan = api.sanitizeBotPlan(0, competingProposal);
    assert(competingPlan, 'The host sanitizer accepts the competing-mission plan');
    assert(competingPlan.some(order => order.pieceId === runner.id &&
        order.to[0] === competingGoals.holdNearby.square[0] &&
        order.to[1] === competingGoals.holdNearby.square[1]),
    'The higher-value reachable named hold wins over the lower-value province mission');
    state.plans[0] = competingPlan;
    await api.resolveAllMoves();
    assert.equal(state.missionPoints[0], 10,
        'Normal resolution completes the selected mission');
    assert.equal(state.missionBatches[0].missions[0].streak, 0,
        'Normal resolution resets progress on the conflicting province mission');
    coverMissions(['hold-nearby', 'hold-province']);

    for (const kind of ['return-unit', 'enter-enemy-province']) {
        state.reset();
        Object.assign(state, {
            boardSize: 12,
            board: Array.from({ length: 12 }, () => Array(12).fill(null)),
            biomes: Array.from({ length: 12 }, () => Array(12).fill('mountain')),
            activePlayers: [true, true, false, false],
            eliminated: [false, false, true, true],
            multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
            mapSeed: 'bot-resolution', provinceDistribution: 'legacy',
            provinceSizeVariety: 'same',
            diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
            objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0]
        });
        const layout = vm.runInContext(`(() => {
            const map = getTerritoryMap(gameState.boardSize, gameState.mapSeed,
                gameState.provinceDistribution, gameState.provinceSizeVariety);
            const source = [1, 2];
            const province = getProvinceIndex(...source, gameState.boardSize, map);
            const target = getTerritoryNeighbors(...source, map).find(square =>
                getProvinceIndex(...square, gameState.boardSize, map) !== province);
            const towerIndex = map.provinceCells.findIndex((value, index) =>
                value === province && index !== source[0] * gameState.boardSize + source[1]);
            return { source, province, target,
                tower: [Math.floor(towerIndex / gameState.boardSize), towerIndex % gameState.boardSize] };
        })()`, context);
        assert(layout.target && layout.tower[0] >= 0, 'Fixture has a border and province Castle');
        for (const square of [layout.source, layout.target, layout.tower]) {
            state.biomes[square[0]][square[1]] = 'plains';
        }
        const owner = kind === 'return-unit' ? 1 : 2;
        state.board[layout.tower[0]][layout.tower[1]] = {
            id: 'positioning-castle', player: owner, type: 'r',
            contents: [Object.assign(api.createUnit(owner, 'r', 'positioning-tower'), {
                castleId: 'positioning-castle', gate: [0, 1]
            })]
        };
        state.board[layout.source[0]][layout.source[1]] = {
            id: 'positioned-runner', player: 1, type: 'n',
            contents: [api.createUnit(1, 'n', 'positioned-horse')]
        };
        state.missionBatches = [{
            startRound: 1, expiresRound: 12, missions: [
                { kind, status: 'active', targetUnit: { id: 'positioned-horse' },
                    province: layout.province, targetPlayer: 2, points: 3 },
                { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'positioned-horse' },
                    square: layout.target, required: 1, streak: 0, points: 12 }
            ], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
        }, null, null, null];
        const firstProposal = api.BotPlayers.plan(api.getBotObservation(1));
        assert(!firstProposal.some(order => order.pieceId === 'positioned-runner'),
            `${kind}: the already-positioned unit waits for authoritative scoring`);
        const firstPlan = api.sanitizeBotPlan(0, firstProposal);
        assert(firstPlan, `${kind}: the host accepts the waiting plan`);
        state.plans[0] = firstPlan;
        await api.resolveAllMoves();
        assert.equal(state.missionPoints[0], 3, `${kind}: normal resolution credits the position`);
        assert.equal(state.board[layout.source[0]][layout.source[1]]?.id, 'positioned-runner',
            `${kind}: the named unit remains in the required province`);

        state.phase = 'PLANNING';
        const nextProposal = api.BotPlayers.plan(api.getBotObservation(1));
        const nextPlan = api.sanitizeBotPlan(0, nextProposal);
        assert(nextPlan?.some(order => order.pieceId === 'positioned-runner' &&
            order.to[0] === layout.target[0] && order.to[1] === layout.target[1]),
        `${kind}: after scoring, the host accepts movement to the competing mission`);
        state.plans[0] = nextPlan;
        await api.resolveAllMoves();
        assert.equal(state.missionPoints[0], 15,
            `${kind}: the competing mission scores on the next round`);
    }

    for (const kind of ['return-unit', 'enter-enemy-province', 'fallback', 'fallback-all']) {
        state.reset();
        Object.assign(state, {
            boardSize: 12,
            board: Array.from({ length: 12 }, () => Array(12).fill(null)),
            biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
            activePlayers: [true, true, false, false],
            eliminated: [false, false, true, true],
            multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
            mapSeed: 'bot-resolution', provinceDistribution: 'legacy',
            provinceSizeVariety: 'same',
            diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
            objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0]
        });
        const layout = vm.runInContext(`(() => {
            const map = getTerritoryMap(gameState.boardSize, gameState.mapSeed,
                gameState.provinceDistribution, gameState.provinceSizeVariety);
            const border = [1, 2];
            const sourceProvince = getProvinceIndex(...border, gameState.boardSize, map);
            const target = getTerritoryNeighbors(...border, map).find(square =>
                getProvinceIndex(...square, gameState.boardSize, map) !== sourceProvince);
            const targetProvince = getProvinceIndex(...target, gameState.boardSize, map);
            const from = getTerritoryNeighbors(...border, map).find(square =>
                getProvinceIndex(...square, gameState.boardSize, map) === sourceProvince &&
                getTerritoryNeighbors(...square, map).every(next =>
                    getProvinceIndex(...next, gameState.boardSize, map) !== targetProvince));
            const competing = from && getTerritoryNeighbors(...from, map).find(square =>
                getProvinceIndex(...square, gameState.boardSize, map) === sourceProvince &&
                (square[0] !== border[0] || square[1] !== border[1]));
            const tower = map.provinceCells.findIndex((value, index) =>
                value === targetProvince && index !== target[0] * gameState.boardSize + target[1]);
            return { from, competing, target, targetProvince,
                tower: [Math.floor(tower / gameState.boardSize), tower % gameState.boardSize] };
        })()`, context);
        assert(layout.from && layout.competing, 'Fixture has a two-step route and a conflicting hold');
        const towerOwner = kind === 'enter-enemy-province' ? 2 : 1;
        state.board[layout.tower[0]][layout.tower[1]] = {
            id: 'destination-castle', player: towerOwner, type: 'r',
            contents: [Object.assign(api.createUnit(towerOwner, 'r', 'destination-tower'), {
                castleId: 'destination-castle', gate: [0, 1]
            })]
        };
        state.board[layout.from[0]][layout.from[1]] = {
            id: 'province-runner', player: 1, type: 'n',
            contents: [api.createUnit(1, 'n', 'province-horse')]
        };
        const mission = kind === 'fallback' || kind === 'fallback-all'
            ? { kind: 'fallback', units: [{ id: 'province-horse' }],
                all: kind === 'fallback-all' }
            : { kind, targetUnit: { id: 'province-horse' }, province: layout.targetProvince,
                ...(kind === 'enter-enemy-province' ? { targetPlayer: 2 } : {}) };
        state.missionBatches = [{
            startRound: 1, expiresRound: 12,
            missions: [
                { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'province-horse' },
                    square: layout.competing, required: 1, streak: 0, points: 12 },
                { ...mission, status: 'active', points: 3 }
            ],
            completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
        }, null, null, null];
        let rounds = 0;
        for (let attempt = 0; attempt < 8 && state.missionPoints[0] !== 15; attempt++) {
            state.phase = 'PLANNING';
            const proposal = api.BotPlayers.plan(api.getBotObservation(1));
            const accepted = api.sanitizeBotPlan(0, proposal);
            assert(accepted, `The host accepts the ${kind} proposal`);
            if (attempt === 0) {
                assert(accepted.some(order => order.pieceId === 'province-runner' &&
                    order.to[0] === layout.competing[0] && order.to[1] === layout.competing[1]),
                `A higher-value conflicting hold takes priority over ${kind}`);
            }
            state.plans[0] = accepted;
            await api.resolveAllMoves();
            rounds++;
            if (attempt === 0) assert.equal(state.missionPoints[0], 12,
                `The conflicting hold scores before ${kind}`);
        }
        assert(rounds >= 2, `${kind} requires subsequent planning and resolution`);
        assert.equal(state.missionPoints[0], 15,
            `The bot completes ${kind} after the conflict through host-sanitized simultaneous resolution`);
        coverMissions([kind === 'fallback-all' ? 'fallback' : kind]);
    }

    state.reset();
    Object.assign(state, {
        boardSize: 12,
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, true, false, false],
        eliminated: [false, false, true, true],
        multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
        mapSeed: 'bot-resolution', provinceDistribution: 'legacy',
        provinceSizeVariety: 'same',
        diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
        objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0],
        missionBatches: [{
            startRound: 1, expiresRound: 12, missions: [{
                kind: 'hold-nearby', status: 'active', targetUnit: { id: 'named-runner' },
                square: [1, 2], required: 2, streak: 0, points: 2
            }], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
        }, null, null, null]
    });
    const mixedStack = {
        id: 'mixed-stack', player: 1, type: 'n',
        contents: [
            api.createUnit(1, 'n', 'named-runner'),
            api.createUnit(1, 'b', 'unassigned-bishop')
        ]
    };
    state.board[1][1] = mixedStack;
    const mixedProposal = api.BotPlayers.plan(api.getBotObservation(1));
    const mixedOrder = mixedProposal.find(order => order.pieceId === mixedStack.id);
    assert(mixedOrder?.isUnmerge && mixedOrder.unitIds.length === 1 &&
        mixedOrder.unitIds[0] === 'named-runner',
    'A named-unit order splits only its assigned unit from a mixed stack');
    const mixedPlan = api.sanitizeBotPlan(0, mixedProposal);
    assert(mixedPlan && mixedPlan.some(order => order.sourcePieceId === mixedStack.id),
        'The host sanitizer accepts the legal named-unit split');
    state.plans[0] = mixedPlan;
    await api.resolveAllMoves();
    assert(state.board[1][2]?.contents?.some(unit => unit.id === 'named-runner'),
    'Normal resolution moves the assigned unit to its mission destination');
    const bishopLocations = state.board.flatMap((row, r) => row.flatMap((piece, c) =>
        piece?.contents?.some(unit => unit.id === 'unassigned-bishop') ? [[r, c]] : []));
    assert.deepEqual(bishopLocations, [[1, 1]],
    'Normal resolution retains the unassigned stack member at its source without duplication');

    state.reset();
    Object.assign(state, {
        boardSize: 12,
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, true, false, false],
        eliminated: [false, false, true, true],
        multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
        mapSeed: 'bot-resolution', provinceDistribution: 'legacy',
        provinceSizeVariety: 'same',
        diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
        objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0],
        missionBatches: [{
            startRound: 1, expiresRound: 12, missions: [{
                kind: 'hold-nearby', status: 'active', targetUnit: { id: 'transferred-runner' },
                square: [1, 2], required: 1, streak: 0, points: 2
            }], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
        }, null, null, null]
    });
    const transferSource = {
        id: 'transfer-source', player: 1, type: 'n',
        contents: [
            api.createUnit(1, 'n', 'transferred-runner'),
            api.createUnit(1, 'b', 'transfer-reserve')
        ]
    };
    const transferTarget = {
        id: 'transfer-target', player: 1, type: 'n',
        contents: [api.createUnit(1, 'n', 'receiving-horse')]
    };
    state.board[1][1] = transferSource;
    state.board[1][2] = transferTarget;
    const transferProposal = api.BotPlayers.plan(api.getBotObservation(1));
    const transferOrder = transferProposal.find(order => order.pieceId === transferSource.id);
    assert(transferOrder?.isUnmerge && transferOrder.transfer &&
        transferOrder.mergeWithPieceId === transferTarget.id &&
        transferOrder.unitIds.length === 1 &&
        transferOrder.unitIds[0] === 'transferred-runner',
    'A named-unit goal transfers only its assigned member into a friendly stack');
    const transferPlan = api.sanitizeBotPlan(0, transferProposal);
    assert(transferPlan && transferPlan.some(order => order.sourcePieceId === transferSource.id &&
        order.transfer && order.mergeWithPieceId === transferTarget.id),
    'The host sanitizer accepts the legal bot transfer');
    state.plans[0] = transferPlan;
    await api.resolveAllMoves();
    assert(state.board[1][2]?.contents.some(unit => unit.id === 'transferred-runner') &&
        state.board[1][2]?.contents.some(unit => unit.id === 'receiving-horse'),
    'Normal resolution merges the transferred unit into the friendly stack');
    assert.deepEqual(state.board[1][1]?.contents.map(unit => unit.id), ['transfer-reserve'],
        'The transfer leaves the unassigned source unit in place exactly once');
    const transferIds = state.board.flatMap(row => row.flatMap(piece =>
        piece?.contents.map(unit => unit.id) || []));
    assert.equal(transferIds.filter(id => id === 'transferred-runner').length, 1,
        'The transfer does not duplicate its moving unit');

    state.reset();
    Object.assign(state, {
        boardSize: 12,
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, true, false, false],
        eliminated: [false, false, true, true],
        multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
        mapSeed: 'bot-transfer-moving-target', provinceDistribution: 'legacy',
        provinceSizeVariety: 'same',
        diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
        objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0],
        missionBatches: [null, null, null, null]
    });
    const movingTransferSource = {
        id: 'moving-transfer-source', player: 1, type: 'n',
        contents: [
            api.createUnit(1, 'n', 'moving-transferred-runner'),
            api.createUnit(1, 'b', 'moving-transfer-reserve')
        ]
    };
    const movingTransferTarget = {
        id: 'moving-transfer-target', player: 1, type: 'n',
        contents: [api.createUnit(1, 'n', 'moving-target-horse')]
    };
    state.board[4][3] = movingTransferSource;
    state.board[4][4] = movingTransferTarget;
    const movingTransferProposal = [
        {
            pieceId: movingTransferSource.id, sourcePieceId: movingTransferSource.id,
            from: [4, 3], to: [4, 4], pieceType: 'n',
            isUnmerge: true, unitIds: ['moving-transferred-runner'], transfer: true,
            mergeAccepted: true, mergeWithPieceId: movingTransferTarget.id
        },
        {
            pieceId: movingTransferTarget.id, from: [4, 4], to: [4, 5],
            pieceType: 'n', contents: movingTransferTarget.contents
        }
    ];
    const movingTransferPlan = api.sanitizeBotPlan(0, movingTransferProposal);
    assert(movingTransferPlan?.length === 2,
        'The host sanitizer accepts a transfer into a friendly stack that moves');
    state.plans[0] = movingTransferPlan;
    await api.resolveAllMoves();
    assert(state.board[4][5]?.contents.some(unit => unit.id === 'moving-target-horse') &&
        state.board[4][5]?.contents.some(unit => unit.id === 'moving-transferred-runner'),
    'The transferred unit follows the friendly target to its resolved destination');
    assert.deepEqual(state.board[4][3]?.contents.map(unit => unit.id), ['moving-transfer-reserve'],
        'The moving transfer leaves the unassigned source unit in place exactly once');
    assert.equal(state.board[4][4], null,
        'The vacated target square is not left with an orphaned transferred stack');
    const movingTransferIds = state.board.flatMap(row => row.flatMap(piece =>
        piece?.contents.map(unit => unit.id) || []));
    assert.equal(movingTransferIds.filter(id => id === 'moving-transferred-runner').length, 1,
        'The moving transfer does not duplicate its unit');

    state.reset();
    Object.assign(state, {
        boardSize: 12,
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, true, false, false],
        eliminated: [false, false, true, true],
        multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
        mapSeed: 'bot-transfer-moving-battle-target', provinceDistribution: 'legacy',
        provinceSizeVariety: 'same',
        diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
        objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0],
        missionBatches: [null, null, null, null]
    });
    const battleTransferSource = {
        id: 'battle-transfer-source', player: 1, type: 'n',
        contents: [
            api.createUnit(1, 'n', 'battle-transferred-runner'),
            api.createUnit(1, 'b', 'battle-transfer-reserve')
        ]
    };
    const battleTransferTarget = {
        id: 'battle-transfer-target', player: 1, type: 'n',
        contents: [api.createUnit(1, 'n', 'battle-target-horse')]
    };
    state.board[4][3] = battleTransferSource;
    state.board[4][4] = battleTransferTarget;
    state.board[4][5] = {
        id: 'battle-transfer-enemy', player: 2, type: 'p',
        contents: [api.createUnit(2, 'p', 'battle-target-pawn')]
    };
    const battleTransferProposal = [
        {
            pieceId: battleTransferSource.id, sourcePieceId: battleTransferSource.id,
            from: [4, 3], to: [4, 4], pieceType: 'n',
            isUnmerge: true, unitIds: ['battle-transferred-runner'], transfer: true,
            mergeAccepted: true, mergeWithPieceId: battleTransferTarget.id
        },
        {
            pieceId: battleTransferTarget.id, from: [4, 4], to: [4, 5],
            pieceType: 'n', contents: battleTransferTarget.contents
        }
    ];
    const battleTransferPlan = api.sanitizeBotPlan(0, battleTransferProposal);
    assert(battleTransferPlan?.length === 2,
        'The host sanitizer accepts a moving transfer target entering battle');
    state.plans[0] = battleTransferPlan;
    const originalRandom = vm.runInContext('Math.random', context);
    vm.runInContext(`{
        const rolls = [0, ...Array(32).fill(0.99)];
        Math.random = () => rolls.shift() ?? 0.99;
    }`, context);
    try {
        await api.resolveAllMoves();
    } finally {
        context.originalRandom = originalRandom;
        vm.runInContext('Math.random = originalRandom; delete originalRandom', context);
    }
    assert(state.board[4][5]?.player === 1 &&
        state.board[4][5]?.contents.some(unit => unit.id === 'battle-transferred-runner'),
    'A transferred unit participates in the moving target stack battle and survives with it');
    assert.equal(state.board[4][3]?.contents.map(unit => unit.id).join(','),
        'battle-transfer-reserve',
        'Battle resolution preserves the source remainder while resolving a moving transfer');

    state.reset();
    Object.assign(state, {
        boardSize: 12,
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, true, false, false],
        eliminated: [false, false, true, true],
        multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
        mapSeed: 'bot-transfer-destroyed-target', provinceDistribution: 'legacy',
        provinceSizeVariety: 'same',
        diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
        objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0],
        missionBatches: [null, null, null, null]
    });
    const destroyedTransferSource = {
        id: 'destroyed-transfer-source', player: 1, type: 'n',
        contents: [
            api.createUnit(1, 'n', 'destroyed-transferred-horse'),
            api.createUnit(1, 'b', 'destroyed-transfer-reserve')
        ]
    };
    const destroyedTransferTarget = {
        id: 'destroyed-transfer-target', player: 1, type: 'n',
        contents: [api.createUnit(1, 'n', 'destroyed-target-horse')]
    };
    state.board[4][3] = destroyedTransferSource;
    state.board[4][4] = destroyedTransferTarget;
    state.board[4][5] = {
        id: 'destroyed-transfer-enemy', player: 2, type: 'p',
        contents: Array.from({ length: 20 }, (_, index) =>
            api.createUnit(2, 'p', `destroyed-transfer-enemy-${index}`))
    };
    const destroyedTransferProposal = [
        {
            pieceId: destroyedTransferSource.id, sourcePieceId: destroyedTransferSource.id,
            from: [4, 3], to: [4, 4], pieceType: 'n',
            isUnmerge: true, unitIds: ['destroyed-transferred-horse'], transfer: true,
            mergeAccepted: true, mergeWithPieceId: destroyedTransferTarget.id
        },
        {
            pieceId: destroyedTransferTarget.id, from: [4, 4], to: [4, 5],
            pieceType: 'n', contents: destroyedTransferTarget.contents
        }
    ];
    const destroyedTransferPlan = api.sanitizeBotPlan(0, destroyedTransferProposal);
    assert(destroyedTransferPlan?.length === 2,
        'The host sanitizer accepts a transfer into a moving stack that can be destroyed');
    state.plans[0] = destroyedTransferPlan;
    const originalDestroyRandom = vm.runInContext('Math.random', context);
    vm.runInContext(`{
        const rolls = [0.99, ...Array(128).fill(0)];
        Math.random = () => rolls.shift() ?? 0;
    }`, context);
    try {
        await api.resolveAllMoves();
    } finally {
        context.originalRandom = originalDestroyRandom;
        vm.runInContext('Math.random = originalRandom; delete originalRandom', context);
    }
    assert.equal(state.board[4][5]?.player, 2,
        'The stronger stationary opponent defeats the moving transfer target');
    const destroyedTransferUnitIds = [
        ...state.board.flatMap(row => row.flatMap(piece =>
            piece?.contents.map(unit => unit.id) || [])),
        ...state.retreating.flatMap(entries =>
            entries.flatMap(entry => entry.contents.map(unit => unit.id))),
        ...state.deadPieces.flatMap(units => units.map(unit => unit.id))
    ];
    assert.equal(destroyedTransferUnitIds.filter(id =>
        id === 'destroyed-transferred-horse').length, 1,
    'A transferred unit remains accounted for exactly once when its moving target is destroyed');
    assert.equal(destroyedTransferUnitIds.filter(id =>
        id === 'destroyed-transfer-reserve').length, 1,
    'Destroying a moving transfer target does not consume or duplicate the source remainder');
    assert.deepEqual(state.board[4][3]?.contents.map(unit => unit.id),
        ['destroyed-transfer-reserve'],
    'The unassigned source unit remains at its original square after the target is destroyed');

    state.reset();
    Object.assign(state, {
        boardSize: 12,
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, true, false, false],
        eliminated: [false, false, true, true],
        multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
        mapSeed: 'bot-merge-resolution', provinceDistribution: 'legacy',
        provinceSizeVariety: 'same',
        diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
        objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0],
        missionBatches: [{
            startRound: 1, expiresRound: 12, missions: [{
                kind: 'hold-nearby', status: 'active', targetUnit: { id: 'merging-runner' },
                square: [1, 2], required: 1, streak: 0, points: 2
            }], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
        }, null, null, null]
    });
    const mergingRunner = {
        id: 'merging-runner-stack', player: 1, type: 'n',
        contents: [api.createUnit(1, 'n', 'merging-runner')]
    };
    const receivingStack = {
        id: 'receiving-stack', player: 1, type: 'p',
        contents: [api.createUnit(1, 'p', 'receiving-pawn')]
    };
    state.board[1][1] = mergingRunner;
    state.board[1][2] = receivingStack;
    const mergeProposal = api.BotPlayers.plan(api.getBotObservation(1));
    const mergeOrder = mergeProposal.find(order => order.pieceId === mergingRunner.id);
    assert(mergeOrder?.mergeAccepted && mergeOrder.mergeWithPieceId === receivingStack.id,
        'A single-unit mission move explicitly merges into its friendly destination stack');
    const mergePlan = api.sanitizeBotPlan(0, mergeProposal);
    assert(mergePlan?.some(order => order.pieceId === mergingRunner.id &&
        order.mergeAccepted && order.mergeWithPieceId === receivingStack.id),
    'The host accepts the legal single-unit merge');
    state.plans[0] = mergePlan;
    await api.resolveAllMoves();
    assert.equal(state.board[1][1], null, 'The resolved merge vacates the moving source stack');
    assert(state.board[1][2]?.contents.some(unit => unit.id === 'merging-runner') &&
        state.board[1][2]?.contents.some(unit => unit.id === 'receiving-pawn'),
    'Normal resolution preserves both units in the receiving stack');
    const mergedIds = state.board.flatMap(row => row.flatMap(piece =>
        piece?.contents.map(unit => unit.id) || []));
    assert.equal(mergedIds.filter(id => id === 'merging-runner').length, 1,
        'The resolved merge does not duplicate its moving unit');
    assert.equal(state.missionPoints[0], 2,
        'The merged named unit makes mission progress through normal resolution');

    state.reset();
    Object.assign(state, {
        boardSize: 12,
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, false, true, false],
        eliminated: [false, true, false, true],
        multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
        mapSeed: 'bot-allied-square', provinceDistribution: 'legacy',
        provinceSizeVariety: 'same',
        diplomacy: [{ players: [0, 2], status: 'allied', requestedBy: null }],
        objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0],
        missionBatches: [{
            startRound: 1, expiresRound: 12, missions: [{
                kind: 'hold-nearby', status: 'active', targetUnit: { id: 'allied-runner' },
                square: [1, 2], required: 1, streak: 0, points: 2
            }], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
        }, null, null, null]
    });
    state.board[1][1] = {
        id: 'allied-runner-stack', player: 1, type: 'n',
        contents: [api.createUnit(1, 'n', 'allied-runner')]
    };
    state.board[1][2] = {
        id: 'allied-neighbor-stack', player: 3, type: 'p',
        contents: [api.createUnit(3, 'p', 'allied-neighbor-pawn')]
    };
    const alliedProposal = api.BotPlayers.plan(api.getBotObservation(1));
    const alliedOrder = alliedProposal.find(order => order.pieceId === 'allied-runner-stack');
    assert(alliedOrder && alliedOrder.to[0] === 1 && alliedOrder.to[1] === 2 &&
        !alliedOrder.mergeAccepted,
    'A bot can plan a legal move onto an allied-occupied mission square without claiming a merge');
    const alliedPlan = api.sanitizeBotPlan(0, alliedProposal);
    assert(alliedPlan?.some(order => order.pieceId === 'allied-runner-stack' &&
        order.to[0] === 1 && order.to[1] === 2),
    'The host accepts the movement into the allied stack square');
    state.plans[0] = alliedPlan;
    await api.resolveAllMoves();
    assert(vm.runInContext(`getPiecesAt(1, 2).some(piece => piece.player === 1 &&
        piece.contents.some(unit => unit.id === 'allied-runner'))`, context),
    'Normal resolution moves the bot army onto the shared allied square');
    assert(vm.runInContext(`getPiecesAt(1, 2).some(piece => piece.player === 3 &&
        piece.contents.some(unit => unit.id === 'allied-neighbor-pawn'))`, context),
    'Normal resolution preserves the allied stack separately on that square');
    assert.equal(state.missionPoints[0], 2,
        'The bot makes mission progress from the shared allied square');

    state.reset();
    Object.assign(state, {
        boardSize: 12,
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, false, true, false],
        eliminated: [false, true, false, true],
        multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
        mapSeed: 'bot-allied-convergence', provinceDistribution: 'legacy',
        provinceSizeVariety: 'same',
        diplomacy: [{ players: [0, 2], status: 'allied', requestedBy: null }],
        objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0],
        missionBatches: [{
            startRound: 1, expiresRound: 12, missions: [{
                kind: 'hold-nearby', status: 'active', targetUnit: { id: 'converging-runner' },
                square: [5, 5], required: 1, streak: 0, points: 2
            }], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
        }, null, null, null]
    });
    const convergence = vm.runInContext(`(() => {
        const map = getTerritoryMap(gameState.boardSize, gameState.mapSeed,
            gameState.provinceDistribution, gameState.provinceSizeVariety);
        for (let index = 0; index < map.provinceCells.length; index++) {
            const target = [Math.floor(index / gameState.boardSize),
                index % gameState.boardSize];
            const neighbors = getTerritoryNeighbors(...target, map);
            if (neighbors.length >= 2) return { target, botFrom: neighbors[0], allyFrom: neighbors[1] };
        }
        return null;
    })()`, context);
    assert(convergence, 'Fixture has two legal approaches to a shared destination');
    state.missionBatches[0].missions[0].square = Array.from(convergence.target);
    state.board[convergence.botFrom[0]][convergence.botFrom[1]] = {
        id: 'converging-bot-stack', player: 1, type: 'n',
        contents: [api.createUnit(1, 'n', 'converging-runner')]
    };
    state.board[convergence.allyFrom[0]][convergence.allyFrom[1]] = {
        id: 'converging-ally-stack', player: 3, type: 'b',
        contents: [api.createUnit(3, 'b', 'converging-ally-bishop')]
    };
    const convergenceProposal = api.BotPlayers.plan(api.getBotObservation(1));
    assert(convergenceProposal.some(order => order.pieceId === 'converging-bot-stack' &&
        order.to[0] === convergence.target[0] && order.to[1] === convergence.target[1]),
    'The bot plans from its own observation without depending on the ally order');
    const botConvergencePlan = api.sanitizeBotPlan(0, convergenceProposal);
    const allyConvergencePlan = api.sanitizeBotPlan(2, [{
        pieceId: 'converging-ally-stack',
        from: Array.from(convergence.allyFrom), to: Array.from(convergence.target)
    }]);
    assert(botConvergencePlan?.length && allyConvergencePlan?.length,
        'The host accepts both allied movement orders to the shared destination');
    state.plans[0] = botConvergencePlan;
    state.plans[2] = allyConvergencePlan;
    await api.resolveAllMoves();
    assert(vm.runInContext(`getPiecesAt(...${JSON.stringify(convergence.target)}).some(piece =>
        piece.player === 1 && piece.contents.some(unit => unit.id === 'converging-runner'))`,
    context), 'The host resolves the bot arrival at the shared destination');
    assert(vm.runInContext(`getPiecesAt(...${JSON.stringify(convergence.target)}).some(piece =>
        piece.player === 3 && piece.contents.some(unit => unit.id === 'converging-ally-bishop'))`,
    context), 'The host preserves the allied arrival without merging unit ownership');
    const convergedIds = vm.runInContext(`gameState.board.flatMap((row, r) =>
        row.flatMap((_, c) => getPiecesAt(r, c).flatMap(piece =>
            piece.contents.map(unit => unit.id))))`, context);
    for (const id of ['converging-runner', 'converging-ally-bishop']) {
        assert.equal(convergedIds.filter(unitId => unitId === id).length, 1,
            `Simultaneous allied movement preserves ${id} exactly once`);
    }
    assert.equal(state.missionPoints[0], 2,
        'The simultaneous bot arrival makes authoritative mission progress');

    state.reset();
    Object.assign(state, {
        boardSize: 12,
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, true, false, false],
        eliminated: [false, false, true, true],
        multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
        mapSeed: 'bot-edge-detour', provinceDistribution: 'legacy',
        provinceSizeVariety: 'same',
        diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
        objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0],
        missionBatches: [{
            startRound: 1, expiresRound: 12, missions: [{
                kind: 'hold-nearby', status: 'active', targetUnit: { id: 'edge-runner' },
                square: [0, 0], required: 1, streak: 0, points: 2
            }], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
        }, null, null, null]
    });
    const detour = vm.runInContext(`(() => {
        const map = getTerritoryMap(gameState.boardSize, gameState.mapSeed,
            gameState.provinceDistribution, gameState.provinceSizeVariety);
        const same = (a, b) => a[0] === b[0] && a[1] === b[1];
        const source = [0, 0];
        const neighbors = getTerritoryNeighbors(...source, map);
        for (const blocked of neighbors) {
            for (const target of getTerritoryNeighbors(...blocked, map)) {
                if (same(target, source)) continue;
                const alternate = neighbors.find(next => !same(next, blocked) &&
                    getTerritoryNeighbors(...next, map).some(square => same(square, target)));
                if (alternate) return { source, blocked, alternate, target };
            }
        }
        return null;
    })()`, context);
    assert(detour, 'The map has a two-step route from a board edge with an alternate path');
    state.biomes[detour.blocked[0]][detour.blocked[1]] = 'mountain';
    state.board[detour.source[0]][detour.source[1]] = {
        id: 'edge-runner-stack', player: 1, type: 'n',
        contents: [api.createUnit(1, 'n', 'edge-runner')]
    };
    state.missionBatches[0].missions[0].square = Array.from(detour.target);
    const edgeProposal = api.BotPlayers.plan(api.getBotObservation(1));
    const edgeOrder = edgeProposal.find(order => order.pieceId === 'edge-runner-stack');
    assert(edgeOrder && !(edgeOrder.to[0] === detour.blocked[0] &&
        edgeOrder.to[1] === detour.blocked[1]) &&
        vm.runInContext(`getTerritoryDistance(${JSON.stringify(edgeOrder.to)}, ` +
            `${JSON.stringify(detour.target)}, getTerritoryMap(12, gameState.mapSeed, ` +
            `'legacy', 'same')) < getTerritoryDistance([0, 0], ` +
            `${JSON.stringify(detour.target)}, getTerritoryMap(12, gameState.mapSeed, ` +
            `'legacy', 'same'))`, context),
    'The route planner takes a passable step from the board edge around an impassable mountain');
    const edgePlan = api.sanitizeBotPlan(0, edgeProposal);
    assert(edgePlan?.some(order => order.pieceId === 'edge-runner-stack'),
        'The host accepts the legal detour step');
    state.plans[0] = edgePlan;
    await api.resolveAllMoves();
    const edgeLocation = () => state.board.flatMap((row, r) => row.flatMap((piece, c) =>
        piece?.contents.some(unit => unit.id === 'edge-runner') ? [[r, c]] : []))[0];
    assert.deepEqual(edgeLocation(), Array.from(edgeOrder.to),
        'Normal resolution applies the legal edge detour');
    for (let round = 0; round < 3 && state.missionPoints[0] !== 2; round++) {
        state.phase = 'PLANNING';
        const proposal = api.BotPlayers.plan(api.getBotObservation(1));
        const accepted = api.sanitizeBotPlan(0, proposal);
        assert(accepted?.some(order => order.pieceId === 'edge-runner-stack'),
            'The host accepts each subsequent route step');
        state.plans[0] = accepted;
        await api.resolveAllMoves();
    }
    assert.equal(state.missionPoints[0], 2,
        'The edge-starting bot completes its mission via the legal detour');

    state.reset();
    Object.assign(state, {
        boardSize: 12,
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, true, false, false],
        eliminated: [false, false, true, true],
        multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
        fogSight: 'large', mapSeed: 'bot-resource-defense',
        provinceDistribution: 'legacy', provinceSizeVariety: 'same',
        diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
        objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0],
        provinceResources: Array(16).fill(null),
        missionBatches: [{
            startRound: 1, expiresRound: 3, missions: [{
                kind: 'protect-resource', status: 'active', targetPlayer: 1,
                resourceType: 'gold', province: 0, square: [5, 5], points: 3
            }, {
                kind: 'attack-player', status: 'active', targetPlayer: 2, points: 1
            }], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
        }, null, null, null]
    });
    const resourceDefense = vm.runInContext(`(() => {
        const map = getTerritoryMap(gameState.boardSize, gameState.mapSeed,
            gameState.provinceDistribution, gameState.provinceSizeVariety);
        const same = (a, b) => a[0] === b[0] && a[1] === b[1];
        const square = index => [Math.floor(index / gameState.boardSize),
            index % gameState.boardSize];
        for (let index = 0; index < map.provinceCells.length; index++) {
            const site = square(index);
            const province = map.provinceCells[index];
            const neighbors = getTerritoryNeighbors(...site, map);
            for (const source of neighbors) for (const threat of neighbors) {
                if (same(source, threat) ||
                    getTerritoryDistance(source, threat, map) !== 2) continue;
                const common = getTerritoryNeighbors(...source, map).filter(next =>
                    getTerritoryNeighbors(...threat, map).some(other => same(next, other)));
                if (!common.some(next => same(next, site))) continue;
                const castleIndex = map.provinceCells.findIndex((owner, candidate) =>
                    owner === province && ![site, source, threat].some(occupied =>
                        same(occupied, square(candidate))));
                if (castleIndex < 0) continue;
                const castle = square(castleIndex);
                const gate = getTerritoryNeighbors(...castle, map).find(next =>
                    map.provinceCells[next[0] * gameState.boardSize + next[1]] === province);
                if (gate) return { site, source, threat, province, castle, gate };
            }
        }
        return null;
    })()`, context);
    assert(resourceDefense, 'Fixture has a protected site, distant Castle, and safe approach route');
    const resourceGate = [
        resourceDefense.gate[0] - resourceDefense.castle[0],
        resourceDefense.gate[1] - resourceDefense.castle[1]
    ];
    state.board[resourceDefense.castle[0]][resourceDefense.castle[1]] = {
        id: 'resource-defense-castle', player: 1, type: 'r',
        contents: [Object.assign(api.createUnit(1, 'r', 'resource-defense-tower'), {
            castleId: 'resource-defense-castle', gate: resourceGate
        })]
    };
    state.provinceResources[resourceDefense.province] = [{
        type: 'gold', row: resourceDefense.site[0], column: resourceDefense.site[1],
        productionChance: 1
    }];
    state.board[resourceDefense.source[0]][resourceDefense.source[1]] = {
        id: 'resource-defense-guard', player: 1, type: 'n',
        contents: Array.from({ length: 6 }, (_, index) =>
            api.createUnit(1, 'n', `resource-guard-${index}`))
    };
    state.board[resourceDefense.threat[0]][resourceDefense.threat[1]] = {
        id: 'resource-site-threat', player: 2, type: 'p',
        contents: [api.createUnit(2, 'p', 'resource-threat-pawn')]
    };
    state.missionBatches[0].missions[0].province = resourceDefense.province;
    state.missionBatches[0].missions[0].square = Array.from(resourceDefense.site);
    const resourceProposal = api.BotPlayers.plan(api.getBotObservation(1));
    const resourceOrder = resourceProposal.find(order => order.pieceId === 'resource-defense-guard');
    assert(resourceOrder && resourceOrder.to[0] === resourceDefense.site[0] &&
        resourceOrder.to[1] === resourceDefense.site[1],
    'A visible threat makes the bot move its defender onto the threatened resource site');
    const resourcePlan = api.sanitizeBotPlan(0, resourceProposal);
    assert(resourcePlan?.some(order => order.pieceId === 'resource-defense-guard'),
        'The host accepts the legal resource-site defense move');
    state.plans[0] = resourcePlan;
    await api.resolveAllMoves();
    assert(vm.runInContext(`getPiecesAt(...${JSON.stringify(resourceDefense.site)})
        .some(piece => piece.player === 1 &&
            piece.contents.some(unit => unit.id === 'resource-guard-0'))`, context),
    'Normal resolution establishes the resource-site defense without engaging the threat');
    for (let attempt = 0; attempt < 2; attempt++) {
        state.phase = 'PLANNING';
        state.plans[0] = api.sanitizeBotPlan(0, api.BotPlayers.plan(api.getBotObservation(1)));
        assert(state.plans[0], 'The host accepts the continuing resource defense');
        await resolveWithCaptureBattleRolls();
    }
    assert(state.missionBatches[0].completedMissions.some(mission =>
        mission.kind === 'protect-resource' && mission.status === 'completed'),
    'Resource protection scores after three resolved rounds despite a competing attack reward');
    coverMissions(['protect-resource']);

    state.reset();
    Object.assign(state, {
        boardSize: 12,
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, true, false, false],
        eliminated: [false, false, true, true],
        multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
        fogSight: 'large', mapSeed: 'bot-food-sortie',
        provinceDistribution: 'legacy', provinceSizeVariety: 'same',
        resourceProductionInterval: 1,
        diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
        objectives: [[{ kind: 'capital-loss-penalty', castleId: 'food-castle',
            points: -6, completed: false }], [], [], []],
        missionPoints: [0, 0, 0, 0], missionBatches: [null, null, null, null],
        provinceResources: Array(16).fill(null)
    });
    const foodDefense = vm.runInContext(`(() => {
        const map = getTerritoryMap(gameState.boardSize, gameState.mapSeed,
            gameState.provinceDistribution, gameState.provinceSizeVariety);
        const square = index => [Math.floor(index / gameState.boardSize), index % gameState.boardSize];
        for (let index = 0; index < map.provinceCells.length; index++) {
            const castle = square(index);
            const province = map.provinceCells[index];
            for (const gate of getTerritoryNeighbors(...castle, map)) {
                if (map.provinceCells[gate[0] * gameState.boardSize + gate[1]] !== province) continue;
                for (const site of getTerritoryNeighbors(...gate, map)) {
                    if (map.provinceCells[site[0] * gameState.boardSize + site[1]] !== province ||
                        getTerritoryDistance(castle, site, map) !== 2) continue;
                    const enemyIndex = map.provinceCells.findIndex(value => value !== province);
                    return { castle, gate, site, province, enemy: square(enemyIndex) };
                }
            }
        }
        return null;
    })()`, context);
    assert(foodDefense, 'Fixture has a Castle gate leading toward its food site');
    const foodTower = Object.assign(api.createUnit(1, 'r', 'food-tower'), {
        castleId: 'food-castle',
        gate: [foodDefense.gate[0] - foodDefense.castle[0],
            foodDefense.gate[1] - foodDefense.castle[1]]
    });
    state.board[foodDefense.castle[0]][foodDefense.castle[1]] = {
        id: 'food-castle-stack', player: 1, type: 'r', contents: [
            foodTower, api.createUnit(1, 'k', 'food-king'), api.createUnit(1, 'p', 'food-guard'),
            ...Array.from({ length: 4 }, (_, index) => api.createUnit(1, 'n', `food-horse-${index}`))
        ]
    };
    state.board[foodDefense.site[0]][foodDefense.site[1]] = {
        id: 'food-raider', player: 2, type: 'p',
        contents: [api.createUnit(2, 'p', 'food-raider-pawn')]
    };
    state.board[foodDefense.enemy[0]][foodDefense.enemy[1]] = {
        id: 'enemy-king', player: 2, type: 'k', contents: [api.createUnit(2, 'k', 'enemy-food-king')]
    };
    state.provinceResources[foodDefense.province] = [{
        type: 'food', row: foodDefense.site[0], column: foodDefense.site[1], productionChance: 100
    }];
    vm.runInContext('reconcileProvinceFood(); reconcileCapitals(); refreshResourceTotals();', context);
    state.provinceFood[foodDefense.province] = 1;
    const foodSortie = api.BotPlayers.plan(api.getBotObservation(1));
    const foodSortiePlan = api.sanitizeBotPlan(0, foodSortie);
    assert(foodSortiePlan?.some(order => order.isUnmerge && order.sourcePieceId === 'food-castle-stack' &&
        order.to[0] === foodDefense.gate[0] && order.to[1] === foodDefense.gate[1] &&
        order.unitIds.includes('food-horse-0') && !order.unitIds.includes('food-guard')),
    'The host validates a Castle sortie toward a visible raider without a protection mission');
    state.plans[0] = foodSortiePlan;
    await api.resolveAllMoves();
    state.phase = 'PLANNING';
    const foodAttack = api.BotPlayers.plan(api.getBotObservation(1));
    const foodAttackPlan = api.sanitizeBotPlan(0, foodAttack);
    assert(foodAttackPlan?.some(order => order.to[0] === foodDefense.site[0] &&
        order.to[1] === foodDefense.site[1]),
    'The sortie continues toward the food raider on the next round');
    state.plans[0] = foodAttackPlan;
    await resolveWithCaptureBattleRolls();
    assert(!vm.runInContext(`getPiecesAt(...${JSON.stringify(foodDefense.site)})
        .some(piece => piece.player === 2)`, context),
    'Normal battle resolution clears the raider from the food site');
    assert(state.resources[0].food > 0,
        'The defended province receives its food production after the raider is cleared');

    state.reset();
    Object.assign(state, {
        boardSize: 12,
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, true, false, false],
        eliminated: [false, false, true, true],
        multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
        mapSeed: 'bot-siege-cancellation', provinceDistribution: 'legacy',
        provinceSizeVariety: 'same',
        diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
        objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0],
        sieges: [{
            id: 'named-siege', towerSquare: [1, 2], towerTimer: 3,
            attackers: [{ pieceId: 'named-besieger', player: 1, sourceSquare: [1, 1], timer: 1 }]
        }],
        missionBatches: [{
            startRound: 2, expiresRound: 12, missions: [{
                kind: 'cancel-siege', status: 'active', siegeId: 'named-siege',
                pieceId: 'named-besieger', targetPlayer: 2, castleId: 'besieged-castle',
                points: 3
            }, {
                kind: 'capture-castle', status: 'active', targetPlayer: 2,
                castleId: 'besieged-castle', square: [1, 2], points: 12
            }], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
        }, null, null, null]
    });
    state.board[1][1] = {
        id: 'named-besieger', player: 1, type: 'p',
        contents: [api.createUnit(1, 'p', 'siege-pawn'), api.createUnit(1, 'b', 'siege-bishop')]
    };
    state.board[1][2] = {
        id: 'besieged-castle', player: 2, type: 'r',
        contents: [Object.assign(api.createUnit(2, 'r', 'besieged-tower'), {
            castleId: 'besieged-castle', gate: [0, -1]
        })]
    };
    const waitingSiegePlan = api.sanitizeBotPlan(0, api.BotPlayers.plan(api.getBotObservation(1)));
    assert(waitingSiegePlan && !waitingSiegePlan.some(order => order.siegeCancel),
        'A not-yet-started cancellation mission does not cancel the first siege round');
    state.plans[0] = waitingSiegePlan;
    await api.resolveAllMoves();
    assert.equal(state.sieges[0].attackers[0].timer, 0,
        'Normal resolution readies the assault before the cancellation mission starts');
    state.phase = 'PLANNING';
    const cancellationProposal = api.BotPlayers.plan(api.getBotObservation(1));
    assert(cancellationProposal.some(order => order.pieceId === 'named-besieger' &&
        order.siegeCancel && order.siegeId === 'named-siege'),
    'The bot selects the named siege cancellation instead of an ordinary movement order');
    const cancellationPlan = api.sanitizeBotPlan(0, cancellationProposal);
    assert(cancellationPlan?.some(order => order.pieceId === 'named-besieger' &&
        order.siegeCancel && order.siegeId === 'named-siege'),
    'The host accepts the legal named siege-cancellation action');
    state.plans[0] = cancellationPlan;
    await api.resolveAllMoves();
    assert.equal(state.sieges.length, 0,
        'Normal resolution removes the siege after its final attacker cancels');
    assert.equal(state.missionPoints[0], 3,
        'The named cancellation mission scores through normal siege and mission resolution');
    coverMissions(['cancel-siege']);

    state.reset();
    Object.assign(state, {
        boardSize: 12,
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, true, false, false],
        eliminated: [false, false, true, true],
        multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
        mapSeed: 'bot-fallback-allocation', provinceDistribution: 'legacy',
        provinceSizeVariety: 'same',
        diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
        objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0],
        missionBatches: [{
            startRound: 1, expiresRound: 12, missions: [{
                kind: 'fallback', status: 'active', units: [{ id: 'fallback-runner' }],
                all: false, points: 3
            }], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
        }, null, null, null]
    });
    const fallbackSquares = vm.runInContext(`(() => {
        const map = getTerritoryMap(gameState.boardSize, gameState.mapSeed,
            gameState.provinceDistribution, gameState.provinceSizeVariety);
        const squareFor = province => {
            const index = map.provinceCells.findIndex(value => value === province);
            return [Math.floor(index / gameState.boardSize), index % gameState.boardSize];
        };
        return { home: squareFor(0), away: squareFor(5) };
    })()`, context);
    state.board[fallbackSquares.home[0]][fallbackSquares.home[1]] = {
        id: 'fallback-home-castle', player: 1, type: 'r',
        contents: [Object.assign(api.createUnit(1, 'r', 'fallback-home-tower'), {
            castleId: 'fallback-home-castle', gate: [0, 1]
        })]
    };
    const fallbackStack = {
        id: 'fallback-stack', player: 1, type: 'n',
        contents: [
            api.createUnit(1, 'n', 'fallback-runner'),
            api.createUnit(1, 'b', 'fallback-reserve')
        ]
    };
    state.board[fallbackSquares.away[0]][fallbackSquares.away[1]] = fallbackStack;
    const fallbackProposal = api.BotPlayers.plan(api.getBotObservation(1));
    const fallbackOrder = fallbackProposal.find(order => order.pieceId === fallbackStack.id);
    assert(fallbackOrder?.isUnmerge && fallbackOrder.unitIds.length === 1 &&
        fallbackOrder.unitIds[0] === 'fallback-runner',
    'A selected-unit fallback goal assigns only the named unit from a mixed stack');
    const fallbackPlan = api.sanitizeBotPlan(0, fallbackProposal);
    assert(fallbackPlan?.some(order => order.sourcePieceId === fallbackStack.id &&
        order.unitIds.includes('fallback-runner')),
    'The host sanitizer accepts the selected-unit fallback split');
    state.plans[0] = fallbackPlan;
    await api.resolveAllMoves();
    const fallbackLocations = state.board.flatMap((row, r) => row.flatMap((piece, c) =>
        piece?.contents.map(unit => ({ id: unit.id, square: [r, c] })) || []));
    assert.deepEqual(fallbackLocations.find(unit => unit.id === 'fallback-reserve')?.square,
        Array.from(fallbackSquares.away),
        'Normal resolution keeps the unassigned stack member at its source');
    assert.notDeepEqual(fallbackLocations.find(unit => unit.id === 'fallback-runner')?.square,
        Array.from(fallbackSquares.away),
        'Normal resolution moves the assigned unit toward owned territory');

    state.reset();
    Object.assign(state, {
        boardSize: 12,
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, true, false, false],
        eliminated: [false, false, true, true],
        multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
        mapSeed: 'bot-garrison-allocation', provinceDistribution: 'legacy',
        provinceSizeVariety: 'same',
        diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
        objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0],
        missionBatches: [{
            startRound: 1, expiresRound: 12, missions: [{
                kind: 'hold-unit-group-castle', status: 'active', castleId: 'assigned-castle',
                targetTypes: ['n'], required: 2, streak: 0, points: 3
            }], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
        }, null, null, null]
    });
    const castleApproach = vm.runInContext(`(() => {
        const map = getTerritoryMap(gameState.boardSize, gameState.mapSeed,
            gameState.provinceDistribution, gameState.provinceSizeVariety);
        const castle = [5, 5];
        const gate = getTerritoryNeighbors(...castle, map)[0];
        return { castle, gate, offset: [gate[0] - castle[0], gate[1] - castle[1]] };
    })()`, context);
    state.board[castleApproach.castle[0]][castleApproach.castle[1]] = {
        id: 'assigned-castle', player: 1, type: 'r',
        contents: [Object.assign(api.createUnit(1, 'r', 'assigned-tower'), {
            castleId: 'assigned-castle', gate: Array.from(castleApproach.offset)
        })]
    };
    const garrisonStack = {
        id: 'garrison-assignment-stack', player: 1, type: 'n',
        contents: [
            api.createUnit(1, 'n', 'castle-runner'),
            api.createUnit(1, 'b', 'castle-reserve')
        ]
    };
    state.board[castleApproach.gate[0]][castleApproach.gate[1]] = garrisonStack;
    const garrisonProposal = api.BotPlayers.plan(api.getBotObservation(1));
    const garrisonOrder = garrisonProposal.find(order => order.pieceId === garrisonStack.id);
    assert(garrisonOrder?.isUnmerge && garrisonOrder.unitIds.length === 1 &&
        garrisonOrder.unitIds[0] === 'castle-runner',
    'A castle-garrison goal assigns one eligible unit rather than its entire mixed stack');
    const garrisonPlan = api.sanitizeBotPlan(0, garrisonProposal);
    assert(garrisonPlan?.some(order => order.sourcePieceId === garrisonStack.id &&
        order.unitIds.includes('castle-runner')),
    'The host accepts the legal gate entry for the selected garrison unit');
    state.plans[0] = garrisonPlan;
    await api.resolveAllMoves();
    const garrisonLocations = state.board.flatMap((row, r) => row.flatMap((piece, c) =>
        piece?.contents.map(unit => ({ id: unit.id, square: [r, c] })) || []));
    assert.deepEqual(garrisonLocations.find(unit => unit.id === 'castle-runner')?.square,
        Array.from(castleApproach.castle),
        'Normal resolution moves the eligible unit through the Castle gate');
    assert.deepEqual(garrisonLocations.find(unit => unit.id === 'castle-reserve')?.square,
        Array.from(castleApproach.gate),
        'Normal resolution leaves the unassigned unit outside the Castle');

    state.reset();
    Object.assign(state, {
        boardSize: 12,
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, true, false, false],
        eliminated: [false, false, true, true],
        multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
        mapSeed: 'bot-occupied-gate-resolution', provinceDistribution: 'legacy',
        provinceSizeVariety: 'same',
        diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
        objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0],
        missionBatches: [{
            startRound: 1, expiresRound: 12, missions: [{
                kind: 'hold-unit-group-castle', status: 'active',
                castleId: 'occupied-gate-castle', targetTypes: ['n'],
                required: 1, streak: 0, points: 3
            }], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
        }, null, null, null]
    });
    const occupiedGate = vm.runInContext(`(() => {
        const map = getTerritoryMap(gameState.boardSize, gameState.mapSeed,
            gameState.provinceDistribution, gameState.provinceSizeVariety);
        const castle = [5, 5];
        const candidates = getTerritoryNeighbors(...castle, map).flatMap(gate =>
            getTerritoryNeighbors(...gate, map)
                .filter(square => square[0] !== castle[0] || square[1] !== castle[1])
                .map(approach => ({ gate, approach })));
        const chosen = candidates[0];
        return { castle, ...chosen,
            offset: [chosen.gate[0] - castle[0], chosen.gate[1] - castle[1]] };
    })()`, context);
    state.board[occupiedGate.castle[0]][occupiedGate.castle[1]] = {
        id: 'occupied-gate-castle', player: 1, type: 'r',
        contents: [Object.assign(api.createUnit(1, 'r', 'occupied-gate-tower'), {
            castleId: 'occupied-gate-castle', gate: occupiedGate.offset
        })]
    };
    const gateArmy = {
        id: 'occupied-gate-army', player: 1, type: 'b',
        contents: [api.createUnit(1, 'b', 'gate-keeper')]
    };
    const approachingArmy = {
        id: 'gate-approach-army', player: 1, type: 'n',
        contents: [api.createUnit(1, 'n', 'castle-runner')]
    };
    state.board[occupiedGate.gate[0]][occupiedGate.gate[1]] = gateArmy;
    state.board[occupiedGate.approach[0]][occupiedGate.approach[1]] = approachingArmy;
    const approachProposal = api.BotPlayers.plan(api.getBotObservation(1));
    const approachOrder = approachProposal.find(order => order.pieceId === approachingArmy.id);
    assert(approachOrder?.mergeAccepted &&
        approachOrder.mergeWithPieceId === gateArmy.id &&
        approachOrder.to[0] === occupiedGate.gate[0] &&
        approachOrder.to[1] === occupiedGate.gate[1],
    'A Castle garrison runner merges into the friendly army occupying its only gate');
    const acceptedApproach = api.sanitizeBotPlan(0, approachProposal);
    assert(acceptedApproach?.some(order => order.pieceId === approachingArmy.id &&
        order.mergeAccepted && order.mergeWithPieceId === gateArmy.id),
    'The host accepts the intermediate merge onto the occupied Castle gate');
    state.plans[0] = acceptedApproach;
    await api.resolveAllMoves();
    const gateAfterMerge = state.board[occupiedGate.gate[0]][occupiedGate.gate[1]];
    assert(gateAfterMerge?.contents.some(unit => unit.id === 'gate-keeper') &&
        gateAfterMerge?.contents.some(unit => unit.id === 'castle-runner'),
    'Normal resolution preserves both units in the gate army before Castle entry');
    let occupiedGateUnits = state.board.flat().filter(Boolean).flatMap(piece => piece.contents);
    for (const id of ['gate-keeper', 'castle-runner']) {
        assert.equal(occupiedGateUnits.filter(unit => unit.id === id).length, 1,
            `The intermediate merge accounts for ${id} exactly once`);
    }

    state.phase = 'PLANNING';
    const gateEntryProposal = api.BotPlayers.plan(api.getBotObservation(1));
    const gateEntryOrder = gateEntryProposal.find(order => order.pieceId === gateArmy.id);
    assert(gateEntryOrder?.isUnmerge && gateEntryOrder.transfer &&
        gateEntryOrder.unitIds.includes('castle-runner') &&
        !gateEntryOrder.unitIds.includes('gate-keeper'),
    'The next plan splits only the eligible garrison unit through the occupied gate');
    const acceptedGateEntry = api.sanitizeBotPlan(0, gateEntryProposal);
    assert(acceptedGateEntry?.some(order => order.sourcePieceId === gateArmy.id &&
        order.transfer && order.unitIds.includes('castle-runner')),
    'The host accepts the split transfer from the gate army into its Castle');
    state.plans[0] = acceptedGateEntry;
    await api.resolveAllMoves();
    const castleAfterEntry = state.board[occupiedGate.castle[0]][occupiedGate.castle[1]];
    const gateAfterEntry = state.board[occupiedGate.gate[0]][occupiedGate.gate[1]];
    assert(castleAfterEntry?.contents.some(unit => unit.id === 'castle-runner') &&
        gateAfterEntry?.contents.some(unit => unit.id === 'gate-keeper'),
    'Normal resolution places the named garrison in the Castle and retains the gate unit');
    occupiedGateUnits = state.board.flat().filter(Boolean).flatMap(piece => piece.contents);
    for (const id of ['gate-keeper', 'castle-runner']) {
        assert.equal(occupiedGateUnits.filter(unit => unit.id === id).length, 1,
            `The split transfer accounts for ${id} exactly once`);
    }
    assert.equal(state.missionPoints[0], 3,
        'The merged and split garrison completes its mission through normal resolution');

    state.reset();
    Object.assign(state, {
        boardSize: 12,
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, true, false, false],
        eliminated: [false, false, true, true],
        multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
        mapSeed: 'bot-garrison-allocation', provinceDistribution: 'legacy',
        provinceSizeVariety: 'same',
        diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
        objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0],
        missionBatches: [{
            startRound: 1, expiresRound: 12, missions: [{
                kind: 'hold-castle', status: 'active', castleId: 'legacy-hold-castle',
                units: [{ id: 'legacy-held-horse' }, { id: 'legacy-held-bishop' }],
                required: 2, streak: 0, points: 3
            }], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
        }, null, null, null]
    });
    state.board[castleApproach.castle[0]][castleApproach.castle[1]] = {
        id: 'legacy-hold-castle', player: 1, type: 'r',
        contents: [Object.assign(api.createUnit(1, 'r', 'legacy-hold-tower'), {
            castleId: 'legacy-hold-castle', gate: Array.from(castleApproach.offset)
        })]
    };
    const legacyHoldStack = {
        id: 'legacy-hold-stack', player: 1, type: 'n',
        contents: [
            api.createUnit(1, 'n', 'legacy-held-horse'),
            api.createUnit(1, 'b', 'legacy-held-bishop'),
            api.createUnit(1, 'q', 'legacy-hold-reserve')
        ]
    };
    state.board[castleApproach.gate[0]][castleApproach.gate[1]] = legacyHoldStack;
    const legacyHoldProposal = api.BotPlayers.plan(api.getBotObservation(1));
    const legacyHoldOrder = legacyHoldProposal.find(order => order.pieceId === legacyHoldStack.id);
    assert(legacyHoldOrder?.isUnmerge &&
        JSON.stringify(legacyHoldOrder.unitIds) === JSON.stringify([
            'legacy-held-horse', 'legacy-held-bishop'
        ]),
    'A legacy Castle hold assigns every named unit but not unrelated stack members');
    const legacyHoldPlan = api.sanitizeBotPlan(0, legacyHoldProposal);
    assert(legacyHoldPlan?.some(order => order.sourcePieceId === legacyHoldStack.id),
        'The host accepts the legal named-unit Castle-hold split');
    state.plans[0] = legacyHoldPlan;
    await api.resolveAllMoves();
    let legacyHoldLocations = state.board.flatMap((row, r) => row.flatMap((piece, c) =>
        piece?.contents.map(unit => ({ id: unit.id, square: [r, c] })) || []));
    for (const id of ['legacy-held-horse', 'legacy-held-bishop']) {
        assert.deepEqual(legacyHoldLocations.find(unit => unit.id === id)?.square,
            Array.from(castleApproach.castle),
            `Normal resolution moves named unit ${id} into its Castle`);
    }
    assert.deepEqual(legacyHoldLocations.find(unit => unit.id === 'legacy-hold-reserve')?.square,
        Array.from(castleApproach.gate),
        'Normal resolution leaves the unassigned unit outside the legacy Castle hold');
    state.phase = 'PLANNING';
    const legacyHoldStay = api.sanitizeBotPlan(0, api.BotPlayers.plan(api.getBotObservation(1)));
    assert(legacyHoldStay, 'The host accepts the second-round legacy Castle-hold plan');
    state.plans[0] = legacyHoldStay;
    await api.resolveAllMoves();
    assert.equal(state.missionPoints[0], 3,
        'Named Castle-hold progress completes through normal multi-round resolution');

    state.reset();
    Object.assign(state, {
        boardSize: 12,
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, true, false, false],
        eliminated: [false, false, true, true],
        multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
        mapSeed: 'bot-resolution', provinceDistribution: 'legacy',
        provinceSizeVariety: 'same',
        diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
        objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0],
        missionBatches: [{
            startRound: 1, expiresRound: 12, missions: [{
                kind: 'hold-unit-group-castle', status: 'active', castleId: 'garrison-castle',
                targetTypes: ['p'], required: 2, streak: 0, points: 3
            }], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
        }, null, null, null]
    });
    const garrison = {
        id: 'garrison-castle', player: 1, type: 'r',
        contents: [
            Object.assign(api.createUnit(1, 'r', 'garrison-tower'), {
                castleId: 'garrison-castle', gate: [0, 1]
            }),
            api.createUnit(1, 'p', 'garrison-pawn')
        ]
    };
    state.board[1][1] = garrison;
    for (let round = 0; round < 2; round++) {
        state.phase = 'PLANNING';
        const proposal = api.BotPlayers.plan(api.getBotObservation(1));
        assert(!proposal.some(order => order.pieceId === garrison.id),
            'The bot keeps an eligible castle garrison in place while its hold progresses');
        const accepted = api.sanitizeBotPlan(0, proposal);
        assert(accepted, 'The host sanitizer accepts the bot garrison plan');
        state.plans[0] = accepted;
        await api.resolveAllMoves();
    }
    assert.equal(state.missionPoints[0], 3,
        'Normal resolution completes and scores the castle-garrison mission');
    assert(state.board[1][1]?.contents.some(unit => unit.id === 'garrison-pawn'),
        'The scored garrison remains legally owned by its Castle');

    const setupPawnRestMission = ({ forceMarch = false, immobilized = false } = {}) => {
        state.reset();
        Object.assign(state, {
            boardSize: 12,
            board: Array.from({ length: 12 }, () => Array(12).fill(null)),
            biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
            activePlayers: [true, true, false, false],
            eliminated: [false, false, true, true],
            multiplayer: true, phase: 'PLANNING', round: 2, turnIndex: 0,
            mapSeed: 'bot-pawn-rest', provinceDistribution: 'legacy',
            provinceSizeVariety: 'same',
            diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
            objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0],
            forceMarch: [forceMarch ? [{ pieceId: 'resting-pawn-stack', used: false }] : [],
                [], [], []],
            immobilizedUntilRound: [immobilized ? 2 : 0, 0, 0, 0],
            missionBatches: [{
                startRound: 1, expiresRound: 12, missions: [{
                    kind: 'hold-nearby', status: 'active', targetUnit: { id: 'resting-pawn' },
                    square: [1, 2], required: 1, streak: 0, points: 2
                }], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
            }, null, null, null]
        });
        state.board[1][1] = {
            id: 'resting-pawn-stack', player: 1, type: 'p',
            contents: [api.createUnit(1, 'p', 'resting-pawn')]
        };
    };
    setupPawnRestMission();
    state.round = 1;
    const stalePawnProposal = api.BotPlayers.plan(api.getBotObservation(1));
    assert(stalePawnProposal.some(order => order.pieceId === 'resting-pawn-stack' &&
        order.to[0] === 1 && order.to[1] === 2),
    'The planner proposes the legal Pawn move on its odd-round move turn');
    assert(api.sanitizeBotPlan(0, stalePawnProposal),
        'The host accepts that move while the Pawn is not resting');
    state.round = 2;
    assert.equal(api.sanitizeBotPlan(0, stalePawnProposal), null,
        'The host explicitly rejects a stale Pawn move after the even-round rest rule applies');
    const restingProposal = api.BotPlayers.plan(api.getBotObservation(1));
    assert(!restingProposal.some(order => order.from[0] !== order.to[0] ||
        order.from[1] !== order.to[1]),
    'A Pawn does not move on its even-round rest turn without Force March');
    const restingPlan = api.sanitizeBotPlan(0, restingProposal);
    assert(restingPlan && restingPlan.length === restingProposal.length,
        'The host accepts the empty legal plan instead of silently dropping a Pawn move');
    state.plans[0] = restingPlan;
    await api.resolveAllMoves();
    assert.equal(state.board[1][1]?.id, 'resting-pawn-stack',
        'Normal resolution keeps the resting Pawn at its source');

    setupPawnRestMission({ forceMarch: true });
    const forceMarchProposal = api.BotPlayers.plan(api.getBotObservation(1));
    const forceMarchOrder = forceMarchProposal.find(order =>
        order.pieceId === 'resting-pawn-stack' && !order.prisonerAction);
    assert(forceMarchOrder?.forceMarch,
        'The bot uses an available Force March when it enables a feasible mission move');
    const forceMarchPlan = api.sanitizeBotPlan(0, forceMarchProposal);
    assert(forceMarchPlan?.some(order => order.forceMarch),
        'The host accepts the Force March order under the authoritative movement rules');
    state.plans[0] = forceMarchPlan;
    await api.resolveAllMoves();
    assert.equal(state.missionPoints[0], 2,
        'The accepted Force March produces mission progress through normal resolution');

    setupPawnRestMission();
    state.missionBatches[0].missions[0].targetUnit.id = 'resting-horse';
    state.board[1][1] = {
        id: 'prisoner-stack', player: 1, type: 'n',
        contents: [
            api.createUnit(1, 'n', 'resting-horse'),
            { ...api.createUnit(1, 'q', 'held-prisoner'),
                prisonerOf: 1, originalPlayer: 2 }
        ]
    };
    const prisonerRestProposal = api.BotPlayers.plan(api.getBotObservation(1));
    const prisonerRestOrder = prisonerRestProposal.find(order => order.pieceId === 'prisoner-stack');
    assert(prisonerRestOrder?.isUnmerge && prisonerRestOrder.unitIds.length === 1 &&
        prisonerRestOrder.unitIds[0] === 'resting-horse' && !prisonerRestOrder.forceMarch,
    'An even-round move leaves a held prisoner behind without spending Force March');
    const prisonerRestPlan = api.sanitizeBotPlan(0, prisonerRestProposal);
    assert(prisonerRestPlan?.some(order => order.sourcePieceId === 'prisoner-stack'),
        'The host accepts the legal split that preserves the resting prisoner');
    state.plans[0] = prisonerRestPlan;
    await api.resolveAllMoves();
    assert(state.board[1][1]?.contents.some(unit => unit.id === 'held-prisoner'),
        'Normal resolution retains the prisoner at the source');
    assert(state.board[1][2]?.contents.some(unit => unit.id === 'resting-horse'),
        'Normal resolution moves the eligible Horse while the prisoner rests');

    setupPawnRestMission({ forceMarch: true, immobilized: true });
    assert(!api.BotPlayers.plan(api.getBotObservation(1)).some(order =>
        order.from[0] !== order.to[0] || order.from[1] !== order.to[1]),
    'An immobilized bot does not move even when it has a Force March token');

    for (const phase of ['embarking', 'disembarking', 'arrival']) {
        state.reset();
        Object.assign(state, {
            boardSize: 12,
            board: Array.from({ length: 12 }, () => Array(12).fill(null)),
            biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
            activePlayers: [true, true, false, false],
            eliminated: [false, false, true, true],
            multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
            mapSeed: `bot-river-${phase}`, provinceDistribution: 'legacy',
            provinceSizeVariety: 'same',
            diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
            objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0],
            missionBatches: [{
                startRound: 1, expiresRound: 12, missions: [{
                    kind: 'hold-nearby', status: 'active', targetUnit: { id: 'free-horse' },
                    square: [1, 2], required: 1, streak: 0, points: 2
                }], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
            }, null, null, null]
        });
        if (phase !== 'embarking') state.biomes[3][3] = 'river';
        else state.biomes[3][4] = 'river';
        state.board[3][3] = {
            id: 'transiting-stack', player: 1, type: 'n',
            contents: [{
                ...api.createUnit(1, 'n', 'transiting-horse'),
                riverTransit: {
                    phase, boatId: 'transiting-stack', readyRound: 5,
                    ...(phase === 'embarking' ? { destination: [3, 4] } : {})
                }
            }]
        };
        state.board[1][1] = {
            id: 'free-stack', player: 1, type: 'n',
            contents: [api.createUnit(1, 'n', 'free-horse')]
        };
        const proposal = api.BotPlayers.plan(api.getBotObservation(1));
        assert(!proposal.some(order => order.pieceId === 'transiting-stack'),
            `The bot does not move or split its ${phase} stack`);
        assert(proposal.some(order => order.pieceId === 'free-stack'),
            `A ${phase} stack does not block unrelated bot orders`);
        const accepted = api.sanitizeBotPlan(0, proposal);
        assert(accepted && !accepted.some(order => order.pieceId === 'transiting-stack'),
            `The host accepts the plan while the ${phase} stack waits`);
        state.plans[0] = accepted;
        await api.resolveAllMoves();
        assert(state.board[3][3]?.contents.some(unit =>
            unit.id === 'transiting-horse' && unit.riverTransit?.phase === phase),
        `Normal resolution retains the ${phase} stack at its source`);
        assert(state.board[1][2]?.contents.some(unit => unit.id === 'free-horse'),
            `The other army makes mission progress while the ${phase} stack waits`);
    }

    state.reset();
    Object.assign(state, {
        boardSize: 12,
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, true, false, false],
        eliminated: [false, false, true, true],
        multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
        mapSeed: 'bot-resolution', provinceDistribution: 'legacy',
        provinceSizeVariety: 'same',
        diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
        objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0],
        missionBatches: [{
            startRound: 1, expiresRound: 12, missions: [{
                kind: 'attack-player', status: 'active', targetPlayer: 2, points: 2
            }], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
        }, null, null, null]
    });
    state.board[5][5] = {
        id: 'distant-force', player: 1, type: 'n',
        contents: ['distant-1', 'distant-2', 'distant-3'].map(id => api.createUnit(1, 'n', id))
    };
    state.board[5][7] = {
        id: 'near-force', player: 1, type: 'n',
        contents: [api.createUnit(1, 'n', 'near-horse'), api.createUnit(1, 'b', 'near-bishop')]
    };
    state.board[5][8] = {
        id: 'escaping-target', player: 2, type: 'p',
        contents: [api.createUnit(2, 'p', 'escaping-pawn')]
    };
    const observedTarget = api.getBotObservation(1).board[5][8][0];
    assert(observedTarget?.inspectable, 'The nearby Bishop reveals the enemy composition');
    const attackProposal = api.BotPlayers.plan(api.getBotObservation(1));
    const attackPlan = api.sanitizeBotPlan(0, attackProposal);
    assert(attackPlan?.some(order => order.pieceId === 'near-force' &&
        order.to[0] === 5 && order.to[1] === 8),
    'The host accepts an immediate attack despite a different, more distant assignment');
    const enemyPlan = api.sanitizeBotPlan(1, [{
        pieceId: 'escaping-target', from: [5, 8], to: [5, 9]
    }]);
    assert(enemyPlan, 'The opponent has a legal simultaneous escape');
    state.plans[0] = attackPlan;
    state.plans[1] = enemyPlan;
    await api.resolveAllMoves();
    assert.equal(state.board[5][8]?.id, 'near-force',
        'The nearby attacker reaches the square vacated by the opponent');
    assert.equal(state.board[5][9]?.id, 'escaping-target',
        'Normal simultaneous resolution lets the opponent leave');
    assert.equal(state.missionPoints[0], 0,
        'Moving into a vacated square does not falsely score an attack mission');

    state.reset();
    Object.assign(state, {
        boardSize: 12,
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, true, false, false],
        eliminated: [false, false, true, true],
        multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
        fogSight: 'large',
        provinceDistribution: 'legacy',
        provinceSizeVariety: 'same',
        diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
        objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0],
        missionBatches: [{
            startRound: 1, expiresRound: 12, missions: [{
                kind: 'attack-player', status: 'active', targetPlayer: 2, points: 16
            }], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
        }, null, null, null]
    });
    state.biomes[5][4] = 'forest';
    state.biomes[4][5] = 'hill';
    state.biomes[5][6] = 'mountain';
    state.biomes[6][6] = 'mountain';
    state.biomes[6][5] = 'mountain';
    state.biomes[4][4] = 'plains';
    const threatenedRoyal = {
        id: 'threatened-royal', player: 1, type: 'k',
        contents: [api.createUnit(1, 'k', 'safety-king'), api.createUnit(1, 'n', 'safety-escort')]
    };
    const visibleThreat = {
        id: 'visible-royal-threat', player: 2, type: 'p',
        contents: [api.createUnit(2, 'p', 'royal-threat-pawn')]
    };
    state.board[5][5] = threatenedRoyal;
    state.board[4][4] = visibleThreat;
    const royalProposal = api.BotPlayers.plan(api.getBotObservation(1));
    const royalOrder = royalProposal.find(order => order.pieceId === threatenedRoyal.id);
    assert.deepEqual(Array.from(royalOrder?.to || []), [5, 4],
        'The threatened Royal chooses its only safer visible destination over a high-value attack');
    const acceptedRoyalPlan = api.sanitizeBotPlan(0, royalProposal);
    assert(acceptedRoyalPlan?.some(order => order.pieceId === threatenedRoyal.id &&
        order.to[0] === 5 && order.to[1] === 4),
    'The host accepts the legal protective retreat');
    state.plans[0] = acceptedRoyalPlan;
    await api.resolveAllMoves();
    assert.equal(state.board[5][4]?.id, threatenedRoyal.id,
        'Normal resolution applies the Royal retreat without losing its stack');
    assert.equal(state.missionPoints[0], 0,
        'The high-value attack mission does not override emergency Royal safety');

    state.phase = 'PLANNING';
    const protectedProposal = api.BotPlayers.plan(api.getBotObservation(1));
    assert(!protectedProposal.some(order => order.pieceId === threatenedRoyal.id),
        'The Royal does not return toward the visible threat on the following planning round');
    const acceptedProtectedPlan = api.sanitizeBotPlan(0, protectedProposal);
    assert(acceptedProtectedPlan, 'The host accepts the next-round protective plan');
    state.plans[0] = acceptedProtectedPlan;
    await api.resolveAllMoves();
    assert.equal(state.board[5][4]?.id, threatenedRoyal.id,
        'Normal resolution preserves the Royal on its safer square across rounds');
    assert.equal(state.missionPoints[0], 0,
        'Waiting safely does not falsely complete the attack mission');

    const setupAttackMission = missions => {
        state.reset();
        Object.assign(state, {
            boardSize: 12,
            board: Array.from({ length: 12 }, () => Array(12).fill(null)),
            biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
            activePlayers: [true, true, false, false],
            eliminated: [false, false, true, true],
            multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
            fogSight: 'large',
            provinceDistribution: 'legacy',
            provinceSizeVariety: 'same',
            diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
            objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0],
            missionBatches: [{
                startRound: 1, expiresRound: 12, missions,
                completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
            }, null, null, null]
        });
        state.board[5][5] = {
            id: 'mission-attacker', player: 1, type: 'n',
            contents: [1, 2, 3].map(index => api.createUnit(1, 'n', `mission-horse-${index}`))
        };
        state.board[5][6] = {
            id: 'mission-defender', player: 2, type: 'p',
            contents: [api.createUnit(2, 'p', 'mission-target-pawn')]
        };
    };
    setupAttackMission([{
        kind: 'attack-player', status: 'active', targetPlayer: 2, points: 4
    }]);
    const missionAttackProposal = api.BotPlayers.plan(api.getBotObservation(1));
    assert(missionAttackProposal.some(order => order.pieceId === 'mission-attacker' &&
        order.to[0] === 5 && order.to[1] === 6),
    'The bot proposes its legal named-player attack');
    const acceptedMissionAttackPlan = api.sanitizeBotPlan(0, missionAttackProposal);
    assert(acceptedMissionAttackPlan?.some(order => order.pieceId === 'mission-attacker' &&
        order.to[0] === 5 && order.to[1] === 6),
    'The host accepts the named-player attack plan');
    state.plans[0] = acceptedMissionAttackPlan;
    await api.resolveAllMoves();
    assert.equal(state.missionPoints[0], 4,
        'A real host-resolved battle scores the named-player mission');
    assert(state.missionBatches[0].completedMissions.some(mission =>
        mission.kind === 'attack-player' && mission.triggered),
    'The normal mission handler records the completed attack event');

    setupAttackMission([{
        kind: 'attack-player', status: 'active', targetPlayer: 2, points: 4
    }]);
    const distantDefender = state.board[5][6];
    state.board[5][6] = null;
    state.board[5][7] = distantDefender;
    let attackRounds = 0;
    while (state.missionPoints[0] !== 4 && attackRounds < 6) {
        state.phase = 'PLANNING';
        const proposal = api.BotPlayers.plan(api.getBotObservation(1));
        const accepted = api.sanitizeBotPlan(0, proposal);
        assert(accepted, 'The host accepts each multi-round attack mission plan');
        state.plans[0] = accepted;
        await api.resolveAllMoves();
        attackRounds++;
    }
    assert(attackRounds >= 2,
        'The named-player attack requires multiple planning and resolution rounds');
    assert.equal(state.missionPoints[0], 4,
        'The bot completes the named-player attack after multi-round host resolution');
    assert(state.missionBatches[0].completedMissions.some(mission =>
        mission.kind === 'attack-player' && mission.triggered),
    'Multi-round pursuit completes only when the normal battle handler records the attack');
    coverMissions(['attack-player'], 'progression');

    setupAttackMission([{
        kind: 'attack-unit', status: 'active', targetPlayer: 2,
        targetUnit: { id: 'mission-target-pawn' }, points: 4
    }]);
    const unitMissionDefender = state.board[5][6];
    state.board[5][6] = null;
    state.board[5][7] = unitMissionDefender;
    state.board[5][5].contents.push(api.createUnit(1, 'b', 'mission-scout'));
    assert(api.getBotObservation(1).board[5][7][0].inspectable,
        'The named-unit attack target is publicly inspectable before pursuit');
    let unitAttackRounds = 0;
    while (state.missionPoints[0] !== 4 && unitAttackRounds < 6) {
        state.phase = 'PLANNING';
        const proposal = api.BotPlayers.plan(api.getBotObservation(1));
        const accepted = api.sanitizeBotPlan(0, proposal);
        assert(accepted, 'The host accepts each named-unit attack plan');
        state.plans[0] = accepted;
        await api.resolveAllMoves();
        unitAttackRounds++;
    }
    assert(unitAttackRounds >= 2,
        'The named-unit attack requires multiple planning and resolution rounds');
    assert.equal(state.missionPoints[0], 4,
        'The bot completes the named-unit attack after multi-round host resolution');
    assert(state.missionBatches[0].completedMissions.some(mission =>
        mission.kind === 'attack-unit' && mission.triggered),
    'The normal battle handler records the named-unit attack event');
    coverMissions(['attack-unit'], 'progression');

    setupAttackMission([
        { kind: 'attack-player', status: 'active', targetPlayer: 2, points: 4 },
        { kind: 'no-attack-player', status: 'active', targetPlayer: 2,
            required: 12, streak: 0 }
    ]);
    const restraintProposal = api.BotPlayers.plan(api.getBotObservation(1));
    assert(!restraintProposal.some(order => order.pieceId === 'mission-attacker' &&
        order.to[0] === 5 && order.to[1] === 6),
    'The bot does not propose the same attack while a no-attack mission is active');
    const acceptedRestraintPlan = api.sanitizeBotPlan(0, restraintProposal);
    assert(acceptedRestraintPlan, 'The host accepts the restrained plan');
    state.plans[0] = acceptedRestraintPlan;
    await api.resolveAllMoves();
    assert.equal(state.missionBatches[0].missions[0].status, 'active',
        'Normal resolution preserves the no-attack mission when it blocks a conflicting attack');
    assert.equal(state.missionBatches[0].missions[1].status, 'active',
        'The conflicting attack mission stays incomplete while hostile action is prohibited');

    state.reset();
    Object.assign(state, {
        boardSize: 12,
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, true, false, false],
        eliminated: [false, false, true, true],
        multiplayer: true, phase: 'PLANNING', round: 1, turnIndex: 0,
        mapSeed: 'bot-raid-count-resolution', provinceDistribution: 'legacy',
        provinceSizeVariety: 'same',
        diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
        objectives: [[], [], [], []], missionPoints: [0, 0, 0, 0],
        provinceResources: Array(16).fill(null),
        missionBatches: [{
            startRound: 1, expiresRound: 12, missions: [
                { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'raid-horse' },
                    required: 1, streak: 0, points: 5 },
                { kind: 'raid-count', status: 'active', targetPlayer: 2, province: 5,
                    resourceType: 'wood', required: 4, turns: 0, points: 1 }
            ], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
        }, null, null, null]
    });
    const raidFixture = vm.runInContext(`(() => {
        const map = getTerritoryMap(gameState.boardSize, gameState.mapSeed,
            gameState.provinceDistribution, gameState.provinceSizeVariety);
        const square = index => [Math.floor(index / gameState.boardSize),
            index % gameState.boardSize];
        const same = (a, b) => a[0] === b[0] && a[1] === b[1];
        const provinceSquares = map.provinceCells.flatMap((province, index) =>
            province === 5 ? [square(index)] : []);
        for (const site of provinceSquares) {
            for (const source of getTerritoryNeighbors(...site, map)) {
                if (map.provinceCells[source[0] * gameState.boardSize + source[1]] !== 5) continue;
                for (const hold of getTerritoryNeighbors(...source, map)) {
                    if (same(hold, site) ||
                        map.provinceCells[hold[0] * gameState.boardSize + hold[1]] !== 5) continue;
                    const castle = provinceSquares.find(candidate =>
                        ![site, source, hold].some(occupied => same(candidate, occupied)));
                    if (!castle) continue;
                    const gate = getTerritoryNeighbors(...castle, map).find(candidate =>
                        map.provinceCells[candidate[0] * gameState.boardSize + candidate[1]] === 5);
                    if (gate) return { site, source, hold, castle, gate };
                }
            }
        }
        return null;
    })()`, context);
    assert(raidFixture, 'Fixture has a legal same-province route, resource site, and Castle gate');
    state.missionBatches[0].missions[0].square = Array.from(raidFixture.hold);
    state.missionBatches[0].missions[1].square = Array.from(raidFixture.site);
    state.provinceResources[5] = [{
        type: 'wood', row: raidFixture.site[0], column: raidFixture.site[1],
        productionChance: 100
    }];
    const raidGate = [
        raidFixture.gate[0] - raidFixture.castle[0],
        raidFixture.gate[1] - raidFixture.castle[1]
    ];
    state.board[raidFixture.castle[0]][raidFixture.castle[1]] = {
        id: 'raid-target-castle', player: 2, type: 'r',
        contents: [Object.assign(api.createUnit(2, 'r', 'raid-target-tower'), {
            castleId: 'raid-target-castle', gate: raidGate
        })]
    };
    const raidStack = {
        id: 'raid-stack', player: 1, type: 'n',
        contents: [api.createUnit(1, 'n', 'raid-horse')]
    };
    state.board[0][0] = {
        id: 'raid-home', player: 1, type: 'k',
        contents: [api.createUnit(1, 'k', 'raid-home-king')]
    };
    state.board[raidFixture.source[0]][raidFixture.source[1]] = raidStack;
    const competingRaidProposal = api.BotPlayers.plan(api.getBotObservation(1));
    const competingRaidOrder = competingRaidProposal.find(order => order.pieceId === raidStack.id);
    assert.deepEqual(Array.from(competingRaidOrder?.to || []), Array.from(raidFixture.hold),
        'The higher-value named hold wins over the lower-value raid-count goal');
    const acceptedCompetingRaidPlan = api.sanitizeBotPlan(0, competingRaidProposal);
    assert(acceptedCompetingRaidPlan?.some(order => order.pieceId === raidStack.id &&
        order.to[0] === raidFixture.hold[0] && order.to[1] === raidFixture.hold[1]),
    'The host accepts the competing hold assignment');
    state.plans[0] = acceptedCompetingRaidPlan;
    await api.resolveAllMoves();
    assert.equal(state.missionPoints[0], 5,
        'Normal resolution completes the higher-value hold before raid progress starts');
    assert.equal(state.missionBatches[0].missions.find(mission =>
        mission.kind === 'raid-count').turns, 0,
    'The competing hold does not earn raid progress away from the resource site');

    for (let attempt = 0; attempt < 10 && state.missionPoints[0] !== 6; attempt++) {
        state.phase = 'PLANNING';
        const proposal = api.BotPlayers.plan(api.getBotObservation(1));
        const accepted = api.sanitizeBotPlan(0, proposal);
        assert(accepted, 'The host accepts each raid-count proposal');
        state.plans[0] = accepted;
        await api.resolveAllMoves();
    }
    assert.equal(state.missionPoints[0], 6,
        'Host-sanitized movement and normal resolution complete the remaining raid-count mission');
    assert(state.missionBatches[0].completedMissions.some(mission =>
        mission.kind === 'raid-count'),
    'The normal mission-progress handler records raid-count completion');
    coverMissions(['raid-count']);

    for (const kind of ['hold-castle', 'hold-unit-group-castle', 'hold-unit-type-castle']) {
        const hold = {
            kind: 'hold-nearby', status: 'active', targetUnit: { id: 'garrison-runner' },
            square: Array.from(raidFixture.hold), required: 1, streak: 0, points: 12
        };
        const garrison = {
            kind, status: 'active', castleId: 'garrison-home', required: 2, streak: 0,
            units: [{ id: 'garrison-runner' }], targetTypes: ['n', 'p'], targetType: 'n', points: 2
        };
        setupAttackMission([hold, garrison]);
        state.mapSeed = 'bot-raid-count-resolution';
        state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
        state.board[raidFixture.source[0]][raidFixture.source[1]] = {
            id: 'garrison-force', player: 1, type: 'n', contents: [
                api.createUnit(1, 'n', 'garrison-runner'),
                api.createUnit(1, 'b', 'garrison-scout')
            ]
        };
        state.board[raidFixture.site[0]][raidFixture.site[1]] = {
            id: 'garrison-home', player: 1, type: 'r', contents: [
                Object.assign(api.createUnit(1, 'r', 'garrison-tower'), {
                    castleId: 'garrison-home', gate: [
                        raidFixture.source[0] - raidFixture.site[0],
                        raidFixture.source[1] - raidFixture.site[1]
                    ]
                })
            ]
        };
        const first = api.BotPlayers.plan(api.getBotObservation(1));
        assert(first.some(order => order.pieceId === 'garrison-force' &&
            order.to[0] === hold.square[0] && order.to[1] === hold.square[1]),
        `${kind}: a higher-value feasible named hold wins the initial conflict`);
        state.plans[0] = api.sanitizeBotPlan(0, first);
        assert(state.plans[0], `${kind}: the host accepts the mixed-stack mission split`);
        await api.resolveAllMoves();
        assert.equal(state.missionPoints[0], 12, `${kind}: the competing hold scores first`);
        assert.equal(garrison.streak, 0, `${kind}: travel does not credit an absent garrison`);
        for (let attempt = 0; attempt < 8 && state.missionPoints[0] !== 14; attempt++) {
            state.phase = 'PLANNING';
            const proposal = api.BotPlayers.plan(api.getBotObservation(1));
            const accepted = api.sanitizeBotPlan(0, proposal);
            assert(accepted, `${kind}: the host accepts each subsequent garrison plan`);
            state.plans[0] = accepted;
            await api.resolveAllMoves();
        }
        assert.equal(state.missionPoints[0], 14,
            `${kind}: normal movement, castle entry and consecutive holds complete the mission`);
        assert(state.board[raidFixture.site[0]][raidFixture.site[1]]?.contents.some(unit =>
            unit.id === 'garrison-runner' && unit.prisonerOf == null),
        `${kind}: the eligible named unit remains in the owned Castle`);
        assert.equal(state.board.flat().filter(Boolean).flatMap(piece => piece.contents)
            .filter(unit => unit.id === 'garrison-scout').length, 1,
        `${kind}: splitting and merging preserve the uninvolved escort exactly once`);
        coverMissions([kind]);
    }

    setupAttackMission([
        { kind: 'stay-still', status: 'active', targetUnit: { id: 'stationary-horse' },
            lastSquare: [4, 4], required: 2, streak: 0, points: 3 },
        { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'stationary-horse' },
            square: [4, 5], required: 1, streak: 0, points: 1 }
    ]);
    state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
    state.board[4][4] = {
        id: 'stationary-force', player: 1, type: 'n',
        contents: [api.createUnit(1, 'n', 'stationary-horse')]
    };
    for (let round = 1; round <= 2; round++) {
        state.phase = 'PLANNING';
        const proposal = api.BotPlayers.plan(api.getBotObservation(1));
        assert(!proposal.some(order => order.pieceId === 'stationary-force'),
            'A feasible stay-still streak is preserved against a competing movement mission');
        state.plans[0] = api.sanitizeBotPlan(0, proposal);
        assert(state.plans[0], 'The host accepts the stationary mission plan');
        await api.resolveAllMoves();
        assert.equal(state.missionPoints[0], round === 2 ? 3 : 0,
            'Stay-still scores only after its consecutive round requirement');
    }
    state.phase = 'PLANNING';
    state.plans[0] = api.sanitizeBotPlan(0, api.BotPlayers.plan(api.getBotObservation(1)));
    assert(state.plans[0]?.some(order => order.pieceId === 'stationary-force'),
        'A completed stay-still mission frees its unit for the remaining goal');
    await api.resolveAllMoves();
    assert.equal(state.missionPoints[0], 4,
        'Normal resolution completes the competing hold after the stationary streak');
    coverMissions(['stay-still']);

    setupAttackMission([
        { kind: 'hold-prisoner', status: 'active', targetPlayer: 2,
            targetUnit: { id: 'custody-queen' }, streak: 0, points: 3 },
        { kind: 'release-prisoner', status: 'active', targetPlayer: 2,
            targetUnit: { id: 'custody-queen' }, points: 1 }
    ]);
    state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
    state.board[4][4] = {
        id: 'custody-force', player: 1, type: 'n', contents: [
            api.createUnit(1, 'n', 'custody-guard'),
            Object.assign(api.createUnit(1, 'q', 'custody-queen'), {
                originalPlayer: 2, prisonerOf: 1, prisonerSinceRound: 1
            })
        ]
    };
    for (let round = 1; round <= 9; round++) {
        state.phase = 'PLANNING';
        const proposal = api.BotPlayers.plan(api.getBotObservation(1));
        assert(!proposal.some(order => order.prisonerAction),
            'A higher-value custody mission delays the conflicting release');
        state.plans[0] = api.sanitizeBotPlan(0, proposal);
        assert(state.plans[0], 'The host accepts the custody-preserving plan');
        await api.resolveAllMoves();
        assert.equal(state.missionPoints[0], round === 9 ? 3 : 0,
            'The capture round is excluded from eight full custody rounds');
    }
    state.phase = 'PLANNING';
    const release = api.BotPlayers.plan(api.getBotObservation(1));
    assert(release.some(order => order.unitId === 'custody-queen' &&
        order.prisonerAction === 'release'),
    'Completing the custody mission permits the remaining prisoner-release mission');
    state.plans[0] = api.sanitizeBotPlan(0, release);
    assert(state.plans[0], 'The real prisoner plan validator accepts the bot release');
    await api.resolveAllMoves();
    assert.equal(state.missionPoints[0], 4,
        'Normal prisoner and mission resolution score the release after custody completes');
    assert(state.retreating[1].some(entry => entry.contents.some(unit =>
        unit.id === 'custody-queen' && unit.prisonerOf == null && unit.player === 2)),
    'The released prisoner enters its original player retreat queue');
    coverMissions(['hold-prisoner', 'release-prisoner']);

    setupAttackMission([
        { kind: 'capture-unit', status: 'active', targetPlayer: 2,
            targetUnit: { id: 'mission-target-pawn' }, points: 4 },
        { kind: 'kill-unit', status: 'active', targetPlayer: 2,
            targetUnit: { id: 'mission-target-pawn' }, points: 4 }
    ]);
    state.board[5][7] = state.board[5][6];
    state.board[5][6] = null;
    Object.assign(state.board[5][7].contents[0], {
        routedStacks: 4, routedUntilRound: 10
    });
    state.board[5][5].contents = Array.from({ length: 16 }, (_, index) =>
        api.createUnit(1, 'n', `capture-horse-${index}`));
    const captureScoutSquare = JSON.parse(vm.runInContext(`JSON.stringify(
        getTerritoryNeighbors(5, 7, getTerritoryMap(gameState.boardSize, gameState.mapSeed,
            gameState.provinceDistribution, gameState.provinceSizeVariety))
            .find(([r, c]) => !(r === 5 && c === 5) && !(r === 5 && c === 6) &&
                !(r === 5 && c === 7)))`, context));
    assert(captureScoutSquare, 'The fixture has a legal adjacent Bishop observation square');
    state.board[captureScoutSquare[0]][captureScoutSquare[1]] = {
        id: 'capture-scout', player: 1, type: 'b',
        contents: [api.createUnit(1, 'b', 'capture-scout-unit')]
    };
    state.missionBatches[0].missions.push({
        kind: 'stay-still', status: 'active', targetUnit: { id: 'capture-scout-unit' },
        lastSquare: Array.from(captureScoutSquare), required: 12, streak: 0, points: 1
    });
    const captureObservation = api.getBotObservation(1);
    assert(captureObservation.board[5][7][0]?.inspectable,
        'The nearby Bishop identifies the exact named capture target');
    const captureProposal = api.BotPlayers.plan(captureObservation);
    assert(captureProposal.some(order => order.pieceId === 'mission-attacker' &&
        order.to[0] === 5 && order.to[1] === 6),
    'The bot proposes its first approach to the named capture target');
    const acceptedCapturePlan = api.sanitizeBotPlan(0, captureProposal);
    assert(acceptedCapturePlan?.some(order => order.pieceId === 'mission-attacker' &&
        order.to[0] === 5 && order.to[1] === 6),
    'The host accepts the named capture mission approach');
    state.plans[0] = acceptedCapturePlan;
    await resolveWithCaptureBattleRolls();
    assert.equal(state.missionPoints[0], 0, 'Approaching the target is not a capture event');
    state.phase = 'PLANNING';
    const arrivedCapturePlan = api.sanitizeBotPlan(0, api.BotPlayers.plan(api.getBotObservation(1)));
    assert(arrivedCapturePlan?.some(order => order.pieceId === 'mission-attacker' &&
        order.to.join(':') === '5:7'), 'The host accepts the second-round capture attack');
    state.plans[0] = arrivedCapturePlan;
    await resolveWithCaptureBattleRolls();
    assert.equal(state.missionPoints[0], 4,
        'The real capture decision scores the capture mission on the battle round');
    assert(state.missionBatches[0].completedMissions.some(mission =>
        mission.kind === 'capture-unit' && mission.triggered),
    'Normal mission resolution records the named capture event');
    assert(state.board.flat().flatMap(square => square || [])
        .some(piece => piece.contents.some(unit => unit.id === 'mission-target-pawn' &&
            unit.prisonerOf === 1)),
    'The bot retains the captive because the same unit can complete its kill mission');

    state.phase = 'PLANNING';
    const captureFollowup = api.BotPlayers.plan(api.getBotObservation(1));
    assert(captureFollowup.some(order => order.unitId === 'mission-target-pawn' &&
        order.prisonerAction === 'execute'),
    'After capture scores, the bot executes the captive for its compatible kill mission');
    const acceptedFollowup = api.sanitizeBotPlan(0, captureFollowup);
    assert(acceptedFollowup, 'The host accepts the follow-up prisoner action');
    state.plans[0] = acceptedFollowup;
    await api.resolveAllMoves();
    assert.equal(state.missionPoints[0], 8,
        'Normal prisoner resolution completes the follow-up kill mission');
    assert(state.missionBatches[0].completedMissions.some(mission =>
        mission.kind === 'kill-unit' && mission.status === 'completed'),
    'The named kill mission completes only after the captive is actually executed');
    coverMissions(['capture-unit', 'kill-unit']);

    setupAttackMission([
        { kind: 'hold-prisoner', status: 'active', targetPlayer: 2,
            targetUnit: { id: 'mission-target-royal' }, points: 3 },
        { kind: 'kill-royal', status: 'active', targetPlayer: 2,
            targetUnit: { id: 'mission-target-royal' }, points: 4 }
    ]);
    state.board[5][6] = null;
    state.board[5][7] = {
        id: 'mission-royal-defender', player: 2, type: 'k',
        contents: [api.createUnit(2, 'k', 'mission-target-royal')]
    };
    Object.assign(state.board[5][7].contents[0], {
        routedStacks: 4, routedUntilRound: 10
    });
    state.board[5][5].contents = Array.from({ length: 16 }, (_, index) =>
        api.createUnit(1, 'n', `royal-hunter-${index}`));
    const royalScoutSquare = JSON.parse(vm.runInContext(`JSON.stringify(
        getTerritoryNeighbors(5, 7, getTerritoryMap(gameState.boardSize, gameState.mapSeed,
            gameState.provinceDistribution, gameState.provinceSizeVariety))
            .find(([r, c]) => !(r === 5 && c === 5) && !(r === 5 && c === 6) &&
                !(r === 5 && c === 7)))`, context));
    assert(royalScoutSquare, 'The fixture has a legal adjacent Bishop observation square');
    state.board[royalScoutSquare[0]][royalScoutSquare[1]] = {
        id: 'royal-scout', player: 1, type: 'b',
        contents: [api.createUnit(1, 'b', 'royal-scout-unit')]
    };
    assert(api.getBotObservation(1).board[5][7][0]?.inspectable,
        'The nearby Bishop identifies the exact named Royal target');
    for (let attempt = 0; attempt < 12 && state.missionPoints[0] !== 7; attempt++) {
        state.phase = 'PLANNING';
        const proposal = api.BotPlayers.plan(api.getBotObservation(1));
        const accepted = api.sanitizeBotPlan(0, proposal);
        assert(accepted, 'The host accepts each plan toward the named Royal');
        state.plans[0] = accepted;
        await resolveWithCaptureBattleRolls();
        if (attempt === 0) {
            assert(state.board.flat().flatMap(square => square || [])
                .some(piece => piece.contents.some(unit => unit.id === 'mission-target-royal' &&
                    unit.prisonerOf === 1)),
            'The feasible custody mission keeps the captured Royal while progress accrues');
            assert.equal(state.missionPoints[0], 0,
                'The Royal death mission remains incomplete while custody progress is earned');
        }
    }
    assert.equal(state.missionPoints[0], 7,
        'The custody mission scores before the captured Royal is executed for the kill mission');
    assert(state.missionBatches[0].completedMissions.some(mission =>
        mission.kind === 'kill-royal' && mission.status === 'completed'),
    'Normal mission progress scores the Royal death after the validated prisoner decision');
    assert(state.missionBatches[0].completedMissions.some(mission =>
        mission.kind === 'hold-prisoner' && mission.status === 'completed'),
    'Normal custody progress resolves the conflict before execution');
    coverMissions(['kill-royal']);

    const advanceMissionRound = async () => {
        state.phase = 'PLANNING';
        const proposal = api.BotPlayers.plan(api.getBotObservation(1));
        const accepted = api.sanitizeBotPlan(0, proposal);
        assert(accepted, 'The host accepts the mission scenario plan');
        assert.equal(accepted.length, proposal.length,
            'Mission scenarios do not silently discard proposed orders');
        state.plans[0] = accepted;
        await resolveWithCaptureBattleRolls();
        return proposal;
    };
    const hasCompleted = kind => state.missionBatches[0].completedMissions.some(mission =>
        mission.kind === kind && mission.status === 'completed');

    for (const kind of ['avoid-player', 'protect-unit', 'avoid-capture', 'avoid-kill']) {
        setupAttackMission([
            { kind, status: 'active', targetPlayer: 2,
                targetUnit: { id: 'sustained-royal' }, points: 3 },
            { kind: 'attack-player', status: 'active', targetPlayer: 2, points: 1000 }
        ]);
        state.missionBatches[0].expiresRound = 3;
        state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
        state.biomes = Array.from({ length: 12 }, () => Array(12).fill('mountain'));
        for (const column of [4, 5, 6]) state.biomes[5][column] = 'plains';
        state.board[5][5] = {
            id: 'sustained-royal-stack', player: 1, type: 'k',
            contents: [api.createUnit(1, 'k', 'sustained-royal')]
        };
        state.board[5][6] = {
            id: 'sustained-threat', player: 2, type: 'n',
            contents: Array.from({ length: 8 }, (_, index) =>
                api.createUnit(2, 'n', `sustained-threat-${index}`))
        };
        for (let round = 1; round <= 3; round++) {
            const proposal = await advanceMissionRound();
            if (round === 1) assert(proposal.some(order =>
                order.pieceId === 'sustained-royal-stack' && order.to.join(':') === '5:4'),
            `${kind}: protection overrides the conflicting attack reward`);
            assert.equal(state.board[5][4]?.id, 'sustained-royal-stack',
                `${kind}: the host preserves the Royal on its safer square`);
        }
        assert(hasCompleted(kind), `${kind}: real expiry scores three rounds of protection`);
        assert.equal(state.missionPoints[0], 3,
            `${kind}: protection does not falsely grant the conflicting attack reward`);
        coverMissions([kind]);
    }

    for (const hostileKind of ['attack-player', 'attack-unit', 'kill-unit', 'capture-unit', 'kill-royal']) {
        setupAttackMission([
            { kind: hostileKind, status: 'active', targetPlayer: 2,
                targetUnit: { id: 'restraint-target' }, points: 12 },
            { kind: 'no-attack-player', status: 'active', targetPlayer: 2,
                required: 3, streak: 0, points: 3 }
        ]);
        state.board[5][6].contents = [api.createUnit(2, 'k', 'restraint-target')];
        state.board[5][5].contents.push(api.createUnit(1, 'b', 'restraint-bishop'));
        for (let round = 1; round <= 3; round++) {
            const proposal = await advanceMissionRound();
            assert(!proposal.some(order => order.to.join(':') === '5:6'),
                `${hostileKind}: a no-attack mission blocks the named hostile proposal`);
            assert.equal(state.board[5][6]?.contents[0].id, 'restraint-target',
                `${hostileKind}: normal resolution leaves the prohibited target intact`);
        }
        assert(hasCompleted('no-attack-player'),
            `${hostileKind}: restraint makes consecutive progress and scores`);
        assert.equal(state.missionPoints[0], 3,
            `${hostileKind}: an unperformed hostile action earns no points`);
        coverMissions([hostileKind], 'conflict');
        coverMissions(['no-attack-player']);
    }

    const setupCastleCapture = missions => {
        setupAttackMission(missions);
        state.resources[0] = { food: 50, wood: 50, gold: 50 };
        state.resources[1] = { food: 50, wood: 50, gold: 50 };
        state.board[5][5].contents = [
            api.createUnit(1, 'p', 'castle-capture-pawn'),
            api.createUnit(1, 'b', 'castle-capture-bishop'),
            ...Array.from({ length: 8 }, (_, index) => api.createUnit(1, 'n', `castle-capture-${index}`))
        ];
        state.board[5][6] = {
            id: 'capture-castle-target', player: 2, type: 'r',
            contents: [Object.assign(api.createUnit(2, 'r', 'capture-castle-tower'), {
                castleId: 'capture-castle-target', gate: [0, -1],
                resourceStockpile: { food: 50, wood: 50, gold: 50 }
            })]
        };
        state.board[0][0] = {
            id: 'capture-home', player: 1, type: 'k',
            contents: [Object.assign(api.createUnit(1, 'k', 'capture-home-king'), {
                resourceStockpile: { food: 50, wood: 50, gold: 50 }
            })]
        };
    };
    const captureCastleMission = {
        kind: 'capture-castle', status: 'active', targetPlayer: 2,
        castleId: 'capture-castle-target', square: [5, 6], points: 3
    };
    setupCastleCapture([
        { ...captureCastleMission },
        { kind: 'no-siege-castle', status: 'active', targetPlayer: 2,
            castleId: 'capture-castle-target', square: [5, 6], points: 3 }
    ]);
    state.missionBatches[0].expiresRound = 3;
    for (let round = 1; round <= 3; round++) {
        const proposal = await advanceMissionRound();
        assert(!proposal.some(order => order.to.join(':') === '5:6'),
            'No-siege prevents a conflicting Castle capture from starting a siege');
        assert.equal(state.sieges.length, 0, 'Normal resolution starts no prohibited siege');
    }
    assert(hasCompleted('no-siege-castle'), 'Three legal restraint rounds score no-siege');
    assert(!hasCompleted('capture-castle'), 'A prohibited siege does not falsely capture a Castle');
    setupCastleCapture([{ ...captureCastleMission }]);
    let captureCastleRounds = 0;
    while (!hasCompleted('capture-castle') && captureCastleRounds < 12) {
        await advanceMissionRound();
        captureCastleRounds++;
    }
    assert(captureCastleRounds >= 2, 'Castle capture uses multiple actual siege-resolution rounds');
    assert(hasCompleted('capture-castle'), 'Normal siege resolution scores the named Castle capture');
    assert.equal(state.board[5][6]?.player, 1, 'The captured Tower is authoritatively bot-owned');
    coverMissions(['capture-castle', 'no-siege-castle']);

    setupAttackMission([
        { kind: 'free-prisoner', status: 'active', targetPlayer: 2,
            targetUnit: { id: 'rescue-target' }, points: 3 },
        { kind: 'stay-still', status: 'active', targetUnit: { id: 'rescue-bishop' },
            lastSquare: [4, 6], required: 12, streak: 0, points: 1 },
        { kind: 'no-attack-player', status: 'active', targetPlayer: 2,
            required: 2, streak: 0, points: 1 }
    ]);
    state.board[5][3] = state.board[5][5];
    state.board[5][5] = null;
    state.board[5][6] = {
        id: 'rescue-captor', player: 2, type: 'n',
        contents: [Object.assign(api.createUnit(2, 'n', 'rescue-target'), {
            originalPlayer: 1, prisonerOf: 2, prisonerSinceRound: 0
        })]
    };
    state.board[4][6] = {
        id: 'rescue-observer', player: 1, type: 'b',
        contents: [api.createUnit(1, 'b', 'rescue-bishop')]
    };
    assert(api.getBotObservation(1).board[5][6][0]?.inspectable,
        'Rescue uses the exact observed bot-origin captive, not inferred custody');
    for (let round = 1; round <= 2; round++) {
        await advanceMissionRound();
        assert(!hasCompleted('free-prisoner'), 'Restraint delays the conflicting rescue');
        assert.equal(state.board[5][6]?.contents[0].prisonerOf, 2,
            'The captive remains in enemy custody during the restrained rounds');
    }
    for (let attempt = 0; attempt < 8 && !hasCompleted('free-prisoner'); attempt++) {
        await advanceMissionRound();
    }
    assert(hasCompleted('free-prisoner'), 'Host-resolved pursuit and recovery score free-prisoner');
    assert.equal(state.missionPoints[0], 4, 'The bot earns restraint before its rescue reward');
    assert(state.board.flat().filter(Boolean).flatMap(piece => piece.contents)
        .some(unit => unit.id === 'rescue-target' && unit.player === 1 && unit.prisonerOf == null),
    'Normal capture rules return the rescued unit to the bot without executing it');
    coverMissions(['free-prisoner']);

    for (const kind of ['raid', 'raid-three']) {
        setupAttackMission([
            { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'legacy-raider' },
                square: Array.from(raidFixture.hold), required: 1, streak: 0, points: 5 },
            { kind, status: 'active', targetPlayer: 2, province: 5, resourceType: 'wood',
                square: Array.from(raidFixture.site), points: 1,
                ...(kind === 'raid-three' ? { required: 3, turns: 0 } : {}) }
        ]);
        state.mapSeed = 'bot-raid-count-resolution';
        state.resourceProductionInterval = 4;
        state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
        state.provinceResources = Array(16).fill(null);
        state.provinceResources[5] = [{
            type: 'wood', row: raidFixture.site[0], column: raidFixture.site[1], productionChance: 100
        }];
        state.board[raidFixture.castle[0]][raidFixture.castle[1]] = {
            id: 'legacy-raid-castle', player: 2, type: 'r',
            contents: [Object.assign(api.createUnit(2, 'r', 'legacy-raid-tower'), {
                castleId: 'legacy-raid-castle', gate: raidGate
            })]
        };
        state.board[raidFixture.source[0]][raidFixture.source[1]] = {
            id: 'legacy-raid-stack', player: 1, type: 'n',
            contents: [api.createUnit(1, 'n', 'legacy-raider')]
        };
        state.board[0][0] = {
            id: 'legacy-raid-home', player: 1, type: 'k',
            contents: [api.createUnit(1, 'k', 'legacy-raid-king')]
        };
        const first = await advanceMissionRound();
        assert(first.some(order => order.pieceId === 'legacy-raid-stack' &&
            order.to.join(':') === raidFixture.hold.join(':')),
        `${kind}: a higher-value hold wins before raiding`);
        assert.equal(state.missionPoints[0], 5, `${kind}: the competing hold scores first`);
        assert(!hasCompleted(kind), `${kind}: being near a site is not a raid completion`);
        for (let attempt = 0; attempt < 10 && !hasCompleted(kind); attempt++) {
            await advanceMissionRound();
        }
        assert(hasCompleted(kind), `${kind}: normal production/progress completes the legacy raid`);
        assert.equal(state.missionPoints[0], 6, `${kind}: host-resolved plans earn both rewards`);
        if (kind === 'raid') assert(state.missionBatches[0].completedMissions.find(mission =>
            mission.kind === kind).triggered, 'Legacy raid records its actual production event');
        coverMissions([kind]);
    }

    setupAttackMission([{
        kind: 'protect-castle', status: 'active', castleId: 'protected-castle', points: 12
    }]);
    state.missionBatches[0].expiresRound = 3;
    state.objectives[0] = [{ kind: 'lose', castleId: 'protected-castle', points: 3, completed: false }];
    state.resources[0] = { food: 50, wood: 50, gold: 50 };
    state.board[5][5] = {
        id: 'castle-threat', player: 2, type: 'p',
        contents: [Object.assign(api.createUnit(2, 'p', 'castle-threat-pawn'), {
            routedStacks: 4, routedUntilRound: 10
        })]
    };
    state.board[5][6] = {
        id: 'protected-castle-stack', player: 1, type: 'r',
        contents: [
            Object.assign(api.createUnit(1, 'r', 'protected-tower'), {
                castleId: 'protected-castle', gate: [0, -1],
                resourceStockpile: { food: 50, wood: 50, gold: 50 }
            }),
            api.createUnit(1, 'b', 'protected-bishop'),
            ...Array.from({ length: 8 }, (_, index) => api.createUnit(1, 'n', `protected-guard-${index}`))
        ]
    };
    state.sieges = [{
        id: 'protection-siege', towerSquare: [5, 6], towerTimer: 1,
        attackers: [{ pieceId: 'castle-threat', player: 2, sourceSquare: [5, 5], timer: 0 }]
    }];
    for (let round = 1; round <= 3; round++) {
        const proposal = await advanceMissionRound();
        if (round === 1) assert(proposal.some(order => order.sallyOut),
            'Castle protection outweighs the conflicting intentional-loss objective');
        assert.equal(state.board[5][6]?.player, 1, 'Normal sally resolution preserves the Castle');
    }
    assert(hasCompleted('protect-castle'), 'Three resolved defense rounds score Castle protection');
    assert.equal(state.missionPoints[0], 12, 'The Castle protection award is recorded once');
    assert.equal(state.objectives[0][0].completed, false, 'Defense does not falsely score Castle loss');
    coverMissions(['protect-castle']);

    const borderFixture = vm.runInContext(`(() => {
        const map = getTerritoryMap(12, undefined, 'legacy', 'same');
        const same = (a, b) => a[0] === b[0] && a[1] === b[1];
        const province = square => map.provinceCells[square[0] * 12 + square[1]];
        const squares = map.provinceCells.flatMap((owner, index) =>
            owner === 0 ? [[Math.floor(index / 12), index % 12]] : []);
        for (const border of squares) {
            const enemy = getTerritoryNeighbors(...border, map).find(square => province(square) !== 0);
            if (!enemy) continue;
            const source = getTerritoryNeighbors(...border, map).find(square =>
                province(square) === 0 && getTerritoryDistance(square, enemy, map) === 2);
            const castle = squares.find(square => source && !same(square, source) && !same(square, border));
            const gate = castle && getTerritoryNeighbors(...castle, map).find(square => province(square) === 0);
            if (source && gate) return { border, enemy, source, castle,
                gate: [gate[0] - castle[0], gate[1] - castle[1]] };
        }
        return null;
    })()`, context);
    assert(borderFixture, 'The fixture has an owned border and an observable outside threat');
    for (const intruder of [false, true]) {
        setupAttackMission([
            { kind: 'keep-enemies-out', status: 'active', required: 3, streak: 0, points: 3 },
            { kind: 'attack-player', status: 'active', targetPlayer: 2, points: 1 }
        ]);
        state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
        state.board[borderFixture.castle[0]][borderFixture.castle[1]] = {
            id: 'border-castle', player: 1, type: 'r',
            contents: [Object.assign(api.createUnit(1, 'r', 'border-tower'), {
                castleId: 'border-castle', gate: Array.from(borderFixture.gate),
                resourceStockpile: { food: 50, wood: 50, gold: 50 }
            })]
        };
        state.board[borderFixture.source[0]][borderFixture.source[1]] = {
            id: 'border-guard', player: 1, type: 'n',
            contents: [api.createUnit(1, 'b', 'border-bishop'),
                ...Array.from({ length: 8 }, (_, index) => api.createUnit(1, 'n', `border-horse-${index}`))]
        };
        const enemySquare = intruder ? borderFixture.border : borderFixture.enemy;
        state.board[enemySquare[0]][enemySquare[1]] = {
            id: 'border-enemy', player: 2, type: 'p',
            contents: [Object.assign(api.createUnit(2, 'p', 'border-enemy-pawn'), {
                routedStacks: 4, routedUntilRound: 10
            })]
        };
        if (intruder) {
            state.diplomacy[0].requestedBy = 1;
            assert.equal(api.BotPlayers.wantsAlliance(api.getBotObservation(1), 2), false,
                'Keep-enemies-out rejects an alliance that would preserve the visible intruder');
            assert.equal(vm.runInContext("applyDiplomacyAction(0, 1, 'decline')", context), null,
                'The authoritative diplomacy path accepts the bot rejection');
        }
        for (let round = 1; round <= 3; round++) {
            const proposal = await advanceMissionRound();
            if (round === 1) assert(proposal.some(order =>
                order.pieceId === 'border-guard' && order.to.join(':') === borderFixture.border.join(':')),
            intruder ? 'The bot removes the intruder after declining its alliance request' :
                'Border defense wins over a lower-value distant attack goal');
        }
        assert(hasCompleted('keep-enemies-out'),
            'Host-resolved border defense and removal earn consecutive keep-enemies-out progress');
        coverMissions(['keep-enemies-out']);
    }
    state.reset();
    Object.assign(state, {
        boardSize: 12, seaEnabled: true, seaShape: 'peninsula', mapSeed: 'resolved-sea-bot',
        provinceDistribution: 'legacy', provinceSizeVariety: 'same',
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, true, false, false], eliminated: [false, false, true, true],
        multiplayer: true, phase: 'PLANNING', round: 2, turnIndex: 0,
        diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
        objectives: [[], [], [], []], missionBatches: [null, null, null, null]
    });
    const seaRoute = vm.runInContext(`(() => {
        const map = getTerritoryMap();
        gameState.seaBoard = Array(map.cells.length - 144).fill(null);
        const from = [12, 0];
        return { from, to: getTerritoryNeighbors(...from, map).find(next => next[0] === 12) };
    })()`, context);
    assert(seaRoute.to, 'Fixture includes adjacent peninsula water territories');
    const seaRunner = {
        id: 'sea-runner', player: 1, type: 'p',
        contents: [api.createUnit(1, 'p', 'sea-runner-pawn')]
    };
    state.seaBoard[seaRoute.from[1]] = seaRunner;
    state.missionBatches[0] = {
        startRound: 2, expiresRound: 12, missions: [{
            kind: 'hold-nearby', status: 'active', targetUnit: { id: 'sea-runner-pawn' },
            square: seaRoute.to, required: 1, streak: 0, points: 2
        }], completedMissions: [], completedThisCycle: 0, hadMissionsThisCycle: true
    };
    const seaProposal = api.BotPlayers.plan(api.getBotObservation(1));
    assert(seaProposal.some(order => order.pieceId === seaRunner.id &&
        order.to.join(':') === seaRoute.to.join(':')),
    'A bot plans an even-round Pawn boat move on its own sea topology');
    state.plans[0] = api.sanitizeBotPlan(0, seaProposal);
    assert(state.plans[0], 'Host topology validation accepts the bot sea move');
    await api.resolveAllMoves();
    assert.equal(state.seaBoard[seaRoute.to[1]]?.id, seaRunner.id,
        'Normal simultaneous resolution moves the boat between sea territories');
    assert.equal(state.missionPoints[0], 2, 'Resolved sea movement earns the normal mission reward');

    const missionKinds = [...new Set([...fs.readFileSync('js/mission-rules.js', 'utf8')
        .matchAll(/case '([^']+)':/g)].map(match => match[1]))].sort();
    assert.deepEqual([...progressionCoverage].sort(), missionKinds,
        'Every current and legacy labeled mission has verified multi-round host progression');
    assert.deepEqual([...conflictCoverage].sort(), missionKinds,
        'Every current and legacy labeled mission has a verified conflict through its decision path');
}

run().then(() => console.log('Bot movement and multi-round mission resolution checks passed.'))
    .catch(error => { console.error(error); process.exitCode = 1; });
