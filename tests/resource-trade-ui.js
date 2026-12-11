// Run with: node tests/resource-trade-ui.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

function makeInput(side, resource, amount) {
    const available = {};
    const classes = new Set();
    return {
        dataset: { side, resource },
        valueAsNumber: amount,
        attributes: {},
        setAttribute(name, value) { this.attributes[name] = value; },
        parentElement: {
            querySelector() { return available; },
            classList: {
                toggle(name, enabled) { enabled ? classes.add(name) : classes.delete(name); }
            }
        },
        available,
        classes
    };
}

const give = makeInput('give', 'gold', 0);
const receive = makeInput('receive', 'gold', 0);
const elements = {
    'temporary-objectives-list': { addEventListener() {} },
    'resource-trade-target': { value: '1' },
    'resource-trade-title': {},
    'resource-trade-error': {},
    'resource-trade-amounts': {},
    'resource-trade-form': { style: {}, offsetWidth: 200, offsetHeight: 300 },
    'resource-trade-modal': { classList: { remove() {}, contains() { return false; } } },
    'resource-trade-request-modal': { classList: { add() {} } },
    'resource-purchases-p1': { before(button) { elements[button.id] = button; } }
};
const document = {
    getElementById(id) { return elements[id]; },
    querySelectorAll() { return [give, receive]; },
    createElement() {
        return {
            classList: { toggle() {} },
            getBoundingClientRect() { return { left: 100, top: 100, bottom: 130, width: 30 }; },
            addEventListener(name, handler) { this[name] = handler; },
            setAttribute(name, value) { this[name] = value; }
        };
    }
};
const state = {
    turnIndex: 0, phase: 'PLANNING', multiplayer: false,
    committed: [false, false],
    showResourcesToOthers: true, resources: [{ gold: 3 }, { gold: 2 }]
};
const context = vm.createContext({
    document, window: { innerWidth: 800, innerHeight: 600 }, gameState: state,
    PLAYERS: [{ name: 'Red' }, { name: 'Blue' }],
    RESOURCE_TYPES: [{ key: 'gold', label: 'Gold', icon: 'G' }],
    escapeHtml: value => value,
    Multiplayer: { isPendingCommit: () => false },
    getPendingResourceTrades: () => []
});
vm.runInContext(fs.readFileSync('js/status-ui.js', 'utf8'), context);
const { show, update, renderButton } = vm.runInContext(
    '({ show: showResourceTradeProposal, update: updateResourceTradeAvailability, renderButton: renderBroadcastTradeButton })', context);

show(1);
assert.match(elements['resource-trade-amounts'].innerHTML, /name="give-gold"/);
assert.match(elements['resource-trade-amounts'].innerHTML, /name="receive-gold"/);
assert.equal(give.available.textContent, '/3');
assert.equal(receive.available.textContent, '/2');
give.valueAsNumber = 4;
receive.valueAsNumber = 2;
update();
assert(give.classes.has('insufficient'));
assert.equal(give.attributes['aria-invalid'], 'true');
assert(!receive.classes.has('insufficient'), 'A balance equal to the amount is sufficient');
receive.valueAsNumber = 3;
update();
assert(receive.classes.has('insufficient'));
state.resources[0].gold = 5;
state.showResourcesToOthers = false;
update();
assert.equal(give.available.textContent, '/5');
assert(!give.classes.has('insufficient'), 'Changed stocks update the warning');
assert.equal(receive.available.textContent, '/?');
assert(!receive.classes.has('insufficient'), 'Private stocks must not leak through warnings');
assert.equal(receive.attributes['aria-invalid'], 'false');
state.showResourcesToOthers = true;
state.resources[1] = null;
update();
assert.equal(receive.available.textContent, '/?');
show(-1);
assert.equal(elements['resource-trade-title'].innerText, 'Resource exchange with all players');
assert.equal(receive.available.textContent, '/?', 'Broadcasts cannot show a single recipient stockpile');
renderButton(1, true);
const button = elements['broadcast-trade-p1'];
assert.equal(button['aria-label'], 'Exchange resources with all players');
assert.equal(button.disabled, false);
elements['resource-trade-target'].value = '1';
button.click();
assert.equal(elements['resource-trade-target'].value, '-1', 'The action button opens a broadcast proposal');
assert.equal(elements['resource-trade-form'].style.top, '134px', 'The broadcast proposal opens below its button');
state.committed[0] = true;
renderButton(1, true);
assert(button.disabled, 'Committed players cannot initiate a broadcast');
console.log('Resource exchange popup availability checks passed.');
