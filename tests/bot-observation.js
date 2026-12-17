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
        victoryPoints: 24,
        resourceProductionInterval: 4,
        fogSight: 'small',
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        hillHeld: Array.from({ length: 12 }, () => Array(12).fill(null)),
        activePlayers: [true, true, false, false],
        horde: [true, false, false, false],
        eliminated: [false, false, true, true],
        diplomacy: [{ players: [0, 1], status: 'war', requestedBy: null }],
        provinceResources: [{ type: 'food', row: 0, column: 1,
            productionChance: 50, productionUpgraded: true }, ...Array(15).fill(null)],
        provinceRecruitmentUsed: Array(16).fill(false),
        provinceFood: Array(16).fill(null), provinceFoodOwners: Array(16).fill(null),
        scores: [1, 2, 0, 0],
        resources: [{ gold: 3 }, { gold: 99 }, {}, {}], showResourcesToOthers: false,
        objectives: [[{ kind: 'army' }], [{ kind: 'secret' }], [], []],
        missionBatches: [{ missions: [{ kind: 'stay-still' }] }, { missions: [{ kind: 'secret' }] }, null, null],
        luckyCards: [[{ id: 'my-card' }], [{ id: 'secret-card' }], [], []],
        objectiveIntel: [[], [], [], []],
        plans: [[{ pieceId: 'own' }], [{ pieceId: 'secret-plan' }], [], []],
        botGoalAssignments: [[{ unitId: 'my-unit', assignmentKey: 'mission:0',
            continuityKey: 'mission:0:stay-still',
            square: [2, 2], lastSquare: [1, 1], completedSteps: 1 }],
        [{ unitId: 'secret-unit', assignmentKey: 'mission:1',
            continuityKey: 'mission:1:secret',
            square: [8, 8], lastSquare: [7, 7], completedSteps: 2 }], [], []],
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
    gameState.biomes[1][1] = 'hill';
    gameState.hillHeld[1][1] = { player: 1, ids: ['my-unit'] };
    gameState.board[1][2] = {
        id: 'visible', player: 2, type: 'p',
        contents: [{ id: 'visible-unit', player: 2, type: 'p', resourceStore: { gold: 99 } }]
    };
    gameState.biomes[1][2] = 'hill';
    gameState.hillHeld[1][2] = { player: 2, ids: ['visible-unit'] };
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
    gameState.biomes[9][9] = 'hill';
    gameState.hillHeld[9][9] = { player: 2, ids: ['hidden-garrison'] };
    gameState.sieges = [{ id: 'siege', towerSquare: [9, 9], towerTimer: 2, attackers: [
        { player: 1, pieceId: 'own', sourceSquare: [1, 1], timer: 1 },
        { player: 2, pieceId: 'hidden', sourceSquare: [10, 10], timer: 1 }
    ] }];
