// Run with: node tests/province-distribution.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

function element() {
    const node = {
        children: [], className: '', title: '', style: { setProperty(key, value) { this[key] = value; } },
        setAttribute() {}, addEventListener() {},
        appendChild(child) { this.children.push(child); },
        set innerHTML(value) { this.children = []; }
    };
    node.classList = { add(name) { node.className += ` ${name}`; } };
    return node;
}
const context = vm.createContext({ console, randomLevel: () => 0,
    document: { createElement: element } });
for (const name of ['constants', 'models', 'game-state', 'map-geometry', 'board-utils',
    'setup-utils', 'board-setup']) {
    vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context);
}
const api = vm.runInContext(`const gameState = new GameState(); ({
    state: gameState, createTerritoryMap, createProvinceCells, getTerritoryMap,
    getProvinceSizeRange, getProvinceIndex, createStartingBoard, getProvinceOwners,
    isTowerPiece, getTowerGate, renderMapPreview, isValidCustomMap
})`, context);
api.state.seaEnabled = false;

for (const size of [12, 16, 20, 24, 28, 32, 36]) {
    const legacy = api.createTerritoryMap(size, 'distribution');
    for (const variety of ['same', 'small', 'medium', 'large']) {
        const range = Array.from(api.getProvinceSizeRange(size, variety));
        const examples = { same: [36, 36], small: [32, 40], medium: [26, 44], large: [20, 50] };
        assert.deepEqual(range, examples[variety].map((n, i) =>
            i ? Math.floor(n * size ** 2 / 576) : Math.ceil(n * size ** 2 / 576)));
        for (let seed = 0; seed < 40; seed++) {
            const provinces = api.createProvinceCells(size, seed, legacy.cells, 'realistic', variety);
            assert.equal(provinces.length, size ** 2);
            assert.equal(new Set(provinces).size, 16);
            assert.deepEqual(Array.from(provinces), Array.from(
                api.createProvinceCells(size, seed, legacy.cells, 'realistic', variety)));
            let totalAspectRatio = 0;
            let maximumAspectRatio = 0;
            for (let province = 0; province < 16; province++) {
                const members = legacy.cells.filter(cell => provinces[cell.id] === province);
                assert(members.length >= range[0] && members.length <= range[1]);
                const rows = members.map(cell => Math.floor(cell.id / size));
                const columns = members.map(cell => cell.id % size);
                const width = Math.max(...columns) - Math.min(...columns) + 1;
                const height = Math.max(...rows) - Math.min(...rows) + 1;
                const aspectRatio = Math.max(width / height, height / width);
                totalAspectRatio += aspectRatio;
                maximumAspectRatio = Math.max(maximumAspectRatio, aspectRatio);
                const seen = new Set([members[0].id]), queue = [members[0].id];
                for (let i = 0; i < queue.length; i++) {
                    for (const id of legacy.cells[queue[i]].neighbors) {
                        if (provinces[id] === province && !seen.has(id)) {
                            seen.add(id);
                            queue.push(id);
                        }
                    }
                }
                assert.equal(seen.size, members.length, 'Each province must be shared-edge connected');
            }
            assert(totalAspectRatio / 16 <= 1.7, 'Provinces should stay compact overall');
            assert(maximumAspectRatio <= 3, 'No province should be excessively stretched');
            assert.deepEqual([0, size - 1, size ** 2 - 1, size ** 2 - size].map(id =>
                provinces[id]), [0, 3, 15, 12], 'Corner provinces retain their identities');
        }
        const starting = api.createStartingBoard([true, true, true, true], size,
            'distribution', null, 'zero', '16', 'off', true, null, 'corner', 'default',
            1, 'realistic', variety);
        const map = api.getTerritoryMap(size, starting.mapSeed, 'realistic', variety);
        assert.notDeepEqual(Array.from(map.provinceCells), Array.from(legacy.provinceCells));
        assert.deepEqual(map.cells, legacy.cells, 'Province settings must not change cell geometry');
        assert(api.isValidCustomMap(starting, size), 'Saved procedural maps validate independently of active settings');
        const castles = Array(16).fill(0);
        starting.board.forEach((row, r) => row.forEach((piece, c) => {
            if (!api.isTowerPiece(piece)) return;
            const province = api.getProvinceIndex(r, c, size, map);
            castles[province]++;
            const [dr, dc] = api.getTowerGate(piece);
            assert.equal(api.getProvinceIndex(r + dr, c + dc, size, map), province);
            assert.equal(starting.biomes[r + dr][c + dc], 'plains',
                'Procedurally generated gate cells must be plains');
        }));
        assert.deepEqual(castles, Array(16).fill(1));
        starting.provinceResources.forEach((resource, province) => {
            assert.equal(api.getProvinceIndex(resource.row, resource.column, size, map), province);
            assert.notEqual(starting.biomes[resource.row][resource.column], 'mountain');
        });
        const preview = element();
        api.renderMapPreview(preview, starting, size);
        const svg = decodeURIComponent(preview.style['--territory-borders']);
        assert.equal((svg.match(/stroke-width="0.055"/g) || []).length,
            map.borders.filter(edge => edge.cells[1] < 0 ||
                map.provinceCells[edge.cells[0]] !== map.provinceCells[edge.cells[1]]).length);
        assert.equal(preview.children.length, size ** 2);
        const owners = api.getProvinceOwners(starting.board, map);
        preview.children.forEach((square, id) => {
            const owner = owners[map.provinceCells[id]];
            assert.equal(square.className.match(/\bzone-p(\d+)\b/)?.[1] || null,
                owner ? String(owner) : null, 'Preview ownership follows its own procedural map');
        });
        const restored = api.createStartingBoard([true, true, true, true], size,
            starting.mapSeed, starting.board, 'zero', '16', 'off', true, starting,
            'custom', 'default', 1, 'realistic', variety);
        assert.deepEqual(restored.biomes, starting.biomes);
        assert.deepEqual(restored.provinceResources, starting.provinceResources);
        Object.assign(api.state, starting, { boardSize: size });
        for (let id = 0; id < size ** 2; id++) {
            assert.equal(api.getProvinceIndex(Math.floor(id / size), id % size, size), map.provinceCells[id]);
        }
        api.state.provinceDistribution = 'legacy';
        assert.deepEqual(Array.from(api.getTerritoryMap(size, 'distribution', 'legacy', variety).provinceCells),
            Array.from(legacy.provinceCells), 'Legacy ignores size variety');
    }
}
const fullCorner = api.createStartingBoard([true, true, true, true], 12,
    'full-corner', null, 'zero', '16', 'off', true, null, 'corner', 'default',
    4, 'realistic', 'large');
const fullMap = api.getTerritoryMap(12, 'full-corner', 'realistic', 'large');
const fullOwners = Array.from(api.getProvinceOwners(fullCorner.board, fullMap));
for (let player = 1; player <= 4; player++) {
    assert.equal(fullOwners.filter(owner => owner === player).length, 4);
}
assert.throws(() => api.getProvinceSizeRange(24, 'invalid'), /Unsupported/);
assert.throws(() => api.createTerritoryMap(12, 'test', 'invalid'), /Unsupported/);
console.log('Procedural province sizes, connectivity, seeds, placement, saves and preview checks passed.');
