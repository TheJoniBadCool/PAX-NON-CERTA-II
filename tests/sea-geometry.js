// Run with: node tests/sea-geometry.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const context = vm.createContext({ console, randomLevel: () => 0 });
for (const name of ['constants', 'models', 'game-state', 'setup-utils', 'map-geometry',
    'board-utils', 'resource-purchases', 'board-setup']) {
    vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context);
}
const api = vm.runInContext(`const gameState = new GameState(); ({
    state: gameState, getTerritoryMap, getRiverDisplayMap, territoryIdToRef,
    territoryRefToId, isValidTerritoryReference, sharedTerritoryEdge,
    getPiecesAt, putPieceAt, removePieceAt, getBoardRows, getProvinceIndex,
    getBiome, createUnit, getTerritoriesInRange, createStartingBoard
})`, context);
const area = polygon => Math.abs(polygon.reduce((sum, a, i) => {
    const b = polygon[(i + 1) % polygon.length];
    return sum + a[0] * b[1] - b[0] * a[1];
}, 0)) / 2;
for (const size of [12, 16, 20, 24, 28, 32, 36]) {
    for (const distribution of ['legacy', 'realistic']) {
        const seed = `sea-${size}`;
        const land = api.getTerritoryMap(size, seed, distribution, 'same', false);
        const generate = (enabled, shape) => api.createStartingBoard(
            [true, true, true, true], size, seed, null, 'zero', '16', 'tiered', true,
            null, 'corner', 'default', 1, distribution, 'same', true, enabled, shape);
        const landStarting = generate(false, 'island');
        for (const shape of ['island', 'peninsula']) {
            const starting = generate(true, shape);
            for (const key of ['board', 'biomes', 'provinceResources']) {
                assert.equal(JSON.stringify(starting[key]), JSON.stringify(landStarting[key]),
                    `Sea preserves generated land ${key}, including rivers and gates`);
            }
            const map = api.getTerritoryMap(size, seed, distribution, 'same', true, shape);
            assert.equal(JSON.stringify(map), JSON.stringify(api.getTerritoryMap(size, seed, distribution, 'same', true, shape)));
            assert.equal(JSON.stringify(map.provinceCells), JSON.stringify(land.provinceCells));
            assert.equal(JSON.stringify(map.provinceNeighbors), JSON.stringify(land.provinceNeighbors));
            for (const cell of land.cells) {
                const attached = map.cells[cell.id];
                assert.equal(JSON.stringify(attached.polygon), JSON.stringify(cell.polygon));
                assert.equal(JSON.stringify(attached.center), JSON.stringify(cell.center));
                assert.deepEqual([...attached.neighbors].filter(id => id < size * size), [...cell.neighbors]);
            }
            const sea = map.cells.slice(size * size);
            assert(sea.length > 0 && sea.length < size * 5);
            const distance = new Map();
            const queue = [];
            for (const cell of sea) {
                if (cell.neighbors.some(id => id < size * size)) {
                    distance.set(cell.id, 1); queue.push(cell.id);
                }
            }
            for (let i = 0; i < queue.length; i++) {
                for (const next of map.cells[queue[i]].neighbors) {
                    if (next < size * size || distance.has(next)) continue;
                    distance.set(next, distance.get(queue[i]) + 1); queue.push(next);
                }
            }
            const connected = new Set([sea[0].id]), flood = [sea[0].id];
            for (let i = 0; i < flood.length; i++) {
                for (const id of map.cells[flood[i]].neighbors) {
                    if (id >= size * size && !connected.has(id)) { connected.add(id); flood.push(id); }
                }
            }
            assert.equal(connected.size, sea.length, 'Sea is a single connected graph');
            assert.equal(distance.size, sea.length);
            const sides = shape === 'island' ? ['north', 'east', 'south', 'west'] : ['north', 'east'];
            for (const side of sides) for (const layer of [1, 2]) {
                assert(sea.some(cell => cell.seaSide === side && distance.get(cell.id) === layer));
            }
            for (const cell of sea) {
                assert.equal(distance.get(cell.id), cell.seaLayer, 'Exactly two graph layers');
                assert(cell.polygon.every(([x, y]) => x <= 0 || x >= size || y <= 0 || y >= size));
                assert(area(cell.polygon) > 0 && cell.unitSize > 0);
                cell.polygon.forEach((a, i) => {
                    const b = cell.polygon[(i + 1) % cell.polygon.length];
                    const c = cell.polygon[(i + 2) % cell.polygon.length];
                    assert((b[0] - a[0]) * (c[1] - b[1]) -
                        (b[1] - a[1]) * (c[0] - b[0]) >= -1e-8, 'Sea polygons are convex');
                });
                for (const id of cell.neighbors) {
                    assert(map.cells[id].neighbors.includes(cell.id));
                    assert(cell.polygon.some((a, i) => map.cells[id].polygon.some((b, j) =>
                        api.sharedTerritoryEdge(a, cell.polygon[(i + 1) % cell.polygon.length],
                            b, map.cells[id].polygon[(j + 1) % map.cells[id].polygon.length]))),
                    'Movement edges have positive shared length');
                }
                const ref = api.territoryIdToRef(cell.id, map);
                assert.equal(ref[0], size);
                assert.equal(api.territoryRefToId(ref, map), cell.id);
            }
            const expectedArea = map.bounds.width * map.bounds.height - size * size;
            assert(Math.abs(sea.reduce((sum, cell) => sum + area(cell.polygon), 0) - expectedArea) < 1e-6,
                'Polygons cover the complete exterior without holes');
            const nonCorner = sea.filter(cell => cell.width <= 2.8 && cell.height <= 2.8);
            const target = size <= 16 ? 2 : size <= 24 ? 3 : 3.5;
            const average = nonCorner.reduce((sum, cell) => sum + area(cell.polygon), 0) / nonCorner.length;
            assert(average > target * 0.6 && average < target * 1.4, `Measured mean Sea area ${average}`);
            const contactMean = sea.filter(cell => cell.seaLayer === 1).reduce((sum, cell) =>
                sum + cell.neighbors.filter(id => id < size * size).length, 0) /
                sea.filter(cell => cell.seaLayer === 1).length;
            assert(contactMean >= 1.7 && contactMean <= 2.2);
            const biomes = Array.from({ length: size }, () => Array(size).fill('plains'));
            biomes[0][0] = biomes[0][1] = biomes[1][1] = 'river';
            const display = api.getRiverDisplayMap(map, biomes);
            assert.equal(display.cells.length, map.cells.length);
            for (const cell of display.cells.slice(size * size)) {
                assert.deepEqual([...cell.neighbors].sort((a, b) => a - b),
                    [...map.cells[cell.id].neighbors].sort((a, b) => a - b), 'River shaping preserves sea topology');
                for (const id of cell.neighbors) {
                    assert(cell.polygon.some((a, i) => display.cells[id].polygon.some((b, j) =>
                        api.sharedTerritoryEdge(a, cell.polygon[(i + 1) % cell.polygon.length],
                            b, display.cells[id].polygon[(j + 1) % display.cells[id].polygon.length]))),
                    'Displayed river mouths and Sea share the same coastal edges');
                }
            }
        }
    }
}
const state = api.state;
state.boardSize = 12; state.mapSeed = 'storage';
state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
state.seaBoard = Array(api.getTerritoryMap().cells.length - 144).fill(null);
const piece = { id: 'boat', player: 1, type: 'n', contents: [api.createUnit(1, 'n', 'sailor')] };
api.putPieceAt(12, 0, piece);
api.putPieceAt(12, 0, { ...piece, id: 'ally', player: 2 });
assert.equal(api.getPiecesAt(12, 0).length, 2);
assert.equal(api.getBoardRows().length, 13);
assert.equal(api.getBiome(12, 0), 'sea');
assert.equal(api.getProvinceIndex(12, 0, 12), -1);
api.removePieceAt(12, 0, 'boat');
assert.equal(api.getPiecesAt(12, 0)[0].id, 'ally');
assert(!api.isValidTerritoryReference([12, state.seaBoard.length]));
assert(!api.isValidTerritoryReference([13, 0]));
console.log('Sea geometry, two layers, land preservation, river composition and storage passed.');
