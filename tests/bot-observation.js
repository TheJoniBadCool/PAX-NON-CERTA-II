// Run with: node tests/bot-observation.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const context = vm.createContext({ console });
for (const name of ['constants', 'models', 'map-geometry', 'board-utils', 'battle-rules', 'bot-observation', 'bot-players']) {
    vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context);
}
vm.runInContext(`
    const gameState = {
        boardSize: 12, round: 1, phase: 'PLANNING', multiplayer: true, turnIndex: 0,
        fogSight: 'small',
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, true, false, false],
        eliminated: [false, false, true, true],
        diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
        provinceResources: [{ type: 'food', row: 0, column: 1 }, ...Array(15).fill(null)],
        provinceFood: Array(16).fill(null), provinceFoodOwners: Array(16).fill(null),
        scores: [1, 2, 0, 0],
        resources: [{ gold: 3 }, { gold: 99 }, {}, {}], showResourcesToOthers: false,
        objectives: [[{ kind: 'army' }], [{ kind: 'secret' }], [], []],
        missionBatches: [{ missions: [{ kind: 'stay-still' }] }, { missions: [{ kind: 'secret' }] }, null, null],
        luckyCards: [[{ id: 'my-card' }], [{ id: 'secret-card' }], [], []],
        objectiveIntel: [[], [], [], []],
        plans: [[{ pieceId: 'own' }], [{ pieceId: 'secret-plan' }], [], []],
        retreating: [[], [{ id: 'secret-retreat' }], [], []]
    };
    gameState.builderProgress = [
        { castles: ['own-castle'], resources: [] },
        { castles: ['secret-castle'], resources: [] }, {}, {}
    ];
    gameState.board[1][1] = {
        id: 'own', player: 1, type: 'p',
        contents: [{ id: 'my-unit', player: 1, type: 'p', resourceStore: { gold: 3 } }]
    };
    gameState.board[1][2] = {
        id: 'visible', player: 2, type: 'p',
        contents: [{ id: 'visible-unit', player: 2, type: 'p', resourceStore: { gold: 99 } }]
    };
    gameState.biomes[2][2] = 'forest';
    gameState.board[2][2] = {
        id: 'forest-enemy', player: 2, type: 'p',
        contents: [{ id: 'forest-unit', player: 2, type: 'p' }]
    };
    gameState.board[10][10] = {
        id: 'hidden', player: 2, type: 'q',
        contents: [{ id: 'hidden-unit', player: 2, type: 'q' }]
    };
    gameState.board[9][9] = {
        id: 'hidden-tower', player: 2, type: 'r',
        contents: [{ id: 'tower', player: 2, type: 'r' },
            { id: 'hidden-garrison', player: 2, type: 'p' }]
    };
    gameState.sieges = [{ id: 'siege', towerSquare: [9, 9], towerTimer: 2, attackers: [
        { player: 1, pieceId: 'own', sourceSquare: [1, 1], timer: 1 },
        { player: 2, pieceId: 'hidden', sourceSquare: [10, 10], timer: 1 }
    ] }];
`, context);

const observe = vm.runInContext('getBotObservation', context);
const observation = observe(1);
assert.equal(observation.board[1][2][0].id, 'visible');
assert.equal(observation.visibility[2][2],
    vm.runInContext('getTerritoryDistance([1, 1], [2, 2]) <= 1', context));
assert.equal(observation.board[2][2].length, 0);
assert.equal(observation.board[10][10].length, 0);
assert.equal(observation.board[9][9][0].contents.length, 1);
assert.equal(observation.board[9][9][0].inspectable, false,
    'A visible tower does not imply its concealed garrison is inspectable');
assert.equal(observation.board[9][9][0].contents[0].id, 'visible:9:9:2:0');
assert.equal(observation.board[1][2][0].contents[0].id, 'visible:1:2:2:0',
    'Visible enemy unit identities remain hidden without Bishop inspection');
assert.equal(observation.board[1][2][0].contents[0].resourceStore, undefined);
assert.equal(observation.resources[1], null);
assert.equal(observation.objectives[0].kind, 'army');
assert.equal(observation.missions.missions[0].kind, 'stay-still');
assert.equal(observation.luckyCards[0].id, 'my-card');
assert.equal(observation.plans[0].pieceId, 'own');
assert.equal(observation.retreating.length, 0);
assert.deepEqual(Array.from(observation.builderProgress.castles), ['own-castle']);
assert.equal(observation.resourceSites.length, 1);
assert.deepEqual(Array.from(observation.resourceSites[0].square), [0, 1]);
assert.equal(observation.sieges[0].attackers.length, 1,
    'Hidden siege participants are omitted from the bot view');

observation.board[1][1][0].contents[0].type = 'q';
observation.missions.missions[0].kind = 'changed';
observation.resources[0].gold = 0;
observation.resourceSites[0].square[0] = 9;
const fresh = observe(1);
assert.equal(fresh.board[1][1][0].contents[0].type, 'p');
assert.equal(fresh.missions.missions[0].kind, 'stay-still');
assert.equal(fresh.resources[0].gold, 3);
assert.deepEqual(Array.from(fresh.resourceSites[0].square), [0, 1]);
assert.throws(() => observe(3), /active player/);

