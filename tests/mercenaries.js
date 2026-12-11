// Run with: node tests/mercenaries.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
let now = 100000;
let expired = false;
const context = vm.createContext({
    console, Date: { now: () => now }, Math: Object.create(Math),
    PlanningTimer: { expired: () => expired },
    logAction() {}, renderRetreatTable() {}, isPubliclyVisiblePiece: () => true
});
[
    'constants', 'models', 'game-state', 'setup-utils', 'map-geometry', 'board-utils', 'diplomacy-rules',
    'resource-purchases', 'mercenaries', 'capital-rules', 'movement-rules',
    'battle-rules', 'siege-rules', 'retreat-rules', 'province-food'
].forEach(name => vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context));
const api = vm.runInContext(`const gameState = new GameState(); ({
    state: gameState, companies: MERCENARY_COMPANIES, getMercenaryCost, getNextMercenaryPurchaseRound,
    canStartMercenaryPurchase, startMercenaryPurchase, advanceMercenaryAuction,
    applyMercenaryAuctionAction, placeMercenary, getMercenaryTargets, expireMercenaryContracts,
    isMercenaryActionBlocked, reconcileMercenaryPlacements, purchaseResourceAction, canPurchaseResourceAction, canUseLuckyCards,
    getLuckyUpgradeTargets, getPlayerUnitCount, refreshResourceTotals, createUnit, getUnitLevel,
    resolveCandidateCasualties, getRoutedStacks, getUnitStats, applySiegeRoundProgress,
    applyDiplomacyAction, applyResourceTradeAction, canRefillProvinceFood
})`, context);
const state = api.state;
const copy = value => JSON.parse(JSON.stringify(value));
function reset(round = 3) {
    state.reset();
    expired = false;
    state.multiplayer = true;
    state.round = round;
    state.boardSize = 12;
    state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
    state.biomes = Array.from({ length: 12 }, () => Array(12).fill('plains'));
    for (let i = 0; i < 4; i++) {
        const unit = api.createUnit(i + 1, 'r', `tower-${i}`);
        unit.resourceStockpile = { gold: 100, food: 100, metal: 100, horse: 100, wood: 100, stone: 100 };
        state.board[i * 3][0] = { id: `stack-${i}`, player: i + 1, type: 'r', contents: [unit] };
        state.capitalTowerIds[i] = unit.id;
    }
    api.refreshResourceTotals();
}
const tower = player => state.board[(player - 1) * 3][0];
function action(player, name, id = state.mercenaryAuction?.id) {
    return api.applyMercenaryAuctionAction(player, id, name, now,
        name === 'bid' ? state.mercenaryAuction?.nextBid : null);
}
function start(company = 'A', player = 1) {
    assert.equal(api.startMercenaryPurchase(player, company, now), null);
    return state.mercenaryAuction.id;
}
function advance(ms) {
    now += ms;
    api.advanceMercenaryAuction(now);
}
function buyUncontested(company = 'A', player = 1) {
    start(company, player);
    advance(10000);
    assert.equal(state.mercenaryAuction, null);
    assert.equal(api.placeMercenary(player, company, tower(player).id), null);
    return tower(player).contents.at(-1);
}

for (const company of api.companies) {
    reset();
    for (let round = 1; round <= 60; round++) {
        state.round = round;
        const scheduled = round >= company.firstRound && (round - company.firstRound) % 12 === 0;
        assert.equal(api.canStartMercenaryPurchase(1, company), scheduled,
            `Company ${company.id} purchase eligibility on turn ${round}`);
        const next = api.getNextMercenaryPurchaseRound(company);
        assert(next >= round && (next - company.firstRound) % 12 === 0);
        assert.equal(next === round, scheduled);
        if (!scheduled) {
            assert(api.startMercenaryPurchase(1, company.id, now),
                'Off-schedule purchases must also be rejected by the authoritative action');
        }
    }
}
reset(3);
assert.deepEqual(copy(api.companies.map(company => [company.id, company.type, company.pawnWeapon || null])), [
    ['A', 'p', 'sword'], ['B', 'p', 'spear'], ['C', 'p', 'bow-and-arrow'], ['D', 'n', null]
]);
for (const company of api.companies) {
    assert.deepEqual(copy(api.getMercenaryCost(company)), { gold: 6 });
    assert.deepEqual(copy(api.getMercenaryCost(company, 3)), { gold: 9 });
}
state.multiplayer = false;
assert(api.startMercenaryPurchase(1, 'A', now), 'Mercenary purchases require an active multiplayer match');
state.multiplayer = true;
assert.equal(api.startMercenaryPurchase(1, 'A', now), null,
    'Multiplayer purchases start a timed auction');
