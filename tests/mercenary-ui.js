// Run with: node tests/mercenary-ui.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const css = fs.readFileSync('styles.css', 'utf8');
const boardBadgeStyle = css.match(/\.territory-board \.mercenary-board-badge\s*\{([^}]*)\}/);
assert(boardBadgeStyle, 'The map has a dedicated mercenary badge style');
for (const dimension of ['width', 'height']) {
    assert.match(boardBadgeStyle[1], new RegExp(`${dimension}:\\s*calc\\(var\\(--unit-font\\) \\* \\.24\\)`),
        `Mercenary badge ${dimension} scales with the map unit`);
}
assert.match(boardBadgeStyle[1], /box-sizing:\s*border-box/);
assert.match(boardBadgeStyle[1], /border-width:\s*calc\(var\(--unit-font\) \* \.02\)/);
assert.match(boardBadgeStyle[1], /font-size:\s*calc\(var\(--unit-font\) \* \.16\)/);
const elements = new Map();
const handlers = new Map();
const timers = new Map();
let sequence = 0;
let now = 100000;
let request;
const document = {
    activeElement: null,
    getElementById: id => elements.get(id) || null,
    createElement: () => element(),
    body: { appendChild(child) { child.parentElement = this; } }
};
function element() {
    const classes = new Set();
    const node = {
        dataset: {}, style: {}, disabled: false, children: [], html: '',
        classList: {
            add: value => classes.add(value),
            remove: (...values) => values.forEach(value => classes.delete(value)),
            contains: value => classes.has(value),
            toggle: (value, enabled) => enabled ? classes.add(value) : classes.delete(value)
        },
        set id(value) { this.identifier = value; elements.set(value, this); },
        get id() { return this.identifier; },
        set innerHTML(value) {
            this.html = value;
            if (value.includes('id="mercenary-help"')) {
                const help = element();
                help.id = 'mercenary-help';
                help.classList.toggle('hidden', /id="mercenary-help" class="[^"]*\bhidden\b/.test(value));
            }
            this.children = [...value.matchAll(/<button\b([^>]*)>/g)].map(([, attributes]) => {
                const button = element();
                for (const [, name, value] of attributes.matchAll(/data-([\w-]+)(?:="([^"]*)")?/g)) {
                    button.dataset[name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = value || '';
                }
                button.disabled = /\sdisabled\b/.test(attributes);
                return button;
            });
        },
        get innerHTML() { return this.html; },
        before(child) { this.insertedBefore = child; },
        appendChild(child) { child.parentElement = this; },
        closest() { return this.card || null; },
        setAttribute(name, value) { this[name] = value; },
        focus() { document.activeElement = this; },
        scrollIntoView(options) { this.scrolledIntoView = options; },
        querySelectorAll(selector) {
            if (selector === '[data-mercenary-action]') {
                return this.children.filter(button => button.dataset.mercenaryAction);
            }
            return selector === '.territory-army' ? this.armies || [] : [];
        },
        querySelector(selector) {
            if (selector === '[data-mercenary-countdown]') return this.countdown ||= element();
            if (selector === '.mercenary-panel') return this.panel ||= element();
            return null;
        }
    };
    return node;
}
const boardHandlers = new Map();
const boardEl = {
    children: [],
    addEventListener(type, callback, capture = false) {
        if (!boardHandlers.has(type)) boardHandlers.set(type, []);
        boardHandlers.get(type).push({ callback, capture });
    }
};
const context = vm.createContext({
    console, document, boardEl, Date: { now: () => now },
    window: { addEventListener(type, callback, capture = false) {
        if (!handlers.has(type)) handlers.set(type, []);
        handlers.get(type).push({ callback, capture });
    } },
    setTimeout(callback) {
        const id = ++sequence;
        timers.set(id, () => { timers.delete(id); callback(); });
        return id;
    },
    clearTimeout(id) { timers.delete(id); },
    PlanningTimer: { expired: () => false },
    Multiplayer: { requestMercenaryAction(...args) { request = args; } },
    getSiegeAtSquare: () => null, logAction() {}
});
['constants', 'models', 'game-state', 'setup-utils', 'map-geometry', 'board-utils', 'resource-purchases',
    'mercenaries', 'mercenary-ui'].forEach(name =>
    vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context));
