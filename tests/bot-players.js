// Run with: node tests/bot-players.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const context = vm.createContext({});
for (const name of ['constants', 'models', 'map-geometry', 'battle-rules', 'bot-players']) {
    vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context);
}
vm.runInContext('const gameState = { round: 1, eliminated: Array(PLAYERS.length).fill(false), diplomacy: [] };', context);
const bots = vm.runInContext('BotPlayers', context);

function fixture() {
    const board = Array.from({ length: 12 }, () => Array.from({ length: 12 }, () => []));
    const tower = {
        id: 'castle', player: 1, type: 'r',
        contents: [
            { id: 'tower', type: 'r', castleId: 'tower', gate: [0, 1] },
            { id: 'pawn', type: 'p' }, { id: 'horse', type: 'n' },
            { id: 'king', type: 'k' }
        ]
    };
    const rebel = { id: 'rebel', player: 0, type: 'r', contents: [
        { id: 'rebel-tower', type: 'r', castleId: 'rebel-tower', gate: [0, -1] }
    ] };
    board[1][1] = [tower];
    board[1][5] = [rebel];
    return {
        player: 1, round: 1, boardSize: 12, board,
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        provinceOwners: [1, null, null, null, ...Array(12).fill(null)],
        diplomacy: [{ players: [0, 1], status: 'war' }],
        objectives: [], missions: { missions: [] }, forceMarch: [], sieges: [],
        resources: [{ food: 5, wood: 5 }, null, null, null],
        provinceFood: Array(16).fill(null), provinceFoodOwners: Array(16).fill(null)
    };
}
{
    const state = fixture();
    state.horde = true;
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[4][4] = [{ id: 'horde-horse', player: 1, type: 'n',
        contents: [{ id: 'horse', player: 1, type: 'n' }] }];
    state.retreating = [{ contents: [{ id: 'king', player: 1, type: 'k' }] }];
    state.resources[0] = { food: 0, wood: 0, gold: 0 };
    state.resourceSites = [
        { type: 'food', province: 5, square: [4, 5], productionChance: 0 },
        { type: 'wood', province: 6, square: [4, 6], productionChance: 100 }
    ];
    const target = () => bots.plan(state).goalAssignments.find(entry => entry.unitId === 'horse');
    assert.equal(target()?.square.join(':'), '4:6',
        'A Horde seeks productive siege supplies instead of a zero-chance site');
    state.resourceSites[0].productionChance = 100;
    assert.equal(target()?.square.join(':'), '4:5',
        'Equal-yield Horde raid goals prefer the shorter route');
    state.resourceSites[1].productionUpgraded = true;
    assert.equal(target()?.square.join(':'), '4:6',
        'A Horde values doubled raid output over a nearby ordinary site');
    state.resourceSites[1].productionUpgraded = false;
    state.resources[0].food = 5;
    assert.equal(target()?.square.join(':'), '4:6',
        'A Horde prioritizes the missing siege resource over a surplus');
    state.provinceOwners[6] = 2;
    state.diplomacy[0].status = 'allied';
    assert.equal(target()?.square.join(':'), '4:5',
        'A Horde does not raid an allied province');
    state.diplomacy[0].status = 'war';
    state.retreating = [];
    assert(!target(), 'A Horde without a free King or Queen does not seek worthless raid production');
    state.retreating = [{ contents: [{ id: 'king', player: 1, type: 'k', prisonerOf: 2 }] }];
    assert(!target(), 'A captured royal cannot store raid production');
    state.retreating[0].contents[0].prisonerOf = null;
    state.horde = false;
    state.resources[0].food = 0;
    state.resourceSites[0].productionChance = 0;
    assert.equal(target()?.square.join(':'), '4:5',
        'The Horde-specific resource priorities stop after a Tower is regained');
}
{
    const state = fixture();
    state.horde = true;
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[4][4] = [{ id: 'horde-pawn', player: 1, type: 'p',
        contents: [{ id: 'pawn', player: 1, type: 'p' }] }];
    state.retreating = [{ contents: [{ id: 'queen', player: 1, type: 'q' }] }];
    state.resourceSites = [{ type: 'wood', province: 5, square: [4, 4], productionChance: 100 }];
    state.resources[0] = { food: 1, wood: 1 };
    state.board[4][5] = [{ id: 'recovery-castle', player: 2, type: 'r',
        contents: [{ id: 'recovery-tower', player: 2, type: 'r',
            castleId: 'recovery-castle', gate: [0, -1] }] }];
    assert(bots.plan(state).some(order => order.pieceId === 'horde-pawn' &&
        order.to.join(':') === '4:5'), 'A Horde can leave a raid to recover an affordable Tower');
    state.resources[0].wood = 0;
    assert(!bots.plan(state).some(order => order.pieceId === 'horde-pawn'),
        'A Horde does not leave a productive raid for an unaffordable siege');
    state.resources[0].wood = 1;
    state.missions.missions = [{ kind: 'no-siege-castle', status: 'active', square: [4, 5] }];
    assert(!bots.plan(state).some(order => order.pieceId === 'horde-pawn'),
        'Tower recovery respects no-siege missions');
    state.missions.missions = [];
    state.board[4][5][0].contents.push(...Array.from({ length: 20 }, (_, index) =>
        ({ id: `defender-${index}`, player: 2, type: 'p' })));
    assert(!bots.plan(state).some(order => order.pieceId === 'horde-pawn'),
        'A Horde does not abandon a raid to besiege a visibly overwhelming garrison');
}
{
    const state = fixture();
    state.horde = true;
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[4][4] = [{ id: 'horde-pawn', player: 1, type: 'p',
        contents: [{ id: 'pawn', player: 1, type: 'p' }] }];
    state.board[4][6] = [{ id: 'castle', player: 2, type: 'r',
        contents: [{ id: 'tower', player: 2, type: 'r', gate: [0, -1] }] }];
    state.retreating = [{ contents: [{ id: 'king', player: 1, type: 'k' }] }];
    state.resources[0] = { food: 0, wood: 0 };
    state.resourceProductionInterval = 4;
    state.resourceSites = [{ type: 'wood', province: 5, square: [6, 4], productionChance: 100 }];
    assert.equal(bots.plan(state).goalAssignments.find(entry => entry.unitId === 'pawn')
        ?.square.join(':'), '6:4',
    'A Horde gathers missing siege supplies instead of marching toward an unaffordable Tower');
}
{
    const state = fixture();
    state.horde = true;
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[4][4] = [{ id: 'horde-raider', player: 1, type: 'n',
        contents: [{ id: 'horse', player: 1, type: 'n' },
            { id: 'escort', player: 1, type: 'n' }] }];
    state.board[4][5] = [{ id: 'mission-target', player: 2, type: 'p', inspectable: true,
        contents: [{ id: 'enemy', player: 2, type: 'p' }] }];
    state.retreating = [{ contents: [{ id: 'king', player: 1, type: 'k' }] }];
    state.resourceSites = [{ type: 'wood', province: 5, square: [4, 4], productionChance: 100 }];
    state.resources[0].wood = 0;
    state.missions = { expiresRound: 1, missions: [
        { kind: 'attack-player', status: 'active', targetPlayer: 2, points: 6 }
    ] };
    assert(bots.plan(state).some(order => order.pieceId === 'horde-raider' &&
        order.to.join(':') === '4:5'), 'An urgent achievable mission can displace a Horde raid');
}
{
    const state = fixture();
    state.activePlayers = [true, true, true, false];
    state.eliminated = [false, false, false, true];
    state.board[1][2] = [{ id: 'enemy-stack', player: 2, type: 'p',
        contents: [{ id: 'enemy-pawn', player: 2, type: 'p' }] }];
    assert.equal(bots.stopSignTarget(state, [2, 3]), 2,
        'Stop Sign targets an eligible visible opponent threatening a friendly Castle');
    assert.equal(bots.stopSignTarget(state, [3]), null,
        'Stop Sign does not target an opponent that is not eligible for hostile actions');
    state.diplomacy = [{ players: [0, 1], status: 'allied' }];
    assert.equal(bots.stopSignTarget(state, [2]), null,
        'Stop Sign does not target an allied threat');
    state.diplomacy = [{ players: [0, 1], status: 'war' }];
    state.missions.missions = [{ kind: 'no-attack-player', status: 'active', targetPlayer: 2 }];
    assert.equal(bots.stopSignTarget(state, [2]), null,
        'Stop Sign respects a mission prohibiting hostile action against the opponent');
    state.missions.missions = [];
    state.board[1][2] = [];
    state.board[10][10] = [{ id: 'distant-enemy', player: 2, type: 'p',
        contents: [{ id: 'distant-pawn', player: 2, type: 'p' }] }];
    assert.equal(bots.stopSignTarget(state, [2]), null,
        'Stop Sign is saved when the opponent has no visible force near a protected asset');
}
{
    const state = fixture();
    state.activePlayers = [true, true, true, false];
    state.eliminated = [false, false, false, true];
    state.board[1][2] = [{ id: 'near-threat', player: 2, type: 'n', inspectable: true,
        contents: [{ id: 'near-knight', player: 2, type: 'n' }] }];
    state.board[8][8] = [{ id: 'distant-queen', player: 3, type: 'q', inspectable: true,
        contents: [{ id: 'far-queen', player: 3, type: 'q' }] }];
    state.board[1][3] = [{ id: 'concealed-threat', player: 2, type: 'q', inspectable: false,
        contents: [{ id: 'anonymous', player: 2, type: 'q' }] }];
    assert.equal(bots.harassTarget(state, [2, 3]), 'near-threat',
        'Harass prioritizes an inspectable hostile stack threatening a friendly Castle');
    state.missions.missions = [{ kind: 'no-attack-player', status: 'active', targetPlayer: 2 }];
    assert.equal(bots.harassTarget(state, [2, 3]), 'distant-queen',
        'Harass excludes a prohibited target and can select another eligible opponent');
    state.objectives = [{ kind: 'pacifist', attackedPlayer: false }];
    assert.equal(bots.harassTarget(state, [2, 3]), null,
        'Pacifists do not use Harass against any player');
    const castleView = fixture();
    castleView.board[1][2] = [{ id: 'enemy-castle-stack', player: 2, type: 'r',
        inspectable: true, contents: [
            { id: 'enemy-tower', player: 2, type: 'r' },
            { id: 'enemy-garrison', player: 2, type: 'p' }
        ] }];
    assert.equal(bots.harassTarget(castleView, [2]), 'enemy-castle-stack',
        'Harass can target an inspectable Castle stack when it has a combat garrison');
}
{
    const state = fixture();
    state.round = 4;
    state.retreating = [
        { id: 'pawn-retreat', reentryRound: 8, contents: [{ id: 'pawn', type: 'p' }] },
        { id: 'royal-retreat', reentryRound: 5, contents: [{ id: 'queen', type: 'q' }] },
        { id: 'due-retreat', reentryRound: 4, contents: [{ id: 'king', type: 'k' }] }
    ];
    assert.equal(bots.rallyHomeTarget(state), 'royal-retreat',
        'Rally Home prioritizes the greatest strategic value returned per round saved');
    state.missions.missions = [{ kind: 'protect-unit', status: 'active',
        targetUnit: { id: 'pawn' } }];
    assert.equal(bots.rallyHomeTarget(state), 'pawn-retreat',
        'An active named protection mission can outweigh material value for Rally Home');
    state.retreating = [{ id: 'captured-only', reentryRound: 9,
        contents: [{ id: 'prisoner', type: 'q', prisonerOf: 1 }] }];
    assert.equal(bots.rallyHomeTarget(state), 'captured-only',
        'Rally Home can return a prisoner-only retreat even though prisoners add no combat value');
}
{
    const state = fixture();
    state.activePlayers = [true, true, false, false];
    state.eliminated = [false, false, true, true];
    state.provinceCells = Array(12 * 12).fill(0);
    state.provinceOwners = [2];
    state.visibility = Array.from({ length: 12 }, () => Array(12).fill(false));
    const target = bots.watchtowerTarget(state);
    assert(target, 'Watchtower selects a legal unseen square in an active hostile province');
    const map = context.getTerritoryMap(12, undefined, 'legacy', 'same');
    const candidates = Array.from({ length: 12 }, (_, r) =>
        Array.from({ length: 12 }, (_, c) => ({
            square: [r, c],
            coverage: context.getTerritoriesInRange([r, c], 2, map).length
        }))).flat().sort((a, b) => b.coverage - a.coverage ||
            a.square[0] - b.square[0] || a.square[1] - b.square[1]);
    assert.equal(target, candidates[0].square.join(':'),
        'Watchtower chooses an unseen hostile center with maximum reveal coverage');
    state.visibility = Array.from({ length: 12 }, () => Array(12).fill(true));
    assert.equal(bots.watchtowerTarget(state), null,
        'Watchtower is retained when no hostile-province squares remain unseen');
}
{
    const state = fixture();
    state.activePlayers = [true, true, false, false];
    state.eliminated = [false, false, true, true];
    state.provinceCells = Array(12 * 12).fill(0);
    state.provinceOwners = [2];
    state.visibility = Array.from({ length: 12 }, () => Array(12).fill(true));
    state.board[4][4] = [{ id: 'enemy-gate-castle', player: 2, type: 'r',
        contents: [{ id: 'enemy-gate-tower', player: 2, type: 'r', gate: [0, 1] }] }];
    assert.equal(bots.rebelPawnTarget(state, [2]), '4:5',
        'Incite Rebellion prefers a legal hostile Castle gate square using public gate information');
    state.missions.missions = [{ kind: 'no-attack-player', status: 'active', targetPlayer: 2 }];
    assert.equal(bots.rebelPawnTarget(state, [2]), null,
        'Incite Rebellion is withheld against a player prohibited by an active mission');
}
{
    const state = fixture();
    const evaluate = (goal, steps = 1, attackOdds = null, commitments = 0, first = [4, 4]) =>
        bots.scoreGoal(state, goal, steps, attackOdds, [], commitments, first);
    for (const points of [0, 2, 4, 8, 12, 16]) {
        const missionScore = evaluate({ weight: 30,
            mission: { kind: 'attack-player', status: 'active', points } });
        const objectiveScore = evaluate({ weight: 30, objective: { points } });
        assert.equal(missionScore, objectiveScore,
            `Mission and objective rewards of ${points} points use the same score scale`);
    }
    for (const kind of ['attack-player', 'attack-unit', 'capture-unit', 'raid']) {
        const mission = { kind, status: 'active', triggered: true };
        assert.equal(evaluate({ weight: 40, mission }), 0,
            `An already-triggered ${kind} gives no movement reward`);
    }
    assert(evaluate({ weight: 40, mission: { kind: 'attack-player', status: 'active' } }) > 0,
        'An untriggered attack mission still has movement value');
    assert(evaluate({ weight: 40, mission: { kind: 'hold-prisoner', status: 'active',
        triggered: true } }) > 0, 'Continuing missions are not mistaken for one-time events');
    for (const kind of ['return-unit', 'enter-enemy-province']) {
        const mission = { kind, status: 'active', points: 10 };
        state.round = 10;
        state.missions = { expiresRound: 11, missions: [mission] };
        assert(evaluate({ weight: 45, mission }, 2) > 0,
            `${kind} remains feasible when arrival is on the refresh round`);
        assert.equal(evaluate({ weight: 45, mission }, 3), 0,
            `An expiring ${kind} cannot score when even its optimistic route arrives too late`);
        state.missions.missions.push({ kind: 'stay-still', status: 'active' });
        assert(evaluate({ weight: 45, mission }, 3) > 0,
            `A ${kind} that carries over can still be pursued`);
    }
    state.round = 1;
    state.missions = { missions: [] };
    const lowValue = { weight: 30, objective: { points: 2 } };
    const highValue = { weight: 30, objective: { points: 10 } };
    assert(evaluate(highValue) > evaluate(lowValue),
        'Goal value reflects permanent objective points');
    const expansionist = { kind: 'expansionist', points: 8, completed: false };
    const expansionGoal = { weight: 30, objective: expansionist };
    state.activePlayers = [true, true, true, false];
    state.eliminated = [false, false, false, true];
    state.provinceOwners = [1, 1, 1, 2, 2, 2, 3];
    const tiedLead = evaluate(expansionGoal);
    state.provinceOwners = [1, 1, 2, 2, 2, 3];
    const oneBehind = evaluate(expansionGoal);
    state.provinceOwners = [1, 2, 2, 2, 2, 3];
    const distantDeficit = evaluate(expansionGoal);
    state.provinceOwners = [1, 1, 1, 1, 2, 2, 3];
    const soleLead = evaluate(expansionGoal);
    assert(tiedLead > oneBehind && oneBehind > distantDeficit && tiedLead > soleLead,
        'Expansionist castle goals respond to public standings and prioritize a tie-break lead');
    state.provinceOwners = [1, null, null, null, ...Array(12).fill(null)];
    state.activePlayers = undefined;
    state.eliminated = [false, false, false, false];
    assert(evaluate({ weight: 30 }, 1) > evaluate({ weight: 30 }, 4),
        'Shorter feasible routes are preferred over distant equivalents');
    assert(evaluate({ weight: 30 }, 1, null, 0) > evaluate({ weight: 30 }, 1, null, 1),
        'A goal already assigned to another army gets a soft coordination penalty');
    assert(evaluate({ weight: 30 }, 1, 0.9) > evaluate({ weight: 30 }, 1, 0.2),
        'Plans favor better known battle odds');
    const neighbor = Array.from(vm.runInContext(
        'getTerritoryNeighbors(1, 1, getTerritoryMap(12, undefined, "legacy", "same"))',
        context))[0];
    const visibleEnemy = { piece: { id: 'nearby-enemy', player: 2, type: 'p',
        contents: [{ id: 'nearby-unit', type: 'p' }] }, square: Array.from(neighbor) };
    assert(evaluate({ weight: 30 }, 1, null, 0, [1, 1]) >
        bots.scoreGoal(state, { weight: 30 }, 1, null, [visibleEnemy], 0, [1, 1]),
        'Visible hostile units make exposed routes less attractive');
    const castle = state.board[1][1][0];
    const defensiveLocations = [
        { piece: castle, square: [1, 1] },
        { piece: visibleEnemy.piece, square: Array.from(neighbor) }
    ];
    const defensiveGoal = { weight: 48, square: [1, 1] };
    const unvaluedDefense = bots.scoreGoal(state, defensiveGoal, 1, null,
        defensiveLocations, 0, [1, 1]);
    state.objectives = [
        { kind: 'defendor', points: 12, castleLost: false },
        { kind: 'capital-loss-penalty', castleId: 'tower', points: -6, completed: false }
    ];
    const protectedCastle = bots.scoreGoal(state, defensiveGoal, 1, null,
        defensiveLocations, 0, [1, 1]);
    assert(protectedCastle > unvaluedDefense,
        'Visible threats to castles with Defendor or capital-loss stakes gain defensive priority');
    const valuedProtection = bots.scoreGoal(state, { ...defensiveGoal, weight: 15 }, 1,
        null, defensiveLocations, 0, [1, 1]);
    const weakReward = bots.scoreGoal(state, { weight: 18 }, 1, null, [], 0, [4, 4]);
    assert(valuedProtection > weakReward,
        'Visible protection backed by objective and penalty value beats a weak short-term reward');
    state.objectives = [
        { kind: 'clean-dynasty', points: 8, royalUnits: [{ id: 'king', type: 'k' }] },
        { kind: 'royal-death-penalty', points: -6, unitIds: ['king'], completed: false }
    ];
    const protectedDynasty = bots.scoreGoal(state, defensiveGoal, 1, null,
        defensiveLocations, 0, [1, 1]);
    assert(protectedDynasty > unvaluedDefense,
        'Visible threats to a castle holding a scored Royal gain defensive priority');
    state.objectives = [
        { kind: 'lose', castleId: 'tower', points: 10, completed: false }
    ];
    const intentionalLoss = bots.scoreGoal(state, defensiveGoal, 1, null,
        defensiveLocations, 0, [1, 1]);
    assert(intentionalLoss < unvaluedDefense,
        'An active intentional-loss objective tempers the urge to defend that castle');
    state.objectives = [];
    const pawnArmy = { id: 'army', player: 1, type: 'p',
        contents: [{ id: 'army-pawn', type: 'p' }] };
    const royalArmy = { ...pawnArmy, contents: [{ id: 'army-king', type: 'k' }] };
    const threat = count => ({ piece: { id: `threat-${count}`, player: 2, type: 'p',
        contents: Array.from({ length: count }, (_, index) =>
            ({ id: `threat-${count}-${index}`, type: 'p' })) }, square: Array.from(neighbor) });
    const goal = { weight: 30 };
    const safeScore = bots.scoreGoal(state, goal, 1, null, [], 0, [1, 1], pawnArmy);
    const weakThreatScore = bots.scoreGoal(state, goal, 1, null, [threat(1)], 0,
        [1, 1], pawnArmy);
    const strongThreatScore = bots.scoreGoal(state, goal, 1, null, [threat(5)], 0,
        [1, 1], pawnArmy);
    const royalThreatScore = bots.scoreGoal(state, goal, 1, null, [threat(1)], 0,
        [1, 1], royalArmy);
    const unknownThreat = threat(1);
    unknownThreat.piece.inspectable = false;
    const unknownThreatScore = bots.scoreGoal(state, goal, 1, null,
        [unknownThreat], 0, [1, 1], pawnArmy);
    assert(safeScore > weakThreatScore && weakThreatScore > strongThreatScore,
        'Visible threats are weighted by their estimated strength, not only their count');
    assert(weakThreatScore > royalThreatScore,
        'Threats weigh more heavily when moving a royal stack');
    assert(weakThreatScore > unknownThreatScore,
        'Uninspectable threats add a conservative uncertainty margin without revealing their composition');
    state.objectives = [{ kind: 'army', points: 12 }];
    const powerfulThreatScore = bots.scoreGoal(state, goal, 1, null,
        [threat(1)], 0, [1, 1], pawnArmy);
    assert(powerfulThreatScore < weakThreatScore,
        'Powerful makes an otherwise ordinary army more cautious around visible threats');
    state.objectives = [];

    const mission = { kind: 'hold-nearby', status: 'active', points: 5, required: 4, streak: 0,
        square: [4, 6] };
    state.missions = { expiresRound: 3, missions: [mission] };
    state.round = 2;
    const expiring = evaluate({ weight: 30, mission }, 2);
    state.missions.expiresRound = 10;
    const carryover = evaluate({ weight: 30, mission }, 2);
    assert(carryover > expiring, 'A mission that cannot finish before removal loses priority');
    assert.equal(expiring, 0, 'An infeasible last named hold has no goal value');
    mission.streak = 3;
    const progress = evaluate({ weight: 30, mission }, 1);
    mission.streak = 0;
    assert(progress > evaluate({ weight: 30, mission }, 1),
        'Existing mission progress increases the value of completing it');

    state.round = 1;
    state.missions.expiresRound = 3;
    mission.streak = 3;
    const interruptedHold = evaluate({ weight: 30, mission }, 2);
    const immediateHold = evaluate({ weight: 30, mission }, 1);
    mission.streak = 0;
    assert.equal(interruptedHold, evaluate({ weight: 30, mission }, 2),
        'A multi-round trip cannot rely on a consecutive hold streak');
    assert(immediateHold > evaluate({ weight: 30, mission }, 1),
        'An immediate return can maintain a streak through the next progress check');
    mission.kind = 'hold-province';
    state.provinceCells = Array(144).fill(0);
    mission.province = 1;
    mission.streak = 3;
    const interruptedProvince = evaluate({ weight: 30, mission }, 2);
    mission.streak = 0;
    assert.equal(interruptedProvince, evaluate({ weight: 30, mission }, 2),
        'Province-hold streaks are also lost when the unit travels multiple rounds');
    mission.province = 0;
    mission.streak = 3;
    const retainedProvince = evaluate({ weight: 30, mission }, 2);
    mission.streak = 0;
    assert(retainedProvince > evaluate({ weight: 30, mission }, 2),
        'Moving within the held province preserves its streak');
    state.missions.expiresRound = 2;
    mission.streak = 3;
    assert(evaluate({ weight: 30, mission }, 3) > 0,
        'The first step into a target province can maintain a streak even if the chosen square is farther');
    mission.province = 1;
    assert.equal(evaluate({ weight: 30, mission }, 3), 0,
        'An interrupted province hold cannot use its old streak to meet expiry');
    state.missions.missions.push({ kind: 'fallback', status: 'active' });
    assert(evaluate({ weight: 30, mission }, 3) > 0,
        'The same interrupted hold remains a goal when it carries over');
    state.missions.missions.pop();
    state.missions.expiresRound = 3;
    mission.kind = 'raid-count';
    mission.targetPlayer = 2;
    mission.province = 0;
    mission.resourceType = 'wood';
    state.provinceOwners[0] = 2;
    state.resourceSites = [{ province: 0, type: 'wood', square: [...mission.square] }];
    mission.streak = 0;
    mission.turns = 3;
    const accumulatedRaid = evaluate({ weight: 30, mission }, 2);
    mission.turns = 0;
    assert(accumulatedRaid > evaluate({ weight: 30, mission }, 2),
        'Nonconsecutive raid turns remain credited while travelling');
    mission.turns = 0;
    assert.equal(evaluate({ weight: 30, mission }, 2), 0,
        'A last raid that cannot score all remaining turns after travel has no goal value');
    state.missions.missions.push({ kind: 'fallback', status: 'active' });
    assert(evaluate({ weight: 30, mission }, 2) > 0,
        'The same raid remains viable when it carries over at refresh');
    const garrison = { kind: 'hold-unit-group-castle', status: 'active', required: 3, streak: 2 };
    state.missions = { expiresRound: 4, missions: [garrison] };
    state.round = 1;
    assert(evaluate({ weight: 30, mission: garrison }, 2) > 0,
        'An interrupted garrison can still be pursued when the full hold fits');
    assert.equal(evaluate({ weight: 30, mission: garrison }, 3), 0,
        'Route length and the reset streak make an expiring garrison infeasible');
    assert(evaluate({ weight: 30, mission: garrison }, 1) > 0,
        'A garrison arriving this round can maintain its streak');

    state.visibility = Array.from({ length: 12 }, () => Array(12).fill(true));
    const visible = evaluate({ weight: 30 }, 1, null, 0, [4, 4]);
    state.visibility[4][4] = false;
    assert(visible > evaluate({ weight: 30 }, 1, null, 0, [4, 4]),
        'Unknown route steps are treated as less certain without revealing their contents');
}
{
    const state = fixture();
    state.board[1][1] = [{ id: 'traveller', player: 1, type: 'n',
        contents: [{ id: 'horse', type: 'n' }] }];
    state.board[1][5] = [];
    state.round = 11;
    const hold = { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'horse' },
        square: [1, 3], required: 4, streak: 3, points: 6 };
    state.missions = { expiresRound: 12, missions: [hold] };
    assert(!bots.plan(state).some(order => order.pieceId === 'traveller'),
        'A lone interrupted hold that cannot finish does not send its unit on a futile trip');
    hold.square = [1, 2];
    assert(bots.plan(state).some(order => order.pieceId === 'traveller'),
        'An immediate arrival can preserve the hold streak and score at expiry');
    hold.square = [1, 3];
    state.missions.missions.push({ kind: 'fallback', status: 'active' });
    assert(bots.plan(state).some(order => order.pieceId === 'traveller'),
        'An interrupted hold can still be pursued when it carries over');
}
{
    const state = fixture();
    state.board = Array.from({ length: 12 }, () =>
        Array.from({ length: 12 }, () => []));
    state.board[5][5] = [{ id: 'a-mission-army', player: 1, type: 'n', contents: [
        { id: 'mission-runner', type: 'n' }, { id: 'mission-pawn', type: 'p' }
    ] }];
    state.board[5][7] = [{ id: 'z-flexible-army', player: 1, type: 'n', contents: [
        { id: 'flexible-horse', type: 'n' }, { id: 'flexible-pawn', type: 'p' }
    ] }];
    state.board[5][6] = [{ id: 'shared-castle', player: 0, type: 'r', contents: [
        { id: 'shared-tower', type: 'r', castleId: 'shared-tower', gate: [0, -1] }
    ] }];
    state.missions.missions = [{
        kind: 'hold-nearby', status: 'active',
        targetUnit: { id: 'mission-runner' }, square: [5, 0], points: 2, required: 1
    }];
    const plan = bots.plan(state);
    const assignments = plan.goalAssignments;
    assert(assignments.some(assignment => assignment.pieceId === 'z-flexible-army' &&
        assignment.square.join(':') === '5:6'),
    'Goal allocation gives a flexible army its only viable shared castle target');
    assert(assignments.some(assignment => assignment.unitId === 'mission-runner' &&
        assignment.assignmentKey === 'mission:0'),
    'Goal allocation preserves a constrained unit for its named mission');
}
{
    const state = fixture();
    state.activePlayers = [true, true, true, false];
    state.eliminated = [false, false, false, true];
    state.scores = [0, 3, 5, 0];
    state.provinceFood = [2, 5, 2, 1, ...Array(12).fill(null)];
    state.provinceFoodOwners = [1, 2, 2, 3, ...Array(12).fill(null)];
    state.provinceOwners = [...state.provinceFoodOwners];
    assert.equal(bots.sabotageTarget(state), 3, 'Sabotage chooses the most vulnerable hostile province');
    assert.equal(bots.mayUseHostileAction(state, 2), true);
    state.diplomacy.push({ players: [0, 2], status: 'allied' });
    assert.equal(bots.sabotageTarget(state), 2, 'Sabotage avoids allied provinces');
    state.missions.missions = [{ kind: 'raid-count', status: 'active', targetPlayer: 2, province: 2 }];
    assert.equal(bots.sabotageTarget(state), 1, 'Sabotage avoids triggering rebellion against a raid target');
    state.provinceFood[1] = 2;
    state.missions.missions.push({ kind: 'capture-castle', status: 'active',
        targetPlayer: 2, square: [0, 3] });
    assert.equal(bots.sabotageTarget(state), null,
        'Sabotage is saved when every target would undermine an active mission');
    state.missions.missions = [];
    state.provinceOwners[2] = null;
    assert.equal(bots.sabotageTarget(state), 1, 'Stale food ownership is not a valid sabotage target');
    state.objectives = [{ kind: 'pacifist', attackedPlayer: false }];
    assert.equal(bots.sabotageTarget(state), null,
        'Pacifists do not sabotage another player through a special action');
    assert.equal(bots.mayUseHostileAction(state, 2), false);
    state.objectives = [];
    state.missions.missions = [{ kind: 'no-attack-player', status: 'active', targetPlayer: 2 }];
    assert.equal(bots.mayUseHostileAction(state, 2), false,
        'A no-attack mission also suppresses hostile special actions against its target');
    state.diplomacy = [];
    state.missions.missions = [{ kind: 'avoid-player', status: 'active', targetPlayer: 2 }];
    assert.equal(bots.sabotageTarget(state), 3,
        'Avoid-player suppresses sabotage against its target but permits an unrelated opponent');
    assert.equal(bots.mayUseHostileAction(state, 2), false);
}
{
    const state = fixture();
    state.board = Array.from({ length: 12 }, () =>
        Array.from({ length: 12 }, () => []));
    state.activePlayers = [true, true, false, false];
    state.eliminated = [false, false, true, true];
    state.visibility = Array.from({ length: 12 }, () => Array(12).fill(true));
    state.board[5][5] = [{ id: 'strong-attack', player: 1, type: 'n', contents: [
        { id: 'strong-horse-1', type: 'n' }, { id: 'strong-horse-2', type: 'n' },
        { id: 'strong-horse-3', type: 'n' }
    ] }];
    state.board[6][5] = [{ id: 'reserve-attack', player: 1, type: 'n',
        contents: [{ id: 'reserve-horse', type: 'n' }, { id: 'reserve-horse-2', type: 'n' }] }];
    state.board[5][8] = [{ id: 'visible-target', player: 2, type: 'p', inspectable: true,
        contents: [{ id: 'visible-target-unit', type: 'p' }] }];
    state.missions.missions = [{ kind: 'attack-player', status: 'active',
        targetPlayer: 2, points: 8 }];
    const strongContents = state.board[5][5][0].contents;
    state.board[5][5][0].contents = strongContents.slice(0, 2);
    const marginalPlan = bots.plan(state);
    const marginalAssignments = marginalPlan.goalAssignments.filter(assignment =>
        assignment.square.join(':') === '5:8');
    assert(marginalAssignments.some(assignment => assignment.pieceId === 'strong-attack') &&
        marginalAssignments.some(assignment => assignment.pieceId === 'reserve-attack'),
    'A legal but marginal immediate attack keeps a second stack available for uncertain outcomes');
    state.board[5][5][0].contents = strongContents;
    const plan = bots.plan(state);
    const targetAssignments = plan.goalAssignments.filter(assignment =>
        assignment.square.join(':') === '5:8');
    assert(targetAssignments.some(assignment => assignment.pieceId === 'strong-attack') &&
        targetAssignments.some(assignment => assignment.pieceId === 'reserve-attack'),
    'A future attack assignment does not assume the target will wait for it');
    state.board[5][8][0].contents = Array.from({ length: 8 }, (_, index) =>
        ({ id: `target-unit-${index}`, type: 'n' }));
    const reinforcedPlan = bots.plan(state);
    const reinforcedAssignments = reinforcedPlan.goalAssignments.filter(assignment =>
        assignment.square.join(':') === '5:8');
    assert(reinforcedAssignments.some(assignment => assignment.pieceId === 'strong-attack') &&
        reinforcedAssignments.some(assignment => assignment.pieceId === 'reserve-attack'),
    'A visible target that remains unfavorable retains a second stack assignment for reinforcement');
    state.board[5][8][0].inspectable = false;
    state.board[5][8][0].contents = [{ id: 'concealed-target-unit', type: '?' }];
    const concealedPlan = bots.plan(state);
    assert(concealedPlan.goalAssignments.some(assignment =>
        assignment.pieceId === 'strong-attack' && assignment.square.join(':') === '5:8') &&
        concealedPlan.goalAssignments.some(assignment =>
            assignment.pieceId === 'reserve-attack' && assignment.square.join(':') === '5:8'),
    'An uninspectable target is not treated as a known sufficient attack or used to suppress reinforcement');
    state.board[5][8][0].inspectable = true;
    state.board[5][8][0].contents = [{ id: 'visible-target-unit', type: 'p' }];
    state.board[5][7] = state.board[6][5];
    state.board[6][5] = [];
    const immediatePlan = bots.plan(state);
    assert(immediatePlan.some(order => order.pieceId === 'reserve-attack' &&
        order.to.join(':') === '5:8'),
    'A distant assignment cannot suppress a different stack that can attack immediately');

    state.board[6][5] = state.board[5][7];
    state.board[5][7] = state.board[5][5];
    state.board[5][5] = [];
    const directPlan = bots.plan(state);
    assert(directPlan.some(order => order.pieceId === 'strong-attack' &&
        order.to.join(':') === '5:8') &&
        !directPlan.goalAssignments.some(assignment =>
            assignment.pieceId === 'reserve-attack' && assignment.square.join(':') === '5:8'),
    'A strong immediate attack can release another stack from a redundant pursuit');
    state.missions.missions.push({ kind: 'hold-nearby', status: 'active',
        targetUnit: { id: 'reserve-horse' }, square: [5, 8], required: 2, points: 12 });
    const namedPlan = bots.plan(state);
    assert(namedPlan.goalAssignments.some(assignment =>
        assignment.unitId === 'reserve-horse' && assignment.assignmentKey === 'mission:1'),
    'An attack by another stack does not satisfy or suppress a named-unit positioning mission');
}
const view = fixture();
{
    const state = fixture();
    state.visibility = Array.from({ length: 12 }, () => Array(12).fill(true));
    const castle = state.board[1][1][0];
    castle.contents.push({ id: 'guard', type: 'n' }, { id: 'guard2', type: 'n' });
    const attacker = { id: 'attacker', player: 2, type: 'p', inspectable: true,
        contents: [{ id: 'attacking-pawn', type: 'p' }] };
    state.board[1][2] = [attacker];
    state.sieges = [{ id: 'defence', towerSquare: [1, 1], towerTimer: 1,
        attackers: [{ pieceId: 'attacker', player: 2, sourceSquare: [1, 2], timer: 0 }] }];
    assert(bots.plan(state).some(order => order.sallyOut),
        'A visible, inspected siege can be met by a stronger garrison');
    attacker.inspectable = false;
    assert(!bots.plan(state).some(order => order.sallyOut),
        'An uninspected siege stack cannot be assessed from anonymous unit counts');
    attacker.inspectable = true;
    state.biomes[1][2] = 'forest';
    assert(!bots.plan(state).some(order => order.sallyOut),
        'A forest entrance without an adjacent Bishop can conceal additional attackers');
    castle.contents.push({ id: 'bishop', type: 'b' });
    assert(bots.plan(state).some(order => order.sallyOut),
        'An adjacent Bishop reveals a forest entrance');
    state.visibility[1][2] = false;
    assert(!bots.plan(state).some(order => order.sallyOut), 'A fogged entrance is not complete');
    state.visibility[1][2] = true;
    const king = castle.contents.find(unit => unit.type === 'k');
    castle.contents = castle.contents.filter(unit => unit.type !== 'k');
    state.objectives = [{ kind: 'lose', castleId: 'tower', points: 10, completed: false }];
    assert(!bots.plan(state).some(order => order.sallyOut),
        'A profitable loss objective lets a ready siege continue instead of sallying');
    state.objectives.push({ kind: 'capital-loss-penalty', castleId: 'tower',
        points: -6, completed: false });
    assert(!bots.plan(state).some(order => order.sallyOut),
        'The loss objective can outweigh the matching capital penalty');
    state.objectives[0].points = 5;
    assert(bots.plan(state).some(order => order.sallyOut),
        'The bot defends the capital when the loss penalty outweighs the objective');
    state.objectives = [{ kind: 'lose', castleId: 'tower', points: 10, completed: false },
        { kind: 'defendor', points: 12, castleLost: false }];
    assert(bots.plan(state).some(order => order.sallyOut),
        'The bot preserves a higher-value Defendor objective over a castle loss');
    state.objectives = [{ kind: 'lose', castleId: 'tower', points: 10, completed: false },
        { kind: 'conquer', castleId: 'tower', points: 12, completed: true }];
    assert(bots.plan(state).some(order => order.sallyOut),
        'The bot preserves a higher-value Conquer objective over a castle loss');
    state.objectives = [{ kind: 'lose', castleId: 'tower', points: 10, completed: false }];
    state.missions.missions = [{ kind: 'protect-castle', status: 'active',
        castleId: 'tower', points: 12 }];
    assert(bots.plan(state).some(order => order.sallyOut),
        'The bot preserves a higher-value protect-castle mission over a castle loss');
    state.missions.missions = [];
    castle.contents.push(king);
    assert(bots.plan(state).some(order => order.sallyOut),
        'A Royal takes precedence over a profitable castle-loss objective');
}
{
    const state = fixture();
    state.board = Array.from({ length: 12 }, () =>
        Array.from({ length: 12 }, () => []));
    state.resourceSites = [];
    const square = [5, 5];
    const map = vm.runInContext(
        'getTerritoryMap(12, undefined, "legacy", "same")', context);
    const province = map.provinceCells[square[0] * 12 + square[1]];
    state.provinceOwners = Array(16).fill(null);
    state.provinceOwners[province] = 1;
    state.resourceSites = [{ province, type: 'gold', square }];
    const neighbors = Array.from(vm.runInContext(
        'getTerritoryNeighbors(5, 5, getTerritoryMap(12, undefined, "legacy", "same"))',
        context), next => Array.from(next));
    state.board[neighbors[0][0]][neighbors[0][1]] = [{ id: 'resource-threat', player: 2, type: 'p',
        contents: Array.from({ length: 5 }, (_, index) => ({ id: `resource-attacker-${index}`, type: 'p' })) }];
    state.board[neighbors[1][0]][neighbors[1][1]] = [{ id: 'resource-guard', player: 1, type: 'n',
        contents: [{ id: 'resource-guard-unit', type: 'n' }] }];
    state.missions.missions = [{ kind: 'protect-resource', status: 'active',
        province, resourceType: 'gold', square, targetPlayer: 1 }];
    const validPlan = bots.plan(state);
    assert(validPlan.goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'A visible threat to the matching owned resource site activates its protection mission');
    state.resourceSites = [];
    const staleSitePlan = bots.plan(state);
    assert(!staleSitePlan.goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'A stale resource coordinate is not defended as the mission target');
    state.resourceSites = [{ province, type: 'gold', square }];
    state.provinceOwners[province] = 2;
    const lostProvincePlan = bots.plan(state);
    assert(!lostProvincePlan.goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'A resource protection mission stops directing orders after its province is lost');
}
{
    const state = fixture();
    state.board[1][5] = [];
    state.board[1][1][0].contents = [
        { id: 'tower', type: 'r', castleId: 'tower', gate: [0, 1] },
        { id: 'guard', type: 'p' }, { id: 'king', type: 'k' },
        ...Array.from({ length: 4 }, (_, index) => ({ id: `sortie-${index}`, type: 'n' }))
    ];
    state.board[1][3] = [{ id: 'food-raider', player: 2, type: 'p', inspectable: true,
        contents: [{ id: 'raiding-pawn', type: 'p' }] }];
    const province = vm.runInContext(
        'getTerritoryMap(12, undefined, "legacy", "same").provinceCells[1 * 12 + 3]', context);
    state.provinceOwners[province] = 1;
    state.provinceFoodOwners[province] = 1;
    state.provinceFood[province] = 1;
    state.resources[0].food = 0;
    state.resourceSites = [{ province, type: 'food', square: [1, 3] }];
    state.objectives = [{ kind: 'capital-loss-penalty', castleId: 'tower', points: -6 }];
    const sortie = () => bots.plan(state).find(order => order.sourcePieceId === 'castle');
    let order = sortie();
    assert(order && order.to[0] === 1 && order.to[1] === 2 &&
        order.unitIds.includes('sortie-0') && !order.unitIds.includes('guard') &&
        !order.unitIds.includes('king'),
    'A threatened capital sends a relief force through its gate while retaining its garrison');
    state.round = 2;
    order = sortie();
    assert(order && order.unitIds.every(id => id.startsWith('sortie-')),
        'A resting Pawn stays behind while Horses can respond on an even round');
    state.round = 1;
    state.board[1][3][0].contents = Array.from({ length: 8 }, (_, index) =>
        ({ id: `strong-raider-${index}`, type: 'p' }));
    assert(!sortie(), 'A sortie does not leave the capital exposed to a stronger raider');
    state.board[1][3][0].contents = [{ id: 'raiding-pawn', type: 'p' }];
    state.missions.missions = [{ kind: 'no-attack-player', status: 'active', targetPlayer: 2 }];
    assert(!sortie(), 'A sortie does not violate a no-attack mission');
    state.missions.missions = [];
    state.diplomacy[0].status = 'allied';
    assert(!sortie(), 'Allied occupants do not raid or trigger a defensive sortie');
    state.diplomacy[0].status = 'war';
    state.board[1][3] = [];
    assert(!sortie(), 'A concealed or absent raider does not produce a defensive sortie');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[4][4] = [{ id: 'field-army', player: 1, type: 'n',
        contents: Array.from({ length: 4 }, (_, index) => ({ id: `field-${index}`, type: 'n' })) }];
    state.board[4][5] = [{ id: 'enemy-raider', player: 2, type: 'p', inspectable: true,
        contents: [{ id: 'enemy-pawn', type: 'p' }] }];
    state.provinceCells = Array(12 * 12).fill(0);
    state.provinceCells[4 * 12 + 4] = 1;
    state.provinceOwners = [1, 2, ...Array(14).fill(null)];
    state.provinceFoodOwners[0] = 1;
    state.provinceFood[0] = 1;
    state.resources[0] = { food: 0, wood: 0 };
    state.resourceSites = [
        { province: 0, type: 'food', square: [4, 5] },
        { province: 1, type: 'wood', square: [4, 4] }
    ];
    const attacksRaider = () => bots.plan(state).some(order =>
        order.pieceId === 'field-army' && order.to[0] === 4 && order.to[1] === 5);
    assert(attacksRaider(), 'A field army leaves its own raid to retake a threatened food site');
    state.board[4][5][0].contents = [{ id: 'enemy-bishop', type: 'b' }];
    assert(!attacksRaider(), 'An inspected non-raiding unit is not treated as a resource raider');
    state.board[4][5][0].inspectable = false;
    assert(attacksRaider(), 'An uninspectable hostile occupant is treated as a possible raider');
}
{
    const state = fixture();
    state.board = Array.from({ length: 12 }, () =>
        Array.from({ length: 12 }, () => []));
    state.activePlayers = [true, true, true, false];
    state.eliminated = [false, false, false, true];
    state.diplomacy = [{ players: [0, 2], status: 'allied' }];
    state.visibility = Array.from({ length: 12 }, () => Array(12).fill(true));
    state.board[5][5] = [{ id: 'independent-attacker', player: 1, type: 'p',
        contents: [{ id: 'independent-pawn', type: 'p' }] }];
    state.board[5][6] = [{ id: 'independent-target', player: 2, type: 'p', inspectable: true,
        contents: Array.from({ length: 6 }, (_, index) =>
            ({ id: `target-pawn-${index}`, type: 'p' })) }];
    state.board[4][5] = [{ id: 'potential-ally', player: 3, type: 'n',
        contents: Array.from({ length: 16 }, (_, index) =>
            ({ id: `ally-horse-${index}`, type: 'n' })) }];
    state.missions.missions = [{ kind: 'attack-player', status: 'active',
        targetPlayer: 2, points: 16 }];
    assert(!bots.plan(state).some(order => order.pieceId === 'independent-attacker' &&
        order.to[0] === 5 && order.to[1] === 6),
    'An adjacent allied force is not assumed to join an unfavorable simultaneous attack');
    state.board[5][5][0].contents.push(...Array.from({ length: 20 }, (_, index) =>
        ({ id: `own-reinforcement-${index}`, type: 'p' })));
    assert(bots.plan(state).some(order => order.pieceId === 'independent-attacker' &&
        order.to[0] === 5 && order.to[1] === 6),
    'The bot attacks once its own observed force is sufficient without relying on an ally');
}
{
    const state = fixture();
    state.board = Array.from({ length: 12 }, () =>
        Array.from({ length: 12 }, () => []));
    const map = vm.runInContext(
        'getTerritoryMap(12, undefined, "legacy", "same")', context);
    const provinceAt = ([r, c]) => map.provinceCells[r * 12 + c];
    let entry, enemySquare, source;
    for (let r = 0; r < 12 && !entry; r++) for (let c = 0; c < 12 && !entry; c++) {
        const square = [r, c];
        if (provinceAt(square) !== 0) continue;
        const neighbors = Array.from(vm.runInContext(
            `getTerritoryNeighbors(${r}, ${c}, getTerritoryMap(12, undefined, "legacy", "same"))`,
            context), next => Array.from(next));
        const opponentEntry = neighbors.find(next => provinceAt(next) === 1);
        const friendlySource = neighbors.find(next => provinceAt(next) === 0);
        if (opponentEntry && friendlySource) {
            entry = square;
            enemySquare = opponentEntry;
            source = friendlySource;
        }
    }
    assert(entry && enemySquare && source, 'The map fixture has an accessible province boundary');
    state.provinceOwners = Array(16).fill(null);
    state.provinceOwners[0] = 1;
    state.provinceOwners[1] = 2;
    state.activePlayers = [true, true, true, false];
    state.eliminated = [false, false, false, true];
    state.board[source[0]][source[1]] = [{ id: 'border-guard', player: 1, type: 'n',
        contents: Array.from({ length: 4 }, (_, index) => ({ id: `border-horse-${index}`, type: 'n' })) }];
    state.board[enemySquare[0]][enemySquare[1]] = [{ id: 'border-threat', player: 2, type: 'p',
        inspectable: true, contents: [{ id: 'border-pawn', type: 'p' }] }];
    state.missions.missions = [{ kind: 'keep-enemies-out', status: 'active', required: 12, streak: 0 }];
    const guarded = bots.plan(state);
    assert(guarded.goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0') &&
        guarded.some(order => order.pieceId === 'border-guard' &&
            order.to[0] === entry[0] && order.to[1] === entry[1]),
    'A reachable border is guarded when a visible active opponent can legally enter');
    state.board[enemySquare[0]][enemySquare[1]] = [];
    assert(!bots.plan(state).goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'An unthreatened border does not attract unnecessary defenders');
    state.board[entry[0]][entry[1]] = [{ id: 'intruder', player: 2, type: 'p',
        inspectable: true, contents: [{ id: 'intruder-pawn', type: 'p' }] }];
    const invaded = bots.plan(state);
    assert(invaded.goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'An opponent already occupying bot territory is treated as an intruder to remove');
    state.missions.missions[0].status = 'completed';
    assert(!bots.plan(state).goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'Completed keep-enemies-out missions do not keep diverting units');
}
{
    const state = fixture();
    state.activePlayers = [true, true, true, false];
    state.eliminated = [false, false, false, true];
    state.diplomacy = [{ players: [0, 2], status: 'allied' }];
    state.provinceCells = Array(12 * 12).fill(0);
    state.provinceOwners = [1, 3, ...Array(14).fill(null)];
    const source = [5, 5];
    const target = Array.from(vm.runInContext(
        `getTerritoryNeighbors(${source[0]}, ${source[1]}, getTerritoryMap(12, undefined, "legacy", "same"))`,
        context), square => Array.from(square))[0];
    assert(target, 'The map fixture has an adjacent relief target');
    state.provinceCells[target[0] * 12 + target[1]] = 1;
    state.board[source[0]][source[1]] = [{ id: 'allied-relief-army', player: 1, type: 'n',
        contents: Array.from({ length: 4 }, (_, index) => ({ id: `relief-horse-${index}`, type: 'n' })) }];
    state.board[target[0]][target[1]] = [{ id: 'ally-invader', player: 2, type: 'p',
        inspectable: true, contents: [{ id: 'invader-pawn', type: 'p' }] }];
    const reliefKey = `square:${target[0]}:${target[1]}`;
    assert(bots.plan(state).goalAssignments.some(assignment =>
        assignment.assignmentKey === reliefKey),
    'A bot assigns an army to attack a visible hostile force occupying an ally-owned province');
    state.diplomacy[0].status = 'war';
    assert(!bots.plan(state).goalAssignments.some(assignment =>
        assignment.assignmentKey === reliefKey),
    'A bot does not defend a province whose owner is no longer an ally');
    state.diplomacy[0].status = 'allied';
    state.missions.missions = [{ kind: 'no-attack-player', status: 'active', targetPlayer: 2 }];
    assert(!bots.plan(state).goalAssignments.some(assignment =>
        assignment.assignmentKey === reliefKey),
    'An active no-attack mission prevents an allied relief attack');
    state.missions.missions = [];
    state.board[target[0]][target[1]] = [];
    assert(!bots.plan(state).goalAssignments.some(assignment =>
        assignment.assignmentKey === reliefKey),
    'An absent visible invader does not attract an allied relief army');
}
{
    const state = fixture();
    state.builderProgress = { castles: [], resources: [] };
    state.objectives = [{ kind: 'builder', points: 5 }];
    state.provinceCells = Array(12 * 12).fill(0);
    state.board[2][2] = [{ id: 'builder-castle-2', player: 1, type: 'r',
        contents: [{ id: 'builder-tower-2', type: 'r', castleId: 'builder-castle-2' }] }];
    state.board[3][3] = [{ id: 'builder-castle-3', player: 1, type: 'r',
        contents: [{ id: 'builder-tower-3', type: 'r', castleId: 'builder-castle-3' }] }];
    state.provinceResources = [[
        { type: 'food', productionUpgraded: false },
        { type: 'wood', productionUpgraded: false },
        { type: 'gold', productionUpgraded: false }
    ]];
    state.resources[0] = { food: 20, wood: 20, stone: 20, gold: 20 };
    assert(bots.purchasePriority(state, 'castle', 'tower') >
        bots.purchasePriority(state, 'pawn-spear', 'castle:tower'), 'Builder progress beats routine recruitment');
    state.objectives = [];
    assert(bots.purchasePriority(state, 'resource', '0:0') >
        bots.purchasePriority(state, 'pawn-spear', 'castle:tower'), 'Production is valued without Builder');
    state.board[1][2] = [{ id: 'enemy', player: 2, type: 'n',
        contents: [{ id: 'enemy-unit', type: 'n' }] }];
    assert(bots.purchasePriority(state, 'pawn-spear', 'castle:tower') >
        bots.purchasePriority(state, 'resource', '0:0'), 'Threatened castles prioritize reinforcements');
    state.provinceResources = [[
        { type: 'wood', productionChance: 20 }, { type: 'gold', productionChance: 100 }
    ]];
    assert(bots.purchasePriority(state, 'resource', '0:1') >
        bots.purchasePriority(state, 'resource', '0:0'), 'Production upgrades favor higher-yield sites');
    state.provinceResources[0][0].productionChance = 100;
    state.resources[0].wood = 0;
    state.resources[0].gold = 5;
    assert(bots.purchasePriority(state, 'resource', '0:0') >
        bots.purchasePriority(state, 'resource', '0:1'),
    'Equal-yield upgrades favor a scarce resource');
    state.resources[0].wood = 5;
    assert.equal(bots.purchasePriority(state, 'resource', '0:0'),
        bots.purchasePriority(state, 'resource', '0:1'),
        'The shortage bonus disappears when stocks recover');
    const frequentProduction = bots.purchasePriority(state, 'resource', '0:1');
    state.resourceProductionInterval = 4;
    assert(bots.purchasePriority(state, 'resource', '0:1') < frequentProduction,
        'Production upgrades lose value when resource checks take longer to arrive');
    state.resourceProductionInterval = 1;
    state.resources[0] = { food: 20, wood: 20, stone: 20, gold: 20 };
    const affordableUpgrade = bots.purchasePriority(state, 'resource', '0:1',
        { food: 1, wood: 1 });
    const costlyUpgrade = bots.purchasePriority(state, 'resource', '0:1',
        { food: 2, wood: 2, stone: 2, gold: 1 });
    assert(affordableUpgrade > costlyUpgrade,
        'Competing purchases are discounted by their cost relative to available stock');
    const ordinary = bots.purchasePriority(state, 'castle', 'tower');
    state.objectives = [{ kind: 'capital-loss-penalty', castleId: 'tower', completed: false }];
    assert(bots.purchasePriority(state, 'castle', 'tower') > ordinary,
        'Bots place extra value on reinforcing a threatened capital');
}
{
    const state = fixture();
    state.provinceCells = Array(12 * 12).fill(0);
    state.provinceOwners = [1, 2, ...Array(14).fill(null)];
    state.board[2][2] = [{ id: 'builder-castle-2', player: 1, type: 'r',
        contents: [{ id: 'builder-tower-2', type: 'r', castleId: 'builder-castle-2',
            castleUpgradeLevel: 0 }] }];
    state.board[3][3] = [{ id: 'builder-castle-3', player: 1, type: 'r',
        contents: [{ id: 'builder-tower-3', type: 'r', castleId: 'builder-castle-3',
            castleUpgradeLevel: 0 }] }];
    state.board[4][4] = [{ id: 'maxed-castle', player: 1, type: 'r',
        contents: [{ id: 'maxed-tower', type: 'r', castleId: 'maxed-castle',
            castleUpgradeLevel: 2 }] }];
    state.provinceCells[5 * 12 + 5] = 1;
    state.board[5][5] = [{ id: 'hostile-province-castle', player: 1, type: 'r',
        contents: [{ id: 'hostile-province-tower', type: 'r',
            castleId: 'hostile-province-castle', castleUpgradeLevel: 0 }] }];
    state.provinceResources = [[
        { type: 'food', productionUpgraded: false },
        { type: 'wood', productionUpgraded: false },
        { type: 'gold', productionUpgraded: true }
    ], { type: 'stone', productionUpgraded: false }];
    state.builderProgress = { castles: ['tower'], resources: ['0:0'] };
    state.objectives = [{ kind: 'builder', points: 8, completed: false }];
    state.resources[0] = { food: 5, wood: 5, stone: 5, gold: 5 };
    state.victoryPoints = 24;
    state.scores = [0, 0, 0, 0];
    state.activePlayers = [true, true, false, false];
    state.eliminated = [false, false, true, true];
    const plan = bots.builderConstructionPlan(state);
    assert.deepEqual(Array.from(plan.castleTargets).sort(),
        ['builder-tower-2', 'builder-tower-3'],
        'Builder eligibility excludes credited, max-level, and non-owned-province Castles');
    assert.deepEqual(Array.from(plan.resourceTargets), ['0:1'],
        'Builder eligibility excludes credited, upgraded, and non-owned sites');
    assert.equal(plan.canComplete, false,
        'Construction is not valued when the currently eligible distinct targets cannot finish Builder');

    state.provinceResources[0].push({ type: 'stone', productionUpgraded: false });
    const feasible = bots.builderConstructionPlan(state);
    assert(feasible.canComplete && feasible.actionsRemaining === 4,
        'Builder completion accounts for all remaining Castle and resource upgrades');
    const castleCost = { stone: 3, food: 1, wood: 2, gold: 1 };
    const siteCost = { stone: 2, wood: 2, food: 2, gold: 1 };
    const castleBonus = bots.builderConstructionBonus(state, 'castle', 'builder-tower-2', castleCost);
    const siteBonus = bots.builderConstructionBonus(state, 'resource', '0:1', siteCost);
    assert(castleBonus > 0 && siteBonus > 0,
        'Eligible uncredited construction receives Builder value when completion remains feasible');
    assert.equal(bots.builderConstructionBonus(state, 'castle', 'tower', castleCost), 0,
        'An already credited Castle receives no additional Builder value');
    assert.equal(bots.builderConstructionBonus(state, 'castle', 'maxed-castle', castleCost), 0,
        'An ineligible Castle receives no Builder value');
    assert.equal(bots.builderConstructionBonus(state, 'resource', '0:0', siteCost), 0,
        'An already credited resource site receives no additional Builder value');
    assert(castleBonus > bots.builderConstructionBonus(state, 'castle', 'builder-tower-2',
        { stone: 30, food: 10, wood: 20, gold: 10 }),
    'Construction utility accounts for the cost burden relative to the bot stockpile');
    state.resources[0] = { food: 1, wood: 5, stone: 5, gold: 5 };
    assert(bots.builderConstructionBonus(state, 'castle', 'builder-tower-2', castleCost) >
        bots.builderConstructionBonus(state, 'resource', '0:1', siteCost),
    'The Castle and resource-site price schedules are weighed against available stock');

    state.scores = [16, 20, 0, 0];
    const closeToEnd = bots.builderConstructionPlan(state);
    assert(closeToEnd.tooLateForMultiRoundBuild,
        'A public score within one Builder award of victory defers a multi-round build');
    assert.equal(bots.builderConstructionBonus(state, 'castle', 'builder-tower-2', castleCost), 0,
        'Multi-round Builder investment is skipped when public score timing makes completion unlikely');
    state.objectives = [
        { kind: 'richest', points: 2 },
        { kind: 'builder', points: 8, completed: false }
    ];
    assert.equal(bots.purchaseAllowed(state, { gold: 1 }, 'castle', {}, 'builder-tower-2'), false,
        'An infeasible near-end Builder target cannot justify spending the Richest reserve');
    state.objectives = [{ kind: 'builder', points: 8, completed: false }];
    state.builderProgress = { castles: ['tower', 'builder-castle-2', 'builder-castle-3'],
        resources: ['0:0', '0:1', '0:3'] };
    state.provinceResources[0][3].productionUpgraded = true;
    const lastAction = bots.builderConstructionPlan(state);
    assert.equal(lastAction.actionsRemaining, 0,
        'Completed construction requirements leave no further Builder work');

    state.builderProgress = { castles: ['tower', 'builder-castle-2'],
        resources: ['0:0', '0:1', '0:3'] };
    const finalCastle = bots.builderConstructionPlan(state);
    assert.equal(finalCastle.actionsRemaining, 1);
    assert(bots.builderConstructionBonus(state, 'castle', 'builder-tower-3', castleCost) > 0,
        'A final upgrade can still score Builder immediately near the public victory threshold');

    state.resources[0] = { food: 3, wood: 2, stone: 3, gold: 1 };
    assert.equal(bots.purchaseAllowed(state, castleCost, 'castle', { food: 1, wood: 1 }), false,
        'Food and Wood reserved for existing plans remain unavailable for construction');
    state.resources[0] = { food: 4, wood: 4, stone: 4, gold: 2 };
    assert.equal(bots.purchaseAllowed(state, castleCost, 'castle'), true,
        'Affordable construction passes the bot heuristic and remains subject to host validation');
}
{
    const state = fixture();
    state.objectives = [{ kind: 'army', points: 8, completed: false }];
    state.activePlayers = [true, true, false, false];
    state.eliminated = [false, false, true, true];
    state.scores = [10, 10, 0, 0];
    const tied = bots.purchasePriority(state, 'pawn-spear', 'castle:tower');
    state.scores = [12, 10, 0, 0];
    state.objectives[0].completed = true;
    const leading = bots.purchasePriority(state, 'pawn-spear', 'castle:tower');
    state.scores = [8, 10, 0, 0];
    state.objectives[0].completed = false;
    const trailing = bots.purchasePriority(state, 'pawn-spear', 'castle:tower');
    assert(trailing > tied && tied > leading,
        'Powerful recruitment urgency rises when publicly trailing and tapers after a scored lead while publicly ahead');

    state.scores = [10, 10, 0, 0];
    state.objectives[0].completed = false;
    const ordinaryStrength = bots.armyRecruitmentValue(state, 'pawn-spear');
    state.board[3][3] = [{ id: 'visible-opponent', player: 2, type: 'p',
        contents: Array.from({ length: 10 }, (_, index) => ({ id: `opp-${index}`, type: 'p' })) }];
    assert.equal(bots.armyRecruitmentValue(state, 'pawn-spear'), ordinaryStrength,
        'Partial visible opponent strength does not stand in for unavailable public army standings');

    state.board[3][3] = [];
    state.retreating = [{ contents: [{ id: 'returning-horse', player: 1, type: 'n' }] }];
    assert(bots.armyRecruitmentValue(state, 'pawn-spear') < ordinaryStrength,
        'The objective counts the bot’s observed retreating combat units when valuing another recruit');
    state.retreating = [];
    state.board[3][4] = [{ id: 'reinforcement-stack', player: 1, type: 'b',
        contents: Array.from({ length: 8 }, (_, index) => ({ id: `own-bishop-${index}`, player: 1, type: 'b' })) }];
    assert(bots.armyRecruitmentValue(state, 'pawn-spear') < ordinaryStrength,
        'The objective values marginal recruits less when the bot already observes a larger combat force');
    state.board[3][4] = [{ id: 'pawn-limit', player: 1, type: 'p',
        contents: Array.from({ length: 6 }, (_, index) => ({ id: `own-pawn-${index}`, player: 1, type: 'p' })) }];
    assert.equal(bots.armyRecruitmentValue(state, 'pawn-spear'), 0,
        'A recruit at the observed legal Pawn limit has no strategic value');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[5][5] = [{ id: 'mission-army', player: 1, type: 'n', contents: [
        { id: 'mission-horse', type: 'n' }, { id: 'escort', type: 'n' },
        { id: 'escort-2', type: 'n' }
    ] }];
    state.board[5][6] = [{ id: 'mission-enemy', player: 2, type: 'p',
        contents: [{ id: 'enemy-unit', type: 'p' }] }];
    const attack = { kind: 'attack-player', status: 'active', targetPlayer: 2 };
    state.missions.missions = [attack, { kind: 'hold-nearby', status: 'active',
        targetUnit: { id: 'mission-horse' }, square: [1, 5], required: 1 }];
    assert.deepEqual(Array.from(bots.plan(state).find(order => order.pieceId === 'mission-army').to),
        [5, 6], 'An unsatisfied nearby attack is pursued');
    attack.triggered = true;
    assert.notDeepEqual(Array.from(bots.plan(state).find(order => order.pieceId === 'mission-army').to),
        [5, 6], 'After the attack is recorded the army pursues its remaining mission');
}
{
    const state = fixture();
    state.board = Array.from({ length: 12 }, () => Array.from({ length: 12 }, () => []));
    const origin = [5, 5];
    const neighbors = Array.from(vm.runInContext(
        'getTerritoryNeighbors(5, 5, getTerritoryMap(12, undefined, "legacy", "same"))',
        context), square => Array.from(square));
    const targetSquare = neighbors[0], unrelatedSquare = neighbors[1];
    state.board[origin[0]][origin[1]] = [{ id: 'named-hunter', player: 1, type: 'p',
        contents: Array.from({ length: 5 }, (_, i) => ({ id: `hunter-${i}`, type: 'p' })) }];
    state.board[targetSquare[0]][targetSquare[1]] = [{ id: 'named-target', player: 2, type: 'p',
        contents: [{ id: 'named-target-unit', type: 'p' }] }];
    state.board[unrelatedSquare[0]][unrelatedSquare[1]] = [{ id: 'unrelated-target', player: 3, type: 'p',
        contents: [{ id: 'unrelated-target-unit', type: 'p' }] }];
    state.activePlayers = [true, true, true, false];
    state.eliminated = [false, false, false, true];
    const mission = { kind: 'attack-player', status: 'active', targetPlayer: 2, points: 3 };
    state.missions.missions = [mission];
    assert.deepEqual(Array.from(bots.plan(state).find(order =>
        order.pieceId === 'named-hunter').to), targetSquare,
    'An attack-player mission pursues only its named opponent');

    mission.triggered = true;
    assert(!bots.plan(state).some(order => order.pieceId === 'named-hunter'),
        'A completed attack-player event no longer directs movement');
    mission.triggered = false;
    state.diplomacy.push({ players: [0, 1], status: 'allied' });
    assert(!bots.plan(state).some(order => order.pieceId === 'named-hunter'),
        'An attack-player mission is stale once its target becomes an ally');
    state.diplomacy = [];
    state.eliminated[1] = true;
    assert(!bots.plan(state).some(order => order.pieceId === 'named-hunter'),
        'An attack-player mission stops pursuing an eliminated target');
    state.eliminated[1] = false;
    state.missions.missions.push({
        kind: 'no-attack-player', status: 'active', targetPlayer: 2
    });
    assert(!bots.plan(state).some(order => order.pieceId === 'named-hunter'),
        'A target prohibited by an active no-attack mission is not pursued');
    state.board[targetSquare[0]][targetSquare[1]] = [];
    state.board[0][0] = [{ id: 'distant-target', player: 2, type: 'p',
        contents: [{ id: 'distant-target-unit', type: 'p' }] }];
    const unrelatedAttack = { kind: 'attack-player', status: 'active', targetPlayer: 3, points: 3 };
    state.missions.missions = [unrelatedAttack];
    const unrelatedOrder = bots.plan(state).find(order => order.pieceId === 'named-hunter');
    state.missions.missions = [
        { kind: 'avoid-player', status: 'active', targetPlayer: 2 }, unrelatedAttack
    ];
    const permittedOrder = bots.plan(state).find(order => order.pieceId === 'named-hunter');
    assert(unrelatedOrder && permittedOrder);
    assert.deepEqual(Array.from(permittedOrder.to), Array.from(unrelatedOrder.to),
    'Avoid-player blocks its named opponent without blocking a legal unrelated target');
}
{
    const state = fixture();
    state.board = Array.from({ length: 12 }, () =>
        Array.from({ length: 12 }, () => []));
    const source = [5, 5];
    const target = Array.from(vm.runInContext(
        'getTerritoryNeighbors(5, 5, getTerritoryMap(12, undefined, "legacy", "same"))',
        context), square => Array.from(square))[0];
    state.board[source[0]][source[1]] = [{ id: 'uncertain-hunter', player: 1, type: 'p',
        contents: [{ id: 'hunter-1', type: 'p' }, { id: 'hunter-2', type: 'p' },
            { id: 'hunter-3', type: 'p' }] }];
    const defender = { id: 'uncertain-defender', player: 2, type: 'p',
        inspectable: true, contents: [{ id: 'defender-unit', type: 'p' },
            { id: 'defender-escort', type: 'p' }] };
    state.board[target[0]][target[1]] = [defender];
    state.missions.missions = [{ kind: 'attack-player', status: 'active', targetPlayer: 2 }];
    assert(bots.plan(state).some(order => order.pieceId === 'uncertain-hunter'),
        'A modest advantage permits an attack against a known defender');
    state.biomes[target[0]][target[1]] = 'river';
    assert(!bots.plan(state).some(order => order.pieceId === 'uncertain-hunter' &&
        order.to[0] === target[0] && order.to[1] === target[1]),
    'River combat remains an even-odds estimate');
    state.biomes[target[0]][target[1]] = 'plains';
    defender.inspectable = false;
    assert(!bots.plan(state).some(order => order.pieceId === 'uncertain-hunter' &&
        order.to[0] === target[0] && order.to[1] === target[1]),
        'Unknown defender composition makes a marginal attack too uncertain');
}
{
    const state = fixture();
    state.board = Array.from({ length: 12 }, () =>
        Array.from({ length: 12 }, () => []));
    const origin = [5, 5];
    const target = Array.from(vm.runInContext(
        'getTerritoryNeighbors(5, 5, getTerritoryMap(12, undefined, "legacy", "same"))',
        context), square => Array.from(square))[0];
    const gate = [origin[0] - target[0], origin[1] - target[1]];
    state.board[origin[0]][origin[1]] = [{ id: 'castle-hunter', player: 1, type: 'p',
        contents: Array.from({ length: 4 }, (_, index) => ({ id: `hunter-pawn-${index}`, type: 'p' })) }];
    const tower = { id: 'hostile-castle', player: 2, type: 'r',
        contents: [{ id: 'hostile-tower', type: 'r', castleId: 'hostile-castle', gate }] };
    state.board[target[0]][target[1]] = [tower];
    state.visibility = Array.from({ length: 12 }, () => Array(12).fill(true));
    state.activePlayers = [true, true, true, false];
    state.eliminated = [false, false, false, true];
    state.missions.missions = [{ kind: 'capture-castle', status: 'active',
        targetPlayer: 2, castleId: 'hostile-castle', square: target }];
    assert(bots.plan(state).goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'A visible hostile castle with the named ID remains a capture goal');
    tower.player = 1;
    assert(!bots.plan(state).goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'A captured castle stops attracting redundant attackers');
    tower.player = 2;
    state.diplomacy = [{ players: [0, 1], status: 'allied' }];
    assert(!bots.plan(state).goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'A castle mission stops when its named opponent becomes an ally');
    state.diplomacy = [{ players: [0, 1], status: 'war' }];
    state.board[target[0]][target[1]] = [];
    state.visibility[target[0]][target[1]] = false;
    assert(bots.plan(state).goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'A fogged castle target is pursued only at its recorded mission location');
}
{
    const state = fixture();
    const candidate = (player, count) => ({
        player, pieceId: `side-${player}`,
        contents: Array.from({ length: count }, (_, i) => ({
            id: `${player}-${i}`, player, type: 'p'
        }))
    });
    const battle = (ownCount, enemyCount, ownType = 'p') => {
        const own = candidate(1, ownCount);
        const enemy = candidate(2, enemyCount);
        if (ownType !== 'p') own.contents[0].type = ownType;
        state.board[3][3] = [{ ...own, id: own.pieceId, type: 'p', inspectable: true }];
        state.board[3][4] = [{ ...enemy, id: enemy.pieceId, type: 'p', inspectable: true }];
        state.biomes[3][4] = 'forest';
        return { targetSquare: [3, 4], candidates: [
            { ...own, to: [3, 4] },
            { ...enemy, to: [3, 4], isStationary: true }
        ] };
    };
    const closeBattle = battle(2, 2);
    assert(bots.useBattleCard(state, closeBattle), 'A ward is useful in a close battle');
    assert(bots.useBattleCard(state, closeBattle, 'inspiring-speech'),
        'Inspiring Speech is useful in a close battle');
    const overwhelming = battle(8, 1);
    assert(!bots.useBattleCard(state, overwhelming),
        'A ward is saved when odds are already capped despite proportional size advantage');
    assert(!bots.useBattleCard(state, overwhelming, 'inspiring-speech'),
        'Inspiring Speech is saved when odds are already capped despite proportional size advantage');
    const protectedBattle = battle(2, 4, 'k');
    assert(bots.useBattleCard(state, protectedBattle), 'A ward can protect a royal in an unfavorable battle');
    state.biomes[3][4] = 'plains';
    assert(!bots.useBattleCard(state, closeBattle), 'A spent terrain bonus cannot justify another card');

    state.board[3][4][0].inspectable = false;
    state.board[3][4][0].contents = [{ id: 'unknown:enemy', player: 2, type: '?' }];
    state.biomes[3][4] = 'hill';
    const concealedBattle = battle(2, 1);
    state.board[3][4][0].inspectable = false;
    state.board[3][4][0].contents = [{ id: 'unknown:enemy', player: 2, type: '?' }];
    const hiddenResult = bots.useBattleCard(state, concealedBattle);
    concealedBattle.candidates[1].contents = Array.from({ length: 8 }, (_, index) => ({
        id: `secret-${index}`, player: 2, type: 'q'
    }));
    concealedBattle.candidates[1].terrainBonus = 0;
    assert.equal(bots.useBattleCard(state, concealedBattle), hiddenResult,
        'Battle-card choices are invariant to hidden enemy composition and hill-defense state');

    const concealedNoBonus = battle(2, 1, 'k');
    state.board[3][4][0].inspectable = false;
    state.board[3][4][0].contents = [{ id: 'unknown:enemy', player: 2, type: '?' }];
    state.biomes[3][4] = 'plains';
    assert(!bots.useBattleCard(state, concealedNoBonus, 'ambush-ward'),
        'Concealment cannot justify spending a ward when there is no terrain bonus to remove');
    state.biomes[3][4] = 'forest';
    assert(bots.useBattleCard(state, concealedNoBonus, 'ambush-ward'),
        'A ward can still protect a royal when it meaningfully changes estimated concealed-battle odds');

    const concealedCapped = battle(8, 1);
    state.board[3][4][0].inspectable = false;
    state.board[3][4][0].contents = [{ id: 'unknown:enemy', player: 2, type: '?' }];
    assert(!bots.useBattleCard(state, concealedCapped, 'inspiring-speech'),
        'Concealment cannot justify Inspiring Speech when estimated odds are already capped');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[4][4] = [{ id: 'traveller', player: 1, type: 'n',
        contents: [{ id: 'traveller-unit', type: 'n' }] }];
    const near = { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'traveller-unit' },
        square: [4, 5], required: 1, points: 1 };
    const far = { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'traveller-unit' },
        square: [5, 4], required: 4, points: 6 };
    state.missions = { expiresRound: 2, missions: [near, far] };
    assert.deepEqual(Array.from(bots.plan(state)[0].to), [4, 5],
        'An achievable goal beats a higher-value mission that will be discarded before completion');
    state.missions.missions = [far, near];
    assert.deepEqual(Array.from(bots.plan(state)[0].to), [5, 4],
        'A mission that carries over retains its long-term value at refresh');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[4][4] = [{ id: 'traveller', player: 1, type: 'n',
        contents: [{ id: 'traveller-unit', type: 'n' }] }];
    const near = { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'traveller-unit' },
        square: [5, 4], required: 1, streak: 0, points: 2 };
    const far = { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'traveller-unit' },
        square: [4, 6], required: 4, streak: 3, points: 6 };
    state.missions = { expiresRound: 3, missions: [near, far] };
    assert.deepEqual(Array.from(bots.plan(state)[0].to), [5, 4],
        'A reachable mission beats an expiring hold whose old streak would be interrupted');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    const origin = [4, 4];
    const neighbors = Array.from(vm.runInContext(
        'getTerritoryNeighbors(4, 4, getTerritoryMap(12, undefined, "legacy", "same"))',
        context), square => Array.from(square))
        .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const first = neighbors[0], second = neighbors[neighbors.length - 1];
    state.board[origin[0]][origin[1]] = [{ id: 'attacker', player: 1, type: 'p',
        contents: Array.from({ length: 4 }, (_, i) => ({ id: `attacker-${i}`, type: 'p' })) }];
    state.board[first[0]][first[1]] = [{ id: 'strong-target', player: 2, type: 'p',
        contents: [{ id: 'strong-1', type: 'p' }, { id: 'strong-2', type: 'p' }] }];
    state.board[second[0]][second[1]] = [{ id: 'weak-target', player: 2, type: 'p',
        contents: [{ id: 'weak-1', type: 'p' }] }];
    state.missions.missions = [{ kind: 'attack-player', status: 'active', targetPlayer: 2, points: 3 }];
    const order = bots.plan(state).find(entry => entry.pieceId === 'attacker');
    assert.deepEqual(Array.from(order.to), second,
        'Bots choose the better-odds attack over an equally valuable attack encountered first');
}
{
    const state = fixture();
    state.board = Array.from({ length: 12 }, () => Array.from({ length: 12 }, () => []));
    const origin = [4, 4];
    const target = Array.from(vm.runInContext(
        'getTerritoryNeighbors(4, 4, getTerritoryMap(12, undefined, "legacy", "same"))',
        context))[0];
    state.board[origin[0]][origin[1]] = [{ id: 'attacker', player: 1, type: 'p',
        contents: [{ id: 'experienced-pawn', type: 'p', experience: 1 }] }];
    state.board[target[0]][target[1]] = [{ id: 'target', player: 2, type: 'p',
        contents: [{ id: 'target-pawn', type: 'p' }] }];
    state.missions.missions = [{ kind: 'attack-player', status: 'active', targetPlayer: 2, points: 3 }];
    const ordinaryAttack = bots.plan(state).find(order => order.pieceId === 'attacker');
    assert.deepEqual(Array.from(ordinaryAttack.to), Array.from(target),
        'Without Powerful, a minimally favorable mission attack remains acceptable');
    state.objectives = [{ kind: 'army', points: 12, completed: false }];
    assert(!bots.plan(state).some(order => order.pieceId === 'attacker' &&
        order.to[0] === target[0] && order.to[1] === target[1]),
        'A high-value Powerful objective makes the bot avoid a marginal voluntary battle');
}
{
    const state = fixture();
    state.board = Array.from({ length: 12 }, () => Array.from({ length: 12 }, () => []));
    state.round = 1;
    state.objectives = [];
    const firstArmySquare = [4, 4], secondArmySquare = [4, 6];
    const firstNeighbors = Array.from(vm.runInContext(
        'getTerritoryNeighbors(4, 4, getTerritoryMap(12, undefined, "legacy", "same"))',
        context), square => Array.from(square));
    const secondNeighbors = Array.from(vm.runInContext(
        'getTerritoryNeighbors(4, 6, getTerritoryMap(12, undefined, "legacy", "same"))',
        context), square => Array.from(square));
    const armies = [firstArmySquare, secondArmySquare];
    const isArmySquare = square => armies.some(army =>
        army[0] === square[0] && army[1] === square[1]);
    const firstTarget = firstNeighbors.find(square => !isArmySquare(square));
    const secondTarget = secondNeighbors.find(square =>
        !isArmySquare(square) &&
        !firstNeighbors.some(neighbor => neighbor[0] === square[0] && neighbor[1] === square[1]));
    assert(secondTarget, 'Fixture has a distinct nearby target for each army');
    const addPiece = (square, piece) => { state.board[square[0]][square[1]] = [piece]; };
    addPiece(firstArmySquare, { id: 'army-a', player: 1, type: 'p',
        contents: Array.from({ length: 3 }, (_, i) => ({ id: `army-a-${i}`, type: 'p' })) });
    addPiece(secondArmySquare, { id: 'army-b', player: 1, type: 'p',
        contents: Array.from({ length: 3 }, (_, i) => ({ id: `army-b-${i}`, type: 'p' })) });
    addPiece(firstTarget, { id: 'enemy-a', player: 2, type: 'p',
        contents: [{ id: 'enemy-unit-a', type: 'p' }] });
    addPiece(secondTarget, { id: 'enemy-b', player: 2, type: 'p',
        contents: [{ id: 'enemy-unit-b', type: 'p' }] });
    state.missions.missions = [
        { kind: 'attack-unit', status: 'active', targetUnit: { id: 'enemy-unit-a' }, points: 3 },
        { kind: 'attack-unit', status: 'active', targetUnit: { id: 'enemy-unit-b' }, points: 3 }
    ];
    const orders = bots.plan(state);
    const attacks = orders.filter(order => ['army-a', 'army-b'].includes(order.pieceId));
    assert.equal(attacks.length, 2, 'Both armies can contribute a movement order');
    const destinations = attacks.map(order => Array.from(order.to))
        .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const expectedTargets = [firstTarget, secondTarget]
        .map(square => Array.from(square)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    assert.equal(JSON.stringify(destinations), JSON.stringify(expectedTargets),
        'The armies split across the two viable mission targets instead of doubling up');

    state.missions.missions = [];
    const tower = (square, entrance, id) => ({
        id, player: 2, type: 'r', contents: [{
            id: `${id}-unit`, type: 'r', castleId: id,
            gate: [entrance[0] - square[0], entrance[1] - square[1]]
        }]
    });
    addPiece(firstTarget, tower(firstTarget, firstArmySquare, 'castle-a'));
    addPiece(secondTarget, tower(secondTarget, secondArmySquare, 'castle-b'));
    const genericOrders = bots.plan(state).filter(order => ['army-a', 'army-b'].includes(order.pieceId));
    assert.equal(genericOrders.length, 2, 'Generic castle goals remain available without missions');
    assert.deepEqual(Array.from(genericOrders.find(order => order.pieceId === 'army-a').to), firstTarget);
    assert.deepEqual(Array.from(genericOrders.find(order => order.pieceId === 'army-b').to), secondTarget);
}
{
    const state = fixture();
    state.board = Array.from({ length: 12 }, () => Array.from({ length: 12 }, () => []));
    state.board[4][4] = [{ id: 'castle-seeker', player: 1, type: 'p',
        contents: [{ id: 'castle-seeker-pawn', type: 'p' }] }];
    state.board[4][3] = [{ id: 'lower-player-castle', player: 3, type: 'r',
        contents: [{ id: 'lower-player-tower', type: 'r', castleId: 'lower-player',
            gate: [0, 1] }] }];
    state.board[4][5] = [{ id: 'objective-castle', player: 2, type: 'r',
        contents: [{ id: 'objective-tower', type: 'r', castleId: 'objective',
            gate: [0, -1] }] }];
    const selectedCastle = () => bots.plan(state).find(order =>
        order.pieceId === 'castle-seeker')?.to.join(':');
    assert.equal(selectedCastle(), '4:3',
        'Equal ordinary castle goals use the stable destination tie-break');
    state.objectives = [{ kind: 'homewrecker', targetPlayer: 2, points: 10, completed: true }];
    assert.equal(selectedCastle(), '4:3',
        'A completed Homewrecker no longer boosts a generic castle goal');
    state.objectives[0].completed = false;
    assert.equal(selectedCastle(), '4:5',
        'An active Homewrecker intentionally prioritizes its target player castle');
}
let plan = bots.plan(view);
assert.equal(plan.length, 1);
assert.equal(plan[0].isUnmerge, true);
assert.deepEqual(Array.from(plan[0].to), [1, 2]);
assert.deepEqual(Array.from(plan[0].unitIds), ['pawn', 'horse']);
assert(!plan[0].unitIds.includes('king'), 'Bots keep their King in the castle');

view.immobilized = true;
assert.equal(bots.plan(view).length, 0, 'Immobilized bots do not queue invalid movement');
view.immobilized = false;
view.round = 2;
view.missions.missions = [{ kind: 'hold-province', status: 'active',
    targetUnit: { id: 'horse' }, province: 5 }];
plan = bots.plan(view);
assert.deepEqual(Array.from(plan[0].unitIds), ['horse'], 'Pawns rest on even rounds');

view.round = 1;
view.missions.missions = [{ kind: 'hold-unit-group-castle', status: 'active',
    castleId: 'tower', targetTypes: ['p', 'n'] }];
assert.equal(bots.plan(view).length, 0, 'A garrison stays for its castle-holding mission');

view.missions.missions = [{ kind: 'stay-still', status: 'active', targetUnit: { id: 'horse' } }];
plan = bots.plan(view);
assert(plan.every(order => !order.unitIds?.includes('horse')),
    'A stay-still unit remains in the castle while other units can leave');

const mobile = { id: 'mobile', player: 1, type: 'p', contents: [{ id: 'pawn2', type: 'p' }] };
view.board[2][2] = [mobile];
view.round = 2;
view.missions.missions = [{ kind: 'hold-province', status: 'active',
    targetUnit: { id: 'pawn2' }, province: 5 }];
assert.equal(bots.forceMarchTarget(view, ['mobile']), 'mobile',
    'Force March is used when it enables a useful planned move');
assert.equal(view.forceMarch.length, 0, 'Testing a Force March does not mutate the observation');
view.missions.missions[0].province = 0;
assert.equal(bots.forceMarchTarget(view, ['mobile']), null,
    'Force March is saved when the target needs to hold its position');
view.round = 1;
view.missions.missions = [{ kind: 'hold-province', status: 'active',
    targetUnit: { id: 'pawn2' }, province: 0 }];
assert(!bots.plan(view).some(order => order.pieceId === 'mobile'),
    'A unit remains in a province while completing its hold mission');
view.missions.missions = [{ kind: 'raid-count', status: 'active',
    square: [2, 2], province: 0, targetPlayer: 2, resourceType: 'wood' }];
view.provinceOwners[0] = 2;
view.resourceSites = [{ province: 0, type: 'wood', square: [2, 2] }];
assert(!bots.plan(view).some(order => order.pieceId === 'mobile'),
    'A raiding unit stays on the mission resource site');
view.provinceOwners[0] = 1;

view.missions.missions = [{ kind: 'kill-unit', status: 'active', targetUnit: { id: 'enemy' } }];
assert.equal(bots.captureFate(view, { id: 'enemy' }), 'execute');
assert.equal(bots.captureFate(view, { id: 'other' }), 'keep');
view.missions.missions = [];
view.objectives = [{ kind: 'bounty', points: 8, completed: false }];
assert.equal(bots.captureFate(view, {
    id: 'enemy-king', type: 'k', player: 1, originalPlayer: 2, prisonerSinceRound: 1
}), 'keep', 'Bounty preserves a newly captured enemy royal to pursue its hold objective');
assert.equal(bots.captureFate(view, {
    id: 'enemy-pawn', type: 'p', player: 1, originalPlayer: 2
}), 'keep', 'Bounty does not change choices for non-royal captures');
view.objectives = [{ kind: 'bounty', points: 8, completed: true }];
view.objectives.push({ kind: 'executioner', points: 4 });
assert.equal(bots.captureFate(view, {
    id: 'enemy-king', type: 'k', player: 1, originalPlayer: 2
}), 'execute', 'A completed Bounty no longer obstructs Executioner progress');
view.objectives = [];
view.missions.missions = [{ kind: 'capture-castle', status: 'active', targetPlayer: 2 }];
assert.equal(bots.wantsAlliance(view, 2), false);
assert.equal(bots.wantsAlliance(view, 3), true);
{
    const state = fixture();
    const royal = { id: 'bounty-royal', type: 'q', player: 2 };
    const kill = { kind: 'kill-unit', status: 'active', targetPlayer: 2,
        targetUnit: { id: royal.id }, points: 3 };
    state.objectives = [{ kind: 'bounty', points: 2, completed: false }];
    state.missions = { expiresRound: 3, missions: [kill] };
    assert.equal(bots.captureFate(state, royal), 'execute',
        'An expiring kill can outweigh a lower-value Bounty');
    state.objectives[0].points = 4;
    assert.equal(bots.captureFate(state, royal), 'keep',
        'A higher-value Bounty can preserve the new captive');
    state.objectives[0].points = 2;
    state.missions.expiresRound = 10;
    assert.equal(bots.captureFate(state, royal), 'keep',
        'A Bounty preserves the captive when the kill mission can wait');
    state.missions.expiresRound = 9;
    assert.equal(bots.captureFate(state, royal), 'execute',
        'An expiring kill can outweigh Bounty when both cannot be earned');
    state.missions.missions.push({ kind: 'fallback', status: 'active' });
    assert.equal(bots.captureFate(state, royal), 'keep',
        'A carryover kill also preserves the Bounty captive');

    state.missions = { expiresRound: 3, missions: [kill] };
    state.board[1][1][0].contents.push({ ...royal, player: 1, originalPlayer: 2,
        prisonerOf: 1, prisonerSinceRound: 0 });
    assert(bots.plan(state).some(order => order.unitId === royal.id &&
        order.prisonerAction === 'execute'),
    'An expiring kill can outweigh Bounty for an existing captive');
    state.round = 8;
    state.missions.expiresRound = 9;
    assert(!bots.plan(state).some(order => order.unitId === royal.id && order.prisonerAction),
        'A nearly completed Bounty can score before the kill expires');
    state.missions.expiresRound = 8;
    assert(bots.plan(state).some(order => order.unitId === royal.id &&
        order.prisonerAction === 'execute'),
    'A kill can outweigh Bounty when both expire on the same round');
    state.missions = { expiresRound: 3, missions: [{
        kind: 'release-prisoner', status: 'active', targetPlayer: 2,
        targetUnit: { id: royal.id }, points: 3
    }] };
    state.round = 1;
    assert(bots.plan(state).some(order => order.unitId === royal.id &&
        order.prisonerAction === 'release'),
    'An expiring release mission can outweigh Bounty');
    state.objectives[0].completed = true;
    assert(bots.plan(state).some(order => order.unitId === royal.id &&
        order.prisonerAction === 'release'), 'An active release mission explicitly releases after Bounty scores');
    state.missions.missions = [kill];
    delete state.board[1][1][0].contents.at(-1).prisonerSinceRound;
    assert(bots.plan(state).some(order => order.unitId === royal.id &&
        order.prisonerAction === 'execute'), 'A captive without a custody start cannot score Bounty');
    state.missions.missions = [kill, { kind: 'capture-unit', status: 'active', targetPlayer: 2,
        targetUnit: { id: royal.id }, points: 3 }];
    assert.equal(bots.captureFate(state, royal), 'keep',
        'An untriggered capture mission still requires retaining the royal');
    state.objectives = [{ kind: 'executioner', points: 12, completed: false }];
    state.missions.expiresRound = 12;
    state.missions.missions = [kill, {
        kind: 'hold-prisoner', status: 'active', targetPlayer: 2,
        targetUnit: { id: royal.id }, points: 12
    }];
    assert(!bots.plan(state).some(order => order.unitId === royal.id && order.prisonerAction),
        'A high-value feasible hold mission outweighs Executioner and a kill mission');
    state.missions.missions = [kill, {
        kind: 'capture-unit', status: 'active', targetPlayer: 2,
        targetUnit: { id: royal.id }, points: 20
    }];
    assert.equal(bots.captureFate(state, royal), 'keep',
        'A matching capture mission can outweigh Executioner and a kill mission');
    state.missions.missions = [{
        kind: 'kill-unit', status: 'active', targetPlayer: 3,
        targetUnit: { id: royal.id }, points: 12
    }];
    state.objectives = [{ kind: 'executioner', points: 12, completed: false }];
    assert(bots.captureFate(state, { ...royal, originalPlayer: 2 }) === 'execute',
        'A stale kill mission naming the wrong owner does not veto an eligible execution');
    state.objectives[0].completed = true;
    assert.equal(bots.captureFate(state, { ...royal, originalPlayer: 2 }), 'keep',
        'A completed Executioner lead adds no unearned execution incentive');
}
{
    const state = fixture();
    state.objectives = [{ kind: 'plotter', targetPlayer: 2, completed: true,
        royalUnits: [{ id: 'enemy-king', type: 'k' }] }];
    assert(bots.wantsAlliance(state, 2), 'A completed Plotter goal no longer blocks a useful alliance');
    state.board[1][1][0].contents.push({ id: 'enemy-king', type: 'k',
        prisonerOf: 1, originalPlayer: 2 });
    assert(!bots.wantsAlliance(state, 2), 'Alliance would release a royal needed for completed Plotter');
    state.board[1][1][0].contents.pop();
    state.retreating = [{ contents: [{ id: 'enemy-king', type: 'k', prisonerOf: 1, originalPlayer: 2 }] }];
    assert(!bots.wantsAlliance(state, 2), 'Retreating prisoners also prevent a damaging alliance');
    state.objectives = [{ kind: 'homewrecker', targetPlayer: 2, completed: true }];
    assert(bots.wantsAlliance(state, 2), 'A completed Homewrecker goal does not require continued war');
    for (const kind of ['defeat', 'death', 'protector']) {
        state.objectives = [{ kind, targetPlayer: 2, completed: false }];
        assert(!bots.wantsAlliance(state, 2),
            `An active ${kind} objective prevents an alliance with its named target`);
        state.objectives[0].completed = true;
        assert(bots.wantsAlliance(state, 2),
            `A completed ${kind} objective permits an alliance with its former target`);
    }
    state.board[1][5] = [{ id: 'named-castle-stack', player: 2, type: 'r',
        contents: [{ id: 'named-castle-tower', type: 'r', castleId: 'named-castle' }] }];
    state.objectives = [{ kind: 'conquer', castleId: 'named-castle',
        castlePlayer: 2, completed: false }];
    assert(!bots.wantsAlliance(state, 2),
        'An active Conquer objective prevents an alliance with the Castle owner');
    state.objectives[0].completed = true;
    assert(bots.wantsAlliance(state, 2),
        'A completed Conquer objective permits an alliance with the former Castle owner');
    state.objectives[0].completed = false;
    state.board[1][5][0].player = 3;
    assert(bots.wantsAlliance(state, 2),
        'A Conquer objective does not block an alliance with a player who no longer owns its Castle');
    for (const kind of ['attack-player', 'attack-unit', 'capture-unit', 'raid']) {
        state.missions.missions = [{ kind, status: 'active', targetPlayer: 2, triggered: false }];
        assert(!bots.wantsAlliance(state, 2), `An unfulfilled ${kind} mission blocks an alliance`);
        state.missions.missions[0].triggered = true;
        assert(bots.wantsAlliance(state, 2), `A triggered ${kind} mission no longer blocks an alliance`);
    }
    state.missions.missions = [{ kind: 'hold-prisoner', status: 'active', targetPlayer: 2, triggered: true }];
    assert(!bots.wantsAlliance(state, 2), 'A continuing prisoner hold still blocks an alliance');
    state.missions.missions = [{ kind: 'release-prisoner', status: 'active',
        targetPlayer: 2, targetUnit: { id: 'enemy-king' } }];
    state.board[1][1][0].contents.push({ id: 'enemy-king', type: 'k', prisonerOf: 1, originalPlayer: 2 });
    assert(!bots.wantsAlliance(state, 2), 'An alliance must not bypass an unscored manual release');
    state.missions.missions[0].triggered = true;
    assert(bots.wantsAlliance(state, 2), 'A recorded release no longer blocks an alliance');
}
{
    const state = fixture();
    const royal = { id: 'bounty-captive', type: 'q', player: 1, prisonerOf: 1,
        originalPlayer: 2, prisonerSinceRound: 1 };
    state.objectives = [{ kind: 'bounty', points: 6, completed: false }];
    state.board[1][1][0].contents.push(royal);
    assert(!bots.wantsAlliance(state, 2), 'An alliance must not surrender the best Bounty custody progress');
    assert(bots.wantsAlliance(state, 3), 'An alliance with another player does not release that royal');
    const alternate = { id: 'alternate', type: 'k', player: 1, prisonerOf: 1,
        originalPlayer: 3, prisonerSinceRound: 2 };
    state.board[1][1][0].contents.push(alternate);
    assert(!bots.wantsAlliance(state, 2), 'A later captive does not preserve the best custody progress');
    alternate.prisonerSinceRound = 1;
    assert(bots.wantsAlliance(state, 2), 'An equally advanced captive preserves Bounty progress');
    alternate.prisonerSinceRound = 0;
    assert(bots.wantsAlliance(state, 2), 'A more advanced captive preserves Bounty progress');
    state.board[1][1][0].contents.pop();
    state.board[1][1][0].contents.pop();
    state.retreating = [{ player: 1, contents: [royal] }];
    assert(!bots.wantsAlliance(state, 2), 'A royal in a retreating army also contributes to Bounty');
    royal.prisonerSinceRound = undefined;
    assert(bots.wantsAlliance(state, 2), 'A captive without a custody start cannot score Bounty');
    royal.prisonerSinceRound = 1;
    royal.type = 'p';
    assert(bots.wantsAlliance(state, 2), 'Non-royal prisoners do not contribute to Bounty');
    royal.type = 'q';
    royal.prisonerOf = 3;
    assert(bots.wantsAlliance(state, 2), 'A unit not held by the bot does not contribute to its Bounty');
    royal.prisonerOf = 1;
    state.objectives[0].completed = true;
    assert(bots.wantsAlliance(state, 2), 'A completed Bounty remains scored after release');
}
view.board[0][1] = [{ id: 'visitor', player: 2, type: 'n', contents: [{ id: 'visitor-unit', type: 'n' }] }];
view.missions.missions = [{ kind: 'keep-enemies-out', status: 'active' }];
assert(bots.keepEnemiesOutThreat(view, 2), 'A visible visitor in owned territory threatens the mission');
assert.equal(bots.wantsAlliance(view, 2), false, 'A bot will not ally with a visitor threatening its mission');
view.provinceOwners[0] = 2;
assert.equal(bots.keepEnemiesOutThreat(view, 2), false, 'Visitors outside owned territory do not threaten it');
view.provinceOwners[0] = 1;
view.board[0][1] = [];
view.missions.missions = [{ kind: 'capture-castle', status: 'active', targetPlayer: 2 }];
view.scores = [7, 2, 0, 0];
assert.equal(bots.spoilsChoice(view, { kind: 'castle', participants: [1, 2] }), 1,
    'A bot with a castle mission initially votes for itself');
view.missions.missions = [];
assert.equal(bots.spoilsChoice(view, { kind: 'castle', participants: [1, 2] }), 2,
    'Without a relevant goal, a bot favors the lower-scoring participant');
view.objectives = [{ kind: 'plotter' }];
assert.equal(bots.spoilsChoice(view, { kind: 'prisoners', participants: [1, 2] }), 1,
    'A Plotter bot initially claims prisoner spoils');
view.objectives = [];
view.resources[0].gold = 5;
assert.equal(bots.acceptsTrade(view, { give: { gold: 2 }, receive: { food: 1 } }), true);
assert.equal(bots.acceptsTrade(view, { give: { gold: 1 }, receive: { food: 2 } }), false);
view.resources[0] = { food: 1, wood: 8, gold: 5 };
assert.equal(bots.acceptsTrade(view, { give: { food: 1 }, receive: { wood: 1 } }), true,
    'Bots value a scarce resource over an abundant one');
assert.equal(bots.acceptsTrade(view, { give: { wood: 1 }, receive: { food: 1 } }), false,
    'Bots reject an equal-sized trade that worsens a shortage');
assert.equal(bots.acceptsTrade(view, { give: { wood: 99 }, receive: { food: 2 } }), false,
    'Bots decline offers they cannot afford');
view.resources[0] = { food: 0, wood: 10, gold: 9 };
assert(!bots.acceptsTrade(view, { give: { food: 8 }, receive: { wood: 10 } }),
    'Bots account for diminishing returns on large trades');
view.objectives = [{ kind: 'richest' }];
assert(!bots.acceptsTrade(view, { give: { food: 5 }, receive: { gold: 1 } }),
    'Trades preserve the gold reserved for Richest');
assert(bots.acceptsTrade(view, { give: { gold: 1 }, receive: { wood: 1 } }),
    'Trades may increase a Richest gold reserve');
view.objectives = [{ kind: 'richest' }];
view.resources[0].gold = 10;
assert(!bots.purchaseAllowed(view, { gold: 1 }, 'lucky'),
    'Richest preserves its 10-gold reserve instead of spending below it');
view.resources[0].gold = 12;
assert(bots.purchaseAllowed(view, { gold: 2 }, 'lucky'),
    'A purchase may spend gold above the Richest reserve');
view.objectives = [];
view.resources[0] = { food: 5, wood: 1, metal: 5, stone: 3, horse: 3, gold: 3 };
let proposal = bots.tradeProposal(view);
assert.equal(proposal.give.food, 1);
assert.equal(proposal.receive.wood, 1, 'Bots propose exchanges for non-food shortages');
view.provinceFood[0] = 1;
view.provinceFoodOwners[0] = 1;
view.resources[0] = { food: 3, wood: 1, metal: 3, stone: 3, horse: 3, gold: 3 };
assert.equal(bots.tradeProposal(view), null, 'Bots do not trade food reserved for endangered provinces');
assert.equal(bots.purchaseAllowed(view, { food: 3 }), false,
    'Bots reserve food for endangered provinces before buying upgrades');
assert.equal(bots.purchaseAllowed(view, { food: 2 }), false,
    'Bots reserve both food needed to restore a province at one food');
assert.equal(bots.purchaseAllowed(view, { food: 1 }), true,
    'Bots can buy upgrades when the full food reserve remains intact');
assert.equal(bots.acceptsTrade(view, { give: { wood: 8 }, receive: { food: 3 } }), false,
    'Bots refuse a valuable trade that spends the last food reserved for an endangered province');
view.provinceFood[1] = 2;
view.provinceFoodOwners[1] = 1;
view.resources[0].food = 1;
assert(bots.acceptsTrade(view, { give: { food: 1 }, receive: { wood: 1 } }),
    'Bots accept a food-improving trade even when they cannot yet meet their full reserve');
{
    const state = fixture();
    state.provinceFood = [1, 2, 3, ...Array(13).fill(null)];
    state.provinceFoodOwners = [1, 1, 1, ...Array(13).fill(null)];
    state.resources[0] = { food: 2, wood: 3, gold: 1 };
    const offer = bots.tradeProposal(state);
    assert.equal(offer.receive.food, 1, 'Food demand accounts for all vulnerable provinces');
    assert.equal(offer.give.wood, 1, 'A food emergency can use a modest material surplus');
    assert(!bots.acceptsTrade(state, { give: { wood: 4 }, receive: { food: 1 } }),
        'Bots do not sell food needed to refill vulnerable provinces');
    assert(!bots.acceptsTrade(state, { give: {}, receive: { wood: 1 } }),
        'Bots decline requests to give away resources');
    assert(bots.acceptsTrade(state, { give: { food: 1 }, receive: { wood: 1 } }),
        'A food-improving exchange is accepted despite an existing shortage');
}
assert(bots.purchaseAllowed(view, { gold: 1 }, 'horse'),
    'A food shortage does not forbid purchases that spend no food');
{
    const state = fixture();
    state.objectives = [{ kind: 'army', points: 8, completed: false }];
    state.resources[0] = { food: 3, gold: 4, stone: 2 };
    state.provinceFood = [3, 2, ...Array(14).fill(null)];
    state.provinceFoodOwners = [1, 1, ...Array(14).fill(null)];
    assert.equal(bots.purchaseAllowed(state, { food: 2, gold: 1, stone: 1 }, 'pawn-spear'), false,
        'Powerful recruitment cannot spend Food reserved for two vulnerable province refills');
    state.resources[0].food = 4;
    assert(bots.purchaseAllowed(state, { food: 2, gold: 1, stone: 1 }, 'pawn-spear'),
        'Recruitment is affordable when it leaves all currently reserved province-refill Food');
    assert.equal(bots.purchaseAllowed(state, { food: 2, gold: 1, stone: 1 }, 'pawn-spear',
        { food: 1 }), false,
    'Recruitment also preserves the Food budget for a planned new siege');
    state.resources[0].food = 5;
    assert(bots.purchaseAllowed(state, { food: 2, gold: 1, stone: 1 }, 'pawn-spear',
        { food: 1 }),
    'A recruit is affordable once both province-refill and siege Food reserves remain intact');
}
{
    const state = fixture();
    state.board = Array.from({ length: 12 }, () =>
        Array.from({ length: 12 }, () => []));
    state.board[3][3] = [{ id: 'trade-siege-army', player: 1, type: 'p',
        contents: [{ id: 'trade-siege-pawn', type: 'p' }] }];
    state.board[3][4] = [{ id: 'trade-siege-castle', player: 2, type: 'r',
        inspectable: true, contents: [{ id: 'trade-siege-tower', type: 'r',
            castleId: 'trade-siege-castle', gate: [0, -1] }] }];
    state.resources[0] = { food: 1, wood: 1, gold: 5 };
    const siegeReserve = bots.planResourceReserve(state);
    assert.deepEqual({ ...siegeReserve }, { food: 1, wood: 1 },
        'The visible legal siege is included in the bot trade reserve');
    assert.equal(bots.acceptsTrade(state, { give: { gold: 1 }, receive: { food: 1 } }), false,
        'A trade cannot spend Food committed to a visible planned siege');
    assert.equal(bots.acceptsTrade(state, { give: { gold: 1 }, receive: { wood: 1 } }), false,
        'A trade cannot spend Wood committed to a visible planned siege');
    assert.equal(bots.acceptsTrade(state, {
        give: { food: 1, wood: 1 }, receive: { gold: 1 }
    }), true, 'A resource-improving trade remains acceptable when siege reserves stay intact');
}
{
    const state = fixture();
    state.board = Array.from({ length: 12 }, () =>
        Array.from({ length: 12 }, () => []));
    state.resources[0] = { food: 4, wood: 4, metal: 1, stone: 1, horse: 1, gold: 1 };
    for (const [index, row] of [2, 4, 6, 8].entries()) {
        state.board[row][3] = [{ id: `proposal-army-${index}`, player: 1, type: 'p',
            contents: [{ id: `proposal-pawn-${index}`, type: 'p' }] }];
        state.board[row][4] = [{ id: `proposal-castle-${index}`, player: 2, type: 'r',
            inspectable: true, contents: [{ id: `proposal-tower-${index}`, type: 'r',
                castleId: `proposal-castle-${index}`, gate: [0, -1] }] }];
    }
    assert.deepEqual({ ...bots.planResourceReserve(state) }, { food: 4, wood: 4 },
        'Each planned siege is reserved before proposing an exchange');
    assert.equal(bots.tradeProposal(state), null,
        'A trade proposal does not surrender resources already committed to planned sieges');
}
{
    const state = fixture();
    state.provinceCells = Array(12 * 12).fill(0);
    state.provinceOwners = [1, ...Array(15).fill(null)];
    state.provinceRecruitmentUsed = Array(16).fill(false);
    state.activePlayers = [true, true, false, false];
    state.eliminated = [false, false, true, true];
    state.resources[0] = { food: 4, wood: 5, metal: 4, stone: 1, horse: 2, gold: 5 };
    const neighbor = Array.from(vm.runInContext(
        'getTerritoryNeighbors(1, 1, getTerritoryMap(12, undefined, "legacy", "same"))',
        context), square => Array.from(square))[0];
    state.board[neighbor[0]][neighbor[1]] = [{ id: 'capital-threat', player: 2, type: 'p',
        contents: [{ id: 'capital-threat-pawn', type: 'p' }] }];
    const reserve = bots.planResourceReserve(state);
    assert.deepEqual({ ...reserve.urgentDefense }, { food: 2, gold: 1, wood: 1 },
        'A visible active threat to the Royal Castle reserves one Pawn purchase');
    assert.equal(bots.purchaseAllowed(state, { food: 3 }, 'castle', reserve, 'tower'), false,
        'Unrelated purchases preserve the emergency defense Food reserve');
    assert(bots.purchaseAllowed(state, { food: 2, gold: 1, wood: 1 },
        'pawn-archer', reserve, 'castle:tower'),
    'The threatened Castle can use its own reserved resources for a defensive Pawn');
    state.objectives = [{ kind: 'richest', points: 10 }];
    assert(bots.purchaseAllowed(state, { food: 2, gold: 1, wood: 1 },
        'pawn-archer', reserve, 'castle:tower'),
    'An urgent Royal-Castle defense may spend the gold normally reserved for Richest');
    state.objectives = [];
    assert.equal(bots.acceptsTrade(state, {
        give: { metal: 1 }, receive: { food: 3 }
    }), false, 'Trade acceptance preserves resources committed to an urgent defense');
    assert.equal(bots.mercenaryBidLimit({ ...state,
        resources: [{ ...state.resources[0], food: 3 }, ...state.resources.slice(1)]
    }), -1, 'Mercenary bids cannot spend Food reserved for urgent Castle defense');

    state.provinceRecruitmentUsed[0] = true;
    assert.equal(bots.planResourceReserve(state).urgentDefense, undefined,
        'A Castle with no legal recruitment remaining does not lock resources');
    state.provinceRecruitmentUsed[0] = false;
    state.board[1][1][0].contents.push(...Array.from({ length: 5 }, (_, index) =>
        ({ id: `reserve-cap-pawn-${index}`, type: 'p' })));
    assert.equal(bots.planResourceReserve(state).urgentDefense, undefined,
        'A full Pawn recruitment limit does not lock resources for an unavailable defense');
    state.board[1][1][0].contents = state.board[1][1][0].contents.filter(unit =>
        !unit.id.startsWith('reserve-cap-pawn-'));
    state.board[neighbor[0]][neighbor[1]] = [];
    assert.equal(bots.planResourceReserve(state).urgentDefense, undefined,
        'An unthreatened Royal Castle does not lock resources for defense');
    const capitalNeighbor = Array.from(vm.runInContext(
        'getTerritoryNeighbors(5, 5, getTerritoryMap(12, undefined, "legacy", "same"))',
        context), square => Array.from(square))[0];
    state.board[5][5] = [{ id: 'capital-only-stack', player: 1, type: 'r',
        contents: [{ id: 'capital-only-tower', type: 'r', castleId: 'capital-only' }] }];
    state.board[capitalNeighbor[0]][capitalNeighbor[1]] = [{
        id: 'capital-only-threat', player: 2, type: 'p',
        contents: [{ id: 'capital-only-threat-pawn', type: 'p' }]
    }];
    state.objectives = [{ kind: 'capital-loss-penalty', castleId: 'capital-only' }];
    assert.deepEqual({ ...bots.planResourceReserve(state).urgentDefense },
        { food: 2, gold: 1, wood: 1 },
        'A threatened capital Castle is protected even when it does not hold a Royal');
}
view.provinceFoodOwners[1] = null;
view.resources[0].food = 3;
view.provinceFood[0] = 4;
view.resources[0].gold = 5;
view.provinceCells = Array(12 * 12).fill(0);
view.board[2][2] = [{ id: 'builder-target-stack', player: 1, type: 'r',
    contents: [{ id: 'builder-target', type: 'r', castleId: 'builder-target' }] }];
view.provinceResources = [[
    { type: 'food', productionUpgraded: true },
    { type: 'wood', productionUpgraded: true },
    { type: 'stone', productionUpgraded: false }
]];
view.builderProgress = { castles: ['tower', 'previous-castle'], resources: ['0:0', '0:1'] };
view.objectives = [{ kind: 'richest', points: 2 }, { kind: 'builder', points: 5, completed: false }];
assert(bots.purchaseAllowed(view, { gold: 1 }, 'castle', {}, 'builder-target'),
    'A higher-value Builder objective can justify spending gold despite Richest');
assert(!bots.purchaseAllowed(view, { gold: 1 }, 'lucky'),
    'Richest still reserves gold against unrelated purchases');
view.objectives = [{ kind: 'richest', points: 5 }, { kind: 'builder', points: 2, completed: false }];
assert(!bots.purchaseAllowed(view, { gold: 1 }, 'castle', {}, 'builder-target'),
    'A higher-value Richest objective takes priority over Builder');
view.objectives = [{ kind: 'richest', points: 2 }, { kind: 'army', points: 6, completed: false }];
assert(bots.purchaseAllowed(view, { gold: 1 }, 'pawn-spear'),
    'A higher-value Powerful objective can justify recruiting');
view.objectives[1].completed = true;
assert(bots.purchaseAllowed(view, { gold: 1 }, 'pawn-archer'),
    'A currently leading army can recruit to defend its dynamic objective');
view.objectives = [];
view.resources[0] = { food: 1, wood: 8, gold: 5 };
view.provinceFood[0] = 1;
view.provinceFoodOwners[0] = 1;
assert(bots.mercenaryBidLimit(view) < 0, 'Bots reserve food for endangered provinces');
view.resources[0].food = 5;
view.resources[0].gold = 10;
assert.equal(bots.mercenaryBidLimit(view), 0,
    'Bots avoid paying a bid premium without a visible strategic need');
view.objectives = [{ kind: 'richest' }];
assert(bots.mercenaryBidLimit(view) < 0, 'Richest bots preserve their larger gold reserve');
view.objectives = [];
{
    const state = fixture();
    state.resources[0] = { food: 5, gold: 20 };
    assert.equal(bots.mercenaryBidLimit(state, { type: 'n' }), 0,
        'Bots pay no extra Gold when the company has no visible strategic contribution');
    state.objectives = [{ kind: 'army' }];
    assert.equal(bots.mercenaryBidLimit(state, { type: 'n' }), 2,
        'The Powerful objective raises the bid limit');
    state.board[2][2] = [{ id: 'enemy', player: 2, type: 'p',
        contents: [{ id: 'enemy-unit', type: 'p' }] }];
    assert.equal(bots.mercenaryBidLimit(state, { type: 'n' }), 3,
        'A visible threat to a castle raises the bid limit further');
    state.board[2][2] = [];
    state.objectives = [];
    state.missions.missions = [{ kind: 'raid-count', status: 'active' }];
    assert.equal(bots.mercenaryBidLimit(state, { type: 'n' }), 2,
        'A Horse is useful for a raid mission');
    assert.equal(bots.mercenaryBidLimit(state, { type: 'p' }), 0,
        'An irrelevant Pawn company does not receive a raid bid premium');
}
view.provinceFood[0] = null;
view.provinceFoodOwners[0] = null;
view.resources[0] = { food: 5, wood: 5 };
{
    const state = fixture();
    state.board[1][2] = [{ id: 'enemy-castle', player: 2, type: 'r',
        contents: [{ id: 'enemy-tower', type: 'r' }] }];
    const siegePlan = [{ pieceId: 'castle', from: [1, 1], to: [1, 2],
        contents: state.board[1][1][0].contents }];
    assert.equal(JSON.stringify(bots.planResourceReserve(state, siegePlan)),
        JSON.stringify({ food: 1, wood: 1 }),
        'The economy reserves the one-time Food and Wood cost of a planned siege');
    assert.equal(JSON.stringify(bots.planResourceReserve(state, [...siegePlan, ...siegePlan])),
        JSON.stringify({ food: 1, wood: 1 }),
        'Duplicate moves toward one Tower reserve siege resources only once');
    state.sieges = [{ towerSquare: [1, 2] }];
    assert.equal(JSON.stringify(bots.planResourceReserve(state, siegePlan)),
        JSON.stringify({ food: 0, wood: 0 }),
        'Joining an existing siege does not reserve a second startup cost');
    state.sieges = [];
    assert.equal(JSON.stringify(bots.planResourceReserve(state,
        [{ ...siegePlan[0], isUnmerge: true }])), JSON.stringify({ food: 0, wood: 0 }),
    'Splits do not reserve resources for an invalid castle assault');
    state.resources[0] = { food: 2, wood: 2, gold: 5 };
    assert.equal(bots.purchaseAllowed(state, { food: 2, wood: 2 }, 'castle',
        { food: 1, wood: 1 }), false,
    'Purchases cannot consume resources already budgeted for a planned siege');
    state.resources[0] = { food: 3, wood: 3, gold: 5 };
    assert.equal(bots.purchaseAllowed(state, { food: 2, wood: 2 }, 'castle',
        { food: 1, wood: 1 }), true,
    'Purchases remain possible when they leave the complete siege budget intact');
}
{
    const state = fixture();
    state.activePlayers = [true, true, true, false];
    state.eliminated = [false, false, false, false];
    state.resources = [
        { food: 1, wood: 1 },
        { food: 4, wood: 3, gold: 2 },
        { food: 10, wood: 0, gold: 0 },
        null
    ];
    assert.equal(bots.burglarTarget(state), 3,
        'Burglar selects the active hostile with the largest publicly visible stockpile');
    state.resources[2] = null;
    assert.equal(bots.burglarTarget(state), 2,
        'Burglar can still select a visible-stock target when another opponent is hidden');
    state.resources[1] = null;
    assert.equal(bots.burglarTarget(state), null,
        'Burglar is saved when no opponent stockpile is publicly visible');
    state.resources[1] = { food: 4, wood: 3, gold: 2 };
    state.resources[2] = { food: 10, wood: 0, gold: 0 };
    state.diplomacy = [{ players: [0, 1], status: 'allied' }];
    assert.equal(bots.burglarTarget(state), 3,
        'Burglar does not target an allied stockpile');
    assert.equal(bots.stealResourceTarget(state), null,
        'Global theft is saved while allied players would be affected');
    state.diplomacy = [{ players: [0, 2], status: 'war' }];
    state.resources[2] = null;
    assert.equal(bots.stealResourceTarget(state), null,
        'Global theft is saved when any affected opponent has hidden resources');
    state.resources[2] = { food: 10, wood: 0, gold: 0 };
    assert.equal(bots.stealResourceTarget(state), 'food',
        'Global theft targets the resource with the strongest observed return');
    state.objectives = [{ kind: 'pacifist', attackedPlayer: false }];
    assert.equal(bots.stealResourceTarget(state), null,
        'Pacifists never use a global hostile card');
    state.objectives = [];
    state.missions.missions = [{ kind: 'no-attack-player', status: 'active', targetPlayer: 2 }];
    assert.equal(bots.stealResourceTarget(state), null,
        'Global hostile cards respect a no-attack constraint on any affected player');
}
{
    const state = fixture();
    state.activePlayers = [true, true, true, false];
    state.eliminated = [false, false, false, true];
    const bishop = { id: 'veil-bishop', type: 'b' };
    state.board[1][1][0].contents.push(bishop);
    bishop.invisibleUntilRound = 20;
    assert.equal(bots.bishopVeilTarget(state), null,
        'Bishop Veil is saved when its duration would be shorter than current concealment');
    bishop.invisibleUntilRound = state.round + 4;
    assert.equal(bots.bishopVeilTarget(state), null,
        'Bishop Veil is saved when no visible hostile threat can be affected');
    state.board[1][2] = [{ id: 'veil-threat', player: 2, type: 'p',
        contents: [{ id: 'veil-threat-pawn', player: 2, type: 'p' }] }];
    assert.equal(bots.bishopVeilTarget(state), bishop.id,
        'Bishop Veil protects a bishop near a visible hostile threat when it extends concealment');
}
view.board[2][2] = [];
view.board[1][4] = [mobile];
view.sieges = [{ id: 'siege', towerSquare: [1, 5], towerTimer: 4,
    attackers: [{ pieceId: 'mobile', player: 1, sourceSquare: [1, 4], timer: 0 }] }];
view.missions.missions = [];
assert(bots.plan(view).some(order => order.pieceId === 'mobile' && order.siegeAssault),
    'A ready siege queues an assault');
view.board[1][5][0].contents.push({ id: 'defender1', type: 'p' }, { id: 'defender2', type: 'p' });
assert(!bots.plan(view).some(order => order.pieceId === 'mobile' && order.siegeAssault),
    'A weaker besieger waits for visible defenders to be reduced');
view.board[1][5][0].contents.splice(1);
view.board[1][5][0].inspectable = false;
assert(!bots.plan(view).some(order => order.siegeAssault),
    'A bot does not treat an uninspectable garrison as empty');
view.sieges[0].towerTimer = -2;
assert(bots.plan(view).some(order => order.siegeAssault),
    'A bot can attempt an assault after an uninspectable garrison has suffered siege attrition');
delete view.board[1][5][0].inspectable;
view.sieges[0].towerTimer = 4;
view.immobilized = true;
assert(!bots.plan(view).some(order => order.siegeAssault), 'Immobilization prevents siege assaults');
view.missions.missions = [{ kind: 'cancel-siege', status: 'active', pieceId: 'mobile', siegeId: 'siege' }];
assert(bots.plan(view).some(order => order.pieceId === 'mobile' && order.siegeCancel),
    'An immobilized bot can still satisfy a leave-siege mission');
mobile.contents[0].riverTransit = { phase: 'arrival' };
assert(!bots.plan(view).some(order => order.pieceId === 'mobile' && !order.prisonerAction),
    'A transitioning stack cannot issue even a siege cancellation');
delete mobile.contents[0].riverTransit;
view.immobilized = false;
view.sieges[0].attackers[0].timer = 0;
view.resources[0] = { food: 0, wood: 0 };
const missionCancellation = bots.plan(view).find(order => order.pieceId === 'mobile');
assert(missionCancellation?.siegeCancel &&
    missionCancellation.from.join(':') === missionCancellation.to.join(':') &&
    !missionCancellation.siegeAssault,
    'A cancellation mission chooses the legal leave action over a ready assault without siege resources');
view.missions.missions = [{ kind: 'protect-unit', status: 'active', targetUnit: { id: 'pawn2' } }];
assert(bots.plan(view).some(order => order.pieceId === 'mobile' && order.siegeCancel),
    'A protected unit leaves an existing siege rather than attacking');
view.missions.missions = [{ kind: 'no-siege-castle', status: 'active',
    square: [1, 5], castleId: 'rebel-tower' }];
assert(bots.plan(view).some(order => order.pieceId === 'mobile' && order.siegeCancel),
    'An existing siege is canceled when a no-siege mission targets its castle');

{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][4] = [{ id: 'ready', player: 1, type: 'p',
        contents: [{ id: 'ready-pawn', type: 'p' }, { id: 'ready-pawn-2', type: 'p' }] }];
    state.board[2][4] = [{ id: 'joining', player: 1, type: 'p',
        contents: [{ id: 'joining-pawn', type: 'p' }, { id: 'joining-pawn-2', type: 'p' },
            { id: 'joining-pawn-3', type: 'p' }] }];
    state.board[1][5][0].contents.push({ id: 'defender', type: 'p' });
    state.sieges = [{ id: 'joint', towerSquare: [1, 5], towerTimer: 4, attackers: [
        { pieceId: 'ready', player: 1, sourceSquare: [1, 4], timer: 0 },
        { pieceId: 'joining', player: 1, sourceSquare: [2, 4], timer: 2 }
    ] }];
    assert(bots.plan(state).some(order => order.pieceId === 'ready' && order.siegeAssault),
        'A ready attacker considers its other automatically joining besiegers');
    state.missions.missions = [{ kind: 'protect-unit', status: 'active',
        targetUnit: { id: 'joining-pawn' } }];
    assert(!bots.plan(state).some(order => order.pieceId === 'ready' && order.siegeAssault),
        'A protected besieger ordered to leave is excluded from assault strength');
}

