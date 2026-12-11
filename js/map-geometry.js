const territoryMapCache = new Map();
class ProvinceGenerationError extends Error {}

function createSeededRandom(seed) {
    let state = 2166136261;
    for (const character of String(seed)) {
        state = Math.imul(state ^ character.charCodeAt(0), 16777619);
    }
    return () => {
        state += 0x6D2B79F5;
        let value = state;
        value = Math.imul(value ^ (value >>> 15), value | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
}

function getProvinceSizeRange(size, variety = 'same') {
    const limits = { same: [36, 36], small: [32, 40], medium: [26, 44], large: [20, 50] };
    if (!limits[variety]) throw new Error(`Unsupported province size variety: ${variety}`);
    const scale = size * size / 576;
    return limits[variety].map((limit, index) =>
        index ? Math.floor(limit * scale) : Math.ceil(limit * scale));
}

function createProvinceCells(size, seed, cells, distribution, variety) {
    const legacy = cells.map(({ id }) =>
        (Math.ceil((Math.floor(id / size) + 1) * 4 / size) - 1) * 4 +
        Math.ceil((id % size + 1) * 4 / size) - 1);
    if (distribution === 'legacy') return legacy;
    if (distribution !== 'realistic') throw new Error(`Unsupported province distribution: ${distribution}`);
    const random = createSeededRandom(`${seed}:provinces-v1:${variety}`);
    const [minimum, maximum] = getProvinceSizeRange(size, variety);
    const total = size * size;
    if (minimum * 16 > total || maximum * 16 < total) {
        throw new ProvinceGenerationError('This board cannot have whole-cell provinces within the selected size limits.');
    }
    const targets = Array(16).fill(minimum);
    for (let remaining = total - minimum * 16; remaining > 0; remaining--) {
        const available = targets.flatMap((count, id) => count < maximum ? [id] : []);
        targets[available[Math.floor(random() * available.length)]]++;
    }
    // Spread the sampled sizes without changing the exact total or bounds.
    if (variety !== 'same') {
        for (let i = 0; i < total * 2; i++) {
            const a = Math.floor(random() * 16), b = Math.floor(random() * 16);
            if (a !== b && targets[a] > minimum && targets[b] < maximum) {
                targets[a]--;
                targets[b]++;
            }
        }
    }
    const connected = ids => {
        const allowed = new Set(ids), seen = new Set([ids[0]]), queue = [ids[0]];
        for (let i = 0; i < queue.length; i++) {
            for (const next of cells[queue[i]].neighbors) {
                if (allowed.has(next) && !seen.has(next)) {
                    seen.add(next);
                    queue.push(next);
                }
            }
        }
        return seen.size === ids.length;
    };
    const aspectRatio = ids => {
        const rows = ids.map(id => Math.floor(id / size));
        const columns = ids.map(id => id % size);
        const width = Math.max(...columns) - Math.min(...columns) + 1;
        const height = Math.max(...rows) - Math.min(...rows) + 1;
        return Math.max(width / height, height / width);
    };
    const cornerIds = [0, size - 1, total - 1, total - size];
    const partition = (ids, provinces) => {
        if (provinces.length === 1) {
            return cornerIds.filter(id => ids.includes(id)).length > 1 ? null : [[provinces[0], ids]];
        }
        const half = provinces.length / 2;
        const first = provinces.slice(0, half), second = provinces.slice(half);
        const count = first.reduce((sum, province) => sum + targets[province], 0);
        const candidates = [];
        for (let attempt = 0; attempt < 32; attempt++) {
            const angle = attempt < 24 ? random() * Math.PI : (attempt % 2) * Math.PI / 2;
            const dx = Math.cos(angle), dy = Math.sin(angle);
            const ordered = [...ids].sort((a, b) =>
                cells[a].center.x * dx + cells[a].center.y * dy -
                cells[b].center.x * dx - cells[b].center.y * dy || a - b);
            const left = ordered.slice(0, count), right = ordered.slice(count);
            if (!connected(left) || !connected(right)) continue;
            const rightSet = new Set(right);
            const sharedBorders = left.reduce((total, id) =>
                total + cells[id].neighbors.filter(neighbor => rightSet.has(neighbor)).length, 0);
            const shapeCost = aspectRatio(left) + aspectRatio(right);
            candidates.push({ left, right, cost: sharedBorders + 4 * shapeCost, tieBreaker: random() });
        }
        candidates.sort((a, b) => a.cost - b.cost || a.tieBreaker - b.tieBreaker);
        for (const { left, right } of candidates) {
            const one = partition(left, first);
            if (!one) continue;
            const two = partition(right, second);
            if (two) return [...one, ...two];
        }
        return null;
    };
    const regions = partition(cells.map(cell => cell.id), targets.map((_, id) => id));
    if (!regions) throw new ProvinceGenerationError('Unable to generate connected provinces. Try another map seed.');
    // Keep corner-position province IDs attached to the actual map corners.
    const cornerProvinces = [0, 3, 15, 12];
    for (let i = 0; i < cornerIds.length; i++) {
        const region = regions.find(([, ids]) => ids.includes(cornerIds[i]));
        const other = regions.find(([province]) => province === cornerProvinces[i]);
        [region[0], other[0]] = [other[0], region[0]];
    }
    const result = Array(total);
    regions.forEach(([province, ids]) => ids.forEach(id => { result[id] = province; }));
    return result;
}

function createTerritoryMap(size, seed, distribution = 'legacy', variety = 'same') {
    if (!Number.isInteger(size) || size < 4 || size > 32) {
        throw new Error(`Unsupported territory map size: ${size}`);
    }
    const random = createSeededRandom(`${seed}:voronoi-v1`);
    const sites = Array.from({ length: size * size }, (_, id) => ({
        x: id % size + 0.2 + random() * 0.6,
        y: Math.floor(id / size) + 0.2 + random() * 0.6
    }));
    const cells = sites.map((site, id) => {
        let polygon = [[0, 0], [size, 0], [size, size], [0, size]];
        // Clip against each perpendicular bisector's nearest-site half-plane.
        sites.forEach((other, otherId) => {
            if (id === otherId) return;
            const dx = other.x - site.x, dy = other.y - site.y;
            const limit = (other.x * other.x + other.y * other.y -
                site.x * site.x - site.y * site.y) / 2;
            const clipped = [];
            for (let i = 0; i < polygon.length; i++) {
                const a = polygon[i], b = polygon[(i + 1) % polygon.length];
                const da = a[0] * dx + a[1] * dy - limit;
                const db = b[0] * dx + b[1] * dy - limit;
                if (da <= 0) clipped.push(a);
                if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
                    const t = da / (da - db);
                    clipped.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
                }
            }
            polygon = clipped;
        });
        const left = Math.min(...polygon.map(p => p[0]));
        const top = Math.min(...polygon.map(p => p[1]));
        const width = Math.max(...polygon.map(p => p[0])) - left;
        const height = Math.max(...polygon.map(p => p[1])) - top;
        let area = 0, centerX = 0, centerY = 0;
        polygon.forEach((a, i) => {
            const b = polygon[(i + 1) % polygon.length];
            const cross = a[0] * b[1] - b[0] * a[1];
            area += cross;
            centerX += (a[0] + b[0]) * cross;
            centerY += (a[1] + b[1]) * cross;
        });
        const center = { x: centerX / (3 * area), y: centerY / (3 * area) };
        const clearance = Math.min(...polygon.map((a, i) => {
            const b = polygon[(i + 1) % polygon.length];
            return ((b[0] - a[0]) * (center.y - a[1]) - (b[1] - a[1]) * (center.x - a[0])) /
                Math.hypot(b[0] - a[0], b[1] - a[1]);
        }));
        // Fit an axis-aligned icon square at the polygon centroid, not the jittered seed.
        const unitSize = Math.min(0.98, ...polygon.map((a, i) => {
            const b = polygon[(i + 1) % polygon.length];
            const dx = b[0] - a[0], dy = b[1] - a[1];
            return 1.84 * (dx * (center.y - a[1]) - dy * (center.x - a[0])) /
                (Math.abs(dx) + Math.abs(dy));
        }));
        return { id, site, center, polygon, left, top, width, height, clearance, unitSize, neighbors: [] };
    });
    const delaunayEdges = [];
    const borders = [];
    // Positive-length shared Voronoi edges define the clipped Delaunay dual.
    cells.forEach(cell => {
        cell.polygon.forEach((a, index) => {
            const b = cell.polygon[(index + 1) % cell.polygon.length];
            if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-8) return;
            const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
            const distance = (x - cell.site.x) ** 2 + (y - cell.site.y) ** 2;
            const neighbor = sites.findIndex((site, id) => id !== cell.id &&
                Math.abs((x - site.x) ** 2 + (y - site.y) ** 2 - distance) < 1e-7);
            if (neighbor >= 0) {
                if (cell.id > neighbor) return;
                cell.neighbors.push(neighbor);
                cells[neighbor].neighbors.push(cell.id);
                delaunayEdges.push([cell.id, neighbor]);
            }
            borders.push({ from: a, to: b, cells: [cell.id, neighbor] });
        });
    });
    const provinceCells = createProvinceCells(size, seed, cells, distribution, variety);
    const provinceOf = id => provinceCells[id];
    const provinceNeighbors = Array.from({ length: 16 }, () => new Set());
    delaunayEdges.forEach(([a, b]) => {
        const first = provinceOf(a), second = provinceOf(b);
        if (first !== second) {
            provinceNeighbors[first].add(second);
            provinceNeighbors[second].add(first);
        }
    });
    const pieceSize = Math.min(...cells.map(cell => cell.unitSize));
    return { size, seed: String(seed), distribution, variety, provinceCells,
        cells, pieceSize, delaunayEdges, borders,
        provinceNeighbors: provinceNeighbors.map(neighbors => [...neighbors].sort((a, b) => a - b)) };
}