`, context);

const observe = vm.runInContext('getBotObservation', context);
const observation = observe(1);
assert.equal(observation.horde, true, 'A bot observes its own Horde status');
assert.equal(observation.resourceSites[0].productionChance, 50);
assert.equal(observation.resourceSites[0].productionUpgraded, true);
assert.equal(observation.resourceProductionInterval, 4,
    'The public resource-production schedule is available to the bot');
assert.equal(observation.victoryPoints, 24,
    'The public victory threshold is available for conservative objective timing');
assert.equal(observation.provinceRecruitmentUsed[0], false,
    'The bot can see whether its province can still recruit this round');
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
assert.deepEqual(Array.from(observation.hillHeld[1][1][0].unitIds), ['my-unit'],
    'Known held-hill units are available for the bot own forces');
assert.equal(observation.hillHeld[1][2].length, 0,
    'Opponent hill history remains private even when its current stack is visible');
assert.equal(observation.hillHeld[9][9].length, 0,
    'Hill retention does not reveal a concealed castle garrison');
assert.equal(observation.resources[1], null);
assert.equal(observation.objectives[0].kind, 'army');
assert.equal(observation.missions.missions[0].kind, 'stay-still');
assert.equal(observation.luckyCards[0].id, 'my-card');
assert.equal(observation.plans[0].pieceId, 'own');
assert.equal(observation.goalAssignments[0].unitId, 'my-unit',
    'Only the bot own prior goal assignments are observable');
assert.equal(observation.retreating.length, 0);
assert.deepEqual(Array.from(observation.builderProgress.castles), ['own-castle']);
assert.equal(observation.resourceSites.length, 1);
assert.deepEqual(Array.from(observation.resourceSites[0].square), [0, 1]);
assert.equal(observation.sieges[0].attackers.length, 1,
    'Hidden siege participants are omitted from the bot view');

observation.board[1][1][0].contents[0].type = 'q';
observation.missions.missions[0].kind = 'changed';
observation.goalAssignments[0].completedSteps = 99;
observation.resources[0].gold = 0;
observation.resourceSites[0].square[0] = 9;
const fresh = observe(1);
assert.equal(fresh.board[1][1][0].contents[0].type, 'p');
assert.equal(fresh.missions.missions[0].kind, 'stay-still');
assert.equal(fresh.goalAssignments[0].completedSteps, 1,
    'Observed goal-assignment history is detached from host state');
assert.equal(fresh.resources[0].gold, 3);
assert.deepEqual(Array.from(fresh.resourceSites[0].square), [0, 1]);
assert.throws(() => observe(3), /active player/);
{
    const historicalHostileMissions = [
        { kind: 'attack-player', targetPlayer: 2 },
        { kind: 'attack-unit', targetPlayer: 2, targetUnit: { id: 'legacy-attack', name: 'Horse', type: 'n' } },
        { kind: 'kill-unit', targetPlayer: 2, targetUnit: { id: 'legacy-kill', name: 'Pawn', type: 'p' } },
        { kind: 'capture-unit', targetPlayer: 2, targetUnit: { id: 'legacy-capture', name: 'Bishop', type: 'b' } },
        { kind: 'kill-royal', targetPlayer: 2, targetUnit: { id: 'legacy-royal', name: 'King', type: 'k' } }
    ].map(mission => ({ ...mission, points: 2, status: 'active' }));
    const previousBatch = vm.runInContext('gameState.missionBatches[0]', context);
    context.historicalHostileMissions = historicalHostileMissions;
    vm.runInContext(`gameState.missionBatches[0] = {
        startRound: 1, expiresRound: 12, missions: historicalHostileMissions
    }`, context);
    const snapshot = observe(1);
    assert.deepEqual(JSON.parse(JSON.stringify(snapshot.missions.missions)), historicalHostileMissions,
        'Historical hostile mission snapshots preserve target IDs, names, types, players, and status');
    snapshot.missions.missions[1].targetUnit.id = 'mutated';
    assert.equal(observe(1).missions.missions[1].targetUnit.id, 'legacy-attack',
        'Historical hostile target snapshots are detached from host mission state');
    context.previousMissionBatch = previousBatch;
    vm.runInContext('gameState.missionBatches[0] = previousMissionBatch', context);
}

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
    hostileAction: bots.mayUseHostileAction(view, 2),
    sabotage: bots.sabotageTarget(view),
    harass: bots.harassTarget(view, [2]),
    rallyHome: bots.rallyHomeTarget(view),
    watchtower: bots.watchtowerTarget(view),
    rebelPawn: bots.rebelPawnTarget(view, [2])
});
const bountyCapture = view => {
    view.round = 1;
    view.objectives = [{ kind: 'bounty', points: 2, completed: false }];
    view.missions = { expiresRound: 9, missions: [{ kind: 'kill-unit', status: 'active',
        targetPlayer: 2, targetUnit: { id: 'captured' }, points: 3 }] };
    return bots.captureFate(view, { id: 'captured', player: 2, type: 'q' });
};
const bountyAlliance = view => {
    view.objectives = [{ kind: 'bounty', points: 6, completed: false }];
    view.missions = { missions: [] };
    view.board[1][1][0].contents.push({ id: 'captive', type: 'q', player: 1,
        prisonerOf: 1, originalPlayer: 2, prisonerSinceRound: 1 });
    return bots.wantsAlliance(view, 2);
};
vm.runInContext(`
    const originalSieges = gameState.sieges;
    gameState.round = 11;
    gameState.sieges = [];
    gameState.missionBatches[0] = { expiresRound: 12, missions: [
        { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'my-unit' },
            square: [1, 0], required: 1, streak: 0, points: 2 },
        { kind: 'stay-still', status: 'active', targetUnit: { id: 'my-unit' },
            lastSquare: [1, 1], required: 6, streak: 4, points: 2 }
    ] };
