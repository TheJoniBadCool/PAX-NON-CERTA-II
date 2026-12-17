// Run with: node tests/river-transition-rendering.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

function element() {
    return {
        children: [], style: { setProperty(name, value) { this[name] = value; } },
        className: '', title: '', classList: { add() {} },
        appendChild(child) { this.children.push(child); },
        setAttribute(name, value) { this[name] = value; },
        set innerHTML(value) { this.html = value; this.children = []; },
        get innerHTML() { return this.html || ''; }
    };
}
const boardEl = element();
boardEl.parentElement = { style: { setProperty() {} } };
const context = vm.createContext({
    document: { createElement: element }, boardEl,
    getSiegeAtSquare: () => null, getSiegeForAttacker: () => null,
    isPawnRestTurn: () => false, isTowerPiece: () => false,
    getPendingHeldIndices: () => new Set(), renderPlanArrows() {}, renderRetreatTable() {}
});
for (const name of ['constants', 'models', 'game-state', 'map-geometry', 'board-utils',
    'capital-rules', 'board-renderer']) {
    vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context);
}
const api = vm.runInContext(`const gameState = new GameState();
    ({ state: gameState, renderBoard, createUnit, icons: PIECE_SVGS })`, context);
const { state } = api;
state.boardSize = 12;
state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
state.biomes = Array.from({ length: 12 }, () => Array(12).fill('plains'));
state.seaBoard = Array(context.getTerritoryMap().cells.length - 12 * 12).fill(null);
const unit = api.createUnit(1, 'q', 'queen');
state.board[5][5] = { id: 'army', player: 1, type: 'q', contents: [unit] };
const rendered = () => boardEl.children[5 * 12 + 5].children.find(child =>
    child.className.includes('territory-army'));
const pawnPath = 'M19.8 11';
const boatPath = 'M4 28h37';

for (const [phase, first, second] of [
    ['embarking', pawnPath, boatPath],
    ['disembarking', boatPath, pawnPath]
]) {
    unit.riverTransit = { phase, boatId: 'army', readyRound: 2 };
    api.renderBoard();
    const icon = rendered();
    assert.equal(icon['data-piece-id'], 'army', 'The transition icon remains selectable');
    assert(icon.innerHTML.includes(first) && icon.innerHTML.includes(second));
    assert(icon.innerHTML.indexOf(first) < icon.innerHTML.indexOf(second), `${phase} icon order`);
    assert.match(icon.innerHTML, /<polygon points="38,19/, 'The icon includes a right-facing arrow');
    assert(!icon.innerHTML.includes('M9 36h27v3H9zm3-3'), 'The actual queen icon is not used');
    assert(icon.title.includes(phase));
}
unit.riverTransit.phase = 'arrival';
state.biomes[5][5] = 'river';
api.renderBoard();
assert.equal(rendered().innerHTML, api.icons.boat, 'A retreat arrival remains a boat');
delete unit.riverTransit;
api.renderBoard();
assert.equal(rendered().innerHTML, api.icons.boat, 'Normal river movement remains a boat');
state.biomes[5][5] = 'plains';
api.renderBoard();
assert.equal(rendered().innerHTML, api.icons.q, 'Normal land movement retains the piece icon');
const weaponedPawn = api.createUnit(1, 'p', 'sword-pawn');
weaponedPawn.pawnWeapon = 'sword';
state.board[5][5] = { id: 'sword-pawn-army', player: 1, type: 'p', contents: [weaponedPawn] };
api.renderBoard();
assert.match(rendered().innerHTML, /pawn-weapon-piece/, 'A lone weaponed Pawn displays its weapon beside it');
state.board[5][5].contents.push(api.createUnit(1, 'b', 'stack-bishop'));
api.renderBoard();
assert.equal(rendered().innerHTML, api.icons.p, 'A stacked army displays only its Pawn icon');
state.board[5][5].contents.push(api.createUnit(1, 'n', 'siege-knight'));
state.sieges = [{ id: 'test-siege', towerSquare: [5, 6], towerTimer: 2,
    attackers: [{ pieceId: 'sword-pawn-army', player: 1, sourceSquare: [5, 5], timer: 2 }] }];
api.renderBoard();
const square = boardEl.children[5 * 12 + 5];
assert(square.children.some(child => child.className === 'held-count'),
    'A siege army still shows its stack amount');
assert(square.children.some(child => child.className === 'siege-timer'),
    'A siege timer remains visible alongside the stack amount');

state.seaBoard[0] = { id: 'sea-queen', player: 1, type: 'q', contents: [api.createUnit(1, 'q', 'sea-unit')] };
api.renderBoard();
const seaSquare = boardEl.children[144];
assert.match(seaSquare.className, /biome-sea/);
assert.equal(seaSquare.children.find(child => child.className.includes('territory-army')).innerHTML,
    api.icons.boat, 'Sea uses the same selectable boat icon as rivers');
assert(seaSquare.children.some(child => child.className === 'held-count'),
    'A sea boat displays its stack amount');

const css = fs.readFileSync('styles.css', 'utf8');
assert.match(css, /\.siege-timer\s*\{[^}]*top:\s*1px;[^}]*right:\s*auto;[^}]*left:\s*1px;/);
assert.match(css, /\.territory-board \.siege-timer\s*\{[^}]*left:\s*calc\([^;]+;[^}]*top:\s*auto;[^}]*bottom:\s*calc\(/);
console.log('River transition icon rendering checks passed.');
