// Run with: node tests/lucky-cards.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const elements = new Map();
const actions = [];
function element() {
    const classes = new Set();
    const children = new Map();
    return {
        innerHTML: '', open: false, attributes: {}, handlers: {}, style: {},
        setAttribute(name, value) { this.attributes[name] = value; },
        addEventListener(name, handler) { this.handlers[name] = handler; },
        classList: {
            toggle(name, enabled) { enabled ? classes.add(name) : classes.delete(name); },
            contains(name) { return classes.has(name); }
        },
        querySelector(selector) {
            if (!children.has(selector)) children.set(selector, element());
            return children.get(selector);
        },
        before(node) { this.previous = node; elements.set(node.id, node); }
    };
}
const math = Object.create(Math);
const context = vm.createContext({
    console, Math: math, logAction(action) { actions.push(action); }, renderRetreatTable() {},
    updatePlayerCards() {},
    coordsToNotation() { return 'test'; }, isPubliclyVisiblePiece() { return true; },
    document: {
        createElement: element,
        getElementById(id) { return elements.get(id) || null; }
    }
});
elements.set('temporary-objectives-list', element());
elements.set('resource-purchases-p1', element());
elements.set('battle-lucky-cards', element());
[
    'constants', 'models', 'game-state', 'diplomacy-rules', 'setup-utils', 'map-geometry', 'board-utils', 'capital-rules',
    'resource-purchases', 'movement-rules', 'planning-rules', 'path-planning', 'retreat-rules', 'prisoner-rules', 'siege-rules',
    'battle-rules', 'objective-rules', 'mission-rules', 'status-ui', 'battle-ui', 'province-food'
].forEach(name => vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context));
context.renderRetreatTable = () => {};
context.renderBattleCandidates = () => {};
context.updatePlayerCards = () => {};
const api = vm.runInContext(`const gameState = new GameState();
    ({ state: gameState, createUnit, refreshResourceTotals, getUnitResourceStore,
       purchaseResourceAction, useLuckyCard, useBattleLuckyCard, canUseLuckyCards, isPlayerImmobilized,
       canMoveWholePiece, canMoveHeldUnit, getValidMovesForPiece, queueHeldGroupPlan,
       getForceMarchTargets, markForceMarchPlan,
       getRebelPawnTargets, getPrisonerReleaseTargets, getRallyHomeTargets, getHarassTargets, getBishopStackTargets,
       getBoardLuckyCardTargets, getLuckyPlayerTargets,
       getProvinceOwners, getVisiblePieces, isConcealedPiece, getFogVisibility,
       getReadySiegeAssault, isValidSallyOutPlan, registerSiegeStarts, getBiome,
       getBattleCandidateData, getBattleLuckyCardOptions, getAllPlannedMoves,
       processRetreatsAtRoundStart, renderLuckyCards, renderPlayerIntel, renderBattleLuckyCards, getLuckyCardTypes,
       LUCKY_CARD_TYPES, LUCKY_CARD_CATEGORIES, canPurchaseResourceAction, PLAYERS, REBEL_PLAYER_ID })`, context);
const { state } = api;
const resetState = state.reset.bind(state);
state.reset = () => { resetState(); state.seaEnabled = false; };
state.seaEnabled = false;
state.boardSize = 12;
state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
state.biomes = Array.from({ length: 12 }, () => Array(12).fill('plains'));
state.round = 4;
function piece(player, type, row, column, gold = 0) {
    const unit = api.createUnit(player, type, `unit-${player}-${row}-${column}`);
    unit.resourceStockpile = { gold, wood: 10, food: 10, horse: 10, metal: 10, stone: 10 };
    const result = { id: unit.id, player, type, contents: [unit] };
    state.board[row][column] = result;
    return result;
}
const owner = piece(1, 'r', 0, 0, 10);
state.capitalTowerIds[0] = owner.contents[0].id;
const enemy = piece(2, 'r', 0, 4, 17);
const ally = piece(3, 'k', 4, 4, 23);
const otherPlayer = piece(4, 'q', 8, 8, 29);
state.diplomacy.find(pair => pair.players.includes(0) && pair.players.includes(2)).status = 'allied';
const retreatingQueen = api.createUnit(2, 'q', 'retreating-queen');
retreatingQueen.resourceStockpile = { gold: 31, wood: 4 };
state.retreating[1] = [{ player: 2, contents: [retreatingQueen], reentryRound: 100 }];
api.refreshResourceTotals();

const allCategorized = Object.values(api.LUCKY_CARD_CATEGORIES).flatMap(category => Array.from(category.types));
assert.deepEqual([...allCategorized].sort(), Object.keys(api.LUCKY_CARD_TYPES).sort(),
    'Every card belongs to exactly one category');
assert.deepEqual(JSON.parse(JSON.stringify(Object.fromEntries(
    Object.entries(api.LUCKY_CARD_CATEGORIES).map(([key, category]) => [key, category.cost])
))), {
    military: { gold: 1, metal: 1, horse: 1 },
    intrigue: { gold: 1, food: 2 },
    resources: { gold: 1, wood: 1, stone: 1 }
});
for (const [category, config] of Object.entries(api.LUCKY_CARD_CATEGORIES)) {
    const pool = Array.from(api.getLuckyCardTypes(category));
    for (const [resource, amount] of Object.entries(config.cost)) {
        owner.contents[0].resourceStockpile = { ...config.cost, [resource]: amount - 1 };
        api.refreshResourceTotals();
        assert.equal(api.canPurchaseResourceAction(1, 'lucky', category), false,
            `${category} requires its full ${resource} cost`);
        assert.equal(api.purchaseResourceAction(1, 'lucky', category), false);
    }
    for (const [index, type] of pool.entries()) {
        owner.contents[0].resourceStockpile = { ...config.cost };
        api.refreshResourceTotals();
        const before = { ...state.resources[0] };
        math.random = () => (index + 0.001) / pool.length;
        assert(api.purchaseResourceAction(1, 'lucky', category));
        assert.equal(state.luckyCards[0].at(-1).type, type);
        for (const resource of Object.keys(before)) {
            assert.equal(state.resources[0][resource], before[resource] - (config.cost[resource] || 0),
                `${category} charges exactly its listed ${resource} cost`);
        }
    }
}
state.luckyCards[0] = [];
owner.contents[0].resourceStockpile = { gold: 10, wood: 10, food: 10, horse: 10, metal: 10, stone: 10 };
api.refreshResourceTotals();
for (const category of [null, 'invalid', '__proto__', ['military'], {}]) {
    assert.equal(api.canPurchaseResourceAction(1, 'lucky', category), false);
    assert.equal(api.purchaseResourceAction(1, 'lucky', category), false);
}
assert.equal(state.resources[0].gold, 10, 'Invalid categories do not spend resources');
state.activePlayers = [true, true, false, false];
assert(!api.getLuckyCardTypes('intrigue').includes('intercept'));
state.activePlayers = [true, true, true, true];
const drawFor = (category, type) => (api.getLuckyCardTypes(category).indexOf(type) + 0.001) / api.getLuckyCardTypes(category).length;
const draws = [drawFor('resources', 'steal'), drawFor('military', 'immobilize'),
    drawFor('military', 'immobilize'), drawFor('resources', 'burglar')];
math.random = () => draws.shift();
assert(api.purchaseResourceAction(1, 'lucky', 'resources'));
assert(api.purchaseResourceAction(1, 'lucky', 'military'));
assert(api.purchaseResourceAction(1, 'lucky', 'military'));
assert(api.purchaseResourceAction(1, 'lucky', 'resources'));
math.random = () => 0.999999;
assert.deepEqual(Array.from(state.luckyCards[0], card => card.type),
    ['steal', 'immobilize', 'immobilize', 'burglar']);
assert.equal(new Set(state.luckyCards[0].map(card => card.id)).size, 4);
assert.equal(state.resources[0].gold, 6, 'Every card costs resources, including duplicate draws');
const [taxes, stop, secondStop, burglar] = state.luckyCards[0];
state.round = 11;
assert.equal(state.luckyCards[0].length, 4, 'Cards have no expiration');
assert.equal(api.useLuckyCard(1, taxes.id, '__proto__'), 'Choose a valid resource type.');
assert(api.useLuckyCard(2, taxes.id, 'gold'), 'Another player cannot use the hand');
state.phase = 'RESOLVING';
assert(api.useLuckyCard(1, taxes.id, 'gold'), 'Battle/resolution use is unavailable');
state.phase = 'PLANNING';
state.multiplayer = true;
state.committed[0] = true;
assert(api.useLuckyCard(1, taxes.id, 'gold'), 'Committed players must unlock');
state.committed[0] = false;
assert.equal(api.useLuckyCard(1, taxes.id, 'gold'), null);
assert.match(actions.at(-1), /used General Taxes/);
assert.equal(state.resources[0].gold, 6 + 17 + 23 + 29 + 31);
assert.equal(enemy.contents[0].resourceStockpile.gold, 0);
assert.equal(ally.contents[0].resourceStockpile.gold, 0, 'Allies are robbed too');
assert.equal(retreatingQueen.resourceStockpile.gold, 0, 'Retreating resource stores are robbed');
assert.equal(retreatingQueen.resourceStockpile.wood, 4, 'Other resources are untouched');
assert.equal(state.resources[0].wood, 8);
assert(api.useLuckyCard(1, taxes.id, 'gold'), 'Used cards cannot be replayed');

