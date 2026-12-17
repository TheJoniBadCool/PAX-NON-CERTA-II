// Run with: node tests/diplomacy.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const elements = new Map();
let openMenus = [];
function element(id) {
    if (!elements.has(id)) {
        const classes = new Set(['hidden']);
        let html = '';
        elements.set(id, {
            get innerHTML() { return html; },
            set innerHTML(value) { html = value; this.htmlWrites++; },
            htmlWrites: 0, innerText: '', style: {}, handlers: {}, dataset: {},
            offsetWidth: 200, offsetHeight: 100,
            getBoundingClientRect() { return { left: 300, top: 300, bottom: 330, width: 30 }; },
            classList: {
                add(value) { classes.add(value); },
                remove(value) { classes.delete(value); },
                contains(value) { return classes.has(value); },
                toggle(value, enabled) { if (enabled) classes.add(value); else classes.delete(value); }
            },
            querySelector() { return element(`${id}-name`); },
            addEventListener(event, handler) { this.handlers[event] = handler; },
            setAttribute(name, value) { this[name] = value; }
        });
    }
    return elements.get(id);
}
const panels = [1, 2, 3, 4].map(id => element(`diplomacy-actions-p${id}`));
const allianceList = element('pending-alliance-list');
element('pending-trade-warning').classList.remove('hidden');
element('pending-alliance-warning').classList.remove('hidden');
let resolutions = 0;
const windowHandlers = new Map();
const context = vm.createContext({
    console, setTimeout() { return 1; }, clearTimeout() {},
    document: {
        getElementById: element,
        querySelectorAll: selector => selector === '.diplomacy-actions' ? panels :
            selector.includes('.resource-purchases[open]') ? openMenus.filter(menu => menu.open) : []
    },
    window: { innerWidth: 800, innerHeight: 600, addEventListener(type, handler, capture) {
        if (!windowHandlers.has(type)) windowHandlers.set(type, []);
        windowHandlers.get(type).push({ handler, capture });
    } },
    bindBoardInteractions() {}, saveCustomSetup() {}, renderBoard() {},
    initializeObjectives() {}, renderCaptureChoices() {}, renderStartingPositionSelection() {},
    initBoard() {}, Multiplayer: { isPendingCommit: () => false, refreshControls() {}, getBadge: () => ({}) }
});
['constants', 'models', 'game-state', 'capital-rules', 'planning-timer', 'diplomacy-rules', 'retreat-rules', 'prisoner-rules',
    'setup-utils', 'map-geometry', 'board-utils', 'resource-purchases', 'province-food', 'status-ui', 'path-planning', 'game'].forEach(name =>
    vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context));
context.finishResolution = () => { resolutions++; };
vm.runInContext("resolveAllMoves = () => { gameState.phase = 'RESOLVING'; finishResolution(); }; logAction = () => {};", context);
const api = vm.runInContext(`({
    state: gameState, getDiplomacyPair, getPendingAllianceRequests, applyDiplomacyAction,
    renderPlayerDiplomacy, startNewGame, applyResourceTradeAction, refreshResourceTotals, refreshResourceTradeRequest,
    positionResourceTradeRequest, updatePendingTradeWarning, updatePendingAllianceWarning
})`, context);
const state = api.state;
const closeMenusOnClick = windowHandlers.get('click').find(entry =>
    entry.handler.toString().includes('.resource-purchases[open]')).handler;
const closeMenusOnEscape = windowHandlers.get('keydown').find(entry =>
    entry.handler.toString().includes('.resource-purchases[open]')).handler;
const insideCart = {};
const cart = { open: true, contains: target => target === insideCart };
openMenus = [cart];
closeMenusOnClick({ target: insideCart });
assert(cart.open, 'Clicks inside the shopping cart keep it open');
closeMenusOnClick({ target: {} });
assert(!cart.open, 'Clicking outside closes the shopping cart');
cart.open = true;
closeMenusOnEscape({ key: 'Escape' });
assert(!cart.open, 'Escape closes the shopping cart');
openMenus = [];
context.Multiplayer.requestDiplomacy = (target, action) =>
    api.applyDiplomacyAction(state.turnIndex, target, action) === null;
