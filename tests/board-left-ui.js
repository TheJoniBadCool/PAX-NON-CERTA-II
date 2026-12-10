// Run with: node tests/board-left-ui.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const elements = new Map();
function element(id) {
    if (!elements.has(id)) {
        elements.set(id, {
            innerHTML: '', innerText: '',
            classList: { add() {}, remove() {} },
            addEventListener() {}
        });
    }
    return elements.get(id);
}
const gameState = {
    turnIndex: 0, scores: [0], victoryPoints: 24, defeatPoints: -24,
    objectives: [Array.from({ length: 6 }, (_, index) => ({
        label: `Objective ${index + 1}`, points: 1, completed: false
    }))],
    missionPoints: [0],
    missionBatches: [{ expiresRound: 12, missions: [] }]
};
const context = vm.createContext({
    document: { getElementById: element },
    gameState,
    PLAYERS: [{ name: 'Host' }],
    getObjectiveLabel: objective => objective.label,
    escapeHtml: text => text
});
vm.runInContext(fs.readFileSync('js/status-ui.js', 'utf8'), context);
for (const points of [0, 3, -2]) {
    gameState.missionPoints[0] = points;
    vm.runInContext('renderObjectives()', context);
    assert.equal(element('temporary-objectives-summary').innerText,
        'Refresh after round 12 · −2 if none succeed (when available)');
    assert.equal((element('objectives-list').innerHTML.match(/<li /g) || []).length, 6);
}

const css = fs.readFileSync('styles.css', 'utf8');
assert.match(css, /\.layout-board-left \.objectives-section:not\(\.temporary-objectives\) \.objectives-scroll\s*\{[^}]*max-height:\s*9rem;/);
assert.match(css, /\.layout-board-left \.board-objectives\s*\{[^}]*align-self:\s*stretch;/);
assert.match(css, /\.layout-board-left \.objectives-panel\s*\{[^}]*flex:\s*1 0 auto;/);
assert.match(css, /\.layout-board-left \.board-player-actions\s*\{[^}]*display:\s*grid;[^}]*flex:\s*1 1 100%;[^}]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\);/);
assert.match(css, /\.layout-board-left \.board-player-actions \.player-purchase-actions\s*\{[^}]*display:\s*contents;/);
assert.match(css, /\.layout-board-left \.board-player-actions \.player-purchase-actions > \.diplomacy-button,\s*\.layout-board-left \.board-player-actions \.player-purchase-actions > \.diplomacy-menu > summary\s*\{[^}]*height:\s*100%;[^}]*min-height:\s*4rem;/);
assert.match(css, /\.layout-board-left \.plan-column\s*\{[^}]*align-self:\s*stretch;[^}]*justify-content:\s*space-between;/);
assert.match(css, /\.layout-board-left #btn-finish-plan,\s*\.layout-board-left #btn-clear-plan\s*\{[^}]*transform:\s*translateY\(-0\.5rem\);/);
console.log('Board-left controls and objectives checks passed.');
