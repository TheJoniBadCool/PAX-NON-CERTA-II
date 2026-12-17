// Run with: node tests/battle-rules.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const context = vm.createContext({
    Math: Object.create(Math), console,
    renderRetreatTable() {}, logAction() {}, coordsToNotation() { return 'test'; }
});
['constants', 'models', 'game-state', 'map-geometry', 'board-utils', 'movement-rules', 'battle-rules', 'retreat-rules'].forEach(name =>
    vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context));
const api = vm.runInContext(`const gameState = new GameState();
    ({ state: gameState, createUnit, getRoutedStacks, getRoutedStats, getUnitStats,
       getPieceContents, getBattleCandidateData, casualtyChance,
       resolveCandidateCasualties, queueRetreat, processRetreatsAtRoundStart })`, context);
const state = api.state;
const unit = (type, id = type) => api.createUnit(1, type, id, id);
const candidate = (contents, player = 1) => ({
    id: `piece-${player}`, pieceId: `piece-${player}`, player, contents
});
const weaponedPawn = (player, weapon, id) => ({
    ...api.createUnit(player, 'p', id, id), pawnWeapon: weapon
});
function close(actual, expected) {
    assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} != ${expected}`);
}
function reset(round = 1) {
    state.reset();
    state.seaEnabled = false;
    state.boardSize = 16;
    state.round = round;
    state.board = Array.from({ length: 16 }, () => Array(16).fill(null));
}
reset();
const queen = unit('q');
const king = unit('k');
const pawn = unit('p');
close(api.casualtyChance(queen, 0, true, false), 0.60 * 1.10);
close(api.casualtyChance(king, 0, true, false), 0.75 * 1.10);
close(api.casualtyChance(queen, 0.5, true, false), 0.60 * 0.5 * 1.10);
close(api.casualtyChance(queen, 0, true, false, [queen, pawn]), 0.10 * 1.10);
close(api.casualtyChance(king, 0, true, false, [king, queen]), 0.50 * 1.10);
close(api.casualtyChance(queen, 0.5, false, false), 0.10 * 0.5 * 0.5);
close(api.casualtyChance(king, 0.5, false, false), 0.50 * 0.5 * 0.5);
close(api.casualtyChance(pawn, 0.5, true, false), 0.25 * 0.5 * 1.10);

for (const type of ['k', 'q', 'b']) {
    const elite = unit(type, `protected-${type}`);
    const ordinary = api.casualtyChance(elite, 0.5, false, false, [elite], 0.8994);
    close(api.casualtyChance(elite, 0.5, false, false, [elite], 0.8995), ordinary * 0.1);
    close(api.casualtyChance(elite, 0.5, false, false, [elite], 0.90), ordinary * 0.1);
    close(api.casualtyChance(elite, 0.5, false, false, [elite], 0.99), ordinary * 0.1);
    close(api.casualtyChance(elite, 0.5, true, false, [elite], 0.99),
        api.casualtyChance(elite, 0.5, true, false, [elite]));
    const routedElite = { ...elite, routedStacks: 3, routedUntilRound: 30 };
    close(api.casualtyChance(routedElite, 0, false, true, [routedElite], 0.99),
        api.casualtyChance(routedElite, 0, false, true, [routedElite]) * 0.1);
    context.Math.random = () => ordinary / 2;
    assert.equal(api.resolveCandidateCasualties(candidate([elite]), 0.5, false, false, [], 0.9)
        .survivors.length, 1, 'An overwhelmingly favored winner uses protected odds');
    assert.equal(api.resolveCandidateCasualties(candidate([unit(type, `unprotected-${type}`)]),
        0.5, false, false, [], 0.899).casualties.length, 1,
        'Winners below the threshold use normal odds');
    context.Math.random = () => 0;
    assert.equal(api.resolveCandidateCasualties(candidate([unit(type, `vulnerable-${type}`)]),
        0.5, false, false, [], 0.99).casualties.length, 1,
        'Protected winners can still suffer casualties');
}
for (const type of ['p', 'n']) {
    const troop = unit(type, `ordinary-${type}`);
    close(api.casualtyChance(troop, 0.5, false, false, [troop], 0.99),
        api.casualtyChance(troop, 0.5, false, false, [troop]));
}
context.Math.random = () => 0.5;
const loneResult = api.resolveCandidateCasualties(candidate([queen]), 0, true, false, []);
assert.equal(loneResult.captured.length, 1, 'Resolution must capture defeated lone royals using their existing odds');
const escortedQueen = unit('q', 'escorted');
const escortedResult = api.resolveCandidateCasualties(candidate([escortedQueen, unit('p', 'escort')]), 0, true, false, []);
assert.ok(escortedResult.survivors.includes(escortedQueen), 'Escorts must protect royal base odds');

api.queueRetreat(1, [queen, pawn], [8, 8]);
let pending = state.retreating[0][0];
assert.equal(pending.reentryRound, 4);
assert.equal(pending.contents[0].routedStacks, 1);
assert.equal(pending.contents[0].routedUntilRound, 10);
assert.equal(queen.routedStacks, undefined, 'Queueing must not mutate the resolved battle snapshot');
state.round = 3;
api.processRetreatsAtRoundStart();
assert.equal(state.retreating[0].length, 1);
state.round = 4;
api.processRetreatsAtRoundStart();
assert.equal(state.retreating[0].length, 0);
let returned = state.board.flat().find(Boolean);
const routedQueen = returned.contents[0];
const routedPawn = returned.contents[1];
assert.equal(api.getRoutedStacks(routedQueen), 1);
assert.ok(api.getUnitStats(routedQueen).includes('6 rounds remaining'));
close(api.casualtyChance(routedQueen, 0, true, false, returned.contents), 0.11 + 0.25);
close(api.casualtyChance(routedQueen, 0.5, false, false, returned.contents), 0.025 + 0.25);
close(api.casualtyChance(routedQueen, 0, true, false), 0.66 + 0.25);
close(api.casualtyChance(pawn, 0, true, false), 0.275);

const enemy = candidate([api.createUnit(2, 'p', 'enemy')], 2);
let data = api.getBattleCandidateData({ candidates: [candidate([routedPawn]), enemy] });
close(data[0].rawWeight, 0.8);
close(data[0].weight, 0.8);
close(data[0].probability, 0.30);
close(data[0].casualtyWeight, Math.pow(0.8, 1.35));
const linearHost = candidate([unit('p', 'linear-pawn'), unit('k', 'linear-king'), unit('q', 'linear-queen')]);
linearHost.contents[0].experience = 2;
linearHost.contents[0].armour = 1;
const linearYellow = candidate([unit('p', 'linear-yellow')], 2);
linearYellow.contents[0].experience = 2;
data = api.getBattleCandidateData({ candidates: [linearHost, linearYellow] });
close(data[0].rawWeight, 1.45);
close(data[1].rawWeight, 1.10);
close(data[0].probability, 0.85);
close(data[1].probability, 0.15);
const battlePawn = unit('p', 'battle-pawn');
const kingData = api.getBattleCandidateData({
    candidates: [candidate([battlePawn, unit('k', 'battle-king')]), enemy]
});
close(kingData[0].winBonus, 0.20);
close(kingData[0].rawWeight, 1.20);
close(kingData[0].probability, 0.70);
close(kingData[0].casualtyProbability, Math.pow(1.10, 1.35) / (Math.pow(1.10, 1.35) + 1));
close(kingData[1].casualtyProbability, 1 / (Math.pow(1.10, 1.35) + 1));
for (const type of ['q', 'b']) {
    const bonusData = api.getBattleCandidateData({
        candidates: [candidate([unit('p', `${type}-pawn`), unit(type, `battle-${type}`)]), enemy]
    });
    close(bonusData[0].winBonus, 0.10);
    close(bonusData[0].rawWeight, 1.10);
    close(bonusData[0].probability, 0.60);
    close(bonusData[0].casualtyProbability, Math.pow(1.05, 1.35) / (Math.pow(1.05, 1.35) + 1));
}
const lancerVsCavalry = api.getBattleCandidateData({
    candidates: [
        candidate([weaponedPawn(1, 'spear', 'counter-lancer')]),
        candidate([api.createUnit(2, 'n', 'counter-cavalry')], 2)
    ]
});
close(lancerVsCavalry[0].matchupBonus, 0.2);
close(lancerVsCavalry[0].probability, 0.7);
const lancerVsTwoCavalry = api.getBattleCandidateData({
    candidates: [
        candidate([weaponedPawn(1, 'spear', 'lancer-vs-two')]),
        candidate([api.createUnit(2, 'n', 'two-cavalry-1'),
            api.createUnit(2, 'n', 'two-cavalry-2')], 2)
    ]
});
close(lancerVsTwoCavalry[0].matchupBonus, 0.4);
const twoLancersVsCavalry = api.getBattleCandidateData({
    candidates: [
        candidate([weaponedPawn(1, 'spear', 'two-lancers-1'),
            weaponedPawn(1, 'spear', 'two-lancers-2')]),
        candidate([api.createUnit(2, 'n', 'one-cavalry')], 2)
    ]
});
close(twoLancersVsCavalry[0].matchupBonus, 0.4, 'Each Lancer/Cavalry pair counts independently');
const cavalryVsSword = api.getBattleCandidateData({
    candidates: [
        candidate([api.createUnit(1, 'n', 'cavalry-sword')]),
        candidate([weaponedPawn(2, 'sword', 'sword-target')], 2)
    ]
});
close(cavalryVsSword[0].matchupBonus, 0.1);
const archerVsLancer = api.getBattleCandidateData({
    candidates: [
        candidate([weaponedPawn(1, 'bow-and-arrow', 'archer-lancer')]),
        candidate([weaponedPawn(2, 'spear', 'lancer-target')], 2)
    ]
});
close(archerVsLancer[0].matchupBonus, 0.1);
const archerVsSword = api.getBattleCandidateData({
    candidates: [
        candidate([weaponedPawn(1, 'bow-and-arrow', 'archer-sword')]),
        candidate([weaponedPawn(2, 'sword', 'archer-sword-target')], 2)
    ]
});
close(archerVsSword[0].matchupBonus, 0.1);
const cavalryVsArcher = api.getBattleCandidateData({
    candidates: [
        candidate([api.createUnit(1, 'n', 'cavalry-vs-two-archers')]),
        candidate([weaponedPawn(2, 'bow-and-arrow', 'two-archers-1'),
            weaponedPawn(2, 'bow-and-arrow', 'two-archers-2')], 2)
    ]
});
close(cavalryVsArcher[0].matchupBonus, 0.4);
const swordVsTwoLancers = api.getBattleCandidateData({
    candidates: [
        candidate([weaponedPawn(1, 'sword', 'sword-vs-two-lancers')]),
        candidate([weaponedPawn(2, 'spear', 'two-spear-1'),
            weaponedPawn(2, 'spear', 'two-spear-2')], 2)
    ]
});
close(swordVsTwoLancers[0].matchupBonus, 0.4);
const unarmedVsCavalry = api.getBattleCandidateData({
    candidates: [
        candidate([unit('p', 'unarmed-pawn')]),
        candidate([api.createUnit(2, 'n', 'unarmed-vs-cavalry')], 2)
    ]
});
close(unarmedVsCavalry[0].matchupBonus, 0, 'Unarmed Pawns have no matchup bonus');
const competingCounters = api.getBattleCandidateData({
    candidates: [
        candidate([
            weaponedPawn(1, 'bow-and-arrow', 'archer-competing'),
            weaponedPawn(1, 'sword', 'sword-competing')
        ]),
        candidate([weaponedPawn(2, 'spear', 'only-lancer-target')], 2)
    ]
});
close(competingCounters[0].matchupBonus, 0.3, 'Every countering unit adds its bonus independently');
const twoHorsesTwoSwords = api.getBattleCandidateData({
    candidates: [
        candidate([api.createUnit(1, 'n', 'h-a'), api.createUnit(1, 'n', 'h-b')]),
        candidate([weaponedPawn(2, 'sword', 's-a'), weaponedPawn(2, 'sword', 's-b')], 2)
    ]
});
close(twoHorsesTwoSwords[0].matchupBonus, 0.4, '2 Horses vs 2 Swords: four +10% pairs');
const royalHost = candidate([unit('n', 'host-horse'), unit('k', 'host-king'),
    unit('q', 'host-queen'), unit('b', 'host-bishop')]);
data = api.getBattleCandidateData({ candidates: [royalHost, enemy] });
close(data[0].totalBonus, 0.40);
close(data[0].probability, 0.90);
close(data[1].probability, 0.10);
const opposingBonus = candidate([api.createUnit(2, 'p', 'opposing-pawn'),
    api.createUnit(2, 'k', 'opposing-king')], 2);
data = api.getBattleCandidateData({ candidates: [royalHost, opposingBonus] });
close(data[0].probability, 0.70);
close(data[1].probability, 0.30);
data = api.getBattleCandidateData({ candidates: [royalHost,
    { ...royalHost, player: 2, pieceId: 'equal-bonus-enemy' }] });
close(data[0].probability, 0.50);
close(data[1].probability, 0.50);
for (const modifier of ['experience', 'armour']) {
    const upgraded = unit('p', modifier);
    upgraded[modifier] = 2;
    data = api.getBattleCandidateData({ candidates: [candidate([upgraded]), enemy] });
    close(data[0].probability, 0.60);
}
data = api.getBattleCandidateData({ candidates: [
    { ...candidate([unit('p', 'forest-defender')]), terrainBonus: 0.25 }, enemy
] });
close(data[0].probability, 0.75);
const larger = candidate(Array.from({ length: 5 }, (_, i) => unit('p', `large-${i}`)));
data = api.getBattleCandidateData({ candidates: [larger, enemy] });
close(data[0].probability, 0.99);
close(data[1].probability, 0.01);
data = api.getBattleCandidateData({ candidates: [enemy, larger] });
close(data[0].probability, 0.01);
close(data[1].probability, 0.99);
for (const [ownCount, opponentCount, expectedBonus] of [
    [3, 3, 0],
    [3, 4, 0.05],
    [4, 5, 0.05],
    [8, 10, 0.10],
    [1, 2, 0.30],
    [2, 4, 0.35],
    [1, 3, 1 - 1 / 3 - 0.25 + 2 * 0.05],
    [1, 4, 0.65]
]) {
    const ownArmy = candidate(Array.from({ length: ownCount }, (_, i) => unit('p', `own-${ownCount}-${i}`)));
    const opposingArmy = candidate(Array.from({ length: opponentCount }, (_, i) =>
        api.createUnit(2, 'p', `opponent-${opponentCount}-${i}`)), 2);
    data = api.getBattleCandidateData({ candidates: [ownArmy, opposingArmy] });
    close(data[0].sizeBonus, 0);
    close(data[1].sizeBonus, expectedBonus);
    close(data[1].probability, Math.min(0.99, 0.5 + expectedBonus));
    const reversed = api.getBattleCandidateData({ candidates: [opposingArmy, ownArmy] });
    close(reversed[0].sizeBonus, expectedBonus);
    close(reversed[0].probability, data[1].probability);
}
const pawnAgainstElites = candidate([unit('p', 'counted-pawn')]);
const eliteArmy = candidate([api.createUnit(2, 'b', 'zero-bishop'),
    api.createUnit(2, 'k', 'zero-king'), api.createUnit(2, 'q', 'zero-queen')], 2);
data = api.getBattleCandidateData({ candidates: [pawnAgainstElites, eliteArmy] });
close(data[0].sizeBonus, 1);
close(data[0].probability, 1);
close(data[1].probability, 0);
data = api.getBattleCandidateData({ candidates: [
    candidate([unit('q', 'elite-queen')]), candidate([unit('k', 'elite-king')], 2)
] });
close(data[0].probability, 0.50);
close(data[1].probability, 0.50);
data = api.getBattleCandidateData({ candidates: [
    candidate([unit('q', 'larger-elite-queen'), unit('k', 'larger-elite-king')]),
    candidate([api.createUnit(2, 'b', 'smaller-elite-bishop')], 2)
] });
close(data[0].sizeBonus, 0.30);
close(data[0].winBonus, 0);
close(data[0].probability, 0.80);
close(data[1].sizeBonus, 0);
const prisonerOnly = candidate([{ ...unit('k', 'captive-king'), prisonerOf: 1 }]);
data = api.getBattleCandidateData({ candidates: [prisonerOnly, enemy] });
close(data[0].probability, 0);
close(data[1].probability, 1);
data = api.getBattleCandidateData({ candidates: [prisonerOnly] });
close(data[0].probability, 0);
data = api.getBattleCandidateData({ candidates: [candidate([unit('q', 'unescorted')]), enemy] });
close(data[0].probability, 0, 'A zero-count elite opponent loses to an army with counted units');
for (const count of [3, 4]) {
    const sides = Array.from({ length: count }, (_, i) =>
        candidate([api.createUnit(i + 1, 'p', `multi-${i}`)], i + 1));
    data = api.getBattleCandidateData({ candidates: sides });
    data.forEach(entry => close(entry.probability, 1 / count));
    sides[0].terrainBonus = 0.10;
    data = api.getBattleCandidateData({ candidates: sides });
    close(data[0].probability, 1 / count + 0.10);
    data.slice(1).forEach(entry => close(entry.probability, 1 / count - 0.10 / (count - 1)));
    sides[0].terrainBonus = 3;
    data = api.getBattleCandidateData({ candidates: sides });
    close(data[0].probability, 1 - 0.01 * (count - 1));
    data.slice(1).forEach(entry => close(entry.probability, 0.01));
    sides[1].terrainBonus = 3;
    data = api.getBattleCandidateData({ candidates: sides });
    close(data[0].probability, (1 - 0.01 * (count - 2)) / 2);
    close(data[1].probability, data[0].probability);
    close(data.reduce((sum, entry) => sum + entry.probability, 0), 1);
}
const attackingPawns = candidate([unit('p', 'attacker-1'), unit('p', 'attacker-2')]);
const defendingTower = api.createUnit(2, 'r', 'defending-tower');
const towerGarrison = {
    ...candidate([defendingTower, api.createUnit(2, 'p', 'defending-pawn')], 2),
    isStationary: true
};
const towerBattle = () => api.getBattleCandidateData({ candidates: [attackingPawns, towerGarrison] });
let towerData = towerBattle();
close(towerData[0].probability, 0.30);
close(towerData[0].casualtyProbability, Math.pow(2, 1.35) /
    (Math.pow(2, 1.35) + Math.pow(1.5, 1.35) * 1.2));
assert.equal(towerData[1].stackSize, 2, 'The Tower still counts fully for stack size advantage');
close(towerData[1].rawWeight, 1.5);
const unfortified = api.getBattleCandidateData({
    candidates: [attackingPawns, candidate([api.createUnit(2, 'p', 'unfortified')], 2)]
});
assert.ok(towerData[1].probability > unfortified[1].probability, 'A Tower must improve its garrison defence');
let previousAttackerOdds = towerData[0].probability;
for (const level of [1, 2]) {
    defendingTower.castleUpgradeLevel = level;
    towerData = towerBattle();
    close(towerData[1].towerDefenderBonus, 1.2 + level);
    assert.ok(towerData[0].probability <= previousAttackerOdds, 'Castle upgrades improve defence up to the cap');
    close(towerData[0].probability, 0.01);
    previousAttackerOdds = towerData[0].probability;
}
defendingTower.castleUpgradeLevel = 0;
towerGarrison.isStationary = false;
towerData = towerBattle();
close(towerData[1].rawWeight, 2);
close(towerData[1].towerDefenderBonus, 1);
towerGarrison.isStationary = true;
towerGarrison.contents = [defendingTower];
towerData = towerBattle();
close(towerData[1].rawWeight, 1);
close(towerData[1].towerDefenderBonus, 1);
for (const type of ['q', 'k', 'b']) {
    towerGarrison.contents = [defendingTower, api.createUnit(2, type, `defending-${type}`)];
    towerData = towerBattle();
    assert.ok(towerData[1].rawWeight > 0, 'A Tower with an elite garrison must retain strength');
    close(towerData[1].towerDefenderBonus, 1.2);
}
towerGarrison.contents = [defendingTower, { ...api.createUnit(1, 'p', 'prisoner'), prisonerOf: 2 }];
towerData = towerBattle();
close(towerData[1].rawWeight, 1);
close(towerData[1].towerDefenderBonus, 1);
const freshPawn = unit('p', 'fresh');
data = api.getBattleCandidateData({ candidates: [candidate([routedPawn, freshPawn]), enemy] });
close(data[0].routedPenalty, 0.1);
close(data[0].rawWeight, 2 * 1.3 * 0.9);
close(api.casualtyChance(freshPawn, 0, true, false, [routedPawn, freshPawn]), 0.275);
const split = api.getPieceContents(candidate([routedQueen]));
assert.equal(api.getRoutedStacks(split[0]), 1, 'Splitting must preserve individual penalties');
const mirrored = JSON.parse(JSON.stringify(returned));
assert.equal(api.getRoutedStacks(mirrored.contents[0]), 1, 'Serialized units must retain penalties');

state.round = 6;
assert.equal(api.getRoutedStacks(routedQueen), 1);
api.queueRetreat(1, [routedQueen], [8, 8]);
pending = state.retreating[0][0];
assert.equal(pending.contents[0].routedStacks, 2);
assert.equal(pending.contents[0].routedUntilRound, 15);
state.round = 9;
api.processRetreatsAtRoundStart();
returned = state.board.flat().find(piece => piece && piece.contents[0].routedStacks === 2);
close(api.casualtyChance(returned.contents[0], 0, true, false), 1);
api.queueRetreat(1, returned.contents, [8, 8]);
assert.equal(state.retreating[0][0].contents[0].routedStacks, 3);
state.round = 12;
api.processRetreatsAtRoundStart();
returned = state.board.flat().find(piece => piece && piece.contents[0].routedStacks === 3);
close(api.casualtyChance(returned.contents[0], 0, true, false), 1);
close(api.casualtyChance(returned.contents[0], 0, true, true), 1);
api.queueRetreat(1, returned.contents, [8, 8]);
assert.equal(state.retreating[0][0].contents[0].routedStacks, 3, 'Repeated retreats must respect the cap');
state.round = 15;
api.processRetreatsAtRoundStart();
returned = state.board.flat().find(piece => piece && piece.contents[0].routedUntilRound === 21);
state.round = 19;
assert.equal(api.getRoutedStacks(returned.contents[0]), 3);
state.round = 21;
assert.equal(api.getRoutedStacks(returned.contents[0]), 0);
assert.equal(api.getRoutedStats(returned.contents[0]), '');
close(api.casualtyChance(returned.contents[0], 0, true, false), 0.66);
api.queueRetreat(1, returned.contents, [8, 8]);
assert.equal(state.retreating[0][0].contents[0].routedStacks, 1, 'Expired penalties must restart at one');

const tower = { ...unit('r'), routedStacks: 3, routedUntilRound: 30 };
close(api.casualtyChance(tower, 0, true, true), 0);
const siegeQueen = { ...unit('q'), routedStacks: 1, routedUntilRound: 30 };
const siegeResult = api.resolveCandidateCasualties(candidate([tower, siegeQueen]), 0.9, true, true, []);
assert.equal(siegeResult.captured[0], siegeQueen, 'Defeated siege defenders must be captured');
assert.equal(siegeResult.survivors[0], tower, 'Towers must survive siege resolution');

reset();
api.queueRetreat(1, [unit('q')], [0, 0]);
state.round = 5;
api.processRetreatsAtRoundStart();
returned = state.board.flat().find(Boolean);
assert.equal(returned.contents[0].routedUntilRound, 11, 'Delayed processing must allow six playable rounds');
reset();
api.queueRetreat(1, [unit('q')], [0, 0]);
state.board = state.board.map(row => row.map(() => candidate([unit('p')], 2)));
state.round = 4;
api.processRetreatsAtRoundStart();
assert.equal(state.deadPieces[0].length, 0, 'Blocked re-entry must not kill retreating units');
assert.equal(state.retreating[0].length, 1, 'Blocked retreats stay queued until a square opens');
assert.equal(state.retreating[0][0].reentryRound, 5);
state.board = state.board.map(row => row.map(() => null));
state.round = 5;
api.processRetreatsAtRoundStart();
assert.equal(state.retreating[0].length, 0);
assert(state.board.flat().some(piece => piece?.contents[0].type === 'q'));
reset();
assert.equal(state.retreating[0].length, 0, 'New games must discard routed retreat queues');
console.log('Battle and routed-retreat checks passed');