context.Multiplayer.requestResourceTrade = async (target, action, terms, id) =>
    api.applyResourceTradeAction(state.turnIndex, target, action, terms, id) === null;
const pair = () => api.getDiplomacyPair(0, 1);
const act = (actor, target, action) => api.applyDiplomacyAction(actor, target, action);
const reset = () => {
    state.reset();
    state.multiplayer = true;
};
const click = (panel, target, action) => element(panel).handlers.click({
    target: { closest: selector => selector === 'button[data-diplomacy-action]'
        ? { dataset: { target: String(target), diplomacyAction: action } } : null }
});

assert.equal(state.diplomacy.length, 120);
assert(state.diplomacy.every(pair => pair.status === 'war' && pair.requestedBy === null));
assert.equal(pair(), api.getDiplomacyPair(1, 0), 'Relationships are symmetric');
assert.equal(api.getDiplomacyPair(0, 0), undefined);
for (const target of [0, -1, 4, '1', null, 1.5]) {
    assert(act(0, target, 'request'), 'Invalid targets must report errors');
}
state.activePlayers[1] = false;
assert(act(0, 1, 'request'), 'Unselected players cannot receive requests');
state.activePlayers[1] = true;
state.eliminated[1] = true;
assert(act(0, 1, 'request'), 'Eliminated players cannot receive requests');
reset();
for (const phase of ['STARTING_POSITION', 'TRANSITION', 'RESOLVING', 'GAME_OVER']) {
    state.phase = phase;
    assert(act(0, 1, 'request'), `Cannot initiate diplomacy in ${phase}`);
}
reset();
assert.equal(act(0, 1, 'request'), null);
assert.equal(pair().status, 'war', 'Requests do not immediately create alliances');
assert.equal(pair().requestedBy, 0);
assert.equal(pair().changedRound, 1);
assert.equal(api.getPendingAllianceRequests(1).length, 1);
assert.equal(api.getPendingAllianceRequests(0).length, 0);
assert(act(0, 1, 'accept'), 'Senders cannot accept their own request');
state.turnIndex = 1;
assert.equal(act(1, 0, 'accept'), null);
assert.equal(pair().status, 'allied');
assert.equal(pair().requestedBy, null);
assert(act(1, 0, 'decline'), 'Requests cannot be answered twice');
state.phase = 'PLANNING';
assert(act(1, 0, 'war'), 'Accepting an alliance locks it through this round');
state.round++;
assert.equal(act(1, 0, 'war'), null);
assert.equal(pair().status, 'war', 'War is immediate and symmetric');
assert(act(1, 0, 'request'), 'War declarations lock the pair through this round');
state.round++;
assert.equal(act(1, 0, 'request'), null);
state.turnIndex = 0;
assert(act(0, 1, 'request'), 'Declining also locks the pair through this round');
state.round++;
assert.equal(act(0, 1, 'request'), null, 'Declined requests can be retried next round');
assert.equal(api.getDiplomacyPair(0, 2).changedRound, 0, 'Pair actions do not affect third parties');

reset();
state.multiplayer = true;
state.committed[0] = true;
assert(act(0, 1, 'request'), 'Committed players must unlock to initiate diplomacy');
assert.equal(act(1, 0, 'request'), null, 'Guests can act while the host is committed');
state.phase = 'COMMITTED';
assert.equal(act(0, 1, 'accept'), null, 'Committed recipients may answer requests');
state.round++;
state.committed[0] = false;
assert.equal(act(0, 1, 'war'), null);
assert(act(1, 0, 'request'), 'Both parties share the same-round lock');
const before = JSON.stringify(state.diplomacy);
assert(act(0, 2, 'invalid'));
assert.equal(JSON.stringify(state.diplomacy), before, 'Rejected actions must not mutate state');