const api = vm.runInContext(`const gameState = new GameState(); ({
    state: gameState, renderMercenaryButton, renderMercenaryPanel, refreshMercenaryBoardTargets,
    startMercenaryPurchase, applyMercenaryAuctionAction
})`, context);
const state = api.state;
const lucky = element();
lucky.id = 'lucky-cards-p1';
api.renderMercenaryButton(1, false);
assert.equal(elements.get('mercenaries-p1'), undefined, 'Mercenary controls require an active multiplayer match');
state.multiplayer = true;
state.board = [[
    { id: 'target', player: 1, type: 'p', contents: [{ id: 'pawn', player: 1, type: 'p' }] },
    { id: 'other-target', player: 2, type: 'p', contents: [{ id: 'other-pawn', player: 2, type: 'p' }] }
]];
state.resources = Array.from({ length: 4 }, () => ({ gold: 100, food: 100, metal: 100, horse: 100 }));
api.renderMercenaryButton(1, true);
const shop = elements.get('mercenaries-p1');
shop.card = null;
assert.equal(lucky.insertedBefore, shop, 'The mercenary icon sits immediately beside Lucky Cards');
assert.match(shop.innerHTML, /<svg/);
assert(!shop.classList.contains('mercenaries-available'));
state.round = 3;
api.renderMercenaryButton(1, true);
assert(shop.classList.contains('mercenaries-available'));
for (const resource of ['gold']) {
    state.resources[0][resource] = 0;
    api.renderMercenaryButton(1, true);
    assert(!shop.classList.contains('mercenaries-available'), `No highlight without enough ${resource}`);
    state.resources[0][resource] = 100;
}
for (const resource of ['food', 'metal', 'horse']) {
    state.resources[0][resource] = 0;
    api.renderMercenaryButton(1, true);
    assert(shop.classList.contains('mercenaries-available'),
        `Mercenary availability does not require ${resource}`);
    state.resources[0][resource] = 100;
}
api.renderMercenaryButton(1, true);
assert(shop.classList.contains('mercenaries-available'), 'Highlight returns when the company is affordable');
state.round = 12;
state.resources[0].horse = 0;
api.renderMercenaryButton(1, true);
assert(shop.classList.contains('mercenaries-available'), 'Horse companies do not require Horse resources');
state.resources[0].horse = 100;
api.renderMercenaryButton(1, true);
assert(shop.classList.contains('mercenaries-available'));
state.round = 4;
api.renderMercenaryButton(1, true);
assert(!shop.classList.contains('mercenaries-available'), 'Resources alone do not highlight unavailable companies');
state.round = 3;
state.committed[0] = true;
api.renderMercenaryButton(1, true);
assert(!shop.classList.contains('mercenaries-available'), 'Committed plans are not highlighted');
state.committed[0] = false;
const click = target => handlers.get('click').find(handler => !handler.capture).callback({ target });
click({ closest: selector => selector === '[data-mercenary-open]' ? shop : null });
const overlay = elements.get('mercenary-overlay');
let controls = () => overlay.querySelectorAll('[data-mercenary-action]');
assert.equal(controls().length, 4);
assert.equal(controls().filter(button => !button.disabled).length, 1);
assert.equal(overlay.parentElement, document.body, 'The shop remains available when controls are docked outside the player card');
assert(overlay.classList.contains('mercenary-shop-overlay'));
assert.match(overlay.innerHTML, /aria-modal="false"/);
click({ closest: selector => selector === '.mercenary-panel' ? {} : null });
assert(!overlay.classList.contains('hidden'), 'Clicks inside the shop keep it open');
click({ closest: () => null });
assert(overlay.classList.contains('hidden'), 'Clicking outside closes the shop');
click({ closest: selector => selector === '[data-mercenary-open]' ? shop : null });
handlers.get('keydown').find(handler => !handler.capture).callback({ key: 'Escape' });
assert(overlay.classList.contains('hidden'), 'Escape closes the shop');
assert.equal(document.activeElement, shop, 'Escape restores focus to the shop button');
click({ closest: selector => selector === '[data-mercenary-open]' ? shop : null });
assert.match(overlay.innerHTML, /Available in: 3/);
assert.match(overlay.innerHTML, /aria-label="Hire Mercenary Company A - Sword Pawn"/);
assert.match(overlay.innerHTML, /aria-label="Hire Mercenary Company B - Spear Pawn"/);
assert.match(overlay.innerHTML, /aria-label="Hire Mercenary Company C - Archer Pawn"/);
assert.match(overlay.innerHTML, /aria-label="Hire Mercenary Company D - Horse"/);
assert.equal((overlay.innerHTML.match(/class="mercenary-hire-icon"/g) || []).length, 4);
assert.equal((overlay.innerHTML.match(/class="mercenary-coin"/g) || []).length, 4);
assert.match(overlay.innerHTML, /aria-label="6 Gold"/);
assert(elements.get('mercenary-help').classList.contains('hidden'), 'Rules start collapsed');
state.resources[0].gold = 1;
api.renderMercenaryPanel();
assert.match(overlay.innerHTML, /class="mercenary-resource-requirement insufficient"[^>]*>🪙1\/6/);
state.resources[0].gold = 6;
api.renderMercenaryPanel();
assert.match(overlay.innerHTML, /class="mercenary-resource-requirement sufficient"[^>]*>🪙6\/6/);
state.resources[0].gold = 7;
api.renderMercenaryPanel();
assert.match(overlay.innerHTML, /class="mercenary-resource-requirement sufficient"[^>]*>🪙7\/6/);
state.resources[0].gold = 100;
const helpToggle = overlay.children.find(button => 'mercenaryHelp' in button.dataset);
click({ closest: selector => selector === '[data-mercenary-help]' ? helpToggle : null });
assert.equal(helpToggle['aria-expanded'], 'true');
assert(!elements.get('mercenary-help').classList.contains('hidden'));
click({ closest: selector => selector === '[data-mercenary-help]' ? helpToggle : null });
assert(elements.get('mercenary-help').classList.contains('hidden'));
const companyA = controls()[0];
companyA.focus();
api.renderMercenaryPanel();
assert.equal(document.activeElement.dataset.company, 'A', 'Refresh preserves the focused company');
for (const resource of ['gold']) {
    state.round = 6;
    state.resources[0][resource] = 0;
    api.renderMercenaryPanel();
    assert(controls()[1].disabled, `Company B is disabled without enough ${resource}`);
    state.resources[0][resource] = 100;
}
for (const resource of ['food', 'metal', 'horse']) {
    state.round = 6;
    state.resources[0][resource] = 0;
    api.renderMercenaryPanel();
    assert(!controls()[1].disabled, `Company B does not require ${resource}`);
    state.resources[0][resource] = 100;
}
api.renderMercenaryPanel();
assert(!controls()[1].disabled, 'An available, affordable company is enabled');
state.round = 12;
state.resources[0].horse = 0;
api.renderMercenaryPanel();
assert(!controls()[3].disabled, 'Company D does not require Horse resources');
state.resources[0].horse = 100;
state.round = 4;
api.renderMercenaryButton(1, true);
api.renderMercenaryPanel();
assert(!shop.classList.contains('mercenaries-available'), 'No highlight between scheduled purchase turns');
assert(controls().every(button => button.disabled));
assert.match(overlay.innerHTML, /Available in: 11/);
state.round = 12;
state.mercenaryContracts = [{ companyId: 'A', player: 2, expiresRound: 20 }];
api.renderMercenaryPanel();
assert(controls()[0].disabled);
assert.match(overlay.innerHTML, /Available in: 15/);
assert.match(overlay.innerHTML, /style="background:[^"]+" role="img" aria-label="Hired by Blue"/);
assert.doesNotMatch(overlay.innerHTML, /In use/);
assert.equal(controls().filter(button => !button.disabled).length, 1);
assert.equal(controls().find(button => !button.disabled).dataset.company, 'D');
state.round = 15;
api.renderMercenaryPanel();
assert(controls().every(button => button.disabled), 'An in-use company cannot be hired on its scheduled turn');
state.mercenaryContracts = [];
api.startMercenaryPurchase(1, 'A', now);
state.turnIndex = 1;
Object.assign(overlay.style, { left: '12px', top: '34px', maxHeight: '200px' });
api.renderMercenaryPanel();
assert.match(overlay.innerHTML, /Mercenary Company A - Auction/);
assert.match(overlay.innerHTML, /Started by.*Red/);
assert.equal(overlay.parentElement, document.body, 'Mandatory auctions retain their overlay');
assert(!overlay.classList.contains('mercenary-shop-overlay'));
assert(overlay.classList.contains('mercenary-auction-overlay'), 'Invitations use the centered auction layout');
handlers.get('keydown').find(handler => !handler.capture).callback({ key: 'Escape' });
assert(!overlay.classList.contains('hidden'), 'Mandatory auctions cannot be dismissed with Escape');
assert.equal(overlay.style.left, '');
assert.equal(overlay.style.top, '');
assert.equal(overlay.style.maxHeight, '');
assert.match(overlay.innerHTML, /aria-modal="true"/);
assert.match(overlay.innerHTML, /aria-label="Enter Auction" title="Enter Auction"[^>]*>.*<span>Enter Auction<\/span>/);
assert.match(overlay.innerHTML, /aria-label="Leave Auction" title="Leave Auction"[^>]*>.*<span>Leave Auction<\/span>/);
assert.match(overlay.innerHTML, /<svg viewBox="0 0 24 24" aria-hidden="true">/);
assert.deepEqual(controls().map(button => button.dataset.mercenaryAction), ['accept', 'decline']);
click({ closest: selector => selector === '[data-mercenary-action]' ? controls()[0] : null });
assert.deepEqual(request, ['accept', null, state.mercenaryAuction.id, null, null]);
click({ closest: selector => selector === '[data-mercenary-action]' ? controls()[1] : null });
assert.deepEqual(request, ['decline', null, state.mercenaryAuction.id, null, null]);
assert.equal(overlay.countdown.textContent, '10s');
const initialControls = controls();
now += 1000;
[...timers.values()].at(-1)();
assert.equal(overlay.countdown.textContent, '9s');
assert.equal(controls()[0], initialControls[0], 'Countdown ticks do not replace buttons during a click');
let blocked = false;
handlers.get('click').find(handler => handler.capture).callback({
    target: { closest: () => null },
    preventDefault() { blocked = true; }, stopImmediatePropagation() {}
});
assert(blocked, 'The auction blocks clicks on the board and other controls');
const auction = state.mercenaryAuction;
auction.stage = 'bidding';
auction.deadline = 205000;
auction.responses[1] = 'accepted';
api.renderMercenaryPanel(200000);
assert(overlay.classList.contains('mercenary-auction-overlay'), 'Bidding uses the centered auction layout');
assert.match(overlay.innerHTML, /Mercenary Company A - Auction/);
assert.equal(overlay.countdown.textContent, '5s', 'Countdowns use the host clock offset');
assert.match(overlay.innerHTML, /Leader/);
assert.match(overlay.innerHTML, /Next bid/);
assert.match(overlay.innerHTML, /aria-label="Bid" title="Bid"/);
assert.match(overlay.innerHTML, /aria-label="Leave auction" title="Leave auction"/);
const bid = controls()[0];
assert(!bid.disabled);
click({ closest: selector => selector === '[data-mercenary-action]' ? bid : null });
assert.deepEqual(request, ['bid', null, auction.id, null, 1]);
state.turnIndex = 0;
api.renderMercenaryPanel();
assert(controls().every(button => button.disabled), 'A leading bidder cannot bid again or leave');
assert.match(overlay.innerHTML, /\(you\)/);
auction.responses[0] = 'left';
api.renderMercenaryPanel();
assert.match(overlay.innerHTML, /Not participating - no re-entry/);
assert.equal(controls().length, 0);
state.mercenaryAuction = null;
state.mercenaryContracts = [{ companyId: 'A', player: 1, pendingPlacement: true }];
boardEl.children = Array.from({ length: state.boardSize ** 2 }, element);
boardEl.children.forEach((square, index) => {
    square.parentElement = boardEl;
    square.dataset.row = String(Math.floor(index / state.boardSize));
    square.dataset.column = String(index % state.boardSize);
});
const friendlyArmy = element();
friendlyArmy.dataset.pieceId = 'target';
const enemyArmy = element();
enemyArmy.dataset.pieceId = 'other-target';
boardEl.children[0].armies = [friendlyArmy];
boardEl.children[1].armies = [enemyArmy];
api.renderMercenaryPanel();
assert.equal(controls().length, 2);
assert(overlay.classList.contains('mercenary-deployment-overlay'), 'Deployment uses the button-relative layout');
assert(!overlay.classList.contains('mercenary-shop-overlay'), 'Deployment keeps the mandatory modal overlay');
assert.match(overlay.innerHTML, /aria-modal="false"/);
blocked = false;
handlers.get('click').find(handler => handler.capture).callback({
    target: { closest: () => null },
    preventDefault() { blocked = true; }, stopImmediatePropagation() {}
});
assert(blocked, 'Deployment still blocks other controls');
assert.equal(controls()[0].dataset.mercenaryAction, 'place');
assert.equal(controls()[0].dataset.target, 'target');
assert.equal(controls()[1].dataset.mercenaryAction, 'locate');
assert.match(overlay.innerHTML, /aria-label="Locate Pawn at T1"/);
assert(boardEl.children[0].classList.contains('sq-mercenary-target'), 'Eligible targets are highlighted immediately');
assert(!boardEl.children[1].classList.contains('sq-mercenary-target'), 'Enemy pieces are not highlighted');
assert(friendlyArmy.classList.contains('mercenary-deployment-target'), 'Eligible pieces glow on the board');
assert(!enemyArmy.classList.contains('mercenary-deployment-target'), 'Enemy pieces do not glow');
vm.runInContext(fs.readFileSync('js/board-renderer.js', 'utf8'), context);
vm.runInContext('bindBoardInteractions()', context);
const boardClick = (square, pieceId = null) => {
    const army = pieceId === null ? null : { dataset: { pieceId } };
    const target = { closest: selector => selector === '.square' ? square :
        selector === '.territory-army' ? army : null };
    let blocked = false;
    const event = {
        target, preventDefault() {}, stopImmediatePropagation() { blocked = true; }
    };
    handlers.get('click').find(handler => handler.capture).callback(event);
    if (!blocked) boardHandlers.get('click').find(handler => handler.capture).callback(event);
    return blocked;
};
request = undefined;
assert(boardClick(boardEl.children[1], 'other-target'));
assert.equal(request, undefined, 'Enemy pieces cannot be selected');
assert(boardClick(boardEl.children[0], 'target'));
assert.deepEqual(request, ['place', 'A', null, 'target', null], 'Clicking an eligible piece requests deployment');
request = undefined;
assert(boardClick(boardEl.children[0]));
assert.deepEqual(request, ['place', 'A', null, 'target', null], 'Clicking the eligible square also deploys');
const secondTarget = { id: 'target-2', player: 1, type: 'p', contents: [{ id: 'pawn-2', player: 1, type: 'p' }] };
state.board[0][0] = [state.board[0][0], secondTarget];
api.renderMercenaryPanel();
request = undefined;
assert(boardClick(boardEl.children[0]));
assert.equal(request, undefined, 'An ambiguous shared square does not choose a stack arbitrarily');
assert(boardClick(boardEl.children[0], 'target-2'));
assert.deepEqual(request, ['place', 'A', null, 'target-2', null], 'Individual stacks on a shared square are selectable');
state.board[0][0] = state.board[0][0][0];
api.renderMercenaryPanel();
context.getSiegeAtSquare = ([row, column]) => row === 0 && column === 0;
api.refreshMercenaryBoardTargets();
assert(!boardEl.children[0].classList.contains('sq-mercenary-target'), 'Besieged stacks are not highlighted');
request = undefined;
assert(boardClick(boardEl.children[0], 'target'));
assert.equal(request, undefined, 'A stale highlight cannot deploy to an ineligible stack');
context.getSiegeAtSquare = () => null;
while (state.board.length < state.boardSize) state.board.push([]);
state.seaEnabled = true;
state.seaBoard = [secondTarget];
const seaSquare = element();
seaSquare.parentElement = boardEl;
seaSquare.dataset.row = String(state.boardSize);
seaSquare.dataset.column = '0';
boardEl.children.push(seaSquare);
api.refreshMercenaryBoardTargets();
assert(boardEl.children[0].classList.contains('sq-mercenary-target'));
assert(seaSquare.classList.contains('sq-mercenary-target'), 'Eligible sea stacks are highlighted');
assert(boardClick(seaSquare, 'target-2'));
assert.deepEqual(request, ['place', 'A', null, 'target-2', null], 'Eligible sea stacks are selectable');
state.seaEnabled = false;
state.seaBoard = [];
api.renderMercenaryPanel();
const locate = controls()[1];
const previousRequest = request;
const locateClick = () => click({ closest: selector => selector === '[data-mercenary-action]' ? locate : null });
locateClick();
assert(boardEl.children[0].classList.contains('sq-mercenary-located'));
assert(boardEl.children[0].scrolledIntoView, 'Locating scrolls the target into view');
assert.equal(request, previousRequest, 'Locating never sends a multiplayer action');
assert(state.mercenaryContracts[0].pendingPlacement, 'Locating does not deploy the mercenary');
locate.focus();
api.renderMercenaryPanel();
assert.equal(document.activeElement.dataset.mercenaryAction, 'locate', 'Refresh preserves locator focus');
const target = state.board[0][0];
state.board[0][0] = null;
state.board[0][1] = target;
locateClick();
assert(!boardEl.children[0].classList.contains('sq-mercenary-located'), 'Only the latest square is located');
assert(boardEl.children[1].classList.contains('sq-mercenary-located'), 'Locate resolves the current target position');
state.board[0][1] = null;
locateClick();
assert(!boardEl.children[1].classList.contains('sq-mercenary-located'), 'Missing targets clear the old locator');
assert.equal(locate.title, 'Target is no longer available for deployment');
state.board[0][0] = target;
locateClick();
click({ closest: selector => selector === '[data-mercenary-action]' ? controls()[0] : null });
assert.deepEqual(request, ['place', 'A', null, 'target', null], 'The placement button still deploys normally');
assert.equal(overlay.parentElement, document.body, 'Mandatory deployment retains its overlay');
assert(!overlay.classList.contains('mercenary-auction-overlay'), 'Deployment does not inherit the auction layout');
assert.doesNotMatch(overlay.innerHTML, /data-mercenary-close/, 'Mandatory deployment cannot be dismissed');
state.multiplayer = false;
api.renderMercenaryPanel();
assert(overlay.classList.contains('hidden'));
assert(!boardEl.children[0].classList.contains('sq-mercenary-target'), 'Closing deployment clears its highlight');
assert(!friendlyArmy.classList.contains('mercenary-deployment-target'), 'Closing deployment clears the piece glow');
assert.equal(timers.size, 0, 'Leaving multiplayer stops the auction UI clock');
console.log('Mercenary controls, availability, invitation/bid UI, host clock, and planning-lock checks passed.');
