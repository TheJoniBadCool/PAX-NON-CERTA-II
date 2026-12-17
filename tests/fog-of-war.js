// Run with: node tests/fog-of-war.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
function element() {
    const node = {
        children: [], className: '', title: '', innerText: '',
        style: { setProperty(name, value) { this[name] = value; } },
        appendChild(child) { this.children.push(child); },
        setAttribute(name, value) { this[name] = value; },
        set innerHTML(value) { this.children = []; this.html = value; }
    };
    node.classList = { add(name) { node.className += ` ${name}`; } };
    return node;
}
const boardEl = element();
boardEl.parentElement = element();
const context = vm.createContext({
    console, document: { createElement: element }, boardEl,
    logAction() {}, renderPlanArrows() {}, renderRetreatTable() {}
});
for (const name of ['constants', 'models', 'game-state', 'setup-utils', 'map-geometry',
    'board-utils', 'movement-rules', 'planning-rules', 'resource-purchases',
    'siege-rules', 'retreat-rules', 'prisoner-rules', 'capital-rules', 'board-renderer']) {
    vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context);
}
const api = vm.runInContext(`const gameState = new GameState(); ({
    state: gameState, getFogVisibility, getVisiblePiece, getVisibleMovements,
    hasNearbyBishop, isPubliclyVisiblePiece, getPlanArrowKind, getValidMovesForPiece,
    renderBoard, createUnit, getTerritoryMap, getTerritoriesInRange,
    getTerritoryNeighbors, getTerritoryDistance, getProvinceIndex,
    rebelId: REBEL_PLAYER_ID
})`, context);
const state = api.state;
const piece = (player, ...types) => ({
    id: `${player}-${types.join('')}`, player, type: types.includes('r') ? 'r' : types[0],
    contents: types.map((type, index) => api.createUnit(player, type, `${player}-${type}-${index}`))
});
function reset(size = 16) {
    state.reset();
    state.seaEnabled = false;
    state.boardSize = size;
    state.mapSeed = 'fog-voronoi';
    state.fogSight = 'medium';
    state.activePlayers = [true, true, false, false];
    state.eliminated = [false, false, true, true];
    state.board = Array.from({ length: size }, () => Array(size).fill(null));
    state.biomes = Array.from({ length: size }, () => Array(size).fill('plains'));
}
for (const size of [12, 16]) {
    reset(size);
    state.board[0][0] = piece(1, 'r');
    const map = api.getTerritoryMap();
    const provinces = [0, ...map.provinceNeighbors[0]];
    const visibility = api.getFogVisibility(1);
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
        assert.equal(visibility[r][c], provinces.includes(api.getProvinceIndex(r, c, size)),
            'Medium province sight follows shared edges without chaining');
    }
    state.board[0][0].player = 2;
    assert(!api.getFogVisibility(1).flat().some(Boolean), 'Conquest immediately removes sight');
    for (const province of [0, 5, 15]) {
        reset(size);
        state.fogSight = 'small';
        const members = map.cells.filter(cell =>
            api.getProvinceIndex(Math.floor(cell.id / size), cell.id % size, size) === province);
        const home = [Math.floor(members[0].id / size), members[0].id % size];
        state.board[home[0]][home[1]] = piece(1, 'r');
        const visible = api.getFogVisibility(1);
        for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
            const expected = members.some(cell => api.getTerritoryDistance(
                [Math.floor(cell.id / size), cell.id % size], [r, c], map) <= 2);
            assert.equal(visible[r][c], expected, 'Small sight extends two graph steps from owned land');
        }
    }
    for (const sight of ['small', 'medium', 'large']) {
        for (const type of ['n', 'b']) {
            reset(size);
            state.fogSight = sight;
            state.board[6][6] = piece(1, type);
            const radius = (sight === 'large' ? 2 : 1) + (type === 'b' ? 1 : 0);
            const visible = api.getFogVisibility(1);
            for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
                assert.equal(visible[r][c], api.getTerritoryDistance([6, 6], [r, c]) <= radius);
            }
            if (type === 'b') {
                state.board[6][6].contents[0].prisonerOf = 1;
                assert.equal(api.getFogVisibility(1).flat().filter(Boolean).length,
                    api.getTerritoriesInRange([6, 6], sight === 'large' ? 2 : 1).length,
                'Prisoner Bishops do not extend sight');
            }
        }
    }
}
reset();
const origin = [6, 6];
const neighbor = api.getTerritoryNeighbors(...origin)[0];
const distant = api.getTerritoriesInRange(origin, 2).find(entry => entry.distance === 2).square;
state.board[6][6] = piece(1, 'b');
state.board[distant[0]][distant[1]] = piece(2, 'q');
assert.equal(api.getVisiblePiece(...distant, 1), state.board[distant[0]][distant[1]]);
assert(api.hasNearbyBishop(...distant, 1), 'Two-step inspection works through empty land');
for (const square of api.getTerritoryNeighbors(...origin)) {
    state.board[square[0]][square[1]] = piece(2, 'n');
}
assert(!api.hasNearbyBishop(...distant, 1), 'Every intermediate route is blocked by occupied land');
for (const square of api.getTerritoryNeighbors(...origin)) state.board[square[0]][square[1]] = null;
state.biomes[distant[0]][distant[1]] = 'forest';
assert.equal(api.getVisiblePiece(...distant, 1), null, 'Two-step sight does not defeat forest concealment');
state.board[distant[0]][distant[1]] = piece(api.rebelId, 'p');
assert.equal(api.getVisiblePiece(...distant, 1), state.board[distant[0]][distant[1]],
    'Rebels retain their forest exception inside sight');
