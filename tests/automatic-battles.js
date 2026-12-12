// Run with: node tests/automatic-battles.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

function element() {
    const classes = new Set(['hidden']);
    return {
        innerText: '', innerHTML: '', style: {}, children: [], disabled: false, handlers: {},
        classList: {
            add(value) { classes.add(value); },
            remove(value) { classes.delete(value); },
            contains(value) { return classes.has(value); },
            toggle(value, enabled) { if (enabled) classes.add(value); else classes.delete(value); }
        },
        addEventListener(event, handler) { this.handlers[event] = handler; },
        appendChild(child) { this.children.push(child); },
        querySelectorAll() { return []; }, setAttribute() {}
    };
}
const elements = new Map();
const getElement = id => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
};
let now = 0;
let nextId = 0;
const timers = new Map();
const random = Object.create(Math);
random.random = () => 0;
const casualtyCalls = [];
const context = vm.createContext({
    console, casualtyCalls, Math: random, Date: class extends Date { static now() { return now; } },
    document: { getElementById: getElement, createElement: element, querySelectorAll: () => [] },
    window: { addEventListener() {} }, requestAnimationFrame() {},
    setTimeout(callback, delay = 0) {
        const id = ++nextId;
        timers.set(id, { callback, at: now + delay });
        return id;
    },
    clearTimeout(id) { timers.delete(id); },
    bindBoardInteractions() {}, renderBoard() {}, renderBattleCandidates() {}, renderBattleRolls() {},
    renderBattleLuckyCards() {}, renderCaptureChoices() {}, renderRetreatTable() {}, updatePlayerCards() {},
    logAction() {}, logRoundHeader() {}, saveCustomSetup() {}, updateRoundDisplay() {},
    updateResourceTradeAvailability() {},
    Multiplayer: { isHost: () => true, isPendingCommit: () => false }
});
[
    'constants', 'models', 'game-state', 'planning-timer', 'setup-utils', 'diplomacy-rules', 'map-geometry', 'board-utils',
    'capital-rules', 'movement-rules', 'planning-rules', 'battle-rules', 'retreat-rules', 'prisoner-rules',
    'objective-rules', 'siege-rules', 'resource-purchases', 'province-food', 'allied-resolution',
    'path-planning', 'game'
].forEach(name => vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context));
vm.runInContext(fs.readFileSync('js/battle-ui.js', 'utf8'), context);
vm.runInContext(`
    setBattleTarget = () => {};
    clearBattleTarget = () => {};
    renderBattleCandidates = () => {};
    renderBattleRolls = () => {};
    renderBattleLuckyCards = () => {};
`, context);
const api = vm.runInContext(`({
    state: gameState, createUnit, processCollisionGroup, processSallyBattle, fightAlliedSides,
    cancelBattleProgress, prepareAutomaticBattle, useBattleLuckyCard
})`, context);
const state = api.state;
function advance(milliseconds) {
    const end = now + milliseconds;
    while (true) {
        const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > end) break;
        now = next[1].at;
        timers.delete(next[0]);
        next[1].callback();
    }
    now = end;
}
function reset() {
    api.cancelBattleProgress();
    timers.clear();
    state.reset();
    state.autoBattles = true;
    state.phase = 'RESOLVING';
    state.boardSize = 12;
    state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
    state.biomes = Array.from({ length: 12 }, () => Array(12).fill('plains'));
}
function piece(player, type, id) {
    return { id, pieceId: id, player, type, pieceType: type,
        contents: [api.createUnit(player, type, `${id}-unit`, id)] };
}
function candidate(piece, from, to, extra = {}) {
    return { ...piece, from, to, ...extra };
}
async function run() {
    reset();
    const attacker = piece(1, 'p', 'attacker');
    const prisoner = piece(2, 'p', 'prisoner');
    Object.assign(prisoner.contents[0], { originalPlayer: 3, prisonerOf: 2 });
    state.board[5][4] = attacker;
    state.board[5][5] = prisoner;
    const battle = api.processCollisionGroup({
        type: 'TARGET', targetSquare: [5, 5],
        candidates: [candidate(attacker, [5, 4], [5, 5]), candidate(prisoner, [5, 5], [5, 5],
            { isStationary: true })]
    });
    let finished = false;
    battle.then(() => { finished = true; });
    assert(getElement('btn-start-battle').classList.contains('hidden'));
    assert.equal(getElement('battle-countdown').innerText, 'Battle starts in 6s');
    advance(5999);
    assert.equal(state.pendingCapture, null);
    advance(1);
    assert(state.pendingCapture, 'Even unopposed captures wait six seconds');
    assert.equal(getElement('battle-countdown').innerText, 'Waiting for capture decisions');
    assert(getElement('btn-proceed-battle').classList.contains('hidden'));
    advance(20000);
    assert.equal(finished, false);
    const choice = getElement('capture-choices').children.at(-1).children.at(-2);
    choice.handlers.click();
    assert.equal(state.pendingCapture, null);
    assert.equal(getElement('battle-countdown').innerText, 'Continuing in 6s');
    advance(3000);
    context.renderCaptureChoices();
    assert.equal(getElement('battle-countdown').innerText, 'Continuing in 3s',
        'Unrelated renders must not restart the result countdown');
    advance(2999);
    await Promise.resolve();
    assert.equal(finished, false);
    advance(1);
    await battle;
    assert.equal(getElement('clash-overlay').classList.contains('hidden'), true);

    reset();
    vm.runInContext(`const originalCasualtyResolver = resolveCandidateCasualties;
        resolveCandidateCasualties = (...args) => {
            casualtyCalls.push(args);
            return originalCasualtyResolver(...args);
        };`, context);
    const strong = piece(1, 'k', 'strong');
    Object.assign(strong.contents[0], { routedStacks: 1, routedUntilRound: 30 });
    for (let i = 0; i < 5; i++) strong.contents.push(api.createUnit(1, 'p', `strong-${i}`));
    const weak = piece(2, 'p', 'weak');
    state.board[5][4] = strong;
    state.board[5][5] = weak;
    const strongRolls = [0.5, 0.1];
    random.random = () => strongRolls.length ? strongRolls.shift() : 0.99;
    const strongBattle = api.processCollisionGroup({
        type: 'TARGET', targetSquare: [5, 5],
        candidates: [candidate(strong, [5, 4], [5, 5]),
            candidate(weak, [5, 5], [5, 5], { isStationary: true })]
    });
    advance(7000);
    assert.equal(casualtyCalls.find(args => !args[2])[5], 0.99,
        'Ordinary battles pass the displayed win odds into winner casualty resolution');
    assert.equal(state.deadPieces[0].length, 0,
        'The elite winner survives a roll that would kill it without protection');
    advance(6000);
    await strongBattle;
    casualtyCalls.length = 0;
    random.random = () => 0;

    reset();
    const tower = piece(1, 'r', 'tower');
    tower.contents.push(api.createUnit(1, 'p', 'guard', 'guard'));
    const catapult = piece(2, 'p', 'catapult');
    state.board[5][5] = tower;
    state.board[5][6] = catapult;
    vm.runInContext(`resolveCandidateCasualties = (...args) => {
        casualtyCalls.push(args);
        return { survivors: getPieceContents(args[0]), casualties: [], captured: [] };
    }`, context);
    const sallyGroup = {
        targetSquare: [5, 5], candidates: [
            candidate(catapult, [5, 6], [5, 6], { isSallyAttacker: true }),
            candidate(tower, [5, 5], [5, 5], { isSallyDefender: true, contents: tower.contents.slice(1) })
        ]
    };
    state.luckyCards[1].push({ id: 'sally-speech', type: 'inspiring-speech' },
        { id: 'sally-late', type: 'inspiring-speech' });
    const sally = api.processSallyBattle(sallyGroup);
    const sallyBattleId = state.pendingBattle.id;
    advance(5999);
    assert.equal(api.useBattleLuckyCard(2, 'sally-speech', sallyBattleId), null);
    assert.equal(sallyGroup.candidates[0].moralBonus, 0.1);
    random.random = () => 0.55;
    advance(1);
    assert.match(api.useBattleLuckyCard(2, 'sally-late', sallyBattleId), /no longer waiting/,
        'The first countdown closes the battle-card window');
    assert.equal(getElement('clash-result').innerText, 'Fighting...');
    advance(1000);
    assert.match(getElement('clash-result').innerText, /Blue wins Sally Out/,
        'Sally Out recalculates the winner using the played card');
    assert(Math.abs(casualtyCalls.find(args => !args[2])[5] - 0.6) < 1e-10,
        'Sally Out passes the final card-adjusted win odds to winner casualty resolution');
    assert.equal(getElement('battle-countdown').innerText, 'Continuing in 6s');
    advance(6000);
    await sally;
    assert.equal(state.pendingBattle, null, 'The Sally Out battle-card window closes on proceed');
    random.random = () => 0;

    reset();
    casualtyCalls.length = 0;
    const one = candidate(piece(1, 'p', 'one'), [2, 2], [2, 3]);
    const two = candidate(piece(2, 'p', 'two'), [2, 3], [2, 3], { isStationary: true });
    const allied = api.fightAlliedSides([[one], [two]], [2, 3]);
    advance(5999);
    assert.equal(getElement('clash-result').innerText, 'Ready');
    advance(1);
    assert.equal(casualtyCalls.find(args => !args[2])[5], 0.5,
        'Allied battles pass the winning side’s win odds to casualty resolution');
    assert.equal(getElement('battle-countdown').innerText, 'Continuing in 6s');
    advance(6000);
    await allied;

    reset();
    let starts = 0;
    getElement('btn-start-battle').onclick = () => { starts++; };
    api.prepareAutomaticBattle();
    advance(3000);
    api.cancelBattleProgress();
    advance(6000);
    assert.equal(starts, 0, 'Cancelled countdowns must not start an old battle');
    assert(getElement('battle-countdown').classList.contains('hidden'));

    reset();
    state.autoBattles = false;
    const manualA = piece(1, 'p', 'manual-a');
    const manualB = piece(2, 'p', 'manual-b');
    state.board[5][4] = manualA;
    state.board[5][5] = manualB;
    api.processCollisionGroup({
        type: 'TARGET', targetSquare: [5, 5], candidates: [
            candidate(manualA, [5, 4], [5, 5]), candidate(manualB, [5, 5], [5, 5], { isStationary: true })
        ]
    });
    assert(!getElement('btn-start-battle').classList.contains('hidden'));
    advance(10000);
    assert.equal(getElement('clash-result').innerText, 'Ready', 'Manual battles still wait for Start');
    getElement('btn-start-battle').onclick();
    api.cancelBattleProgress();
    advance(1000);
    assert.equal(getElement('clash-result').innerText, 'Fighting...',
        'Cancelling a game also cancels a battle roll already in progress');
    console.log('Automatic battle checks passed');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
