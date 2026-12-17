// Run with: node tests/sea-network-bots.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({
    console, $: () => ({ innerText: '' }),
    getPendingResourceTrades: () => [], makeIntelPlan: value => value
});
for (const name of ['constants', 'models', 'game-state', 'map-geometry', 'board-utils', 'setup-utils',
    'battle-rules', 'bot-observation', 'bot-players']) {
    vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context);
}
const source = fs.readFileSync('js/multiplayer.js', 'utf8');
const extract = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
vm.runInContext(`
    const m = { started: true, roster: [], count: 2, code: 'sea', gameId: 1 };
    const gameState = new GameState();
    ${extract('    function buildSync(', '\n    function syncTo(')}
    ${extract('    function isValidSeaSnapshot(', '\n    function applySync(')}
    gameState.reset();
    Object.assign(gameState, {
        boardSize: 12, seaEnabled: true, seaShape: 'peninsula', mapSeed: 'sea-network-bot',
        provinceDistribution: 'legacy', provinceSizeVariety: 'same',
        board: Array.from({ length: 12 }, () => Array(12).fill(null)),
        biomes: Array.from({ length: 12 }, () => Array(12).fill('plains')),
        activePlayers: [true, true, false, false], eliminated: [false, false, true, true],
        phase: 'PLANNING', round: 1, fogSight: 'small', turnIndex: 0,
        diplomacy: [{ players: [0, 1], status: 'war' }]
    });
    const map = getTerritoryMap();
    gameState.seaBoard = Array(map.cells.length - 144).fill(null);
    const own = { id: 'boat', player: 1, type: 'p', contents: [
        { id: 'pawn', player: 1, type: 'p', riverTransit: { phase: 'embarking', readyRound: 2 },
            resourceStockpile: { gold: 19 } },
        { id: 'prisoner', player: 2, type: 'n', prisonerOf: 1 }
    ] };
    gameState.seaBoard[0] = own;
    const hidden = map.cells.slice(144).map(cell => territoryIdToRef(cell.id, map))
        .find(ref => getTerritoryDistance([12, 0], ref, map) > 2);
    if (!hidden) throw new Error('Fixture needs a concealed offshore enemy.');
    gameState.seaBoard[hidden[1]] = {
        id: 'secret-boat', player: 2, type: 'q',
        contents: [{ id: 'secret-unit', player: 2, type: 'q', resourceStockpile: { gold: 99 } }]
    };
    const next = getTerritoryNeighbors(12, 0, map).find(ref => ref[0] === 12);
    gameState.plans[0] = [{ pieceId: 'boat', from: [12, 0], to: next }];
    gameState.plans[1] = [{ pieceId: 'secret-boat', from: hidden, to: hidden }];
    gameState.movementPaths[0] = [{ pieceId: 'boat', steps: [{ from: [12, 0], to: next }] }];
    gameState.movementPaths[1] = [{ pieceId: 'secret-boat', steps: [] }];
    this.api = { buildSync, isValidSeaSnapshot, getBotObservation, hidden, map, gameState };
`, context);
const { api } = context;
const sync = api.buildSync(0);
assert.equal(sync.game.seaEnabled, true);
assert.equal(sync.game.seaShape, 'peninsula');
assert.equal(sync.game.seaBoard.length, api.map.cells.length - 144);
assert.equal(sync.game.seaBoard[0].contents[0].riverTransit.readyRound, 2);
assert.equal(sync.game.seaBoard[0].contents[1].prisonerOf, 1);
assert.equal(sync.game.seaBoard[0].contents[0].resourceStockpile, undefined);
assert.equal(sync.game.seaBoard[api.hidden[1]].contents[0].resourceStockpile, undefined);
assert.equal(sync.myPaths.length, 1);
assert.equal(sync.myPaths[0].pieceId, 'boat');
assert(api.isValidSeaSnapshot(sync.game, sync), 'Reconnect sea snapshot matches deterministic topology');
assert(!api.isValidSeaSnapshot({ ...sync.game, seaShape: 'invalid' }));
assert(!api.isValidSeaSnapshot({ ...sync.game, seaEnabled: 'true' }));
assert(!api.isValidSeaSnapshot({ ...sync.game, seaBoard: [] }));
assert(!api.isValidSeaSnapshot({ ...sync.game, seaEnabled: false }));
const castleAtSea = JSON.parse(JSON.stringify(sync.game));
castleAtSea.seaBoard[0].contents[0].type = 'r';
assert(!api.isValidSeaSnapshot(castleAtSea), 'Sea cannot contain castles');
const invalidDestination = JSON.parse(JSON.stringify(sync.game));
invalidDestination.seaBoard[0].contents[0].riverTransit.destination = [12, 9999];
assert(!api.isValidSeaSnapshot(invalidDestination), 'Reconnect rejects nonexistent automatic departures');
assert(!api.isValidSeaSnapshot(sync.game, { myPlan: [{ from: [12, 0], to: [12, 9999] }] }));
assert(!api.isValidSeaSnapshot(sync.game, { myPaths: [{ steps: [{ from: [12, 9999], to: [0, 0] }] }] }));
const legacy = { ...sync.game };
delete legacy.seaEnabled;
delete legacy.seaShape;
delete legacy.seaBoard;
assert(api.isValidSeaSnapshot(legacy), 'Legacy snapshot metadata migrates to land-only geometry');
assert(!api.isValidSeaSnapshot(legacy, sync), 'Legacy topology rejects new sea references');
const view = api.getBotObservation(1);
assert.equal(view.seaEnabled, true);
assert.equal(view.seaShape, 'peninsula');
assert.equal(view.seaBoard[0][0].id, 'boat');
assert.equal(view.seaBoard[api.hidden[1]].length, 0, 'Hidden offshore armies stay absent from bot observations');
assert.equal(view.seaBoard[0][0].contents[0].resourceStockpile, undefined);
view.seaBoard[0][0].contents[0].riverTransit.phase = 'changed';
assert.equal(api.gameState.seaBoard[0].contents[0].riverTransit.phase, 'embarking');
vm.runInContext(`
    gameState.mapShape = 'irregular-mainland';
    const irregular = getTerritoryMap();
    gameState.biomes = gameState.board.map((row, r) => row.map((_, c) =>
        irregular.provinceCells[r * gameState.boardSize + c] < 0 ? 'sea' : 'plains'));
    gameState.seaBoard = Array(irregular.cells.length - 144).fill(null);
    gameState.plans = gameState.plans.map(() => []);
    gameState.movementPaths = gameState.movementPaths.map(() => []);
    const seaId = irregular.provinceCells.findIndex(p => p < 0);
    gameState.board[Math.floor(seaId / 12)][seaId % 12] = {
        id: 'interior-boat', player: 1, type: 'p',
        contents: [{ id: 'interior-pawn', player: 1, type: 'p' }]
    };
    this.interior = [Math.floor(seaId / 12), seaId % 12];
`, context);
const irregularSync = api.buildSync(0);
assert.equal(irregularSync.game.mapShape, 'irregular-mainland');
assert(api.isValidSeaSnapshot(irregularSync.game, irregularSync));
const irregularView = api.getBotObservation(1);
assert.equal(irregularView.mapShape, 'irregular-mainland');
assert.equal(irregularView.biomes[context.interior[0]][context.interior[1]], 'sea');
assert.equal(irregularView.board[context.interior[0]][context.interior[1]][0].id, 'interior-boat');
const badInterior = JSON.parse(JSON.stringify(irregularSync.game));
badInterior.board[context.interior[0]][context.interior[1]].contents[0].type = 'r';
assert(!api.isValidSeaSnapshot(badInterior), 'Interior sea rejects towers in snapshots');
const badTerrain = JSON.parse(JSON.stringify(irregularSync.game));
badTerrain.biomes[context.interior[0]][context.interior[1]] = 'plains';
assert(!api.isValidSeaSnapshot(badTerrain), 'Snapshot terrain must match the generated mask');
assert(!api.isValidSeaSnapshot({ ...irregularSync.game, mapShape: 'invalid' }));
console.log('Sea snapshot, reconnect validation, privacy and bot observation checks passed.');
