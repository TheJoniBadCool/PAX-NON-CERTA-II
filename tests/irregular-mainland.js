// Run with: node tests/irregular-mainland.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const context = vm.createContext({ console, randomLevel: () => 0 });
for (const name of ['constants', 'models', 'game-state', 'map-geometry', 'board-utils',
    'setup-utils', 'board-setup', 'movement-rules']) {
    vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context);
}
const api = vm.runInContext(`const gameState = new GameState(); ({
    state: gameState, getTerritoryMap, createTerritoryMap, createStartingBoard,
    isValidCustomMap, isValidSavedSetup, normalizeSavedSetup, getProvinceIndex, getBiome,
    getTowerGate, isTowerPiece, isRiverEmbarkation, isRiverDisembarkation
})`, context);

function connected(map, ids) {
    const allowed = new Set(ids), seen = new Set([ids[0]]), queue = [ids[0]];
    for (let i = 0; i < queue.length; i++) {
        for (const id of map.cells[queue[i]].neighbors) {
            if (allowed.has(id) && !seen.has(id)) { seen.add(id); queue.push(id); }
        }
    }
    return seen.size === ids.length;
}

for (const size of [12, 16, 20, 24, 28, 32, 36]) {
    for (const seed of ['coast-a', 'coast-b']) {
        const map = api.getTerritoryMap(size, seed, 'realistic', 'same', false, 'island', 'irregular-mainland');
        const again = api.createTerritoryMap(size, seed, 'realistic', 'same', 'irregular-mainland');
        assert.equal(JSON.stringify(map), JSON.stringify(again), 'Seed reproduces the complete map');
        const land = map.cells.filter(cell => map.provinceCells[cell.id] >= 0);
        const sea = map.cells.filter(cell => map.provinceCells[cell.id] === -1);
        assert(sea.length >= size * size * 0.2 && land.length > sea.length,
            'The coastline must remove substantial area, not just nick the outer rim');
        assert(sea.some(cell => {
            const row = Math.floor(cell.id / size), column = cell.id % size;
            return Math.min(row, column, size - 1 - row, size - 1 - column) >= Math.floor(size * 0.15);
        }), 'Bays must reach beyond the outermost row of cells');
        const rows = land.map(cell => Math.floor(cell.id / size));
        const columns = land.map(cell => cell.id % size);
        const boundingArea = (Math.max(...rows) - Math.min(...rows) + 1) *
            (Math.max(...columns) - Math.min(...columns) + 1);
        assert(land.length / boundingArea < 0.85, 'The land silhouette must not fill a rectangle');
        assert(connected(map, land.map(cell => cell.id)), 'Mainland is connected');
        assert(sea.some(cell => cell.neighbors.some(id => map.provinceCells[id] >= 0)));
        assert(sea.every(cell => cell.biome === 'sea'));
        assert([0, size - 1, size * size - 1, size * size - size]
            .every(id => map.provinceCells[id] === -1), 'Corners may become ocean');
        const anchors = [[0, 0], [size, 0], [size, size], [0, size]].map(([x, y]) =>
            land.reduce((best, cell) => (cell.center.x - x) ** 2 + (cell.center.y - y) ** 2 <
                (best.center.x - x) ** 2 + (best.center.y - y) ** 2 ? cell : best));
        assert.deepEqual(anchors.map(cell => map.provinceCells[cell.id]), [0, 3, 15, 12],
            'Corner starting provinces follow the closest mainland territories');
        let area = 0;
        for (const cell of map.cells) {
            assert(cell.polygon.length >= 3);
            area += cell.polygon.reduce((sum, a, i) => {
                const b = cell.polygon[(i + 1) % cell.polygon.length];
                return sum + a[0] * b[1] - b[0] * a[1];
            }, 0) / 2;
            assert(cell.neighbors.every(id => map.cells[id].neighbors.includes(cell.id)));
        }
        assert(Math.abs(area - size * size) < 1e-6, 'Polygons cover the original domain');
        for (let p = 0; p < 16; p++) {
            const ids = land.filter(cell => map.provinceCells[cell.id] === p).map(cell => cell.id);
            assert(ids.length >= Math.floor(land.length / 16) && ids.length <= Math.ceil(land.length / 16));
            assert(connected(map, ids), `Province ${p} is connected`);
        }
        const square = api.getTerritoryMap(size, seed, 'legacy', 'same', false, 'island', 'square');
        const legacy = api.createTerritoryMap(size, seed);
        assert.equal(JSON.stringify(square), JSON.stringify(legacy), 'Square output is unchanged');
        assert.equal(JSON.stringify(square.cells.map(cell => cell.polygon)),
            JSON.stringify(map.cells.map(cell => cell.polygon)));
    }
}

