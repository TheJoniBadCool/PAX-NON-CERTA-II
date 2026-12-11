// Run with: node tests/path-planning-ui.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

function element() {
    const classes = new Set(['hidden']);
    return {
        handlers: {}, children: [], style: {}, innerText: '', innerHTML: '', value: '',
        offsetLeft: 0, offsetTop: 0, offsetWidth: 100, offsetHeight: 40,
        clientWidth: 600, clientHeight: 600, clientLeft: 0, clientTop: 0,
        getBoundingClientRect() { return { left: 0, right: 100, top: 0, bottom: 40 }; },
        classList: {
            add(value) { classes.add(value); },
            remove(value) { classes.delete(value); },
            contains(value) { return classes.has(value); },
            toggle(value, enabled) { if (enabled) classes.add(value); else classes.delete(value); }
        },
        addEventListener(event, handler) { this.handlers[event] = handler; },
        setAttribute() {}, removeAttribute() {}, querySelectorAll() { return []; }, querySelector() { return element(); }
    };
}
const elements = new Map();
const windowHandlers = {};
function getElement(id) {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
}
getElement('board').parentElement = element();
getElement('board').parentElement.parentElement = element();
getElement('piece-tooltip').parentElement = getElement('board').parentElement.parentElement;
const context = vm.createContext({
    console, document: { getElementById: getElement, querySelectorAll: () => [] },
    window: { addEventListener(name, handler) { (windowHandlers[name] ||= []).push(handler); } },
    setTimeout(fn) { fn(); }, clearTimeout() {},
    requestAnimationFrame() {}, bindBoardInteractions() {},
    renderBoard() {}, renderCaptureChoices() {}, renderBattleCandidates() {},
    renderBattleRolls() {}, renderBattleLuckyCards() {}, logAction() {}, logRoundHeader() {},
    Multiplayer: {
        isEditingSetup: () => false, isPendingCommit: () => false,
        getBadge: () => ({ text: '', ready: false }), refreshControls() {},
        beginNextRound() {}
    }
});
[
    'constants', 'models', 'game-state', 'planning-timer', 'diplomacy-rules', 'setup-utils',
    'map-geometry', 'board-utils', 'capital-rules', 'battle-rules', 'siege-rules', 'movement-rules',
    'planning-rules', 'retreat-rules', 'prisoner-rules', 'objective-rules', 'mission-rules',
    'board-setup', 'starting-position', 'setup-actions', 'resource-purchases', 'mercenaries', 'status-ui',
    'province-food', 'allied-resolution', 'path-planning', 'plan-renderer', 'game'
].forEach(name => vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context));
vm.runInContext(`
    const realRenderRetreatTable = renderRetreatTable;
    updatePlayerCards = () => {};
    renderRetreatTable = () => {};
    animatePlannedMovements = async () => {};
    renderBoard = () => {
        if (gameState.phase === 'PLANNING') {
            refreshMovementPaths(gameState.turnIndex + 1);
            if (gameState.tracingPathId) updatePathTraceSelection();
        }
        renderPlanArrows();
    };
`, context);
const api = vm.runInContext(`({
    state: gameState, handleSquareClick, handleSquareAction, handleSquarePopup, selectBoardPiece,
    resolveAllMoves, createUnit, putPieceAt, refreshMovementPaths, renderBoard,
    refreshResourceTotals, getPendingBoardLuckyCardTargets, refreshBlacksmithUnitPanel, realRenderRetreatTable
})`, context);
const state = api.state;
context.Multiplayer.beginNextRound = () => {
    state.phase = 'PLANNING';
    state.committed = [false, false, false, false];
    for (let player = 1; player <= 4; player++) api.refreshMovementPaths(player);
};
context.Multiplayer.toggleCommit = () => context.finalizeMovementPaths(1);
function setup(types = ['b']) {
    state.reset();
    state.planningTimeSeconds = 0;
    state.boardSize = 12;
    state.activePlayers = [true, true, false, false];
    state.eliminated = [false, false, true, true];
    state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
    state.biomes = Array.from({ length: 12 }, () => Array(12).fill('plains'));
    getElement('board').children = Array.from({ length: 144 }, element);
    const piece = {
        id: 'army', player: 1, type: types[0],
        contents: types.map((type, index) => api.createUnit(1, type, `unit-${index}`))
    };
    api.putPieceAt(5, 5, piece);
    getElement('piece-tooltip').classList.add('hidden');
    getElement('merge-prompt').classList.add('hidden');
    return piece;
}
const click = (r, c) => api.handleSquareClick(r, c);
const button = id => (getElement(id).handlers.click || getElement(id).onclick)();