`, context);
assert(!plan(observe(1)).some(order => order.pieceId === 'own'),
    'An observable, attainable stay-still mission holds the unit');
const originalView = JSON.stringify(observe(1));
const originalPlan = JSON.stringify(plan(observe(1)));
const originalInteractions = JSON.stringify(interactions(observe(1)));
const originalBountyCapture = bountyCapture(observe(1));
const originalBountyAlliance = bountyAlliance(observe(1));
assert.equal(originalBountyCapture, 'execute', 'A higher-value expiring kill may outweigh an unfinished Bounty');
assert.equal(originalBountyAlliance, false, 'The Bounty royal prevents a damaging alliance');
vm.runInContext('gameState.missionBatches[0].missions[1].streak = 0', context);
const originalInfeasiblePlan = JSON.stringify(plan(observe(1)));
assert(plan(observe(1)).some(order => order.pieceId === 'own'),
    'An infeasible stay-still mission permits a competing move');
vm.runInContext('gameState.missionBatches[0].missions[1].streak = 4', context);
vm.runInContext(`
    gameState.board[10][10] = { id: 'different-secret', player: 2, type: 'n',
        contents: [{ id: 'different-hidden-unit', player: 2, type: 'n' }] };
    gameState.board[9][9].contents.push({ id: 'another-hidden-garrison', player: 2, type: 'q',
        armour: 3, experience: 3 });
    gameState.hillHeld[9][9].ids.push('another-hidden-garrison');
    gameState.resources[1].gold = 123456;
    gameState.objectives[1] = [{ kind: 'another-secret' }];
    gameState.missionBatches[1] = { missions: [{ kind: 'another-secret' }] };
    gameState.plans[1] = [{ pieceId: 'another-secret-plan' }];
    gameState.botGoalAssignments[1] = [{ unitId: 'another-secret-unit',
        assignmentKey: 'mission:secret', square: [0, 0], lastSquare: [0, 1], completedSteps: 100 }];
    gameState.builderProgress[1].castles.push('another-secret-castle');
`, context);
assert.equal(JSON.stringify(observe(1)), originalView, 'Hidden state changes do not alter the observation');
assert.equal(JSON.stringify(plan(observe(1))), originalPlan, 'Hidden state changes do not alter the bot plan');
assert.equal(JSON.stringify(interactions(observe(1))), originalInteractions,
    'Hidden state changes do not alter structured bot interaction decisions');
assert.equal(bountyCapture(observe(1)), originalBountyCapture,
    'Hidden state changes do not alter the Bounty and mission conflict decision');
assert.equal(bountyAlliance(observe(1)), originalBountyAlliance,
    'Hidden state changes do not alter the Bounty alliance decision');
vm.runInContext('gameState.missionBatches[0].missions[1].streak = 0', context);
assert.equal(JSON.stringify(plan(observe(1))), originalInfeasiblePlan,
    'Hidden state changes do not alter the infeasible stay-still decision');
vm.runInContext('gameState.sieges = originalSieges', context);

vm.runInContext("gameState.board[1][1].contents.push({ id: 'bishop', player: 1, type: 'b' })", context);
assert.equal(observe(1).board[1][2][0].contents[0].id, 'visible-unit',
    'An adjacent Bishop can inspect visible enemy units');
assert.equal(observe(1).hillHeld[1][2].length, 0,
    'Bishop inspection does not reveal an opponent stack’s hidden hill history');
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
vm.runInContext(`
    gameState.board = Array.from({ length: 12 }, () => Array(12).fill(null));
    gameState.round = 11;
    gameState.sieges = [];
    gameState.board[3][3] = { id: 'garrison-traveller', player: 1, type: 'n',
        contents: [{ id: 'garrison-horse', player: 1, type: 'n' }] };
    gameState.board[3][6] = { id: 'garrison-castle', player: 1, type: 'r', contents: [
        { id: 'garrison-tower', player: 1, type: 'r', castleId: 'castle', gate: [0, -1] }
    ] };
    gameState.missionBatches[0] = { expiresRound: 12, missions: [
        { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'garrison-horse' },
            square: [3, 2], required: 1, streak: 0, points: 2 },
        { kind: 'hold-unit-group-castle', status: 'active', castleId: 'castle',
            targetTypes: ['n'], required: 4, streak: 3, points: 6 }
    ] };
    gameState.board[10][10] = { id: 'hidden-again', player: 2, type: 'p',
        contents: [{ id: 'hidden-again-unit', player: 2, type: 'p' }] };
    gameState.showResourcesToOthers = false;