for (const multiplayer of [true]) {
    reset();
    state.multiplayer = multiplayer;
    const captive = (id, owner, originalPlayer) => ({
        id, type: 'n', player: owner, originalPlayer, prisonerOf: owner,
        experience: 3, armour: 2, routedStacks: 2, routedUntilRound: 8
    });
    const red = { id: 'red', player: 1, type: 'n', contents: [
        { id: 'red-soldier', type: 'p', player: 1 },
        captive('blue-captive', 1, 2), captive('green-captive', 1, 3)
    ] };
    const blue = { id: 'blue', player: 2, type: 'n', contents: [captive('red-captive', 2, 1)] };
    const green = { id: 'green', player: 3, type: 'n', contents: [captive('third-party', 3, 1)] };
    state.board = [[red, [blue, green]]];
    state.retreating[0] = [{
        player: 1, battleSquare: [0, 0], reentryRound: 2,
        contents: [captive('retreating-blue', 1, 2), { id: 'retreating-red', type: 'p', player: 1 }]
    }];
    state.plans[0] = [
        { prisonerAction: 'execute', unitId: 'blue-captive' },
        { isUnmerge: true, unitIds: ['blue-captive', 'red-soldier'] },
        { pieceId: 'red', contents: red.contents },
        { prisonerAction: 'release', unitId: 'green-captive' }
    ];
    state.plans[1] = [{ pieceId: 'blue', contents: blue.contents }];
    assert.equal(act(0, 1, 'request'), null);
    assert.equal(red.contents.length, 3, 'A request alone does not release prisoners');
    state.turnIndex = 1;
    state.phase = 'COMMITTED';
    state.committed[0] = state.committed[1] = true;
    assert.equal(act(1, 0, 'accept'), null);
    assert.deepEqual(Array.from(red.contents, unit => unit.id), ['red-soldier', 'green-captive']);
    assert.equal(state.board[0][1], green, 'An emptied captive stack is removed without removing its neighbor');
    assert.equal(state.plans[0].length, 2, 'Only conflicting prisoner actions and split orders are cancelled');
    assert.deepEqual(Array.from(state.plans[0][0].contents, unit => unit.id),
        ['red-soldier', 'green-captive'], 'Surviving movement plans no longer contain released prisoners');
    assert.equal(state.plans[1].length, 0, 'Moves for a prisoner-only stack are cancelled');
    assert.equal(state.retreating[0][0].contents[0].id, 'retreating-red');
    const freed = state.retreating.flat().filter(entry => entry.released);
    assert.equal(freed.length, 3, 'Both owners and prisoners held in retreat are released immediately');
    assert.deepEqual(Array.from(freed).flatMap(entry => Array.from(entry.contents, unit => unit.id)).sort(),
        ['blue-captive', 'red-captive', 'retreating-blue']);
    freed.forEach(entry => {
        assert.equal(entry.reentryRound, state.round + 3);
        entry.contents.forEach(unit => {
            assert.equal(unit.player, entry.player);
            assert.equal(unit.prisonerOf, undefined);
            assert.equal(unit.originalPlayer, undefined);
            assert.equal(unit.routedStacks, 0);
            assert.equal(unit.experience, 3);
            assert.equal(unit.armour, 2);
        });
    });
    assert(act(1, 0, 'accept'), 'Repeated acceptance cannot release the prisoners twice');
    assert.equal(state.retreating.flat().filter(entry => entry.released).length, 3);
}

reset();
api.renderPlayerDiplomacy(1);
assert.match(element('diplomacy-p2').innerHTML, /At war with/);
assert.match(element('diplomacy-p2').innerHTML,
    /At war with.*diplomacy-separator"[^>]*>\|<\/span>.*aria-label="No allies"><span class="diplomacy-icon diplomacy-handshake"[^>]*>🤝/,
    'The empty alliance indicator follows the war list');
assert.doesNotMatch(element('diplomacy-p2').innerHTML, /<button/, 'Status row contains only relationship indicators');
assert.match(element('diplomacy-actions-p2').innerHTML, /data-diplomacy-action="request"/);
assert.match(element('diplomacy-actions-p2').innerHTML,
    /data-diplomacy-action="request"[^>]*><span class="diplomacy-icon diplomacy-handshake"[^>]*>🤝/);
assert.match(element('diplomacy-actions-p2').innerHTML, /<details class="diplomacy-menu">/);
assert.match(element('diplomacy-actions-p2').innerHTML,
    /^<button[^>]*data-trade-action="propose"[^>]*title="Exchange resources with Blue"[^>]*aria-label="Exchange resources with Blue"[^>]*><span aria-hidden="true">⇄<\/span><\/button><details class="diplomacy-menu">/,
    'The accessible, icon-only exchange button precedes the diplomacy menu');