async function run() {
    setup(['n']);
    const other = { id: 'other', player: 2, type: 'n', contents: [api.createUnit(2, 'n', 'other')] };
    const otherTower = { id: 'other-tower', player: 2, type: 'r',
        contents: [{ ...api.createUnit(2, 'r', 'other-tower'), gate: [0, 1] }] };
    api.putPieceAt(0, 0, otherTower);
    api.putPieceAt(5, 5, other);
    api.handleSquareClick(5, 5, 2);
    assert.equal(state.playerHighlight.player, 2, 'The other visible icon on a shared square is selectable');
    assert(getElement('card-p2').classList.contains('player-highlight'));
    api.handleSquareClick(5, 5, 1);
    assert.equal(state.playerHighlight, null, 'Selecting an owned icon clears the highlight');
    assert.equal(state.selectedSquare.join(), '5,5', 'The owned army remains selectable');
    api.handleSquareClick(0, 1);
    assert.equal(state.playerHighlight.player, 2, 'Clicking another player’s province selects its owner');
    api.handleSquareClick(11, 11);
    assert.equal(state.playerHighlight, null, 'Clicking an unrelated board area clears the highlight');
    state.phase = 'COMMITTED';
    api.handleSquareClick(0, 0, 2);
    assert.equal(state.playerHighlight.player, 2, 'Highlighting remains available after commitment');
    state.phase = 'PLANNING';
    state.selectedSquare = [5, 5];
    state.validMoves = [[5, 6]];
    api.putPieceAt(5, 6, { id: 'enemy-destination', player: 2, type: 'n',
        contents: [api.createUnit(2, 'n', 'enemy-destination')] });
    api.handleSquareClick(5, 6, 2);
    assert.equal(state.playerHighlight, null, 'A destination clears the previous highlight');
    assert.equal(state.plans[0].length, 1, 'A valid enemy destination retains its attack action');

    setup(['n']);
    api.putPieceAt(11, 11, { id: 'hidden', player: 2, type: 'n',
        contents: [api.createUnit(2, 'n', 'hidden')] });
    api.handleSquareClick(11, 11, 2);
    assert.equal(state.playerHighlight, null, 'A concealed army cannot be selected through the board');

    setup(['n']);
    const card = getElement('card-p2');
    card.id = 'card-p2';
    card.closest = selector => selector === '.player-card' ? card : null;
    card.matches = () => false;
    for (const handler of windowHandlers.click) handler({ type: 'click', target: card });
    assert.equal(state.playerHighlight.player, 2, 'Clicking a player panel highlights the player');
    const control = { closest: selector => selector === '.player-card' ? card :
        selector.includes('button') ? control : null };
    state.playerHighlight = null;
    for (const handler of windowHandlers.click) handler({ type: 'click', target: control });
    assert.equal(state.playerHighlight, null, 'Panel controls do not select a player');
    let prevented = false;
    for (const handler of windowHandlers.keydown) handler({
        type: 'keydown', key: 'Enter', target: card, preventDefault() { prevented = true; }
    });
    assert.equal(state.playerHighlight.player, 2, 'Player panels are keyboard selectable');
    assert(prevented);

    setup(['p', 'b']);
    const enemy = {
        id: 'enemy', player: 2, type: 'r',
        contents: [{ ...api.createUnit(2, 'r', 'enemy-tower'), gate: [0, -1] },
            api.createUnit(2, 'q', 'enemy-queen'),
            { ...api.createUnit(1, 'p', 'captive'), originalPlayer: 1, prisonerOf: 2 }]
    };
    api.putPieceAt(5, 7, enemy);
    state.selectedSquare = [5, 5];
    state.validMoves = [[4, 5]];
    api.handleSquarePopup(5, 7);
    assert.ok(!getElement('piece-tooltip').classList.contains('hidden'), 'A bishop can inspect a castle');
    const inspection = getElement('piece-tooltip-units').innerHTML;
    assert.match(inspection, /enemy-queen/);
    assert.match(inspection, /captive/);
    assert.doesNotMatch(inspection, /<button|data-held-index|data-purchase|data-action=/,
        'Inspection has no selection, purchase, or prisoner controls');
    assert.ok(getElement('piece-tooltip-selection').classList.contains('hidden'));
    assert.ok(getElement('province-food-control').classList.contains('hidden'));
    assert.ok(getElement('btn-storm-castle').hidden && getElement('btn-cancel-siege').hidden &&
        getElement('btn-sally-out').hidden, 'Siege controls are unavailable during inspection');
    assert.equal(state.selectedSquare.join(), '5,5', 'Inspection does not select the target');
    button('btn-close-piece-tooltip');
    assert.equal(state.selectedSquare.join(), '5,5', 'Closing inspection preserves the selected piece');
    api.putPieceAt(5, 6, { id: 'block', player: 2, type: 'p', contents: [api.createUnit(2, 'p', 'block')] });
    api.handleSquarePopup(5, 7);
    assert.ok(getElement('piece-tooltip').classList.contains('hidden'), 'An intervening stack blocks inspection');
    state.board[5][6] = null;
    state.biomes[5][7] = 'forest';
    api.handleSquarePopup(5, 7);
    assert.ok(getElement('piece-tooltip').classList.contains('hidden'), 'A distant forest garrison remains concealed');
    state.board[5][7] = null;
    api.putPieceAt(5, 6, enemy);
    state.biomes[5][6] = 'forest';
    api.handleSquarePopup(5, 6);
    assert.ok(!getElement('piece-tooltip').classList.contains('hidden'), 'An adjacent forest stack can be inspected');
    button('btn-close-piece-tooltip');
    api.handleSquarePopup(5, 5);
    assert.ok(!getElement('piece-tooltip-selection').classList.contains('hidden'),
        'Opening an owned stack restores normal selection controls');
    api.putPieceAt(5, 5, enemy);
    api.handleSquarePopup(5, 5);
    assert.match(getElement('piece-tooltip-units').innerHTML, /unit-0/,
        'An owned stack takes precedence over another player on a shared square');
    assert.doesNotMatch(getElement('piece-tooltip-units').innerHTML, /enemy-queen/);
    getElement('piece-tooltip').classList.add('hidden');
    state.board[5][5].find(piece => piece.player === 1).contents[1].prisonerOf = 1;
    api.handleSquarePopup(5, 6);
    assert.ok(getElement('piece-tooltip').classList.contains('hidden'), 'A captive bishop cannot inspect');

    for (const types of [['p'], ['b', 'p']]) {
        const army = setup(types);
        const prisoner = army.contents.at(-1);
        prisoner.originalPlayer = 2;
        prisoner.prisonerOf = 1;
        click(5, 5);
        assert.ok(getElement('piece-tooltip').classList.contains('hidden'),
            'Selecting a prisoner-only or mixed stack must not force open the unit panel');
        assert.ok(state.validMoves.some(([r, c]) => r === 5 && c === 6),
            'Selecting a prisoner-containing stack preserves its adjacent moves');
        click(5, 6);
        assert.equal(state.plans[0].length, 1, 'A normal click queues the whole stack movement');
        assert.equal(state.plans[0][0].isUnmerge, undefined);
        assert.equal(state.plans[0][0].contents.length, types.length);
        await api.resolveAllMoves();
        assert.equal(state.board[5][6].id, army.id, 'The whole stack moves without unmerging');
        assert.ok(state.board[5][6].contents.some(unit => unit.id === prisoner.id && unit.prisonerOf === 1),
            'Moving preserves prisoner status');
        click(5, 6);
        assert.equal(state.validMoves.length, 0, 'Prisoner-containing stacks still rest on even rounds');
        api.handleSquarePopup(5, 6);
        assert.ok(!getElement('piece-tooltip').classList.contains('hidden'),
            'The explicit unit-panel action still opens prisoner management on rest rounds');
        assert.match(getElement('piece-tooltip-units').innerHTML, /data-action="execute"/);
        assert.match(getElement('piece-tooltip-units').innerHTML, /data-action="release"/);
    }

    setup(['n']);
    state.biomes[5][6] = 'river';
    state.biomes[5][7] = 'river';
    click(5, 5);
    click(5, 6);
    await api.resolveAllMoves();
    assert.equal(state.round, 2);
    assert.equal(state.board[5][5].contents[0].riverTransit.phase, 'embarking');
    assert.equal(state.board[5][6], null, 'Embarkation spends its planning round on the bank');
    await api.resolveAllMoves();
    assert.equal(state.round, 3);
    assert.equal(state.board[5][6].id, 'army', 'The waiting boat enters water on the following round');
    assert.equal(state.board[5][6].contents[0].riverTransit, undefined);
    click(5, 6);
    click(5, 5);
    await api.resolveAllMoves();
    assert.equal(state.round, 4);
    assert.equal(state.board[5][5].contents[0].riverTransit.phase, 'disembarking');
    assert.equal(state.board[5][6], null);
    await api.resolveAllMoves();
    assert.equal(state.round, 5);
    assert.equal(state.board[5][5].contents[0].riverTransit, undefined,
        'The boat becomes a land stack after the wait');

    setup(['n']);
    state.biomes[5][5] = 'river';
    const bankUnit = api.createUnit(1, 'b', 'bank-unit');
    api.putPieceAt(5, 6, { id: 'bank-army', player: 1, type: 'b', contents: [bankUnit] });
    click(5, 5);
    click(5, 6);
    assert.equal(state.plans[0].length, 1, 'Landing beside a friendly stack does not request a merge');
    await api.resolveAllMoves();
    assert(Array.isArray(state.board[5][6]), 'A landing boat stays separate from a friendly land stack');
    assert.equal(state.board[5][6].length, 2);
    const landingBoat = state.board[5][6].find(piece =>
        piece.contents.some(unit => unit.riverTransit?.phase === 'disembarking'));
    assert(landingBoat, 'The landing boat retains its waiting state');
    await api.resolveAllMoves();
    assert(!Array.isArray(state.board[5][6]), 'Landing units merge after their waiting round');
    assert.equal(state.board[5][6].contents.length, 2);

    setup(['n']);
    state.biomes[5][5] = 'river';
    state.biomes[4][6] = 'river';
    api.putPieceAt(4, 6, { id: 'second-boat', player: 1, type: 'n',
        contents: [api.createUnit(1, 'n', 'second-boat-unit')] });
    state.plans[0] = [
        { pieceId: 'army', from: [5, 5], to: [5, 6] },
        { pieceId: 'second-boat', from: [4, 6], to: [5, 6] }
    ];
    await api.resolveAllMoves();
    assert.equal(state.board[5][6].length, 2, 'Multiple landing boats wait separately');
    await api.resolveAllMoves();
    assert.equal(state.board[5][6].contents.length, 2, 'Multiple landing boats merge after waiting');

    setup(['n']);
    state.biomes[5][5] = 'river';
    api.putPieceAt(4, 6, { id: 'later-bank-army', player: 1, type: 'n',
        contents: [api.createUnit(1, 'n', 'later-bank-unit')] });
    click(5, 5);
    click(5, 6);
    await api.resolveAllMoves();
    click(4, 6);
    click(5, 6);
    assert.equal(state.pendingMerge, null, 'A waiting boat does not offer a premature merge');
    assert.equal(state.plans[0].length, 1, 'An army may move to the waiting boat’s bank');
    await api.resolveAllMoves();
    assert.equal(state.board[5][6].contents.length, 2, 'Bank armies merge after disembarkation');

    setup(['n']);
    state.biomes[5][6] = 'river';
    const approaching = api.createUnit(1, 'b', 'approaching');
    api.putPieceAt(4, 5, { id: 'approaching-army', player: 1, type: 'b', contents: [approaching] });
    click(5, 5);
    click(5, 6);
    click(4, 5);
    click(5, 5);
    button('btn-merge-confirm');
    await api.resolveAllMoves();
    assert(Array.isArray(state.board[5][5]), 'An embarking boat and land arrival stay separate');
    assert.equal(state.board[5][5].length, 2);
    api.handleSquareClick(5, 5, 1, 'approaching-army');
    assert.equal(state.selectedPieceId, 'approaching-army',
        'The separate friendly land stack can be selected by its icon');
    assert(state.validMoves.length, 'The land stack can move while the boat waits');
    state.selectedSquare = null;
    state.validMoves = [];
    await api.resolveAllMoves();
    assert.equal(state.board[5][6].id, 'army', 'The original boat continues into the river');
    assert.equal(state.board[5][5].id, 'approaching-army', 'The other army remains on land');

    const prisonerBoat = setup(['p']);
    prisonerBoat.contents[0].originalPlayer = 2;
    prisonerBoat.contents[0].prisonerOf = 1;
    state.biomes[5][6] = 'river';
    click(5, 5);
    click(5, 6);
    await api.resolveAllMoves();
    const opposingPrisoner = api.createUnit(2, 'p', 'opposing-prisoner');
    opposingPrisoner.originalPlayer = 1;
    opposingPrisoner.prisonerOf = 2;
    api.putPieceAt(5, 6, { id: 'opposing-prisoner-boat', player: 2, type: 'p',
        contents: [opposingPrisoner] });
    await api.resolveAllMoves();
    assert.equal(state.board[5][5].contents[0].riverTransit.phase, 'embarking',
        'A blocked automatic departure preserves its waiting state');
    state.board[5][6] = null;
    await api.resolveAllMoves();
    assert.equal(state.board[5][6].id, 'army', 'A blocked boat retries when the river is clear');

    setup(['n']);
    state.biomes[5][6] = 'river';
    api.putPieceAt(4, 5, { id: 'bank-defender', player: 1, type: 'n',
        contents: [api.createUnit(1, 'n', 'bank-defender-unit')] });
    api.putPieceAt(6, 5, { id: 'bank-attacker', player: 2, type: 'n',
        contents: [api.createUnit(2, 'n', 'bank-attacker-unit')] });
    click(5, 5);
    click(5, 6);
    state.plans[0].push({ pieceId: 'bank-defender', from: [4, 5], to: [5, 5] });
    state.plans[1].push({ pieceId: 'bank-attacker', from: [6, 5], to: [5, 5] });
    const bankBattle = api.resolveAllMoves();
    await Promise.resolve();
    vm.runInContext('const originalRandom = Math.random; let riverBattleRoll = 0; Math.random = () => riverBattleRoll++ ? 0.99 : 0.01;', context);
    button('btn-start-battle');
    button('btn-proceed-battle');
    await bankBattle;
    vm.runInContext('Math.random = originalRandom;', context);
    assert(Array.isArray(state.board[5][5]), 'Battle survivors retain separate bank and boat stacks');
    assert(state.board[5][5].some(piece => piece.id === 'army' &&
        piece.contents[0].riverTransit?.phase === 'embarking'));
    assert(state.board[5][5].some(piece => piece.id === 'bank-defender'));
    await api.resolveAllMoves();
    assert.equal(state.board[5][6].id, 'army', 'A surviving boat completes embarkation');
    assert.equal(state.board[5][5].id, 'bank-defender', 'The land defender remains on the bank');

    const riverCastle = setup(['r', 'n']);
    riverCastle.contents[0].gate = [0, 1];
    state.biomes[5][6] = 'river';
    state.selectedSquare = [5, 5];
    state.selectedHeldPiece = { from: [5, 5], sourceId: riverCastle.id,
        unitIds: [riverCastle.contents[1].id] };
    state.validMoves = [[5, 6]];
    click(5, 6);
    await api.resolveAllMoves();
    assert(Array.isArray(state.board[5][5]), 'Units can embark separately from a castle');
    assert(state.board[5][5].some(piece => piece.contents.some(unit => unit.type === 'r')));
    await api.resolveAllMoves();
    assert.equal(state.board[5][5].contents[0].type, 'r', 'The Tower remains on land');
    assert.equal(state.board[5][6].contents[0].type, 'n', 'The detached unit boards the river');

    setup();
    click(5, 5);
    click(5, 6);
    assert.equal(state.movementPaths[0].length, 1, 'A normal move starts a route');
    assert.equal(state.selectedSquare.join(), '5,6', 'Next actions originate from the future square');
    click(5, 7);
    click(5, 8);
    assert.equal(state.movementPaths[0][0].steps.length, 3, 'Board clicks extend the same route');
    assert.equal(state.plans[0].length, 1, 'Future clicks must not queue multiple actions this round');
    await api.resolveAllMoves();
    assert.equal(state.round, 2);
    assert.equal(state.plans[0][0].from.join(), '5,6');
    assert.equal(state.plans[0][0].to.join(), '5,7', 'The next round queues its action automatically');
    await api.resolveAllMoves();
    assert.equal(state.plans[0][0].to.join(), '5,8');
    await api.resolveAllMoves();
    assert.equal(state.movementPaths[0].length, 0, 'Completed routes must disappear');

    setup();
    click(5, 5);
    click(5, 6);
    click(5, 5);
    assert.equal(state.movementPaths[0].length, 0, 'Clicking the actual routed piece cancels, even beside the trace endpoint');
    assert.equal(state.plans[0].length, 0);
    assert.equal(state.selectedSquare.join(), '5,5');

    setup(['p', 'b']);
    click(5, 5);
    click(5, 6);
    click(5, 7);
    assert.equal(state.movementPaths[0][0].steps[1].round, 3);
    await api.resolveAllMoves();
    assert.equal(state.plans[0].length, 0, 'Pawn route must rest during the next even round');
    await api.resolveAllMoves();
    assert.equal(state.plans[0][0].to.join(), '5,7', 'Pawn route resumes on its next odd round');
    button('btn-clear-plan');
    assert.equal(state.movementPaths[0].length, 0, 'Reset clears all future routes');
    assert.equal(state.plans[0].length, 0);

    const castle = setup(['r', 'n']);
    castle.contents[0].gate = [0, 1];
    state.selectedSquare = [5, 5];
    state.selectedHeldPiece = {
        from: [5, 5], sourceId: castle.id, unitIds: [castle.contents[1].id]
    };
    state.validMoves = [[5, 6]];
    click(5, 6);
    click(5, 7);
    assert.equal(state.movementPaths[0][0].steps.length, 2, 'A group exiting a castle can trace onward');
    await api.resolveAllMoves();
    assert.equal(state.board[5][5].contents.length, 1, 'The tower stays behind');
    assert.equal(state.plans[0][0].pieceId, 'army::unmerge::unit-1');
    assert.equal(state.plans[0][0].isUnmerge, undefined, 'The detached group must not split again');

    setup();
    api.putPieceAt(5, 7, {
        id: 'friend', player: 1, type: 'n', contents: [api.createUnit(1, 'n', 'friend-unit')]
    });
    click(5, 5);
    click(5, 6);
    click(5, 7);
    assert.ok(state.pendingPathAction, 'Future merges use a confirmation');
    button('btn-merge-cancel');
    assert.equal(state.movementPaths[0][0].steps.length, 1, 'Cancelling a future merge keeps the route intact');
    click(5, 7);
    button('btn-merge-confirm');
    assert.equal(state.movementPaths[0][0].steps[1].kind, 'merge');
    assert.equal(state.tracingPathId, null, 'A terminal merge ends tracing');
    assert.equal(state.lockedPieceIds.size, 0, 'A future merge must not lock this round’s target');
    await api.resolveAllMoves();
    assert.equal(state.plans[0][0].mergeWithPieceId, 'friend', 'The merge queues only when due');
    await api.resolveAllMoves();
    assert.equal(state.board[5][7].contents.length, 2, 'Terminal merges resolve through normal collision rules');
    assert.equal(state.movementPaths[0].length, 0);

    const raider = setup(['p', 'q']);
    raider.contents[1].resourceStockpile = { food: 1, wood: 1 };
    api.refreshResourceTotals();
    api.putPieceAt(5, 7, {
        id: 'enemy-castle', player: 2, type: 'r',
        contents: [{ ...api.createUnit(2, 'r', 'enemy-tower'), gate: [0, -1] }]
    });
    click(5, 5);
    click(5, 6);
    click(5, 7);
    assert.equal(state.movementPaths[0][0].steps.length, 1, 'Future sieges require normal cost confirmation');
    button('btn-prepare-siege');
    assert.equal(state.movementPaths[0][0].steps[1].kind, 'siege');
    assert.equal(state.movementPaths[0][0].steps[1].round, 2, 'A legal siege can occur on a Pawn rest round');
    assert.equal(state.resources[0].food, 1, 'Future siege costs are not paid while tracing');
    await api.resolveAllMoves();
    assert.equal(state.plans[0][0].to.join(), '5,7');
    await api.resolveAllMoves();
    assert.equal(state.sieges.length, 1);
    assert.equal(state.sieges[0].attackers[0].sourceSquare.join(), '5,6');
    assert.equal(state.resources[0].food, 0, 'Siege costs are paid only during resolution');
    assert.equal(state.movementPaths[0].length, 0, 'Starting a terminal siege finishes the route');

    const besieger = setup(['p']);
    api.putPieceAt(5, 4, {
        id: 'castle', player: 2, type: 'r',
        contents: [{ ...api.createUnit(2, 'r', 'tower'), gate: [0, 1] }]
    });
    state.sieges = [{ id: 'siege-test', towerSquare: [5, 4], towerTimer: 4, attackers: [{
        pieceId: besieger.id, player: 1, sourceSquare: [5, 5], timer: 1
    }] }];
    state.selectedSquare = [5, 5];
    button('btn-cancel-siege');
    assert.equal(state.sieges.length, 1, 'Siege cancellation is queued, not immediate');
    click(5, 6);
    assert.equal(state.plans[0][0].siegeCancel, true);
    assert.equal(state.movementPaths[0][0].steps[1].round, 3);
    await api.resolveAllMoves();
    assert.equal(state.sieges.length, 0, 'The siege ends during resolution');
    assert.equal(state.movementPaths[0].length, 1, 'Leave Siege retains its future route');
    assert.equal(state.plans[0].length, 0, 'Pawn still rests after leaving the siege');

    setup();
    click(5, 5);
    click(5, 6);
    click(5, 7);
    api.putPieceAt(5, 7, { id: 'enemy', player: 2, type: 'n',
        contents: [api.createUnit(2, 'n', 'enemy-unit')] });
    api.renderBoard();
    assert.equal(state.movementPaths[0][0].invalidFrom, 1);
    button('btn-finish-plan');
    assert.equal(state.movementPaths[0][0].steps.length, 1, 'Commit trims only the invalid suffix');
    assert.equal(state.plans[0].length, 1);

    setup(['r']);
    const builderCastle = state.board[5][5].contents[0];
    const otherCastle = api.createUnit(1, 'r', 'other-castle', 'Other Castle');
    api.putPieceAt(8, 8, { id: 'other', player: 1, type: 'r', contents: [otherCastle] });
    const enemyCastle = api.createUnit(2, 'r', 'hostile-castle');
    api.putPieceAt(1, 1, { id: 'enemy-castle', player: 2, type: 'r', contents: [enemyCastle] });
    state.luckyCards[0].push({ id: 'builder', type: 'builders-tax-cut' });
    const panel = getElement('lucky-cards-p1');
    const choices = element();
    const select = element();
    select.dataset = { luckySelect: 'builder' };
    select.setAttribute = (name, value) => { select[name] = value; };
    panel.querySelector = selector => selector.startsWith('[data-lucky-targets=') ? choices : select;
    const dispatchPanelClick = control => windowHandlers.click[0]({
        target: { closest(selector) {
            if (selector === '.resource-purchases, .lucky-cards') return panel;
            if (selector === '[data-lucky-select]') return control === select ? control : null;
            if (selector === '[data-lucky-place]') return control.dataset.luckyPlace ? control : null;
            if (selector === '[data-lucky-use]') return control.dataset.luckyUse ? control : null;
            return null;
        } }
    });
    dispatchPanelClick(select);
    assert.deepEqual(Array.from(api.getPendingBoardLuckyCardTargets(), target => `${target.row}:${target.column}`).sort(),
        ['5:5', '8:8'], 'Only eligible owned Castles are selectable');
    assert(getElement('board').classList.contains('selecting-lucky-target'));
    click(1, 1);
    assert.equal(state.luckyCards[0].length, 1, 'Invalid squares do not consume the card');
    assert.equal(state.selectedSquare, null, 'Invalid squares do not create movement orders');
    otherCastle.castleUpgradeLevel = 2;
    click(8, 8);
    assert.equal(state.luckyCards[0].length, 1, 'Targets that became ineligible are rejected');
    otherCastle.castleUpgradeLevel = 0;
    click(8, 8);
    assert.equal(otherCastle.castleUpgradeLevel, 1);
    assert.equal(builderCastle.castleUpgradeLevel || 0, 0);
    assert.equal(state.luckyCards[0].length, 0);
    assert(!getElement('board').classList.contains('selecting-lucky-target'));

    state.luckyCards[0].push({ id: 'builder', type: 'builders-tax-cut' });
    dispatchPanelClick(select);
    windowHandlers.keydown.forEach(handler => handler({ key: 'Escape' }));
    assert.equal(api.getPendingBoardLuckyCardTargets().length, 0);
    assert.equal(state.luckyCards[0].length, 1, 'Cancellation retains the card');
    assert(choices.classList.contains('hidden'));
    dispatchPanelClick(select);
    state.committed[0] = true;
    assert.equal(api.getPendingBoardLuckyCardTargets().length, 0, 'Commit cancels stale target selection');
    assert(!getElement('board').classList.contains('selecting-lucky-target'));
    state.committed[0] = false;

    const secondCastle = api.createUnit(1, 'r', 'second-castle', 'Second Castle');
    state.board[5][5].contents.push(secondCastle);
    dispatchPanelClick(select);
    click(5, 5);
    assert.match(getElement('piece-tooltip-units').innerHTML, /castle:unit-0/);
    assert.match(getElement('piece-tooltip-units').innerHTML, /castle:second-castle/);
    assert.equal(state.luckyCards[0].length, 1, 'Shared-square Castles require a specific choice');
    getElement('piece-tooltip-units').handlers.click({
        target: { closest(selector) { return selector === '[data-lucky-choice]' ? { dataset: { luckyChoice: 'castle:second-castle' } } : null; } },
        stopPropagation() {}
    });
    assert.equal(secondCastle.castleUpgradeLevel, 1);
    assert.equal(builderCastle.castleUpgradeLevel || 0, 0);

    state.luckyCards[0].push({ id: 'builder', type: 'builders-tax-cut' });
    state.multiplayer = true;
    context.Multiplayer.isHost = () => false;
    let request;
    context.Multiplayer.requestLuckyCard = (cardId, target) => { request = { cardId, target }; };
    dispatchPanelClick(select);
    click(8, 8);
    assert.deepEqual(request, { cardId: 'builder', target: 'castle:other-castle' });
    assert.equal(otherCastle.castleUpgradeLevel, 1, 'Clients wait for the host to apply the upgrade');
    assert.equal(state.luckyCards[0].length, 1, 'Clients wait for host confirmation');

    setup(['r', 'p', 'n']);
    const [armourCastle, armourPawn, armourHorse] = state.board[5][5].contents;
    state.luckyCards[0].push({ id: 'gift', type: 'blacksmith-gift' });
    select.dataset.luckySelect = 'gift';
    choices.classList.add('hidden');
    dispatchPanelClick(select);
    assert.deepEqual(Array.from(api.getPendingBoardLuckyCardTargets(), target => target.unit.id).sort(),
        ['unit-1', 'unit-2'], 'Blacksmith highlights only Castles with eligible units');
    click(5, 5);
    const unitPanel = getElement('piece-tooltip-units');
    const clickArmour = id => unitPanel.handlers.click({
        target: { closest: selector => selector === '[data-lucky-armour-unit]' ? { dataset: { luckyArmourUnit: id }, disabled: false } : null },
        stopPropagation() {}
    });
    assert(!getElement('piece-tooltip').classList.contains('hidden'));
    assert.match(unitPanel.innerHTML, /lucky-upgrade-target" data-lucky-armour-unit="unit-1"/);
    assert.match(unitPanel.innerHTML, /lucky-upgrade-target" data-lucky-armour-unit="unit-2"/);
    assert.match(unitPanel.innerHTML, /data-lucky-armour-unit="unit-0"[^>]* disabled/);
    assert(!choices.innerHTML.includes('armour:unit-1'), 'Unit choices are not rendered in the card menu');
    assert.equal(state.luckyCards[0].length, 1);
    clickArmour('unit-2');
    assert.equal(armourHorse.armour, 1);
    assert.equal(armourPawn.armour || 0, 0);
    assert.equal(armourCastle.armour || 0, 0);
    assert.equal(state.luckyCards[0].length, 0);

    state.luckyCards[0].push({ id: 'gift', type: 'blacksmith-gift' });
    choices.classList.add('hidden');
    dispatchPanelClick(select);
    click(5, 5);
    assert.equal(armourPawn.armour || 0, 0, 'Even a sole eligible unit requires selection');
    assert.match(unitPanel.innerHTML, /lucky-upgrade-target" data-lucky-armour-unit="unit-1"/);
    clickArmour('unit-1');
    assert.equal(armourPawn.armour, 1);
    assert.equal(state.luckyCards[0].length, 0);

    armourPawn.armour = 0;
    state.luckyCards[0].push({ id: 'gift', type: 'blacksmith-gift' });
    choices.classList.add('hidden');
    dispatchPanelClick(select);
    click(5, 5);
    armourPawn.armour = 1;
    clickArmour('unit-1');
    assert.equal(state.luckyCards[0].length, 1, 'A stale unit cannot consume the card');
    assert(getElement('piece-tooltip').classList.contains('hidden'));
    assert.equal(api.getPendingBoardLuckyCardTargets().length, 0);
    windowHandlers.keydown.forEach(handler => handler({ key: 'Escape' }));

    armourPawn.armour = 0;
    choices.classList.add('hidden');
    dispatchPanelClick(select);
    click(5, 5);
    button('btn-close-piece-tooltip');
    assert(getElement('piece-tooltip').classList.contains('hidden'));
    assert.equal(api.getPendingBoardLuckyCardTargets().length, 0, 'Closing the unit panel cancels the card');
    assert.equal(state.luckyCards[0].length, 1);
    choices.classList.add('hidden');
    dispatchPanelClick(select);
    click(5, 5);
    armourHorse.armour = 0;
    api.refreshBlacksmithUnitPanel(api.getPendingBoardLuckyCardTargets());
    assert.match(unitPanel.innerHTML, /lucky-upgrade-target" data-lucky-armour-unit="unit-2"/,
        'An open panel refreshes eligible units when the board changes');
    windowHandlers.keydown.forEach(handler => handler({ key: 'Escape' }));
    assert(getElement('piece-tooltip').classList.contains('hidden'));
    assert.equal(state.luckyCards[0].length, 1);
    armourPawn.armour = 1;
    armourHorse.armour = 1;

    state.luckyCards[0].push({ id: 'watchtower', type: 'watchtower' });
    select.dataset.luckySelect = 'watchtower';
    choices.classList.add('hidden');
    dispatchPanelClick(select);
    assert.equal(api.getPendingBoardLuckyCardTargets().length, 144);
    choices.classList.add('hidden');
    select.dataset.luckySelect = 'gift';
    dispatchPanelClick(select);
    assert.equal(api.getPendingBoardLuckyCardTargets().length, 0, 'No selection starts when all units are upgraded');
    assert(!getElement('board').classList.contains('selecting-lucky-target'), 'Switching cards cancels watchtower placement');
    assert.equal(state.luckyCards[0].length, 2);

    armourHorse.armour = 0;
    state.multiplayer = true;
    choices.classList.add('hidden');
    dispatchPanelClick(select);
    click(5, 5);
    clickArmour('unit-2');
    assert.deepEqual(request, { cardId: 'gift', target: 'armour:unit-2' });
    assert.equal(armourHorse.armour, 0, 'Clients wait for the host to upgrade armour');
    assert.equal(state.luckyCards[0].length, 2);

    setup(['r']);
    state.biomes[2][2] = 'mountain';
    api.putPieceAt(4, 4, { id: 'occupied', player: 2, type: 'p',
        contents: [api.createUnit(2, 'p', 'occupied-unit')] });
    state.luckyCards[0].push({ id: 'rebel', type: 'rebel-pawn' });
    select.dataset.luckySelect = 'rebel';
    choices.classList.add('hidden');
    dispatchPanelClick(select);
    let rebelTargets = api.getPendingBoardLuckyCardTargets();
    assert(rebelTargets.some(target => target.id === '6:6'));
    assert(!rebelTargets.some(target => ['2:2', '4:4', '5:5'].includes(target.id)));
    click(2, 2);
    click(4, 4);
    assert.equal(state.luckyCards[0].length, 1, 'Invalid squares retain the rebellion card');
    api.putPieceAt(6, 6, { id: 'new-occupant', player: 2, type: 'p',
        contents: [api.createUnit(2, 'p', 'new-occupant-unit')] });
    click(6, 6);
    assert.equal(state.luckyCards[0].length, 1, 'A newly occupied square is rejected');
    state.board[6][6] = null;
    click(6, 6);
    assert.equal(state.board[6][6].player, 0);
    assert.equal(state.board[6][6].type, 'p');
    assert.equal(state.luckyCards[0].length, 0);

    state.luckyCards[0].push({ id: 'rebel', type: 'rebel-pawn' });
    choices.classList.add('hidden');
    dispatchPanelClick(select);
    windowHandlers.keydown.forEach(handler => handler({ key: 'Escape' }));
    assert.equal(api.getPendingBoardLuckyCardTargets().length, 0);
    assert.equal(state.luckyCards[0].length, 1);
    choices.classList.add('hidden');
    dispatchPanelClick(select);
    dispatchPanelClick(select);
    assert.equal(api.getPendingBoardLuckyCardTargets().length, 0, 'Clicking the card again cancels selection');

    state.multiplayer = true;
    choices.classList.add('hidden');
    dispatchPanelClick(select);
    click(7, 7);
    assert.deepEqual(request, { cardId: 'rebel', target: '7:7' });
    assert.equal(state.board[7][7], null, 'A client waits for the host to place the rebel');
    assert.equal(state.luckyCards[0].length, 1);

    setup(['r', 'p']);
    state.luckyCards[0].push({ id: 'gift', type: 'blacksmith-gift' }, { id: 'rebel', type: 'rebel-pawn' });
    choices.classList.add('hidden');
    select.dataset.luckySelect = 'gift';
    dispatchPanelClick(select);
    assert.equal(api.getPendingBoardLuckyCardTargets()[0].unit.id, 'unit-1');
    choices.classList.add('hidden');
    select.dataset.luckySelect = 'rebel';
    dispatchPanelClick(select);
    assert(api.getPendingBoardLuckyCardTargets().some(target => target.id === '7:7'),
        'Selecting a different board-target card switches modes');
    click(7, 7);
    assert.equal(state.board[7][7].type, 'p');
    assert(state.luckyCards[0].some(card => card.id === 'gift'));

    setup(['b', 'b']);
    state.luckyCards[0].push({ id: 'veil', type: 'bishop-invisibility' });
    select.dataset.luckySelect = 'veil';
    choices.classList.add('hidden');
    dispatchPanelClick(select);
    click(5, 5);
    assert.match(unitPanel.innerHTML, /data-lucky-choice="unit-0"/);
    assert.match(unitPanel.innerHTML, /data-lucky-choice="unit-1"/);
    unitPanel.handlers.click({
        target: { closest: selector => selector === '[data-lucky-choice]' ? { dataset: { luckyChoice: 'unit-1' } } : null },
        stopPropagation() {}
    });
    assert.equal(state.board[5][5].contents[1].invisibleUntilRound, state.round + 5);
    assert.equal(state.board[5][5].contents[0].invisibleUntilRound, undefined);

    setup(['p']);
    state.round = 2;
    state.luckyCards[0].push({ id: 'march', type: 'force-march' });
    select.dataset.luckySelect = 'march';
    choices.classList.add('hidden');
    dispatchPanelClick(select);
    assert.equal(api.getPendingBoardLuckyCardTargets()[0].piece.id, 'army');
    click(5, 5);
    assert.equal(state.forceMarch[0][0].pieceId, 'army');

    setup(['k']);
    state.fogSight = 'large';
    const enemyUnit = api.createUnit(2, 'n', 'harass-unit');
    api.putPieceAt(5, 6, { id: 'hostile-army', player: 2, type: 'n', contents: [enemyUnit] });
    state.luckyCards[0].push({ id: 'harass', type: 'harass' });
    select.dataset.luckySelect = 'harass';
    choices.classList.add('hidden');
    dispatchPanelClick(select);
    assert(api.getPendingBoardLuckyCardTargets().some(target => target.piece.id === 'hostile-army'));
    click(5, 6);
    assert(state.retreating[1].some(entry => entry.contents.some(unit => unit.id === 'harass-unit')));

    setup(['r']);
    state.luckyCards[0].push({ id: 'stop', type: 'immobilize' });
    select.dataset.luckySelect = 'stop';
    choices.classList.add('hidden');
    dispatchPanelClick(select);
    assert(getElement('card-p2').classList.contains('lucky-player-target'));
    assert(!getElement('card-p1').classList.contains('lucky-player-target'));
    const playerTarget = getElement('card-p2');
    playerTarget.id = 'card-p2';
    windowHandlers.click[1]({
        target: { closest: selector => selector === '.player-card' ? playerTarget : null },
        preventDefault() {}, stopPropagation() {}
    });
    assert.equal(state.immobilizedUntilRound[1], state.round + 1);
    assert(!playerTarget.classList.contains('lucky-player-target'));

    setup(['r']);
    const retreat = { id: 'retreat-1', player: 1, contents: [api.createUnit(1, 'p', 'retreat-unit')], reentryRound: 10 };
    state.retreating[0] = [retreat];
    state.luckyCards[0].push({ id: 'rally', type: 'rally-home' });
    select.dataset.luckySelect = 'rally';
    choices.classList.add('hidden');
    dispatchPanelClick(select);
    api.realRenderRetreatTable();
    assert.match(getElement('retreat-p1').innerHTML, /class="retreat-entry lucky-retreat-target" data-lucky-retreat="retreat-1"/);
    const retreatTarget = { dataset: { luckyRetreat: 'retreat-1' } };
    windowHandlers.click[1]({
        target: { closest: selector => selector === '[data-lucky-retreat]' ? retreatTarget : null },
        preventDefault() {}, stopPropagation() {}
    });
    assert.equal(retreat.reentryRound, state.round);

    setup(['r']);
    state.luckyCards[0].push({ id: 'watchtower', type: 'watchtower' });
    select.dataset.luckySelect = 'watchtower';
    choices.classList.add('hidden');
    dispatchPanelClick(select);
    click(6, 6);
    assert.equal(state.watchtowers[0].row, 6);
    assert.equal(state.watchtowers[0].column, 6);

    setup(['r']);
    api.putPieceAt(1, 4, { id: 'enemy-tower', player: 2, type: 'r',
        contents: [api.createUnit(2, 'r', 'enemy-tower-unit')] });
    state.provinceFoodOwners[1] = 2;
    state.provinceFood[1] = 5;
    state.luckyCards[0].push({ id: 'sabotage', type: 'sabotage' });
    select.dataset.luckySelect = 'sabotage';
    choices.classList.add('hidden');
    dispatchPanelClick(select);
    assert.equal(api.getPendingBoardLuckyCardTargets().length, 9);
    click(2, 5);
    assert.equal(state.provinceFood[1], 3);

    setup(['r']);
    state.multiplayer = true;
    state.luckyCards[0].push({ id: 'stop', type: 'immobilize' });
    select.dataset.luckySelect = 'stop';
    choices.classList.add('hidden');
    dispatchPanelClick(select);
    windowHandlers.click[1]({
        target: { closest: selector => selector === '.player-card' ? playerTarget : null },
        preventDefault() {}, stopPropagation() {}
    });
    assert.deepEqual(request, { cardId: 'stop', target: 2 });
    assert.equal(state.immobilizedUntilRound[1], 0);

    setup(['r']);
    state.luckyCards[0].push({ id: 'stop', type: 'immobilize' });
    select.dataset.luckySelect = 'stop';
    choices.classList.add('hidden');
    dispatchPanelClick(select);
    state.committed[0] = true;
    windowHandlers.click[1]({
        target: { closest: selector => selector === '.player-card' ? playerTarget : null },
        preventDefault() {}, stopPropagation() {}
    });
    assert.equal(state.immobilizedUntilRound[1], 0);
    assert.equal(state.luckyCards[0].length, 1, 'Stale player selection does not consume a card');
    assert(!playerTarget.classList.contains('lucky-player-target'));
    console.log('Path tracing click flow, splits, merges, rest turns, siege exit and commitment checks passed.');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
