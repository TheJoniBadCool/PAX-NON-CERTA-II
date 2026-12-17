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
        events: [],
        stepUp() { this.valueAsNumber++; },
        stepDown() { this.valueAsNumber = Math.max(0, this.valueAsNumber - 1); },
        dispatchEvent(event) { this.events.push(event); },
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
    document, Event, window: { innerWidth: 800, innerHeight: 600 }, gameState: state,
    PLAYERS: [{ name: 'Red' }, { name: 'Blue' }],
    RESOURCE_TYPES: [{ key: 'gold', label: 'Gold', icon: 'G' }],
    escapeHtml: value => value,
    Multiplayer: { isPendingCommit: () => false },
    getPendingResourceTrades: () => []
});
vm.runInContext(fs.readFileSync('js/status-ui.js', 'utf8'), context);
const { show, update, step, renderButton } = vm.runInContext(
    '({ show: showResourceTradeProposal, update: updateResourceTradeAvailability, step: stepResourceTradeAmount, renderButton: renderBroadcastTradeButton })', context);

show(1);
assert.match(elements['resource-trade-amounts'].innerHTML, /name="give-gold"/);
assert.match(elements['resource-trade-amounts'].innerHTML, /name="receive-gold"/);
for (const side of ['You give', 'They give']) {
    assert.match(elements['resource-trade-amounts'].innerHTML,
        new RegExp(`type="button" data-trade-step="-1" aria-label="Decrease ${side} Gold"`));
    assert.match(elements['resource-trade-amounts'].innerHTML,
        new RegExp(`type="button" data-trade-step="1" aria-label="Increase ${side} Gold"`));
}
const stepButton = {
    dataset: { tradeStep: '1' }, disabled: false,
    parentElement: { querySelector: () => give }
};
const stepEvent = { target: { closest: () => stepButton } };
step(stepEvent);
assert.equal(give.valueAsNumber, 1, 'Increase steps the selected amount by one');
assert.equal(receive.valueAsNumber, 0, 'Other amounts are unchanged');
assert.equal(give.events[0].type, 'input');
assert.equal(give.events[0].bubbles, true, 'Stepping notifies the form input listener');
stepButton.dataset.tradeStep = '-1';
step(stepEvent);
step(stepEvent);
assert.equal(give.valueAsNumber, 0, 'Decrease respects the zero minimum');
stepButton.disabled = true;
step(stepEvent);
assert.equal(give.events.length, 3, 'Disabled controls cannot change amounts');
step({ target: { closest: () => null } });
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
assert.equal(receive.available.textContent, '/?', 'Broadcasts cannot show a single recipient stockpile');
const html = fs.readFileSync('PaxNonCerta.html', 'utf8');
const proposal = html.match(/<div id="resource-trade-modal"[\s\S]*?<\/form>/)[0];
assert.match(proposal, /role="dialog"[^>]*aria-label="Resource exchange"/);
assert.doesNotMatch(proposal, /<h2|resource-trade-title/, 'The proposal has no visible heading');
assert.match(proposal, /pending-trade-arrow-give" aria-hidden="true">↓<\/span> You give/);
assert.match(proposal, /pending-trade-arrow-receive" aria-hidden="true">↑<\/span> They give/);
const styles = fs.readFileSync('styles.css', 'utf8');
assert.match(styles, /\.resource-trade-table input\s*\{[^}]*width:\s*2rem;/);
assert.match(styles, /\.resource-trade-step\s*\{[^}]*min-width:\s*1\.5rem;/);
assert.match(styles, /\.pending-trade-arrow-give\s*\{\s*color:\s*#ef4444;/);
assert.match(styles, /\.pending-trade-arrow-receive\s*\{\s*color:\s*#22c55e;/);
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