for (const size of [12, 16, 20, 24, 28, 32, 36]) for (const seed of ['coast-a', 'coast-b']) {
    const starting = api.createStartingBoard([true, true, true, true], size, seed,
        null, 'zero', '16', 'off', true, null, 'corner', 'default', 1,
        'legacy', 'same', true, true, 'island', 'irregular-mainland');
    const map = api.getTerritoryMap(size, seed, 'legacy', 'same', true, 'island', 'irregular-mainland');
    assert(api.isValidCustomMap(starting, size));
    Object.assign(api.state, starting, { boardSize: size });
    const open = [];
    for (let id = 0; id < size * size; id++) {
        const r = Math.floor(id / size), c = id % size, province = map.provinceCells[id];
        assert.equal(api.getProvinceIndex(r, c, size), province);
        if (province < 0) {
            assert.equal(starting.board[r][c], null);
            assert.equal(api.getBiome(r, c), 'sea');
        } else {
            assert.notEqual(starting.biomes[r][c], 'sea');
            if (starting.biomes[r][c] !== 'mountain' && !api.isTowerPiece(starting.board[r][c])) open.push(id);
        }
        if (api.isTowerPiece(starting.board[r][c])) {
            const [dr, dc] = api.getTowerGate(starting.board[r][c]);
            assert.equal(api.getProvinceIndex(r + dr, c + dc, size, map), province);
            assert(!['mountain', 'sea'].includes(starting.biomes[r + dr][c + dc]));
        }
    }
    assert(connected(map, open), 'Mountains and castles do not disconnect passable land');
    starting.provinceResources.forEach((resource, province) => {
        assert.equal(api.getProvinceIndex(resource.row, resource.column, size, map), province);
        assert.notEqual(starting.biomes[resource.row][resource.column], 'sea');
    });
    const sea = map.cells.find(cell => cell.id < size * size && cell.biome === 'sea' &&
        cell.neighbors.some(id => map.provinceCells[id] >= 0));
    const neighbor = sea.neighbors.find(id => map.provinceCells[id] >= 0);
    const waterRef = [Math.floor(sea.id / size), sea.id % size];
    const landRef = [Math.floor(neighbor / size), neighbor % size];
    if (api.getBiome(...landRef) !== 'river') {
        assert(api.isRiverEmbarkation(landRef, waterRef));
        assert(api.isRiverDisembarkation(waterRef, landRef));
    }
    const invalid = JSON.parse(JSON.stringify(starting));
    invalid.biomes[waterRef[0]][waterRef[1]] = 'plains';
    assert(!api.isValidCustomMap(invalid, size));
    const invalidResource = JSON.parse(JSON.stringify(starting));
    Object.assign(invalidResource.provinceResources[0], { row: waterRef[0], column: waterRef[1] });
    assert(!api.isValidCustomMap(invalidResource, size));
    const saved = { activePlayers: [true, true, true, true], board: starting.board,
        sandbox: true, map: starting };
    assert(api.isValidSavedSetup(saved));
    const badSaved = JSON.parse(JSON.stringify(saved));
    badSaved.board[waterRef[0]][waterRef[1]] = {
        player: 1, contents: [{ player: 1, type: 'p' }]
    };
    assert(!api.isValidSavedSetup(badSaved), 'Saved setups cannot place units on interior sea');
    assert(!api.isValidCustomMap({ ...starting, mapShape: 'invalid' }, size));
    assert(!api.isValidSavedSetup({ ...saved, mapShape: 'irregular-mainland', map: null }));
    assert(!api.isValidSavedSetup({ ...saved, mapShape: 'square' }));
}
for (const variety of ['same', 'small', 'medium', 'large']) {
    const map = api.getTerritoryMap(12, 'size-variety', 'realistic', variety, false, 'island', 'irregular-mainland');
    const land = map.provinceCells.filter(province => province >= 0);
    const limits = { same: [36, 36], small: [32, 40], medium: [26, 44], large: [20, 50] }[variety];
    for (let p = 0; p < 16; p++) {
        const ids = map.cells.filter(cell => map.provinceCells[cell.id] === p).map(cell => cell.id);
        assert(ids.length >= Math.max(2, Math.floor(limits[0] * land.length / 576)));
        assert(ids.length <= Math.ceil(limits[1] * land.length / 576));
        assert(connected(map, ids));
    }
}
const old = api.normalizeSavedSetup({ activePlayers: [true, true], board: [] });
assert.equal(old.mapShape, 'square');
assert.equal(api.state.mapShape, 'irregular-mainland');
assert.throws(() => api.createTerritoryMap(12, 'x', 'legacy', 'same', 'invalid'), /Unsupported map shape/);
console.log('Irregular geometry, provinces, placement, sea transitions and compatibility checks passed.');