`, context);
const garrisonPlan = JSON.stringify(plan(observe(1)));
assert(plan(observe(1)).some(order => order.pieceId === 'garrison-traveller' && order.to[1] < 3),
    'The bot selects the feasible competing hold');
vm.runInContext(`
    gameState.board[10][10].contents.push({ id: 'hidden-extra', player: 2, type: 'q' });
    gameState.resources[1].gold++;
    gameState.objectives[1] = [{ kind: 'hidden-garrison-objective' }];
    gameState.missionBatches[1] = { missions: [{ kind: 'hidden-garrison-mission' }] };
    gameState.plans[1] = [{ pieceId: 'hidden-garrison-plan' }];
`, context);
assert.equal(JSON.stringify(plan(observe(1))), garrisonPlan,
    'Hidden opposing units, resources, objectives, missions, and plans do not affect garrison choices');

vm.runInContext(`
    const holdResources = gameState.provinceResources;
    const holdObjectives = gameState.objectives[0];
    gameState.provinceResources = Array(16).fill(null);
    gameState.objectives[0] = [];
    gameState.board = Array.from({ length: 12 }, () => Array(12).fill(null));
    gameState.board[3][3] = { id: 'hold-traveller', player: 1, type: 'n',
        contents: [{ id: 'hold-horse', player: 1, type: 'n' }] };
    gameState.board[10][10] = { id: 'hidden-hold-enemy', player: 2, type: 'n',
        contents: [{ id: 'hidden-hold-unit', player: 2, type: 'n' }] };
    gameState.missionBatches[0] = { expiresRound: 12, missions: [
        { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'hold-horse' },
            square: [3, 5], required: 4, streak: 3, points: 2 }
    ] };
`, context);
const holdPlan = JSON.stringify(plan(observe(1)));
assert(!plan(observe(1)).some(order => order.pieceId === 'hold-traveller'),
    'The bot does not pursue the infeasible last hold');
vm.runInContext(`
    gameState.board[10][10].contents.push({ id: 'hidden-hold-extra', player: 2, type: 'q' });
    gameState.resources[1].gold++;
    gameState.missionBatches[1] = { missions: [{ kind: 'hidden-hold-mission' }] };
    gameState.objectives[1] = [{ kind: 'hidden-hold-objective' }];
    gameState.plans[1] = [{ pieceId: 'hidden-hold-plan' }];
