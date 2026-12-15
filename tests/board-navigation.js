// Run with: node tests/board-navigation.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function element() {
    const listeners = {};
    return {
        listeners,
        style: {},
        classList: {
            values: new Set(),
            add(name) { this.values.add(name); },
            remove(name) { this.values.delete(name); }
        },
        addEventListener(type, handler, options) {
            (listeners[type] ||= []).push({ handler, options });
        },
        dispatchEvent(event) {
            event.currentTarget = this;
            for (const listener of listeners[event.type] || []) listener.handler(event);
        },
        setPointerCapture() {}
    };
}

const viewport = element();
viewport.clientLeft = 4;
viewport.clientTop = 4;
viewport.getBoundingClientRect = () => ({ left: 10, top: 20 });
const map = element();
map.parentElement = viewport;
map.offsetWidth = 500;
map.offsetHeight = 500;
const background = element();
const board = element();
let navigationEvents = 0;
board.addEventListener('board-navigation', () => navigationEvents++);
vm.runInNewContext(fs.readFileSync('js/board-navigation.js', 'utf8'), {
    document: { getElementById: id => ({ 'board-map': map, 'board-navigation-background': background, board })[id] },
    Event: class { constructor(type) { this.type = type; } }
});

function send(target, type, properties = {}) {
    const event = {
        type, clientX: 264, clientY: 274, deltaX: 0, deltaY: 0, deltaMode: 0,
        preventDefault() { this.prevented = true; },
        stopImmediatePropagation() { this.stopped = true; },
        ...properties
    };
    target.dispatchEvent(event);
    return event;
}
function transform() {
    const match = /translate\(([-.\d]+)%, ([-.\d]+)%\) scale\(([-.\d]+)\)/.exec(map.style.transform);
    assert(match);
    return match.slice(1).map(Number);
}
function close(actual, expected) {
    assert(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);
}

assert.equal(board.listeners.wheel[0].options.passive, false);
assert(send(board, 'wheel', { deltaY: -120 }).prevented);
let [x, y, scale] = transform();
assert(scale > 1);
close(x, (1 - scale) * 50);
close(y, (1 - scale) * 50);
const previousScale = scale;
send(board, 'wheel', { deltaX: 10, deltaY: 20 });
[x, y, scale] = transform();
close(scale, previousScale);
close(x, (1 - scale) * 50 - 2);
close(y, (1 - scale) * 50 - 4);

send(board, 'wheel', { deltaY: -10, ctrlKey: true });
assert(transform()[2] > previousScale, 'Ctrl+scroll and trackpad pinch zoom');
send(board, 'wheel', { deltaY: -100000, ctrlKey: true });
close(transform()[2], 5);
send(board, 'wheel', { deltaX: -100000, deltaY: -100000 });
assert.deepEqual(transform().slice(0, 2), [90, 90]);
send(board, 'wheel', { deltaX: 100000, deltaY: 100000 });
close(transform()[0], -490);
close(transform()[1], -490);

send(board, 'pointerdown', { pointerType: 'mouse', pointerId: 1, button: 1 });
assert(map.classList.values.has('panning'));
send(board, 'pointermove', { pointerType: 'mouse', pointerId: 1, clientX: 314, clientY: 324 });
assert(transform()[0] > -490);
send(board, 'pointerup', { pointerType: 'mouse', pointerId: 1 });
assert(!map.classList.values.has('panning'));
assert(send(viewport, 'click').stopped, 'Dragging cannot select a territory');
assert(send(board, 'auxclick', { button: 1 }).prevented);

send(board, 'pointerdown', { pointerType: 'mouse', pointerId: 2, button: 0, detail: 2 });
send(board, 'pointermove', { pointerType: 'mouse', pointerId: 2, clientX: 300 });
send(board, 'pointerup', { pointerType: 'mouse', pointerId: 2 });
assert(send(viewport, 'click').stopped, 'Double-click drag cannot select a territory');
send(board, 'pointerdown', { pointerType: 'mouse', pointerId: 3, button: 0, detail: 1 });
assert(!send(viewport, 'click').stopped, 'Normal clicks remain available');
send(board, 'click', { detail: 1, timeStamp: 1000 });
send(board, 'pointerdown', { pointerType: 'mouse', pointerId: 4, button: 0, detail: 0, timeStamp: 1200 });
assert(map.classList.values.has('panning'), 'A second click can start a drag even without a click count');
send(board, 'pointerup', { pointerType: 'mouse', pointerId: 4 });

