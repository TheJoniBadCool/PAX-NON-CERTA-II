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
    const evaluate = (goal, steps = 1, attackOdds = null, commitments = 0, first = [4, 4]) =>
        bots.scoreGoal(state, goal, steps, attackOdds, [], commitments, first);
    const lowValue = { weight: 30, objective: { points: 2 } };
    const highValue = { weight: 30, objective: { points: 10 } };
    assert(evaluate(highValue) > evaluate(lowValue),
        'Goal value reflects permanent objective points');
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
}
{
    const state = fixture();
    state.builderProgress = { castles: [], resources: [] };
    state.objectives = [{ kind: 'builder', points: 5 }];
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
    const ordinary = bots.purchasePriority(state, 'castle', 'tower');
    state.objectives = [{ kind: 'capital-loss-penalty', castleId: 'tower', completed: false }];
    assert(bots.purchasePriority(state, 'castle', 'tower') > ordinary,
        'Bots place extra value on reinforcing a threatened capital');
}
{
    const state = fixture();
    const candidate = (player, count, terrainBonus = 0) => ({
        player, pieceId: `side-${player}`, terrainBonus,
        contents: Array.from({ length: count }, (_, i) => ({ id: `${player}-${i}`, player, type: 'p' }))
    });
    const close = { candidates: [candidate(1, 2), candidate(2, 2, 0.25)] };
    assert(bots.useBattleCard(state, close), 'A ward is useful in a close battle');
    assert(bots.useBattleCard(state, close, 'inspiring-speech'),
        'Inspiring Speech is useful in a close battle');
    const overwhelming = { candidates: [candidate(1, 8), candidate(2, 1, 0.25)] };
    assert(!bots.useBattleCard(state, overwhelming),
        'A ward is saved when odds are already capped despite proportional size advantage');
    assert(!bots.useBattleCard(state, overwhelming, 'inspiring-speech'),
        'Inspiring Speech is saved when odds are already capped despite proportional size advantage');
    const protectedBattle = { candidates: [candidate(1, 2), candidate(2, 4, 0.25)] };
    protectedBattle.candidates[0].contents[0].type = 'k';
    assert(bots.useBattleCard(state, protectedBattle), 'A ward can protect a royal in an unfavorable battle');
    close.candidates[1].terrainBonus = 0;
    assert(!bots.useBattleCard(state, close), 'A spent terrain bonus cannot justify another card');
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
        contents: Array.from({ length: 5 }, (_, i) => ({ id: `attacker-${i}`, type: 'p' })) }];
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
    square: [2, 2], province: 0, targetPlayer: 2 }];
view.provinceOwners[0] = 2;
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
        'An expiring higher-value kill can outweigh a new Bounty capture');
    state.objectives[0].points = 4;
    assert.equal(bots.captureFate(state, royal), 'keep',
        'A more valuable Bounty can outweigh the expiring kill');
    state.objectives[0].points = 2;
    state.missions.expiresRound = 10;
    assert.equal(bots.captureFate(state, royal), 'keep',
        'A kill can follow Bounty scoring when enough rounds remain');
    state.missions.expiresRound = 9;
    assert.equal(bots.captureFate(state, royal), 'execute',
        'The capture round and Bounty scoring round both count against the kill deadline');
    state.missions.missions.push({ kind: 'fallback', status: 'active' });
    assert.equal(bots.captureFate(state, royal), 'keep',
        'A carryover kill can follow Bounty scoring');

    state.missions = { expiresRound: 3, missions: [kill] };
    state.board[1][1][0].contents.push({ ...royal, player: 1, originalPlayer: 2,
        prisonerOf: 1, prisonerSinceRound: 0 });
    assert(bots.plan(state).some(order => order.unitId === royal.id &&
        order.prisonerAction === 'execute'), 'An expiring kill can outweigh an existing Bounty hold');
    state.round = 8;
    state.missions.expiresRound = 9;
    assert(!bots.plan(state).some(order => order.unitId === royal.id && order.prisonerAction),
        'A nearly completed Bounty can score before an expiring kill');
    state.missions.expiresRound = 8;
    assert(bots.plan(state).some(order => order.unitId === royal.id &&
        order.prisonerAction === 'execute'),
    'A kill expiring on the Bounty scoring round cannot follow the hold');
    state.missions = { expiresRound: 3, missions: [{
        kind: 'release-prisoner', status: 'active', targetPlayer: 2,
        targetUnit: { id: royal.id }, points: 3
    }] };
    state.round = 1;
    assert(bots.plan(state).some(order => order.unitId === royal.id &&
        order.prisonerAction === 'release'), 'An expiring release also competes with Bounty');
    state.missions.missions = [kill];
    delete state.board[1][1][0].contents.at(-1).prisonerSinceRound;
    assert(bots.plan(state).some(order => order.unitId === royal.id &&
        order.prisonerAction === 'execute'), 'A captive without a custody start cannot score Bounty');
    state.missions.missions = [kill, { kind: 'capture-unit', status: 'active', targetPlayer: 2,
        targetUnit: { id: royal.id }, points: 3 }];
    assert.equal(bots.captureFate(state, royal), 'keep',
        'An untriggered capture mission still requires retaining the royal');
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
assert.equal(bots.purchaseAllowed(view, { food: 2 }), true,
    'Bots can buy upgrades when the food reserve remains intact');
