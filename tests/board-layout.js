// Run with: node tests/board-layout.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const classes = new Set(['layout-board-left']);
let change;
const select = {
    value: 'left',
    addEventListener: (name, callback) => {
        assert.equal(name, 'change');
        change = callback;
    }
};
const main = {
    classList: {
        toggle(name, enabled) {
            if (enabled) classes.add(name);
            else classes.delete(name);
        }
    }
};

vm.runInNewContext(fs.readFileSync('js/board-layout.js', 'utf8'), {
    document: {
        getElementById: id => {
            assert.equal(id, 'board-layout');
            return select;
        },
        querySelector: selector => {
            assert.equal(selector, 'main');
            return main;
        }
    }
});

assert(classes.has('layout-board-left'));
assert(!classes.has('layout-board-center'));
select.value = 'stacked';
change();
assert(!classes.has('layout-board-left'));
assert(!classes.has('layout-board-center'));
select.value = 'left';
change();
assert(classes.has('layout-board-left'));
assert(!classes.has('layout-board-center'));
select.value = 'center';
change();
select.value = 'left';
change();
assert(classes.has('layout-board-left'));
assert(!classes.has('layout-board-center'));

const html = fs.readFileSync('PaxNonCerta.html', 'utf8');
assert.match(html, /<select id="board-layout"[^>]*aria-label="Board layout" aria-controls="board-dashboard"/);
assert.match(html, /<option value="left" selected>Board left layout<\/option>\s*<option value="center">Board center layout<\/option>\s*<option value="stacked">Stacked layout<\/option>/);
assert.match(html, /<main class="combat-log-hidden layout-board-left">/);
assert.match(html, /id="board-dashboard" class="board-dashboard"/);
assert.match(html, /<script src="js\/board-layout\.js"><\/script>/);
const css = fs.readFileSync('styles.css', 'utf8');
assert.match(css, /\.layout-board-left \.objectives-section:not\(\.temporary-objectives\) \.objectives-scroll\s*\{[^}]*max-height:\s*9rem;/);
assert.match(css, /\.layout-board-left \.objectives-panel\s*\{[^}]*flex:\s*1 0 auto;/);
assert.match(css, /\.layout-board-left \.plan-column\s*\{[^}]*align-self:\s*stretch;[^}]*justify-content:\s*space-between;/);
assert.match(css, /\.layout-board-left #btn-finish-plan,\s*\.layout-board-left #btn-clear-plan\s*\{[^}]*transform:\s*translateY\(-0\.5rem\);/);
assert.match(css, /\.pending-request-panel\s*\{[^}]*height:\s*7rem;[^}]*box-sizing:\s*border-box;[^}]*overflow-y:\s*auto;/);
assert.match(css, /@media \(min-width: 851px\)\s*\{[\s\S]*?\.layout-board-left \.board-dashboard\s*\{[^}]*--left-board-size:[^}]*100vh[^}]*grid-template-columns:/);
assert.match(css, /\.layout-board-left \.board-wrapper\s*\{[^}]*grid-column:\s*1;[^}]*grid-row:\s*1 \/ 3;/);
assert.match(css, /\.layout-board-left \.board-top-controls\s*\{[^}]*grid-column:\s*2;[^}]*grid-row:\s*1;/);
assert.match(css, /\.layout-board-left \.objectives-sections\s*\{[^}]*flex-direction:\s*column;/);
assert.match(css, /\.layout-board-left \.objectives-section\s*\{[^}]*flex:\s*0 1 auto;/);
assert.match(css, /\.layout-board-left \.player-cards\s*\{[^}]*grid-column:\s*2;[^}]*grid-row:\s*2;/);
assert.match(css, /\.layout-board-left \.player-cards\s*\{[^}]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\);/);
const leftColumns = css.match(/\.layout-board-left \.board-dashboard\s*\{[^}]*grid-template-columns:\s*([^;]+);/)[1];
const centerColumns = css.match(/\.layout-board-center \.board-dashboard\s*\{[^}]*grid-template-columns:\s*([^;]+);/)[1];
assert(leftColumns.includes('minmax(0, var(--left-board-size))'));
assert(centerColumns.includes('minmax(0, var(--center-board-size))'));
assert.equal((centerColumns.match(/repeat\(2, minmax\(0, 0\.5fr\)\)/g) || []).length, 2,
    'Each side has two equal-width columns');
