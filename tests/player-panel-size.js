// Run with: node tests/player-panel-size.js
const assert = require('node:assert/strict');
const fs = require('node:fs');

const css = fs.readFileSync('styles.css', 'utf8');
const statusUi = fs.readFileSync('js/status-ui.js', 'utf8');
const card = css.match(/\.player-card\s*\{([^}]*)\}/)[1];
assert.match(card, /height:\s*15rem;/);
assert.match(card, /overflow:\s*auto;/);
assert.match(css, /\.player-card\s*>\s*\*\s*\{[^}]*flex-shrink:\s*0;/);
assert.match(css, /\.player-card:has\(details\[open\],\s*\.mercenary-shop-overlay:not\(\.hidden\)\)\s*\{[^}]*z-index:\s*21;[^}]*overflow:\s*visible;/,
    'Menus remain visible outside the scrollable card');
assert.match(statusUi, /card\.classList\.toggle\('own-player',\s*i === gameState\.turnIndex\);/,
    'The current player is marked as the local player');
assert.match(css, /main\.layout-board-left \.player-card\.own-player,\s*main\.layout-board-center \.player-card\.own-player\s*\{[^}]*border:\s*5px double #e2e8f0;[^}]*outline:\s*2px solid #94a3b8;[^}]*outline-offset:\s*-12px;[^}]*background-color:\s*#0b1120;[^}]*background-image:/);
assert.match(css, /background-size:\s*1\.6rem 4px,\s*4px 1\.6rem,\s*1\.6rem 4px,\s*4px 1\.6rem,\s*1\.6rem 4px,\s*4px 1\.6rem,\s*1\.6rem 4px,\s*4px 1\.6rem;/,
    'The own panel has geometric corner brackets');
assert.doesNotMatch(css.match(/main\.layout-board-left \.player-card\.own-player,[\s\S]*?\.player-card\.own-player \.player-card-heading::before\s*\{[^}]*\}/)[0], /radial-gradient|#22d3ee|#a5f3fc/);
assert.match(css, /main\.layout-board-left \.player-card\.own-player \.player-card-heading::before,\s*main\.layout-board-center \.player-card\.own-player \.player-card-heading::before\s*\{[^}]*content:\s*'YOUR SEAT';[^}]*clip-path:\s*polygon/);
assert.match(css, /\.layout-board-center \.player-card\s*\{[^}]*height:\s*100%;[^}]*overflow:\s*auto;/,
    'Centered cards remain sized to their fixed grid rows');
assert.match(css, /\.layout-board-left \.board-dashboard\s*\{[^}]*--left-board-size:\s*min\(calc\(100vh - 2rem\), max\(0px, calc\(100cqw - 28rem\)\)\);[^}]*grid-template-columns:\s*minmax\(0, var\(--left-board-size\)\)[^}]*height:\s*var\(--left-board-size\);[^}]*grid-template-rows:\s*minmax\(0, auto\) minmax\(0, 1fr\);/);
assert.match(css, /\.layout-board-left \.board-top-controls\s*\{[^}]*max-height:\s*calc\(var\(--left-board-size\) \* 0\.55\);[^}]*overflow-y:\s*auto;/);
assert.match(css, /\.layout-board-left \.player-cards\s*\{[^}]*grid-template-rows:\s*repeat\(4, minmax\(0, 1fr\)\);[^}]*height:\s*100%;[^}]*min-height:\s*0;/);
assert.match(css, /\.layout-board-left \.player-card\s*\{[^}]*height:\s*100%;[^}]*min-height:\s*0;/,
    'Board-left cards fill four equal rows in the board-height dashboard');
console.log('Player panel sizing checks passed.');
