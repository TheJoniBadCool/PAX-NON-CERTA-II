// Run with: node tests/board-layout.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const classes = new Set(['layout-board-left']);
const attributes = { 'aria-pressed': 'true' };
let click;
const button = {
    getAttribute: name => attributes[name],
    setAttribute: (name, value) => { attributes[name] = value; },
    addEventListener: (name, callback) => {
        assert.equal(name, 'click');
        click = callback;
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
            assert.equal(id, 'btn-board-layout');
            return button;
        },
        querySelector: selector => {
            assert.equal(selector, 'main');
            return main;
        }
    }
});

assert(classes.has('layout-board-left'));
click();
assert(!classes.has('layout-board-left'));
assert.equal(attributes['aria-pressed'], 'false');
click();
assert(classes.has('layout-board-left'));
assert.equal(attributes['aria-pressed'], 'true');

const html = fs.readFileSync('PaxNonCerta.html', 'utf8');
assert.match(html, /<div class="header-actions">\s*<button id="btn-hide-header"[\s\S]*?<\/button>\s*<button id="btn-board-layout"[^>]*type="button"\s+aria-pressed="true" aria-controls="board-dashboard"/);
assert.match(html, /<main class="combat-log-hidden layout-board-left">/);
assert.match(html, /id="board-dashboard" class="board-dashboard"/);
assert.match(html, /<script src="js\/board-layout\.js"><\/script>/);
const css = fs.readFileSync('styles.css', 'utf8');
assert.match(css, /@media \(min-width: 851px\)\s*\{[\s\S]*?\.layout-board-left \.board-dashboard\s*\{[^}]*grid-template-columns:[^}]*100vh/);
assert.match(css, /\.layout-board-left \.board-wrapper\s*\{[^}]*grid-column:\s*1;[^}]*grid-row:\s*1 \/ 3;/);
assert.match(css, /\.layout-board-left \.board-top-controls\s*\{[^}]*grid-column:\s*2;[^}]*grid-row:\s*1;/);
assert.match(css, /\.layout-board-left \.player-cards\s*\{[^}]*grid-column:\s*2;[^}]*grid-row:\s*2;/);
console.log('Board layout toggle checks passed.');