assert.match(css, /\.layout-board-center \.board-dashboard\s*\{[^}]*--center-board-size:\s*min\(calc\(100vh - 2rem\), max\(50cqw, calc\(100cqw - 30rem\)\)\);[^}]*height:\s*var\(--center-board-size\);[^}]*grid-template-rows:\s*minmax\(0, auto\) repeat\(4, minmax\(0, 1fr\)\);/);
assert.match(css, /\.layout-board-center \.board-container\s*\{[^}]*container-type:\s*inline-size;/);
assert.match(css, /\.layout-board-center \.player-cards\s*\{[^}]*display:\s*contents;/);
assert.match(css, /\.layout-board-center \.player-card\s*\{[^}]*min-height:\s*0;[^}]*overflow:\s*auto;/);
assert.match(css, /\.layout-board-center \.player-card > \*\s*\{[^}]*flex-shrink:\s*0;/);
assert.match(css, /\.layout-board-center \.player-card:has\(details\[open\], \.mercenary-shop-overlay:not\(\.hidden\)\)\s*\{[^}]*overflow:\s*visible;/);
assert.match(css, /\.layout-board-center \.board-objectives,\s*\.layout-board-center \.plan-column\s*\{[^}]*max-height:[^}]*0\.35[^}]*overflow-y:\s*auto;/);
assert.match(css, /\.layout-board-center \.board-objectives:has\(\.completed-goals\[open\]\)\s*\{[^}]*overflow:\s*visible;/);
assert.match(css, /\.layout-board-center \.player-card:nth-child\(-n \+ 8\):nth-child\(odd\)\s*\{[^}]*grid-column:\s*1;/);
assert.match(css, /\.layout-board-center \.player-card:nth-child\(-n \+ 8\):nth-child\(even\)\s*\{[^}]*grid-column:\s*2;/);
assert.match(css, /\.layout-board-center \.player-card:nth-child\(n \+ 9\):nth-child\(odd\)\s*\{[^}]*grid-column:\s*4;/);
assert.match(css, /\.layout-board-center \.player-card:nth-child\(n \+ 9\):nth-child\(even\)\s*\{[^}]*grid-column:\s*5;/);
for (let slot = 1; slot <= 8; slot++) {
    const row = 6 - Math.ceil(slot / 2);
    assert.match(css, new RegExp(`\\.layout-board-center \\.player-card:nth-child\\(8n \\+ ${slot}\\)\\s*\\{[^}]*grid-row:\\s*${row};`),
        `Players ${slot} and ${slot + 8} must occupy row ${row}, in pairs bottom to top`);
}
assert.match(css, /\.layout-board-center \.board-wrapper\s*\{[^}]*grid-column:\s*3;[^}]*grid-row:\s*1 \/ 6;/);
assert.match(css, /\.layout-board-center \.board-top-controls\s*\{[^}]*display:\s*contents;/);
assert.match(css, /\.layout-board-center \.board-objectives\s*\{[^}]*grid-column:\s*1 \/ 3;[^}]*grid-row:\s*1;/);
assert.match(css, /\.layout-board-center \.plan-column\s*\{[^}]*grid-column:\s*4 \/ 6;[^}]*grid-row:\s*1;/);
assert.match(css, /\.layout-board-center \.plan-column\s*\{[^}]*width:\s*100%;/);
assert.match(css, /\.layout-board-left \.plan-column\s*\{[^}]*order:\s*-1;[^}]*flex:\s*0 1 26rem;[^}]*width:\s*100%;/);
assert.match(css, /\.pending-request-panels\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\);[^}]*width:\s*100%;/);
assert.match(css, /\.pending-request-panel\s*\{[^}]*overflow-wrap:\s*anywhere;/);
assert.match(css, /\.pending-trade-row\s*\{[^}]*flex-wrap:\s*wrap;/);
assert.match(css, /\.pending-alliance-row\s*\{[^}]*flex-wrap:\s*wrap;/);
assert.match(css, /\.pending-alliance-sender\s*\{[^}]*overflow-wrap:\s*anywhere;/);
assert.doesNotMatch(css.match(/\.pending-alliance-sender\s*\{[^}]*\}/)[0], /text-overflow:\s*ellipsis|white-space:\s*nowrap/);
assert.match(css, /\.player-card\.inactive\s*\{[^}]*opacity:\s*0\.45;[^}]*filter:\s*grayscale\(1\);/);
assert.match(css, /\.layout-board-center \.objectives-sections\s*\{[^}]*flex-direction:\s*column;/);
console.log('Board layout toggle checks passed.');