assert.doesNotMatch(element('diplomacy-actions-p2').innerHTML, /diplomacy-popup[^]*data-trade-action="propose"/);
assert.match(element('diplomacy-actions-p2').innerHTML, /data-diplomacy-action="war"[^>]* disabled>/,
    'Declare War is disabled when already at war');
assert.doesNotMatch(element('diplomacy-actions-p2').innerHTML, /data-diplomacy-action="request"[^>]* disabled>/);
assert.match(element('diplomacy-actions-p2').innerHTML, /Declare War/);
assert.match(element('diplomacy-actions-p2').innerHTML, /Request Allegiance/);
assert.equal((element('diplomacy-p2').innerHTML.match(/class="diplomacy-ball"/g) || []).length, 3);
click('diplomacy-actions-p2', 1, 'request');
assert.equal(pair().requestedBy, 0, 'Card button handlers initiate diplomacy');
element('btn-clear-plan').handlers.click();
assert.equal(pair().requestedBy, 0, 'Reset Plans must not cancel an alliance request');
assert.equal(pair().changedRound, 1, 'Reset Plans must not clear diplomacy locks');
api.renderPlayerDiplomacy(1);
assert.match(element('diplomacy-actions-p2').innerHTML, /Alliance request pending/);
assert.match(element('diplomacy-actions-p2').innerHTML,
    /^<button[^>]*data-trade-action="propose"[^>]*>[^]*<\/button><span class="diplomacy-pending"/,
    'Exchange remains available to the left of a pending alliance');
state.turnIndex = 1;
api.renderPlayerDiplomacy(0);
const incomingActions = element('diplomacy-actions-p1');
assert.match(incomingActions.innerHTML, /<details class="diplomacy-menu"><summary class="diplomacy-button diplomacy-request-incoming"[^>]*aria-label="Alliance request from Red"/);
assert.match(incomingActions.innerHTML, /requests an alliance\./);
assert.match(incomingActions.innerHTML, /data-diplomacy-action="accept"[^>]*>Accept<\/button>/);
assert.match(incomingActions.innerHTML, /data-diplomacy-action="decline"[^>]*>Decline<\/button>/);
assert.doesNotMatch(incomingActions.innerHTML, /Alliance request!/);
const writes = incomingActions.htmlWrites;
api.renderPlayerDiplomacy(0);
assert.equal(incomingActions.htmlWrites, writes, 'Unchanged renders preserve the open request popup');
state.phase = 'COMMITTED';
state.committed[1] = true;
api.renderPlayerDiplomacy(0);
assert.match(element('diplomacy-actions-p1').innerHTML, /data-trade-action="propose"[^>]* disabled>/,
    'Committed players cannot propose exchanges');
assert.match(incomingActions.innerHTML, /data-diplomacy-action="accept"[^>]*>Accept<\/button>/,
    'Committed players can answer alliance requests');
api.updatePendingAllianceWarning();
assert(!element('pending-alliance-warning').classList.contains('hidden'));
assert.equal(element('pending-alliance-summary').textContent, '⚠ 1 alliance request to answer');
assert.match(allianceList.innerHTML, /data-diplomacy-action="accept"/);
assert.match(allianceList.innerHTML, /data-diplomacy-action="decline"/);
allianceList.handlers.click({
    target: { closest: selector => selector === 'button[data-diplomacy-action]'
        ? { dataset: { target: '0', diplomacyAction: 'accept' }, disabled: false } : null }
});
assert.equal(pair().status, 'allied', 'Requests can be accepted from the alliance panel');
assert.equal(pair().requestedBy, null);
api.updatePendingAllianceWarning();
assert(!element('pending-alliance-warning').classList.contains('hidden'));
assert.equal(element('pending-alliance-summary').textContent, 'No alliance requests');
assert.equal(allianceList.innerHTML, '');
state.eliminated[0] = true;
api.renderPlayerDiplomacy(0);
assert.equal(element('diplomacy-p1').innerHTML, '');
assert.equal(element('diplomacy-actions-p1').innerHTML, '');