function getTerritoryMap(size = gameState.boardSize, seed = gameState.mapSeed,
    distribution = gameState.provinceDistribution || 'legacy', variety = gameState.provinceSizeVariety || 'same') {
    const key = JSON.stringify([size, String(seed), distribution, distribution === 'legacy' ? 'same' : variety]);
    if (!territoryMapCache.has(key)) {
        if (territoryMapCache.size >= 8) territoryMapCache.delete(territoryMapCache.keys().next().value);
        territoryMapCache.set(key, createTerritoryMap(size, seed, distribution, variety));
    }
    return territoryMapCache.get(key);
}

const riverDisplayMapCache = new WeakMap();

function getRiverDisplayMap(map, biomes) {
    if (!biomes) return map;
    const riverIds = map.cells.filter(cell =>
        biomes[Math.floor(cell.id / map.size)]?.[cell.id % map.size] === 'river').map(cell => cell.id);
    if (!riverIds.length) return map;
    const key = riverIds.join(',');
    const cached = riverDisplayMapCache.get(map);
    if (cached?.key === key) return cached.map;

    const rivers = new Set(riverIds);
    const vertexKey = ([x, y]) => `${Math.round(x * 1e7)},${Math.round(y * 1e7)}`;
    const vertices = new Map();
    const polygons = map.cells.map(cell => cell.polygon.map(point => {
        const key = vertexKey(point);
        if (!vertices.has(key)) vertices.set(key, { point: [...point], cells: [] });
        const vertex = vertices.get(key);
        vertex.cells.push(cell.id);
        return vertex;
    }));
    const axes = new Map();
    riverIds.forEach(id => {
        const cell = map.cells[id];
        // The principal axis treats upstream and downstream as the same direction.
        let xx = 0, xy = 0, yy = 0;
        cell.neighbors.filter(other => rivers.has(other)).forEach(other => {
            const center = map.cells[other].center;
            const dx = center.x - cell.center.x, dy = center.y - cell.center.y;
            const length = Math.hypot(dx, dy);
            xx += dx * dx / (length * length);
            xy += dx * dy / (length * length);
            yy += dy * dy / (length * length);
        });
        if (xx + yy === 0) return;
        const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
        axes.set(id, [Math.cos(angle), Math.sin(angle)]);
    });
    const iconEdgeMargin = 0.75 * map.pieceSize / 1.84;
    const validPolygon = id => {
        const polygon = polygons[id], center = map.cells[id].center;
        for (let i = 0; i < polygon.length; i++) {
            const a = polygon[i].point, b = polygon[(i + 1) % polygon.length].point;
            const c = polygon[(i + 2) % polygon.length].point;
            const dx = b[0] - a[0], dy = b[1] - a[1];
            if (Math.hypot(dx, dy) < 1e-6 ||
                dx * (c[1] - b[1]) - dy * (c[0] - b[0]) < -1e-8 ||
                dx * (center.y - a[1]) - dy * (center.x - a[0]) <
                    iconEdgeMargin * (Math.abs(dx) + Math.abs(dy))) return false;
        }
        return true;
    };
    for (let iteration = 0; iteration < 16; iteration++) {
        for (const vertex of vertices.values()) {
            const [x, y] = vertex.point;
            let moveX = 0, moveY = 0, count = 0;
            for (const id of vertex.cells) {
                const axis = axes.get(id);
                if (!axis) continue;
                const polygon = polygons[id];
                const projections = polygon.map(({ point }) => [
                    point[0] * axis[0] + point[1] * axis[1],
                    -point[0] * axis[1] + point[1] * axis[0]
                ]);
                const along = projections.map(point => point[0]);
                const across = projections.map(point => point[1]);
                if (Math.max(...along) - Math.min(...along) >=
                    2 * (Math.max(...across) - Math.min(...across))) continue;
                const center = map.cells[id].center;
                const distance = -(x - center.x) * axis[1] + (y - center.y) * axis[0];
                moveX += distance * axis[1] * 0.15;
                moveY -= distance * axis[0] * 0.15;
                count++;
            }
            if (!count) continue;
            moveX /= count;
            moveY /= count;
            if (x < 1e-7 || x > map.size - 1e-7) moveX = 0;
            if (y < 1e-7 || y > map.size - 1e-7) moveY = 0;
            let scale = 1;
            while (scale >= 1 / 64) {
                vertex.point = [x + moveX * scale, y + moveY * scale];
                if (vertex.cells.every(validPolygon)) break;
                scale /= 2;
            }
            if (scale < 1 / 64) vertex.point = [x, y];
        }
    }

    const cells = map.cells.map(cell => {
        const polygon = polygons[cell.id].map(vertex => vertex.point);
        const left = Math.min(...polygon.map(point => point[0]));
        const top = Math.min(...polygon.map(point => point[1]));
        const width = Math.max(...polygon.map(point => point[0])) - left;
        const height = Math.max(...polygon.map(point => point[1])) - top;
        const center = cell.center;
        const clearance = Math.min(...polygon.map((a, index) => {
            const b = polygon[(index + 1) % polygon.length];
            return ((b[0] - a[0]) * (center.y - a[1]) - (b[1] - a[1]) * (center.x - a[0])) /
                Math.hypot(b[0] - a[0], b[1] - a[1]);
        }));
        const unitSize = Math.min(0.98, ...polygon.map((a, index) => {
            const b = polygon[(index + 1) % polygon.length];
            const dx = b[0] - a[0], dy = b[1] - a[1];
            return 1.84 * (dx * (center.y - a[1]) - dy * (center.x - a[0])) /
                (Math.abs(dx) + Math.abs(dy));
        }));
        return { ...cell, polygon, left, top, width, height, clearance, unitSize };
    });
    const borders = map.borders.map(border => ({
        ...border, from: vertices.get(vertexKey(border.from)).point,
        to: vertices.get(vertexKey(border.to)).point
    }));
    const result = { ...map, cells, borders, pieceSize: Math.min(...cells.map(cell => cell.unitSize)) };
    riverDisplayMapCache.set(map, { key, map: result });
    return result;
}

