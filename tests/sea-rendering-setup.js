// Run with: node tests/sea-rendering-setup.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function element() {
    const el = {
        children: [], dataset: {}, handlers: {}, value: '', checked: false, disabled: false,
        style: { setProperty(name, value) { this[name] = value; } },
        className: '', title: '',
        classList: { values: new Set(), add(...names) { names.forEach(name => this.values.add(name)); } },
        appendChild(child) { child.parentElement = this; this.children.push(child); },
        setAttribute(name, value) { this[name] = value; },
        addEventListener(name, handler) { this.handlers[name] = handler; },
        querySelector() { return null; }, querySelectorAll() { return []; },
        set innerHTML(value) { this.html = value; this.children = []; },
        get innerHTML() { return this.html || ''; }
    };
    return el;
}
const elements = new Map();
const getElement = id => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
};
for (const prefix of ['mp-', 'custom-']) {
    getElement(`${prefix}sea-enabled`).checked = true;
    getElement(`${prefix}sea-shape`).value = 'island';
}
const boardEl = element();
const customSetupBoardEl = element();
const status = element();
const map = {
    size: 2, bounds: { left: -2, top: -2, width: 6, height: 6 },
    cells: Array.from({ length: 6 }, (_, id) => ({ id, unitSize: 1 }))
};
const refs = id => id < 4 ? [Math.floor(id / 2), id % 2] : [2, id - 4];
const mapCalls = [];
const resourceCalls = [];
const unit = { type: 'q', name: 'Queen' };
const ship = { id: 'ship', player: 1, type: 'q', contents: [unit] };
const starting = {
    mapSeed: 'coast', seaEnabled: true, seaShape: 'peninsula', seaBoard: [ship, null],
    board: [[null, null], [null, null]], biomes: [['plains', 'river'], ['forest', 'hill']],
    provinceResources: Array.from({ length: 16 }, () => []),
    provinceDistribution: 'legacy', provinceSizeVariety: 'same'
};
const state = {
    ...starting, boardSize: 2, turnIndex: 0, phase: 'GAME_OVER', plans: [[]],
    validMoves: [[2, 0]], selectedSquare: [2, 0], customSetupBoard: starting.board,
    activePlayers: [true, true], provinceFoodOwners: [], provinceFood: [], round: 1
};
const clicked = [];
const popup = [];
const context = vm.createContext({
    console, document: { createElement: element, getElementById: getElement },
    window: { addEventListener() {} }, setTimeout, clearTimeout,
    gameState: state, boardEl, customSetupBoardEl, customSetupStatusEl: status,
    customMapPreview: { starting, seed: 'coast' }, closeBoardResourcePopup: null,
    getTerritoryMap(...args) { mapCalls.push(args); return map; },
    getRiverDisplayMap: value => value, territoryIdToRef: refs,
    prepareTerritoryBoard() {},
    positionTerritorySquare(square, r, c) { square.dataset.row = String(r); square.dataset.column = String(c); },
    getTerritoryPieceSize: () => 1, coordsToNotation: (r, c) => `T${r}:${c}`,
    getFogVisibility: () => [[true, true], [true, true], [true, false]],
    getBiome: (r, c) => r === 2 ? 'sea' : starting.biomes[r][c],
    isWaterBiome: biome => ['river', 'sea'].includes(biome),
    getProvinceOwners: () => [1], getProvinceIndex: () => 0,
    renderProvinceResource: (_, r, c) => resourceCalls.push([r, c]),
    getHighlightedPlayer: () => 1, getVisiblePiece: (r, c) => r === 2 && c === 0 ? ship : null,
    getVisiblePieces: (r, c) => r === 2 && c === 0 ? [ship] : [],
    getSiegeAtSquare: () => null, getSiegeForAttacker: () => null,
    isMercenaryActionBlocked: () => false,
    getPieceContents: piece => piece.contents, getUnitDisplayClass: () => 'piece-p1',
    getRoutedStacks: () => 0, getRoutedStats: () => '', isPrisoner: () => false, isRiverTransitioning: () => false,
    getUnitDisplayName: unit => unit.name, getProvinceResources: () => [],
    isTowerPiece: () => false, isMercenary: () => false, isCapitalTower: () => false,
    isPawnRestTurn: () => false, getPendingHeldIndices: () => new Set(),
    renderRetreatTable() {}, getUnitName: unit => unit.name,
    refreshCustomMapPreview() { context.refreshes = (context.refreshes || 0) + 1; },
    handleSquareClick: (...args) => clicked.push(args),
    handleSquarePopup: (...args) => popup.push(args),
    getAllPlannedMoves: () => [{ from: [0, 1], to: [2, 0] }],
    getPlanArrowKind: () => 'green', getTerritoryCenter: ([r, c]) => ({ x: r === 2 ? -1 : c, y: r }),
    planArrowsEl: element(), PIECE_SVGS: { q: 'queen-icon', boat: 'boat-icon' },
    PLAYERS: [{}, {}], BOARD_SIZES: [2], RESOURCE_TYPES: [],
    REBEL_PLAYER_ID: 9, getLegacyProvinceIndex: () => 0
});
for (const name of ['setup-utils', 'board-renderer', 'plan-renderer', 'board-setup', 'setup-actions', 'setup-renderer']) {
    vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context);
}