state.committed[0] = true;
assert(api.startMercenaryPurchase(1, 'A', now));
state.committed[0] = false;
expired = true;
assert(api.startMercenaryPurchase(1, 'A', now), 'Cannot initiate after planning expires');
expired = false;
assert(api.startMercenaryPurchase(1, '__proto__', now));
for (const [resource, value] of [['gold', 5]]) {
    const store = tower(1).contents[0].resourceStockpile;
    store[resource] = value;
    api.refreshResourceTotals();
    state.round = 12;
    assert(api.startMercenaryPurchase(1, 'D', now), `Mercenary purchase requires enough ${resource}`);
    store[resource] = 100;
}
api.refreshResourceTotals();
state.sieges = [{ towerSquare: [0, 0], attackers: [] }];
assert(api.startMercenaryPurchase(1, 'A', now), 'A besieged Castle is not an eligible merge target');
state.sieges = [];

reset();
state.planningDeadline = now + 1000;
const originalDeadline = state.planningDeadline;
const invitation = start();
assert.equal(state.planningDeadline, originalDeadline, 'Starting an auction does not add fixed planning time');
assert(api.startMercenaryPurchase(2, 'A', now), 'A second purchase cannot race the active auction');
assert.equal(state.planningDeadline, originalDeadline, 'Rejected starts do not change the planning deadline');
assert([1, 2, 3, 4].every(api.isMercenaryActionBlocked));
assert(!api.canPurchaseResourceAction(2, 'lucky', 'military'));
assert(!api.canUseLuckyCards(2));
assert(api.applyDiplomacyAction(1, 2, 'request'));
assert(api.applyResourceTradeAction(1, 2, 'propose', { give: { gold: 1 }, receive: {} }));
assert(!api.canRefillProvinceFood(2, 4));
assert.equal(action(2, 'decline'), null);
assert(action(2, 'accept'), 'Declined invitations cannot be reversed');
assert(action(1, 'decline'), 'The initiator cannot undo the purchase');
advance(9999);
assert(state.mercenaryAuction);
advance(1);
assert.equal(state.mercenaryAuction, null);
assert.equal(state.planningDeadline, originalDeadline + 10000, 'Uncontested invitations pause planning for ten seconds');
assert.equal(state.resources[0].gold, 94);
assert.equal(state.resources[0].food, 100, 'Mercenary purchases do not spend Food');
assert.equal(state.resources[0].metal, 100, 'Mercenary purchases do not spend Metal');
assert.equal(state.mercenaryContracts[0].expiresRound, 15);
assert(api.isMercenaryActionBlocked(1));
assert(!api.isMercenaryActionBlocked(2), 'Others resume while the winner chooses a merge target');
assert(api.placeMercenary(2, 'A', tower(2).id));
assert(api.placeMercenary(1, 'A', tower(2).id), 'Cannot merge with an enemy');
state.sieges = [{ towerSquare: [0, 0], attackers: [] }];
assert(api.placeMercenary(1, 'A', tower(1).id), 'Cannot merge into a besieged Castle');
state.sieges = [];
state.plans[0] = [{ pieceId: tower(1).id }, { sourcePieceId: tower(1).id, pieceId: 'split' }];
state.movementPaths[0] = [{ pieceId: tower(1).id, steps: [] }];
state.lockedPieceIds.add(tower(1).id);
state.lockedPieceIds.add('split');
assert.equal(api.placeMercenary(1, 'A', tower(1).id), null);
assert.equal(state.plans[0].length, 0);
assert.equal(state.movementPaths[0].length, 0);
assert.equal(state.mercenaryPlanRevisions[0], 1);
assert.equal(state.lockedPieceIds.size, 0, 'Composition changes unlock cancelled merges for immediate replanning');
assert(!api.isMercenaryActionBlocked(1));
assert(api.placeMercenary(1, 'A', tower(1).id), 'Paid companies cannot be deployed twice');
assert(api.startMercenaryPurchase(2, 'A', now), 'A hired company is unavailable to everybody');
assert(api.applyMercenaryAuctionAction(2, invitation, 'bid', now), 'A completed auction cannot be reopened');
const mercenary = tower(1).contents.at(-1);
assert.equal(mercenary.type, 'p');
assert.equal(mercenary.pawnWeapon, 'sword', 'Company A deploys a Sword Pawn');
assert.equal(api.getPlayerUnitCount(1, 'p'), 0, 'Mercenaries do not consume regular recruitment limits');
assert(!api.canPurchaseResourceAction(1, 'armour', mercenary.id));
assert(!api.getLuckyUpgradeTargets(1).some(target => target.unit.id === mercenary.id));
mercenary.armour = 3;
mercenary.experience = 3;
assert.equal(api.getUnitLevel(mercenary, 'armour'), 0);
assert.equal(api.getUnitLevel(mercenary, 'experience'), 0);
assert.match(api.getUnitStats(mercenary), /12 turns remaining/);

