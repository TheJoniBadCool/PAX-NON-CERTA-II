// Run with: node tests/provinces.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

function element() {
    const node = {
        children: [], className: '', title: '', innerText: '',
        style: { setProperty(name, value) { this[name] = value; } },
        appendChild(child) { this.children.push(child); },
        addEventListener() {},
        setAttribute(name, value) { this[name] = value; },
        set innerHTML(value) { this.children = []; this.html = value; }
    };
    node.classList = {
        add(name) { node.className += ` ${name}`; }
    };
    return node;
}

const boardEl = element();
boardEl.parentElement = element();
const context = vm.createContext({
    console, document: { createElement: element }, boardEl,
    randomLevel: () => 0, isPawnRestTurn: () => false,
    getPendingHeldIndices: () => new Set(),
    renderPlanArrows() {}, renderRetreatTable() {}
});
['constants', 'models', 'game-state', 'setup-utils', 'map-geometry', 'board-utils', 'capital-rules',
    'board-setup', 'board-renderer']
    .forEach(name => vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context));
const api = vm.runInContext(`const gameState = new GameState();
    ({ state: gameState, getProvinceOwners, getProvinceIndex, createStartingBoard,
       renderBoard, renderMapPreview, createUnit, isTowerPiece, getTerritoryMap,
       rebelId: REBEL_PLAYER_ID })`, context);
const { state } = api;
state.seaEnabled = false;
const tint = square => square.className.match(/\bzone-p(\d+)\b/)?.[1] || null;