for (const action of ['accept', 'decline']) {
    reset();
    assert.equal(act(0, 1, 'request'), null);
    state.turnIndex = 1;
    state.phase = 'COMMITTED';
    state.committed[1] = true;
    api.renderPlayerDiplomacy(0);
    click('diplomacy-actions-p1', 0, action);
    assert.equal(pair().requestedBy, null, `${action} from the card resolves the request`);
    assert.equal(pair().status, action === 'accept' ? 'allied' : 'war');
    api.renderPlayerDiplomacy(0);
    assert.doesNotMatch(incomingActions.innerHTML, /diplomacy-request-incoming|data-diplomacy-action="accept"|data-diplomacy-action="decline"/);
}

reset();
pair().status = 'allied';
api.renderPlayerDiplomacy(1);
assert.match(element('diplomacy-actions-p2').innerHTML,
    /data-diplomacy-action="war"[^>]*><span class="diplomacy-icon"[^>]*>⚔️/);
assert.match(element('diplomacy-actions-p2').innerHTML, /data-diplomacy-action="request"[^>]* disabled>/,
    'Request Allegiance is disabled when already allied');
assert.doesNotMatch(element('diplomacy-actions-p2').innerHTML, /data-diplomacy-action="war"[^>]* disabled>/);
assert.match(element('diplomacy-p2').innerHTML, /diplomacy-separator"[^>]*>\|<\/span>/,
    'Mixed alliance and war lists have a visible separator');
assert.match(element('diplomacy-p2').innerHTML, /diplomacy-icon diplomacy-handshake/,
    'Alliance indicators also use gray handshakes');
assert.match(element('diplomacy-p2').innerHTML, /At war with.*diplomacy-separator.*Allied with/,
    'War and alliance groups retain their order when both have players');
