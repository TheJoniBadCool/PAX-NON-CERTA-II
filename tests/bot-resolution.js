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
        syncAlliedState() {},
        broadcastResolutionStart() {},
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

vm.runInContext(`
    renderBoard = () => {};
    renderPlanArrows = () => {};
    logAction = () => {};
    logRoundHeader = () => {};
    animatePlannedMovements = async () => {};
    wait = async () => {};
    setBattleTarget = () => {};
    clearBattleTarget = () => {};
    updatePlayerCards = () => {};
    updateRoundDisplay = () => {};
`, context);

const api = vm.runInContext(`({
    state: gameState, BotPlayers, getBotObservation, resolveAllMoves, createUnit
})`, context);

async function run() {
    const state = api.state;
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

    const firstPlan = api.BotPlayers.plan(api.getBotObservation(1));
    assert(firstPlan.some(order => order.pieceId === runner.id &&
        order.to[0] === 1 && order.to[1] === 2),
    'Bot plans the adjacent move toward its named-unit hold mission');
    state.plans[0] = firstPlan;
    await api.resolveAllMoves();
    assert.equal(state.board[1][2]?.id, runner.id,
        'The simultaneous resolver applies the bot movement');
    assert.equal(state.missionBatches[0].missions[0].streak, 1,
        'The accepted move advances mission progress through normal round resolution');

    state.plans[0] = api.BotPlayers.plan(api.getBotObservation(1));
    assert(!state.plans[0].some(order => order.pieceId === runner.id),
        'The bot does not leave the exact-square hold during its second progress round');
    await api.resolveAllMoves();
    assert.equal(state.missionPoints[0], 2,
        'Normal resolution completes and scores the multi-round mission');
}

run().then(() => console.log('Bot movement and multi-round mission resolution checks passed.'))
    .catch(error => { console.error(error); process.exitCode = 1; });