function getTerritoryNeighbors(r, c, map = getTerritoryMap()) {
    return map.cells[r * map.size + c].neighbors.map(id => [Math.floor(id / map.size), id % map.size]);
}

function getTerritoriesInRange(from, radius, map = getTerritoryMap(), canTraverse = () => true) {
    const start = from[0] * map.size + from[1];
    const queue = [{ id: start, distance: 0 }];
    const seen = new Set([start]);
    for (let i = 0; i < queue.length; i++) {
        const entry = queue[i];
        if (entry.distance >= radius || entry.distance && !canTraverse(
            [Math.floor(entry.id / map.size), entry.id % map.size])) continue;
        for (const id of map.cells[entry.id].neighbors) {
            if (seen.has(id)) continue;
            seen.add(id);
            queue.push({ id, distance: entry.distance + 1 });
        }
    }
    return queue.map(({ id, distance }) => ({
        square: [Math.floor(id / map.size), id % map.size], distance
    }));
}

function getTerritoryDistance(from, to, map = getTerritoryMap()) {
    const target = to[0] * map.size + to[1];
    const start = from[0] * map.size + from[1];
    const queue = [{ id: start, distance: 0 }];
    const seen = new Set([start]);
    for (let i = 0; i < queue.length; i++) {
        const { id, distance } = queue[i];
        if (id === target) return distance;
        for (const next of map.cells[id].neighbors) {
            if (seen.has(next)) continue;
            seen.add(next);
            queue.push({ id: next, distance: distance + 1 });
        }
    }
    return Infinity;
}