assert.match(fs.readFileSync('styles.css', 'utf8'), /\.diplomacy-handshake\s*\{\s*filter:\s*grayscale\(1\)/);
pair().changedRound = state.round;
api.renderPlayerDiplomacy(1);
for (const action of ['war', 'request']) {
    assert.match(element('diplomacy-actions-p2').innerHTML,
        new RegExp(`data-diplomacy-action="${action}"[^>]* disabled>`), 'Round locks disable both popup options');
}
assert.doesNotMatch(element('diplomacy-actions-p2').innerHTML, /data-trade-action="propose"[^>]* disabled>/,
    'Diplomacy round locks do not disable exchanges');

reset();
[0, 2, 3].forEach(other => { api.getDiplomacyPair(1, other).status = 'allied'; });
api.renderPlayerDiplomacy(1);
assert.match(element('diplomacy-p2').innerHTML, /aria-label="Allied with".*diplomacy-handshake/);
assert.doesNotMatch(element('diplomacy-p2').innerHTML, /diplomacy-separator|At war with/,
    'An empty war group does not leave a separator');
state.activePlayers = [false, true, false, false];
api.renderPlayerDiplomacy(1);
assert.match(element('diplomacy-p2').innerHTML, /aria-label="No allies".*diplomacy-handshake/,
    'The handshake remains visible without active opponents');
assert.doesNotMatch(element('diplomacy-p2').innerHTML, /diplomacy-separator|diplomacy-ball/);

const html = fs.readFileSync('PaxNonCerta.html', 'utf8');
for (const id of [1, 2, 3, 4]) {
    assert.match(html, new RegExp(`class="player-card-heading"><span class="player-name">[^<]*</span><span class="player-actions">[^]*?<span id="diplomacy-actions-p${id}"`),
        'Each diplomacy action sits beside the player name');
}
const tradeClick = (panel, target, action, id = state.resourceTrades[0]?.id) =>
    element(panel).handlers.click({
        target: { closest: selector => selector === 'button[data-trade-action]'
            ? { dataset: { target: String(target), tradeAction: action, tradeId: String(id) },
                getBoundingClientRect: () => ({ left: 300, top: 300, bottom: 330, width: 30 }) } : null }
    });
reset();
state.board = Array.from({ length: 16 }, () => Array(16).fill(null));
[1, 2, 3, 4].forEach(player => { state.board[0][player - 1] = {
    id: `army-${player}`, player, type: 'r', contents: [{
        id: `castle-${player}`, player, type: 'r',
        resourceStockpile: { gold: 10, wood: 10, food: 10, metal: 10, stone: 10, horse: 10 }
    }]
}; });
state.capitalTowerIds = [1, 2, 3, 4].map(player => `castle-${player}`);
api.refreshResourceTotals();
api.renderPlayerDiplomacy(1);
assert.match(element('diplomacy-actions-p2').innerHTML, /data-trade-action="propose"/);
tradeClick('diplomacy-actions-p2', 1, 'propose');
assert(!element('resource-trade-modal').classList.contains('hidden'));
assert.equal(element('resource-trade-form').style.top, '334px', 'The proposal opens below the exchange button');
const dismissTrade = windowHandlers.get('click').find(entry =>
    entry.capture && entry.handler.toString().includes('tradeProposalModal')).handler;
dismissTrade({ target: { closest: () => ({}) } });
assert(!element('resource-trade-modal').classList.contains('hidden'), 'Clicks inside the form keep it open');
dismissTrade({ target: { closest: () => null } });
assert(element('resource-trade-modal').classList.contains('hidden'), 'Clicking outside dismisses the proposal');
tradeClick('diplomacy-actions-p2', 1, 'propose');
assert.match(element('resource-trade-amounts').innerHTML, /name="give-stone"/);
assert.match(element('resource-trade-amounts').innerHTML, /name="receive-gold"/);
const form = element('resource-trade-form');
form.elements = { namedItem: name => ({ valueAsNumber: name === 'give-gold' ? 4 : name === 'receive-wood' ? 3 : 0 }) };
async function finishResourceTradeChecks() {
    await form.handlers.submit({ preventDefault() {}, currentTarget: form });
    assert.equal(state.resourceTrades.length, 1, 'The form sends the selected amounts');
    assert.equal(state.resourceTrades[0].give.gold, 4);
    assert.equal(state.resourceTrades[0].receive.wood, 3);
    assert(element('resource-trade-modal').classList.contains('hidden'));
    api.renderPlayerDiplomacy(1);
    assert.match(element('diplomacy-actions-p2').innerHTML, /data-trade-action="view"/);
    assert.doesNotMatch(element('diplomacy-actions-p2').innerHTML, /Cancel exchange|You give/,
        'Pending exchange details do not expand the player card');
    tradeClick('diplomacy-actions-p2', 1, 'view');
    const requestModal = element('resource-trade-request-modal');
    const requestContent = element('resource-trade-request-content');
    assert(!requestModal.classList.contains('hidden'));
    dismissTrade({ target: { closest: () => null } });
    assert(requestModal.classList.contains('hidden'), 'Clicking outside dismisses the request without changing it');
    assert.equal(state.resourceTrades.length, 1);
    tradeClick('diplomacy-actions-p2', 1, 'view');
    const escapeTrade = windowHandlers.get('keydown').at(-1).handler;
    escapeTrade({ key: 'Escape' });
    assert(requestModal.classList.contains('hidden'), 'Escape dismisses the exchange');
    tradeClick('diplomacy-actions-p2', 1, 'view');
    const requestCard = element('resource-trade-request-card');
    assert.equal(requestCard.style.left, '215px');
    assert.equal(requestCard.style.top, '334px', 'The popup opens below the clicked trade button');
    api.positionResourceTradeRequest({
        getBoundingClientRect: () => ({ left: 790, top: 10, bottom: 40, width: 20 })
    });
    assert.equal(requestCard.style.left, '592px', 'The popup stays inside the right edge');
    assert.equal(requestCard.style.top, '44px', 'The popup opens below when there is space');
    api.positionResourceTradeRequest({
        getBoundingClientRect: () => ({ left: -20, top: 500, bottom: 530, width: 20 })
    });
    assert.equal(requestCard.style.left, '8px', 'The popup stays inside the left edge');
    assert.equal(requestCard.style.top, '534px', 'The popup remains below near the bottom');
    assert.equal(requestCard.style.maxHeight, '58px');
    requestCard.offsetHeight = 1000;
    api.positionResourceTradeRequest({
        getBoundingClientRect: () => ({ left: 300, top: 250, bottom: 280, width: 30 })
    });
    assert.equal(requestCard.style.top, '284px');
    assert.equal(requestCard.style.maxHeight, '308px', 'Oversized exchanges scroll in the space below');
    requestCard.offsetHeight = 100;
    assert.match(requestContent.innerHTML, /You give:.*4.*you give|You give:.*4.*they give/i);
    assert.match(requestContent.innerHTML, /Cancel exchange/);
    assert.doesNotMatch(requestContent.innerHTML, /Accept exchange/);
    state.committed[0] = true;
    api.refreshResourceTradeRequest();
    assert.match(requestContent.innerHTML, /data-trade-action="cancel"[^>]* disabled>/,
        'Committed senders can view, but not cancel, pending exchanges');
    state.committed[0] = false;
    element('btn-close-resource-trade-request').handlers.click();
    assert(requestModal.classList.contains('hidden'));
    state.turnIndex = 1;
    state.phase = 'COMMITTED';
    state.committed[1] = true;
    api.updatePendingTradeWarning();
    const warning = element('pending-trade-warning');
    const warningSummary = element('pending-trade-summary');
    const tradeList = element('pending-trade-list');
    assert(!warning.classList.contains('hidden'));
    assert.equal(warningSummary.textContent, '⚠ 1 trade request to answer');
    assert.match(tradeList.innerHTML, /You receive: 4 Gold/);
    assert.match(tradeList.innerHTML, /You give: 3 Wood/);
    assert.match(tradeList.innerHTML, /aria-label="You receive: 4 Gold"><span class="pending-trade-arrow pending-trade-arrow-receive" aria-hidden="true">↑<\/span>/);
    assert.match(tradeList.innerHTML, /aria-label="You give: 3 Wood"><span class="pending-trade-arrow pending-trade-arrow-give" aria-hidden="true">↓<\/span>/);
    assert(tradeList.innerHTML.indexOf('pending-trade-arrow-give') < tradeList.innerHTML.indexOf('pending-trade-arrow-receive'),
        'You give appears to the left of you receive');
    assert.match(tradeList.innerHTML, /class="diplomacy-ball"[^>]*><\/span><span class="pending-trade-separator" aria-hidden="true">\|<\/span>/,
        'Trade rows separate the player circle from the trade icons');
    assert.match(tradeList.innerHTML, /data-trade-action="accept"[^>]*>✓/);
    assert.match(tradeList.innerHTML, /data-trade-action="decline"[^>]*>✕/);
    api.renderPlayerDiplomacy(0);
    const incomingActions = element('diplomacy-actions-p1').innerHTML;
    assert.match(incomingActions, /resource-trade-incoming/);
    assert.match(incomingActions, /data-trade-action="view"/);
    assert.doesNotMatch(incomingActions, /Accept exchange|Decline exchange|They give/,
        'Incoming exchange details do not expand the player card');
    tradeClick('diplomacy-actions-p1', 0, 'view');
    assert(!requestModal.classList.contains('hidden'));
    assert.match(requestContent.innerHTML, /They give:.*4.*you give/i);
    assert.match(requestContent.innerHTML, /data-trade-action="accept"[^>]*>/);
    assert.match(requestContent.innerHTML, /data-trade-action="decline"[^>]*>/);
    const tradeId = state.resourceTrades[0].id;
    const reply = action => requestContent.handlers.click({
        target: { closest: () => ({ dataset: { target: '0', tradeAction: action, tradeId: String(tradeId) } }) }
    });
    const requestTrade = context.Multiplayer.requestResourceTrade;
    context.Multiplayer.requestResourceTrade = async () => false;
    await reply('accept');
    assert(!requestModal.classList.contains('hidden'), 'A failed reply leaves the proposal open');
    context.Multiplayer.requestResourceTrade = requestTrade;
    await reply('decline');
    assert(requestModal.classList.contains('hidden'));
    assert.equal(state.resourceTrades.length, 0, 'Committed recipients can decline from the popup');
    api.updatePendingTradeWarning();
    assert(!warning.classList.contains('hidden'), 'The panel remains visible when all requests are answered');
    assert.equal(warningSummary.textContent, 'No trade requests');
    assert.equal(tradeList.innerHTML, '');
    state.turnIndex = 0;
    state.phase = 'PLANNING';
    assert.equal(api.applyResourceTradeAction(0, 1, 'propose',
        { give: { gold: 4 }, receive: { wood: 3 } }), null);
    state.turnIndex = 1;
    state.phase = 'COMMITTED';
    tradeClick('diplomacy-actions-p1', 0, 'view');
    const acceptId = state.resourceTrades[0].id;
    await requestContent.handlers.click({
        target: { closest: () => ({ dataset: { target: '0', tradeAction: 'accept', tradeId: String(acceptId) } }) }
    });
    assert.equal(state.resourceTrades.length, 0, 'Committed recipients can accept from the popup');
    assert.equal(state.resources[0].gold, 6);
    assert.equal(state.resources[1].gold, 14);
    state.turnIndex = 0;
    state.phase = 'PLANNING';
    assert.equal(api.applyResourceTradeAction(0, 1, 'propose',
        { give: { gold: 1 }, receive: {} }), null);
    state.turnIndex = 1;
    state.phase = 'COMMITTED';
    const listTradeId = state.resourceTrades[0].id;
    await tradeList.handlers.click({
        target: { closest: () => ({ dataset: { target: '0', tradeAction: 'accept', tradeId: String(listTradeId) } }) }
    });
    assert.equal(state.resourceTrades.length, 0, 'Committed recipients can accept from the list');
    assert.equal(state.resources[1].gold, 15);
    state.turnIndex = 0;
    state.phase = 'PLANNING';
    assert.equal(api.applyResourceTradeAction(0, 1, 'propose',
        { give: { gold: 1 }, receive: {} }), null);
    tradeClick('diplomacy-actions-p2', 1, 'view');
    const cancelId = state.resourceTrades[0].id;
    await requestContent.handlers.click({
        target: { closest: () => ({ dataset: { target: '1', tradeAction: 'cancel', tradeId: String(cancelId) } }) }
    });
    assert.equal(state.resourceTrades.length, 0, 'Senders can cancel from the popup');
    state.resourceTrades = [
        { id: 8, from: 1, to: 0, give: { gold: 2 }, receive: {} },
        { id: 9, from: 2, to: 0, give: {}, receive: { wood: 1 } },
        { id: 10, from: 0, to: 3, give: {}, receive: {} }
    ];
    api.updatePendingTradeWarning();
    assert.equal(warningSummary.textContent, '⚠ 2 trade requests to answer');
    assert.equal((tradeList.innerHTML.match(/class="pending-trade-row"/g) || []).length, 2);
    assert.match(tradeList.innerHTML, /You receive: nothing/);
    assert.match(tradeList.innerHTML, /You give: nothing/);
    await tradeList.handlers.click({
        target: { closest: () => ({ dataset: { target: '1', tradeAction: 'decline', tradeId: '8' } }) }
    });
    api.updatePendingTradeWarning();
    assert.equal(warningSummary.textContent, '⚠ 1 trade request to answer');
    assert.match(tradeList.innerHTML, /data-trade-id="9"/);
    assert.doesNotMatch(tradeList.innerHTML, /data-trade-id="8"/);
    state.phase = 'RESOLVING';
    api.updatePendingTradeWarning();
    assert(!warning.classList.contains('hidden'));
    assert.equal(warningSummary.textContent, 'No trade requests');
    assert.equal(tradeList.innerHTML, '');
    state.turnIndex = 1;
    state.phase = 'COMMITTED';
    state.resourceTrades = [{ id: 99, from: 0, to: 1 }];
    requestModal.dataset.tradeId = '99';
    requestModal.dataset.viewer = '1';
    requestModal.classList.remove('hidden');
    state.resourceTrades = [];
    api.refreshResourceTradeRequest();
    assert(requestModal.classList.contains('hidden'), 'Stale proposals close the popup');
    state.resourceTrades = [{ id: 99, from: 0, to: 1 }];
    vm.runInContext('updatePlayerCards = () => {};', context);
    api.startNewGame([true, true, true, true]);
    assert.equal(state.resourceTrades.length, 0, 'A new game clears exchange proposals');
    assert.equal(state.nextResourceTradeId, 1);
    console.log('Multiplayer diplomacy state, UI, and resource exchange checks passed.');
}
finishResourceTradeChecks().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