const plan = vm.runInContext('BotPlayers.plan', context);
const bots = vm.runInContext('BotPlayers', context);
const interactions = view => ({
    capture: bots.captureFate(view, { id: 'captured', player: 2, type: 'q' }),
    alliance: bots.wantsAlliance(view, 2),
    spoils: bots.spoilsChoice(view, { kind: 'prisoners', participants: [1, 2] }),
    placement: bots.mercenaryTarget(view, ['own']),
    trade: bots.acceptsTrade(view, { give: { food: 1 }, receive: { gold: 1 } }),
    proposal: bots.tradeProposal(view),
    purchase: bots.purchaseAllowed(view, { gold: 1 }, 'horse'),
    priority: bots.purchasePriority(view, 'horse', 'castle:my-unit'),
    bid: bots.mercenaryBidLimit(view, { type: 'n' }),
    forceMarch: bots.forceMarchTarget(view, ['own']),
    sabotage: bots.sabotageTarget(view)
});
const originalView = JSON.stringify(observe(1));
const originalPlan = JSON.stringify(plan(observe(1)));
const originalInteractions = JSON.stringify(interactions(observe(1)));
vm.runInContext(`
    gameState.board[10][10] = { id: 'different-secret', player: 2, type: 'n',
        contents: [{ id: 'different-hidden-unit', player: 2, type: 'n' }] };
    gameState.board[9][9].contents.push({ id: 'another-hidden-garrison', player: 2, type: 'q',
        armour: 3, experience: 3 });
    gameState.resources[1].gold = 123456;
    gameState.objectives[1] = [{ kind: 'another-secret' }];
    gameState.missionBatches[1] = { missions: [{ kind: 'another-secret' }] };
    gameState.plans[1] = [{ pieceId: 'another-secret-plan' }];
    gameState.builderProgress[1].castles.push('another-secret-castle');
`, context);
assert.equal(JSON.stringify(observe(1)), originalView, 'Hidden state changes do not alter the observation');
assert.equal(JSON.stringify(plan(observe(1))), originalPlan, 'Hidden state changes do not alter the bot plan');
assert.equal(JSON.stringify(interactions(observe(1))), originalInteractions,
    'Hidden state changes do not alter structured bot interaction decisions');

vm.runInContext("gameState.board[1][1].contents.push({ id: 'bishop', player: 1, type: 'b' })", context);
assert.equal(observe(1).board[1][2][0].contents[0].id, 'visible-unit',
    'An adjacent Bishop can inspect visible enemy units');
vm.runInContext('gameState.showResourcesToOthers = true', context);
assert.equal(observe(1).resources[1].gold, 123456);
vm.runInContext("gameState.sieges[0].attackers[1].pieceId = 'different-secret'", context);
vm.runInContext("gameState.diplomacy[0].status = 'allied'", context);
assert.equal(observe(1).board[10][10][0].id, 'different-secret');
assert.equal(observe(1).board[2][2][0].id, 'forest-enemy');
assert.equal(observe(1).sieges[0].attackers.length, 2);

vm.runInContext(`
    gameState.board = Array.from({ length: 12 }, () => Array(12).fill(null));
    gameState.biomes[3][4] = 'forest';
    gameState.diplomacy[0].status = 'war';
    gameState.board[3][3] = { id: 'defending-castle', player: 1, type: 'r', contents: [
        { id: 'own-tower', player: 1, type: 'r', gate: [0, 1] },
        ...Array.from({ length: 4 }, (_, i) => ({ id: 'guard-' + i, player: 1, type: 'n' }))
    ] };
    gameState.board[3][4] = [{ id: 'visible-rebel', player: 0, type: 'p',
        contents: [{ id: 'rebel-pawn', player: 0, type: 'p' }] }];
    gameState.sieges = [{ id: 'defence', towerSquare: [3, 3], towerTimer: 1, attackers: [
        { player: 0, pieceId: 'visible-rebel', sourceSquare: [3, 4], timer: 0 }
    ] }];
`, context);
const unreinforced = JSON.stringify(observe(1));
const initialDefence = JSON.stringify(plan(observe(1)));
assert(!plan(observe(1)).some(order => order.sallyOut),
    'A visible attacker does not make an unobserved forest entrance complete');
vm.runInContext(`
    gameState.board[3][4].push({ id: 'concealed', player: 2, type: 'p',
        contents: [{ id: 'hidden-pawn', player: 2, type: 'p' }] });
    gameState.sieges[0].attackers.push(
        { player: 2, pieceId: 'concealed', sourceSquare: [3, 4], timer: 0 });
`, context);
assert.equal(JSON.stringify(observe(1)), unreinforced,
    'A concealed additional besieger does not change the defender observation');
assert.equal(JSON.stringify(plan(observe(1))), initialDefence,
    'The sally decision does not reveal or underestimate a concealed besieger');
console.log('Bot observation tests passed.');