for (const target of [0, 1, 5, '2', null, 2.5]) {
    assert(api.useLuckyCard(1, burglar.id, target), `Invalid burglar target ${target}`);
}
state.activePlayers[1] = false;
assert(api.useLuckyCard(1, burglar.id, 2), 'Inactive players cannot be targeted');
state.activePlayers[1] = true;
state.eliminated[1] = true;
assert(api.useLuckyCard(1, burglar.id, 2), 'Eliminated players cannot be targeted');
state.eliminated[1] = false;
state.luckyCards[0].push({ id: 'burglar-ally', type: 'burglar' });
assert.equal(api.useLuckyCard(1, 'burglar-ally', 3), null, 'Allies may be targeted');
for (const key of ['wood', 'food', 'horse', 'metal', 'stone']) {
    assert.equal(ally.contents[0].resourceStockpile[key], 0, `Allied ${key} is stolen`);
}
assert.equal(api.useLuckyCard(1, burglar.id, 2), null);
assert.match(actions.at(-1), /Resources Burglar.*Player 2/);
for (const key of ['gold', 'wood', 'food', 'horse', 'metal', 'stone']) {
    assert.equal(enemy.contents[0].resourceStockpile[key], 0, `All Player 2 ${key} is stolen`);
    assert.equal(retreatingQueen.resourceStockpile[key] || 0, 0, `Retreating Player 2 ${key} is stolen`);
    assert.equal(otherPlayer.contents[0].resourceStockpile[key], key === 'gold' ? 0 : 10,
        `Resources Burglar leaves other players' ${key} untouched`);
}
assert.equal(state.resources[0].gold, 6 + 17 + 23 + 29 + 31);
assert.equal(state.resources[0].wood, 32, 'All stolen resources are transferred to the player');
assert.equal(state.resources[0].food, 30);
assert.equal(state.resources[0].horse, 28);
assert.equal(state.resources[0].metal, 28);
assert.equal(state.resources[0].stone, 28);

const mover = piece(2, 'n', 1, 4);
const selection = { unitIds: [mover.contents[0].id], from: [1, 4] };
state.plans[1] = [
    { pieceId: mover.id, from: [1, 4], to: [2, 4] },
    { isUnmerge: true }, { sallyOut: true }, { siegeAssault: true },
    { prisonerAction: 'release' }, { siegeCancel: true }
];
state.committed[1] = true;
for (const target of [0, 1, 5, '2', null, 2.5]) {
    assert(api.useLuckyCard(1, stop.id, target), `Invalid stop target ${target}`);
}
state.eliminated[1] = true;
assert(api.useLuckyCard(1, stop.id, 2));
state.eliminated[1] = false;
assert.equal(api.useLuckyCard(1, stop.id, 2), null);
assert.equal(state.immobilizedUntilRound[1], 12);
assert.equal(state.committed[1], true, 'Using Stop Sign does not unlock another player');
assert.equal(state.plans[1].length, 2, 'Queued movement, splits, and attacks are removed even if committed');
assert(state.plans[1][0].prisonerAction);
assert(state.plans[1][1].siegeCancel);
state.turnIndex = 1;
state.committed[1] = false;
assert(api.canUseLuckyCards(2), 'Immobilized players can still play cards');
assert(!api.canMoveWholePiece(mover));
assert(!api.canMoveHeldUnit(mover.contents[0]));
assert.equal(api.getValidMovesForPiece(1, 4).length, 0);
assert.equal(api.queueHeldGroupPlan(mover, selection, [2, 4], null), false);
const siegeMove = { player: 2, pieceId: mover.id, from: [1, 4], to: [0, 0] };
api.registerSiegeStarts([siegeMove]);
assert.equal(siegeMove.invalid, true, 'Immobilization cannot use the even-round siege exception');
assert.equal(api.getReadySiegeAssault(mover, [1, 4], [0, 4]), null);
assert.equal(api.isValidSallyOutPlan(enemy, [0, 4], [0, 4], 2, 'siege'), false);

const returned = api.createUnit(2, 'p', 'returned-pawn');
state.retreating[1] = [{
    id: 'return', player: 2, contents: [returned], reentryRound: 11,
    battleSquare: [5, 5], released: true
}];
api.processRetreatsAtRoundStart();
assert.equal(state.retreating[1].length, 1, 'Ready retreats stay queued during immobilization');
state.round = 12;
assert(api.isPlayerImmobilized(2), 'The second round remains blocked');
api.processRetreatsAtRoundStart();
assert.equal(state.retreating[1].length, 1);
state.round = 13;
assert(!api.isPlayerImmobilized(2), 'Immobilization ends after exactly two rounds');
assert(api.canMoveWholePiece(mover));
api.processRetreatsAtRoundStart();
assert.equal(state.retreating[1].length, 0, 'Re-entry resumes without losing the waiting army');
assert(state.board.flat().some(entry => entry?.id === 'return'));

state.turnIndex = 0;
assert.equal(api.useLuckyCard(1, secondStop.id, 2), null);
assert.equal(state.immobilizedUntilRound[1], 14, 'Reapplication uses the current round');
state.luckyCards[0].push({ id: 'repeat', type: 'immobilize' }, { id: 'no-holder', type: 'steal' });
assert.equal(api.useLuckyCard(1, 'repeat', 2), null);
assert.equal(state.immobilizedUntilRound[1], 14, 'Repeated cards refresh rather than stack duration');
state.luckyCards[0].push({ id: 'burglar-no-holder', type: 'burglar' });
state.board[0][0] = null;
assert(api.useLuckyCard(1, 'burglar-no-holder', 2), 'A missing receiving holder rejects the card');
assert(state.luckyCards[0].some(card => card.id === 'burglar-no-holder'),
    'A failed Resources Burglar use does not consume the card');