send(board, 'wheel', { deltaY: 100000, ctrlKey: true });
close(transform()[2], 1);
send(board, 'pointerdown', { pointerType: 'touch', pointerId: 10, clientX: 200, clientY: 250 });
send(board, 'pointerdown', { pointerType: 'touch', pointerId: 11, clientX: 300, clientY: 250 });
send(board, 'pointermove', { pointerType: 'touch', pointerId: 11, clientX: 350, clientY: 250 });
close(transform()[2], 1.5);
send(board, 'pointerup', { pointerType: 'touch', pointerId: 11 });
send(board, 'pointerup', { pointerType: 'touch', pointerId: 10 });
assert(send(viewport, 'click').stopped, 'Pinching cannot select a territory');

send(board, 'gesturestart');
send(board, 'gesturechange', { scale: 2 });
close(transform()[2], 3);
send(board, 'gestureend');
assert(navigationEvents > 0);

send(board, 'board-navigation-reset');
assert.deepEqual(transform(), [0, 0, 1]);
send(background, 'wheel', { deltaX: -50, deltaY: -40 });
assert.deepEqual(transform(), [10, 8, 1], 'Trackpad pans from the black area at minimum zoom');
send(background, 'pointerdown', { pointerType: 'mouse', pointerId: 20, button: 1 });
assert(background.classList.values.has('panning'));
send(background, 'pointermove', { pointerType: 'mouse', pointerId: 20, clientX: 314, clientY: 324 });
assert.deepEqual(transform(), [20, 18, 1], 'Mouse dragging works from the black area');
send(background, 'pointerup', { pointerType: 'mouse', pointerId: 20 });
assert(send(viewport, 'click').stopped, 'Dragging from the black area suppresses the click');
send(background, 'wheel', { deltaY: -120 });
assert(transform()[2] > 1, 'Zoom works from the black area');
send(board, 'board-navigation-reset');
send(background, 'pointerdown', { pointerType: 'touch', pointerId: 21, clientX: 200, clientY: 250 });
send(board, 'pointerdown', { pointerType: 'touch', pointerId: 22, clientX: 300, clientY: 250 });
send(background, 'pointermove', { pointerType: 'touch', pointerId: 21, clientX: 150, clientY: 250 });
close(transform()[2], 1.5);
send(background, 'pointerup', { pointerType: 'touch', pointerId: 21 });
send(board, 'pointerup', { pointerType: 'touch', pointerId: 22 });
send(board, 'board-navigation-reset');
send(background, 'pointerdown', { pointerType: 'mouse', pointerId: 23, button: 1 });
send(board, 'board-navigation-reset');
assert(!background.classList.values.has('panning') && !map.classList.values.has('panning'));

const html = fs.readFileSync('PaxNonCerta.html', 'utf8');
const css = fs.readFileSync('styles.css', 'utf8');
assert.match(html, /id="board-navigation-background"[^>]*><\/div>\s*<div id="board-map"/);
assert.match(css, /\.board-wrapper\s*\{[^}]*background-color:\s*#000;/);
assert.match(css, /\.board-navigation-background\s*\{[^}]*touch-action:\s*none;/);
assert.match(html, /id="board-map"[\s\S]*id="board"[\s\S]*id="plan-arrows"[\s\S]*id="movement-animation-layer"[\s\S]*<\/div>\s*<div id="piece-tooltip"[\s\S]*id="siege-prepare-popup"[\s\S]*<svg id="battle-connector"/);
assert.match(html, /<script src="js\/board-navigation\.js"><\/script>/);
console.log('Board navigation checks passed.');