function getTerritoryCenter(square, map = getTerritoryMap()) {
    return map.cells[square[0] * map.size + square[1]].center;
}

function getProvinceDistance(from, to, map = getTerritoryMap()) {
    const queue = [{ province: from, distance: 0 }];
    const seen = new Set([from]);
    for (let i = 0; i < queue.length; i++) {
        const { province, distance } = queue[i];
        if (province === to) return distance;
        for (const next of map.provinceNeighbors[province]) {
            if (seen.has(next)) continue;
            seen.add(next);
            queue.push({ province: next, distance: distance + 1 });
        }
    }
    return Infinity;
}

function prepareTerritoryBoard(container, map = getTerritoryMap()) {
    container.classList.add('territory-board');
    const lines = map.borders.map(border => {
        const province = id => map.provinceCells[id];
        const boundary = border.cells[1] < 0 ||
            province(border.cells[0]) !== province(border.cells[1]);
        return `<path d="M${border.from.join(',')}L${border.to.join(',')}" stroke="${boundary ? '#161e16' : '#38432c'}" stroke-width="${boundary ? 0.055 : 0.018}"/>`;
    }).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${map.size} ${map.size}" fill="none">${lines}</svg>`;
    container.style.setProperty('--territory-borders', `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
}

function getTerritoryPieceSize(cell, map) {
    return Math.min(cell.unitSize, map.pieceSize * 1.5);
}

function positionTerritorySquare(square, r, c, map = getTerritoryMap()) {
    const cell = map.cells[r * map.size + c];
    const pieceSize = getTerritoryPieceSize(cell, map);
    square.style.left = `${cell.left / map.size * 100}%`;
    square.style.top = `${cell.top / map.size * 100}%`;
    square.style.width = `${cell.width / map.size * 100}%`;
    square.style.height = `${cell.height / map.size * 100}%`;
    square.style.clipPath = `polygon(${cell.polygon.map(([x, y]) =>
        `${(x - cell.left) / cell.width * 100}% ${(y - cell.top) / cell.height * 100}%`).join(',')})`;
    square.style.setProperty('--site-x', `${(cell.center.x - cell.left) / cell.width * 100}%`);
    square.style.setProperty('--site-y', `${(cell.center.y - cell.top) / cell.height * 100}%`);
    square.style.setProperty('--unit-width', `${cell.unitSize / cell.width * 100}%`);
    square.style.setProperty('--unit-height', `${cell.unitSize / cell.height * 100}%`);
    square.style.setProperty('--unit-font', `${cell.unitSize / cell.width * 100}cqw`);
    square.style.setProperty('--piece-width', `${pieceSize / cell.width * 100}%`);
    square.style.setProperty('--piece-height', `${pieceSize / cell.height * 100}%`);
    square.style.setProperty('--piece-font', `${map.pieceSize / cell.width * 100}cqw`);
}