assert(api.useLuckyCard(1, 'no-holder', 'gold'));
assert(state.luckyCards[0].some(card => card.id === 'no-holder'), 'Failed use never consumes a card');
state.board[0][0] = owner;
state.luckyCards[0].push(
    { id: 'stop-ui', type: 'immobilize' },
    { id: 'burglar-ui', type: 'burglar' },
    { id: 'harvest-ui', type: 'harvest' },
    { id: 'sabotage-ui', type: 'sabotage' }
);
api.renderLuckyCards(1, true);
const panel = elements.get('lucky-cards-p1');
assert.equal(elements.get('resource-purchases-p1').previous, panel, 'Hand icon is immediately left of the cart');
const html = panel.querySelector('.lucky-card-options').innerHTML;
const sections = Array.from(html.matchAll(/<section class="lucky-card-section"[^>]*>.*?<\/section>/g), match => match[0]);
assert.equal(sections.length, 3);
for (const [index, category] of ['military', 'intrigue', 'resources'].entries()) {
    assert.match(sections[index], new RegExp(`data-purchase="lucky" data-target="${category}"`));
    assert(sections[index].indexOf('data-purchase="lucky"') < sections[index].indexOf('lucky-card-separator'));
    assert(sections[index].indexOf('lucky-card-separator') < sections[index].indexOf('lucky-card-hand'));
}
assert.match(sections[0], /data-lucky-select="stop-ui"/);
assert.match(sections[1], /data-lucky-select="sabotage-ui"/);
assert.match(sections[2], /data-lucky-use="harvest-ui"/);
assert.match(sections[2], /data-lucky-select="burglar-no-holder"/);
assert.match(html, /data-lucky-help/);
assert.match(html, /class="lucky-card-catalog hidden"><span class="resource-purchase-notice">Keep cards indefinitely\. Use once during unlocked planning; effects cannot be undone\.<\/span>/);
assert.doesNotMatch(html, /<\/div>.*Keep cards indefinitely/);
assert.match(html, /General Taxes/);
assert.match(html, /Resources Burglar/);
assert.match(html, /Stop Sign/);
assert.match(html, /Force March/);
assert.match(html, /Good Harvest Season/);
assert.match(html, /Sabotage Grain Storages/);
assert.match(html, /Prisoner Release/);
assert.doesNotMatch(html, /Refill all provinces/);
assert.match(html, /class="lucky-card-button" data-lucky-use="harvest-ui"/);
assert.doesNotMatch(html, /data-lucky-select="harvest-ui"/);
assert.match(html, /title="General Taxes: Choose a resource type/);
assert.match(html, /title="Resources Burglar: Choose another active player/);
assert.match(html, /title="Stop Sign: Choose another player\.[^"]*Defence is unaffected\./);
assert.doesNotMatch(html, /data-lucky-targets="stop-ui"><span>Choose another player\.[^<]*Defence is unaffected\./);
assert.doesNotMatch(html, /Choose a highlighted player panel|Play immediately before an eligible battle roll/);
assert.equal(html.split(api.LUCKY_CARD_TYPES.steal.icon).length - 1, 2,
    'General Taxes artwork appears in both the catalog and the hand');
assert.equal(html.split(api.LUCKY_CARD_TYPES.burglar.icon).length - 1, 2,
    'Duplicate Resources Burglar cards share one hand icon');
assert.match(html, /data-lucky-select="burglar-no-holder"[^>]*aria-label="[^"]*2 cards\."[^>]*>.*?<span class="lucky-card-count" aria-hidden="true">x2<\/span>/);
assert.doesNotMatch(html, /data-lucky-select="burglar-ui"/);
assert.match(html, /title="Stop Sign: Choose another player/);
assert.match(html, /data-lucky-target="gold"/);
assert.doesNotMatch(html, /Choose a highlighted player panel/);
assert.deepEqual(Array.from(api.getLuckyPlayerTargets(1, 'burglar')).slice(0, 3), [2, 3, 4]);
assert.doesNotMatch(html, /data-lucky-target="2"/);
assert.doesNotMatch(html, /data-lucky-target="1"/);

const savedHand = state.luckyCards[0];
state.luckyCards[0] = [
    { id: 'group-stop-1', type: 'immobilize' },
    { id: 'group-harvest-1', type: 'harvest' },
    { id: 'group-stop-2', type: 'immobilize' },
    { id: 'group-harvest-2', type: 'harvest' },
    { id: 'group-stop-3', type: 'immobilize' },
    { id: 'group-stop-4', type: 'immobilize' }
];
api.renderLuckyCards(1, true);
let groupedHtml = panel.querySelector('.lucky-card-options').innerHTML;
assert.match(groupedHtml, /data-lucky-select="group-stop-1"[^>]*aria-label="[^"]*4 cards\."[^>]*>.*?<span class="lucky-card-count" aria-hidden="true">x4<\/span>/);
assert.match(groupedHtml, /data-lucky-use="group-harvest-1"[^>]*>.*?<span class="lucky-card-count" aria-hidden="true">x2<\/span>/);
assert.doesNotMatch(groupedHtml, /data-lucky-(?:select|use)="group-(?:stop|harvest)-[234]"/);
assert.equal(api.useLuckyCard(1, 'group-stop-1', 2), null);
api.renderLuckyCards(1, true);
groupedHtml = panel.querySelector('.lucky-card-options').innerHTML;
assert.match(groupedHtml, /data-lucky-select="group-stop-2"[^>]*>.*?<span class="lucky-card-count" aria-hidden="true">x3<\/span>/);
assert.equal(api.useLuckyCard(1, 'group-stop-2', 2), null);
api.renderLuckyCards(1, true);
groupedHtml = panel.querySelector('.lucky-card-options').innerHTML;
assert.match(groupedHtml, /data-lucky-select="group-stop-3"[^>]*>.*?<span class="lucky-card-count" aria-hidden="true">x2<\/span>/);
assert.equal(api.useLuckyCard(1, 'group-stop-3', 2), null);
api.renderLuckyCards(1, true);
groupedHtml = panel.querySelector('.lucky-card-options').innerHTML;
assert.match(groupedHtml, /data-lucky-select="group-stop-4"/);
assert.doesNotMatch(groupedHtml, /aria-label="Stop Sign:[^"]*cards\."/);
assert.equal(panel.querySelector('summary').attributes['aria-label'], 'Your Lucky Cards: 3');
state.luckyCards[0] = savedHand;
panel.open = true;
api.renderLuckyCards(1, false);
assert.equal(panel.open, false, 'Privacy handoffs close the hand');
assert.equal(panel.querySelector('.lucky-card-options').innerHTML, '', 'Hidden hands clear card markup');

assert(api.getLuckyCardTypes().includes('watchtower'), 'Watchtower is included in the random card pool');
state.fogSight = 'small';
state.watchtowers = [];
state.luckyCards[0].push({ id: 'watchtower-test', type: 'watchtower' });
api.renderLuckyCards(1, true);
assert.match(panel.querySelector('.lucky-card-options').innerHTML,
    /data-lucky-select="watchtower-test"/);
assert.equal(api.getBoardLuckyCardTargets(1, 'watchtower').length, 144);
const ownerVisibilityBefore = api.getFogVisibility(1);
const enemyVisibilityBefore = api.getFogVisibility(2);
let watchtowerSquare = null;
for (let r = 2; r < state.boardSize - 3 && !watchtowerSquare; r++) {
    for (let c = 2; c < state.boardSize - 2; c++) {
        if (!ownerVisibilityBefore[r][c] && !enemyVisibilityBefore[r][c] &&
            !ownerVisibilityBefore[r + 3][c]) {
            watchtowerSquare = [r, c];
            break;
        }
    }
}
assert(watchtowerSquare, 'Test map has a hidden square suitable for Watchtower vision');
assert(api.useLuckyCard(1, 'watchtower-test', 'invalid'), 'Malformed Watchtower locations are rejected');
assert(state.luckyCards[0].some(card => card.id === 'watchtower-test'),
    'An invalid Watchtower location does not consume the card');
const watchtowerRound = state.round;
assert.equal(api.useLuckyCard(1, 'watchtower-test', watchtowerSquare.join(':')), null);
context.watchtowerSquare = watchtowerSquare;
const watchtowerRange = vm.runInContext('getTerritoriesInRange(watchtowerSquare, 2)', context);
for (const { square: [r, c] } of watchtowerRange) {
    assert(api.getFogVisibility(1)[r][c], 'Watchtower reveals territories within two graph steps');
}
const watchtowerVisibility = api.getFogVisibility(1);
for (let r = 0; r < state.boardSize; r++) for (let c = 0; c < state.boardSize; c++) {
    assert.equal(watchtowerVisibility[r][c], ownerVisibilityBefore[r][c] ||
        watchtowerRange.some(({ square }) => square[0] === r && square[1] === c),
    'Watchtower does not reveal territories beyond its graph radius');
}
assert(!api.getFogVisibility(2)[watchtowerSquare[0]][watchtowerSquare[1]],
    'Watchtower vision is private to its owner');
assert(api.getFogVisibility(3)[watchtowerSquare[0]][watchtowerSquare[1]],
    'Allied players share Watchtower vision');
state.round = watchtowerRound + 11;
assert(api.getFogVisibility(1)[watchtowerSquare[0]][watchtowerSquare[1]],
    'Watchtower lasts through its twelfth round');
state.round = watchtowerRound + 12;
assert.equal(api.getFogVisibility(1)[watchtowerSquare[0]][watchtowerSquare[1]],
    ownerVisibilityBefore[watchtowerSquare[0]][watchtowerSquare[1]],
    'Watchtower vision expires after twelve rounds');
state.round = watchtowerRound;
state.watchtowers = [];

const veiledBishop = api.createUnit(1, 'b', 'veiled-bishop');
const bishopCompanion = api.createUnit(1, 'p', 'bishop-companion');
const bishopStack = {
    id: 'bishop-stack', player: 1, type: 'b', contents: [veiledBishop, bishopCompanion]
};
state.board[1][1] = bishopStack;
state.luckyCards[0].push({ id: 'veil-test', type: 'bishop-invisibility' });
assert.equal(api.getBishopStackTargets(1).length, 1, 'Only non-prisoner Bishops in own board stacks qualify');
assert(api.useLuckyCard(1, 'veil-test', 'invalid-bishop'), 'Invalid Bishop targets are rejected');
assert(state.luckyCards[0].some(card => card.id === 'veil-test'), 'Invalid use retains the card');
api.renderLuckyCards(1, true);
assert.match(panel.querySelector('.lucky-card-options').innerHTML,
    /data-lucky-select="veil-test"/);
assert.equal(api.getBoardLuckyCardTargets(1, 'bishop-invisibility')[0].unit.id, 'veiled-bishop');
const veilRound = state.round;
assert.equal(api.useLuckyCard(1, 'veil-test', veiledBishop.id), null);
const veiledBishopUnit = bishopStack.contents.find(unit => unit.id === veiledBishop.id);
assert.equal(veiledBishopUnit.invisibleUntilRound, veilRound + 5,
    'Bishop invisibility covers the current round and next five rounds');
assert.match(actions.at(-1), /used Bishop's Veil/);
assert.doesNotMatch(actions.at(-1), /test/, 'The public log does not reveal the invisible stack location');
const allSquaresVisible = Array.from({ length: 12 }, () => Array(12).fill(true));
assert(api.isConcealedPiece(bishopStack, 1, 1, 2, allSquaresVisible),
    'Invisibility conceals a stack even in otherwise visible squares');
assert(!api.getVisiblePieces(1, 1, 2, allSquaresVisible).some(piece => piece.id === bishopStack.id));
assert(api.getVisiblePieces(1, 1, 1, allSquaresVisible).some(piece => piece.id === bishopStack.id),
    'The owner can still see the invisible stack');
const visibleRemnant = api.createUnit(1, 'p', 'visible-remnant');
bishopStack.contents = [visibleRemnant];
const bishopOnlyStack = { id: 'bishop-only-stack', player: 1, type: 'b', contents: [veiledBishopUnit] };
state.board[2][2] = bishopOnlyStack;
assert(!api.isConcealedPiece(bishopStack, 1, 1, 2, allSquaresVisible),
    'The separated stack is visible once the Bishop leaves');
assert(api.isConcealedPiece(bishopOnlyStack, 2, 2, 2, allSquaresVisible),
    'The concealment follows the Bishop into its new stack');
state.round = veilRound + 5;
assert(api.isConcealedPiece(bishopOnlyStack, 2, 2, 2, allSquaresVisible),
    'The Bishop remains invisible on the sixth round');
state.round = veilRound + 6;
assert(!api.isConcealedPiece(bishopOnlyStack, 2, 2, 2, allSquaresVisible),
    'The Bishop becomes visible after six rounds');

state.provinceFood = Array(16).fill(null);
state.provinceFoodOwners = Array(16).fill(null);
piece(2, 'r', 0, 8);
context.reconcileProvinceFood();
for (const province of [0, 1]) state.provinceFood[province] = 1;
assert.equal(state.provinceFoodOwners[1], 2, 'The second province belongs to another player');
assert.equal(api.useLuckyCard(1, 'harvest-ui'), null);
assert.equal(state.provinceFood[0], 6, 'Harvest refills the player-owned province');
assert.equal(state.provinceFood[1], 1, 'Harvest leaves another player’s province unchanged');
assert.equal(state.provinceFood[3], null, 'Unowned provinces have no meter to refill');
assert.match(actions.at(-1), /Good Harvest Season/);
state.provinceFood[1] = 4;
state.provinceFood[2] = 2;
state.luckyCards[0].push(
    { id: 'sabotage-effect', type: 'sabotage' },
    { id: 'sabotage-rebellion', type: 'sabotage' }
);
api.renderLuckyCards(1, true);
const sabotageTargets = panel.querySelector('.lucky-card-options').innerHTML;
assert.doesNotMatch(sabotageTargets, /data-lucky-target="[012]"/);
assert.deepEqual([...new Set(api.getBoardLuckyCardTargets(1, 'sabotage').map(target => target.id))].sort(), [1, 2]);
assert.match(api.useLuckyCard(1, 'sabotage-effect', 0), /another active player/);
assert.match(api.useLuckyCard(1, 'sabotage-effect', '1'), /another active player/);
assert.match(api.useLuckyCard(1, 'sabotage-effect', 3), /another active player/);
state.activePlayers[1] = false;
assert.match(api.useLuckyCard(1, 'sabotage-effect', 1), /another active player/);
state.activePlayers[1] = true;
assert.equal(api.useLuckyCard(1, 'sabotage-effect', 1), null);
assert.equal(state.provinceFood[1], 2, 'Sabotage removes exactly two food steps');
assert(state.luckyCards[0].some(card => card.id === 'sabotage-rebellion'));
assert.equal(api.useLuckyCard(1, 'sabotage-rebellion', 2), null);
assert.equal(state.provinceFood[2], null, 'Zero food immediately triggers a rebellion');
assert.equal(state.board[0][8].player, api.REBEL_PLAYER_ID, 'The sabotaged province becomes rebel-owned');
assert.match(actions.at(-1), /Province 3 rebelled/);

state.round = 12;
state.turnIndex = 0;
state.phase = 'PLANNING';
const marcher = piece(1, 'p', 1, 1);
const captive = api.createUnit(1, 'q', 'captured-queen');
captive.prisonerOf = 1;
captive.originalPlayer = 2;
const prisonerStack = {
    id: 'prisoner-stack', player: 1, type: 'q', contents: [captive]
};
state.board[2][1] = prisonerStack;
state.luckyCards[0].push(
    { id: 'force-pawn', type: 'force-march' },
    { id: 'force-prisoner', type: 'force-march' }
);
assert(api.getForceMarchTargets(1).some(target => target.piece.id === marcher.id));
assert(api.getForceMarchTargets(1).some(target => target.piece.id === prisonerStack.id));
assert.equal(api.useLuckyCard(1, 'force-pawn', marcher.id), null);
assert(api.canMoveWholePiece(marcher), 'Force March allows a Pawn stack to move on an even round');
assert(api.getValidMovesForPiece(1, 1).length > 0, 'Force March exposes ordinary legal moves');
const forcedMove = { pieceId: marcher.id, from: [1, 1], to: [1, 2] };
assert(api.markForceMarchPlan(marcher, forcedMove, state.plans[0]));
assert.equal(forcedMove.forceMarch, true);
state.plans[0].push(forcedMove);
assert(api.canMoveWholePiece(marcher), 'A queued Force March move retains its marker');
state.plans[0] = [];
assert(!api.canMoveWholePiece(marcher), 'Reset Plans spends the one-move allowance');
assert.equal(api.markForceMarchPlan(marcher, {}, state.plans[0]), false);
assert.equal(api.useLuckyCard(1, 'force-prisoner', prisonerStack.id), null);
assert(api.canMoveWholePiece(prisonerStack), 'Force March also allows a prisoner stack to move');
state.round = 13;
state.luckyCards[0].push({ id: 'force-odd', type: 'force-march' });
assert.match(api.useLuckyCard(1, 'force-odd', marcher.id), /even-numbered round/);
assert(state.luckyCards[0].some(card => card.id === 'force-odd'), 'An invalid use does not consume the card');
state.activePlayers = [true, true, false, false];
assert(!api.getLuckyCardTypes().includes('intercept'), 'Two-player games do not draw Intercept Messenger');
state.activePlayers = [true, true, true, false];
assert(api.getLuckyCardTypes().includes('intercept'));
assert(api.getLuckyCardTypes().includes('ambush-ward'));
assert(api.getLuckyCardTypes().includes('highground-ward'));
assert(api.getLuckyCardTypes().includes('inspiring-speech'));
state.luckyCards[0].push({ id: 'intercept-test', type: 'intercept' });
state.eliminated[1] = true;
api.renderLuckyCards(1, true);
assert.match(panel.querySelector('.lucky-card-options').innerHTML,
    /data-lucky-select="intercept-test"/);
assert(api.getLuckyPlayerTargets(1, 'intercept').includes(2));
for (const target of [0, 1, 4, '2', null]) {
    assert(api.useLuckyCard(1, 'intercept-test', target), 'Invalid interception target is rejected');
}
assert.equal(api.useLuckyCard(1, 'intercept-test', 2), null, 'Eliminated players remain eligible');
state.reset();
assert(state.luckyCards.every(hand => hand.length === 0));
assert(state.immobilizedUntilRound.every(round => round === 0));
assert(state.forceMarch.every(tokens => tokens.length === 0));
assert.equal(state.nextLuckyCardId, 1);

state.boardSize = 12;
state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
state.biomes = Array.from({ length: 12 }, () => Array(12).fill('plains'));
state.phase = 'PLANNING';
state.turnIndex = 0;
state.round = 5;
state.luckyCards[0].push({ id: 'release-prisoner', type: 'prisoner-release' });
api.renderLuckyCards(1, true);
assert.match(panel.querySelector('.lucky-card-options').innerHTML, /data-lucky-use="release-prisoner"/);
assert.match(api.useLuckyCard(1, 'release-prisoner'), /no prisoners held by a hostile player/);
assert(state.luckyCards[0].some(card => card.id === 'release-prisoner'),
    'No eligible prisoner leaves the card unspent');

const prisonerCaptor = piece(2, 'p', 1, 1);
const boardPrisoner = api.createUnit(2, 'q', 'board-prisoner');
boardPrisoner.originalPlayer = 1;
boardPrisoner.prisonerOf = 2;
prisonerCaptor.contents.push(boardPrisoner);
const alliedCaptor = piece(3, 'p', 2, 2);
const alliedPrisoner = api.createUnit(3, 'n', 'allied-prisoner');
alliedPrisoner.originalPlayer = 1;
alliedPrisoner.prisonerOf = 3;
alliedCaptor.contents.push(alliedPrisoner);
state.diplomacy.find(pair => pair.players.includes(0) && pair.players.includes(2)).status = 'allied';
const retreatingPrisoner = api.createUnit(2, 'k', 'retreating-prisoner');
retreatingPrisoner.originalPlayer = 1;
retreatingPrisoner.prisonerOf = 2;
const enemyRetreat = {
    player: 2, contents: [retreatingPrisoner], battleSquare: [4, 4], reentryRound: 100
};
state.retreating[1].push(enemyRetreat);
assert.equal(api.getPrisonerReleaseTargets(1).length, 2,
    'Hostile board and retreating prisoners qualify, but allied prisoners do not');
api.renderLuckyCards(1, true);
assert.match(panel.querySelector('.lucky-card-options').innerHTML, /data-lucky-use="release-prisoner"/);
math.random = () => 0.75;
assert.equal(api.useLuckyCard(1, 'release-prisoner'), null);
assert.equal(state.retreating[1].includes(enemyRetreat), false,
    'An emptied enemy retreating army is removed');
assert.equal(state.retreating[0].length, 1);
assert.equal(state.retreating[0][0].released, true);
assert.equal(state.retreating[0][0].reentryRound, state.round + 3);
assert.equal(state.retreating[0][0].contents[0].player, 1);
assert.equal(state.retreating[0][0].contents[0].prisonerOf, undefined);
assert.equal(prisonerCaptor.contents.includes(boardPrisoner), true);
assert.equal(alliedCaptor.contents.includes(alliedPrisoner), true);

state.luckyCards[0].push({ id: 'release-board-prisoner', type: 'prisoner-release' });
const captorUnitId = prisonerCaptor.contents[0].id;
state.plans[1].push({
    pieceId: prisonerCaptor.id,
    contents: [...prisonerCaptor.contents],
    pieceType: prisonerCaptor.type
});
math.random = () => 0;
assert.equal(api.useLuckyCard(1, 'release-board-prisoner'), null);
assert.deepEqual(Array.from(prisonerCaptor.contents, unit => unit.id), [captorUnitId],
    'The captor keeps its non-prisoner units');
assert.equal(state.plans[1][0].contents.some(unit => unit.id === boardPrisoner.id), false,
    'Plans are updated when the prisoner leaves the captor stack');
assert.equal(state.retreating[0].length, 2);
assert.equal(state.retreating[0][1].released, true);
assert.equal(state.luckyCards[0].some(card => card.id === 'release-board-prisoner'), false);
assert.match(actions.at(-1), /used Prisoner Release/);
const lonePrisoner = api.createUnit(2, 'b', 'lone-prisoner');
lonePrisoner.originalPlayer = 1;
lonePrisoner.prisonerOf = 2;
state.board[3][3] = {
    id: 'lone-prisoner-stack', player: 2, type: 'b', contents: [lonePrisoner]
};
state.luckyCards[0].push({ id: 'release-lone-prisoner', type: 'prisoner-release' });
math.random = () => 0;
assert.equal(api.useLuckyCard(1, 'release-lone-prisoner'), null);
assert.equal(state.board[3][3], null, 'A captor stack is removed when its sole prisoner is released');
state.reset();

state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
state.biomes = Array.from({ length: 12 }, () => Array(12).fill('plains'));
const upgradeCastle = piece(1, 'r', 0, 0, 10);
const upgradeTower = upgradeCastle.contents[0];
const upgradeUnit = api.createUnit(1, 'p', 'upgrade-unit');
upgradeCastle.contents.push(upgradeUnit);
const outsideUnit = piece(1, 'n', 1, 1).contents[0];
const rival = piece(2, 'r', 0, 4);
const prisoner = api.createUnit(1, 'q', 'upgrade-prisoner');
prisoner.prisonerOf = 1;
prisoner.originalPlayer = 2;
upgradeCastle.contents.push(prisoner);
state.capitalTowerIds[0] = upgradeTower.id;
api.refreshResourceTotals();
assert(api.getLuckyCardTypes().includes('blacksmith-gift'));
assert(api.getLuckyCardTypes().includes('builders-tax-cut'));
const giftArmourUnit = api.createUnit(1, 'p', 'gift-armour');
upgradeCastle.contents.push(giftArmourUnit);
const buildersCastle = piece(1, 'r', 6, 6);
state.luckyCards[0].push(
    { id: 'blacksmith-test', type: 'blacksmith-gift' },
    { id: 'builders-tax-test', type: 'builders-tax-cut' }
);
api.renderLuckyCards(1, true);
const giftHtml = panel.querySelector('.lucky-card-options').innerHTML;
const cardEntry = id => {
    const marker = giftHtml.indexOf(`data-lucky-select="${id}"`);
    const start = giftHtml.lastIndexOf('<div class="lucky-card-entry">', marker);
    const end = giftHtml.indexOf('</div></div>', marker) + '</div></div>'.length;
    return giftHtml.slice(start, end);
};
assert.doesNotMatch(cardEntry('blacksmith-test'), /Choose a highlighted Castle containing an eligible unit on the board/);
assert.doesNotMatch(cardEntry('blacksmith-test'), /data-lucky-target="armour:/);
assert.doesNotMatch(cardEntry('blacksmith-test'), /data-lucky-target="castle:/);
assert.doesNotMatch(cardEntry('builders-tax-test'), /Choose a highlighted Castle on the board/);
assert.doesNotMatch(cardEntry('builders-tax-test'), /data-lucky-target="castle:/);
assert.doesNotMatch(cardEntry('builders-tax-test'), /data-lucky-target="armour:/);
for (const key of Object.keys(upgradeTower.resourceStockpile)) upgradeTower.resourceStockpile[key] = 0;
api.refreshResourceTotals();
const beforeUpgrade = { ...state.resources[0] };
assert(api.useLuckyCard(1, 'blacksmith-test', `castle:${upgradeTower.id}`),
    'Blacksmith Gift rejects Castle upgrades');
assert(api.useLuckyCard(1, 'builders-tax-test', `armour:${giftArmourUnit.id}`),
    'Builders Tax Cut rejects armour upgrades');
assert.equal(api.useLuckyCard(1, 'blacksmith-test', `armour:${giftArmourUnit.id}`), null);
assert.equal(giftArmourUnit.armour, 1, 'Blacksmith Gift grants one armour level');
assert.equal(api.useLuckyCard(1, 'builders-tax-test', `castle:${buildersCastle.contents[0].id}`), null);
assert.equal(buildersCastle.contents[0].castleUpgradeLevel, 1, 'Builders Tax Cut grants one Castle level');
assert(state.builderProgress[0].castles.includes(buildersCastle.contents[0].id),
    'Builders Tax Cut counts toward Builder progress');
assert.deepEqual({ ...state.resources[0] }, beforeUpgrade, 'The new upgrades spend no resources');
buildersCastle.contents[0].castleUpgradeLevel = 2;
state.sieges = [{ towerSquare: [0, 0], towerTimer: 6, attackers: [{ timer: 3 }] }];
state.luckyCards[0].push(
    { id: 'builder-limit-1', type: 'builders-tax-cut' },
    { id: 'builder-limit-2', type: 'builders-tax-cut' },
    { id: 'builder-limit-3', type: 'builders-tax-cut' }
);
for (const target of [null, 'resource:0:0', `castle:${rival.contents[0].id}`,
    `armour:${outsideUnit.id}`, `armour:${prisoner.id}`, 'armour:missing']) {
    assert(api.useLuckyCard(1, 'builder-limit-1', target), `Invalid Castle upgrade target ${target} is rejected`);
    assert(state.luckyCards[0].some(card => card.id === 'builder-limit-1'));
}
state.phase = 'RESOLVING';
assert(api.useLuckyCard(1, 'builder-limit-1', `castle:${upgradeTower.id}`));
state.phase = 'PLANNING';
state.multiplayer = true;
state.committed[0] = true;
assert(api.useLuckyCard(1, 'builder-limit-1', `castle:${upgradeTower.id}`));
state.committed[0] = false;
piece(2, 'r', 2, 2);
assert(api.useLuckyCard(1, 'builder-limit-1', `castle:${upgradeTower.id}`),
    'Castles in contested provinces cannot be upgraded');
state.board[2][2] = null;
assert.equal(api.useLuckyCard(1, 'builder-limit-1', `castle:${upgradeTower.id}`), null);
assert.equal(upgradeTower.castleUpgradeLevel, 1);
assert.equal(state.sieges[0].towerTimer, 8);
assert.equal(state.sieges[0].attackers[0].timer, 4);
assert.deepEqual(Array.from(state.builderProgress[0].castles), [buildersCastle.contents[0].id, upgradeTower.id]);
assert.equal(api.useLuckyCard(1, 'builder-limit-2', `castle:${upgradeTower.id}`), null);
assert.equal(upgradeTower.castleUpgradeLevel, 2);
assert.equal(state.sieges[0].towerTimer, 12);
assert.equal(state.sieges[0].attackers[0].timer, 6);
assert.equal(state.builderProgress[0].castles.length, 2);
assert(api.useLuckyCard(1, 'builder-limit-3', `castle:${upgradeTower.id}`),
    'Maximum Castle level is enforced');
assert.deepEqual({ ...state.resources[0] }, beforeUpgrade, 'The upgrade spends no resources');
api.renderLuckyCards(1, true);
assert.match(actions.at(-1), /used Builders Tax Cut/);
state.reset();
state.boardSize = 12;
state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
state.biomes = Array.from({ length: 12 }, () => Array(12).fill('plains'));
piece(1, 'r', 0, 0);
piece(2, 'r', 0, 4);
state.provinceFood[1] = 4;
state.provinceFoodOwners[1] = 2;
state.biomes[2][2] = 'mountain';
state.diplomacy.find(pair => pair.players.includes(0) && pair.players.includes(1)).status = 'allied';
state.luckyCards[0].push({ id: 'rebel-pawn-test', type: 'rebel-pawn' });
const rebelTargets = api.getRebelPawnTargets(1);
assert(rebelTargets.some(target => target.id === '6:6'),
    'Empty squares in unowned provinces are eligible');
assert(!rebelTargets.some(target => target.id === '0:0' || target.id === '0:4'),
    'Castle squares are excluded');
assert(!rebelTargets.some(target => target.id === '2:2'), 'Mountain squares are excluded');
api.renderLuckyCards(1, true);
const rebelCardHtml = elements.get('lucky-cards-p1').querySelector('.lucky-card-options').innerHTML;
assert.match(rebelCardHtml, /Incite Rebellion/);
assert.doesNotMatch(rebelCardHtml, /Choose a highlighted square on the board/);
assert.doesNotMatch(rebelCardHtml, /data-lucky-target="6:6"/);
assert.doesNotMatch(rebelCardHtml, /data-lucky-target="0:0"/);
assert.doesNotMatch(rebelCardHtml, /data-lucky-target="0:4"/);
assert.doesNotMatch(rebelCardHtml, /data-lucky-target="2:2"/);
for (const target of ['0:0', '0:4', '2:2', '12:0', '-1:1', 1, null]) {
    assert(api.useLuckyCard(1, 'rebel-pawn-test', target), `Invalid Incite Rebellion target ${target} is rejected`);
}
assert(state.luckyCards[0].some(card => card.id === 'rebel-pawn-test'));
const staleOccupant = piece(3, 'p', 6, 6);
assert(api.useLuckyCard(1, 'rebel-pawn-test', '6:6'), 'A newly occupied square is rejected');
assert(state.luckyCards[0].some(card => card.id === 'rebel-pawn-test'));
state.board[6][6] = null;
assert.equal(api.useLuckyCard(1, 'rebel-pawn-test', '6:6'), null);
const spawnedRebel = state.board[6][6];
assert.equal(spawnedRebel.player, api.REBEL_PLAYER_ID);
assert.equal(spawnedRebel.type, 'p');
assert.equal(spawnedRebel.contents[0].name, 'Rebel Pawn');
assert.equal(state.luckyCards[0].some(card => card.id === 'rebel-pawn-test'), false);
assert.equal(api.getProvinceOwners(state.board)[10], null, 'Spawning does not change province ownership');
assert.equal(state.provinceFood[1], 4, 'Spawning does not change the food meter');
assert.match(actions.at(-1), /used Incite Rebellion.*Province 11/);
assert.equal(staleOccupant.player, 3);
state.reset();

state.boardSize = 12;
state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
state.biomes = Array.from({ length: 12 }, () => Array(12).fill('plains'));
state.phase = 'PLANNING';
state.turnIndex = 0;
state.round = 5;
const ralliedUnit = api.createUnit(1, 'n', 'rallied-unit');
const normalRetreatUnit = api.createUnit(1, 'b', 'normal-retreat-unit');
const ralliedArmy = {
    id: 'rallied-army', player: 1, contents: [ralliedUnit], battleSquare: [5, 5], reentryRound: 8
};
const normalRetreat = {
    id: 'normal-retreat', player: 1, contents: [normalRetreatUnit], battleSquare: [6, 6], reentryRound: 6
};
state.retreating[0] = [ralliedArmy, normalRetreat];
state.retreating[1] = [{
    id: 'enemy-retreat', player: 2, contents: [api.createUnit(2, 'p', 'enemy-retreat-unit')],
    battleSquare: [4, 4], reentryRound: 8
}];
state.luckyCards[0].push({ id: 'rally-home-test', type: 'rally-home' });
assert.deepEqual(Array.from(api.getRallyHomeTargets(1), ({ entry }) => entry.id),
    ['rallied-army', 'normal-retreat']);
assert.equal(api.getRallyHomeTargets(2)[0].entry.id, 'enemy-retreat');
api.renderLuckyCards(1, true);
assert.doesNotMatch(panel.querySelector('.lucky-card-options').innerHTML,
    /Choose a highlighted retreating army/);
assert.doesNotMatch(panel.querySelector('.lucky-card-options').innerHTML,
    /data-lucky-target="enemy-retreat"/);
assert(api.useLuckyCard(1, 'rally-home-test', 'enemy-retreat'),
    'The card cannot target another player’s retreat');
assert.equal(api.useLuckyCard(1, 'rally-home-test', 'rallied-army'), null);
assert.equal(ralliedArmy.reentryRound, 5, 'Rally Home sets the selected timer to zero');
assert.equal(normalRetreat.reentryRound, 6, 'The unselected timer is unchanged');
assert.equal(api.getRallyHomeTargets(1).length, 2, 'The army remains off-board until resolution');

state.board = state.board.map(row => row.map(() => ({ id: 'blocker', player: 2, type: 'r', contents: [] })));
state.round = 6;
api.processRetreatsAtRoundStart();
assert.deepEqual(Array.from(state.retreating[0], entry => entry.id),
    ['rallied-army', 'normal-retreat'], 'Blocked routed armies wait for an open square');
assert.equal(ralliedArmy.reentryRound, 7);
assert.equal(normalRetreat.reentryRound, 7);
assert.equal(state.deadPieces[0].some(unit => unit.id === ralliedUnit.id || unit.id === normalRetreatUnit.id),
    false, 'Blocked retreats are not lost');
state.board = state.board.map(row => row.map(() => null));
state.round = 7;
api.processRetreatsAtRoundStart();
assert.equal(state.retreating[0].length, 0);
assert(state.board.flat().some(piece => piece?.contents.some(unit => unit.id === ralliedUnit.id)));
assert(state.board.flat().some(piece => piece?.contents.some(unit => unit.id === normalRetreatUnit.id)));

state.reset();
state.boardSize = 12;
state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
state.biomes = Array.from({ length: 12 }, () => Array(12).fill('plains'));
state.phase = 'PLANNING';
state.turnIndex = 0;
state.round = 5;
state.fogSight = 'large';
state.activePlayers = [true, true, true, true];
assert(api.getLuckyCardTypes().includes('harass'), 'Harrass is included in the random card pool');
state.board[4][4] = piece(1, 'k', 4, 4);
const singleTarget = piece(2, 'b', 5, 6);
const harassStack = piece(2, 'q', 6, 6);
const harassQueen = harassStack.contents[0];
const harassPawn = api.createUnit(2, 'p', 'harass-pawn');
const harassTower = api.createUnit(2, 'r', 'harass-tower');
const harassPrisoner = api.createUnit(2, 'b', 'harass-prisoner');
harassPrisoner.prisonerOf = 2;
harassPrisoner.originalPlayer = 4;
harassStack.contents.push(harassPawn, harassTower, harassPrisoner);
harassStack.type = 'r';
const alliedTarget = piece(3, 'n', 6, 5);
state.diplomacy.find(pair => pair.players.includes(0) && pair.players.includes(2)).status = 'allied';
const concealedTarget = piece(4, 'p', 5, 4);
state.biomes[5][4] = 'forest';
const unseenTarget = piece(4, 'p', 11, 11);
state.luckyCards[0].push({ id: 'harass-test', type: 'harass' });
assert.deepEqual(Array.from(api.getHarassTargets(1), ({ piece: target }) => target.id),
    [singleTarget.id, harassStack.id],
    'Only visible hostile active-player pieces with eligible units can be targeted');
api.renderLuckyCards(1, true);
const harassHtml = panel.querySelector('.lucky-card-options').innerHTML;
assert.doesNotMatch(harassHtml, /Choose a highlighted piece or stack/);
assert(api.getBoardLuckyCardTargets(1, 'harass').some(target => target.piece.id === harassStack.id));
assert.doesNotMatch(harassHtml, new RegExp(`data-lucky-target="${alliedTarget.id}"`));
assert.doesNotMatch(harassHtml, new RegExp(`data-lucky-target="${concealedTarget.id}"`));
assert.doesNotMatch(harassHtml, new RegExp(`data-lucky-target="${unseenTarget.id}"`));
state.plans[1] = [{ isUnmerge: true, pieceId: harassStack.id, unitIds: [harassPawn.id] }];
state.movementPaths[1] = [{ pieceId: harassStack.id, unitIds: [harassPawn.id], steps: [] }];
math.random = () => 0.999999;
assert.equal(api.useLuckyCard(1, 'harass-test', alliedTarget.id),
    'Choose a visible piece belonging to a hostile, active player with an eligible unit.');
assert(state.luckyCards[0].some(card => card.id === 'harass-test'), 'An invalid target does not consume the card');
assert.equal(api.useLuckyCard(1, 'harass-test', harassStack.id), null);
assert.equal(state.luckyCards[0].some(card => card.id === 'harass-test'), false);
assert.deepEqual(Array.from(harassStack.contents, unit => unit.id),
    [harassQueen.id, harassTower.id, harassPrisoner.id],
    'Only the randomly selected eligible troop leaves the stack');
assert.equal(harassStack.type, 'r', 'The Tower remains the stack type');
assert.equal(state.retreating[1].length, 1);
assert.equal(state.retreating[1][0].contents[0].id, harassPawn.id);
assert.equal(state.retreating[1][0].reentryRound, 8);
assert.equal(state.retreating[1][0].contents[0].routedStacks, 1);
assert.equal(state.retreating[1][0].contents[0].routedUntilRound, 14);
assert.equal(state.plans[1].length, 0, 'An order that selected the routed unit is cancelled');
assert.equal(state.movementPaths[1].length, 0, 'Routes for a changed stack are cancelled');
assert.match(actions.at(-1), /used Harrass against Player 2/);
state.luckyCards[0].push({ id: 'harass-single-test', type: 'harass' });
math.random = () => 0;
assert.equal(api.useLuckyCard(1, 'harass-single-test', singleTarget.id), null);
assert.equal(state.board[5][6], null, 'Routing a standalone one-unit piece removes its board piece');
assert.equal(state.retreating[1].length, 2);

state.reset();
state.boardSize = 12;
state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
state.biomes = Array.from({ length: 12 }, () => Array(12).fill('plains'));
state.phase = 'PLANNING';
state.turnIndex = 0;
state.round = 5;
state.fogSight = 'large';
state.activePlayers = [true, true, false, false];
state.board[4][4] = piece(1, 'r', 4, 4);
const siegeAttacker = piece(2, 'n', 6, 6);
const siegePawn = api.createUnit(2, 'p', 'siege-harass-pawn');
siegeAttacker.contents.push(siegePawn);
state.sieges = [{
    id: 'rout-siege', towerSquare: [4, 4], towerTimer: 6,
    attackers: [{ pieceId: siegeAttacker.id, player: 2, sourceSquare: [6, 6], timer: 3 }]
}];
state.luckyCards[0].push({ id: 'harass-siege-test', type: 'harass' });
math.random = () => 0.999999;
assert.equal(api.useLuckyCard(1, 'harass-siege-test', siegeAttacker.id), null);
assert.equal(state.retreating[1][0].contents[0].id, siegePawn.id);
assert.equal(state.board[6][6].id, siegeAttacker.id, 'The rest of a standalone piece remains on the board');
assert.equal(state.sieges.length, 0, 'Routing a siege catapult ends its siege');

state.phase = 'RESOLVING';
state.multiplayer = false;
state.biomes[2][2] = 'forest';
const terrainAttacker = {
    player: 1, pieceId: 'terrain-attacker', pieceType: 'p', to: [2, 2],
    contents: [api.createUnit(1, 'p', 'terrain-attacker-unit')], terrainBonus: 0
};
const forestDefender = {
    player: 2, pieceId: 'forest-defender', pieceType: 'p', to: [2, 2], isStationary: true,
    contents: [api.createUnit(2, 'p', 'forest-defender-unit')], terrainBonus: 0.25
};
const forestBattle = { type: 'TARGET', targetSquare: [2, 2], candidates: [terrainAttacker, forestDefender] };
state.pendingBattle = { id: 'forest-battle', group: forestBattle, started: false };
state.luckyCards[0].push({ id: 'ambush-test', type: 'ambush-ward' });
assert.equal(api.getBattleCandidateData(forestBattle)[1].rawWeight, 1.25);
assert.deepEqual(Array.from(api.getBattleLuckyCardOptions(forestBattle), option =>
    [option.player, option.cardType]), [
    [1, 'ambush-ward'],
    [1, 'inspiring-speech'],
    [2, 'inspiring-speech']
]);
api.renderBattleLuckyCards(forestBattle, 'forest-battle');
assert.match(elements.get('battle-lucky-cards').innerHTML,
    /data-battle-card="ambush-test".*Player 1: Use Ambush Ward/);
const battleButton = (html, player, label) =>
    html.match(new RegExp(`<button[^>]*>Player ${player}: Use ${label}</button>`))?.[0];
let battleHtml = elements.get('battle-lucky-cards').innerHTML;
assert.doesNotMatch(battleButton(battleHtml, 1, 'Ambush Ward'), / disabled/);
assert.match(battleButton(battleHtml, 1, 'Inspiring Speech'), / disabled/);
assert.match(battleButton(battleHtml, 1, 'High Ground Ward'), / disabled/);
assert.match(battleButton(battleHtml, 2, 'Inspiring Speech'), / disabled/);
assert.equal(api.useBattleLuckyCard(1, 'ambush-test', 'wrong-battle'),
    'That battle is no longer waiting for a Lucky Card.');
assert.equal(api.useBattleLuckyCard(1, 'ambush-test', 'forest-battle'), null);
assert.equal(forestDefender.terrainBonus, 0, 'Ambush Ward cancels the forest strength bonus');
assert.equal(api.getBattleCandidateData(forestBattle)[1].rawWeight, 1);
assert.equal(api.getBiome(2, 2), 'forest', 'Ambush Ward leaves forest concealment terrain unchanged');
assert(!state.luckyCards[0].some(card => card.id === 'ambush-test'));
battleHtml = elements.get('battle-lucky-cards').innerHTML;
assert.match(battleButton(battleHtml, 1, 'Ambush Ward'), / disabled/,
    'Used cards remain visible but disabled');

state.luckyCards[0].push({ id: 'inspiring-test', type: 'inspiring-speech' });
assert(api.getBattleLuckyCardOptions(forestBattle).some(option =>
    option.player === 1 && option.cardType === 'inspiring-speech'));
api.renderBattleLuckyCards(forestBattle, 'forest-battle');
assert.match(elements.get('battle-lucky-cards').innerHTML,
    /data-battle-card="inspiring-test".*Player 1: Use Inspiring Speech/);
const beforeMoralCasualtyOdds = api.getBattleCandidateData(forestBattle)[0].casualtyProbability;
elements.get('battle-lucky-cards').handlers.click({
    target: { closest() { return { disabled: false,
        dataset: { battlePlayer: '1', battleCard: 'inspiring-test', battleId: 'forest-battle' } }; } }
});
const inspiredData = api.getBattleCandidateData(forestBattle);
assert.equal(terrainAttacker.moralBonus, 0.1);
assert.equal(inspiredData[0].moralBonus, 0.1);
assert.equal(inspiredData[0].totalBonus, 0.1);
assert.equal(inspiredData[0].probability, 0.6, 'Moral adds 10 percentage points to battle odds');
assert.equal(inspiredData[0].casualtyProbability, beforeMoralCasualtyOdds,
    'Moral does not change casualty odds');
assert(!state.luckyCards[0].some(card => card.id === 'inspiring-test'));
assert.match(actions.at(-1), /gained \+10% moral/);
assert.match(battleButton(elements.get('battle-lucky-cards').innerHTML, 1, 'Inspiring Speech'), / disabled/);
state.luckyCards[0].push({ id: 'wrong-terrain', type: 'highground-ward' });
api.renderBattleLuckyCards(forestBattle, 'forest-battle', api.getBattleLuckyCardOptions(forestBattle), [1]);
battleHtml = elements.get('battle-lucky-cards').innerHTML;
assert.match(battleButton(battleHtml, 1, 'High Ground Ward'), / disabled/,
    'Owned cards that do not apply to the battle are disabled');
assert.doesNotMatch(battleHtml, /Player 2: Use/, 'A multiplayer player sees only their own hand');
api.renderBattleLuckyCards(null, null, []);
assert.equal(elements.get('battle-lucky-cards').innerHTML, '', 'Battle controls close after the roll');

state.biomes[2][2] = 'hill';
state.diplomacy.find(pair => pair.players.includes(1) && pair.players.includes(3)).status = 'allied';
const hillDefender = {
    ...forestDefender, terrainBonus: 0.25, members: [{ player: 2 }, { player: 4 }],
    contents: [
        api.createUnit(2, 'p', 'hill-defender-p2'),
        api.createUnit(4, 'p', 'hill-defender-p4')
    ]
};
const hillBattle = { ...forestBattle, candidates: [terrainAttacker, hillDefender] };
state.pendingBattle = { id: 'hill-battle', group: hillBattle, started: false };
state.luckyCards[0].push({ id: 'highground-test', type: 'highground-ward' });
assert.equal(api.useBattleLuckyCard(1, 'highground-test', 'hill-battle'), null);
assert.equal(hillDefender.terrainBonus, 0, 'High Ground Ward cancels the hill strength bonus');
state.luckyCards[3].push({ id: 'allied-inspiring', type: 'inspiring-speech' });
assert(api.getBattleLuckyCardOptions(hillBattle).some(option =>
    option.player === 4 && option.cardType === 'inspiring-speech'));
assert.equal(api.useBattleLuckyCard(4, 'allied-inspiring', 'hill-battle'), null);
assert.equal(hillDefender.moralBonus, 0.1, 'An allied participant buffs their shared battle side');
assert.ok(Math.abs(api.getBattleCandidateData(hillBattle)[1].totalBonus - 0.2) < 1e-10);
state.pendingBattle.started = true;
state.luckyCards[0].push({ id: 'late-highground', type: 'highground-ward' });
assert.match(api.useBattleLuckyCard(1, 'late-highground', 'hill-battle'), /no longer waiting/);
assert(state.luckyCards[0].some(card => card.id === 'late-highground'),
    'A card cannot be spent after the battle roll starts');

state.reset();
state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
state.round = 7;
state.objectives[1] = [
    { kind: 'richest', label: 'Richest secret', points: 3, completed: true },
    { kind: 'builder', points: 4, completed: false },
    { kind: 'army', label: '<Hidden army>', points: 6, completed: false }
];
state.builderProgress[1] = { castles: ['a', 'b'], resources: ['x'] };
state.missionBatches[1] = {
    missions: [
        { kind: 'stay-still', targetUnit: { name: '<Secret Queen>' }, streak: 2, required: 6, points: 3, status: 'active' },
        { kind: 'avoid-kill', targetUnit: { name: 'Secret King' }, points: 2, status: 'failed' }
    ],
    completedMissions: [{ kind: 'attack-player', points: 2, status: 'completed' }]
};
state.diplomacy.find(pair => pair.players.includes(0) && pair.players.includes(1)).status = 'allied';
state.luckyCards[0] = [
    { id: 'expose-test', type: 'expose-ambition' },
    { id: 'missions-test', type: 'steal-mission-plans' }
];
for (const type of ['expose-ambition', 'steal-mission-plans']) {
    assert(api.getLuckyCardTypes().includes(type), `${type} is available in online games`);
    const card = state.luckyCards[0].find(entry => entry.type === type);
    for (const target of [0, 1, 5, '2', null, 2.5]) {
        assert(api.useLuckyCard(1, card.id, target), `Invalid objective intel target ${target}`);
    }
    state.activePlayers[1] = false;
    assert(api.useLuckyCard(1, card.id, 2), 'Inactive targets are rejected');
    state.activePlayers[1] = true;
    state.eliminated[1] = true;
    assert(api.useLuckyCard(1, card.id, 2), 'Eliminated targets are rejected');
    state.eliminated[1] = false;
    state.phase = 'RESOLVING';
    assert(api.useLuckyCard(1, card.id, 2), 'Intel cards are unavailable during resolution');
    state.phase = 'PLANNING';
    state.multiplayer = true;
    assert(api.getLuckyCardTypes().includes(type), `${type} remains available online`);
    state.committed[0] = true;
    assert(api.useLuckyCard(1, card.id, 2), 'Committed players cannot reveal objectives');
    state.committed[0] = false;
    assert.equal(state.luckyCards[0].includes(card), true, 'Invalid uses retain the card');
}
assert.equal(state.objectiveIntel[0].length, 0, 'Invalid uses create no reports');
api.renderLuckyCards(1, true);
const intelTargetsHtml = panel.querySelector('.lucky-card-options').innerHTML;
assert.match(intelTargetsHtml, /data-lucky-select="expose-test"/);
assert.match(intelTargetsHtml, /data-lucky-select="missions-test"/);
math.random = () => 0.5;
assert.equal(api.useLuckyCard(1, 'expose-test', 2), null, 'Allies may be targeted');
assert.equal(state.objectiveIntel[0][0].objectives.length, 1, 'Exactly one main objective is revealed');
assert.equal(state.objectiveIntel[0][0].objectives[0].label,
    'Builder: upgrade Castles 2/3 and resources 1/3', 'Builder progress belongs to the target, not the viewer');
assert.equal(state.objectiveIntel[0][0].objectives[0].points, 4);
assert.equal(api.useLuckyCard(1, 'expose-test', 2), 'That Lucky Card is not in your hand.');
assert.equal(api.useLuckyCard(1, 'missions-test', 2), null);
assert.equal(state.objectiveIntel[0][1].objectives.length, 2, 'All current missions, including failed ones, are copied');
assert.equal(state.objectiveIntel[0][1].objectives[1].status, 'failed');
assert.deepEqual(Array.from(state.objectiveIntel, reports => reports.length), [2, ...Array(15).fill(0)]);
assert.doesNotMatch(actions.slice(-2).join(' '), /Builder|Secret|Richest|Hidden/,
    'Public logs do not reveal objective contents');
const savedIntel = JSON.stringify(state.objectiveIntel[0]);
state.builderProgress[1].castles.push('c');
state.missionBatches[1].missions[0].streak = 5;
state.missionBatches[1] = { missions: [], completedMissions: [] };
state.round = 20;
assert.equal(JSON.stringify(state.objectiveIntel[0]), savedIntel,
    'Reports never update when progress changes or missions refresh');
api.renderLuckyCards(1, true);
const intelHtml = panel.querySelector('.lucky-card-options').innerHTML;
assert.match(intelHtml, /Private objective reports/);
assert.match(intelHtml, /Round 7/);
assert.match(intelHtml, /&lt;Secret Queen&gt;/, 'Revealed labels are escaped');
assert.doesNotMatch(intelHtml, /Richest secret|Hidden army/, 'Unselected main objectives stay private');
elements.set('card-p2', element());
elements.set('card-p3', element());
api.renderPlayerIntel(1);
const targetIntel = elements.get('player-intel-p2');
const targetPopup = targetIntel.querySelector('.player-intel-popup');
assert.equal(targetIntel.querySelector('summary').style.color, api.PLAYERS[1].color,
    'The eye uses the target player color');
assert.match(targetIntel.querySelector('summary').attributes['aria-label'], /private intel/i);
assert.match(targetPopup.innerHTML, /Expose Ambition.*Round 7/);
assert.match(targetPopup.innerHTML, /Steal Mission Plans.*Round 7/);
assert.match(targetPopup.innerHTML, /&lt;Secret Queen&gt;/);
assert.match(targetPopup.innerHTML, /failed/);
assert.doesNotMatch(targetPopup.innerHTML, /Richest secret|Hidden army/);
api.renderPlayerIntel(2);
const otherIntel = elements.get('player-intel-p3');
assert.match(otherIntel.querySelector('.player-intel-popup').innerHTML, /No intel gathered yet/);
assert.equal(otherIntel.classList.contains('intel-align-right'), true,
    'Right-side cards align the popup toward the dashboard');
assert.doesNotMatch(otherIntel.querySelector('.player-intel-popup').innerHTML, /Secret Queen/,
    'Reports are filtered by target');
targetIntel.open = true;
state.turnIndex = 2;
api.renderPlayerIntel(1);
assert.equal(targetIntel.open, false, 'Changing viewer closes an open report');
assert.match(targetPopup.innerHTML, /No intel gathered yet/,
    'A different viewer cannot see another player’s reports');
api.renderPlayerIntel(2);
assert.equal(otherIntel.classList.contains('hidden'), true, 'The viewer has no eye on their own card');
assert.equal(otherIntel.querySelector('.player-intel-popup').innerHTML, '', 'Hidden intel is cleared');
state.turnIndex = 0;
state.activePlayers[1] = false;
api.renderPlayerIntel(1);
assert.equal(targetIntel.classList.contains('hidden'), true, 'Inactive player eyes are hidden');
assert.equal(targetPopup.innerHTML, '', 'Inactive panels clear private reports');
api.renderPlayerIntel(2);
assert.equal(otherIntel.classList.contains('intel-align-right'), false,
    'Popup alignment follows visible card positions');
state.activePlayers[1] = true;
api.renderPlayerIntel(1);
assert.match(targetPopup.innerHTML, /&lt;Secret Queen&gt;/, 'Reports reappear for their owner');
elements.set('resource-purchases-p2', element());
api.renderLuckyCards(2, true);
assert.doesNotMatch(elements.get('lucky-cards-p2').querySelector('.lucky-card-options').innerHTML,
    /Private objective reports/, 'The target does not see the viewer reports');
api.renderLuckyCards(1, false);
assert.equal(panel.querySelector('.lucky-card-options').innerHTML, '',
    'A hidden card panel clears private reports from the DOM');
for (const [type, target] of [['expose-ambition', 3], ['steal-mission-plans', 2]]) {
    state.luckyCards[0].push({ id: type, type });
    assert.match(api.useLuckyCard(1, type, target), /no .*objectives to reveal/);
    assert(state.luckyCards[0].some(card => card.id === type), 'Empty objective lists do not consume cards');
}
for (const [roll, expected] of [[0, 'Richest secret'], [0.999999, '<Hidden army>']]) {
    state.luckyCards[0].push({ id: 'random-intel', type: 'expose-ambition' });
    math.random = () => roll;
    assert.equal(api.useLuckyCard(1, 'random-intel', 2), null);
    assert.equal(state.objectiveIntel[0].at(-1).objectives[0].label, expected,
        'Random selection includes the first and last objectives, including completed objectives');
}
state.reset();
assert.deepEqual(Array.from(state.objectiveIntel, reports => reports.length), Array(16).fill(0),
    'New games clear all private reports');
assert(api.getLuckyCardTypes().includes('spy-plans'), 'Spyglass is available in every multiplayer match');
state.multiplayer = true;
state.phase = 'PLANNING';
state.round = 9;
state.committed = [false, false, false, false];
state.luckyCards[0].push({ id: 'spyglass-test', type: 'spy-plans' });
assert(api.getLuckyCardTypes().includes('spy-plans'), 'Spyglass is available online');
for (const target of [0, 1, 5, '2', null, 2.5]) {
    assert(api.useLuckyCard(1, 'spyglass-test', target), `Invalid Spyglass target ${target}`);
}
state.committed[1] = true;
assert.match(api.useLuckyCard(1, 'spyglass-test', 2), /already committed/);
state.committed[1] = false;
state.activePlayers[1] = false;
assert.match(api.useLuckyCard(1, 'spyglass-test', 2), /active, non-eliminated/);
state.activePlayers[1] = true;
state.eliminated[1] = true;
assert.match(api.useLuckyCard(1, 'spyglass-test', 2), /active, non-eliminated/);
state.eliminated[1] = false;
state.plans[1] = [{ pieceId: 'target-stack', from: [2, 2], to: [3, 3] }];
assert.equal(api.useLuckyCard(1, 'spyglass-test', 2), null);
assert.deepEqual(Array.from(state.planningIntel[0], entry => ({ ...entry })),
    [{ target: 2, round: 9 }], 'Spyglass grants live access to the chosen player’s current-round plan');
state.intelPlans = [{ target: 2, plan: state.plans[1], paths: [] }];
assert(api.getAllPlannedMoves().some(move => move.player === 2 &&
    move.from[0] === 2 && move.to[0] === 3), 'Revealed orders appear in planned moves as the chosen player');
assert.equal(state.luckyCards[0].some(card => card.id === 'spyglass-test'), false);
assert.match(actions.at(-1), /used Spyglass on Player 2/);
state.luckyCards[0].push({ id: 'offline-spyglass', type: 'spy-plans' });
assert.equal(api.useLuckyCard(1, 'offline-spyglass', 2), null);
assert(!state.luckyCards[0].some(card => card.id === 'offline-spyglass'),
    'Spyglass use is no longer gated by a local-play mode');
state.reset();
assert.deepEqual(Array.from(state.planningIntel, reports => reports.length), Array(16).fill(0),
    'New games clear live planning intelligence');
console.log('Lucky Card purchases, effects, duration, restrictions, and hand UI checks passed.');
