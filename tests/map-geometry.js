// Run with: node tests/map-geometry.js
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const styles = fs.readFileSync('styles.css', 'utf8');
assert.match(styles, /\.territory-board \.held-count\s*\{[^}]*font-size:\s*calc\(var\(--unit-font\) \* \.19\)/);
assert.match(styles, /\.territory-board \.capital-board-badge\s*\{[^}]*font-size:\s*calc\(var\(--unit-font\) \* \.20\)/);
assert.match(styles, /\.territory-board \.capital-board-badge\s*\{[^}]*left:\s*calc\(var\(--site-x\) - var\(--unit-width\) \* \.41\);[^}]*top:\s*calc\(var\(--site-y\) - var\(--unit-height\) \* \.43\)/);
assert.match(styles, /\.territory-board \.custom-stack-count\s*\{[^}]*font-size:\s*calc\(var\(--unit-font\) \* \.19\)/);
const context = vm.createContext({ console, randomLevel: () => 0 });
for (const name of ['constants', 'models', 'game-state', 'setup-utils', 'map-geometry',
    'board-utils', 'resource-purchases', 'movement-rules', 'board-setup', 'bot-observation',
    'battle-rules', 'bot-players', 'path-planning']) {
    vm.runInContext(fs.readFileSync(`js/${name}.js`, 'utf8'), context);
}
const api = vm.runInContext(`const gameState = new GameState(); ({
    state: gameState, createTerritoryMap, getTerritoryMap, getTerritoryNeighbors,
    getRiverDisplayMap, getTerritoriesInRange, getTerritoryDistance, getProvinceIndex, createStartingBoard,
    initBoard, getTowerGate, isTowerPiece, getAdjacentMoves, getValidMovesForPiece,
    getFogVisibility, hasNearbyBishop, createUnit, getBotObservation, bots: BotPlayers,
    getPathActionKind, getTerritoryPieceSize, positionTerritorySquare
})`, context);
for (const size of [12, 16]) {
    for (const seed of ['map-a', 'map-b', '12345']) {
        const map = api.createTerritoryMap(size, seed);
        const riverBiomes = Array.from({ length: size }, () => Array(size).fill('plains'));
        const riverRow = Math.floor(size / 2);
        riverBiomes[riverRow].fill('river');
        const riverMap = api.getRiverDisplayMap(map, riverBiomes);
        assert.strictEqual(api.getRiverDisplayMap(map, riverBiomes), riverMap,
            'Repeated rendering reuses the river geometry');
        assert.equal(JSON.stringify(riverMap.provinceCells), JSON.stringify(map.provinceCells));
        assert.equal(JSON.stringify(riverMap.delaunayEdges), JSON.stringify(map.delaunayEdges));
        const ratios = [];
        for (const cell of map.cells.filter(cell => Math.floor(cell.id / size) === riverRow)) {
            let xx = 0, xy = 0, yy = 0;
            for (const id of cell.neighbors.filter(id => Math.floor(id / size) === riverRow)) {
                const dx = map.cells[id].center.x - cell.center.x;
                const dy = map.cells[id].center.y - cell.center.y;
                const distance = dx * dx + dy * dy;
                xx += dx * dx / distance;
                xy += dx * dy / distance;
                yy += dy * dy / distance;
            }
            if (!xx && !yy) continue;
            const angle = Math.atan2(2 * xy, xx - yy) / 2;
            const axis = [Math.cos(angle), Math.sin(angle)];
            const points = riverMap.cells[cell.id].polygon.map(([x, y]) =>
                [x * axis[0] + y * axis[1], -x * axis[1] + y * axis[0]]);
            const along = points.map(point => point[0]);
            const across = points.map(point => point[1]);
            ratios.push((Math.max(...along) - Math.min(...along)) /
                (Math.max(...across) - Math.min(...across)));
        }
        assert(ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length >= 1.75,
            'River cells average approximately twice as long as they are wide along the flow');
        let riverMapArea = 0;
        riverMap.cells.forEach(cell => {
            assert(cell.unitSize > 0 && cell.clearance > 0);
            assert(cell.polygon.every(([x, y], i) => {
                const b = cell.polygon[(i + 1) % cell.polygon.length];
                const c = cell.polygon[(i + 2) % cell.polygon.length];
                riverMapArea += (x * b[1] - b[0] * y) / 2;
                return x >= -1e-8 && x <= size + 1e-8 && y >= -1e-8 && y <= size + 1e-8 &&
                    (b[0] - x) * (c[1] - b[1]) - (b[1] - y) * (c[0] - b[0]) >= -1e-7;
            }), 'Reshaped territories stay convex and inside the board');
        });
        assert(Math.abs(riverMapArea - size ** 2) < 1e-5,
            'Reshaped territories still cover the board');
        assert(riverMap.pieceSize >= map.pieceSize * 0.74,
            'Narrow rivers do not make all pieces excessively small');
        assert.equal(JSON.stringify(map), JSON.stringify(api.createTerritoryMap(size, seed)));
        assert.notEqual(JSON.stringify(map), JSON.stringify(api.createTerritoryMap(size, `${seed}-other`)));
        assert.equal(map.cells.length, size ** 2);
        assert.equal(map.pieceSize, Math.min(...map.cells.map(cell => cell.unitSize)),
            'The smallest fitted size sets the base piece size');
        for (const displayMap of [map, riverMap]) {
            let enlarged = 0;
            displayMap.cells.forEach(cell => {
                const pieceSize = api.getTerritoryPieceSize(cell, displayMap);
                assert(pieceSize <= cell.unitSize && pieceSize <= displayMap.pieceSize * 1.5);
                assert(pieceSize >= displayMap.pieceSize);
                if (pieceSize > displayMap.pieceSize * 1.01) enlarged++;
                const properties = {};
                const square = { style: { setProperty: (name, value) => { properties[name] = value; } } };
                api.positionTerritorySquare(square, Math.floor(cell.id / size), cell.id % size, displayMap);
                assert.equal(properties['--piece-width'], `${pieceSize / cell.width * 100}%`);
                assert.equal(properties['--piece-height'], `${pieceSize / cell.height * 100}%`);
            });
            assert(enlarged > displayMap.cells.length / 2, 'Most pieces grow beyond the smallest fitted size');
        }
        const iconScale = map.cells.map(cell => {
            const oldClearance = Math.min(...cell.polygon.map((a, i) => {
                const b = cell.polygon[(i + 1) % cell.polygon.length];
                return ((b[0] - a[0]) * (cell.site.y - a[1]) -
                    (b[1] - a[1]) * (cell.site.x - a[0])) /
                    Math.hypot(b[0] - a[0], b[1] - a[1]);
            }));
            return cell.unitSize / (Math.min(0.72, oldClearance * 1.3) * 0.82);
        }).sort((a, b) => a - b);
        assert(iconScale[Math.floor(iconScale.length / 2)] >= 1.5,
            'Typical piece icons are at least 50% larger than the previous double-shrunk sizing');
        let area = 0;
        map.cells.forEach(cell => {
            assert(cell.polygon.length >= 3 && cell.width > 0 && cell.height > 0);
            assert(Number.isFinite(cell.clearance) && cell.clearance > 0);
            assert(cell.unitSize > 0 && cell.unitSize <= 0.98);
            assert(api.getTerritoryPieceSize(cell, map) <= cell.unitSize, 'Each piece fits its territory');
            for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
                const x = cell.center.x + dx * cell.unitSize / 2;
                const y = cell.center.y + dy * cell.unitSize / 2;
                assert(cell.polygon.every((a, i) => {
                    const b = cell.polygon[(i + 1) % cell.polygon.length];
                    return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) >= 0;
                }), 'Enlarged icon bounds fit inside the polygon');
            }
            cell.polygon.forEach(([x, y], i) => {
                assert(x >= -1e-8 && x <= size + 1e-8 && y >= -1e-8 && y <= size + 1e-8);
                const next = cell.polygon[(i + 1) % cell.polygon.length];
                area += (x * next[1] - next[0] * y) / 2;
                const dx = next[0] - x, dy = next[1] - y;
                assert(dx * (cell.site.y - y) - dy * (cell.site.x - x) >= -1e-7,
                    'The site lies inside its convex polygon');
                const midpoint = [(x + next[0]) / 2, (y + next[1]) / 2];
                const ownDistance = (midpoint[0] - cell.site.x) ** 2 +
                    (midpoint[1] - cell.site.y) ** 2;
                for (const other of map.cells) {
                    assert((midpoint[0] - other.site.x) ** 2 +
                        (midpoint[1] - other.site.y) ** 2 >= ownDistance - 1e-7,
                    'Each clipped polygon is a nearest-site Voronoi cell');
                }
            });
            assert.equal(new Set(cell.neighbors).size, cell.neighbors.length);
            cell.neighbors.forEach(id => {
                assert(map.cells[id].neighbors.includes(cell.id), 'Adjacency is reciprocal');
                assert(map.delaunayEdges.some(([a, b]) =>
                    a === Math.min(id, cell.id) && b === Math.max(id, cell.id)));
                const target = map.cells[id].center;
                const dx = target.x - cell.center.x, dy = target.y - cell.center.y;
                const offset = Math.min(0.3, cell.clearance * 0.6) / Math.hypot(dx, dy);
                const x = cell.center.x + dx * offset, y = cell.center.y + dy * offset;
                assert(cell.polygon.every((a, i) => {
                    const b = cell.polygon[(i + 1) % cell.polygon.length];
                    return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) >= 0;
                }), 'Gate arrows remain inside even narrow polygons');
            });
        });
        assert(Math.abs(area - size ** 2) < 1e-6, 'Cells cover the map without holes or overlap');
        assert.equal(api.getTerritoriesInRange([0, 0], Infinity, map).length, size ** 2);
        for (let province = 0; province < 16; province++) {
            const members = map.cells.filter(cell =>
                api.getProvinceIndex(Math.floor(cell.id / size), cell.id % size, size) === province);
            const seen = new Set([members[0].id]);
            const queue = [members[0].id];
            for (let i = 0; i < queue.length; i++) {
                map.cells[queue[i]].neighbors.forEach(id => {
                    if (!seen.has(id) && members.some(cell => cell.id === id)) {
                        seen.add(id);
                        queue.push(id);
                    }
                });
            }
            assert.equal(seen.size, members.length, 'Every province is a connected group');
        }
        const preview = api.createStartingBoard([true, true, false, false], size, seed);
        api.state.activePlayers = [true, true, false, false];
        api.state.startingPosition = 'corner';
        api.initBoard(null, size, seed);
        assert.equal(JSON.stringify(preview.board), JSON.stringify(api.state.board));
        assert.equal(JSON.stringify(preview.biomes), JSON.stringify(api.state.biomes));
        preview.board.forEach((row, r) => row.forEach((piece, c) => {
            if (!api.isTowerPiece(piece)) return;
            const [dr, dc] = api.getTowerGate(piece);
            const gate = [r + dr, c + dc];
            assert(api.getTerritoryNeighbors(r, c, map).some(p => p.join() === gate.join()));
            assert.equal(api.getProvinceIndex(...gate, size), api.getProvinceIndex(r, c, size));
            assert.notEqual(preview.biomes[gate[0]][gate[1]], 'mountain');
            assert.equal(preview.biomes[r][c], 'plains');
        }));
        const passable = map.cells.filter(cell => {
            const r = Math.floor(cell.id / size), c = cell.id % size;
            return preview.biomes[r][c] !== 'mountain' && !api.isTowerPiece(preview.board[r][c]);
        });
        const reached = api.getTerritoriesInRange(
            [Math.floor(passable[0].id / size), passable[0].id % size], Infinity, map,
            ([r, c]) => preview.biomes[r][c] !== 'mountain' && !api.isTowerPiece(preview.board[r][c]));
        assert.equal(reached.filter(({ square: [r, c] }) =>
            preview.biomes[r][c] !== 'mountain' && !api.isTowerPiece(preview.board[r][c])).length,
        passable.length, 'Generated terrain is connected on the movement graph');
    }
}
api.state.reset();
api.state.boardSize = 12;
api.state.mapSeed = 'map-a';
api.state.board = Array.from({ length: 12 }, () => Array(12).fill(null));
api.state.biomes = Array.from({ length: 12 }, () => Array(12).fill('plains'));
const makePiece = type => ({ id: `test-${type}`, player: 1, type,
    contents: [api.createUnit(1, type, `unit-${type}`)] });