reset();
state.planningDeadline = now + 1000;
const planningBeforeEarlyLeave = state.planningDeadline;
start();
assert.equal(action(2, 'accept'), null);
assert.equal(action(3, 'accept'), null);
assert(action(2, 'decline'), 'Accepted participation cannot be reversed');
assert(action(2, 'bid'), 'Bidding waits until invitations close');
advance(10000);
assert.equal(state.mercenaryAuction.stage, 'bidding');
assert.equal(state.mercenaryAuction.deadline, now + 15000);
const initialBidDeadline = state.mercenaryAuction.deadline;
assert.equal(state.mercenaryAuction.nextBid, 1);
assert(action(1, 'leave'), 'The initial leader cannot leave');
tower(2).contents[0].resourceStockpile.gold = 6;
api.refreshResourceTotals();
assert(action(2, 'bid'), 'Bid requires the base Gold plus the increment');
assert.equal(state.mercenaryAuction.nextBid, 1);
assert.equal(state.mercenaryAuction.deadline, initialBidDeadline, 'Rejected bids do not extend the auction');
tower(2).contents[0].resourceStockpile.gold = 20;
api.refreshResourceTotals();
assert.equal(action(2, 'bid'), null);
assert.equal(state.mercenaryAuction.extraGold, 1);
assert.equal(state.mercenaryAuction.nextBid, 2);
assert.equal(state.mercenaryAuction.deadline, initialBidDeadline + 3000);
assert(api.applyMercenaryAuctionAction(3, state.mercenaryAuction.id, 'bid', now, 1),
    'A stale displayed bid cannot silently charge a higher extra price');
assert.equal(state.mercenaryAuction.deadline, initialBidDeadline + 3000, 'Stale bids do not extend the auction');
assert(action(2, 'leave'));
assert.equal(action(3, 'bid'), null);
assert.equal(state.mercenaryAuction.extraGold, 2);
assert.equal(state.mercenaryAuction.deadline, initialBidDeadline + 6000, 'Each accepted bid adds three seconds');
advance(2300);
assert.equal(action(2, 'leave'), null);
assert(action(2, 'bid'), 'Leaving is permanent even after being outbid');
assert.equal(action(1, 'leave'), null);
assert.equal(state.mercenaryAuction, null, 'The sole remaining leader wins immediately');
assert.equal(state.planningDeadline, planningBeforeEarlyLeave + 12300, 'Early settlement resumes planning immediately');
assert.equal(state.resources[2].gold, 92);
assert.equal(state.resources[1].gold, 20, 'Losing bids do not cost resources');
assert.equal(state.mercenaryContracts[0].player, 3);