`, context);
assert.equal(JSON.stringify(plan(observe(1))), holdPlan,
    'Hidden opposing state does not affect an infeasible named-hold decision');
vm.runInContext(`
    gameState.board = Array.from({ length: 12 }, () => Array(12).fill(null));
    gameState.round = 10;
    gameState.resourceProductionInterval = 4;
    gameState.provinceResources[5] = [{ type: 'wood', row: 4, column: 4, productionChance: 0 }];
    gameState.board[1][1] = { id: 'legacy-raider', player: 1, type: 'n',
        contents: [{ id: 'legacy-horse', player: 1, type: 'n' }] };
    gameState.board[5][3] = { id: 'enemy-castle', player: 2, type: 'r',
        contents: [{ id: 'enemy-tower', player: 2, type: 'r', gate: [0, 1] }] };
    gameState.board[10][10] = { id: 'hidden-raid-enemy', player: 2, type: 'n',
        contents: [{ id: 'hidden-raid-unit', player: 2, type: 'n' }] };
    gameState.missionBatches[0] = { expiresRound: 12, missions: [
        { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'legacy-horse' },
            square: [1, 2], required: 1, streak: 0, points: 2 },
        { kind: 'raid', status: 'active', targetPlayer: 2, province: 5,
            resourceType: 'wood', square: [4, 4], points: 6 }
    ] };
`, context);
const legacyRaidPlan = JSON.stringify(plan(observe(1)));
assert(plan(observe(1)).some(order => order.pieceId === 'legacy-raider' &&
    order.to[0] === 1 && order.to[1] === 2), 'The bot selects the achievable competing mission');
vm.runInContext(`
    gameState.board[10][10].contents.push({ id: 'hidden-raid-extra', player: 2, type: 'q' });
    gameState.resources[1].gold++;
    gameState.objectives[1] = [{ kind: 'hidden-raid-objective' }];
    gameState.missionBatches[1] = { missions: [{ kind: 'hidden-raid-mission' }] };
    gameState.plans[1] = [{ pieceId: 'hidden-raid-plan' }];
`, context);
assert.equal(JSON.stringify(plan(observe(1))), legacyRaidPlan,
    'Hidden opposing state does not affect a legacy raid deadline decision');
vm.runInContext(`
    gameState.provinceResources = holdResources;
    gameState.objectives[0] = holdObjectives;
`, context);

vm.runInContext(`
    gameState.board = Array.from({ length: 12 }, () => Array(12).fill(null));
    gameState.biomes = Array.from({ length: 12 }, () => Array(12).fill('plains'));
    gameState.round = 1;
    gameState.sieges = [];
    gameState.objectives[0] = [];
    gameState.board[3][3] = { id: 'waiting-boat', player: 1, type: 'n', contents: [
        { id: 'waiting-horse', player: 1, type: 'n' },
        { id: 'waiting-bishop', player: 1, type: 'b' },
        { id: 'captive', player: 1, type: 'q', prisonerOf: 1, originalPlayer: 2 }
    ] };
    gameState.board[6][3] = { id: 'other-army', player: 1, type: 'n', contents: [
        { id: 'other-horse', player: 1, type: 'n' }
    ] };
    gameState.board[3][4] = { id: 'inspected-enemy', player: 2, type: 'n', contents: [
        { id: 'enemy-horse', player: 2, type: 'n',
            riverTransit: { phase: 'embarking', destination: [3, 5], readyRound: 2 } }
    ] };
    gameState.missionBatches[0] = { expiresRound: 12, missions: [
        { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'waiting-horse' },
            square: [3, 2], required: 1, streak: 0, points: 2 },
        { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'other-horse' },
            square: [6, 2], required: 1, streak: 0, points: 2 },
        { kind: 'release-prisoner', status: 'active', targetPlayer: 2,
            targetUnit: { id: 'captive' }, points: 1 }
    ] };
`, context);
assert.equal(observe(1).board[3][4][0].contents[0].id, 'enemy-horse',
    'The Bishop inspects the visible enemy');
assert.equal(observe(1).board[3][4][0].contents[0].riverTransit, undefined,
    'Inspecting an enemy does not expose a river destination or other transit state');
const enemyTransitView = JSON.stringify(observe(1));
const enemyTransitPlan = JSON.stringify(plan(observe(1)));
vm.runInContext(`
    gameState.board[3][4].contents[0].riverTransit.destination = [4, 4];
    gameState.board[3][4].contents[0].riverTransit.readyRound = 9;