assert.equal(bots.acceptsTrade(view, { give: { wood: 8 }, receive: { food: 3 } }), false,
    'Bots refuse a valuable trade that spends the last food reserved for an endangered province');
view.provinceFood[1] = 2;
view.provinceFoodOwners[1] = 1;
view.resources[0].food = 1;
assert(bots.acceptsTrade(view, { give: { food: 1 }, receive: { wood: 1 } }),
    'Bots accept a food-improving trade even when they cannot yet meet their full reserve');
assert(bots.purchaseAllowed(view, { gold: 1 }, 'horse'),
    'A food shortage does not forbid purchases that spend no food');
view.provinceFoodOwners[1] = null;
view.resources[0].food = 3;
view.provinceFood[0] = 4;
view.resources[0].gold = 5;
view.objectives = [{ kind: 'richest', points: 2 }, { kind: 'builder', points: 5, completed: false }];
assert(bots.purchaseAllowed(view, { gold: 1 }, 'castle'),
    'A higher-value Builder objective can justify spending gold despite Richest');
assert(!bots.purchaseAllowed(view, { gold: 1 }, 'lucky'),
    'Richest still reserves gold against unrelated purchases');
view.objectives = [{ kind: 'richest', points: 5 }, { kind: 'builder', points: 2, completed: false }];
assert(!bots.purchaseAllowed(view, { gold: 1 }, 'castle'),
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
view.resources[0].food = 3;
view.resources[0].gold = 10;
assert.equal(bots.mercenaryBidLimit(view), 1, 'Bots preserve a gold reserve when bidding');
view.objectives = [{ kind: 'richest' }];
assert(bots.mercenaryBidLimit(view) < 0, 'Richest bots preserve their larger gold reserve');
view.objectives = [];
{
    const state = fixture();
    state.resources[0] = { food: 5, gold: 20 };
    assert.equal(bots.mercenaryBidLimit(state, { type: 'n' }), 1,
        'Bots limit speculative bids without a strategic need');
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
    assert.equal(bots.mercenaryBidLimit(state, { type: 'p' }), 1,
        'A slower Pawn does not receive the Horse raid bonus');
}
view.provinceFood[0] = null;
view.provinceFoodOwners[0] = null;
view.resources[0] = { food: 5, wood: 5 };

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
view.missions.missions = [{ kind: 'protect-unit', status: 'active', targetUnit: { id: 'pawn2' } }];
assert(bots.plan(view).some(order => order.pieceId === 'mobile' && order.siegeCancel),
    'A protected unit leaves an existing siege rather than attacking');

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
        square: [2, 4], province: 1, required: 4 }];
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
    const move = bots.plan(state).find(order => order.pieceId === 'horse-army');
    assert(move && move.to[1] > 2, 'A horse seeks an unowned gold site for Richest');
    state.board[2][2] = [];
    state.board[2][4] = [{ id: 'horse-army', player: 1, type: 'n',
        contents: [{ id: 'horse', type: 'n' }] }];
    assert(!bots.plan(state).some(order => order.pieceId === 'horse-army'),
        'The raider remains on a needed resource site to collect production');
    state.resources[0].gold = 8;
    assert(!bots.plan(state).some(order => order.pieceId === 'horse-army'),
        'An active Richest objective keeps a raider on a gold site despite a current surplus');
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
    state.objectives = [{ kind: 'death', targetPlayer: 2, unitId: 'named-target', points: 10 }];
    assert(bots.plan(state).some(order => order.pieceId === 'objective-hunter' &&
        order.to[0] === 5 && order.to[1] === 6),
    'Death-objective bots pursue the visible named target');
    state.objectives = [{ kind: 'protector', targetPlayer: 2, points: 10 }];
    assert(bots.plan(state).some(order => order.pieceId === 'objective-hunter' &&
        order.to[0] === 5 && order.to[1] === 6),
    'Legacy Protector objectives pursue the named player for elimination');
    state.objectives = [{ kind: 'defeat', targetPlayer: 2, points: 10 }];
    assert(bots.plan(state).some(order => order.pieceId === 'objective-hunter' &&
        order.to[0] === 5 && order.to[1] === 6),
    'Defeat-objective bots pursue the named opponent army');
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
}
{
    const state = fixture();
    state.board[1][2] = [{ id: 'blocker', player: 1, type: 'n',
        contents: [{ id: 'blocker-unit', type: 'n' }] }];
    state.missions.missions = [{ kind: 'hold-nearby', status: 'active',
        targetUnit: { id: 'blocker-unit' }, square: [1, 2] }];
    assert(!bots.plan(state).some(order => order.pieceId === 'castle'),
        'A stationary unit blocking a castle gate does not produce an invalid merge');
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
        'A +10% size bonus does not overcome the defender\'s +30% equipment bonus');
    state.board[5][5][0].contents.push({ id: 'second-escort', type: 'p' });
    assert(!bots.plan(state).some(order => order.pieceId === 'attacker'),
        'A +32% size bonus is insufficient to pass the bot attack threshold');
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
    const order = bots.plan(state).find(entry => entry.pieceId === 'scout');
    assert(order && order.to[1] > 3 && order.to[1] < 7,
        'A Bishop approaches an uninspectable enemy to seek a named mission target');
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
    state.board[2][2] = [{ id: 'guard', player: 1, type: 'n',
        contents: [{ id: 'guard-unit', type: 'n' }] }];
    state.missions.missions = [{ kind: 'protect-unit', status: 'active',
        targetUnit: { id: 'guard-unit' } }];
    assert(!bots.plan(state).some(order => order.pieceId === 'guard'),
        'A protected mobile unit does not initiate a voluntary attack');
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
    assert(moves(), 'A stale last stay-still mission does not immobilize the unit');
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
    assert(!bots.plan(state).some(order => order.pieceId === 'royal'),
        'An active stay-still mission prevents defensive movement');
    state.missions.missions = [{ kind: 'avoid-player', status: 'active', targetPlayer: 2 }];
    assert(bots.plan(state).some(order => order.pieceId === 'royal' && order.to[1] < 5),
        'An avoid-player mission causes a threatened unit to retreat from that player');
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
    state.missions.missions = [{ kind: 'raid-count', status: 'active', targetPlayer: 2,
        province: 5, square: [4, 4], required: 4, points: 6 }];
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
        square: [4, 4], required: 4, turns: 1, points: 3 };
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
    const raid = { kind: 'raid-count', status: 'active', targetPlayer: 2, province: 5,
        square: [4, 4], required: 4, turns: 0, points: 3 };
    state.missions = { expiresRound: 4, missions: [raid] };
    assert(!bots.plan(state).some(order => order.pieceId === 'horse-stack'),
        'A raid that cannot finish after the minimum travel time does not attract an army');
    raid.turns = 3;
    assert(bots.plan(state).some(order => order.pieceId === 'horse-stack'),
        'Accumulated raid turns can make the same trip feasible');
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
    state.missions.missions = [
        { kind: 'release-prisoner', status: 'active', targetUnit: { id: 'captive' } },
        { kind: 'hold-prisoner', status: 'active', targetPlayer: 2, targetUnit: { id: 'captive' } }
    ];
    assert(!bots.plan(state).some(order => order.prisonerAction),
        'A hold-prisoner mission takes precedence over releasing the same prisoner');
    assert.equal(bots.wantsAlliance(state, 2), false,
        'An alliance must not automatically release a mission prisoner');
    state.missions.missions.push({ kind: 'kill-unit', status: 'active', targetUnit: { id: 'captive' } });
    assert.equal(bots.captureFate(state, { id: 'captive' }), 'keep',
        'Keeping a prisoner takes precedence over a conflicting kill mission');
    state.missions.missions = [state.missions.missions[0]];
    state.objectives = [{ kind: 'plotter', royalUnits: [{ id: 'captive', type: 'q' }] }];
    assert(!bots.plan(state).some(order => order.prisonerAction),
        'A Plotter royal is not released for a lower-value release mission');
    state.objectives = [];
    assert(bots.plan(state).some(order => order.prisonerAction === 'release'),
        'A release mission is executed when it does not conflict');
    state.missions.missions.push({ kind: 'kill-unit', status: 'active', targetUnit: { id: 'captive' } });
    assert(bots.plan(state).some(order => order.prisonerAction === 'execute'),
        'An already held prisoner can satisfy a higher-value kill mission');
    state.missions.missions.push({ kind: 'hold-prisoner', status: 'active',
        targetPlayer: 2, targetUnit: { id: 'captive' } });
    assert(!bots.plan(state).some(order => order.prisonerAction),
        'A hold-prisoner mission prevents executing the same prisoner');
    state.missions.missions.find(mission => mission.kind === 'kill-unit').points = 5;
    assert(!bots.plan(state).some(order => order.prisonerAction),
        'Holding first can earn both a hold and a higher-point kill');
    assert.equal(bots.captureFate(state, { id: 'captive' }), 'keep',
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
    assert.equal(bots.captureFate(state, { id: 'captive' }), 'keep',
        'A new capture is kept to trigger capture points before a later execution');
    state.missions.missions = [
        { kind: 'capture-unit', status: 'active', triggered: true, targetUnit: { id: 'captive' } },
        { kind: 'kill-unit', status: 'active', targetUnit: { id: 'captive' } }
    ];
    assert(bots.plan(state).some(order => order.prisonerAction === 'execute'),
        'A triggered capture mission does not indefinitely prevent execution');
    state.missions.missions = [
        { kind: 'release-prisoner', status: 'active', targetUnit: { id: 'captive' }, points: 5 },
        { kind: 'kill-unit', status: 'active', targetUnit: { id: 'captive' }, points: 3 }
    ];
    assert(bots.plan(state).some(order => order.prisonerAction === 'release'),
        'A higher-point release can outweigh an incompatible kill');
    state.objectives = [{ kind: 'plotter', points: 4, royalUnits: [{ id: 'captive' }] }];
    assert(bots.plan(state).some(order => order.prisonerAction === 'execute'),
        'Executing a royal preserves Plotter progress while releasing it can lose that progress');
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
    state.missions.missions = [
        { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'traveller-unit' },
            square: [5, 8], points: 1 },
        { kind: 'hold-nearby', status: 'active', targetUnit: { id: 'traveller-unit' },
            square: [5, 2], points: 5 }
    ];
    const order = bots.plan(state).find(entry => entry.pieceId === 'traveller');
    assert(order && order.to[1] < 5,
        'A higher-value mission wins between equally distant conflicting goals');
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
    state.objectives = [{ kind: 'royal-death-penalty', unitIds: ['royal-unit'], points: -5 }];
    const escape = bots.plan(state).find(order => order.pieceId === 'royal');
    assert(escape && Math.max(Math.abs(escape.to[0] - 5), Math.abs(escape.to[1] - 6)) > 1,
        'A threatened royal retreats even without a specific protection mission');
    state.board[5][6] = [];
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
console.log('Bot strategy checks passed.');
