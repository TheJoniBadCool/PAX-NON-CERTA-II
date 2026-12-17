// Run with: node tests/builders-target-rendering.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

function element() {
    const classes = new Set();
    return {
        children: [], style: { setProperty(name, value) { this[name] = value; } }, className: '', title: '',
        classList: { add(name) { classes.add(name); }, contains(name) { return classes.has(name); } },
        appendChild(child) { this.children.push(child); },
        setAttribute() {},
        set innerHTML(value) { this.children = []; }
    };
}
const boardEl = element();
const context = vm.createContext({
    document: { createElement: element }, boardEl,
    getSiegeAtSquare: () => null, getSiegeForAttacker: () => null,
    renderPlanArrows() {}, renderRetreatTable() {},
    getPendingBoardLuckyCardTargets: () => [{ row: 5, column: 7 }, { row: 8, column: 3 }]
});
['constants', 'models', 'game-state', 'map-geometry', 'board-utils', 'capital-rules', 'board-renderer'].forEach(name =>
    vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context));
const api = vm.runInContext(`const gameState = new GameState(); ({ state: gameState, renderBoard })`, context);
api.state.seaEnabled = false;
api.state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
api.renderBoard();
assert(boardEl.children[5 * 12 + 7].classList.contains('sq-lucky-target'));
assert(boardEl.children[8 * 12 + 3].classList.contains('sq-lucky-target'));
assert.match(boardEl.children[5 * 12 + 7].title, /Eligible Lucky Card target/);
assert(!boardEl.children[5 * 12 + 8].classList.contains('sq-lucky-target'));
context.getPendingBoardLuckyCardTargets = () => [];
api.renderBoard();
assert(!boardEl.children[5 * 12 + 7].classList.contains('sq-lucky-target'));
console.log('Builder target rendering checks passed');