`, context);
assert.equal(JSON.stringify(observe(1)), enemyTransitView);
assert.equal(JSON.stringify(plan(observe(1))), enemyTransitPlan,
    'An enemy boat destination does not affect the bot plan');

for (const phase of ['embarking', 'disembarking', 'arrival']) {
    context.phase = phase;
    vm.runInContext(`
        gameState.board[3][3].contents[0].riverTransit =
            { phase, boatId: 'waiting-boat', readyRound: 2, destination: [3, 4] };
    `, context);
    const waiting = observe(1);
    assert.equal(waiting.board[3][3][0].contents[0].riverTransit?.phase, phase,
        `The bot observes its own ${phase} status`);
    const orders = plan(waiting);
    assert(!orders.some(order => order.pieceId === 'waiting-boat' && !order.prisonerAction),
        `The entire ${phase} stack waits rather than moving or splitting`);
    assert(orders.some(order => order.pieceId === 'waiting-boat' && order.prisonerAction === 'release'),
        'A waiting stack can still release a prisoner');
    assert(orders.some(order => order.pieceId === 'other-army'),
        'A waiting boat does not block unrelated armies');
    waiting.board[3][3][0].contents[0].riverTransit.phase = 'changed';
    assert.equal(observe(1).board[3][3][0].contents[0].riverTransit.phase, phase,
        'The observed transition is detached from authoritative state');
}
vm.runInContext('delete gameState.board[3][3].contents[0].riverTransit', context);
assert(plan(observe(1)).some(order => order.pieceId === 'waiting-boat' && !order.prisonerAction),
    'The stack can pursue its mission once the transition ends');
vm.runInContext(`
    gameState.board = Array.from({ length: 12 }, () => Array(12).fill(null));
    gameState.biomes = Array.from({ length: 12 }, () => Array(12).fill('plains'));
    gameState.biomes[4][5] = 'forest';
    gameState.board[4][4] = { id: 'monopoly-raider', player: 1, type: 'p',
        contents: [{ id: 'monopoly-pawn', player: 1, type: 'p' }] };
    gameState.board[4][5] = { id: 'monopoly-tower', player: 2, type: 'r', contents: [
        { id: 'enemy-tower', player: 2, type: 'r', gate: [0, -1] },
        { id: 'hidden-garrison', player: 2, type: 'p' }
    ] };
    gameState.diplomacy[0].status = 'war';
    gameState.provinceResources = Array(16).fill(null);
    gameState.provinceResources[5] = { type: 'gold', row: 4, column: 4 };
    gameState.provinceResources[0] = { type: 'wood', row: 0, column: 0 };
    gameState.objectives[0] = [{ kind: 'monopolist', resourceTypes: ['gold', 'wood'],
        points: 12, completed: false }];
    gameState.missionBatches[0] = { missions: [] };
    gameState.resources[0] = { food: 5, wood: 5 };
    gameState.showResourcesToOthers = false;
    gameState.sieges = [];
    gameState.round = 1;
`, context);
const monopolyView = JSON.stringify(observe(1));
const monopolyPlan = JSON.stringify(plan(observe(1)));
assert(plan(observe(1)).some(order => order.pieceId === 'monopoly-raider' &&
    order.to.join(':') === '4:5'), 'The observed raider seeks the controlling Tower');
vm.runInContext(`
    gameState.board[4][5].contents.push({ id: 'secret-guard', player: 2, type: 'q' });
    gameState.resources[1] = { gold: 98765 };
    gameState.plans[1] = [{ pieceId: 'secret-order' }];
`, context);
assert.equal(JSON.stringify(observe(1)), monopolyView,
    'Hidden garrison, stockpile, and plans do not change the Monopolist observation');
assert.equal(JSON.stringify(plan(observe(1))), monopolyPlan,
    'Hidden garrison, stockpile, and plans do not change the Monopolist order');
console.log('Bot observation tests passed.');