reset();
state.committed[1] = true;
start();
assert.equal(action(2, 'accept'), null, 'Committed players can answer invitations');
advance(10000);
assert.equal(action(2, 'bid'), null);
advance(17999);
assert(state.mercenaryAuction);
assert.equal(state.resources[1].gold, 100, 'Payment happens once, at settlement');
advance(1);
assert.equal(state.resources[1].gold, 93);
assert.equal(state.committed[1], false, 'The winner can use the mercenary this planning phase');
assert.equal(state.mercenaryContracts[0].player, 2);
api.advanceMercenaryAuction(now + 10000);
assert.equal(state.resources[1].gold, 93);

reset();
state.planningDeadline = now + 1000;
const planningBeforeBids = state.planningDeadline;
start();
assert.equal(action(2, 'accept'), null);
advance(10000);
const originalAuctionDeadline = state.mercenaryAuction.deadline;
advance(14999);
assert.equal(action(2, 'bid'), null, 'A bid just before expiry is accepted');
assert.equal(state.mercenaryAuction.deadline, originalAuctionDeadline + 3000);
assert.equal(state.planningDeadline, planningBeforeBids, 'The planning deadline remains fixed while paused');
advance(3000);
assert(state.mercenaryAuction, 'The auction remains open before the extended deadline');
advance(1);
assert.equal(state.mercenaryAuction, null, 'The auction settles at the extended deadline');
assert.equal(state.planningDeadline, planningBeforeBids + 28000, 'Planning resumes with the same time remaining after an extended auction');

reset();
start();
assert.equal(action(2, 'accept'), null);
advance(10000);
const expiredAuctionId = state.mercenaryAuction.id;
now += 15000;
assert(api.applyMercenaryAuctionAction(2, expiredAuctionId, 'bid', now, 1),
    'A bid at the deadline cannot reopen or extend the auction');
assert.equal(state.mercenaryAuction, null);
assert.equal(state.mercenaryContracts[0].player, 1);

reset();
start();
assert.equal(action(2, 'accept'), null);
advance(25000);
assert.equal(state.resources[0].gold, 94, 'No bids means the initiator buys at base cost');
assert.equal(state.mercenaryContracts[0].player, 1);
assert.equal(state.planningDeadline, null, 'A disabled planning timer remains disabled after settlement');
reset();
state.planningDeadline = now + 250;
const deadlineBeforeDelayedSettlement = state.planningDeadline;
start();
advance(12000);
assert.equal(state.planningDeadline, deadlineBeforeDelayedSettlement + 12000,
    'A delayed host callback preserves planning time until the auction actually settles');
reset();
start();
advance(9999);
assert.equal(action(2, 'accept'), null, 'Invitations can be accepted just before ten seconds');
advance(1);
assert.equal(state.mercenaryAuction.stage, 'bidding', 'An accepted invitation starts bidding at ten seconds');
reset();
start();
advance(10000);
assert(action(2, 'accept'), 'An unanswered invitation expires exactly at ten seconds');

reset();
const hired = buyUncontested();
state.round = 14;
api.expireMercenaryContracts();
assert(tower(1).contents.some(unit => unit.id === hired.id));
state.retreating[0] = [{ contents: [{ ...hired, id: 'unrelated' }, hired], reentryRound: 20 }];
tower(1).contents = tower(1).contents.filter(unit => unit.id !== hired.id);
state.round = 15;
api.expireMercenaryContracts();
assert.equal(state.mercenaryContracts.length, 0);
assert.equal(state.retreating[0][0].contents.length, 1, 'Expiration also removes mercenaries during retreat');
assert.equal(state.deadPieces[0].length, 0, 'Expiration is not a death');
assert.equal(api.startMercenaryPurchase(2, 'A', now), null, 'Expired companies return to the shared pool immediately');
reset();
const eliminated = buyUncontested();
state.eliminated[0] = true;
state.round = 4;
api.expireMercenaryContracts();
assert.equal(state.mercenaryContracts.length, 0);
assert(!tower(1).contents.some(unit => unit.id === eliminated.id), 'Elimination returns mercenaries immediately');
assert.equal(api.getNextMercenaryPurchaseRound(api.companies[0]), 15);
assert(api.startMercenaryPurchase(2, 'A', now),
    'Early return to the pool does not permit an off-schedule purchase');