state.board[neighbor[0]][neighbor[1]] = piece(2, 'q');
state.biomes[neighbor[0]][neighbor[1]] = 'forest';
assert.equal(api.getVisiblePiece(...neighbor, 1), state.board[neighbor[0]][neighbor[1]],
    'Neighboring Bishops detect forest troops');
state.board[6][6].contents[0].prisonerOf = 1;
assert.equal(api.getVisiblePiece(...neighbor, 1), null, 'Captive Bishops cannot detect troops');
state.board[6][6] = piece(1, 'n');
const plan = { player: 1, from: origin, to: neighbor };
assert.equal(api.getPlanArrowKind(plan, [plan]), 'green', 'Plan arrows never disclose concealed defenders');
assert(api.getValidMovesForPiece(...origin).some(p => p.join() === neighbor.join()),
    'Concealed defenders do not block movement planning');
const movement = { player: 2, from: neighbor, to: distant, pieceType: 'q',
    contents: state.board[neighbor[0]][neighbor[1]].contents };
assert.equal(api.getVisibleMovements([movement], 1).length, 0, 'Hidden movements are not animated');
assert.equal(api.getVisibleMovements([movement], 2).length, 1, 'Owners see their movements');
state.plans[0] = [plan];
const unseen = api.getTerritoriesInRange(origin, 3).find(entry => entry.distance === 3).square;
assert(!api.getFogVisibility(1)[unseen[0]][unseen[1]], 'Planned moves never extend sight');

reset();
const castle = piece(2, 'r', 'p', 'q');
castle.contents[0].gate = [-1, 0];
Object.assign(castle.contents[1], { routedStacks: 1, routedUntilRound: 4 });
Object.assign(castle.contents[2], { prisonerOf: 2, originalPlayer: 1 });
state.board[15][15] = castle;
assert.equal(api.getVisiblePiece(15, 15, 1).contents.length, 1, 'Fogged Towers hide their garrison');
assert.equal(castle.contents.length, 3, 'Visibility projection does not mutate troops');
state.board[10][10] = piece(2, 'n');
state.playerHighlight = { player: 2, viewer: 0 };
api.renderBoard();
const square = boardEl.children[255];
assert.match(square.className, /\bsq-fog\b/);
assert.match(square.className, /\bsq-player-highlight\b/, 'Public province ownership is highlighted in fog');
assert(square.children.some(child => child.className.includes('player-piece-highlight')),
    'A visible fogged Tower is highlighted');
assert(!boardEl.children[170].children.some(child => child.className.includes('player-piece-highlight')),
    'A hidden army is never rendered or highlighted');
assert(!boardEl.children[0].className.includes('sq-player-highlight'),
    'Unowned provinces are not highlighted');
assert(square.children.some(child => child.className.includes('territory-gate')));
for (const badge of ['held-count', 'routed-recovery-badge', 'prisoner-board-badge']) {
    assert(!square.children.some(child => child.className === badge), `Fogged Towers hide ${badge}`);
}
assert(!JSON.stringify(square).includes(castle.contents[1].id));
const scout = api.getTerritoryNeighbors(15, 15)[0];
state.board[scout[0]][scout[1]] = piece(1, 'n');
assert.equal(api.getVisiblePiece(15, 15, 1), castle);
state.biomes[15][15] = 'forest';
assert.equal(api.getVisiblePiece(15, 15, 1).contents.length, 1);
assert(!api.isPubliclyVisiblePiece(castle, [[15, 15]]), 'Shared logs cannot expose private positions');
for (const phase of ['PLANNING', 'COMMITTED', 'RESOLVING']) {
    state.phase = phase;
    state.turnIndex = 1;
    assert.equal(api.getVisiblePiece(15, 15), castle, 'Every seat uses its own sight in each phase');
}
state.phase = 'GAME_OVER';
api.renderBoard();
assert(boardEl.children.every(cell => !cell.className.includes('sq-fog')));
assert.equal(api.getVisiblePiece(15, 15, 1), castle, 'Game over reveals the full board');
assert.equal(state.playerHighlight, null, 'Changing the viewing player clears the local highlight');
console.log('Graph fog ranges, Bishop inspection, forest concealment, animation and Tower privacy passed');