{
    const state = fixture();
    state.board[1][4] = [{ id: 'named', player: 1, type: 'p',
        contents: [{ id: 'named-unit', type: 'p' }] }];
    state.board[2][4] = [{ id: 'other', player: 1, type: 'p',
        contents: [{ id: 'other-unit', type: 'p' }] }];
    state.sieges = [{ id: 'siege', towerSquare: [1, 5], towerTimer: 4, attackers: [
        { pieceId: 'named', player: 1, sourceSquare: [1, 4], timer: 1 },
        { pieceId: 'other', player: 1, sourceSquare: [2, 4], timer: 1 }
    ] }];
    state.missions.missions = [{ kind: 'cancel-siege', status: 'active',
        siegeId: 'siege', pieceId: 'named' }];
    const cancellations = bots.plan(state).filter(order => order.siegeCancel);
    assert.deepEqual(Array.from(cancellations, order => order.pieceId), ['other', 'named'],
        'All bot attackers leave before the named attacker so the cancellation mission can complete');
}
{
    const state = fixture();
    state.biomes[4][4] = 'mountain';
    state.missions.missions = [{ kind: 'hold-province', status: 'active',
        targetUnit: { id: 'horse' }, province: 5 }];
    assert(bots.plan(state).some(order => order.unitIds?.includes('horse')),
        'A blocked province center does not prevent progress toward another square in the province');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[2][2] = [{ id: 'raider', player: 1, type: 'n',
        contents: [{ id: 'raider-unit', type: 'n' }] }];
    state.provinceOwners[1] = 2;
    state.objectives = [{ kind: 'pacifist', attackedPlayer: false }];
    state.missions.missions = [{ kind: 'raid-count', status: 'active', targetPlayer: 2,
        square: [2, 4], province: 1, resourceType: 'wood', required: 4 }];
    state.resourceSites = [{ province: 1, type: 'wood', square: [2, 4] }];
    assert(bots.plan(state).some(order => order.pieceId === 'raider' && order.to[1] > 2),
        'A pacifist can raid an unoccupied hostile resource site without attacking');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[2][2] = [{ id: 'horse-army', player: 1, type: 'n',
        contents: [{ id: 'horse', type: 'n' }] }];
    state.resourceSites = [{ type: 'gold', province: 1, square: [2, 4] }];
    state.resources[0].gold = 0;
    state.objectives = [{ kind: 'richest' }];
    state.activePlayers = [true, true, false, false];
    state.eliminated = [false, false, true, true];
    state.scores = [10, 10, 0, 0];
    assert.equal(bots.richestGoldSiteFactor(state), 1,
        'A low gold reserve and tied public scores retain full gold-site urgency');
    state.scores[0] = 22;
    assert.equal(bots.richestGoldSiteFactor(state), 1,
        'Leading the public score does not add urgency to an already valued gold objective');
    state.scores[0] = 10;
    state.resources[0].gold = 10;
    assert.equal(bots.richestGoldSiteFactor(state), 0.5,
        'Gold-site investment tapers at the existing 10-Gold purchase reserve');
    state.scores[1] = 22;
    assert.equal(bots.richestGoldSiteFactor(state), 0.75,
        'A public-score deficit to an active leader restores urgency without enemy stocks');
    state.resources[0].gold = 20;
    assert.equal(bots.richestGoldSiteFactor(state), 0.375,
        'A large reserve still tapers Richest investment, even when behind on public score');
    state.resources[1] = null;
    assert.equal(bots.richestGoldSiteFactor(state), 0.375,
        'The heuristic is unchanged when hidden opponent stockpiles are unavailable');
    state.resources[0].gold = 0;
    state.provinceResources = [null, [{ type: 'gold', productionChance: 50 }]];
    assert.equal(bots.goldSiteYield(state, state.resourceSites[0]), 0.5,
        'Gold-site value reflects its public production probability');
    state.provinceResources[1][0].productionUpgraded = true;
    assert.equal(bots.goldSiteYield(state, state.resourceSites[0]), 1,
        'An upgraded gold site values its doubled production');
    state.resourceProductionInterval = 4;
    assert.equal(bots.goldSiteYield(state, state.resourceSites[0]), 0.25,
        'Gold-site value discounts production checks spaced four rounds apart');
    state.resourceProductionInterval = 1;
    const move = bots.plan(state).find(order => order.pieceId === 'horse-army');
    assert(move && move.to[1] > 2, 'A horse seeks an unowned gold site for Richest');
    state.board[2][2] = [];
    state.board[2][4] = [{ id: 'horse-army', player: 1, type: 'n',
        contents: [{ id: 'horse', type: 'n' }] }];
    state.scores[1] = 10;
    assert(!bots.plan(state).some(order => order.pieceId === 'horse-army'),
        'The raider remains on a productive gold site while reserves are low');
    state.resources[0].gold = 8;
    assert(!bots.plan(state).some(order => order.pieceId === 'horse-army'),
        'A moderate gold reserve does not outweigh continuing productive collection');
    state.resources[0].gold = 20;
    state.board[2][3] = [{ id: 'public-leader-threat', player: 2, type: 'p',
        contents: [{ id: 'leader-pawn', type: 'p' }] }];
    state.missions.missions = [{ kind: 'hold-nearby', status: 'active',
        targetUnit: { id: 'horse' }, square: [2, 3], required: 1 }];
    assert(bots.plan(state).some(order => order.pieceId === 'horse-army'),
        'A full gold reserve releases a raider to address a competing goal');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[2][2] = [{ id: 'gold-province-attacker', player: 1, type: 'p',
        contents: [{ id: 'gold-province-pawn', type: 'p' }] }];
    state.board[1][5] = [{ id: 'gold-province-castle', player: 2, type: 'r',
        contents: [{ id: 'gold-province-tower', type: 'r', castleId: 'gold-castle',
            gate: [0, -1] }] }];
    state.provinceOwners[1] = 2;
    state.resourceSites = [{ type: 'gold', province: 1, square: [2, 4] }];
    state.provinceResources = [null, [{ type: 'gold', productionChance: 100 }]];
    state.biomes[2][4] = 'mountain';
    state.resources[0].gold = 8;
    state.objectives = [{ kind: 'richest', points: 8, completed: false }];
    state.activePlayers = [true, true, false, false];
    state.eliminated = [false, false, true, true];
    state.scores = [10, 10, 0, 0];
    const plan = bots.plan(state);
    assert(plan.goalAssignments.some(assignment =>
        assignment.assignmentKey === 'objective:0' &&
        assignment.square.join(':') === '1:5'),
    'Richest also values an accessible hostile Castle controlling a productive gold site');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [{ id: 'contested-castle-a', player: 2, type: 'r',
        contents: [{ id: 'contested-tower-a', type: 'r', castleId: 'contested-a',
            gate: [0, -1] }] }];
    state.board[2][5] = [{ id: 'contested-castle-b', player: 2, type: 'r',
        contents: [{ id: 'contested-tower-b', type: 'r', castleId: 'contested-b',
            gate: [0, -1] }] }];
    state.board[4][5] = [{ id: 'open-castle', player: 2, type: 'r',
        contents: [{ id: 'open-tower', type: 'r', castleId: 'open-castle',
            gate: [0, -1] }] }];
    state.board[2][2] = [{ id: 'expansion-army', player: 1, type: 'p',
        contents: [{ id: 'expansion-pawn', type: 'p' }] }];
    state.provinceOwners[1] = 2;
    state.provinceOwners[5] = 2;
    state.objectives = [{ kind: 'expansionist', points: 8, completed: false }];
    const expansionPlan = bots.plan(state);
    assert.equal(expansionPlan.goalAssignments[0]?.square.join(':'), '4:5',
        'Expansionist favors a province that can be secured with one castle capture');
    state.board[4][5] = [];
    state.board[2][5] = [{ id: 'allied-castle', player: 3, type: 'r',
        contents: [{ id: 'allied-tower', type: 'r', castleId: 'allied-castle',
            gate: [0, -1] }] }];
    state.diplomacy = [{ players: [0, 2], status: 'allied' }];
    const blockedChoice = bots.plan(state).goalAssignments.find(assignment =>
        assignment.assignmentKey === 'objective:0');
    assert(!blockedChoice,
        'Expansionist ignores a province where an allied Tower blocks control');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[2][2] = [{ id: 'blocked-gold-raider', player: 1, type: 'n',
        contents: [{ id: 'blocked-gold-horse', type: 'n' }] }];
    state.resourceSites = [{ type: 'gold', province: 1, square: [2, 4] }];
    state.objectives = [{ kind: 'richest', points: 8, completed: false }];
    for (const [row, column] of Array.from(vm.runInContext(
        'getTerritoryNeighbors(2, 4, getTerritoryMap(12, undefined, "legacy", "same"))',
        context), square => Array.from(square))) {
        state.biomes[row][column] = 'mountain';
    }
    assert(!bots.plan(state).some(order => order.pieceId === 'blocked-gold-raider'),
        'Richest does not send an army toward an inaccessible gold site');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[2][2] = [{ id: 'unsafe-gold-raider', player: 1, type: 'n',
        contents: [{ id: 'unsafe-gold-horse', type: 'n' }] }];
    state.board[2][4] = [{ id: 'visible-gold-guard', player: 2, type: 'p',
        contents: Array.from({ length: 20 }, (_, index) => ({
            id: `visible-gold-guard-${index}`, type: 'p'
        })) }];
    state.resourceSites = [{ type: 'gold', province: 1, square: [2, 4] }];
    state.objectives = [{ kind: 'richest', points: 8, completed: false }];
    const unsafePlan = bots.plan(state);
    assert(!unsafePlan.some(order => order.pieceId === 'unsafe-gold-raider' &&
        order.to.join(':') === '2:4'),
    'Richest does not attack a visibly guarded gold site merely for production');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[2][2] = [{ id: 'horse-army', player: 1, type: 'n',
        contents: [{ id: 'horse', type: 'n' }] }];
    state.resourceSites = [{ type: 'gold', province: 1, square: [2, 4] }];
    state.provinceOwners[1] = 2;
    state.diplomacy[0].status = 'allied';
    assert(!bots.plan(state).some(order => order.pieceId === 'horse-army'),
        'An allied resource site is not a raiding destination');
    state.provinceOwners[1] = null;
    assert(bots.plan(state).some(order => order.pieceId === 'horse-army' && order.to[1] > 2),
        'An accessible unowned resource site can be reached by an eligible raider');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[4][4] = [{ id: 'raider', player: 1, type: 'n', contents: [
        { id: 'horse', type: 'n' }, { id: 'escort', type: 'n' }
    ] }];
    state.board[4][5] = [{ id: 'enemy', player: 2, type: 'p',
        contents: [{ id: 'enemy-unit', type: 'p' }] }];
    state.resourceSites = [{ type: 'wood', province: 5, square: [4, 4] }];
    state.resources[0].wood = 0;
    state.missions.missions = [{ kind: 'attack-player', status: 'active', targetPlayer: 2, points: 6 }];
    assert(bots.plan(state).some(order => order.pieceId === 'raider' && order.to[1] === 5),
        'A valuable achievable mission can outweigh remaining on an ordinary raid site');
    state.board[4][5][0].contents.push(
        { id: 'enemy-2', type: 'p' }, { id: 'enemy-3', type: 'p' }, { id: 'enemy-4', type: 'p' });
    assert(!bots.plan(state).some(order => order.pieceId === 'raider' &&
        order.to[0] === 4 && order.to[1] === 5),
        'The bot does not attack a visibly stronger army');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[5][5] = [{ id: 'hunter', player: 1, type: 'n', contents: [
        { id: 'hunter-1', type: 'n' }, { id: 'hunter-2', type: 'n' },
        { id: 'hunter-3', type: 'p' }, { id: 'hunter-4', type: 'b' }
    ] }];
    state.board[5][6] = [{ id: 'prey', player: 2, type: 'p',
        contents: [{ id: 'prey-unit', type: 'p' }] }];
    state.objectives = [{ kind: 'executioner', points: 6 }];
    assert(bots.plan(state).some(order => order.pieceId === 'hunter' &&
        order.to[0] === 5 && order.to[1] === 6),
    'Executioner bots pursue a visible, favorable enemy battle');
    state.board[5][6][0].player = 0;
    assert(!bots.plan(state).some(order => order.pieceId === 'hunter' &&
        order.to[0] === 5 && order.to[1] === 6),
    'Executioner bots do not hunt rebels, whose units cannot be executed');
    state.board[5][6][0].player = 2;
    state.activePlayers = [true, false, true, false];
    state.eliminated = [false, true, false, true];
    assert(!bots.plan(state).some(order => order.pieceId === 'hunter' &&
        order.to[0] === 5 && order.to[1] === 6),
    'Executioner does not pursue a target whose player is inactive or eliminated');
    state.activePlayers = [true, true, true, false];
    state.eliminated = [false, false, false, true];
    state.diplomacy = [{ players: [0, 1], status: 'allied' }];
    assert(!bots.plan(state).some(order => order.pieceId === 'hunter' &&
        order.to[0] === 5 && order.to[1] === 6),
    'Executioner does not pursue an allied player');
    state.diplomacy = [{ players: [0, 1], status: 'war' }];
    state.objectives.push({ kind: 'pacifist', completed: true, attackedPlayer: false });
    assert(!bots.plan(state).some(order => order.pieceId === 'hunter' &&
        order.to[0] === 5 && order.to[1] === 6),
    'Executioner does not direct a Pacifist bot into a voluntary enemy battle');
    state.objectives = [{ kind: 'executioner', points: 6, completed: true }];
    assert(!bots.plan(state).some(order => order.pieceId === 'hunter' &&
        order.to[0] === 5 && order.to[1] === 6),
    'A currently scored Executioner lead does not receive unearned target priority');
    state.objectives = [{ kind: 'executioner', points: 6, completed: false }];
    state.board[5][6][0].inspectable = false;
    assert(!bots.plan(state).some(order => order.pieceId === 'hunter' &&
        order.to[0] === 5 && order.to[1] === 6),
    'Executioner does not infer a capturable combatant from concealed contents');
    state.board[5][6][0].inspectable = true;
    state.board[5][6][0].contents[0].prisonerOf = 2;
    assert(!bots.plan(state).some(order => order.pieceId === 'hunter' &&
        order.to[0] === 5 && order.to[1] === 6),
    'Executioner does not pursue a prisoner-only enemy stack with no capturable combatant');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[4][4] = [{ id: 'homewrecker-army', player: 1, type: 'p',
        contents: [{ id: 'homewrecker-pawn', type: 'p' }, { id: 'homewrecker-horse', type: 'n' }] }];
    state.board[4][3] = [{ id: 'near-rebel', player: 0, type: 'r',
        contents: [{ id: 'near-rebel-tower', type: 'r', castleId: 'near-rebel-tower', gate: [0, 1] }] }];
    state.board[4][5] = [{ id: 'target-castle', player: 2, type: 'r',
        contents: [{ id: 'target-tower', type: 'r', castleId: 'target-tower', gate: [0, -1] }] }];
    state.objectives = [{ kind: 'homewrecker', targetPlayer: 2, points: 10 }];
    const order = bots.plan(state).find(entry => entry.pieceId === 'homewrecker-army');
    assert(order && order.to[0] === 4 && order.to[1] === 5,
        'Homewrecker bots prioritize the named opponent castle over opportunistic rebel castles');
    state.objectives[0].completed = true;
    assert(!bots.plan(state).goalAssignments.some(assignment =>
        assignment.assignmentKey === 'objective:0'),
    'A completed Homewrecker objective creates no redundant named-Castle assignment');
    state.objectives[0].completed = false;
    state.diplomacy = [{ players: [0, 1], status: 'allied' }];
    assert(!bots.plan(state).goalAssignments.some(assignment =>
        assignment.assignmentKey === 'objective:0'),
    'Homewrecker does not pursue a now-allied target');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[4][4] = [{ id: 'monopolist-army', player: 1, type: 'p',
        contents: [{ id: 'monopolist-pawn', type: 'p' }] }];
    state.board[4][3] = [{ id: 'near-rebel', player: 0, type: 'r',
        contents: [{ id: 'near-rebel-tower', type: 'r', castleId: 'near-rebel-tower', gate: [0, 1] }] }];
    state.board[4][5] = [{ id: 'resource-castle', player: 2, type: 'r',
        contents: [{ id: 'resource-tower', type: 'r', castleId: 'resource-tower', gate: [0, -1] }] }];
    state.provinceOwners[1] = 2;
    state.resourceSites = [{ type: 'gold', province: 1, square: [4, 5] }];
    state.provinceCells = Array(12 * 12).fill(0);
    state.provinceCells[4 * 12 + 5] = 1;
    state.objectives = [{ kind: 'monopolist', resourceTypes: ['gold', 'wood'], points: 10 }];
    const order = bots.plan(state).find(entry => entry.pieceId === 'monopolist-army');
    assert(order && order.to[0] === 4 && order.to[1] === 5,
        'Monopolist bots target a castle in a province with an assigned resource site');
    state.objectives = [{ kind: 'monopolist', resourceType: 'gold', points: 10 }];
    const legacyOrder = bots.plan(state).find(entry => entry.pieceId === 'monopolist-army');
    assert(legacyOrder && legacyOrder.to[0] === 4 && legacyOrder.to[1] === 5,
        'Legacy singular-resource Monopolist objectives still value their site Castle');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[4][4] = [{ id: 'monopoly-raider', player: 1, type: 'p',
        contents: [{ id: 'monopoly-pawn', type: 'p' }] }];
    state.board[4][5] = [{ id: 'monopoly-tower', player: 2, type: 'r',
        contents: [{ id: 'hostile-tower', type: 'r', castleId: 'hostile-tower', gate: [0, -1] }] }];
    state.resourceSites = [
        { type: 'gold', province: 5, square: [4, 4] },
        { type: 'wood', province: 0, square: [0, 0] }
    ];
    state.provinceOwners[5] = 2;
    state.objectives = [{ kind: 'monopolist', resourceTypes: ['gold', 'wood'], points: 12 }];
    const plan = () => bots.plan(state);
    const towardControl = () => plan().goalAssignments.some(assignment =>
        assignment.assignmentKey === 'objective:0' && assignment.square.join(':') === '4:5');
    assert(towardControl(), 'An ordinary raider leaves production to pursue the hostile Tower controlling its site');
    assert(plan().some(order => order.pieceId === 'monopoly-raider' &&
        order.to.join(':') === '4:5' && !order.isUnmerge),
    'The proposed Tower attack is a whole-stack siege, not an occupation of the site');
    state.resourceSites[0].square = [5, 5];
    state.resourceSites.push({ type: 'stone', province: 5, square: [4, 4] });
    state.biomes[5][5] = 'mountain';
    assert(towardControl(), 'An inaccessible site does not block control through its accessible Tower');
    state.biomes[5][5] = 'plains';
    state.resourceSites.pop();
    state.resourceSites[0].square = [4, 4];
    state.board[4][5][0].player = 0;
    assert(towardControl(), 'A rebel Tower can also block control of an assigned site');
    state.board[4][5][0].player = 2;
    state.diplomacy[0].status = 'allied';
    assert(!towardControl(), 'An allied Tower is not a legal Monopolist siege target');
    state.diplomacy[0].status = 'war';
    state.objectives.push({ kind: 'pacifist', attackedPlayer: false });
    assert(!towardControl(), 'Pacifist prevents a voluntary siege of a player Tower');
    state.objectives.pop();
    state.board[5][4] = [{ id: 'allied-tower', player: 3, type: 'r',
        contents: [{ id: 'allied-tower-unit', type: 'r', gate: [-1, 0] }] }];
    state.diplomacy.push({ players: [0, 2], status: 'allied' });
    assert(!towardControl(), 'Capturing a hostile Tower cannot establish control while an allied Tower remains');
    state.board[5][4] = [];
    state.resourceSites[0].type = 'stone';
    assert(!towardControl(), 'A site that no longer has an assigned type does not create a control goal');
    state.resourceSites[0].type = 'gold';
    state.resourceSites[0].province = 6;
    assert(!towardControl(), 'A site reassigned to another province does not value the old Tower');
    state.resourceSites[0].province = 5;
    const savedTower = state.board[4][5];
    state.board[4][5] = [];
    assert(!towardControl(), 'A Towerless province cannot become owned by occupying its site');
    state.board[4][5] = savedTower;
    state.provinceOwners[5] = 1;
    assert(!towardControl(), 'A province already reported as owned does not receive a stale control goal');
    state.provinceOwners[5] = 2;
    state.objectives[0].completed = true;
    assert(!towardControl(), 'A scored Monopolist objective does not pursue stale control goals');
    state.objectives[0].completed = false;
    state.resources[0].wood = 0;
    assert(!towardControl(), 'A raider does not leave for an unaffordable siege');
    state.resources[0].wood = 5;
    state.board[4][4][0].contents[0].type = 'n';
    assert(!towardControl(), 'A Horse alone cannot leave a raid to start a Tower siege');
    state.board[4][4][0].contents[0].type = 'p';
    state.missions.missions = [{ kind: 'no-siege-castle', status: 'active', castleId: 'hostile-tower' }];
    assert(!towardControl(), 'A no-siege mission prevents the objective from displacing the raid');
    state.missions.missions = [{ kind: 'raid-count', status: 'active', targetPlayer: 2,
        resourceType: 'gold', province: 5, square: [4, 4], required: 4, points: 3 }];
    assert(!towardControl(), 'A viable raid mission retains its assigned raider');
    state.missions.missions = [];
    state.immobilized = true;
    assert(!towardControl(), 'Immobilization prevents the control order');
    state.immobilized = false;
    state.board[4][5][0].contents[0].gate = [0, 1];
    for (const [row, column] of [[3, 5], [3, 6], [3, 7], [4, 6], [4, 7], [5, 5], [5, 6], [5, 7]]) {
        state.biomes[row][column] = 'mountain';
    }
    assert(!towardControl(), 'An inaccessible Tower gate does not displace the raid');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[4][3] = [{ id: 'conquer-army', player: 1, type: 'p',
        contents: [{ id: 'conquer-pawn', type: 'p' }] }];
    state.board[4][0] = [];
    state.board[4][5] = [{ id: 'named-castle', player: 2, type: 'r',
        contents: [{ id: 'named-tower', type: 'r', castleId: 'named-castle', gate: [0, -1] }] }];
    state.provinceCells = Array(12 * 12).fill(0);
    state.provinceOwners[0] = 2;
    state.objectives = [{ kind: 'conquer', castleId: 'named-castle',
        castlePlayer: 2, points: 12, completed: false }];
    const hasNamedGoal = () => bots.plan(state).goalAssignments.some(assignment =>
        assignment.assignmentKey === 'objective:0' && assignment.square.join(':') === '4:5');
    assert(hasNamedGoal(), 'Conquer assigns movement toward its named hostile Castle');
    assert(bots.plan(state).some(order => order.pieceId === 'conquer-army' &&
        order.to.join(':') === '4:4'),
    'Conquer proposes a legal gate-directed movement order toward its named Tower');

    state.diplomacy = [{ players: [0, 1], status: 'allied' }];
    assert(!hasNamedGoal(), 'Conquer does not attack a now-allied target');
    state.diplomacy = [{ players: [0, 1], status: 'war' }];
    state.activePlayers = [true, false, true, false];
    assert(!hasNamedGoal(), 'Conquer stops pursuing a publicly eliminated target player');
    state.activePlayers = [true, true, true, false];
    state.objectives[0].castleId = undefined;
    assert(!hasNamedGoal(), 'A Conquer snapshot without a Castle ID does not target arbitrary Towers');
    state.objectives[0].castleId = 'stale-castle';
    assert(!hasNamedGoal(), 'A stale named Castle ID does not redirect Conquer to another Tower');
    state.objectives[0].castleId = 'named-castle';
    state.objectives[0].completed = true;
    assert(!hasNamedGoal(), 'A completed Conquer objective creates no redundant named-Castle assignment');
    state.objectives[0].completed = false;
    state.board[4][5][0].player = 1;
    assert(!hasNamedGoal(), 'Capturing the named Castle removes its hostile movement goal');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[4][4] = [{ id: 'safety-raider', player: 1, type: 'p',
        contents: [{ id: 'safety-pawn', type: 'p' }] }];
    state.board[4][5] = [{ id: 'safety-guard', player: 2, type: 'p',
        contents: Array.from({ length: 20 }, (_, i) => ({ id: `safety-guard-${i}`, type: 'p' })) }];
    state.board[4][6] = [{ id: 'safety-tower', player: 2, type: 'r',
        contents: [{ id: 'safety-tower-unit', type: 'r', gate: [0, -1] }] }];
    state.provinceCells = Array(144).fill(5);
    state.resourceSites = [{ type: 'gold', province: 5, square: [4, 4] }];
    state.provinceOwners[5] = 2;
    state.objectives = [{ kind: 'monopolist', resourceTypes: ['gold', 'wood'], points: 12 }];
    for (const [row, column] of [[3, 3], [3, 4], [3, 5], [4, 3], [5, 3], [5, 4], [5, 5]]) {
        state.biomes[row][column] = 'mountain';
    }
    assert(!bots.plan(state).some(order => order.pieceId === 'safety-raider' &&
        order.to.join(':') === '4:5'),
    'Monopolist does not attack a visibly overwhelming army to reach a Tower');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[5][5] = [{ id: 'objective-hunter', player: 1, type: 'n', contents: [
        { id: 'hunter-1', type: 'n' }, { id: 'hunter-2', type: 'n' },
        { id: 'hunter-3', type: 'p' }, { id: 'hunter-4', type: 'b' }
    ] }];
    state.board[5][6] = [{ id: 'objective-target', player: 2, type: 'p', contents: [
        { id: 'named-target', type: 'q' }, { id: 'target-guard', type: 'p' }
    ] }];
    state.objectives = [{ kind: 'death', targetPlayer: 2, unitId: 'named-target',
        points: 10, completed: false }];
    assert(bots.plan(state).some(order => order.pieceId === 'objective-hunter' &&
        order.to[0] === 5 && order.to[1] === 6),
    'Death-objective bots pursue the visible named target');
    state.objectives[0].unitId = undefined;
    assert(!bots.plan(state).goalAssignments.some(assignment =>
        assignment.assignmentKey === 'objective:0'),
    'A legacy Death snapshot without its named unit does not create a speculative target');
    state.objectives[0].unitId = 'named-target';
    state.activePlayers = [true, false, true, false];
    assert(!bots.plan(state).goalAssignments.some(assignment =>
        assignment.assignmentKey === 'objective:0'),
    'A Death objective does not pursue a target whose player is publicly eliminated');
    delete state.activePlayers;
    state.objectives[0].completed = true;
    assert(!bots.plan(state).goalAssignments.some(assignment =>
        assignment.assignmentKey === 'objective:0'),
    'A completed Death objective does not pursue a stale target');
    state.objectives = [{ kind: 'protector', targetPlayer: 2, points: 10, completed: false }];
    assert(bots.plan(state).some(order => order.pieceId === 'objective-hunter' &&
        order.to[0] === 5 && order.to[1] === 6),
    'Legacy Protector objectives pursue the named player for elimination');
    state.objectives[0].completed = true;
    assert(!bots.plan(state).goalAssignments.some(assignment =>
        assignment.assignmentKey === 'objective:0'),
    'A completed Protector objective does not pursue a stale player target');
    state.objectives = [{ kind: 'defeat', targetPlayer: 2, points: 10, completed: false }];
    assert(bots.plan(state).some(order => order.pieceId === 'objective-hunter' &&
        order.to[0] === 5 && order.to[1] === 6),
    'Defeat-objective bots pursue the named opponent army');
    state.objectives[0].completed = true;
    assert(!bots.plan(state).goalAssignments.some(assignment =>
        assignment.assignmentKey === 'objective:0'),
    'A completed Defeat objective does not pursue a stale player target');
}
{
    const state = fixture();
    state.board[1][1][0].contents.push({ id: 'executioner-captive', type: 'q', prisonerOf: 1 });
    state.objectives = [{ kind: 'executioner', points: 5 }];
    assert(bots.plan(state).some(order => order.unitId === 'executioner-captive' &&
        order.prisonerAction === 'execute'),
    'Executioner bots execute a held prisoner when no higher-priority mission conflicts');
    state.missions.missions = [{ kind: 'hold-prisoner', status: 'active',
        targetUnit: { id: 'executioner-captive' }, points: 3 }];
    assert(!bots.plan(state).some(order => order.unitId === 'executioner-captive' &&
        order.prisonerAction),
    'Executioner bots preserve a prisoner needed for a higher-priority mission');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[2][2] = [{ id: 'rescuer', player: 1, type: 'n',
        contents: [{ id: 'rescuer-unit', type: 'n' }] }];
    state.board[2][4] = [{ id: 'captor', player: 3, type: 'p', contents: [
        { id: 'guard', type: 'p' },
        { id: 'enemy-royal', type: 'q', originalPlayer: 2, prisonerOf: 3 }
    ] }];
    state.missions.missions = [{ kind: 'hold-prisoner', status: 'active', targetPlayer: 2,
        targetUnit: { id: 'enemy-royal' } }];
    assert(bots.plan(state).some(order => order.pieceId === 'rescuer' && order.to[1] > 2),
        'Bots can pursue a visible mission royal held by a third player');
    state.board[2][4][0].contents[1].originalPlayer = 4;
    assert(!bots.plan(state).some(order => order.pieceId === 'rescuer' && order.to[1] > 2),
        'A hold-prisoner mission does not pursue a captive with a different original owner');
    state.board[2][4][0].contents[1].originalPlayer = 2;
    state.board[2][4][0].inspectable = false;
    assert(!bots.plan(state).some(order => order.pieceId === 'rescuer' && order.to[1] > 2),
        'A hold-prisoner mission does not infer a target inside an uninspectable stack');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[2][2] = [{ id: 'hunter', player: 1, type: 'n',
        contents: [{ id: 'hunter-unit', type: 'n' }] }];
    state.board[2][4] = [{ id: 'target', player: 2, type: 'q', inspectable: true,
        contents: [{ id: 'target-royal', player: 2, type: 'q' }] }];
    state.round = 4;
    state.missions.expiresRound = 12;
    const mission = { kind: 'hold-prisoner', status: 'active', targetPlayer: 2,
        targetUnit: { id: 'target-royal' }, streak: 7, points: 10 };
    state.missions.missions = [mission];
    const goal = { square: [2, 4], weight: 35, mission };
    assert(bots.scoreGoal(state, goal, 1, null) > 0,
        'An immediate capture can still complete eight custody rounds at the deadline');
    const oldStreakValue = bots.scoreGoal(state, goal, 1, null);
    mission.streak = 0;
    assert.equal(bots.scoreGoal(state, goal, 1, null), oldStreakValue,
        'An earlier custody streak does not increase the value of recapturing a target');
    mission.streak = 7;
    assert.equal(bots.scoreGoal(state, goal, 2, null), 0,
        'An expiring prisoner hold discounts previous custody and cannot finish after a two-round pursuit');
    assert(!bots.plan(state).goalAssignments.some(entry => entry.assignmentKey === 'mission:0'),
        'A bot does not pursue a prisoner hold that cannot finish before removal');
    state.missions.missions.push({ kind: 'stay-still', status: 'active',
        targetUnit: { id: 'unused' } });
    assert(bots.scoreGoal(state, goal, 2, null) > 0,
        'A prisoner hold that carries over remains eligible despite the current deadline');
    assert(bots.plan(state).goalAssignments.some(entry => entry.assignmentKey === 'mission:0'),
        'A bot can pursue a visible target for a carryover prisoner hold');
    mission.status = 'completed';
    assert(!bots.plan(state).goalAssignments.some(entry => entry.assignmentKey === 'mission:0'),
        'A completed prisoner hold no longer assigns a hunter');
}
for (const kind of ['attack-unit', 'kill-unit', 'capture-unit', 'kill-royal',
    'hold-prisoner', 'free-prisoner']) {
    for (const targetUnit of [undefined, {}]) {
        const state = fixture();
        state.board[1][1] = [];
        state.board[1][5] = [];
        state.board[2][2] = [{ id: 'scout', player: 1, type: 'b',
            contents: [{ id: 'scout-unit', player: 1, type: 'b' }] }];
        state.board[2][4] = [{ id: 'unknown-enemy', player: 2, type: 'p',
            inspectable: false, contents: [{ id: 'unknown', player: 2, type: 'p' }] }];
        state.missions.missions = [{ kind, status: 'active', targetPlayer: 2,
            targetUnit, points: 10 }];
        assert(!bots.plan(state).goalAssignments.some(entry => entry.assignmentKey === 'mission:0'),
            `${kind} with no target ID does not invent an enemy target or scouting goal`);
    }
}
{
    const state = fixture();
    state.board[1][2] = [{ id: 'blocker', player: 1, type: 'n',
        contents: [{ id: 'blocker-unit', type: 'n' }] }];
    state.missions.missions = [{ kind: 'hold-nearby', status: 'active',
        targetUnit: { id: 'blocker-unit' }, square: [1, 2] }];
    const plan = bots.plan(state);
    const transfer = plan.find(order => order.pieceId === 'castle');
    assert(transfer?.isUnmerge && transfer.transfer && transfer.mergeWithPieceId === 'blocker',
        'A friendly gate blocker is a legal intermediate transfer toward a Castle goal');
    assert(!plan.some(order => order.pieceId === 'blocker') &&
        !transfer.unitIds.includes('blocker-unit'),
    'The intermediate transfer does not move the unit maintaining its exact-square hold');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[2][2] = [{ id: 'traveller', player: 1, type: 'n',
        contents: [{ id: 'traveller-unit', type: 'n' }] }];
    state.board[1][3] = [{ id: 'strong-army', player: 2, type: 'p', contents: [
        { id: 'e1', type: 'p' }, { id: 'e2', type: 'p' }, { id: 'e3', type: 'p' }
    ] }];
    state.missions.missions = [{ kind: 'hold-nearby', status: 'active',
        targetUnit: { id: 'traveller-unit' }, square: [2, 4] }];
    const order = bots.plan(state).find(entry => entry.pieceId === 'traveller');
    assert(order && (order.to[0] !== 1 || order.to[1] !== 3),
        'Bots find an alternate first step around a visibly stronger army');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[2][2] = [{ id: 'holding-group', player: 1, type: 'n', contents: [
        { id: 'holder', type: 'n' }, { id: 'traveller', type: 'b' }
    ] }];
    state.missions.missions = [
        { kind: 'hold-province', status: 'active', targetUnit: { id: 'holder' }, province: 0 },
        { kind: 'hold-province', status: 'active', targetUnit: { id: 'traveller' }, province: 5 }
    ];
    const order = bots.plan(state).find(entry => entry.sourcePieceId === 'holding-group');
    assert(order && order.unitIds.length === 1 && order.unitIds[0] === 'traveller',
        'A unit already holding its province stays while the other pursues its mission');
}
{
    const state = fixture();
    state.board = Array.from({ length: 12 }, () =>
        Array.from({ length: 12 }, () => []));
    const map = vm.runInContext(
        'getTerritoryMap(12, undefined, "legacy", "same")', context);
    const sourceIndex = Array.from(map.provinceCells).findIndex(value => value === 5);
    const source = [Math.floor(sourceIndex / 12), sourceIndex % 12];
    state.board[source[0]][source[1]] = [{ id: 'returning-unit', player: 1, type: 'n',
        contents: [{ id: 'returning-horse', type: 'n' }] }];
    state.provinceOwners = Array(16).fill(null);
    state.provinceOwners[0] = 1;
    state.missions.missions = [{ kind: 'return-unit', status: 'active',
        targetUnit: { id: 'returning-horse' }, province: 0 }];
    const returning = bots.plan(state);
    assert(returning.goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'A named owned unit receives a route to its current bot-owned destination');
    state.round = 12;
    state.missions.expiresRound = 12;
    assert(!bots.plan(state).goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'An expiring return mission does not divert a unit when the destination is too far away');
    state.missions.missions.push({ kind: 'stay-still', status: 'active',
        targetUnit: { id: 'missing-unit' }, required: 2 });
    assert(bots.plan(state).goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'The same return mission remains eligible when it carries over');
    state.round = 1;
    state.missions.missions.pop();
    delete state.missions.expiresRound;
    state.provinceOwners[0] = 2;
    assert(!bots.plan(state).goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'A return mission is not pursued after its destination province changes owner');
    state.provinceOwners[0] = 1;
    state.board[source[0]][source[1]] = [];
    state.board[1][5] = [{ id: 'captor', player: 2, type: 'p',
        contents: [{ id: 'returning-horse', type: 'n', prisonerOf: 2 }] }];
    assert(!bots.plan(state).goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'A missing or captured named unit does not redirect an unrelated bot army');
}
{
    const state = fixture();
    state.board = Array.from({ length: 12 }, () =>
        Array.from({ length: 12 }, () => []));
    const map = vm.runInContext(
        'getTerritoryMap(12, undefined, "legacy", "same")', context);
    const sourceIndex = Array.from(map.provinceCells).findIndex(value => value === 0);
    const source = [Math.floor(sourceIndex / 12), sourceIndex % 12];
    state.board[source[0]][source[1]] = [{ id: 'province-traveller', player: 1, type: 'n',
        contents: [{ id: 'province-horse', type: 'n' }] }];
    state.provinceOwners = Array(16).fill(null);
    state.provinceOwners[5] = 2;
    state.activePlayers = [true, true, true, false];
    state.eliminated = [false, false, false, true];
    const mission = { kind: 'enter-enemy-province', status: 'active', targetPlayer: 2,
        targetUnit: { id: 'province-horse' }, province: 5 };
    state.missions.missions = [mission];
    assert(bots.plan(state).goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'A named unit pursues a currently active opponent-owned province');
    state.round = 12;
    state.missions.expiresRound = 12;
    assert(!bots.plan(state).goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'An expiring enemy-province mission does not divert a unit from too far away');
    state.missions.missions.push({ kind: 'stay-still', status: 'active',
        targetUnit: { id: 'missing-unit' }, required: 2 });
    assert(bots.plan(state).goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'The same enemy-province mission remains eligible when it carries over');
    state.round = 1;
    state.missions.missions.pop();
    delete state.missions.expiresRound;
    state.provinceOwners[5] = 3;
    assert(!bots.plan(state).goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'A province that no longer belongs to the named opponent is stale');
    state.provinceOwners[5] = 2;
    state.eliminated[1] = true;
    assert(!bots.plan(state).goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'A mission does not treat an eliminated player as an active enemy');
    state.eliminated[1] = false;
    state.diplomacy = [{ players: [0, 1], status: 'allied' }];
    assert(!bots.plan(state).goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'A mission stops pursuing an opponent that became an ally');
    state.diplomacy = [{ players: [0, 1], status: 'war' }];
    state.board[source[0]][source[1]] = [];
    state.board[1][5] = [{ id: 'captor', player: 2, type: 'p',
        contents: [{ id: 'province-horse', type: 'n', prisonerOf: 2 }] }];
    assert(!bots.plan(state).goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'A missing or captured named unit does not keep an enemy-province goal active');
}
{
    const state = fixture();
    state.board = Array.from({ length: 12 }, () =>
        Array.from({ length: 12 }, () => []));
    const map = vm.runInContext(
        'getTerritoryMap(12, undefined, "legacy", "same")', context);
    const provinceAt = ([r, c]) => map.provinceCells[r * 12 + c];
    const start = Array.from(map.provinceCells).findIndex(value => value === 5);
    const source = [Math.floor(start / 12), start % 12];
    state.board[source[0]][source[1]] = [{ id: 'fallback-runner', player: 1, type: 'n',
        contents: [{ id: 'fallback-horse', type: 'n' }] }];
    state.provinceOwners = Array(16).fill(null);
    state.provinceOwners[0] = 1;
    state.missions.missions = [{ kind: 'fallback', status: 'active', all: false,
        units: [{ id: 'fallback-horse' }] }];
    const route = bots.plan(state);
    assert(route.goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0') &&
        route.goalAssignments.every(assignment => provinceAt(assignment.square) === 0),
    'Fallback sends only its selected unit toward a currently owned safe destination province');
    const destination = route.goalAssignments[0].square;
    state.board[destination[0]][destination[1]] = state.board[source[0]][source[1]];
    state.board[source[0]][source[1]] = [];
    assert(!bots.plan(state).some(order => order.pieceId === 'fallback-runner'),
        'A selected unit already in owned territory is not moved again for fallback');
    state.provinceOwners[0] = 2;
    assert(!bots.plan(state).goalAssignments.some(assignment => assignment.assignmentKey === 'mission:0'),
        'Fallback does not send units to a province that is no longer bot-owned');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[5][5] = [{ id: 'attacker', player: 1, type: 'p',
        contents: [{ id: 'attacker-unit', type: 'p' }] }];
    state.board[5][6] = [{ id: 'defender', player: 2, type: 'p',
        contents: [{ id: 'defender-unit', type: 'p', experience: 3, armour: 3 }] }];
    state.missions.missions = [{ kind: 'attack-player', targetPlayer: 2, status: 'active' }];
    for (let r = 4; r <= 6; r++) for (let c = 4; c <= 6; c++) {
        if (!(r === 5 && (c === 5 || c === 6))) state.biomes[r][c] = 'mountain';
    }
    assert(!bots.plan(state).some(order => order.pieceId === 'attacker'),
        'Bots avoid an equal-sized but better-equipped visible defender');
    state.board[5][5][0].contents.push({ id: 'escort', type: 'p' });
    assert(!bots.plan(state).some(order => order.pieceId === 'attacker'),
        'A +30% size bonus only cancels the defender\'s +30% equipment bonus');
    state.board[5][5][0].contents.push({ id: 'second-escort', type: 'p' });
    assert(bots.plan(state).some(order => order.pieceId === 'attacker' && order.to[1] === 6),
        'A +52% size bonus overcomes the equipment bonus and passes the bot attack threshold');
    state.board[5][5][0].contents.push({ id: 'third-escort', type: 'p' });
    assert(bots.plan(state).some(order => order.pieceId === 'attacker' && order.to[1] === 6),
        'Bots engage when the actual battle calculation favors their larger army');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[5][3] = [{ id: 'scout', player: 1, type: 'b',
        contents: [{ id: 'bishop', type: 'b' }] }];
    state.board[5][7] = [{ id: 'unknown', player: 2, type: 'p', inspectable: false,
        contents: [{ id: 'visible:5:7:2:0', type: 'p' }] }];
    state.missions.missions = [{ kind: 'kill-unit', status: 'active', targetPlayer: 2,
        targetUnit: { id: 'secret-target' } }];
    assert(!bots.plan(state).some(entry => entry.pieceId === 'scout'),
        'A kill-unit mission does not infer a missing target location or state');
    state.board[5][7] = [{ id: 'captor', player: 2, type: 'p', inspectable: true,
        contents: [{ id: 'guard', type: 'p' }, { id: 'secret-target', type: 'n',
            prisonerOf: 2, originalPlayer: 3 }] }];
    assert(!bots.plan(state).some(entry => entry.pieceId === 'scout'),
        'A kill-unit mission does not pursue a target currently held prisoner');
    state.board[5][7] = [{ id: 'target', player: 2, type: 'p', inspectable: true,
        contents: [{ id: 'secret-target', type: 'n' }] }];
    const targetOrder = bots.plan(state).find(entry => entry.pieceId === 'scout');
    assert(targetOrder && targetOrder.to[1] > 3 && targetOrder.to[1] < 7,
        'A kill-unit mission pursues the exact visible, living target');
    state.missions.missions = [{ kind: 'attack-unit', status: 'active', targetPlayer: 2,
        targetUnit: { id: 'secret-target' } }];
    state.board[5][7][0].contents[0].prisonerOf = 2;
    assert(!bots.plan(state).some(entry => entry.pieceId === 'scout'),
        'An attack-unit mission does not pursue a captured target as if it were attackable');
    state.missions.missions = [{ kind: 'kill-royal', status: 'active', targetPlayer: 2,
        targetUnit: { id: 'hidden-royal' } }];
    state.board[5][7] = [{ id: 'unknown-royal-stack', player: 2, type: 'p',
        inspectable: false, contents: [{ id: 'visible:5:7:2:0', type: 'p' }] }];
    assert(!bots.plan(state).some(entry => entry.pieceId === 'scout'),
        'A kill-royal mission does not infer a hidden Royal location or defender state');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[5][3] = [{ id: 'capture-hunter', player: 1, type: 'b',
        contents: [{ id: 'capture-bishop', type: 'b' }] }];
    state.board[5][7] = [{ id: 'named-target', player: 2, type: 'p', inspectable: true,
        contents: [{ id: 'named-captive', type: 'n' }] }];
    state.board[5][8] = [{ id: 'other-target', player: 3, type: 'p', inspectable: true,
        contents: [{ id: 'other-unit', type: 'p' }] }];
    state.missions.missions = [{ kind: 'capture-unit', status: 'active', targetPlayer: 2,
        targetUnit: { id: 'named-captive' } }];
    assert(bots.plan(state).some(order => order.pieceId === 'capture-hunter' &&
        order.to[0] === 5 && order.to[1] > 3 && order.to[1] <= 7),
    'A capture mission pursues its named target while it remains capturable by the bot');
    state.board[5][7][0].contents[0].prisonerOf = 3;
    state.board[5][7][0].contents[0].originalPlayer = 2;
    assert(!bots.plan(state).some(order => order.pieceId === 'capture-hunter'),
        'A capture mission does not attack a different captor as if it could recapture the named target');

    const captive = { id: 'named-captive', type: 'n', player: 2 };
    const capture = { kind: 'capture-unit', status: 'active', targetPlayer: 2,
        targetUnit: { id: captive.id }, points: 4 };
    const kill = { kind: 'kill-unit', status: 'active', targetPlayer: 2,
        targetUnit: { id: captive.id }, points: 3 };
    state.missions = { startRound: 1, expiresRound: 12, missions: [capture, kill] };
    assert.equal(bots.captureFate(state, captive), 'keep',
        'A capture mission reward can justify retaining its named target');
    capture.points = 2;
    assert.equal(bots.captureFate(state, captive), 'execute',
        'A higher-value kill mission can outweigh the capture mission reward');
    capture.points = 10;
    capture.triggered = true;
    assert.equal(bots.captureFate(state, captive), 'execute',
        'A triggered capture event no longer blocks a more valuable kill');
    capture.triggered = false;
    state.missions.expiresRound = 0;
    assert.equal(bots.captureFate(state, captive), 'keep',
        'Neither capture nor kill missions influence a decision after their batch expires');
    state.missions.expiresRound = 12;
    capture.targetPlayer = 3;
    assert.equal(bots.captureFate(state, captive), 'execute',
        'A capture mission for a different original owner does not reward keeping this captive');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[5][5] = [{ id: 'royal-hunter', player: 1, type: 'p',
        contents: [{ id: 'hunter-unit', type: 'p' }] }];
    state.board[5][6] = [{ id: 'royal-guard', player: 2, type: 'p', contents: [
        { id: 'enemy-king', player: 2, type: 'k' },
        { id: 'experienced-guard', player: 2, type: 'p', experience: 3, armour: 3 }
    ] }];
    state.missions.missions = [{ kind: 'kill-royal', status: 'active', targetPlayer: 2,
        targetUnit: { id: 'enemy-king' }, points: 6 }];
    for (let r = 4; r <= 6; r++) for (let c = 4; c <= 6; c++) {
        if (!(r === 5 && (c === 5 || c === 6))) state.biomes[r][c] = 'mountain';
    }
    assert(!bots.plan(state).some(order => order.pieceId === 'royal-hunter'),
        'A kill-royal reward does not override poor odds against visible Royal defenders');
    state.board[5][5][0].contents.push(...Array.from({ length: 10 }, (_, index) => ({
        id: `hunter-escort-${index}`, type: 'p'
    })));
    const order = bots.plan(state).find(entry => entry.pieceId === 'royal-hunter');
    assert(order && order.to[0] === 5 && order.to[1] === 6,
        'A kill-royal mission can approach when visible battle odds become favorable');
    state.board[5][6][0].player = 3;
    state.board[5][6][0].contents[0].originalPlayer = 2;
    state.board[5][6][0].contents[0].prisonerOf = 3;
    assert(!bots.plan(state).some(entry => entry.pieceId === 'royal-hunter' &&
        entry.to[0] === 5 && entry.to[1] === 6),
    'A kill-royal mission does not treat a captured Royal as a valid battle target');
    state.board[5][5][0].contents.push({ id: 'hunter-king', type: 'k' });
    assert(!bots.plan(state).some(entry => entry.pieceId === 'royal-hunter' &&
        entry.to[0] === 5 && entry.to[1] === 6),
    'A kill-royal reward does not commit the bot own Royal stack to a battle with no safe retreat');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[5][3] = [{ id: 'scout', player: 1, type: 'b',
        contents: [{ id: 'bishop', type: 'b' }] }];
    state.board[5][7] = [{ id: 'unknown', player: 2, type: 'p', inspectable: false,
        contents: [{ id: 'visible:5:7:2:0', type: 'p' }] }];
    state.objectives = [{ kind: 'plotter', targetPlayer: 2,
        royalUnits: [{ id: 'enemy-king', type: 'k' }, { id: 'enemy-queen', type: 'q' }] }];
    state.board[5][7] = [{ id: 'visible-royals', player: 2, type: 'p', contents: [
        { id: 'enemy-king', type: 'k' }, { id: 'enemy-queen', type: 'q' }
    ] }];
    const visibleRoyalPlan = bots.plan(state);
    assert(visibleRoyalPlan.goalAssignments.some(assignment =>
        assignment.assignmentKey === 'objective:0' && assignment.square.join(':') === '5:7'),
    'Plotter assigns movement to its named visible enemy Royals');
    state.board[5][7] = [{ id: 'unknown', player: 2, type: 'p', inspectable: false,
        contents: [{ id: 'visible:5:7:2:0', type: 'p' }] }];
    assert(bots.plan(state).some(order => order.pieceId === 'scout' && order.to[1] > 3),
        'Plotter scouts visible but uninspectable enemy stacks');
    state.board[5][7] = [];
    state.board[5][6] = [{ id: 'captor', player: 3, type: 'p', inspectable: true, contents: [
        { id: 'guard', type: 'p' },
        { id: 'enemy-king', type: 'k', originalPlayer: 2, prisonerOf: 3 }
    ] }];
    state.board[5][3][0].contents.push({ id: 'escort', type: 'p' }, { id: 'escort2', type: 'p' });
    assert(bots.plan(state).some(order => order.pieceId === 'scout' && order.to[1] > 3),
        'Plotter can pursue a named royal held by a visible hostile third party');
}
{
    const state = fixture();
    state.board[8][8] = [{ id: 'distant', player: 1, type: 'n',
        contents: [{ id: 'distant-unit', type: 'n' }] }];
    state.board[2][2] = [{ id: 'threat', player: 2, type: 'p',
        contents: [{ id: 'enemy-unit', type: 'p' }] }];
    assert.equal(bots.mercenaryTarget(state, ['distant', 'castle']), 'castle',
        'Mercenaries reinforce a threatened castle instead of the first eligible stack');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[5][5] = [{ id: 'fast', player: 1, type: 'n',
        contents: [{ id: 'fast-unit', type: 'n' }] }];
    state.board[5][6] = [{ id: 'slow', player: 1, type: 'p',
        contents: [{ id: 'slow-unit', type: 'p' }] }];
    assert.equal(bots.mercenaryTarget(state, ['fast', 'slow'], { type: 'p' }), 'slow',
        'A Pawn mercenary avoids slowing a mobile stack when another stack is suitable');
    assert.equal(bots.mercenaryTarget(state, ['fast'], { type: 'p' }), 'fast',
        'A Pawn can still join the only eligible mobile stack');
    assert.equal(bots.mercenaryTarget(state, ['fast', 'slow'], { type: 'n' }), 'fast',
        'A Horse mercenary does not incur the Pawn mobility penalty');
}
{
    const state = fixture();
    state.board[2][2] = [{ id: 'guard', player: 1, type: 'n',
        contents: [{ id: 'guard-unit', type: 'n' }] }];
    state.missions.missions = [{ kind: 'protect-unit', status: 'active',
        targetUnit: { id: 'guard-unit' } }];
    assert(!bots.plan(state).some(order => order.pieceId === 'guard'),
        'A protected mobile unit does not initiate a voluntary attack');
}
for (const kind of ['protect-unit', 'avoid-capture', 'avoid-kill']) {
    const state = fixture();
    state.board = Array.from({ length: 12 }, () =>
        Array.from({ length: 12 }, () => []));
    state.round = 2;
    state.resourceSites = [];
    state.board[5][5] = [{ id: 'protected-stack', player: 1, type: 'p',
        contents: [{ id: 'protected-pawn', type: 'p' }] }];
    const neighbors = Array.from(vm.runInContext(
        'getTerritoryNeighbors(5, 5, getTerritoryMap(12, undefined, "legacy", "same"))',
        context), square => Array.from(square));
    state.board[neighbors[0][0]][neighbors[0][1]] = [{ id: 'visible-threat', player: 2, type: 'p',
        contents: Array.from({ length: 5 }, (_, index) => ({ id: `threat-${index}`, type: 'p' })) }];
    state.board[neighbors[1][0]][neighbors[1][1]] = [{ id: 'escort', player: 1, type: 'n',
        contents: [{ id: 'escort-horse', type: 'n' }] }];
    state.board[9][9] = [{ id: 'royal', player: 1, type: 'k',
        contents: [{ id: 'royal-unit', type: 'k' }] }];
    state.missions.missions = [{ kind, status: 'active',
        targetUnit: { id: 'protected-pawn' } }];
    const escortOrder = bots.plan(state).find(order => order.pieceId === 'escort');
    assert(escortOrder && escortOrder.mergeWithPieceId === 'protected-stack',
        `${kind}: a reachable non-royal escort reinforces a threatened unit that cannot retreat`);
    assert(!bots.plan(state).some(order => order.pieceId === 'royal' &&
        order.mergeWithPieceId === 'protected-stack'),
        `${kind}: a more valuable Royal is not diverted into danger as an escort`);
}
{
    const state = fixture();
    const castle = state.board[1][1][0];
    castle.contents = castle.contents.filter(unit => ['r', 'p', 'n'].includes(unit.type));
    state.objectives = [{ kind: 'defendor', castleLost: false }];
    const target = Array.from(vm.runInContext(
        'getTerritoryNeighbors(1, 1, getTerritoryMap(12, undefined, "legacy", "same"))',
        context), square => Array.from(square))[0];
    state.missions.missions = [{ kind: 'hold-nearby', status: 'active',
        targetUnit: { id: 'pawn' }, square: target, required: 1, points: 3 }];
    const order = bots.plan(state).find(entry => entry.sourcePieceId === 'castle');
    assert(order && order.unitIds.includes('pawn') && !order.unitIds.includes('horse'),
        'Defendor lets a mission-bound defender move while retaining an uninvolved Castle garrison');
}
{
    const state = fixture();
    const castle = state.board[1][1][0];
    castle.contents = castle.contents.filter(unit => ['r', 'p', 'n'].includes(unit.type));
    state.objectives = [{ kind: 'capital-loss-penalty', castleId: 'tower',
        points: -6, completed: false }];
    const target = Array.from(vm.runInContext(
        'getTerritoryNeighbors(1, 1, getTerritoryMap(12, undefined, "legacy", "same"))',
        context), square => Array.from(square))[0];
    state.missions.missions = [{ kind: 'hold-nearby', status: 'active',
        targetUnit: { id: 'pawn' }, square: target, required: 1, points: 3 }];
    const order = bots.plan(state).find(entry => entry.sourcePieceId === 'castle');
    assert(order && order.unitIds.includes('pawn') && !order.unitIds.includes('horse'),
        'An incomplete capital-loss penalty retains one uninvolved non-Royal garrison unit');
    state.objectives[0].castleId = undefined;
    const unnamedOrder = bots.plan(state).find(entry => entry.sourcePieceId === 'castle');
    assert(unnamedOrder && unnamedOrder.unitIds.includes('pawn') &&
        !unnamedOrder.unitIds.includes('horse'),
    'A missing Castle ID creates no capital guard and named-unit orders do not divert unrelated units');
}
{
    const state = fixture();
    state.board[1][1][0].contents = state.board[1][1][0].contents.filter(unit => unit.type !== 'k');
    state.board[2][2] = [{ id: 'attacker', player: 2, type: 'n',
        contents: [{ id: 'enemy', type: 'n' }] }];
    state.objectives = [{ kind: 'defendor', castleLost: false }];
    assert(!bots.plan(state).some(order => order.sourcePieceId === 'castle'),
        'Defendor bots retain a threatened castle garrison even without a royal');
    state.objectives = [{ kind: 'capital-loss-penalty', castleId: 'tower', completed: false }];
    assert(!bots.plan(state).some(order => order.sourcePieceId === 'castle'),
        'Bots retain the threatened capital garrison even without Defendor or a royal');
}
{
    const state = fixture();
    state.board[1][5] = [];
    state.board[1][2] = [];
    state.board[1][3] = [{ id: 'reinforcements', player: 1, type: 'n', contents: [
        { id: 'reinforcement', type: 'n' }, { id: 'second-reinforcement', type: 'n' }
    ] }];
    state.board[3][1] = [{ id: 'threat', player: 2, type: 'p',
        contents: [{ id: 'enemy', type: 'p' }] }];
    state.objectives = [{ kind: 'capital-loss-penalty', castleId: 'tower', completed: false }];
    const order = bots.plan(state).find(entry => entry.pieceId === 'reinforcements');
    assert(order && order.to[0] === 1 && order.to[1] === 2,
        'Nearby reinforcements approach the gate of a threatened capital');
    state.board[3][1] = [];
    assert(!bots.plan(state).some(entry => entry.pieceId === 'reinforcements'),
        'Bots do not send reinforcements to an unthreatened capital');
    state.board[1][1][0].contents = state.board[1][1][0].contents
        .filter(unit => unit.type !== 'k');
    state.board[3][1] = [{ id: 'threat', player: 2, type: 'p',
        contents: [{ id: 'enemy', type: 'p' }] }];
    state.objectives = [
        { kind: 'capital-loss-penalty', castleId: 'tower', points: -6, completed: false },
        { kind: 'lose', castleId: 'tower', points: 10, completed: false }
    ];
    assert(!bots.plan(state).some(entry => entry.pieceId === 'reinforcements' &&
        entry.to[0] === 1 && entry.to[1] === 2),
    'A beneficial Lose objective prevents unrelated reinforcements from defending its Castle');
}
{
    const state = fixture();
    state.board[1][5] = [];
    state.board[1][2] = [{ id: 'besieger', player: 2, type: 'p', inspectable: true,
        contents: [{ id: 'besieger-pawn', type: 'p' }] }];
    state.board[1][3] = [{ id: 'relief', player: 1, type: 'n', contents: [
        { id: 'relief-one', type: 'n' }, { id: 'relief-two', type: 'n' },
        { id: 'relief-three', type: 'n' }
    ] }];
    state.sieges = [{ id: 'capital-siege', towerSquare: [1, 1], towerTimer: 2,
        attackers: [{ pieceId: 'besieger', player: 2, sourceSquare: [1, 2], timer: 1 }] }];
    state.objectives = [{ kind: 'capital-loss-penalty', castleId: 'tower', points: -6 }];
    state.missions.missions = [{ kind: 'hold-nearby', status: 'active',
        targetUnit: { id: 'relief-one' }, square: [1, 4], required: 1, points: 3 }];
    const order = bots.plan(state).find(entry => entry.pieceId === 'relief');
    assert(order && order.to[0] === 1 && order.to[1] === 2,
        'A stronger relief army prioritizes the visible besieger over an ordinary mission');
    state.missions.missions = [];
    state.board[1][2][0].contents = Array.from({ length: 10 }, (_, index) =>
        ({ id: `besieger-${index}`, type: 'n' }));
    assert(!bots.plan(state).some(entry => entry.pieceId === 'relief' &&
        entry.to[0] === 1 && entry.to[1] === 2),
    'Relief armies do not attack when estimated combat odds are unfavorable');
    state.missions.missions = [{ kind: 'no-attack-player', status: 'active', targetPlayer: 2 }];
    state.board[1][2][0].contents = [{ id: 'besieger-pawn', type: 'p' }];
    assert(!bots.plan(state).some(entry => entry.pieceId === 'relief' &&
        entry.to[0] === 1 && entry.to[1] === 2),
    'Relief attacks still respect no-attack missions');
    state.missions.missions = [];
    state.board[1][2] = [];
    state.sieges[0].attackers = [];
    const withoutAttacker = JSON.stringify(bots.plan(state));
    state.sieges[0].attackers = [{ pieceId: 'unseen', player: 2, sourceSquare: [1, 2] }];
    assert.equal(JSON.stringify(bots.plan(state)), withoutAttacker,
        'An unobserved siege participant does not become an artificial relief target');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[4][4] = [{ id: 'holder', player: 1, type: 'n',
        contents: [{ id: 'unit', type: 'n' }] }];
    state.round = 11;
    state.missions = { expiresRound: 12, missions: [
        { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'unit' },
            square: [4, 5], required: 1, points: 2 },
        { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'unit' },
            square: [4, 4], required: 6, streak: 1, points: 1 }
    ] };
    assert(bots.plan(state).some(order => order.pieceId === 'holder' && order.to[1] === 5),
        'An impossible expiring hold does not immobilize a unit needed by another mission');
    state.missions.missions[1].streak = 4;
    assert(!bots.plan(state).some(order => order.pieceId === 'holder'),
        'An attainable hold is retained rather than discarded unnecessarily');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[4][4] = [{ id: 'holder', player: 1, type: 'n',
        contents: [{ id: 'unit', type: 'n' }] }];
    state.round = 11;
    const competing = { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'unit' },
        square: [4, 5], required: 1, streak: 0, points: 2 };
    const still = { kind: 'stay-still', status: 'active', targetUnit: { id: 'unit' },
        lastSquare: [4, 4], required: 6, streak: 3, points: 2 };
    state.missions = { expiresRound: 12, missions: [competing, still] };
    const moves = () => bots.plan(state).some(order => order.pieceId === 'holder');
    assert(moves(), 'An infeasible expiring stay-still mission does not block another mission');
    still.streak = 4;
    assert(!moves(), 'An achievable stay-still streak is preserved');
    still.lastSquare = [4, 3];
    assert(moves(), 'A displaced unit cannot use its old stay-still streak');
    still.streak = 0;
    state.missions.missions = [still, competing];
    assert(!moves(), 'A stay-still mission that carries over is retained');
    still.status = 'completed';
    assert(moves(), 'A completed stay-still mission no longer immobilizes the unit');
    still.status = 'active';
    state.missions.missions = [competing, still];
    state.round = 13;
    const expiredPlan = bots.plan(state);
    state.missions.missions = [];
    assert.equal(JSON.stringify(expiredPlan), JSON.stringify(bots.plan(state)),
        'An expired batch neither immobilizes the unit nor supplies a competing movement goal');
}
{
    const state = fixture();
    state.board[1][5] = [];
    state.round = 11;
    state.missions = { expiresRound: 12, missions: [
        { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'horse' },
            square: [1, 2], required: 1, streak: 0, points: 2 },
        { kind: 'stay-still', status: 'active', targetUnit: { id: 'horse' },
            lastSquare: [1, 1], required: 6, streak: 0, points: 2 }
    ] };
    const order = bots.plan(state).find(entry => entry.sourcePieceId === 'castle');
    assert(order?.unitIds.includes('horse'),
        'An infeasible stay-still mission does not retain its unit inside a castle');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[5][5] = [{ id: 'royal', player: 1, type: 'k',
        contents: [{ id: 'royal-unit', type: 'k' }] }];
    state.board[5][6] = [{ id: 'threat', player: 2, type: 'p',
        contents: [{ id: 'visible-threat', type: 'p' }] }];
    state.round = 11;
    state.missions = { expiresRound: 12, missions: [
        { kind: 'avoid-kill', status: 'active', targetUnit: { id: 'royal-unit' } },
        { kind: 'stay-still', status: 'active', targetUnit: { id: 'royal-unit' },
            lastSquare: [5, 5], required: 6, streak: 0 }
    ] };
    assert(bots.plan(state).some(order => order.pieceId === 'royal'),
        'An infeasible stay-still mission does not prevent a protected royal from escaping');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[5][5] = [{ id: 'royal', player: 1, type: 'k',
        contents: [{ id: 'royal-unit', type: 'k' }, { id: 'escort', type: 'n' }] }];
    state.board[4][4] = [{ id: 'threat', player: 2, type: 'p',
        contents: [{ id: 'enemy', type: 'p' }] }];
    state.biomes[5][4] = 'forest';
    state.biomes[4][5] = 'hill';
    state.biomes[5][6] = 'mountain';
    state.biomes[6][6] = 'mountain';
    state.biomes[6][5] = 'mountain';
    state.visibility = Array.from({ length: 12 }, () => Array(12).fill(true));
    state.missions.missions = [{ kind: 'avoid-kill', status: 'active',
        targetUnit: { id: 'royal-unit' } }];
    const escape = bots.plan(state).find(order => order.pieceId === 'royal');
    assert.deepEqual(Array.from(escape.to), [5, 4],
        'A threatened unit retreats to a forest with its real defensive terrain bonus');
}
{
    const state = fixture();
    state.board = Array.from({ length: 12 }, () => Array.from({ length: 12 }, () => []));
    state.biomes = Array.from({ length: 12 }, () => Array(12).fill('mountain'));
    state.board[5][5] = [{ id: 'royal', player: 1, type: 'k', contents: [
        { id: 'royal-unit', type: 'k' }, { id: 'escort', type: 'n' }
    ] }];
    state.board[4][4] = [{ id: 'threat', player: 2, type: 'p',
        contents: [{ id: 'enemy', type: 'p' }] }];
    state.board[5][4] = [{ id: 'guard', player: 1, type: 'n', contents:
        Array.from({ length: 8 }, (_, index) => ({ id: `guard-${index}`, type: 'n' })) }];
    state.biomes[5][5] = 'plains';
    state.biomes[4][4] = 'plains';
    state.biomes[5][4] = 'plains';
    state.visibility = Array.from({ length: 12 }, () => Array(12).fill(true));
    state.missions.missions = [
        { kind: 'avoid-kill', status: 'active', targetUnit: { id: 'royal-unit' } },
        ...Array.from({ length: 8 }, (_, index) => ({
            kind: 'stay-still', status: 'active', targetUnit: { id: `guard-${index}` }
        }))
    ];
    const escape = bots.plan(state).find(order => order.pieceId === 'royal');
    assert.deepEqual(Array.from(escape.to), [5, 4],
        'A threatened unit retreats into a strong nearby friendly stack');
    assert.equal(escape.mergeWithPieceId, 'guard',
        'Retreat risk accounts for the friendly stack that will merge into the defenders');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[5][5] = [{ id: 'royal', player: 1, type: 'k',
        contents: [{ id: 'royal-unit', type: 'k' }] }];
    state.board[5][6] = [{ id: 'threat', player: 2, type: 'p',
        contents: [{ id: 'visible-threat', type: 'p' }] }];
    state.missions.missions = [{ kind: 'avoid-kill', status: 'active',
        targetUnit: { id: 'royal-unit' } }];
    const escape = bots.plan(state).find(order => order.pieceId === 'royal');
    assert(escape && Math.max(Math.abs(escape.to[0] - 5), Math.abs(escape.to[1] - 6)) > 1,
        'A threatened protected unit moves away instead of remaining adjacent to an enemy');
    state.missions.missions.push({ kind: 'stay-still', status: 'active',
        targetUnit: { id: 'royal-unit' } });
    assert(bots.plan(state).some(order => order.pieceId === 'royal' &&
        Math.max(Math.abs(order.to[0] - 5), Math.abs(order.to[1] - 6)) > 1),
    'An active stay-still mission does not prevent an endangered Royal from retreating');
    state.missions.missions = [{ kind: 'avoid-player', status: 'active', targetPlayer: 2 }];
    assert(bots.plan(state).some(order => order.pieceId === 'royal' && order.to[1] < 5),
        'An avoid-player mission causes a threatened unit to retreat from that player');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[5][5] = [{ id: 'named-goal-stack', player: 1, type: 'n', contents: [
        { id: 'mission-unit', type: 'n' }, { id: 'unassigned-unit', type: 'b' }
    ] }];
    state.missions.missions = [{ kind: 'hold-nearby', status: 'active',
        targetUnit: { id: 'mission-unit' }, square: [5, 8], points: 3 }];
    const namedOrder = bots.plan(state).find(entry => entry.sourcePieceId === 'named-goal-stack');
    assert(namedOrder && namedOrder.unitIds.length === 1 &&
        namedOrder.unitIds[0] === 'mission-unit',
    'A named-unit mission moves its eligible unit without diverting unrelated stack members');
}
{
    for (const kind of ['return-unit', 'enter-enemy-province']) {
        const state = fixture();
        state.board = Array.from({ length: 12 }, () => Array.from({ length: 12 }, () => []));
        state.biomes = Array.from({ length: 12 }, () => Array(12).fill('mountain'));
        state.biomes[5][5] = state.biomes[5][6] = 'plains';
        state.provinceCells = Array(12 * 12).fill(0);
        state.provinceCells[5 * 12 + 6] = 1;
        state.provinceOwners = [kind === 'return-unit' ? 1 : 2, 1];
        state.board[5][5] = [{ id: 'positioned-stack', player: 1, type: 'n', contents: [
            { id: 'positioned-unit', type: 'n' }, { id: 'other-unit', type: 'b' }
        ] }];
        const positioned = { kind, status: 'active', targetUnit: { id: 'positioned-unit' },
            province: 0, targetPlayer: 2, points: 3 };
        state.missions.missions = [
            positioned,
            { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'positioned-unit' },
                square: [5, 6], required: 1, points: 12 }
        ];
        assert(!bots.plan(state).some(order => order.pieceId === 'positioned-stack' &&
            (!order.isUnmerge || order.unitIds.includes('positioned-unit'))),
        `${kind}: a satisfied positioning mission retains its named unit until progress is recorded`);
        state.missions.missions[1].targetUnit.id = 'other-unit';
        const split = bots.plan(state).find(order => order.pieceId === 'positioned-stack');
        assert(split?.isUnmerge && split.unitIds.length === 1 && split.unitIds[0] === 'other-unit',
            `${kind}: other stack members can pursue their own goals while the named unit waits`);
        state.missions.missions[1].targetUnit.id = 'positioned-unit';
        positioned.status = 'completed';
        assert(bots.plan(state).some(order => order.pieceId === 'positioned-stack'),
            `${kind}: a completed mission no longer retains the unit`);
        positioned.status = 'active';
        state.provinceOwners[0] = kind === 'return-unit' ? 2 : 1;
        assert(bots.plan(state).some(order => order.pieceId === 'positioned-stack'),
            `${kind}: a stale owner does not retain the unit`);
    }
}
{
    const state = fixture();
    state.board = Array.from({ length: 12 }, () => Array.from({ length: 12 }, () => []));
    state.provinceCells = Array(12 * 12).fill(0);
    state.provinceOwners = [1];
    state.visibility = Array.from({ length: 12 }, () => Array(12).fill(true));
    state.board[5][5] = [{ id: 'positioned-royal', player: 1, type: 'k', contents: [
        { id: 'positioned-king', type: 'k' }
    ] }];
    state.board[5][6] = [{ id: 'royal-threat', player: 2, type: 'p', contents: [
        { id: 'threatening-pawn', type: 'p' }
    ] }];
    state.missions.missions = [{ kind: 'return-unit', status: 'active',
        targetUnit: { id: 'positioned-king' }, province: 0 }];
    assert(bots.plan(state).some(order => order.pieceId === 'positioned-royal'),
        'Emergency Royal safety takes precedence over waiting to score a positioning mission');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[5][5] = [{ id: 'group', player: 1, type: 'n', contents: [
        { id: 'first', type: 'n' }, { id: 'second', type: 'b' }
    ] }];
    state.missions.missions = [
        { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'first' },
            square: [5, 8], points: 3 },
        { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'second' },
            square: [8, 5], points: 1 }
    ];
    const order = bots.plan(state).find(entry => entry.sourcePieceId === 'group');
    assert(order && order.unitIds.length === 1 && order.unitIds[0] === 'first',
        'Competing unit-specific missions split the selected unit from its stack');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[5][5] = [{ id: 'royal-escort', player: 1, type: 'n', contents: [
        { id: 'king', type: 'k' }, { id: 'horse', type: 'n' }
    ] }];
    state.missions.missions = [{ kind: 'hold-province', status: 'active',
        targetUnit: { id: 'horse' }, province: 10 }];
    const order = bots.plan(state).find(entry => entry.sourcePieceId === 'royal-escort');
    assert(order && order.unitIds.length === 1 && order.unitIds[0] === 'horse',
        'A royal stays behind when its escort pursues an unrelated mission');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[2][2] = [{ id: 'army', player: 1, type: 'p', contents: [
        { id: 'protected', type: 'n' }, { id: 'other', type: 'p' }
    ] }];
    state.missions.missions = [
        { kind: 'stay-still', status: 'active', targetUnit: { id: 'protected' } },
        { kind: 'hold-province', status: 'active', targetUnit: { id: 'other' }, province: 5 }
    ];
    const order = bots.plan(state).find(entry => entry.sourcePieceId === 'army');
    assert.deepEqual(Array.from(order.unitIds), ['other'],
        'Other units can split from a protected unit in a mobile stack');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[2][2] = [{ id: 'army', player: 1, type: 'p', contents: [
        { id: 'resting', type: 'p' }, { id: 'horse', type: 'n' }
    ] }];
    state.round = 2;
    state.missions.missions = [{ kind: 'hold-province', status: 'active',
        targetUnit: { id: 'horse' }, province: 5 }];
    const order = bots.plan(state).find(entry => entry.sourcePieceId === 'army');
    assert.deepEqual(Array.from(order.unitIds), ['horse'],
        'A horse can split from a resting pawn in a mobile stack');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][4] = [{ id: 'army-a', player: 1, type: 'p',
        contents: [{ id: 'pawn-a', type: 'p' }] }];
    state.board[4][1] = [{ id: 'army-b', player: 1, type: 'p',
        contents: [{ id: 'pawn-b', type: 'p' }] }];
    state.board[4][2] = [{ id: 'second-tower', player: 0, type: 'r',
        contents: [{ id: 'second', type: 'r', gate: [0, -1] }] }];
    state.resources[0] = { food: 1, wood: 1 };
    const orders = bots.plan(state).filter(order =>
        state.board[order.to[0]][order.to[1]].some(piece => piece.type === 'r' && piece.player === 0));
    assert.equal(orders.length, 1, 'Multiple siege starts reserve the available food and wood');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][4] = [{ id: 'besieger', player: 1, type: 'p',
        contents: [{ id: 'pawn', type: 'p' }] }];
    state.round = 2;
    const order = bots.plan(state).find(entry => entry.pieceId === 'besieger');
    assert(order && order.to[0] === 1 && order.to[1] === 5 && !order.isUnmerge,
        'A pawn stack starts a paid siege on an even rest turn without a Force March');
    state.missions.missions = [{ kind: 'no-siege-castle', status: 'active',
        square: [1, 5], castleId: 'rebel-tower' }];
    assert(!bots.plan(state).some(entry => entry.pieceId === 'besieger'),
        'The rest-turn siege does not violate a no-siege mission');
    state.missions.missions.push({ kind: 'capture-castle', status: 'active',
        targetPlayer: 0, square: [1, 5], castleId: 'rebel-tower' });
    assert(!bots.plan(state).some(entry => entry.pieceId === 'besieger' &&
        entry.to[0] === 1 && entry.to[1] === 5),
    'A capture-castle goal cannot bypass a no-siege mission for the same tower');
    state.missions.missions = [];
    state.board[1][4][0].contents.push({ id: 'king', type: 'k' });
    assert(!bots.plan(state).some(entry => entry.pieceId === 'besieger' &&
        entry.to[0] === 1 && entry.to[1] === 5),
    'The paid rest-turn siege shortcut does not expose a royal');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][4] = [{ id: 'army', player: 1, type: 'p', contents: [
        { id: 'pawn', type: 'p' }, { id: 'horse', type: 'n' }
    ] }];
    state.round = 2;
    state.provinceOwners[5] = 2;
    state.resourceSites = [{ province: 5, type: 'wood', square: [4, 4] }];
    state.missions.missions = [{ kind: 'raid-count', status: 'active', targetPlayer: 2,
        province: 5, square: [4, 4], resourceType: 'wood', required: 4, points: 6 }];
    const order = bots.plan(state).find(entry => entry.pieceId === 'army');
    assert(order?.isUnmerge && order.unitIds.includes('horse') && order.to[0] > 1,
        'An achievable raid can take priority over an opportunistic rest-turn siege');
    state.missions.missions = [];
    assert(bots.plan(state).some(entry => entry.pieceId === 'army' && entry.to[1] === 5),
        'The same stack still starts the siege when no higher-value mission competes');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[4][1] = [{ id: 'legacy-traveller', player: 1, type: 'n',
        contents: [{ id: 'legacy-horse', type: 'n' }] }];
    state.provinceOwners[5] = 2;
    state.resourceSites = [{ province: 5, type: 'wood', square: [4, 4] }];
    state.resourceSites = [{ province: 5, type: 'wood', square: [4, 5] }];
    state.resources[0].wood = 10;
    state.resourceProductionInterval = 4;
    state.round = 10;
    const competing = { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'legacy-horse' },
        square: [4, 0], required: 1, points: 2 };
    const raid = { kind: 'raid', status: 'active', targetPlayer: 2, province: 5,
        resourceType: 'wood', square: [4, 5], points: 6 };
    state.missions = { expiresRound: 12, missions: [competing, raid] };
    const goal = { square: raid.square, mission: raid, weight: 35 };
    assert(bots.scoreGoal(state, goal, 3, null) > 0,
        'Arrival on the final production round makes an expiring legacy raid viable');
    assert.equal(bots.scoreGoal(state, goal, 4, null), 0,
        'A legacy raid arriving after the last production before expiry has no goal value');
    assert.deepEqual(Array.from(bots.plan(state).find(order => order.pieceId === 'legacy-traveller').to),
        [4, 0], 'A feasible competing mission beats an unreachable production deadline');
    state.missions.missions = [raid, competing];
    assert(bots.scoreGoal(state, goal, 4, null) > 0,
        'A legacy raid that carries over can wait for a later production');
    state.missions.missions = [competing, raid];
    state.missions.expiresRound = 15;
    assert.equal(bots.scoreGoal(state, goal, 4, null), 0,
        'Arrival before expiry is not enough if the next production is after expiry');
    state.missions.expiresRound = 16;
    assert(bots.scoreGoal(state, goal, 4, null) > 0,
        'An arrival after one production can wait for another at expiry');
    raid.triggered = true;
    assert.equal(bots.scoreGoal(state, goal, 1, null), 0,
        'A triggered legacy raid is no longer a movement goal');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[4][4] = [{ id: 'raiders', player: 1, type: 'n', contents: [
        { id: 'horse', type: 'n' }, { id: 'bishop', type: 'b' }
    ] }];
    state.provinceOwners[5] = 2;
    state.resources[0].wood = 10;
    state.resourceSites = [{ province: 5, type: 'wood', square: [4, 4] }];
    state.round = 11;
    const other = { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'horse' },
        square: [4, 5], required: 1, points: 2 };
    const raid = { kind: 'raid-count', status: 'active', targetPlayer: 2, province: 5,
        square: [4, 4], resourceType: 'wood', required: 4, turns: 1, points: 3 };
    state.missions = { expiresRound: 12, missions: [other, raid] };
    const movesHorse = () => bots.plan(state).some(order =>
        order.pieceId === 'raiders' && (!order.isUnmerge || order.unitIds.includes('horse')));
    assert(movesHorse(), 'An infeasible last raid does not retain its raider');
    raid.turns = 2;
    assert(!movesHorse(), 'A raid that can finish exactly at expiry retains its raider');
    state.missions.missions = [raid, other];
    raid.turns = 1;
    assert(!movesHorse(), 'A raid that carries over retains its raider');
    raid.turns = 4;
    assert(movesHorse(), 'A raid with all turns credited no longer retains its raider');
    raid.turns = 1;
    state.provinceOwners[5] = 1;
    assert(movesHorse(), 'Changed ownership prevents a raid from retaining its raider');
    state.provinceOwners[5] = 2;
    state.missions.missions = [other, raid];
    raid.kind = 'raid-three';
    raid.required = 3;
    raid.turns = 0;
    assert(movesHorse(), 'An infeasible last legacy three-turn raid does not retain its raider');
    raid.turns = 1;
    assert(!movesHorse(), 'A feasible legacy three-turn raid retains its raider');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[4][1] = [{ id: 'horse-stack', player: 1, type: 'n',
        contents: [{ id: 'horse', type: 'n' }] }];
    state.provinceOwners[5] = 2;
    state.resourceSites = [{ province: 5, type: 'wood', square: [4, 4] }];
    const raid = { kind: 'raid-count', status: 'active', targetPlayer: 2, province: 5,
        square: [4, 4], resourceType: 'wood', required: 4, turns: 0, points: 3 };
    state.missions = { expiresRound: 4, missions: [raid] };
    assert.equal(bots.scoreGoal(state, { weight: 30, mission: raid }, 2, null), 0,
        'A raid that cannot finish after the minimum travel time has no goal value');
    raid.turns = 3;
    assert(bots.scoreGoal(state, { weight: 30, mission: raid }, 2, null) > 0,
        'Accumulated raid turns can make the same trip feasible');
    state.resourceSites[0].type = 'gold';
    assert.equal(bots.scoreGoal(state, { weight: 30, mission: raid }, 2, null), 0,
        'A raid cannot pursue a site whose resource identity has changed');
    state.resourceSites[0] = { province: 5, type: 'wood', square: [4, 5] };
    assert.equal(bots.scoreGoal(state, { weight: 30, mission: raid }, 2, null), 0,
        'A raid cannot pursue a stale site square');
    state.resourceSites[0].square = [4, 4];
    state.provinceOwners[5] = 1;
    assert.equal(bots.scoreGoal(state, { weight: 30, mission: raid }, 2, null), 0,
        'A raid is no longer viable after its target province changes owner');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[4][1] = [{ id: 'blocked-raider', player: 1, type: 'n',
        contents: [{ id: 'blocked-horse', type: 'n' }] }];
    state.provinceOwners[5] = 2;
    state.resourceSites = [{ province: 5, type: 'wood', square: [4, 4] }];
    const neighbors = Array.from(vm.runInContext(
        'getTerritoryNeighbors(4, 4, getTerritoryMap(12))', context),
    square => Array.from(square));
    for (const [row, column] of neighbors) state.biomes[row][column] = 'mountain';
    state.missions.missions = [{ kind: 'raid-count', status: 'active', targetPlayer: 2,
        province: 5, resourceType: 'wood', square: [4, 4], required: 1, turns: 0 }];
    state.missions.expiresRound = 12;
    assert(!bots.plan(state).some(order => order.pieceId === 'blocked-raider'),
        'An eligible raider does not pursue a site with no legal route');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[4][4] = [{ id: 'raiders', player: 1, type: 'n', contents: [
        { id: 'horse', type: 'n' }, { id: 'bishop', type: 'b' }
    ] }];
    state.provinceOwners[5] = 2;
    state.resourceSites = [{ province: 5, type: 'wood', square: [4, 4] }];
    state.resources[0].wood = 10;
    state.resourceProductionInterval = 4;
    state.round = 2;
    const other = { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'horse' },
        square: [4, 5], required: 1, points: 6 };
    const raid = { kind: 'raid', status: 'active', targetPlayer: 2, province: 5,
        resourceType: 'wood', square: [4, 4], points: 3 };
    state.missions = { expiresRound: 4, missions: [other, raid] };
    const movesHorse = () => bots.plan(state).some(order =>
        order.pieceId === 'raiders' && (!order.isUnmerge || order.unitIds.includes('horse')));
    assert(!movesHorse(), 'A legacy raid retains one eligible raider until production');
    raid.triggered = true;
    assert(movesHorse(), 'A triggered legacy raid no longer retains the raider');
    raid.triggered = false;
    state.missions.expiresRound = 3;
    assert(movesHorse(), 'A last legacy raid cannot finish if production follows expiry');
    state.missions.missions = [raid, other];
    assert(!movesHorse(), 'A legacy raid that carries over can wait for later production');
    state.missions.missions = [other, raid];
    state.missions.expiresRound = 4;
    state.resourceSites[0].type = 'gold';
    assert(movesHorse(), 'A missing matching resource site does not retain the raider');
    state.resourceSites[0].type = 'wood';
    state.diplomacy[0].status = 'allied';
    assert(movesHorse(), 'Allied occupation cannot trigger the legacy raid');
    state.diplomacy[0].status = 'war';
    state.provinceOwners[5] = 1;
    assert(movesHorse(), 'Changed ownership makes the legacy raid stale');
    state.provinceOwners[5] = 2;
    state.board[4][4][0].contents[0].prisonerOf = 1;
    other.targetUnit.id = 'bishop';
    assert(bots.plan(state).some(order => order.pieceId === 'raiders' &&
        (!order.isUnmerge || order.unitIds.includes('bishop'))),
    'A prisoner is not an eligible raider and cannot hold the rest of the stack');
}
{
    const state = fixture();
    state.board[1][1][0].contents.push({ id: 'captive', type: 'q',
        player: 1, originalPlayer: 2, prisonerOf: 1 });
    const captive = state.board[1][1][0].contents.find(unit => unit.id === 'captive');
    state.missions.missions = [
        { kind: 'release-prisoner', status: 'active', targetPlayer: 2,
            targetUnit: { id: 'captive' } },
        { kind: 'hold-prisoner', status: 'active', targetPlayer: 2, targetUnit: { id: 'captive' } }
    ];
    assert(!bots.plan(state).some(order => order.prisonerAction),
        'A hold-prisoner mission takes precedence over releasing the same prisoner');
    assert.equal(bots.wantsAlliance(state, 2), false,
        'An alliance must not automatically release a mission prisoner');
    state.missions.missions.push({ kind: 'kill-unit', status: 'active', targetUnit: { id: 'captive' } });
    assert.equal(bots.captureFate(state, captive), 'keep',
        'Keeping a prisoner takes precedence over a conflicting kill mission');
    state.missions.missions = [state.missions.missions[0]];
    state.objectives = [{ kind: 'plotter', royalUnits: [{ id: 'captive', type: 'q' }] }];
    assert(!bots.plan(state).some(order => order.prisonerAction),
        'Plotter can outweigh a lower-value release mission');
    state.objectives = [];
    assert(bots.plan(state).some(order => order.prisonerAction === 'release'),
        'A release mission is executed when it does not conflict');
    state.missions.missions.push({ kind: 'kill-unit', status: 'active', targetUnit: { id: 'captive' } });
    assert(bots.plan(state).some(order => order.prisonerAction === 'execute'),
        'A higher-value kill mission can outweigh a lower-value release mission');
    state.missions.missions.push({ kind: 'hold-prisoner', status: 'active',
        targetPlayer: 2, targetUnit: { id: 'captive' } });
    assert(!bots.plan(state).some(order => order.prisonerAction),
        'A hold-prisoner mission prevents executing the same prisoner');
    const holdMission = state.missions.missions.find(mission => mission.kind === 'hold-prisoner');
    holdMission.targetPlayer = 3;
    assert(bots.plan(state).some(order => order.prisonerAction === 'execute'),
        'A hold mission for a different original player does not retain this captive');
    holdMission.targetPlayer = 2;
    state.missions.missions.find(mission => mission.kind === 'kill-unit').points = 5;
    assert(!bots.plan(state).some(order => order.prisonerAction),
        'Holding first can earn both a hold and a higher-point kill');
    assert.equal(bots.captureFate(state, captive), 'keep',
        'A new capture is retained when holding and killing can both score');
    state.missions.expiresRound = 2;
    state.missions.missions = [
        state.missions.missions.find(mission => mission.kind === 'hold-prisoner'),
        state.missions.missions.find(mission => mission.kind === 'kill-unit')
    ];
    assert(bots.plan(state).some(order => order.prisonerAction === 'execute'),
        'An expiring high-value kill takes priority when the hold cannot finish in time');
    state.missions.missions.reverse();
    assert(bots.plan(state).some(order => order.prisonerAction === 'execute'),
        'An infeasible expiring hold does not block a carryover kill');
    delete state.missions.expiresRound;
    state.missions.missions.push({ kind: 'capture-unit', status: 'active',
        targetUnit: { id: 'captive' }, points: 3 });
    assert.equal(bots.captureFate(state, captive), 'keep',
        'A new capture is kept to trigger capture points before a later execution');
    state.missions.missions = [
        { kind: 'capture-unit', status: 'active', triggered: true, targetUnit: { id: 'captive' } },
        { kind: 'kill-unit', status: 'active', targetUnit: { id: 'captive' } }
    ];
    assert(bots.plan(state).some(order => order.prisonerAction === 'execute'),
        'A triggered capture event does not indefinitely prevent execution');
    state.missions.missions = [
        { kind: 'capture-unit', status: 'active', targetUnit: { id: 'captive' } }
    ];
    state.objectives = [{ kind: 'executioner', points: 6, completed: false }];
    assert(bots.plan(state).some(order => order.prisonerAction === 'execute'),
        'An untriggered capture mission for an already-held target is stale and does not block execution');
    state.missions.missions = [
        { kind: 'release-prisoner', status: 'active', targetUnit: { id: 'captive' }, points: 5 },
        { kind: 'kill-unit', status: 'active', targetUnit: { id: 'captive' }, points: 3 }
    ];
    state.missions.missions[0].targetPlayer = 3;
    assert(bots.plan(state).some(order => order.prisonerAction === 'execute'),
        'A release mission for a different original owner does not authorize release');
    state.missions.missions[0].targetPlayer = 2;
    state.missions.missions[0].points = 10;
    assert(bots.plan(state).some(order => order.prisonerAction === 'release'),
        'A higher-value release mission can outweigh Executioner and a kill mission');
    state.missions.missions[0].points = 3;
    state.objectives = [{ kind: 'plotter', points: 4, royalUnits: [{ id: 'captive' }] }];
    assert(bots.plan(state).some(order => order.prisonerAction === 'execute'),
        'Keeping a royal prisoner for Plotter can outweigh a lower-value release mission');
}
{
    const state = fixture();
    state.board[1][1][0].contents.push({ id: 'captive', type: 'q', prisonerOf: 1 });
    state.missions.missions = [{ kind: 'hold-unit-type-castle', status: 'active',
        castleId: 'tower', targetType: 'n' }];
    assert(!bots.plan(state).some(order => order.sourcePieceId === 'castle' &&
        order.unitIds.includes('horse')),
    'Legacy hold-unit-type-castle missions keep the matching garrison');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[4][1] = [{ id: 'rescue-army', player: 1, type: 'p',
        contents: [{ id: 'rescue-pawn', type: 'p' }] }];
    state.board[4][4] = [{ id: 'captor', player: 2, type: 'p', contents: [
        { id: 'captor-pawn', type: 'p' },
        { id: 'own-captive', type: 'q', player: 1, originalPlayer: 1, prisonerOf: 2 }
    ] }];
    const mission = { kind: 'free-prisoner', status: 'active', targetPlayer: 2,
        targetUnit: { id: 'own-captive', name: 'Queen' } };
    state.missions.missions = [mission];
    assert(bots.plan(state).some(order => order.pieceId === 'rescue-army' && order.to[1] > 1),
        'A visible captive held by the named opponent creates a rescue goal');
    state.board[4][4][0].player = 3;
    state.board[4][4][0].contents[1].prisonerOf = 3;
    assert(!bots.plan(state).some(order => order.pieceId === 'rescue-army'),
        'A captive held by a different opponent is not mistaken for the mission target');
    state.board[4][4][0].contents[1].prisonerOf = null;
    assert(!bots.plan(state).some(order => order.pieceId === 'rescue-army'),
        'A no-longer-imprisoned target does not attract a rescue army');
}
{
    const state = fixture();
    state.missions.missions = [
        { kind: 'hold-unit-group-castle', status: 'active', castleId: 'tower', targetTypes: ['p', 'n'] },
        { kind: 'hold-province', status: 'active', targetUnit: { id: 'horse' }, province: 5 }
    ];
    const order = bots.plan(state).find(entry => entry.sourcePieceId === 'castle');
    assert(order && order.unitIds.includes('horse') && !order.unitIds.includes('pawn'),
        'The required garrison remains while another unit leaves for its own mission');
}
{
    const state = fixture();
    state.missions.missions = [
        { kind: 'hold-province', status: 'active', targetUnit: { id: 'pawn' }, province: 0 },
        { kind: 'hold-unit-group-castle', status: 'active', castleId: 'tower', targetTypes: ['p', 'n'] },
        { kind: 'hold-province', status: 'active', targetUnit: { id: 'horse' }, province: 5 }
    ];
    const order = bots.plan(state).find(entry => entry.sourcePieceId === 'castle');
    assert(order && order.unitIds.includes('horse') && !order.unitIds.includes('pawn'),
        'A unit already held for another mission also satisfies the castle garrison requirement');
}
for (const kind of ['hold-unit-group-castle', 'hold-unit-type-castle']) {
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[5][5] = [{ id: 'royal', player: 1, type: 'k',
        contents: [{ id: 'royal-unit', type: 'k' }] }];
    state.board[5][9] = [{ id: 'destination', player: 1, type: 'r',
        contents: [{ id: 'destination-tower', type: 'r', castleId: 'destination', gate: [0, -1] }] }];
    state.board[5][2] = [{ id: 'enemy', player: 2, type: 'p',
        contents: [{ id: 'enemy-unit', type: 'p' }] }];
    state.missions.missions = [
        { kind, status: 'active', castleId: 'destination', required: 6, streak: 0, points: 2,
            ...(kind === 'hold-unit-group-castle' ? { targetTypes: ['k', 'q'] } : { targetType: 'k' }) },
        { kind: 'attack-player', status: 'active', targetPlayer: 2, points: 12 }
    ];
    const order = bots.plan(state).find(entry => entry.pieceId === 'royal');
    assert(order && order.to[1] > 5,
        `${kind}: a royal travels to its castle instead of pursuing an unrelated attack`);
}
for (const kind of ['hold-unit-group-castle', 'hold-unit-type-castle']) {
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[5][5] = [{ id: 'traveller', player: 1, type: 'n',
        contents: [{ id: 'traveller-unit', type: 'n' }] }];
    state.board[5][9] = [{ id: 'destination', player: 1, type: 'r',
        contents: [{ id: 'destination-tower', type: 'r', castleId: 'destination', gate: [0, -1] }] }];
    const hold = { kind, status: 'active', castleId: 'destination', required: 4, streak: 3, points: 6,
        ...(kind === 'hold-unit-group-castle' ? { targetTypes: ['n'] } : { targetType: 'n' }) };
    const competing = { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'traveller-unit' },
        square: [5, 4], required: 1, streak: 0, points: 2 };
    state.round = 11;
    state.missions = { expiresRound: 12, missions: [competing, hold] };
    let order = bots.plan(state).find(entry => entry.pieceId === 'traveller');
    assert(order && order.to[1] < 5,
        `${kind}: interrupted progress cannot justify pursuing an infeasible expiring hold`);
    state.missions.missions = [hold];
    assert(!bots.plan(state).some(entry => entry.pieceId === 'traveller'),
        `${kind}: do not travel toward an infeasible last hold`);
    state.missions.missions.push({ kind: 'no-attack-player', status: 'active', targetPlayer: 2 });
    order = bots.plan(state).find(entry => entry.pieceId === 'traveller');
    assert(order && order.to[1] > 5, `${kind}: a carryover hold remains a candidate`);
    state.missions.missions = [hold];
    state.board[5][8] = state.board[5][5];
    state.board[5][5] = [];
    order = bots.plan(state).find(entry => entry.pieceId === 'traveller');
    assert(order && order.to[1] === 9 && order.mergeAccepted,
        `${kind}: arriving immediately preserves a nearly completed streak`);
    hold.status = 'completed';
    assert(!bots.plan(state).some(entry => entry.pieceId === 'traveller'),
        `${kind}: completed holds do not attract a garrison`);
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[5][5] = [{ id: 'traveller', player: 1, type: 'n',
        contents: [{ id: 'traveller-unit', type: 'n' }] }];
    state.board[5][9] = [{ id: 'destination', player: 1, type: 'r',
        contents: [{ id: 'destination-tower', type: 'r', castleId: 'destination', gate: [0, -1] }] }];
    const hold = { kind: 'hold-castle', status: 'active', castleId: 'destination',
        units: [{ id: 'traveller-unit', name: 'Traveller' }], required: 4, streak: 3, points: 6 };
    const competing = { kind: 'hold-nearby', status: 'active',
        targetUnit: { id: 'traveller-unit' }, square: [5, 4], required: 1, streak: 0, points: 2 };
    state.round = 11;
    state.missions = { expiresRound: 12, missions: [competing, hold] };
    let order = bots.plan(state).find(entry => entry.pieceId === 'traveller');
    assert(order && order.to[1] < 5,
        'An interrupted legacy castle hold is not pursued when it cannot finish before expiry');
    state.round = 1;
    state.missions.missions = [hold];
    state.missions.expiresRound = 12;
    order = bots.plan(state).find(entry => entry.pieceId === 'traveller');
    assert(order && order.to[1] > 5,
        'An eligible named unit pursues a feasible legacy castle hold');
    state.board[5][5][0].contents[0].prisonerOf = 2;
    assert(!bots.plan(state).some(entry => entry.pieceId === 'traveller' && entry.to[1] > 5),
        'A prisoner cannot be diverted to satisfy a legacy castle hold');
    state.board[5][5][0].contents[0].prisonerOf = null;
    hold.status = 'completed';
    assert(!bots.plan(state).some(entry => entry.pieceId === 'traveller' && entry.to[1] > 5),
        'A completed legacy castle hold no longer attracts its named unit');
}
{
    const state = fixture();
    state.missions.missions = [{ kind: 'hold-castle', status: 'active', castleId: 'tower',
        units: [{ id: 'pawn', name: 'Pawn' }, { id: 'horse', name: 'Horse' }],
        required: 6, streak: 2 }];
    assert(!bots.plan(state).some(order => order.sourcePieceId === 'castle' &&
        order.unitIds?.some(id => ['pawn', 'horse'].includes(id))),
    'Named units already holding a legacy castle mission remain garrisoned');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[5][5] = [{ id: 'royal', player: 1, type: 'k',
        contents: [{ id: 'royal-unit', type: 'k' }] }];
    state.board[5][9] = [{ id: 'destination', player: 1, type: 'r',
        contents: [{ id: 'destination-tower', type: 'r', castleId: 'destination', gate: [0, -1] }] }];
    state.round = 11;
    state.missions = { expiresRound: 12, missions: [
        { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'royal-unit' },
            square: [5, 4], required: 1, points: 2 },
        { kind: 'hold-unit-group-castle', status: 'active', castleId: 'destination',
            targetTypes: ['k', 'q'], required: 4, streak: 3, points: 6 }
    ] };
    const order = bots.plan(state).find(entry => entry.pieceId === 'royal');
    assert(order && order.to[1] < 5,
        'An infeasible garrison does not stop a Royal pursuing its own achievable mission');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[5][5] = [{ id: 'royal', player: 1, type: 'k',
        contents: [{ id: 'royal-unit', type: 'k' }] }];
    state.board[5][7] = [{ id: 'destination', player: 1, type: 'r',
        contents: [{ id: 'destination-tower', type: 'r', castleId: 'destination', gate: [0, -1] }] }];
    state.biomes[5][6] = 'mountain';
    state.round = 11;
    state.missions = { expiresRound: 12, missions: [
        { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'royal-unit' },
            square: [5, 4], required: 1, points: 2 },
        { kind: 'hold-unit-group-castle', status: 'active', castleId: 'destination',
            targetTypes: ['k', 'q'], required: 1, streak: 0, points: 6 }
    ] };
    const order = bots.plan(state).find(entry => entry.pieceId === 'royal');
    assert(order && order.to[1] < 5,
        'A Royal does not abandon an achievable mission for a castle with an unreachable entrance');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[5][5] = [{ id: 'traveller', player: 1, type: 'n',
        contents: [{ id: 'traveller-unit', type: 'n' }] }];
    state.board[5][8] = [{ id: 'destination', player: 1, type: 'r',
        contents: [{ id: 'destination-tower', type: 'r', castleId: 'destination', gate: [0, -1] }] }];
    state.round = 10;
    state.missions = { expiresRound: 12, missions: [
        { kind: 'hold-unit-group-castle', status: 'active', castleId: 'destination',
            targetTypes: ['n'], required: 1, streak: 0, points: 6 }
    ] };
    assert(bots.plan(state).some(entry => entry.pieceId === 'traveller'),
        'The direct route fits the expiring garrison deadline');
    state.biomes[5][6] = 'mountain';
    state.biomes[6][6] = 'mountain';
    assert(!bots.plan(state).some(entry => entry.pieceId === 'traveller'),
        'A longer passable detour is checked instead of only straight-line territory distance');
}
{
    const state = fixture();
    state.board[1][5] = [];
    state.board[4][4] = [{ id: 'destination', player: 1, type: 'r', contents: [
        { id: 'destination-tower', type: 'r', castleId: 'destination', gate: [0, -1] },
        { id: 'queen', type: 'q' }
    ] }];
    state.missions.missions = [{ kind: 'hold-unit-group-castle', status: 'active',
        castleId: 'destination', targetTypes: ['k', 'q'], required: 6, streak: 1 }];
    assert(!bots.plan(state).some(order => order.sourcePieceId === 'castle' &&
        order.unitIds.includes('king')), 'An already-garrisoned castle does not draw out another Royal');
}
for (const kind of ['hold-unit-group-castle', 'hold-unit-type-castle']) {
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[5][5] = [{ id: 'traveller', player: 1, type: 'n',
        contents: [{ id: 'traveller-unit', type: 'n' }] }];
    state.board[5][9] = [{ id: 'destination', player: 1, type: 'r', contents: [
        { id: 'destination-tower', type: 'r', castleId: 'destination', gate: [0, -1] },
        { id: 'captive-horse', type: 'n', prisonerOf: 1 }
    ] }];
    const mission = { kind, status: 'active', castleId: 'destination', required: 6, streak: 0,
        ...(kind === 'hold-unit-group-castle' ? { targetTypes: ['n'] } : { targetType: 'n' }) };
    state.missions.missions = [mission];
    assert(bots.plan(state).some(order => order.pieceId === 'traveller' && order.to[1] > 5),
        `${kind}: a matching non-prisoner fills a castle containing only a prisoner of that type`);
    if (kind === 'hold-unit-group-castle') mission.targetTypes = ['q'];
    else mission.targetType = 'q';
    assert(!bots.plan(state).some(order => order.pieceId === 'traveller' && order.to[1] > 5),
        `${kind}: a unit outside the eligible type set is not diverted`);
}
{
    const state = fixture();
    state.board[1][5] = [];
    state.board[4][4] = [{ id: 'spare', player: 1, type: 'n',
        contents: [{ id: 'spare-horse', type: 'n' }] }];
    state.missions.missions = [{ kind: 'hold-unit-group-castle', status: 'active',
        castleId: 'tower', targetTypes: ['p', 'n'], required: 6, streak: 2 }];
    assert(!bots.plan(state).some(order => order.pieceId === 'spare'),
        'An already-garrisoned castle does not attract redundant units');
    state.board[1][1][0].contents = [
        { id: 'tower', type: 'r', castleId: 'tower', gate: [0, 1] },
        { id: 'captive-horse', type: 'n', prisonerOf: 1 }
    ];
    assert(bots.plan(state).some(order => order.pieceId === 'spare'),
        'A prisoner does not count as a castle garrison');
    state.missions.expiresRound = 2;
    state.round = 1;
    assert(!bots.plan(state).some(order => order.pieceId === 'spare'),
        'An expiring garrison mission that cannot finish does not attract units');
    state.missions.missions.push({ kind: 'no-attack-player', status: 'active', targetPlayer: 2 });
    assert(bots.plan(state).some(order => order.pieceId === 'spare'),
        'An unfinished garrison mission that carries over can still attract units');
    state.missions.missions.pop();
    state.missions.expiresRound = 12;
    state.board[1][1][0].contents[0].castleId = 'different';
    assert(!bots.plan(state).some(order => order.pieceId === 'spare'),
        'A stale garrison mission does not target a different castle');
    state.board[1][1][0].contents[0].castleId = 'tower';
    state.missions.missions[0].status = 'completed';
    assert(!bots.plan(state).some(order => order.pieceId === 'spare'),
        'A completed garrison mission does not attract units');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[1][5] = [];
    state.board[5][5] = [{ id: 'traveller', player: 1, type: 'n',
        contents: [{ id: 'traveller-unit', type: 'n' }] }];
    const adjacent = Array.from(vm.runInContext(
        'getTerritoryNeighbors(5, 5, getTerritoryMap(12, undefined, "legacy", "same"))',
        context), square => Array.from(square))
        .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const earlier = adjacent[0];
    const later = adjacent[1];
    state.missions.missions = [
        { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'traveller-unit' },
            square: earlier, points: 2 },
        { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'traveller-unit' },
            square: later, points: 2 }
    ];
    const order = bots.plan(state).find(entry => entry.pieceId === 'traveller');
    assert(order && order.to.join(':') === earlier.join(':'),
        'An exact goal-score tie resolves to the lexically earlier destination');
    state.missions.missions[1].points = 2.01;
    const nearTie = bots.plan(state).find(entry => entry.pieceId === 'traveller');
    assert(nearTie && nearTie.to.join(':') === later.join(':'),
        'A near tie preserves the slightly higher-scoring goal over tie-break order');
    state.missions.missions[1].points = 5;
    const higherPlan = bots.plan(state);
    const higherValue = higherPlan.find(entry => entry.pieceId === 'traveller');
    assert(higherValue && higherValue.to.join(':') === later.join(':'),
        'A higher-value mission wins between equally distant conflicting goals');
    const retainedKey = higherPlan.goalAssignments[0].continuityKey;
    state.missions.missions[0].points = 2;
    state.missions.missions[1].points = 2;
    state.goalAssignments = [{
        unitId: 'traveller-unit', assignmentKey: 'mission:1', continuityKey: retainedKey, square: later,
        lastSquare: [5, 5], completedSteps: 3
    }];
    const retained = bots.plan(state);
    assert(retained.find(entry => entry.pieceId === 'traveller')?.to.join(':') === later.join(':'),
        'Completed travel progress preserves an equally valuable viable goal');
    assert(retained.goalAssignments.some(assignment =>
        assignment.unitId === 'traveller-unit' && assignment.continuityKey === retainedKey &&
        assignment.completedSteps === 3),
    'The proposed assignment carries forward its completed travel investment');
    state.missions.missions[0].points = 12;
    state.missions.missions[1].points = 2;
    assert(bots.plan(state).find(entry => entry.pieceId === 'traveller')?.to.join(':') === earlier.join(':'),
        'A substantially more valuable goal can still overcome assignment continuity');
    state.missions.missions[0].points = 2;
    state.missions.missions[1].status = 'completed';
    assert(bots.plan(state).find(entry => entry.pieceId === 'traveller')?.to.join(':') === earlier.join(':'),
        'A stale or completed assignment creates no diversion penalty');
    state.missions.missions[1].status = 'active';
    state.missions.missions[0].square = [5, 8];
    state.missions.missions[0].points = 2;
    state.missions.missions[1].square = [5, 2];
    state.missions.missions[1].points = 5;
    state.goalAssignments = [];
    state.round = 5;
    state.missions.expiresRound = 10;
    state.missions.missions[0].points = 2;
    state.missions.missions[0].required = 1;
    state.missions.missions[1].points = 2;
    state.missions.missions[1].required = 4;
    const urgent = bots.plan(state).find(entry => entry.pieceId === 'traveller');
    assert(urgent && urgent.to[1] < 5,
        'An urgent streak mission wins between otherwise equivalent goals');
    state.round = 6;
    const achievable = bots.plan(state).find(entry => entry.pieceId === 'traveller');
    assert(achievable && achievable.to[1] > 5,
        'An achievable goal takes priority when the other streak cannot finish before expiry');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[5][5] = [{ id: 'royal', player: 1, type: 'k',
        contents: [{ id: 'royal-unit', type: 'k' }] }];
    state.board[5][6] = [{ id: 'threat', player: 2, type: 'p',
        contents: [{ id: 'enemy', type: 'p' }] }];
    state.board[8][8] = [{ id: 'heir-queen', player: 1, type: 'p',
        contents: [{ id: 'heir-queen-unit', type: 'q' }] }];
    const queenThreat = Array.from(vm.runInContext(
        'getTerritoryNeighbors(8, 8, getTerritoryMap(12, undefined, "legacy", "same"))',
        context), square => Array.from(square))[0];
    state.board[queenThreat[0]][queenThreat[1]] = [{ id: 'queen-threat', player: 2, type: 'p',
        contents: [{ id: 'queen-enemy', type: 'p' }] }];
    state.objectives = [{ kind: 'clean-dynasty', points: 8, royalUnits: [
        { id: 'royal-unit', type: 'k' }, { id: 'heir-queen-unit', type: 'q' }
    ] }];
    const dynastyPlan = bots.plan(state);
    for (const [pieceId, row, column] of [['royal', 5, 6], ['heir-queen', ...queenThreat]]) {
        const order = dynastyPlan.find(entry => entry.pieceId === pieceId);
        const distance = order && vm.runInContext(
            `getTerritoryDistance(${JSON.stringify(order.to)}, [${row}, ${column}], ` +
                'getTerritoryMap(12, undefined, "legacy", "same"))',
            context);
        assert(order && distance > 1,
            `Clean Dynasty preserves threatened ${pieceId === 'royal' ? 'King' : 'Queen'} heirs`);
    }
    state.board[8][8] = [];
    state.board[queenThreat[0]][queenThreat[1]] = [];
    state.objectives = [{ kind: 'royal-death-penalty', unitIds: ['royal-unit'], points: -5 }];
    const escape = bots.plan(state).find(order => order.pieceId === 'royal');
    assert(escape && Math.max(Math.abs(escape.to[0] - 5), Math.abs(escape.to[1] - 6)) > 1,
        'A threatened royal retreats even without a specific protection mission');
    state.missions.missions = [{ kind: 'stay-still', status: 'active',
        targetUnit: { id: 'royal-unit' }, required: 6, streak: 5, points: 1000 }];
    state.missions.missions.push({ kind: 'attack-player', status: 'active',
        targetPlayer: 2, points: 1000 });
    state.objectives = [
        { kind: 'executioner', points: 1000, completed: false },
        { kind: 'royal-death-penalty', unitIds: ['royal-unit'], points: -1000, completed: false }
    ];
    const priorityEscape = bots.plan(state).find(order => order.pieceId === 'royal');
    assert(priorityEscape && Math.max(Math.abs(priorityEscape.to[0] - 5),
        Math.abs(priorityEscape.to[1] - 6)) > 1,
    'Immediate Royal safety overrides high-value missions, objectives, and a death penalty');
    state.biomes = Array.from({ length: 12 }, () => Array(12).fill('mountain'));
    state.biomes[5][5] = 'plains';
    state.biomes[5][6] = 'plains';
    assert(!bots.plan(state).some(order => order.pieceId === 'royal'),
        'An exposed Royal does not pursue rewards when no legal safe escape exists');
    state.biomes = Array.from({ length: 12 }, () => Array(12).fill('plains'));
    state.board[5][6] = [];
    state.missions.missions = [];
    state.objectives = [];
    state.missions.missions = [{ kind: 'hold-nearby', status: 'active',
        targetUnit: { id: 'royal-unit' }, square: [5, 8] }];
    const move = bots.plan(state).find(order => order.pieceId === 'royal');
    assert(move && !move.isUnmerge, 'A lone unthreatened royal moves without an invalid split');
    state.board[4][5] = [{ id: 'tempting-target', player: 2, type: 'p',
        contents: [{ id: 'tempting-unit', type: 'p' }] }];
    state.missions.missions = [
        { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'royal-unit' },
            square: [5, 8], points: 1 },
        { kind: 'attack-player', status: 'active', targetPlayer: 2, points: 6 }
    ];
    const missionMove = bots.plan(state).find(order => order.pieceId === 'royal');
    assert(missionMove && !(missionMove.to[0] === 4 && missionMove.to[1] === 5),
        'A royal assigned to a holding mission does not divert into a higher-value attack');
}
{
    const state = fixture();
    state.board[1][1] = [];
    state.board[2][2] = [{ id: 'mobile', player: 1, type: 'n', contents: [
        { id: 'horse', type: 'n' }, { id: 'captive', type: 'q', prisonerOf: 1 }
    ] }];
    state.round = 2;
    state.forceMarch = [{ pieceId: 'mobile', used: false }];
    state.missions.missions = [
        { kind: 'hold-province', status: 'active', targetUnit: { id: 'horse' }, province: 5 },
        { kind: 'release-prisoner', status: 'active', targetUnit: { id: 'captive' } }
    ];
    const orders = bots.plan(state);
    assert(orders.some(order => order.prisonerAction === 'release'));
    assert(orders.some(order => order.pieceId === 'mobile' && !order.prisonerAction && !order.forceMarch),
        'A released prisoner does not cause an unnecessary and invalid force-march order');
}
for (const size of [12, 16]) {
    const state = fixture();
    state.boardSize = size;
    state.board = Array.from({ length: size }, () => Array.from({ length: size }, () => []));
    state.biomes = Array.from({ length: size }, () => Array(size).fill('plains'));
    state.board[1][1] = [{ id: 'traveller', player: 1, type: 'n',
        contents: [{ id: 'traveller-unit', type: 'n' }] }];
    state.missions.missions = [{ kind: 'hold-province', status: 'active',
        targetUnit: { id: 'traveller-unit' }, province: 5, required: 4, streak: 0 }];
    let position = [1, 1];
    let held = 0;
    for (let round = 1; round <= 12 && held < 4; round++) {
        state.round = round;
        const order = bots.plan(state).find(entry => entry.pieceId === 'traveller');
        if (order) {
            const [piece] = state.board[position[0]][position[1]];
            state.board[position[0]][position[1]] = [];
            position = Array.from(order.to);
            state.board[position[0]][position[1]] = [piece];
        }
        const province = Math.floor(position[0] * 4 / size) * 4 +
            Math.floor(position[1] * 4 / size);
        held = province === 5 ? held + 1 : 0;
    }
    assert.equal(held, 4, `A bot reaches and holds a mission province on a ${size}x${size} board`);
}
{
    const kinds = [
        'attack-player', 'attack-unit', 'kill-unit', 'capture-unit', 'kill-royal',
        'hold-prisoner', 'release-prisoner', 'free-prisoner',
        'no-attack-player', 'avoid-player', 'protect-unit', 'avoid-capture', 'avoid-kill',
        'protect-castle', 'protect-resource', 'keep-enemies-out',
        'capture-castle', 'no-siege-castle', 'cancel-siege',
        'raid', 'raid-three', 'raid-count',
        'hold-unit-group-castle', 'hold-unit-type-castle', 'hold-castle',
        'hold-province', 'return-unit', 'enter-enemy-province', 'fallback',
        'hold-nearby', 'stay-still'
    ];
    const ruleKinds = [...fs.readFileSync('js/mission-rules.js', 'utf8')
        .matchAll(/case '([^']+)':/g)].map(match => match[1]);
    assert.deepEqual([...new Set(ruleKinds)].sort(), [...kinds].sort(),
        'The mission lifecycle matrix includes every current and legacy labeled mission');
    const fieldsByKind = {
        'attack-player': ['targetPlayer'],
        'attack-unit': ['targetPlayer', 'targetUnit'],
        'kill-unit': ['targetPlayer', 'targetUnit'],
        'capture-unit': ['targetPlayer', 'targetUnit'],
        'kill-royal': ['targetPlayer', 'targetUnit'],
        'hold-prisoner': ['targetPlayer', 'targetUnit', 'streak'],
        'release-prisoner': ['targetPlayer', 'targetUnit'],
        'free-prisoner': ['targetPlayer', 'targetUnit'],
        'no-attack-player': ['targetPlayer', 'required', 'streak'],
        'avoid-player': ['targetPlayer'],
        'protect-unit': ['targetUnit'],
        'avoid-capture': ['targetUnit'],
        'avoid-kill': ['targetUnit'],
        'protect-castle': ['castleId'],
        'protect-resource': ['province', 'resourceType', 'square', 'targetPlayer'],
        'keep-enemies-out': ['required', 'streak'],
        'capture-castle': ['targetPlayer', 'castleId', 'square'],
        'no-siege-castle': ['targetPlayer', 'castleId', 'square'],
        'cancel-siege': ['siegeId', 'targetPlayer', 'castleId', 'square', 'pieceId'],
        raid: ['targetPlayer', 'province', 'resourceType', 'square'],
        'raid-three': ['targetPlayer', 'province', 'resourceType', 'square', 'required', 'turns'],
        'raid-count': ['targetPlayer', 'province', 'resourceType', 'square', 'required', 'turns'],
        'hold-unit-group-castle': ['targetTypes', 'castleId', 'required', 'streak'],
        'hold-unit-type-castle': ['targetType', 'castleId', 'required', 'streak'],
        'hold-castle': ['units', 'castleId', 'required', 'streak'],
        'hold-province': ['targetUnit', 'province', 'required', 'streak'],
        'return-unit': ['targetUnit', 'province'],
        'enter-enemy-province': ['targetPlayer', 'targetUnit', 'province'],
        fallback: ['units', 'all'],
        'hold-nearby': ['targetUnit', 'square', 'required', 'streak'],
        'stay-still': ['targetUnit', 'lastSquare', 'required', 'streak']
    };
    const policy = state => {
        const plan = bots.plan(state);
        return JSON.stringify({
            orders: plan, assignments: plan.goalAssignments,
            alliance: bots.wantsAlliance(state, 2),
            hostileAction: bots.mayUseHostileAction(state, 2),
            capture: bots.captureFate(state, {
                id: 'captive', player: 2, type: 'q', originalPlayer: 2
            })
        });
    };
    let influential = 0;
    for (const kind of kinds) {
        const state = fixture();
        state.round = 5;
        state.activePlayers = [true, true, false, false];
        state.eliminated = [false, false, true, true];
        state.visibility = Array.from({ length: 12 }, () => Array(12).fill(true));
        state.board = Array.from({ length: 12 }, () =>
            Array.from({ length: 12 }, () => []));
        state.provinceCells = Array(144).fill(1);
        state.provinceCells[13] = 0;
        state.provinceOwners = [1, 2, ...Array(14).fill(null)];
        state.resources[0] = { food: 5, wood: 5, gold: 5 };
        state.board[1][1] = [{
            id: 'home', player: 1, type: 'r', inspectable: true, contents: [
                { id: 'home-tower', player: 1, type: 'r', castleId: 'home', gate: [0, 1] },
                { id: 'home-guard', player: 1, type: 'n' },
                { id: 'captive', player: 1, type: 'q', originalPlayer: 2,
                    prisonerOf: 1, prisonerSinceRound: 1 }
            ]
        }];
        state.board[5][3] = [{
            id: 'runner', player: 1, type: 'n', inspectable: true,
            contents: [
                { id: 'runner-unit', player: 1, type: 'n' },
                { id: 'escort', player: 1, type: 'n' },
                { id: 'scout', player: 1, type: 'b' },
                { id: 'raider', player: 1, type: 'p' }
            ]
        }];
        state.board[5][7] = [{
            id: 'target', player: 2, type: 'r', inspectable: true, contents: [
                { id: 'target-tower', player: 2, type: 'r', castleId: 'target', gate: [0, -1] },
                { id: 'enemy-unit', player: 2, type: 'k' },
                { id: 'rescued-unit', player: 2, type: 'n', originalPlayer: 1, prisonerOf: 2 }
            ]
        }];
        state.resourceSites = [{ province: 1, type: 'gold', square: [5, 5] }];
        if (kind === 'cancel-siege') {
            state.sieges = [{
                id: 'siege', towerSquare: [5, 7], towerTimer: 2,
                attackers: [{ pieceId: 'runner', player: 1, sourceSquare: [5, 3], timer: 2 }]
            }];
        }
        const ownTarget = ['protect-unit', 'avoid-capture', 'avoid-kill', 'hold-province',
            'return-unit', 'enter-enemy-province', 'hold-nearby', 'stay-still'].includes(kind);
        const schema = {
            kind, status: 'active', points: 12, targetPlayer: 2,
            targetUnit: { id: ownTarget ? 'runner-unit' :
                kind === 'free-prisoner' ? 'rescued-unit' :
                    ['release-prisoner', 'hold-prisoner'].includes(kind) ? 'captive' : 'enemy-unit' },
            castleId: ['capture-castle', 'no-siege-castle'].includes(kind) ? 'target' : 'home',
            province: kind === 'return-unit' || kind === 'protect-resource' ? 0 : 1,
            resourceType: 'gold',
            square: ['capture-castle', 'no-siege-castle', 'cancel-siege'].includes(kind)
                ? [5, 7] : ['raid', 'raid-three', 'raid-count', 'protect-resource'].includes(kind)
                    ? [5, 5] : [5, 4],
            lastSquare: [5, 3], required: 4, streak: 0, turns: 0,
            units: [{ id: 'runner-unit' }], all: false,
            targetTypes: ['p', 'n'], targetType: 'n', siegeId: 'siege', pieceId: 'runner'
        };
        const mission = {
            kind, status: 'active', points: 12,
            ...Object.fromEntries(fieldsByKind[kind].map(field => [field, schema[field]]))
        };
        state.missions = { startRound: 1, expiresRound: 12, missions: [] };
        const baseline = policy(state);
        state.missions.missions = [mission];
        const active = policy(state);
        influential += Number(active !== baseline);
        for (const status of ['completed', 'failed']) {
            mission.status = status;
            assert.equal(policy(state), baseline,
                `${status} ${kind} affects neither plans, assignments, diplomacy nor capture decisions`);
            assert.equal(bots.scoreGoal(state, {
                square: mission.square, weight: 40, mission
            }, 1, null), 0, `A ${status} ${kind} has no strategic goal score`);
        }
        mission.status = 'active';
        for (const bounds of [
            { startRound: 1, expiresRound: 4 },
            { startRound: 6, expiresRound: 17 }
        ]) {
            Object.assign(state.missions, bounds);
            assert.equal(policy(state), baseline,
                `Out-of-window ${kind} affects no decision path`);
            assert.equal(bots.scoreGoal(state, {
                square: mission.square, weight: 40, mission
            }, 1, null), 0, `Out-of-window ${kind} has no goal score`);
        }
        Object.assign(state.missions, { startRound: 5, expiresRound: 12 });
        assert.equal(policy(state), active, `${kind} is eligible on its batch's first round`);
        state.round = 12;
        state.missions.missions = [mission, { kind: 'stay-still', status: 'failed' }];
        const carryover = policy(state);
        state.missions.expiresRound = 23;
        assert.equal(policy(state), carryover,
            `A carried ${kind} does not inherit the last mission's imminent removal`);

        state.round = 5;
        state.missions = { startRound: 1, expiresRound: 20, missions: [mission] };
        const goal = { square: schema.square, weight: 40, mission };
        assert.equal(bots.scoreGoal(state, goal, 17, null, [], 0, [1, 1]), 0,
            `${kind}: an expiring goal cannot arrive after its last possible scoring round`);
        state.missions.missions.push({ kind: 'stay-still', status: 'failed' });
        if (bots.scoreGoal(state, goal, 2, null) > 0) {
            assert(bots.scoreGoal(state, goal, 17, null) > 0,
                `${kind}: carryover removes the current refresh's travel deadline`);
        }
        state.missions.missions.pop();
        const expiring = JSON.parse(JSON.stringify(state));
        expiring.round = expiring.missions.expiresRound;
        assert(!bots.plan(expiring).goalAssignments.some(entry => entry.assignmentKey === 'mission:0'),
            `${kind}: a distant or unfinished last mission cannot retain an expiring assignment`);

        const blocked = JSON.parse(JSON.stringify(state));
        blocked.biomes = blocked.board.map(row => row.map(square =>
            square.some(piece => piece.player === 1) ? 'plains' : 'mountain'));
        assert(!bots.plan(blocked).some(order => !order.prisonerAction && !order.siegeCancel),
            `${kind}: an impossible route cannot create a move, split, assault or teleport`);

        const stale = JSON.parse(JSON.stringify(state));
        const staleMission = stale.missions.missions[0];
        if (staleMission.targetUnit) staleMission.targetUnit.id = 'missing-unit';
        if (staleMission.units) staleMission.units = [{ id: 'missing-unit' }];
        if (staleMission.castleId) staleMission.castleId = 'missing-castle';
        if (['raid', 'raid-three', 'raid-count', 'protect-resource'].includes(kind)) {
            stale.resourceSites = [];
        }
        if (kind === 'cancel-siege') stale.sieges = [];
        if (kind === 'fallback' || kind === 'keep-enemies-out') {
            stale.provinceOwners = Array(16).fill(null);
        }
        if (['attack-player', 'avoid-player', 'no-attack-player'].includes(kind)) {
            stale.activePlayers[1] = false;
            stale.eliminated[1] = true;
            stale.board = stale.board.map(row => row.map(square =>
                square.filter(piece => piece.player !== 2)));
        }
        const stalePlan = bots.plan(stale);
        assert(!stalePlan.goalAssignments.some(entry => entry.assignmentKey === 'mission:0'),
            `${kind}: a missing/stale eligible target or holding cannot acquire a goal assignment`);
        if (kind === 'release-prisoner') {
            assert(!stalePlan.some(order => order.prisonerAction === 'release'),
                'A stale release mission cannot release another captive');
        }
        if (kind === 'cancel-siege') {
            assert(!stalePlan.some(order => order.siegeCancel),
                'A stale cancellation mission cannot cancel an unrelated siege');
        }

        const concealed = JSON.parse(JSON.stringify(state));
        concealed.board.forEach((row, r) => row.forEach((square, c) => square.forEach(piece => {
            if (piece.player === 1) return;
            piece.inspectable = false;
            piece.contents = [{
                id: `visible:${r}:${c}:${piece.player}:0`, player: piece.player, type: piece.type,
                ...(piece.type === 'r' ? { gate: [0, -1] } : {})
            }];
        })));
        const concealedPlan = bots.plan(concealed);
        if (['attack-unit', 'kill-unit', 'kill-royal'].includes(kind)) {
            assert(!concealedPlan.goalAssignments.some(entry => entry.assignmentKey === 'mission:0'),
                `${kind}: an anonymous stack is not a known named target`);
        }
        if (['capture-unit', 'hold-prisoner', 'free-prisoner'].includes(kind)) {
            assert(!concealedPlan.goalAssignments.some(entry =>
                entry.assignmentKey === 'mission:0' && entry.square.join(':') === '5:7'),
            `${kind}: hidden custody/identity can generate only a scout goal, not an inferred target`);
        }
        assert(!JSON.stringify(concealedPlan).includes('enemy-unit'),
            `${kind}: no hidden enemy unit identity appears in proposed orders`);
    }
    assert(influential >= 15,
        'The lifecycle matrix exercises meaningful mission effects, not only empty plans');
}
{
    const state = fixture();
    state.board = Array.from({ length: 12 }, () =>
        Array.from({ length: 12 }, () => []));
    state.biomes = Array.from({ length: 12 }, () => Array(12).fill('mountain'));
    for (const column of [3, 4, 5]) state.biomes[5][column] = 'plains';
    state.board[5][3] = [{ id: 'a-runner', player: 1, type: 'n',
        contents: [{ id: 'merge-runner', player: 1, type: 'n' }] }];
    state.board[5][4] = [{ id: 'gate-army', player: 1, type: 'b',
        contents: [{ id: 'gate-bishop', player: 1, type: 'b' }] }];
    state.missions.missions = [{
        kind: 'hold-nearby', status: 'active', targetUnit: { id: 'merge-runner' },
        square: [5, 5], required: 2, streak: 0, points: 3
    }];
    assert(bots.plan(state).some(order => order.pieceId === 'a-runner' &&
        order.mergeWithPieceId === 'gate-army' && order.to.join(':') === '5:4'),
    'A named mission can use an intermediate friendly merge on its only legal route');
    const unit = state.board[5][4][0].contents[0];
    for (const phase of ['embarking', 'disembarking', 'arrival']) {
        unit.riverTransit = { phase };
        assert(!bots.plan(state).some(order => order.pieceId === 'a-runner'),
            `A ${phase} army is not used as an intermediate merge target`);
    }
    delete unit.riverTransit;
    state.sieges = [{
        id: 'gate-siege', towerSquare: [5, 5], towerTimer: 2,
        attackers: [{ pieceId: 'gate-army', player: 1, sourceSquare: [5, 4], timer: 2 }]
    }];
    assert(!bots.plan(state).some(order => order.pieceId === 'a-runner'),
        'A friendly siege participant is not used as an intermediate merge target');
    state.sieges = [];
    state.biomes[5][5] = 'mountain';
    assert(!bots.plan(state).some(order => order.pieceId === 'a-runner'),
        'A merge is not proposed when the mission has no reachable destination');
}
console.log('Bot strategy checks passed.');
