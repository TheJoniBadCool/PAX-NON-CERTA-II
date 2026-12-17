// Run with: node tests/purchase-popups.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const listeners = {};
const frames = [];
const observed = new Set();
let resizeCallback;
let anchorRect = { top: 50, bottom: 90, right: 790 };
let popupRect = { width: 320, height: 300 };
let scrollOptions;
const anchor = {
    getBoundingClientRect: () => anchorRect,
    scrollIntoView(options) { scrollOptions = options; anchorRect = { ...anchorRect, top: 20, bottom: 50 }; }
};
const popup = { style: {}, getBoundingClientRect: () => popupRect };
const menu = {
    classList: { contains: () => false },
    querySelector: selector => selector === 'summary' ? anchor : popup
};
let menus = [menu];
let mercenary = null;
const document = {
    documentElement: { clientWidth: 800, clientHeight: 600 },
    addEventListener(type, callback) { listeners[type] = callback; },
    querySelectorAll: () => menus,
    querySelector: () => anchor,
    getElementById: () => mercenary
};
const window = { innerHeight: 600, addEventListener(type, callback) { listeners[type] = callback; } };
const context = vm.createContext({
    document, window,
    requestAnimationFrame(callback) { frames.push(callback); return frames.length; },
    ResizeObserver: class {
        constructor(callback) { resizeCallback = callback; }
        observe(element) { observed.add(element); }
        unobserve(element) { observed.delete(element); }
    }
});
vm.runInContext(fs.readFileSync('js/purchase-popups.js', 'utf8'), context);
const flush = () => frames.shift()();
const toggle = () => listeners.toggle({ target: { matches: () => true } });

toggle();
flush();
assert.equal(popup.style.left, '470px', 'Right-edge menus stay within the viewport');
assert.equal(popup.style.top, '94px', 'Menus near the top open below their button');
assert(observed.has(popup));

anchorRect = { top: 560, bottom: 590, right: 150 };
listeners.scroll();
flush();
assert.equal(popup.style.left, '8px', 'Left-edge menus stay within the viewport');
assert.equal(popup.style.top, '594px', 'Menus remain below their button near the bottom');
assert.equal(popup.style.maxHeight, '0px');

listeners.toggle({ target: { matches: () => true, open: true, querySelector: () => anchor } });
flush();
assert.equal(scrollOptions.block, 'start', 'Opening near the bottom scrolls the button into view');
assert.equal(popup.style.top, '54px', 'The popup stays below the repositioned button');

popupRect = { width: 320, height: 500 };
anchorRect = { top: 250, bottom: 290, right: 400 };
resizeCallback();
flush();
assert.equal(popup.style.top, '294px');
assert.equal(popup.style.maxHeight, '298px', 'Tall menus are scrollable within the available space');

menus = [];
mercenary = {
    classList: { contains: name => name === 'mercenary-shop-overlay' },
    style: {},
    getBoundingClientRect: () => ({ width: 320, height: 200 })
};
toggle();
flush();
assert(!observed.has(popup));
assert(observed.has(mercenary));
assert.equal(mercenary.style.top, '294px', 'Mercenary shop uses the same button-relative positioning');
const deploymentPanel = {
    style: {},
    getBoundingClientRect: () => ({ width: 320, height: 200 })
};
mercenary.classList.contains = name => name === 'mercenary-deployment-overlay';
mercenary.querySelector = selector => selector === '.mercenary-panel' ? deploymentPanel : null;
toggle();
flush();
assert(!observed.has(mercenary), 'Switching to deployment stops observing the shop');
assert(observed.has(deploymentPanel));
assert.equal(deploymentPanel.style.left, '80px');
assert.equal(deploymentPanel.style.top, '294px', 'Deployment opens below the mercenary button when it fits');
anchorRect = { top: 560, bottom: 590, right: 150 };
listeners.scroll();
flush();
assert.equal(deploymentPanel.style.left, '8px');
assert.equal(deploymentPanel.style.top, '356px', 'Deployment opens above the button near the bottom');
assert.equal(deploymentPanel.style.maxHeight, '548px');
anchorRect = { top: -100, bottom: -60, right: 900 };
listeners.scroll();
flush();
assert.equal(deploymentPanel.style.left, '472px');
assert.equal(deploymentPanel.style.top, '8px', 'Deployment remains reachable when the anchor scrolls offscreen');
mercenary.classList.contains = name => name === 'mercenary-auction-overlay';
toggle();
flush();
assert(!observed.has(deploymentPanel), 'The centered auction does not retain deployment positioning');
mercenary.classList.contains = name => name === 'hidden' || name === 'mercenary-shop-overlay';
toggle();
flush();
assert(!observed.has(mercenary), 'Closed popups stop being observed');

const styles = fs.readFileSync('styles.css', 'utf8');
assert.match(styles, /\.modal-overlay\.mercenary-shop-overlay\s*\{[^}]*position:\s*fixed;/);
assert.match(styles, /\.mercenary-deployment-overlay \.mercenary-panel\s*\{[^}]*position:\s*fixed;/);
assert.match(styles, /\.resource-purchase-options\s*\{[^}]*position:\s*fixed;/);
assert.match(styles, /body:has\([^}]*resource-purchases\[open\][^}]*padding-bottom:\s*min\(24rem, 60vh\)/);
const purchaseOptionsZIndex = Number(styles.match(/\.resource-purchase-options\s*\{[^}]*z-index:\s*(\d+)/)[1]);
const requirementsZIndex = Number(styles.match(/\.purchase-requirements\s*\{[^}]*z-index:\s*(\d+)/)[1]);
assert(requirementsZIndex > purchaseOptionsZIndex, 'Purchase requirements appear above shop and Lucky Card menus');
console.log('Purchase popup positioning checks passed.');