function checkRendering(expectedOwners) {
    const before = JSON.stringify(state.board);
    api.renderBoard();
    const preview = element();
    api.renderMapPreview(preview, state, state.boardSize);
    assert.equal(boardEl.children.length, state.boardSize ** 2);
    assert.equal(preview.children.length, state.boardSize ** 2);
    for (let r = 0; r < state.boardSize; r++) {
        for (let c = 0; c < state.boardSize; c++) {
            const province = api.getProvinceIndex(r, c, state.boardSize);
            const expected = expectedOwners[province] ? String(expectedOwners[province]) : null;
            const index = r * state.boardSize + c;
            assert.equal(tint(boardEl.children[index]), expected, `Board tint at ${r},${c}`);
            assert.equal(tint(preview.children[index]), expected, `Preview tint at ${r},${c}`);
            assert.equal(boardEl.children[index].style.backgroundImage, undefined,
                'Board ownership must not overlay terrain-dependent colors');
            assert.equal(preview.children[index].style.backgroundImage, undefined,
                'Preview ownership must use the same CSS as the board');
            assert.equal(boardEl.children[index].style.clipPath, preview.children[index].style.clipPath,
                'Preview and active map use identical territory shapes');
            assert.match(boardEl.children[index].style.clipPath, /^polygon\(/);
        }
    }
    assert.equal(boardEl.style['--territory-borders'], preview.style['--territory-borders']);
    const svg = decodeURIComponent(boardEl.style['--territory-borders']);
    const map = api.getTerritoryMap();
    const provinceOf = id => api.getProvinceIndex(Math.floor(id / state.boardSize),
        id % state.boardSize, state.boardSize);
    const boundaries = map.borders.filter(edge => edge.cells[1] < 0 ||
        provinceOf(edge.cells[0]) !== provinceOf(edge.cells[1])).length;
    assert.equal((svg.match(/stroke-width="0.055"/g) || []).length, boundaries,
        'Every actual province boundary receives the thicker SVG stroke');
    assert.equal(JSON.stringify(state.board), before, 'Rendering must not mutate castle ownership');
}

for (const size of [12, 16]) {
    state.boardSize = size;
    const starting = api.createStartingBoard([true, false, true, false], size, 'province-test');
    Object.assign(state, starting);
    const expected = Array(16).fill(null);
    expected[0] = 1;
    expected[15] = 3;
    assert.deepEqual(Array.from(api.getProvinceOwners(state.board)), expected);
    checkRendering(expected);

    for (let pr = 0; pr < 4; pr++) {
        for (let pc = 0; pc < 4; pc++) {
            for (let r = Math.floor(pr * size / 4); r < Math.floor((pr + 1) * size / 4); r++) {
                for (let c = Math.floor(pc * size / 4); c < Math.floor((pc + 1) * size / 4); c++) {
                    assert.equal(api.getProvinceIndex(r, c, size), pr * 4 + pc,
                        'Ownership must follow the same floor-based province boundaries as generation');
                }
            }
        }
    }
    const castle = state.board.flatMap((row, r) =>
        row.map((piece, c) => piece && api.isTowerPiece(piece) &&
            api.getProvinceIndex(r, c, size) === 1 ? piece : null)).find(Boolean);
    assert.equal(castle.player, api.rebelId);
    castle.player = 2;
    castle.contents.forEach(unit => { unit.player = 2; });
    expected[1] = 2;
    checkRendering(expected);

    castle.player = 4;
    castle.contents.forEach(unit => { unit.player = 4; });
    expected[1] = 4;
    state.board = JSON.parse(JSON.stringify(state.board));
    checkRendering(expected);

    const home = state.board.flat().find(piece => piece?.player === 1 && api.isTowerPiece(piece));
    home.player = 3;
    home.contents.forEach(unit => { unit.player = 3; });
    expected[0] = 3;
    checkRendering(expected);
}

state.boardSize = 16;
state.board = Array.from({ length: 16 }, () => Array(16).fill(null));
state.biomes = Array.from({ length: 16 }, () => Array(16).fill('plains'));
const expected = Array(16).fill(null);
const castle = (player, id) => ({
    id, player, type: 'r', contents: [api.createUnit(player, 'r', `${id}-tower`)]
});
checkRendering(expected);
state.board[4][4] = castle(1, 'red');
state.board[7][7] = castle(2, 'blue');
checkRendering(expected);
state.board[7][7].player = 1;
expected[5] = 1;
checkRendering(expected);
state.board[4][7] = castle(api.rebelId, 'rebel');
expected[5] = null;
checkRendering(expected);
state.board[4][7] = null;
expected[5] = 1;
checkRendering(expected);
state.board[5][5] = {
    id: 'enemy-pawn', player: 2, type: 'p', contents: [api.createUnit(2, 'p', 'pawn')]
};
checkRendering(expected);
state.board[4][4] = castle(1, 'capital');
state.capitalTowerIds[0] = 'capital-tower';
api.renderBoard();
assert(boardEl.children[4 * state.boardSize + 4].children.some(child =>
    child.className === 'capital-board-badge'), 'The current capital must be visibly marked');
assert(!boardEl.children[5 * state.boardSize + 5].children.some(child =>
    child.className === 'capital-board-badge'), 'Non-capital pieces must not receive the capital marker');
state.board[4][4] = null;
state.board[7][7] = null;
expected[5] = null;
checkRendering(expected);

const styles = fs.readFileSync('styles.css', 'utf8');
for (const edge of ['top', 'bottom', 'left', 'right']) {
    assert.match(styles, new RegExp(
        `\\.province-border-${edge}\\s*\\{\\s*border-${edge}: 1px solid rgba\\(3, 7, 14, 0\\.95\\);\\s*\\}`),
    'Province dividers must use tile borders instead of independently positioned overlays');
}
assert(!styles.includes('.province-lines'), 'The percentage-based province overlay must not be used');
assert.match(styles, /\.territory-board > \.square\s*\{[^}]*background-color:\s*color-mix\(in srgb, var\(--territory-owner-color, #[0-9a-f]+\) 15%, #313a34\)/,
    'Territory backgrounds must use a subtle owner tint or a neutral fallback');
assert.doesNotMatch(styles, /\.territory-board\s*>\s*\.biome-[\w-]+\s*\{[^}]*background/,
    'Terrain must not set territory background colors');
assert.match(styles, /\.biome-plains::before, \.biome-forest::before, \.biome-hill::before, \.biome-mountain::before\s*\{[^}]*inset:\s*15%;[^}]*opacity:\s*\.28;[^}]*background-color:\s*currentColor;/,
    'Terrain symbols must be smaller and translucent with color confined to the mask');
assert.match(styles, /\.biome-plains::before\s*\{[^}]*inset:\s*30%;/,
    'Grass symbols must also be smaller');
assert.match(styles, /\.territory-board > \.square::before\s*\{\s*opacity:\s*\.16;/,
    'Board terrain symbols must remain translucent');
assert.match(styles, /\.square\.sq-fog::before\s*\{\s*opacity:\s*\.08;/,
    'Fogged terrain symbols must remain more transparent');
for (const [biome, color] of Object.entries({
    plains: '#a3c96b', forest: '#32b85e', hill: '#b98550', mountain: '#cbd5e1'
})) {
    assert.match(styles, new RegExp(`^\\s*\\.biome-${biome}::before\\s*\\{[^}]*\\bcolor:\\s*${color};[^}]*mask:`, 'm'),
        `${biome} must have its own colored, masked symbol`);
}
for (let player = 1; player <= 16; player++) {
    assert.match(styles, new RegExp(`\\.zone-p${player}\\s*\\{[^}]*--territory-owner-color:\\s*var\\(--p${player}-color\\)`),
        `Player ${player}'s territory must use their color`);
}
for (let player = 1; player <= 4; player++) {
    const rule = styles.match(new RegExp(`\\.zone-p${player}\\s*\\{([^}]+)\\}`))[1];
    assert(!rule.includes('!important'), 'Province tint must not override selection highlights');
}
console.log('Province ownership and rendering checks passed');
