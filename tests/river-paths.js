// Run with: node tests/river-paths.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const context = vm.createContext({ console, randomLevel: () => 0 });
for (const name of ['constants', 'models', 'game-state', 'setup-utils', 'map-geometry',
    'board-utils', 'resource-purchases', 'board-setup']) {
    vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context);
}
const api = vm.runInContext(`const gameState = new GameState();
    ({ state: gameState, initBoard, createStartingBoard, createSeededRandom, getTerritoryMap,
        getRiverDisplayMap, generateRiverPaths, isTowerPiece, getTowerGate })`, context);

for (const size of [12, 16, 20, 24, 28, 32, 36]) {
    for (const seed of ['river-a', 'river-b']) {
        const starting = api.createStartingBoard([true, true], size, seed);
        const map = api.getTerritoryMap(size, seed);
        const before = JSON.stringify(starting);
        const paths = api.generateRiverPaths(starting.board, starting.biomes,
            api.createSeededRandom(seed), map);
        const again = api.generateRiverPaths(starting.board, starting.biomes,
            api.createSeededRandom(seed), map);
        assert.equal(JSON.stringify(paths), JSON.stringify(again), 'Routing is deterministic');
        assert.equal(JSON.stringify(starting), before, 'Routing does not mutate the map');
        assert(paths.length >= (size === 12 ? 1 : 2) && paths.length <= (size === 12 ? 3 : 4),
            `${size}: generated river count is outside its requested range`);
        const starts = new Set();
        for (const path of paths) {
            const ids = path.map(([row, column]) => row * size + column);
            assert(!starts.has(ids[0]), 'Rivers have distinct sources');
            starts.add(ids[0]);
            assert(map.cells[ids[0]].neighbors.some(id =>
                starting.biomes[Math.floor(id / size)][id % size] === 'mountain'),
            'Each river starts adjacent to a mountain');
            assert(map.borders.some(border => border.cells[0] === ids[ids.length - 1] &&
                border.cells[1] === -1), 'Each river reaches the edge of the map');
            assert.equal(new Set(ids).size, ids.length, 'A river does not loop');
            path.forEach(([row, column], index) => {
                assert.notEqual(starting.biomes[row][column], 'mountain');
                assert.equal(starting.board[row][column], null);
                if (index) assert(map.cells[ids[index - 1]].neighbors.includes(ids[index]));
            });
        }
        const blocked = starting.board.map(row => row.map(() => ({ type: 'r' })));
        assert.equal(api.generateRiverPaths(blocked, starting.biomes,
            api.createSeededRandom(seed), map).length, 0,
        'An obstructed map produces fewer rivers rather than invalid paths');
        const generated = api.createStartingBoard([true, true], size, seed, null,
            undefined, undefined, undefined, undefined, null, 'corner',
            undefined, undefined, undefined, undefined, true);
        const regenerated = api.createStartingBoard([true, true], size, seed, null,
            undefined, undefined, undefined, undefined, null, 'corner',
            undefined, undefined, undefined, undefined, true);
        assert.equal(JSON.stringify(generated), JSON.stringify(regenerated),
            'Starting boards with rivers are deterministic');
        generated.board.forEach((row, r) => row.forEach((piece, c) => {
            if (!api.isTowerPiece(piece)) return;
            const [dr, dc] = api.getTowerGate(piece);
            assert(['plains', 'river'].includes(generated.biomes[r + dr][c + dc]),
                'Generated gate cells may be plains or rivers, but not mountains, forests, or hills');
        }));
        assert(generated.biomes.flat().includes('river'), 'Enabled generation marks river cells');
        const riverMap = api.getRiverDisplayMap(map, generated.biomes);
        assert.equal(JSON.stringify(riverMap.delaunayEdges), JSON.stringify(map.delaunayEdges),
            'River shaping does not change movement adjacency');
        assert(riverMap.pieceSize >= map.pieceSize * 0.74, 'Piece icons retain a usable size');
        const ratios = map.cells.flatMap(cell => {
            if (generated.biomes[Math.floor(cell.id / size)][cell.id % size] !== 'river') return [];
            let xx = 0, xy = 0, yy = 0;
            cell.neighbors.filter(id => generated.biomes[Math.floor(id / size)][id % size] === 'river')
                .forEach(id => {
                    const dx = map.cells[id].center.x - cell.center.x;
                    const dy = map.cells[id].center.y - cell.center.y;
                    const length = dx * dx + dy * dy;
                    xx += dx * dx / length;
                    xy += dx * dy / length;
                    yy += dy * dy / length;
                });
            if (!xx && !yy) return [];
            const angle = Math.atan2(2 * xy, xx - yy) / 2;
            const axis = [Math.cos(angle), Math.sin(angle)];
            const points = riverMap.cells[cell.id].polygon.map(([x, y]) =>
                [x * axis[0] + y * axis[1], -x * axis[1] + y * axis[0]]);
            const along = points.map(point => point[0]);
            const across = points.map(point => point[1]);
            return [(Math.max(...along) - Math.min(...along)) /
                (Math.max(...across) - Math.min(...across))];
        });
        assert(ratios.length && ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length >= 1.7,
            'Generated river cells average close to twice as long as they are wide');
        let totalArea = 0;
        riverMap.cells.forEach(cell => {
            assert(cell.clearance > 0 && cell.unitSize > 0);
            cell.polygon.forEach(([x, y], i) => {
                const next = cell.polygon[(i + 1) % cell.polygon.length];
                const after = cell.polygon[(i + 2) % cell.polygon.length];
                totalArea += (x * next[1] - next[0] * y) / 2;
                assert((next[0] - x) * (after[1] - next[1]) -
                    (next[1] - y) * (after[0] - next[0]) >= -1e-7,
                'River and neighboring cells remain convex');
            });
        });
        assert(Math.abs(totalArea - size * size) < 1e-5, 'The reshaped map has no missing area');
        assert(!starting.biomes.flat().includes('river'), 'Rivers are disabled by default');
        assert.equal(JSON.stringify(generated.board), JSON.stringify(starting.board),
            'River generation does not change starting pieces');
        generated.biomes.forEach((row, r) => row.forEach((biome, c) => {
            if (biome !== 'river') return;
            assert.equal(generated.board[r][c], null, 'Rivers avoid every starting piece');
            assert.notEqual(starting.biomes[r][c], 'mountain', 'Rivers do not replace mountains');
        }));
        const preserved = api.createStartingBoard([true, true], size, seed, null,
            undefined, undefined, undefined, undefined, starting, 'corner',
            undefined, undefined, undefined, undefined, true);
        assert.equal(JSON.stringify(preserved.biomes), JSON.stringify(starting.biomes),
            'Edited or saved map terrain is preserved when rivers are enabled');
    }
}
api.state.activePlayers = [true, true, false, false];
api.state.startingPosition = 'corner';
api.state.riversEnabled = true;
const preview = api.createStartingBoard(api.state.activePlayers, 12, 'lobby-rivers', null,
    undefined, undefined, undefined, undefined, null, 'corner',
    undefined, undefined, undefined, undefined, true);
api.initBoard(null, 12, 'lobby-rivers');
assert.equal(JSON.stringify(api.state.board), JSON.stringify(preview.board));
assert.equal(JSON.stringify(api.state.biomes), JSON.stringify(preview.biomes),
    'Starting the game preserves the enabled river preview');
assert.equal(JSON.stringify(api.state.provinceResources), JSON.stringify(preview.provinceResources));
console.log('River path generation tests passed.');