reset();
start();
advance(10000);
state.board[0][0] = null;
api.reconcileMercenaryPlacements();
assert.equal(state.mercenaryContracts[0].pendingPlacement, false);
assert.equal(state.retreating[0][0].contents[0].mercenaryCompany, 'A');
assert.deepEqual(copy(state.retreating[0][0].battleSquare), [0, 0],
    'Losing every merge target routes the paid mercenary from the last eligible location');
assert.equal(state.retreating[0][0].reentryRound, 6);
reset();
start();
advance(10000);
const besieger = {
    id: 'besieger', player: 1, type: 'p', contents: [api.createUnit(1, 'p', 'siege-pawn')]
};
state.board[1][0] = besieger;
state.sieges = [{ towerSquare: [3, 0], attackers: [{
    sourceSquare: [1, 0], pieceId: besieger.id, player: 1, timer: 2
}] }];
assert.equal(api.placeMercenary(1, 'A', besieger.id), null, 'Besieging armies can receive mercenaries');
besieger.contents = besieger.contents.filter(unit => unit.mercenaryCompany);
state.round = 15;
api.expireMercenaryContracts();
assert.equal(state.board[1][0], null, 'An expired mercenary-only stack disappears');
assert.equal(state.sieges.length, 0, 'Removing a mercenary-only stack also cleans up its siege');

reset(12);
const horse = buyUncontested('D');
assert.equal(horse.type, 'n');
assert.equal(state.resources[0].horse, 100, 'Horse mercenaries do not spend Horse resources');
context.Math.random = () => 0;
let result = api.resolveCandidateCasualties({
    player: 1, contents: [horse], from: [2, 2], to: [2, 3]
}, 0, false, false, []);
assert.equal(result.casualties.length, 0);
assert.equal(result.captured.length, 0);
assert.equal(result.survivors.length, 0);
assert.equal(state.retreating[0][0].reentryRound, 15);
assert.equal(api.getRoutedStacks(state.retreating[0][0].contents[0]), 1);
assert.equal(horse.experience, 0);
state.retreating = [[], [], [], []];
context.Math.random = () => 0.99;
result = api.resolveCandidateCasualties({
    player: 1, contents: [horse], from: [2, 2], to: [2, 3]
}, 1, false, false, []);
assert.equal(result.survivors[0], horse);
assert.equal(horse.experience, 0, 'Surviving battles never increase mercenary XP');
result = api.resolveCandidateCasualties({
    player: 1, contents: [horse, api.createUnit(1, 'r', 'siege-tower')], from: [2, 2], to: [2, 3]
}, 0, true, true, []);
assert.equal(result.captured.length, 0, 'Even a lost garrison cannot turn a mercenary into a prisoner');
assert.equal(state.retreating[0][0].contents[0].id, horse.id);
assert(!result.survivors.some(unit => unit.id === horse.id));

reset(6);
const siegeMercenary = buyUncontested('B');
assert.equal(siegeMercenary.pawnWeapon, 'spear', 'Company B deploys a Spear Pawn');
tower(2).contents.push(api.createUnit(2, 'p', 'siege-pawn'));
state.sieges = [{
    id: 'siege', towerSquare: [0, 0], startedRound: 3, towerTimer: 0,
    attackers: [{ pieceId: tower(2).id, player: 2, sourceSquare: [3, 0], timer: 1 }]
}];
context.Math.random = () => 0;
api.applySiegeRoundProgress();
assert(!tower(1).contents.some(unit => unit.id === siegeMercenary.id));
assert.equal(state.retreating[0][0].contents[0].id, siegeMercenary.id);
assert.equal(state.deadPieces[0].length, 0, 'Siege attrition routes instead of killing mercenaries');
reset(9);
const archerMercenary = buyUncontested('C');
assert.equal(archerMercenary.pawnWeapon, 'bow-and-arrow', 'Company C deploys an Archer Pawn');
console.log('Mercenary availability, auction deadlines, payment, deployment, expiry, and routing checks passed.');