api.state.board[5][5] = makePiece('n');
const neighbors = api.getAdjacentMoves(5, 5);
assert.equal(JSON.stringify(api.getValidMovesForPiece(5, 5)), JSON.stringify(neighbors));
const radius = api.getTerritoriesInRange([5, 5], 1);
const visible = api.getFogVisibility(1);
assert.equal(visible.flat().filter(Boolean).length, radius.length);
neighbors.forEach(([r, c]) => assert(visible[r][c]));
const [mr, mc] = neighbors[0];
api.state.biomes[mr][mc] = 'mountain';
assert(!api.getValidMovesForPiece(5, 5).some(p => p.join() === [mr, mc].join()));
api.state.board[5][5] = makePiece('b');
const twoSteps = api.getTerritoriesInRange([5, 5], 2);
for (const { square, distance } of twoSteps) {
    if (distance) assert(api.hasNearbyBishop(...square, 1), 'Inspection follows graph distance');
}
const view = api.getBotObservation(1);
assert.equal(view.mapSeed, 'map-a');
api.state.mapSeed = 'unrelated-active-map';
const orders = api.bots.plan(view);
for (const order of orders) {
    if (order.from.join() !== order.to.join()) {
        assert.equal(api.getTerritoryDistance(order.from, order.to,
            api.getTerritoryMap(view.boardSize, view.mapSeed)), 1,
        'Detached bot observations use their own topology');
    }
}
console.log('Voronoi geometry, Delaunay neighbors, seeded maps, gates, terrain and graph rules passed');