context.renderBoard();
assert.equal(boardEl.children.length, 6, 'Render all land and sea cells');
const sea = boardEl.children[4];
assert.match(sea.className, /biome-sea/);
assert(!sea.className.includes('zone-p'), 'Sea has no province ownership');
assert(sea.classList.values.has('sq-selected') && sea.classList.values.has('sq-valid'));
assert.equal(sea.children.find(child => child.className.includes('territory-army')).innerHTML, 'boat-icon');
assert(sea.children.some(child => child.className === 'held-count'), 'Boats have a stack badge');
assert.match(boardEl.children[5].className, /sq-fog/, 'Sea obeys fog visibility');
assert(resourceCalls.every(([r]) => r < 2), 'Sea has no resource badges');
assert.equal(context.planArrowsEl.viewBox, '-2 -2 6 6', 'Arrows use full drawable bounds');
assert.match(context.planArrowsEl.innerHTML, /x2="-1"/, 'Routes can reach external sea centers');

context.bindBoardInteractions();
sea.closest = selector => selector === '.square' ? sea : null;
const target = { closest: selector => selector === '.square' ? sea : null };
boardEl.handlers.click({ target });
boardEl.handlers.contextmenu({ target, preventDefault() {} });
assert.deepEqual(clicked[0].slice(0, 2), [2, 0], 'Click passes explicit sea reference');
assert.deepEqual(popup[0].slice(0, 2), [2, 0], 'Popup passes explicit sea reference');
sea.dataset.column = '8';
boardEl.handlers.click({ target });
assert.deepEqual(clicked[1].slice(0, 2), [2, 8], 'Interaction does not derive reference from child position');

resourceCalls.length = 0;
const preview = element();
context.renderMapPreview(preview, starting, 2);
assert.equal(preview.children.length, 6);
assert.match(preview.children[4].className, /biome-sea/);
assert(resourceCalls.every(([r]) => r < 2));
assert.deepEqual(mapCalls.at(-1).slice(-3), [true, 'peninsula', 'square'], 'Preview uses map-owned Sea settings');
context.renderCustomSetupBoard();
assert.equal(customSetupBoardEl.children.length, 6);
customSetupBoardEl.children[4].handlers.click();
assert.match(status.innerText, /read-only/);
context.placeCustomPiece(2, 0);
assert.match(status.innerText, /only be placed on land/);
assert.equal(state.customSetupBoard.length, 2, 'Sandbox never writes a logical sea row into land storage');

const legacy = context.normalizeSavedSetup({ activePlayers: [true, true], board: starting.board, map: {
    ...starting, seaEnabled: undefined, seaShape: undefined, seaBoard: undefined
} });
assert.equal(legacy.map.seaEnabled, false, 'Old saved maps migrate to Sea off');
assert.equal(legacy.map.seaShape, 'island');
context.initializeCustomSeaSettings(starting);
assert.equal(state.seaShape, 'peninsula');
assert.equal(getElement('custom-sea-shape').value, 'peninsula', 'Loading keeps saved coastline, not lobby choice');
context.initializeCustomSeaSettings(null, true);
assert.equal(state.seaEnabled, false);
assert.equal(getElement('custom-sea-shape').disabled, true);
context.initializeCustomSeaSettings();
assert.equal(state.seaEnabled, true, 'New custom maps use lobby Sea default');
getElement('custom-sea-shape').value = 'peninsula';
context.updateCustomSeaSettings();
assert.equal(starting.seaShape, 'peninsula');
assert.equal(context.refreshes, 1);
assert.equal(context.isValidSeaSetupSettings({ seaEnabled: 'true' }), false);
assert.equal(context.isValidSeaSetupSettings({ seaShape: 'south' }), false);
assert.equal(context.isValidSeaSetupSettings({ seaBoard: [ship] }), false, 'Reject unsupported sandbox sea armies, never drop them');
assert.equal(context.isValidSeaSetupSettings({ seaBoard: [null], seaEnabled: true }), true);
assert.equal(context.isValidCustomMap({ ...starting, seaShape: 'south' }, 2), false);
assert.equal(context.isValidSavedSetup({ activePlayers: [true, true], board: starting.board,
    sandbox: true, seaBoard: [ship] }), false);
map.provinceCells = [0, -1, 0, 0];
map.cells[1].biome = 'sea';
starting.biomes[0][1] = 'sea';
starting.mapShape = state.mapShape = 'irregular-mainland';
getElement('custom-map-seed').value = 'coast';
resourceCalls.length = 0;
context.renderBoard();
assert.match(boardEl.children[1].className, /biome-sea/);
assert(!boardEl.children[1].className.includes('zone-p'));
assert(!resourceCalls.some(([r, c]) => r === 0 && c === 1));
context.renderCustomSetupBoard();
customSetupBoardEl.children[1].handlers.click();
assert.match(status.innerText, /read-only/);
assert.equal(state.customSetupBoard[0][1], null, 'Interior sea cannot be edited');
console.log('Sea rendering, explicit interactions, preview, and saved setup checks passed.');
