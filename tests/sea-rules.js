// Run with: node tests/sea-rules.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
function element() {
    const classes = new Set();
    return {
        children: [], style: {}, dataset: {}, innerText: '', innerHTML: '',
        classList: {
            add: name => classes.add(name), remove: name => classes.delete(name),
            contains: name => classes.has(name), toggle() {}
        },
        addEventListener() {}, appendChild(child) { this.children.push(child); },
        querySelector() { return element(); }, querySelectorAll() { return []; },
        setAttribute() {}, getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; }
    };
}
const elements = new Map();
const context = vm.createContext({
    console, document: {
        getElementById(id) { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); },
        createElement: element, querySelector: element, querySelectorAll: () => []
    },
    window: { addEventListener() {} }, setTimeout(callback) { callback(); }, clearTimeout() {},
    Multiplayer: {
        isPendingCommit: () => false, refreshControls() {}, isHost: () => true,
        getMyIndex: () => 0, syncAlliedState() {}, beginNextRound() {}, onBoardRendered() {},
        getBadge: () => ({ text: '', ready: false })
    },
    saveCustomSetup() {}, renderStartingPositionSelection() {}
});
for (const name of [
    'constants', 'models', 'game-state', 'planning-timer', 'setup-utils', 'map-geometry',
    'board-utils', 'capital-rules', 'movement-rules', 'planning-rules', 'battle-rules',
    'siege-rules', 'retreat-rules', 'prisoner-rules', 'objective-rules', 'mission-rules',
    'board-renderer', 'resource-purchases', 'status-ui', 'battle-ui', 'province-food',
    'allied-resolution', 'path-planning', 'mercenaries', 'game'
]) vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context, { filename: name });
vm.runInContext(`
    renderBoard = () => {};
    renderPlanArrows = () => {};
    logAction = () => {};
    logRoundHeader = () => {};
    animatePlannedMovements = async () => {};
    wait = async () => {};
    updatePlayerCards = () => {};
    updateRoundDisplay = () => {};
    setBattleTarget = () => {};
    clearBattleTarget = () => {};
`, context);
const api = vm.runInContext(`({
    state: gameState, getTerritoryMap, territoryIdToRef, getPiecesAt, getPieceAt, putPieceAt,
    createUnit, getPieceContents, getBiome, getValidMovesForPiece, resolveAllMoves,
    canMoveWholePiece, canMoveHeldUnit, detachHeldGroup, getBattleCandidateData,
    decideCapture,
    getFogVisibility, isConcealedPiece, pathNeedsRest, getPathScheduleRound,
    isRiverEmbarkation, isRiverDisembarkation, getRiverDepartures, sanitizeMovementPaths
})`, context);
function reset() {
    const state = api.state;
    state.reset();
    state.boardSize = 12; state.mapSeed = 'sea-rules';
    state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
    state.biomes = Array.from({ length: 12 }, () => Array(12).fill('plains'));
    state.seaBoard = Array(api.getTerritoryMap().cells.length - 144).fill(null);
    state.activePlayers = [true, true, false, false, false, false, false, false];
    state.fogSight = 'small'; state.victoryPoints = 999; state.defeatPoints = -999;
    return state;
}
const boat = (id = 'boat', player = 1, types = ['p', 'n']) => ({
    id, player, type: types[0], contents: types.map((type, i) => api.createUnit(player, type, `${id}-${i}`))
});
async function round(from = null, to = null, piece = null) {
    if (from) api.state.plans[piece.player - 1].push({
        pieceId: piece.id, from, to, pieceType: piece.type, contents: api.getPieceContents(piece)
    });
    let settled = false, failure;
    const resolution = api.resolveAllMoves().then(
        () => { settled = true; }, error => { failure = error; settled = true; });
    for (let step = 0; step < 100 && !settled; step++) {
        await new Promise(resolve => setImmediate(resolve));
        const pending = api.state.pendingCapture;
        if (pending) for (const unit of [...pending.contents]) {
            assert(api.decideCapture(pending.player, pending.id, unit.id, 'keep'));
        }
        const start = elements.get('btn-start-battle'), proceed = elements.get('btn-proceed-battle');
        if (!start.classList.contains('hidden')) start.onclick?.();
        if (!api.state.pendingCapture && !proceed.classList.contains('hidden')) proceed.onclick?.();
    }
    assert(settled, 'Real Sea resolution completes without an unanswered battle prompt');
    await resolution;
    if (failure) throw failure;
}
async function run() {
    let state = reset();
    const map = api.getTerritoryMap();
    const inner = map.cells.find(cell => cell.seaLayer === 1);
    const sea = api.territoryIdToRef(inner.id, map);
    const land = api.territoryIdToRef(inner.neighbors.find(id => id < 144), map);
    const outer = api.territoryIdToRef(inner.neighbors.find(id => map.cells[id].seaLayer === 2), map);
    let army = boat();
    api.putPieceAt(...land, army);
    assert(api.getValidMovesForPiece(...land).some(ref => ref.join() === sea.join()));
    await round(land, sea, army);
    assert.equal(api.getPiecesAt(...sea).length, 0, 'Embarkation waits on the bank');
    army = api.getPieceAt(...land, 1);
    assert.equal(army.contents[0].riverTransit.phase, 'embarking');
    assert(!api.canMoveWholePiece(army, [], true), 'Force March cannot bypass embarkation');
    assert(!api.canMoveHeldUnit(army.contents[1]), 'Splitting cannot bypass embarkation');
    await round();
    army = api.getPieceAt(...sea, 1);
    assert(army && !army.contents.some(unit => unit.riverTransit), 'Automatic departure reaches playable sea');
    assert.equal(api.getPiecesAt(...land).length, 0);
    await round(sea, outer, army);
    army = api.getPieceAt(...outer, 1);
    assert(army, 'Second sea layer is navigable');
    assert(api.canMoveWholePiece(army), 'Sea pawns move on even rounds');
    assert(!api.pathNeedsRest(army.contents, state.round, outer));
    await round(outer, sea, army);
    army = api.getPieceAt(...sea, 1);
    assert(!army.contents.some(unit => unit.riverTransit), 'Sea-layer crossings never wait');
    const friend = boat('land-friend', 1, ['q']);
    api.putPieceAt(...land, friend);
    await round(sea, land, army);
    const waiting = api.getPiecesAt(...land).find(piece => piece.id === army.id);
    assert.equal(api.getPiecesAt(...land).length, 2, 'Landing boat remains separate while waiting');
    assert.equal(waiting.contents[0].riverTransit.phase, 'disembarking');
    await round();
    assert.equal(api.getPiecesAt(...land).length, 1);
    assert.equal(api.getPieceAt(...land).contents.length, 3, 'Completed landing merges without lost units');

    state = reset();
    state.biomes[land[0]][land[1]] = 'river';
    army = boat();
    api.putPieceAt(...land, army);
    assert(!api.isRiverEmbarkation(land, sea) && !api.isRiverDisembarkation(sea, land));
    await round(land, sea, army);
    army = api.getPieceAt(...sea, 1);
    assert(army && !army.contents.some(unit => unit.riverTransit));
    await round(sea, land, army);
    assert(api.getPieceAt(...land, 1), 'River mouths connect in both directions without waits');
    assert.equal(api.getPathScheduleRound({ steps: [{ from: land, to: sea, round: 1 }] }, army.contents), 2);

    state = reset();
    army = boat('prisoners', 1, ['p']);
    Object.assign(army.contents[0], { prisonerOf: 1, originalPlayer: 2 });
    const blocker = boat('blocker', 2, ['p']);
    Object.assign(blocker.contents[0], { prisonerOf: 2, originalPlayer: 1 });
    api.putPieceAt(...land, army);
    await round(land, sea, army);
    api.putPieceAt(...sea, blocker);
    await round();
    assert.equal(api.getPieceAt(...land, 1).contents[0].riverTransit.phase, 'embarking',
        'Rejected prisoner collision retains the waiting boat');
    assert.equal(api.getPieceAt(...sea, 2).id, blocker.id);
    vm.runInContext(`removePieceAt(${sea[0]}, ${sea[1]}, 'blocker')`, context);
    await round();
    assert.equal(api.getPieceAt(...sea, 1).id, army.id, 'Blocked embarkation retries without duplication');
    assert.equal(api.getPiecesAt(...land).length, 0);

    state = reset();
    army = boat('captor');
    api.putPieceAt(...sea, army);
    const rival = boat('rival', 2, ['p']);
    api.putPieceAt(...outer, rival);
    const battleMath = vm.runInContext('Math', context);
    const originalRandom = battleMath.random;
    let rolls = 0;
    battleMath.random = () => { const index = rolls++; return index === 1 || index === 2 ? 0.99 : 0; };
    try {
        await round(sea, outer, army);
    } finally {
        battleMath.random = originalRandom;
    }
    const captured = api.getPieceAt(...outer, 1);
    assert(captured && captured.contents.some(unit => unit.prisonerOf === 1 && unit.id === 'rival-0'),
        'Actual Sea combat preserves survivors and captures in sea storage');
    assert.equal(api.getPiecesAt(...sea).length, 0);
    assert(!api.getPieceAt(...outer, 2));

    state = reset();
    army = boat();
    api.putPieceAt(...sea, army);
    const distant = map.cells.filter(cell => cell.biome === 'sea').find(cell => {
        const visible = api.getFogVisibility(1);
        const ref = api.territoryIdToRef(cell.id, map);
        return !visible[ref[0]][ref[1]];
    });
    assert(distant);
    const hiddenRef = api.territoryIdToRef(distant.id, map), enemy = boat('hidden', 2);
    api.putPieceAt(...hiddenRef, enemy);
    assert(api.isConcealedPiece(enemy, ...hiddenRef, 1));
    assert(api.getFogVisibility(1)[sea[0]][sea[1]]);
    const candidate = (piece, from, to) => ({
        player: piece.player, pieceId: piece.id, contents: piece.contents, from, to
    });
    const battle = { type: 'TARGET', targetSquare: sea, candidates: [
        candidate(boat('large', 1, ['p', 'p', 'k']), outer, sea),
        candidate(boat('small', 2, ['q']), sea, sea)
    ] };
    assert.deepEqual(Array.from(api.getBattleCandidateData(battle), entry => entry.probability), [0.5, 0.5]);
    const swap = { type: 'SWAP', candidates: [
        candidate(boat('one', 1), sea, outer), candidate(boat('two', 2, ['q']), outer, sea)
    ] };
    assert.deepEqual(Array.from(api.getBattleCandidateData(swap), entry => entry.probability), [0.5, 0.5]);
    assert.equal(api.sanitizeMovementPaths(1, [{
        pieceId: army.id, unitIds: army.contents.map(unit => unit.id), signature: 'invalid',
        steps: [{ from: sea, to: [12, state.seaBoard.length], kind: 'move', round: state.round }]
    }]), null, 'Nonexistent offshore references are rejected');
    console.log('Sea round resolution, two-layer sailing, river mouths, landing merges, fog and battles passed.');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
